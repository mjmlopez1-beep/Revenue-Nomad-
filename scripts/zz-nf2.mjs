// The night reader's own check (scripts/test-nightfreeze.mts) of several versions, one after another: how long the owner's list holds the
// thread in one change, and how much of that is the garbage collector's.
//   node scripts/zz-nf2.mjs <sha> <sha>...      For the comparison only, never for a release. Ends as failed, so its log is printed.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tree } from "./zz-tree.mjs";
const shas = process.argv.slice(2);
const LINE = "() => T.importInvestorFirmsFromEnv(iso(22)));";
const MORE = `async () => {
  const { PerformanceObserver } = await import("node:perf_hooks");
  const gcs: number[][] = [];
  const ob = new PerformanceObserver((l) => { for (const e of l.getEntries()) gcs.push([e.startTime, e.duration, (e as unknown as { detail: { kind: number } }).detail?.kind]); });
  ob.observe({ entryTypes: ["gc"] });
  const notes: [string, number, number][] = ((globalThis as any).__zzN = []);
  const heap = Math.round(process.memoryUsage().heapUsed / 1048576);
  const v = await T.importInvestorFirmsFromEnv(iso(22));
  await new Promise((r) => setTimeout(r, 60));
  (globalThis as any).__zzN = undefined;
  ob.disconnect();
  const ch = notes.filter((x) => x[0] === "state.change").map(([, end, ms]) => {
    const g = gcs.filter(([s, d]) => s + d > end - ms && s < end);
    return { ms: +ms.toFixed(1), gc: +g.reduce((a, x) => a + x[1], 0).toFixed(1), kinds: g.map((x) => x[2] + ":" + x[1].toFixed(1)).join("+") };
  });
  say("ZZ " + JSON.stringify({ heap, ch }));
  return v;
});`;
const dirs = {};
for (const sha of new Set(shas)) {
  const dir = tree(sha);
  const src = readFileSync(path.join(dir, "scripts/test-nightfreeze.mts"), "utf8");
  if (src.split(LINE).length !== 2) throw new Error("the owner's list's line reads another way");
  writeFileSync(path.join(dir, "scripts/zz-nightfreeze2.mts"), src.replace(LINE, MORE));
  const slow = readFileSync(path.join(dir, "lib/slow.ts"), "utf8");
  const at = "function note(label: string, ms: number, what?: () => string) {\n";
  if (slow.split(at).length !== 2) throw new Error("note reads another way");
  writeFileSync(path.join(dir, "lib/slow.ts"), slow.replace(at, `${at}  (globalThis as any).__zzN?.push([label, performance.now(), ms]);\n`));
  dirs[sha] = dir;
}
const by = {};
for (const sha of shas) {
  const r = spawnSync("npx", ["tsx", "scripts/zz-nightfreeze2.mts"], { cwd: dirs[sha], env: process.env, encoding: "utf8", maxBuffer: 1 << 28 });
  const lines = (r.stdout ?? "").split("\n");
  const list = lines.find((l) => l.startsWith("  the owner's list"))?.match(/longest change (\d+) ms, the longest hold (\d+) ms, (\d+) ms in all/) ?? [];
  const z = JSON.parse(lines.find((l) => l.startsWith("ZZ "))?.slice(3) ?? '{"ch":[]}');
  const top = [...z.ch].sort((a, b) => b.ms - a.ms)[0] ?? {};
  console.log(`== ${sha.slice(0, 8)}: ended with ${r.status}; ${lines.find((l) => / passed, /.test(l)) ?? (r.stderr ?? "").slice(-900)}; heap ${z.heap} MB; ${JSON.stringify(z.ch)}`);
  for (const l of lines.filter((x) => /longest change|^FAIL/.test(x))) console.log(l.slice(0, 200));
  (by[sha.slice(0, 8)] ??= []).push({ change: top.ms, gc: top.gc, own: +(top.ms - top.gc).toFixed(1), hold: Number(list[2]), all: Number(list[3]), worst: Math.max(...lines.map((l) => Number(l.match(/longest change (\d+) ms/)?.[1] ?? 0))) });
}
const mid = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
console.log(`the owner's list: ${Object.entries(by).map(([k, l]) => `${k} change ${l.map((x) => x.change).join(" ")} (median ${mid(l.map((x) => x.change))}: own ${mid(l.map((x) => x.own))}, gc ${mid(l.map((x) => x.gc))}), hold ${mid(l.map((x) => x.hold))}, in all ${mid(l.map((x) => x.all))}, the suite's longest change ${Math.max(...l.map((x) => x.worst))}`).join("; ")}`);
process.exit(1);
