/**
 * One number per label, on every surface (data audit 2026-12-12: onboarding said "0 companies hiring for Sales now" while
 * Home said "Ten"; the Crystal Ball badge counted month-old signals; Warm Paths' badge read 1 while the page said "No warm
 * paths yet"). On the made-up seed (scripts/make-test-seed.mjs) and the personas' starting state, for several functions
 * and ideal clients, the same account gets the same number for the same label on:
 *
 *   "fit and hiring a <function> leader now"  Home and Companies (lib/countRules.ts hiringOf), onboarding (setupModel
 *                                        idealCounts.roles.yours), the connector and emails (lib/counts.ts companiesHiring),
 *                                        Hiring now's companies (model.ts hireCounts with the ideal client on) and Target
 *                                        Companies' Hiring now tile rows (targetsModel baseRows .hire), in one wording
 *                                        (hiringLine), onboarding's preview line included (audit.ts previewLine).
 *   "fit your ideal client"              onboarding's match, Settings and Home (model.ts icpFitCount, fitsIcp).
 *   "Close to your ideal client"         Hiring now's second group: never counted in the first.
 *   Crystal Ball "new this week"         the nav badge, the trial card and the page's New this week tab (freshCount).
 *   Warm Paths                           the badge follows the page's own map read (growStore mapPaths).
 *
 * Every company, person and member is made up.   npx tsx scripts/test-fitnumbers.mts   exits 1 on any failure
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-fitn-"));
const seedFile = path.join(dir, "intel-seed.json");
execFileSync("node", [path.join(ROOT, "scripts/make-test-seed.mjs"), seedFile], { stdio: "ignore" });
execFileSync("node", [path.join(ROOT, "scripts/test-personas.mjs"), "--state", seedFile, path.join(dir, "intel.json")], { stdio: "ignore" });
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: seedFile,
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_ID_SECRET: "fitn-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RN_PATHS", "RN_EMAIL_API_URL", "RESEND_API_KEY"]) delete process.env[k];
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
// The personas' trial member (test-personas.mjs ROLES): the tester's plan, Free plus the 14-day Pro trial.
const TOK = seed.members[81].token as string;

async function main() {
  const t = await import("../lib/table");
  const M = await import("../app/post/model");
  const SM = await import("../app/onboard/setupModel");
  const A = await import("../app/onboard/audit");
  const CR = await import("../lib/countRules");
  const C = await import("../lib/counts");
  const TM = await import("../app/post/ui3/targetsModel");
  const RT = await import("../lib/radar/types");
  const TD = await import("../app/post/todayModel");

  const US = (ind: string[], emp: string[] = []) => ({ industries: ind, employees: emp, revenue: [], countries: ["United States"] });
  const cases: [string, ReturnType<typeof US> | null][] = [
    // The tester's own: Sales, SaaS, 51 to 200.
    ["Sales", US(["SaaS"], ["51–200"])],
    ["Marketing", US(["Cybersecurity", "E-Commerce", "Health Care"], ["11–50", "51–200", "201–500"])],
    ["Finance", US(["Fintech", "SaaS", "Health Care"])],
    ["RevOps", US(["SaaS", "IT Services"])],
    ["Marketing", US([])],
    ["Sales", null],
  ];
  let some = 0;
  console.log("\n1. Fit and hiring in your function now: one number, one wording, on every surface");
  for (const [fn, icp] of cases) {
    await t.perform(TOK, { type: "profile", function: fn, icp } as never, "https://post.example.com");
    const v = await t.buildView(TOK);
    const me = v.me!;
    const infos = M.deriveAll(v.companies);
    const label = `${fn}, ${icp ? icp.industries.join("/") || "any industry" : "no ideal client"}${icp?.employees.length ? ` ${icp.employees.join("/")}` : ""}`;
    const home = CR.hiringOf(infos, me);
    const onboard = SM.idealCounts(infos, me as never, { fn, icp: icp as never, before: [], suggested: [] });
    const member = t.memberByToken(await t.loadSeed(), TOK, await t.loadState())!;
    const conn = await C.companiesHiring(member);
    const base = TM.baseRows(infos, me);
    const tile = base.filter((r) => r.hire).length;
    const hc = M.hireCounts(M.rowsFor("engagements", infos), { ...M.EMPTY_FILTERS, icp: !M.icpEmpty(icp as never) }, me);
    const hnCos = new Set(hc.mine.filter((r) => !M.isFirm(r.i.c)).map((r) => r.i.c.id)).size;
    const nums = { home: home.companies, onboard: onboard.roles.yours, connector: conn.companies, targetsTile: tile, hiringNow: hnCos };
    check(`${label}: Home, onboarding, the connector, Companies and Hiring now say one number (${home.companies})`, new Set(Object.values(nums)).size === 1, nums);
    const words = CR.hiringLine(home);
    check(`${label}: one wording, naming the ideal client when there is one: "${words}"`, words === CR.hiringLine({ ...conn }) && (icp && !M.icpEmpty(icp as never) ? /fit your ideal client|fits your ideal client/.test(words) : !/ideal client/.test(words)) && words.includes(`hiring${CR.leaderWords(fn)} now`));
    const pv = A.previewLine({ match: onboard.match, hiring: onboard.roles.yours, view: null, fn, outside: onboard.roles.yoursOutside ?? 0 }, icp ? [icp.industries, icp.employees, icp.revenue, icp.countries].filter((x) => x.length).length : 0);
    if (home.companies > 0) check(`${label}: onboarding's preview says the same sentence`, pv.includes(CR.hiringLine({ companies: home.companies, fn, icp: !!icp && !M.icpEmpty(icp as never) }, (n) => n.toLocaleString("en-US"))) || pv.toLowerCase().includes(words.toLowerCase().replace(/^\S+ /, "")), { pv, words });
    const fit = M.icpFitCount(infos, icp as never);
    check(`${label}: "fit your ideal client" is one count (onboarding ${onboard.match}, Home and Settings ${fit ?? "all"})`, fit === null ? M.icpEmpty(icp as never) : onboard.match === fit, { match: onboard.match, fit });
    if (hc.icpOn) {
      const firstIds = new Set(hc.mine.map((r) => r.key));
      check(`${label}: Close to your ideal client is never counted in the first group`, hc.close.every((r) => !firstIds.has(r.key)) && hc.close.length >= 0);
      check(`${label}: nothing outside the ideal client is listed as hiring for you (${home.outside} apart, ${home.close} close)`, hc.mine.every((r) => M.icpEmpty(icp as never) || !M.isFirm(r.i.c)) && home.outside >= home.close);
    }
    if (home.companies > 0) some++;
  }
  check("the seed covers a function with companies that fit and are hiring", some >= 2, some);

  console.log("\n2. Labels name their concept: never two numbers under one label");
  check("the three labels differ", new Set([CR.hiringLabel({ fn: "Sales", icp: true }), CR.idealFitLine?.(3) ?? "fit your ideal client", "with a warm way in"]).size === 3);
  // Changed (the daily loop, owner Dec 21, 2026): Home's number tiles are gone; the surfaces that count companies hiring keep the one wording, and Home has no count of its own.
  check("Companies and onboarding use the one wording (hiringLine), Home adds none", !/hiring now in|hiringOf\(/.test(src("app/post/ui3/HomeLoop.tsx") + src("lib/dayTypes.ts")) && /hiringLine\(/.test(src("app/post/ui3/Targets.tsx")) && /hiringLine\(/.test(src("app/onboard/audit.ts")));
  check("onboarding reads Home's function (hiringOf), never a second rule", /hiringOf\(/.test(src("app/onboard/setupModel.ts")));
  check("Home's warm path chip says what it is", /Warm path/.test(src("app/post/ui3/HomeLoop.tsx")) && /No warm path yet/.test(src("lib/dayTypes.ts")));

  console.log("\n3. Crystal Ball: the badge and the trial card count only what is new this week");
  const today = "2026-12-12";
  const rows = [
    { sigs: [{ at: "2026-11-21", seen: "2026-11-21" }] },
    { sigs: [{ at: "2026-11-25", seen: null }] },
    { sigs: [{ at: null, seen: "2026-11-30" }] },
  ];
  check("three companies, all from last month: none new", RT.freshCount(rows, today) === 0);
  check("one signal this week: one new", RT.freshCount([...rows, { sigs: [{ at: "2026-12-10", seen: null }] }], today) === 1);
  check("a signal Merlin doesn't know the age of is never new", RT.freshCount([{ sigs: [{ at: null, seen: null }] }], today) === 0);
  const old = TD.crystalFresh({ fresh: 0, listed: 3 });
  const card = TD.trialCardLine(13, { left: 40, of: 40 }, old.fresh, null, old.held);
  check(`the trial card with none new says so plainly: "${card}"`, /holds 3 companies from the last month\. None is new this week\./.test(card) && !/has found/.test(card), card);
  check("the badge is the page's New this week count, and blank at 0", /setRadarListed\(freshCount\(/.test(src("app/post/Radar.tsx")) && /radarN: \(radarListed \?\? today\.data\?\.fresh\) \|\| null/.test(src("app/post/TradingPost.tsx")));
  check("the page's New this week tab uses the same rule (sigIsNew)", /fresh: \(row\.sigs \?\? \[\]\)\.some\(\(g\) => sigIsNew\(g, today\)\)/.test(src("app/post/ui3/Crystal.tsx")));

  console.log("\n4. One source per pair");
  check("Warm Paths: the badge follows the page's own map read", /mapN \?\? warmPathsTotal\(paths\.view\)/.test(src("app/post/ui3/Shell.tsx")) && /mapPathsNow = r\.counts\.paths/.test(src("app/post/growStore.ts")));
  check("a role's date: one word set, Posted for the job board's day", !/"Listed"/.test(src("app/post/company/parts.tsx")) && /roleDateWords\(e\.posted/.test(src("app/post/company/parts.tsx")) && /roleDateWords\(e\.posted/.test(src("app/post/company/companyModel.ts")));
  check("Connections: N of M only once every source has answered", /connReady \? `\$\{onConn\} of \$\{allConn\} on`/.test(src("app/post/settings/SettingsPage.tsx")));

  console.log("\n5. Before any import: an example warm path, marked Example, and the fastest real way in");
  const SW = src("app/post/ui3/SampleWarm.tsx");
  check("the example card is marked Example and says it is made up", /tag: "Example"/.test(SW) && /A made-up example\./.test(SW) && /data-example/.test(SW));
  check("its people are drawn as initials", /wp-sample-av/.test(SW) && /initials: "AR"/.test(SW));
  check("Connect Google leads only while Google is on for Merlin and not connected", /net\?\.configured && !goo \? \(\) => \(net\.podLine \? setImporting\("google"\) : startGoogle\(\)\) : null/.test(src("app/post/ui3/Network.tsx")) && /google \? <GoogleFastest go=\{google\} \/> : null/.test(src("app/post/ui3/Warm.tsx")));
  check("the example's words: no em dash, no AI words", !/[—–]|\bAI\b|\bagent\b/.test(SW));
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${failures ? "FAILED" : "OK"}: ${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
