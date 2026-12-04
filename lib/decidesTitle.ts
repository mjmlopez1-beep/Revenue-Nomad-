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

/**
 * Who heads each function, best first (owner beta 2026-12-04: at a company of 1,000+, a Marketing fractional was told to
 * write to the CTO). A Marketing fractional writes to the CMO, then a VP or head of Marketing, then a Chief Commercial
 * Officer or CRO; a Sales fractional to the CRO, then a VP of Sales; Finance to the CFO; and so on. The CEO comes after
 * these, and first only at a small company (smallCompany). The head of another function is never the one to write to.
 */
export const FN_HEADS: Record<string, RegExp[]> = {
  Sales: [/\b(cro|chief revenue|chief sales)\b/i, /\b((s|e)?vp|vice president),? (of )?(global )?sales\b|\bhead of sales\b|\bsales director\b|\bdirector of sales\b/i, /\bchief commercial\b/i],
  Marketing: [/\b(cmo|chief marketing)\b/i, /\b((s|e)?vp|vice president),? (of )?(global )?marketing\b|\bhead of marketing\b|\bmarketing director\b|\bdirector of marketing\b/i, /\bchief commercial\b/i, /\b(cro|chief revenue)\b/i],
  RevOps: [/\b(cro|chief revenue)\b/i, /\b(coo|chief operating)\b/i, /\b((s|e)?vp|vice president|head),? (of )?(revenue operations|revops|sales operations)\b/i],
  "Customer Success": [/\b(cco|chief customer)\b/i, /\b((s|e)?vp|vice president|head),? (of )?customer (success|experience)\b/i, /\b(cro|chief revenue)\b/i],
  Partnerships: [/\bchief partner/i, /\b((s|e)?vp|vice president|head),? (of )?(partnerships|alliances|business development)\b/i, /\b(cro|chief revenue)\b/i],
  Growth: [/\b(cgo|chief growth)\b/i, /\b(cmo|chief marketing)\b/i, /\b((s|e)?vp|vice president|head),? (of )?growth\b/i],
  "Product Marketing": [/\b(cmo|chief marketing)\b/i, /\b((s|e)?vp|vice president|head),? (of )?(product )?marketing\b/i, /\b(cpo|chief product)\b/i],
  Enablement: [/\b(cro|chief revenue)\b/i, /\b((s|e)?vp|vice president),? (of )?sales\b|\bhead of (sales|enablement)\b/i],
  "AI GTM": [/\b(cro|chief revenue)\b/i, /\b(cmo|chief marketing)\b/i],
  Technology: [/\b(cto|chief technology)\b/i, /\b((s|e)?vp|vice president|head),? (of )?engineering\b/i, /\b(cio|chief information)\b/i],
  Finance: [/\b(cfo|chief financial)\b/i, /\b((s|e)?vp|vice president|head),? (of )?finance\b|\bcontroller\b/i],
  Operations: [/\b(coo|chief operating)\b/i, /\b((s|e)?vp|vice president|head),? (of )?operations\b/i],
  People: [/\b(chro|chief people|chief human)\b/i, /\b((s|e)?vp|vice president|head),? (of )?(people|hr|human resources|talent)\b/i],
  Product: [/\b(cpo|chief product)\b/i, /\b((s|e)?vp|vice president|head),? (of )?product\b/i],
  Legal: [/\b(general counsel|clo|chief legal)\b/i, /\b((s|e)?vp|vice president|head),? (of )?legal\b/i],
};

/** The head of each function, by title: any of its FN_HEADS. */
export const HEAD_TITLE: Record<string, RegExp> = Object.fromEntries(Object.entries(FN_HEADS).map(([k, list]) => [k, new RegExp(list.map((r) => `(?:${r.source})`).join("|"), "i")]));

/** Any head of a function or C-level title: someone who decides for their own function. */
const ANY_HEAD = /\b(c[a-z]{1,2}o|chief|(s|e)?vp|vice president|head of|general counsel|controller)\b/i;

/** Sizes where the CEO hires and manages a fractional directly: up to 50 people ("11-50", "1–10"). "1,000+" is not small. */
export function smallCompany(size: string | null | undefined): boolean {
  const m = /(\d[\d,]*)\s*[–-]\s*(\d[\d,]*)/.exec(size ?? "");
  return !!m && Number(m[2].replace(/,/g, "")) <= 50;
}
/** An enterprise: its size on file starts at 1,000 people or more ("1,000+", "1,001-5,000", "10,001+"), where the CEO is never who a fractional writes to. */
export function largeCompany(size: string | null | undefined): boolean {
  const n = /(\d[\d,]*)/.exec(size ?? "");
  return !!n && Number(n[1].replace(/,/g, "")) >= 1000;
}

/**
 * Where someone on file stands as the person a fractional in `fn` writes to: lower is better, null for the head of another
 * function (the CTO, for a Marketing fractional) who never is. At a small company (up to 50 people) the top of the company
 * first; then the head of the member's function (in FN_HEADS order), then someone on file as deciding with no title that says otherwise, then the top of a
 * mid-size company or one whose size is not on file. The top of a company of 1,000 or more is not who a fractional writes to (null). With no function, everyone stands the same (0) and the caller's own order holds.
 */
export function deciderRank(title: string | null | undefined, fn: string | null | undefined, small: boolean, large = false): number | null {
  const heads = fn ? FN_HEADS[fn] : undefined;
  if (!heads) return 0;
  const t = (title ?? "").replace(/\b(fractional|interim)\b/gi, "");
  if (NOT_DECIDER.test(title ?? "")) return 40;
  const k = heads.findIndex((r) => r.test(t));
  // At a small company the CEO hires and manages the fractional directly: first, then the head of the function.
  if (k >= 0 && !isTopTitle(t)) return small ? k + 1 : k;
  // The CEO first at a small company; at a larger one, never (whoever decides there instead); mid-size or size not on file, after the heads.
  if (isTopTitle(t)) return small ? 0 : large ? null : 30;
  if (ANY_HEAD.test(t)) return null;
  return 20;
}

/**
 * The one to write to among people on file, for a fractional in `fn` at a company of `size`: best deciderRank first, then the
 * caller's own order (who hired most fractionals there, a decision maker on file). Null when only heads of other functions
 * are on file: the route then ends on whoever decides at the company, never on the wrong person.
 */
export function pickDecider<T>(
  list: T[],
  titleOf: (x: T) => string | null | undefined,
  fn: string | null | undefined,
  size: string | null | undefined,
  /** On file as hiring for, or managing, a seat in the member's own function: the strongest sign, whatever their title. */
  ownFnSeat?: (x: T) => boolean,
): T | null {
  if (!list.length) return null;
  const small = smallCompany(size);
  const large = largeCompany(size);
  const ranked = list.map((x, i) => ({ x, i, r: fn && ownFnSeat?.(x) ? -1 : deciderRank(titleOf(x), fn, small, large) }));
  const ok = ranked.filter((y) => y.r !== null).sort((a, b) => a.r! - b.r! || a.i - b.i);
  return ok[0]?.x ?? null;
}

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
