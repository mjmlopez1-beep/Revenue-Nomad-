/**
 * Recruiting and staffing sold to others, told apart from looking after a company's own people. "Head of Talent Solutions"
 * runs a service, "Vice President, Recruiting" at a staffing firm runs the business, and "VP of Sales and Recruiting" sells
 * and hires: none of them is who leads People there. A Chief People Officer or an HR director is, at a staffing firm too.
 * Pure, no network.
 */
import { attrsOf } from "../about/extract";

/** A service or a product named for people, not the company's own: "HR Services", "Talent Marketplace", "People Advisory". */
const SOLD = /\b(?:people|talent|hr|human (?:resources|capital)|workforce|recruit(?:ing|ment)|staffing)\s+(?:solutions?|services?|advisory|consulting|consultancy|practice|network|marketplace|products?|platforms?|software|agency)\b/i;
/** What a company may call its own People team: "Director of HR Services", "VP People Services". At a firm that recruits for others it is what they sell. */
const OWN_SERVICES = /\b(?:people|hr|human (?:resources|capital)|employee) services\b/gi;
/** Hiring and nothing else of what a People team does. */
const HIRING = /\b(?:recruit\w*|talent|staffing|headhunt\w*|executive search|sourcing|placements?)\b/i;
/** The company's own people. */
const OWN_PEOPLE = /\b(?:chro|people|human (?:resources|capital)|hr|culture|employees?)\b/i;
/** A duty beside another job: "Sales and Recruiting". */
const ONLY_RECRUITING = /^\W*(?:recruit(?:ing|ment)|talent acquisition|staffing)\W*$/i;

/** This title's word for people or talent does not make its holder the People leader. `firm`: the company recruits for others. */
export const notPeopleLead = (said: string, firm = false): boolean => {
  const title = firm ? said : said.replace(OWN_SERVICES, "People");
  const own = title.replace(new RegExp(SOLD.source, "gi"), " ");
  return (SOLD.test(title) && !OWN_PEOPLE.test(own)) || (firm && HIRING.test(title) && !OWN_PEOPLE.test(own));
};
/** One part of a title that lists several jobs, and only hiring. */
export const recruitingBeside = (part: string): boolean => ONLY_RECRUITING.test(part);

const FIRM_NAME = /\b(?:staffing|recruit(?:ing|ment|ers?)|headhunt\w*|executive search|talent (?:partners|agency|solutions))\b/i;
const FIRM_INDUSTRY = /\bstaffing\b|\brecruit(?:ing|ment)\b|\bexecutive search\b/i;
/** What a firm says of itself in its own title or description. */
const FIRM_SAYS =
  /\b(?:staffing|recruiting|recruitment|headhunting|executive search|talent (?:acquisition|solutions))\s+(?:and\s+\w+\s+)?(?:firm|agency|agencies|company|partners?|services|solutions|experts|specialists|consultancy|consulting)\b|\btalent solutions\b|\b(?:staffing|recruiting|recruitment|executive search)\s*(?:,|&|and)\s*(?:\w+\s+){0,2}(?:staffing|recruiting|recruitment|consulting|executive search)\b/i;
/** The company recruits or staffs for others: by its name, its industry on file, or its home page's own title or description. */
export function recruitsForOthers(c: { name?: string | null; industry?: string | null; html?: string }): boolean {
  if (FIRM_NAME.test(c.name ?? "") || FIRM_INDUSTRY.test(c.industry ?? "")) return true;
  const head = (c.html ?? "").slice(0, 200_000);
  if (FIRM_SAYS.test((/<title\b[^>]{0,300}>([^<]{0,300})/i.exec(head)?.[1] ?? "").replace(/&amp;/g, "&"))) return true;
  for (const [tag] of head.matchAll(/<meta\b[^>]{0,1500}>/gi))
    if (((a) => /^(?:description|og:description|og:title)$/i.test(a.name || a.property || "") && FIRM_SAYS.test(a.content || ""))(attrsOf(tag))) return true;
  return false;
}
