/**
 * The member's own calendar day (trust audit, 2026-12-04): "due today" and "1 day late" are read on
 * the day the member is living, never the server's UTC day. On Thu Dec 3 at 8pm in New York it is
 * already Fri Dec 4 in UTC; a pipeline summary on UTC said "due today" while each card, on the same
 * deals, said "1 day late". Every place that compares a due day to today takes today from here.
 *
 *   localDay(nowMs, tz)  "YYYY-MM-DD" in that time zone (the browser's own when tz is left out)
 *   localMinutes(nowMs, tz)  the minutes since midnight on that day's clock (a call that started an hour ago)
 *   memberTimeZone()     the browser's time zone, or UTC when it can't say
 *   daysSince(iso, nowMs, tz)  whole calendar days from a day or a time on file to today, there (every "3 days ago")
 *   realZone(raw)        a time zone someone sent, as its IANA name, or null when it is none
 *
 * What has no browser to ask (the morning email, Slack, the connector) reads the last zone the member's browser sent,
 * kept in State.zones (lib/table.ts keepZone, zoneOf). UTC only when none is known.
 */

/** A time zone sent from outside, as the IANA name it stands for ("US/Eastern" is "America/New_York"). Null: not one (an offset, a made-up name). */
export function realZone(raw: unknown): string | null {
  if (typeof raw !== "string" || !/^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/.test(raw)) return null;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: raw }).resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** The browser's IANA time zone ("America/New_York"), or "UTC" when it can't say. */
export function memberTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** The calendar day at `nowMs` in `tz` (default: the member's own), as "YYYY-MM-DD". An unknown zone reads as UTC. */
export function localDay(nowMs: number = Date.now(), tz: string = memberTimeZone()): string {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * The member's calendar day of something that happened: a moment ("2026-12-30T02:14:00.000Z") on the day it was for them, Dec 29 in New York.
 * A day already told as one ("2026-12-30") stays that day. Never cut a moment with slice(0, 10): that is the UTC day (outside audit, Dec 30, 2026).
 */
export function dayAt(at: string, tz: string = memberTimeZone()): string {
  const ms = at.length > 10 ? Date.parse(at) : NaN;
  return Number.isFinite(ms) ? localDay(ms, tz) : at.slice(0, 10);
}

/** The zone a signed paper prints its days and times in. A page that says a signed or sealed day says it as the paper does (owner's side, Dec 30, 2026): dayAt(at, PAPER_ZONE). */
export const PAPER_ZONE = "UTC";

/**
 * Whole calendar days from `iso` to today in `tz` (default: the member's own): 0 today, never below. A day on file
 * ("2026-12-19") is that day; a time is the day it was there. Null when it is neither. Every "10 days ago" counts here:
 * one signal read 10 days on Home and 11 in Crystal Ball.
 */
export function daysSince(iso: string | null | undefined, nowMs: number = Date.now(), tz: string = memberTimeZone()): number | null {
  if (!iso) return null;
  const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
  const at = iso.length === 10 ? noon(iso) : Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  // A month alone ("2026-12") is its first day. Like a day on file, it never goes through a zone.
  const day = iso.length < 10 ? new Date(at).toISOString().slice(0, 10) : dayAt(iso, tz);
  return Math.max(0, Math.round((noon(localDay(nowMs, tz)) - noon(day)) / 86_400_000));
}

/** The hour (0 to 23) at `nowMs` in `tz` (default: the member's own). An unknown zone reads as UTC. */
export function localHour(nowMs: number = Date.now(), tz: string = memberTimeZone()): number {
  try {
    const h = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).formatToParts(new Date(nowMs)).find((p) => p.type === "hour")?.value;
    const n = Number(h);
    if (Number.isFinite(n)) return n % 24;
  } catch {
    /* falls through to UTC */
  }
  return new Date(nowMs).getUTCHours();
}

/** The minutes since midnight (0 to 1439) at `nowMs` on the clock of `tz` (default: the member's own). An unknown zone reads as UTC. */
export function localMinutes(nowMs: number = Date.now(), tz: string = memberTimeZone()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date(nowMs));
    const of = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const m = (of("hour") % 24) * 60 + of("minute");
    if (Number.isFinite(m)) return m;
  } catch {
    /* falls through to UTC */
  }
  const d = new Date(nowMs);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** The greeting for the member's own hour (features audit #25): never "Good evening" in the small hours. */
export function greetingAt(hour: number): string {
  return hour < 5 ? "Hello" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
