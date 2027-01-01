/**
 * Checks that only people are read as people who decide (live audit, Dec 2026: a product heading, "Tool Catalog", was a
 * decision maker on a path that read "Send Tool a short note").
 *
 *   reading     made-up pages in many shapes (scripts/not-people-pages.ts): a homepage, product, pricing, customer or
 *               blog page makes nobody; a team or leadership page gives each person with their own one title; names that
 *               are words and names in other languages stay
 *   stored      records an older reader left: false people move aside (never deleted, a count in the log), once, and leave
 *               the record, the paths, the approach, the connector and the leader status; people a member added stay
 *   safe        a person a member added, confirmed, unlocked or has in a pipeline is left alone; a second start changes
 *               nothing; an admin can put one back, and no later read or start takes them off again
 *   mail        the weekly email, the alerts and the Crystal Ball emails name none of them
 *   deciding    the CEO, a founder or who leads the function (the COO, for RevOps and Operations); never a director of part of it, a fundraiser for a
 *               sales seat, or someone whose title names another company
 *   first       "their first <role>" only when the post itself says so, with nobody in the function
 *   boards      another company's postings never join one with a similar name; one joined before moves aside
 *   names       "(opens in new tab)" and a web address are no part of a company's name
 *   clients     find_clients leads with the member's ideal client
 *
 * Made-up data in a temporary folder: nothing leaves the machine.
 *
 *   npx tsx scripts/test-not-people.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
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
    co("c_held", "Heldfast", "heldfast.test", "51–200"),
    co("c_link", "zephyrline.test/ (opens in new tab)", "zephyrline.test", "11–50"),
  ],
  engagements: ["c_bigone", "c_bigtwo", "c_fit"].map((c) => seat(`e_${c}`, c, "Marketing")),
  contacts: [],
};
// Merlin is loaded before its files are written: a leader's record id is made from their name.
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "not-people-test" });
const { tableInternals: I } = await import("../lib/table");
const HELD = "https://heldfast.test/";
const HOME = "https://acme-robotics.test/";
const rec = (functions: object, extra = {}) => ({ status: "found", checkedAt: iso(5), readAt: iso(5), ok: true, v: 4, team: true, teamAt: iso(5), functions, ...extra });
const live = (value: string) => ({ value, by: "m1", at: iso(1), status: "live" });
const state = {
  ledger: [],
  // The member is on Pro with every company open, so what is missing below is missing because nobody is shown it.
  billing: { members: { m1: { trialStartedAt: iso(60), trialEndsAt: iso(39), proUntil: iso(-20), interval: "month", paidSince: iso(39), subscriptionId: "sub_m1", tier: "pro" } }, events: [], payments: [], ended: [] },
  unlocks: { ...Object.fromEntries(seed.companies.map((c) => [`${c.id}.identity`, ["m1"]])), [`${I.leaderPersonId("c_held", "Data Rooms")}.name`]: ["m1"] },
  seen: { m1: iso(1) },
  profiles: { m1: { function: "Sales", title: "Fractional VP Sales", onboarded: true, icp: { industries: [], employees: ["11–50", "51–200"], revenue: [], countries: [] } } },
  // A person the member added, whose name reads like a heading: theirs, so it stays.
  contacts: [{ id: "p_added", engagementId: null, companyId: "c_bad", by: "m1", at: iso(1) }, { id: "p_held", engagementId: null, companyId: "c_held", by: "m1", at: iso(1) }],
  // What members did about people an older reader made up at Heldfast: one unlocked, one confirmed, one in a pipeline, one added by hand under the same name.
  verifications: { [`${I.leaderPersonId("c_held", "Trust Center")}.name`]: [{ memberId: "m1", at: iso(2), verdict: "confirm" }] },
  pipeline: { m1: { entries: [{ id: "d1", companyId: "c_held", stage: "reach", channel: "email", to: { label: "Cash Forecasting", name: "Cash Forecasting" }, dates: { reach: iso(2) }, via: {}, follow: 0, seen: {}, notes: [], log: [], source: "manual", createdAt: iso(2) }], intros: [] } },
  values: { "p_held.name": live("Board Reporting"), "p_held.title": live("COO"), "p_added.name": live("Market Map"), "p_added.title": live("Head of Sales"), "p_added.relationship": live("Decision maker") },
  leaders: {
    c_bad: rec(
      { Sales: lead("Tool Catalog", "VP Sales", "VP", HOME), Operations: lead("Scenario Planner", "For: VP Strategy, Chief of Staff, COO", "C-level", HOME) },
      { teamUrl: HOME, top: { ...lead("Related Content", "CEO", "Top", HOME) } },
    ),
    c_mix: rec(
      { Sales: lead("Ned Okafor", "VP of Sales", "VP", "https://brindlecove.test/team"), Marketing: lead("Deal Desk", "Chief Marketing Officer", "C-level", "https://brindlecove.test/team") },
      { teamUrl: "https://brindlecove.test/team", top: lead("Dara Winslow", "CEO and co-founder, Zephyrline", "Top", "https://brindlecove.test/team") },
    ),
    c_held: rec(
      {
        Sales: lead("Data Rooms", "VP Sales", "VP", HELD), Marketing: lead("Trust Center", "CMO", "C-level", HELD), Finance: lead("Cash Forecasting", "CFO", "C-level", HELD),
        Operations: lead("Board Reporting", "COO", "C-level", HELD), People: lead("Goal Setting", "Head of People", "Head", HELD),
      },
      { teamUrl: HELD },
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
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "not-people-test", RN_LEADERS: "1", RN_DIGEST_ALL: "1", RN_RADAR: "1", RN_PEOPLE_MOVES: "1", RESEND_API_KEY: "test-key", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_PUBLIC_URL: "https://post.example.com", RN_FREE_COMPANY: "off", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_np", STRIPE_WEBHOOK_SECRET: "whsec_test_np", STRIPE_PRICE_MONTH: "price_month_np", STRIPE_PRICE_YEAR: "price_year_np" });
for (const k of ["RN_ABOUT", "RN_SCAN_TEST", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_SCAN"]) delete process.env[k];
/** Every request Merlin makes is caught here: the emails are read below, nothing leaves the machine. */
const sent: { url: string; body: string }[] = [];
globalThis.fetch = (async (u: unknown, o?: { body?: unknown }) => {
  sent.push({ url: String(u), body: String(o?.body ?? "") });
  return new Response(JSON.stringify({ id: `m${sent.length}` }), { status: 200 });
}) as typeof fetch;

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
check("the log has counts only", line === "leaders: false people hidden 7, team reads that were not a team page 3, at 4 companies, arrivals 1, left because a member has them 4, titles tidied 0", line);
const once = JSON.stringify(L.c_bad);
const n = noAside();
const H = L.c_held;
check("someone a member unlocked, confirmed, has in a pipeline or added by hand is left where they are", ["Sales:Data Rooms", "Marketing:Trust Center", "Finance:Cash Forecasting", "Operations:Board Reporting"].every((x) => H.functions[x.split(":")[0]]?.name === x.split(":")[1]), H);
check("  one nobody has, beside them, is moved", !H.functions.People && H.aside?.functions?.People?.name === "Goal Setting", H.aside);
check("a second pass changes nothing", !setAside(L.c_bad, "Acme Robotics", n) && !setAside(L.c_mix, "Brindlecove", n) && n.people === 0 && JSON.stringify(L.c_bad) === once, n);
const fresh = { ...rec({ Sales: lead("Tool Catalog", "VP Sales", "VP", HOME) }), v: 0, by: 6 } as never;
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

/* A leader who was hidden, in the member's own sources: an address with no name, someone they met with no title on it. */
{
  console.log("\nWhat the member's own sources say about one who was hidden");
  process.env.RN_GOOGLE = "1";
  const met = (name: string | null, email: string) => ({ key: email, email, ...(name ? { name } : {}), meetings: 3, both: true, first: iso(60).slice(0, 10), last: iso(7).slice(0, 10), src: ["calendar"] });
  const at = (site: string, people: ReturnType<typeof met>[]) => ({ domain: site, meetings: 3, last: iso(7).slice(0, 10), people });
  const before = await t.tableInternals.mutate((d) => {
    const x = d as unknown as { network?: Record<string, unknown> };
    const had = { network: x.network };
    x.network = { ...(x.network ?? {}), m1: {
      google: { token: "sealed-made-up", email: "sal@example.com", scopes: ["https://www.googleapis.com/auth/calendar.readonly"], connectedAt: iso(40), syncedAt: iso(0), status: "ok" },
      cal: { at: iso(0), unmatched: 0, real: 4, companies: {
        c_bad: at("acme-robotics.test", [met(null, "related@acme-robotics.test")]),
        c_mix: at("brindlecove.test", [met("Dara Winslow", "dara@brindlecove.test"), met("Ned Okafor", "ned@brindlecove.test")]),
        c_fit: at("zebra.test", [met(null, "tool@zebra.test")]),
        c_ok: at("oldfield.test", [met("Lena Brandt", "lena@oldfield.test")]),
      } },
    } };
    return had;
  });
  const now = await t.loadState();
  const Net = await import("../lib/google/index");
  const Known = await import("../lib/paths/index");
  const Ways = await import("../lib/mcp/ways");
  const ids = ["c_bad", "c_mix", "c_ok", "c_fit"];
  const HEADS = /Tool Catalog|Scenario Planner|Related Content|Deal Desk/i;
  const at1 = async (id: string) => JSON.stringify([await W.wayIn("tok-sal", pub(id)), await Ways.waysIn(ctx, { company_id: pub(id) } as never), await Known.pathsLine(m, pub(id))]);
  const said1 = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await at1(id)] as const)));
  const hit = Object.values(said1).join(" ").match(/.{0,80}(Tool Catalog|Scenario Planner|Related Content|Deal Desk).{0,40}/i)?.[0];
  check("one who was hidden gives no path, though the member's own sources read like them", !hit, hit);
  const warm = JSON.stringify(await W.warmView("tok-sal"));
  check("  nor in Warm paths", !HEADS.test(warm), warm.match(/.{0,80}(Tool Catalog|Scenario Planner|Related Content|Deal Desk).{0,40}/i)?.[0]);
  const known = JSON.stringify((await Known.knownView("tok-sal") as { asks?: unknown } | null)?.asks ?? []);
  check("  and no question", !HEADS.test(known) && !/Dara/.test(known), known);
  const net = (await Net.myNetworkForClaude(m)) as unknown as { companies: { company_id: string; people: number; decision_makers: number }[] };
  const rowOf = (id: string) => net.companies.find((c) => c.company_id === pub(id));
  check("  and no entry in My Network", !HEADS.test(JSON.stringify(net)) && !HEADS.test(JSON.stringify(await Net.networkView("tok-sal"))), net);
  // The records of the leaders the member knows, one hidden and two real: the contact has no title, so only the record can say who decides.
  const leads = (id: string) => Known.knowsBy(sd, now, m).get(id)?.filter((x) => x.decides).length ?? 0;
  check("someone the member met decides only by a record that stands: the real leaders do", leads("c_ok") === 1 && rowOf("c_ok")?.decision_makers === 1, [leads("c_ok"), rowOf("c_ok")]);
  check("  and the one whose title was another company's does not", leads("c_mix") === 1 && rowOf("c_mix")?.people === 2 && rowOf("c_mix")?.decision_makers === 1 && !/Zephyrline/.test(said1.c_mix), [leads("c_mix"), rowOf("c_mix"), said1.c_mix.match(/.{60}Zephyrline/)?.[0]]);
  // Met by the very name that was taken off, with no title: the hidden record says nothing about them, here or in the count.
  await t.tableInternals.mutate((d) => {
    (d as unknown as { network: { m1: { cal: { companies: Record<string, unknown> } } } }).network.m1.cal.companies.c_fit = at("zebra.test", [met("Tool Catalog", "tool@zebra.test")]);
  });
  const again = Known.knowsBy(sd, await t.loadState(), m).get("c_fit") ?? [];
  const row = ((await Net.myNetworkForClaude(m)) as unknown as typeof net).companies.find((c) => c.company_id === pub("c_fit"));
  check("  met by the very name that was hidden: someone who works there, never one who decides", again.length === 1 && !again[0].decides && row?.people === 1 && row.decision_makers === 0, [again, row]);
  await t.tableInternals.mutate((d) => void Object.assign(d as object, before));
  delete process.env.RN_GOOGLE;
}

console.log("\nA second start, and putting one back");
await t.tableInternals.mutate((d) => void (d.flags.npSaved = true));
await t.saved();
/** Merlin started again on the same files, in a process of its own: what it logs of the clean-up, and the leaders it holds. */
const again = () => {
  const code = `import { loadState } from ${JSON.stringify(path.join(process.cwd(), "lib/table.ts"))}; const s = await loadState(); console.log("LEADERS " + JSON.stringify(s.leaders)); process.exit(0);`;
  const file = path.join(process.cwd(), "scripts", `.np-again-${process.pid}.mts`);
  writeFileSync(file, code);
  try {
    const out = execFileSync(process.execPath, ["--import", "tsx", file], { env: process.env, encoding: "utf8", maxBuffer: 1 << 26 });
    return { said: out.split("\n").filter((x) => x.startsWith("leaders: ")), leaders: out.split("\n").find((x) => x.startsWith("LEADERS "))!.slice(8) };
  } finally {
    rmSync(file, { force: true });
  }
};
s = await t.loadState();
const two = again();
check("Merlin started again on the cleaned file changes nothing and logs nothing", two.said.length === 0 && two.leaders === JSON.stringify(s.leaders), two.said);
const admin = (a: object) => t.perform("tok-sal", a as never, "").then((r) => r.message, (e: Error) => `! ${e.message}`);
process.env.RN_ADMIN_EMAILS = "";
check("only an admin can put one back", /^! Only admins/.test(await admin({ type: "adminLeaderBack", companyId: pub("c_fit") })));
process.env.RN_ADMIN_EMAILS = "sal@example.com";
const who = await admin({ type: "adminLeaderBack", companyId: pub("c_fit") });
check("an admin sees who is hidden at a company", who === "Hidden at Zebra Systems: Sales: Tool Catalog, VP Sales.", who);
const backSaid = await admin({ type: "adminLeaderBack", companyId: pub("c_fit"), seat: "Sales" });
s = await t.loadState();
check("  and puts one back", backSaid === "Tool Catalog is back at Zebra Systems." && s.leaders!.c_fit.functions.Sales?.name === "Tool Catalog" && !s.leaders!.c_fit.aside?.functions?.Sales, backSaid);
check("  once: a second tap says so", /^! Nobody is hidden/.test(await admin({ type: "adminLeaderBack", companyId: pub("c_fit"), seat: "Sales" })));
await t.saved();
const three = again();
check("  they stay after another start", three.said.length === 0 && JSON.parse(three.leaders).c_fit.functions.Sales?.name === "Tool Catalog", three.said);
await t.saveLeaders([{ companyId: "c_fit", status: "none", ok: true, functions: {}, pages: 2, team: true, teamUrl: "https://zebra.test/team", shown: ["zebra.test/", "zebra.test/team"], why: "no leaders found", url: "https://zebra.test/" } as never], null, iso(0));
s = await t.loadState();
check("  and after the site is read again without them", s.leaders!.c_fit.functions.Sales?.name === "Tool Catalog" && !(s.leaderDepartures ?? []).some((x) => x.companyId === "c_fit"), s.leaders!.c_fit);
process.env.RN_ADMIN_EMAILS = "";
await t.tableInternals.mutate((d) => void (delete d.leaders!.c_fit.functions.Sales));

console.log("\nThe next read");
await t.saveLeaders([{ companyId: "c_bad", status: "none", ok: true, functions: {}, pages: 1, team: false, why: "no leaders found", url: HOME } as never], null, iso(0));
s = await t.loadState();
check("what was set aside is kept through the next read, and stays out", s.leaders!.c_bad.aside?.functions?.Sales?.name === "Tool Catalog" && !Object.keys(s.leaders!.c_bad.functions).length, s.leaders!.c_bad);
check("its going is no departure", !(s.leaderDepartures ?? []).some((x) => x.companyId === "c_bad"), s.leaderDepartures);

/* ---------- mail ---------- */

console.log("\nWhat goes out by email");
await t.tableInternals.mutate((d) => {
  // The member follows everything there is, so an alert that could name one would.
  d.leaderArrivals = [...(d.leaderArrivals ?? []), ...["c_bad", "c_mix"].flatMap((c) => ["Sales", "Marketing", "Executive"].map((fn) => ({ companyId: c, fn, kind: "full-time", level: "VP", at: iso(0) }))), { companyId: "c_ok", fn: "Sales", kind: "full-time", level: "Head", at: iso(0) }] as never;
  d.follows.m1 = ["c_bad", "c_mix", "c_ok"];
  // Their own connections file has people of every one of those names, at another company before.
  const row = (f: string, l: string) => ({ f, l, c: "Quillport", on: "2020-01-01" });
  (d as { paths?: unknown }).paths = { m1: { linkedin: { at: iso(1), rows: [row("Tool", "Catalog"), row("Deal", "Desk"), row("Dara", "Winslow"), row("Lena", "Brandt")] } } };
});
sent.length = 0;
const post = (n: number, company: string, website: string) => ({ key: `np${n}`, company, domain: website, title: "Fractional VP Sales", function: "Sales", type: "Fractional", url: `https://jobs.example.com/np${n}`, source: "boardx", postedAt: iso(0), seenAt: iso(0) });
await t.applyScan({ roles: [post(1, "Acme Robotics", "acme-robotics.test"), post(2, "Brindlecove", "brindlecove.test")], sources: [{ source: "boardx", fetched: 2, matched: 2 }] } as never);
const mailed = await t.sendDigests(undefined, "https://post.example.com");
const R = await import("../lib/radar");
const ball = await R.runRadar({ force: true, origin: "https://post.example.com" });
await R.radarInstant().catch(() => 0);
const E = await import("../lib/notify/events");
await E.afterScan(new Date().toISOString());
for (const n of [0, 1, 8]) await E.afterWatch(Date.now() + n * DAY, "https://post.example.com");
const G = await import("../lib/grow");
await G.growTick(Date.now(), "https://post.example.com").catch(() => undefined);
await (await import("../lib/notify")).settled();
const mail = sent.filter((x) => /resend|mail/i.test(x.url));
const FALSE = /Tool Catalog|Scenario Planner|Related Content|Deal Desk|Dara Winslow|Goal Setting/;
const subjects = mail.map((x) => (JSON.parse(x.body) as { subject?: string }).subject);
check("the weekly email went out, on the new roles at these companies", mailed === 1 && mail.some((x) => /2 new Sales roles opened this week/.test(x.body)), subjects);
check("so did Crystal Ball's, and the one on someone they know in a new job", ball.emails === 1 && subjects.some((x) => /Crystal Ball/.test(x ?? "")) && mail.some((x) => /Lena Brandt, someone you know, is a new Sales leader/.test(x.body)), subjects);
check(`none of the ${mail.length} emails sent names one of them (${subjects.join(" | ")})`, mail.length > 0 && !mail.some((x) => FALSE.test(x.body)), mail.find((x) => FALSE.test(x.body))?.body.slice(0, 500));
const KV = await import("../lib/notify/knownView");
s = await t.loadState();
const told = KV.newLeadersIn(s, t.tableInternals.graph(sd, s) as never, () => true).map((x) => x.nameKey);
check("the alert \"someone you know has a new job\" has only real new leaders to tell of", told.some((x) => /lena/.test(x)) && !told.some((x) => /tool|deal|related|dara|scenario|goal/.test(x)), told);

/* ---------- deciding ---------- */

console.log("\nWho decides on a fractional hire");
const may = (title: string, fn: string, c = "Acme Robotics") => D.mayDecide(title, fn, c);
const yes: [string, string][] = [["CEO", "Sales"], ["Founder", "Sales"], ["Co-founder and CTO", "Sales"], ["COO", "Operations"], ["Chief Operating Officer", "RevOps"], ["VP of Sales", "Sales"], ["Chief Revenue Officer", "Sales"], ["Head of Marketing", "Marketing"], ["CFO", "Finance"], ["VP Engineering", "Technology"], ["Owner", "People"]];
check("the CEO, a founder and who leads the function, the COO for Operations and RevOps", yes.every(([a, b]) => may(a, b)), yes.filter(([a, b]) => !may(a, b)));
const no: [string, string][] = [["Director, Software Engineering", "Sales"], ["Director of Development", "Sales"], ["VP Engineering", "Sales"], ["CFO", "Sales"], ["COO", "Sales"], ["Chief Operating Officer", "Finance"], ["Head of Sales Engineering", "Sales"], ["Product Owner", "Sales"], ["Chief of Staff to the CEO", "Sales"], ["Sales Associate", "Sales"]];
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
check("  nor at a company of 11 to 50 with nobody in sales, when no post says so", !firsts(roleAt("11–50")), roleAt("11–50")?.lines);
check("  when the post says so, it is", firsts(roleAt("11–50", [], { first: 1 })), roleAt("11–50", [], { first: 1 })?.lines);
const P = await import("../lib/radar/present");
const sb = (build: object) => P.signalWords({ kind: "sales-build", fn: "Sales", why: "", build, co: { name: "Acme" } } as never, "");
check("Crystal Ball's own line: how many, never its first", [sb({ from: 0, to: 2 }), sb({ from: 0, to: 2, first: false }), sb({ from: 0, to: 1, first: false }), sb({ from: 2, to: 4 })].join("|") === "Posted 2 full-time sales roles|Posted 2 full-time sales roles|Posted a full-time sales role|Posted 4 full-time sales roles", [sb({ from: 0, to: 2 }), sb({ from: 0, to: 2, first: false }), sb({ from: 0, to: 1, first: false }), sb({ from: 2, to: 4 })]);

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
  const track = (n: number, companyId: string, source: string) => {
    const id = `e_np${n}`;
    d.engagements.push({ id, companyId, by: "scan", at: iso(4) } as never);
    for (const [f, v] of [["function", "Sales"], ["type", "Fractional"], ["role", "Fractional VP Sales"], ["status", "Open role"]]) d.values[`${id}.${f}`] = { value: v, by: "scan", at: iso(4), status: "live" } as never;
    d.scan.roles[`track${n}`] = { engagementId: id, companyId, firstSeen: iso(4), lastSeen: iso(3), closedAt: null, url: `https://apply.workable.com/j/T${n}`, source } as never;
  };
  track(91, "c_bad", "careers:workable");
  track(92, "c_bad", "boardx");
  track(93, "c_ok", "careers:workable");
  // Paid for on the wrong role, after it was last seen.
  d.ledger.push({ memberId: "m1", delta: -1, reason: "unlock", ref: "e_np91.role", at: iso(1) } as never);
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
check("the log has counts only", said.includes("career feeds: 1 boards were another company's, hidden with 1 roles, 1 open roles closed, 1 unlocks paid back"), said);
const open = (n: number) => !s.scan.roles[`track${n}`].closedAt && s.values[`e_np${n}.status`].value === "Open role";
check("the open role it made closes in the same scan; one from another board, and another company's own, stay open", !open(91) && s.values["e_np91.status"].value === "Closed" && open(92) && open(93), [91, 92, 93].map((x) => [s.scan.roles[`track${x}`], s.values[`e_np${x}.status`]]));
check("  what a member paid to see it comes back", s.ledger.some((x) => x.reason === "refund" && x.ref === "e_np91.role" && x.delta === 1));
await t.applyScan({ roles: [], sources: [{ source: "careers:workable", fetched: 5, matched: 5 }] } as never);
s = await t.loadState();
check("  and the scan that follows leaves it closed", !open(91), s.scan.roles.track91);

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
const f = (await J.findClients(ctx, { limit: 10 })) as { clients: { company_id: string }[]; how_to_use: string };
const order = f.clients.map((c) => c.company_id);
check("find_clients leads with the company of 51 to 200, the ones of 1,001+ after", order.includes(pub("c_fit")) && ["c_bigone", "c_bigtwo"].every((x) => order.indexOf(pub(x)) > order.indexOf(pub("c_fit"))), order.map((x) => seed.companies.find((y) => pub(y.id) === x)?.id));
check("  and says so", /ideal client first/.test(f.how_to_use));

const src = readFileSync(path.join(process.cwd(), "lib/mcp/tools.ts"), "utf8") + readFileSync(path.join(process.cwd(), "lib/radar/match.ts"), "utf8") + readFileSync(path.join(process.cwd(), "lib/leaders/types.ts"), "utf8");
check('no line says "We haven\'t checked"', !/^(?!\s*(\/\/|\*|\/\*)).*we haven['’]t checked/im.test(src));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "passed"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
