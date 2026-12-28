/**
 * What a company's own page says about the company (RN_SITE_FACTS=1): where it is (lib/facts/place.ts), how many people
 * work there, the year it was founded and the money it says it raised. Read by rules from pages Merlin fetches anyway.
 *
 * Every rule needs the company as the subject ("We are a team of 45", "Acme was founded in 2018"), so a customer's size, a
 * parent group's year, an investor's fund or a testimonial's words are left alone. Two different answers are no answer.
 * Pure, no network; every pattern is bounded and every sentence short.
 */
import { fewKept } from "./few";
import { unfinished } from "./guard";
import { typesOf, ownObjects, readPage, type Line, type ReadPage } from "./html";
import { ownWords, theirBoxes } from "./others";
import { headquarters, lonePlace, namePattern, placeAt, ownOrg, pageSays, placesOn, QUOTED, saysWho, sentencesOf, siteNames, subjectOf, supposes, type FactPage, type Names, type PagePlaces } from "./place";
import { saidThen, thenLines } from "./then";
import type { RaiseFact, SiteRead, SizeFact } from "./types";

export type Size = Omit<SizeFact, "page" | "at"> & { about?: true };
export type Raise = Omit<RaiseFact, "page" | "at">;
export interface PageRead {
  places: PagePlaces;
  sizes: Size[];
  /** `sure`: it says founded or established. Else "since", which may be something else's start. */
  founded: { year: number; sure: boolean }[];
  raises: Raise[];
}

/* ---------- numbers ---------- */

const NUM = String.raw`(\d{1,3}(?:,\d{3})+|\d{1,7}(?:\.\d{1,2})?\s?k|\d{1,7})`;
const ABOUT_N = String.raw`(?:(over|more than|upwards of|at least|above)|(nearly|almost|about|around|approximately|roughly|some|~|close to))?\s*`;
const people = (raw: string): number => {
  const t = raw.replace(/,/g, "").trim();
  return Math.round(/k$/i.test(t) ? Number(t.replace(/\s?k$/i, "")) * 1_000 : Number(t));
};
const sizeOf = (over: string | undefined, about: string | undefined, num: string, plus: string | undefined): Size | null => {
  const n = people(num);
  if (!(n >= 2 && n <= 2_000_000) || (n >= 1_900 && n <= 2_100 && !/,/.test(num) && !over && !plus)) return null; // a year is no headcount
  return { n, ...(over || plus ? { plus: true as const } : {}), ...(about ? { about: true as const } : {}) };
};

const ADJ = String.raw`(?:(?:full[- ]time|dedicated|talented|passionate|global|remote|distributed|growing|diverse|experienced|skilled|amazing|world-class|small|lean|nimble|tight-knit|close-knit|international|fully|strong|in-house|incredible|great|highly|committed|creative|expert|friendly|hard-?working|multidisciplinary|cross-functional|local|now|and),?\s+)`;
/** People of the company's own. "People" may also be those it serves, "specialists" a network's. */
const STAFF = String.raw`(?:employees|team\s?members|team\s?mates|staff(?:\s+members)?|colleagues)`;
const EMP = String.raw`(?:employees|team\s?members|team\s?mates|staff(?:\s+members)?|professionals|colleagues|associates|specialists|experts|people(?=\s*(?:[.,;!)]|$|across|in\b|around|worldwide|globally|on\b|works?\b|working|strong|and growing|and counting|inside|throughout|based|who (?:work|make|build))))`;
/** Behind the number, words that make it the people served, not the people who work there. */
const SERVED = /^\s*(?:across\s+(?:all\s+|our\s+|the\s+)?(?:partners?|customers?|clients?|members?)\b|on (?:our|the|its) [^.,;]{0,30}?(?:platform|app|plan|program|system|software)\b|using|use|served|trained|helped|reached|attending|who (?:use|trust|love|rely)|on (?:our|the) (?:platform|waitlist|list|app)|signed|enrolled|placed|hired|at (?:our|their|your) (?:customers|clients)|of our (?:customers|clients))/i;
/**
 * Behind the number, all that may stand there when it counts the whole company: nothing, "across nine states", "who care".
 * "9 team members in Denver", "14 people in sales" and "5 people on our board" are a part of it.
 */
const MANY = String.raw`(?:over\s+|more\s+than\s+)?(?:\d{1,3}(?!\d)|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|many|multiple)\b`;
const WHOLE = new RegExp(
  String.raw`^\s*(?:$|[.,;:!)(|•–—]|-\s|(?:and|or|strong|today|now|total|overall|worldwide|globally|nationwide|across|around|throughout|serving|helping|building|making|supporting|dedicated|committed|with|from|covering|plus)\b|(?:working|based|located|living|spread|spanning)\s+(?:across|around|throughout|over|between|worldwide|globally|remotely|from|with|to|in\s+${MANY})\b|spanning\s+${MANY}|who\s+(?:work|make|build|care|help|share|live)\b|in\s+(?:total\b|${MANY})|on\s+(?:staff|(?:our|the)\s+(?:team|staff|payroll))\b)`,
  "i",
);
/** A team, a list or a network behind the number: its size, not the company's. */
const PART = /^[^.;:!?]{0,60}?\b(?:in|on|for|of|at|to)\s+(?:our\s+|the\s+|its\s+)?(?:sales|marketing|support|engineering|product|finance|design|operations|hr|legal|research|customer\s+success|network|board|(?:wait(?:ing)?\s?)?list|call|community|month|year|foundation|division|department)\b/i;
/** Inside another company, whose name follows. */
const INSIDE = /^[^.;:!?]{0,40}?\b(?:inside|within|at|under)\s+(?:the\s+)?\p{Lu}/u;
/** Not who works there: "a team of 4 founders". */
const FEW = /^\s*(?:[\p{L}-]+\s+){0,2}?(?:(?:co-?)?founders|partners|advis[eo]rs|investors|volunteers|students|interns|friends|agents|drivers|dealers|reps|consultants|contractors|freelancers|siblings|brothers|sisters|parents)\b/iu;
const ROOM = String.raw`(?:office|studio|hub|branch|location|site|workshop|showroom|shop|warehouse|plant|lab|factory|campus|facility)`;
/** One office's people: "45 in the Denver office", "45 people at our studio in Reno", "In our Denver office we are a team of 45". */
const ONE_OFFICE = new RegExp(String.raw`\b(?:[Ii]n|[Aa]t|[Ff]rom|[Oo]ut\s+of|for|[Ww]ithin|[Ii]nside)\s+(?:(?:the|our|its|this|that|one|each|every|a|an)\s+(?:[^.;:!?]{0,50}?\s)?${ROOM}\b|the\s+[^.;:!?]{1,50}?\s${ROOM}s\b|(?:\p{Lu}[\p{L}.'’-]*,?\s+){1,4}${ROOM}\b)`, "u");
/** Over a size, a heading that makes it one office's: "Denver office", "Our Reno studio". */
const OFFICE_HEAD = new RegExp(String.raw`^[^.!?]{0,40}\b${ROOM}\s*:?$`, "iu");
/** A town alone over a size ("Denver", "Reno, Nevada", "Smallham, OH"): that office's people. A country or a state alone is no office. */
const TOWN_HEAD = (h: string): boolean => {
  const t = h.replace(/\s*:$/, "").trim();
  if (t.length < 3 || t.length > 50 || /\d/.test(t)) return false;
  const p = lonePlace(t) ?? ((x) => (x && !x.rest.trim() ? x.place : null))(placeAt(t));
  return !!p?.city;
};
/** A town with a word for the people there: "Denver team", "Our Reno, Nevada team". */
const TOWN_TEAM = (h: string): boolean => {
  const m = /^(?:(?:the|our|meet)\s+)*(.{3,50}?)\s+(?:team|crew|staff)\s*:?$/i.exec(h.trim());
  return !!m && TOWN_HEAD(m[1]);
};
/** The company inside another: a size in the same sentence may be the whole group's ("a part of The Norwood Group, with 900 employees"). */
const GROUPS = /\b(?:(?:part|subsidiary|division|unit|arm|affiliate|member)\s+of|(?:owned|acquired)\s+by|parent\s+company)\b/i;
/** Two companies counted as one. */
const TOGETHER = /\b(?:together|combined|jointly|collectively|alongside)\b|\bwith\s+(?:our|its|the|their)\s+(?:parent|partners?|affiliates?|sister|network|group|franchise\w*|contractors?)\b|\bbetween\s+us\s+and\b|\b(?:lost|laid\s+off|let\s+go|cut)\b|\band\s+(?:independent\s+|our\s+)?(?:contractors?|freelancers?|consultants|volunteers|partners|affiliates|franchise\w*)\b/i;
/** Before the number, words that make it somebody else's size ("companies with 50 to 500 employees"). */
const OTHERS = /\b(?:companies|businesses|organi[sz]ations|teams|firms|clients?|customers?|employers|startups|brands|enterprises|agencies|partners?|members?)\s+(?:(?:with|of|that have|who have|employing|having)\s+)?(?:over|more than|up to|at least|about|around|from|between|fewer than|less than|under)?\s*$/i;

interface Subj {
  /** Each gives what stands before the number (over, about), the number and its plus. `people`: the match ends with the people counted. */
  sizes: { re: RegExp; people?: true; /** "Our team of 25 people": one team of theirs, unless nothing says where. */ team?: true }[];
  founded: RegExp[];
  since: RegExp[];
  raised: RegExp[];
}
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const YEAR = "((?:1[6-9]|20)\\d\\d)";
const WHEN = `(?:(?:early|late|mid|the\\s+(?:spring|summer|fall|autumn|winter)\\s+of)[\\s-]+)?(?:${MONTH}\\s+(?:of\\s+)?)?${YEAR}(?!\\d)`;
const MADE = "(?:co-?)?(?:founded|established|formed|started|launched|created|born)";
/** Who founded it, between "founded by" and the year: a name or a few words. What the founders did, and since when, is their own year ("two engineers who worked together since 1998"). */
const BY = String.raw`(?:(?!\b(?:since|who|whom|whose|that|which|after|before|while|when|where|from|having|once|met|worked|left|graduated|born|retired|ceo\s+of)\b)[^.,;])`;
/** What the founders were doing ("veterans working in freight"), or had ("a nurse with a license"): their own year. A name may end the same way ("Sterling Whiting"), and one founder may come "with" another. */
const THEIR_DOING = /(?<!\p{L})\p{Ll}{2,}ing(?!\p{L})|(?<!\p{L})with\s+(?!\p{Lu}\p{Ll})/u;
const founderYear = (matched: string): boolean => {
  const by = /\bby\s+(.+)$/isu.exec(matched)?.[1] ?? "";
  return THEIR_DOING.test(/\p{Ll}/u.test(by) ? by : by.toLowerCase());
};
/** Between "raised" and the money: words of the deal itself, never another company's name. */
const DEAL = String.raw`(?:(?:its|our|a|an|the|new|latest|first|second|third|initial|over|more|than|approximately|nearly|about|around|roughly|almost|oversubscribed|upsized|additional|another|further|extra|total|of|round|pre-?seed|seed|angel|series|[a-h]|funding|financing|investment|equity|venture|capital|growth|strategic|in|with|to|date|and|up|closing|close|raise),?\s+)`;
const MONEY = String.raw`((?:US|AUD?|CAD?|NZD?|S)?\$|€|£)\s?(\d{1,3}(?:,\d{3})+|\d{1,4}(?:\.\d{1,3})?)\s?(\+)?\s?(k|m|mm|mn|mil|million|bn|b|billion)?(?![\p{L}\d])\s?(\+)?`;
/** Between the company and what it did: nothing that belongs to somebody else ("part of The Norwood Group, founded in 2011"). */
const NOT_THEIRS = /\b(?:part|division|subsidiary|member|customer|client|partner|portfolio|arm|unit)\s+of\b|\b(?:of|for|with|to|by|from|at|and|like|alongside)\s+(?:the\s+)?\p{Lu}\p{Ll}/u;

const kept = fewKept<Subj>();
const wordsFor = (names: Names): Subj => kept.of(names.join("|"), () => makeWords(names));
function makeWords(names: Names): Subj {
  const { subj, name, plain } = subjectOf(names);
  const L = String.raw`(?<![\p{L}\p{N}'’])`;
  const E = String.raw`(?![\p{L}\p{N}])`;
  const is = String.raw`(?:\s+(?:is|are|was|were|has been|have been)|['’]re)`;
  // How many they are today: "we were a team of 3" is how it began.
  const today = String.raw`(?:\s+(?:is|are)|['’]re)`;
  const grown = `(?:${today}(?:\\s+(?:now|proudly|currently))?|(?:\\s+ha(?:s|ve)|['’]ve)\\s+grown\\s+(?:in)?to)`;
  const u = "iu";
  const s: Subj = {
    sizes: [
      { re: new RegExp(`${L}${subj}${today}(?:\\s+(?:now|currently|just|only|still))?\\s+an?\\s+${ADJ}{0,3}${ABOUT_N}${NUM}(\\+)?[\\s-](?:person|people|employee|member)\\s+(?:company|start-?up|firm|agency|business|organi[sz]ation|studio|team)${E}(?!\\s+(?:within|inside|at|in|of|for)\\b)`, u) },
      { re: new RegExp(`${L}${subj}${grown}\\s+(?:a\\s+|an\\s+)?${ADJ}{0,4}(?:team|staff|crew|workforce)\\s+of\\s+${ABOUT_N}${NUM}(\\+)?${E}(?!\\s*(?:years|countries|offices|brands|companies|locations|%))`, u) },
      // "A group of 12" may be twelve clinics: the people have to be named.
      { re: new RegExp(`${L}${subj}${grown}\\s+(?:a\\s+|an\\s+)?${ADJ}{0,4}(?:company|group)\\s+of\\s+${ABOUT_N}${NUM}(\\+)?\\s+${ADJ}{0,3}${EMP}`, u), people: true },
      { re: new RegExp(`${L}${subj}\\s+(?:now\\s+|currently\\s+|proudly\\s+)?(?:has|have|employs?)\\s+(?:grown\\s+to\\s+)?${ABOUT_N}${NUM}(\\+)?\\s+${ADJ}{0,3}(?:${STAFF}|people)${E}`, u), people: true },
      { re: new RegExp(`${L}${subj}\\s+(?:now\\s+|currently\\s+|proudly\\s+)?(?:has|have|employs?)\\s+a\\s+${ADJ}{0,3}(?:team|staff)\\s+of\\s+${ABOUT_N}${NUM}(\\+)?\\s+${ADJ}{0,3}${EMP}`, u), people: true },
      { re: new RegExp(`${L}(?:our${plain ? `|${plain}['’]s?` : ""}|the company['’]s)\\s+${ADJ}{0,4}(?:team|staff|workforce|crew|family)\\s+of\\s+${ABOUT_N}${NUM}(\\+)?\\s+${ADJ}{0,3}${EMP}`, u), team: true },
      // "We are a design studio in Denver with 45 employees", never "We work with clinics with 45 employees".
      { re: new RegExp(`(?:^|[,;]\\s+|\\s(?=we\\s))${subj}${today}(?:\\s+(?:now|proudly|still))?\\s+(?:a|an|the|one\\s+of\\s+the)\\s(?:(?!\\b(?:of|for|with|to|by|from|at|and|that|which|who|serving|helping)\\s)[^.,;:!?"“”]){1,110}?,?\\s+with\\s+${ABOUT_N}${NUM}(\\+)?\\s+${ADJ}{0,3}${STAFF}${E}`, u), people: true },
      // Behind a comma "with" speaks of the company again: "We build kits for clinics, with 45 employees in nine states".
      { re: new RegExp(`(?:^|[,;]\\s+|\\s(?=we\\s))${subj}${E}(?:(?!,\\s+(?:an?|the|whose|which|who)\\s)[^.;:!?"“”]){0,140}?,\\s+with\\s+${ABOUT_N}${NUM}(\\+)?\\s+${ADJ}{0,3}${STAFF}${E}`, u), people: true },
      { re: new RegExp(`(?:^|[,;]\\s+|\\s(?=we\\s))${subj}${E}(?:(?!,\\s+(?:an?|the|whose|which|who)\\s)[^.;:!?"“”]){0,140}?,?\\s+with\\s+(?:a|our)\\s+${ADJ}{0,3}(?:team|staff)\\s+of\\s+${ABOUT_N}${NUM}(\\+)?\\s+${ADJ}{0,3}${EMP}`, u), people: true },
    ],
    founded: [
      new RegExp(`${L}${subj}(?:${is})?\\s+(?:first\\s+|originally\\s+|officially\\s+)?${MADE}\\s+(?:by\\s+${BY}{2,90}?\\s+)?(?:back\\s+)?in\\s+${WHEN}`, u),
      ...(name ? [new RegExp(`${L}${name}(?:${is}|\\s*,|\\s*\\()([^.;]{0,110}?)[,\\s(]\\s*(?:co-?)?(?:founded|established|formed)\\s+(?:by\\s+${BY}{2,60}?\\s+)?(?:back\\s+)?in\\s+${WHEN}`, u)] : []),
      new RegExp(`^(?:${MADE}|est\\.?)\\s+(?:by\\s+${BY}{2,60}?\\s+(?:back\\s+)?in\\s+|(?:back\\s+)?(?:in\\s+)?)${WHEN}(?:[^.;]{0,60}?,\\s+${subj}${E}|\\s*[.•·|]?\\s*$)`, u),
      ...(plain
        ? [
            new RegExp(`\\b(?:co-?)?(?:founded|started|established|launched)\\s+${plain}\\s+(?:back\\s+)?in\\s+${WHEN}`, u),
            new RegExp(`^in\\s+${WHEN},?\\s+[^.;]{2,60}?\\s+(?:co-?)?(?:founded|started|established|launched)\\s+${plain}${E}`, u),
          ]
        : []),
    ],
    since: [
      new RegExp(`^since\\s+(?:its\\s+founding\\s+in\\s+|our\\s+founding\\s+in\\s+)?${WHEN},\\s+${subj}${E}`, u),
      new RegExp(`\\bsince\\s+we\\s+(?:first\\s+)?(?:got\\s+started|started|opened|began|were\\s+founded|opened\\s+our\\s+doors)\\s+in\\s+${WHEN}`, u),
    ],
    raised: [
      new RegExp(`${L}${subj}((?:\\s+(?:has|have|had|just|recently|now|also|successfully|proudly|today))*\\s+(?:rais(?:es|ed|ing)|secur(?:es|ed)|clos(?:es|ed)|land(?:s|ed)|complet(?:es|ed)|announc(?:es|ed)|receiv(?:es|ed))\\s+${DEAL}{0,12})${MONEY}([^.;:!?]{0,90})`, u),
      new RegExp(`${L}((?:announcing|we\\s+closed|news:?|our|latest)(?:\\s+(?:our|its|a|an|the|new|latest|recent|oversubscribed))*\\s+)${MONEY}(\\s+[^.;:!?]{0,60})`, u),
      new RegExp(`^((?:${subj}(?:${today}|\\s*,)\\s+)?(?:proudly\\s+)?backed\\s+by\\s+(?:over\\s+|more\\s+than\\s+)?)${MONEY}(\\s+(?:in|of)\\s+(?:total\\s+|venture\\s+|equity\\s+|new\\s+)*(?:funding|financing|venture\\s+capital|capital|investment)[^.;:!?]{0,60})`, u),
    ],
  };
  return s;
}

/* ---------- money ---------- */

const ROUND = /\b(pre-?\s?seed|seed|series\s+[a-h](?![\p{L}])|angel|bridge)\b/iu;
const FUNDS = /\b(?:funding|financing|fund\s?raise|venture|equity|investors?|investments?|round|vcs?|seed|series\s+[a-h](?![\p{L}])|raised (?:from|to date|in total|so far))\b/iu;
/** Money that is not raised for the company itself. */
const NOT_RAISED = /\b(?:tax equity|(?:federal|state|government|public|county|city|grant|research) (?:funding|funds|money|investment)|investments? in|for (?:its |their |our |the )?(?:research|customers?|clients?|members?|partners?|others)|our community|loans?|lending|debt|grants?|donations?|donated|charit(?:y|ies|able)|scholarships?|revenue|sales|arr|gmv|savings|saved|assets|valuation|valued|acquisition|acquired|acquires|contracts?|customers?|clients?|deals?|transactions?|ipo|market|founder investment|our founders|for (?:our |the |local |real estate |energy |infrastructure |community |growing |other |early-stage |small )*(?:projects?|properties|propert\w+|developments?|brands|businesses|communities|schools|companies|startups|founders|entrepreneurs|clients|partners|causes|members|others)|portfolio|fund ii|fund iii|new fund|first fund|second fund|debut fund)\b/i;
const roundName = (raw: string): string => {
  const t = raw.toLowerCase().replace(/\s+/g, " ");
  if (/^pre/.test(t)) return "Pre-seed";
  if (/^series/.test(t)) return `Series ${t.slice(-1).toUpperCase()}`;
  return t[0].toUpperCase() + t.slice(1);
};
const CURRENCY: Record<string, string> = { $: "$", "US$": "$", "€": "€", "£": "£", "A$": "A$", "AU$": "A$", "AUD$": "A$", "C$": "C$", "CA$": "C$", "CAD$": "C$", "NZ$": "NZ$", "NZD$": "NZ$", "S$": "S$" };
export function moneyOf(sign: string, num: string, unit: string | undefined): { amount: number; currency: string } | null {
  const n = Number(num.replace(/,/g, ""));
  const u = (unit ?? "").toLowerCase();
  const amount = Math.round(n * (/^b/.test(u) ? 1e9 : /^m/.test(u) ? 1e6 : u === "k" ? 1e3 : 1));
  const currency = CURRENCY[sign.toUpperCase()] ?? null;
  // Under $100,000 is a price; over $20 billion is a market.
  return currency && amount >= 100_000 && amount <= 20_000_000_000 ? { amount, currency } : null;
}
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "November 2024" or "2019" as "2024-11" or "2019". */
function whenIn(t: string): string | undefined {
  const m = new RegExp(`(?:(${MONTH})\\s+(?:\\d{1,2},?\\s+)?)?\\b(20\\d\\d)\\b`, "i").exec(t);
  if (!m) return undefined;
  const mm = m[1] ? MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) : -1;
  return mm >= 0 ? `${m[2]}-${String(mm + 1).padStart(2, "0")}` : m[2];
}

/* ---------- a page ---------- */

const STAT = new RegExp(`^${ABOUT_N}${NUM}\\s?(\\+)?$`, "i");
const STAT_LABEL = /^(?:(?:full[- ]time|dedicated|talented|passionate|global|total|remote|amazing|our)\s+)*(?:employees|team\s?members|team\s?mates|staff(?: members)?|colleagues|people on (?:the|our) team|employees worldwide|global employees)(?:\s+(?:worldwide|globally|and growing|and counting|across .{2,40}|in .{2,40}))?[.!]?$/i;
const STAT_LINE = new RegExp(`^${ABOUT_N}${NUM}\\s?(\\+)?\\s+(?:(?:full[- ]time|dedicated|talented|passionate|global|total|remote|amazing)\\s+)*(?:employees|team\\s?members|team\\s?mates|staff(?:\\s+members)?|colleagues)(?:\\s+(?:worldwide|globally|and growing|and counting|across .{2,40}|in .{2,40}))?[.!]?$`, "i");
/** A kind of customer, over the size it stands for ("Enterprise", "500+ employees"). */
const SEGMENT = /\b(?:enterprise|mid-?\s?(?:size[d]?|market)|small(?: business(?:es)?)?|smb|start-?ups?|large|business(?:es)?|growing|scale|solo|teams?)\b/i;
/** Beside a size, words that make it a customer's or a plan's. */
const NOT_OUR_SIZE = /\b(?:company size|team size|customer|client|plan|plans|pricing|per month|up to|companies (?:with|of)|industry|case study)\b/i;
const MONEY_LINE = new RegExp(`^(?:over\\s+|more than\\s+)?${MONEY}$`, "iu");
const FUNDS_LABEL = /^(?:(?:total|in|of|venture|equity|capital|series [a-h])\s+)*(?:funding|raised|capital raised|funding raised|investment raised|venture capital|total raised)(?:\s+(?:raised|to date|so far|from .{2,60}))?[.!]?$/i;
const MONEY_RAISED = new RegExp(`^(?:over\\s+|more than\\s+)?${MONEY}\\s+(?:in\\s+(?:total\\s+|venture\\s+)?funding(?:\\s+raised)?|raised|total\\s+raised|total\\s+funding)(?:\\s+(?:from|to\\s+date|so\\s+far|in\\s+total)\\b.{0,60})?[.!]?$`, "iu");

/** Over a number, a question or a word to the reader: "How many employees do you have?". */
const ASKED = /\?\s*$|\byou(?:r|rs)?\b/i;
/** In the same row of numbers, whom it serves: with "500+ companies" beside them, "10,000+ employees" are theirs. */
const EMPLOYERS = /^(?:(?:over|more\s+than|nearly|almost|about)\s+)?(?:[\d,.]+\s?(?:k|m|million)?\s?\+?\s+)?(?:[\p{L}-]+\s+){0,2}(?:companies|employers|organi[sz]ations|businesses|enterprises|workplaces|workforces)(?:\s+(?:served|supported|worldwide|globally|powered|helped|onboarded|(?:trust|use|using|across|in)\b.{0,30}))?[.!]?$/iu;
/** In the same row of numbers, what a raise of others stands beside: an adviser's clients, a fund's exits, a charity's families. */
const HELPED = /\b(?:clients?|start-?ups?|founders?|portfolio|compan(?:y|ies)|exits?|deals?|transactions?|campaigns?|donors?|grants?|ventures?|famil(?:y|ies)|schools?|students?|causes?|charit(?:y|ies)|non-?profits?|scholarships?|entrepreneurs?|raffles?|events?)\b/i;
const OWN_ROUND = /\b(?:employees|team\s?members|team\s?mates|staff|investors?|backers|backed|customers|users|founded|vcs?|series\s+[a-h]|seed)\b/i;
/** "$20M raised" in a row of numbers: the company's own money, when the row speaks of the company and of nobody it helped. */
const ownMoney = (label: string, row: readonly string[]): boolean => {
  const words = [label, ...row].join("\n");
  return !HELPED.test(words) && OWN_ROUND.test(words);
};
/** The short lines that stand together around a line: a row of numbers. */
const around = (lines: readonly Line[], i: number): string[] => {
  const out: string[] = [];
  for (const step of [-1, 1])
    for (let k = i + step; k >= 0 && k < lines.length && Math.abs(k - i) <= 8 && lines[k].text.length < 60; k += step) {
      out.push(lines[k].text);
      if (lines[k].level && lines[k].level! <= 2 && !/\d/.test(lines[k].text)) break;
    }
  return out;
};
const PLAIN_HEAD = /\b(?:our|we|us|the|teams?|about|compan(?:y|ies)|size|facts?|numbers?|figures|today|glance|who|people|offices?|founded|headquarters|locations?|employees|customers|years?|global(?:ly)?|remote|worldwide|world|reach|impact|story|history|growth|growing|scale|culture|work|careers?|jobs|join|meet|mission|vision|values|stats|statistics|highlights|overview|snapshot|presence|footprint|community|states|countries|cities|revenue|investors|awards|press|contact|leadership|why|how|what|where|made|built|trusted|safety|commitment|coverage|network|results|data|metrics|key|quick|fast|some|more|learn|see|get|and|by|in|of|to|for|with|at|a|an|is|are)\b/i;
/** A line written like somebody else's name ("Norwood Dental"): what stands under it is said of them. */
const someName = (line: string, names: Names): boolean => {
  const t = line.trim();
  if (!/^\p{Lu}[\p{L}\p{N}'’&.-]*(?:\s+(?:&\s+)?\p{Lu}[\p{L}\p{N}'’&.-]*){0,3}$/u.test(t) || PLAIN_HEAD.test(t) || /\d/.test(t)) return false;
  const own = names.map(namePattern).filter(Boolean);
  return !(own.length && new RegExp(`^(?:${own.join("|")})$`, "iu").test(t));
};

const yearOk = (y: number, now: string) => y >= 1600 && y <= Number(now.slice(0, 4));

/** Everything one page gives. `kind` "other" gives nothing: an article or a product page speaks of others. */
export function readFacts(html: string, about: { names: Names; site: string; kind: FactPage; now: string }): PageRead {
  return factsIn(readPage(html), about);
}
export function factsIn(whole: ReadPage, { names, site, kind, now }: { names: Names; site: string; kind: FactPage; now: string }): PageRead {
  let page = ownWords(whole);
  const all = [...new Set([...names, ...siteNames(page, site)].filter(Boolean))];
  // A posting's box of facts is about the company that hires.
  const boxes = kind === "posting" ? new Set<Line>() : theirBoxes(page.lines, all);
  if (boxes.size) page = { ...page, lines: page.lines.filter((l) => !boxes.has(l)) };
  const out: PageRead = { places: { said: [], data: [], footer: [], contact: [], several: false, moved: [] }, sizes: [], founded: [], raises: [] };
  if (kind === "other") return out;
  out.places = placesOn(page, all, site, kind, now);
  if (unfinished(page)) return { ...out, places: { ...out.places, footer: [], contact: [] } };
  const w = wordsFor(all);
  const seen = page.lines.filter((l) => l.zone !== "hidden" && l.zone !== "nav" && l.zone !== "footer");
  const then = thenLines(seen, now);
  const year = (y: string, sure: boolean) => {
    if (yearOk(Number(y), now)) out.founded.push({ year: Number(y), sure });
  };
  const raise = (m: { amount: number; currency: string } | null, more: Partial<Raise>) => {
    if (m) out.raises.push({ ...m, ...more });
  };
  const sentence = (s: string, quoted: boolean, before = "", past = false, office = false) => {
    if (s.length < 8 || s.length > 700 || supposes(s)) return;
    if (!quoted && /\d/.test(s)) {
      if (/employee|person|member|team|staff|people|professionals|crew|workforce|specialists|experts|associates|colleagues/i.test(s))
        for (const { re, people: named, team } of past || TOGETHER.test(s) || GROUPS.test(s) || saidThen(s, now) ? [] : w.sizes) {
          const m = re.exec(s);
          if (!m) continue;
          const rest = s.slice(m.index + m[0].length);
          if (SERVED.test(rest) || ONE_OFFICE.test(rest) || ONE_OFFICE.test(s.slice(0, m.index)) || office || OTHERS.test(m[0].slice(0, m[0].lastIndexOf(m[3]))) || PART.test(rest) || INSIDE.test(rest) || ((team || !named) && /^\s*(?:\p{Ll}[\p{L}-]*\s+){0,3}?in\s+(?:the\s+|downtown\s+)?\p{Lu}/u.test(rest)) || (named ? !WHOLE.test(rest) : FEW.test(rest))) continue;
          const z = sizeOf(m[1], m[2], m[3], m[4]);
          if (z) out.sizes.push(z);
          break;
        }
      if (/founded|established|formed|started|launched|created|born|\best\b/i.test(s))
        for (const re of w.founded) {
          const m = re.exec(s);
          if (!m) continue;
          // Between the name and "founded in" stands what the company is, never another company's name.
          if (founderYear(m[0]) || (m.length > 2 && NOT_THEIRS.test(m[1] ?? ""))) continue;
          year(m[m.length - 1], true);
          break;
        }
      if (/since/i.test(s))
        for (const re of w.since) {
          const m = re.exec(s);
          if (m) year(m[1], false);
        }
      if (/[$€£]/.test(s))
        for (const re of w.raised) {
          const m = re.exec(s);
          if (!m) continue;
          const [, lead, sign, num, plusA, unit, plusB, tail] = m;
          const near = `${lead} ${tail}`;
          if (!FUNDS.test(near) || NOT_RAISED.test(near)) continue;
          const round = ROUND.exec(tail) ?? ROUND.exec(lead);
          const on = whenIn(tail) ?? whenIn(lead) ?? whenIn(before);
          raise(moneyOf(sign, num, unit), {
            ...(round ? { round: roundName(round[1]) } : /\b(?:total|to date|so far|backed by)\b/i.test(near) || /\braised\s+(?:over|more than)\b/i.test(lead) ? { total: true as const } : {}),
            ...(plusA || plusB || /\b(?:over|more than)\s*$/i.test(lead) ? { plus: true as const } : {}),
            ...(on ? { on } : {}),
          });
          break;
        }
    }
  };
  // A page that lists sizes to choose from ("100-499 employees", "500+ employees") speaks of its customers.
  const sizesListed = page.lines.filter((l) => l.text.length < 80 && /\d\s*(?:[-–—]|to)\s*[\d,]+\s+(?:employees|people|team members)|\bup to [\d,]+ (?:employees|team members)/i.test(l.text)).length > 0;
  /** The number of a label: the line before it or the one after it, whichever stands in the same small block. A lone "+" belongs to the number before it. Null when both could be. */
  const beside = (i: number, read: (x: string) => RegExpExecArray | null): (RegExpExecArray & { plus?: boolean }) | null => {
    const sign = /^\+$/.test(seen[i - 1]?.text ?? "") ? 1 : 0;
    const up = seen[i - 1 - sign], down = seen[i + 1];
    const a = up ? (read(up.text) as (RegExpExecArray & { plus?: boolean }) | null) : null;
    const b = down ? read(down.text) : null;
    if (a && sign) a.plus = true;
    const lowUp = Math.min(...seen.slice(i - sign, i + 1).map((x) => x.low));
    if (a && b) return lowUp > down.low ? a : down.low > lowUp ? b : null;
    // Only one side is a number: it is the label's own unless it stands closer to the label on its other side.
    if (a) {
      const over = seen[i - 2 - sign];
      return over && !read(over.text) && over.text.length < 40 && up.low > lowUp ? null : a;
    }
    if (b) {
      const under = seen[i + 2];
      return under && !read(under.text) && under.text.length < 40 && under.low > down.low ? null : b;
    }
    return null;
  };
  // The heading a line stands under, down to the next one: one office's says whose number it is. The company's own name is none ("Birchwell Lab").
  const own = all.map(namePattern).filter(Boolean);
  const ownHead = own.length ? new RegExp(`^(?:${own.join("|")})$`, "iu") : null;
  const officeOver = (x: string) => !ownHead?.test(x.trim()) && (OFFICE_HEAD.test(x) || TOWN_HEAD(x) || TOWN_TEAM(x));
  // An office's part ends at the next heading as high as its own ("Our team" under "Denver office" is that office's). A town
  // that is no heading (a line in bold) opens one too: down to the next heading, or to where the page steps out of the block it shares with the line after it.
  let under: { level: number; low: number } | null = null;
  seen.forEach((l, i) => {
    if (l.heading) {
      const level = l.level ?? 1;
      if (!under || level <= under.level || officeOver(l.text)) under = officeOver(l.text) ? { level, low: -1 } : null;
    } else if (!ownHead?.test(l.text.trim()) && (TOWN_HEAD(l.text) || TOWN_TEAM(l.text))) under ??= { level: 7, low: seen[i + 1]?.low ?? 0 };
    else if (under && l.low < under.low) under = null;
    const office = !!under;
    const t = l.text, prev = seen[i - 1]?.text ?? "", next = seen[i + 1]?.text ?? "";
    // A number with its label: "35+" over "employees", "140 employees", "$20M" over "in funding", "Founded" over "2016".
    if (t.length < 60 && !then.has(l)) {
      const line = sizesListed ? null : STAT_LINE.exec(t);
      if (line && !ONE_OFFICE.test(t) && !office && !officeOver(prev) && !NOT_OUR_SIZE.test(prev) && !SEGMENT.test(prev) && !ASKED.test(prev) && !someName(prev, all) && !around(seen, i).some((x) => EMPLOYERS.test(x))) {
        const z = sizeOf(line[1], line[2], line[3], line[4]);
        if (z) out.sizes.push(z);
      } else if (STAT_LABEL.test(t)) {
        const num = beside(i, (x) => STAT.exec(x));
        const over = seen[i - 2]?.text ?? "";
        const z = num && !ONE_OFFICE.test(t) && !office && !officeOver(prev) && !officeOver(over) && !NOT_OUR_SIZE.test(prev) && !NOT_OUR_SIZE.test(over) && !ASKED.test(over) && !someName(over, all) && !around(seen, i).some((x) => EMPLOYERS.test(x)) ? sizeOf(num[1], num[2], num[3], num[4] ?? (num.plus ? "+" : undefined)) : null;
        if (z) out.sizes.push(z);
      } else if (FUNDS_LABEL.test(t)) {
        const cash = beside(i, (x) => MONEY_LINE.exec(x));
        if (cash && ownMoney(t, around(seen, i))) raise(moneyOf(cash[1], cash[2], cash[4]), { total: true, ...(cash[3] || cash[5] || cash.plus || /^(?:over|more)/i.test(cash[0]) ? { plus: true as const } : {}) });
      } else if (/^(?:founded|established|year founded|founded in|est\.?)\s*:?$/i.test(t)) {
        const y = beside(i, (x) => new RegExp(`^${YEAR}$`).exec(x));
        if (y) year(y[1], true);
      }
    }
    const raised = t.length < 120 ? MONEY_RAISED.exec(t) : null;
    if (raised && !NOT_RAISED.test(t) && !then.has(l) && ownMoney(t, around(seen, i))) raise(moneyOf(raised[1], raised[2], raised[4]), { total: true, ...(raised[3] || raised[5] || /^(?:over|more)/i.test(t) ? { plus: true as const } : {}) });
    if (t.length < 12) return;
    const quoted = QUOTED.test(t) || seen.slice(i + 1, i + 4).some((x) => !x.heading && saysWho(x.text));
    // A headline cut in two ("Acme raises $12 million" / "in a second seed round") is read as one.
    const text = l.heading && seen[i + 1]?.heading && t.length + next.length < 160 && !/[.!?]$/.test(t) && /^\p{Ll}/u.test(next) ? `${t} ${next}` : t;
    for (const s of sentencesOf(text)) sentence(s, quoted, t.length > 40 ? prev : `${prev} ${t}`, then.has(l), office || officeOver(prev));
  });
  for (const d of new Set([page.meta.description, page.meta["og:description"], ...pageSays(page)].filter(Boolean))) for (const s of sentencesOf(d)) sentence(s, false);
  // The company's own data.
  const org = ownOrg(page, all, site);
  if (org) {
    const f = /^\s*((?:1[6-9]|20)\d\d)(?:-\d\d)?(?:-\d\d)?\s*$/.exec(String(org.foundingDate ?? ""));
    if (f) year(f[1], true);
    const z = staffIn(org.numberOfEmployees);
    if (z) out.sizes.push(z);
    if (typeof org.description === "string") for (const s of sentencesOf(org.description)) sentence(s, false);
  }
  return out;
}
/** schema.org's numberOfEmployees: a number, "11-50", or a value with a lowest and a highest. */
function staffIn(x: unknown): Size | null {
  if (typeof x === "number" || (typeof x === "string" && /^\s*[\d,]+\s*\+?\s*$/.test(x))) return sizeOf(/\+/.test(String(x)) ? "over" : undefined, undefined, String(x).replace(/[^\d]/g, "") || "0", undefined);
  if (typeof x === "string") {
    const m = /^\s*([\d,]+)\s*[-–—]\s*([\d,]+)\s*$/.exec(x);
    return m ? rangeOf(people(m[1]), people(m[2])) : null;
  }
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (o.value !== undefined && typeof o.value !== "object") return staffIn(typeof o.value === "number" ? o.value : String(o.value));
  const lo = Number(o.minValue), hi = Number(o.maxValue);
  return rangeOf(lo, hi) ?? (lo > 1 && !(hi > 0) ? { n: lo, plus: true } : null);
}
/** "11 to 50": both ends as the page gives them. */
export const rangeOf = (lo: number, hi: number): Size | null => (lo > 0 && hi > lo ? { n: lo, to: hi } : lo > 0 && hi === lo ? { n: lo } : null);

/* ---------- a company, out of its pages ---------- */

const BANDS: [number, string][] = [[10, "1–10"], [50, "11–50"], [200, "51–200"], [500, "201–500"], [1_000, "501–1,000"], [Infinity, "1,001+"]];
const band = (n: number) => BANDS.find(([top]) => n <= top)![1];
/** The band a size on a page says, or null when it may be two ("45+", "about 50", "10 to 200"). "50 to 200" starts where the band below ends. */
export function bandOf(z: Size | undefined): string | null {
  if (!z || !(z.n >= 1)) return null;
  if (z.to) return band(z.n + 1) === band(z.to) ? band(z.to) : null;
  const lo = z.plus ? z.n + 1 : z.about ? z.n * 0.9 : z.n;
  const hi = z.plus ? z.n * 1.25 : z.about ? z.n * 1.1 : z.n;
  return band(lo) === band(hi) ? band(lo) : null;
}
/** One size out of several: a count beats a floor it agrees with ("140" and "35+"); two counts in two bands are none. */
export function oneSize(zs: readonly Size[]): Size | null {
  const exact = zs.filter((z) => !z.plus);
  const floors = zs.filter((z) => z.plus);
  if (exact.length) {
    const at = exact.map((z) => bandOf(z) ?? "?");
    if (new Set(at).size > 1 || floors.some((f) => f.n > (exact[0].to ?? exact[0].n) * 1.1)) return null;
    return exact[0];
  }
  if (!floors.length) return null;
  return new Set(floors.map((z) => bandOf(z) ?? "?")).size > 1 ? null : floors[0];
}
/** The year: what "founded" says when it says one year, else what "since" says when it says one. */
export function oneYear(ys: readonly { year: number; sure: boolean }[]): number | null {
  const sure = new Set(ys.filter((y) => y.sure).map((y) => y.year));
  if (sure.size) return sure.size === 1 ? [...sure][0] : null;
  const since = new Set(ys.map((y) => y.year));
  return since.size === 1 ? [...since][0] : null;
}
const STAGE = ["Angel", "Pre-seed", "Seed", "Bridge", "Series A", "Series B", "Series C", "Series D", "Series E", "Series F", "Series G", "Series H"];
/** The raise to show: the newest round by its date, else the latest by its letter, else the total. Two that cannot be told apart are none. */
export function oneRaise(rs: readonly Raise[]): Raise | null {
  const key = (r: Raise) => `${r.currency}${r.amount}`;
  const rounds = rs.filter((r) => !r.total);
  if (rounds.length) {
    const amounts = new Set(rounds.map(key));
    const best = (pick: Raise[]): Raise | null => (new Set(pick.map(key)).size === 1 ? pick.reduce((a, b) => ({ ...b, ...a, ...(a.round ?? b.round ? { round: a.round ?? b.round } : {}), ...(a.on ?? b.on ? { on: a.on ?? b.on } : {}) })) : null);
    if (amounts.size === 1) return best(rounds);
    if (rounds.every((r) => r.on)) {
      const last = rounds.map((r) => r.on!).sort().pop()!;
      return best(rounds.filter((r) => r.on === last));
    }
    if (rounds.every((r) => r.round)) {
      const last = Math.max(...rounds.map((r) => STAGE.indexOf(r.round!)));
      return best(rounds.filter((r) => STAGE.indexOf(r.round!) === last));
    }
    return null;
  }
  return new Set(rs.map(key)).size === 1 ? rs.reduce((a, b) => ({ ...b, ...a, ...(a.plus || b.plus ? { plus: true as const } : {}) })) : null;
}

export interface ReadAt {
  read: PageRead;
  url: string;
}
/** What the pages read together say, each fact with its page and the day. */
export function foldFacts(pages: readonly ReadAt[], at: string): SiteRead {
  const out: SiteRead = pages.length ? { seen: [...new Set(pages.map((p) => p.url))] } : {};
  const hq = headquarters(pages.map((p) => p.read.places));
  if (hq) out.place = { ...hq.place, how: hq.how, ...(hq.own ? { own: true as const } : {}), page: pages[hq.from].url, at };
  const from = <T>(pick: (r: PageRead) => T[], same: (x: T) => boolean): string => pages.find((p) => pick(p.read).some(same))!.url;
  const size = oneSize(pages.flatMap((p) => p.read.sizes));
  if (size && bandOf(size)) out.size = { n: size.n, ...(size.to ? { to: size.to } : {}), ...(size.plus ? { plus: true as const } : {}), page: from((r) => r.sizes, (z) => z.n === size.n), at };
  const year = oneYear(pages.flatMap((p) => p.read.founded));
  if (year) out.founded = { year, page: from((r) => r.founded, (y) => y.year === year), at };
  const raise = oneRaise(pages.flatMap((p) => p.read.raises));
  if (raise) out.raise = { ...raise, page: from((r) => r.raises, (x) => x.amount === raise.amount), at };
  return out;
}
export { ownObjects, typesOf };
