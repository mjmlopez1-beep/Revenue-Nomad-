/**
 * 500 names a month (lib/billing/lookPlus.ts, RN_LOOK_PLUS), end to end through the app's own routes, against a made-up Stripe on
 * 127.0.0.1 that keeps sessions and subscriptions and answers as Stripe does. Events are made up and signed here. Nothing leaves
 * the machine, and no Stripe key of this shell is read.
 *
 *   npx tsx scripts/test-look-plus.mts
 *
 *  - It is never the plan: no event about it starts, extends, changes, cancels or shows as Pro, and no event about Pro changes it.
 *  - Events late, twice and in every order end the same.
 *  - Two taps, two tabs or two servers never make two.
 *  - Pro ending, paused or gone and an account closed stop it, and nobody pays for a month they can't use.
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
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${(JSON.stringify(detail) ?? "undefined").slice(0, 700)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
type Obj = Record<string, unknown>;
const DAY = 86_400_000;

for (const k of Object.keys(process.env)) if (/^(STRIPE_|RN_|RESEND)/.test(k)) delete process.env[k];

const IDS = ["m_own", "m_mo", "m_yr", "m_tr", "m_fr", "m_fo", "m_cl", "m_tw", "m_pa", "m_ord"] as const;
const TOK = Object.fromEntries(IDS.map((id) => [id, `tok-look-${id}`]));
const dir = mkdtempSync(path.join(tmpdir(), "rn-look-plus-"));
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: new Date(Date.now() - 30 * DAY).toISOString(),
    members: IDS.map((id, n) => ({ id, name: `${["Olive", "Mona", "Yuri", "Tracy", "Fred", "Fern", "Clara", "Twila", "Paul", "Orla"][n]} Made${String.fromCharCode(97 + n)}`, email: `${id.slice(2)}@example.com`, title: "Fractional Leader", token: TOK[id] })),
    companies: [{ id: "c_x", fields: { name: "Madeup Works", website: "madeup.example", industry: "SaaS" } }],
    engagements: [],
    contacts: [],
  }),
);
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, seen: {}, profiles: Object.fromEntries(IDS.map((id) => [id, { function: "Sales", onboarded: true }])) }));

/* ---------- a made-up Stripe ---------- */
type Sub = { id: string; customer: string; status: string; metadata: Obj; cancel_at_period_end: boolean; end: number; price: string; interval: "month" | "year" };
type Session = { id: string; form: URLSearchParams; status: "open" | "complete" | "expired" };
const sessions = new Map<string, Session>();
const subs = new Map<string, Sub>();
const byKey = new Map<string, string>();
const invoices: { id: string; subscription: string; status: string; billing_reason: string }[] = [];
const reqs: { method: string; path: string; form: URLSearchParams }[] = [];
let down = false;
let seq = 0;
const urlOf = (id: string) => `https://checkout.stripe.com/c/pay/${id}`;
const fake = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    const u = new URL(req.url ?? "/", "http://x");
    const form = new URLSearchParams(req.method === "POST" ? body : u.search);
    const p = u.pathname.replace("/v1/", "");
    reqs.push({ method: req.method!, path: p, form });
    const json = (status: number, x: unknown) => ((res.statusCode = status), res.setHeader("content-type", "application/json"), res.end(JSON.stringify(x)));
    if (down) return json(500, { error: { message: "down" } });
    await new Promise((r) => setTimeout(r, 15));
    if (p === "checkout/sessions" && req.method === "POST") {
      const k = String(req.headers["idempotency-key"] ?? "");
      if (k && byKey.has(k)) {
        const had = byKey.get(k)!;
        if (sessions.get(had)!.form.toString() !== form.toString()) return json(400, { error: { message: "Keys for idempotent requests can only be used with the same parameters" } });
        return json(200, { id: had, url: urlOf(had) });
      }
      const id = `cs_${++seq}`;
      sessions.set(id, { id, form, status: "open" });
      if (k) byKey.set(k, id);
      return json(200, { id, url: urlOf(id) });
    }
    const cs = /^checkout\/sessions\/(\w+)(\/expire)?$/.exec(p);
    if (cs) {
      const s = sessions.get(cs[1]);
      if (!s) return json(404, { error: { message: "No such session" } });
      if (cs[2]) {
        if (s.status !== "open") return json(400, { error: { message: "Only open sessions can be expired" } });
        s.status = "expired";
      }
      return json(200, { id: s.id, status: s.status, url: s.status === "open" ? urlOf(s.id) : null });
    }
    if (p === "subscriptions") return json(200, { data: [...subs.values()].filter((x) => x.customer === form.get("customer")).map((x) => ({ id: x.id, status: x.status, metadata: x.metadata })) });
    const sb = /^subscriptions\/(\w+)$/.exec(p);
    if (sb) {
      const s = subs.get(sb[1]);
      if (!s) return json(404, { error: { message: "No such subscription" } });
      if (req.method === "DELETE") s.status = "canceled";
      if (form.has("cancel_at_period_end")) s.cancel_at_period_end = form.get("cancel_at_period_end") === "true";
      return json(200, { id: s.id, status: s.status });
    }
    if (p === "invoices") return json(200, { data: invoices.filter((x) => x.subscription === form.get("subscription")) });
    const iv = /^invoices\/(\w+)(?:\/(finalize|void))?$/.exec(p);
    if (iv) {
      const x = invoices.find((y) => y.id === iv[1])!;
      if (iv[2] === "finalize") x.status = "open";
      if (iv[2] === "void") {
        if (x.status !== "open") return json(400, { error: { message: "only finalized invoices can be voided" } });
        x.status = "void";
      }
      return json(200, { id: x.id });
    }
    if (p === "billing_portal/sessions") return json(200, { id: "bps_1", url: "https://billing.stripe.com/p/session/1" });
    if (p.startsWith("coupons")) return json(200, { id: "x" });
    return json(404, { error: { message: "no" } });
  });
});
await new Promise<void>((done) => fake.listen(0, "127.0.0.1", done));
const WHSEC = "whsec_made_up";
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_ADMIN_EMAILS: "own@example.com", RN_ID_SECRET: "look-plus",
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_API_URL: `http://127.0.0.1:${(fake.address() as { port: number }).port}`,
  STRIPE_PRICE_MONTH: "price_pro_m", STRIPE_PRICE_YEAR: "price_pro_y", STRIPE_PRICE_TOPUP: "price_topup",
});

const t = await import("../lib/table");
const { planOf } = await import("../lib/plan");
const R = await import("../lib/billing/rules");
const S = await import("../lib/billing/stripe");
const L = await import("../lib/billing/lookPlus");
const B = await import("../lib/billing/server");
const { namesMonth } = await import("../lib/visitors/plan");
const { NextRequest } = await import("next/server");
const billingRoute = await import("../app/api/billing/route");
const hookRoute = await import("../app/api/billing/webhook/route");
const BASE = "https://post.example.com";
const nowS = () => Math.floor(Date.now() / 1000);
const plus = (s: number, n: number) => Math.floor(Date.parse(R.addMonths(new Date(s * 1000).toISOString(), n)) / 1000);
const ref = (id: string) => t.tableInternals.billingRef(id);
const rec = async (id: string) => (await t.loadState()).billing?.members[id];
const me = async (id: string) => (await t.buildView(TOK[id])).me!;
const near = (iso: string | null | undefined, s: number) => !!iso && Math.abs(Date.parse(iso) / 1000 - s) < 90;

async function ask(id: string, op: string, extra: Obj = {}): Promise<{ status: number; url?: string; message?: string; error?: string }> {
  // The route's own limit on tries is not what is checked here: straight to the action, as the route calls it, past its first call.
  try {
    return { status: 200, ...(await B.billingAction(TOK[id], op as never, extra, BASE)) };
  } catch (e) {
    if (e instanceof t.ActionError) return { status: 400, error: e.message };
    throw e;
  }
}
let evN = 0;
const evt = (type: string, object: Obj, created = nowS()) => ({ id: `evt_${++evN}`, object: "event", type, created, data: { object } });
type Ev = ReturnType<typeof evt>;
async function hook(...evs: Ev[]) {
  let last: { status: number; body: Obj } = { status: 0, body: {} };
  for (const e of evs) {
    const raw = JSON.stringify(e);
    const res = await (hookRoute.POST as (r: unknown) => Promise<Response>)(new NextRequest(`${BASE}/api/billing/webhook`, { method: "POST", headers: { "stripe-signature": S.signFor(raw, WHSEC) }, body: raw }));
    last = { status: res.status, body: await res.json() };
  }
  return last;
}

/* what Stripe sends: `names` is the add-on, else Pro */
interface Who { id: string; sub: string; names?: boolean; start?: number; interval?: "month" | "year" }
const cus = (id: string) => `cus_${id}`;
const metaOf = (w: Who): Obj => (w.names ? { ref: ref(w.id), kind: "lookplus" } : { ref: ref(w.id), tier: "pro" });
const cents = (w: Who) => (w.names ? 3500 : w.interval === "year" ? 59000 : 5900);
const subObj = (w: Who, end: number, over: Obj = {}): Obj => ({ id: w.sub, object: "subscription", customer: cus(w.id), status: "active", cancel_at_period_end: false, cancel_at: null, metadata: metaOf(w), items: { data: [{ id: `si_${w.sub}`, current_period_end: end, price: { id: w.names ? "price_inline" : `price_pro_${w.interval === "year" ? "y" : "m"}`, recurring: { interval: w.interval ?? "month" } } }] }, ...over });
type Shape = "basil" | "older" | "oldest" | "bare";
const invObj = (w: Who, id: string, start: number, end: number, over: Obj = {}, shape: Shape = "basil"): Obj => ({
  id, object: "invoice", customer: cus(w.id), billing_reason: "subscription_cycle", amount_paid: cents(w), amount_due: cents(w), status: "paid",
  ...(shape === "basil" ? { parent: { type: "subscription_details", subscription_details: { subscription: w.sub, metadata: metaOf(w) } } } : shape === "older" ? { subscription: w.sub, subscription_details: { metadata: metaOf(w) } } : { subscription: w.sub }),
  lines: { data: [{ id: `il_${id}`, period: { start, end }, ...(shape === "oldest" ? { metadata: metaOf(w) } : {}), price: { id: w.names ? "price_inline" : "price_pro_m", recurring: { interval: w.interval ?? "month" } } }] }, ...over,
});
const sesObj = (w: Who, id: string, over: Obj = {}): Obj => ({ id, object: "checkout.session", mode: "subscription", client_reference_id: ref(w.id), metadata: { ...metaOf(w), ...(w.names ? {} : { interval: w.interval ?? "month" }) }, customer: cus(w.id), subscription: w.sub, payment_status: "paid", amount_total: cents(w), ...over });

/** Paying for Pro, as Stripe tells it. */
async function buyPro(id: string, interval: "month" | "year" = "month", sub = `sub_pro_${id}`) {
  const w: Who = { id, sub, interval };
  const s = nowS();
  const end = plus(s, interval === "year" ? 12 : 1);
  subs.set(sub, { id: sub, customer: cus(id), status: "active", metadata: metaOf(w), cancel_at_period_end: false, end, price: "", interval });
  await hook(evt("checkout.session.completed", sesObj(w, `cs_pro_${sub}`)), evt("invoice.paid", invObj(w, `in_${sub}_1`, s, end, { billing_reason: "subscription_create" })), evt("customer.subscription.created", subObj(w, end)));
  return { w, s, end };
}
/** The member pays the Checkout that is open: what Stripe then holds, and its events, not sent yet. */
function payNames(id: string, url: string, sub = `sub_n_${id}`) {
  const cs = sessions.get(url.split("/").pop()!)!;
  if (cs.status !== "open") throw new Error("not open");
  cs.status = "complete";
  const w: Who = { id, sub, names: true };
  const s = nowS();
  const end = plus(s, 1);
  subs.set(sub, { id: sub, customer: cus(id), status: "active", metadata: Object.fromEntries([...cs.form].filter(([k]) => k.startsWith("subscription_data[metadata]")).map(([k, v]) => [/\[(\w+)\]$/.exec(k)![1], v])), cancel_at_period_end: false, end, price: "", interval: "month" });
  return { w, s, end, done: evt("checkout.session.completed", sesObj(w, cs.id)), paid: evt("invoice.paid", invObj(w, `in_${sub}_1`, s, end, { billing_reason: "subscription_create" })), made: evt("customer.subscription.created", subObj(w, end)) };
}
/** Everything of a member's record but the add-on. */
const planPart = async (id: string) => JSON.stringify({ ...(await rec(id)), lookPlus: undefined });
const namesPart = async (id: string) => JSON.stringify((await rec(id))?.lookPlus ?? null);

async function run() {
  /* ---------- the rules alone: made-up events against one record ---------- */
  console.log("\nNever the plan: the rules, on made-up events");
  const T0 = Date.parse("2027-01-10T12:00:00Z");
  const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
  const w: Who = { id: "m_mo", sub: "sub_n", names: true };
  const proRec = () => ({ customerId: cus("m_mo"), subscriptionId: "sub_pro", tier: "pro" as const, interval: "year" as const, proUntil: "2027-11-02T00:00:00.000Z", paidSince: "2026-11-02T00:00:00.000Z", invoiceId: "in_pro", periodStart: "2026-11-02T00:00:00.000Z", cents: 59000, subStatus: "active", paidInvoices: ["in_pro"] });
  const memberOf = (b: InstanceType<typeof Object> & { members: Record<string, { customerId?: string; subscriptionId?: string }> }) => (o: { ref?: string | null; customer?: string | null; subscription?: string | null }) =>
    o.ref === ref("m_mo") ? "m_mo" : Object.entries(b.members).find(([, r]) => (o.subscription && r.subscriptionId === o.subscription) || (o.customer && r.customerId === o.customer))?.[0] ?? null;
  const fresh = (r: Obj = proRec()) => { const b = R.emptyBilling(); b.members.m_mo = r as never; return b; };
  const apply = (b: ReturnType<typeof R.emptyBilling>, e: Ev, nowMs = e.created * 1000 + 2000) => R.applyEvent(b, e as never, { nowMs, memberOf: memberOf(b as never), tierOf: S.tierOfPrice });
  const s1 = at("2027-01-10T12:00:00Z"), e1 = at("2027-02-10T12:00:00Z"), e2 = at("2027-03-10T12:00:00Z");
  const life: [string, Ev][] = [
    ["Checkout done", evt("checkout.session.completed", sesObj(w, "cs_n"), s1)],
    ["first invoice paid", evt("invoice.paid", invObj(w, "in_n1", s1, e1, { billing_reason: "subscription_create" }), s1 + 1)],
    ["subscription made", evt("customer.subscription.created", subObj(w, e1), s1)],
    ["renewal paid", evt("invoice.paid", invObj(w, "in_n2", e1, e2), e1 + 3600)],
    ["renewal failed", evt("invoice.payment_failed", invObj(w, "in_n3", e2, plus(e2, 1), { amount_paid: 0 }), e2 + 3600)],
    ["subscription past due", evt("customer.subscription.updated", subObj(w, plus(e2, 1), { status: "past_due" }), e2 + 3601)],
    ["set to end", evt("customer.subscription.updated", subObj(w, plus(e2, 1), { cancel_at_period_end: true }), e2 + 3700)],
    ["price changed at Stripe", evt("customer.subscription.updated", subObj(w, plus(e2, 1)), e2 + 3750)],
    ["over", evt("customer.subscription.deleted", subObj(w, plus(e2, 1), { status: "canceled" }), e2 + 3800)],
  ];
  for (const [name, e] of life) {
    const b = fresh();
    const o = apply(b, structuredClone(e));
    const { lookPlus: _l, ...rest } = b.members.m_mo;
    check(`${name}: nothing of Pro changes, no credits, no email about the plan, not counted as a Pro member lost`, JSON.stringify(rest) === JSON.stringify(proRec()) && !o.grants.length && !o.receipt && !o.payFailed && !b.ended.length, { rest, o, ended: b.ended });
    const f = fresh({ customerId: cus("m_mo") });
    apply(f, structuredClone(e));
    check(`${name}, for a member on Free: still Free, and no Pro subscription on them`, planOf(f.members.m_mo, e.created * 1000 + 5000) === "free" && !f.members.m_mo.subscriptionId && !f.members.m_mo.paidSince, f.members.m_mo);
  }
  for (const shape of ["basil", "older", "oldest", "bare"] as const) {
    const b = fresh();
    // The last one says nothing about itself: known by the subscription Merlin has on file.
    if (shape === "bare") apply(b, structuredClone(life[0][1]));
    apply(b, evt("invoice.paid", invObj(w, "in_s", s1, e1, {}, shape), s1 + 5));
    check(`an invoice in Stripe's ${shape} shape is told from Pro's`, b.members.m_mo.subscriptionId === "sub_pro" && b.members.m_mo.lookPlus?.subscriptionId === "sub_n" && b.payments.map((x) => x.kind).join() === "lookplus", b);
  }
  {
    const b = fresh();
    for (const [, e] of life.slice(0, 3)) apply(b, structuredClone(e));
    const was = JSON.stringify(b.members.m_mo.lookPlus);
    const p: Who = { id: "m_mo", sub: "sub_pro", interval: "year" };
    const pe = at("2027-11-02T00:00:00Z");
    for (const e of [
      evt("invoice.paid", invObj(p, "in_pro2", pe, plus(pe, 12)), pe + 3600), evt("invoice.payment_failed", invObj(p, "in_pro3", pe, plus(pe, 12)), pe + 4000), evt("customer.subscription.updated", subObj(p, pe, { cancel_at_period_end: true }), pe + 4100),
      evt("customer.subscription.updated", subObj(p, pe, { pause_collection: { resumes_at: pe + 999999 } }), pe + 4200), evt("customer.subscription.deleted", subObj(p, pe), pe + 4300), evt("checkout.session.completed", sesObj({ ...p, sub: "sub_pro9" }, "cs_9"), pe + 4400),
    ]) apply(b, e);
    check("no event about Pro changes a thing of the 500 names", JSON.stringify(b.members.m_mo.lookPlus) === was, { was, now: b.members.m_mo.lookPlus });
  }

  console.log("\nLate, twice and in any order");
  {
    // Bought, renewed once, the third payment failed and then went through, set to end: every order, and each one sent twice.
    const e3 = plus(e2, 1);
    const story = [
      life[0][1], life[1][1], life[2][1], life[3][1],
      evt("invoice.payment_failed", invObj(w, "in_n3", e2, e3, { amount_paid: 0 }), e2 + 3600),
      evt("customer.subscription.updated", subObj(w, e3, { status: "past_due" }), e2 + 3601),
      evt("invoice.paid", invObj(w, "in_n3", e2, e3), e2 + 90000),
      evt("customer.subscription.updated", subObj(w, e3), e2 + 90001),
      evt("customer.subscription.updated", subObj(w, e3, { cancel_at_period_end: true }), e2 + 95000),
    ];
    const want = { subscriptionId: "sub_n", status: "active", until: new Date(e3 * 1000).toISOString(), cancelAt: new Date(e3 * 1000).toISOString(), cents: 3500 };
    const of = (b: ReturnType<typeof R.emptyBilling>) => { const x = b.members.m_mo.lookPlus!; return { subscriptionId: x.subscriptionId, status: x.status, until: x.until, cancelAt: x.cancelAt, payFailedAt: x.payFailedAt, cents: x.cents }; };
    let bad: unknown = null;
    let n = 0;
    let r = 7;
    const rnd = () => ((r = (r * 48271) % 2147483647), r / 2147483647);
    for (let k = 0; k < 3000 && !bad; k++) {
      const order = story.flatMap((e) => (rnd() < 0.5 ? [e, e] : [e])).map((e) => [rnd(), e] as const).sort((a, b2) => a[0] - b2[0]).map((x) => x[1]);
      const b = fresh();
      for (const e of order) apply(b, structuredClone(e), (e2 + 100000) * 1000);
      n++;
      const { lookPlus: _l, ...rest } = b.members.m_mo;
      if (JSON.stringify(of(b)) !== JSON.stringify(want) || b.payments.length !== 3 || JSON.stringify(rest) !== JSON.stringify(proRec())) bad = { got: of(b), pays: b.payments.length, order: order.map((e) => `${e.type}@${e.created}`) };
    }
    check(`${n} random orders with repeats all end the same: paid to the third month's end, set to end, three payments, Pro as it was`, !bad, bad);
    const over = [...story, evt("customer.subscription.deleted", subObj(w, e3), e3)];
    bad = null;
    for (let k = 0; k < 3000 && !bad; k++) {
      const b = fresh();
      const order = over.map((e) => [rnd(), e] as const).sort((a, b2) => a[0] - b2[0]).map((x) => x[1]);
      for (const e of order) apply(b, structuredClone(e), (e3 + 60) * 1000);
      const x = b.members.m_mo.lookPlus!;
      if (x.subscriptionId || x.payFailedAt || L.lookPlusOn(b.members.m_mo, (e3 + 120) * 1000)) bad = { x, order: order.map((e) => `${e.type}@${e.created}`) };
    }
    check("with its end among them, in any order: it is over, and nothing late brings it back", !bad, bad);
  }
  {
    const on = (b: ReturnType<typeof R.emptyBilling>, s: number) => L.lookPlusOn(b.members.m_mo, s * 1000);
    const b = fresh();
    apply(b, structuredClone(life[0][1]));
    check("on the minute Checkout says paid, to a month from then", on(b, s1 + 3) && on(b, e1 - 60) && near(b.members.m_mo.lookPlus!.until, e1));
    apply(b, structuredClone(life[1][1]));
    check("the hour a renewal waits at Stripe, the names go on", on(b, e1 + 3000));
    const late = fresh();
    apply(late, structuredClone(life[0][1]), (s1 + 20 * 86400) * 1000);
    check("a Checkout event 20 days late still counts from the day it was paid", near(late.members.m_mo.lookPlus!.until, e1), late.members.m_mo.lookPlus);
    apply(b, structuredClone(evt("invoice.payment_failed", invObj(w, "in_n2", e1, e2, { amount_paid: 0 }), e1 + 3600)));
    check("a payment that failed: Pro's own names again at once, Pro as it was", !on(b, e1 + 3601) && planOf(b.members.m_mo, (e1 + 3601) * 1000) === "pro" && !b.members.m_mo.payFailedAt, b.members.m_mo);
    apply(b, structuredClone(life[3][1]));
    check("paid on the next try: 500 again", on(b, e1 + 9000));
    const unpaid = fresh();
    const o = apply(unpaid, evt("checkout.session.completed", sesObj(w, "cs_u", { payment_status: "unpaid" }), s1));
    check("a Checkout that isn't paid gives nothing", o.why === "unpaid" && !on(unpaid, s1 + 5));
    const inc = fresh();
    apply(inc, evt("customer.subscription.created", subObj(w, e1, { status: "incomplete" }), s1));
    apply(inc, evt("invoice.payment_failed", invObj(w, "in_n1", s1, e1, { billing_reason: "subscription_create", amount_paid: 0 }), s1 + 1));
    check("a first payment the card refused: nothing started, nothing to tell them", !on(inc, s1 + 5) && !inc.members.m_mo.lookPlus?.payFailedAt && !inc.members.m_mo.lookPlus?.subscriptionId, inc.members.m_mo.lookPlus);
    apply(inc, structuredClone(life[1][1]));
    check("and the next card pays: it starts", on(inc, s1 + 10));
    const two = fresh();
    for (const [, e] of life.slice(0, 3)) apply(two, structuredClone(e));
    const o2 = apply(two, evt("customer.subscription.created", subObj({ ...w, sub: "sub_n2" }, e1), s1 + 9));
    check("a second one beside a live one is never taken, and is said", !!o2.second && two.members.m_mo.lookPlus?.subscriptionId === "sub_n");
  }

  console.log("\nWhen Pro ends (the rule)");
  {
    const with_ = (pro: Obj, x: Obj = {}) => ({ ...proRec(), ...pro, lookPlus: { subscriptionId: "sub_n", status: "active", until: "2027-02-10T12:00:00.000Z", ...x } }) as never;
    const stop = (r: never, now = T0, closed = false) => L.lookPlusStop(r, now, closed);
    eq("Pro goes on: nothing", stop(with_({})), null);
    eq("Pro ends before the names' next month would: no more payments", stop(with_({ cancelAt: "2027-02-20T00:00:00.000Z" })), "end");
    eq("yearly Pro set to end months from now: the months that fit go on", stop(with_({ cancelAt: "2027-11-02T00:00:00.000Z" })), null);
    eq("until the one that doesn't fit", stop(with_({ cancelAt: "2027-11-02T00:00:00.000Z" }, { until: "2027-10-10T12:00:00.000Z" }), Date.parse("2027-09-20T00:00:00Z")), "end");
    eq("a pause counts as an end", stop(with_({ pausedFrom: "2027-02-01T00:00:00.000Z", pausedUntil: "2027-03-01T00:00:00.000Z" })), "end");
    eq("Pro over: ends too", stop(with_({ subscriptionId: undefined, subStatus: "canceled", proUntil: "2027-01-01T00:00:00.000Z", cancelAt: "2027-01-01T00:00:00.000Z" })), "end");
    eq("Pro over and the names' payment failed: now, so no card is tried again", stop(with_({ subscriptionId: undefined, subStatus: "canceled", proUntil: "2027-01-01T00:00:00.000Z" }, { payFailedAt: "2027-01-09T00:00:00.000Z", status: "past_due" })), "now");
    eq("the hour Pro's own renewal waits at Stripe is not an end", stop(with_({ proUntil: "2027-01-10T11:30:00.000Z" })), null);
    eq("Pro's retries: Pro holds, so the names do", stop(with_({ proUntil: "2027-01-05T00:00:00.000Z", subStatus: "past_due", payFailedAt: "2027-01-05T01:00:00.000Z" })), null);
    eq("an account closed", stop(with_({}), T0, true), "end");
    eq("set to end already: nothing more to do", stop(with_({ cancelAt: "2027-02-20T00:00:00.000Z" }, { cancelAt: "2027-02-10T12:00:00.000Z" })), null);
  }

  /* ---------- through the routes ---------- */
  console.log("\nWho may buy it");
  await buyPro("m_mo");
  await buyPro("m_own");
  await buyPro("m_yr", "year");
  const off = await ask("m_mo", "names");
  check("RN_LOOK_PLUS left out: off, said plainly, and no Checkout asked for", off.status === 400 && off.error === B.NAMES_OFF && !(await me("m_mo")).plan?.lookPlus && !sessions.size, off);
  process.env.RN_LOOK_PLUS = "owner";
  check("owner: the owner sees it, nobody else", !!(await me("m_own")).plan?.lookPlus?.sells && !(await me("m_mo")).plan?.lookPlus && (await ask("m_mo", "names")).error === B.NAMES_OFF);
  process.env.RN_LOOK_PLUS = "1";
  eq("1: a member who pays for Pro by the month or by the year", [(await me("m_mo")).plan?.lookPlus?.sells, (await me("m_yr")).plan?.lookPlus?.sells], [true, true]);
  eq("on Free: Pro first, by the button and by the server", [(await me("m_fr")).plan?.lookPlus ?? null, (await ask("m_fr", "names")).error], [null, B.NAMES_NEED_PRO]);
  await t.tableInternals.mutate((s: never) => void (((s as { billing: { members: Obj } }).billing.members.m_tr = { trialStartedAt: new Date().toISOString(), trialEndsAt: new Date(Date.now() + 9 * DAY).toISOString() })));
  eq("on the trial: Pro first too", [(await me("m_tr")).plan?.lookPlus ?? null, (await ask("m_tr", "names")).error], [null, B.NAMES_NEED_PRO]);
  const res = await (billingRoute.POST as (r: unknown) => Promise<Response>)(new NextRequest(`${BASE}/api/billing`, { method: "POST", headers: { cookie: `rn_table=${TOK.m_yr}`, origin: BASE }, body: JSON.stringify({ op: "names" }) }));
  const viaRoute = (await res.json()) as { url?: string };
  check("the page's own route answers with Stripe's address", res.status === 200 && viaRoute.url?.startsWith("https://checkout.stripe.com/") === true, viaRoute);

  console.log("\nCheckout");
  const before = sessions.size;
  const tabs = await Promise.all([ask("m_mo", "names"), ask("m_mo", "names"), ask("m_mo", "names")]);
  eq("three taps at once: one Checkout", [new Set(tabs.map((x) => x.url)).size, sessions.size - before], [1, 1]);
  eq("asked again later, another tab: the same one", [(await ask("m_mo", "names")).url === tabs[0].url, sessions.size - before], [true, 1]);
  const f = sessions.get(tabs[0].url!.split("/").pop()!)!.form;
  eq("$35 a month, the price sent with it, on their own customer, marked on the session and the subscription", ["mode", "line_items[0][price_data][unit_amount]", "line_items[0][price_data][currency]", "line_items[0][price_data][recurring][interval]", "customer", "metadata[kind]", "subscription_data[metadata][kind]"].map((k) => f.get(k)), ["subscription", "3500", "usd", "month", cus("m_mo"), "lookplus", "lookplus"]);
  eq("Stripe's page says what it is: the name and one plain line", ["name", "description"].map((k) => f.get(`line_items[0][price_data][product_data][${k}]`)), ["Visitors+", "Identify up to 500 companies a month in Merlin."]);
  check("no price from the dashboard, no coupon, no promotion code box, no trial, no tier", ![...f.keys()].some((k) => /\[price\]$|discounts|promotion|trial|tier/.test(k)), [...f.keys()]);
  check("the member's id is never sent", ![...f.values()].some((v) => v.includes("m_mo") && v !== cus("m_mo")));
  {
    // Another server, which has not heard of the first one's Checkout: Stripe's own key makes them one.
    const who = { ref: ref("m_mo"), email: "", customerId: cus("m_mo") };
    const again = await S.checkoutLookPlus(who, BASE, null);
    eq("two servers at once: one Checkout", again.url, tabs[0].url);
  }
  await t.tableInternals.mutate((s: never) => void ((s as { billing: { members: Record<string, Obj> } }).billing.members.m_fo = { founding: { at: new Date().toISOString() } }));
  await buyPro("m_fo");
  const fo = await ask("m_fo", "names");
  check("a founding member pays the same $35: their price is Pro's alone", ![...sessions.get(fo.url!.split("/").pop()!)!.form.keys()].some((k) => k.startsWith("discounts")) && (await me("m_fo")).plan?.founding === true);

  console.log("\nPaid, renewed, failed, cancelled");
  const mo0 = await planPart("m_mo");
  const adm0 = (await t.buildView(TOK.m_own)).admin?.billing;
  const credits0 = (await me("m_mo")).credits;
  const buy = payNames("m_mo", tabs[0].url!);
  eq("paid at Stripe, its news not here yet: asked again, no second Checkout", [(await ask("m_mo", "names")).error, sessions.size - before], [B.NAMES_HAVE, 2]);
  await hook(buy.done);
  let v = (await me("m_mo")).plan!;
  eq("names a month, by the one function that says so: 500 with Pro's own among them", namesMonth(await t.loadState(), "m_mo"), 500);
  eq("on the minute it is confirmed", [v.lookPlus?.state, v.lookPlus?.names, v.lookPlus?.price, near(v.lookPlus?.at, buy.end), v.lookPlus?.sells], ["on", 500, 35, true, false]);
  await hook(buy.paid, buy.made, { ...buy.paid, id: "evt_again" }, buy.done);
  check("Pro is as it was: its dates, its status, its tier, no credits", (await planPart("m_mo")) === mo0 && (await me("m_mo")).credits === credits0, { was: mo0, now: await planPart("m_mo") });
  eq("its card says Pro monthly, not cancelled", [v.name, v.interval, v.cancelAt, v.paidTier], ["pro", "month", null, "pro"]);
  const adm1 = (await t.buildView(TOK.m_own)).admin?.billing;
  eq("admin: Pro's members, money and churn unchanged; the names on a line of their own; the payment in what was paid", [adm1?.pro === adm0?.pro, adm1?.mrrCents === adm0?.mrrCents, adm1?.churnMonth === adm0?.churnMonth, adm1?.names, adm1!.paidMonthCents - adm0!.paidMonthCents], [true, true, true, { n: 1, mrrCents: 3500 }, 3500]);
  eq("a member who has it can't buy it again", (await ask("m_mo", "names")).error, B.NAMES_HAVE);

  const c = await ask("m_mo", "namesCancel");
  v = (await me("m_mo")).plan!;
  check("Cancel: set to end at Stripe, kept to the end of the month, Pro untouched", subs.get("sub_n_m_mo")!.cancel_at_period_end && !subs.get("sub_pro_m_mo")!.cancel_at_period_end && v.lookPlus?.state === "ending" && near(v.lookPlus.at, buy.end) && !v.cancelAt && /^Cancelled\. Nothing more is charged for Visitors\+\.$/.test(c.message ?? ""), { c, v: v.lookPlus });
  check("Keep takes it back", (await ask("m_mo", "namesKeep")).status === 200 && !subs.get("sub_n_m_mo")!.cancel_at_period_end && (await me("m_mo")).plan?.lookPlus?.state === "on");
  const fail = evt("invoice.payment_failed", invObj(buy.w, "in_f", buy.end, plus(buy.end, 1), { amount_paid: 0 }), nowS() + 5);
  await hook(fail);
  v = (await me("m_mo")).plan!;
  check("a payment that failed says so on its own row, and Pro's card and banner say nothing", v.lookPlus?.state === "failed" && !v.payFailed && v.name === "pro" && (await planPart("m_mo")) === mo0, v.lookPlus);
  {
    // Pro renewed meanwhile, so what is asked is about the names alone: the month that was paid runs out, and the hour of grace is not for this.
    const s = structuredClone(await t.loadState());
    s.billing!.members.m_mo.proUntil = new Date(plus(buy.end, 2) * 1000).toISOString();
    eq("the names already paid for last their month, then it is Pro's own 75 again", [namesMonth(s, "m_mo", buy.end * 1000 - 1000), namesMonth(s, "m_mo", buy.end * 1000 + 1000)], [500, 75]);
  }
  const c2 = await ask("m_mo", "namesCancel");
  check("cancelled while it failed: over at Stripe now, so the card isn't tried again", c2.status === 200 && subs.get("sub_n_m_mo")!.status === "canceled" && subs.get("sub_pro_m_mo")!.status === "active", c2);
  await hook(evt("customer.subscription.deleted", subObj(buy.w, buy.end, { status: "canceled" })));
  check("not a Pro member lost", (await t.buildView(TOK.m_own)).admin?.billing?.churnMonth === adm0?.churnMonth && (await planPart("m_mo")) === mo0);
  await t.tableInternals.mutate((s: never) => void ((s as { billing: { members: Record<string, { lookPlus: Obj }> } }).billing.members.m_mo.lookPlus.until = new Date(Date.now() - 1000).toISOString()));
  const again = await ask("m_mo", "names");
  check("once it is over they can buy it again, on a new Checkout", !!again.url && again.url !== tabs[0].url, again);

  console.log("\nPro's own actions");
  // Pro's checkout after Pro ended, with the names still alive at Stripe: not taken for a plan.
  const yr = payNames("m_yr", viaRoute.url!);
  await hook(yr.done, yr.paid, yr.made);
  const names0 = await namesPart("m_yr");
  const pg = await ask("m_yr", "portal");
  check("the card and invoices page opens on the same customer", pg.status === 200 && !!pg.url);
  const yc = await ask("m_yr", "cancel");
  check("a yearly Pro set to end next year: the names go on, month by month", yc.status === 200 && (await namesPart("m_yr")) === names0 && !subs.get("sub_n_m_yr")!.cancel_at_period_end && !/Visitors/.test(yc.message ?? ""), yc);
  check("but it can't be kept past that: Keep Pro comes first", (await ask("m_yr", "namesCancel")).status === 200 && (await ask("m_yr", "namesKeep")).error === B.NAMES_PRO_ENDS && (await me("m_yr")).plan?.lookPlus?.keeps === false);
  // Refunded and ended at once in the dashboard.
  await hook(evt("charge.refunded", { id: "ch_1", customer: cus("m_yr"), amount_refunded: 59000, metadata: {} }));
  check("a refund says nothing about either", (await rec("m_yr"))?.subscriptionId === "sub_pro_m_yr" && !!(await rec("m_yr"))?.lookPlus?.subscriptionId);

  await buyPro("m_tw");
  const tw = payNames("m_tw", (await ask("m_tw", "names")).url!);
  await hook(tw.done, tw.paid, tw.made);
  const twc = await ask("m_tw", "cancel");
  check("monthly Pro cancelled: the names' next payment is cancelled with it, and the answer says when they end", subs.get("sub_n_m_tw")!.cancel_at_period_end && / Visitors\+ ends on /.test(twc.message ?? ""), twc);
  // Pro is over at Stripe; the member comes back.
  await t.tableInternals.mutate((s: never) => { const r = (s as { billing: { members: Record<string, Obj> } }).billing.members.m_tw; r.proUntil = r.cancelAt = new Date(Date.now() - 1000).toISOString(); });
  await hook(evt("customer.subscription.deleted", subObj({ id: "m_tw", sub: "sub_pro_m_tw" }, nowS())));
  subs.get("sub_pro_m_tw")!.status = "canceled";
  check("Pro over: Free, and no 500", (await me("m_tw")).plan?.name === "free" && !L.lookPlusOn(await rec("m_tw"), Date.now()) && !(await me("m_tw")).plan?.lookPlus);
  eq("no names a month on Free, whatever was paid beside it", namesMonth(await t.loadState(), "m_tw"), 0);
  const back = await ask("m_tw", "checkout", { interval: "month", tier: "pro" });
  check("Pro can be bought again while the names run out at Stripe: they are not a plan", !!back.url?.startsWith("https://checkout.stripe.com/"), back);

  await buyPro("m_pa");
  const paUrl = (await ask("m_pa", "names")).url!;
  await ask("m_pa", "cancel");
  eq("Pro cancelled with the names' payment page still open: the page is closed, so nobody pays for what can't be used", sessions.get(paUrl.split("/").pop()!)!.status, "expired");
  await ask("m_pa", "keep");
  const pa = payNames("m_pa", (await ask("m_pa", "names")).url!);
  await hook(pa.done, pa.paid, pa.made);
  const paused = await ask("m_pa", "pause");
  check("Pro paused: the same", subs.get("sub_n_m_pa")!.cancel_at_period_end && / Visitors\+ ends on /.test(paused.message ?? ""), paused);

  console.log("\nStripe can't be reached");
  await buyPro("m_ord");
  const od = payNames("m_ord", (await ask("m_ord", "names")).url!);
  await hook(od.done, od.paid, od.made);
  down = true;
  await hook(evt("customer.subscription.updated", subObj({ id: "m_ord", sub: "sub_pro_m_ord" }, plus(nowS(), 1), { cancel_at_period_end: true })));
  check("Pro set to end in Stripe's own page while Stripe answers nothing: not marked as done", !(await rec("m_ord"))?.lookPlus?.cancelAt && !!(await rec("m_ord"))?.cancelAt);
  const dn = await ask("m_fo", "names");
  check("and nobody is sold one unchecked", dn.status === 400 && !dn.url, dn);
  down = false;
  await B.sweep(undefined, BASE);
  check("the hourly round tries again and stops it", subs.get("sub_n_m_ord")!.cancel_at_period_end && !!(await rec("m_ord"))?.lookPlus?.cancelAt);

  console.log("\nClosing the account");
  await buyPro("m_cl");
  const cl = payNames("m_cl", (await ask("m_cl", "names")).url!);
  await hook(cl.done, cl.paid, cl.made);
  const { closeAccount } = await import("../lib/account");
  await closeAccount(TOK.m_cl, { origin: BASE });
  check("both stop at Stripe", subs.get("sub_n_m_cl")!.cancel_at_period_end && subs.get("sub_pro_m_cl")!.cancel_at_period_end);

  console.log("\nThe switch off again");
  delete process.env.RN_LOOK_PLUS;
  const kept = await me("m_ord");
  check("one that is paid for goes on, with its row and Cancel", kept.plan?.lookPlus?.state === "ending" && L.lookPlusOn(await rec("m_ord"), Date.now()));
  check("no Stripe id goes to the browser", !/sub_n|cs_\d|cus_/.test(JSON.stringify(kept)));
}
try {
  await run();
} catch (e) {
  failed++;
  console.log("FAIL  the run threw", e);
}
{
  // The Terms' own words (1.8) carry the numbers the server runs.
  const TV = await import("../app/terms/Terms");
  const { NAMES_MONTH_MAX } = await import("../lib/visitors/core");
  check("the Terms name the price and the companies the server gives", TV.VISITORS_PLUS_TERMS.includes(`up to ${L.LOOK_PLUS.names} company names a month in Visitors for $${L.LOOK_PLUS.price} a month. Pro's ${NAMES_MONTH_MAX.pro} names`));
  const at = Date.parse("2027-02-10T12:00:00Z");
  const rec = { subscriptionId: "sub", subStatus: "active", tier: "pro" as const, proUntil: new Date(at).toISOString(), lookPlus: { subscriptionId: "sub_l", status: "active", until: new Date(at).toISOString() } } as never;
  check("while both renewals are on their way, the names go on as long as Pro does", [0, 1, 25, 95].every((h) => planOf(rec, at + h * 3_600_000) === "pro" && L.lookPlusOn(rec, at + h * 3_600_000)) && !L.lookPlusOn(rec, at + 97 * 3_600_000));
  // Closed while the renewal of Visitors+ is on its way: that month isn't charged either.
  const l2 = { ...(rec as Obj), lookPlus: { subscriptionId: "sub_l", status: "active", until: new Date(at).toISOString() } } as never;
  check("the account closes in that hour: Visitors+ ends at once, and inside a paid month at its end", L.lookPlusStop(l2, at + 1800_000, true) === "now" && L.lookPlusStop(l2, at - 1800_000, true) === "end" && L.lookPlusStop(l2, at + 1800_000) === null);
  subs.set("sub_hour", { id: "sub_hour", customer: "cus_hour", status: "active", metadata: { kind: "look_plus" }, cancel_at_period_end: false, end: 0, price: "", interval: "month" });
  invoices.push({ id: "in_hour", subscription: "sub_hour", status: "draft", billing_reason: "subscription_cycle" });
  const ago = new Date(Date.now() - 1800_000).toISOString();
  await t.tableInternals.mutate((s: never) => {
    const st = s as { billing: { members: Obj }; closures?: Obj };
    st.billing.members.m_hour = { customerId: "cus_hour", tier: "pro", subStatus: "canceled", proUntil: ago, lookPlus: { subscriptionId: "sub_hour", status: "active", until: ago } };
    (st.closures ??= {}).m_hour = { at: ago, purgeAt: ago, by: "member", purgedAt: ago };
  });
  await B.syncLookPlus("m_hour");
  check("its invoice is voided at Stripe, never charged", subs.get("sub_hour")!.status === "canceled" && invoices[0].status === "void", invoices);
}
fake.close();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
