/**
 * Visitors+ (owner, Dec 31, 2026): 500 companies named a month in Visitors, a monthly subscription of its own beside Pro, $35, for a member who
 * pays for Pro, by the month or by the year. Pro's own names are part of the 500.
 *
 * It is never the member's plan. What Stripe says about it is kept in PlanRecord.lookPlus and nowhere else, and applyEvent
 * (rules.ts) hands its events here before it looks at the plan. So nothing about it starts, extends, changes, cancels or
 * shows as Pro, and no event about Pro changes it. Pro ending stops it (lookPlusStop), done at Stripe by server.ts syncLookPlus.
 *
 * RN_LOOK_PLUS says who may buy it: "1" everyone, "owner" the owner and the test members the owner made. Anything else is off:
 * nobody can buy it. One that is paid for goes on whatever the switch says.
 */
import { liveSubStatus, pausedAt, planOf, RENEW_HOLD_MS, type LookPlusRecord, type PlanRecord } from "../plan";
import { addMonths, invoicePeriod, invoiceRef, invoiceSub, keepId, num, obj, pauseMoved, PERIOD_REASONS, pay, str, subPeriodEnd, unix, type BillingState, type EventCtx, type EventOutcome, type StripeEvent } from "./rules";

/** Names in a calendar month, Pro's own among them, and dollars a month. */
export const LOOK_PLUS = { names: 500, price: 35, name: "Visitors+" } as const;
/** metadata[kind] on its Checkout, its subscription and so on its invoices. */
export const LOOK_PLUS_KIND = "lookplus";

export const lookPlusEnv = (): "1" | "owner" | null => (process.env.RN_LOOK_PLUS === "1" ? "1" : process.env.RN_LOOK_PLUS === "owner" ? "owner" : null);
export const lookPlusOffered = (who: { owner: boolean; ownersTest: boolean }): boolean => ((v) => v === "1" || (v === "owner" && (who.owner || who.ownersTest)))(lookPlusEnv());

/** A renewal's invoice waits about an hour at Stripe before it is charged. The names go on as long as the plan itself does (lib/plan.ts renewalHold), and stop at once when the payment fails. */
export const RENEW_GRACE_MS = RENEW_HOLD_MS;
const ms = (iso: string | undefined | null) => (iso ? Date.parse(iso) : NaN);

/* ---------- what a member has ---------- */

/** Paid for now, whatever their plan is. */
export function lookPlusPaid(rec: PlanRecord | undefined, nowMs: number): boolean {
  const x = rec?.lookPlus;
  if (!x?.until) return false;
  if (nowMs < ms(x.until)) return true;
  return !!x.subscriptionId && (x.status === "active" || (x.status === "trialing" && !!x.movedEnds)) && !x.cancelAt && !x.payFailedAt && nowMs < ms(x.until) + RENEW_GRACE_MS;
}
/** The member has 500 names this month: paid for, on a paid plan. */
export const lookPlusOn = (rec: PlanRecord | undefined, nowMs: number): boolean => planOf(rec, nowMs) === "pro" && lookPlusPaid(rec, nowMs);

/** Alive at Stripe, as far as Merlin was told. */
const alive = (x: LookPlusRecord | undefined): boolean => !!x?.subscriptionId && liveSubStatus(x.status);

/** The day Pro is set to end or pause, or null while it goes on. */
const proEnds = (rec: PlanRecord | undefined): string | null => rec?.cancelAt ?? (pauseMoved(rec) ? null : rec?.pausedFrom) ?? (rec?.subscriptionId ? null : rec?.proUntil ?? null);
/** Pro is paid for and goes on: nothing set to end or pause it, no payment that failed, and it has started. */
const proGoesOn = (rec: PlanRecord | undefined, nowMs: number): boolean =>
  planOf(rec, nowMs) === "pro" && !!rec?.subscriptionId && !!rec.customerId && !rec.comp && !rec.cancelAt && !(ms(rec.pausedUntil) > nowMs) && !rec.payFailedAt && !(rec.proStartsAt && ms(rec.proStartsAt) > nowMs && !rec.invoiceId);

/** May buy it now: Pro is paid for and goes on, and there isn't one already. The trial buys Pro first. */
export const lookPlusSells = (rec: PlanRecord | undefined, nowMs: number): boolean => proGoesOn(rec, nowMs) && !alive(rec?.lookPlus);
/** One that is set to end can go on: not while Pro is set to end, or its payment failed. */
export const lookPlusKeeps = (rec: PlanRecord | undefined, nowMs: number): boolean => alive(rec?.lookPlus) && !!rec?.lookPlus?.cancelAt && proGoesOn(rec, nowMs);

/** The day its paid month ends (or is about to be moved to), for a yearly plan's pause to move. Null when there is nothing to move: none, over, or its payment failed. */
export const lookPlusMoves = (rec: PlanRecord | undefined, nowMs: number): string | null => {
  const x = rec?.lookPlus;
  if (!alive(x) || x!.payFailedAt || !x!.until) return null;
  const at = x!.moveTo ?? x!.until;
  return ms(at) > nowMs || (!x!.cancelAt && ms(at) + RENEW_GRACE_MS > nowMs) ? at : null;
};

/** What Plan and billing says of it. */
export interface LookPlusView {
  price: number;
  names: number;
  /** "on": `at` is the next payment. "ending": it runs to `at`. "failed": the last payment didn't go through. Null: they have none. */
  state: "on" | "ending" | "failed" | null;
  at: string | null;
  /** They may buy it now. */
  sells: boolean;
  /** One that is ending can be kept. */
  keeps: boolean;
}
export function lookPlusView(rec: PlanRecord | undefined, nowMs: number, offered: boolean): LookPlusView | null {
  const x = rec?.lookPlus;
  const state = alive(x) && x!.payFailedAt ? "failed" : !lookPlusOn(rec, nowMs) ? null : x!.cancelAt || !alive(x) ? "ending" : "on";
  const sells = offered && lookPlusSells(rec, nowMs) && !state;
  if (!state && !sells) return null;
  // Pro ending first ends the names with it.
  const pro = proEnds(rec);
  return { price: LOOK_PLUS.price, names: LOOK_PLUS.names, state, at: state === "failed" || !state ? null : pro && ms(pro) < ms(x!.until) ? pro : x!.until!, sells, keeps: lookPlusKeeps(rec, nowMs) };
}

/* ---------- when Pro ends ---------- */

/**
 * What must happen to it at Stripe because of Pro, or null. "end": no payment after the month already paid for. "now": it ends at
 * once, because its last payment failed and Stripe would try again, or the next one is on its way already.
 *
 * Nobody pays for a month of names they can't use: it also stops at the last month that fits before the day Pro ends or pauses.
 * A yearly plan's pause that moved its renewal moves this one as far (moveTo), so it is no end.
 * A renewal of Pro on its way (its paid month over, its subscription in good standing) is not an end.
 */
export function lookPlusStop(rec: PlanRecord | undefined, nowMs: number, closed = false): "end" | "now" | null {
  const x = rec?.lookPlus;
  if (!alive(x)) return null;
  const failed = !!x!.payFailedAt || x!.status === "past_due" || x!.status === "unpaid";
  const renewing = !!rec?.subscriptionId && (!rec.subStatus || rec.subStatus === "active" || rec.subStatus === "trialing");
  const over = closed || (pausedAt(rec, nowMs) && (failed || !pauseMoved(rec))) || (planOf(rec, nowMs) !== "pro" && !renewing);
  // Its month is over too: the next one's payment is on its way, and only an end at once stops that.
  const coming = ms(x!.until) <= nowMs;
  if (over) return failed ? "now" : x!.cancelAt ? null : coming ? "now" : "end";
  if (x!.cancelAt) return null;
  const ends = ms(proEnds(rec));
  if (!Number.isFinite(ends)) return null;
  if (failed) return "now";
  return ms(addMonths(x!.until ?? new Date(nowMs).toISOString(), 1)) > ends ? "end" : null;
}

/* ---------- Stripe's events about it ---------- */

const kindOf = (m: unknown) => obj(m).kind === LOOK_PLUS_KIND;
const lines = (inv: Record<string, unknown>) => ((obj(inv.lines).data as unknown[] | undefined) ?? []).map(obj);
/** The subscription an invoice is for, wherever this API version puts it. */
const subOf = (inv: Record<string, unknown>) => invoiceSub(inv) ?? lines(inv).map((l) => str(l.subscription) ?? str(obj(obj(l.parent).subscription_item_details).subscription)).find((x) => !!x) ?? null;

/** The member a subscription of this kind is kept for, live or ended. */
const holder = (b: BillingState, sub: string | null): string | null =>
  (sub && Object.entries(b.members).find(([, r]) => r.lookPlus?.subscriptionId === sub || r.lookPlus?.endedSubs?.includes(sub))?.[0]) || null;

/** The event is about this subscription, by the mark its Checkout put on it or by its id. */
export function isLookPlusEvent(b: BillingState, ev: StripeEvent): boolean {
  const o = obj(ev.data?.object);
  if (ev.type === "checkout.session.completed") return kindOf(o.metadata);
  if (ev.type.startsWith("invoice."))
    return [o.metadata, obj(o.subscription_details).metadata, obj(obj(o.parent).subscription_details).metadata, ...lines(o).map((l) => l.metadata)].some(kindOf) || !!holder(b, subOf(o));
  if (ev.type.startsWith("customer.subscription.")) return kindOf(o.metadata) || !!holder(b, str(o.id));
  return false;
}

/** One of a member's is over: the one they have, or an old one, which changes nothing for the one they have. */
export function lookPlusOver(b: BillingState, id: string, sub: string, nowMs: number) {
  const x = ((b.members[id] ??= {}).lookPlus ??= {});
  x.endedSubs = keepId(x.endedSubs, sub);
  if (x.subscriptionId && x.subscriptionId !== sub) return;
  delete x.subscriptionId, delete x.payFailedAt, delete x.payFailedInvoice, delete x.failedEventAt;
  x.status = "canceled";
  x.cancelAt ??= x.until ?? new Date(nowMs).toISOString();
}

const later = (a: string | undefined, b: string | null) => (b && !(ms(a) >= ms(b)) ? b : a);

/** One event about it. The plan's own fields are never read for a change here, and never written. */
export function applyLookPlus(b: BillingState, ev: StripeEvent, ctx: EventCtx): EventOutcome {
  const none = (why: EventOutcome["why"]): EventOutcome => ({ handled: false, why, grants: [] });
  const o = obj(ev.data?.object);
  const checkout = ev.type === "checkout.session.completed";
  const invoice = ev.type.startsWith("invoice.");
  const sub = checkout ? str(o.subscription) : invoice ? subOf(o) : str(o.id);
  if (!sub) return none("ignored");
  const ref = checkout ? str(o.client_reference_id) ?? str(obj(o.metadata).ref) : invoice ? invoiceRef(o) ?? lines(o).map((l) => str(obj(l.metadata).ref)).find((x) => !!x) : str(obj(o.metadata).ref);
  const id = holder(b, sub) ?? ctx.memberOf({ ref, customer: str(o.customer) });
  if (!id) return none("unknown member");
  const rec = (b.members[id] ??= {});
  const x = (rec.lookPlus ??= {});
  const ok: EventOutcome = { handled: true, memberId: id, grants: [] };
  const now = new Date(ctx.nowMs).toISOString();
  const made = typeof ev.created === "number" ? ev.created : Math.floor(ctx.nowMs / 1000);
  const ended = !!x.endedSubs?.includes(sub);

  /** This subscription is the one they have from here on. False: they have another one that is alive, or this one is over. */
  const take = (): boolean => {
    if (ended) return false;
    if (x.subscriptionId === sub) return true;
    if (alive(x)) return false;
    // A new one: what is said of the one before it goes. What was paid for stays.
    for (const k of ["status", "cancelAt", "payFailedAt", "payFailedInvoice", "failedEventAt", "subEvent"] as const) delete x[k];
    x.subscriptionId = sub;
    if (x.session) delete x.session.open;
    return true;
  };
  const second = (): EventOutcome => (ended ? none("ignored") : { ...none("ignored"), memberId: id, second: true });

  switch (ev.type) {
    case "checkout.session.completed": {
      if (x.session?.id === str(o.id)) delete x.session!.open;
      // Paid later by the bank: invoice.paid says so then.
      if (o.payment_status !== "paid" && o.payment_status !== "no_payment_required") return none("unpaid");
      if (!take()) return second();
      x.status ??= "active";
      // On at once, a month from the day of the payment, until the invoice says exactly to when.
      x.until = later(x.until, addMonths(new Date(Math.min(ctx.nowMs, made * 1000)).toISOString(), 1));
      x.since ??= now;
      return ok;
    }
    case "invoice.paid": {
      const inv = str(o.id) ?? ev.id;
      const cents = num(o.amount_paid) ?? 0;
      const to = ms(invoicePeriod(o).end);
      // Stripe's $0 invoice for the time a pause moved the renewal by: no payment.
      if (!cents && x.movedEnds?.some((d) => Math.abs(ms(d) - to) < 60_000)) return ok;
      // Money in counts whatever has happened to the subscription since.
      if (cents > 0) pay(b, { memberId: id, at: now, cents, kind: "lookplus", ref: inv });
      x.paidInvoices = keepId(x.paidInvoices, inv);
      const mine = take();
      if (!mine && !ended) return { ...second(), handled: true };
      const reason = str(o.billing_reason);
      if (!reason || (PERIOD_REASONS as readonly string[]).includes(reason)) {
        x.until = later(x.until, invoicePeriod(o).end ?? addMonths(now, 1));
        x.since ??= now;
        delete x.movedEnds;
        if (cents > 0) x.cents = cents;
      }
      // A payment that failed after this one was made is still news.
      if (mine && (x.payFailedInvoice === inv || !(x.failedEventAt && x.failedEventAt > made))) {
        delete x.payFailedAt, delete x.payFailedInvoice, delete x.failedEventAt;
        if (x.status !== "canceled") x.status = "active";
      }
      x.paidEventAt = Math.max(x.paidEventAt ?? 0, made);
      return ok;
    }
    case "invoice.payment_failed": {
      const inv = str(o.id) ?? ev.id;
      // Old news: paid since, over since, or a first payment, which Stripe's own page asks for again.
      if (ended || x.paidInvoices?.includes(inv) || (x.paidEventAt && made < x.paidEventAt) || x.subscriptionId !== sub || !x.until) return none("ignored");
      x.payFailedAt ??= now;
      x.payFailedInvoice = inv;
      x.failedEventAt = Math.max(x.failedEventAt ?? 0, made);
      if (x.status !== "unpaid") x.status = "past_due";
      return ok;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const status = str(o.status) ?? "active";
      // Not started (its first payment is still open), or given up before it was: nothing to have yet.
      if (x.subscriptionId !== sub && !["active", "trialing", "past_due"].includes(status)) return none("ignored");
      if (x.subEvent?.id === sub && made < x.subEvent.at) return none("ignored");
      if (!take()) return second();
      x.subEvent = { id: sub, at: made };
      x.status = status;
      if (status === "active" && !(x.failedEventAt && x.failedEventAt > made)) delete x.payFailedAt, delete x.payFailedInvoice, delete x.failedEventAt;
      if ((status === "past_due" || status === "unpaid") && !x.payFailedAt) (x.payFailedAt = now), (x.failedEventAt = made);
      if (o.cancel_at_period_end === true || num(o.cancel_at)) x.cancelAt = unix(num(o.cancel_at)) ?? unix(subPeriodEnd(o)) ?? x.until ?? now;
      else delete x.cancelAt;
      return ok;
    }
    case "customer.subscription.deleted": {
      // Final at Stripe: remembered, so nothing that comes later brings it back. The names run to the end of the month paid for.
      lookPlusOver(b, id, sub, ctx.nowMs);
      return ok;
    }
    default:
      return none("ignored");
  }
}
