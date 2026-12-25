// The mirror's own check (scripts/test-db-mirror.mts) of several versions, one after another on one machine, each with a build of its own.
// Six rounds of its speed part, with each server's own time a save and where it went.
//   MIRROR_PORT=<port> node scripts/zz-mir.mjs <old sha> <new sha>      For the comparison only, never for a release.
// On the machine's own disk, then on a slow one that Merlin's file and Postgres share (3 ms more for every flush), then on that one with
// Postgres not waiting for its own flush at a commit. Ends as failed, so its log is printed.
import { execSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const [old, neu] = process.argv.slice(2);
const shas = [old, neu];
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
const say = (x) => console.log(x);
say(`cpu: ${readFileSync("/proc/cpuinfo", "utf8").match(/model name\s*: (.*)/)?.[1]}, ${readFileSync("/proc/cpuinfo", "utf8").match(/processor/g).length} of them; kernel ${sh("uname -r").trim()}`);
/** How long a small write and its flush take there, in ms: the middle and the 95th of 100. */
const flush = async (dir) => {
  const fs = await import("node:fs/promises");
  const ms = [];
  for (let i = 0; i < 100; i++) {
    const fh = await fs.open(path.join(dir, "zz-flush"), "w");
    await fh.write("x".repeat(4096));
    const t = performance.now();
    await fh.sync();
    ms.push(performance.now() - t);
    await fh.close();
  }
  ms.sort((a, b) => a - b);
  return `a flush there takes ${ms[50].toFixed(2)} ms, 95th ${ms[95].toFixed(2)}`;
};
const mid = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
const all = {};
const go = (where, sha, env) => {
  const r = spawnSync("npx", ["tsx", "scripts/zz-db-mirror.mts"], { cwd: dirs[sha], env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 1 << 28 });
  const lines = (r.stdout ?? "").split("\n");
  const rounds = lines.filter((x) => x.startsWith("ZZR ")).map((l) => JSON.parse(l.slice(4)));
  const pg = lines.find((l) => l.includes("mirror work per pass"))?.trim() ?? "?";
  const over = rounds.map((x) => (x.on.p95 / x.off.p95 - 1) * 100);
  const red = [0, 3].filter((k) => over.slice(k, k + 3).every((x) => x > 10)).length;
  say(`== ${where}, ${sha.slice(0, 8)}: ended with ${r.status}; ${lines.find((l) => / passed, /.test(l)) ?? (r.stderr ?? "").slice(-900)}`);
  say(`   ${pg}`);
  for (const x of rounds) say(`   ${JSON.stringify(x)}`);
  const a = ((all[where] ??= {})[sha.slice(0, 8)] ??= { rounds: [], red: 0, checks: 0, pg: [] });
  a.rounds.push(...rounds);
  a.red += red;
  a.checks += 2;
  a.pg.push(pg.match(/transaction p50 ([\d.]+)/)?.[1]);
};
const port = 5497;
const slow = path.join(box, "slow");
go("own disk", old, {});
go("own disk", neu, {});
say(`own disk: ${await flush(box)}`);
try {
  sh("sudo modprobe dm-delay 2>/dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq linux-modules-extra-$(uname -r); sudo modprobe dm-delay; }");
  sh(`truncate -s 5G ${box}/slow.img && L=$(sudo losetup -f --show ${box}/slow.img) && echo "0 $(sudo blockdev --getsz $L) delay $L 0 0 $L 0 0 $L 0 3" | sudo dmsetup create zzslow && sudo mkfs.ext4 -q /dev/mapper/zzslow && mkdir -p ${slow} && sudo mount /dev/mapper/zzslow ${slow} && sudo chmod 777 ${slow} && mkdir -p ${slow}/tmp ${slow}/pg`);
  say(`slow disk: ${await flush(slow)}`);
  sh(`docker run -d --name zzpg -e POSTGRES_PASSWORD=postgres -v ${slow}/pg:/var/lib/postgresql -p ${port}:5432 postgres:18; for i in $(seq 60); do docker exec zzpg pg_isready -U postgres -h 127.0.0.1 > /dev/null 2>&1 && break; sleep 1; done; sleep 2`);
  const env = { TMPDIR: `${slow}/tmp`, RN_TEST_DATABASE_URL: `postgres://postgres:postgres@localhost:${port}/postgres` };
  for (const sha of [old, neu, neu, old]) go("slow disk, shared", sha, env);
  sh(`docker exec zzpg psql -U postgres -c "ALTER SYSTEM SET synchronous_commit = off" && docker exec zzpg psql -U postgres -c "SELECT pg_reload_conf()"`);
  for (const sha of [old, neu]) go("slow disk, Postgres not waiting for its flush", sha, env);
} catch (e) {
  say(`the slow disk could not be made: ${String(e.message).slice(0, 1500)}`);
}
for (const [where, by] of Object.entries(all))
  for (const [k, a] of Object.entries(by)) {
    const l = a.rounds;
    const secs = {};
    for (const x of l) for (const [n, v] of Object.entries(x.sec)) (secs[n] ??= [[], []]).forEach((b, i) => b.push(v[i]));
    const m = (f) => mid(l.map(f));
    say(`** ${where}, ${k}: ${a.red} of ${a.checks} checks red; p50 ${m((x) => x.on.p50)}/${m((x) => x.off.p50)}, p95 ${m((x) => x.on.p95)}/${m((x) => x.off.p95)}, a pair's difference ${m((x) => x.diff.p50)}; first in the pair ${m((x) => x.onFirst)}/${m((x) => x.offFirst)}, second ${m((x) => x.onSecond)}/${m((x) => x.offSecond)}; thread a save ${m((x) => x.thread[0])}/${m((x) => x.thread[1])}, process ${m((x) => x.process[0])}/${m((x) => x.process[1])}; Postgres' transaction ${a.pg.join(" ")}`);
    say(`   p95 over by ${l.map((x) => ((x.on.p95 / x.off.p95 - 1) * 100).toFixed(0)).join(" ")} %, p50 over by ${l.map((x) => ((x.on.p50 / x.off.p50 - 1) * 100).toFixed(0)).join(" ")} %`);
    say(`   ms a save, with/without: ${Object.entries(secs).map(([n, v]) => [n, mid(v[0]), mid(v[1])]).sort((x, y) => y[1] - x[1]).slice(0, 10).map(([n, x, y]) => `${n} ${x}/${y}`).join(", ")}`);
  }
process.exit(1);
