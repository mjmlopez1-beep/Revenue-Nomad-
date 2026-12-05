/**
 * Outside steps stay current (lib/externalSteps.ts, docs/external-steps.md).
 *
 * Merlin tells members how to do things in other apps (LinkedIn's data download, Claude's and ChatGPT's
 * connectors, Claude Code, Cursor, Google's consent screen, Granola's and Fathom's API keys, Slack's
 * webhook). Those apps move their menus, so the steps live in one module with each app's help page and the
 * day they were last checked against it. This suite fails when:
 *   1. an app's lastVerified is older than 45 days (or not a date, or in the future),
 *   2. an app has no help page (an https link), or no steps,
 *   3. a UI file spells out another app's menu words itself instead of reading them from the module,
 *   4. the surfaces that show the steps stop reading the module.
 *
 *   npx tsx scripts/test-external-steps.mts       exits 1 on any failure
 *   EXTERNAL_STEPS_TODAY=2027-02-01 npx tsx ...    pretend it is another day (to see the age check fire)
 * In process, reads the source. No server, no network.
 */
import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const X = await import("../lib/externalSteps.ts");

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    pass++;
    console.log(`  ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL   ${name}${detail === undefined ? "" : `\n       ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 1200)}`}`);
  }
}

const today = process.env.EXTERNAL_STEPS_TODAY ? new Date(`${process.env.EXTERNAL_STEPS_TODAY}T00:00:00Z`) : new Date();
const DAY = 86_400_000;

/* ---------- 1 and 2. Every app: a help page, steps, and a check in the last 45 days ---------- */
console.log(`\n1. Every app has a help page and was checked in the last ${X.MAX_AGE_DAYS} days (today ${today.toISOString().slice(0, 10)})`);
check("the limit is 45 days", X.MAX_AGE_DAYS === 45);
const apps = Object.entries(X.EXTERNAL_APPS) as [string, import("../lib/externalSteps.ts").ExternalApp][];
check("the apps: LinkedIn, Claude, ChatGPT, Claude Code, Cursor, Google, Granola, Fathom, Slack", ["linkedin", "claude", "chatgpt", "claudeCode", "cursor", "google", "granola", "fathom", "slack"].every((k) => apps.some(([key]) => key === k)), apps.map(([k]) => k));
for (const [key, a] of apps) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(a.lastVerified) ? new Date(`${a.lastVerified}T00:00:00Z`) : null;
  const age = d ? Math.floor((today.getTime() - d.getTime()) / DAY) : NaN;
  check(`${a.name}: lastVerified is a date (${a.lastVerified})`, !!d && !Number.isNaN(d.getTime()));
  check(`${a.name}: checked ${age} days ago, at most ${X.MAX_AGE_DAYS}`, Number.isFinite(age) && age <= X.MAX_AGE_DAYS && age >= -1, `${key}: recheck its steps against ${a.helpUrl} (docs/external-steps.md), then set lastVerified`);
  check(`${a.name}: the help page is an https link`, typeof a.helpUrl === "string" && /^https:\/\/[^\s/]+\.[^\s/]+\//.test(a.helpUrl), a.helpUrl);
  check(`${a.name}: any other pages are https links too`, (a.alsoUrls ?? []).every((u) => /^https:\/\//.test(u)), a.alsoUrls);
  check(`${a.name}: steps, each a sentence`, Array.isArray(a.steps) && a.steps.length > 0 && a.steps.every((s) => typeof s === "string" && s.trim().length > 3 && /[.?]$/.test(s.trim())), a.steps);
}
// Every string in the module follows the copy rules members read.
const allText = JSON.stringify(X.EXTERNAL_APPS);
check("no em dash in any step", !/—/.test(allText));
check('no "AI" in any step', !/\bAI\b/.test(allText));

/* ---------- 3. No UI file spells out another app's menu words itself ---------- */
console.log("\n2. Another app's menu words come only from lib/externalSteps.ts");
// The words that only appear when Merlin walks a member through another app's screens.
const MENU_WORDS: [string, RegExp][] = [
  ["LinkedIn", /Settings (?:&|&amp;|and) Privacy|\bData privacy\b|Download your data|Get a copy of your data|Request archive|larger archive/i],
  ["Claude", /Add custom connector|Customize, then Connectors|Settings, then Connectors|Open Connectors/],
  ["ChatGPT", /Add custom MCP server|Apps (?:&|&amp;|and) [Cc]onnectors|Developer mode|developer mode on|Create as a plugin|open Plugins/],
  ["Claude Code", /mcp add --transport|type \/mcp/],
  ["Cursor", /Add new MCP server|Cursor Settings/],
  ["Granola", /Connectors, (?:then )?API keys|Generate API Key|Create new key/],
  ["Fathom", /\bAPI Access\b/],
  ["Slack", /Incoming Webhooks|Add New Webhook|Create New App|Pick features|Webhook URLs for/],
  ["Google", /Pick your Google account/],
];
const walk = (p: string): string[] => {
  const abs = path.join(ROOT, p);
  if (statSync(abs).isDirectory()) return readdirSync(abs).flatMap((f) => (f === "node_modules" || f.startsWith(".") ? [] : walk(path.join(p, f))));
  return [p];
};
const UI = [...walk("app"), ...walk("lib")].filter((f) => /\.(tsx?|mts)$/.test(f) && !/\.d\.ts$/.test(f) && f !== path.join("lib", "externalSteps.ts"));
/** The source with comments taken out: block comments (JSX ones too) and line comments (never a URL's //). */
const code = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .split("\n")
    .map((l) => l.replace(/(^|[^:"'`\\])\/\/.*$/, "$1"));
const hits: string[] = [];
for (const f of UI) {
  code(readFileSync(path.join(ROOT, f), "utf8")).forEach((l, i) => {
    for (const [app, re] of MENU_WORDS) if (re.test(l)) hits.push(`${f}:${i + 1} (${app}): ${l.trim().slice(0, 160)}`);
  });
}
check(`no UI file spells out another app's steps (${UI.length} files read)`, hits.length === 0, hits.join("\n       "));

/* ---------- 4. The surfaces read the module ---------- */
console.log("\n3. The surfaces that show the steps read the module");
const READERS: [string, RegExp][] = [
  ["app/post/agent/kinds.ts", /APP_STEPS[^=]*= \{ claude: CLAUDE\.steps, chatgpt: CHATGPT\.steps \}/],
  ["app/post/agent/AgentAccess.tsx", /CLAUDE_CODE\.oneLine[\s\S]*CURSOR\.steps\[0\]/],
  ["app/post/settings/AppConnect.tsx", /APP_STEPS\[kind\]/],
  ["app/onboard/connectApps.ts", /CONNECT_PAGE = \{ claude: CLAUDE\.page, chatgpt: CHATGPT\.page \}/],
  ["app/onboard/AutoSetup.tsx", /CLAUDE\.oneLine : CHATGPT\.oneLine/],
  ["app/post/UseInClaude.tsx", /CLAUDE\.longSteps[\s\S]*CHATGPT\.longSteps[\s\S]*CLAUDE_CODE\.command/],
  ["app/connector/Connector.tsx", /CLAUDE\.directorySteps[\s\S]*CHATGPT\.directorySteps/],
  ["app/post/evidence/BuildForMe.tsx", /CLAUDE\.withEmail/],
  ["lib/paths/types.ts", /EXPORT_STEPS = LINKEDIN\.steps/],
  ["lib/linkedin/types.ts", /EXPORT_HOW = LINKEDIN\.archiveSteps/],
  ["app/post/ui3/Journey.tsx", /LINKEDIN_EXPORT_URL = LINKEDIN\.page/],
  ["app/post/network/ConnectPanel.tsx", /LINKEDIN\.askedNote/],
  ["app/post/settings/Connections.tsx", /GOOGLE\.steps[\s\S]*GRANOLA\.where|GRANOLA\.where[\s\S]*GOOGLE\.steps/],
  ["app/post/GranolaSection.tsx", /GRANOLA\.steps\[0\][\s\S]*GRANOLA\.pasteStep\(keyBtn\)/],
  ["app/post/settings/FathomRow.tsx", /FATHOM\.steps\[0\]/],
  ["app/post/Integrations.tsx", /SLACK\.steps\.map[\s\S]*SLACK\.shortWay/],
  ["lib/granola/types.ts", /GRANOLA\.where/],
  ["lib/calls/fathom.ts", /FATHOM\.where/],
];
for (const [f, re] of READERS) check(`${f} reads its steps from lib/externalSteps.ts`, re.test(readFileSync(path.join(ROOT, f), "utf8")));

/* ---------- 5. What the vendors' pages say now (2026-12-05) ---------- */
console.log("\n4. The steps say what each help page says now");
const j = (a: { steps: readonly string[] }) => a.steps.join(" ");
// The owner's own screens (2026-12-04) win over a help page's words: LinkedIn says "Download your data" there, Claude keeps connectors under Plugins.
check("LinkedIn: Me menu, Settings & privacy, Data privacy, Download your data (some accounts say Get a copy of your data), Request archive", /Me menu, then Settings & privacy/.test(j(X.LINKEDIN)) && /Data privacy, then Download your data \(some accounts say Get a copy of your data\)/.test(j(X.LINKEDIN)) && /Request archive/.test(j(X.LINKEDIN)) && /Download your data/.test(X.LINKEDIN.archiveSteps.join(" ")) && /owner's own account on 2026-12-04/.test(X.LINKEDIN.note));
check("Claude: Customize or Plugins, Connectors, + Add, Add custom connector, Continue, Add, then Connect", /Customize or Plugins, then Connectors/.test(j(X.CLAUDE)) && /owner's own account on 2026-12-04/.test(X.CLAUDE.note) && /\+ Add, then Add custom connector/.test(j(X.CLAUDE)) && /Continue, then Add/.test(j(X.CLAUDE)) && /Connect/.test(X.CLAUDE.steps[2]) && X.CLAUDE.page === "https://claude.ai/customize/connectors");
check("Claude: the long form, the connector page and Build this for me say the same, no Settings menu", [X.CLAUDE.longSteps[0], X.CLAUDE.directorySteps[0], X.CLAUDE.withEmail].every((t) => t.includes("Customize or Plugins, then Connectors")) && /You already have a connector with this URL/.test(X.CLAUDE.already) && !/Settings/.test(JSON.stringify(X.CLAUDE)));
check("ChatGPT: Plugins, the plus button, Add custom MCP server, OAuth, the risk checkbox, Create as a plugin", /open Plugins/.test(j(X.CHATGPT)) && /plus button, then Add custom MCP server/.test(j(X.CHATGPT)) && /OAuth/.test(j(X.CHATGPT)) && /I understand and want to continue/.test(j(X.CHATGPT)) && /Create as a plugin/.test(j(X.CHATGPT)) && X.CHATGPT.page === "https://chatgpt.com/plugins");
check("ChatGPT: no Developer mode step (OpenAI: not needed in Plugins)", !/[Dd]eveloper mode/.test(JSON.stringify(X.CHATGPT)));
check("Claude Code: claude mcp add --transport http, then /mcp", X.CLAUDE_CODE.command("https://x.test/api/mcp") === "claude mcp add --transport http merlin https://x.test/api/mcp" && /\/mcp/.test(j(X.CLAUDE_CODE)));
check("Granola: Settings, Connectors, API keys, Create new key, Generate API Key, grn_", /Settings, then Connectors, then API keys/.test(j(X.GRANOLA)) && /Create new key/.test(j(X.GRANOLA)) && /Generate API Key/.test(j(X.GRANOLA)) && /grn_/.test(j(X.GRANOLA)) && X.GRANOLA.pasteStep("Connect this key").endsWith("pick Connect this key."));
check("Fathom: Settings, API Access", /Settings, then API Access/.test(j(X.FATHOM)) && X.FATHOM.where === "Settings, API Access");
check("Slack: Create New App, Pick features, Activate Incoming Webhooks, Add New Webhook to Workspace, Authorize", /Create New App/.test(j(X.SLACK)) && /Pick features/.test(j(X.SLACK)) && /Activate Incoming Webhooks/.test(j(X.SLACK)) && /Add New Webhook to Workspace/.test(j(X.SLACK)) && /pick Authorize/.test(j(X.SLACK)) && /Webhook URLs for Your Workspace/.test(j(X.SLACK)));
check("Slack: step 1 names the page it links", X.SLACK.steps[0].includes(X.SLACK.appsLabel) && X.SLACK.appsUrl.startsWith("https://api.slack.com/apps"));

console.log(`\n${fail ? "FAILED" : "PASSED"}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
