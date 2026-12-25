/**
 * The founding member offer (owner, 2026-12-18), from the card on the Revenue Nomad site: "Join as a founding member.
 * 21 days free, then $29 a month for your first year. A price for the first members only. Pro is normally $59."
 *
 * It overrides the "no discount" rule for this one offer only. Everything else about checkout stays as it was.
 *
 *   RN_FOUNDING=1   the offer is on: /founding shows it, joining through it (or a member on Free or in the trial tapping
 *                   its button) stamps the account founding (PlanRecord.founding). Off (the default): /founding shows the
 *                   normal join and nobody new is stamped. Turning it off ends the offer for new members only; a founding
 *                   account keeps its price.
 *
 * A founding account gets:
 *   - a FOUNDING_TRIAL_DAYS trial (lib/billing/rules.ts startTrial), instead of TRIAL_DAYS;
 *   - on Pro monthly only, Stripe coupon FOUNDING_COUPON: $30 off for 12 months (lib/billing/stripe.ts ensureFoundingCoupon,
 *     made by the app the first time it is needed), so Pro is $29 a month for 12 months, then $59. Yearly and Ultra are
 *     their normal prices. Nobody else ever gets a discount.
 * The words here are the only place the founding price is said (plan cards, Plan and billing, trial emails, /founding).
 */
import { PRICES, FOUNDING_TRIAL_DAYS } from "./rules";
import type { PlanRecord } from "../plan";

/** The offer is on (RN_FOUNDING=1). Server only. */
export const foundingOn = (): boolean => (typeof process !== "undefined" ? (process.env.RN_FOUNDING ?? "").trim() : "") === "1";

export { FOUNDING_TRIAL_DAYS };
/** Pro monthly for a founding account, its first FOUNDING_MONTHS months. */
export const FOUNDING_PRICE = 29;
export const FOUNDING_MONTHS = 12;
/** The Stripe coupon, by its fixed id: the app makes it once (lib/billing/stripe.ts ensureFoundingCoupon). */
export const FOUNDING_COUPON = "merlin-founding-29";
/** What the coupon takes off each month, in cents: Pro monthly's price down to FOUNDING_PRICE (3000). */
export const FOUNDING_OFF_CENTS = (PRICES.month - FOUNDING_PRICE) * 100;

/** The account is a founding member's. */
export const isFounding = (rec: Pick<PlanRecord, "founding"> | null | undefined): boolean => !!rec?.founding?.at;
/** This checkout gets the founding price: a founding account buying Pro monthly. Yearly and Ultra never do. */
export const foundingCheckout = (founding: boolean, tier: "pro" | "close", interval: "month" | "year"): boolean => founding && tier === "pro" && interval === "month";

/* ---------- the words ---------- */

/**
 * /founding is the homepage itself in founding mode (owner, 2026-12-19: "Just make it a clone of the homepage today and if
 * they scroll down to pricing it shows $59/mo to $29/mo for Founding members"): app/founding/page.tsx draws the same page as
 * the root (SkinLanding with `founding`). Its Pro card strikes through $59 beside $29, says FOUNDING_HOME_LINE and wears
 * FOUNDING_TAG; the trial it names is FOUNDING_TRIAL_DAYS days; every join on it is a founding join, with "Find your way in".
 */
export const FOUNDING_TAG = "Founding member";
/** The founding Pro card's line on /founding. */
export const FOUNDING_HOME_LINE = `Founding members: $${FOUNDING_PRICE} a month for your first year.`;
/** The struck-through price's words for a screen reader. */
export const FOUNDING_WAS = `was $${PRICES.month}`;
/** /founding's title while the offer is on. */
export const FOUNDING_TITLE = "Merlin · Founding member";
/** Wherever Pro monthly's price shows to a founding account. Never shown to anyone else. */
export const FOUNDING_PRICE_LINE = `$${FOUNDING_PRICE} a month for your first ${FOUNDING_MONTHS} months, then $${PRICES.month}`;
/** Under the $29 on the Pro card. */
export const FOUNDING_CARD_NOTE = `Founding price for your first ${FOUNDING_MONTHS} months, then $${PRICES.month} a month.`;
/** Said when the offer is off and someone asks for it anyway (an old page). */
export const FOUNDING_ENDED = "The founding member offer has ended. Pro is on Plan and billing.";
