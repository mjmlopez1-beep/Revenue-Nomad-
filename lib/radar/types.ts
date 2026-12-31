/**
 * The radar (members read it as FEATURE_NAME, below): what the runtime state keeps, the shapes
 * the app, the email and Slack read, and the pilot metrics' counts. Pure types and functions, no
 * Node imports, so lib/table.ts, the API routes and the page can all use this file.
 *
 * A signal is something that happened at a company in the member's Ideal Fractional Profile that
 * makes it a likely next client:
 *   adjacent  it just got a fractional leadership hire in a function that usually comes before theirs
 *   role      an open role in their function, new since the last radar
 *   seat      a seat in their function just ended (the end was recorded since the last radar)
 *   funding   it raised money (SEC Form D filings with RN_FUNDING=1: lib/funding, lib/radar/sources/funding.ts)
 *   sales-build  its career feed posted its first full-time sales hires (AE, SDR, BDR), or a jump in them
 *   departure    a leader its own website listed for the member's function is gone from it
 *   tenure       a fractional seat in their function reached the months seats like it usually last (typical tenure)
 *   rehire       it ended a fractional seat 3 to 24 months ago (it has hired fractionals before)
 *   arrival      a new full-time leader on its own website, in a function whose arrival tends to bring theirs
 *   team-build   its career feed posted a burst of full-time hires in their function (marketing, engineering…)
 *   headcount    its size band rose to where the research puts the next fractional seat (People)
 *   gap          its own team page shows no leader in their function, at a stage where one is usual (a state)
 *   investor-new-company  a private equity or venture firm added it to its portfolio (lib/investors): High for a member
 *                who works with that firm, above ordinary signals; for anyone else, at most Medium and the firm unnamed
 *   investor-add-on       a firm's platform company added another company (stated on the firm's page, never guessed)
 *
 * Besides these events, a member's day can be filled with standing states (still true, not new:
 * "Still a good time: …") when fewer than two fresh events reach them (lib/radar/match.ts pickDaily).
 *
 * Each signal for a member is scored (lib/radar/match.ts scoreFor, lib/radar/predict.ts): how
 * likely the company is to hire a fractional in their function next, times how well the timing
 * fits, times how well it fits their profile. Cards are ranked by that score and carry a plain
 * band (High, Medium, Low) and a why-now line, never a percentage. Low stays off the email and
 * Slack (it is still on the page).
 *
 * Every member sees every signal. A company's name is locked for everyone until they unlock it
 * (Unlock company, COMPANY_PRICE credits) or already know it, so a card names the company only
 * when the member's own table does, and never a person. Pro adds delivery: instant, in Slack.
 * Every link opens that day's companies in the app (radarPath), each one a click from unlocked.
 */

import type { NewsKind } from "../news/types";
import type { RadarOutEntry, RadarOutRow } from "./out";
import type { RadarTune } from "./tune";

/**
 * What members call the feature, everywhere they read it: the menu, the page, the email, Slack,
 * Your profile, the unsubscribe page and Pilot metrics. Renaming it is this one line. Code,
 * routes and env vars (RN_RADAR) keep "radar".
 */
export const FEATURE_NAME = "Crystal Ball";
/** "Your Crystal Ball": headings and subjects. */
export const YOUR_FEATURE = `Your ${FEATURE_NAME}`;
/** "your Crystal Ball": in running text. */
export const yourFeature = `your ${FEATURE_NAME}`;

/**
 * Opening a company from Crystal Ball (and Today, whose moves are its top rows), by plan (Me.crystal, lib/table.ts
 * crystalOf). Trial and Pro: every company in it opens free, "Open". Free (trial over): Today's first move opens with
 * everything on it (Me.freeMove), and every other company unlocks as any company does.
 */
export const CRYSTAL_OPEN_ONE = "Open it free";
export const CRYSTAL_UPGRADE = "Upgrade to open more";
/** Get started's hint and the balance's line on Free while today's free move is left (Today's first move). */
export const CRYSTAL_FREE_TODAY = "Today's first move opens free";
/** Free gets one move (owner, Dec 16, 2026): the one upsell line under it, with See Pro (Home, the morning email, Slack, todays_moves). */
export const MORE_MOVES_LINE = "Pro opens all 3 moves.";
export const CRYSTAL_USED_LINE = "Today's free move is open. Pro opens all 3 moves.";
/** Free sees the top of its Crystal Ball, described: this many companies (owner, Dec 16, 2026). Pro sees every one, named. */
export const FREE_LIST_MAX = 10;
/** Free, under a list cut at FREE_LIST_MAX: "Pro shows all 37, named." */
export const freeCapWords = (total: number) => `Your top ${FREE_LIST_MAX}. Pro shows all ${total}, named.`;

export type RadarKind = "adjacent" | "role" | "seat" | "funding" | "sales-build" | "departure" | "tenure" | "rehire" | "arrival" | "team-build" | "headcount" | "gap" | "investor-new-company" | "investor-add-on" | WaveKind;
/**
 * The signal matrix's first wave (docs/signal-matrix.md, lib/radar/wave1.ts): read from what Merlin already keeps (career
 * feeds, team pages, About text, SEC filings, members' own connections and reports), no new crawling.
 */
export type WaveKind =
  | "leader-seat" | "first-seats" | "rapid-hiring" | "first-managers" | "gtm-ai" | "migration" | "leader-change" | "second-raise" | "regulated" | "trust" | "plg" | "partner-program" | "connection-moved" | "member-need" | "seat-need" | "stale-seat" | "people-move" | "news";
export const WAVE_KINDS: readonly WaveKind[] = [
  "leader-seat", "first-seats", "rapid-hiring", "first-managers", "gtm-ai", "migration", "leader-change", "second-raise", "regulated", "trust", "plg", "partner-program", "connection-moved", "member-need", "seat-need", "stale-seat", "people-move", "news",
];
/**
 * State.pe[companyId]: private equity facts a reader of investor portfolio pages and press releases records (the matrix's
 * wave 2). Nothing writes it yet: where it is absent, the paths that read it never fire (nothing is guessed).
 *   since  the day (YYYY-MM-DD, or YYYY-MM) the current PE owner bought the company, as its portfolio page or a release says
 *   deals  a platform acquisition, an add-on or a merger, dated by the release (`brands`: companies or brands brought together)
 */
export interface PeRecord {
  since?: string;
  /** cro: the deal's release names a CRO. platformCro: an add-on into a platform that has a CRO. strategic: sold to a strategic buyer, not an investor. */
  deals?: { kind: "platform" | "add-on" | "merger" | "take-private"; on: string; src: "portfolio" | "newsroom"; brands?: number; cro?: true; platformCro?: true; strategic?: true }[];
  /** The newsroom says layoffs or distress (wave 2), on this day. */
  distress?: string;
}
export const isWaveKind = (k: string): k is WaveKind => (WAVE_KINDS as readonly string[]).includes(k);
export const RADAR_KINDS: RadarKind[] = ["investor-new-company", "investor-add-on", "role", "seat", "departure", "adjacent", "arrival", "sales-build", "team-build", "funding", "rehire", "tenure", "headcount", "gap", ...WAVE_KINDS];
/** Investors you work with (lib/investors): a firm the member works with bought a company, or its platform company added one. */
export const INVESTOR_KINDS: readonly RadarKind[] = ["investor-new-company", "investor-add-on"];
export const isInvestorKind = (k: string) => k === "investor-new-company" || k === "investor-add-on";
/** How likely, in a word: never a percentage. */
export type RadarBand = "High" | "Medium" | "Low";

/** One signal as a member is sent it. Safe to store in an alert batch and to send to the browser. */
export interface RadarCard {
  /** Opaque, per member: never a record's public id. */
  id: string;
  /** Opaque, per member: the same for two signals at one company, so a merged post counts companies. */
  co: string;
  kind: RadarKind;
  /** One line, naming the company only when the member's table does. */
  headline: string;
  /** "51–200 people", "Software", "Texas, US", "$5M–$20M revenue": the facts that are on file. */
  facts: string[];
  /** Why it is for them: "Marketing usually comes before Sales", "An open Sales role, at a company in your profile". */
  why: string;
  /** How likely, in a word. */
  band?: RadarBand;
  /** Why now, from the rule: "Fractional CMO hired 5 months ago · Sales usually follows". */
  whyNow?: string;
  /** The company's name when the member's table shows it. Null otherwise. */
  company: string | null;
  /** The company is locked for the member: the day's companies are where they unlock it. */
  locked?: boolean;
  /** Where the card leads: the day's companies in the app (radarPath). A path, or absolute once tracked. */
  url: string;
  /** When it happened (ISO). */
  at: string;
  /**
   * For a post laid out one company a block (Slack): who, in words ("Acme Robotics", or "A SaaS
   * company" for one locked for the member), and what happened, without the company ("No longer
   * lists a Sales leader"). Cards kept from before these were added have neither: read `headline`.
   */
  subject?: string;
  signal?: string;
  /** The free facts on file, each by name (`facts` has the same values, unlabeled). */
  about?: { industry?: string; size?: string; hq?: string; revenue?: string };
  /** Only when the card names the company: its record in the app ("/?c=<public id>"). A path, or absolute once tracked. */
  place?: string;
  /**
   * The email's link for this card: the company's record opened from that day's Crystal Ball
   * (radarOpenPath), so it opens there as it would from the page (free on Trial and Pro, today's
   * free move on Free). Locked or not: the record of a locked company stays locked and unnamed.
   */
  open?: string;
  /** The member's own table shows the company (a known company: Open), not only a name on the card (Trial and Pro). */
  known?: boolean;
  /**
   * A company the member doesn't know yet, and how it opens from their Crystal Ball: "free" (Trial
   * and Pro: Open, no credits), "one" (Free: Today's first move, opened in full, free). Absent: its
   * unlock, as anywhere.
   */
  opens?: "free" | "one";
  /** Only for a known company: a public https image of its logo (the icon service the app draws from). Never for a locked one. */
  logo?: string;
}

/** One member's radar for one delivery: every signal, and the day's companies to open. */
export interface RadarDay {
  cards: RadarCard[];
  /** Signals in it (cards.length) and the companies they are at. */
  total: number;
  companies: number;
  /** The UTC day it went out ("2026-11-19"), the view's ?sig=. */
  day: string;
  /** The day's companies in the app (radarPath(day)). A path, or absolute once tracked. */
  url: string;
  /** daily: the morning ping. instant: Pro, sent in the batch after the scan or change that found it. */
  mode: "daily" | "instant";
  /**
   * The morning's own: Today's moves, in their order, as the cards' company ids (RadarCard.co). The email and the
   * Slack post open with these, then the rest of the list (owner, Dec 16, 2026: one morning message).
   */
  moves?: string[];
  /** Free, with more moves today than its one: where See Pro goes, for MORE_MOVES_LINE under the move (absolute). */
  pro?: string;
}

/** Free's company of the day in Slack, already cut to what may be said (lib/radar/one.ts). */
export interface RadarOne {
  head: string;
  line: string;
  /** Opens it for this member alone (oneKey). */
  key: string;
}
/** Where its button goes. */
export const onePath = (key: string) => `/api/radar/one?k=${encodeURIComponent(key)}`;

/** The alert batch item lib/notify carries for the radar (Slack and webhooks). */
export interface RadarItem {
  kind: "radar";
  at: string;
  day: RadarDay;
  /** Free's post (lib/radar/one.ts): one company, described. It goes in place of `day`. */
  one?: RadarOne;
  /** What it tells of, by internal ids: marked sent when a destination accepts it. Never posted. */
  took?: RadarTook;
}

/** A UTC day as ?sig= carries it. */
export const SIG_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * A radar day from an address (?sig=), clamped to a day that has happened: a real calendar date,
 * from 2020 on, and never after today (UTC; a later day reads as today). Null for anything else.
 */
export function sigDayOf(raw: string | null | undefined, nowMs: number = Date.now()): string | null {
  const d = String(raw ?? "");
  if (!SIG_DAY_RE.test(d)) return null;
  const ms = Date.parse(`${d}T00:00:00Z`);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== d || d < "2020-01-01") return null;
  const today = new Date(nowMs).toISOString().slice(0, 10);
  return d > today ? today : d;
}
/** The app's address for one day's companies: the email's, Slack's and the page's link. */
export const radarPath = (day: string) => `/?p=table&sig=${day}`;
/**
 * One company's record, opened from one day's Crystal Ball (the email's card links): the app
 * opens the record over that day's companies, so its Open is the one Crystal Ball gives, and
 * closing it shows the day. `id` is the company's public id, as the member's table has it.
 */
export const radarOpenPath = (day: string, id: string) => `/?sig=${day}&c=${encodeURIComponent(id)}`;

/* ---------- how often the email comes, per member ---------- */

/** How often the Crystal Ball email comes (Notifications). Daily unless the member picked another. */
export const RADAR_EVERY = ["daily", "twice", "weekly"] as const;
export type RadarEvery = (typeof RADAR_EVERY)[number];
export type RadarEmail = RadarEvery | "off";
/** The choices' words (Notifications, the unsubscribe page). */
export const RADAR_EVERY_WORDS: Record<RadarEmail, string> = { daily: "Every morning", twice: "Twice a week", weekly: "Once a week", off: "Off" };
/** When each choice goes: twice a week on Monday and Thursday mornings, once a week on Monday's, with what is new since the last one. */
export const RADAR_EVERY_WHEN: Record<RadarEvery, string> = {
  daily: "On mornings when a company that fits your ideal client moves.",
  twice: "Monday and Thursday mornings, with what moved since the last one.",
  weekly: "Monday mornings, with what moved that week.",
};
/** What the member chose, from their profile. `radarOff` (before Notifications): both off. */
export interface RadarPrefsStored {
  radarOff?: boolean;
  radarEmail?: RadarEmail;
  radarSlackOff?: boolean;
  /** They picked how often the email comes, daily included (daily keeps no radarEmail). */
  radarPicked?: true;
}
/** The email's choice and whether Crystal Ball posts to Slack, as the profile says. `mondays`: the scheduled emails are on (lib/cadence cadenceOn), so it is weekly until the member picks. */
export function radarPrefs(p: RadarPrefsStored | undefined, mondays = false): { email: RadarEmail; slack: boolean } {
  if (p?.radarOff) return { email: "off", slack: false };
  const email = p?.radarEmail && (RADAR_EVERY as readonly string[]).includes(p.radarEmail) ? p.radarEmail : p?.radarEmail === "off" ? "off" : mondays && !p?.radarPicked ? "weekly" : "daily";
  return { email, slack: !p?.radarSlackOff };
}

/** Run days by UTC weekday (0 Sunday): twice a week Monday and Thursday, once a week Monday (as Pilot metrics' own cadences). */
const EVERY_DAYS: Record<RadarEvery, number[]> = { daily: [0, 1, 2, 3, 4, 5, 6], twice: [1, 4], weekly: [1] };
/**
 * The member's email is due on this run: daily always; otherwise when no Crystal Ball email went
 * to them since the start of the latest run day of their choice that has come (a run missed on a
 * Monday goes on Tuesday). Pure.
 */
export function radarEmailDue(every: RadarEvery, lastMailIso: string | null | undefined, nowMs: number): boolean {
  if (every === "daily") return true;
  const last = Date.parse(lastMailIso ?? "");
  if (!Number.isFinite(last)) return true;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const today = Date.parse(`${new Date(nowMs).toISOString().slice(0, 10)}T00:00:00.000Z`);
  for (let back = 0; back < 7; back++) {
    const d = today - back * DAY_MS;
    if (EVERY_DAYS[every].includes(new Date(d).getUTCDay())) return last < d;
  }
  return true;
}

/**
 * The page's ranges (the switcher): Today, the last 7 days and the last 30 days, each counting back
 * from today (UTC). A range lists each company once, at its most recent day in it.
 */
export type RadarRange = "today" | "7d" | "30d";
/**
 * Crystal Ball's one scale, everywhere a member reads it (the page, its table, its counts, Warm paths,
 * emails, the landing): Likely: High, Medium or Low (messaging audit 2026-12-06, M11). Never a second
 * set of words for the same bands.
 */
export const STRENGTH_WORD = { High: "High", Medium: "Medium", Low: "Low" } as const;
export type StrengthWord = (typeof STRENGTH_WORD)[keyof typeof STRENGTH_WORD];
/** The scale's name, said before a band where no "Likely" column heads it: "Likely: High". */
export const likelyWord = (band: keyof typeof STRENGTH_WORD) => `Likely: ${STRENGTH_WORD[band]}`;
export const STRENGTH_LEGEND = "Likely: High, soon. Medium, signs adding up. Low, one sign so far.";
/** Today's range with no signal dated today: said, and the latest shown instead. */
export const NO_SIGNALS_TODAY = "No new signals today. These are the latest.";

export const RADAR_RANGES: { range: RadarRange; days: number; label: string }[] = [
  { range: "today", days: 1, label: "Today" },
  { range: "7d", days: 7, label: "Last 7 days" },
  { range: "30d", days: 30, label: "Last 30 days" },
];
/**
 * The range Crystal Ball opens on when none is asked for (owner audit 2026-12-03): the last 30 days, every time, so the
 * page never opens on Today's zero while Home and the menu count companies.
 */
export const RADAR_DEFAULT_RANGE: RadarRange = "30d";

/*
 * How recent a signal must be (owner audit 2026-12-03: a fractional marketing hire from a year ago read as a fresh
 * Strong signal). One rule for the page, its ranges, Home and the company page:
 *   - a range lists a signal only when it happened inside the range, or is a state true today (an open role still open,
 *     a leadership gap with no event day); a signal with no day at all stays where its day's list put it;
 *   - a signal keeps the strength Merlin scored for SIGNAL_FULL_DAYS; older it is at most Building (Medium), and past
 *     SIGNAL_EARLY_DAYS it is Early (Low).
 */
export const SIGNAL_FULL_DAYS = 30;
export const SIGNAL_EARLY_DAYS = 90;
/** A signal as the rule reads it: its kind, its event day (`a`, YYYY-MM-DD) or that it is an ongoing state (`o`). */
export interface SigAgeOf {
  kind: string;
  a?: string;
  o?: 1;
}
/** Noon UTC of a day's text ("2026-12-22..."), NaN when it is not one. Kept: a page reads a few hundred days thousands of times. */
const noons = new Map<string, number>();
function noonOf(at: string): number {
  const day = at.slice(0, 10);
  let ms = noons.get(day);
  if (ms === undefined) {
    if (noons.size > 5_000) noons.clear();
    noons.set(day, (ms = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T12:00:00Z`) : NaN));
  }
  return ms;
}
/** Whole days from a signal's day to today (0 today, negative ahead), or null when it has no day. */
export function sigAgeDays(at: string | null | undefined, today: string): number | null {
  if (!at) return null;
  const d = noonOf(at);
  const t = noonOf(today);
  return Number.isFinite(d) && Number.isFinite(t) ? Math.round((t - d) / 86_400_000) : null;
}
/**
 * How old a signal is for the rule: many events are known only by their month (a seat's start or end, a tenure mark),
 * kept as the month's first day, so one of those counts from the month's last day (never after today): a hire "in Nov"
 * is not called 35 days old on Dec 5.
 */
export function sigRuleAge(at: string | null | undefined, today: string): number | null {
  const age = sigAgeDays(at, today);
  if (age === null || !at || at.slice(8, 10) !== "01") return age;
  const [y, m] = [Number(at.slice(0, 4)), Number(at.slice(5, 7))];
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return Math.max(0, sigAgeDays(end < today ? end : today, today) ?? age);
}
/** A state true today: an open role still open, or an ongoing state with no event day. */
const trueToday = (x: SigAgeOf) => !!x.o || x.kind === "role";
/**
 * The signal counts in the last `days` days (today is the first of them). One date decides it, the one the page shows
 * beside the signal (QA audit DATA-7: the 7 day view listed "Still true as of Nov 30" and a signal dated Dec 1 on Dec 10):
 *   - something that happened: the day it happened. A day known only by its month (kept as the 1st) counts from the
 *     month's end in a range a month wide, and by the day itself in a shorter one: "some time in December" is never
 *     claimed for Today or the last 7 days;
 *   - a state with no event day (a leadership gap): the day Merlin last saw it still true (`checked`);
 *   - an open role still open: today, the day the table was read.
 * A signal with no day at all stays where its day's list put it.
 */
export function sigInRange(x: SigAgeOf, today: string, days: number, checked?: string | null): boolean {
  if (x.kind === "role") return true;
  if (x.o) {
    const seen = sigAgeDays(checked ?? null, today);
    return seen === null || seen < days;
  }
  const age = days >= SIGNAL_FULL_DAYS ? sigRuleAge(x.a, today) : sigAgeDays(x.a, today);
  return age === null || age < days;
}

/*
 * Every signal's age (owner, 2026-12-11: "the same companies every day ... Inspire Software at the top despite nothing new
 * this week"): its own day when Merlin knows it (`at`), else the day Merlin first saw it (`seen`), else unknown, which
 * reads as old. Crystal Ball ranks by it inside a strength: New (its first SIG_NEW_DAYS) first, then the youngest, and a
 * signal of unknown age last. Never shown as a date: a signal with no day says "date not known".
 */
export const SIG_NEW_DAYS = 7;
/** Whole days since the signal (its own day, else when Merlin first saw it), or null when neither is known. */
export function sigAge(g: { at?: string | null; seen?: string | null }, today: string): number | null {
  return sigAgeDays(g.at ?? null, today) ?? sigAgeDays(g.seen ?? null, today);
}
/** New: it happened, or Merlin first saw it, in the last SIG_NEW_DAYS days (today the first of them). */
export function sigIsNew(g: { at?: string | null; seen?: string | null }, today: string): boolean {
  const a = sigAge(g, today);
  return a !== null && a >= 0 && a < SIG_NEW_DAYS;
}
/**
 * Crystal Ball's companies new this week (data audit 2026-12-12: the nav badge read 3 and the trial card "has found 3"
 * while every signal was from last month and the page said "New this week 0"): a company with a signal sigIsNew. The one
 * count the page's New this week tab, the nav badge and Home's trial card say.
 */
export const freshCount = (rows: readonly { sigs?: readonly { at?: string | null; seen?: string | null }[] }[], today: string) => rows.filter((r) => (r.sigs ?? []).some((g) => sigIsNew(g, today))).length;
/**
 * The trial card's and Home's words for what Crystal Ball holds when none of it is new this week: "3 from the last month".
 * Never "found 3" for old companies.
 */
export const heldWords = (n: number) => `${n === 1 ? "1 company" : `${n.toLocaleString("en-US")} companies`} from the last month`;
/** First-seen days are kept by the signal's key, a still-true state under the event it stands for ("still:gap:…" as "gap:…"). */
export const seenKey = (k: string) => k.replace(/^still:/, "");
/**
 * How a company ranks inside its strength: its signals of that strength (all of them when none carries a band), New
 * first, then the youngest; unknown age last. Smaller first.
 */
export function rankAge(sigs: readonly { band?: RadarBand; at?: string | null; seen?: string | null }[], band: RadarBand | undefined, today: string): { fresh: 0 | 1; age: number } {
  const own = band ? sigs.filter((g) => g.band === band) : [];
  const xs = own.length ? own : sigs;
  const ages = xs.map((g) => sigAge(g, today)).filter((a): a is number => a !== null && a >= 0);
  const age = ages.length ? Math.min(...ages) : Infinity;
  return { fresh: age < SIG_NEW_DAYS ? 0 : 1, age };
}
/** What Crystal Ball's ranges count on, said under them. */
export const RANGE_RULE = "Counted by the day each signal happened. An open role counts while it is still listed.";
/**
 * The day a listed signal counts on, as the page shows it: when Merlin last saw a state still true (`checked`: an open
 * role, a gap), else the day it happened. Null with no day at all.
 */
export const sigShownDay = (g: { at?: string; checked?: string }): string | null => g.checked ?? g.at ?? null;
/** That day is inside the range (the same rule as sigInRange, on what the page shows). */
export function shownInRange(g: { kind: string; at?: string; checked?: string; ongoing?: true }, today: string, days: number): boolean {
  // An open role counts while it is listed (sigInRange); its checked day only says when its board last listed it (audit b8).
  if (g.kind === "role") return true;
  if (g.checked) {
    const seen = sigAgeDays(g.checked, today);
    return seen !== null && seen >= 0 && seen < days;
  }
  const age = days >= SIGNAL_FULL_DAYS ? sigRuleAge(g.at, today) : sigAgeDays(g.at, today);
  return age === null || age < days;
}
/**
 * The band Merlin scored, capped by how long ago the signal happened. A signal with no event day ages from the day Merlin
 * first saw it (`seen`, RadarState.seen); with neither it is old (owner, 2026-12-11: an undated seat sat at the top for two
 * weeks), so it is at most Medium, never High forever.
 */
export function bandByAge(band: RadarBand | undefined, x: SigAgeOf, today: string, seen?: string | null): RadarBand | undefined {
  if (!band || trueToday(x)) return band;
  const age = x.a ? sigRuleAge(x.a, today) : seen ? sigAgeDays(seen, today) : SIGNAL_FULL_DAYS + 1;
  if (age === null || age <= SIGNAL_FULL_DAYS) return band;
  if (age > SIGNAL_EARLY_DAYS) return "Low";
  return band === "High" ? "Medium" : band;
}

/** A range as ?range= carries it (the page's address and GET ?radar=1&range=), or null. */
export const radarRangeOf = (x: unknown): RadarRange | null => RADAR_RANGES.find((r) => r.range === x)?.range ?? null;
/** "Today", "Last 7 days", "Last 30 days". */
export const rangeLabel = (r: RadarRange) => RADAR_RANGES.find((x) => x.range === r)!.label;

/** One company in a day's view: its public id (as the member's table has it) and what happened there. */
/**
 * Home's one count of a Crystal Ball day (lib/today.ts, app/post/Today.tsx): the companies with an early signal (any
 * signal but a posted role: what Home's Crystal Ball card lists, app/post/ui3/model.ts predicted), and the companies
 * whose only news is a posted role (Hiring now). Home's heading and its card read these, so they never disagree.
 */
/** The rows Home keeps of a day: its top `n`, and its first three with an early signal (Home's card lists those). */
export function homeRows<R extends Pick<RadarRow, "kinds">>(rows: readonly R[], n: number): R[] {
  const top = rows.slice(0, n);
  return [...top, ...rows.filter((x) => !top.includes(x) && x.kinds.some((k) => k !== "role")).slice(0, 3)];
}
export function homeCounts(rows: readonly Pick<RadarRow, "kinds">[]): { predicted: number; hiring: number } {
  let predicted = 0;
  let hiring = 0;
  for (const r of rows) {
    if (r.kinds.some((k) => k !== "role")) predicted++;
    else if (r.kinds.length) hiring++;
  }
  return { predicted, hiring };
}

export interface RadarRow {
  id: string;
  /** In a range: the UTC day its lines are from, the most recent day it appeared in the range. */
  day?: string;
  kinds: RadarKind[];
  /** A line for each signal, never naming the company: "Hired a fractional Finance leader · Finance usually comes before Sales". */
  lines: string[];
  /** investor-new-company: the investor's page says it took control of the company. Without it, all Merlin knows is that it's in the portfolio. */
  whole?: true;
  /** Beside each line: its band and why-now ("High · Fractional CRO hired 2 months ago · RevOps usually follows"). */
  notes?: string[];
  /** The best band of the company's signals. */
  band?: RadarBand;
  /**
   * Trial and Pro only: the company's name, free on this view while the member's table still has
   * it locked. Naming it doesn't make the company theirs; its Open here does, for 0 credits
   * (Me.crystal "all"). Its people and seat holders keep their own unlocks.
   */
  name?: string;
  /**
   * Each signal at the company, strongest first, as the page's side panel explains it: its kind,
   * line, band and why-now, when it happened (YYYY-MM-DD, or absent on rows kept before this was
   * stored), when a hire is likely (months from now), and its weight in a word (never a number).
   */
  sigs?: RadarSigView[];
  /** When a hire is likely, from the soonest of its signals: months from now [from, to]. */
  h?: [number, number];
  /** It arrived during the day, after the morning (RadarSentRow.i): Pro and the trial get it as a new move. */
  live?: true;
  /**
   * In a range, where Evidence Bank is open: the member's closest ready case study reads Same or Close to the company
   * (lib/evidence/closest.ts). A modest lift: it orders the company inside its strength and freshness, never above a
   * stronger one. `line`: "Your proof fits: win rate from 22% to 31% in 6 months at a SaaS company".
   */
  proof?: { line: string; label: "Same" | "Close" };
  /** RN_LOOK5: the member can't see which company this is, and nothing in the row may say it (lib/look5/blur.ts). */
  locked?: true;
  /** RN_LOOK5: what else happened there in the last 30 days, with its day, from the days before the one the row is listed on. */
  more?: RadarSigView[];
}

/**
 * The facts of a signal's own line, apart, for a page that says them in its own words (app/post/ui3/companies/words.ts). Never more
 * than the line says: a title only as the line may show it, and no person.
 */
export interface SigFacts {
  fn?: string;
  /** The job as posted, or the leader's as the team page had it: "VP of Sales". */
  job?: string;
  /** How many were posted. */
  n?: number;
  /** The first of its kind there. */
  first?: 1;
  /** Posted again. */
  again?: 1;
  /** The size it grew to. */
  size?: string;
  /** Several signs together (seat-need): its leader is no longer listed, or none is. */
  gone?: 1;
  none?: 1;
  /** The system a posting says it is moving to: "Salesforce", or "CRM" where it names none. */
  to?: string;
  /** What its own news page told of (a new place in another country counts as a market). */
  news?: NewsKind;
  /*
   * The value in a line, taken from the company's own records: never at a company the member can't see (lib/picks/say.ts bare),
   * where the line has its shorter form. None of them is a person's name.
   */
  /** The company it acquired, or the one it joined. */
  co?: string;
  /** What it raised: "$12 million". */
  amount?: string;
  /** Its new owner. */
  by?: string;
  /** The city of its new office, or the market it is entering. */
  place?: string;
  /** One job it posted, by a title with nothing in it but the job. */
  title?: string;
  /** What is new on its website: "Contact sales". */
  item?: string;
  /* Which line it is. */
  /** An investor came in, and nothing says it owns the company now. */
  stake?: 1;
  /** Part of a larger company now. */
  joined?: 1;
  /** Far more jobs open than a month ago. */
  more?: 1;
  /** `to` is in use now, not one it is moving to. */
  now?: 1;
  /** What was opened is an office. */
  office?: 1;
  /** What changed on its website. */
  site?: "prices" | "partners" | "item";
  /** What a job post talks about: a word words.ts HELP_WITH has a plain name for. */
  topic?: string;
  /** An event with no approved line: nothing is said of it. */
  vague?: 1;
}
/** One signal at a company, as the page reads it. */
export interface RadarSigView {
  kind: RadarKind;
  line: string;
  say?: SigFacts;
  band?: RadarBand;
  whyNow?: string;
  /** When the event happened (YYYY-MM-DD). */
  at?: string;
  /** A state with no event date (a leadership gap a team page shows): "Ongoing", never new this week, never at Now. */
  ongoing?: true;
  /** An ongoing state: the day Merlin last saw it still true (its team page's last read, else the day it was listed), so the page says "Still true as of Nov 28", never a bare "Ongoing". */
  checked?: string;
  /**
   * A signal with no event day (`at`): the day Merlin first saw it (RadarState.seen). Never shown as when it happened;
   * it only ages the signal (sigAge): New for its first week, then it sinks. Left out when Merlin doesn't know (old).
   */
  seen?: string;
  h?: [number, number];
  /** Strong (High on its own), Some (Medium), Light (Low). */
  weight?: "Strong" | "Some" | "Light";
  /** A locked company's (RN_LOOK5, lib/look5/blur.ts): the month it happened, where the day would name the company, and whether that is new this week. */
  month?: string;
  fresh?: true;
  /** No opening by itself (RN_NEED): the seat it is about is taken, or it is a Low guess from what happened in another function. */
  aside?: true;
  /** The seat is taken, and this change makes work there anyway (lib/radar/match.ts workBeside, RN_NEED). */
  beside?: true;
}

/** A day's companies, and those no newer day lists (`once`): what a count over several days adds up. */
export interface RadarDayCount {
  day: string;
  companies: number;
  once?: number;
}
/** How many companies those days list, each once however many of the days list it. */
export const companiesIn = (days: readonly RadarDayCount[], on: (day: string) => boolean): number => days.reduce((n, d) => (on(d.day) ? n + (d.once ?? d.companies) : n), 0);
/**
 * GET /api/table?radar=1[&day=YYYY-MM-DD]: one day's companies (the latest day with any, with no
 * day), what Home, Today's moves and the connect moment read. With &range= (the page): a range of
 * days (`range`, `ranges`), or the day asked for when it is kept (an email's or Slack's link).
 */
export interface RadarView {
  /** The member's radar is on (Your profile). */
  on: boolean;
  /** They named a function, which the page needs. */
  ready: boolean;
  /** [ux ws3] Ready with no Ideal Fractional Profile: the page lists any company, and nothing goes by email or Slack until they set one. */
  anyCompany?: boolean;
  function: string | null;
  /** The functions it watches for adjacent hires, and whether they came from the member's own answer. */
  before: string[];
  beforeFromMember: boolean;
  /** The day shown (a range: today), and today (UTC). */
  day: string;
  today: string;
  /** The day asked for is older than what is kept (or not a day): `day` is the latest instead (with &range=, the range that opens by default). */
  expired?: boolean;
  /**
   * The last RADAR_VIEW_DAYS days, today first, with how many companies each has: what counts
   * what is new since the member last looked (Home's "Since your last visit", the menu's count).
   */
  days: RadarDayCount[];
  /** With &range= only: the range shown, or null for one day (a day's link that is still kept). */
  range?: RadarRange | null;
  /** With &range= only: each range with how many companies it lists (the switcher), Today first. */
  ranges?: { range: RadarRange; companies: number }[];
  /** With &range= only: the oldest kept day with a company in it. A wider range can't hold more than the days since then. */
  since?: string | null;
  /** The day's companies, or the range's, most likely first. */
  rows: RadarRow[];
  /** Email or Slack would carry it: what the page says about delivery. */
  email: boolean;
  slack: boolean;
  /** With &range= only: the companies not in the ball, and why (lib/radar/out.ts): left out by the member, held back by Merlin. */
  out?: RadarOutRow[];
  /** With &range= only: the member's tuning (lib/radar/tune.ts), absent when every group is Normal. */
  tune?: RadarTune;
  /** The trial has opened today's companies (TRIAL_OPENS_DAILY): the rest are described, not named, until tomorrow. Absent otherwise. */
  trialCap?: true;
  /** Free while billing is live: the list shows its top FREE_LIST_MAX only (crystalList). Absent otherwise. */
  freeCap?: true;
  /** Set by crystalList (lib/moves.ts): Today's moves, public ids in their order, at the top of `rows`. */
  todayMoves?: string[];
  /** Set by crystalList on Free: how many companies the list holds before its cut, when it held more than FREE_LIST_MAX. */
  total?: number;
}

/** A company in one delivery, kept for that day's view: the signal's key, the internal company id, its kind and line. */
export interface RadarSentRow {
  k: string;
  c: string;
  kind: RadarKind;
  l: string;
  /** Band and why-now (rows kept before Crystal Ball scored have neither). */
  b?: RadarBand;
  w?: string;
  /** When the signal happened (YYYY-MM-DD), when a hire is likely (months from now, as of `k`'s day), and its score (never shown). Rows kept before Crystal Ball's page explained them have none. */
  a?: string;
  /** The line's facts, apart. */
  f?: SigFacts;
  /** A state with no event date (a leadership gap): the page says "Ongoing" and never counts it new. Never with `a`. */
  o?: 1;
  h?: [number, number];
  s?: number;
  /** investor-new-company: the source says the investor took control (a platform, an add-on or a control stake). */
  q?: 1;
  /** As the page reads it now, never kept (RN_NEED): no opening by itself; a change that makes work beside whoever holds the seat. */
  sd?: 1;
  bs?: 1;
  /** Kept during the day, after the morning (radarInstant, Pro and the trial): Today adds it as a new move. */
  i?: 1;
}

/** Per member: what was sent, so a signal never goes twice, and each day's companies. */
export interface RadarMember {
  /** Signal key -> when it was sent (ISO). Keys are kept 120 days. */
  sent: Record<string, string>;
  lastAt?: string;
  /** Signals in the last delivery, and how it went out. */
  lastCount?: number;
  lastVia?: string;
  /** What went out each UTC day ("2026-11-19"), for that day's view. Kept RADAR_KEEP_VIEW_DAYS days. */
  days?: Record<string, RadarSentRow[]>;
  /** Internal company id -> when a company was last sent to them, kept RADAR_COMPANY_QUIET_DAYS: a calendar signal or a standing state never repeats a company inside it. */
  shown?: Record<string, string>;
  /** The last Crystal Ball email (ISO): when a twice-a-week or weekly email is next due (radarEmailDue). */
  lastMailAt?: string;
  /** The day it was where the member lived when that email went: it listed what was due by then, wherever they are now. */
  lastMailDay?: string;
  /** Free's Slack post (RN_FREE_SLACK): internal company id -> when Slack took the post about it. Never posted twice, so never purged. */
  one?: Record<string, string>;
  /** The companies (public ids) the last scheduled Crystal Ball email listed, and when it went: Free's Slack post that day picks another. */
  mailed?: { at: string; c: string[] };
  /** "Why not" (lib/radar/out.ts): internal company id -> left out for a reason, or "show it anyway". Purged with the rest of this. */
  out?: Record<string, RadarOutEntry>;
}

export interface RadarState {
  /** The last daily run (ISO) and its UTC day ("2026-11-18"). */
  lastRunAt: string | null;
  lastRunDay: string | null;
  /** The last instant check for Pro members (ISO). */
  instantAt?: string | null;
  members: Record<string, RadarMember>;
  /**
   * When Merlin first saw each signal (seenKey -> YYYY-MM-DD), written by the daily run, so a signal with no day of its own
   * still ages (types.ts sigAge). "" for one already there when this was first kept: its first day is not known, so it is old.
   */
  seen?: Record<string, string>;
  /** Counts only. */
  stats: { runs: number; sent: number; emails: number; slack: number; instant: number };
}

/** What a Slack or webhook post carries (AlertItem `took`): the signals and companies it tells of, marked sent only once the post is accepted. */
export interface RadarTook {
  /** Signal keys (RadarMember.sent). */
  keys: string[];
  /** Internal company ids (RadarMember.shown). */
  cos: string[];
  /** Posted as it happened (radarInstant), not by the morning run. */
  live?: true;
  /** Free's described company, by internal id. It marks nothing else: its email still tells of the day as before. */
  one?: string;
}

/** A post was accepted: what it told of is sent, as of now (lib/notify/index.ts sendNow). */
export function markTook(d: { radar?: RadarState }, memberId: string, took: RadarTook, nowIso: string): void {
  const r = (d.radar ??= emptyRadar());
  const mine = (r.members[memberId] ??= { sent: {} });
  if (took.one) return void ((mine.one ??= {})[took.one] = nowIso);
  for (const k of took.keys) (mine.sent ??= {})[k] = nowIso;
  for (const c of took.cos) (mine.shown ??= {})[c] = nowIso;
  Object.assign(mine, { lastAt: nowIso, lastCount: took.keys.length, lastVia: took.live ? "instant" : "slack" });
  if (took.live) r.stats.instant++;
}

export const emptyRadar = (): RadarState => ({ lastRunAt: null, lastRunDay: null, members: {}, stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 } });

/** The product signals the radar records (State.signals). */
export const RADAR_SIGNALS = ["radar_sent", "radar_opened", "radar_clicked", "radar_off"] as const;
export type RadarSignal = (typeof RADAR_SIGNALS)[number];

/** The daily run goes out on the first page load after this hour (UTC). */
export const RADAR_HOUR_UTC = 13;
/** How long a sent signal is remembered (it never goes twice inside this). */
export const RADAR_KEEP_DAYS = 120;
/** A daily run looks back to the last run, at most this far. */
export const RADAR_MAX_WINDOW_DAYS = 7;
/** A member's day: at most this many companies, and when fewer fresh events reach them, standing states fill it to RADAR_DAY_MIN. */
export const RADAR_DAY_MAX = 5;
export const RADAR_DAY_MIN = 2;
/** At most this many companies in one delivery, by how often the member's email comes: a roll-up carries more than one morning's. */
export const RADAR_ROLLUP_MAX: Record<RadarEvery, number> = { daily: RADAR_DAY_MAX, twice: 8, weekly: 10 };
/** How a standing state's why-now starts (lib/radar/match.ts): still true, nothing new happened there today. */
export const RADAR_STILL = "Still a good time:";
/** A company sent to a member is not sent again inside this many days unless something new happened there. */
export const RADAR_COMPANY_QUIET_DAYS = 30;
/** A High or Medium event the day's cap held back stays eligible this long (the run looks back this far for unsent events). */
export const RADAR_CARRY_DAYS = 7;
/** The day switcher lists this many days, today first. */
export const RADAR_VIEW_DAYS = 7;
/** A delivery's companies are kept this long, so Last 30 days lists them and an older email's link still opens its day. */
export const RADAR_KEEP_VIEW_DAYS = 31;

/** Pilot metrics: the radar's panel. Counts only. */
export interface RadarStats {
  /** Members whose radar is on and can match something (a function and an Ideal Fractional Profile). */
  on: number;
  /** Members who turned it off. */
  off: number;
  sentToday: number;
  sent7: number;
  opens7: number;
  clicks7: number;
  clicks: number;
  lastRunAt: string | null;
  /** Crystal Ball's model: Merlin's observed transitions between fractional leadership seats (A then B at one company), counts only. */
  model?: {
    transitions: number;
    companies: number;
    /** Transitions by the stage when the next seat started (seats with no stage on file are only in the total). */
    byStage: { stage: string; n: number }[];
    /** The most common pairs: function to function, counts. */
    top: { from: string; to: string; n: number }[];
    /** The new seat and company facts on file: counts only ("who introduced you" is counted, never shown). */
    facts: { ownership: number; whyNow: number; endReason: number; introducedBy: number; revenueThen: number; employeesThen: number };
    /** Companies whose career feed sales hires are counted, and the rises read as a sales build. */
    salesBuild: { companies: number; rises: number };
    /** Leaders gone from a company's website (the last 180 days). */
    departures: number;
  };
}

/** The radar panel's counts, from the state's parts. Pure. `eligible`: members with the radar on and a function and IFP. */
export function radarStats(
  r: RadarState | undefined,
  signals: { name: string; at: string }[],
  profiles: Record<string, RadarPrefsStored>,
  eligible: number,
  nowMs: number,
): RadarStats {
  const DAY = 24 * 60 * 60 * 1000;
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const out: RadarStats = { on: eligible, off: 0, sentToday: 0, sent7: 0, opens7: 0, clicks7: 0, clicks: 0, lastRunAt: r?.lastRunAt ?? null };
  // Off: the email is off (Slack can still be on: Notifications sets the two apart).
  for (const p of Object.values(profiles)) if (radarPrefs(p).email === "off") out.off++;
  for (const x of signals) {
    if (!x.name.startsWith("radar_")) continue;
    const age = nowMs - Date.parse(x.at);
    const week = age < 7 * DAY;
    if (x.name === "radar_sent") {
      if (x.at.slice(0, 10) === today) out.sentToday++;
      if (week) out.sent7++;
    } else if (x.name === "radar_opened" && week) out.opens7++;
    else if (x.name === "radar_clicked") {
      out.clicks++;
      if (week) out.clicks7++;
    }
  }
  return out;
}
