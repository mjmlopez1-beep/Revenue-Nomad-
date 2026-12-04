/**
 * The apps a member connects Merlin to, as plain data (Agent access and Settings › Connections both
 * read it, scripts/test-conn-cards.mts checks it): which kind a connected app is, by the name it
 * registered, and the current steps in each app's own words (checked December 2026).
 *   Claude    Settings, Connectors, Add custom connector, paste the address, Add, then Connect and Allow.
 *             Already added once: Claude says "You already have a connector with this URL"; the
 *             member finds Merlin in Connectors and presses Connect.
 *   ChatGPT   Settings, Apps & Connectors (Plugins), Add custom connector (MCP), paste the address, sign in.
 *   Claude Code and Cursor: for developers, one line, under the two apps.
 */
export type Kind = "claude" | "chatgpt" | "code" | "cursor";
/** The two apps a member connects on Connections, each its own card with its own status. */
export type AppKind = "claude" | "chatgpt";

/** Which kind a connected app is, by the name it registered. */
export function kindOf(name: string): Kind | null {
  if (/claude\s*code/i.test(name)) return "code";
  if (/cursor/i.test(name)) return "cursor";
  if (/chatgpt|openai/i.test(name)) return "chatgpt";
  if (/claude/i.test(name)) return "claude";
  return null;
}

/** The page in each app where a custom connector is added (app/onboard/connectApps.ts has the same two). */
export const APP_PAGE: Record<AppKind, string> = { claude: "https://claude.ai/customize/connectors", chatgpt: "https://chatgpt.com/plugins" };
export const APP_NAME: Record<AppKind, string> = { claude: "Claude", chatgpt: "ChatGPT" };

/** Each app's steps after the address is copied, short, in the app's own words. */
export const APP_STEPS: Record<AppKind, readonly string[]> = {
  claude: ["In Claude, open Settings, then Connectors.", "Pick Add custom connector, paste the Merlin link and pick Add.", "Pick Connect, then Allow."],
  chatgpt: ["In ChatGPT, open Settings, then Apps & Connectors (Plugins).", "Pick Add custom connector (MCP) and paste the Merlin link.", "Sign in to Merlin and allow it."],
};
/** When Claude says the link is already there. */
export const CLAUDE_ALREADY = "Claude says \u201cYou already have a connector with this URL\u201d? Open Connectors, find Merlin in the list and press Connect.";
/** The one line on Claude Code and Cursor: what they are for. */
export const DEV_LINE = "Claude Code and Cursor take the same link, so you can ask Merlin from your code editor.";

/** How often a card that waits for an app asks whether it is connected yet, while the page is in view. */
export const APP_POLL_MS = 4000;
/** And for how long, after the last tap (then Check the connection asks again). */
export const APP_POLL_FOR_MS = 10 * 60_000;

/**
 * The request to paste into the app once it is connected: the one thing that turns the connection
 * into people and warm paths (save_my_network, only while Your network is on) and, before set-up is
 * finished, a draft of the set-up (set_up_my_merlin). Without either, a first question.
 */
export function appRequest(x: { network: boolean; setUp: boolean; firstQ: string }): string {
  if (x.network && !x.setUp) return "Use Merlin to save my network from my email and set up my Merlin.";
  if (x.network) return "Use Merlin to save my network: look through my email for the people I work with and save who I know at each company.";
  if (!x.setUp) return "Use Merlin to set up my Merlin from what you know about my work.";
  return x.firstQ;
}
