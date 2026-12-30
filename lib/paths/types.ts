/**
 * Smart ways in (lib/paths): the member's best ways into a company through people they already know,
 * found across their own LinkedIn connections (the Connections.csv they upload), their own Google
 * network (lib/google) and the Revenue Nomad members they have messaged, paired with what Merlin
 * knows about seats, leaders and members.
 *
 * Pure: no I/O, relative imports only, so the server, the app and the checks all read it.
 *
 * What is kept (State.paths[memberId]), and nothing else:
 *  - the member's LinkedIn connections as they uploaded them: name, company, position, the day
 *    they connected, the profile's address and the email when LinkedIn gave one;
 *  - the member's own contacts CSV, only the columns they picked: name, company, title, email
 *    (lib/paths/csv.ts parseContacts; the browser sends only those columns);
 *  - the people they marked "Not a relationship" (their own keys, nothing else);
 *  - when they uploaded a file (the last few times, for the daily limit).
 *
 * Each source works on its own (the owner's decision): the LinkedIn file and the CSV need no Google,
 * and Google needs neither. Together they merge into one list of people the member knows.
 * Everything else (the matches, the paths, the counts) is worked out when it is asked for and never
 * stored, so deleting the import deletes all of it. It is the member's alone, at the same level as
 * their Google network: never shown to another member or an admin, never in the export, never used
 * for anyone else's results, and never sent through the connector by name.
 */
import type { FitBand } from "../idealClient";
import type { PeopleCount, WarmCount } from "../countRules";
import { introsAt } from "./tieWords";
import { LINKEDIN } from "../externalSteps";
import type { NetSource, Warmth } from "../google/types";
import type { IntroPlanView } from "./intro";
import type { OddsBand, PathBand, PathLevel, RouteType, WayBand, Zone } from "./rank";
import type { ExportStore } from "../linkedin/types";
import type { TieLabel } from "./tieLabel";
import { canIntroduce, catchUpRoute, helloRoute, metFirst, thereNow } from "./ties";

/* ---------- what is kept ---------- */

/**
 * One LinkedIn connection as kept: f first name, l last name, c company, p position, d the day
 * connected (YYYY-MM-DD), u the profile's slug (linkedin.com/in/<u>), e an email. Short keys: a
 * member can have 30,000 of these.
 */
export interface LinkedInRow {
  f: string;
  l: string;
  c?: string;
  p?: string;
  d?: string;
  u?: string;
  e?: string;
}

export interface LinkedInStore {
  /** When the file was read (ISO). */
  at: string;
  rows: LinkedInRow[];
  /** Rows the file had that were not kept (no name, a duplicate, over the limit). A count only. */
  skipped: number;
  /** The file has names and profile links only (LinkedIn's files from December 2026: no company, title or email). */
  namesOnly?: true;
  /**
   * Connections whose company changed between two of the member's own files (lib/radar/wave1.ts movedBetween): a one-way
   * key, the new company and title. Theirs alone, deleted with the file.
   */
  moved?: import("../radar/wave1").MovedRow[];
}

/**
 * One row of the member's own contacts CSV as kept: n name, c company, t title, e email. Only the
 * columns the member picked; every other column of their file never reaches Merlin.
 */
export interface ContactRow {
  n: string;
  c?: string;
  t?: string;
  e?: string;
}

export interface ContactsStore {
  /** When the file was read (ISO). */
  at: string;
  rows: ContactRow[];
  /** Rows not kept (no name, a duplicate, over the limit). A count only. */
  skipped: number;
}

export interface MemberPaths {
  linkedin?: LinkedInStore;
  /** The member's own contacts CSV (any list with a name and a company). */
  csv?: ContactsStore;
  /** People the member said are "Not a relationship": their own keys (KnownPersonView.key), at most AWAY_MAX. */
  away?: string[];
  /** Contacts from these files the member said are, or are not, a fractional on a seat (lib/paths/same.ts), at most SAME_MAX. */
  same?: SameSaid[];
  /** When the member uploaded a file (ISO), the last IMPORTS_DAILY: the daily limit. Not derived from any file. */
  imports?: string[];
  /** Suggested additions (lib/paths/suggest.ts, RN_SUGGEST): the member's "no" and "added" keys, one-way hashes, never a name. */
  suggest?: { skip: string[]; added: string[] };
  /** Their LinkedIn data export (lib/linkedin): only the derived parts of each use they ticked. */
  lix?: ExportStore;
}

/** The member's answer to "Is this your contact?" (lib/paths/same.ts): the seat, the name it was asked about, and which of their own contacts. Theirs alone. */
export interface SameSaid {
  /** Internal seat id. */
  seat: string;
  /** The name both had, as names are matched. */
  n: string;
  /** The member's own contact keys: "g:" from Google, "l:" LinkedIn, "c:" their contacts file. */
  keys: string[];
  yes: boolean;
  at: string;
}
export const SAME_MAX = 500;
/** One question for the page: a fractional on a seat, and the member's own contacts with the same name. */
export interface SameAsk {
  /** Public seat ids of theirs the member can see. */
  seats: string[];
  name: string;
  options: { token: string; email: string | null; line: string }[];
}

/** State.paths: member id -> what they uploaded. Nobody else's answer ever reads another member's entry. */
export type PathsState = Record<string, MemberPaths>;

/* ---------- limits ---------- */

/** LinkedIn's own cap on connections. */
export const ROWS_MAX = 30_000;
/** The file, as uploaded. A full 30,000-row export is about 4 MB. */
export const FILE_MAX_BYTES = 8 * 1024 * 1024;
/** Uploads a member can make in any rolling 24 hours (the LinkedIn file and a CSV together). */
export const IMPORTS_DAILY = 3;
/** People a member can set aside as "Not a relationship". */
export const AWAY_MAX = 2000;
/** Targets "Your hidden paths" lists. */
export const TARGETS_MAX = 20;
/** Paths a company's record shows. */
export const COMPANY_PATHS_MAX = 8;

/* ---------- what the app gets ---------- */

/** Where Merlin knows the person from: the member's own LinkedIn file, their own Google network, a member they messaged, their own contacts CSV. */
export type PathSource = "linkedin" | "google" | "messages" | "csv";

/**
 * The owner's default (2026-11, changeable): what comes from the member's own files (their LinkedIn
 * connections file or a contacts CSV) never says WHICH locked company it matched. At a company still
 * locked for them, a match from a file shows as a count only ("You know someone at 4 locked
 * companies. Open them to see who."); the company and the person are named once they open it.
 * Google's network names the companies it reads from the member's own mail and calendar, as before.
 */
export const fromFile = (src: readonly PathSource[]) => src.includes("linkedin") || src.includes("csv");
/**
 * The switch for that default: RN_LOCKED_MATCHES=show brings back the earlier behaviour (a locked
 * company's ways in from the files shown by its facts and id). Anything else, or unset, is counts only.
 */
export const lockedMatchesHidden = () => (typeof process !== "undefined" ? process.env.RN_LOCKED_MATCHES ?? "" : "").trim().toLowerCase() !== "show";
/** Why a warm path opens a company (lib/paths/opens.ts): someone the member knows is there, or a fractional they are connected with held a seat there. */
export type WarmOpenWhy = "know" | "fellow";
/** The line on a company only a warm path opened. */
export const WARM_OPEN_WORDS: Record<WarmOpenWhy, string> = { know: "Open because you know someone here", fellow: "Open because a fractional you know worked here" };
/**
 * The payoff before the work, on Free (the owner's decision, 2026-12-10: a warm path opens the company). Said on Warm
 * Paths and at each prompt that brings a path in. Each line is true by the rule in lib/paths/opens.ts.
 */
export const WARM_OPENS = {
  /** Warm Paths and My Network, on Free. */
  line: "A company opens free when you know someone there.",
  /** The connections file and the contacts file. */
  file: "Upload your connections. Every company where Merlin has someone you know on record opens, free.",
  /** Connect Google. */
  google: "Connect Google. Every company where you know someone opens, free.",
  /** Invite a fractional. */
  invite: "Invite a fractional you know. When they join, every company they worked with opens for you, free.",
} as const;
/** Why the ways in that wait at locked companies did not open them: the limit, said where it applies. */
export const LOCKED_WAYS_WHY = "A company opens free when someone you know is on Merlin's record there. These don't have that yet, so they stay locked.";
/** The count line for matches held back at locked companies, or null for none. */
export const lockedKnowWords = (n: number) => (n > 0 ? `You have a contact or connection at ${n} locked ${n === 1 ? "company" : "companies"}. Open ${n === 1 ? "it" : "them"} to see who.` : null);
/** The same for ways in held back at locked companies. */
/**
 * Warm paths' counts, all in one unit: companies in the ranked list the page holds (the best
 * WARM_MAX of `total` companies that fit, lib/paths/ways.ts warmOf). The quadrants sum to `all`,
 * and each filter counts what picking it lists. `capped`: more companies fit than the list holds,
 * and the page says how many.
 */
export function warmCounts(rows: readonly (Pick<WarmRow, "zone" | "ball" | "list" | "hiringNow" | "src"> & { way?: WayBand | null; wayType?: RouteType | null })[], total: number) {
  const zones: Record<Zone, number> = { go: 0, find: 0, warm: 0, watch: 0 };
  const lists = new Map<string, number>();
  let ball = 0;
  let hiring = 0;
  let fellow = 0;
  /** Companies whose best way in is a Warm intro (someone in between to introduce them): the band filter, never a percentage. */
  let warmIntro = 0;
  for (const r of rows) {
    zones[r.zone]++;
    if (r.ball) ball++;
    if (r.hiringNow) hiring++;
    if (r.src === "fellow") fellow++;
    if ((r.wayType ?? r.way) === "Warm intro") warmIntro++;
    if (r.list) lists.set(r.list, (lists.get(r.list) ?? 0) + 1);
  }
  return { all: rows.length, zones, total: Math.max(total, rows.length), capped: total > rows.length, ball, hiring, fellow, warmIntro, lists };
}

/** How many locked companies with a held way in Warm Paths names (WarmView.lockedAt). */
export const LOCKED_AT_MAX = 25;
export const lockedWaysWords = (n: number, touch?: number) => (n > 0 ? `${introsAt({ n, touch }, "", "locked ")}. Unlock ${n === 1 ? "it" : "one"} to see who.` : null);

/**
 * The kinds of way in, strongest first.
 *  1st degree, someone you know:
 *   leads    is a leader at the company now (their title reads like one who hires or signs);
 *   hired    hired (or managed) a fractional there, as Merlin has them on a seat;
 *   seat     holds, or held, a fractional seat there;
 *   works    works there now.
 *  2nd degree, someone you know who knows someone there:
 *   overlap  held a seat at another company at the same time as someone who holds or held one here;
 *   colleague works now where someone who holds or held a seat here also holds one now;
 *   prevco   works now where someone who holds or held a seat here (or one of its leaders) worked before;
 *   client   a member in the Fractionals directory who serves the company, and you both worked with one client.
 */
export type PathKind = "leads" | "hired" | "seat" | "works" | "overlap" | "colleague" | "prevco" | "client";
export const FIRST_DEGREE: readonly PathKind[] = ["leads", "hired", "seat", "works"];

/** The person the path goes through, as the member's own list has them. */
export interface PathVia {
  /** The member's own key for this person (their contact's), for "Why Jake" (PathsView.people); null through the Fractionals directory. */
  key: string | null;
  name: string;
  first: string;
  title: string | null;
  src: PathSource[];
  /** Their warmth from the member's own Google network or messages; null for a LinkedIn connection alone. */
  warmth: Warmth | null;
  /** Why, in words: "4 meetings, last in March", "LinkedIn connection since 2021". */
  why: string;
  email: string | null;
  /** Their LinkedIn profile (the address the member's own file gave). */
  linkedin: string | null;
  /** A Revenue Nomad member: the note can go on Merlin. */
  member: boolean;
}

export interface PathView {
  /** Stable within one answer, for the page's keys. */
  key: string;
  kind: PathKind;
  degree: 1 | 2;
  /** 1 to 100: every 1st degree path scores above every 2nd degree one. */
  score: number;
  strength: "Strong" | "Good" | "Worth a try";
  /** The one plain sentence: "Dana Reyes (your LinkedIn connection) worked with Acme's fractional RevOps lead at Brightloop in 2023." */
  line: string;
  /** The next action: "Ask Dana for an intro." */
  action: string;
  via: PathVia;
  /** A note in the member's own voice, to send themselves. */
  note: { subject: string; body: string };
}

/** One company the member has a way into, for "Your hidden paths". */
export interface TargetView {
  /** The company's public id. */
  id: string;
  /** Its name, when the member can see it; null for a company still locked for them. */
  name: string | null;
  /** Its free facts: "SaaS · 51–200". */
  facts: string;
  /** In their Crystal Ball, and the saved view it matches (its name), when it does. */
  ball: boolean;
  view: string | null;
  best: PathView;
  /** Ways in there, the best included. */
  count: number;
  /** How many of them go through someone the member knows directly. */
  first: number;
  /** Of `count`, everyone but a connection never in touch (tieWords.ts). */
  ask?: number;
}

export interface LinkedInInfo {
  at: string;
  /** Connections kept, and how many work at a company on Merlin. */
  rows: number;
  matched: number;
  skipped: number;
  /** The file has names and profile links only (LinkedIn's files from December 2026). The LinkedIn file only. */
  namesOnly?: boolean;
  /** Connections placed by their profile link alone (the same profile as a person on file or a member). A count only. The LinkedIn file only. */
  byLink?: number;
}

export interface PathsView {
  on: true;
  linkedin: LinkedInInfo | null;
  /** The member's own contacts CSV, when they added one: the same counts as the LinkedIn file. */
  csv: LinkedInInfo | null;
  /** Google is a source on this Merlin (RN_GOOGLE): it can be connected. The LinkedIn file and a CSV work either way. */
  googleOn: boolean;
  /** Uploads left in the rolling day. */
  importsLeft: number;
  /** The best targets first (Crystal Ball and saved views), at most TARGETS_MAX. */
  targets: TargetView[];
  /** Public company id -> ways in there, every company with one, and how many are 1st degree. */
  /** `ask`: of n, everyone but a connection never in touch. `know`: of the 1st degree ones, those the member has been in touch with (tieWords.ts). */
  counts: Record<string, { n: number; first: number; ask?: number; know?: number }>;
  /**
   * The people the member knows who can introduce them to companies in their own list (Crystal
   * Ball, saved views, their profile), strongest first, with the specific ask (lib/paths/intro.ts).
   */
  people: IntroPlanView[];
  /** Locked companies where ways in from the member's own files are held back until they open them (fromFile): a count only, never which. */
  lockedWays: number;
  /** Of them, where it is through someone the member has been in touch with (tieWords.ts). */
  lockedTouch?: number;
  /** Companies where someone the member knows works today, open and locked together: "You know people at 3 companies." A count only. */
  knowAt?: number;
  /** Of knowAt, where it is someone they have been in touch with (tieWords.ts tiesAt). */
  knowTouch?: number;
  /** People you know, the one count (lib/countRules.ts PeopleCount): the same as KnownView.count. */
  known?: PeopleCount;
  /** Warm paths, the one number with its layers (lib/paths/layers.ts): the same as the map, Home's tile and the weekly email. */
  warm?: WarmLayerCounts;
  /** Companies to go after now, the number Warm paths' page says (RN_WARM2, lib/paths/warm2.ts w2Now). Left out while it is off. */
  now?: number;
}
export type PathsAnswer = PathsView | { on: false };

/**
 * GET /api/paths?known=1: everyone the member knows at a company on Merlin, from each of their own
 * sources, merged into one entry a person (the People page's "People I know" and the person bubble's
 * "How you know them"). The member's own words only: the name, title and email are what their own
 * file, contacts or messages say. Merlin's own records keep their locks: `record` only says which
 * record on file is this person (matched precisely, lib/paths/find.ts leadersOfContact), never what
 * that record holds.
 */
export interface KnownPersonView {
  /** The member's own key for this person (stable across reads). */
  key: string;
  name: string;
  title: string | null;
  /** The company on Merlin they are at (its public id), or null for a member at no company on file. */
  company: string | null;
  src: PathSource[];
  /** How warm, from Google or messages on Merlin; null for a file alone. */
  warmth: Warmth | null;
  /** Why, in words: "4 meetings, last in March", "LinkedIn connection since 2021", "In your contacts file". */
  why: string;
  /** The last meeting, email or message (YYYY-MM-DD), when Merlin saw one. Never what was said. */
  last: string | null;
  /** "Meeting", "Email", "Message" for the last touch, or null. */
  lastKind: "Meeting" | "Email" | "Message" | null;
  /** How the member's tie with them reads (lib/paths/tieLabel.ts): Strong, Warm, Established, Dormant or Connected. */
  tie?: TieLabel;
  /** The one line behind it: "3 LinkedIn messages, last October 2020". */
  tieLine?: string | null;
  /** Their email and public profile as the member's own file gave them, or null. */
  email: string | null;
  profile: string | null;
  /** The person record on Merlin this is (PersonRec.id), when one matches precisely. */
  record: string | null;
  /** A Revenue Nomad member (their public member id), for their Fractionals card. */
  member: string | null;
  /** The member said "Not a relationship": kept out of ways in, listed under Set aside. */
  away: boolean;
  /** Seats (public ids) the member's own contact matched as their holder ("You know this person"), at companies they can see. */
  seats?: string[];
  /** The member said this contact is the fractional on those seats ("Yes, that's them"). */
  said?: true;
  /** Which of the member's Google sources they came from (Contacts, Gmail, Calendar), for the exact source line. */
  gsrc?: NetSource[];
  /** The day they connected on LinkedIn (YYYY-MM-DD), from the member's own connections file. */
  connected?: string | null;
  /** The first email or meeting day in the member's own Google metadata (YYYY-MM-DD), and which. Never what was written. */
  first?: string | null;
  firstKind?: "Meeting" | "Email" | null;
  /**
   * Where each of them was at the earliest dated tie (`at`): the member's own seat that covers that month, and the contact's
   * company from the member's Google metadata at that time (the same address, dated on both sides). Only companies the
   * member can see, and only when the dates overlap: a warm note's gentle "I think I was at X then" (lib/warmNote.ts).
   */
  then?: { at: string; me: string | null; them: string | null } | null;
  /** Where their email came from, among the member's own sources: a file, Google contacts, Gmail, Calendar or Merlin. */
  emailFrom?: "linkedin" | "csv" | "contacts" | "gmail" | "calendar" | "messages" | null;
}

export interface KnownView {
  people: KnownPersonView[];
  /**
   * Locked companies with a way in through someone from the member's own files (fromFile): a count only, never which.
   * The same count as Warm Paths and the import's answer (PathsView.lockedWays, WarmView.lockedWays): one number for
   * the member's warm paths on every screen (features audit F26). They show once opened.
   */
  locked: number;
  /** People from the member's own files who work at those locked companies: counted with `people` as people they know, never listed. */
  lockedPeople?: number;
  /** One sentence on the member's recent work, from their own Evidence Bank (lib/warmNote.ts recentWorkLine), for a warm note. */
  recent?: string | null;
  /**
   * People the member knows only as the fractional who held a seat (KnownPersonView.seats), at no company of their own:
   * listed apart from `people` (they don't work there), for the seat holder's card. The member's own, like `people`.
   */
  holders?: KnownPersonView[];
  /** LinkedIn invitations nobody has answered: no tie, never in `people` or a count. Said as a plain fact on the person record it is. */
  invited?: { record: string; fact: string }[];
  /** "Is this your contact?" (lib/paths/same.ts): fractionals whose name one of the member's own contacts has, waiting for a yes or no. */
  asks?: SameAsk[];
  /** What each source brought, as counts. */
  sources: { google: boolean; linkedin: number | null; csv: number | null; messages: number };
  /**
   * People you know, the one count every screen shows (lib/countRules.ts PeopleCount, worked out over everyone, never
   * only the KNOWN_MAX listed here): Home, the nav, My Network, Warm Paths, Settings and the connector.
   */
  count?: PeopleCount;
}

/** GET /api/paths?company=: one company's ways in, best first. */
export interface CompanyPathsView {
  id: string;
  paths: PathView[];
}

/* ---------- warm paths, one number with three layers (rel20, lib/paths/layers.ts) ---------- */

/**
 * The layers of a warm path, strongest first in rank (2, then 1, then 3):
 *   1 You know them         someone from any of the member's own sources is there, led it, hired for it or held a seat
 *   2 Connected on Merlin   that person is a member and both sides are linked (in both contacts, joined from an invite, referral partner)
 *   3 Their line of sight   a fractional the member is connected with can reach someone there (they turned it on). Never who.
 */
export type WarmLayer = 1 | 2 | 3;
export const LAYER_WORDS: Record<WarmLayer, string> = { 1: "Through your contacts", 2: "Connected on Merlin", 3: "Their line of sight" };

/**
 * Warm paths, the one number (the map, Home's tile, the weekly email, the bell, Ways in): companies with a warm way in,
 * each counted once at its strongest layer. `held`: companies still locked whose ways in from the member's own files wait
 * until they open them (fromFile), counted with layer 1 and never listed.
 */
export interface WarmLayerCounts {
  paths: number;
  known: number;
  linked: number;
  sight: number;
  held: number;
  /** Of `paths`, companies reached through someone the member has been in touch with, or a fractional connected with them (tieWords.ts). */
  touch?: number;
}
export const NO_LAYERS: WarmLayerCounts = { paths: 0, known: 0, linked: 0, sight: 0, held: 0 };

/**
 * The sidebar's Warm Paths count (rel21): the same one number, from GET /api/paths' `warm` (lib/paths/layers.ts
 * warmLayersOf). Null until it is here, or while ways in are off: no badge rather than a different number.
 */
export const warmPathsTotal = (v: { warm?: WarmLayerCounts; now?: number } | null | undefined): number | null => v?.now ?? (v?.warm ? v.warm.paths : null);

/** The member's own setting: off until they turn it on (Settings, Privacy). */
export const SIGHT_SETTING = "Let fractionals I'm connected with see where I can help. They never see who I know.";

/**
 * GET /api/paths?layers=<public id>: one company's warm path in layers. Layer 2 names the fractionals the member is
 * connected with (as members see each other's names); layer 3 says only that a connected fractional can reach someone
 * there, never who.
 */
export interface CompanyLayerView {
  id: string;
  /** The company's strongest layer, or null with no warm path. */
  layer: WarmLayer | null;
  /** People the member knows there, from their own sources: a count (the Ways in tab lists them). */
  know: number;
  links: { id: string; name: string; first: string; why: string }[];
  sight: { id: string; first: string }[];
}

/* ---------- words the app shares ---------- */

/** "You have 2 LinkedIn connections there." The ones the member has not been in touch with. Null with none. */
export const untouchedWords = (n: number): string | null => (n > 0 ? `You have ${n} LinkedIn ${n === 1 ? "connection" : "connections"} there.` : null);
/** "2 connections": a count with LinkedIn connections never in touch in it never says "people you know" (Crystal Ball's chip, Smart ways in). */
export const waysInWords = (n: number) => `${n} ${n === 1 ? "connection" : "connections"}`;
/** "2 people to ask": only of ways through someone the member has been in touch with (lib/paths/ways.ts waysTally `known`). */
export const waysWords = (n: number) => `${n} ${n === 1 ? "person" : "people"} to ask`;

/**
 * What Merlin says after a names-only Connections.csv goes in (signed-in pages only; the public
 * data page never names LinkedIn). `n`: how many Merlin placed by profile link, the member's own
 * count. `google`: Google can be connected on this Merlin.
 */
export const namesOnlyWords = (n: number, google: boolean) =>
  `This file has names and profile links only. ${NEWER_LI} Merlin matched ${n ? n.toLocaleString("en-US") : "none"} by profile link. To find more people you know, add a contacts file (from Google Contacts, Outlook, your phone or a CRM)${google ? " or connect Google" : ""}.`;
/** The short version, where members bring the file in. */
export const namesOnlyShort = (google: boolean) =>
  `${NEWER_LI} Merlin matches them by profile link. A contacts file${google ? " or Google" : ""} finds more people you know.`;
/** What newer LinkedIn files hold, said once and the same everywhere (no month named: it dates fast). */
export const NEWER_LI = "Newer LinkedIn files have names and profile links only.";
/** After a good upload of the LinkedIn file: what is in, in one line. */
export const linkedInInWords = (info: Pick<LinkedInInfo, "rows" | "matched">) =>
  `Your LinkedIn file is in: ${info.rows.toLocaleString("en-US")} ${info.rows === 1 ? "person" : "people"}, ${info.matched.toLocaleString("en-US")} at companies on Merlin.`;
/** The same for a contacts file. */
export const contactsInWords = (info: Pick<LinkedInInfo, "rows" | "matched">) =>
  `Your contacts file is in: ${info.rows.toLocaleString("en-US")} ${info.rows === 1 ? "person" : "people"}, ${info.matched.toLocaleString("en-US")} at companies on Merlin.`;

/**
 * The steps to LinkedIn's own download (lib/externalSteps.ts: Me menu, Settings & Privacy, Data privacy,
 * Get a copy of your data). It takes about a day: LinkedIn emails when it is ready.
 */
export const EXPORT_STEPS = LINKEDIN.steps;
/** What LinkedIn's file has, said the same everywhere: names and profile links only (no emails, companies or titles since December 2026). */
export const LI_FILE_HAS = "Each connection's name, profile link and the date you connected";

/* ---------- Your way into a company (lib/paths/ways.ts, estimated by lib/paths/rank.ts, planned by lib/paths/plan.ts) ---------- */

/** One person on a route (or the member), as the member may see them. */
export interface RouteNode {
  role: "you" | "person" | "target";
  /** A name only where the member can see it, else what they are ("Their fractional Sales lead", "Their CFO", "This company"). */
  label: string;
  /** What they are to the route: "Peer on Merlin", "CFO · decides". */
  sub: string | null;
  initials: string;
  /** The name is behind a lock (the label says what they are instead). */
  locked?: boolean;
  /** The last node is the company itself (nobody who decides is on file, or nothing says the one before knows them). */
  company?: boolean;
  /** What they are at the company itself: they work there, hold a fractional seat there now, or held one. */
  at?: "works" | "holds" | "held";
  /** Their seat there has no dates on file (lib/seatNow.ts undatedSeat): `at` is "held", and they are never asked for an introduction (lib/paths/ties.ts peerNode). */
  undated?: true;
  /** The seat there by the title every page gives it ("Fractional CGO", lib/seatTitle.ts), when they hold or held one. */
  seat?: string;
  /** They hold a seat there now (or one with no dates), and the member has been in touch with them (lib/outreachStory.ts peerTieOf): "Catch up with", else "Say hello to". */
  met?: true;
}

/** One link between two nodes: its strength (0 to 1), its word and what it rests on ("6 messages on Merlin"). */
export interface RouteLink {
  /** Internal: the link's weight in words, for ordering and the map. Never shown as a relationship (see `rel`). */
  band: PathBand;
  /**
   * The relationship band the member may see, only where Merlin derives one (mail and calendar
   * recency, messages on Merlin: rank.ts relBandOf). Null otherwise: `words` say how the two are
   * connected instead ("A peer on Merlin", "From your LinkedIn since 2023, not met").
   */
  rel: PathBand | null;
  /** The two have never met: a note out of the blue (drawn as not connected, never as a relationship). */
  none?: boolean;
  /** Warm, known or cold (rank.ts levelOfEvidence): what this link rests on, in the three named levels. */
  level?: PathLevel;
  strength: number;
  words: string;
  /** The two know each other, on evidence (lib/paths/evidence.ts): without it no page says "knows" or "can introduce you" (lib/paths/ties.ts). */
  knows?: true;
  /** Where Merlin knows it from, in a few words: "Your Google contacts and calendar", "Seats on Merlin". */
  from?: string;
}

/** Where a way in comes from (its first link): the member's own sources, or what Merlin already holds. */
export type WaySource = "google" | "linkedin" | "csv" | "messages" | "fellow" | "seat" | "direct";
/** The words for each, as the Sources panel and a link's tag say them. */
export const WAY_SOURCE_WORDS: Record<WaySource, string> = {
  google: "Your Google contacts and calendar",
  linkedin: "Your LinkedIn connections and data export",
  csv: "Your CSV",
  messages: "Merlin messages",
  fellow: "Fellow fractionals on Merlin",
  seat: "Seats on Merlin",
  direct: "Merlin's company records",
};

/** How fresh a way in is: the newest dated thing it rests on. */
export interface Freshness {
  /** Fresh (30 days or less), Ageing (90 or less), Stale (older); null with nothing dated on file. */
  word: "Fresh" | "Ageing" | "Stale" | null;
  /** Days since the newest dated signal, or null. */
  days: number | null;
  /** "Newest signal: a meeting 12 days ago." */
  line: string;
}

/** A step's primary action, by what Merlin already has. Nothing is sent without the member's click. */
export type RouteAct =
  /** A member on Merlin: Message (the conversation when there is one). `member` is their public id. */
  | { kind: "message"; member: string; first: string; conversation: string | null }
  /** They hold or held a seat at the company and aren't on Merlin: Invite to connect (the seat's public id). */
  | { kind: "invite"; seat: string; first: string }
  /** Anyone else: the drafted note, opened in Gmail (or copied) by the member. */
  | { kind: "note"; first: string };

/** The drafted note for a step, in the member's voice. `email` only when the member already has it. */
export interface RouteNote {
  to: string;
  subject: string;
  body: string;
  email: string | null;
}

/** One step of a route, as the plan shows it. */
export interface RouteStepView {
  n: number;
  kind: "ask" | "wait" | "meet";
  /** "Your move" or "Waiting on Casey". */
  who: string;
  title: string;
  detail: string;
  /** The ask's drafted note (the ask step and a note straight to who decides). */
  note: RouteNote | null;
  /** The nudge, drafted for after No reply yet (a waiting step). */
  nudge: RouteNote | null;
  act: RouteAct | null;
  /** The buttons' words: the primary, the second ("No reply yet", "Edit the note") and the can't-help line. */
  primary: string;
  alt: string | null;
  cant: string | null;
}

export interface RouteView {
  /**
   * The member already wrote to the person this route starts with (their open deal there, lib/pipeline.ts): the next step is
   * the deal's follow-up, never a first note. `at` and `due` are days; `due` is null with no follow-up set.
   */
  wrote?: { at: string | null; due: string | null; /** They answered, or a meeting or proposal is under way. */ back?: true };
  /** Stable across answers (a hash of who it goes through): what a plan keeps. */
  id: string;
  /** "Casey's route", "Write to Rita". */
  short: string;
  /** "Go through Casey Morgan", "Write to Rita yourself". */
  title: string;
  /** The kind of way in: "A peer on Merlin", "A former client", "From your LinkedIn", "Write to them yourself". */
  kind: string;
  /** You, each person in between, the last person (or the company). */
  nodes: RouteNode[];
  links: RouteLink[];
  /** "You → Casey Morgan → Rita Vance, CFO". */
  chain: string;
  /** People between the member and the last person. */
  between: number;
  /** The last person decides on fractional hires there. */
  decides: boolean;
  /** The internal score, 5 to 85 in steps of 5: orders routes, never shown. */
  est: number;
  /** How warm this way in is, in words (never a percentage): orders and places. */
  way: WayBand;
  /** What kind of route it is (routeTypeOf): the label every surface shows. Direct connection or Direct outreach with nobody in between; Warm intro only with an introducer. */
  type: RouteType;
  /** The short why line. */
  why: string;
  /** What happens, numbered. */
  how: string[];
  steps: RouteStepView[];
  /** The decision card's line. */
  because: string;
  /** How fresh it is (the newest dated signal it rests on). */
  fresh?: Freshness;
  /** Where its first link comes from. */
  src?: WaySource;
  /** Warm, known or cold (rank.ts routeLevel): how well the member knows the first person. Routes come strongest first. */
  level?: PathLevel;
}

/** The member's plan at a company, as the page shows it. */
export interface PlanView {
  route: string;
  /** The route it is on (null when it isn't there any more: the people changed). */
  current: RouteView | null;
  step: number;
  steps: number;
  done: boolean;
  /** "Casey's route · chosen today". */
  decision: string;
  because: string;
  /** "Ana's route: good path, one more hand-off." Null without one. */
  planB: string | null;
  planBId: string | null;
  /** The nudge is due on this day (YYYY-MM-DD), after No reply yet. */
  nudge: string | null;
  nudgeDue: boolean;
  /** Plan B was picked after someone couldn't help: the words for the banner. */
  switchedWhy: string | null;
  /** What has happened, oldest first: { when: "Today", what: "Note sent to Casey" }. */
  log: { when: string; what: string }[];
}

/** GET /api/paths?way=<public id>: your way into one company. */
export interface WayInView {
  on: true;
  id: string;
  /** Null while the company is locked for the member: it is described by its facts and id. */
  name: string | null;
  locked: boolean;
  facts: string;
  /** "Rita Vance, CFO, decides", "Hired 2 fractionals before", the open role (ember, once). */
  decider: string | null;
  hired: string | null;
  openRole: string | null;
  /** Best first: the first is Merlin's recommendation. At most ROUTES_MAX. */
  routes: RouteView[];
  /** Weaker routes not shown. */
  hidden: number;
  plan: PlanView | null;
  explain: string;
  following: boolean;
  /** How many peers serve companies like this one (a count only). */
  peers: number;
  fn: string | null;
}

/** One company on the map. */
export interface GetInRow {
  id: string;
  name: string | null;
  facts: string;
  /** "In your Crystal Ball", "Saved view: SaaS 51-200", "Your profile". */
  tags: string[];
  fit: 1 | 2 | 3;
  odds: OddsBand;
  hiringNow: boolean;
  zone: Zone;
  /** The best route's internal score (orders and places, never shown), null with no route. */
  best: number | null;
  /** The best route's band in words, null with no route. */
  way: WayBand | null;
  /** The best route's type (RouteType), the label shown for it; null with no route. */
  wayType: RouteType | null;
  /** The best route's level (rank.ts routeLevel): warm, known or cold. Never called warm unless it is. */
  level?: PathLevel | null;
  /** The best route in a few words: "Through Casey Morgan, then Rita Vance". Null while the company is locked. */
  via: string | null;
  /** The best route's first link's relationship band (RouteLink.rel), for the phone's line: null where Merlin derives none. */
  band: PathBand | null;
  /** Where its dot goes, 0 to 100. */
  x: number;
  y: number;
  why: string | null;
  /** The member has a plan there. */
  plan: boolean;
  locked: boolean;
}

/** GET /api/paths?map=1: Where you can get in. */
export interface GetInView {
  on: true;
  fn: string | null;
  rows: GetInRow[];
  counts: Record<Zone, number>;
  total: number;
  ball: number;
  views: { name: string; n: number }[];
  profile: number;
  /** Locked companies whose ways in from the member's own files wait until they open them (fromFile): a count only. */
  lockedWays?: number;
  /** Of them, where it is through someone the member has been in touch with (tieWords.ts). */
  lockedTouch?: number;
  /** The zones over every company that fits (counts above are the dots on the map). */
  countsAll?: Record<Zone, number>;
  /** Warm paths, the one number with its layers (lib/paths/layers.ts): five counts, nothing else. */
  layers?: WarmLayerCounts;
}

/* ---------- Warm paths (the new look's map) ---------- */

/** How fresh a Warm paths row's best route is: GET ?warm=1 sends the word and the days, not the line (no page shows it there). */
export type WarmFresh = Omit<Freshness, "line"> & { line?: string };

/** One company on Warm paths: placed by how well it fits the member (up) and how strong their way in is (across). */
export interface WarmRow {
  id: string;
  /** Null while the company is locked for the member: said by its facts. */
  name: string | null;
  facts: string;
  locked: boolean;
  /**
   * The one fit (app/post/ui3/model.ts fitFor, lib/idealClient.ts practiceFit): criteria of the member's ideal client it
   * matches (`fit`, which in `fitWords`), out of every one the ideal client names (`fitOf`, 0 while nothing asked is on
   * file), its band, and the order every list sorts by (`fitOrder`, never shown). GET ?warm=1 leaves the band out (no page
   * reads it; app/api/paths/route.ts slimWarm).
   */
  fit: number;
  fitWords: string[];
  fitOf: number;
  /** The parts of the ideal client this company's record does not answer, named: neither a match nor a miss. */
  fitMissing?: string[];
  fitBand?: FitBand;
  fitOrder: number;
  odds: OddsBand;
  hiringNow: boolean;
  ball: boolean;
  /** The saved list it matches, if any. */
  list: string | null;
  /** The best route's internal score (orders and places, never shown), null with no route. */
  best: number | null;
  /** The best route's band in words, null with no route. */
  way: WayBand | null;
  /** The best route's type (RouteType), the label shown for it; null with no route. */
  wayType: RouteType | null;
  /** The best route's level (rank.ts routeLevel): warm, known or cold. Never called warm unless it is. */
  level?: PathLevel | null;
  /** The best route's first link's relationship band (RouteLink.rel: null where Merlin derives none), and where it comes from. */
  band: PathBand | null;
  src: WaySource | null;
  /** "Through Casey Morgan", "You know Rita Vance", "Through a fellow fractional" (locked). Null with no route. */
  via: string | null;
  /** The best route has nobody in between: the member writes to the last person themself (someone they know who decides, or a cold note). */
  direct: boolean;
  /** The person on the best route, for the People tab (null while locked or with no route). */
  person: { key: string; name: string; sub: string | null } | null;
  /** Every person on a route there the member can see, for the People tab. */
  people: { key: string; name: string; sub: string | null; band: PathBand | null }[];
  /** How fresh the best route is. */
  fresh: WarmFresh | null;
  zone: Zone;
  /** Where its mark goes, 0 to 100 each way (50 is the line). */
  x: number;
  y: number;
  /** On the map (the map shows a balanced few; the list shows them all). */
  onMap: boolean;
  plan: boolean;
  /** The order of the ranked list (1 is best). */
  rank: number;
  /**
   * The best route as text (routeTextOf), for a company the member can see: Warm Paths shows it before the drawing, and
   * Home says a path is ready only when there is one. Null while locked or with no route. Older servers leave it out.
   */
  route?: RouteText | null;
}

/** A route in words: who to go through, how the member knows them, and who decides there. */
export interface RouteText {
  /** The person to go through, or null with nobody in between (the member writes to who decides themself). */
  through: { label: string; sub: string | null; locked: boolean } | null;
  /** How the member knows the first person on it: the first link's words, its band where Merlin derives one, where it comes from. */
  how: { words: string; rel: PathBand | null; from: string | null };
  /** Who decides there, as the member may see them (a role while their name is locked; the company when nobody is on file). */
  decider: { label: string; sub: string | null; locked: boolean; company: boolean };
  /** Nobody in between and the member has never met them: a note out of the blue. */
  cold: boolean;
  /** The person to go through holds a seat there now: the member catches up with them, never asks for an introduction. */
  catchUp?: true;
  /** With `catchUp`: nothing says they are there now (a seat with no dates), so it reads "held a seat there". */
  past?: true;
  /** With `catchUp`: the member has been in touch with them ("Catch up with"), else "Say hello to" (lib/paths/ties.ts peerAct). */
  met?: true;
  /** The member already wrote to them (RouteView.wrote). */
  wrote?: RouteView["wrote"];
  /** The member is only connected with them on LinkedIn, never in touch: "Say hello to", never an intro ask (lib/paths/ties.ts helloRoute). */
  hello?: true;
  /** The evidence says that person can introduce the member to the next one (lib/paths/ties.ts canIntroduce). */
  intro?: true;
}

/** A route's text (RouteText) from the route itself: the same words whether Warm Paths has the drawing or only the list. */
export function routeTextOf(v: Pick<RouteView, "nodes" | "links" | "between" | "src" | "type" | "way" | "wrote">): RouteText | null {
  const last = v.nodes[v.nodes.length - 1];
  const l0 = v.links[0];
  if (!last || !l0 || v.nodes.length < 2) return null;
  const p1 = v.between > 0 ? v.nodes[1] : null;
  return {
    through: p1 ? { label: p1.label, sub: p1.sub, locked: !!p1.locked } : null,
    how: { words: l0.words, rel: l0.rel, from: l0.from ?? null },
    decider: { label: last.label, sub: last.sub, locked: !!last.locked, company: !!last.company },
    cold: v.between === 0 && (v.src === "direct" || !!l0.none),
    ...(catchUpRoute(v) ? { catchUp: true as const, ...(thereNow(v) ? {} : { past: true as const }), ...(metFirst(v) ? { met: true as const } : {}) } : {}),
    ...(v.wrote ? { wrote: v.wrote } : {}),
    ...(helloRoute(v) ? { hello: true as const } : {}),
    ...(canIntroduce(v) ? { intro: true as const } : {}),
  };
}

/** Where a quadrant line sits, from the companies on the page, and the words for it. */
export interface WarmLine {
  /** The value a company needs to be on the high side (fit of 5, or the way-in band's index), or null when it is the better half by rank. */
  at: number | null;
  /** "Fit 3 of 5 or more", "Good path or warmer", "The better fitting half". */
  words: string;
}

/** GET /api/paths?warm=1: Warm paths. */
export interface WarmView {
  on: true;
  fn: string | null;
  rows: WarmRow[];
  /** Warm paths, the one count every screen shows (lib/countRules.ts WarmCount), over every company, not only `rows`. */
  warmCount?: WarmCount;
  /** Companies in each quadrant: on the map, and in all. */
  counts: Record<Zone, number>;
  countsAll: Record<Zone, number>;
  total: number;
  lines: { fit: WarmLine; way: WarmLine };
  /** The warmest best route among them (internal score), or null with no route at all. */
  warmest: number | null;
  /** Its band in words, or null with no route at all. */
  warmestWay: WayBand | null;
  /** The warmest best route's type (RouteType), what the page says about it. Older servers leave it out. */
  warmestType?: RouteType | null;
  /** Ways in by where the best route comes from (a company counts once). */
  bySource: Partial<Record<WaySource, number>>;
  /** The member's own sources that are in: Google, the LinkedIn file, a CSV. */
  own: { google: boolean; linkedin: boolean; csv: boolean };
  /** Conversations on Merlin the member is in, and fellow fractionals in the directory: counts only. */
  conversations: number;
  directory: number;
  /** Locked companies whose ways in from the member's own files wait until opened: a count only. */
  lockedWays: number;
  /** Of them, where it is through someone the member has been in touch with (tieWords.ts). */
  lockedTouch?: number;
  /**
   * The public ids of the locked companies the warm-path count holds (WarmCount.locked: those held from the member's own
   * files first; at most LOCKED_AT_MAX), so the page can say which, the way a locked company is described
   * on the member's plan (its free facts on Free, never its name), and open them in one step. Never who the way in is.
   */
  lockedAt?: string[];
  /**
   * Every open company with a warm path (public ids), the companies WarmCount.open counts, never only the WARM_MAX rows:
   * Hiring now marks a role's company with it, so its warm-path mark agrees with Warm Paths and Home (outside test
   * 2026-12-12: no mark on a role at a company the member had a warm path into).
   */
  warmAt?: string[];
  /** The ideal client in words, for the first visit's line, or null. */
  icp: string | null;
  /** The saved lists and Crystal Ball, for the filters: how many companies each. */
  ball: number;
  lists: { name: string; n: number }[];
}

/* ---------- Suggested additions from your connections (RN_SUGGEST) ---------- */

/** One person from the member's own LinkedIn file or CSV who looks like a leader at a company with nobody like that on file. */
export interface SuggestRow {
  /** A one-way key of the row (never the name): what the member ticks. */
  key: string;
  name: string;
  title: string;
  /** The relationship it would be added with. */
  rel: "Decision maker";
  company: string;
  companyId: string;
  from: "linkedin" | "csv";
}
export interface SuggestView {
  on: boolean;
  rows: SuggestRow[];
  /** More that match at companies still locked for the member: a count only. */
  locked: number;
  /** Credits the member can still earn today (of EARN_CAP). */
  earnLeft: number;
}

/** One plan, for Home's move and the pipeline's route line (GET /api/paths?plans=1). */
export interface PlanLine {
  company: string;
  name: string | null;
  /** "Casey's route". */
  short: string;
  /** "via Casey → Rita". */
  via: string;
  step: number;
  steps: number;
  done: boolean;
  /** Home's move: "Check in with Casey", and its line. */
  move: string;
  line: string;
  nudgeDue: boolean;
  /** "Step 2 of 3 · waiting on Casey since Nov 22". */
  since: string;
  /** "Next: nudge Casey, Nov 26". */
  next: string;
  /** Each node after You: done, on now, or ahead, for the little progress line. */
  marks: ("done" | "now" | "next")[];
  /** The step the member is on, as the plan shows it (its note and buttons), for Home's move. */
  now: RouteStepView | null;
  updatedAt: string;
}

/** Routes a company's page shows, and the map's rows. */
export const ROUTES_MAX = 4;
export const GETIN_MAX = 60;

/*
 * What an upload added, in net-new people (tester report 2026-12-12): a file replaces the last one, so the same file
 * read twice adds nobody, and the toast says so instead of the file's whole count.
 */
const low = (v: string | undefined) => (v ?? "").trim().toLowerCase();
/** One LinkedIn connection's identity: the profile slug, else the email, else the name and company. */
export const connectionKey = (r: LinkedInRow) => (r.u ? `u:${low(r.u)}` : r.e ? `e:${low(r.e)}` : `n:${low(r.f)} ${low(r.l)}|${low(r.c)}`);
/** One CSV contact's identity: the email, else the name and company. */
export const contactKey = (r: ContactRow) => (r.e ? `e:${low(r.e)}` : `n:${low(r.n)}|${low(r.c)}`);
/** How many of `rows` were not in `before` (null: there was no earlier file, so every row is new). */
export function newCount<R>(rows: R[], before: R[] | null | undefined, key: (r: R) => string): number {
  if (!before?.length) return rows.length;
  const had = new Set(before.map(key));
  return rows.filter((r) => !had.has(key(r))).length;
}
/**
 * The upload's toast in net-new people: "Added 10 contacts.", "Added 3 new contacts. The other 7 were already here.",
 * "No new contacts. All 10 in this file were already here." Then "Only you see them."
 */
export function addedWords(n: number, fresh: number, noun: [string, string]): string {
  const w = (k: number) => `${k.toLocaleString("en-US")} ${k === 1 ? noun[0] : noun[1]}`;
  const tail = "Only you see them.";
  if (fresh >= n) return `Added ${w(n)}. ${tail}`;
  if (fresh <= 0) return `No new ${noun[1]}. ${n === 1 ? `The 1 ${noun[0]} in this file was` : `All ${w(n)} in this file were`} already here. ${tail}`;
  const rest = n - fresh;
  return `Added ${fresh.toLocaleString("en-US")} new ${fresh === 1 ? noun[0] : noun[1]}. The other ${rest.toLocaleString("en-US")} ${rest === 1 ? "was" : "were"} already here. ${tail}`;
}
