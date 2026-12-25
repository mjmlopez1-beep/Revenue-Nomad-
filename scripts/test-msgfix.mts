/**
 * The messaging audit's fixes (2026-12-06), without a server, on made-up members only:
 *
 *   1. The trial at its daily cap never quotes a charge the server would refuse: rows, dialogs, Home and Crystal Ball
 *      say "More open tomorrow", and the spend paths stop before asking.
 *   2. One plan-aware price (app/post/price.ts): nothing free on the member's plan reads "1 credit".
 *   3. One Getting started journey, in CLAUDE.md's order, with one list and one count.
 *   4. Crystal Ball speaks one scale ("Likely: High / Medium / Low"), and the nav count is the page's count.
 *   6. Hiring now's empty state, Find's notes and the weekly email never contradict themselves.
 *   7. Role dates: "Posted" only from the posting's own day, "Seen by Merlin" otherwise; "New" under 14 days.
 *   9. The landing wordmark never takes the footer's clicks.
 *
 *   npx tsx scripts/test-msgfix.mts
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { planPrice, companyOpensNow, type PriceMe } from "../app/post/price";
import { CAPPED_SHORT, PRICE_SAY, cappedCount } from "../lib/priceWords";
import { TRIAL_OPENS_DAILY, TRIAL_OPENS_USED } from "../lib/tableFields";
import { crystalButton, rowOpensFree } from "../app/post/todayModel";
import { journeyCard, journeyCount, journeySteps, type JourneyMe } from "../app/post/journey";
import { STRENGTH_WORD, likelyWord } from "../lib/radar/types";
import { emptyWords, showingWords } from "../app/post/hiring/hireList";
import { isNewRole, roleAgoWords, roleDateWords, NEW_ROLE_DAYS } from "../lib/roleDates";
import { roleNoun } from "../lib/radar/present";
import { postedWords } from "../lib/moves";
import { renderDigest } from "../lib/digest";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 400)}`}`);
};

// Made-up members, by plan.
const trialOpen: PriceMe = { plan: { name: "trial" } as never, proOpens: { left: 12, of: TRIAL_OPENS_DAILY }, crystal: "all" };
const trialCapped: PriceMe = { plan: { name: "trial" } as never, proOpens: { left: 0, of: TRIAL_OPENS_DAILY }, crystal: "all" };
const pro: PriceMe = { plan: { name: "pro" } as never, openAll: true };
const free: PriceMe = { plan: { name: "free" } as never, freeCompany: false, unlocksLeft: 5 };

console.log("1. The trial at its daily cap");
{
  const p = planPrice(trialCapped, "company");
  check("a company at the cap: no price, capped, 'More open tomorrow'", p.capped && p.credits === 0 && p.tag === CAPPED_SHORT && !/credit/i.test(p.tag), p);
  check("a fact at a closed company at the cap: capped too, never '1 credit'", planPrice(trialCapped, "fact", { companyOpen: false }).capped && !/credit/i.test(planPrice(trialCapped, "fact", { companyOpen: false }).tag));
  check("a fact at a company already open stays free at the cap", planPrice(trialCapped, "fact").free);
  check("below the cap a company opens free on the trial", planPrice(trialOpen, "company").free && planPrice(trialOpen, "company").credits === 0);
  check("companyOpensNow: false at the cap, true below it", !companyOpensNow(trialCapped) && companyOpensNow(trialOpen));
  check("Crystal Ball's button at the cap says 'More open tomorrow', no spend", crystalButton({ crystal: "all", credits: 25, proOpens: { left: 0, of: 40 } } as never)?.label === CAPPED_SHORT);
  check("a Crystal Ball row at the cap does not open free", !rowOpensFree({ crystal: "all", proOpens: { left: 0, of: 40 } }) && rowOpensFree({ crystal: "all", proOpens: { left: 3, of: 40 } }));
  check("the cap in a count is the one answer (P12)", cappedCount(40) === "Today's 40 free opens are used. More open tomorrow.");
  check("the server's refusal says the same thing (P12)", TRIAL_OPENS_USED.startsWith(PRICE_SAY.capped) && /nothing|More open tomorrow/i.test(TRIAL_OPENS_USED), TRIAL_OPENS_USED);
  const tp = src("app/post/TradingPost.tsx");
  check("unlock and unlockMany stop at the cap and tell it before any spend dialog", /if \(opensCompany\(t\) && !companyOpensNow\(me, \{ empty \}\)\) return \(await tellCapped\(\), false\);/.test(tp) && /!companyOpensNow\(me, \{ empty: nothingAt\(t\.id\) \}\)\)\) return \(await tellCapped\(\), false\);/.test(tp));
  const ui = src("app/post/ui.tsx");
  check("the cap dialog never quotes a price", /export const tellCapped = \(\) => askSpend\(\{ cost: 0/.test(ui));
  // Changed (the daily loop, owner Dec 21, 2026): the cap is said on the pick itself.
  const home = src("app/post/ui3/HomeLoop.tsx");
  check("Home's pick at the cap says the cap, never 'Open it free'", /p\.can === "capped" \?[\s\S]{0,160}disabled/.test(home) && /\{CAPPED_SHORT\}/.test(home) && /capped \? "capped"/.test(src("lib/dayList.ts")));
}

console.log("\n2. One plan-aware price");
{
  for (const what of ["company", "fact", "person", "rate", "holder"] as const) {
    const p = planPrice(pro, what);
    check(`Pro: ${what} is free, never "credit"`, p.free && p.credits === 0 && !/credit/i.test(p.tag), p);
  }
  for (const what of ["fact", "person", "rate"] as const) {
    const p = planPrice(trialOpen, what);
    check(`trial: a ${what} at an open company is free`, p.free && !/credit/i.test(p.tag), p);
  }
  check("contact (email or phone) is 3 credits on every plan", [pro, trialOpen, free].every((m) => planPrice(m, "contact").credits === 3));
  check("Free: a fact at an open company came with it, 0 credits", planPrice(free, "fact").credits === 0 && planPrice(free, "fact").tag === "Open with the company");
  check("Free: a company is 3 credits", planPrice(free, "company").credits === 3);
  check("Free: a fact at a closed company names the company first", /Opens with the company \(3 credits\)/.test(planPrice(free, "fact", { companyOpen: false }).tag));
  check("People, Rates and Credits read the plan-aware price", /planPrice\(/.test(src("app/post/people/People.tsx")) && /planPrice\(/.test(src("app/post/rates/RatesPage.tsx")) && /planPrice\(/.test(src("app/post/credits/CreditsUsage.tsx")));
  check("the twelve price sentences P1 to P12 are one set", Object.keys(PRICE_SAY).length === 12);
}

console.log("\n3. One Getting started journey");
{
  const me = { started: { note: false, network: false }, added: 0, invited: 0 } as unknown as JourneyMe;
  const j = journeySteps(me);
  const keys = j.steps.map((s) => s.key);
  // One path (owner, Dec 21, 2026): set-up's three, Connect Slack, then CLAUDE.md's seven in order.
  const order = ["start", "work", "check", "slack", "network", "invite", "explore", "pipeline", "unlock", "draft", "sent"];
  check("the steps follow CLAUDE.md's order, after set-up and Connect Slack", keys.every((k, i) => i === 0 || order.indexOf(k) > order.indexOf(keys[i - 1])) && keys[0] === "start" && keys[4] === "network", keys);
  const card = journeyCard(j);
  check("one list and one count: the card is the journey", card.steps.length === j.of && card.of === j.of && card.done === j.done && journeyCount(card) === `${j.done} of ${j.of} done`);
  check("enrich (beside the path) carries 'Earns credits', and invite its 10 credits", card.extras.find((s) => s.key === "enrich")?.pill === "Earns credits" && card.steps.find((s) => s.key === "invite")?.pill === "Earns 10 credits");
  for (const f of ["app/post/Home2.tsx", "app/post/shell/GettingStarted.tsx", "app/post/shell/Rail.tsx", "app/post/settings/SettingsPage.tsx", "app/onboard/AutoSetup.tsx"])
    check(`${f} reads the journey, never the old six steps`, !/\bsixSteps\(/.test(src(f)) && !/\bsix steps\b/i.test(src(f)));
}

console.log("\n4. Crystal Ball's one scale");
{
  check("the scale is High / Medium / Low", JSON.stringify(Object.values(STRENGTH_WORD)) === JSON.stringify(["High", "Medium", "Low"]));
  check("'Likely: High'", likelyWord("High") === "Likely: High" && likelyWord("Low") === "Likely: Low");
  // "Strong" stays a relationship word (app/ui/system.tsx Strength) and a signal's internal weight; never a likelihood shown.
  for (const f of ["lib/radar/format.ts", "app/post/ui3/signalWords.ts"]) check(`${f}: no "Strong", "Building" or "Early" as a likelihood word`, !/["'`](Strong|Building|Early)["'`]/.test(src(f)));
  check("Crystal Ball's signal chip says the band's word (High / Medium / Low)", /\{x\.band \? STRENGTH_WORD\[x\.band\] : x\.weight\}/.test(src("app/post/crystal/CrystalBall.tsx")));
  check("the nav count is the page's own count (the default range's companies new this week)", /radarN: \(radarListed \?\? today\.data\?\.fresh\) \|\| null/.test(src("app/post/TradingPost.tsx")) && /fresh = ranged \? freshCount\(ranged\.rows/.test(src("lib/today.ts")) && /setRadarListed\(freshCount\(/.test(src("app/post/Radar.tsx")));
}

console.log("\n6. Empty states that agree with themselves");
{
  // Hiring now (redesign, Dec 21, 2026): the foot is "Showing 50 of N" only with rows on screen; the empty card says the rest.
  check("Hiring now never says the first scan runs this week", !/first scan runs this week/.test(src("app/post/hiring/HiringNow.tsx") + src("app/post/hiring/hireList.ts")));
  check("the foot says nothing when filtered to zero (the empty list says it)", /\{ans && rows\.length > 0 && \(\s*<div className=\{`hn2-foot/.test(src("app/post/hiring/HiringNow.tsx")) && showingWords(50, 412) === "Showing 50 of 412");
  check("the empty list offers to clear filters in words", /\S/.test(emptyWords({ q: "", fns: ["Sales"], chips: ["fresh"] })) && />\s*Clear filters\s*</.test(src("app/post/hiring/HiringNow.tsx")));
  const base = { name: "Robin Vale", email: "robin@example.com", function: "Sales", newRolesMine: 0, newRolesMineHidden: 0, byFunction: [], closedRoles: 0, seatFactsMissing: 0, credits: 25, appUrl: "https://post.example.com", unsubscribeUrl: "https://post.example.com/u", rolesUrl: "https://post.example.com/?v=hiring", roles: [] };
  const quiet = renderDigest({ ...base, newRoles: 0 } as never);
  check("the weekly email with no new roles never says 'See this week's roles'", !/See this week's roles/.test(quiet.html + quiet.text), quiet.subject);
  const busy = renderDigest({ ...base, newRoles: 3, newRolesMine: 2, byFunction: [{ function: "Sales", n: 2 }], roles: [{ title: "Fractional VP Sales", function: "Sales", industry: "SaaS", employees: "51-200", region: "Texas, US", listed: "2026-12-02", posted: "2026-11-20", url: "https://post.example.com/r" }] } as never);
  check("with new roles it does", /See this week's roles/.test(busy.text));
  check("the email names the posting day only, never both dates", /Posted Nov 20/.test(busy.text) && !/first seen by Merlin/.test(busy.text + busy.html), busy.text.slice(0, 600));
}

console.log("\n7. Role dates");
{
  const fmt = (d: string) => d.slice(5, 10);
  check("both known: 'Posted X' only, never mixed", roleDateWords("2026-10-22", "2026-12-02", fmt) === "Posted 10-22");
  check("posted only: 'Posted X'", roleDateWords("2026-10-22", null, fmt) === "Posted 10-22");
  check("same day: 'Posted X' once", roleDateWords("2026-12-02", "2026-12-02T09:00:00Z", fmt) === "Posted 12-02");
  check("first seen only: 'Seen by Merlin Y', never 'Posted'", roleDateWords(null, "2026-12-02", fmt) === "Seen by Merlin 12-02");
  const now = Date.parse("2026-12-06T12:00:00Z");
  check("relative: 'Posted 3 days ago' from the posting, 'Seen by Merlin 3 days ago' without one", roleAgoWords("2026-12-03", null, now) === "Posted 3 days ago" && roleAgoWords(null, "2026-12-03", now) === "Seen by Merlin 3 days ago");
  check("Moves: a first-seen day never reads 'Posted'", postedWords("2026-12-03", now, false) === "Seen by Merlin 3 days ago" && postedWords("2026-12-03", now) === "Posted 3 days ago");
  check(`"New" only under ${NEW_ROLE_DAYS} days`, isNewRole("2026-12-01", null, now) && !isNewRole("2026-10-22", "2026-12-02", now));
  check("Crystal Ball: an old posting is an 'Open role', a fresh one a 'New open role'", roleNoun({ happened: "2026-10-22" }, now) === "Open role" && roleNoun({ happened: "2026-12-01" }, now) === "New open role");
  check("the role dates show as text, not only in a tooltip", !/Open since/.test(src("app/post/RoleDate.tsx").replace(/\/\*[\s\S]*?\*\//g, "")) && /roleDateWords\(/.test(src("app/post/RoleDate.tsx")));
}

console.log("\n9. The landing wordmark");
{
  const css = src("app/landing/skin/skin.css");
  const rule = /\.mk-wordmark\s*\{[^}]*\}/.exec(css)?.[0] ?? "";
  check(".mk-wordmark has pointer-events: none", /pointer-events:\s*none/.test(rule), rule);
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
