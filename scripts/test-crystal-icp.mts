/**
 * Checks of the owner's Crystal Ball beta notes (2026-12-01), in process on a made-up seed:
 *   - every ideal client has its own signals: changing the ideal client (industries) or the function changes Crystal
 *     Ball's companies at once, kept deliveries included (a kept row no longer for the member leaves the page);
 *   - the counts: Act now is a part of All (actNowRows), never more;
 *   - nothing in Crystal Ball or Act now is locked on the trial (named), Free stays described, and the trial's daily
 *     cap is said plainly (trialCap), never a silent lock;
 *   - Act now's buttons answer at once (Add to pipeline shown added before the server answers, busy words, Draft a note
 *     never a dead disabled button);
 *   - the words: "Fits your ideal client", "Enrich +1" with its tooltip, "Not matched yet" (owner audit 2026-12-03), the tabs' plain names,
 *     "Still true as of <day>" for a state with no date (never "Ongoing", "No date" or "still the case"), Strong /
 *     Building / Early with the reason, the top section's one plain sentence, Home's trial card;
 *   - logos: every company avatar goes through the one logo component (CompanyLogo through CoLogo, CoMark or TileLogo,
 *     /api/logo/<public id>, the letter tile only when there is no logo), a company Crystal Ball names shows its logo
 *     though the table keeps it locked, and a busy logo server answers 429 (asked again), never "no logo".
 *
 *   npx tsx scripts/test-crystal-icp.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-cbicp-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const ago = (n: number) => iso(t0 - n * DAY).slice(0, 10);

// Made-up companies: two in health care, two in software; a Sales and a Marketing leader left each kind recently.
const co = (id: string, name: string, industry: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry, employees: "51-200", hq: "Denver, CO" } });
const HC = "Hospitals and Health Care";
const SW = "Software Development";
const seed = {
  builtAt: iso(t0 - 200 * DAY),
  members: [
    { id: "mem_tri", name: "Tess Trial", email: "tess@trial.example", title: "Fractional VP Sales", token: "tok-cbicp-tri" },
    { id: "mem_free", name: "Fern Free", email: "fern@free.example", title: "Fractional VP Sales", token: "tok-cbicp-free" },
  ],
  companies: [co("c_hcsales", "Brightwater Clinics", HC), co("c_hcmkt", "Mossgrove Health", HC), co("c_swsales", "Tallpine Software", SW), co("c_swmkt", "Quarryline Apps", SW)],
  engagements: [],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
// The ideal client names industries as Merlin files them (lib/industryMap.ts): a health system reads as this one.
const HC_ICP = "Healthcare Providers & Health Systems";
const SW_ICP = "SaaS";
const icpOf = (industries: string[]) => ({ industries, employees: [], revenue: [], countries: [] });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: { mem_tri: iso(t0 - DAY), mem_free: iso(t0 - DAY) },
    profiles: { mem_tri: { function: "Sales", onboarded: true, icp: icpOf([SW]) }, mem_free: { function: "Sales", onboarded: true, icp: icpOf([SW]) } },
    billing: { members: { mem_tri: { trialStartedAt: iso(t0 - 3 * DAY), trialEndsAt: iso(t0 + 11 * DAY) }, mem_free: { trialStartedAt: iso(t0 - 40 * DAY), trialEndsAt: iso(t0 - 26 * DAY) } }, events: [], payments: [], ended: [] },
    leaderDepartures: [
      { companyId: "c_hcsales", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 2 * DAY), seenAt: iso(t0 - 32 * DAY) },
      { companyId: "c_hcmkt", fn: "Marketing", kind: "full-time", level: "VP", at: iso(t0 - 3 * DAY), seenAt: iso(t0 - 33 * DAY) },
      { companyId: "c_swsales", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 4 * DAY), seenAt: iso(t0 - 34 * DAY) },
      { companyId: "c_swmkt", fn: "Marketing", kind: "full-time", level: "VP", at: iso(t0 - 5 * DAY), seenAt: iso(t0 - 35 * DAY) },
    ],
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_ID_SECRET: "cbicp-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_cbicp",
  STRIPE_WEBHOOK_SECRET: "whsec_test_cbicp",
  STRIPE_PRICE_MONTH: "price_month_cbicp",
  STRIPE_PRICE_YEAR: "price_year_cbicp",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RESEND_API_KEY", "RN_SIGNALS", "RN_PATHS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

async function main() {
  const t = await import("../lib/table");
  const radar = await import("../lib/radar");
  const S = await import("../lib/signals");
  const T = t.tableInternals;
  const P = (id: string) => T.pubId(id);
  const TRI = "tok-cbicp-tri";
  const FREE = "tok-cbicp-free";
  const view = (tok: string) => radar.radarView(tok, null, new Date().toISOString(), "30d");
  const ids = (v: { rows: { id: string }[] } | null) => (v?.rows ?? []).map((r) => r.id).sort();
  const setProfile = (fn: string, industries: string[]) =>
    T.mutate((d) => {
      // As the profile action stamps it (lib/table.ts, Profile.icpAt): what Crystal Ball matches on changed now.
      d.profiles.mem_tri = { ...d.profiles.mem_tri, function: fn, icp: icpOf(industries), icpAt: new Date().toISOString() } as never;
    });

  /* ---------- every ideal client has its own signals ---------- */
  console.log("\nEvery ideal client has its own signals");
  const sw = await view(TRI);
  check("Sales, software: the software company whose Sales leader left", ids(sw).join() === [P("c_swsales")].join(), ids(sw));
  await setProfile("Sales", [HC_ICP]);
  const hc = await view(TRI);
  check("Sales, health care (right after the change): the health care company instead", ids(hc).join() === [P("c_hcsales")].join(), ids(hc));
  await setProfile("Marketing", [HC_ICP]);
  const mk = await view(TRI);
  check("switching to Marketing: the health care company whose Marketing leader left", ids(mk).join() === [P("c_hcmkt")].join(), ids(mk));
  check("three profiles, three different lists", new Set([ids(sw).join(), ids(hc).join(), ids(mk).join()]).size === 3);

  // A delivery kept from before (what went out under Sales, software) is judged again for the profile as it is now.
  const goneKey = `gone:${P("c_swsales")}:Sales:${ago(4)}`;
  await T.mutate((d) => {
    d.radar = {
      lastRunAt: iso(t0 - DAY),
      lastRunDay: ago(1),
      members: {
        mem_tri: {
          sent: { [goneKey]: iso(t0 - DAY) },
          shown: {},
          days: {
            [ago(1)]: [
              { k: goneKey, c: "c_swsales", kind: "departure", l: "No longer lists a Sales leader on its website · A seat like yours may need cover", b: "High", a: ago(4) },
              // A row Merlin can't read again (made-up key): judged by its company's facts.
              { k: "made:c_swmkt:1", c: "c_swmkt", kind: "adjacent", l: "A fractional Finance leader was hired · Finance usually comes before Sales", b: "Medium", a: ago(1) },
            ],
          },
        },
      },
      stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 },
    } as never;
  });
  await setProfile("Sales", [SW_ICP]);
  const keptSw = await view(TRI);
  check("kept rows stay while they still fit (Sales, software)", ids(keptSw).includes(P("c_swsales")) && ids(keptSw).includes(P("c_swmkt")), ids(keptSw));
  await setProfile("Sales", [HC_ICP]);
  const keptHc = await view(TRI);
  check("after the change to health care, the kept software rows leave at once and the day lists the new profile's signals", !ids(keptHc).includes(P("c_swsales")) && !ids(keptHc).includes(P("c_swmkt")) && ids(keptHc).includes(P("c_hcsales")), ids(keptHc));
  const ballHc = await radar.crystalPublicIds(TRI);
  check("what opens free from Crystal Ball follows the same companies", ballHc.has(P("c_hcsales")) && !ballHc.has(P("c_swsales")), [...ballHc]);
  await setProfile("Sales", [SW_ICP]);

  // The profile action stamps the change; a delivery kept after it stands as it went out.
  await t.perform(TRI, { type: "profile", icp: icpOf([SW_ICP]) } as never, "https://post.example.com").catch(() => null);
  const stamped = (await t.loadState()).profiles.mem_tri?.icpAt;
  check("saving a new ideal client stamps when it changed (Profile.icpAt)", !!stamped && Date.now() - Date.parse(stamped) < 60_000, stamped);
  const rsrc = src("lib/radar/index.ts");
  check("only days kept before the change are judged again", /const mine = changed && d <= changed \? rows\.filter\(stillYours\) : rows;/.test(rsrc));

  /* ---------- counts ---------- */
  console.log("\nCounts: Act now is a part of All");
  const AN = await import("../app/post/ui3/ActNow");
  const fakeView = { rows: [{ id: "a" }, { id: "b" }, { id: "c" }] } as never;
  const inBall = new Set(["a", "c", "z"]);
  const sub = AN.actNowRows(fakeView, inBall).map((r) => r.id);
  check("Act now counts only companies All lists", sub.join() === "a,c" && sub.every((x) => inBall.has(x)));
  const cs = src("app/post/ui3/Crystal.tsx");
  check("the page counts Act now from All's own companies, and All comes first with what each tab means", /actNowRows\(act\.data, inBall\)/.test(cs) && /<ActNowPanel inBall=\{inBall\}/.test(cs) && cs.indexOf("Every company in your Crystal Ball") < cs.indexOf("The companies in All that pass your signal rules"));
  check("a new ideal client or function reads Act now again at once", /icpKey/.test(cs) && /loadActNow\(true\)/.test(cs));

  /* ---------- nothing locked on the trial ---------- */
  console.log("\nNothing in Crystal Ball is locked on the trial");
  const triV = await view(TRI);
  check("the trial: every Crystal Ball company named, no cap note", (triV?.rows ?? []).length > 0 && triV!.rows.every((r) => !!r.name) && !triV!.trialCap, triV?.rows);
  const freeV = await view(FREE);
  check("Free: described, never named", (freeV?.rows ?? []).length > 0 && freeV!.rows.every((r) => !r.name), freeV?.rows);
  const seed0 = await t.loadSeed();
  const s0 = await t.loadState();
  const mTri = t.memberByToken(seed0, TRI, s0)!;
  const raw = await S.signalsIn(seed0, s0, Date.now());
  const anTri = await S.computeActNow({ seed: seed0, s: s0, m: mTri, nowMs: Date.now() }, raw);
  check("Act now on the trial: rows named, none locked", anTri.rows.length > 0 && anTri.rows.every((r) => !!r.name && !r.locked) && !anTri.trialCap, anTri.rows);
  const mFree = t.memberByToken(seed0, FREE, s0)!;
  const anFree = await S.computeActNow({ seed: seed0, s: s0, m: mFree, nowMs: Date.now() }, raw);
  check("Act now on Free: described, never named", anFree.rows.length > 0 && anFree.rows.every((r) => !r.name && r.locked && !JSON.stringify(r).includes("Tallpine")), anFree.rows);
  await T.mutate((d) => {
    d.planOpens = { mem_tri: Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`c_fill${k}`, new Date().toISOString()])) };
  });
  const capV = await view(TRI);
  const s1 = await t.loadState();
  const anCap = await S.computeActNow({ seed: seed0, s: s1, m: mTri, nowMs: Date.now() }, raw);
  check("past the trial's 40 a day it says so plainly (trialCap) instead of silently locking", capV?.trialCap === true && anCap.trialCap === true && capV!.rows.every((r) => !r.name));
  check("the page and Act now print the cap's reason in words", /data-trial-cap/.test(cs) && /data-trial-cap/.test(src("app/post/ui3/ActNow.tsx")) && /\{cappedCount\(TRIAL_OPENS_DAILY\)\}/.test(cs));
  await T.mutate((d) => {
    delete d.planOpens;
  });

  /* ---------- the buttons answer ---------- */
  console.log("\nAct now's buttons answer at once");
  const an = src("app/post/ui3/ActNow.tsx");
  const pipeFn = an.slice(an.indexOf("const pipe = async"), an.indexOf("const write = async"));
  check("Add to pipeline shows it added before the server answers, and takes it back on a failure", pipeFn.indexOf("setAdded(true)") >= 0 && pipeFn.indexOf("setAdded(true)") < pipeFn.indexOf("await acts.addPipe") && /if \(!x\.ok\) setAdded\(false\)/.test(pipeFn) && /r\.inPipe \|\| added/.test(an));
  check("busy words while it works", /Adding to your pipeline/.test(an) && /Drafting your note/.test(an));
  check("Draft a note is never a dead button: disabled only while busy; a locked company opens with a word why", /label: busy === "draft" \? "Drafting your note" : CO_ACT_WORDS\.draft, [^}]*disabled: !!busy, onClick: \(\) => void write\(\)/.test(an) && !/disabled: !!busy \|\| r\.locked/.test(an) && /if \(r\.locked\) \{\n\s+toast\("Open the company first/.test(an));

  /* ---------- the words ---------- */
  console.log("\nThe words");
  const CM = await import("../app/post/crystal/crystalModel");
  const M = await import("../app/post/ui3/model");
  const today = ago(0);
  check("a state with no date says when Merlin last saw it true", CM.stillWords(ago(3), today).startsWith("Checked ") && CM.stillWords(today, today) === "Checked today" && CM.stillWords(null, today) === "Still true");
  check("a signal's when: its day, or Still true as of", CM.sigWhen({ at: ago(1) }, today) === "Yesterday" && CM.sigWhen({ ongoing: true, checked: ago(1) }, today) === "Checked yesterday");
  check("no filler fragments in a signal's line", JSON.stringify(CM.sigParts("No Sales leader on their team page · Ongoing")) === JSON.stringify({ what: "No Sales leader on their team page", more: null }) && CM.sigParts("Still a good time · No date · still the case").what !== "" && !/ongoing|no date|still the case/i.test(JSON.stringify(CM.sigParts("A · Ongoing · No date · still the case"))));
  const st = CM.strengthOf({ band: "High", sigs: [{ kind: "departure", line: "x", at: ago(2) }, { kind: "funding", line: "y", at: ago(9) }] }, today);
  check("strength in plain words, with the reason", st.word === "High" && /^2 signals, newest /.test(st.reason) && CM.strengthOf({ band: "Medium", sigs: [] }, today).word === "Medium" && CM.strengthOf({ sigs: [] }, today).word === "Low");
  const ui3 = ["app/post/ui3/Crystal.tsx", "app/post/ui3/Company.tsx", "app/post/ui3/parts.tsx", "app/post/ui3/model.ts", "app/post/ui3/ActNow.tsx"].map(src).join("\n");
  check("never Fits your practice; Fits your ideal client", !/Fits your practice/.test(ui3) && M.FITS_IDEAL === "Fits your ideal client");
  check("Enrich +1, with what it does in its tooltip; Not matched yet for a fact not on file", M.ADD_WHAT_YOU_KNOW === "Enrich +1" && M.ENRICH_TIP === "Add what you know to earn 1 credit" && /\bENRICH_TIP\b/.test(src("app/post/ui3/Company.tsx")) && !/>Not counted</.test(ui3) && /NOT_IN_FIT/.test(src("app/post/ui3/Company.tsx")));
  check("no bare Ongoing, No date or still the case on the page", !/"Ongoing"|No date: still the case|"No date"/.test(cs));
  // The words moved to signalWords.ts with their sentences (owner beta 2026-12-03); Crystal.tsx reads them from there.
  const swords = src("app/post/ui3/signalWords.ts");
  check("the tabs in plain words", /adj: "Hired a fractional recently"/.test(swords) && /rep: "Hired fractionals before"/.test(swords) && /from ".\/signalWords"/.test(cs) && !/"Fractional hires"/.test(cs + swords));
  check("the top section says why these are at the top, in one sentence, and shows Strong / Building / Early", /show the most signs of needing a fractional/.test(cs) && /const st = strengthOf\(row, today\)/.test(cs) && !/Signals pile up before a role is posted/.test(cs));
  check("a short list fills the page with what Merlin watches, not blank space", /list\.length < 6 && <Watching/.test(cs));
  // Owner, 2026-12-11: the first load is the page's name and its list in bones, filling the page. It was the big centered drawing.
  check("the page's first load: its name and its list in bones, filling the page", /<Wait big line="Reading your Crystal Ball" shape="list" head="Crystal Ball" \/>/.test(cs) && /\.u3-wait\.big \{ min-height/.test(src("app/post/ui3/loader.css")));
  // Changed (owner, 2026-12-11): the pulse and the yellow and green dots "looked broken". New this week is the word New, in gold (what Merlin found).
  check("New this week is said as New, in gold, with no pulsing dots", /data-new-tag/.test(cs) && !/rv-pulse|rv-live/.test(cs) && /\.cb-new \{[^}]*--m-gold/.test(src("app/post/ui3/crystal.css")));
  const sameText = (s: string) => /—/.test(s);
  check("no em dashes in the new words", !sameText(cs.slice(cs.indexOf("function Strength"))) && !sameText(M.ENRICH_TIP));

  // Home's trial card: trial ends in N days, what they did, one clear line, the upgrade button.
  const React = (await import("react")).default;
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const B = await import("../app/post/Billing");
  const plan = { name: "trial", trialDaysLeft: 3, summary: { used: "You opened 2 companies free and sent 3 notes.", locks: "In 3 days companies cost 2 credits again." } } as never;
  const card = renderToStaticMarkup(React.createElement(B.TrialSummaryCard, { plan })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  check("Home's trial card: days left, what they did, one clear Pro line, the button", /ends in 3 days/.test(card) && card.includes("You opened 2 companies free and sent 3 notes.") && card.includes("Choose Pro and every company stays open, with no daily cap.") && !/unlimited/i.test(card) && !card.includes("cost 2 credits again") && /Choose Pro|Keep Close/.test(card), card);

  /* ---------- logos ---------- */
  console.log("\nLogos everywhere a company shows");
  const parts = await import("../app/post/ui3/parts");
  const wparts = await import("../app/post/ui3/work/parts");
  const info = (hidden: boolean, shownName?: string) => ({ c: { id: "c_logotest01", name: hidden ? "" : "Tallpine Software", hidden, ...(shownName ? { shownName } : {}) }, domain: null, people: [], engs: [] }) as never;
  const html = (el: unknown) => renderToStaticMarkup(el as never);
  check("a named company: its logo from /api/logo/<public id>", html(React.createElement(parts.CoLogo, { i: info(false) })).includes('src="/api/logo/c_logotest01"'));
  check("a company Crystal Ball names but the table keeps locked: its logo too, no lock", ((h) => h.includes('src="/api/logo/c_logotest01"') && !/m-logo locked/.test(h))(html(React.createElement(parts.CoLogo, { i: info(true), name: "Tallpine Software" }))));
  check("the work pages' mark does the same for a shown name", html(React.createElement(wparts.CoMark, { i: info(true, "Tallpine Software") })).includes('src="/api/logo/c_logotest01"'));
  check("a locked company on Free: still its logo through /api/logo (never its name), the lock tile only with none", ((h) => h.includes('src="/api/logo/c_logotest01"') && /m-logo locked/.test(h))(html(React.createElement(parts.CoLogo, { i: info(true) }))));
  const shared = src("app/ui/shared.tsx");
  check("a logo that failed busy is asked again (only a real 204 keeps the letter tile)", /function logoFailed/.test(shared) && /r\.status === 503 \|\| r\.status === 429/.test(shared) && /onError=\{failed\}/.test(shared));
  check(
    "the logo server answers busy (or still looking) with 429 to ask again (never a 5xx), never as no logo",
    /if \(img === BUSY \|\| img === PENDING\) return askAgain\(/.test(src("lib/logo.ts")) && /const askAgain = [^\n]*status: 429/.test(src("lib/logo.ts")),
  );
  // Every surface that shows a company draws it with the one logo component (CompanyLogo, or CoLogo / CoMark / TileLogo over it).
  const surfaces: [string, string][] = [
    ["Home", "app/post/ui3/HomeLoop.tsx"], // the daily loop (Dec 21, 2026)
    ["Crystal Ball", "app/post/ui3/Crystal.tsx"],
    ["Act now", "app/post/ui3/ActNow.tsx"],
    ["Companies and Hiring now", "app/post/ui3/Targets.tsx"],
    ["Company page", "app/post/ui3/Company.tsx"],
    ["My Network", "app/post/ui3/Network.tsx"],
    ["Warm Paths", "app/post/ui3/Warm.tsx"],
    ["Lookalikes", "app/post/ui3/Lookalikes.tsx"],
    ["Pipeline", "app/post/ui3/work/pipeline/PipelinePage.tsx"],
    ["Proposals", "app/post/ui3/work/proposals/ProposalsHome.tsx"],
    ["Contracts", "app/post/ui3/work/contracts/ContractsPage.tsx"],
    ["Companies table", "app/post/Tables.tsx"],
    ["Seats", "app/post/Seats.tsx"],
    ["Fractionals", "app/post/Fractionals.tsx"],
    ["Messages", "app/post/messages/Messages2.tsx"],
    ["Lookalikes", "app/post/ui3/Lookalikes.tsx"],
    ["Record drawer", "app/post/Drawer.tsx"],
  ];
  const LOGO = /\b(CompanyLogo|CoLogo|CoMark|TileLogo)\b/;
  const missing = surfaces.filter(([, f]) => !LOGO.test(src(f))).map(([n]) => n);
  check(`every surface draws companies with the one logo component (${surfaces.length} walked)`, missing.length === 0, missing);
  const top = cs.slice(cs.indexOf("function TopRow"));
  check("Crystal Ball's top section shows each company's logo, through the one logo component", /<CoLogo i=\{i\} s=\{44\} name=\{row\.name\}/.test(top));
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
