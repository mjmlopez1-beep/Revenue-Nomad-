/**
 * Who decides, by title, for someone the member knows (a contact from their own network, never a
 * record on file): the one rule Warm Paths' routes (lib/paths/find.ts) and the company page
 * (app/post/ui3/coIntel.ts) share, so one page never calls a person the one who decides while
 * another says Merlin doesn't know who hires there (owner release gate 2026-12-04).
 *
 * Someone decides by title only when the company page's hiring-manager logic would pick them:
 * the top of the company (CEO, president, founder, owner, managing director), or the head of the
 * member's own function (a CRO or VP of Sales for a Sales fractional). Any other leader (a Head of
 * Operations for a Sales fractional) is someone the member knows who works there: a way in, not
 * the one who decides. Pure string work, no Node imports.
 */

/** The top of the company: CEO first, then president, then a founder or owner. */
export const TOP_TITLE = /\b(ceo|chief executive|president|founder|co-?founder|owner|managing director)\b/i;

/** The head of each function, by title. */
export const HEAD_TITLE: Record<string, RegExp> = {
  Sales: /\b(cro|chief revenue|chief sales|vp,? (of )?sales|head of sales)\b/i,
  Marketing: /\b(cmo|chief marketing|vp,? (of )?marketing|head of marketing)\b/i,
  RevOps: /\b(cro|chief revenue|coo|chief operating)\b/i,
  "Customer Success": /\b(cco|chief customer|cro|chief revenue)\b/i,
  Partnerships: /\b(cro|chief revenue|chief partner|vp,? (of )?partnerships)\b/i,
  Growth: /\b(cmo|cgo|chief growth|chief marketing)\b/i,
  "Product Marketing": /\b(cmo|chief marketing|cpo|chief product)\b/i,
  Enablement: /\b(cro|chief revenue|vp,? (of )?sales)\b/i,
  "AI GTM": /\b(cro|chief revenue)\b/i,
  Technology: /\b(cto|chief technology|vp,? (of )?engineering)\b/i,
  Finance: /\b(cfo|chief financial|vp,? (of )?finance)\b/i,
  Operations: /\b(coo|chief operating|vp,? (of )?operations)\b/i,
  People: /\b(chro|chief people|chief human|vp,? (of )?people)\b/i,
  Product: /\b(cpo|chief product|vp,? (of )?product)\b/i,
  Legal: /\b(general counsel|clo|chief legal)\b/i,
};

/** Titles that never decide on a hire there, whatever else they say. */
const NOT_DECIDER = /\b(assistant|intern|fractional|interim|advisor|adviser|consultant)\b|\bea to\b/i;

/** The title is the top of the company ("Vice President" is not a president). */
export const isTopTitle = (title: string | null | undefined): boolean => !!title && TOP_TITLE.test(title.replace(/\bvice[\s-]+president\b/gi, ""));

/** Someone the member knows decides there, by their title and the member's function (null: the top of the company only). */
export function decidesByTitle(title: string | null | undefined, fn: string | null | undefined): boolean {
  if (!title || NOT_DECIDER.test(title)) return false;
  if (isTopTitle(title)) return true;
  const head = fn ? HEAD_TITLE[fn] : undefined;
  return !!head && head.test(title);
}
