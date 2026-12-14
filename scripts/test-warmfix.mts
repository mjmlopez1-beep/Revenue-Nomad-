/**
 * Checks of the outside audit's two findings (2026-12-04): the warm path that never arrived, and the slow start.
 *
 *   npx tsx scripts/test-warmfix.mts
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end. Every person,
 * company and file in them is made up.
 *
 *  1. Warm paths' list carries each warm company's route in words (WarmRow.route: who to go through, how the member
 *     knows them, who decides), the same words as the company's own way in (GET ?way=), never at a locked company.
 *  2. Home's "a warm path to X is ready" is the row Warm Paths opens on, and only when that row has its route in words.
 *  3. Warm Paths draws the route in words before the drawing: on the server, while the drawing is still on its way; the
 *     slow message after MAP_SLOW_MS with the route still up; the error state with Try again; reads that never hang.
 *  4. The slow start: a member's Crystal Ball days are worked out once a load, the whole-table passes once a minute for
 *     every member, the first payload stays small, and the server times stay under the measured level with headroom
 *     (scripts/bench-startup.mts, a made-up seed the size of the real one).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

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
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const ym = (monthsAgo: number) => new Date(NOW - monthsAgo * 30.44 * DAY).toISOString().slice(0, 7);
const dir = mkdtempSync(path.join(tmpdir(), "rn-warmfix-"));

/* ---------- the made-up world ---------- */
const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", hq: "Austin, TX" } });
const seat = (id: string, companyId: string, fn: string, operator: string, start: string, end: string | null) => ({
  id,
  companyId,
  fields: { source: "Published engagement", function: fn, role: `Fractional ${fn} Lead`, operator, start, ...(end ? { end, status: "Ended" } : { status: "Active" }), type: "Fractional" },
});
const NAMES = ["Rodinaqa Software", "Cedarqa and Pine", "Halcyonqa Freight", "Larkspurqa Learning", "Bluegateqa Systems", "Fernhillqa Software"];
const IDS = NAMES.map((_, i) => `c_w${String.fromCharCode(97 + i)}`);
const seed = {
  builtAt: ago(30),
  members: [
    { id: "mem_jo", name: "Jordan Averyqa", email: "jordan@example.com", title: "Fractional VP Sales", token: "tok-wf-jo-0001" },
    { id: "mem_rita", name: "Rita Okaforqa", email: "rita@example.org", title: "Fractional CRO", token: "tok-wf-rita-0001" },
    { id: "mem_nell", name: "Nell Brooksqa", email: "nell@example.org", title: "Fractional CFO", token: "tok-wf-nell-0001" },
  ],
  companies: NAMES.map((n, i) => co(IDS[i], n)),
  engagements: [
    seat("e_wa_rita", IDS[0], "Marketing", "Rita Okaforqa", ym(8), null),
    seat("e_wb_rita", IDS[1], "Marketing", "Rita Okaforqa", ym(30), ym(10)),
    seat("e_wd_nell", IDS[3], "Finance", "Nell Brooksqa", ym(20), ym(3)),
    { id: "e_wc_role", companyId: IDS[2], fields: { source: "Demand scan", function: "Sales", role: "Fractional VP Sales", status: "Open role", type: "Fractional" } },
  ],
  contacts: [
    { id: "p_wa_dm", engagementId: "e_wa_rita", source: "Published engagement", fields: { name: "Dana Whitfieldqa", title: "CEO", relationship: "Reported to" } },
    { id: "p_wb_dm", companyId: IDS[1], source: "Published engagement", fields: { name: "Cora Deciderqa", title: "CEO", relationship: "Decision maker" } },
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
// Jordan opened the first three; the rest stay locked.
const OPEN = [IDS[0], IDS[1], IDS[2]];
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: Object.fromEntries(OPEN.map((id) => [`${id}.identity`, ["mem_jo"]])),
    seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(1)])),
    profiles: {
      mem_jo: { function: "Sales", title: "Fractional VP Sales", onboarded: true, icp: { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [] } },
      mem_rita: { fractionals: true, onboarded: true },
      mem_nell: { fractionals: true, onboarded: true },
    },
    names: {},
    connector: { alerts: {}, grants: [] },
    conversations: [],
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_UI3: "on",
});
for (const k of ["RN_GOOGLE", "RN_PATHS", "RN_SUGGEST", "RN_LOCKED_MATCHES", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "RN_SCAN", "RN_BILLING", "RN_SCAN_TEST", "RN_INTEL_SEED_KEY"]) delete process.env[k];

const JO = "tok-wf-jo-0001";
type WarmView = import("../lib/paths/types.ts").WarmView;
type WayInView = import("../lib/paths/types.ts").WayInView;

async function main() {
  const t = await import("../lib/table.ts");
  const W = await import("../lib/paths/ways.ts");
  const PT = await import("../lib/paths/types.ts");
  const model = await import("../app/post/ui3/model.ts");
  const pub = (id: string) => t.tableInternals.pubId(id);

  /* ---------- 1. the route in words, from what Warm paths already loads ---------- */
  console.log("\nThe route in words, in Warm paths' own list");
  const v = (await W.warmView(JO)) as WarmView;
  const warmRows = model.warmList(v);
  check("the member has warm paths to check", warmRows.length >= 1, v.rows.map((r) => [r.name, r.via]));
  let same = 0;
  const diffs: unknown[] = [];
  for (const r of warmRows) {
    const way = (await W.wayIn(JO, r.id)) as WayInView;
    const best = model.oneRoutePerTarget(way.routes)[0];
    const fromWay = best ? PT.routeTextOf(best) : null;
    if (r.route && JSON.stringify(fromWay) === JSON.stringify(r.route)) same++;
    else diffs.push({ name: r.name, row: r.route, way: fromWay });
  }
  check("every warm company's route in words is the same as its way in's best route (one source for both)", same === warmRows.length, diffs);
  const first = warmRows[0];
  check("the route in words names who to go through, how the member knows them, and who decides", !!first?.route?.through?.label && !!first.route.how.words && !!first.route.decider.label, first?.route);
  check("a locked company carries no route in words, and its name is nowhere in the answer", v.rows.filter((r) => r.locked).every((r) => !r.route) && !JSON.stringify(v).includes(NAMES[3]) && !JSON.stringify(v).includes(NAMES[4]));
  check("a cold note to who decides is no route in words in the list (only warm ways in carry one)", v.rows.filter((r) => r.src === "direct").every((r) => !r.route));
  const lines = first?.route ? model.routeLines(first.route, first.name!) : null;
  check(
    "the three lines read plainly: Go through, how you know them, who decides, and one Draft a note",
    !!lines && /^Go through /.test(lines.who) && lines.how.length > 3 && / decides at /.test(lines.decider) && /^Draft a note/.test(lines.act),
    lines,
  );
  const direct = model.routeLines({ through: null, how: { words: "You have never met", rel: null, from: null }, decider: { label: "Their CEO", sub: "CEO · decides", locked: true, company: false }, cold: true }, "Acmeqa");
  check("a decider whose name is locked is said by role, and the note is to whoever decides", direct.who === "Write to whoever decides directly." && direct.decider === "Their CEO, CEO, decides at Acmeqa." && direct.act === "Draft a note", direct);
  const all = JSON.stringify([lines, direct]);
  check("the words: no em dash, no 'we', no AI words", !/—/.test(all) && !/\bwe\b/i.test(all) && !/\bAI\b/.test(all));

  /* ---------- 2. Home's ready claim is Warm Paths' row ---------- */
  console.log("\nHome's ready claim matches Warm Paths");
  const ready = model.readyPath(v);
  check("the ready path is the row Warm Paths opens on (the first of the one warm list)", !!ready && ready.id === warmRows[0].id && !!ready.route);
  const noRoute = { ...v, rows: v.rows.map((r) => ({ ...r, route: null })) };
  check("with no route in words, Home says no path is ready", model.readyPath(noRoute) === null);
  const home = src("app/post/ui3/Home.tsx");
  check("Home's lede says ready only from readyPath (never from the list alone)", /const ready = readyPath\(warm\)/.test(home) && /ready \? `a warm path to \$\{ready\.name\} is ready`/.test(home) && !/next \? `a warm path to \$\{next\.name\} is ready`/.test(home));

  /* ---------- 3. the page: the words first, the drawing after, and when it is slow or fails ---------- */
  console.log("\nWarm Paths: the route in words before the drawing");
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { UiCtx } = await import("../app/post/ui.tsx");
  const { AppCtxProvider } = await import("../app/post/shell/pages.tsx");
  const noop = () => {};
  const view = await t.buildView(JO);
  const me = view.me!;
  const PM = await import("../app/post/model.ts");
  const infos = PM.deriveAll(view.companies);
  const ui = { me, act: async () => ({ ok: true, message: "" }), layout: "wide", busy: new Set(), flash: new Set(), pulse: null, unlock: noop, unlockMany: async () => true, edit: noop, fill: async () => true, openCompany: noop, openAdd: noop, isHidden: () => false, holdsSeat: () => false, addable: () => [], seats: { n: 0, missing: 0 }, openSeats: noop, openPage: noop, contact: null };
  const app = { me, infos, byId: new Map(infos.map((i: { c: { id: string } }) => [i.c.id, i])), phone: false, ui2: true, ui3: true, waiting: false, table: {}, start: { stripOff: () => false, dismissStrip: noop, run: noop, six: { of: 5 } }, openProfile: noop, openPage: noop, openSeats: noop, openCompany: noop, hrefOf: () => "#", refresh: async () => {}, legacy: { home: null, table: null, homeProps: { data: null } }, shell: { wayCo: first?.id ?? null, radar: { data: null } } };
  const render = (el: unknown) => renderToStaticMarkup(React.createElement(UiCtx.Provider, { value: ui as never }, React.createElement(AppCtxProvider, { value: app as never }, el as never)));
  const text = (x: string) => x.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  // The shared list as the page has it once GET ?warm=1 answered (data.ts loadWarm), with the company's way in still on its way.
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string) => (String(u).includes("warm=1") ? new Response(JSON.stringify({ warm: v }), { status: 200 }) : new Promise(() => {}))) as typeof fetch;
  const data = await import("../app/post/ui3/data.ts");
  await data.loadWarm(true);
  const WarmPage = await import("../app/post/ui3/Warm.tsx");
  let html = "";
  try {
    html = render(React.createElement(WarmPage.Ui3Warm));
  } catch (e) {
    html = `render failed: ${(e as Error).message}`;
  }
  // Changed (owner, 2026-12-11): Warm Paths opens on its list (My Network and Warm Paths are one page); one company's way
  // in, with the route in words, opens when something names the company (a company page, Home, the pipeline, ?w=). Above,
  // the page opened on the first warm company, as ?w= opens it. With no company named it draws the list, never a crash.
  let homeHtml = "";
  try {
    homeHtml = renderToStaticMarkup(React.createElement(UiCtx.Provider, { value: ui as never }, React.createElement(AppCtxProvider, { value: { ...app, shell: { ...app.shell, wayCo: null } } as never }, React.createElement(WarmPage.Ui3Warm) as never)));
  } catch (e) {
    homeHtml = `render failed: ${(e as Error).message}`;
  }
  check("with no company named, Warm Paths opens on its list (it draws, the list's loader first), not one company's way in", !/render failed/.test(homeHtml) && /Finding your warm paths/.test(homeHtml) && !/data-text-route=/.test(homeHtml), homeHtml.slice(0, 300));
  globalThis.fetch = realFetch;
  const at = (re: RegExp) => html.search(re);
  check("the page draws while the drawing is still on its way", /data-text-route=/.test(html), html.slice(0, 300));
  check("the route in words is on the page, above where the drawing goes", at(/data-text-route=/) >= 0 && at(/data-map-state=/) > at(/data-text-route=/), { text: at(/data-text-route=/), map: at(/data-map-state=/) });
  check("...with who to go through, how the member knows them and who decides, from the list alone", !!lines && text(html).includes(lines.who) && text(html).includes(lines.decider), text(html).slice(0, 600));
  check("...and its one action, Draft a note", /data-route-act[^>]*>[\s\S]*?Draft a note/.test(html));
  check("no drawing yet: the map waits, the words don't", /data-map-state="loading"/.test(html) && !/class="gr-/.test(html));
  const slow = render(React.createElement(WarmPage.MapWait, { state: "slow", hasText: true, onRetry: noop }));
  check(`slow: after ${WarmPage.MAP_SLOW_MS} ms the page says so, and the route in words stays (it is outside the map's place)`, text(slow).includes("The map is taking a while. Here is your way in.") && WarmPage.MAP_SLOW_MS <= 5000);
  const bad = render(React.createElement(WarmPage.MapWait, { state: "failed", hasText: true, onRetry: noop }));
  check("failed: an error state with Try again, the route in words still above", /role="alert"/.test(bad) && />Try again</.test(bad) && text(bad).includes("The map didn't load."));
  check(
    "the drawing's states: loading, then slow, failed on an error, drawn when the way in is here",
    model.mapStateOf({ data: null, failed: false, off: false }, false) === "loading" &&
      model.mapStateOf({ data: null, failed: false, off: false }, true) === "slow" &&
      model.mapStateOf({ data: null, failed: true, off: false }, true) === "failed" &&
      model.mapStateOf({ data: {}, failed: false, off: false }, true) === "ready",
  );
  const warmSrc = src("app/post/ui3/Warm.tsx");
  check("the route in words never waits on the drawing: it renders before and outside the map's states", warmSrc.indexOf("<TextRoute") > 0 && warmSrc.indexOf("<TextRoute") < warmSrc.indexOf("<MapWait") && warmSrc.indexOf("<MapWait") < warmSrc.indexOf("<RelMap"));
  check("Try again reads the way in again", /<MapWait state=\{mapState\} hasText=\{!!text\} onRetry=\{\(\) => void way\.reload\(\)\}/.test(warmSrc));
  const ways = src("app/post/network/useWays.ts");
  check("a read that hangs is given up (AbortController, GET_TIMEOUT_MS) and reads as failed, never a loader for good", /new AbortController\(\)/.test(ways) && /GET_TIMEOUT_MS = \d/.test(ways) && /signal: ac\.signal/.test(ways));
  check("Try again shows loading again, not the old failure", /setS\(\(x\) => \(x\.failed \? \{ \.\.\.x, failed: false \} : x\)\)/.test(ways));
  check("nothing sends from the route in words: its action opens a draft (PersonDraftSheet) or the ask sheet", /setTextNote\(/.test(warmSrc) && /<PersonDraftSheet r=\{textNote\}/.test(warmSrc));

  /* ---------- 4. the slow start ---------- */
  console.log("\nThe slow start");
  const radar = await import("../lib/radar/index.ts");
  const signals = await import("../lib/radar/signals.ts");
  const { firstPage } = await import("../lib/firstPage.ts");
  const { pipelineViewFor } = await import("../lib/pipelineActions.ts");
  const RITA = "tok-wf-rita-0001";
  const d0 = radar.dayRowsStats().builds;
  const f = await firstPage(JO, "");
  await W.warmView(JO);
  await pipelineViewFor(JO);
  await W.wayIn(JO, pub(IDS[0]));
  await t.buildView(JO);
  const d1 = radar.dayRowsStats().builds;
  check("one load (Home's first screen, Warm paths, the pipeline, a way in, the full table) works out the member's Crystal Ball days at most twice (the day's list and the kept days)", d1 - d0 <= 2, d1 - d0);
  const p0 = signals.passStats().builds;
  await firstPage(RITA, "");
  await W.warmView(RITA);
  check("another member in the same minute reads the same whole-table passes (none run again)", signals.passStats().builds === p0, signals.passStats().builds - p0);
  check("Home's first payload stays small (under 20 KB)", JSON.stringify(f).length < 20_000, JSON.stringify(f).length);
  // Carried across commits that touch nothing the days read (radar CRYSTAL_BLIND): another member's follow, a credit.
  const ball0 = JSON.stringify(await radar.radarView(JO, null, undefined, "auto"));
  const dC = radar.dayRowsStats().builds;
  await t.tableInternals.mutate((d) => void (d.follows = { ...(d.follows ?? {}), mem_rita: [IDS[2]] }));
  await t.tableInternals.mutate((d) => void (d.ledger = [...(d.ledger ?? []), { memberId: "mem_rita", delta: 1, reason: "made-up", at: new Date().toISOString() }]));
  const ball1 = JSON.stringify(await radar.radarView(JO, null, undefined, "auto"));
  check("Crystal Ball's days are carried across a follow and a credit (not worked out again)", radar.dayRowsStats().builds === dC, radar.dayRowsStats().builds - dC);
  check("and the carried view is the one worked out before", ball1 === ball0);
  await t.tableInternals.mutate((d) => void (d.profiles = { ...d.profiles, mem_jo: { ...d.profiles.mem_jo, title: "Fractional VP Sales." } }));
  await radar.radarView(JO, null, undefined, "auto");
  check("but worked out again after a change they read (a profile)", radar.dayRowsStats().builds > dC);
  // Blind means blind: nothing named in CRYSTAL_BLIND is read while a member's days are worked out (on a copy: a draft is never kept).
  {
    const read = new Set<string>();
    const s0 = await t.loadState();
    const spy = new Proxy({ ...s0 } as object, {
      get: (o, k, r) => (typeof k === "string" && read.add(k), Reflect.get(o, k, r)),
      has: (o, k) => (typeof k === "string" && read.add(k), Reflect.has(o, k)),
      ownKeys: (o) => (read.add("*"), Reflect.ownKeys(o)),
    });
    for (const id of ["mem_jo", "mem_rita"]) radar.crystalCompanyIds(await t.loadSeed(), spy as never, (await t.memberById(id))!, Date.now());
    const bad = [...read].filter((k) => radar.CRYSTAL_BLIND.has(k) || k === "*");
    check("a member's Crystal Ball days read no part named blind (CRYSTAL_BLIND)", read.size > 0 && !bad.length, bad);
  }
  // Worked out in slices on the served state: the thread is given back between pieces (lib/stateCopy.ts runStepsPaced).
  const rSrc = src("lib/radar/index.ts");
  check("the page's Crystal Ball is worked out in slices (dayRowsPaced), keyed by the UTC day, never the minute", /await dayRowsPaced\(c, m,/.test(rSrc) && /runStepsPaced\(dayRowsSteps\(/.test(rSrc) && !/Math\.floor\(c\.nowMs \/ 60_000\)/.test(rSrc));
  check("the morning run gives the thread back between members", /for \(const m of c\.idx\.all\) \{\n    await pause\?\.\(\);/.test(rSrc));
  const tSrc = src("lib/radar/signals.ts");
  check("only the served state's passes are kept, never a draft an action is changing", /if \(!isCommittedState\(s\)\) return f\(\);/.test(tSrc) && /if \(!isCommittedState\(c\.s\)\) return dayRowsOf/.test(src("lib/radar/index.ts")));
  const waysSrc = src("lib/paths/ways.ts");
  check("who a leader hired is indexed once an answer (hiredIndex), not a pass over every leader and seat per leader", /function hiredIndex\(cx: Cx\)/.test(waysSrc) && !/\[\.\.\.cx\.w\.leadersAt\.values\(\)\]\.flat\(\)\.find/.test(waysSrc));

  // Server time on a made-up seed the size of the real one: under the measured level (bench-startup.mts) with headroom.
  if (process.env.WARMFIX_BENCH !== "0") {
    let out: { first: { p50: number; p95: number; bytes: number }; home: { p50: number }; way: { p50: number } | null } | null = null;
    try {
      const line = execFileSync(process.execPath, ["--import", "tsx", "scripts/bench-startup.mts", "--json", "--runs", "4"], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 600_000 })
        .trim()
        .split("\n")
        .pop()!;
      out = JSON.parse(line);
    } catch (e) {
      check("the startup bench runs", false, (e as Error).message);
    }
    if (out) {
      // Measured after the fix (2026-12-04, this sandbox): first p50 about 40 ms, Home p50 about 170 ms, a way in about 10 ms.
      // Before: first 290 to 410 ms, Home 1,260 to 1,580 ms, a way in 345 to 460 ms. The limits sit between, with headroom.
      check("the first /api/table call on Home's address: p50 under 200 ms on a made-up seed of 7,400 companies", out.first.p50 < 200, out.first);
      check("time to first interactive Home: p50 under 700 ms", out.home.p50 < 700, out.home);
      check("one company's way in (what the drawing waits on): p50 under 150 ms", !!out.way && out.way.p50 < 150, out.way);
      check("the first payload: under 20 KB", out.first.bytes < 20_000, out.first.bytes);
    }
  }
}

main()
  .catch((e) => {
    failed++;
    console.log(`FAIL the checks ran to the end: ${(e as Error).stack}`);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
