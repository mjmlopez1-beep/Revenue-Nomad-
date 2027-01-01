/**
 * Whether a text on file as a company's About says nothing of what the company does (RN_SITE_FACTS=1): a notice about an
 * old name or a page that moved, or the page's list of dated headlines. Such a text is not shown, and the company's own
 * site is asked again. The whole text decides: "Birchwell (formerly Birch Labs) makes payroll software" is an About, and so
 * is a news company's own line. Pure.
 */
const NOTICE =
  /\b(?:is|was) (?:the |an? )?(?:former|old|previous|prior) (?:company |brand |business |trading )?name (?:of|for)\b|\b(?:shares?|posts?|publish(?:es)?) (?:its|our|their|all) (?:\w+ )?updates (?:on|at)\b|\bthis (?:page|account|profile|website|site) (?:is|has been|was) (?:no longer|now (?:closed|inactive|retired)|moved|retired|inactive|archived|replaced|deprecated)\b|\b(?:our|this) (?:page|website|site|account) has moved\b/i;
/** The text opens as a list of news does. */
const FEED = /^\W*(?:recent|latest|breaking|company|our|in the)?\s*(?:news|press releases?|headlines|announcements|updates|events|blog posts?|articles)\b/i;
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const DATED = new RegExp(`\\b${MONTH} \\d{1,2},? 20\\d\\d\\b|\\b\\d{1,2} ${MONTH},? 20\\d\\d\\b`, "gi");

export function noAbout(text: string | null | undefined): boolean {
  const t = String(text ?? "").slice(0, 4_000);
  if (!t.trim()) return false;
  if (NOTICE.test(t)) return true;
  const dates = t.match(DATED)?.length ?? 0;
  return dates >= 3 || (dates >= 1 && FEED.test(t));
}
