/**
 * Opportunity kinds (lib/oppKind.ts, owner review 2026-12-18): a talent network's evergreen "join our advisor network"
 * posting is no company hiring a fractional. Fixture postings only, no network:
 *
 *  - the rules: an Arootah-like evergreen network posting reads evergreen from a talent network and never counts; a
 *    direct client's posting counts; a staffing firm's "with one of our clients" posting is a confirmed engagement,
 *    labeled "Through {intermediary}", and counts; a full-time posting is a buying signal; a contract below the
 *    leadership seats is a project; a direct client's "join our talent community" footer stays direct; the same
 *    posting listed for many functions is a network's; the hand list, the firm rules and the About;
 *  - the scan: screenJob stores the kind and why on the role, dedupe keeps it, markReposts marks a repost; a recruiter,
 *    staffing firm or marketplace is kept with its kind, and a recruiter posting for an unnamed client is via under it;
 *  - a scratch table (applyScan in process, a made-up seed): the kind and why kept on the track, nothing dropped, the
 *    view's kind and its "Through" name (never at a locked company), friendly.open, the scan's open count, Hiring now
 *    (isDemandRole), the connector's list_open_roles (roles, network_listings with its title, added fields only),
 *    find_clients, and the audit's counts (oppKindReport). A via listing is demand in the role lists but never makes
 *    its poster a company hiring (friendly.open, find_clients, hiringRole, the audit's companies);
 *  - the copy: no em dash, and every label names its subject.
 *
 *   npx tsx scripts/test-opp-kinds.mts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  classifyListing,
  countsAsDemand,
  groupOf,
  kindLabel,
  kindNow,
  networkGroupTitle,
  OPP_KINDS,
  posterOf,
  repostCounts,
  type OppKind,
} from "../lib/oppKind";
import { markReposts, rolesFromRaw, screenJob, type ScanRawJob } from "../lib/scan/collect";
import type { ScanRole } from "../lib/scanTypes";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

/* ---------- fixture postings ---------- */

const AROOTAH_TEXT =
  "Arootah is building its advisor network of fractional CFOs. Join our network of senior finance leaders who advise our clients. " +
  "Please note: joining our advisor network does not guarantee placement. We will reach out when a suitable opportunity arises.";
const DIRECT_TEXT =
  "Northwind Logistics is hiring a fractional CFO for 15 hours a week to own our forecast, board reporting and our Series B raise. " +
  "Not the right fit? Join our talent community for future openings.";
const STAFFING_TEXT =
  "Robert Half is placing an interim CFO with one of our clients, a Series B fintech in Austin. Three-month engagement, 30 hours a week.";
const FULLTIME_TEXT = "Northwind Logistics is hiring a full-time CFO to join the leadership team. Full-time, W-2, with equity.";

/* ---------- the rules ---------- */
console.log("\nThe rules");

const aroo = classifyListing({ company: "Arootah", domain: "arootah.com", title: "Fractional CFO", text: AROOTAH_TEXT, type: "Fractional" });
eq("an Arootah-like evergreen network posting is evergreen", aroo.kind, "evergreen");
eq("  posted by a talent network", aroo.poster, "network");
eq("  why: joining does not guarantee placement", aroo.why, "posting says joining does not guarantee placement");
eq("  never active demand", countsAsDemand(aroo.kind), false);
eq("  in the network group", groupOf(aroo.kind), "network");

const lookalike = classifyListing({ company: "Summit Advisory Circle", title: "Fractional CFO", text: AROOTAH_TEXT.replace(/Arootah/g, "Summit") });
eq("the same words from a poster on no list read the same (rules, not the list)", [lookalike.kind, lookalike.poster], ["evergreen", "network"]);

const arootahBare = classifyListing({ company: "Arootah", title: "Fractional CMO", text: "Lead marketing strategy for growth-stage clients." });
eq("Arootah with no cue in the words is still a talent network (the hand list)", [arootahBare.kind, arootahBare.poster, arootahBare.why], ["network", "network", "known talent network"]);
eq("  by its website alone too", classifyListing({ company: "Aroo", domain: "https://www.arootah.com/careers", title: "Fractional COO" }).kind, "network");

const direct = classifyListing({ company: "Northwind Logistics", domain: "northwind.example", title: "Fractional CFO", text: DIRECT_TEXT, type: "Fractional" });
eq("a direct client's posting is direct", [direct.kind, direct.poster], ["direct", "client"]);
eq("  and counts as active demand", countsAsDemand(direct.kind), true);
eq("  its \"join our talent community\" footer does not make it evergreen", direct.why, "");

const via = classifyListing({ company: "Robert Half", title: "Interim CFO", text: STAFFING_TEXT, type: "Interim" });
eq("a staffing firm's posting for one of its clients is a confirmed engagement through an intermediary", via.kind, "via");
eq("  posted by a staffing firm", via.poster, "staffing");
eq("  counts as active demand", countsAsDemand(via.kind), true);
eq("  labeled with the intermediary", kindLabel(via.kind, "Robert Half"), "Through Robert Half");
eq("  and without its name where the company is locked", kindLabel(via.kind, null), "Through a staffing firm");
const behalf = classifyListing({ company: "Brightpath Partners", title: "Fractional VP Sales", text: "We are recruiting on behalf of our client, a seed-stage SaaS company, for a fractional VP Sales." });
eq("\"on behalf of our client\" gives the intermediary label from any poster", [behalf.kind, behalf.poster, kindLabel(behalf.kind, "Brightpath Partners")], ["via", "staffing", "Through Brightpath Partners"]);

const rh = classifyListing({ company: "Robert Half", title: "Fractional Controller", text: "Robert Half connects finance leaders with project work." });
eq("a known staffing firm with no client named is a staffing agency, an intermediary", [rh.kind, rh.poster], ["staffing", "staffing"]);
eq("  and does not count", countsAsDemand(rh.kind), false);
const placing = classifyListing({ company: "Bright Bench Co", title: "Fractional CMO", text: "We match fractional CMOs with our clients across SaaS." });
eq("a poster that places talent with its clients is an intermediary", placing.kind, "staffing");
const brightline = classifyListing({ company: "Brightline", title: "Fractional VP of Sales", text: "Fractional VP of Sales. You will help our clients grow pipeline." });
eq("an agency that talks about its clients in general stays direct", brightline.kind, "direct");

const ft = classifyListing({ company: "Northwind Logistics", title: "CFO (Full-time)", text: FULLTIME_TEXT });
eq("a full-time posting is a full-time opening", ft.kind, "fulltime");
eq("  a buying signal, never active demand", [groupOf(ft.kind), countsAsDemand(ft.kind)], ["buying", false]);
eq("  by its type too", classifyListing({ company: "Northwind Logistics", title: "VP Finance", type: "Full-time" }).kind, "fulltime");
eq("  or the board's employment type", classifyListing({ company: "Northwind Logistics", title: "VP Finance", employment: "Full-time" }).kind, "fulltime");

const ic = classifyListing({ company: "Northwind Logistics", title: "Freelance SEO Writer", employment: "Contract" });
eq("an individual contributor contract is a separate project", [ic.kind, groupOf(ic.kind), countsAsDemand(ic.kind)], ["project", "project", false]);
eq("  a fractional leader on contract stays direct", classifyListing({ company: "Northwind Logistics", title: "Fractional Head of Growth", employment: "Contract" }).kind, "direct");

eq("a fractional firm (lib/firms.ts) is a channel partner", [classifyListing({ company: "Chief Outsiders", title: "Fractional CMO" }).kind, groupOf("firm")], ["firm", "network"]);
eq("a marketplace is a distribution channel", [classifyListing({ company: "Upwork", title: "Fractional CMO" }).kind, groupOf("marketplace")], ["marketplace", "network"]);
eq("a talent network by its About", posterOf({ company: "Peakline", about: "Peakline runs an advisor network of former operators who step in as fractional leaders." }).poster, "network");
eq("a staffing firm by its About", posterOf({ company: "Lindenbrook", about: "Lindenbrook is a staffing agency for finance and accounting professionals." }).poster, "staffing");
eq("a client's About that mentions its own customers stays a client", posterOf({ company: "Ledgerly", about: "Ledgerly builds accounting software for our clients in retail." }).poster, "client");

eq("weak cues alone: one \"future opportunities\" line at a client stays direct", classifyListing({ company: "Acme Robotics", title: "Fractional CRO", text: "We keep resumes for future opportunities." }).kind, "direct");
eq("  nor two of them together (the usual footer)", classifyListing({ company: "Acme Robotics", title: "Fractional CRO", text: "Join our talent community for future openings." }).kind, "direct");
eq("  at a staffing firm one decides", classifyListing({ company: "Robert Half", title: "Fractional CRO", text: "Join our talent pool." }).kind, "evergreen");
eq("  one in the title says evergreen", classifyListing({ company: "Acme Robotics", title: "Fractional CRO, Talent Pool", text: "" }).kind, "evergreen");

eq("the same posting listed for 3 functions is a talent network's", classifyListing({ company: "Summit", title: "Fractional CFO", functionsListed: 3 }).kind, "network");
eq("  for 2 functions it is not", classifyListing({ company: "Summit", title: "Fractional CFO", functionsListed: 2 }).kind, "direct");

eq("a stored kind other than direct stands", kindNow({ kind: "evergreen", poster: "network", why: "x" }, { company: "Northwind Logistics", title: "Fractional CFO" }).kind, "evergreen");
eq("a stored direct gives way to a hand-listed poster (a list added to later changes old listings)", kindNow({ kind: "direct" }, { company: "Arootah", title: "Fractional CFO" }).kind, "network");
eq("no stored kind reads the poster again", kindNow(null, { company: "Northwind Logistics", title: "Fractional CFO" }).kind, "direct");
eq("a listing with no kind counts (direct)", countsAsDemand(undefined), true);

eq("the network group's title for Finance", networkGroupTitle("Finance"), "Talent networks hiring fractional CFOs");
eq("  for Marketing", networkGroupTitle("Marketing"), "Talent networks hiring fractional CMOs");
eq("  with no function", networkGroupTitle(null), "Talent networks hiring fractionals");

/* ---------- the scan ---------- */
console.log("\nThe scan");

const NOW = Date.parse("2026-12-15T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const raw = (over: Partial<ScanRawJob>): ScanRawJob => ({
  title: "Fractional CFO",
  company: "Northwind Logistics",
  url: "https://fractionaljobs.io/jobs/northwind-fractional-cfo",
  source: "fractionaljobs",
  postedAt: daysAgo(2),
  description: DIRECT_TEXT,
  fractionalBoard: true,
  ...over,
});
const sAroo = screenJob(raw({ company: "Arootah", title: "Fractional CFO", url: "https://fractionaljobs.io/jobs/arootah-cfo", description: AROOTAH_TEXT, companyUrl: "https://arootah.com" }), NOW);
check("the scan keeps the Arootah-like posting (never dropped)", !!sAroo.role, sAroo);
eq("  with its kind, poster and why on the role", [sAroo.role?.kind, sAroo.role?.poster, sAroo.role?.kindWhy], ["evergreen", "network", "posting says joining does not guarantee placement"]);
const sDirect = screenJob(raw({}), NOW);
eq("a direct client's role carries no kind (direct)", [!!sDirect.role, sDirect.role?.kind], [true, undefined]);
const LINDEN_TEXT = STAFFING_TEXT.replace("Robert Half", "Lindenbrook Partners");
const sVia = screenJob(raw({ company: "Lindenbrook Partners", title: "Interim CFO", url: "https://fractionaljobs.io/jobs/lb-interim-cfo", description: LINDEN_TEXT }), NOW);
eq("a staffing firm's posting for one of its clients is kept as via", [!!sVia.role, sVia.role?.kind, sVia.role?.poster], [true, "via", "staffing"]);
// Until December 2026 the screen dropped a known staffing firm's name (skip "company"). It now keeps the posting, labeled.
const sRh = screenJob(raw({ company: "Robert Half", title: "Interim CFO", url: "https://fractionaljobs.io/jobs/rh", description: STAFFING_TEXT }), NOW);
eq("a known staffing firm's posting for one of its clients is kept as via (lib/scan/clean.ts)", [sRh.skip ?? null, sRh.role?.kind, sRh.role?.poster], [null, "via", "staffing"]);
const sRhOwn = screenJob(raw({ company: "Robert Half", title: "Fractional Controller", url: "https://fractionaljobs.io/jobs/rh-own", description: "Fractional controller, 20 hours a week, remote." }), NOW);
eq("  with no client named it is kept as a staffing agency's listing", [sRhOwn.role?.kind, sRhOwn.role?.poster], ["staffing", "staffing"]);
// The unnamed client: a recruiter by name ("Talent Partners") posting for a client it does not name.
const UNNAMED_TEXT = "Our client, a Series B SaaS company in Denver, needs a fractional CFO for 20 hours a week to build its first board reporting.";
const sUn = screenJob(raw({ company: "Hartwell Talent Partners", title: "Fractional CFO", url: "https://fractionaljobs.io/jobs/hartwell-cfo", description: UNNAMED_TEXT }), NOW);
eq("a recruiter's posting for an unnamed client is kept under the recruiter, as via", [sUn.role?.company, sUn.role?.kind, sUn.role?.poster], ["Hartwell Talent Partners", "via", "staffing"]);
eq("  labeled with the recruiter", kindLabel("via", "Hartwell Talent Partners"), "Through Hartwell Talent Partners");
const sUnOwn = screenJob(raw({ company: "Hartwell Talent Partners", title: "Fractional CFO", url: "https://fractionaljobs.io/jobs/hartwell-own", description: "Fractional CFO, 20 hours a week." }), NOW);
eq("  the same recruiter with no client cue is a staffing agency's listing", [sUnOwn.role?.kind, sUnOwn.role?.poster], ["staffing", "staffing"]);
const sUp = screenJob(raw({ company: "Upwork", title: "Fractional VP of Sales", url: "https://fractionaljobs.io/jobs/upwork-vps", description: "Fractional VP of Sales, 15 hours a week." }), NOW);
eq("a marketplace's listing is kept as a marketplace's", [sUp.role?.kind, sUp.role?.poster], ["marketplace", "marketplace"]);
for (const name of ["Confidential", "Remotive"]) eq(`  a nameless poster or a job board is still dropped: ${name}`, screenJob(raw({ company: name }), NOW).skip, "company");
const sFt = screenJob(raw({ title: "CFO", description: FULLTIME_TEXT, fractionalBoard: false }), NOW);
eq("a full-time posting never becomes an open fractional role (the screen's own rule)", sFt.skip, "full-time");

const reposts = rolesFromRaw(
  ["CFO", "CMO", "CTO"].map((seat) =>
    raw({ company: "Summit Collective Partners", title: `Fractional ${seat}`, url: `https://fractionaljobs.io/jobs/summit-${seat}`, description: "Fractional leaders for growing companies, 10 hours a week." }),
  ),
  NOW,
);
eq("the same posting for 3 functions from one poster: each kept, each a talent network's", reposts.map((r) => r.kind), ["network", "network", "network"]);
check("  with why", reposts.every((r) => r.kindWhy === "the same posting is listed for 3 functions"), reposts.map((r) => r.kindWhy));
const twoFns = markReposts(
  ["CFO", "CMO"].map((seat, n) => ({ key: `k${n}`, company: "Twofold", domain: null, title: `Fractional ${seat}`, function: n ? "Marketing" : "Finance", type: "Fractional", url: `https://x.example/${n}`, source: "b", postedAt: null, rate: null, hoursPerWeek: null }) as ScanRole),
);
eq("  two functions are not a repost", twoFns.map((r) => r.kind ?? "direct"), ["direct", "direct"]);
const shapes = repostCounts([
  { company: "A", title: "Fractional CFO", function: "Finance" },
  { company: "A", title: "Fractional Chief Marketing Officer", function: "Marketing" },
  { company: "A", title: "Head of Sales (Fractional)", function: "Sales" },
]);
eq("  a different title shape is a different posting", [...shapes.values()], [2, 2, 1]);

/* ---------- a scratch table ---------- */
console.log("\nA scratch table");

const dir = mkdtempSync(path.join(tmpdir(), "rn-oppkinds-"));
const REAL_NOW = Date.now();
const seedFile = path.join(dir, "seed.json");
writeFileSync(
  seedFile,
  JSON.stringify({
    builtAt: new Date(REAL_NOW - 40 * 86_400_000).toISOString(),
    members: [
      { id: "m1", name: "Fran Finance", email: "fran@example.com", title: "Fractional CFO", token: "tok-fran" },
      { id: "m9", name: "Ada Admin", email: "ada@example.com", title: "Founder", token: "tok-ada" },
    ],
    companies: [{ id: "c_old", fields: { name: "Oldco Freight" } }],
    engagements: [{ id: "e_old", companyId: "c_old", fields: { source: "Published engagement", operator: "Fran Finance", function: "Finance" } }],
    contacts: [],
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: seedFile, RN_ADMIN_EMAILS: "ada@example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_STARTER_CREDITS: "25" });
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_DIGEST_ALL", "RN_ABOUT", "STRIPE_SECRET_KEY"]) delete process.env[k];
const log = console.log;
console.error = () => {};
console.warn = () => {};
console.log = (...a: unknown[]) => (/^(PASS|FAIL|\n?[A-Z][a-z]+ [a-z])/.test(String(a[0])) || String(a[0]).startsWith("\n") ? log(...a) : undefined);

try {
  const t = await import("../lib/table");
  const model = await import("../app/post/model");
  const tools = await import("../lib/mcp/tools");
  const jobs = await import("../lib/mcp/jobs");

  const nowIso = new Date(REAL_NOW).toISOString();
  const postedIso = new Date(REAL_NOW - 2 * 86_400_000).toISOString();
  const fresh = (over: Partial<ScanRawJob>) => raw({ postedAt: postedIso, ...over });
  const roles = rolesFromRaw(
    [
      fresh({ company: "Arootah", title: "Fractional CFO", url: "https://fractionaljobs.io/jobs/arootah-cfo", description: AROOTAH_TEXT, companyUrl: "https://arootah.com" }),
      fresh({ company: "Arootah", title: "Fractional CMO", url: "https://fractionaljobs.io/jobs/arootah-cmo", description: AROOTAH_TEXT.replace(/CFOs|finance/g, "CMOs"), companyUrl: "https://arootah.com" }),
      fresh({ company: "Northwind Logistics", title: "Fractional CFO", url: "https://fractionaljobs.io/jobs/northwind-cfo", description: DIRECT_TEXT, companyUrl: "https://northwind.example" }),
      fresh({ company: "Lindenbrook Partners", title: "Interim CFO", url: "https://fractionaljobs.io/jobs/lb-interim-cfo", description: LINDEN_TEXT }),
      fresh({ company: "Hartwell Talent Partners", title: "Fractional CFO", url: "https://fractionaljobs.io/jobs/hartwell-cfo", description: UNNAMED_TEXT }),
      fresh({ company: "Chief Outsiders", title: "Fractional CMO", url: "https://fractionaljobs.io/jobs/co-cmo", description: "Fractional CMO, 20 hours a week.", companyUrl: "https://chiefoutsiders.com" }),
      fresh({ company: "Upwork", title: "Fractional VP of Sales", url: "https://fractionaljobs.io/jobs/upwork-vps", description: "Fractional VP of Sales, 15 hours a week.", companyUrl: "https://upwork.com" }),
    ],
    REAL_NOW,
  );
  eq("the seven postings pass the screen", roles.length, 7);
  // A full-time opening a board filed as fractional, stored as the scan hands it over: a buying signal, never a role hiring now.
  roles.push({ key: "northwind::cfo-ft", company: "Northwind Logistics", domain: "northwind.example", title: "Chief Financial Officer", function: "Finance", type: null, url: "https://northwind.example/jobs/cfo", source: "fractionaljobs", postedAt: postedIso, rate: null, hoursPerWeek: null, kind: "fulltime", poster: "client", kindWhy: "a full-time opening" });
  const res = await t.applyScan({ roles, sources: [{ source: "fractionaljobs", fetched: 5, matched: 5 }] }, nowIso);
  eq("every listing is stored, none dropped", res.opened, 8);
  eq("  the firm and the marketplace are stored with a kind, counted as firms", res.firms, 2);

  const admin = await t.buildView("tok-ada");
  const co = (name: string) => admin.companies.find((c) => c.name === name)!;
  const engOf = (name: string, role: string) => co(name)?.engagements.find((e) => e.cells.role?.s === "value" && e.cells.role.v === role);
  const aCfo = engOf("Arootah", "Fractional CFO");
  const nCfo = engOf("Northwind Logistics", "Fractional CFO");
  const rhCfo = engOf("Lindenbrook Partners", "Interim CFO");
  const nFt = engOf("Northwind Logistics", "Chief Financial Officer");
  eq("the view carries the network listing's kind and why", [aCfo?.kind, aCfo?.kindWhy], ["evergreen", "posting says joining does not guarantee placement"]);
  eq("  none on the direct client's", [nCfo?.kind, nCfo?.through], [undefined, undefined]);
  eq("  the via listing names its intermediary to a viewer who sees the company", [rhCfo?.kind, rhCfo?.through], ["via", "Lindenbrook Partners"]);
  eq("  the full-time opening is a buying signal", nFt?.kind, "fulltime");
  eq("every listing is still an open role on file", [aCfo, nCfo, rhCfo, nFt].map((e) => !!e && model.isOpenRole(e)), [true, true, true, true]);
  eq("Hiring now (isDemandRole) counts the direct client and the via listing only", [aCfo, nCfo, rhCfo, nFt].map((e) => !!e && model.isDemandRole(e)), [false, true, true, false]);
  eq("  the network listing is in its own group", [aCfo, nCfo].map((e) => !!e && model.isNetworkListing(e)), [true, false]);
  eq("the talent network is not fractional friendly from its call (friendly.open)", co("Arootah").friendly.open, 0);
  eq("  the direct client is, from its open role and not its full-time opening", co("Northwind Logistics").friendly.open, 1);
  // Before December 2026 Lindenbrook's via listing counted (1). The client is unnamed, so it never counts for the poster.
  eq("  a listing through an intermediary never counts as the poster hiring", [co("Lindenbrook Partners").friendly.open, co("Hartwell Talent Partners").friendly.open], [0, 0]);
  eq("  nor does a firm's or a marketplace's", [co("Chief Outsiders")?.friendly.open, co("Upwork")?.friendly.open], [0, 0]);
  eq("the scan's open count is active demand only: the direct role and the two through an intermediary", admin.scan?.openNow, 3);
  const rows = model.rowsFor("engagements", model.deriveAll(admin.companies, admin.me));
  eq("Hiring now's tab lists the direct role and the two through an intermediary", rows.filter((r) => r.e && model.tabTest("hiring", r)).map((r) => r.i.c.name).sort(), ["Hartwell Talent Partners", "Lindenbrook Partners", "Northwind Logistics"]);

  // The track keeps the kind and why the scan read from the words.
  const T = t.tableInternals;
  const { loadSeed, loadState } = t;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const tracks = T.tracksOf(seed, s);
  const g = T.graph(seed, s);
  const kinds = [...tracks.values()].filter((x) => x.source !== "seed").map((x) => x.kind ?? "direct").sort();
  eq("the tracks keep each kind", kinds, ["direct", "evergreen", "evergreen", "firm", "fulltime", "marketplace", "via", "via"]);
  const opps = [...g.engagements.values()].filter((e) => T.isOpenRole(e, s, tracks)).map((e) => T.oppOf(g, e, s, tracks).kind).sort();
  eq("  the open roles read the same", opps, ["direct", "evergreen", "evergreen", "firm", "fulltime", "marketplace", "via", "via"]);
  const demand = [...g.engagements.values()].filter((e) => T.demandRole(g, e, s, tracks)).length;
  eq("demandRole agrees (alerts and the weekly email read it)", demand, 3);
  const hiring = [...g.engagements.values()].filter((e) => T.hiringRole(g, e, s, tracks)).length;
  eq("hiringRole, a company hiring (Crystal Ball reads it), is the direct client only", hiring, 1);

  // The connector, as the member (the companies are locked for them).
  const member = (await t.memberForToken("tok-fran"))!;
  const ctx = { member, origin: "https://merlin.example" };
  const out = (await tools.listOpenRoles(ctx, { function: "Finance", limit: 20 })) as {
    roles: { company_id: string; kind?: OppKind; kind_label?: string; counts_as_hiring?: boolean; role?: string; function?: string; listed_since?: string }[];
    network_listings?: { title: string; note: string; roles: { kind?: string; counts_as_hiring?: boolean; kind_reason?: string }[] };
    total?: number;
  };
  eq("list_open_roles lists three Finance roles: the direct one and the two through an intermediary", out.roles.length, 3);
  eq("  the via ones are labeled, their intermediary unnamed while locked", out.roles.map((r) => r.kind_label ?? "").sort(), ["", "Through a staffing firm", "Through a staffing firm"]);
  eq("  the fields it always had are still there", out.roles.every((r) => "company_id" in r && "listed_since" in r && "function" in r), true);
  eq("  total counts active demand only", out.total, 3);
  eq("  the talent network's listing is in network_listings", out.network_listings?.roles.length, 1);
  eq("  titled for the function", out.network_listings?.title, "Talent networks hiring fractional CFOs");
  eq("  with its kind, never counted", [out.network_listings?.roles[0]?.kind, out.network_listings?.roles[0]?.counts_as_hiring], ["evergreen", false]);
  const every = (await tools.listOpenRoles(ctx, { limit: 20 })) as { roles: unknown[]; network_listings?: { title: string; roles: unknown[] } };
  eq("every function: three active demand, four network listings (Arootah's two, the firm's, the marketplace's; the full-time opening in neither)", [every.roles.length, every.network_listings?.roles.length, every.network_listings?.title], [3, 4, "Talent networks hiring fractionals"]);
  const found = (await jobs.findClients(ctx, { function: "Finance" } as never)) as { clients?: { company_id: string; why?: string }[] };
  const hiringNow = (found.clients ?? []).filter((c) => c.why === "Hiring now in your function");
  // Before December 2026 Lindenbrook's via listing made it a company hiring here too (2). The poster is no client.
  check("find_clients' Hiring now in your function is the direct client only: no talent network, no intermediary", hiringNow.length === 1 && hiringNow[0]?.company_id === co("Northwind Logistics").id, found);

  // The audit (scripts/audit-opp-kinds.mts) reads the same.
  const rep = await t.oppKindReport(REAL_NOW);
  const d7 = rep.days["7"];
  const sorted = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  eq("the audit counts by kind", sorted(d7.byKind), { direct: 1, evergreen: 2, firm: 1, fulltime: 1, marketplace: 1, via: 2 });
  // Before December 2026: [5, 5, 2, 2], the via listing's poster counted as a company. Now it never adds one.
  eq("  open, active demand, its companies and the through-intermediary tally", [d7.listings, d7.open, d7.demand, d7.demandPosters, d7.throughIntermediary], [8, 8, 3, 1, 2]);
  eq("  the hand-listed posters by name", sorted(d7.handListed), { Arootah: 2, Upwork: 1 });
  eq("  by function", sorted(Object.fromEntries(Object.entries(d7.byFunction).map(([k, v]) => [k, v.demand]))), { Finance: 3, Marketing: 0, Sales: 0 });
  eq("  the busiest poster's open listings", d7.topPosterOpen, 2);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

/* ---------- the copy ---------- */
console.log("\nThe copy");
const words = [...OPP_KINDS.map((k) => kindLabel(k, "Acme Staffing")), kindLabel("via", null), networkGroupTitle("Finance"), networkGroupTitle(null), "Networks and firms, not companies hiring. Not counted above."];
check("no em dash in any label", words.every((w) => !/[\u2014\u2013]/.test(w)), words);
check("no label opens with a bare It or This", words.every((w) => !/^(It|This)\b/.test(w)), words);
check("every label is 2 to 6 words", words.slice(0, -1).every((w) => w.split(/\s+/).length >= 2 && w.split(/\s+/).length <= 6), words);

log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
