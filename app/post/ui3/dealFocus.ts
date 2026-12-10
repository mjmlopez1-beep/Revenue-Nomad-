/* ---------- the deal Pipeline opens on ---------- */

let dealFocus: { id: string; at: number } | null = null;
/**
 * FUNC-11: Pipeline opens this deal's drawer (Home's "Follow up" names a company, so the page opens on it, never on
 * the bare board). Read without using it up, as the shell can mount the page twice while it settles; the page clears it
 * once the drawer is open, and it counts for 15 seconds at most.
 */
export const setDealFocus = (dealId: string, nowMs = Date.now()) => void (dealFocus = { id: dealId, at: nowMs });
export const peekDealFocus = (nowMs = Date.now()): string | null => (dealFocus && nowMs - dealFocus.at < 15_000 ? dealFocus.id : null);
export const doneDealFocus = () => void (dealFocus = null);
