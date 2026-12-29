/**
 * The member's clients from their own files (RN_MONEY_SOW=1, lib/moneySow/app.ts):
 *
 *   add_my_clients   "Find my signed SOWs and add my clients to Merlin." The app reads the SOWs where they are, and sends each
 *                    client with the terms and the sentences they stand in. Drafts only: the member checks each one in Money.
 *
 *   draft_my_clients   "Help me add my clients to Merlin." (RN_MONEY_BUILD=1, lib/moneyBuild.ts). The app sends what the member
 *                      told it or asked it to look up. Drafts only, in no number until the member taps Keep in Money.
 *
 * Open on every plan, for this one action. Neither takes a member: the drafts are always the signed-in member's own, and each answers
 * with what the app sent and never with anything else on file.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { toldFromApp } from "../moneyBuild";
import { TOLD_INPUT, TOLD_MAX } from "../moneyTold";
import { APP_CLIENTS_MAX, AppProblem, CLIENTS_INPUT, clientsFromApp } from "../moneySow/app";
import { ToolProblem, type Ctx, type ToolOut } from "./tools";

type Run = (ctx: Ctx, work: () => Promise<ToolOut>, opts?: { anyPlan?: boolean }) => Promise<CallToolResult>;

const inWords = async (work: Promise<ToolOut>): Promise<ToolOut> => {
  try {
    return await work;
  } catch (e) {
    if (e instanceof AppProblem) throw new ToolProblem(e.message);
    throw e;
  }
};
export const addMyClients = (ctx: Ctx, a: unknown): Promise<ToolOut> => inWords(clientsFromApp(ctx.member, ctx.app, a));
export const draftMyClients = (ctx: Ctx, a: unknown): Promise<ToolOut> => inWords(toldFromApp(ctx.member, ctx.app, a));

export function registerClientTools(server: McpServer, ctx: Ctx, run: Run): void {
  server.registerTool(
    "add_my_clients",
    {
      title: "Add my clients",
      description: `Save the member's own clients, and what each one pays, as drafts they check on Merlin. From the signed SOWs and agreements the member shares, one entry for each, up to ${APP_CLIENTS_MAX} in a call. For every term copy the sentence of the SOW that says it, word for word, into quote: Merlin reads the value from that sentence, and a value that isn't written in it is left out and said back. Leave out what the SOW doesn't say; Merlin asks the member. A value still in [brackets] is not agreed: copy it with its brackets. Skip a file that isn't signed, or tell the member it isn't. Send only the sentences that hold the terms, never the whole file, and never an email address or a phone number. Only the member's own clients: there is no field for another member. It saves DRAFTS only: each client waits in Money on Merlin and joins the member's list when they tap Looks right. Show the member the drafts it returns. Private to the member. Costs and earns no credits.`,
      inputSchema: { clients: CLIENTS_INPUT },
      annotations: { title: "Add my clients", readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (a) => run(ctx, () => addMyClients(ctx, a), { anyPlan: true }),
  );
}

export function registerBuildTools(server: McpServer, ctx: Ctx, run: Run): void {
  server.registerTool(
    "draft_my_clients",
    {
      title: "Draft my clients",
      description: `Save the member's active clients, as drafts they check on Merlin, one entry for each client, up to ${TOLD_MAX} in a call. For each one: the name, what the member earns monthly from them, until when they are signed (or month to month), the notice they give, and the start date. Send what the member told you or asked you to look up, and for what you looked up say in source where it comes from. Ask the member only for what is still missing, all in one question. Leave out what they don't know, and never guess: an empty box is easy to fill on Merlin. Only the member's own clients: there is no field for another member, a person, an email address or a phone number. It saves DRAFTS only: nothing counts in Money until the member checks a row there and taps Keep. A client sent again replaces its own draft. When the member asks to fill in what they earned, send earned for each client instead: the month, the amount they were paid and where that amount comes from. Never an estimate, and never an amount with no source. Those are saved as suggestions the member checks on the Earned page. Show the member the drafts it returns. Private to the member. Costs and earns no credits.`,
      inputSchema: { clients: TOLD_INPUT },
      annotations: { title: "Draft my clients", readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (a) => run(ctx, () => draftMyClients(ctx, a), { anyPlan: true }),
  );
}
