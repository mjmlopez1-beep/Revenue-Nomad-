/**
 * What an ideal client says of thousands of companies at once (scripts/bench-list-base.mts, the stored list's shape). Server side only.
 *
 * The rules are lib/idealClient.ts's, and stay there: what one wanted value makes of one the company has is asked of
 * `criterion`, and a band and an order of `fitBand` and `fitOrder`. Only how often they are asked is another. A company's facts
 * are ten short lists, and across a whole table each criterion has few different ones (a dozen sizes, a hundred industries),
 * however many ways they come together. So each criterion is asked once for each different list, and a company's answer is
 * put together from ten of those: a bit for "on file" and one for "matches", in two numbers.
 *
 * scripts/test-list-kinds.mts holds it to today's functions, answer for answer, over random ideal clients and facts.
 */
import type { Icp, IcpKey } from "../tableTypes";
import { BAND_RANK, ICP_KEYS, criterion, fitBand, fitOrder, icpIsBlank, icpList, type FitFacts } from "../idealClient";

/** Every different set of facts of a table, by criterion: which of the criterion's lists each has. */
export interface Kinds {
  n: number;
  /** By criterion (ICP_KEYS' order): the different lists on file. */
  lists: string[][][];
  /** By criterion: for each kind, the place of its list in `lists`. */
  at: Uint32Array[];
}
export function kindsOf(facts: readonly FitFacts[]): Kinds {
  const lists: string[][][] = [];
  const at = ICP_KEYS.map((k) => {
    const mine: string[][] = [];
    const seen = new Map<string, number>();
    const out = new Uint32Array(facts.length);
    for (let f = 0; f < facts.length; f++) {
      const have = facts[f][k] ?? [];
      const id = JSON.stringify(have);
      let p = seen.get(id);
      if (p === undefined) seen.set(id, (p = mine.push(have) - 1));
      out[f] = p;
    }
    lists.push(mine);
    return out;
  });
  return { n: facts.length, lists, at };
}

/** A fit worth naming (app/post/ui3/model.ts isGoodFit), every part matches (app/post/model.ts icpMatch "match"), and close enough to count as hiring for them (lib/countRules.ts hiringFit "fit"). */
export const GOOD_KIND = 1;
export const MATCH_KIND = 2;
export const HIRING_KIND = 4;

const FOUR: readonly IcpKey[] = ["industries", "employees", "revenue", "countries"];
const FOUR_BITS = FOUR.reduce((m, k) => m | (1 << ICP_KEYS.indexOf(k)), 0);
const YES = 16;
const ones = (x: number) => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};

/** For one ideal client: each kind's order (fitOrder) and marks. */
export function kindAnswers(kinds: Kinds, icp: Icp | null | undefined): { order: Int32Array; marks: Uint8Array } {
  const { n } = kinds;
  const order = new Int32Array(n);
  const marks = new Uint8Array(n);
  const blank = icpIsBlank(icp);
  let asked = 0;
  /** Each kind's parts: a bit for each criterion on file, and YES bits higher one for each that matches. */
  const parts = new Uint32Array(n);
  ICP_KEYS.forEach((k, b) => {
    const want = icpList(icp, k);
    if (!want.length) return;
    asked |= 1 << b;
    const says = Uint32Array.from(kinds.lists[b], (have) => {
      const p = criterion(k, want, have);
      return p == null ? 0 : (1 << b) | (p ? 1 << (b + YES) : 0);
    });
    const at = kinds.at[b];
    for (let f = 0; f < n; f++) parts[f] |= says[at[f]];
  });
  const askedN = ones(asked);
  const four = asked & FOUR_BITS;
  // The same parts, the same answer.
  const kept = new Map<number, number>();
  for (let f = 0; f < n; f++) {
    const p = parts[f];
    let a = kept.get(p);
    if (a === undefined) {
      const known = p & (2 ** YES - 1);
      const yes = p >>> YES;
      const matched = ones(yes);
      const knownN = ones(known);
      const band = fitBand(matched, knownN, askedN);
      /** Nothing on file says no, and something says yes (crystalFits, and what icpMatch asks before the four main parts must all be on file). */
      const fits = known === yes && yes !== 0;
      let m = BAND_RANK[band] > 0 ? GOOD_KIND : 0;
      if (fits && !(four & ~known)) m |= MATCH_KIND;
      // lib/fitFloor.ts minFitOk: at least half of the parts asked, and two of them where two are asked.
      if (blank || (fits && matched * 2 >= askedN && matched >= Math.min(2, askedN))) m |= HIRING_KIND;
      a = (fitOrder({ matched, known: knownN, band }) + 1_000) * 8 + m;
      kept.set(p, a);
    }
    order[f] = Math.floor(a / 8) - 1_000;
    marks[f] = a & 7;
  }
  return { order, marks };
}
