/**
 * A count as it reads on screen: thousands with commas ("1221" reads "1,221", production audit
 * 2026-12-07). Anything that isn't a number reads as it would in a template string. Pure.
 */
export const withCommas = (v: unknown): string => (typeof v === "number" && Number.isFinite(v) ? v.toLocaleString("en-US") : `${v}`);
