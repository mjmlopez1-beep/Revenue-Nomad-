/**
 * Merlin for the rebuilt Proposals (RN_PROPOSALS3): the same Anthropic Messages API, key,
 * model (RN_AI_MODEL), consent and metering as lib/proposals/draft.ts, with a JSON schema for each
 * answer. Four requests: the short outline from a call, a correction to the outline, the block page
 * (streamed), and "Ask Merlin" on one block.
 *
 * The model never does sums and never sets a total: it names fee rows as the call said them, and
 * lib/proposals/p3/money.ts works out everything else. What it writes is checked afterwards
 * (check.ts): a figure or quote that is not in the sources is taken out or marked to confirm.
 * The call's text is used for the request only; it is never stored or logged.
 */
import Anthropic from "@anthropic-ai/sdk";
import { tableInternals as T, type State } from "../../table";
import { aiConfigured, aiModel, aiTestBase } from "../aiConfig";
import { AI_PACK_LINK, budgetOf, chargeIn, newProposalGate, usedUpWords } from "../aiUsage";
import { AI_CONSENT, AI_OFF, AI_PLAN, agreeToAi, agreedAt } from "../draft";
import { ProposalProblem } from "../store";
import { sectionsSoFar } from "../streamParse";
import type { Progress } from "../live";
import { BLOCK_KINDS } from "./types";
import { parseOwn } from "../../ownKeys";

const str = { type: "string" } as const;
const int = { type: "integer" } as const;
const bool = { type: "boolean" } as const;
const obj = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties }) as const;
const arr = (items: unknown) => ({ type: "array", items }) as const;

const ROW = obj({ label: str, amount: int, cadence: { type: "string", enum: ["monthly", "one-time"] }, from_month: int, to_month: int, optional: bool, default_on: bool, credit: bool, said_at: str, option: str });
const OPTION = obj({ name: str, about: str });
const SECTION = obj({ kind: { type: "string", enum: [...BLOCK_KINDS] }, title: str, line: str });
export const OUTLINE_SCHEMA = obj({
  title: str,
  role: str,
  company: str,
  signer: obj({ name: str, title: str, email: str }),
  start: str,
  days_a_week: str,
  term_months: int,
  notice_days: int,
  sections: arr(SECTION),
  money_rows: arr(ROW),
  options: arr(OPTION),
  quotes: arr(obj({ at: str, who: str, text: str })),
});
export const EDIT_SCHEMA = obj({ role: str, start: str, days_a_week: str, term_months: int, notice_days: int, sections: arr(SECTION), money_rows: arr(ROW), options: arr(OPTION), changes: arr(str) });
export const BUILD_SCHEMA = obj({ blocks: arr(obj({ block_id: str, title: str, body: str, heading: str, quotes: arr(obj({ text: str, who: str })) })) });
export const ASK_SCHEMA = obj({ heading: str, body: str });

export interface OutlineOut {
  title: string;
  role: string;
  company: string;
  signer: { name: string; title: string; email: string };
  start: string;
  days_a_week: string;
  term_months: number;
  notice_days: number;
  sections: { kind: string; title: string; line: string }[];
  money_rows: { label: string; amount: number; cadence: string; from_month: number; to_month: number; optional: boolean; default_on: boolean; credit: boolean; said_at: string; option?: string }[];
  /** Ways to work together, most complete first. Empty or one: a single engagement. */
  options?: { name: string; about: string }[];
  quotes: { at: string; who: string; text: string }[];
}
export type EditOut = Pick<OutlineOut, "role" | "start" | "days_a_week" | "term_months" | "notice_days" | "sections" | "money_rows" | "options"> & { changes: string[] };
export interface BuildOut {
  blocks: { block_id: string; title: string; body: string; heading: string; quotes: { text: string; who: string }[] }[];
}

const RULES = `Rules that always hold:
- Use only what is in the material you are given: the call, the writer's own cases, their terms, the company's facts and what the writer typed. Never add a number, a percentage, a result, a client name, a quote or a contract term that is not there. If something is needed and missing, leave it out.
- A quote is the speaker's exact words from the call, or it is not written.
- Never do arithmetic on fees and never state a total, a term total or an amount due. Fees are rows; Merlin's code adds them up.
- Plain, short sentences in the writer's voice. No em dashes. No sales words.`;

export const OUTLINE_SYSTEM = `You plan a client proposal for a fractional executive from their discovery call. Return a short outline only, not the proposal: the sections it should have for this engagement (one line each on what the section will say), the fee rows exactly as said on the call, who signs, the term and the start.

${RULES}
- money_rows: one row for each fee the call states. amount is whole dollars as said (a fee said in words counts: "eighteen thousand five hundred" is 18500). A fee the call mentions without a clear figure gets amount 0. Never use a market rate or a typical fee. from_month and to_month are the months of the term a monthly fee applies to (0 for the whole term): "18,500 for months one to three, then 14,000" is two rows. A deposit or paid diagnostic that is credited against later invoices has credit true. An add-on the client may take has optional true and default_on false. said_at is the call's timestamp for that line, or "".
- options: only when the call discussed two or three distinct ways to work together (for example a full operating role and a lighter advisory one). List them most complete first, each with a short name and one line. Each fee row then names its option in "option" (the option's name), or "" when the fee applies whichever is picked. Never give an option a price the call did not state: use amount 0. With one way to work, return no options.
- term_months and notice_days: as said, else 0. start: as said ("Monday, January 11"), else "". days_a_week: as said ("2.5 days a week"), else "".
- signer: the person at the client who signs. They may not have been on the call; use the name the call gives for who signs, with an email only if the call states it. Else empty strings.
- sections: choose from cover, summary, heard, outcomes, plan, how, operator, terms, custom. Do not list proof, investment or accept: Merlin adds those from the writer's cases and the fee rows.
- quotes: up to 14 lines from the call worth quoting, word for word, with who said them and the timestamp.`;

export const EDIT_SYSTEM = `You correct the outline of a client proposal as its writer asks. Return the whole outline after the change, and "changes": one short line for each thing you changed, like a change log ("Section removed: Timeline", "Add-on added: Board reporting, off by default").

${RULES}
- When asked for another option ("add a lighter option"), add it to options (most complete first, three at most), put the existing fee rows on the option they belong to, and give the new option's fee amount 0 unless the writer's request states its price.
- Change only what was asked. Keep every other section and fee row exactly as it is.
- A figure in a fee row comes from the outline as given or from the writer's request. Use amount 0 when the request names a fee without a figure.`;

export const BUILD_SYSTEM = `You write the page of a client proposal for a fractional executive, from an approved outline. Write one block for each section of the outline, in its order, with block_id set to the section's kind.

${RULES}
- title is the section's short label. heading is the block's headline, specific to this client. body is plain text; a line starting "- " is a bullet. quotes are up to three exact lines from the call that belong in this block (who is the speaker's first name); most blocks have none.
- cover: heading is the proposal's headline in the client's terms; body is one or two lines on who it is for and what it covers.
- Do not write prices, fees, totals, the term or payment terms anywhere: the investment block is written by Merlin from the fee rows.
- Do not write case studies or results from other clients: the proof block is written by Merlin from the writer's own cases. You may refer to "the cases below".`;

export const ASK_SYSTEM = `You rewrite one block of a client proposal as its writer asks. Return the block's heading and body after the change.

${RULES}
- Do not write prices, fees or totals.`;

export type AiState = "on" | "off" | "plan" | "consent" | "used";
/** Can Merlin write for this member now, and if not, why. `fresh`: for a new proposal, which needs one of their proposals left. */
export function aiStateOf(s: State, memberId: string, nowMs: number, fresh = false): AiState {
  if (!aiConfigured()) return "off";
  if (!T.closeNow(s, memberId, nowMs)) return "plan";
  if (!budgetOf(s, memberId, nowMs).open || (fresh && newProposalGate(s, memberId, nowMs))) return "used";
  return agreedAt(s, memberId) ? "on" : "consent";
}
/** The gate every request passes first: switched on, on their plan, their OK given (or given now), budget left. */
export async function aiGate(token: string | null, s: State, memberId: string, agree: unknown, nowMs: number): Promise<void> {
  if (!aiConfigured()) throw new ProposalProblem(AI_OFF, 409);
  if (!T.closeNow(s, memberId, nowMs)) throw new ProposalProblem(AI_PLAN, 403);
  if (!agreedAt(s, memberId)) {
    if (agree !== true) throw new ProposalProblem(`${AI_CONSENT} Tick the box to agree, then draft it.`, 428);
    await agreeToAi(token, nowMs);
  }
  const budget = budgetOf(s, memberId, nowMs);
  if (!budget.open) throw new ProposalProblem(usedUpWords(nowMs, budget.trial), 402, AI_PACK_LINK);
}

/** A failure the same request would meet again: a refusal, or a key or request the service turns down. */
export class NoUseRetrying extends ProposalProblem {}

/**
 * One request to the model, answered as JSON in `schema`. Charged from the API's own usage, only
 * when an answer came back. With `progress` the answer is streamed and each block reported as it
 * is written. Errors never carry the request (it holds the call).
 */
export async function ask<TOut>(memberId: string, system: string, user: string, schema: unknown, nowMs: number, o: { progress?: Progress; maxTokens?: number; /** Stops a request that isn't streamed. */ signal?: AbortSignal } = {}): Promise<TOut> {
  const testBase = aiTestBase();
  const client = new Anthropic({ apiKey: String(process.env.ANTHROPIC_API_KEY).trim(), ...(testBase ? { baseURL: testBase } : {}), maxRetries: o.progress ? 0 : 1, timeout: 3 * 60_000 });
  const params = { model: aiModel(), max_tokens: o.maxTokens ?? 8000, system, messages: [{ role: "user" as const, content: user }], output_config: { format: { type: "json_schema" as const, schema: schema as Record<string, unknown> } } };
  let msg: Anthropic.Message;
  try {
    if (o.progress) {
      const p = o.progress;
      const seen = new Map<number, { done: boolean; len: number }>();
      const stream = client.messages.stream(params as Anthropic.MessageCreateParamsNonStreaming, { signal: p.signal });
      stream.on("text", (_d, snapshot) => {
        sectionsSoFar(snapshot, "block_id").forEach((sec, i) => {
          const was = seen.get(i);
          if (!was) p.section(`s${i}`, sec.title, "active");
          if (sec.body.length > (was?.len ?? 0)) p.text(`s${i}`, sec.body);
          if (sec.done && !was?.done) p.section(`s${i}`, sec.title, "done");
          seen.set(i, { done: sec.done, len: sec.body.length });
        });
      });
      msg = await stream.finalMessage();
    } else msg = await client.messages.create(params as Anthropic.MessageCreateParamsNonStreaming, { signal: o.signal });
  } catch (e) {
    if (o.progress?.signal.aborted || o.signal?.aborted) throw new ProposalProblem("Stopped. Nothing was changed.", 499);
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new NoUseRetrying("Merlin isn't set up right yet.", 503);
    if (e instanceof Anthropic.RateLimitError) throw new ProposalProblem("Merlin is busy right now. Try again in a minute.", 503);
    if (e instanceof Anthropic.BadRequestError || e instanceof Anthropic.NotFoundError) throw new NoUseRetrying("Merlin couldn't take that request.", 502);
    console.error("p3 ai failed", e instanceof Anthropic.APIError ? e.status : (e as Error)?.name);
    throw new ProposalProblem("Merlin didn't answer. Try again in a moment.", 502);
  }
  if (msg.stop_reason === "refusal") throw new NoUseRetrying("Merlin wouldn't write that one. Write it yourself, or try other words.", 502);
  const text = msg.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("");
  let out: TOut;
  try {
    out = parseOwn(text) as TOut;
  } catch {
    throw new ProposalProblem("Merlin's answer came back in a shape it couldn't read. Try again.", 502);
  }
  await T.mutate((s) => void chargeIn(s, memberId, nowMs, { inTok: msg.usage?.input_tokens ?? 0, outTok: msg.usage?.output_tokens ?? 0 }));
  return out;
}
