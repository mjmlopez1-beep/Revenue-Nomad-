/**
 * The wider job search (RN_JOBS_WIDE=1, lib/scan/run.ts) and each board's off switch (RN_JOBS_OFF): what gets in, what is
 * never shown, what it may spend, and what a member is told. In process, on made-up companies and a made-up Firecrawl.
 */
import { companyIn, FOR_A_TIME, FOR_GOOD, UNCLEAR_GIVEN, UNCLEAR_LEFT_OUT } from "./jobs-wide-postings.mts";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

/** What each place shows of the two roles asked about (by title or by id), as a server started now reads the files. */
interface Look {
  shows: Record<string, boolean[]>;
  asks: string[];
  today: number;
  other: number;
}
if (process.argv[2] === "--look") {
  const { cos, roles } = JSON.parse(process.argv[3]) as { cos: string[]; roles: [string, { v?: string }][] };
  const t = await import("../lib/table");
  const { hiringPage } = await import("../lib/hiringNow");
  const { NO_ASK } = await import("../app/post/hiring/hireList");
  const C = await import("../lib/mcp/tools");
  const J = await import("../lib/mcp/jobs");
  const { radarView } = await import("../lib/radar");
  const at = Date.now();
  const ctx = { member: (await t.memberForToken("tok-vera"))!, origin: "https://merlin.example" } as never;
  const view = await t.buildView("tok-vera");
  const hiring = await hiringPage("tok-vera", NO_ASK);
  const out: Record<string, unknown> = {
    "the table and every company page": view,
    "a Free member's table": await t.buildView("tok-renee"),
    "Hiring now": hiring,
    "Crystal Ball": await radarView("tok-vera"),
    "the weekly email": await t.digestList(new Date(at).toISOString(), "https://merlin.example"),
    list_open_roles: await C.listOpenRoles(ctx, {} as never),
    search_companies: await C.searchCompanies(ctx, {} as never),
    find_clients: await J.findClients(ctx, {} as never),
    weekly_changes: await J.weeklyChanges(ctx),
    todays_moves: await C.todaysMoves(ctx),
  };
  for (const [k, id] of cos.entries()) {
    out[`get_company ${k + 1}`] = await C.getCompany(ctx, { company: id }).catch(() => null);
    out[`prep_meeting ${k + 1}`] = await J.prepMeeting(ctx, { company: id } as never).catch(() => null);
  }
  const text = (x: unknown) => JSON.stringify(x, (_, y) => (y instanceof Map || y instanceof Set ? [...y] : y)) ?? "";
  const shows = Object.fromEntries(Object.entries(out).map(([k, x]) => [k, roles.map(([id, title]) => text(x).includes(id) || text(x).includes(title.v!))]));
  const asks = [...new Set(text(hiring).match(/"ask":"[^"]+"/g) ?? [])].map((x) => x.slice(7, -1));
  const look: Look = { shows, asks, today: (await t.todayCounts("tok-vera", new Date(at - 2 * 86_400_000).toISOString(), null))?.roles ?? 0, other: view.companies.find((x) => x.name === "Birchwell Software")?.engagements.length ?? 0 };
  console.log(`LOOK ${JSON.stringify(look)}`);
  process.exit(0);
}

/** Everything a member reads about one company, as text, by place: what a recruiter's role must never make of the recruiter. */
if (process.argv[2] === "--says") {
  const id = process.argv[3];
  const t = await import("../lib/table");
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React.default ?? React;
  const h = React.createElement;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { WhyNow, historyOf, whyRoles } = await import("../app/post/ui3/company/Cards");
  const { deriveAll } = await import("../app/post/model");
  const { buyingSignals, openRole } = await import("../app/post/ui3/model");
  const { hireFnOf } = await import("../app/post/ui3/coIntel");
  const { readOf } = await import("../lib/read/theRead");
  const { seatState } = await import("../lib/opportunity");
  const { companyStory, storyNote } = await import("../lib/outreachStory");
  const { radarView } = await import("../lib/radar");
  const { renderDigest } = await import("../lib/digest");
  const { makeWeekly } = await import("../lib/cadence/run");
  const C = await import("../lib/mcp/tools");
  const J = await import("../lib/mcp/jobs");
  const base = "https://merlin.example";
  const member = (await t.memberForToken("tok-vera"))!;
  const ctx = { member, origin: base } as never;
  // An ordinary member who opened the company: named to them everywhere.
  await t.perform("tok-vera", { type: "unlock", entity: "company", id, field: "identity" } as never);
  const view = await t.buildView("tok-vera");
  const c = view.companies.find((x) => x.id === id)!;
  const i = deriveAll([c])[0];
  const now = Date.now();
  const say = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const story = companyStory(c, null, "Finance", now, { proof: null });
  const note = storyNote({ company: story, me: { first: "Vera", name: "Vera Tran", as: "a fractional CFO", fn: "Finance", proof: null }, to: null, tie: null, mode: "talk", nowMs: now } as never);
  const read = readOf({ c, name: c.name, fn: "Finance", me: {}, now })!;
  const [seed, s] = [await t.loadSeed(), await t.loadState()];
  const weekly = await makeWeekly(seed, s, member as never, base, "America/New_York", now, new Map());
  const digest = (await t.digestList(new Date(now).toISOString(), base))[0];
  const listed = (await C.listOpenRoles(ctx, {} as never)) as { roles: { company_id: string; counts_as_hiring?: boolean; kind_label?: string }[] };
  const seat = ((await C.getCompany(ctx, { company: id })) as { seats?: { open_role?: boolean; listed_for?: string }[] }).seats?.find((x) => x.open_role);
  const draft = (await J.draftOutreach(ctx, { company: id })) as { draft: { subject: string; body: string } | null };
  const prep = (await J.prepMeeting(ctx, { company: id })) as { questions_to_ask: string[]; read?: unknown };
  const out = {
    why: say(renderToStaticMarkup(h(WhyNow, { i, record: null, radar: null, roles: whyRoles(i, "Finance"), fn: "Finance", onLocked: () => undefined } as never))),
    history: historyOf(i, c.name, null, null, [], "Finance", new Date(now).toISOString().slice(0, 10), now).map((x) => x.text),
    read: [read.head, read.needTip, read.hiring, read.signal?.title ?? null, read.lines.map((l) => l.text).join(" ")],
    hiring: [c.friendly.open, openRole(i, "Finance")?.title ?? null, buyingSignals(i, { function: "Finance" }).find((x) => x.key === "hiringNow")!.on, seatState({ c, me: { function: "Finance" }, now } as never).open?.id ?? null, hireFnOf(i, "Sales")],
    ball: JSON.stringify(await radarView("tok-vera")).includes(id),
    note: note.ok ? note.stories.map((x) => `${x.subject} | ${x.lines.map((l) => l.text).join(" ")}`) : [],
    weekly: weekly?.mail.text ?? "",
    digest: digest ? renderDigest(digest.data).text : "",
    find: JSON.stringify(await J.findClients(ctx, {} as never)).includes(id),
    moves: JSON.stringify(await C.todaysMoves(ctx)).includes(id),
    listed: listed.roles.filter((x) => x.company_id === id).map((x) => [x.counts_as_hiring ?? true, x.kind_label ?? null]),
    seat: [seat?.open_role ?? null, seat?.listed_for ?? null],
    draft: draft.draft ? `${draft.draft.subject} | ${draft.draft.body}` : "",
    prep: prep.questions_to_ask,
    changes: JSON.stringify(await J.weeklyChanges(ctx)),
  };
  console.log(`SAYS ${JSON.stringify(out)}`);
  process.exit(0);
}

const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-wide-"));
writeFileSync(
  path.join(dir, "seed.json"),
  JSON.stringify({
    builtAt: iso(NOW - 30 * DAY),
    members: [{ id: "m1", name: "Vera Tran", email: "vera@example.com", title: "Fractional CFO", token: "tok-vera" }, { id: "m2", name: "Renee Oduya", email: "renee@example.com", title: "Fractional CFO", token: "tok-renee" }],
    companies: [{ id: "c1", fields: { name: "Juniper Field", website: "juniperfield.example" } }],
    engagements: [],
    contacts: [],
  }),
);
// Renee's trial ended and was never paid for: Free, once billing is on (the last block).
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [{ memberId: "m2", delta: 0, reason: "unlock", ref: "c_gone.identity", at: iso(NOW), why: "free" }],
    values: {},
    unlocks: {},
    billing: { members: { m2: { trialStartedAt: iso(NOW - 30 * DAY), trialEndsAt: iso(NOW - 16 * DAY) } }, events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: "vera@example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1" });
for (const k of ["RN_JOBS_WIDE", "RN_JOBS_OFF", "FIRECRAWL_API_KEY", "RESEND_API_KEY", "RN_EMAIL_FROM"]) delete process.env[k];

const { labelOnly, LABEL_PATTERNS, abroad, abroadPlace, abroadTitle, benchCue, booksTitle, clientCue, directHire, fieldRep, fullTimeCue, jobsWide, longerName, namedByItself, namedEmployer, offBoards, otherEmployer, ownSeat, wideScreen } = await import("../lib/scan/wide");
const { noOpenTag, POSTING_CHARS, postingText } = await import("../lib/scan/clean");
const { FULL_TIME_TELLS, bodyWork } = await import("../lib/crawler/score");
const { holdWide, WideStore, wideFile, WIDE_DAY_CAP, WIDE_FIRST_CAP, WIDE_MONTH_CAP } = await import("../lib/scan/wideStore");
const { GTM_TITLES, hirebaseRow, INDEED_SEARCHES, INTERIM_TITLES, readWide, recheckShelf, rowJob, rowSkip } = await import("../lib/scan/sources/wide");
const { LIBRARY, throughFirecrawl, throughScan, withThrough } = await import("../lib/scan/through");
const { collectOpenRoles, screenJob } = await import("../lib/scan/collect");
const { atsKinds, atsSources, boardFromUrl, checkGuess, discoverOne, feedBody, parseFeed } = await import("../lib/scan/sources/ats");
const { onFeed, onSources, wideDaily, wideRun, WIDE_NEW_ROLES } = await import("../lib/scan/run");
const on = () => Object.assign(process.env, { RN_JOBS_WIDE: "1", FIRECRAWL_API_KEY: "made-up" });
const off = () => {
  delete process.env.RN_JOBS_WIDE;
  delete process.env.FIRECRAWL_API_KEY;
  delete process.env.RN_JOBS_OFF;
};

/* ---------- off: a scan as it always was ---------- */
eq("off by default", [jobsWide(), atsKinds().length, boardFromUrl("https://alderbrook.applytojob.com/apply/x")], [false, 9, null]);
{
  const r = await wideRun(dir);
  eq("off: no source, the usual cap of new roles, nothing to say", [r.sources.length, r.maxNew, r.said()], [0, 60, ""]);
}
check("on needs a key too", !jobsWide({ RN_JOBS_WIDE: "1" }));

/* ---------- what is a fractional leader's seat ---------- */
for (const title of ["Interim Nurse Manager", "Interim Director of Nursing", "Interim School Director", "Interim Choir Director", "Part-Time Medical Director", "Interim Band Director Grades 5-12", "Fractional Jet Sales Executive", "Fractional CO2 Laser Provider", "Part Time Youth Ministry Director", "Interim Seasonal Sales Lead", "Administrative Assistant to the CFO", "Part-time Safety Director", "Fractional Accountant", "Senior Manager, CFO Advisory and Interim Finance Leadership"])
  check(`left out: ${title}`, wideScreen({ title, company: "Alderbrook Labs" }) !== null);
for (const title of ["Fractional CFO", "Interim Chief Operating Officer", "Part-time Controller", "Fractional Chief Marketing Officer", "Interim VP of Engineering", "Fractional General Counsel", "Interim Director of Finance", "Interim Head of People", "Fractional Head of Product", "Interim Chief Information Security Officer", "Fractional Creative Director", "Outsourced CFO"])
  eq(`let in: ${title}`, wideScreen({ title, company: "Alderbrook Labs" }), null);
check("a firm hiring for its clients is known by its words", !!benchCue({ title: "Fractional CFO", company: "Norwood Dental", text: "You will manage multiple client engagements as part of our team.", fn: "Finance" }));
check("a company hiring for itself is not", !benchCue({ title: "Fractional CFO", company: "Norwood Dental", text: "Norwood Dental runs nine dental offices. You will own cash flow, budgets and the audit, and report to our CEO.", fn: "Finance" }));
check("an assignment at a firm's client is no seat at the firm", !!clientCue("A six month interim assignment through Pinecrest Labs.", false) && !clientCue("You will lead our finance team for six months.", false));
eq("a posting that speaks of another company than the one it is filed under", ["Norwood Dental is seeking a Fractional CFO.", "Pinecrest Labs is seeking a Fractional CFO.", "We are seeking a Fractional CFO.", "About Pinecrest Labs Pinecrest Labs is a sister company of Norwood."].map((x) => !!otherEmployer("Norwood Dental LLC", x)), [false, true, false, false]);
check("a permanent job, or a field salesperson's, under a leader's title is left out", directHire("This is a full-time, direct-hire role.") && !directHire("The Interim CFO will oversee direct-hire recruiting.") && fieldRep("Fractional field sales representative role.") && !fieldRep("You will lead our sales team."));
check("work abroad is left out", abroad("Location: Hybrid (client sites across Ireland & UK)") && !abroad("Location: Remote (U.S. or UK)"));
check("a full-time salaried job called fractional is not one", fullTimeCue("Fractional CIO", "Job type: Full-time, exempt. This is a full-time, salaried position, not a contract or part-time role."));

/* ---------- words with another sense, and work in another country ---------- */
for (const title of ["Fractional Horsepower Sales Director", "Sales Director, Fractional HP Motors", "Director of Interim Financial Statements", "VP, Interim Financial Reports", "Director of Interim Programs", "VP of Fractional Services"])
  check(`the word is not about the seat: ${title}`, wideScreen({ title, company: "Alderbrook Labs" }) !== null);
for (const title of ["Interim Financial Controller", "Interim Director of Financial Reporting", "Interim Audit Director", "Director of Finance (Interim)", "Interim VP, Financial Planning", "Interim Finance Director"]) eq(`still let in: ${title}`, wideScreen({ title, company: "Alderbrook Labs" }), null);
eq("places in another country", ["Toronto, ON", "Toronto, Ontario, Canada", "London, England", "Mexico City, Mexico", "Munich, Bavaria, Germany", "Remote in Canada", "Berlin"].filter((x) => !abroadPlace(x)), []);
eq("American towns with the same names, and work open to both", ["Ontario, CA", "Vancouver, WA", "London, Kentucky", "Berlin, CT", "Mexico, MO", "Albuquerque, New Mexico", "Paris, TX 75460", "Dublin, OH", "Remote", "Remote - US or Canada", "Austin, TX"].filter((x) => abroadPlace(x)), []);
eq("a title that ends with the place", ["Interim CFO - Toronto", "Fractional CMO (London)", "Fractional CFO | Berlin, Germany", "Interim CFO, Mexico City", "Interim Canada Commerce Counsel (Marketing + Ops)", "Fractional CRO (Canada and EMEA expansion)", "Interim CFO - Vancouver, WA", "Interim CFO (New Mexico)"].map((x) => abroadTitle(x)), [true, true, true, true, false, false, false, false]);
eq("the posting's own words", ["Location: Toronto, Ontario (hybrid)", "The role is based in our London office.", "You will be based in Mexico City.", "Location: Remote, United States", "We are based in London and hire across the U.S.", "This role is based in New Mexico.", "The role is based in Canada or the United States."].map((x) => abroad(x)), [true, true, true, false, false, false, false]);
{
  const j = (countries: string[]) => hirebaseRow({ _id: "x", job_title: "Fractional CFO", company_name: "Alderbrook Labs", application_link: "https://jobs.example.com/x", description: "Ten hours a week.", locations: countries.map((country) => ({ city: "Springfield", country })) }, iso(NOW))!;
  eq("the country the supplier gives decides, and one place here is enough", [["Germany"], ["Canada", "Mexico"], ["Germany", "United States"], ["United States"], []].map((x) => rowSkip(j(x))), ["outside the United States", "outside the United States", null, null, null]);
}
{
  const { posterOf } = await import("../lib/oppKind");
  eq("staffing firms no job board marks", ["LHH", "Aston Carter", "Accountemps", "Manpower", "The Judge Group", "Alderbrook Labs"].map((company) => posterOf({ company }).poster), ["staffing", "staffing", "staffing", "staffing", "staffing", "client"]);
  const row = { id: "i:x", by: "indeed" as const, title: "Interim CFO", company: "LHH", url: "https://jobs.example.com/x", text: "LHH is seeking an Interim CFO for a manufacturing company in Ohio.", full: true as const, foundAt: iso(NOW), openAt: iso(NOW) };
  eq("a role one lists is a client's, never its own", [screenJob(rowJob(row), NOW).role?.kind, screenJob(rowJob({ ...row, text: "An Interim CFO with ten years in finance." }), NOW).role?.kind], ["via", "staffing"]);
}

/* ---------- whose seat it is ---------- */
{
  const at = iso(NOW);
  const row = (company: string, title: string, text: string, over: object = {}) => ({ id: "h:x", by: "hirebase" as const, title, company, url: "https://jobs.example.com/x", text, full: true, foundAt: at, openAt: at, ...over });
  const as = (r: ReturnType<typeof row>) => {
    const x = screenJob(rowJob(r), NOW).role;
    return x && [x.kind ?? "direct", x.domain, x.function];
  };
  const own = "Harborline is hiring a General Counsel. You'll be Harborline's in-house legal lead, backed by outside support.";
  eq("an employer the supplier takes for a recruiter is a company hiring, without the other company's website", as(row("Harborline", "Fractional General Counsel", own, { recruiter: true, site: "harborlinesalesstaff.example" })), ["direct", null, "Legal"]);
  check("said of the employer only, never of a firm or of a client's seat", ownSeat("Norwood Dental", "Interim leadership role at Norwood Dental, a nonprofit clinic group.") && !ownSeat("Pinecrest Labs", "Interim leadership role at Pinecrest Labs, a global human capital consultancy.") && !ownSeat("Harborline", `${own} You serve two clients.`) && !ownSeat("Harborline", "Harborline is hiring an Interim CFO for a manufacturer."));
  const placed = "Dunmere Freight, a regional carrier with nine depots, is seeking an Interim COO.";
  eq("a recruiter's posting that names the employer is one engagement through it", [namedEmployer("Pinecrest Labs", placed), as(row("Pinecrest Labs", "Interim Chief Operating Officer", placed, { recruiter: true }))?.[0]], ["Dunmere Freight", "via"]);
  check("no employer read from the recruiter's own name or a plain start", !namedEmployer("Dunmere Freight", placed) && !namedEmployer("Pinecrest Labs", "Interim leadership role at a growing company, a leader in freight."));
  const kestrel = "About Kestrel. Kestrel builds software with small teams.";
  eq("the posting's own name replaces a similar company's, on all three signs only", [namedByItself("Kestrel Foods", kestrel, "https://jobs.ashbyhq.com/kestrel/1"), namedByItself("Kestrel Foods", kestrel, "https://jobs.example.com/1"), namedByItself("Kestrel Foods", `${kestrel} We make food.`, "https://jobs.ashbyhq.com/kestrel/1"), namedByItself("Kestrel Foods", `${kestrel} Kestrel Foods is hiring.`, "https://jobs.ashbyhq.com/kestrel/1"), namedByItself("Kestrel Inc", kestrel, "https://jobs.ashbyhq.com/kestrel/1")], ["Kestrel", null, null, null, null]);
  eq("cost accounting and revenue integrity are Finance, and sales stays Sales", [as(row("Norwood Dental", "Interim Director of Cost Accounting & Revenue Integrity", "Norwood Dental needs a leader for six months."))?.[2], booksTitle("Fractional Chief Revenue Officer"), booksTitle("Interim Director of Revenue Operations")], ["Finance", false, false]);
}

eq("a longer name that is never said short is another company", [
  longerName("Larkfield Energy", "Role Overview North Larkfield Energy (Kestrel Bio) is hiring an Interim COO for a client."),
  longerName("Larkfield Energy", "Role Overview Larkfield Energy is hiring an Interim COO."),
  longerName("Larkfield Energy", "North Larkfield Energy is hiring an Interim COO. Larkfield Energy serves the north."),
  longerName("Larkfield Energy", "The Larkfield Energy is hiring an Interim COO."),
], ["North Larkfield Energy", null, null, null]);
eq("a ward's director is no company leader", wideScreen({ title: "Interim Director of Labor and Delivery", company: "Alderbrook Labs" }), "clinical");

/* ---------- a made-up Firecrawl ---------- */
on();
type Job = Record<string, unknown>;
const hb = (id: string, job_title: string, company_name: string, application_link: string, over: Job = {}): Job => ({ _id: id, job_title, company_name, application_link, date_posted: iso(NOW - 2 * DAY), description: `${company_name} is hiring a ${job_title} to lead the work ten hours a week on contract, reporting to the CEO.`, ...over });
let supply: Job[] = [];
let cards: Job[] = [];
/** Indeed's answers to its searches by job type, by title asked for. */
let tagged: Record<string, Job[]> = {};
const gone = new Set<string>();
const asked: Record<string, unknown>[] = [];
let page: { status: number; url?: string; text: string } = { status: 200, text: "{}" };
const firecrawl = (async (_u: string, init: { body: string }) => {
  const b = JSON.parse(init.body);
  asked.push(b);
  if (b.url) return new Response(JSON.stringify({ data: { rawHtml: page.text, metadata: { statusCode: page.status, url: page.url ?? b.url, creditsUsed: 1 } } }));
  const { provider, capability, options: o } = b.alexandria;
  let d: Job = {};
  let creditsCost = 5;
  if (capability === "jobs/lookup") {
    d = { jobs: supply.filter((j) => o.urls.includes(j.application_link) && !gone.has(String(j._id))), not_found: o.urls.filter((u: string) => supply.some((j) => j.application_link === u && gone.has(String(j._id)))) };
    creditsCost = (d.jobs as Job[]).length * 4;
  } else if (provider === "hirebase") {
    const named = (t: string) => (o.job_titles as string[]).some((x) => x.toLowerCase().split(" ").every((w) => new RegExp(`\\b${w}\\b`, "i").test(t)));
    const all = supply.filter((j) => named(String(j.job_title)) && (!o.job_types || o.job_types.includes(j.job_type)) && !gone.has(String(j._id)) && NOW - Date.parse(String(j.date_posted)) <= o.days_ago * DAY);
    d = { jobs: all.slice((o.page - 1) * o.limit, o.page * o.limit), total_pages: Math.max(1, Math.ceil(all.length / o.limit)) };
    creditsCost = (d.jobs as Job[]).length * 4;
  } else if (capability === "jobs/search") d = { jobs: o.job_type === "contract" ? (tagged[o.title] ?? []) : o.title === "fractional" ? cards : [] };
  else if (capability === "jobs/job") d = { job_key: o.job_key, expired: false, description_text: o.job_key === "c2" ? "Larkfield Energy needs a leader for its revenue systems. This is a 6-month contract position." : "Dunmere Freight is hiring a part-time leader for its own finance team, ten hours a week on contract." };
  return new Response(JSON.stringify({ data: { alexandria: [{ data: d }], creditsCost } }));
}) as unknown as typeof fetch;
const none = async () => ({ status: 404, text: "" });
const base = { apiKey: "made-up", fetch: firecrawl, feed: none, site: async () => ({ status: 0, text: "" }) };

supply = [
  hb("1", "Fractional CFO", "Alderbrook Labs", "https://alderbrook.example/jobs/cfo?utm_source=x", { company_link: "https://alderbrook.example" }),
  hb("2", "Interim Chief Marketing Officer", "Birchwell Software", "https://www.linkedin.com/jobs/view/2", { company_link: "https://birchwell.example" }),
  hb("3", "Interim Chief Marketing Officer", "Birchwell Software", "https://jobs.example.com/birchwell/cmo", { company_link: "https://birchwell.example" }),
  hb("4", "Fractional CTO", "Coppervale Health", "https://www.linkedin.com/jobs/view/4"),
  hb("5", "Interim Director of Nursing", "Coppervale Health", "https://coppervale.example/jobs/don"),
  hb("6", "Fractional COO", "Kestrel Bio", "https://kestrel.example/jobs/coo", { date_posted: iso(NOW - 70 * DAY) }),
];
cards = [
  { job_key: "aaaa", title: "Part Time CFO", employer: { name: "Dunmere Freight" }, source_url: "https://www.indeed.com/viewjob?jk=aaaa", posted_at: iso(NOW - 3 * DAY), snippet: "Ten hours a week." },
  { job_key: "bbbb", title: "Fractional CFO", employer: { name: "" }, source_url: "https://www.indeed.com/viewjob?jk=bbbb", posted_at: iso(NOW - 3 * DAY) },
];
{
  const store = await WideStore.open(dir, () => NOW);
  const r = await readWide({ ...base, store, now: NOW });
  const links = [...r.jobs.hirebase, ...r.jobs.indeed].map((j) => j.url);
  check("LinkedIn's link is never given", links.length > 0 && !links.some((u) => /linkedin/i.test(u)), links);
  eq("the same role's link elsewhere takes its place; with none it is kept with no link, and counted", [r.report.linkedin.twin, r.report.linkedin.left], [1, 1]);
  const bare = r.jobs.hirebase.find((j) => j.company === "Coppervale Health");
  check("a role with no link to show: none is given, its address is kept apart, and the day the supplier last had it open", bare?.url === "" && bare.hiddenUrl === "https://www.linkedin.com/jobs/view/4" && !!bare.confirmedAt, bare);
  check("left out by name of reason", r.report.dropped.clinical === 1 && r.report.dropped["no employer named"] === 1, r.report.dropped);
  check("the first run's finds are marked as older", [...r.jobs.hirebase, ...r.jobs.indeed].every((j) => j.backlog === true));
  check("Indeed's card has its whole text before it is judged", /own finance team/.test(r.jobs.indeed[0]?.description ?? ""), r.jobs.indeed);
  const text = JSON.stringify(asked);
  check("only titles, a country and job addresses go out, never a member's", !/vera|tran|juniper/i.test(text));
  check("the first run asks for 60 days", asked.some((x) => (x.alexandria as { options: { days_ago?: number } })?.options.days_ago === 60));
  const src = (["hirebase", "indeed"] as const).map((name) => ({ name, fetchJobs: async () => r.jobs[name] }));
  const c = await collectOpenRoles({ sources: src, now: NOW });
  const cmo = c.all.find((x) => x.company === "Birchwell Software");
  check("one role from two copies is one role", c.all.filter((x) => x.company === "Birchwell Software").length === 1 && !/linkedin/.test(cmo?.url ?? "") && !(cmo?.urls ?? []).some((u) => /linkedin/.test(u)), cmo);
  const cto = c.all.find((x) => x.company === "Coppervale Health");
  check("it passes the same screen as any role", cto?.url === "" && cto.hiddenUrl === "https://www.linkedin.com/jobs/view/4" && cto.function === "Technology", cto);
  const twin = await collectOpenRoles({ sources: [src[0], { name: "weworkremotely", fetchJobs: async () => [{ ...r.jobs.hirebase.find((j) => j.company === "Coppervale Health")!, source: "weworkremotely", url: "https://jobs.example.com/coppervale/cto", hiddenUrl: undefined, confirmedAt: undefined }] }], now: NOW });
  const cto2 = twin.all.filter((x) => x.company === "Coppervale Health");
  check("another copy's real link is the role's link", cto2.length === 1 && cto2[0].url === "https://jobs.example.com/coppervale/cto" && !(cto2[0].urls ?? []).some((u) => /linkedin/.test(u)), cto2);
  const both = await collectOpenRoles({ sources: [src[0], { name: "weworkremotely", fetchJobs: async () => [{ ...r.jobs.hirebase[0], source: "weworkremotely", backlog: undefined }] }], now: NOW });
  const one = both.all.find((x) => x.company === "Alderbrook Labs");
  check("a role keeps every source that gave it, and is new when one gives it as new", one?.sources?.length === 2 && one.sources.includes("weworkremotely") && !one.backlog, one);
}
{
  asked.length = 0;
  const later = NOW + 7 * DAY;
  gone.add("1");
  const store = await WideStore.open(dir, () => later);
  const r = await readWide({ ...base, store, now: later });
  const days = asked.flatMap((x) => (x.alexandria as { options: { days_ago?: number } })?.options.days_ago ?? []);
  check("after the first run only the newest days are asked for", days.length > 0 && days.every((n) => n <= 9), days);
  check("one asked about again by the link the supplier gave", asked.some((x) => JSON.stringify(x).includes("utm_source=x") && /lookup/.test(JSON.stringify(x))));
  check("a role with no link is not asked about again within two weeks", !asked.some((x) => /lookup/.test(JSON.stringify(x)) && /linkedin/.test(JSON.stringify(x))));
  check("a posting the supplier says is gone leaves", !r.jobs.hirebase.some((j) => j.company === "Alderbrook Labs"));
}

/* ---------- a role with no link: still open or gone, by the supplier's own answer alone ---------- */
{
  const d5 = mkdtempSync(path.join(tmpdir(), "rn-wide5-"));
  const was = supply;
  supply = [hb("n1", "Fractional CTO", "Coppervale Health", "https://www.linkedin.com/jobs/view/71"), hb("n2", "Fractional CFO", "Norwood Dental", "https://www.linkedin.com/jobs/view/72")];
  const at = async (days: number) => {
    asked.length = 0;
    const when = NOW + days * DAY;
    return (await readWide({ ...base, store: await WideStore.open(d5, () => when), now: when })).jobs.hirebase;
  };
  await at(0);
  gone.add("n2");
  const later = await at(15);
  const looks = asked.filter((x) => JSON.stringify(x).includes("jobs/lookup"));
  check("after two weeks the supplier is asked about the one its search no longer gives", looks.length === 1 && /view\/72/.test(JSON.stringify(looks[0])), looks);
  check("the address itself is never opened, by Merlin or through Firecrawl", !asked.some((x) => x.url));
  eq("one the supplier says is gone leaves; the other stays, confirmed that day", later.map((j) => [j.company, (j.confirmedAt ?? "").slice(0, 10)]), [["Coppervale Health", iso(NOW + 15 * DAY).slice(0, 10)]]);
  supply = [];
  const lost = [await at(30), await at(46)].map((x) => x.length);
  eq("with no answer from the supplier it stays 30 days from the last yes, and no longer", lost, [1, 0]);
  supply = was;
  rmSync(d5, { recursive: true, force: true });
}

/* ---------- the employer's copy and its recruiter's; a similar company's name ---------- */
{
  const d4 = mkdtempSync(path.join(tmpdir(), "rn-wide4-"));
  const [was, wasCards] = [supply, cards];
  supply = [
    hb("a", "Interim Chief Program Officer", "Norwood Dental", "https://jobs.example.com/norwood/1", { recruiter_agency: true, description: "Interim leadership role at Norwood Dental, a nonprofit clinic group. It lasts six months." }),
    hb("b", "Interim Chief Program Officer", "Pinecrest Labs", "https://jobs.example.com/pinecrest/1", { recruiter_agency: true, description: "Interim leadership assignment at Norwood Dental, a nonprofit clinic group. It lasts six months." }),
    hb("c", "Fractional CTO", "Kestrel Foods", "https://jobs.ashbyhq.com/kestrel/1", { company_link: "https://kestrelfoods.example", description: "About Kestrel. Kestrel builds software with small teams." }),
  ];
  cards = [];
  const r = await readWide({ ...base, store: await WideStore.open(d4, () => NOW), now: NOW });
  eq("one role, under the employer; the other company's name and website are gone", r.jobs.hirebase.map((j) => [j.company, j.companyUrl ?? null, !!j.recruiter]).sort(), [["Kestrel", null, false], ["Norwood Dental", null, false]]);
  [supply, cards] = [was, wasCards];
  rmSync(d4, { recursive: true, force: true });
}

/* ---------- credits ---------- */
{
  const d2 = mkdtempSync(path.join(tmpdir(), "rn-wide2-"));
  let t = NOW;
  const s = await WideStore.open(d2, () => t);
  eq("the first run's cap", [s.room(), await s.take(WIDE_FIRST_CAP + 1, "x"), await s.take(WIDE_FIRST_CAP, "x"), await s.take(1, "x")], [WIDE_FIRST_CAP, false, true, false]);
  t += DAY;
  check("another day does not start the first run's credits again", (await WideStore.open(d2, () => t)).room() === 0);
  s.d.firstDone = iso(t);
  const again = Math.min(WIDE_DAY_CAP, WIDE_MONTH_CAP - s.d.monthUsed);
  eq("then the day's cap", [s.room(), await s.take(again + 1, "x"), await s.take(again, "x"), await s.take(1, "x")], [again, false, true, false]);
  s.d.monthUsed = WIDE_MONTH_CAP;
  s.d.dayUsed = 0;
  check("and the month's", s.room() === 0);
  writeFileSync(wideFile(d2), "{ broken");
  check("a file of credits that can't be read stops the wide search, never starts it afresh", await WideStore.open(d2).then(() => false, () => true));
  rmSync(d2, { recursive: true, force: true });
}

/* ---------- credits: an answer that is lost, a first run that is too big, two runs at once, too many to ask about ---------- */
{
  const temp = () => mkdtempSync(path.join(tmpdir(), "rn-wide6-"));
  const reply = (body: unknown, status = 200) => async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  const quiet = { apiKey: "made-up", feed: none, site: base.site };
  const settled = async (f: () => Promise<Response>, firstDone = true) => {
    const d = temp();
    const store = await WideStore.open(d, () => NOW);
    if (firstDone) store.d.firstDone = iso(NOW - DAY);
    let calls = 0;
    const r = await readWide({ ...quiet, store, now: NOW, fetch: (async () => (calls++, f())) as unknown as typeof fetch });
    const kept = JSON.parse(readFileSync(wideFile(d), "utf8")).dayUsed as number;
    rmSync(d, { recursive: true, force: true });
    return { used: store.d.dayUsed, kept, calls, failed: Object.keys(r.failed) };
  };
  const timeout = async (): Promise<Response> => {
    throw new Error("timed out");
  };
  for (const [what, f] of [["no answer", timeout], ["an answer that can't be read", reply("<html>")], ["one that broke off", reply('{"data":')], ["an error with no cost", reply({ error: "upstream" }, 500)]] as const) {
    const x = await settled(f);
    eq(`${what}: what was set aside stays counted, on file too, and each supplier is asked once`, [x.used, x.kept, x.calls, x.failed], [45, 45, 2, ["hirebase", "indeed"]]);
  }
  for (const status of [401, 402, 403, 429]) eq(`a plain refusal (${status}) costs nothing`, (await settled(reply({}, status))).used, 0);
  eq("an error that says what it cost counts that", (await settled(reply({ creditsUsed: 7 }, 500))).used % 7, 0);
  {
    // The reviewer's case: a supplier that charges every time and whose answers never arrive.
    const d = temp();
    const store = await WideStore.open(d, () => NOW);
    store.d.firstDone = iso(NOW - DAY);
    let charged = 0;
    const lossy = (async (_u: string, init: { body: string }) => {
      charged += /hirebase/.test(init.body) ? 4 * JSON.parse(init.body).alexandria.options.limit : 5;
      throw new Error("timed out");
    }) as unknown as typeof fetch;
    for (let i = 0; i < 6; i++) await readWide({ ...quiet, store, now: NOW, fetch: lossy });
    check("a supplier that charges and never answers can't take more than the day's credits, run after run", charged <= WIDE_DAY_CAP && store.d.dayUsed === charged, [charged, store.d.dayUsed]);
    const th = throughFirecrawl({ store: await WideStore.open(temp(), () => NOW), off: offBoards(), apiKey: "made-up", fetch: lossy });
    charged = 0;
    await withThrough(th, async () => {
      for (const x of ["a", "b", "c"]) await throughScan(`https://board.example/${x}`, 403);
    });
    eq("the same for a board read through Firecrawl: counted, and not asked again in that run", [charged, th.tally["board.example"].credits], [5, 5]);
    rmSync(d, { recursive: true, force: true });
  }

  const [was, wasCards] = [supply, cards];
  cards = [];
  const many = (n: number, word: string, over: (i: number) => Job = () => ({})) =>
    Array.from({ length: n }, (_, i) => hb(`${word}${i}`, `${word} CFO`, `Alderbrook ${word} ${"abcdefghij"[i % 10]}${"abcdefghij"[Math.floor(i / 10) % 10]}${"abcdefghij"[Math.floor(i / 100)]}`, `https://jobs.example.com/${word}/${i}`, { date_posted: iso(NOW - (i % 58) * DAY - 3_600_000), ...over(i) }));
  const words = () => asked.flatMap((x) => (x.alexandria as { options: { job_titles?: string[] } })?.options.job_titles?.[0] ?? []);
  for (const [n, gone0] of [[300, 0], [600, 0], [150, 600]]) {
    const d = temp();
    let t = NOW;
    supply = [...many(n, "Fractional"), ...many(40, "Interim")];
    asked.length = 0;
    const store = await WideStore.open(d, () => t);
    if (gone0) await store.take(gone0, "boards");
    await readWide({ ...base, store, now: t });
    check(`a first run with ${n} fractional postings${gone0 ? ` and ${gone0} credits gone to refused boards` : ""}: interim ones are asked for too`, words().includes("Interim Chief"));
    if (store.first) await readWide({ ...base, store: await WideStore.open(d, () => (t += 7 * DAY)), now: t });
    check("  it ends, and the day's credits take over", !store.first && ((t += DAY), store.room()) === WIDE_DAY_CAP, [store.first, store.room()]);
    supply = [hb("fresh", "Interim Chief Financial Officer", "Kestrel Bio", "https://kestrel.example/jobs/cfo", { date_posted: iso(t - DAY) }), ...supply];
    t += 6 * DAY;
    const later = await readWide({ ...base, store, now: t });
    check("  new roles still come in after it", later.jobs.hirebase.some((j) => j.company === "Kestrel Bio"));
    rmSync(d, { recursive: true, force: true });
  }

  /* 300 open postings, followed for 60 days as the server does: a scan a week, the daily check on the days between.
     It starts mid-month: a first run on one of the first days of a month leaves less for each day after it, and then asks about them a few days later. */
  {
    const d = temp();
    const FROM = Date.parse(`${iso(NOW).slice(0, 7)}-15T12:00:00Z`);
    let t = FROM;
    supply = [...many(220, "Fractional", (i) => ({ date_posted: iso(FROM - (i % 7) * DAY), ...(i % 3 ? {} : { application_link: `https://www.linkedin.com/jobs/view/8${i}` }) })), ...many(80, "Interim", (i) => ({ date_posted: iso(FROM - (i % 7) * DAY) }))];
    gone.clear();
    const store = await WideStore.open(d, () => t);
    let [least, oldest, most, months] = [Infinity, 0, 0, new Map<string, number>()];
    await readWide({ ...base, store, now: t });
    const start = Object.keys(store.d.shelf).length;
    for (let day = 1; day <= 52; day++) {
      t = FROM + day * DAY;
      if (day % 7 === 0) await readWide({ ...base, store, now: t });
      else await recheckShelf({ ...base, store, now: t });
      const rows = Object.values(store.d.shelf);
      least = Math.min(least, rows.length);
      oldest = Math.max(oldest, ...rows.filter((r) => /linkedin/.test(r.url)).map((r) => (t - Date.parse(r.openAt)) / DAY));
      most = Math.max(most, store.d.dayUsed);
      months.set(store.d.month, store.d.monthUsed);
    }
    check("300 open postings: none leaves while it is open", start === 300 && least === 300, [start, least]);
    check("  one with no link is asked about before its 30 days are up", oldest < 30, oldest);
    check("  within the day's and the month's credits", most <= WIDE_FIRST_CAP && [...months.values()].every((x) => x <= WIDE_MONTH_CAP), [most, [...months]]);
    // The credits are gone for two weeks: nothing is asked, and nothing leaves for it.
    Object.assign(store.d, { monthUsed: WIDE_MONTH_CAP });
    const shelfed = Object.keys(store.d.shelf).length;
    const at0 = t;
    for (const day of [3, 6]) {
      t = at0 + day * DAY;
      store.room();
      Object.assign(store.d, { monthUsed: WIDE_MONTH_CAP });
      await recheckShelf({ ...base, store, now: t });
    }
    const still = Object.values(store.d.shelf).filter((r) => t - Date.parse(r.postedAt!) <= 60 * DAY).length;
    check("with no credits left nothing leaves for not being asked about", shelfed === 300 && Object.keys(store.d.shelf).length === 300 && still > 0, [shelfed, still]);
    rmSync(d, { recursive: true, force: true });
  }
  [supply, cards] = [was, wasCards];

  /* two runs at once */
  {
    const d = temp();
    const [a, b] = await Promise.all([WideStore.open(d, () => NOW), WideStore.open(d, () => NOW)]);
    a.d.firstDone = iso(NOW - DAY);
    const got = await Promise.all(Array.from({ length: 30 }, (_, i) => (i % 2 ? a : b).take(10, "x")));
    eq("two that open the credits together count in one place, never over the cap, and the file has it all", [got.filter(Boolean).length, JSON.parse(readFileSync(wideFile(d), "utf8")).dayUsed, readdirSync(d)], [WIDE_DAY_CAP / 10, WIDE_DAY_CAP, ["wide-jobs.json"]]);
    const first = (await holdWide(d, { wait: true, clock: () => NOW }))!;
    let second = false;
    const next = holdWide(d, { wait: true, clock: () => NOW }).then((x) => ((second = true), x!));
    await new Promise((r) => setTimeout(r, 30));
    const daily = await wideDaily(d, async (url) => ({ status: 0, url, text: "" }));
    eq("one run at a time: a scan waits for the one before it, the daily check leaves the day to a scan, and none waits for ever", [second, daily, await holdWide(d, { wait: true, waitMs: 20 })], [false, null, null]);
    first.done();
    const two = await next;
    check("  then it goes, with the same credits", second && two.store === first.store);
    two.done();
    const run = await wideRun(d);
    run.end();
    check("  and a finished scan lets the next one in", (await holdWide(d, { wait: false }).then((x) => (x?.done(), !!x))) === true);
    rmSync(d, { recursive: true, force: true });
  }
}

/* ---------- sales, revenue operations, customer success and enablement: asked for by the names employers use, and first ---------- */
{
  const temp = () => mkdtempSync(path.join(tmpdir(), "rn-wide7-"));
  const [was, wasCards] = [supply, cards];
  gone.clear();
  const calls = () => asked.flatMap((x) => (x.alexandria ? [(x.alexandria as { provider: string; capability: string; options: Job }).options] : []));
  const indeedAsked = () => calls().filter((o) => typeof o.title === "string" && o.limit).map((o) => `${o.title}${o.job_type ? ` ${o.job_type}` : ""}`);
  const hbAsked = () => calls().flatMap((o) => (Array.isArray(o.job_titles) ? [String(o.job_titles[0])] : []));
  check("each title asked of Hirebase is one to three words", [...GTM_TITLES, ...INTERIM_TITLES].every((x) => x.split(" ").length <= 3));
  eq("no two of Indeed's searches share a number, and the first nine keep the one on file", [new Set(INDEED_SEARCHES.map((x) => x.q)).size === INDEED_SEARCHES.length, INDEED_SEARCHES.filter((x) => !x.turn).sort((a, b) => a.q - b.q).map((x) => x.title)], [true, ["fractional", "interim chief", "interim vice president", "interim director", "interim controller", "part time cfo", "part time controller", "cfo", "part time director"]]);
  for (const title of ["Fractional Revenue Operations Manager", "Fractional RevOps Consultant", "Interim Sales Operations Manager", "Fractional GTM Operations Lead", "Interim Head of Customer Success", "Fractional Sales Enablement Manager", "Interim VP of Sales"]) eq(`let in: ${title}`, wideScreen({ title, company: "Alderbrook Labs" }), null);
  for (const title of ["Fractional Revenue Operations Analyst", "Interim Sales Operations Coordinator", "Interim Customer Success Associate", "Fractional Operations Manager", "Interim HR Manager"]) eq(`left out: ${title}`, wideScreen({ title, company: "Alderbrook Labs" }), "not a leader");

  supply = [
    hb("g1", "Chief Revenue Officer", "Alderbrook Labs", "https://jobs.example.com/g1", { job_type: "Part Time", description: "Alderbrook Labs is seeking a part-time Chief Revenue Officer, a few hours a month." }),
    hb("g2", "Head of Customer Success", "Birchwell Software", "https://jobs.example.com/g2", { job_type: "Contract / Temporary", salary_range: { min: 165000, max: 185000, currency: "USD", period: "yearly" }, description: "Birchwell Software is hiring. It is a contract position." }),
    hb("g3", "Director of Revenue Operations", "Kestrel Bio", "https://jobs.example.com/g3", { job_type: "Contract / Temporary", salary_range: { min: 110, max: 140, currency: "USD", period: "hourly" }, description: "Kestrel Bio needs its revenue systems rebuilt. This is a six-month contract role." }),
    hb("g4", "Fractional Head of Sales", "Dunmere Freight", "https://jobs.example.com/g4", { salary_range: { min: 90000, max: 120000, currency: "USD", period: "yearly" }, description: "Dunmere Freight needs a sales leader two days a week." }),
  ];
  cards = [];
  const card = (job_key: string, title: string, name: string, formatted?: string): Job => ({ job_key, title, employer: { name }, source_url: `https://www.indeed.com/viewjob?jk=${job_key}`, posted_at: iso(NOW - DAY), snippet: "Lead the team.", ...(formatted ? { salary: { formatted } } : {}) });
  tagged = { "revenue operations": [card("c1", "Senior Director of Revenue Operations", "Juniper Field", "$209,700 - $221,000 a year"), card("c2", "Director of Revenue Operations", "Larkfield Energy", "$90 - $120 an hour"), card("c3", "Revenue Operations Coordinator", "Millbrook AI"), card("c4", "Director of Contract Sales", "Millbrook AI", "$110,000 - $130,000 a year")] };
  const d = temp();
  let t = NOW;
  const store = await WideStore.open(d, () => t);
  // As the live file is: the first run over, two searches read, none of the new ones.
  Object.assign(store.d, { firstDone: iso(NOW - DAY), asked: { fractional: iso(NOW - DAY), interim: iso(NOW - DAY) } });
  asked.length = 0;
  const r = await readWide({ ...base, store, now: t });
  eq("the thin functions are asked for first, at both", [hbAsked().map((x) => x.split(" ")[0]), indeedAsked().slice(0, 8)], [["Chief", "Fractional", "Interim"], ["revenue operations contract", "customer success contract", "enablement contract", "head of contract", "sales operations contract", "sales director contract", "gtm contract", "fractional"]]);
  const gtm = calls().find((o) => (o.job_titles as string[])?.[0] === "Chief Revenue Officer")!;
  eq("  by job type, 60 days back the first time, a small page", [gtm.job_types, gtm.days_ago, gtm.limit, gtm.hide_recruiting_agencies], [["Part Time", "Contract / Temporary"], 60, 10, true]);
  const src = (["hirebase", "indeed"] as const).map((name) => ({ name, fetchJobs: async () => r.jobs[name] }));
  const kept = (await collectOpenRoles({ sources: src, now: NOW })).all.map((x) => [x.company, x.function]).sort();
  eq("a part-time or contract leader is kept with neither word in the title", kept, [["Alderbrook Labs", "Sales"], ["Dunmere Freight", "Sales"], ["Kestrel Bio", "RevOps"], ["Larkfield Energy", "RevOps"]]);
  eq("  a contract tag on a yearly salary is an ordinary job, and its text is never bought", [r.report.dropped["a yearly salary"], calls().filter((o) => o.job_key).map((o) => o.job_key)], [3, ["c2"]]);
  const turnsOf = async (days: number) => {
    t = NOW + days * DAY;
    asked.length = 0;
    const jobs = (await readWide({ ...base, store, now: t })).jobs;
    return [indeedAsked().filter((x) => / contract$/.test(x)).map((x) => x.replace(" contract", "")), jobs.indeed.map((j) => j.company)];
  };
  eq("then they take turns, and what one of them listed stays while the others are asked", [await turnsOf(1), await turnsOf(3), await turnsOf(4), await turnsOf(5)], [
    [[], ["Larkfield Energy"]],
    [["revenue operations", "customer success", "enablement"], ["Larkfield Energy"]],
    [["head of", "sales operations", "sales director"], ["Larkfield Energy"]],
    [["gtm"], ["Larkfield Energy"]],
  ]);
  tagged = {};
  eq("  it leaves when its own search no longer lists it", (await turnsOf(6))[1], []);
  eq("  with a scan a week every one is asked", (await turnsOf(13))[0].length, 7);
  rmSync(d, { recursive: true, force: true });

  /* the credits run short */
  {
    const d2 = temp();
    const s2 = await WideStore.open(d2, () => NOW);
    Object.assign(s2.d, { firstDone: iso(NOW - DAY), month: iso(NOW).slice(0, 7), day: iso(NOW).slice(0, 10), dayUsed: WIDE_DAY_CAP - 110, asked: { fractional: iso(NOW - 9 * DAY), interim: iso(NOW - 8 * DAY) } });
    supply = [supply[0], supply[2], ...Array.from({ length: 30 }, (_, i) => hb(`f${i}`, "Fractional CFO", `Norwood ${"abcdefghij"[i % 10]}${"abc"[Math.floor(i / 10)]}`, `https://jobs.example.com/f/${i}`))];
    asked.length = 0;
    const x = await readWide({ ...base, store: s2, now: NOW });
    check("with few credits left the thin functions are still read, and what was cut short is said", hbAsked()[0] === "Chief Revenue Officer" && x.jobs.hirebase.some((j) => j.company === "Kestrel Bio") && !x.report.short.includes("hirebase gtm") && x.report.short.includes("hirebase fractional") && s2.d.dayUsed <= WIDE_DAY_CAP, [hbAsked(), x.report.short, s2.d.dayUsed]);
    rmSync(d2, { recursive: true, force: true });
  }
  /* no match, and the supplier gives near ones */
  {
    const d3 = temp();
    const s3 = await WideStore.open(d3, () => NOW);
    s3.d.firstDone = iso(NOW - DAY);
    let n = 0;
    const near = (async (_u: string, init: { body: string }) => {
      const { provider, options: o } = JSON.parse(init.body).alexandria;
      const mine = provider === "hirebase" && o.job_types;
      if (mine) n++;
      return new Response(JSON.stringify({ data: { alexandria: [{ data: mine ? { jobs: [hb("z", "Director of Sales", "Pinecrest Labs", "https://jobs.example.com/z", { job_type: "Part Time" })], total_pages: 9, title_fallback: "close matches" } : { jobs: [], total_pages: 1 } }], creditsCost: mine ? 4 : 0 } }));
    }) as unknown as typeof fetch;
    const x = await readWide({ ...base, fetch: near, store: s3, now: NOW });
    eq("near matches it gives in place of none are not taken, nor asked for page after page", [n, x.jobs.hirebase.length, x.report.dropped["another title"], !!s3.d.asked.gtm], [1, 0, 1, true]);
    rmSync(d3, { recursive: true, force: true });
  }
  [supply, cards, tagged] = [was, wasCards, {}];
}

/* ---------- a job type only the label says: the posting's own text has to agree ---------- */
{
  const at = iso(NOW);
  const row = (title: string, text: string, over: object = {}) => ({ id: "i:x", by: "indeed" as const, title, company: "Juniper Field", url: "https://jobs.example.com/x", text, full: true as const, employment: "contract", foundAt: at, openAt: at, ...over });
  const verdict = (title: string, text: string, over: object = {}) => rowSkip(row(title, text, over)) ?? (screenJob(rowJob(row(title, text, over)), NOW).role ? "kept" : "screen");
  const says = "This is a contract position. ";
  const out: [string, string, string][] = [
    ["Director of Revenue Operations", "Lead revenue operations at Juniper Field. $160,000 - $190,000 per year. Benefits: 401(k).", "a yearly salary"],
    ["Head of Customer Success", "Lead our customer team. $170K plus equity. Onsite five days a week.", "a yearly salary"],
    ["VP of Sales", "Lead our sales team. We offer health insurance, paid time off and a 401(k).", "full-time job"],
    ["Director of Revenue Operations", `${says}The salary range is $160,000 - $190,000.`, "a yearly salary"],
    ["Director of Revenue Operations", `${says}Compensation: $160K to $190K.`, "a yearly salary"],
    ["VP of Sales", `${says}Pay is $185,000 annually with commission.`, "a yearly salary"],
    ["VP of Sales", `${says}We offer 401(k).`, "full-time job"],
    ["VP of Sales", `${says}Medical, dental and vision coverage.`, "full-time job"],
    ["VP of Sales", `${says}Not a startup. Benefits include PTO and paid holidays.`, "full-time job"],
    ["VP of Sales", "Lead our sales team in Denver and report to the CEO.", "only its label says contract"],
    ["VP of Sales", "You will negotiate every customer contract and manage part-time staff.", "only its label says contract"],
    ["Head of Customer Success", "Our product saves teams ten hours a week.", "only its label says contract"],
    ["Revenue Operations Manager", `${says}$80 per hour.`, "not a leader"],
  ];
  for (const [title, text, why] of out) eq(`labeled contract, left out: ${title}, ${text}`, verdict(title, text), why);
  eq("  the same from the other supplier", rowSkip(hirebaseRow(hb("l1", "VP of Sales", "Juniper Field", "https://jobs.example.com/l1", { job_type: "Contract / Temporary", description: `Lead the team. ${"We sell to plants. ".repeat(500)}We offer health insurance and a 401(k).` }), at)!), "full-time job");
  for (const [title, text] of [
    ["Director of Revenue Operations", "This is a 6-month contract role at $120 to $150 per hour."],
    ["VP of Sales", "Juniper Field is seeking a part-time VP of Sales, about ten hours a week."],
    ["Head of Customer Success", "We need a contract Head of Customer Success for two quarters. $12,000 - $15,000 per month."],
    ["Chief Revenue Officer", "Job type: Part-time. You will own a pipeline of $500K and a budget of $200,000 per year."],
    ["Head of Enablement", "You will work as an independent contractor. No health insurance, 401(k) or paid time off is provided."],
    ["VP of Sales", "Freelance contract role. You will call on health systems and health plans."],
    ["VP of Sales", "Freelance contract role. You will sell our health insurance software to employers. Pay is $35,000 - $40,000 per month plus travel."],
    ["Director of Sales Operations", "The role is a contract position. This engagement does not include benefits such as medical coverage."],
  ]) eq(`labeled contract and honest, kept: ${title}, ${text}`, verdict(title, text), "kept");
  for (const title of ["Fractional Head of Sales", "Interim VP of Sales", "VP of Sales (Contract)"]) eq(`a title that says so stays as it was: ${title}`, verdict(title, "Lead our sales team. $160,000 - $190,000 per year. Benefits: 401(k)."), "kept");
  /* a job for good, or one that turns into it, whatever else its firm sells */
  const sells = "Alderbrook Labs sells part-time CFO services to small companies. ";
  for (const text of [
    "This is a contract-to-hire job. Lead our sales team.",
    "Contract to hire role leading revenue operations.",
    "We are looking for a contract-to-hire VP of Sales.",
    "Position type: Contract-to-Hire. Lead sales.",
    "This is a 6-month contract-to-hire position.",
    "The role is contract to permanent.",
    "We offer a contract-to-hire role as a contract Head of Sales.",
    sells + "We are hiring a permanent Head of Sales.",
    sells + "This is a permanent role.",
    sells + "The position is permanent and based in Denver.",
    sells + "Permanent position. Lead our team.",
    sells + "Head of Sales (Permanent).",
    sells + "We need a permanent, senior Head of Sales.",
    "Alderbrook Labs, which sells part-time CFO services, is hiring a permanent Head of Sales.",
    sells + "Employment type: Permanent.",
    sells + "You will join as a permanent employee.",
    sells + "This is an exciting opportunity. It is a permanent Head of Sales role.",
    sells + "Alderbrook Labs is seeking a dynamic, permanent Head of Sales.",
    "Alderbrook Labs provides part-time CFO services and is hiring a permanent Head of Sales.",
    "We provide part-time CFO services and need a permanent Head of Sales.",
    "We provide interim CFO services. We're hiring a permanent Head of Sales.",
  ]) eq(`labeled contract, a job for good, left out: ${text}`, labelOnly(text), "full-time job");
  for (const text of [
    "We place talent on a contract-to-hire basis. This is a contract position.",
    "We help firms seeking a permanent CFO. This is a part-time role as our contract Head of Sales.",
    sells + "This is a contract Head of Sales role.",
    sells + "We are hiring a contract Head of Sales while we search for a permanent leader.",
    sells + "This is a contract position, not a permanent role.",
    "Alderbrook Labs places people in contract, contract-to-hire and permanent jobs. This is a contract VP of Sales role.",
    "We offer direct hire, contract-to-hire, and temporary placement services. This is a freelance position.",
    "Juniper Field is searching for a permanent CFO. In the meantime we need a contract CFO.",
    "This is a 6-month contract role with potential to become permanent.",
    "Contract role, 3 months, until a permanent Head of Sales is hired.",
    "This is a contract position. Prepare the team for the permanent VP of Sales.",
    "We provide permanent placement and part-time leaders. We are seeking a part-time Head of Sales.",
    "This is a non-permanent contract position.",
    "This is a temporary, not permanent, contract role.",
    "An independent contractor role. We help companies fill a permanent role or a fractional one.",
    "Hiring an interim Head of Sales during the search for a permanent one.",
    "Our firm offers temporary and permanent staffing. We need a contract Head of Sales for two quarters.",
    "Freelance contract role. Lead a permanent team of six.",
    "A 3-month contract with the option of a permanent job.",
    "This engagement is part-time and may lead to a permanent position.",
  ]) eq(`labeled contract, for a time, kept: ${text}`, labelOnly(text), null);
  eq("  a contract role at a firm that sells part-time leaders reaches the list", verdict("Head of Sales", `${sells}This is a contract Head of Sales role. You report to our CEO.`), "kept");
  eq("  a permanent one there does not", verdict("Head of Sales", `${sells}We are hiring a permanent Head of Sales.`), "full-time job");
  /* "permanent" counts only when it is said of the seat itself, and a permanent part-time role is part-time (reviewer, Dec 2026) */
  const needs = "We need a contract Head of Sales. ";
  for (const text of [
    sells + "We are hiring a permanent Director.",
    sells + "We need a permanent Director of Sales to lead a contract team.",
    sells + "This is a permanent, full-time position.",
    sells + "This is a permanent role leading a part-time team.",
    sells + "We are hiring a permanent sales leader.",
    sells + "This is a permanent sales leadership role.",
    sells + "Permanent sales role.",
    sells + "We need a permanent VP of Sales covering the West.",
    sells + "Employment type: Permanent. Lead a part-time team.",
    sells + "We are looking for a permanent Chief Revenue Officer.",
    sells + "The position is permanent.",
    sells + "This role is permanent and reports to our CEO.",
    sells + "We are hiring a permanent VP Sales.",
    "Alderbrook Labs serves companies that need a fractional CFO. We are hiring a permanent Head of Sales.",
    "Alderbrook Labs helps firms looking for an interim CFO. This is a permanent role leading our sales.",
    sells + "This is a permanent seat.",
    sells + "We're hiring a permanent Director to cover the West.",
    sells + "We are hiring a permanent Head of Sales to lead a permanent sales team.",
    sells + "This is a permanent sales team leader role.",
    sells + "We are hiring permanent and part-time staff. This is a permanent role.",
    sells + "The successful Head of Sales will be a permanent employee.",
    sells + "This is a permanent position in Denver.",
    sells + "We need a permanent, hands-on sales leader.",
    sells + "Contract type: Permanent.",
    sells + "The hire is permanent.",
    sells + "This permanent role reports to our CEO.",
  ]) eq(`permanent is said of the seat, left out: ${text}`, labelOnly(text), "full-time job");
  for (const text of [
    "We need a contract Head of Sales covering leave for our permanent Director.",
    "We are seeking a contract Head of Sales to cover leave for our permanent Director.",
    needs + "You will be covering leave for our permanent Director.",
    needs + "The hire covers for our permanent Director, who is on leave.",
    needs + "The company needs its permanent Director covered from March.",
    needs + "This is cover for a permanent role.",
    needs + "You will cover a permanent position for two quarters.",
    needs + "You are filling in for a permanent employee.",
    "We are hiring a permanent part-time Head of Sales.",
    "This is a permanent part-time role.",
    "This is a permanent, part-time position.",
    "Permanent part-time position. Lead our sales team.",
    "Permanent part time Head of Sales role, 20 hours a week.",
    "This is a part-time, permanent role.",
    "The position is part-time and permanent.",
    "Employment type: Permanent part-time.",
    "Job type: Part-time, permanent.",
    "We are looking for a part-time permanent Head of Sales.",
    "This is a part-time role on a permanent basis.",
    "We need a contract Head of Sales for a permanent sales team.",
    "We are hiring a contract leader for a permanent sales team. This is a contract role.",
    needs + "The company needs a permanent sales team built.",
    needs + "You will be hiring a permanent sales team.",
    needs + "Juniper Field is hiring a permanent sales team.",
    needs + "This is a permanent sales team of six.",
    needs + "Juniper Field needs a permanent home for its sales data.",
    needs + "The team is looking for a permanent fix to its pipeline.",
    needs + "The job is permanent team building.",
    needs + "You will hire a permanent account executive.",
    needs + "We are also hiring a permanent account executive.",
    needs + "Our permanent Director returns in June.",
    "We need a contract Head of Sales to stand in for a permanent Director on leave.",
    needs + "The role covers a permanent Director on leave.",
    needs + "Our permanent Director of Sales is on leave until June.",
    needs + "The permanent role holder returns in June.",
    needs + "You will lead a permanent team and two contractors.",
    needs + "You are leading a permanent sales team as its leader.",
    needs + "Juniper Field is hiring a permanent team under this leader.",
    needs + "Juniper Field has a permanent role for each rep.",
    needs + "You will report to the permanent director.",
    needs + "We are building a permanent sales team, and need a leader for it.",
    needs + "We need a permanent sales team leader's plan by June.",
    "Permanent, part-time Head of Sales. Three days a week.",
    "This is a permanent role, part-time, three days a week.",
    "This is a permanent role. Part-time, three days a week.",
    "Part-time (permanent) Head of Sales.",
    "This is a part-time and permanent position.",
    "We are hiring a permanent Head of Sales, part-time.",
    "The role is permanent but part-time.",
    "We are hiring a permanent Head of Sales (part-time).",
    "We are looking for a contract Head of Sales who will hire a permanent successor.",
    "We need a contract Head of Sales to build a permanent sales role plan.",
    needs + "Your job is to hire a permanent Head of Sales.",
    needs + "You will help us hire a permanent Head of Sales.",
    needs + "You will recruit a permanent leader.",
    needs + "A permanent Head of Sales role opens next year.",
    needs + "The person will be replacing our permanent Director on leave.",
  ]) eq(`permanent is another person, a team, or part-time, kept: ${text}`, labelOnly(text), null);
  for (const text of ["We need a contract Head of Sales covering leave for our permanent Director.", "We are hiring a permanent part-time Head of Sales.", "We need a contract Head of Sales for a permanent sales team."]) eq(`  it reaches the list: ${text}`, verdict("Head of Sales", text), "kept");
  /* the whole path, from the supplier's posting to the list: leave cover, "we don't need a permanent leader", and a text that says both (reviewer, Dec 2026) */
  const whole = (title: string, description: string, job_type: string) => {
    const r = hirebaseRow(hb("l5", title, "Juniper Field", "https://jobs.example.com/l5", { job_type, description }), at)!;
    return rowSkip(r) ?? (screenJob(rowJob(r), NOW).role ? "kept" : "screen");
  };
  for (const [title, text] of [
    // both are said, and "we are hiring one" may tell of another person: it stays
    ["VP of Sales", "This is a contract position. We are hiring a permanent VP of Sales."],
    ["VP of Sales", "We are hiring a permanent Vice President of Sales to lead the team. This is a contract position."],
    ["Vice President, Sales", "Juniper Field seeks a permanent VP of Sales. The role is contract."],
    ["VP of Sales", "We are looking for a permanent sales leader. This is a contract position."],
    ["VP of Sales", "You will be covering leave for our permanent Director."],
    ["Director of Sales", "Covering leave for our permanent Director."],
    ["Director of Sales", "Juniper Field needs someone covering maternity leave for our permanent Director of Sales."],
    ["VP of Sales", "Maternity leave cover. Lead a team of six."],
    ["VP of Sales", "This role covers a parental leave."],
    ["VP of Sales", "You will cover a six-month medical leave for our permanent Director."],
    ["VP of Sales", "You are filling in for our permanent VP of Sales until June."],
    ["VP of Sales", "This is a contract position. You will be covering leave for our permanent VP of Sales."],
    ["VP of Sales", "We don't need a permanent leader. We need someone to steady the team."],
    ["VP of Sales", "We don\u2019t need a permanent VP of Sales."],
    ["VP of Sales", "This isn't a permanent role."],
    ["VP of Sales", "This is not a permanent position."],
    ["VP of Sales", "We do not want a permanent VP of Sales yet."],
    ["VP of Sales", "We aren't hiring a permanent VP of Sales. Contract role, two quarters."],
    ["VP of Sales", "This is a contract position. We won't be hiring a permanent VP of Sales."],
    ["VP of Sales", "We need a contract leader rather than a permanent VP of Sales."],
    ["VP of Sales", "This is a contract position while we are hiring a permanent VP of Sales."],
    ["VP of Sales", "This is a contract position. We are hiring a permanent VP of Sales in parallel."],
    ["VP of Sales", "We are searching for a permanent VP of Sales. This is a contract position until that person starts."],
    ["VP of Sales", "This is a contract position. We are hiring a permanent VP of Marketing."],
    ["VP of Sales", "This is a contract position. We are hiring a permanent Chief Revenue Officer."],
    ["Chief Financial Officer", "Juniper Field is searching for a permanent CFO. In the meantime we need a contract CFO."],
    ["VP of Sales", "This is a contract position. We are hiring a permanent sales team."],
    ["VP of Sales", "This is a contract position. We are looking for a permanent VP of Sales next year."],
    ["VP of Sales", "Juniper Field needs a permanent VP of Sales. This contract role bridges the gap. This is a contract position."],
    ["VP of Sales", "Contract role. We don't have a permanent VP of Sales role."],
    ["VP of Sales", "Contract role. We don't want to hire a permanent VP of Sales."],
  ]) for (const type of ["Contract / Temporary", "Part Time"]) eq(`whole path, labeled ${type}, for a time, kept: ${title}, ${text}`, whole(title, text, type), "kept");
  for (const [title, text] of [
    ["VP of Sales", "Hiring a permanent VP of Sales. This is a contract position."],
    
    
    
    ["Chief Revenue Officer", "Hiring a permanent CRO. This is a contract position."],
    ["CRO", "Hiring a permanent Chief Revenue Officer. This is a contract position."],
    ["Head of Sales", "Hiring a permanent, senior Head of Sales. This is a contract position."],
    ["Director of Sales", "This is a contract position. This is a permanent role."],
    ["Director of Sales", "This is a contract position. This permanent role reports to our CEO."],
    
    ["VP of Sales", "This is a contract position. Our benefits include parental leave and medical leave cover for all staff."],
    ["VP of Sales", "This is a contract position. Insurance covering medical leave and dental benefits."],
    ["VP of Sales", "This is a contract position. We offer paid parental leave."],
    ["VP of Sales", "Don't miss this. We are hiring a permanent VP of Sales at a firm that sells part-time CFO services."],
    ["VP of Sales", "Alderbrook Labs sells part-time CFO services. We don't micromanage and are hiring a permanent VP of Sales."],
    ["VP of Sales", "The team has been without a permanent leader. We are hiring a permanent VP of Sales."],
  ]) for (const type of ["Contract / Temporary", "Part Time"]) eq(`whole path, labeled ${type}, a job for good, left out: ${title}, ${text}`, whole(title, text, type), "full-time job");
  /* postings in fresh words, through the whole path. A new refusal needs the posting to say nothing else (reviewer, Dec 2026) */
  const read = (title: string, text: string) => {
    const r = hirebaseRow(hb("l6", title, companyIn(text), "https://jobs.example.com/l6", { job_type: "Contract / Temporary", description: text }), at)!;
    return rowSkip(r) ? "left out" : screenJob(rowJob(r), NOW).role ? "kept" : "screen";
  };
  for (const [name, list, want] of [["for a time", FOR_A_TIME, "kept"], ["a job for good", FOR_GOOD, "left out"], ["unclear", UNCLEAR_GIVEN, "kept"], ["unclear", UNCLEAR_LEFT_OUT, "left out"]] as const)
    for (const [title, text] of list) eq(`${name}, ${want}: ${title}, ${text}`, read(title, text), want);
  eq("a permanent leader is hired too, and anything more is said: it stays", read("VP of Sales", "Hiring a permanent VP of Sales. This is a contract position. Lead our sellers."), "kept");
  eq("no text read says nothing", labelOnly(""), "only its label says contract");
  for (const list of ["Medical, dental and vision coverage", "health, dental, vision and mental health insurance", "health & dental insurance", "Health, dental, and life insurance", "medical dental vision benefits", "healthcare coverage", "vision, insurance"]) eq(`a list of benefits is read: ${list}`, LABEL_PATTERNS.BENEFITS.test(list), true);

  /* a long text never holds up the web process: each pattern's own words, over and over, 20,000 characters, ending in no match */
  const LONG = 20_000;
  const MOST_MS = 200;
  const long = (unit: string) => unit.repeat(Math.ceil(LONG / unit.length)).slice(0, LONG - 3) + " zq";
  const joins = [" ", ", ", ",", "-", ".", " - ", " and ", ", and ", " & ", "/", ". ", ": ", " to "];
  const more = ["30", "$30k", "$165,000", "no", "a-b", "401(k", "<", "<p"];
  const wordsIn = (re: RegExp) => [...new Set([...(re.source.replace(/\\[a-zA-Z]/g, " ").match(/[a-z]{2,}/gi) ?? []), ...more])];
  const slowest = (ws: string[], read: (t: string) => unknown) => {
    let worst = { ms: 0, unit: "" };
    const units = [...joins.flatMap((j) => [...ws.map((w) => w + j), ws.join(j) + j]), ...ws.map((w, i) => `${w}, ${ws[(i + 1) % ws.length]} and 30 - `)];
    for (const unit of units) {
      const t = long(unit);
      const once = () => { const a = performance.now(); read(t); return performance.now() - a; };
      // A busy machine can stall one reading, so a slow one is timed twice more. A slow pattern is slow every time.
      let ms = once();
      if (ms >= MOST_MS) ms = Math.min(ms, once(), once());
      if (ms > worst.ms) worst = { ms, unit };
      if (ms >= MOST_MS) break;
    }
    return worst;
  };
  const quick = (name: string, ws: string[], read: (t: string) => unknown) => {
    const { ms, unit } = slowest(ws, read);
    check(`20,000 characters under ${MOST_MS} ms: ${name}`, ms < MOST_MS, `${Math.round(ms)} ms on ${JSON.stringify(unit.slice(0, 40))}`);
  };
  const eachRead = (re: RegExp) => (t: string) => (re.global ? [...t.matchAll(re)].length : re.test(t));
  eq('"health, " 28 times is read, and says nothing', labelOnly("health, ".repeat(28)), "only its label says contract");
  quick('"health, " to the end', ["health"], labelOnly);
  for (const [name, re] of Object.entries(LABEL_PATTERNS)) quick(name, wordsIn(re), eachRead(re));
  quick("FULL_TIME_TELLS", wordsIn(FULL_TIME_TELLS), eachRead(FULL_TIME_TELLS));
  quick("bodyWork", ["this", "the role is", "fractional", "contract", "seeking a", "independent contractor", "6 month", ...more], (t) => bodyWork(noOpenTag(t)));
  const every = [...new Set(Object.values(LABEL_PATTERNS).flatMap(wordsIn))];
  quick("the whole reading", every, labelOnly);
  quick("from the supplier's text to the list", [...every, "&lt;p", "in"], (t) => {
    const r = hirebaseRow(hb("l2", "VP of Sales", "Juniper Field", "https://jobs.example.com/l2", { job_type: "Contract / Temporary", description: `${says}${t}` }), at)!;
    return rowSkip(r) ?? screenJob(rowJob(r), NOW);
  });

  /* a posting far longer than any real one is cut before it is read, whatever its label */
  const endless = (unit: string, chars: number) => unit.repeat(Math.ceil(chars / unit.length)).slice(0, chars);
  const huge: [string, string][] = [["<", endless("<", 100_000)], ["<script", endless("<script", 400_000)], ["<script and an end", `${endless("<script ", 400_000)}>`], ["&lt;", endless("&lt;", 400_000)], ["<p>", endless("<p>", 400_000)], ["<style>", endless("<style>", 400_000)]];
  const MOST_HUGE_MS = 1_000;
  for (const [name, text] of huge) for (const job_type of ["Contract / Temporary", "Other"]) {
    const once = () => {
      const a = performance.now();
      const r = hirebaseRow(hb("l3", "Interim VP of Sales", "Juniper Field", "https://jobs.example.com/l3", { job_type, description: text }), at)!;
      if (!rowSkip(r)) screenJob(rowJob(r), NOW);
      return performance.now() - a;
    };
    let ms = once();
    if (ms >= MOST_HUGE_MS) ms = Math.min(ms, once(), once());
    check(`${text.length} characters of ${name}, labeled ${job_type}, read under ${MOST_HUGE_MS} ms`, ms < MOST_HUGE_MS, Math.round(ms));
  }
  for (const [name, text] of huge) {
    const once = () => { const a = performance.now(); screenJob({ ...rowJob(hirebaseRow(hb("l4", "Interim VP of Sales", "Juniper Field", "https://jobs.example.com/l4"), at)!), description: text }, NOW); return performance.now() - a; };
    let ms = once();
    if (ms >= MOST_HUGE_MS) ms = Math.min(ms, once(), once());
    check(`  the same from a career page: ${name}`, ms < MOST_HUGE_MS, Math.round(ms));
  }
  eq("a posting's own words are not cut or changed", postingText("<p>Work < 10 hours a week.</p> Pay < $200"), "<p>Work < 10 hours a week.</p> Pay < $200");
  eq("  one too long stops at the limit", postingText("a".repeat(POSTING_CHARS + 5)).length, POSTING_CHARS);
  eq("  and never in the middle of a tag", postingText(`${"a".repeat(POSTING_CHARS - 9)}<a href="https://jobs.example.com/x">`), "a".repeat(POSTING_CHARS - 9));

  /* no text yet: it waits; read once, and a refused one is never bought again */
  const [was, wasTagged] = [[supply, cards] as const, tagged];
  [supply, cards] = [[], []];
  tagged = { "head of": [{ job_key: "w1", title: "Head of Customer Success", employer: { name: "Juniper Field" }, source_url: "https://www.indeed.com/viewjob?jk=w1", posted_at: iso(NOW - DAY), snippet: "This is a contract position." }] };
  const d = mkdtempSync(path.join(tmpdir(), "rn-wide8-"));
  let t = NOW;
  const store = await WideStore.open(d, () => t);
  store.d.firstDone = iso(NOW - DAY);
  let text: string | null = null;
  let bought = 0;
  const f = (async (u: string, init: { body: string }) => {
    if (!/jobs\/job"/.test(init.body)) return firecrawl(u, init as never);
    bought++;
    return new Response(JSON.stringify(text === null ? { error: "busy" } : { data: { alexandria: [{ data: { job_key: "w1", description_text: text } }], creditsCost: 5 } }), { status: text === null ? 429 : 200 });
  }) as unknown as typeof fetch;
  const go = async (days: number) => {
    t = NOW + days * DAY;
    const r = await readWide({ ...base, fetch: f, store, now: t });
    return [r.jobs.indeed.length, r.report.waiting, bought];
  };
  eq("with its text not read yet it waits, and is not given", await go(0), [0, 1, 1]);
  text = "Juniper Field needs a leader. $170K plus equity. Onsite five days a week.";
  eq("  its text says otherwise: it goes", await go(1), [0, 0, 2]);
  eq("  listed again, its text is not bought again", await go(8), [0, 0, 2]);
  rmSync(d, { recursive: true, force: true });
  [[supply, cards], tagged] = [[...was], wasTagged];
}

/* ---------- a career system whose few companies have nothing up ---------- */
{
  const co = (name: string, domain: string) => ({ board: { ats: "smartrecruiters" as const, slug: name.split(" ")[0].toLowerCase() }, company: { name, domain } });
  const two = [co("Alderbrook Labs", "alderbrook.example"), co("Kestrel Bio", "kestrel.example")];
  const none = { status: 200, text: '{"offset":0,"limit":100,"totalFound":0,"content":[]}' };
  const seen = async (f: (u: string) => { status: number; text: string }) => (await collectOpenRoles({ sources: atsSources(two, { fetch: async (u) => f(u) }), now: NOW })).sources.map((x) => [x.fetched, x.empty ?? false, !!x.error]);
  eq("every feed answered with an empty list: none are up", await seen(() => none), [[0, true, false]]);
  eq("  one of them did not answer: not said", await seen((u) => (/kestrel/.test(u) ? { status: 429, text: "" } : none)), [[0, false, false]]);
  eq("  nor when an answer is no list", await seen(() => ({ status: 200, text: "<html>moved</html>" })), [[0, false, true]]);
}

/* ---------- a board that turns Merlin away ---------- */
{
  const d3 = mkdtempSync(path.join(tmpdir(), "rn-wide3-"));
  const store = await WideStore.open(d3, () => NOW);
  const th = throughFirecrawl({ store, off: offBoards(), apiKey: "made-up", fetch: firecrawl });
  asked.length = 0;
  page = { status: 200, text: "<rss>the feed</rss>" };
  eq("outside a scan nothing is bought", [await throughScan("https://board.example/feed", 403), asked.length], [null, 0]);
  await withThrough(th, async () => {
    eq("a refused feed is read through Firecrawl", (await throughScan("https://board.example/feed", 403))?.text, "<rss>the feed</rss>");
    eq("its ordinary read, no disguise of Merlin's own", [asked[0].proxy, Object.keys(asked[0]).sort()], ["auto", ["formats", "maxAge", "proxy", "url"]]);
    const n = asked.length;
    eq("never a page behind a sign-in or payment, a missing one or LinkedIn", [await throughScan("https://board.example/a", 401), await throughScan("https://board.example/b", 402), await throughScan("https://board.example/c", 404), await throughScan("https://board.example/login?next=/d", 403), await throughScan("https://www.linkedin.com/jobs/view/1", 403), asked.length - n], [null, null, null, null, null, 0]);
    page = { status: 200, url: "https://board.example/login", text: "Sign in" };
    eq("one that leads to a sign-in stays unread", await throughScan("https://board.example/e", 403), null);
  });
  eq("counted per board", th.tally["board.example"], { needed: 2, gave: 1, credits: 2 });
  check("and in the same credits", store.d.monthUsed === 2);
  check("the board's own reader comes first where it gives the text", LIBRARY.length === 4 && LIBRARY.some((l) => l.match.test("https://api.lever.co/v0/postings/alderbrook?mode=json")));
  const lever = LIBRARY.find((l) => l.provider === "lever-co")!.feed({ postings: [{ title: "Fractional CFO", hosted_url: "https://jobs.lever.co/alderbrook/1", created_at_ms: NOW, body: { full_text: "Ten hours a week." } }], has_more: false })!;
  eq("its answer reads as the board's own feed", parseFeed({ ats: "lever", slug: "alderbrook" }, JSON.parse(lever), { name: "Alderbrook Labs", domain: "alderbrook.example" })?.map((j) => [j.title, j.url]), [["Fractional CFO", "https://jobs.lever.co/alderbrook/1"]]);

  /* the off switch */
  process.env.RN_JOBS_OFF = "remotive, indeed,lever, board.example";
  const o = offBoards();
  eq("the off switch knows a board by name and by site", [o.source("remotive"), o.source("careers:lever"), o.source("remoteok"), o.link("https://jobs.lever.co/x/1"), o.link("https://www.indeed.com/viewjob?jk=1"), o.link("https://notlever.co.example/x")], [true, true, false, true, true, false]);
  const th2 = throughFirecrawl({ store, off: o, apiKey: "made-up", fetch: firecrawl });
  asked.length = 0;
  await withThrough(th2, async () => eq("a switched-off board is not read through Firecrawl either", [await throughScan("https://board.example/feed", 403), await throughScan("https://api.lever.co/v0/postings/x?mode=json", 403), asked.length], [null, null, 0]));
  let fed = 0;
  const feed = onFeed(async () => (fed++, { status: 200, text: "[]" }));
  await feed("https://api.lever.co/v0/postings/alderbrook?mode=json");
  await discoverOne({ name: "Alderbrook Labs", domain: "alderbrook.example" }, async (u) => (/lever\.co/.test(u) ? (fed++, { status: 200, text: "[]" }) : { status: 404, text: "" }), async () => ({ status: 200, text: '<a href="https://jobs.lever.co/alderbrook">Jobs</a>' }));
  eq("nor its feeds asked for, by link or by guess", [fed, atsKinds().includes("lever")], [0, false]);
  const left = onSources([{ name: "remotive", fetchJobs: async () => [] }, { name: "remoteok", fetchJobs: async () => [{ title: "a", url: "https://jobs.lever.co/x/1" }, { title: "b", url: "https://jobs.example.com/2" }] as never }]);
  eq("a switched-off board's own source goes, and its links from every other", [left.map((x) => x.name), (await left[0].fetchJobs()).map((j) => j.title)], [["remoteok"], ["b"]]);
  const r = await readWide({ ...base, store, now: NOW });
  check("Indeed off: no Indeed search, no Indeed role", !asked.some((x) => /indeed/.test(JSON.stringify(x))) && r.jobs.indeed.length === 0);
  delete process.env.RN_JOBS_OFF;
  rmSync(d3, { recursive: true, force: true });
}

/* ---------- four more job systems ---------- */
{
  const c = { name: "Alderbrook Labs", domain: "alderbrook.example" };
  eq("links name the board", ["https://alderbrook.applytojob.com/apply/x", "https://alderbrook.pinpointhq.com/en/postings/1", "https://alderbrook.bamboohr.com/careers/12", "https://ats.rippling.com/en-US/alderbrook/jobs/1", "https://ats.rippling.com/alderbrook/jobs"].map((u) => boardFromUrl(u)?.ats), ["jazzhr", "pinpoint", "bamboohr", "rippling", "rippling"]);
  const jazz = `<?xml version="1.0"?><jobs><company><![CDATA[Alderbrook Labs]]></company><job><id><![CDATA[job_20261201101500_AB]]></id><status><![CDATA[Open]]></status><title><![CDATA[Fractional CFO]]></title><url><![CDATA[https://alderbrook.applytojob.com/apply/AB/Fractional-CFO]]></url><city><![CDATA[Denver]]></city><state><![CDATA[CO]]></state><description><![CDATA[<p>Ten hours a week.</p>]]></description><type><![CDATA[Contracted]]></type></job><job><status>Closed</status><title>Interim COO</title><url>https://alderbrook.applytojob.com/apply/CD</url></job></jobs>`;
  const b = { ats: "jazzhr" as const, slug: "alderbrook" };
  eq("JazzHR: open postings with their day", parseFeed(b, feedBody(b, jazz), c)?.map((j) => [j.title, j.postedAt?.slice(0, 10), j.location]), [["Fractional CFO", "2026-12-01", "Denver, CO"]]);
  eq("a guessed JazzHR board counts by the company's whole name only", [await checkGuess(b, c, async () => ({ status: 200, text: jazz })), await checkGuess(b, { name: "Alderbrook Foods", domain: "alderbrookfoods.example" }, async () => ({ status: 200, text: jazz }))], ["yes", "no"]);
  eq("Pinpoint", parseFeed({ ats: "pinpoint", slug: "a" }, { data: [{ title: "Interim COO", url: "https://a.pinpointhq.com/p/1", description: "x", location: { city: "Austin" } }] }, c)?.map((j) => [j.title, j.location]), [["Interim COO", "Austin"]]);
  eq("BambooHR", parseFeed({ ats: "bamboohr", slug: "a" }, { result: [{ id: "7", jobOpeningName: "Fractional CTO", location: {} , isRemote: true }] }, c)?.map((j) => [j.url, j.location]), [["https://a.bamboohr.com/careers/7", "Remote"]]);
  eq("Rippling: a job in two places is one", parseFeed({ ats: "rippling", slug: "a" }, { items: [{ id: "1", name: "Fractional CMO", url: "https://ats.rippling.com/a/jobs/1" }, { id: "1", name: "Fractional CMO", url: "https://ats.rippling.com/a/jobs/1" }] }, c)?.length, 1);
  const read = async () => (await atsSources([{ board: b, company: c }], { fetch: async () => ({ status: 200, text: jazz }) })).map((x) => x.name);
  const wide = await read();
  off();
  eq("read with the switch on, and not with it off", [wide, await read()], [["careers:jazzhr"], []]);
  on();
}

/* ---------- what is stored, and what a member is told ---------- */
{
  const t = await import("../lib/table");
  const role = (company: string, title: string, over: object = {}) => ({ key: `${company.toLowerCase()}::${title.toLowerCase()}`, company, domain: null, title, function: "Finance", type: "Fractional", url: `https://jobs.example.com/${encodeURIComponent(company)}`, source: "hirebase", postedAt: iso(NOW - DAY), rate: null, hoursPerWeek: null, ...over });
  const src = [{ source: "hirebase", fetched: 9, matched: 9 }, { source: "indeed", fetched: 9, matched: 9 }];
  await t.applyScan({ roles: [role("Larkfield Energy", "Fractional CFO", { backlog: true, sources: ["hirebase", "indeed"] }), role("Millbrook AI", "Fractional Controller")], sources: src } as never, iso(NOW - 1000));
  const tracks = () => Object.values(JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")).scan.roles) as { url: string; sources?: string[]; backlog?: true }[];
  const at = (n: string) => tracks().find((r) => r.url.includes(n))!;
  eq("every source is kept on the role", at("Larkfield").sources, ["hirebase", "indeed"]);
  const v = await t.buildView("tok-vera");
  const seats = (n: string) => v.companies.find((x) => x.name === n)?.engagements ?? [];
  check("no member's view names a source", !/hirebase|"sources"/i.test(JSON.stringify(seats("Larkfield Energy"))));
  const { newThisWeek } = await import("../app/post/model");
  eq("an older find is open, and not new this week; a new one is", [seats("Larkfield Energy").length, newThisWeek(seats("Larkfield Energy")[0], NOW), newThisWeek(seats("Millbrook AI")[0], NOW)], [1, false, true]);
  eq("Today counts only the new one", (await t.todayCounts("tok-vera", iso(NOW - DAY), null))?.roles, 1);
  {
    const { freshCount } = await import("../app/post/place");
    const { movedSince } = await import("../lib/earlier");
    const co = (n: string) => v.companies.find((x) => x.name === n)!;
    const row = (n: string) => ({ i: { c: co(n), engs: co(n).engagements } }) as never;
    const day = iso(NOW - DAY);
    eq("a saved view's new since your last visit: the new role's company, never the older find's", [freshCount([row("Larkfield Energy")], day), freshCount([row("Millbrook AI")], day), movedSince(co("Larkfield Energy"), day), movedSince(co("Millbrook AI"), day)], [0, 1, false, true]);
  }
  // Indeed did not answer: what it said before stands. Then it answered without the role: it is no longer a source.
  await t.applyScan({ roles: [role("Larkfield Energy", "Fractional CFO")], sources: [src[0], { source: "indeed", fetched: 0, matched: 0, error: "down" }] } as never, iso(NOW));
  eq("a source that did not answer is kept", at("Larkfield").sources, ["hirebase", "indeed"]);
  process.env.RN_JOBS_OFF = "hirebase,indeed";
  const w = await t.buildView("tok-vera");
  eq("every source switched off: the role is shown nowhere on its company", w.companies.find((x) => x.name === "Larkfield Energy")?.engagements.length ?? 0, 0);
  delete process.env.RN_JOBS_OFF;
  await t.applyScan({ roles: [role("Larkfield Energy", "Fractional CFO")], sources: src } as never, iso(NOW + 1000));
  check("a source that answered without it is dropped", at("Larkfield").sources === undefined, at("Larkfield").sources);
  check("the first large run is not cut at the usual cap", WIDE_NEW_ROLES > 200);
}

/* ---------- an old board's page outlives the job ---------- */
{
  const t = await import("../lib/table");
  const { dedupeRoles } = await import("../lib/scan/collect");
  const T0 = NOW - 9 * DAY;
  const copy = (source: string, url: string) => ({ key: url, company: "Pinecrest Labs", domain: "pinecrest.example", title: "Fractional CFO", function: "Finance", type: "Fractional", url, source, postedAt: iso(T0 - DAY), rate: null, hoursPerWeek: null }) as never;
  const own = copy("careers:greenhouse", "https://boards.greenhouse.io/pinecrest/jobs/1");
  const board = copy("remotive", "https://remotive.com/pinecrest-1");
  const scan = (roles: never[], day: number, down = false) =>
    t.applyScan({ roles, sources: [{ source: "careers:greenhouse", fetched: 9, matched: 9 }, down ? { source: "remotive", fetched: 0, matched: 0, error: "down" } : { source: "remotive", fetched: 9, matched: 9 }] } as never, iso(T0 + day * DAY));
  /** The company's own page is gone; the other board still shows its copy. */
  const look = async (day: number) => (await t.checkOpenPostings({ now: iso(T0 + day * DAY), fetch: async (url: string) => (url.includes("greenhouse") ? { status: 404, url, text: "" } : { status: 200, url, text: "<p>Apply now</p>" }) })).closed;
  const both = dedupeRoles([own, board]) as never[];
  await scan(both, 0);
  await scan([own], 1, true);
  eq("a board that did not answer: its link still counts, and the role stays", [await look(2), await look(3)], [0, 0]);
  await scan([own], 4);
  eq("a board that dropped it: its page no longer keeps the role open, which closes on the second day its own is down", [await look(5), await look(6)], [0, 1]);
  await scan(both, 7);
  eq("both list it again: open, and either page keeps it so", [await look(8), await look(9)], [0, 0]);
  const got = (await t.buildView("tok-vera")).companies.find((x) => x.name === "Pinecrest Labs")!.engagements;
  check("  the same role all along", got.length === 1 && !got[0].closedAt, got.length);
}

/* ---------- its page is gone, and the supplier with no link to share still lists it ---------- */
{
  const t = await import("../lib/table");
  const T0 = NOW - 8 * DAY;
  const day = (n: number) => iso(T0 + n * DAY);
  const at = "https://jobs.example.com/larkfield/cfo";
  const linked = { key: "larkfield energy::fractional cfo", company: "Larkfield Energy", domain: "larkfield.example", title: "Fractional CFO", function: "Finance", type: "Fractional", url: at, source: "remotive", postedAt: day(-1), rate: null, hoursPerWeek: null };
  const bare = (confirmed: string) => ({ ...linked, url: "", hiddenUrl: "https://www.linkedin.com/jobs/view/31", confirmedAt: confirmed, source: "hirebase" });
  const src = [{ source: "remotive", fetched: 9, matched: 9 }, { source: "hirebase", fetched: 9, matched: 9 }];
  const scan = (role: object, n: number) => t.applyScan({ roles: [role], sources: src } as never, day(n));
  const asks: string[] = [];
  const look = async (n: number) => (await t.checkOpenPostings({ now: day(n), fetch: async (url: string) => (asks.push(url), { status: url.includes("larkfield") ? 404 : 200, url, text: "<p>Apply now</p>" }) })).closed;
  const eng = async () => (await t.buildView("tok-vera")).companies.find((x) => x.name === "Larkfield Energy")!.engagements[0];
  await scan(linked, 0);
  await scan(bare(day(0.5)), 1);
  await look(2);
  await look(3);
  check("its own page is gone: closed", !!(await eng()).closedAt);
  await scan(bare(day(2)), 4);
  check("the supplier's word from before that does not open it again", !!(await eng()).closedAt);
  await scan(bare(day(4.5)), 5);
  const e = await eng();
  const track = () => (Object.values(JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")).scan.roles) as { hiddenUrl?: string; url: string; oldUrls?: string[] }[]).find((x) => /view\/31$/.test(x.hiddenUrl ?? ""))!;
  check("its word from after does: open, with no link", !e.closedAt && e.noLink === true, e);
  await new Promise((r) => setTimeout(r, 300));
  eq("  the dead link is kept aside, to know the role by", [track().url, track().oldUrls], ["", ["jobs.example.com/larkfield/cfo"]]);
  asks.length = 0;
  eq("  and never read again, so no scan closes it for that", [await look(6), await look(7), asks.filter((x) => x.includes("larkfield")).length, !(await eng()).closedAt], [0, 0, 0, true]);
  await scan(linked, 7.5);
  const back = await eng();
  check("  its link back on the board: the same role, with it", !back.closedAt && !back.noLink && track().url === "jobs.example.com/larkfield/cfo" && !track().oldUrls, track());
}

/* ---------- a job system read for the first time, whose postings say no day ---------- */
{
  const job = { id: 7, jobOpeningName: "Fractional CFO", location: { city: "Austin", state: "Texas" } };
  const feed = async () => ({ status: 200, text: JSON.stringify({ result: [job] }) });
  const read = async (firstRead: boolean) => atsSources([{ board: { ats: "bamboohr", slug: "larkfield" }, company: { name: "Larkfield Energy", domain: "larkfield.example" } }], { fetch: feed, firstRead: () => firstRead })[0].fetchJobs();
  on();
  const [one, two] = [await read(true), await read(false)];
  eq("its first read is older finds, never told as new; what it lists later is new", [screenJob(one[0], NOW).role?.backlog, screenJob(two[0], NOW).role?.backlog], [true, undefined]);
  off();
}

/* ---------- a role with no link, on file and in front of a member ---------- */
{
  const { askLine: ask1 } = await import("../lib/noLink");
  const askWords = (c: { engagements: object[] }) => ask1(c.engagements[0] as never, c as never);
  const t = await import("../lib/table");
  const HIDDEN = "https://www.linkedin.com/jobs/view/4";
  const src = [{ source: "hirebase", fetched: 9, matched: 9 }];
  const bare = (over: object = {}) => ({ key: "coppervale health::fractional cfo", company: "Coppervale Health", domain: "coppervale.example", title: "Fractional CFO", function: "Finance", type: "Fractional", url: "", hiddenUrl: HIDDEN, confirmedAt: iso(NOW - DAY), source: "hirebase", postedAt: iso(NOW - DAY), rate: null, hoursPerWeek: null, ...over });
  const others = [{ ...bare(), key: "birchwell software::fractional controller", company: "Birchwell Software", domain: "birchwell.example", title: "Fractional Controller", url: "https://jobs.example.com/birchwell", hiddenUrl: undefined, confirmedAt: undefined }];
  await t.applyScan({ roles: [bare(), ...others], sources: src } as never, iso(NOW + 2000));
  const track = () => (Object.values(JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")).scan.roles) as { hiddenUrl?: string; url: string; engagementId: string; lastSeen: string; closedAt?: string | null }[]).filter((x) => HIDDEN.endsWith(x.hiddenUrl ?? "none"));
  eq("one role on file, its address kept on the server", track().map((x) => [x.url, x.hiddenUrl]), [["", "linkedin.com/jobs/view/4"]]);
  const see = async () => {
    const v = await t.buildView("tok-vera");
    return { v, co: v.companies.find((x) => x.name === "Coppervale Health")! };
  };
  let { v, co } = await see();
  const e = co.engagements[0];
  check("open like any other role, and marked as having no link", e.noLink === true && e.cells.posting?.s === "empty" && !e.closedAt, e);
  check("nothing sent to a member's browser names the site or its address", !/linkedin\.com|hiddenUrl|confirmedAt|view\/4/i.test(JSON.stringify(v)) && !/linkedin/i.test(JSON.stringify(co.engagements)));
  const { openRoleNow } = await import("../lib/openNow");
  check("it counts as open now", openRoleNow(e, NOW));
  const { hiringPage } = await import("../lib/hiringNow");
  const { NO_ASK } = await import("../app/post/hiring/hireList");
  const page = JSON.stringify(await hiringPage("tok-vera", NO_ASK));
  check("Hiring now marks it and names nothing", /"noLink":true/.test(page) && !/linkedin|hiddenUrl/i.test(page), page.slice(0, 300));

  const M = await import("../lib/moves");
  const me = { id: "m1", name: "Vera Tran", title: "Fractional CFO", function: "Finance", icp: null } as never;
  const mv = M.buildMove(co, { id: co.id, kinds: ["role"], lines: [`Open role: ${e.id}`] } as never, undefined, me);
  const POSTING = /\bposting|\bapply\b|linkedin/i;
  check("the move asks about the role, and promises no posting", mv.title === "Ask about the open role" && mv.do === "reply" && !POSTING.test(`${mv.title} ${mv.line} ${mv.why}`), [mv.title, mv.line, mv.why]);
  const O = await import("../lib/opportunity");
  const next = O.nextOf({ way: { kind: "role", title: "Fractional CFO", noLink: true }, name: "Coppervale Health", c: co } as never);
  check("the next step too", next.label === "Ask about the role" && !POSTING.test(`${next.head} ${next.label}`), next);
  const CM = await import("../app/post/crystal/crystalModel");
  const cm = CM.moveOf({ kinds: ["role"], band: "High" } as never, { paths: 0, knows: false, holder: null, held: false, open: true, noLink: true });
  check("Crystal Ball too", !POSTING.test(JSON.stringify(cm)) && !POSTING.test(CM.sourcesLine([{ kind: "role" }], true)), cm);
  const { rolesOf } = await import("../lib/read/theRead");
  eq("the company page's line has no link and says so", rolesOf(co as never, "Finance").map((r) => [r.url, r.noLink]), [[null, true]]);
  const { spendWhat, COMPANY_WHAT } = await import("../app/post/ui");
  check("opening its company promises no job posting", !POSTING.test(spendWhat({ entity: "company", id: co.id, field: "identity" }, true)) && POSTING.test(COMPANY_WHAT));
  const { alertFor } = await import("../lib/notify/format");
  const al = JSON.stringify(alertFor([{ kind: "roles", at: iso(NOW), function: "Finance", total: 1, mine: 1, alerts: [], roles: [{ companyId: co.id, label: "Finance", about: { name: null, function: "Finance", industry: null, employees: null, revenue: null, place: null, noLink: true } }] }] as never, "https://merlin.example"));
  check("nor does the alert", !POSTING.test(al), al);

  // Never charged for a link that is not there.
  Object.assign(process.env, { RN_BILLING: "1", RN_STARTER_CREDITS: "25", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_PRICE_MONTH: "p_m", STRIPE_PRICE_YEAR: "p_y" });
  {
    const free = async () => t.buildView("tok-renee");
    const f0 = await free();
    const locked = f0.companies.find((x) => x.id === co.id)!;
    const { noPostingHere } = await import("../app/post/model");
    check("on Free the company is locked, and its words promise no job posting", f0.me.plan?.name === "free" && !!locked.hidden && noPostingHere({ engs: locked.engagements } as never) && !/linkedin\.com|hiddenUrl/i.test(JSON.stringify(f0)), [f0.me.plan?.name, locked.hidden]);
    await t.perform("tok-renee", { type: "unlock", entity: "company", id: co.id, field: "identity" } as never);
    const f1 = await free();
    const role1 = f1.companies.find((x) => x.id === co.id)!.engagements[0];
    check("opened, the role shows with no link and no lock where one would stand", role1.noLink === true && role1.cells.posting?.s === "empty", role1.cells.posting);
    for (const field of ["posting", "rate", "hours"]) await t.perform("tok-renee", { type: "unlock", entity: "engagement", id: role1.id, field } as never).catch(() => null);
    eq("a Free member pays for the company and never for its missing link", [f0.me.credits - f1.me.credits, (await free()).me.credits], [3, f1.me.credits]);
  }
  // Who to ask: the company about its own role, the recruiter about a client's.
  {
    const { ASK_COMPANY, ASK_RECRUITER, NO_LINK, askLine } = await import("../lib/noLink");
    eq("the words where a link would stand", [ASK_COMPANY, ASK_RECRUITER, NO_LINK], ["Ask the company about this role", "Ask the recruiter about this role", "No link to share"]);
    const seen = { name: "Copperleaf Talent" };
    eq("a recruiter the member sees is named; at a locked company never; a company, a fractional firm or a network is no recruiter", [
      askLine({ kind: "via", through: "Copperleaf Talent" }, seen), askLine({ kind: "staffing" }, seen), askLine({ kind: "via" }, { ...seen, hidden: true }), askLine({ kind: "via" }, { name: "x", hidden: true, shownName: "Copperleaf Talent" }),
      askLine({}, { name: "Coppervale Health" }), askLine({ kind: "firm" }, seen), askLine({ kind: "network" }, seen),
    ], ["Ask Copperleaf Talent about this role", "Ask Copperleaf Talent about this role", ASK_RECRUITER, "Ask Copperleaf Talent about this role", ASK_COMPANY, ASK_COMPANY, ASK_COMPANY]);
  }

  // RN_JOBS_OFF=linkedin.com: the board asked us to stop. Two roles found there, one at the company and one through a recruiter.
  {
    const own = { ...bare(), key: "kestrel bio::fractional cfo, lab division", company: "Kestrel Bio", domain: "kestrel.example", title: "Fractional CFO, Lab Division", hiddenUrl: "https://www.linkedin.com/jobs/view/21" };
    const via = { ...bare(), key: "copperleaf talent::interim cfo, robotics client", company: "Copperleaf Talent", domain: "copperleaf.example", title: "Interim CFO, Robotics Client", type: "Interim", hiddenUrl: "https://www.linkedin.com/jobs/view/22", kind: "via", poster: "staffing", kindWhy: "The posting says it is on behalf of a client" };
    await t.applyScan({ roles: [bare(), own, via, ...others], sources: src } as never, iso(NOW + 2500));
    const now0 = (await t.buildView("tok-vera")).companies;
    const two = ["Kestrel Bio", "Copperleaf Talent"].map((n) => now0.find((x) => x.name === n)!);
    /** Every place, as a server just started reads it: the switch is a setting, so it comes with a restart. */
    const everywhere = (): Look => {
      // Its own copy of the files: two servers never write one folder.
      const copy = mkdtempSync(path.join(tmpdir(), "rn-wide-look-"));
      cpSync(dir, copy, { recursive: true });
      const r = spawnSync(process.execPath, [...process.execArgv, import.meta.filename, "--look", JSON.stringify({ cos: two.map((x) => x.id), roles: two.map((x) => [x.engagements[0].id, x.engagements[0].cells.role]) })], { env: { ...process.env, RN_DATA_DIR: copy }, encoding: "utf8", maxBuffer: 1 << 26 });
      rmSync(copy, { recursive: true, force: true });
      const line = r.stdout.split("\n").find((x) => x.startsWith("LOOK "));
      if (!line) throw new Error(`${r.stdout}\n${r.stderr}`.slice(-1500));
      return JSON.parse(line.slice(5));
    };
    const a = everywhere();
    if (process.env.WIDE_SAY) console.log(JSON.stringify(a.shows), a.today);
    eq("the recruiter's role is through them, and asked of them by name", [two[1].engagements[0].kind, askWords(two[1])], ["via", "Ask Copperleaf Talent about this role"]);
    eq("Hiring now says who to ask", [...a.asks].sort(), ["Ask Copperleaf Talent about this role", "Ask the company about this role"]);
    const lockedAt = (await t.buildView("tok-renee")).companies.find((x) => x.id === two[1].id)!;
    check("a Free member's locked recruiter is never named by it", !!lockedAt.hidden && askWords(lockedAt) === "Ask the recruiter about this role" && !/Copperleaf/.test(JSON.stringify(lockedAt)), askWords(lockedAt));
    const { rolesOf: linesOf } = await import("../lib/read/theRead");
    eq("the company page's line asks the company", linesOf(two[0] as never, "Finance").map((x) => x.ask), ["Ask the company about this role"]);
    check("before: the pages, the email and the connector show both roles", ["the table and every company page", "a Free member's table", "Hiring now", "the weekly email", "list_open_roles"].every((k) => a.shows[k].every(Boolean)) && a.shows["get_company 1"][0] && a.shows["get_company 2"][1] && a.shows["find_clients"][0] && a.shows["Crystal Ball"][0], a.shows);

    // A recruiter is never read as hiring for itself, whatever RN_SITE_FACTS holds.
    const says = (id: string, facts: string): Record<string, unknown> => {
      const copy = mkdtempSync(path.join(tmpdir(), "rn-wide-says-"));
      cpSync(dir, copy, { recursive: true });
      const r = spawnSync(process.execPath, [...process.execArgv, import.meta.filename, "--says", id], { env: { ...process.env, RN_DATA_DIR: copy, RN_SITE_FACTS: facts, RN_ADMIN_EMAILS: "" }, encoding: "utf8", maxBuffer: 1 << 26 });
      rmSync(copy, { recursive: true, force: true });
      const line = r.stdout.split("\n").find((x) => x.startsWith("SAYS "));
      if (!line) throw new Error(`${r.stdout}\n${r.stderr}`.slice(-2500));
      return JSON.parse(line.slice(5));
    };
    for (const facts of ["", "place,size,people", "place,size,people,pay"]) {
      const at = `RN_SITE_FACTS=${facts || "(none)"}: `;
      const x = says(two[1].id, facts);
      if (process.env.WIDE_SAY) console.log(JSON.stringify(x, null, 1));
      const why = String(x.why);
      check(`${at}Why now says the recruiter lists it for a client`, why.includes("Copperleaf Talent lists an Interim CFO, Robotics Client role for a client.") && why.includes("Ask Copperleaf Talent about this role") && !/is hiring|posted a new role/.test(why), why);
      const read = x.read as (string | null)[];
      check(`${at}the read, the likely need and Home's line know of no role of theirs`, read[1] === null && read[2] === "none" && read[3] === null && !/hiring|posted|CFO/i.test(`${read[0]} ${read[4]}`), read);
      eq(`${at}no score, no signal, no need and no "who hires for it" counts it`, x.hiring, [0, null, false, null, "Sales"]);
      eq(`${at}Crystal Ball, today's moves and find_clients leave the recruiter out`, [x.ball, x.moves, x.find], [false, false, false]);
      const notes = (x.note as string[]).concat(String(x.draft));
      check(`${at}a drafted note asks about the role they list, never "your role"`, notes.length > 1 && notes.every((n) => /you list/.test(n) && !/your (?:interim|fractional) CFO|while you hire|you posted|you're hiring/i.test(n)), notes);
      check(`${at}the weekly email says through whom`, /Through Copperleaf Talent, for a client/.test(String(x.weekly)) && !/^- .*\. Copperleaf Talent/m.test(String(x.weekly)), x.weekly);
      check(`${at}the other weekly email says it is a recruiter's, for a client`, /Through a recruiter, for a client/.test(String(x.digest)) && !/Copperleaf/.test(String(x.digest)), x.digest);
      eq(`${at}list_open_roles and get_company say it is no hire of theirs`, [x.listed, x.seat], [[[false, "Through Copperleaf Talent"]], [true, "a client, never this company's own hire"]]);
      const prep = (x.prep as string[]).join(" ");
      check(`${at}prep_meeting asks about the client`, /^You list an Interim CFO, Robotics Client role for a client\./.test((x.prep as string[])[0]) && !/You have an open/.test(prep), prep);
    }
    {
      // The company next to it, hiring for itself, reads as it always did.
      const x = says(two[0].id, "place,size,people");
      const read = x.read as (string | null)[];
      check("a company's own role still reads as its own", String(x.why).startsWith("Why now Kestrel Bio is hiring a Fractional CFO, Lab Division.") && read[2] === "fractional" && /posted a Fractional CFO/.test(read[0]!) && (x.hiring as unknown[])[2] === true && x.find === true && x.ball === true, x);
      const { leadSeatWords } = await import("../lib/peers");
      eq("a passed lead", [leadSeatWords("Finance", "a client"), leadSeatWords("Finance", null)], ["Listing a fractional Finance role for a client", "Hiring a fractional Finance leader now"]);
      const { listsLine, forWhom } = await import("../lib/oppKind");
      eq("who a role is for, by its kind", (["direct", "fulltime", "via", "staffing", "firm", "network", "marketplace"] as const).map((k) => forWhom(k)), [null, null, "a client", "a client", "another company", "another company", "another company"]);
      eq("the owner's own words", [listsLine("Copperleaf Talent", "Interim CFO", "a client"), listsLine("This company", "Fractional Finance role", "a client")], ["Copperleaf Talent lists an Interim CFO role for a client.", "This company lists a Fractional Finance role for a client."]);
      check("a workflow's Open roles are the company's own", !/openRoleNow/.test(readFileSync("lib/workflows/graphRun.ts", "utf8")));
    }

    process.env.RN_JOBS_OFF = "linkedin.com";
    const b = everywhere();
    eq("linkedin.com switched off: neither role on any page, in any email or in any connector answer", Object.entries(b.shows).filter(([, x]) => x.some(Boolean)).map(([k]) => k), []);
    check("nor counted on Today", b.today < a.today, [a.today, b.today]);
    check("a role with its own link stays", b.other === 1);
    // A scan while it is off adds nothing from it, and drops nothing on file.
    await t.applyScan({ roles: [...others], sources: [{ source: "hirebase", fetched: 0, matched: 0, error: "off" }] } as never, iso(NOW + 2600));
    delete process.env.RN_JOBS_OFF;
    const c = everywhere();
    eq("switched back on: every place shows what it did before", [c.shows, c.today], [a.shows, a.today]);
  }
  // A real link turns up: the same role, now with its link.
  const id = track()[0].engagementId;
  await t.applyScan({ roles: [bare({ url: "https://jobs.example.com/coppervale/cfo", confirmedAt: undefined }), ...others], sources: src } as never, iso(NOW + 3000));
  ({ v, co } = await see());
  check("a copy with a link: it takes its place on the same role", track().length === 1 && track()[0].engagementId === id && co.engagements.length === 1 && !co.engagements[0].noLink && co.engagements[0].cells.posting?.s !== "empty", co.engagements);

  // Nothing confirms it for 30 days.
  const lone = { ...bare(), key: "norwood dental::fractional cfo", company: "Norwood Dental", domain: "norwood.example", hiddenUrl: "https://www.linkedin.com/jobs/view/9" };
  await t.applyScan({ roles: [lone, bare({ url: "https://jobs.example.com/coppervale/cfo" }), ...others], sources: src } as never, iso(NOW + 4000));
  const open = async () => !(await t.buildView("tok-vera")).companies.find((x) => x.name === "Norwood Dental")!.engagements[0].closedAt;
  await t.closeUnconfirmed(iso(NOW + 28 * DAY));
  const before = await open();
  const n = await t.closeUnconfirmed(iso(NOW + 30 * DAY));
  eq("it stays open within 30 days of its last yes, then closes (with the two above, last said the same day)", [before, n.closed, await open()], [true, 3, false]);
}

rmSync(dir, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
