/**
 * No dataset totals (owner decision 2026-12-13): a member never learns how big the whole of Merlin is.
 * No count of every company, seat, fractional, person, open role or rate. A count shows once the member
 * has a filter on, or for their own things (Yours, their pipeline, saved views, ideal-client matches).
 * An unfiltered list ("All") shows no count at all.
 *
 *   npx tsx scripts/test-nototals.mts      exits 1 on any failure
 *
 * No server and no network: lib/table.ts runs in process on a made-up seed in a temporary folder,
 * with fetch replaced. Every company, person and member in it is made up.
 *
 * Covered:
 *  1. The member's view as the API sends it (sealStats, ?first=1): stats carries only the starting
 *     credits, the first page no whole-table totals, the rate benchmarks no total. An admin keeps them.
 *  2. Companies paged from the server: All Companies with nothing on carries no count; a tab,
 *     a search or a quick filter carries its own.
 *  3. The connector: search_companies and list_open_roles carry total only when narrowed; my_account
 *     names no count of every seat.
 *  4. The words the pages draw: the nav, Companies' heading and tile, Hiring now's foot, the
 *     count rule itself, and the pages' sources never say "N of TOTAL" on an unfiltered list. A chip or
 *     preset over half of everything, unscoped, says no count; Hiring now none without a function or an
 *     ideal client.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const M = Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> };
M._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-nototals-"));
const ROOT = new URL("..", import.meta.url).pathname;
const DAY = 86_400_000;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const monthAgo = (n: number) => {
  const d = new Date(t0);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};

// 73 made-up companies: an odd number no list page or cap lands on, so a whole-table count is easy to spot.
const TOTAL_COMPANIES = 73;
const INDUSTRIES = ["SaaS", "Fintech", "Healthcare", "Manufacturing"];
const FNS = ["Marketing", "Sales", "Finance", "RevOps"];
const companies = Array.from({ length: TOTAL_COMPANIES }, (_, k) => ({
  id: `c_nt${String(k).padStart(2, "0")}`,
  fields: { name: `Quietcount Co ${k}`, website: `quietcount${k}.example`, industry: INDUSTRIES[k % 4], employees: "51–200", revenue: "$1M–$5M", hq: k % 5 ? "Austin, TX" : "London, UK" },
}));
const engagements: unknown[] = [];
const contacts: unknown[] = [];
companies.forEach((c, k) => {
  const fn = FNS[k % 4];
  engagements.push({
    id: `e_nt${k}_a`,
    companyId: c.id,
    verified: false,
    fields: { source: "Seat scan", role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: monthAgo(2 + (k % 9)), status: "Active", end: "Ongoing", rate: k % 3 === 0 ? "$9k/mo" : undefined },
  });
  if (k % 4 === 1) engagements.push({ id: `e_nt${k}_b`, companyId: c.id, verified: false, fields: { source: "Seat scan", role: "Fractional CFO", function: "Finance", type: "Fractional", start: monthAgo(14), status: "Ended", end: monthAgo(3), rate: "$7k/mo" } });
  if (k % 5 === 2) engagements.push({ id: `e_nt${k}_open`, companyId: c.id, verified: false, fields: { source: "Demand scan", role: "Fractional VP Sales", function: "Sales", status: "Open role", posting: `https://quietcount${k}.example/jobs`, opened: ago(3 * DAY) } });
  if (k % 6 === 0) contacts.push({ id: `p_nt${k}`, engagementId: `e_nt${k}_a`, fields: { name: `Exec Person${k}`, title: "CEO", relationship: "Hiring for the seat" } });
});
const TOTAL_SEATS = engagements.length;
const seed = {
  builtAt: ago(30 * DAY),
  members: [
    { id: "mem_sal", name: "Sal Starter", email: "sal.nt@example.com", title: "Fractional VP Sales", token: "tok-sal-nt" },
    { id: "mem_ned", name: "Ned Noprofile", email: "ned.nt@example.com", title: "Fractional VP Sales", token: "tok-ned-nt" },
    { id: "mem_ada", name: "Ada Admin", email: "admin-nt@example.com", title: "Admin", token: "tok-ada-nt" },
  ],
  companies,
  engagements,
  contacts,
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(3600_000)])),
    profiles: {
      mem_sal: { function: "Sales", onboarded: true, icp: { industries: ["SaaS"], employees: [], revenue: [], countries: ["United States"] } },
      mem_ned: { onboarded: true },
      mem_ada: { function: "Sales", onboarded: true },
    },
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-nt@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_FREE_COMPANY: "off",
  RN_ID_SECRET: "test-id-secret-not-real",
});
for (const k of ["RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_GOOGLE", "RN_MCP_TEST", "RN_EMAIL_API_URL"]) delete process.env[k];
globalThis.fetch = (async () => new Response("ok", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const rd = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
/** Text that names the whole table's size, as a number (73 companies, or the seats). */
const namesTotal = (s: string) => new RegExp(`\\b(${TOTAL_COMPANIES}|${TOTAL_SEATS})\\b`).test(s);

async function main() {
  const t = await import("../lib/table");
  const { firstPage } = await import("../lib/firstPage");
  const { targetsPage } = await import("../lib/targetsPage");
  const TM = await import("../app/post/ui3/targetsModel");
  const R = await import("../lib/countRules");
  const HL = await import("../app/post/hiring/hireList");
  const nm = await import("../app/post/navModel");
  const tools = await import("../lib/mcp/tools");

  /* ---------- 1. the member's view as the API sends it ---------- */
  console.log("\n1. The view");
  for (const [who, tok] of [["Sal (function and ideal client)", "tok-sal-nt"], ["Ned (no profile)", "tok-ned-nt"]] as const) {
    const full = await t.buildView(tok);
    const sealed = t.sealStats(full);
    check(`${who}: the view's stats carry only the starting credits`, JSON.stringify(Object.keys(sealed.stats)) === JSON.stringify(["starter"]) && sealed.stats.starter === 25, sealed.stats);
    check(`${who}: the scan summary carries no count of every open role`, !sealed.scan || (!("openNow" in sealed.scan) && !("opened7" in sealed.scan) && !("closed30" in sealed.scan)), sealed.scan);
    check(`${who}: the rate benchmarks carry no total`, !full.benchmarks || !("total" in full.benchmarks), full.benchmarks && Object.keys(full.benchmarks));
    const ans = await firstPage(tok, "?p=table");
    if (!ans || !("view" in ans)) check(`${who}: a first page`, false, ans);
    else {
      check(`${who}: ?first=1 sends sealed stats`, JSON.stringify(Object.keys(ans.view.stats)) === JSON.stringify(["starter"]), ans.view.stats);
      check(`${who}: ?first=1's list carries no whole-table totals`, !("totals" in ans.first), Object.keys(ans.first));
    }
  }
  {
    const full = await t.buildView("tok-ada-nt");
    const kept = t.sealStats(full);
    check("an admin keeps the whole table's stats (admin pages may count)", kept.stats.companies === TOTAL_COMPANIES, kept.stats);
  }
  {
    const out = await t.buildView(null);
    const sealed = t.sealStats(out);
    check("signed out: the view's stats carry only the starting credits", JSON.stringify(Object.keys(sealed.stats)) === JSON.stringify(["starter"]), sealed.stats);
    const route = rd("app/api/table/route.ts");
    check("the table route seals the full view and the signed-out view", /sealStats\(\(packed \? takeFirst\(viewKey\(token, asMember\)\) : null\) \?\? \(await buildView\(token, /.test(route) && /sealStats\(await buildView\(token, \{ asMember, sharedCodes: true/.test(route) && (route.match(/buildView\(/g) ?? []).length === (route.match(/sealStats\([^;]*?buildView\(/g) ?? []).length && /sealStats\(await buildView\(null\)\)/.test(route));
  }

  /* ---------- 2. Companies ---------- */
  console.log("\n2. Companies");
  {
    const all = await targetsPage("tok-sal-nt", TM.targetsAsk({ tab: "all" }));
    check("All Companies with nothing on: no tab count, no list count", !!all && all.targets.counts.tabs.all === null && all.targets.counts.n === null, all?.targets.counts && { all: all.targets.counts.tabs.all, n: all.targets.counts.n });
    check("and nothing in the answer counts the whole table", !!all && !namesTotal(JSON.stringify(all.targets.counts)), all?.targets.counts);
    const q = await targetsPage("tok-sal-nt", TM.targetsAsk({ tab: "all", q: "saas" }));
    check("a search on All Companies: the list's own count (a number, even 0)", !!q && typeof q.targets.counts.n === "number", q?.targets.counts.n);
    const qf = await targetsPage("tok-sal-nt", TM.targetsAsk({ tab: "all", qf: TM.QFS_KEYS[0] }));
    check("a quick filter on All Companies: the list's own count", !!qf && typeof qf.targets.counts.n === "number", qf?.targets.counts.n);
    const opps = await targetsPage("tok-sal-nt", TM.targetsAsk({ tab: "opps" }));
    check("a scoped tab (the member's opportunities): its own count", !!opps && typeof opps.targets.counts.n === "number" && typeof opps.targets.counts.tabs.opps === "number", opps?.targets.counts.n);
    const memo = TM.memberCounts({ tabs: { opps: 4, all: TOTAL_COMPANIES, saved: 0, watching: 1 }, qf: {} as never, ideal: 3, n: TOTAL_COMPANIES } as never, TM.targetsAsk({ tab: "all" }));
    check("memberCounts drops All Companies' count and the unscoped list's", memo.tabs.all === null && memo.n === null && memo.tabs.opps === 4);
    const qfIn = { fit: 60, hiring: 10, warm: 5, new: 2, raised12: 1, raised36: 3 };
    const base = { tabs: { opps: 4, all: TOTAL_COMPANIES, saved: 0, watching: 1 }, qf: qfIn, ideal: 3, fit: null, hiring: 10, hiddenN: 0, n: TOTAL_COMPANIES } as never;
    const sal = { function: "Sales", icp: null } as never;
    const wideQ = TM.memberCounts(base, TM.targetsAsk({ tab: "all" }), sal);
    check("a quick filter over half of every company, nothing on: no count", wideQ.qf.fit === null, wideQ.qf);
    check("a narrow quick filter keeps its count", wideQ.qf.hiring === 10 && wideQ.qf.warm === 5 && wideQ.hiring === 10, wideQ.qf);
    const scopedQ = TM.memberCounts(base, TM.targetsAsk({ tab: "opps" }), sal);
    check("on a scoped tab every chip says its count", scopedQ.qf.fit === 60, scopedQ.qf);
    const searchQ = TM.memberCounts(base, TM.targetsAsk({ tab: "all", q: "saas" }), sal);
    check("with a search on every chip says its count", searchQ.qf.fit === 60, searchQ.qf);
    const blank = TM.memberCounts(base, TM.targetsAsk({ tab: "all" }), { function: null, icp: null } as never);
    check("no function and no ideal client: no Hiring now count on the tile or the chip", blank.hiring === null && blank.qf.hiring === null && blank.qf.new === null, { hiring: blank.hiring, qf: blank.qf });
    const blankOwn = TM.memberCounts(base, TM.targetsAsk({ tab: "saved" }), { function: null, icp: null } as never);
    check("but on their own saved companies the chip counts", blankOwn.qf.hiring === 10, blankOwn.qf);
  }

  /* ---------- 3. the connector ---------- */
  console.log("\n3. The connector");
  {
    const sal = (await t.memberForToken("tok-sal-nt"))!;
    const ctx = { member: sal, origin: "https://post.example.com" };
    const wide = (await tools.searchCompanies(ctx, { limit: 5 })) as Record<string, unknown>;
    check("search_companies with no filter: no total", !("total" in wide) && Array.isArray(wide.companies), Object.keys(wide));
    const narrow = (await tools.searchCompanies(ctx, { industry: ["SaaS"], limit: 5 })) as Record<string, unknown>;
    check("search_companies with an industry: its total", typeof narrow.total === "number" && (narrow.total as number) < TOTAL_COMPANIES, narrow.total);
    const roles = (await tools.listOpenRoles(ctx, { limit: 5 })) as Record<string, unknown>;
    check("list_open_roles with no filter: no total", !("total" in roles), Object.keys(roles));
    const rolesFn = (await tools.listOpenRoles(ctx, { function: "Sales", limit: 5 })) as Record<string, unknown>;
    check("list_open_roles in a function: its total", typeof rolesFn.total === "number", rolesFn.total);
    const acc = (await tools.myAccount(ctx)) as { counts?: Record<string, unknown> };
    check("my_account: no count of every seat on Merlin", !!acc.counts && !("seats" in acc.counts) && !namesTotal(JSON.stringify(acc.counts)), acc.counts);
    check("the connector's instructions say never to state Merlin's size", /Never tell the member how big Merlin is/.test(rd("lib/mcp/server.ts")));
  }

  /* ---------- 4. the words the pages draw ---------- */
  console.log("\n4. The pages");
  {
    check("the count rule: unscoped shows none, scoped shows its own", R.scopedCount(9, false) === null && R.scopedCount(9, true) === 9 && R.seatsLine(7) === "7 seats" && !/ of /.test(R.seatsLine(7)));
    check("chipCount: unscoped over half shows none, narrow or scoped shows its own", R.chipCount(40, 73, false) === null && R.chipCount(20, 73, false) === 20 && R.chipCount(40, 73, true) === 40);
    check(
      "hiringScoped: a function or an ideal client scopes Hiring now, neither does not",
      !R.hiringScoped({ function: null, icp: null }) && R.hiringScoped({ function: "Sales", icp: null }) && R.hiringScoped({ function: null, icp: { industries: ["SaaS"] } as never }) && !R.hiringScoped({ function: "Other", icp: null }),
    );
    const tp = rd("app/post/TradingPost.tsx");
    check("the table's Hiring now tab and nav count wait on hiringScoped, Repeat hirers on chipCount", /!hiringScoped\(me\) \? null/.test(tp) && /waiting \|\| !hiringScoped\(me\) \? null/.test(tp) && /chipCount\(facets\.tabs\.repeat/.test(tp));
    // Changed (the daily loop, owner Dec 21, 2026): Home counts nothing until there is a function or an ideal client: the day isn't ready, so no picks and no week's count.
    check("Home names no count without a function or an ideal client", /const week = mv\.radar\.ready \? /.test(rd("lib/dayList.ts")) && /week: listed \? [^:]+: 0/.test(rd("lib/dayList.ts")) && /if \(!d\.ready\) return "Tell Merlin your function/.test(rd("lib/dayTypes.ts")) && /rv\.ready && /.test(rd("lib/movesView.ts")));
    const wb = rd("app/post/workbench/CompaniesWorkbench.tsx");
    check("the Companies views: presets narrow only, Hiring now scoped", /chipCount\(k, total, filtered\)/.test(wb) && /hiringScoped\(me\)/.test(wb));
    const sd = rd("app/post/seatsPage/SeatsData.tsx");
    check("the Seats views: Ended and Repeat hirers narrow only", /narrow\(t\.facets\.ended/.test(sd) && /narrow\(t\.facets\.tabs\?\.repeat\)/.test(sd));
    // The one set-up (owner, Dec 21, 2026): AutoSetup and its ideal-client screens (AskApp).
    const su = rd("app/onboard/AutoSetup.tsx") + rd("app/onboard/AskApp.tsx");
    check("set-up's ideal-client count names no total on Merlin", !/of \$\{c\.total/.test(su) && !/of \$\{[a-z.]*total/i.test(su));
    const items = nm.navItems({
      page: "today",
      recordType: "companies",
      tab: "all",
      currentView: null,
      hrefs: { today: "/", companies: "/?p=table", engagements: "/?t=seats", people: "/?t=people", hiring: "/?v=hiring&t=seats", following: "/?v=following", page: (p: string) => `/?p=${p}` },
      admin: false,
      network: false,
      unread: 0,
      radarNew: 0,
      totals: { companies: TOTAL_COMPANIES, engagements: TOTAL_SEATS, people: 12 },
      hiringN: 5,
      followingN: 2,
      seatsMissing: 0,
      credits: 25,
      views: [],
    } as never);
    const bad = items.filter((it) => ["companies", "engagements", "people"].includes(it.key) && it.count != null);
    check("the nav draws no count on Companies, Seats or People, whatever totals it is given", !bad.length, bad.map((it) => [it.key, it.count]));
    const head = TM.targetsWords(TM.targetsAsk({ tab: "all" }), { n: null, own: null, hasIcp: true }).head;
    check("Companies' All heading names no number", !/\d/.test(head), head);
    const headQ = TM.targetsWords(TM.targetsAsk({ tab: "all", q: "quietcount" }), { n: 4, own: null, hasIcp: true }).head;
    check("with a search on, the heading says its count", /\b4\b/.test(headQ), headQ);
    const tile = TM.idealTileWords(6, 2);
    check("the ideal-client tile counts matches, never \"of all N companies\"", /6 companies match/.test(tile) && !/of all/.test(tile), tile);
    // Hiring now's redesign (owner-approved mockups, Dec 21, 2026) is the one exception: its headline and foot say the open
    // roles the member can act on ("412 open roles", "Showing 50 of 412"), each one a role listed on the page, never the
    // whole table's size. Flagged for the owner against scopedCount (2026-12-13).
    check("Hiring now's foot says the page of the list it shows", HL.showingWords(50, 412) === "Showing 50 of 412" && HL.rolesWords(412) === "412 open roles");
    check("Hiring now's counts come from its own list, never the whole table's stats", !/stats\.(companies|seats|openNow)/.test(rd("lib/hiringNow.ts") + rd("app/post/hiring/HiringNow.tsx")));

    // The pages' sources: no "N of TOTAL" on the lists the owner named.
    const seats = rd("app/post/seatsPage/SeatsPage.tsx");
    check("Seats: All never shows a count (counts.all is null), and no \"N of M\"", /all: null/.test(seats) && !/listN\.toLocaleString\("en-US"\)\} of/.test(seats) && !/ of \{(counts|total)/.test(seats));
    const tb = rd("app/post/workbench/Toolbar.tsx");
    check("the toolbar's rows button: \"N rows\" only when scoped, never \"of total rows\"", /scoped/.test(tb) && !/of \{[^}]*total[^}]*\} rows/.test(tb));
    const fx = rd("app/post/fractionals/FractionalsPage.tsx");
    check("Fractionals: no \"Show N more of TOTAL\"", !/more of \{/.test(fx));
    const land = rd("app/landing/skin/SkinLanding.tsx");
    check("the landing pages name no open-role or new-role count", !/open roles right now/.test(land) && !/new roles this week/.test(land));
    const home = rd("app/post/Home2.tsx");
    check("Home's search names no company count", !/Filter \{/.test(home));
  }

  rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
