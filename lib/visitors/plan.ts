/** The plan a member's names and lookups go by here. Null while plans aren't live: nothing is limited then, and the table's own locks hold. */
import { LOOK_PLUS, lookPlusOn } from "../billing/lookPlus";
import { billingLive, planOf } from "../plan";
import type { State } from "../table";
import { NAMES_MONTH_MAX, type VisitorPlan } from "./core";

export function visitorPlan(s: Pick<State, "billing">, member: string, nowMs = Date.now()): VisitorPlan | null {
  if (!billingLive()) return null;
  const rec = s.billing?.members[member];
  const name = planOf(rec, nowMs);
  // The trial opens what Ultra has elsewhere, and is Pro here: 75 names, not 200.
  return name === "pro" ? (rec?.tier === "close" ? "ultra" : "pro") : name === "trial" ? "pro" : "free";
}
/**
 * How many companies this member may see by name in a calendar month. The one place that says so: the names given (store.ts claimNames), what
 * their visits may cost (store.ts memberLimits) and every number on the page (LookingView plan.most) come from here. While plans aren't live
 * nobody's names are limited, and their visits may cost what Pro's do.
 */
export function namesMonth(s: Pick<State, "billing">, member: string, nowMs = Date.now()): number {
  // 500 names a month, paid for beside Pro: Pro's own are among them.
  if (billingLive() && lookPlusOn(s.billing?.members[member], nowMs)) return LOOK_PLUS.names;
  return NAMES_MONTH_MAX[visitorPlan(s, member, nowMs) ?? "pro"];
}
