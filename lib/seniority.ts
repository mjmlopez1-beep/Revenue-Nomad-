/**
 * The seniority bar for open roles outside GTM. The owner's rule: GTM roles (GTM_FUNCTIONS in
 * lib/tableFields.ts) come in at any seniority. Outside GTM (Technology, Finance, Operations,
 * People, Product, Legal, Executive, Other, or a role whose function is not GTM at all) an open
 * role is kept only when its title shows Director or higher: Director, Senior Director, Head of,
 * VP and its kin, Chief and the C-level abbreviations, Chief of Staff, General Counsel,
 * Controller, President, Managing Director, or a fractional or interim Executive, or when it is a
 * fractional or interim leader's seat with no such level ("Fractional Finance", isLeaderSeat). A coordinator,
 * specialist, analyst, manager, engineer, designer, recruiter or accountant outside GTM is not.
 *
 * Used by the scan (lib/scan/collect.ts and applyScan in lib/table.ts, which leave such a role
 * out), by the pass that takes such roles back off the table (lib/scan/remove.ts), by the
 * landing preview (lib/preview.ts) and by the seed import. Pure string work, no Node imports.
 */
import { GTM_FUNCTIONS, functionOf } from "./tableFields";

export type Seniority = "C-level" | "VP" | "Head" | "Director" | "Lead" | "Manager" | "Staff";

/** Seniorities at Director or above. */
export const DIRECTOR_PLUS: readonly Seniority[] = ["C-level", "VP", "Head", "Director"];

export const isGtmFunction = (fn: string | null | undefined): boolean => !!fn && GTM_FUNCTIONS.includes(fn);

/** Words that put a title in GTM whatever else it says ("Sales Engineer", "Revenue Operations Analyst"). */
const GTM_WORDS =
  /\b(?:sales|salesforce|marketing|marketer|revenue|rev\s?ops|gtm|go[\s-]to[\s-]market|growth|demand gen\w*|lead gen\w*|account executive|ae|sdrs?|bdrs?|business development|biz\s?dev|partnerships?|alliances|customer success|product marketing|pmm|enablement|cro|cmo|cgo|commercial|pipeline|outbound|prospecting|brand|seo|sem|paid (?:media|social|search)|performance marketing|lifecycle|abm|account manage(?:r|ment)|copywrit\w*|social media|public relations|ecommerce|e-commerce)\b/i;

/**
 * Words that say a title is outside GTM. They overrule functionOf's looser matches: "Talent
 * Acquisition" is not Growth, "IT Support" not Customer Success, "Teacher Training" not
 * Enablement, an "Operations Analyst" at a hospital not RevOps.
 */
const NON_GTM_WORDS =
  /\b(?:talent|recruit\w*|staffing|hr|human resources|people|payroll|benefits|it|information technology|tech(?:nical)? support|help\s?desk|engineer\w*|engineering|developer|software|devops|data|school|teacher|teaching|tutor|instructor|education|clinical|medical|nurse|patient|health\s?care|finance|financial|accounting|accountant|bookkeep\w*|tax|audit\w*|legal|counsel|attorney|paralegal|compliance|security|operations|operating|supply chain|logistics|procurement|warehouse|facilities|product (?:manager|management|owner|designer|design|lead)|design|designer|ux|ui|research\w*|scientist|lab)\b/i;

/** The title names a GTM function: a GTM word, or functionOf's GTM mapping when no word outside GTM overrules it. */
export function isGtmTitle(title: string | null | undefined): boolean {
  const t = String(title ?? "");
  if (!t.trim()) return false;
  if (GTM_WORDS.test(t)) return true;
  if (NON_GTM_WORDS.test(t)) return false;
  return isGtmFunction(functionOf(t));
}

/** The title names some function (GTM or not), so a stored function does not get the last word. */
const namesAFunction = (t: string) => GTM_WORDS.test(t) || NON_GTM_WORDS.test(t) || !!functionOf(t);

/** "Executive Assistant to the CEO" is an assistant: what follows "to the" or "for the" is someone else's seat. */
const OTHER_SEAT = /\s+(?:to|for|supporting|reporting to|working with)\s+(?:(?:the|our|a|an)\s+)?\S.*$/i;
/** Creative and production directors lead a craft, not a function: not Director+ outside GTM. */
const CREATIVE_DIRECTOR =
  /\b(?:art|creative|design|music(?:al)?|film|casting|video|animation|stage|game|photo(?:graphy)?|choir|technical theatre)\s+director\b|\bdirector of photography\b/gi;
/**
 * Teaching or licensing work with a grand second title ("Instructor of Record / School Director" on a contract to sign off a
 * course): no leadership seat, whatever comes after the slash. A leader of teachers ("Head of Instructor Success") is one.
 */
export const TEACHING_WORK = /^(?:(?!\b(?:head|vp|vice|chief|director|of|for)\b)[\w.'-]+[ ,-]+){0,5}(?:instructor|teacher|tutor|lecturer|professor|(?:broker|instructor|agent|director|attorney|physician|pharmacist) of record)s?\b(?!\s+(?:success|experience|partnerships?|operations|relations|engagement|recruit\w*|growth|marketing|training)\b)/i;
/** Work paid by the hour at a junior rate, under a title below Director: a "Fractional Account Manager" at $20 to $40 an hour is a contract job. */
export const LOW_HOURLY = 50;
export function juniorPay(title: string | null | undefined, rate: string | null | undefined): boolean {
  const r = String(rate ?? "");
  if (!/\/\s*(?:hr|hour)\b|\b(?:per|an?)\s+hour\b|hourly/i.test(r) || !/\$/.test(r) || isDirectorPlus(title)) return false;
  const ns = (r.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  return ns.length > 0 && Math.max(...ns) < LOW_HOURLY;
}
/** "Assistant Director", "Associate Director", "Assistant Controller", "Assistant VP": a level below. */
const UNDER = /\b(?:assistant|associate|asst\.?|assoc\.?)\s+(?:to\s+)?(?:director|controller|comptroller|vp|vice[\s-]president|head|general counsel)\b/i;

const LADDER: [Seniority, RegExp][] = [
  [
    "C-level",
    /\bchief\b|\bc(?:eo|fo|oo|to|io|iso|po|hro|lo|co|do|so|mo|ro|go|aio|ao|xo|bo|no|tio|ito|ro)\b|\bgeneral counsel\b|(?<!vice[\s-])\bpresident\b|\b(?:fractional|interim|part[\s-]time)\s+executive\b(?!\s+(?:assistant|admin\w*|coordinator|support|search|recruit\w*|chef|producer|editor|housekeeper))/i,
  ],
  ["VP", /\b[se]?vp\b|\bvice[\s-]+president\b/i],
  ["Head", /\bhead\s+of\b|\bhead\s*[,:–—]|\b(?:department|division|practice|global|regional|group|team)\s+head\b/i],
  ["Director", /\bdirector\b|\bcontroller\b|\bcomptroller\b/i],
  ["Lead", /\blead\b|\bprincipal\b|\bstaff\b|\bsenior\b|\bsr\.?\b/i],
  ["Manager", /\bmanager\b|\bsupervisor\b|\bforeman\b/i],
  [
    "Staff",
    /\b(?:coordinator|specialist|analyst|associate|assistant|engineer|developer|programmer|designer|recruiter|sourcer|accountant|bookkeeper|administrator|admin|clerk|technician|intern|representative|rep|agent|writer|editor|teacher|tutor|instructor|nurse|paralegal|generalist|officer|scientist|researcher|architect|tester|qa)\b/i,
  ],
];

/** The seniority a title shows, or null when it shows none ("Fractional Consultant"). `type`: the seat's, for an Associate Director (isAssociateLead). */
export function seniorityOf(title: string | null | undefined, type?: string | null): Seniority | null {
  let t = String(title ?? "").replace(/[()[\]]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  t = t.replace(OTHER_SEAT, "");
  if (isAssociateLead(t, type)) return "Director";
  if (UNDER.test(t)) return "Manager";
  t = t.replace(CREATIVE_DIRECTOR, " craft lead ");
  for (const [level, re] of LADDER) if (re.test(t)) return level;
  return null;
}

export const isDirectorPlus = (title: string | null | undefined): boolean => {
  const s = seniorityOf(title);
  return !!s && DIRECTOR_PLUS.includes(s);
};

/**
 * No leader's seat, whatever leader the title names beside it (owner, Dec 30, 2026: "Working Student, Office of the CRO" led
 * a VP of Sales's list). The job is a student's, an intern's, an assistant's or a coordinator's when that word comes first
 * ("Executive Assistant, CRO", "Sales Coordinator to the VP"), or right after the leader's with nothing between that says
 * the leader runs it ("CRO Coordinator", never "Director of Coordinators"). A seat in the "office of the" CRO belongs to
 * someone on that leader's staff. A fractional or interim leader placed there is still one ("Interim VP, Office of the CEO").
 */
const HELPER = String.raw`(?:working students?|werkstudent(?:in|en)?|student (?:workers?|assistants?|employees?|interns?|consultants?|associates?|ambassadors?)|interns?(?:hip)?|trainees?|apprentices?|co-?op(?= students?\b|$)|assistants?|coordinators?)`;
/** The word names what the job runs, not the job: "Intern Program Director", "Director, Assistant Products". */
const HELPER_THING = String.raw`(?!\s+(?:programs?|programmes?|success|experience|relations|operations|recruit\w*|services|platforms?|products?|engagement|development|director|controller|comptroller|general counsel|vp|vice[\s-]president|head|treasurer|cfo)\b)`;
const HELPER_AT = new RegExp(String.raw`\b${HELPER}\b${HELPER_THING}`, "i");
const RANK_AT = /\b(?:chief|c[a-z]{1,2}o|c[ht]ro|ciso|[se]?vp|vice[\s-]+president|president|head|director|general manager|managing (?:director|partner)|general counsel|controller)\b/i;
const OFFICE_OF = /\boffice of (?:the |our )?(?:chief|c[a-z]{1,2}o|chro|ciso|president|chair\w*|founders?|general counsel|(?:[se]?vp|vice[\s-]president))\b/i;
export function notALeadersSeat(title: string | null | undefined): boolean {
  const t = String(title ?? "").replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim() || String(title ?? "").replace(/[()[\]]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return false;
  const office = OFFICE_OF.exec(t);
  const own = office ? t.slice(0, office.index) : t;
  if (office && !(/\b(?:fractional|interim)\b/i.test(own) && RANK_AT.test(own))) return true;
  const h = HELPER_AT.exec(t);
  if (!h) return false;
  const r = RANK_AT.exec(t);
  if (!r || h.index < r.index) return true;
  return !/[,;:|/&\u2013\u2014]|\s-\s|\b(?:of|for|and|with|to|over)\b/i.test(t.slice(r.index + r[0].length, h.index));
}

/** Seniorities below Lead. A seat with such a title is no leadership seat. */
/**
 * "Associate Director" on a fractional or interim seat: a leader hired for part of a week (owner's rule of Dec 28, 2026). Anywhere
 * else it stays a level below Director, and so does an "Assistant Director" and an "Associate VP" everywhere.
 */
export const isAssociateLead = (title: string | null | undefined, type?: string | null): boolean =>
  /^(?:fractional|interim)$/i.test(String(type ?? "").trim()) && /\bassoc(?:iate|\.)?\s+director\b/i.test(String(title ?? "")) && !/\b(?:assistant|deputy)\b/i.test(String(title ?? ""));

export const BELOW_LEAD: readonly Seniority[] = ["Manager", "Staff"];

/**
 * The title reads below Lead: "Fractional Finance Manager", "Fractional Content Engineer". C-level,
 * VP, Head, Director, Lead, and a title that shows no level ("Fractional Consultant") do not.
 * "Recently hired" counts leadership seats only, so the server marks a seat whose stored title
 * reads below Lead (EngagementRec.belowLead in lib/table.ts), whether or not the viewer can see it.
 */
export const isBelowLead = (title: string | null | undefined, type?: string | null): boolean => {
  const s = seniorityOf(title, type);
  return (!!s && BELOW_LEAD.includes(s)) || notALeadersSeat(title);
};

/**
 * The role is in GTM. The title decides when it names a function. When it names none
 * ("Fractional Consultant (Contract)"), a GTM function on file (a board's label, or one a member
 * set) counts, unless the title shows a level below Director: a bare "Coordinator" with a Sales
 * label from the posting's body is not a GTM seat.
 */
export function isGtmRole(title: string | null | undefined, fn?: string | null): boolean {
  const t = String(title ?? "");
  if (isGtmTitle(t)) return true;
  if (namesAFunction(t)) return false;
  return isGtmFunction(fn) && seniorityOf(t) === null;
}

/** Said anywhere in a title, these mean an entry-level job whatever else it says. */
const ENTRY_MARK = /\bentry[\s-]*level\b|\bno\s+experience\b|\bcommission[\s-]*only\b|\b100%\s*commission\b|\btrainees?\b|\bintern(?:ship)?s?\b|\bjunior\b|\bjr\.?(?=\s|$)|\bapprentice\b/i;
/** Job words for someone who sells or serves under a leader: never a fractional leadership seat. */
const ENTRY_WORD = /\b(?:representatives?|reps?|associates?|originators?|agents?)\b/i;
/**
 * The title is an entry-level job (DATA-3, owner QA audit: Hiring now listed "Client Sales Associate",
 * "Mortgage Originator NO EXPERIENCE REQUIRED" and "Entry Level Life Insurance Sales Representative" for a
 * fractional VP Sales). True when it says entry level, no experience, commission only, trainee, intern,
 * junior or apprentice; or when it is a representative, associate, originator or agent and shows no level of
 * Director or above and is no manager ("Associate Director of Sales" and "Sales Associate Manager" are not).
 * It applies to every function, GTM included: the owner's rule lets a GTM role in below Director (an account
 * executive, an analyst, a coordinator), never an entry-level job.
 */
export function isEntryLevel(title: string | null | undefined): boolean {
  const t = String(title ?? "").replace(/[()[\]]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return false;
  if (ENTRY_MARK.test(t)) return true;
  if (!ENTRY_WORD.test(t)) return false;
  if (UNDER.test(t) || /\bmanager\b/i.test(t)) return false;
  return !isDirectorPlus(t);
}

/* ---------- the level a title shows, for any function ---------- */

export type RoleLevel = "lead" | "support";

/** Individual contributor and first-line titles, in every function. Checked before the arrangement words, so "Fractional Account Executive" is support. */
const SUPPORT =
  /\b(?:account executives?|aes?|sdrs?|bdrs?|adrs?|sales development|business development rep\w*|reps?|representatives?|(?<!(?:fractional|interim|part[\s-]time|chief|c-level)\s)executives?|consultants?|specialists?|coordinators?|analysts?|associates?|assistants?|managers?|engineers?|developers?|programmers?|designers?|writers?|copywriters?|editors?|marketers?|recruiters?|sourcers?|accountants?|bookkeepers?|admins?|administrators?|csms?|closers?|setters?|agents?|interns?|generalists?|officers?|technicians?|strategists?|partners? manager|account manager|success manager|ambassadors?|evangelists?|scientists?|architects?|nurses?|caregivers?|physicians?|doctors?|therapists?|counselors?|pastors?|drivers?|cleaners?|housekeepers?|janitors?|cooks?|chefs?|cashiers?|receptionists?|electricians?|mechanics?|photographers?|buyers?|planners?|schedulers?|dispatchers?|testers?)\b/i;
/** Leaders named without a level: a fractional, interim or part-time seat, a leader, a general manager. */
const LEAD_WORDS = /\b(?:fractional|interim|part[\s-]time|leader|leadership|general manager|gm|cxo)\b/i;
/** A title that is a function's name and nothing else: "Finance", "Sales & Marketing". */
const FN_NAME =
  "(?:sales|marketing|product marketing|revenue|revenue operations|rev ?ops|sales operations|sales ops|gtm|go[- ]to[- ]market|ai gtm|growth|partnerships|customer success|(?:sales |revenue )?enablement|finance|accounting|operations|ops|people|people operations|people ops|hr|human resources|technology|it|engineering|product|legal|executive)";
const BARE_FUNCTION = new RegExp(`^${FN_NAME}(?:\\s*(?:,|/|&|\\band\\b)\\s*${FN_NAME})*$`, "i");
/** "Assistant Director", "Associate VP": a level below. */
const UNDER_LEVEL = /\b(?:assistant|associate|asst\.?|assoc\.?|deputy)\s+(?:to\s+)?(?:director|controller|comptroller|vp|vice[\s-]president|head|general counsel)\b/i;

/**
 * The level a title shows, or null when it shows none. `type`: the seat's type, for a role posted with no title, or with
 * its function alone ("Finance"): a Fractional or Interim one is a leadership seat, as the scan files it.
 */
export function roleLevel(title: string | null | undefined, type?: string | null): RoleLevel | null {
  const t = String(title ?? "").replace(/[()[\]]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || BARE_FUNCTION.test(t)) return type && /^(fractional|interim)$/i.test(type.trim()) ? "lead" : null;
  if (isAssociateLead(t, type) && !TEACHING_WORK.test(t)) return "lead";
  if (UNDER_LEVEL.test(t) || TEACHING_WORK.test(t) || notALeadersSeat(title)) return "support";
  const s = seniorityOf(t);
  if (s === "C-level" || s === "VP" || s === "Head" || s === "Director") return "lead";
  if (/\bmanaging director\b|\bgeneral manager\b/i.test(t)) return "lead";
  if (SUPPORT.test(t)) return "support";
  if (LEAD_WORDS.test(t)) return "lead";
  if (s) return "support";
  return null;
}

/** The title itself calls the work fractional or interim ("Part-time" alone says nothing about whose seat it is). */
const LEADER_TERM = /\b(?:fractional|interim)\b/i;
/** The lead of a shift, a crew or a floor: a first-line job. */
const SHIFT_LEAD = /\b(?:shift|crew|floor|warehouse|store|(?<!\b(?:product|service|business) )line|kitchen|yard|dock)\s+lead(?:er)?\b/i;
/** "Interim Team Lead": a team's first line, with no function named to lead. */
const TEAM_LEAD = /^team lead(?:er)?$/i;
/** A task somebody does by hand, with nothing else in the title: "Fractional Payroll", "Interim Data Entry". */
const TASK_ONLY = /^(?:payroll|bookkeeping|data entry|invoicing|billing|accounts (?:payable|receivable)|collections|reconciliations?|tax prep(?:aration)?|scheduling|dispatch(?:ing)?|reception|housekeeping|cleaning|customer service|transcription|translation|proofreading|nursing|caregiving|teaching|tutoring|help ?desk|service desk)(?:\s*(?:&|and|\/|,)\s*(?:payroll|bookkeeping|data entry|invoicing|billing|accounts (?:payable|receivable)|collections|reconciliations?))*$/i;
const handsOn = (t: string): boolean => {
  const job = t.replace(/[([][^)\]]*[)\]]/g, " ").replace(/\b(?:fractional|interim|contract|remote|part[\s-]time|temporary)\b/gi, " ").replace(/\s+/g, " ").trim();
  return SHIFT_LEAD.test(t) || TEAM_LEAD.test(job) || TASK_ONLY.test(job);
};
/**
 * A leader's seat named without a level of Director or above, as roleLevel reads it (never a first-line job):
 *   "Fractional Finance", "Interim Operations"       the title says fractional or interim and names no level
 *   "Fractional Finance Lead"                        or "lead" is its level ("Team Lead" alone is not one)
 *   "Finance" on a Fractional or Interim seat        the function alone: the seat's type says whose it is
 */
export function isLeaderSeat(title: string | null | undefined, type?: string | null): boolean {
  const t = String(title ?? "").trim();
  if (!t || handsOn(t) || roleLevel(t, type) !== "lead") return false;
  return BARE_FUNCTION.test(t) || (LEADER_TERM.test(t) && (seniorityOf(t) === null || /\blead\b/i.test(t)));
}

/**
 * The bar itself: true when an open role may stay. A GTM role may, unless it is an entry-level job
 * (isEntryLevel). A role outside GTM may only when its title shows Director or higher, or is a fractional or interim
 * leader's seat without such a level (isLeaderSeat; `type`: the seat's type). The one bar: the scan's intake and what
 * counts as open now both ask it.
 */
export function keepsNonGtm(title: string | null | undefined, fn?: string | null, type?: string | null): boolean {
  if (isEntryLevel(title)) return false;
  return isGtmRole(title, fn) || isDirectorPlus(title) || isLeaderSeat(title, type) || isAssociateLead(title, type);
}

/** Why a role fails the bar, for drop counts and logs. Null when it is kept. */
export const seniorityDrop = (title: string | null | undefined, fn?: string | null): "below-director" | "entry-level" | null =>
  keepsNonGtm(title, fn) ? null : isEntryLevel(title) ? "entry-level" : "below-director";
