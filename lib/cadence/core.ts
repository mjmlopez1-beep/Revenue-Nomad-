/**
 * Merlin's scheduled emails, the pure half (owner, Dec 22, 2026): when each goes in the member's own time zone, and which
 * goes first when the 3 emails in 7 days are tight. lib/cadence/run.ts is the server's half.
 *
 *   crystal   Crystal Ball, Mondays 7 AM. A member who chose it: Monday and Thursday, or every morning.
 *   weekly    the weekly email, Sundays 6 PM
 *   podpicks  a pod that fits, the first Wednesday 9 AM, until the member has been in a pod
 *   toinvite  fractionals to invite, the third Wednesday 9 AM (lib/inviteMonthly.ts)
 *
 * Each has a few hours to go in, and one slot (its local date, or its month) that is ever used once. The two monthly ones
 * try the Thursday and the Friday too when the cap was full. All behind RN_EMAIL_CADENCE=1; off, nothing here runs.
 *
 * The order when the cap is tight: an alert the member set up, Crystal Ball's Monday, the weekly email, Crystal Ball's
 * other days, then the monthly ones. An email only takes a place that none before it in that order needs in the days ahead.
 */
import { CAP_DAYS, CAP_MAX } from "../growCore";
import { thirdWednesday } from "../inviteMonthlyCore";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const cadenceOn = (env: Record<string, string | undefined> = typeof process === "undefined" ? {} : process.env): boolean => env.RN_EMAIL_CADENCE === "1";

export const SCHED_KINDS = ["crystal", "weekly", "podpicks", "toinvite"] as const;
export type SchedKind = (typeof SCHED_KINDS)[number];
export type Every = "daily" | "twice" | "weekly";

/** A member whose time zone Merlin hasn't seen yet: US Eastern. */
export const DEFAULT_TZ = "America/New_York";
export const tzOk = (tz: unknown): tz is string => {
  if (typeof tz !== "string" || !/^[A-Za-z0-9_+\-/]{1,64}$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/* ---------- the member's own clock ---------- */

export interface Local {
  y: number;
  m: number;
  d: number;
  /** 0 Sunday to 6 Saturday. */
  dow: number;
  h: number;
  min: number;
  /** "2027-01-04" */
  date: string;
}
const clocks = new Map<string, Intl.DateTimeFormat>();
export function localOf(nowMs: number, tz: string): Local {
  let f = clocks.get(tz);
  if (!f) clocks.set(tz, (f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" })));
  const p = Object.fromEntries(f.formatToParts(new Date(nowMs)).map((x) => [x.type, Number(x.value)])) as Record<string, number>;
  const at = Date.UTC(p.year, p.month - 1, p.day);
  return { y: p.year, m: p.month, d: p.day, dow: new Date(at).getUTCDay(), h: p.hour, min: p.minute, date: new Date(at).toISOString().slice(0, 10) };
}
/** The moment a local hour of a local date comes in `tz`, daylight saving included. */
export function momentOf(date: string, hour: number, tz: string): number {
  const want = Date.parse(`${date}T00:00:00Z`) + hour * HOUR;
  let t = want;
  for (let k = 0; k < 3; k++) {
    const l = localOf(t, tz);
    t += want - (Date.parse(`${l.date}T00:00:00Z`) + l.h * HOUR + l.min * 60_000);
  }
  return t;
}
const plusDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/* ---------- the slots ---------- */

/** The local hours each may go in: [from, to). It starts with the first look after `from`; a server that was down past `to` skips the slot. */
export const HOURS: Record<SchedKind, readonly [number, number]> = { crystal: [7, 12], weekly: [18, 22], podpicks: [9, 13], toinvite: [9, 13] };
const CRYSTAL_DAYS: Record<Every, readonly number[]> = { weekly: [1], twice: [1, 4], daily: [0, 1, 2, 3, 4, 5, 6] };
/** The day of the month of the first Wednesday (`month` 1 to 12). */
export const firstWednesday = (y: number, month: number) => thirdWednesday(y, month) - 14;
/** A monthly email's days: its Wednesday, the Thursday and the Friday. */
const MONTH_DAYS = 3;

/** Whether `l` is a day this email goes on, and its slot: the local date, or the month. */
function slotOn(kind: SchedKind, l: Pick<Local, "y" | "m" | "d" | "dow" | "date">, every: Every): string | null {
  if (kind === "crystal") return CRYSTAL_DAYS[every].includes(l.dow) ? l.date : null;
  if (kind === "weekly") return l.dow === 0 ? l.date : null;
  const since = l.d - (kind === "podpicks" ? firstWednesday(l.y, l.m) : thirdWednesday(l.y, l.m));
  return since >= 0 && since < MONTH_DAYS ? l.date.slice(0, 7) : null;
}
/** The slot this email may go in at this moment, or null. */
export function slotAt(kind: SchedKind, nowMs: number, tz: string, every: Every = "weekly"): string | null {
  const l = localOf(nowMs, tz);
  const [from, to] = HOURS[kind];
  return l.h >= from && l.h < to ? slotOn(kind, l, every) : null;
}

/** Crystal Ball on a Monday comes before the weekly email; on its other days, after it. */
export const rankOf = (kind: SchedKind, dow: number): number => (kind === "crystal" ? (dow === 1 ? 1 : 3) : kind === "weekly" ? 2 : 4);

export interface Ahead {
  at: number;
  rank: number;
  kind: SchedKind;
  slot: string;
}
/** This member's emails in the `days` after `nowMs`, in time order. `on`: the kinds they get. */
export function aheadOf(nowMs: number, tz: string, on: ReadonlySet<SchedKind>, every: Every, days = CAP_DAYS + 1): Ahead[] {
  const out: Ahead[] = [];
  const first = localOf(nowMs, tz).date;
  for (let k = 0; k <= days; k++) {
    const date = plusDays(first, k);
    const [y, m, d] = date.split("-").map(Number);
    const l = { y, m, d, dow: new Date(`${date}T00:00:00Z`).getUTCDay(), date };
    for (const kind of SCHED_KINDS) {
      if (!on.has(kind)) continue;
      const slot = slotOn(kind, l, every);
      if (!slot) continue;
      const at = momentOf(date, HOURS[kind][0], tz);
      if (at > nowMs) out.push({ at, rank: rankOf(kind, l.dow), kind, slot });
    }
  }
  return out.sort((a, b) => a.at - b.at || a.rank - b.rank);
}

/**
 * May an email of this rank go now? Under the cap now, and with its place still there for every email before it in the
 * order that is due in the 7 days ahead. `sent`: when this member's emails went. `alert`: they set up an alert that has been
 * writing to them, so one place is kept for it.
 */
export function fits(o: { sent: readonly number[]; nowMs: number; rank: number; ahead: readonly Ahead[]; alert?: boolean }): boolean {
  const WEEK = CAP_DAYS * DAY;
  const keep = o.alert ? 1 : 0;
  const near = (t: number) => o.sent.filter((x) => t - x < WEEK && x <= t).length;
  if (near(o.nowMs) + 1 + keep > CAP_MAX) return false;
  const before = o.ahead.filter((a) => a.rank < o.rank && a.at > o.nowMs && a.at - o.nowMs < WEEK);
  // Each has its hours to go in: a place that opens a few minutes into them (last Monday's) is there for it.
  return before.every((u) => near(u.at + 3 * HOUR) + 1 + before.filter((v) => v.at < u.at).length + 1 + keep <= CAP_MAX);
}

/* ---------- what is kept (GrowState.sched) ---------- */

/** One scheduled email: kept before it goes, so it never goes twice. */
export interface Sched {
  k: SchedKind;
  slot: string;
  at: string;
  /** going: marked, on its way (or the process ended there: never again). sent. again: the mailer refused it, tried once more an hour on. */
  s: "going" | "sent" | "again";
  /** Crystal Ball: the picks it showed, as a one-way mark. A second morning with the very same ones sends nothing. */
  sig?: string;
}
export const SCHED_KEEP = 45;
export const schedOf = (g: { sched?: Record<string, Sched[]> } | undefined, id: string): Sched[] => g?.sched?.[id] ?? [];
/** Emails sent, by kind. Counts only. */
export function schedCounts(g: { sched?: Record<string, Sched[]> } | undefined): Record<Exclude<SchedKind, "toinvite">, number> {
  const out = { crystal: 0, weekly: 0, podpicks: 0 };
  for (const x of Object.values(g?.sched ?? {}).flat()) if (x.s === "sent" && x.k !== "toinvite") out[x.k]++;
  return out;
}

/** Said wherever a member picks a pace the cap can hold back. */
export const CAP_WORDS = `Merlin sends you up to ${CAP_MAX} emails a week, all kinds together.`;
