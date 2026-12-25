/**
 * The account area's quality bar (audit 2026-12, docs/QUALITY-BAR.md): Settings, Plan and billing,
 * Credits and usage, Agent access, the account menu and the sidebar, with Close hidden and features
 * "Coming soon" (lib/soon.ts). Pure parts of lib/billing/rules.ts and app/post/settings/model.ts,
 * then the source of the pages, since they draw in the browser. No seed, no server.
 *
 *   npx tsx scripts/test-account-bar.mts      exits 1 on any failure
 *
 * Covered:
 *   - the tier words: closeTierName, agentPlans, agentDoes follow Close hidden and proposals soon;
 *   - Signature's lead says "contract" while proposals is soon (secLead);
 *   - billing: no proposal pack card or "New proposals N of N left" while proposals is soon
 *     (aiPackShown, aiLeftShown), "Everything in the Pro column" for a Close member when Close is hidden,
 *     the Free card's note per plan;
 *   - Settings: the Plan section drops Close when hidden, Evidence on your card hides while evidence is
 *     soon, Your agents on Free is a locked callout with See Pro, Granola and Signature name the tier;
 *   - Agent access: the locked card names agentPlans(), the starters drop Call to proposal while soon;
 *   - Your seats asks Evidence Bank nothing while it is soon (no 403 in the console);
 *   - the meter says the count once when nothing is spent;
 *   - the Overview ledger opens with Starting credits when every line is on screen;
 *   - phone titles on Plan and billing, Credits and usage, Agent access;
 *   - the account menu has Plan and billing; the compact nav reaches 1080px tall screens;
 *   - Close your account speaks as Merlin, never "we";
 *   - the import picker's lede, owner wording 2026-12-04.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { setPlanShow } from "../lib/soon.ts";
import { agentDoes, agentPlans, closeTierName, PRICES, PACK_BUTTON, TIER_NAME } from "../lib/billing/rules.ts";
import { planCards } from "../lib/billing/compare.ts";
import { secLead, SEC_LEAD } from "../app/post/settings/model.ts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 400)}`}`);
};
const src = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

// Tier words.
setPlanShow({ closeHidden: true, soon: ["proposals", "evidence"] });
check("closeTierName is Pro while Close is hidden", closeTierName() === "Pro", closeTierName());
check("agentPlans is Pro while Close is hidden", agentPlans() === "Pro", agentPlans());
check("agentDoes says outreach while proposals is soon", /drafts outreach/.test(agentDoes()) && !/proposal/.test(agentDoes()), agentDoes());
check("Signature lead says contract while proposals is soon", /send a contract signed/.test(secLead("sig", true)) && !/proposal/.test(secLead("sig", true)), secLead("sig", true));
check("other leads unchanged while soon", secLead("profile", true) === SEC_LEAD.profile);
setPlanShow({ closeHidden: false, soon: [] });
check("closeTierName is Close when shown", closeTierName() === TIER_NAME.close, closeTierName());
check("agentPlans names both when Close shows", agentPlans() === `${TIER_NAME.pro} and ${TIER_NAME.close}`, agentPlans());
check("agentDoes says proposals when live", /drafts proposals/.test(agentDoes()), agentDoes());
check("Signature lead keeps proposal when live", secLead("sig", false) === SEC_LEAD.sig && /proposal/.test(SEC_LEAD.sig));
check("pack price from the rules", PRICES.aiPack === 15 && /\$15/.test(PACK_BUTTON), PACK_BUTTON);

// Billing.
const billing = src("app/post/Billing.tsx");
check("aiPackShown gates on proposals soon", /export const aiPackShown = [^\n]*soon\.includes\("proposals"\)/.test(billing));
check("aiLeftShown gates on proposals soon", /export const aiLeftShown = [^\n]*soon\.includes\("proposals"\)/.test(billing));
check("the pack line and card use aiPackShown", /if \(!aiPackShown\(plan\)\) return null;/.test(billing) && /\{aiPackShown\(plan\) && \(/.test(billing));
check("the usage card uses aiLeftShown", /ai && aiLeftShown\(plan\) && <AiUsageCard/.test(billing));
// Since the Ultra decision (Dec 12) the compare table keeps the top column while it isn't on sale, marked Coming soon
// (planCards), so a member still paying for it reads their own column by its name.
const hiddenCards = planCards({ closeHidden: true, soon: [] });
check("yourColumn names the member's own column, which the table keeps (Coming soon) while Close is hidden", /export const yourColumn = \(plan: PlanView\) => paidName\(plan\.tier\)/.test(billing) && /cards\.map\(\(p\) =>/.test(billing.slice(billing.indexOf("export function CompareTable"))) && hiddenCards.some((c) => c.key === "close" && c.soon && c.name === TIER_NAME.close));
check("no 'Where a plan ends'", !/Where a plan ends/.test(billing));
check("Free card note per plan", /Where you land when the trial ends, with no card/.test(billing) && /Where you land if you cancel/.test(billing));
const cu = src("app/post/credits/CreditsUsage.tsx");
check("Row by row uses yourColumn", /Everything in the \$\{yourColumn\(plan\)\} column is yours/.test(cu) && !/Everything in the \$\{planName\(plan\)\} column/.test(cu));
check("By kind's New proposals gated", /aiLeftShown\(plan\)/.test(cu));
check("phone titles on billing and credits", /\{\(phone \|\| !!c\.me\.ui3\) && <h1 className="cnu-h1">Plan and billing<\/h1>\}/.test(cu) && /\{\(phone \|\| !!c\.me\.ui3\) && <h1 className="cnu-h1">Credits and usage<\/h1>\}/.test(cu));
check("Overview ledger opens with the starting balance when every line shows", /\(\(tab === "overview" \|\| \(filter === "all" && !q\.trim\(\)\)\) &&\s*cut\.length === shownLines\.length\)/.test(cu));

// Meter.
const meter = src("app/post/credits/Meter.tsx");
check("meter: nothing spent says the count once", /export const noneSpent = /.test(meter) && /if \(noneSpent\(m\)\) return next/.test(meter));

// Settings.
const set = src("app/post/settings/SettingsPage.tsx");
check("Plan section: Close shows as Coming soon (no price) when hidden, and the trial reads as Pro", /planCards\(undefined, !!me\.visitors\)/.test(set) && /x\.soon \? null/.test(set) && /p\.name === "trial" \? \(closeHidden\(\) \? "pro" : "close"\)/.test(set) && hiddenCards.find((c) => c.key === "close")?.soon === true);
check("Evidence on your card hides while soon", /evidenceSoon/.test(set));
check("Your agents on Free is locked with See Pro", /data-agents-locked/.test(set) && /openPlans\("claude"\)/.test(set));
check("Settings uses the tier helpers", /closeTierName\(\)/.test(set) && /agentPlans\(\)/.test(set) && /secLead\(sec,/.test(set));
check("Signature never says Part of Close outright", !/Part of Close/.test(set));
const conn = src("app/post/settings/Connections.tsx");
check("Granola names the tier through closeTierName", /closeTierName\(\)/.test(conn) && /"Pro, yours on the trial"/.test(conn));
const close = src("app/post/Settings.tsx");
check("Close your account speaks as Merlin", /the link Merlin emails you, or by writing to support/.test(close) && !/we email you/.test(close));

// Agent access.
const ag = src("app/post/agent/AgentAccess.tsx");
// The card rule (messaging audit 2026-12-06): label, headline, one short line naming the plans, the button.
check("locked card names agentPlans()", /<h2 id="ag-locked">Use Merlin from Claude or your own assistant<\/h2>/.test(ag) && /On \{agentPlans\(\)\}\. Connecting costs no credits\./.test(ag));
check("Agent access has its title on a phone, and in the new design (UX-21)", /c\.phone \|\| u3 \? <h1 className=\{c\.phone \? "ag-h1" : "ag-h1 lt-title"\}>Agent access<\/h1> : null/.test(ag) && (ag.match(/\{title\}/g) ?? []).length === 3);
const css = src("app/post/agent/agent.css");
check("locked card paragraph does not grow", /\.ag-pad > \.ag-sub-block \{[^}]*flex: ?none/.test(css));
const st = src("app/post/agent/AgentStart.tsx");
check("starters drop Call to proposal while soon and count what is left", /call-to-proposal/.test(st) && /WORDS\[list\.length\]/.test(st));

// Your seats.
const se = src("app/post/evidence/SeatEvidence.tsx");
check("Your seats asks Evidence Bank nothing while soon", /seatEvidenceOn = [^\n]*!planShow\(\)\.soon\.includes\("evidence"\)/.test(se));

// Shell.
const tp = src("app/post/TradingPost.tsx");
check("account menu has Plan and billing", /label: "Plan and billing", hint: planName\(me\.plan\)/.test(tp));
const shell = src("app/post/ui3/shell.css");
check("compact nav up to 1080px tall", /@media \(min-height: 901px\) and \(max-height: 1080px\) \{ \.ui3 (a)?\.m-brand[^\n]*\.m-nav-item \{ height: 35px; \}/.test(shell));

// Owner wording.
const imp = src("app/post/ui3/ImportPicker.tsx");
check("import picker lede in the owner's words", /\{lede \?\? "Merlin shows how to use your network to get connected to companies\."\}<\/p>/.test(imp));

// Copy rules on the files this audit touched.
for (const f of ["app/post/Billing.tsx", "app/post/credits/CreditsUsage.tsx", "app/post/settings/SettingsPage.tsx", "app/post/agent/AgentAccess.tsx", "app/post/agent/AgentStart.tsx", "app/post/credits/Meter.tsx", "lib/billing/rules.ts"]) {
  check(`no em dash in ${f}`, !src(f).includes("—"));
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
