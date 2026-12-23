/**
 * Checks that only people are read as people who decide (live audit, Dec 2026: a product heading, "Tool Catalog", was a
 * decision maker on a path that read "Send Tool a short note").
 *
 *   reading     made-up pages in many shapes (scripts/not-people-pages.ts): a homepage, product, pricing, customer or
 *               blog page makes nobody; a team or leadership page gives each person with their own one title; names that
 *               are words and names in other languages stay
 *   stored      records an older reader left: false people move aside (never deleted, a count in the log), once, and leave
 *               the record, the paths, the approach, the connector and the leader status; people a member added stay
 *   deciding    the CEO, a founder, the COO or who leads the function; never a director of part of it, a fundraiser for a
 *               sales seat, or someone whose title names another company
 *   first       "their first <role>" only at a company of up to 50 people with nobody in the function
 *   boards      another company's postings never join one with a similar name; one joined before moves aside
 *   names       "(opens in new tab)" and a web address are no part of a company's name
 *   clients     find_clients leads with the member's ideal client
 *
 * Made-up data in a temporary folder: nothing leaves the machine.
 *
 *   npx tsx scripts/test-not-people.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PAGES } from "./not-people-pages";

const dir = mkdtempSync(path.join(tmpdir(), "rn-notpeople-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (days: number) => new Date(t0 - days * DAY).toISOString();
const lead = (name: string, title: string, level: string, url: string, extra = {}) => ({ name, title, level, kind: "full-time", how: "team page", url, page: url, seenAt: iso(5), us: true, ...extra });

const co = (id: string, name: string, website: string, employees: string, extra = {}) => ({ id, fields: { name, website, industry: "Software", employees, revenue: "$20M–$100M", hq: "Austin, TX", ...extra } });
const seat = (id: string, companyId: string, fn: string) => ({ id, companyId, fields: { type: "Fractional", status: "Ended", function: fn, role: `Fractional ${fn} lead`, start: "2025-02", end: "2025-11" } });
const seed = {
  builtAt: iso(200),
  members: [{ id: "m1", name: "Sal Seller", email: "sal@example.com", title: "Fractional VP Sales", token: "tok-sal" }],
  companies: [
    co("c_bad", "Acme Robotics", "acme-robotics.test", "51–200"),
    co("c_mix", "Brindlecove", "brindlecove.test", "51–200"),
    co("c_ok", "Oldfield Repair", "oldfield.test", "51–200"),
    co("c_bigone", "Aardvark Systems", "aardvark.test", "1,001+"),
    co("c_bigtwo", "Badger Systems", "badger.test", "1,001+"),
    co("c_fit", "Zebra Systems", "zebra.test", "51–200"),
    co("c_link", "zephyrline.test/ (opens in new tab)", "zephyrline.test", "11–50"),
  ],
  engagements: ["c_bigone", "c_bigtwo", "c_fit"].map((c) => seat(`e_${c}`, c, "Marketing")),
  contacts: [],
};
const HOME = "https://acme-robotics.test/";
const rec = (functions: object, extra = {}) => ({ status: "found", checkedAt: iso(5), readAt: iso(5), ok: true, v: 4, team: true, teamAt: iso(5), functions, ...extra });
const live = (value: string) => ({ value, by: "m1", at: iso(1), status: "live" });
const state = {
  ledger: [],
  // The member is on Pro with every company open, so what is missing below is missing because nobody is shown it.
  billing: { members: { m1: { trialStartedAt: iso(60), trialEndsAt: iso(39), proUntil: iso(-20), interval: "month", paidSince: iso(39), subscriptionId: "sub_m1", tier: "pro" } }, events: [], payments: [], ended: [] },
  unlocks: Object.fromEntries(seed.companies.map((c) => [`${c.id}.identity`, ["m1"]])),
  seen: { m1: iso(1) },
  profiles: { m1: { function: "Sales", title: "Fractional VP Sales", onboarded: true, icp: { industries: [], employees: ["11–50", "51–200"], revenue: [], countries: [] } } },
  // A person the member added, whose name reads like a heading: theirs, so it stays.
  contacts: [{ id: "p_added", engagementId: null, companyId: "c_bad", by: "m1", at: iso(1) }],
  values: { "p_added.name": live("Market Map"), "p_added.title": live("Head of Sales"), "p_added.relationship": live("Decision maker") },
  leaders: {
    c_bad: rec(
      { Sales: lead("Tool Catalog", "VP Sales", "VP", HOME), Operations: lead("Scenario Planner", "For: VP Strategy, Chief of Staff, COO", "C-level", HOME) },
      { teamUrl: HOME, top: { ...lead("Related Content", "CEO", "Top", HOME) } },
    ),
    c_mix: rec(
      { Sales: lead("Ned Okafor", "VP of Sales", "VP", "https://brindlecove.test/team"), Marketing: lead("Deal Desk", "Chief Marketing Officer", "C-level", "https://brindlecove.test/team") },
      { teamUrl: "https://brindlecove.test/team", top: lead("Dara Winslow", "CEO and co-founder, Zephyrline", "Top", "https://brindlecove.test/team") },
    ),
    // Nobody but a heading there.
    c_fit: rec({ Sales: lead("Tool Catalog", "VP Sales", "VP", "https://zebra.test/") }, { teamUrl: "https://zebra.test/" }),
    c_ok: rec({ Sales: lead("Lena Brandt", "Head of Sales", "Head", "https://oldfield.test/leadership") }, { teamUrl: "https://oldfield.test/leadership", top: lead("Ivy Larkspur", "Chief Executive Officer", "Top", "https://oldfield.test/leadership") }),
  },
  leaderArrivals: [
    { companyId: "c_bad", fn: "Sales", kind: "full-time", level: "VP", at: iso(5) },
    { companyId: "c_ok", fn: "Sales", kind: "full-time", level: "Head", at: iso(5) },
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "not-people-test", RN_LEADERS: "1", RN_DIGEST: "0", RN_FREE_COMPANY: "off", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_np", STRIPE_WEBHOOK_SECRET: "whsec_test_np", STRIPE_PRICE_MONTH: "price_month_np", STRIPE_PRICE_YEAR: "price_year_np" });
for (const k of ["RN_ABOUT", "RN_SCAN_TEST", "RESEND_API_KEY", "RN_REQUIRE_SEED", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_SCAN"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : (JSON.stringify(detail) ?? "undefined").slice(0, 900)}`}`);
}
const said: string[] = [];
const log = console.log;

const { extractLeaders } = await import("../lib/leaders/extract");
const { pageHeading, oneTitle, pageSort, noAside, setAside } = await import("../lib/leaders/real");
const { otherCompanyIn } = await import("../lib/titleCompany");
const D = await import("../lib/decidesTitle");

/* ---------- reading ---------- */

console.log("The reader: who is on each page");
const same = (a: string[], b: string[]) => [...new Set(a)].sort().join("|") === [...b].sort().join("|");
for (const p of PAGES) {
  const got = extractLeaders(p.html, p.url, false, undefined, undefined, "Acme Robotics").map((c) => c.name ?? "").filter(Boolean);
  check(`${p.shape}: ${p.people.length ? p.people.length + " people" : "nobody"}`, same(got, p.people), got);
}

console.log("\nNames, titles and addresses");
const real = ["Grace Hope", "Mark Price", "Will Power", "Summer Day", "Chase Banks", "José Ángel Núñez", "Nguyễn Văn An", "María de la Cruz", "Jack Case", "Art Best", "April May", "Hunter Rice", "Li Na", "Miles Long", "Sky Rivers", "Jean-Luc Moreau", "Priya Raman", "Amina Yusuf", "Paige Turner", "Ella How", "Andrew Demo"];
check("a person's name that is made of words is a name", !real.some(pageHeading), real.filter(pageHeading));
const heads = ["Tool Catalog", "Related Content", "Scenario Planner", "Board Reporting", "Customer Stories", "Case Studies", "Smart Search", "Quick Links", "Deal Desk", "Contenido Relacionado", "Nuestro Equipo", "Unsere Lösungen", "Knowledge Base", "Success Stories", "Trust Center", "Contact Sales", "Book Demo"];
check("a heading or a menu item is not", heads.every(pageHeading), heads.filter((x) => !pageHeading(x)));
const lists = ["For: VP Strategy, Chief of Staff, COO", "For VPs of Sales", "CEOs", "CEO, CFO, COO", "Built for CFOs", "Your next CRO", "CEO or founder", "Sales Leaders", "CRO / VP Sales / RevOps Director"];
check("a list of who something is for is no title", !lists.some(oneTitle), lists.filter(oneTitle));
const titles = ["CEO", "Founder, CTO, COO", "President, CEO and Chairman", "Executive Vice President, CFO and Treasurer", "CMO & CRO", "SVP, Chief of Staff", "VP of Sales, EMEA", "Director of People & Culture", "Directora de Ventas"];
check("one person's title is, with two roles in it too", titles.every(oneTitle), titles.filter((x) => !oneTitle(x)));
check("a homepage in any language is a homepage", ["/", "/en/", "/de", "/index.html"].every((p) => pageSort(`https://x.test${p}`) === "home"));

/* ---------- stored ---------- */

console.log("\nWhat an older reader left");
console.log = (...a: unknown[]) => (said.push(a.join(" ")), log(...a));
const t = await import("../lib/table");
let s = await t.loadState();
console.log = log;
const L = s.leaders!;
check("the headings are no longer people there: the seats and the top leader are empty", !Object.keys(L.c_bad.functions).length && !L.c_bad.top, L.c_bad);
check("nothing is deleted: they are kept aside", L.c_bad.aside?.functions?.Sales?.name === "Tool Catalog" && L.c_bad.aside.functions.Operations?.name === "Scenario Planner" && L.c_bad.aside.top?.name === "Related Content", L.c_bad.aside);
check("the homepage read is no team page read", !L.c_bad.team && !L.c_bad.teamAt && !L.c_bad.teamUrl && L.c_bad.aside?.teamUrl === HOME, L.c_bad);
check("on a real team page only the false ones go: the VP of Sales and the read stay", L.c_mix.functions.Sales?.name === "Ned Okafor" && !L.c_mix.functions.Marketing && !L.c_mix.top && !!L.c_mix.teamAt, L.c_mix);
check("a leader of another company is not this company's top leader", L.c_mix.aside?.top?.name === "Dara Winslow");
check("a good record is left as it was", L.c_ok.functions.Sales?.name === "Lena Brandt" && L.c_ok.top?.name === "Ivy Larkspur" && !L.c_ok.aside, L.c_ok);
check("the news of a false leader goes aside with them, a real one's stays", (s.leaderArrivals ?? []).map((x) => x.companyId).join() === "c_ok" && L.c_bad.aside?.arrivals?.length === 1, s.leaderArrivals);
const line = said.find((x) => x.startsWith("leaders: false people hidden"));
check("the log has counts only", line === "leaders: false people hidden 6, team reads that were not a team page 2, at 3 companies, arrivals 1", line);
const once = JSON.stringify(L.c_bad);
const n = noAside();
check("a second pass changes nothing", !setAside(L.c_bad, "Acme Robotics", n) && !setAside(L.c_mix, "Brindlecove", n) && n.people === 0 && JSON.stringify(L.c_bad) === once, n);
const fresh = { ...rec({ Sales: lead("Tool Catalog", "VP Sales", "VP", HOME) }), v: 0, by: 5 } as never;
check("a record this reader made, marked to be read again, is not judged by the old rule", !setAside(fresh, "Acme Robotics", noAside()));

console.log("\nWhat members see");
const sd = await t.loadSeed();
const m = (await t.memberById("m1"))!;
const { memberView } = await import("../lib/mcp/view");
const pub = (id: string) => t.tableInternals.pubId(id);
const mv = await memberView(m);
const peopleAt = (id: string) => (mv.byId.get(pub(id))?.people ?? []).map((x) => x.p.cells.name).map((c) => ((c as { v?: string }).v ?? "")).filter(Boolean);
const raw = JSON.stringify(mv.view);
check("none of them is anywhere in the member's own data", !/Tool Catalog|Scenario Planner|Related Content|Deal Desk|Dara Winslow/.test(raw), raw.match(/.{60}(Tool Catalog|Scenario Planner|Related Content|Deal Desk|Dara Winslow)/)?.[0]);
check("the person the member added stays, whatever the name", raw.includes("Market Map"), peopleAt("c_bad"));
check("real leaders stay", peopleAt("c_mix").join() === "Ned Okafor" && peopleAt("c_ok").sort().join() === "Ivy Larkspur,Lena Brandt", [peopleAt("c_mix"), peopleAt("c_ok")]);
const W = await import("../lib/paths/ways");
const routes = JSON.stringify(["c_bad", "c_mix", "c_ok", "c_fit"].map((id) => W.routesOf(sd, s, m, id)));
check("the paths run to the real ones", /Ned Okafor/.test(routes) && /Lena Brandt/.test(routes) && /Market Map/.test(routes), routes.slice(0, 600));
check("no path runs through one", !/Tool|Scenario|Related|Deal Desk|Dara/.test(routes), routes.match(/.{60}(Tool|Scenario|Related|Deal Desk|Dara)/)?.[0]);
const TT = await import("../lib/mcp/tools");
const ctx = { member: m, origin: "https://post.example.com" } as never;
for (const id of ["c_bad", "c_mix"]) {
  const out = JSON.stringify(await TT.getCompany(ctx, { company: pub(id) }));
  check(`the connector's record of ${id} has none of them, and never says "we"`, !/Tool Catalog|Scenario Planner|Related Content|Deal Desk|Dara Winslow|\bwe haven't|\bwe checked/i.test(out), out.slice(0, 400));
}
const { leaderStatus } = await import("../lib/read/leaderStatus");
const bad = mv.byId.get(pub("c_bad"))!.c;
const st = leaderStatus({ fn: "Operations", c: bad as never, now: t0 });
check("the leader status does not rest on the homepage: not checked yet, never 'none'", st.state === "unchecked", st);
check("the member is told in Merlin's own words", !/\bwe\b/i.test(JSON.stringify(st)), st);

console.log("\nThe next read");
await t.saveLeaders([{ companyId: "c_bad", status: "none", ok: true, functions: {}, pages: 1, team: false, why: "no leaders found", url: HOME } as never], null, iso(0));
s = await t.loadState();
check("what was set aside is kept through the next read, and stays out", s.leaders!.c_bad.aside?.functions?.Sales?.name === "Tool Catalog" && !Object.keys(s.leaders!.c_bad.functions).length, s.leaders!.c_bad);
check("its going is no departure", !(s.leaderDepartures ?? []).some((x) => x.companyId === "c_bad"), s.leaderDepartures);

/* ---------- deciding ---------- */

console.log("\nWho decides on a fractional hire");
const may = (title: string, fn: string, c = "Acme Robotics") => D.mayDecide(title, fn, c);
const yes: [string, string][] = [["CEO", "Sales"], ["Founder", "Sales"], ["Co-founder and CTO", "Sales"], ["COO", "Sales"], ["Chief Operating Officer", "Finance"], ["VP of Sales", "Sales"], ["Chief Revenue Officer", "Sales"], ["Head of Marketing", "Marketing"], ["CFO", "Finance"], ["VP Engineering", "Technology"], ["Owner", "People"]];
check("the CEO, a founder, the COO and who leads the function", yes.every(([a, b]) => may(a, b)), yes.filter(([a, b]) => !may(a, b)));
const no: [string, string][] = [["Director, Software Engineering", "Sales"], ["Director of Development", "Sales"], ["VP Engineering", "Sales"], ["CFO", "Sales"], ["Head of Sales Engineering", "Sales"], ["Product Owner", "Sales"], ["Chief of Staff to the CEO", "Sales"], ["Sales Associate", "Sales"]];
check("not a director of engineering, a fundraiser, another function's head or a part of the function, for sales", !no.some(([a, b]) => may(a, b)), no.filter(([a, b]) => may(a, b)));
const others: [string, string][] = [["CEO and co-founder, Zephyrline", "Acme Robotics"], ["CEO at Zephyrline", "Acme Robotics"], ["Founder of Zephyrline", "Acme Robotics"], ["VP Sales, Zephyrline Inc", "Acme Robotics"]];
check("a title naming another company never decides at this one", others.every(([a, c]) => !!otherCompanyIn(a, c) && !may(a, "Sales", c)), others.map(([a, c]) => otherCompanyIn(a, c)));
const mine: [string, string][] = [["CEO, Acme", "Acme Robotics, Inc."], ["CEO, North America", "Acme"], ["President, Consumer Products", "Acme"], ["Founder & CEO, Acme.com", "Acme"], ["CEO, Texas", "Acme"], ["CEO and Founder, PhD", "Acme"]];
check("a place, a division or its own name is not another company", !mine.some(([a, c]) => otherCompanyIn(a, c)), mine.filter(([a, c]) => otherCompanyIn(a, c)));

/* ---------- first ---------- */

console.log("\nTheir first hire");
const { readOf } = await import("../lib/read/theRead");
const v = (x: string) => ({ s: "value", v: x }) as never;
const roleAt = (employees: string | null, people: string[] = [], cues = {}) =>
  readOf({
    c: { id: "c", cells: { ...(employees ? { employees: v(employees) } : {}), industry: v("Software") }, people: people.map((x, i) => ({ id: `p${i}`, cells: { title: v(x), name: v("Ned Okafor") } })), engagements: [], leads: null, careers: { at: iso(1), roles: [{ title: "Sales Associate", fn: "Sales", kind: "full-time", at: iso(3), cues }] } } as never,
    name: "Acme", fn: "Sales", me: {}, row: null, way: null, now: t0,
  });
// What it says of the company: the headline and the Situation (the rest is advice, "Check who leads sales first").
const firsts = (x: ReturnType<typeof roleAt>) => /\b(its|their) first\b/i.test(`${x!.head} ${x!.lines[0].text}`);
check("one open sales role at a company of 1,001+ is not its first", !firsts(roleAt("1,001+")), roleAt("1,001+")?.lines);
check("  nor with its size not on file", !firsts(roleAt(null)), roleAt(null)?.lines);
check("  nor at 1,001+ when a posting says the founder hires", !firsts(roleAt("1,001+", [], { founder: true })));
check("  nor at a small company with sales staff on file", !firsts(roleAt("11–50", ["Account Executive"])), roleAt("11–50", ["Account Executive"])?.lines);
check("at a company of 11 to 50 with nobody in sales, it is", firsts(roleAt("11–50")), roleAt("11–50")?.lines);
const P = await import("../lib/radar/present");
const sb = (build: object) => P.signalWords({ kind: "sales-build", fn: "Sales", why: "", build, co: { name: "Acme" } } as never, "");
check("Crystal Ball's own line: its first only at a small company, else how many", [sb({ from: 0, to: 2 }), sb({ from: 0, to: 2, first: false }), sb({ from: 0, to: 1, first: false }), sb({ from: 2, to: 4 })].join("|") === "Posted its first full-time sales roles|Posted 2 full-time sales roles|Posted a full-time sales role|Posted 4 full-time sales roles", [sb({ from: 0, to: 2 }), sb({ from: 0, to: 2, first: false }), sb({ from: 0, to: 1, first: false }), sb({ from: 2, to: 4 })]);

/* ---------- boards ---------- */

console.log("\nPostings of a company with a similar name");
const A = await import("../lib/scan/sources/ats");
const acme = { name: "Acme Robotics", domain: "acme-robotics.test" };
const feed = (o: Record<string, unknown>) => async (u: string) => {
  const k = Object.keys(o).find((x) => u.endsWith(x) || u.includes(x));
  return k ? { status: 200, text: JSON.stringify(o[k]) } : { status: 404, text: "" };
};
const lever = (text: string, url = "https://jobs.lever.co/acme/1") => feed({ "postings/acme": [{ text: "VP Sales", hostedUrl: url, createdAt: t0, categories: {}, descriptionPlain: text }] });
const lv = { ats: "lever", slug: "acme" } as const;
const wk = (name: string, url = "https://apply.workable.com/j/A1") => feed({ "accounts/acme": { name, jobs: [{ title: "VP Sales", shortcode: "A1", url, published_on: iso(1).slice(0, 10), description: "Lead sales." }] } });
const wb = { ats: "workable", slug: "acme" } as const;
check("the whole name, a legal ending or 'The' aside, is theirs", (await A.checkGuess(wb, acme, wk("Acme Robotics, Inc.") as never)) === "yes" && (await A.checkGuess(wb, acme, wk("The Acme Robotics") as never)) === "yes");
check("a part of the name or a near one is not", (await A.checkGuess(wb, acme, wk("Acme") as never)) === "no" && (await A.checkGuess(wb, acme, wk("Acme Robotics Labs") as never)) === "no");
check("the same name with its postings on another company's site is not", (await A.checkGuess(wb, acme, wk("Acme Robotics", "https://careers.zephyrline.test/jobs/1") as never)) === "no");
check("with no name on the board: its own domain in a posting is theirs", (await A.checkGuess(lv, acme, lever("Write to jobs@acme-robotics.test") as never)) === "yes");
check("  a longer domain that ends the same is not", (await A.checkGuess(lv, acme, lever("See getacme-robotics.test") as never)) === "no");
check("  a one-word name in a posting is not enough", (await A.checkGuess(lv, { name: "Acme", domain: "acme.test" }, lever("At Acme we sell.") as never)) === "no");
check("a board that doesn't answer says nothing", (await A.checkGuess(lv, acme, (async () => ({ status: 503, text: "" })) as never)) === "unknown");

const guess = (slug: string, extra = {}) => ({ board: { ats: "workable", slug }, at: iso(3), via: "guess", ...extra });
await t.tableInternals.mutate((d) => {
  d.scan.ats = { "acme-robotics.test": guess("acmewrong"), "oldfield.test": guess("oldfield"), "brindlecove.test": guess("down") } as never;
  d.careerRoles = { c_bad: { at: iso(3), roles: [{ title: "Sales Associate" }] }, c_ok: { at: iso(3), roles: [] } } as never;
});
const net = async (u: string) => (u.includes("acmewrong") ? { status: 200, text: JSON.stringify({ name: "Acme Bakery", jobs: [] }) } : u.includes("accounts/oldfield") ? { status: 200, text: JSON.stringify({ name: "Oldfield Repair", jobs: [] }) } : { status: 503, text: "" });
said.length = 0;
console.log = (...a: unknown[]) => (said.push(a.join(" ")), log(...a));
const cs = await t.careerSources({ feed: net as never, site: (async () => null) as never, max: 0 });
await cs.save();
console.log = log;
s = await t.loadState();
check("a board joined before to the wrong company is let go, its roles kept aside", !s.scan.ats!["acme-robotics.test"].board && !s.careerRoles?.c_bad && s.scan.atsAside?.["acme-robotics.test"]?.roles?.roles.length === 1, { ats: s.scan.ats, aside: s.scan.atsAside });
check("the company's own board stays, checked", (s.scan.ats!["oldfield.test"].board?.slug === "oldfield") && s.scan.ats!["oldfield.test"].rule === A.GUESS_RULE, s.scan.ats);
check("one that didn't answer stays, to be checked next time", s.scan.ats!["brindlecove.test"].board?.slug === "down" && !s.scan.ats!["brindlecove.test"].rule, s.scan.ats);
check("the log has counts only", said.includes("career feeds: 1 boards were another company's, hidden with 1 roles"), said);

/* ---------- names ---------- */

console.log("\nCompany names");
const N = await import("../lib/companyDisplayName");
const nm: [string, string][] = [["zephyrline.test/ (opens in new tab)", "Zephyrline"], ["Zephyrline (opens in a new window)", "Zephyrline"], ["https://www.zephyr-line.test/about", "Zephyr Line"], ["www.zephyrline.test", "Zephyrline"], ["monday.com", "monday.com"], ["TEST - delete me", "TEST - delete me"], ["Open Tab", "Open Tab"], ["AC/DC Supply", "AC/DC Supply"]];
check("a link's own words and a web address are no part of a name; a name with neither is left alone", nm.every(([a, b]) => N.tidyCompanyName(a) === b), nm.map(([a]) => N.tidyCompanyName(a)));
check("one saved that way reads right wherever it shows", raw.includes('"Zephyrline"') || !raw.includes("opens in new tab"), raw.match(/.{40}opens in new tab/)?.[0]);

/* ---------- clients ---------- */

console.log("\nThe member's ideal client");
const J = await import("../lib/mcp/jobs");
const icp = { industries: [], employees: ["11–50", "51–200"], revenue: [], countries: [] };
check("a fit first, then no size on file, then too big", [["51–200"], undefined, ["1,001+"]].map((e) => J.clientOrder(icp, { employees: e } as never)).join() === "0,1,2");
check("a size the member asks for by name is not held against a company", J.clientOrder(icp, { employees: ["1,001+"] } as never, ["employees"]) === 0);
const f = (await J.findClients(ctx, { limit: 3 })) as { clients: { company_id: string }[]; how_to_use: string };
const order = f.clients.map((c) => c.company_id);
check("find_clients leads with the company of 51 to 200, the ones of 1,001+ after", order[0] === pub("c_fit") && order.length === 3, order.map((x) => ["c_fit", "c_bigone", "c_bigtwo"].find((y) => pub(y) === x)));
check("  and says so", /ideal client first/.test(f.how_to_use));

const src = readFileSync(path.join(process.cwd(), "lib/mcp/tools.ts"), "utf8") + readFileSync(path.join(process.cwd(), "lib/radar/match.ts"), "utf8") + readFileSync(path.join(process.cwd(), "lib/leaders/types.ts"), "utf8");
check('no line says "We haven\'t checked"', !/^(?!\s*(\/\/|\*|\/\*)).*we haven['’]t checked/im.test(src));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "passed"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
