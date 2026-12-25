/**
 * What a member typed, read the ways people write it: an amount and how often it is paid, a stretch of time, a day, a website.
 *
 *   amounts   "$8,500", "8.5k" and 8500 are one amount. "$120,000 per yr", "$4,000 every two weeks" and "monthly $8,500" say how often
 *   times     "2 wks" is 14 days, "1yr" is 12 months, "10h/w" is 43.33 hours a month
 *   days      "March 31", "3/31/27", "31-Mar-2027" and "today". A day without its year needs the day it is now
 *   websites  "norwood-clinic.co.uk" is Norwood Clinic, "J.Harrow" is a name
 *
 * What can't be read is null, or says why, so it is asked for again: nothing that was typed is dropped in silence. Every text is cut
 * to its length before a pattern runs over it.
 *
 * Pure: no I/O, no clock and relative imports only. The browser reads with the same code as the server.
 */
import { hostOf, nameFromHost } from "./companyDirectory";
import { isDay, isMonth, monthOf, plusDays, plusMonths } from "./money";
import type { PayKind } from "./moneyTypes";
import { MONEY_LIMITS, NO, lastDayOf } from "./moneyWords";

/* ---------- text ---------- */

/** What was typed, as text, cut to its length. Anything but text or a number is nothing. */
export const typedText = (raw: unknown, most = 200): string => (typeof raw === "string" ? raw.slice(0, most) : typeof raw === "number" && Number.isFinite(raw) ? String(raw) : "");
/** On one line in small letters, with one kind of dash and apostrophe. "8 and a half" is 8.5. */
const flat = (raw: unknown): string =>
  typedText(raw)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(\d)((?: ?[a-z]{1,8})?) and a half(?![a-z])/, "$1.5$2");
const COUNTS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const COUNT = COUNTS.slice(1).join("|");
/** A time that opens with its number in words: "two weeks", "a month", "half a year". */
const counted = (s: string): string =>
  /\d/.test(s) ? s.replace(/^an? (?=\d)/, "") : s.replace(new RegExp(`^((?:about|around|at least|only) )?(half(?: an?)?|an?|${COUNT})(?= [a-z])`), (_all, about: string | undefined, n: string) => `${about ?? ""}${n.startsWith("half") ? 0.5 : Math.max(1, COUNTS.indexOf(n))}`).replace(/^(\d+)( [a-z]+) and a half(?![a-z])/, "$1.5$2");

/* ---------- a number ---------- */

const NUMBER = /\d{1,3}(?:[ ,.']\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d+)?|(?<![\w.])\.\d+/g;
const GROUPED = /^\d{1,3}(?:[ ,.']\d{3})+(?:[.,]\d{1,2})?$/;
/** The number as it was meant: "8,500.50", "8.500,50", "8 500", "8,5" and ".5". Three digits after a mark split thousands, but in "8.500k". */
function numberOf(s: string, scaled = false): number {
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
const UNIT = "(?:half[- ]years?|hours?|hrs?|h|days?|d|fortnights?|weeks?|wks?|w|quarters?|qtrs?|q|years?|yrs?|y|annum|months?|mnths?|mths?|mos?|m)(?![a-z])\\.?";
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
function unitOf(w: string, n = 1): Often {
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
function oftenIn(s: string): { all: Said[]; rest: string } {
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
const BEHIND = new RegExp(`^[ -]?(${UNIT})(?!/)`);
/** "per session", "/call", "a post": a price for something Merlin doesn't know. */
const UNKNOWN = /(?<![a-z])(?:per|every|each) ?[a-z\d]|(?<!w)\/ ?[a-z]/;
/** What a number was said to be for: right behind it, then after it, then before it. */
function perOf(x: { all: Said[]; rest: string }, at: number, end: number): Often | null {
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
export function centsOf(raw: unknown): Typed | "none" | "many" | "currency" | "much" {
  if (typeof raw === "number") return !Number.isFinite(raw) || raw < 0 ? "none" : raw * 100 >= MONEY_LIMITS.cents ? "much" : { cents: Math.round(raw * 100) };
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
  const n = numberOf(m[0], !!size) * (!size ? 1 : size[1] === "hundred" ? 100 : size[1][0] === "m" ? 1_000_000 : 1000);
  if (!Number.isFinite(n)) return "none";
  if (n * 100 >= MONEY_LIMITS.cents) return "much";
  const per = behind ? unitOf(behind) : (perOf(x, m.index!, past) ?? (ONCE.test(x.rest) ? { per: "once" as const } : null));
  return { cents: Math.round(n * 100), ...per };
}
/** What it comes to for so many months: "$120,000 a year" is $10,000 for one. Null: it was said for an hour, a day or something else. */
export const forMonths = (r: Typed, months: number): number | null => (!r.per ? r.cents : r.lasts ? Math.round((r.cents * months) / r.lasts) : null);
/** Why an amount can't be kept. `what`: the sentence for this field. */
export const wrongAmount = (r: string, what: string): string => (r === "many" ? NO.oneAmount : r === "currency" ? NO.dollars : r === "much" ? NO.tooMuch : what);
/** A price as an agreement keeps it: of an hour, of the whole project, or of each time they pay. `turned`: it was typed for another stretch of time. A sentence: what to type instead. */
export function priceIn(raw: unknown, x: { kind: PayKind; every?: number; name: string | null }): { cents: number; turned: boolean } | string {
  const r = centsOf(raw);
  if (typeof r === "string") return wrongAmount(r, x.kind === "project" ? NO.project : x.kind === "hourly" ? NO.hour : NO.amount(x.name));
  if (x.kind === "project") return !r.per || r.per === "once" ? { cents: r.cents, turned: false } : NO.project;
  if (x.kind === "hourly") return !r.per || r.per === "hour" ? { cents: r.cents, turned: false } : NO.hour;
  const every = x.every ?? 1;
  const cents = forMonths(r, every);
  // A day's or an hour's price says nothing about a month.
  return cents === null ? NO.each(x.name, every) : cents >= MONEY_LIMITS.cents ? NO.tooMuch : { cents, turned: !!r.per && r.lasts !== every };
}
/** The same price by the month, however each was typed. */
export const samePay = (a: unknown, b: unknown): boolean => {
  const [x, y] = [centsOf(a), centsOf(b)].map((r) => (typeof r === "string" ? null : forMonths(r, 1)));
  return x !== null && x === y;
};

/* ---------- a stretch of time ---------- */

/** One count in a line, and where it stands. */
function oneIn(s: string): { n: number; at: number; end: number } | null {
  const found = [...s.matchAll(NUMBER)];
  return found.length === 1 && !/^\W*-/.test(s) ? { n: numberOf(found[0][0]), at: found[0].index!, end: found[0].index! + found[0][0].length } : null;
}
const NOTHING = /^(?:none|no|zero|nothing)(?![a-z])/;
/** Hours in a usual month: "25", "25 hours a month", "10 hrs/wk". */
export function hoursIn(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) && raw >= 0 ? Math.round(raw * 100) / 100 : null;
  const s = counted(flat(raw));
  if (NOTHING.test(s)) return 0;
  const x = oftenIn(s);
  const one = oneIn(x.rest);
  if (!one) return null;
  const tail = x.rest.slice(one.end);
  const behind = tail.match(BEHIND)?.[1];
  if (behind ? !/^h(?!alf)/.test(behind) : /^[a-z]/.test(tail)) return null;
  const per = perOf(x, one.at, one.end + (behind ? tail.match(BEHIND)![0].length : 0));
  return per && !per.lasts ? null : Math.round((one.n / (per?.lasts ?? 1)) * 100) / 100;
}
/** Words that may follow a bare number and change nothing about it: "30 or so", "30 notice". */
const LOOSE = /^(?:notice|or|of|prior|before|advance|written|in|to|at|and|then|more|total|minimum|min)$/;
/** A time and its unit, when one was typed: "2 wks", "30", "10 business days", "a month's notice". */
function timeIn(raw: unknown): { n: number; unit: string | null; work: boolean } | null {
  if (typeof raw === "number") return Number.isFinite(raw) && raw >= 0 ? { n: raw, unit: null, work: false } : null;
  const s = counted(flat(raw));
  if (NOTHING.test(s)) return { n: 0, unit: null, work: false };
  const one = oneIn(s);
  if (!one) return null;
  const tail = s.slice(one.end);
  const m = tail.match(new RegExp(`^[ -]*(?:(business|working|work|calendar|full)[ -])?(${UNIT})`));
  if (m) return { n: one.n, unit: m[2], work: !!m[1]?.match(/^(?:b|w)/) };
  const word = tail.match(/^[ -]*([a-z]+)/)?.[1];
  return word && !LOOSE.test(word) ? null : { n: one.n, unit: null, work: false };
}
/** Days of notice. A month is 30, and ten business days are two weeks. */
export function daysIn(raw: unknown): number | null {
  const t = timeIn(raw);
  if (!t) return null;
  const u = t.unit ?? "d";
  const each = u.startsWith("half") ? 182 : u[0] === "h" ? 1 / 24 : u[0] === "d" ? (t.work ? 7 / 5 : 1) : u[0] === "f" ? 14 : u[0] === "w" ? 7 : u[0] === "q" ? 90 : u[0] === "m" ? 30 : 365;
  return each < 1 || t.work ? Math.ceil(Math.round(t.n * each * 100) / 100) : Math.round(t.n * each);
}
/** Months, one or more. */
export function monthsIn(raw: unknown): number | null {
  const t = timeIn(raw);
  if (!t) return null;
  const u = t.unit ?? "m";
  const each = u[0] === "d" ? 1 / 30 : (unitOf(u).lasts ?? null);
  return each === null ? null : Math.round(t.n * each) || null;
}

/* ---------- a day ---------- */

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const monthNamed = (w: string): number => (w.length < 3 ? 0 : MONTH_NAMES.findIndex((m) => m.startsWith(w)) + 1);
const two = (v: string | number) => String(v).padStart(2, "0");
/** How far back a day without its year may lie: "October 1" said in December is this year's, "June 1" is the next one. */
const BACK_DAYS = 120;
/**
 * A day as a date box sends it, or as people write it. A month alone is its first day, or its last when `end`. Without its year it
 * needs `today`: "next" is the first such day from then on, "last" the last one until then, and "near" may lie a little back.
 */
export function dayIn(raw: unknown, end = false, today?: string, which: "next" | "near" | "last" = end ? "next" : "near"): string | null {
  let s = flat(raw)
    .replace(/(\d)(?:st|nd|rd|th)(?![a-z])/g, "$1")
    .replace(/t\d{2}:.*$/, "")
    .replace(/^(?:(?:on|by|until|till|from|since|starting) )?(?:the )?/, "")
    .replace(/^(?:mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur|sun)(?:day)?[.,]? (?=[a-z\d])/, "")
    .replace(/'(?=\d{2}(?!\d))/, " 20");
  const edge = s.match(/^(end|last day|start|beginning|first day) of (?:the )?/);
  if (edge) [s, end] = [s.slice(edge[0].length), /^(?:end|last)/.test(edge[1])];
  if (today) {
    const near = ["yesterday", "today", "tomorrow"].indexOf(s);
    if (near >= 0) return plusDays(today, near - 1);
    if (/^(?:this|next|last)? ?month$/.test(s)) s = plusMonths(monthOf(today), s.startsWith("next") ? 1 : s.startsWith("last") ? -1 : 0);
    if (/^(?:this |next )?year$/.test(s)) s = `${Number(today.slice(0, 4)) + Number(s.startsWith("next"))}-${end ? 12 : "01"}`;
  }
  const parts = s.replace(/ of /g, " ").split(/[\s,./()-]+/).filter(Boolean);
  const words = parts.filter((p) => !/^\d+$/.test(p));
  let [y, m, d] = ["", 0, ""];
  if (words.length === 1) {
    // "March 31, 2027", "31-Mar-27", "March 2027", "March".
    m = monthNamed(words[0]);
    const nums = parts.filter((p) => p !== words[0]);
    if (!m || nums.length > 2) return null;
    if (nums.length === 1) [y, d] = nums[0].length === 4 ? [nums[0], ""] : ["", nums[0]];
    else if (nums.length === 2) {
      const at = nums.findIndex((n) => n.length === 4);
      if (parts[0] === nums[0] && parts[1] === nums[1]) return null;
      [d, y] = at === 0 ? [nums[1], nums[0]] : nums;
    }
  } else if (!words.length) {
    // "2027-03-31", "3/31/27", "31.3.2027", "3/2027", "3/31".
    const [a, b, c] = parts;
    if (parts.length > 3 || parts.length < 2) return null;
    if (a.length === 4) [y, m, d] = [a, Number(b), c ?? ""];
    else if (!c && b.length === 4) [y, m] = [b, Number(a)];
    else if (c || /[/-]/.test(s)) [y, m, d] = Number(a) > 12 ? [c ?? "", Number(b), a] : [c ?? "", Number(a), b];
    else return null;
  } else return null;
  if (y.length === 2) y = `20${y}`;
  if (m < 1 || m > 12 || d.length > 2 || (y && y.length !== 4) || (!y && !today)) return null;
  const on = (year: string): string | null => {
    const month = `${year}-${two(m)}`;
    const day = d ? `${month}-${two(d)}` : isMonth(month) ? (end ? lastDayOf(`${month}-01`, 1) : `${month}-01`) : "";
    return isDay(day) && day >= "1970-01-01" && day < "2100-01-01" ? day : null;
  };
  if (y) return on(y);
  const now = Number(today!.slice(0, 4));
  // February 29 comes round every four years, so a few more are looked at.
  const all = [-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => on(String(now + k))).filter((x): x is string => !!x);
  const from = which === "near" ? plusDays(today!, -BACK_DAYS) : today!;
  return (which === "last" ? all.filter((x) => x <= today!).pop() : all.find((x) => x >= from)) ?? null;
}
export const monthIn = (raw: unknown, today?: string): string | null => {
  const d = dayIn(raw, false, today);
  return d && monthOf(d);
};

/* ---------- a name or a website ---------- */

/** Marks that print nothing, or turn a line around: a name has none of them. */
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
/** A name as it was typed, on one line. Longer than a name can be, it stays too long, and nothing more of it is read. */
export const nameIn = (raw: unknown): string => typedText(raw, 3 * MONEY_LIMITS.name).replace(HIDDEN, "").replace(/\s+/g, " ").trim();
/** The endings of websites that name no country. */
const ENDINGS = new Set(
  "edu gov mil int info biz health healthcare dental care clinic bio energy solar solutions systems software tech technology digital agency studio studios design media marketing consulting consultants services partners group holdings capital ventures fund finance financial money insurance law legal tax engineering industries global world international company inc ltd llc gmbh store shop online site website cloud network data security team tools works space xyz pro tv me cc page link live life today news blog academy education school training coach".split(" "),
);
const COMMON = /^(?:com|net|org|io|ai|co|app|dev|us)$/;
/** "co.uk", "com.au": the name stands before both. */
const twoEndings = (labels: readonly string[]): boolean => labels.length > 2 && labels[labels.length - 1].length === 2 && /^(?:co|com|org|net|ac|gov|edu|ltd|plc|or|ne)$/.test(labels[labels.length - 2]);
/** The website typed as one word, or null: "norwooddental.com" is one, "J.Harrow", "St.Marks" and "J.Page" are names. */
export function siteIn(typed: string): string | null {
  const word = typed.trim().replace(/[.,;]{1,5}$/, "");
  const host = /\s/.test(word) ? null : hostOf(word);
  if (!host || /^(?:[a-z]+:\/\/|www\.)/i.test(word)) return host;
  const labels = host.split(".");
  const last = labels[labels.length - 1];
  if (COMMON.test(last) || twoEndings(labels)) return host;
  // Two letters are a country. An initial or a "Dr" before the dot is a person's.
  return (ENDINGS.has(last) || last.length === 2) && labels[labels.length - 2].length > 2 ? host : null;
}
/** A name for a website nobody has on file: "norwood-clinic.co.uk" is "Norwood Clinic", not "Co". */
export function nameOfSite(host: string): string {
  const labels = host.split(".");
  return nameFromHost(twoEndings(labels) ? labels.slice(0, -1).join(".") : host);
}
