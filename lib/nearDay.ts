/**
 * A day someone wrote or typed ("January 5", "1/5", "January 5, 2027"), as the start of that day in UTC. With no year written it is
 * the one nearest to `near`: "January 5" on December 30 is next January, "December 15" on January 4 is last month. A year that is
 * written always wins. Null when it isn't a day. Pure.
 */
const DAY = 86_400_000;
const MONTH = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i;
/** "1/5", "1-5": a month and a day in numbers. */
const PAIR = /\b\d{1,2}[/-]\d{1,2}\b/;
const YEAR = /\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{2}\b/;
/** In UTC, whatever zone this runs in. A text that names its own zone is read as it is. */
const read = (t: string) => {
  const utc = Date.parse(`${t} UTC`);
  return Number.isNaN(utc) ? Date.parse(t) : utc;
};

export function nearDay(raw: string | null | undefined, near: number): number | null {
  const t = String(raw ?? "")
    .replace(/['’](\d{2})\b/g, "20$1")
    .replace(/(\d)(?:st|nd|rd|th)\b/gi, "$1")
    .trim();
  if (!t) return null;
  if (YEAR.test(t)) {
    const at = read(t);
    return Number.isNaN(at) ? null : at;
  }
  if (!MONTH.test(t) && !PAIR.test(t)) return null;
  const pair = MONTH.test(t) ? undefined : t.match(PAIR)?.[0];
  const day = Number(pair ? pair.split(/[/-]/)[1] : (t.match(/\d{1,2}/)?.[0] ?? 1));
  const y = new Date(near).getUTCFullYear();
  const today = Math.floor(near / DAY) * DAY;
  // February 29 comes every four years, and eight around 1900 and 2100. A year without it reads as March 1, so it is left out.
  const all = Array.from({ length: 17 }, (_, i) => read(pair ? `${pair}/${y + i - 8}` : `${t} ${y + i - 8}`)).filter((at) => new Date(at).getUTCDate() === day);
  return all.sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0] ?? null;
}
