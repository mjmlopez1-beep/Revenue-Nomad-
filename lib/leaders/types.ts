/**
 * Who leads each function at a company, read from the company's own website (lib/leaders): what
 * the state keeps (State.leaders), what the view sends (CompanyRec.leads), the live progress of a
 * run, and the words the app, the record and the Claude connector use. No imports, so lib/table.ts,
 * the app (app/post) and lib/mcp can all use it.
 *
 * For each function's leader (C-level, VP, Head or Director) and for the company's top leader (its
 * CEO, else its president, else a founder) it keeps the person's name and title as the page prints
 * them, the page and when it was read. Nobody below a function's leader is kept. Names are kept
 * only at a company with a United States HQ (lib/table.ts saveLeaders), never for someone who asked
 * to be removed (Remove my name), and never for a member whose profile keeps them out of view.
 */

import { partOn, type SiteRead } from "../facts/types";

/** How the record names the source. */
export const LEADERS_SOURCE = "Company website";
/** A person read from the company's website, as the app labels their source (PersonRec.source is LEADERS_SOURCE). */
export const LEADERS_SOURCE_SAY = "From the company's website";
/** The relationship a leader read from the website has on the record: the same people model as members' decision makers. */
export const LEADER_RELATIONSHIP = "Decision maker";

/** A company is tried again this long after a skip or a failure (or a read that found nobody). */
export const RETRY_DAYS = 30;
/** A company read OK is read again after this long (before what we read goes stale at KNOWN_DAYS). */
export const REFRESH_DAYS = 75;
/**
 * The reader's version, kept on each record (LeadersRecord.v). A record read by an older reader
 * is due again at once, whatever its age, so a better reader's first daily batches re-read what
 * the old one read instead of waiting REFRESH_DAYS. Bump it when extract.ts or run.ts read better.
 * 2: an About page holding the team grid counts as a team page; CPTO, CBO and a bare CCO; photo alt text; script data.
 * 3: keeps the name and title of each function's leader and of the top leader (CEO, president or founder).
 * 4: reads pages up to LEADERS_MAX_BYTES (a site builder's page puts its team after 700 KB of script), and a team page
 *    counts as read only when it shows people (TEAM_EVIDENCE_VERSION): one cut short or drawn by script is a miss.
 * 5: a person needs a real name, their own single job title at this company and a page that lists its people; a homepage or
 *    a product page never makes one (lib/leaders/real.ts).
 * 6: a press page's headings and the company's own name are nobody; a title stays with its own card, whatever is written
 *    around the name (a degree, a pronoun, a link), so a CEO listed first is kept and never given to the next person; an
 *    adviser, a speaker, a customer or a member of an outside group is not staff (lib/leaders/outside.ts).
 * 7: only ever the wide reader's, below.
 * 8: a line of several people's jobs and a heading name nobody; a seat without a name comes from what the page shows; hiring
 *    for others, or a service sold, is not the People seat; the year someone joined is not their start when their text tells
 *    of other jobs there; security titles lead Technology; an ordinary page that carries a
 *    bot check's script is read. What an earlier reader took so is set aside when the site is read again (lib/table.ts).
 */
export const READER_VERSION = 8;
/**
 * The reader with RN_SITE_FACTS on (lib/leaders/wide.ts, lib/facts): it reads more pages right, keeps who else leads there
 * and what the pages say of the company, so what any earlier one read is due again.
 */
export const WIDE_READER_VERSION = 9;
/** The reader that made a record was the wide one (7 was its first number). */
export const byWideReader = (by: number): boolean => by === 7 || by >= WIDE_READER_VERSION;
/** The reader's version now, by the switch. */
export const leadersReader = (): number => (partOn("people") ? WIDE_READER_VERSION : READER_VERSION);
/** From this reader on, everyone read is a real person on a page of the company's people (lib/leaders/real.ts). What an older one stored is checked as the state loads (setAside). */
export const REAL_PEOPLE_VERSION = 6;
/**
 * From this reader on, a record's teamAt means a team page was read and showed people. A record made by an older reader
 * set teamAt for any page at a team address, even one cut off before its first name: such a read stands for "nobody
 * leads it" only when it found someone there (teamReadAt).
 */
export const TEAM_EVIDENCE_VERSION = 4;
/** The most a leadership read takes of one page (after decompression): a site builder's page is often 1 MB, its team near the end. */
export const LEADERS_MAX_BYTES = 3 * 1024 * 1024;
/** A read is what we know about a company's leadership for this long. After that, or with no read, its leadership is unknown. */
export const KNOWN_DAYS = 90;

/** Levels kept, most senior first. Below Director is not a function's leader. */
export const LEADER_LEVELS = ["C-level", "VP", "Head", "Director"] as const;
export type LeaderLevel = (typeof LEADER_LEVELS)[number];
export type LeaderKind = "full-time" | "fractional" | "interim" | "advisor" | "part-time";
/** Where a leader on file came from: the company's own team page or a press release, or members ("Members say: full-time CRO"). */
export type LeaderHow = "team page" | "press release" | "members";

/**
 * One function's leader on file. `since`: "2024" or "2024-11". `url`: the page on the company's
 * own site, never an address that spells a name (the page that linked to it instead). `seenAt`:
 * when it was read there. `name` and `title`: the person as the page prints them, kept only where
 * names may be (lib/table.ts saveLeaders), and `page` the very page they were read on when it is
 * not `url` (it may spell their name, so it goes out only with the name).
 */
export interface LeaderFn {
  level: LeaderLevel;
  kind: LeaderKind;
  since?: string;
  /** The year or month they joined, when their text tells of other jobs there, so it is not when this one began (`since`). Never shown: it only tells that someone is not new there. */
  joined?: string;
  how: LeaderHow;
  url: string;
  seenAt: string;
  /** When Merlin first read them there (lib/table.ts saveLeaders), kept with the name: the nightly email search asks for the newest first (lib/starter). Missing: read before this was kept. */
  firstAt?: string;
  name?: string;
  title?: string;
  page?: string;
  /**
   * The person is in California by their own location, when a page says where they are (a yes,
   * never the place). Their name never shows (lib/california.ts). No reader sets it yet: a leader's
   * page rarely gives one, and the company's state is not the person's.
   */
  california?: true;
  /**
   * The stored clean-up (lib/leaders/real.ts setAside) leaves them alone, and a later read that doesn't find them keeps
   * them: a member has them (added, confirmed, unlocked or in a pipeline), or an admin put them back.
   */
  held?: true;
}
/**
 * Someone else the company's own page lists with a leader's title, beside each function's leader and the top leader: a
 * second VP in a function, a Chief of Staff, a co-founder. Shown as a person who works there. Never a reason to say who
 * leads a function, or that nobody does. Read only with RN_SITE_FACTS on (lib/facts/types.ts), and only with a name.
 */
export interface LeaderMore extends LeaderFn {
  name: string;
  title: string;
  /** The function their title leads, when Merlin has one for it. */
  fn?: string;
}
/** The most of them kept per company, the most senior first. */
export const LEADERS_MORE_MAX = 8;
/** The company's top leader: its CEO, else its president, else a founder (`rank` 0, 1, 2). Kept only with a name. */
export interface LeaderTop extends LeaderFn {
  name: string;
  title: string;
  rank: number;
}

/**
 * State.leaders[companyId]. `status`: found (one or more functions), none (pages read, nobody
 * found), skipped (robots.txt, a safety refusal, not a company site) or failed (network, server).
 * `hash`: of the functions found (to tell a change). `pages`: pages read besides the homepage.
 * `team` / `press`: a team or leadership page / a press page was read. `robots`: pages robots.txt kept us from.
 */
export interface LeadersRecord {
  status: "found" | "none" | "skipped" | "failed";
  checkedAt: string;
  /** The last read reached the site (found or none). False after a skip or a failure, which keep what was on file. */
  ok?: boolean;
  hash?: string;
  /**
   * When the site first read as `hash` says (the same leaders, by function), with a team page read:
   * a re-read that finds the same leaders keeps it. What a gap or a change found there is dated by,
   * so reading every page again (a new reader, a refresh) never makes old news look new.
   */
  hashAt?: string;
  functions: Record<string, LeaderFn>;
  /**
   * Functions an earlier reader had someone in and this one, on its first look, has nobody: the rules changed, or someone
   * left, and one look does not tell which. Until this reader has read the site twice, no gap there is told (lib/radar).
   */
  quiet?: string[];
  why?: string;
  pages?: number;
  team?: boolean;
  press?: boolean;
  robots?: number;
  /** The reader version that made this record (READER_VERSION). Missing: the first reader (1). */
  v?: number;
  /** The reader that made it, kept when `v` is set to 0 to have the site read again. Missing: one before REAL_PEOPLE_VERSION. */
  by?: number;
  /** The last read that reached the site (found or none), kept through a later failure. */
  readAt?: string;
  /** The last read that reached a team or leadership page, kept through a later failure. "Nobody leads X" is said only from one in the last KNOWN_DAYS. */
  teamAt?: string;
  /** The top leader (CEO, president or founder), with their name. */
  top?: LeaderTop;
  /** Others the pages list with a leader's title (LEADERS_MORE_MAX of them). */
  more?: LeaderMore[];
  /** The last read found people whose names were let go only because nobody knew the company to be in the United States: read again once that is known. */
  nameless?: true;
  /** The team or leadership page the last team read was on (never an address that spells a name). */
  teamUrl?: string;
  /**
   * A team or leadership page the last read reached but could not read people from (cut short, drawn by script, no
   * names on it), when no team page was read that time: what the app says in place of "nobody leads it".
   */
  teamMiss?: TeamMiss;
  /**
   * What an older reader took for people and was not (a page's heading, a list of who a product is for, someone who leads
   * another company), and a "team page" that was a homepage: moved here as the state loads (lib/leaders/real.ts setAside).
   * Kept, never shown, never counted, and read by nothing but the next read's comparison.
   */
  aside?: { functions?: Record<string, LeaderFn>; top?: LeaderTop; teamAt?: string; teamUrl?: string; arrivals?: { companyId: string; fn: string; kind: string; level: string; since?: string; at: string }[]; seen?: import("../people/moves").PeopleSeenRow[] };
}

/** A team page Merlin reached and could not read people from. `why`: "too large" (cut short) or "no names" (none on the page as sent). */
export interface TeamMiss {
  url: string;
  at: string;
  why: "too large" | "no names";
}

/** A run's counts (State.leadersRun, and the run under way). */
export interface LeadersRunSummary {
  startedAt: string;
  endedAt: string | null;
  /** "next": the next 200 companies, "all": every company due. */
  scope: "next" | "all";
  total: number;
  done: number;
  /** Companies whose pages were read (found or none). */
  read: number;
  found: number;
  none: number;
  skipped: number;
  failed: number;
  /** Companies left alone because robots.txt said no to their homepage. */
  robots: number;
  /** Pages read besides homepages. */
  pages: number;
  /** Companies with a team or leadership page read, and with a press page read. */
  team: number;
  press: number;
  /** Functions with a leader found, and of those fractional or interim, and full-time. */
  functions: number;
  fractional: number;
  fullTime: number;
  /** Named leaders kept (a function's leader or the top leader, at a company where names may be kept). */
  named?: number;
}

/** A company to read: internal id, name, website host, and its last record if any. */
export interface LeadersTarget {
  companyId: string;
  name: string;
  domain: string;
  prev: LeadersRecord | null;
  /** The company's tier (lib/worker/tiers.ts), with RN_TIERS on. */
  tier?: number;
  /** Where the company is, is on file already: its contact page is not asked for it. Set only with RN_SITE_FACTS on. */
  placed?: boolean;
  /** The company's industry on file: a staffing firm's recruiting titles are its business, not its People team. */
  industry?: string;
}

/** What one company's read came to. */
export interface LeadersOutcome {
  companyId: string;
  status: LeadersRecord["status"];
  why?: string;
  functions: Record<string, LeaderFn>;
  pages: number;
  team: boolean;
  press: boolean;
  robots: number;
  /** The top leader read (CEO, president or founder), with their name. */
  top?: LeaderTop;
  /** Named leaders kept when it was saved (lib/table.ts saveLeaders sets it): names stay only where they may. */
  named?: number;
  /** The team page read (team true): the first that showed people. */
  teamUrl?: string;
  /** A team-address page reached with nobody readable on it, when no team page showed people. */
  teamMiss?: Omit<TeamMiss, "at">;
  /** The pages that showed people this read (normUrl): a leader on file is gone only from a page read again here. */
  shown?: string[];
  /** The company recruits or staffs for others (lib/leaders/recruits.ts). */
  recruits?: true;
  /** Names a page prints beside a job somebody else signs (a customer's quotation), which an earlier read took for theirs, and (`part`) presidents of one part of the company, taken for its top leader: they come off the record. Never kept. */
  refused?: { name: string; title: string; url: string; part?: true }[];
  /** With RN_SITE_FACTS on: the others these pages list with a leader's title, and what the pages say of the company itself. */
  more?: LeaderMore[];
  facts?: SiteRead;
  /** What the homepage says for the company's dated history (RN_HISTORY=1, lib/past). */
  past?: import("../past/looks").PagePast;
}

/** One function's leader as the view sends it (CompanyRec.leads). `url` is left out at a hidden company. */
export interface LeadLine {
  fn: string;
  level: LeaderLevel;
  kind: LeaderKind;
  since?: string;
  how: LeaderHow;
  url?: string;
  /** Their real title from the website, where it is not what the short label says ("Chief Commercial Officer", never "CRO"). */
  title?: string;
  /** how "members": the title they picked ("CRO", "VP Sales"), and whether two members or the website agree. */
  role?: string;
  confirmed?: boolean;
  /** how "members": the viewer is one of the members who said it. */
  mine?: boolean;
}

/** CompanyRec.leads: the functions with a leader on file, and when the site was read. */
export interface CompanyLeads {
  /** When Merlin last tried the site, whether or not it could read it. */
  checkedAt: string;
  /** When the site was last read OK: the leaders shown are from that read. Absent: no read reached it. */
  readAt?: string;
  fns: LeadLine[];
  /** The last read of a team or leadership page there, in the last KNOWN_DAYS. Absent: we haven't checked their team page. */
  teamAt?: string;
  /** That page ("sagent.net/leadership" as pageWords says it). Left out at a hidden company. */
  teamUrl?: string;
  /** The first read that showed the page as it reads now (before teamAt only when it read the same way twice or more). */
  teamFirst?: string;
  /** No team page read OK: one Merlin reached and could not read (pageWords of its address, left out at a hidden company). */
  teamMiss?: { at: string; why: TeamMiss["why"]; url?: string };
}

/** An address compared without its scheme, "www.", query, fragment or trailing slash (as lib/leaders/extract.ts normUrl). Null when it is no address. */
export function pageKey(url: string): string | null {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./i, "").toLowerCase()}${u.pathname.replace(/\/+$/, "") || "/"}`;
  } catch {
    return null;
  }
}

/** An address as a member reads it: "sagent.net/leadership" (no scheme, "www." or trailing slash). */
export function pageWords(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.hostname.replace(/^www\./i, "").toLowerCase()}${path}`;
  } catch {
    return null;
  }
}

/** The run under way in this process (one at a time), for Pilot metrics. */
export const leadersProgress: { running: boolean; run: LeadersRunSummary | null } = ((globalThis as { __merlinLeaders?: { running: boolean; run: LeadersRunSummary | null } }).__merlinLeaders ??= {
  running: false,
  run: null,
});

/** On when RN_LEADERS=1: the admin button works, and the daily background read runs. Nothing reads leadership pages otherwise. */
export const leadersEnabled = () => process.env.RN_LEADERS === "1";

/** How many companies "the next 200" is. */
export const NEXT_BATCH = 200;
/**
 * Companies the daily background read takes (lib/leaders/run.ts maybeLeaders): Crystal Ball's and
 * members' companies first, then the rest. At 4 at a time with the 300 ms pauses and up to 6 pages
 * each, 400 companies is about an hour of polite reading a day.
 */
export const DAILY_BATCH = 400;

/* ---------- words ---------- */

const C_LEVEL: Record<string, string> = {
  Sales: "CRO",
  Marketing: "CMO",
  Growth: "CGO",
  "Customer Success": "CCO",
  Finance: "CFO",
  Technology: "CTO",
  Operations: "COO",
  People: "CHRO",
  Product: "CPO",
  Legal: "CLO",
};

/** The role for a function and a level: "CRO", "VP Sales", "Head of Marketing", "Director of RevOps". */
export function roleLabel(fn: string, level: LeaderLevel): string {
  if (level === "C-level") return C_LEVEL[fn] ?? `C-level ${fn}`;
  if (level === "VP") return `VP ${fn}`;
  if (level === "Head") return `Head of ${fn}`;
  return `Director of ${fn}`;
}

/** What a title has to say for a function's short label ("CRO") to be that person's job. */
const LABEL_SAYS: Record<string, RegExp> = {
  Sales: /\bcro\b|revenue/i, Marketing: /\bcmo\b|marketing/i, Growth: /\bcgo\b|growth/i, "Customer Success": /\bcco\b|customer/i, Finance: /\bcfo\b|financ/i,
  Technology: /\bcto\b|technolog|technical/i, Operations: /\bcoo\b|operat/i, People: /\bchro\b|people|human/i, Product: /\bcpo\b|product/i, Legal: /\bclo\b|legal/i,
};
/** What a VP's, a head's or a director's title has to say for "VP Marketing" to be that job, where the function's own name is not the only word for it. */
const FN_SAYS: Record<string, RegExp> = {
  Sales: /\bsales\b/i, RevOps: /\brev(?:enue)?[ -]?op(?:s|erations)\b/i, Partnerships: /\bpartner(?:s|ships?)?\b/i, Technology: /\btech(?:nology|nical)?\b/i, People: /\bpeople\b/i, Operations: /\bop(?:s|erations)\b/i, "Customer Success": /\b(?:customer|client) success\b/i,
};
const fnSaid = (fn: string, title: string) => (FN_SAYS[fn] ? FN_SAYS[fn].test(title) : title.toLowerCase().includes(fn.toLowerCase()));
/** A website title worth keeping beside the function: one the short label would rename ("VP Corporate Communication" is never "VP Marketing"). */
export const sitesTitle = (fn: string, level: LeaderLevel, title: string | null | undefined): string | undefined =>
  title && title.length <= 60 && (level === "C-level" ? LABEL_SAYS[fn] && !LABEL_SAYS[fn].test(title) : !fnSaid(fn, title)) ? title : undefined;
/** What a leader line calls the job: their own title when the label would rename it, else the label. */
export const leadTitle = (l: Pick<LeadLine, "fn" | "level"> & { title?: string }): string => l.title ?? roleLabel(l.fn, l.level);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2024" or "Nov 2024". */
export function sinceWords(since: string | undefined): string | null {
  if (!since) return null;
  const m = /^(\d{4})(?:-(\d{2}))?$/.exec(since);
  if (!m) return null;
  const mo = m[2] ? Number(m[2]) : 0;
  return mo >= 1 && mo <= 12 ? `${MONTHS[mo - 1]} ${m[1]}` : m[1];
}
export const sinceYear = (since: string | undefined) => (since && /^\d{4}/.test(since) ? since.slice(0, 4) : null);

const KIND_WORD: Record<LeaderKind, string> = { "full-time": "full-time", fractional: "fractional", interim: "interim", advisor: "advisory", "part-time": "part-time" };

/** "full-time CRO since Nov 2024", "fractional CMO". */
export function leadPhrase(l: Pick<LeadLine, "fn" | "level" | "kind" | "since"> & { title?: string }): string {
  const since = sinceWords(l.since);
  return `${KIND_WORD[l.kind]} ${leadTitle(l)}${since ? ` since ${since}` : ""}`;
}

/** A fractional or interim leader: the company hires fractionals in that function. */
export const isFractionalLead = (l: Pick<LeadLine, "kind">) => l.kind === "fractional" || l.kind === "interim";
/** A full-time leader at Director or above (every leader kept is Director+). */
export const isFullTimeLead = (l: Pick<LeadLine, "kind">) => l.kind === "full-time";

/** The day the leaders shown were read (the last read that reached the site), else the last try: what "checked" may honestly say. */
export const leadsReadAt = (leads: Pick<CompanyLeads, "checkedAt" | "readAt">) => leads.readAt || leads.checkedAt;

/** "Nov 18" (with the year when it isn't this year), in UTC so the server and the page agree. */
export function checkedWords(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const day = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return d.getUTCFullYear() === now.getUTCFullYear() ? day : `${day}, ${d.getUTCFullYear()}`;
}

/** Where a fact read from the company's own website came from, with the day it was read: "From the company's website, checked Nov 24". */
export function websiteSourceWords(checked?: string | null, now = new Date()): string {
  const day = checked ? checkedWords(checked, now) : "";
  return day ? `${LEADERS_SOURCE_SAY}, checked ${day}` : LEADERS_SOURCE_SAY;
}

/** "Sales: full-time CRO since 2024", "Sales: full-time CRO (members say)": one line per function, in the order given. */
export const leadItems = (leads: CompanyLeads) => leads.fns.map((l) => `${l.fn}: ${l.how === "members" ? membersSay(l) : leadPhrase(l)}`);

/** The whole line: "Sales: full-time CRO since 2024 · Marketing: fractional CMO · from the company's website, checked Nov 18". */
export function leadsLine(leads: CompanyLeads, now = new Date()): string {
  const site = leads.fns.some((l) => l.how !== "members");
  return [...leadItems(leads), ...(site ? [`from the company's website, checked ${checkedWords(leadsReadAt(leads), now)}`] : [])].join(" · ");
}

/** In place of "No fractional Sales yet" when a full-time leader is on file: "FT Sales Leader since 2024", or "Members say: full-time CRO". */
export function ledFullTimeWords(fn: string, l: Pick<LeadLine, "since"> & Partial<Pick<LeadLine, "how" | "role" | "confirmed" | "level">>): string {
  if (l.how === "members") return membersSayWords(fn, l);
  const y = sinceYear(l.since);
  return `FT ${fn} Leader${y ? ` since ${y}` : ""}`;
}
/** A fractional or interim leader on file: "Fractional CMO on the team". */
export function onTheTeamWords(l: Pick<LeadLine, "fn" | "level" | "kind">): string {
  const w = KIND_WORD[l.kind];
  return `${w[0].toUpperCase()}${w.slice(1)} ${leadTitle(l)} on the team`;
}

/* ---------- what we know about who leads a function ---------- */

/** A member's word that a company has a full-time leader in a function (State.leaderReports[companyId][fn]). No name, only the title picked. */
export interface LeaderReport {
  by: string;
  /** One of memberRoles(fn). */
  role: string;
  at: string;
  /** The member unlocked this company in the LEADER_BACK_DAYS before saying it: its credits back once the website agrees (lib/table.ts). */
  backDue?: true;
  /** When those credits were given back. */
  paidBack?: string;
}

/** The titles a member picks from for a function's full-time leader. */
export function memberRoles(fn: string): string[] {
  if (fn === "Sales") return ["CRO", "CCO", "VP Sales", "Head of Sales", "Other"];
  return [roleLabel(fn, "C-level"), `VP ${fn}`, `Head of ${fn}`, "Other"];
}
/** The level a picked title reads as ("Other" is Head: a leader, level unknown). */
export function roleLevel(role: string): LeaderLevel {
  if (/^VP /.test(role)) return "VP";
  if (/^Head /.test(role) || role === "Other") return "Head";
  return "C-level";
}

/** Two members saying the same, or the company's website agreeing, confirms a members' report. */
export const CONFIRM_MEMBERS = 2;

/**
 * What Merlin knows about who leads one function at a company:
 *   full-time   a full-time leader: on the company's website, or members say so (`how` "members",
 *               `confirmed` once two members or the website agree)
 *   fractional  a fractional or interim leader on the company's website
 *   none        a team or leadership page there was read in the last KNOWN_DAYS and names nobody in the function
 *   unknown     no such read: we haven't checked their team page, so nothing is said about who leads it
 */
export type FnKnow =
  | { s: "full-time"; how: LeaderHow; level: LeaderLevel; since?: string; role?: string; confirmed: boolean }
  | { s: "fractional"; level: LeaderLevel; kind: LeaderKind }
  | { s: "none"; teamAt: string }
  | { s: "unknown" };

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * When a team page there was last read and showed people, if in the last KNOWN_DAYS; else null. A record from before
 * teamAt was kept reads its team flag. A record from a reader before TEAM_EVIDENCE_VERSION counted any page at a team
 * address, even one cut short before its first name: it stands only when that read found someone on a team page (a
 * function's leader or the top leader), the sign the page was really read.
 */
export function teamReadAt(rec: (Pick<LeadersRecord, "teamAt" | "team" | "checkedAt" | "status" | "ok"> & Partial<Pick<LeadersRecord, "v" | "functions" | "top">>) | null | undefined, nowMs: number): string | null {
  if (!rec) return null;
  if (!teamEvidence(rec)) return null;
  const at = rec.teamAt ?? (rec.team && rec.ok !== false && (rec.status === "found" || rec.status === "none") ? rec.checkedAt : undefined);
  if (!at) return null;
  const age = nowMs - Date.parse(at);
  return Number.isFinite(age) && age <= KNOWN_DAYS * DAY_MS ? at : null;
}

/** The record's team read is evidence: a reader that checks it showed people, or an older read that found someone on a team page. */
export function teamEvidence(rec: Partial<Pick<LeadersRecord, "v" | "functions" | "top">>): boolean {
  if ((rec.v ?? 1) >= TEAM_EVIDENCE_VERSION) return true;
  return Object.values(rec.functions ?? {}).some((l) => l.how === "team page") || rec.top?.how === "team page";
}

/**
 * A departure (State.leaderDepartures) stands only when it carries the earlier sighting: a leader read on a team page
 * before (`seenAt`, a day before `at`) and the same page read again without them. Entries stored before both dates
 * were kept could have come from a page cut short on its second read, so they never show.
 */
export const leaderDepartureOk = (x: { at: string; seenAt?: string }) => !!x.seenAt && x.seenAt.slice(0, 10) < x.at.slice(0, 10);

/** The reports that stand for a function: one per member (their newest), newest first. */
export function reportsOf(list: LeaderReport[] | undefined): LeaderReport[] {
  const seen = new Set<string>();
  const out: LeaderReport[] = [];
  for (const r of [...(list ?? [])].sort((a, b) => b.at.localeCompare(a.at))) {
    if (seen.has(r.by)) continue;
    seen.add(r.by);
    out.push(r);
  }
  return out;
}

/** What we know about who leads `fn` at a company, from its leadership record and members' reports. */
export function fnKnow(rec: LeadersRecord | null | undefined, reports: LeaderReport[] | undefined, fn: string, nowMs: number): FnKnow {
  const site = rec?.functions?.[fn];
  if (site && site.kind === "full-time") return { s: "full-time", how: site.how, level: site.level, ...(site.since ? { since: site.since } : {}), confirmed: true };
  const said = reportsOf(reports);
  const teamAt = teamReadAt(rec, nowMs);
  // One member's word stands until a team page read after it names nobody in the function; two members' always stands.
  const stands = said.length >= CONFIRM_MEMBERS || (said.length === 1 && !(teamAt && !site && teamAt > said[0].at));
  if (stands) return { s: "full-time", how: "members", level: roleLevel(said[0].role), role: said[0].role, confirmed: said.length >= CONFIRM_MEMBERS };
  if (site && (site.kind === "fractional" || site.kind === "interim")) return { s: "fractional", level: site.level, kind: site.kind };
  return teamAt ? { s: "none", teamAt } : { s: "unknown" };
}

/** "Nov 2026". */
export function monthYear(iso: string): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "";
}

const memberRole = (fn: string, l: { role?: string; level?: LeaderLevel }) => (l.role && l.role !== "Other" ? l.role : l.role === "Other" ? `${fn} leader` : roleLabel(fn, l.level ?? "Head"));
/** A members' line on the record: "full-time CRO (members say)", "full-time CRO (confirmed by members)". */
export function membersSay(l: Pick<LeadLine, "fn" | "level"> & { role?: string; confirmed?: boolean }): string {
  return `full-time ${memberRole(l.fn, l)} (${l.confirmed ? "confirmed by members" : "members say"})`;
}
/** "Members say: full-time CRO", "Confirmed by members: full-time CRO". */
export function membersSayWords(fn: string, l: { role?: string; confirmed?: boolean; level?: LeaderLevel }): string {
  return `${l.confirmed ? "Confirmed by members" : "Members say"}: full-time ${memberRole(fn, l)}`;
}

/**
 * What a line may say about nobody leading `fn` there. Never "no Sales leader" unless a team page
 * said so: "No fractional Sales leader on Merlin. Their team page is not checked yet" or
 * "No Sales leader on their team page (checked Nov 2026)". Null when someone leads it.
 */
export function noLeaderWords(fn: string, k: FnKnow): string | null {
  if (k.s === "unknown") return `No fractional ${fn} leader on Merlin. Their team page is not checked yet`;
  if (k.s === "none") return `No ${fn} leader on their team page (checked ${monthYear(k.teamAt)})`;
  return null;
}
/** A full-time leader in place, in words: "FT Sales Leader since 2024", "Members say: full-time CRO". Null otherwise. */
export function fullTimeWords(fn: string, k: FnKnow): string | null {
  if (k.s !== "full-time") return null;
  return k.how === "members" ? membersSayWords(fn, k) : ledFullTimeWords(fn, k);
}
