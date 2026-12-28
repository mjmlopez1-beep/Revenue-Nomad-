/**
 * The persona walk's findings (scripts/test-personas.mjs, docs/PASS-BAR.md), fixed at the root, each checked here in
 * process on the made-up seed (scripts/make-test-seed.mjs) and the personas' starting state. Every company, person and
 * member is made up.
 *
 *   1. Crystal Ball on day one: onboarding's "hiring now" and Crystal Ball's open roles come from one rule
 *      (lib/idealClient.ts dayOneCounts): the same number for every function and ideal client, a role first seen on the
 *      31st kept day included; with none in the member's function, onboarding says so and offers the nearest set.
 *   2. Home: its heading and its Crystal Ball card read one count (lib/radar/types.ts homeCounts); "Since your last
 *      visit" shows only real counts and hides when they are all zero.
 *   3. The trial's "Open all" estimate is the server's rule (app/post/display.ts openAllCost): free within the day's opens.
 *   4. Warm paths at locked companies: which ones (WarmView.lockedAt, ids only, never a name), one action to open them,
 *      and Companies' "Warm ways in" counts them.
 *   5. The contributor: the seat form's words follow the name rule (seatNameWho), Add what you know on a phone, and a
 *      confirmation that earns nothing says so before and after the tap.
 *   7. Taps: a seat the member held starts in their own function.
 *
 *   npx tsx scripts/test-persona-fixes.mts      exits 1 on any failure
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-pfix-"));
const seedFile = path.join(dir, "intel-seed.json");
execFileSync("node", [path.join(ROOT, "scripts/make-test-seed.mjs"), seedFile], { stdio: "ignore" });
execFileSync("node", [path.join(ROOT, "scripts/test-personas.mjs"), "--state", seedFile, path.join(dir, "intel.json")], { stdio: "ignore" });
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: seedFile,
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_ID_SECRET: "pfix-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_pfix",
  STRIPE_WEBHOOK_SECRET: "whsec_test_pfix",
  STRIPE_PRICE_MONTH: "price_month_pfix",
  STRIPE_PRICE_YEAR: "price_year_pfix",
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
// The personas' members (test-personas.mjs ROLES): Free 80, trial 81, Pro 82, contributor 84.
const tok = (i: number) => seed.members[i].token as string;

async function main() {
  const t = await import("../lib/table");
  const radar = await import("../lib/radar");
  const M = await import("../app/post/model");
  const SM = await import("../app/onboard/setupModel");
  const A = await import("../app/onboard/audit");
  const IC = await import("../lib/idealClient");
  const T = t.tableInternals;

  /* ---------- 1. one count for day one ---------- */
  console.log("\n1. Crystal Ball on day one: onboarding's promise and the page agree");
  const US = (ind: string[], emp: string[] = []) => ({ industries: ind, employees: emp, revenue: [], countries: ["United States"] });
  const cases: [string, ReturnType<typeof US> | null][] = [
    ["Marketing", US(["Cybersecurity", "E-Commerce", "Health Care"], ["11–50", "51–200", "201–500"])],
    ["Marketing", US([])],
    ["Finance", US(["Fintech", "SaaS", "Health Care"])],
    ["RevOps", US(["SaaS", "IT Services"])],
    // An industry the made-up seed has no hiring in: the "none" side (SaaS now meets its related software industries).
    ["RevOps", US(["Veterinary & Animal Health"])],
    ["Sales", null],
  ];
  const NEW = tok(81);
  let some = 0;
  let none = 0;
  for (const [fn, icp] of cases) {
    await t.perform(NEW, { type: "profile", function: fn, icp } as never, "https://post.example.com");
    const v = await t.buildView(NEW);
    const infos = M.deriveAll(v.companies);
    const c = SM.idealCounts(infos, v.me as never, { fn, icp: icp as never, before: [], suggested: [] });
    const rv = await radar.radarView(NEW, null, new Date().toISOString(), "auto");
    const roleRows = (rv?.rows ?? []).filter((r) => r.kinds.includes("role")).length;
    check(`${fn}, ${icp ? icp.industries.join("/") || "any industry" : "no ideal client"}: onboarding's count (${c.roles.yours}) is Crystal Ball's open roles on day one (${roleRows})`, c.roles.yours === roleRows, { roles: c.roles, roleRows, ranges: rv?.ranges });
    if (c.roles.yours > 0) some++;
    else none++;
  }
  check("the seed covers both: functions with open roles that fit, and functions with none", some >= 2 && none >= 1, { some, none });
  check("a role first seen on the 31st kept day (the made-up seed's roles) still shows: the day-one rows aren't lost between the ranges", some >= 2);
  const pvSome = A.previewLine({ match: 14, hiring: 3, view: { name: "x", n: 24 }, fn: "Marketing", outside: 2 }, 3);
  check('onboarding promises only roles in the member\'s function: "3 companies that fit your ideal client are hiring a Marketing leader now"', pvSome === "3 companies that fit your ideal client are hiring a Marketing leader now. Crystal Ball lists them today.", pvSome);
  const pvNone = A.previewLine({ match: 14, hiring: 0, view: { name: "x", n: 24 }, fn: "Marketing", outside: 8 }, 3);
  check("none in the member's function: it says so, and offers the nearest set (roles outside the ideal client, in Hiring now)", /^14 companies fit\. None is hiring a Marketing leader right now/.test(pvNone) && / 8 companies outside your ideal client are hiring\. They are in Crystal Ball, under Role posted\.$/.test(pvNone), pvNone);
  // fix3 #9: one company read "1 company outside your ideal client is, in Hiring now."
  const pvOne = A.previewLine({ match: 78, hiring: 0, view: null, fn: "Sales", outside: 1 }, 3);
  check("one company outside the ideal client reads as a sentence", pvOne === "78 companies fit. None is hiring a Sales leader right now; Crystal Ball adds one the day it opens. 1 company outside your ideal client is hiring. It is in Crystal Ball, under Role posted.", pvOne);
  const pvView = A.previewLine({ match: 14, hiring: 0, view: { name: "x", n: 24 }, fn: "Marketing", outside: 0 }, 3);
  check("none anywhere: the nearest set is the first saved view", /None is hiring a Marketing leader right now/.test(pvView) && /Your first saved view lists 24 that may need Marketing next\./.test(pvView), pvView);
  check("the onboarding preview reads the day-one count, never every function's hiring", /hiring: c\.roles\.yours/.test(src("app/onboard/audit.ts")));
  check("Crystal Ball's ideal-client rule is the shared one (lib/idealClient.ts crystalFits)", /return crystalFits\(icp, factsOf\(co\)\)/.test(src("lib/radar/match.ts")));
  check("dayOneCounts: no function, nothing promised", JSON.stringify(IC.dayOneCounts(null, null, [{ facts: {}, openFns: ["Sales"] }])) === JSON.stringify({ yours: 0, otherFns: 0, yoursOutside: 0 }));

  /* ---------- 2. Home: one count; since your last visit ---------- */
  console.log("\n2. Home's heading and its Crystal Ball card read one count");
  const RT = await import("../lib/radar/types");
  const rows = [{ kinds: ["role"] }, { kinds: ["role", "adjacent"] }, { kinds: ["adjacent"] }, { kinds: ["role"] }, { kinds: ["role"] }, { kinds: ["role"] }, { kinds: ["tenure"] }] as { kinds: import("../lib/radar/types").RadarKind[] }[];
  check("homeCounts: early signals and posted roles apart", JSON.stringify(RT.homeCounts(rows)) === JSON.stringify({ predicted: 3, hiring: 4 }), RT.homeCounts(rows));
  const kept = RT.homeRows(rows, 4);
  check("homeRows: the day's top 4 and its first early signals after them, so a day led by roles still fills the card", kept.length === 5 && kept[4] === rows[6], kept.map((x) => x.kinds.join("+")));
  const TD = await import("../lib/today");
  const PRO = tok(82);
  const tv = await TD.todayView(PRO);
  const r0 = tv!.radar;
  check("?today=1 sends the counts Home reads", typeof r0.predicted === "number" && typeof r0.hiring === "number" && r0.predicted! + r0.hiring! <= r0.newCount, r0);
  // Changed (the daily loop, owner Dec 21, 2026): the headline counts the companies drawn right under it, so it can't say more than the page shows.
  const DT = await import("../lib/dayTypes");
  const headFn = DT.dayHead.toString();
  const loop = src("app/post/ui3/HomeLoop.tsx");
  check("the heading counts only the companies drawn under it", /<h1 className="dl-h1" data-day-head>\s*\{dayHead\(day\)\}/.test(loop) && /picks\.length/.test(headFn) && !/market|newCount|predicted/.test(headFn));
  check("the page never says nothing is new while the heading counts something", !/Nothing new this week|No early signals this week/.test(loop + src("lib/dayTypes.ts") + src("app/post/ui3/Home.tsx")) && /if ?\(open\)\s*return[\s\S]*(NOTHING_TODAY|No company stands out today)/.test(headFn));
  const home = src("app/post/ui3/Home.tsx");
  check("Since your last visit: a strip of real counts, each a link, hidden when all are zero or on a first visit", /aria-label="Since your last visit"/.test(home) && /return rows\.filter\(\(x\) => x\.n > 0\)/.test(home) && /if \(!at\) return \[\]/.test(home) && /x\.at \?\? ""\) > at/.test(home));

  /* ---------- 3. the trial's Open all ---------- */
  console.log("\n3. The trial's Open all estimate is the server's rule");
  const D = await import("../app/post/display");
  const items = [
    { entity: "company" as const, id: "c1", field: "identity" },
    { entity: "engagement" as const, id: "e1", field: "operator" },
    { entity: "engagement" as const, id: "e1", field: "rate" },
    { entity: "contact" as const, id: "p1", field: "name" },
    { entity: "contact" as const, id: "p1", field: "email" },
    { entity: "contact" as const, id: "p2", field: "phone" },
  ];
  const plan = { items, cost: 11, company: true };
  check("the trial, opens left: the company and what comes with it for 0, a person's email and phone 3 credits each", JSON.stringify(D.openAllCost(plan, { proOpens: { left: 12, of: 40 } })) === JSON.stringify({ cost: 6, blocked: false }));
  check("the trial, no email or phone among them: free", D.openAllCost({ items: items.slice(0, 4), cost: 5, company: true }, { proOpens: { left: 1, of: 40 } }).cost === 0);
  check("the trial, none left today: blocked (the server refuses), never a credit price", D.openAllCost(plan, { proOpens: { left: 0, of: 40 } }).blocked);
  check("Free: the plan's own count", JSON.stringify(D.openAllCost(plan, {})) === JSON.stringify({ cost: 11, blocked: false }));
  check('the record\'s Open all reads it and says "free" at 0 on the trial', /openAllCost\(plan, ui\.me\)/.test(src("app/post/company/sections/Unlock.tsx")) && /onTrial \? "free" : "no credit"/.test(src("app/post/company/sections/Unlock.tsx")));

  /* ---------- 4. warm paths at locked companies ---------- */
  console.log("\n4. Warm paths at locked companies: which, and one action");
  const P = await import("../lib/paths");
  const W = await import("../lib/paths/ways");
  const ceo = (k: number) => seed.contacts.find((x: { id: string }) => x.id === `p_qa${k}`)!.fields;
  const coName = (k: number) => seed.companies[k].fields.name as string;
  const row = (k: number) => {
    const [f, l] = String(ceo(k).name).split(" ");
    return `${f},${l},${ceo(k).linkedin},${ceo(k).email},${coName(k)},CEO,02 Mar 2025`;
  };
  const FREE = tok(80);
  // Owner decision 2026-12-10 (lib/paths/opens.ts): a connection who is on Merlin's record at the company opens it on
  // Free; a row that names only the company opens nothing and stays a count. So: company 48 by its CEO as on file,
  // company 42 by a made-up person Merlin has no record of there.
  const stranger = "Quillon,Harrowgate";
  await P.importContacts(FREE, ["First Name,Last Name,URL,Email Address,Company,Position,Connected On", row(48), `${stranger},,,${coName(42)},Advisor,02 Mar 2025`].join("\n"));
  const wv = (await W.warmView(FREE, Date.now())) as import("../lib/paths/types").WarmView;
  const [open48, locked42] = ["c_qa48", "c_qa42"].map((id) => T.pubId(id));
  const fv = await t.buildView(FREE);
  const coOf = (id: string) => fv.companies.find((c: { id: string }) => c.id === id) as { hidden?: boolean; name?: string } | undefined;
  check("a connection on Merlin's record at a locked company opens it on Free, named, and it is no longer counted as locked", !!coOf(open48) && !coOf(open48)!.hidden && coOf(open48)!.name === coName(48) && !(wv.lockedAt ?? []).includes(open48), { co: coOf(open48), lockedAt: wv.lockedAt });
  check("WarmView says which locked companies hold a way in (their ids), as many as it counts", wv.lockedWays === 1 && (wv.lockedAt ?? []).length === Math.min(wv.lockedWays, 25) && (wv.lockedAt ?? [])[0] === locked42 && coOf(locked42)?.hidden === true, { lockedWays: wv.lockedWays, lockedAt: wv.lockedAt, want: [locked42], hidden: coOf(locked42)?.hidden });
  const j = JSON.stringify(wv);
  check("and never names them or the person (Free)", !j.includes(coName(42)) && !j.includes("Harrowgate") && !j.includes(String(ceo(42).name)) && coOf(locked42)?.name !== coName(42));
  const warm = src("app/post/ui3/Warm.tsx");
  check("Warm Paths lists them as the plan describes a locked company (coTitle: the trial's name, Free's facts) with one action to open them", /export function LockedWays/.test(warm) && /<b>\{coTitle\(i\)\}<\/b>/.test(warm) && /ui\.unlockMany\(/.test(warm) && /`Open \$\{short \? "" : "all "\}\$\{take\.length\} free`/.test(warm));
  const TM = await import("../app/post/ui3/targetsModel");
  // The row's words and the chip's count are one thing: a row that says "1 way in" (a connection never in touch, whose best route is still a cold note) is under the chip.
  const way = (x: object) => TM.QF_TESTS.find((q) => q.k === "warm")!.f({ ways: null, warm: null, lockedWay: false, ...x } as never, 0);
  check('Companies\' "Ways in" holds every row that says one: locked, warm, or through a connection never in touch; and no other', way({ lockedWay: true }) && way({ ways: { n: 1, first: 1 }, warm: { via: "A cold note", src: "direct" } }) && way({ warm: { via: "Sage", src: "google" } }) && !way({}) && !way({ warm: { via: "A cold note", src: "direct" } }) && !way({ ways: { n: 0, first: 0 } }));
  check('Companies counts them under "Ways in"', /f: \(r\) => hasWayIn\(r\)/.test(src("app/post/ui3/Targets.tsx")) && /lockedWay: lockedAt\.has\(b\.i\.c\.id\) && !!b\.i\.c\.hidden/.test(src("app/post/ui3/targetsModel.ts")));

  /* ---------- 5. the contributor ---------- */
  console.log("\n5. The contributor");
  const TF = await import("../lib/tableFields");
  const add = src("app/post/AddModal.tsx");
  check("the seat form says the name rule as it is (seatNameWho), never that members spend a credit to see your name", !/Members spend 1 credit to see your name/.test(add) && /seatNameWho\(ui\.me\.fractionals \?\? null\)/.test(add) && /free/.test(TF.seatNameWho(null)));
  check("the rate choice's line no longer says 1 more to see your name", !/1 more to see your name/.test(src("app/post/ui.tsx")));
  check("Add what you know is in the phone's top bar too", /phone \? \(\s*<button type="button" className="ws-add ws-add-phone" onClick=\{onAdd\} aria-label="Earn credits"/.test(src("app/post/shell/Header.tsx")));
  const CW = await import("../lib/confirmWords");
  check('the confirm says "no credit" before the tap where it pays nothing', CW.confirmPrice({}) === "no credit" && CW.confirmPrice({ pay: true }) === "earn 1 credit" && /cell\.s === "value" && cell\.pay \? "Confirm it, earn 1 credit" : "Confirm · no credit"/.test(src("app/post/company/sections/Facts.tsx"))); // owner audit 2026-12-03: earning reads as earning
  // A fact from Merlin's own records (the seed's industry): confirming earns nothing, and the answer says so.
  const CON = tok(84);
  const c0 = (await t.buildView(CON)).me.credits;
  const pub = T.pubId("c_qa44");
  const r = await t.perform(CON, { type: "verify", entity: "company", id: pub, field: "industry" } as never, "https://post.example.com");
  const msg = (r as { message?: string }).message ?? "";
  const c1 = (await t.buildView(CON)).me.credits;
  check("confirming a fact from Merlin's own records earns 0 and says so plainly", c1 === c0 && msg.includes(CW.CONFIRM_SYSTEM_SAY), { c0, c1, msg });

  /* ---------- 7. taps ---------- */
  console.log("\n7. Fewer taps");
  check("a seat the member held starts in their own function", /myFn \? \{ \.\.\.emptySeat, v: \{ function: myFn \} \}/.test(add) && /!\(k === "function" && x === myFn\)/.test(add));
  check("the trial CFO opens the warm-path companies from Warm Paths in one tap (no search by name)", src("scripts/test-personas.mjs").includes('"Open the locked companies free (Warm Paths)"'));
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
