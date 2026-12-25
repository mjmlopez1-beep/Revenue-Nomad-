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

/**
 * A date as the member typed it ("June 1, 2027", "2027-06-01", "6/1/27"): its day, as YYYY-MM-DD, or
 * null. A date with no year is null: Date.parse gives it 2001, which nobody typed.
 */
export function dayOfText(raw: string | null | undefined): string | null {
  const t = String(raw ?? "").trim();
  if (!t) return null;
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const ms = iso ? Date.UTC(+iso[1], +iso[2] - 1, +iso[3]) : Date.parse(`${t} UTC`);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  if (d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100) return null;
  if (d.getUTCFullYear() === 2001 && !/2001|(?:[a-z]+|\d+)\D+\d+\D+01$/i.test(t)) return null;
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

const LONG = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const two = (n: number) => String(n).padStart(2, "0");
const yearOf = (x: string | undefined) => (!x ? null : x.length === 4 ? Number(x) : 2000 + Number(x.replace(/\D/g, "")));

/** When the work starts: its month (YYYY-MM), and its day when one was given. */
export interface StartSaid {
  month: string;
  day: number | null;
}
/** A date in words or figures: its month, and the day and the year when given. */
interface Said {
  m: number;
  d: number | null;
  y: number | null;
}

/* The pieces a start is written with (lower case, single spaces). Anything else is not understood. */
const MON = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])\\.?";
const DAYNO = "(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])";
const YEAR = "(20\\d\\d|'\\d\\d)(?!\\d)";
const WEEKDAY = "(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?(?![a-z])\\.?";
const at = (re: string) => new RegExp(`^${re}`);
/** "Start date:", "starting", "on", "from", "on or about": words before a date that don't move it. */
const LEAD = at("(?:(?:we |work )?(?:start|begin|kick ?off)(?:s|ing)?(?: date)?|start date|kickoff)?[:,]? ?(?:(?:on or about|on|in|from|around|about) )?");
/** "early", "the week of", "the first Monday in": which part of a month. The month is still that one. */
const PART = at("(?:early|mid|late|(?:the )?(?:start|beginning|middle|end|first half|second half|1st half|2nd half|(?:(?:first|second|third|fourth|last|1st|2nd|3rd|4th) )?week|(?:first|second|third|fourth|last) " + WEEKDAY + ") (?:of|in))[ -](?:the )?");
const WEEKDAY_FIRST = at(`${WEEKDAY},? `);
const FORMS: [RegExp, (x: RegExpExecArray) => Said | null][] = [
  [at("(20\\d\\d)[-/.](\\d{1,2})(?:[-/.](\\d{1,2}))?(?!\\d)(?:[t ]\\d\\d:\\d\\d(?::\\d\\d)?(?:\\.\\d+)?(?:z|[+-]\\d\\d:?\\d\\d)?)?"), (x) => ({ y: Number(x[1]), m: Number(x[2]), d: x[3] ? Number(x[3]) : null })],
  // 1/6/2027 is January 6 or 1 June: read only when the numbers themselves say which one is the month.
  [
    at("(\\d{1,2})[/.-](\\d{1,2})[/.-](20\\d\\d|\\d\\d)(?!\\d)"),
    (x) => {
      const [a, b, y] = [Number(x[1]), Number(x[2]), yearOf(x[3])];
      return a === b || b > 12 ? { m: a, d: b, y } : a > 12 ? { m: b, d: a, y } : null;
    },
  ],
  [at("(\\d{1,2})/(20\\d\\d)(?!\\d)"), (x) => ({ m: Number(x[1]), d: null, y: Number(x[2]) })],
  // "January 6-10": the first day.
  [at(`${MON} ${DAYNO}(?: ?(?:-|–|/|to) ?${DAYNO}(?! ?(?:of )?${MON}))?(?:,? (?:of )?${YEAR})?`), (x) => ({ m: monthNo(x[1]), d: Number(x[2]), y: yearOf(x[5]) })],
  [at(`(?:the )?${DAYNO} (?:of )?${MON}(?:,? ${YEAR})?`), (x) => ({ m: monthNo(x[2]), d: Number(x[1]), y: yearOf(x[3]) })],
  [at(`${MON}(?:,? (?:of )?${YEAR})?`), (x) => ({ m: monthNo(x[1]), d: null, y: yearOf(x[2]) })],
  [at(`(20\\d\\d) ${MON}`), (x) => ({ m: monthNo(x[2]), d: null, y: Number(x[1]) })],
];
const monthNo = (w: string) => LONG.findIndex((l) => l.startsWith(w.slice(0, 3))) + 1;
/** The weekday after a date, or in brackets, a year said after it, and a time of day. */
const WEEKDAY_AFTER = at(`(?:,? (?:a )?| ?\\((?:a )?)${WEEKDAY}\\)?`);
const YEAR_AFTER = at(`,? ${YEAR}`);
const TIME_AFTER = at("(?:,| at|, at)? \\d{1,2}(?::\\d\\d(?: ?[ap]\\.?m\\.?)?| ?[ap]\\.?m\\.?)(?: [a-z]{1,2}t)?(?![a-z\\d])");
/** What joins the start to an end: "to June 30", "- March", ", ends June 30". */
const RANGE = at("(?:,? (?:to|through|thru|until|till|ending|ends)(?: on)? | ?[-–] ?)");

/** One date at the start of `t`, with what may stand round it, and what is left after it. */
function dateIn(t: string): { said: Said; rest: string } | null {
  let r = t.replace(PART, "").replace(WEEKDAY_FIRST, "");
  for (const [re, read] of FORMS) {
    const x = re.exec(r);
    if (!x) continue;
    const said = read(x);
    if (!said || said.m < 1 || said.m > 12) return null;
    r = r.slice(x[0].length).replace(WEEKDAY_AFTER, "");
    const y = said.y === null ? YEAR_AFTER.exec(r) : null;
    if (y) (said.y = yearOf(y[1])), (r = r.slice(y[0].length));
    return { said, rest: r.replace(TIME_AFTER, "") };
  }
  return null;
}

/**
 * The start in what was accepted, as the month it names: "2027-01-06", "January 6", "Jan 2027",
 * "early February", "Monday, January 11", "January 6 to June 30" (the first). Only a wording read
 * from its first word to its last counts: with one word left over ("by March 1", "two weeks after
 * January 6", "January or February", "we may, if all goes well") it is null, never a guess and
 * never today's date in its place.
 *
 * With no year, it is the first such month from the day the words were written (the send), so
 * "January 6" sent in December is next year's, and one signed a few weeks late keeps the start it
 * was sent with; words older than that count from the acceptance. Pure.
 */
export function startSaid(raw: string | null | undefined, acceptedAt: string, writtenAt: string = acceptedAt): StartSaid | null {
  const t = String(raw ?? "").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!]$/, "").toLowerCase();
  const accepted = Date.parse(acceptedAt);
  if (!t || t.length > 200 || !Number.isFinite(accepted)) return null;
  const first = dateIn(t.replace(LEAD, ""));
  if (!first) return null;
  const { m, d } = first.said;
  let year = first.said.y;
  if (first.rest) {
    const join = RANGE.exec(first.rest);
    const end = join ? dateIn(first.rest.slice(join[0].length)) : null;
    if (!end || end.rest) return null;
    // "December to June 2027": the end's year, or the one before it when the start comes later in the year.
    if (year === null && end.said.y !== null) year = m * 100 + (d ?? 1) <= end.said.m * 100 + (end.said.d ?? 31) ? end.said.y : end.said.y - 1;
  }
  const nowIdx = monthIdx(accepted);
  let k: number;
  if (year !== null) k = year * 12 + m - 1;
  else {
    const next = (from: number) => from + ((((m - 1 - from) % 12) + 12) % 12);
    const written = Date.parse(writtenAt);
    k = next(Number.isFinite(written) ? monthIdx(Math.min(written, accepted)) : nowIdx);
    if (k < nowIdx - 3) k = next(nowIdx);
  }
  if (k < 2000 * 12 || k > nowIdx + 36) return null;
  const [yy, mm] = [Math.floor(k / 12), (k % 12) + 1];
  if (d !== null && (d < 1 || d > new Date(Date.UTC(yy, mm, 0)).getUTCDate())) return null;
  return { month: `${yy}-${two(mm)}`, day: d };
}

/**
 * Every way a page may write that start: the month in full or short, either order, with its weekday
 * or its year, in figures, the month with its year, and the month alone where the words say it is
 * when the work starts. Another year's date is left alone.
 */
export function startWritten(s: StartSaid): RegExp {
  const [y, m] = s.month.split("-").map(Number);
  const long = LONG[m - 1];
  const name = `(?:${long}|${long.slice(0, m === 9 ? 4 : 3)}|${long.slice(0, 3)})(?![a-z])\\.?`;
  const yy = `(?:${y}|'${String(y).slice(2)})(?!\\d)`;
  const other = `(?!,? ?(?:20\\d\\d|'\\d\\d))`;
  const wd = `(?:${WEEKDAY},? )?`;
  const all = [`${name},? (?:of )?${yy}`, `${y}[-/.]${two(m)}(?![-/.]?\\d)`, `(?<=(?:start|begin|began|kick)[^.!?\\n]{0,40})${name}(?! ?\\d)${other}`];
  if (s.day) {
    const d = `0?${s.day}(?:st|nd|rd|th)?(?![\\d:])`;
    all.unshift(`${wd}${name} ${d}(?:(?:,? (?:of )?|, )${yy}|${other})`, `${wd}(?:the )?${d} (?:of )?${name}(?:,? ${yy}|${other})`, `${y}[-/.]0?${m}[-/.]0?${s.day}(?!\\d)`, `0?${m}[/.-]0?${s.day}[/.-](?:${y}|${String(y).slice(2)})(?!\\d)`, `0?${s.day}[/.-]0?${m}[/.-](?:${y}|${String(y).slice(2)})(?!\\d)`);
  }
  return new RegExp(`(?<![\\w/])(?:${all.join("|")})`, "gi");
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

/** The start a field gives, as a day, and whether it named the day. A date with its year as typed; else read as startSaid does. */
function startIn(f: Record<string, string>, signedAt: string, sentAt: string): { day: string; exact: boolean } | null {
  for (const v of [f["term.startDate"], f["start.date"]]) {
    const said = startSaid(v, signedAt, sentAt);
    if (said) return { day: startDay(said), exact: said.day !== null };
    const typed = dayOfText(v);
    if (typed) return { day: typed, exact: true };
  }
  return null;
}
/** The term's end (YYYY-MM-DD) from a signed proposal's fields, or null when they don't say. `sentAt`: when its words were written, for a start with no year. */
export function termEndOf(f: Record<string, string>, signedAt: string, sentAt: string = signedAt): string | null {
  const end = dayOfText(f["term.endDate"]);
  if (end) return end;
  const months = monthsOf(f);
  if (!months) return null;
  return addMonths(startIn(f, signedAt, sentAt)?.day ?? signedAt.slice(0, 10), months);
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
export function renewalFields(f: Record<string, string>, end: string, nowMs: number, was: { signedAt: string; sentAt: string } = { signedAt: new Date(nowMs).toISOString(), sentAt: new Date(nowMs).toISOString() }): Record<string, string> {
  const out = { ...f };
  const months = monthsOf(f);
  const start = addDays(end, 1);
  out["proposal.date"] = fmt(new Date(nowMs).toISOString().slice(0, 10));
  const first = startIn(f, was.signedAt, was.sentAt);
  const words = nextStartWords(end, first?.exact ?? true);
  if (f["term.startDate"]) out["term.startDate"] = words;
  if (f["start.date"]) out["start.date"] = words;
  if (f["term.endDate"]) {
    const oldStart = first?.day ?? null;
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
