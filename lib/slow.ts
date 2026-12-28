/**
 * Where the server's one thread goes, said in the log when it is slow.
 *
 * Merlin serves every member from one Node thread: a piece of work that runs for seconds holds every other request,
 * static files included. Production gave no sign of which piece it was (2026-12-09: pages took 10 to 100 seconds and
 * the log was empty). Now:
 *
 *  - `timed(label, work)` measures a piece of work. One that takes SECTION_MS or longer is said at once
 *    ("slow section crystal 2140ms").
 *  - every WINDOW_MS, when the thread stood still for PAUSE_MS or longer at a stretch, one line says the longest pause
 *    and where the window's time went ("slow loop pause 3210ms; table.full 2900ms x1, state.write 410ms x3").
 *  - `slowRequest` says a request that took REQUEST_MS or longer, by its method, path and query keys.
 *
 * Only names and numbers are ever written: never a member, a company, an id or a query value. Path parts that look
 * like an id are written ":id". Lines are capped per minute, so a bad hour cannot flood the log.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { monitorEventLoopDelay, PerformanceObserver, constants as perfConstants, type IntervalHistogram } from "node:perf_hooks";
import type { Steps } from "./stepping";

const num = (v: string | undefined, d: number) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
/** RN_SLOW=off turns every line off (the measuring stays: it costs two clock reads). */
const on = () => process.env.RN_SLOW !== "off";
const SECTION_MS = () => num(process.env.RN_SLOW_SECTION_MS, 1500);
const PAUSE_MS = () => num(process.env.RN_SLOW_PAUSE_MS, 750);
const REQUEST_MS = () => num(process.env.RN_SLOW_REQUEST_MS, 3000);
const WINDOW_MS = 15_000;
const LINES_A_MINUTE = 40;

type Tally = { ms: number; n: number; max: number; what?: string };
/** The job the code runs for (`named`), one for every copy of this module in the process. */
const g = globalThis as { __merlinWork?: AsyncLocalStorage<string> };
const work = (g.__merlinWork ??= new AsyncLocalStorage<string>());
/** Run `fn` as part of `name` (a fixed name: "job investors"), so a slow save it makes says so. */
export const named = <T>(name: string, fn: () => T): T => work.run(name, fn);
export const nameNow = (): string | undefined => work.getStore();
let windowSections = new Map<string, Tally>();
const totals = new Map<string, Tally>();
let lines = 0;
let linesMinute = 0;
let dropped = 0;

/** One line, within the minute's cap. */
export function say(line: string) {
  if (!on()) return;
  const minute = Math.floor(Date.now() / 60_000);
  if (minute !== linesMinute) {
    if (dropped) console.log(`slow (and ${dropped} more lines not written)`);
    linesMinute = minute;
    lines = 0;
    dropped = 0;
  }
  if (lines >= LINES_A_MINUTE) {
    dropped++;
    return;
  }
  lines++;
  console.log(line);
}

/** Work this long says what it was, when it can (`what`: fixed names only). */
const WHAT_MS = 100;
function note(label: string, ms: number, what?: () => string) {
  const is = what && ms >= Math.min(WHAT_MS, SECTION_MS()) ? what() : "";
  for (const m of [windowSections, totals]) {
    const t = m.get(label) ?? { ms: 0, n: 0, max: 0 };
    t.ms += ms;
    t.n++;
    if (ms > t.max) {
      t.max = ms;
      t.what = is || undefined;
    }
    m.set(label, t);
  }
  if (totals.size > 500) totals.clear();
  if (ms >= SECTION_MS()) say(`slow section ${label}${is ? ` (${is})` : ""} ${Math.round(ms)}ms`);
}

let hist: IntervalHistogram | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
/**
 * The garbage collector's pauses in the window (2026-12-21: production's pauses of 5 to 7 s said "nothing timed", with
 * the heap at 950 MB and more of a 1 GB cap). A full pass ("gc.major") counts apart from the small ones ("gc.minor").
 */
let gcWindow = { major: { ms: 0, n: 0, max: 0 }, minor: { ms: 0, n: 0, max: 0 } };
const gcTotals = { major: { ms: 0, n: 0, max: 0 }, minor: { ms: 0, n: 0, max: 0 } };
let gcObs: PerformanceObserver | null = null;
export function watchGc(): void {
  if (gcObs) return;
  try {
    gcObs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const kind = (e as unknown as { detail?: { kind?: number } }).detail?.kind;
        const k = kind === perfConstants.NODE_PERFORMANCE_GC_MAJOR ? "major" : "minor";
        for (const t of [gcWindow[k], gcTotals[k]]) {
          t.ms += e.duration;
          t.n++;
          if (e.duration > t.max) t.max = e.duration;
        }
      }
    });
    gcObs.observe({ entryTypes: ["gc"] });
    (gcObs as unknown as { unref?: () => void }).unref?.();
  } catch {
    gcObs = null;
  }
}
/** For the checks and the benches: the garbage collector's time since the process started. */
export const gcStats = () => ({
  major: { ms: Math.round(gcTotals.major.ms), n: gcTotals.major.n, max: Math.round(gcTotals.major.max) },
  minor: { ms: Math.round(gcTotals.minor.ms), n: gcTotals.minor.n, max: Math.round(gcTotals.minor.max) },
});
/** Start watching the thread (once per process; the first timed section or request starts it). */
export function watchLoop(): void {
  if (timer || !on()) return;
  watchGc();
  try {
    hist = monitorEventLoopDelay({ resolution: 20 });
    hist.enable();
  } catch {
    hist = null;
  }
  timer = setInterval(() => {
    const pause = hist ? hist.max / 1e6 : 0;
    hist?.reset();
    const sections = windowSections;
    windowSections = new Map();
    const gc = gcWindow;
    gcWindow = { major: { ms: 0, n: 0, max: 0 }, minor: { ms: 0, n: 0, max: 0 } };
    if (pause < PAUSE_MS()) return;
    // The collector's time in the window, beside the work timed: "gc.major 4100ms x3 (max 1900ms)".
    for (const k of ["major", "minor"] as const) if (gc[k].ms >= 50) sections.set(`gc.${k}`, { ...gc[k], max: gc[k].max });
    const top = [...sections]
      .sort((a, b) => b[1].ms - a[1].ms)
      .slice(0, 8)
      .map(([k, t]) => `${k} ${Math.round(t.ms)}ms x${t.n}${k.startsWith("gc.") || k.startsWith("stretch.") ? ` (max ${Math.round(t.max)}ms)` : t.what ? ` (${t.what})` : ""}`)
      .join(", ");
    const mem = process.memoryUsage();
    say(`slow loop pause ${Math.round(pause)}ms; ${top || "nothing timed"}; rss ${Math.round(mem.rss / 1048576)}MB heap ${Math.round(mem.heapUsed / 1048576)}MB${[...sizes].map(([k, b]) => ` ${k} ${(b / 1048576).toFixed(1)}MB`).join("")}`);
  }, WINDOW_MS);
  timer.unref?.();
}

/**
 * Run `work` and count its time under `label` (a fixed name, never a value from a request). A promise is timed until
 * it settles, which includes its waits: name those "…:all" where it matters. The answer (or the throw) is work's own.
 * `what` says which one a slow piece was (the job, the parts of the state): asked only when it was slow.
 */
export function timed<T>(label: string, work: () => T, what?: () => string): T {
  watchLoop();
  const t0 = performance.now();
  let out: T;
  try {
    out = work();
  } catch (e) {
    note(label, performance.now() - t0, what);
    throw e;
  }
  if (out && typeof (out as unknown as PromiseLike<unknown>).then === "function") {
    return (out as unknown as Promise<unknown>).then(
      (v) => (note(label, performance.now() - t0, what), v),
      (e) => {
        note(label, performance.now() - t0, what);
        throw e;
      },
    ) as unknown as T;
  }
  note(label, performance.now() - t0, what);
  return out;
}

/** `timed` for work in steps (lib/stepping.ts): its own time alone, without what ran between its steps. */
export function* timedSteps<T>(label: string, g: Steps<T>): Steps<T> {
  watchLoop();
  let ms = 0;
  try {
    for (;;) {
      const t0 = performance.now();
      let r: IteratorResult<void, T>;
      try {
        r = g.next();
      } finally {
        ms += performance.now() - t0;
      }
      if (r.done) return r.value;
      yield;
    }
  } finally {
    note(label, ms);
  }
}

/** Count the time since `t0` (performance.now()) under `label`: for a stretch of a longer function that has no function of its own. */
export function took(label: string, t0: number): void {
  watchLoop();
  note(label, performance.now() - t0);
}

/** A path with anything that could be an id written ":id" (a long part, or one with a digit). */
export function safePath(pathname: string): string {
  return pathname
    .split("/")
    .map((p) => (p.length > 24 || /\d/.test(p) ? ":id" : p))
    .join("/")
    .slice(0, 120);
}

/** Say a request that took long: its method, path and query keys (never a value). */
export function slowRequest(method: string, pathname: string, keys: string[], ms: number, status: number): void {
  watchLoop();
  if (ms < REQUEST_MS()) return;
  const q = keys.length ? `?${keys.map((k) => k.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24)).slice(0, 6).join("&")}` : "";
  say(`slow request ${method} ${safePath(pathname)}${q} ${Math.round(ms)}ms ${status}`);
}

const sizes = new Map<string, number>();
/** The latest size of something worth knowing in a slow window (the state file's bytes), said with the loop line. */
export function sized(label: string, bytes: number): void {
  sizes.set(label, bytes);
}

/** For admin Health and the checks: every label's time since the server started. */
export const slowTotals = (): Record<string, Tally> => Object.fromEntries([...totals].map(([k, t]) => [k, { ms: Math.round(t.ms), n: t.n, max: Math.round(t.max) }]));

/** Tests only. */
export function slowReset(): void {
  totals.clear();
  windowSections = new Map();
  lines = 0;
  dropped = 0;
}

/**
 * The perf suite's probe (scripts/test-perf-load.mts): the longest the thread stood still, and the 99th percentile,
 * since the last ask. Its own histogram (10 ms resolution), started on the first ask, so nothing runs until a check
 * asks. Answered by GET /api/health?loop=1 only with RN_LOOP_PROBE=1 (never in production).
 */
let probe: IntervalHistogram | null = null;
/** The probe's memory peaks since it was last read (MB): resident, the JS heap, and memory outside it (Buffers among it). */
type MemPeak = { rss: number; heapUsed: number; heapTotal: number; external: number; arrayBuffers: number };
let memPeak: MemPeak | null = null;
function sampleMem() {
  const u = process.memoryUsage();
  const mb = (x: number) => Math.round(x / 1048576);
  const now: MemPeak = { rss: mb(u.rss), heapUsed: mb(u.heapUsed), heapTotal: mb(u.heapTotal), external: mb(u.external), arrayBuffers: mb(u.arrayBuffers) };
  // The sample at the resident peak, whole: which part was large when the process was largest.
  if (!memPeak || now.rss > memPeak.rss) memPeak = now;
}
export function loopProbe(): { maxMs: number; p99Ms: number; mem?: MemPeak | null } | null {
  try {
    if (!probe) {
      probe = monitorEventLoopDelay({ resolution: 10 });
      probe.enable();
      setInterval(sampleMem, 250).unref();
      return { maxMs: 0, p99Ms: 0 };
    }
    sampleMem();
    const out = { maxMs: Math.round(probe.max / 1e6), p99Ms: Math.round(probe.percentile(99) / 1e6), mem: memPeak };
    memPeak = null;
    probe.reset();
    return out;
  } catch {
    return null;
  }
}
