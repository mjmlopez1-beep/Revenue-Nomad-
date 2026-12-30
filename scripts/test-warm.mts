/**
 * Checks of Warm paths (the new look's map, app/post/network/WarmPaths.tsx, over lib/paths/ways.ts
 * warmOf) and of the root causes the old map had (lib/paths/rank.ts, getInOf):
 *
 *   npx tsx scripts/test-warm.mts
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the
 * end. Every person, company and file in them is made up.
 *
 *  1. The lines placed from the data, as pure functions: a member with no contacts of their own
 *     (best routes at 10% to 25%) still gets marks on both sides of the line across; a whole value
 *     when it splits well, else by rank; every mark stays in its own quadrant; how fresh a path is.
 *  2. A first visit (no Google, no file): never empty. Fellow fractionals in the directory who held
 *     a seat at a company that fits are paths already; companies in all four quadrants, on the map
 *     and in the list; a fellow who keeps out of the directory is never on a route; a locked company
 *     is its facts and never names who held its seat.
 *  3. The old map (getInOf): the line across from the data, the best of each quadrant first (Low
 *     odds companies are no longer dropped), the counts are the dots, with every fit beside them.
 *  4. The member's own LinkedIn file, with Google off: its paths show where the company is open; at
 *     a locked company the match is a count only (the locked-match rule), on the map and in the
 *     connector's ways_in; ways_in is registered without RN_GOOGLE.
 *  5. The page, drawn on the server: the map's marks are buttons in all four quadrants, the
 *     quadrants say what they mean, the Sources panel, the first visit's example labelled Example.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

// The pages import their stylesheets: in this process a stylesheet is nothing.
const M = Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> };
M._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1200)}`);
};

const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const ym = (monthsAgo: number) => new Date(NOW - monthsAgo * 30.44 * DAY).toISOString().slice(0, 7);
const dir = mkdtempSync(path.join(tmpdir(), "rn-warm-"));

/* ---------- the made-up world ---------- */
const co = (id: string, name: string, industry = "SaaS", employees = "51–200", hq = "Austin, TX", motion?: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry, employees, hq, ...(motion ? { motion } : {}) } });
const seat = (id: string, companyId: string, fn: string, operator: string, start: string, end: string | null) => ({
  id,
  companyId,
  fields: { source: "Published engagement", function: fn, role: `Fractional ${fn} Lead`, operator, start, ...(end ? { end, status: "Ended" } : { status: "Active" }), type: "Fractional" },
});
const role = (id: string, companyId: string, fn: string) => ({ id, companyId, fields: { source: "Demand scan", function: fn, role: `Fractional VP ${fn}`, status: "Open role", type: "Fractional" } });
const NAMES = ["Northwind Clinics", "Cedar and Pine", "Halcyon Freight", "Larkspur Learning", "Bluegate Systems", "Fernhill Software", "Quillmoor", "Kestrel Analytics", "Pinecrest Data", "Redwood Pay", "Sable Works", "Osprey Legal", "Tallgrass Foods", "Mesa Robotics", "Wren Print", "Dunmore Hotels", "Alder Row Dental", "Brightwater Labs"];
const IDS = NAMES.map((_, i) => `c_${String.fromCharCode(97 + i)}${String.fromCharCode(97 + i)}`);
const companies = NAMES.map((name, i) => co(IDS[i], name, i % 3 === 2 ? "Logistics" : "SaaS", i % 4 === 3 ? "201–500" : "51–200", "Austin, TX", i % 2 === 0 ? "Inside sales" : undefined));
const engagements = [
  // Rita (in the directory): Marketing now at the first, Marketing and Finance before (never Sales now: a Sales peer's
  // current client is never a way in for a Sales member, acceptance F4; Sam below is that case).
  seat("e_a_rita", IDS[0], "Marketing", "Rita Okafor", ym(8), null),
  seat("e_b_rita", IDS[1], "Marketing", "Rita Okafor", ym(30), ym(10)),
  seat("e_c_rita", IDS[2], "Finance", "Rita Okafor", ym(70), ym(50)),
  // Nell (in the directory) at two more; one is locked for Jordan.
  seat("e_d_nell", IDS[3], "Sales", "Nell Brooks", ym(20), ym(3)),
  seat("e_e_nell", IDS[4], "Finance", "Nell Brooks", ym(40), ym(26)),
  // Hugo keeps out of the directory: never a way in, never named.
  seat("e_f_hugo", IDS[5], "Sales", "Hugo Hiddenqa", ym(12), null),
  // Sales seats and open roles here and there: fit and hiring signals.
  seat("e_g_x", IDS[6], "Sales", "Pat Sample", ym(60), ym(40)),
  seat("e_h_x", IDS[7], "Sales", "Lee Sample", ym(10), ym(2)),
  role("e_i_role", IDS[8], "Sales"),
  role("e_j_role", IDS[9], "Sales"),
  role("e_a_role", IDS[0], "Sales"),
  seat("e_k_x", IDS[10], "Operations", "Kim Sample", ym(30), null),
  seat("e_l_x", IDS[11], "Finance", "Sky Sample", ym(90), ym(80)),
  // Sam (in the directory) holds the Sales seat at Kestrel now, and held Finance at Pinecrest: Kestrel is Sam's client.
  seat("e_m_sam", IDS[7], "Sales", "Sam Rivalqa", ym(5), null),
  seat("e_n_sam", IDS[8], "Finance", "Sam Rivalqa", ym(40), ym(20)),
];
const seed = {
  builtAt: ago(30),
  members: [
    { id: "mem_jo", name: "Jordan Avery", email: "jordan.avery@averyco.example", title: "Fractional VP Sales", token: "tok-jo-0001" },
    { id: "mem_rita", name: "Rita Okafor", email: "rita.okafor@example.org", title: "Fractional CRO", token: "tok-rita-0001" },
    { id: "mem_nell", name: "Nell Brooks", email: "nell.brooks@example.org", title: "Fractional CFO", token: "tok-nell-0001" },
    { id: "mem_hugo", name: "Hugo Hiddenqa", email: "hugo.hidden@example.org", title: "Fractional CRO", token: "tok-hugo-0001" },
    { id: "mem_sam", name: "Sam Rivalqa", email: "sam.rival@example.org", title: "Fractional VP Sales", token: "tok-sam-0001" },
  ],
  companies,
  engagements,
  contacts: [
    { id: "p_a_dm", engagementId: "e_a_rita", source: "Published engagement", fields: { name: "Dana Whitfield", title: "CEO", relationship: "Reported to" } },
    { id: "p_g_dm", companyId: IDS[6], source: "Published engagement", fields: { name: "Theo Grant", title: "Founder", relationship: "Decision maker" } },
    // Who decides at Cedar and Pine, on file for the company (not under Rita's old seat there).
    { id: "p_b_dm", companyId: IDS[1], source: "Published engagement", fields: { name: "Cora Deciderqa", title: "CEO", relationship: "Decision maker" } },
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

// Jordan opened the first two, Halcyon, the seventh to ninth and the eleventh; the rest stay locked.
const OPEN = [IDS[0], IDS[1], IDS[2], IDS[6], IDS[7], IDS[8], IDS[10]];
const state = {
  ledger: [],
  values: {},
  unlocks: Object.fromEntries(OPEN.map((id) => [`${id}.identity`, ["mem_jo"]])),
  seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(1)])),
  profiles: {
    mem_jo: { function: "Sales", title: "Fractional VP Sales", onboarded: true, icp: { industries: ["SaaS", "Logistics"], employees: ["51–200", "201–500"], revenue: [], countries: [], motion: ["Inside sales"] } },
    mem_rita: { fractionals: true, onboarded: true },
    mem_nell: { fractionals: true, onboarded: true },
    mem_hugo: { fractionals: false, onboarded: true },
    mem_sam: { fractionals: true, onboarded: true },
  },
  names: {},
  connector: { alerts: {}, grants: [] },
  conversations: [],
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

const LINKEDIN = [
  "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
  `Mara,Quinn,https://www.linkedin.com/in/mara-quinn-fake,,${NAMES[10]},COO,12 Mar 2021`,
  `Owen,Reyes,https://www.linkedin.com/in/owen-reyes-fake,,${NAMES[12]},CEO,02 Jan 2024`,
].join("\r\n");

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_ADMIN_EMAILS: "ada.admin@example.com",
  RN_ID_SECRET: "test-id-secret-not-real",
});
// Google off: everything here works on the member's own files and Merlin's seats.
for (const k of ["RN_GOOGLE", "RN_PATHS", "RN_SUGGEST", "RN_LOCKED_MATCHES", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "RN_SCAN", "RN_BILLING", "RN_BACKUP_S3_ENDPOINT", "RN_SCAN_TEST", "RN_MCP_TEST", "RN_EMAIL_API_URL"]) delete process.env[k];

const JO = "tok-jo-0001";
const ORIGIN = "https://post.example.com";
type WarmView = import("../lib/paths/types.ts").WarmView;
const inQuad = (r: { x: number; y: number; zone: string }) => (r.zone === "go" ? r.x > 50 && r.y > 50 : r.zone === "find" ? r.x < 50 && r.y > 50 : r.zone === "warm" ? r.x > 50 && r.y < 50 : r.x < 50 && r.y < 50);

async function main() {
  const R = await import("../lib/paths/rank.ts");

  /* ---------- 1. the lines, placed from the data ---------- */
  console.log("\nThe lines, placed from the data");
  // A member with no contacts of their own: fellow fractionals' routes top out near 15%, many have no route.
  const coarse = [15, 15, 10, 10, 25, 5, null, null, null, null];
  const fine = [15.2, 14.6, 10.1, 9.8, 24, 5, -1, -1, -1, -1];
  const sp = R.splitLine(coarse, fine);
  const hi = coarse.map((c, k) => R.isHigh(sp, c, fine[k]));
  check("no contacts of their own: the line across leaves marks on both sides (it was fixed at 35%, so every mark sat left)", hi.some(Boolean) && hi.some((x) => !x) && !coarse.some((c) => c !== null && c >= R.WARM_EST), { sp, hi });
  check("a company with no route is never on the warmer side", coarse.every((c, k) => c !== null || !hi[k]));
  const whole = R.splitLine([1, 2, 2, 3, 3, 4, 4, 5], [1.1, 2.2, 2.4, 3.1, 3.5, 4.2, 4.6, 5.1]);
  check("a whole value when it splits well enough (fit 3 of 5 or more)", whole.at === 3, whole);
  const lop = R.splitLine([3, 3, 3, 3, 3, 3, 3, 4], [3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1]);
  check("...else by rank, so the halves are even", lop.at === null && [3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1].filter((v) => v >= lop.fineAt).length === 4, lop);
  check("nothing at all: every row low", R.splitLine([null, null], [-1, -1]).fineAt === Infinity);
  const xs = R.placeAxis(coarse, fine, sp, { lo0: 10, none: 6 });
  check("placed: the warmer side right of 50, the colder left, no route at the far left", xs.every((x, k) => (hi[k] ? x > 50 : x < 50)) && xs.filter((_, k) => coarse[k] === null).every((x) => x === 6), xs);
  const boxed = R.spreadBox(Array.from({ length: 12 }, (_, k) => ({ x: 60, y: 60, box: [54, 95, 54, 95] as [number, number, number, number], k })));
  check("marks on top of each other are moved apart, never out of their quadrant", boxed.every((p) => p.x >= 54 && p.y >= 54) && new Set(boxed.map((p) => `${p.x}|${p.y}`)).size === 12);
  const f1 = R.freshOf([{ kind: "met", meetings: 3, emails: 0, last: new Date(NOW - 12 * DAY).toISOString().slice(0, 10) }], NOW);
  const f2 = R.freshOf([{ kind: "peer" }], NOW);
  const f3 = R.freshOf([{ kind: "seat", active: false, endYear: new Date(NOW).getUTCFullYear() - 3 }], NOW);
  check("how fresh: a meeting 12 days ago is Fresh; a peer never met has nothing dated; a seat that ended 3 years ago is Stale", f1.word === "Fresh" && /12 days ago/.test(f1.line) && f2.word === null && f3.word === "Stale" && /Reconnect first/.test(f3.line), [f1, f2, f3]);

  const W = await import("../lib/paths/ways.ts");
  const t = await import("../lib/table.ts");
  const P = await import("../lib/paths/index.ts");
  const pub = (id: string) => t.tableInternals.pubId(id);
  const jo = (await t.memberForToken(JO))!;
  const warm = async () => (await W.warmView(JO, Date.now())) as WarmView;

  /* ---------- 2. a first visit ---------- */
  console.log("\nA first visit: no Google, no file");
  const v = await warm();
  if (process.env.SHOW) for (const r of v.rows) console.log(`  ${r.rank}. ${r.name ?? "locked"} | ${r.zone} | fit ${r.fit} ${r.fitWords.join("/")} | ${r.best ?? "-"}% ${r.src ?? ""} | ${r.via ?? ""} | ${r.x},${r.y}`);
  check("never empty: the companies that fit, ranked", v.on && v.rows.length >= 12 && v.rows.every((r, k) => r.rank === k + 1), v.rows.length);
  check("none of the member's own sources is in", !v.own.google && !v.own.linkedin && !v.own.csv);
  const fellows = v.rows.filter((r) => r.src === "fellow");
  check("fellow fractionals who held a seat at companies that fit are paths already, free", fellows.length >= 3 && fellows.every((r) => r.best !== null), fellows.map((r) => [r.name, r.best]));
  check("all four quadrants hold companies, on the map and in the list", R.ZONES.every((z) => v.counts[z] > 0 && v.countsAll[z] > 0), { counts: v.counts, all: v.countsAll });
  check("every mark sits in its own quadrant", v.rows.filter((r) => r.onMap).every(inQuad), v.rows.filter((r) => r.onMap && !inQuad(r)).map((r) => [r.zone, r.x, r.y]));
  check("the counts on the map are the marks", R.ZONES.every((z) => v.counts[z] === v.rows.filter((r) => r.onMap && r.zone === z).length));
  check("the counts in all add up", R.ZONES.reduce((a, z) => a + v.countsAll[z], 0) === v.total);
  // One unit on the page: companies in the list it holds. The quadrants add up to All, and each filter counts what it lists.
  const T2 = await import("../lib/paths/types.ts");
  const wc = T2.warmCounts(v.rows, v.total);
  check("the page's quadrants sum to its All", R.ZONES.reduce((a, z) => a + wc.zones[z], 0) === wc.all && wc.all === v.rows.length, wc);
  check("with every company in the list, the page's quadrants are the server's", !wc.capped && R.ZONES.every((z) => wc.zones[z] === v.countsAll[z]));
  // More companies fit than the list holds (the tester's 747 under All 300): the page counts the 300 it lists and says how many fit.
  const many = Array.from({ length: 300 }, (_, k) => ({ zone: R.ZONES[k % 4], ball: k % 5 === 0, list: k % 7 === 0 ? "Top accounts" : null, hiringNow: k % 150 === 0, src: k % 3 === 0 ? ("fellow" as const) : null }));
  const capped = T2.warmCounts(many, 747);
  check("capped: All and the quadrants count the same 300, never 747 under 300", capped.capped && capped.all === 300 && capped.total === 747 && R.ZONES.reduce((a, z) => a + capped.zones[z], 0) === 300, capped);
  check("capped: each filter counts what picking it lists", capped.ball === many.filter((r) => r.ball).length && capped.hiring === 2 && capped.fellow === 100 && capped.lists.get("Top accounts") === many.filter((r) => r.list).length);
  const wsrc = readFileSync(new URL("../app/post/network/WarmPaths.tsx", import.meta.url), "utf8");
  check("the page reads its counts from warmCounts, says when the list is capped, and calls the hiring filter a count of companies", /const wc = warmCounts\(rows,/.test(wsrc) && /Your best \{n\(wc\.all\)\} of the \{n\(wc\.total\)\} companies on your map/.test(wsrc) && /label: "Companies hiring now", n: wc\.hiring/.test(wsrc) && !/v\.countsAll/.test(wsrc));
  check("the lines say where they sit, honestly, in band words (never a percentage)", /^(\d or more of your ideal client's criteria match|The better fitting half)$/.test(v.lines.fit.words) && /^(Warm intro|Good path or warmer|Your connections|Your stronger connections|You don't know anyone there yet)$/.test(v.lines.way.words) && !/%/.test(v.lines.way.words), v.lines);
  check("the warmest way in is said: the best of the marks' scores, in words", v.warmest === Math.max(...v.rows.map((r) => r.best ?? 0)) && v.warmestWay === (v.warmest === null ? null : R.wayBandOf(v.warmest)), [v.warmest, v.warmestWay]);
  check("every row's way in is its band word, from the same score that orders it", v.rows.every((r) => (r.best === null ? r.way === null : r.way === R.wayBandOf(r.best) && R.WAY_BANDS.includes(r.way!))), v.rows.map((r) => [r.best, r.way]));
  check("three bands, coldest first, split at the warm line: Long shot, Good path, Warm intro", R.WAY_BANDS.join("|") === "Long shot|Good path|Warm intro" && R.wayBandOf(R.WARM_EST) === "Warm intro" && R.wayBandOf(R.WARM_EST - 5) === "Good path" && R.wayBandOf(R.GOOD_EST) === "Good path" && R.wayBandOf(R.GOOD_EST - 5) === "Long shot" && R.wayBandOf(85) === "Warm intro" && R.wayBandOf(5) === "Long shot");
  const banded = T2.warmCounts([{ zone: "go", ball: false, list: null, hiringNow: false, src: null, way: "Warm intro" }, { zone: "find", ball: false, list: null, hiringNow: false, src: null, way: "Good path" }, { zone: "watch", ball: false, list: null, hiringNow: false, src: null, way: null }], 3);
  // Owner review, simulated operators 1: a route with nobody in between is a Direct connection, never counted as a Warm intro.
  const typed = T2.warmCounts([{ zone: "go", ball: false, list: null, hiringNow: false, src: null, way: "Warm intro", wayType: "Direct connection" }, { zone: "go", ball: false, list: null, hiringNow: false, src: null, way: "Warm intro", wayType: "Warm intro" }], 2);
  check("Warm intros counts only routes with an introducer: a direct connection as warm is not one", typed.warmIntro === 1, typed);
  check("the band filter: Warm intros counts companies whose best way in is a Warm intro, never a percentage threshold", banded.warmIntro === 1 && /\{ k: "warm", label: "Warm intros", n: wc\.warmIntro \}/.test(wsrc) && /!f\.warm \|\| \(r\.wayType \?\? r\.way\) === "Warm intro"/.test(wsrc) && !/35% or more/.test(wsrc), banded);
  // Ranking defers cold-note details. Its score and label must agree with
  // the route the same member opens, and a cold note never implies an intro.
  const coldRows = v.rows.filter((r) => r.src === "direct" && !r.locked);
  const details = await Promise.all(coldRows.map(async (r) => {
    const way = await W.wayIn(JO, r.id) as import("../lib/paths/types.ts").WayInView;
    const route = way.routes.find((x) => x.src === "direct");
    return !!route && route.est === r.best && route.type === r.wayType && route.way === r.way && !r.person;
  }));
  check("cold-note summaries match the member's full routes", details.length > 0 && details.every(Boolean), details);
  check("a cold note to who decides is the weakest way in, and says so", v.rows.filter((r) => r.src === "direct").every((r) => !r.locked ? /^A cold note to /.test(r.via ?? "") : true) && v.rows.some((r) => r.src === "direct"), v.rows.filter((r) => r.src === "direct").map((r) => r.via));
  check("fit is the one ideal-client fit: matched of the criteria asked, and says which", v.rows.every((r) => r.fit >= 0 && r.fit <= r.fitOf && r.fitOf === 3 && r.fit === r.fitWords.length && r.fitWords.every((x) => ["industry", "size", "sales motion"].includes(x))) && v.rows.some((r) => r.fit === 3) && v.rows.some((r) => r.fit === 2), v.rows.map((r) => [r.fit, r.fitOf, r.fitWords]));
  const all = JSON.stringify(v);
  check("a fellow who keeps out of the directory is never on a route and never named", !all.includes("Hugo") && !all.includes("Hiddenqa"));
  const locked = v.rows.filter((r) => r.locked);
  check("a locked company is its facts: no name, no person, and who held its seat stays unsaid", locked.length > 0 && locked.every((r) => r.name === null && r.person === null && r.people.length === 0) && !all.includes(NAMES[3]) && !all.includes(NAMES[4]));
  check("...and a fellow's path there says so without a name", locked.some((r) => r.via === "Through a fellow fractional"), locked.map((r) => r.via));
  const ritaRow = v.rows.find((r) => r.id === pub(IDS[0]));
  check("an open company names the fellow fractional (the directory is free)", !!ritaRow && ritaRow.via === "Through Rita Okafor" && ritaRow.people.some((p) => p.name === "Rita Okafor"), ritaRow);
  // F1: a band only where Merlin derives one (mail and calendar, messages on Merlin). A fellow fractional, a seat or a cold note has none.
  check("no relationship band without mail, calendar or messages: a fellow's way in and a cold note carry none", v.rows.every((r) => r.band === null && r.people.every((p) => p.band === null)), v.rows.filter((r) => r.band !== null).map((r) => [r.name, r.src, r.band]));
  // F4: never through a peer in the member's function to that peer's own current client.
  const samRow = v.rows.find((r) => r.id === pub(IDS[7]));
  check("a Sales peer's current client is never routed through them for a Sales member", !!samRow && !/Sam/.test(samRow.via ?? "") && !samRow.people.some((p) => /Sam/.test(p.name)), samRow);
  const samWay = (await W.wayIn(JO, pub(IDS[7]))) as import("../lib/paths/types.ts").WayInView;
  check("...nor on any route there, while a peer of another function still is a way in elsewhere", !JSON.stringify(samWay.routes).includes("Sam Rivalqa") && ritaRow?.src === "fellow", samWay.routes.map((r) => r.chain));
  check("the sources: messages and the directory counted, ways in by where they come from", v.directory >= 2 && v.conversations === 0 && (v.bySource.fellow ?? 0) >= 3, { d: v.directory, by: v.bySource });
  check("the ideal client in words, for the first visit's line", /^Sales, in SaaS and [^,]+, with 51–200 and 201–500 people$/.test(v.icp ?? ""), v.icp);

  const way = (await W.wayIn(JO, pub(IDS[0]))) as import("../lib/paths/types.ts").WayInView;
  const fr = way.routes.find((r) => r.src === "fellow");
  check("the path: the fellow fractional's route, with where each link comes from and how fresh it is", !!fr && fr.nodes[1].label === "Rita Okafor" && fr.links[0].from === "Fellow fractionals on Merlin" && fr.links[1].from === "Seats on Merlin" && !!fr.fresh && /Newest signal/.test(fr.fresh.line), fr);
  check("its links say how the two are connected, with no band: a peer on Merlin is no relationship strength", !!fr && fr.links.every((l) => l.rel === null && !!l.words), fr?.links);
  // F18: who decides is the same person the company's other routes name (the seat's own decider, else the company's).
  check("the fellow's route reaches who managed the seat, and says they decide", !!fr && fr.decides && fr.nodes[2].role === "target" && !/Nobody who decides/.test(fr.why), [fr?.nodes[2], fr?.why]);
  const cedar = (await W.wayIn(JO, pub(IDS[1]))) as import("../lib/paths/types.ts").WayInView;
  const cf = cedar.routes.find((r) => r.src === "fellow");
  // Owner, 2026-12-23: Rita left Cedar's seat in the past, and nothing on file ties Rita to who decides there: no line between them.
  check("a past seat never reaches the company's decider without a relationship on file; the cold note still does", !!cf && !cf.links[1].knows && !cf.decides && cf.why === "Rita is a peer on Merlin. Rita can tell you who to talk to there." && !!cedar.routes.find((r) => r.src === "direct")?.decides, cedar.routes.map((r) => [r.src, r.chain, r.why]));
  check("its ask is a message on Merlin, drafted, and nothing is sent", fr?.steps[0].act?.kind === "message" && !!fr.steps[0].note?.body && /fellow fractional/.test(fr.steps[0].note.subject), fr?.steps[0]);
  check("who decides is said as the member may see them", !!fr && fr.nodes[2].role === "target");

  /* ---------- 3. the old map ---------- */
  console.log("\nWhere you can get in (the old look)");
  const g = (await W.getInView(JO, Date.now())) as import("../lib/paths/types.ts").GetInView;
  check("the counts are the dots on the map, every fit beside them", R.ZONES.every((z) => g.counts[z] === g.rows.filter((r) => r.zone === z).length) && !!g.countsAll && R.ZONES.reduce((a, z) => a + g.countsAll![z], 0) === g.total, { c: g.counts, a: g.countsAll });
  check("the line across is from the data: the warmer half exists without contacts", g.rows.some((r) => r.zone === "go" || r.zone === "warm"), g.counts);
  check("Low odds companies are on the map too (they were cut by the top 60)", g.rows.some((r) => r.odds === "Low"));
  check("every dot sits in its own quadrant", g.rows.every(inQuad));

  /* ---------- 4. the member's own file, Google off ---------- */
  console.log("\nThe LinkedIn file, with Google off");
  await P.importConnections(JO, LINKEDIN);
  const v2 = await warm();
  // Mara is a COO: at 201 to 500 people someone who works there; at 51 to 200 who decides, for every function (owner 2026-12-23).
  const maraRow = (v: typeof v2) => v.rows.find((r) => r.id === pub(IDS[10]));
  check("the file is a source on its own: own.linkedin, and a way in from it where the company is open: at 51 to 200 people its COO decides", v2.own.linkedin && maraRow(v2)?.src === "linkedin" && maraRow(v2)?.direct === true && maraRow(v2)?.person?.sub === "COO · decides" && maraRow(v2)?.band === null, maraRow(v2));
  await t.tableInternals.mutate((d) => void (d.values[`${IDS[10]}.employees`] = { value: "201–500", by: "mem_rita", at: new Date().toISOString(), status: "live" }));
  const v2b = await warm();
  check("  at 201 to 500 people the COO works there: a path through them", v2b.own.linkedin && v2b.rows.some((r) => r.id === pub(IDS[10]) && r.src === "linkedin" && r.via === "Through Mara Quinn" && r.person?.sub === "COO there" && !r.direct && r.band === null), v2b.rows.find((r) => r.id === pub(IDS[10])));
  await t.tableInternals.mutate((d) => void delete d.values[`${IDS[10]}.employees`]);
  check("at a locked company the match is a count only: no path from the file, nothing that names it", v2.lockedWays === 1 && !v2.rows.some((r) => r.id === pub(IDS[12]) && r.src === "linkedin") && !JSON.stringify(v2).includes("Owen Reyes") && !JSON.stringify(v2).includes(NAMES[12]), { lw: v2.lockedWays });
  const kn = (await P.knownView(JO)) as import("../lib/paths/types.ts").KnownView;
  const mara = kn.people.find((x) => x.name === "Mara Quinn");
  check("My Network shows no band for a LinkedIn connection never met, and no 'last message' from it", !!mara && mara.warmth === null && mara.lastKind === null, mara);
  const MCP = await import("../lib/mcp/ways.ts");
  const mk = JSON.stringify(await MCP.waysIn({ member: jo, origin: ORIGIN }, { company_id: pub(IDS[10]) }));
  const ml = JSON.stringify(await MCP.waysIn({ member: jo, origin: ORIGIN }, { company_id: pub(IDS[12]) }));
  const mr = JSON.stringify(await MCP.waysIn({ member: jo, origin: ORIGIN }, { company_id: pub(IDS[0]) }));
  check("the connector's ways_in works without Google: the file's person is someone you know, the fellow fractional is named", /someone you know/.test(mk) && !mk.includes("Mara") && mr.includes("Rita Okafor"), [mk.slice(0, 300), mr.slice(0, 300)]);
  check("...and a locked company stays closed there", /"routes":\[\]/.test(ml) && !ml.includes("Owen") && !ml.includes(NAMES[12]));
  check("the connector says how each link is connected, never a band Merlin did not derive", !/"links":\[[^\]]*"(Strong|Good|Fading|Cold)"/.test(mk + mr) && /Connected since 2021, never in touch/.test(mk), mk.slice(0, 400));
  const server = readFileSync(new URL("../lib/mcp/server.ts", import.meta.url), "utf8");
  check("ways_in is registered with ways in on (RN_PATHS), not only with RN_GOOGLE", /if \(pathsOn\(\)\) registerWayTools\(server, ctx, run\)/.test(server) && !/if \(networkOn\(\)\) registerWayTools/.test(server));

  /* ---------- 5. the page ---------- */
  console.log("\nThe page, drawn on the server");
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { UiCtx } = await import("../app/post/ui.tsx");
  const { AppCtxProvider } = await import("../app/post/shell/pages.tsx");
  const noop = () => {};
  const me = (await t.buildView(JO)).me!;
  const ui = { me, act: async () => ({ ok: true, message: "" }), layout: "wide", busy: new Set(), flash: new Set(), pulse: null, unlock: noop, unlockMany: async () => true, edit: noop, fill: async () => true, openCompany: noop, openAdd: noop, isHidden: () => false, holdsSeat: () => false, addable: () => [], seats: { n: 0, missing: 0 }, openSeats: noop, openPage: noop, contact: null };
  const app = { me, infos: [], byId: new Map(), phone: false, ui2: true, start: { stripOff: () => false, dismissStrip: noop, run: noop, six: { of: 5 }, journey: (await import("../app/post/journey")).journeySteps(me) }, openProfile: noop, openPage: noop, openSeats: noop, openCompany: noop, refresh: async () => {}, shell: { wayCo: null } };
  const render = (el: unknown) => renderToStaticMarkup(React.createElement(UiCtx.Provider, { value: ui as never }, React.createElement(AppCtxProvider, { value: app as never }, el as never)));
  const text = (x: string) => x.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  const WP = await import("../app/post/network/WarmPaths.tsx");
  const html = render(React.createElement(WP.WarmBody, { v, reload: async () => {}, phone: false }));
  const marks = html.match(/<button[^>]*class="wp-mark[^"]*"[^>]*>/g) ?? [];
  check("the map: every company on it a button with words for screen readers", marks.length === v.rows.filter((r) => r.onMap).length && marks.every((m) => /aria-label="[^"]+"/.test(m)), marks.length);
  check("comparing routes reads as a sentence: the generic labels in lower case", WP.routeWords(false, 0, "Their decision maker") === "Straight to their decision maker" && WP.routeWords(true, 1, "Sela Ortiz") === "Recommended: through Sela Ortiz" && WP.routeWords(false, 1, "A fellow fractional") === "Through a fellow fractional");
  check("the four quadrants, each saying what it means and how many", R.ZONES.every((z) => text(html).includes(WP.QUADRANTS[z].title) && text(html).includes(WP.QUADRANTS[z].hint)));
  check("the lines are explained: placed in the middle of the member's companies", /The lines sit in the middle of your \d+ companies/.test(text(html)) && /Your warmest way in today is a (warm intro|good path|long shot)/.test(text(html)), text(html).match(/The lines sit[^.]*\./)?.[0]);
  check("no false precision: no success percentage, no week-range or time to a meeting, the axis in words", !/\d\s?%/.test(text(html)) && !/\d+\s?(?:–|-|to)\s?\d+\s?weeks/i.test(text(html)) && !/Est\. success|estimate of success|to a meeting/i.test(text(html)) && text(html).includes(R.WAY_AXIS), text(html).match(/[^.]*\d\s?%[^.]*/)?.[0]);
  check("a Map or Table switch, the ranked list, the path aside", /aria-pressed="true"[^>]*>Map</.test(html) && />Table</.test(html) && /aria-label="Ranked list, best first"/.test(html) && /aria-label="The path into the company you picked"/.test(html));
  // Changed 2026-12-04 (owner): the network step is named "Connect your network" and numbered by the activation journey (journey.ts), the one step count.
  check("the first visit: Connect your network is the journey's own step (5 of 11 on the one path, Dec 21, 2026), inline, with the five sources", /Step 5 of 11\. Connect your network/.test(text(html)) && ["Google contacts", "LinkedIn connections file", "CSV", "Merlin messages", "Fellow fractionals"].every((s) => text(html).includes(s)));
  check("...and the example map is offered, labelled", /Example: after you connect/.test(text(html)));
  check("a locked mark says its facts, never its name", marks.some((m) => /aria-label="Locked company, /.test(m)) && !html.includes(NAMES[3]));
  check("no export anywhere", !/Export|Download/.test(text(html)));
  const src = readFileSync(new URL("../app/post/network/WarmPaths.tsx", import.meta.url), "utf8");
  {
    // Owner feedback (Dec 4, 2026, phone): tapping another company did nothing ("doesn't let me click other companies to
    // find way in"). A phone row opens that company's path right under it; nothing is picked before a tap.
    const ph = render(React.createElement(WP.WarmBody, { v, reload: async () => {}, phone: true }));
    const rowsPh = ph.match(/<button[^>]*class="wp-row"[^>]*data-row="[^"]+"[^>]*>/g) ?? [];
    check("phone: every company a row button that says it opens (aria-expanded), none open before a tap", rowsPh.length > 1 && rowsPh.every((b) => /aria-expanded="false"/.test(b) && /aria-pressed="false"/.test(b)) && !/data-aside=/.test(ph), rowsPh.slice(0, 2));
    check("phone: a tap opens that company's path under its row (the same aside as wider screens), scrolled into view; never a page event the new design's shell keeps on the same page", /\{phone && r === cur && \(ex \? <ExampleAside r=\{r\} \/> : <Aside r=\{r\}/.test(src) && !/if \(phone && !ex\) return openWay\(id\)/.test(src) && /scrollIntoView\(\{ block: "start"/.test(src));
    const u3 = readFileSync(new URL("../app/post/ui3/Warm.tsx", import.meta.url), "utf8");
    check("the new design's Warm Paths opens a company's plan when Every way in asks for it (openWay), and goes back there", /window\.addEventListener\(WAY_EVENT, on\)/.test(u3) && /setCo\(to\);\s*setView\("plan"\)/.test(u3) && /Back to all companies/.test(u3));
    const wide = render(React.createElement(WP.WarmBody, { v, reload: async () => {}, phone: false }));
    check("wider screens: the first company's path shows in the aside before any tap", (wide.match(/data-aside="/g) ?? []).length === 1);
  }
  check("the example rows are Examples: wrapped, never counted, never sent", /EXAMPLE_ROWS\.map\(\(x\) => x\.value\)/.test(src) && /ExampleAside/.test(src) && /example<WarmRow>/.test(readFileSync(new URL("../app/post/network/warmExamples.ts", import.meta.url), "utf8")));
  const linkedinOk = (s: string) => !/Sales Navigator/i.test(s) && [...s.matchAll(/LinkedIn/g)].every((m) => /(your |Your )$/.test(s.slice(Math.max(0, m.index! - 5), m.index)) || /^LinkedIn (connections file|file)/.test(s.slice(m.index!)));
  check("the page's words never present LinkedIn or Sales Navigator as Merlin's source", linkedinOk(src.replace(/^\s*(\*|\/\/).*$/gm, "")));
  check("Merlin, never another name for its AI", !/Claude|Anthropic|AI assistant|copilot/i.test(src.replace(/^\s*(\*|\/\/).*$/gm, "")));
  const ex = await import("../app/post/network/warmExamples.ts");
  const exRows = ex.EXAMPLE_ROWS.map((x) => x.value);
  check("the example map fills all four quadrants, every mark in its own", R.ZONES.every((z) => exRows.some((r) => r.zone === z)) && exRows.every(inQuad) && ex.EXAMPLE_ROWS.every((x) => x.kind === "example" && x.label === "Example"));

  // Phase 2 (p2nav): Warm Paths before any import shows the past fractionals Merlin knows; one route a person; the step plan.
  {
    const CI = await import("../app/post/ui3/coIntel");
    const mk = (id: string, hidden: boolean, op: string | null, end: string) => ({
      c: { id, hidden, cells: {}, name: hidden ? "" : `Co ${id}` },
      people: [],
      engs: [{ id: `e_${id}`, ...(op ? { askable: true } : {}), cells: { ...(op ? { operator: { s: "value", v: op, ver: 1 } } : {}), function: { s: "value", v: "Finance", ver: 1 }, role: { s: "value", v: "Fractional CFO", ver: 1 }, status: { s: "value", v: "Ended", ver: 1 }, start: { s: "value", v: "2024-01", ver: 1 }, end: { s: "value", v: end, ver: 1 } }, people: [] }],
    }) as never;
    const got = CI.pastFractionalRoutes([mk("a", false, "Ana Ruiz", "2026-03"), mk("b", true, "Hidden Name", "2025-01"), mk("c", false, null, "2025-01")], "Sales");
    check("P2.8 before any import: a past fractional at an open company is a way in, by name; a locked company or a seat with nobody named is not", got.length === 1 && got[0].way.line === "Ana was their Fractional CFO", got.map((x) => x.way.line));
    // Exercise the real drawer after ranking the list. The list itself needs no outreach copy.
    const direct = cedar.routes.find((r) => r.src === "direct");
    check("P2.8 the step plan survives opening the ranked company",
      JSON.stringify(direct?.how) === JSON.stringify(["Send the note today", "Follow up in 3 business days", "No reply? Ask their past fractional"]),
      direct?.how);
    check("P2.8 the direct route still has a note and an explanation", !!direct?.steps[0]?.note?.body && !!direct.why && !!direct.because);
    check("the ranked list never carries a drawer's outreach copy",
      v.rows.every((row) => !("steps" in row) && !("how" in row) && !("note" in row)));
  }
}

try {
  await main();
} catch (e) {
  failed++;
  console.log(`FAIL the suite stopped: ${(e as Error).stack ?? e}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
