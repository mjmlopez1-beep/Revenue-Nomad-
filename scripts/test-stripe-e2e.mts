/**
 * The paid path end to end, through the app's own routes (POST /api/billing, POST
 * /api/billing/webhook), for every price: Pro monthly and yearly, Close monthly and yearly, the
 * top-up and the proposal pack (10 more proposals for $15). Every Checkout has the promotion code box and no discount
 * of its own (a code sent with the request is ignored). For each: the Checkout
 * session Stripe is asked for, the signed webhook events that follow (checkout.session.completed,
 * invoice.paid, invoice.payment_failed, customer.subscription.updated and .deleted), and what the
 * member then has (plan, tier, credits, access over time). Duplicate deliveries change nothing, a
 * bad, old, missing or tampered signature is refused, and a cancel or an ended subscription brings
 * the member down to Free.
 *
 *   npx tsx scripts/test-stripe-e2e.mts
 *
 * By default Stripe is a fake API on 127.0.0.1 (STRIPE_API_URL points there): it checks each
 * request's key and form, and answers as Stripe does. Webhooks are signed here with a made-up
 * secret, as Stripe signs them. Nothing leaves the machine, and the production key is never read:
 * STRIPE_SECRET_KEY is removed from this process before anything runs.
 *
 * With STRIPE_TEST_SECRET_KEY set (a Stripe test-mode key, sk_test_...), it also runs against real
 * Stripe test mode: it refuses any other key. It makes (once, by lookup key) a test product with the
 * six prices, opens a real Checkout session for each (each with the promotion code box, no discount), and runs a real
 * subscription (test card pm_card_visa) through paid, set to cancel, and cancelled, plus a failed
 * payment (pm_card_chargeCustomerFail), feeding Stripe's own event payloads to the webhook. The
 * test customers are deleted at the end. The key is never printed.
 */
import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${(typeof detail === "string" ? detail : JSON.stringify(detail) ?? "undefined").slice(0, 700)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
const DAY = 86_400_000;
const nowS = () => Math.floor(Date.now() / 1000);
/** n months after a unix time, as Stripe counts a period (the same day of the month). */
let monthsAfter = (startS: number, n: number) => startS + n * 30 * 86400;
/** An ISO time within a few seconds of a unix time (Stripe's seconds against the app's milliseconds). */
const near = (iso: string | null | undefined, s: number) => !!iso && Math.abs(Date.parse(iso) / 1000 - s) < 5;

/* ---------- the test key, checked before anything else ---------- */
const realKey = process.env.STRIPE_TEST_SECRET_KEY?.trim() ?? "";
if (realKey && !/^sk_test_[A-Za-z0-9]+$/.test(realKey)) {
  console.log("REFUSED: STRIPE_TEST_SECRET_KEY must be a Stripe test-mode secret key (it starts with sk_test_). Nothing was run.");
  process.exit(1);
}
// The production key is never used here: whatever this shell has is removed before the app loads.
for (const k of Object.keys(process.env)) if (/^STRIPE_/.test(k) && k !== "STRIPE_TEST_SECRET_KEY") delete process.env[k];
delete process.env.STRIPE_TEST_SECRET_KEY;

/* ---------- a made-up seed: every person in it is invented ---------- */
const MEMBERS = [
  ["m_pm", "Pam Monthly", "pam.monthly@example.com", "tok-e2e-pm"],
  ["m_py", "Pete Yearly", "pete.yearly@example.com", "tok-e2e-py"],
  ["m_cm", "Cleo Closer", "cleo.closer@example.com", "tok-e2e-cm"],
  ["m_cy", "Cal Yearclose", "cal.yearclose@example.com", "tok-e2e-cy"],
  ["m_tu", "Tess Topup", "tess.topup@example.com", "tok-e2e-tu"],
  ["m_sv", "Sid Survey", "sid.survey@example.com", "tok-e2e-sv"],
  ["m_rf", "Rae Refund", "rae.refund@example.com", "tok-e2e-rf"],
  ["m_r1", "Rita Real", "rita.real@example.com", "tok-e2e-r1"],
  ["m_r2", "Ross Real", "ross.real@example.com", "tok-e2e-r2"],
  ["m_ad", "Ada Admin", "ada.admin@example.com", "tok-e2e-ad"],
] as const;
const TOK = Object.fromEntries(MEMBERS.map(([id, , , tok]) => [id, tok])) as Record<string, string>;
const dir = mkdtempSync(path.join(tmpdir(), "rn-stripe-e2e-"));
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: new Date(Date.now() - 30 * DAY).toISOString(),
    members: MEMBERS.map(([id, name, email, token]) => ({ id, name, email, title: "Fractional Leader", token })),
    companies: [{ id: "c_e2e", fields: { name: "Paywall Works", website: "paywall.example", industry: "SaaS" } }],
    engagements: [],
    contacts: [],
  }),
);
// Everyone onboarded long ago, before billing: on Free, no trial running.
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, seen: {}, profiles: Object.fromEntries(MEMBERS.map(([id]) => [id, { function: "Sales", onboarded: true }])) }));
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_INTEL_SEED_B64", "RN_BACKUP_S3_ENDPOINT", "RN_CLOSE_HIDDEN"]) delete process.env[k];
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_ADMIN_EMAILS: "ada.admin@example.com",
  RN_ID_SECRET: "stripe-e2e-secret",
});

/* ---------- the fake Stripe API ---------- */
const FAKE_KEY = "sk_test_fake_e2e_not_a_key";
const WHSEC = "whsec_fake_e2e_test_secret";
const PRICES = {
  STRIPE_PRICE_MONTH: "price_e2e_pro_month",
  STRIPE_PRICE_YEAR: "price_e2e_pro_year",
  STRIPE_PRICE_CLOSE_MONTH: "price_e2e_close_month",
  STRIPE_PRICE_CLOSE_YEAR: "price_e2e_close_year",
  STRIPE_PRICE_TOPUP: "price_e2e_topup",
  STRIPE_PRICE_AIPACK: "price_e2e_aipack",
};
type Req = { method: string; path: string; form: URLSearchParams; auth: string };
const reqs: Req[] = [];
const sessions = new Map<string, URLSearchParams>();
let seq = 0;
const fake = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const u = new URL(req.url ?? "/", "http://x");
    const form = new URLSearchParams(req.method === "POST" ? body : u.search);
    const r: Req = { method: req.method ?? "", path: u.pathname, form, auth: String(req.headers.authorization ?? "") };
    reqs.push(r);
    const json = (status: number, x: unknown) => {
      res.statusCode = status;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(x));
    };
    if (r.auth !== `Bearer ${FAKE_KEY}`) return json(401, { error: { message: "Invalid API Key provided" } });
    if (r.method === "POST" && !/application\/x-www-form-urlencoded/.test(String(req.headers["content-type"] ?? ""))) return json(400, { error: { message: "form encoding expected" } });
    const p = r.path;
    if (p === "/v1/checkout/sessions" && r.method === "POST") {
      const price = form.get("line_items[0][price]");
      const inline = form.has("line_items[0][price_data][unit_amount]") && form.get("line_items[0][price_data][currency]") === "usd" && !price;
      if (!inline && (!price || !Object.values(PRICES).includes(price))) return json(400, { error: { message: `No such price: '${price}'` } });
      const mode = form.get("mode");
      // An inline price (the proposal pack) has no recurring part: one-time.
      const oneTime = inline || price === PRICES.STRIPE_PRICE_TOPUP;
      if ((mode === "payment") !== oneTime) return json(400, { error: { message: "mode and price type disagree" } });
      if ([...form.keys()].some((k) => k.startsWith("discounts")) && form.has("allow_promotion_codes")) return json(400, { error: { message: "You may only specify one of these parameters: allow_promotion_codes, discounts." } });
      const id = `cs_test_e2e_${++seq}`;
      sessions.set(id, form);
      return json(200, { id, object: "checkout.session", url: `https://checkout.stripe.com/c/pay/${id}` });
    }
    if (p === "/v1/billing_portal/sessions") return json(200, { id: `bps_${++seq}`, url: `https://billing.stripe.com/p/session/${seq}` });
    if (p === "/v1/subscriptions" && r.method === "GET") return json(200, { object: "list", data: [] });
    if (p.startsWith("/v1/subscriptions/")) return json(200, { id: p.split("/").pop(), object: "subscription", items: { data: [{ id: "si_e2e" }] } });
    return json(404, { error: { message: `Unrecognized request URL (${r.method}: ${p})` } });
  });
});
await new Promise<void>((done) => fake.listen(0, "127.0.0.1", done));
const FAKE_URL = `http://127.0.0.1:${(fake.address() as { port: number }).port}`;
const FAKE_ENV = { RN_BILLING: "1", STRIPE_SECRET_KEY: FAKE_KEY, STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_API_URL: FAKE_URL, ...PRICES };
Object.assign(process.env, FAKE_ENV);

const t = await import("../lib/table.ts");
const plan = await import("../lib/plan.ts");
const R = await import("../lib/billing/rules.ts");
const S = await import("../lib/billing/stripe.ts");
monthsAfter = (startS, n) => Math.floor(Date.parse(R.addMonths(new Date(startS * 1000).toISOString(), n)) / 1000);
const { NextRequest } = await import("next/server");
const billingRoute = await import("../app/api/billing/route.ts");
const webhookRoute = await import("../app/api/billing/webhook/route.ts");
const BASE = "https://post.example.com";

/** POST /api/billing as the member (their sign-in cookie), as the page does. */
async function billing(memberId: string, body: Record<string, unknown>): Promise<{ status: number; url?: string; message?: string; error?: string }> {
  const res = await (billingRoute.POST as (r: unknown) => Promise<Response>)(
    new NextRequest(`${BASE}/api/billing`, { method: "POST", headers: { cookie: `rn_table=${TOK[memberId]}`, origin: BASE, "content-type": "application/json", "x-forwarded-for": "198.51.100.20" }, body: JSON.stringify(body) }),
  );
  return { status: res.status, ...(await res.json()) };
}
/** POST /api/billing/webhook, signed as Stripe signs (or not, for the refusals). */
async function hook(ev: object, opts: { secret?: string; ts?: number; header?: string | null; raw?: string } = {}): Promise<{ status: number; body: { received?: boolean; error?: string; why?: string } }> {
  // As Stripe sends it; scripts/test-own-keys-doors.mts adds to it before it is signed.
  const sent = ((globalThis as { oddKeys?: (t: string) => string }).oddKeys ?? ((t: string) => t))(JSON.stringify(ev));
  const raw = opts.raw ?? sent;
  const header = opts.header === undefined ? S.signFor(sent, opts.secret ?? process.env.STRIPE_WEBHOOK_SECRET!, opts.ts ?? nowS()) : opts.header;
  const res = await (webhookRoute.POST as (r: unknown) => Promise<Response>)(new NextRequest(`${BASE}/api/billing/webhook`, { method: "POST", headers: header === null ? {} : { "stripe-signature": header }, body: raw }));
  return { status: res.status, body: await res.json() };
}
const recOf = async (id: string) => (await t.loadState()).billing?.members[id];
const me = async (id: string) => (await t.buildView(TOK[id])).me!;
const ledgerOf = async (id: string) => (await t.loadState()).ledger.filter((l) => l.memberId === id);
let evtN = 0;
const evt = (type: string, object: Record<string, unknown>, id = `evt_e2e_${++evtN}`) => ({ id, object: "event", type, created: nowS(), livemode: false, data: { object } });
/** What Stripe puts on the session object when the member has paid: our params back, plus the customer and subscription. */
function completed(sessionUrl: string, customer: string, subscription: string | null, extra: Record<string, unknown> = {}) {
  const id = sessionUrl.split("/").pop()!;
  const f = sessions.get(id)!;
  const metadata: Record<string, string> = {};
  for (const [k, v] of f) {
    const m = /^metadata\[(\w+)\]$/.exec(k);
    if (m) metadata[m[1]] = v;
  }
  return { id, object: "checkout.session", mode: f.get("mode"), client_reference_id: f.get("client_reference_id"), metadata, customer, subscription, payment_status: "paid", status: "complete", amount_total: 0, ...extra };
}
/** An invoice as Stripe's current API shapes it (basil): the subscription under parent, the price under pricing. */
function invoice(o: { id: string; customer: string; sub: string; ref: string; tier: string; reason: string; cents: number; start: number; end: number; price: string; interval?: "month" | "year" }) {
  return {
    id: o.id,
    object: "invoice",
    customer: o.customer,
    billing_reason: o.reason,
    amount_paid: o.cents,
    amount_due: o.cents,
    status: "paid",
    parent: { type: "subscription_details", subscription_details: { subscription: o.sub, metadata: { ref: o.ref, tier: o.tier } } },
    lines: { data: [{ id: `il_${o.id}`, amount: o.cents, period: { start: o.start, end: o.end }, pricing: { type: "price_details", price_details: { price: o.price, product: "prod_e2e" } }, parent: { type: "subscription_item_details", subscription_item_details: { subscription: o.sub, proration: false } } }] },
  };
}
const sub = (o: { id: string; customer: string; ref: string; tier: string; price: string; interval: "month" | "year"; status: string; end: number; cancelAtEnd?: boolean }) => ({
  id: o.id,
  object: "subscription",
  customer: o.customer,
  status: o.status,
  cancel_at_period_end: !!o.cancelAtEnd,
  cancel_at: o.cancelAtEnd ? o.end : null,
  metadata: { ref: o.ref, tier: o.tier },
  items: { data: [{ id: `si_${o.id}`, current_period_end: o.end, price: { id: o.price, recurring: { interval: o.interval } } }] },
});
const lastSession = () => sessions.get([...sessions.keys()].at(-1)!)!;

async function fakeRun() {
  const ref = (id: string) => t.tableInternals.billingRef(id);
  check("billing is live with the fake Stripe (RN_BILLING=1 and a key)", plan.billingLive());

  /* ---------- refused deliveries first: nothing may change ---------- */
  console.log("\nSignatures");
  const before = JSON.stringify((await t.loadState()).billing ?? null);
  const probe = evt("checkout.session.completed", { id: "cs_x", mode: "payment", client_reference_id: ref("m_tu"), metadata: { ref: ref("m_tu"), kind: "topup" }, payment_status: "paid", amount_total: 1900 });
  const wrong = await hook(probe, { secret: "whsec_someone_else" });
  const old = await hook(probe, { ts: nowS() - 3600 });
  const none = await hook(probe, { header: null });
  const tampered = await hook(probe, { raw: JSON.stringify(probe).replace('"amount_total":1900', '"amount_total":1') });
  const garbage = await hook(probe, { header: "t=abc,v1=nothex" });
  eq("a wrong secret, an hour-old timestamp, no header, a changed body, a garbled header: each 400", [wrong.status, old.status, none.status, tampered.status, garbage.status], [400, 400, 400, 400, 400]);
  eq("and the refusals say which", [wrong.body.error, old.body.error, none.body.error, tampered.body.error], ["Signature bad.", "Signature old.", "Signature missing.", "Signature bad."]);
  check("nothing changed: no billing, no credits", JSON.stringify((await t.loadState()).billing ?? null) === before && (await ledgerOf("m_tu")).length === 0);

  /* ---------- Pro monthly: the whole life of a subscription ---------- */
  console.log("\nPro monthly: checkout, paid, renewed, a failed payment, cancel, ended");
  const pm0 = await me("m_pm");
  eq("before: Free", [pm0.plan?.name, pm0.plan?.tier], ["free", "free"]);
  const ck = await billing("m_pm", { op: "checkout", interval: "month", tier: "pro" });
  const f = lastSession();
  check("the route answers with Stripe's Checkout address", ck.status === 200 && /^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_e2e_\d+$/.test(ck.url ?? ""), ck);
  eq(
    "Checkout is asked for Pro monthly: subscription mode, the price, the member's opaque ref (never their id), back to Home",
    [f.get("mode"), f.get("line_items[0][price]"), f.get("line_items[0][quantity]"), f.get("client_reference_id") === ref("m_pm"), f.get("metadata[tier]"), f.get("metadata[interval]"), f.get("subscription_data[metadata][ref]") === ref("m_pm"), f.get("customer_email"), f.get("success_url"), f.get("allow_promotion_codes")],
    ["subscription", PRICES.STRIPE_PRICE_MONTH, "1", true, "pro", "month", true, "pam.monthly@example.com", `${BASE}/?paid=1&plan=pro`, "true"],
  );
  check("the member's id never goes to Stripe", ![...f.values()].some((v) => v.includes("m_pm")));
  eq("nothing changes until Stripe says it was paid", (await me("m_pm")).plan?.name, "free");
  const p1 = nowS();
  const p1End = monthsAfter(p1, 1);
  const c1 = await hook(evt("checkout.session.completed", completed(ck.url!, "cus_pm", "sub_pm", { amount_total: 5900 })));
  eq("checkout.session.completed: 200", c1.status, 200);
  const pmA = await me("m_pm");
  eq("Pro at once, monthly, subscribed", [pmA.plan?.name, pmA.plan?.tier, pmA.plan?.interval, pmA.plan?.subscribed], ["pro", "pro", "month", true]);
  const paidEv = evt("invoice.paid", invoice({ id: "in_pm1", customer: "cus_pm", sub: "sub_pm", ref: ref("m_pm"), tier: "pro", reason: "subscription_create", cents: 5900, start: p1, end: p1End, price: PRICES.STRIPE_PRICE_MONTH }));
  const credits0 = pmA.credits;
  eq("invoice.paid: 200", (await hook(paidEv)).status, 200);
  const pmB = await me("m_pm");
  eq(`the month's ${R.PRO_CREDITS} Pro credits land once, Pro runs to the invoice's period end`, [pmB.credits - credits0, near(pmB.plan!.proUntil, p1End)], [R.PRO_CREDITS, true]);
  const dup = await hook(paidEv);
  const redelivered = await hook({ ...paidEv, id: "evt_e2e_pm1_again" });
  eq("the same delivery again, and the same invoice under a new event id: 200, nothing more", [dup.status, dup.body.why, redelivered.status, (await me("m_pm")).credits - credits0], [200, "duplicate", 200, R.PRO_CREDITS]);
  eq("one ledger row for the grant", (await ledgerOf("m_pm")).filter((l) => l.reason === "plan").length, 1);
  // Access: Pro opens everything (open data), the paid company too.
  const st = await t.loadState();
  eq("access: open while paid, free once the renewal had its days and no payment came", [t.tableInternals.accessFor(st, "m_pm", Date.now()), t.tableInternals.accessFor(st, "m_pm", (p1End + 5 * 86400) * 1000) === "open"], ["open", false]);

  // The renewal fails first, then goes through.
  const p2End = monthsAfter(p1End, 1);
  const fail = evt("invoice.payment_failed", { ...invoice({ id: "in_pm2", customer: "cus_pm", sub: "sub_pm", ref: ref("m_pm"), tier: "pro", reason: "subscription_cycle", cents: 5900, start: p1End, end: p2End, price: PRICES.STRIPE_PRICE_MONTH }), status: "open", amount_paid: 0 });
  eq("invoice.payment_failed: 200", (await hook(fail)).status, 200);
  const pmF = await recOf("m_pm");
  check("past due: the failure is kept, the plan holds while Stripe retries", pmF?.subStatus === "past_due" && !!pmF.payFailedAt && plan.planOf(pmF, (p1End + 86400) * 1000) === "pro", pmF);
  check("past the retries' hold (62 days) it is Free", plan.planOf(pmF, (p1End + 63 * 86400) * 1000) === "free");
  eq("the same failure again: nothing new", (await hook(fail)).body.why, "duplicate");
  const renew = evt("invoice.paid", invoice({ id: "in_pm2", customer: "cus_pm", sub: "sub_pm", ref: ref("m_pm"), tier: "pro", reason: "subscription_cycle", cents: 5900, start: p1End, end: p2End, price: PRICES.STRIPE_PRICE_MONTH }));
  await hook(renew);
  const pmR = await recOf("m_pm");
  check("the retry paid: good standing again, Pro to the next period's end", pmR?.subStatus === "active" && !pmR.payFailedAt && near(pmR.proUntil, p2End), pmR);
  // The renewal's credits are granted when the member's month comes round (the grant ref is per invoice).
  const grants = (await ledgerOf("m_pm")).filter((l) => l.reason === "plan");
  eq("the renewal grants the next month's credits once (one per invoice)", grants.map((g) => g.ref), ["plan.in_pm1.0", "plan.in_pm2.0"]);

  // Cancel from Plan and billing: at Stripe at the period's end, then Stripe's update, then the end.
  reqs.length = 0;
  const cn = await billing("m_pm", { op: "cancel" });
  const cnReq = reqs.find((r) => r.path === "/v1/subscriptions/sub_pm" && r.method === "POST");
  check("cancel: Stripe is told cancel_at_period_end=true, the member keeps Pro to the end", cn.status === 200 && cnReq?.form.get("cancel_at_period_end") === "true" && /Cancelled/.test(cn.message ?? ""), { cn, form: cnReq && [...cnReq.form] });
  await hook(evt("customer.subscription.updated", sub({ id: "sub_pm", customer: "cus_pm", ref: ref("m_pm"), tier: "pro", price: PRICES.STRIPE_PRICE_MONTH, interval: "month", status: "active", end: p2End, cancelAtEnd: true })));
  const pmC = await me("m_pm");
  eq("customer.subscription.updated (cancel at the end): still Pro, ending on the period's end", [pmC.plan?.name, near(pmC.plan!.cancelAt, p2End)], ["pro", true]);
  const del = evt("customer.subscription.deleted", { ...sub({ id: "sub_pm", customer: "cus_pm", ref: ref("m_pm"), tier: "pro", price: PRICES.STRIPE_PRICE_MONTH, interval: "month", status: "canceled", end: p2End }), ended_at: p2End });
  eq("customer.subscription.deleted: 200", (await hook(del)).status, 200);
  const pmD = await recOf("m_pm");
  check("ended: no subscription, Pro to the paid end, then Free, counted as churn", !pmD?.subscriptionId && pmD?.subStatus === "canceled" && plan.planOf(pmD, (p2End - 60) * 1000) === "pro" && plan.planOf(pmD, (p2End + 10) * 1000) === "free" && (await t.loadState()).billing!.ended.some((e) => e.memberId === "m_pm"), pmD);
  eq("the deletion again: nothing new", (await hook(del)).body.why, "duplicate");
  check("credits stay with the member after the plan ends (nothing is taken back)", (await me("m_pm")).credits === pmB.credits + R.PRO_CREDITS);

  /* ---------- Pro yearly ---------- */
  console.log("\nPro yearly");
  const cy = await billing("m_py", { op: "checkout", interval: "year" });
  eq("Checkout for Pro yearly: the yearly price", [cy.status, lastSession().get("line_items[0][price]"), lastSession().get("metadata[interval]")], [200, PRICES.STRIPE_PRICE_YEAR, "year"]);
  await hook(evt("checkout.session.completed", completed(cy.url!, "cus_py", "sub_py", { amount_total: 59000 })));
  const y0 = nowS();
  const yEnd = monthsAfter(y0, 12);
  const py0 = (await me("m_py")).credits;
  await hook(evt("invoice.paid", invoice({ id: "in_py1", customer: "cus_py", sub: "sub_py", ref: ref("m_py"), tier: "pro", reason: "subscription_create", cents: 59000, start: y0, end: yEnd, price: PRICES.STRIPE_PRICE_YEAR })));
  const pyA = await me("m_py");
  eq("Pro, yearly, to the year's end, this month's credits now", [pyA.plan?.name, pyA.plan?.interval, near(pyA.plan!.proUntil, yEnd), pyA.credits - py0], ["pro", "year", true, R.PRO_CREDITS]);
  check("a yearly plan's later months grant again, once each (dueGrantRef by month)", R.dueGrantRef(await recOf("m_py"), Date.now() + 40 * DAY) === "plan.in_py1.1" && R.dueGrantRef(await recOf("m_py"), Date.now() + 70 * DAY) === "plan.in_py1.2");

  /* ---------- Ultra and the proposal pack while they are coming soon ---------- */
  // As the server's flags have them (lib/soon.ts): off, as production runs, nothing here can be bought. Checked first, then
  // the Ultra and pack sections below run as built (RN_ULTRA and RN_PROPOSALS on) and the flags are put back after them.
  const So = await import("../lib/soon.ts");
  const flagsWere = { u: process.env.RN_ULTRA, p: process.env.RN_PROPOSALS, h: process.env.RN_CLOSE_HIDDEN };
  if (So.closeHiddenOn()) {
    console.log("\nUltra coming soon (RN_ULTRA off, as production runs)");
    const before = reqs.length;
    const no = await billing("m_cm", { op: "checkout", interval: "month", tier: "close" });
    check("Checkout for Ultra is refused, pointing to Pro, and nothing reaches Stripe", no.status === 400 && /Ultra is coming soon/.test(no.error ?? "") && /Pro has everything/.test(no.error ?? "") && !reqs.slice(before).some((r) => r.path === "/v1/checkout/sessions"), no);
    const noY = await billing("m_cy", { op: "checkout", interval: "year", tier: "close" });
    check("yearly too", noY.status === 400 && /Ultra is coming soon/.test(noY.error ?? ""), noY);
  }
  if (So.soonList().includes("proposals")) {
    console.log("\nProposals coming soon (RN_PROPOSALS off, as production runs)");
    const no = await billing("m_cm", { op: "aipack" });
    check("the proposal pack isn't sold, said plainly", no.status === 400 && /Proposals are coming soon/.test(no.error ?? ""), no);
  }
  process.env.RN_ULTRA = "on";
  process.env.RN_PROPOSALS = "on";
  delete process.env.RN_CLOSE_HIDDEN;

  /* ---------- Close monthly, then the proposal pack ---------- */
  console.log("\nClose monthly, then the proposal pack (10 more proposals for $15)");
  const noPack = await billing("m_cm", { op: "aipack" });
  check("on Free the pack isn't sold (Close or the trial only)", noPack.status === 400 && !!noPack.error, noPack);
  const cc = await billing("m_cm", { op: "checkout", interval: "month", tier: "close" });
  eq("Checkout for Close monthly: Close's price, tier close", [cc.status, lastSession().get("line_items[0][price]"), lastSession().get("metadata[tier]"), lastSession().get("subscription_data[metadata][tier]"), lastSession().get("success_url")], [200, PRICES.STRIPE_PRICE_CLOSE_MONTH, "close", "close", `${BASE}/?paid=1&plan=close`]);
  await hook(evt("checkout.session.completed", completed(cc.url!, "cus_cm", "sub_cm", { amount_total: 7900 })));
  const c0 = nowS();
  await hook(evt("invoice.paid", invoice({ id: "in_cm1", customer: "cus_cm", sub: "sub_cm", ref: ref("m_cm"), tier: "close", reason: "subscription_create", cents: 7900, start: c0, end: c0 + 30 * 86400, price: PRICES.STRIPE_PRICE_CLOSE_MONTH })));
  const cmA = await me("m_cm");
  eq("Close: plan pro (paid), tier close, Close's features open", [cmA.plan?.name, cmA.plan?.tier, cmA.plan?.canClose], ["pro", "close", true]);
  const pk = await billing("m_cm", { op: "aipack" });
  const pf = lastSession();
  eq("Checkout for the pack: one-time payment, the pack's price, kind aipack, back to billing", [pk.status, pf.get("mode"), pf.get("line_items[0][price_data][unit_amount]"), pf.get("metadata[kind]"), pf.get("customer"), pf.get("success_url")], [200, "payment", "1500", "aipack", "cus_cm", `${BASE}/?p=billing&aipack=1`]);
  const packEv = evt("checkout.session.completed", completed(pk.url!, "cus_cm", null, { amount_total: 1500 }));
  await hook(packEv);
  const packs = () => t.loadState().then((s) => ({ packs: (s.billing?.aiPacks ?? []).filter((x) => x.memberId === "m_cm").length, pay: (s.billing?.payments ?? []).filter((x) => x.memberId === "m_cm" && x.kind === "aipack").length }));
  eq("paid: the pack is recorded and paid for, once", await packs(), { packs: 1, pay: 1 });
  await hook(packEv);
  await hook({ ...packEv, id: "evt_e2e_pack_again" });
  eq("delivered twice more (same event, new event id): still one pack", await packs(), { packs: 1, pay: 1 });
  const props = await t.loadState().then((s) => ({ pack: s.aiUsage?.m_cm?.propPack ?? 0, cents: (s.billing?.payments ?? []).find((x) => x.memberId === "m_cm" && x.kind === "aipack")?.cents }));
  eq("the pack is $15 and gives 10 proposals, once", props, { pack: 10, cents: 1500 });
  const unpaidPack = evt("checkout.session.completed", { ...completed(pk.url!, "cus_cm", null), id: "cs_unpaid_pack", payment_status: "unpaid" });
  eq("a pack session that isn't paid grants nothing", [(await hook(unpaidPack)).body.why, await packs()], ["unpaid", { packs: 1, pay: 1 }]);

  /* ---------- Close yearly, then down to Pro ---------- */
  console.log("\nClose yearly, then down to Pro");
  const ccy = await billing("m_cy", { op: "checkout", interval: "year", tier: "close" });
  eq("Checkout for Close yearly", [ccy.status, lastSession().get("line_items[0][price]"), lastSession().get("metadata[interval]")], [200, PRICES.STRIPE_PRICE_CLOSE_YEAR, "year"]);
  await hook(evt("checkout.session.completed", completed(ccy.url!, "cus_cy", "sub_cy", { amount_total: 79000 })));
  const k0 = nowS();
  await hook(evt("invoice.paid", invoice({ id: "in_cy1", customer: "cus_cy", sub: "sub_cy", ref: ref("m_cy"), tier: "close", reason: "subscription_create", cents: 79000, start: k0, end: k0 + 365 * 86400, price: PRICES.STRIPE_PRICE_CLOSE_YEAR })));
  eq("Close, yearly", [(await me("m_cy")).plan?.tier, (await me("m_cy")).plan?.interval], ["close", "year"]);
  reqs.length = 0;
  const down = await billing("m_cy", { op: "tier", tier: "pro" });
  const downReq = reqs.find((r) => r.method === "POST" && r.path === "/v1/subscriptions/sub_cy");
  eq("moving to Pro: the subscription's item takes Pro's yearly price, credited to the next invoice", [down.status, downReq?.form.get("items[0][price]"), downReq?.form.get("proration_behavior")], [200, PRICES.STRIPE_PRICE_YEAR, "create_prorations"]);
  await hook(evt("customer.subscription.updated", sub({ id: "sub_cy", customer: "cus_cy", ref: ref("m_cy"), tier: "pro", price: PRICES.STRIPE_PRICE_YEAR, interval: "year", status: "active", end: k0 + 365 * 86400 })));
  eq("Stripe's update agrees: tier pro", [(await me("m_cy")).plan?.tier, (await recOf("m_cy"))?.tier], ["pro", "pro"]);
  // And a change made in Stripe's portal (no metadata change): the price alone says the tier.
  await hook(evt("customer.subscription.updated", { ...sub({ id: "sub_cy", customer: "cus_cy", ref: ref("m_cy"), tier: "pro", price: PRICES.STRIPE_PRICE_CLOSE_YEAR, interval: "year", status: "active", end: k0 + 365 * 86400 }) }));
  eq("a portal change back to Close's price: tier close from the price", (await recOf("m_cy"))?.tier, "close");

  // Stripe's current invoice shape names the price only under pricing.price_details: the tier is read from it when the metadata has none.
  {
    const b = R.emptyBilling();
    b.members.m_x = { tier: "pro", subscriptionId: "sub_x", customerId: "cus_x", interval: "month" };
    const inv = invoice({ id: "in_x1", customer: "cus_x", sub: "sub_x", ref: "ref_x", tier: "", reason: "subscription_create", cents: 7900, start: nowS(), end: monthsAfter(nowS(), 1), price: PRICES.STRIPE_PRICE_CLOSE_MONTH });
    R.applyEvent(b, evt("invoice.paid", inv) as never, { nowMs: Date.now(), memberOf: () => "m_x", tierOf: S.tierOfPrice });
    eq("an invoice in Stripe's current shape (price under pricing.price_details) says the tier by its price", b.members.m_x.tier, "close");
  }

  /* ---------- the top-up ---------- */
  // The flags back as the server has them.
  for (const [k, v] of [["RN_ULTRA", flagsWere.u], ["RN_PROPOSALS", flagsWere.p], ["RN_CLOSE_HIDDEN", flagsWere.h]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }

  console.log("\nThe top-up");
  const tp = await billing("m_tu", { op: "topup" });
  const tf = lastSession();
  eq("Checkout for 50 credits: one-time, the top-up's price, kind topup, a new customer", [tp.status, tf.get("mode"), tf.get("line_items[0][price]"), tf.get("metadata[kind]"), tf.get("customer_creation"), tf.get("success_url")], [200, "payment", PRICES.STRIPE_PRICE_TOPUP, "topup", "always", `${BASE}/?p=billing&topup=1`]);
  const tu0 = (await me("m_tu")).credits;
  const topEv = evt("checkout.session.completed", completed(tp.url!, "cus_tu", null, { amount_total: 1900 }));
  await hook(topEv);
  eq(`paid: +${R.TOPUP_CREDITS} credits`, (await me("m_tu")).credits - tu0, R.TOPUP_CREDITS);
  await hook(topEv);
  await hook({ ...topEv, id: "evt_e2e_topup_again" });
  eq("delivered twice more: still once", (await me("m_tu")).credits - tu0, R.TOPUP_CREDITS);
  const unpaid = evt("checkout.session.completed", { ...completed(tp.url!, "cus_tu", null), id: "cs_unpaid_topup", payment_status: "unpaid" });
  eq("an unpaid top-up session (a delayed bank payment): no credits", [(await hook(unpaid)).body.why, (await me("m_tu")).credits - tu0], ["unpaid", R.TOPUP_CREDITS]);
  eq("the top-up doesn't change the plan", (await me("m_tu")).plan?.name, "free");

  /* ---------- no discount on its own ---------- */
  console.log("\nNo discount applied on its own: a code is typed at Stripe");
  for (const code of ["rn-survey10 ", "SOMETHING-ELSE"]) {
    await billing("m_sv", { op: "checkout", interval: "month", code });
    const sf = lastSession();
    eq(`a code sent with the request (${code.trim()}) is ignored: no discount, the box to type one at Stripe`, [sf.get("allow_promotion_codes"), [...sf.keys()].some((k) => k.startsWith("discounts"))], ["true", false]);
  }

  /* ---------- refunds and an immediate cancel ---------- */
  console.log("\nA refund, and a subscription ended at once");
  const rf = await billing("m_rf", { op: "checkout", interval: "month" });
  await hook(evt("checkout.session.completed", completed(rf.url!, "cus_rf", "sub_rf", { amount_total: 5900 })));
  const r0 = nowS();
  const rEnd = monthsAfter(r0, 1);
  await hook(evt("invoice.paid", invoice({ id: "in_rf1", customer: "cus_rf", sub: "sub_rf", ref: ref("m_rf"), tier: "pro", reason: "subscription_create", cents: 5900, start: r0, end: rEnd, price: PRICES.STRIPE_PRICE_MONTH })));
  const refund = await hook(evt("charge.refunded", { id: "ch_rf1", object: "charge", customer: "cus_rf", amount: 5900, amount_refunded: 5900, refunded: true }));
  eq("charge.refunded is acknowledged (200) and changes nothing by itself", [refund.status, refund.body.why, (await me("m_rf")).plan?.name], [200, "ignored", "pro"]);
  await hook(evt("customer.subscription.deleted", { ...sub({ id: "sub_rf", customer: "cus_rf", ref: ref("m_rf"), tier: "pro", price: PRICES.STRIPE_PRICE_MONTH, interval: "month", status: "canceled", end: rEnd }), ended_at: r0 + 60, canceled_at: r0 + 60 }));
  const rfD = await recOf("m_rf");
  // Owner's rule (scripts/test-billing.mts): an ended subscription keeps Pro to the end of what was paid for, even when ended at once.
  check("ended at once with a refund: no subscription, Free after the period that was paid for (the current rule)", !rfD?.subscriptionId && rfD?.subStatus === "canceled" && plan.planOf(rfD, Date.now()) === "pro" && plan.planOf(rfD, (rEnd + 10) * 1000) === "free", rfD);

  /* ---------- an event for nobody, an event we don't use ---------- */
  console.log("\nEvents that aren't ours");
  const nobody = await hook(evt("checkout.session.completed", { id: "cs_nobody", mode: "payment", client_reference_id: "ref_nobody", metadata: { ref: "ref_nobody", kind: "topup" }, payment_status: "paid", amount_total: 1900 }));
  const other = await hook(evt("customer.created", { id: "cus_other" }));
  eq("an unknown member and an unused event type: 200 (Stripe stops retrying), nothing changes", [nobody.status, nobody.body.why, other.status, other.body.why], [200, "unknown member", 200, "ignored"]);

  /* ---------- every Checkout: the box, never a discount ---------- */
  const all = [...sessions.values()];
  check(
    `every Checkout session asked for (${all.length}: subscriptions monthly and yearly, the top-up, the pack) has the promotion code box and no discount`,
    all.length >= 8 && all.some((f) => f.get("mode") === "payment") && all.some((f) => f.get("metadata[interval]") === "year") && all.every((f) => f.get("allow_promotion_codes") === "true" && ![...f.keys()].some((k) => k.startsWith("discounts"))),
    all.filter((f) => f.get("allow_promotion_codes") !== "true").map((f) => Object.fromEntries(f)),
  );
  check("no coupon or promotion code was looked up or made", !reqs.some((r) => /^\/v1\/(coupons|promotion_codes)/.test(r.path)));

  /* ---------- what never leaves ---------- */
  check("every call to Stripe carried the key, and the key never reaches a member's view", reqs.every((r) => r.auth === `Bearer ${FAKE_KEY}`) && !JSON.stringify(await t.buildView(TOK.m_cm)).includes(FAKE_KEY));
  const adminBilling = (await t.buildView(TOK.m_ad)).admin?.billing;
  check("Pilot metrics counts the payments (top-ups, packs, churn)", !!adminBilling && adminBilling.topups === 1 && adminBilling.churnMonth >= 2, adminBilling);
}

/* =====================================================================================
 * Real Stripe test mode (STRIPE_TEST_SECRET_KEY=sk_test_...)
 * ===================================================================================== */
async function realRun(key: string) {
  const API = "https://api.stripe.com/v1";
  const call = async (method: "GET" | "POST" | "DELETE", p: string, params: Record<string, string | number> = {}) => {
    const body = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    const r = await fetch(`${API}/${p}${method === "GET" && body ? `?${body}` : ""}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      body: method === "POST" ? body : undefined,
    });
    const j = (await r.json()) as Record<string, unknown>;
    if (!r.ok) throw new Error(`Stripe ${method} ${p.split("?")[0]}: ${r.status} ${(j.error as { message?: string })?.message ?? ""}`);
    return j;
  };
  const acct = await call("GET", "balance");
  if (acct.livemode !== false) throw new Error("the key is not in test mode");
  // The product and its six prices, made once and found again by lookup key.
  const WANT: [string, string, number, "month" | "year" | null][] = [
    ["STRIPE_PRICE_MONTH", "merlin_e2e_pro_month", 5900, "month"],
    ["STRIPE_PRICE_YEAR", "merlin_e2e_pro_year", 59000, "year"],
    ["STRIPE_PRICE_CLOSE_MONTH", "merlin_e2e_close_month", 7900, "month"],
    ["STRIPE_PRICE_CLOSE_YEAR", "merlin_e2e_close_year", 79000, "year"],
    ["STRIPE_PRICE_TOPUP", "merlin_e2e_topup", 1900, null],
  ];
  const found = (await call("GET", `prices?${WANT.map((w) => `lookup_keys[]=${w[1]}`).join("&")}&limit=10`)).data as { id: string; lookup_key: string }[];
  let product: string | null = null;
  const ids: Record<string, string> = {};
  for (const [env, lk, cents, interval] of WANT) {
    let p = found.find((x) => x.lookup_key === lk)?.id;
    if (!p) {
      product ??= (await call("POST", "products", { name: "Merlin E2E (test mode)" })).id as string;
      p = (await call("POST", "prices", { product, currency: "usd", unit_amount: cents, lookup_key: lk, ...(interval ? { "recurring[interval]": interval } : {}) })).id as string;
    }
    ids[env] = p;
  }
  Object.assign(process.env, { STRIPE_SECRET_KEY: key, ...ids });
  delete process.env.STRIPE_API_URL;
  const ref = (id: string) => t.tableInternals.billingRef(id);
  const created: string[] = [];
  try {
    console.log("\nReal Stripe test mode: a Checkout session for every price");
    const who = { ref: ref("m_r1"), email: "rita.real@example.com" };
    const urls = {
      proMonth: await S.checkoutPro(who, "month", BASE, null, "pro"),
      proYear: await S.checkoutPro(who, "year", BASE, null, "pro"),
      closeMonth: await S.checkoutPro(who, "month", BASE, null, "close"),
      closeYear: await S.checkoutPro(who, "year", BASE, null, "close"),
      topup: await S.checkoutTopup(who, BASE),
      aipack: await S.checkoutAiPack(who, BASE),
    };
    check("Stripe opened a Checkout page for each of the six", Object.values(urls).every((u) => /^https:\/\/checkout\.stripe\.com\//.test(u)), Object.keys(urls));
    const list = (await call("GET", "checkout/sessions", { limit: 20 })).data as { id: string; mode: string; metadata: Record<string, string>; url: string; allow_promotion_codes?: boolean | null; discounts?: unknown[] }[];
    const mine = list.filter((x) => x.metadata?.ref === ref("m_r1")).slice(0, 6).reverse();
    const priceOf = async (id: string) => (((await call("GET", `checkout/sessions/${id}/line_items`)).data as { price: { id: string } }[])[0]?.price.id);
    const got = await Promise.all(mine.slice(0, 5).map((x) => priceOf(x.id)));
    eq("each session holds the price it was opened for", got, [ids.STRIPE_PRICE_MONTH, ids.STRIPE_PRICE_YEAR, ids.STRIPE_PRICE_CLOSE_MONTH, ids.STRIPE_PRICE_CLOSE_YEAR, ids.STRIPE_PRICE_TOPUP]);
    const packAmount = mine[5] ? (((await call("GET", `checkout/sessions/${mine[5].id}/line_items`)).data as { price: { unit_amount: number } }[])[0]?.price.unit_amount) : null;
    eq("the proposal pack's session charges $15, from the price list", packAmount, 1500);
    check("every real session has the promotion code box and no discount", mine.length === 6 && mine.every((x) => x.allow_promotion_codes === true && !(x.discounts ?? []).length), mine.map((x) => [x.allow_promotion_codes, x.discounts]));

    console.log("\nReal Stripe test mode: a subscription's real events, through the webhook");
    const t0 = nowS() - 5;
    const cus = (await call("POST", "customers", { email: "rita.real@example.com", payment_method: "pm_card_visa", "invoice_settings[default_payment_method]": "pm_card_visa", "metadata[merlin_e2e]": 1 })).id as string;
    created.push(cus);
    const s1 = (await call("POST", "subscriptions", { customer: cus, "items[0][price]": ids.STRIPE_PRICE_MONTH, "metadata[ref]": ref("m_r1"), "metadata[tier]": "pro" })).id as string;
    /** Stripe's own events for this customer (their payloads as delivered), oldest first. */
    const eventsFor = async (types: string[], cust: string, tries = 10): Promise<Record<string, unknown>[]> => {
      for (let i = 0; i < tries; i++) {
        const evs = ((await call("GET", `events?${types.map((x) => `types[]=${x}`).join("&")}&created[gte]=${t0}&limit=100`)).data as { data: { object: { customer?: string } } }[]).filter((e) => e.data.object.customer === cust);
        if (evs.length >= types.length) return evs.reverse() as unknown as Record<string, unknown>[];
        await new Promise((d) => setTimeout(d, 1500));
      }
      throw new Error(`Stripe's events did not arrive: ${types.join(", ")}`);
    };
    const r1c0 = (await me("m_r1")).credits;
    for (const e of await eventsFor(["invoice.paid", "customer.subscription.created"], cus)) eq(`Stripe's ${e.type}: 200`, (await hook(e)).status, 200);
    const r1 = await me("m_r1");
    eq("from Stripe's real payloads: Pro, monthly, subscribed, the month's credits", [r1.plan?.name, r1.plan?.interval, r1.plan?.subscribed, r1.credits - r1c0], ["pro", "month", true, R.PRO_CREDITS]);
    await call("POST", `subscriptions/${s1}`, { cancel_at_period_end: "true" });
    for (const e of (await eventsFor(["customer.subscription.updated"], cus)).slice(-1)) await hook(e);
    check("Stripe's cancel-at-period-end update: cancelAt set", !!(await me("m_r1")).plan?.cancelAt);
    await call("DELETE", `subscriptions/${s1}`);
    for (const e of await eventsFor(["customer.subscription.deleted"], cus)) await hook(e);
    const r1d = await recOf("m_r1");
    check("Stripe's deletion: no subscription, Free after the paid period", !r1d?.subscriptionId && r1d?.subStatus === "canceled" && plan.planOf(r1d, Date.parse(r1d.proUntil!) + 1000) === "free", r1d);

    console.log("\nReal Stripe test mode: a payment that fails");
    const cus2 = (await call("POST", "customers", { email: "ross.real@example.com", payment_method: "pm_card_chargeCustomerFail", "invoice_settings[default_payment_method]": "pm_card_chargeCustomerFail", "metadata[merlin_e2e]": 1 })).id as string;
    created.push(cus2);
    await call("POST", "subscriptions", { customer: cus2, "items[0][price]": ids.STRIPE_PRICE_MONTH, "metadata[ref]": ref("m_r2"), "metadata[tier]": "pro", payment_behavior: "allow_incomplete" });
    for (const e of await eventsFor(["invoice.payment_failed"], cus2)) eq(`Stripe's ${e.type}: 200`, (await hook(e)).status, 200);
    const r2 = await recOf("m_r2");
    check("a first charge that fails: the failure is kept, and it never became Pro", !!r2?.payFailedAt && (await me("m_r2")).plan?.name !== "pro", r2);
  } finally {
    for (const c of created) await call("DELETE", `customers/${c}`).catch(() => null);
    Object.assign(process.env, FAKE_ENV);
  }
}

let code = 0;
try {
  await fakeRun();
  if (realKey) await realRun(realKey);
  else console.log("\nSKIP real Stripe test mode: set STRIPE_TEST_SECRET_KEY=sk_test_... to run it too.");
} catch (e) {
  // Never the key in the output, whatever the error says.
  check("the run ended cleanly", false, String((e as Error)?.stack ?? e).split(realKey || "\u0000").join("sk_test_***").slice(0, 800));
} finally {
  fake.close();
  rmSync(dir, { recursive: true, force: true });
}
code = failed ? 1 : 0;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(code);
