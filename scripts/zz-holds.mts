/** The longest turns of the loop, and what ran in them. For the comparison only, never for a release. */
import { readFileSync } from "node:fs";
const cpuMs = () => Number(readFileSync(`/proc/self/task/${process.pid}/schedstat`, "utf8").split(" ")[0]) / 1e6;
export type Hold = { from: number; ms: number; cpu: number };
/** The longest turns of the loop while `f` runs: wall and the thread's own CPU. */
export async function watch<T>(f: () => Promise<T>): Promise<{ v: T; wall: number; cpu: number; holds: Hold[] }> {
  let last = performance.now();
  let lastCpu = cpuMs();
  const holds: Hold[] = [];
  const see = () => {
    const n = performance.now();
    const c = cpuMs();
    if (n - last - 5 > 15) holds.push({ from: last, ms: n - last - 5, cpu: c - lastCpu });
    last = n;
    lastCpu = c;
  };
  const tick = setInterval(see, 5);
  const t0 = performance.now();
  const c0 = cpuMs();
  const v = await f();
  see();
  clearInterval(tick);
  holds.sort((a, b) => b.cpu - a.cpu);
  return { v, wall: performance.now() - t0, cpu: cpuMs() - c0, holds };
}
export const holdWords = (h: Hold[], n = 4) => h.slice(0, n).map((x) => `${Math.round(x.ms)}(${Math.round(x.cpu)})`).join(" ") || "none over 15";

/** The CPU profile of `f`, and what ran inside its longest turns (by the app's own function names). */
export async function profiled<T>(f: () => Promise<T>, tops = 3): Promise<{ v: T; wall: number; cpu: number; holds: Hold[]; why: string[] }> {
  const { Session } = await import("node:inspector/promises");
  const ses = new Session();
  ses.connect();
  await ses.post("Profiler.enable");
  await ses.post("Profiler.setSamplingInterval", { interval: 400 });
  await ses.post("Profiler.start");
  const p0 = performance.now();
  const r = await watch(f);
  const { profile } = (await ses.post("Profiler.stop")) as unknown as { profile: { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; children?: number[] }[]; samples: number[]; timeDeltas: number[]; startTime: number } };
  ses.disconnect();
  const node = new Map(profile.nodes.map((n) => [n.id, n]));
  const up = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
  const why = r.holds.slice(0, tops).map((h) => {
    const by = new Map<string, number>();
    const self = new Map<string, number>();
    let t = profile.startTime;
    const from = profile.startTime + (h.from - p0) * 1000;
    const to = from + (h.ms + 5) * 1000;
    let all = 0;
    for (let i = 0; i < profile.samples.length; i++) {
      t += profile.timeDeltas[i];
      if (t < from || t > to) continue;
      const d = profile.timeDeltas[i] / 1000;
      const seen = new Set<string>();
      const leaf = node.get(profile.samples[i])!;
      if (leaf.callFrame.functionName === "(idle)") continue;
      all += d;
      self.set(leaf.callFrame.functionName || "(anonymous)", (self.get(leaf.callFrame.functionName || "(anonymous)") ?? 0) + d);
      for (let n: number | undefined = leaf.id; n !== undefined; n = up.get(n)) {
        const fr = node.get(n)!.callFrame;
        if (!fr.url.includes("/lib/") && !fr.url.includes("/app/")) continue;
        const k = `${fr.functionName || "(anonymous)"}@${fr.url.split("/").slice(-2).join("/").replace(/\?.*$/, "")}`;
        if (!seen.has(k)) seen.add(k), by.set(k, (by.get(k) ?? 0) + d);
      }
    }
    const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, v]) => `${k} ${Math.round(v)}`).join(", ");
    const leafs = [...self].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${Math.round(v)}`).join(", ");
    return `      ${Math.round(h.ms)} ms (${Math.round(h.cpu)} cpu, ${Math.round(all)} sampled): ${top} | self: ${leafs}`;
  });
  return { ...r, why };
}
