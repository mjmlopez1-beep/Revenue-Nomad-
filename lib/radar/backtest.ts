/**
 * Pure helpers for back-testing Crystal Ball (scripts/analysis/cb-backtest.mts): what was knowable
 * at a past cutoff, and how to count a prediction against what happened next. No state, no Node
 * imports, no member data: checked by scripts/test-backtest.mts.
 *
 * Dates on file are a month ("2025-03") or a year alone ("2025"). A year alone could be any of its
 * months, so every reading here is three-valued: "yes", "no", or "unsure" (the date's span
 * straddles the line). The back-test never uses an "unsure" seat as something known at the cutoff
 * (that would leak the future) and never counts one as a hit (that would flatter the model): it
 * counts them apart, so the report can say how much it could not read.
 */
import { monthSpan } from "./predict";

export type Tri = "yes" | "no" | "unsure";
export interface Span {
  from: number;
  to: number;
}

/** A month index (year * 12 + month - 1) as "YYYY-MM". */
export const ymOf = (k: number) => `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`;
/** "2025-03" as a month index, or null. A year alone is not a month. */
export const monthOf = (ym: string): number | null => {
  const s = /^\d{4}-\d{2}$/.test(ym) ? monthSpan(ym) : null;
  return s ? s.from : null;
};
/** A cutoff month as a time for the predictor: noon UTC on its first day (the same month in any time zone a server runs in). */
export const cutoffMs = (k: number) => Date.UTC(Math.floor(k / 12), k % 12, 1, 12);

/** Did it start before the cutoff month `t` (the cutoff is the first day of `t`)? */
export function startedBefore(start: Span | null, t: number): Tri {
  if (!start) return "unsure";
  return start.to < t ? "yes" : start.from >= t ? "no" : "unsure";
}

/** Did it start in the `h` months from the cutoff, [t, t + h)? */
export function startedIn(start: Span | null, t: number, h: number): Tri {
  if (!start) return "unsure";
  if (start.from >= t && start.to < t + h) return "yes";
  return start.to < t || start.from >= t + h ? "no" : "unsure";
}

/**
 * Had the seat ended before the cutoff month `t`? `end` is the end on file (null: none, or
 * "Ongoing"). A seat with no end on file is read as still going at every cutoff after its start.
 */
export function endedBefore(end: Span | null, t: number): Tri {
  if (!end) return "no";
  return end.to < t ? "yes" : end.from >= t ? "no" : "unsure";
}

/** The outcome window [t, t + h) is complete when its last month is no later than the last full month of data. */
export const windowComplete = (t: number, h: number, lastFullMonth: number) => t + h - 1 <= lastFullMonth;

/** The cutoff months from `first` to `last`, both included. */
export const cutoffs = (first: number, last: number): number[] => (last < first ? [] : Array.from({ length: last - first + 1 }, (_, i) => first + i));

/** Under this many predictions a rate is too noisy to act on. */
export const SMALL_N = 100;
/** Under this many hits a lift is too noisy to act on. */
export const SMALL_HITS = 10;

/** A count of predictions and how many came true. */
export interface Tally {
  n: number;
  hits: number;
}
export const tally = (): Tally => ({ n: 0, hits: 0 });
export const add = (x: Tally, hit: boolean) => {
  x.n++;
  if (hit) x.hits++;
};
export const rate = (x: Tally) => (x.n ? x.hits / x.n : NaN);
/** How many times the base rate. NaN when either side has nothing to say. */
export const lift = (x: Tally, base: Tally) => {
  const r = rate(x);
  const b = rate(base);
  return Number.isFinite(r) && Number.isFinite(b) && b > 0 ? r / b : NaN;
};

/** The Wilson 95% interval for k of n: [low, high], or null with no observations. */
export function wilson(k: number, n: number): [number, number] | null {
  if (!(n > 0)) return null;
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

/** "small n", "few hits" or "" for a row of the report. */
export const caution = (x: Tally) => (x.n < SMALL_N ? "small n" : x.hits < SMALL_HITS ? "few hits" : "");

const pct = (v: number) => (Number.isFinite(v) ? `${(100 * v).toFixed(v < 0.0995 ? 2 : 1)}%` : "n/a");
/** One line of the report: a label, n, hits, the rate with its interval, the lift over `base`, and a caution. Counts and rates only. */
export function row(label: string, x: Tally, base?: Tally): string {
  const w = wilson(x.hits, x.n);
  const l = base ? lift(x, base) : NaN;
  return [
    label.padEnd(34),
    String(x.n).padStart(9),
    String(x.hits).padStart(7),
    pct(rate(x)).padStart(8),
    (w ? `[${pct(w[0])}, ${pct(w[1])}]` : "").padEnd(18),
    (base ? (Number.isFinite(l) ? `${l.toFixed(1)}x` : "n/a") : "").padStart(7),
    caution(x),
  ].join(" ");
}
export const HEADER = `${"".padEnd(34)} ${"n".padStart(9)} ${"hits".padStart(7)} ${"rate".padStart(8)} ${"95% interval".padEnd(18)} ${"lift".padStart(7)}`;
