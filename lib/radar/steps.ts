/**
 * Work over the whole table, in steps (owner, Dec 21, 2026: no pause of the server's one thread over 200 ms).
 *
 * Crystal Ball's whole-table passes (lib/radar/signals.ts) are generators that yield every STEP_EVERY + 1 items. Run
 * with runSync they are the plain function, as before. Run with runSliced they give the thread back every SLICE_MS, so
 * a member's table, a page or a save waits at most one slice. The answer is the same either way: one code path, run to
 * the end on the one state it was given (a served state never changes in place).
 *
 * Pure: nothing from lib/table.ts.
 *
 * Each run is named, and the longest stretch between two hand-backs is measured: one over STRETCH_SAY_MS is said in the
 * log by the pass's name and the step it was in ("slow stretch detect 4210ms at fills"), never a member or a company.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { say, took } from "../slow";
export { STEP_EVERY, runSync } from "../stepping";

/** The thread is given back after this long. */
const SLICE_MS = () => {
  const n = Number(process.env.RN_SLICE_MS);
  return Number.isFinite(n) && n > 0 ? n : 25;
};

/** The thread back to everything waiting (a timer, a request, the save), then on. */
export const handBack = (): Promise<void> => new Promise((r) => setImmediate(r));

/** A stretch this long or longer is said in the log. */
const STRETCH_SAY_MS = () => {
  const n = Number(process.env.RN_STRETCH_SAY_MS);
  return Number.isFinite(n) && n > 0 ? n : 100;
};
/** The step a pass is in (a fixed name), set by the pass as it goes: the log says where a long stretch was. */
let stepName = "";
export const stepAt = (name: string): void => {
  if (stepClock) {
    const now = performance.now();
    if (stepClock.at) stepClock.ms.set(stepClock.at, (stepClock.ms.get(stepClock.at) ?? 0) + now - stepClock.t);
    stepClock.at = name;
    stepClock.t = now;
  }
  stepName = name;
};
/** For the benches: time spent in each step (between one stepAt and the next), while on. */
let stepClock: { at: string; t: number; ms: Map<string, number> } | null = null;
export const stepTimes = (on: boolean): Record<string, number> => {
  const out = stepClock ? Object.fromEntries([...stepClock.ms].map(([k, v]) => [k, Math.round(v)])) : {};
  stepClock = on ? { at: "", t: performance.now(), ms: new Map() } : null;
  return out;
};
type StretchTally = { n: number; max: number; at: string; /** Runs that ended: every other stretch ended by giving the thread back. */ runs: number };
const stretches = new Map<string, StretchTally>();
/** For the checks and the benches: per pass, how many stretches and the longest, with the step it ended in. */
export const stretchStats = (): Record<string, StretchTally> => Object.fromEntries([...stretches].map(([k, t]) => [k, { ...t, max: Math.round(t.max) }]));
export const stretchReset = (): void => stretches.clear();
function stretchDone(name: string, t0: number, from: string, ended = false) {
  const ms = performance.now() - t0;
  const t = stretches.get(name) ?? { n: 0, max: 0, at: "", runs: 0 };
  t.n++;
  if (ended) t.runs++;
  if (ms > t.max) {
    t.max = ms;
    t.at = from === stepName ? stepName : `${from}..${stepName}`;
  }
  stretches.set(name, t);
  if (ms >= STRETCH_SAY_MS()) {
    took(`stretch.${name}`, t0);
    say(`slow stretch ${name} ${Math.round(ms)}ms at ${from === stepName ? stepName || "start" : `${from || "start"}..${stepName}`}`);
  }
}

/**
 * When the first run of this turn of the loop began. Every run in one turn shares one slice: a row of short ones (a pass, then
 * the next one, each under a slice) or ten answers that begin together would else hold the thread for all of them in one go.
 */
let turnAt = 0;
function turnFrom(): number {
  if (turnAt) return turnAt;
  const at = (turnAt = performance.now());
  setImmediate(() => void (turnAt === at && (turnAt = 0)));
  return at;
}

/**
 * Run the steps to the end, giving the thread back every SLICE_MS. `name`: the pass, for the log (a fixed name). Passes under
 * way together take one slice each turn of the loop (inTurn): with handBack every one of them ran in the same turn, a hold of
 * a slice for each member waiting.
 */
export async function runSliced<T>(g: Generator<void, T>, name = "pass"): Promise<T> {
  const slice = SLICE_MS();
  stepName = "";
  let t0 = performance.now();
  let turn = turnFrom();
  let from = stepName;
  for (;;) {
    stepName = from;
    const r = g.next();
    const step = stepName;
    if (r.done) {
      stretchDone(name, t0, from, true);
      return r.value;
    }
    if (performance.now() - turn >= slice) {
      stretchDone(name, t0, from);
      from = step;
      await inTurn();
      t0 = performance.now();
      turn = turnFrom();
    } else from = step;
  }
}

/**
 * One at a time, one turn of the loop each: every caller waiting on the same pass wakes at once when it is done, and
 * their own work after it (a member's days, about 100 ms each on production's table) would run back to back, holding
 * the thread for all of them. Each waits its turn here instead, and the thread is given back between turns.
 *
 * A member's whole first list (inOrder) is a long job, one of many right after a start. Mixed slice by slice, all of them
 * end late, and everyone's half-made work is in memory at once. So of the jobs waiting, the one that came first takes the
 * turn, until it is done or waits for something else. All other work (a short read, a pass they share) has every other
 * turn, so it never stands behind them.
 */
const turns: (() => void)[] = [];
/** The long jobs' waiting turns, by the job's number: the lowest came first. */
const jobTurns = new Map<number, (() => void)[]>();
const job = new AsyncLocalStorage<number | null>();
let jobs = 0;
let jobLast = false;
/**
 * RN_LIST_ORDER=off: first lists take their turns mixed with everything else, and a page from lists already worked out waits in
 * line with them (lib/targetsPage.ts targetsKept), as before. Read at each list, so it needs no new build.
 */
export const ordered = (): boolean => process.env.RN_LIST_ORDER !== "off";
/** Run `fn` as a long job, one after another in the order they came (above). */
export const inOrder = <T>(fn: () => Promise<T>): Promise<T> => (ordered() ? job.run(++jobs, async () => (await inTurn(), fn())) : fn());
/** Above every list's number: an assistant's call goes behind the members' lists, whichever came first. */
const CALLS = 1e9;
/** While lists wait, one of this many of their turns is a call's: a page may be waiting for something a call began to work out. */
const CALL_EVERY = 4;
let sinceCall = 0;
/**
 * Run one call of a member's assistant (lib/mcp/server.ts), short or long. Its first turn comes as any short read's does, so a
 * short call never stands behind the long jobs. What is left after that turn is a long job behind every member's list
 * (inOrder): nobody at a screen waits for it. So however many calls are under way, a page's short reads have every other
 * turn, and a first list has three of every four of the rest.
 */
export const besideAll = async <T>(fn: () => Promise<T>): Promise<T> => (await forAll(inTurn), ordered() ? job.run(CALLS + ++jobs, fn) : fn());
/** Run `fn`, work others wait for too, in no job: it never waits for the job of whoever asked first. */
export const forAll = <T>(fn: () => T): T => job.run(null, fn);
/** Whether this runs in a long job (inOrder). */
export const inJob = (): boolean => !!job.getStore();
function takeTurn(): (() => void) | undefined {
  if (jobTurns.size && (!jobLast || !turns.length)) {
    const waiting = [...jobTurns.keys()];
    const calls = waiting.filter((n) => n > CALLS);
    const first = Math.min(...(calls.length && ++sinceCall >= CALL_EVERY ? calls : waiting));
    if (first > CALLS) sinceCall = 0;
    const l = jobTurns.get(first)!;
    const go = l.shift();
    if (!l.length) jobTurns.delete(first);
    jobLast = true;
    return go;
  }
  jobLast = false;
  return turns.shift();
}
let turning = false;
function nextTurn() {
  turnAt = 0;
  const go = takeTurn();
  if (!go) {
    turning = false;
    return;
  }
  go();
  setImmediate(nextTurn);
}
export function inTurn(): Promise<void> {
  return new Promise((r) => {
    const n = job.getStore();
    if (!n) turns.push(r);
    else {
      const l = jobTurns.get(n);
      if (l) l.push(r);
      else jobTurns.set(n, [r]);
    }
    if (!turning) {
      turning = true;
      setImmediate(nextTurn);
    }
  });
}
