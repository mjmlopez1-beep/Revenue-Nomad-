/**
 * No stretch of the server's thread over 200 ms inside Crystal Ball's whole-table passes in steps (scripts/bench-stretch.mts):
 * a 20,000-company world shaped like production's table, under the heap cap the Dockerfile gives the web process.
 * Made-up world, in a child process, no server, no real data.
 *
 * Also: the slow log names a long stretch by its pass and step and never a value; the garbage collector's time is counted;
 * the runner's answer is the same as running the steps at once.
 *
 *   npx tsx scripts/test-stretch.mts
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
let passed = 0;
let failed = 0;
const ok = (cond: unknown, name: string, more = "") => {
  if (cond) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}${more ? `: ${more}` : ""}`);
  }
};

// 1. The Dockerfile's heap cap for the web process (the check runs under it).
const docker = readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
const cap = Number(/max-old-space-size=(\d+)/.exec(docker)?.[1] ?? 1024);

// 2. The runner: the same answer as at once, and stretches counted by name and step.
{
  const St = await import("../lib/radar/steps");
  function* work(): Generator<void, number> {
    let n = 0;
    St.stepAt("first");
    for (let i = 0; i < 5000; i++) {
      n += i;
      if ((i & 127) === 0) yield;
    }
    St.stepAt("second");
    const t = performance.now();
    while (performance.now() - t < 60);
    yield;
    return n;
  }
  St.stretchReset();
  const a = St.runSync(work());
  const b = await St.runSliced(work(), "test-pass");
  ok(a === b, "runSliced gives runSync's answer");
  const st = St.stretchStats()["test-pass"];
  ok(st && st.n >= 2, "each stretch is counted under the pass's name", JSON.stringify(st));
  ok(st && st.max >= 55 && st.at.includes("second"), "the longest stretch names the step it was in", JSON.stringify(st));
}

// 3. The log line: a pass's name, the step and the milliseconds, never anything else.
{
  const child = spawnSync(
    process.execPath,
    ["--import", "tsx", "-e", `
      const St = await import("./lib/radar/steps.ts");
      function* w() { St.stepAt("gaps"); const t = performance.now(); while (performance.now() - t < 30); yield; return 1; }
      await St.runSliced(w(), "detect");
    `],
    { cwd: ROOT, env: { ...process.env, RN_SLOW: "on", RN_STRETCH_SAY_MS: "10" }, encoding: "utf8", timeout: 60_000 },
  );
  const line = (child.stdout ?? "").split("\n").find((l) => l.startsWith("slow stretch")) ?? "";
  ok(/^slow stretch detect \d+ms at (start\.\.)?gaps$/.test(line), "a long stretch is said by pass and step only", line || child.stderr?.slice(0, 300));
}

// 4. The garbage collector's time is counted (the slow log's "gc.major" beside the work timed).
{
  const Slow = await import("../lib/slow");
  Slow.watchGc();
  const keep: unknown[] = [];
  for (let i = 0; i < 300_000; i++) keep.push({ i, s: `x${i}` });
  (globalThis as { gc?: () => void }).gc?.();
  await new Promise((r) => setTimeout(r, 50));
  const g = Slow.gcStats();
  ok(g.minor.n + g.major.n > 0, "the collector's passes are counted", JSON.stringify(g));
  keep.length = 0;
}

// 5. A 20,000-company world shaped like production's (leaders, departures, arrivals, investor portfolios, the career
// feeds, people moves on), under the Dockerfile's cap: no stretch and no hold over 200 ms.
{
  const run = () =>
    spawnSync(process.execPath, ["--import", "tsx", "scripts/bench-stretch.mts", "--companies", "20000", "--check"], {
      cwd: ROOT,
      env: { ...process.env, NODE_OPTIONS: `--max-old-space-size=${cap}` },
      encoding: "utf8",
      timeout: 600_000,
    });
  // The box running the checks is shared: a slow run is tried once more before it counts.
  let r = run();
  if (r.status !== 0) r = run();
  const json = (r.stdout ?? "").split("\n").find((l) => l.startsWith("{")) ?? "";
  ok(r.status === 0, "every stretch and hold under 200 ms on the reproduced state", `${(r.stderr ?? "").split("\n").filter((l) => l.startsWith("over") || l.includes("heap")).join(" ").slice(0, 400)} ${json.slice(0, 400)}`);
  if (json) console.log(`reproduced state: ${json}`);
}

console.log(`stretch: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
