/**
 * Work over the whole table, in steps (owner, Dec 21, 2026: no pause of the server's one thread over 200 ms).
 *
 * Crystal Ball's whole-table passes (lib/radar/signals.ts) are generators that yield every STEP_EVERY + 1 items. Run
 * with runSync they are the plain function, as before. Run with runSliced they give the thread back every SLICE_MS, so
 * a member's table, a page or a save waits at most one slice. The answer is the same either way: one code path, run to
 * the end on the one state it was given (a served state never changes in place).
 *
 * Pure: nothing from lib/table.ts.
 */

/** Yield after this many items (a power of two less one, for `(++n & STEP_EVERY) === 0`). */
export const STEP_EVERY = 127;

/** The thread is given back after this long. */
const SLICE_MS = () => {
  const n = Number(process.env.RN_SLICE_MS);
  return Number.isFinite(n) && n > 0 ? n : 25;
};

/** Run the steps to the end, at once. */
export function runSync<T>(g: Generator<void, T>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** The thread back to everything waiting (a timer, a request, the save), then on. */
export const handBack = (): Promise<void> => new Promise((r) => setImmediate(r));

/** Run the steps to the end, giving the thread back every SLICE_MS. */
export async function runSliced<T>(g: Generator<void, T>): Promise<T> {
  const slice = SLICE_MS();
  let t0 = performance.now();
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
    if (performance.now() - t0 >= slice) {
      await handBack();
      t0 = performance.now();
    }
  }
}

/**
 * One at a time, one turn of the loop each: every caller waiting on the same pass wakes at once when it is done, and
 * their own work after it (a member's days, about 100 ms each on production's table) would run back to back, holding
 * the thread for all of them. Each waits its turn here instead, and the thread is given back between turns.
 */
const turns: (() => void)[] = [];
let turning = false;
function nextTurn() {
  const go = turns.shift();
  if (!go) {
    turning = false;
    return;
  }
  go();
  setImmediate(nextTurn);
}
export function inTurn(): Promise<void> {
  return new Promise((r) => {
    turns.push(r);
    if (!turning) {
      turning = true;
      setImmediate(nextTurn);
    }
  });
}
