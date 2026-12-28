/**
 * The member's clients from their own files (RN_MONEY_SOW=1, lib/moneySow/app.ts):
 *
 *   add_my_clients   "Find my signed SOWs and add my clients to Merlin." The app reads the SOWs where they are, and sends each
 *                    client with the terms and the sentences they stand in. Drafts only: the member checks each one in Money.
 *
 * Open on every plan, for this one action. It takes no member: the drafts are always the signed-in member's own, and it answers
 * with what the app sent and never with anything else on file.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { APP_CLIENTS_MAX, AppProblem, CLIENTS_INPUT, clientsFromApp } from "../moneySow/app";
import { ToolProblem, type Ctx, type ToolOut } from "./tools";

type Run = (ctx: Ctx, work: () => Promise<ToolOut>, opts?: { anyPlan?: boolean }) => Promise<CallToolResult>;

export async function addMyClients(ctx: Ctx, a: unknown): Promise<ToolOut> {
  try {
    return await clientsFromApp(ctx.member, ctx.app, a);
  } catch (e) {
    if (e instanceof AppProblem) throw new ToolProblem(e.message);
    throw e;
  }
}

export function registerClientTools(server: McpServer, ctx: Ctx, run: Run): void {
  server.registerTool(
    "add_my_clients",
    {
      title: "Add my clients",
      description: `Save the member's own clients, and what each one pays, as drafts they check on Merlin. Look for their signed SOWs and agreements in the files they gave you or connected to you (Google Drive, Dropbox, a project, this chat), read each one, and send one entry for each, up to ${APP_CLIENTS_MAX} in a call. For every term copy the sentence of the SOW that says it, word for word, into quote: Merlin reads the value from that sentence, and a value that isn't written in it is left out and said back. Leave out what the SOW doesn't say; Merlin asks the member. A value still in [brackets] is not agreed: copy it with its brackets. Skip a file that isn't signed, or tell the member it isn't. Send only the sentences that hold the terms, never the whole file, and never an email address or a phone number. Only the member's own clients: there is no field for another member. It saves DRAFTS only: each client waits in Money on Merlin and joins the member's list when they tap Looks right. Show the member the drafts it returns. Private to the member. Costs and earns no credits.`,
      inputSchema: { clients: CLIENTS_INPUT },
      annotations: { title: "Add my clients", readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (a) => run(ctx, () => addMyClients(ctx, a), { anyPlan: true }),
  );
}
