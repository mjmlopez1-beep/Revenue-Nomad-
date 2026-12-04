/** The four states as plain functions (loadState.tsx draws them). Loading is never "0". */

export type Phase = "loading" | "error" | "empty" | "ready";

/** The page's state: failed wins over loading only once nothing is here to show. */
export function phaseOf(o: { loading: boolean; failed?: boolean; n: number }): Phase {
  if (o.loading) return o.failed ? "error" : "loading";
  if (o.failed && o.n === 0) return "error";
  return o.n > 0 ? "ready" : "empty";
}

/** A count, or null while its answer is on its way. */
export const countOf = (loading: boolean, n: number): number | null => (loading ? null : n);

/** A count as text: "Loading" while it is on its way, never "0". */
export const countText = (n: number | null | undefined): string => (n == null ? "Loading" : n.toLocaleString("en-US"));
