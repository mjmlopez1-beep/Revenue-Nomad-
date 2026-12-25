/**
 * Whose names are in an uploaded proposal: the client it was sent to, the member who wrote it, and
 * everyone else. The old client must never reach the next one, so names are not hunted for: every
 * capitalized word counts as a name unless it is an ordinary word, the member's own, or a product
 * everyone uses. What this file decides is whose a name is, from the signs a proposal gives: who it was
 * prepared for, who is greeted, who signs, whose address it carries, where it is said. Pure.
 */
import { inTime, words } from "./doc";
import type { Part } from "./kinds";
import type { Section } from "./sections";
import { isCamel, isDay, isFirstName, isPlace, isShort, isState, isStateName, isTool, isWide, isWord, wordish } from "./vocab";

export interface OwnNames {
  /** The member and their firm, as Merlin knows them: never taken for the client. */
  people: string[];
  firms: string[];
  /** The domain of their own address ("tranadvisory.example"): the file says how the firm is written. */
  sites?: string[];
}
/** The parts of a read file that names are looked for in. */
export interface NamesDoc {
  title: string;
  sections: Section[];
  /** Lines that stood at the top or foot of every page. */
  edges?: string[];
  file?: string;
}
/** The old client's names as someone found them who read the whole file (second.ts), each letter for letter as it stands there. */
export interface ReadNames {
  /** The company, every way it is written, the fullest first. */
  names: readonly string[];
  people: readonly string[];
  /** Their bank, suppliers, customers, sites and products. */
  others: readonly string[];
}
/** Short forms and grades any paper has: "Ref", "PS", "Type II", "Ad spend". Written like a name, and nobody's. */
export const SHORTHAND = "Type (?:I{1,3}|[12])|Refs?|Ads?|P\\.?S|N\\.?B|FYI|TBD|TBC|ASAP|EOD";
const SHORT_ONLY = new RegExp(`^(?:${SHORTHAND})\\.?(?:\\s+I(?:['’]\\p{Ll}+)?)?$`, "u");
/** "Cleo", "Carlo": letters like a CEO's, and a first name. */
const LIKE_CEO = /^C\p{Ll}{2,3}o$/u;
/** Can these words be someone's name at all? A role, a paper, a number or "the client" is no one's. */
export const canName = (text: string): boolean => {
  const T = toks(text);
  return T.length > 0 && T.length <= 9 && text.length <= 80 && !T.every((x) => says0(x) && !(LIKE_CEO.test(x.t) && !/^(?:Ciso|Chro)$/.test(x.t)));
};
/** Words with a capital in any contract, or for any seat: whoever lists one of them as a name is wrong. */
const NEVER = /^(?:clients?|customers?|company|consultants?|contractors?|providers?|vendors?|suppliers?|advis[eo]rs?|agency|firm|freelancer|operators?|part(?:y|ies)|agreements?|contracts?|proposals?|services?|deliverables?|work|products?|confidential|information|intellectual|property|fees?|payments?|invoices?|prices?|pricing|investment|terms?|termination|effective|dates?|days?|statements?|scope|sections?|exhibits?|schedules?|appendix|projects?|board|teams?|staff|people|management|managers?|leaders?|leadership|owners?|partners?|employees?|directors?|officers?|state|law|notices?|signatures?|plans?|phases?|steps?|weeks?|months?|quarters?|years?|goals?|results?|summary|overview|introduction|next|new|total|names?|titles?)$/i;
const ROLE_NOUN = /^(?:v?C[A-Z]{1,3}O|(?:ceo|coo|cfo|cto|cmo|cro|cio|cpo|ciso|chro)|[se]?vp|(?:co-?)?founder|owner|president|chair(?:man|woman|person)?|treasurer|controller|bookkeeper|accountant|director|manager|head|lead|leader|leadership|supervisor|administrator|admin|officer|executive|exec|coordinator|assistant|recruiter|board|team|staff|SDR|BDR|AE|CSM|TAM|PM|PMO|VA)s?$/;
const ROLE_OF = /^(?:revops|rev|ops|gtm|go-to-market|cx|ux|ui|qa|bi|seo|ppc|pr|sdr|bdr|ae|csm|l&d|dev|devops|bizops|finops|salesops|enablement|partnerships|analytics|communications|comms|chief|vice|managing|general|regional|senior|junior|deputy|interim|fractional|full-?time|part-?time|sales|marketing|finance|financial|accounting|people|hr|it|product|project|program|technology|technical|revenue|operations|operating|operational|office|account|customer|success|support|service|engineering|design|content|growth|data|brand|legal|security|commercial|department|team|board|business|hiring|human|resources|of|and|or|the|a|an|your|their|our|all|each|every)$/i;
/** The short words jobs are named with. */
const JOB_SHORT = /^(?:FP&A|P&L|R&D|M&A|L&D|RevOps|GTM|CX|UX|PR|SEO|(?:SDR|BDR|AE|CSM)s?)$/;
/**
 * "The owner", "your head of sales", "Department Heads": what someone does there. Every client has one, so it names nobody.
 * `any`: whatever everyday word stands before it, as in "Plant Controller". That is no name either, and may still tell of their trade.
 */
export const isRole = (text: string, any = false): boolean => {
  const T = text.replace(/['’‘ʼ]s\b/g, "").replace(/\b(?:FP&A|P&L|R&D|M&A)(?![\p{L}\d])/gu, "finance").split(/[\s,/&]+/).filter(Boolean);
  const noun = (t: string) => ROLE_NOUN.test(t) || (/^\p{Lu}?\p{Ll}+$|^VPs?$/u.test(t) && ROLE_NOUN.test(t.toLowerCase()));
  return T.length > 0 && T.length <= 9 && T.every((t) => noun(t) || ROLE_OF.test(t) || (any && isWord(t) && !/^acting$/i.test(t) && !isFirstName(t))) && (any ? noun(T.at(-1)!) : T.some(noun));
};
/**
 * A name someone wrote down who read the whole file. It may be made of everyday words only ("Summit" is a company, "Morning Board" is
 * what they work in), so long as it has its capitals and is no role, no paper and no word any contract has.
 */
const inCaps = (t: string) => /^\p{Lu}[\p{Lu}\d]+$/u.test(t);
export const canList = (text: string, lines: readonly string[] = []): boolean => {
  if (canName(text)) return true;
  const T = toks(text);
  // "Owner dashboard": only its first word is written large. In the middle of a sentence that capital makes it a name.
  // A short form in capitals ("QA dashboard") has them wherever it stands.
  const inside = !!T[0]?.cap && ((T.length > 1 && inCaps(T[0].t)) || lines.some((l) => [...l.matchAll(new RegExp(`(?<=[\\p{Ll}\\d,] )${esc(text)}(?![\\p{L}\\d])`, "gu"))].length > 0));
  if (!T.length || T.length > 6 || text.length > 60 || !T.every((x) => x.cap || LITTLE.test(x.t) || inside) || !T.some((x) => x.cap && (isWord(x.t) || (T.length > 1 && inCaps(x.t))))) return false;
  if (T.every((x) => NEVER.test(bare(x.t)) || LITTLE.test(x.t) || LEGAL.test(x.t) || SERVED.test(x.t) || isShort(x.t) || isState(x.t) || isDay(x.t) || ROLE_WORD.test(x.t) || SHORT_ONLY.test(x.t))) return false;
  return !TITLE.test(T.at(-1)!.t) && /\p{L}{3}/u.test(text.replace(new RegExp(ROLES, "giu"), " ").replace(new RegExp(PAPER, "gi"), " "));
};
/** A name standing in a line. */
export interface Hit {
  from: number;
  to: number;
  text: string;
}
/** Where a line stands, which says what may stay in it. */
export interface Where {
  /** Set like a heading, where any word may have a capital. */
  titled: boolean;
  /** Tells of the member's own past: the companies in it are theirs to name. */
  history: boolean;
  /** The words of a contract, where a state or a city is the law's. */
  legal: boolean;
}
export interface ClientNames {
  /** The client's company as the file writes it, or null when Merlin can't tell. */
  client: string | null;
  /** Every way the file writes the client's company, longest first. */
  companies: string[];
  /** The one person the proposal speaks to, every way they are written. */
  contact: string[];
  /** The client's other people. */
  people: string[];
  /** Whoever the member sends to do the work ("your Fractional Head of People, Renee Oduya"), when that is not the member. */
  sent?: string[];
  /** Of those, the ones who are surely people: a line about one of them can stay with a blank. The rest may be what the client works in. */
  real: Set<string>;
  /** Other names of the old client's story ("their bank"): only someone who read the file can tell. None without one. */
  others: string[];
  /** Of all of these, the ones that are plain words in this file too ("Will", "Grant"): only where they stand like a name. */
  plain: Set<string>;
  /** Emails, phones, sites and addresses that are not the member's own. */
  contacts: string[];
  /** The member's own, as the file writes them: these stay. */
  ownContacts: string[];
  /** Each of the client's people and companies once, by the fullest name the file gives. */
  persons: string[];
  firms: string[];
  /** Whoever wrote it, with their team, as the file names them. */
  own: OwnNames;
  /** The names said most, for "Who was this for?", when none is surely the client. */
  maybe: string[];
  sure: boolean;
  /** The firm that speaks as the maker of the paper, when Merlin did not know the member's own. */
  maker: string | null;
  /** The names in a line that are not the member's: they are taken out. */
  strange: (line: string, at: Where) => Hit[];
  /** Every name in a line but the member's own as Merlin knows it: what is still said once the rest is out. */
  said: (line: string, at: Where) => Hit[];
}

/* ---------- words in a line ---------- */

export interface Tok {
  t: string;
  from: number;
  to: number;
  cap: boolean;
  /** Opens a sentence, a cell or a line, where any word has a capital. */
  opens: boolean;
}
const TOKEN = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:(?:['’‘ʼ&-]|\.(?=[\p{L}\p{N}]))[\p{L}\p{M}\p{N}]+)*/gu;
const SHORTENED = /^(?:co|inc|ltd|corp|dr|mr|ms|mrs|mx|st|jr|sr|no|vs|prof|rev|hon|approx|est|dept)$/i;
export function toks(line: string): Tok[] {
  const out: Tok[] = [];
  let end = 0;
  for (const m of line.matchAll(TOKEN)) {
    const t = m[0];
    const from = m.index!;
    let to = from + t.length;
    if (line[to] === "." && (SHORTENED.test(t) || /^\p{Lu}$/u.test(t) || /^\p{L}(?:\.\p{L})+$/u.test(t))) to++;
    const gap = line.slice(end, from);
    const p = out.at(-1);
    const opens = !p || /[.!?:;|•·–—"“”()[\]>\n]/.test(gap) || (/^[\d.]+$/.test(p.t) && p.opens) || /^ - $/.test(gap);
    out.push({ t, from, to, cap: /^\p{Lu}/u.test(t) || /^\p{Ll}{1,2}\p{Lu}/u.test(t), opens });
    end = to;
  }
  return out;
}
const bare = (t: string) => t.replace(/['’‘ʼ]s?$/i, "").replace(/\.$/, "");
const low = (t: string) => bare(t).toLowerCase().replace(/[’‘ʼ]/g, "'");
export const escName = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’‘ʼ]/g, "['’‘ʼ]").replace(/\s+/g, "\\s+");
const esc = escName;
export const timesIn = (text: string, name: string): number => (text.match(new RegExp(`(?<![\\p{L}\\d])${esc(name)}(?![\\p{L}\\d])`, "giu")) ?? []).length;

const LEGAL = /^(?:inc|llc|llp|l\.l\.c|ltd|limited|corp|corporation|co|company|plc|pllc|pbc|lp|gmbh|pty|p\.c|pc)\.?$/i;
const HONOR = /^(?:dr|mr|ms|mrs|mx|prof|rev|hon)\.?$/i;
/** Small words that carry a capital now and then without being anyone's name. */
const LITTLE = /^(?:i|a|an|the|and|or|of|to|for|in|on|at|by|we|you|it|he|she|they|our|your|my|this|that|these|those|if|when|as|but|so|no|yes|not|all|any|each|both|is|are|be|do|did|has|have|had|was|were|will|may|can|let|me|us|per|via|than|then|there|here|what|who|how|why|where|which|although|though|because|while|once|until|after|before|since|during|from|into|with|without|within|under|over|about|also|only|just|even|unless|whether|whereas|hi|hello|dear|thanks|please)$/i;
/** What a letter opens and closes with, never part of the name beside it. */
const GREET = /^(?:hi|hello|hey|dear|cheers|thanks|regards|sincerely|warmly|best|yours|respectfully|kindly|morning)$/i;
/** Before a person in the middle of a line: "an hour with Will", "a call w/ Grant". */
const TO_FOLK = /(?:\bw\/|@|\b(?:with|and|ask|tell|meet|see|call|show|give|send|to|from|for|by|between|cc|about|like|let|help|sit with))\s*$/i;
/** "I'm", "we'll", "don't": never part of a name. */
const JOINED = /^\p{L}+['’‘ʼ](?:m|ll|d|ve|re|t)$/iu;
const setOf = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
/** Ordinary words that end a company's name. */
const FIRMISH = setOf("academy advisors advisory agency alliance associates association authority bank bio brands builders cafe capital care center centers centre church clinic clinics club collective college commerce consulting council county creative dental department design designs digital district energy engineering enterprises financial finance foods foundation freight fund games goods group health healthcare holdings homes hospital hotels industries insurance interactive international kitchen lab labs learning logistics management manufacturing market markets media medical ministries motors network networks partners partnership payroll pharma pharmacy pictures platform practice press products properties realty research resources restaurants robotics school schools science sciences security services shop society software solutions sports storage store stores studio studios supply surgical systems tech technologies technology therapeutics trust university ventures wellness works");
const PUBLIC_OF = /^(?:city|town|village|county|borough|township|parish|university|bank|port|state|diocese|church|college|school|academy|museum)$/i;
/** Words with a capital that name a role, a paper or a part of it, never a company. */
const GENERIC = setOf("account accountant accounting accounts act action addendum additional administrator adviser advisor advisory agenda agreement ai all analysis analytics annual appendix approach area article assessment assistant associate assumptions attachment audit author authorized average back background balance base benefits bill billing billings board book books brand briefing budget build business buyer calendar call campaign capital case cash certificate certified chair chairman channel charter check checklist chief claims client clients close closing coach code commission committee communications community company compliance conditions confidential consultant consultants consulting content contents contract contractor control controller controls copy corporate cost costs counsel cover creative credit culture current customer customers dashboard data date day days deal debt deck deep deliverable deliverables delivery demand department deputy design development digital direct director disclosure discovery dive document draft due effective email employee employees engagement engineer engineering entity estimated evidence executive exhibit expenses external fee fees field file final finance financial firm first fiscal five flow forecast founder four fractional friday front fund funding general generation goal goals governance growth guide half handbook head health hire hiring home hour hourly hours human ideal implementation income individual information initial insurance intellectual interim internal investment invoice invoices issue item items key kickoff kit labor launch law laws lead leader leaders leadership ledger legal level license list loan local location manager managers management manual market marketing master material materials measure meeting meetings member members metrics milestone minutes model monday month monthly months month-end morning mutual net new next north note notes notice number numbers objective objectives office officer officers on onboarding one operating operations operator option options organization other our outcome outcomes outreach outsourced overview owner page pages paper part partner partners partnership parties party path payable payment payments payroll people performance period personnel phase phone pipeline plan planning playbook policy position practice president price pricing principal priorities priority privacy process procurement product products professional profile profit program project projects property proposal provider public purchase purpose quality quarter quarterly question questions rate rates receivable recommendations record records recruiter recruiting reference references regulations rep reporting report reports representative request research resource resources response responsibilities results retainer retention revenue review reviews risk risks road roadmap role room rule rules safety sales schedule school scope score scorecard second section sections security senior series service services session sheet signature small social software solution sponsor sprint staff stage stages standard standards start statement status step steps strategic strategy subject success summary supervisor supplier support survey system systems table task tasks tax team teams technical technology template term termination terms test third thursday time timeline title tool tools top total track training transfer transition treasurer tuesday two under update updates user users vendor vendors version vice view virtual visit week weekly weeks welcome wednesday work worker workers working workshop workstream workstreams writer year yearly years your zero");
const SERVED = /^(?:managed|outsourced|integrated|professional|dedicated|certified|licensed|bundled|general|virtual|fractional|interim|part-time|full-time|on-demand)$/i;
/** The seat a proposal like this one offers, and how a paper says who holds it. */
const SEAT = /\b(?:fractional|interim|outsourced|virtual|part[- ]time|acting)\s+\p{L}/iu;
const SEAT_NAMED = "(?:fractional|interim|outsourced|virtual|part[- ]time|acting)\\s+(?:[\\p{L}&-]+\\s+){0,4}?[\\p{L}&-]+";
const SEAT_BEFORE = new RegExp(`\\b${SEAT_NAMED}\\s*(?:\\(|,|:|–|—|-|\\|)?\\s*(?:(?:is|will be|would be|today is|starts as)\\s+)?$`, "iu");
const SEAT_AFTER = new RegExp(`^(?:['’‘ʼ]s)?\\s*(?:,|\\(|–|—|-|\\||\\bas\\b|\\bis\\b|\\bwill be\\b|\\b(?:serves?|acts?|works?|joins|steps in|starts) as\\b|\\b(?:will|would) (?:serve|act|work|join|step in|start) as\\b)\\s*(?:(?:your|the|an?|our|(?:\\S+\\s+){0,3}?\\S*['’‘ʼ]s)\\s+)?${SEAT_NAMED}`, "iu");
/** Whether a name between these two pieces of a line holds the seat on offer. */
export const seated = (before: string, after: string): boolean => SEAT_BEFORE.test(before.slice(-90)) || SEAT_AFTER.test(after.slice(0, 110));
const generic = (t: string) => SERVED.test(t) || GENERIC.has(low(t)) || GENERIC.has(low(t).replace(/s$/, "")) || low(t).split("-").every((p) => GENERIC.has(p));
/** What a title says of the paper itself: taken away, what is left is who it was for. */
const PAPER = "\\b(?:statement|scope) of work\\b|\\b(?:sow|msa|rfp|v\\d+(?:\\.\\d+)?|final|signed|draft|copy|proposal|agreement|contract|partnership|outline|letter|engagement|retainer|services?|plan|roadmap|deck|presentation|quote|estimate|overview|pitch|response|template|updated?|revised|version|prepared|submitted|presented|confidential)\\b";
const ROLES = "\\b(?:(?:fractional|interim|outsourced|virtual|part[- ]time|on[- ]demand|embedded)\\s+)?(?:(?:chief\\s+(?:\\p{L}+\\s+){1,3}?officer)|(?:head|vp|vice president|director)\\s+of\\s+(?:\\p{L}+(?:\\s+(?:&|and)\\s+\\p{L}+)?)|v?c[a-z]{1,3}o\\b|(?:sales|marketing|finance|people|product|technology|revenue|operations|hr|human resources|security|customer success|design|content|growth|brand|engineering|data)\\s+(?:leadership|leader|director|manager|lead|partner|support|help|advisor)|controller|leader(?:ship)?|recruit(?:er|ing)|bookkeep(?:er|ing)|revops|rev ops)\\b";
export const TITLE = /\b(?:CEO|CFO|COO|CTO|CRO|CMO|CPO|CIO|CISO|CHRO|chief|founder|cofounder|co-founder|president|partner|principal|owner|director|manager|administrator|officer|controller|superintendent|clerk|mayor|head of|vp|vice president|chair|treasurer|counsel|lead)\b/i;

export const EMAIL = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
export const PHONE = /(?<![\d$.,/-])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]{1,2}\d{3}[\s.-]\d{4}(?![\d-])/g;
export const SITE = /\b(?:https?:\/\/|www\.)[^\s|,;)\]]+|\b(?:[a-z0-9-]{2,}\.)+(?:com|org|net|io|co|ai|gov|edu|us|biz|info|health|app|dev|example)\b(?:\/[^\s|,;)\]]*)?/gi;
export const STREET = /\b\d{1,6}\s+(?:[NSEW]\.?\s+)?(?:[\p{Lu}][\p{L}'’.]+\s+){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct|Place|Pl|Parkway|Pkwy|Highway|Hwy|Circle|Suite|Square|Terrace|Trail)\b\.?(?:,?\s*(?:Suite|Ste|Unit|Studio|Floor|#)\.?\s*[\w-]+)?(?:[,\s|]+[\p{Lu}][\p{L}\s]{2,24},?\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?)?/gu;
/** "Canal Road", "14 Quarry Lane": where, never who. */
const ROAD = /\b(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Boulevard|Blvd|Parkway|Pkwy|Highway|Hwy|Terrace|Crescent|Quay|Wharf|Mews|Turnpike|Alley|Square)\.?$/;
/** The rest of an address: "Bingley BD16 4XR", "Wooster, OH 44691". */
const POSTAL = /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b|\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/;
/** What someone does, written before who or where: "Managing Director Birchwell Foods Ltd". */
const DOES_FOR = /^(?:(?:managing|finance|financial|sales|marketing|operations|commercial|technical|executive|creative|general|senior|deputy|group|regional|vice|founding|chief|co-?)\s+){0,3}(?:directors?|managers?|presidents?|partners?|officers?|owners?|founders?|chair(?:man|woman|person)?|principal|CEO|CFO|COO|CTO|CMO|CRO|CPO|MD)(?:\s+(?:and|&)\s+(?:co-?)?(?:owner|founder|partner|director|president|CEO))?\s+(?=\p{Lu})/iu;
const CITYLINE = /\b[\p{Lu}][\p{L}.' ]{2,24},?\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/gu;
const siteLike = (s: string) => new RegExp(SITE.source, "i").test(s);

/* ---------- the reading ---------- */

type Kind = "word" | "both" | "tool" | "short" | "day" | "wide" | "first" | "place" | "name";
const strong = (k: Kind) => k === "name" || k === "first";
/**
 * The client in a handle, a path or a tag: "larkfield/api", "#ops-larkfield", "Larkfield_v3". Of an ordinary word ("Harbor") only where
 * a sign or a number stands beside it, never in plain writing.
 */
function within(names: string[], all: string): string[] {
  const flat = (x: string) => x.toLowerCase().replace(/[^\p{L}\d]/gu, "");
  const cores = [...new Set(names.map(flat))].filter((c) => c.length >= 5);
  const rare = cores.filter((c) => !isWord(c) && !isFirstName(c) && !isPlace(c) && !GENERIC.has(c));
  const out = new Set<string>();
  for (const m of all.matchAll(/[^\s|,;:()[\]"“”<>]+/gu)) {
    const x = m[0].replace(/^[^\p{L}\d#@]+|[^\p{L}\d]+$/gu, "").replace(/['’‘ʼ]s?$/, "");
    if (x.length > 80 || new RegExp(EMAIL.source).test(x) || siteLike(x)) continue;
    // Whole, or at an end of one of its pieces: never "allen" in "challenge".
    const bits = [flat(x), ...x.split(/[^\p{L}\d]+/u).map(flat)];
    const has = (c: string) => bits.some((b) => b.startsWith(c) || b.endsWith(c));
    if (rare.some(has) || (/[/_#@\d]/.test(x) && cores.some(has))) out.add(x);
  }
  return [...out];
}
/** Every line of a file, with where it stands. */
interface Row {
  text: string;
  titled: boolean;
  part: Part;
  front: boolean;
  sec: number;
}
interface Who {
  key: string;
  forms: Map<string, number>;
  client: number;
  mine: number;
  person: number;
  firm: number;
  zones: Map<Part, number>;
  /** The file says outright whose name it is. */
  told: boolean;
  /** Said to be the client in so many words ("Prepared for", "Dear", "the Client"), not only named in a title. */
  direct?: boolean;
  soft: boolean;
  /** Its own words settle it: "Birchwell Inc.", or "Dr. Vera Tran". */
  sort?: "firm" | "person" | "place";
}

/** A line set like a heading: most of its longer words have a capital. */
export function isTitled(text: string): boolean {
  const T = toks(text);
  // "This is between Tran Advisory and Larkfield Energy.": a sentence, however many names stand in it.
  if (T.length >= 5 && /[.;]$/.test(text.trim()) && /\s(?:is|are|was|will|has|have|shall|may|can|between|belongs?|agrees?|pays?|owns?)\s/.test(text)) return false;
  const w = T.filter((x) => bare(x.t).length >= 4 && !/^\d/.test(x.t));
  return w.length < 2 ? w.length === 1 && T.length <= 2 : w.filter((x) => x.cap).length / w.length >= 0.7 && T.length <= 16;
}

const CLIENT_ZONES = new Set<Part>(["cover", "letter", "heard", "outcomes", "needs", "next", "sign"]);
const TO = new RegExp(`\\b(?:prepared|presented|submitted|created|written|designed|built|proposed|proposal|sow|statement of work|scope of work|agreement|plan|outline|services?|engagement|partnership|program|roadmap|leadership|support|retainer|cfo|coo|cro|cmo|cto|cpo|chro|ciso)\\s+(?:exclusively\\s+|especially\\s+)?(?:for|to)\\s*:?\\s+(?:the\\s+)?(?=[\\p{Lu}\\d])`, "giu");
const LABEL = /^(?:(?:the\s+)?(?:client|customer|company|organi[sz]ation|recipient|account)(?:\s+(?:name|company|information|legal name))?|prepared (?:for|to)|proposal (?:for|to)|submitted to|presented to|attention|attn|to|for|bill to)\s*:?\s*$/i;
const LABELED = /^(?:(?:the\s+)?(?:client|customer|company|organi[sz]ation|recipient|account)(?:\s+(?:name|company|legal name))?|prepared (?:for|to)|proposal (?:for|to)|submitted to|presented to|attention|attn|to|for|bill to)\s*[:|]\s*(\S.*)$/i;
const BY_LABEL = /^(?:(?:the\s+)?(?:consultant|contractor|provider|service provider|vendor|advisor|adviser|agency|firm)(?:\s+(?:name|company|legal name))?|(?:prepared|submitted|presented|written|created) by|from|by|author)\s*:?\s*$/i;
const BY = /\b(?:prepared|submitted|presented|written|created|proposed|designed|authored)\s+by\s*:?\s*|^(?:from|by|author|consultant|contractor|provider|vendor|advisor|adviser)\s*[:|]\s*/gi;
const MY_SIDE = /^(?:consultant|contractor|provider|service provider|advisor|adviser|vendor|supplier|agency|firm|freelancer|operator|fractional \p{L}+)$/iu;
const THEIR_SIDE = /^(?:client|customer|company|city|town|village|school|district|county|organization|employer|buyer|board)$/i;

/** What a letter stands after when it is a mark, not a first name: "Exhibit A". */
const MARKED = /^(?:exhibit|appendix|schedule|attachment|annex|section|part|option|phase|plan|class|step|track|group|team|level|tier|stage|item|series|grade|type|vitamin)$/i;
/** Words that open the next thing said, never a last name: "Renee" then "Every fuel bill". */
const AFTER = /^(?:every|each|one|two|three|four|five|six|seven|eight|nine|ten|once|twice|week|weeks|month|months|day|days|phase|step|new|next|first|second|third|last|then|also|more|most|less|some|many|few|other|another|same|such|both|own|our|your|their|his|her|its)$/i;
/** How a place's name begins: "San Diego", "Puerto Rico", "Fort Wayne". */
const PLACE_OPENS = /^(?:san|santa|santo|st|saint|fort|ft|new|los|las|el|puerto|port|mount|mt|lake|costa|sri|sierra|buenos|rio|hong|abu|cape|baton|north|south|east|west)\.?$/i;
const PUBLIC_MAIL = /^(?:gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|mac|aol|proton|protonmail|pm|gmx|zoho|fastmail|hey|comcast|verizon|att|example)$/i;
/** A number in words that a name can begin with. */
const COUNTED = /^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|first|second|third)$/i;
const STOP = /^(?:prepared|presented|submitted|created|written|date|dated|by|from|version|valid|attention|attn|re|contact|email|phone|tel|fax|proposal|sow|rfp|effective|signature|signed|continued)$/i;
const ROLE_WORD = /^(?:v?C[A-Z]{1,3}O|VP|SVP|EVP|HR|IT|fractional|interim|outsourced|virtual)$/i;
const MAKER = /^(?:['’‘ʼ]s?)?(?:\s+(?:staff|team|consultants?|experts?|specialists?|professionals|advis[eo]rs))?\s+(?:(?:is|are) (?:proud|pleased|excited|committed|uniquely|happy|well|also happy)|(?:will|shall|can|would) (?:also |then |work |be )?(?:provide|perform|deliver|assist|help|support|prepare|conduct|review|facilitate|ensure|coordinate|manage|handle|process|submit|assign|bill|invoice|with)|provides?|offers?|specializ\w+|delivers?|assists?|proposes?|recommends?|charges?|has (?:over|more than|been (?:providing|serving|helping|working)|worked with|helped|served|extensive|deep)|was founded|serves? (?:over|more than|clients))\b/i;
const SITE_WORD = /\.(?:com|org|net|io|co|ai|gov|edu|us|biz|info|app|dev|example)$/i;
function leadName(raw: string): string {
  const s = raw.replace(/^[\s"“'(\[:,–—-]+/, "").replace(/^the\s+(?=\p{Lu})/iu, "").replace(/^(?:CPA|MBA|PhD|JD|CFA|CISSP|PMP|SHRM-\w+|PHR|SPHR)\s+(?=\p{Lu})/u, "");
  const T = toks(s);
  if (!T.length || T[0].from > 2) return "";
  let last = -1;
  for (let i = 0; i < T.length && i < 9; i++) {
    const n = T[i];
    const gap = i ? s.slice(T[i - 1].to, n.from) : "";
    if (i && /[|\n;:()[\]"“”•·]|\s[–—-]+\s|[.!?]\s/.test(gap)) break;
    if (i && gap.includes(",") && !LEGAL.test(n.t)) break;
    if (i && last >= 0 && (STOP.test(n.t) || ROLE_WORD.test(n.t))) break;
    if (SITE_WORD.test(n.t)) break;
    // "City of Norwood and City of Larkfield" are two.
    if (n.t === "and" && (!T[i + 1]?.cap || PUBLIC_OF.test(T[i + 1].t))) break;
    if (/^\d/.test(n.t) ? i === 0 && !!T[1]?.cap && !isDay(T[1].t) : n.cap && !isDay(n.t)) last = i;
    else if (/^(?:of|the|de|la|le|van|von|der|del|di|and)$/.test(n.t) && last >= 0) continue;
    else if (i === 0 && !/^\d/.test(n.t) && !LITTLE.test(n.t) && !isWord(n.t)) last = i;
    else break;
  }
  if (last < 0) return "";
  const out = s.slice(T[0].from, T[last].to).trim();
  return out.length > 70 || toks(out).every(says0) ? "" : out;
}
/** A word that names no one: a role, a paper, a number, a short form. */
const says0 = (x: Tok) => generic(x.t) || JOINED.test(x.t) || LEGAL.test(x.t) || /^\d/.test(x.t) || LITTLE.test(x.t) || isShort(x.t) || isState(x.t) || isDay(x.t) || ROLE_WORD.test(x.t);
/** "Marcus's CFO": a role or a paper, which says nothing of whose it is. */
/** "plan", "report", "call": what any proposal speaks of. */
export const everyday = (t: string): boolean => generic(t) || LITTLE.test(t);
export const plainRole = (t: string): boolean => generic(t) || ROLE_WORD.test(t) || LITTLE.test(t) || isTool(t);
/** What a title is about once the paper, the role, the date and the member are taken away ("Tran Advisory SOW - Larkfield Fractional COO (March 2026)"). */
function residue(raw: string, own: string[]): string[] {
  let s = ` ${raw.replace(/\.(?:pdf|docx?|pptx?|md|txt)$/i, "").replace(/_/g, " ").replace(/\b(?:no|nr|number|num|rev|ver|v)\b\.?\s*#?\d+(?:\.\d+)*|#\s?\d+/gi, " | ")} `;
  s = s.replace(/\([^)]*\)|\[[^\]]*\]/g, " | ").replace(/['’‘ʼ]s\b/g, "");
  for (const o of own) s = s.replace(new RegExp(`(?<![\\p{L}\\d])${esc(o)}(?![\\p{L}\\d])`, "giu"), " | ");
  s = s.replace(new RegExp(ROLES, "giu"), " | ").replace(new RegExp(PAPER, "gi"), " | ").replace(/\b(?:fractional|interim|outsourced|virtual)\b/gi, " | ");
  return s
    .split(/\s*[|:·•,;]\s*|\s+[–—-]+\s+|\s+[x×+]\s+|\b(?:for|to|by|with|from|at|and)\b(?=\s)/i)
    .map((p) => {
      const T = toks(p).filter((x) => !isDay(x.t) && !/^(?:19|20)\d\d$/.test(x.t));
      while (T.length && (/^(?:the|a|an|of|in|on|our|your|my)$/i.test(T[0].t) || (generic(T[0].t) && T.length === 1))) T.shift();
      const start = T.findIndex((x) => x.cap || (/^\d/.test(x.t) && T.length > 1));
      return start < 0 ? "" : p.slice(T[start].from, T.at(-1)!.to).trim();
    })
    .filter((p) => p.length >= 2 && p.length <= 60 && toks(p).length <= 7 && !toks(p).every(says0));
}

const BEFORE_PAPER = /^\s*(?:the\s+)?(\p{Lu}.{2,48}?)(?:['’‘ʼ]s)?\s+(?:SOW|statement of work|scope of work|proposal|agreement|engagement letter)\b\s*(?:[-–—:|,]|for\b|to\b)\s*(.{3,})$/iu;
/** What the one who does the work does, and what is said of the one it is done for. */
const DOES = /^\s+(?:will (?:show|find|bring|deliver|write|place|swap|replace|support|assist|help|run|lead|build|prepare|conduct|perform|coach|train|send|introduce|manage|handle|set up|design|draft|work|invoice|bill)|(?:does not|doesn['’]t) (?:pay|cover|provide|include|write|do)|can (?:help|also|bring|find|support|assist|add)|brings?|finds?|places?|swaps?|offers?|delivers?|recommends?|proposes?|specializ\w+|charges?|invoices?|bills?|looks after|stands behind|replaces|guarantees|sends (?:another|a|an|the)|writes|provides (?:a|an|the|one|two|three))\b/i;
const IS_DONE_FOR = /^(?:['’‘ʼ]s?\b|\s+(?:has|have|had|is|sells|makes|wants|needs|picks|chooses|gets|receives|owns|approves|signs|pays|gives|hired|grew|runs|keeps|may|can (?:end|stop|leave|cancel|pick|use|choose)|will (?:pay|give|provide|review|approve|pick|choose|select|own|name|keep|receive|get|hire))\b)/i;
function doing(all: string, name: string): number {
  let n = 0;
  for (const m of all.matchAll(new RegExp(`(?<![\\p{L}\\d])${esc(name)}(?![\\p{L}\\d])`, "giu"))) {
    const after = all.slice(m.index! + m[0].length, m.index! + m[0].length + 60);
    if (DOES.test(after)) n++;
    else if (IS_DONE_FOR.test(after) || /\b(?:for|at|with|to|joins?|inside|into|within|from|on behalf of)\s+(?:the\s+)?$/i.test(all.slice(Math.max(0, m.index! - 30), m.index!))) n--;
  }
  return n;
}

/** The names in a file, sorted into the client's, the writer's and the rest. `client` is the member's own answer to "Who was this for?". `read` adds to what the rules find, and takes nothing away. */
export function namesIn(doc: NamesDoc, parts: Part[], own: OwnNames = { people: [], firms: [] }, client?: string | null, read?: ReadNames): ClientNames {
  const rows: Row[] = [];
  const title = doc.title.trim();
  if (title) rows.push({ text: title, titled: true, part: "cover", front: true, sec: -1 });
  // A Word file that Word itself never saved marks no pages: then everything stands on page one, and only its start is the front.
  const unpaged = doc.sections.length > 4 && doc.sections.every((s) => s.page <= 1);
  doc.sections.forEach((s, i) => {
    const front = i < 2 || (!unpaged && s.page <= 1);
    if (s.label) rows.push({ text: s.label, titled: true, part: parts[i], front, sec: i });
    if (s.title) rows.push({ text: s.title, titled: isTitled(s.title), part: parts[i], front, sec: i });
    for (const l of s.body.split("\n")) if (l.trim()) rows.push({ text: l.replace(/^(?:## |- )/, ""), titled: l.startsWith("## ") || isTitled(l), part: parts[i], front, sec: i });
  });
  const edges: Row[] = (doc.edges ?? []).map((t) => ({ text: t, titled: true, part: "cover", front: true, sec: -2 }));
  const every = [...rows, ...edges];
  const all = every.map((r) => r.text).join("\n");

  // What this file writes in small letters is an ordinary word here, unless something says it is a name.
  const small = new Set<string>();
  for (const m of all.matchAll(/(?<![\p{L}\d@./#_:-])\p{Ll}[\p{L}'’-]*(?![\p{L}\d]|[.@/_:-]\p{L})/gu)) small.add(low(m[0]));
  // "Weekly Business Review (WBR)" explains itself. "Kestrel Bio Holdings (KBH)" is a name.
  const explained = new Set<string>();
  for (const m of all.matchAll(/(?<![\p{L}-])((?:[\p{L}-]{1,40}[\s/&]{1,3}){2,6})\(([\p{Lu}]{2,6})s?\)/gu)) {
    const w = words(m[1].replace(/[/&]/g, " ")).slice(-m[2].length);
    if (w.length === m[2].length && w.every((x, i) => x[0].toUpperCase() === m[2][i] && isWord(x))) explained.add(m[2].toLowerCase());
  }
  /** Words something in the file says are names, though they look ordinary or are written small. */
  const named = new Set<string>();
  const kind = (t: string): Kind => {
    if (JOINED.test(t)) return "word";
    const b = bare(t);
    const l = low(t);
    if (!b) return "word";
    if (named.has(l)) return "name";
    if (/^\p{N}/u.test(b)) return /^\d+\p{Lu}\p{Ll}{2,}/u.test(b) && !isWord(b.replace(/^\d+/, "")) ? "name" : "word";
    // "D2", "V1", "Q3", "W-9": a draft's mark, a quarter, a form.
    if (/^\p{L}$/u.test(b) || /^(?:II|III|IV|VI|VII|VIII|IX|XI|XII)$/.test(b) || /^\p{L}{1,2}-?\d{1,4}$/u.test(b)) return "word";
    if ((isShort(b) && b === b.toUpperCase()) || isState(b)) return "short";
    if (isDay(b)) return "day";
    if (isWide(b)) return "wide";
    if (isTool(b)) return "tool";
    if (/^v?C[A-Z]{1,3}Os?$/.test(b)) return "short";
    if (isCamel(b)) return "name";
    if (isWord(b) || GENERIC.has(l)) return isFirstName(b) ? "both" : "word";
    if (/^\p{Lu}+s$/u.test(b) && isShort(b.slice(0, -1))) return "short";
    if (isFirstName(b)) return "first";
    if (explained.has(l)) return "word";
    if (small.has(l) && !/^\p{Lu}{2,}$/u.test(b)) return "word";
    if (b.length > 3 && isPlace(b)) return "place";
    return "name";
  };
  /** Unknown words seen with a capital in the middle of a sentence: names for sure, whatever their ending. */
  const mid = new Set<string>();
  for (const r of rows) if (!r.titled) for (const x of toks(r.text)) if (x.cap && !x.opens && strong(kind(x.t))) mid.add(low(x.t));
  const nameAt = (x: Tok, titled: boolean): boolean => {
    if (GREET.test(x.t)) return false;
    if (!x.cap) return named.has(low(x.t));
    const k = kind(x.t);
    if (k === "first") return true;
    if (k !== "name") return false;
    return !((x.opens || titled) && !named.has(low(x.t)) && !mid.has(low(x.t)) && !(isCamel(x.t) && !/^\p{Lu}+s$/u.test(bare(x.t))) && wordish(x.t));
  };

  type Found = Hit & { toks: Tok[]; person: boolean };
  /** Every name in a line, whole: "Dr. Dana Whitfield-Bell", "Norwood Dental Group, LLC". */
  function hits(text: string, titled: boolean): Found[] {
    inTime();
    const T = toks(text);
    const out: Found[] = [];
    const gap = (k: number) => text.slice(T[k].to, T[k + 1]?.from ?? T[k].to);
    const near = (k: number) => /^[ \u00a0]$/.test(gap(k));
    const lone = (x: Tok) => /^\p{Lu}\.?$/u.test(text.slice(x.from, x.to)) && x.t !== "I" && x.t !== "A";
    // No name has more than ten words: a longer row of capitals is a list, or a file made to keep the server busy.
    const LONG = 9;
    for (let i = 0; i < T.length; i++) {
      if (!nameAt(T[i], titled) || SITE_WORD.test(T[i].t)) continue;
      let a = i;
      let b = i;
      while (a > 0 && b - a < LONG && near(a - 1)) {
        const p = T[a - 1];
        // "(Grant Oduya, Will Tran)": a first name that is a plain word too, before a last name that is nothing else.
        if (HONOR.test(p.t) || (p.cap && isFirstName(p.t) && a === i && !isFirstName(T[a].t) && !isCamel(T[a].t)) || (lone(p) && !(a > 1 && near(a - 2) && MARKED.test(T[a - 2].t)) && !generic(T[a].t))) a--;
        else if (p.t === "of" && a > 1 && near(a - 2) && PUBLIC_OF.test(T[a - 2].t) && T[a - 2].cap) a -= 2;
        else if (p.cap && !p.opens && !titled && !generic(p.t) && ["word", "both", "wide", "place"].includes(kind(p.t)) && !LITTLE.test(p.t)) a--;
        else if (/^\d+$/.test(p.t) && p.opens) a--;
        else break;
      }
      while (b + 1 < T.length && b - a < LONG && !/['’‘ʼ]s$/.test(T[b].t)) {
        const n = T[b + 1];
        const g = gap(b);
        const next = /^[ \u00a0]$/.test(g) && n.cap;
        if (/^,? ?$/.test(g) && LEGAL.test(n.t) && (n.cap || g.includes(","))) b++;
        else if (/^ & $/.test(g) && n.cap && !generic(n.t)) b++;
        else if (next && (nameAt(n, titled) || FIRMISH.has(low(n.t)) || kind(n.t) === "place")) b++;
        else if (next && !generic(n.t) && !AFTER.test(n.t) && ["word", "both"].includes(kind(n.t)) && (!titled || (isFirstName(T[b].t) && b === i && !T[b + 2]?.cap))) b++;
        else if (next && lone(n) && T[b + 2] && nameAt(T[b + 2], titled)) b++;
        else break;
      }
      const part = T.slice(a, b + 1);
      out.push({ from: T[a].from, to: T[b].to, text: text.slice(T[a].from, T[b].to), toks: part, person: personLike(part) });
      i = b;
    }
    return out;
  }
  /** Plain words that end like a company's name: "6 Corner Agency", "Bright Table Studio". */
  function firmish(T: Tok[]): boolean {
    const w = T.filter((x) => !LEGAL.test(x.t));
    return w.length >= 2 && w.at(-1)!.cap && FIRMISH.has(low(w.at(-1)!.t)) && w.slice(0, -1).some((x) => x.cap && !generic(x.t) && !FIRMISH.has(low(x.t)) && !LITTLE.test(x.t) && !isWide(x.t) && !isDay(x.t));
  }
  /** A city or a country: it goes out of the words, and is no one's name. */
  function placeLike(T: Tok[], text: string): boolean {
    if (T.some((x, i) => LEGAL.test(x.t) || (i > 0 && FIRMISH.has(low(x.t))))) return false;
    return isPlace(text) || isStateName(text) || (T.length >= 2 && T.length <= 3 && PLACE_OPENS.test(T[0].t) && !(T.length === 2 && isFirstName(T[1].t) && isFirstName(T[0].t)));
  }
  function personLike(part: Tok[]): boolean {
    if (!part.length || (part.length >= 2 && PLACE_OPENS.test(part[0].t) && !isFirstName(part[0].t))) return false;
    if (part.some((x, i) => LEGAL.test(x.t) || (i > 0 && FIRMISH.has(low(x.t))) || isCamel(bare(x.t)) || /^\d/.test(x.t))) return part.length > 1 && HONOR.test(part[0].t);
    if (HONOR.test(part[0].t) || isFirstName(part[0].t)) return part.length <= 4;
    return /^\p{Lu}\.?$/u.test(part[0].t) && part.length === 2;
  }

  /* ----- whose ----- */
  const book = new Map<string, Who>();
  const surname = new Map<string, string>();
  const keyOf = (text: string): string => {
    const T = toks(text).filter((x) => !LEGAL.test(x.t) && !HONOR.test(x.t) && !/^\p{Lu}\.?$/u.test(bare(x.t)) && !/^(?:the|of|and)$/i.test(x.t));
    const h = T.find((x) => strong(kind(x.t)));
    if (h) return T.length === 1 && !isFirstName(h.t) && surname.has(low(h.t)) ? surname.get(low(h.t))! : low(h.t);
    return T.map((x) => low(x.t)).join(" ");
  };
  const tidyName = (text: string) => {
    const t = text.replace(/['’‘ʼ]s$/, "").trim();
    return /\b(?:inc|co|corp|ltd|jr|sr)\.$/i.test(t) ? t : t.replace(/[\s,.;:]+$/, "");
  };
  const put = (text: string, add: Partial<Pick<Who, "client" | "mine" | "person" | "firm" | "told" | "direct">>, zone?: Part): Who | null => {
    const clean = tidyName(text);
    const key = keyOf(clean);
    if (!key || key.length < 2) return null;
    let w = book.get(key);
    if (!w) {
      const soft = !toks(clean).some((x) => strong(kind(x.t)));
      // "Juniper Field" and "Juniper Field Studio" are one company.
      const kin = soft ? [...book.values()].find((x) => x.soft && (x.key.startsWith(`${key} `) || key.startsWith(`${x.key} `) || (key.includes(" ") && x.key.endsWith(` ${key}`)) || (x.key.includes(" ") && key.endsWith(` ${x.key}`)))) : undefined;
      w = kin ?? { key, forms: new Map(), client: 0, mine: 0, person: 0, firm: 0, zones: new Map(), told: false, soft };
      if (!kin) book.set(key, w);
    }
    w.forms.set(clean, (w.forms.get(clean) ?? 0) + 1);
    const T0 = toks(clean);
    if (T0.some((x, i) => LEGAL.test(x.t) || (i > 0 && FIRMISH.has(low(x.t))) || isCamel(bare(x.t)) || /^\d/.test(x.t)) || /\s&\s/.test(clean)) w.sort = "firm";
    else if (!w.sort && placeLike(T0, clean)) w.sort = "place";
    else if (!w.sort && ((T0.length >= 2 && T0.length <= 4 && isFirstName(T0[0].t)) || (T0.length >= 2 && HONOR.test(T0[0].t)))) w.sort = "person";
    // "Renee Oduya": two words no one uses for anything else, side by side, are a first and a last name.
    else if (!w.sort && T0.length === 2 && !add.mine && T0.every((x) => /^\p{Lu}\p{Ll}+$/u.test(x.t) && strong(kind(x.t)))) w.person += 0.8;
    w.client += add.client ?? 0;
    w.mine += add.mine ?? 0;
    w.person += add.person ?? 0;
    w.firm += add.firm ?? 0;
    if (add.told) w.told = true;
    if (add.direct) w.direct = true;
    if (zone) w.zones.set(zone, (w.zones.get(zone) ?? 0) + 1);
    return w;
  };
  /** The unknown words of a name the file states outright are names from here on, however they are written. */
  const teach = (text: string) => {
    for (const x of toks(text)) if (!LEGAL.test(x.t) && !HONOR.test(x.t) && !generic(x.t) && !isWord(x.t) && !isTool(x.t) && !isWide(x.t) && !isDay(x.t) && !/^\d/.test(x.t) && bare(x.t).length > 2) named.add(low(x.t));
  };

  const given = new Set(own.firms);
  own = { ...own, firms: [...own.firms] };
  const squeeze = (s: string) => s.toLowerCase().replace(/[^a-z\d]/g, "");
  const mails = [...all.matchAll(EMAIL)].map((m) => m[0].toLowerCase());
  const host = (s: string) => s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  // "vera@tranadvisory.example" beside the member's name, or on their profile: their firm is however the file writes that.
  if (!own.firms.some((f) => timesIn(all, f))) {
    const mineMail = mails.filter((m) => own.people.some((p) => words(p).some((w) => squeeze(w).length > 2 && squeeze(m.split("@")[0]).includes(squeeze(w))))).map((m) => m.split("@")[1]);
    const cores = new Set([...(own.sites ?? []), ...mineMail].map((d) => host(d).split(".")).filter((d) => !PUBLIC_MAIL.test(d[0])).map((d) => squeeze(d.slice(0, -1).join(""))).filter((d) => d.length >= 4));
    const found = new Map<string, number>();
    if (cores.size) for (const r of every) {
      const T = toks(r.text.replace(EMAIL, (m) => " ".repeat(m.length)));
      T.forEach((x, i) => {
        if (!x.cap) return;
        for (let j = i; j < Math.min(T.length, i + 6); j++) {
          const f = r.text.slice(x.from, T[j].to);
          if (cores.has(squeeze(f)) || (j > i && LEGAL.test(T[j].t) && cores.has(squeeze(r.text.slice(x.from, T[j - 1].to))))) found.set(f, (found.get(f) ?? 0) + (/\s/.test(f) ? 2 : 1));
        }
      });
    }
    const f = [...found].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (f) own.firms.push(f);
  }
  // "Finance Lantern SOW - Birchwell Fractional Head of Support": when Merlin has no firm on file, the name before the
  // paper's is whoever wrote it, however everyday its words. Only when the title goes on to someone else, and the file
  // speaks of the first as the one who does the work.
  if (!own.firms.some((f) => timesIn(all, f))) {
    for (const t of [title, ...rows.filter((r) => r.front && r.titled).slice(0, 6).map((r) => r.text)]) {
      const m = t.match(BEFORE_PAPER);
      if (!m || words(m[1]).length > 5 || toks(m[1]).every(says0) || !toks(m[1]).every((x) => x.cap || LITTLE.test(x.t))) continue;
      const other = residue(m[2], [m[1]])[0];
      if (!other || new RegExp(`\\b(?:for|to)\\s+(?:the\\s+)?${esc(m[1])}(?![\\p{L}\\d])`, "iu").test(rows.filter((r) => r.front).map((r) => r.text).join("\n"))) continue;
      const [a, b] = [doing(all, m[1]), doing(all, other)];
      if (a < 2 || a <= b) continue;
      own.firms.push(m[1]);
      break;
    }
  }
  const ownAll = [...own.people, ...own.firms].map((x) => x.trim()).filter(Boolean);
  const ownCores = ownAll.map((o) => o.replace(/,?\s+(?:inc|llc|llp|ltd|corp|co|company)\.?$/i, "").toLowerCase());
  const isMine = (text: string) => {
    const l = tidyName(text).toLowerCase().replace(/,?\s+(?:inc|llc|llp|ltd|corp|co|company)\.?$/i, "");
    return ownCores.some((o) => o === l || (o.length > 5 && o.replace(/[^\p{L}\d]/gu, "") === l.replace(/[^\p{L}\d]/gu, "")) || l.startsWith(`${o} `) || (o.startsWith(`${l} `) && l.length > 2) || (own.people.some((p) => p.toLowerCase() === o) && o.endsWith(` ${l}`)));
  };
  const ownWords = new Set(ownAll.flatMap((o) => toks(o).map((x) => low(x.t))).filter((x) => x.length > 2 && !generic(x)));
  /** Of those, the ones that say whose it is: "Tran", not "Advisory" or "LLC". */
  const ownMarks = new Set([...ownWords].filter((x) => !LEGAL.test(x) && !FIRMISH.has(x) && !LITTLE.test(x)));
  for (const p of own.people) {
    const T = toks(p);
    if (T.length > 1) surname.set(low(T.at(-1)!.t), low(T[0].t));
    teach(p);
    put(p, { mine: 100, person: 5, told: true });
  }
  for (const f of own.firms) {
    teach(f);
    put(f, { mine: 100, firm: 5, told: true });
  }
  // What someone read in the file counts beside what the rules find. A name of the member's own is never the client's, whoever says so.
  const readOf = (xs: readonly string[] = [], can = canName) => xs.filter((x) => can(x) && !isMine(x));
  const [readClient, readPeople, readOthers] = [readOf(read?.names, canList), readOf(read?.people), readOf(read?.others)];
  const byRead = readClient.map((x) => (teach(x), put(x, { client: 100, firm: 5, told: true, direct: true }))).filter((w): w is Who => !!w);
  for (const x of readPeople) teach(x), put(x, { client: 9, person: 8, told: true }, "heard");
  for (const x of readOthers) teach(x), put(x, { client: 1, told: true });
  // First and last names go together through the whole file.
  const pairUp = (h: Found) => {
    const T = h.toks.filter((x) => !HONOR.test(x.t) && !/^\p{Lu}\.?$/u.test(x.t));
    if (h.person && T.length >= 2 && !surname.has(low(T.at(-1)!.t)) && !generic(T.at(-1)!.t)) surname.set(low(T.at(-1)!.t), low(T[0].t));
  };
  for (const r of every) for (const h of hits(r.text, r.titled)) pairUp(h);

  let said = "";
  const flatAll = () => (said ||= rows.filter((r) => !r.titled).map((r) => r.text).join("\n"));
  /** A name the file puts after "Prepared for" and its like: the company, the person, or both. */
  const told = (raw: string, side: "client" | "mine", weight: number, outright = true) => {
    const pieces = raw
      .split(/\s*[|\n·•]\s*|,\s+(?!(?:inc|llc|llp|ltd|co)\b)|\s+at\s+(?=\p{Lu})|\s+[–—-]+\s+|\s+(?:prepared |submitted )?by\s+/iu)
      .slice(0, 5)
      .flatMap((p) => {
        // "Marcus Bell and Renee Oduya" are two people. "Bell and Howell" is one firm.
        const two = p.match(/^\s*(\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’.-]*){0,2}) (?:and|&) (\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+){1,2})\s*$/u);
        const folk = (s: string) => !toks(s).some((q) => LEGAL.test(q.t) || FIRMISH.has(low(q.t)) || generic(q.t));
        return two && folk(two[1]) && folk(two[2]) && (/\s/.test(two[1]) || isFirstName(two[1])) ? [two[1], two[2]] : [p.replace(DOES_FOR, "")];
      });
    let turned = false;
    pieces.forEach((piece, i) => {
      const x = leadName(piece);
      // "Prepared for Marcus Bell · Vera Tran, Tran Advisory": from the member on, it is the maker.
      if (x && side === "client" && isMine(x)) turned = true;
      if (!x || siteLike(x) || (side === "client" && isMine(x)) || ROAD.test(x) || (i > 0 && POSTAL.test(piece) && !LEGAL.test(toks(x).at(-1)?.t ?? ""))) return;
      // The rest of an address: a street, a town and its state.
      if (i > 0 && (new RegExp(STREET.source, "u").test(piece) || /\b[A-Z]{2}(?:\s+\d{5}(?:-\d{4})?)?\s*$/.test(piece) || /\b(?:registered|a|an)\b/.test(piece.trim().split(/\s+/)[0] ?? ""))) return;
      const T = toks(x);
      // Every word an ordinary one ("Professional Services"): a name only when the file uses it as one.
      if (!T.some((q) => strong(kind(q.t)) || kind(q.t) === "place") && !firmish(T) && !(T.some((q) => !says0(q) && !small.has(low(q.t)) && !isWide(q.t)) && (weight >= 6 || (flatAll().match(new RegExp(`(?<=[\\p{L},] )${esc(x)}(?![\\p{L}\\d])`, "gu")) ?? []).length > 0))) return;
      const role = TITLE.test(x) && !FIRMISH.has(low(T.at(-1)!.t));
      if (role && !T.some((q) => strong(kind(q.t)))) return;
      // "Founder" alone, "VP of Finance": what someone does, not who.
      if (i > 0 && T.every((q) => generic(q.t) || LITTLE.test(q.t) || LEGAL.test(q.t))) return;
      teach(x);
      const person = personLike(T) || (T.length >= 2 && T.length <= 3 && !T.some((q) => FIRMISH.has(low(q.t)) || LEGAL.test(q.t) || /^\d/.test(q.t)) && !!pieces[i + 1] && TITLE.test(pieces[i + 1]));
      put(x, { [turned ? "mine" : side]: weight, told: outright, direct: outright && !turned && side === "client", ...(person ? { person: 4 } : { firm: 1 }) });
    });
  };
  // "Vera Tran, Tran Advisory" and "Vera Tran of Tran Advisory": the firm beside the member's name is theirs.
  for (const r of every) for (const o of own.people) for (const m of r.text.matchAll(new RegExp(`(?<![\\p{L}\\d])${esc(o)}(?:,\\s*(?:the\\s+)?(?:(?:co-?)?founder|owner|principal|partner|president|CEO|managing \\p{L}+)(?:\\s+(?:and|&)\\s+\\p{L}+)?)?\\s*(?:,|\\bat\\b|\\bof\\b|\\bfrom\\b|\\bwith\\b)\\s*(?=\\p{Lu})`, "giu"))) {
    const x = leadName(r.text.slice(m.index! + m[0].length));
    if (x && !isMine(x) && !siteLike(x) && toks(x).length >= 2 && toks(x).some((q) => FIRMISH.has(low(q.t)) || LEGAL.test(q.t))) teach(x), put(x, { mine: 6, told: true, firm: 2 });
  }
  /** "Proposal for Bookkeeping Help to Larkfield Energy": the work comes first, then whose it is. */
  const past1 = (rest: string, next?: string): string => {
    const x = leadName(rest);
    if (!x || toks(x).some((q) => strong(kind(q.t)) || kind(q.t) === "place")) return rest;
    const m = rest.slice(rest.indexOf(x) + x.length).match(/^\s*(?:to|for|at)\b\s*(?:the\s+)?(.*)$/i);
    return m ? m[1].trim() || next || "" : rest;
  };
  every.forEach((r, i) => {
    const long = words(r.text).length;
    const next = every[i + 1]?.sec === r.sec ? every[i + 1] : undefined;
    // "Prepared for Dana Whitfield, VP of Finance, 4 Juniper Field"
    if (r.front || r.titled || long <= 16) for (const m of r.text.matchAll(TO)) told(past1(r.text.slice(m.index! + m[0].length).slice(0, 160), next?.text), "client", long <= 24 ? 6 : 3, long <= 24 || r.front || CLIENT_ZONES.has(r.part));
    // "Ten weeks of sales help for Birchwell Software", in big letters on the first page.
    if (r.front && r.titled && r.sec <= 1 && long <= 14) {
      const m = r.text.match(/^(?:## )?(?:(?:an?|the|my|our|your)\s+)?(?:[\p{L}\d&'’/-]+,?\s+){1,8}for\s+(?:the\s+)?(?=[\p{Lu}\d])(.{2,60})$/u);
      if (m && !/\b(?:your|you|my|our)\b/i.test(m[1]) && !m[1].split(/\s+/).every((w) => generic(w) || ROLE_WORD.test(w) || LITTLE.test(w))) told(m[1], "client", 5);
    }
    // A title that breaks after "to": the next line says whose it is.
    if (r.front && r.titled && long <= 14 && next && /\b(?:prepared|proposal|services?|plan|submitted|presented|sow|agreement|support|leadership)\b.*\b(?:to|for)$/i.test(r.text)) told(next.text, "client", 6);
    // A letter's address: whoever stands over the street, once the date is above it.
    if (r.front && i > 0 && long <= 16 && (new RegExp(STREET.source, "u").test(r.text) || /\bP\.?\s?O\.? Box\b/i.test(r.text)) && every.slice(Math.max(0, i - 9), i).some((q) => q.sec === r.sec && words(q.text).length <= 6 && /\b(?:19|20)\d\d\b/.test(q.text))) {
      const same = leadName(r.text.replace(new RegExp(STREET.source, "gu"), " ").split(/\bP\.?\s?O\.? Box\b/i)[0]);
      const up = same ? r.text.split(/\bP\.?\s?O\.? Box\b/i)[0] : every.slice(Math.max(0, i - 2), i).reverse().find((q) => q.sec === r.sec && words(q.text).length <= 8 && !/\d{4}/.test(q.text) && !TITLE.test(q.text))?.text;
      if (up) told(up, "client", 5);
    }
    const cells = r.text.split(" | ");
    if (cells.length === 2 && LABEL.test(cells[0])) told(cells[1], "client", 6);
    else if (cells.length === 2 && BY_LABEL.test(cells[0])) told(cells[1], "mine", 6);
    else if (cells.length > 1 && next) {
      const below = next.text.split(" | ");
      cells.forEach((c, k) => below[k] && (LABEL.test(c) ? told(below[k], "client", 6) : BY_LABEL.test(c) ? told(below[k], "mine", 6) : undefined));
    } else if (LABEL.test(r.text) && next) told(next.text, "client", 6);
    else if (BY_LABEL.test(r.text) && next) told(next.text, "mine", 6);
    // "For Larkfield Energy", alone on its line on the cover.
    const only = r.front && long <= 8 && cells.length === 1 ? r.text.match(/^for\s+(?:the\s+)?(?=[\p{Lu}\d])(.{2,70})$/iu) : null;
    if (only && !/[.!?]$/.test(r.text)) told(only[1], "client", 6);
    const one = r.text.match(LABELED);
    if (one && cells.length === 1 && long <= 24) told(one[1], "client", 6);
    if (r.front || r.part === "sign" || r.sec < 0) for (const m of r.text.matchAll(BY)) told(r.text.slice(m.index! + m[0].length).slice(0, 120), "mine", 5);
    const hi =
      r.text.match(/^(?:dear|hi|hello|hey|good (?:morning|afternoon|evening))[\s,]+(?!there|all|team|everyone|sir|madam|members|council|board|selection|review|hiring)([^,:!\n]{2,60})/i) ??
      // "Renee - good to meet you.", "Marcus and Renee, this is the plan we spoke about.", "Dana, hi."
      (r.front || r.part === "letter" ? r.text.match(/^(\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)?(?:,? (?:and|&) \p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)?)?)\s*(?:,|:|\s[-–—])\s*(?:hi\b|hello\b|hey\b|thanks\b|thank you\b|here(?:'|’)?s?\b|it was\b|good (?:morning|afternoon|to)\b|as promised\b|you asked\b|I\b|we\b)/u) : null);
    if (hi) for (const p of hi[1].split(/\s+(?:and|&)\s+|,\s*/)) {
      const x = leadName(p);
      if (!x || isMine(x) || !toks(x).some((q) => strong(kind(q.t)) || isFirstName(q.t))) continue;
      teach(x);
      put(x, { client: 8, person: 8, told: true }, "letter");
      // Whose letter it is stands above the greeting.
      if (r.sec >= 0) for (const up of every.slice(Math.max(0, i - 6), i)) if (up.sec === r.sec && words(up.text).length <= 14 && !/\d{4}/.test(up.text)) for (const h of hits(up.text, true)) if (!isMine(h.text)) put(h.text, { client: 4, told: true, direct: true, ...(h.person ? { person: 2 } : { firm: 2 }) });
    }
  });
  // "Agreed for X", "On behalf of X", "For X" where they sign.
  for (const r of rows) if (r.part === "sign" || (r.part === "agreement" && words(r.text).length <= 14)) for (const m of r.text.matchAll(/(?:\b(?:agreed (?:and accepted )?(?:for|by)|accepted (?:for|by)|on behalf of|signed for)|(?:^|\| )for)\s+(?:the\s+)?(?=\p{Lu})/giu)) {
    const x = leadName(r.text.slice(m.index! + m[0].length));
    if (x && !isMine(x) && toks(x).some((q) => strong(kind(q.t)))) put(x, { client: 4, told: true, direct: true, firm: personLike(toks(x)) ? 0 : 1 });
  }
  // The parties of an agreement, with what it goes on to call them.
  const flat = rows.filter((r) => !r.titled).map((r) => r.text).join("\n");
  const SIDE = /\(\s*(?:(?:this|the|each|hereinafter|hereafter|referred to|herein|as|collectively|or)\s+)*["“]?([\p{L}][\p{L} ]{2,24})["”]?\s*\)/giu;
  for (const m of flat.matchAll(SIDE)) {
    if (!MY_SIDE.test(m[1].trim()) && !THEIR_SIDE.test(m[1].trim())) continue;
    const before = flat.slice(Math.max(0, m.index! - 200), m.index!);
    const cut = Math.max(...["between ", " and ", ";", "\n"].map((c) => (before.includes(c) ? before.lastIndexOf(c) + c.length : 0)));
    // The name that stands right before it, or the first after "between".
    const close = hits(before, false).at(-1);
    const x = close && before.slice(close.to).trim().length <= 1 ? close.text : leadName(before.slice(cut));
    if (!x) continue;
    teach(x);
    if (MY_SIDE.test(m[1].trim())) put(x, { mine: 7, told: true, firm: 1 });
    else if (!isMine(x)) put(x, { client: 7, told: true, direct: true, firm: 1 });
  }
  for (const m of flat.matchAll(/\bbetween\s+([^.\n]{2,220}?)\s+and\s+([^.\n]{2,160})/gi)) {
    const [a, b] = [leadName(m[1]), leadName(m[2])];
    if (!a || !b) continue;
    if (isMine(a) !== isMine(b)) {
      const x = isMine(a) ? b : a;
      teach(x);
      // One of the two parties is the member: the other is who it was for.
      put(x, { client: 6, told: true, direct: true, firm: 1 });
    }
  }
  // Titles and file names, once the paper, the role and the member are taken away.
  const mineNames = [...ownAll, ...[...book.values()].filter((w) => w.mine > 0 && w.mine > w.client).flatMap((w) => [...w.forms.keys()])].sort((a, b) => b.length - a.length);
  const texts = rows.filter((r) => !r.titled).map((r) => r.text).join("\n");
  const papers: [string, number][] = [[title, 5], ...rows.filter((r) => r.sec >= 0 && r.sec <= 1 && r.front && words(r.text).length <= 14).slice(0, 8).map((r): [string, number] => [r.text, 4]), ...edges.map((r): [string, number] => [r.text, 2])];
  const isPaper = new RegExp(`${PAPER}|${ROLES}`, "iu");
  for (const [t, weight] of papers) {
    if (!t || (!isPaper.test(t) && !mineNames.some((o) => timesIn(t, o)))) continue;
    for (const x of residue(t, mineNames)) {
      const T = toks(x);
      const known = T.some((q) => strong(kind(q.t)) || kind(q.t) === "place" || isCamel(q.t));
      const said = (texts.match(new RegExp(`(?<=[\\p{L},] )${esc(x)}(?![\\p{L}\\d])`, "gu")) ?? []).length;
      if (isMine(x) || siteLike(x) || !T.some((q) => q.cap) || (!known && !firmish(T) && said < (T.length === 1 ? 2 : 1))) continue;
      teach(x);
      put(x, { client: weight, told: weight >= 4, ...(personLike(T) ? { person: 2 } : { firm: 3 }) });
    }
  }
  // Where each name is said, and how.
  const speaks = new Map<Who, number>();
  for (const r of every) for (const h of hits(r.text, r.titled)) {
    if (isMine(h.text)) continue;
    const zone = r.part;
    const w = put(h.text, h.person ? { person: 1 } : h.toks.length > 1 && h.toks.some((x) => FIRMISH.has(low(x.t)) || LEGAL.test(x.t)) ? { firm: 1 } : h.toks.some((x) => isCamel(bare(x.t))) ? { firm: 0.6 } : {}, zone);
    if (!w) continue;
    const after = r.text.slice(h.to, h.to + 60);
    const before = r.text.slice(Math.max(0, h.from - 40), h.from);
    // A footer with a phone, a site or an address is whoever wrote it; one that says who it is for is not.
    // So is a name that stands there alone, on every page.
    if (r.sec === -2) siteLike(r.text) || new RegExp(PHONE.source).test(r.text) || r.text.includes("@") || (!h.person && !/[\p{L}]/u.test(r.text.slice(0, h.from) + r.text.slice(h.to))) ? (w.mine += 3) : (w.client += isPaper.test(r.text) ? 2 : 0.5);
    // People keep, own, join and say; companies are "at" and have a "team".
    if (/^,?\s*(?:\(|[|–—-]\s*)?(?:our |the |your |my )?(?:(?:fractional|interim|co-?)\s*)?(?:CEO|CFO|COO|CTO|CRO|CMO|CPO|CIO|CISO|CHRO|VP|chief|founder|president|owner|partner|principal|director|manager|head of|controller|officer|chair)\b/i.test(after)) w.person += 2;
    if (/\b(?:reports? to|answers? to|sit with|talk (?:to|with)|meet(?:s|ing)? with|calls? with|notes? to|ask|mail|and|with|your (?:CEO|CFO|COO|CTO|founder|partner|owner|director|manager))\s*,?\s*$/i.test(before) && !h.toks.some((x) => FIRMISH.has(low(x.t)) || isCamel(bare(x.t)))) w.person += 0.5;
    if (/^\s+(?:and \p{Lu}\p{L}+ )?(?:each |will |can |should |also |never |still |always )?(?:keeps?|owns?|joins?|joining|says?|said|told|asked|thinks|likes?|wants|gives?|picks?|signs?|approves?|sends?|knows?|leads?|spends?|holds?|reviews?|decides?|agrees?|answers?|blocked|cannot)\b/iu.test(after)) w.person += 0.4;
    if (/\bat\s+(?:the\s+)?$/i.test(before) || /^['’‘ʼ]s\s+(?:team|staff|website|customers|products|books|board|offices?|site|brand|budget)\b/i.test(r.text.slice(h.to - 2, h.to + 40))) w.firm += 0.6;
    if (/^\s*(?:will|shall|would|can)\s+(?:provide|perform|deliver|place|bring|run|lead|send|swap|invoice|supply|assign|not bill)\b/i.test(after) && !h.person) w.mine += 1;
    // Companies make, sell and employ.
    if (!h.person && /^\s+(?:makes|sells|builds|employs|operates|manufactures|ships|is a (?:\p{L}+ ){0,3}(?:company|firm|business|maker|brand|nonprofit|agency))\b/iu.test(after)) w.firm += 1;
    // How a maker speaks of themselves, on every other line: "Tran Advisory provides", "Tran Advisory's consultants will".
    if (!h.person && MAKER.test(after)) speaks.set(w, (speaks.get(w) ?? 0) + 1);
    if (r.sec >= 0 && zone === "about" && r.text === doc.sections[r.sec].title && /\b(?:about|why|meet|who is)\b/i.test(before)) w.mine += 4;
    if (/\b(?:i(?:'|’|ʼ)?m|i am|my name is)\s+$|(?:^|[.!?]\s+)this is\s+$/i.test(before) && !/['’‘ʼ]s$/.test(h.text) && !/^['’‘ʼ]s/.test(after)) {
      w.mine += 9;
      w.person += 3;
    }
  }
  for (const [w, n] of speaks) if (n >= 3) w.mine += Math.min(24, n * 1.5);
  // Whoever signs off a letter wrote it.
  rows.forEach((r, i) => {
    if (!/^(?:sincerely|warmly|warm regards|best|best regards|regards|kind regards|yours(?: truly)?|respectfully|thanks|thank you|cheers|talk soon)\s*,?$/i.test(r.text)) return;
    for (const n of rows.slice(i + 1, i + 4)) if (n.sec === r.sec) for (const h of hits(n.text, true)) {
      const w = book.get(keyOf(h.text));
      if (!(w?.told && w.client > 0)) put(h.text, { mine: 7, ...(h.person ? { person: 2 } : {}) });
    }
  });
  // The member's team is whoever the parts about people introduce; the client's people are met elsewhere.
  for (const r of rows) if (r.part === "person" || r.part === "about") {
    const hs = hits(r.text, r.titled);
    for (const h of hs) {
      const w = book.get(keyOf(h.text));
      if (!w || w.told || !h.person) continue;
      // Anyone the plan, the scope or "What you told us" speaks of is the client's, whatever this part says of them.
      const full = h.toks.filter((x) => !HONOR.test(x.t)).length >= 2;
      const met = [...w.zones.keys()].filter((p) => !["person", "about", "proof", "agreement", "sign", "terms"].includes(p));
      if (met.length && !(full && !met.some((p) => p === "heard" || p === "letter" || p === "outcomes"))) continue;
      const after = r.text.slice(h.to, h.to + 80);
      if ((r.titled && hs.length === 1 && h.from < 12) || /\b(?:our|my)\s+(?:\p{L}+\s+){0,3}$/iu.test(r.text.slice(0, h.from)) || (h.from < 3 && /^[,|–— -]+\s*(?:\p{L}+\s+){0,3}(?:CPA|CEO|CFO|COO|controller|partner|founder|consultant|director|analyst|designer|associate|bookkeeper|manager|lead)\b/iu.test(after))) w.mine += 3;
    }
  }
  // Addresses, sites and the file's own name point at whoever they belong to.
  const sites = [...new Set([...mails.map((m) => m.split("@")[1]), ...[...all.replace(EMAIL, " ").matchAll(SITE)].map((m) => host(m[0]))])];
  const ownSites = new Set(sites.filter((d) => {
    const core = squeeze(d.split(".").slice(0, -1).join(""));
    const mail = mails.filter((m) => m.endsWith(`@${d}`)).map((m) => squeeze(m.split("@")[0]));
    return own.firms.some((f) => squeeze(f).length > 3 && core.includes(squeeze(f).slice(0, 8))) || [...ownMarks].some((w) => w.length > 3 && (core.includes(squeeze(w)) || mail.some((m) => m.includes(squeeze(w))))) || own.people.some((p) => mail.some((m) => m.startsWith(squeeze(words(p)[0] ?? "-"))));
  }));
  const feet = new Set(edges.map((r) => squeeze(r.text)));
  for (const w of book.values()) for (const f of w.forms.keys()) {
    const T = toks(f);
    if (T.length < 2 || isMine(f)) continue;
    // A firm with the member's own last name in it is the maker's. So is the name in the foot of every page, when
    // something else says so too ("Why Tran Advisory") or another company is who it was prepared for.
    const named1 = w.sort === "firm" && T.some((x) => ownMarks.has(low(x.t)));
    const foot = feet.has(squeeze(f)) && !ownAll.some((o) => own.firms.includes(o) && timesIn(all, o)) && (w.mine >= 4 || [...book.values()].some((x) => x !== w && x.told && x.client >= 6 && x.firm > 0 && ![...x.forms.keys()].some((y) => feet.has(squeeze(y)))));
    if (named1 || foot) {
      w.mine += 7;
      w.client = Math.min(w.client, 2);
      break;
    }
  }
  const fileText = squeeze(doc.file ?? "");
  const initials = (w: Who) => [...w.forms.keys()].map((f) => toks(f).filter((x) => x.cap && !LEGAL.test(x.t)).map((x) => x.t[0]).join("")).sort((a, b) => b.length - a.length)[0] ?? "";
  for (const w of book.values()) {
    if (w.mine > w.client + 2) continue;
    const head = squeeze(w.key);
    if (head.length >= 4 && fileText.includes(head)) w.client += 3;
    if (head.length >= 4 && sites.some((d) => !ownSites.has(d) && squeeze(d).includes(head) && !isTool(d.split(".")[0]))) w.client += 3;
    let z = 0;
    for (const [p, n] of w.zones) z += (CLIENT_ZONES.has(p) ? 0.7 : p === "proof" ? -1.2 : p === "person" || p === "about" ? -0.2 : 0.35) * n;
    w.client += Math.max(-5, Math.min(4, z));
    const zones = [...w.zones.keys()];
    if (zones.length && zones.every((p) => p === "proof" || p === "about" || p === "person") && !w.told) w.client -= 6;
  }
  // A company of ordinary words ("Bright Table") shows itself by its capitals in the middle of sentences.
  function softIn(text: string): string[] {
    const T = toks(text);
    const out: string[] = [];
    for (let i = 0; i < T.length; i++) {
      if (!T[i].cap || T[i].opens || !["word", "both", "wide", "place"].includes(kind(T[i].t))) continue;
      let b = i;
      while (T[b + 1]?.cap && /^ $/.test(text.slice(T[b].to, T[b + 1].from)) && !/['’‘ʼ]s$/.test(T[b].t)) b++;
      const run = T.slice(i, b + 1);
      const firm = firmish(run);
      // "6 Corner Agency", "Six Corner Agency pays": the number is part of the name.
      const from = firm && i > 0 && (/^\d{1,4}$/.test(T[i - 1].t) || (T[i - 1].cap && COUNTED.test(T[i - 1].t))) && text.slice(T[i - 1].to, T[i].from) === " " ? T[i - 1].from : T[i].from;
      if (firm || run.some((x) => !says0(x) && !small.has(low(x.t)) && !isWide(x.t))) out.push(text.slice(from, T[b].to).replace(/['’‘ʼ]s$/, ""));
      i = b;
    }
    return out;
  }
  /** The member's own name or firm, or the end of it: "Finance Lantern sends" opens with a word that is no name by itself. */
  const oursSoft = (s: string) => isMine(s) || toks(s).every((x) => ownWords.has(low(x.t)));
  const softs = new Map<string, number>();
  for (const r of rows) if (!r.titled && CLIENT_ZONES.has(r.part)) for (const s of softIn(r.text)) softs.set(s, (softs.get(s) ?? 0) + 1);
  for (const [s, n] of softs) {
    const firm = firmish(toks(s));
    if ((n < 2 && !firm) || oursSoft(s) || (isFirstName(s) && !/\s/.test(s) && n < 3)) continue;
    const human = !firm && isFirstName(toks(s)[0].t);
    put(s, { client: Math.min(4, n * 0.7) + (firm ? 0.6 : 0), firm: human ? 0 : firm ? 2 : 0.5, person: human ? 1 : 0 }, "cover");
  }

  /* ----- the answer ----- */
  const isPerson = (w: Who) => (w.sort ? w.sort === "person" : w.person > w.firm);
  // "A people desk led by Renee Oduya as your Fractional Head of People": whoever holds the seat on offer is the member's own, and for the next client someone else.
  const sent = new Set<Who>();
  for (const r of rows) {
    if (!SEAT.test(r.text) || ["heard", "letter", "proof"].includes(r.part)) continue;
    for (const h of hits(r.text, r.titled)) {
      const w = h.person && !isMine(h.text) ? book.get(keyOf(h.text)) : undefined;
      if (!w || w.mine >= 5 || h.toks.filter((x) => !HONOR.test(x.t)).length < 2) continue;
      if (seated(r.text.slice(0, h.from), r.text.slice(h.to))) sent.add(w);
    }
  }
  const theirs = [...book.values()].filter((w) => w.client >= w.mine && !sent.has(w));
  const firms = theirs.filter((w) => !isPerson(w) && (w.sort !== "place" || w.told)).sort((a, b) => b.client - a.client);
  const count = (w: Who) => [...w.zones.values()].reduce((a, b) => a + b, 0);
  let top: Who | null = firms[0] ?? null;
  const second = firms[1]?.client ?? 0;
  let sure = !!top && ((top.told && top.client >= 4) || (top.client >= 5.5 && top.client >= second * 1.25) || (top.client >= 1.4 && count(top) >= 2 && second <= top.client * 0.35));
  // Two companies the file puts forward, and the member's own not on file: one of them may be the member's.
  const maker = (w: Who) => w.mine > w.client && w.mine >= 4 && !isPerson(w) && count(w) > 0;
  // One company, named in a title and nowhere spoken of as the client: it could as well be whoever wrote it.
  if (top && !top.direct && !["heard", "letter", "outcomes", "needs"].some((p) => top!.zones.has(p as Part)) && !own.firms.some((o) => timesIn(all, o)) && ![...book.values()].some(maker)) sure = false;
  if (top && firms.some((w) => w !== top && w.told && w.client >= 6 && w.client >= top!.client * 0.6) && !own.firms.some((o) => timesIn(all, o)) && ![...book.values()].some(maker)) sure = false;
  if (byRead.length) [top, sure] = [byRead[0], true];
  if (client !== undefined && client !== null && (client.trim() || !byRead.length)) {
    top = null;
    if (client.trim()) {
      teach(client);
      top = put(client, { client: 100, firm: 5, told: true });
    }
    sure = !!top;
  }
  const best = (w: Who) => [...w.forms].filter(([f]) => !/^[\p{Lu}\s&.,\d]+$/u.test(f) || w.forms.size === 1).sort((a, b) => b[0].length - a[0].length || b[1] - a[1])[0]?.[0] ?? [...w.forms.keys()][0];
  const clientWho = sure ? top : null;
  // Two names for one client ("Prepared for" says one, the title the other): both go.
  const kin = new Set<Who>(clientWho ? [clientWho, ...firms.filter((w) => w !== top && w.told && w.client >= 7 && w.client >= clientWho.client * 0.6 && (!w.soft || w.sort === "firm")), ...byRead] : []);

  /** Every way the file writes a company: whole, without its legal ending, by its first word, by its initials. */
  function waysOf(w: Who, companies: Set<string>) {
    for (const f of w.forms.keys()) {
      companies.add(f);
      const core = f.replace(/,?\s+(?:inc|llc|llp|ltd|corp|co|company|limited|corporation|p\.c)\.?$/i, "").replace(/^the\s+/i, "");
      companies.add(core);
      if (/^\d+\s+\p{Lu}/u.test(core)) companies.add(core.replace(/^\d+\s+/, ""));
      const pub = core.match(/^(?:City|Town|Village|County|Borough|Township)\s+of\s+(.+)$/i);
      if (pub) companies.add(pub[1]);
      const T = toks(core);
      // The start of the name, when the file goes on to use it alone.
      for (let k = T.length - 1; k >= 1; k--) {
        const short = core.slice(T[0].from, T[k - 1].to);
        if (short.length < 3 || /^(?:the|of|\d+)$/i.test(short) || isMine(short)) continue;
        const head = T.slice(0, k);
        const alone = (texts.match(new RegExp(`(?<=[\\p{L},] )${esc(short)}(?![\\p{L}\\d]| \\p{Lu})`, "gu")) ?? []).length;
        if (head.some((x) => strong(kind(x.t))) || (k >= 2 && !!client && !head.every((x) => generic(x.t) || LITTLE.test(x.t))) || (head.some((x) => !generic(x.t) && (!small.has(low(x.t)) || /^\p{Lu}{3,}$/u.test(x.t))) && alone > 0)) companies.add(short);
      }
      for (const x of T) if (strong(kind(x.t)) && !ownWords.has(low(x.t)) && !isFirstName(x.t) && !FIRMISH.has(low(x.t))) companies.add(bare(x.t));
    }
    const ini = initials(w);
    if (ini.length >= 3 && !isShort(ini) && new RegExp(`(?<![\\p{L}\\d])${ini}(?![\\p{L}\\d])`, "u").test(`${all}\n${(doc.file ?? "").replace(/[-_]/g, " ")}`)) companies.add(ini);
    return companies;
  }
  const companies = new Set<string>();
  for (const w of kin) waysOf(w, companies);
  for (const x of readClient) companies.add(x);
  if (byRead.length) for (const x of within([...companies], all)) if (!isMine(x) && !ownWords.has(low(x))) companies.add(x);
  const firmWords = new Set([...kin].flatMap((w) => [...w.forms.keys()].flatMap((f) => toks(f).filter((x) => strong(kind(x.t))).map((x) => low(x.t)))));
  const zonesOf = (w: Who) => [...w.zones.keys()];
  const clientPeople = theirs
    .filter((w) => isPerson(w) && !kin.has(w) && (w.told || zonesOf(w).some((p) => p !== "proof" && p !== "person" && p !== "about")))
    .sort((a, b) => b.client - a.client || count(b) - count(a));
  const formsOf = (w: Who): string[] => {
    const out = new Set<string>();
    for (const f of w.forms.keys()) {
      out.add(f);
      const T = toks(f).filter((x) => !HONOR.test(x.t));
      if (!T.length) continue;
      out.add(f.slice(T[0].from, T.at(-1)!.to));
      for (const x of T) {
        const b = bare(x.t);
        if (b.length < 2 || ownWords.has(low(x.t)) || firmWords.has(low(x.t))) continue;
        // "Bell" alone is Marcus Bell; an everyday word in the middle of a name is not.
        if (x === T[0] || x === T.at(-1)) out.add(b);
      }
      if (T.length >= 2) out.add(`${T[0].t[0]}. ${bare(T.at(-1)!.t)}`);
    }
    return [...out].filter((x) => x.length >= 2);
  };
  // "Caselle" may be what they work in. Someone the file greets, a first name, or a full name with a title is a person.
  const isReal = (w: Who) => w.told || [...w.forms.keys()].some((f) => isFirstName(toks(f).filter((x) => !HONOR.test(x.t))[0]?.t ?? "")) || (w.person >= 2 && [...w.forms.keys()].some((f) => toks(f).length >= 2));
  // Whoever read the file named everyone on the client's side. Someone only the rules take for one ("Renee does the invoices") is a name to fill, and never the next client's contact.
  const listed = new Set(readPeople.flatMap((x) => toks(x).filter((q) => !HONOR.test(q.t)).map((q) => low(q.t))));
  const unlisted = listed.size ? clientPeople.filter((w) => ![...w.forms.keys()].some((f) => toks(f).some((q) => listed.has(low(q.t))))) : [];
  // "Larkfield is free", "I make": pieces of a sentence. Whoever read the file wrote the name itself down.
  const spoken = (f: string) => !!read?.names?.length && ![...readClient, ...readPeople, ...readOthers].includes(f) && toks(f).slice(1).some((x) => /^\p{Ll}/u.test(x.t) && isWord(x.t) && !/^(?:of|and|the|for|de|von|van|der|la)$/.test(x.t));
  // "Ads", "PS I'm": a short way of writing, whoever reads. Someone the file names in full is a person all the same.
  const short = clientPeople.filter((w) => [...w.forms.keys()].every((f) => SHORT_ONLY.test(f) || (!!read && spoken(f))));
  for (const w of new Set([...unlisted, ...short])) clientPeople.splice(clientPeople.indexOf(w), 1);
  const lead = clientPeople.find(isReal);
  const contactWho = lead && (lead.told || lead.client > 0.5) ? lead : null;
  const long = (s: Iterable<string>) => [...new Set(s)].filter((x) => x.trim().length >= 2).sort((a, b) => b.length - a.length);

  const mine = [...book.values()].filter((w) => w.mine > 0 && w.mine > w.client && !sent.has(w));
  const wordsOf = (w: Who) => [...w.forms.keys()].flatMap((f) => toks(f).map((x) => low(x.t)));
  const mineWords = new Set([...mine.flatMap(wordsOf), ...ownWords]);
  const sentWords = new Set([...sent].flatMap(wordsOf));
  /** Names said only where the member tells of their own past: theirs to keep once the client is known. */
  const past = new Set([...book.values()].filter((w) => !w.told && w.zones.size && zonesOf(w).every((p) => p === "person" || p === "about" || p === "proof")).flatMap(wordsOf));
  const softNames = new Set([...softs.keys()].filter((s) => !isMine(s)).map((s) => s.toLowerCase()));

  /** In a contract: the state whose law it is under, and a clause's heading in capitals ("NON COMPETE"). */
  const lawful = (line: string, h: Hit, inner: string[]) => {
    const wider = line.slice(0, h.from).match(/\b(?:north|south|new|west|rhode|district of|puerto|british)\s+$/i)?.[0] ?? "";
    const after = line.slice(h.to).match(/^\s+(?:island|dakota|carolina|virginia|hampshire|jersey|mexico|york|columbia|rico)\b/i)?.[0] ?? "";
    if (isStateName(h.text) || isStateName(`${wider}${h.text}`) || isStateName(`${h.text}${after}`)) return true;
    // "Any hearing takes place in New Haven County."
    if ((/\b(?:County|Parish|Borough|District)\b/.test(h.text) || /^\s*(?:County|Parish|Borough|District|State)\b/.test(line.slice(h.to))) && /\b(?:courts?|laws?|hearings?|venue|jurisdiction|arbitrat\w+|mediat\w+|disputes?|governed|heard)\b/i.test(line)) return true;
    // Whoever settles a fight, and the laws by name: "Green Mountain Arbitration Association (GMAA)".
    if (/\b(?:Arbitration|Mediation|Court|Courts|Tribunal|Act|Code|Statutes?|Bar Association|Law)\b/.test(h.text) || /^\s+(?:(?:Arbitration|Mediation|Dispute|District|Superior|Supreme|Circuit|County|Labor|Uniform|Privacy|Copyright)\s+)*(?:Arbitration|Mediation|Association|Courts?|Tribunal|Act|Code|Statutes?|Laws?)\b/.test(line.slice(h.to)) || /(?:Arbitration|Mediation|Court|Tribunal|Act|Code)[\p{L} ]{0,30}\(\s*["“]?$/u.test(line.slice(0, h.from))) return true;
    return /^[\p{Lu}\s&/-]{4,}$/u.test(h.text) && !inner.some((x) => mid.has(x) || firmWords.has(x) || named.has(x)) && /^\s*(?:\d+(?:\.\d+)*[.)]?\s*)?[\p{Lu}\s,&/;-]*$/u.test(line.slice(0, h.from));
  };
  const saidIn = (line: string, where: Where): Hit[] =>
    hits(line, where.titled).filter((h) => {
      const inner = h.toks.filter((x) => strong(kind(x.t))).map((x) => low(x.t));
      return !inner.every((x) => ownWords.has(x)) && !isMine(h.text) && !(where.legal && lawful(line, h, inner)) && !placeLike(h.toks, h.text) && !h.toks.every(says0) && !(h.toks.length === 1 && !named.has(low(h.toks[0].t)) && !isFirstName(h.toks[0].t) && !isCamel(bare(h.toks[0].t)) && wordish(h.toks[0].t));
    });
  /** Not sure whose proposal it was: each company it may have been for comes out until the member says. */
  let doubt: RegExp | null = null;
  const strange = (line: string, where: Where): Hit[] => {
    const out: Hit[] = [];
    if (doubt) for (const m of line.matchAll(doubt)) out.push({ from: m.index!, to: m.index! + m[0].length, text: m[0] });
    const first = out.length;
    for (const h of hits(line, where.titled)) {
      const inner = h.toks.filter((x) => strong(kind(x.t))).map((x) => low(x.t));
      if (inner.every((x) => (mineWords.has(x) || (where.history && sentWords.has(x))) && !firmWords.has(x))) continue;
      if (SHORT_ONLY.test(h.text)) continue;
      if (where.legal && lawful(line, h, inner)) continue;
      if (where.history && sure && inner.every((x) => (past.has(x) || mineWords.has(x)) && !firmWords.has(x))) continue;
      if (first && out.slice(0, first).some((o) => h.from < o.to && h.to > o.from)) continue;
      out.push({ from: h.from, to: h.to, text: h.text });
    }
    const T = toks(line);
    const taken = (x: { from: number; to: number }) => out.some((o) => x.from < o.to && x.to > o.from);
    T.forEach((x, i) => {
      if (!x.cap || taken(x) || mineWords.has(low(x.t))) return;
      const k = kind(x.t);
      // A place tells whose job it was, except in the words of a contract or a life story.
      if (k === "place" && !where.legal && !where.history) out.push({ from: x.from, to: x.to, text: x.t });
      // "Will" and "Grant" are people in the middle of a sentence.
      else if (k === "both" && !x.opens && !where.titled && (!small.has(low(x.t)) || TO_FOLK.test(line.slice(0, x.from)) || /^['’‘ʼ]s\b/.test(line.slice(x.to))) && !generic(x.t) && !(where.history && sure) && (T[i + 1]?.cap || /^['’‘ʼ]?s?\s*(?:\p{Ll}+s\b|and\b|will\b|can\b|is\b|has\b|to\b|on\b|,|\.|$)/u.test(line.slice(x.to)))) out.push({ from: x.from, to: x.to, text: x.t });
    });
    if (!where.titled && !where.history) for (const s of softIn(line)) {
      const i = line.indexOf(s);
      const span = { from: i, to: i + s.length };
      if (i < 0 || oursSoft(s) || taken(span)) continue;
      // A contract gives plain words capitals ("Work Product"): there it takes a word that ends a company's name.
      if (where.legal) {
        const T1 = toks(s);
        if (lawful(line, { ...span, text: s }, [])) continue;
        if (T1.length >= 2 && FIRMISH.has(low(T1.at(-1)!.t)) && T1.some((x) => !generic(x.t) && !FIRMISH.has(low(x.t)) && !isWide(x.t)) && !mineWords.has(low(T1[0].t))) out.push({ ...span, text: s });
        continue;
      }
      // Said of the client as well, or theirs by the word before it ("Dana's Harvest Board").
      if (softNames.has(s.toLowerCase()) || /['’‘ʼ]s\s+$/.test(line.slice(0, i))) out.push({ ...span, text: s });
    }
    // A short line is written like a title. The plain words that are someone's name elsewhere in the file are here too.
    if (where.titled && !where.history) for (const s of softNames) {
      const at = new RegExp(`(?<![\\p{L}\\d])${esc(s)}(?![\\p{L}\\d])`, "giu");
      for (const m of line.matchAll(at)) {
        const span = { from: m.index!, to: m.index! + m[0].length };
        if (!/\s/.test(s) || oursSoft(m[0]) || taken(span) || toks(m[0]).some((x) => !x.cap && !LITTLE.test(x.t))) continue;
        out.push({ ...span, text: m[0] });
      }
    }
    // "Dunmere and Silver Kettle": what stands beside a name, with a capital and an "and" between them, is a name too.
    const JOINT = /^(?:,? and |,? or | & |, )(?:the )?(?=\p{Lu})/u;
    for (const o of [...out]) {
      const join = line.slice(o.to).replace(/^['’‘ʼ]s?/, "").match(JOINT);
      const at = join ? T.findIndex((x) => x.from >= o.to + join[0].length && x.cap) : -1;
      if (at < 0 || T[at].from > o.to + 8 + (join?.[0].length ?? 0)) continue;
      let b = at;
      while (T[b + 1]?.cap && /^ $/.test(line.slice(T[b].to, T[b + 1].from))) b++;
      const run = T.slice(at, b + 1);
      const span = { from: run[0].from, to: run.at(-1)!.to };
      if (where.titled || taken(span) || run.every(says0) || run.some((x) => isTool(x.t) || isWide(x.t) || isDay(x.t) || mineWords.has(low(x.t)))) continue;
      out.push({ ...span, text: line.slice(span.from, span.to) });
    }
    // "Fractional RevOps Lead": what someone does is nobody's name.
    return out.filter((h) => !isRole(h.text) && !JOB_SHORT.test(h.text)).sort((a, b) => a.from - b.from);
  };

  const phoneMine = (p: string) => rows.some((r) => r.text.includes(p) && (mails.some((m) => ownSites.has(m.split("@")[1]) && r.text.toLowerCase().includes(m)) || own.people.some((o) => timesIn(r.text, o))));
  // Whoever wrote it gives their address beside their own name: that one is theirs.
  const beside = (c: string) => {
    const at = rows.filter((r) => r.text.includes(c));
    return at.length > 0 && at.every((r) => mineNames.some((o) => o.length > 2 && timesIn(r.text, o)) && ![...companies].some((o) => timesIn(r.text, o)));
  };
  const ownContacts = [
    ...(all.match(PHONE) ?? []).filter((p) => phoneMine(p) || beside(p)),
    ...(all.match(STREET) ?? []).filter(beside),
    ...(all.match(CITYLINE) ?? []).filter(beside),
    ...[...all.matchAll(EMAIL)].map((m) => m[0]).filter((e) => ownSites.has(e.split("@")[1].toLowerCase())),
  ];
  const contacts = [
    ...[...all.matchAll(EMAIL)].map((m) => m[0]).filter((e) => !ownSites.has(e.split("@")[1].toLowerCase())),
    ...[...all.replace(EMAIL, " ").matchAll(SITE)].map((m) => m[0]).filter((s) => !ownSites.has(host(s)) && !isTool(host(s).split(".")[0]) && !isTool(host(s))),
    ...(all.match(PHONE) ?? []).filter((p) => !phoneMine(p) && !beside(p)),
    ...(all.match(STREET) ?? []).filter((p) => !beside(p)),
    ...(all.match(CITYLINE) ?? []).filter((p) => !beside(p)),
  ];
  /** Said as something people work in: "in HarborPost", "HarborPost for sending", "your HarborPost account". */
  const isTooled = (f: string) => isCamel(f) && rows.some((r) => new RegExp(`(?<![\\p{L}\\d])${esc(f)}\\s+(?:for \\p{Ll}+ing|accounts?|boards?|sequences?|workflows?|dashboards?|reports?|lists?|records?|forms?|setup|settings|fields?|pipelines?|automations?|integrations?|licen[sc]es?|seats?)(?!\\p{L})`, "iu").test(r.text) || new RegExp(`\\b(?:in|into|inside|from|through|via|using|out of)\\s+(?:your\\s+|the\\s+)?${esc(f)}(?![\\p{L}\\d'’])`, "u").test(r.text));
  const likely = (w: Who) => {
    const f = best(w);
    // Only from where a proposal speaks of the client: never a tool in the plan, or where someone put forward worked before.
    const met = w.told || zonesOf(w).some((p) => p === "cover" || p === "letter" || p === "heard") || (zonesOf(w).some((p) => CLIENT_ZONES.has(p)) && !toks(f).some((x) => isCamel(bare(x.t))));
    // "City Manager" is what someone does; "Ohio" is where.
    if (isStateName(f) || (TITLE.test(toks(f).at(-1)?.t ?? "") && !toks(f).some((x) => strong(kind(x.t))))) return false;
    // "YO U" over a column is a wide-set label, and two letters are no company.
    if (toks(f).every((x) => bare(x.t).length < 3)) return false;
    // "PE-backed", "T&M": how they are owned, how the work is billed.
    if (/^\p{Lu}{1,3}\s?&\s?\p{Lu}{1,2}$|^\p{Lu}{1,4}-\p{Ll}+$/u.test(f)) return false;
    // "HarborPost for sending, a second inbox for replies": what the work is done in.
    if (!w.told && isTooled(f)) return false;
    return met && !isMine(f) && !siteLike(f) && !toks(f).every(says0) && !(w.soft && !w.told && !firmish(toks(f))) && !new RegExp(STREET.source, "u").test(f) && f.length <= 60;
  };
  const front = (w: Who) => (w.told ? 2 : 0) + (w.zones.has("cover") ? 1 : 0);
  // Companies first; a person only when no company is likely, for a client who is one person.
  const maybeFirms = firms.filter((w) => w.client > 0.6 && likely(w)).sort((a, b) => front(b) - front(a) || b.client - a.client);
  const maybeWho = sure ? [] : [...maybeFirms, ...(maybeFirms.length ? [] : clientPeople.filter((w) => w.client > 2 && likely(w)))].slice(0, 4);
  const maybe = maybeWho.map(best);
  if (maybeWho.length && (client === undefined || client === null)) {
    const ways = long(maybeWho.flatMap((w) => [...waysOf(w, new Set())])).filter((x) => !isMine(x));
    if (ways.length) doubt = new RegExp(`(?<![\\p{L}\\d])(?:${ways.map(esc).join("|")})(?![\\p{L}\\d])`, "gu");
  }
  return {
    client: clientWho ? best(clientWho) : null,
    companies: long([...companies].filter((f) => !spoken(f))).slice(0, byRead.length ? 80 : 40),
    contact: contactWho ? long(formsOf(contactWho)) : [],
    people: long(clientPeople.filter((w) => w !== contactWho).flatMap(formsOf)).slice(0, 60),
    ...(sent.size ? { sent: long([...sent].flatMap(formsOf)) } : {}),
    real: new Set(clientPeople.filter((w) => w !== contactWho && isReal(w)).flatMap(formsOf)),
    // "Larkfield 400" is a product of theirs. "Larkfield" alone is still the client.
    others: long([...readOthers.flatMap((x) => [x, ...toks(x).filter((q) => strong(kind(q.t)) && !ownWords.has(low(q.t)) && !isFirstName(q.t) && !FIRMISH.has(low(q.t))).map((q) => bare(q.t))]), ...unlisted.flatMap(formsOf).filter((f) => (/\s/.test(f) || !isWord(f)) && !SHORT_ONLY.test(f))].filter((x) => !mineWords.has(low(x)) && !isTool(x) && !companies.has(x))).slice(0, 80),
    plain: new Set([...(contactWho ? formsOf(contactWho) : []), ...clientPeople.flatMap(formsOf)].filter((f) => !/\s/.test(f) && isWord(f))),
    contacts: long(contacts).slice(0, 60),
    ownContacts: long(ownContacts).slice(0, 20),
    persons: [...new Set([...(contactWho ? [contactWho] : []), ...clientPeople.filter((w) => w !== contactWho), ...sent].map((w) => [...w.forms.keys()].map((f) => f.replace(/^(?:dr|mr|ms|mrs|mx|prof|rev|hon)\.?\s+/i, "")).sort((a, b) => toks(b).length - toks(a).length || b.length - a.length)[0]))].slice(0, 40),
    // "larkfield-prod" is a way of writing the client, not one more company of theirs.
    firms: [...kin].filter((w) => w === clientWho || !byRead.includes(w) || /^[\p{Lu}\d][\p{L}\d&'’., -]*$/u.test(best(w))).map(best),
    own: { people: long([...own.people, ...mine.filter(isPerson).flatMap(formsOf)]), firms: long([...own.firms, ...mine.filter((w) => !isPerson(w)).flatMap((w) => [...w.forms.keys()])]) },
    maybe,
    sure,
    maker: own.firms.length ? own.firms.find((f) => !given.has(f)) ?? null : mine.filter((w) => maker(w) && w.sort === "firm" && !/^\p{Lu}+$/u.test(best(w))).sort((a, b) => b.mine - a.mine).map(best)[0] ?? null,
    strange,
    said: saidIn,
  };
}
