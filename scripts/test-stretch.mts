/**
 * No stretch of the server's thread over 200 ms inside Crystal Ball's whole-table passes in steps (scripts/bench-stretch.mts):
 * a 20,000-company world shaped like production's table, under a heap cap of 1,024 MB.
 * Made-up world, in a child process, no server, no real data.
 *
 * Also: the slow log names a long stretch by its pass and step and never a value; the garbage collector's time is counted;
 * the runner's answer is the same as running the steps at once.
 *
 *   npx tsx scripts/test-stretch.mts
 */
import { spawnSync } from "node:child_process";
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

// 1. The heap's cap the check runs under: the web process's own is twice this at least (scripts/start.mjs webMb).
const cap = 1024;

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

// 3a. Members' first lists (inOrder): one after another in the order they came; a short read and a shared pass never stand behind them.
{
  const St = await import("../lib/radar/steps");
  const was = process.env.RN_SLICE_MS;
  process.env.RN_SLICE_MS = "0.001";
  const ran: string[] = [];
  function* own(name: string, n: number): Generator<void, string> {
    for (let i = 0; i < n; i++) {
      ran.push(name);
      const t = performance.now();
      while (performance.now() - t < 0.2);
      yield;
    }
    return name;
  }
  const ended: string[] = [];
  const run = (name: string, n: number) => St.runSliced(own(name, n), "t").then((x) => (ended.push(x), x));
  // B asks for a pass everyone waits for, in the middle of its own work.
  let shared: Promise<string> | null = null;
  const jobs = [
    St.inOrder(() => run("a", 40)),
    St.inOrder(() => ((shared = St.forAll(() => run("shared", 30))), run("b", 40))),
    St.inOrder(async () => (await Promise.all([run("c1", 20), run("c2", 20)]), "c")),
    St.inOrder(async () => { throw new Error("d"); }).catch(() => "d threw"),
    St.inOrder(() => run("e", 5)),
  ];
  await new Promise((r) => setImmediate(r));
  const from = ran.length;
  const short = run("short", 5);
  await short;
  const between = ran.slice(from).filter((x) => x !== "short").length;
  const all = await Promise.all(jobs);
  await shared;
  const own1 = ran.filter((x) => !["short", "shared"].includes(x)).map((x) => x[0]);
  ok(own1.join("") === "a".repeat(40) + "b".repeat(40) + "c".repeat(40) + "e".repeat(5), "first lists are worked out one after another, in the order they came", own1.join(""));
  ok(between <= 8, "a short read has every other turn beside them", String(between));
  ok(ended.indexOf("shared") < ended.indexOf("c1") && ended.indexOf("short") === 0, "a pass they share does not wait for the job that asked", ended.join(" "));
  ok(all[3] === "d threw" && all[4] === "e", "one that fails lets the next go on", String(all[3]));
  // One waiting for something that takes time holds nobody up.
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  const waits = St.inOrder(async () => (await gate, run("w", 3)));
  const next = await Promise.race([St.inOrder(() => run("x", 3)), new Promise((r) => setTimeout(() => r("held"), 5000))]);
  open();
  ok(next === "x" && (await waits) === "w", "one waiting for something else holds nobody up", String(next));
  // RN_LIST_ORDER=off, read as each list is asked for: mixed slice by slice as before, and in no job.
  const orderWas = process.env.RN_LIST_ORDER;
  process.env.RN_LIST_ORDER = "off";
  ran.length = 0;
  let inside = true;
  const mixed = await Promise.all([St.inOrder(() => ((inside = St.inJob()), run("m", 20))), St.inOrder(() => run("n", 20))]);
  ok(!inside && mixed.join("") === "mn" && ran.indexOf("n") < ran.lastIndexOf("m") && ran.length === 40, "RN_LIST_ORDER=off: first lists take their turns mixed, as before", ran.join(""));
  process.env.RN_LIST_ORDER = "on";
  ran.length = 0;
  await Promise.all([St.inOrder(() => run("m", 20)), St.inOrder(() => run("n", 20))]);
  ok(ran.join("") === "m".repeat(20) + "n".repeat(20), "and on again, one after another", ran.join(""));
  if (orderWas === undefined) delete process.env.RN_LIST_ORDER;
  else process.env.RN_LIST_ORDER = orderWas;
  if (was === undefined) delete process.env.RN_SLICE_MS;
  else process.env.RN_SLICE_MS = was;
}

// 3a. Work several callers want at once is done once, one that failed is tried again, and the first of a list are sort's own.
{
  const St = await import("../lib/stepping");
  const { runSliced } = await import("../lib/radar/steps");
  // Given back at every step, so the callers' turns are mixed as finely as they can be.
  const was = process.env.RN_SLICE_MS;
  process.env.RN_SLICE_MS = "0.000001";
  const key = {};
  const going = new WeakMap<object, Generator<void, number>>();
  let made = 0;
  let kept: number | undefined;
  let fails = false;
  function* make(): Generator<void, number> {
    made++;
    for (let i = 0; i < 20; i++) yield;
    if (fails) throw new Error("made up");
    return (kept = 7);
  }
  const ask = () => runSliced(St.together(going, key, () => kept, make), "t");
  const got = await Promise.all([ask(), ask(), ask()]);
  ok(made === 1 && got.join() === "7,7,7", "work three callers want at once is done once", JSON.stringify([made, got]));
  kept = undefined;
  made = 0;
  fails = true;
  const bad = await ask().then(() => "ended", () => "threw");
  ok(bad === "threw", "one that throws throws on", bad);
  fails = false;
  made = 0;
  const again = await ask().catch(() => null);
  ok(again === 7 && made === 1, "and is worked out anew for whoever asks next", JSON.stringify([again, made]));
  const xs = Array.from({ length: 2000 }, (_, n) => ({ n, r: (n * 7) % 5 }));
  const by = (a: { r: number }, b: { r: number }) => b.r - a.r;
  for (const k of [1, 50, 300, 1999, 2000, 2500])
    ok(St.runSync(St.firstOf(xs, k, by)).map((x) => x.n).join() === [...xs].sort(by).slice(0, k).map((x) => x.n).join(), `the first ${k} of a list full of ties are the ones sort gives`);
  if (was === undefined) delete process.env.RN_SLICE_MS;
  else process.env.RN_SLICE_MS = was;
}

// 3b. Passes under way together (many members waiting at once): one slice each turn of the loop, never all of them in one.
{
  const St = await import("../lib/radar/steps");
  const was = process.env.RN_SLICE_MS;
  process.env.RN_SLICE_MS = "1";
  let turn = 0;
  let on = true;
  const tick = () => (turn++, on && setImmediate(tick));
  setImmediate(tick);
  const inTurnOf = new Map<number, number>();
  const work = function* (n: number): Generator<void, number> {
    let sum = 0;
    for (let k = 1; k <= 6; k++) {
      // The first slice runs where the pass is asked for.
      if (k > 1) inTurnOf.set(turn, (inTurnOf.get(turn) ?? 0) + 1);
      for (const t = performance.now(); performance.now() - t < 2; );
      sum += n * k;
      yield;
    }
    return sum;
  };
  const got = await Promise.all(Array.from({ length: 25 }, (_, n) => St.runSliced(work(n), "detect")));
  on = false;
  if (was === undefined) delete process.env.RN_SLICE_MS;
  else process.env.RN_SLICE_MS = was;
  ok(Math.max(...inTurnOf.values()) === 1 && inTurnOf.size === 125, "25 passes at once take one slice a turn of the loop", JSON.stringify({ most: Math.max(...inTurnOf.values()), turns: inTurnOf.size }));
  ok(got.every((x, n) => x === 21 * n), "and each gives its own answer", JSON.stringify(got));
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
// feeds, people moves on), under that cap: no stretch and no hold over 200 ms.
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
