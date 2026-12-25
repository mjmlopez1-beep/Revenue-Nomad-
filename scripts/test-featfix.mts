/**
 * The features audit's fixes (2026-12-06):
 *
 *   npx tsx scripts/test-featfix.mts      exits 1 on any failure
 *
 *   5   a member's own past client is never their first move, and never "may be open again" on Crystal Ball
 *   6   set-up's company field finds companies already on file (a locked one described, never named) and an
 *       add by its id lands on that company, never a second copy
 *   7   set-up's seats earn only once confirmed (pending, nothing granted yet), and "You added N facts" counts
 *       only facts that earned
 *   10  one warm-path count: Home, the sidebar, Warm Paths and Your network read the same numbers
 *   one verb: "Add to pipeline" everywhere a company goes into the pipeline, with the next step offered
 *   22  the plan table lists only what ships, with one "Coming soon" line under it
 *   25  the greeting reads the member's own hour, never "Good evening" in the small hours
 *
 * No server and no network: lib/table.ts runs in process on a made-up seed in a temporary data folder,
 * removed at the end. Every person and company is made up.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};
const src = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

const HOUR = 3_600_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(NOW + ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-featfix-"));

const co = (id: string, name: string, site: string) => ({ id, fields: { name, website: site, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } });
const companies = [co("c_quill", "Quill Analytics", "quill.example"), co("c_cop", "Copperleaf Logistics", "copperleaf.example"), co("c_harb", "Harborline Pay", "harborline.example")];
const engagements = [{ id: "e_cop", companyId: "c_cop", verified: false, fields: { source: "Seat scan", role: "Fractional CFO", function: "Finance", type: "Fractional", start: "2025-01", status: "Active", end: "Ongoing" } }];
const members = [{ id: "mem_nia", name: "Nia Newton", email: "nia.newton@example.com", title: "", token: "tok-nia-ff" }];
const seed = { builtAt: iso(-60 * 24 * HOUR), members, companies, engagements, contacts: [] };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: {} }));

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_BILLING", "RN_DIGEST", "RN_GOOGLE"]) delete process.env[k];

/** Every .ts and .tsx file under a folder. */
const filesUnder = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = path.join(d, n);
    return statSync(p).isDirectory() ? filesUnder(p) : /\.tsx?$/.test(n) ? [p] : [];
  });

async function main() {
  const T = await import("../lib/table");
  const TOK = "tok-nia-ff";
  const act = (a: Record<string, unknown>) =>
    T.perform(TOK, a as never, "https://post.example.com").then(
      (r) => ({ ok: true as const, r }),
      (e) => ({ ok: false as const, e: String(e) }),
    );
  const seat = { status: "Ended", function: "Finance", operator: "Nia Newton", start: "2024-01", end: "2025-06" };
  const add = (company: string, extra: Record<string, unknown> = {}) => act({ type: "add", company, newEngagement: true, engagementFields: seat, operatorMemberId: "me", ...extra });

  /* ---------- 6: the company field finds what is on file ---------- */
  const m1 = await T.companyMatches(TOK, "quil");
  check("6. a few letters find a company on file", m1.length === 1 && typeof m1[0].id === "string" && m1[0].industry === "SaaS", m1);
  check("6. a locked company is described, never named (no name, no website)", m1[0]?.name === null && m1[0]?.website === null, m1);
  check("6. a word inside the name matches too", (await T.companyMatches(TOK, "logist")).length === 1);
  check("6. fewer than 3 letters ask for more and find nothing", (await T.companyMatches(TOK, "qu")).length === 0);
  check("6. nothing on file matches nothing", (await T.companyMatches(TOK, "zzzzz")).length === 0);

  const before = (await T.loadState()).companies?.length ?? 0;
  const r1 = await add("Quill Analytics", { companyId: m1[0].id });
  check("6. an add by its id lands on the company on file", r1.ok, r1);
  const after1 = (await T.loadState()).companies?.length ?? 0;
  check("6. ...and makes no second copy of it", after1 === before, { before, after1 });
  const r2 = await add("copperleaf.example");
  check("6. a website in any form lands on the company on file", r2.ok && ((await T.loadState()).companies?.length ?? 0) === before, r2);
  const r3 = await add("Madeup Fieldworks");
  check("6. a company not on file is still taken (never refuse a reasonable entry)", r3.ok, r3);
  const gone = await add("Quill Analytics", { companyId: "not-an-id" });
  check("6. an id that names nothing is refused in words, never a guess", !gone.ok && /couldn't find that company/.test(gone.e), gone);

  /* ---------- 7: set-up's seats wait to be confirmed ---------- */
  const s = await T.loadState();
  const mine = s.ledger.filter((l) => l.memberId === "mem_nia" && l.reason === "fill");
  check("7. set-up's seats are on the ledger as pending, never granted at once", mine.length > 0 && mine.every((l) => l.why === "pending"), mine.map((l) => [l.delta, l.why]));
  const view = await T.buildView(TOK);
  check("7. no credit is spent or granted yet: the starter balance stands", view!.me!.credits === 25, view!.me!.credits);
  check('7. "You added N facts" counts only facts that earned (0 while pending)', view!.me!.added === 0, view!.me!.added);
  // An action's answer carries the same count as the view. It counted pending facts too, so getting started read
  // "done" straight after an add and "not done" on the next download (audit 2026-12-09).
  const said = [r1, r2, r3].map((r) => (r.ok ? (r.r as { me?: { added?: number } }).me?.added : undefined));
  check("7. each add's answer gives the same count as the view (pending facts are not counted there either)", said.every((n) => n === 0) && said[2] === view!.me!.added, { said, view: view!.me!.added });
  check("7. the view and the answer read one rule (countsAsAdded), and it leaves a pending or undone fact out", (src("lib/table.ts").match(/if \(countsAsAdded\(l\)\) added\+\+;/g) ?? []).length === 2 && T.countsAsAdded({ reason: "fill" }) && !T.countsAsAdded({ reason: "fill", why: "pending" }) && !T.countsAsAdded({ reason: "fill", undone: true }) && !T.countsAsAdded({ reason: "unlock" }), null);
  check("7. the pending line says how a set-up seat earns", /SETUP_PENDING_WHY = "A seat from your set-up earns once another member confirms a fact on it, or an admin checks it\."/.test(src("lib/table.ts")));

  /* ---------- 5: the member's own clients ---------- */
  const seedL = await T.loadSeed();
  const clients = T.memberSeatCompanyIds(seedL, s, "mem_nia");
  check("5. the companies of the member's own seats are known as their clients", clients.has("c_quill") && clients.has("c_cop"), [...clients]);
  const M = await import("../lib/radar/match");
  const prof = M.profileOf(seedL, s, "mem_nia", "Finance");
  check("5. Crystal Ball's profile carries them", !!prof.clients?.has("c_cop"));
  const sig = (companyId: string) => ({ key: `end:${companyId}`, kind: "departure", at: iso(0), atMs: NOW, companyId, engagementId: null, fn: "Finance", title: null, hiredFns: ["Finance"], activeFns: [], co: companies[1] }) as never;
  const p = { ...prof, any: true, icp: { industries: [], employees: [], revenue: [], countries: [] } } as typeof prof;
  check('5. their own client\'s seat never reads "may need cover" to them', M.matchWhy(sig("c_cop"), p) === null);
  check("5. ...while the same seat elsewhere still does", M.matchWhy(sig("c_harb"), p) !== null, M.matchWhy(sig("c_harb"), p));
  const moves = src("lib/moves.ts");
  check("5. a company with a seat of theirs is never a first move", /\.filter\(\(x\) => !\(x\.rec\.engagements \?\? \[\]\)\.some\(\(e\) => e\.yours\)\)/.test(moves));

  /* ---------- 10: one warm-path count ---------- */
  const model = src("app/post/ui3/model.ts");
  check("10. one count for warm paths and one for people known, in the model", /export const warmTotal = /.test(model) && /export const knownCount = /.test(model));
  const home = src("app/post/ui3/Home.tsx");
  const shell = src("app/post/ui3/Shell.tsx");
  // Changed (the daily loop, owner Dec 21, 2026): people known are counted on My Network only.
  check("10. Home and My Network read them", /warmTotal\(warm\)/.test(home) && /knownCount\(k\.known\)/.test(src("app/post/ui3/Network.tsx")));
  // Changed (owner, 2026-12-11): My Network is part of Warm Paths, so the sidebar has no people count of its own; the people
  // count is on Warm Paths' strip (Network.tsx NetStrip, knownCount) and Home.
  check("10. the sidebar reads them (warm paths: the one layered number, rel21), and the people count is on Warm Paths' strip", /warmPathsTotal\(paths\.view\)/.test(shell) && !/network: \{ count:/.test(shell) && /people=\{peopleN\}/.test(src("app/post/ui3/Network.tsx")) && /const peopleN = knownCount\(k\.known\)/.test(src("app/post/ui3/Network.tsx")));
  const paths = src("lib/paths/index.ts");
  check("10. Your network's locked count is Warm Paths' own (foundFor lockedWays)", /const lockedN = hide \? \(yield\* foundSteps\(seed, s, m, nowMs, true\)\)\.lockedWays\.size : locked\.size;/.test(paths) && /locked: lockedN\b/.test(paths));

  /* ---------- one verb: Add to pipeline ---------- */
  const app = filesUnder(path.join(process.cwd(), "app")).filter((f) => !f.endsWith(path.join("post", "journey.ts")));
  const old = app.filter((f) => /["'`>]\s*Add to target list/.test(readFileSync(f, "utf8")));
  check('one verb: no button says "Add to target list"', old.length === 0, old.map((f) => path.relative(process.cwd(), f)));
  const saves = app.filter((f) => /aria-label="Save for later"|>\s*Save for later\s*</.test(readFileSync(f, "utf8")));
  check("one verb: no second Save beside Add to pipeline", saves.length === 0, saves.map((f) => path.relative(process.cwd(), f)));
  const data = src("app/post/ui3/data.ts");
  check("one verb: an add offers the next step (Write a note)", /export function pipeAddedToast/.test(data) && /Next: write to them\./.test(data) && /"Write a note"/.test(data));
  check("one verb: a company saved before shows in the pipeline tab (Saved folded in, nothing removed)", /r\.open \|\| \(r\.saved && !r\.own\)/.test(data + src("app/post/ui3/targetsModel.ts")));
  for (const f of ["Targets.tsx", "Lookalikes.tsx", "ActNow.tsx", "Company.tsx"]) {
    const p = path.join("app/post/ui3", f);
    let t = "";
    try {
      t = src(p);
    } catch {
      continue;
    }
    check(`one verb: ${f} offers the next step after an add`, f === "Company.tsx" ? /The card itself moves on to the next step/.test(src("app/post/ui3/company/Top.tsx")) : /pipeAddedToast\(/.test(t));
  }

  /* ---------- 22: the plan table lists what ships ---------- */
  const C = await import("../lib/billing/compare");
  const show = { closeHidden: true, soon: ["proposals", "evidence"] } as never;
  const shown = C.rowsShown(C.PLAN_ROWS, show);
  const live = C.rowsLive(shown);
  check("22. no Coming soon row in the plan table", shown.some((r) => r.slice(1).every((c) => c === "Coming soon")) && !live.some((r) => r.slice(1).every((c) => c === "Coming soon")));
  check('22. one line says what is coming, never Proposals held back: "Coming soon: Evidence Bank."', C.soonTableLine(show) === "Coming soon: Evidence Bank." && C.soonTableLine({ closeHidden: true, soon: ["proposals"] } as never) === null, C.soonTableLine(show));
  check("22. nothing coming, no line", C.soonTableLine({ closeHidden: true, soon: [] } as never) === null);

  /* ---------- 25: the greeting ---------- */
  const L = await import("../lib/localDay");
  check("25. the member's hour in their own zone", L.localHour(Date.parse("2026-12-06T03:30:00Z"), "America/Los_Angeles") === 19 && L.localHour(Date.parse("2026-12-06T03:30:00Z"), "UTC") === 3);
  check("25. never Good evening in the small hours", L.greetingAt(3) === "Hello" && L.greetingAt(9) === "Good morning" && L.greetingAt(14) === "Good afternoon" && L.greetingAt(20) === "Good evening");
  check("25. Home greets by it", /greetingAt\(localHour\(\)\)/.test(home));
}

main()
  .catch((e) => {
    failed++;
    console.log("FAIL threw:", e instanceof Error ? e.stack : e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
