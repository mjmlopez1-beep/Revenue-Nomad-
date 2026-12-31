/**
 * A member's plan: Free, the Close trial, Pro or Close. The one place that answers "is this member on Pro
 * right now", so billing (lib/billing) and the radar (lib/radar, instant delivery for Pro) agree.
 *
 * Paid plans only exist while billing is switched on (RN_BILLING=1). With it off, nobody is on a
 * trial or Pro and every member keeps today's free product: nothing is gated.
 *
 * Billing also needs Stripe (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_MONTH,
 * STRIPE_PRICE_YEAR): billingLive() is RN_BILLING=1 with those set. Only then do trials start and
 * the Free limits apply (gated). RN_BILLING=1 without Stripe behaves as billing off.
 *
 * Pure: no state, no clock of its own. The stored record lives in State.billing.members[memberId]
 * (lib/table.ts); pass it in with the time.
 *
 * For anything that has a Free and a Pro form (saved views, benchmarks, the Claude connector):
 *   gated(rec, nowMs)        true: show the Free form. Never true while billing isn't live. The radar has no
 *                            Free form: every member gets every signal; Pro gets them at once (hasPro).
 *   upgradeUrl(base, from)   where an upgrade link goes: the app's Plan and billing page with the plans open.
 */

export type PlanName = "free" | "trial" | "pro";

/** What billing stores for one member. Every field optional: a member with no record is on Free. */
export interface PlanRecord {
  /**
   * A founding member (lib/billing/founding.ts, RN_FOUNDING): stamped when they joined through /founding, or tapped its
   * button, while the offer was on. Their trial is FOUNDING_TRIAL_DAYS and Pro monthly is $29 for 12 months, then $59.
   * Kept after the offer ends, so the price promised stays.
   */
  founding?: { at: string };
  /** The reverse trial: when it started and when it ends (ISO). Started when onboarding is done. */
  trialStartedAt?: string;
  trialEndsAt?: string;
  /** The trial was extended once (value was happening when it was about to end). */
  trialExtended?: boolean;
  /** Paid Pro: the end of the period paid for (ISO). Renewals move it forward. */
  proUntil?: string;
  /**
   * Subscribed during the trial: the day paid Pro starts, with its first charge (the trial's end,
   * Stripe's trial_end). Cleared once that first invoice is paid.
   */
  proStartsAt?: string;
  /** "month" | "year", for the billing page. */
  interval?: "month" | "year";
  /** The paid tier: "pro" ($59) or "close" (Close, $79). Left out: Pro (records from before Close). See lib/billing/rules.ts canClose. */
  tier?: "pro" | "close";
  /** On paid Pro before Close existed: Close features until this date (the end of the period then paid for), then plain Pro. */
  closeUntil?: string;
  /** Set when the member cancelled: Pro runs to proUntil, then Free. */
  cancelAt?: string;
  /** Paused (book full): no charge and Free until this date, then Pro resumes. */
  pausedUntil?: string;
  /** When the pause starts (the end of the period already paid for). Before it the member keeps Pro. Absent: from the start. */
  pausedFrom?: string;
  /** A pause of a monthly plan is over: the day it was to end, when the next month is charged. Kept until that payment. */
  backAt?: string;
  /** The day Stripe next charges a yearly plan whose renewal a pause moved (lib/billing/stripe.ts setRenewal). Until that payment. */
  renewsAt?: string;
  /** The days a pause moved the renewal to, noted before Stripe is asked: Stripe's $0 invoice for the time up to one of them pays for nothing. */
  movedEnds?: string[];
  /** Milliseconds this paid year was paused: its monthly credits come that much later. */
  pausedMs?: number;
  /** Stripe ids. Never sent to the browser. */
  customerId?: string;
  subscriptionId?: string;
  /** The first time Pro was paid for (ISO): the trial turned into a paid plan. */
  paidSince?: string;
  /** The last paid invoice (Stripe id) and the start of the period it paid for, for the monthly credits. */
  invoiceId?: string;
  periodStart?: string;
  /** What the plan costs per interval, in cents (from Stripe), for MRR. */
  cents?: number;
  /**
   * The account was closed, and Stripe hasn't confirmed yet that this subscription stops (lib/billing/server.ts stopClosed tries again within
   * the hour). `now`: a payment was on its way or being tried again, so it ends at once and that invoice is never charged.
   */
  stopSub?: { id: string; now?: true };
  /** Notices already sent, by kind ("trial3", "trialLast", "trialEnd"), with when. */
  notices?: Record<string, string>;
  /**
   * The subscription's status at Stripe as the webhook last said it ("trialing", "active",
   * "past_due", "unpaid", "incomplete", "canceled"...). Left out on records from before it was kept.
   */
  subStatus?: string;
  /** A renewal payment failed (invoice.payment_failed) and hasn't been paid since: when it first failed, and the invoice. Cleared once an invoice is paid. */
  payFailedAt?: string;
  payFailedInvoice?: string;
  /** The paid subscription ended (Stripe deleted it): when the paid plan stopped. The billing page says "Your Close plan ended on ...". */
  endedAt?: string;
  /**
   * Late Stripe events (they can arrive out of order, and days late). Invoices already paid (ids, newest
   * last) and when the newest paid event was made at Stripe (unix seconds): a payment_failed for one of
   * them, or made before it, is old news. Subscriptions Stripe deleted (ids): no later event revives one.
   * The newest subscription event applied (its subscription and Stripe's created time).
   */
  paidInvoices?: string[];
  paidEventAt?: number;
  endedSubs?: string[];
  subEvent?: { id: string; at: number };
  /** 500 names a month in Who's looking (lib/billing/lookPlus.ts): a subscription of its own, never the plan. */
  lookPlus?: LookPlusRecord;
  /** "test": Pro given to a test member an admin made (lib/testMembers.ts). No subscription, no payment; never counted in the metrics. */
  comp?: "test";
}

/** What is kept of that subscription. Stripe ids never go to the browser. */
export interface LookPlusRecord {
  subscriptionId?: string;
  /** Its status at Stripe, as last said. */
  status?: string;
  /** Paid for to this moment. */
  until?: string;
  /** Set to end then. */
  cancelAt?: string;
  /** A yearly plan's pause (or its early end) moves the renewal here. Kept until Stripe has said yes (lib/billing/server.ts syncLookPlus). */
  moveTo?: string;
  /** The days it was moved to, noted before Stripe is asked (PlanRecord.movedEnds). Until the next payment. */
  movedEnds?: string[];
  /** The last payment didn't go through: since when, its invoice, and when Stripe made the event (unix seconds). */
  payFailedAt?: string;
  payFailedInvoice?: string;
  failedEventAt?: number;
  /** First paid for, and what it costs in cents. */
  since?: string;
  cents?: number;
  /** Late events, as on the plan: invoices paid, the newest paid event, subscriptions that are over, the newest one applied. */
  paidInvoices?: string[];
  paidEventAt?: number;
  endedSubs?: string[];
  subEvent?: { id: string; at: number };
  /** The last Checkout opened for it. `open`: it can still be paid. */
  session?: { id: string; open?: true };
}

export const billingOn = (): boolean => process.env.RN_BILLING === "1";

/** Stripe is set up: the secret key, the webhook secret and both Pro prices. */
export const stripeReady = (): boolean =>
  ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONTH", "STRIPE_PRICE_YEAR"].every((k) => !!process.env[k]?.trim());

/**
 * RN_BILLING is on but Stripe isn't fully set up: the names of what is missing (never a value), for the
 * warning the server logs when it starts (instrumentation.ts). Empty when billing is off or all is there.
 * `blocks`: one of the four that billingLive needs is missing, so plans are off for everyone until it is set.
 */
export function billingSetupGaps(env: Record<string, string | undefined> = process.env): { missing: string[]; blocks: boolean; line: string | null } {
  if (env.RN_BILLING !== "1") return { missing: [], blocks: false, line: null };
  const need = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONTH", "STRIPE_PRICE_YEAR"];
  const more = ["STRIPE_PRICE_CLOSE_MONTH", "STRIPE_PRICE_CLOSE_YEAR", "STRIPE_PRICE_TOPUP"];
  const gone = (k: string) => !env[k]?.trim();
  const missing = [...need, ...more].filter(gone);
  const blocks = need.some(gone);
  if (!missing.length) return { missing, blocks, line: null };
  const line = blocks
    ? `BILLING WARNING: RN_BILLING is on but ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} missing. Plans are OFF for every member (nobody is on a plan, nothing can be bought) until ${need.filter(gone).join(", ")} ${need.filter(gone).length === 1 ? "is" : "are"} set.`
    : `BILLING WARNING: RN_BILLING is on but ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} missing. ${missing.some((k) => k.includes("CLOSE")) ? "Ultra can't be bought or moved to" : "Credit top-ups can't be bought"} until ${missing.length === 1 ? "it is" : "they are"} set.`;
  return { missing, blocks, line };
}

/** Billing is switched on and can take money: trials start and the Free limits apply. */
export const billingLive = (): boolean => billingOn() && stripeReady();

const t = (iso?: string) => (iso ? Date.parse(iso) : NaN);

/** Inside a pause now (after its start, before its end). */
export const pausedAt = (rec: PlanRecord | undefined, nowMs: number): boolean =>
  !!rec && Number.isFinite(t(rec.pausedUntil)) && nowMs < t(rec.pausedUntil) && !(Number.isFinite(t(rec.pausedFrom)) && nowMs < t(rec.pausedFrom));

/**
 * A renewal that failed is retried by Stripe (the subscription is past_due meanwhile). The paid plan
 * holds through the retries, until Stripe ends the subscription (customer.subscription.deleted), and
 * at most this long past the end of the period paid for (Stripe retries for up to two months).
 */
export const PAST_DUE_HOLD_MS = 62 * 86_400_000;

/** A subscription still alive at Stripe in this status: a new checkout would make a second one. */
export const LIVE_SUB_STATUSES = ["trialing", "active", "past_due", "unpaid", "incomplete"] as const;
export const liveSubStatus = (status: string | null | undefined): boolean => !status || (LIVE_SUB_STATUSES as readonly string[]).includes(status);

/** Stripe is retrying a failed renewal now: the paid plan holds (PAST_DUE_HOLD_MS). */
export const pastDueHold = (rec: PlanRecord | undefined, nowMs: number): boolean =>
  !!rec?.subscriptionId && rec.subStatus === "past_due" && Number.isFinite(t(rec.proUntil)) && nowMs < t(renewsFrom(rec, nowMs)) + PAST_DUE_HOLD_MS;

/**
 * A renewal on its way: Stripe charges about an hour after the paid period ends, and waits up to 3 days when Merlin can't be
 * reached. This is how long Pro goes on without word of a payment; a payment that failed says so itself (pastDueHold).
 */
export const RENEW_HOLD_MS = 4 * 86_400_000;
/**
 * The day the payment on its way is for: the paid period's end, or the end of the month a monthly plan was paused after it. A yearly
 * plan's is the later day its pause moved it to (renewsAt). Without one its next invoice does not come when its pause ends, so nothing is
 * taken to be on its way there.
 */
export function renewsFrom(rec: PlanRecord | undefined, nowMs: number): string | undefined {
  if (!rec?.proUntil || rec.interval === "year") return rec?.renewsAt && t(rec.renewsAt) > t(rec.proUntil) ? rec.renewsAt : rec?.proUntil;
  const back = [rec.pausedUntil, rec.backAt].filter((x): x is string => t(x) > t(rec.proUntil) && t(x) <= nowMs).sort();
  return back.at(-1) ?? rec.proUntil;
}
/**
 * The paid period is over and its renewal isn't paid yet: the subscription goes on in good standing (or its status was never kept),
 * nothing cancelled it for that day, and no payment failed. No Stripe event is needed for it, so a late or lost one takes nothing away.
 */
export function renewalHold(rec: PlanRecord | undefined, nowMs: number): boolean {
  const end = t(renewsFrom(rec, nowMs));
  if (!rec?.subscriptionId || !Number.isFinite(end) || nowMs < end || nowMs >= end + RENEW_HOLD_MS) return false;
  if ((rec.subStatus && rec.subStatus !== "active" && !(rec.subStatus === "trialing" && rec.renewsAt)) || rec.payFailedAt || pausedAt(rec, nowMs)) return false;
  return !rec.cancelAt || (t(rec.cancelAt) > end && nowMs < t(rec.cancelAt));
}

export function planOf(rec: PlanRecord | undefined, nowMs: number): PlanName {
  if (!billingOn() || !rec) return "free";
  if (pausedAt(rec, nowMs)) return "free";
  if (Number.isFinite(t(rec.proUntil)) && nowMs < t(rec.proUntil)) return "pro";
  if (pastDueHold(rec, nowMs) || renewalHold(rec, nowMs)) return "pro";
  if (Number.isFinite(t(rec.trialEndsAt)) && nowMs < t(rec.trialEndsAt)) return "trial";
  return "free";
}

/** Pro and the trial get the same product. */
export const hasPro = (rec: PlanRecord | undefined, nowMs: number): boolean => planOf(rec, nowMs) !== "free";

/** The member sees the Free form of something Pro has more of. Never while billing isn't live: then nothing is gated. */
export const gated = (rec: PlanRecord | undefined, nowMs: number): boolean => billingLive() && !hasPro(rec, nowMs);

/** Whole days left in the trial (1 on its last day), or null when not on a trial. */
export function trialDaysLeft(rec: PlanRecord | undefined, nowMs: number): number | null {
  if (planOf(rec, nowMs) !== "trial") return null;
  return Math.max(1, Math.ceil((t(rec!.trialEndsAt) - nowMs) / 86_400_000));
}

/** The app's Plan and billing page, with the plans open. `from` says which upgrade moment sent them. */
export const UPGRADE_PATH = "/?p=billing&plans=1";
export const upgradeUrl = (base: string, from: string): string =>
  `${base.replace(/\/$/, "")}${UPGRADE_PATH}&from=${encodeURIComponent(from.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || "app")}`;
