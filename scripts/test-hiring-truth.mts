/**
 * One rule for "hiring now" (lib/openNow.ts, owner's outside test, Dec 27, 2026). In a made-up world every function has a
 * company with each kind of role: one that is hiring, and the ones that only look like it. Every surface has to name the
 * same companies, so the public page's number is a member's search's number:
 *
 *  - the public finder (counts, rows, the described preview), search_companies, Companies' and Hiring now's lists, the
 *    company record, list_open_roles, find_clients, prep_meeting, the weekly email, the scan's count and the server's own rule;
 *  - a role its board no longer lists is never shown or counted as open, and reads "Posting closed" on its company's page;
 *  - a large employer's level name ("Advisory Solution Consultant") is a full-time job, an advisor's seat is not;
 *  - what a posting gave reads tidy (a range from a number to itself, cents, page codes, money for hours);
 *  - a posting is checked each day the scan does not run;
 *  - the source itself: a new file that calls a posting on file "open" by a rule of its own fails here.
 *
 *   npx tsx scripts/test-hiring-truth.mts
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FUNCTIONS, functionOf } from "../lib/tableFields";
import { isGtmFunction as isGtmFn, isLeaderSeat, keepsNonGtm } from "../lib/seniority";
import { screenJob } from "../lib/scan/collect";
import { countedFn, hiringLine } from "../lib/countRules";
import { previewLine } from "../app/onboard/audit";
import { classifyListing, isRecruiterTitle } from "../lib/oppKind";
import { isFullTimeRole, isLevelTitle } from "../lib/matchRules";
import { openRoleNow, companyHiringNow, roleStateWords } from "../lib/openNow";
import { postedValue } from "../lib/rates";

let passed = 0;
let failed = 0;
const log = console.log;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n     got ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const eq = (name: string, got: unknown, want: unknown) => check(name, same(got, want), { got, want });

/* ---------- the words ---------- */
log("\nTitles");
for (const t of ["Advisory Presales Solution Consultant", "Advisor Partner Technical Architect", "Advisory Solution Consultant", "Advisory Software Engineer", "Senior Advisory Manager", "Advisory Account Executive"]) {
  check(`a level name is a full-time job: ${t}`, isLevelTitle(t) && isFullTimeRole({ type: "Advisory", title: t }), t);
  eq(`  and its kind says so`, classifyListing({ company: "Birchwell Software", title: t, type: "Advisory" }).kind, "fulltime");
}
for (const t of ["Advisor", "Advisor, GTM", "GTM Advisor", "Advisory Board Member", "Advisory CFO", "Fractional Sales Advisor", "Advisor to the CEO", "Strategic Advisory Consultant (part-time)"])
  eq(`an advisor's seat stays one: ${t}`, [isLevelTitle(t), classifyListing({ company: "Birchwell Software", title: t, type: "Advisory" }).kind], [false, "direct"]);
eq("a type that says Fractional is believed over a level word", isFullTimeRole({ type: "Fractional", title: "Advisory Solution Consultant" }), false);
for (const t of ["GTM Recruiter", "Talent Acquisition Partner", "Director & Organizer", "Organizer and Director"]) eq(`no leader's seat: ${t}`, classifyListing({ company: "Birchwell Software", title: t }).kind, "project");
eq("a head of recruiting is a leader", classifyListing({ company: "Birchwell Software", title: "Head of Recruiting", type: "Fractional" }).kind, "direct");

// Recruiting is the job only when the title says so itself: not a word after a comma, a bracket or "for", and never over sales, marketing, GTM or RevOps work.
for (const t of [
  "Fractional Sales Lead (Recruitment Agency)", "GTM Lead for Recruiting Startup", "RevOps Manager, Recruiting Tech", "Fractional Marketing Manager for Recruiting Firm", "Fractional Marketing Lead, Headhunting Firm", "Account Executive, Recruiting",
  "Recruitment Marketing Lead", "Sales Manager Recruitment", "Fractional Sales Lead and Recruiter", "Fractional Finance Lead (Recruiting)", "Fractional Sales Lead - Recruiting", "Fractional Marketing Lead \u2013 Recruitment", "Sales Manager and Recruiting Lead", "Fractional Finance Lead Recruitment Agency",
]) eq(`a leader's role at a recruiting company: ${t}`, [isRecruiterTitle(t), classifyListing({ company: "Birchwell Software", title: t, type: "Fractional" }).kind], [false, "direct"]);
eq("  and it is filed under its own function", ["Fractional Sales Lead (Recruitment Agency)", "GTM Lead for Recruiting Startup", "RevOps Manager, Recruiting Tech", "Fractional Marketing Lead, Headhunting Firm", "Account Executive, Recruiting", "Fractional CEO (Recruitment Agency)", "Sales Recruiter", "Director, Recruiting", "Head of Talent Acquisition, Growth", "Recruiter (Sales)"].map((t) => functionOf(t)),
  ["Sales", "Sales", "RevOps", "Marketing", "Sales", "Executive", "People", "People", "People", "People"]);
for (const t of ["Recruiter", "GTM Recruiter", "Senior Sales Recruiter", "Lead Partnerships Recruiter", "Sales & Marketing Recruiter", "Recruiter, Sales", "Recruiter for GTM roles", "(Contract) Technical Recruiter", "Sales Recruiter - Remote", "GTM Recruiter II", "Recruiter - Sales & Marketing", "Sales Recruiting Manager", "Senior GTM Recruiter III (Remote)", "Sales Recruiter Level 2", "Marketing Recruiter \u2013 Contract", "Contract - Sales Recruiter", "Revenue Recruitment Consultant", "Recruiting Coordinator", "Senior Sourcer", "Talent Partner", "Fractional Recruiting Lead"])
  eq(`recruiting is the job: ${t}`, [isRecruiterTitle(t), classifyListing({ company: "Birchwell Software", title: t }).kind], [true, "project"]);

log("\nThe same bar at intake");
const job = (title: string) => screenJob({ kind: "listing", source: "fractionaljobs", title, company: "Birchwell Software", url: "https://jobs.example/1", description: "Lead the team. 10 hours per week.", postedAt: new Date().toISOString(), fractionalBoard: true } as never);
for (const [t, want] of [
  ["Fractional Finance", true], ["Interim Operations", true], ["Fractional HR", true], ["Interim People Leader", true], ["Fractional Technology (Contract)", true], ["Fractional Legal", true],
  ["Fractional Finance Lead", true], ["Interim Operations Lead", true], ["Interim Finance Leader", true], ["Fractional Product Leader", true], ["Finance", true], ["Operations", true],
  ["Interim Shift Lead", false], ["Fractional Payroll", false], ["Part-time Finance", false], ["Team Lead", false], ["Shift Lead", false], ["Tech Lead", false], ["Fractional Bookkeeper", false], ["Fractional Finance Manager", false], ["Interim Operations Coordinator", false], ["Interim Nurse", false],
  ["Interim Caregiver", false], ["Interim Team Lead", false], ["Interim Help Desk", false], ["Fractional Consultant", false], ["Fractional Product Designer", false], ["Interim Teacher", false],
] as const) {
  const r = job(t);
  eq(`${want ? "a leader's seat" : "not one"}: ${t}`, [keepsNonGtm(t, null, "Fractional"), isLeaderSeat(t, "Fractional"), !!r.role], [want, want, want]);
}

log("\nHome's words");
for (const f of FUNCTIONS) {
  const fn = countedFn(f);
  const a = /^[AEIO]/.test(f) ? "an" : "a";
  const what = fn ? ` ${a} ${f} leader` : "";
  eq(
    `${f}: ${hiringLine({ companies: 6, fn, icp: true })}`,
    [hiringLine({ companies: 6, fn, icp: true }), hiringLine({ companies: 1, fn, icp: true }), hiringLine({ companies: 1, fn, icp: false }), previewLine({ match: 14, hiring: 0, view: null, fn, outside: 0 }, 3)],
    [
      `6 companies that fit your ideal client are hiring${what} now`,
      `1 company that fits your ideal client is hiring${what} now`,
      `1 company is hiring${what} now`,
      `14 companies fit. None is hiring${what} right now; Crystal Ball adds one the day it opens.`,
    ],
  );
}

log("\nWhat a posting gave");
for (const [f, raw, want] of [
  ["rate", "$75-$75/hr", "$75/hr"], ["rate", "$1,500.00-$3,500.00/mo", "$1,500\u2013$3,500/mo"], ["rate", "$75.50/hr", "$75.50/hr"], ["rate", "$150\u2013$200/hr", "$150\u2013$200/hr"],
  ["rate", "$75-$750/hr", "$75\u2013$750/hr"], ["rate", "$5k-$5k/mo", "$5k/mo"], ["rate", "20 hrs/wk", null], ["rate", "$150/hr", "$150/hr"], ["rate", "7500", "7500"],
  ["hours", "$75/hr", null], ["hours", "10\u201320", "10\u201320"], ["posting", "https://jobs.birchwell.example/a?b=1&amp;c=2", "https://jobs.birchwell.example/a?b=1&c=2"],
] as const) eq(`${f} "${raw}"`, postedValue(f, raw), want);

/* ---------- a made-up world ---------- */
const DAY = 86_400_000;
const NOW = Date.now();
const iso = (days: number) => new Date(NOW - days * DAY).toISOString();
type Kind = { k: string; /** A company hiring. */ co: boolean; /** An open role. */ role: boolean; /** Left out of the table altogether. */ off?: boolean; title: (f: string) => string; type?: string; track?: Record<string, unknown>; name?: string; also?: "seat"; status?: string };
const LEAD = (f: string) => `Fractional Head of ${f}`;
const KINDS: Kind[] = [
  { k: "direct", co: true, role: true, title: LEAD },
  { k: "hiredbefore", co: true, role: true, title: LEAD, also: "seat" },
  // A fractional or interim seat with no level named is a leader's, in every function, from a board or from our own records.
  { k: "short", co: true, role: true, title: (f) => `Fractional ${f}` },
  { k: "interim", co: true, role: true, title: (f) => `Interim ${f}`, type: "Interim" },
  { k: "records", co: true, role: true, title: (f) => `Fractional ${f}`, track: { source: "seed" } },
  { k: "lead", co: true, role: true, title: (f) => `Fractional ${f} Lead` },
  // The same from Merlin's own records, with "Lead" or "Leader" said.
  { k: "recordslead", co: true, role: true, title: (f) => `Fractional ${f} Lead`, track: { source: "seed" } },
  { k: "recordsleader", co: true, role: true, title: (f) => `Interim ${f} Leader`, type: "Interim", track: { source: "seed" } },
  // A leader's seat at a recruiting company is no recruiter's.
  { k: "atrecruiters", co: true, role: true, title: (f) => `Fractional ${f} Lead (Recruitment Agency)` },
  { k: "untitled", co: true, role: true, title: () => "" },
  { k: "oldlisted", co: true, role: true, title: LEAD, track: { postedAt: iso(300), firstSeen: iso(290), lastSeen: iso(1) } },
  { k: "via", co: false, role: true, title: LEAD, track: { kind: "via", poster: "staffing", kindWhy: "for a client" } },
  { k: "unseen", co: false, role: false, title: LEAD, track: { misses: 1, missAt: iso(1), lastSeen: iso(8) } },
  { k: "absent", co: false, role: false, title: LEAD, track: { absentAt: iso(1), lastSeen: iso(8) } },
  { k: "old", co: false, role: false, title: LEAD, track: { postedAt: iso(400), firstSeen: iso(390), lastSeen: iso(60) } },
  { k: "closed", co: false, role: false, title: LEAD, track: { closedAt: iso(2), closedBy: "scan" }, status: "Closed" },
  { k: "openapp", co: false, role: false, title: (f) => `Fractional ${f} Talent Pool` },
  { k: "network", co: false, role: false, title: LEAD, track: { kind: "network", poster: "network", kindWhy: "known talent network" } },
  { k: "firm", co: false, role: false, title: LEAD, track: { kind: "firm", poster: "firm", kindWhy: "a fractional firm" } },
  { k: "market", co: false, role: false, title: LEAD, track: { kind: "marketplace", poster: "marketplace", kindWhy: "a marketplace" } },
  { k: "fulltime", co: false, role: false, title: (f) => `Head of ${f} (Full-time)` },
  { k: "typed", co: false, role: false, title: (f) => `Head of ${f}`, type: "Full-time" },
  { k: "level", co: false, role: false, title: () => "Advisory Solution Consultant", type: "Advisory" },
  { k: "level2", co: false, role: false, title: () => "Advisor Partner Technical Architect", type: "Advisory" },
  { k: "recruiter", co: false, role: false, title: (f) => `${f} Recruiter` },
  { k: "organizer", co: false, role: false, title: () => "Director & Organizer" },
  { k: "project", co: false, role: false, title: (f) => `${f} Coordinator`, type: "Project" },
  { k: "teacher", co: false, role: false, off: true, title: (f) => `${f} Instructor` },
];
const NAMES = ["Alderbrook", "Birchwell", "Coppervale", "Dunmere", "Harborline", "Juniper", "Kestrel", "Larkfield", "Millbrook", "Norwood", "Pinecrest"];
const companies: { id: string; fields: Record<string, string> }[] = [];
const engagements: { id: string; companyId: string; fields: Record<string, string> }[] = [];
const roles: Record<string, unknown> = {};
const kindOf = new Map<string, { k: Kind; f: string }>();
FUNCTIONS.forEach((f, n) => {
  // Outside go-to-market a role counts from Director up; in it, at any level (lib/seniority.ts).
  const specialist: Kind = { k: "specialist", co: isGtmFn(f), role: isGtmFn(f), title: () => (f === "Sales" ? "Fractional Account Executive" : `Fractional ${f === "Executive" ? "Team" : f} Specialist`), type: "Fractional" };
  const advisor: Kind = { k: "advisor", co: isGtmFn(f), role: isGtmFn(f), title: () => "Advisor", type: "Advisory" };
  // "Part-time" alone does not make a leader's seat ("Part-time Executive" names a level already).
  const parttime: Kind = { k: "parttime", co: isGtmFn(f) || f === "Executive", role: isGtmFn(f) || f === "Executive", title: () => `Part-time ${f}` };
  // The function alone: the seat's type says it is a leader's ("Other" names none).
  const bare: Kind = { k: "bare", co: f !== "Other", role: f !== "Other", title: () => f };
  const bareProject: Kind = { k: "bareproject", co: false, role: false, title: () => f, type: "Project" };
  const firstline: Kind = { k: "firstline", co: isGtmFn(f), role: isGtmFn(f), title: () => (f === "Sales" ? "Interim Account Executive" : `Interim ${f === "Executive" ? "Office" : f} Analyst`), type: "Interim" };
  [...KINDS, specialist, advisor, parttime, firstline, bare, bareProject].forEach((k, m) => {
    const id = `c_${n}_${k.k}`;
    const name = `${NAMES[(n + m) % NAMES.length]} ${String.fromCharCode(65 + n)}${k.k}`;
    companies.push({ id, fields: { name, website: `${id.replace(/_/g, "-")}.example`, industry: "Software", employees: "51-200", hq: "Austin, Texas, United States" } });
    kindOf.set(name, { k, f });
    const e = `e_${n}_${k.k}`;
    engagements.push({ id: e, companyId: id, fields: { source: "Demand scan", status: k.status ?? "Open role", ...(k.title(f) ? { role: k.title(f) } : {}), function: f, type: k.type ?? "Fractional", posting: `https://jobs.example/${e}`, rate: "$150-$150/hr", hours: "10" } });
    roles[`scan:${e}`] = { engagementId: e, companyId: id, firstSeen: iso(3), lastSeen: iso(1), closedAt: null, url: `https://jobs.example/${e}`, source: "fractionaljobs", postedAt: iso(3), ...(k.track ?? {}) };
    if (k.also) engagements.push({ id: `${e}_s`, companyId: id, fields: { source: "Published engagement", role: LEAD(f), function: f, type: "Fractional", operator: "Vera Tran", start: "2023-02", end: "2024-01", status: "Ended" } });
  });
  // Hiring in another function, with a seat of this one on file: no company hiring in this one.
  const g = FUNCTIONS[(n + 1) % FUNCTIONS.length];
  const id = `c_${n}_cross`;
  const name = `Pinecrest ${String.fromCharCode(65 + n)}cross`;
  companies.push({ id, fields: { name, website: `c-${n}-cross.example`, industry: "Software" } });
  kindOf.set(name, { k: { k: "cross", co: true, role: true, title: LEAD }, f: g });
  engagements.push({ id: `e_${n}_x`, companyId: id, fields: { source: "Demand scan", status: "Open role", role: LEAD(g), function: g, type: "Fractional" } });
  roles[`scan:e_${n}_x`] = { engagementId: `e_${n}_x`, companyId: id, firstSeen: iso(3), lastSeen: iso(1), closedAt: null, url: "", source: "fractionaljobs", postedAt: iso(3) };
  engagements.push({ id: `e_${n}_xs`, companyId: id, fields: { source: "Published engagement", role: LEAD(f), function: f, type: "Fractional", operator: "Vera Tran", start: "2023-02", end: "2024-01", status: "Ended" } });
});

const dir = mkdtempSync(path.join(tmpdir(), "rn-hiring-truth-"));
const seedFile = path.join(dir, "seed.json");
writeFileSync(
  seedFile,
  JSON.stringify({
    builtAt: iso(5),
    members: [
      { id: "m1", name: "Marcus Bell", email: "marcus@example.com", title: "Fractional CFO", token: "tok-marcus" },
      { id: "m9", name: "Dana Whitfield", email: "dana@example.com", title: "Founder", token: "tok-dana" },
    ],
    companies, engagements, contacts: [],
  }),
);
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, verifications: {}, seen: {}, billing: { members: {} }, profiles: {}, scan: { lastRunAt: iso(1), lastOkAt: iso(1), sources: [], roles } }));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: seedFile, RN_ADMIN_EMAILS: "dana@example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST_ALL: "1" });
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ABOUT", "STRIPE_SECRET_KEY", "RN_SCAN"]) delete process.env[k];
console.log = () => {};
console.error = () => {};
console.warn = () => {};

const sorted = (xs: Iterable<string>) => [...new Set(xs)].sort();
try {
  const t = await import("../lib/table");
  const model = await import("../app/post/model");
  const tools = await import("../lib/mcp/tools");
  const jobs = await import("../lib/mcp/jobs");
  const hn = await import("../lib/hiringNow");
  const pv = await import("../lib/preview");

  const admin = await t.buildView("tok-dana");
  const infos = model.deriveAll(admin.companies, admin.me);
  const nameOf = new Map(admin.companies.map((c) => [c.id, c.name]));
  const T = t.tableInternals;
  const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]);
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const realName = new Map(companies.map((c) => [c.id, c.fields.name]));
  const member = (await t.memberForToken("tok-marcus"))!;
  const ctx = { member, origin: "https://merlin.example" };

  log("\nEach company's record");
  for (const [name, { k, f }] of kindOf) {
    const i = infos.find((x) => x.c.name === name);
    const e = i?.engs.find((x) => !!x.opened);
    if (!i || !e) {
      if (!k.off) check(`${name}: on file`, false);
      continue;
    }
    const ok = model.isDemandRole(e) === k.role && model.isHiringRole(e) === k.co && openRoleNow(e) === k.role && companyHiringNow(e) === k.co && same(i.hiringFns, k.co ? [f] : []) && i.c.friendly.open === (k.co ? 1 : 0);
    if (!ok) check(`${f}, ${k.k}: open ${k.role}, hiring ${k.co}`, false, { role: model.isDemandRole(e), co: model.isHiringRole(e), fns: i.hiringFns, open: i.c.friendly.open, kind: e.kind });
    else passed++;
    if (!k.role && !e.closed && (e.unseen || k.k === "old")) if (roleStateWords(e) !== "Posting closed") check(`${name} reads Posting closed`, false, roleStateWords(e));
  }
  check(`every kind of role reads as it should at ${kindOf.size} companies`, failed === 0);

  log("\nEvery surface, by function");
  const wantCo = (f: string) => sorted([...kindOf].filter(([, x]) => x.k.co && x.f === f).map(([n]) => n));
  const wantRole = (f: string) => sorted([...kindOf].filter(([, x]) => x.k.role && x.f === f).map(([n]) => n));
  const page = async (args: Record<string, unknown>) => {
    const out: string[] = [];
    let total = 0;
    for (let offset = 0, more = true; more; ) {
      const r = (await tools.searchCompanies(ctx, { ...args, limit: 25, offset } as never)) as { total?: number; next_offset?: number; companies: { company_id?: string; id?: string; hiring_now?: string[] }[] };
      total = r.total ?? 0;
      out.push(...r.companies.map((c) => nameOf.get(String(c.id ?? c.company_id)) ?? "?"));
      more = r.next_offset !== undefined;
      offset = r.next_offset ?? 0;
    }
    return { total, names: sorted(out) };
  };
  const facets = model.applyFilters(model.rowsFor("companies", infos), model.EMPTY_FILTERS, "hiring", "", admin.me!).facets;
  for (const f of FUNCTIONS) {
    const co = wantCo(f);
    const role = wantRole(f);
    const bad: Record<string, unknown> = {};
    const say = (what: string, got: unknown, want: unknown) => void (same(got, want) || (bad[what] = { got, want }));
    // The server's own rule, and the pages' filters.
    const nodes = [...g.engagements.values()].filter((e) => T.fnOf(e, s) === f);
    say("the server's company rule", sorted(nodes.filter((e) => T.hiringRole(g, e, s, tracks)).map((e) => realName.get(e.companyId)!)), co);
    say("the server's role rule", sorted(nodes.filter((e) => T.demandRole(g, e, s, tracks)).map((e) => realName.get(e.companyId)!)), role);
    const F = { ...model.EMPTY_FILTERS, fn: [f] };
    const cos = model.rowsFor("companies", infos);
    say("Companies, Hiring now", sorted(model.applyFilters(cos, F, "hiring", "", admin.me!, true).rows.map((r) => r.i.c.name)), co);
    say("Companies, its signal", sorted(model.applyFilters(cos, { ...F, hiringNow: true }, "all", "", admin.me!, true).rows.map((r) => r.i.c.name)), co);
    say("Companies, Open now", sorted(model.applyFilters(cos, { ...F, roleState: ["Open now"] }, "all", "", admin.me!, true).rows.map((r) => r.i.c.name)), co);
    say("  its filter menu's count", facets.lists.fn[f], co.length);
    say("Seats, Open roles", sorted(model.applyFilters(model.rowsFor("engagements", infos), F, "hiring", "", admin.me!, true).rows.map((r) => r.i.c.name)), role);
    // Hiring now's page, a member's search and the open roles through the connector.
    const hp = await hn.hiringRowsForTest("tok-dana", { q: "", fns: [f], sort: "newest", chips: [] } as never);
    say("Hiring now's page", sorted((hp ?? []).map((r) => r.i.c.name)), role);
    const found = await page({ function: f, hiring_now: true });
    say("search_companies", found, { total: co.length, names: co });
    const lr = (await tools.listOpenRoles(ctx, { function: f, limit: 40 })) as { total: number; roles: { company_id: string; note?: string }[]; network_listings?: { roles: { note?: string }[] } };
    say("list_open_roles", [lr.total, sorted(lr.roles.map((r) => nameOf.get(r.company_id) ?? "?"))], [role.length, role]);
    say("  none it says may have closed", [...lr.roles, ...(lr.network_listings?.roles ?? [])].filter((r) => r.note).length, 0);
    // The public page.
    if ((pv.PREVIEW_FUNCTIONS as readonly string[]).includes(f)) {
      const p = await pv.preview({ fn: f });
      const d = await pv.describedPreview(f);
      say("the public page's count is a member's search's", [p.counts.hiring, d.counts.hiring], [found.total, found.total]);
      const shown = p.rows.filter((r) => r.kind === "open").length;
      check(`${f}: the public page's open rows are open roles`, shown <= co.length, shown);
    }
    check(`${f}: ${co.length} companies hiring, ${role.length} open roles on every surface`, !Object.keys(bad).length, bad);
  }

  log("\nThe rest");
  const fc = (await jobs.findClients(ctx, { function: "Finance" } as never)) as { clients?: { company_id: string; why?: string }[] };
  const now = (fc.clients ?? []).filter((c) => c.why === "Hiring now in your function").map((c) => nameOf.get(c.company_id) ?? "?");
  check("find_clients' Hiring now in your function lists companies hiring only", now.length > 0 && now.every((n) => wantCo("Finance").includes(n)), now);
  const all = sorted([...kindOf].filter(([, x]) => x.k.role).map(([n]) => n)).length;
  eq("the scan's own count of open roles", admin.scan?.openNow, all);
  const un = admin.companies.find((c) => kindOf.get(c.name)?.k.k === "unseen" && kindOf.get(c.name)?.f === "Finance")!;
  const dana = (await t.memberForToken("tok-dana"))!;
  const pm = (await jobs.prepMeeting({ member: dana, origin: "https://merlin.example" }, { company: un.id } as never)) as { open_roles: unknown[]; seat_history: { status?: string; open_role?: boolean }[] };
  eq("prep_meeting gives no open role where the posting is gone", pm.open_roles.length, 0);
  eq("  and keeps it as history, Posting closed", pm.seat_history.map((x) => [x.status, !!x.open_role]), [["Posting closed", false]]);
  const mails = await t.digestList(new Date(NOW).toISOString(), "https://merlin.example");
  const words = JSON.stringify(mails);
  check("the weekly email names no role that is not open", mails.length > 0 && !/Advisory Solution Consultant|Technical Architect|Recruiter|Organizer|Talent Pool/.test(words), words.slice(0, 400));
  eq("a posted rate from a number to itself reads as one", T.live(g.engagements.get("e_0_direct"), s, "rate"), "$150/hr");

  log("\nThe daily check");
  const due = (scan: object) => t.postingsDue({ scan: { lastRunAt: iso(2), roles: {}, ...scan } } as never, NOW);
  eq("due on a day with no scan", due({}), true);
  eq("  not on the day of a scan", due({ lastRunAt: iso(0) }), false);
  eq("  once a day", due({ roles: { a: { checkedAt: iso(0) } } }), false);
  eq("  again the next day", due({ roles: { a: { checkedAt: iso(1) } } }), true);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

/* ---------- the source ---------- */
log("\nOne rule in the source");
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/**
 * Files that ask whether a posting is on file (isOpenRole, openRole, openRoleSeat, openOnFile), and why it is not a claim
 * that somebody is hiring: what a purchase opens (buy), a seat somebody held told from a posting (seat), a posting said to
 * be closed or its own page (page), or the rule itself (rule). A file not listed fails: use openRoleNow or companyHiringNow
 * (lib/openNow.ts), through isDemandRole, isHiringRole, demandRole or hiringRole.
 */
const ON_FILE: Record<string, string> = JSON.parse(readFileSync(path.join(root, "scripts/hiring-truth-files.json"), "utf8"));
const files: string[] = [];
const walk = (d: string) => {
  for (const x of readdirSync(path.join(root, d), { withFileTypes: true })) {
    const p = `${d}/${x.name}`;
    if (x.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(x.name)) files.push(p);
  }
};
walk("app");
walk("lib");
const own: string[] = [];
const asks = new Set<string>();
for (const p of files) {
  const src = readFileSync(path.join(root, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/^import[\s\S]*?from "[^"]*";/gm, "");
  if (/\b(?:isOpenRole|openRoleSeat|openOnFile|isOpenSeat)\b/.test(src)) asks.add(p);
  // A rule of its own: open by the scan's dates or the status word, spelled out again.
  if (p !== "lib/openNow.ts" && /\.opened\s*\?\s*!\s*\w+(?:\.\w+)*\.closed\b/.test(src)) own.push(p);
}
eq("nobody spells out its own open rule", own, []);
eq("only the listed files ask whether a posting is on file", [...asks].filter((p) => !(p in ON_FILE)), []);
eq("  and every file on the list still does", Object.keys(ON_FILE).filter((p) => !asks.has(p)), []);

log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
