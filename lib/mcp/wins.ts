/**
 * The record of wins in the member's own assistant (lib/wins, RN_PULSE_WINS): add_win puts one line on their record at a
 * client. The member's own Claude or ChatGPT reads what it can reach already (a call, a mail, a chat); Merlin gets the one
 * line and the name of the call, never the words of it. Only the member sees a win added here unless they said their client
 * may. Behind Agent access's switches, on the plan with Evidence Bank.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { EvidenceProblem } from "../evidence/types";
import { addWin } from "../wins/store";
import { WINS_KEEP as K } from "../wins/types";
import { ToolProblem, type Ctx, type ToolOut } from "./tools";

type Run = (ctx: Ctx, work: () => Promise<ToolOut>) => Promise<CallToolResult>;

interface Args {
  client: string;
  day: string;
  what: string;
  detail?: string;
  call_title?: string;
  call_day?: string;
  client_may_see?: boolean;
}

export async function addWinTool(ctx: Ctx, a: Args): Promise<ToolOut> {
  try {
    const r = await addWin(
      ctx.member.token,
      { client: a.client, day: a.day, what: a.what, detail: a.detail, see: a.client_may_see === true ? "client" : "you", call: a.call_title ? { title: a.call_title, day: a.call_day } : undefined },
      { origin: ctx.origin, agent: ctx.app ?? "" },
    );
    const c = r.clients.find((x) => x.id === r.clientId);
    return {
      saved: r.added,
      client: c?.name ?? null,
      message: r.added ? "The win is in the member's record." : "That win was in the member's record already.",
      wins_there: (c?.wins ?? []).slice(0, 40).map((w) => ({ day: w.day, what: w.what, detail: w.detail || null, who_sees_it: w.see === "client" ? "The member and the client" : "Only the member", from: w.source })),
      next: "Add the next win the same way. When done, tell the member how many you added and at which client. They can change or remove each one in Evidence Bank.",
    };
  } catch (e) {
    if (e instanceof EvidenceProblem) throw new ToolProblem(e.upgrade ? `${e.message} ${e.upgrade}` : e.message);
    throw e;
  }
}

export function registerWinTools(server: McpServer, ctx: Ctx, run: Run): void {
  server.registerTool(
    "add_win",
    {
      title: "Add a win",
      description:
        "Add one win to the member's record at a client: the day, what went well in a few words, one short detail, and the call it came from. Use only what the member said or what was said on a call or written in a mail you can read, and use every number exactly as it was said: never round, add up, estimate or make one up, and leave out a win nobody said. Leave out prices, discounts, staffing, one-to-ones, other clients, health, private matters and anything about how a person performs, unless the member asks for that line. Only the member sees a win added here; set client_may_see only when they say their client may see it. One call per win; the same win on the same day is kept once. On the plan with Evidence Bank (the trial included).",
      inputSchema: {
        client: z.string().max(K.name).describe("The client company's name, as the member gives it."),
        day: z.string().describe("The day it happened, like 2026-12-16."),
        what: z.string().max(K.what).describe('What went well, in a few words: "12 meetings booked in the first month".'),
        detail: z.string().max(K.detail).optional().describe('One short detail: "Shown to the whole team".'),
        call_title: z.string().max(K.title).optional().describe("The title of the call it was said on, when there was one."),
        call_day: z.string().optional().describe("The day of that call, like 2026-12-16."),
        client_may_see: z.boolean().optional().describe("True only when the member says their client may see it. False by default."),
      },
      annotations: { title: "Add a win", readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (a) => run(ctx, () => addWinTool(ctx, a)),
  );
}
