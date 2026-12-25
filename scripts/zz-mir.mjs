// The mirror's own check (scripts/test-db-mirror.mts) of several versions, one after another on one machine, each with a build of its own.
// Six rounds of its speed part, with each server's own time a save and where it went.
//   MIRROR_PORT=<port> node scripts/zz-mir.mjs <sha> <sha>...      For the comparison only, never for a release.
import { execSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const shas = process.argv.slice(2);
const box = path.resolve("..", "mir");
mkdirSync(box, { recursive: true });
const sh = (c, cwd = process.cwd(), env = {}) => {
  try {
    return execSync(c, { cwd, shell: "/bin/bash", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env }, maxBuffer: 1 << 28 }).toString();
  } catch (e) {
    throw new Error(`${c.slice(0, 80)}: ${String(e.stdout ?? "").slice(-1500)} ${String(e.stderr ?? "").slice(-1500)}`);
  }
};
const swap = (src, a, b) => {
  if (src.split(a).length !== 2) throw new Error(`reads another way: ${a.slice(0, 60)}`);
  return src.replace(a, () => b);
};
// Where the thread's time goes, on a signal: the totals lib/slow.ts keeps anyway.
const SAY = `
{
  const z = globalThis as unknown as { __zz?: Map<string, Tally>[] };
  if (!z.__zz) {
    z.__zz = [];
    try {
      process.on("SIGUSR2", () => {
        const all: Record<string, [number, number]> = {};
        for (const m of z.__zz!) for (const [k, t] of m) { const a = (all[k] ??= [0, 0]); a[0] += t.ms; a[1] += t.n; }
        console.log("ZZ " + JSON.stringify(all));
      });
    } catch {
      // no signals here
    }
  }
  z.__zz.push(totals);
}
`;
const HELP = `const rounds: { on: number; off: number; onP50: number; offP50: number }[] = [];`;
const HELPERS = `${HELP}
  const zcpu = (s: Srv) => Number(readFileSync(\`/proc/\${s.proc.pid}/task/\${s.proc.pid}/schedstat\`, "utf8").split(" ")[0]) / 1e6;
  const zall = (s: Srv) => { const f = readFileSync(\`/proc/\${s.proc.pid}/stat\`, "utf8").split(") ")[1].split(" "); return (Number(f[11]) + Number(f[12])) * 10; };
  const zsec = async (s: Srv) => {
    const n = s.log().length;
    s.proc.kill("SIGUSR2");
    await until(() => /ZZ \\{.*\\}\\n/.test(s.log().slice(n)), 3000, 20);
    return JSON.parse(/ZZ (\\{.*\\})\\n/.exec(s.log().slice(n))?.[1] ?? "{}") as Record<string, [number, number]>;
  };`;
const LOOP = "for (let round = 0; round < 3 && !speedOk; round++) {";
const START = "for (let k = 0; k < speedIds.length; k++) {\n      const flip";
const END = "const res = { on: Math.round(pct(msOn, 95) * 10) / 10,";
const BEFORE = `await sleep(300);
    const zs0 = [await zsec(on), await zsec(off)];
    const z0 = [zcpu(on), zcpu(off), zall(on), zall(off)];
    ${START}`;
const AFTER = `await sleep(400);
    {
      const z1 = [zcpu(on), zcpu(off), zall(on), zall(off)];
      const zs1 = [await zsec(on), await zsec(off)];
      const n = msOn.length;
      const r1 = (x: number) => Math.round(x * 100) / 100;
      const d = msOn.map((x, k) => x - msOff[k]);
      const first = (k: number) => (round + k) % 2 === 0;
      const all = (l: number[]) => ({ p50: r1(pct(l, 50)), p90: r1(pct(l, 90)), p95: r1(pct(l, 95)), mean: r1(l.reduce((a, b) => a + b, 0) / l.length) });
      const sec: Record<string, [number, number]> = {};
      for (const k of new Set([...Object.keys(zs1[0]), ...Object.keys(zs1[1])])) {
        const v = [0, 1].map((i) => r1(((zs1[i][k]?.[0] ?? 0) - (zs0[i][k]?.[0] ?? 0)) / n)) as [number, number];
        if (Math.max(...v) >= 0.15) sec[k] = v;
      }
      console.log("ZZR " + JSON.stringify({ round: round + 1, on: all(msOn), off: all(msOff), diff: all(d), onFirst: r1(pct(msOn.filter((_, k) => first(k)), 50)), onSecond: r1(pct(msOn.filter((_, k) => !first(k)), 50)), offFirst: r1(pct(msOff.filter((_, k) => !first(k)), 50)), offSecond: r1(pct(msOff.filter((_, k) => first(k)), 50)), thread: [r1((z1[0] - z0[0]) / n), r1((z1[1] - z0[1]) / n)], process: [r1((z1[2] - z0[2]) / n), r1((z1[3] - z0[3]) / n)], sec }));
    }
    ${END}`;
const dirs = {};
const T0 = Date.now();
for (const sha of new Set(shas)) {
  const dir = (dirs[sha] = path.join(box, sha.slice(0, 8)));
  mkdirSync(dir, { recursive: true });
  sh(`git cat-file -e ${sha}^{tree} 2>/dev/null || git fetch --quiet --depth 1 origin ${sha}; git archive ${sha} | tar -x -C ${dir}; cp -al node_modules ${dir}/node_modules 2>/dev/null || cp -a node_modules ${dir}/node_modules`);
  let src = readFileSync(path.join(dir, "scripts/test-db-mirror.mts"), "utf8");
  src = swap(src, LOOP, `for (let round = 0; round < ${process.env.MIR_ROUNDS ?? 6}; round++) {`);
  src = swap(src, HELP, HELPERS);
  src = swap(src, START, BEFORE);
  src = swap(src, END, AFTER);
  writeFileSync(path.join(dir, "scripts/zz-db-mirror.mts"), src);
  appendFileSync(path.join(dir, "lib/slow.ts"), SAY);
  if (!process.env.MIR_NO_BUILD) sh("npm run build", dir, { RN_BUILD_SKIP_TYPES: "1", NEXT_TELEMETRY_DISABLED: "1" });
  console.log(`${sha.slice(0, 8)} built at ${Math.round((Date.now() - T0) / 1000)} s`);
}
const by = {};
for (const sha of shas) {
  const r = spawnSync("npx", ["tsx", "scripts/zz-db-mirror.mts"], { cwd: dirs[sha], env: process.env, encoding: "utf8", maxBuffer: 1 << 28 });
  const lines = (r.stdout ?? "").split("\n");
  console.log(`== ${sha.slice(0, 8)}: ended with ${r.status}; ${lines.find((l) => / passed, /.test(l)) ?? (r.stderr ?? "").slice(-900)}`);
  for (const l of lines.filter((x) => /mirror work per pass|^FAIL/.test(x))) console.log(l.slice(0, 260));
  for (const l of lines.filter((x) => x.startsWith("ZZR "))) {
    console.log(l.slice(4));
    (by[sha.slice(0, 8)] ??= []).push(JSON.parse(l.slice(4)));
  }
}
const mid = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
const said = [];
for (const [k, l] of Object.entries(by)) {
  const over = l.map((x) => (x.on.p95 / x.off.p95 - 1) * 100);
  const secs = {};
  for (const x of l) for (const [n, v] of Object.entries(x.sec)) (secs[n] ??= [[], []]).forEach((a, i) => a.push(v[i]));
  console.log(`${k}, ${l.length} rounds, with the mirror and without: p50 ${mid(l.map((x) => x.on.p50))} / ${mid(l.map((x) => x.off.p50))}; p95 ${mid(l.map((x) => x.on.p95))} / ${mid(l.map((x) => x.off.p95))}; a pair's difference, p50 ${mid(l.map((x) => x.diff.p50))}; the thread's own time a save ${mid(l.map((x) => x.thread[0]))} / ${mid(l.map((x) => x.thread[1]))}, the process ${mid(l.map((x) => x.process[0]))} / ${mid(l.map((x) => x.process[1]))}`);
  console.log(`   p95 over by ${over.map((x) => x.toFixed(0)).join(" ")} %; p50 over by ${l.map((x) => ((x.on.p50 / x.off.p50 - 1) * 100).toFixed(0)).join(" ")} %`);
  console.log(`   ms a save, with / without: ${Object.entries(secs).map(([n, v]) => [n, mid(v[0]), mid(v[1])]).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([n, a, b]) => `${n} ${a}/${b}`).join(", ")}`);
  said.push(`${k}: p95 ${mid(l.map((x) => x.on.p95))}/${mid(l.map((x) => x.off.p95))}, p50 ${mid(l.map((x) => x.on.p50))}/${mid(l.map((x) => x.off.p50))}, ${over.filter((x) => x <= 10).length} of ${l.length} rounds within 10 %, thread ${mid(l.map((x) => x.thread[0]))}/${mid(l.map((x) => x.thread[1]))}`);
}
console.log(`the mirror: ${said.join("; ")}`);
