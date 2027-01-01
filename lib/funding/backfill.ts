/**
 * The history backfill's matching, one quarter at a time (pure; lib/funding/run.ts runBackfill
 * fetches the zips and keeps the result). SEC's quarterly Form D data sets
 * (lib/funding/datasets.ts) hold every Form D and D/A of the quarter; this reads them per offering:
 *   1. the filings of one SEC file number are one offering (an original D and its D/A amendments);
 *   2. an offering already on file (its file number, an accession, or a D/A's previous accession)
 *      takes the new filings: the latest amounts win;
 *   3. else: not a fund (any of its filings), not a merger, happened inside the last three years
 *      (its first sale, else its first filing), matched to one company on Merlin by its names
 *      (lib/funding/match.ts matchIssuer: the name, a d/b/a, previous names, the name without its
 *      tails with the website agreeing, or the website), and something sold;
 *   4. counts by reason and by rule. Never a person: the data sets' people tables are never read.
 */
import { matchIssuer, type FundingIndex } from "./match";
import { mergeFiling, type RaiseFiling } from "./raises";
import { roundOf } from "./sec";
import type { DataFiling } from "./datasets";
import { FUNDING_KEEP_MS, type FundingQuarterCounts, type FundingRaise, type FundingRule, type FundingSkip } from "./types";

const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);

const filingOf = (x: DataFiling, companyId: string, rule: FundingRule): RaiseFiling => ({
  companyId,
  rule,
  fileNum: x.fileNum,
  accession: x.accession,
  previousAccession: x.previousAccession,
  filed: x.filed,
  firstSale: x.firstSale,
  sold: x.sold,
  offered: x.offered,
  round: roundOf(x),
  industry: x.industry,
});

/**
 * One quarter's filings into `raises` (changed in place). Returns the quarter's counts. `nowMs`
 * sets the three-year window.
 */
export function processQuarter(filings: readonly DataFiling[], idx: FundingIndex, raises: FundingRaise[], nowMs: number, nowIso: string): FundingQuarterCounts {
  const counts: FundingQuarterCounts = { at: nowIso, filings: filings.length, offerings: 0, matched: 0, rules: {}, unmatched: {} };
  const skip = (why: FundingSkip) => void (counts.unmatched[why] = (counts.unmatched[why] ?? 0) + 1);
  // What is on file, by file number and accession, so a quarter's 15,000 filings don't each search the list.
  const byFile = new Map<string, FundingRaise>();
  const byAcc = new Map<string, FundingRaise>();
  const index = (r: FundingRaise) => {
    if (r.fileNum) byFile.set(r.fileNum, r);
    for (const a of r.accessions) byAcc.set(a, r);
  };
  raises.forEach(index);
  const groups = new Map<string, DataFiling[]>();
  for (const x of filings) {
    const k = x.fileNum || x.accession;
    const g = groups.get(k);
    if (g) g.push(x);
    else groups.set(k, [x]);
  }
  for (const g of groups.values()) {
    g.sort((a, b) => a.filed.localeCompare(b.filed) || a.accession.localeCompare(b.accession));
    counts.offerings++;
    // 2. An offering on file takes its new filings.
    const known = g.map((x) => byFile.get(x.fileNum) ?? byAcc.get(x.accession) ?? (x.previousAccession ? byAcc.get(x.previousAccession) : undefined)).find(Boolean);
    if (known) {
      for (const x of g) mergeFiling([known], filingOf(x, known.companyId, known.rule), nowIso, "history");
      index(known);
      counts.matched++;
      counts.rules[known.rule] = (counts.rules[known.rule] ?? 0) + 1;
      continue;
    }
    // 3. A new offering.
    const first = g.find((x) => x.form === "D") ?? g[0];
    const last = g[g.length - 1];
    if (g.some((x) => x.isFund)) {
      skip("fund");
      continue;
    }
    if (last.combination) {
      skip("business-combination");
      continue;
    }
    const day = last.firstSale ?? first.firstSale ?? first.filed;
    if (nowMs - noon(day) > FUNDING_KEEP_MS) {
      skip("old-sale");
      continue;
    }
    // The original's names first, then the latest's (renamed since).
    let m = matchIssuer({ name: first.name, previousNames: first.previousNames, stateName: first.stateName, industry: first.industry }, idx);
    if ("skip" in m && last !== first && last.name !== first.name) {
      const m2 = matchIssuer({ name: last.name, previousNames: last.previousNames, stateName: last.stateName, industry: last.industry }, idx);
      if ("company" in m2 || m.skip === "no-company") m = m2;
    }
    if ("skip" in m) {
      skip(m.skip === "no-company" && first.form !== "D" ? "amendment" : m.skip);
      continue;
    }
    if (!g.some((x) => (x.sold ?? 0) > 0)) {
      skip("no-amount");
      continue;
    }
    let made: FundingRaise | undefined;
    for (const x of g) {
      const into = made ? [made] : raises;
      const r = mergeFiling(into, filingOf(x, m.company.id, m.rule), nowIso, "history");
      if (r === "added") made = raises[raises.length - 1];
      else if (!made && r !== "none") made = raises.find((y) => y.accessions.includes(x.accession));
    }
    if (!made) {
      skip("no-amount");
      continue;
    }
    // A filing that sold nothing yet (the D before its D/A) is still one of the raise's filings.
    for (const x of g) if (!made.accessions.includes(x.accession)) made.accessions.push(x.accession);
    if (!made.fileNum && first.fileNum) made.fileNum = first.fileNum;
    index(made);
    counts.matched++;
    counts.rules[m.rule] = (counts.rules[m.rule] ?? 0) + 1;
  }
  return counts;
}
