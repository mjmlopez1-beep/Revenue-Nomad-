/**
 * The weekly pulse through the member's own assistant (lib/pulse, RN_PULSE): weekly_pulse with a client alone answers the week
 * and the goals to read against; with lines it puts the week on the member's Evidence Bank, waiting for them. Their own Claude
 * or ChatGPT reads the calls it can reach already, so it costs nothing at Merlin and needs no yes there: Merlin gets the
 * lines and the names of the calls, never the words of them. Nothing is sent to the client from here.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { EvidenceProblem } from "../evidence/types";
import { ownWeekKit, saveOwnWeek } from "../pulse/store";
import { PULSE_KEEP as K } from "../pulse/types";
import { ToolProblem, type Ctx, type ToolOut } from "./tools";

type Run = (ctx: Ctx, work: () => Promise<ToolOut>) => Promise<CallToolResult>;
interface Args {
  client: string;
  lines?: { kind: "goal" | "other" | "next"; state?: "done" | "going" | "not_started"; what: string; detail?: string; who?: "me" | "team" | "unknown"; due?: string; call_title: string; call_day: string }[];
  praise?: { quote: string; call_title: string; call_day: string }[];
}
const HOW = [
  "Find this client's calls of that week in the member's own meeting notes: by the client's people on the invite, then by its name in the title or the notes. If you are not sure a call was with this client, ask the member.",
  "Read each one. Take a line only when it was said on the call, and use every number exactly as it was said.",
  "Compare the week with the goals here. Never add a goal nobody set.",
  "Leave out one-to-ones, prices and discounts, staffing, other clients, health, private matters and how a person performs.",
  "Call weekly_pulse again with the lines, each with the title and day of its call. If the week was quiet, say so and send nothing.",
];

export async function weeklyPulseTool(ctx: Ctx, a: Args): Promise<ToolOut> {
  try {
    if (!a.lines?.length && !a.praise?.length) return { ...(await ownWeekKit(ctx.member.token, a.client, { origin: ctx.origin })), how: HOW };
    const r = await saveOwnWeek(
      ctx.member.token,
      {
        client: a.client,
        lines: (a.lines ?? []).map((l) => ({ kind: l.kind, state: l.state === "not_started" ? "not" : (l.state ?? "done"), what: l.what, detail: l.detail, who: l.who === "me" ? "you" : l.who, due: l.due, call_title: l.call_title, call_day: l.call_day })),
        praise: a.praise,
      },
      ctx.app ?? "",
      { origin: ctx.origin },
    );
    return {
      client: r.client,
      lines_saved: r.saved,
      kept_private: r.leftOut,
      message: r.saved ? "The week is in the member's Evidence Bank. Nothing was sent." : "No line was saved: each one needs the title and day of its call.",
      next: "Tell the member the week is ready in Evidence Bank, where they check it and choose whether it goes to their client.",
    };
  } catch (e) {
    if (e instanceof EvidenceProblem) throw new ToolProblem(e.upgrade ? `${e.message} ${e.upgrade}` : e.message);
    throw e;
  }
}

export function registerPulseTools(server: McpServer, ctx: Ctx, run: Run): void {
  const call = { call_title: z.string().max(K.title).describe("The title of the call it was said on."), call_day: z.string().describe("The day of that call, like 2026-12-16.") };
  server.registerTool(
    "weekly_pulse",
    {
      title: "Write a client's week",
      description:
        "Write the member's week with one client from their calls, for the member to check in Evidence Bank. Call it first with the client alone: it answers the week, the goals to read against and how to read. Then read the client's calls you can reach in the member's own notes and call it again with the lines. Every line needs the call it was said on, and every number exactly as it was said: never round, add up, estimate or make one up. Never send anything to the client: the member checks the week and taps send in Merlin. On the plan with Evidence Bank (the trial included).",
      inputSchema: {
        client: z.string().max(120).describe("The client company's name, as the member gives it."),
        lines: z
          .array(
            z.object({
              kind: z.enum(["goal", "other", "next"]).describe("goal: one of the goals given, or agreed on a call for this week. other: anything else that was done. next: agreed for later."),
              state: z.enum(["done", "going", "not_started"]).optional().describe("done only when a call says it is finished."),
              what: z.string().max(K.what).describe('The fact, in a few words: "12 meetings booked".'),
              detail: z.string().max(K.detail).optional().describe("One short detail."),
              who: z.enum(["me", "team", "unknown"]).optional().describe("me: the member did it. team: the client's people did. Only as the call says."),
              due: z.string().max(40).optional().describe('When it is due, as it was said: "by Friday".'),
              ...call,
            }),
          )
          .max(K.lines)
          .optional()
          .describe("Leave out on the first call."),
        praise: z.array(z.object({ quote: z.string().max(K.quote).describe("What was said about the member's work, word for word."), ...call })).max(K.praise).optional().describe("Never guess who said it: the member says so."),
      },
      annotations: { title: "Write a client's week", readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (a) => run(ctx, () => weeklyPulseTool(ctx, a as Args)),
  );
}
