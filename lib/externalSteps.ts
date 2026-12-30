/**
 * Every step Merlin tells a member to take in another app, in one place (owner, 2026-12-05).
 *
 * Other apps move their menus. When they do, the words here go stale, so each app carries the vendor's own
 * help page that documents the steps and the day they were last checked against it. The UI reads its step
 * text from here and nowhere else: scripts/test-external-steps.mts fails when a check is older than 45 days,
 * when an app has no help page, or when a UI file spells out another app's menu words itself.
 * docs/external-steps.md says how the monthly check is done.
 *
 * Plain strings only, the exact words the member reads. A few lines take the member's own value (a button
 * name) through a small function, so the words stay here.
 */

export interface ExternalApp {
  /** The app's name as members know it. */
  name: string;
  /** The vendor's own help page that documents these steps (the one to read on the monthly check). */
  helpUrl: string;
  /** More vendor pages the steps lean on, when one page doesn't cover them all. */
  alsoUrls?: readonly string[];
  /** The day the steps were last compared with the help page (ISO date, YYYY-MM-DD). */
  lastVerified: string;
  /** The main steps, in order, as the UI shows them. */
  steps: readonly string[];
  /** What the last check could and couldn't confirm, when it wasn't everything. */
  note?: string;
}

/* ---------- LinkedIn: the data download (Me, Settings & privacy, Data privacy, Download your data) ---------- */

export const LINKEDIN = {
  name: "LinkedIn",
  helpUrl: "https://www.linkedin.com/help/linkedin/answer/a566336/export-connections-from-linkedin",
  alsoUrls: ["https://www.linkedin.com/help/linkedin/answer/a1339364/downloading-your-account-data"],
  lastVerified: "2026-12-05",
  note: "Confirmed by the owner's own account on 2026-12-04: Me, Settings & privacy, Data privacy, Download your data. The help page (a566336, read through search results: linkedin.com refuses automated reads) says Get a copy of your data, which some accounts still show, so the step names both. The owner's screen wins.",
  /** LinkedIn's own page to ask for your data (Settings & privacy, Data privacy, Download your data). */
  page: "https://www.linkedin.com/mypreferences/d/download-my-data",
  /** Your network and Warm Paths: the connections file. It takes about a day: LinkedIn emails when it is ready. */
  steps: [
    "On LinkedIn, open the Me menu, then Settings & privacy.",
    "Pick Data privacy, then Download your data (some accounts say Get a copy of your data).",
    "Pick the larger archive, or just Connections, then Request archive.",
    "LinkedIn emails you when it is ready, in about a day. Download it and pick the file here.",
  ],
  /** On that page, in the guided first session (app/post/session): what to press, with the page open beside it. */
  pressSteps: ["Pick Connections", "Click Request archive", "Come back here"],
  /** The full archive (lib/linkedin, read on this device). */
  archiveSteps: [
    "On LinkedIn, open the Me menu, then Settings & privacy. Pick Data privacy, then Download your data (some accounts say Get a copy of your data).",
    "Pick the larger archive (everything), then Request archive.",
    "LinkedIn emails you a link. Download the .zip and pick it here. It is read on this device.",
  ],
  /** Beside "I asked for it". */
  askedNote: "Tap it once you have pressed Request archive. Merlin keeps the date.",
} as const satisfies ExternalApp & Record<string, unknown>;

/* ---------- Claude: a custom connector (Customize or Plugins, Connectors, + Add, Add custom connector) ---------- */

export const CLAUDE = {
  name: "Claude",
  helpUrl: "https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp",
  lastVerified: "2026-12-05",
  note: "Confirmed by the owner's own account on 2026-12-04: his Claude app keeps connectors under Plugins, then Connectors, then Add custom connector. The help page says Customize, then Connectors. The steps name both, so either layout works; the owner's screen wins.",
  /** The page in Claude where a custom connector is added. */
  page: "https://claude.ai/customize/connectors",
  /** Settings › Connections and Agent access: after the Merlin link is copied, short, in Claude's own words. */
  steps: [
    "In Claude, open Customize or Plugins, then Connectors.",
    "Pick + Add, then Add custom connector. Paste the Merlin link, pick Continue, then Add.",
    "Pick Connect, then Allow.",
  ],
  /** When Claude says the link is already there. */
  already: "Claude says “You already have a connector with this URL”? Open Connectors, find Merlin in the list and press Connect.",
  /** Use Merlin in Claude (UseInClaude.tsx): the long form, the address copied above. */
  longSteps: [
    "Open Customize or Plugins, then Connectors.",
    "Pick + Add, then Add custom connector.",
    "Paste the address and pick Continue. Check the name says Merlin, then pick Add.",
    "Pick Connect, sign in to Merlin and allow it.",
  ],
  /** Turning it on in a chat. */
  inChat: "In a chat, pick +, then Connectors, and turn Merlin on if Claude doesn't use it on its own.",
  /** Set-up's Build your ideal client: one line under Copy address and Open Claude. */
  oneLine: "In Claude, pick + Add, then Add custom connector. Paste the address, pick Continue, then Add, and sign in.",
  /** Build this for me (Evidence Bank): add Merlin, and the member's own email in Claude. */
  withEmail: "In Claude, open Customize or Plugins, then Connectors. Pick + Add, then Add custom connector, paste the address, pick Continue, then Add. Connect Gmail or Outlook there too, so Claude can look through your email.",
  /** The public connector page: the directory listing or the custom connector. */
  directorySteps: [
    "Open Customize or Plugins, then Connectors.",
    "Find Merlin in the directory and press Connect. Or press + Add, then Add custom connector, and paste Merlin's address below.",
    "Sign in to Merlin and press Allow.",
  ],
} as const satisfies ExternalApp & Record<string, unknown>;

/* ---------- ChatGPT: a custom MCP server (Plugins, +, Add custom MCP server) ---------- */

export const CHATGPT = {
  name: "ChatGPT",
  helpUrl: "https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
  lastVerified: "2026-12-05",
  /** The page in ChatGPT where a custom MCP server is added. */
  page: "https://chatgpt.com/plugins",
  /** Settings › Connections and Agent access: after the Merlin link is copied, short, in ChatGPT's own words. */
  steps: [
    "In ChatGPT, open Plugins.",
    "Pick the plus button, then Add custom MCP server. Name it Merlin, paste the Merlin link under Connection, choose OAuth and tick I understand and want to continue.",
    "Pick Create as a plugin, then sign in to Merlin and allow it.",
  ],
  /** Agent access: when a workspace keeps members from adding one. */
  workspaceTip: "If your workspace hides custom connectors, ask its admin to allow them.",
  /** Use Merlin in ChatGPT (UseInClaude.tsx): the long form, the address copied above. */
  where: "On chatgpt.com",
  longSteps: [
    "Open Plugins.",
    "Pick the plus button, then Add custom MCP server.",
    "Name it Merlin and paste the address under Connection. Choose OAuth, tick I understand and want to continue, then pick Create as a plugin.",
    "Sign in to Merlin and allow it.",
  ],
  /** Set-up's Build your ideal client: one line under Copy address and Open ChatGPT. */
  oneLine: "In ChatGPT, pick +, then Add custom MCP server. Name it Merlin, paste the address and sign in.",
  /** The public connector page: the directory listing. */
  directorySteps: ["Open Plugins and search for Merlin.", "Press Connect.", "Sign in to Merlin and press Allow."],
} as const satisfies ExternalApp & Record<string, unknown>;

/* ---------- Claude Code: the command line ---------- */

export const CLAUDE_CODE = {
  name: "Claude Code",
  helpUrl: "https://code.claude.com/docs/en/mcp",
  lastVerified: "2026-12-05",
  steps: ["Run this command.", "In Claude Code, type /mcp, pick merlin and sign in."],
  /** Agent access: the same in one line. */
  oneLine: "Run this command. Then type /mcp in Claude Code and pick merlin.",
  /** The command, with Merlin's address. */
  command: (address: string) => `claude mcp add --transport http merlin ${address}`,
} as const satisfies ExternalApp & Record<string, unknown>;

/* ---------- Cursor: an MCP server in Cursor's settings, or in mcp.json ---------- */

export const CURSOR = {
  name: "Cursor",
  helpUrl: "https://cursor.com/docs/context/mcp",
  lastVerified: "2026-12-05",
  note: "cursor.com/docs/context/mcp now redirects to docs.grok.com (Grok Build). The mcp.json shape (mcpServers, a url) is confirmed there; the Settings wording (Add new MCP server) could not be confirmed. Recheck next month.",
  where: "In Cursor Settings, under MCP",
  steps: ["Pick Add new MCP server, or add this to your mcp.json. Then pick Connect next to merlin."],
  /** The mcp.json entry, with Merlin's address. */
  config: (address: string) => JSON.stringify({ mcpServers: { merlin: { url: address } } }),
  tip: "If merlin shows a red dot, pick Connect again.",
  /** Use Merlin in Cursor (UseInClaude.tsx): before and after the mcp.json block. */
  longSteps: ["Pick Add new MCP server, or add this to your mcp.json.", "Pick Connect next to merlin and sign in."],
} as const satisfies ExternalApp & Record<string, unknown>;

/* ---------- Google: Merlin's own consent screen at Google (contacts and calendar, read only) ---------- */

export const GOOGLE = {
  name: "Google",
  helpUrl: "https://support.google.com/accounts/answer/14012355",
  alsoUrls: ["https://support.google.com/accounts/answer/13533235"],
  lastVerified: "2026-12-05",
  steps: ["Pick your Google account.", "Google shows what Merlin asks for: contacts and calendar, read only. No Gmail.", "The first read takes a minute or two. You can keep working."],
} as const satisfies ExternalApp & Record<string, unknown>;

/* ---------- Granola: a personal API key (Settings, Connectors, API keys) ---------- */

/** Granola's last step with the button's own name ("Connect Granola", or "Connect this key" beside the sign-in). */
const granolaPaste = (button: string) => `Copy the key. It starts with grn_. Paste it below and pick ${button}.`;

export const GRANOLA = {
  name: "Granola",
  helpUrl: "https://docs.granola.ai/help-center/sharing/integrations/granola-api",
  alsoUrls: ["https://docs.granola.ai/introduction"],
  lastVerified: "2026-12-05",
  /** Where the key lives in Granola, as a path in sentences ("Copy it again from Granola, Settings, Connectors, API keys."). */
  where: "Settings, Connectors, API keys",
  steps: [
    "In the Granola desktop app, open Settings, then Connectors, then API keys.",
    "Pick Create new key. Tick Personal notes, then pick Generate API Key.",
    granolaPaste("Connect Granola"),
  ],
  /** The last step with the button's own name. */
  pasteStep: granolaPaste,
  /** Which plans can make a key. */
  plan: "Personal API keys need a Granola Business or Enterprise plan. On Enterprise, your Granola admin may have to turn on API access first.",
} as const satisfies ExternalApp & Record<string, unknown>;

/* ---------- Fathom: an API key (Settings, API Access) ---------- */

export const FATHOM = {
  name: "Fathom",
  helpUrl: "https://developers.fathom.ai/quickstart",
  alsoUrls: ["https://developers.fathom.ai/faq"],
  lastVerified: "2026-12-05",
  /** Where the key lives in Fathom, as a path in sentences. */
  where: "Settings, API Access",
  steps: ["In Fathom, open Settings, then API Access, and make a key."],
} as const satisfies ExternalApp & Record<string, unknown>;

/* ---------- Slack: a small app of the member's own with one incoming webhook ---------- */

export const SLACK = {
  name: "Slack",
  helpUrl: "https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks",
  lastVerified: "2026-12-05",
  /** Slack's page to make a new app; step 1 links its short name. */
  appsUrl: "https://api.slack.com/apps?new_app=1",
  appsLabel: "api.slack.com/apps",
  /** Where the webhook URL is in the app's settings, for "Copy it again from Incoming Webhooks." */
  where: "Incoming Webhooks",
  steps: [
    "Open api.slack.com/apps and pick Create New App. Under From scratch, pick Pick features (not Paste a manifest), then Continue.",
    "Name it Merlin alerts and pick your workspace.",
    "On \"What it can do in Slack?\", search for incoming-webhook and add it. That's the only scope it needs. Pick Continue.",
    "On \"What it can respond to in Slack?\", add nothing and pick Continue. Then create and install it.",
    "Ignore the agent prompt and credentials Slack shows next. Pick Go to App Settings, then Incoming Webhooks in the left menu, and turn on Activate Incoming Webhooks.",
    "At the bottom, pick Add New Webhook to Workspace. Choose the channel for alerts, or your own name for a DM, then pick Authorize.",
    "Copy the new URL under Webhook URLs for Your Workspace (it starts with https://hooks.slack.com/services/). The app can only post to that one channel, and it can't read anything in your Slack. Keep the URL private: anyone with it can post there.",
    "Paste it below and pick Connect Slack. Merlin sends a test message first.",
  ],
  /** The shorter way, where a workspace still has Slack's Incoming WebHooks app. */
  shortWay: "If your workspace has Slack's Incoming WebHooks app, there's a shorter way. In Slack, open Apps, find Incoming WebHooks and pick Add to Slack. Pick a channel or your DM, then copy the webhook URL and paste it above.",
} as const satisfies ExternalApp & Record<string, unknown>;

/** Every app, for the check. */
export const EXTERNAL_APPS = { linkedin: LINKEDIN, claude: CLAUDE, chatgpt: CHATGPT, claudeCode: CLAUDE_CODE, cursor: CURSOR, google: GOOGLE, granola: GRANOLA, fathom: FATHOM, slack: SLACK } as const;
export type ExternalAppKey = keyof typeof EXTERNAL_APPS;

/** How old a check may get before scripts/test-external-steps.mts fails. */
export const MAX_AGE_DAYS = 45;
