/**
 * Every company a member could help, past hire or not (RN_NEED, lib/need.ts; owner, Dec 31, 2026). In process, on made-up companies and
 * people in a temporary folder; fetch is replaced, so nothing leaves the machine.
 *
 *   npx tsx scripts/test-need.mts            exits 1 on any failure
 *   npx tsx scripts/test-need.mts --lists    prints each made-up member's lists too, before and after
 *
 * Covered:
 *  - who has it, and nobody's list, number or answer moves while it is off
 *  - Opportunities, its number in the sidebar and find_clients count a company with a dated sign in the member's function, with no hire
 *    and no way in; never for a raise alone, a state with no day, a closed posting, another ideal client, their own client, "Not for
 *    me", either "Not now", a closed deal or a firm that places fractionals
 *  - on Free only the companies their Crystal Ball lists, described and never named
 *  - a confirmed fractional hire is a Fractional seat that started, and nothing else
 *  - "Same" takes the work itself, at the same kind of buyer
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { oneDay } from "./oneDay.mjs";

await oneDay(2);
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 1200)}`}`);
};
const same = (name: string, got: readonly string[], want: readonly string[]) => check(name, [...got].sort().join() === [...want].sort().join(), { got: [...got].sort(), want: [...want].sort() });

const dir = mkdtempSync(path.join(tmpdir(), "rn-need-"));
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const dago = (d: number) => ago(d).slice(0, 10);

/* ---------- the made-up world ---------- */
const TOK = { vera: "tok-need-vera-01", marcus: "tok-need-marcus1", dana: "tok-need-dana-01", renee: "tok-need-renee-1" };
type Who = keyof typeof TOK;
const people: [Who, string, string][] = [["vera", "Vera Tran", "RevOps"], ["marcus", "Marcus Bell", "Sales"], ["dana", "Dana Whitfield", "Sales"], ["renee", "Renee Oduya", "Sales"]];
const companies: { id: string; fields: Record<string, string> }[] = [];
const co = (id: string, name: string, more: Record<string, string> = {}) => companies.push({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Denver, CO", ...more } });
co("c_seat", "Alderbrook Labs");
co("c_raise", "Birchwell Software");
co("c_both", "Coppervale Health");
co("c_arrive", "Dunmere Freight");
co("c_retail", "Harborline Data", { industry: "Retail" });
co("c_client", "Juniper Field");
co("c_notme", "Kestrel Bio");
co("c_snooze", "Larkfield Energy");
co("c_later", "Millbrook AI");
co("c_lost", "Norwood Dental");
co("c_closed", "Pinecrest Labs");
co("c_gap", "Alderbrook Field");
co("c_open", "Birchwell Freight");
co("c_expired", "Coppervale Labs");
// Merlin found its open role 4 days ago; the board dates it 300 days back.
co("c_oldpost", "Fernhill Data");
co("c_quiet", "Dunmere Bio");
co("c_hired", "Harborline Energy");
co("c_working", "Juniper Data");
// A Sales leader is in place full-time at each of these.
co("c_ledfirst", "Larkfield Data");
co("c_lednew", "Millbrook Labs");
co("c_ledgone", "Norwood Labs");
co("c_ledquiet", "Pinecrest Data");
// A fractional holds the Sales seat at these.
co("c_heldnew", "Alderbrook Freight");
co("c_heldold", "Birchwell Bio");
co("c_heldonly", "Coppervale Data");
co("c_tenure", "Dunmere Labs");
// Too big for a "first hire" to be believed: nothing read of its team page, a page that agrees, and one with a leader on it.
co("c_bigfirst", "Coppervale Works", { employees: "201–500" });
co("c_bigpage", "Dunmere Works", { employees: "201–500" });
co("c_bigled", "Juniper Works", { employees: "1,001–5,000" });
co("c_biglead", "Larkfield Works", { employees: "201–500" });
/** Renee's: more companies with a sign than Free's ten. */
const MANY = Array.from({ length: 16 }, (_, k) => `c_many${String.fromCharCode(97 + k)}`);
MANY.forEach((id, k) => co(id, `Kestrel Works ${k}`, { industry: "Fintech" }));

const role = (t: string, f: string, d: number, more: Any = {}) => ({ t, u: `https://jobs.example/${encodeURIComponent(t)}/${d}`, s: dago(d), f, ...more });
const first = (d: number) => ({ at: ago(1), roles: [role("Account Executive", "Sales", d, { c: { first: true } })] });
const lead = { level: "VP", kind: "full-time", how: "team page", url: "https://led.example/team", seenAt: ago(4), title: "VP Sales" };
const ledSales = { status: "found", checkedAt: ago(4), ok: true, hash: "h", hashAt: ago(40), team: true, teamAt: ago(4), readAt: ago(4), v: 9, functions: { Sales: lead } };
const month = (d: number) => dago(d).slice(0, 7);
const vp = { at: ago(1), roles: [role("VP of Sales", "Sales", 3, { l: 1 })] };
const raise = (companyId: string, d: number) => ({ companyId, fileNum: `021-${companyId}`, accessions: [`acc-${companyId}`], filed: dago(d), lastFiled: dago(d), firstSale: dago(d + 2), sold: 6_000_000, offered: 6_000_000, band: "$5M–$20M", round: "equity", industry: "Other Technology", at: ago(d) });
const entry = (id: string, companyId: string, stage: string) => ({ id, companyId, stage, channel: "email", to: {}, source: "record", dates: { [stage]: ago(3) }, via: { [stage]: "you" }, seen: { seats: [] }, due: null, follow: 0, lastOut: null, notes: [], log: [], createdAt: ago(3), updatedAt: ago(3) });
const eng = (id: string, companyId: string, fields: Record<string, string>) => ({ id, companyId, verified: false, fields: { source: "Member success story", ...fields } });
const icp = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [] };

writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: ago(300),
    members: people.map(([k, name, fn]) => ({ id: `m_${k}`, name, email: `${k}@example.com`, title: `Fractional ${fn} leader`, token: TOK[k] })),
    companies,
    engagements: [
      eng("e_client1", "c_client", { operator: "Marcus Bell", role: "Fractional CRO", function: "Sales", type: "Fractional", start: "2025-02", status: "Active" }),
      eng("e_client2", "c_client", { operator: "Vera Tran", role: "Fractional VP RevOps", function: "RevOps", type: "Fractional", start: "2025-02", status: "Active" }),
      eng("e_open", "c_open", { source: "Job board", role: "Fractional VP of Sales", function: "Sales", type: "Fractional", status: "Open role", start: dago(4).slice(0, 7) }),
      eng("e_oldpost", "c_oldpost", { source: "Job board", role: "Fractional VP of Sales", function: "Sales", type: "Fractional", status: "Open role", start: dago(4).slice(0, 7) }),
      eng("e_held1", "c_heldnew", { operator: "Quinn Past", role: "Fractional CRO", function: "Sales", type: "Fractional", start: month(100), status: "Active" }),
      eng("e_held2", "c_heldold", { operator: "Quinn Past", role: "Fractional CRO", function: "Sales", type: "Fractional", start: month(0), status: "Active" }),
      eng("e_held3", "c_heldonly", { operator: "Quinn Past", role: "Fractional CRO", function: "Sales", type: "Fractional", start: month(100), status: "Active" }),
      eng("e_held4", "c_tenure", { operator: "Quinn Past", role: "Fractional CRO", function: "Sales", type: "Fractional", start: month(372), status: "Active" }),
      eng("e_hired", "c_hired", { operator: "Quinn Past", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2023-02", end: "2024-01", status: "Ended" }),
    ],
    contacts: [],
  }),
);
/** Kept with a morning's email: the posting it stood for is on no careers page now. */
const keptRow = (c: string) => ({ k: `lseat:gone:${c}`, c, kind: "leader-seat", l: "posted a VP of Sales role", b: "High", w: "An interim leader often bridges the search.", a: dago(4), s: 0.6 });
/** Kept the same way: a raise (what it reads goes with the daily run), a job that came down, and a state with no day. */
const keptRows = [
  keptRow("c_closed"),
  { k: "fund:gone:c_raise", c: "c_raise", kind: "funding", l: "raised $6M", b: "Medium", w: "Money in usually means hiring.", a: dago(10), s: 0.3 },
  { k: "role:gone1", c: "c_expired", kind: "role", l: "open role: Fractional VP of Sales", b: "High", w: "They are looking now.", a: dago(9), s: 0.9 },
  { k: "gap:gone:c_gap", c: "c_gap", kind: "gap", l: "has no Sales leader on its team page", b: "Low", w: "Nobody leads it yet.", o: 1, s: 0.2 },
];
const deals = { entries: [entry("pl1", "c_later", "notnow"), entry("pl2", "c_lost", "lost"), entry("pl3", "c_working", "reach")], intros: [] };
const out = { c_notme: { r: "notme", at: ago(0.01) } };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(people.map(([k]) => [`m_${k}`, ago(1)])),
    profiles: {
      m_vera: { function: "RevOps", onboarded: true, icp },
      m_marcus: { function: "Sales", onboarded: true, icp },
      m_dana: { function: "Sales", onboarded: true },
      m_renee: { function: "Sales", onboarded: true, icp: { ...icp, industries: ["Fintech"] } },
    },
    careerRoles: {
      ...Object.fromEntries(["c_seat", "c_retail", "c_client", "c_notme", "c_snooze", "c_later", "c_lost", "c_working", ...MANY].map((id) => [id, vp])),
      c_both: { at: ago(1), roles: [role("Salesforce Administrator, CRM Migration", "RevOps", 6), role("HubSpot to Salesforce Migration Analyst", "RevOps", 8)] },
      c_bigfirst: first(5), c_bigpage: first(5), c_bigled: first(5), c_biglead: vp,
      c_ledfirst: first(5), c_heldnew: first(5), c_heldold: first(20),
      c_ledquiet: { at: ago(1), roles: [role("Go-to-Market Engineer", "Sales", 5), role("Account Executive", "Sales", 80)] },
      c_heldonly: { at: ago(1), roles: [role("Office Coordinator", "Operations", 6)] },
      c_closed: { at: ago(1), roles: [role("Office Coordinator", "Operations", 6)] },
    },
    leaders: { c_bigpage: { ...ledSales, functions: {} }, c_bigled: ledSales, c_ledfirst: ledSales, c_lednew: ledSales, c_ledgone: ledSales, c_ledquiet: ledSales, c_gap: { status: "found", checkedAt: ago(4), ok: true, hash: "h", hashAt: ago(40), team: true, teamAt: ago(4), readAt: ago(4), v: 9, functions: { Marketing: { level: "VP", kind: "full-time", how: "team page", url: "https://gap.example/team", seenAt: ago(4), title: "VP Marketing" }, Technology: { level: "VP", kind: "full-time", how: "team page", url: "https://gap.example/team", seenAt: ago(4), title: "CTO" } } } },
    leaderArrivals: [{ companyId: "c_arrive", fn: "Sales", kind: "full-time", level: "VP", at: ago(5) }, { companyId: "c_lednew", fn: "Sales", kind: "full-time", level: "VP", at: ago(5) }],
    leaderDepartures: [{ companyId: "c_ledgone", fn: "Sales", kind: "full-time", level: "VP", at: ago(6) }],
    scan: { lastRunAt: ago(0.2), sources: [], roles: { e_oldpost: { engagementId: "e_oldpost", companyId: "c_oldpost", firstSeen: ago(4), lastSeen: ago(0.2), closedAt: null, url: "https://jobs.example/oldpost", source: "Greenhouse", postedAt: ago(300) } } },
    funding: { lastRunAt: null, lastRunDay: null, days: {}, events: [], raises: [raise("c_raise", 10), raise("c_both", 12)] },
    pipeline: { m_marcus: deals, m_vera: deals },
    moves: Object.fromEntries(["m_marcus", "m_vera"].map((m) => [m, { done: {}, snoozed: { c_snooze: new Date(NOW + 5 * DAY).toISOString() }, months: {} }])),
    radar: { members: Object.fromEntries(["m_marcus", "m_vera"].map((m) => [m, { sent: {}, out, days: { [dago(2)]: keptRows } }])) },
    billing: {
      members: {
        ...Object.fromEntries(["m_vera", "m_marcus", "m_dana"].map((m) => [m, { proUntil: new Date(NOW + 20 * DAY).toISOString(), interval: "month", paidSince: ago(40), subscriptionId: `sub_${m}` }])),
        m_renee: { trialStartedAt: ago(30), trialEndsAt: ago(16) },
      },
      events: [], payments: [], ended: [],
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "need-test-id-secret", RN_PUBLIC_URL: "https://merlin.example", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_SCHEDULER: "0", RN_ADMIN_EMAILS: "vera@example.com",
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_madeup", STRIPE_WEBHOOK_SECRET: "whsec_madeup", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y", RN_EVIDENCE_SOON: "0",
});
for (const k of ["RN_NEED", "RN_HOME3", "RN_SETUP3", "RN_FIRST_REPLY", "DATABASE_URL", "RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_VIEWS", "RN_LIST_INDEX", "RN_PLAN"]) delete process.env[k];
globalThis.fetch = (async () => new Response("no network", { status: 599 })) as typeof fetch;

const T = await import("../lib/table");
const TP = await import("../lib/targetsPage");
const TM = await import("../app/post/ui3/targetsModel");
const J = await import("../lib/mcp/jobs");
const MV = await import("../lib/movesView");
const NS = await import("../lib/needSigns");
const PM = await import("../app/post/model");
const { pathsView } = await import("../lib/paths");
const { warmView } = await import("../lib/paths/ways");
const pub = (id: string) => T.tableInternals.pubId(id);
const idOf = new Map(companies.map((c) => [pub(c.id), c.id]));
const names = (xs: readonly string[]) => xs.map((x) => idOf.get(x) ?? x);

/** RN_NEED as asked, with nothing kept from before. */
const as = async <X,>(v: "1" | "owner" | null, f: () => Promise<X>): Promise<X> => {
  if (v) process.env.RN_NEED = v;
  else delete process.env.RN_NEED;
  for (const [k] of people) TP.forgetTargets(`m_${k}`);
  const { forgetView } = await import("../lib/mcp/view");
  for (const [k] of people) forgetView(`m_${k}`);
  return f();
};
const opps = async (k: Who) => names((await TP.targetsPage(TOK[k], TM.targetsAsk({ tab: "opps" }), 0, 200))!.targets.rows.map((r) => r.id));
/** The sidebar's number, worked out as the browser does: the table, the ways in and the signs the read of them carries. */
const sidebar = async (k: Who) => {
  const [v, p, w, signs] = await Promise.all([T.buildView(TOK[k]), pathsView(TOK[k]) as Any, warmView(TOK[k]) as Any, NS.needNow(TOK[k])]);
  const entries = (await T.loadState()).pipeline?.[`m_${k}`]?.entries ?? [];
  const set = (stages: string[], not = false) => new Set(entries.filter((e) => stages.includes(e.stage) !== not).map((e) => pub(e.companyId)));
  const infos = PM.deriveAll(v.companies);
  return TM.targetLists(TM.targetRows(TM.baseRows(infos, v.me!), v.me!, { counts: p?.on ? p.counts : null, warm: w?.on ? w.rows : null, lockedAt: w?.on ? w.lockedAt ?? null : null, signs: signs?.signs ?? null, off: signs?.off ?? null, inPipe: set(["lost", "notnow"], true), open: set(["lost", "notnow", "won"], true) })).opps.length;
};
const ctx = async (k: Who) => ({ member: (await T.memberForToken(TOK[k]))!, origin: "https://merlin.example" }) as Any;
const found = async (k: Who, a: Any = {}) => (await J.findClients(await ctx(k), { limit: 10, ...a })) as Any;
const foundIds = async (k: Who, a: Any = {}) => names(((await found(k, a)).clients as Any[]).map((c) => c.company_id));

console.log("\n1. Off");
const before: Record<string, { opps: string[]; clients: string[] }> = {};
for (const [k] of people) before[k] = await as(null, async () => ({ opps: await opps(k), clients: await foundIds(k) }));
const offJson = await as(null, async () => JSON.stringify([(await T.buildView(TOK.marcus)).me, await found("marcus")]));
check("off: no signs are read", (await as(null, () => NS.needSigns(TOK.marcus))) === null);
check("off: Opportunities is hiring now, or a good fit with a way in, and nothing else", before.marcus.opps.includes("c_open") && !before.marcus.opps.includes("c_seat"), before.marcus.opps);
check("off: a member is told nothing of it", !/strict|A Sales sign/.test(offJson));

console.log("\n2. Who has it");
check("owner: the owner, and no other member", (await as("owner", () => NS.needSigns(TOK.vera))) !== null && (await as("owner", () => NS.needSigns(TOK.marcus))) === null);
check("any other value is off", (await as("on" as Any, () => NS.needSigns(TOK.vera))) === null);

console.log("\n3. Opportunities");
const after: Record<string, { opps: string[]; clients: string[] }> = {};
for (const [k] of people) after[k] = await as("1", async () => ({ opps: await opps(k), clients: await foundIds(k) }));
const more = (k: Who) => after[k].opps.filter((x) => !before[k].opps.includes(x));
same("Sales: a sales leader seat posted", more("marcus").filter((x) => x !== "c_working"), ["c_seat", "c_ledfirst", "c_lednew", "c_heldnew"]);
check("one that is already a target stays in the list", after.marcus.opps.includes("c_working") && after.vera.opps.includes("c_working"));
same("RevOps: the same seat, a systems move with a raise beside it, a new sales leader and a GTM engineer role", more("vera").filter((x) => x !== "c_working"), ["c_seat", "c_both", "c_arrive", "c_lednew", "c_ledquiet"]);
check("a first sales hire is only a Low guess of RevOps work: Crystal Ball lists it, Opportunities does not", !after.vera.opps.includes("c_ledfirst") && (await as("1", async () => names((await MV.crystalPage(TOK.vera, null, "30d"))!.rows.map((r) => r.id)))).includes("c_ledfirst"));
for (const [id, why] of [["c_raise", "a raise alone"], ["c_gap", "a state with no day"], ["c_closed", "a posting that closed"], ["c_retail", "another ideal client"], ["c_client", "their own client"], ["c_notme", "Not for me"], ["c_snooze", "Not now on a move"], ["c_later", "a deal at Not now"], ["c_lost", "a lost deal"], ["c_expired", "a job that came down"], ["c_quiet", "nothing dated there"]])
  check(`never for ${why}`, !after.marcus.opps.includes(id) && !after.vera.opps.includes(id));
check("the ones that counted before all still do", people.every(([k]) => before[k].opps.every((x) => after[k].opps.includes(x))));
const ball = await as("1", async () => names((await MV.crystalPage(TOK.marcus, null, "30d"))!.rows.map((r) => r.id)));
check("a raise alone, a state with no day and a closed posting stay in Crystal Ball", ["c_raise", "c_gap", "c_closed"].every((x) => ball.includes(x)), ball);
check("a new member with no ideal client gets every sign in their function", more("dana").includes("c_retail") && more("dana").includes("c_seat") && !more("dana").includes("c_raise"), more("dana"));
for (const k of ["vera", "marcus", "dana", "renee"] as Who[]) check(`${k}: the sidebar says the list's own number`, (await as("1", () => sidebar(k))) === after[k].opps.length, after[k].opps.length);
process.env.RN_LIST_INDEX = "off";
for (const k of ["vera", "marcus", "renee"] as Who[]) check(`${k}: the list worked out from every row is the same`, (await as("1", () => opps(k))).join() === after[k].opps.join());
delete process.env.RN_LIST_INDEX;

console.log("\n3b. The seat is taken");
const signs = await as("1", () => NS.needSigns(TOK.marcus));
const signAt = (id: string) => signs!.get(pub(id));
check("a leader in place, and a first team being hired: work beside them, at its own strength", !!signAt("c_ledfirst")?.beside && signAt("c_ledfirst")?.band !== "Low", signAt("c_ledfirst"));
check("their own function's new leader is news too", signAt("c_lednew")?.kind === "arrival" && !!signAt("c_lednew")?.beside, signAt("c_lednew"));
check("a leader left and another is in place: no opening", !after.marcus.opps.includes("c_ledgone"));
check("a leader in place and no such change: no opening", !after.marcus.opps.includes("c_ledquiet"));
check("a fractional holds the seat, and a first team is hired since: back", !!signAt("c_heldnew")?.beside, signAt("c_heldnew"));
check("the same from before they took it: not back", !after.marcus.opps.includes("c_heldold"));
check("a held seat a year in: in Crystal Ball, not in Opportunities", ball.includes("c_tenure") && !after.marcus.opps.includes("c_tenure"), ball);
check("a held seat and no news: not back", !after.marcus.opps.includes("c_heldonly"));
const balls = async (v: "1" | null) => as(v, async () => new Map((await MV.crystalPage(TOK.marcus, null, "30d"))!.rows.map((r) => [idOf.get(r.id), r])));
const [ballOff, ballOn] = [await balls(null), await balls("1")];
const sigOf = (b: typeof ballOff, id: string, kind: string) => b.get(id)?.sigs?.find((g) => g.kind === kind);
check("off, that first team reads Low and says nothing of it", sigOf(ballOff, "c_ledfirst", "first-seats")?.band === "Low" && ![...ballOff.values()].some((r) => r.sigs?.some((g) => g.beside || g.aside)), sigOf(ballOff, "c_ledfirst", "first-seats"));
const first3 = await as("1", async () => (await MV.crystalPage(TOK.dana, null, "30d"))!.rows);
const dana = new Map(first3.map((r) => [idOf.get(r.id), r]));
check("a first hire at a company over 200 people, team page unread: in Crystal Ball, Low, and no opportunity", sigOf(dana, "c_bigfirst", "first-seats")?.band === "Low" && !more("dana").includes("c_bigfirst"), sigOf(dana, "c_bigfirst", "first-seats"));
check("...with a leader on its team page: no opportunity either", !more("dana").includes("c_bigled") && !sigOf(dana, "c_bigled", "first-seats")?.beside, sigOf(dana, "c_bigled", "first-seats"));
check("...with a team page that lists nobody for sales: it counts", more("dana").includes("c_bigpage") && sigOf(dana, "c_bigpage", "first-seats")?.band !== "Low", sigOf(dana, "c_bigpage", "first-seats"));
check("...a leader seat posted at that size is no first hire: it counts", more("dana").includes("c_biglead"));
check("a leader in place: the dated fact alone, never what a first hire usually needs", /^Sales role posted \w+ \d+$/.test(sigOf(ballOn, "c_ledfirst", "first-seats")?.whyNow ?? "") && /usually needs/.test(sigOf(dana, "c_bigpage", "first-seats")?.whyNow ?? ""), sigOf(ballOn, "c_ledfirst", "first-seats"));
const O = await import("../lib/opportunity");
const RD = await import("../lib/read/theRead");
const oppAt = async (id: string, v: "1" | null, row?: Any) => {
  const view = await as(v, () => T.buildView(TOK.marcus));
  const c = view.companies.find((x) => x.id === pub(id))!;
  const x = { c, facts: PM.coFitFacts(c), row: row ?? (v ? ballOn : ballOff).get(id) ?? null, way: { kind: "none" }, me: view.me!, name: c.name, now: NOW } as Any;
  return { o: O.opportunity(x), r: RD.readOf({ ...x, fn: "Sales" }) };
};
check("a leader just hired: skipped off, not on", (await oppAt("c_lednew", null)).o.skip?.why === "filled" && !(await oppAt("c_lednew", "1")).o.skip, [(await oppAt("c_lednew", null)).o.skip, (await oppAt("c_lednew", "1")).o.skip]);
check("a held seat with another change since: not skipped", !(await oppAt("c_heldonly", "1", { sigs: [{ kind: "migration", line: "Moving its CRM", at: dago(5), beside: true }], kinds: ["migration"] })).o.skip);
check("a leader who left and one in place, a held seat alone: still skipped", (await oppAt("c_ledgone", "1")).o.skip?.why === "filled" && (await oppAt("c_heldonly", "1")).o.skip?.why === "held");
check("the leader in place is the one to write to", (await oppAt("c_ledfirst", "1")).r?.approach.kind === "leader" && (await oppAt("c_lednew", "1")).r?.approach.kind === "leader", [(await oppAt("c_ledfirst", "1")).r?.approach, (await oppAt("c_lednew", "1")).r?.approach]);

const M = await import("../lib/radar/match");
const raw = (more: Any) => ({ key: "k", kind: "arrival", at: ago(5), atMs: NOW - 5 * DAY, companyId: "c", engagementId: null, fn: "Sales", title: null, co: { name: "Kestrel Bio" }, hiredFns: [], ...more }) as Any;
const led = { lead: { teamAt: ago(4), ft: { Sales: { how: "team page", level: "VP", confirmed: true } } } };
const none = { lead: { teamAt: ago(4), ft: {} } };
const me = (more: Any = {}) => ({ memberId: "m", fn: "Sales", icp: null, any: true, before: [], beforeFromMember: false, work: true, ...more }) as Any;
const helpAt = (x: Any, p: Any = me()) => M.scoreFor(raw(x), p, { nowMs: NOW })?.help ?? null;
const joined = { kind: "investor-add-on", fn: null, inv: { firmId: "f", firm: "Northfield Capital", day: dago(5), deal: "add-on" } };
check("two companies joined: a project", helpAt({ ...joined, ...led })?.kinds.join() === "project" && helpAt({ ...joined, ...none })?.why === "joined");
check("a leader left and nobody is in the seat: interim", helpAt({ kind: "departure", ...none })?.kinds.join() === "interim" && helpAt({ kind: "departure" }) === null && helpAt({ kind: "departure", ...led }) === null);
check("money in and nobody in the seat: fractional, and with a leader or an unread team page, no value", helpAt({ kind: "funding", fn: null, ...none })?.kinds.join() === "fractional" && helpAt({ kind: "funding", fn: null }) === null && helpAt({ kind: "funding", fn: null, ...led }) === null);
check("a new leader: a project or advice, never the seat", helpAt(led)?.kinds.join() === "project,advisory");
check("a new leader over 90 days in is no news", M.scoreFor(raw({ ...led, at: ago(95), atMs: NOW - 95 * DAY }), me(), { nowMs: NOW }) === null);
check("the member's own choice of work filters it, and an unclear one is never left out", helpAt(led, me({ wants: ["interim"] })) === null && !!helpAt(led, me({ wants: ["advisory"] })) && !!M.scoreFor(raw({ kind: "departure" }), me({ wants: ["project"] }), { nowMs: NOW }));
const seatOff = M.scoreFor(raw({ kind: "departure", ...led }), me({ work: undefined }), { nowMs: NOW })!;
const seatOn = M.scoreFor(raw({ kind: "departure", ...led }), me(), { nowMs: NOW })!;
check("a leader left and another is in place: as low as it was, on and off", seatOn.score === seatOff.score && seatOn.held === true && seatOn.band === seatOff.band && !seatOn.beside);
for (const [what, sig, fn] of [
  ["sales roles where there were none", raw({ kind: "sales-build", fn: null, build: { from: 0, to: 3, first: true } }), "Sales"],
  ["marketing roles where there were none", raw({ kind: "team-build", fn: "Marketing", team: { from: 0, to: 3 } }), "Marketing"],
] as Any[]) {
  const at = (employees: string, lead: Any) => M.scoreFor({ ...sig, co: { ...sig.co, employees }, ...lead }, me({ fn }), { nowMs: NOW });
  check(`${what}: doubted over 200 people, believed at 51 to 200 and when the team page lists nobody`, !!at("201–500", {})?.doubt && !at("51–200", {})?.doubt && !at("201–500", { lead: { teamAt: ago(4), ft: {} } })?.doubt, at("201–500", {}));
}
check("off: no value, and no row for their own function's new leader", M.scoreFor(raw(led), me({ work: undefined }), { nowMs: NOW }) === null && M.scoreFor(raw({ kind: "departure", ...none }), me({ work: undefined }), { nowMs: NOW })?.help === undefined);

console.log("\n4. find_clients");
check("off: a company is there for a past hire, never for a sign", before.marcus.clients.includes("c_hired") && !before.marcus.clients.includes("c_seat"), before.marcus.clients);
check("on: one with a sign is there with no past hire, before the ones with a hire alone", after.marcus.clients.includes("c_seat") && after.marcus.clients.indexOf("c_seat") < after.marcus.clients.indexOf("c_hired"), after.marcus.clients);
const f = await as("1", () => found("marcus"));
const seat = f.clients.find((c: Any) => idOf.get(c.company_id) === "c_seat");
const line = (await as("1", () => NS.needSigns(TOK.marcus)))!.get(pub("c_seat"))!.line;
check("the reason is Crystal Ball's own line", !!seat && seat.reason.startsWith(line.replace(/\.$/, "")), { seat, line });
check("their own client, a lost deal, a closed posting and a raise alone are not", !["c_client", "c_lost", "c_closed", "c_raise", "c_notme", "c_snooze", "c_later"].some((x) => after.marcus.clients.includes(x) && !before.marcus.clients.includes(x)), after.marcus.clients);
check("another function asked for reads no sign: Crystal Ball reads their own", (await as("1", () => foundIds("marcus", { function: "Finance" }))).join() === (await as(null, () => foundIds("marcus", { function: "Finance" }))).join());
check("the call's own filters hold", !(await as("1", () => foundIds("marcus", { employees: ["11–50"] }))).includes("c_seat"));

{
  const old = async (v: "1" | "owner" | null, k: Who) => (await as(v, () => foundIds(k, { function: "Sales" }))).includes("c_oldpost");
  const was = await old(null, "marcus");
  check("a posting its board dates 300 days back: found while off, and by everybody else while it is the owner's alone", was && (await old("owner", "marcus")), was);
  check("  and not by the owner, nor by anybody once it is on for all", !(await old("owner", "vera")) && !(await old("1", "marcus")), [await old("owner", "vera"), await old("1", "marcus")]);
}

console.log("\n5. Free");
const page = await as("1", () => MV.crystalPage(TOK.renee, null, "30d"));
const listed = names(page!.rows.map((r) => r.id));
const freeMore = more("renee");
check("Crystal Ball lists ten of more", listed.length === 10 && (page as Any).total > 10, listed);
check("only companies it lists count", freeMore.length > 0 && freeMore.length <= 10 && freeMore.every((x) => listed.includes(x)), { freeMore, listed });
const again = await as("1", () => opps("renee"));
check("and still after the page picked today's free one", again.length <= 10 && again.every((x) => listed.includes(x)), { again, listed });
const freeSaid = JSON.stringify(await as("1", async () => [await TP.targetsPage(TOK.renee, TM.targetsAsk({ tab: "opps" }), 0, 200), await found("renee"), [...(await NS.needSigns(TOK.renee))!]]));
const openNow = new Set((await T.buildView(TOK.renee)).companies.filter((c) => !c.hidden).map((c) => idOf.get(c.id)));
const shut = companies.filter((c) => !openNow.has(c.id));
check("no locked company is named, by its name, website or id", shut.length > 10 && !shut.some((c) => freeSaid.includes(c.fields.name) || freeSaid.includes(c.fields.website) || freeSaid.includes(`"${c.id}"`)), shut.filter((c) => freeSaid.includes(c.fields.name)));

console.log("\n6. A confirmed fractional hire");
const FH = await import("../lib/fracHires");
const v = (x: string) => ({ s: "value", v: x });
const s1 = (cells: Record<string, string>, extra: Any = {}): Any => ({ id: "e", source: "Member success story", people: [], cells: Object.fromEntries(Object.entries({ function: "Sales", type: "Fractional", start: "2025-03", status: "Active", ...cells }).filter(([, x]) => x).map(([k, x]) => [k, v(x)])), ...extra });
const kind = (e: Any) => FH.hireKind(e, NOW);
check("a Fractional seat that started, with a holder or with nobody named", kind(s1({ operator: "Quinn Past" })) === "Fractional" && kind(s1({})) === "Fractional");
check("Interim, Advisory and Project are kinds of their own", ["Interim", "Advisory", "Project"].every((k) => kind(s1({ type: k })) === k));
check("not a full-time seat, and not one with no kind", kind(s1({ type: "Full-time" })) === null && kind(s1({ type: "" })) === null);
check("not an open role, a posting with nobody in it, or a service a firm named", kind(s1({ status: "Open role" }, { opened: dago(3) })) === null && kind(s1({}, { source: "Demand scan" })) === null && kind(s1({}, { service: true })) === null);
check("not one that waits to be confirmed", kind(s1({}, { unconfirmed: true })) === null && kind(s1({}, { pending: true })) === null);
check("not one that starts later, or with nothing to say it started", kind(s1({ start: `${new Date(NOW).getUTCFullYear() + 1}-06` })) === null && kind(s1({ start: "", status: "" })) === null && kind(s1({ start: "", status: "Ended" })) === "Fractional");
const rec = (engagements: Any[], more: Any = {}): Any => ({ id: "x", engagements, ...more });
const h = FH.hiresOf(rec([s1({ start: "2024-05" }), s1({ function: "RevOps", start: "2025-03" }), s1({ start: "2025-01" }), s1({ type: "Interim", start: "2026-01" })]), NOW);
check("counts, functions and the month of the last, each kind apart", h.Fractional.n === 3 && h.Fractional.fns.join() === "Sales,RevOps" && h.Fractional.last === "2025-03" && h.Interim.n === 1 && h.Interim.last === "2026-01", h);
check("a firm that places fractionals has none", FH.hiresOf(rec([s1({})], { firm: true }), NOW).Fractional.n === 0 && !FH.hiredLike(rec([s1({})], { firm: true }), {}, NOW));
check("the filter asks one seat for all of it", FH.hiredLike(rec([s1({})]), { fns: ["Sales"] }, NOW) && !FH.hiredLike(rec([s1({ start: "2020-01" }), s1({ function: "RevOps", start: new Date(NOW - 40 * DAY).toISOString().slice(0, 7) })]), { fns: ["Sales"], months: 6 }, NOW) && !FH.hiredLike(rec([s1({ type: "Interim" })]), {}, NOW));
check("a company with no known fractional hire has no label at all", !("NO_HIRE_WORDS" in FH));

console.log("\n7. Same and Close");
const { closestCase } = await import("../lib/evidence/closest");
const E = await import("../lib/evidence/match");
const kase = { industry: "SaaS", size: "51–200", revenue: "", motion: "", fn: "Sales", problems: ["Move off founder-led sales"], workType: [] };
const at = (more: Any = {}) => ({ industry: "", size: "", revenue: "", motion: "", founderLed: false, reasons: [], openFns: [], endedFns: [], ...more });
const label = (co: Any, strict: boolean, c: Any = kase) => E.scoreCase(c, at(co), strict).match.label;
check("one shared fact: Same before, no match now", label({ industry: "SaaS" }, false) === "Same" && label({ industry: "SaaS" }, true) === "Different");
check("two facts about the company and none about the work: no match, three the same: Close", label({ industry: "SaaS", size: "51–200" }, false) === "Same" && label({ industry: "SaaS", size: "51–200" }, true) === "Different" && label({ industry: "SaaS", size: "51–200", revenue: kase.revenue || "$5M–$20M" }, true, { ...kase, revenue: kase.revenue || "$5M–$20M" }) === "Close");
check("one about the work alone: no match, with a similar size: Close", label({ openFns: ["Sales"] }, true) === "Different" && label({ openFns: ["Sales"], size: "201–500" }, true) === "Close");
check("the work, and only one fact about the buyer: Close, never Same", ["Close", "Close", "Close"].join() === [{ industry: "SaaS", openFns: ["Sales"] }, { industry: "SaaS", endedFns: ["Sales"] }, { size: "51–200", reasons: ["Move off founder-led sales"] }].map((x) => label(x, true)).join());
check("the same problem and the same kind of buyer: Same; a seat in their function alone: Close", label({ industry: "SaaS", size: "51–200", openFns: ["Sales"] }, true) === "Close" && label({ industry: "SaaS", size: "201–500", reasons: ["Move off founder-led sales"] }, true) === "Same");
check("the work, the size and the revenue at another kind of company: Close", label({ industry: "Retail", size: "51–200", revenue: "$5M–$20M", motion: "Inside sales", openFns: ["Sales"] }, true, { ...kase, revenue: "$5M–$20M", motion: "Sales-led" }) === "Close");
check("a similar size is not the same", label({ size: "201–500", openFns: ["Sales"] }, true) !== "Same");
check("founder-led work said twice is one fact", label({ founderLed: true, reasons: ["Move off founder-led sales"] }, true, { ...kase, motion: "Founder-led" }) === "Different");
check("off, Close and Different are as they were; on, the same size at another kind of company is no match", label({ industry: "Retail", size: "51–200" }, false) === "Close" && label({ industry: "Retail", size: "51–200" }, true) === "Different" && label({ industry: "Retail" }, true) === "Different");
const proof = { id: "k1", client: "A SaaS company", industry: "SaaS", size: "51–200", revenue: null, fn: "Sales", outcome: { k: "Pipeline", before: "1", after: "2" } };
const work = () => ({ founderLed: false, reasons: [], openFns: ["Sales"], endedFns: [] });
const free = { industry: "SaaS", size: "201–500", work };
check("the page's proof reads the seats only with the switch on", closestCase([proof], { industry: "SaaS", size: "51–200", work })?.same.length === 2 && closestCase([{ ...proof, strict: true as const }], { industry: "SaaS", size: "51–200", work })?.label === "Close" && closestCase([{ ...proof, strict: true as const }], free)?.label !== undefined);

console.log("\n8. The Companies page");
{
  const W = await import("../app/post/ui3/companies/words");
  const CF = await import("../app/post/ui3/companies/filters");
  const on = (d: number) => dago(d);
  const month = (d: number) => ((x) => `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][x.getUTCMonth()]}${x.getUTCFullYear() === new Date(NOW).getUTCFullYear() ? "" : ` ${x.getUTCFullYear()}`}`)(new Date(NOW - d * DAY));
  const says = (kind: string, say: Any, d = 10) => W.sigHead({ kind, line: "The line from before", at: on(d), say } as Any, NOW);
  for (const [k, say, want, d] of [
    ["adjacent", { fn: "Finance" }, "Hired a fractional Finance leader"], ["departure", { fn: "Sales", job: "VP of Sales" }, "No longer lists a VP of Sales"], ["gap", { fn: "Sales" }, "No sales leader listed"], ["gap", { fn: "RevOps" }, "No RevOps leader listed"],
    ["sales-build", { fn: "Sales", n: 5 }, "Hiring 5 salespeople"], ["team-build", { fn: "Marketing", n: 4 }, "Hiring 4 in Marketing"], ["first-seats", { fn: "Marketing", first: 1 }, "Hiring its first marketer"], ["first-seats", { fn: "Finance", first: 1 }, "Making its first Finance hire"],
    ["first-managers", {}, "Hiring managers"], ["first-managers", { n: 3 }, "Hiring 3 managers"], ["headcount", { size: "51\u2013200" }, "Grew to 51\u2013200 people"], ["leader-seat", { fn: "Sales", job: "VP of Sales" }, "Hiring a VP of Sales"], ["stale-seat", { job: "VP of Sales" }, "Still hiring a VP of Sales after 74 days", 74],
    ["stale-seat", { job: "VP of Sales", again: 1 }, "Reposted its VP of Sales job", 74], ["arrival", { fn: "Marketing", job: "CMO" }, "New CMO"], ["leader-change", { fn: "Executive" }, "New CEO"], ["migration", { to: "Salesforce" }, "Switching to Salesforce"], ["migration", { to: "CRM" }, "Switching to a new CRM"],
    ["gtm-ai", {}, "Hiring a GTM engineer"], ["gtm-ai", { first: 1 }, "Hiring its first GTM engineer"], ["partner-program", { job: "Head of Partnerships" }, "Hiring a Head of Partnerships"], ["partner-program", { job: "Head of Partnerships", first: 1 }, "Hiring its first partnerships lead"],
    ["trust", { job: "Head of Security" }, "Hiring a Head of Security"], ["trust", { job: "Head of Security", first: 1 }, "Hiring its first security lead"], ["trust", { job: "Director of Compliance", first: 1 }, "Hiring its first compliance lead"],
    ["sales-build", { fn: "Sales", n: 1 }, "Hiring a salesperson"],
    ["seat-need", { fn: "RevOps", gone: 1 }, "No longer lists a RevOps leader"], ["seat", { fn: "Finance" }, "Fractional Finance role just ended", 60], ["seat", { fn: "Finance" }, `Fractional Finance role ended in ${month(61)}`, 61],
  ] as [string, Any, string, number?][]) check(`says: ${want}`, says(k, say, d) === want, says(k, say, d));
  check("says: No longer lists its CEO", says("departure", { fn: "Executive", job: "CEO" }) === "No longer lists its CEO");
  // Best first, as [kind, fit]. A band is 10,000 apart (lib/idealClient.ts fitOrder).
  const mix = (xs: [string, number][]) => CF.mixed(xs, (x) => x[0] as never, (x) => x[1]).map((x) => `${x[0]}${x[1]}`).join(" ");
  check("mixed: after two of a kind, the best of another that is as good", mix([["hiring", 500], ["hiring", 500], ["hiring", 500], ["hiring", 500], ["gap", 450], ["leader", 400]]) === "hiring500 hiring500 gap450 hiring500 hiring500 leader400");
  check("  never one that fits far less", mix([["hiring", 10500], ["hiring", 10500], ["hiring", 10500], ["gap", 500]]) === "hiring10500 hiring10500 hiring10500 gap500");
  check("  the best with something dated leads, then the best", mix([["fit", 500], ["hiring", 500], ["hiring", 400], ["hiring", 400]]) === "hiring500 fit500 hiring400 hiring400" && mix([["fit", 2], ["fit", 1]]) === "fit2 fit1");
  check("  a fact that is missing leaves the line there was", says("departure", {}) === "The line from before" && says("migration", {}) === "The line from before");
  check("hired: the functions and the month", W.hiredSay(1) === "Hired 1 fractional" && W.hiredSay(4) === "Hired 4 fractionals" && W.hiredLine({ n: 4, fns: ["Marketing", "Finance", "RevOps"], last: "2026-10" }) === "Marketing, Finance and RevOps. Most recent: October 2026." && W.hiredLine({ n: 2, fns: ["Marketing"], last: "2026-05" }) === "Both in Marketing. Most recent: May 2026." && W.hiredLine({ n: 3, fns: ["Marketing"], last: null }) === "All in Marketing." && W.hiredLine({ n: 1, fns: ["Marketing"], last: "2026-10" }) === "In Marketing. Most recent: October 2026.");
  check("never \"bought\", \"left\" or \"No confirmed hire\" in its words", !/\bbought\b|\bleft\b|No confirmed/i.test(JSON.stringify([W.W, Object.values(W.SIG_SAY), W.KNOW_SAY, W.CO_TABS, W.HEADS])));

  const page = (k: Who, a: Any) => as("1", async () => (await TP.targetsPage(TOK[k], TM.targetsAsk({ f: {}, ...a }), 0, 200))!);
  const byOff = (k: Who, a: Any) => as("1", async () => { process.env.RN_LIST_INDEX = "off"; try { return (await TP.targetsPage(TOK[k], TM.targetsAsk({ f: {}, ...a }), 0, 200))!; } finally { delete process.env.RN_LIST_INDEX; } });
  for (const k of ["vera", "marcus", "dana", "renee"] as Who[]) {
    const o = (await page(k, { tab: "opps" })).targets;
    const n = CF.SIGS.map((x) => o.counts.sigs![x]!);
    check(`${k}: the chips add up to Opportunities`, n.reduce((a, b) => a + b, 0) === o.counts.tabs.opps && o.counts.tabs.opps === o.rows.length && o.rows.length > 0, [o.counts.sigs, o.counts.tabs.opps, o.rows.length]);
    let ok = true;
    for (const [i, sig] of CF.SIGS.entries()) {
      const r = (await page(k, { tab: "opps", f: { sig } })).targets;
      ok &&= r.rows.length === n[i] && r.counts.n === n[i] && r.rows.every((x: Any) => x.sig === sig);
    }
    check("  each chip lists as many as it says", ok);
    const all = (await page(k, { tab: "all" })).targets.counts;
    check("  All says no number, on its tab, its list or its chips", all.tabs.all === null && all.n === null && CF.SIGS.every((x) => all.sigs![x] === null || all.sigs![x] === 0), all);
    const some = (await page(k, { tab: "all", f: { industry: ["SaaS"], sig: "hiring" } })).targets.counts;
    check("  nor with filters on", some.n === null && CF.SIGS.every((x) => !some.sigs![x]), some);
    for (const a of [{ tab: "opps" }, { tab: "all", f: { sort: "date" } }, { tab: "friendly", repeat: "1" }, { tab: "opps", f: { sort: "people", rev: true } }]) check(`  the same page without the index: ${JSON.stringify(a)}`, JSON.stringify((await page(k, a)).targets) === JSON.stringify((await byOff(k, a)).targets));
  }
  const dated = (await page("marcus", { tab: "opps", f: { sort: "date" } })).targets.rows.map((r: Any) => r.said?.at ?? "").filter(Boolean);
  check("Newest: the latest day first", dated.length > 2 && [...dated].sort().reverse().join() === dated.join(), dated);
  const free = await page("renee", { tab: "opps" });
  check("Free: the same page with no locked company's name in it", free.targets.rows.length > 0 && companies.filter((c) => free.companies.some((x: Any) => x.id === pub(c.id) && x.hidden)).every((c) => !JSON.stringify(free).includes(c.fields.name)));
  const { cleanPlace } = (await import("../lib/hunt")) as Any;
  {
    const co = encodeURIComponent(JSON.stringify({ t: "opps", f: { sig: "hiring", industry: ["SaaS", "Freight & Trucking"], size: ["51\u2013200"] } }));
    check("a saved view keeps what the page asked", new URLSearchParams(cleanPlace(`?t=companies&co=${co}`)).get("co") === decodeURIComponent(co), cleanPlace(`?t=companies&co=${co}`));
  }
  check("off: nothing of it is sent", await as(null, async () => !/"coTabs"/.test(JSON.stringify((await T.buildView(TOK.marcus)).me))));
}

if (process.argv.includes("--lists"))
  for (const [k, , fn] of people) console.log(`\n${k} (${fn})`, JSON.stringify({ oppsBefore: before[k].opps, oppsAfter: after[k].opps, clientsBefore: before[k].clients, clientsAfter: after[k].clients }, null, 1));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
