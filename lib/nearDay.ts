/**
 * A day someone wrote or typed ("January 5", "1/5", "January 5, 2027"), as the start of that day in UTC. A year that is written
 * always wins. With none, what the day is says which one is meant, never which is nearest to today:
 *
 *   dayFrom(raw, from)  the first such day on or after `from`: an end, a renewal, a due day, a start
 *   dayUpTo(raw, to)    the last such day on or before `to`: a call held, a note sent, the start of a term that is ending
 *
 * Of a range ("January 5-9", "Dec 30 - Jan 5, 2027") the first day counts. Null when it isn't a day. Pure.
 */
const DAY = 86_400_000;
const NAMED = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const MONTH = new RegExp(`\\b${NAMED}(?![a-z])`, "i");
/** "1/5", "1-5": a month and a day in numbers. "3-4 weeks" is neither. */
const PAIR = /\b\d{1,2}[/-]\d{1,2}\b(?!\s*(?:%|x\b|(?:business |working |calendar )?(?:hours?|hrs?|days?|weeks?|wks?|months?|mos?|years?|yrs?)\b))/i;
const YEAR = /\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{2}\b/;
const TO = "\\s*(?:-|\\u2013|\\u2014|to|through|thru|until|and|&)\\s*";
/** "January 5-9" and "5-9 January": one month, two days. */
const DAYS_AFTER = new RegExp(`(\\b${NAMED}\\s*\\d{1,2})${TO}\\d{1,2}(?![\\d/:]|\\s*(?:am|pm)\\b)`, "i");
const DAYS_BEFORE = new RegExp(`\\b(\\d{1,2})${TO}\\d{1,2}(\\s+${NAMED})`, "i");
/** "Dec 30 - Jan 5", "1/5 - 1/9": two whole days. */
const TWO = new RegExp(`^(.*\\d.*?)(?:\\s+(?:-|\\u2013|\\u2014|to|through|thru|until)\\s+|\\s*[\\u2013\\u2014]\\s*|(?<=\\d)\\s*-\\s*(?=[a-z]))(.*\\d.*)$`, "i");
/** In UTC, whatever zone this runs in. A text that names its own zone is read as it is. */
const read = (t: string) => {
  const utc = Date.parse(`${t} UTC`);
  return Number.isNaN(utc) ? Date.parse(t) : utc;
};
const isDay = (t: string) => MONTH.test(t) || PAIR.test(t);

/** Every day the text can mean, in order: one when its year is written, else that day in each of the years around `near`. */
function daysOf(raw: string | null | undefined, near: number): number[] {
  const t = String(raw ?? "")
    .replace(/['’](\d{2})\b/g, "20$1")
    .replace(/(\d)(?:st|nd|rd|th)\b/gi, "$1")
    .replace(DAYS_AFTER, "$1")
    .replace(DAYS_BEFORE, "$1$2")
    .trim();
  if (!t) return [];
  const two = TWO.exec(t);
  if (two && isDay(two[1]) && isDay(two[2])) {
    // "Dec 30 - Jan 5, 2027": the year is the last day's, and the first day comes before it.
    const last = !YEAR.test(two[1]) && YEAR.test(two[2]) ? read(two[2]) : NaN;
    const first = Number.isNaN(last) ? null : dayUpTo(two[1], last);
    return first === null ? daysOf(two[1], near) : [first];
  }
  if (YEAR.test(t)) {
    const at = read(t);
    return Number.isNaN(at) ? [] : [at];
  }
  if (!isDay(t)) return [];
  const pair = MONTH.test(t) ? undefined : t.match(PAIR)?.[0];
  const day = Number(pair ? pair.split(/[/-]/)[1] : (t.match(/\d{1,2}/)?.[0] ?? 1));
  const y = new Date(near).getUTCFullYear();
  // February 29 comes every four years, and eight around 1900 and 2100. A year without it reads as March 1, so it is left out.
  return Array.from({ length: 19 }, (_, i) => read(pair ? `${pair}/${y + i - 9}` : `${t} ${y + i - 9}`)).filter((at) => new Date(at).getUTCDate() === day);
}
const startOf = (ms: number) => Math.floor(ms / DAY) * DAY;

export function dayFrom(raw: string | null | undefined, from: number): number | null {
  const all = daysOf(raw, from);
  return all.length === 1 ? all[0] : (all.find((at) => at >= startOf(from)) ?? null);
}
export function dayUpTo(raw: string | null | undefined, to: number): number | null {
  const all = daysOf(raw, to);
  return all.length === 1 ? all[0] : (all.filter((at) => at <= startOf(to)).pop() ?? null);
}

/** A start with no year is this year's or next year's only while one of them is near: up to this long behind, or this long ahead. */
export const START_BACK = 60 * DAY;
export const START_AHEAD = 180 * DAY;
/**
 * The start of an engagement written about on `at`, with nothing else to tell its year by: just past (work can begin before the
 * paper), or coming up. Null in between: nobody can say which year is meant, so Merlin doesn't.
 */
export function startDay(raw: string | null | undefined, at: number): number | null {
  const [last, next] = [dayUpTo(raw, at), dayFrom(raw, at)];
  if (last === next) return last;
  if (last !== null && startOf(at) - last <= START_BACK) return last;
  return next !== null && next - startOf(at) <= START_AHEAD ? next : null;
}
/** A day that has been, as told at `now`. In the east it is tomorrow already while it is still today in UTC. */
export const pastDay = (raw: string | null | undefined, now: number): number | null => dayUpTo(raw, now + DAY / 2);
