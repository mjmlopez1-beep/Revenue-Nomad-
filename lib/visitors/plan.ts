/** The plan a member's names and lookups go by here. Null while plans aren't live: nothing is limited then, and the table's own locks hold. */
import { billingLive, planOf } from "../plan";
import type { State } from "../table";
import type { VisitorPlan } from "./core";

export function visitorPlan(s: Pick<State, "billing">, member: string, nowMs = Date.now()): VisitorPlan | null {
  if (!billingLive()) return null;
  const rec = s.billing?.members[member];
  const name = planOf(rec, nowMs);
  // The trial opens what Ultra has elsewhere, and is Pro here: 50 names, not 200.
  return name === "pro" ? (rec?.tier === "close" ? "ultra" : "pro") : name === "trial" ? "pro" : "free";
}
