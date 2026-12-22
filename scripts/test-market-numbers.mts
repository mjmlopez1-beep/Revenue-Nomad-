/**
 * Your market's numbers carry through (owner retest of release e159a178, Dec 21, 2026). On the made-up seed
 * (scripts/make-test-seed.mjs) and a made-up member world, for several functions and ideal clients:
 *
 *   1. Each of Your market's numbers is a set of ids, and its "Show all" opens Companies on exactly that set: the
 *      number, the drill-down's list and Companies' count are one length, for every row and every reason chip, and the
 *      set rides in the address (?mk=, ?mw=).
 *   2. Match most of your ideal client is Companies' own "match most of your ideal client" count (the server's
 *      counts.ideal and its tile list), under the same words.
 *   3. Today's moves: one list (marketData.ts todayMoveIds) read by Your market, Home's lede, Needs you today and
 *      Crystal Ball's "Today's move N"; Needs you today's count is the rows it lists.
 *   4. Late follow-ups: every late count equals the Pipeline cards that say "N days late", the ones hidden on Home too.
 *   5. Loading: Your market draws no number and no "No companies match" while the table or the day is on its way.
 *   6. Compact counts round to the nearest (1,659 is 1.7K).
 *   7. One order: a company opened from a drill-down steps through that list ("N of M" is its place there).
 *   8. Nothing adds to a member's pipeline on a read: reading Home's data, Companies and the pipeline leaves it alone.
 *   9. Nothing to show, no section (owner, Dec 21, 2026): Home draws no card that has nothing in it (best move, Needs you
 *      today, Crystal Ball, Warm Paths, the practice, Your map, Your market's rows and drill-down), and loading is never nothing.
 *  10. In Chromium, on a build (skipped without one): Home for several made-up members at 390, 1440, 1920 and 2300 wide
 *      shows no empty card, and every row of cards fills the width, with each card taken away in turn as Home does.
 *
 * Every company, person and member is made up.   npx tsx scripts/test-market-numbers.mts   exits 1 on any failure
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import Module, { register } from "node:module";
import path from "node:path";

// The pages' stylesheets are nothing here (marketData.ts reads the app's modules).
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-mkt-"));
const seedFile = path.join(dir, "intel-seed.json");
execFileSync("node", [path.join(ROOT, "scripts/make-test-seed.mjs"), seedFile], { stdio: "ignore" });
execFileSync("node", [path.join(ROOT, "scripts/test-personas.mjs"), "--state", seedFile, path.join(dir, "intel.json")], { stdio: "ignore" });
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: seedFile,
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_ID_SECRET: "mkt-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RN_PATHS", "RN_EMAIL_API_URL", "RESEND_API_KEY"]) delete process.env[k];
// The real fetch stays for section 10 (a real server); the in-process reads call nothing outside.
const realFetch = globalThis.fetch;
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const seed = JSON.parse(readFileSync(seedFile, "utf8"));
const TOK = seed.members[81].token as string;
const DAY = 86_400_000;

async function main() {
  const t = await import("../lib/table");
  const M = await import("../app/post/model");
  const TM = await import("../app/post/ui3/targetsModel");
  const TP = await import("../lib/targetsPage");
  const F = await import("../lib/marketFunnel");
  const MD = await import("../app/post/ui3/marketData");
  const MP = await import("../app/post/ui3/marketPick");
  const P = await import("../lib/pipeline");
  const PA = await import("../lib/pipelineActions");
  const PM = await import("../app/post/pipeline/model");
  const CC = await import("../lib/compactCount");
  const NL = await import("../app/post/navList");

  console.log("\n1 and 2. Every number is the count of the list its Show all opens");
  const US = (ind: string[], emp: string[] = []) => ({ industries: ind, employees: emp, revenue: [], countries: ["United States"] });
  const cases: [string, ReturnType<typeof US>][] = [
    ["Sales", US(["SaaS"], ["51–200"])],
    ["Marketing", US(["Cybersecurity", "E-Commerce", "Health Care"], ["11–50", "51–200", "201–500"])],
    ["Finance", US(["Fintech", "SaaS", "Health Care"])],
  ];
  let some = 0;
  for (const [fn, icp] of cases) {
    await t.perform(TOK, { type: "profile", function: fn, icp } as never, "https://post.example.com");
    const v = await t.buildView(TOK);
    const me = v.me!;
    const infos = M.deriveAll(v.companies);
    const base = TM.baseRows(infos, me);
    const label = `${fn}, ${icp.industries.join("/")}`;
    // A made-up day: every third company that matches has a signal; today's moves are three of those, best first.
    const fits = base.filter((b) => !b.own && TM.QF_TESTS[0].f(b as never, Date.now())).map((b) => b.i.c.id);
    const rows = fits.filter((_, k) => k % 3 === 0).map((id) => ({ id }));
    const moveIds = rows.slice(0, 3).map((r) => r.id);
    const f = MD.marketFunnel(base, me, rows, moveIds);
    const ideal = await TP.targetsPage(TOK, TM.targetsAsk({ tab: "all", tile: "ideal" }));
    check(`${label}: Match most of your ideal client (${f.target.length}) is Companies' "match most of your ideal client" count and its list's count`, !!ideal && f.target.length === ideal.targets.counts.ideal && f.target.length === ideal.targets.counts.n, { funnel: f.target.length, ideal: ideal?.targets.counts.ideal, n: ideal?.targets.counts.n });
    if (f.target.length > 0) some++;
    const picks: import("../lib/marketFunnel").MarketPick[] = [{ at: "target" }, { at: "likely" }, ...F.WHY_KEYS.map((why) => ({ at: "likely" as const, why })), { at: "active" }, { at: "moves" }];
    for (const p of picks) {
      const shownN = p.at === "likely" && p.why ? f.why[p.why] : f[p.at].length;
      const list = MD.marketList(f, p);
      const back = MP.pickOfSearch(`?p=table&${MP.MARKET_PARAM}=${p.at}${p.why ? `&${MP.MARKET_WHY_PARAM}=${p.why}` : ""}`);
      check(`${label}: ${p.at}${p.why ? `/${p.why}` : ""} reads ${shownN}, and Show all opens exactly ${list.length}, the same set from the address`, list.length === shownN && new Set(list).size === list.length && JSON.stringify(back) === JSON.stringify({ at: p.at, why: p.why ?? null }) && MD.marketList(f, back!).join() === list.join(), { shownN, list: list.length, back });
    }
    check(`${label}: the sets nest (likely in matches, signal in likely)`, f.likely.every((id) => f.target.includes(id)) && f.active.every((id) => f.likely.includes(id)));
    check(`${label}: Moves today is today's moves as given`, f.moves.join() === moveIds.join());
    const hidden = f.target[0];
    if (hidden) {
      const f2 = MD.marketFunnel(base, { ...me, ui3Hidden: [hidden] }, rows, moveIds);
      check(`${label}: a company the member hid leaves the count, as it leaves Companies`, f2.target.length === f.target.length - 1 && !f2.target.includes(hidden));
    }
  }
  check("the made-up world has companies that match", some >= 2, some);
  const MK = src("app/post/ui3/Market.tsx");
  const TG = src("app/post/ui3/Targets.tsx");
  const ML = src("app/post/ui3/MarketList.tsx");
  check("Show all opens Companies on the drill-down's own set, with its count", /Show all \{n\(ids\.length\)\}/.test(MK) && /openMarket\(c, pick\)/.test(MK) && /const ids = useMemo\(\(\) => marketList\(f, pick\)/.test(MK));
  check("Companies lists that set, counted from it", /if \(pick\) return <MarketList/.test(TG) && /marketList\(funnel, pick\)/.test(ML) && /const n = ids\?\.length \?\? null/.test(ML) && /marketPickToUrl\(pick\)/.test(TG));
  check("the shell keeps the set in the address while Companies stays", /MARKET_PARAM, MARKET_WHY_PARAM\]\) if \(cur\.get\(key\)\)/.test(src("app/post/TradingPost.tsx")));
  check("no row calls the matches targets; the pipeline tab is Your pipeline", !/Target companies/.test(src("lib/marketFunnel.ts")) && /"Your pipeline and saved" : "Your pipeline"/.test(TG));
  check("the signal row says it counts matches only", F.FUNNEL_WORDS.active === "Matches with a signal now");

  console.log("\n3. Today's moves: one list, one count");
  const lead = { w: { id: "c_lead" } };
  const rest = [{ w: { id: "c_two" } }, { w: { id: "c_three" } }];
  check("the list is the lead, then the rest, no repeats", MD.todayMoveIds({ lead, rest: [...rest, lead] }).join() === "c_lead,c_two,c_three");
  check("no lead and nothing else: no moves", MD.todayMoveIds({ lead: null, rest: [] }).length === 0);
  const H = src("app/post/ui3/Home.tsx");
  check("Home reads the one list (Your market, the lede, Needs you today's rows)", /const market = useMarket\(\);/.test(H) && /const todoN = market\.moves\.ids\.length;/.test(H) && /of rest\)/.test(H) && /<MarketCard f=\{funnel\}/.test(H));
  check("Needs you today's count is the rows it lists", /const listedN = \(firstInStep \? 0 : moves\.length\) \+ due\.length;/.test(H) && /data-today-n=\{listedN\}/.test(H) && /\{\(firstInStep \? \[\] : moves\)\.map/.test(H) && /\{due\.map/.test(H));
  check("Crystal Ball labels the same list", /const tm = useTodayMoves\(\);/.test(src("app/post/ui3/Crystal.tsx")) && /move: moveIds\.indexOf\(row\.id\) \+ 1/.test(src("app/post/ui3/Crystal.tsx")));
  check("a number at 0 is not offered: no row, no drill-down, never 0 of 0", /counts\[i\] === 0 \? null : \(/.test(MK) && !/data-market-empty|0 of 0/.test(MK) && /if \(openN === 0\) setOpen\(null\)/.test(MK));

  console.log("\n4. Late follow-ups: the count is the cards that say late");
  const TOKL = TOK;
  const view = async () => (await PA.pipelineViewFor(TOKL))!;
  const v0 = await view();
  // Four made-up deals at Sent, their follow-ups 18, 14, 3 and 1 days late.
  const mid = (await t.memberByToken(await t.loadSeed(), TOKL, await t.loadState()))!.id;
  const LATE = [18, 14, 3, 1];
  const now = Date.now();
  await t.tableInternals.mutate((s) => {
    const log = ((s.pipeline ??= {})[mid] ??= P.emptyPipeline());
    (seed.companies as { id: string }[]).slice(0, 4).forEach((c, k) => {
      const { entry: e } = P.openEntry(log, { id: `pl_mkt_${k}`, companyId: c.id, channel: "email", source: "record", via: "note", nowMs: now - (LATE[k] + 4) * DAY });
      e.due = P.dayOf(now - LATE[k] * DAY);
    });
  });
  const today = PM.memberToday();
  const v1 = await view();
  const ids = (await view()).entries.filter((r) => PM.nextOf(r, today).late > 0).map((r) => r.id);
  await PA.performPipeline(TOKL, { type: "pipeline.hideLate", ids: ids.slice(1) } as never);
  const v2 = await view();
  const cards = v2.entries.filter((r) => PM.nextOf(r, today).late > 0).length;
  check(`four cards say late, and every count says ${cards}`, cards >= 4 && PM.lateDeals(v2.entries, today).length === cards && PM.dueCounts(v2.entries, today).late === cards && v2.entries.filter((r) => PM.passes("late", r, today)).length === cards, { cards, late: PM.lateDeals(v2.entries, today).length, summary: PM.dueCounts(v2.entries, today).late, v0: v0.entries.length, v1: v1.entries.length });
  check("the ones hidden on Home leave its rows only", PM.lateShown(v2.entries, today).length === cards - ids.slice(1).length);
  check("Home's Late card headline counts them all; the hidden ones read and N more", /<LateMoves late=\{late\} total=\{lateAll\.length\}/.test(H) && /lateHeadline\(all\)/.test(src("app/post/ui3/HomeMoves.tsx")) && /const more = all - shown\.length/.test(src("app/post/ui3/HomeMoves.tsx")));

  console.log("\n5. Loading is never zeros");
  check("Your market is null while the table or the day is on its way", /const loading = c\.waiting \|\| \(!hp\.data && !hp\.failed\);/.test(src("app/post/ui3/marketData.ts")) && /loading \? null : marketFunnel/.test(src("app/post/ui3/marketData.ts")) && /const funnel = market\.funnel;/.test(H));
  const card = MK.slice(MK.indexOf("export function MarketCard"), MK.indexOf("const counts = FUNNEL_KEYS"));
  check("the loading card draws the rows' shape, no number and no empty line", /if \(!f\)/.test(card) && /data-market-loading/.test(card) && /<Bone /.test(card) && !/funnelHead|\{n\(|No companies/.test(card));
  check('"No companies match" only for a loaded answer with nothing in it', F.funnelHead({ target: [], moves: [] }) === "No companies match your ideal client yet" && !F.funnelHead({ target: ["a"], moves: [] }).startsWith("No"));

  console.log("\n6. Compact counts round to the nearest");
  for (const [n, want] of [[1659, "1.7K"], [1221, "1.2K"], [1050, "1.1K"], [1049, "1K"], [9950, "10K"], [999, "999"], [999_999, "1M"], [12_400, "12K"]] as const) check(`${n.toLocaleString("en-US")} shows as ${want}`, CC.compactCount(n) === want, CC.compactCount(n));

  console.log("\n7. One order");
  const fx = F.funnelOf(US(["SaaS"]), ["a", "b", "c", "d", "e"].map((id) => ({ id, facts: {}, fit: true, signal: id !== "a", hiredFn: true })), ["d", "c"]);
  check("strongest first: today's moves in their order, then a signal, then the rest", F.marketOrder(fx, fx.likely).join() === "d,c,b,e,a", F.marketOrder(fx, fx.likely));
  NL.setNavList(["x", "y", "z"]);
  check("a company opened from a list steps through that list, once", NL.takeNavList("y")?.join() === "x,y,z" && NL.takeNavList("y") === null);
  check("the drill-down sets its list before it opens a company, and the shell steps through it", /setNavList\(ids\), onClose\(\), c\.openCompany\(id\)/.test(MK) && /const list = takeNavList\(id\);/.test(src("app/post/TradingPost.tsx")) && /const navRows = ownList && ownList\.some/.test(src("app/post/TradingPost.tsx")));

  console.log("\n8. A read never adds to the pipeline");
  const before = (await view()).entries.length;
  await t.buildView(TOKL);
  await TP.targetsPage(TOKL, TM.targetsAsk({ tab: "saved" }));
  await view();
  check("reading the table, Companies' Your pipeline and the pipeline changes nothing", (await view()).entries.length === before, { before });

  console.log("\n9. Nothing to show, no section (owner, Dec 21, 2026)");
  const HM = src("app/post/ui3/HomeMoves.tsx");
  const CSS = src("app/post/ui3/pages.css");
  // Your best move today: loading and a failed read keep their cards; with no move there is no card.
  const fm = HM.slice(HM.indexOf("export function FirstMove"), HM.indexOf("const { m, w, i } = lead;"));
  check("Your best move today: no move, no card (loading and failed keep theirs, in that order)", fm.indexOf("if (loading)") > 0 && fm.indexOf("if (loading)") < fm.indexOf("if (!lead && failed)") && fm.indexOf("if (!lead && failed)") < fm.indexOf("if (!lead) return null;") && !/prospecting moves are done|No company fits|Nothing new at your/.test(HM));
  check("Needs you today: drawn for rows, while loading, or for Free's limit line; never an empty card", /const todayOn = listedN > 0 \|\| dayLoading \|\| \(moreMoves && !firstInStep\);/.test(H) && /\{todayOn \? \(/.test(H) && !/Nothing is due today|Start with step|Only your late follow-ups/.test(H) && /\) : dayLoading \? \(\s*<div className="m-panel-b" data-today-loading>/.test(H));
  check("Crystal Ball: drawn for rows or while reading, never \"Nothing new\"", /const cbOn = ball\.length > 0 \|\| cbLoading;/.test(H) && /\{cbOn \? \(/.test(H) && !/Nothing new this week|No early signals/.test(H));
  check("Warm Paths: drawn for a path or while the list loads, never an empty ask", /const warmOn = !!next \|\| warmLoading;/.test(H) && /\{warmOn \? \(/.test(H) && !/Turn your network into opportunity/.test(H) && /const warmLoading = !warm && !warmSnap\.off && !warmSnap\.failed;/.test(H));
  check("Your practice at a glance: drawn for a pipeline, a tile above 0, or while loading", /const pipeOn = !pipe \|\| pipeN > 0;/.test(H) && /const kpOn = pipeOn \|\| tiles\.some\(Boolean\);/.test(H) && /\{kpOn \? \(/.test(H) && /tiles\[0\] \? <button/.test(H) && /tiles\[1\] \? <button/.test(H) && /tiles\[2\] \? <button/.test(H));
  check("Your market: every number 0 once loaded draws no card; loading keeps its card", /if \(counts\.every\(\(x\) => x === 0\)\) return null;/.test(MK) && MK.indexOf("if (!f)") < MK.indexOf("if (counts.every"));
  check("Your market's drill-down: no ladder row, reason or way in at 0", /FUNNEL_KEYS\.filter\(\(k\) => f\[k\]\.length > 0\)/.test(MK) && /k === "all" \|\| count > 0/.test(MK) && /more\.known === 0 \? null/.test(MK) && /more\.warm === 0 \? null/.test(MK) && /more\.talk === 0 \? null/.test(MK));
  check("the lede names Your market only while its card is drawn", /const marketOn = !funnel \|\| funnel\.target\.length \+ funnel\.likely\.length \+ funnel\.active\.length \+ funnel\.moves\.length > 0;/.test(H) && /: marketOn\s*\? "Your market and your moves are below\."/.test(H));
  check("Your map: no fractional, no target with a path and no one to invite, no card (its bones keep the place while loading)", /if \(!faces\.length && !k\.targets\.length && !k\.invite && !t\.counts\.fractionals\) return null;/.test(src("app/post/ui3/GrowTile.tsx")) && /data-grow-tile="loading"/.test(src("app/post/ui3/GrowTile.tsx")));
  check("See today's moves only with moves to see", /\{f\.moves\.length \? \(\s*<button[^>]*mkt-go/.test(MK));
  check("the headline never says 0", !F.funnelHead({ target: ["a", "b"], moves: [] }).includes("0") && F.funnelHead({ target: ["a", "b"], moves: [] }) === "2 companies match most of your ideal client" && F.funnelHead({ target: [], moves: ["a"] }) === "1 move today" && F.funnelHead({ target: ["a"], moves: ["a"] }) === "1 move today, from 1 company that matches most of your ideal client");
  // The grid closes up: no wrapper drawn empty, the one card left takes the row, and on wide screens the named areas give way.
  check("no grid drawn empty: the panels' wrappers only with a card in them", /\{panelsN \? \(/.test(H) && /\{cbOn \|\| warmOn \? \(/.test(H) && /\{todayOn \|\| kpOn \? \(/.test(H));
  check("phone and laptop: the one card left in a row takes the row", /\.u3p \.h-grid > :only-child \{ grid-column: 1 \/ -1; \}/.test(CSS));
  check("wide screens: fewer than four cards share the row, no empty named area", /h-cols\$\{panelsN < 4 \? " part" : ""\}/.test(H) && /\.u3p \.h-cols\.part \{ grid-template-areas: none; grid-template-columns: repeat\(var\(--top\), minmax\(0, 1fr\)\); \}/.test(CSS) && /\.u3p \.h-cols\.part \{ grid-template-areas: none; grid-template-columns: repeat\(var\(--n\), minmax\(0, 1fr\)\); \}/.test(CSS) && /\.u3p \.h-cols \.today \{ grid-area: mv; \}/.test(CSS) && !/h-grid\.two > :first-child/.test(CSS));

  console.log("\n10. In Chromium: no empty card, and the rows close up (made-up members)");
  let pw: typeof import("playwright") | null = null;
  try {
    pw = createRequire(path.join(ROOT, "package.json"))("playwright");
  } catch {}
  if (!pw || !existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
    console.log("  (skipped: needs Playwright and npm run build)");
    return;
  }
  const PORT = Number(process.env.MKT_PORT || process.env.PORT || 7483);
  const BASE = `http://localhost:${PORT}`;
  const sdir = mkdtempSync(path.join(tmpdir(), "rn-mkt-ui-"));
  execFileSync("node", [path.join(ROOT, "scripts/test-personas.mjs"), "--state", seedFile, path.join(sdir, "intel.json")], { stdio: "ignore" });
  const env: NodeJS.ProcessEnv = { ...process.env, RN_INTEL_SEED: seedFile, RN_DATA_DIR: sdir, RN_UI3: "on", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_ADMIN_EMAILS: "admin-qa@example.com", RN_CRON_SECRET: "qa-cron" };
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: "ignore" });
  const br = await pw.chromium.launch();
  try {
    let up = false;
    for (let k = 0; k < 120 && !up; k++) {
      try {
        up = (await realFetch(`${BASE}/api/health`)).ok;
      } catch {}
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    check("the server is up on made-up data", up);
    const EMPTY = /No fractionals in your sources yet|hasn't seen your network yet|prospecting moves are done|Nothing is due today|Turn your network into opportunity|Nothing new this week|No early signals this week|No companies match your ideal client|No company fits your ideal client|Start with step \d+ above|0 of 0/;
    // Each row of cards (same top) fills the panels' width: no empty cell beside a card.
    const rowsFill = () =>
      document.querySelectorAll(".h-cols").length === 0 ||
      [...document.querySelectorAll<HTMLElement>(".h-cols")].every((box) => {
        const W = box.getBoundingClientRect().width;
        const cards = [...box.querySelectorAll<HTMLElement>(":scope > .h-grid > section")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
        const rows = new Map<number, DOMRect[]>();
        for (const r of cards) {
          const k = [...rows.keys()].find((t) => Math.abs(t - r.top) < 3) ?? r.top;
          rows.set(k, [...(rows.get(k) ?? []), r]);
        }
        return [...rows.values()].every((rs) => Math.abs(Math.max(...rs.map((r) => r.right)) - Math.min(...rs.map((r) => r.left)) - W) < 3);
      });
    // Take each card away as Home does (its wrapper too when emptied, the count on .h-cols), then measure again. On made-up
    // data a member may have none of the four cards: then the four are drawn as Home draws them, with a line each.
    const dropEach = () => {
      let box = document.querySelector<HTMLElement>(".h-cols");
      if (!box) {
        const wrap = document.querySelector<HTMLElement>(".u3-wrap");
        if (!wrap) return [] as boolean[];
        box = document.createElement("div");
        box.className = "h-cols";
        box.innerHTML = '<div class="h-grid"><section class="m-panel cbprev"><p class="m-sub">Made-up card.</p></section><section class="m-panel nextmove"><p class="m-sub">Made-up card.</p></section></div><div class="h-grid two"><section class="m-panel today"><p class="m-sub">Made-up card.</p></section><section class="m-panel kpis"><p class="m-sub">Made-up card.</p></section></div>';
        wrap.append(box);
      }
      const html = box.innerHTML;
      const names = [".cbprev", ".nextmove", ".today", ".kpis"].filter((q) => box.querySelector(q));
      const out: boolean[] = [];
      for (const q of names) {
        box.innerHTML = html;
        box.querySelector(q)?.remove();
        box.querySelectorAll(":scope > .h-grid").forEach((g) => g.children.length || g.remove());
        const left = [".cbprev", ".nextmove", ".today", ".kpis"].filter((x) => box.querySelector(x));
        box.classList.toggle("part", left.length < 4);
        box.style.setProperty("--n", String(left.length));
        box.style.setProperty("--top", String(left.filter((x) => x !== ".today").length || 1));
        const W = box.getBoundingClientRect().width;
        const cards = [...box.querySelectorAll<HTMLElement>(":scope > .h-grid > section")].map((e) => e.getBoundingClientRect());
        const rows = new Map<number, DOMRect[]>();
        for (const r of cards) {
          const k = [...rows.keys()].find((t) => Math.abs(t - r.top) < 3) ?? r.top;
          rows.set(k, [...(rows.get(k) ?? []), r]);
        }
        out.push([...rows.values()].every((rs) => Math.abs(Math.max(...rs.map((r) => r.right)) - Math.min(...rs.map((r) => r.left)) - W) < 3));
      }
      box.innerHTML = html;
      return out;
    };
    const who = [81, 82, 84, 85].map((k) => seed.members[k]).filter(Boolean) as { token: string }[];
    // Past the path's first steps (daily picks by email, network in, an invite, a company opened), so Home is the full page.
    for (const m of who) {
      const H = { "content-type": "application/json", origin: BASE, cookie: `rn_table=${m.token}` };
      const act = (a: object) => realFetch(`${BASE}/api/table`, { method: "POST", headers: H, body: JSON.stringify({ action: a }) });
      const tv = (await (await realFetch(`${BASE}/api/table`, { headers: H })).json()) as { companies?: { id: string }[] };
      await act({ type: "journeyMark", what: "slackEmail" });
      await act({ type: "journeyMark", what: "invite" });
      await act({ type: "journeyMark", what: "explore", companyId: tv.companies?.[0]?.id });
      await realFetch(`${BASE}/api/paths`, { method: "POST", headers: H, body: JSON.stringify({ op: "import", csv: "First Name,Last Name,URL,Email Address,Company,Position,Connected On\nAda,Qamadeup,https://www.linkedin.com/in/qa-mkt-1,,Made Up Co,Head of Sales,01 Mar 2024" }) });
    }
    for (const [w, h] of [[390, 844], [1440, 900], [1920, 1080], [2300, 1200]] as const) {
      const ctx = await br.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) });
      let empty: string[] = [];
      let gaps = 0;
      let dropped = 0;
      let dropGaps = 0;
      let zeroRows = 0;
      let early = 0;
      for (const [k, m] of who.entries()) {
        await ctx.clearCookies();
        await ctx.addCookies([{ name: "rn_table", value: m.token, url: BASE }]);
        const pg = await ctx.newPage();
        await pg.goto(`${BASE}/`, { waitUntil: "networkidle" }).catch(() => {});
        await pg.waitForTimeout(3000);
        if (await pg.locator("[data-home-early], .as-ways").count()) early++;
        const text = (await pg.locator("main").innerText().catch(() => "")).replace(/\s+/g, " ");
        const hit = EMPTY.exec(text);
        if (hit) empty.push(`member ${k}: ${hit[0]}`);
        zeroRows += await pg.locator('[data-funnel][data-count="0"]').count();
        if (!(await pg.evaluate(rowsFill))) gaps++;
        const d = await pg.evaluate(dropEach);
        dropped += d.length;
        dropGaps += d.filter((x) => !x).length;
        await pg.close();
      }
      check(`${w} wide: the full Home for every member, no card that has nothing in it, and no Your market row at 0`, early === 0 && !empty.length && zeroRows === 0, { early, empty, zeroRows });
      check(`${w} wide: every row of cards fills the width`, gaps === 0, { gaps });
      check(`${w} wide: with each card taken away in turn (${dropped} layouts), the rest close up`, dropped > 0 && dropGaps === 0, { dropped, dropGaps });
      await ctx.close();
    }
  } finally {
    await br.close();
    server.kill();
    rmSync(sdir, { recursive: true, force: true });
  }
}

main()
  .catch((e) => {
    console.error(e);
    failures++;
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
