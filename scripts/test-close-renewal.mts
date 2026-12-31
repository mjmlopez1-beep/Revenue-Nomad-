/**
 * Closing the account while a payment is on its way (lib/billing/rules.ts closePlanIn, lib/billing/server.ts stopClosed, lib/billing/stripe.ts
 * endUnpaid): nothing is paid for the new month, and an account brought back within 30 days is on Free. The page of a payment that failed.
 * And what a member reads as when a pause ends.
 *
 *   npx tsx scripts/test-close-renewal.mts
 *
 * Everything is made up and nothing reaches Stripe: fetch is answered here by a small stand-in that holds one invoice per subscription and
 * refuses what Stripe's own notes say it refuses (a draft can't be voided, a subscription's invoice can't be deleted).
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 700)}`}`);
};
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const iso = (ms: number) => new Date(ms).toISOString();
const sec = (ms: number) => Math.floor(ms / 1000);
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

for (const k of Object.keys(process.env)) if (/^(RN_|STRIPE_|RESEND_|DATABASE_URL)/.test(k)) delete process.env[k];
const dir = mkdtempSync(path.join(tmpdir(), "rn-close-renewal-"));
Object.assign(process.env, {
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_made_up", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y", STRIPE_API_URL: "http://stripe.test",
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "https://merlin.example.com",
});

/* ---------- Stripe's stand-in ---------- */
type Inv = { id: string; subscription: string; status: "draft" | "open" | "paid" | "void"; auto: boolean; reason: string };
const invoices: Inv[] = [];
const ended = new Set<string>();
const atEnd = new Set<string>();
let calls: string[] = [];
let down: RegExp | null = null;
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(u instanceof Request ? u.url : u));
  if (url.origin !== "http://stripe.test") throw new Error("offline");
  const method = init?.method ?? "GET";
  const p = url.pathname.replace("/v1/", "");
  const body = new URLSearchParams(String(init?.body ?? ""));
  const line = `${method} ${p}`;
  calls.push(line);
  if (down?.test(line)) throw new Error("no answer");
  const no = (message: string) => Response.json({ error: { message } }, { status: 400 });
  if (line === "GET invoices") return Response.json({ data: invoices.filter((x) => x.subscription === url.searchParams.get("subscription")).map((x) => ({ id: x.id, status: x.status, billing_reason: x.reason })) });
  const inv = invoices.find((x) => p.startsWith(`invoices/${x.id}`));
  if (inv && method === "DELETE") return no("subscription invoices must be voided");
  if (inv && p.endsWith("/finalize")) {
    if (inv.status !== "draft") return no("already finalized");
    inv.status = "open";
    inv.auto = body.get("auto_advance") !== "false";
    return Response.json({ id: inv.id });
  }
  if (inv && p.endsWith("/void")) {
    if (inv.status !== "open") return no("only finalized invoices can be voided");
    inv.status = "void";
    return Response.json({ id: inv.id });
  }
  if (inv && method === "POST") {
    if (inv.status !== "draft") return no("finalized");
    inv.auto = body.get("auto_advance") !== "false";
    return Response.json({ id: inv.id });
  }
  if (p.startsWith("subscriptions/")) {
    const id = p.split("/")[1];
    if (method === "DELETE") {
      if (ended.has(id)) return Response.json({ error: { message: "No such subscription" } }, { status: 404 });
      ended.add(id);
    } else if (body.get("cancel_at_period_end") === "true") atEnd.add(id);
    return Response.json({ id });
  }
  return Response.json({ id: "x", data: [] });
}) as typeof fetch;
/** An hour on at Stripe: the invoices it would charge. */
const charge = () => invoices.filter((x) => !(x.status === "paid" || x.status === "void") && x.auto && !ended.has(x.subscription)).map((x) => x.id);

const NOW = Date.now();
const E = NOW - HOUR / 2;
const member = (id: string, name: string) => ({ id, name, email: `${id}@merlin-people-made-up.co`, title: "Fractional CFO", token: `tok-${id}-0001` });
const names = { mem_a: "Ann Hourly", mem_b: "Bea Midmonth", mem_c: "Cy Failed", mem_d: "Di Silent", mem_e: "Eve Later", mem_f: "Flo Paid", mem_g: "Gil Yearly", mem_h: "Hal Cancelled", mem_i: "Ivy Page", mem_j: "Jo Pause", mem_k: "Kit Back", mem_l: "Lou Trial" };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(NOW - 30 * DAY), members: Object.entries(names).map(([id, n]) => member(id, n)), companies: [], engagements: [], contacts: [] }));
const paying = (x: string, until: number, more: Any = {}) => ({ customerId: `cus_${x}`, subscriptionId: `sub_${x}`, subStatus: "active", interval: "month", tier: "pro", paidSince: iso(until - 31 * DAY), proUntil: iso(until), invoiceId: `in_old_${x}`, periodStart: iso(until - 30 * DAY), cents: 5900, ...more });
const late = NOW - 6 * DAY;
const failedRec = (x: string, more: Any = {}) => paying(x, late, { subStatus: "past_due", payFailedAt: iso(late + HOUR), payFailedInvoice: `in_${x}`, ...more });
const members = {
  mem_a: paying("a", E), mem_b: paying("b", NOW + 10 * DAY), mem_c: failedRec("c"), mem_d: paying("d", E), mem_e: paying("e", NOW + 2 * HOUR), mem_f: paying("f", E),
  mem_g: paying("g", E, { interval: "year" }), mem_h: paying("h", NOW + 5 * DAY, { cancelAt: iso(NOW + 5 * DAY) }), mem_i: failedRec("i"),
  mem_j: paying("j", NOW + 10 * DAY), mem_k: paying("k", E - 31 * DAY, { pausedFrom: iso(E - 31 * DAY), pausedUntil: iso(E) }),
  mem_l: { customerId: "cus_l", subscriptionId: "sub_l", subStatus: "active", interval: "month", tier: "pro", trialStartedAt: iso(E - 14 * DAY), trialEndsAt: iso(E), proUntil: iso(E + 3 * DAY) },
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, billing: { members, events: [], payments: [], ended: [] } }));
const draft = (x: string, status: Inv["status"] = "draft") => invoices.push({ id: `in_${x}`, subscription: `sub_${x}`, status, auto: true, reason: "subscription_cycle" });
for (const x of ["a", "d", "f", "g", "k", "l"]) draft(x);
draft("c", "open");
invoices.push({ id: "in_old_a", subscription: "sub_a", status: "paid", auto: true, reason: "subscription_cycle" });

try {
  const t = (await import("../lib/table.ts")) as Any;
  const A = (await import("../lib/account.ts")) as Any;
  const S = (await import("../lib/billing/server.ts")) as Any;
  const R = (await import("../lib/billing/rules.ts")) as Any;
  const P = await import("../lib/plan.ts");
  const T = t.tableInternals;
  const rec = async (id: string) => (await t.loadState()).billing.members[id];
  const inv = (x: string) => invoices.find((i) => i.id === `in_${x}`)!;
  const close = (id: string) => A.closeAccount(`tok-${id}-0001`, { nowMs: NOW });
  const restore = (id: string) => T.mutate((s: Any, seed: Any) => {
    // The restore link's own work, with a key of ours.
    delete s.closures[id];
    T.memberIndexReset();
    return seed && null;
  });

  console.log("\nClosed half an hour into a renewal");
  await close("mem_a");
  check("Stripe: the draft is held, the subscription ends, then the invoice is finalized and voided", JSON.stringify(calls.filter((x) => /_a\b/.test(x))) === JSON.stringify(["POST invoices/in_a", "DELETE subscriptions/sub_a", "POST invoices/in_a/finalize", "POST invoices/in_a/void"]), calls);
  check("the new month is never charged, and the month already paid is not touched", inv("a").status === "void" && invoices.find((x) => x.id === "in_old_a")!.status === "paid");
  let r = await rec("mem_a");
  check("nothing is left to do at Stripe, and no subscription is on file", !r.stopSub && !r.subscriptionId && r.subStatus === "canceled", r);
  check("on Free from now, for as long as the account can come back", [0, 1, 29 * 24].every((h) => P.planOf(r, NOW + h * HOUR) === "free"), r);
  const ev = (type: string, object: Any, n: number) => ({ id: `evt_${type}_${n}`, type, created: sec(NOW) + n, data: { object } });
  const ctx = { nowMs: NOW + HOUR, memberOf: () => "mem_a", tierOf: () => "pro" };
  await T.mutate((s: Any) => {
    R.applyEvent(s.billing, ev("customer.subscription.updated", { id: "sub_a", customer: "cus_a", status: "active" }, 1), ctx);
    R.applyEvent(s.billing, ev("customer.subscription.deleted", { id: "sub_a", customer: "cus_a", status: "canceled" }, 2), ctx);
    R.applyEvent(s.billing, ev("invoice.payment_failed", { id: "in_a", customer: "cus_a", parent: { subscription_details: { subscription: "sub_a" } } }, 3), ctx);
  });
  r = await rec("mem_a");
  check("Stripe's own events after it change nothing", P.planOf(r, NOW + HOUR) === "free" && !r.subscriptionId && !r.payFailedAt, r);
  await restore("mem_a");
  const back = (await t.buildView((await t.loadState()).tokens.mem_a)).me?.plan;
  check("brought back: on Free, the paid plan's last day is the day it was paid to, and Pro can be bought again", back?.name === "free" && back.paidEnded?.at === iso(E) && !back.payFailed && !back.renewing && !back.subscribed, back);

  console.log("\nClosed inside the days paid for");
  calls = [];
  await close("mem_b");
  r = await rec("mem_b");
  check("the plan ends with them, and no invoice is asked about", atEnd.has("sub_b") && !ended.has("sub_b") && !calls.some((x) => /invoices/.test(x)) && r.cancelAt === r.proUntil && !r.stopSub, { calls, r });
  check("brought back meanwhile: Pro until the day paid for, then Free", P.planOf(r, NOW + 9 * DAY) === "pro" && P.planOf(r, NOW + 10 * DAY + HOUR) === "free");
  calls = [];
  await close("mem_h");
  check("cancelled before: nothing more is asked of Stripe", !calls.length, calls);

  console.log("\nClosed while a payment that failed is tried again");
  await close("mem_c");
  r = await rec("mem_c");
  check("the subscription ends, the open invoice is voided, Free", ended.has("sub_c") && inv("c").status === "void" && P.planOf(r, NOW) === "free" && !r.payFailedAt && !r.stopSub, r);

  console.log("\nStripe doesn't answer");
  down = /./;
  await close("mem_d");
  await close("mem_e");
  r = await rec("mem_d");
  check("the account closes all the same, and what is left is kept", r.stopSub?.now === true && r.stopSub.id === "sub_d" && P.planOf(r, NOW) === "free", r);
  down = /finalize/;
  await S.stopClosed(null, NOW + 60_000);
  check("cut off half way: the draft is held, so an hour on nothing is charged", ended.has("sub_d") && !inv("d").auto && !charge().includes("in_d") && !!(await rec("mem_d")).stopSub);
  down = null;
  await S.stopClosed(null, NOW + 120_000);
  check("tried again: voided, and nothing is left to do", inv("d").status === "void" && !(await rec("mem_d")).stopSub);

  down = /./;
  await T.mutate((s: Any) => void (s.billing.members.mem_e.stopSub = { id: "sub_e" }, delete s.billing.members.mem_e.cancelAt));
  await S.stopClosed(null, NOW + HOUR);
  draft("e");
  down = null;
  await S.stopClosed(null, NOW + 2 * HOUR + 600_000);
  check("silent until the paid days ended: the renewal then on its way is not charged either", ended.has("sub_e") && inv("e").status === "void" && P.planOf(await rec("mem_e"), NOW + 3 * HOUR) === "free", await rec("mem_e"));

  console.log("\nPaid in the same moment");
  inv("f").status = "paid";
  await close("mem_f");
  r = await rec("mem_f");
  check("a payment that went through first stays paid, the subscription ends, and nothing hangs", inv("f").status === "paid" && ended.has("sub_f") && !r.stopSub, r);
  await close("mem_g");
  check("yearly: the new year isn't charged", inv("g").status === "void" && ended.has("sub_g"));
  await close("mem_l");
  r = await rec("mem_l");
  check("the first charge after a trial: not taken, Free, no paid days", inv("l").status === "void" && P.planOf(r, NOW) === "free" && !r.proUntil && !r.stopSub, r);
  check("an hour on, Stripe has nothing of theirs to charge", !charge().some((x) => /in_[acdefgl]$/.test(x)));

  console.log("\nThe page of a payment that failed");
  const React = (await import("react")).default;
  (globalThis as Any).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const B = (await import("../app/post/Billing.tsx")) as Any;
  const day = B.planDay as (x: string) => string;
  const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
  const plan = async (id: string) => (await t.buildView(`tok-${id}-0001`)).me.plan;
  const shown = (p: Any) => ({ status: text(renderToStaticMarkup(React.createElement(B.Status, { plan: p }))), cards: text(renderToStaticMarkup(React.createElement(B.PlanManageCards, { plan: p, refresh: async () => {} }))), before: `${B.cancelLine(p)} ${B.cancelButton(p)}` });
  const until = R.addMonths(iso(late), 1);
  let f = shown(await plan("mem_i"));
  check("Update your card, no Pause button, and why not", /Update your card/.test(f.status) && !/Pause for a month/.test(f.cards) && f.cards.includes("You can pause once your payment goes through."), f);
  check("the cancel names a day to come, never one that is past", f.before.includes(`Cancel at ${day(until)}`) && !f.before.includes(day(iso(late))) && !/Pause/.test(f.before), f.before);
  const { NextRequest } = await import("next/server");
  const { POST } = await import("../app/api/billing/route.ts");
  const ask = async (id: string, op: string) => (await (await POST(new NextRequest("https://merlin.example.com/api/billing", { method: "POST", headers: { cookie: `rn_table=tok-${id}-0001`, "content-type": "application/json", origin: "https://merlin.example.com", host: "merlin.example.com" }, body: JSON.stringify({ op }) }))).json()) as Any;
  const said = await ask("mem_i", "cancel");
  f = shown(await plan("mem_i"));
  check("cancelled: the card is still tried, and nobody reads that nothing more is charged", said.message === `Cancelled. Your card is still tried for this month. You keep Pro until ${day(until)} at the latest, then you're on Free.` && f.status.includes(said.message) && !/Nothing more is charged/.test(f.status + said.message) && !/Pro renews once/.test(f.status), { said, f });

  console.log("\nA pause ends");
  await T.mutate((s: Any) => Object.assign(s.billing.members.mem_j, R.pauseDates(s.billing.members.mem_j, NOW).from ? { pausedFrom: iso(NOW + 10 * DAY), pausedUntil: R.addMonths(iso(NOW + 10 * DAY), 1) } : {}));
  const j = await rec("mem_j");
  const ends = Date.parse(j.pausedUntil);
  check("Pro, then Free in the paused month", P.planOf(j, NOW + 9 * DAY) === "pro" && P.planOf(j, NOW + 11 * DAY) === "free" && P.planOf(j, ends - 1000) === "free");
  check("the pause's last day passes: Pro at once, while the payment is on its way", P.planOf(j, ends) === "pro" && P.planOf(j, ends + HOUR) === "pro" && R.renewingUntil(j, ends + HOUR) === R.addMonths(j.pausedUntil, 1) && R.dueGrantRef(j, ends + HOUR) === null);
  check("no payment in 4 days: Free", P.planOf(j, ends + 4 * DAY) === "free");
  const box = (m: Any) => ({ ...R.emptyBilling(), members: { m: structuredClone(m) } });
  const say = (b: Any, type: string, object: Any, at: number, n = 0) => R.applyEvent(b, { id: `e${at}${n}${type}`, type, created: sec(at), data: { object: { customer: "cus_j", ...object } } }, { nowMs: at, memberOf: () => "m", tierOf: () => "pro" });
  const b1 = box(j);
  say(b1, "customer.subscription.updated", { id: "sub_j", status: "active", pause_collection: null }, ends + 60_000);
  check("Stripe's word that the pause is over, before the payment: Pro all the same", P.planOf(b1.members.m, ends + HOUR) === "pro" && !b1.members.m.pausedUntil, b1.members.m);
  const next = Date.parse(R.addMonths(j.pausedUntil, 1));
  const invoice = { id: "in_j2", billing_reason: "subscription_cycle", amount_paid: 5900, parent: { subscription_details: { subscription: "sub_j", metadata: {} } }, lines: { data: [{ period: { start: sec(ends), end: sec(next) }, price: { id: "price_m" } }] } };
  const paid = say(b1, "invoice.paid", invoice, ends + HOUR);
  check("paid: Pro to the end of the new month, with its credits", P.planOf(b1.members.m, next - 1000) === "pro" && !b1.members.m.backAt && paid.grants.length === 1, { m: b1.members.m, g: paid.grants });
  const b2 = box(j);
  say(b2, "customer.subscription.updated", { id: "sub_j", status: "active", pause_collection: null }, ends + 60_000);
  say(b2, "invoice.payment_failed", { id: "in_j3", parent: { subscription_details: { subscription: "sub_j" } } }, ends + HOUR);
  check("the payment fails: they are told, and Pro holds while it is tried again", !!b2.members.m.payFailedAt && P.planOf(b2.members.m, ends + 2 * HOUR) === "pro", b2.members.m);
  const y = { ...j, interval: "year" };
  check("a yearly plan: its next invoice doesn't come that day, so nothing is said to be on its way", P.planOf(y, ends + HOUR) === "free" && !R.renewingUntil(y, ends + HOUR));
  const k = await plan("mem_k");
  check("the page, half an hour after a pause: Pro, the payment on its way, no day that is past", k.name === "pro" && !k.pause && shown(k).status.includes("Your payment is on its way.") && shown(k).before.includes(day(R.addMonths(iso(E), 1))), shown(k));
  await close("mem_k");
  check("closed in the hour after a pause: nothing is charged", inv("k").status === "void" && P.planOf(await rec("mem_k"), NOW) === "free");
} catch (e) {
  failed++;
  console.log("FAIL the run threw", e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
