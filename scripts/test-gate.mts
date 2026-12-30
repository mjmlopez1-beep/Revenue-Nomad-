/**
 * The release-gate fixes from the Dec 6 audit (team gate), without a server, on made-up members only:
 *
 *   1. The trial at its 40-a-day cap gets one answer everywhere: "Today's 40 free opens are used. More open tomorrow."
 *      Home's first move, Companies, Crystal Ball, the company record and Hiring now say it; none offers "2 credits"
 *      or "Open it free" the server would refuse. The server and the client read one rule (trialCapped).
 *   2. Pro and the trial never read "1 credit" for what their plan opens: the role drawer, Rates, People, Credits.
 *   3. Role dates: "Posted <day>" when the posting day is known, else "Seen by Merlin <day>", never both. "New" only for a
 *      posting under 14 days old (a 45-day-old posting Merlin found this week is an "Open role"). One Crystal Ball scale.
 *   4. One warm-path count from one function, read again after an upload; a bulk open never offers more than the member
 *      can afford ("Pick up to N").
 *   5. Opening a company: one confirm, one verb. The Free row and its question both say "Open for 2 credits".
 *   6. Hiring now: the dates above, and Pro never reads "1 credit".
 *
 *   npx tsx scripts/test-gate.mts
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { planPrice, type PriceMe } from "../app/post/price";
import { cappedCount, PRICE_SAY } from "../lib/priceWords";
import { COMPANY_PRICE, TRIAL_OPENS_DAILY, TRIAL_OPENS_USED, trialCapped } from "../lib/tableFields";
import { proOpensUsed } from "../app/post/display";
import { isNewRole, roleAgoWords, roleDateWords } from "../lib/roleDates";
import { roleNoun, viewLine } from "../lib/radar/present";
import { STRENGTH_WORD } from "../lib/radar/types";
import { AFTER_COMPANY, coverOf } from "../app/post/model";
import { renderDigest } from "../lib/digest";

// The drawer and the pair are client components that pull in stylesheets: read them with .css files stubbed.
import { createRequire } from "node:module";
(createRequire(import.meta.url).extensions as Record<string, unknown>)[".css"] = () => undefined;
const { OPEN_FOR } = await import("../app/post/LockedPair");

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
/** Source with its comments taken out, so a check reads only what runs. */
const code = (f: string) => src(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 400)}`}`);
};

// Made-up members, by plan.
const capped: PriceMe = { plan: { name: "trial" } as never, proOpens: { left: 0, of: TRIAL_OPENS_DAILY }, crystal: "all" };
const trial: PriceMe = { plan: { name: "trial" } as never, proOpens: { left: 12, of: TRIAL_OPENS_DAILY }, crystal: "all" };
const pro: PriceMe = { plan: { name: "pro" } as never, openAll: true };
const free: PriceMe = { plan: { name: "free" } as never, freeCompany: false, unlocksLeft: 50 };
const ONE = "Today's 40 free opens are used. More open tomorrow.";

console.log("1. The trial at its daily cap: one answer, one rule");
{
  check("the one answer is P12, word for word", PRICE_SAY.capped === ONE && cappedCount(40) === ONE && TRIAL_OPENS_USED === ONE, [PRICE_SAY.capped, cappedCount(40), TRIAL_OPENS_USED]);
  check("the server's refusal is the same sentence (no second wording)", TRIAL_OPENS_USED === cappedCount(TRIAL_OPENS_DAILY));
  check("one rule: trialCapped(0) and only 0 or less", trialCapped(0) && !trialCapped(1) && trialCapped(-1));
  check("the client reads that rule (display.ts proOpensUsed)", /trialCapped\(me\.proOpens\.left\)/.test(code("app/post/display.ts")) && proOpensUsed(capped) && !proOpensUsed(trial) && !proOpensUsed(pro));
  check("the server refuses by that rule (lib/table.ts, the unlock action)", /if \(coTodo\.length && trialCapped\(left\)\) throw new ActionError\(TRIAL_OPENS_USED\)/.test(code("lib/table.ts")));
  const pc = planPrice(capped, "company");
  check("at the cap a company carries no price and is not free", pc.capped && pc.credits === 0 && !pc.free && !/credit|free/i.test(pc.tag), pc);
  const surfaces: [string, string][] = [
    ["Home's picks", "app/post/ui3/HomeLoop.tsx"],
    ["Companies (row)", "app/post/ui3/Targets.tsx"],
    ["Companies (first visit)", "app/post/workbench/CompaniesWorkbench.tsx"],
    ["Crystal Ball", "app/post/ui3/Crystal.tsx"],
    ["Crystal Ball (Act now)", "app/post/ui3/ActNow.tsx"],
    ["Hiring now", "app/post/hiring/HiringNow.tsx"],
    ["People", "app/post/people/People.tsx"],
    ["Warm Paths", "app/post/ui3/Warm.tsx"],
    ["the status line", "app/post/workbench/StatusLine.tsx"],
    ["the selection bar", "app/post/workbench/SelectionBar.tsx"],
    ["the company record", "app/post/company/CompanyPage.tsx"],
  ];
  for (const [what, f] of surfaces) check(`${what} says the cap with the one sentence (cappedCount)`, /cappedCount\(/.test(code(f)), f);
  check("the company record's open button and line read the shared words", /trialUsed \? CAPPED_SHORT/.test(code("app/post/company/sections/Unlock.tsx")) && /\{TRIAL_OPENS_USED\}/.test(code("app/post/company/sections/Unlock.tsx")));
  for (const f of ["app/post/ui3/Crystal.tsx", "app/post/ui3/ActNow.tsx"]) check(`${f}: no older "described until tomorrow" wording`, !/described until tomorrow/.test(code(f)));
  for (const f of ["app/post/hiring/HiringNow.tsx", "app/post/ui3/Warm.tsx", "app/post/ui3/HomeLoop.tsx", "app/post/workbench/StatusLine.tsx", "app/post/crystal/CrystalBall.tsx"])
    check(`${f}: no "Trial: 40 opened today" second wording`, !/Trial: \$\{cappedCount|Trial: \{cappedCount|opened today\. More open tomorrow, nothing is spent/.test(code(f)));
  check("no \"Opens tomorrow\" button beside \"More open tomorrow\"", !/"Opens tomorrow"|> Opens tomorrow</.test(code("app/post/company/sections/Unlock.tsx") + code("app/post/workbench/CompaniesWorkbench.tsx")));
  const tg = code("app/post/ui3/Targets.tsx");
  check("Companies: a capped row is a disabled 'More open tomorrow', before any open or price", /i\.c\.hidden && proOpensUsed\(c\.me\) \?/.test(tg) && /disabled title=\{cappedCount\(/.test(tg));
  // Hiring now's drawer (redesign, Dec 21, 2026): a locked company at the cap says the one sentence where Open company is.
  check("Hiring now's drawer at the cap says the one sentence, never '0 of 40 companies left'", /row\.co\.locked && capped && <p className="hn2-d-cap">\{cappedCount\(\)\}<\/p>/.test(code("app/post/hiring/HiringNow.tsx")) && /capped=\{proOpensUsed\(me\)\}/.test(code("app/post/hiring/HiringNow.tsx")) && !/companies left/.test(code("app/post/hiring/HiringNow.tsx")));
  check("People's line at the cap is the one answer, never 'A name and title cost 1 credit'", !/A name and title cost 1 credit/.test(code("app/post/people/People.tsx")));
}

console.log("\n2. Pro and the trial never read '1 credit' for what their plan opens");
{
  for (const m of [["Pro", pro], ["trial", trial]] as const)
    for (const what of ["fact", "person", "rate", "holder"] as const) {
      const p = planPrice(m[1], what);
      check(`${m[0]}: a ${what} is free, never "credit"`, p.free && p.credits === 0 && !/credit/i.test(p.tag), p);
    }
  check("the trial's words: 'Free to open on your trial'", planPrice(trial, "company").tag === "Free to open on your trial" && planPrice(trial, "fact").tag === "Free to open on your trial");
  check("Pro's words: 'Free on your plan'", planPrice(pro, "fact").tag === "Free on your plan" && planPrice(pro, "rate").tag === "Free on your plan");
  check("only email and phone cost a credit on Pro and the trial", planPrice(pro, "contact").credits === 3 && planPrice(trial, "contact").credits === 3);
  // Owner decision, Dec 16, 2026: on Free a company is COMPANY_PRICE (3) with everything on it; no fact on its own; no rates.
  check("Free pays for the company only: a fact opens with it, never 1 credit of its own", planPrice(free, "company").credits === COMPANY_PRICE && COMPANY_PRICE === 3 && planPrice(free, "fact").free && planPrice(free, "fact").credits === 0 && planPrice(free, "person").credits === 0 && planPrice(free, "fact", { companyOpen: false }).credits === COMPANY_PRICE && /Opens with the company \(3 credits\)/.test(planPrice(free, "fact", { companyOpen: false }).tag));
  check("Free: email and phone 3 credits, and only once the company is open", planPrice(free, "contact").credits === 3 && planPrice(free, "contact", { companyOpen: false }).tag === "Unlock the company first");
  check("Free: a rate reads 'Rates are on Pro', nothing to buy", planPrice(free, "rate").tag === "Rates are on Pro" && planPrice(free, "rate").credits === 0 && !planPrice(free, "rate").free && planPrice(pro, "rate").free && planPrice(trial, "rate").free);
  // Hiring now's drawer (redesign, Dec 21, 2026) names who decides only by count while a company is locked, and no price.
  check("Hiring now's drawer never prices who decides in credits", !/credit/i.test(code("app/post/hiring/HiringNow.tsx").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")));
  check("a lock waiting for its company names no price (the plan's Open button does)", !/credit/i.test(AFTER_COMPANY) && AFTER_COMPANY === "Opens after the company. Open the company first.");
  const hidden = { c: { hidden: true }, engs: [] } as never;
  const role = { id: "e1", opened: "2026-12-01", cells: { posting: { s: "locked" } } } as never;
  check("an open role's posting at a locked company names no price", !/credit/i.test(coverOf(hidden, role, "posting") ?? ""), coverOf(hidden, role, "posting"));
  const rates = code("app/post/rates/RatesPage.tsx");
  check("Rates: 'What a seat paid' reads the plan's price, free words on the trial and Pro", /planPrice\(me, "rate"\)\.free/.test(rates) && /Free to open on your trial, with its company\./.test(rates) && /Free on your plan once the company is open\./.test(rates));
  const cu = code("app/post/credits/CreditsUsage.tsx");
  check("Credits and usage: Facts and Company opens say 'Free to open on your trial', never '1 credit' beside 'free'", /"Free to open on your trial"/.test(cu) && /Free to open on your trial, up to \$\{TRIAL_OPENS_DAILY\} a day/.test(cu) && /planPrice\(me, "fact"\)/.test(cu));
  const cp = code("app/post/company/CompanyPage.tsx");
  check("company record: who decides is priced by the plan", /planPrice\(ui\.me, "person"/.test(cp) && /Names and titles are free on your plan/.test(cp));
  const people = code("app/post/people/People.tsx");
  check("People rows read the plan's price (planPrice)", /planPrice\(live, "person"/.test(people));
  check("a trial's shown name never tells a screen reader 'on your plan'", !/Free to open on your plan/.test(code("app/ui/shared.tsx")));
  check("People rows on the trial say 'Free to open on your trial', never Pro's words", /pr\.free \? pr\.tag :/.test(people) && /live\.proOpens \? "Free to open on your trial" : "Free on your plan"/.test(people));
  check("the People table's name column tip never prices Pro or the trial at 1 credit unqualified", /Free on Pro and on your trial once the company is open/.test(src("app/post/Tables.tsx")));
}

console.log("\n3. Role dates and one scale");
{
  const fmt = (d: string) => d.slice(5, 10);
  check("posting day known: 'Posted X' only, never mixed with the day Merlin found it", roleDateWords("2026-10-22", "2026-12-02", fmt) === "Posted 10-22");
  check("no posting day: 'Seen by Merlin Y'", roleDateWords(null, "2026-12-02", fmt) === "Seen by Merlin 12-02");
  check("no 'first seen by Merlin' beside a posted day anywhere in the words", !/first seen by Merlin/.test(code("lib/roleDates.ts")));
  const now = Date.parse("2026-12-06T12:00:00Z");
  check("relative words follow the same rule", roleAgoWords("2026-10-22", "2026-12-04", now) === "Posted 1 month ago" && roleAgoWords(null, "2026-12-04", now) === "Seen by Merlin 2 days ago", [roleAgoWords("2026-10-22", "2026-12-04", now), roleAgoWords(null, "2026-12-04", now)]);
  check("New: posted within 14 days only; a 45-day-old posting seen this week is not New", isNewRole("2026-12-01", null, now) && !isNewRole("2026-10-22", "2026-12-04", now));
  check("Crystal Ball's headline: a 45-day-old posting is an 'Open role'", roleNoun({ happened: "2026-10-22" }, now) === "Open role" && roleNoun({ happened: "2026-12-01" }, now) === "New open role");
  const old = { kind: "role", happened: "2026-10-22", title: "Fractional CFO", fn: "Finance", co: { name: "Larkspur Freight" } } as never;
  check("Crystal Ball's day view line: no 'New' on an old posting", /^Open role: /.test(viewLine(old)), viewLine(old));
  check("Crystal Ball's odds line (Likely High) reads the posting's own day, never a bare 'New open role'", /roleLabel\(title, roleWork\([^\n]*, isNewRole\(tr\?\.postedAt \?\? null, tr\?\.firstSeen \?\? null, nowMs\)\)/.test(code("lib/google/odds.ts")) && !/`New open role: \$\{T\.live/.test(code("lib/google/odds.ts")));
  check("a drafted note's role line never says New without a date", !/New open role: \$\{role\.title\}/.test(code("lib/moves.ts")));
  check("one Crystal Ball scale: High, Medium, Low", JSON.stringify(Object.values(STRENGTH_WORD)) === JSON.stringify(["High", "Medium", "Low"]));
  for (const f of ["app/post/ui3/Crystal.tsx", "app/post/crystal/CrystalBall.tsx", "lib/radar/format.ts", "app/post/ui3/signalWords.ts"])
    check(`${f}: no Strong / Building / Early as a likelihood word`, !/["'`>](Building|Early)["'`<]/.test(code(f)) && !/STRENGTH_WORD\s*=\s*\{[^}]*Strong/.test(code(f)));
  const base = { name: "Robin Vale", email: "robin@example.com", function: "Sales", newRolesMine: 2, newRolesMineHidden: 0, byFunction: [{ function: "Sales", n: 2 }], closedRoles: 0, seatFactsMissing: 0, credits: 25, appUrl: "https://post.example.com", unsubscribeUrl: "https://post.example.com/u", rolesUrl: "https://post.example.com/?v=hiring", newRoles: 3 };
  const mail = renderDigest({ ...base, roles: [{ title: "Fractional VP Sales", function: "Sales", industry: "SaaS", employees: "51-200", region: "Texas, US", listed: "2026-12-02", posted: "2026-11-20", url: "https://post.example.com/r" }] } as never);
  check("the weekly email says 'Posted Nov 20', not both dates", /Posted Nov 20/.test(mail.text) && !/first seen by Merlin/.test(mail.text + mail.html));
}

console.log("\n4. One warm-path count; never a bulk offer above the balance");
{
  const model = code("app/post/ui3/model.ts");
  check("one function: warmPathCount (warmTotal of Warm Paths' list, else the server's count)", /export const warmPathCount = \(v: WarmView \| null \| undefined, serverLocked = 0\) => \(v \? warmTotal\(v\) : serverLocked\)/.test(model));
  check("Home reads warmTotal; the nav reads the one layered number (rel21)", /warmTotal\(warm\)/.test(code("app/post/ui3/Home.tsx")) && /warmPathsTotal\(paths\.view\)/.test(code("app/post/ui3/Shell.tsx")));
  // My Network is part of Warm Paths (owner, 2026-12-11): its strip says the nav's one layered number (rel21).
  check("Warm Paths' strip reads the nav's one layered number", /paths=\{pathsNow\.view\?\.warm\?\.paths \?\? /.test(code("app/post/ui3/Network.tsx")));
  check("the import's answer reads warmPathCount", /warmPathCount\(useWarmShared\(\)\.data, paths\?\.lockedWays \?\? 0\)/.test(code("app/post/network/ConnectPanel.tsx")));
  check("an upload anywhere reads Warm Paths' list again (Home never stays 0)", /changed\.forEach\(\(f\) => f\(\)\)/.test(code("app/post/network/usePaths.ts")) && /onPathsChanged\(\(\) => void loadWarm\(true\)\)/.test(code("app/post/ui3/data.ts")));
  const warm = code("app/post/ui3/Warm.tsx");
  check("Warm Paths' bulk open: the limit is what the balance (or today's opens) allows", /Math\.floor\(Math\.max\(0, me\.credits \?\? 0\) \/ COMPANY_PRICE\)/.test(warm) && /const priced = cos\.filter\(\(i\) => !i\.c\.empty\);\s*const short = limit < priced\.length/.test(warm));
  check("past the limit the member picks, told 'Pick up to N'", /pickWords\(limit\)/.test(warm) && /export const pickWords = \(n: number\) => `Pick up to \$\{n\}\.`/.test(src("app/post/ui3/Warm.tsx")) && /disabled=\{!on && picked\.length >= limit\}/.test(warm));
  // The offer for a member with 25 credits and 23 companies: 8, at 24 credits, never 69.
  const limit = Math.floor(25 / COMPANY_PRICE);
  check("25 credits, 23 companies: the offer is 8 for 24 credits", limit === 8 && limit * COMPANY_PRICE === 24 && limit * COMPANY_PRICE <= 25);
  const bar = code("app/post/workbench/SelectionBar.tsx");
  check("the table's selection bar offers only what the member can open, with 'Pick up to N'", /const coOver = !capped && cos\.length > coAfford/.test(bar) && /`Pick up to \$\{coAfford\}\.`/.test(bar));
}

console.log("\n5. Opening a company: one confirm, one verb");
{
  check("the words: 'Open for 2 credits'", OPEN_FOR === `Open for ${COMPANY_PRICE} credits`);
  const tg = code("app/post/ui3/Targets.tsx");
  check("Companies' Free row says 'Open for 2 credits'", /\{freeCompanyNow\(c\.me\) \? "Open free" : OPEN_FOR\}/.test(tg) && /label=\{OPEN_FOR\}/.test(tg));
  const ui = code("app/post/ui.tsx");
  check("the question's button says the same words, 'Open for N credits'", /!x\.go && companyWhat\(x\.what\) \?/.test(ui) && /companyWhat = \(what: string\) => what === COMPANY_WHAT \|\| what === COMPANY_WHAT_NO_LINK;/.test(ui) && /Open for <span className="num">\{plural\(x\.cost, "credit"\)\}<\/span>/.test(ui));
  check("the question asks 'Open this company for N credits?'", /Open this company for \{plural\(x\.cost, "credit"\)\}\?/.test(ui));
  check("the pair (Free, fits) spends with no second popover on top of its own", /asked: true/.test(code("app/post/LockedPair.tsx")));
  check("the first-visit card on Free says 'Open for 2 credits' too", /\{freeOpen \? "Open your first company" : OPEN_FOR\}/.test(code("app/post/workbench/CompaniesWorkbench.tsx")));
}

console.log("\n6. Hiring now");
{
  // Hiring now (redesign, Dec 21, 2026): the row says the day as the mockups do ("Today", "Dec 18") from the posting day,
  // else the day Merlin first saw it (openSince); the drawer's dates line is the one rule (roleDateWords).
  check("Hiring now's dates read the one rule (roleDateWords in the drawer, openSince for the row)", /roleDateWords\(e\.posted, e\.opened/.test(code("lib/hiringNow.ts")) && /openSince\(e\)/.test(code("app/post/hiring/hireList.ts")));
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
