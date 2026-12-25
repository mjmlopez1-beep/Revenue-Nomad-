/**
 * Who on a company's own pages does not work there (fact check, Dec 2026: an advisory board member who runs sales at a
 * large company read as the sales leader, "Confirmed", and as the person to write to). A team page often lists advisers,
 * investors, speakers and the members of an outside group under a heading of their own, with the titles they hold elsewhere.
 *
 *   sectionOf(line)      a heading's own words: "outside" (Advisors, Speakers, What our customers say), "board" (Board of
 *                        Directors: only a CEO, a president or a founder counts from it), "staff" (Our team, Leadership),
 *                        or null for a line that is no such heading
 *   outsidePath(parts)   the page itself is one of them ("/advisory-board", "/about/advisors", "/speakers")
 *
 * The whole heading decides, never a word in it: "Partner Success" and "Board operations" are no such heading. Pure.
 */

export type Section = "outside" | "board" | "staff";

const flat = (s: string) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’]/g, "'")
    .toLowerCase()
    .replace(/[^\p{L}'&\s-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const LEAD = String.raw`(?:(?:our|the|meet|meet our|meet the)\s+)?`;
const KIND = String.raw`(?:(?:strategic|scientific|medical|clinical|technical|industry|executive|expert|senior|external|featured|guest|keynote|past|former|trusted|founding|business|community|global)\s+)*`;
const OUTSIDE = new RegExp(
  `^${LEAD}${KIND}(?:` +
    [
      String.raw`advis(?:or|er)s?(?:\s+(?:&|and)\s+(?:investors?|partners?|mentors?|board|board members|supporters))?`,
      String.raw`(?:board of advis(?:or|er)s|advis(?:ory|or|er)s?\s+(?:board|council|team|committee|group|panel|members|board members)|council of advis(?:or|er)s)`,
      String.raw`(?:investors?|backers|mentors|speakers|presenters|panelists?|panellists|moderators|judges|sponsors|supporters|ambassadors|volunteers|contributors|alumni|guests?|instructors|faculty)(?:\s+(?:&|and)\s+(?:investors?|advis(?:or|er)s|partners?|backers|mentors|speakers|panelists|guests|supporters))?`,
      String.raw`(?:ecosystem|collective|network)(?:\s+(?:members|partners|boosters|experts|leaders|team))?`,
      String.raw`(?:marketing|sales|expert|talent|creative|fractional|advisor|consultant|leadership)\s+(?:collective|network|ecosystem)`,
      String.raw`(?:fractional|contract|consulting)\s+(?:team|leaders|leadership|executives|partners|experts|consultants)`,
      String.raw`(?:friends|friends of .{2,40})`,
      String.raw`(?:customers|clients)`,
      String.raw`testimonials?`,
    ].join("|") +
    ")$",
);
const SAYS = /^(?:what|hear|see what|why)\b.{0,40}\b(?:customers?|clients?|members|users|partners|people|they|others|leaders)\b.{0,30}\b(?:say|saying|said|think|love|trust|choose)\b.*$|^(?:trusted|loved|used|backed|supported) by\b.{0,60}$|^hear from (?:our )?(?:customers|clients|members|partners|users)$/;
const BOARD = new RegExp(`^${LEAD}(?:(?:non-executive|independent|executive|company|corporate)\\s+)*(?:board|board of (?:directors|trustees|governors|managers)|board members|board leadership|directors|trustees|non-executive directors)$`);
const FNS = "sales|marketing|revenue|growth|operations|finance|people|people & culture|people and culture|hr|human resources|product|engineering|technology|design|customer success|customer experience|legal|commercial|business development|partnerships|data|analytics|creative|client services|administration|programs";
const STAFF = new RegExp(
  `^${LEAD}(?:(?:core|full|whole|entire|executive|senior|global|company|founding|extended|management|leadership|operations|us|full-time)\\s+)*(?:team|staff|leadership|leaders|leadership team|management|management team|executives?|founders?|founding team|people|employees|crew|partners|who we are|${FNS})(?:\\s+(?:team|staff|leadership|department))?$`,
);

/** Two groups under one heading ("Our Board & Advisors", "Investors and Board"): read as the board is, by the wider reading only (lib/leaders/wide.ts). */
const GROUP = String.raw`(?:board(?: of (?:directors|trustees|advis(?:or|er)s))?|directors|trustees|investors?|backers|partners|observers|advis(?:or|er)s|advisory(?: board)?|mentors)`;
const MIXED = new RegExp(String.raw`^${LEAD}${GROUP}(?:\s*,\s*${GROUP})*\s*(?:&|\band\b)\s*(?:our\s+)?${GROUP}$`);
/** More parts whose people work elsewhere, by the wider reading only: who a firm works with, guests of a show or an event, people remembered. */
const ELSEWHERE = new RegExp(
  String.raw`^(?:in (?:loving )?memor(?:y|iam)(?: of.*)?|remembering .{2,60})$|\b(?:leaders|executives|people|companies|brands|teams|clients|customers|founders|organi[sz]ations|those|who|whom) we(?:'ve| have)? (?:worked|work|partnered|partner|served|serve|supported|support|helped|help)(?: with)?$|^(?:on|from|listen to|hear)\b.{0,30}\bpodcast\b.*$|^${LEAD}(?:(?:recent|latest|past|upcoming|featured|all)\s+)*(?:podcasts?|webinars?|episodes?|interviews?|conferences?|panels?|case stud(?:y|ies)|(?:client|customer|success) stor(?:y|ies)|(?<=(?:recent|latest|past|upcoming|featured)\s)events?|events?(?=\s+(?:guests?|speakers?|hosts?)$))(?:\s+(?:guests?|speakers?|hosts?|interviews?|episodes?))?$`,
);
/** What a heading says of the people under it, or null when it is no heading of people. */
export function sectionOf(line: string, wide = false): Section | null {
  const t = flat(line);
  if (!t || t.length > 90) return null;
  if (OUTSIDE.test(t) || SAYS.test(t) || (wide && ELSEWHERE.test(t))) return "outside";
  if (BOARD.test(t) || (wide && MIXED.test(t))) return "board";
  return STAFF.test(t) ? "staff" : null;
}

const PATH = /^(?:(?:our|the|meet|meet-our|meet-the|strategic|scientific|medical|clinical|technical|expert)-)*(?:advis(?:or|er)s?|advis(?:ory|or|er)s?-(?:board|council|team|committee|group|members)|board-of-advis(?:or|er)s|speakers?|guest-speakers|mentors?|panelists|ambassadors|contributors|alumni|judges|sponsors|volunteers|backers|our-investors|ecosystem|(?:expert|talent|advisor|partner)-network|collective)$/;
/** A page of people who do not work there, by any part of its address (as lib/leaders/real.ts splits it). */
export const outsidePath = (parts: readonly string[]): boolean => parts.some((p) => PATH.test(p));
