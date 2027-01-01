/**
 * Set-up's "Let Claude or ChatGPT draft it" (owner, 2026-12-04): where its buttons go and how often it asks whether
 * Merlin is connected yet. Neither app offers a link that fills in a custom connector, so the buttons open the page
 * where one is added (Claude Help Center "Get started with custom connectors using remote MCP": Customize >
 * Connectors; OpenAI Help Center "Connecting custom MCP servers in ChatGPT": Plugins), checked December 2026.
 */
import { CHATGPT, CLAUDE } from "../../lib/externalSteps";

export type App = "claude" | "chatgpt";
/** Where "Open Claude" and "Open ChatGPT" go: the page that adds a custom connector (lib/externalSteps.ts). */
export const CONNECT_PAGE = { claude: CLAUDE.page, chatgpt: CHATGPT.page } as const;
/** Where "Open a new chat" goes. */
export const NEW_CHAT = { claude: "https://claude.ai/new", chatgpt: "https://chatgpt.com/" } as const;
/** How often the connect screen asks whether Merlin is connected yet, while the page is in view. */
export const CONNECT_POLL_MS = 4000;
export const appName = (a: App) => (a === "claude" ? "Claude" : "ChatGPT");
