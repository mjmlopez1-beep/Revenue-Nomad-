/**
 * Which words on a company's own page are somebody else's: a customer's praise, a review, a case study. Their numbers
 * ("We are a team of 60"), their places and their people stand there with no quotation marks as often as with them, and
 * none of it is about the company. The page says so itself, by the name of the part (html.ts `said`) or by the heading
 * over it, which holds until the next heading of its own level. Pure.
 */
import { sectionOf } from "../leaders/outside";
import type { Line, ReadPage } from "./html";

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
    if (l.said || under) out.add(l);
  }
  return out;
}
/** The page without them, for what it says of the company. */
export function ownWords(page: ReadPage): ReadPage {
  const theirs = othersWords(page, true);
  return theirs.size ? { ...page, lines: page.lines.filter((l) => !theirs.has(l)) } : page;
}
