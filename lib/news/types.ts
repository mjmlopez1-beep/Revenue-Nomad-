/**
 * What a company says happened to it, on its own news page (RN_NEWS=1): it acquired or merged with another, opened in a new
 * country or place, launched a product, set an end date for one, or cut jobs or closed a site. What the state keeps
 * (State.news, State.newsJob) and the switch. Pure.
 *
 *   RN_NEWS unset   nothing is read and nothing read is used
 *   RN_NEWS=dry     reads NEWS_DRY companies in all, then stops by itself. What it read stands in a list only an admin opens
 *                   (State.newsJob.dry, gone after NEWS_DRY_DAYS), and changes nothing a member sees
 *   RN_NEWS=1       on: what was read counts in Crystal Ball (lib/radar/wave1.ts)
 *
 * Only a dated event is kept, never its words, its title or a person's name. A company it acquired is kept by name; any other
 * company in a deal as a mark only.
 */
export type NewsKind = "joined" | "market" | "site" | "launch" | "ending" | "cut";
export const NEWS_KINDS: readonly NewsKind[] = ["joined", "market", "site", "launch", "ending", "cut"];

/**
 * What else the same release says, a fact apart from the event itself:
 *   cross     the two will sell to each other's customers     systems   it names systems or platforms to bring together
 *   one-team  customers get one team or one contract          shared    shared or central services
 *   one-plan  one product plan                                moves     the work moves to another place
 *   fewer     more work with fewer people                     price     what the product costs
 *   must-move customers have to move to something else
 */
export type NewsCue = "cross" | "systems" | "one-team" | "shared" | "one-plan" | "moves" | "fewer" | "price" | "must-move";

export interface NewsEvent {
  k: NewsKind;
  /** The day of the release (YYYY-MM-DD). */
  on: string;
  /** A mark for what it is about: the other company, the place or the product. */
  about: string;
  /** joined: it bought the other company, or the two merged. A company that was bought itself is "bought". */
  side?: "buyer" | "merged" | "bought";
  /** joined: the company it acquired, as its headline names it. */
  who?: string;
  /** joined: signed and not closed yet. */
  signed?: true;
  /** market, site: the country, or a part of the world ("Europe"). */
  place?: string;
  /** site: the city it opened in, small letters, when the release names one. */
  city?: string;
  /** site, cut: what opened or closed ("office", "plant"). */
  site?: string;
  /** ending: the product's last day. */
  ends?: string;
  cues?: NewsCue[];
  /** When Merlin read it (ISO). */
  read: string;
}

/** State.news[companyId]. */
export interface NewsRec {
  at: string;
  /** Its news page's address, read straight away the next time. */
  page?: string;
  /** Why nothing was read ("no news page", "robots", "failed"). */
  why?: string;
  ev?: NewsEvent[];
  /** Marks of releases read before, so none is read twice. */
  seen?: string[];
}

export interface NewsRun {
  startedAt: string;
  endedAt: string | null;
  total: number;
  /** Companies whose news page was read. */
  read: number;
  /** Companies with no news page of their own, turned away by robots.txt, and failed. */
  none: number;
  robots: number;
  failed: number;
  pages: number;
  /** Releases opened, and those that were no clear event. */
  opened: number;
  unclear: number;
  events: Partial<Record<NewsKind, number>>;
}
/** One line of the dry run's list: a release read, a headline passed over, or a company with no news page. */
export interface DryRow {
  site: string;
  /** The headline as the page has it, only where it told an event: any other may name a person. */
  title?: string;
  on?: string;
  k?: NewsKind;
  signed?: true;
  /** Why it was dropped. */
  why?: string;
  at: string;
}
/** State.newsJob. */
export interface NewsJob {
  last?: NewsRun;
  dry?: { startedAt: string; done: string[]; rows: DryRow[] };
}
export interface NewsOutcome {
  companyId: string;
  /** "read": its news page was read (events or not). */
  s: "read" | "none" | "robots" | "failed";
  why?: string;
  page?: string;
  events: NewsEvent[];
  seen: string[];
  pages: number;
  opened: number;
  /** Why each release opened was dropped. */
  dropped: string[];
  /** For the dry run's list. */
  rows: DryRow[];
}

const DAY = 86_400_000;
/** How long each event makes work: a deal nine months, a new place six, a market or a product five, job cuts three. */
export const NEWS_DAYS: Record<NewsKind, number> = { joined: 270, market: 150, site: 180, launch: 150, ending: 150, cut: 90 };
/** Companies read a day. */
export const NEWS_DAILY = 400;
/** A news page is read again after this long. A company with none, or one that failed, waits longer. */
export const NEWS_AGAIN_DAYS = 30;
export const NEWS_NONE_DAYS = 90;
/** Releases opened at one company on one read, and events kept. */
export const NEWS_OPEN_MAX = 4;
export const NEWS_KEPT = 8;
export const NEWS_SEEN = 40;

/** In the dry list: this many companies in all, kept this many days, and the headlines passed over kept for each. */
export const NEWS_DRY_MAX = 100;
export const NEWS_DRY_DAYS = 14;
export const NEWS_PASSED_MAX = 8;

type Env = Record<string, string | undefined>;
export const newsMode = (env: Env = process.env): "off" | "dry" | "on" => (env.RN_NEWS === "1" ? "on" : env.RN_NEWS === "dry" ? "dry" : "off");
/** What was read counts for members. Never in a dry run. */
export const newsOn = (env: Env = process.env): boolean => newsMode(env) === "on";

export const newsFresh = (e: Pick<NewsEvent, "k" | "on">, nowMs: number): boolean => {
  const age = nowMs - Date.parse(`${e.on}T00:00:00Z`);
  return age >= 0 && age <= (NEWS_DAYS[e.k] + 1) * DAY;
};
export const newsDue = (r: NewsRec | undefined, nowMs: number): boolean => {
  if (!r) return true;
  const age = nowMs - Date.parse(r.at);
  return !Number.isFinite(age) || age >= (r.why ? NEWS_NONE_DAYS : NEWS_AGAIN_DAYS) * DAY;
};

/** What was on file and what was read now, one record: a signed deal that closed is that deal closed, and an old event goes. */
export function mergeNews(prev: NewsRec | undefined, o: NewsOutcome, at: string): NewsRec {
  const nowMs = Date.parse(at);
  const all = new Map<string, NewsEvent>();
  for (const e of [...(prev?.ev ?? []), ...o.events]) {
    if (!newsFresh(e, nowMs)) continue;
    const id = `${e.k}:${e.about}`;
    const was = all.get(id);
    // The same news told twice keeps its first day. A signed deal that closes counts from the day it closed.
    if (!was || (was.signed && !e.signed)) all.set(id, e);
  }
  const ev = [...all.values()].sort((a, b) => b.on.localeCompare(a.on)).slice(0, NEWS_KEPT);
  const seen = [...new Set([...o.seen, ...(prev?.seen ?? [])])].slice(0, NEWS_SEEN);
  const page = o.page ?? prev?.page;
  return { at, ...(page ? { page } : {}), ...(o.s === "read" ? {} : { why: o.why ?? o.s }), ...(ev.length ? { ev } : {}), ...(seen.length ? { seen } : {}) };
}
