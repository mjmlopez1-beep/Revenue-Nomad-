/**
 * The first wave of signals (lib/radar/wave1.ts), on made-up companies only:
 *   1. each catalogue signal: a positive and a negative fixture, and a company that yields several functions;
 *   2. the VP RevOps seat: each High path, each suppressor, the low-confidence and full-time holds, the PE paths (P1 to
 *      P3), the stale-seat and hold-age singles, and a PE path blocked by a RevOps VP listed;
 *   3. the fractional sales leader seat: paths A to G, each suppressor, the three stacks, the seller count's sources;
 *   4. the fractional marketing seat: paths M-A to M-F, each suppressor, the sales-then-marketing sequence, the network boost;
 *   5. privacy and naming: a connection's move is its member's alone, a member's report never reaches them, a locked
 *      company is described and never named;
 *   6. the department headcount read (lib/enrich/deptHeadcount.ts), with the provider mocked: off means no calls, the
 *      daily cap, the 30-day refresh, the words members read, and a member's newer fact winning;
 *   7. the homepage's tools and marks (lib/about/stack.ts).
 * Every company and person here is made up. No network.
 *
 *   npx tsx scripts/test-signals-wave1.mts      exits 1 on any failure
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-wave1-"));
const DAY = 86_400_000;
const t0 = Date.parse("2026-12-18T15:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);
const ago = (d: number) => iso(t0 - d * DAY);
const dago = (d: number) => day(t0 - d * DAY);

const MEMBERS = [
  ["mem_fin", "Finance"], ["mem_fin2", "Finance"], ["mem_rev", "RevOps"], ["mem_sales", "Sales"], ["mem_mkt", "Marketing"], ["mem_ppl", "People"],
] as const;
const seedFile = {
  builtAt: iso(t0 - 300 * DAY),
  members: MEMBERS.map(([id, fn]) => ({ id, name: `Pat ${fn} ${id.slice(4)} Example`, email: `${id}@example.com`, title: `Fractional ${fn}`, token: `tok-${id}` })),
  companies: [{ id: "c_base", fields: { name: "Baseline Example Co", website: "baseline.example", industry: "SaaS", employees: "51–200", revenue: "$1M–$5M", hq: "Denver, CO" } }],
  engagements: [],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seedFile));
const icp = { industries: ["SaaS"], employees: [], revenue: [], countries: [] };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: Object.fromEntries(MEMBERS.map(([id]) => [id, ago(1)])), profiles: Object.fromEntries(MEMBERS.map(([id, fn]) => [id, { function: fn, onboarded: true, icp }])) }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "wave1-test-id-secret", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_SCHEDULER: "0" });
for (const k of ["RN_BILLING", "RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_FUNDING", "RN_LEADERS", "RN_HEADCOUNT", "FIRECRAWL_API_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("no network", { status: 599 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
/** A fixture's result, for the report: its band and paths. */
const said = (name: string, r: { band: string | null; paths?: string[]; strong?: string[]; suppressed?: string[]; stack?: string[] }) =>
  console.log(`   ${name}: ${r.band ?? "none"}${r.paths?.length ? ` [${r.paths.join(", ")}]` : ""}${r.strong?.length ? ` strong ${r.strong.join(", ")}` : ""}${r.stack ? ` stack ${r.stack.join("+")}` : ""}${r.suppressed?.length ? ` held/suppressed ${r.suppressed.join(", ")}` : ""}`);

/* ---------- fixtures ---------- */
type Any = Record<string, any>;
const team = (fns: Any = {}, confirmed = true) => ({
  status: "found", checkedAt: ago(4), ok: true, hash: "h", hashAt: confirmed ? ago(40) : ago(4), team: true, teamAt: ago(4), readAt: ago(4), v: 4, functions: fns,
});
const L = (level: string, title: string, since?: string, kind = "full-time") => ({ level, kind, how: "team page", url: "https://made-up.example/team", seenAt: ago(4), title, ...(since ? { since } : {}) });
const role = (t: string, f: string | null, d: number, more: Any = {}) => ({ t, u: `https://jobs.example/${encodeURIComponent(t)}/${d}`, s: dago(d), f, ...more });
const careers = (...roles: Any[]) => ({ at: ago(1), roles });
const raise = (companyId: string, d: number, sold: number) => ({
  companyId, fileNum: `021-${companyId}-${d}`, accessions: [`acc-${companyId}-${d}`], filed: dago(d), lastFiled: dago(d), firstSale: dago(d + 2), sold, offered: sold, band: "$5M–$20M", round: "equity", industry: "Other Technology", rule: "name", at: ago(d - 1), via: "daily", source: "SEC filing",
});
const live = (value: string, d = 5) => ({ value, status: "live", by: "test", at: ago(d) });

async function main() {
  const t = await import("../lib/table");
  const W = await import("../lib/radar/wave1");
  const SG = await import("../lib/radar/signals");
  const MT = await import("../lib/radar/match");
  const PR = await import("../lib/radar/present");
  const SE = await import("../lib/enrich/sellers");
  const DH = await import("../lib/enrich/deptHeadcount");
  const ST = await import("../lib/about/stack");
  const { FUNCTIONS } = await import("../lib/tableFields");
  const { fieldDef } = await import("../lib/tableFields");
  const [sd0, s0] = await Promise.all([t.loadSeed(), t.loadState()]);

  let n = 0;
  /** A made-up world: one company (its fields, its state), the findings, and the context. */
  function world(fields: Any, build: (s: Any, id: string) => void, name = "Quillon Example Works") {
    const id = `c_w${++n}`;
    const seed = JSON.parse(JSON.stringify(sd0));
    seed.companies.push({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$1M–$5M", hq: "Denver, CO", ...fields } });
    const s = JSON.parse(JSON.stringify(s0)) as Any;
    s.values ??= {};
    build(s, id);
    const ctx = SG.waveCtxFor(seed, s as never, t0);
    return { id, seed, s, ctx, found: () => W.waveFindings(ctx as never), revops: () => W.revopsSeatNeed(ctx as never, id), sales: () => W.salesSeatNeed(ctx as never, id, undefined, SE.sellerCount), marketing: () => W.marketingSeatNeed(ctx as never, id, SE.sellerCount) };
  }
  const of = (w: ReturnType<typeof world>, prefix: string) => w.found().filter((f) => f.key.startsWith(`${prefix}:`) && f.companyId === w.id);

  /* ---------- 1. each signal ---------- */
  console.log("\n1. Each signal: a positive and a negative");
  const pos = (name: string, xs: unknown[], extra = true) => check(`${name}: fires`, xs.length > 0 && extra, xs);
  const neg = (name: string, xs: unknown[]) => check(`${name}: not without its threshold`, xs.length === 0, xs);

  let w = world({}, (s, id) => ((s.careerRoles = { [id]: careers(role("VP of Finance", "Finance", 3, { l: 1 })) }), (s.leaders = { [id]: team() })));
  const ls = of(w, "lseat");
  pos("leader-seat-posted", ls, ls[0]?.w.per.Finance?.high === true && /careers page, read/.test(ls[0]?.w.src ?? ""));
  neg("leader-seat-posted (posted 60 days ago)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("VP of Finance", "Finance", 60, { l: 1 })) })), "lseat"));
  check("leader-seat: a full-time leader of the function listed holds it under High", of(world({}, (s, id) => ((s.careerRoles = { [id]: careers(role("VP of Finance", "Finance", 3, { l: 1 })) }), (s.leaders = { [id]: team({ Finance: L("VP", "VP Finance") }) }))), "lseat")[0]?.w.per.Finance?.high === false);

  pos("first-seats-posted", of(world({}, (s, id) => ((s.careerRoles = { [id]: careers(role("Controller", "Finance", 4, { c: { first: 1 } })) }), (s.leaders = { [id]: team() }))), "fseat"));
  neg("first-seats-posted (no cue in the posting)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Controller", "Finance", 4)) })), "fseat"));

  const sixSales = Array.from({ length: 6 }, (_, i) => role(i % 2 ? "Account Executive" : "SDR", "Sales", 5 + i));
  w = world({}, (s, id) => ((s.careerRoles = { [id]: careers(...sixSales) }), (s.funding = { raises: [raise(id, 20, 6_000_000)] })));
  const push = of(w, "push");
  pos("rapid-hiring (a funded sales push)", push);
  check("one company, several functions, each with its own why-now: Finance, RevOps and Enablement", ["Finance", "RevOps", "Enablement"].every((f) => !!push[0]?.w.per[f]) && new Set(Object.values(push[0]?.w.per ?? {}).map((x) => x.why)).size >= 3, push[0]?.w.per);
  neg("rapid-hiring (a raise with no sales roles)", of(world({}, (s, id) => (s.funding = { raises: [raise(id, 20, 6_000_000)] })), "push"));
  const twelve = Array.from({ length: 12 }, (_, i) => role(`Engineer ${i}`, "Technology", 2 + i));
  pos("rapid-hiring (12 new roles over 4 listed before)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(...twelve, ...[1, 2, 3, 4].map((i) => role(`Older ${i}`, "Technology", 50 + i))) })), "rapid"));
  neg("rapid-hiring (3 new roles)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(...twelve.slice(0, 3)) })), "rapid"));

  pos("first-managers", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Engineering Manager", "Technology", 5), role("Support Team Lead", "Customer Success", 9)) })), "mgr"));
  neg("first-managers (one manager role)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Engineering Manager", "Technology", 5)) })), "mgr"));

  pos("gtm-ai-build (with a sales team)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("GTM Engineer", "AI GTM", 6), role("Account Executive", "Sales", 8)) })), "gtm"));
  neg("gtm-ai-build (no sales team)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("GTM Engineer", "AI GTM", 6)) })), "gtm"));
  neg("gtm-ai-build (a software engineer)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Software Engineer", "Technology", 6)) })), "gtm"));

  w = world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Salesforce Administrator, CRM Migration", "RevOps", 6), role("HubSpot to Salesforce Migration Analyst", "RevOps", 8)) }));
  const mg = of(w, "migr");
  pos("platform-migration (a CRM move named in two postings)", mg, !!mg[0]?.w.per.RevOps?.high);
  neg("platform-migration (no system named)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Operations Analyst", "Operations", 6)) })), "migr"));

  pos("leader-change-all (a new CEO)", of(world({}, (s, id) => ((s.leaderArrivals = [{ companyId: id, fn: "Executive", kind: "full-time", level: "C-level", at: ago(5) }]), (s.leaders = { [id]: team() }))), "lchange"));
  neg("leader-change-all (90 days ago)", of(world({}, (s, id) => (s.leaderArrivals = [{ companyId: id, fn: "Executive", kind: "full-time", level: "C-level", at: ago(90) }])), "lchange"));

  pos("second-raise", of(world({}, (s, id) => (s.funding = { raises: [raise(id, 300, 3_000_000), raise(id, 20, 4_000_000)] })), "fund2"));
  pos("second-raise (20 months after the first)", of(world({}, (s, id) => (s.funding = { raises: [raise(id, 620, 3_000_000), raise(id, 20, 4_000_000)] })), "fund2"));
  neg("second-raise (more than 24 months after)", of(world({}, (s, id) => (s.funding = { raises: [raise(id, 760, 3_000_000), raise(id, 20, 4_000_000)] })), "fund2"));
  neg("second-raise (one raise)", of(world({}, (s, id) => (s.funding = { raises: [raise(id, 20, 4_000_000)] })), "fund2"));

  const about = (s: Any, id: string, text: string, st: Any = {}) => {
    s.values[`${id}.about`] = live(text, 10);
    s.about = { companies: { [id]: { s: "filled", at: ago(10), ...st } }, lastRun: null };
  };
  w = world({}, (s, id) => about(s, id, "Quillon builds HIPAA compliant scheduling for clinics."));
  const reg = w.found().filter((f) => f.kind === "regulated" && f.companyId === w.id);
  pos("regulated-exposure (a state)", reg, reg.every((f) => f.stateOnly));
  neg("regulated-exposure (no regime named)", world({}, (s, id) => about(s, id, "Quillon builds scheduling for teams.")).found().filter((f) => f.kind === "regulated"));

  pos("trust-compliance (a first GRC role)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Security Compliance Analyst", "Technology", 5)) })), "trust"));
  neg("trust-compliance (no security role, no claim)", world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Designer", "Product", 5)) })).found().filter((f) => f.kind === "trust"));

  pos("plg-motion", of(world({}, (s, id) => about(s, id, "Quillon builds scheduling.", { motionWas: { from: "Inside sales", to: "PLG", at: ago(10) } })), "plg"));
  neg("plg-motion (moved away from product-led)", of(world({}, (s, id) => about(s, id, "Quillon builds scheduling.", { motionWas: { from: "PLG", to: "Inside sales", at: ago(10) } })), "plg"));

  pos("partner-program (a first partner manager)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Partner Manager", "Partnerships", 5)) })), "partner"));
  neg("partner-program (none)", world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Designer", "Product", 5)) })).found().filter((f) => f.kind === "partner-program"));

  pos("stale-seat (a VP Sales posting 70 days old)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("VP of Sales", "Sales", 70, { l: 1 })) })), "stale"));
  neg("stale-seat (20 days old)", of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("VP of Sales", "Sales", 20, { l: 1 })) })), "stale"));

  {
    const CASES: [string, string][] = [["Marketing", "VP of Marketing"], ["RevOps", "Head of Revenue Operations"], ["Customer Success", "VP of Customer Success"], ["Partnerships", "Head of Partnerships"], ["Growth", "Head of Growth"], ["Product Marketing", "Director of Product Marketing"], ["Enablement", "Head of Sales Enablement"], ["Technology", "VP of Engineering"], ["Finance", "VP of Finance"], ["Operations", "VP of Operations"], ["People", "Head of People"], ["Product", "VP of Product"], ["Legal", "General Counsel"]];
    const open = (t: string, fn: string, d: number, more: Any = {}) => of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role(t, fn, d, { l: 1, ...more })) })), "stale");
    const was = process.env.RN_NEED;
    delete process.env.RN_NEED;
    check("stale-seat, RN_NEED off: Sales alone, as before", CASES.every(([fn, t]) => !open(t, fn, 70).length) && open("VP of Sales", "Sales", 70).length === 1);
    process.env.RN_NEED = "1";
    check("on: a leader job open 70 days, in every function", CASES.every(([fn, t]) => ((x) => x.length === 1 && x[0].fn === fn && Object.keys(x[0].w.per).join() === fn && x[0].w.short.startsWith(`${fn} leader role open 70 days`))(open(t, fn, 70))), CASES.map(([fn, t]) => open(t, fn, 70).length));
    check("...not at 59 days, at 60 it is", !open("VP of Marketing", "Marketing", 59).length && open("VP of Marketing", "Marketing", 61).length === 1);
    check("...posted again over 30 days after it was first seen: reposted, at 40 days", ((x) => x.length === 1 && x[0].w.say?.again === 1 && /^reposted /.test(x[0].w.what))(open("VP of Finance", "Finance", 40, { p: dago(5) })), open("VP of Finance", "Finance", 40, { p: dago(5) }));
    check("...a job below a leader's, a fractional one and one always open are none", !open("Marketing Manager", "Marketing", 90, { l: undefined }).length && !open("Fractional CMO", "Marketing", 90).length && !open("Head of Marketing, General Application", "Marketing", 90).length);
    check("...Sales still says it once", open("VP of Sales", "Sales", 70).length === 1);
    const two = of(world({}, (s, id) => (s.careerRoles = { [id]: careers(role("Director of Marketing", "Marketing", 65, { l: 1 }), role("VP of Marketing", "Marketing", 90, { l: 1 })) })), "stale");
    check("...two in one function are one sign, the longest search", two.length === 1 && two[0].title === "VP of Marketing", two);
    const sig = { ...two[0], at: new Date(two[0].atMs).toISOString(), engagementId: null, co: { industry: "SaaS", employees: "51\u2013200" }, hiredFns: [] } as never;
    const p = { memberId: "m", fn: "Marketing", icp: null, any: true, before: [] };
    check("...and it reaches only a member who has the new lists", MT.matchWhy(sig, p as never) === null && /^Still hiring a Marketing leader/.test(MT.matchWhy(sig, { ...p, work: true } as never) ?? ""), [MT.matchWhy(sig, { ...p, work: true } as never)]);
    if (was === undefined) delete process.env.RN_NEED;
    else process.env.RN_NEED = was;
  }

  const moved = (c: string, p: string, d = 5) => ({ mem_sales: { linkedin: { at: ago(d), rows: [], skipped: 0, moved: [{ k: "k1", c, p, at: ago(d) }] } } });
  w = world({}, (s) => (s.paths = moved("Quillon Example Works", "VP of Sales")));
  const cm = of(w, "cmove");
  pos("connection-moved (theirs alone)", cm, cm[0]?.onlyFor === "mem_sales");
  neg("connection-moved (not a decision maker's title)", of(world({}, (s) => (s.paths = moved("Quillon Example Works", "Software Engineer"))), "cmove"));

  w = world({}, (s, id) => (s.needReports = { [id]: { Finance: [{ by: "mem_fin", at: ago(3) }] } }));
  const nd = of(w, "need");
  pos("member-need (Medium on one report)", nd, nd[0]?.w.per.Finance?.high === false && nd[0]?.notFor?.includes("mem_fin") === true);
  check("member-need: High once a second member says so", of(world({}, (s, id) => (s.needReports = { [id]: { Finance: [{ by: "mem_fin", at: ago(3) }, { by: "mem_fin2", at: ago(2) }] } })), "need")[0]?.w.per.Finance?.high === true);
  neg("member-need (40 days old)", of(world({}, (s, id) => (s.needReports = { [id]: { Finance: [{ by: "mem_fin", at: ago(40) }] } })), "need"));

  /* ---------- 2. the VP RevOps seat ---------- */
  console.log("\n2. The VP RevOps seat");
  const gtm5 = Array.from({ length: 5 }, (_, i) => role(["Account Executive", "SDR", "Customer Success Manager", "Sales Manager", "BDR"][i], "Sales", 5 + i));
  let r = world({}, (s, id) => ((s.careerRoles = { [id]: careers(...gtm5) }), (s.funding = { raises: [raise(id, 100, 8_000_000)] }), (s.leaders = { [id]: team() }))).revops();
  said("raise + GTM roles", r);
  check("High: a raise in 6 months, 4+ GTM roles, no RevOps leader", r.band === "High" && r.paths.includes("raise-gtm") && /raised in \w+ and posted 5 sales roles\. No RevOps leader is listed\./.test(r.what), r);
  r = world({}, (s, id) => ((s.careerRoles = { [id]: careers(role("Sales Operations Analyst", "RevOps", 5)) }), (s.leaderArrivals = [{ companyId: id, fn: "Sales", kind: "full-time", level: "VP", at: ago(30) }]), (s.leaders = { [id]: team() }))).revops();
  said("new VP Sales + ops analyst", r);
  check("High: a new VP Sales in 120 days with an ops analyst posting", r.band === "High" && r.paths.includes("new-sales-leader"), r);
  r = world({}, (s, id) => ((s.careerRoles = { [id]: careers(role("Salesforce Administrator", "RevOps", 5)) }), (s.leaders = { [id]: team() }))).revops();
  said("junior ops", r);
  check("High: a CRM admin posting, no ops leader", r.band === "High" && r.paths.includes("junior-ops"), r);
  r = world({}, (s, id) => ((s.values[`${id}.motion`] = live("PLG")), (s.careerRoles = { [id]: careers(role("Account Executive", "Sales", 5)) }), (s.leaders = { [id]: team() }))).revops();
  said("product-led first AEs", r);
  check("High: a product-led company's first account executives", r.band === "High" && r.paths.includes("plg-first-aes"), r);
  r = world({}, (s, id) => ((s.careerRoles = { [id]: careers(role("Salesforce Administrator", "RevOps", 5)) }), (s.leaders = { [id]: team({ RevOps: L("VP", "VP Revenue Operations") }) }))).revops();
  said("ops leader listed", r);
  check("suppressed: a VP RevOps listed", r.band === null && r.suppressed.includes("ops-leader"), r);
  r = world({ employees: "1–10" }, (s, id) => ((s.careerRoles = { [id]: careers(role("Salesforce Administrator", "RevOps", 5)) }), (s.leaders = { [id]: team() }))).revops();
  said("under 20 people", r);
  check("suppressed: under 20 people", r.band === null && r.suppressed.includes("under-20"), r);
  r = world({}, (s, id) => ((s.careerRoles = { [id]: careers(...gtm5, role("VP of Revenue Operations", "RevOps", 4, { l: 1 })) }), (s.funding = { raises: [raise(id, 100, 8_000_000)] }), (s.leaders = { [id]: team() }))).revops();
  said("full-time RevOps leader role open", r);
  check("a full-time RevOps leader role open: kept, labeled full-time, at most Medium", r.band === "Medium" && r.fullTime === true && /full-time RevOps leader role/.test(r.what), r);
  r = world({}, (s, id) => ((s.careerRoles = { [id]: careers(role("Salesforce Administrator", "RevOps", 5)) }), (s.leaders = { [id]: team({}, false) }))).revops();
  said("one unconfirmed leadership read", r);
  check("one low-confidence read of the leaders: held at Medium", r.band === "Medium" && r.suppressed.includes("low-confidence"), r);
  r = world({}, (s, id) => ((s.values[`${id}.ownership`] = live("PE-backed", 400)), (s.leaderArrivals = [{ companyId: id, fn: "Executive", kind: "full-time", level: "C-level", at: ago(100) }]), (s.leaders = { [id]: team({ Sales: L("VP", "VP Sales", "2019") }) }))).revops();
  said("P1 PE-backed, new CEO, VP Sales since 2019", r);
  check("P1: a new CEO at a PE-backed company, boosted by a revenue leader 5+ years in, bought through the CFO or the investor", r.band === "High" && r.paths.includes("pe-new-top") && r.boosted === true && r.buyer === W.BUYER_PE, r);
  r = world({}, (s, id) => ((s.pe = { [id]: { deals: [{ kind: "platform", on: dago(60), src: "portfolio" }] } }), (s.careerRoles = { [id]: careers(role("VP of Sales", "Sales", 70, { l: 1 })) }), (s.leaders = { [id]: team() }))).revops();
  said("P2 PE platform deal + stale sales search", r);
  check("P2: a PE deal in 6 months with a sales leader search that has not closed", r.band === "High" && r.paths.includes("pe-deal"), r);
  r = world({}, (s, id) => ((s.values[`${id}.ownership`] = live("PE-backed", 500)), (s.leaderArrivals = [{ companyId: id, fn: "Sales", kind: "full-time", level: "VP", at: ago(400) }, { companyId: id, fn: "Sales", kind: "full-time", level: "C-level", at: ago(150) }]), (s.leaders = { [id]: team() }))).revops();
  said("P3 two sales leader changes", r);
  check("P3: two sales leader changes in 24 months at a PE-backed company", r.band === "High" && r.paths.includes("pe-sales-churn"), r);
  r = world({}, (s, id) => ((s.careerRoles = { [id]: careers(role("VP of Sales", "Sales", 70, { l: 1 })) }), (s.leaders = { [id]: team() }))).revops();
  said("stale-seat single", r);
  check("Medium single: a stale senior sales seat", r.band === "Medium" && r.paths.includes("stale-seat"), r);
  r = world({}, (s, id) => ((s.pe = { [id]: { since: "2021-03-01" } }), (s.leaders = { [id]: team() }))).revops();
  said("hold-age single", r);
  check("Medium single: a PE hold of 4+ years", r.band === "Medium" && r.paths.includes("hold-age"), r);
  r = world({}, (s, id) => ((s.values[`${id}.ownership`] = live("PE-backed", 400)), (s.leaderArrivals = [{ companyId: id, fn: "Executive", kind: "full-time", level: "C-level", at: ago(100) }]), (s.leaders = { [id]: team({ RevOps: L("VP", "VP Revenue Operations") }) }))).revops();
  said("P1 blocked by a VP RevOps", r);
  check("a PE path does not fire with a VP RevOps listed", r.band === null && r.suppressed.includes("ops-leader"), r);
  r = world({}, (s, id) => (s.leaderArrivals = [{ companyId: id, fn: "Executive", kind: "full-time", level: "C-level", at: ago(100) }])).revops();
  check("no PE ownership on file: P1 never guesses", !r.paths.includes("pe-new-top"), r);

  /* ---------- 3. the fractional sales leader seat ---------- */
  console.log("\n3. The fractional sales leader seat");
  const sellers = (s: Any, id: string, n: number) => (s.sellers = { ...(s.sellers ?? {}), [id]: { n, at: ago(10), src: "member" } });
  const gone = (id: string, d: number, level = "VP") => ({ companyId: id, fn: "Sales", kind: "full-time", level, at: ago(d), seenAt: ago(d + 60) });
  let q = world({}, (s, id) => ((s.leaderDepartures = [gone(id, 30)]), (s.leaders = { [id]: team() }), sellers(s, id, 6))).sales();
  said("A leader left", q);
  check("A: a sales leader gone in 90 days, a small team: Strong, bought by the CEO", q.band === "High" && q.strong.includes("A") && /CEO/.test(q.buyer), q);
  q = world({}, (s, id) => ((s.leaderDepartures = [gone(id, 30)]), (s.leaders = { [id]: team() }))).sales();
  said("A, seller count unknown", q);
  check("A: the seller count unknown holds it at Medium", q.band === "Medium" && q.suppressed.includes("sellers-unknown"), q);
  q = world({}, (s, id) => ((s.leaderDepartures = [gone(id, 30)]), (s.leaderArrivals = [{ companyId: id, fn: "Sales", kind: "full-time", level: "VP", at: ago(10) }]), (s.leaders = { [id]: team() }), sellers(s, id, 6))).sales();
  said("A suppressed: successor", q);
  check("A suppressed: a successor arrived", !q.paths.includes("A") && q.suppressed.includes("A:successor"), q);
  q = world({}, (s, id) => ((s.leaderDepartures = [gone(id, 30)]), (s.pe = { [id]: { distress: dago(20) } }), (s.leaders = { [id]: team() }), sellers(s, id, 6))).sales();
  said("A suppressed: distress", q);
  check("A suppressed: distress or layoffs", q.suppressed.includes("A:distress"), q);
  q = world({}, (s, id) => ((s.leaderDepartures = [gone(id, 30)]), (s.pe = { [id]: { deals: [{ kind: "platform", on: dago(40), src: "newsroom", cro: true }] } }), (s.leaders = { [id]: team() }), sellers(s, id, 6))).sales();
  said("A suppressed: deal names a CRO", q);
  check("A suppressed: the deal release names a CRO", q.suppressed.includes("A:deal-cro"), q);

  q = world({ employees: "11–50" }, (s, id) => ((s.values[`${id}.about`] = live("Quillon, founded in 2012, makes payroll software.")), (s.leaderDepartures = [gone(id, 120, "Director")]), (s.leaders = { [id]: team() }), sellers(s, id, 3))).sales();
  said("B founder still sells", q);
  check("B: 8+ years old, no sales leader, 1 to 5 sellers, a sales director gone: Strong, bought by the founder", q.strong.includes("B") && q.paths.includes("B"), q);
  q = world({ employees: "11–50" }, (s, id) => ((s.values[`${id}.about`] = live("Quillon, founded in 2012, makes payroll software.")), (s.leaders = { [id]: team() }), sellers(s, id, 0))).sales();
  said("B suppressed: no sellers", q);
  check("B suppressed: 0 sellers is a seller need", q.suppressed.includes("B:no-sellers") && !q.paths.includes("B"), q);
  q = world({ employees: "11–50" }, (s, id) => ((s.values[`${id}.about`] = live("Quillon, founded in 2012, makes payroll software.")), (s.careerRoles = { [id]: careers(role("VP of Sales", "Sales", 10, { l: 1 })) }), (s.leaders = { [id]: team() }), sellers(s, id, 3))).sales();
  said("B suppressed: VP search posted", q);
  check("B suppressed: a VP search posted", q.suppressed.includes("B:vp-search"), q);

  q = world({}, (s, id) => ((s.leaderArrivals = [{ companyId: id, fn: "Operations", kind: "full-time", level: "C-level", at: ago(60) }]), (s.leaders = { [id]: team() }), sellers(s, id, 5))).sales();
  said("C new operator", q);
  check("C: a new COO 30 to 180 days in, no VP Sales, 2 to 10 sellers: Strong, bought by the new operator", q.strong.includes("C") && /COO or President/.test(q.buyer), q);
  q = world({}, (s, id) => ((s.leaderArrivals = [{ companyId: id, fn: "Operations", kind: "full-time", level: "C-level", at: ago(60) }, { companyId: id, fn: "Sales", kind: "full-time", level: "C-level", at: ago(50) }]), (s.leaders = { [id]: team() }), sellers(s, id, 5))).sales();
  said("C suppressed: CRO hired", q);
  check("C suppressed: the new leader is a CRO", q.suppressed.includes("C:cro-hire"), q);

  q = world({}, (s, id) => ((s.funding = { raises: [raise(id, 90, 10_000_000)] }), (s.leaders = { [id]: team() }))).sales();
  said("D raise + no sales leader", q);
  check("D: a raise within 9 months and no sales leader listed: Strong", q.strong.includes("D"), q);
  q = world({}, (s, id) => ((s.pe = { [id]: { deals: [{ kind: "platform", on: dago(60), src: "newsroom", cro: true }] } }), (s.leaders = { [id]: team() }))).sales();
  said("D suppressed: CRO in deal release", q);
  check("D suppressed: a CRO named in the deal release", q.suppressed.includes("D:deal-cro") && !q.paths.includes("D"), q);

  const flat = (id: string) => ({ [id]: [{ band: "51–200", at: ago(500) }, { band: "51–200", at: ago(10) }] });
  q = world({ revenue: "$20M–$50M" }, (s, id) => ((s.values[`${id}.about`] = live("Quillon has served dealers since 1998.")), (s.headcount = flat(id)), (s.leaderArrivals = [{ companyId: id, fn: "Executive", kind: "full-time", level: "C-level", at: ago(100) }]), (s.leaders = { [id]: team({ Sales: L("VP", "VP Sales", "2010") }) }))).sales();
  said("E succession", q);
  check("E: 15+ years, $5M to $60M, a new CEO, flat headcount: Strong", q.strong.includes("E"), q);
  q = world({ revenue: "$20M–$50M" }, (s, id) => ((s.values[`${id}.about`] = live("Quillon has served dealers since 1998.")), (s.headcount = flat(id)), (s.pe = { [id]: { deals: [{ kind: "platform", on: dago(100), src: "newsroom", strategic: true }] } }), (s.leaderArrivals = [{ companyId: id, fn: "Executive", kind: "full-time", level: "C-level", at: ago(100) }]), (s.leaders = { [id]: team() }))).sales();
  said("E suppressed: strategic sale", q);
  check("E suppressed: sold to a strategic buyer", q.suppressed.includes("E:strategic-sale"), q);

  q = world({}, (s, id) => (about(s, id, "Quillon makes scheduling.", { motionWas: { from: "PLG", to: "Enterprise sales", at: ago(60) } }), (s.careerRoles = { [id]: careers(role("Enterprise Account Executive", "Sales", 10)) }), (s.leaders = { [id]: team() }))).sales();
  said("F motion shift", q);
  check("F: the sales motion changed and enterprise roles posted, no sales leader hired: Strong", q.strong.includes("F"), q);
  q = world({}, (s, id) => (about(s, id, "Quillon makes scheduling.", { motionWas: { from: "PLG", to: "Enterprise sales", at: ago(60) } }), (s.careerRoles = { [id]: careers(role("Enterprise Account Executive", "Sales", 10)) }), (s.leaderArrivals = [{ companyId: id, fn: "Sales", kind: "full-time", level: "VP", at: ago(100) }]), (s.leaders = { [id]: team() }))).sales();
  said("F suppressed: VP Sales hired", q);
  check("F suppressed: a VP Sales hired in 12 months", q.suppressed.includes("F:vp-hired"), q);

  const aes3 = [role("Account Executive", "Sales", 5), role("Account Executive, Mid-Market", "Sales", 7), role("Founding AE", "Sales", 9)];
  q = world({}, (s, id) => ((s.funding = { raises: [raise(id, 200, 9_000_000)] }), (s.careerRoles = { [id]: careers(...aes3) }), (s.leaders = { [id]: team() }))).sales();
  said("G venture-backed", q);
  check("G: a raise within 12 months, 3+ seller postings, no Head of Sales: Strong", q.strong.includes("G"), q);
  q = world({ revenue: "Pre-revenue" }, (s, id) => ((s.funding = { raises: [raise(id, 200, 9_000_000)] }), (s.careerRoles = { [id]: careers(...aes3) }), (s.leaders = { [id]: team() }))).sales();
  said("G suppressed: pre-revenue", q);
  check("G suppressed: pre-revenue", q.suppressed.includes("G:pre-revenue"), q);
  q = world({}, (s, id) => ((s.funding = { raises: [raise(id, 200, 9_000_000)] }), (s.careerRoles = { [id]: careers(...aes3) }), (s.leaderArrivals = [{ companyId: id, fn: "Sales", kind: "full-time", level: "Head", at: ago(60) }]), (s.leaders = { [id]: team() }))).sales();
  said("G suppressed: Head of Sales hired", q);
  check("G suppressed: a Head of Sales hired in 6 months", q.suppressed.includes("G:leader-hired"), q);

  q = world({}, (s, id) => ((s.leaderDepartures = [gone(id, 30)]), (s.leaderArrivals = [{ companyId: id, fn: "Operations", kind: "full-time", level: "C-level", at: ago(60) }]), (s.leaders = { [id]: team() }), sellers(s, id, 6))).sales();
  said("stack A+C", q);
  check("stack A+C: both parts named in the why-now", q.stack?.join() === "A,C" && /sales leader/.test(q.what) && /COO/.test(q.what), q);
  q = world({ employees: "11–50", revenue: "$5M–$20M" }, (s, id) => ((s.values[`${id}.about`] = live("Quillon, founded in 2000, builds tools for dealers.")), (s.headcount = { [id]: [{ band: "11–50", at: ago(500) }, { band: "11–50", at: ago(10) }] }), (s.leaderArrivals = [{ companyId: id, fn: "Executive", kind: "full-time", level: "C-level", at: ago(100) }]), (s.leaderDepartures = [gone(id, 120, "Director")]), (s.leaders = { [id]: team() }), sellers(s, id, 3))).sales();
  said("stack B+E", q);
  check("stack B+E", q.stack?.join() === "B,E", q);
  q = world({}, (s, id) => ((s.funding = { raises: [raise(id, 90, 10_000_000)] }), (s.leaderDepartures = [gone(id, 30)]), (s.leaders = { [id]: team() }), sellers(s, id, 6))).sales();
  said("stack D+A", q);
  check("stack D+A", q.stack?.join() === "D,A", q);
  w = world({}, (s, id) => ((s.funding = { raises: [raise(id, 90, 10_000_000)] }), (s.leaderDepartures = [gone(id, 30)]), (s.leaders = { [id]: team() }), sellers(s, id, 6)));
  const single = world({}, (s, id) => ((s.leaderDepartures = [gone(id, 30)]), (s.leaders = { [id]: team() }), sellers(s, id, 6)));
  const pOf = (x: typeof w) => x.found().find((f) => f.key.startsWith("seatneed:") && f.fn === "Sales" && f.companyId === x.id)?.w.per.Sales?.p ?? 0;
  check("a stack scores above one path alone", pOf(w) > pOf(single), [pOf(w), pOf(single)]);

  // The seller count's sources: the headcount read can reach Strong, a member's newer fact wins.
  q = world({}, (s, id) => ((s.leaderDepartures = [gone(id, 30)]), (s.leaders = { [id]: team() }), (s.deptHeadcount = { [id]: { dept: { sales: 6 }, total: 120, recentHiresByDept: {}, readAt: ago(10), source: "headcount provider" } }))).sales();
  check("the headcount read's seller count reaches Strong, said as Merlin's headcount read", q.strong.includes("A") && /Merlin's headcount read, Dec 2026/.test(q.src) && /about 6 people in sales/.test(q.what), q);
  w = world({}, (s, id) => ((s.deptHeadcount = { [id]: { dept: { sales: 40 }, total: 300, recentHiresByDept: {}, readAt: ago(20), source: "headcount provider" } }), (s.values[`${id}.salesTeam`] = live("7", 2))));
  check("a member's newer sales team size wins over the estimate", SE.sellerCount(w.s as never, w.id)?.n === 7);
  w = world({}, (s, id) => ((s.deptHeadcount = { [id]: { dept: { sales: 40 }, total: 300, recentHiresByDept: {}, readAt: ago(2), source: "headcount provider" } }), (s.values[`${id}.salesTeam`] = live("7", 20))));
  check("an older member fact gives way to a newer estimate", SE.sellerCount(w.s as never, w.id)?.n === 40);
  w = world({}, (s, id) => (s.deptHeadcount = { [id]: { dept: { sales: 12 }, total: 300, recentHiresByDept: { sales: 4 }, readAt: ago(5), source: "headcount provider" } }));
  const rs = of(w, "rapidsales");
  check("3+ recent sales hires: the sales hiring variant, Medium", rs.length === 1 && rs[0].w.per.Sales?.high === false && /About 4 sales hires/.test(rs[0].w.short), rs);
  check("the sales team size is a company fact members can add", fieldDef("company", "salesTeam")?.kind === "number");

  /* ---------- 4. the fractional marketing seat ---------- */
  console.log("\n4. The fractional marketing seat");
  let m = world({}, (s, id) => ((s.values[`${id}.ownership`] = live("PE-backed", 500)), (s.pe = { [id]: { deals: [1, 2, 3].map((i) => ({ kind: "add-on", on: dago(100 * i), src: "portfolio" })) } }), (s.leaderArrivals = [{ companyId: id, fn: "Executive", kind: "full-time", level: "C-level", at: ago(60) }]))).marketing();
  said("M-A roll-up identity", m);
  check("M-A: PE-owned, 3 add-ons, a new CEO: Strong, brand-pmm", m.strong.includes("M-A") && m.tags.includes("brand-pmm"), m);
  m = world({}, (s, id) => ((s.values[`${id}.ownership`] = live("PE-backed", 500)), (s.pe = { [id]: { deals: [1, 2, 3].map((i) => ({ kind: "add-on", on: dago(100 * i), src: "portfolio" })) } }), (s.leaderArrivals = [{ companyId: id, fn: "Executive", kind: "full-time", level: "C-level", at: ago(60) }, { companyId: id, fn: "Product Marketing", kind: "full-time", level: "Director", at: ago(30) }]))).marketing();
  said("M-A suppressed: PMM hired", m);
  check("M-A suppressed: a PMM director hired in 6 months", m.suppressed.includes("M-A:pmm-hired"), m);
  m = world({}, (s, id) => ((s.values[`${id}.ownership`] = live("PE-backed", 500)), (s.pe = { [id]: { deals: [...[1, 2, 3].map((i) => ({ kind: "add-on", on: dago(100 * i), src: "portfolio" })), { kind: "platform", on: dago(20), src: "newsroom", strategic: true }] } }))).marketing();
  said("M-A suppressed: sale announced", m);
  check("M-A suppressed: a sale announced", m.suppressed.includes("M-A:sale-announced"), m);

  m = world({}, (s, id) => ((s.leaderArrivals = [{ companyId: id, fn: "Sales", kind: "full-time", level: "VP", at: ago(100) }]), (s.leaders = { [id]: team() }))).marketing();
  said("M-B revenue leader landed", m);
  check("M-B: a new VP Sales 2 to 9 months ago, no marketing leader: Strong, cmo, the sequence", m.strong.includes("M-B") && m.tags.includes("cmo") && m.sequence === true, m);
  m = world({}, (s, id) => ((s.leaderArrivals = [{ companyId: id, fn: "Sales", kind: "full-time", level: "VP", at: ago(20) }]), (s.leaders = { [id]: team() }))).marketing();
  said("M-B too early (20 days)", m);
  check("the sequence: a sales leader 20 days in is too early for the marketing need", !m.paths.includes("M-B"), m);
  w = world({}, (s, id) => ((s.leaderArrivals = [{ companyId: id, fn: "Sales", kind: "full-time", level: "VP", at: ago(100) }]), (s.leaders = { [id]: team() })));
  const seqF = w.found().find((f) => f.key.startsWith("seatneed:") && f.fn === "Marketing");
  check("the sequence raises Marketing for the 2 to 9 months after a sales leader lands", !!seqF && (seqF.w.per.Marketing?.p ?? 0) > 0.5 && /2 to 6 months later/.test(seqF.w.per.Marketing!.why), seqF?.w.per);
  m = world({}, (s, id) => ((s.leaderArrivals = [{ companyId: id, fn: "Sales", kind: "full-time", level: "VP", at: ago(100) }]), (s.careerRoles = { [id]: careers(role("VP of Marketing", "Marketing", 10, { l: 1 })) }), (s.leaders = { [id]: team() }))).marketing();
  said("M-B suppressed: full-time CMO posted", m);
  check("M-B suppressed: a full-time CMO posting open", m.suppressed.includes("M-B:full-time-cmo-posted"), m);
  m = world({}, (s, id) => ((s.leaderArrivals = [{ companyId: id, fn: "Sales", kind: "full-time", level: "VP", at: ago(100) }]), (s.pe = { [id]: { distress: dago(30) } }), (s.leaders = { [id]: team() }))).marketing();
  said("M-B suppressed: layoffs", m);
  check("M-B suppressed: layoffs", m.suppressed.includes("M-B:layoffs"), m);

  const stackSt = (tools: string[]) => ({ stack: { tools, at: ago(10) } });
  m = world({ revenue: "$5M–$20M" }, (s, id) => (about(s, id, "Quillon sells tools.", stackSt(["hubspot", "segment", "drift", "google-ads"])), (s.leaders = { [id]: team({ Marketing: L("Director", "Director of Marketing", "2026-06") }) }))).marketing();
  said("M-C tool sprawl", m);
  check("M-C: $3M to $15M, a first-year marketing director, ad tags, 3+ funnel tools: Strong, demand-gen", m.strong.includes("M-C") && m.tags.includes("demand-gen"), m);
  m = world({ revenue: "$5M–$20M" }, (s, id) => (about(s, id, "Quillon sells tools.", stackSt(["hubspot", "segment", "drift", "google-ads"])), (s.leaderArrivals = [{ companyId: id, fn: "Growth", kind: "full-time", level: "Director", at: ago(60) }]), (s.leaders = { [id]: team({ Marketing: L("Director", "Director of Marketing", "2026-06") }) }))).marketing();
  said("M-C suppressed: demand gen hired", m);
  check("M-C suppressed: a demand gen director hired in 6 months", m.suppressed.includes("M-C:demand-gen-hired"), m);

  m = world({}, (s, id) => (about(s, id, "Quillon sells tools.", { diff: { at: ago(30), moved: true } }), (s.careerRoles = { [id]: careers(role("SDR", "Sales", 10)) }))).marketing();
  said("M-D site change + outbound", m);
  check("M-D: the site moved and outbound roles posted: Strong", m.strong.includes("M-D"), m);
  m = world({}, (s, id) => (about(s, id, "Quillon sells tools.", { diff: { at: ago(30), moved: true } }), (s.careerRoles = { [id]: careers(role("SDR", "Sales", 10)) }), (s.leaderArrivals = [{ companyId: id, fn: "Marketing", kind: "full-time", level: "VP", at: ago(100) }]))).marketing();
  said("M-D suppressed: new marketing leader", m);
  check("M-D suppressed: a new marketing leader in seat", m.suppressed.includes("M-D:new-marketing-leader"), m);

  m = world({}, (s, id) => about(s, id, "Quillon sells tools.", { motionWas: { from: "PLG", to: "PLG to sales", at: ago(30) } })).marketing();
  said("M-E motion shift", m);
  check("M-E: product-led to sales-led, no ABM or PMM titles: Strong, abm", m.strong.includes("M-E") && m.tags.includes("abm"), m);
  m = world({}, (s, id) => (about(s, id, "Quillon sells tools.", { motionWas: { from: "PLG", to: "PLG to sales", at: ago(30) } }), (s.careerRoles = { [id]: careers(role("ABM Manager", "Marketing", 10)) }))).marketing();
  said("M-E suppressed: ABM team", m);
  check("M-E suppressed: an ABM team visible", m.suppressed.includes("M-E:abm-team"), m);

  m = world({}, (s, id) => ((s.careerRoles = { [id]: careers(role("Marketing Operations Manager", "Marketing", 5), role("Salesforce Administrator", "RevOps", 6), role("HubSpot Specialist", "Marketing", 7)) }), (s.pe = { [id]: { deals: [{ kind: "platform", on: dago(30), src: "portfolio" }] } }))).marketing();
  said("M-F systems mandate", m);
  check("M-F: a marketing ops role, two CRMs named, a PE deal in 100 days: Strong, marketing-ops", m.strong.includes("M-F") && m.tags.includes("marketing-ops"), m);

  w = world({}, (s, id) => ((s.paths = { mem_mkt: { linkedin: { at: ago(5), rows: [], skipped: 0, moved: [{ k: "k9", c: "Quillon Example Works", p: "VP of Sales", at: ago(5) }] } } }), (s.leaders = { [id]: team() })));
  const al = of(w, "alumni");
  console.log(`   network boost: ${al.length ? `High for ${Object.keys(al[0].w.per).join(", ")}, only for ${al[0].onlyFor}` : "none"}`);
  check("the network boost: a connection became VP Sales with no marketing leader: High for Marketing, that member only", al.length === 1 && al[0].onlyFor === "mem_mkt" && al[0].w.per.Marketing?.high === true);
  check("each marketing sub-need maps to a function on the picker", Object.values(W.TAG_FN).every((f) => (FUNCTIONS as readonly string[]).includes(f)));

  /* ---------- 5. privacy and naming ---------- */
  console.log("\n5. Privacy and naming");
  w = world({}, (s) => (s.paths = moved("Quillon Example Works", "VP of Sales")));
  const all = SG.detectSignals(w.seed as never, w.s as never, t0 - 7 * DAY, t0).filter((x) => x.companyId === w.id);
  const cmSig = all.find((x) => x.kind === "connection-moved")!;
  const prof = (id: string, fn: string) => MT.profileOf(w.seed as never, w.s as never, id, fn);
  check("a connection's move reaches its member", !!cmSig && !!MT.matchWhy(cmSig, prof("mem_sales", "Sales")));
  check("and never another member", !!cmSig && MT.matchWhy(cmSig, prof("mem_rev", "RevOps")) === null);
  w = world({}, (s, id) => (s.needReports = { [id]: { Finance: [{ by: "mem_fin", at: ago(3) }] } }));
  const ndSig = SG.detectSignals(w.seed as never, w.s as never, t0 - 7 * DAY, t0).find((x) => x.kind === "member-need" && x.companyId === w.id)!;
  check("a member's report never reaches the member who made it", !!ndSig && MT.matchWhy(ndSig, MT.profileOf(w.seed as never, w.s as never, "mem_fin", "Finance")) === null && !!MT.matchWhy(ndSig, MT.profileOf(w.seed as never, w.s as never, "mem_fin2", "Finance")));
  w = world({}, (s, id) => ((s.careerRoles = { [id]: careers(role("Quillon VP of Finance", "Finance", 3, { l: 1 })) }), (s.leaders = { [id]: team() })), "Quillon Ledger");
  const lsSig = SG.detectSignals(w.seed as never, w.s as never, t0 - 7 * DAY, t0).find((x) => x.kind === "leader-seat" && x.companyId === w.id)!;
  const scored = MT.scoreFor(lsSig, MT.profileOf(w.seed as never, w.s as never, "mem_fin", "Finance"), { nowMs: t0 })!;
  const ctxFor = (visible: boolean) => ({ visible: () => visible, cardId: (k: string) => k, coId: (c: string) => c, url: "https://made-up.example/" });
  const locked = PR.cardOf(scored as never, ctxFor(false) as never);
  const open = PR.cardOf(scored as never, ctxFor(true) as never);
  console.log(`   locked: "${locked.headline}" | open: "${open.headline}"`);
  check("on Free, a locked company is described, never named (nor in the title)", !/Quillon/.test(locked.headline) && /SaaS company/.test(locked.headline) && locked.locked === true && !/Quillon/.test(JSON.stringify(locked)));
  check("a company the member can see is named", /^Quillon Ledger /.test(open.headline));
  check("a High wave signal has a band and a why-now with where it was read", !!scored.band && /posted/.test(scored.whyNow ?? ""));
  const words = (xs: { w: { what: string; short: string; src: string; buyer?: string } }[]) => xs.flatMap((x) => [x.w.what, x.w.short, x.w.src, x.w.buyer ?? ""]).join(" | ");
  const allText = words([...w.found(), ...of(world({}, (s) => (s.paths = moved("Quillon Example Works", "VP of Sales"))), "cmove")]);
  check("no em dash, no LinkedIn, no provider name in what members read", !/\u2014|linkedin|blitz|firecrawl/i.test(allText), allText.slice(0, 300));

  /* ---------- 6. the department headcount read ---------- */
  console.log("\n6. The department headcount read (provider mocked)");
  let calls = 0;
  const mock = (async () => {
    calls++;
    return new Response(JSON.stringify({ success: true, data: { alexandria: [{ data: { total_employees: 140, distribution: [{ department: "Sales & Business Development", count: 9, percentage: 6 }, { department: "Advertising & Marketing", count: 4, percentage: 3 }, { department: "Legal", count: 2, percentage: 1 }] } }] } }), { status: 200 });
  }) as typeof fetch;
  // A shortlist of five companies, each followed by a member, each with a company page on file.
  const seedH = JSON.parse(JSON.stringify(sd0));
  const sH = JSON.parse(JSON.stringify(s0)) as Any;
  sH.values ??= {};
  sH.follows = { mem_sales: [] };
  for (let i = 0; i < 5; i++) {
    const id = `c_h${i}`;
    seedH.companies.push({ id, fields: { name: `Hollin Example ${i}`, website: `hollin${i}.example`, industry: "SaaS", employees: "51–200", revenue: "$1M–$5M", hq: "Denver, CO" } });
    sH.values[`${id}.linkedin`] = live(`linkedin.com/company/hollin-example-${i}`);
    sH.follows.mem_sales.push(id);
  }
  // One more, followed, with no company page: skipped.
  seedH.companies.push({ id: "c_hx", fields: { name: "Hollin Example X", website: "hollinx.example", industry: "SaaS" } });
  sH.follows.mem_sales.push("c_hx");
  const on = { RN_HEADCOUNT: "1", FIRECRAWL_API_KEY: "test-key-not-real", RN_HEADCOUNT_DAILY: "4" };
  let f = await DH.deptLookups(seedH, sH as never, { env: { RN_HEADCOUNT_DAILY: "4" }, fetch: mock, nowMs: t0 });
  check("off (RN_HEADCOUNT unset): no calls", calls === 0 && f.lookups === 0);
  f = await DH.deptLookups(seedH, sH as never, { env: on, fetch: mock, nowMs: t0 });
  check("the daily cap: 4 lookups, two companies (everyone and recent hires)", calls === 4 && f.lookups === 4 && f.recs.length === 2, { calls, f: f.lookups });
  DH.deptStore(sH as never, f);
  const rec = sH.deptHeadcount.c_h0;
  check("stored by department, sales as sellers, unknown departments left out", rec?.dept.sales === 9 && rec?.dept.marketing === 4 && !("legal" in rec.dept) && rec.total === 140 && rec.source === "headcount provider" && rec.recentHiresByDept.sales === 9);
  calls = 0;
  f = await DH.deptLookups(seedH, sH as never, { env: on, fetch: mock, nowMs: t0 + 3600_000 });
  check("the cap holds for the rest of the day", calls === 0 && f.lookups === 0);
  calls = 0;
  f = await DH.deptLookups(seedH, sH as never, { env: { ...on, RN_HEADCOUNT_DAILY: "100" }, fetch: mock, nowMs: t0 + DAY });
  check("refreshed every 30 days: the two read yesterday wait, the other three are read, the one with no page skipped", f.recs.length === 3 && !f.recs.some((x) => ["c_h0", "c_h1", "c_hx"].includes(x.companyId)), f.recs.map((x) => x.companyId));
  DH.deptStore(sH as never, f);
  calls = 0;
  f = await DH.deptLookups(seedH, sH as never, { env: { ...on, RN_HEADCOUNT_DAILY: "100" }, fetch: mock, nowMs: t0 + 31 * DAY });
  check("after 30 days, all five are due again", f.recs.length === 5, f.recs.length);
  calls = 0;
  f = await DH.deptLookups(seedH, sH as never, { env: { ...on, RN_HEADCOUNT_DAILY: "100" }, fetch: mock, nowMs: t0 + 62 * DAY, brake: () => true });
  check("the spend brake stops the pass", calls === 0 && f.lookups === 0);
  // A company with no answer, one whose lookup failed, and a refusal of Merlin itself.
  const sW = JSON.parse(JSON.stringify(sH)) as Any;
  delete sW.deptHeadcount;
  delete sW.deptHeadcountRun;
  const env100 = { ...on, RN_HEADCOUNT_DAILY: "100" };
  const asked: string[] = [];
  const by = (answer: (url: string) => Response) =>
    (async (_u: unknown, init: RequestInit) => {
      const url = String(JSON.parse(String(init.body)).alexandria.options.company_linkedin_url);
      asked.push(url.slice(-1));
      return answer(url);
    }) as typeof fetch;
  const mixed = by((u) => (u.endsWith("0") ? Response.json({ success: true, data: { alexandria: [{ error: { code: "NOT_FOUND" } }] } }) : u.endsWith("1") ? new Response("down", { status: 500 }) : (mock as Any)()));
  f = await DH.deptLookups(seedH, sW as never, { env: env100, fetch: mixed, nowMs: t0 });
  DH.deptStore(sW as never, f);
  check("no answer for one and a failure for another: one lookup each, the other three read", f.lookups === 8 && f.recs.length === 3 && f.waits.length === 2, { n: f.lookups, waits: f.waits });
  asked.length = 0;
  f = await DH.deptLookups(seedH, sW as never, { env: env100, fetch: mixed, nowMs: t0 + 5 * 60_000 });
  check("  the next look asks neither again", f.lookups === 0 && asked.length === 0, asked);
  f = await DH.deptLookups(seedH, sW as never, { env: env100, fetch: mixed, nowMs: t0 + 1.1 * DAY });
  check("  the failed one is asked again after a day", asked.join("") === "1", asked);
  DH.deptStore(sW as never, f);
  asked.length = 0;
  f = await DH.deptLookups(seedH, sW as never, { env: env100, fetch: mixed, nowMs: t0 + 7.05 * DAY });
  check("  the one with no answer after a week", asked.includes("0"), asked);
  delete sW.deptHeadcount;
  delete sW.deptHeadcountRun;
  asked.length = 0;
  const no = by(() => new Response("{}", { status: 402 }));
  f = await DH.deptLookups(seedH, sW as never, { env: env100, fetch: no, nowMs: t0 });
  DH.deptStore(sW as never, f);
  f = await DH.deptLookups(seedH, sW as never, { env: env100, fetch: no, nowMs: t0 + 30 * 60_000 });
  check("a refusal of Merlin itself stops the pass at once, for an hour, and no company waits for it", asked.length === 1 && f.lookups === 0 && !sW.deptHeadcountRun.wait, { asked, run: sW.deptHeadcountRun });
  // A server stopped part way: the first company's answer is kept, and only the ones after it are asked by the next server.
  delete sW.deptHeadcountRun;
  asked.length = 0;
  void DH.deptLookups(seedH, sW as never, { env: env100, fetch: ((u: unknown, i: RequestInit) => (asked.length >= 2 ? new Promise(() => {}) : (by(() => (mock as Any)()) as Any)(u, i))) as typeof fetch, nowMs: t0, each: async (one) => DH.deptHold(sW as never, one) });
  await new Promise((r) => setTimeout(r, 200));
  const kept = JSON.parse(JSON.stringify(sW)) as Any;
  check("each company is kept as it is answered, before the next is asked", kept.deptHeadcountRun.n === 2 && Object.keys(kept.deptHeadcountRun.held).join() === "c_h0" && !kept.deptHeadcount, kept.deptHeadcountRun);
  asked.length = 0;
  f = await DH.deptLookups(seedH, kept as never, { env: env100, fetch: by(() => (mock as Any)()), nowMs: t0 + 60_000 });
  check("  the next server asks only for the rest", f.recs.length === 4 && !asked.includes("0"), asked);
  check("  and puts what was kept in its place", DH.deptPlace(kept as never) === 1 && kept.deptHeadcount.c_h0.dept.sales === 9 && !kept.deptHeadcountRun.held && kept.deptHeadcountRun.n === 2);
  check("the words members read: Merlin's headcount read, the month; never the provider or LinkedIn", SE.DEPT_SAY("2026-12-03T00:00:00Z") === "Merlin's headcount read, Dec 2026" && SE.sellersWords(6) === "About 6 people in sales" && !/linkedin|blitz|firecrawl/i.test(SE.DEPT_SAY("2026-12-03")));

  /* ---------- 7. the homepage's tools and marks ---------- */
  console.log("\n7. The homepage's tools and marks");
  const html = `<html><head><script src="//js.hs-scripts.com/1.js"></script><script src="https://cdn.segment.com/analytics.js"></script><script>fbq('init','1')</script><script src="https://snap.licdn.com/li.lms-analytics/insight.min.js"></script></head><body><h1>Quillon QPX and QRM</h1><a>Contact sales</a> QPX QRM QPX</body></html>`;
  const tools = ST.stackOf(html);
  check("tools read from script tags", ["hubspot", "segment", "meta-pixel", "li-insight"].every((x) => tools.includes(x as never)), tools);
  check("the professional network's tag reads as an ad tracking tag", ST.TOOL_SAY["li-insight"] === "an ad tracking tag");
  const m1 = ST.marksOf("<p>Quillon ABC DEF for teams</p>", ago(200));
  const m2 = ST.marksOf(html, ago(10));
  const d = ST.siteDiff({ marks: m1, host: "quillon.example" }, { marks: m2, host: "quillon.example" }, ago(10));
  check("a contact sales button appearing and new short names are a site change", !!d?.contactSales && (d?.newNames ?? []).includes("QPX"), d);
  check("a new host is a site move", ST.siteDiff({ marks: m2, host: "quillon.example" }, { marks: m2, host: "quillonhq.example" }, ago(1))?.moved === true);
  check("the same site is no change", ST.siteDiff({ marks: m2, host: "quillon.example" }, { marks: m2, host: "www.quillon.example" }, ago(1)) === null);

  console.log(`\n${failures ? "FAILED" : "ok"}: ${passes} passed, ${failures} failed`);
}

main()
  .catch((e) => {
    console.error(e);
    failures++;
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    process.exit(failures ? 1 : 0);
  });
