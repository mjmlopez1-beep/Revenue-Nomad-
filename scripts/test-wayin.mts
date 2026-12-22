/**
 * How you get in (owner, Dec 16, 2026, "UI issue"): the company page's way-in card, warm first, a cold note said
 * honestly, one seat title everywhere, and a map that fits its card on a phone.
 *
 *   npx tsx scripts/test-wayin.mts                                    the in-process checks
 *   BASE=http://localhost:PORT SEED_FILE=<made-up seed> npx tsx scripts/test-wayin.mts   also the browser checks
 *   WAYIN_SHOTS=<dir>                                                 screenshots of each case at 390 and 1440
 *
 * In process (pure modules and the components' source):
 *   1. seat titles (lib/seatTitle.ts): "Chief Marketing Officer - Fractional" is "Fractional CMO"; "Fractional" once, no
 *      stray hyphen, bracket or comma, the known letters in capitals, a function when there is no usable role;
 *   2. a fractional who worked there reads "Joshua is their Fractional CMO" with "Since May 2026" under it, never the
 *      title twice (coIntel.ts seatWays, seatWayDates);
 *   3. a cold note (nobody in between, never met) is not a way in: no count, a headline that names the person ("Write to
 *      Alharith directly"), never a bare "them", one line of 12 words or fewer, no "Unverified tie" and no source under
 *      "You have never met";
 *   4. a fractional who worked there, by name, leads a cold note, on the card and in the one decision every page shares
 *      (lib/wayIn.ts: Home's moves, Crystal Ball, the company page's summary and its evidence);
 *   5. the copy rules: no em dash, no headline opening on a bare It, This or them.
 *
 * In Chromium (BASE and SEED_FILE: scripts/test-all.sh starts the server on the journey's made-up seed and state), as
 * the journey's Pro member at 390 and 1440, a company page with its way in answered by made-up routes (GET /api/paths
 * ?way=, intercepted) and, for the warm case, a made-up fractional on one of its seats (GET /api/table, intercepted):
 *   - the map: no node label over another, over the legend or past the map; nothing past the card's edges; no
 *     horizontal scroll; a long name wraps to two lines instead of an ellipsis;
 *   - the cold-only case: the headline, no "way in" count, no "them";
 *   - the warm case: the fractional leads, the cold note after it, the title normalized, no "Fractional" twice.
 * Every person and company is made up.
 */
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { EM_DASH } from "./copyRules.mts";
import type { RouteView } from "../lib/paths/types";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1200)}`);
};
const src = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

const { seatTitle, shortSeatRole } = await import("../lib/seatTitle");
const CI = await import("../app/post/ui3/coIntel");
const M = await import("../app/post/ui3/relmapModel");
const W = await import("../lib/wayIn");
const OV = await import("../app/post/ui3/oppView");
const P = await import("../lib/partners");
const MV = await import("../lib/moves");

/* ---------- 1. seat titles ---------- */
console.log("\n1. One seat title everywhere");
const TITLES: [string | null, string | null, string][] = [
  ["Chief Marketing Officer - Fractional", null, "Fractional CMO"],
  ["Chief Marketing Officer – Fractional", null, "Fractional CMO"],
  ["Chief Marketing Officer — Fractional", null, "Fractional CMO"],
  ["Chief Marketing Officer (Fractional)", null, "Fractional CMO"],
  ["Fractional Chief Marketing Officer", null, "Fractional CMO"],
  ["Fractional CMO", null, "Fractional CMO"],
  ["fractional cmo", null, "Fractional CMO"],
  ["FRACTIONAL CFO", null, "Fractional CFO"],
  ["CFO (Fractional)", null, "Fractional CFO"],
  ["(Fractional) VP of Sales", null, "Fractional VP of Sales"],
  ["Fractional - Head of Growth", null, "Fractional Head of Growth"],
  ["Head of RevOps, fractional", null, "Fractional Head of RevOps"],
  ["Vice President of Sales | Fractional", null, "Fractional VP of Sales"],
  ["Fractional: COO", null, "Fractional COO"],
  ["Fractional Fractional CMO", null, "Fractional CMO"],
  ["Chief Revenue Officer - Fractional", null, "Fractional CRO"],
  ["Chief Financial Officer [Fractional]", null, "Fractional CFO"],
  ["Interim CTO", null, "Fractional CTO"],
  ["Part-time Controller", null, "Fractional Controller"],
  ["VP Sales - Fractional - Remote", null, "Fractional VP Sales"],
  ["Chief People Officer (fractional)", null, "Fractional Chief People Officer"],
  ["Fractional Marketing Lead", "Marketing", "Fractional Marketing Lead"],
  ["- Fractional", "Marketing", "Fractional Marketing lead"],
  ["Fractional", "Finance", "Fractional Finance lead"],
  [null, "Sales", "Fractional Sales lead"],
  [null, null, "Fractional"],
  ["Req 123456 Fractional CMO", "Marketing", "Fractional Marketing lead"],
];
const bad = TITLES.map(([r, f, want]) => ({ r, got: seatTitle(r, f), want })).filter((x) => x.got !== x.want);
check(`${TITLES.length} title variants read as one title (Fractional once, no stray hyphen)`, !bad.length, bad);
const all = TITLES.map(([r, f]) => seatTitle(r, f));
check("never Fractional twice, never a dangling hyphen, bracket or comma", all.every((t) => (t.match(/fractional/gi) ?? []).length === 1 && !/(^|\s)[-–—|,:]|[-–—|,:](\s|$)|[()[\]]/.test(t)), all);
check("the role alone for a sentence: \"their fractional CMO\" (Home's drafted notes)", shortSeatRole("Chief Marketing Officer - Fractional") === "CMO" && MV.hiredWords("Chief Marketing Officer - Fractional", "Marketing") === "their fractional CMO", MV.hiredWords("Chief Marketing Officer - Fractional", "Marketing"));
check("a seat in a note: \"the fractional CMO seat\", never the suffix", P.seatWords("Chief Marketing Officer - Fractional", "Marketing") === "the fractional CMO seat" && P.seatWords("Fractional CFO", "Finance") === "the fractional CFO seat", P.seatWords("Chief Marketing Officer - Fractional", "Marketing"));
check("the company page's seat titles read it (coIntel.ts seatWhat)", CI.seatWhat("Chief Marketing Officer - Fractional", "Marketing") === "Fractional CMO");

/* ---------- 2. a fractional who worked there, short ---------- */
console.log("\n2. A fractional who worked there, short");
const seat = (over: Partial<import("../app/post/ui3/coIntel").SeatLine>): import("../app/post/ui3/coIntel").SeatLine =>
  ({ id: "e1", e: { id: "e1", cells: {}, people: [] } as never, fn: "Marketing", role: "Chief Marketing Officer - Fractional", what: seatTitle("Chief Marketing Officer - Fractional", "Marketing"), holder: "named", name: "Joshua Quillqa", active: true, start: "2026-05", end: null, endYear: null, member: false, you: false, invite: null, rival: false, ...over }) as never;
const [now] = CI.seatWays([seat({})]);
check('"Joshua is their Fractional CMO", the first name and the title once', now.line === "Joshua is their Fractional CMO", now.line);
check('the line under it: "Since May 2026", never the title again', CI.seatWayDates(now.s) === "Since May 2026" && !/Fractional|Chief/.test(CI.seatWayDates(now.s) ?? ""), CI.seatWayDates(now.s));
const [past] = CI.seatWays([seat({ active: false, start: "2024-02", end: "2025-11", endYear: "2025", member: true })]);
check('a past one: "Joshua was their Fractional CMO", "Feb 2024 to Nov 2025 · On Merlin"', past.line === "Joshua was their Fractional CMO" && CI.seatWayDates(past.s) === "Feb 2024 to Nov 2025 · On Merlin", [past.line, CI.seatWayDates(past.s)]);
const [anon] = CI.seatWays([seat({ name: null, holder: "company" })]);
check("not named yet: described, never named, the title once", anon.line === "Their current Fractional CMO could open the door." && (anon.line.match(/Fractional/g) ?? []).length === 1, anon.line);
const people = src("app/post/ui3/CompanyPeople.tsx");
check("the list draws the line and seatWayDates under it, not the raw role", /<b title=\{w\.s\.name \?\? undefined\}>\{w\.line\}<\/b>/.test(people) && /seatWayDates\(w\.s\)/.test(people) && !/\[w\.s\.role \?\? \(w\.s\.fn/.test(people));
check("the seats panel and the holder card show the normalized title, never s.role raw", !/\{s\.role \?\? \(s\.fn/.test(people) && /s\.role \|\| s\.fn \? s\.what/.test(people));

/* ---------- 3. a cold note is not a way in ---------- */
console.log("\n3. A cold note, said honestly");
const you = { role: "you" as const, label: "You", sub: "VP Sales", initials: "Y" };
const alharith = { role: "target" as const, label: "Alharith Quillfeatherqa", sub: "Co-founder · decides", initials: "AQ" };
const R = (over: Partial<RouteView> & Pick<RouteView, "nodes" | "links">): RouteView =>
  ({ id: "r", short: "", title: "", kind: "", chain: "You → them", between: over.nodes.length - 2, decides: true, est: 20, way: "Long shot", type: "Direct outreach", why: "", how: [], steps: [], because: "", ...over }) as RouteView;
const cold = R({ id: "cold", src: "direct", level: "cold", nodes: [you, alharith], links: [{ band: "Cold", rel: null, none: true, level: "cold", strength: 0.1, words: "You have never met", from: "Merlin's company records" }] });
const intro = R({ id: "intro", src: "google", level: "warm", type: "Warm intro", nodes: [you, { role: "person", label: "Priya Lanternqa", sub: "VP Operations there", initials: "PL" }, alharith], links: [{ band: "Strong", rel: "Strong", level: "warm", strength: 0.9, words: "4 meetings, last Nov 29", from: "Your Google contacts and calendar" }, { band: "Good", rel: null, level: "warm", strength: 0.6, words: "Work together", from: "Merlin's company records" }] });
check("a direct note to someone never met is cold; an introduction is not", M.isColdRoute(cold) && !M.isColdRoute(intro));
check("no count for a cold note alone (never \"1 way in\")", M.wayCount([cold], "Alterionqa") === null, M.wayCount([cold], "Alterionqa"));
check("only warm routes count", M.wayCount([intro, cold], "Alterionqa") === "1 way in at Alterionqa · to Alharith", M.wayCount([intro, cold], "Alterionqa"));
const coldHead = M.wayHead({ routes: [cold], holders: [] });
check('cold only: the headline names the person, "Write to Alharith directly"', coldHead === "Write to Alharith directly", coldHead);
check("never a bare them, It or This, never \"way in\" for a cold note", !/\bthem\b|^(It|This)\b|way in/i.test(coldHead));
const line = M.coldLine(cold);
check(`the one line under it says why, ${words(line)} words (12 or fewer), not the headline again`, words(line) <= 12 && line !== coldHead && /Alharith/.test(line), line);
const locked = R({ ...cold, nodes: [you, { role: "target", label: "Their CEO", sub: null, initials: "?", locked: true }] });
check('a locked person is said by what they are: "Write to their CEO directly"', M.wayHead({ routes: [locked], holders: [] }) === "Write to their CEO directly", M.wayHead({ routes: [locked], holders: [] }));
const ev = M.evidenceLines(cold, null);
check("no source under \"You have never met\" (it rests on nothing)", ev[0].source === null && ev[0].when === null, ev);
const rm = src("app/post/ui3/RelMap.tsx");
check('the map says "No tie yet" for a cold note, never "Unverified tie"', /isColdRoute\(route\) \? "No tie yet"/.test(rm) && !/Write to them yourself/.test(rm));
check("the map's count is warm routes only, and none says nothing", /wayCount\(shown, company\)/.test(rm) && /\{count && \(/.test(rm) && !/pathsHead\(shown\.length/.test(rm));
check("a cold note is drawn as no tie (dotted), never the solid green of a relationship", /rm-line\.cold/.test(src("app/post/ui3/relmap.css")) && /data-rm-line=\{cold \? "none"/.test(rm));

/* ---------- 4. warm first ---------- */
console.log("\n4. A fractional who works there now leads a note to who decides; one who left never does (owner audit, Dec 22, 2026)");
const joshua = [{ first: "Joshua", now: true }];
const left = [{ first: "Joshua" }];
check("lead: a warm route, then a fractional there now by name, then a cold note, then one who left or is not named", M.wayLeadOf({ routes: [cold], holders: left }) === "cold" && M.wayLeadOf({ routes: [], holders: left }) === "holder" && M.wayLeadOf({ routes: [intro, cold], holders: joshua }) === "route" && M.wayLeadOf({ routes: [cold], holders: joshua }) === "holder" && M.wayLeadOf({ routes: [cold], holders: [{ first: null }] }) === "cold" && M.wayLeadOf({ routes: [], holders: [{ first: null }] }) === "holder" && M.wayLeadOf({ routes: [], holders: [] }) === "none" && M.wayLeadOf({ routes: [], holders: [], hidden: true }) === "locked");
const warmHead = M.wayHead({ routes: [cold], holders: joshua });
check('the warm case\'s headline names who: "Joshua is your warm way in"', warmHead === "Joshua is your warm way in", warmHead);
check("two named: counted, never a bare them", M.wayHead({ routes: [cold], holders: [{ first: "Joshua", now: true }, { first: "Mara", now: true }], numWord: (n) => String(n) }) === "2 fractionals who worked there know the way in");
check("a warm route keeps its headline", M.wayHead({ routes: [intro, cold], holders: joshua }) === "One introduction gets you in");
check("the one decision (lib/wayIn.ts): a fractional there now before who decides, one who left or is locked after", W.wayInKind({ buyer: true, holder: true, thereNow: true }) === "holder" && W.wayInKind({ buyer: true, holder: true }) === "buyer" && W.wayInKind({ know: true, thereNow: true }) === "know" && W.wayInKind({ intro: true, thereNow: true }) === "intro");
check("the company page's evidence: a holder there now leads a cold note to who decides, one who left does not", OV.wayOfRoute(cold, { name: "Joshua Quillqa", member: false, now: true }, null).kind === "holder" && OV.wayOfRoute(cold, { name: "Joshua Quillqa" }, null).kind === "buyer" && OV.wayOfRoute(cold, null, null).kind === "buyer" && OV.wayOfRoute(intro, { name: "Joshua Quillqa" }, null).kind === "intro");
check("the company page's summary reads the same decision", CI.companyWayKind({ between: 0, src: "direct" }, 1, true) === "holder" && CI.companyWayKind({ between: 0, src: "direct" }, 1, false) === "buyer");
const wayin = src("app/post/ui3/WayIn.tsx");
const company = src("app/post/ui3/Company.tsx");
check("the company page draws the card from WayIn.tsx, with the there-now decision", /<WayInCard/.test(company) && /companyWayKind\(best, sways\.length, sways\.some\(\(w\) => !!w\.s\.name && w\.s\.active\)\)/.test(company));
check("the card: the map gets warm routes only; the cold note is its own row after the warm ways", /<RelMap routes=\{warm\}/.test(wayin) && /lead === "holder" \? \([\s\S]{0,600}<SeatWayList[\s\S]{0,600}<ColdRow[^>]*lead=\{false\}/.test(wayin));
check("Full path only when there is a path to show", /lead === "route" && \(\s*<button[^>]*onClick=\{onFull\}/.test(wayin));
check("buttons say 2 to 4 words", [...wayin.matchAll(/<button[^>]*>\s*(?:<Ic[^>]*\/>\s*)?([A-Z][^<{]*?)\s*(?:<Ic[^>]*\/>\s*)?<\/button>/g)].every((m) => words(m[1]) >= 2 && words(m[1]) <= 4), [...wayin.matchAll(/<button[^>]*>\s*(?:<Ic[^>]*\/>\s*)?([A-Z][^<{]*?)\s*(?:<Ic[^>]*\/>\s*)?<\/button>/g)].map((m) => m[1]));
check('"People on Merlin" says what it is: Merlin\'s company records', !/People on Merlin/.test(src("lib/paths/types.ts")) && /direct: "Merlin's company records"/.test(src("lib/paths/types.ts")));

/* ---------- 5. the copy rules ---------- */
console.log("\n5. The copy rules");
const heads = [coldHead, warmHead, line, M.wayHead({ routes: [], holders: [] }), M.wayHead({ routes: [], holders: [], hidden: true }), M.wayHead({ routes: [], holders: [{ first: null }] }), now.line, past.line, anon.line, CI.seatWayDates(now.s) ?? ""];
check("no em dash in the card's words or source", !heads.some((h) => EM_DASH.test(h)) && !EM_DASH.test(wayin.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), heads);
check("no headline opens on a bare It, This or them", heads.every((h) => !/^(It|This|Them)\b/.test(h) && !/\bthem\b/.test(h)), heads);
check("the map's headline when it loads names the company, never the wait line twice", /Finding your way in at \$\{company\}/.test(wayin) && /Wait line="Finding your warm path"/.test(wayin));

/* ---------- the browser ---------- */
const BASE = (process.env.BASE || "").replace(/\/$/, "");
const SEED_FILE = process.env.SEED_FILE || "";
const SHOTS = process.env.WAYIN_SHOTS || "";

/* eslint-disable @typescript-eslint/no-explicit-any */
async function playwright(): Promise<any> {
  const { createRequire } = await import("node:module");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
}

/** The way in the page is answered with, per case (made up). */
function wayOf(id: string, name: string, routes: RouteView[]) {
  return { way: { on: true, id, name, locked: false, facts: "", decider: null, hired: null, openRole: null, routes, hidden: 0, plan: null, explain: "", following: false, peers: 0, fn: null } };
}
const longTarget = { role: "target" as const, label: "Alharith Quillfeatherington-Hussainqa", sub: "Co-founder and Chief Executive · decides", initials: "AQ" };
const mapRoutes: RouteView[] = [
  R({ id: "m1", src: "google", level: "warm", type: "Warm intro", nodes: [you, { role: "person", label: "Priya Lanternqa", sub: "VP Operations there", initials: "PL" }, longTarget], links: intro.links }),
  R({ id: "m2", src: "fellow", level: "warm", type: "Warm intro", nodes: [you, { role: "person", label: "Bartholomew Wellingtonqa", sub: "Peer on Merlin", initials: "BW" }, longTarget], links: intro.links }),
  R({ id: "m3", src: "linkedin", level: "known", type: "Good path", nodes: [you, { role: "person", label: "Casey Brightqa", sub: "Head of Partnerships there", initials: "CB" }, { role: "target", label: "Dana Ruizqa", sub: "CFO · decides", initials: "DR" }], links: intro.links }),
];
const coldOnly = [R({ ...cold, nodes: [you, longTarget] })];

/** In the page: every overlap and overflow the card could have. */
const PROBE = String.raw`(() => {
  const card = document.querySelector("section.wi");
  if (!card) return { card: false };
  const r = (e) => e.getBoundingClientRect();
  const cr = r(card);
  const over = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
  const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden";
  const labels = [...card.querySelectorAll(".rm-lbl")].filter(vis);
  const rings = [...card.querySelectorAll(".rm-ring")].filter(vis);
  const legend = card.querySelector(".rm-legend");
  const graph = card.querySelector(".rm-graph");
  const hits = [];
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) if (over(r(labels[i]), r(labels[j]))) hits.push("label/label " + labels[i].innerText.slice(0, 20) + " | " + labels[j].innerText.slice(0, 20));
    for (const g of rings) if (!g.parentElement.contains(labels[i]) && over(r(labels[i]), r(g))) hits.push("label/avatar " + labels[i].innerText.slice(0, 20));
    if (legend && over(r(labels[i]), r(legend))) hits.push("label/legend " + labels[i].innerText.slice(0, 20));
    if (graph && r(labels[i]).bottom > r(graph).bottom + 1) hits.push("label past the map " + labels[i].innerText.slice(0, 20));
  }
  const out = [];
  for (const e of card.querySelectorAll("*")) {
    if (!vis(e) || e.closest("svg") || e.closest("[role=dialog]")) continue;
    const b = r(e);
    if (!b.width || !b.height) continue;
    if (b.left < cr.left - 1 || b.right > cr.right + 1) out.push((e.className && typeof e.className === "string" ? e.className.split(" ")[0] : e.tagName) + " " + Math.round(b.left - cr.left) + ".." + Math.round(b.right - cr.left) + " of " + Math.round(cr.width));
  }
  // A name cut short only counts when every word of it would fit the label's width (two lines of whole words had room):
  // one word wider than the node is cut, its full name on hover and in the panel.
  const ctx2d = document.createElement("canvas").getContext("2d");
  const cut = [...card.querySelectorAll(".rm-nm")].filter((e) => {
    if (!(e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2)) return false;
    const cs = getComputedStyle(e);
    ctx2d.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
    const full = e.closest(".rm-lbl")?.getAttribute("title") || e.innerText;
    const ws = full.split(/\s+/).map((x) => ctx2d.measureText(x).width);
    return ws.length <= 2 && Math.max(...ws) <= e.clientWidth;
  }).map((e) => e.innerText);
  const pad = (sel) => { const e = card.querySelector(sel); return e ? Math.round(r(e).left - cr.left) : null; };
  return {
    card: true,
    head: (card.querySelector("[data-wi-head]")?.innerText || "").trim(),
    text: card.innerText,
    lead: card.getAttribute("data-way-lead"),
    count: card.querySelector(".rm-count")?.innerText ?? null,
    hits, out, cut,
    lefts: { head: pad("[data-wi-head]"), field: pad(".rm-count, .rm-graph"), panel: pad(".rm-eyebrow"), more: pad(".wi-more .cvw-list > li, .wi-more .m-eyebrow") },
    scroll: document.documentElement.scrollWidth > window.innerWidth + 1,
    order: [...card.querySelectorAll("[data-seatway], [data-wi-cold]")].map((e) => (e.hasAttribute("data-wi-cold") ? "cold" : "holder")),
  };
})()`;

async function browser() {
  if (!BASE || !SEED_FILE) {
    console.log("\nSKIP the browser checks: set BASE and SEED_FILE (the journey's made-up seed)");
    return;
  }
  const seed = JSON.parse(readFileSync(SEED_FILE, "utf8"));
  if (!seed.members.every((x: any) => /@example\.com$/.test(x.email))) throw new Error("refusing to run: the seed is not the made-up one");
  console.log("\n6. In Chromium, at 390 and 1440");
  const token = seed.members[61].token;
  const H = { cookie: `rn_table=${token}` };
  const view = (await (await fetch(`${BASE}/api/table`, { headers: H })).json()) as { me?: { function?: string | null }; companies: { id: string; name: string | null; hidden?: boolean; engagements?: unknown[] }[] };
  const co = view.companies.find((c) => !c.hidden && c.name && (c.engagements ?? []).length) ?? view.companies.find((c) => !c.hidden && c.name);
  check("a company the member can see, on the made-up seed", !!co, view.companies.length);
  if (!co) return;
  // The warm case's fractional, made up: a CMO seat ("Chief Marketing Officer - Fractional") unless the member is in
  // Marketing (then it would be their client, never a way in): a CRO seat.
  const mkt = (view.me?.function ?? "") === "Marketing";
  const holderRole = mkt ? "Chief Revenue Officer - Fractional" : "Chief Marketing Officer - Fractional";
  const holderTitle = mkt ? "Fractional CRO" : "Fractional CMO";
  const pw = await playwright();
  const br = await pw.chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const cases: { k: "map" | "cold" | "warm"; routes: RouteView[]; holder: boolean }[] = [
    { k: "map", routes: mapRoutes, holder: false },
    { k: "cold", routes: coldOnly, holder: false },
    { k: "warm", routes: coldOnly, holder: true },
  ];
  for (const w of [390, 1440]) {
    for (const c of cases) {
      const ctx = await br.newContext(w < 500 ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
      await ctx.addCookies([{ name: "rn_table", value: token, url: BASE }]);
      const pg = await ctx.newPage();
      await pg.route(/\/api\/paths\?(.*&)?way=/, (rt: any) => rt.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(wayOf(co.id, co.name!, c.routes)) }));
      // The table view: the warm case puts a made-up fractional on the company's seats; the others take its seats off,
      // so the card shows the routes alone.
      await pg.route(/\/api\/table(\?|$)/, async (rt: any) => {
        if (rt.request().method() !== "GET") return rt.continue();
        const res = await rt.fetch();
        let j: any;
        try {
          j = await res.json();
        } catch {
          return rt.fulfill({ response: res });
        }
        for (const x of j?.companies ?? []) {
          if (x.id !== co.id || !Array.isArray(x.engagements)) continue;
          const open = x.engagements.filter((e: any) => e.cells?.status?.v === "Open role" || e.source === "Demand scan");
          x.engagements = c.holder
            ? [
                ...open,
                { id: "e_wayin_qa", source: "Seat scan", verified: false, people: [], cells: { source: { s: "value", v: "Seat scan", ver: 0 }, function: { s: "value", v: mkt ? "Sales" : "Marketing", ver: 0 }, role: { s: "value", v: holderRole, ver: 0 }, type: { s: "value", v: "Fractional", ver: 0 }, status: { s: "value", v: "Active", ver: 0 }, start: { s: "value", v: "2026-05", ver: 0 }, end: { s: "value", v: "Ongoing", ver: 0 }, operator: { s: "value", v: "Joshua Quillqa", ver: 0 } } },
              ]
            : open;
        }
        return rt.fulfill({ response: res, json: j });
      });
      const where = `${w} ${c.k}`;
      try {
        await pg.goto(`${BASE}/?c=${encodeURIComponent(co.id)}`, { waitUntil: "networkidle", timeout: 45000 });
        await pg.waitForSelector("section.wi[data-way-lead]:not([data-way-lead='wait'])", { timeout: 20000 });
      } catch (e) {
        check(`${where}: the company page and its way in load`, false, String(e).slice(0, 200));
        await ctx.close();
        continue;
      }
      await pg.waitForTimeout(900);
      const card = pg.locator("section.wi");
      await card.scrollIntoViewIfNeeded();
      const res: any = await pg.evaluate(PROBE);
      // The screenshot shows the card alone: the page's fixed bars (the phone's bottom bar) are hidden for it.
      if (SHOTS) {
        await pg.evaluate(() => {
          for (const e of document.querySelectorAll<HTMLElement>("body *")) if (/fixed|sticky/.test(getComputedStyle(e).position) && !e.closest("section.wi")) e.style.visibility = "hidden";
        });
        // Tall enough for the whole card: the page scrolls inside its own frame, where a taller element shoots short.
        await pg.setViewportSize({ width: w < 500 ? 390 : 1440, height: 3000 });
        await pg.waitForTimeout(400);
        await card.screenshot({ path: path.join(SHOTS, `wayin-after-${c.k}-${w}.png`) });
      }
      check(`${where}: nothing past the card's edges, no sideways scroll`, res.card && !res.out.length && !res.scroll, { out: res.out.slice(0, 8), scroll: res.scroll });
      check(`${where}: one left edge (headline, map, panel and rows on the card's padding)`, Object.values(res.lefts).filter((x) => x !== null).every((x) => x === res.lefts.head), res.lefts);
      if (c.k === "map") {
        check(`${where}: no node label over another, an avatar, the legend or past the map`, !res.hits.length, res.hits);
        check(`${where}: a long name wraps to two lines, never cut while there is room`, !res.cut.length, res.cut);
        check(`${where}: the count is the warm routes`, /^3 ways in at /.test(res.count ?? ""), res.count);
      }
      if (c.k === "cold") {
        check(`${where}: the headline names who, "Write to Alharith directly"`, res.head === "Write to Alharith directly" && res.lead === "cold", [res.head, res.lead]);
        check(`${where}: no "way in" count, no "them", no "Unverified tie", no "People on Merlin"`, res.count === null && !/\bways? in at\b/i.test(res.text) && !/\bthem\b/.test(res.head) && !/Unverified tie|People on Merlin/.test(res.text), res.text.slice(0, 300));
      }
      if (c.k === "warm") {
        check(`${where}: the fractional leads, the cold note after`, res.lead === "holder" && res.order[0] === "holder" && res.order.includes("cold") && res.order.indexOf("cold") > 0 && res.head === "Joshua is your warm way in", [res.lead, res.order, res.head]);
        check(`${where}: "Joshua is their ${holderTitle}", "Since May 2026", the title once`, res.text.includes(`Joshua is their ${holderTitle}`) && res.text.includes("Since May 2026") && (res.text.match(/Fractional/g) ?? []).length === 1 && !/Chief (Marketing|Revenue) Officer|- Fractional/.test(res.text), res.text.slice(0, 400));
      }
      await ctx.close();
    }
  }
  await br.close();
}

await browser().catch((e) => check("the browser checks ran", false, String(e).slice(0, 400)));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
