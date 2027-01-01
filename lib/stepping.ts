/**
 * Work over a whole list in steps: a generator that yields now and then. Run with runSync it is the plain function; on the
 * server lib/radar/steps.ts runSliced gives the thread back between steps. One code path, so the answer is the same.
 *
 * Pure, for the page and the server alike.
 */
export type Steps<T> = Generator<void, T>;

/** Yield after this many items (a power of two less one, for `(++n & STEP_EVERY) === 0`). */
export const STEP_EVERY = 127;

/** Run the steps to the end, at once. */
export function runSync<T>(g: Steps<T>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/**
 * One piece of work, `key`'s own, that several callers may want at once: they push the same steps on together, and the work
 * is done once. `done` is asked first each time (the caller's own memo); a run that threw is dropped, and thrown on.
 */
export function* together<K extends object, T>(going: WeakMap<K, Steps<T>>, key: K, done: () => T | undefined, make: () => Steps<T>): Steps<T> {
  for (;;) {
    const hit = done();
    if (hit !== undefined) return hit;
    let g = going.get(key);
    if (!g) going.set(key, (g = make()));
    let r: IteratorResult<void, T>;
    try {
      r = g.next();
    } catch (e) {
      going.delete(key);
      throw e;
    }
    if (r.done) {
      going.delete(key);
      return r.value;
    }
    yield;
  }
}

/** xs.filter(test), in steps. */
export function* pick<T>(xs: readonly T[], test: (x: T) => boolean): Steps<T[]> {
  const out: T[] = [];
  for (let n = 0; n < xs.length; n++) {
    if (test(xs[n])) out.push(xs[n]);
    if ((n & STEP_EVERY) === STEP_EVERY) yield;
  }
  return out;
}
/** xs.filter(test).length, in steps. */
export function* count<T>(xs: readonly T[], test: (x: T) => boolean): Steps<number> {
  let k = 0;
  for (let n = 0; n < xs.length; n++) {
    if (test(xs[n])) k++;
    if ((n & STEP_EVERY) === STEP_EVERY) yield;
  }
  return k;
}
/** xs.forEach(f), in steps. */
export function* each<T>(xs: readonly T[], f: (x: T) => void): Steps<void> {
  for (let n = 0; n < xs.length; n++) {
    f(xs[n]);
    if ((n & STEP_EVERY) === STEP_EVERY) yield;
  }
}

/**
 * The first `k` of [...xs].sort(by), in steps: the same items in the same order (ties stay in the order of xs, as sort
 * keeps them). One look at each item, and only the ones that may be among the first are sorted.
 */
export function* firstOf<T>(xs: readonly T[], k: number, by: (a: T, b: T) => number): Steps<T[]> {
  if (k <= 0) return [];
  type At = { x: T; n: number };
  const order = (a: At, b: At) => by(a.x, b.x) || a.n - b.n;
  let best: At[] = [];
  let next: At[] = [];
  let last: At | null = null;
  const merge = () => {
    best = best.concat(next).sort(order).slice(0, k);
    next = [];
    last = best.length === k ? best[k - 1] : null;
  };
  for (let n = 0; n < xs.length; n++) {
    const a = { x: xs[n], n };
    if (!last || order(a, last) < 0) next.push(a);
    if (next.length >= 256) {
      merge();
      yield;
    } else if ((n & STEP_EVERY) === STEP_EVERY) yield;
  }
  merge();
  return best.map((a) => a.x);
}

/** [...xs].sort(by), in steps: runs of 512 sorted, then merged two by two. Stable, as sort is, so the order is the same. */
export function* sortSteps<T>(xs: readonly T[], by: (a: T, b: T) => number): Steps<T[]> {
  const RUN = 512;
  let from: T[] = [];
  for (let i = 0; i < xs.length; i += RUN) {
    for (const x of xs.slice(i, i + RUN).sort(by)) from.push(x);
    yield;
  }
  let to: T[] = new Array<T>(from.length);
  let at = 0;
  for (let w = RUN; w < from.length; w *= 2) {
    for (let lo = 0; lo < from.length; lo += 2 * w) {
      const mid = Math.min(lo + w, from.length);
      const hi = Math.min(lo + 2 * w, from.length);
      let a = lo;
      let b = mid;
      for (let k = lo; k < hi; k++) {
        to[k] = a < mid && (b >= hi || by(from[a], from[b]) <= 0) ? from[a++] : from[b++];
        if ((++at & 511) === 0) yield;
      }
    }
    [from, to] = [to, from];
  }
  return from;
}
