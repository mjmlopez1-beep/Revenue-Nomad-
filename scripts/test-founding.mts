/**
 * Checks of the founding member offer (owner, 2026-12-18; lib/billing/founding.ts):
 *
 *   npx tsx scripts/test-founding.mts
 *
 *  1. RN_FOUNDING off: a join carrying the founding mark is a normal join (no stamp, the 14-day trial), the button's
 *     op is refused, and /founding draws the normal landing page.
 *  2. RN_FOUNDING=1: a join through /founding stamps the account (PlanRecord.founding) and its trial is 21 days; a join
 *     without it is unchanged. Me.plan says founding only for a founding account.
 *  3. The coupon: made once at Stripe by its fixed id (GET 404, then POST with $30 off, repeating, 12 months, usd, an
 *     idempotency key), then found (GET 200, no POST), then not asked again in the same process.
 *  4. Checkout: a founding account's Pro monthly has the coupon, no promotion code box, and keeps trial_end; its yearly
 *     and Ultra have no discount; every non-founding checkout has no discount. The fake Stripe refuses a session with
 *     both, as Stripe does.
 *  5. /founding's button for a member: Free with no trial (stamped, the 21-day trial, checkout); in the trial (stamped,
 *     its end unchanged); Free after a trial (stamped, charged at once at the founding price); already on Pro (refused,
 *     not stamped).
 *  6. The webhook: a founding subscription is plain Pro.
 *  7. Where the price shows: the plan cards, Plan and billing and the trial emails say "$29 a month for your first 12
 *     months, then $59" for a founding account only.
 *  8. /founding's three states (visitor, member, already Pro), and the copy rules (CLAUDE.md): no em dash, Merlin never
 *     says "we", the owner's button wording, a short offer line.
 *  9. Admin: founding sign-ups and founding paid plans are counted (lib/adminPortal.ts).
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end. Every person in
 * them is made up. Nothing reaches Stripe: fetch is replaced, and the keys are made-up test strings.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

// The plans' and the page's components import their stylesheets: in this process a stylesheet is nothing.
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};

const DAY = 86_400_000;
const dir = mkdtempSync(path.join(tmpdir(), "rn-founding-"));
const now = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const seed = {
  builtAt: iso(now - 30 * DAY),
  members: [
    { id: "mem_fay", name: "Fay Freshstart", email: "fay.freshstart@example.com", title: "Fractional CMO", token: "tok-fay-0001" },
    { id: "mem_tia", name: "Tia Trialing", email: "tia.trialing@example.com", title: "Fractional CRO", token: "tok-tia-0001" },
    { id: "mem_fre", name: "Fred Freeplan", email: "fred.freeplan@example.com", title: "Fractional CFO", token: "tok-fre-0001" },
    { id: "mem_pam", name: "Pam Paidpro", email: "pam.paidpro@example.com", title: "Fractional COO", token: "tok-pam-0001" },
  ],
  companies: [{ id: "c_found", fields: { name: "Juniper Ledger", website: "juniper.example", industry: "Software", employees: "51–200" } }],
  engagements: [],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const at0 = iso(now);
const TIA_END = iso(now + 5 * DAY);
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: { mem_fay: at0, mem_tia: at0, mem_fre: at0, mem_pam: at0 },
    profiles: {
      mem_fay: { function: "Marketing", onboarded: true },
      mem_tia: { function: "Sales", onboarded: true },
      mem_fre: { function: "Finance", onboarded: true },
      mem_pam: { function: "Operations", onboarded: true },
    },
    billing: {
      members: {
        // Tia: in the trial, 5 days left. Fred: the trial ended, on Free. Pam: on paid Pro. Fay: no record (never had a trial).
        mem_tia: { trialStartedAt: iso(now - 9 * DAY), trialEndsAt: TIA_END },
        mem_fre: { trialStartedAt: iso(now - 30 * DAY), trialEndsAt: iso(now - 16 * DAY) },
        mem_pam: { paidSince: iso(now - 40 * DAY), proUntil: iso(now + 20 * DAY), tier: "pro", interval: "month", subscriptionId: "sub_pam", customerId: "cus_pam", subStatus: "active" },
      },
      events: [],
      payments: [],
      ended: [],
    },
  }),
);
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_SOON", "RN_CLOSE_HIDDEN", "RN_FOUNDING"]) delete process.env[k];
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_ADMIN_EMAILS: "ada.admin@example.com",
  // Ultra on sale here, so a founding account's Ultra checkout can be checked for no discount.
  RN_ULTRA: "on",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_madeup_not_a_key",
  STRIPE_WEBHOOK_SECRET: "whsec_madeup_test_secret",
  STRIPE_PRICE_MONTH: "price_month_test",
  STRIPE_PRICE_YEAR: "price_year_test",
  STRIPE_PRICE_CLOSE_MONTH: "price_close_month_test",
  STRIPE_PRICE_CLOSE_YEAR: "price_close_year_test",
  STRIPE_API_URL: "http://stripe.test",
});

/* The fake Stripe: checkout, subscriptions and the coupon. It refuses a session with a discount and the promotion code box, as Stripe does. */
type Call = { path: string; method: string; body: string; idem: string | null };
const calls: Call[] = [];
let couponMade: Record<string, string> | null = null;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const body = typeof init?.body === "string" ? init.body : "";
  if (url.startsWith("http://stripe.test/")) {
    const p = new URL(url).pathname;
    const method = init?.method ?? "GET";
    const idem = (init?.headers as Record<string, string> | undefined)?.["Idempotency-Key"] ?? null;
    calls.push({ path: p, method, body, idem });
    if (p === "/v1/checkout/sessions") {
      const f = new URLSearchParams(body);
      if ([...f.keys()].some((k) => k.startsWith("discounts")) && f.has("allow_promotion_codes")) return Response.json({ error: { message: "You may only specify one of these parameters: allow_promotion_codes, discounts." } }, { status: 400 });
      if (f.get("discounts[0][coupon]") && !couponMade) return Response.json({ error: { message: "No such coupon" } }, { status: 400 });
      return Response.json({ id: "cs_test_1", url: "https://checkout.stripe.test/c/cs_test_1" });
    }
    if (p === "/v1/coupons/merlin-founding-29" && method === "GET") return couponMade ? Response.json({ id: "merlin-founding-29", ...couponMade }) : Response.json({ error: { message: "No such coupon: 'merlin-founding-29'" } }, { status: 404 });
    if (p === "/v1/coupons" && method === "POST") {
      couponMade = Object.fromEntries(new URLSearchParams(body));
      return Response.json({ id: couponMade.id, object: "coupon" });
    }
    if (p === "/v1/subscriptions") return Response.json({ data: [] });
    return Response.json({ error: { message: "nope" } }, { status: 404 });
  }
  return new Response("{}", { status: 404 });
}) as typeof fetch;

const form = (b: string) => new URLSearchParams(b);
const lastCheckout = () => form([...calls].reverse().find((c) => c.path === "/v1/checkout/sessions")?.body ?? "");
const noDiscount = (f: URLSearchParams) => f.get("allow_promotion_codes") === "true" && ![...f.keys()].some((k) => k.startsWith("discounts"));
const foundingPrice = (f: URLSearchParams) => f.get("discounts[0][coupon]") === "merlin-founding-29" && !f.has("allow_promotion_codes") && [...f.keys()].filter((k) => k.startsWith("discounts")).length === 1;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

async function main() {
  const F = await import("../lib/billing/founding.ts");
  const R = await import("../lib/billing/rules.ts");
  const S = await import("../lib/billing/stripe.ts");
  const E = await import("../lib/billing/emails.ts");
  const t = await import("../lib/table.ts");
  const server = await import("../lib/billing/server.ts");
  const AP = await import("../lib/adminPortal.ts");
  const BASE = "https://post.example.com";
  R.showPlans({ closeHidden: false, soon: [] });

  /* ---------- the numbers ---------- */
  console.log("\nThe offer's numbers");
  check("21-day trial, $29 for 12 months, $30 off Pro monthly's $59, coupon merlin-founding-29", F.FOUNDING_TRIAL_DAYS === 21 && F.FOUNDING_PRICE === 29 && F.FOUNDING_MONTHS === 12 && F.FOUNDING_OFF_CENTS === 3000 && R.PRICES.month === 59 && F.FOUNDING_COUPON === "merlin-founding-29");
  check("startTrial: 21 days for a founding record, 14 for anyone else", Date.parse(R.startTrial({ founding: { at: at0 } }, now)!.trialEndsAt!) - now === 21 * DAY && Date.parse(R.startTrial(undefined, now)!.trialEndsAt!) - now === 14 * DAY);
  check("a trial already running keeps its end, founding or not", R.startTrial({ founding: { at: at0 }, trialStartedAt: at0, trialEndsAt: TIA_END }, now) === null);

  /* ---------- 1. the flag off ---------- */
  console.log("\nRN_FOUNDING off");
  check("off by default", !F.foundingOn());
  const off = await t.joinMember("Otto Offline", "otto.offline@example.com", undefined, "10.0.1.1", null, undefined, undefined, true);
  await t.perform(off.token, { type: "profile", function: "Sales", clientCount: "1", looking: true }, BASE);
  const offRec = (await t.loadState()).billing?.members[off.id];
  check("a join with the founding mark is a normal join: no stamp", !offRec?.founding, offRec);
  const offMe = (await t.buildView(off.token)).me!;
  check("its trial is the normal 14 days, and Me.plan says nothing founding", offMe.plan?.trialDaysLeft === 14 && !("founding" in (offMe.plan ?? {})), offMe.plan?.trialDaysLeft);
  let refusal = "";
  await server.billingAction("tok-fay-0001", "founding", {}, BASE).catch((e) => (refusal = (e as Error).message));
  check("the button's op is refused with plain words, and nobody is stamped", refusal === F.FOUNDING_ENDED && !(await t.loadState()).billing?.members.mem_fay?.founding, refusal);
  const pageSrc = readFileSync(path.join(process.cwd(), "app/founding/page.tsx"), "utf8");
  {
    // /founding is the root's own page (owner, 2026-12-19: "Just make it a clone of the homepage today"): the same Root and
    // ServerLanding as app/page.tsx, with one prop, founding, that is false while the offer is off (the plain homepage).
    const homeSrc = readFileSync(path.join(process.cwd(), "app/page.tsx"), "utf8");
    const sameBits = [/import Root from "\.\.?\/Root";/, /import ServerLanding from "\.\.?\/landing\/skin\/ServerLanding";/, /const start = rootStart\(sp, \(n\) => jar\.get\(n\)\?\.value\);/, /landing=\{start === "landing" \? <ServerLanding plans=\{\{ closeHidden: closeHiddenOn\(\), soon: soonList\(\) \}\}(?: invite=\{invite\})? \/> : undefined\}/];
    check("/founding draws the homepage itself: the same Root, rootStart and ServerLanding as app/page.tsx", sameBits.every((r) => r.test(pageSrc) && r.test(homeSrc)));
    check("its only difference is founding={founding}, from foundingOn() (off: the plain homepage, never a broken page)", /const founding = foundingOn\(\);/.test(pageSrc) && /founding=\{founding\}/.test(pageSrc) && !/founding/.test(homeSrc));
    check("no separate founding page UI is left (FoundingPage.tsx and founding.css are gone)", !existsSync(path.join(process.cwd(), "app/founding/FoundingPage.tsx")) && !existsSync(path.join(process.cwd(), "app/founding/founding.css")));
    const rootSrc = readFileSync(path.join(process.cwd(), "app/Root.tsx"), "utf8");
    check("Root passes founding to the landing page on both paths", (rootSrc.match(/<Land [^>]*founding=\{founding\}/g) ?? []).length === 2);
  }

  /* ---------- 2. the flag on: joining ---------- */
  console.log("\nRN_FOUNDING=1: joining");
  process.env.RN_FOUNDING = "1";
  check("on with RN_FOUNDING=1, and only with 1", F.foundingOn() && ((process.env.RN_FOUNDING = "yes"), !F.foundingOn()) && ((process.env.RN_FOUNDING = "1"), F.foundingOn()));
  const fio = await t.joinMember("Fiona Founder", "fiona.founder@example.com", undefined, "10.0.1.2", null, undefined, undefined, true);
  const nor = await t.joinMember("Ned Normal", "ned.normal@example.com", undefined, "10.0.1.3");
  const odd = await t.joinMember("Ola Oddmark", "ola.oddmark@example.com", undefined, "10.0.1.4", null, undefined, undefined, "yes");
  const s2 = await t.loadState();
  check("a join through /founding stamps the account founding, with when", !!s2.billing?.members[fio.id]?.founding?.at, s2.billing?.members[fio.id]);
  check("a join without it, or with anything but true, is not stamped", !s2.billing?.members[nor.id]?.founding && !s2.billing?.members[odd.id]?.founding);
  check("the stamp starts no trial before onboarding", !s2.billing?.members[fio.id]?.trialStartedAt);
  for (const m of [fio, nor]) await t.perform(m.token, { type: "profile", function: "Sales", clientCount: "1", looking: true }, BASE);
  const fioMe = (await t.buildView(fio.token)).me!;
  const norMe = (await t.buildView(nor.token)).me!;
  check("the founding member's trial is 21 days; the normal one's 14", fioMe.plan?.name === "trial" && fioMe.plan.trialDaysLeft === 21 && norMe.plan?.trialDaysLeft === 14, [fioMe.plan?.trialDaysLeft, norMe.plan?.trialDaysLeft]);
  check("Me.plan says founding for the founding member only", fioMe.plan?.founding === true && !("founding" in (norMe.plan ?? {})));
  const jf = readFileSync(path.join(process.cwd(), "app/landing/JoinForm.tsx"), "utf8");
  const rt = readFileSync(path.join(process.cwd(), "app/api/table/route.ts"), "utf8");
  check("the join form carries the founding mark like the beta one, and the API passes it to joinMember", /founding \? \{ founding: true \} : \{\}/.test(jf) && /joinMember\([^;]*body\.join\.founding, body\.join\.agree\)/.test(rt));

  /* ---------- 3 and 4. the coupon and checkout ---------- */
  console.log("\nThe coupon, made once");
  calls.length = 0;
  S.resetFoundingCoupon();
  await server.billingAction(fio.token, "checkout", { interval: "month", tier: "pro" }, BASE);
  const made = calls.filter((c) => c.path.startsWith("/v1/coupons"));
  check("first time: GET the coupon (404), then POST it", made.length === 2 && made[0].method === "GET" && made[0].path === "/v1/coupons/merlin-founding-29" && made[1].method === "POST" && made[1].path === "/v1/coupons", made.map((c) => `${c.method} ${c.path}`));
  const cf = form(made[1]?.body ?? "");
  check("the coupon: id merlin-founding-29, $30 off in usd, repeating for 12 months", cf.get("id") === "merlin-founding-29" && cf.get("amount_off") === "3000" && cf.get("currency") === "usd" && cf.get("duration") === "repeating" && cf.get("duration_in_months") === "12" && !cf.has("percent_off"), Object.fromEntries(cf));
  check("made under an idempotency key", made[1]?.idem === "rn-coupon-merlin-founding-29", made[1]?.idem);
  const ck = lastCheckout();
  check("the founding monthly checkout: the coupon, no promotion code box, on Pro monthly's price", foundingPrice(ck) && ck.get("line_items[0][price]") === "price_month_test", Object.fromEntries(ck));
  check("it keeps the trial: no charge until the 21 days end", ck.get("subscription_data[trial_end]") === String(Math.floor(Date.parse(fioMe.plan!.trialEndsAt!) / 1000)), ck.get("subscription_data[trial_end]"));
  check("the subscription is plain Pro in its metadata", ck.get("metadata[tier]") === "pro" && ck.get("subscription_data[metadata][tier]") === "pro");
  calls.length = 0;
  S.resetFoundingCoupon();
  await server.billingAction(fio.token, "checkout", { interval: "month", tier: "pro" }, BASE);
  const again = calls.filter((c) => c.path.startsWith("/v1/coupons"));
  check("a new server finds it: GET 200, no second POST", again.length === 1 && again[0].method === "GET", again.map((c) => `${c.method} ${c.path}`));
  calls.length = 0;
  await server.billingAction(fio.token, "checkout", { interval: "month", tier: "pro" }, BASE);
  check("the same server doesn't ask again", !calls.some((c) => c.path.startsWith("/v1/coupons")) && foundingPrice(lastCheckout()));

  console.log("\nNo discount anywhere else");
  calls.length = 0;
  await server.billingAction(fio.token, "checkout", { interval: "year", tier: "pro" }, BASE);
  check("the founding member's yearly: the normal price, no discount, the box there", noDiscount(lastCheckout()) && lastCheckout().get("line_items[0][price]") === "price_year_test", Object.fromEntries(lastCheckout()));
  await server.billingAction(fio.token, "checkout", { interval: "month", tier: "close" }, BASE);
  check("the founding member's Ultra monthly: no discount", noDiscount(lastCheckout()) && lastCheckout().get("line_items[0][price]") === "price_close_month_test", Object.fromEntries(lastCheckout()));
  await server.billingAction(fio.token, "checkout", { interval: "year", tier: "close" }, BASE);
  check("and Ultra yearly: no discount", noDiscount(lastCheckout()));
  for (const [interval, tier] of [["month", "pro"], ["year", "pro"], ["month", "close"], ["year", "close"]] as const) {
    await server.billingAction(nor.token, "checkout", { interval, tier, code: "merlin-founding-29", founding: true } as never, BASE);
    check(`a non-founding member's ${tier} ${interval}ly: no discount (a coupon or founding sent with it is ignored)`, noDiscount(lastCheckout()), Object.fromEntries(lastCheckout()));
  }
  await server.billingAction(nor.token, "topup", {}, BASE).catch(() => {});
  check("no coupon call for any of them", !calls.some((c) => c.path.startsWith("/v1/coupons")));
  check("the fake Stripe refuses a discount with the box, as Stripe does (so no session above sent both)", calls.filter((c) => c.path === "/v1/checkout/sessions").every((c) => !(form(c.body).has("allow_promotion_codes") && [...form(c.body).keys()].some((k) => k.startsWith("discounts")))));

  /* ---------- 5. the button for members ---------- */
  console.log("\n/founding's button for a member");
  calls.length = 0;
  const fay = await server.billingAction("tok-fay-0001", "founding", {}, BASE);
  const s5 = await t.loadState();
  const fayRec = s5.billing?.members.mem_fay;
  check("Free, never had a trial: stamped, and the 21-day trial starts", !!fayRec?.founding && Date.parse(fayRec.trialEndsAt!) - Date.parse(fayRec.trialStartedAt!) === 21 * DAY, fayRec);
  check("then straight to checkout: the founding price, the trial kept", fay.url === "https://checkout.stripe.test/c/cs_test_1" && foundingPrice(lastCheckout()) && lastCheckout().get("subscription_data[trial_end]") === String(Math.floor(Date.parse(fayRec!.trialEndsAt!) / 1000)), Object.fromEntries(lastCheckout()));
  await server.billingAction("tok-tia-0001", "founding", {}, BASE);
  const tiaRec = (await t.loadState()).billing?.members.mem_tia;
  check("in the trial: stamped, its end unchanged (no extension)", !!tiaRec?.founding && tiaRec.trialEndsAt === TIA_END, tiaRec);
  check("and checkout keeps the days left, at the founding price", foundingPrice(lastCheckout()) && lastCheckout().get("subscription_data[trial_end]") === String(Math.floor(Date.parse(TIA_END) / 1000)));
  await server.billingAction("tok-fre-0001", "founding", {}, BASE);
  const freRec = (await t.loadState()).billing?.members.mem_fre;
  check("Free after a trial: stamped, no new trial, charged at once at the founding price", !!freRec?.founding && freRec.trialEndsAt === iso(now - 16 * DAY) && foundingPrice(lastCheckout()) && !lastCheckout().has("subscription_data[trial_end]"), freRec);
  refusal = "";
  await server.billingAction("tok-pam-0001", "founding", {}, BASE).catch((e) => (refusal = (e as Error).message));
  check("already on Pro: refused, and not stamped", refusal === server.FOUNDING_PAID && !(await t.loadState()).billing?.members.mem_pam?.founding, refusal);
  await server.billingAction("tok-fay-0001", "founding", {}, BASE);
  check("tapping again changes nothing: the stamp and the trial stay", (await t.loadState()).billing?.members.mem_fay?.founding?.at === fayRec?.founding?.at && (await t.loadState()).billing?.members.mem_fay?.trialEndsAt === fayRec?.trialEndsAt);
  const br = readFileSync(path.join(process.cwd(), "app/api/billing/route.ts"), "utf8");
  check("the billing API takes the founding op", /"aipack", "founding"\]/.test(br));

  /* ---------- 6. the webhook ---------- */
  console.log("\nThe webhook");
  {
    const b = R.emptyBilling();
    b.members.mem_x = { founding: { at: at0 }, trialStartedAt: at0, trialEndsAt: iso(now + 21 * DAY) };
    const who = (o: { ref?: string | null; customer?: string | null; subscription?: string | null }) => (o.ref === "rn_ref_x" || o.customer === "cus_x" || o.subscription === "sub_x" ? "mem_x" : null);
    const ctx = { nowMs: now, memberOf: who, tierOf: (id: string | null) => (id === "price_month_test" ? ("pro" as const) : null) };
    const ev = (id: string, type: string, object: Record<string, unknown>) => ({ id, type, data: { object } });
    R.applyEvent(b, ev("evt_f1", "checkout.session.completed", { id: "cs_f", mode: "subscription", client_reference_id: "rn_ref_x", customer: "cus_x", subscription: "sub_x", payment_status: "paid", metadata: { interval: "month", tier: "pro" } }), ctx);
    const s0 = Math.floor(now / 1000);
    const e0 = Math.floor((now + 30 * DAY) / 1000);
    R.applyEvent(b, ev("evt_f2", "invoice.paid", { id: "in_f", customer: "cus_x", subscription: "sub_x", billing_reason: "subscription_create", amount_paid: 2900, lines: { data: [{ period: { start: s0, end: e0 }, price: { id: "price_month_test", recurring: { interval: "month" } } }] } }), ctx);
    const r = b.members.mem_x;
    check("a founding subscription is plain Pro, and the stamp stays", (r.tier ?? "pro") === "pro" && !!r.founding && r.subscriptionId === "sub_x" && !!r.paidSince, r);
  }

  /* ---------- 7. where the price shows ---------- */
  console.log("\nWhere the price shows");
  {
    const React = (await import("react")).default;
    (globalThis as { React?: unknown }).React = React;
    const { renderToStaticMarkup } = await import("react-dom/server");
    const B = await import("../app/post/Billing.tsx");
    const fp = (await t.buildView(fio.token)).me!.plan!;
    const np = (await t.buildView(nor.token)).me!.plan!;
    const fhtml = text(renderToStaticMarkup(React.createElement(B.PlanCards, { plan: fp, from: "billing" })));
    const nhtml = text(renderToStaticMarkup(React.createElement(B.PlanCards, { plan: np, from: "billing" })));
    check("a founding member's Pro card: $29 a month, then $59 after 12 months", fhtml.includes("$29 a month") && fhtml.includes(F.FOUNDING_CARD_NOTE) && fhtml.includes(F.FOUNDING_TAG), fhtml.slice(0, 500));
    check("anyone else's: $59, nothing founding", nhtml.includes("$59 a month") && !/\$29|founding/i.test(nhtml), nhtml.slice(0, 400));
    const fst = text(renderToStaticMarkup(React.createElement(B.Status, { plan: fp })));
    check("Plan and billing in the trial says the founding price", fst.includes(`${F.FOUNDING_PRICE_LINE}.`), fst);
    check("and not for anyone else", !/\$29|founding/i.test(text(renderToStaticMarkup(React.createElement(B.Status, { plan: np })))));
    const paid = { ...fp, name: "pro" as const, subscribed: true, interval: "month" as const, paidTier: "pro" as const, proUntil: iso(now + 30 * DAY), proStartsAt: null };
    check("a founding member paying monthly: Plan and billing says it too", text(renderToStaticMarkup(React.createElement(B.Status, { plan: paid }))).includes(F.FOUNDING_PRICE_LINE));
    check("paying yearly: no founding line (yearly is the normal price)", !/founding|\$29/i.test(text(renderToStaticMarkup(React.createElement(B.Status, { plan: { ...paid, interval: "year" as const } })))));
    const fend = E.trialEndingEmail({ first: "Fiona", days: 1, notLooking: false, rateLine: null, link: `${BASE}/?p=billing`, founding: true });
    const nend = E.trialEndingEmail({ first: "Ned", days: 1, notLooking: false, rateLine: null, link: `${BASE}/?p=billing` });
    const counts = { conversations: 0, invites: 0, unlocks: 0, roles: 0, function: null };
    const frec = E.trialReceiptEmail({ first: "Fiona", days: 3, counts, rateLine: null, link: `${BASE}/?p=billing`, founding: true });
    const fended = E.trialEndedEmail({ first: "Fiona", counts, notLooking: false, rateLine: null, link: `${BASE}/?p=billing`, founding: true });
    check("the trial emails say the founding price to a founding member", [fend, frec, fended].every((m) => m.text.includes(F.FOUNDING_PRICE_LINE) && (m.html ?? "").includes(F.FOUNDING_PRICE_LINE.replace(/\$/g, "$"))), fend.text);
    check("and the normal price to anyone else", nend.text.includes("$59 a month") && !/\$29|founding/i.test(nend.text));
    const sv = readFileSync(path.join(process.cwd(), "lib/billing/server.ts"), "utf8");
    check("the sweep passes the founding stamp to every trial email", (sv.match(/founding: d\.founding/g) ?? []).length === 3 && /founding: isFounding\(rec\)/.test(sv));

    /* ---------- 8. the page ---------- */
    console.log("\n/founding: the homepage in founding mode");
    const { showPlans } = await import("../lib/billing/rules");
    const SL = (await import("../app/landing/skin/SkinLanding")).default;
    const lview = (live: Record<string, unknown>) =>
      ({ me: null, companies: [], stats: { companies: 1234, engagements: 567, people: 89, fractionalFriendly: 0, openRoles: 42, openedWeek: 0, members: 10, facts: 0, starter: 25 }, ledger: [], reported: [], email: true, contact: { support: null, intro: null }, live }) as never;
    const land = (founding: boolean) => {
      (globalThis as Record<string, unknown>).window = { location: { pathname: founding ? "/founding" : "/", search: "" } };
      (globalThis as Record<string, unknown>).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
      // Production's plans: Ultra closed and shown as Coming soon (lib/soon.ts).
      showPlans({ closeHidden: true, soon: ["proposals", "contracts", "evidence"] as never });
      const html = renderToStaticMarkup(React.createElement(SL, { view: lview({ workflows: false, google: false, closeHidden: true, soon: ["proposals", "contracts", "evidence"], skin: true }), onSignedIn: () => {}, founding }));
      delete (globalThis as Record<string, unknown>).window;
      delete (globalThis as Record<string, unknown>).localStorage;
      return html;
    };
    const fh = land(true);
    const hh = land(false);
    const sections = (h: string) => [...h.matchAll(/<section[^>]*?(?:id="([^"]+)"|class="([^"]+)")/g)].map((m) => m[1] ?? m[2]);
    check("the same sections as the homepage, in the same order", sections(fh).length >= 4 && JSON.stringify(sections(fh)) === JSON.stringify(sections(hh)), { f: sections(fh), h: sections(hh) });
    const card = (h: string, key: string) => {
      const i = h.indexOf(`data-plan="${key}"`);
      return i < 0 ? "" : h.slice(i, h.indexOf("</article>", i));
    };
    const fpro = card(fh, "pro");
    check("the Pro card strikes through $59, labelled was $59, beside $29 a month", /<s class="mk-was" aria-label="was \$59">\$59<\/s>/.test(fpro) && /<b>\$29<\/b>a month/.test(fpro), fpro.slice(0, 600));
    check("the Pro card says the founding line and wears the Founding member tag", text(fpro).includes(F.FOUNDING_HOME_LINE) && text(fpro).includes(F.FOUNDING_TAG) && /data-founding=""/.test(fpro));
    check("Free and Ultra are the homepage's own cards", card(fh, "free") === card(hh, "free") && card(fh, "ultra") === card(hh, "ultra") && card(fh, "free").length > 0);
    check("the trial the page names is 21 days", text(fh).includes(`${R.FOUNDING_TRIAL_DAYS}-day`) && !/\b14-day\b/.test(text(fh)), text(fh).match(/.{30}\d+-day.{30}/g));
    check("the FAQ's price answer says the founding price and the 21 days", text(fh).includes("Founding members pay $29 a month for their first year."));
    check("every join is a founding join: the page keeps the founding mark (founding.ts keepFounding, which JoinForm sends)", /if \(founding\) keepFounding\(\);/.test(readFileSync(path.join(process.cwd(), "app/landing/skin/SkinLanding.tsx"), "utf8")) && /founding \? \{ founding: true \}/.test(readFileSync(path.join(process.cwd(), "app/landing/JoinForm.tsx"), "utf8")));
    check("the buttons keep the homepage's words", (fh.match(/Find your way in/g) ?? []).length === (hh.match(/Find your way in/g) ?? []).length && /Find your way in/.test(fh));
    check("the plain homepage says nothing founding and no $29", !/founding|\$29|mk-was/i.test(text(hh)) && !/data-founding/.test(hh));
    check("the title is Merlin · Founding member", F.FOUNDING_TITLE === "Merlin · Founding member" && /FOUNDING_TITLE/.test(pageSrc));
    const words = [F.FOUNDING_HOME_LINE, F.FOUNDING_WAS, F.FOUNDING_TAG, F.FOUNDING_TITLE, F.FOUNDING_PRICE_LINE, F.FOUNDING_CARD_NOTE, F.FOUNDING_ENDED, server.FOUNDING_PAID, text(fpro)].join(" ");
    check("no em dash anywhere", !/\u2014/.test(words) && !/\u2014/.test(text(fh)));
    check("Merlin never says \"we\" or \"our\"", !/\b(we|we're|we'll|our|us)\b/i.test(words), words.match(/\b(we|we're|we'll|our|us)\b/gi));
    check("no AI or tool words in the founding words (the Pro card's own Claude and ChatGPT line is the homepage's)", !/\bAI\b|ChatGPT|Claude/.test(words.replace(text(fpro), "")));
    check("the founding line is short: 12 words or fewer, and the card note too", F.FOUNDING_HOME_LINE.split(/\s+/).length <= 12 && F.FOUNDING_CARD_NOTE.split(/\s+/).length <= 12);
    check("no line opens with a bare It or This", ![F.FOUNDING_HOME_LINE, F.FOUNDING_PRICE_LINE, F.FOUNDING_CARD_NOTE].some((x) => /^(It|This)\b/.test(x)));
  }

  /* ---------- 9. admin ---------- */
  console.log("\nAdmin");
  await t.tableInternals.mutate((d) => {
    const r = d.billing!.members[fio.id]!;
    r.paidSince = iso(now);
    r.subscriptionId = "sub_fio";
    r.proUntil = iso(now + 30 * DAY);
    r.interval = "month";
    r.tier = "pro";
  });
  const st = await t.loadState();
  const rep = AP.portalReport(await t.loadSeed(), st, Date.now());
  // Founding: Fiona (paying), Fay, Tia and Fred (stamped from the button). Ned, Otto, Ola and Pam are not.
  check("founding sign-ups and founding paid plans are counted", rep.revenue.founding.signups === 4 && rep.revenue.founding.paid === 1, rep.revenue.founding);
  const portal = readFileSync(path.join(process.cwd(), "app/post/admin2/Portal.tsx"), "utf8");
  check("the admin page shows them", /label="Founding members" value=\{n0\(v\.founding\.signups\)\}/.test(portal));

  console.log("\nRN_FOUNDING off again: the offer ends for new members, the price stays for founding accounts");
  delete process.env.RN_FOUNDING;
  const late = await t.joinMember("Lou Latejoin", "lou.latejoin@example.com", undefined, "10.0.1.9", null, undefined, undefined, true);
  check("a new join with the mark is normal", !(await t.loadState()).billing?.members[late.id]?.founding);
  await server.billingAction("tok-tia-0001", "checkout", { interval: "month", tier: "pro" }, BASE);
  check("a founding account still checks out at the founding price", foundingPrice(lastCheckout()));
}

main()
  .catch((e) => {
    failed++;
    console.log(`FAIL threw: ${(e as Error).stack ?? e}`);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
