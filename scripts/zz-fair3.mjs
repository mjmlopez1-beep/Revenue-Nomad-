// The mirror's check as it is in this checkout (scripts/test-db-mirror.mts), whole, on two versions and on one made to pay for the mirror in
// several ways; and the check as it was, on the one that pays. Every run is a new server.
//   MIRROR_PORT=<port> node scripts/zz-fair3.mjs <old sha> <new sha> <a | b>      For the comparison only, never for a release. Ends as failed, so its log is printed.
import { execSync, spawnSync } from "node:child_process";
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
import os from "node:os";
import path from "node:path";
const [old, neu, half] = process.argv.slice(2);
const box = path.resolve("..", `fair-${half}`);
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
  writeFileSync(path.join(dir, "scripts/zz-old-mirror.mts"), sh(`git cat-file -e ${old}^{tree} 2>/dev/null || git fetch --quiet --depth 1 origin ${old}; git show ${old}:scripts/test-db-mirror.mts`));
  patch?.(dir);
  if (!process.env.MIR_NO_BUILD) sh("npm run build", dir, { RN_BUILD_SKIP_TYPES: "1", NEXT_TELEMETRY_DISABLED: "1" });
  console.log(`${name} (${sha.slice(0, 8)}) built at ${Math.round((Date.now() - T0) / 1000)} s`);
  return dir;
};
const dirs = {
  ...(half === "a" ? { live: made("live", old), mine: made("mine", neu) } : {}),
  // ZZ_BUSY ms of the thread at every commit with the mirror on, and with ZZ_WAIT the answer waits until Postgres has the change.
  pays: made("pays", neu, (dir) => {
    const hook = path.join(dir, "lib/db/hook.ts");
    writeFileSync(hook, swap(readFileSync(hook, "utf8"), "    number(state, was, keys);\n    if (mod) return mod.noteState(state);", "    number(state, was, keys);\n    for (const end = performance.now() + Number(process.env.ZZ_BUSY ?? 0); performance.now() < end; );\n    if (mod) return mod.noteState(state);"));
    const table = path.join(dir, "lib/table.ts");
    writeFileSync(table, swap(readFileSync(table, "utf8"), "if (viewLoad() + heavyLoad() === 0) await saved().catch(() => {});", `if (viewLoad() + heavyLoad() === 0) {
          await saved().catch(() => {});
          if (process.env.ZZ_RARE && process.env.RN_DB_MIRROR === "1") {
            const [every, ms] = process.env.ZZ_RARE.split(",").map(Number);
            if (Math.random() < 1 / every) await new Promise((r) => setTimeout(r, ms));
          }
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
const all = {};
const go = (name, env = {}, file = "test-db-mirror.mts") => {
  const say = [file.startsWith("zz") ? "the old check," : "", name, ...Object.entries(env).map(([k, v]) => `${k.slice(3).toLowerCase()} ${v}`)].filter(Boolean).join(" ");
  const t = Date.now();
  const r = spawnSync("npx", ["tsx", `scripts/${file}`], { cwd: dirs[name], env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 1 << 28 });
  const lines = (r.stdout ?? "").split("\n");
  const secs = Math.round((Date.now() - t) / 1000);
  console.log(`== ${say}: ended with ${r.status} after ${secs} s; ${lines.find((l) => / passed, /.test(l)) ?? (r.stderr ?? "").slice(-900)}; ${lines.find((l) => l.includes("mirror work per pass"))?.trim()}`);
  for (const l of lines) if (l.startsWith("  speed ") || /^FAIL/.test(l)) console.log(`  ${l.trim().slice(0, 400)}`);
  const looks = lines.filter((l) => l.startsWith("  speed after")).map((l) => l.match(/\((-?[\d.]+)%\).*\((-?[\d.]+)%\)/)).map((m) => `${m?.[1]} and ${m?.[2]}`);
  (all[say] ??= []).push({ red: lines.filter((l) => /^FAIL speed/.test(l)).length > 0, other: lines.filter((l) => /^FAIL/.test(l) && !/^FAIL speed/.test(l)).length, looks: looks.length ? looks.join(", then ") : lines.filter((l) => l.startsWith("  speed round")).map((l) => l.match(/p95 ([\d.]+) ms with the mirror, ([\d.]+) ms/)).map((m) => `${((Number(m?.[1]) / Number(m?.[2]) - 1) * 100).toFixed(0)}`).join("/"), secs });
};
const was = (env) => ["pays", env, "zz-old-mirror.mts"];
const runs = {
  a: [["mine"], ["live"], ["pays", { ZZ_BUSY: "4" }], ["live"], ["mine"], ["pays", { ZZ_RARE: "40,200" }], ["mine"], ["live"], ["pays", { ZZ_BUSY: "2.5" }], ["live"], ["mine"], ["pays", { ZZ_RARE: "15,40" }], ["mine"], ["live"], ["pays", { ZZ_BUSY: "1" }]],
  b: [was({ ZZ_BUSY: "4" }), was({ ZZ_RARE: "40,200" }), was({ ZZ_BUSY: "4" }), was({ ZZ_RARE: "40,200" }), was({ ZZ_BUSY: "4" }), was({ ZZ_RARE: "15,40" }), was({ ZZ_BUSY: "4" }), was({ ZZ_BUSY: "2.5" }), was({ ZZ_BUSY: "2.5" }), was({ ZZ_BUSY: "2.5" })],
};
for (const x of runs[half]) go(...x);
for (const [k, l] of Object.entries(all)) console.log(`** ${k}: the speed check ${l.map((x) => (x.red ? "RED" : "green")).join(" ")}; other checks red ${l.reduce((a, x) => a + x.other, 0)}; over by, %: ${l.map((x) => x.looks).join(" | ")}; ${l.map((x) => x.secs).join(" ")} s`);
process.exit(1);
