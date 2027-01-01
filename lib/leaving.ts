/**
 * Why a member is leaving: one optional question where they cancel a paid plan (app/post/Billing.tsx,
 * the leaving action) or close their account (app/post/Settings.tsx CloseAccount, lib/account.ts).
 * Leaving never waits on it.
 *
 * Kept on the member: Profile.leaving (lib/table.ts), and for a closed account on its closure row
 * too (AccountClosure.leaving), so the answer outlives the deletion of their personal data after 30
 * days. The reason alone and when: never anything they wrote. Health counts them (lib/health.ts
 * retentionSignals): "Left unhappy" is didn't get results, too expensive and something else; a
 * full-time role and enough clients are "left for a good reason".
 *
 * Pure: no I/O (the server and the app both load it).
 */
export const LEAVING_REASONS = ["fulltime", "enough", "results", "price", "other"] as const;
export type LeavingReason = (typeof LEAVING_REASONS)[number];

/** The question and its answers, as the member reads them. */
export const LEAVING_QUESTION = "Why are you leaving?";
export const LEAVING_WORDS: Record<LeavingReason, string> = {
  fulltime: "I took a full-time role",
  enough: "I have enough clients",
  results: "Merlin didn't get me results",
  price: "Too expensive",
  other: "Something else",
};

/** How Health counts each answer. */
export const LEAVING_CLASS: Record<LeavingReason, "good" | "unhappy"> = { fulltime: "good", enough: "good", results: "unhappy", price: "unhappy", other: "unhappy" };

export interface LeavingRec {
  reason: LeavingReason;
  /** When they said it (ISO). */
  at: string;
  /** cancel: a paid plan; close: the account. */
  kind: "cancel" | "close";
}

export const isLeavingReason = (v: unknown): v is LeavingReason => typeof v === "string" && (LEAVING_REASONS as readonly string[]).includes(v);
export const leavingClass = (r: LeavingReason) => LEAVING_CLASS[r];
