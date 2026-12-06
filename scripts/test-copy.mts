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
 *
 *   npx tsx scripts/test-copy.mts
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { AI_NAMES, NOT_NETWORK_WORDS, TIRED, WE } from "./copyRules.mts";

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
const MEMBER = [...APP, ...LANDING, ...MAIL, ...STEPS];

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
  "app/post/UseInClaude.tsx",
  // Set-up's "Build your ideal client": connect Claude or ChatGPT and it drafts the set-up (owner, 2026-12-03).
  "app/onboard/AutoSetup.tsx",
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
  // Settings › Connections: Claude's and ChatGPT's own cards, their steps and what to ask once connected (owner beta, 2026-12-04).
  "app/post/settings/AppConnect.tsx",
  "app/post/agent/kinds.ts",
  // The steps in other apps (owner, 2026-12-05): Claude's custom connector, Claude Code, shown only on the connect surfaces above.
  "lib/externalSteps.ts",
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
const RN_OK = /Merlin from Revenue Nomad|Revenue Nomad member|Revenue Nomad profile/;
const rn = scan(APP, /Revenue Nomad/, (w) => RN_OK.test(w));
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
check('Stripe takes payment for Pro, Close and top-ups', /Taking payment for Pro, Close and credit top-ups\./.test(src("app/data/DataFlows.tsx")));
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
check("agent access on Free: a plain refusal", R.AGENT_PLAN === "Agent access is on Pro and Close. Move to Pro to connect your assistant.");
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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
