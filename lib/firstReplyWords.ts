/**
 * "Your first reply": its switch, its limits and its fixed words. Nothing is imported here, because
 * lib/table.ts and the steps recorder load it before anything else. The plan is in lib/firstReply.ts.
 */
export const firstReplyOn = (): boolean => process.env.RN_FIRST_REPLY === "1";

/** Emails opened free for the plan's own picks, once a person and this many a member, ever (lib/table.ts "unlock"). */
export const FREE_EMAILS = 3;

export const PLAN_TAB = "Your first reply";

/** The rule in one sentence: the Terms, and How credits work for a member it is for. */
export const FREE_EMAILS_SAY = `In a trial, up to ${FREE_EMAILS} emails open free, for the people "${PLAN_TAB}" suggests on Home.`;
/** The credit history's line for an email opened free, and the refusal when one no longer is. */
export const FREE_EMAIL_LINE = "Free email for your first reply";
export const FREE_EMAIL_GONE = "That email isn't free anymore, so nothing was spent. Reload to see its price.";

/** Fixed labels only (lib/steps/spec.ts "first_reply"): never who, never which company. */
export const PLAN_STEPS = ["shown", "note", "sent", "follow", "reply", "call"] as const;

export type PlanStep = (typeof PLAN_STEPS)[number];
