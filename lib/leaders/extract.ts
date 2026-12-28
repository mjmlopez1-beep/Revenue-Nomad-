/**
 * Leaders out of a company's own pages, by rules (no AI, no paid data): JSON-LD Person (a name and
 * a jobTitle), team cards (a name next to a title), and press lines ("appoints … as Chief Revenue
 * Officer", "joins … as VP Sales", "joined in 2024") with the press release's date. No network
 * here; see lib/leaders/run.ts.
 *
 * A Candidate holds the function, level, kind, since and source, and the person's name and title as
 * the page prints them, only when they come as a clear name-and-title card or a press release
 * naming an appointment. Only a function's leader (Director and above) and the top leader (CEO,
 * president or founder) are ever candidates: nobody below a function's leader.
 */
import { cleanText } from "../about/extract";
import { DIRECTOR_PLUS, seniorityOf, type Seniority } from "../seniority";
import { functionOf, PERSON_NAME_RE } from "../tableFields";
import { neverAName } from "../nameWords";
import { LEADER_LEVELS, type LeaderHow, type LeaderKind, type LeaderLevel } from "./types";
import { parseOwn } from "../ownKeys";
import { companysOwnName, namedInTitle, oneTitle, pageHeading, pageSort, peoplePage, pressPage } from "./real";
import { notPeopleLead, recruitingBeside } from "./recruits";
import { sectionOf, type Section } from "./outside";
import { namesOtherCompany } from "../titleCompany";
import { tidyTitle } from "../titleTidy";
import { readPage, type ReadPage } from "../facts/html";
import { madeUpPeople } from "../facts/guard";
import { ownWords } from "../facts/others";
import { BARE_RANK, companyFirst, creatorHere, heldElsewhere, jobsHere, longQuote, movedUp, OUTSIDER, partCards, partnersPart, partnersTitle, plainCards, spokenFor, startHere, titleNamesUs } from "./wide";

/**
 * One function's leader read on a page. `date`: the press release's day ("2024-11-05") or month, to
 * tell newer from older. `name` and `title`: the person as the page prints them, when the page names
 * them clearly. `fn` TOP_FN with `top` (0 CEO, 1 president, 2 founder): the company's top leader.
 */
export interface Candidate {
  fn: string;
  level: LeaderLevel;
  kind: LeaderKind;
  since?: string;
  /** When they joined, where that is not since when they hold this job (LeaderFn.joined). */
  joined?: string;
  how: LeaderHow;
  url: string;
  date?: string;
  name?: string;
  title?: string;
  top?: number;
  /** The card may be a customer's (a quotation stands right over it): read as before, and never one of the others (pick.ts pickMore). */
  loose?: true;
}

/** The function key of the company's top leader (a CEO, president or founder): never one of FUNCTIONS. */
export const TOP_FN = "Top leader";
/** The function key of a leader's title Merlin has no function for ("Chief of Staff", "Head of Risk"): a person who leads there, never who leads a function. Only the wider reading gives it (lib/leaders/wide.ts). */
export const ALSO_FN = "Also there";

/* ---------- titles ---------- */

/** Functions a leader is kept for: every function but the catch-alls (a CEO or founder is not a function's leader here). */
const SKIP_FNS = new Set(["Executive", "Other"]);
/** A title that is not the person's current role. */
const NOT_NOW = /\b(?:former(?:ly)?|ex-|previously|retired|emerit(?:us|a)|alumn[ia]|past)\b/i;

/** Fractional, interim, advisory or part-time, from the title's own words; else full-time. */
export function kindOf(title: string): LeaderKind {
  if (/\bfractional\b/i.test(title)) return "fractional";
  if (/\b(?:interim|acting)\b/i.test(title)) return "interim";
  if (/\badvis(?:or|er|ory)\b/i.test(title)) return "advisor";
  if (/\bpart[\s-]?time\b/i.test(title)) return "part-time";
  return "full-time";
}

/** Titles the function rules (functionOf) read better spelled out. */
function spellOut(t: string): string {
  return (
    t
      // "Chief Marketing and Revenue Officer" is a CMO and a CRO.
      .replace(/\bchief\s+([a-z][a-z ]*?)\s*(?:&|\+|\/|\band\b)\s*([a-z][a-z ]*?)\s+officer\b/gi, "Chief $1 Officer & Chief $2 Officer")
      .replace(/\bcgo\b/gi, "Chief Growth Officer")
      .replace(/\bchief customer officer\b/gi, "Chief Customer Success Officer")
      // A CPTO leads Product and Technology; a CPO-and-CTO in one, as a team page spells it.
      .replace(/\bcpto\b/gi, "Chief Product Officer & Chief Technology Officer")
      // A Chief Business Officer (CBO) and a bare CCO run the commercial side: Sales, as a Chief Commercial Officer does.
      .replace(/\b(?:chief business officer|cbo|cco)\b/gi, "Chief Commercial Officer")
  );
}

/**
 * Function words a leader's title uses that the seat rules (functionOf) leave to other cues: "VP of Technology",
 * "Vice President of Information Technology", "Head of IT", "VP Ops", "Director of People". Only for a title that already
 * reads as a leader's (classifyTitle checks the level), so a bare word never makes a function.
 */
const LEADER_FN_WORDS: [RegExp, string][] = [
  // "IT" and "HR" only in capitals: "it" is a word.
  [/\b(?:information technology|technology|engineering)\b/i, "Technology"],
  [/\bIT\b/, "Technology"],
  [/\b(?:operations|ops)\b/i, "Operations"],
  [/\b(?:people|human resources|talent)\b/i, "People"],
  [/\bHR\b/, "People"],
];
/** What may stand right before "Operations" when all of a company's are meant: a rank, a small word, or the whole of it ("Global", "Business"). */
const ALL_OPERATIONS =
  /^(?:of|for|the|and|over|&|\+|\/|[-\u2013\u2014|:]|.*[,;:(|/]|senior|sr\.?|executive|lead|chief|head|director|president|officer|vp|svp|evp|avp|manager|fractional|interim|acting|deputy|global|worldwide|international|national|corporate|company|company[- ]?wide|business|commercial|general|group|internal|firm|agency|studio|strategic|strategy|financial|finance|u\.?s\.?a?\.?|americas?|american|europe(?:an)?|emea|apac)$/i;
/** A title that leads one kind of operations ("Director, Payment Operations", "VP Store Operations"): not who runs the company's. */
function partOfOperations(t: string): boolean {
  const said = [...t.matchAll(/(?:(\S+)\s+)?\b(?:operations|ops)\b/gi)];
  return said.length > 0 && !/\bcoo\b|\bchief operat/i.test(t) && said.every((m) => !!m[1] && !ALL_OPERATIONS.test(m[1]));
}
/**
 * A leader title's function: the seat rules first, then LEADER_FN_WORDS. The seat rules read "Vice President of People"
 * as Executive (its "president"): a vice president's title names a function, so the words decide there.
 */
function leaderFnOf(t: string, firm: boolean): string | null {
  const fn = namedFnOf(t);
  return fn === "People" && notPeopleLead(t, firm) ? null : fn;
}
function namedFnOf(t: string): string | null {
  const f = functionOf(t);
  if (f && !(f === "Executive" && /\b(?:vice|svp|evp|avp)[\s-]*president\b/i.test(t))) return f === "Operations" && partOfOperations(t) ? null : f;
  const said = LEADER_FN_WORDS.find(([re]) => re.test(t))?.[1] ?? f;
  return said === "Operations" && partOfOperations(t) ? null : said;
}

const levelOf = (s: Seniority | null): LeaderLevel | null => (s && DIRECTOR_PLUS.includes(s) ? (s as LeaderLevel) : null);

/** A chair at a school beside the job ("Chief Technology Officer, Assistant Clinical Professor"): its "assistant" is no rank here. */
const AT_SCHOOL = /\s*[,;|]\s*(?:adjunct|assistant|associate|clinical)\s(?:[a-z]+\s)?professor\b[^,;|]*/i;
/**
 * The functions a title leads, each with its level and the kind of seat: "Chief Revenue Officer"
 * is Sales at C-level, "CMO & CRO" and "Chief Marketing and Revenue Officer" are both Marketing
 * and Sales, "VP Sales and Marketing" is VP of both. Titles below Director, a CEO or founder, and
 * a former role give nothing. `firm`: the company recruits for others (lib/leaders/recruits.ts).
 */
export function classifyTitle(raw: string, firm = false): { fn: string; level: LeaderLevel; kind: LeaderKind }[] {
  const title = cleanText(raw).slice(0, 160).replace(AT_SCHOOL, "");
  if (!title || NOT_NOW.test(title)) return [];
  const kind = kindOf(title);
  const t = spellOut(title);
  const whole = seniorityOf(t);
  const out: { fn: string; level: LeaderLevel; kind: LeaderKind }[] = [];
  const add = (fn: string | null, level: LeaderLevel | null) => {
    if (!fn || !level || SKIP_FNS.has(fn) || out.some((x) => x.fn === fn)) return;
    out.push({ fn, level, kind });
  };
  const parts = t.split(/\s*(?:&|\+|\/|\band\b)\s*/i).filter((p) => p.trim());
  let beside = false;
  for (const p of parts) {
    const own = seniorityOf(p);
    // "VP of Sales and Recruiting": hiring beside another job is not the People seat.
    if (parts.length > 1 && !own && recruitingBeside(p)) {
      beside = true;
      continue;
    }
    // A part with a level of its own keeps it ("Sales Manager" stays a manager); one without takes the title's ("VP Sales and Marketing").
    add(leaderFnOf(p, firm), own ? levelOf(own) : levelOf(whole));
  }
  if (!out.length && parts.length > 1 && !beside) add(leaderFnOf(t, firm), levelOf(whole));
  return out;
}

/**
 * A title an earlier reader filed under People for a word that sells or hires for others ("Head of Talent Solutions"), and
 * this one does not. Only for a title with such a word: a leader's seat may come from more than their title.
 */
export const wrongPeopleSeat = (fn: string, title: string | undefined, firm = false): boolean =>
  fn === "People" && !!title && (notPeopleLead(title, firm) || /\brecruit|\bstaffing\b|\btalent acquisition\b/i.test(title)) && !classifyTitle(title, firm).some((c) => c.fn === "People");

/** The function a stored seat is filed under is one this reader does not give its title: "VP Store Operations" under Operations. */
export const notItsSeat = (fn: string, title: string, firm = false): boolean => !classifyTitle(title, firm).some((c) => c.fn === fn);
/** The same, for the one reason that needs no look at the page: a part of the operations is not all of them. */
export const partSeat = (fn: string, title: string, firm = false): boolean => fn === "Operations" && partOfOperations(title) && notItsSeat(fn, title, firm);

/** Titles that only sound like the top: someone who works for the CEO, or a CEO's office. */
const NOT_TOP = /\b(?:assistant|associate|office of|chief of staff|to the|staff)\b/i;
/**
 * The company's top leader from a title: 0 a CEO ("CEO, Co-Founder", "Chief Executive Officer"),
 * 1 a president ("President & COO", never a vice president or a president of a division), 2 a
 * founder. Null for anything else, and for a former role.
 */
export function topRank(raw: string): number | null {
  const t = cleanText(raw).slice(0, 160);
  if (!t || NOT_NOW.test(t) || NOT_TOP.test(t)) return null;
  if (/\b(?:chief executive(?: officer)?|co-?ceo|ceo)\b/i.test(t)) return 0;
  if (/\bpresident\b/i.test(t) && !/\b(?:vice|svp|evp|avp)[\s-]*president\b|\bpresident\s+(?:of|for)\b|\bpresident,\s*(?!co-?founder|founder|ceo)\p{L}/iu.test(t)) return 1;
  if (/\b(?:co-?)?founder\b/i.test(t)) return 2;
  return null;
}
/** A title's functions (classifyTitle) and, for a CEO, a president or a founder, the top leader too. */
export function classifyAll(raw: string, firm = false): { fn: string; level: LeaderLevel; kind: LeaderKind; top?: number }[] {
  const out: { fn: string; level: LeaderLevel; kind: LeaderKind; top?: number }[] = classifyTitle(raw, firm);
  const top = topRank(raw);
  if (top !== null) out.push({ fn: TOP_FN, level: "C-level", kind: kindOf(raw), top });
  return out;
}

/** The more senior of two levels comes first (a negative number when `a` is more senior). */
export const levelRank = (l: LeaderLevel) => LEADER_LEVELS.indexOf(l);

/* ---------- names ---------- */

const NAME_STOP =
  /\b(?:chief|officer|president|vp|vice|head|director|manager|lead|leader|team|leadership|management|board|our|the|meet|about|company|sales|marketing|revenue|growth|operations|finance|people|product|customer|success|partner|partners|founder|co-founder|advisor|advisors|contact|news|press|read|more|view|bio|email|careers|executive|executives|services|solutions|home|blog|global|inc|llc|ltd)\b/i;
const PARTICLE = /^(?:de|da|del|della|di|du|van|von|der|den|la|le|al|el|bin|ibn|st\.?|mc|mac)$/i;
/**
 * A name without the quotes and possessives a page wraps it in (owner beta 2026-12-04: "Write to Tosh' at Navigator
 * Medicines"): quotes around a word go ("‘Tosh’ Kumar" is Tosh Kumar), and so does a possessive on the last word ("Jane
 * Doe's", "Jane Jones'"). An apostrophe inside a name stays (O'Brien, D’Angelo).
 */
export function tidyName(raw: string): string {
  const ws = String(raw ?? "").trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  return ws
    .map((w, i) => {
      let x = w.replace(/^['‘’"“”`´]+/u, "");
      if (i === ws.length - 1) x = x.replace(/['’]s$/iu, "");
      return x.replace(/['‘’"“”`´]+$/u, "");
    })
    .filter(Boolean)
    .join(" ");
}
/** What people write around their name: a degree or a credential after it, a pronoun or a note in brackets. */
const LETTERS_AFTER = /^(?:(?:jr|sr|esq|ph\.?\s?d|m\.?\s?d|j\.?\s?d|dr\.?\s?ph|ed\.?\s?d|[ivx]{2,4})\.?|(?=(?:[^\p{Lu}]*\p{Lu}){2})[\p{L}.®™-]{2,9}|he\/him|she\/her|they\/them)$/iu;
/**
 * The name alone on a card's name line: "Jane Doe, PhD, CPA" and "Jane Doe (she/her)" are Jane Doe. A line whose tail is a
 * title ("Jane Doe, CEO") is left whole: it is a name and a title.
 */
export function bareName(raw: string): string {
  const s = String(raw ?? "").replace(/\s*[([][^)\]]{0,40}[)\]]\s*/g, " ").replace(/\s+/g, " ").trim();
  const [head, ...tail] = s.split(/\s*,\s*/);
  if (!tail.length) return s;
  return tail.every((x) => LETTERS_AFTER.test(x) && !classifyAll(x).length && !/^c[a-z]{1,3}o$/i.test(x)) ? head : s;
}
/** Last words that are surnames after a first name, and a job or a page's words after anything else ("Department Head", "Quick Read"). */
const SURNAME_TOO = /^(?:sales|read|head)$/i;
const NOT_FIRST = /^(?:department|practice|country|region|regional|area|district|design|studio|creative|category|brand|content|division|group|unit|section|must|quick|long|short|further|good|great|min|minute|weekly|daily|inside|field|enterprise|channel|direct|data|network|global)$/i;
/** The words of a name that NAME_STOP has something to say about: all of them, but for a surname that is also a word ("Ashley Read") and a first name neverAName knows ("Success Okafor"). */
const stopWords = (t: string): string => {
  const ws = t.split(" ");
  if (ws.length > 1 && SURNAME_TOO.test(ws[ws.length - 1]) && !ws.slice(0, -1).some((w) => NOT_FIRST.test(w))) ws.pop();
  if (/^(?:meet|success)$/i.test(ws[0])) ws.shift();
  return ws.join(" ");
};
/** A word that is only an initial ("J", "J."). */
const initialOnly = (w: string) => /^\p{L}\.?$/u.test(w);
/** A person's name: 2 to 4 words, each capitalised (or a particle), letters only, with a first and a last name of 2 letters or more (never a fragment). */
export function looksLikeName(s: string): boolean {
  if (s.length > 160) return false;
  const known = READ_NAMES.get(s);
  if (known !== undefined) return known;
  if (READ_NAMES.size >= 2_000) READ_NAMES.clear();
  const is = readsAsName(s);
  READ_NAMES.set(s, is);
  return is;
}
/** The last lines asked about: a page's cards ask the same one up to ten times. */
const READ_NAMES = new Map<string, boolean>();
function readsAsName(s: string): boolean {
  const t = tidyName(bareName(s));
  // A page's words (NAME_STOP), a greeting or a heading ("Welcome Read", lib/nameWords.ts; "Tool Catalog", real.ts) is no name.
  if (t.length < 4 || t.length > 40 || NAME_STOP.test(stopWords(t)) || neverAName(t) || pageHeading(t)) return false;
  const words = t.split(" ");
  if (words.length < 2 || words.length > (words.some((w) => PARTICLE.test(w) || /^(?:II|III|IV|Jr\.?|Sr\.?)$/.test(w)) ? 5 : 4)) return false;
  if (initialOnly(words[0]) || initialOnly(words[words.length - 1])) return false;
  return words.every((w) => PARTICLE.test(w) || /^\p{Lu}(?:[\p{L}'’.-]*[\p{L}.])?$/u.test(w)) && /^\p{Lu}/u.test(words[words.length - 1]);
}

/** A name as kept: as the page prints it, spaces tidied, when it reads as a person's first and last name. Else undefined. */
export function keptName(raw: string | undefined): string | undefined {
  const t = tidyName(bareName(cleanText(raw ?? "")));
  return t && looksLikeName(t) && PERSON_NAME_RE.test(t) ? t : undefined;
}
/** A title as kept: as the page prints it, without a date after it ("Chief Revenue Officer March 12, 2024"). */
function keptTitle(raw: string): string {
  const t = cleanText(raw).replace(/\s+/g, " ");
  const d = new RegExp(String.raw`\s*[,|·–—-]?\s*\b(?:${MONTH_RE}\s+\d{1,2}\b|\d{1,2}\s+${MONTH_RE}|(?:19|20)\d{2}-\d{2}).*$`, "i").exec(t);
  return tidyTitle(d ? t.slice(0, d.index) : t).slice(0, 90);
}
/** The person a press line names, from the words between the verb and the title: "Jane Doe", "veteran Jane Doe", "Jane Doe, a 20-year veteran,". */
function pressName(raw: string): string | undefined {
  const head = cleanText(raw ?? "").split(",")[0];
  const tail = /((?:\p{Lu}[\p{L}'’.-]*\s+){1,3}\p{Lu}[\p{L}'’.-]*)\s*$/u.exec(head)?.[1];
  return keptName(head) ?? keptName(tail);
}

const OPENS_WITH_JOB = /^(?:(?:co-?)?founder|chief|c[efomrti]o|president|(?:senior |executive )?vice president|head of|director of)\b/i;
/** The line may be one person's own title: short, no sentence, no list. */
function mayBeTitle(t: string): boolean {
  // A line that opens with a job may run longer ("Founder and Chief Executive Officer of Acme, and Chair of the Board").
  if (!t || t.length > 90 || t.split(/\s+/).length > (OPENS_WITH_JOB.test(t) ? 15 : 10)) return false;
  // Their own single job title: never a list of who something is for ("For: VP Strategy, Chief of Staff, COO").
  if (!oneTitle(t)) return false;
  if (/[.!?]\s*\S/.test(t) || /\b(?:is|was|has|have|leads|led|joined|joins|brings|oversees|serves|spent|worked|appoints?|appointed|names|named|promotes|promoted|hires|hired|welcomes|welcomed|announces)\b/i.test(t)) return false;
  return true;
}
/** A line that reads as a title: short, no sentence, and it classifies (a function's leader, or the top leader). */
function titleLine(s: string, firm = false): ReturnType<typeof classifyAll> {
  const t = s.trim();
  return mayBeTitle(t) ? classifyAll(t, firm) : [];
}
/** A line in which somebody says something is a sentence ("CFO of Norwood Dental, says the books close in a day"). */
const SPEAKS = /\b(?:says|said|explains|explained|tells|told|adds|added|recalls|shares|writes)\b/i;
/**
 * titleLine as the wider reading has it (lib/leaders/wide.ts): a second job at the parent leads no function here, "Creator
 * of Acme" made Acme, and a leader's title with no function of ours is still a leader's title.
 */
function wideLine(s: string, company: string | null | undefined, site: string | null, firm = false): ReturnType<typeof classifyAll> {
  const t = s.trim();
  if (!mayBeTitle(t) || SPEAKS.test(t) || companyFirst(t, company)) return [];
  const got = classifyAll(jobsHere(t, company), firm);
  if (got.length) return got;
  if (creatorHere(t, company, site)) return [{ fn: TOP_FN, level: "C-level", kind: "full-time", top: 2 }];
  if (NOT_NOW.test(t) || OUTSIDER.test(t) || BARE_RANK.test(t)) return [];
  const level = levelOf(seniorityOf(spellOut(t)));
  return level ? [{ fn: ALSO_FN, level, kind: kindOf(t) }] : [];
}

/* ---------- reading the HTML ---------- */

/** The page without the parts that hold no leaders: scripts, styles, forms, nav, header and footer. */
function bodyOf(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|iframe|object|select|textarea|nav|footer|head)\b[\s\S]*?<\/\1\s*>/gi, " ")
    // A card may be a button that opens its bio, and its name may sit in a header of its own: only a button or a header with
    // no card in it is the site's. A page some site builders wrap whole in one form is no form.
    .replace(/<(button|header)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, (_m, tag: string, inner: string) => (inner.length < 4000 && (tag.toLowerCase() === "button" ? /<(?:h[1-6]|p|div|img)\b/i : /<h[2-6]\b/i).test(inner) ? `<div>${inner}</div>` : " "))
    .replace(/<form\b[^>]*>([\s\S]*?)<\/form\s*>/gi, (_m, inner: string) => ((inner.match(/<h[1-6]\b/gi) ?? []).length >= 2 ? `<div>${inner}</div>` : " "));
}

const BLOCK = /<\/?(?:div|p|h[1-6]|li|ul|ol|section|article|figure|figcaption|td|th|tr|table|dt|dd|dl|br|hr|main|aside|blockquote|address|picture|img)\b[^>]*>/gi;
/** The lines of a page read for people and appointments: a real page has some two thousand, a list of tens of thousands only keeps the worker. */
const LINES_READ = 6_000;
/** The page as lines of text: one per block, and (for cards) inline tags split too. */
function linesOf(html: string, splitInline: boolean): string[] {
  let s = bodyOf(html).replace(BLOCK, "\n");
  if (splitInline) s = s.replace(/<\/?(?:span|a|strong|b|em|i|small|label)\b[^>]*>/gi, "\n");
  const out: string[] = [];
  for (const x of s.split(/\n+/)) {
    const t = cleanText(x.length > 50_000 ? x.slice(0, 50_000) : x);
    if (t && out.push(t) >= LINES_READ) break;
  }
  return out;
}

/** Words a card holds between a name and a title, or after them, that are neither. */
const CARD_NOISE = /^(?:linked\s?in|twitter|x|facebook|instagram|github|e-?mail(?: me)?|(?:view|read|see|open|full)?\s*(?:bio(?:graphy)?|profile)|read more|learn more|more|connect|follow|[+×•|·>→-]+)$/i;
/** A line cut in the middle of a title or a name by a line break ("CEO &" over "Founder", "Jane Doe," over "CEO"). */
const CUT = /(?:&|,|\/|\||[-–\u2014]|\b(?:and|of))$/i;
/** A mark a heading's line carries: only a heading opens a section (lib/leaders/outside.ts). */
const HEAD_MARK = "\ue000";
/**
 * The page's cards as lines (linesOf with inline tags split), as a person reads them: a heading's words on one line where they
 * are one name ("Jane<br>Doe"), a title cut by a line break whole again, and the links on a card left out.
 */
function cardLines(html: string): { text: string; heading: boolean }[] {
  const marked = bodyOf(html).replace(/<(h[1-6])\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi, (m, _t: string, _a: string, inner: string) => {
    const whole = cleanText(inner.replace(/<br\b[^>]*>/gi, " "));
    return looksLikeName(whole) || sectionOf(whole) ? `<p>${HEAD_MARK}${inner.replace(/<[^>]*>/g, " ")}</p>` : m;
  });
  const out: { text: string; heading: boolean }[] = [];
  for (const raw of linesOf(marked, true)) {
    const heading = raw.startsWith(HEAD_MARK);
    const text = raw.replaceAll(HEAD_MARK, "").trim();
    if (!text || CARD_NOISE.test(text)) continue;
    const last = out[out.length - 1];
    if (last && !heading && CUT.test(last.text) && last.text.length + text.length < 90 && (titleLine(text).length || anyTitle(text))) last.text = `${last.text} ${text}`;
    else out.push({ text, heading });
  }
  return out;
}

/** Photo cards' alt text that names a person and a title: "Jane Doe, Chief Revenue Officer at Acme", "Jane Doe | CRO". [name, title] pairs, never kept. */
function altCards(html: string, elsewhere?: (title: string) => boolean): [string, string][] {
  const out: [string, string][] = [];
  const re = /<img\b[^>]*?\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  const body = bodyOf(html);
  for (let m: RegExpExecArray | null; (m = re.exec(body)) && out.length < 200; ) {
    const alt = cleanText(m[1] ?? m[2] ?? "");
    const split = /^(.{4,40}?)\s*(?:,|\s[–—|·-]\s|:)\s*(.{2,90}?)(?:\s+(?:at|@)\s+[^,]{1,60})?$/.exec(alt);
    // "Jane Doe, VP Sales at Other Co" is a customer's photo.
    if (split && elsewhere && elsewhere(alt.slice(alt.indexOf(split[2])))) continue;
    if (split) out.push([split[1], split[2]]);
  }
  return out;
}

/** The object around a pair in a page's data also holds a quote or a company of its own: a customer's card. */
function saidInData(body: string, from: number, to: number): boolean {
  const open = Math.max(body.lastIndexOf("{", from), body.lastIndexOf("}", from), from - 1_500);
  const ends = ["{", "}"].map((c) => body.indexOf(c, to)).filter((k) => k >= 0);
  const around = body.slice(Math.max(0, open), Math.min(ends.length ? Math.min(...ends) : body.length, to + 1_500));
  return /"(?:quote|quotes|testimonial|review|rating|stars|company|companyName|company_name|organi[sz]ation|customer|client)"\s*:/i.test(around);
}
/**
 * A page drawn by script keeps its team in the data it renders from: {"name":"Jane Doe","title":
 * "Chief Revenue Officer"} (or jobTitle, position, role, designation), in either order, in one
 * object. [name, title] pairs, never kept. JSON-LD is read on its own (jsonLd).
 */
function scriptCards(html: string, wide = false): [string, string][] {
  const out: [string, string][] = [];
  const re = /<script\b(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script\s*>/gi;
  let budget = 600_000;
  const KEY = String.raw`"(?:jobTitle|job_title|title|position|role|designation)"\s*:\s*"([^"\\]{2,90})"`;
  const NAME = String.raw`"(?:name|fullName|full_name)"\s*:\s*"([^"\\]{4,40})"`;
  const pairs = [new RegExp(`${NAME}[^{}]{0,300}?${KEY}`, "g"), new RegExp(`${KEY}[^{}]{0,300}?${NAME}`, "g")];
  for (let m: RegExpExecArray | null; (m = re.exec(html)) && budget > 0 && out.length < 200; ) {
    // A Next.js page escapes its data inside a string: read it unescaped.
    const body = m[1].slice(0, budget).replace(/\\"/g, '"');
    budget -= m[1].length;
    if (!/"(?:jobTitle|job_title|title|position|role|designation)"/.test(body)) continue;
    pairs.forEach((p, n) => {
      p.lastIndex = 0;
      for (let x: RegExpExecArray | null; (x = p.exec(body)) && out.length < 200; ) if (!wide || !saidInData(body, x.index, x.index + x[0].length)) out.push(n === 0 ? [x[1], x[2]] : [x[2], x[1]]);
    });
  }
  return out;
}

/** JSON-LD blocks, parsed. */
function jsonLd(html: string): unknown[] {
  const out: unknown[] = [];
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  // A page has a handful of these blocks; five hundred is no page.
  for (let m: RegExpExecArray | null; out.length < 500 && (m = re.exec(html)); ) {
    try {
      out.push(parseOwn(m[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, "")));
    } catch {
      /* not JSON */
    }
  }
  return out;
}
function walk(x: unknown, visit: (o: Record<string, unknown>) => void, depth = 0) {
  if (!x || typeof x !== "object" || depth > 8) return;
  if (Array.isArray(x)) {
    for (const y of x.slice(0, 200)) walk(y, visit, depth + 1);
    return;
  }
  const o = x as Record<string, unknown>;
  visit(o);
  for (const v of Object.values(o)) if (v && typeof v === "object") walk(v, visit, depth + 1);
}
const types = (o: Record<string, unknown>) => ([] as unknown[]).concat(o["@type"] ?? []).map(String);

/* ---------- dates ---------- */

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const pad = (n: number) => String(n).padStart(2, "0");
/** A day ("2024-11-05") or a month ("2024-11") from the start of `s`, if it holds a date. Years outside 1990 to next year are not dates. */
const DATE_FORMS = [
  new RegExp(String.raw`\b${MONTH_RE}\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+((?:19|20)\d{2})\b`, "i"),
  new RegExp(String.raw`\b(\d{1,2})\s+${MONTH_RE},?\s+((?:19|20)\d{2})\b`, "i"),
  new RegExp(String.raw`\b${MONTH_RE},?\s+((?:19|20)\d{2})\b`, "i"),
];
export function dateIn(s: string, nowYear = new Date().getUTCFullYear()): string | null {
  const ok = (y: number) => y >= 1990 && y <= nowYear + 1;
  let m = /\b((?:19|20)\d{2})-(\d{2})(?:-(\d{2}))?(?:[T\s]|\b)/.exec(s);
  if (m && ok(Number(m[1])) && Number(m[2]) >= 1 && Number(m[2]) <= 12) return m[3] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`;
  m = DATE_FORMS[0].exec(s);
  if (m && ok(Number(m[3]))) return `${m[3]}-${pad(MONTH_NAMES.indexOf(m[1].slice(0, 3).toLowerCase()) + 1)}-${pad(Number(m[2]))}`;
  m = DATE_FORMS[1].exec(s);
  if (m && ok(Number(m[3]))) return `${m[3]}-${pad(MONTH_NAMES.indexOf(m[2].slice(0, 3).toLowerCase()) + 1)}-${pad(Number(m[1]))}`;
  m = DATE_FORMS[2].exec(s);
  if (m && ok(Number(m[2]))) return `${m[2]}-${pad(MONTH_NAMES.indexOf(m[1].slice(0, 3).toLowerCase()) + 1)}`;
  return null;
}

/** When a press release was published: its JSON-LD, its meta tags, its first <time>, a date in its text near the top, or its address. */
export function pageDate(html: string, url: string): string | null {
  for (const d of jsonLd(html)) {
    let got: string | null = null;
    walk(d, (o) => {
      if (got) return;
      const v = o.datePublished ?? o.dateCreated;
      if (typeof v === "string") got = dateIn(v);
    });
    if (got) return got;
  }
  const meta = /<meta\b[^>]*(?:property|name|itemprop)\s*=\s*["'](?:article:published_time|og:published_time|datePublished|date|pubdate|publish[-_]?date|dc\.date(?:\.issued)?)["'][^>]*>/gi;
  for (let m: RegExpExecArray | null; (m = meta.exec(html)); ) {
    const c = /content\s*=\s*["']([^"']+)["']/i.exec(m[0])?.[1];
    const d = c ? dateIn(c) : null;
    if (d) return d;
  }
  const time = /<time\b[^>]*datetime\s*=\s*["']([^"']+)["']/i.exec(bodyOf(html))?.[1];
  if (time && dateIn(time)) return dateIn(time);
  for (const line of linesOf(html, false).slice(0, 40)) {
    const d = dateIn(line);
    if (d) return d;
  }
  const u = /\/((?:19|20)\d{2})\/(\d{1,2})\//.exec(url);
  if (u && Number(u[2]) >= 1 && Number(u[2]) <= 12) return `${u[1]}-${pad(Number(u[2]))}`;
  return null;
}

/** "joined in 2024", "joined the company in March 2023", "since 2022": the year (and month) someone started. */
function joinedIn(s: string): string | null {
  const m = new RegExp(String.raw`\b(?:joined|joining|has been with|with (?:us|the company|the team) since|since)\b[^.;]{0,40}?\b(?:${MONTH_RE}\s+)?((?:19|20)\d{2})\b`, "i").exec(s);
  if (!m) return null;
  const y = Number(m[2]);
  if (y < 1990 || y > new Date().getUTCFullYear() + 1) return null;
  return m[1] ? `${m[2]}-${pad(MONTH_NAMES.indexOf(m[1].slice(0, 3).toLowerCase()) + 1)}` : m[2];
}
/** A day as the month it is in ("2024-11-05" is "2024-11"). */
const monthOf = (d: string) => d.slice(0, 7);

/* ---------- press lines ---------- */

const VERB = String.raw`(?:appoints|appointed|has appointed|names|named|has named|promotes|promoted|has promoted|hires|hired|has hired|welcomes|welcomed|adds|added|taps|tapped|elevates|elevated|announce[sd]?\s+the\s+(?:appointment|promotion|hiring|addition)\s+of)`;
/** What follows "as" or "to": the title, up to a stop. */
const TITLE_TAIL = String.raw`(?:its |our |the |a |an |new |company'?s |\w+'s )*([^.,;:()\n"“”]{2,90}?)(?=[.,;:()\n"“”]|\s+(?:effective|where|who|which|to (?:lead|head|oversee|drive|run|help|build|scale|grow|accelerate)|reporting|with|after|from|in|at|for|on|today|this|starting|following)\b|$)`;
const PRESS = [
  // "Acme appoints Jane Doe as Chief Revenue Officer", "promotes Jane Doe to Chief Marketing and Revenue Officer"
  new RegExp(String.raw`\b${VERB}\s+(.{2,80}?)\s+(?:as|to(?: the (?:role|position|post) of)?)\s+${TITLE_TAIL}`, "gi"),
  // "Jane Doe joins Acme as VP Sales"
  new RegExp(String.raw`\b(?:joins|joined|has joined|rejoins)\s+(.{2,60}?)\s+as\s+${TITLE_TAIL}`, "gi"),
  // "Acme names Jane Doe Chief Revenue Officer"
  new RegExp(
    String.raw`\b(?:names|named|appoints|appointed)\s+((?:\p{Lu}[\p{L}'’.-]*\s+){1,4}?)((?:fractional |interim |acting |part-time )?(?:chief|vp|vice president|svp|evp|head of|director|senior vice president|global head|c[rmgf]o)\b[^.,;:()\n]{0,60}?)(?=[.,;:()\n]|\s+(?:effective|where|who|to lead|reporting|with|after|from|in|at|for|on)\b|$)`,
    "giu",
  ),
];

/**
 * The words of a name, lowercased, to keep them out of anything stored: a page's address can
 * carry a name ("/news/acme-appoints-jane-doe-as-cro", "/team/jane-doe"), and such an address is
 * never kept (lib/leaders/run.ts keeps the page that linked to it instead).
 */
export function nameTokens(s: string): string[] {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^\p{L}'’-]+/u)
    .map((w) => w.replace(/['’-]+/g, "").toLowerCase())
    .filter((w) => w.length >= 3);
}
const addNames = (names: Set<string> | undefined, s: string) => {
  if (names) for (const w of nameTokens(s)) names.add(w);
};

/** Appointments in one stretch of text, with a date to read them at (the press release's, else one near the line). */
function pressIn(text: string, url: string, date: string | null, names?: Set<string>, firm = false): Candidate[] {
  const out: Candidate[] = [];
  for (const [n, re] of PRESS.entries()) {
    re.lastIndex = 0;
    for (let m: RegExpExecArray | null; (m = re.exec(text)); ) {
      const title = m[m.length - 1];
      // The words between the verb and "as" are who it is: a person, not a board or a committee.
      if (/\b(?:board|committee|council|partner(?:ship)?s? with|agency|firm)\b/i.test(m[1] ?? "")) continue;
      // Who it is: the words before "joins", else between the verb and the title. Their words also keep a name out of the addresses stored.
      const who = n === 1 ? (/((?:\p{Lu}[\p{L}'’.-]*\s+){1,4})$/u.exec(text.slice(Math.max(0, m.index - 60), m.index))?.[1] ?? "") : (m[1] ?? "");
      addNames(names, who);
      const name = pressName(who);
      const near = text.slice(m.index, m.index + m[0].length + 160);
      // "Pat joined Acme in 2022 as VP Marketing" says when itself; an appointment takes the release's date, else a "joined in" near it.
      const own = joinedIn(m[0]);
      const since = own ?? (date ? monthOf(date) : joinedIn(near) ?? undefined);
      const at = own ?? date ?? undefined;
      const printed = keptTitle(title);
      for (const c of classifyAll(title, firm))
        out.push({ ...c, ...(since ? { since } : {}), how: "press release", url, ...(at ? { date: at } : {}), ...(name && printed ? { name, title: printed } : {}) });
    }
  }
  return out;
}

/* ---------- a page ---------- */

/** Two functions and no rank ("Sales and Marketing", "Sales & Operations") under a name: how a small company prints who runs both. */
const BOTH = /^(?:head of )?(sales|marketing|operations|finance|partnerships|growth|revenue|product|people|hr)\s*(?:&|and|\+|\/)\s*(sales|marketing|operations|finance|partnerships|growth|revenue|product|people|hr)$/i;
const runsBoth = (line: string): ReturnType<typeof classifyAll> => {
  const m = BOTH.exec(line.trim());
  return m ? classifyAll(`Head of ${m[1]} & ${m[2]}`) : [];
};

/** A line that reads as anyone's title on a team card, a CEO's or a founder's too (they lead no function here). */
const ANY_TITLE = /\b(?:chief|officer|c[a-z]{1,3}o|president|chair(?:man|woman|person)?|founder|co-founder|partner|vp|vice president|svp|evp|head|director|lead|manager|general counsel|principal)\b/i;
const anyTitle = (s: string) => s.length <= 90 && s.split(/\s+/).length <= 10 && !/[.!?]\s*\S/.test(s) && ANY_TITLE.test(s) && oneTitle(s);

/** Name-and-title cards on a page (a name line beside a title line, or "Jane Doe, CEO"), counted only. */
export function personCards(html: string, cards = cardLines(html)): number {
  const lines = cards.map((x) => x.text);
  let n = 0;
  for (let k = 0; k < lines.length; k++) {
    const l = lines[k];
    if (anyTitle(l) && !looksLikeName(l) && ((k > 0 && looksLikeName(lines[k - 1])) || (k + 1 < lines.length && looksLikeName(lines[k + 1])))) n++;
    else {
      const split = /^(.{4,40}?)\s*(?:,|\s[–—|·-]\s|:)\s*(.{2,90})$/.exec(l);
      if (split && looksLikeName(split[1]) && anyTitle(split[2])) n++;
    }
  }
  // A photo grid whose text is drawn by script still has its alt text: the larger count stands (the same card is never two).
  const alts = altCards(html).filter(([name, title]) => looksLikeName(name) && anyTitle(title)).length;
  return Math.max(n, alts);
}

/**
 * Every leader on a page. `release`: the page is one press release, so its own date dates every
 * appointment on it; on any other page (a press index, a team page) a line's date is the one
 * nearest it. Team cards and JSON-LD give "team page"; appointment lines give "press release".
 *
 * Only what lib/leaders/real.ts lets be a person: cards and JSON-LD on a page of the company's people (a team, leadership
 * or about page, never a homepage or a product page), appointment lines anywhere but those two, a real name with one
 * person's own title, and never a title at another company (`company` is whose site this is).
 */
/** The lines of a page still read for people by the wider reading: a real one has some two thousand at most, one of tens of thousands of cards only keeps the worker. */
const CARD_LINES_MAX = 6_000;
export function extractLeaders(html: string, url: string, release = false, names?: Set<string>, stats?: CardStats, company?: string | null, wide = false, firm = false): Candidate[] {
  const page = wide ? readPage(html) : null;
  if (page && (page.lines.length > CARD_LINES_MAX || madeUpPeople(html))) return [];
  const people = peoplePage(url, html);
  const got = [
    ...(people ? cardLeaders(html, url, names, stats, company, page, firm) : page ? partLeaders(page, url, names, company, firm) : []),
    ...(pressPage(url, release) ? pressLeaders(html, url, release, names, firm) : []),
  ];
  const elsewhere = (title: string) => (wide ? heldElsewhere(title, company, siteOf(url)) : namesOtherCompany(title, company));
  // A name stays as the page prints it, its degree too: what someone asked to have taken off is found by it.
  return got.filter((c) => !c.title || (oneTitle(c.title) && !elsewhere(c.title)));
}

/**
 * The people in one part of a page that is not a page of people (lib/leaders/wide.ts partCards), and whoever a card on it
 * names as this very company's founder or CEO ("Vera Tran, creator of Acme" on Acme's home page). Never a customer's title.
 */
function partLeaders(whole: ReadPage, url: string, names: Set<string> | undefined, company: string | null | undefined, firm: boolean): Candidate[] {
  const sort = pageSort(url);
  if (sort === "sells" || sort === "reads") return [];
  const page = ownWords(whole);
  const site = siteOf(url);
  const cards = partCards(page, { name: looksLikeName, title: anyTitle, noise: (t) => CARD_NOISE.test(t) });
  const lines = page.lines.filter((l) => l.zone === "main" && !CARD_NOISE.test(l.text));
  for (let k = 0; k + 1 < lines.length; k++) {
    const [name, title] = [lines[k].text, lines[k + 1].text];
    if (looksLikeName(name) && !cards.some((c) => c.name === name) && (creatorHere(title, company, site) || titleNamesUs(title, company))) cards.push({ name, title, text: [] });
  }
  const out: Candidate[] = [];
  for (const { name, title, text } of cards) {
    if (companysOwnName(name, company, title, site) || namedInTitle(name, title)) continue;
    const found = wideLine(title, company, site, firm);
    if (!found.length) continue;
    addNames(names, name);
    const who = keptName(name);
    const printed = keptTitle(title);
    if (!who || !printed) continue;
    const said = text.some(movedUp) ? undefined : text.map((t) => startHere(t, joinedIn(t), sameJobAs(found))).find((x) => !!x);
    const came = said ? undefined : text.map(joinedIn).find((x) => !!x);
    for (const c of found) out.push({ ...c, ...(said ? { since: said } : came ? { joined: came } : {}), how: "team page", url, name: who, title: printed });
  }
  return out;
}
/** Whether a job named in a text is the one on the card. */
const sameJobAs = (found: ReturnType<typeof classifyAll>) => (role: string) => {
  const r = classifyAll(role);
  return !r.length || r.some((x) => found.some((f) => f.fn === x.fn));
};
/** A first name with initials after it ("Marcus B T"), and the whole name as the text right under it opens ("Marcus Bell has ..."): the page's own words, never a guess. */
function nameByInitials(short: string, under: (string | undefined)[]): string | null | undefined {
  const m = /^(\p{Lu}[\p{L}'’-]{2,})((?:\s+\p{Lu}\.?){1,3})$/u.exec(short.trim());
  if (!m) return undefined;
  const letters = m[2].replace(/[^\p{Lu}]/gu, "");
  for (const t of under) {
    const w = new RegExp(String.raw`^(?:(?:mr|ms|mrs|dr)\.?\s+)?${m[1]}\s+(\p{Lu}[\p{L}'’-]+)\b`, "u").exec(t ?? "");
    if (w && letters.includes(w[1][0])) return `${m[1]} ${w[1]}`;
  }
  return null;
}

/** A first name alone, or with one initial ("Arlo", "Arlo K."). */
const FIRST_ONLY = /^\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}\.?)?$/u;
/**
 * The title at `n` opens a run of cards that print the job over the name (CEO / Renee / VP of Sales / Marcus): the names
 * go on below in the same order, and the last line of the run is a name. Where it ends with a job, the names come first
 * and the title at `n` is no part of it. A card's text may stand between two of them; a heading ends the run.
 */
function jobsOverNames(cards: readonly { text: string; heading: boolean }[], n: number): boolean {
  const name = (k: number) => k < cards.length && looksLikeName(cards[k].text);
  const job = (k: number) => k < cards.length && !name(k) && anyTitle(cards[k].text);
  if (!name(n + 1)) return false;
  // Job, name, job, name with nothing between.
  let k = n + 2;
  if (job(k)) {
    while (k < cards.length && (k - n) % 2 ? name(k) : job(k)) k++;
    return (k - 1 - n) % 2 === 1;
  }
  // A text under each name: the next job after it has a name under it and nobody's signature over it.
  const until = Math.min(cards.length, n + 6);
  while (k < until && !job(k) && !name(k) && !cards[k].heading) k++;
  return k > n + 2 && job(k) && name(k + 1) && !(FIRST_ONLY.test(cards[k - 1].text) && k > n + 3);
}
/** The title at `n` stands under a first name that signs a quotation, or (the wider reading) a whole sentence: what a customer says. */
function signedShort(cards: readonly { text: string; heading: boolean }[], n: number, wide: boolean): "quoted" | "said" | null {
  const [said, by] = [cards[n - 2], cards[n - 1]];
  if (!said || !by || by.heading || !FIRST_ONLY.test(by.text) || NAME_STOP.test(by.text) || sectionOf(by.text, true) || anyTitle(by.text)) return null;
  // One word over a job is a signature only where the next card opens with its heading, or its name has a job of its own under it,
  // and the page does not print jobs over names ("Denver", "Welcome").
  const next = cards[n + 1];
  if (next && looksLikeName(next.text) && ((!next.heading && !anyTitle(cards[n + 2]?.text ?? "")) || jobsOverNames(cards, n))) return null;
  if (longQuote(said.text)) return "quoted";
  return wide && !said.heading && said.text.length >= 40 && /[.!?]$/.test(said.text) ? "said" : null;
}
/** The line at `n` signs the words right over it with a first name and a job ("Arlo, VP of Sales" under a quotation): a customer's job, and no card of the page's own. */
function signedLine(cards: readonly { text: string; heading: boolean }[], n: number, wide: boolean): boolean {
  const [said, by] = [cards[n - 1], cards[n]];
  const m = /^[\s\u2013\u2014~-]*(.{2,40}?)\s*(?:,|\s[\u2013\u2014|·-]\s|:)\s*(.{2,90})$/.exec(by.text);
  if (!said || by.heading || !m || !FIRST_ONLY.test(m[1]) || NAME_STOP.test(m[1]) || anyTitle(m[1]) || !anyTitle(m[2])) return false;
  return longQuote(said.text) || (wide && !said.heading && said.text.length >= 40 && /[.!?]$/.test(said.text));
}
/** "President" and nothing else, as a card prints it over the part of the company it is of. */
const BARE_PRESIDENT = /^(?:(?:group|division(?:al)?|co-?)\s*)?president$/i;
/** A line of a few words that is no sentence, no date and no place's address: what a card may print under a title. */
const PART_LABEL = (s: string): boolean => s.length <= 50 && s.split(/\s+/).length <= 6 && !/[.!?:]$|\d|@/.test(s) && /^\p{Lu}/u.test(s);
/**
 * The titles of presidents of a part of the company: a card says "President" and its next line says of what ("Alder Outdoor").
 * Never the company's top leader. Where most cards have such a line under their title it is a place or a department, and
 * only two presidents on one page tell that each has a part.
 */
function partPresidents(cards: readonly { text: string; heading: boolean }[], nameAt: (k: number) => boolean, nameFirst: boolean): Set<number> {
  const out = new Set<number>();
  if (!nameFirst) return out;
  const under = (n: number) => {
    const next = cards[n + 1];
    if (!next || next.heading || !PART_LABEL(next.text) || anyTitle(next.text)) return false;
    // Three words in capitals may read like a name: a name with another name right under it has no title, and is none here.
    return !nameAt(n + 1) || nameAt(n + 2);
  };
  let titles = 0;
  let labels = 0;
  const found: number[] = [];
  for (let n = 1; n < cards.length; n++) {
    if (!nameAt(n - 1) || !anyTitle(cards[n].text) || nameAt(n)) continue;
    const has = under(n);
    if (BARE_PRESIDENT.test(cards[n].text.trim())) {
      if (has) found.push(n);
      continue;
    }
    titles++;
    if (has) labels++;
  }
  if (found.length > 1 || labels * 2 < titles) for (const n of found) out.add(n);
  return out;
}
/** A name and a job an earlier reader put together and this one does not: the job was signed by somebody else, or (`part`) it is president of one part of the company and the reader took it for the whole. */
export interface Refused {
  name: string;
  title: string;
  url: string;
  part?: true;
}
/** What a page's cards came to, beside its people. */
export interface CardStats {
  cards: number;
  refused?: Refused[];
}

const siteOf = (url: string): string | null => {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
};
/** The leaders on a page's name-and-title cards and in its JSON-LD. */
function cardLeaders(html: string, url: string, names?: Set<string>, stats?: CardStats, company?: string | null, page: ReadPage | null = null, firm = false): Candidate[] {
  const out: Candidate[] = [];
  const wide = page !== null;
  const site = siteOf(url);
  // The wider reading (lib/leaders/wide.ts) takes bylines and initials out of the cards first, and knows more titles.
  const titled = wide ? (s: string) => wideLine(s, company, site, firm) : (s: string) => titleLine(s, firm);
  const cards = wide ? plainCards(cardLines(html), company, site) : cardLines(html);
  const count = personCards(html, cards);
  // Person cards of any title (a CEO and a founder too): two or more make an about page a team page.
  if (stats) stats.cards += count;
  // Who a page's own data has as the writer of a review is a customer.
  const critics = new Set<string>();
  const keyOf = (name: string) => nameTokens(bareName(name)).join(" ");
  if (wide)
    for (const d of jsonLd(html))
      walk(d, (o) => {
        if (!types(o).some((t) => /(?:Review|Quotation|Testimonial)$/i.test(t))) return;
        for (const a of [o.author, o.creator, o.spokenByCharacter].flat()) {
          const n = typeof a === "string" ? a : (a as { name?: unknown } | undefined)?.name;
          if (typeof n === "string") critics.add(keyOf(n));
        }
      });
  // JSON-LD Person: a name and a jobTitle.
  for (const d of jsonLd(html)) {
    walk(d, (o) => {
      if (!types(o).some((t) => /^Person$/i.test(t))) return;
      const name = typeof o.name === "string" ? o.name : [o.givenName, o.familyName].filter((x) => typeof x === "string").join(" ");
      const job = typeof o.jobTitle === "string" ? o.jobTitle : Array.isArray(o.jobTitle) && typeof o.jobTitle[0] === "string" ? o.jobTitle[0] : "";
      if (!name.trim() || !job || critics.has(keyOf(name))) return;
      addNames(names, name);
      // A heading's words or a list of titles is no person, and one who works for another organization is not theirs.
      const org = (Array.isArray(o.worksFor) ? o.worksFor[0] : o.worksFor) as { name?: unknown } | string | undefined;
      const works = typeof org === "string" ? (/^https?:/i.test(org) ? "" : org) : typeof org?.name === "string" ? org.name : "";
      if (pageHeading(name) || namedInTitle(name, job) || companysOwnName(name, company, job, siteOf(url)) || !oneTitle(job) || (works && namesOtherCompany(`CEO at ${works}`, company))) return;
      const since = typeof o.startDate === "string" ? dateIn(o.startDate) : null;
      const who = keptName(name);
      for (const c of ((all) => (all.length || !wide ? all : titled(job)))(classifyAll(wide ? jobsHere(job, company) : job, firm))) out.push({ ...c, ...(since ? { since: monthOf(since) } : {}), how: "team page", url, ...(who ? { name: who, title: keptTitle(job) } : {}) });
    });
  }
  const ldCount = out.length;
  // Team cards: a title next to a name (the line before or after), or "Jane Doe, Chief Revenue Officer" on one line.
  const lines = cards.map((x) => x.text);
  const nameAt = (k: number) => k >= 0 && k < lines.length && looksLikeName(lines[k]);
  // Whose section each line is in: an adviser, a speaker or a customer is not staff, whatever their title (lib/leaders/outside.ts).
  // Headings one after another with nobody between them are a menu of tabs, unless the page wrote them as headings.
  const at: (Section | null)[] = [];
  const amongPartners: boolean[] = [];
  let section: Section | null = /(?:^|\/)(?:board|board-of-directors|directors)\/?(?:$|[?#])/i.test(url) ? "board" : null;
  for (let n = 0; n < lines.length; n++) {
    const s = sectionOf(lines[n], wide);
    if (s && (cards[n].heading || !((n > 0 && sectionOf(lines[n - 1], wide)) || (n + 1 < lines.length && sectionOf(lines[n + 1], wide))))) section = s;
    at.push(section);
    amongPartners.push(wide && (s ? partnersPart(lines[n]) : (amongPartners[n - 1] ?? false)));
  }
  // Who is named only among what customers say, by the names of the page's own parts and its headings.
  const spoken = page ? spokenFor(page, (l) => ((who) => (who && looksLikeName(who) ? keyOf(who) : null))(looksLikeName(l) ? l : /^(.{4,40}?)\s*(?:,|\s[–\u2014|·-]\s|:)\s*.{2,90}$/.exec(l)?.[1]), anyTitle) : null;
  const outside = new Set<string>();
  const staff = new Set<string>();
  for (let n = 0; n < lines.length; n++) {
    const who = nameAt(n) ? lines[n] : /^(.{4,40}?)\s*(?:,|\s[–\u2014|·-]\s|:)\s*.{2,90}$/.exec(lines[n])?.[1];
    if (who && looksLikeName(who)) (at[n] === "outside" ? outside : staff).add(nameTokens(bareName(who)).join(" "));
  }
  const isOutside = (name: string) => {
    const k = nameTokens(bareName(name)).join(" ");
    return (outside.has(k) && !staff.has(k)) || critics.has(k) || (!!spoken && !spoken.built && spoken.only(k));
  };
  // Which side of its title a card's name is on, read from the cards with a name on one side only: a
  // grid of "Name, Title, Name, Title" has a name on both sides of most titles, and the page decides.
  let before = 0;
  let after = 0;
  for (let n = 0; n < lines.length; n++) {
    // A customer's job, with the next card's name under it, says nothing of the page's own cards.
    if (!titled(lines[n]).length || signedShort(cards, n, wide) || signedLine(cards, n, wide)) continue;
    if (nameAt(n - 1) && !nameAt(n + 1)) before++;
    else if (nameAt(n + 1) && !nameAt(n - 1)) after++;
  }
  const nameFirst = before >= after;
  /** The name beside a title belongs to another card: the page puts names first and this one has a title of its own under it (or the other way around). */
  const taken = (k: number, n: number) => (k > n ? nameFirst && k + 1 < lines.length && anyTitle(lines[k + 1]) : !nameFirst && k > 0 && anyTitle(lines[k - 1]));
  const ofPart = partPresidents(cards, nameAt, nameFirst);
  const partOnly = new Set<string>();
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n];
    if (at[n] === "outside" || signedLine(cards, n, wide)) continue;
    if (ofPart.has(n)) {
      const [whose, printed] = [nameAt(n - 1) ? keptName(lines[n - 1]) : undefined, keptTitle(line)];
      if (nameAt(n - 1)) partOnly.add(keyOf(lines[n - 1]));
      if (whose && printed) stats?.refused?.push({ name: whose, title: printed, url, part: true });
      continue;
    }
    let found: ReturnType<typeof classifyAll> = [];
    let named = false;
    let who: string | undefined;
    let printed = line;
    // "Jane Doe, CEO" first: the name on the line is whose title it is, whoever comes next.
    const split = /^(.{4,40}?)\s*(?:,|\s[–\u2014|·-]\s|:)\s*(.{2,90})$/.exec(line);
    // "Marcus B T, VP Sales": the text under it may give the whole name, else the seat has nobody named.
    const short = wide && split && !looksLikeName(split[1]) ? nameByInitials(split[1], [lines[n + 1], lines[n + 2]]) : undefined;
    if (split && (looksLikeName(split[1]) || short !== undefined) && (titled(split[2]).length || runsBoth(split[2]).length)) {
      found = titled(split[2]);
      if (!found.length || found.every((c) => c.fn === ALSO_FN)) found = runsBoth(split[2]).length ? runsBoth(split[2]) : found;
      named = true;
      addNames(names, short ?? split[1]);
      who = keptName(short === undefined ? split[1] : (short ?? undefined));
      printed = split[2];
    } else {
      found = titled(line);
      // Only right under a name, and never a heading: between two cards those words name a department.
      if (!found.length && nameAt(n - 1) && nameFirst && !cards[n].heading) found = runsBoth(line);
      named = found.length > 0 && (nameAt(n - 1) || nameAt(n + 1));
      if (named) {
        const k = nameAt(n - 1) && nameAt(n + 1) ? (nameFirst ? n - 1 : n + 1) : nameAt(n - 1) ? n - 1 : n + 1;
        // Someone holds the title and their name did not read: the title stays with nobody named, never with the next person.
        if (!taken(k, n)) who = keptName(lines[k]);
      }
    }
    if (!named) continue;
    // "Great service." / Arlo / Owner / the next card: the title is the job of whoever signs the words over it, by a first
    // name alone, and never of the name that opens the next card.
    const signed = split ? null : signedShort(cards, n, wide);
    if (signed) {
      // Whoever an earlier read took for the holder is told apart, so that the record lets them go (lib/table.ts saveLeaders).
      const printed = keptTitle(line);
      if (signed === "quoted" && who && printed) stats?.refused?.push({ name: who, title: printed, url });
      continue;
    }
    if (who && (companysOwnName(who, company, printed, site) || namedInTitle(who, printed))) continue;
    if (amongPartners[n] && !partnersTitle(printed)) continue;
    if (spoken && who && (critics.has(keyOf(who)) || (spoken.only(keyOf(who)) && !(spoken.built && at[n] === "staff")))) continue;
    for (const k of [n - 1, n + 1]) if (nameAt(k)) addNames(names, lines[k]);
    // A quotation right over the card: it may be a customer's, unless the page says it is the staff's part.
    const loose = wide && at[n] !== "staff" && (longQuote(lines[n - 1]) || (nameAt(n - 1) && longQuote(lines[n - 2])));
    // "Joined in 2024" in the card's next few lines, before the next card starts.
    let since: string | null = null;
    let came: string | null = null;
    for (let k = n + 1; k < Math.min(lines.length, n + 5); k++) {
      if (titled(lines[k]).length || (looksLikeName(lines[k]) && k > n + 1)) break;
      came ??= joinedIn(lines[k]);
      since = wide ? startHere(lines[k], joinedIn(lines[k]), sameJobAs(found)) : joinedIn(lines[k]);
      if (since) break;
    }
    // Other jobs there before this one, told anywhere on the card: the day they joined is not the day this job began.
    if (since)
      for (let k = n + 1; k < Math.min(lines.length, n + 13); k++) {
        if (titled(lines[k]).length || (looksLikeName(lines[k]) && k > n + 1)) break;
        if (movedUp(lines[k])) {
          since = null;
          break;
        }
      }
    const title = keptTitle(printed);
    // A director of the board may run another company's sales: only a CEO, a president or a founder is read from that section.
    const theirs = at[n] === "board" ? found.filter((c) => c.top !== undefined) : found;
    for (const c of theirs) out.push({ ...c, ...(since ? { since } : came ? { joined: came } : {}), how: "team page", url, ...(who && title ? { name: who, title } : {}), ...(loose ? { loose: true as const } : {}) });
  }
  // The page's data may hold people the page itself no longer shows (an older staff list): where it shows its people, only they count,
  // and a seat its data gives nobody's name for is not taken at all.
  const shown = count >= 2 ? new Set(nameTokens(lines.join(" "))) : null;
  const onPage = (name: string) => !shown || nameTokens(bareName(name)).every((w) => shown.has(w));
  const fromData = out.splice(0, ldCount).filter((c) => (c.name ? onPage(c.name) && !isOutside(c.name) : !shown));
  out.unshift(...fromData);
  // A photo grid's alt text: "Jane Doe, Chief Revenue Officer at Acme", "Jane Doe - CRO" (it often says it where the text is drawn by script).
  // And a JS-light page's data: {"name": "Jane Doe", "title": "Chief Revenue Officer"} in a script the page renders from.
  // Each counts only where the cards' text gave nothing for that function, so one leader is never read twice.
  const fromText = new Set(out.map((c) => c.fn));
  const extra = (title: string, name: string) => {
    if (!looksLikeName(name) || isOutside(name) || partOnly.has(keyOf(name)) || companysOwnName(name, company, title, site) || namedInTitle(name, title)) return;
    const found = titled(title).filter((c) => c.fn !== ALSO_FN);
    if (!found.length) return;
    addNames(names, name);
    const who = keptName(name);
    const printed = keptTitle(title);
    for (const c of found)
      if (!fromText.has(c.fn) && !out.some((x) => x.fn === c.fn && x.how === "team page" && x.level === c.level)) out.push({ ...c, how: "team page", url, ...(who && printed ? { name: who, title: printed } : {}) });
  };
  for (const [name, title] of altCards(html, wide ? (t) => heldElsewhere(t, company, site) : undefined)) extra(title, name);
  for (const [name, title] of scriptCards(html, wide)) if (onPage(name)) extra(title, name);
  return out;
}

/** The leaders a page's appointment lines name ("Acme appoints Jane Doe as Chief Revenue Officer"). */
function pressLeaders(html: string, url: string, release: boolean, names?: Set<string>, firm = false): Candidate[] {
  const out: Candidate[] = [];
  // Press lines, in running text (inline tags joined back).
  const text = linesOf(html, false);
  if (release) {
    const date = pageDate(html, url);
    out.push(...pressIn(text.join("\n"), url, date, names, firm));
  } else {
    text.forEach((line, n) => {
      // A headline's date on an index: on its own line, else a date alone on the line after it, else
      // one on the line before it that no other headline is nearer to.
      const dateOnly = (k: number) => (k >= 0 && k < text.length && text[k].length <= 40 ? dateIn(text[k]) : null);
      const headline = (k: number) => k >= 0 && k < text.length && PRESS.some((re) => (re.lastIndex = 0, re.test(text[k])));
      const date = dateIn(line) ?? dateOnly(n + 1) ?? (headline(n - 2) ? null : dateOnly(n - 1));
      out.push(...pressIn(line, url, date, names, firm));
    });
  }
  return out;
}

/* ---------- links ---------- */

export type LinkKind = "team" | "about" | "press" | "release";
export interface PageLink<K extends string = LinkKind> {
  url: string;
  text: string;
  kind: K;
}

const NOT_A_PAGE = /\.(?:pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|pptx?|mp4|mp3|mov|xml|json|rss|ics|css|js)$/i;
const CAREERS = /\b(?:careers?|jobs?|join[- ](?:us|our[- ]team|the[- ]team)|hiring|vacanc\w*|openings|apply|work[- ]with[- ]us)\b/i;
const TEAM = /\b(?:leadership|leaders|team|management|executives?|people|who[- ]we[- ]are|our[- ]people|meet[- ]the[- ]team|board|founders)\b/i;
const ABOUT = /\b(?:about(?:[- ]us)?|company|our[- ]story|story|mission|who[- ]we[- ]are)\b/i;
const PRESS_WORDS = /\b(?:press|news|newsroom|media|announcements?|press[- ]releases?|in[- ]the[- ]news)\b/i;
const APPOINT = /\b(?:appoint\w*|names?|named|promot\w*|hires?|hired|joins?|joined|welcomes?|welcomed|taps|tapped|adds|added|elevat\w*)\b/i;
const LEAD_WORDS = /\b(?:chief|c[rmgfotp]o|vp|vice[- ]president|svp|evp|head[- ]of|director|officer|president)\b/i;

/** What a link on a company's site may lead to, from its address and its words. Null when it is none of those (or a careers page). */
export function linkKind(url: URL, text: string): LinkKind | null {
  let path = url.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* a bad escape: read it as it is */
  }
  path = path.replace(/[_/]+/g, " ");
  const words = `${path} ${text}`;
  if (NOT_A_PAGE.test(url.pathname) || CAREERS.test(words)) return null;
  // A product, pricing or customer page is never read for people, whatever its words say ("Team planning").
  const sort = pageSort(url.href);
  if (sort === "sells") return null;
  if (APPOINT.test(words) && LEAD_WORDS.test(words)) return "release";
  if (TEAM.test(words) && sort !== "reads") return "team";
  if (PRESS_WORDS.test(words)) return "press";
  if (ABOUT.test(words)) return "about";
  return null;
}

/** The links on a page that stay on the site (`sameSite` decides) and may lead to its leaders, each once. `also` names a kind of its own for a link that is none of those (the contact page, run.ts). */
export function linksOf<K extends string = LinkKind>(html: string, base: string, sameSite: (u: URL) => boolean, also?: (u: URL, text: string) => K | null): PageLink<LinkKind | K>[] {
  const out: PageLink<LinkKind | K>[] = [];
  const seen = new Set<string>();
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  for (let m: RegExpExecArray | null; (m = re.exec(html)) && out.length < 400; ) {
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(m[1]);
    const raw = href?.[1] ?? href?.[2] ?? href?.[3];
    if (!raw || /^(?:mailto|tel|javascript|data):/i.test(raw.trim())) continue;
    let u: URL;
    try {
      u = new URL(cleanText(raw), base);
    } catch {
      continue;
    }
    if ((u.protocol !== "http:" && u.protocol !== "https:") || !sameSite(u)) continue;
    u.hash = "";
    u.search = "";
    const key = normUrl(u);
    if (seen.has(key)) continue;
    const text = cleanText(m[2]).slice(0, 160);
    const kind = linkKind(u, text) ?? also?.(u, text) ?? null;
    if (!kind) continue;
    seen.add(key);
    out.push({ url: u.href, text, kind });
  }
  return out;
}

/** An address compared without its scheme, "www.", query, fragment or trailing slash. */
export const normUrl = (u: URL) => `${u.hostname.replace(/^www\./i, "").toLowerCase()}${u.pathname.replace(/\/+$/, "") || "/"}`;

/** The <loc> addresses of a sitemap. */
export function sitemapLocs(xml: string): string[] {
  const out: string[] = [];
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  for (let m: RegExpExecArray | null; (m = re.exec(xml)) && out.length < 5000; ) out.push(cleanText(m[1]));
  return out;
}
