/**
 * When a trial (or anything with an end) ends, said one way everywhere (QA audit DATA-1/DATA-6: Home said "ends
 * tomorrow", Plan said "Ends December 10" and "last day", Credits said "1 day left", all at once).
 *
 * One definition: the days left are calendar days between the member's own today and the end's day, both read in the
 * member's time zone (lib/localDay.ts). 0 is today, 1 is tomorrow. Every screen takes its words from here:
 *
 *   endOn(iso)      { days, day, when, ends, left }
 *   trialEnd(plan)  the same for a member's trial, or null off the trial
 *
 *   whenDay adds the day to a relative word: "today, December 10", "tomorrow, December 11", "on December 15".
 *   days 0   when "today"           ends "ends today"      left "last day"
 *   days 1   when "tomorrow"        ends "ends tomorrow"   left "1 day left"
 *   days 5   when "on December 15"  ends "ends in 5 days"  left "5 days left"
 *
 * The server's own count (lib/plan.ts trialDaysLeft: whole 24 hours left, 1 on the last one) is the fallback only
 * when the end's time isn't known; server emails still use it, having no member time zone.
 */
import { localDay, memberTimeZone } from "./localDay";

export interface EndWords {
  /** Calendar days from the member's today to the end's day: 0 today, 1 tomorrow. Never below 0. */
  days: number;
  /** "December 10", with the year only when it's another year's and more than YEAR_SAID_DAYS off. "" when the end's time isn't known. */
  day: string;
  /** After "ends": "today", "tomorrow", "on December 15". */
  when: string;
  /** "ends today", "ends tomorrow", "ends in 5 days". */
  ends: string;
  /** "last day", "1 day left", "5 days left". */
  left: string;
  /** After "ends", with the day beside a relative word: "today, December 10", "tomorrow, December 11", "on December 15". */
  whenDay: string;
}

/** Up to this many days off, a day in the next year needs no year: "January 1, in 10 days" can only be one day. */
const YEAR_SAID_DAYS = 60;

const dayNumber = (ymd: string) => Math.round(Date.parse(`${ymd}T00:00:00Z`) / 86_400_000);

function words(days: number, day: string): EndWords {
  return {
    days,
    day,
    when: days <= 0 ? "today" : days === 1 ? "tomorrow" : day ? `on ${day}` : `in ${days} days`,
    ends: days <= 0 ? "ends today" : days === 1 ? "ends tomorrow" : `ends in ${days} days`,
    left: days <= 0 ? "last day" : days === 1 ? "1 day left" : `${days} days left`,
    whenDay: days <= 0 ? `today${day ? `, ${day}` : ""}` : days === 1 ? `tomorrow${day ? `, ${day}` : ""}` : day ? `on ${day}` : `in ${days} days`,
  };
}

/** The end at `iso`, as the member living in `tz` reads it at `nowMs`. Null when `iso` is no date. */
export function endOn(iso: string | null | undefined, nowMs: number = Date.now(), tz: string = memberTimeZone()): EndWords | null {
  const at = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(at)) return null;
  const days = Math.max(0, dayNumber(localDay(at, tz)) - dayNumber(localDay(nowMs, tz)));
  let day = "";
  try {
    const sameYear = localDay(at, tz).slice(0, 4) === localDay(nowMs, tz).slice(0, 4);
    day = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "long", day: "numeric", ...(sameYear || days <= YEAR_SAID_DAYS ? {} : { year: "numeric" }) }).format(new Date(at));
  } catch {
    day = new Date(at).toISOString().slice(0, 10);
  }
  return words(days, day);
}

/** A member's trial end, or null off the trial. Without the end's time, the server's count: 1 reads as the last day, ending tomorrow at the latest. */
export function trialEnd(plan: { name?: string | null; trialEndsAt?: string | null; trialDaysLeft?: number | null } | null | undefined, nowMs: number = Date.now(), tz: string = memberTimeZone()): EndWords | null {
  if (!plan || plan.name !== "trial") return null;
  // An end already behind the clock can't be a running trial's: the server's count stands.
  const e = plan.trialEndsAt && Date.parse(plan.trialEndsAt) > nowMs ? endOn(plan.trialEndsAt, nowMs, tz) : null;
  if (e) return e;
  const n = plan.trialDaysLeft;
  if (!n || n < 1) return null;
  return n === 1 ? { ...words(1, ""), left: "last day" } : words(n, "");
}

/**
 * The one sentence for a trial's end (owner screenshot audit, 2026-12-11: Home said "ends in 3 days", Plan and billing
 * "It ends on December 14", Credits "Ends on December 14", the plans sheet "ends on December 14"). Every screen that
 * says when the trial ends in a sentence says it this way, with the day and how long is left:
 *
 *   "Your Close trial ends today, December 11."
 *   "Your Close trial ends tomorrow, December 12."
 *   "Your Close trial ends on December 14, in 3 days."
 *
 * `name` is the trial's name (lib/billing/rules.ts TRIAL_NAME). Null off the trial.
 */
export function trialEndLine(plan: Parameters<typeof trialEnd>[0], name: string, nowMs: number = Date.now(), tz: string = memberTimeZone()): string | null {
  const e = trialEnd(plan, nowMs, tz);
  if (!e) return null;
  return `Your ${name} ends ${endsClause(e)}.`;
}
/** The part after "ends" in trialEndLine: "today, December 11", "tomorrow, December 12", "on December 14, in 3 days". */
export const endsClause = (e: EndWords): string => (e.days <= 1 || !e.day ? e.whenDay : `${e.whenDay}, in ${e.days} days`);

/** "until your trial ends on December 14" (or "today, December 11"), for a perk that lasts the trial. Null off the trial. One wording with trialEndLine. */
export function untilTrialEnds(plan: Parameters<typeof trialEnd>[0], nowMs: number = Date.now(), tz: string = memberTimeZone()): string | null {
  const e = trialEnd(plan, nowMs, tz);
  return e ? `until your trial ends ${e.whenDay}` : null;
}

/**
 * The full days left before the first charge, counted as checkout counts them (whole 24 hours, so a trial started this
 * morning shows 13, not 14). Null when no day is left. Tester report 2026-12-12: checkout said "13 days free" while the
 * app and the landing said a 14-day trial, so the plans say the trial's remaining days, never a fresh 14.
 */
export function fullDaysLeft(iso: string | null | undefined, nowMs: number = Date.now()): number | null {
  const at = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(at)) return null;
  const n = Math.floor((at - nowMs) / 86_400_000);
  return n >= 1 ? n : null;
}

/** "Checkout shows your trial's remaining 13 days free, not a new 14." Null when no full day is left. */
export function checkoutDaysLine(iso: string | null | undefined, trialDays: number, nowMs: number = Date.now()): string | null {
  const n = fullDaysLeft(iso, nowMs);
  if (n === null) return null;
  return `Checkout shows your trial's remaining ${n} ${n === 1 ? "day" : "days"} free${n < trialDays ? `, not a new ${trialDays}` : ""}.`;
}
