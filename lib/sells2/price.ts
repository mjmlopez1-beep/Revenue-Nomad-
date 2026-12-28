/** What a read costs: counted from the usage each answer reports, and, before it is sent, the most it could come to. Pure. */
import { BATCH_SHARE, KEEP_SHARE, READERS } from "./config";

/** The usage Anthropic reports with an answer. */
export interface Usage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}
const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);

export function usdOf(model: string, u: Usage | null | undefined): number {
  const p = READERS[model];
  if (!p || !u) return 0;
  return ((n(u.input_tokens) * p.in + n(u.cache_creation_input_tokens) * p.in * KEEP_SHARE + n(u.cache_read_input_tokens) * p.hit + n(u.output_tokens) * p.out) * BATCH_SHARE) / 1e6;
}

/** Letters a token never goes below on a web page in English: used for the most a request could cost, never for a price given as real. */
const FEWEST_LETTERS = 2.5;
/** Letters as the worst rate counts them. One outside plain English can be a token or two by itself. */
export const costLetters = (text: string): number => text.length + (FEWEST_LETTERS * 2 - 1) * (text.match(/[^\x00-\x7f]/g)?.length ?? 0);
/** The most one request can cost: its letters at the worst rate, the instructions written afresh, and the whole answer used. */
export const mostUsd = (model: string, kept: number, letters: number, answerTokens: number): number =>
  usdOf(model, { cache_creation_input_tokens: Math.ceil(kept / FEWEST_LETTERS), input_tokens: Math.ceil(letters / FEWEST_LETTERS), output_tokens: answerTokens });
