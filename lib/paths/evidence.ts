/**
 * Whether two people know each other, from what is on file. The one rule behind every second-degree way in (lib/paths/find.ts),
 * the last step to who decides (lib/paths/ways.ts), and every sentence that says "knows" or "can introduce you".
 *
 * Sharing an employer is not knowing each other (owner, Dec 23, 2026). It counts only with one of:
 *   seats     seats at the same company, with dates that overlap
 *   small     both there at the same time, at a company of 200 people or fewer on file
 *   reported  one reported to the other, or hired them, on file
 * An unknown size, a large employer, or no overlap: no way in.
 */
export type Proof = "seats" | "small" | "reported";

/** Small enough that two people there at the same time would have met. */
export const SMALL_MAX = 200;

/** The most people a company can have, from its size band on file ("51–200" is 200). Null when unknown or open ended ("1,001+"). */
export function sizeMax(band: string | null | undefined): number | null {
  const v = (band ?? "").replace(/,/g, "").trim();
  if (!v || /\+|more|over|>/i.test(v)) return null;
  const n = (v.match(/\d+(?:\.\d+)?\s*k?/gi) ?? []).map((x) => Number.parseFloat(x) * (/k/i.test(x) ? 1000 : 1)).filter((x) => Number.isFinite(x) && x > 0);
  return n.length ? Math.max(...n) : null;
}
/** 200 people or fewer on file. Unknown is no. */
export const isSmall = (band: string | null | undefined): boolean => {
  const n = sizeMax(band);
  return n !== null && n <= SMALL_MAX;
};

const RELS: ReadonlySet<string> = new Set(["Reported to", "Hiring for the seat"]);
/** A relationship on file that says the two worked together: reported to, or hired. */
export const tiedByRel = (rel: string | null | undefined): boolean => !!rel && RELS.has(rel);
