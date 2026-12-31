/**
 * After the trial (lib/afterTrial.ts, app/post/ui3/AfterTrial.tsx, app/post/LockedPair.tsx,
 * app/post/ui3/ConfirmQueue.tsx, lib/table.ts confirmQueueOf). In process, on a made-up seed and
 * state in a temporary data dir; fetch is replaced, so nothing leaves the machine.
 *
 *   npx tsx scripts/test-aftertrial.mts      exits 1 on any failure
 *
 * Covered:
 *  - the lane: aha, halfway, gave, quiet, the tie order, only once the trial ended into Free
 *  - Home's card for each lane: the Pro card with their own counts and one button, Connect your
 *    network before Pro, the earning card with their credits and up to 3 easy facts; no discount
 *  - the locked pair: Free only, at a company that fits, at zero credits too; never on the trial or Pro
 *  - the confirm queue: never their own facts, never a fact the rules won't pay, never a locked
 *    company's name, a Yes earns 1 credit, the cap said at the moment it applies
 *  - Admin Health: members by lane, counts only
 *  - copy: no em dashes, no "we", no AI words
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

// The pages import their stylesheets: in this process a stylesheet is nothing.
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-aftertrial-"));
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();

/* ---------- the made-up seed ---------- */
const co = (id: string, name: string, industry: string, employees: string, hq: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry, employees, revenue: "$5M–$20M", hq } });
const seed = {
  builtAt: ago(60),
  members: [
    { id: "mem_dana", name: "Dana Vale", email: "dana.vale@example.com", title: "Fractional VP Sales", token: "tok-dana-after" },
    { id: "mem_ari", name: "Ari Quill", email: "ari.quill@example.com", title: "Fractional CMO", token: "tok-ari-after" },
    { id: "mem_bo", name: "Bo Fenn", email: "bo.fenn@example.com", title: "Fractional CFO", token: "tok-bo-after" },
    { id: "mem_cy", name: "Cy Moor", email: "cy.moor@example.com", title: "Fractional COO", token: "tok-cy-after" },
  ],
  companies: [
    co("c_held", "Harbor Loom", "SaaS", "51–200", "Denver, CO"),
    co("c_pipe", "Pinewick Labs", "Fintech", "11–50", "Austin, TX"),
    co("c_fit", "Fable Orchard", "SaaS", "51–200", "Austin, TX"),
    co("c_far", "Farrow Goods", "Retail", "201–500", "Miami, FL"),
  ],
  engagements: [
    { id: "e_held", companyId: "c_held", verified: false, fields: { source: "Member success story", operator: "Dana Vale", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: "2023-02", status: "Ended", end: "2023-11" } },
    { id: "e_fit", companyId: "c_fit", verified: false, fields: { source: "Member success story", operator: "Gale Harrow", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: "2024-01", status: "Ended", end: "2024-09" } },
    { id: "e_far", companyId: "c_far", verified: false, fields: { source: "Member success story", operator: "Hal Penn", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2024-01", status: "Ended", end: "2024-09" } },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

const fv = (value: string, by: string, at = ago(3)) => ({ value, by, at, status: "live" });
const state = {
  ledger: [] as unknown[],
  values: {
    // Another member's facts on companies Dana knows: her seat's company, her pipeline, her function and ideal client.
    "c_held.revenue": fv("$20M–$50M", "mem_ari", ago(2)),
    "c_pipe.industry": fv("Fintech", "mem_ari", ago(2)),
    "c_fit.employees": fv("51–200", "mem_ari", ago(4)),
    "e_fit.hours": fv("20", "mem_ari", ago(5)),
    // A company she doesn't know: never asked.
    "c_far.industry": fv("Retail", "mem_ari", ago(1)),
    // Not a plain pick (a link): never asked.
    "c_held.linkedin": fv("linkedin.com/company/harbor-loom", "mem_ari", ago(1)),
    // Her own fact: never asked.
    "c_held.motion": fv("Sales-led", "mem_dana", ago(1)),
    // Already verified by three members: the rules pay nobody now, so never asked.
    "c_fit.revenue": fv("$5M–$20M", "mem_ari", ago(30)),
  } as Record<string, unknown>,
  unlocks: {},
  verifications: { "c_fit.revenue": ["mem_bo", "mem_cy", "mem_x"] },
  confirms: { "c_fit.revenue": { for: ago(30), win: ["mem_bo", "mem_cy", "mem_x"], at: ago(20) } },
  seen: {},
  profiles: {
    mem_dana: { function: "Sales", onboarded: true, icp: { industries: ["SaaS"], employees: [], revenue: [], countries: [] } },
    mem_ari: { function: "Marketing", onboarded: true },
    mem_bo: { function: "Finance", onboarded: true },
    mem_cy: { function: "Operations", onboarded: true },
  },
  pipeline: { mem_dana: { entries: [{ id: "d1", companyId: "c_pipe", stage: "reach", channel: "email", to: {}, source: "manual", dates: { reach: ago(10) }, via: {}, due: null, follow: 0, lastOut: ago(10), seen: {}, notes: [], log: [] }] } },
  billing: {
    members: {
      // Dana's trial ended six days ago, never paid: Free now.
      mem_dana: { trialStartedAt: ago(20), trialEndsAt: ago(6) },
      // Bo is mid-trial: no lane, no queue.
      mem_bo: { trialStartedAt: ago(3), trialEndsAt: ago(-11) },
    },
    events: [],
    payments: [],
    ended: [],
  },
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_ID_SECRET: "aftertrial-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_after",
  STRIPE_WEBHOOK_SECRET: "whsec_test_after",
  STRIPE_PRICE_MONTH: "price_month_after",
  STRIPE_PRICE_YEAR: "price_year_after",
  RN_UI2: "off",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RESEND_API_KEY", "RN_EMAIL_FROM"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const code = (f: string) => src(f).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");

async function main() {
  const A = await import("../lib/afterTrial");
  const t = await import("../lib/table");
  const T = t.tableInternals;

  /* ---------- the lane ---------- */
  console.log("\nThe lane");
  const f0 = { network: false, drafted: false, pipeline: false, gave: false, notLooking: false };
  check("aha: warm paths found (network connected) and a note drafted", A.laneOf({ ...f0, network: true, drafted: true }) === "aha");
  check("halfway: a pipeline and no network", A.laneOf({ ...f0, pipeline: true }) === "halfway");
  check("gave: seats or facts added in the trial", A.laneOf({ ...f0, gave: true }) === "gave");
  check("quiet: nothing else", A.laneOf(f0) === "quiet" && A.laneOf({ ...f0, network: true }) === "quiet" && A.laneOf({ ...f0, drafted: true }) === "quiet");
  check("quiet: not looking for a client, with nothing that comes first", A.laneOf({ ...f0, notLooking: true }) === "quiet");
  check("tie order: aha before halfway, gave", A.laneOf({ ...f0, network: true, drafted: true, pipeline: true, gave: true }) === "aha");
  check("tie order: halfway before gave", A.laneOf({ ...f0, pipeline: true, gave: true }) === "halfway");
  check("tie order: gave before quiet (not looking)", A.laneOf({ ...f0, gave: true, notLooking: true }) === "gave");
  check("a pipeline with a network connected is not halfway", A.laneOf({ ...f0, pipeline: true, network: true }) === "quiet");
  check("the order is aha, halfway, gave, quiet", A.LANES.join(",") === "aha,halfway,gave,quiet");

  // From the state Merlin keeps: the journey's done states and the trial's ledger.
  const base = { ledger: [], profiles: {}, engagements: [], seatInvites: [], conversations: [], pipeline: {}, network: {}, personDrafts: {}, billing: { members: { m: { trialStartedAt: ago(20), trialEndsAt: ago(6) } }, events: [], payments: [], ended: [] } } as never as Parameters<typeof A.laneFacts>[0];
  const withS = (o: Record<string, unknown>) => ({ ...(base as object), ...o }) as never as Parameters<typeof A.laneFacts>[0];
  const nowMs = Date.now();
  check("state: Google connected and a drafted note is aha", A.afterTrialLane(withS({ network: { m: { google: { status: "ok" } } }, personDrafts: { m: { p1: {} } } }), "m", nowMs) === "aha");
  check("state: the LinkedIn file counts as a network; a sent note counts as drafted", A.afterTrialLane(withS({ paths: { m: { linkedin: {} } }, pipeline: { m: { entries: [{ companyId: "c", dates: { sent: ago(10) } }] } } }), "m", nowMs) === "aha");
  check("state: a target and nothing connected is halfway", A.afterTrialLane(withS({ pipeline: { m: { entries: [{ companyId: "c", dates: {} }] } } }), "m", nowMs) === "halfway");
  check("state: a fact added in the trial is gave", A.afterTrialLane(withS({ ledger: [{ memberId: "m", reason: "fill", delta: 1, ref: "c.industry", at: ago(10) }] }), "m", nowMs) === "gave");
  check("state: a seat added in the trial is gave", A.afterTrialLane(withS({ engagements: [{ id: "e", by: "m", at: ago(12), companyId: "c" }] }), "m", nowMs) === "gave");
  check("state: a fact added before the trial, or taken back, is not gave", A.afterTrialLane(withS({ ledger: [{ memberId: "m", reason: "fill", delta: 1, ref: "c.x", at: ago(40) }, { memberId: "m", reason: "fill", delta: 0, ref: "c.y", at: ago(10), undone: true }] }), "m", nowMs) === "quiet");
  check("state: not looking is quiet", A.afterTrialLane(withS({ profiles: { m: { looking: false } } }), "m", nowMs) === "quiet");
  const mid = withS({ billing: { members: { m: { trialStartedAt: ago(3), trialEndsAt: ago(-11) } } } });
  const paid = withS({ billing: { members: { m: { trialStartedAt: ago(20), trialEndsAt: ago(6), paidSince: ago(7), proUntil: ago(-20), subscriptionId: "sub_1" } } } });
  check("no lane mid-trial, after paying, or with no trial", A.afterTrialLane(mid, "m", nowMs) === null && A.afterTrialLane(paid, "m", nowMs) === null && A.afterTrialLane(withS({ billing: { members: {} } }), "m", nowMs) === null);

  // Dana in the app: a target on her list, nothing connected.
  const vDana = await t.buildView("tok-dana-after");
  check("Me.plan.afterTrial: Dana (a target, no network) is halfway, with her trial's counts", vDana.me?.plan?.afterTrial?.lane === "halfway" && typeof vDana.me?.plan?.afterTrial?.numbers.opened === "number", vDana.me?.plan?.afterTrial);
  const vBo = await t.buildView("tok-bo-after");
  check("Me.plan.afterTrial is left out mid-trial", !vBo.me?.plan?.afterTrial);

  /* ---------- Admin Health ---------- */
  console.log("\nAdmin Health");
  const H = await import("../lib/health");
  let live: Parameters<typeof H.healthStats>[0]["s"] | null = null;
  await T.mutate((s) => {
    live = structuredClone(s);
  });
  const hs = H.healthStats({ s: live!, nowMs, starter: 25, entityOf: () => "company", isMember: () => true, billing: true });
  check("members by lane, counts only", JSON.stringify(hs.plans.lanes) === JSON.stringify({ aha: 0, halfway: 1, gave: 0, quiet: 0 }), hs.plans.lanes);
  check("the lanes carry no name or id", !/mem_|Dana/.test(JSON.stringify(hs.plans.lanes)));
  check("Admin Health shows the four counts in Plans", /title="After the trial"/.test(src("app/post/admin2/Portal.tsx")) && /"Found warm paths and drafted"/.test(src("app/post/admin2/Portal.tsx")) && /h\.plans\.lanes\?\.quiet/.test(src("app/post/admin2/Portal.tsx")));

  /* ---------- the confirm queue ---------- */
  console.log("\nThe confirm queue");
  const q = await t.confirmQueueFor("tok-dana-after");
  const keys = (q?.items ?? []).map((x) => `${x.entity}:${x.field}:${x.company.name ?? x.company.described}`);
  const raw = JSON.stringify(q);
  check("asks about facts on her seat's company, her pipeline, and her function and ideal client", !!q && q.items.some((x) => x.why === "seat") && q.items.some((x) => x.why === "pipeline") && q.items.some((x) => x.why === "fit"), keys);
  check("in that order: a seat she held first, then her pipeline, then fit", (q?.items ?? []).map((x) => x.why).join(",") === "seat,pipeline,fit,fit", keys);
  check("never her own fact", !(q?.items ?? []).some((x) => x.field === "motion"));
  check("never a company she doesn't know", !(q?.items ?? []).some((x) => x.company.id === T.pubId("c_far")) && !/Farrow|Retail company/.test(raw));
  check("never a fact the rules won't pay (already verified)", !(q?.items ?? []).some((x) => x.field === "revenue" && x.company.id === T.pubId("c_fit")));
  check("never a link or a locked field", !(q?.items ?? []).some((x) => x.field === "linkedin" || x.field === "website"));
  check("at most 5", (q?.items.length ?? 0) <= 5);
  check("a locked company is described, never named", !/Pinewick|Fable Orchard|pipe\.example|fit\.example/.test(raw) && (q?.items ?? []).some((x) => x.company.name === null && /^A Fintech company, 11–50 people, TX$/.test(x.company.described)), q?.items.map((x) => x.company));
  check("her own seat's company is named (it is hers)", (q?.items ?? []).some((x) => x.company.name === "Harbor Loom"));
  check("a seat's fact says which seat", (q?.items ?? []).some((x) => x.entity === "engagement" && x.seat === "Sales"));
  const qBo = await t.confirmQueueFor("tok-bo-after");
  check("nothing on the trial (Free only)", qBo?.items.length === 0);
  check("signed out: nothing", (await t.confirmQueueFor("tok-nobody")) === null);

  const bal0 = (await t.buildView("tok-dana-after")).me!.credits;
  const pipeItem = q!.items.find((x) => x.why === "pipeline")!;
  const r = await t.perform("tok-dana-after", { type: "verify", entity: pipeItem.entity, id: pipeItem.id, field: pipeItem.field } as never);
  const bal1 = (await t.buildView("tok-dana-after")).me!.credits;
  check("Yes is the existing confirm, and earns 1 credit", bal1 === bal0 + 1 && /Confirmed/.test(r.message), { bal0, bal1, m: r.message });
  const q2 = await t.confirmQueueFor("tok-dana-after");
  check("a fact she confirmed leaves the queue", !(q2?.items ?? []).some((x) => x.id === pipeItem.id && x.field === pipeItem.field));
  check("Ari never sees his own facts", ((await t.confirmQueueFor("tok-ari-after"))?.items ?? []).every((x) => !["c_held", "c_pipe", "c_fit"].map(T.pubId).includes(x.company.id) || false));

  // The cap: 25 earned in the last 24 hours. The queue says so; a Yes earns nothing more.
  await T.mutate((s) => {
    for (let k = 0; k < 24; k++) (s.ledger as unknown[]).push({ memberId: "mem_dana", delta: 1, reason: "fill", ref: `c_held.x${k}`, at: new Date(Date.now() - 3_600_000).toISOString() });
  });
  const q3 = await t.confirmQueueFor("tok-dana-after");
  check("the queue reads 25 earned today, at the cap", q3?.earned === 25 && q3.cap === 25, { earned: q3?.earned, cap: q3?.cap });
  check("the cap's words, said at that moment", A.capWords(25) === "You've earned 25 credits today. You can earn more tomorrow.");
  const fitItem = q3!.items.find((x) => x.why === "fit")!;
  const bal2 = (await t.buildView("tok-dana-after")).me!.credits;
  await t.perform("tok-dana-after", { type: "verify", entity: fitItem.entity, id: fitItem.id, field: fitItem.field } as never);
  const bal3 = (await t.buildView("tok-dana-after")).me!.credits;
  check("past the cap a Yes earns nothing (the existing rules)", bal3 === bal2, { bal2, bal3 });
  const cq = code("app/post/ui3/ConfirmQueue.tsx");
  check("the card shows the cap's words at the cap, in place of the list", /atCap \?/.test(cq) && /capWords\(q\.cap\)/.test(cq) && /role="status"/.test(cq));
  check("the card hides when there is nothing to confirm", /if \(!items\.length && !\(atCap && answered\)\) return null;/.test(cq));
  check("Yes is the verify action, No the report action; big buttons", /type: "verify"/.test(cq) && /type: "report"/.test(cq) && /\.cq-yn \.m-btn \{[^}]*min-height: 44px/.test(src("app/post/post.css")));
  check("Free only, through the authenticated table API", /planKind\(me\) === "free"/.test(cq) && /\/api\/table\?confirm=1/.test(cq) && /searchParams\.get\("confirm"\)/.test(src("app/api/table/route.ts")) && /confirmQueueFor\(token\)/.test(src("app/api/table/route.ts")));
  check("Home draws the queue", /<ConfirmQueueCard \/>/.test(src("app/post/ui3/Home.tsx")));

  /* ---------- the cards, on screen ---------- */
  console.log("\nHome's card for each lane");
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { UiCtx, CellUiCtx } = await import("../app/post/ui");
  const { AppCtxProvider } = await import("../app/post/shell/pages");
  const { AfterTrialCard, easyFacts } = await import("../app/post/ui3/AfterTrial");
  const M = await import("../app/post/model");
  const noop = () => {};
  const meOf = (plan: Record<string, unknown> | null, o: Record<string, unknown> = {}) =>
    ({ id: "m", name: "Dana Vale", credits: 7, unlocksLeft: 100, freeCompany: false, earned24h: 0, earnCap: 25, icp: { industries: ["SaaS"], employees: [], revenue: [], countries: [] }, function: "Sales", plan, ...o }) as never;
  const uiFor = (me: unknown, fits = true) => ({ me, act: async () => ({ ok: true, message: "" }), layout: "desktop", busy: new Set(), flash: new Set(), pulse: null, unlock: async () => true, unlockMany: async () => true, edit: noop, fill: async () => true, openCompany: noop, openAdd: noop, isHidden: () => true, fitsLocked: () => fits, holdsSeat: () => false, addable: () => [], seats: { n: 0, missing: 0 }, openSeats: noop, openPage: noop, contact: null });
  const vD = await t.buildView("tok-dana-after");
  const infos = M.deriveAll(vD.companies);
  const draw = (el: unknown, me: unknown, fits = true) =>
    renderToStaticMarkup(
      React.createElement(
        AppCtxProvider,
        { value: { me, infos, byId: new Map(infos.map((i) => [i.c.id, i])), start: { runJourney: noop } } as never },
        React.createElement(UiCtx.Provider, { value: uiFor(me, fits) as never }, React.createElement(CellUiCtx.Provider, { value: uiFor(me, fits) as never }, el as never)),
      ),
    );
  const freePlan = (lane: string, numbers = { opened: 16, notes: 3, conversations: 0 }) => ({ name: "free", tier: "free", afterTrial: { lane, numbers } });
  const card = (lane: string, numbers?: { opened: number; notes: number; conversations: number }) => {
    const me = meOf(freePlan(lane, numbers));
    return draw(React.createElement(AfterTrialCard, { after: (me as { plan: { afterTrial: unknown } }).plan.afterTrial } as never), me);
  };
  const aha = card("aha");
  const buttons = (h: string) => (h.match(/<button/g) ?? []).length;
  check("aha: the Pro card with her own trial numbers", /data-lane="aha"/.test(aha) && />16(<\/span>)?<\/b>companies opened free/.test(aha) && />3(<\/span>)?<\/b>notes sent/.test(aha), aha);
  check("aha: a count of 0 is left out (no invented numbers)", !/conversations started/.test(aha));
  check("aha: one button, to choose Pro, at its own price", buttons(aha) === 1 && />Choose Pro/.test(aha) && /Pro is \$59 a month, or \$590 a year\./.test(aha));
  check("aha: no discount, no comeback offer", !/%|off|discount|half price|comeback|beta/i.test(aha.replace(/<[^>]+>/g, " ")));
  const half = card("halfway");
  check("halfway: Connect your network first, then the Pro card", /data-at="network"/.test(half) && half.indexOf("Connect your network") < half.indexOf("Choose Pro") && half.indexOf("data-at=\"network\"") < half.indexOf("data-at=\"pro\""));
  check("halfway: the network is the one primary", (half.match(/m-btn-primary/g) ?? []).length === 1 && /m-btn m-btn-primary"[^>]*>Connect your network/.test(half));
  for (const lane of ["gave", "quiet"]) {
    const h = card(lane);
    check(`${lane}: the earning card, with her credits and "Add a fact, earn a credit"`, /data-at="earn"/.test(h) && />7<\/b> credits/.test(h) && /Add a fact, earn a credit/.test(h) && !/Choose Pro/.test(h), h);
  }
  const none = card("aha", { opened: 0, notes: 0, conversations: 0 });
  check("aha with nothing counted: no numbers at all", !/at-nums/.test(none) && />Choose Pro/.test(none));
  // The easy facts: her seat's company first, then her pipeline; never a locked company.
  const fakeCo = (id: string, o: { hidden?: boolean; yours?: boolean; empty?: string[] }) =>
    ({ c: { id, name: `Name ${id}`, hidden: !!o.hidden, cells: Object.fromEntries(M.COMPANY_FILL.map((f) => [f, { s: o.empty?.includes(f) ? "empty" : "value", v: "x" }])) }, engs: o.yours ? [{ id: `e_${id}`, yours: true, cells: { function: { s: "value", v: "Sales" }, type: { s: "empty" }, start: { s: "empty" } } }] : [] }) as never;
  const ef = easyFacts([fakeCo("p1", { empty: ["industry"] }), fakeCo("h1", { yours: true, empty: ["revenue"] }), fakeCo("lk", { hidden: true, empty: ["industry"] })], ["p1", "lk"]);
  check("easy facts: up to 3, her seat's company first, then her pipeline", ef.length === 3 && ef[0].fact.id === "e_h1" && ef[1].fact.id === "e_h1" && ef[2].fact.id === "h1", ef.map((x) => `${x.fact.id}.${x.fact.field}`));
  const ef2 = easyFacts([fakeCo("p1", { empty: ["industry"] }), fakeCo("lk", { hidden: true, empty: ["industry"] })], ["lk", "p1"]);
  check("easy facts: a locked company is never one (nothing can be added there)", ef2.length === 1 && ef2[0].fact.id === "p1");
  const home = src("app/post/ui3/Home.tsx");
  check("Home: the lane's card takes the journey's place once the trial ended into Free", /me\.plan\?\.afterTrial \? \([^<]*<Fold name="free"[^\n]*>\s*<AfterTrialCard after=\{me\.plan\.afterTrial\} step=\{slot\?\.is === "step" \? slot\.step\.key : null\} \/>\s*<FreeToday me=\{me\} \/>\s*<\/Fold>\s*\) : day\?\.reply \? null : \(\s*(?:\/\/[^\n]*\s*)?<PathRow carded=/.test(home));
  check("Home: one guide at a time, the journey waits while Your first reply is on the page", home.split("<PathRow").length === 2 && /const first = !!day && !day\.reply && !!firstTarget\(day\);/.test(home));
  check("the trial-ended card and email keep their words", /Your \{TRIAL_NAME\} ended\./.test(src("app/post/Today.tsx")) && /Your \$\{TRIAL_NAME\} is over/.test(src("lib/billing/emails.ts")));

  /* ---------- the locked pair ---------- */
  console.log("\nThe locked pair");
  const { UnlockCompany } = await import("../app/post/company/sections/Unlock");
  const { CrystalOpen } = await import("../app/post/CrystalOpen");
  const { UnlockCompanyCell } = await import("../app/post/Tables");
  const lockedId = T.pubId("c_fit");
  const unlockOn = (me: unknown, fits = true) => draw(React.createElement(UnlockCompany, { id: lockedId, rate: false, roles: false }), me, fits);
  const freeMe = meOf({ name: "free", tier: "free" });
  const pair = unlockOn(freeMe);
  check("Free, a company that fits: two choices side by side", /data-locked-pair/.test(pair) && /Open for 3 credits/.test(pair) && /Open every company with Pro/.test(pair) && pair.indexOf("Open for 3 credits") < pair.indexOf("Open every company with Pro"), pair);
  const work = unlockOn(meOf({ name: "free", tier: "free" }, { coTabs: true }));
  check("with the new Companies page on, the pair says Unlock company", /Unlock company/.test(work) && !/Open for 3 credits/.test(work) && /Open every company with Pro/.test(work), work);
  check("one line of copy", (pair.match(/<p /g) ?? []).length === 1 && /Pro opens every company, no credits\./.test(pair));
  const broke = unlockOn(meOf({ name: "free", tier: "free" }, { credits: 0 }));
  check("at zero credits: the same pair, never a dead end", /Open for 3 credits/.test(broke) && /Open every company with Pro/.test(broke) && !/disabled=""[^>]*>Open for 3 credits/.test(broke));
  check("a company that doesn't fit keeps the plain unlock", !/data-locked-pair/.test(unlockOn(freeMe, false)));
  check("never on the trial", !/data-locked-pair/.test(unlockOn(meOf({ name: "trial", tier: "close" }, { proOpens: { left: 30, of: 40 } }))));
  check("never on Pro or Close", !/data-locked-pair/.test(unlockOn(meOf({ name: "pro", tier: "pro" }, { openAll: true }))) && !/data-locked-pair/.test(unlockOn(meOf({ name: "pro", tier: "close" }, { openAll: true }))));
  check("never with billing off (no plan)", !/data-locked-pair/.test(unlockOn(meOf(null))));
  const crystalPaid = draw(React.createElement(CrystalOpen, { id: lockedId }), meOf({ name: "free", tier: "free" }, { crystal: "used" }));
  check("Crystal Ball's paid open draws the same pair", /data-locked-pair/.test(crystalPaid), crystalPaid);
  const crystalFree = draw(React.createElement(CrystalOpen, { id: lockedId }), meOf({ name: "free", tier: "free" }, { crystal: "one" }));
  check("Crystal Ball's free one a day stays free (no pair)", !/data-locked-pair/.test(crystalFree));
  const fitInfo = infos.find((i) => i.c.id === lockedId)!;
  const cell = draw(React.createElement(UnlockCompanyCell, { i: fitInfo }), freeMe);
  check("a table row: its lock opens the pair", /lkp-lock/.test(cell) && /aria-haspopup="dialog"/.test(cell), cell);
  check("the record drawer, the record page, Crystal Ball, Radar, Warm paths and the role draw UnlockCompany or CrystalOpen (one shared pair)", [
    ["app/post/Drawer.tsx", /<UnlockCompany id=\{c\.id\}/],
    ["app/post/company/sections/Record.tsx", /<UnlockCompany id=\{c\.id\}/],
    ["app/post/company/CompanyPage.tsx", /<UnlockCompany id=\{c\.id\}/],
    ["app/post/crystal/CrystalBall.tsx", /<UnlockCompany id=\{i\.c\.id\}/],
    ["app/post/Radar.tsx", /<UnlockCompany id=\{i\.c\.id\}/],
  ].every(([f, re]) => (re as RegExp).test(src(f as string))));
  // Owner 2026-12-14: the company page has one button for a locked company, Unlock with its price; at zero credits it opens the wall (with Pro).
  // The company page's one button, drawn (owner 2026-12-14): Unlock · 3 credits with the lock, the same at zero credits (its tap opens the wall).
  const { UnlockCoButton } = await import("../app/post/ui3/UnlockCoButton");
  const unlockBtn = (me: unknown) => draw(React.createElement(UnlockCoButton, { i: fitInfo }), me);
  const ubFree = unlockBtn(freeMe);
  check("the company page's Open: one lime button, the lock, \"Open · 3 credits\" (the ui3 glossary, button audit #14), no pair", (ubFree.match(/<button/g) ?? []).length === 1 && /class="m-btn m-btn-primary"/.test(ubFree) && /<svg/.test(ubFree) && /Open · 3 credits/.test(ubFree) && !/Unlock/.test(ubFree) && !/data-locked-pair/.test(ubFree), ubFree);
  const ubBroke = unlockBtn(meOf({ name: "free", tier: "free" }, { credits: 0 }));
  check("at zero credits it keeps its label and stays a button to tap (the tap opens the wall)", /Open · 3 credits/.test(ubBroke) && !/disabled/.test(ubBroke), ubBroke);
  const ubDay = unlockBtn(meOf({ name: "free", tier: "free" }, { freeCompany: true }));
  check("Free's company of the day: the same button says it is free", /Open free · 1 left today/.test(ubDay), ubDay);
  // Stress test (Dec 21, 2026): on the trial the company is named already; the button says what opening adds, never "Unlock".
  const ubTrial = unlockBtn({ ...(freeMe as object), proOpens: { left: 39, of: 40 } });
  check("the trial's button says what opening adds, with today's opens left, and never Unlock", />See who decides<\/button>/.test(ubTrial) && /<small[^>]*>39 companies left today<\/small>/.test(ubTrial) && !/Unlock/.test(ubTrial), ubTrial);
  check("the company page: one Unlock button, on the top card, no second spend under the name", !/<LockedPair /.test(src("app/post/ui3/Company.tsx")) && (src("app/post/ui3/company/Top.tsx").match(/<UnlockCoButton i=\{i\}/g) ?? []).length === 1 && !/<UnlockCoButton /.test(src("app/post/ui3/Company.tsx")));
  check("Target companies and the first-visit table use the pair too", /<LockedPairCell id=\{i\.c\.id\}/.test(src("app/post/ui3/Targets.tsx")) && /<LockedPair id=\{heroRow\.i\.c\.id\}/.test(src("app/post/workbench/CompaniesWorkbench.tsx")));
  check("search results open the record, whose unlock is the pair", /onClick=\{\(\) => onOpen\(x\.i\.c\.id\)\}/.test(src("app/post/search/SearchResults.tsx")));
  check("Pro goes to the existing plans flow", /openPlans\("locked"\)/.test(code("app/post/LockedPair.tsx")) && /locked: "Every company open"/.test(src("app/post/Billing.tsx")));
  check("the spend is the existing unlock (its own confirm and undo)", /ui\.unlock\(\{ entity: "company", id, field: "identity" \}/.test(code("app/post/LockedPair.tsx")));
  check("the fit flag is the ideal client's own (fitsIcp)", /fitsIcp\(me\.icp, c\)/.test(src("app/post/TradingPost.tsx")));
  check("44px targets", /\.lkp \.lkp-btn \{[^}]*min-height: 44px/.test(src("app/post/post.css")) && /\.at-acts \.m-btn,\s*\.cq-yn \.m-btn \{[^}]*min-height: 44px/.test(src("app/post/post.css")));

  /* ---------- copy ---------- */
  console.log("\nCopy");
  const files = ["lib/afterTrial.ts", "lib/afterTrialWords.ts", "app/post/LockedPair.tsx", "app/post/ui3/AfterTrial.tsx", "app/post/ui3/ConfirmQueue.tsx"];
  const strings = files.map((f) => (code(f).match(/"[^"\n]*"|`[^`]*`|>[^<>{}\n]+</g) ?? []).join("\n")).join("\n");
  const words = [aha, half, card("gave"), pair, broke].map((h) => h.replace(/<[^>]+>/g, " ")).join("\n") + strings;
  check("no em dashes", !/—/.test(words) && !files.some((f) => /—/.test(code(f))));
  check("no \"we\" (Merlin speaks as Merlin)", !/\b(we|we're|we've|our|us|We|We're|We've|Our|Us)\b/.test(words.replace(/className="[^"]*"/g, "")), words.match(/\b(we|we're|we've|our|us|We|We're|We've|Our|Us)\b/g));
  check("no AI words", !/\bAI\b|artificial|\bLLM\b|\bGPT\b|\bagent\b|machine learning|Claude|ChatGPT/.test(words));
  check("a locked company is never named on screen in the queue (described)", /x\.company\.name \?\? x\.company\.described/.test(cq));
  check("nothing sends without a tap: the queue only acts on Yes or No", (cq.match(/c\.act\(/g) ?? []).length === 2 && /onClick=\{\(\) => void answer\(x, true\)\}/.test(cq) && /onClick=\{\(\) => void answer\(x, false\)\}/.test(cq));

  console.log(`\n${passes} passed, ${failures} failed`);
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    process.exit(failures ? 1 : 0);
  });
