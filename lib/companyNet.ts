/**
 * Text that is not a company, and a page's words on a company's name (Dec 25, 2026). About 1,000 of 26,000 rows named no
 * company at all ("Series A, 1998", "Acquired by Bigbarn") and about 1,100 more carried a page's words on a real name
 * ("View Alder Pump company page"). Nearly all came through one door: the reader of investors' portfolio pages
 * (lib/investors/read.ts). Pure: patterns and small functions, nothing from the table.
 *
 *   scrapKind         the exact net: a sale note, a funding round, a page's label or a ticker. One function for the
 *                     portfolio reader, for the door that adds its companies (lib/table.ts portfolioResolver) and for the
 *                     pass over the rows on file (lib/notCompanies.ts). A text the company's own website says in full is
 *                     its name, whatever it looks like ("Acquired by Design" at acquiredbydesign.com).
 *   withoutPageWords  a company's name without the page's words on it.
 *   lonePageWord      a name whose one page word may be its own ("Visit Alder Pump", "Alder Pump Site"): only the row's website
 *                     can tell. Without that word it stays whole, for an admin to look at.
 *   readsAsLine       a line that says what a firm does, not who it is. Never a school, a bank or a club, however long.
 *   standInPhrase     a stand-in for a company nobody names ("Under NDA"), exact phrases only.
 *   nearStandIn       one letter off a stand-in ("Self Employd"): for the seat import and the admin's list alone.
 *
 * Never used on a name a member types: Add takes a member's own company as they wrote it.
 */

/** What a text that is no company is. "line": what a firm does, which only the whole page can tell (lib/investors/read.ts settle). */
export const SCRAP_KINDS = ["sale", "round", "label", "line", "ticker"] as const;
export type ScrapKind = (typeof SCRAP_KINDS)[number];
/** Each kind in the words of the count lines and the admin's list. */
export const SCRAP_WORDS: Record<ScrapKind, string> = { sale: "sale notes", round: "rounds", label: "labels", line: "what it does", ticker: "tickers" };
export const noScraps = (): Record<ScrapKind, number> => ({ sale: 0, round: 0, label: 0, line: 0, ticker: 0 });
/** "sale notes 5, rounds 3, labels 2, what it does 31, tickers 0": counts only, for the log. */
export const scrapCounts = (n: Record<ScrapKind, number>): string => SCRAP_KINDS.map((k) => `${SCRAP_WORDS[k]} ${n[k]}`).join(", ");

const YEAR = "(?:19|20)\\d\\d";
const ROUND = "(?:pre-?\\s?seed|seed|series\\s+[a-h]|growth)";
const EXCHANGE = "(?:NASDAQ|NYSE|LSE|LON|TSXV?|ASX|NSE|BSE|BZX|EPA|ETR|AMS|HKG|IPO)";
/**
 * What stands after "NYSE:" when it is a listing and not a name: another exchange, a short code in capitals or digits that ends
 * there or before a sale note, or, after "IPO:", when it was. "NSE: North Sea Energy" is a company with its own initials.
 */
const LISTED = `(?:${EXCHANGE}\\b|[A-Z0-9][A-Z0-9.-]{0,7}(?=\\s*(?:$|[;,()/|])|\\s+(?:[Aa]cq|ACQ))|(?:(?:Q[1-4]|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?)\\s+)?${YEAR}$)`;
/**
 * Any case, but the ticker: in capitals only ("Ipo: a studio" is a name somebody could give). Seed and growth are everyday words:
 * with a year they are a round only behind a comma ("Seed, 1999"), as "Seed 2000" and "Growth 1999" can be what a company is called.
 */
const NET: readonly (readonly [ScrapKind, RegExp])[] = [
  ["sale", /^(?:(.{2,40}?)(?:\s+\1){2}\s+)?acq(?:uired|\.)?\s+by\b\s*:?\s*\S/i],
  ["round", new RegExp(`^(?:(?:pre-?\\s?seed|series\\s+[a-h])\\s*,?|(?:seed|growth)\\s*,)\\s*${YEAR}\\b`, "i")],
  ["round", new RegExp(`\\S\\s+${ROUND}\\s+(?:active|acquired|exited|ipo|public)$|^${ROUND}\\s+(?:active|acquired|exited)$|^${ROUND}\\s+M&A\\s*:`, "i")],
  ["label", /^description\b.+\bcompany page$|^(?:view\s+)?company (?:page|details|profile)$|^website investors?\b/i],
  ["ticker", new RegExp(`^(?:(.{2,40}?)(?:\\s+\\1){2}\\s+)?${EXCHANGE}\\s*:\\s*${LISTED}`)],
];
/** A text with none of these words is in no part of the net: nearly every name, told in one look. */
const MAYBE = /\bacq|seed|series|growth|company|website|:/i;

const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const squeezed = (t: string) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
/** The name in a website: "https://www.acquiredbydesign.com/about" gives "acquiredbydesign". */
const siteWord = (site: string) => squeezed(site.toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#:]/)[0].split(".")[0] ?? "");
/** The company's own website says the whole of its name. */
export function siteSays(name: string, site: string | null | undefined): boolean {
  const w = site ? siteWord(site) : "";
  return w.length >= 4 && w === squeezed(name);
}

/** The full words of a name stand somewhere in its website's address: "Explore Alder" at pumps.explorealder.com, "Smart Alder" at smartalderhq.com. */
export function siteHolds(name: string, site: string | null | undefined): boolean {
  const n = squeezed(name);
  return n.length >= 4 && squeezed((site ?? "").replace(/^[a-z]+:\/\//i, "")).includes(n);
}
/** A part of the website's host is the whole of this name: alderpump.com or www.alderpump.co.uk for Alder Pump. Part of it is not enough. */
function siteIs(name: string, site: string | null | undefined): boolean {
  const n = squeezed(name);
  const host = (site ?? "").toLowerCase().replace(/^[a-z]+:\/\//, "").split(/[/?#:]/)[0].split(".").slice(0, -1);
  return n.length >= 4 && host.some((x) => squeezed(x) === n);
}

/** What kind of text that is no company this is, or null for a name. `site`: the row's own website, when it has one. */
export function scrapKind(name: string, site?: string | null): Exclude<ScrapKind, "line"> | null {
  if (!MAYBE.test(name)) return null;
  const n = flat(name);
  const hit = NET.find(([, re]) => re.test(n))?.[0] ?? null;
  return hit && !siteSays(n, site) ? (hit as Exclude<ScrapKind, "line">) : null;
}

const SITE_WORD = "(?:web\\s?site|web\\s?page|home\\s?page)";
/** A page's words around a name, and what is left without them. Tried in order, each once. */
const PAGE_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\s*[\u2192\u203a\u00bb>]+$/, ""],
  // A link's words: "View Alder Pump company page", "Visit Alder Pump's website", "Read more about Alder Pump".
  [new RegExp(`^(?:click\\s+(?:here\\s+)?to\\s+)?(?:view|visit|see|open|explore|go\\s+to|link\\s+to)\\s+(?:the\\s+)?(.+?)(?:['\u2019]s\\s+(?:company\\s+)?(?:${SITE_WORD}|site)|\\s+(?:company\\s+)?(?:${SITE_WORD}|site)|\\s+(?:(?:company|portfolio)\\s+)?(?:page|details|profile|case\\s+study))$`, "i"), "$1"],
  [/^(?:click\s+(?:here\s+)?to\s+)?(?:read|learn|find\s+out|discover|see|view)\s+more(?:\s+(?:about|on)\s+|\s*[:\u2014\u2013-]\s*)(\S.*)$/i, "$1"],
  [/^(?:view\s+)?company\s+(?:page|details|profile)\s+(?:for|of)\s+(\S.*)$/i, "$1"],
  [/^(.+?)\s+[\u2014\u2013-]\s+view company (?:page|details|profile)$/i, "$1"],
  // "Thumbnail" alone may be the company's own word ("Bright Thumbnail"): the page's is an image thumbnail.
  [/^(?!the\b|a\b)(.+?)\s+(?:image\s+thumbnail(?:\s+image)?|thumbnail\s+image)$/i, "$1"],
  [/^(?:logo\s+)?of\s+(.+?)\s+(?:with|in|on)\s+(?:an?\s+)?[a-z]+(?:\s+[a-z]+)?\s+(?:text|letters|lettering|background)$/i, "$1"],
  // A logo's text: "Logo of Alder Pump".
  [/^logo\s*(?:\s(?:of|for)\s|:)\s*(\S.*)$/i, "$1"],
  [/^(.+?)\s+\*\s*website$/i, "$1"],
  [new RegExp(`^(.{3,}?)\\s+\\1\\s+${YEAR}$`, "i"), "$1"],
  [/^(.{2,60}?)[\s,;(\u2013\u2014-]+(?:incubated by\s+.{2,40}?\s+and\s+)?(?:(?:was|now|since|been|has been)\s+)?acq(?:uired|\.)\s+by:?\s+\S.*$/i, "$1"],
  [/^(.+?)\s*\((?:acquired|exited|ipo|new|public|merged)(?:\s+by\s+[^)]+)?\)$/i, "$1"],
  [/^(.+?)(?:\s*[,(]\s*|\s+)(?:formerly(?: known as)?|f\/k\/a|fka)\s+\S.*$/i, "$1"],
];
/** A name with none of these carries no page's words: nearly every name, told in one look. */
const MAYBE_WORDS = /company|thumbnail|^(?:logo )?of |logo\b|\bsite$|web ?site|web ?page|home ?page|^(?:click|view|visit|see|open|explore|go|link|read|learn|find|discover|more|about)\s|[\u2192\u203a\u00bb>]$|\bacq|\(|\bformerly\b|\bf\/k\/a|\bfka\b|(?:19|20)\d\d$/i;
const LONE: readonly RegExp[] = [
  /^(?:visit|view|see|explore|discover|go\s+to|open|(?:more\s+)?about)\s+(\S.*)$/i,
  new RegExp(`^(\\S.*?)(?:['\u2019]s)?\\s+(?:company\\s+)?(?:${SITE_WORD}|site|logo(?:\\s+(?:image|white|black|dark|light|colou?r))?)$`, "i"),
];
/** A page's word at the end of a name, with what may stand before it. */
const LAST_WORD = new RegExp(`(?:['\u2019]s)?\\s+(?:(?:company|portfolio)\\s+)?(?:${SITE_WORD}|site|page|details|profile|case\\s+study)\\s*[\u2192\u203a\u00bb>]*$`, "i");
/** A link's first word that a company may be called by ("Visit Orlando", "Explore Alder"). */
const OWN_VERB = /^(?:view|visit|see|open|explore|discover|go\s+to)\s+\S/i;
/** What is left of a name without the one page word on it, whatever that word is worth. */
const aloneIn = (n: string): string => LONE.map((re) => re.exec(n)?.[1] ?? "").find(Boolean) ?? "";
/**
 * The company's name without the page's words on it, or the name as it was: a text that is no name at all (scrapKind names
 * those), or one whose full words stand in the company's website. `site`: its website, when it is known. One word alone that
 * may as well be the company's own ("Copperfen Logo", "Open Alder") comes off only when the website is the rest of the name.
 */
export function withoutPageWords(name: string, site?: string | null): string {
  if (!MAYBE_WORDS.test(name)) return name;
  let s = flat(name);
  if (scrapKind(s) || siteHolds(s, site)) return name;
  // "Visit Orlando website" at visitorlando.com: the first word is the company's own, and only the last one is the page's.
  const own = s.replace(LAST_WORD, "").trim();
  if (own !== s && OWN_VERB.test(own) && siteHolds(own, site)) return own;
  for (const [re, to] of PAGE_WORDS) s = s.replace(re, to).trim();
  const rest = aloneIn(s);
  if (rest && siteIs(rest, site) && !siteHolds(s, site)) s = rest;
  return s && s !== flat(name) ? s : name;
}
/** A name with one page word on it that its website neither has nor denies ("Visit Alder Pump" with no website): what it would be without. Null for any other name. */
export function lonePageWord(name: string, site?: string | null): string | null {
  const n = flat(name);
  const rest = aloneIn(n);
  return squeezed(rest).length >= 3 && !/^(?:the|our|your|own|this|company)$/i.test(rest) && !siteHolds(n, site) ? rest : null;
}

/** Small words a name may hold in lower case. */
const SMALL = /^(?:of|and|the|for|de|la|le|du|des|del|di|da|van|von|der|den|et|y|e|&|by|at|in|on|to|a|an|x|vs)$/;
/** A public body's or a school's name can be long: it never reads as a line. */
const BODY = /\b(?:bank|cent(?:er|re)|museum|society|universit\w*|institut\w*|college|school|academy|association|foundation|council|club|church|hospital|trust|fund|library|league|union|department|ministry|city|county)\b/i;
/** Reads as a line, not a name: five words or more, or three with a lower-case word that is not a small one. */
export function readsAsLine(name: string): boolean {
  if (BODY.test(name)) return false;
  const w = flat(name).split(" ");
  return w.length >= 5 || (w.length >= 3 && w.slice(1).some((x) => /^[a-z][a-z-]+$/.test(x) && !SMALL.test(x)));
}

/* ---------- stand-ins ---------- */

const NDA = "(?:nda|non disclosure(?: agreement)?|confidentiality agreement)";
const WHO = "(?:client|company|customer|employer|name|project|business|organi[sz]ation|details)s?";
/** A client under an agreement not to name it. "NDA Marine" is a company. */
const UNDER_NDA = new RegExp(`^(?:(?:the |my |our |a )?${WHO} )?(?:is |are )?(?:currently )?(?:under|covered by|bound by|protected by|due to|per|subject to) (?:an? |the )?${NDA}$|^${NDA}(?: ${WHO})?$|^${WHO} ${NDA}$|^(?:confidential|private|undisclosed) ${NDA}$`);
/** "NDA (fintech)", "Fintech client (under NDA)": the note says nobody is named. "NDA (Northern Dairy Alliance)" says who NDA is. */
const NDA_NOTE = new RegExp(`^${NDA} \\((?!n\\w* d\\w* a\\w*).+\\)$|\\((?:under )?(?:an? )?${NDA}\\)$`);
/** Working for oneself, in French. "Independant" alone is not here: a company may be called that. */
const SELF_FR = new Set(["mon propre compte", "a mon compte", "a mon propre compte", "pour mon compte", "pour mon propre compte", "a son compte", "travailleur autonome", "travailleuse autonome", "travailleur independant", "travailleuse independante", "auto entrepreneur", "auto entrepreneuse", "autoentrepreneur", "micro entrepreneur", "entrepreneur individuel", "entreprise individuelle"]);
const plainWords = (t: string) => flat(t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9()]+/g, " "));
/** A name with none of these is no stand-in: nearly every name, told in one look. */
const MAYBE_NOBODY = /nda|disclosure|agreement|compte|autonome|travailleu|entrepr/i;
/** A stand-in for a company nobody names, by exact phrase ("Client Under an NDA", "Mon propre compte"). */
export function standInPhrase(name: string): boolean {
  if (!MAYBE_NOBODY.test(name)) return false;
  const n = plainWords(name);
  if (SELF_FR.has(n)) return true;
  return /\b(?:nda|disclosure|agreement)\b/.test(n) && (UNDER_NDA.test(n) || NDA_NOTE.test(n));
}

/** The stand-ins one slip of the finger still means: 9 letters or more each, so no short real name is near one. */
const NEAR = ["selfemployed", "independent", "anonymous", "confidential", "undisclosed", "freelance", "freelancer", "stealthmode", "stealthstartup", "confidentialclient", "independentconsultant", "independentcontractor", "selfemployedconsultant", "multipleclients", "variousclients", "privateclient"];
/** One letter changed, added, missing, or two side by side swapped. */
function oneOff(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length < b.length ? a.slice(i) === b.slice(i + 1) : a.slice(i + 1) === b.slice(i);
}
/** One letter off a stand-in ("Self Employd", "Indepedent"), with no website on the row. Never asked at Add. */
export function nearStandIn(name: string, site?: string | null): boolean {
  if (site) return false;
  const n = squeezed(name);
  return n.length >= 8 && !NEAR.includes(n) && NEAR.some((x) => oneOff(n, x));
}

/* ---------- the switches ---------- */

/** RN_PORTFOLIO_READER=old: portfolio pages are read as before Dec 25, 2026, names and all. */
export const oldPortfolioReader = (env: Record<string, string | undefined> = process.env): boolean => (env.RN_PORTFOLIO_READER ?? "").trim().toLowerCase() === "old";
/**
 * RN_NAMES_ASIDE=1: rows already on file that name no company are left out of the list, page words come off the names
 * on file, and what was paid for rows with nothing on them is given back (lib/notCompanies.ts). Off, every start only
 * counts them and the list is as it was. Taking the switch away brings each row back: nothing is ever deleted.
 */
export const namesAsideOn = (env: Record<string, string | undefined> = process.env): boolean => (env.RN_NAMES_ASIDE ?? "").trim() === "1";
