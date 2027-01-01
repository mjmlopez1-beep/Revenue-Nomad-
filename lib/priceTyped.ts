/**
 * An amount of money as people type it, and how often it is paid: the one reader of a typed price, for Money and the Pipeline.
 *
 *   "$8,500", "8.5k", "9.500" and 8500 are what they look like. "$120,000 per yr", "$4,000 every two weeks" and "9k p.m." say how often
 *   "9,5" can be read two ways, so it is asked about. "9,5k" is $9,500
 *
 * What can't be read says why, so it is asked for again: nothing that was typed is dropped in silence. Every text is cut to its
 * length before a pattern runs over it.
 *
 * Pure: no I/O, no clock and no imports. The browser reads with the same code as the server.
 */

/** From here on, in cents, an amount is a slip of the finger. */
export const TOO_MUCH = 10_000_000_000;

/* ---------- text ---------- */

/** What was typed, as text, cut to its length. Anything but text or a number is nothing. */
export const typedText = (raw: unknown, most = 200): string => (typeof raw === "string" ? raw.slice(0, most) : typeof raw === "number" && Number.isFinite(raw) ? String(raw) : "");
/** On one line in small letters, with one kind of dash and apostrophe. "8 and a half" is 8.5. */
export const flat = (raw: unknown): string =>
  typedText(raw)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(\d)((?: ?[a-z]{1,8})?) and a half(?![a-z])/, "$1.5$2");
export const COUNTS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
export const COUNT = COUNTS.slice(1).join("|");
/** A time that opens with its number in words: "two weeks", "a month", "half a year". */
export const counted = (s: string): string =>
  /\d/.test(s) ? s.replace(/^an? (?=\d)/, "") : s.replace(new RegExp(`^((?:about|around|at least|only) )?(half(?: an?)?|an?|${COUNT})(?= [a-z])`), (_all, about: string | undefined, n: string) => `${about ?? ""}${n.startsWith("half") ? 0.5 : Math.max(1, COUNTS.indexOf(n))}`).replace(/^(\d+)( [a-z]+) and a half(?![a-z])/, "$1.5$2");

/* ---------- a number ---------- */

export const NUMBER = /\d{1,3}(?:[ ,.']\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d+)?|(?<![\w.])\.\d+/g;
const GROUPED = /^\d{1,3}(?:[ ,.']\d{3})+(?:[.,]\d{1,2})?$/;
/** The number as it was meant: "8,500.50", "8.500,50", "8 500", "8,5" and ".5". Three digits after a mark split thousands, but in "8.500k". */
export function numberOf(s: string, scaled = false): number {
  const last = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  const marks = s.replace(/[\d ]/g, "");
  const thousands = GROUPED.test(s) && s.length - last - 1 === 3 && !(scaled && marks === ".") && marks[0] === marks[marks.length - 1];
  return Number(last < 0 || thousands ? s.replace(/\D/g, "") : `${s.slice(0, last).replace(/\D/g, "")}.${s.slice(last + 1).replace(/\D/g, "")}`);
}

/* ---------- how often ---------- */

/** What a price or a count was said to be for. "once": in one go. "other": something Merlin doesn't know, like a session. */
export type Per = "hour" | "day" | "week" | "month" | "quarter" | "year" | "once" | "other";
/** `lasts`: how many months one of it covers. An hour and a day say nothing about a month. */
interface Often {
  per: Per;
  lasts?: number;
}
export const UNIT = "(?:half[- ]years?|hours?|hrs?|h|days?|d|fortnights?|weeks?|wks?|w|quarters?|qtrs?|q|years?|yrs?|y|annum|months?|mnths?|mths?|mos?|m)(?![a-z])\\.?";
/** The same without its single letters: "a m" is no month. */
const LONG = "(?:half[- ]year|hour|hr|day|fortnight|week|wk|quarter|qtr|year|yr|annum|month|mnth|mth|mo)s?(?![a-z])\\.?";
const N = `(?:\\d{1,3}|${COUNT}|other|second|third)`;
const ADVERB = "(?:bi[- ]?weekly|fortnightly|semi[- ]?monthly|twice[- ]monthly|semi[- ]?annual(?:ly)?|bi[- ]?annual(?:ly)?|half[- ]?yearly|bi[- ]?monthly|bi[- ]?yearly|hourly|daily|weekly|monthly|quarterly|yearly|annually|annual|annuali[sz]ed|arr|mrr|pcm|p[./]? ?[hdwmqa](?:\\.(?![a-z\\d]))?)";
const OFTEN = new RegExp(
  [
    // "twice a month", "2x a week", "once a year"
    `(?<![a-z\\d.,])(?<times>once|twice|${N} ?(?:times|x)) ?(?:an?|per|each|every|/) ?(?<of>${UNIT})`,
    // "every two weeks", "per qtr", "/mo", "each month"
    `(?:(?<![a-z])(?:per|each|every)|(?<!w)/) ?(?:(?<n>${N})[ -]?)?(?<every>${UNIT})`,
    `(?<![a-z])(?<word>${ADVERB})(?![a-z])`,
    // "a month", "for the year", "by the hour"
    `(?<![a-z])(?:by the|for (?:the|an?|one|1|each)|an?|the) ?(?<one>${LONG})`,
  ].join("|"),
  "g",
);
const countWord = (w: string): number => (w === "other" || w === "second" || w === "twice" ? 2 : w === "third" ? 3 : w === "once" ? 1 : Number(w) || COUNTS.indexOf(w));
/** One unit of time. The first letters tell it: only words of UNIT come here. */
export function unitOf(w: string, n = 1): Often {
  const of = (per: Per, months: number): Often => (n > 0 ? { per, lasts: months * n } : { per: "other" });
  if (w.startsWith("half")) return of("year", 6);
  if (w[0] === "h") return { per: n === 1 ? "hour" : "other" };
  if (w[0] === "d") return n === 1 ? { per: "day" } : n === 365 ? of("year", 12 / n) : n % 30 === 0 ? of("month", 1 / 30) : n % 7 === 0 ? of("week", 12 / 52 / 7) : { per: "other" };
  if (w[0] === "f") return of("week", 24 / 52);
  if (w[0] === "w") return of("week", 12 / 52);
  if (w[0] === "q") return of("quarter", 3);
  return w[0] === "m" ? of("month", 1) : of("year", 12);
}
function adverbOf(w: string): Often {
  if (/^(?:bi[- ]?w|fort)/.test(w)) return { per: "week", lasts: 24 / 52 };
  if (/^(?:semi[- ]?m|twice)/.test(w)) return { per: "month", lasts: 1 / 2 };
  if (/^(?:semi|bi[- ]?a|half)/.test(w)) return { per: "year", lasts: 6 };
  // Twice a month or every two months: nobody can tell.
  if (/^bi/.test(w)) return { per: "other" };
  if (w === "pcm" || w === "mrr") return { per: "month", lasts: 1 };
  return unitOf(w[0] === "p" ? w.replace(/^p\W*/, "") : w);
}
interface Said extends Often {
  at: number;
  end: number;
  /** When it is paid, beside what it is for: "$120,000 a year, paid monthly". */
  aside: boolean;
}
/** Every "how often" in a line, and the line without them: a bar in place of each letter, so nothing else moves. */
export function oftenIn(s: string): { all: Said[]; rest: string } {
  const all: Said[] = [];
  const rest = s.replace(OFTEN, (...x) => {
    const g = x[x.length - 1] as Record<string, string | undefined>;
    const [text, at] = [x[0] as string, x[x.length - 3] as number];
    const times = g.times ? countWord(g.times.replace(/ ?(?:times|x)$/, "")) : 0;
    const o = g.times ? ((u) => (u.lasts ? { ...u, lasts: u.lasts / times } : { per: "other" as const }))(unitOf(g.of!)) : g.every ? unitOf(g.every, g.n ? countWord(g.n) : 1) : g.word ? adverbOf(g.word) : unitOf(g.one!);
    all.push({ ...o, at, end: at + text.length, aside: /(?:paid|pays|billed|invoiced|payable|charged|due) $/.test(s.slice(Math.max(0, at - 12), at)) });
    return "|".repeat(text.length);
  });
  return { all, rest };
}
/** A unit right behind a number, but not the "w" of "w/ travel". */
export const BEHIND = new RegExp(`^[ -]?(${UNIT})(?!/)`);
/** "per session", "/call", "a post": a price for something Merlin doesn't know. */
const UNKNOWN = /(?<![a-z])(?:per|every|each) ?[a-z\d]|(?<!w)\/ ?[a-z]/;
/** What a number was said to be for: right behind it, then after it, then before it. */
export function perOf(x: { all: Said[]; rest: string }, at: number, end: number): Often | null {
  const own = x.all.filter((o) => !o.aside);
  const o = own.find((k) => k.at >= at) ?? own.filter((k) => k.end <= at).pop();
  if (o) return { per: o.per, ...(o.lasts ? { lasts: o.lasts } : {}) };
  if (UNKNOWN.test(x.rest) || /^ ?an? [a-z]/.test(x.rest.slice(end))) return { per: /(?<![a-z])(?:per|each|an?) (?:project|engagement|contract|job|sow)(?![a-z])/.test(x.rest) ? "once" : "other" };
  const aside = x.all[0];
  return aside ? { per: aside.per, ...(aside.lasts ? { lasts: aside.lasts } : {}) } : null;
}

/* ---------- an amount ---------- */

/** Money that isn't US dollars, by its sign, its code or its name. "US$" is. */
const FOREIGN = new RegExp(
  [
    "[^\\P{Sc}$]",
    "(?<![a-z])(?:ca|cdn|can|[cars]|au|aus|nz|sg|hk|mxn?|mex|nt|tt|j|bz|bb|bds|ec|fj|cl|co|col)\\$",
    "(?<![a-z])(?:eur|euros?|gbp|pounds?|sterling|quid|cad|aud|nzd|sgd|hkd|twd|chf|francs?|inr|rupees?|rs|lakhs?|crores?|jpy|yen|cny|rmb|yuan|renminbi|krw|mxn|pesos?|brl|reais|sek|nok|dkk|isk|krona|kronor|krone|kroner|kr|pln|z[lł]|zlotys?|czk|huf|forints?|ron|ils|nis|shekels?|aed|dirhams?|sar|riyals?|qar|kwd|dinars?|zar|rands?|ngn|nairas?|kes|shillings?|liras?|thb|baht|idr|rupiahs?|myr|ringgits?|vnd|canadian|australian|bitcoins?|btc)(?![a-z])",
    "\\d ?won(?![a-z])",
    "^\\W*r ?\\d",
  ].join("|"),
  "u",
);
const ONCE = /(?<![a-z])(?:one[- ]?time|one[- ]?off|once|lump sum|total|altogether|overall)(?![a-z])/;
export type Typed = { cents: number } & Partial<Often>;
/** An amount of dollars, in cents, and what it is for when that was said. What can't be read says why, so the answer is about what was typed. */
export function centsOf(raw: unknown): Typed | "none" | "many" | "comma" | "currency" | "much" {
  if (typeof raw === "number") return !Number.isFinite(raw) || raw < 0 ? "none" : raw * 100 >= TOO_MUCH ? "much" : { cents: Math.round(raw * 100) };
  const s = flat(raw);
  if (FOREIGN.test(s)) return "currency";
  const x = oftenIn(s);
  const found = [...x.rest.matchAll(NUMBER)];
  if (!found.length || /^\W*[-(]/.test(s) || s.includes("%")) return "none";
  if (found.length > 1) return "many";
  const [m, end] = [found[0], found[0].index! + found[0][0].length];
  const size = x.rest.slice(end).match(/^ ?(k|thousand|grand|hundred|mm?|mil|million)(?![a-z])/);
  const past = end + (size?.[0].length ?? 0);
  const tail = x.rest.slice(past);
  const behind = tail.match(BEHIND)?.[1];
  // Letters on the number that are nothing anyone would know, like "10g": asked, not guessed.
  if (!behind && /^[a-z]/.test(tail) && !/^(?:usd?|dollars?|bucks?)(?![a-z])/.test(tail)) return "none";
  // "9,5" is $9.50 to one member and most of $9,500 to another: asked. With a "k", or thousands marked before it ("8.500,50"), it is clear.
  if (!size && /^[^.' ]*,(?:\d{1,2}|\d{4,})$/.test(m[0])) return "comma";
  const n = numberOf(m[0], !!size) * (!size ? 1 : size[1] === "hundred" ? 100 : size[1][0] === "m" ? 1_000_000 : 1000);
  if (!Number.isFinite(n)) return "none";
  if (n * 100 >= TOO_MUCH) return "much";
  const per = behind ? unitOf(behind) : (perOf(x, m.index!, past) ?? (ONCE.test(x.rest) ? { per: "once" as const } : null));
  return { cents: Math.round(n * 100), ...per };
}
/** What it comes to for so many months: "$120,000 a year" is $10,000 for one. Null: it was said for an hour, a day or something else. */
export const forMonths = (r: Typed, months: number): number | null => (!r.per ? r.cents : r.lasts ? Math.round((r.cents * months) / r.lasts) : null);
/** What a price a month, an hour or a whole project comes to in dollars. NaN: it can't be read as that, so it is asked about. Nothing typed is 0. */
export function dollarsFor(raw: unknown, pay: "month" | "hour" | "once"): number {
  if (typeof raw !== "number" && !typedText(raw).trim()) return raw === null || raw === undefined || typeof raw === "string" ? 0 : NaN;
  const r = centsOf(raw);
  if (typeof r === "string") return r === "much" ? TOO_MUCH / 100 : NaN;
  if (pay === "month") return (forMonths(r, 1) ?? NaN) / 100;
  return !r.per || r.per === pay ? r.cents / 100 : NaN;
}
