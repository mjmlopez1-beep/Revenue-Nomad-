/**
 * Client-side read model for the Merlin app: per-company derived info, rows for the
 * three record types, filters (with facet counts), views and sorting. Pure functions only.
 *
 * Locked fields are never filtered by value, only by availability: "known" means the cell is
 * locked (someone added it) or visible.
 */
import type { Cell, CompanyRec, EngagementRec, Friendly, Icp, Me, PersonRec } from "@/lib/tableTypes";
import { ANY, LIKE_KEYS, LIKE_RULE, likeness, starts2, type LikeFacts, type LikeKey } from "@/lib/like";
import { fitParts, icpIsBlank, nearIcp, type FitFacts } from "@/lib/idealClient";
import {
  BUSINESS_MODELS, ENGAGEMENT_TYPES, FRACTIONAL_TYPES, FUNCTIONS, HIRE_REASONS, PRICING_MODELS, RELATIONSHIPS, RN_DEAL_SIZES, RN_EMPLOYEES, RN_INDUSTRIES,
  RN_MOTIONS, RN_REVENUE, RN_SALES_CYCLES, OWNERSHIP_TYPES, SOURCE_LABEL, type Entity,
  REFERRAL_BONUS, INDUSTRY_GROUPS, industryChipWords, industryWords, fieldDef, picksOf, PERSON_BUNDLE, PERSON_DETAILS, SEAT_BUNDLE, standardIndustries, standardList, COMPANY_PRICE, COMPANY_PRICE_SAY,
  isSharedHost, linkedinKey,
} from "@/lib/tableFields";
import { NOTHING_HERE } from "@/lib/priceWords";
import { normalizeHq } from "@/lib/geo";
import { bandSay, employeesAsked, hqWords, revenueAsked, revenueFit } from "@/lib/ask";
import { HIRED_DEFAULT_WINDOW, HIRED_WINDOWS, cleanWindow, fnLeader, hireMonth, hireWhat, monthsAgo, startMs, startWords, windowPhrase, windowWords } from "@/lib/hired";
import { isFractionalLead, isFullTimeLead, ledFullTimeWords, onTheTeamWords, type LeadLine } from "@/lib/leaders/types";
import { CRYSTAL_FREE_TODAY } from "@/lib/radar/types";
import { raisedWithin } from "@/lib/funding/types";
import { isFullTimeRole, onePerKey, roleKey, wantsFullTime } from "@/lib/matchRules";
import { groupOf, throughAnother } from "@/lib/oppKind";
import { companyHiringNow, openOnFile, openRoleNow, postingUp } from "@/lib/openNow";
import { OPEN_DAYS, evergreenTitle, postingOld } from "@/lib/openings";
import { rememberLogo } from "@/app/ui/logoIds";
import { inSlices } from "@/lib/viewWire";
import { count, each, firstOf, pick, runSync, type Steps } from "@/lib/stepping";
import { seatGoing } from "@/lib/seatNow";
import { ASK_COMPANY, allLinkless, askLine } from "@/lib/noLink";

export type RecordType = "companies" | "engagements" | "people";
export type Tab = "all" | "repeat" | "hiring" | "following" | "unlocked" | "needs";
export type SortKey = "best" | "fit" | "newest" | "name" | "engagements" | "start" | "hired" | "employees" | "revenue" | "fn" | "title" | "hq" | "raised";

/** `hint` is the tab's one line of explanation (its tooltip). */
export const TABS: { key: Tab; label: string; hint?: string }[] = [
  { key: "all", label: "All" },
  { key: "repeat", label: "Repeat hirers", hint: "Companies with 2 or more fractional hires on file, or hires in 2 or more functions. Open roles don't count as hires." },
  { key: "hiring", label: "Hiring now" },
  { key: "following", label: "Following" },
  { key: "unlocked", label: "You opened" },
];
export const SORTS: { key: SortKey; label: string }[] = [
  { key: "best", label: "Best fit for you" },
  { key: "fit", label: "Most fractional-friendly" },
  { key: "newest", label: "Recently updated" },
  { key: "name", label: "Company name" },
  { key: "engagements", label: "Most seats" },
  { key: "start", label: "Latest start" },
  // The most recent fractional hire (lib/hired.ts), in the functions and window "Recently hired" picks.
  { key: "hired", label: "Most recent hire" },
  { key: "fn", label: "Function" },
  { key: "title", label: "Title" },
  { key: "employees", label: "Most employees" },
  { key: "revenue", label: "Most revenue" },
  { key: "hq", label: "HQ" },
  // The latest raise from SEC filings (CompanyRec.funding), newest first; companies with none last.
  { key: "raised", label: "Latest raise" },
];
/** The sorts that mean something for each list: a seat sorts by its own start and function, a person by their title. */
const SORTS_BY_TYPE: Record<RecordType, SortKey[]> = {
  companies: ["best", "fit", "newest", "name", "engagements", "start", "hired", "employees", "revenue", "hq", "raised"],
  engagements: ["best", "fit", "newest", "name", "start", "hired", "fn", "employees", "revenue"],
  people: ["best", "fit", "newest", "name", "hired", "title", "hq"],
};
export const sortsFor = (t: RecordType) => SORTS.filter((s) => SORTS_BY_TYPE[t].includes(s.key));
/** A sort the list can't use (Most seats, carried over to People) reads as Best fit there. */
export const sortFor = (t: RecordType, s: SortKey): SortKey => (SORTS_BY_TYPE[t].includes(s) ? s : "fit");
export const RECORD_TYPES: { key: RecordType; label: string }[] = [
  { key: "companies", label: "Companies" },
  { key: "engagements", label: "Seats" },
  { key: "people", label: "Decision makers" },
];

/* ---------- cells ---------- */

export const known = (c: Cell | undefined) => !!c && (c.s === "locked" || c.s === "value");
export const shown = (c: Cell | undefined): string | null => (c && c.s === "value" ? c.v : null);
/**
 * A locked company in words, from its free facts only (industry, size, revenue, HQ region): "A SaaS
 * company with 51-200 employees and $10M-$50M in revenue, based in TX." Its About stays locked with
 * its name, so this is all that describes it. Never a guess at more.
 */
export function lockedAboutLine(cells: Record<string, Cell | undefined>): string {
  const ind = shown(cells.industry);
  const emp = shown(cells.employees);
  const rev = shown(cells.revenue);
  const hq = shown(cells.hq);
  const what = ind ? `${/^[aeiou]/i.test(ind) ? "An" : "A"} ${ind} company` : "A company";
  const size = [emp ? `${emp} employees` : null, rev ? `${rev} in revenue` : null].filter(Boolean).join(" and ");
  return `${what}${size ? ` with ${size}` : ""}${hq ? `, based in ${hq}` : ""}.`;
}
export const cellKey = (id: string, field: string) => `${id}.${field}`;
export interface FactRef {
  entity: Entity;
  id: string;
  field: string;
}

/* ---------- derived company info ---------- */

export interface CoInfo {
  c: CompanyRec;
  /** Domain to show (the website, else the logo domain). */
  domain: string | null;
  /** GTM functions with a seat on file here (visible function values), open roles included. */
  fns: string[];
  /**
   * The same functions by what is on file for them: `hired` a fractional seat (or a seat a member
   * added), `hiring` an open role and nothing else yet, `story` only member stories mention it.
   */
  fnState: { hired: string[]; hiring: string[]; story: string[] };
  /** Every function the company is hiring in now (lib/openNow.ts), one they hired in before included. */
  hiringFns: string[];
  /** Company-level people, then people tied to an engagement. */
  people: { p: PersonRec; e: EngagementRec | null }[];
  /** The most recent, most informative engagement. */
  latest: EngagementRec | null;
  /** Engagements newest first. */
  engs: EngagementRec[];
  /**
   * Every locked fact at the company (for Unlock all), one entry per purchase: a hidden company's
   * identity also buys the role, posting and rate of each open role there, and an open role's
   * role, posting and rate are one purchase, so the length is what Unlock all costs.
   */
  locked: FactRef[];
  unlockedByMe: boolean;
  /** Locked company only: industry, revenue, size and region ("SaaS · $1M–$5M · 11–50 · TX"), shown in place of the name's subline. */
  teaser: string;
  /** What search reads on a company row: its name, domain and what the member can see there. */
  hay: string;
  /**
   * The company's name and domain alone (search ranks these matches first), accents folded. A
   * locked company has none, unless the member's plan names it in the lists (the trial's
   * CompanyRec.shownName). A shared host (linkedin.com) is never its domain here.
   */
  nameHay: string;
  /** Its LinkedIn company page as one key ("linkedin.com/company/acme"), when the member can see it. */
  li: string | null;
  /** Who leads each function, from the company's own website (CompanyRec.leads), empty when nothing is on file. */
  leads: LeadLine[];
}

/* ---------- who leads each function (lib/leaders) ---------- */

/** The leader on file for a function, if any. */
export const leadIn = (i: Pick<CoInfo, "leads">, fn: string | null | undefined): LeadLine | null => (fn ? i.leads.find((l) => l.fn === fn) ?? null : null);
/** Functions with a fractional or interim leader on file: the company hires fractionals there. */
export const fractionalLeadFns = (i: Pick<CoInfo, "leads">): string[] => i.leads.filter(isFractionalLead).map((l) => l.fn);
/** A full-time leader (Director or above) on file for the function, else null. */
export const fullTimeLead = (i: Pick<CoInfo, "leads">, fn: string | null | undefined): LeadLine | null => {
  const l = leadIn(i, fn);
  return l && isFullTimeLead(l) ? l : null;
};

/**
 * "No fractional Sales yet" at a company, and what is on file in its place. `gap`: they hired
 * fractionals in other functions (a seat, or a fractional or interim leader on their site) and
 * nothing names the member's function yet. `led`: a full-time leader of the member's function is
 * on file, so the chip says "FT Sales Leader since 2024" instead. `team`: a fractional or
 * interim leader of the member's function is on file ("Fractional CMO on the team"), so there is
 * no gap at all.
 */
export function fnGap(i: CoInfo, mine: string | null): { gap: boolean; led: LeadLine | null; team: LeadLine | null } {
  if (!mine) return { gap: false, led: null, team: null };
  const frac = fractionalLeadFns(i);
  const team = frac.includes(mine) && !i.fnState.hired.includes(mine) ? leadIn(i, mine) : null;
  const hiresFractionals = i.fnState.hired.length > 0 || frac.some((f) => f !== mine);
  const gap = !team && hiresFractionals && !i.fns.includes(mine);
  return { gap, led: gap ? fullTimeLead(i, mine) : null, team };
}
/** The gap's words, as the chip reads: "No fractional Sales yet", or "FT Sales Leader since 2024". */
export const gapWords = (fn: string, led: LeadLine | null) => (led ? ledFullTimeWords(fn, led) : notMineLabel(fn));
export { onTheTeamWords };

const informative = (e: EngagementRec) => Object.values(e.cells).filter(known).length;

/** Engagement facts that cost a credit (status and hours per week are free). Same list as the gated fields in lib/tableFields.ts. */
export const ENG_GATED = ["role", "operator", "end", "sourced", "rate", "posting"];
/** The member paid a credit to see this value. A free value (an open role's title, a posting, our records' system facts) never counts. */
const isUnlocked = (c?: Cell) => !!c && c.s === "value" && !!c.paid;
/**
 * The member spent a credit on this engagement. Their own seat is free to them, and the posting of
 * a role that closed is free for everyone (the link no longer leads to a job), so neither counts.
 */
const engUnlocked = (e: EngagementRec) => !e.yours && ENG_GATED.some((f) => !(f === "posting" && e.closed) && isUnlocked(e.cells[f]));
const startOf = (e: EngagementRec) => shown(e.cells.start) ?? "";

export function engagementsNewest(c: CompanyRec): EngagementRec[] {
  return [...c.engagements].sort((a, b) => {
    const sa = startOf(a);
    const sb = startOf(b);
    if (sa !== sb) return sb.localeCompare(sa);
    const ua = a.updatedAt ?? "";
    const ub = b.updatedAt ?? "";
    if (ua !== ub) return ub.localeCompare(ua);
    return informative(b) - informative(a);
  });
}

/**
 * Locked facts on one record, one entry per purchase. A person's name and title are one purchase,
 * so only the first of them still locked is in the list.
 */
export function lockedOf(entity: Entity, id: string, cells: Record<string, Cell>): FactRef[] {
  const lead = entity === "contact" ? personLead(cells) : null;
  return Object.entries(cells)
    .filter(([field, c]) => c.s === "locked" && !c.pro && !(entity === "contact" && PERSON_BUNDLE.includes(field) && field !== lead))
    .map(([field]) => ({ entity, id, field }));
}

/** The one lock that spends for a person's name and title: the first of the two still locked. */
export const personLead = (cells: Record<string, Cell>) => PERSON_BUNDLE.find((f) => cells[f]?.s === "locked") ?? null;
/** Both a person's name and title are locked: one lock opens the two, so its label says "name and title". */
export const personBothLocked = (cells: Record<string, Cell>) => PERSON_BUNDLE.every((f) => cells[f]?.s === "locked");
/** What the lock on a person's name or title says it opens: "name and title" while both are locked. Either lock spends for both. */
export const personNoun = (cells: Record<string, Cell>, field: string) => (PERSON_BUNDLE.includes(field) && personBothLocked(cells) ? "name and title" : undefined);
/**
 * The member can't see who this person is yet: their name or title is locked. Until they unlock
 * it, the person's LinkedIn, email and phone wait ("Opens after the name"), and nothing but a
 * relationship can be added about them (the server refuses the rest, see PERSON_DETAILS).
 */
export const personUnseen = (cells: Record<string, Cell>) => personLead(cells) !== null;
/** Fields a member can't add to a person they can't see yet. */
export const PERSON_NO_ADD = [...PERSON_DETAILS, "title"];

/**
 * Who held a seat and the role they held are one purchase on a seat whose holder is on file and
 * that is not an open role (SEAT_BUNDLE in lib/tableFields.ts): 1 credit opens both, whichever lock
 * is clicked. A seat with nobody named keeps its role as a purchase of its own.
 */
export const seatBundled = (e: EngagementRec) => !isOpenRole(e) && (e.cells.operator?.s === "locked" || e.cells.operator?.s === "value");
/** Both the seat holder and the role are locked on a bundled seat: one purchase, counted once. */
export const seatBothLocked = (e: EngagementRec) => seatBundled(e) && SEAT_BUNDLE.every((f) => e.cells[f]?.s === "locked");
/** What a lock on a seat holder, or on the role that comes with them, says it opens ("Unlock who held it · 1 credit"). */
export const seatNoun = (e: EngagementRec, field: string) =>
  (field === "operator" && e.cells.operator?.s === "locked") || (field === "role" && seatBothLocked(e)) ? "who held it" : undefined;
/** The same lock's tooltip and screen-reader name: "who held this seat and their role" when the role comes with it. */
export const seatWhat = (e: EngagementRec, field: string) =>
  seatNoun(e, field) ? (seatBothLocked(e) ? "who held this seat and their role" : "who held this seat") : undefined;

/** A lock that waits for another purchase: quiet, never a button. The words show where there is room (the record, phone cards). */
export const AFTER_NAME = "Opens after the name. Unlock their name and title first.";
/**
 * No price here: what opening the company costs depends on the plan (free on the trial within its daily opens, 3 credits
 * on Free), and the company's own Open button says it (price.ts). Pro and the trial never read "3 credits" beside a lock.
 */
export const AFTER_COMPANY = "Opens after the company. Open the company first.";
/** The one line where an email or phone waits for its company (owner decision, Dec 16, 2026): never part of the company unlock, only after it. */
export const CONTACT_FIRST_LINE = "Unlock this company first to get emails and phones.";
/** A person's email or phone at a locked company: the quiet lock's words ("Opens after the company") and its tip. */
export const CONTACT_AFTER_COMPANY = `Opens after the company. ${CONTACT_FIRST_LINE}`;
/** A person's email and phone: CONTACT_PRICE each on every plan, only once their company is open (lib/tableFields.ts PAID_DETAILS). */
export const isContactDetail = (field: string) => field === "email" || field === "phone";
/** The short words of a waiting lock ("Opens after the name"), or null for a cover that isn't one. */
export const waitWords = (cover: string | null | undefined) => (cover && cover.startsWith("Opens after") ? cover.slice(0, cover.indexOf(".")) : null);
/** Said on an empty contact detail (or title) of a person the member can't see yet, in place of "+ Add". */
export const ADD_AFTER_NAME = "Unlock their name and title first. Then you can add what you know about them.";

/**
 * An open role for the purpose of buying it, and for telling a posting from a seat somebody held. It never says the company
 * is hiring now: that is isDemandRole and isHiringRole (lib/openNow.ts). Its role, its posting and its posted rate are one
 * purchase (and at a hidden company, Unlock company buys all three). A role the scan follows is
 * open until it closes.
 */
export const isOpenRole = (e: EngagementRec) => openOnFile(e);
/** The posting is up, whoever's it is (lib/openNow.ts listedNow): seen by the last scan, listed in the last 180 days or still on their board, and a job rather than an open application. */
export const isLiveRole = (e: EngagementRec) => postingUp(e);
/**
 * Active demand (lib/oppKind.ts): an open role at a direct end client, or a confirmed engagement through an intermediary
 * (labeled "Through {intermediary}"). Hiring now, its counts and the connector's lists count only these.
 */
export const isDemandRole = (e: EngagementRec) => openRoleNow(e);
/** The company the role is filed under is hiring: a direct client's open role. A listing through an intermediary never counts for the poster. */
export const isHiringRole = (e: EngagementRec) => companyHiringNow(e);
/** An open listing from a talent network, a fractional firm, a marketplace or a staffing firm with no client named: its own group, never hiring now. */
export const isNetworkListing = (e: EngagementRec) => isOpenRole(e) && groupOf(e.kind) === "network";
/** A full-time job (lib/matchRules.ts isFullTimeRole): its type or its title says so. Never a fractional match. */
export const isFullTimeJob = (e: Pick<EngagementRec, "cells">) => isFullTimeRole({ type: shown(e.cells.type), title: shown(e.cells.role) });
/** One open role as a match (lib/matchRules.ts roleKey): the company, and the role's title, else its function. */
export const openRoleKey = (companyId: string, e: Pick<EngagementRec, "cells">) => roleKey(companyId, shown(e.cells.role), shown(e.cells.function));
/**
 * Hiring now's rows, one per company and role (owner audit 2026-12-07): a seat row, or a person tied
 * to an open role, stands for that role, so two people on one role (or the same role listed twice)
 * are one row. Rows not tied to an open role keep their own.
 */
export const onePerRole = (rows: Row[]): Row[] => onePerKey(rows, (r) => (r.e && isOpenRole(r.e) ? openRoleKey(r.i.c.id, r.e) : null));
/**
 * What one credit opens on an open role, together: BUNDLE_FIELDS in lib/table.ts, and the posted
 * hours, which the server locks with them until they are bought (they are part of the posting).
 */
export const OPEN_ROLE_BUNDLE = ["posting", "rate", "hours"];
/** The one lock that spends for an open role: the first of its role, posting and rate still locked. */
export const bundleLead = (e: EngagementRec) =>
  // A rate shut on Free ("Rates are on Pro", Cell.pro) is no purchase, so it never leads one.
  OPEN_ROLE_BUNDLE.find((f) => { const c = e.cells[f]; return c?.s === "locked" && !c.pro; }) ?? null;
/** An open role nobody holds yet: it has no start, end, why hired or how sourced. */
/**
 * Asking for an open role's posting, posted rate or hours at a locked company buys the company with
 * it (lib/table.ts bundle): COMPANY_PRICE, not 1 credit. The quote before the spend says so.
 */
export const buysCompany = (i: CoInfo | undefined, t: { entity: string; id: string; field: string }): boolean => {
  if (!i?.c.hidden || t.entity !== "engagement" || !OPEN_ROLE_BUNDLE.includes(t.field)) return false;
  const e = i.engs.find((x) => x.id === t.id);
  return !!e && isOpenRole(e);
};
export const isUnheldOpenRole = (e: EngagementRec) => isOpenRole(e) && (!e.cells.operator || e.cells.operator.s === "empty");
/** Facts an open role nobody holds can't have yet. Shown as a quiet dash, never "+ Add". */
export const NOT_YET_ON_OPEN_ROLE = ["start", "end", "reason", "sourced"];

/**
 * Why a locked fact in a list row or card is not its own paying control, or null when it is. At
 * a hidden company the row spends only through Unlock company (which also buys the role, the
 * posting and the posted rate of its open roles). Who held a seat there opens after the company
 * (the server refuses it before), and its other locks are unlocked in the record. On an open role
 * the role, posting and rate are one purchase, so only the first lock spends. Who held a seat and
 * their role are one purchase too, but either lock spends for both (seatNoun says so).
 */
export function coverOf(i: CoInfo, e: EngagementRec | null | undefined, field: string): string | null {
  if (i.c.hidden) {
    if (e && isOpenRole(e) && OPEN_ROLE_BUNDLE.includes(field))
      return "Comes with the company. Open the company and you see everything on it but rates, emails and phones.";
    // Anything else paid there opens after the company: every purchase at a company owns it, so none comes first.
    return AFTER_COMPANY;
  }
  if (e && isOpenRole(e) && OPEN_ROLE_BUNDLE.includes(field) && bundleLead(e) !== field) return e.noLink ? "Comes with this open role." : "Comes with this open role. One credit opens the job posting.";
  return null;
}

/**
 * Why a person's locked fact in a list row or card is not its own paying control, or null when it
 * is. At a hidden company a person opens after the company. Their LinkedIn, email and phone open
 * after their name and title. The name and the title are one purchase, and either lock spends for
 * both (personNoun says "name and title").
 */
export function personCoverOf(i: CoInfo, _e: EngagementRec | null | undefined, p: PersonRec, field: string): string | null {
  if (p.cells[field]?.s !== "locked") return null;
  if (i.c.hidden) return isContactDetail(field) ? CONTACT_AFTER_COMPANY : AFTER_COMPANY;
  if (PERSON_DETAILS.includes(field) && personUnseen(p.cells)) return AFTER_NAME;
  return null;
}

/** Every open role here has no link to show (lib/noLink.ts): opening the company shows no job posting, so nothing promises one. */
export const noPostingHere = (i: Pick<CoInfo, "engs">): boolean => allLinkless(i.engs.filter(isOpenRole));

/** Who to ask about the open role there: the recruiter only when every open one is a recruiter's (lib/noLink.ts). */
export const askHere = (i: CoInfo): string => {
  const asks = new Set(i.engs.filter(isOpenRole).map((e) => askLine(e, i.c)));
  return asks.size === 1 ? [...asks][0] : ASK_COMPANY;
};

/** Days a posting was listed, from the first time a scan saw it to the time it came down (at least 1). */
export function listedDays(e: EngagementRec): number {
  const a = e.openedAt ? new Date(e.openedAt) : e.opened ? dayOf(e.opened) : null;
  const b = e.closedAt ? new Date(e.closedAt) : e.closed ? dayOf(e.closed) : null;
  if (!a || !b) return 1;
  return Math.max(1, Math.round((b.getTime() - a.getTime()) / 86_400_000));
}

/**
 * Locked facts on one seat and its people, one entry per purchase. An open role's role, posting
 * and rate are one purchase: only the first of them still locked is in the list. So are who held a
 * seat and their role: the seat holder stands for both.
 */
export function lockedInEngagement(e: EngagementRec): FactRef[] {
  let own = lockedOf("engagement", e.id, e.cells);
  const lead = isOpenRole(e) ? bundleLead(e) : null;
  if (lead) own = own.filter((t) => t.field === lead || !OPEN_ROLE_BUNDLE.includes(t.field));
  if (seatBothLocked(e)) own = own.filter((t) => t.field !== "role");
  return [...own, ...e.people.flatMap((p) => lockedOf("contact", p.id, p.cells))];
}

/** Visible text of a cell map, leaving out links and long prose (search should match what a row shows). */
const SEARCH_SKIP = new Set(["website", "linkedin", "about", "posting", "email", "phone", "source"]);
const textOf = (cells: Record<string, Cell>) => Object.entries(cells).flatMap(([k, c]) => (c.s === "value" && !SEARCH_SKIP.has(k) ? [c.v] : []));

/** Domain of a website value ("https://www.acme.com/x" -> "acme.com"). */
const hostOf = (v: string) => v.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0].toLowerCase();

/** A seat's function, when the member can see it. */
const fnOfSeat = (e: EngagementRec) => shown(e.cells.function);
/**
 * A fractional hire on file: any seat, whatever its source (a member's story, a published
 * engagement, a seat Revenue Nomad found), unless its type says it was full-time. Not an open role,
 * and not a job posting that came down with nobody in the seat.
 */
export const isHire = (e: EngagementRec) => {
  if (isOpenRole(e)) return false;
  if (e.source === "Demand scan" && !known(e.cells.operator)) return false;
  // A fractional service a firm named (outsourced accounting, freelance marketers): fractional friendly, but not a hire.
  if (e.service) return false;
  const type = shown(e.cells.type);
  return !type || FRACTIONAL_TYPES.includes(type);
};

/**
 * A fractional leader's hire: a hire (isHire) whose title doesn't read below Lead. C-level, VP,
 * Head, Director, Lead and a title that shows no level count. A Manager or Staff title ("Fractional
 * Finance Manager", "Fractional Content Engineer") doesn't. The server decides from the stored
 * title, whether or not the member can see it, and marks such a seat (EngagementRec.belowLead).
 * "Recently hired" counts these only: its filter, counts, sort and hire line, the onboarding first
 * view and its suggested order, the hire alerts and the connector's hired_function. Every seat is
 * still a hire for Functions hired, repeat hirers, fractional friendly and the benchmarks (isHire).
 */
export const isLeaderHire = (e: EngagementRec) => isHire(e) && !e.belowLead;
/** A seat whose status is Ended (a free fact). */
export const isEndedSeat = (e: EngagementRec) => shown(e.cells.status) === "Ended";
/**
 * A hire Recently hired counts: a leadership hire (isLeaderHire) that hasn't ended. A fractional
 * who has left is no recent hire, whenever the seat started (lib/hired.ts).
 */
export const isRecentHire = (e: EngagementRec) => isLeaderHire(e) && !isEndedSeat(e);

/* ---------- recently hired (the rules are in lib/hired.ts) ---------- */

/** One hire at a company: its seat, its function and the month its start stands for (null when no start is on file). */
interface HireAt {
  e: EngagementRec;
  fn: string | null;
  ym: string | null;
}
const hireCache = new WeakMap<CoInfo, HireAt[]>();
/** A company's leadership hires that haven't ended (isRecentHire), the most recent start first, one with no start on file last. Worked out once per company. */
function hiresAt(i: CoInfo): HireAt[] {
  let h = hireCache.get(i);
  if (!h) {
    h = i.engs.filter(isRecentHire).map((e) => ({ e, fn: fnOfSeat(e), ym: hireMonth(shown(e.cells.start)) }));
    h.sort((a, b) => (b.ym ?? "").localeCompare(a.ym ?? ""));
    hireCache.set(i, h);
  }
  return h;
}
/** The leadership hires a row reads: a seat row its own seat (when it is one), a company or person row the company's. */
const hiresOfRow = (r: Row): HireAt[] => {
  if (r.e && !r.p) return isRecentHire(r.e) ? [{ e: r.e, fn: fnOfSeat(r.e), ym: hireMonth(shown(r.e.cells.start)) }] : [];
  return hiresAt(r.i);
};
/** In one of the functions picked, or any function when none is. */
const fnFits = (fns: readonly string[], fn: string | null) => !fns.length || (!!fn && fns.includes(fn));
/** Inside the window: any time (0), or a start month at most `within` months before this month (a later month too). */
const windowFits = (ym: string | null, within: number, now: number) => !(within > 0) || (!!ym && monthsAgo(ym, now) <= within);

/** The "Recently hired" filter is on: a function picked, or a window of months. (Filters made before the keys existed read as off.) */
export const hiredOn = (f: Pick<Filters, "hiredFn" | "hiredWithin">) => (f.hiredFn?.length ?? 0) > 0 || (f.hiredWithin ?? 0) > 0;

/** A company's hires in `fns` (none picked: any function) inside the window (0: any time), the most recent start first. */
export function hiresOf(i: CoInfo, fns: readonly string[], within: number, now = Date.now()): EngagementRec[] {
  return hiresAt(i)
    .filter((h) => fnFits(fns, h.fn) && windowFits(h.ym, within, now))
    .map((h) => h.e);
}

/**
 * The hire a row stands for under "Recently hired": a seat row its own seat when that seat is a
 * hire that fits, a company or person row the company's most recent hire that fits. Null when none.
 */
export function hireOfRow(r: Row, fns: readonly string[], within: number, now = Date.now()): EngagementRec | null {
  for (const h of hiresOfRow(r)) if (fnFits(fns, h.fn) && windowFits(h.ym, within, now)) return h.e;
  return null;
}

/**
 * The hire line's words: "Hired a fractional CFO" and "Mar 2026". The role title only when the
 * member can see it (a value): a seat whose holder is on file keeps its role locked with the
 * holder (one purchase), and then the line names the function ("Hired a fractional Finance leader").
 */
export function hireLine(e: EngagementRec): { what: string; when: string | null } {
  const role = e.cells.role?.s === "value" ? e.cells.role.v : null;
  const start = shown(e.cells.start);
  return { what: `Hired ${hireWhat(role, shown(e.cells.function))}`, when: start ? startWords(start) || null : null };
}

/** What "Recently hired" reads, for the rows and the sort. */
export interface HireCtx {
  fns: string[];
  within: number;
}

/**
 * The function "Recently hired" opens on. The member's own answer to "who usually gets hired
 * before you" when there is one (`before`, from onboarding). Else the function, other than their
 * own and the catch-alls, that the most companies `keep` lets through hired lately. Else Marketing,
 * or Sales for a marketer.
 */
export function suggestHiredFn(infos: CoInfo[], mine: string | null, keep: (i: CoInfo) => boolean = () => true, before?: unknown): string {
  const own = namedFn(mine);
  const asked = Array.isArray(before) ? before.find((x): x is string => typeof x === "string" && FUNCTIONS.includes(x) && x !== own && !!namedFn(x)) : undefined;
  if (asked) return asked;
  const now = Date.now();
  const n = new Map<string, number>();
  for (const i of infos) {
    if (isFirm(i.c) || !keep(i)) continue;
    const seen = new Set<string>();
    for (const h of hiresAt(i)) if (h.fn && h.fn !== own && namedFn(h.fn) && windowFits(h.ym, HIRED_DEFAULT_WINDOW, now)) seen.add(h.fn);
    for (const fn of seen) n.set(fn, (n.get(fn) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const fn of FUNCTIONS) if ((n.get(fn) ?? 0) > 0 && (!best || n.get(fn)! > n.get(best)!)) best = fn;
  return best ?? (own === "Marketing" ? "Sales" : "Marketing");
}

function infoOf(c: CompanyRec): CoInfo {
  const website = shown(c.cells.website);
  const domain = website ? hostOf(website) : c.iconDomain;
  // Its logo by domain comes from our own route (app/ui/logoIds.ts). Only a company the member can name.
  if (!c.hidden) (rememberLogo(c.iconDomain, c.id), rememberLogo(domain, c.id));
  const engs = engagementsNewest(c);
  const f = c.friendly;
  // What is on file for each function. The server sends open-role functions apart (friendly.hiring)
  // from this round on. Until then they are in friendly.functions, and a seat's own cells tell them apart.
  const openFns = new Set(engs.filter(isHiringRole).map(fnOfSeat).filter((x): x is string => !!x));
  const heldFns = new Set(engs.filter(isHire).map(fnOfSeat).filter((x): x is string => !!x));
  const hired: string[] = [];
  for (const fn of f.functions) if (!hired.includes(fn) && (f.hiring || heldFns.has(fn) || !openFns.has(fn))) hired.push(fn);
  // A seat a member added counts as a hire whatever its type (the server counts it from this round on).
  for (const fn of heldFns) if (!hired.includes(fn)) hired.push(fn);
  const hiringFns = [...(f.hiring ?? openFns)];
  const hiring = hiringFns.filter((fn) => !hired.includes(fn));
  const story: string[] = [];
  for (const e of engs) {
    const fn = fnOfSeat(e);
    if (fn && !hired.includes(fn) && !hiring.includes(fn) && !story.includes(fn)) story.push(fn);
  }
  const fns = [...hired, ...hiring, ...story];
  const people = [...c.people.map((p) => ({ p, e: null })), ...engs.flatMap((e) => e.people.map((p) => ({ p, e })))];
  const latest =
    engs.find((e) => startOf(e)) ??
    [...engs].sort((a, b) => informative(b) - informative(a))[0] ??
    null;
  // A hidden company's website, LinkedIn and About are one unlock: the company itself. That
  // credit also opens the role, the posting and the posted rate of each open role there.
  const coLocked = lockedOf("company", c.id, c.cells).filter((t) => !(c.hidden && ["website", "linkedin", "about"].includes(t.field)));
  const engLocked = engs.flatMap((e) => {
    const all = lockedInEngagement(e);
    return c.hidden && isOpenRole(e) ? all.filter((t) => !(t.entity === "engagement" && OPEN_ROLE_BUNDLE.includes(t.field))) : all;
  });
  const locked = [
    ...(c.hidden ? [{ entity: "company" as const, id: c.id, field: "identity" }] : []),
    ...coLocked,
    ...engLocked,
    ...c.people.flatMap((p) => lockedOf("contact", p.id, p.cells)),
  ];
  const personGated = ["name", "title", "email", "phone", "linkedin"];
  const unlockedByMe =
    !!c.opened || !!c.unlocked || engs.some(engUnlocked) || people.some(({ p }) => personGated.some((g) => p.cells[g] && isUnlocked(p.cells[g])));
  // A locked company has no name to search (the server sends a placeholder), unless the member's plan names it in the lists (shownName).
  const nameHay = fold(c.hidden ? (c.shownName ?? "") : [c.name, domain && !isSharedHost(domain) ? domain : ""].join(" "));
  const liCell = shown(c.cells.linkedin);
  const li = linkedinKey(liCell) ?? (website ? linkedinKey(website) : null);
  // "SaaS · $1M–$5M · 11–50 · TX": the free facts, in place of the name's subline (the HQ is its region here).
  const teaser = c.hidden ? [shown(c.cells.industry), shown(c.cells.revenue), shown(c.cells.employees), shown(c.cells.hq)].filter(Boolean).join(" · ") || (c.empty ? NOTHING_HERE : "") : "";
  const info = { c, domain, fns, fnState: { hired, hiring, story }, hiringFns, people, latest, engs, locked, unlockedByMe, teaser, hay: "", nameHay, li, leads: c.leads?.fns ?? [] };
  // The search text is read only once a search is typed: worked out then, once (a few thousand companies' cells joined).
  let hay: string | undefined;
  Object.defineProperty(info, "hay", {
    enumerable: true,
    get: () => {
      if (hay === undefined) {
        const parts: string[] = [nameHay, ...fns, ...textOf(c.cells)];
        for (const e of engs) parts.push(...textOf(e.cells));
        for (const { p } of people) parts.push(...textOf(p.cells));
        hay = fold(parts.join(" "));
      }
      return hay;
    },
  });
  return info;
}

/**
 * The seat a company card leads with, for this member. A locked company: its open role. Otherwise
 * a seat in the member's own function (one with its holder on file first), then any seat with a
 * holder on file, then the latest seat. So a card reads "Sales seat, held by [locked]" for a VP
 * Sales rather than a nameless research seat in another function.
 */
export function cardSeat(i: CoInfo, fn: string | null): EngagementRec | null {
  if (i.c.hidden) return i.engs.find(isOpenRole) ?? i.latest;
  const holder = (e: EngagementRec) => !!e.yours || known(e.cells.operator);
  const mineFn = namedFn(fn);
  const mine = mineFn ? i.engs.filter((e) => fnOfSeat(e) === mineFn) : [];
  return mine.find(holder) ?? mine[0] ?? i.engs.find(holder) ?? i.latest;
}

/** Derived info per company object. A patched view keeps unchanged companies, so their info (and rows) keep identity too. */
const infoCache = new WeakMap<CompanyRec, CoInfo>();
/**
 * What else is worked out once per company and kept with its record (the new design's fit and open role, ui3/model.ts,
 * which says so here when its code loads): deriveInSlices fills those too, so the first render finds them ready.
 */
type Warm = (i: CoInfo, me: Me) => void;
const warmers: Warm[] = [];
export const alsoDerive = (w: Warm) => void (warmers.includes(w) || warmers.push(w));
/**
 * deriveAll a slice at a time: fills its cache for `companies` in slices of about `sliceMs`,
 * giving the page back between them, so a phone that just downloaded a few thousand companies
 * never freezes on them in one go. deriveAll then finds every one ready. With `me`, what the lists
 * ask of every company for this member is worked out here too (how it stands against their ideal
 * client, its rows, and what alsoDerive names), so the render that follows only reads it.
 */
export async function deriveInSlices(companies: CompanyRec[], sliceMs = 12, me?: Me | null): Promise<void> {
  const icp = me && !icpEmpty(me.icp) ? me.icp! : null;
  await inSlices(
    companies,
    (c) => {
      let i = infoCache.get(c);
      if (!i) infoCache.set(c, (i = infoOf(c)));
      if (!me) return;
      if (icp) icpParts(icp, c);
      for (const w of warmers) w(i, me);
    },
    sliceMs,
  );
  if (!me) return;
  // The rows of each list, kept with each company (rowsFor), a slice at a time too.
  for (const t of RECORD_TYPES) await inSlices(companies, (c) => void rowsFor(t.key, [infoCache.get(c)!]), sliceMs);
}
export function deriveAll(companies: CompanyRec[]): CoInfo[] {
  return companies.map((c) => {
    let i = infoCache.get(c);
    if (!i) {
      i = infoOf(c);
      infoCache.set(c, i);
    }
    return i;
  });
}

/** deriveAll in steps (lib/stepping.ts), each company's rows of every list with it: the server gives its thread back between them. */
export function* deriveSteps(companies: CompanyRec[]): Steps<CoInfo[]> {
  yield* each(companies, (c) => {
    const [i] = deriveAll([c]);
    for (const t of RECORD_TYPES) rowsFor(t.key, [i]);
  });
  return deriveAll(companies);
}

/** An open role: nobody holds the seat yet. A followed role whose posting came down is no longer one. */
export const isOpenSeat = (e: EngagementRec) => !e.closed && (e.source === "Demand scan" || shown(e.cells.status) === "Open role");

/**
 * Fractional seats (open roles included) that started in the last two years and haven't ended. The
 * server sends this as friendly.recent; until it does, it is worked out here from the free start,
 * status and type. A start with only a year reads as its December (lib/hired.ts startMs), as on the server.
 */
export function recentSeats(i: CoInfo): number {
  if (typeof i.c.friendly.recent === "number") return i.c.friendly.recent;
  const cutoff = Date.now() - 2 * 365 * 86_400_000;
  return i.engs.filter((e) => {
    const started = startMs(shown(e.cells.start));
    if (!Number.isFinite(started) || started < cutoff || isEndedSeat(e)) return false;
    const type = shown(e.cells.type);
    return isOpenSeat(e) || e.source === "Published engagement" || (!!type && FRACTIONAL_TYPES.includes(type));
  }).length;
}

/**
 * A plain label for how fractional friendly a company is (the score still sorts). Every tier
 * is an outline chip. The solid ember "Hiring now" chip is the record header's alone (see Fit).
 */
export function fitTier(f: Friendly, engs: number, closedPosting = false, going = false, left: LeftSeat = "fulltime"): { label: string; cls: string } {
  if (f.open) return { label: "Hiring now", cls: "t-hiring" };
  if (f.fractional >= 2 || f.functions.length >= 2) return { label: "Repeat hirer", cls: "t-repeat" };
  if (f.recent) return { label: "Recent seat", cls: "t-recent" };
  // Someone holds a seat there now, whenever it started: never called a past one (lib/seatNow.ts).
  if (f.fractional && going) return { label: "Current seat", cls: "t-recent" };
  // A fractional service a firm named counts as a past seat on file, never as a repeat hire.
  if (f.fractional || f.services) return { label: "Past seat", cls: "t-past" };
  // They went looking for a fractional, but nobody is on file in the seat: not a hire, and not a story.
  if (closedPosting) return { label: "Posting closed", cls: "t-past" };
  // What is left is named by what it is (leftOver): a posting that no longer says they are hiring is not a full-time seat.
  if (engs > 0) return { label: LEFT_LABEL[left], cls: "t-story" };
  return { label: "No seats", cls: "t-none" };
}

/** Someone holds a seat there now, by the one rule every page reads (lib/seatNow.ts). */
export const seatHeldNow = (i: CoInfo): boolean => i.engs.some((e) => !!e.cells.operator && e.cells.operator.s !== "empty" && !isClosedPosting(e) && seatGoing(e));

/** A job posting the scan followed that came down with nobody named in the seat. */
export const isClosedPosting = (e: EngagementRec) => !!e.closed && e.source === "Demand scan" && !known(e.cells.operator);
/** The latest such posting at a company, or null. */
export function lastClosedPosting(i: CoInfo): EngagementRec | null {
  let best: EngagementRec | null = null;
  for (const e of i.engs) if (isClosedPosting(e) && (!best || (e.closedAt ?? e.closed ?? "") > (best.closedAt ?? best.closed ?? ""))) best = e;
  return best;
}
/** "Dec 8", in the viewer's time zone (the year when it isn't this year). */
const shortDay = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });

/**
 * What a seat record is at a company with no fractional hire, no service and no live open role on file. Read from the
 * record itself, never guessed from what is left over:
 *   unseen       an open posting the last clean scan of its job board did not list
 *   posting      any other open posting that is no sign of hiring now (old, an open application, a role at another company)
 *   closed       a posting that came down with nobody named
 *   unconfirmed  a seat nobody has confirmed yet
 *   story        a member's success story
 *   fulltime     a seat whose type says it was not fractional
 *   seat         anything else: a seat, and nothing more is said of it
 */
export type LeftSeat = "unseen" | "posting" | "closed" | "unconfirmed" | "story" | "fulltime" | "seat";
export function leftKind(e: EngagementRec): LeftSeat {
  if (isOpenRole(e)) return e.unseen ? "unseen" : "posting";
  if (e.source === "Demand scan" && !known(e.cells.operator)) return "closed";
  if (e.unconfirmed) return "unconfirmed";
  if (e.source === "Member success story") return "story";
  const type = shown(e.cells.type);
  return type && !FRACTIONAL_TYPES.includes(type) ? "fulltime" : "seat";
}
const LEFT_LABEL: Record<LeftSeat, string> = { unseen: "Posting on file", posting: "Posting on file", closed: "Posting closed", unconfirmed: "Unconfirmed seat", story: "Full-time only", fulltime: "Full-time only", seat: "Seat on file" };
/** What speaks for the company when nothing better is on file: a posting first, then a member story, a full-time seat, any other seat, an unconfirmed one. */
const LEFT_ORDER: readonly LeftSeat[] = ["unseen", "posting", "closed", "story", "fulltime", "seat", "unconfirmed"];
export function leftOver(i: Pick<CoInfo, "engs">): LeftSeat {
  const has = new Set(i.engs.map(leftKind));
  return LEFT_ORDER.find((k) => has.has(k)) ?? "seat";
}
/** The company's tier (fitTier) from its own records: every chip and the connector read this one. */
export const fitTierOf = (i: CoInfo, f: Friendly = i.c.friendly) => {
  const t = fitTier(f, i.engs.length, !!lastClosedPosting(i), seatHeldNow(i), leftOver(i));
  // No link to share for any of them (lib/noLink.ts): a role is on file, never a posting to open.
  return t.label === "Posting on file" && noPostingHere(i) ? { ...t, label: "Role on file" } : t;
};

/** Why an open posting on file is no sign of hiring now, in one sentence. */
function postingWhy(e: EngagementRec, many: boolean): string {
  const it = `${many ? "latest " : ""}${e.noLink ? "open role" : "job posting"}`;
  if (e.unseen) return `The last scan of the job board did not list the ${it} on file here.`;
  if (throughAnother(e.kind)) return `The ${it} on file here is for a role at another company.`;
  if (e.kind === "evergreen" || evergreenTitle(shown(e.cells.role))) return `The ${it} on file here is an open application, not a job.`;
  if (e.kind === "fulltime") return `The ${it} on file here is a full-time job.`;
  if (e.kind === "project") return `The ${it} on file here is not a leader's role.`;
  if (postingOld(e.posted ?? e.opened, Date.now(), e.lastSeen)) return `The ${it} on file here is over ${OPEN_DAYS} days old.`;
  return `The ${it} on file here has not been confirmed as open.`;
}
/** One sentence for what is on file at a company with no fractional seat, service or live open role (leftOver). */
export function leftWhy(i: CoInfo): string {
  const kind = leftOver(i);
  const list = i.engs.filter((e) => leftKind(e) === kind);
  const n = list.length;
  const seats = `${n} ${kind === "fulltime" ? "full-time " : kind === "unconfirmed" ? "unconfirmed " : ""}seat${n > 1 ? "s are" : " is"} on file here`;
  switch (kind) {
    case "unseen":
    case "posting": {
      const open = i.engs.filter(isOpenRole);
      const day = (e: EngagementRec) => e.posted ?? e.opened ?? "";
      return postingWhy(list.reduce((a, b) => (day(b) > day(a) ? b : a)), open.length > 1);
    }
    case "story":
      return `${n} member stor${n > 1 ? "ies mention" : "y mentions"} them. Add the seat and the score goes up.`;
    case "fulltime":
      return `${seats}, and no fractional hire yet.`;
    default:
      return n ? `${seats}.` : "No seats on file yet.";
  }
}

/** One line on why a company scores the way it does. */
export function fitReason(i: CoInfo): string {
  const f = i.c.friendly;
  const seats = f.fractional;
  const fns = f.functions.length;
  const bits: string[] = [];
  if (seats) bits.push(`${seats} fractional seat${seats > 1 ? "s" : ""}${fns > 1 ? ` across ${fns} functions` : fns === 1 ? ` in ${f.functions[0]}` : ""}`);
  if (!seats && f.services) bits.push(`${f.services} fractional service${f.services > 1 ? "s" : ""} on file`);
  if (f.open) bits.push(`${f.open} open role${f.open > 1 ? "s" : ""} now`);
  if (!bits.length) {
    const closed = lastClosedPosting(i);
    if (closed) {
      const on = closed.closedAt ? new Date(closed.closedAt) : closed.closed ? dayOf(closed.closed) : null;
      return `${closed.noLink ? "An open role here closed" : "A job posting here came down"}${on ? ` on ${shortDay(on)}` : ""}. Nobody is on file in the seat.`;
    }
    return i.engs.length ? leftWhy(i) : "No seats on file yet.";
  }
  return bits.join(", ");
}

/* ---------- filters ---------- */

export interface Filters {
  /**
   * "Recently hired": a leadership hire (isLeaderHire) in one of these functions, any function when
   * none is picked, with a start inside `hiredWithin`. A company matches with one such hire, a seat
   * row when it is one, a person row when their company has one. The rules are in lib/hired.ts.
   */
  hiredFn: string[];
  /** The window, in months: 3, 6, 12 or 24 in the app (a link may say any whole number up to 240). 0 is any time. */
  hiredWithin: number;
  rateKnown: boolean;
  contactKnown: boolean;
  notMine: boolean;
  industry: string[];
  /** The industries a company's customers are in (its "Sells to"), apart from its own industry. Any one picked matches. */
  sellsTo: string[];
  employees: string[];
  revenue: string[];
  hq: string[];
  businessModel: string[];
  motion: string[];
  dealSize: string[];
  salesCycle: string[];
  ownership: string[];
  reason: string[];
  pricing: string[];
  /** Roles the weekly scan follows: open now, or closed. */
  roleState: string[];
  fitMin: number;
  fn: string[];
  type: string[];
  statusKnown: boolean;
  source: string[];
  fractionalNamed: boolean;
  emailKnown: boolean;
  relationship: string[];
  /** Countries (CompanyRec.country), and US states or regions under them. */
  country: string[];
  region: string[];
  /** Narrow to the member's Ideal Fractional Profile (Me.icp). The pill over the table, not a chip. */
  icp: boolean;
  /*
   * Find's keys (Stage 1). None is set by the table's own filter rail, so a view of the table reads
   * as before; a list saved from Find carries them in its place and the table's chips clear them.
   */
  /**
   * A seat ended in the last this many months (0: off), in the functions picked under Function when
   * some are. By the end month where the member can see it; an ended seat's end date is locked, so
   * there it is when Merlin recorded the seat as ended (its newest fact), as Crystal Ball reads it.
   */
  endedWithin: number;
  /**
   * Raised money in the last this many months (0: off; 12 and 36 are offered), by the day its latest
   * raise from SEC filings happened (CompanyRec.funding.last): a public-source fact, free.
   */
  raisedWithin: number;
  /** A repeat hirer (the Repeat hirers view, as a filter Find can combine). */
  repeatHirer: boolean;
  /** Hiring a fractional now: an open role (the Hiring now view, as a filter). */
  hiringNow: boolean;
  /** A new leader on the company's own website, in the last 12 months (RN_LEADERS: the sites Merlin reads). */
  newLeader: boolean;
  /** The member follows it. */
  followed: boolean;
  /** The member opened it (paid for it, or it opened free). */
  opened: boolean;
  /** In the member's pipeline (setFilterSets: the pipeline's companies). */
  inPipeline: boolean;
  /** The member has a way in (setFilterSets: Where you can get in's companies, RN_GOOGLE). */
  wayIn: boolean;
  /**
   * Lookalikes: a profile built from seed companies (the member's past clients), as trait tokens
   * (find/lookalikes.ts): "i:SaaS", "e:51–200", "r:$5M–$20M", "g:Texas", "f:Sales", "rep", the seeds
   * themselves "x:<company id>" (never listed) and "min:3", how many traits a company must share.
   * Read from the row alone, so the table and a saved list list the same companies.
   */
  like: string[];
  /**
   * The revenue range a member asked for in words, in $M (0: no floor, or no cap), and the size in
   * people. Labels only: `revenue` and `employees` hold the bands on file that overlap them, and
   * their chips say the range as asked while those bands are unchanged (lib/ask.ts revenueAsked).
   */
  revenueMin: number;
  revenueMax: number;
  employeesMin: number;
  employeesMax: number;
  /** With a revenue filter on: also list the companies with no revenue on file ("Show them"). Off, they are left out. */
  revenueUnknown: boolean;
}

export const EMPTY_FILTERS: Filters = {
  // First, so an address reads "hiredFn:Finance~hiredWithin:6~notMine~icp" (encodeFilters follows this order).
  hiredFn: [],
  hiredWithin: 0,
  rateKnown: false,
  contactKnown: false,
  notMine: false,
  industry: [],
  sellsTo: [],
  employees: [],
  revenue: [],
  hq: [],
  businessModel: [],
  motion: [],
  dealSize: [],
  salesCycle: [],
  ownership: [],
  reason: [],
  pricing: [],
  roleState: [],
  fitMin: 0,
  fn: [],
  type: [],
  statusKnown: false,
  source: [],
  fractionalNamed: false,
  emailKnown: false,
  relationship: [],
  country: [],
  region: [],
  icp: false,
  endedWithin: 0,
  raisedWithin: 0,
  repeatHirer: false,
  hiringNow: false,
  newLeader: false,
  followed: false,
  opened: false,
  inPipeline: false,
  wayIn: false,
  like: [],
  revenueMin: 0,
  revenueMax: 0,
  employeesMin: 0,
  employeesMax: 0,
  revenueUnknown: false,
};

/* ---------- lookalikes: how many of a profile's traits a company shares ---------- */

export type LikeTrait = "industry" | "sellsTo" | "employees" | "revenue" | "region" | "fns" | "repeat";
export const LIKE_TRAITS: LikeTrait[] = ["industry", "sellsTo", "revenue", "employees", "region", "fns", "repeat"];
const LIKE_PREFIX: Record<string, LikeTrait> = { i: "industry", s: "sellsTo", e: "employees", r: "revenue", g: "region", f: "fns" };
/** Who a company sells to, as the values on file (Sells to holds up to three industries). */
export function sellsToOf(c: Pick<CompanyRec, "cells">): string[] {
  const v = shown(c.cells.sellsTo);
  if (!v) return [];
  // Read once per value: the Sells to filter and its counts ask it of every company on every change.
  let out = sellsCache.get(v);
  if (!out) {
    out = picksOf(fieldDef("company", "sellsTo") ?? { sep: "; " }, v);
    if (sellsCache.size > 5000) sellsCache.clear();
    sellsCache.set(v, out);
  }
  return out;
}
const sellsCache = new Map<string, string[]>();
/** A profile's tokens read back: the values of each trait, the seeds, and the traits a company must share. */
export function likeParts(tokens: readonly string[]) {
  const vals: Record<LikeTrait, Set<string>> = { industry: new Set(), sellsTo: new Set(), employees: new Set(), revenue: new Set(), region: new Set(), fns: new Set(), repeat: new Set() };
  const seeds = new Set<string>();
  let min = 0;
  for (const t of tokens) {
    if (t === "rep") vals.repeat.add("yes");
    else if (t.startsWith("x:")) seeds.add(t.slice(2));
    else if (t.startsWith("min:")) min = Math.max(0, Math.round(Number(t.slice(4)) || 0));
    else {
      const at = t.indexOf(":");
      const k = at > 0 ? LIKE_PREFIX[t.slice(0, at)] : undefined;
      if (k) vals[k].add(t.slice(at + 1));
    }
  }
  const traits = LIKE_TRAITS.filter((k) => vals[k].size > 0);
  return { vals, seeds, traits, min: Math.min(traits.length, min || Math.min(3, traits.length)) };
}
/**
 * The new rule's tokens (RN_LIKE2, lib/like.ts), beside the ones above. The older rule passes over them. Each belongs to a
 * trait the page shows, and goes when that one is turned off (withoutTrait).
 */
const LIKE2_PREFIX: Record<string, LikeKey> = { ...LIKE_PREFIX, a: "sellsTo", w: "what", c: "customerSize", b: "model", t: "team" };
const LIKE2_CACHE = new Map<string, LikeFacts>();
/** A profile's values as the new rule reads them. */
export function likeFactsOf(tokens: readonly string[]): LikeFacts {
  const key = tokens.join("\n");
  const had = LIKE2_CACHE.get(key);
  if (had) return had;
  const out: Record<LikeKey, string[]> = Object.fromEntries(LIKE_KEYS.map((k) => [k, []])) as never;
  for (const t of tokens) {
    if (t === "rep") out.repeat.push("yes");
    const at = t.indexOf(":");
    const k = at > 0 ? LIKE2_PREFIX[t.slice(0, at)] : undefined;
    if (k) out[k].push(t.slice(at + 1));
  }
  if (LIKE2_CACHE.size > 200) LIKE2_CACHE.clear();
  LIKE2_CACHE.set(key, out);
  return out;
}
/**
 * The new rule reads this profile: it is on (`two`), the profile was made while it was, and it has an industry or customers
 * to start from. Else the older rule does, so a list saved before the switch stays as it was.
 */
export const likeTwo = (tokens: readonly string[], two: boolean): boolean => two && tokens.includes(LIKE_RULE) && starts2(likeFactsOf(tokens));
/** A company's values as the new rule reads them: what shows to the member on its record, and what its own pages add. */
export function likeFactsAt(i: CoInfo): LikeFacts {
  let had = factsAt.get(i);
  if (!had) factsAt.set(i, (had = readLikeFacts(i)));
  return had;
}
/** Read once per company as it was worked out: a list asks every company, three times over for the ones it ranks. */
const factsAt = new WeakMap<CoInfo, LikeFacts>();
function readLikeFacts(i: CoInfo): LikeFacts {
  const c = i.c;
  const one = (v: string | null | undefined) => (v ? [v] : []);
  const more = c.sellsMore;
  return {
    sellsTo: [...sellsToOf(c), ...(more?.any ? [ANY] : [])],
    what: one(more?.what),
    industry: one(shown(c.cells.industry)),
    customerSize: one(shown(c.cells.customerSize)),
    model: one(shown(c.cells.businessModel)),
    team: more?.team ?? [],
    fns: i.fnState.hired.filter((f) => f !== "Other"),
    employees: one(shown(c.cells.employees)),
    revenue: one(shown(c.cells.revenue)),
    repeat: repeatHirer(i) ? ["yes"] : [],
    region: one(regionOf(c)),
  };
}
/** The traits a row shares with the profile, in LIKE_TRAITS order. */
export function likeShared(parts: ReturnType<typeof likeParts>, r: Row): LikeTrait[] {
  const c = r.i.c;
  const out: LikeTrait[] = [];
  for (const k of parts.traits) {
    const v = parts.vals[k];
    const hit =
      k === "industry" ? v.has(shown(c.cells.industry) ?? "") :
      // Shared when any value overlaps; a company with none on file can't share it (likeTest doesn't count it either).
      k === "sellsTo" ? sellsToOf(c).some((x) => v.has(x)) :
      k === "employees" ? v.has(shown(c.cells.employees) ?? "") :
      k === "revenue" ? v.has(shown(c.cells.revenue) ?? "") :
      k === "region" ? v.has(regionOf(c) ?? "") :
      k === "fns" ? r.i.fnState.hired.some((f) => v.has(f)) :
      repeatHirer(r.i);
    if (hit) out.push(k);
  }
  return out;
}
/**
 * A company like the profile: not a seed, not in the member's pipeline, sharing at least `min` traits.
 * `countries`: the member's country choice (their ideal client's). With one set, a company on file in
 * another country is left out, and a company with no country on file stays (nothing says it is elsewhere).
 * `two`: read by the new rule (Me.like2, lib/like.ts) when it can (likeTwo), where the number of traits decides nothing.
 */
export function likeTest(tokens: readonly string[], countries: readonly string[] = [], two = false): (r: Row) => boolean {
  const parts = likeParts(tokens);
  if (!parts.traits.length) return () => false;
  const want = new Set(countries.map(countryKey));
  const here = (r: Row) => {
    if (!want.size) return true;
    const c = countryOf(r.i.c);
    return !c || want.has(countryKey(c));
  };
  if (likeTwo(tokens, two)) {
    const p = likeFactsOf(tokens);
    return (r) => !parts.seeds.has(r.i.c.id) && !memberSets.pipeline?.has(r.i.c.id) && here(r) && likeness(p, likeFactsAt(r.i)).match;
  }
  // Sells to counts only where both sides have it on file: a company with none is held to the other traits alone.
  const minFor = (r: Row) => (parts.vals.sellsTo.size && !sellsToOf(r.i.c).length ? Math.min(parts.min, parts.traits.length - 1) : parts.min);
  return (r) => !parts.seeds.has(r.i.c.id) && !memberSets.pipeline?.has(r.i.c.id) && here(r) && likeShared(parts, r).length >= Math.max(1, minFor(r));
}
/** "in the US or the UK", the country choice a lookalike list keeps to, or "" with none. */
export const likeCountryWords = (countries: readonly string[] | null | undefined): string => {
  const xs = (countries ?? []).map(countryShort);
  if (!xs.length) return "";
  const the = xs.map((x) => (x === "US" || x === "UK" ? `the ${x}` : x));
  return `in ${the.length > 1 ? `${the.slice(0, -1).join(", ")} or ${the[the.length - 1]}` : the[0]}`;
};

/* ---------- Find's signals: what the member's own data and the company's news say ---------- */

export type SignalKey = "repeatHirer" | "hiringNow" | "newLeader" | "followed" | "opened" | "inPipeline" | "wayIn";
export const SIGNAL_KEYS: SignalKey[] = ["repeatHirer", "hiringNow", "newLeader", "followed", "opened", "inPipeline", "wayIn"];
export const SIGNAL_LABEL: Record<SignalKey, string> = {
  repeatHirer: "Repeat hirer",
  hiringNow: "Hiring a fractional now",
  newLeader: "New leader this year",
  followed: "You follow it",
  opened: "You opened it",
  inPipeline: "In your pipeline",
  wayIn: "You have a way in",
};
/** The windows Find offers for "A seat ended in the last": 3, 6 and 12 months. */
export const ENDED_WINDOWS = [3, 6, 12];
/** "A seat ended in the last 90 days" (3 months reads as 90 days, as the mockup says it). */
export const endedLabel = (months: number) => `A seat ended in the last ${months === 3 ? "90 days" : months === 12 ? "12 months" : `${months} months`}`;

/**
 * The member's own sets the signals read and the table doesn't carry: the companies in their
 * pipeline and those they have a way into. Null: not loaded (or not on: RN_GOOGLE), so the filter
 * lists nothing and Find says why. The browser holds one member, so these are set once per load.
 */
const memberSets: { pipeline: Set<string> | null; wayIn: Set<string> | null } = { pipeline: null, wayIn: null };
export function setFilterSets(x: { pipeline?: Iterable<string> | null; wayIn?: Iterable<string> | null }) {
  if (x.pipeline !== undefined) memberSets.pipeline = x.pipeline ? new Set(x.pipeline) : null;
  if (x.wayIn !== undefined) memberSets.wayIn = x.wayIn ? new Set(x.wayIn) : null;
}
export const filterSetsKnown = () => ({ pipeline: memberSets.pipeline !== null, wayIn: memberSets.wayIn !== null });

const YEAR_MS = 365 * 86_400_000;
export function signalTest(key: SignalKey): (r: Row) => boolean {
  switch (key) {
    case "repeatHirer":
      return (r) => repeatHirer(r.i);
    case "hiringNow":
      return (r) => tabTest("hiring", r);
    case "newLeader":
      return (r) => {
        const now = Date.now();
        return r.i.leads.some((l) => !!l.since && Number.isFinite(Date.parse(l.since.length === 7 ? `${l.since}-01` : l.since)) && now - Date.parse(l.since.length === 7 ? `${l.since}-01` : l.since) <= YEAR_MS);
      };
    case "followed":
      return (r) => r.i.c.following;
    case "opened":
      return (r) => r.i.unlockedByMe;
    case "inPipeline":
      return (r) => !!memberSets.pipeline?.has(r.i.c.id);
    case "wayIn":
      return (r) => !!memberSets.wayIn?.has(r.i.c.id);
  }
}

/** The windows "Raised in the last" offers: 12 months and 3 years. */
export const RAISED_WINDOWS = [12, 36];
/** "Raised in the last 12 months", "Raised in the last 3 years". */
export const raisedLabel = (months: number) => `Raised in the last ${months % 12 === 0 && months > 12 ? `${months / 12} years` : `${months} months`}`;
/** The company raised money in the last `months` months, by its latest raise from SEC filings. */
export const raisedTest = (months: number, now = Date.now()) => (r: Row) => raisedWithin(r.i.c.funding, months, now);

/** The month a seat ended, as Find reads it: its end month where on show, else when its newest fact was recorded. */
function endedAt(e: EngagementRec): number | null {
  if (!isEndedSeat(e)) return null;
  const end = shown(e.cells.end);
  if (end) {
    const m = /^(\d{4})(?:-(\d{2}))?/.exec(end);
    if (m) return Date.UTC(Number(m[1]), m[2] ? Number(m[2]) - 1 : 11, 28);
  }
  const at = e.updatedAt ? Date.parse(e.updatedAt) : NaN;
  return Number.isFinite(at) ? at : null;
}
/** A row with a seat that ended inside the window, in one of `fns` (any function when none). */
export function endedTest(months: number, fns: readonly string[], now = Date.now()): (r: Row) => boolean {
  const cut = now - months * 31 * 86_400_000;
  return (r) =>
    (r.p ? r.i.engs : engsOf(r)).some((e) => {
      if (fns.length && !fns.includes(shown(e.cells.function) ?? "")) return false;
      const at = endedAt(e);
      return at !== null && at >= cut && at <= now + 31 * 86_400_000;
    });
}

export type ToggleKey = "rateKnown" | "contactKnown" | "notMine" | "statusKnown" | "fractionalNamed" | "emailKnown";
export type ListKey =
  | "industry"
  | "sellsTo"
  | "employees"
  | "revenue"
  | "hq"
  | "businessModel"
  | "motion"
  | "dealSize"
  | "salesCycle"
  | "ownership"
  | "fn"
  | "type"
  | "reason"
  | "pricing"
  | "roleState"
  | "source"
  | "relationship"
  | "country"
  | "region";
/** Lists whose options come from the records (HQ, country, region), not from a pick list. */
type OpenList = "hq" | "country" | "region";

/** A function a label can name: "Executive" and "Other" are catch-alls, so a sentence says "your function" instead. */
export const namedFn = (fn: string | null) => (fn && fn !== "Other" && fn !== "Executive" ? fn : null);
/** The "No fractional Sales yet" filter as the member reads it, in the sidebar and on its chip. */
export const notMineLabel = (fn: string | null) => (namedFn(fn) ? `No fractional ${fn} yet` : "No fractional in your function yet");

export const TOGGLE_LABEL: Record<ToggleKey, string> = {
  rateKnown: "Rate on file",
  contactKnown: "Hiring contact on file",
  notMine: "No fractional in your function yet",
  statusKnown: "Status on file",
  fractionalNamed: "Seat holder on file",
  emailKnown: "Email on file",
};
export const LIST_LABEL: Record<ListKey, string> = {
  industry: "Industry",
  sellsTo: "Sells to",
  employees: "Employees",
  revenue: "Revenue",
  hq: "HQ",
  businessModel: "Business model",
  motion: "Sales motion",
  dealSize: "Deal size",
  salesCycle: "Sales cycle",
  ownership: "Ownership",
  reason: "Why they hired",
  pricing: "Pricing",
  roleState: "Open roles",
  fn: "Function",
  type: "Type",
  source: "Source",
  relationship: "Relationship",
  country: "Country",
  region: "Region",
};
export const FIT_STEPS = [0, 20, 40, 60, 80];
/** Followed roles by where they stand: the posting is still up, or it came down. */
export const ROLE_STATES = ["Open now", "Closed"];
export const hasRoleDates = (i: CoInfo) => i.engs.some((e) => !!e.opened || isOpenRole(e));
/** A YYYY-MM-DD day as a local date, so the day shown is the day stored. */
export const dayOf = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
/** Days between the first day a posting was seen and the day it came down (at least 1). */
export const daysListed = (opened: string, closed: string) => Math.max(1, Math.round((dayOf(closed).getTime() - dayOf(opened).getTime()) / 86_400_000));

export const LIST_OPTIONS: Record<Exclude<ListKey, OpenList>, string[]> = {
  industry: RN_INDUSTRIES,
  // Who a company sells to is said in the same industries (lib/tableFields.ts: the sellsTo field's options).
  sellsTo: RN_INDUSTRIES,
  employees: RN_EMPLOYEES,
  revenue: RN_REVENUE,
  businessModel: BUSINESS_MODELS,
  motion: RN_MOTIONS,
  dealSize: RN_DEAL_SIZES,
  salesCycle: RN_SALES_CYCLES,
  ownership: OWNERSHIP_TYPES,
  reason: HIRE_REASONS,
  pricing: PRICING_MODELS,
  roleState: ROLE_STATES,
  fn: FUNCTIONS,
  type: ENGAGEMENT_TYPES,
  // One option per label: Revenue Nomad's research covers people (Clay) and seats (Seat scan) alike.
  source: Object.keys(SOURCE_LABEL).filter((k, i, all) => all.findIndex((x) => SOURCE_LABEL[x] === SOURCE_LABEL[k]) === i),
  relationship: RELATIONSHIPS,
};

/** A row of the current record type. */
export interface Row {
  key: string;
  i: CoInfo;
  e?: EngagementRec | null;
  p?: PersonRec;
}

const rowCache: Record<RecordType, WeakMap<CoInfo, Row[]>> = { companies: new WeakMap(), engagements: new WeakMap(), people: new WeakMap() };
export function rowsFor(type: RecordType, infos: CoInfo[]): Row[] {
  const cache = rowCache[type];
  return infos.flatMap((i) => {
    let rs = cache.get(i);
    if (!rs) {
      rs =
        type === "companies"
          ? [{ key: i.c.id, i }]
          : type === "engagements"
            ? i.engs.map((e) => ({ key: e.id, i, e }))
            : i.people.map(({ p, e }) => ({ key: p.id, i, e, p }));
      cache.set(i, rs);
    }
    return rs;
  });
}

const engsOf = (r: Row) => (r.e ? [r.e] : r.p ? [] : r.i.engs);
const peopleOf = (r: Row) => (r.p ? [r.p] : r.e ? r.e.people : r.i.people.map((x) => x.p));
const personKnown = (p: PersonRec) => ["name", "email", "phone", "linkedin"].some((f) => known(p.cells[f]));

/** An old address's tab key to today's: "friendly" was the tab Repeat hirers replaced, and "needs" (Needs facts, gone) opens All. */
export const tabOf = (v: string | null): Tab | null => (v === "friendly" ? "repeat" : v === "needs" ? "all" : TABS.find((x) => x.key === v)?.key ?? null);

/**
 * A repeat hirer: 2 or more fractional hires on file, or fractional hires in 2 or more
 * functions. Only hires count (Friendly.fractional and .functions leave out open roles and
 * postings), so an open role alone never makes one.
 */
export function repeatHirer(i: CoInfo) {
  const f = i.c.friendly;
  return f.fractional >= 2 || f.functions.length >= 2;
}

/** Fractional friendly (an open role, or a fit tier of Medium or better). The MCP fractional_friendly filter still uses it. */
export function friendlyCo(i: CoInfo) {
  return i.c.friendly.open > 0 || i.c.friendly.tier === "High" || i.c.friendly.tier === "Medium";
}

const personUnlocked = (p: PersonRec) => ["name", "email", "phone", "linkedin"].some((f) => isUnlocked(p.cells[f]));

export function tabTest(tab: Tab, r: Row): boolean {
  const i = r.i;
  switch (tab) {
    case "repeat":
      return repeatHirer(i);
    case "hiring":
      // A seat row (and a person tied to a seat) is in Hiring now when that seat is an open role at a company hiring (isDemandRole).
      if (r.e) return isDemandRole(r.e);
      return i.c.friendly.open > 0;
    case "following":
      return i.c.following;
    case "unlocked":
      // A company opens with its seats and people, however it opened (CompanyRec.opened): they are listed with it.
      if (i.c.opened || i.c.unlocked) return true;
      if (r.p) return personUnlocked(r.p);
      if (r.e) return engUnlocked(r.e) || r.e.people.some(personUnlocked);
      return i.unlockedByMe;
    case "needs":
      return COMPANY_FILL.some((f) => i.c.cells[f]?.s === "empty");
    default:
      return true;
  }
}

type Test = (r: Row) => boolean;
interface Clause {
  group: string;
  test: Test;
}

/** Lowercase with accents taken off ("José Núñez" -> "jose nunez"), the same on both sides of a match. */
export const fold = (v: string): string => v.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();

/**
 * What a search box holds, as words to match, accents folded. A pasted address loses its
 * https://, www. and path ("https://www.acme.com/about" -> "acme.com"). A LinkedIn company page
 * stays one key with its name ("linkedin.com/company/acme"): linkedin.com alone is no company's site.
 */
export function searchWords(q: string): string[] {
  let s = fold(q.slice(0, 400)).trim();
  const li = linkedinKey(s);
  if (li) return [li];
  const url = s.match(/^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:[/?#]\S*)?$/);
  if (url && (/^(https?:\/\/|www\.)/.test(s) || /[/?#]/.test(s))) s = url[1];
  else s = s.replace(/^https?:\/\//, "").replace(/^www\./, "");
  return s.split(/\s+/).filter(Boolean);
}

/** A word typed, as search matches it: a US state's name also finds its two-letter code ("texas" finds "Austin, TX"). */
type Tok = { t: string; code?: string };
const STATE_CODE: Record<string, string> = {};
function stateCodes(): Record<string, string> {
  if (!Object.keys(STATE_CODE).length) for (const [k, v] of Object.entries(US_STATES)) STATE_CODE[v] = k;
  return STATE_CODE;
}
/** A US state's name, as typed ("Texas", "new york"). The search box never offers to add one as a company. */
export const isStateName = (q: string): boolean => {
  const t = fold(q).trim().replace(/\s+/g, " ");
  return Object.prototype.hasOwnProperty.call(stateCodes(), t) || Object.prototype.hasOwnProperty.call(US_STATES, t);
};
function searchToks(q: string): Tok[] {
  const w = searchWords(q);
  const codes = stateCodes();
  const own = (k: string) => (Object.prototype.hasOwnProperty.call(codes, k) ? codes[k] : undefined);
  const out: Tok[] = [];
  for (let k = 0; k < w.length; k++) {
    const two = k + 1 < w.length ? own(`${w[k]} ${w[k + 1]}`) : undefined;
    if (two) {
      out.push({ t: `${w[k]} ${w[k + 1]}`, code: two });
      k++;
      continue;
    }
    out.push({ t: w[k], code: own(w[k]) });
  }
  return out;
}
const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);
/** `w` stands in `h` as a whole word. */
function wordIn(h: string, w: string): boolean {
  for (let at = h.indexOf(w); at >= 0; at = h.indexOf(w, at + 1)) if (!isWordChar(h[at - 1]) && !isWordChar(h[at + w.length])) return true;
  return false;
}
/** `w` starts a word in `h`. */
function wordStartIn(h: string, w: string): boolean {
  for (let at = h.indexOf(w); at >= 0; at = h.indexOf(w, at + 1)) if (!isWordChar(h[at - 1])) return true;
  return false;
}
const tokIn = (h: string, k: Tok) => h.includes(k.t) || (!!k.code && wordIn(h, k.code));
/** At most one letter apart: one changed, added or dropped, or two side by side swapped ("salesfroce", "salesfeild"). */
export function oneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  while (i < la && i < lb && a[i] === b[i]) i++;
  if (la === lb) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
const words = (h: string) => h.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** A typo of a name's word: words of 5 letters or more, one edit away from a word (or the start of one, while still typing). */
function nearIn(label: string, t: string): boolean {
  if (t.length < 5 || /[^\p{L}\p{N}]/u.test(t)) return false;
  return words(label).some((w) => oneEdit(t, w) || (w.length > t.length && oneEdit(t, w.slice(0, t.length))));
}

/**
 * What a row shows, for search: the company's name and domain, then that row's own values. A
 * company row also reads its functions, its company facts and what the member can see on its
 * seats and people. Links, emails, phones and the About text are left out.
 */
const rowHay = new WeakMap<Row, string>();
export function hayOf(r: Row): string {
  if (!r.e && !r.p) return r.i.hay;
  let h = rowHay.get(r);
  if (h === undefined) {
    // The company's industry too: the no-results line says search reads companies, functions and industries.
    const parts = [r.i.nameHay, shown(r.i.c.cells.industry) ?? ""];
    if (r.p) parts.push(...textOf(r.p.cells));
    else if (r.e) {
      parts.push(...textOf(r.e.cells));
      for (const p of r.e.people) parts.push(...textOf(p.cells));
    }
    h = fold(parts.join(" "));
    rowHay.set(r, h);
  }
  return h;
}

/**
 * The name a row goes by, for ranking and typos: a company's name and domain (nameHay), a person's
 * name, a seat's role and who held it, each with the company's name. Only what the member can see.
 */
const rowLabel = new WeakMap<Row, string>();
function labelOf(r: Row): string {
  if (!r.e && !r.p) return r.i.nameHay;
  let h = rowLabel.get(r);
  if (h === undefined) {
    const own = r.p ? [shown(r.p.cells.name)] : [shown(r.e!.cells.role), shown(r.e!.cells.operator)];
    h = fold([...own.filter(Boolean), r.i.nameHay].join(" "));
    rowLabel.set(r, h);
  }
  return h;
}
/** The exact names a row answers to: a company's name or website, a person's name, a seat's role. */
function exactNames(r: Row): string[] {
  if (r.p) return [fold(shown(r.p.cells.name) ?? "")];
  if (r.e) return [fold(shown(r.e.cells.role) ?? "")];
  const c = r.i.c;
  return [fold(c.hidden ? (c.shownName ?? "") : c.name), r.i.domain && !isSharedHost(r.i.domain) ? r.i.domain : ""].filter(Boolean);
}

export function searchTest(q: string): Test | null {
  const toks = searchToks(q);
  if (!toks.length) return null;
  // A LinkedIn company page finds the company whose LinkedIn it is, and only that one.
  if (toks.length === 1 && toks[0].t.startsWith("linkedin.com/")) {
    const key = toks[0].t;
    return (r) => r.i.li === key;
  }
  // The About text is not searched: the table carries it without its text (Cell.lazy) and a record loads it when it opens.
  return (r) => {
    const h = hayOf(r);
    return toks.every((k) => tokIn(h, k) || nearIn(labelOf(r), k.t));
  };
}

/**
 * How well a row matches what was typed, best first (owner, Dec 30, 2026): 0 its exact name (or website), 1 a company whose name
 * starts with it, 2 every word starts a word of its name, 3 they start words elsewhere on the row (an industry, a title, someone
 * there), 4 a near miss (a typo), 5 the middle of a word. Across companies, people and seats alike, so the search box can put the
 * best group first: people start at 2, so a company named so comes before them.
 */
export function matchTier(r: Row, q: string): number {
  return tierOf(r, searchToks(q));
}
function tierOf(r: Row, toks: Tok[]): number {
  if (!toks.length) return 4;
  if (toks.length === 1 && toks[0].t.startsWith("linkedin.com/")) return r.i.li === toks[0].t ? 0 : 4;
  const whole = toks.map((k) => k.t).join(" ");
  if (exactNames(r).some((n) => n === whole)) return 0;
  const label = labelOf(r);
  if (!r.p && !r.e && label.startsWith(whole)) return 1;
  const starts = (h: string) => toks.every((k) => wordStartIn(h, k.t) || (!!k.code && wordIn(h, k.code)));
  if (starts(label)) return 2;
  const h = hayOf(r);
  if (starts(h)) return 3;
  return toks.every((k) => tokIn(h, k)) ? 5 : 4;
}
/** The tier, and in it a whole word of the name before the start of one ("qast5" is Qast5 before Qast54). */
const rankOf = (r: Row, toks: Tok[]): number => tierOf(r, toks) * 2 + (toks.every((k) => wordIn(labelOf(r), k.t) || (!!k.code && wordIn(labelOf(r), k.code))) ? 0 : 1);

/** Three letters or fewer say nothing inside a word: the search box leaves out a row that has them nowhere else. */
const SHORT = 3;
export function insideOnly(r: Row, q: string): boolean {
  const toks = searchToks(q).filter((k) => k.t.replace(/[^\p{L}\p{N}]/gu, "").length <= SHORT);
  const h = hayOf(r);
  return toks.some((k) => !wordStartIn(h, k.t) && !(k.code && wordIn(h, k.code)));
}

/** While searching, the best matches come first (matchTier); within a tier the order is kept. */
export function rankByQuery(rows: Row[], q: string): Row[] {
  const toks = searchToks(q);
  if (!toks.length) return rows;
  return rows.map((r, n) => ({ r, n, k: rankOf(r, toks) })).sort((a, b) => a.k - b.k || a.n - b.n).map((x) => x.r);
}

/* ---------- HQ by place ---------- */

const US_STATES: Record<string, string> = {
  al: "alabama", ak: "alaska", az: "arizona", ar: "arkansas", ca: "california", co: "colorado", ct: "connecticut", de: "delaware",
  fl: "florida", ga: "georgia", hi: "hawaii", id: "idaho", il: "illinois", in: "indiana", ia: "iowa", ks: "kansas", ky: "kentucky",
  la: "louisiana", me: "maine", md: "maryland", ma: "massachusetts", mi: "michigan", mn: "minnesota", ms: "mississippi", mo: "missouri",
  mt: "montana", ne: "nebraska", nv: "nevada", nh: "new hampshire", nj: "new jersey", nm: "new mexico", ny: "new york",
  nc: "north carolina", nd: "north dakota", oh: "ohio", ok: "oklahoma", or: "oregon", pa: "pennsylvania", ri: "rhode island",
  sc: "south carolina", sd: "south dakota", tn: "tennessee", tx: "texas", ut: "utah", vt: "vermont", va: "virginia", wa: "washington",
  wv: "west virginia", wi: "wisconsin", wy: "wyoming", dc: "district of columbia",
};
const COUNTRY_ALIAS: Record<string, string> = { us: "united states", usa: "united states", "u.s.": "united states", "u.s.a.": "united states", uk: "united kingdom" };
/**
 * An HQ as the words of its place, with state codes spelled out: "Venice , Ca" and "Los Angeles,
 * CA" both read "... california". A two-letter part counts as a state only when it stands alone
 * between commas, so "LA" inside "LA Metro" stays as it is.
 */
export function placeWords(v: string): string[] {
  const parts = v.toLowerCase().split(",").map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    const own = (m: Record<string, string>) => (Object.prototype.hasOwnProperty.call(m, p) ? m[p] : undefined);
    const spelled = own(COUNTRY_ALIAS) ?? (p.length === 2 ? own(US_STATES) : undefined) ?? p;
    out.push(...spelled.split(/[\s.]+/).filter(Boolean));
  }
  return out;
}
const placeCache = new Map<string, Set<string>>();
const placeSet = (v: string) => {
  let s = placeCache.get(v);
  if (!s) {
    s = new Set(placeWords(v));
    placeCache.set(v, s);
  }
  return s;
};
/** An HQ filter: every word of the place the member asked for is in the company's HQ ("california" catches "San Diego, CA"). */
function hqTest(opt: string): Test {
  const want = placeWords(opt);
  return (r) => {
    const v = shown(r.i.c.cells.hq);
    if (!v || !want.length) return false;
    const have = placeSet(v);
    return want.every((w) => have.has(w));
  };
}

/** Tests for one option of a list filter (used for facet counts too). */
export function optionTest(key: ListKey, opt: string): Test {
  switch (key) {
    case "hq":
      return hqTest(opt);
    case "sellsTo":
      return (r) => sellsToOf(r.i.c).includes(opt);
    case "industry":
    case "employees":
    case "revenue":
    case "businessModel":
    case "motion":
    case "dealSize":
    case "salesCycle":
    case "ownership":
      return (r) => shown(r.i.c.cells[key]) === opt;
    case "reason":
    case "pricing":
      return (r) => (r.p ? r.i.engs : engsOf(r)).some((e) => shown(e.cells[key]) === opt);
    case "fn":
      return (r) => (r.e ? shown(r.e.cells.function) === opt : r.p ? r.i.fns.includes(opt) : r.i.fns.includes(opt));
    case "type":
      return (r) => (r.p ? r.i.engs : engsOf(r)).some((e) => shown(e.cells.type) === opt);
    case "roleState":
      // Open now is the Hiring now view's own test: one definition of open, so the chip and the
      // view always agree. Closed: a role the scan followed came down.
      if (opt === "Closed") return (r) => (r.p ? r.i.engs : engsOf(r)).some((e) => !!e.closed);
      return (r) => tabTest("hiring", r);
    case "source": {
      const same = (src: string) => src === opt || (!!SOURCE_LABEL[src] && SOURCE_LABEL[src] === SOURCE_LABEL[opt]);
      return (r) => (r.p ? same(r.p.source) : engsOf(r).some((e) => same(e.source)));
    }
    case "relationship":
      return (r) => peopleOf(r).some((p) => shown(p.cells.relationship) === opt);
    case "country": {
      const k = countryKey(opt);
      return (r) => {
        const c = countryOf(r.i.c);
        return !!c && countryKey(c) === k;
      };
    }
    case "region": {
      const k = opt.toLowerCase();
      return (r) => regionOf(r.i.c)?.toLowerCase() === k;
    }
  }
}

/**
 * The values a row has for a list whose options match by equality (what optionTest compares
 * against), so the facet counts read each row once instead of once per option. Null for the
 * lists optionTest matches another way (HQ by place, role state, source by label).
 */
const BY_VALUE = new Set<ListKey>(["industry", "sellsTo", "employees", "revenue", "businessModel", "motion", "dealSize", "salesCycle", "ownership", "reason", "pricing", "type", "fn", "relationship"]);
function valuesOf(key: ListKey, r: Row, hiring = false): (string | null)[] | null {
  switch (key) {
    case "industry":
    case "employees":
    case "revenue":
    case "businessModel":
    case "motion":
    case "dealSize":
    case "salesCycle":
    case "ownership":
      return [shown(r.i.c.cells[key])];
    case "sellsTo":
      return sellsToOf(r.i.c);
    case "reason":
    case "pricing":
      return (r.p ? r.i.engs : engsOf(r)).map((e) => shown(e.cells[key]));
    case "type":
      return (r.p ? r.i.engs : engsOf(r)).map((e) => shown(e.cells.type));
    case "fn":
      return r.e ? [shown(r.e.cells.function)] : hiring ? r.i.hiringFns : r.i.fns;
    case "relationship":
      return peopleOf(r).map((p) => shown(p.cells.relationship));
    default:
      return null;
  }
}

export function toggleTest(key: ToggleKey, me: Me): Test {
  switch (key) {
    case "rateKnown":
      return (r) => (r.p ? r.i.engs : engsOf(r)).some((e) => known(e.cells.rate));
    case "contactKnown":
      return (r) => peopleOf(r).some(personKnown);
    case "notMine":
      // They hired fractionals in other functions, and none in the member's own.
      return (r) => {
        // A company with an open role in the member's function is hiring that seat now, so it is not "no seat yet".
        // Nor is one where a member story or a closed posting names the function: its chip shows on the row.
        // A fractional or interim leader on the company's site counts as a fractional hire in that function.
        const s = r.i.fnState;
        const frac = fractionalLeadFns(r.i);
        return !!me.function && (s.hired.length > 0 || frac.length > 0) && !s.hired.includes(me.function) && !s.hiring.includes(me.function) && !s.story.includes(me.function) && !frac.includes(me.function);
      };
    case "statusKnown":
      return (r) => (r.p ? r.i.engs : engsOf(r)).some((e) => known(e.cells.status));
    case "fractionalNamed":
      return (r) => (r.p ? r.i.engs : engsOf(r)).some((e) => known(e.cells.operator));
    case "emailKnown":
      return (r) => peopleOf(r).some((p) => known(p.cells.email));
  }
}

const TOGGLES: ToggleKey[] = ["rateKnown", "contactKnown", "notMine", "statusKnown", "fractionalNamed", "emailKnown"];
const LISTS: ListKey[] = ["industry", "sellsTo", "employees", "revenue", "hq", "country", "region", "businessModel", "motion", "dealSize", "salesCycle", "ownership", "fn", "type", "reason", "pricing", "roleState", "source", "relationship"];

/** The member's own lists (what they follow, what they paid for): the Ideal Fractional Profile never narrows them. */
export const ICP_FREE_TABS: Tab[] = ["following", "unlocked"];
/** The Ideal Fractional Profile narrows this list: its pill is on, it names something, and the view is not one of the member's own lists. */
export const icpApplies = (f: Pick<Filters, "icp">, tab: Tab, me: Pick<Me, "icp">) => f.icp && !icpEmpty(me.icp) && !ICP_FREE_TABS.includes(tab);

/** The list asks who is hiring now: the Hiring now view, its signal, or "Open now". A function picked beside it is the one they are hiring in. */
const asksHiring = (f: Filters, tab: Tab) => tab === "hiring" || f.hiringNow || (f.roleState.length > 0 && !f.roleState.includes("Closed"));

function clauses(f: Filters, tab: Tab, q: string, me: Me): Clause[] {
  const out: Clause[] = [];
  if (tab !== "all") out.push({ group: "tab", test: (r) => tabTest(tab, r) });
  // A full-time job is no fractional match: Hiring now leaves it out unless the member asks for Full-time (Type, so its
  // facet still counts the full-time jobs there are).
  if (tab === "hiring" && !wantsFullTime(f.type)) out.push({ group: "type", test: (r) => !r.e || !isFullTimeJob(r.e) });
  // A fractional firm (agency, marketplace) is not a client: a guard, should a record ever carry firm.
  out.push({ group: "firms", test: (r) => !isFirm(r.i.c) });
  // The member's Ideal Fractional Profile, while its pill is on (never on Following or Unlocked).
  const icp = icpApplies(f, tab, me) ? me.icp : null;
  if (icp) {
    const t = icpTest(icp);
    out.push({ group: "icp", test: (r) => t(r.i.c) });
  }
  const st = searchTest(q);
  if (st) out.push({ group: "search", test: st });
  for (const k of TOGGLES) if (f[k]) out.push({ group: k, test: toggleTest(k, me) });
  for (const k of LISTS) {
    const sel = f[k];
    if (sel.length) {
      // A company in Hiring now for Sales is hiring in Sales, not hiring in Finance with a Sales seat on file.
      const tests = sel.map((o) => (k === "fn" && asksHiring(f, tab) ? (r: Row) => (r.e ? optionTest(k, o)(r) : r.i.hiringFns.includes(o)) : optionTest(k, o)));
      // Revenue: the companies with none on file are left out, unless the member asked to see them too.
      if (k === "revenue" && f.revenueUnknown) out.push({ group: k, test: (r) => !shown(r.i.c.cells.revenue) || tests.some((t) => t(r)) });
      else out.push({ group: k, test: (r) => tests.some((t) => t(r)) });
    }
  }
  if (f.fitMin > 0) out.push({ group: "fitMin", test: (r) => r.i.c.friendly.score >= f.fitMin });
  for (const k of SIGNAL_KEYS) if (f[k]) out.push({ group: k, test: signalTest(k) });
  if (f.endedWithin > 0) out.push({ group: "endedWithin", test: endedTest(f.endedWithin, f.fn) });
  if (f.raisedWithin > 0) out.push({ group: "raisedWithin", test: raisedTest(f.raisedWithin) });
  if (f.like.length) out.push({ group: "like", test: likeTest(f.like, me.icp?.countries ?? [], !!me.like2) });
  // Recently hired: a hire in the functions picked, inside the window (lib/hired.ts).
  if (hiredOn(f)) {
    const now = Date.now();
    const fns = f.hiredFn ?? [];
    const within = f.hiredWithin ?? 0;
    out.push({ group: "hired", test: (r) => hireOfRow(r, fns, within, now) !== null });
  }
  return out;
}

/** Every clause failed by more than one group: no single group lifted makes the row pass. */
const MANY = "\u0000many";
/**
 * Which clause group a row fails: null when it passes them all, the group when it fails only that
 * one, MANY otherwise. Worked out once per row, so counting each group with its own selection
 * lifted (the facets) never runs the same test twice.
 */
const failsOf = (r: Row, cs: Clause[]): string | null => {
  let bad: string | null = null;
  for (const c of cs) {
    if (c.group === bad || c.test(r)) continue;
    if (bad !== null) return MANY;
    bad = c.group;
  }
  return bad;
};

export interface Facets {
  toggles: Record<ToggleKey, number>;
  lists: Record<ListKey, Record<string, number>>;
  fit: Record<number, number>;
  /** What each view lists with these filters. Following and Unlocked are counted without the Ideal Fractional Profile, like their lists. */
  tabs: Record<Tab, number>;
  /** Hiring now rows with an open role in the member's own function: what Hiring now lists, alone, until "Show all functions". */
  hiringMine: number;
  /** Rows the other filters let through with the ideal client lifted ("Show everyone"). */
  everyone: number;
  /**
   * Recently hired, counted with its own selection lifted: rows with a hire in each function inside
   * the window picked (`hiredFn`), rows with a hire in the functions picked inside each window of
   * HIRED_WINDOWS (`hiredWithin`), and rows with any hire inside the window picked (`hiredAny`).
   */
  hiredFn: Record<string, number>;
  hiredWithin: Record<number, number>;
  hiredAny: number;
  /** Find's signals, each counted with its own switch lifted, and "A seat ended" for each window. */
  signals: Record<SignalKey, number>;
  ended: Record<number, number>;
  /** "Raised in the last" 12 months and 3 years, counted with its own selection lifted. */
  raised: Record<number, number>;
  /** Rows every other filter lets through that have no revenue on file (what "Show them" adds to a revenue filter). */
  revenueBlank: number;
  /** With a revenue range as asked: the rows listed whose band lies inside it, and those whose band only overlaps it (revenueFitOf). Both 0 without one. */
  revenueMatch: number;
  revenuePossible: number;
}

/**
 * The revenue range as asked, while its bands stand (lib/ask.ts revenueAsked): lo and hi in $M and
 * its words. Null otherwise: then the bands picked are the filter, and every row in them matches.
 */
export function revenueRangeOf(f: Pick<Filters, "revenue" | "revenueMin" | "revenueMax">): { lo: number; hi: number; said: string } | null {
  const said = revenueAsked(f);
  return said ? { lo: f.revenueMin, hi: f.revenueMax, said } : null;
}
/**
 * How a company's revenue on file fits the range asked for: "match" (its band lies inside),
 * "possible" (its band only overlaps), null with no range asked or no revenue on file.
 */
export function revenueFitOf(f: Pick<Filters, "revenue" | "revenueMin" | "revenueMax">, c: Pick<CompanyRec, "cells">): "match" | "possible" | null {
  const r = revenueRangeOf(f);
  const band = shown(c.cells.revenue);
  return r && band ? revenueFit(band, r.lo, r.hi) : null;
}
/** The rows with confirmed revenue first, then the possible ones, then the rest (no revenue on file), each in its order. */
export function revenueFirst(rows: Row[], f: Pick<Filters, "revenue" | "revenueMin" | "revenueMax">): Row[] {
  if (!revenueRangeOf(f)) return rows;
  const rank = (r: Row) => {
    const fit = revenueFitOf(f, r.i.c);
    return fit === "match" ? 0 : fit === "possible" ? 1 : 2;
  };
  return rows.map((r, k) => [rank(r), k, r] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}
const lowFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
/**
 * What a revenue range found, said plainly and never as a false exact count: "0 fit $4M to $10M
 * exactly. 234 possible: their revenue band overlaps it." Null with no range asked, or (unless
 * `always`) when every row fits exactly and the chip says it all.
 */
export function revenueLine(f: Pick<Filters, "revenue" | "revenueMin" | "revenueMax">, match: number, possible: number, always = false): string | null {
  const r = revenueRangeOf(f);
  if (!r || (!possible && !always)) return null;
  const said = lowFirst(r.said);
  const n = (x: number) => x.toLocaleString("en-US");
  if (!possible) return match ? `${n(match)} fit ${said} exactly.` : `No company fits ${said}.`;
  return `${n(match)} fit ${said} exactly. ${n(possible)}${match ? " more" : ""} possible: their revenue band overlaps it.`;
}
/** A possible row's tag: "Possible · $1M to $5M". */
export const possibleTag = (c: Pick<CompanyRec, "cells">): string => `Possible · ${(shown(c.cells.revenue) ?? "").replace(/\u2013/g, " to ")}`;
/** Why a row is only possible, for a tooltip or the connector: "Revenue on file is $50M+, no upper bound. That band overlaps $2B to $3B, so a match is possible, not confirmed." */
export function possibleWhy(f: Pick<Filters, "revenue" | "revenueMin" | "revenueMax">, c: Pick<CompanyRec, "cells">): string | null {
  const r = revenueRangeOf(f);
  const band = shown(c.cells.revenue);
  if (!r || !band || revenueFit(band, r.lo, r.hi) !== "possible") return null;
  return `Revenue on file is ${bandSay(band)}. That band overlaps ${lowFirst(r.said)}, so a match is possible, not confirmed.`;
}

/** Filtered rows plus counts for every filter option (each group counted with its own selection lifted). */
export function applyFilters(rows: Row[], f: Filters, tab: Tab, q: string, me: Me): { rows: Row[]; facets: Facets };
/** `rowsOnly`: just the rows, no facet counts (the search counts of the other lists need only how many). */
export function applyFilters(rows: Row[], f: Filters, tab: Tab, q: string, me: Me, rowsOnly: true): { rows: Row[] };
export function applyFilters(rows: Row[], f: Filters, tab: Tab, q: string, me: Me, rowsOnly = false): { rows: Row[]; facets?: Facets } {
  return rowsOnly ? runSync(filterSteps(rows, f, tab, q, me, true)) : runSync(filterSteps(rows, f, tab, q, me));
}
/** applyFilters in steps (lib/stepping.ts): the server gives its thread back between them. */
export function filterSteps(rows: Row[], f: Filters, tab: Tab, q: string, me: Me): Steps<{ rows: Row[]; facets: Facets }>;
export function filterSteps(rows: Row[], f: Filters, tab: Tab, q: string, me: Me, rowsOnly: true): Steps<{ rows: Row[] }>;
export function* filterSteps(rows: Row[], f: Filters, tab: Tab, q: string, me: Me, rowsOnly = false): Steps<{ rows: Row[]; facets?: Facets }> {
  const cs = clauses(f, tab, q, me);
  // Hiring now: one row per company and role, never one per person on it (onePerRole).
  const one = (xs: Row[]) => (tab === "hiring" ? onePerRole(xs) : xs);
  if (rowsOnly) return { rows: one(yield* pick(rows, (r) => failsOf(r, cs) === null)) };
  const fails = new Map<Row, string | null>();
  yield* each(rows, (r) => void fails.set(r, failsOf(r, cs)));
  /** The row passes every clause, leaving out the group `except`. */
  const pass = (r: Row, _cs: Clause[], except?: string) => {
    const bad = fails.get(r)!;
    return bad === null || bad === except;
  };
  const result = one(yield* pick(rows, (r) => pass(r, cs)));
  const toggles = {} as Record<ToggleKey, number>;
  for (const k of TOGGLES) {
    const t = toggleTest(k, me);
    toggles[k] = yield* count(rows, (r) => pass(r, cs, k) && t(r));
  }
  const lists = {} as Record<ListKey, Record<string, number>>;
  for (const k of LISTS) {
    const base = yield* pick(rows, (r) => pass(r, cs, k));
    const counts: Record<string, number> = {};
    if (k === "hq" || k === "country" || k === "region") {
      // Region counts only under the countries picked (a state means something inside its country).
      const inCountry = k === "region" && f.country.length ? f.country.map((c) => optionTest("country", c)) : null;
      yield* each(base, (r) => {
        if (inCountry && !inCountry.some((t) => t(r))) return;
        const v = k === "hq" ? shown(r.i.c.cells.hq) : k === "country" ? countryOf(r.i.c) : regionOf(r.i.c);
        if (v) counts[v] = (counts[v] ?? 0) + 1;
      });
    } else if (BY_VALUE.has(k)) {
      // Each row once: every option it has counts one (the same as optionTest per option).
      const n = new Map<string, number>(LIST_OPTIONS[k as keyof typeof LIST_OPTIONS].map((o) => [o, 0]));
      yield* each(base, (r) => {
        const vs = valuesOf(k, r, asksHiring(f, tab))!;
        for (const v of vs.length === 1 ? vs : new Set(vs)) if (v !== null && n.has(v)) n.set(v, n.get(v)! + 1);
      });
      for (const [o, c] of n) counts[o] = c;
    } else {
      for (const opt of LIST_OPTIONS[k as keyof typeof LIST_OPTIONS]) {
        const t = optionTest(k, opt);
        counts[opt] = yield* count(base, t);
      }
    }
    lists[k] = counts;
  }
  const fitBase = yield* pick(rows, (r) => pass(r, cs, "fitMin"));
  const fit: Record<number, number> = {};
  for (const s of FIT_STEPS) fit[s] = yield* count(fitBase, (r) => r.i.c.friendly.score >= s);
  // Each view is counted the way its own list filters: the profile narrows every view but the member's own lists.
  const withIcp = clauses({ ...f, icp: !!f.icp }, "all", q, me);
  const noIcp = withIcp.filter((c) => c.group !== "icp");
  const tabBase = yield* pick(rows, (r) => failsOf(r, withIcp) === null);
  const ownBase = noIcp.length === withIcp.length ? tabBase : yield* pick(rows, (r) => failsOf(r, noIcp) === null);
  const tabs = {} as Record<Tab, number>;
  // Following counts companies on every list: following one company with five seats reads 1, not 5.
  for (const t of TABS) {
    const base = ICP_FREE_TABS.includes(t.key) ? ownBase : tabBase;
    tabs[t.key] = t.key === "all" ? base.length : t.key === "following" ? new Set((yield* pick(base, (r) => tabTest(t.key, r))).map((r) => r.i.c.id)).size : yield* count(base, (r) => tabTest(t.key, r));
  }
  const mineFn = namedFn(me.function);
  const hiringMine = mineFn ? yield* count(tabBase, (r) => tabTest("hiring", r) && rowOpenFns(r).includes(mineFn)) : 0;
  const everyone = yield* count(rows, (r) => pass(r, cs, "icp"));
  // Recently hired: each function in the window picked, each window for the functions picked, and any function.
  const now = Date.now();
  const pickedFns = f.hiredFn ?? [];
  const pickedWithin = f.hiredWithin ?? 0;
  const hiredFn: Record<string, number> = Object.fromEntries(FUNCTIONS.map((o) => [o, 0]));
  const hiredWithin: Record<number, number> = Object.fromEntries(HIRED_WINDOWS.map((w) => [w, 0]));
  let hiredAny = 0;
  yield* each(rows, (r) => {
    if (!pass(r, cs, "hired")) return;
    const hs = hiresOfRow(r);
    if (!hs.length) return;
    const inWin = new Set<string>();
    let any = false;
    // The most recent start among the hires in the functions picked ("" for one with no start on file).
    let newest: string | null = null;
    for (const h of hs) {
      if (windowFits(h.ym, pickedWithin, now)) {
        any = true;
        if (h.fn) inWin.add(h.fn);
      }
      if (fnFits(pickedFns, h.fn) && (newest === null || (h.ym ?? "") > newest)) newest = h.ym ?? "";
    }
    if (any) hiredAny++;
    for (const fn of inWin) if (fn in hiredFn) hiredFn[fn]++;
    if (newest !== null) for (const w of HIRED_WINDOWS) if (windowFits(newest || null, w, now)) hiredWithin[w]++;
  });
  const signals = {} as Record<SignalKey, number>;
  for (const k of SIGNAL_KEYS) {
    const t = signalTest(k);
    signals[k] = yield* count(rows, (r) => pass(r, cs, k) && t(r));
  }
  const ended: Record<number, number> = {};
  const endBase = yield* pick(rows, (r) => pass(r, cs, "endedWithin"));
  for (const w of ENDED_WINDOWS) {
    const t = endedTest(w, f.fn, now);
    ended[w] = yield* count(endBase, t);
  }
  const raised: Record<number, number> = {};
  const raiseBase = yield* pick(rows, (r) => pass(r, cs, "raisedWithin"));
  for (const w of RAISED_WINDOWS) raised[w] = yield* count(raiseBase, raisedTest(w, now));
  const revenueBlank = yield* count(rows, (r) => pass(r, cs, "revenue") && !shown(r.i.c.cells.revenue));
  let revenueMatch = 0;
  let revenuePossible = 0;
  if (revenueRangeOf(f))
    yield* each(result, (r) => {
      const fit = revenueFitOf(f, r.i.c);
      if (fit === "match") revenueMatch++;
      else if (fit === "possible") revenuePossible++;
    });
  return { rows: result, facets: { toggles, lists, fit, tabs, hiringMine, everyone, hiredFn, hiredWithin, hiredAny, signals, ended, raised, revenueBlank, revenueMatch, revenuePossible } };
}

export function activeCount(f: Filters): number {
  let n = 0;
  for (const k of TOGGLES) if (f[k]) n++;
  for (const k of LISTS) n += f[k].length;
  if (f.fitMin) n++;
  // Recently hired is one filter (one chip), whatever it names.
  if (hiredOn(f)) n++;
  for (const k of SIGNAL_KEYS) if (f[k]) n++;
  if (f.endedWithin > 0) n++;
  if (f.raisedWithin > 0) n++;
  if (f.like.length) n++;
  return n;
}

/** The Recently hired filter as its chip reads: "Hired a fractional Finance leader, last 6 months". */
export const hiredLabel = (f: Pick<Filters, "hiredFn" | "hiredWithin">) =>
  `Hired ${fnLeader(f.hiredFn)}${f.hiredWithin > 0 ? `, last ${windowWords(f.hiredWithin)}` : ", any time"}`;

/** No filters, keeping the Ideal Fractional Profile pill as it is (Clear all clears filters, not who the member hunts). */
export const clearedFilters = (f: Filters): Filters => ({ ...EMPTY_FILTERS, icp: f.icp });

/** Removable chips for the active filters. */
export function activeChips(f: Filters): { id: string; label: string; clear: (f: Filters) => Filters }[] {
  const out: { id: string; label: string; clear: (f: Filters) => Filters }[] = [];
  if (hiredOn(f)) out.push({ id: "hired", label: hiredLabel(f), clear: (x) => ({ ...x, hiredFn: [], hiredWithin: 0 }) });
  for (const k of TOGGLES) if (f[k]) out.push({ id: k, label: TOGGLE_LABEL[k], clear: (x) => ({ ...x, [k]: false }) });
  // A whole industry group picked reads as one chip ("Industry SaaS and other software") that clears all of it.
  // Sells to too: it is said in the same industries.
  const grouped = { industry: new Set<string>(), sellsTo: new Set<string>() };
  for (const k of ["industry", "sellsTo"] as const)
    for (const g of INDUSTRY_GROUPS)
      if (g.values.every((v) => f[k].includes(v))) {
        g.values.forEach((v) => grouped[k].add(v));
        out.push({ id: `${k}:${g.label}`, label: `${LIST_LABEL[k]} ${industryChipWords(g.values)[0]}`, clear: (x) => ({ ...x, [k]: x[k].filter((y) => !g.values.includes(y)) }) });
      }
  for (const k of LISTS)
    for (const v of f[k])
      if (!((k === "industry" || k === "sellsTo") && grouped[k].has(v)))
        out.push({
          id: `${k}:${v}`,
          label: k === "roleState" ? (v === "Closed" ? "Role closed" : "Role open now") : `${LIST_LABEL[k]} ${k === "source" ? SOURCE_LABEL[v] ?? v : v}`,
          clear: (x) => ({ ...x, [k]: x[k].filter((y) => y !== v) }),
        });
  if (f.fitMin) out.push({ id: "fit", label: `Fit ${f.fitMin}+`, clear: (x) => ({ ...x, fitMin: 0 }) });
  // Find's keys: a list saved there shows them in the table as chips that clear.
  if (f.endedWithin > 0) out.push({ id: "endedWithin", label: endedLabel(f.endedWithin), clear: (x) => ({ ...x, endedWithin: 0 }) });
  if (f.raisedWithin > 0) out.push({ id: "raisedWithin", label: raisedLabel(f.raisedWithin), clear: (x) => ({ ...x, raisedWithin: 0 }) });
  if (f.like.length) out.push({ id: "like", label: "Like your past clients", clear: (x) => ({ ...x, like: [] }) });
  for (const k of SIGNAL_KEYS) if (f[k]) out.push({ id: k, label: SIGNAL_LABEL[k], clear: (x) => ({ ...x, [k]: false }) });
  return out;
}

/**
 * The filters as plain chips, one per kind of filter, in the words a member used: "Industry:
 * Advertising & Media Agencies", "Revenue: $4M to $10M", "In: Bay Area". Each clears its whole
 * kind (a revenue range with its bands and its "no revenue on file" choice). `title` says what the
 * chip matches on file when that differs from its words (revenue is on file as ranges).
 */
export function filterChips(f: Filters): { id: string; label: string; title?: string; clear: (f: Filters) => Filters }[] {
  const out: { id: string; label: string; title?: string; clear: (f: Filters) => Filters }[] = [];
  const dash = (v: string) => v.replace(/\u2013/g, " to ");
  const join = (vs: string[]) => vs.map(dash).join(" or ");
  if (f.industry.length) out.push({ id: "industry", label: `Industry: ${industryChipWords(f.industry).join(", ")}`, clear: (x) => ({ ...x, industry: [] }) });
  // Its own chip: what a company is and who it sells to are two facts ("SaaS" and "Sells to: Health Care").
  if (f.sellsTo.length) out.push({ id: "sellsTo", label: `Sells to: ${industryChipWords(f.sellsTo).join(", ")}`, clear: (x) => ({ ...x, sellsTo: [] }) });
  if (f.revenue.length) {
    const asked = revenueAsked(f);
    const of = (fit: "match" | "possible") => RN_REVENUE.filter((v) => f.revenue.includes(v) && revenueFit(v, f.revenueMin, f.revenueMax) === fit).map(dash).join(", ") || "none";
    out.push({
      id: "revenue",
      label: `Revenue: ${asked ?? dash(bandRange(RN_REVENUE, f.revenue))}${f.revenueUnknown ? ", or not on file" : ""}`,
      ...(asked ? { title: `Revenue is on file as ranges. Inside ${asked}: ${of("match")}. Overlapping it, possible: ${of("possible")}.` } : {}),
      clear: (x) => ({ ...x, revenue: [], revenueMin: 0, revenueMax: 0, revenueUnknown: false }),
    });
  }
  if (f.employees.length) {
    const asked = employeesAsked(f);
    out.push({
      id: "employees",
      label: `Size: ${asked ?? `${dash(bandRange(RN_EMPLOYEES, f.employees))} people`}`,
      ...(asked ? { title: `Size is on file as ranges. Matching: ${RN_EMPLOYEES.filter((v) => f.employees.includes(v)).map(dash).join(", ")} people` } : {}),
      clear: (x) => ({ ...x, employees: [], employeesMin: 0, employeesMax: 0 }),
    });
  }
  if (f.fn.length) out.push({ id: "fn", label: `Function: ${f.fn.join(" or ")}`, clear: (x) => ({ ...x, fn: [] }) });
  if (hiredOn(f)) out.push({ id: "hired", label: hiredLabel(f), clear: (x) => ({ ...x, hiredFn: [], hiredWithin: 0 }) });
  if (f.hq.length) out.push({ id: "hq", label: `In: ${hqWords(f.hq)}`, clear: (x) => ({ ...x, hq: [] }) });
  if (f.region.length) out.push({ id: "region", label: `In: ${f.region.join(" or ")}`, clear: (x) => ({ ...x, region: [], country: x.country.length === 1 && x.country[0] === "United States" ? [] : x.country }) });
  else if (f.country.length) out.push({ id: "country", label: `In: ${f.country.join(" or ")}`, clear: (x) => ({ ...x, country: [] }) });
  for (const k of ["businessModel", "motion", "dealSize", "salesCycle", "ownership", "type", "reason", "pricing", "source", "relationship"] as const)
    if (f[k].length) out.push({ id: k, label: `${LIST_LABEL[k]}: ${k === "source" ? f[k].map((v) => SOURCE_LABEL[v] ?? v).join(" or ") : join(f[k])}`, clear: (x) => ({ ...x, [k]: [] }) });
  if (f.roleState.length) out.push({ id: "roleState", label: f.roleState.map((v) => (v === "Closed" ? "Role closed" : "Role open now")).join(" or "), clear: (x) => ({ ...x, roleState: [] }) });
  for (const k of TOGGLES) if (f[k]) out.push({ id: k, label: TOGGLE_LABEL[k], clear: (x) => ({ ...x, [k]: false }) });
  for (const k of SIGNAL_KEYS) if (f[k]) out.push({ id: k, label: SIGNAL_LABEL[k], clear: (x) => ({ ...x, [k]: false }) });
  if (f.endedWithin > 0) out.push({ id: "endedWithin", label: endedLabel(f.endedWithin), clear: (x) => ({ ...x, endedWithin: 0 }) });
  if (f.raisedWithin > 0) out.push({ id: "raisedWithin", label: raisedLabel(f.raisedWithin), clear: (x) => ({ ...x, raisedWithin: 0 }) });
  if (f.fitMin) out.push({ id: "fit", label: `Fit ${f.fitMin}+`, clear: (x) => ({ ...x, fitMin: 0 }) });
  if (f.like.length) out.push({ id: "like", label: "Like your past clients", clear: (x) => ({ ...x, like: [] }) });
  return out;
}

/* ---------- sorting ---------- */

/**
 * Sort rows. With needsFirst, the rows missing the most facts come first (the Needs facts view).
 * With a search query, rows whose company name or domain matches come first.
 */
export interface SortCtx {
  /** Who is looking: "Best fit for you" reads their ideal client and function. Without it, Best fit sorts as Most fractional-friendly. */
  me?: Pick<Me, "icp" | "function"> | null;
  /** Hiring now: open roles in this function first, and Recently updated reads as newest open role. */
  fnFirst?: string | null;
  /** Recently hired: "Most recent hire" reads the hires in these functions inside this window. Without it, every hire. */
  hire?: HireCtx | null;
}
export function sortRows(rows: Row[], sort: SortKey, needsFirst = false, q = "", ctx: SortCtx = {}): Row[] {
  const sorted = sortBy(rows, sort, needsFirst, ctx);
  return q.trim() ? rankByQuery(sorted, q) : sorted;
}
const sortBy = (rows: Row[], sort: SortKey, needsFirst: boolean, ctx: SortCtx = {}): Row[] => [...rows].sort(orderOf(sort, needsFirst, ctx));
/** The first `k` rows of sortRows, in steps: the same rows in the same order, without sorting the others. */
export function* sortRowsFirst(rows: Row[], k: number, sort: SortKey, needsFirst = false, q = "", ctx: SortCtx = {}): Steps<Row[]> {
  const by = orderOf(sort, needsFirst, ctx);
  const toks = searchToks(q);
  if (!toks.length) return yield* firstOf(rows, k, by);
  // As rankByQuery: how well the name matches first, the sort inside that.
  const tier = new Map<Row, number>();
  yield* each(rows, (r) => void tier.set(r, rankOf(r, toks)));
  return yield* firstOf(rows, k, (a, b) => tier.get(a)! - tier.get(b)! || by(a, b));
}
/** What sortRows compares two rows by (before the search's own order). */
function orderOf(sort: SortKey, needsFirst: boolean, ctx: SortCtx = {}): (a: Row, b: Row) => number {
  const byName = (a: Row, b: Row) => a.i.c.name.localeCompare(b.i.c.name);
  const score = (r: Row) => r.i.c.friendly.score;
  const updated = (r: Row) => (r.p ? r.i.c.updatedAt : r.e ? r.e.updatedAt ?? r.i.c.updatedAt : r.i.c.updatedAt) ?? "";
  const start = (r: Row) => shown((r.e ?? r.i.latest)?.cells.start) ?? "";
  // A band by its place on the list (bands go up), unknown last.
  const band = (list: string[], f: string) => (r: Row) => {
    const n = list.indexOf(shown(r.i.c.cells[f]) ?? "");
    return n < 0 ? -1 : n;
  };
  const emp = band(RN_EMPLOYEES, "employees");
  const rev = band(RN_REVENUE, "revenue");
  // A to Z on a free fact the row shows. Rows without it go last.
  const text = (get: (r: Row) => string | null) => (a: Row, b: Row) => {
    const x = get(a);
    const y = get(b);
    return x && y ? x.localeCompare(y) : x ? -1 : y ? 1 : 0;
  };
  const byFn = text((r) => shown((r.e ?? r.i.latest)?.cells.function));
  const byTitle = text((r) => (r.p ? shown(r.p.cells.title) : null));
  const byHq = text((r) => shown(r.i.c.cells.hq));
  // The last tie breaks on the row's own id, never its name: unlocking a hidden company changes its
  // name, and the row must not move while its record is open (only the Name sort reads names).
  const byKey = (a: Row, b: Row) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  // Best fit, worked out once per company for this sort.
  // Confirmed matches of the ideal client first, maybes (a part not on file) after, then the rest. Best fit inside each.
  const fitMemo = new Map<CoInfo, number>();
  const me = ctx.me;
  const TIER: Record<IcpMatch, number> = { match: 2000, maybe: 1000, no: 0 };
  const best = (r: Row) => {
    let v = fitMemo.get(r.i);
    if (v === undefined) {
      const b = me ? bestFit(r.i, me) : null;
      v = b ? b.score + (b.match ? TIER[b.match] : 0) : 0;
      fitMemo.set(r.i, v);
    }
    return v;
  };
  // A seat (and a person tied to one) in the member's own function leads, then a fractional or
  // interim seat ahead of a full-time one. Company rows have no seat of their own: 0.
  // Most recent hire: the start month of the row's most recent hire that fits ("0" for one with no start, "" for no hire), once per row.
  const hireBy = ctx.hire ?? { fns: [], within: 0 };
  const hireNow = Date.now();
  const hireMemo = new Map<Row, string>();
  const hiredAt = (r: Row) => {
    let v = hireMemo.get(r);
    if (v === undefined) {
      const e = hireOfRow(r, hireBy.fns, hireBy.within, hireNow);
      v = e ? hireMonth(shown(e.cells.start)) ?? "0" : "";
      hireMemo.set(r, v);
    }
    return v;
  };
  const myFn = me ? namedFn(me.function) : null;
  const seatTier = (r: Row) => {
    if (!r.e || !me) return 0;
    const ty = shown(r.e.cells.type);
    return (myFn && shown(r.e.cells.function) === myFn ? 2 : 0) + (ty && FRACTIONAL_TYPES.includes(ty) ? 1 : 0);
  };
  const cmp: Record<SortKey, (a: Row, b: Row) => number> = {
    best: (a, b) => seatTier(b) - seatTier(a) || best(b) - best(a) || score(b) - score(a) || b.i.c.engagements.length - a.i.c.engagements.length || start(b).localeCompare(start(a)) || byKey(a, b),
    fit: (a, b) => score(b) - score(a) || b.i.c.engagements.length - a.i.c.engagements.length || start(b).localeCompare(start(a)) || byKey(a, b),
    newest: (a, b) => updated(b).localeCompare(updated(a)) || start(b).localeCompare(start(a)) || score(b) - score(a) || byKey(a, b),
    name: (a, b) => byName(a, b) || start(b).localeCompare(start(a)) || byKey(a, b),
    engagements: (a, b) => b.i.c.engagements.length - a.i.c.engagements.length || score(b) - score(a) || byKey(a, b),
    start: (a, b) => start(b).localeCompare(start(a)) || score(b) - score(a) || byKey(a, b),
    hired: (a, b) => hiredAt(b).localeCompare(hiredAt(a)) || score(b) - score(a) || byKey(a, b),
    employees: (a, b) => emp(b) - emp(a) || score(b) - score(a) || byKey(a, b),
    revenue: (a, b) => rev(b) - rev(a) || score(b) - score(a) || byKey(a, b),
    fn: (a, b) => byFn(a, b) || start(b).localeCompare(start(a)) || byKey(a, b),
    title: (a, b) => byTitle(a, b) || score(b) - score(a) || byKey(a, b),
    hq: (a, b) => byHq(a, b) || score(b) - score(a) || byKey(a, b),
    raised: (a, b) => (b.i.c.funding?.last ?? "").localeCompare(a.i.c.funding?.last ?? "") || score(b) - score(a) || byKey(a, b),
  };
  let by = cmp[sort];
  const fn = ctx.fnFirst;
  if (fn) {
    // Hiring now: the member's function first, then the newest open role (posted day when the board gives one, else first seen).
    const mine = (r: Row) => (rowOpenFns(r).includes(fn) ? 1 : 0);
    const then = sort === "newest" ? (a: Row, b: Row) => openedOn(b).localeCompare(openedOn(a)) || cmp.newest(a, b) : cmp[sort];
    by = (a, b) => mine(b) - mine(a) || then(a, b);
  }
  // A locked company with nothing on file (CompanyRec.empty) comes last in every order, each in its own place among them.
  const none = (a: Row, b: Row) => Number(!!a.i.c.empty) - Number(!!b.i.c.empty);
  const then = by;
  return needsFirst ? (a, b) => none(a, b) || b.i.c.facts.missing - a.i.c.facts.missing || then(a, b) : (a, b) => none(a, b) || then(a, b);
}

/* ---------- who the member hunts: ideal client, firms, countries, best fit ---------- */

/**
 * The company fields the data clean adds (CompanyRec.country and .region, lib/geo.ts). `firm` is
 * a guard only: fractional firms are removed from the data (lib/firmRemoval.ts), so no record
 * carries it today, and a record that ever did would stay out of the lists.
 */
type CoPlace = { country?: string | null; region?: string | null; firm?: boolean };
/** A fractional firm, agency or marketplace: not a client. Never suggested, and out of the lists unless asked for. */
export const isFirm = (c: CompanyRec) => !!(c as CoPlace).firm;

/** "US", "USA" and "United States" are one country. */
export const countryKey = (v: string) => {
  const k = v.trim().toLowerCase().replace(/\./g, "");
  return k === "us" || k === "usa" || k === "united states of america" ? "united states" : k === "uk" ? "united kingdom" : k;
};
/** The country as the app spells it: "United States" for every spelling of it. */
export const countryName = (v: string) => (countryKey(v) === "united states" ? "United States" : countryKey(v) === "united kingdom" ? "United Kingdom" : v.trim());
/** Short, for the pill: "US", "UK", else the name. */
export const countryShort = (v: string) => (countryKey(v) === "united states" ? "US" : countryKey(v) === "united kingdom" ? "UK" : countryName(v));

/**
 * Where a company is. The server sends CompanyRec.country and .region (null when the HQ names no
 * place), and those are the answer. Only a record without the fields (an older server, a test
 * fixture) reads the HQ itself, the same way the server does (lib/geo.ts normalizeHq).
 */
function placeOf(c: CompanyRec): { country: string | null; region: string | null } {
  const x = c as CoPlace;
  const hasCountry = x.country !== undefined;
  const hasRegion = x.region !== undefined;
  let country = x.country ? countryName(x.country) : null;
  let region = x.region ?? null;
  if (!hasCountry || !hasRegion) {
    const hq = shown(c.cells.hq);
    const g = hq ? normalizeHq(hq) : null;
    if (!hasCountry) country = g?.country ? countryName(g.country) : null;
    if (!hasRegion) region = g?.region ?? null;
  }
  return { country, region };
}
const placeMemo = new WeakMap<CompanyRec, { country: string | null; region: string | null }>();
const placeFor = (c: CompanyRec) => {
  let p = placeMemo.get(c);
  if (!p) {
    p = placeOf(c);
    placeMemo.set(c, p);
  }
  return p;
};
export const countryOf = (c: CompanyRec): string | null => placeFor(c).country;
export const regionOf = (c: CompanyRec): string | null => placeFor(c).region;

// Industries match by name, case aside (the standard list names each one once).
const industryKey = (v: string) => v.trim().toLowerCase();

export const icpEmpty = (icp: Icp | null | undefined) => icpIsBlank(icp);

/**
 * Where the member's ideal client came from, as the words beside a list filtered by it say it: "from your
 * set-up" only when it was onboarding, "from your win at Northwind" when they said Yes to a client Merlin
 * noticed, "from what you set in Settings" when they changed it there. A profile from before this was kept: "from your profile".
 */
export function icpSourceWords(me: Pick<Me, "icpSource">): string {
  const x = me.icpSource;
  if (!x) return "from your profile";
  if (x.how === "signup") return "from your set-up";
  if (x.how === "settings") return "from what you set in Settings";
  const at = x.name ? ` at ${x.name}` : "";
  return x.kind === "win" ? `from your win${at}` : x.kind === "case" ? `from your case${at}` : `from your work${at}`;
}

/** The ideal client as the member chose it (Me.ideal.stated): what Settings and onboarding edit. Me.icp also holds what their clients added. */
export const statedIcp = (me: Pick<Me, "icp" | "ideal">): Icp | null => (me.ideal ? me.ideal.stated : (me.icp ?? null));

/** A company's facts as the ideal client's criteria read them (lib/idealClient.ts): only what the viewer sees on its record. */
export function coFitFacts(c: CompanyRec): FitFacts {
  // Kept with the record (a record is never changed once built): every list, count and card reads the same company's
  // facts many times a render, and a few thousand companies each time froze the page.
  let facts = fitFactsCache.get(c);
  if (facts) return facts;
  const one = (f: string) => ((v) => (v ? [v] : []))(shown(c.cells[f]));
  const ctry = countryOf(c);
  facts = {
    industries: one("industry"), sellsTo: picksOf(fieldDef("company", "sellsTo") ?? { sep: "; " }, shown(c.cells.sellsTo)), customerSize: one("customerSize"), businessModel: one("businessModel"),
    motion: one("motion"), revenue: one("revenue"), employees: one("employees"), dealSize: one("dealSize"), salesCycle: one("salesCycle"), countries: ctry ? [ctry] : [],
  };
  fitFactsCache.set(c, facts);
  return facts;
}
const fitFactsCache = new WeakMap<CompanyRec, FitFacts>();

/**
 * Which criteria of the ideal client a company matches: true, false, null when its record doesn't
 * say, undefined when the ideal client doesn't have that criterion. `industry`, `employees` and
 * `country` are the first lists under the names the older pages read.
 */
export function icpParts(icp: Icp, c: CompanyRec): IcpParts {
  // One answer per record and ideal client, kept with the record: the filters, the counts and the cards all ask, for
  // every company, on every change to the table. An unchanged company is asked once (PERF: Watch froze the page).
  const key = icpKeyOf(icp);
  const kept = icpPartsCache.get(c);
  if (kept && kept.key === key) return kept.parts;
  const p = fitParts(icp, coFitFacts(c));
  const parts: IcpParts = { industry: p.industries, employees: p.employees, revenue: p.revenue, country: p.countries, sellsTo: p.sellsTo, customerSize: p.customerSize, businessModel: p.businessModel, motion: p.motion, dealSize: p.dealSize, salesCycle: p.salesCycle };
  icpPartsCache.set(c, { key, parts });
  return parts;
}
type Part = boolean | null | undefined;
export type IcpParts = Readonly<Record<"industry" | "employees" | "revenue" | "country" | "sellsTo" | "customerSize" | "businessModel" | "motion" | "dealSize" | "salesCycle", Part>>;
const icpPartsCache = new WeakMap<CompanyRec, { key: string; parts: IcpParts }>();
/** An ideal client by what it says (two objects that say the same are the same one), worked out once per object. */
const icpKeys = new WeakMap<object, string>();
export function icpKeyOf(icp: Icp | null | undefined): string {
  if (!icp) return "";
  let k = icpKeys.get(icp);
  if (k === undefined) icpKeys.set(icp, (k = JSON.stringify(icp)));
  return k;
}

/**
 * The ideal client as a filter (the owner's call): a known value that conflicts leaves a company
 * out, and at least one criterion the ideal client has (industry, size, revenue, country, or how
 * it sells) has to be on file and match. A company we know nothing the profile asks about is never
 * a match, so a profile of "US only" doesn't let in every company whose country isn't on file. One
 * with some part not on file is a maybe and stays, after the confirmed matches in "Best fit for
 * you" (icpMatch), with a line on what isn't on file.
 */
export function icpTest(icp: Icp): (c: CompanyRec) => boolean {
  return (c) => {
    const v = Object.values(icpParts(icp, c));
    return !v.includes(false) && v.includes(true);
  };
}

const FIRST_FOUR = ["industry", "employees", "revenue", "country"] as const;
/**
 * How a company stands against the ideal client: "no" when a known part conflicts, "match" when
 * the free facts it asks for (industry, size, revenue, country) are all on file and nothing
 * conflicts, "maybe" when one of those is not on file. A newer criterion (who it sells to, customer
 * size, model, motion, deal size, sales cycle) counts only once the company's record answers it: a
 * fact nobody added yet is never a miss, and never keeps a company from being a match.
 */
export type IcpMatch = "match" | "maybe" | "no";
export function icpMatch(icp: Icp | null | undefined, c: CompanyRec): IcpMatch | null {
  if (icpEmpty(icp)) return null;
  const p = icpParts(icp!, c);
  const all = Object.values(p).filter((x) => x !== undefined);
  if (all.includes(false)) return "no";
  const four = FIRST_FOUR.map((k) => p[k]).filter((x) => x !== undefined);
  if (four.includes(null)) return "maybe";
  // Only newer criteria asked, and none of them on file: nothing confirms it yet.
  return four.length || all.includes(true) ? "match" : "maybe";
}

/**
 * [qafix3 A15, B9, A48] Fits the member's ideal client: the one definition every count of it uses
 * (onboarding, Set it up for me, Home's market and Find card, the "Your ideal client" list and view,
 * Settings, Find, Referral partners). It is the list's own: every free fact the ideal client asks
 * for (industry, size, revenue, country) is on file and matches, and nothing known conflicts
 * (icpMatch "match"); a fractional firm is not a client. A company with a part not on file is a
 * "maybe": counted apart, never as a fit.
 */
export const fitsIcp = (icp: Icp | null | undefined, c: CompanyRec): boolean => !icpEmpty(icp) && !isFirm(c) && icpMatch(icp, c) === "match";
/** How many companies fit the ideal client (fitsIcp). Null with no ideal client. */
export const icpFitCount = (infos: CoInfo[], icp: Icp | null | undefined): number | null => (icpEmpty(icp) ? null : infos.reduce((n, i) => n + (fitsIcp(icp, i.c) ? 1 : 0), 0));

const UNKNOWN_WORD = { industry: "industry", employees: "size", revenue: "revenue", country: "country", sellsTo: "who it sells to", customerSize: "customer size", businessModel: "business model", motion: "sales motion", dealSize: "deal size", salesCycle: "sales cycle" } as const;
/** What a maybe is missing, as one line: "Size not on file", "Size and revenue not on file". Null when nothing the ideal client asks for is missing. */
export function icpUnknown(icp: Icp | null | undefined, c: CompanyRec): string | null {
  if (icpMatch(icp, c) !== "maybe") return null;
  const p = icpParts(icp!, c);
  const keys = Object.keys(UNKNOWN_WORD) as (keyof typeof UNKNOWN_WORD)[];
  // The free facts first: they are what makes it a maybe. The newer criteria are named only when nothing else is asked.
  const four = keys.filter((k) => (FIRST_FOUR as readonly string[]).includes(k) && p[k] === null);
  const miss = (four.length ? four : keys.filter((k) => p[k] === null)).map((k) => UNKNOWN_WORD[k]);
  if (!miss.length) return null;
  // Up to four by name; past them a count, so the line under a name stays one line.
  const shownWords = miss.length > 4 ? [...miss.slice(0, 3), `${miss.length - 3} more`] : miss;
  const words = shownWords.length === 1 ? shownWords[0] : `${shownWords.slice(0, -1).join(", ")} and ${shownWords[shownWords.length - 1]}`;
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} not on file`;
}

export { industryWords } from "@/lib/tableFields";

/** Bands in their list's order, runs joined: ["11–50", "51–200"] reads "11–200", ["$20M–$50M", "$50M+"] reads "$20M+". */
export function bandRange(list: string[], picked: string[]): string {
  const at = picked.map((v) => list.indexOf(v)).filter((n) => n >= 0).sort((a, b) => a - b);
  const ends = (v: string): [string | null, string | null] | null => {
    const u = v.match(/^Under (.+)$/);
    if (u) return [null, u[1]];
    const plus = v.match(/^(.+)\+$/);
    if (plus) return [plus[1], null];
    const two = v.split("–");
    return two.length === 2 ? [two[0], two[1]] : null;
  };
  const runs: number[][] = [];
  for (const n of at) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1] === n - 1 && ends(list[n]) && ends(list[run[0]])) run.push(n);
    else runs.push([n]);
  }
  return runs
    .map((run) => {
      if (run.length === 1) return list[run[0]];
      const lo = ends(list[run[0]])![0];
      const hi = ends(list[run[run.length - 1]])![1];
      return lo === null ? `Under ${hi}` : hi === null ? `${lo}+` : `${lo}–${hi}`;
    })
    .join(", ");
}

/** "Software · 11–200 · $5M–$20M · US", the pill over the table. Empty when the member named nothing. */
export function icpLabel(icp: Icp | null | undefined): string {
  if (!icp) return "";
  return [
    industryWords(icp.industries).join(", "),
    bandRange(RN_EMPLOYEES, icp.employees),
    bandRange(RN_REVENUE, icp.revenue),
    icp.countries.map(countryShort).join(", "),
    // How the client sells, when the ideal client says: "sells to Health Care", "Mid-market", "B2B", "PLG".
    icp.sellsTo?.length ? `sells to ${icp.sellsTo.slice(0, 2).join(", ")}${icp.sellsTo.length > 2 ? ` +${icp.sellsTo.length - 2}` : ""}` : "",
    (icp.customerSize ?? []).join(", "),
    (icp.businessModel ?? []).join(", "),
    (icp.motion ?? []).join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The functions of a row's open roles: the seat's own, or every open role at the company. */
function rowOpenFns(r: Row): string[] {
  const engs = r.e ? [r.e] : r.i.engs;
  return engs.filter(r.e ? isDemandRole : isHiringRole).map((e) => shown(e.cells.function)).filter((x): x is string => !!x);
}
/** When a row's newest open role opened: the day the board says it was posted, else the day we first saw it. */
function openedOn(r: Row): string {
  let best = "";
  for (const e of r.e ? [r.e] : r.i.engs) {
    if (!isDemandRole(e)) continue;
    const d = e.posted ?? e.opened ?? "";
    if (d > best) best = d;
  }
  return best;
}
/** The day to show on an open role ("Open since Nov 6"): posted when the board says, else first seen. */
export const openSince = (e: EngagementRec): string | null => e.posted ?? e.opened ?? null;
/** The day a list shows for an open role: posted, else first seen, else (one a member told Merlin of) when its facts are from. */
export const roleDay = (e: EngagementRec): string | null => openSince(e) ?? (e.updatedAt ? e.updatedAt.slice(0, 10) : null);

/** Hiring now, split by the member's function: theirs, then the rest. */
export function splitByFn(rows: Row[], fn: string | null): { mine: Row[]; others: Row[] } {
  if (!fn) return { mine: rows, others: [] };
  const mine: Row[] = [];
  const others: Row[] = [];
  for (const r of rows) (rowOpenFns(r).includes(fn) ? mine : others).push(r);
  return { mine, others };
}

/**
 * Hiring now's numbers, one set for every screen that counts open roles: Hiring now's views, tabs
 * and lines, the sidebar's count (place.ts placeRows), the table's Hiring now (TradingPost) and
 * the first screen (place.ts listAt). Each count says what it counts:
 *   all, mine          open roles with the filters in play (the ideal client too, while it is on),
 *                      in every function and in the member's own
 *   fit                the same with the ideal client applied, whether its filter is on or not
 *                      (equal to `everyone` for a member with no ideal client)
 *   everyone           the same with the ideal client lifted
 *   close              the member's function's roles outside the ideal client (its filter on) at companies close
 *                      to it (lib/idealClient.ts nearIcp): Hiring now's own group under the fits, never mixed in
 *   lifted             always false (data audit 2026-12-12): the ideal client is never lifted out of Hiring now;
 *                      what is near it shows apart as `close`, under its own heading
 *   listedMine         what the member's function's view lists: `mine`
 * `open`: the rows already filtered with `f` (a caller that has them), so they are not worked out twice.
 */
export interface HireCounts {
  fn: string | null;
  /** The ideal client narrows `all` and `mine` (the member has one and its filter is on). */
  icpOn: boolean;
  all: Row[];
  mine: Row[];
  fit: { all: Row[]; mine: Row[] };
  everyone: { all: Row[]; mine: Row[] };
  close: Row[];
  lifted: boolean;
  listedMine: Row[];
}
/**
 * The same opening listed twice at one company (two job boards carry one posting, or it was posted again): one row, the
 * newest (outside test 2026-12-12: one company twice in Hiring now). Two different roles at a company stay two rows.
 * Kept by the role's title as the member sees it, case, "fractional", "part-time" and anything in brackets aside.
 */
const openingKey = (r: Row): string | null => {
  const t = r.e?.cells.role?.s === "value" ? String(r.e.cells.role.v) : "";
  const k = t
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/\b(fractional|part[- ]time|interim|contract|remote|hybrid)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return k ? `${r.i.c.id}\u0000${k}` : null;
};
export function oneRolePerOpening(rows: Row[]): Row[] {
  const best = new Map<string, Row>();
  const day = (r: Row) => String(r.e?.posted ?? r.e?.opened ?? "");
  for (const r of rows) {
    const k = openingKey(r);
    if (!k) continue;
    const had = best.get(k);
    if (!had || day(r) > day(had)) best.set(k, r);
  }
  return rows.filter((r) => {
    const k = openingKey(r);
    return !k || best.get(k) === r;
  });
}

export function hireCounts(rows: Row[], f: Filters, me: Me, o: { q?: string; open?: Row[] } = {}): HireCounts {
  const q = o.q ?? "";
  const fn = namedFn(me.function);
  const hasIcp = !icpEmpty(me.icp);
  const icpOn = icpApplies(f, "hiring", me);
  const all = oneRolePerOpening(o.open ?? applyFilters(rows, f, "hiring", q, me, true).rows);
  const fnOf = (xs: Row[]) => (fn ? splitByFn(xs, fn).mine : xs);
  const mine = fnOf(all);
  // The ideal client lifted, and what fits it while its filter is off: worked out only when a screen reads them.
  let everyone: HireCounts["everyone"] | null = icpOn ? null : { all, mine };
  let fit: HireCounts["fit"] | null = icpOn || !hasIcp ? { all, mine } : null;
  const every = () => {
    if (!everyone) {
      const xs = oneRolePerOpening(applyFilters(rows, { ...f, icp: false }, "hiring", q, me, true).rows);
      everyone = { all: xs, mine: fnOf(xs) };
    }
    return everyone;
  };
  // The ideal client is never lifted (data audit 2026-12-12: a 1,001+ firm in another industry read as "hiring for Sales").
  const lifted = false;
  let close: Row[] | null = icpOn ? null : [];
  return {
    fn,
    icpOn,
    all,
    mine,
    get fit() {
      if (!fit) {
        const xs = oneRolePerOpening(applyFilters(rows, { ...f, icp: true }, "hiring", q, me, true).rows);
        fit = { all: xs, mine: fnOf(xs) };
      }
      return fit;
    },
    get everyone() {
      return every();
    },
    get close() {
      if (!close) {
        const inFit = new Set(all.map((r) => r.key));
        close = every().mine.filter((r) => !inFit.has(r.key) && nearIcp(me.icp, coFitFacts(r.i.c)));
      }
      return close;
    },
    lifted,
    listedMine: mine,
  };
}

/**
 * New this week, the way the server counts View.scan.mine7: an open role the last clean scan still
 * listed, first seen in the last 7 days and, when the board gives a date, posted in the last 14.
 */
export function newThisWeek(e: EngagementRec, now = Date.now()): boolean {
  if (e.earlier || !isDemandRole(e)) return false;
  const first = Date.parse(e.openedAt ?? (e.opened ? `${e.opened}T00:00:00Z` : ""));
  if (!Number.isFinite(first) || now - first >= 7 * 86_400_000) return false;
  const posted = Date.parse(e.posted ? `${e.posted}T00:00:00Z` : "");
  return !Number.isFinite(posted) || now - posted <= 14 * 86_400_000;
}

/** Open roles new this week (newThisWeek), in the member's function and in the others. `keep` narrows the companies (the Ideal Fractional Profile). */
export function rolesThisWeek(infos: CoInfo[], fn: string | null, keep: (i: CoInfo) => boolean = () => true): { mine: number; others: number } {
  const now = Date.now();
  let mine = 0;
  let others = 0;
  for (const i of infos) {
    if (!keep(i)) continue;
    for (const e of i.engs) {
      if (!newThisWeek(e, now)) continue;
      if (fn && shown(e.cells.function) === fn) mine++;
      else others++;
    }
  }
  return { mine, others };
}

/**
 * DATA-4: how much the member's own function counts in "Best fit for you". The ideal client parts add up to 8 at most
 * and the other signals to 5, so each of these outweighs them all inside one ideal client tier.
 */
export const FN_WEIGHT = { hiring: 30, gap: 24, ended: 20, noLeader: 14 } as const;

/**
 * "Best fit for you": a company that matches the member's ideal client and has a gap in their
 * function (no seat in it yet, fractionals hired in others, hires lately) ranks first. `reason`
 * is the one line under the name: "Software · 51–200 · $5M–$20M · hired Sales in 2025 · no
 * Marketing seat". `note` is the one hiring note of it a seat card shows ("no Marketing seat", else "hired Sales in 2025").
 */
export function bestFit(i: CoInfo, me: Pick<Me, "icp" | "function">): { score: number; reason: string; match: IcpMatch | null; note: string | null } {
  const c = i.c;
  if (isFirm(c)) return { score: -100, reason: "A fractional firm", match: "no", note: "A fractional firm" };
  const match = icpMatch(me.icp, c);
  const fn = namedFn(me.function);
  const icp = me.icp;
  let score = 0;
  const bits: string[] = [];
  if (icp) {
    const p = icpParts(icp, c);
    // A part that clearly doesn't match counts twice what a match does: the ideal client leads the order.
    const weigh = (m: boolean | null | undefined, w: number) => (m === true ? w : m === false ? -2 * w : 0);
    score += weigh(p.industry, 3) + weigh(p.employees, 2) + weigh(p.revenue, 2) + weigh(p.country, 1);
  }
  // What the company is, from its free facts (a hidden company shows these too).
  for (const f of ["industry", "employees", "revenue"]) {
    const v = shown(c.cells[f]);
    if (v) bits.push(v);
  }
  const { hired } = i.fnState;
  const hiring = i.hiringFns;
  // The latest fractional hire in another function, by its start year.
  let lastOther: { fn: string; year: string } | null = null;
  for (const e of i.engs) {
    const f = shown(e.cells.function);
    if (!f || f === me.function || !isHire(e)) continue;
    const y = (shown(e.cells.start) ?? "").slice(0, 4);
    if (!lastOther || y > lastOther.year) lastOther = { fn: f, year: y };
  }
  // A fractional or interim leader on the company's site is a fractional hire in that function.
  const frac = fractionalLeadFns(i);
  const others = [...new Set([...hired, ...frac])].filter((f) => f !== me.function);
  score += Math.min(3, others.length);
  if (i.c.friendly.recent > 0) score += 2;
  const otherNote = lastOther ? (lastOther.year ? `hired ${lastOther.fn} in ${lastOther.year}` : `hired ${lastOther.fn}`) : null;
  if (otherNote) bits.push(otherNote);
  const fnAt = bits.length;
  const led = fullTimeLead(i, fn);
  // DATA-4: the member's function is a strong weight (FN_WEIGHT), well above any other part inside the same ideal client
  // tier: an open role in it, a gap in it where fractionals were hired elsewhere, a seat in it that ended, then a company
  // with nobody leading it on file. A function someone holds now (fractional or full time) weighs against, as before.
  const mineNow = !!fn && i.engs.some((e) => shown(e.cells.function) === fn && isHire(e) && shown(e.cells.status) === "Active");
  if (fn && hiring.includes(fn)) {
    score += FN_WEIGHT.hiring;
    bits.push(`hiring ${fn} now`);
  } else if (fn && !hired.includes(fn) && frac.includes(fn)) {
    score -= 1;
    bits.push(onTheTeamWords(leadIn(i, fn)!).replace(/^F/, "f").replace(/^I/, "i"));
  } else if (fn && !hired.includes(fn) && led) {
    // A full-time leader runs the function: no opening, so it ranks well below the companies with nobody on file.
    if (others.length) score -= 2;
    if (others.length) bits.push(ledFullTimeWords(fn, led));
  } else if (fn && !hired.includes(fn) && others.length) {
    score += FN_WEIGHT.gap;
    bits.push(`no ${fn} seat`);
  } else if (fn && hired.includes(fn) && !mineNow) {
    score += FN_WEIGHT.ended;
    bits.push(`hired a fractional in ${fn} before`);
  } else if (fn && hired.includes(fn)) score -= 1;
  else if (fn) score += FN_WEIGHT.noLeader;
  // A maybe says what isn't on file, so the member sees why it sits under the confirmed matches.
  // The one hiring note a seat card adds to its facts line: the member's own function first, else the latest hire in another.
  const note = bits.length > fnAt ? bits[fnAt] : otherNote;
  const unknown = match === "maybe" ? icpUnknown(me.icp, c) : null;
  if (unknown) bits.push(unknown);
  return { score, reason: bits.join(" · "), match, note };
}

/* ---------- facts to add ---------- */

export const COMPANY_FILL = ["website", "industry", "employees", "revenue", "ownership", "hq", "linkedin"];
export const ENG_FIELDS = ["role", "status", "operator", "start", "end", "endReason", "reason", "whyNow", "sourced", "pricing", "rate", "hours", "posting", "revenue", "employees"];
/** How the company sells (Revenue Nomad's standard lists), shown as its own block. */
export const COMPANY_GTM = ["sellsTo", "customerSize", "businessModel", "motion", "dealSize", "salesCycle"];
/** What Your seats asks about a company under the member's first seat there: who owns it, then how it sells. */
export const SEAT_CO_ASK = ["ownership", ...COMPANY_GTM];

/* ---------- your seats ---------- */

/** What a seat holder is asked for on their own seat, in the order the Your seats page asks. */
export const SEAT_ASK = ["function", "role", "type", "status", "start", "end", "endReason", "reason", "whyNow", "sourced", "pricing", "rate", "hours", "revenue", "employees", "introducedBy"];
/** Asked on Your seats but kept to the seat holder (INTRO_FIELD): it earns nothing, so it is never counted as a fact to add. */
export const PRIVATE_ASK = ["introducedBy"];

export interface SeatInfo {
  i: CoInfo;
  e: EngagementRec;
  /** Facts still empty on the seat (the rate is not missing once it was shared for the benchmarks only). */
  missing: string[];
  /** Empty "How they sell" facts at the company, listed under the member's first seat there. */
  coMissing: string[];
}

/**
 * Facts still empty on a seat. `priv` holds the seats whose rate the member shared for the
 * benchmarks only. An Active seat has no end month yet, so its end is not missing (Your seats
 * doesn't ask for it either).
 */
const seatMissing = (e: EngagementRec, priv: Set<string | null>) =>
  SEAT_ASK.filter(
    (f) => e.cells[f]?.s === "empty" && !(f === "rate" && priv.has(e.id)) && !(f === "end" && shown(e.cells.status) === "Active") && !(f === "endReason" && shown(e.cells.status) !== "Ended"),
  );
/** How many facts the member can still add on one of their own seats (what earns: never the private note). */
export const seatMissingCount = (e: EngagementRec, me: Me) => seatMissing(e, new Set(me.benchRates.map((b) => b.engagementId))).filter((f) => !PRIVATE_ASK.includes(f)).length;

/** The seats the viewer holds (EngagementRec.yours) and what is still missing on each. */
export function mySeats(infos: CoInfo[], me: Me): SeatInfo[] {
  const priv = new Set(me.benchRates.map((b) => b.engagementId));
  const out: SeatInfo[] = [];
  for (const i of infos) {
    let first = true;
    for (const e of i.engs) {
      if (!e.yours) continue;
      const missing = seatMissing(e, priv);
      const coMissing = first && !i.c.hidden ? SEAT_CO_ASK.filter((f) => i.c.cells[f]?.s === "empty") : [];
      first = false;
      out.push({ i, e, missing, coMissing });
    }
  }
  return out;
}

const missingOn = (s: SeatInfo) => s.missing.filter((f) => !PRIVATE_ASK.includes(f)).length + s.coMissing.length;
/**
 * Facts a member can still add across their seats that earn a credit now. A seat at a company the
 * member added, not confirmed yet (EngagementRec.pending), holds what is added there at 0 until a
 * member confirms it: its facts are counted by seatsHeld, never as credits to earn.
 */
export const seatsMissing = (seats: SeatInfo[]) => seats.reduce((n, s) => n + (s.e.pending ? 0 : missingOn(s)), 0);
/** Facts still missing on the member's seats whose credits are held until the company is confirmed. */
export const seatsHeld = (seats: SeatInfo[]) => seats.reduce((n, s) => n + (s.e.pending ? missingOn(s) : 0), 0);
/** Said wherever a fact is held as pending: plainly, why it earns nothing yet. */
export const HELD_WORDS = "Credits for a company you added arrive once a member confirms it.";

/**
 * Open roles in a function new this week (newThisWeek), and how many of their companies are still
 * hidden. `keep` narrows the companies the way the Hiring now list does (the Ideal Fractional
 * Profile, no fractional firms), so the next-move card counts what "See open roles" shows.
 */
export function newRolesFor(infos: CoInfo[], fn: string | null, keep: (i: CoInfo) => boolean = () => true): { roles: number; hidden: number } {
  if (!fn) return { roles: 0, hidden: 0 };
  const now = Date.now();
  let roles = 0;
  let hidden = 0;
  for (const i of infos) {
    if (!keep(i)) continue;
    const n = i.engs.filter((e) => newThisWeek(e, now) && shown(e.cells.function) === fn).length;
    if (!n) continue;
    roles += n;
    if (i.c.hidden) hidden++;
  }
  return { roles, hidden };
}


/* ---------- Get started ---------- */

export interface CheckStep {
  /** "seat" was "give" (any first fact) before step 2 asked for a seat: a new key, so an old tick in this browser doesn't carry over. */
  key: "unlock" | "seat" | "invite" | "note" | "network";
  done: boolean;
  label: string;
  hint: string;
}

/**
 * The three Get started steps and the "Fill in your seats" nudge. Step 1 ticks only once the
 * member paid to see who held a seat (or, looking for roles, a hidden company). `seen`: the table
 * shows a seat holder they paid for, which ticks it too (a seat holder and the seat's role are one
 * purchase, so the credit may have gone through the role's lock). `stepOne` says what step 1 can
 * point at in their whole table (app/post/getStarted.ts): with no seat holder locked anywhere it
 * names a person's name and title instead, and with nothing locked at all it is left out. Step 2
 * is "Find your seats" and ticks only when a seat is on file under their name (one they added or
 * claimed, or one we matched to them): a company fact or a rate shared for the benchmarks never
 * ticks it, and its label never changes. A step in `stuck` (done before, in this browser) stays
 * done. Once step 2 is done and their seats still miss facts, the nudge takes step 2's place in
 * the strip, so it never holds more than three items.
 */
export function checkSteps(
  me: Pick<Me, "goal" | "added" | "unlocked" | "holdersUnlocked" | "companiesUnlocked" | "invited" | "invitesPaid"> & Partial<Pick<Me, "freeCompany" | "unlocksLeft" | "crystal">>,
  o: { seatsHeld: number; seatsLeft: number; earn: number; stuck?: Set<string>; seen?: boolean; stepOne?: "holder" | "person" | "company" | "none" },
): { steps: CheckStep[]; nudge: { label: string; hint: string } | null } {
  const paid = me.invitesPaid ?? 0;
  const holders = me.holdersUnlocked ?? me.unlocked;
  const companies = me.companiesUnlocked ?? 0;
  const roles = me.goal === "roles";
  const left = o.seatsLeft;
  const company = !roles && o.stepOne === "company";
  const unlockDone = (roles || company ? holders + companies > 0 : holders > 0 || !!o.seen) || !!o.stuck?.has("unlock");
  const person = !roles && !unlockDone && o.stepOne === "person";
  const raw: CheckStep[] = [
    {
      key: "unlock",
      done: unlockDone,
      label: roles ? "See who is hiring" : company ? "Unlock a company" : person ? "See who decides at a company" : "See who held a seat",
      // The free company of the day, while it is left (and the day's limit has room for it), instead of the price. On Free it is Crystal Ball's.
      hint:
        roles || company
          ? me.freeCompany && (me.unlocksLeft ?? Infinity) >= COMPANY_PRICE
            ? "1 free company today"
            : me.crystal === "one"
              ? CRYSTAL_FREE_TODAY
              : `costs ${COMPANY_PRICE_SAY}`
          : "costs 1 credit",
    },
    // A seat is worth up to about 12 credits: claimed or added, then each answer on it earns one.
    { key: "seat", done: o.seatsHeld > 0, label: "Find your seats", hint: "up to ~12 credits a seat" },
    // Done once an invitee's first fact paid the bonus, not when they merely joined.
    { key: "invite", done: paid > 0, label: me.invited > paid ? `Invite a fractional, ${me.invited} joined` : "Invite a fractional", hint: `${REFERRAL_BONUS} credits each` },
  ];
  // Nothing locked anywhere to point step 1 at: it is left out rather than promise what isn't there.
  const offered = !roles && !unlockDone && o.stepOne === "none" ? raw.filter((x) => x.key !== "unlock") : raw;
  const steps = offered.map((x) => ({ ...x, done: x.done || !!o.stuck?.has(x.key) }));
  const nudge =
    o.seatsHeld > 0 && left > 0 && !!steps.find((x) => x.key === "seat")?.done
      ? { label: "Fill in your seats", hint: o.earn >= left ? `${left} left, 1 credit each` : o.earn > 0 ? `${left} left, earns up to ${o.earn}` : `${left} left to fill` }
      : null;
  return { steps, nudge };
}

/* ---------- places: the table's address, and saved views ---------- */

/** The record type as the address writes it (t=). */
export const TYPE_PARAM: Record<RecordType, string> = { companies: "companies", engagements: "seats", people: "people" };

/**
 * Filters as one short query value: only what differs from no filters, "~" between them. A
 * switch is its key ("rateKnown"), a list is "key:a|b", a number is "key:40". The keys come from
 * EMPTY_FILTERS, so a filter added there round-trips with no change here:
 * "hiredFn:Finance~hiredWithin:6~notMine~icp".
 */
export function encodeFilters(f: Filters): string {
  const parts: string[] = [];
  for (const k of Object.keys(EMPTY_FILTERS) as (keyof Filters)[]) {
    const v = f[k];
    if (typeof v === "boolean") {
      if (v) parts.push(k);
    } else if (typeof v === "number") {
      if (v) parts.push(`${k}:${v}`);
    } else if (Array.isArray(v) && v.length) parts.push(`${k}:${v.join("|")}`);
  }
  return parts.join("~");
}
/** A range bound from an address: a positive number in range, else 0. */
const amountOf = (v: unknown, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(max, n) : 0;
};
export function decodeFilters(s: string): Filters {
  const f = { ...EMPTY_FILTERS } as Record<string, unknown>;
  for (const part of s.split("~")) {
    const at = part.indexOf(":");
    const k = at < 0 ? part : part.slice(0, at);
    const rest = at < 0 ? "" : part.slice(at + 1);
    if (!k || !Object.prototype.hasOwnProperty.call(EMPTY_FILTERS, k)) continue;
    const d = (EMPTY_FILTERS as unknown as Record<string, unknown>)[k];
    if (typeof d === "boolean") f[k] = true;
    else if (typeof d === "number") {
      const n = Number(rest);
      if (Number.isFinite(n)) f[k] = n;
    } else if (Array.isArray(d)) f[k] = rest.split("|").filter(Boolean).slice(0, 50);
  }
  // A link or saved view from before the 110 industries: old labels take today's ("Software" is every Software industry).
  const x = f as unknown as Filters;
  return {
    ...x,
    industry: standardIndustries(x.industry),
    sellsTo: standardIndustries(x.sellsTo),
    employees: standardList("employees", x.employees),
    revenue: standardList("revenue", x.revenue),
    // Recently hired reads functions on the list only, and a whole number of months (0: any time).
    hiredFn: x.hiredFn.filter((v) => FUNCTIONS.includes(v)),
    hiredWithin: cleanWindow(x.hiredWithin),
    endedWithin: Math.max(0, Math.min(24, Math.round(Number(x.endedWithin) || 0))),
    raisedWithin: RAISED_WINDOWS.includes(Number(x.raisedWithin)) ? Number(x.raisedWithin) : 0,
    revenueMin: amountOf(x.revenueMin, 1e6),
    revenueMax: amountOf(x.revenueMax, 1e6),
    employeesMin: Math.round(amountOf(x.employeesMin, 1e7)),
    employeesMax: Math.round(amountOf(x.employeesMax, 1e7)),
  };
}

/** A place written out in full (a saved view): it must open the same whatever the member's defaults are later. */
export function absolutePlace(x: { t: RecordType; v: Tab; s: SortKey | null; f: Filters; q: string; all?: boolean }): string {
  const q = new URLSearchParams();
  q.set("v", x.v);
  q.set("t", TYPE_PARAM[x.t]);
  if (x.s) q.set("s", x.s);
  if (x.q.trim()) q.set("q", x.q.trim());
  q.set("f", encodeFilters(x.f) || "-");
  if (x.all && x.v === "hiring") q.set("af", "1");
  return q.toString();
}

/**
 * What a saved view's place says, for whoever reads it outside the table (the weekly email and
 * alerts, lib/hireAlerts.ts): the list, the view, the filters and the search. Null parts were
 * not in it (the table then uses the member's defaults).
 */
export function placeFilters(place: string): { t: RecordType | null; v: Tab | null; f: Filters; q: string } {
  const p = new URLSearchParams(place.replace(/^\?/, ""));
  const t = (Object.keys(TYPE_PARAM) as RecordType[]).find((k) => TYPE_PARAM[k] === p.get("t")) ?? null;
  const raw = p.get("f");
  return { t, v: tabOf(p.get("v")), f: raw === null ? { ...EMPTY_FILTERS } : decodeFilters(raw === "-" ? "" : raw), q: (p.get("q") ?? "").slice(0, 200) };
}

/* ---------- saved views ---------- */

/** The filters with the ideal client written out (a saved view keeps what it showed, whatever the member's clients are later). */
export function withIcpSpelled(f: Filters, icp: Icp | null | undefined): Filters {
  if (!f.icp || icpEmpty(icp)) return { ...f, icp: false };
  const add = (a: string[], b: string[]) => [...new Set([...a, ...b])];
  return { ...f, icp: false, industry: add(f.industry, icp!.industries), employees: add(f.employees, icp!.employees), revenue: add(f.revenue, icp!.revenue), country: add(f.country, icp!.countries.map(countryName)) };
}

/**
 * What a saved view matches in the weekly email: open roles by free facts, or, for a view that
 * follows hires (Recently hired), its functions and window. The email reads a view that follows
 * hires from its place (lib/hireAlerts.ts), so it lists what reopening the view lists.
 */
export function criteriaOf(f: Filters, hireFn: string | null) {
  const fns = f.fn.length ? f.fn : hireFn ? [hireFn] : [];
  return {
    ...(fns.length === 1 ? { function: fns[0] } : fns.length ? { functions: fns } : {}),
    ...(f.industry.length ? { industry: f.industry } : {}),
    ...(f.sellsTo.length ? { sellsTo: f.sellsTo } : {}),
    ...(f.employees.length ? { employees: f.employees } : {}),
    ...(f.revenue.length ? { revenue: f.revenue } : {}),
    ...(f.country.length ? { country: f.country } : {}),
    ...(f.hq.length === 1 ? { hq: f.hq[0] } : {}),
    ...(hiredOn(f) ? { hiredFn: f.hiredFn, hiredWithin: f.hiredWithin } : {}),
  };
}

/**
 * A name for a view from what it shows: "Marketing roles at Software companies, $5M–$20M". The
 * shortcuts that make the view say so too ("no fractional Marketing yet"). `myFn` names the
 * member's function for that one.
 */
export function viewName(f: Filters, tab: Tab, type: RecordType, hireFn: string | null = null, myFn: string | null = null): string {
  // Recently hired leads with the hire, so a saved view's chip tells views apart even cut short:
  // "Hired a fractional Finance leader in the last 6 months, in my profile, no fractional Sales yet".
  if (hiredOn(f)) {
    const rest = viewName({ ...f, hiredFn: [], hiredWithin: 0, notMine: false, icp: false }, tab, "companies", null, myFn);
    const parts = [
      `Hired ${fnLeader(f.hiredFn)} ${windowPhrase(f.hiredWithin)}`,
      f.icp ? "in my profile" : "",
      f.notMine && namedFn(myFn) ? `no fractional ${myFn} yet` : "",
      type === "engagements" ? "seats" : type === "people" ? "people" : "",
      rest === "Companies" ? "" : rest.replace(/^Companies(, )?/, ""),
    ].filter(Boolean);
    // At most 100 characters, whole parts only.
    let name = parts[0];
    for (const p of parts.slice(1)) {
      if (name.length + 2 + p.length > 100) break;
      name = `${name}, ${p}`;
    }
    return name.slice(0, 100);
  }
  const fns = f.fn.length ? f.fn : hireFn ? [hireFn] : [];
  const roles = tab === "hiring" || type === "engagements" || fns.length > 0;
  const subject = fns.length ? `${fns.join(" or ")} ${tab === "hiring" ? "roles" : "seats"}` : tab === "hiring" ? "Open roles" : type === "people" ? "Decision makers" : roles ? "Seats" : "Companies";
  const inds = industryWords(f.industry).map((x) => x.replace(" (all)", ""));
  const ind = inds.length ? `${inds.join(" or ")} companies` : "";
  const sells = industryWords(f.sellsTo).map((x) => x.replace(" (all)", ""));
  const head0 = ind ? (subject === "Companies" ? ind : `${subject} at ${ind}`) : subject;
  const head = sells.length ? `${head0} selling to ${sells.join(" or ")}` : head0;
  const tabWord = tab === "repeat" ? "repeat hirers" : tab === "following" ? "companies you follow" : "";
  const parts = [
    tabWord && !ind && subject === "Companies" ? tabWord.charAt(0).toUpperCase() + tabWord.slice(1) : tabWord ? `${head} among ${tabWord}` : head,
    revenueAsked(f) ? `${revenueAsked(f)} revenue` : bandRange(RN_REVENUE, f.revenue),
    employeesAsked(f) ? employeesAsked(f)!.replace(/ people$/, " employees") : f.employees.length ? `${bandRange(RN_EMPLOYEES, f.employees)} employees` : "",
    f.country.length ? `in ${f.country.map(countryShort).join(" or ")}` : "",
    f.region.length ? f.region.join(" or ") : "",
    f.hq.length ? `in ${f.hq.join(" or ")}` : "",
    f.notMine ? notMineLabel(myFn).replace(/^No/, "no") : "",
    f.fractionalNamed ? "seat holder on file" : "",
  ].filter(Boolean);
  return parts.join(", ").slice(0, 100);
}
