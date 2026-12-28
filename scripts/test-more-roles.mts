/**
 * More open roles, each one findable (Dec 28, 2026): a function for every role, "Associate Director" on a fractional board,
 * the free boards asked for every function, the likeliest career pages first, and a company a posting does not name never
 * becomes a row.
 *
 *   npx tsx scripts/test-more-roles.mts      exits 1 on any failure
 *
 * In process, on a made-up world in a temporary folder. Nothing leaves the machine.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-moreroles-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (days: number) => new Date(t0 - days * DAY).toISOString();
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n      got ${JSON.stringify(detail)?.slice(0, 900)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got ?? null) === JSON.stringify(want ?? null), got ?? null);

const live = (value: string, by = "scan", at = iso(20)) => ({ value, by, at, status: "live" });
const seed = {
  builtAt: iso(200),
  members: [{ id: "m1", name: "Vera Tran", email: "vera@example.com", title: "Fractional CFO", token: "tok-vera" }],
  companies: [
    { id: "c_many", fields: { name: "Alderbrook", website: "alderbrook.test" } },
    { id: "c_hires", fields: { name: "Wrenfield", website: "wrenfield.test" } },
    { id: "c_none", fields: { name: "Birchwell", website: "birchwell.test" } },
  ],
  engagements: ["CFO", "CMO", "COO"].map((t, i) => ({ id: `e_past${i}`, companyId: "c_many", fields: { role: `Fractional ${t}`, status: "Past" } })),
  contacts: [],
};
const role = (id: string, c: string) => ({ engagementId: id, companyId: c, firstSeen: iso(20), lastSeen: iso(0.2), closedAt: null, url: `https://board.test/${id}`, source: "board.test", postedAt: iso(21) });
const rows: [string, string, string | null, string][] = [
  ["e_med", "Chief Medical Officer", null, "scan"],
  ["e_data", "Director, Data Strategy", null, "scan"],
  ["e_mine", "Director of Education", null, "m1"],
  ["e_kept", "Medical Director", "People", "scan"],
];
const nameless = [["c_n1", "Healthcare Startup"], ["c_n2", "A Family Office"], ["c_n3", "Climate Tech Company"]] as const;
const state = {
  ledger: [], unlocks: {}, profiles: { m1: { function: "Finance", onboarded: true } }, seen: { m1: iso(1) },
  companies: [...nameless.map(([id, name]) => ({ id, name, by: "scan", at: iso(20) })), { id: "c_theirs", name: "Fintech Startup", by: "m1", at: iso(20) }],
  engagements: rows.map(([id, , , by]) => ({ id, companyId: "c_hires", by, at: iso(20), source: by === "scan" ? "Demand scan" : "member" })),
  scan: { roles: Object.fromEntries(rows.map(([id], i) => [`k${i}`, role(id, "c_hires")])), boards: {}, log: [] },
  values: {
    "c_n3.website": live("climate-tech-company.test"),
    ...Object.fromEntries(rows.flatMap(([id, title, fn, by]) => [[`${id}.role`, live(title, by)], [`${id}.status`, live("Open role", by)], [`${id}.type`, live("Fractional", by)], ...(fn ? [[`${id}.function`, live(fn, "m1")]] : [])])),
  },
};
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "moreroles-test", RN_LOGO_LOOKUP: "off", RN_LEADERS: "off", RN_SCAN_TEST: "1" });
for (const k of ["RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_SCAN", "RESEND_API_KEY", "RN_SITE_FACTS", "RN_NAMES_ASIDE", "FIRECRAWL_API_KEY", "RN_TIERS", "DATABASE_URL", "RN_WORKER"]) delete process.env[k];
let web: (u: string) => Response = () => new Response("{}", { status: 404 });
const asked: string[] = [];
globalThis.fetch = (async (u: string | URL | Request) => {
  const at = String(u instanceof Request ? u.url : u);
  asked.push(at);
  return web(at);
}) as typeof fetch;
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

const { roleFunction, screenJob } = await import("../lib/scan/collect");
const { FUNCTIONS, functionOf, roleByFunction } = await import("../lib/tableFields");
const S = await import("../lib/seniority");
const table = await import("../lib/table");
const T = table.tableInternals;

/* ---------- 1. a function for every role ---------- */

const none = { functions: [] };
for (const [title, label, want] of [
  ["Chief Medical Officer", "Other", "Other"], ["Medical Director", "Other", "Other"], ["Head of Design", "Design", "Other"], ["Director Education Strategy & Programs", "Other", "Other"],
  ["Director Data Strategy", "Analytics", "Technology"], ["Chief Data Officer", "", "Technology"], ["Head of Machine Learning", "", "Technology"], ["Head of Product Design", "Design", "Product"], ["Head of UX", "", "Product"],
  ["Director of Data Center Sales", "", "Sales"], ["Director of Data Entry", "", "Other"], ["Fractional CFO", "Other", "Finance"], ["Account Director", "Sales", "Sales"], ["Chief of Staff", "Other", "Executive"],
  ["Head of Supply Chain", "", "Operations"], ["VP Information Security", "", "Technology"], ["Head of Tax", "", "Finance"], ["Chief Compliance Officer", "", "Other"], ["VP of People", "", "People"],
] as const) {
  eq(`function: ${title}${label ? ` under "${label}"` : ""}`, roleFunction(title, none, label || undefined), want);
}
check("  each is one the filters list", ["Other", "Technology", "Product"].every((f) => FUNCTIONS.includes(f)));
eq("  a person's title that names none still has none", [functionOf("Chief Medical Officer"), functionOf("Chief Data Officer")], [null, null]);
eq("  a role with no title to show never reads \"Fractional Other role\"", [roleByFunction("Other"), roleByFunction("Finance"), roleByFunction(null)], ["Fractional role", "Fractional Finance role", "Fractional role"]);
await table.loadState();
const fnOn = async (id: string) => (await table.loadState()).values[`${id}.function`]?.value ?? null;
eq("on file: roles the scan added with no function take one at the next start", [await fnOn("e_med"), await fnOn("e_data")], ["Other", "Technology"]);
eq("  one a member added is left to them, and one a member filed stays", [await fnOn("e_mine"), await fnOn("e_kept")], [null, "People"]);

/* ---------- 2. "Associate Director" on a fractional board ---------- */

const job = (title: string, more = {}) => ({ title, company: "Kestrel Bio", url: "https://board.test/9", source: "board.test", postedAt: iso(1), description: "A growing company.", ...more });
const board = (title: string, more = {}) => screenJob(job(title, { fractionalBoard: true, ...more }));
eq("an Associate Director on a fractional board is a role", board("Associate Director, Clinical Operations").role?.function, "Operations");
eq("  its level reads Director there", [S.seniorityOf("Associate Director of Finance", "Fractional"), S.roleLevel("Associate Director of Finance", "Fractional"), S.isBelowLead("Associate Director of Finance", "Fractional")], ["Director", "lead", false]);
eq("  and nowhere else", [S.seniorityOf("Associate Director of Finance"), S.keepsNonGtm("Associate Director of Finance", "Finance", "Full-time"), S.keepsNonGtm("Associate Director of Finance", "Finance", "Contract"), S.keepsNonGtm("Associate Director of Finance", "Finance")], ["Manager", false, false, false]);
check("  a contract on a general board stays out", !screenJob(job("Associate Director, Clinical Operations", { employment: "contract" })).role);
for (const t of ["Assistant Director of Nursing", "Assistant to the Associate Director", "Finance Associate", "Associate Controller"]) check(`  still out: ${t}`, !board(t).role, board(t));

/* ---------- 3. the free boards, asked for every function ---------- */

const remotive = await import("../lib/crawler/sources/remotive");
const remoteok = await import("../lib/crawler/sources/remoteok");
const wwr = await import("../lib/crawler/sources/weworkremotely");
const rj = (title: string, job_type: string, n: number) => ({ title, company_name: "Copperline Freight", candidate_required_location: "USA", url: `https://remotive.test/${n}`, publication_date: iso(1), description: "Lead the team.", salary: "", job_type });
const all = [rj("Director of Finance", "contract", 1), rj("VP of People", "part_time", 2), rj("Head of Operations", "full_time", 3), rj("VP of Engineering", "", 4), rj("Accountant", "contract", 5)];
web = (u) => new Response(JSON.stringify({ jobs: /search=/.test(u) ? [all[0]] : all }));
let got = await remotive.fetchJobs();
eq("remotive: two requests a run, every job once", [asked.length, got.length], [2, 5]);
eq("  a leader's contract or part-time seat outside go-to-market is a role now, a full-time or unsaid one is not", got.map((j) => screenJob(j).role?.function ?? null), ["Finance", "People", null, null, null]);
web = (u) => (/search=/.test(u) ? new Response(JSON.stringify({ jobs: [all[0]] })) : new Response("", { status: 500 }));
eq("  the long answer fails: the short one still counts", (await remotive.fetchJobs()).length, 1);
web = () => new Response("", { status: 500 });
check("  both fail: the board was not read, which is no news about its roles", await remotive.fetchJobs().then(() => false, () => true));
web = () => new Response(JSON.stringify({ jobs: "none" }));
eq("  an answer in another shape is no jobs", await remotive.fetchJobs(), []);
web = () => new Response(JSON.stringify([{ legal: "notice" }, { position: "Fractional CFO", company: "Copperline Freight", url: "https://remoteok.test/1", date: iso(1), description: "Books and board.", tags: ["finance"] }]));
got = await remoteok.fetchJobs();
eq("remoteok: a finance leader's role is no longer left out before the scan reads it", got.map((j) => screenJob(j).role?.function), ["Finance"]);
web = () => new Response(`<rss><item><title>Copperline Freight: Director of Finance</title><link>https://wwr.test/1</link><type>Contract</type><pubDate>${new Date(t0 - DAY).toUTCString()}</pubDate><description>Lead the team.</description></item></rss>`);
got = await wwr.fetchJobs();
eq("weworkremotely: its job type is read", [got[0].employment, screenJob(got[0]).role?.function], ["Contract", "Finance"]);
web = () => new Response("{}", { status: 404 });

/* ---------- 4. career pages: the likeliest to hire first ---------- */

const looked: string[] = [];
const site = async (d: string) => (looked.push(d), { status: 0, text: "" });
const cs = await table.careerSources({ feed: async () => ({ status: 404, text: "" }), site: site as never, now: t0, max: 3 });
eq("career pages: a company hiring now, then one that hired fractionals before, then the rest", [...new Set(looked)], ["wrenfield.test", "alderbrook.test", "birchwell.test"]);
await cs.save();

/* ---------- 5. a company nobody names ---------- */

const { describedCompany, posterKindOf } = await import("../lib/scan/clean");
for (const n of ["A Family Office", "An AI Lab", "A Hospital Network", "A Law Office", "A D2C Skincare Line", "A PE-Backed HVAC Roll-Up", "Financial Services SaaS Startup", "Healthcare Startup", "Climate Tech Company", "Top 10 Law Firm", "Series B Fintech Start-up", "Healthcare Company (Series A)"]) {
  check(`not named: ${n}`, describedCompany(n) && posterKindOf(n) === null);
  check("  and no role is filed under it", board("Fractional CFO", { company: n }).skip === "company");
}
for (const n of ["The Harbor Company", "Alder Climate Tech", "A Place for Kestrels", "Birchwell Startup Studio", "First Alder Financial Services", "Kestrel Family Office", "Big 5 Birch Goods", "Wrenfield Law Firm", "Alder AI Lab", "Data Harbor", "Energy Services Group"]) eq(`named: ${n}`, [describedCompany(n), posterKindOf(n)], [false, "client"]);
eq("a company with its own website is named, whatever it is called", [posterKindOf("Climate Tech Company", { site: "climate-tech.test" }), board("Fractional CFO", { company: "Climate Tech Company", companyUrl: "https://climate-tech-company.com" }).role?.company], ["client", "Climate Tech Company"]);
{
  const at = performance.now();
  for (const n of ["a ".repeat(5000), "top 1 " + "firm ".repeat(5000), "saas ".repeat(5000) + "startup"]) describedCompany(n);
  check("  a hostile name takes no time", performance.now() - at < 200, performance.now() - at);
}
const { lookSteps, namesLine, settle } = await import("../lib/notCompanies");
const lookNow = async () => {
  const steps = lookSteps(await table.loadSeed(), structuredClone(await table.loadState()) as never, T.pubId);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
};
const look = await lookNow();
eq("on file already: listed for an admin, never one with a website or one a member added", look.rows.map((r) => [r.name, r.kind, r.stays]), [["Healthcare Startup", "standin", "unsure"], ["A Family Office", "standin", "unsure"]]);
check("  the start's line counts them", /look at 2, kept by an admin 0, of those to look at 2 say what a company is and name none/.test(namesLine(look, false)), namesLine(look, false));
const after = structuredClone(await table.loadState());
settle(after as never, look, iso(0));
eq("  and nothing is removed, with the switch on too", [after.companies.length, after.companies.filter((c) => c.aside).length], [4, 0]);
const { oddView, keepOdd, forgetLook } = await import("../lib/notCompaniesAdmin");
forgetLook();
const v = await oddView("unsure");
eq("  the admin's list shows them", [v.unsure, v.list?.rows.map((r) => r.name)], [2, ["A Family Office", "Healthcare Startup"]]);
check("  \"Keep it\" is not needed: the row stays anyway", !(await keepOdd(v.list!.rows[0].id, true)).ok);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
