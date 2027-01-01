/**
 * Whoever reads the server's log goes away (lib/logPipe.ts, scripts/start.mjs): the server still answers, stays calm and stops when asked.
 *
 *   LOG_PIPE_PORT=4599 npx tsx scripts/test-log-pipe.mts   needs `npm run build`. The worker takes the next port
 *
 * Before (2026-12-25) the first line written to a closed log failed, that failure was logged, and that failed again, without end:
 * a whole processor, no answer to anyone, and an ordinary stop ignored. Started as live starts it, web and worker together.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.LOG_PIPE_PORT ?? 0);
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: ${JSON.stringify(detail)}`}`);
};
if (!PORT || !existsSync(path.join(ROOT, ".next/BUILD_ID"))) {
  console.log("SKIP: set LOG_PIPE_PORT and run npm run build");
  process.exit(0);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(path.join(tmpdir(), "rn-log-pipe-"));
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: new Date().toISOString(), members: [], companies: [], engagements: [], contacts: [] }));
const c = spawn(process.execPath, ["scripts/start.mjs"], {
  cwd: ROOT,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", TZ: "UTC", RN_WORKER: "1", RN_SERVER_CMD: `${process.execPath} node_modules/next/dist/bin/next start`, PORT: String(PORT), RN_WORKER_PORT: String(PORT + 1), RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: `http://localhost:${PORT}`, RN_SCHEDULER: "0" } as unknown as NodeJS.ProcessEnv,
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
c.stdout.on("data", (d) => (log += d));
c.stderr.on("data", (d) => (log += d));
/** This process and every one it started. */
const family = (pid: number): number[] => {
  const kids: number[] = [];
  try {
    for (const t of readdirSync(`/proc/${pid}/task`)) kids.push(...readFileSync(`/proc/${pid}/task/${t}/children`, "utf8").split(" ").filter(Boolean).map(Number));
  } catch {
    // It has stopped.
  }
  return [pid, ...kids.flatMap(family)];
};
/** Seconds of processor time they have used, by process. */
const used = (pids: number[]) =>
  pids.map((p) => {
    try {
      const a = readFileSync(`/proc/${p}/stat`, "utf8").split(") ").pop()!.split(" ");
      return (Number(a[11]) + Number(a[12])) / 100;
    } catch {
      return 0;
    }
  });
const PARTS = [["the web process", PORT], ["the worker", PORT + 1]] as const;
const answers = (port: number) => fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(8000) }).then((r) => r.status, () => 0);
let pids: number[] = [];
try {
  for (const [name, port] of PARTS) {
    let s = 0;
    for (const end = Date.now() + 90_000; Date.now() < end && !(s = await answers(port)); ) await sleep(400);
    check(`${name} answers`, s > 0, [s, log.slice(-600)]);
  }
  pids = family(c.pid!);
  c.stdout.destroy();
  c.stderr.destroy();
  // Pages that draw, one that is not there, and a call nobody may make: whatever they log goes nowhere.
  for (const [, port] of PARTS) for (const u of ["/", "/not-here", "/api/table"]) await fetch(`http://127.0.0.1:${port}${u}`, { signal: AbortSignal.timeout(8000) }).then((r) => r.text(), () => "");
  // The worker is stopped once: the start script says so into the closed log, and starts it again.
  const [worker] = pids.filter((p) => { try { return readFileSync(`/proc/${p}/environ`, "utf8").includes("RN_ROLE=worker"); } catch { return false; } });
  check("the worker is there", !!worker, pids);
  if (worker) process.kill(worker, "SIGKILL");
  await sleep(1500);
  for (const [name, port] of PARTS) {
    let s = 0;
    for (const end = Date.now() + 60_000; Date.now() < end && !(s = await answers(port)); ) await sleep(400);
    check(`its log closed, ${name} still answers`, s > 0, s);
  }
  await sleep(4000);
  pids = family(c.pid!);
  const a = used(pids);
  await sleep(4000);
  const most = Math.max(...used(pids).map((x, i) => x - a[i]));
  check("...and none of them keeps a processor busy", most < 2, `${most.toFixed(1)} s of processor in 4 s`);
  c.kill("SIGTERM");
  for (const end = Date.now() + 28_000; Date.now() < end && c.exitCode === null && c.signalCode === null; ) await sleep(200);
  check("...and an ordinary stop stops them all", c.exitCode !== null && family(c.pid!).length === 1 && !pids.some((p) => existsSync(`/proc/${p}`)), [c.exitCode, c.signalCode, pids.filter((p) => existsSync(`/proc/${p}`))]);
} finally {
  for (const p of pids) if (existsSync(`/proc/${p}`)) try { process.kill(p, "SIGKILL"); } catch { /* It has stopped. */ }
  if (c.exitCode === null) c.kill("SIGKILL");
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
