/**
 * What was written this hour shows this hour, in every kind (lib/radar/signals.ts hourEnd, lib/radar/wave1.ts, lib/people/moves.ts).
 * Crystal Ball's passes are worked out as of the hour's start, one for the whole hour. For each kind: a record written half past the
 * hour is in the hour's pass, dated as the pass worked out at that very moment dates it; the same record dated in the next hour is
 * in neither. Made-up companies, in process.
 *
 *   npx tsx scripts/test-signals-now.mts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-signow-"));
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
const DAY = 86_400_000;
const HOUR = Date.parse("2026-12-18T15:00:00Z");
const WRITTEN = HOUR + 30 * 60_000;
const NOW = HOUR + 45 * 60_000;
const NEXT = HOUR + 65 * 60_000;
const iso = (ms: number) => new Date(ms).toISOString();
const ago = (d: number) => iso(HOUR - d * DAY);
const dago = (d: number) => ago(d).slice(0, 10);

type Any = Record<string, any>;
const team = (functions: Any = {}) => ({ status: "found", checkedAt: ago(4), ok: true, hash: "h", hashAt: ago(40), team: true, teamAt: ago(4), readAt: ago(4), v: 4, functions });
const live = (value: string, at: string) => ({ value, status: "live", by: "test", at });
const raise = (id: string, d: number, sold: number, at: string) => ({
  companyId: id, fileNum: `021-${id}-${d}`, accessions: [`acc-${id}-${d}`], filed: dago(d), lastFiled: dago(d), firstSale: dago(d + 2), sold, offered: sold, band: "$5M–$20M", round: "equity", industry: "Other Technology", rule: "name", at,
});
const arrival = (id: string, fn: string, level: string, at: string) => ({ companyId: id, fn, kind: "full-time", level, at });
const push = (s: Any, k: string, x: unknown) => (s[k] ??= []).push(x);
const NAME = (id: string) => `Quillon ${id.slice(2)} Works`;

/** One kind: what is written, and the finding it makes. `state`: listed as a state, never as news. */
interface Case { name: string; kind: string; fn?: string; state?: true; build: (s: Any, id: string, at: string) => void }
const about = (text: string, st: (at: string) => Any = () => ({})) => (s: Any, id: string, at: string) => {
  s.values[`${id}.about`] = live(text, at);
  ((s.about ??= { companies: {}, lastRun: null }).companies as Any)[id] = { s: "filled", at, ...st(at) };
};
const moved = (s: Any, id: string, at: string, p: string, w?: string) => {
  const li = ((s.paths ??= {}).m1 ??= { linkedin: { at, rows: [], moved: [] } }).linkedin;
  li.moved.push({ k: `k-${id}`, c: NAME(id), p, at, ...(w ? { w } : {}) });
};
/** Written by a member. */
const MEMBER: Case[] = [
  { name: "someone in the member's own connections file became a leader", kind: "connection-moved", build: (s, id, at) => moved(s, id, at, "VP Finance") },
  { name: "  and one who became a revenue leader, no marketing leader listed", kind: "seat-need", fn: "Marketing", build: (s, id, at) => ((s.leaders[id] = team()), moved(s, id, at, "VP Sales")) },
  { name: "someone the member worked with moved, in their own file", kind: "people-move", build: (s, id, at) => moved(s, id, at, "Account Executive", "Old Seat Works") },
  { name: "a Google contact who writes from another company now", kind: "people-move", build: (s, id, at) => ((((s.network ??= {}).m1 ??= { con: { at, companies: {} } }).con.companies as Any)[id] = { n: 1, people: [{ name: "Ana Thistle", org: "Old Seat Works", at }] }) },
  { name: "a member says a company is PE-backed", kind: "seat-need", fn: "RevOps", build: (s, id, at) => ((s.leaders[id] = team()), (s.values[`${id}.ownership`] = live("PE-backed", at))) },
  { name: "a member heard a need", kind: "member-need", fn: "Finance", build: (s, id, at) => ((s.needReports ??= {})[id] = { Finance: [{ by: "m2", at }] }) },
];
/** Written by Merlin's own reads. */
const READ: Case[] = [
  { name: "a new CEO on the team page", kind: "leader-change", fn: "Executive", build: (s, id, at) => push(s, "leaderArrivals", arrival(id, "Executive", "C-level", at)) },
  { name: "a new sales leader on the team page", kind: "leader-change", fn: "Sales", build: (s, id, at) => push(s, "leaderArrivals", arrival(id, "Sales", "C-level", at)) },
  { name: "the sales leader gone from the team page", kind: "seat-need", fn: "Sales", build: (s, id, at) => ((s.leaders[id] = team()), push(s, "leaderDepartures", { companyId: id, fn: "Sales", kind: "full-time", level: "VP", at, seenAt: ago(60) })) },
  { name: "the RevOps leader gone from the team page", kind: "seat-need", fn: "RevOps", build: (s, id, at) => ((s.leaders[id] = team()), push(s, "leaderDepartures", { companyId: id, fn: "RevOps", kind: "full-time", level: "VP", at, seenAt: ago(60) })) },
  { name: "open roles up fast on the careers page", kind: "rapid-hiring", build: (s, id, at) => ((s.salesBuild ??= {})[id] = { n: 30, at, hist: [{ n: 2, at: ago(40) }, { n: 30, at }] }) },
  { name: "a raise with sales roles already posted", kind: "rapid-hiring", build: (s, id, at) => (((s.careerRoles ??= {})[id] = { at: ago(1), roles: [1, 2, 3, 4, 5, 6].map((i) => ({ t: `Account Executive ${i}`, u: `https://jobs.example/${id}/${i}`, s: dago(5), f: "Sales" })) }), push((s.funding ??= {}), "raises", raise(id, 6, 6_000_000, at))) },
  { name: "sales hiring fast in the headcount read", kind: "rapid-hiring", fn: "Sales", build: (s, id, at) => ((s.deptHeadcount ??= {})[id] = { dept: { sales: 12 }, total: 300, recentHiresByDept: { sales: 4 }, readAt: at, source: "headcount provider" }) },
  { name: "a second raise", kind: "second-raise", build: (s, id, at) => (push((s.funding ??= {}), "raises", raise(id, 300, 3_000_000, ago(298))), push(s.funding, "raises", raise(id, 5, 4_000_000, at))) },
  { name: "a website changed to product-led", kind: "plg", build: (s, id, at) => (about("Quillon builds scheduling.", (x) => ({ at: ago(10), motionWas: { from: "Inside sales", to: "PLG", at: x } }))(s, id, at)) },
  { name: "a size jump at a regulated company", kind: "regulated", build: (s, id, at) => (about("Quillon builds HIPAA compliant scheduling for clinics.")(s, id, ago(10)), ((s.headcount ??= {})[id] = [{ band: "51–200", at: ago(200) }, { band: "201–500", at }])) },
  { name: "regulated work named on the website", kind: "regulated", state: true, build: about("Quillon builds HIPAA compliant scheduling for clinics.") },
  { name: "a security claim on the website", kind: "trust", state: true, build: about("Quillon is SOC 2 Type II certified.") },
  { name: "a partner program on the website", kind: "partner-program", state: true, build: about("Quillon runs a partner program for resellers.") },
];
const CASES: Case[] = [...MEMBER, ...READ];

const cases = CASES.map((c, i) => ({ ...c, id: `c_now${i}` }));
const seedFile = {
  builtAt: ago(300),
  members: [
    { id: "m1", name: "Rita Example", email: "rita@example.com", title: "Fractional VP RevOps", token: "tok-m1" },
    { id: "m2", name: "Nate Example", email: "nate@example.com", title: "Fractional CFO", token: "tok-m2" },
  ],
  companies: [
    { id: "c_old", fields: { name: "Old Seat Works", website: "oldseat.example", industry: "SaaS", employees: "51–200", revenue: "$1M–$5M", hq: "Denver, CO" } },
    ...cases.map((c) => ({ id: c.id, fields: { name: NAME(c.id), website: `${c.id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$1M–$5M", hq: "Denver, CO" } })),
  ],
  engagements: [{ id: "e_old", companyId: "c_old", fields: { source: "Published engagement", operator: "Rita Example", function: "RevOps", type: "Fractional", start: "2025-01", status: "Ended", end: "2026-06" } }],
  contacts: [],
};
writeFileSync(path.join(dir, "seed.json"), JSON.stringify(seedFile));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ID_SECRET: "signals-now-test-id-secret", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_SCHEDULER: "0", RN_PEOPLE_MOVES: "1", RN_SLOW: "off" });
for (const k of ["RN_BILLING", "RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_FUNDING", "RN_LEADERS", "RN_HEADCOUNT", "FIRECRAWL_API_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("no network", { status: 599 })) as typeof fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, more?: unknown) => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 700)}`}`);
};

const T = await import("../lib/table");
const Sg = await import("../lib/radar/signals");
const seed = await T.loadSeed();
const base = await T.loadState();
/** The state with every case's record dated `at`. */
const world = (at: string) => {
  const s = JSON.parse(JSON.stringify(base)) as Any;
  s.values ??= {};
  s.leaders ??= {};
  for (const c of cases) c.build(s, c.id, at);
  return s as never;
};
type Row = { key: string; kind: string; fn: string | null; at: string; atMs: number; happened?: string; companyId: string; standing?: boolean };
const since = NOW - 7 * DAY;
const news = (s: never) => Sg.detectCheck.asOf(seed, s, since, NOW) as Row[];
const exact = (s: never) => Sg.detectCheck.own(seed, s, since, NOW) as Row[];
const states = (s: never) => Sg.standingSignals(seed, s, NOW) as Row[];
const of = (rows: Row[], c: (typeof cases)[number]) => rows.filter((x) => x.companyId === c.id && x.kind === c.kind && (!c.fn || x.fn === c.fn)).map((x) => [x.key, x.fn, x.standing ? null : x.atMs, x.happened ?? null]);

const [now, later] = [world(iso(WRITTEN)), world(iso(NEXT))];
const [a, b, st, a2, b2, st2] = [news(now), exact(now), states(now), news(later), exact(later), states(later)];
for (const c of cases) {
  const [hour, moment] = c.state ? [of(st, c), of(st, c)] : [of(a, c), of(b, c)];
  check(`${c.name} (${c.kind}): shows the hour it was written`, hour.length > 0, { hour, moment });
  if (!c.state) check(`  dated as at that very moment`, JSON.stringify(hour) === JSON.stringify(moment), { hour, moment });
  const [h2, m2] = c.state ? [of(st2, c), []] : [of(a2, c), of(b2, c)];
  check(`  dated in the next hour, it waits for it`, h2.length === 0 && m2.length === 0, { h2, m2 });
}


// A leadership gap reads the day its leader left from a departure written this hour, and a finding dated by a posting's day keeps its rule.
{
  const id = cases[0].id;
  // The kinds read straight from their records, each kind: written this hour, then dated in the next one.
  const kinds = { departure: 0, arrival: 0, "sales-build": 0, "team-build": 0, headcount: 0 };
  const seen = (at: string) => {
    const s = world(ago(400)) as Any;
    const c = "c_old";
    s.leaderDepartures = [{ companyId: c, fn: "Sales", kind: "full-time", level: "VP", at, seenAt: ago(60) }];
    s.leaderArrivals = [arrival(c, "Finance", "VP", at)];
    s.salesBuild = { [c]: { n: 9, at, rises: [{ at, from: 2, to: 9 }] } };
    s.teamBuild = { [c]: { Marketing: { n: 9, at, rises: [{ at, from: 2, to: 9 }] } } };
    s.headcount = { [c]: [{ band: "11–50", at: ago(100) }, { band: "51–200", at }] };
    const rows = news(s as never).filter((x) => x.companyId === c);
    return Object.keys(kinds).map((k) => rows.some((x) => x.kind === k));
  };
  check("a departure, an arrival, sales and team hiring and a size band written this hour show at once", seen(iso(WRITTEN)).every(Boolean), seen(iso(WRITTEN)));
  check("  dated in the next hour, or a month ahead, none does", !seen(iso(NEXT)).some(Boolean) && !seen(ago(-30)).some(Boolean), [seen(iso(NEXT)), seen(ago(-30))]);
  const s = world(iso(WRITTEN)) as Any;
  s.leaders[id] = { ...team(), hashAt: ago(4) };
  s.leaderDepartures = [...(s.leaderDepartures ?? []), { companyId: id, fn: "Finance", kind: "full-time", level: "C-level", at: iso(WRITTEN), seenAt: ago(60) }];
  s.careerRoles = { ...(s.careerRoles ?? {}), [cases[1].id]: { at: ago(0), roles: [{ t: "VP Sales", u: "https://jobs.example/vp", s: iso(HOUR).slice(0, 10), f: "Sales", l: 1 }] } };
  const gap = (rows: Row[]) => rows.filter((x) => x.kind === "gap" && x.companyId === id && x.fn === "Finance").map((x) => x.happened ?? "ongoing");
  const today = iso(WRITTEN).slice(0, 10);
  check("a gap is dated by the day its leader left, written this hour (news and state)", gap(news(s as never)).join() === today && gap(states(s as never)).join() === today, [gap(news(s as never)), gap(states(s as never))]);
  const seat = states(s as never).filter((x) => x.companyId === cases[1].id && x.kind === "leader-seat");
  check("a role first seen today is no state before its day is over, as before", seat.length === 0 && news(s as never).some((x) => x.companyId === cases[1].id && x.kind === "leader-seat"), seat);
}
check("the hour's pass and the pass at that very moment hold the same news", JSON.stringify(a.filter((x) => x.atMs <= NOW).map((x) => [x.key, x.atMs]).sort()) === JSON.stringify(b.map((x) => [x.key, x.atMs]).sort()), { hour: a.length, moment: b.length });

console.log(`\nsignals-now: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
