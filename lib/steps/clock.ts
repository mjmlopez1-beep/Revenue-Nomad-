/**
 * One clock and one rule for a visit, for every admin page (app/post/admin3, lib/admin3.ts, lib/steps/read.ts), so that they agree.
 *
 * CLOCK. Days, weeks and times are New York's, whoever looks and wherever the server runs.
 * A VISIT. Anything they did in Merlin, in the app or from Claude or ChatGPT, until 30 quiet minutes. It belongs to the day it started.
 * THE LAST ONE. Two places know of it: the recorded steps, and the member's own "last seen" (State.seen, written at most every
 * 6 hours, and the only one for anyone whose steps Merlin doesn't record). The recorded one counts, unless they were seen
 * more than 30 minutes after it ended: that is a visit of its own, with no steps on file (withSeen).
 * No Node imports: the pages, the server and the tests read it as it is.
 */
import { DEFAULT_TZ } from "../cadence/core";
export { day, when } from "../nyTime";
import { VISIT_QUIET_MS } from "./spec";
import type { Visit } from "./words";

const DAY = 86_400_000;
const at = (t: string | number) => new Date(t);
const fmt = (o: Intl.DateTimeFormatOptions, tz = DEFAULT_TZ, loc = "en-US") => new Intl.DateTimeFormat(loc, { ...o, timeZone: tz });
const KEY = fmt({ year: "numeric", month: "2-digit", day: "2-digit" }, DEFAULT_TZ, "en-CA");
const WEEKDAY = fmt({ weekday: "short", month: "short", day: "numeric" });
const CLOCK = fmt({ hour: "numeric", minute: "2-digit" });

/** The day of a moment: "2026-12-23". */
export const dayKey = (t: string | number): string => KEY.format(at(t));
/** The day `n` days before a day. */
export const daysBefore = (key: string, n: number): string => at(Date.parse(key) - n * DAY).toISOString().slice(0, 10);
export const clock = (iso: string): string => CLOCK.format(at(iso));
const near = (iso: string, now: number) => { const k = dayKey(iso); const t = dayKey(now); return k >= t ? "Today" : k === daysBefore(t, 1) ? "Yesterday" : null; };
export const dayName = (iso: string, now: number): string => near(iso, now) ?? WEEKDAY.format(at(iso));

/** When a day begins. */
export const dayStart = (key: string): number => [4, 5].map((h) => Date.parse(`${key}T0${h}:00:00Z`)).find((t) => dayKey(t) === key && dayKey(t - 1) !== key) ?? Date.parse(`${key}T05:00:00Z`);
/** The Monday of a moment's week, `back` weeks before it. */
export const mondayKey = (t: number, back = 0): string => { const k = dayKey(t); return daysBefore(k, ((at(k).getUTCDay() + 6) % 7) + 7 * back); };
/** The Product page, a problem's page and a person's "What got in the way" look at the same days: this week and the four before. */
export const PROBLEM_WEEKS = 5;
export const stepsFrom = (nowMs: number): number => dayStart(mondayKey(nowMs, PROBLEM_WEEKS - 1));

/* ---------- time ---------- */

/**
 * TIME IN MERLIN. Nobody can see whether an open tab is being read, so only the stretches between two steps count, each up to
 * STRETCH_MS. It is always said as "about". One step alone has no length: that is null, never 0 minutes. What was asked from
 * Claude or ChatGPT is no time in Merlin. timeSql (read.ts) says the same over the rows; scripts/test-admin-steps.mts holds
 * the two together.
 */
export const STRETCH_MS = 5 * 60_000;
/** A visit's time, in ms, or null when it can't be told. */
export function visitTime(v: Pick<Visit, "app" | "rows">): number | null {
  if (v.app === "connector") return null;
  let ms = 0;
  for (let i = 1; i < v.rows.length; i++) ms += Math.min(STRETCH_MS, Math.max(0, Date.parse(v.rows[i].at) - Date.parse(v.rows[i - 1].at)));
  return ms || null;
}
/** "Under a minute", "24 minutes", "2.5 hours". */
export function timeWords(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 1) return "Under a minute";
  if (m < 90) return m === 1 ? "1 minute" : `${m} minutes`;
  return `${(Math.round(m / 30) / 2).toLocaleString("en-US")} hours`;
}
export const aboutWords = (ms: number): string => timeWords(ms).replace(/^(?=\d)/, "About ");
/** When New York's month began. */
export const monthStart = (nowMs: number): number => dayStart(`${dayKey(nowMs).slice(0, 7)}-01`);
/** One person's time, or everyone's, in ms. Null: no visit. 0: only visits too short to tell. */
export interface Spent { today: number | null; week: number | null; month: number | null }

/* ---------- the last visit ---------- */

/** A recorded visit's start and end, in ms. */
export interface Span { from: number; to: number }
const later = (seen: string | null | undefined, to: number) => !!seen && Date.parse(seen) - to > VISIT_QUIET_MS;
/** When the last visit started. */
export const lastVisitAt = (seen: string | null | undefined, v: Span | undefined): string | null => (!v || later(seen, v.to) ? (seen ?? null) : at(v.from).toISOString());
/** Recorded visits, newest first, with the one they were seen on afterwards, if any. */
export function withSeen(list: Visit[], seen: string | null | undefined): Visit[] {
  if (!list.length || !later(seen, Math.max(...list.map((v) => Date.parse(v.to))))) return list;
  return [{ id: String(Date.parse(seen!)), from: seen!, to: seen!, app: "", via: null, rows: [] }, ...list];
}
