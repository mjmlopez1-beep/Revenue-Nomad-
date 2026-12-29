/**
 * Amounts, lengths of time and dates, the ways contracts write them: "$8,500", "USD 8,500.00", "8.500 €", "thirty (30) days",
 * "two weeks’", "the 1st day of October, 2026", "10/1/2026", "Monday, April 5". Each comes with where it stands in the text, so
 * nothing is ever said that is not written there. What could be read two ways is marked `odd`, and is asked about. Pure.
 */
import { isDay, plusDays, sameDay } from "../money";

/* ---------- numbers in words ---------- */

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const WORD = `(?:${[...ONES.slice(1), ...TENS.slice(2)].join("|")}|hundred|thousand)`;
/** A run of number words: "eight thousand five hundred", "forty-five", "one hundred and twenty". */
export const NUMBER_WORDS = `${WORD}(?:(?:[\\s-]+|\\s+and\\s+)${WORD}){0,11}`;
export function wordsToNumber(s: string): number | null {
  let total = 0;
  let part = 0;
  let any = false;
  for (const w of s.toLowerCase().split(/[\s-]+/).filter((x) => x && x !== "and")) {
    const one = ONES.indexOf(w);
    const ten = TENS.indexOf(w);
    if (one >= 0) part += one;
    else if (ten >= 2) part += ten * 10;
    else if (w === "hundred") part = (part || 1) * 100;
    else if (w === "thousand") (total += (part || 1) * 1000), (part = 0);
    else return null;
    any = true;
  }
  return any ? total + part : null;
}

/* ---------- money ---------- */

export type Cur = "USD" | "EUR" | "GBP" | "CAD" | "AUD" | "NZD" | "SGD" | "HKD" | "CHF" | "INR" | "JPY";
export const CUR_NAME: Record<Cur, string> = { USD: "US dollars", EUR: "euros", GBP: "pounds", CAD: "Canadian dollars", AUD: "Australian dollars", NZD: "New Zealand dollars", SGD: "Singapore dollars", HKD: "Hong Kong dollars", CHF: "Swiss francs", INR: "rupees", JPY: "yen" };
export interface Amount {
  cents: number;
  cur: Cur;
  at: number;
  end: number;
  words: string;
  /** Written so it could be read two ways ("$12, 500", "$8,5000"): never stated, only offered. */
  odd?: true;
  /** "7k a month": a sum only by the words after it. */
  bare?: true;
}
const CODE: Record<string, Cur> = { "us$": "USD", usd: "USD", "c$": "CAD", "ca$": "CAD", "cad$": "CAD", cad: "CAD", "a$": "AUD", "au$": "AUD", aud: "AUD", "nz$": "NZD", nzd: "NZD", "s$": "SGD", sgd: "SGD", "hk$": "HKD", hkd: "HKD", "€": "EUR", eur: "EUR", euro: "EUR", euros: "EUR", "£": "GBP", gbp: "GBP", pounds: "GBP", "pounds sterling": "GBP", chf: "CHF", "₹": "INR", inr: "INR", "¥": "JPY", jpy: "JPY", $: "USD", dollars: "USD", "us dollars": "USD", "u.s. dollars": "USD" };
const NUM = "\\d{1,3}(?:'\\d{3})+(?:\\.\\d{1,2})?|\\d{1,3}(?:\\s?,\\s?\\d{3})+(?:\\.\\d{1,2})?|\\d{1,3}(?:[.\\u00a0 ]\\d{3})+(?:,\\d{1,2})?(?=\\s?(?:€|EUR|euros?|CHF)\\b|\\s?€)|\\d{1,3}(?:\\.\\d{3})+(?:,\\d{2})?(?![\\d.])|\\d+(?:\\.\\d{1,2})?";
const BIG = "(?:\\s?(?:k|K|thousand|mm|MM|M|million|bn|billion)\\b)?";
const MONEY = new RegExp(
  `(?<![\\p{L}\\d])((?:US|C(?:AD?)?|AU?|NZ|S|HK)?\\$|(?:USD|CAD|AUD|NZD|SGD|HKD|EUR|GBP|CHF|INR|JPY)\\s?\\$?|[€£¥₹])\\s?(${NUM})(${BIG})` +
    `|(?<![\\p{L}\\d$€£¥₹.,])(${NUM})(${BIG})\\s?(€|£|(?:USD|CAD|AUD|NZD|SGD|HKD|EUR|GBP|CHF|INR|JPY|US dollars|U\\.S\\. dollars|dollars|euros?|pounds sterling|pounds)\\b)` +
    `|(?<![\\p{L}\\d])(${NUMBER_WORDS})(?:\\s+US|\\s+U\\.S\\.)?\\s+dollars\\b` +
    `|(?<![\\p{L}\\d$€£¥₹.,-])(\\d{1,3}(?:\\.\\d{1,2})?)\\s?k(?=\\s*(?:/|per\\s|an?\\s|each\\s|every\\s)\\s*(?:month|mo|quarter|year)\\b|\\s+monthly\\b)`,
  "giu"
);
const scale = (s: string) => (/^\s?(?:k|thousand)$/i.test(s) ? 1e3 : /^\s?(?:bn|billion)$/i.test(s) ? 1e9 : /\S/.test(s) ? 1e6 : 1);
function numberOf(raw: string, euro: boolean): number {
  const s = raw.replace(/[\u00a0\s']/g, "");
  // "8.500,00" and "8.500 €": the dot parts thousands. "$8.5" never matches this.
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s) && (euro || /,/.test(s) || s.split(".").length > 2)) return Number(s.replace(/\./g, "").replace(",", "."));
  return Number(s.replace(/,/g, ""));
}
/** Every sum of money written in a text, in order. */
export function amountsIn(text: string): Amount[] {
  const out: Amount[] = [];
  for (const m of text.matchAll(MONEY)) {
    const at = m.index;
    const words = m[0];
    const end = at + words.length;
    if (m[7]) {
      const n = wordsToNumber(m[7]);
      if (n) out.push({ cents: n * 100, cur: "USD", at, end, words });
      continue;
    }
    if (m[8]) {
      if (Number(m[8])) out.push({ cents: Math.round(Number(m[8]) * 100_000), cur: "USD", at, end, words, bare: true });
      continue;
    }
    const mark = (m[1] ?? m[6]).toLowerCase().replace(/\s/g, m[6] ? " " : "").replace(/^(usd|cad|aud|nzd|sgd|hkd|eur|gbp|chf|inr|jpy)\$$/, "$1");
    let cur = CODE[mark] ?? "USD";
    const raw = m[2] ?? m[4];
    // "$5.000 per month": five thousand, most likely. It is asked.
    const dots = cur !== "EUR" && cur !== "CHF" && /^\d{1,3}(?:\.\d{3})+$/.test(raw);
    const n = (dots ? Number(raw.replace(/\./g, "")) : numberOf(raw, cur === "EUR" || cur === "CHF")) * scale(m[3] ?? m[5] ?? "");
    // "$8,500 CAD": the code after says which dollars.
    const after = text.slice(end, end + 6).match(/^\s?(CAD|AUD|NZD|SGD|HKD|USD)\b/)?.[1];
    if (cur === "USD" && after) cur = after as Cur;
    if (!Number.isFinite(n) || n <= 0) continue;
    out.push({ cents: Math.round(n * 100), cur, at, end, words, ...(dots || /\d\s,|,\s\d/.test(raw) || /^(?: ?, ?|\.)?\d/.test(text.slice(end, end + 3)) ? { odd: true as const } : {}) });
  }
  return out;
}

/* ---------- lengths of time ---------- */

export type Unit = "day" | "week" | "month" | "year";
export interface Span {
  n: number;
  unit: Unit;
  /** "ten business days". */
  business?: true;
  at: number;
  end: number;
  words: string;
  /** "thirty (60) days": the two numbers don't agree. */
  odd?: true;
}
const SPAN = new RegExp(
  `(?<![\\p{L}\\d.,$€£/-])(?:(\\d{1,3})|(${NUMBER_WORDS})|(an?))(?:\\s*\\(\\s*(\\d{1,3}|${NUMBER_WORDS})\\s*\\))?[\\s-]+(?:full |consecutive |continuous |successive |additional |further |calendar |(business |working ))?(calendar |business |working )?(day|week|month|year|quarter)s?(?![\\p{L}\\d])`,
  "giu"
);
/** Every length of time written in a text: "12 months", "twelve (12) months", "two weeks", "a year", "6-month". */
export function spansIn(text: string): Span[] {
  const out: Span[] = [];
  for (const m of text.matchAll(SPAN)) {
    const first = m[1] ? Number(m[1]) : m[2] ? wordsToNumber(m[2]) : 1;
    const second = m[4] ? (/^\d/.test(m[4]) ? Number(m[4]) : wordsToNumber(m[4])) : null;
    if (!first || first > 730) continue;
    const quarter = m[7].toLowerCase() === "quarter";
    out.push({ n: quarter ? first * 3 : first, unit: quarter ? "month" : (m[7].toLowerCase() as Unit), at: m.index, end: m.index + m[0].length, words: m[0], ...(m[5] || /^(?:business|working)/i.test(m[6] ?? "") ? { business: true as const } : {}), ...(second !== null && second !== first ? { odd: true as const } : {}) });
  }
  return out;
}
/** A notice in days: "two weeks" is 14, "one month" is 30, "ten business days" is 14. */
export const daysOf = (s: Pick<Span, "n" | "unit" | "business">): number => (s.unit === "day" ? (s.business ? Math.ceil((s.n * 7) / 5) : s.n) : s.unit === "week" ? s.n * 7 : s.unit === "month" ? s.n * 30 : s.n * 365);
/** Whole months, or null: 26 weeks are not six months, and 90 days are not three. */
export const monthsOf = (s: Pick<Span, "n" | "unit">): number | null => (s.unit === "month" ? s.n : s.unit === "year" ? s.n * 12 : null);
/** The last day of a term that starts on `start`: twelve months from March 1 end on February 28, twelve weeks after 84 days. */
export function lastDay(start: string, s: Pick<Span, "n" | "unit" | "business">): string {
  const m = monthsOf(s);
  return m === null ? plusDays(start, daysOf(s) - 1) : plusDays(sameDay(start, m), -1);
}

/* ---------- dates ---------- */

const MONTHS = "january february march april may june july august september october november december".split(" ");
const MON = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEK = "(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?";
const DATE = new RegExp(
  [
    // Monday, April 5, 2027 | April 5 | Apr. 5th, 2027
    `(?<![\\p{L}\\d])(?:(${WEEK})\\.?,?\\s+)?(${MON})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\s?[-–]\\s?\\d|\\d|,\\d{3}(?!\\d)|:\\d|\\s?%)(?:(?:,?\\s+(?=\\d)|,(?=(?:19|20)\\d{2}))(\\d{4})(?!\\d))?`,
    // 5 April 2027 | 5th of April 2027 | 1st day of October, 2026 | 5-Apr-2027
    `(?<![\\p{L}\\d.,/$-])(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+(?:(?:day\\s+)?of\\s+)?(${MON})\\.?,?(?:[\\s-]+(\\d{4})(?!\\d))`,
    // October 2026
    `(?<![\\p{L}\\d])(${MON})\\.?,?\\s+(\\d{4})(?!\\d)`,
    // 2026-10-01
    `(?<![\\d-])(\\d{4})-(\\d{2})-(\\d{2})(?![\\d-])`,
    // 10/1/2026 | 10.1.26
    `(?<![\\d./-])(\\d{1,2})([/.-])(\\d{1,2})\\14(\\d{4}|\\d{2})(?![\\d/-]|\\.\\d)`,
    // Monday 5 April. "Weeks 2 to 10 March 8" is March 8.
    `(?<![\\p{L}\\d.,/$-])(\\d{1,2})(st|nd|rd|th)?\\s+(?:of\\s+)?(${MON})\\b(?!\\.?,?\\s+\\d)`,
    // 10 / 01 / 2026, as a signing page writes it
    `(?<![\\d./-]\\s?)(\\d{1,2}) / (\\d{1,2}) / (\\d{4})(?!\\d| / )`,
  ].join("|"),
  "giu"
);
export interface Written {
  y?: number;
  m: number;
  /** Absent: a month alone ("October 2026"). */
  d?: number;
  /** 0 Sunday to 6 Saturday, when the day of the week is written beside it. */
  weekday?: number;
  at: number;
  end: number;
  words: string;
  /** "4/5/2026" is April 5 here and 4 May elsewhere. */
  odd?: true;
}
const monthNo = (s: string) => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3))) + 1;
const dayNo = (s: string) => ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(s.toLowerCase().slice(0, 3));
/** Every date written in a text, in order. A date without a year comes without one. */
export function datesIn(text: string): Written[] {
  const out: Written[] = [];
  for (const m of text.matchAll(DATE)) {
    const at = m.index;
    const base = { at, end: at + m[0].length, words: m[0] };
    // "may" and "march" are words too: a date needs its day, or its year and a capital.
    if (m[2]) {
      if (Number(m[3]) > 31 || Number(m[3]) < 1) continue;
      out.push({ m: monthNo(m[2]), d: Number(m[3]), ...(m[4] ? { y: Number(m[4]) } : {}), ...(m[1] ? { weekday: dayNo(m[1]) } : {}), ...base });
    } else if (m[6]) out.push({ d: Number(m[5]), m: monthNo(m[6]), y: Number(m[7]), ...base });
    else if (m[8]) {
      if (/^[a-z]/.test(m[8])) continue;
      out.push({ m: monthNo(m[8]), y: Number(m[9]), ...base });
    } else if (m[10]) out.push({ y: Number(m[10]), m: Number(m[11]), d: Number(m[12]), ...base });
    else if (m[13]) {
      const [a, b] = [Number(m[13]), Number(m[15])];
      const y = m[16].length === 2 ? 2000 + Number(m[16]) : Number(m[16]);
      if (a > 12 && b <= 12) out.push({ y, m: b, d: a, ...base });
      else if (a <= 12) out.push({ y, m: a, d: b, ...base, ...(b <= 12 && a !== b ? { odd: true as const } : {}) });
    } else if (m[20]) {
      const [a, b, y] = [Number(m[20]), Number(m[21]), Number(m[22])];
      if (a > 12 && b <= 12) out.push({ y, m: b, d: a, ...base });
      else if (a <= 12) out.push({ y, m: a, d: b, ...base, ...(b <= 12 && a !== b ? { odd: true as const } : {}) });
    } else if (m[17] && /^[A-Z]/.test(m[19]) && (m[18] || !/^may$/i.test(m[19]))) out.push({ m: monthNo(m[19]), d: Number(m[17]), ...base });
  }
  return out.filter((d) => d.m >= 1 && d.m <= 12 && (d.y === undefined || (d.y >= 1990 && d.y <= 2100)) && (d.d === undefined || real(d.y ?? 2028, d.m, d.d)));
}
const two = (n: number) => String(n).padStart(2, "0");
const real = (y: number, m: number, d: number) => isDay(`${y}-${two(m)}-${two(d)}`);
const dayAt = (y: number, m: number, d: number) => `${y}-${two(m)}-${two(d)}`;
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const lastOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** A written date as a day. `year`: how the year is known. */
export interface Day {
  day: string;
  /** Written there; told by the day of the week beside it; the next one after the file's own date; or only the nearest to today, to offer. */
  year: "said" | "weekday" | "next" | "guess";
}
/**
 * The day a written date means. With no year written: the weekday beside it settles it ("Monday, April 5" is 2027, not 2026 or
 * 2028), else the first such date on or after the file's own date (`dated`), else null: it is asked. A month alone is its first
 * day, or its last with `end`.
 */
export function dayOf(w: Written, o: { dated?: string | null; end?: boolean; around?: string; guess?: boolean } = {}): Day | null {
  const d = (y: number) => w.d ?? (o.end ? lastOf(y, w.m) : 1);
  if (w.y !== undefined) return real(w.y, w.m, d(w.y)) ? { day: dayAt(w.y, w.m, d(w.y)), year: "said" } : null;
  const near = o.dated ?? o.around;
  if (!near) return null;
  const y0 = Number(near.slice(0, 4));
  if (w.weekday !== undefined && w.weekday >= 0) {
    const years = [y0 - 2, y0 - 1, y0, y0 + 1, y0 + 2].filter((y) => real(y, w.m, d(y)) && weekdayOf(dayAt(y, w.m, d(y))) === w.weekday);
    return years.length === 1 ? { day: dayAt(years[0], w.m, d(years[0])), year: "weekday" } : null;
  }
  if (!o.dated) {
    if (!o.guess || w.d === undefined) return null;
    const far = (y: number) => Math.abs(Date.parse(dayAt(y, w.m, d(y))) - Date.parse(near));
    const y = [y0 - 1, y0, y0 + 1].filter((x) => real(x, w.m, d(x))).sort((a, b) => far(a) - far(b))[0];
    return y ? { day: dayAt(y, w.m, d(y)), year: "guess" } : null;
  }
  for (const y of [y0, y0 + 1]) if (real(y, w.m, d(y)) && dayAt(y, w.m, d(y)) >= o.dated) return { day: dayAt(y, w.m, d(y)), year: "next" };
  return null;
}

/* ---------- as words for a screen ---------- */

const LONG = MONTHS.map((m) => m[0].toUpperCase() + m.slice(1));
/** "March 31, 2027". */
export const longDay = (day: string) => `${LONG[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}, ${day.slice(0, 4)}`;
/** "March 31", for a day whose year is plain. */
export const shortDay = (day: string) => `${LONG[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
/** "$8,500", "$8,500.50". */
export const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US", cents % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
export const spanWords = (s: Pick<Span, "n" | "unit" | "business">) => `${s.n} ${s.business ? "business " : ""}${s.unit}${s.n === 1 ? "" : "s"}`;
export const daysWords = (n: number) => (n === 0 ? "None" : plural(n, "day"));
