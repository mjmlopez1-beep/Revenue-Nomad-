/**
 * The apps a member connects Merlin to, as plain data (Agent access and Settings › Connections both
 * read it, scripts/test-conn-cards.mts checks it): which kind a connected app is, by the name it
 * registered, and the current steps in each app's own words (lib/externalSteps.ts, with each app's help
 * page and the day the steps were last checked).
 *   Claude    Customize, Connectors, + Add, Add custom connector, paste the address, Continue, Add, then Connect and Allow.
 *             Already added once: Claude says "You already have a connector with this URL"; the
 *             member finds Merlin in Connectors and presses Connect.
 *   ChatGPT   Plugins, the plus button, Add custom MCP server, name it, paste the address, OAuth, Create as a plugin, sign in.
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

import { CHATGPT, CLAUDE } from "../../../lib/externalSteps";

/** The page in each app where a custom connector is added (app/onboard/connectApps.ts reads the same two). */
export const APP_PAGE: Record<AppKind, string> = { claude: CLAUDE.page, chatgpt: CHATGPT.page };
export const APP_NAME: Record<AppKind, string> = { claude: "Claude", chatgpt: "ChatGPT" };

/** Each app's steps after the address is copied, short, in the app's own words (lib/externalSteps.ts). */
export const APP_STEPS: Record<AppKind, readonly string[]> = { claude: CLAUDE.steps, chatgpt: CHATGPT.steps };
/** When Claude says the link is already there. */
export const CLAUDE_ALREADY = CLAUDE.already;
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
  if (x.network && !x.setUp) return "Use Merlin to do two things. Save my network: look through my email for the people I work with, and save who I know at each company. Then set up my Merlin from what you know about my work. Never send Merlin any email text.";
  if (x.network) return "Use Merlin to save my network: look through my email for the people I work with and save who I know at each company. Never send Merlin any email text.";
  if (!x.setUp) return "Use Merlin to set up my Merlin from what you know about my work.";
  return x.firstQ;
}
