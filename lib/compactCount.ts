/**
 * One way to show a count that can grow past 999 (owner, Dec 12, 2026): LinkedIn style, short and
 * never rounded up. Under 1,000 a count shows as it is; 1,221 shows as 1.2K, 12,400 as 12K and
 * 1,000,000 as 1M. The exact number goes in the title and the label (CompactNum in app/ui/Num.tsx),
 * so nothing is lost. Pure, for the app, emails and tests alike.
 */

const STEPS: [number, string][] = [
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];

/** 1221 → "1.2K", 12400 → "12K", 1000000 → "1M", 999 → "999". Never rounds up (999,999 is 999K, not 1000K). */
export function compactCount(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const neg = n < 0;
  const a = Math.floor(Math.abs(n));
  for (const [size, unit] of STEPS) {
    if (a < size) continue;
    const v = a / size;
    // One decimal under 10 (1.2K), whole above (12K). Cut, never rounded up.
    const shown = v < 10 ? Math.floor(v * 10) / 10 : Math.floor(v);
    return `${neg ? "-" : ""}${String(shown)}${unit}`;
  }
  return `${neg ? "-" : ""}${a}`;
}

/** The exact count with commas: 1221 → "1,221". */
export const fullCount = (n: number) => n.toLocaleString("en-US");

/** True when the short form differs from the exact one (the exact one then goes in a title). */
export const isCompacted = (n: number) => Math.abs(n) >= 1000;
