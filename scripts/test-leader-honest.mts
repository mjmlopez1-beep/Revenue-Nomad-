/**
 * Checks that who leads a function is read honestly (owner, Dec 17, 2026: a company's read said it had no operations
 * leader, while its leadership page lists a Vice President of Operations; and "Leader left" and "No leader found" sat on
 * the same spot of its timeline, both "3 weeks ago").
 *
 * The cause: a site builder's leadership page carries about 750 KB of script before its first name, and the reader took
 * only the first 512 KB of a page. It read nobody, yet counted the page as a team page read (by its address), so the
 * read said "No operations leader found", and a leader on file from an earlier read was logged as having left.
 *
 *   reading     a page shaped like that one (made-up names) is read in full and its VP of Operations found; the first
 *               512 KB of it finds nobody; a page at a team address with nobody readable is a miss, never "none"; the
 *               leadership addresses tried (/leadership, /team, /our-team, /management, /about, /about-us) and nav links;
 *               VP, Vice President, SVP, Head of, Director of and Chief X Officer for every function
 *   honest      one read listing nobody: "No operations leader listed on <page> when Merlin read it on <day>", One read,
 *               never "left", never "has no operations leader"; a page that could not be read says so
 *   left        a leader seen on a read, then missing from a later read of the same page: one departure with both days;
 *               a read cut short in between changes nothing; an old departure without the earlier sighting never shows;
 *               an older reader's team read with nobody on it is no "none"
 *   timeline    one read is one marker: a departure and the state it implies are not drawn twice; both when both are
 *               real, as an event (dot) and a state (square), spread apart; each says what and when
 *
 * A mock server on $HONEST_PORT and a made-up seed in a temporary folder: nothing leaves the machine.
 *
 *   HONEST_PORT=4958 npx tsx scripts/test-leader-honest.mts
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PORT = Number(process.env.HONEST_PORT || process.env.LEADERS_PORT || 4958);
const dir = mkdtempSync(path.join(tmpdir(), "rn-honest-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();

const seed = {
  builtAt: iso(t0 - 200 * DAY),
  members: [{ id: "m1", name: "Olive Opsworth", email: "olive@example.com", title: "Fractional COO", token: "tok-olive" }],
  companies: [
    { id: "c_ops", fields: { name: "Brindlecove Services", website: "brindle.test", industry: "IT Services and IT Consulting", employees: "201–500", revenue: "$20M–$100M", hq: "Dallas, TX" } },
    { id: "c_old", fields: { name: "Oldfield Repair", website: "oldfield.test", industry: "IT Services and IT Consulting", employees: "201–500", revenue: "$20M–$100M", hq: "Austin, TX" } },
    ...["c_late", "c_two", "c_off"].map((id) => ({ id, fields: { name: id === "c_late" ? "Fernhill Data" : id === "c_two" ? "Halcyon Freight" : "Wrenfold Labs", website: `${id.slice(2)}.test`, industry: "SaaS", employees: "51\u2013200", revenue: "$5M\u2013$20M", hq: "Dallas, TX" } })),
  ],
  engagements: [],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: { m1: iso(t0 - DAY) }, profiles: { m1: { function: "Operations", onboarded: true } } }));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "honest-test" });
for (const k of ["RN_LEADERS", "RN_ABOUT", "RN_SCAN_TEST", "RN_ABOUT_TEST_PORT", "RESEND_API_KEY", "RN_REQUIRE_SEED", "RN_RADAR"]) delete process.env[k];

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 900)}`}`);
}

const { classifyTitle, extractLeaders, linksOf } = await import("../lib/leaders/extract");
const { leadersOne, GUESSES } = await import("../lib/leaders/run");
const types = await import("../lib/leaders/types");
const { MAX_BYTES } = await import("../lib/about/fetch");
const { leaderStatus } = await import("../lib/read/leaderStatus");
const { readOf } = await import("../lib/read/theRead");
const { leaderMarkers, spreadX, goneLabel, noneLabel } = await import("../app/post/ui3/needTimeline");

/* ---------- a page shaped like the owner's (made-up names) ---------- */

// A site builder's page: its head and nav, then about 750 KB of inline script and style, then the team. Each card is a
// name, a title and a bio that names the title again, as that page does.
const filler = (kb: number) => `<script>window.__WARMUP__=${JSON.stringify({ blob: "x".repeat(kb * 1024) })};</script>`;
const NAV = `<header><nav><a href="/">Home</a><a href="/services">Services</a><a href="/about">About</a><a href="/leadership">Leadership</a><a href="/contact">Contact</a><a href="/careers">Careers</a></nav></header>`;
const card = (name: string, title: string, bio: string) =>
  `<div class="comp"><h2 class="font_2"><span>${name}</span></h2><h3 class="font_0"><span style="font-weight:normal">${title}</span></h3><p class="font_8">${bio}</p><img alt="LinkedIn Logo" src="/li.png"></div>`;
const TEAM = [
  card("Harlan Quist", "President", "Harlan Quist serves as President of Brindlecove, bringing 30 years of leadership."),
  card("Rory Fenwick", "Vice President of Operations", "Rory Fenwick is Vice President of Operations at Brindlecove, leading multi-site operations, dispatch and supply chain."),
  card("Mara Ellison", "Chief Financial Officer", "A CPA and finance executive, Mara has two decades of leadership."),
  card("Sol Brandt", "Vice President of Commercial Growth and Strategy", "Sol Brandt serves as Vice President of Commercial Growth and Strategy at Brindlecove."),
  card("Nell Corrigan", "Vice President of Information Technology", "Nell is Vice President of Information Technology at Brindlecove."),
  card("Tobin Ashe", "Director Human Resources", "Tobin Ashe is our Director Human Resources."),
].join("");
const bigPage = (team: string) => `<!doctype html><html><head><title>Leadership | Brindlecove</title>${filler(380)}<style>${".a{color:red}".repeat(30_000)}</style></head><body>${NAV}${filler(380)}<main><h1>Meet Brindlecove's Leadership</h1>${team}</main><footer>Privacy Policy</footer></body></html>`;
const LEAD_PAGE = bigPage(TEAM);
const TEAM_NO_OPS = TEAM.replace(card("Rory Fenwick", "Vice President of Operations", "Rory Fenwick is Vice President of Operations at Brindlecove, leading multi-site operations, dispatch and supply chain."), "");

console.log("\nReading a site builder's leadership page");
check("the fixture page is past the old 512 KB cap, its team after it", LEAD_PAGE.length > MAX_BYTES && LEAD_PAGE.indexOf("Rory Fenwick") > MAX_BYTES, [LEAD_PAGE.length, LEAD_PAGE.indexOf("Rory Fenwick")]);
const full = extractLeaders(LEAD_PAGE, "https://brindle.test/leadership");
const ops = full.find((c) => c.fn === "Operations");
check("read in full: the Vice President of Operations is found, at VP, full-time, from the team page", ops?.level === "VP" && ops.kind === "full-time" && ops.how === "team page" && ops.title === "Vice President of Operations", full);
check("and the CFO, the VP of Information Technology and the Director of HR", ["Finance", "Technology", "People"].every((f) => full.some((c) => c.fn === f)), full.map((c) => c.fn));
const cut = extractLeaders(LEAD_PAGE.slice(0, MAX_BYTES), "https://brindle.test/leadership", false, undefined, { cards: 0 });
check("the root cause: the first 512 KB of the page holds nobody", cut.length === 0, cut);
check("the reader now takes pages up to 3 MB", types.LEADERS_MAX_BYTES >= 3 * 1024 * 1024 && types.LEADERS_MAX_BYTES > LEAD_PAGE.length);

console.log("\nTitles: every phrasing, every function");
const FNS: [string, string, string][] = [
  ["Operations", "Operations", "Operating"],
  ["Sales", "Sales", "Sales"],
  ["Marketing", "Marketing", "Marketing"],
  ["Finance", "Finance", "Financial"],
  ["People", "People", "People"],
  ["Technology", "Technology", "Technology"],
  ["Customer Success", "Customer Success", "Customer Success"],
  ["Sales", "Revenue", "Revenue"],
];
const misses: string[] = [];
for (const [want, word, chief] of FNS)
  for (const t of [`VP ${word}`, `VP of ${word}`, `VP, ${word}`, `Vice President of ${word}`, `Vice President, ${word}`, `SVP ${word}`, `SVP of ${word}`, `Senior Vice President of ${word}`, `EVP, ${word}`, `Head of ${word}`, `Director of ${word}`, `Chief ${chief} Officer`])
    if (!classifyTitle(t).some((x) => x.fn === want)) misses.push(t);
check("VP, Vice President, SVP, Head of, Director of and Chief X Officer read for operations, sales, marketing, finance, people, technology, customer success and revenue", misses.length === 0, misses);
check("VP Ops, Head of IT, VP Human Resources and Vice President of Information Technology too", classifyTitle("VP Ops")[0]?.fn === "Operations" && classifyTitle("Head of IT")[0]?.fn === "Technology" && classifyTitle("VP Human Resources")[0]?.fn === "People" && classifyTitle("Vice President of Information Technology")[0]?.fn === "Technology");
check("a vice president is never read as the top leader, a manager never as a leader", classifyTitle("Vice President of Operations").every((x) => x.fn !== "Top leader") && classifyTitle("Operations Manager").length === 0);

console.log("\nWhere the leadership page is looked for");
const guessed = GUESSES.map((g) => g.path);
check("the addresses tried: /leadership, /team, /our-team, /management, /about, /about-us", ["/leadership", "/team", "/our-team", "/management", "/about", "/about-us"].every((p) => guessed.includes(p)), guessed);
const navLinks = linksOf(`${NAV}<nav><a href="/our-team">Our team</a><a href="/management">Management</a><a href="/about-us">About us</a></nav>`, "https://brindle.test/", (u) => u.hostname === "brindle.test");
check("links in the nav: leadership, our team and management as team pages, about and about us as about pages, careers never", ["/leadership", "/our-team", "/management"].every((p) => navLinks.some((l) => l.url.endsWith(p) && l.kind === "team")) && ["/about", "/about-us"].every((p) => navLinks.some((l) => l.url.endsWith(p) && l.kind === "about")) && !navLinks.some((l) => /careers/.test(l.url)), navLinks);

/* ---------- the reader against mock sites ---------- */

const html = (body: string) => `<!doctype html><html><head><title>Co</title></head><body>${body}</body></html>`;
const sites: Record<string, Record<string, string>> = {
  // The owner's case: the homepage's nav (after 700 KB) links the leadership page, which is past 512 KB itself.
  "brindle.test": { "/": bigPage("<p>One partner across industries.</p>"), "/leadership": LEAD_PAGE },
  // A leadership page drawn by script: nobody readable in what the server sends.
  "drawn.test": { "/": html(`<nav><a href="/leadership">Leadership</a></nav><p>We repair things.</p>`), "/leadership": html(`<div id="root"></div><script src="/app.js"></script>`) },
  // No links at all: the team is at /management.
  "mgmt.test": { "/": html(`<p>Welcome.</p>`), "/management": html(`<main><div><h3>Ivy Larkspur</h3><p>Chief Executive Officer</p></div><div><h3>Ned Okafor</h3><p>Head of Operations</p></div></main>`) },
  // The team grid on /about-us.
  "aboutus.test": { "/": html(`<p>Welcome.</p>`), "/about-us": html(`<main><h2>Our story</h2><div><h3>Ivy Larkspur</h3><p>Chief Executive Officer</p></div><div><h3>Ned Okafor</h3><p>SVP, Operations</p></div></main>`) },
};
const server = createServer((req: IncomingMessage, res: ServerResponse) => {
  const host = (req.headers.host ?? "").replace(/:\d+$/, "");
  const p = (req.url ?? "/").replace(/\?.*$/, "");
  const body = sites[host]?.[p];
  if (body === undefined) {
    res.writeHead(404, { "content-type": "text/plain" });
    return res.end("not here");
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(body);
});
await new Promise<void>((ok) => server.listen(PORT, "127.0.0.1", ok));
const fo = { resolve: async () => ["127.0.0.1"], allow: { loopback: true, port: PORT }, timeoutMs: 4000 };
const one = (companyId: string, domain: string, now = iso(t0)) => leadersOne({ companyId, name: companyId, domain, prev: null }, { fetch: fo, delayMs: 0, now });

console.log("\nThe reader, against mock sites");
const ob = await one("c_ops", "brindle.test");
check("the leadership page past 512 KB is read: Operations at VP, a team page read there", ob.status === "found" && ob.functions.Operations?.level === "VP" && ob.team && /\/leadership$/.test(ob.teamUrl ?? "") && !ob.teamMiss, { status: ob.status, fns: Object.keys(ob.functions), team: ob.team, teamUrl: ob.teamUrl, miss: ob.teamMiss });
check("the page that showed people is noted, to tell a leader gone from it later", (ob.shown ?? []).includes("brindle.test/leadership"), ob.shown);
const cutRead = await leadersOne({ companyId: "c_ops", name: "c_ops", domain: "brindle.test", prev: null }, { fetch: { ...fo, maxBytes: MAX_BYTES }, delayMs: 0, now: iso(t0) });
check("cut at 512 KB (the old reader): nobody read, and no team page read is claimed, a miss instead", cutRead.status === "none" && !cutRead.team && cutRead.teamMiss?.why === "too large" && /\/leadership$/.test(cutRead.teamMiss.url), { status: cutRead.status, team: cutRead.team, miss: cutRead.teamMiss });
const od = await one("c_x", "drawn.test");
check("a leadership page drawn by script: no team page read, a miss that says no names", !od.team && od.teamMiss?.why === "no names" && od.status === "none", { team: od.team, miss: od.teamMiss });
const om = await one("c_x", "mgmt.test");
check("/management is tried with no link to it, and read", om.team && om.functions.Operations?.level === "Head" && /\/management$/.test(om.teamUrl ?? ""), { team: om.team, fns: om.functions, url: om.teamUrl });
const oa = await one("c_x", "aboutus.test");
check("/about-us holding the team grid is a team page", oa.team && oa.functions.Operations?.level === "VP", { team: oa.team, fns: Object.keys(oa.functions) });

/* ---------- the read: honest words ---------- */

console.log("\nThe read: one read that lists nobody");
const NOW = Date.parse("2026-12-17T12:00:00Z");
const v = (x: string) => ({ s: "value", v: x }) as never;
const co = (leads: object) => ({ id: "c_ops", cells: { employees: v("201–500"), industry: v("IT Services and IT Consulting") }, people: [], engagements: [], leads, careers: null }) as never;
const oneRead = co({ checkedAt: "2026-11-25T08:00:00Z", readAt: "2026-11-25T08:00:00Z", teamAt: "2026-11-25T08:00:00Z", teamUrl: "https://www.brindle.test/leadership", fns: [] });
const st1 = leaderStatus({ fn: "Operations", c: oneRead, now: NOW });
check("state none, One read: never Confirmed, never Likely on one read", st1.state === "none" && st1.confidence === "One read", st1);
const r1 = readOf({ c: oneRead, name: "Brindlecove", fn: "Operations", me: {}, row: null, way: null, now: NOW })!;
check("Situation: what the page showed, where and when", r1.lines[0].text.startsWith("No operations leader listed on brindle.test/leadership when Merlin read it on Nov 25."), r1.lines[0]);
check("Situation and Likely need read One read", r1.lines[0].confidence === "One read" && r1.lines[1].confidence === "One read", r1.lines.map((l) => l.confidence));
check("the headline names the company and says what the page lists, never 'has no operations leader'", r1.head === "Brindlecove lists no operations leader on its team page." && !/has no/.test(r1.head), r1.head);
check("never 'left', anywhere on the card", !/\bleft\b/i.test(JSON.stringify(r1.lines) + r1.head));
check("the date is said once: the source does not repeat it", !/Nov 25/.test(r1.lines[0].source), r1.lines[0].source);
const twice = co({ checkedAt: "2026-12-10T08:00:00Z", readAt: "2026-12-10T08:00:00Z", teamAt: "2026-12-10T08:00:00Z", teamFirst: "2026-11-25T08:00:00Z", teamUrl: "https://brindle.test/leadership", fns: [] });
check("the same page reading the same way twice: Likely, still never Confirmed", leaderStatus({ fn: "Operations", c: twice, now: NOW }).confidence === "Likely");
const hidden = co({ checkedAt: "2026-11-25T08:00:00Z", readAt: "2026-11-25T08:00:00Z", teamAt: "2026-11-25T08:00:00Z", fns: [] });
check("a locked company's page is not named: their team page", readOf({ c: hidden, name: null, fn: "Operations", me: {}, row: null, way: null, now: NOW })!.lines[0].text.startsWith("No operations leader listed on their team page when Merlin read it on Nov 25."));
const missed = co({ checkedAt: "2026-11-25T08:00:00Z", readAt: "2026-11-25T08:00:00Z", teamMiss: { at: "2026-11-25T08:00:00Z", why: "too large", url: "https://brindle.test/leadership" }, fns: [] });
const rm = readOf({ c: missed, name: "Brindlecove", fn: "Operations", me: {}, row: null, way: null, now: NOW })!;
check("a page Merlin could not read says so, and claims nobody's absence", rm.leader.state === "unchecked" && rm.lines[0].text.startsWith("Merlin could not read brindle.test/leadership on Nov 25.") && !/no operations leader/i.test(rm.head), [rm.leader.state, rm.lines[0].text, rm.head]);
const has = co({ checkedAt: "2026-12-16T08:00:00Z", readAt: "2026-12-16T08:00:00Z", teamAt: "2026-12-16T08:00:00Z", fns: [{ fn: "Operations", level: "VP", kind: "full-time", how: "team page" }] });
check("with the page read in full: Has an operations leader", leaderStatus({ fn: "Operations", c: has, now: NOW }).state === "has");

/* ---------- old records ---------- */

console.log("\nRecords from the older reader");
const nowMs = t0;
const recent = iso(t0 - 10 * DAY);
check("an older reader's team read that found nobody on a team page is no team read (no 'none')", types.teamReadAt({ status: "none", checkedAt: recent, ok: true, v: 3, team: true, teamAt: recent, functions: {} }, nowMs) === null);
check("an older reader's team read that found a leader on the team page stands", types.teamReadAt({ status: "found", checkedAt: recent, ok: true, v: 3, team: true, teamAt: recent, functions: { Finance: { level: "C-level", kind: "full-time", how: "team page", url: "https://x.test/team", seenAt: recent } } }, nowMs) === recent);
check("the new reader's team read stands", types.teamReadAt({ status: "none", checkedAt: recent, ok: true, v: 4, team: true, teamAt: recent, functions: {} }, nowMs) === recent);
check("a departure stands only with the earlier sighting before it", !types.leaderDepartureOk({ at: recent }) && !types.leaderDepartureOk({ at: recent, seenAt: recent }) && types.leaderDepartureOk({ at: recent, seenAt: iso(t0 - 40 * DAY) }));

/* ---------- seen, then gone ---------- */

console.log("\nA leader seen on one read, gone from the next read of the same page");
const t = await import("../lib/table");
const S = await import("../lib/radar/signals");
const P = await import("../lib/radar/present");
const day = (n: number) => iso(t0 - n * DAY);
const read1 = await one("c_ops", "brindle.test", day(40));
await t.saveLeaders([read1], null, day(40));
let s = await t.loadState();
check("read 1 (40 days ago): the VP of Operations on file, the team page read, its address kept", s.leaders?.c_ops?.functions.Operations?.level === "VP" && s.leaders.c_ops.teamAt === day(40) && /brindle\.test(?::\d+)?\/leadership$/.test(s.leaders.c_ops.teamUrl ?? ""), s.leaders?.c_ops && { fns: Object.keys(s.leaders.c_ops.functions), teamAt: s.leaders.c_ops.teamAt, teamUrl: s.leaders.c_ops.teamUrl });
// Read 2: the page cut short (the old cap): nobody read there, and nothing about the VP changes.
const read2 = await leadersOne({ companyId: "c_ops", name: "c_ops", domain: "brindle.test", prev: s.leaders!.c_ops }, { fetch: { ...fo, maxBytes: MAX_BYTES }, delayMs: 0, now: day(20) });
await t.saveLeaders([read2], null, day(20));
s = await t.loadState();
check("read 2 (20 days ago, cut short): no departure, the VP stays on file, the miss is kept", !(s.leaderDepartures ?? []).length && s.leaders?.c_ops?.functions.Operations?.level === "VP" && s.leaders.c_ops.teamMiss?.why === "too large", { deps: s.leaderDepartures, fns: Object.keys(s.leaders?.c_ops?.functions ?? {}), miss: s.leaders?.c_ops?.teamMiss });
// Read 3: the page read in full, the VP of Operations no longer on it.
sites["brindle.test"]["/leadership"] = bigPage(TEAM_NO_OPS);
const read3 = await leadersOne({ companyId: "c_ops", name: "c_ops", domain: "brindle.test", prev: s.leaders!.c_ops }, { fetch: fo, delayMs: 0, now: day(3) });
await t.saveLeaders([read3], null, day(3));
s = await t.loadState();
const deps = s.leaderDepartures ?? [];
check("read 3 (3 days ago, read in full, no VP of Operations): one departure, with both days", deps.length === 1 && deps[0].fn === "Operations" && deps[0].at === day(3) && deps[0].seenAt === day(40), deps);
check("no name and no address kept with it", !/Rory|Fenwick|https?:/.test(JSON.stringify(deps)), deps);
const sd = await t.loadSeed();
const sigs = S.detectSignals(sd, s, t0 - 30 * DAY, t0 + 5000).filter((x) => x.companyId === "c_ops" && x.kind === "departure");
check("Crystal Ball's departure carries the earlier sighting's day", sigs.length === 1 && sigs[0].happened === day(3).slice(0, 10) && sigs[0].gone?.seenAt === day(40).slice(0, 10), sigs.map((x) => ({ happened: x.happened, gone: x.gone })));
const words = P.signalWords({ ...sigs[0], co: { name: "Brindlecove" } } as never, "");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const d40 = new Date(t0 - 40 * DAY);
const d3 = new Date(t0 - 3 * DAY);
check("its line says the last day the leader was listed, and the day it was gone", words === `No longer lists the Operations leader it listed ${MON[d40.getUTCMonth()]} ${d40.getUTCDate()}, gone by ${MON[d3.getUTCMonth()]} ${d3.getUTCDate()}`, words);
await t.saveLeaders([{ ...read3 }], null, day(2));
check("read again the same way: no second departure", ((await t.loadState()).leaderDepartures ?? []).length === 1);

console.log("\nThe audit's correction: old departures and old team reads");
await t.tableInternals.mutate((d) => {
  // As the older reader left them: a departure with no earlier sighting, and a team read with nobody on the page.
  (d.leaderDepartures ??= []).push({ companyId: "c_old", fn: "Operations", kind: "full-time", level: "VP", at: day(21) });
  (d.leaders ??= {}).c_old = { status: "none", checkedAt: day(21), ok: true, v: 3, team: true, teamAt: day(21), readAt: day(21), functions: {}, why: "no leaders found" };
});
s = await t.loadState();
const oldSigs = S.detectSignals(sd, s, t0 - 30 * DAY, t0 + 5000).filter((x) => x.companyId === "c_old");
check("an old departure with no earlier sighting is no signal, and its gap is no 'none'", !oldSigs.some((x) => x.kind === "departure" || x.kind === "gap"), oldSigs.map((x) => x.kind));
check("the state is not edited: the old entries stay on file, only not shown", (s.leaderDepartures ?? []).some((x) => x.companyId === "c_old"));

/* ---------- the timeline ---------- */

console.log("\nNeed over time: one read, one marker");
const at = "2026-11-25";
const lead = st1;
const sameDay = leaderMarkers([{ kind: "departure", line: "No longer lists the Operations leader it listed Oct 3", at }, { kind: "gap", line: "Lists no Operations leader", at }], lead, "Operations", NOW);
check("a departure and the team page read the same day: one marker, the event", sameDay.length === 1 && !sameDay[0].state && sameDay[0].t === "Ops leader no longer listed", sameDay);
check("the gap signal is never drawn as an event of its own", !sameDay.some((m) => m.t === "No leader found"));
const later = leaderStatus({ fn: "Operations", c: co({ checkedAt: "2026-12-10T08:00:00Z", readAt: "2026-12-10T08:00:00Z", teamAt: "2026-12-10T08:00:00Z", teamUrl: "https://brindle.test/leadership", fns: [] }), now: NOW });
const both = leaderMarkers([{ kind: "departure", line: "No longer lists the Operations leader it listed Oct 3", at }], later, "Operations", NOW);
check("a departure, then a later read still listing nobody: two markers, an event and a state", both.length === 2 && !both[0].state && both[1].state === true && both[0].at === at && both[1].at === "2026-12-10", both);
check("each says what happened: 'Ops leader no longer listed', 'No ops leader listed'", both[0].t === "Ops leader no longer listed" && both[1].t === "No ops leader listed", both.map((m) => m.t));
check("the tooltip says where and when", /read Nov 25/.test(both[0].s) && /brindle\.test\/leadership, read Dec 10/.test(both[1].s), both.map((m) => m.s));
const onlyState = leaderMarkers([], st1, "Operations", NOW);
check("one read and no departure: the state alone, never 'left'", onlyState.length === 1 && onlyState[0].state === true && !/left/i.test(JSON.stringify(onlyState)), onlyState);
check("a page Merlin could not read draws nothing", leaderMarkers([], rm.leader, "Operations", NOW).length === 0);
check("labels stay short: a long function reads 'Leader no longer listed'", goneLabel("Customer Success") === "Leader no longer listed" && noneLabel("Sales") === "No sales leader listed" && noneLabel("RevOps") === "No RevOps leader listed");
const xs = spreadX([100, 100, 103, 400], 24, 496, 24);
check("markers on the same spot are spread apart, in order, within the line", xs.every((x, k) => k === 0 || x - xs[k - 1] >= 24) && xs[0] === 100 && xs[3] === 400, xs);
const edge = spreadX([494, 495, 496], 24, 496, 24);
check("at the line's end they spread back left, never past it", edge.every((x) => x <= 496) && edge[2] - edge[1] >= 24 && edge[1] - edge[0] >= 24, edge);

/* ---------- a leader whose title the reader files under no function (RN_NEED) ---------- */

console.log("\nA CEO, a head of client services, a chief partner officer: told of when they are gone");
{
  const { lateFn } = await import("../lib/leaders/late");
  const names: [string, string | null][] = [
    ["VP GTM Strategy & Operations", "RevOps"], ["Head of Commercial Operations", "RevOps"], ["Head of Client Services", "Customer Success"], ["Chief Client Officer", "Customer Success"], ["Chief Partner Officer", "Partnerships"], ["VP Ecosystem", "Partnerships"],
    ["Head of Growth Marketing", "Growth"], ["Director, Product & Solutions Marketing", "Product Marketing"], ["VP of Sales Readiness", "Enablement"], ["Head of Growth Engineering", "AI GTM"], ["Founder & CEO", "Executive"],
    ["Head of RevOps", null], ["VP Sales", null], ["Assistant to the CEO", null], ["Former CEO", null], ["President", null], ["Client Services Manager", null], ["Director of Ecosystem Restoration", null],
  ];
  check("each such title's function, and none for one the reader files already or one below a director", names.every(([x, fn]) => (lateFn(x)?.fn ?? null) === fn), names.filter(([x, fn]) => (lateFn(x)?.fn ?? null) !== fn));
  const card = (n: string, x: string) => `<div><h3>${n}</h3><p>${x}</p></div>`;
  const page = (...xs: [string, string][]) => ({ "/": html(`<nav><a href="/leadership">Leadership</a></nav><p>Welcome.</p>`), "/leadership": html(`<main><h1>Leadership</h1>${xs.map(([n, x]) => card(n, x)).join("")}</main>`) });
  const CEO: [string, string] = ["Vera Tran", "Chief Executive Officer"], FIN: [string, string] = ["Dana Whitfield", "VP Finance"], CLI: [string, string] = ["Marcus Bell", "Head of Client Services"], PAR: [string, string] = ["Renee Oduya", "Chief Partner Officer"];
  process.env.RN_SITE_FACTS = "people";
  const reads = async (id: string, at: number, ...xs: [string, string][]) => {
    sites[`${id.slice(2)}.test`] = page(...xs);
    await t.saveLeaders([await one(id, `${id.slice(2)}.test`, day(at))], null, day(at));
    return ((await t.loadState()).leaderDepartures ?? []).filter((x) => x.companyId === id).map((x) => `${x.fn} ${x.level}`).sort().join(", ");
  };
  delete process.env.RN_NEED;
  await reads("c_off", 40, CEO, FIN, CLI, PAR);
  check("off: nothing is told, as before", (await reads("c_off", 3, FIN)) === "");
  process.env.RN_NEED = "1";
  check("a first read tells nothing", (await reads("c_late", 40, CEO, FIN, CLI, PAR)) === "");
  const gone = await reads("c_late", 20, FIN, ["Marcus Bell", "Chief of Staff"]);
  check("the CEO and the partner chief gone: told, with their level. One who only has another job there is not", gone === "Executive C-level, Partnerships C-level", gone);
  check("read again the same way: told once", (await reads("c_late", 10, FIN, ["Marcus Bell", "Chief of Staff"])) === gone);
  const rows = S.detectSignals(sd, await t.loadState(), t0 - 30 * DAY, t0 + 5000).filter((x) => x.companyId === "c_late" && x.kind === "departure");
  const said = rows.map((x) => P.signalWords({ ...x, co: { name: "Fernhill Data" } } as never, "")).sort();
  check("its lines say CEO, and no name", said.length === 2 && said[0] === "No longer lists a Partnerships leader" && said[1] === "No longer lists its CEO" && !/Tran|Oduya/.test(JSON.stringify(await t.loadState().then((x) => x.leaderDepartures))), said);
  const M = await import("../lib/radar/match");
  const { sawClause } = await import("../lib/moveNote");
  for (const x of rows) {
    const p = (work?: true) => ({ memberId: "m_other", fn: x.fn, icp: null, before: [], clients: new Set(), any: true, ...(work ? { work } : {}) }) as never;
    const told = { ...x, co: { ...x.co, name: "Fernhill Data" }, why: "A seat like yours" } as never;
    const lines = [P.signalWords(told, ""), P.viewLine(told), JSON.stringify(P.cardOf(told, { visible: () => true, cardId: () => "card", coId: () => "co", url: "https://merlin.example" } as never))].join("\n");
    check(`${x.fn}: no line has the day somebody was last listed, or says anybody left`, !/it listed|\bleft\b|gone from|Tran|Oduya/.test(lines) && x.gone?.late === 1 && !x.gone.seenAt, lines);
    check("  for members with RN_NEED only", M.matchWhy(x, p()) === null, M.matchWhy(x, p()));
  }
  // Recorded before the mark was kept (RN_NEED was on for a day without it): the same record, its mark away.
  const before = { ...(await t.loadState()) };
  before.leaderDepartures = (before.leaderDepartures ?? []).filter((x) => x.companyId === "c_late" && x.fn === "Executive").map(({ late: _late, ...x }) => x);
  const old = S.detectSignals(sd, before, t0 - 30 * DAY, t0 + 5000).filter((x) => x.companyId === "c_late" && x.kind === "departure");
  check("a CEO's departure recorded without the mark is told as one with it: to members with RN_NEED only, with no day somebody was last listed", old.length === 1 && old[0].gone?.late === 1 && !old[0].gone.seenAt && M.matchWhy(old[0], { memberId: "m_other", fn: "Executive", icp: null, before: [], clients: new Set(), any: true } as never) === null, old.map((x) => x.gone));
  check("a note never opens with a CEO who is gone", sawClause({ id: "x", kinds: ["departure"], lines: ["No longer lists its CEO on its website \u00b7 A seat"] }, "Fernhill Data") === null && sawClause({ id: "x", kinds: ["departure"], lines: ["No longer lists a Sales leader"] }, "Fernhill Data") !== null);
  const { sigHead } = await import("../app/post/ui3/companies/words");
  check("and the Companies page's words", rows.map((x) => sigHead({ kind: "departure", line: "", at: x.at, say: P.factsSaid(x as never) } as never)).sort().join() === "No longer lists a Partnerships leader,No longer lists its CEO", rows.map((x) => P.factsSaid(x as never)));
  check("a new CEO on the page: the news that there is none goes", (await reads("c_late", 2, ["Quinn Hale", "CEO"], FIN)) === "Partnerships C-level");
  await reads("c_two", 40, CEO, FIN, CLI);
  check("another CEO in their place, another head of clients: nobody is gone", (await reads("c_two", 3, ["Quinn Hale", "CEO"], FIN, ["Avery Moreno", "VP Client Experience"])) === "");
  delete process.env.RN_NEED;
  delete process.env.RN_SITE_FACTS;
}

server.close();
server.closeAllConnections?.();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "passed"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
