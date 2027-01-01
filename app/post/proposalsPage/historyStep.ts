/**
 * The history step Proposals takes when its screen changes (Proposals.tsx): push a screen above the
 * list, go back to the list, or replace the address. A sheet that closes with the same change (the
 * start sheet on the old look, ui.tsx Sheet) has its own entry on top and takes it off while the state
 * still names it (`tpSheet`): the new screen takes that entry's place instead, so the sheet's Back
 * never lands on the list and closes the proposal that just opened. Pure.
 */
export type HistoryStep = { op: "push" | "replace"; state: Record<string, unknown> } | { op: "back" };

export function historyStep(st: Record<string, unknown>, deeper: boolean): HistoryStep {
  const { tpSheet, ...rest } = st;
  if (deeper && !st.prSub) return tpSheet ? { op: "replace", state: { ...rest, prSub: true } } : { op: "push", state: { ...st, prSub: true } };
  if (!deeper && st.prSub) return { op: "back" };
  return { op: "replace", state: rest };
}
