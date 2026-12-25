/**
 * The wider reading of a company's people, with RN_SITE_FACTS on (lib/facts/types.ts). Fact check, Dec 2026: of the
 * people on pages Merlin had read, many were never kept, because the page printed the company's name between a name and
 * its title, because their title belongs to no function of ours ("Chief of Staff", "Head of Risk"), or because the team
 * stood on a page that is not a team page. With the switch off nothing here is called, and extract.ts and run.ts read as
 * they always did.
 *
 * What each rule must not take is as important as what it takes: a customer's quote with a title under it, a founder of
 * another company, a job at the parent company, an article about teams. Pure, no network.
 */
import type { ReadPage } from "../facts/html";
import { nameWordsOf } from "../nameWords";
import { otherCompanyIn, readsAsCompany, sameCompanyName } from "../titleCompany";
import { companysOwnName, pageSort, strangersPage } from "./real";
import { sectionOf } from "./outside";

/* ---------- the lines of a card ---------- */

/** The first letters of a line's words, as a card shows them in place of a photo: "Vera Tran" is VT, "Ana Lopez-Diaz" AL or ALD. */
const initialsOf = (s: string): string[] => {
  const by = (re: RegExp) => s.split(re).map((w) => /^\p{Lu}/u.exec(w)?.[0] ?? "").join("");
  return [by(/\s+/), by(/[\s-]+/)];
};
/**
 * A page's card lines without what stands beside a name and is neither name nor title: the site's own name printed as a
 * byline on every card, and a person's initials. A heading stays: the company's name as a heading opens a part of the page.
 */
export function plainCards<T extends { text: string; heading: boolean }>(cards: readonly T[], company: string | null | undefined, site: string | null): T[] {
  const byline = (t: string) => t.length <= 60 && companysOwnName(t, company, null, site);
  // One byline is a company's name in passing; the same one on card after card is a byline.
  const times = cards.filter((c) => byline(c.text)).length;
  return cards.filter((c, n) => {
    if (/^\p{Lu}{2,4}$/u.test(c.text)) {
      for (const k of [n - 1, n + 1]) if (cards[k] && initialsOf(cards[k].text).includes(c.text)) return false;
    }
    return c.heading || times < 2 || !byline(c.text);
  });
}

/** A degree printed after a name with no comma before it ("Marcus Bell Ph.D."). */
export const withoutDegree = (name: string | undefined): string | undefined => name?.replace(/\s+(?:ph\.?\s?d|m\.?\s?d|j\.?\s?d|ed\.?\s?d|mba|cpa|esq|rn|dvm|dds)\.?$/i, "") || undefined;

/* ---------- titles ---------- */

const JOB_AT_START = String.raw`(?:chief\b|c[a-z]{1,2}o\b|(?:senior |executive )?vice[\s-]president\b|[se]?vp\b|head of\b|president\b|(?:managing )?director\b)`;
const TOP_JOB = /\b(?:ceo|chief executive|co-?founder|founder|owner|president)\b/i;
/**
 * The part of a title that is a job here. A top leader's second job may be at the parent ("Global CEO and Larkfield Chief
 * Strategy Officer"): a company's name right before that job says so, and it says nothing of who leads a function here.
 */
export function jobsHere(title: string, company: string | null | undefined): string {
  if (!company) return title;
  const parts = title.split(/(\s*(?:&|\+|\/|,|\band\b)\s*)/i);
  if (parts.length < 3) return title;
  let top = false;
  const kept: string[] = [];
  for (let k = 0; k < parts.length; k += 2) {
    const p = parts[k];
    const before = new RegExp(String.raw`^((?:\p{Lu}[\p{L}\p{N}.&'’-]*\s+){1,3}?)(?=${JOB_AT_START})`, "iu").exec(p)?.[1]?.trim();
    if (top && before && /^\p{Lu}/u.test(before) && readsAsCompany(before) && !sameCompanyName(before, company)) continue;
    if (kept.length && k > 0) kept.push(parts[k - 1]);
    kept.push(p);
    top ||= TOP_JOB.test(p);
  }
  return kept.join("");
}

/** "Creator of Acme" at Acme: whoever made it. Nobody writes that of a customer or a guest. */
export function creatorHere(title: string, company: string | null | undefined, site?: string | null): boolean {
  const m = /^(?:the\s+)?(?:co-?)?(?:creator|maker|inventor)(?:\s*(?:&|and)\s*(?:owner|founder|ceo))?\s+(?:of|at|behind)\s+(.{2,60})$/i.exec(title.trim());
  return !!m && [company, site?.replace(/\.[a-z.]+$/i, "")].some((c) => !!c && sameWords(m[1], c));
}
const sameWords = (a: string, b: string): boolean => {
  const of = (s: string) => nameWordsOf(s.replace(/\.(?:com|io|ai|co|net|org|app)\b/gi, " ")).filter((w) => !/^(?:inc|llc|ltd|the|co|corp)$/.test(w)).join("");
  return of(a) !== "" && of(a) === of(b);
};
/** The title ends with this very company ("Founder & CEO, Acme" at Acme): their own leader, even on the home page. */
export function titleNamesUs(title: string, company: string | null | undefined): boolean {
  const m = /(?:,|\s[–—|·-]|\s(?:of|at)|\s*@)\s+([^,|]{2,60})$/i.exec(title.trim());
  return !!m && !!company && TOP_JOB.test(title.slice(0, m.index)) && !/\bvice[\s-]president\b/i.test(title) && sameWords(m[1], company);
}
const JOB_LAST = /\b(?:lead|head|officer|director|manager|chief|president|ceo|coo|cfo|cto|cmo|cro|cpo|counsel|partner|chair)$/i;
/**
 * Whether a title is held at another company (lib/titleCompany.ts), with what that rule takes for one and is none: a second
 * job after a comma ("Founder, CEO & Sales Lead"), and this company's own group written in letters. At Larkfield Energy
 * Partners "CEO, ILEP" is the association around LEP: three letters at least, so two companies never meet on "AI" or "US".
 */
export function heldElsewhere(title: string, company: string | null | undefined, site: string | null): boolean {
  const o = otherCompanyIn(title, company);
  if (!o) return false;
  if (JOB_LAST.test(o) && o.split(/\s+/).length <= 5) return false;
  if (!/^\p{Lu}{4,8}$/u.test(o)) return true;
  const letters = (company ?? "").split(/[^\p{L}\p{N}]+/u).filter((w) => /^\p{Lu}/u.test(w)).map((w) => w[0]).join("");
  const host = (site ?? "").replace(/^www\./, "").split(".")[0]?.toUpperCase() ?? "";
  return ![letters, host].some((x) => x.length >= 3 && x.length <= 6 && o.includes(x));
}
/** A job in the words themselves, the short ones by name: "CPTO" is one, "Cisco" is a company. */
const A_JOB = /\b(?:chief|c(?:eo|oo|fo|ro|mo|to|po|io|co|hro|lo|so|iso|go|bo|pto|do|xo|ao|no|aio)|vp|svp|evp|president|director|head|manager|lead|leader|officer|partner|counsel|engineer|scientist|designer|chair\w*|principal|architect|producer|editor|coach|trainer)\b/i;
/** "Alderbrook, Co-founder" under a quote: the company comes first, and it is not this one. */
export function companyFirst(title: string, company: string | null | undefined): boolean {
  const m = /^([^,|]{2,60}?)\s*(?:,|\||\s[–—-]\s)\s*(.{2,60})$/.exec(title.trim());
  return !!m && !!company && TOP_JOB.test(m[2]) && !TOP_JOB.test(m[1]) && !A_JOB.test(m[1]) && readsAsCompany(m[1]) && !sameCompanyName(m[1], company);
}
/** A job that is none here, whatever level its words have: the board, an adviser, an investor, a guest. */
export const OUTSIDER = /\b(?:board|advis(?:or|er|ory)|investor|trustee|chair(?:man|woman|person)?|observer|mentor|ambassador|alumn\w+|volunteer|intern|student|guest|speaker|contributor)\b/i;
/** A rank with nothing beside it ("Vice President", "Director") says neither what someone leads nor whether they lead at all. */
export const BARE_RANK = /^(?:(?:senior|corporate|group|first|regional|assistant|associate|deputy|executive(?!\s+director))\s+)*(?:chief|head|director|vp|svp|evp|avp|vice[\s-]president|partner|principal)$/i;

/* ---------- when someone started ---------- */

const JOINED_AS = /\bjoin\w*\b[^.;]{0,60}?\bas\s+(?:an?\s+|the\s+|our\s+|its\s+)?([^.;,]{2,60})/i;
const NOT_STAFF = /\b(?:consult\w+|contractor|advis\w+|freelanc\w+|intern|fractional|part[\s-]time|volunteer|investor|board)\b/i;
/**
 * The start a card's text gives for the job on it. "Joined as an adviser in spring 2024, full-time since 2026" is
 * 2026; one who joined in another job started this one on a day the page does not give. `plain` is the date as read today.
 */
export function startHere(text: string, plain: string | null, sameJob: (role: string) => boolean): string | null {
  const as = JOINED_AS.exec(text)?.[1];
  if (!as) return plain;
  if (NOT_STAFF.test(as)) return /\bfull[\s-]time\b[^.;]{0,30}?\b((?:19|20)\d{2})\b/i.exec(text)?.[1] ?? null;
  return sameJob(as) ? plain : null;
}

/* ---------- a team in one part of a page ---------- */

const flat = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "").replace(/[^\p{L}\p{N}& -]+/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();
const TEAM_PART = /^(?:(?:meet|our|the|about)\s+)*(?:(?:core|founding|executive|leadership|management|senior)\s+)?(?:team|leadership|founders?|co-?founders|people|crew|leaders)$|^(?:who we are|who are we)$|^(?:meet )?the (?:team|people|founders?|humans) behind .{2,40}$/;
/** A heading that opens a company's own people, whole and plain ("Meet the team."). */
export const teamHeading = (s: string): boolean => s.length <= 60 && TEAM_PART.test(flat(s));

/** Cards in one part of a page: two at least, or a line of three people's names is only a caption. */
const PART_CARDS = 2;
/** Lines of a bio between two cards of one part. */
const PART_GAP = 14;
/**
 * The people under a plain team heading on a page that is not one of people (a home page, a press kit): two or more cards,
 * each a name and right after it a title. The part ends at the next heading that is neither, unless every card has that
 * heading ("Speaks to"). What customers say comes after such a heading, so it is never read.
 */
export function partCards(page: ReadPage, is: { name: (s: string) => boolean; title: (s: string) => boolean; noise: (s: string) => boolean }): { name: string; title: string; text: string[] }[] {
  const lines = page.lines.filter((l) => l.zone === "main");
  const heads = new Map<string, number>();
  for (const l of lines) if (l.heading) heads.set(flat(l.text), (heads.get(flat(l.text)) ?? 0) + 1);
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].heading || !teamHeading(lines[i].text)) continue;
    const got: { name: string; title: string; text: string[] }[] = [];
    let gap = 0;
    for (let k = i + 1; k < lines.length && gap <= PART_GAP; k++) {
      const { text, heading } = lines[k];
      if (is.noise(text)) continue;
      if (is.name(text)) {
        let t = k + 1;
        while (t < lines.length && t < k + 3 && is.noise(lines[t].text)) t++;
        if (t < lines.length && is.title(lines[t].text)) {
          got.push({ name: text, title: lines[t].text, text: [] });
          k = t;
        }
        gap = 0;
        continue;
      }
      if (heading && !is.title(text) && (heads.get(flat(text)) ?? 0) < 2) break;
      const s = sectionOf(text, true);
      if (s && s !== "staff") break;
      got[got.length - 1]?.text.push(text);
      gap++;
    }
    if (got.length >= PART_CARDS) return got;
  }
  return [];
}

/* ---------- people who are not theirs, on a page that is ---------- */

/** A quotation of some length: a customer's words stand right over their name. */
export const longQuote = (s: string | undefined): boolean => !!s && s.length >= 40 && (/^["“«]/.test(s) || /["”»]\.?$/.test(s));

/* ---------- links ---------- */

/** A folder whose pages are one person each ("/team/vera-tran"), by its address: the list above it says all of them at once. */
export function onePersonsPage(url: string): boolean {
  let parts: string[];
  try {
    parts = new URL(url).pathname.toLowerCase().split("/").filter(Boolean);
  } catch {
    return false;
  }
  const at = parts.findIndex((p) => /^(?:(?:our|the|meet-the|meet-our)-)?(?:team|people|leadership|staff|management|leaders|bios?|person|author|authors|team-members?|members?)$/.test(p));
  const last = parts[parts.length - 1]?.replace(/\.(?:html?|php|aspx?)$/, "") ?? "";
  return at >= 0 && at < parts.length - 1 && /^[\p{L}]+(?:-[\p{L}.]+){1,4}$/u.test(last) && !/(?:^|-)(?:team|leadership|leaders|management|board|staff|people|advisors?|directors|founders?|executives?|sales|marketing|engineering|operations|about|us|our|page)(?:-|$)/.test(last);
}
/** An article by its address or its link: a date in the path, a long line of words, a headline. */
export function articleLike(url: string, text: string): boolean {
  const sort = pageSort(url);
  if (strangersPage(url)) return true;
  if (sort === "people" || sort === "home") return false;
  let path = "";
  try {
    path = new URL(url).pathname;
  } catch {
    return true;
  }
  const last = path.split("/").filter(Boolean).pop() ?? "";
  return /\/(?:19|20)\d{2}\/\d{1,2}(?:\/|$)/.test(path) || last.split("-").length >= 6 || (sort !== "about" && text.trim().split(/\s+/).length > 9);
}
/** The page that says where a company is, when no other did: "Contact", "Contact us", "Our offices", "Impressum". */
export function contactLink(url: URL, text: string): boolean {
  const last = url.pathname.toLowerCase().split("/").filter(Boolean);
  const words = /^(?:contact(?:[-_ ]?us)?|get[-_ ]in[-_ ]touch|kontakt|contacto|impressum|imprint|legal-notice|find[-_ ]us|visit[-_ ]us|(?:our[-_ ])?(?:locations?|offices?))(?:\.(?:html?|php|aspx?))?$/;
  return last.length > 0 && last.length <= 3 && (words.test(last[last.length - 1]) || words.test(text.trim().toLowerCase())) && !/\b(?:sales|support|demo|press|media)\b/.test(last.join(" "));
}
