/**
 * Merlin's payment model, as pure rules: the reverse trial, its one extension, pause, cancel, the
 * monthly Pro credits, and what each Stripe webhook event changes. No state of its own, no clock,
 * no network: lib/billing/server.ts runs these inside the table's write queue (mutate), and
 * scripts/test-billing.mts runs them on their own.
 *
 *   Free   25 starting credits, 1 per fact (25 a day), a company 3 credits with everything on it but rates,
 *          emails and phones (owner decisions, Dec 16, 2026), 1 saved view with the weekly email, no rates
 *          at all (no seat or posted rate, no rate benchmarks: "Rates are on Pro"; a member's own rate shows
 *          to them), Slack gets the weekly roles post only, no agent access (the connector).
 *   Pro    $59 a month or $590 a year: unlimited saved views, every alert in Slack, agent access (the
 *          member's own assistant over the connector, no daily cap), the benchmarks' ranges by client size, the radar's signals
 *          in Slack as they happen (everyone gets every signal each morning), and 100 credits each paid month.
 *   Ultra  (stored and in code as "close"; named Close before 2026-12-12) not on sale at launch: shown as "Coming soon",
 *          refused at checkout, and every gate below that works today (contracts and e-signature, Evidence Bank, Merlin
 *          placing fields) opens on Pro and the trial while it isn't (lib/soon.ts closeHiddenOn; RN_ULTRA=on sells it).
 *          The proposal builder is held back behind RN_PROPOSALS (off by default, lib/soon.ts proposalsOn).
 *          A member already paying for Close keeps it, as Ultra. On sale it is:
 *          $79 a month or $790 a year: everything in Pro, plus proposals end to end (Claude
 *          drafting from a call, your own templates and contracts, unlimited send for signature,
 *          the pipeline moving to Won on a signature), CLOSE_PROPOSALS new proposals a month drafted by
 *          Merlin (the trial: TRIAL_PROPOSALS in all; a pack adds PACK_PROPOSALS). The same 100 credits a month. canClose() is
 *          the one gate. Pro and Close move into each other on the same subscription (prorated).
 *   Top-up $19 for 50 credits, once, on any plan.
 *   Trial  the 14-day Close trial (TRIAL_LABEL, the top tier; 21 days before 2026-11-30, and a trial already running keeps its end date), no card, from the end of onboarding. Extended once by 7 days when, in its
 *          last 4 days, the member opens a conversation, unlocks a warm path or sends an invite.
 *          It ends quietly into Free. Pro can be bought at any point in it: with more than 48 hours
 *          left, the subscription starts in Stripe's trialing status with trial_end at the trial's
 *          end (PlanRecord.proStartsAt), so the member keeps the days left and the first charge, with
 *          its 100 credits, lands when the trial ends. With less left it is charged at once.
 */
import { billingLive, planOf, pastDueHold, pausedAt, renewalHold, renewsFrom, type PlanRecord } from "../plan";
import { applyLookPlus, isLookPlusEvent } from "./lookPlus";
import { SOON_TAG, closeHiddenOn, planShow, setPlanShow, type PlanShow } from "../soon";

export const PRICES = { month: 59, year: 590, closeMonth: 79, closeYear: 790, topup: 19, aiPack: 15 } as const;
/** New proposals Merlin drafts on Close each UTC calendar month (edits and changes don't count). */
export const CLOSE_PROPOSALS = 15;
/** New proposals an active trial gets, in all. */
export const TRIAL_PROPOSALS = 3;
/** What one proposal pack adds (PRICES.aiPack, once, never expires, used after the month's). */
export const PACK_PROPOSALS = 10;
/** The plans page's lines under Close: what it does, then (smaller) the proposal pack, once, on Close or the trial. */
export const CLOSE_AI_LINE = `Merlin drafts ${CLOSE_PROPOSALS} new proposals a month from your calls`;
export const AI_PACK_LINE = `Need more proposals? Add ${PACK_PROPOSALS} for $${PRICES.aiPack}.`;
/** The pack's button, everywhere it is offered (the proposals page, Settings, Plan and the plans). */
export const PACK_BUTTON = `Add ${PACK_PROPOSALS} proposals for $${PRICES.aiPack}`;
/** Agent access (the member's own assistant over the connector) is on Pro and Close: said to a Free member's assistant on every tool call, with the upgrade link. */
export const AGENT_PLAN = `Agent access is on ${closeHiddenOn() ? "Pro" : "Pro and Ultra"}. Move to Pro to connect your assistant.`;
/** The plan that holds the Close features (signature, contracts, drafting from a call), by name: Pro while Close is hidden (canClose opens them on Pro then), else Close. */
export const closeTierName = () => (planShow().closeHidden ? TIER_NAME.pro : TIER_NAME.close);
/** That plan's prices, as the words name them: Pro's while Ultra isn't on sale, else Ultra's. */
export const closeTierMonth = () => (planShow().closeHidden ? PRICES.month : PRICES.closeMonth);
export const closeTierYear = () => (planShow().closeHidden ? PRICES.year : PRICES.closeYear);
/** The plans agent access is on, as the member sees them: "Pro" while Close is hidden (lib/soon.ts), else "Pro and Close". */
/** Where Evidence Bank is, as a pill or a line says it: "Coming soon" while it is, else the plan it is on (Pro while Close is hidden). Never sells Close while it is soon. */
export const evidencePlan = () => (planShow().soon.includes("evidence") ? SOON_TAG : planShow().closeHidden ? TIER_NAME.pro : TIER_NAME.close);
/** The line for a member without it: "Evidence Bank is coming soon." or "Evidence Bank comes with the Close plan." */
export const evidenceLine = () => (planShow().soon.includes("evidence") ? "Evidence Bank is coming soon." : `Evidence Bank comes with the ${evidencePlan()} plan.`);
export const agentPlans = () => (planShow().closeHidden ? TIER_NAME.pro : `${TIER_NAME.pro} and ${TIER_NAME.close}`);
/** What the member's assistant does for them, in the app's words: proposals only while Proposals is live. */
export const agentDoes = () => `finds companies, adds what you know and drafts ${planShow().soon.includes("proposals") ? "outreach" : "proposals"}, as you`;
/**
 * The paid tiers: Pro ($59, $590 a year) and Close ($79, $790 a year), the same 100 credits
 * a month. Close adds proposals end to end: Claude drafting from a call, your own templates, your
 * own contracts with signature fields, unlimited send for signature, and the pipeline moving to Won
 * when something is signed. The trial is Close. PlanRecord.tier says which a subscription is.
 */
export type Tier = "pro" | "close";
export const TIER_NAME: Record<Tier, string> = { pro: "Pro", close: "Ultra" };
/** What a tier costs per interval, in dollars. */
export const tierPrice = (tier: Tier, interval: "month" | "year") => (tier === "close" ? (interval === "year" ? PRICES.closeYear : PRICES.closeMonth) : interval === "year" ? PRICES.year : PRICES.month);
/** Pro sold as winning clients: the plans, the Pro welcome, the trial-ended card and the trial emails say it the same way. */
export const PRO_STORY = "Find the company before it posts and get in through the person who held the seat. Ultra adds the proposal they sign.";
/** The same while Close is hidden (lib/soon.ts closeHiddenOn): Pro is the one paid plan, and it gets the contract signed. */
export const PRO_STORY_PRO = "Find the company before it posts and get in through the person who held the seat. Then send your contract and get it signed.";
/** The same, while Proposals is "Coming soon" (lib/soon.ts): Close adds the contract they sign. */
export const PRO_STORY_SOON = "Find the company before it posts and get in through the person who held the seat. Ultra adds the contract they sign.";
/** The same while Proposals and Contracts are both "Coming soon" (owner, 2026-12-15): nothing about a proposal or a contract is sold. */
export const PRO_STORY_BARE = "Find the company before it posts and get in through the person who held the seat.";
/** Pro's story as shown now: Proposals and Contracts coming soon, Close hidden, Proposals coming soon, or as it always was. */
export const proStory = () =>
  planShow().soon.includes("proposals") && planShow().soon.includes("contracts") ? PRO_STORY_BARE : planShow().closeHidden ? PRO_STORY_PRO : planShow().soon.includes("proposals") ? PRO_STORY_SOON : PRO_STORY;
/** The trial summary (what was used, what locks) shows in the trial's last this-many days: Home's banner and the billing page. */
export const SUMMARY_DAYS = 5;
export const TOPUP_CREDITS = 50;
export const PRO_CREDITS = 100;
/** The trial's length (owner decision 2026-11-30: 14 days, was 21). Only new trials: trialEndsAt is stored, so a running one keeps its end date. */
export const TRIAL_DAYS = 14;
/** A founding member's trial (owner, 2026-12-18: "21 days free, then $29 a month for your first year"). lib/billing/founding.ts. */
export const FOUNDING_TRIAL_DAYS = 21;
/** The trial's name: the Close trial, or named after Pro while Close is hidden (lib/soon.ts closeHiddenOn). */
const trialNameOf = (closeHidden: boolean) => `${closeHidden ? TIER_NAME.pro : TIER_NAME.close} trial`;
/**
 * The trial is the Close plan: what every screen, email and page calls it ("Your Close trial ends ...").
 * While Close is hidden it is named after Pro. Live: showPlans changes it (the app does, from Me, before it draws).
 */
export let TRIAL_NAME = trialNameOf(planShow().closeHidden);
/** With its length: "14-day Close trial". */
export let TRIAL_LABEL = `${TRIAL_DAYS}-day ${TRIAL_NAME}`;
/**
 * What the plan words follow from here on (lib/soon.ts planShow): Close hidden, and the features
 * "Coming soon". The app calls it with Me's (or, signed out, View.live's) before it draws.
 */
export function showPlans(x: PlanShow): void {
  setPlanShow(x);
  TRIAL_NAME = trialNameOf(x.closeHidden);
  TRIAL_LABEL = `${TRIAL_DAYS}-day ${TRIAL_NAME}`;
}
/** Close is hidden in what is shown now (lib/soon.ts planShow). */
export const closeHidden = () => planShow().closeHidden;
/**
 * The beta (owner decisions 2026-11-30, 2026-12-12): someone who joins through the beta link (/beta, with an
 * optional ?src= tag) is a beta member (lib/table.ts, the joined member's `beta`), for the admin's counts. They
 * get the same trial and the same prices as everyone. No discount is listed or applied for them: checkout
 * applies none on its own, and every checkout has Stripe's promotion code box, so a code the owner hands out
 * is typed there (lib/billing/stripe.ts).
 */
/** The beta link's one line on the landing page: the normal trial, never a price. */
export const betaJoin = () => `The ${TRIAL_LABEL}, no card. It ends into Free on its own.`;
/** Dollars as a price: "$59", "$29.50". Kept for the yearly price words below; no discount is said anywhere. */
const dollars = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);
/**
 * A yearly price said as one price (tester report 2026-12-12: "$49 a month, billed yearly" beside $590 a year read as two
 * prices): the year first, then what that comes to a month, rounded to the dollar. "about $49 a month".
 */
export const aboutMonthly = (year: number) => `about ${dollars(Math.round(year / 12))} a month`;
/** "$590 a year, about $49 a month". */
export const yearSay = (year: number) => `${dollars(year)} a year, ${aboutMonthly(year)}`;
export const EXTEND_DAYS = 7;
/** The trial is extended when value happens in its last this-many days. */
export const EXTEND_WINDOW_DAYS = 4;
/** The trial-ending moments: 3 days before, and the last day. */
export const ENDING_DAYS = 3;
/** Free keeps one saved view (with the weekly email). */
export const FREE_SAVED_VIEWS = 1;
/**
 * Alerts on Free (Stage 7a, BUILD_PLAN F5): the one saved list's alert by email and in the bell,
 * every morning or weekly, and the weekly roles post in Slack as before. As it happens, and Slack
 * for every other trigger (a seat ended, a new leader, a fact changed, funding, someone you know),
 * are Pro's (and Close's, and the trial's). Kept as the member set them: an upgrade brings them back.
 */
export const FREE_ALERT_EVERY = ["daily", "weekly"] as const;
/** What a list's alert does on the member's plan right now: on Free, as it happens comes each morning and Slack carries the weekly roles and hires only. */
export function alertOnPlan<A extends { every: string; slack: boolean }>(a: A, free: boolean, trigger?: string): A {
  if (!free) return a;
  const slackFree = a.every !== "instant" && (trigger === undefined || trigger === "role" || trigger === "hire");
  return { ...a, every: a.every === "instant" ? "daily" : a.every, slack: a.slack && slackFree };
}
/** The words a Free member sees on what their plan holds back. */
export const ALERT_PRO_WORDS = "As it happens and Slack for every alert are part of Pro. On Free your alert comes by email and in the bell, every morning or weekly.";
/**
 * Workflows (Stage 7b, Beta, behind RN_WORKFLOWS) on each plan, the one set of gates lib/workflows
 * reads. Free: one workflow, free steps only (tell me, add to my pipeline, find my way in, remind me).
 * Pro: up to 10, and the paid steps (open the company, open who decides, draft a note), each priced
 * as the same action costs in the app. Close (and the trial): up to 25, the proposal triggers (a
 * client opens or signs) and the Evidence Bank step, as proposals and Evidence Bank are Close's.
 * Kept as the member set them on a downgrade: a step the plan holds back is skipped, and said.
 */
export const WORKFLOW_PLAN = {
  free: { flows: 1, paid: false, proposals: false, evidence: false },
  pro: { flows: 10, paid: true, proposals: false, evidence: false },
  close: { flows: 25, paid: true, proposals: true, evidence: true },
} as const;
export type WorkflowPlan = (typeof WORKFLOW_PLAN)[keyof typeof WORKFLOW_PLAN];
/** The gates for a tier ("free", "pro", "close"; the trial is Close, and everything is open while billing isn't live). */
export const workflowPlan = (tier: "free" | Tier): WorkflowPlan => WORKFLOW_PLAN[tier];
/** A pause is one month. */
export const PAUSE_MONTHS = 1;
/** Subscribing during the trial keeps its days when more than this is left (Stripe wants trial_end at least 48 hours out). */
export const KEEP_TRIAL_MIN_MS = 48 * 3_600_000;
/** Subscribed during the trial: Pro carries on this long past the trial's end while its first charge goes through. */
export const FIRST_CHARGE_GRACE_MS = 86_400_000;
/** Stripe event ids kept for idempotency (newest last). */
export const EVENTS_KEEP = 5000;

const DAY = 86_400_000;
const ms = (iso?: string | null) => (iso ? Date.parse(iso) : NaN);
const isoOf = (n: number) => new Date(n).toISOString();

/** Billing's part of the state (State.billing). */
export interface BillingState {
  members: Record<string, PlanRecord>;
  /** Stripe event ids already handled, newest last. */
  events: string[];
  /** Money in, for Pilot metrics: one row per paid invoice or top-up. Cents only, never card data. */
  payments: { memberId: string; at: string; cents: number; kind: "month" | "year" | "topup" | "aipack" | "lookplus"; ref: string }[];
  /** proposal packs paid for (onAiPackPaid), once per payment ref, newest last. */
  /** `kept`: paid when the member could no longer draft (a Checkout opened in the trial, paid after it ended): the pack waits for Close. */
  aiPacks?: { memberId: string; ref: string; at: string; kept?: true }[];
  /** Subscriptions that ended (Stripe deleted them), for churn. */
  ended: { memberId: string; at: string }[];
}
export const emptyBilling = (): BillingState => ({ members: {}, events: [], payments: [], ended: [] });

/** `iso` plus `n` calendar months (the day clamped to the month's end). */
export function addMonths(iso: string, n: number): string {
  const d = new Date(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString();
}

/** Whole calendar months from `from` to `to` (0 inside the first month). */
export function monthsBetween(fromIso: string, toMs: number): number {
  let n = 0;
  while (n < 1200 && ms(addMonths(fromIso, n + 1)) <= toMs) n++;
  return n;
}

/* ---------- the trial ---------- */

/**
 * The trial for a member who just finished onboarding (or who had, when billing was switched on).
 * Null when there is nothing to start: a trial already ran, or they have paid.
 */
export function startTrial(rec: PlanRecord | undefined, nowMs: number): PlanRecord | null {
  if (rec?.trialStartedAt || rec?.proUntil || rec?.paidSince) return null;
  // A founding member (PlanRecord.founding) gets FOUNDING_TRIAL_DAYS; everyone else TRIAL_DAYS.
  return { ...(rec ?? {}), trialStartedAt: isoOf(nowMs), trialEndsAt: isoOf(nowMs + (rec?.founding ? FOUNDING_TRIAL_DAYS : TRIAL_DAYS) * DAY) };
}

/**
 * Value happened (a conversation opened, a warm path unlocked, an invite sent). In the trial's
 * last 4 days, the first time, it runs 7 days longer. Changes `rec` in place; true when it did.
 */
export function extendTrial(rec: PlanRecord | undefined, nowMs: number): boolean {
  if (!rec || rec.trialExtended || planOf(rec, nowMs) !== "trial") return false;
  const end = ms(rec.trialEndsAt);
  if (end - nowMs > EXTEND_WINDOW_DAYS * DAY) return false;
  rec.trialEndsAt = isoOf(end + EXTEND_DAYS * DAY);
  rec.trialExtended = true;
  return true;
}

/** In the trial's last 3 days: the trial-ending moment (banner, plans with prices). */
export const trialEnding = (rec: PlanRecord | undefined, nowMs: number) =>
  planOf(rec, nowMs) === "trial" && ms(rec!.trialEndsAt) - nowMs <= ENDING_DAYS * DAY;

/**
 * Subscribing now, during the trial: the trial's end as Stripe's trial_end (unix seconds), so the
 * first charge lands then. Null when it is charged at once: not on the trial, or 48 hours or less left.
 */
export function keepTrialEnd(rec: PlanRecord | undefined, nowMs: number): number | null {
  if (planOf(rec, nowMs) !== "trial") return null;
  const end = ms(rec!.trialEndsAt);
  return end - nowMs > KEEP_TRIAL_MIN_MS ? Math.floor(end / 1000) : null;
}

/** Subscribed during the trial, and paid Pro hasn't started yet: nothing charged, the first charge still to come. */
export const proStartsLater = (rec: PlanRecord | undefined, nowMs: number) => !!rec?.proStartsAt && ms(rec.proStartsAt) > nowMs && !rec.invoiceId;

/* ---------- Close ---------- */

/**
 * The one gate for every Close feature (proposals sent for signature, Claude drafting, your own
 * templates and contracts, the pipeline moving on a signature): true on an active trial (the trial
 * is Close), on a paid Close subscription, and for a member who was on paid Pro before Close
 * existed until their next renewal (PlanRecord.closeUntil). False on Free and on plain Pro. While
 * billing isn't live nothing is gated, so it is true.
 */
export function canClose(rec: PlanRecord | undefined, nowMs: number): boolean {
  if (!billingLive()) return true;
  const plan = planOf(rec, nowMs);
  if (plan === "trial") return true;
  if (plan !== "pro") return false;
  // Close hidden (RN_CLOSE_HIDDEN, lib/soon.ts): every Close gate still live (Contracts first) opens on Pro too.
  if (closeHiddenOn()) return true;
  if (rec!.tier === "close") return true;
  // Pro bought during the Close trial: the trial's Close features stay to the trial's end, as the plans promised.
  if (closeTrialLeft(rec, nowMs)) return true;
  return !!rec!.closeUntil && nowMs < ms(rec!.closeUntil);
}

/** What stops for a Pro member when the Close trial they bought Pro in ends: the one list the banner and the emails say. */
export const CLOSE_STOPS = "your proposals go read-only, and Evidence Bank, sending for signature and drafting with Merlin stop";
/**
 * The prompt to keep Close (banner, and the emails 3 days before and on the day): Pro bought during
 * the Close trial, the member used Close features in it, and the trial ends within ENDING_DAYS.
 * Whole days left (1 on the last day), or null.
 */
export function closeEndingDays(rec: PlanRecord | undefined, nowMs: number, usedClose: boolean): number | null {
  // Close hidden: Pro keeps what the trial used, so nothing stops and there is no prompt to keep Close.
  if (closeHiddenOn()) return null;
  const end = closeTrialLeft(rec, nowMs);
  if (!end || !usedClose) return null;
  const left = ms(end) - nowMs;
  return left <= ENDING_DAYS * DAY ? Math.max(1, Math.ceil(left / DAY)) : null;
}
/** Used Close features in the trial: anything made, drafted or sent (lib/table.ts closeUseOf). */
export const usedClose = (u: CloseUse) => u.made + u.drafted + u.sent > 0;

/** On paid Pro, bought during the Close trial: the trial's end, while it hasn't come (Close features run to it). Null otherwise. */
export function closeTrialLeft(rec: PlanRecord | undefined, nowMs: number): string | null {
  if (!rec?.trialEndsAt || rec.tier === "close" || !(ms(rec.trialEndsAt) > nowMs)) return null;
  return planOf(rec, nowMs) === "pro" ? rec.trialEndsAt : null;
}

/**
 * What a member did with Close features in their trial, counts only (lib/table.ts closeUseOf):
 * proposals and documents they made, Claude drafts, and things they sent for signature.
 */
export interface CloseUse {
  made: number;
  drafted: number;
  sent: number;
}
/**
 * The "active Close user" threshold: the trial's plans sheet, Home's trial card, the trial nudge and
 * the trial-ending emails nudge toward Pro by default, and toward Close once the member has
 * used Close for real. Active is any one thing sent for signature (a proposal or a document), or
 * CLOSE_ACTIVE_MIN or more of the other Close actions together (a proposal or document made, a
 * draft written with Claude). One proposal made and left alone is not enough.
 */
export const CLOSE_ACTIVE_MIN = 2;
export const closeActive = (u: CloseUse): boolean => u.sent > 0 || u.made + u.drafted >= CLOSE_ACTIVE_MIN;
/** The plan the trial nudges toward: Pro, or Close for an active Close user. */
export const keepTier = (u: CloseUse): Tier => (closeActive(u) && !closeHidden() ? "close" : "pro");
/**
 * The trial's button for the plan it nudges toward: "Keep Close" (the trial is Close, so it carries
 * on), or "Choose Pro" (a plan the member isn't on yet, so nothing reads as if they had it).
 */
export const keepWords = (t: Tier) => (t === "close" ? `Keep ${TIER_NAME.close}` : `Choose ${TIER_NAME.pro}`);
/** The same in a sentence: "unless you keep Close", "unless you choose Pro". */
export const keepVerb = (t: Tier) => (t === "close" ? `keep ${TIER_NAME.close}` : `choose ${TIER_NAME.pro}`);

/**
 * The member's plan by name, the one helper every screen and email uses: "Free", "Pro", "Close",
 * or "Close trial". `name` is PlanView.name (planOf); `tier` the paid tier (Pro unless it says Close).
 */
export function planName(p: { name: "free" | "trial" | "pro"; tier?: string | null } | null | undefined): string {
  if (!p || p.name === "free") return "Free";
  if (p.name === "trial") return TRIAL_NAME;
  return paidName(p.tier);
}
/** The paid tier a subscription is on, paused or not: "Pro" or "Close". */
export const paidName = (tier?: string | null): string => TIER_NAME[tier === "close" ? "close" : "pro"];

/** The tier a member is on now, for the plans and the gates' words: Free, Pro, or Close (the trial is Close). */
export function tierNow(rec: PlanRecord | undefined, nowMs: number): "free" | Tier {
  const plan = planOf(rec, nowMs);
  if (plan === "free") return "free";
  if (plan === "trial") return "close";
  return rec!.tier === "close" ? "close" : "pro";
}

/**
 * Once, when Close arrives: a member already on paid Pro stays on Pro, and keeps Close features
 * until their next renewal (closeUntil, the end of the period they paid for). Returns how many.
 */
export function grandfatherClose(b: BillingState, nowMs: number): number {
  let n = 0;
  for (const rec of Object.values(b.members)) {
    if (rec.tier || !rec.paidSince || !(ms(rec.proUntil) > nowMs)) continue;
    rec.tier = "pro";
    rec.closeUntil = rec.proUntil;
    n++;
  }
  return n;
}

/** A trial ran and is over, without a paid plan now. */
export const trialOver = (rec: PlanRecord | undefined, nowMs: number) =>
  !!rec?.trialEndsAt && ms(rec.trialEndsAt) <= nowMs && planOf(rec, nowMs) === "free";

/* ---------- pause and cancel ---------- */

/** A renewal on its way (lib/plan.ts renewalHold), or one that failed and is tried again (pastDueHold): the last day of the period being charged. Null when none is. */
export function renewingUntil(rec: PlanRecord | undefined, nowMs: number): string | null {
  if (!rec?.proUntil || !(renewalHold(rec, nowMs) || pastDueHold(rec, nowMs))) return null;
  if (rec.cancelAt && ms(rec.cancelAt) > nowMs) return rec.cancelAt;
  // Tried for weeks, the period can be a later one: never a day that is past.
  const from = renewsFrom(rec, nowMs)!;
  const step = rec.interval === "year" ? 12 : 1;
  let n = step;
  while (ms(addMonths(from, n)) <= nowMs) n += step;
  return addMonths(from, n);
}
/** Bought during the trial, the trial is over and its first payment isn't in yet (FIRST_CHARGE_GRACE_MS). */
const firstChargeComing = (rec: PlanRecord, nowMs: number): boolean =>
  !!rec.subscriptionId && !rec.invoiceId && !rec.paidSince && (rec.proStartsAt ? ms(rec.proStartsAt) <= nowMs : !!rec.trialEndsAt && ms(rec.trialEndsAt) <= nowMs);
/** A closing account's next payment is on its way, or failed and tried again: the subscription has to end at once for it not to be charged. */
export const chargeComing = (rec: PlanRecord, nowMs: number): boolean => renewalHold(rec, nowMs) || pastDueHold(rec, nowMs) || firstChargeComing(rec, nowMs);
/**
 * The account closes: what is left to do at Stripe is noted with it (PlanRecord.stopSub), so a call that fails is tried again. A plan inside
 * the days it paid for ends with them. With a payment on its way, or failed and tried again, it ends now: they pay nothing for the new
 * period, and an account brought back is on Free (owner's coordinator, Dec 31, 2026).
 */
export function closePlanIn(rec: PlanRecord | undefined, nowMs: number): void {
  if (!rec?.subscriptionId) return;
  const id = rec.subscriptionId;
  if (!chargeComing(rec, nowMs)) {
    if (!rec.cancelAt) rec.stopSub = { id };
    return;
  }
  rec.stopSub = { id, now: true };
  // Never paid for: no days of Pro to run on.
  if (firstChargeComing(rec, nowMs)) delete rec.proStartsAt, delete rec.proUntil;
  // As Stripe will say it (customer.subscription.deleted): over, and nothing that arrives late brings it back. A payment that did go through still counts.
  rec.endedSubs = keepId(rec.endedSubs, id);
  delete rec.subscriptionId;
  rec.subStatus = "canceled";
  if (rec.proUntil) (rec.cancelAt ??= rec.proUntil), (rec.endedAt = rec.proUntil);
  else delete rec.cancelAt;
  delete rec.payFailedAt;
  delete rec.payFailedInvoice;
}
/** A pause ended, by itself or by the member: the day its month is over is kept, because the next payment comes then. */
export function pauseOver(rec: PlanRecord): void {
  if (rec.pausedUntil && rec.interval !== "year") rec.backAt = rec.pausedUntil;
  delete rec.pausedUntil;
  delete rec.pausedFrom;
}
/** What waits for a payment on its way: a pause would take the month's money and give nothing, and its invoice names the old plan. */
export const PAUSE_WAITS = "Your payment is on its way. You can pause once it goes through.";
/** Its payment failed and is tried again (lib/plan.ts pastDueHold): a pause would start today, on a month that was never paid. */
export const PAUSE_UNPAID = "Your last payment didn't go through yet. You can pause once it does.";
export const MOVE_WAITS = "Your payment is on its way. You can change your plan once it goes through.";
/**
 * Pause Pro for a month: Pro to the end of the period already paid for, then Free for a month with
 * no charge, then Pro again. Returns the dates (Stripe's pause_collection resumes_at is the end),
 * or why it can't.
 *
 * A yearly plan is paused at once, inside the year already paid for, and `renews` is its new renewal day: later by exactly as long
 * as the pause, so no paid day is lost. Its end is always past the pause's, also with a day left of the year.
 */
export function pauseDates(rec: PlanRecord | undefined, nowMs: number): { from: string; until: string; renews?: string } | { why: string } {
  if (!rec?.subscriptionId) return { why: "There's no paid plan to pause." };
  if (rec.cancelAt) return { why: `Your plan is set to end. Keep ${paidName(rec.tier)} first, then pause it.` };
  if (proStartsLater(rec, nowMs)) return { why: `Nothing is charged until your trial ends. Pause once ${paidName(rec.tier)} has started.` };
  if (Number.isFinite(ms(rec.pausedUntil)) && ms(rec.pausedUntil) > nowMs) return { why: `${paidName(rec.tier)} is paused already.` };
  if (renewalHold(rec, nowMs)) return { why: PAUSE_WAITS };
  if (pastDueHold(rec, nowMs)) return { why: PAUSE_UNPAID };
  const end = ms(rec.proUntil);
  if (rec.interval === "year") {
    if (!(end > nowMs)) return { why: "There's no paid plan to pause." };
    // Stripe may be making the year's invoice in these minutes.
    if (end - nowMs < 600_000) return { why: PAUSE_WAITS };
    const start = Math.floor(nowMs / 1000) * 1000;
    const until = addMonths(isoOf(start), PAUSE_MONTHS);
    return { from: isoOf(start), until, renews: isoOf(end + ms(until) - start) };
  }
  const from = Number.isFinite(end) && end > nowMs ? end : nowMs;
  return { from: isoOf(from), until: addMonths(isoOf(from), PAUSE_MONTHS) };
}

/** A yearly pause of the kind made before this: booked for the end of the paid year, with the year's invoice skipped at Stripe. */
export const oldYearPause = (rec: PlanRecord): boolean => rec.interval === "year" && !!rec.pausedUntil && !(ms(rec.proUntil) >= ms(rec.pausedUntil));
/**
 * A yearly pause ended early: the new renewal day. The part of the month not taken comes off it again, so it is never later than the
 * pause was long. Of the older kind: its old day when the pause had not begun, or now, because the new year was never paid for.
 */
export function endYearPause(rec: PlanRecord, nowMs: number): { renews: string; now?: true } {
  const at = Math.floor(nowMs / 1000) * 1000;
  if (!oldYearPause(rec)) return { renews: isoOf(ms(rec.proUntil) - (ms(rec.pausedUntil) - at)) };
  return ms(rec.proUntil) > nowMs ? { renews: rec.proUntil! } : { renews: isoOf(at), now: true };
}
/** Paused, or paused before in this paid year, with the renewal moved: what is paid beside the plan moves too, and nothing ends for it. */
export const pauseMoved = (rec: PlanRecord | undefined): boolean => !!rec?.renewsAt && !!rec.pausedUntil && rec.interval === "year" && !oldYearPause(rec);
/** What waits while a pause's moved renewal is still to come: Stripe would price a move at $0 (setRenewal). */
export const moveWaitsUntil = (rec: PlanRecord | undefined, nowMs: number): string | null => (rec?.interval === "year" && rec.renewsAt && ms(rec.renewsAt) > nowMs ? rec.renewsAt : null);

/* ---------- the monthly Pro credits ---------- */

/**
 * The ledger ref of the Pro credits due now, or null. One grant per paid month: a monthly plan's
 * invoice is its month; a yearly invoice has twelve, one for each month since it was paid. Paused
 * months and the trial get none. The ledger keeps the ref, so it is paid once.
 */
export function dueGrantRef(rec: PlanRecord | undefined, nowMs: number): string | null {
  // A renewal on its way brings its credits when it is paid.
  if (!rec?.invoiceId || !rec.periodStart || planOf(rec, nowMs) !== "pro" || renewalHold(rec, nowMs)) return null;
  const k = rec.interval === "year" ? Math.min(11, monthsBetween(rec.periodStart, nowMs - (rec.pausedMs ?? 0))) : 0;
  return `plan.${rec.invoiceId}.${k}`;
}

/* ---------- Stripe webhook events ---------- */

/** The parts of a Stripe event the rules read (Stripe sends much more). */
export interface StripeEvent {
  id: string;
  type: string;
  created?: number;
  data: { object: Record<string, unknown> };
}

export interface EventCtx {
  nowMs: number;
  /** The member an event is about: from our ref (metadata or client_reference_id), the customer or the subscription. */
  memberOf: (o: { ref?: string | null; customer?: string | null; subscription?: string | null }) => string | null;
  /** Which tier a Stripe price id is (lib/billing/stripe.ts tierOfPrice): null for a price we don't know. */
  tierOf?: (priceId: string | null) => Tier | null;
}

export interface EventOutcome {
  /** False: an event already handled, one we don't use, or one about nobody we know. */
  handled: boolean;
  why?: "duplicate" | "ignored" | "unknown member" | "unpaid";
  memberId?: string;
  /** Credits to put on the ledger (each ref at most once). */
  grants: { memberId: string; delta: number; reason: "plan" | "topup"; ref: string }[];
  /** A proposal pack was paid for: hand it to onAiPackPaid (each ref once). */
  aiPack?: { memberId: string; ref: string };
  /** A renewal: send the value receipt for the period that just ended. */
  receipt?: { memberId: string; from: string; to: string };
  /** A payment failed, the first time since one was last paid: send the one "update your card" email. */
  payFailed?: { memberId: string; invoiceId: string };
  /** A second 500 names subscription for a member who has one alive (lookPlus.ts). Merlin never opens one: said in the log. */
  second?: true;
}

export const str = (v: unknown): string | null => (typeof v === "string" && v ? v : v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" ? (v as { id: string }).id : null);
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
export const unix = (n: number | null) => (n === null ? null : isoOf(n * 1000));

/** An invoice's subscription, wherever this API version puts it. */
export const invoiceSub = (inv: Record<string, unknown>) => str(inv.subscription) ?? str(obj(obj(inv.parent).subscription_details).subscription);
export const invoiceRef = (inv: Record<string, unknown>) =>
  str(obj(obj(inv.subscription_details).metadata).ref) ?? str(obj(obj(obj(inv.parent).subscription_details).metadata).ref) ?? str(obj(inv.metadata).ref);
/** The period an invoice paid for: its subscription line's, else the invoice's own. */
export function invoicePeriod(inv: Record<string, unknown>): { start: string | null; end: string | null; interval: "month" | "year" | null; price: string | null } {
  const lines = (obj(inv.lines).data as unknown[] | undefined) ?? [];
  const line = obj(lines.find((l) => obj(obj(l).period).end) ?? lines[0]);
  const p = obj(line.period);
  const recurring = obj(obj(line.price).recurring);
  const priceInterval = recurring.interval ?? obj(line.plan).interval;
  return {
    start: unix(num(p.start) ?? num(inv.period_start)),
    end: unix(num(p.end) ?? num(inv.period_end)),
    interval: priceInterval === "year" ? "year" : priceInterval === "month" ? "month" : null,
    // Stripe's API from 2025-03-31 (basil) moved the line's price to pricing.price_details.price (a bare id) and dropped price and plan.
    price: str(obj(line.price).id) ?? str(obj(line.plan).id) ?? str(obj(obj(line.pricing).price_details).price),
  };
}
/** Stripe's reasons for an invoice that pays for a new period (its first, or a renewal). */
export const PERIOD_REASONS = ["subscription_create", "subscription_cycle"] as const;
/**
 * The invoice pays for a period of its own (and so carries the month's credits): Stripe says it is
 * the subscription's first or a renewal. With no reason given, only the member's first paid invoice,
 * or one whose period starts at or after the end of the period last paid for, counts. A proration
 * (subscription_update), a threshold or a manual invoice never does.
 */
export function startsPeriod(inv: Record<string, unknown>, rec: PlanRecord, period: { start: string | null }): boolean {
  const reason = typeof inv.billing_reason === "string" && inv.billing_reason ? inv.billing_reason : null;
  if (reason) return (PERIOD_REASONS as readonly string[]).includes(reason);
  if (!rec.invoiceId) return true;
  return !!period.start && !!rec.proUntil && ms(period.start) >= ms(rec.proUntil) - DAY;
}
/** A tier read from metadata we set at checkout ("tier"), on a session or a subscription. */
const metaTier = (m: unknown): Tier | null => (obj(m).tier === "close" ? "close" : obj(m).tier === "pro" ? "pro" : null);
/** The trial's end we gave Stripe (metadata trial_end, unix seconds), on a session, a subscription or an invoice. */
function metaTrialEnd(...metas: unknown[]): number | null {
  for (const m of metas) {
    const v = obj(m).trial_end;
    const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}
const invoiceMetas = (inv: Record<string, unknown>) => [obj(inv.subscription_details).metadata, obj(obj(inv.parent).subscription_details).metadata, inv.metadata];
/**
 * Subscribed during the trial (Stripe's trialing status): Pro to the trial's end, plus a day's grace
 * while the first charge goes through, so nothing drops in between. Set to end: to the trial's end only.
 */
function holdTrial(rec: PlanRecord, endS: number, ending: boolean) {
  const end = endS * 1000;
  rec.proStartsAt = isoOf(end);
  rec.proUntil = ending ? isoOf(end) : later(rec.proUntil, isoOf(end + FIRST_CHARGE_GRACE_MS));
}
/** A subscription's period end, wherever this API version puts it. */
export const subPeriodEnd = (sub: Record<string, unknown>) => num(sub.current_period_end) ?? num(obj(((obj(sub.items).data as unknown[]) ?? [])[0]).current_period_end);
/** A subscription's price id (its first item). */
const subPrice = (sub: Record<string, unknown>) => {
  const item = obj(((obj(sub.items).data as unknown[]) ?? [])[0]);
  return str(obj(item.price).id) ?? str(obj(item.plan).id);
};
const subInterval = (sub: Record<string, unknown>): "month" | "year" | null => {
  const item = obj(((obj(sub.items).data as unknown[]) ?? [])[0]);
  const i = obj(obj(item.price).recurring).interval ?? obj(item.plan).interval;
  return i === "year" ? "year" : i === "month" ? "month" : null;
};

/** Money in, once per invoice or checkout (Stripe may send the same one under two events). */
export function pay(b: BillingState, row: BillingState["payments"][number]) {
  if (!b.payments.some((x) => x.ref === row.ref && x.kind === row.kind)) b.payments.push(row);
}

const later = (a: string | undefined, b: string | null) => (b && (!a || ms(b) > ms(a)) ? b : a);

/** How many paid invoice ids and ended subscription ids a member's record keeps, to tell a late event from news. */
const LATE_KEEP = 24;
export const keepId = (list: string[] | undefined, id: string): string[] => {
  const l = (list ?? []).filter((x) => x !== id);
  l.push(id);
  return l.slice(-LATE_KEEP);
};
/** A subscription event older than the newest one already applied for the same subscription (Stripe's created time). */
const staleSubEvent = (rec: PlanRecord, subId: string | null | undefined, created: number | undefined): boolean =>
  !!subId && typeof created === "number" && rec.subEvent?.id === subId && created < rec.subEvent.at;
const markSubEvent = (rec: PlanRecord, subId: string | null | undefined, created: number | undefined) => {
  if (subId && typeof created === "number" && !(rec.subEvent?.id === subId && rec.subEvent.at > created)) rec.subEvent = { id: subId, at: created };
};

/**
 * Apply one Stripe event to billing's state. Idempotent on the event id (an event Stripe sends
 * twice changes nothing the second time), and every grant carries a ref the ledger keeps once.
 */
export function applyEvent(b: BillingState, ev: StripeEvent, ctx: EventCtx): EventOutcome {
  const none = (why: EventOutcome["why"]): EventOutcome => ({ handled: false, why, grants: [] });
  if (!ev?.id || typeof ev.type !== "string") return none("ignored");
  if (b.events.includes(ev.id)) return none("duplicate");
  const o = obj(ev.data?.object);
  const now = isoOf(ctx.nowMs);
  const done = (out: EventOutcome) => {
    b.events.push(ev.id);
    if (b.events.length > EVENTS_KEEP) b.events.splice(0, b.events.length - EVENTS_KEEP);
    return out;
  };
  const recOf = (id: string) => (b.members[id] ??= {});
  // 500 names a month is a subscription of its own, never the plan: nothing below may see its events.
  if (isLookPlusEvent(b, ev)) return done(applyLookPlus(b, ev, ctx));

  switch (ev.type) {
    case "checkout.session.completed": {
      const meta = obj(o.metadata);
      const id = ctx.memberOf({ ref: str(o.client_reference_id) ?? str(meta.ref), customer: str(o.customer), subscription: str(o.subscription) });
      if (!id) return done(none("unknown member"));
      const rec = recOf(id);
      if (str(o.customer)) rec.customerId = str(o.customer)!;
      if (o.mode === "subscription") {
        if (str(o.subscription)) rec.subscriptionId = str(o.subscription)!;
        const interval = meta.interval === "year" ? "year" : "month";
        rec.interval = interval;
        // Pro or Close, as checkout was asked for (metadata tier).
        rec.tier = metaTier(meta) ?? "pro";
        const settled = o.payment_status === "paid" || o.payment_status === "no_payment_required";
        const trialEnd = metaTrialEnd(meta);
        if (settled && trialEnd && trialEnd * 1000 > ctx.nowMs && !rec.invoiceId) {
          // Bought during the trial: trialing at Stripe, nothing charged yet. Pro now and through the
          // trial's end; the first paid invoice then moves Pro to its period's end.
          holdTrial(rec, trialEnd, false);
          delete rec.cancelAt;
        } else if (settled) {
          // Pro at once, until the first invoice says exactly to when.
          rec.proUntil = later(rec.proUntil, addMonths(now, interval === "year" ? 12 : 1));
          rec.paidSince ??= now;
          delete rec.cancelAt;
        }
        return done({ handled: true, memberId: id, grants: [] });
      }
      // The proposal pack: the same pattern as the top-up, handed on (onAiPackPaid) instead of credits.
      if (o.mode === "payment" && meta.kind === "aipack") {
        if (o.payment_status !== "paid") return done(none("unpaid"));
        const ref = `aipack.${str(o.id) ?? ev.id}`;
        pay(b, { memberId: id, at: now, cents: num(o.amount_total) ?? 0, kind: "aipack", ref: str(o.id) ?? ev.id });
        return done({ handled: true, memberId: id, grants: [], aiPack: { memberId: id, ref } });
      }
      if (o.mode === "payment" && meta.kind === "topup") {
        if (o.payment_status !== "paid") return done(none("unpaid"));
        const cents = num(o.amount_total) ?? 0;
        pay(b, { memberId: id, at: now, cents, kind: "topup", ref: str(o.id) ?? ev.id });
        return done({ handled: true, memberId: id, grants: [{ memberId: id, delta: TOPUP_CREDITS, reason: "topup", ref: `topup.${str(o.id) ?? ev.id}` }] });
      }
      return done(none("ignored"));
    }
    case "invoice.paid": {
      const sub = invoiceSub(o);
      const id = ctx.memberOf({ ref: invoiceRef(o), customer: str(o.customer), subscription: sub });
      if (!id) return done(none("unknown member"));
      if (!sub) return done(none("ignored"));
      const rec = recOf(id);
      const period = invoicePeriod(o);
      const cents0 = (num(o.amount_paid) ?? 0) === 0;
      if (cents0 && period.end && rec.movedEnds?.some((x) => Math.abs(ms(x) - ms(period.end)) < 60_000)) return done({ handled: true, memberId: id, grants: [] });
      const prevStart = rec.periodStart;
      const prevInvoice = rec.invoiceId;
      // A late invoice for a subscription Stripe already deleted counts for what it paid, and never brings the subscription back.
      if (!rec.endedSubs?.includes(sub)) rec.subscriptionId = sub;
      if (str(o.customer)) rec.customerId = str(o.customer)!;
      const cents = num(o.amount_paid) ?? 0;
      // Remembered, so a payment_failed that arrives after it (Stripe doesn't promise order) is known to be old.
      if (str(o.id)) rec.paidInvoices = keepId(rec.paidInvoices, str(o.id)!);
      if (typeof ev.created === "number") rec.paidEventAt = Math.max(rec.paidEventAt ?? 0, ev.created);
      // Paid: a failed payment is behind them, and the subscription is in good standing again.
      delete rec.payFailedAt;
      delete rec.payFailedInvoice;
      if (rec.subStatus === "past_due" || rec.subStatus === "unpaid" || rec.subStatus === "incomplete") rec.subStatus = "active";
      // Only a period's first invoice pays for a period: the month's credits, the period's start and
      // the plan's price come from it. A proration (a move between Pro and Close, billing_reason
      // subscription_update) is money in and nothing more.
      if (!startsPeriod(o, rec, period)) {
        if (cents > 0) pay(b, { memberId: id, at: now, cents, kind: rec.interval === "year" ? "year" : "month", ref: str(o.id) ?? ev.id });
        return done({ handled: true, memberId: id, grants: [] });
      }
      if (period.interval) rec.interval = period.interval;
      const paidTier = ctx.tierOf?.(period.price) ?? metaTier(invoiceMetas(o).find((m) => metaTier(m)));
      if (paidTier) rec.tier = paidTier;
      // The $0 invoice Stripe makes when a subscription starts in its trial: it pays for nothing.
      // No credits, no money in, not the first paid month. Pro holds to the trial's end.
      const trialEnd = metaTrialEnd(...invoiceMetas(o)) ?? (rec.proStartsAt ? Math.floor(ms(rec.proStartsAt) / 1000) : null);
      if (cents === 0 && !prevInvoice && trialEnd && (!period.end || ms(period.end) <= trialEnd * 1000 + 60_000)) {
        if (trialEnd * 1000 > ctx.nowMs) holdTrial(rec, trialEnd, !!rec.cancelAt);
        return done({ handled: true, memberId: id, grants: [] });
      }
      // Paid Pro has started: the trial's wait is over.
      delete rec.proStartsAt;
      delete rec.renewsAt;
      delete rec.movedEnds;
      delete rec.pausedMs;
      rec.proUntil = later(rec.proUntil, period.end ?? addMonths(now, rec.interval === "year" ? 12 : 1));
      rec.paidSince ??= now;
      rec.invoiceId = str(o.id) ?? ev.id;
      rec.periodStart = period.start ?? now;
      if (cents > 0 || !rec.cents) rec.cents = cents || rec.cents;
      // A pause that has run its course is over once Pro is paid again.
      if (rec.pausedUntil && ms(rec.pausedUntil) <= ctx.nowMs) delete rec.pausedUntil, delete rec.pausedFrom;
      delete rec.backAt;
      pay(b, { memberId: id, at: now, cents, kind: rec.interval === "year" ? "year" : "month", ref: rec.invoiceId });
      const ref = dueGrantRef(rec, ctx.nowMs);
      // A renewal sends the receipt for the period before. The first charge after a trial (also a
      // "subscription_cycle" at Stripe) follows no paid period, so it sends none.
      const renewal = o.billing_reason === "subscription_cycle" && !!prevInvoice;
      return done({
        handled: true,
        memberId: id,
        grants: ref ? [{ memberId: id, delta: PRO_CREDITS, reason: "plan", ref }] : [],
        ...(renewal ? { receipt: { memberId: id, from: prevStart ?? rec.paidSince!, to: rec.periodStart } } : {}),
      });
    }
    case "invoice.payment_failed": {
      // A renewal (or a first charge) didn't go through. Stripe retries it; the plan holds while it
      // does (lib/plan.ts pastDueHold). Kept so the app can say so, and emailed once per invoice.
      const sub = invoiceSub(o);
      const id = ctx.memberOf({ ref: invoiceRef(o), customer: str(o.customer), subscription: sub });
      if (!id) return done(none("unknown member"));
      if (!sub) return done(none("ignored"));
      const rec = recOf(id);
      const inv = str(o.id) ?? ev.id;
      // Late news. Stripe doesn't promise order: a failure can arrive after the same invoice was paid
      // (the retry went through), after a later payment, or after the subscription ended. None of
      // those is a failure now: nothing changes and no email goes out.
      if (rec.paidInvoices?.includes(inv)) return done(none("ignored"));
      if (typeof ev.created === "number" && rec.paidEventAt && ev.created < rec.paidEventAt) return done(none("ignored"));
      if (rec.endedSubs?.includes(sub)) return done(none("ignored"));
      if (!rec.subscriptionId) rec.subscriptionId = sub;
      if (str(o.customer)) rec.customerId = str(o.customer)!;
      // One email for a failure, however many retries (or invoices) fail before one is paid.
      const first = !rec.payFailedAt;
      rec.payFailedAt ??= now;
      rec.payFailedInvoice = inv;
      if (!rec.subStatus || rec.subStatus === "active") rec.subStatus = "past_due";
      return done({ handled: true, memberId: id, grants: [], ...(first ? { payFailed: { memberId: id, invoiceId: inv } } : {}) });
    }
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const id = ctx.memberOf({ ref: str(obj(o.metadata).ref), customer: str(o.customer), subscription: str(o.id) });
      if (!id) return done(none("unknown member"));
      const rec = recOf(id);
      // An update about a subscription that is not the member's current one (an old one Stripe is
      // still retrying, say) doesn't take the place of the one they have.
      if (rec.subscriptionId && str(o.id) && rec.subscriptionId !== str(o.id) && (o.status === "canceled" || o.status === "incomplete_expired")) return done(none("ignored"));
      // Late news about a subscription Stripe already deleted (events can arrive out of order): it
      // stays ended. The member is on Free and can buy again, which makes a new subscription.
      if (str(o.id) && rec.endedSubs?.includes(str(o.id)!)) return done(none("ignored"));
      // And an update older than the one already applied changes nothing.
      if (staleSubEvent(rec, str(o.id), ev.created)) return done(none("ignored"));
      markSubEvent(rec, str(o.id), ev.created);
      if (str(o.id)) rec.subscriptionId = str(o.id)!;
      if (str(o.customer)) rec.customerId = str(o.customer)!;
      if (typeof o.status === "string" && o.status) rec.subStatus = o.status;
      if (o.status === "active" || o.status === "trialing") delete rec.payFailedAt, delete rec.payFailedInvoice;
      const interval = subInterval(o);
      if (interval) rec.interval = interval;
      // An upgrade to Close, or back to Pro, changes the subscription's price: its tier follows.
      const subTier = ctx.tierOf?.(subPrice(o)) ?? metaTier(o.metadata);
      if (subTier) rec.tier = subTier;
      const end = unix(subPeriodEnd(o));
      if (o.cancel_at_period_end === true || num(o.cancel_at)) rec.cancelAt = unix(num(o.cancel_at)) ?? end ?? rec.proUntil ?? now;
      else delete rec.cancelAt;
      // Trialing (bought during the trial): Pro through the trial's end, and to the end only once it
      // is set to end. Nothing is charged before then, so nothing is paid for past it.
      const trialEnd = o.status === "trialing" ? num(o.trial_end) ?? metaTrialEnd(o.metadata) : null;
      if (trialEnd && trialEnd * 1000 > ctx.nowMs && !rec.invoiceId) {
        holdTrial(rec, trialEnd, !!rec.cancelAt);
        if (rec.cancelAt && ms(rec.cancelAt) > trialEnd * 1000) rec.cancelAt = isoOf(trialEnd * 1000);
      } else if (o.status && o.status !== "trialing" && rec.proStartsAt && ms(rec.proStartsAt) <= ctx.nowMs) delete rec.proStartsAt;
      const pause = o.pause_collection ? obj(o.pause_collection) : null;
      if (pause && num(pause.resumes_at)) {
        rec.pausedUntil = unix(num(pause.resumes_at))!;
        rec.pausedFrom ??= rec.proUntil && ms(rec.proUntil) > ctx.nowMs ? rec.proUntil : now;
      } else if (!pause && rec.pausedUntil && !rec.renewsAt) pauseOver(rec);
      return done({ handled: true, memberId: id, grants: [] });
    }
    case "customer.subscription.deleted": {
      const id = ctx.memberOf({ ref: str(obj(o.metadata).ref), customer: str(o.customer), subscription: str(o.id) });
      if (!id) return done(none("unknown member"));
      const rec = recOf(id);
      // Deleted is final at Stripe: remembered, so nothing that arrives later brings it back.
      const already = !!str(o.id) && !!rec.endedSubs?.includes(str(o.id)!);
      if (str(o.id)) rec.endedSubs = keepId(rec.endedSubs, str(o.id)!);
      markSubEvent(rec, str(o.id), ev.created);
      if (rec.proStartsAt && !rec.invoiceId && !rec.paidSince) {
        // Ended before its first charge (bought during the trial, cancelled inside it): nothing was
        // paid for, so nothing runs on. The member's own trial carries on to its end, then Free. Not churn.
        if (!rec.subscriptionId || rec.subscriptionId === str(o.id)) delete rec.subscriptionId, (rec.subStatus = "canceled");
        delete rec.proStartsAt;
        delete rec.proUntil;
        delete rec.cancelAt;
        return done({ handled: true, memberId: id, grants: [] });
      }
      // An old subscription ending while the member has another one now: nothing changes for them.
      if (rec.subscriptionId && str(o.id) && rec.subscriptionId !== str(o.id)) return done({ handled: true, memberId: id, grants: [] });
      // Pro runs to the end of what was paid for (proUntil), then Free. No new charge comes. Ended
      // after failed payments (held through the retries): it ends now.
      delete rec.subscriptionId;
      rec.subStatus = "canceled";
      rec.endedAt = rec.proUntil && ms(rec.proUntil) > ctx.nowMs ? rec.proUntil : already && rec.endedAt ? rec.endedAt : now;
      delete rec.payFailedAt;
      delete rec.payFailedInvoice;
      rec.cancelAt ??= rec.proUntil ?? now;
      delete rec.pausedUntil;
      delete rec.pausedFrom;
      delete rec.renewsAt;
      b.ended.push({ memberId: id, at: now });
      return done({ handled: true, memberId: id, grants: [] });
    }
    default:
      return done(none("ignored"));
  }
}

/* ---------- what the app shows ---------- */

/** The member is paused now (Free, no charge), or a pause is booked. */
export const pauseState = (rec: PlanRecord | undefined, nowMs: number): "now" | "booked" | null =>
  pausedAt(rec, nowMs) ? "now" : rec?.pausedUntil && ms(rec.pausedUntil) > nowMs ? "booked" : null;

/**
 * The line that frames the annual plan by the member's own rate: Pro yearly is under $50 a month.
 * Only with a rate of theirs that makes an hour worth more than that, else null.
 */
export function annualLine(hourly: number | null): string | null {
  if (!hourly || !Number.isFinite(hourly)) return null;
  const perMonth = PRICES.year / 12;
  if (hourly < perMonth) return null;
  return "Less than an hour of your time a month.";
}

/** An hourly figure from a member's rate: hourly as it is, a monthly retainer over about 60 hours a month. */
export function hourlyOf(rate: { kind: "monthly" | "hourly"; amount: number } | null): number | null {
  if (!rate || !(rate.amount > 0)) return null;
  return rate.kind === "hourly" ? rate.amount : rate.amount / 60;
}
