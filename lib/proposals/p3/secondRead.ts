/**
 * Sends a won proposal's words to Anthropic for one closer reading (what is asked, word for word: secondAsk.ts; the switch in
 * lib/proposals/aiConfig.ts: RN_AI_DRAFTS, ANTHROPIC_API_KEY, RN_AI_MODEL). Only after the member's yes, and while readings are left this
 * month (secondLook.ts).
 *
 * What goes: the proposal's words as they stand, its names, prices and dates with them, and who wrote it. Every email, phone, web and
 * street address Merlin finds is out of them, and so are the parts marked internal. Never the file or its name, and nothing else of the
 * member's account. The words are in these requests alone: never in the state, a file or a log.
 */
import Anthropic from "@anthropic-ai/sdk";
import { parseOwn } from "../../ownKeys";
import { aiModel, aiTestBase } from "../aiConfig";
import type { Answered } from "../reader/second";
import { secondRequest, type Asked, type Writer } from "./secondAsk";

/** How long one proposal is waited for, both requests and both tries together. After that Merlin's own rules have the last word. */
export const SECOND_WAIT_MS = 25_000;
/** For the test server only: a shorter wait. */
const waitMs = () => (aiTestBase() && Number(process.env.RN_SECOND_WAIT_MS) > 0 ? Number(process.env.RN_SECOND_WAIT_MS) : SECOND_WAIT_MS);
/** The model turned the setting for how hard it thinks away: it is not sent again while this server runs. */
let plainOnly = "";

interface Came {
  /** What it said, or null when that can't be used: a refusal, one cut short, no answer of the shape asked for. */
  said: unknown;
  inTok: number;
  outTok: number;
}
async function askOne(client: Anthropic, asked: Asked, who: Writer, signal: AbortSignal): Promise<Came | null> {
  const ask = (plain: boolean) => client.messages.create(secondRequest(asked, who, plain) as Anthropic.MessageCreateParamsNonStreaming, { signal });
  let msg: Anthropic.Message;
  try {
    const plain = plainOnly === aiModel();
    msg = await ask(plain).catch((e) => {
      if (plain || !(e instanceof Anthropic.BadRequestError)) throw e;
      return ask(true).then((m) => ((plainOnly = aiModel()), m));
    });
  } catch (e) {
    // The status only: never the request, which holds the proposal.
    console.error("second read: the request failed", e instanceof Anthropic.APIError ? (e.status ?? e.name) : (e as Error)?.name);
    return null;
  }
  const used = { inTok: msg.usage?.input_tokens ?? 0, outTok: msg.usage?.output_tokens ?? 0 };
  if (msg.stop_reason !== "end_turn" && msg.stop_reason !== "stop_sequence") return { said: null, ...used };
  const said = msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    return { said: parseOwn(said), ...used };
  } catch {
    return { said: null, ...used };
  }
}

export interface SecondReading {
  /** For each request, the lines it was asked to mark and its answer. */
  answers: Answered[];
  inTok: number;
  outTok: number;
}
/** What came back for one proposal, or null when nothing did: it failed or took too long. Two requests go side by side. */
export async function readSecond(asked: readonly Asked[], who: Writer): Promise<SecondReading | null> {
  const testBase = aiTestBase();
  const wait = waitMs();
  const client = new Anthropic({ apiKey: String(process.env.ANTHROPIC_API_KEY).trim(), ...(testBase ? { baseURL: testBase } : {}), maxRetries: 1, timeout: wait });
  const signal = AbortSignal.timeout(wait);
  const got = await Promise.all(asked.map((a) => askOne(client, a, who, signal)));
  const came = got.filter((x) => x !== null);
  if (!came.length) return null;
  return { answers: asked.map(({ from, to }, i) => ({ from, to, answer: got[i]?.said ?? null })), inTok: came.reduce((n, x) => n + x.inTok, 0), outTok: came.reduce((n, x) => n + x.outTok, 0) };
}
