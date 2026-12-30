/**
 * Daily coverage and the signal matrix (lib/radar/coverage.ts, lib/radar/matrix.ts, scripts/audit-signal-coverage.mts,
 * docs/signal-matrix.md), in process on a made-up seed with members in every function:
 *   1. every function on the platform is counted, in order, members or not; Other and a member with no function or no
 *      ideal client are not ready and say why;
 *   2. the tiers: an open role is high, an event at High is high, an event at Medium or a calendar mark is building, a
 *      standing state is warming and never counted as high intent;
 *   3. the day follows the run: what was sent before today is not counted again, what was sent today still is, the
 *      daily cap holds, and supply (no memory) is never below today;
 *   4. the counts add up: share, short, shortfall and the fallback, per function and in all;
 *   5. pure and read-only: the state is the same after (in memory and on disk), the same answer twice;
 *   6. the matrix: every function has a row, every source is a permitted one and none is a licensed dataset, every
 *      kind is a Crystal Ball kind, the ranking is by members unblocked per unit of cost;
 *   7. the audit script prints counts only (no member, company or email) and writes nothing.
 * Every company and person here is made up.
 *
 *   npx tsx scripts/test-signal-coverage.mts      exits 1 on any failure
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-sigcov-"));
const DAY = 86_400_000;
const t0 = Date.parse("2026-12-18T15:00:00Z");
// The clock stands at that day for the whole run: what reads "now" by itself reads the same day as what is told it.
Date.now = () => t0;
const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);
const monthAgo = (n: number) => {
  const d = new Date(t0);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};

const SW = "Software Development";
const co = (id: string, name: string, extra: Record<string, string> = {}) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: SW, employees: "51–200", revenue: "$1M–$5M", hq: "Denver, CO", ...extra } });
const seat = (id: string, companyId: string, fields: Record<string, string>, addedAt?: string) => ({ id, companyId, fields, verified: false, ...(addedAt ? { addedAt } : {}) });
const openRole = (c: string, fn: string, role: string) => seat(`e_${c}_open`, c, { source: "Demand scan", role, function: fn, status: "Open role", posting: `https://${c.slice(2)}.example/jobs/1` });

/** One member a function, more in Sales, Marketing, RevOps and Finance (the mix the method weighs), and three who can get nothing. */
const FN_MEMBERS: [string, string, number][] = [
  ["Sales", "Fractional VP Sales", 3],
  ["Marketing", "Fractional CMO", 2],
  ["RevOps", "Fractional RevOps", 2],
  ["Customer Success", "Fractional CCO", 1],
  ["Partnerships", "Fractional Head of Partnerships", 1],
  ["Growth", "Fractional Head of Growth", 1],
  ["Product Marketing", "Fractional PMM", 1],
  ["Enablement", "Fractional Enablement Lead", 1],
  ["AI GTM", "Fractional GTM Engineer", 1],
  ["Technology", "Fractional CTO", 1],
  ["Finance", "Fractional CFO", 2],
  ["Operations", "Fractional COO", 1],
  ["People", "Fractional Head of People", 1],
  ["Product", "Fractional CPO", 1],
  ["Legal", "Fractional General Counsel", 1],
  ["Executive", "Fractional CEO", 1],
];
const slug = (fn: string) => fn.replace(/\W+/g, "").toLowerCase();
const members: { id: string; name: string; email: string; title: string; token: string; fn: string | null }[] = [];
for (const [fn, title, n] of FN_MEMBERS)
  for (let i = 1; i <= n; i++) members.push({ id: `mem_${slug(fn)}_${i}`, name: `Pat ${fn.replace(/\W+/g, "")}${i} Example`, email: `${slug(fn)}${i}@example.com`, title, token: `tok-sigcov-${slug(fn)}-${i}`, fn });
members.push({ id: "mem_other_1", name: "Oli Other Example", email: "other1@example.com", title: "Fractional Something", token: "tok-sigcov-other", fn: "Other" });
members.push({ id: "mem_nofn_1", name: "Nan Nofunction Example", email: "nofn1@example.com", title: "", token: "tok-sigcov-nofn", fn: null });
// A Sales member with no ideal client: nothing can reach them.
members.push({ id: "mem_noicp_1", name: "Ivy Noicp Example", email: "noicp1@example.com", title: "Fractional VP Sales", token: "tok-sigcov-noicp", fn: "Sales" });

const seed = {
  // Long before any window, and within the 180 days a posting reads as open (lib/openings.ts).
  builtAt: iso(t0 - 150 * DAY),
  members: members.map(({ fn: _fn, ...m }) => m),
  companies: [
    co("c_sa", "Aldermoor Software"),
    co("c_sb", "Birchgate Apps"),
    co("c_mk", "Copperleaf Cloud"),
    co("c_fd", "Driftwood Systems"),
    co("c_fr", "Elmstead Labs"),
    co("c_td", "Fernhollow Tech"),
    co("c_bd", "Glenrock Data"),
    co("c_ar", "Hazelmere Works"),
    co("c_hc", "Ironbridge Health", { employees: "51–200" }),
    co("c_gap", "Juniper Vale", { revenue: "$5M–$20M" }),
    co("c_adj", "Kestrel Point"),
    co("c_out", "Larchfield Retail", { industry: "Retail" }),
  ],
  engagements: [
    openRole("c_sa", "Sales", "Fractional VP Sales"),
    openRole("c_sb", "Sales", "Fractional Head of Sales"),
    openRole("c_mk", "Marketing", "Fractional CMO"),
    // Outside the ideal client (retail): counted for nobody.
    openRole("c_out", "Sales", "Fractional VP Sales"),
    // A fractional CMO hired 5 months ago, on file since 2 days ago: an adjacent hire (Sales usually follows).
    seat("e_adj_cmo", "c_adj", { source: "Seat scan", operator: "Quinn Holder", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: monthAgo(5), status: "Active", end: "Ongoing" }, iso(t0 - 2 * DAY)),
  ],
  contacts: [],
};

const icp = { industries: ["SaaS"], employees: [], revenue: [], countries: [] };
const profiles: Record<string, unknown> = {};
for (const m of members) profiles[m.id] = m.fn === null ? { onboarded: true, icp } : m.id === "mem_noicp_1" ? { function: "Sales", onboarded: true } : { function: m.fn, onboarded: true, icp };
const today = day(t0);
const state = {
  ledger: [],
  values: {},
  unlocks: {},
  seen: Object.fromEntries(members.map((m) => [m.id, iso(t0 - DAY)])),
  profiles,
  radar: {
    lastRunAt: iso(t0 - DAY),
    lastRunDay: day(t0 - DAY),
    members: {
      // Sales 2 was sent Aldermoor's role 3 days ago: it is not counted again today.
      mem_sales_2: { sent: { [`role:PUB_e_c_sa_open`]: iso(t0 - 3 * DAY) }, lastAt: iso(t0 - 3 * DAY), shown: { c_sa: iso(t0 - 3 * DAY) } },
      // Sales 1 was sent both roles this morning (its first run): what went today is still today's.
      mem_sales_1: { sent: { [`role:PUB_e_c_sa_open`]: iso(t0 - 2 * 3600_000), [`role:PUB_e_c_sb_open`]: iso(t0 - 2 * 3600_000) }, lastAt: iso(t0 - 2 * 3600_000), shown: { c_sa: iso(t0 - 2 * 3600_000), c_sb: iso(t0 - 2 * 3600_000) } },
    },
    stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 },
  },
  // A CFO and a CTO gone from their companies' own team pages this week.
  leaderDepartures: [
    { companyId: "c_fd", fn: "Finance", kind: "full-time", level: "C-level", at: iso(t0 - 2 * DAY), seenAt: iso(t0 - 62 * DAY) },
    { companyId: "c_td", fn: "Technology", kind: "full-time", level: "C-level", at: iso(t0 - 3 * DAY), seenAt: iso(t0 - 63 * DAY) },
  ],
  // A new full-time VP Sales on a team page (RevOps help usually follows).
  leaderArrivals: [{ companyId: "c_ar", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 2 * DAY) }],
  // First full-time sales hires posted.
  salesBuild: { c_bd: { n: 3, at: iso(t0 - DAY), hist: [{ n: 0, at: iso(t0 - 40 * DAY) }, { n: 3, at: iso(t0 - DAY) }], rises: [{ at: iso(t0 - DAY), from: 0, to: 3 }] } },
  // Grew into 51–200 people.
  headcount: { c_hc: [{ band: "11–50", at: iso(t0 - 300 * DAY) }, { band: "51–200", at: iso(t0 - 2 * DAY) }] },
  // A team page read this month that lists a Sales leader only: gaps where a leader is usual at $5M–$20M.
  leaders: {
    c_gap: {
      status: "found", checkedAt: iso(t0 - 20 * DAY), ok: true, hash: "h1", hashAt: iso(t0 - 20 * DAY), team: true, teamAt: iso(t0 - 20 * DAY), v: 4,
      functions: { Sales: { level: "VP", kind: "full-time", how: "team page", url: "https://gap.example/team", seenAt: iso(t0 - 20 * DAY) } },
    },
  },
  // A $6M raise this week (SEC Form D), recorded yesterday.
  funding: {
    raises: [{ companyId: "c_fr", fileNum: "021-000001", accessions: ["0000000000-26-000001"], filed: day(t0 - 4 * DAY), lastFiled: day(t0 - 4 * DAY), firstSale: day(t0 - 6 * DAY), sold: 6_000_000, offered: 8_000_000, band: "$5M–$20M", round: "equity", industry: "Other Technology", rule: "name", at: iso(t0 - DAY), via: "daily", source: "SEC filing" }],
  },
};

writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "sigcov-test-id-secret", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_SCHEDULER: "0" });
for (const k of ["RN_BILLING", "RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_INTEL_SEED_KEY", "RN_FUNDING", "RN_LEADERS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("no network", { status: 599 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const dirHash = () => {
  const h = createHash("sha256");
  for (const f of readdirSync(dir).sort()) h.update(f).update(readFileSync(path.join(dir, f)));
  return h.digest("hex");
};

async function main() {
  const t = await import("../lib/table");
  const T = t.tableInternals;
  // The sent keys carry the seat's public id, as the run writes them.
  const pub = (id: string) => T.pubId(id);
  const st = JSON.parse(JSON.stringify(state));
  for (const m of Object.values(st.radar.members) as { sent: Record<string, string> }[])
    m.sent = Object.fromEntries(Object.entries(m.sent).map(([k, v]) => [k.replace(/PUB_(\w+)/, (_x, id) => pub(id)), v]));
  for (const m of Object.values(st.radar.members) as { shown: Record<string, string> }[]) m.shown = Object.fromEntries(Object.entries(m.shown));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(st));

  const { dailyCoverage, tierOf, COVERAGE_GOAL } = await import("../lib/radar/coverage");
  const { SIGNALS, SOURCE_WORDS, BANNED_SOURCES, matrixByFunction, rankGaps, REQUESTS_PER_DAY_UNIT } = await import("../lib/radar/matrix");
  const { FUNCTIONS } = await import("../lib/tableFields");
  const { RADAR_KINDS, RADAR_DAY_MAX } = await import("../lib/radar/types");
  const [sd, s] = await Promise.all([t.loadSeed(), t.loadState()]);
  const before = JSON.stringify(s);
  const diskBefore = dirHash();
  const cov = dailyCoverage(sd, s, t0);
  const byFn = new Map(cov.functions.map((f) => [f.fn, f]));
  const mem = (id: string) => cov.members.find((m) => m.memberId === id)!;

  /* ---------- 1. every function, and who can get nothing ---------- */
  console.log("\n1. Every function on the platform");
  check("17 functions, every one in FUNCTIONS order", cov.functions.length === 17 && cov.functions.map((f) => f.fn).join() === FUNCTIONS.join(), cov.functions.map((f) => f.fn));
  check("every member signed in is counted once", cov.members.length === members.length, cov.members.length);
  check("each function counts its members", FN_MEMBERS.every(([fn, , n]) => byFn.get(fn)!.members === n + (fn === "Sales" ? 1 : 0)), cov.functions.map((f) => [f.fn, f.members]));
  check("Other: not ready, said why", mem("mem_other_1").notReady === "other" && mem("mem_other_1").high === 0);
  check("no function on file: counted under Other, not ready", mem("mem_nofn_1").fn === "Other" && mem("mem_nofn_1").notReady === "no-function");
  check("no ideal client: not ready", mem("mem_noicp_1").notReady === "no-icp" && mem("mem_noicp_1").high === 0);
  check("Other's row: 2 members, none ready, both short", byFn.get("Other")!.members === 2 && byFn.get("Other")!.ready === 0 && byFn.get("Other")!.short === 2 && byFn.get("Other")!.shortfall === 2 * COVERAGE_GOAL);

  /* ---------- 2. tiers ---------- */
  console.log("\n2. Tiers, never dressed up");
  check("an open role is high", tierOf({ kind: "role", band: "High", standing: true }) === "high");
  check("an event at High is high", tierOf({ kind: "departure", band: "High" }) === "high");
  check("an event at Medium is building", tierOf({ kind: "sales-build", band: "Medium" }) === "building");
  check("a calendar mark at High is building (nothing new happened)", tierOf({ kind: "tenure", band: "High" }) === "building" && tierOf({ kind: "adjacent", band: "High", reopen: { from: 0, to: 1 } }) === "building");
  check("a standing state is warming", tierOf({ kind: "gap", band: "Medium", standing: true }) === "warming" && tierOf({ kind: "adjacent", band: "High", standing: true }) === "warming");
  check("Low is nothing", tierOf({ kind: "funding", band: "Low" }) === null);
  const fin = mem("mem_finance_1");
  check("Finance: the CFO gone from the team page and the raise are high (2, covered)", fin.high === 2 && (fin.byKind.departure ?? 0) === 1 && (fin.byKind.funding ?? 0) === 1, fin);
  const tech = mem("mem_technology_1");
  check("Technology: the CTO gone is high (1, short by 1)", tech.high === 1 && tech.byKind.departure === 1, tech);
  const rev = mem("mem_revops_1");
  check("RevOps: a new sales leader reads Medium with the team page unread (building, not high); the sales build is too early in its window to count", rev.high === 0 && rev.building === 1, rev);
  const ppl = mem("mem_people_1");
  check("People: the gap still on the team page is warming, never high", ppl.high === 0 && ppl.warming + ppl.building >= 1, ppl);
  check("covered counts high alone: building and warming never do", cov.functions.every((f) => f.covered === cov.members.filter((m) => m.fn === f.fn && m.high >= COVERAGE_GOAL).length));
  const legal = mem("mem_legal_1");
  check("Legal: nothing reaches it (short by 2)", legal.high === 0 && byFn.get("Legal")!.shortfall === 2, legal);

  /* ---------- 3. the day follows the run ---------- */
  console.log("\n3. The day, as the run makes it");
  const s1 = mem("mem_sales_1");
  const s2 = mem("mem_sales_2");
  const s3 = mem("mem_sales_3");
  check("a first-time Sales member: both open roles in the ideal client (the retail one left out) and the raise (3, covered)", s3.high === 3 && s3.byKind.role === 2 && s3.byKind.funding === 1, s3);
  check("sent this morning still counts today (the same answer before and after the run)", s1.high === s3.high, s1);
  check("sent 3 days ago is not counted again", !s2.byKind.role || s2.byKind.role < 2, s2);
  // As the run does: an older role the member never got comes back only on a thin day (fewer than 2 companies from events).
  check("the other role, first seen before the window, waits for a thin day: today the raise alone is high", s2.high === 1 && s2.byKind.funding === 1 && s2.supply.high === 3, s2);
  check("no member's day holds more than the run's cap", cov.members.every((m) => m.high + m.building + m.warming <= RADAR_DAY_MAX));
  check("supply is never below today", cov.members.every((m) => m.supply.high >= m.high));
  const mkt = mem("mem_marketing_1");
  check("Marketing: the open role and the raise (2, covered)", mkt.high === 2, mkt);

  /* ---------- 4. the counts add up ---------- */
  console.log("\n4. The counts add up");
  const sum = (f: (x: (typeof cov.functions)[number]) => number) => cov.functions.reduce((a, x) => a + f(x), 0);
  check("totals are the sum of the functions", (["members", "ready", "covered", "short", "shortfall", "withFallback", "supplyCovered", "high", "building", "warming"] as const).every((k) => cov.total[k] === sum((x) => x[k])), cov.total);
  check("covered plus short is every member", cov.functions.every((f) => f.covered + f.short === f.members));
  check("share is covered over members", cov.functions.every((f) => Math.abs(f.share - (f.members ? f.covered / f.members : 0)) < 1e-9) && Math.abs(cov.total.share - cov.total.covered / cov.total.members) < 1e-9);
  check("shortfall is the goal minus high, for each short member", cov.functions.every((f) => f.shortfall === cov.members.filter((m) => m.fn === f.fn && m.high < COVERAGE_GOAL).reduce((a, m) => a + COVERAGE_GOAL - m.high, 0)));
  check("the fallback never lowers coverage", cov.functions.every((f) => f.withFallback >= f.covered));
  check("Sales: 2 of 4 covered (one had a role already, one has no ideal client)", byFn.get("Sales")!.covered === 2 && byFn.get("Sales")!.members === 4 && byFn.get("Sales")!.supplyCovered === 3, byFn.get("Sales"));
  check("the signals read: events and standing states, by kind", cov.signals.events > 0 && cov.signals.standing > 0 && (cov.signals.byKind.departure ?? 0) === 2 && (cov.signals.byKind.funding ?? 0) === 1, cov.signals);
  const noFunding = dailyCoverage(sd, s, t0, { funding: false });
  check("without the filings (RN_FUNDING off): no funding signal, Finance short", (noFunding.signals.byKind.funding ?? 0) === 0 && noFunding.members.find((m) => m.memberId === "mem_finance_1")!.high === 1);
  const goal4 = dailyCoverage(sd, s, t0, { goal: 4 });
  check("the goal is a setting: at 4, nobody here is covered", goal4.goal === 4 && goal4.total.covered === 0, goal4.total);

  /* ---------- 5. pure and read-only ---------- */
  console.log("\n5. Pure and read-only");
  check("the state is unchanged in memory", JSON.stringify(s) === before);
  check("nothing written to disk", dirHash() === diskBefore);
  const again = dailyCoverage(sd, s, t0);
  check("the same answer twice", JSON.stringify(again) === JSON.stringify(cov));

  /* ---------- 6. the matrix ---------- */
  console.log("\n6. The signal matrix");
  const rows = matrixByFunction();
  check("a row for every function", rows.length === FUNCTIONS.length && rows.every((r, i) => r.fn === FUNCTIONS[i]));
  check("every function but Other has a signal Merlin has, and one to build", rows.filter((r) => r.fn !== "Other").every((r) => r.counts.have >= 1 && r.counts.partial + r.counts.missing >= 2), rows.map((r) => [r.fn, r.counts]));
  check("Other has no row of signals (Crystal Ball has nothing for it)", rows.find((r) => r.fn === "Other")!.signals.length === 0);
  check("every source is a permitted one", SIGNALS.every((x) => x.sources.length && x.sources.every((src) => src in SOURCE_WORDS)));
  const text = JSON.stringify(SIGNALS) + JSON.stringify(SOURCE_WORDS);
  check("no licensed or purchased dataset anywhere", BANNED_SOURCES.every((b) => !text.toLowerCase().includes(b.toLowerCase())));
  check("every kind named is a Crystal Ball kind", SIGNALS.every((x) => !x.kind || (RADAR_KINDS as readonly string[]).includes(x.kind)));
  check("every Crystal Ball kind is in the matrix", RADAR_KINDS.every((k) => SIGNALS.some((x) => x.kind === k)));
  check("every function named is a function", SIGNALS.every((x) => Object.keys(x.fns).every((f) => (FUNCTIONS as readonly string[]).includes(f))));
  check("each signal says detector, threshold and cost", SIGNALS.every((x) => x.detector.length > 10 && x.threshold.length > 10 && Number.isFinite(x.reqPerDay) && x.reqPerDay >= 0));
  check("a signal to build is missing or partial somewhere, with a build plan", SIGNALS.filter((x) => x.build).every((x) => Object.values(x.fns).some((st) => st !== "have") && x.build!.days > 0 && x.build!.perMemberDay > 0));
  check("peer and public both marked", SIGNALS.some((x) => x.needs === "peer") && SIGNALS.some((x) => x.needs === "public"));
  const ranks = rankGaps(cov.functions);
  check("ranked by score, highest first", ranks.every((r, i) => i === 0 || ranks[i - 1].score >= r.score) && ranks.length === SIGNALS.filter((x) => x.build).length);
  check("score is members unblocked over cost", ranks.every((r) => Math.abs(r.score - r.unblocked / r.cost) < 1e-9));
  const one = SIGNALS.find((x) => x.id === "pe-portfolio-add")!;
  check("cost is build days plus requests over the unit", Math.abs(ranks.find((r) => r.id === one.id)!.cost - (one.build!.days + one.reqPerDay / REQUESTS_PER_DAY_UNIT)) < 1e-9);
  const nobodyShort = rankGaps(cov.functions.map((f) => ({ ...f, short: 0, shortfall: 0 })));
  check("nobody short: nothing unblocked", nobodyShort.every((r) => r.unblocked === 0));
  const onlyLegal = rankGaps(cov.functions.map((f) => (f.fn === "Legal" ? f : { ...f, short: 0, shortfall: 0 })));
  check("only Legal short: a Legal signal ranks above one that serves no Legal member", onlyLegal.findIndex((r) => r.fns.includes("Legal")) < onlyLegal.findIndex((r) => !r.fns.includes("Legal")));
  console.log(`   made-up seed: ${cov.total.covered} of ${cov.total.members} covered; top 5 to build: ${ranks.slice(0, 5).map((r) => r.id).join(", ")}`);

  /* ---------- 7. the audit script ---------- */
  console.log("\n7. The audit script");
  const run = (...a: string[]) =>
    execFileSync("npx", ["tsx", path.join(path.dirname(new URL(import.meta.url).pathname), "audit-signal-coverage.mts"), "--now", iso(t0), ...a], { env: { ...process.env }, encoding: "utf8" });
  const out = run();
  check("it lists every function", FUNCTIONS.every((f) => out.includes(f)), out.slice(0, 400));
  const names = [...seed.members.map((m) => m.name), ...seed.members.map((m) => m.email), ...seed.companies.map((c) => c.fields.name), ...seed.members.map((m) => m.id), ...seed.companies.map((c) => c.id), "Quinn Holder", "example"];
  check("counts only: no member, company, person, id or email", names.every((n) => !out.includes(n)), names.filter((n) => out.includes(n)));
  const js = JSON.parse(run("--json").trim());
  check("--json: the same counts", js.total.covered === cov.total.covered && js.functions.length === 17 && !("members" in js), js.total);
  check("the script wrote nothing", dirHash() === diskBefore);

  /* ---------- 8. after the first wave: the same seed with careers, team pages and members' reports for every function ---------- */
  console.log("\n8. After the first wave (lib/radar/wave1.ts)");
  const after = afterWave(sd, s);
  const cov2 = dailyCoverage(after.seed, after.state, t0);
  console.log(`   before: ${cov.total.covered} of ${cov.total.members} covered (high ${cov.total.high}); after: ${cov2.total.covered} of ${cov2.total.members} (high ${cov2.total.high})`);
  for (const f of cov2.functions) console.log(`   ${f.fn}: ${byFn.get(f.fn)!.covered} -> ${f.covered} of ${f.members}`);
  check("the first wave covers more members than before", cov2.total.covered > cov.total.covered, cov2.total);
  check("every function with a ready member is covered after", cov2.functions.filter((f) => f.fn !== "Other").every((f) => f.covered === f.ready), cov2.functions.map((f) => [f.fn, f.covered, f.ready]));
  check("nobody covered before loses it", cov.members.every((m) => m.high < COVERAGE_GOAL || cov2.members.find((x) => x.memberId === m.memberId)!.high >= COVERAGE_GOAL));
  check("the base state was not touched", JSON.stringify(s) === before);

  console.log(`\n${failures ? "FAILED" : "ok"}: ${passes} passed, ${failures} failed`);
}

/** The first wave's inputs on the made-up seed: two made-up companies a function, each with a fresh careers read and a team page read twice. */
const WAVE_TITLES: Record<string, [string, string]> = {
  Sales: ["VP of Sales", "Founding Account Executive"],
  Marketing: ["Head of Marketing", "Marketing Manager"],
  RevOps: ["Director of Revenue Operations", "Revenue Operations Analyst"],
  "Customer Success": ["Head of Customer Success", "Customer Success Manager"],
  Partnerships: ["Head of Partnerships", "Partner Manager"],
  Growth: ["Head of Growth", "Growth Marketing Manager"],
  "Product Marketing": ["Director of Product Marketing", "Product Marketing Manager"],
  Enablement: ["Head of Sales Enablement", "Sales Enablement Manager"],
  "AI GTM": ["Head of GTM Engineering", "GTM Engineer"],
  Technology: ["VP of Engineering", "Senior Software Engineer"],
  Finance: ["VP of Finance", "Controller"],
  Operations: ["VP of Operations", "Operations Manager"],
  People: ["Head of People", "Recruiter"],
  Product: ["Head of Product", "Product Manager"],
  Legal: ["General Counsel", "Contracts Manager"],
  Executive: ["Chief of Staff", "Executive Assistant"],
};
const WAVE_NAMES = ["Ashby", "Brindle", "Corrow", "Dunmere", "Eskdale", "Farrow", "Gilmour", "Halloway", "Inchmore", "Jessop", "Kilburn", "Lowther", "Marchant", "Norbury", "Ormsby", "Penrith"];
function afterWave<Sd extends { companies: { id: string; fields: Record<string, string> }[] }, St extends Record<string, unknown>>(sd: Sd, s: St): { seed: Sd; state: St } {
  const seed2 = JSON.parse(JSON.stringify(sd)) as Sd;
  const st2 = JSON.parse(JSON.stringify(s)) as St & Record<string, any>;
  st2.careerRoles ??= {};
  st2.leaders ??= {};
  st2.needReports ??= {};
  st2.leaderArrivals ??= [];
  const teamAt = iso(t0 - 4 * DAY);
  Object.keys(WAVE_TITLES).forEach((fn, i) => {
    const [lead, first] = WAVE_TITLES[fn];
    for (const k of [1, 2]) {
      const id = `c_w${i}_${k}`;
      seed2.companies.push(co(id, `${WAVE_NAMES[i]} ${k === 1 ? "Forge" : "Harbor"}`, { industry: "SaaS" }) as Sd["companies"][number]);
      st2.leaders[id] = { status: "found", checkedAt: teamAt, ok: true, hash: `w${i}${k}`, hashAt: iso(t0 - 40 * DAY), team: true, teamAt, readAt: teamAt, v: 4, functions: {} };
      const posted = day(t0 - (k === 1 ? 2 : 3) * DAY);
      const role = k === 1 ? { t: lead, u: `https://${id.slice(2)}.example/jobs/lead`, s: posted, f: fn, l: 1 } : { t: first, u: `https://${id.slice(2)}.example/jobs/first`, s: posted, f: fn, c: { first: 1 } };
      st2.careerRoles[id] = { at: iso(t0 - DAY), roles: fn === "Executive" ? [] : [role] };
    }
    // Executive: a new CEO on a team page, and a need two members heard.
    if (fn === "Executive") {
      st2.leaderArrivals.push({ companyId: `c_w${i}_1`, fn: "Executive", kind: "full-time", level: "C-level", at: iso(t0 - 2 * DAY) });
      st2.needReports[`c_w${i}_2`] = { Executive: [{ by: "mem_sales_3", at: iso(t0 - 3 * DAY) }, { by: "mem_marketing_2", at: iso(t0 - 2 * DAY) }] };
    }
  });
  return { seed: seed2, state: st2 };
}

main()
  .catch((e) => {
    console.error(e);
    failures++;
  })
  .finally(() => {
    // SIGCOV_KEEP=1 keeps the made-up data folder (it is printed) to run the audit script on it by hand.
    if (process.env.SIGCOV_KEEP === "1") console.log(`made-up data kept in ${dir}`);
    else rmSync(dir, { recursive: true, force: true });
    process.exit(failures ? 1 : 0);
  });
