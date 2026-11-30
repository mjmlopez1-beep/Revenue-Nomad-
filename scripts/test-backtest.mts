/**
 * Checks of the back-test's pure helpers (lib/radar/backtest.ts): what counts as known at a cutoff,
 * what counts as a hit in the months after it, and the rates, lifts and intervals of the report.
 *
 *   npx tsx scripts/test-backtest.mts
 *
 * Pure: no seed, no state, no network.
 */
import { monthSpan } from "../lib/radar/predict";
import { add, caution, cutoffMs, cutoffs, endedBefore, lift, monthOf, rate, row, startedBefore, startedIn, tally, wilson, windowComplete, ymOf } from "../lib/radar/backtest";

let failed = 0;
let n = 0;
const ok = (name: string, cond: boolean) => {
  n++;
  if (!cond) {
    failed++;
    console.log(`FAIL ${name}`);
  }
};
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

const T = monthOf("2025-06")!;
ok("month index round trip", ymOf(T) === "2025-06" && monthOf("2025") === null && monthOf("2025-13") === null);
ok("cutoff time is in its month", new Date(cutoffMs(T)).toISOString().slice(0, 7) === "2025-06");
ok("cutoffs inclusive", cutoffs(T, T + 2).length === 3 && cutoffs(T, T - 1).length === 0);

// Known at the cutoff: only what certainly started before it.
ok("a month before is known", startedBefore(monthSpan("2025-05"), T) === "yes");
ok("the cutoff month itself is not known", startedBefore(monthSpan("2025-06"), T) === "no");
ok("an earlier year is known", startedBefore(monthSpan("2024"), T) === "yes");
ok("the cutoff's own year is unsure mid-year", startedBefore(monthSpan("2025"), T) === "unsure");
ok("the cutoff's own year is after a January cutoff", startedBefore(monthSpan("2025"), monthOf("2025-01")!) === "no");
ok("no date is unsure", startedBefore(null, T) === "unsure");

// A hit: started in [T, T + h).
ok("the cutoff month is in the window", startedIn(monthSpan("2025-06"), T, 3) === "yes");
ok("the last month of the window is in", startedIn(monthSpan("2025-08"), T, 3) === "yes");
ok("the month after the window is out", startedIn(monthSpan("2025-09"), T, 3) === "no");
ok("before the cutoff is out", startedIn(monthSpan("2025-05"), T, 3) === "no");
ok("a year alone straddling the window is unsure", startedIn(monthSpan("2025"), T, 12) === "unsure");
ok("a year alone inside a January 12-month window is a hit", startedIn(monthSpan("2025"), monthOf("2025-01")!, 12) === "yes");
ok("a year alone is never a hit in a 6-month window", startedIn(monthSpan("2025"), monthOf("2025-01")!, 6) === "unsure");
ok("a later year is out", startedIn(monthSpan("2027"), T, 12) === "no");

// Ended by the cutoff.
ok("no end is still going", endedBefore(null, T) === "no");
ok("an earlier year ended", endedBefore(monthSpan("2024"), T) === "yes");
ok("an end in the cutoff's year is unsure", endedBefore(monthSpan("2025"), T) === "unsure");
ok("a later end is still going", endedBefore(monthSpan("2025-07"), T) === "no");

// Censoring: a window that runs past the data is not scored.
const last = monthOf("2026-10")!;
ok("a window inside the data is complete", windowComplete(monthOf("2025-11")!, 12, last));
ok("a window past the data is not", !windowComplete(monthOf("2025-12")!, 12, last));

// Rates, lifts, intervals.
const a = tally();
const base = tally();
for (let i = 0; i < 200; i++) add(a, i < 20);
for (let i = 0; i < 1000; i++) add(base, i < 20);
ok("rate", near(rate(a), 0.1) && near(rate(base), 0.02));
ok("lift", near(lift(a, base), 5));
ok("lift with an empty base is not a number", Number.isNaN(lift(a, tally())));
const w = wilson(20, 200)!;
ok("the interval holds the rate", w[0] < 0.1 && w[1] > 0.1 && w[0] > 0.05 && w[1] < 0.16);
ok("no observations, no interval", wilson(0, 0) === null);
ok("zero hits still has an upper bound", wilson(0, 50)![0] === 0 && wilson(0, 50)![1] > 0.05);
ok("cautions", caution({ n: 50, hits: 30 }) === "small n" && caution({ n: 500, hits: 3 }) === "few hits" && caution(a) === "");
ok("a row prints counts and rates only", /200\s+20\s+10\.0%/.test(row("x", a, base)) && row("x", a, base).includes("5.0x"));

console.log(failed ? `${failed} of ${n} checks failed` : `backtest helpers: ${n} checks passed`);
process.exit(failed ? 1 : 0);
