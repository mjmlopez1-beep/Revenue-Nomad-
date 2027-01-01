/**
 * A save never holds the server's one thread for long, and never loses or cuts anything (lib/table.ts flush,
 * lib/stateCopy.ts), in process, on a made-up state the size of production's (about 14 MB). No server, no real data:
 *
 *   npx tsx scripts/test-save.mts
 *
 *  1. cloneSliced gives what structuredClone gives (shared references, cycles, holes, undefined, an own "__proto__"
 *     key, a Date), and stringifySliced gives the very text JSON.stringify gives.
 *  2. A save on the 14 MB state: the thread is never held longer than about 150 ms (the longest gap between the ticks
 *     of a 5 ms timer, the median of five saves). The same save with RN_SAVE_SLICE_MS=0 is printed beside it.
 *  3. 130 changes made at once, with more arriving while a save is under way, all land, in memory at once and in the
 *     file once saved() says so; a change that throws is refused alone. The state file, read again and again
 *     meanwhile, is always whole valid JSON.
 *  4. Shutdown: a process told to stop (SIGTERM, then exit, as Next does it) with changes waiting and a save under way
 *     leaves every one of them in the file, whole; one with nothing waiting writes nothing.
 */
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A made-up state: `n` facts and a ledger a third as long. 55,000 facts make about 14 MB. */
function madeUpState(n: number) {
  const values: Record<string, unknown> = {};
  for (let i = 0; i < n; i++) values[`c_sv${i}.about`] = { value: `Made-up words about company number ${i}. `.repeat(3), by: "website", at: "2026-11-01T00:00:00.000Z", status: "live" };
  const ledger = Array.from({ length: Math.floor(n / 3) }, (_, i) => ({ memberId: `mem_sv${i % 300}`, delta: 1, reason: "fill", ref: `c_sv${i}.about`, at: "2026-11-01T00:00:00.000Z" }));
  return { values, ledger };
}
function setUp(dir: string, n: number) {
  mkdirSync(path.join(dir, "data"), { recursive: true });
  process.env.RN_DATA_DIR = path.join(dir, "data");
  // A made-up seed of its own, so the real one is never opened.
  process.env.RN_INTEL_SEED = path.join(dir, "seed.json");
  writeFileSync(process.env.RN_INTEL_SEED, JSON.stringify({ members: [{ id: "mem_sv1", name: "Ari Saveqb", email: "sv1@example.com", title: "Fractional CMO", token: "tok-save-1-x0000" }], companies: [], engagements: [], contacts: [] }));
  const file = path.join(dir, "data", "intel.json");
  if (n >= 0) writeFileSync(file, JSON.stringify(madeUpState(n)));
  return file;
}
type Drafts = { setupDrafts?: Record<string, unknown> };
const put = (id: string, v: unknown) => (s: Drafts) => void ((s.setupDrafts ??= {})[id] = v);

/* ---------- the process that is told to stop (4) ---------- */
if (process.argv[2] === "child") {
  const [, , , dir, mode] = process.argv;
  setUp(dir, -1);
  process.env.RN_SLOW = "off";
  const TB = await import("../lib/table");
  const T = TB.tableInternals;
  // As Next's own handler: the signal ends the process through process.exit.
  process.on("SIGTERM", () => process.exit(0));
  await T.mutate(put("first", 1) as never);
  await TB.saved();
  if (mode === "waiting") {
    // One change in memory and its write under way, two more changes behind it, none awaited.
    void T.mutate(put("under-way", 2) as never);
    await sleep(8);
    void T.mutate(put("queued-a", 3) as never);
    void T.mutate(((s: Drafts) => {
      (s.setupDrafts ??= {})["half"] = "spoiled";
      throw new Error("no");
    }) as never).catch(() => {});
    void T.mutate(put("queued-b", 4) as never);
  }
  process.kill(process.pid, "SIGTERM");
  await sleep(5000);
  process.exit(3);
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 600)}`);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-save-"));

try {
  /* ---------- 1. the copy and the JSON ---------- */
  const C = await import("../lib/stateCopy");
  {
    const shared = { n: 1, list: [1, 2, { deep: true }] };
    const holes: unknown[] = [1, , 3];
    holes.length = 6;
    const odd = JSON.parse('{"__proto__":{"x":1},"a":[]}') as Record<string, unknown>;
    const cyc: Record<string, unknown> = { name: "loop" };
    cyc.self = cyc;
    const src = { a: shared, b: { again: shared, u: undefined, nil: null, t: true, s: "é \"q", big: 1e21, neg: -0 }, holes, odd, when: new Date(86_400_000), set: new Set([1]), cyc, empty: {}, none: [] };
    const want = structuredClone(src);
    for (const slice of [20, 0.0001]) {
      const got = await C.cloneSliced(src, slice);
      check(`a sliced copy equals structuredClone's (slice ${slice} ms)`, isDeepStrictEqual(got, want), { got });
      check(`an object reached twice is copied once, a cycle stays a cycle, and nothing is shared with the original (slice ${slice} ms)`, got.a === got.b.again && got.cyc.self === got.cyc && got.a !== shared && got.a.list !== shared.list && got.when !== src.when && got.when.getTime() === 86_400_000);
      check(`holes, undefined and an own "__proto__" key are kept (slice ${slice} ms)`, !(1 in got.holes) && got.holes.length === 6 && "u" in got.b && Object.keys(got.odd).join() === "__proto__,a" && Object.getPrototypeOf(got.odd) === Object.prototype);
    }
    let refused = false;
    try {
      await C.cloneSliced({ f: () => 1 });
    } catch (e) {
      refused = (e as Error).name === "DataCloneError";
    }
    check("what structuredClone refuses is refused the same way", refused);

    const wide = Object.fromEntries(Array.from({ length: 70 }, (_, i) => [`k${i}`, { i, at: new Date(i * 1000), skip: undefined, list: Array.from({ length: 40 }, (_, j) => (j % 7 ? { j } : undefined)) }]));
    const texts: unknown[] = [
      { values: wide, ledger: Array.from({ length: 300 }, (_, i) => ({ i, f: () => 1, u: undefined, s: Symbol("x") })), "quo\"te": 1, u: undefined, fn: () => 1, n: [NaN, Infinity, -0, 1e21], nested: { a: { b: { c: { d: { e: wide } } } } }, withToJson: { toJSON: () => ({ replaced: true }) }, list: [undefined, () => 1, null, wide], "": "", 10: "ten", 2: "two" },
      [1, wide, undefined],
      "just text",
      null,
      {},
      [],
    ];
    let same = true;
    for (const v of texts) for (const slice of [20, 0.0001]) if ((await C.stringifySliced(v, slice)) !== JSON.stringify(v)) same = false;
    check("sliced JSON is the very text JSON.stringify gives", same);
    const loop: Record<string, unknown> = {};
    loop.me = loop;
    check("a cycle is refused as JSON.stringify refuses it", await C.stringifySliced(loop).then(() => false, (e) => e instanceof TypeError));
  }

  /* ---------- 2. a save on a state of production's size ---------- */
  const file = setUp(dir, 55_000);
  const bytes = statSync(file).size;
  check("the made-up state is of production's size (13 to 17 MB)", bytes > 13e6 && bytes < 17e6, bytes);
  const TB = await import("../lib/table");
  const S = await import("../lib/slow");
  const T = TB.tableInternals;
  const s0 = await TB.loadState();
  check("the big copy and the big JSON are right too", isDeepStrictEqual(await C.cloneSliced(s0), s0) && (await C.stringifySliced(s0)) === JSON.stringify(s0));

  /** The longest the thread stood still during `work`: the longest gap between the ticks of a 5 ms timer. */
  const gapDuring = async (work: () => Promise<unknown>) => {
    await sleep(60);
    let worst = 0;
    let last = performance.now();
    const iv = setInterval(() => {
      const now = performance.now();
      worst = Math.max(worst, now - last - 5);
      last = now;
    }, 5);
    await work();
    await sleep(20);
    clearInterval(iv);
    return Math.round(worst);
  };
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  // A change is answered from memory; saved() waits for its write to the disk, so each save is measured whole.
  const save = (v: unknown) => T.mutate(put("mem_sv1", v) as never).then(() => TB.saved());
  await T.mutate(put("warm", 0) as never); // the day's first save also writes the daily backup
  await TB.saved();
  const sliced: number[] = [];
  for (let i = 0; i < 5; i++) sliced.push(await gapDuring(() => save({ run: i })));
  process.env.RN_SAVE_SLICE_MS = "0";
  const whole: number[] = [];
  for (let i = 0; i < 5; i++) whole.push(await gapDuring(() => save({ whole: i })));
  delete process.env.RN_SAVE_SLICE_MS;
  console.log(`     longest hold of the thread per save, ms: sliced ${sliced.join(" ")} (median ${median(sliced)}); in one piece ${whole.join(" ")} (median ${median(whole)})`);
  check("a save on a 14 MB state never holds the thread longer than about 150 ms", median(sliced) <= 150, sliced);
  check("and holds it for less than a save in one piece did", median(sliced) < median(whole), { sliced, whole });
  const totals = S.slowTotals();
  check("the save's parts are still counted by name", ["state.clone", "state.json", "state.disk", "state.snapshot"].every((k) => totals[k]?.n >= 10), Object.keys(totals));
  check("the daily backup was written with the first save", readdirSync(path.join(dir, "data", "backups")).some((f) => /^intel-\d{4}-\d{2}-\d{2}\.json\.gz$/.test(f)));

  /* ---------- 3. many changes at once ---------- */
  {
    const onDisk = () => JSON.parse(readFileSync(file, "utf8")) as Drafts & { ledger?: unknown[]; values?: Record<string, unknown> };
    let reads = 0;
    let cut = 0;
    let reading = true;
    const reader = (async () => {
      while (reading) {
        try {
          const d = onDisk();
          if (!Array.isArray(d.ledger) || Object.keys(d.values ?? {}).length !== 55_000) cut++;
        } catch {
          cut++;
        }
        reads++;
        await sleep(15);
      }
    })();
    const before = TB.stateVersion();
    const order: number[] = [];
    const jobs: Promise<unknown>[] = [];
    for (let i = 0; i < 100; i++) jobs.push(T.mutate(((s: Drafts) => (order.push(i), put(`many-${i}`, i)(s), i)) as never));
    const bad = T.mutate(((s: Drafts) => {
      (s.setupDrafts ??= {})["spoiled"] = true;
      throw new Error("refused on purpose");
    }) as never).then(() => "landed", (e: Error) => e.message);
    // More arrive while the first save is under way.
    for (let wave = 0; wave < 3; wave++) {
      await sleep(25);
      for (let i = 0; i < 10; i++) {
        const n = 100 + wave * 10 + i;
        jobs.push(T.mutate(((s: Drafts) => (order.push(n), put(`many-${n}`, n)(s), n)) as never));
      }
    }
    const outs = await Promise.all(jobs);
    const inMemory = TB.stateVersion() - before;
    await TB.saved();
    reading = false;
    await reader;
    const now = (await TB.loadState()) as unknown as Drafts;
    const disk = onDisk();
    const all = Array.from({ length: 130 }, (_, i) => i);
    check("130 changes made at once each get their own answer", isDeepStrictEqual(outs, all), outs.slice(0, 5));
    check("they ran in the order they were made", isDeepStrictEqual(order.filter((n, i) => order.indexOf(n) === i), all), order.slice(0, 12));
    check("all 130 are in the state in memory", all.every((i) => now.setupDrafts?.[`many-${i}`] === i));
    check("all 130 are in the file", all.every((i) => disk.setupDrafts?.[`many-${i}`] === i));
    check("a change that throws is refused alone, and nothing of it is kept", (await bad) === "refused on purpose" && !("spoiled" in (now.setupDrafts ?? {})) && !("spoiled" in (disk.setupDrafts ?? {})), await bad);
    check("they were saved in batches, not one write each", inMemory >= 2 && inMemory <= 12, inMemory);
    check(`the state file was whole valid JSON every time it was read meanwhile (${reads} reads)`, reads >= 3 && cut === 0, { reads, cut });
    check("the file is the state in memory, to the letter", readFileSync(file, "utf8") === JSON.stringify(now));
    check("no temporary file is left", !readdirSync(path.join(dir, "data")).some((f) => f.endsWith(".tmp")), readdirSync(path.join(dir, "data")));
  }

  /* ---------- 4. shutdown ---------- */
  {
    const cdir = path.join(dir, "child");
    const cfile = setUp(cdir, 30_000);
    const child = (mode: string) => spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "child", cdir, mode], { encoding: "utf8", timeout: 60_000, env: { ...process.env, RN_DATA_DIR: "", RN_INTEL_SEED: "" } });
    const r = child("waiting");
    const d = JSON.parse(readFileSync(cfile, "utf8")) as Drafts & { values: Record<string, unknown> };
    check("the process stopped on the signal", r.status === 0, { status: r.status, err: (r.stderr ?? "").slice(-300) });
    check("every change waiting at shutdown is in the file: the one being saved and the ones behind it", isDeepStrictEqual(d.setupDrafts, { first: 1, "under-way": 2, "queued-a": 3, "queued-b": 4 }), d.setupDrafts);
    check("the file is whole, with everything that was there before", Object.keys(d.values).length === 30_000);
    check("the log says how many were saved, in a count only", /state: 3 waiting changes saved at exit/.test(r.stdout ?? ""), (r.stdout ?? "").slice(-300));
    check("no temporary file of the exit save is left", !readdirSync(path.join(cdir, "data")).some((f) => f.endsWith(".exit.tmp")));
    const text = readFileSync(cfile, "utf8");
    const r2 = child("idle");
    check("a shutdown with nothing waiting writes nothing more", r2.status === 0 && readFileSync(cfile, "utf8") === text && !/saved at exit/.test(r2.stdout ?? ""), { status: r2.status, out: (r2.stdout ?? "").slice(-200) });
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
