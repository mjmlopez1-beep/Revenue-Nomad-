/**
 * Renewals, pure: when a signed engagement's term ends, when the member is reminded (RENEW_DAYS
 * before), and the fields of the new draft "Start the renewal" makes (the same proposal, its dates
 * moved forward by one term).
 *
 * The end comes from the signed proposal's own fields: term.endDate when it has one, else the
 * start (term.startDate or start.date, else the day it was signed) plus term.initialMonths. With
 * neither, or when the year of a day with none can't be told (termOf), the member is asked once on the signed proposal (lib/close/server.ts setRenewalEnd).
 */

import { dayFrom, dayUpTo } from "../nearDay";

const DAY = 86_400_000;
export const RENEW_DAYS = 30;

/** A date as the member typed it ("June 1, 2027", "2027-06-01"): its day, as YYYY-MM-DD, or null. With no year, `which` of them it is (lib/nearDay.ts), from `at`. */
function dayOfText(raw: string | null | undefined, at: number, which: typeof dayFrom): string | null {
  const t = String(raw ?? "").trim();
  if (!t) return null;
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const ms = iso ? Date.UTC(+iso[1], +iso[2] - 1, +iso[3]) : which(t, at);
  if (ms === null || !Number.isFinite(ms)) return null;
  const d = new Date(ms);
  if (d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100) return null;
  return d.toISOString().slice(0, 10);
}

/** A day plus some months, the day kept where the month has it (Jan 31 + 1 month is Feb 28). */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

const monthsOf = (f: Record<string, string>): number | null => {
  const n = Number(String(f["term.initialMonths"] ?? "").replace(/[^\d.]/g, ""));
  return Number.isInteger(n) && n > 0 && n <= 60 ? n : null;
};

/** An end as it was typed: the first such day after `day` (YYYY-MM-DD) when it has no year. */
export const endAfter = (raw: string | null | undefined, day: string): string | null => dayOfText(raw, Date.parse(`${addDays(day, 1)}T00:00:00Z`), dayFrom);

/** The last start counts for a term still running when it was signed, up to this long after it began. */
const RUNNING_BACK = 180;
/** Else the next start, when it comes this soon: a term about to begin again, or one that is over. */
const NEXT_AHEAD = 120;
const NEXT_AFTER_OVER = 180;

/**
 * A signed proposal's term (YYYY-MM-DD). A start and an end with no year are read together, against the day it was signed:
 *
 *   still running then, begun in the last RUNNING_BACK days    that one: "November 1" to "April 30", signed January 5
 *   the next one begins within NEXT_AHEAD days                 the next one: "January 5" to "January 4", signed December 30
 *   the last one is over, the next within NEXT_AFTER_OVER      the next one
 *
 * In between nobody can say which year is meant (a full year from January 1, signed in August): both are null, and the member is
 * asked for the end once, as when the terms have none.
 */
export function termOf(f: Record<string, string>, signedAt: string): { start: string | null; end: string | null } {
  const signed = signedAt.slice(0, 10);
  const at = Date.parse(`${signed}T00:00:00Z`);
  const months = monthsOf(f);
  const written = f["term.endDate"];
  const endOf = (start: string): string | null => endAfter(written, start) ?? (months ? addMonths(start, months) : null);
  const raw = [f["term.startDate"], f["start.date"]].find((x) => dayOfText(x, at, dayFrom));
  // No start said: the day it was signed, so an end with no year is the first such day after it.
  if (!raw) return { start: signed, end: endOf(signed) };
  const last = dayOfText(raw, at, dayUpTo);
  const next = dayOfText(raw, at, dayFrom);
  // Its year is written, or it is the day it was signed.
  if (last === next) return { start: last, end: endOf(last!) };
  const fixed = dayOfText(written, at, dayUpTo);
  if (fixed && fixed === dayOfText(written, at + 400 * DAY, dayFrom)) {
    // The end's year is written (it reads the same from any day): the start is the last such day before it.
    return { start: dayOfText(raw, Date.parse(`${fixed}T00:00:00Z`) - DAY, dayUpTo), end: fixed };
  }
  const apart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
  const was = last ? endOf(last) : null;
  const ahead = next ? apart(signed, next) : Infinity;
  const running = !!was && was > signed;
  if (last && running && apart(last, signed) <= RUNNING_BACK) return { start: last, end: was };
  if (next && ahead <= (was && was >= signed ? NEXT_AHEAD : NEXT_AFTER_OVER)) return { start: next, end: endOf(next) };
  return { start: null, end: null };
}
export const termEndOf = (f: Record<string, string>, signedAt: string): string | null => termOf(f, signedAt).end;

/** Days from now to the end (negative once it passed). */
export const daysTo = (end: string, nowMs: number) => Math.ceil((Date.parse(`${end}T00:00:00Z`) - nowMs) / DAY);

/** The renewal reminder is due: RENEW_DAYS or fewer to go, not more than 7 days past. */
export const renewalDue = (end: string | null | undefined, nowMs: number) => !!end && daysTo(end, nowMs) <= RENEW_DAYS && daysTo(end, nowMs) >= -7;

const fmt = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
/** "May 31". */
export const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * The renewal draft's fields: the date it is prepared, and the term moved on by one term (the new
 * one starts the day after the old one ends). What the member typed elsewhere stays as it was.
 */
export function renewalFields(f: Record<string, string>, end: string, nowMs: number): Record<string, string> {
  const out = { ...f };
  const months = monthsOf(f);
  const start = addDays(end, 1);
  out["proposal.date"] = fmt(new Date(nowMs).toISOString().slice(0, 10));
  if (f["term.startDate"]) out["term.startDate"] = fmt(start);
  if (f["start.date"]) out["start.date"] = fmt(start);
  if (f["term.endDate"]) {
    // The term that is ending began on the last such day before its end.
    const before = Date.parse(end) - DAY;
    const oldStart = dayOfText(f["term.startDate"], before, dayUpTo) ?? dayOfText(f["start.date"], before, dayUpTo);
    const span = months ?? (oldStart ? Math.max(1, Math.round((Date.parse(end) - Date.parse(oldStart)) / (30.44 * DAY))) : 12);
    out["term.endDate"] = fmt(addMonths(start, span));
  }
  return out;
}

/** "You're on Operator at $12,000 a month." from the signed fields and the option picked, when known. */
export function termsLine(f: Record<string, string>, option: string | null): string | null {
  const fee = String(f["pricing.monthlyFee"] ?? "").trim();
  if (option && fee) return `You're on ${option} at ${fee} a month.`;
  if (fee) return `You're at ${fee} a month.`;
  if (option) return `You're on ${option}.`;
  return null;
}
