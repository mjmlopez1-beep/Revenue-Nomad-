/**
 * Find open fractional GTM roles for the weekly scan, on top of the job crawler's sources and
 * scoring (lib/crawler). The scan stores what this returns as open roles, hides those companies
 * until a member unlocks them, and closes a role when its posting stops showing up.
 *
 * What gets through:
 *  - listings only, never discussion threads
 *  - work that is itself fractional, interim, freelance or contract: the title says so (or names
 *    an advisor seat), the board lists only fractional work, or a sentence in the body says the
 *    role itself is, with no full-time tell in the posting (workSignal in lib/crawler/score.ts).
 *    A leadership seat (Director and above, lib/seniority.ts) counts too when its title says
 *    part-time, temporary, outsourced, on-demand or virtual C-level ("Part-time VP Marketing",
 *    "Outsourced CFO", "vCMO"), or when the board's own employment type says part-time, contract,
 *    freelance, temporary or interim (leadershipWork). Remote, "trusted advisor", "consultative",
 *    part-time in a body, days or hours a week, an hourly rate and "contract" about customers
 *    never count on their own, and part-time below Director never counts.
 *  - GTM seats at any level, and seats outside GTM (a fractional CFO, CTO or Head of People) at
 *    Director and above only: a title outside GTM below Director ("School Staffing Coordinator")
 *    is left out even when its posting mentions sales
 *  - posted in the last 60 days (postings with no date are kept)
 *  - a real, named poster, so no "Confidential", no "A Series B startup" and no job boards. A
 *    recruiter, staffing firm, marketplace or talent network is kept under its own name with its
 *    kind (lib/oppKind.ts): demand only when it names a client engagement, never a company hiring
 * One role per company and title, at most MAX_ROLES, newest first. A source that fails or
 * hangs is reported with its error and never fails the scan.
 */
import type { JobFunction, RawJob } from "../types";
import type { ScanCollectResult, ScanRole, ScanScreenedOut, ScanSourceResult } from "../scanTypes";
import { ENGAGEMENT_TYPES, FUNCTIONS, GTM_FUNCTIONS, clinicalLead, cut, functionOf, openFunction } from "../tableFields";
import { scoreJob, workSignal, type ScoredTags, type WorkSignal } from "../crawler/score";
import * as remotive from "../crawler/sources/remotive";
import * as remoteok from "../crawler/sources/remoteok";
import * as weworkremotely from "../crawler/sources/weworkremotely";
import * as greenhouse from "../crawler/sources/greenhouse";
import * as fractionaljobs from "./sources/fractionaljobs";
import * as findfractionaljobs from "./sources/findfractionaljobs";
import * as freehire from "./sources/freehire";
import { postedValue } from "../rates";
import { breathe } from "../stateCopy";
import { bestPosting, cleanCompany, cleanTitle, companyDomain, companyKey, describedCompany, plain, posterKindOf, postingText, roleKey, sameRoleTitle } from "./clean";
import { TEACHING_WORK, isAssociateLead, isDirectorPlus, isGtmFunction, isLeaderSeat, juniorPay, keepsNonGtm } from "../seniority";
import { classifyListing, repostCounts, REPOST_FUNCTIONS } from "../oppKind";

/** A raw posting, plus facts a board gives as fields of their own instead of in the text. */
export interface ScanRawJob extends RawJob {
  /** The board only lists fractional work, so every listing on it carries the signal. */
  fractionalBoard?: boolean;
  /** The board says it does not name the company, whatever stands in its place ("A Family Office"): left out. */
  unnamed?: boolean;
  /** A link the board labels as the company's own website. */
  companyUrl?: string;
  /** Rate as posted. */
  rate?: string;
  hoursPerWeek?: number;
  /** The hours as the board gives them when they are a range ("16-23"): then no one number is kept. */
  hoursRange?: string;
  /** The board's own function label for the listing ("Sales", "Marketing"). */
  functionHint?: string;
  /** The board's own employment type for the listing ("Part-time", "Contract", "freelance, part-time"). */
  employment?: string;
  /** Its source knows the poster is a recruiter or staffing firm. */
  recruiter?: boolean;
  /** The hire works for the poster's clients, and why (lib/scan/wide.ts benchCue): kept under the poster as a firm's listing. */
  bench?: string;
  /** The recruiter's posting is for one seat at one employer, and what says so (lib/scan/wide.ts clientCue). */
  via?: string;
  /** Filed under the function its title or `functionHint` names, never one its text mentions (the wide searches). */
  functionByTitle?: boolean;
  /** The function, where the title borrows another's word (lib/scan/wide.ts booksTitle). */
  functionIs?: string;
  /** Found by a first or late look back, not new this week (ScanRole.backlog). */
  backlog?: boolean;
  /** `url` is empty and this is where it was found: never shown, never opened (ScanRole.hiddenUrl). */
  hiddenUrl?: string;
  /** When its supplier last said it is open (ScanRole.confirmedAt). */
  confirmedAt?: string;
}

export interface ScanSource {
  name: string;
  fetchJobs: () => Promise<ScanRawJob[]>;
  /** Its own time limit, for a source that reads many feeds (lib/scan/sources/ats.ts). Else SOURCE_TIMEOUT_MS. */
  timeoutMs?: number;
  /** After fetchJobs: every feed it reads answered and was read, so no postings means none are up. */
  answered?: () => boolean;
}

/**
 * Boards that carry listings. Hacker News and Reddit are left out: they only return discussion
 * threads, which the scan never uses. Greenhouse reads the boards named in RN_GREENHOUSE_BOARDS.
 * findfractionaljobs.com is read through its public RSS feed. Career pages of companies on Merlin
 * (lib/scan/sources/ats.ts) are added by runScan in lib/table.ts, which knows the companies.
 */
export const SCAN_SOURCES: ScanSource[] = [fractionaljobs, remotive, remoteok, weworkremotely, greenhouse, findfractionaljobs];

/** SCAN_SOURCES, and freehire.me when its API plan key is set (RN_FREEHIRE_KEY, see lib/scan/sources/freehire.ts). */
export const scanSources = (): ScanSource[] => (freehire.configured() ? [...SCAN_SOURCES, freehire] : SCAN_SOURCES);

export const MAX_ROLES = 60;
export const STALE_DAYS = 60;
/** How long one source gets before the scan moves on without it. Each request inside has its own 15 second limit. */
export const SOURCE_TIMEOUT_MS = 25_000;

/**
 * bar: no GTM function anywhere in the posting. full-time: the work is not fractional, interim,
 * freelance or contract (see workSignal). not-gtm: the title names a seat outside GTM.
 * seniority: outside GTM and below Director (lib/seniority.ts), such as a "Staffing Coordinator"
 * whose posting mentions sales.
 */
export type SkipReason = "discussion" | "bar" | "full-time" | "not-gtm" | "seniority" | "stale" | "company" | "title";

const DAY = 24 * 3600 * 1000;

/* ---------- the fractional signal ---------- */

/** "Part-time", "Temporary" or "Temp" in a title: fractional or interim work when the seat is a leader's. */
const TITLE_PART_TIME = /\bpart[\s-]?time\b/i;
const TITLE_TEMPORARY = /\b(?:temporary|temp)\b/i;
/** Fractional by another name: "Outsourced CFO", "On-demand CMO", "Virtual CFO", "vCFO", "Outsourced VP of Sales". */
const TITLE_OUTSOURCED = /\b(?:outsourced|on[\s-]demand|virtual)\s+(?:c[a-z]{1,3}o|chief|vp|vice president|head of|director)\b|\bvc(?:fo|mo|ro|to|oo|io|so)\b/i;
/** A board's employment type that says the work is not a full-time job. "Full-time or part-time" says nothing. */
const FIELD_PART_TIME = /\bpart[\s_-]?time\b|\bparttime\b/i;
const FIELD_CONTRACT = /\b(?:contract(?:or)?|freelance(?:r)?|temporary|temp|interim|fractional|1099|consult(?:ant|ing)?|project[\s_-]?based)\b/i;
const FIELD_FULL_TIME = /\bfull[\s_-]?time\b|\bfulltime\b|\bpermanent\b|\bregular\b/i;

/**
 * A leadership seat whose wording or board field says the work is part-time, temporary or
 * outsourced (see the file's note), as its type. Null below Director, or for a 38+ hour week.
 */
export function leadershipWork(raw: Pick<ScanRawJob, "title" | "employment" | "hoursPerWeek"> & { description?: string }): WorkSignal | null {
  const title = plain(raw.title);
  if (raw.hoursPerWeek != null && raw.hoursPerWeek >= 38) return null;
  // Its pattern names the leader's seat itself ("Outsourced CFO", "vCMO").
  if (TITLE_OUTSOURCED.test(title)) return { type: "Fractional", where: "title" };
  if (!isDirectorPlus(title)) return null;
  if (TITLE_PART_TIME.test(title)) return { type: "Fractional", where: "title" };
  if (TITLE_TEMPORARY.test(title)) return { type: "Interim", where: "title" };
  const field = plain(raw.employment ?? "");
  if (!field) return null;
  // "Full-time, part-time" or "permanent, contract": the board doesn't say which. Nor when the posting itself says full-time.
  if (FIELD_FULL_TIME.test(field) || /\bfull[\s-]?time\b/i.test(plain(raw.description ?? ""))) return null;
  if (/\binterim\b|\btemp(?:orary)?\b/i.test(field)) return { type: "Interim", where: "body" };
  if (/\bfractional\b/i.test(field) || FIELD_PART_TIME.test(field)) return { type: "Fractional", where: "body" };
  if (FIELD_CONTRACT.test(field)) return { type: "Project", where: "body" };
  return null;
}

/**
 * The work itself is fractional, interim, freelance or contract, and which type that makes it.
 * The title decides first. A fractional-only board's listing counts unless it is a 38+ hour week.
 * Otherwise a sentence in the body has to say the role itself is, with no full-time tell.
 */
export function workOf(raw: Pick<ScanRawJob, "title" | "description" | "fractionalBoard" | "hoursPerWeek" | "employment">): WorkSignal | { type: "Fractional"; where: "board" } | null {
  const title = plain(raw.title);
  const signal = workSignal(title, String(raw.description ?? ""));
  if (signal?.where === "title") {
    // An Advisor seat the board itself lists as a full-time job is a grade, not advisory work.
    const field = plain(raw.employment ?? "");
    return signal.type === "Advisory" && FIELD_FULL_TIME.test(field) && !FIELD_PART_TIME.test(field) && !FIELD_CONTRACT.test(field) ? null : signal;
  }
  if (raw.fractionalBoard) return raw.hoursPerWeek != null && raw.hoursPerWeek >= 38 ? null : signal ?? { type: "Fractional", where: "board" };
  return signal ?? leadershipWork(raw);
}

/* ---------- function and type ---------- */

/**
 * Titles for seats outside GTM. A fractional CFO posting that mentions the sales team clears the
 * crawler's bar, so the title has the last word: one of these with no GTM word in it is left out.
 */
const NON_GTM_TITLE =
  /\b(?:cfo|cto|cio|ciso|coo|chro|cpo|clo|chief (?:financial|technology|technical|information|operating|operations|people|product|legal|medical|data|security|compliance|human resources|of staff)|finance|financial|fp&a|accounting|accountant|controller|bookkeep\w*|tax|audit\w*|payroll|treasury|engineer\w*|developer|programmer|architect|devops|software|data (?:scientist|engineer|analyst)|machine learning|it (?:manager|director|support|lead)|cyber\w*|security|hr|human resources|people|recruit\w*|talent|fund ?rais\w*|investor relations|capital rais\w*|billing|accounts receivable|revenue cycle|legal|counsel|attorney|lawyer|paralegal|compliance|product (?:manager|management|owner|lead|designer|design|director)|head of product|vp(?: of)? product|designer|ux|ui|creative director|art director|operations|supply chain|procurement|logistics|project manager|program manager|scrum|medical|clinical|nurse|physician|scientist|scientific|regulatory|lab|research(?:er)?|teacher|tutor|instructor|assistant|admin(?:istrator)?|office manager|editor|video|photograph\w*)\b/i;

/** The title itself names a GTM function (a CFO or CTO title names one outside GTM). The body is not consulted. */
export function gtmByTitle(title: string): boolean {
  if (AI_GTM.test(title)) return true;
  if (isGtmFunction(functionOf(title))) return true;
  return scoreJob({ title, company: "", url: "", source: "" }).functions.length > 0;
}

/** The crawler's tags, mapped to the table's functions. "GTM Leadership" is tried last. */
const TAG_FUNCTION: Record<JobFunction, string> = {
  Sales: "Sales",
  Marketing: "Marketing",
  RevOps: "RevOps",
  Growth: "Growth",
  Partnerships: "Partnerships",
  "Customer Success": "Customer Success",
  "GTM Leadership": "Sales",
};
/** Board labels that are not already one of the table's functions. */
const HINT_FUNCTION: Record<string, string> = {
  "sales leadership": "Sales",
  "business development": "Partnerships",
  "revenue operations": "RevOps",
  "sales operations": "RevOps",
  "marketing operations": "RevOps",
  "customer success & growth": "Customer Success",
  "account management": "Customer Success",
  "sales enablement": "Enablement",
  "demand generation": "Growth",
  "go-to-market": "Sales",
  gtm: "Sales",
  // Boards' labels for seats outside GTM.
  engineering: "Technology",
  tech: "Technology",
  it: "Technology",
  accounting: "Finance",
  "finance & accounting": "Finance",
  hr: "People",
  "human resources": "People",
  "people & culture": "People",
  "people operations": "People",
  ops: "Operations",
  "product management": "Product",
};
const AI_GTM = /\b(?:ai|genai|gen ai)\b.*\b(?:gtm|go[\s-]?to[\s-]?market)\b|\b(?:gtm|go[\s-]?to[\s-]?market)\b.*\b(?:ai|genai)\b|\bgtm engineer/i;
/** A function the table has (FUNCTIONS): a GTM one, or one outside GTM for a seat at Director and above. */
const known = (fn: string | null | undefined) => (fn && FUNCTIONS.includes(fn) ? fn : null);

/** The function an open role is filed under: its title's, its board's label, the posting's own work, else "Other". Never none, so every role is findable. */
export function roleFunction(title: string, tags: Pick<ScoredTags, "functions">, hint?: string): string {
  if (AI_GTM.test(title) && known("AI GTM")) return "AI GTM";
  const fromTitle = known(functionOf(title));
  if (fromTitle) return fromTitle;
  const other = openFunction(title);
  if (other !== "Other") return other;
  const clinical = clinicalLead(title);
  if (hint) {
    const h = hint.trim();
    const fromHint = known(FUNCTIONS.find((f) => f.toLowerCase() === h.toLowerCase())) ?? known(HINT_FUNCTION[h.toLowerCase()]) ?? known(functionOf(h));
    if (fromHint && fromHint !== "Other" && !(clinical && GTM_FUNCTIONS.includes(fromHint))) return fromHint;
  }
  // "CMO" in a posting's text is its Chief Medical Officer, not marketing.
  if (clinical) return other;
  const specific = tags.functions.find((t) => t !== "GTM Leadership") ?? tags.functions[0];
  return (specific ? known(TAG_FUNCTION[specific]) : null) ?? other;
}

const TYPE_WORDING: [string, RegExp][] = [
  ["Fractional", /\bfractional\b/i],
  ["Interim", /\binterim\b/i],
  ["Advisory", /\badvis(?:or|ory|er)s?\b/i],
  ["Project", /\b(?:contract(?:or)?|project(?:[\s-]based)?|freelance|consult(?:ant|ing)|1099)\b/i],
];

/** In a body, advisor and consulting words describe the job ("a trusted advisor to customers"), so only these set the type. */
const BODY_TYPE_WORDING = TYPE_WORDING.filter(([type]) => type !== "Advisory").map(([type, re]): [string, RegExp] =>
  type === "Project" ? [type, /\b(?:contract(?:or)?|project(?:[\s-]based)?|freelance|1099)\b/i] : [type, re]
);

/**
 * Fractional, Interim or Advisory, or Project for freelance and contract work. What says the work
 * is fractional decides (workSignal: the title first, then a body sentence about the role), then
 * the title's wording, then the body's. Advisor and consulting words in a body never set it.
 */
export function roleType(title: string, text: string): string {
  const signal = workSignal(title, text);
  if (signal && ENGAGEMENT_TYPES.includes(signal.type)) return signal.type;
  for (const [hay, wording] of [[title, TYPE_WORDING], [text, BODY_TYPE_WORDING]] as const) {
    for (const [type, re] of wording) if (re.test(hay) && ENGAGEMENT_TYPES.includes(type)) return type;
  }
  return "Fractional";
}

/* ---------- rate and hours ---------- */

const MONEY = String.raw`[$€£]\s?\d{1,3}(?:,\d{3})*(?:\.\d+)?\s?k?`;
const MONTHLY_RATE = new RegExp(`${MONEY}(?:\\s*(?:[-–—]|to)\\s*(?:${MONEY}|\\d{1,3}(?:,\\d{3})*\\s?k?))?\\s*(?:\\/\\s*|per\\s+|a\\s+)(?:month|mo)\\b`, "i");

/** An hourly rate as postings write one: "$75/hour", "$75.00 per hour", "$125 to $150 an hour", "$20-40/hr". */
const HOUR_MONEY = String.raw`[$€£]\s?\d{2,3}(?:\.\d{1,2})?`;
const HOURLY_RATE = new RegExp(`(${HOUR_MONEY}(?:\\s*(?:[-–\\u2014]|to)\\s*[$€£]?\\s?\\d{2,3}(?:\\.\\d{1,2})?)?)\\s*\\+?\\s*(?:usd|cad|aud)?\\s*(?:\\/\\s*|per\\s+|an?\\s+)(?:hour|hr)\\b`, "gi");
/** Money that is not this job's pay: what clients are billed, saved or charged. */
const NOT_PAY = /\b(?:clients?|customers?|patients?|bill(?:s|ed|ing)?|charges?|charged|saves?|saving|worth|value|valued)\b[^.;$€£]{0,40}$/i;
/**
 * The one hourly rate the posting's words give, or "" when they give two different ones (which is this job's is a guess),
 * or null when they give none.
 */
function hourlyIn(text: string): string | null {
  const found = [...text.matchAll(HOURLY_RATE)].filter((m) => !NOT_PAY.test(text.slice(Math.max(0, m.index - 60), m.index))).map((m) => `${m[1].replace(/\s*(?:[-–\u2014]|\bto\b)\s*/i, "–").replace(/\s+/g, "").replace(/\.0+(?=\D|$)/g, "").replace(/–(?=\d)/, `–${m[1].trim()[0]}`)}/hr`);
  const one = [...new Set(found)];
  return !one.length ? null : one.length === 1 ? one[0] : "";
}

/** "$150 - $200 /hour" -> "$150–$200/hr". */
function tidyRate(raw: string): string {
  const tidied = plain(raw)
    .replace(/\s*[-–—]\s*(?=[$€£\d])/g, "–")
    .replace(/\s*(?:\/|\bper\b|\ban?\b)\s*(?=(?:hour|hr|month|mo|week|wk|day|year|yr)\b)/gi, "/")
    .replace(/\/hours?\b/gi, "/hr")
    .replace(/\/months?\b/gi, "/mo");
  return postedValue("rate", cut(tidied, 60).trim()) ?? "";
}

/** The rate as posted, when one is stated with a currency: the board's own field, the crawler's hourly tag, or a monthly retainer in the text. */
export function roleRate(raw: ScanRawJob, tags: Pick<ScoredTags, "rate">, text: string): string | null {
  const stated = (v: string | undefined | null) => !!v && /[$€£]\s?\d/.test(v);
  if (stated(raw.rate)) return tidyRate(raw.rate!) || null;
  const hourly = hourlyIn(text);
  if (hourly !== null) return hourly || null;
  const monthly = text.match(MONTHLY_RATE);
  if (monthly) return tidyRate(monthly[0]) || null;
  if (stated(raw.salary) && /\/\s*(?:hr|hour|mo|month)\b|\bper (?:hour|month)\b|\bhourly\b|\bmonthly\b/i.test(raw.salary!)) return tidyRate(raw.salary!) || null;
  return null;
}

/** Hours the posting leaves open ("Hours: to be determined"): no number on file, whatever number the text holds elsewhere. */
const HOURS_OPEN = /\bhours?\b[^.;\n]{0,40}\b(?:tbd|to be (?:determined|decided|agreed|discussed)|flexible)\b|\b(?:tbd|to be determined)\b[^.;\n]{0,20}\bhours?\b/i;
/** A range of hours a week in words: "10 to 20 hours per week", "16-23 hrs/wk". */
const HOURS_RANGE = /\b(\d{1,2})\s*(?:[-–\u2014]|to)\s*(\d{1,2})\s*\+?\s*(?:hrs?|hours?)\s*(?:\/|per|a|each|every)?\s*(?:week|wk|weekly)\b/i;
const range = (lo: number, hi: number): number | "open" => (lo === hi && lo >= 1 && hi <= 80 ? lo : "open");

/**
 * Hours a week: the board's own field, or the posting's words ("15 hrs/wk", "2 days/wk"). A range or "to be determined" is
 * "open", never its middle: the middle is a number nobody said.
 */
export function roleHours(raw: ScanRawJob, tags: Pick<ScoredTags, "commitment">): number | "open" | null {
  const ok = (n: number) => (Number.isFinite(n) && n >= 1 && n <= 80 ? Math.round(n) : null);
  const said = /^(\d{1,2})-(\d{1,2})$/.exec(raw.hoursRange ?? "");
  if (said) return range(Number(said[1]), Number(said[2]));
  if (raw.hoursPerWeek != null) return ok(raw.hoursPerWeek);
  const text = plain(raw.description ?? "");
  if (HOURS_OPEN.test(text)) return "open";
  const words = HOURS_RANGE.exec(text);
  if (words) return range(Number(words[1]), Number(words[2]));
  const c = tags.commitment ?? "";
  const days = c.match(/^(\d)\s*days?\/wk$/);
  if (days) return ok(Number(days[1]) * 8);
  const hrs = c.match(/^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s*hrs?\/wk$/);
  if (hrs) return hrs[2] ? range(Number(hrs[1]), Number(hrs[2])) : ok(Number(hrs[1]));
  return null;
}

/* ---------- one posting ---------- */

/**
 * Turn one raw posting into a role, or say why it was left out. A posting left out because the
 * work is not fractional ("full-time") carries its key when it has one, so the scan can take
 * back a role an older, looser screen let in (see applyScan).
 */
export function screenJob(
  sent: ScanRawJob,
  now = Date.now()
): { role: ScanRole; skip?: undefined } | { role?: undefined; skip: SkipReason; key?: string; /** With "company": the role as it would be, if the name turns out to be a company's on file. */ unsure?: ScanRole } {
  const raw = { ...sent, description: postingText(sent.description) };
  if ((raw.kind || "listing") !== "listing") return { skip: "discussion" };

  const rawTitle = plain(raw.title);
  const body = plain(raw.description);
  const text = `${rawTitle} ${body}`;

  // The work itself has to be fractional, interim, freelance or contract.
  const work = workOf(raw);
  if (!work) {
    const company = cleanCompany(raw.company);
    const key = roleKey(company, cleanTitle(raw.title, company));
    return key.startsWith("::") || key.endsWith("::") ? { skip: "full-time" } : { skip: "full-time", key };
  }

  // And in a GTM function: the title names one, or the posting talks about one and the title is not a seat outside GTM.
  const tags = scoreJob(raw);
  const fnTags = raw.functionByTitle ? { functions: [] } : tags;
  // A Director-and-above seat outside GTM (Fractional CFO, Interim Head of People) is welcome too:
  // the owner opened the table to every function at that level.
  // So is a fractional or interim leader's seat with no such level ("Fractional Finance", or "Finance" on a fractional board).
  // From the raw title, since cleaning drops notes like "(Contract)".
  const type = work.where === "board" ? roleType(rawTitle, body) : work.type;
  const senior = isDirectorPlus(rawTitle) || isLeaderSeat(rawTitle, type) || isAssociateLead(rawTitle, type);
  if (!gtmByTitle(rawTitle) && !senior && tags.functions.length === 0) return { skip: "bar" };
  if (!gtmByTitle(rawTitle) && !senior && NON_GTM_TITLE.test(rawTitle)) return { skip: "not-gtm" };
  // Outside GTM, only a leader's seat (lib/seniority.ts, the bar "hiring now" uses too).
  if (!keepsNonGtm(rawTitle, roleFunction(rawTitle, fnTags, raw.functionHint), type)) return { skip: "seniority" };

  const hours = roleHours(raw, tags);
  const rate = roleRate(raw, tags, text);
  // A course to sign off, or work at $20 to $40 an hour below Director: no leadership seat, whatever its title borrows.
  if (TEACHING_WORK.test(rawTitle) || juniorPay(rawTitle, rate)) return { skip: "seniority" };

  let postedAt: string | null = null;
  const t = raw.postedAt ? new Date(raw.postedAt).getTime() : NaN;
  if (!Number.isNaN(t)) {
    if (now - t > STALE_DAYS * DAY) return { skip: "stale" };
    if (t <= now + DAY) postedAt = new Date(t).toISOString(); // a date in the future is a bad date
  }

  const company = cleanCompany(raw.company);
  const title = cleanTitle(raw.title, company);
  // No company at all (a nameless stand-in, a job board, a handle) is dropped. A recruiter, staffing firm, marketplace or
  // talent network is kept under its own name with its kind (lib/oppKind.ts), never counted unless it names a client engagement.
  const domain = companyDomain(company, { companyUrl: raw.companyUrl, url: raw.url, text: String(raw.description ?? "") });
  // The board says it names nobody, or the name only says what the company is: the store knows whether a company is called that.
  const unsure = !!raw.unnamed || (!domain && describedCompany(company));
  const poster = posterKindOf(company, { text: body, source: raw.source, title, site: unsure ? "unsure" : domain });
  if (!poster) return { skip: "company" };
  const key = roleKey(company, title);
  if (title.length < 3 || key.endsWith("::")) return { skip: "title" };

  // Who posted it and what it is (lib/oppKind.ts): a talent network's evergreen call is kept, with its kind, never counted as a client hiring.
  const opp = classifyListing({ company, domain, title: rawTitle, text: body, type, employment: raw.employment ?? null, intermediary: poster === "intermediary" || !!raw.recruiter });
  if (raw.bench && opp.kind === "direct") Object.assign(opp, { kind: "firm", poster: "firm", why: raw.bench });
  if (raw.via && (opp.kind === "staffing" || opp.kind === "direct")) Object.assign(opp, { kind: "via", why: raw.via });
  const role: ScanRole = {
    key,
    company,
    domain,
    title,
    function: raw.functionIs ?? roleFunction(title, fnTags, raw.functionHint),
    type,
    url: raw.url,
    source: raw.source,
    postedAt,
    rate,
    hoursPerWeek: typeof hours === "number" ? hours : null,
    ...(hours === "open" ? { hoursOpen: true as const } : {}),
    ...(opp.kind !== "direct" ? { kind: opp.kind, poster: opp.poster, kindWhy: opp.why } : {}),
    ...(raw.backlog ? { backlog: true as const } : {}),
    ...(raw.hiddenUrl && !raw.url ? { hiddenUrl: raw.hiddenUrl, ...(raw.confirmedAt ? { confirmedAt: raw.confirmedAt } : {}) } : {}),
  };
  return unsure ? { skip: "company", unsure: role } : { role };
}

/* ---------- many postings ---------- */

const detail = (r: ScanRole) => [r.domain, r.rate, r.hoursPerWeek, r.postedAt, r.function].filter((v) => v != null).length;
const posted = (r: ScanRole) => (r.postedAt ? Date.parse(r.postedAt) : 0);

/**
 * The same company: by website domain when both listings give one, else by cleaned name
 * (companyKey: legal suffixes, brackets, a leading "The", case and accents aside).
 */
export function sameCompany(a: Pick<ScanRole, "company" | "domain">, b: Pick<ScanRole, "company" | "domain">): boolean {
  if (a.domain && b.domain) return a.domain.toLowerCase().replace(/^www\./, "") === b.domain.toLowerCase().replace(/^www\./, "");
  const k = companyKey(a.company);
  return !!k && k === companyKey(b.company);
}

/**
 * Two listings are one role: the same company (sameCompany), the same function (a listing whose
 * function is unclear matches any), and titles that match once arrangement words, brackets and
 * tails are set aside (sameRoleTitle). "Founding Commercial Lead" on one board and "Founding
 * Commercial Lead (Fractional to Full Time), WMS / Supply Chain Software" on another are one.
 */
export function sameRole(a: Pick<ScanRole, "company" | "domain" | "title" | "function">, b: Pick<ScanRole, "company" | "domain" | "title" | "function">): boolean {
  if (a.function && b.function && a.function !== b.function) return false;
  return sameCompany(a, b) && sameRoleTitle(a.title, b.title);
}

/** Every listing's links, the first of each once. */
const linksOf = (group: ScanRole[]) => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of group)
    for (const u of [r.url, ...(r.urls ?? [])]) {
      const k = String(u ?? "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#]+$/, "");
      if (!u || !k || seen.has(k)) continue;
      seen.add(k);
      out.push(u);
    }
  return out;
};

/**
 * One role per key, and one per role listed twice (sameRole). The posting with the most detail
 * wins (then the newest), and takes any fact it lacks from the others, since they describe the
 * same seat. It keeps every listing's link in `urls`, and `url` is the company's own site or ATS
 * when one of them is there (bestPosting), else the winner's.
 */
export function dedupeRoles(roles: ScanRole[]): ScanRole[] {
  // Listings of one role: the same key, or sameRole. Union-find over buckets of one company name and of one domain.
  const parent = roles.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (i: number, j: number) => {
    const a = find(i);
    const b = find(j);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  };
  const buckets = new Map<string, number[]>();
  roles.forEach((r, i) => {
    for (const b of [`k:${r.key}`, `n:${companyKey(r.company)}`, r.domain ? `d:${r.domain.toLowerCase().replace(/^www\./, "")}` : ""]) {
      if (!b || b === "n:") continue;
      buckets.set(b, [...(buckets.get(b) ?? []), i]);
    }
  });
  for (const [b, ids] of buckets) {
    if (b.startsWith("k:")) {
      for (const i of ids.slice(1)) join(ids[0], i);
      continue;
    }
    for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) if (find(ids[x]) !== find(ids[y]) && sameRole(roles[ids[x]], roles[ids[y]])) join(ids[x], ids[y]);
  }
  const groups = new Map<number, ScanRole[]>();
  roles.forEach((r, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), r]));
  return [...groups.values()].map((group) => {
    const [best, ...rest] = [...group].sort((a, b) => detail(b) - detail(a) || posted(b) - posted(a));
    const merged = { ...best };
    for (const other of rest) {
      merged.domain ??= other.domain;
      merged.rate ??= other.rate;
      // Hours one copy gives as a range stay unsaid, whatever single number another copy shows.
      if (merged.hoursOpen || other.hoursOpen) (merged.hoursPerWeek = null), (merged.hoursOpen = true);
      else merged.hoursPerWeek ??= other.hoursPerWeek;
      merged.postedAt ??= other.postedAt;
      merged.function ??= other.function;
      // One listing's words can say what the others don't (an evergreen call, a named client): the role takes its kind.
      if (!merged.kind && other.kind) Object.assign(merged, { kind: other.kind, poster: other.poster, kindWhy: other.kindWhy });
    }
    const sources = [...new Set(group.flatMap((r) => [r.source, ...(r.sources ?? [])]))];
    if (sources.length > 1) merged.sources = sources;
    if (merged.backlog && group.some((r) => !r.backlog)) delete merged.backlog;
    const links = linksOf(group);
    if (links.length > 1) merged.urls = links;
    if (links.length > 1 || !best.url) merged.url = bestPosting([best.url, ...links], merged.domain) ?? best.url;
    // One copy has no link to show: its address still tells the copies apart, and the link of any other is the role's.
    const hidden = group.find((r) => r.hiddenUrl);
    if (hidden) merged.hiddenUrl = hidden.hiddenUrl;
    // Any copy with a link is listed today, so that is the word on whether it is open.
    if (merged.url) delete merged.confirmedAt;
    return merged;
  });
}

/** Newest first. Postings with no date go last, and more detail breaks a tie. */
const newestFirst = (roles: ScanRole[]) => [...roles].sort((a, b) => posted(b) - posted(a) || detail(b) - detail(a) || a.key.localeCompare(b.key));

/** screenJob for input that may be malformed: one bad posting is skipped, the rest of the board still counts. */
function screenSafely(raw: ScanRawJob, now: number): ScanRole | null {
  try {
    return screenJob(raw, now).role ?? null;
  } catch {
    return null;
  }
}

/**
 * The same posting listed by one poster under REPOST_FUNCTIONS functions or more ("Fractional CFO",
 * "Fractional CMO", "Fractional CTO" from one advisor network) is a call for talent: each listing a
 * direct client's would be reads as a talent network's (lib/oppKind.ts). Kept, never dropped.
 */
export function markReposts(roles: ScanRole[]): ScanRole[] {
  const n = repostCounts(roles);
  return roles.map((r) => {
    const fns = n.get(r) ?? 0;
    if (fns < REPOST_FUNCTIONS || (r.kind && r.kind !== "direct")) return r;
    return { ...r, kind: "network", poster: r.poster && r.poster !== "client" ? r.poster : "network", kindWhy: `the same posting is listed for ${fns} functions` };
  });
}

/** Screen raw postings from any number of boards: filter, dedupe, sort newest first and cap. */
export function rolesFromRaw(raws: ScanRawJob[], now = Date.now(), max = MAX_ROLES): ScanRole[] {
  const kept = raws.map((raw) => screenSafely(raw, now)).filter((r): r is ScanRole => r !== null);
  return newestFirst(markReposts(dedupeRoles(kept))).slice(0, max);
}

/* ---------- the scan ---------- */

const SCREEN_SLICE_MS = 20;

function errorText(e: unknown): string {
  if (!(e instanceof Error)) return String(e).slice(0, 200);
  if (e.name === "AbortError") return "Timed out";
  const cause = (e as { cause?: { code?: string; message?: string } }).cause;
  const why = cause?.code || cause?.message;
  return (why && !e.message.includes(why) ? `${e.message} (${why})` : e.message).slice(0, 200);
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${Math.round(ms / 1000)} seconds`)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/**
 * Run the scan. `roles` is capped at MAX_ROLES. `all` has every role that passed, newest first,
 * including any past the cap: that is what applyScan gets, so a role still posted is never taken
 * for gone because it did not fit this week (applyScan caps only the roles it newly opens).
 * `seenKeys` is the keys of `all`. A source with an `error` was not read at all: its roles are
 * unknown, not gone. `screenedOut` is every listing a board answered with that was left out
 * because the work is not fractional, so applyScan can take back a role an older screen let in.
 */
export async function collectOpenRoles(
  opts: { sources?: ScanSource[]; now?: number; timeoutMs?: number; max?: number } = {}
): Promise<ScanCollectResult & { all: ScanRole[]; seenKeys: string[] }> {
  const sources = opts.sources ?? scanSources();
  const now = opts.now ?? Date.now();
  const timeoutMs = opts.timeoutMs ?? SOURCE_TIMEOUT_MS;

  const settled = await Promise.allSettled(sources.map((src) => withTimeout(Promise.resolve().then(() => src.fetchJobs()), src.timeoutMs ?? timeoutMs)));

  const kept: ScanRole[] = [];
  const screenedOut: ScanScreenedOut[] = [];
  const stillUp: string[] = [];
  const unsure: ScanRole[] = [];
  const results: ScanSourceResult[] = [];
  let since = performance.now();
  for (const [i, res] of settled.entries()) {
    const source = sources[i].name;
    if (res.status === "rejected") {
      results.push({ source, fetched: 0, matched: 0, error: errorText(res.reason) });
      continue;
    }
    const raws = Array.isArray(res.value) ? res.value : [];
    let matched = 0;
    for (const raw of raws) {
      // Thousands of postings of a few pages each: the server's thread is given back every SCREEN_SLICE_MS (held for 7.7 seconds in one piece, Dec 24, 2026).
      if (performance.now() - since >= SCREEN_SLICE_MS) {
        await breathe();
        since = performance.now();
      }
      let out: ReturnType<typeof screenJob> | null = null;
      try {
        out = screenJob(raw, now);
      } catch {
        continue; // one bad posting is skipped, the rest of the board still counts
      }
      if (out.role) {
        kept.push(out.role);
        matched++;
      } else if ((out.skip === "company" || (out.skip === "stale" && raw.fractionalBoard)) && (raw.url || raw.hiddenUrl)) {
        // Listed today: a role on file under this link is still open, whatever the screen makes of the name now.
        stillUp.push(String(raw.url || raw.hiddenUrl));
        if (out.unsure) unsure.push(out.unsure);
      }
      else if (out.skip === "full-time" && out.key) screenedOut.push({ key: out.key, url: String(raw.url || raw.hiddenUrl || ""), source: String(raw.source || source) });
    }
    results.push({ source, fetched: raws.length, matched, ...(!raws.length && sources[i].answered?.() ? { empty: true as const } : {}) });
  }

  const all = newestFirst(markReposts(dedupeRoles(kept)));
  return { roles: all.slice(0, opts.max ?? MAX_ROLES), all, sources: results, seenKeys: all.map((r) => r.key), screenedOut, ...(stillUp.length ? { stillUp } : {}), ...(unsure.length ? { unsure: markReposts(dedupeRoles(unsure)) } : {}) };
}
