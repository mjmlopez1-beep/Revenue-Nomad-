/**
 * One tap on Money, worked out: applyMoney(source, op, { id, at }) gives what is on file after it and the one line to say, or a
 * plain sentence that says what to type or tap instead. The server runs it inside its lock (lib/moneyStore.ts); the browser runs
 * the same code first, so a save shows at once, and a preview ("After they leave") is the page of a changed source.
 *
 *   read    what was typed or tapped: "$8,500", "8.5k" and 8500 are one amount, "2 weeks" is 14 days, "norwooddental.com" a client
 *   term    one agreement from the parts that were sent (readTerm). A part left out stays as it is, so two tabs don't undo each other
 *   client  the same company is one client, however it came in: by name, website or its page on Merlin
 *   op      each request of lib/moneyTypes.ts MoneyOp
 *
 * A client that was not touched stays the very object it was: the server writes only what changed. Nothing is filled in that
 * nobody said, but for the day a month starts (the 1st) when only the pay is known, and that is marked `unsure`.
 *
 * Pure: no I/O, no clock and relative imports only.
 */
import { hostOf, nameFromHost, suggestCompanies } from "./companyDirectory";
import { dealMonths, isDay, isMonth, monthOf, monthsApart, plusDays, plusMonths, renewsFor, sameDay, type GoalStep } from "./money";
import { finishDraft, freshDrafts } from "./moneyDrafts";
import { asLeft, endOf, lookAt, nextStart, priceOn, replacedFrom, stopOf, termPay } from "./moneyLook";
import type { BookTerm, MoneyAnswer, MoneyOp, MoneySource, SourceClient, SourceDeal, SowAnswers, TermField, TermInput } from "./moneyTypes";
import { AFTER_WORDS, KIND_WORDS, LOCKED, MONEY_LIMITS, NO, SAY, WANT_WORDS, lastDayOf } from "./moneyWords";

export interface MoneyCtx {
  /** A fresh id for this tap: what it makes is named after it, so the browser's page and the server's agree. */
  id: string;
  /** When (ISO). */
  at: string;
}
type Field = Extract<MoneyAnswer, { ok: false }>["field"];
export type MoneyDone = { ok: true; source: MoneySource; say: string; id?: string } | { ok: false; say: string; field?: Field };

/* ---------- what was typed ---------- */

const NUMBER = /\d{1,3}(?:[ ,.'’]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d+)?/g;
const GROUPED = /^\d{1,3}(?:[ ,.'’]\d{3})+(?:[.,]\d{1,2})?$/;
/** The number as it was meant: "8,500.50", "8.500,50", "8 500" and "8,5". Three digits after a mark split thousands, but in "8.500k". */
function numberOf(s: string, scaled = false): number {
  const last = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  const marks = s.replace(/[\d ]/g, "");
  const thousands = GROUPED.test(s) && s.length - last - 1 === 3 && !(scaled && marks === ".") && marks[0] === marks[marks.length - 1];
  return Number(last < 0 || thousands ? s.replace(/\D/g, "") : `${s.slice(0, last).replace(/\D/g, "")}.${s.slice(last + 1).replace(/\D/g, "")}`);
}
const flat = (raw: unknown) => String(raw ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 200);
/** What a price was said to be for. */
type Per = "hour" | "day" | "week" | "month" | "quarter" | "year";
const PER: [Per, RegExp][] = [
  ["hour", /\/ ?(?:hr|hour|h)s?\b|\b(?:an|per|each) ?hours?\b|\bhourly\b|\bph\b/],
  ["day", /\/ ?days?\b|\b(?:a|per|each) ?day\b|\bdaily\b/],
  ["week", /\/ ?(?:wk|week)s?\b|\b(?:a|per|each) ?week\b|\bweekly\b/],
  ["quarter", /\/ ?(?:qtr|quarter|q)s?\b|\b(?:a|per|each) ?quarter\b|\bquarterly\b/],
  ["year", /\/ ?(?:yr|year|y)s?\b|\b(?:a|per|each) ?(?:year|annum)\b|\b(?:yearly|annually|annual)\b/],
  ["month", /\/ ?(?:mo|mth|month|m)s?\b|\b(?:a|per|each) ?(?:month|mo)\b|\bmonthly\b|\bpm\b/],
];
/** The months each lasts. An hour and a day say nothing about a month's pay. */
const LASTS: Partial<Record<Per, number>> = { week: 12 / 52, month: 1, quarter: 3, year: 12 };
type Typed = { cents: number; per?: Per };
/** An amount of dollars, in cents. What can't be read says why, so the answer is about what was typed. */
export function centsOf(raw: unknown): Typed | "none" | "many" | "currency" | "much" {
  if (typeof raw === "number") return !Number.isFinite(raw) || raw < 0 ? "none" : raw * 100 >= MONEY_LIMITS.cents ? "much" : { cents: Math.round(raw * 100) };
  const s = flat(raw);
  if (/[€£¥₹]|\b(?:eur|euros?|gbp|pounds?|sterling|cad|aud|nzd|chf|francs?|inr|rupees?|jpy|yen)\b|\b(?:c|a|ca|au|nz)\$/.test(s)) return "currency";
  const found = [...s.matchAll(NUMBER)];
  if (!found.length || /^\W*[-−–(]/.test(s) || s.includes("%")) return "none";
  if (found.length > 1) return "many";
  const m = found[0];
  const rest = s.slice(m.index! + m[0].length);
  const big = rest.match(/^ ?(k|thousand|grand|mm?|mil|million)(?![a-z])/)?.[1];
  const n = numberOf(m[0], !!big) * (!big ? 1 : /^m/.test(big) ? 1_000_000 : 1000);
  if (!Number.isFinite(n)) return "none";
  if (n * 100 >= MONEY_LIMITS.cents) return "much";
  const per = PER.find(([, re]) => re.test(rest))?.[0];
  return { cents: Math.round(n * 100), ...(per ? { per } : {}) };
}
/** What it comes to for so many months: "$120,000 a year" is $10,000 for one. Null: it was said for an hour or a day. */
export const forMonths = (r: Typed, months: number): number | null => (!r.per ? r.cents : LASTS[r.per] ? Math.round((r.cents * months) / LASTS[r.per]!) : null);
/** Why an amount can't be kept. `what`: the sentence for this field. */
export const wrongAmount = (r: string, what: string) => (r === "many" ? NO.oneAmount : r === "currency" ? NO.dollars : r === "much" ? NO.tooMuch : what);
/** One count typed with or without its word: "25", "25 hours a month", "10 hours a week". */
function countOf(raw: unknown): { n: number; s: string } | null {
  if (typeof raw === "number") return Number.isFinite(raw) && raw >= 0 ? { n: raw, s: "" } : null;
  const s = flat(raw);
  if (/^(?:none|no|zero|nothing)\b/.test(s)) return { n: 0, s };
  const found = [...s.matchAll(NUMBER)];
  return found.length === 1 && !/^\W*[-−–]/.test(s) ? { n: numberOf(found[0][0]), s } : null;
}
export function hoursIn(raw: unknown): number | null {
  const c = countOf(raw);
  if (!c) return null;
  return Math.round((/\bweek|\/ ?wk\b/.test(c.s) ? (c.n * 52) / 12 : c.n) * 100) / 100;
}
export function daysIn(raw: unknown): number | null {
  const c = countOf(raw);
  return c ? Math.round(c.n * (/\bweek/.test(c.s) ? 7 : /\bmonth/.test(c.s) ? 30 : /\byear/.test(c.s) ? 365 : 1)) : null;
}
/** Months, one or more. */
export function monthsIn(raw: unknown): number | null {
  const c = countOf(raw);
  return c ? Math.round(c.n * (/\byear|\byr/.test(c.s) ? 12 : 1)) || null : null;
}
const wrongMonths = (n: number | null) => (n === null ? NO.months : n > MONEY_LIMITS.months ? NO.monthsLong : null);
const NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** A day as a date box sends it, or as people write it with its year. A month alone is its first day, or its last when `end`. */
export function dayIn(raw: unknown, end = false): string | null {
  const s = flat(raw).replace(/(\d)(?:st|nd|rd|th)\b/g, "$1").replace(/t\d{2}:.*$/, "");
  const two = (v: string | number) => String(v).padStart(2, "0");
  let day: string | null = null;
  let month: string | null = null;
  const iso = s.match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/);
  const us = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  const word = s.match(/^(?:(\d{1,2}) )?([a-z]{3,9})\.?(?: (\d{1,2}))?,? (\d{4})$/);
  if (iso) [month, day] = [`${iso[1]}-${two(iso[2])}`, iso[3] ? `${iso[1]}-${two(iso[2])}-${two(iso[3])}` : null];
  else if (us) {
    const [m, d] = Number(us[1]) > 12 ? [us[2], us[1]] : [us[1], us[2]];
    day = `${us[3]}-${two(m)}-${two(d)}`;
  } else if (word) {
    const k = NAMES.indexOf(word[2].slice(0, 3)) + 1;
    if (!k) return null;
    month = `${word[4]}-${two(k)}`;
    day = word[1] || word[3] ? `${month}-${two(word[1] ?? word[3])}` : null;
  }
  if (!day && isMonth(month)) day = end ? lastDayOf(`${month}-01`, 1) : `${month}-01`;
  return isDay(day) && day >= "1970-01-01" && day < "2100-01-01" ? day : null;
}
const monthIn = (raw: unknown): string | null => {
  const d = dayIn(raw);
  return d && monthOf(d);
};

/* ---------- one agreement ---------- */

type TermRead = { ok: true; term: BookTerm } | { ok: false; say: string; field: TermField };
const plain = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const isKey = <T extends string>(words: Record<T, string>, v: unknown): v is T => typeof v === "string" && Object.hasOwn(words, v);

/**
 * An agreement from what was sent, over the one on file (`was`) or by itself. Parts left out stay; null clears. The same reader
 * for every way in: the form, "They renewed", a deal that was won, and "Change something" on a file that was read.
 */
export function readTerm(was: BookTerm | null, sent: TermInput, x: { id: string; name: string | null; today: string }): TermRead {
  const set = plain(sent) as TermInput;
  const no = (field: TermField, say: string): TermRead => ({ ok: false, say, field });
  const has = (k: keyof TermInput) => set[k] !== undefined;
  const blank = (v: unknown) => v === null || v === "";
  const t: BookTerm = was ? { ...was } : { id: x.id, kind: "retainer", cents: 0 };
  const unsure = new Set(was?.unsure);

  // How they pay. What the new kind has no use for goes.
  if (has("kind") && !blank(set.kind)) {
    if (!isKey(KIND_WORDS, set.kind)) return no("kind", NO.kind);
    t.kind = set.kind;
  }
  if (t.kind !== "hourly") for (const k of ["hours", "minHours"] as const) delete t[k];
  if (t.kind !== "retainer") for (const k of ["every", "steps"] as const) delete t[k];
  if (t.kind !== "project") delete t.want;
  else {
    for (const k of ["then", "renewMonths", "notice", "early", "earlyFrom", "next"] as const) delete t[k];
    unsure.clear();
  }

  if (t.kind === "retainer" && has("every")) {
    const n = blank(set.every) ? 1 : Number(set.every);
    if (![1, 3, 6, 12].includes(n)) return no("every", NO.every);
    if (n === 1) delete t.every;
    else t.every = n;
  }
  const what = t.kind === "project" ? NO.project : t.kind === "hourly" ? NO.hour : NO.amount(x.name);
  if (has("amount") || !was) {
    const r = centsOf(set.amount);
    if (typeof r === "string") return no("amount", wrongAmount(r, what));
    // A retainer's price is for its billing cycle, whatever stretch it was typed for.
    const cents = t.kind === "retainer" ? forMonths(r, t.every ?? 1) : !r.per || (t.kind === "hourly" && r.per === "hour") ? r.cents : null;
    if (!cents) return no("amount", what);
    if (cents >= MONEY_LIMITS.cents) return no("amount", NO.tooMuch);
    t.cents = cents;
  }
  if (t.kind === "hourly") {
    if (has("hours") || t.hours === undefined) {
      const h = hoursIn(set.hours);
      if (!h) return no("hours", NO.hours);
      if (h > MONEY_LIMITS.hours) return no("hours", NO.tooManyHours);
      t.hours = h;
    }
    if (has("minHours")) {
      const h = blank(set.minHours) ? 0 : hoursIn(set.minHours);
      if (h === null) return no("minHours", NO.hours);
      if (h) t.minHours = h;
      else delete t.minHours;
    }
    if ((t.minHours ?? 0) > t.hours) return no("minHours", NO.minHours(t.hours));
  }

  // From when, and until when.
  if (has("start")) {
    if (blank(set.start)) delete t.start;
    else {
      const d = dayIn(set.start);
      if (!d) return no("start", NO.day);
      t.start = d;
      // Work that is still to begin counts its months from its own first day.
      if (d > x.today && !has("next")) delete t.next;
    }
  }
  if (has("until") && !(blank(set.until) && has("months") && !blank(set.months))) {
    if (blank(set.until)) delete t.until;
    else {
      const d = dayIn(set.until, true);
      if (!d) return no("until", t.kind === "project" ? NO.projectEnds : NO.day);
      t.until = d;
    }
  } else if (has("months")) {
    if (blank(set.months)) delete t.until;
    else {
      const n = monthsIn(set.months);
      const bad = wrongMonths(n);
      if (bad) return no("months", bad);
      t.until = lastDayOf(t.start ?? `${monthOf(x.today)}-01`, n!);
    }
  }
  if (t.kind === "project" && !t.until) return no("until", NO.projectEnds);
  if (t.until && t.start && t.until < t.start) return no("until", NO.until(t.start, x.today));

  if (t.kind !== "project") {
    if (has("then")) {
      if (blank(set.then)) delete t.then;
      else if (isKey(AFTER_WORDS, set.then)) t.then = set.then;
      else return no("then", NO.then);
    }
    if (has("renewMonths")) {
      const n = blank(set.renewMonths) ? 0 : monthsIn(set.renewMonths);
      const bad = wrongMonths(n);
      if (bad) return no("renewMonths", bad);
      if (n) t.renewMonths = n;
      else delete t.renewMonths;
    }
    if (has("notice")) {
      unsure.delete("notice");
      delete t.notice;
      if (set.notice === "unsure") unsure.add("notice");
      else if (!blank(set.notice)) {
        const n = daysIn(set.notice);
        if (n === null) return no("notice", NO.notice);
        if (n > MONEY_LIMITS.notice) return no("notice", NO.noticeLong);
        t.notice = n;
      }
    }
    if (has("early")) {
      unsure.delete("early");
      if (blank(set.early)) for (const k of ["early", "earlyFrom"] as const) delete t[k];
      else if (set.early === "unsure") {
        // They can leave, on a notice nobody knows yet: counted as none, so nothing is called committed that may not be.
        t.early = 0;
        unsure.add("early");
      } else {
        const n = daysIn(set.early);
        if (n === null) return no("early", NO.notice);
        if (n > MONEY_LIMITS.notice) return no("early", NO.noticeLong);
        t.early = n;
      }
    }
    if (t.until) {
      delete t.next;
      unsure.delete("next");
      if (t.then !== "renews") delete t.renewMonths;
    } else {
      for (const k of ["then", "renewMonths", "early", "earlyFrom"] as const) delete t[k];
      unsure.delete("early");
      if (has("next")) {
        unsure.delete("next");
        delete t.next;
        if (!blank(set.next)) {
          const d = dayIn(set.next);
          if (!d) return no("next", NO.day);
          t.next = d;
        }
      }
      if (t.start && unsure.delete("next")) delete t.next;
      if (!t.next && !t.start) {
        t.next = `${plusMonths(monthOf(x.today), 1)}-01`;
        unsure.add("next");
      }
    }
  }
  if (has("steps")) {
    const list = Array.isArray(set.steps) ? set.steps : [];
    if (!list.length) delete t.steps;
    else if (t.kind !== "retainer") return no("steps", NO.stepsKind);
    else if (list.length > MONEY_LIMITS.steps) return no("steps", NO.stepsMany);
    else {
      const by = new Map<string, number>();
      for (const s of list) {
        const from = dayIn(plain(s).from);
        if (!from) return no("steps", NO.steps);
        const r = centsOf(plain(s).amount);
        // A month off is $0, so nothing at all is a price too.
        const cents = typeof r === "string" ? null : forMonths(r, t.every ?? 1);
        if (cents === null) return no("steps", typeof r === "string" ? wrongAmount(r, NO.oneAmount) : NO.oneAmount);
        by.set(from, cents);
      }
      t.steps = [...by].sort(([a], [b]) => a.localeCompare(b)).map(([from, cents]) => ({ from, cents }));
    }
  }

  if (has("unsigned")) {
    delete t.unsigned;
    if (set.unsigned === true) {
      t.unsigned = true;
      delete t.signed;
    }
  }
  if (has("signed")) {
    if (blank(set.signed)) delete t.signed;
    else {
      const d = dayIn(set.signed);
      if (!d) return no("signed", NO.day);
      t.signed = d;
      if (!has("unsigned")) delete t.unsigned;
    }
  }
  if (t.kind === "project" && has("want")) {
    if (blank(set.want)) delete t.want;
    else if (isKey(WANT_WORDS, set.want)) t.want = set.want;
    else return no("want", NO.want);
  }
  if (has("share")) {
    const s = String(set.share ?? "").replace(/\s+/g, " ").trim();
    if (s.length > MONEY_LIMITS.share) return no("share", NO.shareLong);
    if (s) t.share = s;
    else delete t.share;
  }
  if (unsure.size) t.unsure = [...unsure];
  else delete t.unsure;
  // Another end typed for an agreement they left is the member's own word on when it was over.
  if (t.left && t.until && t.until !== was?.until) delete t.left;
  return { ok: true, term: was && same(was, t) ? was : t };
}
/**
 * What was typed under "Change something" on a draft, as parts of its agreement, while other questions may still be open: each
 * part is read as it would be on a whole one. A part that was cleared is there as undefined.
 */
function partsOf(was: Partial<BookTerm>, sent: TermInput, x: { id: string; name: string | null; today: string }): { ok: true; set: Partial<BookTerm> } | Extract<TermRead, { ok: false }> {
  const kind = isKey(KIND_WORDS, sent.kind) ? sent.kind : (was.kind ?? "retainer");
  const filled: BookTerm = { cents: 1, ...(kind === "hourly" ? { hours: MONEY_LIMITS.hours } : {}), ...(kind === "project" ? { until: "2099-12-31" } : {}), ...was, id: x.id, kind: was.kind ?? kind };
  const r = readTerm(filled, sent, x);
  if (!r.ok) return r;
  const parts: Partial<Record<keyof TermInput, (keyof BookTerm)[]>> = { amount: ["cents"], months: ["until"], notice: ["notice", "unsure"], early: ["early", "earlyFrom", "unsure"], next: ["next", "unsure"], signed: ["signed", "unsigned"], unsigned: ["signed", "unsigned"] };
  const keys = Object.keys(sent).filter((k) => sent[k as keyof TermInput] !== undefined).flatMap((k) => parts[k as keyof TermInput] ?? [k as keyof BookTerm]);
  return { ok: true, set: Object.fromEntries(keys.map((k) => [k, r.term[k]])) };
}
const FACTS = ["kind", "cents", "hours", "minHours", "every", "start", "until", "then", "renewMonths", "notice", "early", "earlyFrom", "next", "steps", "unsigned", "signed", "want", "share", "unsure", "off", "replaces", "left"] as const;
/** The same agreement, whatever it is called. */
const same = (a: BookTerm, b: BookTerm, ...but: (typeof FACTS)[number][]) => FACTS.every((k) => but.includes(k) || JSON.stringify(a[k]) === JSON.stringify(b[k]));

/* ---------- who a client is ---------- */

/** "Norwood Dental, LLC", "norwood dental" and "The Norwood Dental" are one name. */
export const sameName = (name: string): string =>
  name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[,\s]+(?:inc|incorporated|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|plc|pllc|gmbh|llp)\.?$/, "")
    .replace(/^the\s+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");

interface Who {
  name: string;
  site?: string;
  company?: string;
}
/** A client from a name or a website, in any form. Null: neither was given. */
export function whoIs(v: { name?: unknown; site?: unknown; company?: unknown }): Who | null {
  const typed = String(v.name ?? "").replace(/\s+/g, " ").trim();
  const alone = /\s/.test(typed) ? null : hostOf(typed);
  const site = (v.site ? hostOf(String(v.site)) : null) ?? alone ?? undefined;
  const name = alone ? (suggestCompanies(alone, 1)[0]?.name ?? nameFromHost(alone)) : typed || (site ? (suggestCompanies(site, 1)[0]?.name ?? nameFromHost(site)) : "");
  if (!sameName(name)) return null;
  return { name, ...(site ? { site } : {}), ...(typeof v.company === "string" && v.company ? { company: v.company } : {}) };
}
/** The client on file for this company: its page on Merlin first, then its website, then its name when neither says otherwise. */
export function findClient(clients: readonly SourceClient[], v: Who): SourceClient | undefined {
  const apart = (a: string | undefined, b: string | undefined) => !!a && !!b && a !== b;
  const key = v.name === LOCKED ? null : sameName(v.name);
  return (
    (v.company && clients.find((c) => c.company === v.company)) ||
    (v.site && clients.find((c) => c.site === v.site && !apart(c.company, v.company))) ||
    (key ? clients.find((c) => c.name !== LOCKED && sameName(c.name) === key && !apart(c.company, v.company) && !apart(c.site, v.site)) : undefined) ||
    undefined
  );
}

/* ---------- one client's agreements ---------- */

/**
 * The client is here after all: no last day. Work they had not finished by then is marked as left that day, and says what it said
 * before, so nothing of it is lost. A last day still ahead that the new work (`start`) comes before never happens: they stay.
 */
function backAgain(c: SourceClient, today: string, start?: string): SourceClient {
  if (!c.leaving) return c;
  const { leaving, ...rest } = c;
  if (leaving >= today && !(start && start > plusDays(leaving, 1))) return rest;
  return { ...rest, terms: c.terms.map((t) => ((stopOf(t) ?? "9999") <= leaving ? t : { ...t, left: leaving })) };
}
/** One more agreement with a client: one who left is back with it, unless it is over by the last day they gave. */
function goesOn(c: SourceClient, t: BookTerm, today: string): SourceClient {
  if (!c.leaving || (stopOf(t) ?? "9999") <= c.leaving) return c;
  const { leaving, ...rest } = c;
  return leaving < today ? backAgain(c, today) : { ...rest, terms: c.terms.map((x) => ((stopOf(x) ?? "9999") <= leaving ? x : { ...x, left: leaving })) };
}
const isSteady = (t: BookTerm) => t.kind !== "project";
/** The agreement a change is about when none is named: the one that pays most now, else the last one there was. */
function mainTerm(c: SourceClient, today: string): BookTerm | undefined {
  const l = lookAt(c, today);
  return l.pays[0] ?? l.projects[0] ?? [...c.terms].sort((a, b) => (endOf(b) ?? "").localeCompare(endOf(a) ?? "")).find((t) => !replacedFrom(c.terms, t)) ?? c.terms[c.terms.length - 1];
}
/** The agreement in force in a month: the one named, or whichever took its place by then. */
function termIn(c: SourceClient, t: BookTerm, month: string): BookTerm {
  for (let k = 0; k < c.terms.length; k++) {
    const n = c.terms.find((x) => x.replaces === t.id && x.id !== t.id && !x.unsigned && monthOf(x.start ?? x.next ?? "9999-12") <= month);
    if (!n) return t;
    t = n;
  }
  return t;
}
const startMonth = (t: BookTerm) => (t.start ? monthOf(t.start) : null);

/* ---------- a tap ---------- */

export function applyMoney(source: MoneySource, op: MoneyOp, ctx: MoneyCtx): MoneyDone {
  const { today } = source;
  const now = monthOf(today);
  const ids = { client: `mc_${ctx.id}`, term: `mt_${ctx.id}` };
  const no = (say: string, field?: Field): MoneyDone => ({ ok: false, say, ...(field ? { field } : {}) });
  const yes = (next: MoneySource, say: string, id?: string): MoneyDone => ({ ok: true, source: next, say, ...(id ? { id } : {}) });
  const clientOf = (id: unknown) => source.clients.find((c) => c.id === id);
  /** One client changed: the others stay the objects they were. */
  const put = (c: SourceClient, from: MoneySource = source): MoneySource => ({ ...from, clients: from.clients.some((x) => x.id === c.id) ? from.clients.map((x) => (x.id === c.id ? { ...c, changed: ctx.at } : x)) : [...from.clients, c] });
  /** An agreement read for a client, put in its place or added. */
  const withTerm = (c: SourceClient, t: BookTerm): SourceClient => ({ ...c, terms: c.terms.some((x) => x.id === t.id) ? c.terms.map((x) => (x.id === t.id ? t : x)) : [...c.terms, t] });
  const full = (c: SourceClient) => c.terms.length >= MONEY_LIMITS.terms;
  const newClient = (v: Who, id: string, more: Partial<SourceClient> = {}): SourceClient => ({ id, name: v.name, ...(v.site ? { site: v.site } : {}), ...(v.company ? { company: v.company } : {}), terms: [], from: "typed", at: ctx.at, ...more });
  const suggested = (id: unknown) => (typeof id === "string" && id ? source.suggestions.find((s) => s.id === id && !s.client) : undefined);
  const whoOf = (v: { name?: unknown; site?: unknown; company?: unknown; suggestion?: unknown }): Who | null => {
    const s = suggested(v.suggestion);
    return whoIs({ name: v.name || s?.face.name, site: v.site || s?.face.site, company: v.company || s?.face.company });
  };
  /** Where it came from: a won deal's client is known by the deal. */
  const fromOf = (id: unknown): Partial<SourceClient> => {
    const s = suggested(id);
    return s?.from === "won" ? { from: "won", dealId: s.id } : {};
  };
  /** The client on file, with what it was still missing. */
  const known = (c: SourceClient, v: Who, suggestion?: unknown): SourceClient => {
    const more = { ...(v.site && !c.site ? { site: v.site } : {}), ...(v.company && !c.company ? { company: v.company } : {}), ...(c.dealId ? {} : { dealId: fromOf(suggestion).dealId }) };
    return Object.values(more).some(Boolean) ? { ...c, ...more } : c;
  };

  switch (op.op) {
    case "addClient": {
      if (op.suggestion && !suggested(op.suggestion) && !op.name) return no(NO.suggestion, "name");
      const v = whoOf(op);
      if (!v) return no(NO.name, "name");
      if (v.name.length > MONEY_LIMITS.name) return no(NO.nameLong, "name");
      const set = plain(op.term) as TermInput;
      const pays = Object.keys(set).length > 0;
      const had = findClient(source.clients, v);
      if (!had && source.clients.length >= MONEY_LIMITS.clients) return no(NO.clients, "name");
      const c = had ? known(had, v, op.suggestion) : newClient(v, ids.client, fromOf(op.suggestion));
      if (!pays) return had ? yes(c === had ? source : put(c), SAY.had(had.name), had.id) : yes(put(c), SAY.added(c.name), c.id);
      // A deal that was won names its agreement, so it is known by it from then on.
      const won = suggested(op.suggestion)?.from === "won" ? op.suggestion : null;
      const r = readTerm(null, set, { id: won ? `mt_${won}` : ids.term, name: c.name, today });
      if (!r.ok) return no(r.say, r.field);
      const twin = c.terms.find((t) => same(t, r.term, "unsure"));
      if (twin && !c.leaving) return yes(c === had ? source : put(c), SAY.had(c.name), c.id);
      // One name typed twice is one client. A new deal won with a client they have is a second agreement.
      if (c.terms.length && !won && !lookAt(c, today).over) return no(NO.other(c.name), "name");
      if (full(c)) return no(NO.terms);
      return yes(put(withTerm(goesOn(c, r.term, today), r.term)), had ? SAY.saved : SAY.added(c.name), c.id);
    }

    case "addClients": {
      const list = Array.isArray(op.clients) ? op.clients.slice(0, MONEY_LIMITS.clients) : [];
      let next = source;
      let added = 0;
      let last: SourceClient | undefined;
      let found = 0;
      for (const [k, item] of list.entries()) {
        const v = whoOf(plain(item));
        if (!v) continue;
        if (v.name.length > MONEY_LIMITS.name) return no(NO.nameLong, "name");
        found++;
        const had = findClient(next.clients, v);
        if (had) {
          last = known(had, v, plain(item).suggestion);
          if (last !== had) next = put(last, next);
          continue;
        }
        if (next.clients.length >= MONEY_LIMITS.clients) return no(NO.clients, "name");
        last = newClient(v, k ? `${ids.client}_${k}` : ids.client, fromOf(plain(item).suggestion));
        next = put(last, next);
        added++;
      }
      if (!found) return no(NO.name, "name");
      return yes(next, added > 1 ? SAY.addedMany(added) : added ? SAY.added(last!.name) : found === 1 ? SAY.had(last!.name) : SAY.hadAll, last?.id);
    }

    case "setTerm": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const was = op.term ? c.terms.find((t) => t.id === op.term) : mainTerm(c, today);
      if (op.term && !was) return no(NO.term);
      const r = readTerm(was ?? null, op.set, { id: ids.term, name: c.name, today });
      if (!r.ok) return no(r.say, r.field);
      return yes(r.term === was ? source : put(withTerm(c, r.term)), SAY.saved, c.id);
    }

    case "addTerm": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      if (op.replaces && !c.terms.some((t) => t.id === op.replaces)) return no(NO.term);
      if (full(c)) return no(NO.terms);
      const r = readTerm(null, op.set, { id: ids.term, name: c.name, today });
      if (!r.ok) return no(r.say, r.field);
      const t = r.term;
      if (op.replaces) {
        t.replaces = op.replaces;
        // The first one ends the month this one starts: with no day given, that is this month.
        if (!t.start && (!t.next || t.unsure?.includes("next"))) t.start = `${now}-01`;
      }
      return yes(put(withTerm(goesOn(c, t, today), t)), SAY.saved, c.id);
    }

    case "dropTerm": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const t = c.terms.find((x) => x.id === op.term);
      if (!t) return no(NO.term);
      const terms = c.terms.filter((x) => x !== t).map((x) => {
        if (x.replaces !== t.id) return x;
        const { replaces: _gone, ...rest } = x;
        return t.replaces ? { ...rest, replaces: t.replaces } : rest;
      });
      return yes(put(asLeft({ ...c, terms })), SAY.dropped, c.id);
    }

    case "rename": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const v = whoIs({ name: op.name ?? c.name, site: op.site });
      if (!v || (op.name !== undefined && !String(op.name ?? "").trim()) || (op.site && !hostOf(String(op.site)))) return no(NO.name, "name");
      if (v.name.length > MONEY_LIMITS.name) return no(NO.nameLong, "name");
      const other = findClient(source.clients.filter((x) => x !== c), v);
      if (other) return no(NO.other(other.name), "name");
      const { site: _was, company, ...rest } = c;
      const site = op.site === undefined ? (v.site ?? c.site) : v.site;
      // Another name or website is another company: its page on Merlin is no longer this client's.
      const still = c.name === LOCKED || (sameName(v.name) === sameName(c.name) && !(site && c.site && site !== c.site));
      return yes(put({ ...rest, name: v.name, ...(site ? { site } : {}), ...(company && still ? { company } : {}) }), SAY.saved, c.id);
    }

    case "removeClient": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const key = sameName(c.name);
      return yes(
        {
          ...source,
          clients: source.clients.filter((x) => x !== c),
          // Off the list means off it: Merlin does not suggest them again on the same page.
          suggestions: source.suggestions.filter((s) => s.id !== c.dealId && !(c.company && s.face.company === c.company) && !(c.name !== LOCKED && sameName(s.face.name) === key)),
        },
        SAY.removed(c.name),
        c.id,
      );
    }

    case "leaving": {
      const on = clientOf(op.client);
      if (!on) return no(NO.client);
      const c = asLeft(on);
      const { leaving: _gone, ...rest } = c;
      const over = lookAt(rest, today).over;
      // What was there before is there again. Where that ended by its own terms, it did.
      if (op.day === null) return yes(c.leaving ? put(rest) : source, over ? SAY.ended(c.name, over, today) : SAY.staying(c.name), c.id);
      // Any day at all: ahead, past, before what is committed. A month alone is its last day.
      const day = dayIn(op.day, true);
      if (!day) return no(NO.day, "day");
      // Work that ended by its own terms and went on for longer than they said: it ended on this day.
      const longer = over && day > over ? { ...rest, terms: rest.terms.map((t) => (endOf(t) === over && !replacedFrom(rest.terms, t) ? { ...t, until: day } : t)) } : null;
      return yes(longer ? put(longer) : day === c.leaving ? source : put({ ...c, leaving: day }), SAY.leaving(c.name, day, today), c.id);
    }

    case "still": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const over = lookAt(c, today).over;
      const ended = c.terms.filter((t) => isSteady(t) && endOf(t) === over && !replacedFrom(c.terms, t));
      if (!over || !ended.length) return op.yes && c.terms.length && !over ? yes(source, SAY.staying(c.name), c.id) : no(NO.still(c.name));
      if (!op.yes) return yes(put({ ...c, leaving: over }), SAY.ended(c.name, over, today), c.id);
      const on = backAgain(c, today);
      return yes(put({ ...on, terms: on.terms.map((t) => (ended.some((x) => x.id === t.id) ? { ...t, then: "monthly" as const } : t)) }), SAY.staying(c.name), c.id);
    }

    case "renewed": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      if (!c.terms.length) return no(NO.noPay(c.name));
      const months = op.months === null || op.months === undefined ? null : monthsIn(op.months);
      const bad = op.months === null || op.months === undefined ? null : wrongMonths(months);
      if (bad) return no(bad, "months");
      const l = lookAt(c, today);
      const base = l.pays[0] ?? [...c.terms].filter((t) => isSteady(t) && !replacedFrom(c.terms, t)).sort((a, b) => (endOf(b) ?? "").localeCompare(endOf(a) ?? ""))[0];
      const from = op.start ? dayIn(op.start) : nextStart(l, today);
      if (!from) return no(NO.day, "start");
      const kind = base?.kind ?? "retainer";
      const then = op.then ?? (base?.until ? base.then : undefined);
      const r = readTerm(
        null,
        {
          kind,
          amount: op.amount ?? (base ? (kind === "hourly" ? base.cents : priceOn(base, from)) / 100 : ""),
          ...(kind === "hourly" ? { hours: base!.hours, minHours: base!.minHours ?? null } : { every: (base?.every ?? 1) as 1 }),
          start: from,
          months,
          ...(months && then ? { then } : {}),
          ...(months && then === "renews" && base?.renewMonths ? { renewMonths: base.renewMonths } : {}),
          notice: op.notice ?? (base?.unsure?.includes("notice") ? "unsure" : (base?.notice ?? null)),
          ...(months && base?.early !== undefined ? { early: base.unsure?.includes("early") ? "unsure" : base.early } : {}),
          ...(op.signed ? { signed: op.signed } : {}),
          ...(base?.share ? { share: base.share } : {}),
        },
        { id: ids.term, name: c.name, today },
      );
      if (!r.ok) return no(r.say, r.field);
      // Said twice, it is the same renewal with other words, never a second one after it.
      const twin = base && c.terms.find((t) => t.replaces === base.id && startMonth(t) === monthOf(from));
      if (!twin && full(c)) return no(NO.terms);
      const t: BookTerm = { ...r.term, ...(twin ? { id: twin.id } : {}), ...(base ? { replaces: base.id } : {}) };
      return yes(put(withTerm(backAgain(c, today, from), t)), SAY.renewed(c.name, t.until ?? null, today), c.id);
    }

    case "newPrice": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      if (!c.terms.length) return no(NO.noPay(c.name));
      const named = op.term ? c.terms.find((t) => t.id === op.term) : mainTerm(c, today);
      if (!named) return no(NO.term);
      const month = monthIn(op.from);
      if (!month) return no(NO.priceFrom, "from");
      const t = termIn(c, named, month);
      if (t.kind === "project") return no(NO.priceProject);
      const first = `${month}-01`;
      // Read as this agreement's own price, so "$250" is an hour's or a quarter's as the agreement has it.
      const r = readTerm(t, { amount: op.amount }, { id: t.id, name: c.name, today });
      if (!r.ok) return no(r.say, r.field);
      const cents = r.term.cents;
      const said = (n: BookTerm) => SAY.newPrice(c.name, termPay(n, first > today ? first : today).pays, month, today);
      if (startMonth(t) && startMonth(t)! >= month) {
        // From its first month on: that is its price.
        const steps = t.steps?.filter((s) => monthOf(s.from) > startMonth(t)!);
        const n = { ...t, cents, steps };
        if (!steps?.length) delete n.steps;
        return yes(put(withTerm(c, n)), said(n), c.id);
      }
      if (t.kind === "retainer") {
        const steps = [...(t.steps ?? []).filter((s) => monthOf(s.from) !== month), { from: first, cents }].sort((a, b) => a.from.localeCompare(b.from));
        if (steps.length > MONEY_LIMITS.steps) return no(NO.stepsMany);
        const n = { ...t, steps };
        return yes(put(withTerm(c, n)), said(n), c.id);
      }
      // An hour's price has no steps: the same agreement goes on at the new one, on the same day of the month.
      if (full(c)) return no(NO.terms);
      const { signed: _signed, next, unsure, ...rest } = t;
      const anchor = (unsure?.includes("next") ? null : next) ?? t.start ?? first;
      const left = unsure?.filter((k) => k !== "next");
      const n: BookTerm = { ...rest, id: ids.term, cents, start: sameDay(anchor, monthsApart(monthOf(anchor), month)), ...(left?.length ? { unsure: left } : {}), ...(t.then === "renews" ? { renewMonths: renewsFor(t) } : {}), replaces: t.id };
      return yes(put(withTerm(c, n)), said(n), c.id);
    }

    case "pause": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      if (op.from === null || op.from === undefined) {
        const { paused: _off, ...rest } = c;
        return yes(c.paused ? put(rest) : source, SAY.backOn(c.name), c.id);
      }
      const from = monthIn(op.from);
      if (!from) return no(NO.pause, "from");
      const to = op.to === null || op.to === undefined || (op.to as string) === "" ? null : monthIn(op.to);
      if (op.to && !to) return no(NO.month, "to");
      if (to && monthsApart(from, to) < 0) return no(NO.pauseTo(from, today), "to");
      return yes(put({ ...c, paused: { from, ...(to ? { to } : {}) } }), SAY.paused(c.name, from, to, today), c.id);
    }

    case "setGoal": {
      const read = (raw: unknown): number | string => {
        const r = centsOf(raw);
        return typeof r === "string" ? wrongAmount(r, NO.goal) : forMonths(r, 1) || NO.goal;
      };
      const cents = read(op.amount);
      if (typeof cents === "string") return no(cents, "goal");
      const from = op.from === undefined || op.from === null ? now : monthIn(op.from);
      if (!from) return no(NO.month, "from");
      const steps: GoalStep[] = [{ from, cents }];
      for (const s of Array.isArray(op.steps) ? op.steps : []) {
        const at = monthIn(plain(s).from);
        const to = read(plain(s).amount);
        if (typeof to === "string") return no(to, "goal");
        if (!at || at <= steps[steps.length - 1].from || steps.length > MONEY_LIMITS.steps) return no(NO.goalStep, "from");
        steps.push({ from: at, cents: to });
      }
      // The goal that runs until the new one begins stays; what is behind us goes.
      const before = source.goal.filter((g) => g.from < from).sort((a, b) => a.from.localeCompare(b.from));
      const kept = before.filter((g, i) => g.from > now || !(before[i + 1] && before[i + 1].from <= now));
      return yes({ ...source, goal: from <= now ? steps : [...kept, ...steps] }, SAY.goal(cents));
    }
    case "clearGoal":
      return yes(source.goal.length ? { ...source, goal: [] } : source, SAY.goalOff);

    case "keepDraft": {
      const d = freshDrafts({ clients: source.clients, drafts: source.drafts }, Date.parse(ctx.at)).find((x) => x.id === op.id);
      if (!d) return no(NO.draft);
      const who = { id: ids.term, name: op.name ?? d.name, today };
      const set = plain(op.set) as TermInput;
      const parts = partsOf(d.term, set, who);
      if (!parts.ok) return no(parts.say, parts.field);
      const done = finishDraft(d, plain(op.answers) as SowAnswers, { ...(op.set ? { set: parts.set } : {}), ...(op.name ? { name: String(op.name) } : {}), ...(op.site ? { site: String(op.site) } : {}) });
      if (!done.ok) return no(done.say);
      // Whole now: read once more as one agreement, so what is kept is what the form would have kept.
      const r = readTerm({ ...done.term, id: ids.term }, set, who);
      if (!r.ok) return no(r.say, r.field);
      const v = whoIs({ name: op.name ?? done.name, site: op.site ?? done.site });
      if (!v) return no(NO.name, "name");
      if (v.name.length > MONEY_LIMITS.name) return no(NO.nameLong, "name");
      const had = clientOf(done.clientId) ?? findClient(source.clients, v);
      if (!had && source.clients.length >= MONEY_LIMITS.clients) return no(NO.clients, "name");
      const internal = done.companyId ? ({ companyId: done.companyId } as Partial<SourceClient>) : {};
      const c = had ? known(had, v) : newClient(v, ids.client, { from: d.from, ...internal });
      const t: BookTerm = { ...r.term };
      if (t.replaces && !c.terms.some((x) => x.id === t.replaces)) delete t.replaces;
      const extra: BookTerm | null = done.also ? { ...done.also, id: `${ids.term}_2`, kind: "project", until: done.also.until ?? t.start ?? today } : null;
      // The same paper read twice is one agreement.
      const twice = (n: BookTerm) => c.terms.some((x) => same(x, n, "unsure", "replaces", "share"));
      const add = [t, ...(extra ? [extra] : [])].filter((n) => !twice(n));
      if (c.terms.length + add.length > MONEY_LIMITS.terms) return no(NO.terms);
      const left = { ...source, drafts: source.drafts.filter((x) => x.id !== d.id) };
      if (!add.length) return yes(left, SAY.had(c.name), c.id);
      return yes(put(add.reduce((on, n) => withTerm(goesOn(on, n, today), n), c), left), had ? SAY.saved : SAY.added(c.name), c.id);
    }
    case "dropDraft":
      return yes(source.drafts.some((d) => d.id === op.id) ? { ...source, drafts: source.drafts.filter((d) => d.id !== op.id) } : source, SAY.draftOff);

    case "wonTerms": {
      const set = plain(op.term) as TermInput;
      const had = source.clients.find((c) => c.terms.some((t) => t.id === `mt_${op.deal}`)) ?? source.clients.find((c) => c.dealId === op.deal);
      const deal = source.deals.find((d) => d.id === op.deal);
      const won = suggested(op.deal);
      if (!had && !deal && !won) return no(NO.deal);
      // Asked again after it was added: the agreement on file changes.
      if (had?.terms.length) {
        const was = had.terms.find((t) => t.id === `mt_${op.deal}`) ?? had.terms[had.terms.length - 1];
        const r = readTerm(was, { ...set, unsigned: !op.signed }, { id: was.id, name: had.name, today });
        if (!r.ok) return no(r.say, r.field);
        return yes(r.term === was ? source : put(withTerm(had, r.term)), op.signed ? SAY.signed(had.name) : SAY.saidYes(had.name), had.id);
      }
      const name = had?.name ?? deal?.name ?? won!.face.name;
      const first: TermInput = { ...(deal ? dealTerm(deal, today) : won?.term) };
      // Another end picked on the form takes the place of the length proposed.
      if (set.until !== undefined || set.kind === "project") delete first.months;
      if (!op.signed && deal) {
        const r = dealWith(deal, set, name, today);
        return "say" in r ? no(r.say, r.field) : yes({ ...source, deals: source.deals.map((d) => (d === deal ? r.deal : d)) }, SAY.saidYes(name), deal.id);
      }
      const r = readTerm(null, { ...first, ...set, ...(op.signed ? {} : { unsigned: true }) }, { id: `mt_${op.deal}`, name, today });
      if (!r.ok) return no(r.say, r.field);
      const v: Who = { name, ...(deal?.site ?? won?.face.site ? { site: (deal?.site ?? won?.face.site)! } : {}), ...(deal?.company ?? won?.face.company ? { company: (deal?.company ?? won?.face.company)! } : {}) };
      const on = had ?? (deal?.replaces ? clientOf(deal.replaces) : undefined) ?? findClient(source.clients, v);
      if (!on && source.clients.length >= MONEY_LIMITS.clients) return no(NO.clients);
      const c = on ? known(on, v) : newClient(v, `mc_${op.deal}`, { from: "won" });
      if (full(c)) return no(NO.terms);
      // New terms with a client they have: the old ones end the month these start.
      const old = deal?.replaces === c.id && isSteady(r.term) ? lookAt(c, today).pays[0] : undefined;
      const t: BookTerm = { ...r.term, ...(old ? { replaces: old.id } : {}) };
      return yes(put({ ...withTerm(goesOn(c, t, today), t), dealId: c.dealId ?? op.deal }, { ...source, deals: source.deals.filter((d) => d !== deal) }), op.signed ? SAY.signed(name) : SAY.saidYes(name), c.id);
    }

    case "renewalPlan": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      return c.terms.length ? yes(source, SAY.plan, c.id) : no(NO.noPay(c.name));
    }

    case "later": {
      const day = dayIn(op.day);
      if (!day || day <= today || day > plusDays(today, 366)) return no(NO.later, "day");
      if (typeof op.move !== "string" || !/^[a-z]{3,8}:[\w:.~-]{1,160}$/.test(op.move)) return no(NO.op);
      const later = Object.fromEntries(Object.entries(source.later).filter(([, d]) => d > today));
      return yes({ ...source, later: { ...later, [op.move]: day } }, SAY.later(day, today));
    }
    case "notClient": {
      const s = suggested(op.suggestion);
      return yes(s ? { ...source, suggestions: source.suggestions.filter((x) => x !== s) } : source, s ? SAY.notClient(s.face.name) : SAY.saved);
    }
    case "stillReal": {
      const d = source.deals.find((x) => x.id === op.deal);
      if (!d) return no(NO.deal);
      // As on the Pipeline: it starts this month from now on, and the times it moved stay with it.
      const { start, moved } = dealMonths(d, today, []);
      return yes(d.noStart || start === d.start ? source : { ...source, deals: source.deals.map((x) => (x === d ? { ...x, start, moved } : x)) }, SAY.real(d.name), d.id);
    }
    // The earlier book is on the server: the page waits for its answer.
    case "undo":
      return yes(source, SAY.undone);
    default:
      return no(NO.op);
  }
}

/* ---------- deals ---------- */

/** A proposal's own terms, as a form would send them. */
export function dealTerm(d: SourceDeal, today: string): TermInput {
  const amount = d.cents / 100;
  const start = d.noStart ? undefined : d.start;
  return d.once ? { kind: "project", amount, ...(start ? { start } : {}) } : { kind: "retainer", amount, start: start ?? monthOf(today), months: d.months ?? null };
}
/** Said yes, not signed: the proposal stays one, at the price, month and length that were agreed. */
function dealWith(d: SourceDeal, set: TermInput, name: string, today: string): { deal: SourceDeal } | { say: string; field: TermField } {
  const once = set.kind ? set.kind === "project" : !!d.once;
  const blank = (v: unknown) => v === null || v === undefined || v === "";
  let cents = d.cents;
  if (!blank(set.amount)) {
    const what = once ? NO.project : set.kind === "hourly" ? NO.hour : NO.amount(name);
    const r = centsOf(set.amount);
    if (typeof r === "string") return { say: wrongAmount(r, what), field: "amount" };
    // A proposal counts by the month: an hour's price at its usual hours, a quarter's as a third.
    const hours = set.kind === "hourly" ? hoursIn(set.hours) : null;
    if (set.kind === "hourly" && !hours) return { say: NO.hours, field: "hours" };
    const every = Number(set.every) || 1;
    cents = hours ? Math.round(r.cents * hours) : once ? r.cents : Math.round((forMonths(r, every) ?? 0) / every);
    if (!(cents > 0)) return { say: what, field: "amount" };
  }
  let { start, noStart, months } = d;
  if (!blank(set.start)) {
    const m = monthIn(set.start);
    if (!m) return { say: NO.month, field: "start" };
    [start, noStart] = [m, undefined];
  }
  if (!blank(set.until)) {
    const day = dayIn(set.until, true);
    if (!day) return { say: once ? NO.projectEnds : NO.day, field: "until" };
    if (monthOf(day) < start) return { say: NO.until(`${start}-01`, today), field: "until" };
    months = Math.max(1, monthsApart(start, monthOf(plusDays(day, 1))));
  } else if (!blank(set.months)) {
    const n = monthsIn(set.months);
    const bad = wrongMonths(n);
    if (bad) return { say: bad, field: "months" };
    months = n!;
  } else if (set.months === null || set.until === null) months = undefined;
  const { once: _once, months: _months, noStart: _noStart, ...rest } = d;
  return { deal: { ...rest, cents, start, ...(once ? { once: true as const } : {}), ...(months && !once ? { months } : {}), ...(noStart ? { noStart } : {}), saidYes: d.saidYes ?? today } };
}
