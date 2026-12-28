/**
 * What the second reader (lib/sells2) would cost for every company, on each model it can use. No call is made.
 *
 *   npx tsx scripts/sells2-cost.mts --letters 3742 [--more 1500] [--companies 19500]
 *
 *   --letters    letters of page words per company, measured with textOf (lib/sells2/text.ts) on saved homepages
 *   --more       letters a customers, industries or pricing page adds on average (a guess: the saved pages are homepages)
 *
 * Measured: the letters, and the length of the instructions. Estimated: letters to a token, how often the kept
 * instructions are found again inside a batch, and the length of an answer with its thinking. The test mode (100 companies)
 * gives the real figures: `usd` per model in its report, times the companies / 100.
 */
import { KEPT_LETTERS } from "../lib/sells2/ask";
import { READER_IDS } from "../lib/sells2/config";
import { usdOf } from "../lib/sells2/price";

const arg = (k: string, d: number) => {
  const at = process.argv.indexOf(`--${k}`);
  const n = at > 0 ? Number(process.argv[at + 1]) : d;
  return Number.isFinite(n) && n > 0 ? n : d;
};
const letters = arg("letters", 3742);
const more = arg("more", 1500);
const companies = arg("companies", 19_500);
/** [what it is, letters a token, extra page letters, how often the instructions are found again, answer tokens] */
const CASES: [string, number, number, number, number][] = [
  ["low", 4, 0, 0.95, 300],
  ["likely", 3.5, more, 0.8, 500],
  ["high", 3, more * 2, 0.3, 900],
];
console.log(`${companies.toLocaleString("en-US")} companies, ${letters.toLocaleString("en-US")} letters each measured on homepages, instructions of ${KEPT_LETTERS.toLocaleString("en-US")} letters`);
for (const m of READER_IDS) {
  const row = CASES.map(([w, per, extra, hit, out]) => {
    const kept = KEPT_LETTERS / per;
    const usage = { input_tokens: (letters + extra) / per, output_tokens: out, cache_read_input_tokens: kept * hit, cache_creation_input_tokens: kept * (1 - hit) };
    const one = usdOf(m, usage);
    return `${w} $${(one * companies).toFixed(one * companies < 20 ? 1 : 0)} ($${(one * 100).toFixed(3)} for 100)`;
  });
  console.log(`${m}: ${row.join(", ")}`);
}
