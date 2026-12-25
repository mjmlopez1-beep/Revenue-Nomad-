/**
 * Two readers, one answer. The rules read a file first (values, pay, term, names); a second reader, Anthropic or the member's own
 * app, may say what it found, each value with the exact words it stands in. A value is stated only when
 *
 *   the rules find it said outright, once, and the second reader doesn't say otherwise, or
 *   the rules find it said less plainly, and the second reader found the very same value in the file, or
 *   the rules find nothing, and the second reader points at a sentence that says it of this very term (`plain`, check.ts).
 *
 * Everything else is a question: two values, two readers who disagree, a value the file doesn't hold, a point still in
 * [brackets]. So a second reader can settle a doubt or raise one, and never puts in a value that isn't written there. Pure.
 */

/** A value the rules found, and where. `key`: two of the same value have the same key. */
export interface Cand<T> {
  v: T;
  key: string;
  at: number;
  end: number;
  strong: boolean;
  open?: true;
}
/** What a second reader said: a value found in the file at a place, one it says is there and is not, or nothing. */
export type Said<T> = { v: T; at: number; end: number; open?: true; plain?: true } | "not there" | undefined;
export type Why = "none" | "two" | "open" | "clash";
export interface Settled<T> {
  sure: Cand<T> | null;
  /** What to offer when nothing is sure, the likeliest first. */
  offers: Cand<T>[];
  why: Why;
}

export const uniq = <T>(list: Cand<T>[]): Cand<T>[] => list.filter((c, i) => list.findIndex((x) => x.key === c.key) === i);

export function settle<T>(cands: Cand<T>[], said: Said<T>, keyOf: (v: T) => string): Settled<T> {
  const strong = uniq(cands.filter((c) => c.strong));
  const weak = uniq(cands.filter((c) => !c.strong && !strong.some((s) => s.key === c.key)));
  const all = [...strong, ...weak];
  const open = cands.some((c) => c.open);
  const why: Why = strong.length > 1 ? "two" : open ? "open" : "none";
  if (said === undefined) return strong.length === 1 && !cands.some((c) => c.open && c.key !== strong[0].key) ? { sure: strong[0], offers: all, why } : { sure: null, offers: all, why };
  // It named a value the file doesn't hold: nothing about it is sure any more.
  if (said === "not there") return { sure: null, offers: all, why: strong.length > 1 ? "two" : all.length ? "clash" : "none" };
  const key = keyOf(said.v);
  const theirs: Cand<T> = { v: said.v, key, at: said.at, end: said.end, strong: false, ...(said.open ? { open: true as const } : {}) };
  if (said.open) return { sure: null, offers: uniq([theirs, ...all]), why: "open" };
  if (strong.length === 1 && strong[0].key === key) return { sure: strong[0], offers: all, why };
  const same = weak.find((c) => c.key === key && !c.open);
  if (!strong.length && same) return { sure: same, offers: all, why };
  if (!all.length && said.plain) return { sure: theirs, offers: [theirs], why };
  return { sure: null, offers: uniq([...strong, theirs, ...weak]), why: strong.length ? "two" : "clash" };
}
