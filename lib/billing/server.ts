/**
 * Billing on the server: the member's actions (checkout, top-up, the portal, cancel, keep, pause,
 * resume), the Stripe webhook, and the sweep that sends the trial notices. Every change to the
 * state goes through the table's write queue (mutate), so it lands in order with everything else.
 *
 * Works only while billing is live (lib/plan.ts billingLive: RN_BILLING=1 and Stripe set up).
 * Stripe ids stay on the server; the browser only ever gets a Checkout or Portal address.
 */
import { ActionError, loadSeed, loadState, lookPlusFor, memberByToken, tableInternals as T, type State } from "../table";
import { billingLive, liveSubStatus, planOf, pastDueHold, renewalHold, upgradeUrl } from "../plan";
import { onAiPackPaid } from "./aiPack";
import { addMonths, applyEvent, canClose, closeEndingDays, closeTrialLeft, emptyBilling, usedClose, ENDING_DAYS, FIRST_CHARGE_GRACE_MS, keepTrialEnd, pauseDates, PAUSE_MONTHS, PAUSE_WAITS, renewingUntil, MOVE_WAITS, chargeComing, closePlanIn, pauseOver, endYearPause, moveWaitsUntil, oldYearPause, proStartsLater, annualLine, hourlyOf, TIER_NAME, paidName, tierPrice, dueGrantRef, type StripeEvent, type Tier } from "./rules";
import { LOOK_PLUS, lookPlusKeeps, lookPlusMoves, lookPlusOn, lookPlusOver, lookPlusSells, lookPlusStop, lookPlusView } from "./lookPlus";
import * as stripe from "./stripe";
import { closeEndingEmail, paymentFailedEmail, renewalEmail, trialEndedEmail, trialEndingEmail, trialReceiptEmail, valueCounts, type ValueCounts } from "./emails";
import { emailEnabled, sendEmail } from "../email";
import { publicBase } from "../links";
import { addSignIn } from "../signin";
import { closeHiddenFor, soonFor } from "../soon";
import { peek } from "../cow";
import { alone, beginMoney, claimsOn, type CreditKey, type Money } from "../db/claims";
import { lookSiteEnv } from "../visitors/env";
import { FOUNDING_ENDED, foundingOn, isFounding } from "./founding";
import { parseOwn } from "../ownKeys";

const DAY = 86_400_000;
/** "November 18", with the year when it isn't this one. */
const dayWords = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", ...(d.getUTCFullYear() === new Date().getUTCFullYear() ? {} : { year: "numeric" }), timeZone: "UTC" });
};
const NOT_LIVE = "Plans aren't open yet.";
const CLOSE_NOT_LIVE = "Ultra isn't open yet.";
/** Ultra not on sale (lib/soon.ts closeHiddenOn, the default): what anyone hears if they ask for it anyway. A plan already paid for as Close is kept. */
export const CLOSE_HIDDEN = "Ultra is coming soon. Pro has everything that is open today, Contracts included.";
/** Proposals "Coming soon" (lib/soon.ts): the proposal pack is not sold. */
export const AI_PACK_SOON = "Proposals are coming soon, so the proposal pack isn't on sale yet.";
export const SIGNED_OUT = "You're signed out. Sign in again to manage your plan.";

/** The member behind a billing ref, customer or subscription. */
function memberOf(s: State, all: { id: string }[]) {
  const byRef = new Map(all.map((m) => [T.billingRef(m.id), m.id]));
  return (o: { ref?: string | null; customer?: string | null; subscription?: string | null }): string | null => {
    if (o.ref && byRef.has(o.ref)) return byRef.get(o.ref)!;
    for (const [id, rec] of Object.entries(s.billing?.members ?? {})) {
      if (o.subscription && rec.subscriptionId === o.subscription) return id;
      if (o.customer && rec.customerId === o.customer) return id;
    }
    return null;
  };
}

/* ---------- what a member did, as counts ---------- */

/** What a member got between two times (lib/billing/emails.ts valueCounts, kept there so the app's receipt reads the same counts). */
export { valueCounts };

/** Counts for one member, reading the open roles the scan followed. */
async function countsFor(memberId: string, fromIso: string, toIso: string): Promise<ValueCounts> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const fnOfEng = (engId: string) => {
    const e = g.engagements.get(engId);
    return e ? T.fnOf(e, s) : null;
  };
  return valueCounts(s, tracks, fnOfEng, memberId, fromIso, toIso);
}

const baseOf = (origin?: string) => (publicBase() || origin || "").replace(/\/$/, "");

/** A one-time sign-in link (7 days) that opens the plans. Made inside a write. */
function planLink(s: State, memberId: string, base: string, nowMs: number): string {
  const { token } = addSignIn(s, memberId, "message", nowMs);
  return `${base}/?k=${encodeURIComponent(token)}&p=billing&plans=1`;
}

/** The member's own rate, framed for the annual line (or null). */
function rateLineOf(s: State, memberId: string): string | null {
  const b = s.benchRates.filter((x) => x.by === memberId).sort((x, y) => y.at.localeCompare(x.at))[0];
  return annualLine(hourlyOf(b ? { kind: b.kind, amount: b.amount } : null));
}

/* ---------- the member's actions ---------- */

export type BillingOp = "checkout" | "topup" | "portal" | "cancel" | "keep" | "pause" | "resume" | "tier" | "tierPreview" | "aipack" | "founding" | "names" | "namesCancel" | "namesKeep";
/** /founding for a member already paying for Pro or Ultra: nothing to buy. */
export const FOUNDING_PAID = "You're already on Pro.";
/** Said (with the portal opening) when a new checkout would make a second subscription. */
export const LIVE_SUB_PORTAL = "You still have a plan at Stripe. Update your card or end that plan in billing first, so nothing is charged twice.";

/**
 * The confirm step before a move between Pro and Close: what is charged today and after. `cents` from
 * Stripe's preview, else (null) the plain difference in price for the rest of the period.
 */
export function tierChangeWords(tier: Tier, interval: "month" | "year", cents: number | null, proUntil: string | null, trialCloseUntil: string | null = null): string {
  const per = `$${tierPrice(tier, interval)} a ${interval}`;
  const renews = proUntil ? ` from ${dayWords(proUntil)}` : " from your next renewal";
  const ends = trialCloseUntil ? `stop when your trial ends on ${dayWords(trialCloseUntil)}` : "stop now";
  if (tier === "pro") return `Switch to Pro: nothing is charged today. What you paid over for Ultra goes toward your next invoice. Then ${per}${renews}. Proposals, sending for signature and the rest of Ultra ${ends}.`;
  const diff = tierPrice("close", interval) - tierPrice("pro", interval);
  if (cents !== null && cents > 0) return `Upgrade to Ultra: $${(cents / 100).toFixed(2).replace(/\.00$/, "")} is charged today to your card on file, the difference for the rest of this ${interval}. Then ${per}${renews}.`;
  if (cents !== null) return `Upgrade to Ultra: nothing is charged today. Then ${per}${renews}.`;
  return `Upgrade to Ultra: Ultra is $${diff} a ${interval} more than Pro. Today your card on file is charged the difference for the rest of this ${interval}. Then ${per}${renews}.`;
}
/** Said when someone not on Close (or the trial) asks for the proposal pack. */
export const AI_PACK_CLOSE = "The proposal pack is for Ultra, where Merlin drafts your proposals from your calls. Move to Ultra first.";

/* ---------- 500 names a month (lookPlus.ts) ---------- */

export const NAMES_OFF = `${LOOK_PLUS.name} isn't on sale yet.`;
export const NAMES_NEED_PRO = `${LOOK_PLUS.name} needs Pro. Choose Pro first.`;
export const NAMES_PRO_ENDS = `Your Pro plan is set to stop. Keep Pro first, then ${LOOK_PLUS.name}.`;
export const NAMES_PRO_FAILED = "Your last Pro payment didn't go through. Update your card first.";
export const NAMES_PRO_WAITS = `Your Pro plan hasn't started yet. Get ${LOOK_PLUS.name} once it has.`;
export const NAMES_HAVE = `You have ${LOOK_PLUS.name} already.`;
export const NAMES_NONE = `You don't have ${LOOK_PLUS.name}.`;

/** A member's Checkout for it that is being opened now (this process): two taps are one. */
const buying = new Map<string, Promise<{ url?: string }>>();
async function buyNames(id: string, who: { ref: string; email: string }, base: string, nowMs: number, billing: boolean): Promise<{ url?: string }> {
  const busy = buying.get(id);
  if (busy) return busy;
  const run = (async () => {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const rec = s.billing?.members[id];
    if (!lookPlusFor(seed, s, T.memberIndex(seed, s).byId.get(id) ?? null)) throw new ActionError(NAMES_OFF);
    if (planOf(rec, nowMs) !== "pro" || !rec?.subscriptionId || !rec.customerId || rec.comp) throw new ActionError(NAMES_NEED_PRO);
    if (rec.payFailedAt) throw new ActionError(NAMES_PRO_FAILED);
    if (proStartsLater(rec, nowMs)) throw new ActionError(NAMES_PRO_WAITS);
    if (rec.cancelAt || Date.parse(rec.pausedUntil ?? "") > nowMs) throw new ActionError(NAMES_PRO_ENDS);
    // Stripe says whether there is one, not only what Merlin was told: its news may still be on the way here.
    const all = await stripe.liveSubscriptions(rec.customerId);
    if (!all) throw new stripe.StripeError("Merlin couldn't reach the payment service. Try again in a moment.");
    const live = all.filter((x) => x.lookPlus && x.status !== "incomplete");
    if (live.length) throw new ActionError(NAMES_HAVE);
    const gone = rec.lookPlus?.subscriptionId;
    if (gone) await namesOver(id, gone);
    if (!lookPlusSells((await loadState()).billing?.members[id], nowMs)) throw new ActionError(NAMES_HAVE);
    const last = rec.lookPlus?.session?.id ?? null;
    // The Checkout opened before, while it can still be paid: never a second one beside it.
    const open = last ? await stripe.openCheckout(last) : null;
    if (open) return { url: open };
    const made = await stripe.checkoutLookPlus({ ...who, customerId: rec.customerId }, base, last, billing);
    await T.mutate((d) => {
      const r = d.billing?.members[id];
      if (r) (r.lookPlus ??= {}).session = { id: made.id, open: true };
    });
    return { url: made.url };
  })();
  buying.set(id, run);
  try {
    return await run;
  } finally {
    buying.delete(id);
  }
}
/** After Pro was cancelled or paused: what happens to the names, in one line for the same message. Empty when they have none, or keep them for now. */
async function namesEndToo(id: string, nowMs: number): Promise<string> {
  await syncLookPlus(id, nowMs);
  const rec = (await loadState()).billing?.members[id];
  const v = lookPlusOn(rec, nowMs) ? lookPlusView(rec, nowMs, false) : null;
  return v?.state === "ending" && v.at ? ` ${LOOK_PLUS.name} ends on ${dayWords(v.at)}.` : "";
}
/** Stripe says it is over: as its own event will say, which may come later or have been lost. */
const namesOver = (id: string, sub: string) =>
  T.mutate((d) => {
    if (d.billing && d.billing.members[id]?.lookPlus?.subscriptionId === sub) lookPlusOver(d.billing, id, sub, Date.now());
  });
async function endNamesNow(id: string, sub: string) {
  await stripe.endUnpaid(sub);
  await namesOver(id, sub);
}
const namesEnding = (id: string, sub: string, nowMs: number) =>
  T.mutate((d) => {
    const y = d.billing?.members[id]?.lookPlus;
    if (y?.subscriptionId === sub) y.cancelAt ??= y.until ?? new Date(nowMs).toISOString();
  });

/**
 * Pro's end carried over to 500 names a month, at Stripe (lookPlusStop), and a Checkout still open for it closed. After every
 * event, every change of Pro here, an account closed, and once an hour for everyone (sweep), so one that Stripe missed is
 * tried again. It never touches the plan.
 */
export async function syncLookPlus(only: string | null, nowMs = Date.now()): Promise<number> {
  if (!billingLive()) return 0;
  const s = await loadState();
  let n = 0;
  for (const [id, rec] of only ? [[only, s.billing?.members[only]] as const] : Object.entries(s.billing?.members ?? {})) {
    const x = rec?.lookPlus;
    if (!x) continue;
    const closed = !!s.closures?.[id];
    try {
      const stop = lookPlusStop(rec, nowMs, closed);
      if (stop === "now") await endNamesNow(id, x.subscriptionId!), n++;
      else if (stop === "end") {
        await stripe.setCancel(x.subscriptionId!, true);
        await namesEnding(id, x.subscriptionId!, nowMs);
        n++;
      } else if (x.moveTo && x.subscriptionId) {
        // A yearly plan's pause moved: the names' month moves as far, with no charge and no credit.
        const { moveTo: to, subscriptionId: sub } = x;
        const names = (f: (y: NonNullable<typeof x>) => void) =>
          T.mutate((d) => {
            const y = d.billing?.members[id]?.lookPlus;
            if (y?.subscriptionId === sub) f(y);
          });
        if (Date.parse(to) > nowMs) {
          await names((y) => void (y.movedEnds = [...(y.movedEnds ?? []), to].slice(-6)));
          await stripe.setRenewal(sub, to);
          n++;
        }
        await names((y) => {
          if (Date.parse(to) > nowMs) (y.until = to), y.cancelAt && (y.cancelAt = to);
          if (y.moveTo === to) delete y.moveTo;
        });
      }
      if (x.session?.open && (closed || !lookPlusSells(rec, nowMs))) {
        // Paid or over already: Stripe refuses, and there is nothing left to close.
        await stripe.expireCheckout(x.session.id).catch((e) => {
          if (!(e instanceof stripe.StripeError) || !e.status || e.status >= 500) throw e;
        });
        await T.mutate((d) => {
          const y = d.billing?.members[id]?.lookPlus;
          if (y?.session?.id === x.session!.id) delete y.session.open;
        });
      }
    } catch (e) {
      console.error("500 names a month couldn't be stopped at Stripe, tried again within the hour", e instanceof Error ? e.message : "error");
    }
  }
  return n;
}

/**
 * What a closed account left to do at Stripe (PlanRecord.stopSub, rules.ts closePlanIn). Tried as the account closes and once an hour
 * (sweep) until Stripe has said yes, so a call that failed never charges a closed account.
 */
export async function stopClosed(only: string | null, nowMs = Date.now()): Promise<number> {
  if (!billingLive()) return 0;
  const s = await loadState();
  let n = 0;
  for (const [id, was] of only ? [[only, s.billing?.members[only]] as const] : Object.entries(s.billing?.members ?? {})) {
    if (!was?.stopSub) continue;
    try {
      // Still waiting when the paid days ended: its renewal is on its way now. Brought back before Stripe heard: nothing to stop.
      const x = await T.mutate((d) => {
        const r = d.billing?.members[id];
        if (!r?.stopSub) return null;
        if (!r.stopSub.now) {
          if (!d.closures?.[id] || r.subscriptionId !== r.stopSub.id) return void delete r.stopSub, null;
          if (chargeComing(r, nowMs)) closePlanIn(r, nowMs);
        }
        return { ...r.stopSub! };
      });
      if (!x) continue;
      if (x.now) await stripe.endUnpaid(x.id);
      else await stripe.setCancel(x.id, true);
      await T.mutate((d) => {
        const r = d.billing?.members[id];
        if (r?.stopSub?.id !== x.id) return;
        delete r.stopSub;
        if (!x.now) r.cancelAt = r.proUntil ?? new Date(nowMs).toISOString();
      });
      n++;
    } catch (e) {
      console.error("account close: the plan couldn't be stopped at Stripe, tried again within the hour", e instanceof Error ? e.message : "error");
    }
  }
  return n;
}

/** A day the renewal is about to move to, written before Stripe is asked: its $0 invoice can be here before the answer (rules.ts invoice.paid). */
const noteMove = (id: string, to: string) =>
  T.mutate((d) => {
    const r = d.billing?.members[id];
    if (r) r.movedEnds = [...(r.movedEnds ?? []), to].slice(-6);
  });
let yearCounts = "";
/**
 * Yearly plans paused before the pause moved the renewal: Stripe skipped the year's invoice and would make the next one a year on, so
 * Pro would not have come back after the month. Their renewal is set to the day they were told Pro returns, the charge comes that day,
 * and nothing before it. Every hour (sweep), once for each. Those whose month is over already are counted in the log and left: charging
 * them on a day nobody told them is for a person to decide. Counts only.
 */
export async function repairYearPauses(nowMs = Date.now()): Promise<{ repaired: number; over: number }> {
  if (!billingLive()) return { repaired: 0, over: 0 };
  const s = await loadState();
  let repaired = 0;
  let over = 0;
  for (const [id, rec] of Object.entries(s.billing?.members ?? {})) {
    if (rec.interval !== "year" || !rec.subscriptionId || rec.renewsAt || rec.cancelAt || rec.payFailedAt || (rec.subStatus && rec.subStatus !== "active") || s.closures?.[id]) continue;
    if (!(rec.pausedUntil && Date.parse(rec.pausedUntil) > nowMs)) {
      if (planOf(rec, nowMs) !== "pro" && rec.proUntil) over++;
      continue;
    }
    // Too close to its end to be sure Stripe hears it first: counted next hour.
    if (Date.parse(rec.pausedUntil) - nowMs < 600_000) continue;
    const { pausedFrom, pausedUntil, subscriptionId } = rec;
    try {
      await noteMove(id, pausedUntil);
      await stripe.setRenewal(subscriptionId, pausedUntil, true);
      await T.mutate((d) => {
        const r = d.billing?.members[id];
        // Stripe's own event may have said "no pause" already: the pause the member was told stays.
        if (r?.subscriptionId === subscriptionId) Object.assign(r, { pausedFrom, pausedUntil, renewsAt: pausedUntil });
      });
      repaired++;
    } catch (e) {
      console.error("a yearly pause couldn't be set right at Stripe, tried again within the hour", e instanceof Error ? e.message : "error");
    }
  }
  const line = `yearly pauses of the older kind: ${repaired} set right now, ${over} with their month over and Pro not back`;
  if ((repaired || over) && line !== yearCounts) console.log((yearCounts = line));
  return { repaired, over };
}

/** A member's move between Pro and Close that is on its way to Stripe now (this process). */
const tierMoves = new Map<string, { tier: Tier; run: Promise<{ message: string }> }>();

/**
 * One billing action for the signed-in member. Checkout, top-up and portal answer with a Stripe
 * address to open; the rest change the subscription at Stripe first, then here (the webhook that
 * follows agrees).
 */
export async function billingAction(token: string | null, op: BillingOp, body: { interval?: unknown; tier?: unknown; from?: unknown }, origin?: string): Promise<{ url?: string; message?: string; todayCents?: number }> {
  if (!billingLive()) throw new ActionError(NOT_LIVE);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) throw new ActionError(SIGNED_OUT);
  let rec = s.billing?.members[me.id];
  const base = baseOf(origin);
  const nowMs = Date.now();
  // /founding's button for a member on Free or in the trial (lib/billing/founding.ts): the account is stamped founding
  // (a Free member who never had a trial gets the founding trial, once onboarded), then checkout for Pro monthly.
  if (op === "founding") {
    if (!foundingOn()) throw new ActionError(FOUNDING_ENDED);
    if (planOf(rec, nowMs) === "pro" || (rec?.subscriptionId && liveSubStatus(rec.subStatus))) throw new ActionError(FOUNDING_PAID);
    if (!isFounding(rec))
      await T.mutate((d) => {
        d.billing ??= emptyBilling();
        const r = (d.billing.members[me.id] ??= {});
        if (planOf(r, Date.now()) === "pro" || r.founding) return;
        r.founding = { at: new Date().toISOString() };
        T.startTrialIn(d, me.id, Date.now());
      });
    rec = (await loadState()).billing?.members[me.id];
    op = "checkout";
    body = { interval: "month", tier: "pro" };
  }
  const who = { ref: T.billingRef(me.id), email: me.email, ...(rec?.customerId ? { customerId: rec.customerId } : {}) };
  try {
    switch (op) {
      case "checkout": {
        const tier: Tier = body.tier === "close" ? "close" : "pro";
        // Ultra not on sale (the default until RN_ULTRA=on): nobody can buy it, admins included.
        if (tier === "close" && closeHiddenFor(me.email)) throw new ActionError(CLOSE_HIDDEN);
        if (tier === "close" && !stripe.closeReady()) throw new ActionError(CLOSE_NOT_LIVE);
        // Already paying: Pro and Close move on the same subscription (the tier op), not a second one.
        if (planOf(rec, nowMs) === "pro" && rec?.subscriptionId && !rec.payFailedAt) throw new ActionError(`You're on ${TIER_NAME[rec.tier ?? "pro"]} already. Change your plan on Plan and billing.`);
        // A subscription still alive at Stripe (trialing, active, past due, unpaid, incomplete): a second
        // checkout would charge twice. The member goes to Stripe's portal to update the card or end it.
        const live = rec?.subscriptionId && liveSubStatus(rec.subStatus) ? [{ id: rec.subscriptionId }] : rec?.customerId ? ((await stripe.liveSubscriptions(rec.customerId)) ?? []).filter((x) => !x.lookPlus) : null;
        if (live?.length) {
          if (rec?.customerId) return { url: await stripe.portal(rec.customerId, base), message: LIVE_SUB_PORTAL };
          throw new ActionError(LIVE_SUB_PORTAL);
        }
        // During the trial with more than 48 hours left, the first charge waits for its end (keepTrialEnd).
        // No discount applied on its own, beta members included: a code is typed in Stripe's box at checkout. The one
        // exception is a founding account buying Pro monthly (lib/billing/founding.ts): the founding coupon.
        const interval = body.interval === "year" ? "year" : "month";
        return { url: await stripe.checkoutPro(who, interval, base, keepTrialEnd(rec, nowMs), tier, isFounding(rec), body.from === "looking" && !!lookSiteEnv()) };
      }
      case "tier": {
        // Upgrade from Pro to Close, or back, on the subscription they have: Stripe prorates.
        const tier: Tier = body.tier === "close" ? "close" : "pro";
        if (!rec?.subscriptionId || planOf(rec, nowMs) !== "pro") throw new ActionError("There's no paid plan to change. Choose a plan first.");
        if ((rec.tier ?? "pro") === tier) throw new ActionError(`You're on ${TIER_NAME[tier]} already.`);
        if (renewalHold(rec, nowMs)) throw new ActionError(MOVE_WAITS);
        if (moveWaitsUntil(rec, nowMs)) throw new ActionError(`You can change your plan when your year renews on ${dayWords(moveWaitsUntil(rec, nowMs)!)}.`);
        if (tier === "close" && closeHiddenFor(me.email)) throw new ActionError(CLOSE_HIDDEN);
        if (tier === "close" && !stripe.closeReady()) throw new ActionError(CLOSE_NOT_LIVE);
        const interval = rec.interval ?? "month";
        const subscriptionId = rec.subscriptionId;
        // One move at a time for a member. The same move asked for twice at once (two tabs, a double
        // tap) is one update at Stripe and one answer for both; the other way round waits its turn.
        const busy = tierMoves.get(me.id);
        if (busy) {
          if (busy.tier === tier) return await busy.run;
          throw new ActionError("Merlin is still changing your plan. Try again in a moment.");
        }
        const run = (async () => {
          // Read again inside the turn: a move that finished a moment ago is not made twice.
          const fresh = (await loadState()).billing?.members[me.id];
          const message =
            tier === "close"
              ? `You're on Ultra now: $${tierPrice("close", interval)} a ${interval}, with the difference for this ${interval} charged today.`
              : `You're on Pro now: $${tierPrice("pro", interval)} a ${interval}. What you paid over goes toward your next invoice.`;
          if (fresh && fresh.subscriptionId === subscriptionId && (fresh.tier ?? "pro") === tier && tier !== (rec.tier ?? "pro")) return { message };
          await stripe.changeTier(subscriptionId, tier, interval);
          await T.mutate((d) => {
            const r = d.billing?.members[me.id];
            if (!r) return;
            r.tier = tier;
            // A move either way settles the grandfathered Close: it is the tier from now on.
            delete r.closeUntil;
          });
          return { message };
        })();
        tierMoves.set(me.id, { tier, run });
        try {
          return await run;
        } finally {
          if (tierMoves.get(me.id)?.run === run) tierMoves.delete(me.id);
        }
      }
      case "tierPreview": {
        // What moving between Pro and Close charges today, before the member says yes (the confirm step).
        const tier: Tier = body.tier === "close" ? "close" : "pro";
        if (!rec?.subscriptionId || planOf(rec, nowMs) !== "pro") throw new ActionError("There's no paid plan to change. Choose a plan first.");
        if ((rec.tier ?? "pro") === tier) throw new ActionError(`You're on ${TIER_NAME[tier]} already.`);
        if (renewalHold(rec, nowMs)) throw new ActionError(MOVE_WAITS);
        if (moveWaitsUntil(rec, nowMs)) throw new ActionError(`You can change your plan when your year renews on ${dayWords(moveWaitsUntil(rec, nowMs)!)}.`);
        if (tier === "close" && closeHiddenFor(me.email)) throw new ActionError(CLOSE_HIDDEN);
        const interval = rec.interval ?? "month";
        const cents = rec.customerId ? await stripe.previewTierCharge(rec.customerId, rec.subscriptionId, tier, interval) : null;
        // Moving down to Pro while the Close trial still runs: its Close features carry on to the trial's end (closeTrialLeft).
        const trialClose = tier === "pro" ? closeTrialLeft({ ...rec, tier: "pro" }, nowMs) : null;
        return { message: tierChangeWords(tier, interval, cents, rec.proUntil ?? null, trialClose), ...(cents !== null ? { todayCents: Math.max(0, cents) } : {}) };
      }
      case "topup":
        if (!stripe.topupReady()) throw new ActionError("Top-ups aren't open yet.");
        return { url: await stripe.checkoutTopup(who, base) };
      case "aipack":
        // Proposals coming soon for this member: no pack to buy.
        if (soonFor("proposals", me.email)) throw new ActionError(AI_PACK_SOON);
        // Only on Close or the trial (canClose): anyone else is shown the Close upgrade.
        if (!canClose(rec, nowMs)) throw new ActionError(AI_PACK_CLOSE);
        if (!stripe.aiPackReady()) throw new ActionError("The proposal pack isn't open yet.");
        return { url: await stripe.checkoutAiPack(who, base) };
      case "names":
        return await buyNames(me.id, who, base, nowMs, body.from === "billing");
      case "namesCancel": {
        const x = rec?.lookPlus;
        if (!x?.subscriptionId) throw new ActionError(NAMES_NONE);
        // A payment that failed: it ends now, or Stripe would try the card again.
        if (x.payFailedAt) {
          await endNamesNow(me.id, x.subscriptionId);
          return { message: `Cancelled. Nothing more is charged for ${LOOK_PLUS.name}.` };
        }
        await stripe.setCancel(x.subscriptionId, true);
        await namesEnding(me.id, x.subscriptionId, nowMs);
        return { message: `Cancelled. Nothing more is charged for ${LOOK_PLUS.name}.` };
      }
      case "namesKeep": {
        const x = rec?.lookPlus;
        if (!x?.subscriptionId || !x.cancelAt) throw new ActionError(NAMES_NONE);
        if (!lookPlusKeeps(rec, nowMs)) throw new ActionError(NAMES_PRO_ENDS);
        await stripe.setCancel(x.subscriptionId, false);
        await T.mutate((d) => {
          const y = d.billing?.members[me.id]?.lookPlus;
          if (y?.subscriptionId === x.subscriptionId) delete y!.cancelAt;
        });
        return { message: `${LOOK_PLUS.name} carries on. The next payment is on ${dayWords(x.until!)}.` };
      }
      case "portal":
        if (!rec?.customerId) throw new ActionError("There's nothing to manage yet: no card is on file.");
        return { url: await stripe.portal(rec.customerId, base) };
      case "cancel":
      case "keep": {
        if (!rec?.subscriptionId) throw new ActionError("There's no paid plan to change.");
        await stripe.setCancel(rec.subscriptionId, op === "cancel");
        // Bought during the trial and not charged yet: cancelling ends it with the trial, and nothing is charged.
        const waiting = proStartsLater(rec, nowMs) ? rec.proStartsAt! : null;
        // A renewal is on its way, or failed and tried again (lib/plan.ts): Stripe still charges it, so Pro ends with the month it pays for.
        const renewing = op === "cancel" ? renewingUntil(rec, nowMs) : null;
        await T.mutate((d) => {
          const r = d.billing?.members[me.id];
          if (!r) return;
          if (waiting) {
            if (op === "cancel") r.cancelAt = r.proUntil = waiting;
            else {
              delete r.cancelAt;
              r.proUntil = new Date(Date.parse(waiting) + FIRST_CHARGE_GRACE_MS).toISOString();
            }
          } else if (op === "cancel") r.cancelAt = renewing ?? r.proUntil ?? new Date(nowMs).toISOString();
          else delete r.cancelAt;
          // Kept after all: a reason given when they cancelled (lib/leaving.ts) no longer says they left.
          const prof = d.profiles[me.id];
          if (op === "keep" && prof?.leaving?.kind === "cancel") delete prof.leaving;
        });
        // The plan they pay for, by name (Pro or Close), in every line.
        const name = paidName(rec.tier);
        if (waiting)
          return {
            message: op === "cancel" ? `Cancelled. Nothing is charged. You keep ${name} until ${dayWords(waiting)}, then you're on Free.` : `${name} carries on. The first charge comes on ${dayWords(waiting)}.`,
          };
        if (renewing && pastDueHold(rec, nowMs)) return { message: `Cancelled. Your card is still tried for this ${rec.interval === "year" ? "year" : "month"}. You keep ${name} until ${dayWords(renewing)} at the latest, then you're on Free.` };
        if (renewing) return { message: `Cancelled. This ${rec.interval === "year" ? "year" : "month"}'s payment is already on its way. You keep ${name} until ${dayWords(renewing)}, then you're on Free.` };
        const until = rec.proUntil ? dayWords(rec.proUntil) : "the end of this period";
        const more = op === "cancel" ? await namesEndToo(me.id, nowMs) : "";
        return { message: op === "cancel" ? `Cancelled. You keep ${name} until ${until}, then you're on Free. Nothing more is charged${more ? ` for ${name}.${more}` : "."}` : `${name} carries on.` };
      }
      case "pause": {
        const d0 = pauseDates(rec, nowMs);
        if ("why" in d0) throw new ActionError(d0.why);
        if (d0.renews) {
          const before = rec!.pausedMs ?? 0;
          const names = lookPlusMoves(rec, nowMs);
          // Visitors+ is being charged in these minutes: its month would be paid for and not used.
          if (names && !rec!.lookPlus!.cancelAt && Date.parse(names) - nowMs < 600_000) throw new ActionError(PAUSE_WAITS);
          const long = Date.parse(d0.until) - Date.parse(d0.from);
          const namesTo = names ? new Date(Date.parse(names) + long).toISOString() : null;
          await noteMove(me.id, d0.renews);
          await stripe.setRenewal(rec!.subscriptionId!, d0.renews);
          await T.mutate((d) => {
            const r = d.billing?.members[me.id];
            if (r) Object.assign(r, { pausedFrom: d0.from, pausedUntil: d0.until, proUntil: d0.renews, renewsAt: d0.renews, pausedMs: before + long });
            if (r?.lookPlus && namesTo) r.lookPlus.moveTo = namesTo;
          });
          await syncLookPlus(me.id, nowMs);
          return { message: `Paused. You're on Free until ${dayWords(d0.until)}, then ${paidName(rec!.tier)} comes back by itself. Your plan now renews on ${dayWords(d0.renews)}.${namesTo && !rec!.lookPlus!.cancelAt ? ` ${LOOK_PLUS.name} pauses too, and renews on ${dayWords(namesTo)}.` : ""}` };
        }
        await stripe.setPause(rec!.subscriptionId!, d0.until);
        await T.mutate((d) => {
          const r = d.billing?.members[me.id];
          if (!r) return;
          r.pausedFrom = d0.from;
          r.pausedUntil = d0.until;
        });
        return { message: `Paused for ${PAUSE_MONTHS === 1 ? "a month" : `${PAUSE_MONTHS} months`}. You keep ${paidName(rec!.tier)} until ${dayWords(d0.from)}, then Free with no charge, and ${paidName(rec!.tier)} comes back on ${dayWords(d0.until)}.${await namesEndToo(me.id, nowMs)}` };
      }
      case "resume": {
        if (!rec?.subscriptionId || !rec.pausedUntil) throw new ActionError(`${paidName(rec?.tier)} isn't paused.`);
        if (rec.interval === "year" && (rec.renewsAt || Date.parse(rec.proUntil ?? "") <= nowMs)) {
          if (Date.parse(rec.pausedUntil) <= nowMs) throw new ActionError(`${paidName(rec.tier)} isn't paused.`);
          const e = endYearPause(rec, nowMs);
          const back = oldYearPause(rec) ? 0 : Date.parse(rec.proUntil!) - Date.parse(e.renews);
          const mine = !oldYearPause(rec);
          const spent = Math.max(0, (rec.pausedMs ?? 0) - back);
          await noteMove(me.id, e.renews);
          await stripe.setRenewal(rec.subscriptionId, e.now ? "now" : e.renews, !rec.renewsAt);
          await T.mutate((d) => {
            const r = d.billing?.members[me.id];
            if (!r) return;
            delete r.pausedUntil;
            delete r.pausedFrom;
            r.renewsAt = e.renews;
            if (mine) {
              r.proUntil = e.renews;
              r.pausedMs = spent;
              if (r.cancelAt) r.cancelAt = e.renews;
              const names = r.lookPlus?.moveTo || r.lookPlus?.movedEnds ? lookPlusMoves(r, nowMs) : null;
              if (names) r.lookPlus!.moveTo = new Date(Date.parse(names) - back).toISOString();
            }
          });
          await syncLookPlus(me.id, nowMs);
          return { message: e.now ? `${paidName(rec.tier)} is back. Your new year starts today, and its payment is on its way.` : `${paidName(rec.tier)} is back. Your plan renews on ${dayWords(e.renews)}.` };
        }
        await stripe.setPause(rec.subscriptionId, null);
        await T.mutate((d) => {
          const r = d.billing?.members[me.id];
          if (!r) return;
          pauseOver(r);
        });
        return { message: `${paidName(rec.tier)} is back on, and the next charge comes on its usual day.` };
      }
      default:
        throw new ActionError("That didn't go through. Refresh the page and try again.");
    }
  } catch (e) {
    if (e instanceof stripe.StripeError) throw new ActionError(e.message);
    throw e;
  }
}

/* ---------- the webhook ---------- */

export type WebhookAnswer = { status: 200 | 400 | 503; body: { received: boolean; error?: string; why?: string } };

/**
 * One Stripe webhook delivery: the signature first (STRIPE_WEBHOOK_SECRET, 5 minutes' tolerance),
 * then the event, once. A bad or old signature is 400 and changes nothing. Credits go on the
 * ledger by ref, so a repeat never pays twice; a renewal sends the value receipt.
 */
export async function handleWebhook(raw: string, signature: string | null, origin?: string, nowMs = Date.now()): Promise<WebhookAnswer> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  if (!billingLive() || !secret) return { status: 400, body: { received: false, error: "Billing is off." } };
  const check = stripe.verifySignature(raw, signature, secret, Math.floor(nowMs / 1000));
  if (check !== "ok") return { status: 400, body: { received: false, error: `Signature ${check}.` } };
  let ev: StripeEvent;
  try {
    ev = parseOwn(raw) as StripeEvent;
  } catch {
    return { status: 400, body: { received: false, error: "Not JSON." } };
  }
  const base = baseOf(origin);
  // RN_DB_CLAIMS=money (lib/db/claims.ts): this event and the credit lines it gives, claimed in Postgres first. Being handled
  // elsewhere, or Postgres silent: Stripe is told so, and sends it again.
  const money = await claimEvent(ev, nowMs);
  if (money && !money.go) return money.why === "duplicate" ? { status: 200, body: { received: true, why: "duplicate" } } : { status: 503, body: { received: false, error: "Not now. Send it again." } };
  const change = T.mutate((s, seed) => {
    s.billing ??= emptyBilling();
    const idx = T.memberIndex(seed, s);
    const o = applyEvent(s.billing, ev, { nowMs, memberOf: memberOf(s, idx.all), tierOf: stripe.tierOfPrice });
    const at = new Date(nowMs).toISOString();
    // Only what was claimed is given, by a process that still holds the claim: else nothing of this event, and Stripe sends it again.
    if (money && (!money.held() || o.grants.some((gr) => !money.mine(gr.reason, gr.ref) && !money.given(gr.reason, gr.ref)))) throw new NotClaimed();
    for (const gr of o.grants) if (!money?.given(gr.reason, gr.ref) && !peek(s.ledger).some((l) => l.reason === gr.reason && l.ref === gr.ref)) s.ledger.push({ ...gr, at });
    // A proposal pack paid for: the hook records it and grants the member its 10 proposals (lib/proposals/aiUsage.ts), once per payment ref.
    if (o.aiPack) onAiPackPaid(s.billing, o.aiPack.memberId, o.aiPack.ref, nowMs, s);
    let mail: { to: string; first: string; link: string; interval: "month" | "year"; tier: Tier; from: string; till: string } | null = null;
    if (o.receipt && emailEnabled() && base) {
      const m = idx.byId.get(o.receipt.memberId);
      if (m?.email) mail = { to: m.email, first: T.firstName(m.name), link: planLink(s, m.id, base, nowMs).replace("&plans=1", ""), interval: s.billing.members[m.id]?.interval ?? "month", tier: s.billing.members[m.id]?.tier ?? "pro", from: o.receipt.from, till: o.receipt.to };
    }
    // A payment failed (first time for this invoice): one email, "update your card", with a link to Plan and billing.
    let failMail: { to: string; first: string; link: string; tier: Tier } | null = null;
    if (o.payFailed && emailEnabled() && base) {
      const m = idx.byId.get(o.payFailed.memberId);
      const rec = s.billing.members[o.payFailed.memberId];
      const notices = rec ? (rec.notices ??= {}) : null;
      // Once a failure (PlanRecord.payFailedAt): a repeat of the event never sends it twice.
      if (m?.email && notices && rec?.payFailedAt && notices.payFailed !== rec.payFailedAt) {
        notices.payFailed = rec.payFailedAt;
        failMail = { to: m.email, first: T.firstName(m.name), link: planLink(s, m.id, base, nowMs).replace("&plans=1", ""), tier: rec?.tier ?? "pro" };
      }
    }
    return { o, mail, failMail };
  }, { durable: true });
  const out = await change.catch(async (e) => {
    await money?.undo();
    if (e instanceof NotClaimed) return null;
    throw e;
  });
  if (!out) return { status: 503, body: { received: false, error: "Not now. Send it again." } };
  await money?.done();
  if (out.o.second) console.error("A second subscription for 500 names a month is alive at Stripe for a member who has one. End it there and refund it.");
  if (out.o.memberId) await syncLookPlus(out.o.memberId, nowMs);
  if (out.failMail) {
    const f = out.failMail;
    const e = paymentFailedEmail({ first: f.first, link: f.link, tier: f.tier });
    void sendEmail(f.to, e.subject, e.text, e.html).catch((err) => console.error("payment failed email failed", err));
  }
  if (out.mail) {
    const m = out.mail;
    void countsFor(out.o.receipt!.memberId, m.from, m.till)
      .then((counts) => {
        const e = renewalEmail({ first: m.first, counts, interval: m.interval, link: m.link, tier: m.tier });
        return sendEmail(m.to, e.subject, e.text, e.html);
      })
      .catch((e) => console.error("renewal receipt failed", e));
  }
  return { status: 200, body: { received: true, ...(out.o.handled ? {} : { why: out.o.why }) } };
}

class NotClaimed extends Error {}

/** What the state holds of Stripe's events and of credit lines with a ref (lib/db/claims.ts asks it when Postgres says done). */
export async function moneyInState(): Promise<{ events: ReadonlySet<string>; refs: ReadonlySet<string> }> {
  const s = await loadState();
  return { events: new Set(s.billing?.events ?? []), refs: new Set(s.ledger.filter((l) => l.reason === "plan" || l.reason === "topup").map((l) => `${l.reason}:${l.ref}`)) };
}
/** Claim an event and the credits it will give: worked out on a copy, by the same rules that then run in the write. Null with the claims off. */
async function claimEvent(ev: StripeEvent, nowMs: number): Promise<Money | null> {
  if (!claimsOn("money") || !ev?.id) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const o = applyEvent(structuredClone(s.billing ?? emptyBilling()), ev, { nowMs, memberOf: memberOf(s, T.memberIndex(seed, s).all), tierOf: stripe.tierOfPrice });
  return beginMoney(ev.id, o.grants, moneyInState);
}
/**
 * A yearly plan's monthly credits (lib/table.ts grantPlanCredits), with the claims on: the lines due now, claimed. `give`
 * says which the write may push. With them off every due line is its own to give, as before.
 */
export async function claimPlanCredits(memberIds: string[] | "all", nowMs = Date.now()): Promise<{ give: (ref: string) => boolean; done: () => Promise<void>; undo: () => Promise<void> }> {
  if (!claimsOn("money")) return { give: () => true, done: async () => {}, undo: async () => {} };
  const s = await loadState();
  const due: CreditKey[] = [];
  const have = new Set(s.ledger.filter((l) => l.reason === "plan").map((l) => l.ref));
  for (const [id, rec] of Object.entries(s.billing?.members ?? {})) {
    if (memberIds !== "all" && !memberIds.includes(id)) continue;
    const ref = dueGrantRef(rec, nowMs);
    if (ref && !have.has(ref)) due.push({ reason: "plan", ref });
  }
  if (!due.length) return { give: () => false, done: async () => {}, undo: async () => {} };
  const m = await beginMoney(null, due, moneyInState);
  return { give: (ref) => m.mine("plan", ref) && m.held(), done: m.done, undo: m.undo };
}

/* ---------- the sweep: trial notices, monthly credits ---------- */

let sweeping = false;

/**
 * Send the trial notices that are due (3 days before: the value receipt so far; the last day; and the value receipt when it
 * ended), and the month's Pro credits on yearly plans. Each notice once per member (PlanRecord.notices).
 * Runs at most once an hour from page loads (billingVisit). Returns how many emails went out.
 */
export async function sweep(nowIso?: string, origin?: string): Promise<{ sent: number; granted: number }> {
  return (await alone("billing-sweep", () => sweepHere(nowIso, origin))) ?? { sent: 0, granted: 0 };
}
async function sweepHere(nowIso?: string, origin?: string): Promise<{ sent: number; granted: number }> {
  if (!billingLive() || sweeping) return { sent: 0, granted: 0 };
  sweeping = true;
  try {
    const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
    await stopClosed(null, nowMs);
    await repairYearPauses(nowMs);
    const base = baseOf(origin);
    const mailOn = emailEnabled() && !!base;
    type Due = { memberId: string; kind: "trial3" | "trialLast" | "trialEnd" | "close3" | "closeLast"; to: string; first: string; link: string; notLooking: boolean; rateLine: string | null; from: string; till: string; days: number; keep: "pro" | "close"; soon: boolean; contractsSoon: boolean; founding: boolean };
    const credits = await claimPlanCredits("all", nowMs);
    const { due, granted } = await T.mutate((s, seed) => {
      const idx = T.memberIndex(seed, s);
      const list: Due[] = [];
      let n = 0;
      for (const [id, rec] of Object.entries(s.billing?.members ?? {})) {
        const m = idx.byId.get(id);
        if (!m) continue;
        // Yearly Pro: the month's credits, once.
        n += T.grantPlanCredits(s, id, nowMs, credits.give);
        if (!mailOn || !m.email || !rec.trialEndsAt) continue;
        const notices = (rec.notices ??= {});
        const end = Date.parse(rec.trialEndsAt);
        const left = end - nowMs;
        const plan = planOf(rec, nowMs);
        const notLooking = s.profiles[id]?.looking === false;
        let kind: Due["kind"] | null = null;
        if (plan === "trial" && left <= DAY && !notices.trialLast) kind = "trialLast";
        // Not looking: one soft note on the last day, never a countdown.
        else if (plan === "trial" && left <= ENDING_DAYS * DAY && left > DAY && !notices.trial3 && !notLooking) kind = "trial3";
        else if (plan === "free" && left <= 0 && -left < 7 * DAY && !notices.trialEnd && !rec.paidSince) kind = "trialEnd";
        else if (plan === "pro") {
          // Pro bought during the Close trial, Close used in it: what stops at the trial's end, 3 days before and on the day.
          const days = closeEndingDays(rec, nowMs, usedClose(T.closeUseOf(s, id, rec.trialStartedAt ?? rec.trialEndsAt)));
          if (days !== null && days <= 1 && !notices.closeLast) kind = "closeLast";
          else if (days !== null && days > 1 && !notices.close3) kind = "close3";
        }
        if (!kind) continue;
        notices[kind] = new Date(nowMs).toISOString();
        // Their last-day note also stands for the 3-day one: no second countdown after it.
        if (kind === "trialLast") notices.trial3 ??= notices.trialLast;
        if (kind === "closeLast") notices.close3 ??= notices.closeLast;
        list.push({
          memberId: id,
          kind,
          to: m.email,
          first: T.firstName(m.name),
          link: planLink(s, id, base, nowMs),
          notLooking,
          rateLine: rateLineOf(s, id),
          from: rec.trialStartedAt ?? rec.trialEndsAt,
          till: rec.trialEndsAt,
          days: Math.max(1, Math.ceil(left / DAY)),
          // The plan the emails name: Pro, or Close for an active Close user (lib/billing/rules.ts keepTier).
          keep: T.keepOf(s, id),
          // Proposals "Coming soon" for them: Close is their own contracts.
          soon: soonFor("proposals", m.email),
          contractsSoon: soonFor("contracts", m.email),
          // A founding account: Pro monthly is said at its founding price (lib/billing/founding.ts).
          founding: isFounding(rec),
        });
      }
      return { due: list, granted: n };
    }).catch(async (e) => {
      await credits.undo();
      throw e;
    });
    await credits.done();
    await syncLookPlus(null, nowMs);
    let sent = 0;
    for (const d of due) {
      try {
        // 3 days before the end (day 11 of 14): the value receipt, with Keep Pro, in place of a countdown. The last day keeps its short note.
        const e =
          d.kind === "close3" || d.kind === "closeLast"
            ? closeEndingEmail({ first: d.first, days: d.kind === "closeLast" ? 1 : d.days, endsOn: dayWords(d.till), link: d.link.replace("&plans=1", "&plans=1&from=proposals") })
            : d.kind === "trialEnd"
            ? trialEndedEmail({ first: d.first, counts: await countsFor(d.memberId, d.from, d.till), notLooking: d.notLooking, rateLine: d.rateLine, link: d.link, soon: d.soon, contractsSoon: d.contractsSoon, founding: d.founding })
            : d.kind === "trial3"
              ? trialReceiptEmail({ first: d.first, days: d.days, counts: await countsFor(d.memberId, d.from, new Date(nowMs).toISOString()), rateLine: d.rateLine, link: d.link, keep: d.keep, soon: d.soon, contractsSoon: d.contractsSoon, founding: d.founding })
              : trialEndingEmail({ first: d.first, days: 1, notLooking: d.notLooking, rateLine: d.rateLine, link: d.link, keep: d.keep, soon: d.soon, contractsSoon: d.contractsSoon, founding: d.founding });
        if (await sendEmail(d.to, e.subject, e.text, e.html)) sent++;
      } catch (e) {
        console.error("billing notice failed for one member", e);
      }
    }
    return { sent, granted };
  } finally {
    sweeping = false;
  }
}

/** Where an upgrade link goes, from the server's public address. */
export const upgradeLink = (from: string, origin?: string) => upgradeUrl(baseOf(origin), from);
