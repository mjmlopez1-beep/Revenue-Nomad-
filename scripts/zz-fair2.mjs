// The speed part of the mirror's check alone (scripts/zz-speed.mts), twelve rounds a run with every save's time printed, on two versions and on
// one made to pay for the mirror, with the state file on the machine's disk and in memory (/dev/shm). And what the disk itself takes.
//   MIRROR_PORT=<port> node scripts/zz-fair2.mjs <old sha> <new sha>      For the comparison only, never for a release. Ends as failed, so its log is printed.
import { execSync, spawnSync } from "node:child_process";
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
import os from "node:os";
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
  copyFileSync("scripts/zz-speed.mts", path.join(dir, "scripts/zz-speed.mts"));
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
            for (const end = Date.now() + 60; zz && Date.now() < end && !(zz.mirrorStatus() as { caughtUp?: boolean }).caughtUp; ) await new Promise((r) => setTimeout(r, 1));
          }
        }`));
  }),
};
console.log(`cpu: ${readFileSync("/proc/cpuinfo", "utf8").match(/model name\s*: (.*)/)?.[1]}`);
// A closed loop of what a save does with the file: written a megabyte at a time, flushed, renamed.
const probe = (dir, mb) => {
  mkdirSync(dir, { recursive: true });
  const f = path.join(dir, "probe");
  const piece = Buffer.alloc(1 << 20, 97);
  const ms = [];
  for (let i = 0; i < 80; i++) {
    const t = performance.now();
    const fd = openSync(`${f}.tmp`, "w");
    for (let k = 0; k < mb; k++) writeSync(fd, piece);
    fsyncSync(fd);
    closeSync(fd);
    renameSync(`${f}.tmp`, f);
    ms.push(performance.now() - t);
  }
  rmSync(f, { force: true });
  ms.sort((a, b) => a - b);
  return [10, 50, 90, 95].map((p) => ms[Math.floor((p / 100) * ms.length)].toFixed(1)).join(" / ");
};
const DISK = path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), "zz-disk");
const SHM = "/dev/shm/zz-shm";
for (const mb of [1, 4, 8, 12]) console.log(`probe ${mb} MB, p10 / p50 / p90 / p95 ms: disk ${probe(DISK, mb)}; memory ${existsSync("/dev/shm") ? probe(SHM, mb) : "none"}`);
const go = (name, where, env = {}) => {
  const say = [name, where, ...Object.entries(env).map(([k, v]) => `${k.slice(3).toLowerCase()} ${v}`)].join(" ");
  const TMPDIR = where === "memory" ? SHM : DISK;
  mkdirSync(TMPDIR, { recursive: true });
  const t = Date.now();
  const r = spawnSync("npx", ["tsx", "scripts/zz-speed.mts"], { cwd: dirs[name], env: { ...process.env, TMPDIR, ...env }, encoding: "utf8", maxBuffer: 1 << 28 });
  const lines = (r.stdout ?? "").split("\n");
  console.log(`== ${say}: ended with ${r.status} after ${Math.round((Date.now() - t) / 1000)} s; ${lines.find((l) => / passed, /.test(l)) ?? (r.stderr ?? "").slice(-900)}; ${lines.find((l) => l.includes("state file"))?.trim()}; ${lines.find((l) => l.includes("mirror work per pass"))?.trim()}`);
  for (const l of lines) if (l.startsWith("  speed round") || l.startsWith("RAW ")) console.log(l.trim());
  for (const l of lines) if (l.startsWith("FAIL") && !l.startsWith("FAIL speed")) console.log(`  ${l.slice(0, 300)}`);
};
go("mine", "memory");
go("live", "disk");
go("pays", "memory", { ZZ_BUSY: "4" });
go("live", "memory");
go("mine", "disk");
go("pays", "memory", { ZZ_WAIT: "1" });
go("mine", "memory");
go("pays", "memory", { ZZ_BUSY: "2.5" });
go("live", "memory");
go("pays", "disk", { ZZ_WAIT: "1" });
go("pays", "memory", { ZZ_BUSY: "1" });
go("mine", "memory");
process.exit(1);
