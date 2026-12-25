// The mirror's check (scripts/test-db-mirror.mts, as it is in this checkout) on several versions, one after another on one machine, each
// with a build of its own, and on one made to pay for the mirror on purpose. Every run is a new server, so each draws its own gear.
//   MIRROR_PORT=<port> node scripts/zz-fair.mjs <old sha> <new sha>      For the comparison only, never for a release. Ends as failed, so its log is printed.
import { execSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const [old, neu] = process.argv.slice(2);
const box = path.resolve("..", "fair");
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
const T0 = Date.now();
const made = (name, sha, patch) => {
  const dir = path.join(box, name);
  mkdirSync(dir, { recursive: true });
  sh(`git cat-file -e ${sha}^{tree} 2>/dev/null || git fetch --quiet --depth 1 origin ${sha}; git archive ${sha} | tar -x -C ${dir}; cp -al node_modules ${dir}/node_modules 2>/dev/null || cp -a node_modules ${dir}/node_modules`);
  copyFileSync("scripts/test-db-mirror.mts", path.join(dir, "scripts/test-db-mirror.mts"));
  patch?.(dir);
  if (!process.env.MIR_NO_BUILD) sh("npm run build", dir, { RN_BUILD_SKIP_TYPES: "1", NEXT_TELEMETRY_DISABLED: "1" });
  console.log(`${name} (${sha.slice(0, 8)}) built at ${Math.round((Date.now() - T0) / 1000)} s`);
  return dir;
};
const dirs = {
  live: made("live", old),
  mine: made("mine", neu),
  // ZZ_BUSY ms of the thread at every commit with the mirror on, and with ZZ_WAIT the answer waits until Postgres has the change.
  pays: made("pays", neu, (dir) => {
    const hook = path.join(dir, "lib/db/hook.ts");
    writeFileSync(hook, swap(readFileSync(hook, "utf8"), "    number(state, was, keys);\n    if (mod) return mod.noteState(state);", "    number(state, was, keys);\n    for (const end = performance.now() + Number(process.env.ZZ_BUSY ?? 0); performance.now() < end; );\n    if (mod) return mod.noteState(state);"));
    const table = path.join(dir, "lib/table.ts");
    writeFileSync(table, swap(readFileSync(table, "utf8"), "if (viewLoad() + heavyLoad() === 0) await saved().catch(() => {});", `if (viewLoad() + heavyLoad() === 0) {
          await saved().catch(() => {});
          if (process.env.ZZ_WAIT) {
            const zz = await (await import("./db/hook")).mirrorModule();
            while (zz && !(zz.mirrorStatus() as { caughtUp?: boolean }).caughtUp) await new Promise((r) => setTimeout(r, 1));
          }
        }`));
  }),
};
console.log(`cpu: ${readFileSync("/proc/cpuinfo", "utf8").match(/model name\s*: (.*)/)?.[1]}`);
const all = {};
const go = (name, env = {}) => {
  const say = [name, ...Object.entries(env).map(([k, v]) => `${k.slice(3).toLowerCase()} ${v}`)].join(" ");
  const r = spawnSync("npx", ["tsx", "scripts/test-db-mirror.mts"], { cwd: dirs[name], env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 1 << 28 });
  const lines = (r.stdout ?? "").split("\n");
  const rounds = lines.filter((l) => l.startsWith("  speed round"));
  console.log(`== ${say}: ended with ${r.status}; ${lines.find((l) => / passed, /.test(l)) ?? (r.stderr ?? "").slice(-900)}; ${lines.find((l) => l.includes("mirror work per pass"))?.trim()}`);
  for (const l of [...rounds, ...lines.filter((x) => /^FAIL/.test(x))]) console.log(`  ${l.trim().slice(0, 400)}`);
  const num = (re) => rounds.map((l) => Number(l.match(re)?.[1]));
  const p50 = rounds.map((l) => l.match(/p50 ([\d.]+) \/ ([\d.]+) ms/)).map((m) => (m ? (Number(m[1]) / Number(m[2]) - 1) * 100 : NaN));
  const speed = lines.find((l) => /^(PASS|FAIL) speed: /.test(l))?.slice(0, 4) ?? "none";
  (all[say] ??= []).push({ speed, over: num(/: (-?[\d.]+)% over/), p50: p50.map((x) => Number(x.toFixed(1))), other: lines.filter((l) => /^FAIL/.test(l) && !/^FAIL speed/.test(l)).length, secs: Math.round((Date.now() - t) / 1000) });
};
let t = Date.now();
const each = [["live"], ["mine"], ["pays", { ZZ_BUSY: "4" }], ["mine"], ["live"], ["pays", { ZZ_BUSY: "1" }]];
for (let i = 0; i < 3; i++) for (const [name, env] of i % 2 ? [...each].reverse() : each) (t = Date.now()), go(name, env);
(t = Date.now()), go("pays", { ZZ_WAIT: "1" });
for (const [k, l] of Object.entries(all)) console.log(`** ${k}: the speed check ${l.map((x) => x.speed).join(" ")}; other checks red ${l.reduce((a, x) => a + x.other, 0)}; p95 over by ${l.map((x) => x.over.join("/")).join(", ")} %; p50 over by ${l.map((x) => x.p50.join("/")).join(", ")} %; ${l.map((x) => x.secs).join(" ")} s`);
process.exit(1);
