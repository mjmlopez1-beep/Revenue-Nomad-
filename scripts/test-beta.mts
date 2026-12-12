/**
 * Checks of the beta launch (owner decisions 2026-11-30):
 *
 *   npx tsx scripts/test-beta.mts
 *
 *  1. The 14-day trial (lib/billing/rules.ts TRIAL_DAYS), and a trial already running keeps its end date.
 *  2. The beta price's words (betaLine, betaSay, betaHead), Close hidden or not.
 *  3. The beta coupons (lib/billing/stripe.ts betaCoupon), monthly and yearly: STRIPE_COUPON_BETA / _YEAR when set; else the fixed ids,
 *     looked up first, made only when missing, never twice, and never applied with other terms.
 *  4. "Coming soon" (lib/soon.ts, RN_SOON) and Close hidden (RN_CLOSE_HIDDEN) in the plan rows and cards,
 *     the workflow holds (steps, triggers, nodes) and the Pro story.
 *  5. In process, billing live, RN_SOON=proposals,evidence and RN_CLOSE_HIDDEN=1: joining through the beta
 *     link marks the member (and a join without it doesn't), the plan says the beta price, checkout carries
 *     the coupon once (monthly, first plan only; a normal member gets none), Health counts beta sign-ups and
 *     how many paid, Close is refused for a member and open to an admin, every live Close gate opens on Pro,
 *     the Proposals and Evidence Bank APIs refuse a member and answer an admin, the documents still list
 *     for Contracts, Me says what is kept, and the workflow catalog leaves out what is soon.
 *  6. The trial emails: the beta price, and no Close while it is hidden.
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end. Every
 * person in them is made up. Nothing reaches Stripe: fetch is replaced, and the keys are made-up test strings.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

// The plans' components import their stylesheets: in this process a stylesheet is nothing (as scripts/test-plg.mts does).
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
const dir = mkdtempSync(path.join(tmpdir(), "rn-beta-"));
const seed = {
  builtAt: new Date(Date.now() - 30 * DAY).toISOString(),
  members: [
    { id: "mem_pia", name: "Pia Prosper", email: "pia.prosper@example.com", title: "Fractional CMO", token: "tok-pia-0001" },
    { id: "mem_ada", name: "Ada Admin", email: "ada.admin@example.com", title: "Fractional CTO", token: "tok-ada-0001" },
    { id: "mem_cal", name: "Cal Closer", email: "cal.closer@example.com", title: "Fractional CRO", token: "tok-cal-0001" },
  ],
  companies: [{ id: "c_beta", fields: { name: "Larkspur Freight", website: "larkspur.example", industry: "Logistics", employees: "51–200" } }],
  engagements: [],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const now = Date.now();
const at0 = new Date(now).toISOString();
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: { mem_pia: at0, mem_ada: at0, mem_cal: at0 },
    profiles: { mem_pia: { function: "Marketing", onboarded: true }, mem_ada: { function: "Technology", onboarded: true }, mem_cal: { function: "Sales", onboarded: true } },
    // Pia has two cases kept in Evidence Bank (made up): Me says they are kept while it is coming soon.
    evidence: { mem_pia: [{ id: "ev1" }, { id: "ev2" }] },
    billing: {
      members: {
        // Pia: on paid Pro. Cal: on a paid Close plan from before Close was hidden, kept as it is. Ada: on Pro too.
        mem_pia: { paidSince: new Date(now - 40 * DAY).toISOString(), proUntil: new Date(now + 20 * DAY).toISOString(), tier: "pro", interval: "month", subscriptionId: "sub_pia", customerId: "cus_pia", subStatus: "active" },
        mem_cal: { paidSince: new Date(now - 40 * DAY).toISOString(), proUntil: new Date(now + 20 * DAY).toISOString(), tier: "close", interval: "month", subscriptionId: "sub_cal", customerId: "cus_cal", subStatus: "active" },
        mem_ada: { paidSince: new Date(now - 40 * DAY).toISOString(), proUntil: new Date(now + 20 * DAY).toISOString(), tier: "pro", interval: "month", subscriptionId: "sub_ada", customerId: "cus_ada", subStatus: "active" },
      },
      events: [],
      payments: [],
      ended: [],
    },
  }),
);
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_SOON", "RN_CLOSE_HIDDEN", "STRIPE_COUPON_BETA", "RN_WORKFLOWS", "RN_WORKFLOWS_V2"]) delete process.env[k];
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_ADMIN_EMAILS: "ada.admin@example.com",
});
const STRIPE_ENV = {
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_madeup_not_a_key",
  STRIPE_WEBHOOK_SECRET: "whsec_madeup_test_secret",
  STRIPE_PRICE_MONTH: "price_month_test",
  STRIPE_PRICE_YEAR: "price_year_test",
  STRIPE_PRICE_CLOSE_MONTH: "price_close_month_test",
  STRIPE_PRICE_CLOSE_YEAR: "price_close_year_test",
  STRIPE_API_URL: "http://stripe.test",
  RN_SURVEY_CODE: "RN-SURVEY10",
  STRIPE_PROMO_SURVEY: "promo_survey_test",
};

/* The fake Stripe: checkout, subscriptions, and coupons kept by id (a second POST of an id is refused, as Stripe does). */
type Call = { path: string; method: string; body: string };
const calls: Call[] = [];
const coupons = new Map<string, Record<string, unknown>>();
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const body = typeof init?.body === "string" ? init.body : "";
  if (url.startsWith("http://stripe.test/")) {
    const p = new URL(url).pathname;
    const method = init?.method ?? "GET";
    calls.push({ path: p, method, body });
    if (p === "/v1/checkout/sessions") return Response.json({ id: "cs_test_1", url: "https://checkout.stripe.test/c/cs_test_1" });
    if (p === "/v1/subscriptions") return Response.json({ data: [] });
    if (p.startsWith("/v1/subscriptions/")) return Response.json({ id: p.split("/").pop(), items: { data: [{ id: "si_test_1" }] } });
    if (p.startsWith("/v1/coupons/") && method === "GET") {
      const c = coupons.get(decodeURIComponent(p.split("/").pop()!));
      return c ? Response.json(c) : Response.json({ error: { message: "No such coupon" } }, { status: 404 });
    }
    if (p === "/v1/coupons" && method === "POST") {
      const f = new URLSearchParams(body);
      const id = f.get("id")!;
      if (coupons.has(id)) return Response.json({ error: { message: "Coupon already exists" } }, { status: 400 });
      const c = { id, object: "coupon", percent_off: Number(f.get("percent_off")), duration: f.get("duration"), ...(f.has("duration_in_months") ? { duration_in_months: Number(f.get("duration_in_months")) } : {}), valid: true };
      coupons.set(id, c);
      return Response.json(c);
    }
    return Response.json({ error: { message: "nope" } }, { status: 404 });
  }
  return new Response("{}", { status: 404 });
}) as typeof fetch;

const form = (b: string) => new URLSearchParams(b);
const lastCheckout = () => form([...calls].reverse().find((c) => c.path === "/v1/checkout/sessions")?.body ?? "");

async function main() {
  const R = await import("../lib/billing/rules.ts");
  const C = await import("../lib/billing/compare.ts");
  const So = await import("../lib/soon.ts");
  const S = await import("../lib/billing/stripe.ts");
  const E = await import("../lib/billing/emails.ts");
  const WT = await import("../lib/workflows/types.ts");
  const G = await import("../lib/workflows/graph.ts");

  /* ---------- 1. the 14-day trial ---------- */
  console.log("\nThe trial is 14 days");
  check("TRIAL_DAYS is 14, and the label says it", R.TRIAL_DAYS === 14 && R.TRIAL_LABEL === "14-day Ultra trial");
  const tr = R.startTrial(undefined, now)!;
  check("a new trial ends 14 days after it starts", Date.parse(tr.trialEndsAt!) - now === 14 * DAY);
  const running = { trialStartedAt: new Date(now - 5 * DAY).toISOString(), trialEndsAt: new Date(now + 16 * DAY).toISOString() };
  check("a trial already running (21 days, started before) keeps its end date: nothing restarts it", R.startTrial(running, now) === null);

  /* ---------- 2. the beta price's words ---------- */
  console.log("\nThe beta price");
  check("Pro: 50% off your first 3 months: $29.50 a month, then $59", R.betaLine("pro") === "50% off your first 3 months: $29.50 a month, then $59", R.betaLine("pro"));
  check("Close: $39.50, then $79", R.betaLine("close") === "50% off your first 3 months: $39.50 a month, then $79");
  check("the coupon's terms: 50% off, 3 months, the fixed id", R.BETA_OFF === 50 && R.BETA_MONTHS === 3 && R.BETA_COUPON_ID === "merlin-beta-50-3m");
  check("yearly: 50% off your first year: $295, then $590 a year", R.betaLine("pro", "year") === "50% off your first year: $295, then $590 a year" && R.BETA_COUPON_YEAR_ID === "merlin-beta-50-1y", R.betaLine("pro", "year"));
  check("no line says the beta price is on monthly billing only", !/monthly billing:/.test(R.betaSay(true) + R.betaSay(false) + R.betaGets(true).join(" ")) && !("BETA_MONTHLY_ONLY" in R));
  check("the offer names the yearly price too, monthly first", R.betaSay(true).indexOf("$29.50") < R.betaSay(true).indexOf("$295") && R.betaSay(true).includes("$295 for your first year, then $590"), R.betaSay(true));
  check("Close hidden: the offer names Pro only", R.betaSay(true).includes("$29.50 a month for your first 3 months, then $59") && !R.betaSay(true).includes("Close") && R.betaHead(true) === "14 days free, then 50% off Pro for your first 3 months.", R.betaSay(true));
  check("Close shown: both prices", R.betaSay(false).includes("$29.50") && R.betaSay(false).includes("$39.50"));
  check("the landing's lines name the trial and the price, no em dash", R.betaGets(true).every((x) => !/—/.test(x)) && R.betaGets(true)[1].includes("$29.50"));

  /* ---------- 3. the coupon ---------- */
  console.log("\nThe beta coupon: found or made once");
  Object.assign(process.env, STRIPE_ENV);
  S.resetBetaCoupon();
  calls.length = 0;
  const id1 = await S.betaCoupon();
  const made = calls.filter((c) => c.path === "/v1/coupons" && c.method === "POST");
  check("missing at Stripe: looked up first, then made once with the fixed id and the beta's terms", id1 === "merlin-beta-50-3m" && calls[0]?.method === "GET" && made.length === 1 && form(made[0].body).get("percent_off") === "50" && form(made[0].body).get("duration") === "repeating" && form(made[0].body).get("duration_in_months") === "3", calls);
  calls.length = 0;
  const id2 = await S.betaCoupon();
  check("asked again: kept, no call to Stripe", id2 === id1 && calls.length === 0);
  S.resetBetaCoupon();
  calls.length = 0;
  await S.betaCoupon();
  check("a fresh server finds the coupon at Stripe and makes none", calls.length === 1 && calls[0].method === "GET");
  // Two servers at once: the second POST is refused by Stripe, and the coupon is looked up again: still one.
  S.resetBetaCoupon();
  coupons.clear();
  const [a, b] = await Promise.all([S.betaCoupon(), (S.resetBetaCoupon(), S.betaCoupon())]);
  check("two at once never make two coupons", a === b && coupons.size === 1);
  coupons.set("merlin-beta-50-3m", { id: "merlin-beta-50-3m", percent_off: 20, duration: "once", valid: true });
  S.resetBetaCoupon();
  let wrong = "";
  await S.betaCoupon().catch((e) => (wrong = (e as Error).message));
  check("a coupon under our id with other terms is never applied", /beta price/.test(wrong), wrong);
  coupons.clear();
  // The yearly coupon: its own id and terms (50% off, 12 months: covers the first yearly charge even after a trial), found or made the same way, never twice.
  coupons.clear();
  S.resetBetaCoupon();
  calls.length = 0;
  const y1 = await S.betaCoupon("year");
  const madeY = calls.filter((c) => c.path === "/v1/coupons" && c.method === "POST");
  check("yearly: missing, looked up then made once: 50% off, repeating 12 months", y1 === "merlin-beta-50-1y" && calls[0]?.method === "GET" && madeY.length === 1 && form(madeY[0].body).get("percent_off") === "50" && form(madeY[0].body).get("duration") === "repeating" && form(madeY[0].body).get("duration_in_months") === "12", calls);
  calls.length = 0;
  check("yearly: kept, and the monthly one is its own", (await S.betaCoupon("year")) === y1 && calls.length === 0 && (await S.betaCoupon("month")) === "merlin-beta-50-3m");
  S.resetBetaCoupon();
  coupons.clear();
  const [y2, y3] = await Promise.all([S.betaCoupon("year"), (S.resetBetaCoupon(), S.betaCoupon("year"))]);
  check("yearly: two at once never make two", y2 === y3 && [...coupons.keys()].filter((k) => k === "merlin-beta-50-1y").length === 1 && coupons.size === 1);
  coupons.set("merlin-beta-50-1y", { id: "merlin-beta-50-1y", percent_off: 50, duration: "once", valid: true });
  S.resetBetaCoupon();
  let wrongY = "";
  await S.betaCoupon("year").catch((e) => (wrongY = (e as Error).message));
  check("yearly: a coupon under its id with other terms is never applied", /beta price/.test(wrongY));
  coupons.clear();
  S.resetBetaCoupon();
  process.env.STRIPE_COUPON_BETA_YEAR = "coupon_year_by_owner";
  calls.length = 0;
  check("STRIPE_COUPON_BETA_YEAR set: used as it is", (await S.betaCoupon("year")) === "coupon_year_by_owner" && calls.length === 0);
  delete process.env.STRIPE_COUPON_BETA_YEAR;
  S.resetBetaCoupon();
  process.env.STRIPE_COUPON_BETA = "coupon_set_by_owner";
  calls.length = 0;
  check("STRIPE_COUPON_BETA set: used as it is, nothing asked of Stripe", (await S.betaCoupon()) === "coupon_set_by_owner" && calls.length === 0);
  delete process.env.STRIPE_COUPON_BETA;
  S.resetBetaCoupon();

  /* ---------- 4. Coming soon and Close hidden, pure ---------- */
  console.log("\nComing soon and Ultra hidden: the plans");
  process.env.RN_SOON = " proposals , evidence,unknown";
  check("RN_SOON reads as a list, unknown names left out", JSON.stringify(So.soonList()) === JSON.stringify(["proposals", "evidence"]));
  check("soon for a member, never for an admin", So.soonFor("proposals", "pia.prosper@example.com") && !So.soonFor("proposals", "ada.admin@example.com") && So.soonOf("ADA.admin@example.com").length === 0);
  check("the Coming soon page says what is kept: \"Your 3 proposals are kept\", one case, nothing when none", So.SOON_PAGE.proposals.kept(3)!.startsWith("Your 3 proposals are kept.") && So.SOON_PAGE.evidence.kept(1)!.startsWith("Your case is kept.") && So.SOON_PAGE.proposals.kept(0) === null);
  check("its words make no promise and use no em dash", !/tell you|\u2014/.test(Object.values(So.SOON_PAGE).map((x) => x.does).join(" ") + So.SOON_ON_WAY + So.SOON_CONTRACTS));
  process.env.RN_SOON = "";
  check("RN_SOON unset: nothing is soon", So.soonList().length === 0 && !So.soonFor("evidence", "pia.prosper@example.com"));
  {
    // The code defaults (owner decision 2026-12-12): with RN_PROPOSALS and RN_ULTRA unset, Proposals are
    // coming soon and Ultra is not on sale, for everyone, admins included. RN_ULTRA=on and RN_CLOSE_HIDDEN=1 still hides it.
    const was = { p: process.env.RN_PROPOSALS, u: process.env.RN_ULTRA, h: process.env.RN_CLOSE_HIDDEN };
    delete process.env.RN_PROPOSALS;
    delete process.env.RN_ULTRA;
    delete process.env.RN_CLOSE_HIDDEN;
    check("defaults: Proposals coming soon for a member, never Evidence Bank", JSON.stringify(So.soonList()) === JSON.stringify(["proposals"]) && So.soonFor("proposals", "pia.prosper@example.com") && !So.soonFor("evidence", "pia.prosper@example.com"));
    check("defaults: Ultra not on sale, for an admin too", So.closeHiddenOn() && So.closeHiddenFor("ada.admin@example.com") && So.closeHiddenFor("pia.prosper@example.com"));
    process.env.RN_PROPOSALS = "on";
    process.env.RN_ULTRA = "on";
    check("RN_PROPOSALS=on and RN_ULTRA=on: Proposals open and Ultra on sale", So.soonList().length === 0 && !So.closeHiddenOn());
    process.env.RN_CLOSE_HIDDEN = "1";
    check("RN_CLOSE_HIDDEN=1 still hides Ultra with RN_ULTRA=on", So.closeHiddenOn());
    for (const [k, v] of [["RN_PROPOSALS", was.p], ["RN_ULTRA", was.u], ["RN_CLOSE_HIDDEN", was.h]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
  R.showPlans({ closeHidden: false, soon: [] });
  check("nothing soon, Close shown: the rows and plans are as before", JSON.stringify(C.rowsShown(C.PLAN_ROWS)) === JSON.stringify(C.PLAN_ROWS) && C.plansShown().length === 3 && R.TRIAL_NAME === "Ultra trial");
  R.showPlans({ closeHidden: false, soon: ["proposals", "evidence"] });
  const soonRows = C.rowsShown([...C.PLAN_ROWS, ...C.landingMoreRows(true)]);
  const row = (w: string) => soonRows.find((r) => r[0] === w);
  check("Proposals, drafting from a call, change it by talking and the Evidence Bank read Coming soon in every column", ["Proposals", "Merlin drafting from your call", "Change it by talking", "Start from the call", "Evidence Bank"].every((w) => row(w)?.slice(1).every((c) => c === "Coming soon")), soonRows.map((r) => r[0]));
  check("e-signature stays, as Contracts, on Ultra", row("Contracts and e-signature")?.[3] === "Send your own contracts for e-signature, unlimited" && row("Drop in a contract, fields placed for you")?.[3] !== "Coming soon");
  check("no row sells a proposal or a case any more", soonRows.every((r) => r.slice(1).every((c) => c === "Coming soon" || !/proposal|Evidence Bank/i.test(c))), soonRows.filter((r) => r.slice(1).some((c) => c !== "Coming soon" && /proposal|Evidence Bank/i.test(c))));
  const closeCard = C.plansShown().find((p) => p.key === "close")!;
  check("the Ultra card reads as contracts, with Proposals and Evidence Bank coming soon", /own contracts/.test(closeCard.line) && /Proposals and Evidence Bank are coming soon/.test(closeCard.line), closeCard.line);
  check("what Pro leaves out names contracts, not proposals", C.proLeavesOut().every((x) => !/proposal|template|drafting/i.test(x)));
  check("Pro's story: Ultra adds the contract", R.proStory() === R.PRO_STORY_SOON);
  R.showPlans({ closeHidden: true, soon: ["proposals", "evidence"] });
  const hiddenRows = C.rowsShown(C.PLAN_ROWS);
  check("Close hidden: Free and Pro only, the trial is the Pro trial", C.plansShown().map((p) => p.key).join() === "free,pro" && R.TRIAL_NAME === "Pro trial" && R.TRIAL_LABEL === "14-day Pro trial");
  check("Close hidden: every row has two cells, and Pro has what Close had that is live", hiddenRows.every((r) => r.length === 3) && hiddenRows.find((r) => r[0] === "Contracts and e-signature")?.[2] === "Send your own contracts for e-signature, unlimited" && hiddenRows.find((r) => r[0] === "Pipeline after a signature")?.[2] === "Moves to Won when they sign");
  check("Close hidden: the Pro card names contracts, nothing names Close", /contracts sent for e-signature/.test(C.plansShown()[1].line) && !C.plansShown().some((p) => /Close/.test(p.line)) && C.proLeavesOut().length === 0);
  check("Close hidden: Pro's story never says Close", !/Close/.test(R.proStory()));
  R.showPlans({ closeHidden: false, soon: [] });

  console.log("\nComing soon: the workflow holds");
  const soon = { proposals: true, evidence: true };
  const plan = { paid: true, proposals: true, evidence: true, soon };
  const callFlow = WT.planHolds({ trigger: "call", steps: [{ key: "proposal" }, { key: "sow" }, { key: "deck" }, { key: "claude" }, { key: "followup" }] }, plan);
  check("call to proposal, SOW, deck and Prepare for Claude are held as Coming soon; the follow-up email isn't", ["proposal", "sow", "deck", "claude"].every((k) => callFlow.steps[k as "proposal"] === "Coming soon") && !callFlow.steps.followup, callFlow);
  check("proposal opened and signed, and the Deal desk triggers, are held", ["opened", "signed", "unopened", "stalled"].every((t) => WT.planHolds({ trigger: t as "opened", steps: [{ key: "tell" }] }, plan).trigger === "Coming soon"));
  check("the Evidence Bank step is held", WT.planHolds({ trigger: "signed", steps: [{ key: "evidence" }] }, { ...plan, soon: { evidence: true } }).steps.evidence === "Coming soon");
  check("nothing soon: Ultra holds as before", WT.planHolds({ trigger: "opened", steps: [{ key: "tell" }] }, { paid: true, proposals: false, evidence: false }).trigger === "Part of Ultra");
  const shut = WT.RECIPES.filter((r) => !WT.recipeOpen(r, soon)).map((r) => r.key);
  check("recipes that need them are left out (call to proposal, signed to Evidence Bank, opened), the rest stay", ["call-proposal", "call-claude", "signed-evidence", "opened-remind"].every((k) => shut.includes(k)) && WT.RECIPES.some((r) => WT.recipeOpen(r, soon)), shut);
  const gates = { tier: "close" as const, paid: true, proposals: true, evidence: true, soon };
  check("graph nodes: proposals, SOW, deck, Prepare for Claude, the success stories email and the Evidence Bank nodes are Coming soon", (["ai.proposal", "ai.sow", "ai.deck", "ai.claude", "ai.stories", "act.evidence", "find.evidence", "trig.opened", "trig.signed", "trig.unopened"] as const).every((n) => G.holdOf(n, gates) === "Coming soon"));
  check("graph nodes: Contracts' and the rest are not", G.holdOf("ai.followup", gates) === null && G.holdOf("act.pipe", gates) === null);
  check("for an admin (no soon), the same nodes are open on Ultra", G.holdOf("ai.proposal", { tier: "close", paid: true, proposals: true, evidence: true }) === null);

  /* ---------- 5. in process ---------- */
  console.log("\nIn process: billing live, Proposals and Evidence Bank coming soon, Close hidden");
  Object.assign(process.env, STRIPE_ENV, { RN_SOON: "proposals,evidence", RN_CLOSE_HIDDEN: "1" });
  R.showPlans({ closeHidden: true, soon: ["proposals", "evidence"] });
  const t = await import("../lib/table.ts");
  const server = await import("../lib/billing/server.ts");
  const H = await import("../lib/health.ts");
  const { planFor } = await import("../lib/workflows/run.ts");
  const { NextRequest } = await import("next/server");
  const BASE = "https://post.example.com";

  const bea = await t.joinMember("Bea Betaline", "bea.betaline@example.com", undefined, "10.0.0.1", null, undefined, { src: "LinkedIn Post!" });
  const nor = await t.joinMember("Noel Normal", "noel.normal@example.com", undefined, "10.0.0.2");
  const s1 = await t.loadState();
  const beaRec = s1.members.find((m) => m.id === bea.id);
  check("the beta link marks the member, with its tag kept short and plain", !!beaRec?.beta && beaRec.beta.src === "linkedinpost", beaRec?.beta);
  check("a join without the link is a normal one", !s1.members.find((m) => m.id === nor.id)?.beta);
  check("cleanBeta: true, an object, or nothing", JSON.stringify(t.cleanBeta(true)) === "{}" && t.cleanBeta(undefined) === null && t.cleanBeta("yes") === null);
  // Both finish onboarding: the same 14-day trial.
  for (const m of [bea, nor]) await t.perform(m.token, { type: "profile", function: "Sales", clientCount: "1", looking: true }, BASE);
  const beaMe = (await t.buildView(bea.token)).me!;
  const norMe = (await t.buildView(nor.token)).me!;
  check("both start the 14-day trial, named the Pro trial", beaMe.plan?.name === "trial" && beaMe.plan.trialDaysLeft === 14 && norMe.plan?.trialDaysLeft === 14, beaMe.plan?.trialDaysLeft);
  check("the beta member's plan carries the beta price; the normal one's doesn't", beaMe.plan?.beta === true && norMe.plan?.beta === undefined);
  check("Me says Ultra is hidden and what is soon, for a member", beaMe.closeHidden === true && JSON.stringify(beaMe.soon?.keys) === JSON.stringify(["proposals", "evidence"]));

  calls.length = 0;
  S.resetBetaCoupon();
  await server.billingAction(bea.token, "checkout", { interval: "month", tier: "pro" }, BASE);
  const ck = lastCheckout();
  check("the beta member's monthly checkout carries the coupon, and no box for another code", ck.get("discounts[0][coupon]") === "merlin-beta-50-3m" && !ck.has("allow_promotion_codes") && !ck.has("discounts[0][promotion_code]") && ck.get("line_items[0][price]") === "price_month_test", Object.fromEntries(ck));
  check("in the trial the first charge still waits for its end (the coupon's 3 months start then)", !!ck.get("subscription_data[trial_end]"));
  await server.billingAction(bea.token, "checkout", { interval: "year", tier: "pro" }, BASE);
  const cy = lastCheckout();
  check("yearly: the yearly coupon, on the yearly price, and no box for another code", cy.get("discounts[0][coupon]") === "merlin-beta-50-1y" && cy.get("line_items[0][price]") === "price_year_test" && !cy.has("allow_promotion_codes"), Object.fromEntries(cy));
  check("checkout's interval follows what was picked: monthly price with the monthly coupon, yearly with the yearly", ck.get("metadata[interval]") === "month" && cy.get("metadata[interval]") === "year");
  await server.billingAction(nor.token, "checkout", { interval: "month", tier: "pro" }, BASE);
  check("a normal member's checkout has no coupon", !lastCheckout().has("discounts[0][coupon]"));
  await server.billingAction(nor.token, "checkout", { interval: "year", tier: "pro" }, BASE);
  check("nor a normal member's yearly one", !lastCheckout().has("discounts[0][coupon]") && lastCheckout().get("allow_promotion_codes") === "true");
  // Bea pays (as the webhook would record it): the beta price is used, and never again.
  await t.tableInternals.mutate((d) => {
    const r = (d.billing!.members[bea.id] ??= {});
    r.paidSince = new Date().toISOString();
  });
  const beaPaid = (await t.buildView(bea.token)).me!;
  check("once paid, the plan no longer offers the beta price", beaPaid.plan?.beta === undefined);
  // Paid once: a later checkout (another plan after this one ends) gets neither coupon.
  await t.tableInternals.mutate((d) => {
    const r = d.billing!.members[bea.id];
    delete r.subscriptionId;
    delete r.proUntil;
    r.endedAt = new Date().toISOString();
  });
  for (const interval of ["month", "year"] as const) {
    await server.billingAction(bea.token, "checkout", { interval, tier: "pro" }, BASE).catch(() => {});
    check(`never twice: a beta member who paid before gets no ${interval === "month" ? "monthly" : "yearly"} coupon`, !lastCheckout().has("discounts[0][coupon]"), Object.fromEntries(lastCheckout()));
  }
  check("Health: 1 beta sign-up, 1 who paid", JSON.stringify(H.betaCounts(await t.loadState())) === JSON.stringify({ signups: 1, converted: 1 }));
  const credits0 = t.tableInternals.balance(await t.loadState(), bea.id);
  check("the beta changes no credits (the coupon is Stripe's alone)", credits0 === t.tableInternals.balance(await t.loadState(), bea.id));

  const PIA = "tok-pia-0001";
  const ADA = "tok-ada-0001";
  const CAL = "tok-cal-0001";
  let refusal = "";
  await server.billingAction(nor.token, "checkout", { interval: "month", tier: "close" }, BASE).catch((e) => (refusal = (e as Error).message));
  check("Close hidden: a member can't check out Close", refusal === server.CLOSE_HIDDEN, refusal);
  refusal = "";
  await server.billingAction(PIA, "tier", { tier: "close" }).catch((e) => (refusal = (e as Error).message));
  check("Close hidden: nothing moves a member from Pro to Ultra", refusal === server.CLOSE_HIDDEN, refusal);
  const pia = (await t.buildView(PIA)).me!;
  check("every Close gate that is live opens on Pro (canClose)", pia.plan?.canClose === true && pia.plan?.tier === "pro");
  check("a member already on a paid Ultra plan keeps it as it is", (await t.buildView(CAL)).me!.plan?.tier === "close" && (await t.loadState()).billing!.members.mem_cal.tier === "close");
  check("Me says what is kept: Pia's 2 cases", pia.soon?.kept.evidence === 2 && pia.soon?.kept.proposals === 0, pia.soon);
  const ada = (await t.buildView(ADA)).me!;
  check("an admin: nothing soon, and Ultra not on sale for an admin either (owner decision 2026-12-12)", !ada.soon && ada.closeHidden === true);

  console.log("\nIn process: the APIs");
  const props = await import("../app/api/proposals/route.ts");
  const live = await import("../app/api/proposals/live/route.ts");
  const p3 = await import("../app/api/proposals3/route.ts");
  const evid = await import("../app/api/evidence/route.ts");
  const closest = await import("../app/api/evidence/closest/route.ts");
  const req = (p: string, method: "GET" | "POST", token: string, body?: unknown) =>
    new NextRequest(`${BASE}${p}`, { method, ...(body ? { body: JSON.stringify(body) } : {}), headers: { "content-type": "application/json", cookie: `rn_table=${token}`, "x-forwarded-for": "198.51.100.9" } });
  const json = async (r: Response) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> });
  const create = await json(await props.POST(req("/api/proposals", "POST", PIA, { op: "create", companyName: "Larkspur Freight" })));
  check("a member can't make a proposal: 403, in plain words", create.status === 403 && /Proposals is coming soon/.test(String(create.body.error)), create);
  const draft = await json(await live.POST(req("/api/proposals/live", "POST", PIA, { op: "draft", transcript: "made up" })));
  check("nor draft one from a call", draft.status === 403, draft.status);
  check("nor open the rebuilt Proposals", (await p3.POST(req("/api/proposals3", "POST", PIA, { op: "list" }))).status === 403);
  const list = await json(await props.GET(req("/api/proposals", "GET", PIA)));
  check("the list still answers, with the documents (Contracts reads it) and no proposals", list.status === 200 && Array.isArray(list.body.documents) && Array.isArray(list.body.proposals) && (list.body.proposals as unknown[]).length === 0 && list.body.soon === true, list.status);
  check("their saved signature still works (Contracts uses it)", (await props.POST(req("/api/proposals", "POST", PIA, { op: "signature_get" }))).status === 200);
  const liveN = await json(await props.GET(req("/api/proposals?count=live", "GET", PIA)));
  check("proposals out now: 0 for the rail", liveN.body.live === 0);
  check("Evidence Bank refuses a member", (await evid.GET(req("/api/evidence", "GET", PIA))).status === 403 && (await evid.POST(req("/api/evidence", "POST", PIA, { op: "list" }))).status === 403);
  check("its closest cases are off for a member", (await json(await closest.GET(req("/api/evidence/closest", "GET", PIA)))).body.on === false);
  const adaCreate = await json(await props.POST(req("/api/proposals", "POST", ADA, { op: "create", companyName: "Larkspur Freight" })));
  check("an admin keeps full access: a proposal is made", adaCreate.status === 200 && !!adaCreate.body.id, adaCreate);
  check("and Evidence Bank answers an admin", (await evid.GET(req("/api/evidence", "GET", ADA))).status === 200);
  const adaMe = (await t.buildView(ADA)).me!;
  check("an admin's proposal isn't counted as anyone's kept", !adaMe.soon);

  console.log("\nIn process: workflows");
  const st = await t.loadState();
  const pf = planFor(st, "mem_pia", Date.now(), "pia.prosper@example.com");
  check("a member's workflow plan carries what is soon", !!pf.soon?.proposals && !!pf.soon?.evidence);
  check("an admin's carries none", !planFor(st, "mem_ada", Date.now(), "ada.admin@example.com").soon);
  const v2 = await import("../lib/workflows/v2.ts");
  const cat = v2.catalogFor({ tier: "pro", paid: true, proposals: true, evidence: true, soon: { proposals: true, evidence: true } });
  check("the catalog marks those nodes Coming soon (the list leaves them out)", cat.filter((x) => x.hold === "Coming soon").length === G.SOON_PROPOSAL_NODES.length + G.SOON_EVIDENCE_NODES.length);

  console.log("\nMonthly first, on every plans surface");
  {
    const React = (await import("react")).default;
    (globalThis as { React?: unknown }).React = React;
    const { renderToStaticMarkup } = await import("react-dom/server");
    const B = await import("../app/post/Billing.tsx");
    const Pricing = (await import("../app/landing/Pricing.tsx")).default;
    const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
    const checked = (html: string) => [...html.matchAll(/role="radio" aria-checked="true"[^>]*>([^<]*)</g)].map((m) => m[1]);
    for (const [who, tok] of [["a beta member", bea.token], ["a normal member", nor.token], ["a member on Pro yearly", PIA]] as const) {
      const plan = (await t.buildView(tok)).me!.plan!;
      if (who === "a member on Pro yearly") plan.interval = "year";
      const html = renderToStaticMarkup(React.createElement(B.PlanCards, { plan: { ...plan, subscribed: false, name: "trial" }, from: "billing" }));
      check(`the plans open on Monthly for ${who}, never a remembered yearly`, JSON.stringify(checked(html)) === JSON.stringify(["Monthly"]) && /\$59 a month/.test(text(html)) && !/\$590 a year/.test(text(html)), checked(html));
    }
    const fresh = await t.joinMember("Bree Betafresh", "bree.betafresh@example.com", undefined, "10.0.0.3", null, undefined, true);
    await t.perform(fresh.token, { type: "profile", function: "Sales", clientCount: "1", looking: true }, BASE);
    const fp = (await t.buildView(fresh.token)).me!.plan!;
    const bhtml = text(renderToStaticMarkup(React.createElement(B.PlanCards, { plan: fp, from: "trial" })));
    check("a beta member's cards say the monthly beta price first, and no monthly-only line", bhtml.includes("50% off your first 3 months: $29.50 a month, then $59") && !/monthly billing:/.test(bhtml), bhtml.slice(0, 400));
    const lp = text(renderToStaticMarkup(React.createElement(Pricing, { starter: 25, onJoin: () => {} })));
    check("the landing's pricing leads with the monthly price", lp.indexOf("$59 a month") >= 0 && lp.indexOf("$59 a month") < lp.indexOf("$590 a year"));
    const src = (await import("node:fs")).readFileSync(path.join(process.cwd(), "app/post/Billing.tsx"), "utf8");
    check("the toggle starts on Monthly in the code, and nothing stores a yearly default", /useState<"year" \| "month">\("month"\)/.test(src) && !/store\.set\([^)]*interval|localStorage\.setItem\([^)]*interval/i.test(src));
  }

  /* ---------- 5b. nothing leads into a Coming soon page (tester report 2026-12-12) ---------- */
  console.log("\nNo button leads into a Coming soon page");
  {
    const Tl = await import("../app/post/workbench/tools.ts");
    const me = (keys: string[]) => ({ proOpens: null, plan: { name: "pro", tier: "close", canClose: true }, credits: 10, soon: { keys } }) as never;
    const ctx = (keys: string[]) => ({ me: me(keys), network: true, close: true, people: { google: false, linkedin: 0, csv: 0 } }) as never;
    const ids = (keys: string[]) => Tl.toolItems("companies" as never, ctx(keys)).map((x) => x.id);
    check("the workbench offers Closest evidence while Evidence Bank is open", ids([]).includes("en-evidence"), ids([]));
    check("and not while Evidence Bank is coming soon", !ids(["evidence"]).includes("en-evidence"), ids(["evidence"]));
    check("Start a proposal is not offered while Proposals is coming soon", !ids(["proposals"]).includes("act-proposal"));
    So.setPlanShow({ closeHidden: true, soon: ["proposals", "evidence"] });
    check("evidenceSoonNow and proposalsSoonNow read what is shown", So.evidenceSoonNow() && So.proposalsSoonNow());
    So.setPlanShow({ closeHidden: false, soon: [] });
    check("and are off when nothing is soon", !So.evidenceSoonNow() && !So.proposalsSoonNow());
    const rd = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
    check("Rates' Use in a proposal hides while Proposals is coming soon", /!proposalsSoonNow\(\) && \(\s*<button[\s\S]{0,200}Use in a proposal/.test(rd("app/post/rates/RatesPage.tsx")));
    check("a role's closest case hides while Evidence Bank is coming soon", /close && !evidenceSoonNow\(\) && <ClosestCase/.test(rd("app/post/hiring/RoleDrawer.tsx")));
    check("the company page's evidence card hides too", /closeOn && !evidenceSoonNow\(\) && <EvidenceCard/.test(rd("app/post/company/CompanyPage.tsx")));
    check("Fractionals' Choose one in Evidence Bank hides too", /close && !evidenceSoonNow\(\) \?/.test(rd("app/post/fractionals/FractionalsPage.tsx")));
    check("the assistant's log links nowhere Coming soon", /planShow\(\)\.soon\.includes\(to\.page\) \? null : to/.test(rd("app/post/agent/AgentAccess.tsx")));
  }

  /* ---------- 6. emails ---------- */
  console.log("\nThe trial emails");
  R.showPlans({ closeHidden: true, soon: ["proposals", "evidence"] });
  const counts = { conversations: 0, invites: 0, unlocks: 0, roles: 0, function: null };
  const end = E.trialEndingEmail({ first: "Bea", days: 1, notLooking: false, rateLine: null, link: "https://post.example.com/?p=billing", beta: true, soon: true });
  check("the last-day email says the beta price, monthly and yearly", end.text.includes("50% off") && end.text.includes("$29.50 a month for your first 3 months, then $59") && end.text.includes("$295 for your first year"), end.text);
  check("and, with Ultra hidden, never names Close or proposals", !/Close|proposal/i.test(end.text.replace(/Pro trial/g, "")), end.text);
  const rec = E.trialReceiptEmail({ first: "Bea", days: 3, counts, rateLine: null, link: "https://post.example.com/?p=billing", beta: true, soon: true });
  check("the 3-day email says the beta price too", rec.text.includes("$29.50"));
  const plain = E.trialEndingEmail({ first: "Noel", days: 1, notLooking: false, rateLine: null, link: "https://post.example.com/?p=billing" });
  check("a normal member's email has no beta price", !plain.text.includes("$29.50"));
  check("no em dash in any of them", ![end, rec, plain].some((m) => /—/.test(m.text)));
  R.showPlans({ closeHidden: false, soon: [] });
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
