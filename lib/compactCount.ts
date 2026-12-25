/**
 * One way to show a count that can grow past 999 (owner, Dec 12, 2026): LinkedIn style, short. Under 1,000 a count shows
 * as it is; past it, rounded to the nearest (owner retest, Dec 21, 2026: 1,659 read "1.6K"; it is 1.7K): 1,221 shows as
 * 1.2K, 1,659 as 1.7K, 12,400 as 12K and 1,000,000 as 1M. A count that rounds to 1,000 of a unit takes the next one
 * (999,999 is 1M, never 1000K). The exact number goes in the title and the label (CompactNum in app/ui/Num.tsx), so
 * nothing is lost. Pure, for the app, emails and tests alike.
 */

const STEPS: [number, string][] = [
  [1e3, "K"],
  [1e6, "M"],
  [1e9, "B"],
];

/** One decimal under 10 (1.7K), whole from 10 (12K), each rounded to the nearest, half up. */
const short = (v: number) => {
  const one = Math.round(v * 10) / 10;
  return one < 10 ? one : Math.round(v);
};

/** 1221 → "1.2K", 1659 → "1.7K", 12400 → "12K", 999999 → "1M", 999 → "999". */
export function compactCount(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const neg = n < 0;
  const a = Math.floor(Math.abs(n));
  if (a < 1000) return `${neg ? "-" : ""}${a}`;
  for (let k = 0; k < STEPS.length; k++) {
    const [size, unit] = STEPS[k];
    const shown = short(a / size);
    // 999,950 rounds to 1000K: it is 1M.
    if (shown >= 1000 && k < STEPS.length - 1) continue;
    return `${neg ? "-" : ""}${String(shown)}${unit}`;
  }
  return `${neg ? "-" : ""}${a}`;
}

/** The exact count with commas: 1221 → "1,221". */
export const fullCount = (n: number) => n.toLocaleString("en-US");

/** True when the short form differs from the exact one (the exact one then goes in a title). */
export const isCompacted = (n: number) => Math.abs(n) >= 1000;
