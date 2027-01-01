/**
 * The list a company page steps through ("5 of 7", J and K), when the page that opened it had its own (owner retest, Dec
 * 21, 2026: the drill-down's first company read "5 of 7"). The page sets its list, in the order it shows, just before it
 * opens a company; the shell takes it with that open (TradingPost.tsx openCompany), and steps through it.
 */
let pending: { ids: string[]; at: number } | null = null;
/** How long a list waits for its open: one tap's worth. */
const WAIT_MS = 2000;

export const setNavList = (ids: readonly string[]) => void (pending = { ids: [...ids], at: Date.now() });

/** The list set for an open of `id` just now, once. Null when none was, or it does not hold `id`. */
export function takeNavList(id: string): string[] | null {
  const p = pending;
  pending = null;
  return p && Date.now() - p.at < WAIT_MS && p.ids.includes(id) ? p.ids : null;
}
