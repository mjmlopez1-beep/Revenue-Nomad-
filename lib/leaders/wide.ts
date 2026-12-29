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
import type { Line, ReadPage } from "../facts/html";
import { othersWords } from "../facts/others";
import { nameWordsOf } from "../nameWords";
import { AT_SCHOOL, otherCompanyIn, readsAsCompany, sameCompanyName } from "../titleCompany";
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
  const o = otherCompanyIn(title, company) ?? tailCompany(title, company);
  if (!o) return false;
  if (JOB_LAST.test(o) && o.split(/\s+/).length <= 5) return false;
  if (!/^\p{Lu}{4,8}$/u.test(o)) return true;
  const letters = (company ?? "").split(/[^\p{L}\p{N}]+/u).filter((w) => /^\p{Lu}/u.test(w)).map((w) => w[0]).join("");
  const host = (site ?? "").replace(/^www\./, "").split(".")[0]?.toUpperCase() ?? "";
  return ![letters, host].some((x) => x.length >= 3 && x.length <= 6 && o.includes(x));
}
/** "CFO of Norwood Dental": nobody leads finance of a function, so what follows is a company or a part of one. */
const CHIEF_OF = /\b(?:c(?:eo|oo|fo|ro|mo|to|po|io|co|hro|lo|so|iso|go|bo|pto|do)|chief [\p{L}& ]{3,40} officer)\s+(?:of|for)\s+([^,;|()]+)/iu;
/** The chief of a function, first in the title. After a vice president's or a director's comma stands what they lead ("Director, Soil Programs"), after a chief's rarely. */
const A_CHIEF = /^(?:(?:interim|acting|global|group|deputy|former)\s+|co-?)*(?:chief\b|c(?:oo|fo|ro|mo|to|po|io|co|hro|lo|so|iso|go|bo|pto|do)\b)/i;
/** A company named after such a title ("Chief Revenue Officer, Larkfield Energy"). A word of this company's own name in it makes it one of its parts. */
function tailCompany(title: string, company: string | null | undefined): string | null {
  if (!company) return null;
  const t = title.replace(/\s+/g, " ").trim().replace(AT_SCHOOL, "");
  if (/\b(?:former(?:ly)?|ex|previously|past|prior|retired)\b/i.test(t)) return null;
  const mine = new Set(nameWordsOf(company).map((w) => w.toLowerCase()).filter((w) => w.length > 3));
  const other = (raw: string | undefined) => {
    const v = (raw ?? "").replace(/^[\s(]+|[\s).]+$/g, "").trim();
    return v && !A_JOB.test(v) && !A_LICENCE.test(v) && readsAsCompany(v) && !sameCompanyName(v, company) && !nameWordsOf(v).some((w) => mine.has(w.toLowerCase())) ? v : null;
  };
  const of = other(CHIEF_OF.exec(t)?.[1]);
  if (of) return of;
  const parts = t.split(/\s*[,|]\s*|\s+[-–—·•]\s+/);
  return parts.length > 1 && A_CHIEF.test(parts[0]) ? other(parts[parts.length - 1]) : null;
}
/** A job in the words themselves, the short ones by name: "CPTO" is one, "Cisco" is a company. */
const A_JOB = /\b(?:chief|c(?:eo|oo|fo|ro|mo|to|po|io|co|hro|lo|so|iso|go|bo|pto|do|xo|ao|no|aio)|vp|svp|evp|president|director|head|manager|lead|leader|officer|partner|counsel|engineer|scientist|designer|chair\w*|principal|architect|producer|editor|coach|trainer)\b/i;
/** A trade or a licence and what kind, nothing else ("Associate Broker", "Certified Public Accountant"): a person's own. With a name before it ("Compass Realtor") it is a company's. */
const A_LICENCE = /^(?:(?:certified|licensed|registered|chartered|public|associate|assistant|senior|staff|lead|real|estate|tax|financial|finance|business|data|patent|clinical|forensic|insurance|mortgage|investment|management|research|security|systems|credit|general|independent|and|&)\s+)*(?:accountant|broker|attorney|lawyer|physician|realtor|analyst|actuary|auditor|economist|psychologist|pharmacist|nurse|consultant|specialist|professional)$/i;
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

/** Words of an earlier job told aside: at another company, before this one. */
const ELSEWHERE_BEFORE = /\b(?:prior to|before)\s+(?:joining|coming|that)\b|\b(?:previously|formerly)\b/i;
const NEW_JOB = String.raw`(?:chief|c[efomrti]o\b|president|vice|vp\b|svp\b|evp\b|head\b|director|manager|lead(?:er)?\b|partner|(?:his|her|their|this) (?:current|present)|(?:current|present) (?:role|position))`;
/** Words that say someone had other jobs at the company before the one on the card. */
const MOVED_UP = new RegExp(
  [
    String.raw`\b(?:became|promot(?:ed|ion)|rose|risen|rising|advanced|elevated|transition(?:ed|ing)|progress(?:ed|ing)|ascended)\b`,
    String.raw`\b(?:worked|working|moved|climbed|grew|grown) (?:(?:his|her|their) way )?(?:up|into|through|from)\b`,
    String.raw`\b(?:before|prior to) (?:becoming|being|taking|moving|assuming|stepping|leading|(?:his|her|their) (?:current|present))\b`,
    String.raw`\b(?:held|holding|filled|served in|worked in)\b[^.;]{0,30}\b(?:roles|positions|capacities|departments|jobs)\b`,
    String.raw`\b(?:variety|series|number|range) of (?:\w+ ){0,2}(?:roles|positions|jobs)\b`,
    String.raw`\b(?:started|starting|began|beginning)\b[^.;]{0,30}\bas\b`,
    String.raw`\b(?:named|appointed|assumed|took (?:on|over)|stepped into|moved to)\b[^.;]{0,30}?\b${NEW_JOB}`,
    String.raw`\b(?:later|then|since then|eventually|ultimately|subsequently|now)\b[^.;]{0,40}?\b(?:as|serv\w+|becom\w+|leads?|led|oversees|role)\b`,
  ].join("|"),
  "i",
);
/** The text tells of other jobs at this company, so the day its writer joined is not the day they took the one on the card. */
export const movedUp = (text: string): boolean => text.split(/(?<=[.;!?])\s+/).some((x) => !ELSEWHERE_BEFORE.test(x) && MOVED_UP.test(x));

/* ---------- a team in one part of a page ---------- */

const flat = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "").replace(/[^\p{L}\p{N}& -]+/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();
const TEAM_PART = /^(?:(?:meet|our|the|about)\s+)*(?:(?:core|founding|executive|leadership|management|senior)\s+)?(?:team|leadership|founders?|co-?founders|people|crew|leaders)$|^(?:who we are|who are we)$|^(?:meet )?the (?:team|people|founders?|humans) behind .{2,40}$/;
/** "Our partners": a firm's own, or the companies it works with. Only a title that says so makes someone one of theirs. */
export const partnersPart = (heading: string): boolean => /^(?:(?:our|the|meet|meet our|meet the)\s+)?partners$/.test(flat(heading));
export const partnersTitle = (title: string): boolean => /\b(?:partner|principal|founder|owner|shareholder|member|counsel|attorney|president|ceo|chief executive|managing)\b/i.test(title);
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

const OPENS = /^["“”«]/, CLOSES = /["“”»][.!]?$/;
/** Lines one customer's card has over the name and under it. */
const SAID_OVER = 6, SAID_UNDER = 5;
/**
 * The name at `i` signs the words over it: they open a small block of the page that holds this one person. With quotation
 * marks that is a customer or a guest. Without them two sentences' worth may still be ("The rollout took a week. VP of
 * Sales"), but under a founder's or a CEO's name they are the company's own letter. Every name of a team stands in a block
 * with others, or opens its own; the motto that ends one card is a block away from the next name.
 */
function signs(lines: readonly Line[], i: number, isTitle: (s: string) => boolean): boolean {
  let k = i - 1;
  while (k >= 0 && i - k <= SAID_OVER && lines[k].low >= lines[i].low) k--;
  if (k < 0 || i - k > SAID_OVER) return false;
  let end = i + 1;
  while (end < lines.length && end - i <= SAID_UNDER && lines[end].low > lines[k].low) end++;
  if (end - i > SAID_UNDER) return false;
  // One person has one title; a company's name under it may read like a second name ("Larkfield Energy").
  if (lines.slice(k, end).filter((l) => isTitle(l.text)).length > 1) return false;
  const over = lines.slice(k, i);
  // A photo's text that says who is on it is no quotation.
  const own = lines[i].text.split(/[\s,]+/)[0];
  if (over.some((l) => l.text.includes(own))) return false;
  if (OPENS.test(over[0].text) || CLOSES.test(over[over.length - 1].text)) return true;
  const title = lines[i + 1];
  return end > i + 1 && !TOP_JOB.test(title.text) && over.every((l) => !l.heading) && over.some((l) => l.text.length >= 40 && /[.!?]$/.test(l.text));
}
/**
 * Whoever a page names only among what others say of it: a customer, a reviewer. The page's own parts and headings say so
 * (lib/facts/others.ts), and so do the words a name signs. `built`: a site builder's testimonial blocks are also used
 * for teams, and where nobody stands outside of them and no line in them is a quotation, a plain team heading may decide.
 */
export function spokenFor(page: ReadPage, nameOn: (line: string) => string | null, isTitle: (s: string) => boolean): { only: (key: string) => boolean; built: boolean } {
  const theirs = othersWords(page);
  const inside = new Set<string>();
  const own = new Set<string>();
  let quotes = false;
  const lines = page.lines.filter((l) => l.zone !== "hidden");
  lines.forEach((l, i) => {
    if (theirs.has(l)) quotes ||= OPENS.test(l.text) || CLOSES.test(l.text);
    const who = nameOn(l.text);
    if (!who) return;
    const signed = !theirs.has(l) && signs(lines, i, isTitle);
    if (signed) quotes = true;
    (theirs.has(l) || signed ? inside : own).add(who);
  });
  return { only: (key) => inside.has(key) && !own.has(key), built: inside.size > 1 && own.size === 0 && !quotes };
}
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
