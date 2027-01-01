/**
 * The Proposals tabs' counts, with no styles or screens (so the trustfix suite reads them in Node).
 */
import type { ProposalStatus } from "@/lib/proposals/types";
import type { Row3 } from "@/lib/proposals/p3/server";

export type Tab = "all" | "draft" | "live" | "accepted" | "declined" | "archived";
export const groupOf = (r: Row3): Exclude<Tab, "all" | "archived"> => (r.state === "draft" ? "draft" : r.state === "live" ? "live" : r.state === "declined" || r.state === "expired" ? "declined" : "accepted");
/**
 * A proposal made the earlier way, under the same tabs (trust audit, 2026-12-04): its drafts count under All and Draft,
 * so a returning member finds every draft from the counts. Sent and viewed are Live, signed Accepted, the rest Declined.
 */
export const legacyGroupOf = (status: ProposalStatus): Exclude<Tab, "all" | "archived"> =>
  status === "draft" ? "draft" : status === "sent" || status === "viewed" || status === "client_signed" ? "live" : status === "signed" ? "accepted" : "declined";
/** Every tab's count: the new pages and the ones made the earlier way together (archived holds new pages only). */
export function tabCounts(rows: readonly Pick<Row3, "state" | "archived">[], legacy: readonly { status: ProposalStatus }[]): Record<Tab, number> {
  const live = rows.filter((r) => !r.archived);
  const out = { all: live.length + legacy.length, draft: 0, live: 0, accepted: 0, declined: 0, archived: rows.length - live.length } as Record<Tab, number>;
  for (const r of live) out[groupOf(r as Row3)]++;
  for (const p of legacy) out[legacyGroupOf(p.status)]++;
  return out;
}
