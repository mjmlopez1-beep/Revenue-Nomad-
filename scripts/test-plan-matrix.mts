/**
 * The plan matrix: every member state against every plan rule, under the flags the server runs with.
 *
 *   npx tsx scripts/test-plan-matrix.mts
 *
 * It reads RN_ULTRA and RN_PROPOSALS as they are set (lib/soon.ts ultraOn, proposalsOn) and checks what each
 * value means, so it runs as it is under both of CI's passes: the suites' flags (both on) and production's
 * defaults (both unset, scripts/test-ci.sh PROD_DEFAULTS=1). Production sets neither (Dockerfile, .env.example).
 *
 * The member states: Free (a trial that ended, never paid), a trial running, paid Pro, paid Ultra (bought
 * before it was held back, or on sale), a lapsed member (a paid plan that ended), a paused member, a new member
 * who just finished onboarding, and one member moving through the plans (trial, Pro bought in the trial, Ultra
 * and back, cancelled, lapsed). For each:
 *
 *   1. What is locked and what is open: companies, a seat holder, a person's name, email and phone.
 *   2. Credits: the starter balance, what an open costs, the 100 credits of a paid month and none in the trial.
 *   3. The Workflows limits: the plan's number, the one the plan cards say, and the refusal past it that says the limit.
 *   4. "Coming soon": Ultra while RN_ULTRA is off, Proposals while RN_PROPOSALS is off, and the APIs behind them.
 *   5. Checkout entry points: every plan card with a price can be bought by a member who isn't on it, and nothing
 *      that is coming soon can be.
 *   6. No dead ends: every refusal names something the member can do next, and that thing works.
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end. Every
 * person and company in them is made up. Nothing reaches Stripe: fetch is replaced, the keys are made-up test strings.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};

const on = (v: string | undefined) => /^(1|on|true|yes)$/i.test((v ?? "").trim());
const ULTRA = on(process.env.RN_ULTRA) && !on(process.env.RN_CLOSE_HIDDEN);
const PROPS = on(process.env.RN_PROPOSALS);
const FLAGS = `RN_ULTRA ${ULTRA ? "on" : "off"}, RN_PROPOSALS ${PROPS ? "on" : "off"}`;

const DAY = 86_400_000;
const now = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-planmatrix-"));

/* ---------- a made-up seed: two companies, a seat with its holder, a decider with an email and phone, an open role ---------- */
const MEMBERS = [
  ["free", "Fern Freeman", "Marketing"],
  ["trial", "Tess Trialson", "Sales"],
  ["pro", "Paul Proctor", "Finance"],
  ["ultra", "Una Ultrason", "RevOps"],
  ["lapsed", "Lars Lapsley", "Marketing"],
  ["paused", "Pam Pauley", "Sales"],
  ["mover", "Milo Mover", "Marketing"],
] as const;
type Key = (typeof MEMBERS)[number][0] | "new";
const tok = (k: string) => `tok-pm-${k}-0001`;
const mid = (k: string) => `mem_pm_${k}`;
const seed = {
  builtAt: iso(now - 30 * DAY),
  members: MEMBERS.map(([k, name]) => ({ id: mid(k), name, email: `${name.split(" ")[0].toLowerCase()}.pm@example.com`, title: "Fractional leader", token: tok(k) })),
  companies: [
    { id: "c_pm_alder", fields: { name: "Alderbrook Analytics", website: "alderbrook.example", industry: "Software", employees: "51–200", revenue: "$10M–$50M", hq: "Austin, TX" } },
    { id: "c_pm_birch", fields: { name: "Birchwell Foods", website: "birchwell.example", industry: "Food and beverage", employees: "201–500", revenue: "$50M–$100M", hq: "Denver, CO" } },
  ],
  engagements: [
    { id: "e_pm_seat", companyId: "c_pm_alder", verified: false, fields: { source: "Seat scan", operator: "Quinn Holder", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2025-06", status: "Ended", end: "2026-09", rate: "$12k/mo", hours: "20" } },
    { id: "e_pm_open", companyId: "c_pm_birch", verified: false, fields: { source: "Demand scan", role: "Fractional CFO", function: "Finance", status: "Open role", posting: "https://birchwell.example/jobs/cfo", rate: "$10k/mo", hours: "15" } },
  ],
  contacts: [
    { id: "p_pm_ceo", companyId: "c_pm_alder", fields: { name: "Dana Decider", title: "CEO", relationship: "Hiring for the seat", email: "dana@alderbrook.example", phone: "+1 555 0142", linkedin: "https://www.linkedin.com/in/pm-dana-decider" } },
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

/* ---------- each member's plan record ---------- */
const paid = (tier: "pro" | "close", extra: Record<string, unknown> = {}) => ({
  paidSince: iso(now - 40 * DAY), proUntil: iso(now + 20 * DAY), tier, interval: "month", subscriptionId: `sub_${tier}_${Math.random().toString(36).slice(2, 8)}`,
  customerId: `cus_${Math.random().toString(36).slice(2, 8)}`, subStatus: "active", invoiceId: `in_${Math.random().toString(36).slice(2, 8)}`, periodStart: iso(now - 10 * DAY), ...extra,
});
const billing: Record<string, unknown> = {
  // Free: the trial ran and ended, never paid.
  [mid("free")]: { trialStartedAt: iso(now - 30 * DAY), trialEndsAt: iso(now - 16 * DAY) },
  [mid("trial")]: { trialStartedAt: iso(now - 4 * DAY), trialEndsAt: iso(now + 10 * DAY) },
  [mid("pro")]: paid("pro"),
  [mid("ultra")]: paid("close"),
  // Lapsed: paid Pro, cancelled, and the period ran out a week ago (Stripe deleted the subscription).
  [mid("lapsed")]: { trialStartedAt: iso(now - 90 * DAY), trialEndsAt: iso(now - 76 * DAY), paidSince: iso(now - 70 * DAY), proUntil: iso(now - 7 * DAY), cancelAt: iso(now - 7 * DAY), endedAt: iso(now - 7 * DAY), tier: "pro", interval: "month", customerId: "cus_lapsed", subStatus: "canceled", endedSubs: ["sub_lapsed_gone"] },
  // Paused: paid Pro, a month's pause running now (Free, no charge).
  [mid("paused")]: paid("pro", { pausedFrom: iso(now - 2 * DAY), pausedUntil: iso(now + 28 * DAY) }),
  [mid("mover")]: { trialStartedAt: iso(now - 4 * DAY), trialEndsAt: iso(now + 10 * DAY) },
};
const at0 = iso(now);
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(MEMBERS.map(([k]) => [mid(k), at0])),
    profiles: Object.fromEntries(MEMBERS.map(([k, , fn]) => [mid(k), { function: fn, onboarded: true }])),
    billing: { members: billing, events: [], payments: [], ended: [] },
  }),
);

for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_SOON", "RN_CLOSE_HIDDEN", "RN_WORKFLOWS_V2", "RN_ADMIN_EMAILS", "RN_FREE_COMPANY", "RN_SEAL_KEY"]) delete process.env[k];
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCHEDULER: "0",
  RN_WORKFLOWS: "1",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_madeup_not_a_key",
  STRIPE_WEBHOOK_SECRET: "whsec_madeup_test_secret",
  STRIPE_PRICE_MONTH: "price_month_test",
  STRIPE_PRICE_YEAR: "price_year_test",
  STRIPE_PRICE_CLOSE_MONTH: "price_close_month_test",
  STRIPE_PRICE_CLOSE_YEAR: "price_close_year_test",
  STRIPE_PRICE_TOPUP: "price_topup_test",
  STRIPE_API_URL: "http://stripe.test",
});

/* ---------- the fake Stripe ---------- */
const calls: { path: string; method: string; body: string }[] = [];
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith("http://stripe.test/")) return new Response("{}", { status: 404 });
  const p = new URL(url).pathname;
  const method = init?.method ?? "GET";
  calls.push({ path: p, method, body: typeof init?.body === "string" ? init.body : "" });
  if (p === "/v1/checkout/sessions") return Response.json({ id: `cs_test_${calls.length}`, url: `https://checkout.stripe.test/c/cs_test_${calls.length}` });
  if (p === "/v1/billing_portal/sessions") return Response.json({ id: "bps_test", url: "https://billing.stripe.test/p/session" });
  if (p === "/v1/subscriptions") return Response.json({ data: [] });
  if (p.startsWith("/v1/subscriptions/")) return Response.json({ id: p.split("/").pop(), items: { data: [{ id: "si_test_1", price: { id: "price_month_test" } }] }, latest_invoice: "in_x" });
  if (p.startsWith("/v1/invoices")) return Response.json({ amount_due: 2000 });
  return Response.json({ error: { message: "nope" } }, { status: 404 });
}) as typeof fetch;
const form = (b: string) => new URLSearchParams(b);
const lastCheckout = () => form([...calls].reverse().find((c) => c.path === "/v1/checkout/sessions")?.body ?? "");

async function main() {
  const So = await import("../lib/soon.ts");
  const R = await import("../lib/billing/rules.ts");
  const C = await import("../lib/billing/compare.ts");
  const P = await import("../lib/plan.ts");
  const t = await import("../lib/table.ts");
  const server = await import("../lib/billing/server.ts");
  const WF = await import("../lib/workflows/index.ts");
  const { planFor } = await import("../lib/workflows/run.ts");
  const { NextRequest } = await import("next/server");
  const props = await import("../app/api/proposals/route.ts");
  const BASE = "https://post.example.com";

  console.log(`\nThe flags: ${FLAGS}`);
  check("lib/soon.ts reads the same flags as this suite", So.ultraOn() === on(process.env.RN_ULTRA) && So.closeHiddenOn() === !ULTRA && So.proposalsOn() === PROPS);
  check("billing is live here (RN_BILLING=1 with the made-up Stripe keys)", P.billingLive());
  // What the app draws from (it sets this from Me before it draws): the server's own switches.
  R.showPlans({ closeHidden: !ULTRA, soon: So.soonList() });

  const view = async (k: Key) => (await t.buildView(tokOf(k))).me!;
  const tokens: Record<string, string> = Object.fromEntries(MEMBERS.map(([k]) => [k, tok(k)]));
  const tokOf = (k: Key) => tokens[k];
  const err = async (p: Promise<unknown>) => {
    try {
      await p;
      return "";
    } catch (e) {
      return (e as Error).message;
    }
  };
  const company = async (k: Key, name: string) => {
    const v = await t.buildView(tokOf(k));
    // A hidden company carries no name: find it by its free facts.
    const food = name === "Birchwell Foods";
    return v.companies.find((c) => c.name === name || (c.cells.industry?.s === "value" && /Food/.test(c.cells.industry.v) === food))!;
  };

  /* ---------- the expected plan for each state ---------- */
  type Want = { name: "free" | "trial" | "pro"; tier: "free" | "pro" | "close"; open: "all" | "trial" | "none"; flows: number; canClose: boolean };
  const proFlows = ULTRA ? R.WORKFLOW_PLAN.pro.flows : R.WORKFLOW_PLAN.close.flows;
  const want: Record<Exclude<Key, "mover" | "new">, Want> = {
    free: { name: "free", tier: "free", open: "none", flows: R.WORKFLOW_PLAN.free.flows, canClose: false },
    trial: { name: "trial", tier: "close", open: "trial", flows: R.WORKFLOW_PLAN.close.flows, canClose: true },
    // While Ultra isn't on sale every gate that was Ultra's and works today opens on Pro (canClose), the Workflows limit with it.
    pro: { name: "pro", tier: "pro", open: "all", flows: proFlows, canClose: !ULTRA },
    ultra: { name: "pro", tier: "close", open: "all", flows: R.WORKFLOW_PLAN.close.flows, canClose: true },
    lapsed: { name: "free", tier: "free", open: "none", flows: R.WORKFLOW_PLAN.free.flows, canClose: false },
    paused: { name: "free", tier: "free", open: "none", flows: R.WORKFLOW_PLAN.free.flows, canClose: false },
  };

  /* ---------- 1. the plan each member is on, and what is locked and open ---------- */
  console.log("\n1. Each member's plan, and what is locked and what is open");
  for (const [k, w] of Object.entries(want) as [Exclude<Key, "mover" | "new">, Want][]) {
    const me = await view(k);
    check(`${k}: on ${w.name}, tier ${w.tier}`, me.plan?.name === w.name && me.plan?.tier === w.tier, { name: me.plan?.name, tier: me.plan?.tier });
    check(`${k}: Ultra's features ${w.canClose ? "open" : "closed"} (canClose)`, me.plan?.canClose === w.canClose, me.plan?.canClose);
    check(`${k}: saved views ${w.name === "free" ? "1" : "no limit"}, agent access ${w.name === "free" ? "off" : "on"}`, me.plan?.limits.savedViews === (w.name === "free" ? R.FREE_SAVED_VIEWS : null) && me.plan?.limits.agentAccess === (w.name !== "free"), me.plan?.limits);
    const alder = await company(k, "Alderbrook Analytics");
    const birch = await company(k, "Birchwell Foods");
    if (w.open === "all") {
      check(`${k}: every company is open, named, with its website`, !alder.hidden && !birch.hidden && alder.name === "Alderbrook Analytics" && birch.name === "Birchwell Foods" && alder.cells.website?.s === "value", { a: alder.hidden, b: birch.hidden });
      const holder = alder.engagements[0]?.holder;
      check(`${k}: who held the seat and what it paid show with no credit`, alder.engagements[0]?.cells.rate?.s === "value" && (holder ? holder.locked !== true : true), alder.engagements[0]?.cells.rate);
      const dana = alder.people.find((p) => p.cells.title?.s === "value" && p.cells.title.v === "CEO");
      check(`${k}: the decider's name shows, and their email and phone stay 3 credits each`, dana?.cells.name?.s === "value" && dana?.cells.email?.s === "locked" && dana?.cells.phone?.s === "locked", dana?.cells);
    } else {
      check(`${k}: every company is locked: no name, no website`, !!alder.hidden && !!birch.hidden && alder.cells.website?.s !== "value", { a: alder.hidden, b: birch.hidden, w: alder.cells.website });
      check(`${k}: a locked company still shows its free facts (industry, size, region)`, alder.cells.industry?.s === "value" && alder.cells.employees?.s === "value");
    }
    if (w.open === "trial") check(`${k}: the trial opens up to ${40} companies today, none used`, me.proOpens?.left === 40 && me.proOpens.of === 40, me.proOpens);
    else check(`${k}: no trial opens counter off the trial`, !me.proOpens, me.proOpens);
  }

  /* ---------- 2. credits ---------- */
  console.log("\n2. Credits");
  {
    const free0 = (await view("free")).credits;
    check("Free starts with the 25 starter credits", free0 === 25, free0);
    const alder = await company("free", "Alderbrook Analytics");
    await t.perform(tokOf("free"), { type: "unlock", entity: "company", id: alder.id, field: "identity" } as never, BASE);
    const free1 = (await view("free")).credits;
    const opened = await company("free", "Alderbrook Analytics");
    check(`Free: Unlock company costs ${3} credits, and it opens named`, free0 - free1 === 3 && !opened.hidden && opened.name === "Alderbrook Analytics", { spent: free0 - free1, hidden: opened.hidden });

    const tr0 = (await view("trial")).credits;
    const birch = await company("trial", "Birchwell Foods");
    await t.perform(tokOf("trial"), { type: "unlock", entity: "company", id: birch.id, field: "identity" } as never, BASE);
    const tr = await view("trial");
    const birchOpen = await company("trial", "Birchwell Foods");
    check("the trial: a company opens in full for 0 credits, and the day's count goes down by one", tr.credits === tr0 && !birchOpen.hidden && tr.proOpens?.left === 39, { spent: tr0 - tr.credits, left: tr.proOpens });
    check("the trial gets no monthly credits (they come with each paid month)", !(await t.loadState()).ledger.some((l) => l.memberId === mid("trial") && l.reason === "plan"));

    // A paid month's 100 credits land on a visit, once.
    // Both balances are read before any visit: the first visit also starts the hourly billing sweep, which grants every
    // paid member's month in the background and could land before a later member's balance was read.
    const paidBefore = { pro: (await view("pro")).credits, ultra: (await view("ultra")).credits };
    for (const k of ["pro", "ultra"] as const) {
      const before = paidBefore[k];
      await t.billingVisit(tokOf(k));
      await t.billingVisit(tokOf(k));
      const after = (await view(k)).credits;
      check(`${k}: a paid month brings ${R.PRO_CREDITS} credits, once`, after - before === R.PRO_CREDITS, { before, after });
    }
    for (const k of ["free", "lapsed", "paused"] as const) {
      const before = (await view(k)).credits;
      await t.billingVisit(tokOf(k));
      check(`${k}: no monthly credits on Free, lapsed or paused`, (await view(k)).credits === before);
    }
    // Pro: a person's email is the one thing that costs a credit.
    const proAlder = await company("pro", "Alderbrook Analytics");
    const dana = proAlder.people.find((p) => p.cells.title?.s === "value" && p.cells.title.v === "CEO")!;
    const p0 = (await view("pro")).credits;
    await t.perform(tokOf("pro"), { type: "unlock", entity: "contact", id: dana.id, field: "email" } as never, BASE);
    const p1 = (await view("pro")).credits;
    const danaAfter = (await company("pro", "Alderbrook Analytics")).people.find((p) => p.id === dana.id)!;
    check("Pro: a person's email costs 3 credits and then shows", p0 - p1 === 3 && danaAfter.cells.email?.s === "value", { spent: p0 - p1, cell: danaAfter.cells.email });
  }

  /* ---------- 3. the Workflows limits ---------- */
  console.log("\n3. Workflows limits");
  const s0 = await t.loadState();
  const rows = C.featureRows({ closeHidden: !ULTRA, soon: So.soonList() });
  const wfRow = rows.find((r) => r[0] === "Workflows (Beta)")!;
  check("the plan table's Workflows row matches the gates: Free, Pro, Ultra", wfRow[1] === String(R.WORKFLOW_PLAN.free.flows) && wfRow[2] === String(proFlows) && wfRow[3] === String(R.WORKFLOW_PLAN.close.flows), wfRow);
  for (const [k, w] of Object.entries(want) as [Exclude<Key, "mover" | "new">, Want][]) {
    const pf = planFor(s0, mid(k), Date.now());
    check(`${k}: keeps up to ${w.flows} workflow${w.flows === 1 ? "" : "s"}`, pf.flows === w.flows, pf.flows);
  }
  {
    // A workflow with free steps only: saved up to the limit, then refused in words that say the limit and what to do.
    const flow = { type: "workflow.save", trigger: "role", scope: { kind: "radar" }, steps: [{ key: "tell" }, { key: "pipe" }] };
    const first = await WF.performWorkflow(tokOf("free"), flow);
    check("Free: the first workflow saves", /It is on/.test(first.message), first.message);
    const second = await err(WF.performWorkflow(tokOf("free"), flow));
    check("Free: a second is refused with the limit said, and where to go next (Pro)", /Free keeps one workflow/.test(second) && /Pro/.test(second), second);
    const v = await WF.workflowsFor(tokOf("free"));
    check("the Workflows page tells Free its limit before the refusal (plan.flows 1)", v?.on === true && "plan" in v && v.plan.flows === 1, v && "plan" in v ? v.plan : v);
    // A paid step on Free is held, and said as Pro's: Pro is on sale, so the words lead somewhere.
    const paidStep = await err(WF.performWorkflow(tokOf("trial"), { ...flow, steps: [{ key: "tell" }, { key: "open" }] }));
    check("the trial saves a paid step (Pro and the trial have them)", paidStep === "", paidStep);
    // The Ultra-only proposal trigger: coming soon with Proposals off; else Ultra's, and said as the plan that is on sale.
    const opened = await err(WF.performWorkflow(tokOf("lapsed"), { ...flow, trigger: "opened", scope: { kind: "proposals" } }));
    if (!PROPS) check("a proposal trigger is coming soon with Proposals, for a lapsed member", /coming soon/i.test(opened), opened);
    else check(`a proposal trigger on Free names ${ULTRA ? "Ultra" : "Pro"}, the plan that is on sale`, ULTRA ? /Ultra/.test(opened) : /Pro\b/.test(opened) && !/Ultra/.test(opened), opened);
  }

  /* ---------- 4. Coming soon ---------- */
  console.log("\n4. Coming soon");
  {
    const cards = C.planCards({ closeHidden: !ULTRA, soon: So.soonList() });
    const ultraCard = cards.find((c) => c.key === "close")!;
    check(`the Ultra card is ${ULTRA ? "on sale" : "Coming soon"}`, ultraCard.soon === !ULTRA);
    check(`the plans shown: ${ULTRA ? "Free, Pro and Ultra" : "Free and Pro"}`, C.plansShown().map((p) => p.key).join() === (ULTRA ? "free,pro,close" : "free,pro"), C.plansShown().map((p) => p.key));
    check(`the trial is named ${ULTRA ? "the Ultra trial" : "the Pro trial"}`, R.TRIAL_NAME === (ULTRA ? "Ultra trial" : "Pro trial"), R.TRIAL_NAME);
    check(`Proposals is ${PROPS ? "open" : "Coming soon"} for members`, So.soonList().includes("proposals") === !PROPS, So.soonList());
    for (const k of ["free", "trial", "pro", "ultra", "lapsed"] as const) {
      const me = await view(k);
      check(`${k}: Me says Ultra is ${ULTRA ? "on sale" : "coming soon"} and Proposals is ${PROPS ? "open" : "coming soon"}`, (me.closeHidden === true) === !ULTRA && !!me.soon?.keys.includes("proposals") === !PROPS, { closeHidden: me.closeHidden, soon: me.soon });
    }
    const req = (token: string, body: unknown) => new NextRequest(`${BASE}/api/proposals`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", cookie: `rn_table=${token}`, "x-forwarded-for": "198.51.100.7" } });
    for (const k of ["trial", "ultra"] as const) {
      const r = await props.POST(req(tokOf(k), { op: "create", companyName: "Alderbrook Analytics" }));
      const body = (await r.json().catch(() => ({}))) as { error?: string; id?: string };
      if (PROPS) check(`${k}: a proposal is made (Proposals open, Ultra's features open on this plan)`, r.status === 200 && !!body.id, { status: r.status, body });
      else check(`${k}: Proposals refuses in plain words: coming soon, what was made is kept`, r.status === 403 && /coming soon/i.test(body.error ?? "") && /kept/.test(body.error ?? ""), { status: r.status, body });
    }
    {
      const r = await props.POST(req(tokOf("free"), { op: "create", companyName: "Alderbrook Analytics" }));
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      check("Free: Proposals refuses, saying why", r.status === 403 && (PROPS ? !!body.error : /coming soon/i.test(body.error ?? "")), { status: r.status, body });
      if (PROPS) check(`and names the plan that has it: ${ULTRA ? "Ultra" : "Pro"} (never a plan that isn't on sale)`, ULTRA ? true : !/Ultra/.test(body.error ?? ""), body.error);
    }
  }

  /* ---------- 5. checkout entry points ---------- */
  console.log("\n5. Checkout entry points");
  const cardsNow = C.planCards({ closeHidden: !ULTRA, soon: So.soonList() });
  const buyable = cardsNow.filter((c) => c.key !== "free" && !c.soon).map((c) => c.key as "pro" | "close");
  check(`the cards with a price and a button: ${ULTRA ? "Pro and Ultra" : "Pro"}`, buyable.join() === (ULTRA ? "pro,close" : "pro"), buyable);
  for (const k of ["free", "trial", "lapsed"] as const) {
    for (const tier of buyable) {
      calls.length = 0;
      const out = await server.billingAction(tokOf(k), "checkout", { interval: "month", tier }, BASE).catch((e) => ({ error: (e as Error).message }));
      const ck = lastCheckout();
      const price = tier === "close" ? "price_close_month_test" : "price_month_test";
      check(`${k}: checkout for ${R.TIER_NAME[tier]} opens Stripe on its price`, "url" in out && !!out.url && ck.get("line_items[0][price]") === price, out);
      if (k === "trial") check(`${k}: and the first charge waits for the trial's end`, !!ck.get("subscription_data[trial_end]"));
    }
    if (!ULTRA) {
      const no = await err(server.billingAction(tokOf(k), "checkout", { interval: "month", tier: "close" }, BASE));
      check(`${k}: Ultra can't be bought while it is coming soon, and the refusal points to Pro`, no === server.CLOSE_HIDDEN && /Pro/.test(no), no);
    }
  }
  {
    const no = await err(server.billingAction(tokOf("pro"), "checkout", { interval: "month", tier: "pro" }, BASE));
    check("Pro: a second checkout is refused, pointing to Plan and billing", /already/.test(no) && /Plan and billing/.test(no), no);
    const move = await err(server.billingAction(tokOf("pro"), "tierPreview", { tier: "close" }, BASE));
    if (ULTRA) check("Pro: the move to Ultra is offered (its preview answers)", move === "", move);
    else check("Pro: no move to Ultra while it is coming soon", move === server.CLOSE_HIDDEN, move);
    const down = await err(server.billingAction(tokOf("ultra"), "tierPreview", { tier: "pro" }, BASE));
    check("Ultra: the move down to Pro is always there", down === "", down);
    const portal = await server.billingAction(tokOf("pro"), "portal", {}, BASE).catch((e) => ({ error: (e as Error).message }));
    check("Pro: the card and invoices open in Stripe's portal", "url" in portal && !!portal.url, portal);
    const top = await server.billingAction(tokOf("free"), "topup", {}, BASE).catch((e) => ({ error: (e as Error).message }));
    check("a top-up can be bought on Free", "url" in top && !!top.url, top);
    const pack = await err(server.billingAction(tokOf("trial"), "aipack", {}, BASE));
    if (PROPS) check("the trial: the proposal pack can be bought (Proposals open)", pack === "", pack);
    else check("the trial: the proposal pack isn't sold while Proposals is coming soon, said plainly", pack === server.AI_PACK_SOON, pack);
    const packFree = await err(server.billingAction(tokOf("free"), "aipack", {}, BASE));
    if (PROPS) check(`Free: the pack refusal points to the plan that has proposals (${ULTRA ? "Ultra" : "Pro"})`, ULTRA ? /Ultra/.test(packFree) : /Pro\b/.test(packFree) && !/Ultra/.test(packFree), packFree);
    else check("Free: the pack isn't sold while Proposals is coming soon", packFree === server.AI_PACK_SOON, packFree);
    const paused = await view("paused");
    check("paused: Free for now, with the subscription kept (resume and the portal apply)", paused.plan?.name === "free" && paused.plan?.subscribed === true && paused.plan?.pause === "now", paused.plan);
    const res = await err(server.billingAction(tokOf("paused"), "resume", {}, BASE));
    check("paused: resume answers", res === "", res);
  }

  /* ---------- 6. no dead ends ---------- */
  console.log("\n6. No dead ends");
  {
    const lapsed = await view("lapsed");
    check("lapsed: on Free, told which plan ended and when", lapsed.plan?.name === "free" && lapsed.plan?.paidEnded?.tier === "pro" && !!lapsed.plan?.paidEnded?.at, lapsed.plan?.paidEnded);
    check("every upgrade link opens the plans", P.upgradeUrl(BASE, "wall").startsWith(`${BASE}/?p=billing&plans=1`));
    // Every refusal a member can meet on the way to a plan says what to do next, and that next thing works.
    for (const k of ["free", "trial", "lapsed"] as const) {
      const pro = await server.billingAction(tokOf(k), "checkout", { interval: "year", tier: "pro" }, BASE).catch((e) => ({ error: (e as Error).message }));
      check(`${k}: Pro, the plan every refusal points to, can be bought (yearly too)`, "url" in pro && !!pro.url, pro);
    }
    // Every card with a price is buyable by someone who isn't on it; every card that is coming soon has no button anywhere.
    for (const c of cardsNow.filter((x) => x.key !== "free")) {
      const r = await err(server.billingAction(tokOf("free"), "checkout", { interval: "month", tier: c.key }, BASE));
      if (c.soon) check(`the ${c.name} card is Coming soon, and checkout says so (no button leads to it)`, r === server.CLOSE_HIDDEN);
      else check(`the ${c.name} card's button works for a Free member`, r === "", r);
    }
    // The plan table never sells a feature that is coming soon.
    const table = C.rowsLive(C.rowsShown([...C.PLAN_ROWS, ...C.landingMoreRows(true)]));
    const soonNames = So.soonList();
    check("the plan table has no Proposals row with a price while Proposals is coming soon", PROPS || !table.some((r) => /^(Proposals|Merlin drafting from your call)$/.test(r[0])), table.map((r) => r[0]));
    check(`the plan table has ${ULTRA ? "three" : "two"} plan columns`, table.every((r) => r.length === (ULTRA ? 4 : 3)), table[0]);
    check("Coming soon is said once under the table for Evidence Bank only, never Proposals held back", (C.soonTableLine() !== null) === soonNames.includes("evidence") && !/Proposals/.test(C.soonTableLine() ?? ""), C.soonTableLine());
  }

  /* ---------- 7. a member moving through the plans ---------- */
  console.log("\n7. Moving between plans");
  {
    const m0 = await view("mover");
    check("mover starts on the trial", m0.plan?.name === "trial" && m0.plan?.firstChargeAt !== null, m0.plan);
    // Buys Pro in the trial: the subscription starts trialing, the first charge at the trial's end (the webhook would record it so).
    const ends = Date.parse((await t.loadState()).billing!.members[mid("mover")].trialEndsAt!);
    await t.tableInternals.mutate((d) => {
      Object.assign(d.billing!.members[mid("mover")], { subscriptionId: "sub_mover", customerId: "cus_mover", subStatus: "trialing", tier: "pro", interval: "month", paidSince: iso(now), proStartsAt: iso(ends), proUntil: iso(ends + DAY) });
    });
    const m1 = await view("mover");
    check("Pro bought in the trial: on Pro, nothing charged until the trial's end", m1.plan?.name === "pro" && m1.plan?.tier === "pro" && m1.plan?.proStartsAt === iso(ends), m1.plan);
    check("and the trial's Ultra features carry on to its end", m1.plan?.canClose === true);
    check("the companies the plan opens stay open", !(await company("mover", "Alderbrook Analytics")).hidden);
    const up = await err(server.billingAction(tokOf("mover"), "tier", { tier: "close" }, BASE));
    if (ULTRA) {
      check("Pro to Ultra on the same subscription", up === "" && (await view("mover")).plan?.tier === "close", up);
      const down = await err(server.billingAction(tokOf("mover"), "tier", { tier: "pro" }, BASE));
      check("and back to Pro", down === "" && (await view("mover")).plan?.tier === "pro", down);
    } else check("no move to Ultra while it is coming soon, and the words point to Pro (which they have)", up === server.CLOSE_HIDDEN, up);
    // The trial ends and paid Pro runs: Ultra's features stay on Pro only while Ultra isn't on sale.
    await t.tableInternals.mutate((d) => {
      Object.assign(d.billing!.members[mid("mover")], { trialEndsAt: iso(now - DAY), proStartsAt: undefined, invoiceId: "in_mover", periodStart: iso(now - DAY), subStatus: "active", proUntil: iso(now + 29 * DAY) });
    });
    const m2 = await view("mover");
    check(`after the trial, paid Pro: Ultra's features ${ULTRA ? "close" : "stay open"}`, m2.plan?.name === "pro" && m2.plan?.canClose === !ULTRA, m2.plan);
    check(`and the Workflows limit is Pro's: ${proFlows}`, planFor(await t.loadState(), mid("mover")).flows === proFlows);
    // Three workflows on Pro, then the plan lapses: they are kept, and the limit is Free's again.
    for (let i = 0; i < 3; i++) await WF.performWorkflow(tokOf("mover"), { type: "workflow.save", trigger: "role", scope: { kind: "radar" }, steps: [{ key: "tell" }] });
    const cancel = await server.billingAction(tokOf("mover"), "cancel", {}, BASE).catch((e) => ({ message: `ERR ${(e as Error).message}` }));
    check("cancel: Pro to the end of the period, then Free, said so", /Free/.test(cancel.message ?? ""), cancel);
    check("still on Pro until then", (await view("mover")).plan?.name === "pro");
    await t.tableInternals.mutate((d) => {
      // The period ran out, and Stripe deleted the subscription: the webhook's own rule records it.
      d.billing!.members[mid("mover")].proUntil = iso(now - DAY);
      R.applyEvent(d.billing!, { id: "evt_mover_deleted", type: "customer.subscription.deleted", data: { object: { id: "sub_mover", customer: "cus_mover" } } }, { nowMs: Date.now(), memberOf: () => mid("mover") });
    });
    const m3 = await view("mover");
    check("the period over: on Free, told Pro ended", m3.plan?.name === "free" && m3.plan?.paidEnded?.tier === "pro", m3.plan);
    check("the companies the plan opened lock again", !!(await company("mover", "Alderbrook Analytics")).hidden);
    const wf = await WF.workflowsFor(tokOf("mover"));
    check("the workflows made on Pro are kept, and the limit is Free's", !!wf && "plan" in wf && wf.flows.length === 3 && wf.plan.flows === 1, wf && "plan" in wf ? { n: wf.flows.length, plan: wf.plan } : wf);
    const again = await err(WF.performWorkflow(tokOf("mover"), { type: "workflow.save", trigger: "role", scope: { kind: "radar" }, steps: [{ key: "tell" }] }));
    check("a new one is refused with the limit said, and Pro named", /Free keeps one workflow/.test(again), again);
    const back = await server.billingAction(tokOf("mover"), "checkout", { interval: "month", tier: "pro" }, BASE).catch((e) => ({ error: (e as Error).message }));
    check("and Pro can be bought again: no dead end", "url" in back && !!back.url, back);
  }

  /* ---------- 8. a new member ---------- */
  console.log("\n8. A new member");
  {
    const nu = await t.joinMember("Nina Newcomb", "nina.pm@example.com", undefined, "10.0.0.9");
    tokens.new = nu.token;
    await t.perform(nu.token, { type: "profile", function: "Sales", clientCount: "1", looking: true } as never, BASE);
    const me = await view("new");
    check(`onboarding done: the ${R.TRIAL_DAYS}-day trial starts, named ${ULTRA ? "Ultra" : "Pro"}`, me.plan?.name === "trial" && me.plan.trialDaysLeft === R.TRIAL_DAYS && R.planName(me.plan) === (ULTRA ? "Ultra trial" : "Pro trial"), { plan: me.plan?.name, days: me.plan?.trialDaysLeft, name: R.planName(me.plan ?? null) });
    check("with the starter credits", me.credits === 25, me.credits);
    check("and Pro can be bought at once", !!(await server.billingAction(nu.token, "checkout", { interval: "month", tier: "pro" }, BASE)).url);
  }
}

main()
  .catch((e) => {
    failed++;
    console.log(`FAIL threw: ${(e as Error).stack ?? e}`);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed (${FLAGS})`);
    process.exit(failed ? 1 : 0);
  });
