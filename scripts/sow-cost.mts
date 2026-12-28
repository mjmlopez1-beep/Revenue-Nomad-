/**
 * What one reading of an SOW costs (lib/moneySow/reading.ts), on made-up SOWs (scripts/sow-samples.mts) and on one as long as
 * Merlin takes. Prices are the ones Merlin charges its hidden budget with (lib/proposals/aiUsage.ts).
 *
 *   npx tsx scripts/sow-cost.mts    sizes only: tokens are estimated from letters, and nothing is sent anywhere
 *   COUNT=1 (with ANTHROPIC_API_KEY, RN_AI_MODEL and RN_AI_DRAFTS=1)    Anthropic counts each request
 *   READ=1 (the same)    Anthropic reads each one, and what it used is printed
 */
import Anthropic from "@anthropic-ai/sdk";
import { readLines } from "../lib/proposals/reader";
import { aiConfigured } from "../lib/proposals/aiConfig";
import { USD_PER_M_IN, USD_PER_M_OUT } from "../lib/proposals/aiUsage";
import { OUT_TOKENS, readWithAnthropic, SOW_LETTERS_MAX, sowRequest } from "../lib/moneySow/reading";
import { fileText } from "../lib/moneySow/text";
import { pdfOf, SAMPLES } from "./sow-samples.mts";

/** Letters to a token, on the low side, so an estimate is never too small. */
const LETTERS = 3;
const tokens = (letters: number) => Math.ceil(letters / LETTERS);
const usd = (inTok: number, outTok: number) => (inTok * USD_PER_M_IN + outTok * USD_PER_M_OUT) / 1e6;
const cents = (n: number) => `${(n * 100).toFixed(1)}c`;

async function main() {
  const read = process.env.READ === "1";
  const api = aiConfigured() && (process.env.COUNT === "1" || read) ? new Anthropic({ apiKey: String(process.env.ANTHROPIC_API_KEY).trim() }) : null;
  const texts: { id: string; text: string; answer: number }[] = [];
  for (const s of SAMPLES.filter((x) => x.said).slice(0, 12)) {
    const doc = await readLines(`${s.id}.pdf`, await pdfOf(s.text));
    texts.push({ id: s.id, text: fileText(doc).raw, answer: JSON.stringify(s.said).length });
  }
  const all = texts.map((t) => t.text).join("\n");
  const long = all.repeat(Math.ceil(SOW_LETTERS_MAX / all.length)).slice(0, SOW_LETTERS_MAX);
  texts.push({ id: "the longest it takes", text: long, answer: Math.max(...texts.map((t) => t.answer)) });

  const rows: { id: string; letters: number; inTok: number; outTok: number; cost: number; most: number }[] = [];
  for (const t of texts) {
    const req = sowRequest(t.text);
    let inTok = tokens(req.system.length + req.messages[0].content.length + JSON.stringify(req.output_config.format.schema).length);
    let outTok = tokens(t.answer);
    if (api && read) {
      const got = await readWithAnthropic(t.text);
      if (got) ({ inTok, outTok } = got);
      else console.log(`${t.id}: no answer, estimated`);
    } else if (api) {
      const n = await api.messages.countTokens({ model: req.model, system: req.system, messages: req.messages, output_config: req.output_config } as Anthropic.MessageCountTokensParams);
      inTok = n.input_tokens;
    }
    rows.push({ id: t.id, letters: t.text.length, inTok, outTok, cost: usd(inTok, outTok), most: usd(inTok, OUT_TOKENS) });
  }
  console.log(api ? (read ? "Read by Anthropic." : "Counted by Anthropic; answers estimated.") : `Estimated at ${LETTERS} letters a token. Nothing was sent.`, `$${USD_PER_M_IN} in and $${USD_PER_M_OUT} out for a million tokens.`);
  for (const r of rows) console.log(`${r.id.padEnd(22)} ${String(r.letters).padStart(7)} letters  in ${String(r.inTok).padStart(6)}  out ${String(r.outTok).padStart(5)}  ${cents(r.cost).padStart(6)}  at most ${cents(r.most)}`);
  const twelve = rows.slice(0, -1);
  const costs = twelve.map((r) => r.cost);
  console.log(`${twelve.length} made-up SOWs: ${cents(costs.reduce((n, c) => n + c, 0) / costs.length)} each on average, ${cents(Math.min(...costs))} to ${cents(Math.max(...costs))}; at most ${cents(Math.max(...twelve.map((r) => r.most)))} when it thinks for all it may.`);
}
void main();
