/**
 * A fractional seat's title as every surface shows it (owner, Dec 16, 2026: "Chief Marketing Officer - Fractional" read
 * twice on one card, with a stray hyphen). Pure, no imports: the company page (app/post/ui3/coIntel.ts seatWhat, the
 * seats panel, How you get in), Warm Paths and the connector's text read it.
 *
 *   seatTitle("Chief Marketing Officer - Fractional")   "Fractional CMO"
 *   seatTitle("(Fractional) VP of Sales")                "Fractional VP of Sales"
 *   seatTitle("fractional cfo")                          "Fractional CFO"
 *   seatTitle(null, "Marketing")                         "Fractional Marketing lead"
 *
 * The rule: the words that only say how the work is arranged (fractional, interim, part-time, contract) go wherever they
 * sit, with the hyphen, bracket, comma or bar that joined them; a "Chief ... Officer" Merlin knows the letters for reads as
 * those letters; the known letters read in capitals; then "Fractional" once, in front. A title too long or numbered to
 * be a title (a pasted sentence, a requisition number) falls back to the function.
 */

/** "Chief Marketing Officer" as its letters. Only the ones that read one way: "Chief People Officer" stays in words. */
const CHIEF: Record<string, string> = {
  executive: "CEO",
  marketing: "CMO",
  revenue: "CRO",
  financial: "CFO",
  finance: "CFO",
  technology: "CTO",
  technical: "CTO",
  operating: "COO",
  operations: "COO",
  information: "CIO",
  product: "CPO",
  growth: "CGO",
  data: "CDO",
  commercial: "CCO",
  "information security": "CISO",
  security: "CSO",
};

/** Letters that read in capitals wherever they show ("vp of sales" is "VP of Sales"). */
const CAPS = /\b(ceo|cmo|cro|cfo|cto|coo|cio|cpo|cgo|cdo|cco|ciso|cso|chro|vp|svp|evp|gm|revops|salesops|gtm|hr|it|pr|seo|b2b|saas|ai|ml)\b/gi;
const CAP_FIX: Record<string, string> = { revops: "RevOps", salesops: "SalesOps", saas: "SaaS" };

/** Small words kept lower case inside a title. */
const SMALL = new Set(["of", "and", "for", "the", "to", "in", "at", "on", "a", "an", "&"]);

/** The arrangement words, as a word or a hyphenated pair. */
const ARRANGE = String.raw`(?:fractional|interim|part[\s-]?time|contract(?:or)?|freelance|on[\s-]demand|outsourced|virtual)`;

/** The role without how the work is arranged, its brackets or its stray joins. Empty when nothing is left. */
export function bareSeatRole(raw: string | null | undefined): string {
  let s = String(raw ?? "")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return "";
  // A bracket that only says how the work is arranged goes with its brackets; any other bracket note goes too (a place, "Remote").
  s = s.replace(/\s*[([{][^()[\]{}]*[)\]}]\s*/g, " ");
  // A trailing place or way of working after a join: "- Remote", ", Hybrid", "| On-site".
  s = s.replace(/\s*[-|,:/·•]\s*(?:remote|hybrid|on[\s-]?site|in[\s-]office|us|usa|uk|emea|apac)\b\.?\s*$/i, "");
  // The arrangement words with whatever joins them: "- Fractional", "Fractional -", ", fractional", "| Fractional", "Fractional:".
  const join = String.raw`\s*(?:[-|,:/·•]+\s*)?`;
  s = s.replace(new RegExp(`${join}\\b${ARRANGE}\\b(?:\\s+(?:basis|role|engagement|position))?${join}`, "gi"), " ");
  // Whatever join is left at either end, and doubled ones in the middle.
  s = s
    .replace(/\s+/g, " ")
    .replace(/^[\s\-|,:/·•.]+|[\s\-|,:/·•.]+$/g, "")
    .replace(/\s*-\s*-\s*/g, " - ")
    .trim();
  return s;
}

/** "Chief Marketing Officer" as "CMO" where Merlin knows the letters; "Vice President" as "VP". */
export function shorten(s: string): string {
  return s
    .replace(/\bchief\s+([a-z][a-z ]*?)\s+officer\b/gi, (m, what: string) => CHIEF[what.toLowerCase().trim()] ?? m)
    .replace(/\b(?:senior\s+vice|svp)\s+president\b/gi, "SVP")
    .replace(/\bvice[\s-]+president\b/gi, "VP");
}

/** Title case where the source was all one case; the known letters in capitals; small words lower case inside. */
function tidyCase(s: string): string {
  const oneCase = s === s.toLowerCase() || s === s.toUpperCase();
  let out = s;
  if (oneCase)
    out = s
      .toLowerCase()
      .split(" ")
      .map((w, k) => (k > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(" ");
  return out.replace(CAPS, (m) => CAP_FIX[m.toLowerCase()] ?? m.toUpperCase());
}

/** The role alone in its short form ("CMO", "VP of Sales"), for a sentence that says "fractional" itself. Empty with none. */
export const shortSeatRole = (raw: string | null | undefined): string => tidyCase(shorten(bareSeatRole(raw)));
/** "Chief Revenue Officer" reads "CRO", as it does everywhere a card is small. Any other title stays as it is on file. */
export const shortTitle = (t: string | null | undefined): string | null => (t && /^(chief|vice president)\b/i.test(t) ? shortSeatRole(t) || t : (t ?? null));

/**
 * The seat's title: "Fractional" once, then the role in its short form. `fn` (the seat's function) is the fallback when
 * there is no usable role: "Fractional Marketing lead", or "Fractional" alone with neither.
 */
export function seatTitle(role: string | null | undefined, fn?: string | null): string {
  const bare = tidyCase(shorten(bareSeatRole(role)));
  if (bare && bare.length <= 40 && !/\d{2,}/.test(bare)) return `Fractional ${bare}`;
  return fn && fn !== "Other" ? `Fractional ${fn} lead` : "Fractional";
}
