/**
 * The weekly scan of open fractional GTM roles, and the weekly digest email.
 * Shared shapes for lib/scan/collect.ts (find the roles), lib/table.ts (store them, open and
 * close them with dates) and lib/digest.ts (write the email). No Node imports.
 */
import type { OppKind, PosterKind } from "./oppKind";

/** One open fractional GTM role found on a job board. */
export interface ScanRole {
  /** Stable key for the posting: company and title, lowercased and squeezed. The same role on two boards shares it. */
  key: string;
  company: string;
  /** The company's website domain when the posting gives one. */
  domain: string | null;
  /** Role title as posted. */
  title: string;
  /** One of FUNCTIONS (lib/tableFields.ts), or null when unclear. */
  function: string | null;
  /** One of ENGAGEMENT_TYPES ("Fractional", "Interim", "Advisory", "Project"), or null. */
  type: string | null;
  /** The link to show: of every listing of this role, the company's own site or ATS first (bestPosting in lib/scan/clean.ts). */
  url: string;
  /** Every posting link this role was found under, `url` included, when there is more than one (the same role on two boards). */
  urls?: string[];
  /** Board or source name. */
  source: string;
  /** Every source that gave it, `source` included, when there is more than one. On the server only: no page or answer names them. */
  sources?: string[];
  /** An older posting found by a first or late look back: listed like any open role, never announced as new. */
  backlog?: true;
  /**
   * It has no link to show (`url` is empty): where it was found. On the server only. It tells copies of one role apart; it is
   * never shown, named, opened or read (lib/noLink.ts).
   */
  hiddenUrl?: string;
  /** With `hiddenUrl` and no link: when its supplier last said it is open. */
  confirmedAt?: string;
  /** ISO date the posting went up, when known. */
  postedAt: string | null;
  /** Rate as posted ("$150/hr", "$8k/mo"), when stated. */
  rate: string | null;
  hoursPerWeek: number | null;
  /** The posting gives a range of hours or leaves them open: no single number is on file for it. */
  hoursOpen?: true;
  /**
   * What kind of opportunity the posting is and who posted it (lib/oppKind.ts), from its own words
   * and the poster, with why. Absent on a result from before kinds: it reads as direct, and the
   * poster's kind is worked out again when the role is read.
   */
  kind?: OppKind;
  poster?: PosterKind;
  kindWhy?: string;
}

export interface ScanSourceResult {
  source: string;
  fetched: number;
  matched: number;
  error?: string;
  /** No postings, and every feed behind it answered properly: none are up. */
  empty?: true;
}

/** A listing a board answered with, left out because the work is not fractional, interim, freelance or contract. */
export interface ScanScreenedOut {
  key: string;
  url: string;
  source: string;
}

export interface ScanCollectResult {
  roles: ScanRole[];
  sources: ScanSourceResult[];
  /**
   * Listings left out because the work is not fractional. A role the scan added earlier that one
   * of these matches is removed (it was let in by an older, looser screen). Optional: a result
   * without it removes nothing.
   */
  screenedOut?: ScanScreenedOut[];
  /**
   * Links still listed that do not come in as new: posted too long ago on a board of fractional work, or
   * left out only for the company's name. A role already followed under one of them is still up: it stays
   * open, and comes back.
   */
  stillUp?: string[];
  /**
   * Roles left out because the listing may not name the company ("Healthcare Startup", or a board that hides its link).
   * One whose name is that of a company on file with a website is taken as that company's; any other makes no row.
   */
  unsure?: ScanRole[];
}

/** A source the run did not read, or that keeps giving far less than it does (applyScan). */
export interface ScanSourceNote {
  source: string;
  what: "failed" | "low";
  why: string;
  /** When it last gave postings. Null: never. */
  worked: string | null;
}

/** What applying a scan changed. */
export interface ScanApplyResult {
  at: string;
  opened: number;
  stillOpen: number;
  closed: number;
  reopened: number;
  companiesAdded: number;
  /** Roles a fractional firm, agency or marketplace posted (lib/firms.ts): stored under the poster with their kind (lib/oppKind.ts), never counted as a company hiring. */
  firms?: number;
  /** New roles left for a later run because this one had already opened its limit. */
  overCap?: number;
  /** Unlocks paid back: on a role that had closed (made after it was last seen listed), and every one on a removed role. */
  refunded?: number;
  /**
   * Roles the scan had added that a board still lists but that are not fractional work by the
   * current screen. They are taken off the table (not closed), and their unlocks paid back.
   */
  removed?: number;
  /** Of `removed`, open roles taken off because they are outside GTM and below Director (lib/seniority.ts). */
  removedBelowBar?: number;
  /** New roles left out because they are outside GTM and below Director (lib/seniority.ts). */
  belowBar?: number;
  /** Open roles merged into another listing of the same role (lib/scan/clean.ts sameRoleTitle), and credits paid back for a role bought twice. */
  merged?: number;
  mergeRefunds?: number;
  /** Open roles the posting check after the scan closed (every posting clearly closed). Set by runScan. */
  postingClosed?: number;
  /** The sources that failed, or came up short for the second run in a row. */
  notes?: ScanSourceNote[];
}

/** What the posting check after a scan did (checkOpenPostings in lib/table.ts). */
export interface PostingCheckResult {
  /** Open roles whose postings were fetched, and how many fetches that took. */
  roles: number;
  fetches: number;
  /** Roles closed because every posting of theirs was clearly closed. */
  closed: number;
  /** Unlocks paid back on those roles. */
  refunded: number;
  /** Set when too much of the run looked closed at once: how many roles were left open for another day's look. */
  held?: number;
}

/** Everything one member's weekly email needs. No other member's data. */
export interface DigestData {
  name: string;
  email: string;
  /** The member's GTM function, or null. */
  function: string | null;
  /** Open roles first seen in the last 7 days: all functions, the member's function, and how many of those sit at a hidden company. */
  newRoles: number;
  newRolesMine: number;
  newRolesMineHidden: number;
  /** Functions with new roles this week, most first. */
  byFunction: { function: string; n: number }[];
  /** Open roles that closed in the last 7 days. */
  closedRoles: number;
  /** Facts still missing on the member's own seats (each earns 1 credit). */
  seatFactsMissing: number;
  credits: number;
  /**
   * The member's saved searches (set up through the Claude connector) with new roles this week:
   * the search's name and how many of this week's new roles match it. Only searches with a match.
   */
  alerts?: { name: string; n: number }[];
  appUrl: string;
  unsubscribeUrl: string;
  /** Notifications in the app, signed in (lib/emailIn.ts): the footer's link. */
  settingsUrl?: string;
  /** Your seats, signed in: the "still missing on your seats" line's link. */
  seatsUrl?: string;
  /** Your credits, signed in: the low-credits line's link. */
  creditsUrl?: string;
  /**
   * How a locked company opens for the member, so the email says it as their plan does: "pro"
   * (Trial and Pro: the first company each day free, and any Crystal Ball company free), "free" (the
   * Free plan: 3 credits), "day" (billing off: the first company each day free, then 3 credits).
   * Absent: 3 credits.
   */
  unlock?: "pro" | "free" | "day";
  /**
   * The member has agent access (the trial, Pro and Close; never Free): each listed role and hire gets
   * "Ask Claude · Ask ChatGPT" links with a question about it (lib/agentAsk.ts). Absent: no links.
   */
  ask?: boolean;
  /**
   * The member's map this week (lib/grow.ts mapCountsOf, the same counts as Home's tile): fractionals they know
   * on Merlin, warm paths (and by layer: lib/paths/layers.ts), and what is new in the last 7 days, with My Network's link (signed in). Absent when
   * nothing on the map is new this week: the email then has no map line.
   */
  map?: { fractionals: number; paths: number; known?: number; linked?: number; sight?: number; held?: number; newWeek: number; newFr: number; url: string };
  /**
   * The list the headline counts, in the app: Hiring now in the member's function with the
   * profile off, newest first (every function when the headline counts every new role).
   */
  rolesUrl?: string;
  /** Up to 5 of the roles the headline counts, newest first, in free facts only (DigestRole). */
  roles?: DigestRole[];
  /**
   * The member's saved views that follow hires ("Recently hired"), each with the companies that
   * newly match it this week: a matching seat added to the table since their last email (at most a
   * week). Only views with a match. Never a seat holder's name.
   */
  hires?: DigestHires[];
}

/** One saved view that follows hires, and what newly matches it. Free facts only. */
export interface DigestHires {
  /** The view's name, as the member saved it. */
  name: string;
  /** Companies that newly match. */
  n: number;
  /** The functions the view follows (empty: any function). */
  functions: string[];
  /** The view narrows to the member's Ideal Fractional Profile ("in your profile"). */
  inProfile: boolean;
  /** The saved view in the app (the button). */
  url: string;
  /** Up to 5, the most recent hire first. */
  rows: DigestHireRow[];
}

/** One company that newly matches: its name only when it isn't locked for the member, the hire's function and start month. */
export interface DigestHireRow {
  /** Null while the company is locked (it has an open role the member hasn't unlocked). */
  company: string | null;
  function: string | null;
  /** "2026-03", or a year alone. */
  start: string | null;
  /** The company's record in the app, over the saved view. */
  url: string;
}

/** One new open role in the weekly email: free facts only, never the company or a locked fact. */
export interface DigestRole {
  /** The open role's title (free while it is open), with the company's name and site taken out. */
  title: string;
  function: string | null;
  /** "through a recruiter, for a client" (lib/oppKind.ts throughWords): the lister's own industry, size and region are then left out. */
  through?: string;
  industry: string | null;
  employees: string | null;
  /** The HQ's region and country ("Texas, US"), never the city. Null when not on file. */
  region: string | null;
  /** The ISO day Merlin first saw it listed. */
  listed: string | null;
  /** The ISO day the job board says it was posted, when the board gave one. */
  posted?: string | null;
  /** Its company's record in the app, over the list the headline counts. */
  url: string;
}
