/**
 * Renewals, pure: when a signed engagement's term ends, when the member is reminded (RENEW_DAYS
 * before), and the fields of the new draft "Start the renewal" makes (the same proposal, its dates
 * moved forward by one term).
 *
 * The end comes from the signed proposal's own fields: term.endDate when it has one, else the
 * start (term.startDate or start.date, else the day it was signed) plus term.initialMonths. With
 * neither, the member is asked once on the signed proposal (lib/close/server.ts setRenewalEnd).
 */

const DAY = 86_400_000;
export const RENEW_DAYS = 30;

/** A date as the member typed it ("June 1, 2027", "2027-06-01"): its day, as YYYY-MM-DD, or null. A date with no year is null: Date.parse would read "January 6" as 2001. */
export function dayOfText(raw: string | null | undefined): string | null {
  const t = String(raw ?? "").trim();
  if (!t || !/\b(?:19|20)\d\d(?!\d)|\d\/\d{2}$/.test(t)) return null;
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const ms = iso ? Date.UTC(+iso[1], +iso[2] - 1, +iso[3]) : Date.parse(`${t} UTC`);
  if (!Number.isFinite(ms)) return null;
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

/* ---------- a start as it was written ---------- */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_WORD = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/gi;
const two = (n: number) => String(n).padStart(2, "0");
const yearOf = (x: string | undefined) => (!x ? null : x.length === 4 ? Number(x) : 2000 + Number(x.replace(/\D/g, "")));

/** What stands before the second date of a range: "January 6 to June 30", "January - late March". */
const RANGE_END = /(?:\b(?:to|through|thru|until|till) |[-–] ?)(?:the )?(?:(?:early|mid|late|end of|start of) )?(?:\w+day,? )?(?:\d{1,2}(?:st|nd|rd|th)? (?:of )?)?$/i;

/** When the work starts: its month (YYYY-MM), and its day when one was given. */
export interface StartSaid {
  month: string;
  day: number | null;
}
/**
 * The start in what was accepted, as the month it names: "2027-01-06", "January 6", "Jan 2027",
 * "early February", "Monday, January 11". With no year, it is the first such month from the day the
 * words were written (the send), so "January 6" sent in December is next year's, and one signed a
 * few weeks late keeps the start it was sent with; words older than that count from the acceptance.
 * Null when it gives no month, gives two ("January or February"), only bounds one ("by March 1",
 * "two weeks after January 6") or can't be read. Never today's date in its place. Pure.
 */
export function startSaid(raw: string | null | undefined, acceptedAt: string, writtenAt: string = acceptedAt): StartSaid | null {
  const t = String(raw ?? "").replace(/\s+/g, " ").trim();
  const accepted = Date.parse(acceptedAt);
  if (!t || t.length > 200 || !Number.isFinite(accepted) || /\?|\bto confirm\b|\bTB[CD]\b/i.test(t)) return null;
  const nowIdx = monthIdx(accepted);
  const out = (year: number, m: number, d: number | null): StartSaid | null => {
    if (m < 1 || m > 12 || year < 2000 || year * 12 + m - 1 > nowIdx + 36) return null;
    return { month: `${year}-${two(m)}`, day: d && d >= 1 && d <= new Date(Date.UTC(year, m, 0)).getUTCDate() ? d : null };
  };
  if (/\b(?:before|after|by|no later than|sooner than)\b[^.;(]{0,30}?(?:\d|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i.test(t)) return null;
  const iso = /(?<!\d)(20\d\d)[-/.](0?[1-9]|1[0-2])(?:[-/.](0?[1-9]|[12]\d|3[01]))?(?!\d)/.exec(t);
  if (iso) return out(Number(iso[1]), Number(iso[2]), iso[3] ? Number(iso[3]) : null);
  const my = /(?<![\d/])(0?[1-9]|1[0-2])\/(20\d\d)(?!\d)/.exec(t);
  if (my) return out(Number(my[2]), Number(my[1]), null);
  const num = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d|\d\d)(?!\d)/.exec(t);
  if (num) {
    // 1/6/2027 is January 6 or 1 June: read only when the numbers themselves say which one is the month.
    const [a, b] = [Number(num[1]), Number(num[2])];
    if (a > 12 && b <= 12) return out(yearOf(num[3])!, b, a);
    if (b > 12 || a === b) return out(yearOf(num[3])!, a, b);
    return null;
  }
  const found = [...t.matchAll(MONTH_WORD)].flatMap((x) => {
    const word = x[1].toLowerCase();
    const before = t.slice(0, x.index);
    const after = t.slice(x.index + x[0].length);
    // "We may start soon", "march on": a word, not a month, unless it stands as a date does.
    if (/^(?:may|mar|march)$/.test(word) && t.length > word.length + 1 && !/^\.?,? *(?:\d|'\d|$|[.,;()])/.test(after) && !/(?:\b(?:in|of|on|early|mid|late|end|start|from|starting|beginning)|\d(?:st|nd|rd|th)?)[ -]$/i.test(before)) return [];
    const d1 = /^\.? *(\d{1,2})(?:st|nd|rd|th)?(?!\d)/.exec(after);
    const rest = d1 ? after.slice(d1[0].length).replace(/^ *(?:-|–|to) *\d{1,2}(?:st|nd|rd|th)?(?!\d)/, "") : after;
    const d0 = d1 ? null : /(?<!\d)(\d{1,2})(?:st|nd|rd|th)? (?:of )?$/.exec(before);
    const y = /^\.?,? *(?:of )?(20\d\d|'\d\d)(?!\d)/.exec(rest);
    return [{ m: MONTHS.indexOf(word.slice(0, 3)) + 1, day: d1 ? Number(d1[1]) : d0 ? Number(d0[1]) : null, year: yearOf(y?.[1]), end: RANGE_END.test(before.replace(/\b(early|mid|late)-$/i, "$1 ")) }];
  });
  // "January 6 to June 30": the start is the first one.
  const starts = found.filter((f, i) => i === 0 || !f.end);
  if (!starts.length || new Set(starts.map((f) => f.m)).size > 1) return null;
  const s = starts.find((f) => f.year) ?? starts[0];
  const day = starts.find((f) => f.day)?.day ?? null;
  // A year said apart from the month ("January 6 (a Wednesday), 2027") counts when it is the only one, and no second month could own it.
  const years = [...new Set([...t.matchAll(/(?<!\d)20\d\d(?!\d)/g)].map((y) => Number(y[0])))];
  const year = s.year ?? (found.length === 1 && years.length === 1 ? years[0] : null);
  if (year) return out(year, s.m, day);
  const next = (from: number) => from + ((((s.m - 1 - from) % 12) + 12) % 12);
  const written = Date.parse(writtenAt);
  let k = next(Number.isFinite(written) ? monthIdx(Math.min(written, accepted)) : nowIdx);
  if (k < nowIdx - 3) k = next(nowIdx);
  return out(Math.floor(k / 12), (k % 12) + 1, day);
}
/** Months since year 0, in UTC. */
const monthIdx = (ms: number) => new Date(ms).getUTCFullYear() * 12 + new Date(ms).getUTCMonth();
/** The start as a day, for counting a term: the month's first when only a month was given. */
export const startDay = (s: StartSaid) => `${s.month}-${two(s.day ?? 1)}`;
/** The next term's start in words, no more exact than the first one's was: "July 12, 2027", or "August 2027" when only a month was given. */
export const nextStartWords = (end: string, exact: boolean) => (exact ? fmt(addDays(end, 1)) : new Date(`${addDays(end, 1)}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }));

const monthsOf = (f: Record<string, string>): number | null => {
  const n = Number(String(f["term.initialMonths"] ?? "").replace(/[^\d.]/g, ""));
  return Number.isInteger(n) && n > 0 && n <= 60 ? n : null;
};

/** The term's end (YYYY-MM-DD) from a signed proposal's fields, or null when they don't say. */
export function termEndOf(f: Record<string, string>, signedAt: string): string | null {
  const end = dayOfText(f["term.endDate"]);
  if (end) return end;
  const months = monthsOf(f);
  if (!months) return null;
  const said = (v: string | undefined) => {
    const s = dayOfText(v) ? null : startSaid(v, signedAt);
    return dayOfText(v) ?? (s ? startDay(s) : null);
  };
  const start = said(f["term.startDate"]) ?? said(f["start.date"]) ?? signedAt.slice(0, 10);
  return addMonths(start, months);
}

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
    const oldStart = dayOfText(f["term.startDate"]) ?? dayOfText(f["start.date"]);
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
