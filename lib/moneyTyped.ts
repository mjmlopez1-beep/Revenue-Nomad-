/**
 * What a member typed, read the ways people write it: an amount and how often it is paid, a stretch of time, a day, a website.
 *
 *   amounts   lib/priceTyped.ts, which the Pipeline reads with too: "$8,500", "8.5k" and 8500 are one amount. "$120,000 per yr", "$4,000 every two weeks" and "monthly $8,500" say how often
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
import { BEHIND, NUMBER, UNIT, centsOf, counted, flat, forMonths, numberOf, oftenIn, perOf, typedText, unitOf } from "./priceTyped";

export { centsOf, forMonths, typedText };

/* ---------- an amount ---------- */

/** Why an amount can't be kept. `what`: the sentence for this field. */
export const wrongAmount = (r: string, what: string): string => (r === "many" ? NO.oneAmount : r === "comma" ? NO.comma : r === "currency" ? NO.dollars : r === "much" ? NO.tooMuch : what);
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
/** Hours typed with the time they are for: "10 a week", "25 hrs/mo". */
export const SAYS_WHEN = /\b(?:a|an|per|each|every)\s+(?:day|week|wk|month|mo|quarter|year)|\/\s*(?:d|w|m|q|y)|\b(?:daily|weekly|monthly|quarterly|yearly)\b/i;
