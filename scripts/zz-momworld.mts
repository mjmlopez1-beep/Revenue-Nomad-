/** Shared by my load scripts: the made-up world plus one heavy member (made-up names only). */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const ROOT = process.cwd();
export const arg = (k: string, d: number) => ((i) => (i >= 0 ? Number(process.argv[i + 1] ?? d) : d))(process.argv.indexOf(k));
export const has = (k: string) => process.argv.includes(k);

export async function heavyWorld(o: { companies: number; li: number; csv: number; deals: number; who?: number[] }) {
  const { makeWorld, productionShape } = await import(path.join(ROOT, "scripts/perf-world.mts"));
  const W = makeWorld({ companies: o.companies, history: true });
  productionShape(W);
  const f = path.join(W.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  const now = Date.now();
  const at = new Date(now - 86_400_000).toISOString();
  const FIRST = W.FIRST as string[];
  const who = o.who ?? [2];
  st.paths ??= {};
  st.pipeline ??= {};
  // Free members whose trial is over, so nobody starts one on the first page.
  const day = (n: number) => new Date(now + n * 86_400_000).toISOString();
  for (const m of W.ACTIVE) st.billing.members[m.id] ??= { trialStartedAt: day(-40), trialEndsAt: day(-26) };
  for (const k of who) {
    const me = W.ACTIVE[k];
    const rows = Array.from({ length: o.li }, (_, i) => ({
      f: FIRST[i % 16], l: `Conn${k}pf${i}`, u: `perf-h${k}-${i}`, p: ["CEO", "VP Sales", "CFO", "Engineer"][i % 4], d: `20${10 + (i % 14)}-0${1 + (i % 9)}-11`,
      c: i % 3 === 0 ? `Perfco ${(i * 7919) % o.companies} Labs` : `Elsewhere Co ${i}`,
    }));
    const crows = Array.from({ length: o.csv }, (_, i) => ({
      n: `${FIRST[(i + 5) % 16]} Csv${k}pf${i}`, t: ["Head of Sales", "COO", "Founder"][i % 3],
      ...(i % 2 ? { e: `csv${k}.${i}@perfco${(i * 6101) % o.companies}.example` } : { c: `Perfco ${(i * 6101) % o.companies} Labs` }),
    }));
    if (o.li || o.csv) st.paths[me.id] = { ...(o.li ? { linkedin: { at, rows, skipped: 0 } } : {}), ...(o.csv ? { csv: { at, rows: crows, skipped: 0 } } : {}), imports: [at] };
    if (o.deals) {
      const stages = ["reach", "sent", "replied", "meeting", "proposal"];
      st.pipeline[me.id] = {
        entries: Array.from({ length: o.deals }, (_, i) => {
          const d = new Date(now - (1 + (i % 9)) * 86_400_000).toISOString();
          const stage = stages[i % 5];
          return { id: `pl_h${k}_${i}`, companyId: `c_pf${(i * 37) % o.companies}`, stage, channel: "email", to: { name: `${FIRST[i % 16]} Deal${i}`, role: "CEO" }, source: "record", dates: Object.fromEntries(stages.slice(0, 1 + (i % 5)).map((x) => [x, d])), via: Object.fromEntries(stages.slice(0, 1 + (i % 5)).map((x) => [x, "you"])), due: new Date(now + (i % 7) * 86_400_000).toISOString().slice(0, 10), follow: 0, lastOut: d, seen: { seats: [] }, notes: [{ at: d, text: "Spoke to them" }], log: [{ at: d, text: "Target: you added it from a list" }], createdAt: d, updatedAt: d };
        }),
        intros: [],
      };
    }
  }
  writeFileSync(f, JSON.stringify(st));
  return W;
}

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
