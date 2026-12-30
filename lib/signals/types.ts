/**
 * My signal engine (RN_SIGNALS, lib/signals/flag.ts): the shapes, the words and the pure rules. No I/O
 * and relative imports only, so the server (lib/signals/index.ts), the page (app/post/ui3/ActNow.tsx)
 * and scripts/test-signals.mts all read the same thing.
 *
 * Two layers a fractional builds for themselves:
 *   1. Fit: which companies fit me (lib/idealClient.ts, the bands "Strong opportunity", "Good
 *      opportunity", "Worth watching"). It changes slowly and learns from the member's clients.
 *   2. Signals (this file): which of those to approach now, because something is happening there.
 *      Crystal Ball finds the signals (lib/radar/signals.ts); the member picks which ones count, how
 *      long each stays fresh, and the rules a company has to pass to be on their Act now list.
 *
 * Merlin finds and drafts; the member sends. Nothing here sends anything to a company or a person.
 * Counts and words only: no score, no percentage, no odds.
 */
import type { RadarKind } from "../radar/types";
import type { FitBand } from "../idealClient";
import { introThere, someoneThere } from "../paths/tieWords";

/** The signal kinds in the order the settings list them: the ones members ask for most first. */
export const SIGNAL_KINDS: RadarKind[] = ["seat", "funding", "arrival", "departure", "role", "sales-build", "adjacent", "team-build", "rehire", "tenure", "headcount", "gap", "investor-new-company", "investor-add-on"];

/** Each kind in plain words: its name in the settings and one line on what it is. */
export const SIGNAL_NAMES: Record<RadarKind, { name: string; sub: string }> = {
  seat: { name: "A fractional seat ended", sub: "A fractional seat in your function ended there." },
  funding: { name: "Raised funding", sub: "A new round, from its SEC filing." },
  arrival: { name: "A new leader joined", sub: "A new leader on its own website, in a function that often brings yours." },
  departure: { name: "A leader is no longer listed", sub: "A leader in your function is no longer on its team page." },
  role: { name: "Posted a fractional role in my function", sub: "An open fractional role in your function." },
  "sales-build": { name: "Building a sales team", sub: "Its first sales hires, or a jump in them, on its careers page." },
  adjacent: { name: "Hired a fractional next to my function", sub: "A fractional leader in a function that often comes before yours." },
  "team-build": { name: "Hiring a team in my function", sub: "A burst of full-time hires in your function." },
  rehire: { name: "Had a fractional before", sub: "A fractional seat there ended a few months ago." },
  tenure: { name: "A fractional seat is a year in", sub: "A fractional seat like yours reached the months seats usually last." },
  headcount: { name: "Grew into a bigger size", sub: "Its headcount moved up a size band." },
  gap: { name: "No leader in my function", sub: "Its own team page lists nobody leading your function." },
  "leader-seat": { name: "Posted a leader role", sub: "A full-time leader role in your function, on its careers page." },
  "first-seats": { name: "Posted a first hire", sub: "Its first role in a function, on its careers page." },
  "rapid-hiring": { name: "Hiring fast", sub: "Its open roles jumped in 30 days." },
  "first-managers": { name: "Posted first managers", sub: "Its first manager roles in a team." },
  "gtm-ai": { name: "Posted a GTM engineer role", sub: "A first GTM engineer or automation role." },
  migration: { name: "Moving systems", sub: "Roles that name a CRM, billing or finance system move." },
  "leader-change": { name: "Changed its CEO or a leader", sub: "A new CEO or leader on its own website." },
  "second-raise": { name: "Raised again", sub: "A second raise in 18 months, from its SEC filings." },
  regulated: { name: "Works under regulation", sub: "Regulated work named on its own website." },
  trust: { name: "Starting compliance work", sub: "A first security or compliance role, or a compliance claim." },
  plg: { name: "Moving to product-led", sub: "Its website changed to product-led sales." },
  "partner-program": { name: "Starting a partner program", sub: "A partner program or first partnerships role." },
  "connection-moved": { name: "Someone I know moved there", sub: "From your own connections file, seen only by you." },
  "member-need": { name: "A member heard of a need", sub: "A fellow member reported a need there." },
  "seat-need": { name: "A leader seat taking shape", sub: "Several signs together, with no leader in your function listed." },
  "stale-seat": { name: "A sales leader search still open", sub: "A sales leader role open 60 days or reposted." },
  "people-move": { name: "Someone I worked with moved there", sub: "From people at your own past seats, seen only by you." },
  "investor-new-company": { name: "An investor bought it", sub: "A private equity or venture firm added it to its portfolio." },
  "investor-add-on": { name: "Added a company", sub: "Its owner added another company to it, as its portfolio page says." },
};

/**
 * How long each kind stays fresh by default, in days: Crystal Ball's own windows where it has one
 * (an open role is new for 14 days, an ended seat is news for 6 months: lib/radar/signals.ts
 * POSTED_WITHIN_MS and END_FRESH_MONTHS; funding as far back as the filings' history reads, 90 days),
 * else Crystal Ball's longest range, the last 30 days.
 */
export const FRESH_DEFAULT: Record<RadarKind, number> = {
  seat: 180,
  funding: 90,
  arrival: 30,
  departure: 30,
  role: 14,
  "sales-build": 30,
  adjacent: 30,
  "team-build": 30,
  rehire: 30,
  tenure: 30,
  headcount: 30,
  gap: 30,
  "leader-seat": 30,
  "first-seats": 30,
  "rapid-hiring": 30,
  "first-managers": 30,
  "gtm-ai": 30,
  migration: 30,
  "leader-change": 60,
  "second-raise": 90,
  regulated: 30,
  trust: 30,
  plg: 30,
  "partner-program": 30,
  "connection-moved": 90,
  "member-need": 30,
  "seat-need": 30,
  "stale-seat": 30,
  "people-move": 90,
  "investor-new-company": 30,
  "investor-add-on": 30,
};
export const FRESH_MIN = 1;
export const FRESH_MAX = 365;
/** The fresh-days a member picks from (the settings' select), and any whole number in range from a client. */
export const FRESH_CHOICES = [7, 14, 30, 60, 90, 180, 365] as const;

/** How well a company has to fit: the bands already shown everywhere (never a percentage). */
export type FitRule = "strong" | "good" | "any";
export const FIT_RULES: FitRule[] = ["good", "strong", "any"];
export const FIT_RULE_WORDS: Record<FitRule, string> = { strong: "Strong opportunity only", good: "Good opportunity or better", any: "Any fit" };
/** At most this many signals at once can be asked for. */
export const MIN_SIGNALS_MAX = 5;

export type PresetKey = "seat" | "money" | "leader" | "all";
export const PRESETS: { key: PresetKey; name: string; sub: string; kinds: RadarKind[] }[] = [
  { key: "seat", name: "Seat just opened", sub: "A fractional seat ended, a leader is off the team page, a seat is a year in, or they had one before.", kinds: ["seat", "departure", "tenure", "rehire"] },
  { key: "money", name: "New money", sub: "Raised funding, building a sales team, hiring a team, or grew.", kinds: ["funding", "sales-build", "team-build", "headcount"] },
  { key: "leader", name: "New leader", sub: "A new leader joined, or one is off the team page.", kinds: ["arrival", "departure"] },
  { key: "all", name: "Everything", sub: "Every signal Merlin watches for.", kinds: SIGNAL_KINDS },
];

export interface KindPref {
  on: boolean;
  /** How long a signal of this kind stays fresh, in days. */
  days: number;
}
/** A member's "My signals" (State.actnow[memberId].prefs). */
export interface SignalPrefs {
  kinds: Record<RadarKind, KindPref>;
  fit: FitRule;
  /** At least this many fresh signals at once (of the chosen kinds). */
  min: number;
  /** Only where I have a way in. */
  wayIn: boolean;
  /**
   * Leave out companies in my pipeline past Target, and companies I hid. The member's own clients are always left out
   * (lib/table.ts memberOwnCompanyIds): the old "Leave out my clients" switch did nothing and is gone (owner 2026-12-08).
   * A saved `clients` from before is read by nothing; cleanPrefs drops it on the next save.
   */
  exclude: { pipeline: boolean; hidden: boolean };
  /** Every Monday, tell me who entered Act now this week (bell, and email and Slack where alerts go). */
  weekly: boolean;
  /** The preset they started from, while nothing in the kinds changed since. */
  preset: PresetKey | null;
}

export function presetKinds(key: PresetKey, days?: Partial<Record<RadarKind, number>>): Record<RadarKind, KindPref> {
  const on = new Set(PRESETS.find((p) => p.key === key)?.kinds ?? SIGNAL_KINDS);
  return Object.fromEntries(SIGNAL_KINDS.map((k) => [k, { on: on.has(k), days: days?.[k] ?? FRESH_DEFAULT[k] }])) as Record<RadarKind, KindPref>;
}
export const DEFAULT_PREFS = (): SignalPrefs => ({ kinds: presetKinds("all"), fit: "good", min: 1, wayIn: false, exclude: { pipeline: true, hidden: true }, weekly: false, preset: "all" });

const int = (v: unknown, min: number, max: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : d;
};
/** The preset these kinds still are, or null once a kind was changed by hand. */
export function presetOf(kinds: Record<RadarKind, KindPref>): PresetKey | null {
  for (const p of PRESETS) if (SIGNAL_KINDS.every((k) => kinds[k].on === p.kinds.includes(k))) return p.key;
  return null;
}
/**
 * Prefs as a client sent them, checked and cleaned: unknown keys go, every kind is there, days in
 * range, the fit one of the rules. A preset asked for ({ preset: "money" }) sets the kinds' switches
 * and keeps their days. Never throws.
 */
export function cleanPrefs(raw: unknown, cur: SignalPrefs = DEFAULT_PREFS()): SignalPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rk = (r.kinds && typeof r.kinds === "object" ? r.kinds : {}) as Record<string, unknown>;
  const kinds = {} as Record<RadarKind, KindPref>;
  for (const k of SIGNAL_KINDS) {
    const x = (rk[k] && typeof rk[k] === "object" ? rk[k] : {}) as Record<string, unknown>;
    const was = cur.kinds?.[k] ?? { on: true, days: FRESH_DEFAULT[k] };
    kinds[k] = { on: typeof x.on === "boolean" ? x.on : !!was.on, days: int(x.days ?? was.days, FRESH_MIN, FRESH_MAX, FRESH_DEFAULT[k]) };
  }
  const asked = PRESETS.find((p) => p.key === r.preset)?.key ?? null;
  const set = asked ? presetKinds(asked, Object.fromEntries(SIGNAL_KINDS.map((k) => [k, kinds[k].days]))) : kinds;
  const ex = (r.exclude && typeof r.exclude === "object" ? r.exclude : {}) as Record<string, unknown>;
  const was = cur.exclude ?? { pipeline: true, hidden: true };
  return {
    kinds: set,
    fit: FIT_RULES.includes(r.fit as FitRule) ? (r.fit as FitRule) : FIT_RULES.includes(cur.fit) ? cur.fit : "good",
    min: int(r.min ?? cur.min, 1, MIN_SIGNALS_MAX, 1),
    wayIn: typeof r.wayIn === "boolean" ? r.wayIn : !!cur.wayIn,
    exclude: {
      pipeline: typeof ex.pipeline === "boolean" ? ex.pipeline : was.pipeline !== false,
      hidden: typeof ex.hidden === "boolean" ? ex.hidden : was.hidden !== false,
    },
    weekly: typeof r.weekly === "boolean" ? r.weekly : !!cur.weekly,
    preset: presetOf(set),
  };
}

/* ---------- what is kept per member ---------- */

/** "Not now" (back when its signals go stale, or a new signal comes) and "Not a fit" (until brought back). */
export interface ActNowHide {
  r: "notnow" | "nofit";
  at: string;
  /** Not now: hidden until this day (YYYY-MM-DD), the last day its fresh signals stay fresh. */
  until?: string;
  /** Not now: the signals there when it was hidden (a new one brings it back early). */
  keys?: string[];
}
/** One company on the list when Merlin last looked (internal id -> when it entered and the signals it had). */
export interface ActNowIn {
  at: string;
  keys: string[];
}
export interface ActNowMember {
  prefs?: SignalPrefs;
  /** Internal company id -> hidden from Act now. Never leaves the server keyed this way. */
  hide?: Record<string, ActNowHide>;
  /** The list as the last look saw it (the workflow trigger and the weekly summary read it). */
  inList?: Record<string, ActNowIn>;
  /** Companies that left the list, with the signals they had: they enter again only with a new signal. */
  gone?: Record<string, { at: string; keys: string[] }>;
  /** Who entered, for the weekly summary: kept ENTERED_DAYS. */
  entered?: { c: string; at: string }[];
  /** The last look (ISO), and the Monday (YYYY-MM-DD) the weekly summary last went out for. */
  lookAt?: string;
  weeklyFor?: string;
}
export interface ActNowState {
  /** The last tick (ISO). */
  tickAt?: string;
  members: Record<string, ActNowMember>;
}
export const ACTNOW_LIMITS = { hide: 500, inList: 500, gone: 1000, goneDays: 120, entered: 300, enteredDays: 30 } as const;
/** The tick looks at most this often. */
export const TICK_MS = 60 * 60 * 1000;

/* ---------- what goes to the browser ---------- */

export interface ActNowChip {
  kind: RadarKind;
  /** "Seat ended 3 weeks ago", "Raised a round on Nov 12". */
  words: string;
  /** The day it is dated by (YYYY-MM-DD). */
  at: string;
}
export interface ActNowRow {
  /** The company's public id, as the member's table has it. */
  id: string;
  /** Its name, only where the member's plan shows it. Absent for a company locked for them. */
  name?: string;
  /** A locked company described by its free facts ("A SaaS company · 51-200 people · Texas, US"). Never its name. */
  about: string;
  locked: boolean;
  fit: { band: FitBand; n: number; of: number };
  /** The fresh signals, newest first. */
  chips: ActNowChip[];
  /** Ways in through people the member knows: counts and the best one's strength. Never a name. */
  way: { n: number; first: number; strength: string; /** PathsView.counts: who may be asked, and who the member knows there. */ ask?: number; know?: number } | null;
  /** Why it is here, in one line: "Good opportunity, seat ended 3 weeks ago, you know someone there". */
  why: string;
  /** The newest signal's day. */
  newest: string;
  /** Already in the member's pipeline at Target. */
  inPipe?: true;
}
export interface ActNowView {
  on: true;
  prefs: SignalPrefs;
  /** They named a function (Crystal Ball needs one), and an ideal client (fit needs one). */
  ready: boolean;
  icp: boolean;
  rows: ActNowRow[];
  /** Counts only. */
  counts: { companies: number; signals: number; notFit: number; notNow: number };
  /** How the list was cut (actNowCut): Strong fits only, or the best ACT_NOW_TOP by fit. Absent on an empty list. */
  cut?: ActNowCut;
  /** The trial has opened today's companies (TRIAL_OPENS_DAILY): the rest are described, not named, until tomorrow. */
  trialCap?: true;
  today: string;
}

/* ---------- words ---------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = 86_400_000;
const dayMs = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
/** Whole days from `day` to `today` (both YYYY-MM-DD). */
export const daysAgo = (day: string, today: string) => Math.round((dayMs(today) - dayMs(day)) / DAY);
export const addDays = (day: string, n: number) => new Date(dayMs(day) + n * DAY).toISOString().slice(0, 10);
/**
 * When, in words: "today", "yesterday", "4 days ago", "3 weeks ago", "on Nov 12" (and the year when
 * it isn't this one). A month-only date (a seat's end month) says "in Oct", or "this month". `dated`:
 * past a week, the day itself ("on Nov 12"), never weeks.
 */
export function whenWords(day: string, today: string, month = false, dated = false): string {
  const [y, m, d] = day.split("-").map(Number);
  const ty = Number(today.slice(0, 4));
  if (month) return day.slice(0, 7) === today.slice(0, 7) ? "this month" : `in ${MONTHS[m - 1]}${y !== ty ? ` ${y}` : ""}`;
  const n = daysAgo(day, today);
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  if (n < 7) return `${n} days ago`;
  if (n < 28 && !dated) return Math.floor(n / 7) === 1 ? "last week" : `${Math.floor(n / 7)} weeks ago`;
  return `on ${MONTHS[m - 1]} ${d}${y !== ty ? `, ${y}` : ""}`;
}

const TEAM: Record<string, string> = { Marketing: "marketing", Technology: "engineering", Finance: "finance", People: "people", "Customer Success": "customer success" };
const fnW = (fn: string | null | undefined) => (fn && fn !== "Other" ? `${fn} ` : "");
/** A signal as a chip: what happened and when, never naming the company or anyone. */
export function chipWords(x: { kind: RadarKind; fn?: string | null; at: string; month?: boolean; months?: number | null; sizeTo?: string | null }, today: string): string {
  // A raise is dated by its filing's day: "on Nov 12" once it is a week old.
  const w = whenWords(x.at, today, x.month, x.kind === "funding");
  switch (x.kind) {
    case "seat":
      return `${fnW(x.fn)}seat ended ${w}`.replace(/^./, (c) => c.toUpperCase());
    case "funding":
      return `Raised a round ${w}`;
    case "arrival":
      return `New ${fnW(x.fn)}leader ${w}`;
    case "departure":
      return `${fnW(x.fn)}leader off the team page ${w}`.replace(/^./, (c) => c.toUpperCase());
    case "role":
      return `Posted a fractional ${fnW(x.fn)}role ${w}`;
    case "sales-build":
      return `Building a sales team, posted ${w}`;
    case "adjacent":
      return `Hired a fractional ${fnW(x.fn)}leader ${w}`;
    case "team-build":
      return `Hiring a ${x.fn ? TEAM[x.fn] ?? x.fn.toLowerCase() : ""} team, posted ${w}`.replace("a  team", "a team");
    case "rehire":
      return `Had a fractional ${fnW(x.fn)}leader until ${w.replace(/^in /, "")}`;
    case "tenure":
      return `Fractional ${fnW(x.fn)}seat reached ${x.months ?? 12} months ${w}`;
    case "headcount":
      return `Grew to ${x.sizeTo ?? "a bigger size"} people ${w}`;
    case "gap":
      return `No ${fnW(x.fn)}leader on their team page, seen ${w}`;
    case "investor-new-company":
      return `Joined an investor's portfolio ${w}`;
    case "investor-add-on":
      return `Added a company under its owner ${w}`;
    default:
      return `${SIGNAL_NAMES[x.kind].name} ${w}`;
  }
}
const lowerFirst = (v: string) => (/^[A-Z](?![A-Z])/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v);
/** Why a company is on the list, in one line: its fit, its newest signal, and a way in when there is one. */
export function whyLine(band: FitBand, client: boolean, first: string, way: ActNowRow["way"]): string {
  const fit = client ? "Your client" : band;
  const w = way && way.n > 0 ? (lowerFirst(way.first > 0 ? someoneThere(!!way.know) : introThere({ n: 1, touch: way.ask ? 1 : 0 }))) : null;
  return [fit, lowerFirst(first), w].filter(Boolean).join(", ");
}

/* ---------- the rules (pure) ---------- */

/** One signal at a company, as the rules read it. */
export interface RuleSignal {
  key: string;
  kind: RadarKind;
  /** The day it is dated by (YYYY-MM-DD). */
  at: string;
}
/** One company with what the rules read about it. */
export interface RuleCompany {
  signals: RuleSignal[];
  band: FitBand;
  client: boolean;
  /** In the member's pipeline: its stage ("reach" is Target), or null. */
  stage: string | null;
  hiddenByMember: boolean;
  /** Ways in through people the member knows. */
  ways: number;
  hide?: ActNowHide | null;
}
/** A signal is fresh: its kind is on, and it is dated within the kind's days (and not after today). */
export const freshFor = (prefs: SignalPrefs, today: string) => (x: RuleSignal) => {
  const k = prefs.kinds[x.kind];
  if (!k?.on) return false;
  const n = daysAgo(x.at, today);
  return n >= 0 && n <= k.days;
};
const BAND_OK: Record<FitRule, (b: FitBand) => boolean> = {
  strong: (b) => b === "Strong opportunity",
  good: (b) => b === "Strong opportunity" || b === "Good opportunity",
  any: () => true,
};
/**
 * Act now is a short list, never nearly every company (production audit: 136 of 137 passed "Good or better"). With an
 * ideal client that names at least ACT_NOW_STRONG_MIN criteria (enough for a Strong fit) and a fit rule other than Any
 * fit, it keeps the Strong fits only; otherwise (fewer criteria, or Any fit) the best ACT_NOW_TOP by fit. Either way the
 * list is sorted by fit, best first (lib/idealClient.ts fitOrder, the order every list uses), then the newest signal.
 */
export type ActNowCut = "strong" | "top";
export const ACT_NOW_TOP = 10;
export const ACT_NOW_STRONG_MIN = 3;
export const ACT_NOW_CUT_WORDS: Record<ActNowCut, string> = { strong: "Strong fits only", top: `Your ${ACT_NOW_TOP} best fits` };
export function actNowCut<R extends { fit: { band: FitBand }; newest: string; id: string }>(rows: readonly (R & { order: number })[], asked: number, rule: FitRule): { rows: (R & { order: number })[]; cut: ActNowCut } {
  const byFit = [...rows].sort((a, b) => b.order - a.order || b.newest.localeCompare(a.newest) || a.id.localeCompare(b.id));
  if (asked >= ACT_NOW_STRONG_MIN && rule !== "any") return { rows: byFit.filter((r) => r.fit.band === "Strong opportunity"), cut: "strong" };
  return { rows: byFit.slice(0, ACT_NOW_TOP), cut: "top" };
}
/** "Not now" still holds: before its day, and no signal came since it was set. */
export function notNowHolds(h: ActNowHide | null | undefined, fresh: RuleSignal[], today: string): boolean {
  if (!h || h.r !== "notnow") return false;
  if (h.until && today > h.until) return false;
  const had = new Set(h.keys ?? []);
  return !fresh.some((x) => !had.has(x.key));
}
/**
 * Why a company is not on the list, or null when it passes every rule: the fresh signals of the
 * chosen kinds (at least `min`), the fit band, a way in when asked, and what is left out.
 */
export function ruleMiss(c: RuleCompany, prefs: SignalPrefs, today: string): string | null {
  const fresh = c.signals.filter(freshFor(prefs, today));
  if (!fresh.length) return "no fresh signal";
  if (new Set(fresh.map((x) => x.key)).size < prefs.min) return "too few signals";
  if (c.hide?.r === "nofit") return "not a fit";
  if (notNowHolds(c.hide, fresh, today)) return "not now";
  // A company that is the member's own work (a client now or before, a won deal, a case) is never a prospect, whatever the fit rule.
  if (c.client) return "your client";
  if (prefs.exclude.pipeline && c.stage && c.stage !== "reach") return "in your pipeline";
  if (prefs.exclude.hidden && c.hiddenByMember) return "hidden";
  if (!c.client && !BAND_OK[prefs.fit](c.band)) return "fit";
  if (prefs.wayIn && c.ways <= 0) return "you don't know anyone there";
  return null;
}
/** The day "Not now" lasts until: the last day any of the company's fresh signals stays fresh. */
export function notNowUntil(signals: RuleSignal[], prefs: SignalPrefs, today: string): string {
  const fresh = signals.filter(freshFor(prefs, today));
  const ends = fresh.map((x) => addDays(x.at, prefs.kinds[x.kind].days));
  return ends.sort().pop() ?? today;
}
