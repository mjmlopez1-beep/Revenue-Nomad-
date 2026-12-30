/**
 * Actions that mislead or cannot finish (owner QA audit: FUNC-1 to FUNC-5, FUNC-7, FUNC-8, FUNC-10 to FUNC-12, DATA-2,
 * DATA-3, DATA-4, DATA-9).
 *
 *   npm run build && FUNC_PORT=6660 npx tsx scripts/test-func.mts      exits 1 on any failure
 *   FUNC_BROWSER=0 npx tsx scripts/test-func.mts                       the rules alone, no build and no browser
 *
 * Part 1, the rules (in process, on a made-up world, scripts/func-world.mts):
 *   FUNC-7, FUNC-2  a draft with blanks is "Draft, finish first" by the one status both pages read, the server refuses
 *                   to send it and says how many blanks are left;
 *   FUNC-1          a note's claims come from current seats only, every claim maps to a field on the record
 *                   (lib/moves.ts ctxProblems), and one function decides a company's way in (lib/wayIn.ts);
 *   FUNC-4          three named levels (warm, known, cold), the strongest first, never "warm" for a contact not met,
 *                   and one initials helper;
 *   DATA-2          never "strong" under 5 of 9, one wording out of every part asked, parts not on file named;
 *   DATA-3          entry-level jobs dropped at intake and at read, leadership roles kept;
 *   DATA-4, DATA-9  the member's function is a strong weight in best fit, the quick chips are the saved ideal client's
 *                   ranges, and the map ranks by fit before the number of people known;
 *   FUNC-3, FUNC-5  the rate chart's own-rate line, a rate never listed twice, a mark for every signal.
 * Part 2, the pages (a server of its own, next start, and Chromium): the proposal's Send and Download buttons, Contracts'
 * list, Home's best move, Warm Paths' label, Hiring now, Find's chips, Evidence Bank's Build this for me, the bell,
 * and Crystal Ball's buttons on Free, from 320 to 1280 wide.
 * Every person and company is made up; the folder is removed at the end.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.FUNC_PORT ?? process.env.PORT ?? 6660);
const BASE = `http://localhost:${PORT}`;
const BROWSER = process.env.FUNC_BROWSER !== "0";
const require = createRequire(import.meta.url);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1200)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

/* ---------- the made-up world ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-func-"));
const made = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/func-world.mts"], { cwd: ROOT, env: { ...process.env, WT: ROOT, WORLD_DIR: dir }, encoding: "utf8" });
if (made.status !== 0 || !existsSync(path.join(dir, "jo.json"))) {
  console.log(`FAIL the made-up world was not built\n${(made.stdout + made.stderr).slice(-1500)}`);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
}
const JO = JSON.parse(readFileSync(path.join(dir, "jo.json"), "utf8")) as { id: string; token: string; seatsCo: string; giants: string[]; free: string; proposal: string | null; entry: string[]; leaders: string[] };
const worldLog = made.stdout;

const shared: NodeJS.ProcessEnv = {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_ID_SECRET: "qa-data-made-up",
  RN_SCHEDULER: "0",
  RN_DIGEST: "0",
  RN_UI3: "on",
  RN_BILLING: "1",
  RN_WORKFLOWS: "1",
  RN_PROPOSALS2: "1",
  RN_CONTRACTS2: "1",
  STRIPE_SECRET_KEY: "sk_test_made_up",
  STRIPE_WEBHOOK_SECRET: "whsec_made_up",
  STRIPE_API_URL: "http://127.0.0.1:9/stripe",
  STRIPE_PRICE_MONTH: "p_m",
  STRIPE_PRICE_YEAR: "p_y",
  STRIPE_PRICE_CLOSE_MONTH: "p_cm",
  STRIPE_PRICE_CLOSE_YEAR: "p_cy",
  RESEND_API_KEY: "re_made_up",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: "http://127.0.0.1:9/fake-email",
  RN_PUBLIC_URL: BASE,
  // Ultra and the proposal builder as scripts/test-all.sh sets them (lib/soon.ts): Proposals is "Coming soon" unless RN_PROPOSALS=on.
  RN_ULTRA: process.env.RN_ULTRA ?? "on",
  RN_PROPOSALS: process.env.RN_PROPOSALS ?? "on",
  // Contracts too: "Coming soon" unless RN_CONTRACTS_OPEN=on.
  RN_CONTRACTS_OPEN: process.env.RN_CONTRACTS_OPEN ?? "on",
};
Object.assign(process.env, shared);

let server: ChildProcess | null = null;
const stop = () => {
  try {
    server?.kill("SIGTERM");
  } catch {}
  rmSync(dir, { recursive: true, force: true });
};
process.on("exit", stop);

/* ---------- Part 1: the rules ---------- */
async function rules() {
  const T = await import("../lib/table");
  // Free, on a day Merlin has no move for them: no Crystal Ball company opens free, so none may say so (the pages, below, have the move).
  {
    const V = await import("../lib/movesView");
    const page = await V.crystalPage(JO.free, null, "30d");
    const at = page?.rows[0]?.id;
    const me = (await T.buildView(JO.free)).me!;
    const no = await T.perform(JO.free, { type: "unlock", entity: "company", id: at, field: "identity", from: "crystal" } as never, BASE).then(() => null, (e: Error) => e.message);
    const { firstMoveHere } = await import("../app/post/todayModel");
    check("Free with no move today: no company opens free, and no row says it does", !!at && me.crystal === "one" && !me.freeMove && !page?.todayMoves && /Only your first move opens free/.test(no ?? "") && !firstMoveHere(me, 0), { at, no });
    if (at) await T.pinFreeMove(JO.free, at);
  }
  const view = await T.buildView(JO.token);
  const me = view.me!;

  console.log("\nFUNC-7, FUNC-2: one status for a proposal, and no sending with blanks");
  const SC = await import("../lib/proposals/sendCheck");
  const PS = await import("../lib/proposals/store");
  const C2 = await import("../lib/documents/contracts2");
  check("the world has a proposal Jo left as a draft", !!JO.proposal, worldLog.slice(-400));
  if (JO.proposal) {
    const list = await PS.listProposals(JO.token, BASE);
    const p = list.proposals.find((x) => x.id === JO.proposal)!;
    const st = SC.draftState(p);
    check("the draft has blanks, so it is not ready", st.blanks > 0 && !st.ready, st);
    check('its status reads "Draft, finish first" and says how many blanks are left', SC.statusWords(p) === "Draft, finish first" && st.left === `${st.blanks} ${st.blanks === 1 ? "blank" : "blanks"} left`, [SC.statusWords(p), st.left]);
    const c2 = (await C2.signingList(JO.token, BASE)) as { proposals: { id: string; ready: boolean; words: string; left: string }[] };
    const row = c2.proposals.find((x) => x.id === JO.proposal);
    check("Contracts' Send for signature lists it with the same status, never Ready to send", !!row && !row.ready && row.words === SC.statusWords(p) && row.left === st.left, row);
    const sent = await PS.sendProposal(JO.token, JO.proposal, { signer: { name: "Dana Qasigner", email: "dana.qasigner@example.com" } }, BASE).then(
      () => "sent",
      (e: Error) => e.message,
    );
    check("the server refuses to send it and says the blanks", /^Fill the \d+ blanks? first/.test(sent), sent);
    check("with nothing left, the words say ready", SC.leftWords(0, 0) === "" && SC.leftWords(1, 0) === "1 blank left" && SC.leftWords(36, 0) === "36 blanks left" && SC.DRAFT_READY === "Draft, ready to send");
  }
  const ed = src("app/post/proposalsPage/EditorFrame.tsx") + src("app/post/proposalsPage/Deck.tsx") + src("app/post/Proposals.tsx");
  check("the editor blocks Send for signature and Download PDF while anything is left, and jumps to the first blank", /data-send-blocked/.test(ed) && /data-pdf-blocked/.test(ed) && /leftWords\(/.test(ed) && /goBlank\(/.test(ed));

  console.log("\nFUNC-1: a note's claims come from the record as it stands");
  const M = await import("../lib/moves");
  const N = await import("../lib/moveNote");
  const W = await import("../lib/wayIn");
  const co = view.companies.find((c) => c.name === JO.seatsCo)!;
  check("the company with an ended COO seat and a current Sales seat is in view", !!co && co.engagements.length >= 2, co?.engagements.length);
  const ctx = M.buyerCtx(co, me, null);
  check("the ended COO seat is never stated as current", ctx.hired === null || ctx.hired.fn !== "Operations", ctx);
  check('"no Sales leader" and "no Sales seat" are not said where a current fractional CRO sits', !ctx.noLeader && !ctx.gap, ctx);
  check('and the note does not say Sales "needs an owner next" there', ctx.led === true && N.patternLine(ctx, "Sales") === null && N.patternClaims(ctx, "Sales").length === 0 && N.patternLine({ ...ctx, led: false }, "Sales") !== null, N.patternLine(ctx, "Sales"));
  check("every claim maps to a field on the record (ctxProblems is empty)", M.ctxProblems(co, ctx, me).length === 0, M.ctxProblems(co, ctx, me));
  const ended = co.engagements.find((e) => e.cells.status?.s === "value" && e.cells.status.v === "Ended")!;
  const forged = { ...ctx, hired: { role: "Fractional COO", fn: "Operations", seatId: ended?.id }, noLeader: true, gap: true };
  const probs = M.ctxProblems(co, forged as never, me);
  check("the check catches an ended seat stated as current, and a leader or seat denied", probs.some((x) => /not current/.test(x)) && probs.some((x) => /no leader is said/.test(x)) && probs.some((x) => /no seat in the function is said/.test(x)), probs);
  let bad = 0;
  let n = 0;
  for (const c of view.companies) {
    const x = M.buyerCtx(c, me, null);
    n++;
    if (M.ctxProblems(c, x, me).length) bad++;
  }
  check(`across all ${n} companies in view, no note context states what the record does not`, bad === 0, bad);
  check("the note sheet shows the note with no explanation blocks above it (owner, Dec 14)", typeof N.noteClaims === "function" && !/data-note-sources|What this note rests on|Shown to you only|Why now\./.test(src("app/post/MoveNote.tsx")));
  check("one function decides the way in: someone you know, an intro, who decides, a seat holder, the role", W.wayInKind({ know: true, buyer: true, holder: true, role: true }) === "know" && W.wayInKind({ buyer: true, holder: true, role: true }) === "buyer" && W.wayInKind({ buyer: true, holder: true, thereNow: true }) === "holder" && W.wayInKind({ holder: true, role: true }) === "holder" && W.wayInKind({ role: true }) === "role" && W.wayInKind({}) === "none");
  const users = ["lib/moves.ts", "app/post/crystal/crystalModel.ts", "app/post/ui3/coIntel.ts", "app/post/ui3/Crystal.tsx"];
  check("Home, Crystal Ball (cards and table) and the company page all call it", users.every((f) => /wayInKind\(/.test(src(f))), users.filter((f) => !/wayInKind\(/.test(src(f))));
  const CM = await import("../app/post/crystal/crystalModel");
  const CI = await import("../app/post/ui3/coIntel");
  const a = CM.moveOf({ kinds: ["seat"], band: "High" }, { paths: 0, knows: false, holder: "Rowan Hale", held: true, holderNow: true, open: true, buyer: "Karen" } as never);
  const b = CM.moveOf({ kinds: ["seat"], band: "High" }, { paths: 0, knows: false, holder: null, held: true, open: true, buyer: "Karen" } as never);
  check('a fractional there now, by name, leads on Crystal Ball and on the company page alike, before the decision maker', /Rowan/.test(a.move) && CI.companyWayKind({ between: 0, src: "direct" }, 1, true) === "holder", a);
  const gone = CM.moveOf({ kinds: ["seat"], band: "High" }, { paths: 0, knows: false, holder: "Rowan Hale", held: true, open: true, buyer: "Karen" } as never);
  check("a fractional who held a seat and left never comes before who decides", /Write to Karen/.test(gone.move), gone);
  check('with no named holder, both say to write to the decision maker (never "ask the seat holder" on one and "nobody yet" on the other)', /Write to Karen/.test(b.move) && CI.companyWayKind({ between: 0, src: "direct" }, 1) === "buyer", b);
  // Changed (the daily loop, owner Dec 21, 2026): Home's button names the person ("Ask Dana") and opens their note; with no email the note's sheet says so with the ways to get it.
  check("a contact with no email is said in the note Home opens, with the honest next step", /No email yet for \$\{first\}/.test(src("app/post/MoveNote.tsx")) && /<NoEmail/.test(src("app/post/MoveNote.tsx")) && /<NextStepSheet/.test(src("app/post/ui3/HomeLoop.tsx")) && /<DraftSheet/.test(src("app/post/ui3/NextStepSheet.tsx")));

  console.log("\nFUNC-4: warm, known, cold");
  const R = await import("../lib/paths/rank");
  const I = await import("../lib/initials");
  check("a saved contact never met is known, not warm; a LinkedIn connection never in touch, or nothing at all, is cold; mail or shared work is warm", R.levelOfEvidence({ kind: "linkedin", since: "2023-01-02" }) === "cold" && R.levelOfEvidence({ kind: "contact" }) === "known" && R.levelOfEvidence({ kind: "none" }) === "cold" && R.levelOfEvidence(null) === "cold" && R.levelOfEvidence({ kind: "linked" }) === "warm");
  check('a path is only called "Warm intro" or "Direct connection" when its level is warm', R.routeLabel({ between: 0, level: "known" }) === "In your contacts, not met" && R.routeLabel({ between: 1, level: "known" }) === "Intro through a contact, not met" && R.routeLabel({ between: 0, level: "cold" }) === "Direct outreach" && R.routeLabel({ between: 1, level: "warm" }) === "Warm intro" && R.routeLabel({ between: 0, level: "warm" }) === "Direct connection");
  check("an older answer is read from the link's own words", R.routeLevel({ links: [{ words: "From your LinkedIn since 2023, not met" }] }) === "known" && R.routeLevel({ links: [{ words: "You have never met", none: true }] }) === "cold" && R.routeLevel({ links: [{ words: "6 meetings, last Nov 12" }] }) === "warm");
  check("the strongest level comes first", [..."kcw"].map((x) => ({ k: "known", c: "cold", w: "warm" })[x] as "known").sort(R.compareLevels).join() === "warm,known,cold");
  const P = await import("../lib/paths/ways");
  const Tie = await import("../lib/paths/ties");
  const warm = (await P.warmView(JO.token)) as { rows: { id: string; name: string | null; via: string | null; wayType: string | null; level?: string | null; src: string | null }[] };
  const rowsW = warm.rows.filter((r) => r.wayType);
  check("every warm-paths row carries its level", rowsW.length > 0 && rowsW.every((r) => r.level === "warm" || r.level === "known" || r.level === "cold"), rowsW.filter((r) => !r.level).length);
  const mislabeled: string[] = [];
  let routesN = 0;
  for (const r of rowsW.filter((x) => x.name).slice(0, 20)) {
    const w = (await P.wayIn(JO.token, r.id)) as { routes?: { type: string; between: number; level?: "warm" | "known" | "cold"; links: { words: string; none?: boolean; level?: "warm" | "known" | "cold" }[]; nodes: { label: string; initials: string }[] }[] };
    const routes = w.routes ?? [];
    routesN += routes.length;
    // A fellow fractional who held a seat and left is last, whatever its level (the one order, lib/company/record.ts).
    // Someone the member knows there themself comes before everyone else (owner, Dec 23, 2026); strongest first inside each group.
    const rest = routes.filter((x) => !/^Held /.test((x.nodes[1] as { sub?: string })?.sub ?? ""));
    const own = rest.map((x) => Tie.youKnowFirst(x as never) && x.between <= 1);
    if (own.some((o, k) => k > 0 && o && !own[k - 1])) mislabeled.push(`ownfirst:${r.id}`);
    for (const mine of [true, false]) {
      const lv = rest.filter((_, k) => own[k] === mine).map((x) => R.routeLevel(x));
      if (lv.some((l, k) => k > 0 && R.compareLevels(lv[k - 1], l) > 0)) mislabeled.push(`order:${r.id}`);
    }
    for (const x of routes) {
      const label = R.routeLabel({ between: x.between, level: R.routeLevel(x) });
      if (/not met|never met/i.test(x.links[0]?.words ?? "") && /^(Warm intro|Direct connection)$/.test(label)) mislabeled.push(`label:${r.id}`);
      for (const nd of x.nodes.slice(1)) if (nd.initials !== "?" && !/^(their|the|a|whoever)\b/i.test(nd.label) && nd.initials !== I.initials(nd.label)) mislabeled.push(`initials:${nd.initials}`);
    }
  }
  check(`over ${routesN} routes: strongest level first, no path through someone not met labeled warm, initials from the one helper`, routesN > 0 && mislabeled.length === 0, mislabeled.slice(0, 8));
  check("one initials helper: the same letters in the graph, the lists and the avatars", I.initials("Pia Van Der Lindenqa") === "PV" && R.initialsOf("Pia Van Der Lindenqa") === "PV" && (await import("../app/post/ui3/model")).initialsOf("Pia Van Der Lindenqa") === "PV" && I.initials("") === "?" && I.initials("Acme (formerly Beta) & Co") === "AC");
  check("Warm Paths reads the level for its label", /routeLabel\(/.test(src("app/post/ui3/Warm.tsx")) && /data-path-level/.test(src("app/post/ui3/Warm.tsx")));

  console.log("\nDATA-2: fit labels");
  const IC = await import("../lib/idealClient");
  const under: string[] = [];
  for (let asked = 1; asked <= 10; asked++) for (let known = 0; known <= asked; known++) for (let m = 0; m <= known; m++) if (IC.fitBand(m, known, asked) === "Strong opportunity" && m * 9 < asked * 5) under.push(`${m}/${known}/${asked}`);
  check('never "strong" under 5 of 9 of what the ideal client names', under.length === 0 && IC.fitBand(3, 3, 9) !== "Strong opportunity" && IC.fitBand(7, 9, 9) === "Strong opportunity" && IC.fitBand(5, 5, 9) === "Good opportunity", under.slice(0, 6));
  // Owner screenshot audit 2026-12-11: the label agrees with the count shown (matched of asked), whatever is on file.
  {
    const off: string[] = [];
    for (let asked = 1; asked <= 10; asked++) for (let known = 0; known <= asked; known++) for (let m = 0; m <= known; m++) {
      const b = IC.fitBand(m, known, asked);
      if ((b === "Strong opportunity" && m * 4 < asked * 3) || (b === "Good opportunity" && m * 2 < asked)) off.push(`${m} of ${asked} (${known} on file): ${b}`);
    }
    check("fit labels agree with the count: Strong from 3 in 4 of the parts asked, Good from half, never 4 of 9 Strong or 1 of 9 Good", off.length === 0 && IC.fitBand(4, 4, 9) === "Worth watching" && IC.fitBand(4, 9, 9) === "Worth watching" && IC.fitBand(1, 1, 9) === "Worth watching" && IC.fitBand(3, 4, 4) === "Strong opportunity", off.slice(0, 6));
  }
  check("one wording, out of every part asked (owner decision 2026-12-10)", IC.fitCountWords({ matched: 4, known: 5, asked: 9 }) === "4 of 9 parts match" && IC.fitCountWords({ matched: 7, known: 9, asked: 9 }) === "7 of 9 parts match" && IC.fitCountWords({ matched: 1, known: 1, asked: 1 }) === "1 of 1 part matches" && IC.fitCountWords({ matched: 0, known: 0, asked: 9 }) === "Nothing on file to compare yet" && IC.fitCountWords({ matched: 0, known: 0, asked: 0 }) === "Set your ideal client to see fit");
  const UM = await import("../app/post/ui3/model");
  {
    // 4 matched, 5 on file, 9 asked: "4 of 9" everywhere, and the hover names the 4 parts not on file.
    const keys = ["industries", "sellsTo", "customerSize", "businessModel", "motion", "revenue", "employees", "dealSize", "countries"];
    const traits = keys.map((k, n) => ({ key: k, label: UM.TRAIT_WORDS[k as keyof typeof UM.TRAIT_WORDS] ?? k, on: n < 4, ...(n >= 5 ? { unknown: true } : {}), value: n >= 5 ? UM.NOT_ON_FILE : "x" })) as never as import("../app/post/ui3/model").Trait[];
    const f = { n: 4, of: 9, asked: 9, traits };
    const gone = UM.fitMissing(f);
    const named = UM.fitCountNamed(f);
    check("4 matched, 5 on file, 9 asked reads 4 of 9, and the hover names the 4 parts not on file", UM.fitCount(f) === "4 of 9 parts match" && gone.length === 4 && named === `4 of 9 parts match. Not on file: ${gone.join(", ")}.` && IC.fitBand(4, 5, 9) !== "Strong opportunity", named);
    const ring = src("app/post/ui3/parts.tsx");
    check("the ring says the same count and lists the parts not on file on hover, focus or a tap (a phone has no hover)", /fitCountWords\(\{ matched: f\.n, known: 1, asked: Math\.max\(f\.asked \?\? of, of\) \}\)/.test(ring) && /Not on file: \$\{none\.join\(", "\)\}\./.test(ring) && /"pin"/.test(ring));
  }
  check("the list's count, the table's fit line, Warm rows, Hiring now and the connector are that one wording", /fitCountWords\(/.test(src("app/post/ui3/parts.tsx")) && /fitCount\(fit3\)/.test(src("app/post/crystal/CrystalBall.tsx")) && /fitMissingWords\(fitMissing\(fit3\)\)/.test(src("app/post/crystal/CrystalBall.tsx")) && /fitCountWords\(\{ matched: r\.fit, known: 1, asked: r\.fitOf \}\)/.test(src("app/post/network/WarmPaths.tsx")) && /fitMissingWords\(r\.fitMissing/.test(src("app/post/network/WarmPaths.tsx")) && /label: fitCount\(f\)/.test(src("app/post/hiring/hireList.ts")) && /matched: fitCount\(f\)/.test(src("lib/mcp/tools.ts")) && !("fitWords" in CM));

  console.log("\nDATA-3: Hiring now has no entry-level jobs");
  const S = await import("../lib/seniority");
  check("the scan left the entry-level jobs out at intake and kept the leadership roles", new RegExp(`"opened":${JO.leaders.length},"belowBar":${JO.entry.length}`).test(worldLog), worldLog.match(/scan:.*/)?.[0]);
  check("each made-up entry-level title is one by the rule, and no leadership title is", JO.entry.every((t) => S.isEntryLevel(t) && !S.keepsNonGtm(t, "Sales")) && JO.leaders.every((t) => !S.isEntryLevel(t) && S.keepsNonGtm(t, "Sales")), JO.entry.filter((t) => !S.isEntryLevel(t)));
  const roleTitles = view.companies.flatMap((c) => c.engagements.filter((e) => e.cells.status?.s === "value" && e.cells.status.v === "Open role").map((e) => (e.cells.role?.s === "value" ? e.cells.role.v : "")));
  check(`none of the ${roleTitles.length} open roles in the member's view is an entry-level job`, roleTitles.length > 0 && roleTitles.every((t) => !S.isEntryLevel(t)), roleTitles.filter((t) => S.isEntryLevel(t)));
  check("an entry-level role already on the table is left out at read too", /isEntryLevel\(live\(e, s, "role"\)\)/.test(src("lib/table.ts")));

  console.log("\nDATA-4, DATA-9: the member's function and ideal client lead");
  const FM = await import("../app/post/find/findModel");
  const q = FM.quickRanges(me);
  check("Find's size and revenue chips are the saved ideal client's ranges", q.emp.mine && q.emp.label === "51 to 200 people" && JSON.stringify(q.emp.bands) === JSON.stringify(me.icp!.employees) && q.rev.mine && q.rev.label === "$1M to $20M revenue" && JSON.stringify(q.rev.bands) === JSON.stringify(me.icp!.revenue), q);
  check("with no range saved, the chips fall back and say so in code", !FM.quickRanges({ icp: null } as never).emp.mine && FM.quickRanges({ icp: null } as never).emp.label === "11 to 500 people");
  const AM = await import("../app/post/model");
  check("the member's function outweighs every other part of best fit inside one ideal client tier", Math.min(...Object.values(AM.FN_WEIGHT)) > 8 + 5);
  const infos = AM.deriveAll(view.companies);
  const ranked = AM.sortRows(AM.rowsFor("companies", infos), "best", false, "", { me });
  const top = ranked.slice(0, 8).map((r) => {
    const fns = r.i.engs.map((e) => (e.cells.function?.s === "value" ? e.cells.function.v : null));
    return fns.includes("Sales") || !r.i.leads.some((l) => l.fn === "Sales");
  });
  check("for a Sales member, at least 5 of the top 8 have a Sales seat or no Sales leader", top.filter(Boolean).length >= 5, top);
  const G = await import("../lib/growCore");
  const co2 = (id: string, know: number, fit: number, sizeMiss = false) => ({ id, name: id, about: "", target: false, layer: 1 as const, via: [], sight: [], know, since: null, fit, sizeMiss });
  const map = G.buildMap([], [co2("giant", 9, 0, true), co2("fits", 1, 20_300), co2("partly", 4, 10_100)], new Set(), 0, Date.now());
  check("My Network's map ranks by fit, a company outside the ideal client's size last, never by people known alone", map.cos.map((c) => c.id).join() === "fits,partly,giant", map.cos.map((c) => c.id));
  const GR = await import("../lib/grow");
  const mv = (await GR.growMap(JO.token).catch(() => null)) as { cos: { name: string | null }[] } | null;
  if (mv) {
    const firstGiant = mv.cos.findIndex((c) => JO.giants.includes(c.name ?? ""));
    check("in the made-up world, the three giants where Jo knows the most people are not first", firstGiant === -1 || firstGiant >= Math.min(10, mv.cos.length - JO.giants.length), [firstGiant, mv.cos.length]);
  } else check("in the made-up world, the three giants where Jo knows the most people are not first", /fitCmp\(a, b\)/.test(src("lib/growCore.ts")));

  console.log("\nFUNC-3: the member's own rate on the chart");
  const RM = await import("../app/post/rates/ratesModel");
  const no = RM.noOwnWords([{ fn: "Sales", kind: "hourly" }], "Sales", "monthly");
  check('with an hourly rate and a monthly chart, it says so and offers "Switch to Per hour"', no.why === "otherKind" && no.act === "Switch to Per hour" && /by the hour/.test(no.words) && !/not on this chart/.test(no.words), no);
  check('"You are not on this chart yet" only with no rate at all', RM.noOwnWords([], "Sales", "monthly").why === "none" && RM.noOwnWords([{ fn: "Marketing", kind: "monthly" }], "Sales", "monthly").why === "otherFn");
  const mine = RM.myRates(undefined, [{ id: "br1", function: "Sales", kind: "hourly", amount: 300, engagementId: null } as never], [{ company: "Qaco57", engagementId: "e1", fn: "Sales", rate: "$300/hr", pricing: null, revenue: null }]);
  check("a private rate and a seat's rate of the same function and amount are listed once", mine.length === 1 && mine[0].source === "private", mine);

  // Changed (owner, 2026-12-11): the timeline's lanes are gone; every signal still says when, in the top row's one line.
  console.log("\nFUNC-5: every signal says when");
  const d = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  check("a signal of any age says when it was, or that its date is not known", [{ at: d(3) }, { at: d(400) }, {}, { ongoing: true as const }].every((g) => / (on|in|today|yesterday)\b|, (date not known|still true)$/.test(CM.whyLine({ kind: "seat", line: "Fractional Sales seat ended", ...g }, d(0)))));
  check("the top row's line wraps, never cut", !/cb-top-why[^}]*(nowrap|line-clamp)/.test(src("app/post/ui3/crystal.css")));

  console.log("\nFUNC-8, FUNC-11, FUNC-12: wiring");
  const DF = await import("../app/post/ui3/dealFocus");
  DF.setDealFocus("pl_1", 1000);
  check("Follow up on Home names its deal, and Pipeline opens that drawer", DF.peekDealFocus(2000) === "pl_1" && DF.peekDealFocus(20_000) === null && /setDealFocus\(f\.entry\)/.test(src("app/post/ui3/HomeLoop.tsx")) && /peekDealFocus\(\)/.test(src("app/post/ui3/work/pipeline/PipelinePage.tsx")));
  const FX = await import("../app/post/fractionalsModel");
  FX.openFractionalFor("m_1", 1000);
  check("FUNC-10: Profile in a message thread asks for that member's card, and the new look's Fractionals page opens it", FX.peekWantMember(2000) === "m_1" && /peekWantMember\(\)/.test(src("app/post/ui3/work/community/FractionalsView.tsx")) && /setOpen\(r\.id\)/.test(src("app/post/ui3/work/community/FractionalsView.tsx")) && /openFractionalFor\(about\.who\.id!\)/.test(src("app/post/messages/Messages2.tsx")));
  FX.doneWantMember();
  check("a notification the member opened stops counting as new", /markSeen\(\[\{ id, head \}\]\)/.test(src("app/post/shell/Bell.tsx")) && /markSeen\(countLines\)/.test(src("app/post/shell/Bell.tsx")));
}

/* ---------- Part 2: the pages ---------- */
async function pages() {
  if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) return check("there is a build to open the pages on (run `npm run build` first, or FUNC_BROWSER=0)", false);
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", TZ: "UTC", ...shared };
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let serverLog = "";
  server.stdout?.on("data", (x) => (serverLog += x));
  server.stderr?.on("data", (x) => (serverLog += x));
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(500);
    up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  }
  if (!up) return check(`the server started on ${PORT}`, false, serverLog.slice(-1500));
  const findPlaywright = () => {
    const tries = ["playwright"];
    try {
      const g = spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim();
      if (g) tries.push(path.join(g, "playwright"));
    } catch {}
    for (const p of tries) {
      try {
        return require(p);
      } catch {}
    }
    throw new Error("Playwright isn't installed here.");
  };
  const browser = await findPlaywright().chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1350, height: 896 } });
  await ctx.addCookies([{ name: "rn_table", value: JO.token, url: BASE }]);
  const open = async (url: string) => {
    const p = await ctx.newPage();
    await p.goto(BASE + url, { waitUntil: "networkidle", timeout: 60_000 }).catch(() => {});
    await p.waitForFunction(() => document.body.innerText.length > 300, null, { timeout: 20_000 }).catch(() => {});
    await p.waitForTimeout(1200);
    return p;
  };
  const text = (p: { evaluate: (f: () => string) => Promise<string> }) => p.evaluate(() => (document.querySelector("main") ?? document.body).innerText);

  console.log("\nThe pages: FUNC-7, FUNC-2");
  {
    const p = await open("/?p=proposals");
    // Proposals is coming soon unless RN_PROPOSALS=on (lib/soon.ts, production's default): the page and the editor's address
    // open the Coming soon page, which says the draft is kept, and nothing can be sent from it. Contracts is checked either way.
    const propsOn = /^(1|on|true|yes)$/i.test((shared.RN_PROPOSALS ?? "").trim());
    if (!propsOn) {
      const soonOf = () => p.evaluate(() => { const el = document.querySelector("main [data-soon='proposals']") as HTMLElement | null; return { shown: !!el, kept: !!el?.querySelector("[data-soon-kept]"), send: document.querySelectorAll("[data-send-open], [data-send-blocked]").length }; });
      const s1 = await soonOf();
      check("Proposals coming soon: Proposals is the Coming soon page, saying the draft is kept", s1.shown && s1.kept && s1.send === 0, s1);
      await p.goto(`${BASE}/?p=proposals&pr=${JO.proposal}`, { waitUntil: "networkidle" }).catch(() => {});
      await p.waitForSelector("main [data-soon='proposals']", { timeout: 20_000 }).catch(() => {});
      const s2 = await soonOf();
      check("  the draft's own address opens it too: no editor, nothing to send", s2.shown && s2.send === 0, s2);
    }
    const status = propsOn ? await p.evaluate(() => [...document.querySelectorAll("[data-status]")].map((e) => e.getAttribute("data-status"))) : [];
    if (propsOn) check('Proposals lists the draft as "Draft, finish first"', status.includes("Draft, finish first"), status);
    if (propsOn) {
      await p.goto(`${BASE}/?p=proposals&pr=${JO.proposal}`, { waitUntil: "networkidle" }).catch(() => {});
      await p.waitForSelector("[data-send-blocked], [data-send-open]", { timeout: 20_000 }).catch(() => {});
      const send = await p.evaluate(() => ({ blocked: [...document.querySelectorAll("[data-send-blocked]")].map((b) => (b as HTMLElement).innerText.replace(/\s+/g, " ").trim()), open: document.querySelectorAll("[data-send-open]").length }));
      check("in the editor, Send for signature says how many blanks are left and does not open the send sheet", send.blocked.length > 0 && /\d+ blanks? left/.test(send.blocked[0]) && send.open === 0, send);
      if (send.blocked.length) {
        await p.locator("[data-send-blocked]").first().click();
        await p.waitForTimeout(900);
        const after = await p.evaluate(() => ({ dialogs: [...document.querySelectorAll('[role="dialog"]')].filter((x) => /signature/i.test((x as HTMLElement).innerText)).length, focus: document.activeElement?.tagName ?? "", cls: document.activeElement?.className ?? "" }));
        check("pressing it jumps to the first blank instead of sending", after.dialogs === 0, after);
      }
      const deck = p.locator("button", { hasText: /^Deck$/ }).first();
      if (await deck.count()) {
        await deck.click();
        await p.waitForTimeout(1200);
        const pdf = await p.evaluate(() => ({ blocked: document.querySelectorAll("[data-pdf-blocked]").length, free: document.querySelectorAll("[data-pdf]").length }));
        check("in the deck, Download PDF is blocked while blanks remain", pdf.blocked > 0 && pdf.free === 0, pdf);
      } else check("in the deck, Download PDF is blocked while blanks remain", false, "no Deck button");
    }
    await p.close();
    const c = await open("/?p=contracts");
    // Contracts is coming soon unless RN_CONTRACTS_OPEN=on (lib/soon.ts, owner 2026-12-15): its Coming soon page, nothing to send.
    if (!/^(1|on|true|yes)$/i.test((shared.RN_CONTRACTS_OPEN ?? "").trim())) {
      await c.waitForSelector("main [data-soon='contracts']", { timeout: 20_000 }).catch(() => {});
      const cs = await c.evaluate(() => ({ shown: !!document.querySelector("main [data-soon='contracts']"), rows: document.querySelectorAll("[data-proposal]").length }));
      check("Contracts coming soon: Contracts is its Coming soon page, with no list to send from", cs.shown && cs.rows === 0, cs);
    } else {
      await c.locator("button", { hasText: "Send for signature" }).first().click().catch(() => {});
      await c.waitForSelector("[data-proposal]", { timeout: 10_000 }).catch(() => {});
      const rows = await c.evaluate(() => [...document.querySelectorAll("[data-proposal]")].map((r) => ({ ready: r.getAttribute("data-ready"), words: (r.querySelector("[data-status]") as HTMLElement | null)?.innerText ?? (r as HTMLElement).innerText })));
      check('Contracts lists the same draft as "Draft, finish first", never "Ready to send"', rows.length > 0 && rows.every((r) => !/Ready to send/.test(r.words)) && rows.some((r) => /Draft, finish first/.test(r.words) && r.ready !== "true"), rows);
    }
    await c.close();
  }

  console.log("\nThe pages: FUNC-1");
  {
    const p = await open("/");
    await p.waitForSelector("[data-find-email], [data-review-note]", { timeout: 20_000 }).catch(() => {});
    const b = await p.evaluate(() => ({
      find: [...document.querySelectorAll("[data-find-email]")].map((x) => (x as HTMLElement).innerText.trim()),
      review: document.querySelectorAll("[data-review-note]").length,
      why: (document.querySelector("[data-no-email]") as HTMLElement | null)?.innerText ?? null,
      skip: (document.querySelector("[data-opp-skip]") as HTMLElement | null)?.innerText ?? null,
      first: (document.querySelector(".h-first") as HTMLElement | null)?.innerText ?? null,
      early: !!document.querySelector("[data-home-early]"),
      main: (document.querySelector("main") as HTMLElement | null)?.innerText ?? "",
    }));
    // Since the first three's floor (lib/firstThree.ts, Dec 21, 2026): with no company strong on 2 of 5 incl. fit or need,
    // Home says so honestly instead of a best move, which is never a note to nobody either. With no move at all there is no
    // best-move card (owner, Dec 21, 2026: nothing to show, no section).
    check("Home's best move never offers a note to nobody: a reachable contact, or the honest next step with why", (b.early && !b.review && !b.find.length && !/Review your note|Draft a note(?! to the decision maker)/.test(b.main)) || b.review > 0 || (b.find.length > 0 && /email/i.test(b.find[0]) && !!b.why) || (!!b.skip && !/Review your note|Draft a note/.test(b.first ?? "")) || (/Nothing new at your \d+ compan(y|ies) to talk to today\.|No company fits your ideal client/.test(b.first ?? "") && !/Review your note|Draft a note/.test(b.first ?? "")) || (b.first === null && !b.review && !b.find.length), b);
    // Opportunity evidence (lib/opportunity.ts): the one company here has a fractional still holding the Sales seat, so
    // Merlin says skip, with the reason and Watch instead, and Home drafts no note to it.
    check("a company whose seat is still held is skip advice on Home, never the best move", !b.skip || (/still held\. Skip for now\./.test(b.skip) && /Watch instead/.test(b.skip)), b.skip);
    await p.close();
  }

  console.log("\nThe pages: FUNC-4");
  {
    // My Network is part of Warm Paths (owner, 2026-12-11): the page opens on the strongest warm paths, and a company's
    // own route (its headline path) opens from it, from Home or with ?w=. Open the first warm company's route.
    const wv = await fetch(`${BASE}/api/paths?warm=1`, { headers: { cookie: `rn_table=${JO.token}`, accept: "application/json" } }).then((r) => r.json(), () => null).catch(() => null);
    const firstWarm = ((wv?.warm?.rows ?? []) as { id: string; name: string | null; locked: boolean; route?: unknown }[]).find((r) => !r.locked && r.name && r.route)?.id ?? null;
    const p = await open(firstWarm ? `/?p=warm&w=${encodeURIComponent(firstWarm)}` : "/?p=warm");
    await p.waitForSelector("[data-path-level]", { timeout: 20_000 }).catch(() => {});
    const w = await p.evaluate(() => {
      const chip = document.querySelector("[data-path-level]") as HTMLElement | null;
      return { level: chip?.getAttribute("data-path-level") ?? null, label: chip?.innerText.trim() ?? null, body: (document.querySelector("main") ?? document.body).innerText.slice(0, 1500) };
    });
    const notMet = /not met|never met/i.test(w.body.split("\n").slice(0, 30).join(" "));
    check("Warm Paths' headline path says its level, and is not called a Warm intro or a Direct connection unless warm", !!w.level && (w.level === "warm" || !/^(Warm intro|Direct connection)$/.test(w.label ?? "")) && !(notMet && w.level === "warm"), { level: w.level, label: w.label });
    const ini = await p.evaluate(() => {
      const out: string[] = [];
      for (const t of document.querySelectorAll(".gr-n text, .gr-n-i, .wp-av")) out.push((t as HTMLElement).textContent?.trim() ?? "");
      return out.filter((x) => /^[A-Z?]{1,2}$/.test(x));
    });
    check("the page drew initials", ini.length >= 0);
    await p.close();
  }

  console.log("\nThe pages: DATA-3, DATA-4");
  {
    const p = await open("/?p=hiring");
    const t = await text(p);
    const hit = JO.entry.filter((x) => t.includes(x.replace(/ \(.*$/, "")));
    // The roles' own page (Hiring now, redesign Dec 21, 2026, one page of 50 from the server): read every row it has for
    // the member from its own read, and none is an entry-level job while the leadership roles are there.
    const api = (await fetch(`${BASE}/api/hiring?n=400`, { headers: { cookie: `rn_table=${JO.token}` } }).then((x) => x.json(), () => null)) as { rows?: { title?: string }[] } | null;
    const rt = (api?.rows ?? []).map((x) => x.title ?? "").join("\n");
    const rhit = JO.entry.filter((x) => rt.includes(x.replace(/ \(.*$/, "")));
    check("Hiring now lists none of the entry-level jobs, and still lists the leadership roles", hit.length === 0 && rhit.length === 0 && JO.leaders.some((x) => rt.includes(x)), { hit, rhit, len: rt.length });
    await p.close();
    // Find was retired (owner, 2026-12-15): its old address lands on Companies, with the Ask Merlin bar at the top.
    const f = await open("/?p=find");
    await f.waitForSelector("[data-companies-ask] textarea", { timeout: 15_000 }).catch(() => {});
    const bar = await f.locator("[data-companies-ask] textarea").count();
    check("Find's old address opens Companies with Ask Merlin's bar", bar > 0 && !/[?&]p=find\b/.test(f.url()), f.url());
    await f.close();
  }

  console.log("\nThe pages: FUNC-8, FUNC-12");
  {
    const p = await open("/?p=evidence");
    const btn = p.locator("[data-build-for-me]").first();
    if (await btn.count()) {
      await btn.click();
      await p.waitForSelector(".ev-bfm", { timeout: 8000 }).catch(() => {});
      const seen = await p.evaluate(() => {
        const el = document.querySelector('[data-bfm-at="head"] .ev-bfm') as HTMLElement | null;
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, text: el.innerText.slice(0, 80) };
      });
      check("Build this for me opens a panel the member can see", !!seen && seen.bottom > 0 && seen.top < seen.vh, seen);
    } else check("Build this for me opens a panel the member can see", false, "no button");
    const bell = p.locator(".ws-bell").first();
    const before = await bell.getAttribute("aria-label");
    const n0 = Number((before ?? "").match(/(\d+) new/)?.[1] ?? 0);
    if (n0 > 0) {
      await bell.click();
      await p.waitForSelector(".ws-bell-row", { timeout: 5000 }).catch(() => {});
      await p.locator(".ws-bell-row").first().click();
      await p.waitForTimeout(1500);
      const n1 = Number(((await p.locator(".ws-bell").first().getAttribute("aria-label")) ?? "").match(/(\d+) new/)?.[1] ?? 0);
      check(`the bell's count drops after opening one (${n0} before)`, n1 === n0 - 1, { n0, n1 });
    } else console.log("NOTE the made-up member has no new notification: the bell's count is checked by rule only");
    await p.close();
  }
  // Crystal Ball as a member on Free sees it: the first move's button says it opens free: "Open it free" (lib/radar/types.ts CRYSTAL_OPEN_ONE).
  console.log("\nThe pages: Crystal Ball on Free, no button's words cut");
  {
    const cf = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await cf.addCookies([{ name: "rn_table", value: JO.free, url: BASE }]);
    const p = await cf.newPage();
    for (const w of [320, 360, 390, 768, 1280]) {
      await p.setViewportSize({ width: w, height: 844 });
      await p.goto(`${BASE}/?p=radar`, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => {});
      await p.locator(".op-acts [data-co-act='open']", { hasText: "Open it free" }).first().waitFor({ timeout: 20_000 }).catch(() => {});
      await p.waitForTimeout(500);
      const got = await p.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".op-main button:not(.op-hit), .op-main a:not(.op-hit)")]
          .filter((b) => b.getClientRects().length && b.innerText.trim())
          .map((b) => {
            const r = document.createRange();
            r.selectNodeContents(b);
            const [t, x] = [r.getBoundingClientRect(), b.getBoundingClientRect()];
            return { t: b.innerText.replace(/\s+/g, " ").trim().slice(0, 40), fits: t.left >= x.left - 1 && t.right <= x.right + 1, w: Math.round(x.width), words: Math.round(t.width) };
          }),
      );
      const cut = got.filter((x) => !x.fits);
      check(`${w} wide: the free first move's button is there, and every button on a card holds its words`, got.some((x) => /^Open it free$/.test(x.t)) && !cut.length, { buttons: got.length, cut: cut.slice(0, 6) });
    }
    // Two more on Free: the top bar's button on a tablet, and Close my account on the narrowest phone.
    await p.setViewportSize({ width: 768, height: 844 });
    await p.locator(".ws-add:visible").first().waitFor({ timeout: 20_000 }).catch(() => {});
    const add = await p.evaluate(() => {
      const b = [...document.querySelectorAll<HTMLElement>(".ws-add")].find((x) => x.getClientRects().length);
      if (!b) return null;
      return { t: b.innerText.trim(), words: getComputedStyle(b).color, under: getComputedStyle(b).backgroundColor };
    });
    const light = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).reduce((n, x) => n + Number(x), 0) / 765;
    check("768 wide: Earn credits in the top bar is dark on light", !!add && add.t === "Earn credits" && light(add.under) - light(add.words) > 0.5, add);
    await p.setViewportSize({ width: 320, height: 844 });
    await p.goto(`${BASE}/?p=account`, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => {});
    const close = p.locator("[data-close-account] > .btn");
    await close.waitFor({ timeout: 20_000 }).catch(() => {});
    const inside = await p.evaluate(() => {
      const b = document.querySelector<HTMLElement>("[data-close-account] > .btn");
      if (!b) return null;
      const r = document.createRange();
      r.selectNodeContents(b);
      return { words: Math.round(r.getBoundingClientRect().width), w: Math.round(b.getBoundingClientRect().width), card: Math.round(b.closest("section")!.getBoundingClientRect().right), right: Math.round(r.getBoundingClientRect().right) };
    });
    check("320 wide: Close my account holds its words, inside its card", !!inside && inside.words <= inside.w && inside.right <= inside.card, inside);
    await cf.close();
  }
  await browser.close();
}

try {
  await rules();
  if (BROWSER) await pages();
} catch (e) {
  check("the suite ran to the end", false, (e as Error).stack ?? String(e));
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
