/**
 * The copy guard: member-facing words follow the house rules. It reads the source (no server):
 * the strings and JSX text in the app's pages, onboarding, the landing page, the emails and the
 * public pages, with comments taken out, and checks:
 *
 *   1. no em dash anywhere a member reads (regular expressions that match one are skipped);
 *   2. no "AI" in the app's own words (the public disclosure pages may say "AI model"; a function
 *      named "AI GTM" and an industry "Deep Tech / AI" are names, not copy), and none of the
 *      tired words (leverage, seamless, unlock the power, elevate, supercharge, game-changer, delve);
 *   3. "Claude" and "Clay" only where a member connects or uses their own Claude or Clay (the connector's and Settings'
 *      surfaces): the Evidence Bank, Home, the company page and the seat pages say Merlin;
 *   4. "Revenue Nomad" in the app only as a source's name or the network members published on,
 *      never as who is speaking ("Merlin" is);
 *   5. LinkedIn never named on the public pages (Privacy, Terms, the data page, Remove my name, the
 *      landing page): the member's own export is "a connections file you upload".
 *   8. one plain sentence in a headline, card line, toast or email line, never a short sentence and a twist
 *      (scripts/copyRules.mts TWO_BEAT; the lines allowed to keep two sentences are named here).
 *   9. no promise of picks, posts or emails every day.
 *
 *   npx tsx scripts/test-copy.mts
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { AI_NAMES, NOT_NETWORK_WORDS, TIRED, TWO_BEAT, WE } from "./copyRules.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n     ${JSON.stringify(detail).slice(0, 1500)}`}`);
}

const walk = (p: string): string[] => {
  const abs = path.join(ROOT, p);
  if (!statSync(abs).isDirectory()) return [p];
  return readdirSync(abs).flatMap((f) => walk(path.join(p, f)));
};
const files = (...roots: string[]) => roots.flatMap(walk).filter((f) => /\.(tsx?|mts)$/.test(f) && !/\.d\.ts$/.test(f));

/** Comments out, line numbers kept. */
function code(src: string): string[] {
  const s = src.replace(/\/\*[\s\S]*?\*\//g, (m) => "\n".repeat(m.split("\n").length - 1)).replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  return s.split("\n").map((l) => l.replace(/(^|[\s;,(])\/\/.*$/, "$1"));
}
const STR = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
/** The words on a line a member can read: its string literals and JSX text. */
function words(line: string): string[] {
  const out = [...line.matchAll(STR)].map((m) => m[0].slice(1, -1));
  for (const m of line.matchAll(/>([^<>{}]+)</g)) out.push(m[1]);
  // A line of JSX text on its own (no code on it).
  const t = line.trim();
  if (t && !/[=;(){}<>[\]]/.test(t) && /^[A-Z][a-z]/.test(t) && / /.test(t)) out.push(t);
  return out;
}
/** A line that builds a regular expression or a character table (it may name a dash to match it). */
const REGEXY = /RegExp|\.replace\(|\.split\(|\.test\(|\.match\(|\.exec\(|matchAll|\/\[|ndash|mdash|"—":/;

type Hit = string;
function scan(fs: string[], bad: RegExp, keep: (w: string, f: string, line: string) => boolean = () => false, skipLine: (l: string) => boolean = () => false): Hit[] {
  const hits: Hit[] = [];
  for (const f of fs) {
    const lines = code(readFileSync(path.join(ROOT, f), "utf8"));
    lines.forEach((l, i) => {
      if (skipLine(l)) return;
      for (const w of words(l)) if (bad.test(w) && !keep(w, f, l)) hits.push(`${f}:${i + 1}: ${w.trim().slice(0, 140)}`);
    });
  }
  return hits;
}

/** Member-facing source: the app's pages and onboarding, the landing page, the emails and the plan words. Admin pages are the owner's. */
const APP = files("app/post", "app/onboard").filter((f) => !/\/Admin[A-Za-z]*\.tsx$/.test(f));
const LANDING = files("app/landing");
const PUBLIC = [...files("app/privacy", "app/terms", "app/data", "app/legal", "app/remove", "app/connector"), "app/not-found.tsx", "app/error.tsx", "app/global-error.tsx"];
const MAIL = [
  "lib/email.ts",
  "lib/signin.ts",
  "lib/messages.ts",
  "lib/messagesAi.ts",
  "lib/messagesDraft.ts",
  "lib/documents/emails.ts",
  "lib/proposals/emails.ts",
  "lib/close/alerts.ts",
  "lib/billing/rules.ts",
  "lib/billing/compare.ts",
  "lib/proposals/aiUsage.ts",
  "lib/tableFields.ts",
];
// Every step a member takes in another app (Claude's and ChatGPT's connectors among them), read by the pages above.
const STEPS = ["lib/externalSteps.ts"];
// Keepsakes' names, tooltips and the bell's line (lib/keepsakes/catalog.ts), read by the shelves and the tick.
const KEEP = ["lib/keepsakes/catalog.ts"];
// The Revenue Nomad link's card and review words (lib/rnlink/model.ts RN_WORDS and its lines).
const RNLINK = ["lib/rnlink/model.ts"];
// Every sentence of Money (owner, 2026-12-24): its headline, cards, forms, refusals and the note it writes.
const MONEY = ["lib/moneyWords.ts", "lib/moneyPage.ts", "lib/moneyPlan.ts", "lib/moneyBook.ts", "lib/moneySow/words.ts"];
const MEMBER = [...APP, ...LANDING, ...MAIL, ...STEPS, ...KEEP, ...RNLINK, ...MONEY];

console.log("\n1. No em dash where a member reads");
const dash = scan([...MEMBER, ...PUBLIC], /—/, () => false, (l) => REGEXY.test(l));
check("no em dash in member-facing strings", dash.length === 0, dash);

console.log("\n2. No AI words in the app's own copy");
const NAMES = AI_NAMES;
const ai = scan(MEMBER, /\bAI\b/, (w) => !/\bAI\b/.test(w.replace(NAMES, "")));
check('no "AI" in member-facing copy (the public disclosure pages may say "AI model")', ai.length === 0, ai);
const tired = scan([...MEMBER, ...PUBLIC], TIRED);
check("no tired words (leverage, seamless, unlock the power, elevate, supercharge, game-changer, delve)", tired.length === 0, tired);

console.log("\n3. Claude only where a member connects their own");
// Where a member connects or uses their own Claude: the connector's pages, Agent access, the voice and
// network prompts for their own Claude, Build this for me, the call workflow's Open in Claude, and the plans' row.
const CLAUDE_OK = new Set([
  // The weekly pulse (RN_PULSE): how a member has their own Claude or ChatGPT write the week, with the way to connect it.
  "app/post/ui3/work/evidence/pulse/PulseArea.tsx",
  // Case studies: "Build with Claude or ChatGPT" is one of its two approved ways in (RN_CASES, owner, 2026-12-28).
  "app/post/ui3/work/evidence/cases/Bank.tsx",
  "app/post/ui3/work/evidence/bank2/None.tsx", // Evidence Bank's start page with its results (RN_EVBANK): the same ways in
  // Home map card's Find more: where a member connects their own Claude or ChatGPT, or asks it to save the fractionals they know.
  "app/post/ui3/FindMore.tsx",
  "app/post/UseInClaude.tsx",
  // Set-up's "Build your ideal client": connect Claude or ChatGPT and it drafts the set-up (owner, 2026-12-03).
  "app/onboard/AutoSetup.tsx",
  // Its screens (owner, Dec 21, 2026, mockups C1 to C3): Ask Claude or ChatGPT (copy a prompt, paste the answer), or connect it.
  "app/onboard/AskApp.tsx",
  "app/onboard/connectApps.ts",
  // "Connect your network to see who you know here" on a company: Google, the LinkedIn file, or their own Claude or ChatGPT (owner beta, 2026-12-03).
  "app/post/ui3/ImportPicker.tsx",
  "app/post/Integrations.tsx",
  "app/post/ConnectedApps.tsx",
  "app/post/agent/AgentAccess.tsx",
  "app/post/agent/AgentStart.tsx",
  "app/post/agent/AgentFree.tsx",
  "app/post/Voice.tsx",
  "app/post/network/Network.tsx",
  "app/post/evidence/BuildForMe.tsx",
  "app/post/evidence/evidenceModel.ts",
  "app/post/alerts/Workflows.tsx",
  "app/post/Billing.tsx",
  "app/post/settings/Connections.tsx",
  "app/post/settings/SettingsPage.tsx",
  "app/post/settings/model.ts",
  // The shorter set-up's "Claude or ChatGPT" (owner, Dec 30, 2026, drawing A): the way in set-up already had.
  "app/onboard/Setup3.tsx",
  // Settings › Connections: Claude's and ChatGPT's own cards, their steps and what to ask once connected (owner beta, 2026-12-04).
  "app/post/settings/AppConnect.tsx",
  "app/post/agent/kinds.ts",
  // The steps in other apps (owner, 2026-12-05): Claude's custom connector, Claude Code, shown only on the connect surfaces above.
  "lib/externalSteps.ts",
  // Money's start: "Ask Claude or ChatGPT" for the SOWs that are there already (owner, 2026-12-24).
  "lib/moneyWords.ts",
  // Warm paths, Go deeper: the member asks their own Claude or ChatGPT who they know, and keeps the right ones (owner, 2026-12-22).
  "app/post/ui3/warm2/Deeper.tsx",
  // Who's looking: a member whose website is connected to their own Claude or ChatGPT has it add Merlin's line (owner, 2026-12-28).
  "app/post/ui3/look2/SiteSteps.tsx",
  // The same website, a screen a step (RN_LOOK_SITE): "Ask Claude" and "Ask ChatGPT" open the member's own app with the request in it.
  "app/post/ui3/look2/site/SiteFlow.tsx",
  // Money: "Ask Claude or ChatGPT" is one of its three approved ways in: the member's own app finds their SOWs and sends the
  // clients here to be checked, where each one says which app it came from (RN_MONEY, owner, 2026-12-24).
  "app/post/ui3/work/money/Start.tsx",
  "app/post/ui3/work/money/Sow.tsx",
  "app/post/ui3/work/money/bi/Build.tsx",
  // Money's start page opens the same way in, with RN_MONEY_BUILD (owner, Dec 31, 2026).
  "app/post/ui3/work/money/bi/Begin.tsx",
  "app/landing/faq.ts",
  "app/landing/WorksWith.tsx",
  "app/landing/Features.tsx",
  "lib/billing/compare.ts",
]);
const claude = scan(MEMBER, /\bClaude\b/, (_w, f) => CLAUDE_OK.has(f));
check('"Claude" only on the surfaces where a member connects their own Claude', claude.length === 0, claude);
// Clay: the member's own Clay is connected in Settings and Integrations, used from its own button (app/post/clay) and set
// up as a workflow's email step. Everywhere else (the company page's lead line, Fractionals, Home) the words are Merlin's.
const CLAY_OK = new Set([
  "app/post/clay/Clay.tsx",
  // The person view and the drafted note: where a member uses their own Clay on one person (Enrich with Clay, what it found).
  "app/post/ui3/PersonCard.tsx",
  "app/post/ui3/personModel.ts",
  // Add them's confirm sheet: what the member's own Clay found for the person stays private, said in place (addConfirmModel.ts).
  "app/post/ui3/addConfirmModel.ts",
  "app/post/MoveNote.tsx",
  "app/post/NoEmail.tsx",
  "app/post/recipientModel.ts",
  "app/post/clayClient.ts",
  "app/post/Integrations.tsx",
  "app/post/settings/Connections.tsx",
  "app/post/settings/SettingsPage.tsx",
  "app/post/settings/at.ts",
  "app/post/settings/ClayConnRow.tsx",
  "app/post/ui3/work/workflows/WorkflowsPage.tsx",
  "app/post/ui3/work/workflows/plan.ts",
]);
// An import path ("../clay/Clay") and a record's stored source "Clay" (lib/tableFields.ts SOURCES, shown through SOURCE_LABEL
// as "Revenue Nomad research") are not words a member reads.
const clay = scan(MEMBER, /\bClay\b/, (w, f, line) => CLAY_OK.has(f) || /^\.{0,2}\/?(\.\.\/)*clay\/Clay$/.test(w) || /^Clay: "/.test(w.trim()) || (f === "lib/tableFields.ts" && w === "Clay" && /^export const SOURCES = /.test(line.trim())));
check('"Clay" only on the surfaces where a member connects or uses their own Clay', clay.length === 0, clay);
check('the Evidence Bank says Merlin builds case studies from your email, not Claude', /Merlin can look through your email/.test(readFileSync(path.join(ROOT, "app/post/ui3/work/evidence/EvidencePage.tsx"), "utf8")) && /Merlin can look through your email/.test(readFileSync(path.join(ROOT, "app/post/evidence/Evidence.tsx"), "utf8")));

console.log('\n4. "Merlin" speaks in the app, not "Revenue Nomad" or "we"');
// Allowed: the member's own invite text ("Merlin from Revenue Nomad") and a member of the directory. A fact's source is
// "Merlin's own research", and set-up names "your fractional directory profile" (fresh-eyes cross-brand): one brand inside the app.
// Set-up's "Use your Revenue Nomad profile" names the network a member published on (messaging audit 2026-12-06, M29:
// a new member did not know "fractional directory profile"; 4 of 5 said "my Revenue Nomad profile").
// The Revenue Nomad link (lib/rnlink, owner 2026-12-18) names the network as the source of what a member brings in: its card's
// tab, "Linked to Revenue Nomad", the member's own badge ("Revenue Nomad Elite"), what came "from Revenue Nomad", and the
// admin tile "Revenue Nomad link". Merlin still speaks.
// "Show my Revenue Nomad reviews" (their Proof page, lib/proof) and "Use my Revenue Nomad reviews" (the two-page case studies, lib/evidence/fromRn.ts) names where the member's reviews are.
const RN_OK = /Merlin from Revenue Nomad|Revenue Nomad member|Revenue Nomad profile|^Revenue Nomad$|Linked to Revenue Nomad|^Revenue Nomad \$\{|(?:from|on) Revenue Nomad\b|Revenue Nomad link|^Use my Revenue Nomad reviews$|^No Revenue Nomad profile uses this email$|^Show my Revenue Nomad reviews$/;
const rn = scan([...APP, ...RNLINK], /Revenue Nomad/, (w) => RN_OK.test(w));
check('"Revenue Nomad" in the app only as a source or the network members published on', rn.length === 0, rn);
// Merlin's own system lines never say "we": "We couldn't reach Merlin", "We'll email you", "Tell us".
const we = scan([...APP, ...MAIL], WE);
check("no \"we\" or \"us\" in Merlin's own system lines", we.length === 0, we);
// The public audit (2026-12-04): the landing page, sign-up, sign-in and the public forms (Remove my name, a claim link,
// Check a copy) speak as Merlin too, in JSX text as well ("we&apos;ll"). The legal pages (Terms, Privacy) keep "we": there
// it is defined as Revenue Nomad, the company that makes the promises.
const WE_PUBLIC = /\bwe(?:['’]|&apos;)(?:ll|re|ve|d)\b|\bwe (?:sent|send|found|check|couldn|have|never)\b|\btell us\b|\bfrom us\b|\bto us\b|\basked us\b|\bwe can\b/i;
// Whole lines with their tags and {code} taken out, so a sentence of JSX text that starts or ends at a tag is read too.
const wePublic: Hit[] = [];
for (const f of [...LANDING, ...files("app/remove", "app/claim", "app/check", "app/connector"), "app/not-found.tsx"])
  code(readFileSync(path.join(ROOT, f), "utf8")).forEach((l, i) => {
    const t = l.replace(/<[^<>]*>/g, " ").replace(/\{[^{}]*\}/g, " ");
    if (WE_PUBLIC.test(t)) wePublic.push(`${f}:${i + 1}: ${t.trim().slice(0, 140)}`);
  });
check("no \"we\" or \"us\" on the landing page, sign-up, sign-in or the public forms", wePublic.length === 0, wePublic);

// The owner's wording (2026-12-04): the prompt to bring in who you know is "Connect your network" everywhere.
const contacts = scan([...MEMBER, ...PUBLIC], NOT_NETWORK_WORDS);
check('"Connect your network", never "Connect your contacts"', contacts.length === 0, contacts);

console.log("\n5. LinkedIn never named on the public pages");
const li = scan([...PUBLIC, ...LANDING], /LinkedIn/);
check("no LinkedIn on Privacy, Terms, the data page, Remove my name or the landing page", li.length === 0, li);
const privacy = readFileSync(path.join(ROOT, "app/privacy/Privacy.tsx"), "utf8");
check('Privacy says "a connections file you upload"', /a connections file you upload/.test(privacy));
check("Privacy has no dated claim about export files", !/Files from (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}/.test(privacy));

console.log("\n6. The rewrites hold");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
check("the data page's title and the footer link agree: Where your data goes", /<h1 className="cl-h">Where your data goes<\/h1>/.test(src("app/data/DataFlows.tsx")) && /title: "Where your data goes · Merlin"/.test(src("app/data/page.tsx")));
check('the data page says what it is: "It describes exactly what Merlin does today."', /It describes exactly what\s+Merlin does today\./.test(src("app/data/DataFlows.tsx")) && !/written from\s+Merlin&apos;s code/.test(src("app/data/DataFlows.tsx")));
check("no developer notes on the data page", !/Only while billing is on|the owner sets up/.test(src("app/data/DataFlows.tsx")));
check('Stripe takes payment for Pro, Close and top-ups', /Taking payment for Pro, Ultra and credit top-ups\./.test(src("app/data/DataFlows.tsx")));
check('the 404 sends you home: "Go to the homepage."', /Go to the homepage\./.test(src("app/not-found.tsx")));
const TF = await import("../lib/tableFields");
check("the plans' full rule once on the homepage: under the plans, the short form in the questions", (src("app/landing/skin/SkinLanding.tsx").match(/OPENS_RULE\}/g) ?? []).length === 1 && !/OPENS_RULE|OPEN_LINE\}/.test(src("app/landing/faq.ts")) && TF.OPEN_SHORT.split(" ").length <= 10);
check('hiding your name says "Merlin included"', /Merlin included/.test(TF.NAME_HIDDEN_SAY) && !/Claude/.test(TF.NAME_HIDDEN_SAY));
const R = await import("../lib/billing/rules");
check('the pack line: "Need more proposals? Add 10 for $15."', R.AI_PACK_LINE === "Need more proposals? Add 10 for $15.", R.AI_PACK_LINE);
const AUc = await import("../lib/proposals/aiUsage");
const DEC3 = Date.UTC(2026, 11, 3);
check("the proposal count reads in proposals, never tokens, usage, credits or a percentage", [AUc.proposalsLine({ trial: false, of: 15, left: 4, pack: 10, resetsOn: "2027-01-01" }), AUc.proposalsLine({ trial: true, of: 3, left: 2, pack: 0, resetsOn: null }), AUc.proposalsUsedUpWords(DEC3), AUc.proposalsUsedUpWords(DEC3, true), AUc.usedUpWords(DEC3), AUc.usedUpWords(DEC3, true), AUc.PACK_BUTTON, AUc.CHANGES_CAPPED].every((w) => !/tokens|usage|credits?\b|%|percent|\u2014|\bAI\b|\bwe\b/i.test(w)));
check('"4 of 15 proposals left this month and 10 from packs."', AUc.proposalsLine({ trial: false, of: 15, left: 4, pack: 10, resetsOn: "2027-01-01" }) === "4 of 15 proposals left this month and 10 from packs.");
check('"2 of 3 proposals left in your trial."', AUc.proposalsLine({ trial: true, of: 3, left: 2, pack: 0, resetsOn: null }) === "2 of 3 proposals left in your trial.");
check("at zero: the month's 15 used, 10 more for $15, or more on the 1st", AUc.proposalsUsedUpWords(DEC3) === "You've used this month's 15 proposals. Add 10 more for $15, or more open on January 1.", AUc.proposalsUsedUpWords(DEC3));
check('the pack button: "Add 10 proposals for $15"', AUc.PACK_BUTTON === "Add 10 proposals for $15");
check("the hidden cap's words name no number", AUc.usedUpWords(DEC3) === "Merlin has done a lot of drafting for you this month. More opens on January 1.", AUc.usedUpWords(DEC3));
// It names the plans on sale (lib/soon.ts closeHiddenOn): Pro and Ultra, or Pro alone while Ultra is coming soon.
{
  const ultraSold = !(await import("../lib/soon")).closeHiddenOn();
  check(`agent access on Free: a plain refusal (${ultraSold ? "Pro and Ultra" : "Pro, Ultra coming soon"})`, R.AGENT_PLAN === `Agent access is on ${ultraSold ? "Pro and Ultra" : "Pro"}. Move to Pro to connect your assistant.`, R.AGENT_PLAN);
}
const D = await import("../lib/documents/emails");
const inv = D.docInviteEmail({ signer: "Dana Whitfield", member: "Jordan Avery", memberTitle: "", title: "msa", link: "https://example.com/s/x", expiresAt: null });
check('a document invite reads "sent you a document to sign: MSA"', inv.subject === "Jordan Avery sent you a document to sign: MSA" && /sent you a document to sign: MSA\./.test(inv.text), inv.subject);
const M = await import("../lib/messages");
const peer = M.messageEmail({ from: "Frieda Peerqa", company: "", holder: false, text: "Hello", link: "https://example.com/x", about: "" });
check('a peer message reads "Frieda Peerqa wrote to you on Merlin"', peer.subject === "Frieda Peerqa wrote to you on Merlin" && !/as peers/.test(peer.text), peer.subject);
const S = await import("../lib/signin");
const j = S.oneTimeEmail("Ana Lee", "https://example.com/?k=x", "123456", "join");
check("the join email's body doesn't repeat its subject", !j.text.includes(j.subject) && !j.html.replace(/<title>[\s\S]*?<\/title>/, "").includes(`>${j.subject}<`), j.subject);
const AL = await import("../lib/close/alerts");
const op = AL.alertWords({ kind: "open", item: "p1", what: "proposal", signer: "Logan Reyes", company: "Larkspur Learning", title: "Plan", url: "https://example.com/a" } as never, "https://example.com/n");
check("a first open never names who opened it", /^Your proposal for Larkspur Learning was opened$/.test(op.email?.subject ?? "") && !/Logan/.test(JSON.stringify(op)), op.email?.subject);
const SM = await import("../app/post/search/searchModel");
check('search dates read "since May 2026", never "from 2026-05"', SM.startWords("2026-05") === "May 2026");


/* ---------- type: no monospace, and card labels are sentence-case tabs (owner, 2026-12-06) ---------- */
// "I don't want mono anywhere": no stylesheet, inline style or email in app/, lib/ or the landing's canvas asks for a
// fixed-width face (monospace, ui-monospace, Menlo, Courier, Geist Mono, Red Hat Mono), and no --mono token is left.
{
  const all = (root: string) => walk(root).filter((f) => /\.(css|tsx?|mts|js)$/.test(f) && !/\.d\.ts$/.test(f));
  const MONO = /\bmonospace\b|ui-monospace|SFMono|Menlo|Consolas|\bCourier\b|Geist Mono|Geist_Mono|geist-mono|Red Hat Mono|red-hat-mono|var\(--(m-f-)?mono\)|--(m-f-)?mono\s*:|\bfont-mono\b/;
  const hits: string[] = [];
  for (const f of [...all("app"), ...all("lib"), "public/brand/skin/stage3d.js"]) {
    const src = readFileSync(path.join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    // The one exception is literally code: the PDF seal line (lib/seal.ts) is 64 hex digits written into the saved file
    // after the fact, so its face must keep every character the same width.
    src.split("\n").forEach((l, i) => MONO.test(l) && !(f === "lib/seal.ts" && /StandardFonts\.Courier/.test(l)) && hits.push(`${f}:${i + 1}: ${l.trim().slice(0, 120)}`));
  }
  check("no monospace face anywhere a member reads (CSS, inline styles, emails, PDFs, the landing canvas)", hits.length === 0, hits);

  // .m-eyebrow: the text face, SemiBold 13, sentence case, no tracking; a card's label is its color tab.
  const u3 = readFileSync(path.join(ROOT, "app/post/ui3/ui3.css"), "utf8");
  const skin = readFileSync(path.join(ROOT, "app/post/ui3/skin.css"), "utf8");
  const eyebrowRules = [...u3.matchAll(/[^}]*\.m-eyebrow[^{]*\{[^}]*\}/g), ...skin.matchAll(/[^}]*\.m-eyebrow[^{]*\{[^}]*\}/g)].map((m) => m[0]);
  check("labels (.m-eyebrow) are never upper case or tracked", eyebrowRules.length > 0 && eyebrowRules.every((r) => !/text-transform:\s*uppercase/.test(r) && !/letter-spacing:\s*(?!0[;\s}])[\d.]+/.test(r)), eyebrowRules.filter((r) => /uppercase|letter-spacing:\s*\.\d/.test(r)));
  const tab = u3.match(/\.ui3 \.m-eyebrow\.tab \{[^}]*\}/)?.[0] ?? "";
  check(
    "a card's label is a tab on its top edge: evergreen #0b1d18 with paper #fbf9f4 (the brand), 7px 16px, 10px top corners, SemiBold 14/16 (the type scale), sentence case",
    /position: absolute/.test(tab) && /bottom: 100%/.test(tab) && /padding: 7px 16px/.test(tab) && /border-radius: 10px 10px 0 0/.test(tab) && /background: #0b1d18/.test(tab) && /color: #fbf9f4/.test(tab) && /font: 600 var\(--m-fs-14\)\/16px var\(--m-f-text\)/.test(tab) && /text-transform: none/.test(tab) && /letter-spacing: 0/.test(tab),
    tab,
  );
  check("a gold card's tab is gold #f2b63a with ink #0b1d18; the card under a tab has a square top-left corner", /\.m-eyebrow\.tab\.gold[^{]*\{[^}]*background: #f2b63a; color: #0b1d18;/.test(u3) && /\.ui3 \.m-tabbed \{[^}]*border-top-left-radius: 0/.test(u3), null);
  // Every tab is its card's label, and every label reads in sentence case in the source (never written in capitals).
  const tabs: string[] = [];
  const caps: string[] = [];
  const orphan: string[] = [];
  for (const f of files("app")) {
    if (!f.endsWith(".tsx")) continue;
    const src = readFileSync(path.join(ROOT, f), "utf8");
    for (const m of src.matchAll(/className="m-eyebrow([^"]*)"[^>]*>\s*([^<{]*)/g)) {
      const cls = m[1];
      const text = m[2].trim();
      if (/\btab\b/.test(cls)) {
        tabs.push(`${f}: ${text}`);
        const before = src.slice(Math.max(0, m.index! - 400), m.index);
        if (!/m-tabbed[^"]*"[^<]*>[\s\S]*$/.test(before)) orphan.push(`${f}: ${text}`);
      }
      if (/[A-Z]{2,}/.test(text) && text === text.toUpperCase() && /[A-Z]{3}/.test(text.replace(/\b(ICP|CRO|CFO|CEO|CMO|COO|CTO|URL|PDF|CSV|API|MCP|USD|UTC|HQ)\b/g, ""))) caps.push(`${f}: ${text}`);
    }
  }
  // Rule 14 of the connection rules (owner's experience audit, Dec 22, 2026): one set of words for the same thing, in the new look.
  const RETIRED = /["'`>]\s*(Save to targets|Save to pipeline|Add to targets|Move it to your target pipeline|Draft outreach|Write your note|Write a catch-up note|Request an intro|Discuss opportunity|Explore opportunity|Mark as pitched|Draft a note)\b/;
  const say = (f: string) => readFileSync(path.join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const retired = files("app").filter((f) => /app\/post\/(ui3|hiring)\/|app\/post\/pipeline\/(DealDrawer|model)|app\/post\/journey\.ts/.test(f) && !/workflows\//.test(f)).flatMap((f) => say(f).split("\n").filter((l) => RETIRED.test(l)).map((l) => `${f}: ${l.trim().slice(0, 120)}`));
  check("one set of words: Add to pipeline, Ask Dana, Write to Ana, Mark as sent; the retired ones are gone", retired.length === 0, retired.slice(0, 10));
  check("card tabs exist (Home's trial-ended card among them)", tabs.length >= 20 && tabs.some((t) => /AfterTrial\.tsx/.test(t)), tabs.length);
  check("every tab sits on a card that makes room for it (.m-tabbed)", orphan.length === 0, orphan);
  check("no label is written in capitals in the source", caps.length === 0, caps);
}

/* ---------- a leader off a team page ---------- */
{
  // Merlin only sees that a page stopped listing somebody (owner's outside audit, Dec 30, 2026): no line says the person left.
  const SAID = /(?<!fractional \$\{fn\} )\b(?:leaders?|director|CRO|CMO|CFO) (?:has |just |who )*(?:left|moved on|departed)\b(?! out)/i;
  // WHY_NOW is what a member says of a company they know.
  const hits = files("app", "lib").filter((f) => f !== "lib/tableFields.ts").flatMap((f) =>
    readFileSync(path.join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l, n) => [`${f}:${n + 1}`, l.replace(/(^|\s)\/\/.*$/, "")]).filter(([, l]) => SAID.test(l)).map(([at, l]) => `${at} ${l.trim().slice(0, 140)}`));
  check("a leader off the team page is never told as a person who left", hits.length === 0, hits);
}

/* ---------- templates: a line built from parts never reads broken (owner audit, 2026-12-07) ---------- */
// "Follow up with them at nTop" names the person or says "Follow up at nTop"; list values read "SMB software, SaaS",
// never "SMB Software. SaaS"; a missing value never shows as "undefined" or "null", a doubled stop or a space before one.
{
  console.log("\n7. Templates");
  const MR = await import("../lib/matchRules");
  // In the source: no template that writes "with them at", "Follow up with them" or a bracketed placeholder name.
  const THEM = /\bwith them at\b|(?:Follow up|Book a meeting) with them(?!,)/;
  const them = scan([...MEMBER, "lib/pipeline.ts", "lib/moves.ts", "lib/moveNote.ts", "lib/mcp/jobs.ts", "lib/radar/format.ts"], THEM);
  check('no template says "Follow up with them" or "with them at": it names the person, or says "Follow up at <company>"', them.length === 0, them);
  // A drafted note never carries a bracketed placeholder where the reader's name goes ("Hi there," when nobody is named).
  const NOTES = ["lib/moveNote.ts", "lib/mcp/jobs.ts", "lib/messagesDraft.ts", "lib/partners.ts", "lib/signals/index.ts"];
  const holder = scan(NOTES, /\[(?:their )?(?:first )?name\]|\[first name\]/);
  check("no drafted note puts a placeholder where a name goes", holder.length === 0, holder);
  // A value-list joined with ". " (a list read as sentences) in the match pages' models.
  const dotJoins: string[] = [];
  for (const f of ["app/post/crystal/crystalModel.ts", "app/post/ui3/model.ts", "lib/radar/present.ts"]) {
    code(readFileSync(path.join(ROOT, f), "utf8")).forEach((l, i) => /\.split\(" · "\)[\s\S]*\.join\("\. "\)|slice\(1\)\.join\("\. "\)/.test(l) && dotJoins.push(`${f}:${i + 1}`));
  }
  check('no " · " parts re-joined with ". " (a list of values read as sentences)', dotJoins.length === 0, dotJoins);

  const P = await import("../lib/pipeline");
  const nobody = P.followUpWords({ stage: "sent", channel: "email", to: {}, days: 3, stageDays: 3, follow: 0 } as never, "nTop");
  const named = P.followUpWords({ stage: "sent", channel: "email", to: { name: "Dana Whitfield" }, days: 3, stageDays: 3, follow: 0 } as never, "nTop");
  const role = P.followUpWords({ stage: "replied", channel: "email", to: { role: "CEO" }, days: 3, stageDays: 1, follow: 0 } as never, "nTop");
  const noRole = P.followUpWords({ stage: "replied", channel: "email", to: {}, days: 3, stageDays: 1, follow: 0 } as never, "nTop");
  check('a follow-up with nobody known reads "Follow up at nTop"', nobody.title === "Follow up at nTop", nobody);
  check('a follow-up names the person: "Follow up with Dana at nTop"', named.title === "Follow up with Dana at nTop", named);
  check('"Book a meeting with the CEO at nTop", and "Book a meeting at nTop" with nobody known', role.title === "Book a meeting with the CEO at nTop" && noRole.title === "Book a meeting at nTop", [role, noRole]);

  const CM = await import("../app/post/crystal/crystalModel");
  const parts = CM.sigParts("Raised $4M · SMB Software · SaaS · Money in usually means hiring");
  check('a line\'s values read as a list: "SMB software, SaaS. Money in usually means hiring"', parts.more === "SMB software, SaaS. Money in usually means hiring", parts);
  check("cleanList: one list, lower-case plain words, own capitals kept, empties and repeats out", MR.cleanList(["SMB Software", "SaaS", "", null, "saas", "Health Care."]) === "SMB software, SaaS, Health care");

  // The connector's cold note is the outreach engine's (lib/moveNote.ts draftNote, lib/outreachStory.ts).
  const MN = await import("../lib/moveNote");
  const note = MN.draftNote({ kind: "roleCold", company: "nTop", to: null, since: null, saw: null, me: { first: "Jordan", name: "Jordan Avery", as: "an interim CRO", fn: "Sales", clients: null }, seat: null, role: "VP Sales", link: null, story: { company: { name: "nTop", locked: false, industry: "SaaS", size: "51-200", revenue: null, region: null, shape: null, triggers: [{ id: "t:role:e1", kind: "role", fn: "Sales", title: "VP Sales", day: null, from_label: "An open role", field: "seat:e1" }] }, proof: { cases: [], seats: [{ fn: "Sales", industry: "SaaS", size: "51-200", revenue: null }] }, tie: null } } as never, null);
  check('a connector draft to nobody named greets "Hi there," (never a placeholder or an empty name)', /^(Hi there,|Hello,|Hey there,)/.test(note.body) && !/\[|\{first\}|undefined|null/.test(note.body), note.body);

  // tidyLine on what a template can leave behind.
  const tidy = [
    ["Follow up with them at nTop.", "Follow up at nTop."],
    ["Sent 3 days ago by email..", "Sent 3 days ago by email."],
    ["Opens with undefined the company .", "Opens with the company."],
    ["Hello null,", "Hello,"],
    ["Wait... then go.", "Wait... then go."],
    ["Fits ( ) your ideal client ,, today", "Fits your ideal client, today"],
  ];
  const bad = tidy.filter(([a, b]) => MR.tidyLine(a) !== b).map(([a, b]) => ({ a, want: b, got: MR.tidyLine(a) }));
  check("tidyLine mends what a template leaves behind, and keeps an ellipsis", bad.length === 0, bad);
  check("UNTIDY flags each broken pattern and passes clean lines", ["with them at nTop", "x..", "a ,b", "undefined", "()"].every((x) => MR.UNTIDY.test(x)) && !["Follow up at nTop.", "Wait... then go.", "SMB software, SaaS", "merlin.app/x"].some((x) => MR.UNTIDY.test(x)));
}

console.log("\n8. One plain sentence, never two short ones");
{
  // Toasts and answers live in lib and app/api too. The connector talks to the member's own assistant, and admin pages are the owner's.
  const ANSWERS = files("lib", "app/api", "app/claim", "app/sign", "app/signed", "app/remove", "app/check").filter((f) => !/^lib\/mcp\/|\/admin|^app\/api\/cron/.test(f));
  // Parts no member can open yet: their own branches bring them to this rule before they go live.
  const NOT_LIVE = /proposals3\/|\/work\/proposals\/|ui3\/FirstReply|^lib\/firstReply|^lib\/proposals|^lib\/visitors|\/visitors\//;
  // Two sentences that each tell the reader something different to know or do.
  const ALLOWED = new Set<string>([
    "Sent. The signing link lasts 30 days", // a deal's history: what happened, and when the link ends
    "Not now. Send it again.", // the answer to Stripe's own call, never shown to a person
  ]);
  const twoBeat = (w: string) => TWO_BEAT.find(([, re]) => re.test(w.trim()))?.[0] ?? null;
  const seen = new Set<string>();
  const hits: string[] = [];
  for (const f of new Set([...MEMBER, ...ANSWERS].filter((x) => !NOT_LIVE.test(x))))
    code(readFileSync(path.join(ROOT, f), "utf8")).forEach((l, i) => {
      for (const w of words(l)) {
        const why = twoBeat(w);
        if (!why) continue;
        if (ALLOWED.has(w.trim())) seen.add(w.trim());
        else hits.push(`${f}:${i + 1}: ${why}: ${w.trim().slice(0, 140)}`);
      }
    });
  check("no short sentence and a twist in a headline, card line, toast or email line", hits.length === 0, hits);
  check("every line allowed two sentences is still in the app", [...ALLOWED].every((w) => seen.has(w)), [...ALLOWED].filter((w) => !seen.has(w)));
  const caught = ["Your case study is done. You asked no one.", "Saved. Merlin uses it from now on.", "Got it. That seat is no longer linked to you.", "Thanks. ${name} is yours.", "Merlin drafts, you send. Nothing goes out.", "Set aside. Merlin remembers it on every read."];
  const fine = ["A new case study is ready", "Saved", "Saved, and only you see it.", "That didn't save. Try again.", "Copied. Paste it into your email.", "Not looking for a client right now? Free is a fine plan.", "It works once, for 15 minutes. Check your spam folder too.", "Delete this note? You can't undo it."];
  check("the check catches the owner's example and its kind, and passes plain help text", caught.every((w) => twoBeat(w)) && !fine.some((w) => twoBeat(w)), { missed: caught.filter((w) => !twoBeat(w)), tripped: fine.filter((w) => twoBeat(w)) });
}

/* ---------- 9. nothing is promised every day ---------- */
{
  // lib/radar/index.ts: Slack and the email go out only when something new happened for the member. No line says picks, posts or emails come
  // every morning. Named here: what a member picks (how often, and only when there is something), and what already says "when".
  const DAILY = /\bdaily (picks?|email|moves?|companies)\b|\b(each|every) morning\b|\bthree companies that fit\b/i;
  const PICKED = [
    /^Every morning$/, /^every morning$/, // the choice itself, beside Weekly
    /Every morning something moves/, /^Each morning a company that fits your ideal client moves\./, /^When a company moves into your /, // says when
    /every morning or weekly/, /each morning or weekly/, /alert, by email and the bell/, /^When \$\{b\.triggers/, /^How often: instant/, // a list's alert, as the member sets it
  ];
  const hits: string[] = [];
  for (const f of new Set(files("app", "lib").filter((x) => !/\/admin/i.test(x))))
    code(readFileSync(path.join(ROOT, f), "utf8")).forEach((l, i) => {
      for (const w of words(l)) if (DAILY.test(w) && !PICKED.some((re) => re.test(w.trim()))) hits.push(`${f}:${i + 1}: ${w.trim().slice(0, 140)}`);
    });
  check("no line promises picks, posts or emails every day: they come when something new happens", hits.length === 0, hits);
  check("the check catches the old lines", ["Get your daily picks in Slack", "Companies that fit you, every morning", "Three companies that fit you, every morning.", "Your picks arrive here each morning."].every((w) => DAILY.test(w) && !PICKED.some((re) => re.test(w))));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
