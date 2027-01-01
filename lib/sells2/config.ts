/**
 * The second reader of how a company sells (RN_SELLS2=1; off by default). The rules in lib/about/sells.ts are strict and
 * leave most companies blank. This one sends the words of the same public pages to Anthropic's API, in message batches,
 * and keeps only what the page's own words show.
 *
 *   RN_SELLS2=1         the full reader. Even then nothing is sent until an admin starts a run (app/api/admin/sells2)
 *   RN_SELLS2_TEST=1    the test alone: 100 companies, read once by each model, nothing written to a company. It never
 *                       lets a run start, as RN_SELLS2 never lets a test start
 *   RN_SELLS2_MODEL     which model reads (READERS below; the first is the default)
 *   RN_SELLS2_USD       the most one run may cost, in dollars (5)
 *   ANTHROPIC_API_KEY   the key Merlin's server already uses for drafting
 *
 * This is the one file that names the models. Pure: no imports.
 */
type Env = Record<string, string | undefined>;

/** The models the test compares, with Anthropic's list prices in dollars per million tokens (Dec 2026). */
export interface Price {
  in: number;
  out: number;
  /** Reading the kept instructions again. */
  hit: number;
}
export const READERS: Record<string, Price> = {
  "claude-opus-5-6": { in: 4, out: 20, hit: 0.2 },
  "claude-sonnet-5-6": { in: 2, out: 10, hit: 0.1 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, hit: 0.01 },
};
export const READER_IDS = Object.keys(READERS);
/** The order of a test: the cheapest first, so whatever stops it, something was learned. */
export const TEST_ORDER = [...READER_IDS].sort((a, b) => READERS[a].in - READERS[b].in);
/** A batch costs half of the list price, on everything. */
export const BATCH_SHARE = 0.5;
/** The instructions are kept for an hour: writing them costs twice the input price. */
export const KEEP_SHARE = 2;

export const sells2On = (env: Env = process.env): boolean => /^(1|on|true|yes)$/i.test((env.RN_SELLS2 ?? "").trim());
export const sells2TestOn = (env: Env = process.env): boolean => /^(1|on|true|yes)$/i.test((env.RN_SELLS2_TEST ?? "").trim());
/** Either: the public pages say where the words go, and the timer looks. */
export const sells2Any = (env: Env = process.env): boolean => sells2On(env) || sells2TestOn(env);
/** The most the test may ever cost: every test there has been and all their models together (owner: $5 in total). RN_SELLS2_USD can lower it and never raise it. */
const TEST_USD = 5;
export const sells2TestUsd = (env: Env = process.env): number => Math.min(TEST_USD, sells2RunUsd(env));
/** The model that reads, or null when the setting names one with no price here: a run whose cost can't be counted never starts. */
export function sells2Model(env: Env = process.env): string | null {
  const m = (env.RN_SELLS2_MODEL ?? "").trim() || READER_IDS[0];
  return Object.hasOwn(READERS, m) ? m : null;
}
export const sells2Key = (env: Env = process.env): string => (env.ANTHROPIC_API_KEY ?? "").trim();
/** The most one run may cost. A setting that is no number reads as the default; 0 stops every run. */
export function sells2RunUsd(env: Env = process.env): number {
  const raw = (env.RN_SELLS2_USD ?? "").trim();
  const n = Number(raw);
  return raw && Number.isFinite(n) && n >= 0 ? n : 5;
}
