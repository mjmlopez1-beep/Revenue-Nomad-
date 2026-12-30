/**
 * How many of the member's own seats stand behind "Your Sales seat" on the company page and "I've held 2 fractional Sales
 * seats" in the note: one count, read from one place (fact check, Dec 2026: the page said 1 and the note said 2, because the
 * note counted seats in every function under the first one's name).
 *
 * Seats in the function only. Those at a company in this one's industry when there are any, else those at a company its
 * size, else all of them. A size is claimed only when every seat counted has it. Pure, no imports.
 */
export interface CountedSeats {
  n: number;
  /** How many companies those seats were at: a second seat at one of them (`again`) is not another company. */
  at: number;
  industry: string | null;
  size: string | null;
}
const key = (v: string | null | undefined) => String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
export function seatCount(seats: readonly { fn: string | null; industry: string | null; size: string | null; again?: true }[], fn: string | null, co: { industry: string | null; size: string | null }): CountedSeats | null {
  const mine = seats.filter((s) => (fn ? s.fn === fn : !s.fn || s.fn === "Other"));
  if (!mine.length) return null;
  const like = (a: string | null, b: string | null) => !!key(a) && key(a) === key(b);
  const ind = mine.filter((s) => like(s.industry, co.industry));
  const siz = mine.filter((s) => like(s.size, co.size));
  const pick = ind.length ? ind : siz.length ? siz : mine;
  return { n: pick.length, at: pick.filter((s) => !s.again).length || 1, industry: ind.length ? co.industry : null, size: pick.every((s) => like(s.size, co.size)) ? co.size : null };
}
