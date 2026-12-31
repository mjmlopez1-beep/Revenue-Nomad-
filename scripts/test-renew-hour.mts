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
  check(`${kind}: no credits for the hour itself, they come with the payment`, (R.dueGrantRef(w.rec(), w.next + 30 * MIN) ?? "").startsWith("plan.in_1."), R.dueGrantRef(w.rec(), w.next + 30 * MIN));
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

console.log("\nIn the app, 30 minutes into a renewal");
const E = Date.parse(iso(NOW - 30 * MIN));
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(NOW - 30 * DAY), members: [member("mem_a", "Ann Hourly"), member("mem_b", "Bea Leaving")], companies: [], engagements: [], contacts: [] }));
const paying = (id: string) => ({ customerId: `cus_${id}`, subscriptionId: `sub_${id}`, subStatus: "active", interval: "month", tier: "pro", paidSince: iso(E - 31 * DAY), proUntil: iso(E), invoiceId: `in_${id}`, periodStart: iso(E - 30 * DAY), cents: 5900 });
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, billing: { members: { mem_a: paying("a"), mem_b: paying("b") }, events: [], payments: [], ended: [] } }));
try {
  const t = await import("../lib/table.ts");
  const { NextRequest } = await import("next/server");
  const me = async (id: string) => (await t.buildView(`tok-${id}-0001`)).me!;
  const a = (await me("mem_a")).plan!;
  check("the member's page says Pro, with nothing of an ended plan", a.name === "pro" && !a.paidEnded && !a.trialEnded && !a.payFailed && a.limits.agentAccess === true, a);
  const { POST } = await import("../app/api/billing/route.ts");
  const ask = async (id: string, op: string) => (await (await POST(new NextRequest("https://merlin.example.com/api/billing", { method: "POST", headers: { cookie: `rn_table=tok-${id}-0001`, "content-type": "application/json", origin: "https://merlin.example.com", host: "merlin.example.com" }, body: JSON.stringify({ op }) }))).json()) as { message?: string; error?: string };
  const c = await ask("mem_b", "cancel");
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
