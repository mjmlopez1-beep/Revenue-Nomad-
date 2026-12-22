/* ---------- the deal Pipeline opens on ---------- */

let dealFocus: { id: string; at: number } | null = null;
/**
 * FUNC-11: Pipeline opens this deal's drawer (Home's "Follow up" names a company, so the page opens on it, never on
 * the bare board). Read without using it up, as the shell can mount the page twice while it settles; the page clears it
 * once the drawer is open, and it counts for 15 seconds at most.
 */
export const setDealFocus = (dealId: string, nowMs = Date.now()) => {
  dealFocus = { id: dealId, at: nowMs };
  // Pipeline is on screen already (the bell's "Open the deal" there): it opens the deal at once.
  if (typeof window !== "undefined") window.dispatchEvent(new Event(DEAL_FOCUS_EVENT));
};
export const DEAL_FOCUS_EVENT = "rn-deal-focus";
export const peekDealFocus = (nowMs = Date.now()): string | null => (dealFocus && nowMs - dealFocus.at < 15_000 ? dealFocus.id : null);
export const doneDealFocus = () => void (dealFocus = null);

/* ---------- the filter Pipeline opens on ---------- */

let filterFocus: { key: "late" | "intros"; at: number } | null = null;
/** Home's Late card "Review all": Pipeline opens filtered to its late deals; Home's intro ask with no deal: its Intros tab (the same 15 seconds, read without using it up). */
export const setPipelineFilter = (key: "late" | "intros", nowMs = Date.now()) => void (filterFocus = { key, at: nowMs });
export const peekPipelineFilter = (nowMs = Date.now()): "late" | "intros" | null => (filterFocus && nowMs - filterFocus.at < 15_000 ? filterFocus.key : null);
export const donePipelineFilter = () => void (filterFocus = null);
