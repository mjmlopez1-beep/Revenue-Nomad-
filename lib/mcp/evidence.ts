/**
 * Evidence Bank in the member's own assistant (lib/evidence): their case studies, how close each
 * is to a company, and saving one, which asks first like the proposal tools.
 *
 *   list_evidence        the member's cases: the client as its label unless they named it, the problem, what they
 *                        did, the numbers as they typed them, the type of work
 *   match_evidence       their ready cases ranked for one company (its id): Same, Close or Different, with what is
 *                        the same and what differs, in words. Never a percentage, never a credit
 *   save_evidence_case   a new case or a change, saved at once as a private draft marked Check this (owner, 2026-12-17:
 *                        no waiting room). Never used anywhere until the member taps Looks right in Merlin. Merlin's
 *                        record of the member's seat wins on its title and dates, and the case says what differed
 *
 * Close only (the trial counts): on Free and Pro each says so with the upgrade link. Never a
 * client's name unless the member named it, never an internal id or the seat's company id, and
 * nothing of another member's.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { loadSeed, loadState, type Seed, type State } from "../table";
import { asPrinted } from "../evidence/printed";
import { publicBase } from "../links";
import { upgradeUrl } from "../plan";
import { CLOSE_EVIDENCE, EvidenceProblem, caseIn, evidenceOpen, listEvidence, matchEvidence, quoteOut, safeText, saveCase } from "../evidence/store";
import { whoOf } from "../evidence/draft";
import { CASE_MOTIONS, CHECK_THIS, LOOKS_RIGHT, PROBLEMS, blanksIn, caseWords, datesOf, type EvidenceCase } from "../evidence/types";
import { FIT_CATEGORIES } from "../evidence/tags";
import { caseReady } from "../evidence/quality";
import { ToolProblem, type Ctx, type ToolOut } from "./tools";
import { closeTierName } from "../billing/rules";

type Run = (ctx: Ctx, work: () => Promise<ToolOut>) => Promise<CallToolResult>;

const wrap = async <T>(work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (e) {
    if (e instanceof EvidenceProblem) throw new ToolProblem(e.upgrade ? `${e.message} ${e.upgrade}` : e.message);
    throw e;
  }
};
const base = (ctx: Ctx) => (publicBase() ?? ctx.origin ?? "").replace(/\/$/, "");
const planOff = (ctx: Ctx): ToolOut => ({
  can_use: false,
  plan: `${CLOSE_EVIDENCE} ${upgradeUrl(base(ctx), "evidence")}`,
  next: `Tell the member Evidence Bank is on ${closeTierName()}, and give them the link. Don't write a case for Merlin: it can't be saved on their plan.`,
});

/** A case as the connector gives it: hidden-client-safe, nobody who took their name off (../evidence/printed.ts), no internal or company id. */
export function caseOut(seed: Seed, s: State, c0: EvidenceCase): ToolOut {
  const c = asPrinted(seed, s, c0);
  const t = (x: string) => safeText(c, x);
  return {
    case_id: c.id,
    status: caseReady(c) ? "Ready" : "Draft",
    title: t(c.title),
    client: whoOf(c),
    client_named: c.clientNamed && !!c.clientName,
    role: c.role || null,
    function: c.fn || null,
    dates: datesOf(c.start, c.end) || null,
    hours_a_week: c.hours || null,
    industry: c.industry || null,
    size: c.size || null,
    revenue: c.revenue || null,
    motion: c.motion || null,
    sold_to: t(c.soldTo) || null,
    problems: c.problems.map(t),
    type_of_work: [...c.workType],
    numbers: c.outcomes.map((o) => ({ what: t(o.k), before: o.before, after: o.after, ...(o.unit ? { unit: o.unit } : {}) })),
    worked_with: c.workedWith.map((w) => t(w.title)),
    answers: { problem: t(c.answers.problem), what_i_did: t(c.answers.did), numbers: t(c.answers.numbers) },
    how_long: t(c.took ?? "") || null,
    quote: quoteOut(c) ?? null,
    blanks_left: blanksIn(...caseWords(c)).map(t),
    waiting_for_review: !!c.review,
    check_this: (c.checks ?? []).map(t),
    text: t(c.text),
    on_my_card: c.showOnCard,
    used_in_proposals: c.usedIn.length,
  };
}

export async function listEvidenceTool(ctx: Ctx, a: { status?: "ready" | "draft" | "all" }): Promise<ToolOut> {
  const v = await wrap(() => listEvidence(ctx.member.token, { origin: ctx.origin }));
  if (!v.canUse) return { ...planOff(ctx), cases_kept: v.kept };
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const want = a.status ?? "all";
  const cases = v.cases
    .filter((c) => want === "all" || c.status === want)
    .map((c) => caseIn(s, ctx.member.id, c.id))
    .filter((c): c is EvidenceCase => !!c)
    .map((c) => caseOut(seed, s, c));
  return {
    can_use: true,
    cases,
    total: v.cases.length,
    limit: v.limit,
    about:
      "The member's own case studies, private to them. A client reads as its label (\"A health care company, $20M to $50M\") unless the member named it: never guess or add a client's name. Numbers are only the ones the member typed. Use a ready case as proof in a proposal; match_evidence says which fits a company.",
  };
}

export async function matchEvidenceTool(ctx: Ctx, a: { company_id: string }): Promise<ToolOut> {
  if (!a.company_id) throw new ToolProblem("Pass the company's id, from search_companies or get_company.");
  const v = await wrap(async () => {
    const s = await loadState();
    if (!evidenceOpen(s, ctx.member.id)) return null;
    return matchEvidence(ctx.member.token, { companyId: a.company_id }, { origin: ctx.origin });
  });
  if (!v) return planOff(ctx);
  if (!("cases" in v)) throw new ToolProblem("Pass one company's id.");
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const titleOf = (r: { caseId: string; title: string }) => ((c) => (c ? safeText(c, asPrinted(seed, s, c).title) : r.title))(caseIn(s, ctx.member.id, r.caseId));
  return {
    can_use: true,
    company_id: a.company_id,
    ranked: v.cases.map((r) => ({ case_id: r.caseId, title: titleOf(r), match: r.label, same: r.same, different: r.diff, closest: r.closest })),
    drafts_skipped: v.skipped,
    about: "Same, Close or Different, from the company's free facts (industry, size, revenue, how it sells) and its signals on file, in words. Never a percentage, and it costs no credit. A locked company stays locked: describe it by its facts, never guess its name.",
  };
}

interface SaveArgs {
  case_id?: string;
  title?: string;
  story?: string;
  problem?: string;
  what_i_did?: string;
  numbers?: string;
  result?: string;
  how_long?: string;
  quote?: string;
  quote_by?: string;
  quote_title?: string;
  quote_where?: string;
  client_named?: boolean;
  client_name?: string;
  client_label?: string;
  role?: string;
  function?: string;
  start?: string;
  end?: string;
  industry?: string;
  size?: string;
  revenue?: string;
  motion?: string;
  sold_to?: string;
  problems?: string[];
  type_of_work?: string[];
  worked_with?: string[];
  ready?: boolean;
  confirm?: boolean;
}

export async function saveEvidenceTool(ctx: Ctx, a: SaveArgs): Promise<ToolOut> {
  const s = await loadState();
  if (!evidenceOpen(s, ctx.member.id)) return planOff(ctx);
  const answers = Object.fromEntries(
    (
      [
        ["problem", a.problem],
        ["did", a.what_i_did],
        ["numbers", a.numbers ?? a.result],
      ] as const
    ).filter(([, v]) => v !== undefined),
  );
  const input: Record<string, unknown> = {
    ...(a.case_id ? { id: a.case_id } : {}),
    ...(a.title !== undefined ? { title: a.title } : {}),
    ...(a.story !== undefined ? { text: a.story } : {}),
    ...(Object.keys(answers).length ? { answers } : {}),
    ...(a.client_named !== undefined ? { clientNamed: a.client_named } : {}),
    ...(a.client_name !== undefined ? { clientName: a.client_name } : {}),
    ...(a.client_label !== undefined ? { clientLabel: a.client_label } : {}),
    ...(a.role !== undefined ? { role: a.role } : {}),
    ...(a.function !== undefined ? { fn: a.function } : {}),
    ...(a.start !== undefined ? { start: a.start } : {}),
    ...(a.end !== undefined ? { end: a.end } : {}),
    ...(a.industry !== undefined ? { industry: a.industry } : {}),
    ...(a.size !== undefined ? { size: a.size } : {}),
    ...(a.revenue !== undefined ? { revenue: a.revenue } : {}),
    ...(a.motion !== undefined ? { motion: a.motion } : {}),
    ...(a.sold_to !== undefined ? { soldTo: a.sold_to } : {}),
    ...(a.problems !== undefined ? { problems: a.problems } : {}),
    ...(a.type_of_work !== undefined ? { workType: a.type_of_work } : {}),
    ...(a.worked_with !== undefined ? { workedWith: a.worked_with } : {}),
    ...(a.how_long !== undefined ? { took: a.how_long } : {}),
    ...(a.quote !== undefined || a.quote_by !== undefined || a.quote_title !== undefined ? { quote: { text: a.quote ?? "", by: a.quote_by ?? "", title: a.quote_title ?? "", where: a.quote_where ?? "" } } : {}),
    ...(a.ready !== undefined ? { status: a.ready ? "ready" : "draft" } : {}),
  };
  const who = { origin: ctx.origin, agent: ctx.app ?? "" };
  // No waiting room (owner, 2026-12-17): every call saves the case straight into Merlin as a private draft marked
  // Check this. confirm is no longer needed; a call with confirm: false still saves, so nothing waits in the chat.
  const v = await wrap(() => saveCase(ctx.member.token, input, who));
  const c = caseIn(await loadState(), ctx.member.id, v.id);
  const left = c ? blanksIn(...caseWords(c)).length : 0;
  const checks = c?.checks ?? [];
  const page = `${base(ctx)}/?p=evidence`;
  return {
    saved: true,
    confirmed: true,
    status: "Draft",
    message: `${a.case_id ? "Saved the change" : "Saved the case study"} in the member's Evidence Bank as a private draft marked ${CHECK_THIS}. It is used nowhere until the member taps ${LOOKS_RIGHT} in Merlin${left ? `, after filling the ${left === 1 ? "blank" : `${left} blanks`}` : ""}.${checks.length ? ` Merlin's record of the member's seat there won: ${checks.join("; ")}.` : ""}`,
    case: c ? caseOut(await loadSeed(), await loadState(), c) : { case_id: v.id },
    next: `Save the next case the same way. When done, tell the member how many you saved, that each waits in Merlin's Evidence Bank (${page}) marked ${CHECK_THIS}, which blanks are left, and any line in check_this. Never call a case ready: only the member marks it ready in Merlin.`,
  };
}

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
/** Saving a case can change one already saved. */
const CHANGE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;

export function registerEvidenceTools(server: McpServer, ctx: Ctx, run: Run): void {
  server.registerTool(
    "list_evidence",
    {
      title: "My Evidence Bank",
      description:
        "The member's own case studies in Merlin's Evidence Bank: for each, the client (as its label, like \"A health care company, $20M to $50M\", unless the member named it), the role and dates, the problem, what they did, the before and after numbers exactly as they typed them, and the type of work. Private to the member. Never add or guess a client's name. Close (the trial included).",
      inputSchema: { status: z.enum(["ready", "draft", "all"]).optional().describe("Ready cases, drafts, or all (default).") },
      annotations: { title: "My Evidence Bank", ...READ },
    },
    (a) => run(ctx, () => listEvidenceTool(ctx, a)),
  );
  server.registerTool(
    "match_evidence",
    {
      title: "Match my evidence to a company",
      description:
        "The member's ready cases ranked for one company: Same, Close or Different, with what is the same and what differs, in words, from the company's free facts (industry, size, revenue, how it sells) and its signals on file (founder-led, why it hired before, an open role, a seat that ended). Never a percentage, and it costs no credit. Works on a locked company too, which stays locked. Use the closest case as proof in a proposal. Close (the trial included).",
      inputSchema: { company_id: z.string().describe("The company's id (from search_companies, list_open_roles or get_company).") },
      annotations: { title: "Match my evidence", ...READ },
    },
    (a) => run(ctx, () => matchEvidenceTool(ctx, a)),
  );
  server.registerTool(
    "save_evidence_case",
    {
      title: "Save a case to my Evidence Bank",
      description: `Save a case study to the member's Evidence Bank, or change one (case_id from list_evidence), from what the member told you or what you found in their own email or your memory of their work. Before you draft, look through the member's earlier chats, projects and files with you for case studies or write-ups of this work they already have, and use the fullest one: carry every number, step, name and quote over as written, never shorter, and put the whole write-up in story. Include: the client company, their role, the dates, the problem, what they did, the result (numbers only as the member or the source said them: never invent, round or estimate one), how long it took, and a quote from someone who can vouch for it. Where you aren't sure, leave a clearly marked blank in square brackets, like [add the result number] or [add a quote], and leave a date out rather than guess it. Each call saves straight into Merlin as a private draft marked ${CHECK_THIS}: no need to ask first, and nothing is used in outreach, matching or proposals until the member taps ${LOOKS_RIGHT} in Merlin. Where the member holds or held a seat at that company, Merlin's record of the seat's title and dates wins, and the case notes what differed for the member to check. The client stays hidden by default and reads as its label; set client_named only when the member asks. One call per case study. On the plan with Evidence Bank (the trial included).`,
      inputSchema: {
        case_id: z.string().optional().describe("A case to change, from list_evidence. Leave out for a new case."),
        title: z.string().optional().describe("A short plain title, without the client's name."),
        story: z.string().optional().describe("The whole case study as one write-up, in full, as the member's earlier write-up has it (up to 4,000 characters): the situation, what the member did step by step, the results and the quote. Never shortened or summarized."),
        problem: z.string().optional().describe("What was broken or stuck when the member arrived, in their words."),
        what_i_did: z.string().optional().describe("What the member did, in their words."),
        numbers: z.string().optional().describe('The result, before and after, as the member or the source said them: "Win rate went from 22% to 31%. Sales cycle went from 94 days to 61 days." A blank like [add the result number] where unsure.'),
        result: z.string().optional().describe("The same as numbers (either one)."),
        how_long: z.string().optional().describe('How long the result took: "6 months".'),
        quote: z.string().optional().describe("A quote from someone who can vouch for the work, word for word as they wrote or said it. Never made up."),
        quote_by: z.string().optional().describe("Who said it: their name."),
        quote_title: z.string().optional().describe("Their title: CEO."),
        quote_where: z.string().optional().describe("Where that person is based (a city and state), when known."),
        client_named: z.boolean().optional().describe("Name the client wherever the case is used. Only when the member asks. False by default."),
        client_name: z.string().optional().describe("The client company's name, as the member or their own email gives it. Kept private to the member; out of proposals unless client_named."),
        client_label: z.string().optional().describe('How the client reads while hidden, like "A health care company, $20M to $50M". Never the name.'),
        role: z.string().optional(),
        function: z.string().optional(),
        start: z.string().optional().describe("The start month, like 2024-02."),
        end: z.string().optional().describe("The end month, like 2024-12, or Ongoing."),
        industry: z.string().optional(),
        size: z.string().optional().describe("Employees: 1–10, 11–50, 51–200, 201–500, 501–1,000, 1,001+."),
        revenue: z.string().optional().describe("Pre-revenue, Under $1M, $1M–$5M, $5M–$20M, $20M–$50M, $50M+."),
        motion: z.string().optional().describe(`How the client sold: ${CASE_MOTIONS.join(", ")}.`),
        sold_to: z.string().optional().describe("Who the client sells to."),
        problems: z.array(z.string()).optional().describe(`What the client needed, any of: ${PROBLEMS.join(", ")}, or the member's own words.`),
        type_of_work: z.array(z.string()).optional().describe(`Type of work tags, filed under: ${FIT_CATEGORIES.join(", ")}, Finance, Technology. The member's own words work too.`),
        worked_with: z.array(z.string()).optional().describe("Titles only, never names: CEO, 4 account executives."),
        ready: z.boolean().optional().describe("Ignored: only the member marks a case ready, in Merlin."),
        confirm: z.boolean().optional().describe("Not needed: every call saves the case as a draft for the member to check."),
      },
      annotations: { title: "Save a case", ...CHANGE },
    },
    (a) => run(ctx, () => saveEvidenceTool(ctx, a)),
  );
}
