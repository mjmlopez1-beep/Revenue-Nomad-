/**
 * Which words on a company's own page are somebody else's: a customer's praise, a review, a case study. Their numbers
 * ("We are a team of 60"), their places and their people stand there with no quotation marks as often as with them, and
 * none of it is about the company. The page says so itself, by the name of the part (html.ts `said`) or by the heading
 * over it, which holds until the next heading of its own level. Pure.
 */
import { sectionOf } from "../leaders/outside";
import type { Line, ReadPage } from "./html";
import { toAProgram } from "./orders";
import { namePattern } from "./place";

const CUSTOMERS =
  /^(?:(?:our|the|meet|read|see|more|featured|recent|latest|real|selected)\s+)*(?:(?:client|customer|member|user|patient|partner|success)s?['’]?s?\s+(?:success\s+)?(?:stor(?:y|ies)|spotlights?|voices|words|feedback|quotes?|wins|testimonials?|reviews?)|testimonials?|reviews|case\s+stud(?:y|ies)|customers|clients)(?![\p{L}\p{N}])/iu;
/** Heading words of people who are not customers either: what a part on investors says of money may be the company's own. */
const NOT_CUSTOMERS = /\b(?:advis\w+|invest\w+|back(?:ed|ers)|mentors?|board|speakers?|alumni|team)\b/i;
/** A heading that opens a part where customers speak, or where one customer's story is told. */
export const customersPart = (heading: string): boolean => heading.length <= 90 && (CUSTOMERS.test(heading.trim()) || (sectionOf(heading, true) === "outside" && !NOT_CUSTOMERS.test(heading)));

/** A heading over other companies: what stands under it ("Headquarters: Reno, Nevada") is said of them. A firm's own partners are people, so this is for its facts only. */
const FIRMS =
  /^(?:(?:our|the|meet|see|all|current|past|active|selected|featured|strategic|technology|channel|trusted|official)\s+)*(?:partners?|portfolio(?:\s+compan(?:y|ies))?|investments|compan(?:y|ies)\s+we\s+.{2,20}|brands|subsidiaries|affiliates|integrations|vendors|suppliers|distributors|dealers|resellers|members|sponsors|exhibitors)$/iu;

/** The lines of a page that are not the company's own words. `firms`: nor are those under a heading over other companies. */
export function othersWords(page: ReadPage, firms = false): Set<Line> {
  const out = new Set<Line>();
  let under = 0; // the level of the customers' heading above, 0 when there is none
  for (const l of page.lines) {
    if (l.zone === "hidden") continue;
    if (l.zone === "footer") under = 0;
    else if (l.level) {
      if (customersPart(l.text) || (firms && FIRMS.test(l.text.trim()))) under = under ? Math.min(under, l.level) : l.level;
      else if (under && l.level <= under) under = 0;
    }
    if (l.said || under || toAProgram(l.text)) out.add(l);
  }
  return out;
}
/** Labels only a profile of somebody has: a customer's box gives its industry and what it uses. */
const PROFILE = /^(?:industry|sector|vertical|use\s+cases?|products?\s+used|customer(?:\s+since)?|client(?:\s+since)?|company\s+size|team\s+size)\s*(?::\s*.{0,60})?$/i;
const FACT = /^(?:(?:(?:global|corporate|company)\s+)?(?:headquarters|hq)|location|(?:year\s+)?founded|employees|(?:company|team)\s+size)\s*(?::\s*.{0,60})?$/i;
/** A heading over the company's own facts: "Company overview", "Quick facts", "About us". */
const OWN_HEAD = /\b(?:our|we|us|about|company|facts|glance|overview|numbers|who|information|info|profile|snapshot)\b/i;
/** The boxes of facts about somebody else: with a profile's labels, under a heading that is neither the company's name nor its own words. */
export function theirBoxes(lines: readonly Line[], names: readonly (string | null | undefined)[]): Set<Line> {
  const out = new Set<Line>();
  const own = names.map(namePattern).filter(Boolean);
  const mine = own.length ? new RegExp(`^(?:about\\s+|meet\\s+)?(?:${own.join("|")})(?![\\p{L}\\p{N}])`, "iu") : null;
  for (let i = 0; i < lines.length; i++) {
    if (out.has(lines[i]) || lines[i].text.length > 80 || !PROFILE.test(lines[i].text)) continue;
    let a = i, b = i;
    while (a > 0 && i - a < 14 && !(lines[a].level && !PROFILE.test(lines[a].text) && !FACT.test(lines[a].text)) && lines[a - 1].text.length < 80) a--;
    while (b < lines.length - 1 && b - i < 14 && lines[b + 1].text.length < 80 && !(lines[b + 1].level && !PROFILE.test(lines[b + 1].text) && !FACT.test(lines[b + 1].text))) b++;
    const box = lines.slice(a, b + 1);
    if (!box.some((l) => l !== lines[i] && FACT.test(l.text))) continue;
    const head = lines.slice(0, a + 1).reverse().find((l) => l.level && !PROFILE.test(l.text) && !FACT.test(l.text));
    if (!box.some((l) => /^(?:customer|client)\b/i.test(l.text)) && head && (OWN_HEAD.test(head.text) || mine?.test(head.text))) continue;
    for (const l of box) out.add(l);
  }
  return out;
}
/** The page without them, for what it says of the company. */
export function ownWords(page: ReadPage): ReadPage {
  const theirs = othersWords(page, true);
  return theirs.size ? { ...page, lines: page.lines.filter((l) => !theirs.has(l)) } : page;
}
