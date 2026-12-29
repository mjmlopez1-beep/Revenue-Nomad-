/**
 * More open roles for the scan (RN_JOBS_WIDE=1, off by default), and each board's own off switch (RN_JOBS_OFF).
 *
 * This file is the rules only, with nothing read or sent:
 *  - jobsWide(): the switch. Off, every page and answer is as it was.
 *  - offBoards(): RN_JOBS_OFF="remotive,indeed,greenhouse,some-board.com" takes a board out on every route the day it asks
 *    Merlin to stop: its source, its links under any other source, Firecrawl's reading of it, and its open roles on file.
 *  - wideScreen(): what the two wide searches (lib/scan/sources/wide.ts) bring that is no fractional or interim leader's
 *    seat. They search every employer in the country by title, so "Interim Director" is a hospital's nursing director or a
 *    school's band director as often as a company's. It runs before the screen every role goes through (screenJob), and only
 *    ever takes a posting away.
 *  - benchCue(): the posting is a firm hiring fractionals for its own clients. It is kept under the firm, labeled as the
 *    scan labels any firm's (lib/oppKind.ts), and never counts as a company hiring.
 */
import { bodyWork, FULL_TIME_TELLS, sentencesOf } from "../crawler/score";
import { isDirectorPlus, isGtmTitle, roleLevel } from "../seniority";
import { noOpenTag, plain } from "./clean";

type Env = Record<string, string | undefined>;
export const jobsWide = (env: Env = process.env): boolean => env.RN_JOBS_WIDE === "1" && !!env.FIRECRAWL_API_KEY?.trim();

/* ---------- a board's off switch ---------- */

/** Where a board's own pages are, for the ones known by a name. A name with a dot in it is a website. */
const BOARD_SITES: Record<string, string[]> = {
  fractionaljobs: ["fractionaljobs.io"],
  findfractionaljobs: ["findfractionaljobs.com"],
  remotive: ["remotive.com", "remotive.io"],
  remoteok: ["remoteok.com", "remoteok.io"],
  weworkremotely: ["weworkremotely.com"],
  freehire: ["freehire.me"],
  indeed: ["indeed.com"],
  hirebase: ["hirebase.org"],
  greenhouse: ["greenhouse.io", "grnh.se"],
  lever: ["lever.co"],
  ashby: ["ashbyhq.com"],
  workable: ["workable.com"],
  smartrecruiters: ["smartrecruiters.com"],
  recruitee: ["recruitee.com"],
  personio: ["personio.de", "personio.com"],
  breezy: ["breezy.hr"],
  teamtailor: ["teamtailor.com"],
  jazzhr: ["applytojob.com", "jazz.co", "jazzhr.com"],
  bamboohr: ["bamboohr.com"],
  pinpoint: ["pinpointhq.com"],
  rippling: ["rippling.com"],
};
export interface OffBoards {
  /** Anything is switched off at all. */
  any: boolean;
  /** The scan's name for a source ("remotive", "careers:greenhouse"). */
  source: (name: unknown) => boolean;
  /** A page or feed on a switched-off board's site. */
  link: (url: unknown) => boolean;
}
const NONE: OffBoards = { any: false, source: () => false, link: () => false };
const hostOf = (raw: unknown): string => {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s.replace(/^\/+/, "")}`).hostname.toLowerCase();
  } catch {
    return "";
  }
};
const onSite = (host: string, sites: Iterable<string>) => {
  for (const x of sites) if (host === x || host.endsWith(`.${x}`)) return true;
  return false;
};
let read: { raw: string; off: OffBoards } | null = null;
/** The boards switched off now, by RN_JOBS_OFF: names or websites, separated by commas or spaces. Works with RN_JOBS_WIDE on or off. */
export function offBoards(env: Env = process.env): OffBoards {
  const raw = env.RN_JOBS_OFF ?? "";
  if (!raw.trim()) return NONE;
  if (read?.raw === raw) return read.off;
  const names = new Set(raw.toLowerCase().split(/[\s,;]+/).filter(Boolean).map((x) => x.replace(/^careers:/, "").replace(/^www\./, "")));
  const sites = new Set([...names].flatMap((n) => Object.values(BOARD_SITES).find((l) => l.includes(n)) ?? BOARD_SITES[n] ?? (n.includes(".") ? [n] : [])));
  for (const [n, l] of Object.entries(BOARD_SITES)) if (l.some((x) => names.has(x))) names.add(n);
  const off: OffBoards = {
    any: names.size > 0,
    source: (name) => names.has(String(name ?? "").toLowerCase().replace(/^careers:/, "")),
    link: (url) => sites.size > 0 && onSite(hostOf(url), sites),
  };
  read = { raw, off };
  return off;
}

/* ---------- links ---------- */

/** A LinkedIn page: never shown as a posting, never named, never read. */
export const isLinkedIn = (url: unknown): boolean => onSite(hostOf(url), ["linkedin.com", "lnkd.in"]);
/** A posting's link without the words a job site adds to count its clicks ("?source=Indeed_Feed", "utm_source"). */
export function tidyLink(raw: unknown): string {
  try {
    const u = new URL(String(raw ?? "").trim());
    if (!/^https?:$/.test(u.protocol)) return "";
    for (const k of [...u.searchParams.keys()]) if (/^(?:utm_\w+|source|src|gh_src|lever-source|jobboardsource|ref|referrer)$/i.test(k)) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return "";
  }
}

/* ---------- what is no fractional or interim leader's seat ---------- */

export type WideSkip = "clinical" | "school" | "church" | "not a leader" | "another trade" | "jet or property share" | "temporary homes or staff" | "product or page, not a job" | "public office";

/** Bedside and lab work, and the seats that run a ward: a nurse's or clinician's job, whatever its level. */
const CLINICAL =
  /\b(?:nurs(?:e|es|ing)|r\.?n\.?|lpn|don|adon|cno|cnio|cmo\/medical|physicians?|surg(?:ery|ical|eon)|perioperative|cath(?:eterization)?|imaging|radiolog\w*|laborator(?:y|ies)|patholog\w*|pharmac(?:y|ist|ies)|therap(?:y|ist|ists|ies)|rehab(?:ilitation)?|patients?|oncolog\w*|cardi(?:ac|ology|ovascular)|women'?s (?:health|services)|maternal|labor (?:and|&) delivery|obstetric\w*|ob\/?gyn|neonatal|nicu|icu|emergency (?:services|department|room)|case management|care management|clinical|clinics?|medical (?:director|officer|staff|services|assistant|coding)|chief medical|health information|him director|infection|quality (?:and|&) patient|hospice|home health|skilled nursing|snf|assisted living|senior living|memory care|long[- ]term care|dialysis|behavioral health|mental health|psychiatr\w*|dental|veterinar\w*|respiratory|wound|sterile processing|trauma|transplant|acute|inpatient|outpatient|ambulatory|anesthesia\w*|epidemiolog\w*|dietar?y|dietitian|clinician|laser|aesthetic\w*|med ?spa|injector|caregiv\w*|cvicu|\w?icu|resident care|health services|wellness director|bcba|residential (?:director|services)|nursing home|lnha|administrator in training)\b/i;
/** A school's or college's own seats: teaching, students, sport and the arts. Its finance, technology or people leader stays (OFFICE). */
const SCHOOL =
  /\b(?:multilingual|learners?|financial aid|band|orchestra|choir|choral|chorus|theat(?:er|re)|drama|athletics?|coach(?:es)?|football|basketball|soccer|volleyball|softball|baseball|lacrosse|wrestling|swim(?:ming)?|tennis|cheer\w*|principal(?!,)|superintendent|(?:lower|middle|upper|high|elementary) school|school|schools|preschool|pre-?k|child ?care|early childhood|daycare|special education|pupil|students?|curriculum|instruction(?:al)?|teach\w*|professor|faculty|dean|provost|academic\w*|academy|campus|residence life|admissions?|enrollment|registrar|librar(?:y|ian|ies)|tutor\w*|instructor|education|learning center|camp|youth|recreation|museum|residency|graduate medical|bursar|alumni|chancellor|president of the college)\b/i;
const CHURCH = /\b(?:church|pastor\w*|minist(?:er|ry|ries)|worship|parish|diocese|chaplain\w*|faith formation|music director|director of music|organist|youth group|liturg\w*|rabbi|cantor|synagogue|congregation\w*|episcopal|bishop)\b/i;
/** Fractional ownership: a share of a jet, a home or a building, and the people who sell or service it. */
const SHARE = /\b(?:jets?|aircraft|aviation|flight|pilots?|captain|first officer|charter|helicopter|yachts?|timeshare|fractional (?:ownership|real estate|property|title|shares?|interests?|homes?|aircraft|investing)|vacation (?:club|ownership)|title (?:research|examiner|abstract\w*)|landman|mineral)\b/i;
const HOMES_OR_STAFF = /\b(?:interim (?:housing|shelter|healthcare|health ?care|staffing|recruit\w*|homes?)|housing|shelter|homeless\w*|staffing (?:manager|coordinator|specialist)|recruit(?:er|ing|ment)|(?:interim|fractional) (?:talent|executive) (?:partner|search)|interim (?:services|solutions|leadership) (?:sales|consultant|manager))\b/i;
/** Hourly, trade, store, site and safety work that carries a leader's word in its title. */
const TRADE =
  /\b(?:air traffic|plc|document control\w*|traffic control\w*|controls? (?:engineer|technician|tech)|inventory control\w*|cost controller|quality control\w*|pest control|store|retail|merchandis\w*|cashier|barista|chef|culinary|kitchen|food (?:service|and beverage|& beverage)|restaurant|bartend\w*|banquet|catering|housekeep\w*|front desk|hotel|spa|salon|stylist|fitness|gym|yoga|pilates|lifeguard|aquatics?|maintenance|custodia\w*|janitor\w*|groundskeep\w*|warehouse|forklift|driver|dispatch\w*|construction|superintendents?|foreman|estimator|electric(?:al|ian)|plumb\w*|hvac|weld\w*|mechanic\w*|machin(?:e|ist)|plant manager|production (?:manager|director|supervisor)|security (?:guard|officer|director of)|funeral|event staff|brand ambassador|demonstrator|canvass\w*|door[- ]to[- ]door|call center|scheduler|receptionist|secretar\w*|clerk|data entry|paralegal|interpreter|translator|photographer|videographer|casting|film|radio|news|sports?|game|museum|stage|dance|music|art|activities|life enrichment|volunteer\w*|bus|transit|transportation (?:director|manager)|parking)\b/i;
/** "Controller" of something that is no company's books, and counter or season work on a shop floor. */
const NEVER = /\b(?:air traffic|plc|(?:document|traffic|inventory|quality|pest|cost|motion|logic) control\w*|seasonal|beauty sales|counter (?:sales|manager)|mall|sales lead,? part[- ]time|part[- ]time sales lead|facilit(?:y|ies)|plant operations)\b|\b(?:interim|TRA|contract) (?:OR|ER) director\b/i;
/** A town's, a police force's or a court's own seats. A public body's finance, technology or people leader stays (OFFICE). */
const PUBLIC = /\b(?:police|sheriff|reentry|fire (?:chief|department|marshal)|city (?:manager|clerk|attorney|council)|town (?:manager|administrator|clerk)|county (?:manager|administrator|clerk)|village (?:manager|administrator)|public works|public health|parks|probation|corrections?|jail|court|elections?|assessor|treasurer-collector|emergency management|utilities director|planning (?:and|&) zoning|zoning|building official|social services|child support|tribal)\b/i;
/** A service or a line of business that uses these words, not a person's seat. */
const NOT_A_SEAT = /\b(?:ocio|outsourced (?:cio|chief investment|investment|accounting|bookkeeping|sales (?:rep|agent)|services|crm|it (?:services|support))|(?:cfo|cmo|coo|cto|cro|ciso|cio|chro|c-?suite|executive) (?:services|solutions|practice|advisory services)|talent (?:pool|community|network|pipeline)|general application|future (?:openings?|opportunit\w*)|expression of interest|webinar|workshop|course|certificat(?:e|ion) program)\b/i;

/** The word is about something else than the seat: small motors, a quarter's accounts, or the line of business a permanent leader runs. */
const OTHER_SENSE =
  /\bfractional[- ](?:horse ?power|hp|motors?|distillation|crystalli[sz]ation|laser|reserve|dosing|flow|derivatives?|units?|cores?)\b|\binterim (?:(?:condensed |consolidated |unaudited )*financials?(?: (?:statements?|reports?|reviews?|results))?(?=\s*(?:$|[,)|/&-]|and\b))|(?:condensed |consolidated |unaudited )*financial (?:statements?|reports?|results|reviews?)|statements?|(?:reporting )?periods?|results|audits|reviews|storage|fixation)\b|\b(?:director|head|vp|vice president|manager|leader|president|chief|officer|lead|partner)[, -]+(?:of|for)(?: the| our)? (?:fractional|interim)\b/i;

/** The seat's own work is an office function every company has: kept at a hospital, a school, a city or a church too. */
const OFFICE =
  /\b(?:cfo|cto|cio|ciso|cmo|cro|coo|chro|cpo|clo|ceo|chief (?:financial|finance|technology|information|digital|data|security|marketing|revenue|growth|commercial|operating|operations|people|human resources|hr|legal|product|executive|development|strategy|administrative|business|accounting|compliance|of staff|customer|communications?|brand|ai|transformation|talent|experience)|finance|financial|accounting|controller|comptroller|treasur(?:y|er)|budget|payroll|audit|fp&a|human resources|hr|people|talent|information technology|information security|it|cyber\w*|technology|data|software|engineering|marketing|communications?|sales|revenue|growth|business development|partnerships?|product|legal|general counsel|counsel|compliance|procurement|supply chain|development|advancement|fundrais\w*|operations|administrat(?:ion|ive)|executive director|program officer|programs|business services|labor relations|employee relations|applications|president|strategy|transformation|customer success)\b/i;
/** Words OFFICE shares with a ward or a classroom ("Director of Clinical Operations", "Student Finance Counselor"): the ward's or the classroom's word decides. */
const OFFICE_FIRM =
  /\b(?:cfo|cto|cio|ciso|chro|coo|chief (?:financial|finance|technology|(?:business )?information(?: security)?|human resources|people|marketing|revenue|operating|legal|executive|accounting|administrative|development|strategy|communications?)|finance|financial (?:officer|operations|planning|reporting)|accounting|controller|comptroller|human resources|hr|information technology|it|marketing|communications?|general counsel|payroll|budget|(?:business )?information security|business services|business operations|labor relations|employee relations|enterprise applications)\b/i;
const NOT_LEADER = /\b(?:specialist|analyst|associate|assistant|coordinator|reviewer|rep(?:resentative)?s?|agent|clerk|bookkeeper|accountant|recruiter|developer|engineer|designer|administrator|technician|intern|trainer|annotator|writer|editor|support|staff|sdr|bdr|account executive|supervisor|buyer|planner|counselor|worker|aide|tester|auditor|preparer|processor)\b/i;
const LEADER = /\b(?:chief|c[a-z]{1,2}o|ciso|chro|v?c[fmrtio]o|vp|svp|evp|vice president|president|head|director|controller|comptroller|general counsel|partner|leader(?:ship)?|lead|executive|principal|managing|treasurer|gm|general manager|security officer|counsel)\b/i;

/**
 * Why a posting from the wide searches is no fractional or interim leader's seat, or null when it may be one. By its title
 * and its employer's name: the posting's text is not read for this, because every company's text says "clients", "health
 * benefits" and "school".
 */
export function wideScreen(x: { title: string; company?: string | null }): WideSkip | null {
  const raw = plain(x.title);
  // The place and the shift, in brackets or after the last bar, are not the seat.
  const title = raw.replace(/\([^)]*\)/g, " ").trim() || raw;
  const company = plain(x.company ?? "");
  if (NOT_A_SEAT.test(raw) || OTHER_SENSE.test(raw)) return "product or page, not a job";
  if (SHARE.test(raw) || /\b(?:air(?:share|craft|ways|lines?|charter)|jets?|aviation|vacat\w+|timeshare)\b/i.test(company)) return "jet or property share";
  const firm = OFFICE_FIRM.test(raw);
  if (NEVER.test(raw)) return "another trade";
  if (!firm && HOMES_OR_STAFF.test(raw)) return "temporary homes or staff";
  if (CHURCH.test(raw) && !firm) return "church";
  if (CLINICAL.test(title) && !firm) return "clinical";
  if (SCHOOL.test(title) && !firm) return "school";
  if (PUBLIC.test(title) && !firm) return "public office";
  if (TRADE.test(title) && !firm && !isGtmTitle(title)) return "another trade";
  // The executive director of a care home is its administrator, licensed to run the building.
  if (/\bexecutive director\b/i.test(title) && /\b(?:senior living|assisted living|memory care|senior care|nursing|rehab\w*|care cent(?:er|re))\b/i.test(company)) return "clinical";
  // "Interim Director" with nothing more, or a leader of something no company function names, at a hospital, school or city.
  if (!OFFICE.test(title) && !isGtmTitle(title)) {
    if (/\b(?:hospital|health(?:care)?|medical|clinic|care|nursing|rehab\w*|living)\b/i.test(company)) return "clinical";
    if (/\b(?:school|university|college|academy|isd|district|education)\b/i.test(company)) return "school";
    if (/\b(?:city|town|county|state|department) of\b|\bcounty\b/i.test(company)) return "public office";
  }
  const leads = LEADER.test(raw) || isDirectorPlus(title);
  const gtm = isGtmTitle(title);
  if (!leads && NOT_LEADER.test(title)) return "not a leader";
  if (!gtm && roleLevel(title, null) === "support") return "not a leader";
  // Below a leader, only fractional work in a go-to-market function, as on every other board: "Fractional Sales Manager",
  // "Growth Strategist (Fractional)". A line of business with its words ("Fractional Rental Revenue") names no seat.
  if (!leads && !(gtm && (SENIOR_GTM.test(title) || roleLevel(title.replace(/\b(?:fractional|interim|part[- ]time|contract|remote)\b/gi, " "), "Fractional") === "lead"))) return "not a leader";
  if (UNDER.test(raw)) return "not a leader";
  // "Senior Manager, CFO Advisory": the job is a manager's, and the office after it is a department.
  if (!gtm && /^(?:senior |sr\.? )?manager\b/i.test(title)) return "not a leader";
  // "Part-time" alone is every kind of hourly job: it counts for a leader of an office function, and for no program, house or club.
  if (/\bpart[- ]?\s?time\b/i.test(raw.replace(/[\u2010-\u2015]/g, "-")) && !/\b(?:fractional|interim|outsourced)\b/i.test(raw) && (!OFFICE.test(title) || PLACE_SEAT.test(raw))) return "not a leader";
  return null;
}
const PLACE_SEAT = /\b(?:program director|house director|safety director|area director|technical director|newscast|actuary|kids|prevention|club|fraternity|sorority)\b/i;
const SENIOR_GTM = /\b(?:managers?|consultants?|strategists?|advis[oe]rs?|marketers?|operators?|owner|expert)\b/i;
const UNDER = /\b(?:assistant|associate|deputy) (?:to |vice |director|vp|dean)|\b(?:executive|administrative|personal) assistant\b/i;

/** What a leader's seat is filed under when its title names no function Merlin knows by itself: the posting's text never decides (every posting mentions sales). */
export function wideHint(title: string): string | undefined {
  const t = plain(title);
  if (/\b(?:product (?:development|management|strategy)|(?:director|head|vp|vice president|chief)[, ]+(?:of )?product)\b/i.test(t)) return "Product";
  if (/\b(?:applications?|systems|epic|erp|crm|platform|infrastructure|cloud|artificial intelligence|a\.?i\.?)\b/i.test(t)) return "Technology";
  if (/\b(?:executive director|chief executive|president|general manager|managing director|chief of staff)\b/i.test(t)) return "Executive";
  if (/\b(?:audit|investor relations|capital|fundrais\w*|treasur\w*)\b/i.test(t)) return "Finance";
  if (/\b(?:program officer|programs|project management|pmo|supply chain|procurement|strategy|transformation|administrat\w+)\b/i.test(t)) return "Operations";
  if (/\b(?:design|creative|brand|communications?|public relations|pr|editorial)\b/i.test(t)) return "Marketing";
  if (/\b(?:labor|employee) relations\b/i.test(t)) return "People";
  if (/\bbusiness services\b/i.test(t)) return "Operations";
  return undefined;
}

/* ---------- a job type only its label says ---------- */

/** The title says the work is no ordinary job. "Director of Contract Sales" sells contracts. */
export const titleSaysWork = (title: string): boolean => /\b(?:fractional|interim|contract(?:or)?|freelance|part[- ]?time|temporary|outsourced|1099)\b/i.test(plain(title).replace(/[\u2010-\u2015]/g, "-").replace(/\bof contracts?\b|\bcontracts? (?=manag|sales|admin|negotiat|operations|compliance)/gi, " "));

/* A year's pay: from $30,000, with "a year" after it, "salary" before it, or equity, a bonus or benefits on top. */
const SUM = "(?:US)?\\$?\\s?(?:[3-9]\\d|[1-9]\\d\\d)(?:,\\d{3}(?:\\.\\d\\d)?|(?:\\.\\d+)?\\s?k)\\b(?:\\s?USD\\b)?";
const SUMS = `${SUM}(?:\\s*(?:-|to|and)\\s*${SUM})?`;
const YEARLY: RegExp[] = [
  new RegExp(`${SUMS}\\s*(?:base\\s+)?(?:(?:\\/|per|an?|each)\\s*(?:year|yr|annum)|annually|yearly|annual)\\b(?!\\s+(?:recurring|revenue|budget|spend|sales|contract))`, "gi"),
  new RegExp(`\\b(?:salary|compensation|pay|base|ote|earnings)\\b[^.!?$]{0,40}${SUMS}(?!\\s*(?:-|to|and)\\s*\\$?\\d)(?!\\s*(?:\\/|per|an?|each)\\s*(?:hour|hr|day|week|month|mo|quarter|project)\\b)(?!\\s*monthly)`, "gi"),
  new RegExp(`${SUMS}\\s*(?:base\\s*)?(?:plus|\\+|and|with|&)\\s*(?:[\\w-]+\\s+){0,2}(?:equity|bonus|benefits|commissions?|stock|options)\\b`, "gi"),
  // "$165K - $185K." and nothing else.
  new RegExp(`(?:^|[.!?:;])\\s*${SUM}\\s*(?:-|to)\\s*${SUM}(?=\\s*(?:[.,;]|$))`, "gi"),
];
/** Money that is not the hire's: "a budget of $200,000 per year". */
const NOT_PAY = /\b(?:budgets?|revenues?|arr|spend(?:ing)?|pipeline|funding|quota|deals?|raised)[\s:]*(?:(?:of|is|was|to|over|about|around|nearly|up|at|from|a|the)\s+){0,3}$/i;
const yearlyPay = (t: string): boolean => YEARLY.some((re) => [...t.matchAll(re)].some((m) => !NOT_PAY.test(t.slice(Math.max(0, m.index! - 50), m.index!))));

/** The same words as something a company sells: "health insurance software". */
const PRODUCT = /\b(?:(?:health|medical|dental|vision|life|disability)(?: insurance| benefits| coverage)?|employee benefits|pto|401\s?\(?k\)?) (?:software|platforms?|compan(?:y|ies)|industry|providers?|carriers?|markets?|products?|brokers?|startups?|sector|administration)\b/gi;
/** What an employer gives its employees. */
const BENEFITS = new RegExp(
  "(?:\\b401\\s?\\(?k\\)?|\\b403\\s?\\(?b\\)?|\\b(?:health(?:care)?|medical|dental|vision|life|disability)(?:,? (?:and |& )?(?:health|medical|dental|vision|life|disability))*,? (?:insurance|coverage|benefits)\\b|\\b(?:dental|vision) plans?\\b|\\b(?:medical|health), dental\\b|\\bpaid (?:time[- ]off|vacation|holidays?|sick|leave|parental|family)\\b|\\bpto\\b|\\b(?:parental|maternity) leave\\b|\\bunlimited (?:vacation|time off)\\b|\\b(?:employee|full|comprehensive|competitive|great|generous|excellent) benefits\\b|\\bbenefits package\\b|\\bplus (?:equity|benefits)\\b|\\bcompetitive (?:base )?salary\\b)",
  "i",
);
/** "No health insurance, 401(k) or paid time off": from there to the sentence's end, nothing is given. */
const NONE_GIVEN = /\b(?:no|without|not (?:eligible|entitled|include|included|offer|offered|provide|provided|come|receive)|(?:doesn'?t|don'?t|won'?t|isn'?t) (?:include|offer|provide|come|receive|eligible))\b(?:\s+[\w-]+){0,5}?\s+(?=(?:401|403|health|medical|dental|vision|life|disability|paid|pto|parental|employee|benefits))[^]*$/i;

const FEW = "(?:[1-9]|1\\d|2\\d|30|a few|two|three|four|five|six|eight|ten|twelve|fifteen|twenty)";
const FEW_HOURS = new RegExp(`\\b${FEW}(?:\\s*(?:-|to)\\s*${FEW})?\\s+(?:hours?|hrs?)\\s*(?:\\/|per|an?|each)\\s*(?:week|wk|month)\\b`, "i");
const OF_THE_WORK = /\b(?:role|position|engagement|commitment|contract|requires?|needs?|seeking|hiring|looking for|approximately|expect(?:ed)?)\b/i;
const TYPE_LINE = /\b(?:(?:job|employment|contract|engagement|position|work) type|commitment|engagement|employment|schedule)\s*:\s*(?:part[- ]time|contract(?:or)?|freelance|temporary|1099|fractional|interim)\b|\bcontract (?:length|duration|term)\s*:|(?:^|[.!?]\s+)(?:part[- ]time|contract|freelance)\s*(?:[,.(;]|$)/i;
const PART_TIME = /\bpart[- ]time\b/gi;
const CONTRACT_LEADER = /\bcontract (?=(?:c[a-z]o|chief|vp|vice president|head|director|leader)\b)/gi;
const HOURS_SAVED = /\b(?:sav(?:e|es|ing)|free(?:s|ing)? up|meetings?|training)\b/i;

/* A job for good, or one that turns into it: "a contract-to-hire job", "a permanent Head of Sales" (reviewer, Dec 2026). */
const NOT_A_DENIAL = "(?!(?:not|no|non|never|and|or|temporary|interim|become|becoming|part-time)\\b)";
const SEAT_IS = `\\b(?:this|the|our) (?:(?:role|position|job|opportunity|engagement|seat|hire|vacancy) )?is (?:an? )?(?:${NOT_A_DENIAL}[\\w-]+,? ){0,2}`;
const TO_HIRE_WORDS = "(?:contract|temp|temporary|interim|engagement)[- ]to[- ](?:hire|perm(?:anent)?)";
const A_JOB = "(?:role|position|job|opportunity|seat|hire)";
const GOOD_LEADER = "(?:c[a-z]o|chro|ciso|chief|vp|svp|evp|vice president|president|head|director|leader)";
/** "permanent sales leader", "permanent role", never "a permanent sales team" or "a permanent home for our data". */
const GOOD_SEAT = `permanent,? (?:(?!(?:teams?(?! lead)|staff|of|for|in|to|part)\\b)[\\w-]+,? ){0,4}?(?:${A_JOB}|${GOOD_LEADER})\\b`;
/** Said of this seat itself. */
const SEAT_FOR_GOOD = new RegExp(`${SEAT_IS}(?:${TO_HIRE_WORDS}\\b|${GOOD_SEAT}|permanent(?=\\s*(?:[.,;:!)|]|$)| (?:and|with|at|in|on|but|based|reporting)\\b))|\\b(?:job|employment|contract|position|work) type\\s*:\\s*(?:permanent|${TO_HIRE_WORDS})\\b(?! (?:or|and)\\b|\\s?[,/])`, "i");
/** "A permanent part-time role" is part-time work, however long it lasts. */
const PART_FOR_GOOD = /\b(?:permanent,? (?:(?:and|but) )?part[- ]time|part[- ]time,? (?:(?:and|but) )?\(?permanent)\b(?! (?:and|or|staff|staffing|teams?|people|employees|workers|leaders|jobs|roles|positions|placements?|c[a-z]o|services)\b)|\bpermanent (?:[\w-]+ ){0,5}?(?:role|position|job|c[a-z]o|head of \w+|director|leader)[\s,.;(-]+part[- ]time\b(?! (?:staff|teams?|people|c[a-z]o|services)\b)/i;
const FOR_GOOD: RegExp[] = [
  new RegExp(`\\b${TO_HIRE_WORDS}\\b`, "gi"),
  new RegExp(`\\b(?:seek(?:s|ing)?|hiring|hires|looking for|searching for|recruiting|needs?|wants?|adding|appoint(?:s|ing)?) (?:an?|(?:our|their|its|the) (?:first|next|new)) (?:[\\w-]+,? ){0,2}?${GOOD_SEAT}`, "gi"),
  new RegExp(`(?:^|[|*(\u2022])\\s*${GOOD_SEAT}|\\(permanent\\)`, "gi"),
  new RegExp(`\\b(?:an?|as our) ${GOOD_SEAT}|\\b(?:as|be|is) an? permanent (?:employee|member)\\b|\\bthis ${GOOD_SEAT}|\\bon a permanent basis\\b`, "gi"),
];
/** Right before it: the permanent leader is somebody still to come, or the words deny it. */
const STILL_TO_COME = /\b(?:while|until|till|during|before|after|ahead of|pending|once|when|as (?:we|they|it|the \w+) \w+|transition\w*|prepar\w*|hand(?:s|ing)? off|become|becoming|convert\w*|conversion|potential\w*|possib\w*|options?|may|might|could|lead(?:s|ing)? to|exten(?:d|sion)\w*|opportunit(?:y|ies) for|not|no|non|never|isn't|rather than|instead of|without)\b|n't(?: (?:need|seek|seeking|looking|for|searching|recruiting|a|have|offer|be|want|plan|expect|yet|now|currently|actively|really|to|hire|hiring)){0,5}\s*$|\b(?:cover(?:s|ing|age)?|fill(?:s|ing)? in|stand(?:s|ing)? in)(?: \w+){0,3}\s*$|\b(?:you will|you'll|to) (?:also |help \w+ )?(?:hire|recruit|find|build|fill|onboard|train)\b/i;
/** Or a firm says what it does for its clients: "we place people in contract, contract-to-hire and permanent jobs". */
const FIRM_SELLS = /\b(?:offer(?:s|ing)?|provid\w+|speciali[sz]\w+|plac(?:e|es|ing|ement|ements)|staffing|services?|solutions?|deliver\w*|connect\w*|help(?:s|ing)?|fill(?:s|ing)?|suppl(?:y|ies|ying))\b[^|]*$/i;
/** The same sentence goes on to the firm's own seat: "sells part-time CFO services and is hiring a permanent Head of Sales". */
const OF_ITS_OWN = /(?:\b(?:is|are|and|now|also|offer(?:s|ing)?(?: an?)?)|'re)\s*$/i;
const LISTED_BEFORE = /\b(?:direct[- ]hire|permanent|temporary|temp|contract|interim|fractional)\s*(?:,|and|or|&|\/|,\s*(?:and|or))\s*$/i;
const LISTED_AFTER = /^\s*(?:,|and|or|&|\/|,\s*(?:and|or))\s*(?:direct[- ]hire|permanent|temporary|temp|contract|interim|fractional)\b/i;
/** The seat itself is said to be for a time: the permanent one is another. */
const FOR_A_TIME = new RegExp(`\\b(?:this|the) (?:(?:role|position|job|opportunity|engagement|seat) )?is (?:an? )?(?:[\\w-]+,? ){0,2}?(?:interim|contract|temporary|fractional|part-time|freelance)\\b(?![- ]to[- ])|\\b\\d{1,2}[- ]months? (?:contract|engagement|assignment|project)\\b|\\bin the meantime\\b|(?<!\\b(?:that|who|firms|companies|clients|businesses|owners|teams) )\\b(?:seeking|hiring|looking for|needs?) an? (?:[\\w-]+ ){0,2}?(?:interim|contract|temporary|freelance|fractional) (?:[\\w-]+ ){0,4}?${GOOD_LEADER}\\b`, "i");
/** Right before "a permanent VP of Sales": somebody already there, or somebody the hire works with. */
const SOMEBODY_ELSE = /(?:\b(?:have|has|had|having|already|recently|just|\w+ed|found|brought in|chose|got|made|to|with|under|by|from|includes?|alongside|beside|between|support(?:s|ing)?|join(?:s|ing)?|employs?|keeps?|mentor(?:s|ing)?|coach(?:es|ing)?|brief(?:s|ing)?|advis(?:e|es|ing))|'ve|\byou(?:'ll| will| would)(?: also)?(?: be)?(?: \w+ing)?(?: for)?|\byour (?:new |direct )?(?:boss|manager|peer|counterpart|colleague|supervisor|mentor|client|partner|contact|lead) is)\s+$/i;
const NAMES_A_JOB = /^(?:,? [\w-]+){0,4}? (?:role|position|job|opening|opportunity|seat)\b/i;
/** Leave cover: the hire stands in for a person on leave. A benefit ("we cover your parental leave") is not that. */
const LEAVE = "(?:(?:maternity|paternity|parental|medical|family|sick|sabbatical|adoption|study|planned|extended) )";
/** What a leave is called: "a six-month", "the upcoming parental", "our Director's". Never "the West and never leave". */
const WHICH = `(?:${LEAVE}|(?:[\\w-]+[- ](?:month|week|day|year)|long|longer|short|upcoming|that|this|her|his|their|[\\w-]+'s) )`;
const NOT_THEIRS = "(?!(?:your|employees?|staff|paid|costs?|of|all|every|policy|policies)\\b)";
const COVER = new RegExp(
  [
    // "covering leave for our Director", "to cover the maternity leave of our Director"
    `(?<!\\b(?:benefits?|insurance|polic(?:y|ies)|plans?|programs?|we|we'll|we will|that|which) )\\b(?:cover|covers|covering)(?: for)? (?:(?:an?|the|our|their) )?${WHICH}{0,3}leave (?:for|of) (?:our|the|an?|their) (?:${NOT_THEIRS}[\\w-]+ ){0,4}?${GOOD_LEADER}\\b`,
    // "this role covers a parental leave", "you will be covering a six-month leave", "someone to cover maternity leave"
    `\\b(?:(?:you will|you'll|you are|you're|(?:this|the) (?:role|position|job|contract|engagement|assignment|hire)) (?:will )?(?:be )?(?:to )?(?:cover|covers|covering)|(?:someone|somebody|role|position|contract|engagement|assignment|${GOOD_LEADER}(?: of \\w+)?) (?:to cover|covering))(?: for)? (?:(?:an?|the|our) ${WHICH}{0,3}|${WHICH}{1,3})leave\\b(?! (?:requests?|rosters?|plans?|policy|policies|benefits?|budgets?|for (?:all|every|employees|staff)))`,
    // "Maternity leave cover.", "this is a parental leave cover", "a 6-month maternity cover"
    `(?<=^|[.!?;|(]\\s?|\\btype:\\s?|\\b(?:is|as|role|position|contract|engagement|months?) (?:an? )?)${LEAVE}(?:leave )?cover\\b(?!,| (?:is|are|and|for (?:all|every|employees?|staff|the team|you|your))\\b)`,
    `\\bleave cover for (?:our|the|an?) (?:[\\w-]+ ){0,3}?${GOOD_LEADER}\\b`,
    // "on a temporary contract from January, to cover a leave", "while the Director is on parental leave", "during the leave of the VP"
    `(?<!\\b(?:benefits?|insurance|polic(?:y|ies)|plans?|programs?|budgets?|pay|fund|funds) )\\bto cover an? ${WHICH}{0,3}leave\\b(?! (?:requests?|rosters?|plans?|policy|benefits?))`,
    `\\bwhile (?:our|the|their) (?:[\\w-]+ ){0,3}?${GOOD_LEADER}(?: of(?: [\\w-]+){1,3})? is (?:out )?on ${WHICH}{0,3}leave\\b`,
    `\\bduring (?:the |an? )?${WHICH}{0,3}leave (?:of|for) (?:our|the|their) (?:[\\w-]+ ){0,3}?${GOOD_LEADER}\\b`,
    // "filling in for our permanent Director"
    `(?<!\\b(?:we|we'll|we will|who|that) )\\b(?:covering|to cover|cover|covers|fill(?:s|ing)? in|stand(?:s|ing)? in|step(?:s|ping)? in) for (?:our|the|an?|their) (?:permanent|absent) (?:[\\w-]+ ){0,3}?${GOOD_LEADER}\\b`,
  ].join("|"),
  "gi",
);
/** The text itself says its own seat is not for good. "Not just a permanent role" does not. */
const NOT_THIS_SEAT = new RegExp(`\\b(?:this|the) (?:(?:role|position|job|opportunity|engagement|seat) )?(?:is not|isn't|is never) (?:an? )?permanent(?: ${A_JOB}\\b|(?=\\s*(?:[.,;:!)|]|$)))`, "i");
const NOT_WANTED = new RegExp(`(?:\\b(?:we|company|board|team)(?: (?:do|are|will|does|is) not|'re not| (?:do|are|wo|does|is)n't| no longer) (?:be )?(?:yet |currently |now |actively )?(?:need|want|hire|hiring|looking for|look for|seeking|seek|searching for|recruiting|after)|\\brather than|\\binstead of) (?:to hire )?(?:an? |our next )?permanent,? (?:[\\w-]+,? ){0,6}`, "gi");

const RANK: [RegExp, string][] = [[/\bchief (\w+) officer\b/g, "chief $1"], [/\bcro\b/g, "chief revenue"], [/\bcmo\b/g, "chief marketing"], [/\bcco\b/g, "chief commercial"], [/\bcfo\b/g, "chief financial"], [/\bcoo\b/g, "chief operating"], [/\bceo\b/g, "chief executive"], [/\b[se]?vp\b|\bvice president\b/g, "vp"]];
const RANKS = new Set(["chief", "vp", "head", "director", "leader", "president"]);
const NO_FUNCTION = new Set("of the a an and our new first next senior global regional contract contractor interim temporary part time freelance fractional permanent hands on officer".split(" "));
const seatOf = (name: string) => {
  const all = RANK.reduce((x, [re, to]) => x.replace(re, to), name.toLowerCase()).split(/[^a-z]+/).filter(Boolean);
  return { rank: all.find((w) => RANKS.has(w)), does: all.filter((w) => !RANKS.has(w) && !NO_FUNCTION.has(w)) };
};
/** The permanent words name the seat this posting hires for: "a permanent VP of Sales" in a posting for a VP of Sales. */
const namesSeat = (title: string, said: string): boolean => {
  if (/^\W*this permanent\b/i.test(said)) return true;
  const name = /\bpermanent,? ([\w-]+(?:,? [\w-]+){0,7})/i.exec(said)?.[1].split(/ (?:to|who|for|in|at|with|based|role|position|job|reporting|leading|that|on|is|from)\b/i)[0];
  if (!name) return false;
  const [a, b] = [seatOf(title), seatOf(name)];
  if (!a.rank || !b.rank || (b.rank !== "leader" && a.rank !== b.rank)) return false;
  return b.does.length ? b.does.some((w) => a.does.includes(w)) : b.rank !== "leader";
};
/** "This is a contract position." and no more. With more in the sentence ("... to steady the ship"), it may say why. */
const PLAIN_CONTRACT = /^(?:this|the) (?:(?:role|position|job|opportunity|engagement|seat) )?is (?:an? )?(?:contract|part-time|freelance|fractional)(?: (?:role|position|job|opportunity|engagement|seat|work))?\s*[.!]?$/i;
/** "This permanent role reports to our CEO": the seat itself, as a reader would hold it. */
const OWN_SEAT = /^this permanent\b[^.!?;]*? (?:reports to|is based|comes with|pays)\b/i;
/** The whole sentence is the posting's own headline: "Hiring a permanent VP of Sales", and nothing after it. "We are hiring one" may tell of somebody else. */
const OFFER_BEFORE = /^\W*(?:(?:now|currently) )?$/i;
const OFFER_AFTER = /^([^.!?;:]*)[.!]?$/;
const IS_LEADER = new RegExp(`${GOOD_LEADER}$`, "i");
/** "We don't need a permanent VP of Sales", in a posting for one: this seat is for a time. */
const notForGood = (t: string, title: string): boolean =>
  NOT_THIS_SEAT.test(t) || [...t.matchAll(NOT_WANTED)].some((m) => {
    const said = t.slice(m.index! + m[0].toLowerCase().lastIndexOf("permanent"), m.index! + m[0].length + 60);
    return (namesSeat(title, said) && !/^[^.,;:!]*? (?:who|that|to|without)\b/i.test(said)) || /^permanent,? (?:leader|hire|person|role|position)\s*(?:[.,;:!)]|$|(?:yet|now|right now|at this|this year|until|but)\b)/i.test(said);
  });
/** After the leader's word comes only the rest of this seat's name: "of Sales" and the end, never "soon", "too" or "in Ohio". */
const wholeOffer = (title: string, after: string): boolean => {
  const rest = OFFER_AFTER.exec(after)?.[1];
  return rest != null && seatOf(rest).does.every((w) => seatOf(title).does.includes(w));
};
const forGood = (all: string[], t: string, title: string): boolean => {
  if (PART_FOR_GOOD.test(t)) return false;
  if (SEAT_FOR_GOOD.test(t)) return true;
  // Said both ways, the contract has the last word: in words nobody can list, a posting may go on to say why a permanent leader
  // is hired too. Only when the two statements are all it says is the label wrong. A refused one is not read again.
  const both = FOR_A_TIME.test(t);
  if (both && !(all.length === 2 && all.some((s) => PLAIN_CONTRACT.test(s)))) return false;
  return all.some((s) => FOR_GOOD.some((re, form) => [...s.matchAll(re)].some((m) => {
    const before = s.slice(Math.max(0, m.index! - 80), m.index!);
    const after = s.slice(m.index! + m[0].length, m.index! + m[0].length + 60);
    if (STILL_TO_COME.test(before) || LISTED_BEFORE.test(before) || LISTED_AFTER.test(after) || (FIRM_SELLS.test(before) && !OF_ITS_OWN.test(before))) return false;
    if (IS_LEADER.test(m[0]) && SOMEBODY_ELSE.test(before) && !NAMES_A_JOB.test(after)) return false;
    if (!both) return true;
    return OWN_SEAT.test(m[0] + after) || (form === 1 && OFFER_BEFORE.test(s.slice(0, m.index!).slice(-200)) && wholeOffer(title, after) && namesSeat(title, m[0] + after));
  })));
};
/** Every pattern above that reads a posting's own text, so the check can time each one: a long posting must never hold up the web process. */
export const LABEL_PATTERNS: Record<string, RegExp> = {
  ...Object.fromEntries(YEARLY.map((re, i) => [`YEARLY ${i + 1}`, re])),
  NOT_PAY, PRODUCT, BENEFITS, NONE_GIVEN, FEW_HOURS, OF_THE_WORK, TYPE_LINE, PART_TIME, CONTRACT_LEADER, HOURS_SAVED,
  SEAT_FOR_GOOD, PART_FOR_GOOD, ...Object.fromEntries(FOR_GOOD.map((re, i) => [`FOR_GOOD ${i + 1}`, re])), STILL_TO_COME, FIRM_SELLS, OF_ITS_OWN, LISTED_BEFORE, LISTED_AFTER, FOR_A_TIME, SOMEBODY_ELSE, NAMES_A_JOB, PLAIN_CONTRACT, OWN_SEAT, OFFER_BEFORE, OFFER_AFTER, IS_LEADER, COVER, NOT_THIS_SEAT, NOT_WANTED,
};
/** The posting's own sentence says this work is part-time or on contract. */
function saysSo(t: string): boolean {
  // "A part-time CRO" and "a contract Head of Sales" are said the way "a fractional CRO" is.
  const same = t.replace(PART_TIME, "fractional").replace(CONTRACT_LEADER, "fractional ");
  return !!bodyWork(t) || !!bodyWork(same) || TYPE_LINE.test(t) || sentencesOf(t).some((s) => FEW_HOURS.test(s) && OF_THE_WORK.test(s) && !HOURS_SAVED.test(s));
}
/** A job board tags ordinary jobs "contract" and "part-time" (reviewer, Dec 2026). When only its label says so, the posting's own text has to agree: why it does not, or null. */
export function labelOnly(text: unknown, title = ""): "a yearly salary" | "full-time job" | "only its label says contract" | null {
  const t = noOpenTag(plain(noOpenTag(String(text ?? "")))).replace(/[\u2010-\u2015]/g, "-").replace(/\u2019/g, "'");
  if (yearlyPay(t)) return "a yearly salary";
  const all = sentencesOf(t);
  if (sentencesOf(t.replace(COVER, " ")).map((s) => s.replace(PRODUCT, " ").replace(NONE_GIVEN, " ")).some((s) => BENEFITS.test(s) || FULL_TIME_TELLS.test(s))) return "full-time job";
  if (forGood(all, t, title)) return "full-time job";
  return PART_FOR_GOOD.test(t) || t.search(COVER) >= 0 || notForGood(t, title) || saysSo(t) ? null : "only its label says contract";
}

/* ---------- a firm's own bench ---------- */

const BENCH: [RegExp, string][] = [
  [/\b(?:portfolio|roster|book|variety|range|mix) of (?:our )?(?:[\w-]+ ){0,5}clients\b/i, "the hire serves the firm's clients"],
  [/\b(?:multiple|several|various|numerous|two or more|two|three|four|five|2-\d|3-\d) (?:[\w-]+ ){0,3}(?:clients|client (?:companies|organizations|engagements|accounts|environments))\b/i, "the hire serves several of the firm's clients"],
  [/\b(?:seat|role|leader(?:ship)?|cfo|cmo|coo|cto|controller)s? (?:for|to|at) (?:its|our|the firm'?s) (?:[\w-]+ ){0,3}clients\b/i, "the hire serves the firm's clients"],
  [/\b(?:firm|organization|company|practice|provider|agency|collective|network) (?:providing|that provides|which provides|offering|that offers|of)\b[^.]{0,80}\b(?:fractional|outsourced|bookkeeping|accounting and financial|financial advisory|cfo services|controllers|cfos|cmos)\b/i, "the firm sells this work to its clients"],
  [/\b(?:lead|leads|leading|manage|handle) (?:multiple |our |several )?client engagements\b|\bjoin our (?:[\w-]+ ){0,3}consulting team\b|\bclient leadership teams\b/i, "the hire serves the firm's clients"],
  [/\bprovid(?:es|ing) (?:[\w-]+ ){0,2}(?:fractional|outsourced|part-time) (?:[\w-]+ ){1,3}(?:support |services |leadership )?(?:services )?to\b/i, "the firm sells this work to its clients"],
  [/\baccounting, tax\w*[^.]{0,60}\b(?:firm|organization|services|practice)\b/i, "the firm sells this work to its clients"],
  [/\bon (?:select|selected|assigned|multiple|our) (?:client |customer )?accounts\b/i, "the hire serves the firm's clients"],
  [/\bjoin (?:our|a) (?:team|network|bench|roster|group|community|collective) of (?:[\w-]+ ){0,4}(?:cfos|cmos|coos|ctos|cros|chros|controllers|executives|leaders|consultants|professionals|fractionals?)\b/i, "the firm is building its bench"],
];
const BENCH_TITLE = /\b(?:client accounting|client advisory|finance as a service|faas)\b/i;
/** A firm whose trade is other companies' books, by its name: a finance leader it posts for works for its clients. */
const BOOKS_FIRM = /\b(?:cpas?|cfos?|accountants?|accounting|bookkeep\w*|tax|advisors|advisory|financial (?:group|solutions|services|partners))\b/i;
/** The posting's own words, or the firm's name, say the hire works for the firm's clients, not for the firm: why, in a few words, or null. */
export function benchCue(x: { title: string; company?: string | null; text?: unknown; fn?: string | null }): string | null {
  const t = plain(String(x.text ?? "")).slice(0, 20_000);
  if (BENCH_TITLE.test(x.title)) return "the firm sells this work to its clients";
  if (x.fn === "Finance" && BOOKS_FIRM.test(plain(x.company ?? ""))) return "an accounting or finance firm staffing its clients";
  return BENCH.find(([re]) => re.test(t))?.[1] ?? null;
}
/** The text calls a "fractional" title a full-time salaried job. An interim seat is full-time while it lasts, so those are never asked. */
export const fullTimeCue = (title: string, text: unknown): boolean =>
  !/\binterim\b/i.test(title) && /\b(?:this|the|a) (?:role |position |job |is |a )*(?:full[- ]time,? (?:and )?(?:salaried|exempt|permanent|w-?2)|(?:salaried|permanent),? full[- ]time)\b/i.test(plain(String(text ?? "")).slice(0, 4_000));
/** A permanent hire with "Interim" in its title: the text offers a direct-hire job. */
export const directHire = (text: unknown): boolean => /\b(?:this|the) (?:is|role is|position is) an? (?:full[- ]time,? )?direct[- ]hire\b/i.test(plain(String(text ?? "")).slice(0, 4_000));
/** The text opens by calling the job a field salesperson's, whatever its title. */
export const fieldRep = (text: unknown): boolean => /\b(?:field|outside|inside) sales (?:representative|rep)\b/i.test(plain(String(text ?? "")).slice(0, 200));
/** Pay nobody pays for a job ("$5,000,000 a year"): a made-up posting. */
export const madeUpPay = (salary: unknown): boolean => [...String(salary ?? "").matchAll(/\$\s?([\d,]+)/g)].some((m) => Number(m[1].replace(/,/g, "")) >= 2_000_000);

/** A recruiter's posting for one seat at one unnamed employer: what it says, or null when it only gathers people. */
const ONE_CLIENT: RegExp[] = [
  /\bplac(?:ed|ing) (?:through|by|with|a [\w/ -]{3,60}\b(?:with|at))\b/i,
  /\b(?:role|position|engagement|assignment|contract|opportunity)\b[^.]{0,40}\b(?:with|at|for|supporting) (?:an?|the|its|one of its) [^.]{3,90}\b(?:client|company|compan(?:y|ies)|organi[sz]ation|business|firm|bank|manufacturer|provider|nonprofit|non-profit|retailer|contractor|foundation|hospital|health(?:care)? system|brand|institution|system)\b/i,
  /\b(?:is|are) (?:hiring|seeking|recruiting|searching)\b[^.]{0,120}\b(?:for|with|at|to support|to assist|on behalf of) (?:an?|its|the) [^.]{3,90}\b(?:client|company|organi[sz]ation|business|firm|bank|manufacturer|provider|nonprofit|non-profit|retailer|contractor|foundation|hospital|system|partner)\b/i,
  /^(?:an?|the) [^.]{3,90}\b(?:client|company|organi[sz]ation|business|firm|bank|manufacturer|provider|nonprofit|non-profit) (?:in [^.]{2,40} )?is (?:hiring|seeking|looking)\b/i,
];
const GATHERS = /\bbench of\b|\bbuilding (?:a|our) (?:bench|network|pool)\b|\b(?:pool|network|roster) of\b|\bclients (?:include|in|and)\b|\bconsulting engagements\b/i;
const THROUGH = /\b(?:interim|contract|consulting) (?:assignment|engagement|role) (?:through|via) \S/i;
const UNNAMED = /\b(?:at|with) an? (?:[\w-]+ ){0,3}(?:early|growth|late|seed)-stage (?:[\w-]+ ){0,3}(?:venture|startup|company|business)\b/i;
/** Words too common in company names to tell one from another. */
const PLAIN_NAME = /^(?:the|and|inc|llc|ltd|corp|company|group|services|solutions|consulting|partners|financial|health|care|enterprises?|foods|holdings|international|associates)$/;
/** The text says the company's name: its first telling word as a name (with a capital), the whole of it in any form, or its initials. */
function saysName(company: string, text: string): boolean {
  const t = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const all = company.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const telling = all.filter((w) => w.length >= 3 && !PLAIN_NAME.test(w));
  const initials = all.map((w) => w[0]).join("");
  const lead = telling[0] ?? all[0] ?? "";
  return (!!lead && new RegExp(`(?:^|[^A-Za-z])(?:${lead[0].toUpperCase()}${lead.slice(1)}|${lead.toUpperCase()})|\\b${lead}\\.`).test(text)) || t.includes(telling.join("") || all.join("")) || (initials.length >= 3 && new RegExp(`\\b${initials}\\b`, "i").test(text));
}
export function clientCue(text: unknown, recruiter = true, company = ""): string | null {
  const whole = plain(String(text ?? "")).slice(0, 4_000);
  if (!recruiter) {
    if (THROUGH.test(whole)) return "an interim assignment at the firm's client";
    return company && !saysName(company, whole) && UNNAMED.test(whole.slice(0, 600)) ? "a posting for one unnamed employer" : null;
  }
  const t = whole.replace(/^\s*role overview\s*/i, "").slice(0, 900);
  return !GATHERS.test(t) && ONE_CLIENT.some((re) => re.test(t)) ? "a recruiter's posting for one unnamed employer" : null;
}

const NAME = "((?:[A-Z][\\w&'’-]*)(?: (?:[A-Z][\\w&'’-]*|of|&)){1,4})(?: \\([^)]{1,40}\\))?,?";
const NO_NAME = /^(?:The|This|Our|We|About|Job|Role|Position|Part|Full|Executive|Chief|Interim|Fractional|Compensation|Pay|Salary|Location|Candidates?)\b/;
/**
 * The posting speaks of another company than the one it is filed under (a job site's account name, a sister company): nobody
 * can say which is hiring, so it is left out. Only when the filed name is nowhere in the text and another is plainly the employer.
 */
export function otherEmployer(company: string, text: unknown): string | null {
  const t = plain(String(text ?? "")).replace(/\*/g, "").replace(/^\s*(?:job summary|role overview|company overview)\s*/i, "").slice(0, 4_000);
  if (!t || saysName(company, t)) return null;
  for (const m of t.matchAll(new RegExp(`(?:^\\W*|\\bAbout |[.:,] )${NAME} (?:is (?:an? |the |seeking|hiring|looking|pioneering)|has )`, "g"))) {
    const name = m[1].replace(/^About (?:Us )?/, "");
    if (!NO_NAME.test(name)) return name;
  }
  return null;
}
const STATES = "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming";
const STATE_CODES = "A[KLRZ]|C[OT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]";
const ELSEWHERE =
  "Canada|Toronto|Vancouver|Montr[e\u00e9]al|Ottawa|Calgary|Edmonton|Winnipeg|Mississauga|Qu[e\u00e9]bec|Ontario|British Columbia|Alberta|Manitoba|Saskatchewan|Nova Scotia|New Brunswick|" +
  "Mexico City|Mexico|Guadalajara|Monterrey|Tijuana|Brazil|S[a\u00e3]o Paulo|Argentina|Buenos Aires|Colombia|Bogot[a\u00e1]|Chile|Peru|Costa Rica|" +
  "Ireland|Dublin|U\\.?K\\.?|United Kingdom|Great Britain|England|Scotland|Wales|London|Germany|Berlin|Munich|Frankfurt|Hamburg|France|Paris|Spain|Madrid|Barcelona|Portugal|Lisbon|Italy|Milan|Netherlands|Amsterdam|Belgium|Brussels|Switzerland|Zurich|Austria|Vienna|Poland|Warsaw|Sweden|Stockholm|Norway|Oslo|Denmark|Copenhagen|Finland|Helsinki|Romania|Czech Republic|Ukraine|Greece|Turkey|" +
  "India|Bangalore|Bengaluru|Mumbai|Hyderabad|New Delhi|Pakistan|Philippines|Manila|Singapore|Malaysia|Indonesia|Vietnam|Thailand|Japan|Tokyo|South Korea|China|Shanghai|Hong Kong|Australia|Sydney|Melbourne|New Zealand|Auckland|" +
  "Dubai|Abu Dhabi|UAE|United Arab Emirates|Saudi Arabia|Riyadh|Qatar|Israel|Tel Aviv|Egypt|Nigeria|Lagos|Kenya|Nairobi|Ghana|South Africa|Johannesburg|Cape Town";
/** A place in another country, and not the American town of that name ("Vancouver, WA", "London, Kentucky", "Ontario, CA", "New Mexico"). */
const FOREIGN = new RegExp(`(?<!New )(?<![\\w.-])(?:(?:Ontario|Dublin|Melbourne),? (?:CA|California)\\b|(${ELSEWHERE})(?![\\w-])(?!,? (?:${STATES}|(?:${STATE_CODES})\\b)))`, "g");
const IN_US = /\b(?:U\.S\.A?|USA?|United States|America|Americas|North America|New Mexico)\b/;
const elsewhere = (s: string): boolean => [...s.matchAll(FOREIGN)].some((m) => !!m[1]);
/** A posting's place, as its supplier gives it, is in another country and none of it here. */
export const abroadPlace = (place: unknown): boolean => {
  const s = plain(String(place ?? ""));
  return elsewhere(s) && !IN_US.test(s) && !new RegExp(`, (?:${STATES}|${STATE_CODES}|CA)\\b(?!, Canada)`).test(s.replace(/\b(?:Toronto|Vancouver|Montreal|Ottawa|Calgary), CA\b/g, "$&nada"));
};
/** The title ends with where the work is ("Interim CFO - Toronto", "Fractional CMO (London)"): never a word inside it ("Interim Canada Counsel"). */
export const abroadTitle = (title: unknown): boolean => {
  const s = plain(String(title ?? ""));
  if (IN_US.test(s)) return false;
  const tail = /(?:\(([^()]*)\)?|\s[-\u2013\u2014|]\s*([^-\u2013\u2014|()]*)|,\s*([^,()]*(?:, ?[A-Za-z. ]+)?))\s*$/.exec(s);
  const at = (tail?.[1] ?? tail?.[2] ?? tail?.[3] ?? "").replace(/\b(?:remote|hybrid|on-?site|based|in|only|office)\b/gi, " ").replace(/^[\s,/]+|[\s,/]+$/g, "");
  // Nothing but the place: "(EMEA and Canada expansion)" is what the job covers.
  return !!at && at.split(/\s*[,/]\s*/).length <= 3 && elsewhere(at) && at.split(/\s*[,/]\s*/)[0].replace(FOREIGN, "").trim() === "";
};
/** The posting itself puts the work in another country: its "Location:" line, or "this role is based in Toronto". */
export const abroad = (text: unknown): boolean => {
  const t = plain(String(text ?? "")).replace(/\*/g, "");
  if (IN_US.test(t.slice(0, 400))) return false;
  const line = /\blocation:\s*([^.\n]{0,80})/i.exec(t.slice(0, 400))?.[1] ?? "";
  if (line && elsewhere(line)) return true;
  const based = /\b(?:role|position|job|assignment|engagement|candidates?|you) (?:is|are|will be|must be|should be)(?: (?:fully|a|an))? ?(?:remote,? |hybrid,? |on-?site,? )?(?:role )?(?:based|located|on-?site|resident|hybrid) (?:in|at|from)(?: our)?([^.;\n]{0,50})/gi;
  return [...t.slice(0, 3_000).matchAll(based)].some((m) => elsewhere(m[1]) && !IN_US.test(m[1]));
};

/* ---------- whose seat it is ---------- */

const re = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const LEGAL = /,?\s+(?:inc|llc|ltd|corp|co|company|group|pllc|llp|lp)\.?$/i;
const squash = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
/** What a firm that places people calls itself: a seat at one of these is no proof the seat is its own. */
const PLACES = /\b(?:consult\w*|staffing|recruit\w*|search|talent|placement|agency|advisory|advisors|firm|clients?)\b/i;
/**
 * A supplier calls the poster a recruiter, and the posting itself says the seat is at that very company: "part of Acme's
 * in-house team", "role at Acme, a nonprofit that ...". Never when it speaks of a client, or of a firm that places people.
 */
export function ownSeat(company: string, text: unknown): boolean {
  const name = company.replace(LEGAL, "").trim();
  const t = plain(String(text ?? "")).slice(0, 6_000);
  if (name.length < 3 || /\bclients?\b/i.test(t)) return false;
  const n = re(name);
  if (new RegExp(`\\b${n}['\u2019]s in-house\\b`, "i").test(t)) return true;
  const what = new RegExp(`\\b(?:role|position|assignment) at ${n}, (an? [^.]{5,160})`, "i").exec(t)?.[1];
  return !!what && !PLACES.test(what);
}
/** The employer a recruiter's posting names as the seat's: "assignment at Acme, a nonprofit ...", "Acme, a maker of ..., is seeking". Null when it names none. */
export function namedEmployer(company: string, text: unknown): string | null {
  const t = plain(String(text ?? "")).replace(/^\s*role overview\s*/i, "").slice(0, 900);
  const N = "((?:[A-Z][\\w&'\u2019-]*)(?: (?:[A-Z][\\w&'\u2019-]*|of|&|for)){0,5})";
  const hit = new RegExp(`\\b(?:role|position|assignment|leader|engagement) at ${N}, an? `).exec(t)?.[1] ?? new RegExp(`^${N}, an? [^.]{5,160}, is (?:seeking|hiring|looking)\\b`).exec(t)?.[1];
  if (!hit || NO_NAME.test(`${hit} `) || squash(hit) === squash(company.replace(LEGAL, ""))) return null;
  return hit;
}
/**
 * The posting's own name for its employer, where a job site filed it under a longer one of a different company: the text
 * introduces itself by the shorter name, never says the longer one, and the employer's own job page is under the shorter one.
 * All three, or null: a short name alone is how most companies speak of themselves.
 */
export function namedByItself(company: string, text: unknown, url: string): string | null {
  const t = plain(String(text ?? "")).replace(/\*/g, "");
  const words = company.replace(LEGAL, "").trim().split(/\s+/);
  if (words.length < 2 || squash(t).includes(squash(words.join("")))) return null;
  for (let k = words.length - 1; k > 0; k--) {
    const short = words.slice(0, k).join(" ");
    if (squash(short).length < 4 || !new RegExp(`\\bAbout ${re(short)}\\b`, "i").test(t)) continue;
    // The word it drops is one the posting never uses: "Foods", from a company that never speaks of food.
    if (words.slice(k).some((w) => squash(t).includes(squash(w).replace(/s$/, "")))) return null;
    let path: string[] = [];
    try {
      const u = new URL(url);
      path = [...u.hostname.split("."), ...u.pathname.split("/")].map(squash);
    } catch {
      return null;
    }
    return path.includes(squash(short)) ? short : null;
  }
  return null;
}
/**
 * The posting opens with a longer name than the one it is filed under, and never uses the shorter one alone ("Peak Alderbrook
 * is hiring", filed under "Alderbrook"): another company, so the longer name is the employer's and the filed website is not.
 */
export function longerName(company: string, text: unknown): string | null {
  const t = plain(String(text ?? "")).replace(/^\s*(?:job summary|role overview|company overview)\s*/i, "").slice(0, 6_000);
  const name = company.replace(LEGAL, "").trim();
  const m = new RegExp(`^((?:[A-Z][\\w&'\u2019-]* ){1,2})${re(name)}(?: \\([^)]{1,40}\\))? is (?:hiring|seeking|looking|recruiting|searching)\\b`).exec(t);
  if (name.length < 4 || !m || NO_NAME.test(m[1])) return null;
  return [...t.matchAll(new RegExp(`(.{0,40})\\b${re(name)}\\b`, "g"))].every((x) => x[1].endsWith(m[1])) ? `${m[1]}${name}` : null;
}
/** Books' work whatever its title borrows: "Revenue Integrity" and "Revenue Cycle" are how a hospital bills, not how a company sells. */
export const booksTitle = (title: string): boolean => /\b(?:cost accounting|revenue (?:integrity|cycle|accounting|recognition))\b/i.test(plain(title));
