/**
 * The hour of a renewal (lib/plan.ts renewalHold): when a paid period ends, Stripe moves the subscription to its next period and makes the
 * invoice, and charges it about an hour later. A member who pays stays on Pro meanwhile, to RENEW_HOLD_MS and no longer. A payment
 * that failed, a cancel at the period's end, a pause and a subscription that ended are as they were.
 *
 *   npx tsx scripts/test-renew-hour.mts
 *
 * Everything is made up and nothing reaches Stripe: fetch is answered here. The events come in Stripe's order for a renewal:
 * customer.subscription.updated (the next period), invoice.created, and about an hour later invoice.paid.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

// The page's own words are read from its components: their styles are left out.
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 500)}`}`);
};
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const iso = (ms: number) => new Date(ms).toISOString();
const sec = (ms: number) => Math.floor(ms / 1000);
type Obj = Record<string, unknown>;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

for (const k of Object.keys(process.env)) if (/^(RN_|STRIPE_|RESEND_|DATABASE_URL)/.test(k)) delete process.env[k];
const dir = mkdtempSync(path.join(tmpdir(), "rn-renew-"));
const NOW = Date.now();
const nextMonth = (ms: number, n = 1) => Date.parse(R.addMonths(iso(ms), n));
const member = (id: string, name: string) => ({ id, name, email: `${id}@merlin-people-made-up.co`, title: "Fractional CFO", token: `tok-${id}-0001` });
Object.assign(process.env, {
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_made_up", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y", STRIPE_API_URL: "http://stripe.test",
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "https://merlin.example.com",
});
const calls: string[] = [];
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = String(u instanceof Request ? u.url : u);
  if (!url.startsWith("http://stripe.test/")) throw new Error("offline");
  calls.push(`${init?.method ?? "GET"} ${new URL(url).pathname} ${String(init?.body ?? "")}`);
  return Response.json({ id: "x", data: [] });
}) as typeof fetch;
const R = await import("../lib/billing/rules.ts");
const P = await import("../lib/plan.ts");

/* ---------- one member's life at Stripe ---------- */
type Kind = "month" | "year" | "founding" | "after a trial";
function world(kind: Kind) {
  const b = R.emptyBilling();
  let n = 0;
  const step = kind === "year" ? 12 : 1;
  const interval = kind === "year" ? "year" : "month";
  const cents = kind === "year" ? 59000 : kind === "founding" ? 2900 : 5900;
  const send = (type: string, object: Obj, at: number) => R.applyEvent(b, { id: `evt_${++n}`, type, created: sec(at), data: { object } }, { nowMs: at, memberOf: () => "m" });
  const sub = (at: number, end: number, more: Obj = {}) => send("customer.subscription.updated", { id: "sub", customer: "cus", status: "active", cancel_at_period_end: false, metadata: { ref: "r" }, items: { data: [{ current_period_end: sec(end), price: { recurring: { interval } } }] }, ...more }, at);
  const invoice = (type: string, id: string, start: number, end: number, at: number, paid: number, reason = "subscription_cycle") =>
    send(type, { id, customer: "cus", billing_reason: reason, amount_paid: paid, amount_due: cents, parent: { subscription_details: { subscription: "sub", metadata: { ref: "r" } } }, lines: { data: [{ period: { start: sec(start), end: sec(end) }, price: { recurring: { interval } } }] } }, at);
  const T0 = Date.parse("2026-11-10T12:00:00Z");
  let end = nextMonth(T0, step);
  if (kind === "founding") b.members.m = { founding: { at: iso(T0) } };
  if (kind === "after a trial") {
    // Bought on day 4 of the trial: $0 now, the first charge when it ends. The first real renewal is a month after that.
    const trialEnd = T0 + 10 * DAY;
    b.members.m = { trialStartedAt: iso(T0 - 4 * DAY), trialEndsAt: iso(trialEnd) };
    send("checkout.session.completed", { id: "cs", mode: "subscription", customer: "cus", subscription: "sub", payment_status: "no_payment_required", metadata: { interval, trial_end: String(sec(trialEnd)) } }, T0);
    end = trialEnd;
  } else {
    send("checkout.session.completed", { id: "cs", mode: "subscription", customer: "cus", subscription: "sub", payment_status: "paid", metadata: { interval } }, T0);
    sub(T0, end);
    invoice("invoice.paid", "in_0", T0, end, T0 + 1000, cents, "subscription_create");
  }
  return { b, end, next: nextMonth(end, step), after: nextMonth(end, 2 * step), cents, send, sub, invoice, rec: () => b.members.m, plan: (at: number) => P.planOf(b.members.m, at) };
}
const across = (w: ReturnType<typeof world>, from: number, to: number, step = 5 * MIN) => {
  const free: string[] = [];
  for (let at = from; at <= to; at += step) if (w.plan(at) !== "pro") free.push(iso(at));
  return free;
};

console.log("\nA renewal, in Stripe's own order");
for (const kind of ["month", "year", "founding", "after a trial"] as const) {
  for (const first of ["on time", "an hour late, after the payment", "never"] as const) {
    const w = world(kind);
    const E = w.end;
    if (first === "on time") w.sub(E + 2000, w.next);
    w.send("invoice.created", { id: "in_1", customer: "cus", status: "draft" }, E + 3000);
    const free = across(w, E - HOUR, E + 62 * MIN);
    check(`${kind}, the subscription's event ${first}: Pro at every minute until the payment`, !free.length, { freeFrom: free[0], freeTo: free.at(-1) });
    const paid = w.invoice("invoice.paid", "in_1", E, w.next, E + 63 * MIN, w.cents);
    if (first.startsWith("an hour")) w.sub(E + 2000, w.next);
    check(`${kind}, ${first}: paid, to the end of the new period, with that period's credits once`, w.rec().proUntil === iso(w.next) && paid.grants.length === 1 && w.plan(w.next - MIN) === "pro", w.rec());
  }
  // The first charge after a trial is held a day already; the renewal a month later is a renewal like any other.
  const w = world(kind);
  w.sub(w.end + 2000, w.next), w.invoice("invoice.paid", "in_1", w.end, w.next, w.end + 63 * MIN, w.cents);
  w.sub(w.next + 2000, w.after);
  const free = across(w, w.next - HOUR, w.next + 62 * MIN);
  check(`${kind}: the renewal after that one too`, !free.length, { freeFrom: free[0], freeTo: free.at(-1) });
  check(`${kind}: no credits for the hour itself, they come with the payment`, R.dueGrantRef(w.rec(), w.next + 30 * MIN) === null, R.dueGrantRef(w.rec(), w.next + 30 * MIN));
}

console.log("\nIts limit");
const HOLD = (P as { RENEW_HOLD_MS?: number }).RENEW_HOLD_MS ?? 0;
{
  const w = world("month");
  check("a limit of 4 days: Stripe waits up to 3 to charge when Merlin can't be reached", HOLD === 4 * DAY, HOLD);
  check("Stripe never says it was paid: Pro to the limit, then Free", w.plan(w.end + 4 * DAY - 1) === "pro" && w.plan(w.end + 4 * DAY) === "free");
  w.invoice("invoice.paid", "in_1", w.end, w.next, w.end + 5 * DAY, w.cents);
  check("paid after all: Pro again", w.plan(w.end + 5 * DAY) === "pro");
}
{
  const old = { subscriptionId: "sub", customerId: "cus", paidSince: iso(NOW - 60 * DAY), proUntil: iso(NOW - HOUR) };
  check("a record from before the status was kept renews like any other", P.planOf(old, NOW) === "pro");
}

console.log("\nWhat ends Pro still ends it");
{
  const w = world("month");
  w.sub(w.end - 5 * DAY, w.end, { cancel_at_period_end: true });
  check("cancelled: Pro to the last minute, Free from then, before Stripe says anything", w.plan(w.end - 1) === "pro" && w.plan(w.end) === "free");
  w.send("customer.subscription.deleted", { id: "sub", customer: "cus", metadata: { ref: "r" } }, w.end + 3000);
  check("and after", w.plan(w.end + MIN) === "free");
}
{
  const w = world("month");
  w.send("customer.subscription.deleted", { id: "sub", customer: "cus", metadata: { ref: "r" } }, w.end - 5 * DAY);
  check("ended at once at Stripe, as with a refund: what was paid for, then Free", w.plan(w.end - 1) === "pro" && w.plan(w.end) === "free");
}
{
  const w = world("month");
  const was = JSON.stringify(w.rec());
  check("a refund by itself changes nothing, as before", w.send("charge.refunded", { id: "ch", customer: "cus" }, w.end - DAY).why === "ignored" && JSON.stringify(w.rec()) === was);
}
{
  const w = world("month");
  w.sub(w.end + 2000, w.next);
  w.invoice("invoice.payment_failed", "in_1", w.end, w.next, w.end + 63 * MIN, 0);
  w.sub(w.end + 63 * MIN + 1000, w.next, { status: "past_due" });
  check("a payment that failed: said, and held while Stripe tries again, as before", !!w.rec().payFailedAt && w.rec().subStatus === "past_due" && w.plan(w.end + 5 * DAY) === "pro" && P.pastDueHold(w.rec(), w.end + 5 * DAY));
  w.send("customer.subscription.deleted", { id: "sub", customer: "cus", metadata: { ref: "r" } }, w.end + 2 * DAY);
  check("Stripe gives up: Free at once, inside the limit too", w.plan(w.end + 2 * DAY + 1000) === "free");
}
for (const status of ["unpaid", "canceled", "incomplete", "incomplete_expired", "paused"]) {
  const w = world("month");
  w.rec().subStatus = status;
  check(`${status} at Stripe is not a renewal`, w.plan(w.end + 30 * MIN) === "free");
}
{
  const w = world("month");
  Object.assign(w.rec(), { pausedFrom: iso(w.end), pausedUntil: iso(w.next) });
  check("paused from the period's end: Free from then", w.plan(w.end - 1) === "pro" && w.plan(w.end) === "free");
}
{
  const w = world("after a trial");
  w.sub(w.end - 2 * DAY, w.end, { status: "trialing", trial_end: sec(w.end), cancel_at_period_end: true });
  check("bought in the trial and cancelled before it was charged: Free when the trial ends", w.plan(w.end + MIN) === "free", w.rec());
}
check("nobody without a subscription is held: test members, and a plan that ran out", P.planOf({ proUntil: iso(NOW - MIN), comp: "test" }, NOW) === "free" && P.planOf({ proUntil: iso(NOW - MIN), paidSince: iso(NOW - 60 * DAY) }, NOW) === "free");

{
  const pro = { subscriptionId: "sub", subStatus: "active", tier: "pro" as const, interval: "month" as const, proUntil: iso(NOW - 30 * MIN) };
  const WAIT = "Your payment is on its way. You can pause once it goes through.";
  const p = R.pauseDates(pro, NOW);
  check("no pause in the hour: it would take a month's money and give nothing", "why" in p && p.why === WAIT, p);
  check("nor on a yearly plan", (R.pauseDates({ ...pro, interval: "year" }, NOW) as Obj).why === WAIT);
  const late = { ...pro, subStatus: "past_due", payFailedAt: iso(NOW - 20 * MIN) };
  const no = R.pauseDates(late, NOW) as Obj;
  check("nor while a payment that failed is tried again, by the month or the year; once it is paid, as before", P.planOf(late, NOW) === "pro" && no.why === "Your last payment didn't go through yet. You can pause once it does." && (R.pauseDates({ ...late, interval: "year" }, NOW) as Obj).why === no.why && "from" in R.pauseDates({ ...pro, proUntil: iso(NOW + 30 * DAY) }, NOW), no);
  check("a pause before the period ends, and after the payment, as before", "from" in R.pauseDates({ ...pro, proUntil: iso(NOW + MIN) }, NOW) && "from" in R.pauseDates({ ...pro, proUntil: iso(NOW + 30 * DAY) }, NOW));
  const end = (R as Any).renewingUntil as ((r: object, n: number) => string | null) | undefined;
  check("the end of the period being charged: a month on, a year on, and null out of the hour", !!end && end(pro, NOW) === R.addMonths(pro.proUntil, 1) && end({ ...pro, interval: "year" }, NOW) === R.addMonths(pro.proUntil, 12) && end({ ...pro, proUntil: iso(NOW + MIN) }, NOW) === null && end({ ...pro, payFailedAt: iso(NOW) }, NOW) === null);
  // Why Pro and Ultra can't be swapped in the hour: the invoice on its way still names the old price, and puts the member back on it.
  const w = world("month");
  w.rec().tier = "close";
  const inv = { id: "in_1", customer: "cus", billing_reason: "subscription_cycle", amount_paid: 5900, parent: { subscription_details: { subscription: "sub", metadata: {} } }, lines: { data: [{ period: { start: sec(w.end), end: sec(w.next) }, price: { id: "price_m" } }] } };
  R.applyEvent(w.b, { id: "evt_swap", type: "invoice.paid", created: sec(w.end + HOUR), data: { object: inv } }, { nowMs: w.end + HOUR, memberOf: () => "m", tierOf: (x) => (x === "price_m" ? "pro" : null) });
  check("(moved to Ultra in the hour, the Pro invoice that follows would have made it Pro again)", w.rec().tier === "pro");
}

console.log("\nChanged to yearly on Stripe's own page (Card and invoices)");
{
  // Stripe starts the year at once and charges it with the unused days of the month taken off: one invoice, billing_reason subscription_update.
  const yearly = (w: ReturnType<typeof world>, at: number, unusedTo: number) => {
    const to = nextMonth(at, 12);
    w.send("customer.subscription.updated", { id: "sub", customer: "cus", status: "active", cancel_at_period_end: false, metadata: { ref: "r" }, items: { data: [{ current_period_end: sec(to), price: { recurring: { interval: "year" } } }] } }, at);
    const lines = [{ amount: -2855, period: { start: sec(at), end: sec(unusedTo) }, price: { recurring: { interval: "month" } } }, { amount: 59000, period: { start: sec(at), end: sec(to) }, price: { recurring: { interval: "year" } } }];
    const out = w.send("invoice.paid", { id: "in_y", customer: "cus", billing_reason: "subscription_update", amount_paid: 56145, parent: { subscription_details: { subscription: "sub", metadata: { ref: "r" } } }, lines: { data: lines } }, at + 5000);
    return { to, out };
  };
  const w = world("month");
  const y = yearly(w, w.end - 10 * DAY, w.end);
  check("in the middle of a month: Pro for the whole year that was paid for", w.rec().proUntil === iso(y.to) && w.rec().interval === "year" && w.plan(w.end + 30 * DAY) === "pro" && w.plan(y.to - 1) === "pro", w.rec());
  check("the month's credits came already, so the year's start a month later", w.b.members.m && !y.out.grants.some((g) => g.ref.startsWith("plan.in_y")) && R.dueGrantRef(w.rec(), w.end - 9 * DAY) === null && R.dueGrantRef(w.rec(), nextMonth(w.end - 10 * DAY, 1) + DAY) === "plan.in_y.1" && R.dueGrantRef(w.rec(), nextMonth(w.end - 10 * DAY, 2) + DAY) === "plan.in_y.2" && w.rec().cents === 59000, { grants: y.out.grants, rec: w.rec() });
  check("the money is counted once, as it was charged", w.b.payments.filter((p) => p.ref === "in_y").length === 1 && w.b.payments.find((p) => p.ref === "in_y")!.cents === 56145);
  const h = world("month");
  h.sub(h.end + 2000, h.next);
  const hy = yearly(h, h.end + 30 * MIN, h.next);
  const late = h.invoice("invoice.paid", "in_1", h.end, h.next, h.end + 63 * MIN, h.cents);
  check("in the hour of a renewal: the year stands when the month's payment lands after it", h.rec().proUntil === iso(hy.to) && h.rec().interval === "year" && h.rec().invoiceId === "in_y" && !late.grants.length && h.b.payments.some((p) => p.ref === "in_1" && p.cents === h.cents) && h.plan(h.next + DAY) === "pro", h.rec());
  // A move between Pro and Ultra on a yearly plan is a year's line too, and ends the same day: money in and nothing more, as before.
  const u = world("year");
  const was = { ...u.rec() };
  const up = u.send("invoice.paid", { id: "in_u", customer: "cus", billing_reason: "subscription_update", amount_paid: 19000, parent: { subscription_details: { subscription: "sub", metadata: { ref: "r" } } }, lines: { data: [{ amount: -58000, period: { start: sec(u.end - 350 * DAY), end: sec(u.end) } }, { amount: 77000, period: { start: sec(u.end - 350 * DAY), end: sec(u.end) } }] } }, u.end - 350 * DAY);
  check("an upgrade in a yearly plan: no new period and no credits, as before", !up.grants.length && u.rec().proUntil === was.proUntil && u.rec().invoiceId === was.invoiceId && u.rec().cents === was.cents);
}

console.log("\nBetween monthly and yearly on Stripe's own page, and back");
{
  type W = ReturnType<typeof world>;
  // Stripe starts the new period at once: the subscription's event, and one invoice (subscription_update) with the unused days taken off. Down to monthly it is $0.
  const swap = (w: W, id: string, to: "month" | "year", at: number, oldEnd: number, o: { order?: "invoice first" | "invoice only"; fails?: boolean } = {}) => {
    const end = nextMonth(at, to === "year" ? 12 : 1);
    const cents = to === "year" ? 59000 : 5900;
    const sub = () => w.send("customer.subscription.updated", { id: "sub", customer: "cus", status: o.fails ? "past_due" : "active", cancel_at_period_end: false, metadata: { ref: "r" }, items: { data: [{ current_period_start: sec(at), current_period_end: sec(end), price: { recurring: { interval: to } } }] } }, at);
    const inv = () =>
      w.send(o.fails ? "invoice.payment_failed" : "invoice.paid", { id, customer: "cus", billing_reason: "subscription_update", amount_paid: o.fails || to === "month" ? 0 : cents - 3000, parent: { subscription_details: { subscription: "sub", metadata: { ref: "r" } } },
        lines: { data: [{ amount: -3000, period: { start: sec(at), end: sec(oldEnd) } }, { amount: cents, period: { start: sec(at), end: sec(end) } }] } }, at + 5000);
    const outs = o.order === "invoice first" ? [inv(), sub()] : o.order === "invoice only" ? [inv()] : [sub(), inv()];
    return { end, refs: outs.flatMap((x) => x.grants.map((g) => g.ref)) };
  };
  for (const order of [undefined, "invoice first", "invoice only"] as const) {
    const w = world("year");
    const at = Date.parse("2027-03-20T12:00:00Z");
    const m = swap(w, "in_m", "month", at, w.end, { order });
    check(`yearly back to monthly, ${order ?? "the subscription first"}: Pro to the end of that month, not of the old year`, w.rec().proUntil === iso(m.end) && w.rec().interval === "month" && w.rec().invoiceId === "in_m" && w.rec().cents === 5900 && w.plan(m.end - 1) === "pro" && w.plan(m.end + 5 * DAY) === "free", w.rec());
    const next = w.send("invoice.paid", { id: "in_m2", customer: "cus", billing_reason: "subscription_cycle", amount_paid: 0, parent: { subscription_details: { subscription: "sub", metadata: { ref: "r" } } }, lines: { data: [{ amount: 5900, period: { start: sec(m.end), end: sec(nextMonth(m.end, 1)) }, price: { recurring: { interval: "month" } } }] } }, m.end + HOUR);
    check("  and the next month, paid from what was left of the year, brings its credits", w.rec().proUntil === iso(nextMonth(m.end, 1)) && next.grants.map((g) => g.ref).join() === "plan.in_m2.0", { rec: w.rec(), grants: next.grants });
  }
  {
    // Five changes in 7.5 days, then on: one payment is one month's credits.
    const w = world("month");
    const T = w.end - 25 * DAY;
    const refs = new Set<string>(["plan.in_0.0"]);
    let old = w.end;
    for (let i = 0; i < 6; i++) {
      const at = T + i * 1.5 * DAY;
      const x = swap(w, `in_s${i}`, i % 2 ? "month" : "year", at, old);
      x.refs.forEach((q) => refs.add(q));
      for (const d of [MIN, DAY]) refs.add(R.dueGrantRef(w.rec(), at + d) ?? "plan.in_0.0");
      old = x.end;
    }
    check("back and forth gives no credits of its own: 100 for the month that was paid, as before", refs.size === 1, [...refs]);
    const later = swap(w, "in_s9", "year", T + 40 * DAY, old);
    check("  and a month after the last credits, a change brings its own again", later.refs.join() === "plan.in_s9.0", { refs: later.refs, rec: w.rec() });
  }
  {
    // On a yearly plan each month has its credits: one that is due on the day of the change is not lost.
    const w = world("year");
    const at = Date.parse("2027-01-11T12:00:00Z");
    const x = swap(w, "in_m", "month", at, w.end);
    check("the year's month that came due yesterday is given with the change, and nothing more", x.refs.join() === "plan.in_0.2" && R.dueGrantRef(w.rec(), at + DAY) === null, { refs: x.refs, due: R.dueGrantRef(w.rec(), at + DAY) });
  }
  {
    const w = world("month");
    const at = w.end - 10 * DAY;
    swap(w, "in_y", "year", at, w.end, { fails: true });
    const due = [0, 9 * DAY, 11 * DAY, 14 * DAY].map((d) => R.dueGrantRef(w.rec(), at + d + MIN));
    check("a year whose payment failed gives no credits once the paid month is over", due.every((q) => q === null || q === "plan.in_0.0") && due[2] === null && w.rec().proUntil === iso(w.end), { due, rec: w.rec() });
  }
  {
    const w = world("year");
    w.send("customer.subscription.deleted", { id: "sub", customer: "cus", status: "canceled", metadata: { ref: "r" } }, w.end - 5 * DAY);
    const at = w.end - 40 * DAY;
    w.rec().interval = "year";
    const x = w.send("invoice.paid", { id: "in_new", customer: "cus", billing_reason: "subscription_create", amount_paid: 5900, parent: { subscription_details: { subscription: "sub_2", metadata: { ref: "r" } } }, lines: { data: [{ amount: 5900, period: { start: sec(at), end: sec(nextMonth(at, 1)) }, price: { recurring: { interval: "month" } } }] } }, at + 1000);
    check("a monthly plan bought after a yearly one ended has its first month's credits", x.grants.map((g) => g.ref).join() === "plan.in_new.0", x.grants);
  }
  {
    // Ultra taken in the last month of a yearly plan: a line of a month, to the day the year ends. No change of period.
    const w = world("year");
    const was = { ...w.rec() };
    const at = w.end - 30 * DAY;
    const x = w.send("invoice.paid", { id: "in_u", customer: "cus", billing_reason: "subscription_update", amount_paid: 1500, parent: { subscription_details: { subscription: "sub", metadata: { ref: "r" } } }, lines: { data: [{ amount: -4800, period: { start: sec(at), end: sec(w.end) } }, { amount: 6300, period: { start: sec(at), end: sec(w.end) } }] } }, at + 1000);
    check("a move to Ultra in a year's last month stays a yearly plan, to the same day", !x.grants.length && w.rec().proUntil === was.proUntil && w.rec().interval === "year" && w.rec().invoiceId === was.invoiceId, w.rec());
  }
  {
    // Stripe doesn't promise order: the month's news lands after the year that followed it.
    const w = world("year");
    const at = Date.parse("2027-03-20T12:00:00Z");
    const y = swap(w, "in_y2", "year", at + DAY, w.end, { order: "invoice only" });
    swap(w, "in_m", "month", at, w.end);
    check("an older change that arrives late takes nothing from the newer year", w.rec().proUntil === iso(y.end) && w.rec().invoiceId === "in_y2", w.rec());
  }
}

console.log("\nIn the app, 30 minutes into a renewal");
const E = Date.parse(iso(NOW - 30 * MIN));
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(NOW - 30 * DAY), members: [member("mem_a", "Ann Hourly"), member("mem_b", "Bea Leaving"), member("mem_c", "Cy Yearly"), member("mem_d", "Di Later")], companies: [], engagements: [], contacts: [] }));
const paying = (id: string) => ({ customerId: `cus_${id}`, subscriptionId: `sub_${id}`, subStatus: "active", interval: "month", tier: "pro", paidSince: iso(E - 31 * DAY), proUntil: iso(E), invoiceId: `in_${id}`, periodStart: iso(E - 30 * DAY), cents: 5900 });
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, billing: { members: { mem_a: paying("a"), mem_b: paying("b"), mem_c: { ...paying("c"), interval: "year", tier: "close", cents: 79000 }, mem_d: { ...paying("d"), proUntil: iso(NOW + 10 * DAY) } }, events: [], payments: [], ended: [] } }));
try {
  const t = await import("../lib/table.ts");
  const { NextRequest } = await import("next/server");
  const me = async (id: string) => (await t.buildView(`tok-${id}-0001`)).me!;
  const a = (await me("mem_a")).plan!;
  check("the member's page says Pro, with nothing of an ended plan", a.name === "pro" && !a.paidEnded && !a.trialEnded && !a.payFailed && a.limits.agentAccess === true, a);
  const { POST } = await import("../app/api/billing/route.ts");
  const ask = async (id: string, op: string, more: Obj = {}) => (await (await POST(new NextRequest("https://merlin.example.com/api/billing", { method: "POST", headers: { cookie: `rn_table=tok-${id}-0001`, "content-type": "application/json", origin: "https://merlin.example.com", host: "merlin.example.com" }, body: JSON.stringify({ op, ...more }) }))).json()) as { message?: string; error?: string };
  const month = R.addMonths(iso(E), 1);
  const year = R.addMonths(iso(E), 12);
  check("the plan in the view: renewing, with the new end day, and nothing of it out of the hour", (a as Any).renewing?.until === month && ((await me("mem_c")).plan as Any).renewing?.until === year && !(await me("mem_d")).plan!.renewing, (a as Any).renewing);
  // Every button of the page that leans on the paid period, asked straight at the server: refused, nothing said to Stripe, nothing written.
  const asked = calls.length;
  const p1 = await ask("mem_a", "pause");
  check("pause: refused by the server, in plain words", p1.error === "Your payment is on its way. You can pause once it goes through.", p1);
  const T1 = "Your payment is on its way. You can change your plan once it goes through.";
  for (const op of ["tier", "tierPreview"]) {
    const r = await ask("mem_c", op, { tier: "pro" });
    check(`${op}, Ultra to Pro: waits for the payment`, r.error === T1, r);
  }
  check("Stripe heard nothing, and the member is not paused", calls.length === asked && !(await me("mem_a")).plan!.pause && (await me("mem_c")).plan!.tier === "close", calls.slice(asked));
  const buy = await ask("mem_a", "checkout", { interval: "year", tier: "pro" });
  check("a second plan can't be bought in the hour", /^You're on Pro already\./.test(buy.error ?? ""), buy);

  const React = (await import("react")).default;
  (globalThis as Any).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const B = (await import("../app/post/Billing.tsx")) as Any;
  const day = B.planDay as (x: string) => string;
  const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
  const show = async (id: string) => { const plan = (await me(id)).plan!; return { status: text(renderToStaticMarkup(React.createElement(B.Status, { plan }))), manage: `${B.cancelLine?.(plan)} ${B.cancelButton?.(plan)}`, first: text(renderToStaticMarkup(React.createElement(B.PlanManageCards, { plan, refresh: async () => {} }))) }; };
  const pa = await show("mem_a");
  check("the page before a tap: renewing now, no day that is past, no Pause button", pa.status.includes("Your payment is on its way.") && !pa.status.includes(day(iso(E))) && !pa.first.includes("Pause for a month") && pa.first.includes("Cancel Pro") && pa.first.includes("You can pause once your payment goes through."), pa);
  check("the page before the cancel: this month is charged, Pro stays until its last day", pa.manage.includes(`This month is charged. You keep Pro until ${day(month)}, then you're on Free.`) && pa.manage.includes(`Cancel at ${day(month)}`) && !pa.manage.includes(day(iso(E))) && !pa.manage.includes("Pause"), pa.manage);
  const pc = await show("mem_c");
  check("yearly: this year, and a day a year on", pc.manage.includes(`This year is charged. You keep Ultra until ${day(year)}`) && pc.manage.includes(`Cancel at ${day(year)}`), pc.manage);
  const pd = await show("mem_d");
  check("out of the hour the page is as it was", pd.first.includes("Pause for a month") && pd.manage.includes(`Cancel at ${day(iso(NOW + 10 * DAY))}`) && pd.manage.includes("Pause instead of cancelling") && pd.status.includes(`Renews on ${day(iso(NOW + 10 * DAY))}.`) && !/on its way|is charged/.test(pd.manage + pd.status), pd);
  const c = await ask("mem_b", "cancel");
  const pb = await show("mem_b");
  check("the page after the cancel: the month is charged, never \"Nothing more is charged\"", pb.status.includes(`Cancelled. This month's payment is already on its way. You keep Pro until ${day(month)}, then you're on Free.`) && !pb.status.includes("Nothing more is charged"), pb.status);
  const cd = await ask("mem_d", "cancel");
  check("cancelled out of the hour: nothing more is charged, on the page and in the answer", (await show("mem_d")).status.includes("Nothing more is charged.") && (cd.message ?? "").includes("Nothing more is charged."), cd);
  const b = (await me("mem_b")).plan!;
  const until = R.addMonths(iso(E), 1);
  check("cancelled in that hour: Pro to the end of the month being charged, and the words say so", b.name === "pro" && b.cancelAt === until && b.proUntil === until && /^Cancelled\. This month's payment is already on its way\. You keep Pro until /.test(c.message ?? "") && calls.some((x) => x.includes("cancel_at_period_end=true")), { c, cancelAt: b.cancelAt, name: b.name });
  await ask("mem_b", "keep");
  check("kept again", (await me("mem_b")).plan!.cancelAt === null && (await me("mem_b")).plan!.name === "pro");
} catch (e) {
  failed++;
  console.log("FAIL the run threw", e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
