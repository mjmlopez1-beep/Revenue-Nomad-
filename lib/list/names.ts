/**
 * Where each company's name comes in the lists' order (app/post: a.localeCompare(b)), as a number: comparing two names as text
 * is most of what sorting 24,000 companies costs, and nearly every member's list holds the same names. Two names the
 * order holds equal have one number. Server side only.
 */
import { runSync, sortSteps, type Steps } from "../stepping";

const order = new Intl.Collator();
let names: string[] = [];
let places: number[] = [];
let known = new Map<string, number>();
/** Past this many names nobody asked for in a while, the table is made again from the list at hand. */
const MAX = 400_000;

function* rebuild(all: string[]): Steps<void> {
  const xs = yield* sortSteps([...new Set(all)], order.compare);
  // In one piece: a list of another member's never meets a table half made.
  names = [];
  places = [];
  known = new Map();
  let p = 0;
  for (const x of xs) {
    if (names.length && order.compare(names[names.length - 1], x) === 0) known.set(x, p);
    else {
      p++;
      names.push(x);
      places.push(p);
      known.set(x, p);
    }
  }
}
/** A name nobody had yet, between its neighbours. False when there is no number left between them. */
function add(x: string): boolean {
  let lo = 0;
  let hi = names.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (order.compare(names[mid], x) < 0) lo = mid + 1;
    else hi = mid;
  }
  if (lo < names.length && order.compare(names[lo], x) === 0) {
    known.set(x, places[lo]);
    return true;
  }
  const a = lo ? places[lo - 1] : (places[0] ?? 1) - 2;
  const b = lo < places.length ? places[lo] : a + 2;
  const p = (a + b) / 2;
  if (!(p > a && p < b)) return false;
  names.splice(lo, 0, x);
  places.splice(lo, 0, p);
  known.set(x, p);
  return true;
}
/** The sort under way: one at a time, for every list that needs it. */
let sorting: Steps<void> | null = null;
export const rankOf = (rows: readonly { name: string }[]): Float64Array => runSync(rankSteps(rows));
/** rankOf in steps (lib/stepping.ts). */
export function* rankSteps(rows: readonly { name: string }[]): Steps<Float64Array> {
  let cut = false;
  for (;;) {
    // Being sorted for another member's list, which holds nearly the same names: pushed on together, and asked again.
    if (sorting) {
      const run = sorting;
      if (run.next().done) {
        if (sorting === run) sorting = null;
      } else {
        yield;
        continue;
      }
    }
    const fresh = new Set<string>();
    for (const r of rows) if (!known.has(r.name)) fresh.add(r.name);
    // Many at once (the first list), or a table grown past its use: sorted whole.
    if (known.size > MAX && !cut) {
      cut = true;
      sorting = rebuild(rows.map((r) => r.name));
      continue;
    }
    if (fresh.size <= 200) for (const x of fresh) if (add(x)) fresh.delete(x);
    if (!fresh.size) break;
    sorting = rebuild([...known.keys(), ...fresh]);
  }
  const out = new Float64Array(rows.length);
  for (let i = 0; i < rows.length; i++) out[i] = known.get(rows[i].name)!;
  return out;
}
