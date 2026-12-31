/**
 * Merlin's own dated history of each company (RN_HISTORY=1): what its public pages said, the day Merlin first saw it, the day it
 * last did, and the page. Nothing here is ever written over: a fact ends and the next one begins. No member sees any of it, and it
 * holds nobody's name: a seat is kept by its function and its title.
 *
 *   job     an open job on the company's own board            seat    a leader's seat on its team page
 *   menu    an item of its homepage's menu                     soft    software its homepage loads (a job ad's is kept with the job)
 *   price   the plans and public prices of its pricing page    event   its own dated news, and a raise it filed
 *
 * Only pages Merlin opens anyway are read, and no page is asked for because of this. What an investor's page says of a company is not
 * in it: Privacy 1.18 speaks of what companies publish about themselves. Pure: the switch, the shapes, the limits.
 */
import { inForceFor } from "../policy/core";

export type PastKind = "job" | "seat" | "menu" | "soft" | "price" | "event";
export const PAST_KINDS: readonly PastKind[] = ["job", "seat", "menu", "soft", "price", "event"];

type Env = Record<string, string | undefined>;
/** The Privacy version that says Merlin keeps it. */
export const HISTORY_SINCE = "1.18";
/**
 * On: asked for, and that version is in force for everyone, those who joined before it too, from noon UTC on its own start day. Companies
 * are no one member's, so nobody's yes starts it sooner. Until then nothing is kept and nothing kept is used. RN_SCAN_TEST=1: tests.
 */
export const historyOn = (env: Env = process.env, nowMs = Date.now()): boolean => env.RN_HISTORY === "1" && (env.RN_SCAN_TEST === "1" || inForceFor(HISTORY_SINCE, undefined, nowMs));

/** Words of a job that say the work is not an ordinary full-time one. */
export type JobWord = "fractional" | "interim" | "part-time" | "contract" | "advisor";

/** Why a fact ended. "gone": the page was read again without it. "taken": the seat has somebody else. "title": the same person's title or function changed. "moved": its board moved to another address. "reader": Merlin reads the page differently now, which says nothing of the company. */
export type PastEnd = "gone" | "taken" | "title" | "moved" | "reader";

/** One fact. Days are YYYY-MM-DD. Short names: there are over a million of these. */
export interface PastFact {
  k: PastKind;
  /** The day Merlin first saw it. */
  f: string;
  /** It was there when Merlin first looked at that page (or first read it this way): `f` is not the day it began. */
  b?: 1;
  /** 24 months or longer: it was there before the oldest day that is kept, and `f` is that day. */
  o?: 1;
  /** The page it was read on. */
  u?: string;
  /** job, seat: the title. menu: the item's words. soft: its name. price: the plans and prices. event: what happened. */
  t: string;
  /** job, seat: the function its title gives. */
  fn?: string;
  /** job: a leader's title. */
  lead?: 1;
  /** job, seat: what its words say of the work. */
  w?: JobWord[];
  /** job: the day the board gives as posted. event: the day it happened. */
  p?: string;
  /** job: later days its board gave as posted: the same job posted again. */
  r?: string[];
  /** job: software its ad names, read once, when the job was first seen. */
  s?: string[];
  /** seat: the place it holds in the reader's record (a function, "top", or its title). menu: its path. */
  at?: string;
  /** seat: the same person had another title or function before: nobody arrived. */
  same?: 1;
  /** The first look that did not show it, while the second is waited for (ISO). */
  m?: string;
  /** The last day it was seen (from the first look that missed it on), and the day it was known to be gone. Both left out while it stands: the page's last look says when it was last seen. */
  l?: string;
  e?: string;
  y?: PastEnd;
}
/** The last look at one of a company's pages that could be read: when, where, and how many things were there. */
export interface PastLook {
  at: string;
  u?: string;
  n?: number;
  /** job: more were open than are followed (PAST_JOBS_MAX). */
  over?: 1;
}

export const PAST_DAY = 86_400_000;
/** A job, a menu item or software is gone after two looks at least this far apart did not show it (the scan's own rule for open roles). */
export const PAST_GONE_MS = 12 * 3_600_000;
/** No day older than this is kept: a fact that ended before it goes, and one that still stands begins at the edge (`o`). */
export const PAST_KEEP_MONTHS = 24;
/** Open jobs followed at one company, leaders' and part-time ones first, and facts kept at one company, the longest gone let go first. */
export const PAST_JOBS_MAX = 60;
export const PAST_FACTS_MAX = 300;
export const PAST_MENU_MAX = 40;
/** The whole history on the disk, its weekly copy and the frozen lists with it, at most. Past it, nothing new is written and the log says so. */
export const PAST_DISK_MAX_MB = 90;
/** A company no longer on file loses its history after this many days: long enough for a record that was only away for a moment. */
export const PAST_ORPHAN_DAYS = 7;

/** A job that comes back within this many days of going, under the same title, was posted again. */
export const PAST_REPOST_DAYS = 120;

/** What one read of a company's pages showed. A look says only what it could read: a page that failed is no look. */
export interface SeatSeen {
  at: string;
  title: string;
  fn?: string;
  page?: string;
  /** How the title says they work, when it is not full-time. */
  kind?: JobWord;
  /** Compared with the last read and never kept. */
  name?: string;
  /** Since when it is on file, from the leaders' record. */
  since?: string;
}
export type Look = { id: string; day: string; /** The company's leaders on file, to find their names in what is about to be kept. Never kept. */ names?: string[] } & (
  | { k: "job"; jobs: readonly JobSeen[]; /** First days already on file (lib/read/careers.ts), by title and link. */ known?: Record<string, string> }
  | { k: "seat"; page?: string; before: SeatSeen[]; now: SeatSeen[]; /** The last read was by the same reader and showed a team page. */ like: boolean; /** The pages this read showed people on. */ shown: string[]; full?: boolean }
  | { k: "home"; page: string; menu?: MenuItem[]; soft?: string[] }
  | { k: "price"; page: string; plans: string }
  | { k: "event"; events: { t: string; p: string; u?: string; about?: string }[] }
);
export interface JobSeen {
  title: string;
  url: string;
  postedAt?: string | null;
  description?: string | null;
  employment?: string | null;
}
export interface MenuItem {
  t: string;
  /** Its path on the site. */
  h: string;
}
