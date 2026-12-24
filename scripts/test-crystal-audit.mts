/**
 * Checks of the owner's first-time-user audit fixes for Crystal Ball (2026-12-03), without a server, Stripe or a network.
 *
 *   npx tsx scripts/test-crystal-audit.mts      exits 1 on any failure
 *
 * Runs on a made-up seed and state in a temporary data dir. Covered:
 *   - the page opens on the last 30 days (never Today's zero);
 *   - the ranges filter by the day each signal happened: a year-old hire is in no range and never Strong, one from
 *     45 days back is in no range, an open role and a gap (true today) stay; Home's latest day reads the same rule;
 *   - strength by age (types.ts bandByAge): Strong for 30 days, at most Building to 90, then Early; a hire known only
 *     by its month counts from the month's end;
 *   - an email's day link still lists what went out, at the strength its age allows;
 *   - a raise under $1M is no growth signal (lib/funding/types.ts FUNDING_SIGNAL_MIN_USD), kept rows and new events alike;
 *   - no timeline of dots, on the list or on the side panel: every signal says when it was, in words;
 *   - the page shows 20 cards, then Show more; the company page's Need reads Crystal Ball's own row;
 *   - the fit counts out of every criterion asked.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-cb-audit-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
/** The UTC day `n` days before now. */
const ago = (n: number) => iso(-n * DAY).slice(0, 10);
/** The same, a day further back when it falls on a 1st (a 1st reads as a whole month: types.ts sigRuleAge). */
const agoExact = (n: number) => (ago(n).endsWith("-01") ? ago(n + 1) : ago(n));

const NAMES: Record<string, string> = {
  c_role: "Applecross Data", c_old: "Fluidmere Cloud", c_new: "Cobaltline Labs", c_tiny: "Dovecote Foods", c_big: "Ember Quay Health",
  c_gap: "Fernhollow Media", c_mid: "Glenmoor Robotics", c_fund: "Harrowgate Freight",
};
const companies = Object.entries(NAMES).map(([id, name]) => ({
  id,
  fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" },
}));
const seed = {
  builtAt: iso(-400 * DAY),
  members: [{ id: "mem_ava", name: "Ava Audit", email: "ava.audit@example.com", title: "Fractional VP Sales", token: "tok-ava-audit" }],
  companies,
  engagements: Object.keys(NAMES).map((c) => ({ id: `e_${c}`, companyId: c, verified: false, fields: { source: "Member success story", operator: `Holder ${c}`, role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2023-02", status: "Ended", end: "2023-11" } })),
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

let kn = 0;
/** One kept Crystal Ball row with its event's day (`a`) or as an ongoing state. */
const row = (c: string, kind: string, l: string, b: "High" | "Medium" | "Low", at: string | null) => ({ k: `test:${c}:${++kn}`, c, kind, l, b, w: "why", ...(at ? { a: at } : { o: 1 }) });
const days = {
  [ago(1)]: [
    row("c_role", "role", "New open role: Fractional VP Sales", "High", ago(60)),
    row("c_old", "adjacent", "Hired a fractional Marketing leader in Dec 2025", "High", ago(365)),
    row("c_new", "adjacent", "Hired a fractional Marketing leader", "High", ago(10)),
    row("c_tiny", "funding", "Raised about $50K · SEC filing", "High", ago(5)),
    row("c_big", "funding", "Raised about $4M · SEC filing", "High", ago(5)),
    row("c_gap", "gap", "No Sales leader on their team page", "Medium", null),
  ],
  [ago(2)]: [row("c_mid", "adjacent", "Hired a fractional Marketing leader", "High", agoExact(45))],
};
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: { mem_ava: iso(-3600_000) },
    profiles: { mem_ava: { function: "Sales", onboarded: true, icp: { industries: ["SaaS"], employees: [], revenue: [], countries: [] } } },
    radar: { lastRunAt: iso(-DAY), lastRunDay: ago(1), members: { mem_ava: { sent: {}, days } }, stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 } },
  }),
);

Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0" });
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RN_BILLING", "RN_FUNDING"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

async function main() {
  const t = await import("../lib/table");
  const radar = await import("../lib/radar");
  const types = await import("../lib/radar/types");
  const fund = await import("../lib/funding/types");
  const sig = await import("../lib/radar/signals");
  const CM = await import("../app/post/crystal/crystalModel");
  const pub = (id: string) => t.tableInternals.pubId(id);
  const TOK = "tok-ava-audit";
  const now = new Date(t0).toISOString();
  const view = (range?: string | null, day?: string | null) => radar.radarView(TOK, day ?? null, now, range);
  const ids = (v: { rows: { id: string }[] } | null) => (v?.rows ?? []).map((r) => r.id);
  const rowOf = (v: { rows: { id: string; band?: string }[] } | null, c: string) => v?.rows.find((r) => r.id === pub(c));

  console.log("\nThe page opens on the last 30 days");
  const auto = await view("auto");
  check("no range asked: Last 30 days", auto?.range === "30d" && types.RADAR_DEFAULT_RANGE === "30d", auto?.range);
  check("the page asks for the default (auto), so it lands there", /range=\$\{range \?\? "auto"\}/.test(src("app/post/Radar.tsx")));

  console.log("\nThe ranges filter by the day each signal happened");
  const m = await view("30d");
  const want30 = ["c_role", "c_new", "c_big", "c_gap"].map(pub).sort();
  check("30 days: the open role, the hire 10 days back, the $4M raise and the gap", ids(m).sort().join() === want30.join(), ids(m));
  check("a hire from a year ago is in no range", ![auto, m, await view("7d"), await view("today")].some((v) => ids(v).includes(pub("c_old"))));
  check("a hire from 45 days back is in no range (it was on a kept day 2 days ago)", !ids(m).includes(pub("c_mid")));
  check("the switcher counts the same way", m?.ranges?.find((r) => r.range === "30d")?.companies === 4, m?.ranges);
  const w = await view("7d");
  check("7 days: the hire 10 days back is not in it; the role, the raise and the gap are", ids(w).sort().join() === ["c_role", "c_big", "c_gap"].map(pub).sort().join(), ids(w));
  check("an open role from 60 days back is still true today: Strong", rowOf(m, "c_role")?.band === "High");
  /* QA audit DATA-7: the 7 day view listed "Still true as of Nov 30" and a signal dated Dec 1 on Dec 10, and Today showed
     a Dec 1 signal while New this week read 0. One date decides a range, the one the page shows beside the signal. */
  {
    const t0 = ago(0);
    const td = await view("today");
    const days = { today: 1, "7d": 7, "30d": 30 } as const;
    for (const [name, v] of [["today", td], ["7d", w], ["30d", m]] as const) {
      const sigs = (v?.rows ?? []).flatMap((r) => (r.sigs ?? []).map((g) => ({ id: r.id, g })));
      const out = sigs.filter((x) => !types.shownInRange(x.g, t0, days[name]));
      check(`DATA-7 ${name}: every listed signal's day is inside the range (${sigs.length} signals)`, sigs.length > 0 === (v?.rows ?? []).length > 0 && out.length === 0, out);
      check(`DATA-7 ${name}: an open role and a gap say the day Merlin last checked them`, sigs.filter((x) => x.g.kind === "role" || x.g.ongoing).every((x) => !!x.g.checked));
    }
    check("DATA-7: Today is a part of 7 days, and 7 days of 30", ids(td).every((id) => ids(w).includes(id)) && ids(w).every((id) => ids(m).includes(id)), { today: ids(td), w: ids(w) });
    // New this week (Crystal.tsx `fresh`): a signal that happened in the last 7 days. It agrees with the ranges: every
    // company Today or 7 days lists for something that happened (not a state still true) is new this week.
    const cm = await import("../app/post/crystal/crystalModel");
    const fresh = (r: { sigs?: { at?: string }[] }) => {
      const at = cm.latestAt(r.sigs ?? []);
      const age = at ? types.sigAgeDays(at, t0) : null;
      return age !== null && age >= 0 && age < 7;
    };
    const happened = (v: typeof w) => (v?.rows ?? []).filter((r) => (r.sigs ?? []).some((g) => g.at && g.kind !== "role"));
    check("DATA-7: New this week agrees with Today and 7 days", happened(td).every(fresh) && happened(w).every(fresh) && (m?.rows ?? []).filter(fresh).every((r) => ids(w).includes(r.id)), { w: happened(w).map((r) => r.sigs) });
    const D = "2026-12-10";
    check("DATA-7 rule: a signal dated Dec 1 is not in Today or 7 days on Dec 10, and is in 30 days", !types.sigInRange({ kind: "adjacent", a: "2026-12-01" }, D, 1) && !types.sigInRange({ kind: "adjacent", a: "2026-12-01" }, D, 7) && types.sigInRange({ kind: "adjacent", a: "2026-12-01" }, D, 30) && types.sigInRange({ kind: "adjacent", a: "2026-12-04" }, D, 7));
    check("DATA-7 rule: a gap last seen true on Nov 30 is not in 7 days on Dec 10; seen on Dec 9, it is", !types.sigInRange({ kind: "gap", o: 1 }, D, 7, "2026-11-30") && types.sigInRange({ kind: "gap", o: 1 }, D, 7, "2026-12-09") && !types.sigInRange({ kind: "gap", o: 1 }, D, 1, "2026-12-09") && types.sigInRange({ kind: "gap", o: 1 }, D, 30, "2026-11-30"));
    check("DATA-7 words: an open role says the day it was last seen open, then when it was posted", cm.sigWhen({ kind: "role", at: "2026-11-02", checked: D }, D) === "Open as of today, posted Nov 2" && cm.sigWhen({ at: "2026-12-09" }, D) === "Yesterday" && cm.sigWhen({ ongoing: true, checked: "2026-12-09" }, D) === "Checked yesterday");
    check("DATA-7 words: a day known only by its month reads as the month once it is a week old", cm.sigWhen({ at: "2026-11-01" }, D) === "In November" && cm.sigWhen({ at: "2026-12-01" }, "2026-12-05") === "Dec 1" && cm.sigWhen({ at: "2026-12-01" }, D) === "In December");
    check("DATA-7: the page says which date the ranges count on", /data-range-rule/.test(src("app/post/ui3/Crystal.tsx")) && /day each signal happened/.test(types.RANGE_RULE) && !/[\u2014!]/.test(types.RANGE_RULE));
  }
  check("a hire 10 days back keeps its Strong", rowOf(m, "c_new")?.band === "High");
  const home = await radar.radarView(TOK);
  check("Home's latest day reads the same rule: no year-old hire, no $50K raise", !ids(home).includes(pub("c_old")) && !ids(home).includes(pub("c_tiny")) && ids(home).includes(pub("c_new")), ids(home));
  check("so every company Home counts is in the 30 days the page opens on", ids(home).every((id) => ids(m).includes(id)));

  console.log("\nAn email's day still lists what went out, at the strength its age allows");
  const d2 = await view("auto", ago(2));
  check("the day 2 back lists its 45-day-old hire, at most Building", d2?.range === null && rowOf(d2, "c_mid")?.band === "Medium", d2?.rows);
  const d1 = await radar.radarView(TOK, ago(1), now);
  check("the year-old hire on its day reads Early, never Strong", rowOf(d1, "c_old")?.band === "Low", rowOf(d1, "c_old"));

  console.log("\nStrength by age");
  const today = ago(0);
  const b = (band: "High" | "Medium" | "Low", kind: string, a?: string, o?: 1) => types.bandByAge(band, { kind, ...(a ? { a } : {}), ...(o ? { o } : {}) }, today);
  check("Strong for 30 days", b("High", "adjacent", ago(30)) === "High");
  check("at most Building to 90 days", b("High", "adjacent", agoExact(31)) === "Medium" && b("Medium", "adjacent", ago(80)) === "Medium" && b("Low", "adjacent", ago(80)) === "Low");
  check("Early past 90 days", b("High", "funding", agoExact(91)) === "Low" && b("Medium", "tenure", ago(400)) === "Low");
  check("an open role and an ongoing state keep their strength", b("High", "role", ago(200)) === "High" && b("Medium", "gap", undefined, 1) === "Medium");
  const lastMonthFirst = (() => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return d.toISOString().slice(0, 10);
  })();
  check("a hire known only by last month counts from the month's end", (types.sigRuleAge(lastMonthFirst, today) ?? 99) <= 31 && types.sigInRange({ kind: "adjacent", a: lastMonthFirst }, today, 32));
  check("a day not the 1st counts exactly", types.sigRuleAge(agoExact(40), today) === (ago(40).endsWith("-01") ? 41 : 40));

  console.log("\nA raise under $1M is no growth signal");
  check("the floor is $1M", fund.FUNDING_SIGNAL_MIN_USD === 1_000_000);
  check("amounts read from words", fund.usdIn("about $50K") === 50_000 && fund.usdIn("Raised about $4.2M in Nov 2026") === 4_200_000 && fund.usdIn("$1M–$5M") === 1_000_000 && fund.usdIn("$1.2B") === 1.2e9 && fund.usdIn("Raised money") === null);
  check("$30K and $50K are not signals; $1M and $4M are; no amount is never guessed small", !fund.raiseSignals("about $30K") && !fund.raiseSignals("about $50K") && !fund.raiseSignals("Under $250K") && fund.raiseSignals("about $1M") && fund.raiseSignals("$4M") && fund.raiseSignals(null));
  const s0 = await t.loadSeed();
  const st = await t.loadState();
  const nowMs = t0;
  const ev = (companyId: string, amount: string) => ({ companyId, at: iso(-3600_000), on: ago(1), round: "equity", amount, source: "SEC filing" });
  const detected = sig.detectSignals(s0, st, nowMs - DAY, nowMs, [ev("c_tiny", "about $50K"), ev("c_big", "about $4M")]).filter((x) => x.kind === "funding");
  check("a new $50K filing makes no signal; a $4M one does", detected.length === 1 && detected[0].companyId === "c_big", detected.map((x) => [x.companyId, x.amount]));

  console.log("\nThe timelines");
  // Changed (owner, 2026-12-11, taken off the table view too, 2026-12-24): the side panel's timeline of dots is gone. Each signal
  // on the panel says when it was in words, and one with no date on file says so.
  const panel = src("app/post/crystal/CrystalBall.tsx");
  const said = (g: object, lead: unknown = null) => CM.sigSaid(g as never, "Sales", lead as never, ago(0));
  const { leaderOfRec } = await import("../lib/read/leaderStatus");
  check(
    "the side panel has no timeline of dots: each signal says its date in words, or that it is not known",
    !("timeline" in CM) && !/cb-tl|Signals over time/.test(panel) && /sigSaid\(x, fn, read, view\.today\)/.test(panel) && /\{said\.when && <span className="cb-muted">\{said\.when\}<\/span>\}/.test(panel) &&
      said({ kind: "departure", line: "Left", at: ago(30) }).when === CM.dateWords(ago(30), ago(0)) && said({ kind: "role", line: "Open", ongoing: true, checked: ago(5) }).when === CM.stillWords(ago(5), ago(0)) && said({ kind: "seat", line: "Ended" }).when === "Date not known",
  );
  // "Not checked yet, Checked Dec 19" said both at once: the label now follows the read, and the day stands only beside a real check.
  const gap = { kind: "gap", line: "No Sales leader on their team page", ongoing: true, checked: ago(5) };
  const nobody = leaderOfRec({ people: [], engagements: [], cells: {}, leads: { checkedAt: iso(-5 * DAY), readAt: iso(-5 * DAY), teamAt: iso(-5 * DAY), fns: [] } } as never, "Sales", t0);
  check(
    "a leadership gap's label and its day never disagree: nobody found on the day it was read, or not checked yet and no day",
    nobody?.state === "none" && said(gap, nobody).label === "No leader found" && said(gap, nobody).when === CM.stillWords(ago(5), ago(0)) && said(gap, nobody).line === gap.line && said(gap).label === "Not checked yet" && said(gap).when === "" && !/No Sales leader/.test(said(gap).line),
    [nobody?.state, said(gap, nobody), said(gap)],
  );
  const cb = src("app/post/ui3/Crystal.tsx");
  // Changed (owner, 2026-12-11): the overview's timeline of dots is gone ("doesn't add any value"). Its intent, every signal
  // said with when it was, never placed or dated where it wasn't: each top row says why now with its date in words.
  check("no second list on top: each company once (owner, Dec 22, 2026), and no timeline of dots", !/function Strongest|data-top-row|laneMarks|rv-dot|rv-leg/.test(cb));
  check("an older signal says its month, an undated one says date not known, never a guessed date", /in (January|February|March|April|May|June|July|August|September|October|November|December)/.test(CM.whyLine({ kind: "seat", line: "Fractional Sales seat ended", at: ago(400).slice(0, 7) + "-01" }, ago(0))) && CM.whyLine({ kind: "seat", line: "Fractional Sales seat ended" }, ago(0)) === "Fractional Sales seat ended, date not known" && CM.whyLine({ kind: "gap", line: "No Sales leader on their team page", ongoing: true }, ago(0)) === "No Sales leader on their team page, still true");

  console.log("\nTwenty cards, then Show more");
  check("the page draws the first 20 and adds 20 a tap", /export const CB_PAGE = 20/.test(cb) && /list\.slice\(0, showN\)/.test(cb) && /page\.map\(\(r\) =>/.test(cb) && /Show \{Math\.min\(CB_PAGE, list\.length - page\.length\)\} more/.test(cb));

  console.log("\nThe company page and Crystal Ball agree");
  const co = src("app/post/ui3/Company.tsx");
  check("Why now reads Crystal Ball's own row, through the company record", /record\?\.reason/.test(src("app/post/ui3/company/Cards.tsx")) && /reasonOf\(x, open\)/.test(src("lib/company/record.ts")) && !/events\.length >= 3/.test(co));
  check("a record open anywhere loads Crystal Ball's companies once", /!!drawer && !radarSeen/.test(src("app/post/TradingPost.tsx")));

  console.log("\nThe fit counts out of every criterion asked");
  const model = src("app/post/ui3/model.ts");
  check("fitFor counts out of every criterion asked once anything is on file", /of: p\.known \? p\.asked : 0/.test(model));
}

try {
  await main();
} catch (e) {
  failures++;
  console.log("FAIL threw:", e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
