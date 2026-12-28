/**
 * The wider job search (RN_JOBS_WIDE=1, lib/scan/run.ts) and each board's off switch (RN_JOBS_OFF): what gets in, what is
 * never shown, what it may spend, and what a member is told. In process, on made-up companies and a made-up Firecrawl.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-wide-"));
writeFileSync(
  path.join(dir, "seed.json"),
  JSON.stringify({
    builtAt: iso(NOW - 30 * DAY),
    members: [{ id: "m1", name: "Vera Tran", email: "vera@example.com", title: "Fractional CFO", token: "tok-vera" }],
    companies: [{ id: "c1", fields: { name: "Juniper Field", website: "juniperfield.example" } }],
    engagements: [],
    contacts: [],
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: "vera@example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1" });
for (const k of ["RN_JOBS_WIDE", "RN_JOBS_OFF", "FIRECRAWL_API_KEY", "RESEND_API_KEY", "RN_EMAIL_FROM"]) delete process.env[k];

const { abroad, benchCue, booksTitle, clientCue, directHire, fieldRep, fullTimeCue, jobsWide, namedByItself, namedEmployer, offBoards, otherEmployer, ownSeat, wideScreen } = await import("../lib/scan/wide");
const { WideStore, wideFile, WIDE_DAY_CAP, WIDE_FIRST_CAP, WIDE_MONTH_CAP } = await import("../lib/scan/wideStore");
const { readWide, rowJob } = await import("../lib/scan/sources/wide");
const { LIBRARY, throughFirecrawl, throughScan, withThrough } = await import("../lib/scan/through");
const { collectOpenRoles, screenJob } = await import("../lib/scan/collect");
const { atsKinds, atsSources, boardFromUrl, checkGuess, discoverOne, feedBody, parseFeed } = await import("../lib/scan/sources/ats");
const { onFeed, onSources, wideRun, WIDE_NEW_ROLES } = await import("../lib/scan/run");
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

/* ---------- a made-up Firecrawl ---------- */
on();
type Job = Record<string, unknown>;
const hb = (id: string, job_title: string, company_name: string, application_link: string, over: Job = {}): Job => ({ _id: id, job_title, company_name, application_link, date_posted: iso(NOW - 2 * DAY), description: `${company_name} is hiring a ${job_title} to lead the work ten hours a week on contract, reporting to the CEO.`, ...over });
let supply: Job[] = [];
let cards: Job[] = [];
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
    const all = supply.filter((j) => (/interim/i.test(String(j.job_title)) ? "Interim" : "Fractional") === (o.job_titles[0] === "Fractional" ? "Fractional" : "Interim") && !gone.has(String(j._id)) && NOW - Date.parse(String(j.date_posted)) <= o.days_ago * DAY);
    d = { jobs: all.slice((o.page - 1) * o.limit, o.page * o.limit), total_pages: Math.max(1, Math.ceil(all.length / o.limit)) };
    creditsCost = (d.jobs as Job[]).length * 4;
  } else if (capability === "jobs/search") d = { jobs: o.title === "fractional" ? cards : [] };
  else if (capability === "jobs/job") d = { job_key: o.job_key, expired: false, description_text: "Dunmere Freight is hiring a part-time leader for its own finance team, ten hours a week on contract." };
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
  eq("the same role's link elsewhere takes its place; with none it is left out and counted", [r.report.linkedin.twin, r.report.linkedin.left], [1, 1]);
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
  check("a role known only by LinkedIn's link costs nothing more", !asked.some((x) => /lookup/.test(JSON.stringify(x)) && /linkedin/.test(JSON.stringify(x))));
  check("a posting the supplier says is gone leaves", !r.jobs.hirebase.some((j) => j.company === "Alderbrook Labs"));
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
  const { openRoleNow } = await import("../lib/openNow");
  const w = await t.buildView("tok-vera");
  check("every source switched off: the role is not shown as open", !openRoleNow(w.companies.find((x) => x.name === "Larkfield Energy")!.engagements[0], NOW));
  delete process.env.RN_JOBS_OFF;
  await t.applyScan({ roles: [role("Larkfield Energy", "Fractional CFO")], sources: src } as never, iso(NOW + 1000));
  check("a source that answered without it is dropped", at("Larkfield").sources === undefined, at("Larkfield").sources);
  check("the first large run is not cut at the usual cap", WIDE_NEW_ROLES > 200);
}

rmSync(dir, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
