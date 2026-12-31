/**
 * One tap on Money, worked out: applyMoney(source, op, { id, at }) gives what is on file after it and the one line to say, or a
 * plain sentence that says what to type or tap instead. The server runs it inside its lock (lib/moneyStore.ts); the browser runs
 * the same code first, so a save shows at once, and a preview ("After they leave") is the page of a changed source.
 *
 *   read    what was typed or tapped (lib/moneyTyped.ts): "$8,500", "8.5k" and 8500 are one amount, "2 weeks" is 14 days
 *   term    one agreement from the parts that were sent (readTerm). A part left out stays as it is, so two tabs don't undo each other
 *   client  the same company is one client, however it came in: by name, website or its page on Merlin
 *   op      each request of lib/moneyTypes.ts MoneyOp
 *
 * A client that was not touched stays the very object it was: the server writes only what changed. Nothing is filled in that
 * nobody said, but for the day a month starts (the 1st) when only the pay is known, and that is marked `unsure`.
 *
 * Pure: no I/O, no clock and relative imports only.
 */
import { theirSite } from "./clientNames";
import { OWN_SITE } from "./siteNeeded";
import { hostOf, suggestCompanies } from "./companyDirectory";
import { shiftInput, startsApart } from "./dealMore";
import { dealMonths, earnedOf, endsShort, fullFrom, isDay, monthHours, monthOf, monthsApart, plusDays, plusMonths, replacedFrom, takesOver, type GoalStep, type MoneyTerm } from "./money";
import { finishDraft, freshDrafts } from "./moneyDrafts";
import { asksFirst, rowOf } from "./moneyHeard";
import { asLeft, dealTerm, endOf, endedOf, findClient, finder, joined, lookAt, pauseNow, paysThen, priceOn, renewalOf, sameName, slipOf, stopOf, termPay, underneath, type Named } from "./moneyLook";
import { cardOf } from "./moneyPage";
import { SAYS_WHEN, centsOf, dayIn, daysIn, forMonths, hoursIn, monthIn, monthsIn, nameIn, nameOfSite, priceIn, samePay, siteIn, typedText, wrongAmount } from "./moneyTyped";
import type { BookTerm, MoneyAnswer, MoneyOp, MoneySource, Pause, SourceClient, SourceDeal, SowAnswers, Suggestion, TermField, TermInput } from "./moneyTypes";
import { AFTER_WORDS, KIND_WORDS, LOCKED, MONEY_LIMITS, NO, SAY, WANT_WORDS, lastDayOf } from "./moneyWords";

export { centsOf, dayIn, daysIn, forMonths, hoursIn, monthsIn, nameIn, typedText, wrongAmount };

export interface MoneyCtx {
  /** A fresh id for this tap: what it makes is named after it, so the browser's page and the server's agree. */
  id: string;
  /** When (ISO). */
  at: string;
}
type Field = Extract<MoneyAnswer, { ok: false }>["field"];
export type MoneyDone = { ok: true; source: MoneySource; say: string; id?: string } | { ok: false; say: string; field?: Field };

/* ---------- one agreement ---------- */

type TermRead = { ok: true; term: BookTerm } | { ok: false; say: string; field: TermField };
const plain = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const isKey = <T extends string>(words: Record<T, string>, v: unknown): v is T => typeof v === "string" && Object.hasOwn(words, v);
/** An amount as typed, in cents. Nothing readable is 0. */
const centsNow = (raw: unknown): number => ((r) => (typeof r === "string" ? 0 : r.cents))(centsOf(raw));
/** Not said, or cleared. */
const blank = (v: unknown): boolean => v === null || v === undefined || v === "";
const wrongMonths = (n: number | null) => (n === null ? NO.months : n > MONEY_LIMITS.months ? NO.monthsLong : null);

/**
 * An agreement from what was sent, over the one on file (`was`) or by itself. Parts left out stay; null clears. The same reader
 * for every way in: the form, "They renewed", a deal that was won, and "Change something" on a file that was read.
 */
export function readTerm(was: BookTerm | null, sent: TermInput, x: { id: string; name: string | null; today: string }): TermRead {
  const set = plain(sent) as TermInput;
  const no = (field: TermField, say: string): TermRead => ({ ok: false, say, field });
  const has = (k: keyof TermInput) => set[k] !== undefined;
  const t: BookTerm = was ? { ...was } : { id: x.id, kind: "retainer", cents: 0 };
  const unsure = new Set(was?.unsure);

  // How they pay. What the new kind has no use for goes.
  if (has("kind") && !blank(set.kind)) {
    if (!isKey(KIND_WORDS, set.kind)) return no("kind", NO.kind);
    t.kind = set.kind;
  }
  if (t.kind !== "hourly") {
    for (const k of ["hours", "minHours", "hoursPer", "hoursAre"] as const) delete t[k];
    unsure.delete("hours");
  }
  if (t.kind !== "retainer") for (const k of ["every", "first"] as const) delete t[k];
  // A price that changes later is one of the old way to pay.
  if (was && t.kind !== was.kind) delete t.steps;
  if (t.kind !== "project") for (const k of ["want", "payments"] as const) delete t[k];
  else {
    for (const k of ["then", "renewMonths", "notice", "early", "earlyFrom", "optOut", "cut", "next", "replaces", "replacesToo"] as const) delete t[k];
    unsure.clear();
  }

  if (has("share")) {
    const s = nameIn(set.share);
    if (s.length > MONEY_LIMITS.share) return no("share", NO.shareLong);
    if (s) t.share = s;
    else delete t.share;
  }
  if (t.kind === "retainer" && has("every")) {
    const n = blank(set.every) ? 1 : Number(set.every);
    if (![1, 3, 6, 12].includes(n)) return no("every", NO.every);
    if (n === 1) delete t.every;
    else t.every = n;
  }
  if (has("amount") || !was) {
    // A retainer's price is for its billing cycle, whatever stretch it was typed for.
    const r = priceIn(set.amount, { kind: t.kind, every: t.every, name: x.name });
    if (typeof r === "string") return no("amount", r);
    // A share alone is a way to be paid too.
    if (!r.cents && !(t.kind === "retainer" && t.share)) return no("amount", t.kind === "project" ? NO.project : t.kind === "hourly" ? NO.hour : NO.amount(x.name));
    t.cents = r.cents;
  }
  if (!t.cents && !t.share) return no("share", NO.onlyShare);
  if (!t.cents) for (const k of ["every", "first", "cut", "steps"] as const) delete t[k];
  if (has("shareAbout")) {
    if (blank(set.shareAbout)) delete t.shareCents;
    else {
      const r = priceIn(set.shareAbout, { kind: "retainer", name: x.name });
      if (typeof r === "string") return no("shareAbout", r);
      if (r.cents) t.shareCents = r.cents;
      else delete t.shareCents;
    }
  }
  if (!t.share) {
    if (t.shareCents && has("shareAbout")) return no("share", NO.shareFirst);
    delete t.shareCents;
  }
  if (t.kind === "hourly") {
    if (has("hoursAre")) {
      if (blank(set.hoursAre) || set.hoursAre === "usual") delete t.hoursAre;
      else if (set.hoursAre === "most") t.hoursAre = "most";
      else return no("hoursAre", NO.hoursAre);
    }
    if (has("hoursPer")) {
      if (blank(set.hoursPer) || set.hoursPer === "month") delete t.hoursPer;
      else if (set.hoursPer === "week" || set.hoursPer === "job" || set.hoursPer === "day") t.hoursPer = set.hoursPer;
      else return no("hoursPer", NO.hoursPer);
    }
    if (set.hours === "unsure") {
      for (const k of ["hours", "hoursPer", "hoursAre"] as const) delete t[k];
      unsure.add("hours");
    } else if (has("hours") || (t.hours === undefined && !unsure.has("hours"))) {
      const h = hoursIn(set.hours);
      if (!h) return no("hours", NO.hours);
      // "10 a week" says itself what they are for: it is read as so many a month.
      if (SAYS_WHEN.test(typedText(set.hours, 60))) delete t.hoursPer;
      const [most, say] = t.hoursPer === "job" ? [MONEY_LIMITS.jobHours, NO.tooManyJobHours] : t.hoursPer === "day" ? [31, NO.tooManyDays] : t.hoursPer ? [MONEY_LIMITS.weekHours, NO.tooManyWeekHours] : [MONEY_LIMITS.hours, NO.tooManyHours];
      if (h > most) return no("hours", say);
      t.hours = h;
      unsure.delete("hours");
    }
    if (has("minHours")) {
      const h = blank(set.minHours) ? 0 : hoursIn(set.minHours);
      if (h === null) return no("minHours", NO.hours);
      if (h) t.minHours = h;
      else delete t.minHours;
    }
    if (t.hours !== undefined && (t.minHours ?? 0) > t.hours) return no("minHours", NO.minHours(t.hours));
  }

  // From when, and until when.
  if (has("start")) {
    if (blank(set.start)) delete t.start;
    else {
      const d = dayIn(set.start, false, x.today);
      if (!d) return no("start", NO.day);
      t.start = d;
      // Work that is still to begin counts its months from its own first day.
      if (d > x.today && !has("next")) delete t.next;
    }
  }
  if (has("until") && !(blank(set.until) && has("months") && !blank(set.months))) {
    if (blank(set.until)) delete t.until;
    else {
      // Without its year it is the first such day from today on, or from the first day of work when that is still to come.
      const d = dayIn(set.until, true, t.start && t.start > x.today ? t.start : x.today);
      if (!d) return no("until", t.kind === "project" ? NO.projectEnds : NO.day);
      t.until = d;
    }
  } else if (has("months")) {
    if (blank(set.months)) delete t.until;
    else {
      const n = monthsIn(set.months);
      const bad = wrongMonths(n);
      if (bad) return no("months", bad);
      // After a part of a month, so many full ones.
      const full = set.first && !blank(plain(set.first).full) ? dayIn(plain(set.first).full, false, x.today) : has("first") ? null : t.first?.full;
      t.until = lastDayOf(full ?? t.start ?? `${monthOf(x.today)}-01`, n!);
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
      if (t.early !== undefined) delete t.optOut;
    }
    if (has("optOut")) {
      if (blank(set.optOut)) delete t.optOut;
      else {
        const d = dayIn(set.optOut, false, t.start && t.start > x.today ? t.start : x.today);
        if (!d) return no("optOut", NO.day);
        t.optOut = d;
        for (const k of ["early", "earlyFrom"] as const) delete t[k];
        unsure.delete("early");
      }
    }
    if (t.optOut && t.until && t.optOut > t.until) return no("optOut", NO.optOut(t.until, x.today));
    if (has("cut")) {
      if (blank(set.cut)) delete t.cut;
      else {
        const n = daysIn(set.cut);
        if (n === null) return no("cut", NO.notice);
        if (n > MONEY_LIMITS.notice) return no("cut", NO.noticeLong);
        t.cut = n;
      }
    }
    if (has("first") && t.kind === "retainer") {
      if (blank(set.first)) delete t.first;
      else {
        const r = priceIn(plain(set.first).amount, { kind: "retainer", every: 1, name: x.name });
        if (typeof r === "string") return no("first", r);
        const at = plain(set.first).full;
        const full = blank(at) ? undefined : dayIn(at, false, x.today);
        if (full === null) return no("first", NO.day);
        t.first = { cents: r.cents, ...(full ? { full } : {}) };
      }
    }
    if (t.first && !t.start) return no("start", NO.workStarts);
    if (t.first?.full && t.first.full <= t.start!) return no("first", NO.full(t.start!, x.today));
    if (t.until) {
      delete t.next;
      unsure.delete("next");
      if (t.then !== "renews") delete t.renewMonths;
    } else {
      for (const k of ["then", "renewMonths", "early", "earlyFrom", "optOut"] as const) delete t[k];
      unsure.delete("early");
      if (has("next")) {
        unsure.delete("next");
        delete t.next;
        if (!blank(set.next)) {
          const d = dayIn(set.next, false, x.today);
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
    else if (t.kind === "project") return no("steps", NO.stepsKind);
    else if (list.length > MONEY_LIMITS.steps) return no("steps", NO.stepsMany);
    else {
      const by = new Map<string, number>();
      for (const s of list) {
        const from = dayIn(plain(s).from, false, x.today);
        if (!from) return no("steps", NO.steps);
        // A month off is $0, so nothing at all is a price too.
        const r = priceIn(plain(s).amount, { kind: t.kind, every: t.every, name: x.name });
        if (typeof r === "string") return no("steps", r);
        by.set(from, r.cents);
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
      const d = dayIn(set.signed, false, x.today, "last");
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
  if (t.kind === "project") {
    if (has("payments")) {
      const p = set.payments;
      if (blank(p) || p === "end" || (Array.isArray(p) && !p.length)) delete t.payments;
      else if (p === "start" || p === "half") t.payments = p;
      else if (!Array.isArray(p)) return no("payments", NO.payments);
      else if (p.length > MONEY_LIMITS.payments) return no("payments", NO.paymentsMany);
      else {
        const list: { on: string; cents: number | null }[] = [];
        for (const one of p) {
          const on = dayIn(plain(one).on, false, t.start && t.start > x.today ? t.start : x.today);
          if (!on) return no("payments", NO.payDay);
          const r = blank(plain(one).amount) ? null : priceIn(plain(one).amount, { kind: "project", name: x.name });
          if (typeof r === "string") return no("payments", r);
          list.push({ on, cents: r?.cents || null });
        }
        // One left blank is the rest of the price.
        const rest = t.cents - list.reduce((n, l) => n + (l.cents ?? 0), 0);
        const open = list.filter((l) => l.cents === null);
        if (open.length > 1 || (open.length && rest <= 0)) return no("payments", NO.payAll);
        if (open.length) open[0].cents = rest;
        t.payments = list.sort((a, b) => a.on.localeCompare(b.on)).map((l) => ({ on: l.on, cents: l.cents! }));
      }
    }
    if (typeof t.payments === "string" && !t.start) return no("start", NO.workStarts);
    if (Array.isArray(t.payments)) {
      const all = t.payments.reduce((n, p) => n + p.cents, 0);
      if (Math.abs(all - t.cents) >= 100) return no("payments", NO.paySum(all, t.cents));
    }
  }
  if (has("note")) {
    const s = nameIn(set.note);
    if (s.length > MONEY_LIMITS.note) return no("note", NO.noteLong);
    if (s) t.note = s;
    else delete t.note;
  }
  // Nobody said how much notice: that is not known, which is not the same as none.
  if (!was && t.kind !== "project" && !has("notice")) unsure.add("notice");
  // Work that had begun when a yes was said stays where it is: only a month to come moves when it passes unsigned.
  if (!t.unsigned) for (const k of ["moved", "begun"] as const) delete t[k];
  else if (!was?.unsigned || has("start")) {
    if (!t.start || monthOf(t.start) < monthOf(x.today)) t.begun = true;
    else delete t.begun;
  }
  if (unsure.size) t.unsure = [...unsure];
  else delete t.unsure;
  // A last month that is not a full one pays by its days, from the moment its dates are said here. What was on file stays as it counted.
  if (t.kind === "project" || t.hoursPer === "job" || !t.start || !t.until) delete t.byDays;
  else if (!was || t.start !== was.start || t.until !== was.until || t.first?.full !== was.first?.full) {
    if (endsShort(fullFrom(t)!, t.until)) t.byDays = true;
    else delete t.byDays;
  }
  // Another end typed for an agreement they left is the member's own word on when it was over. One that was only said to have
  // ended when its contract did ("No, that ended") goes on when they say it goes on: by the month, or renewed.
  const itsOwn = !!was?.left && was.left === endOf(was);
  if (t.left && ((t.until && t.until !== was?.until) || (itsOwn && (t.until !== was!.until || t.then !== was!.then)))) delete t.left;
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
  const parts: Partial<Record<keyof TermInput, (keyof BookTerm)[]>> = { amount: ["cents"], months: ["until"], notice: ["notice", "unsure"], early: ["early", "earlyFrom", "optOut", "unsure"], optOut: ["optOut", "early", "earlyFrom", "unsure"], hours: ["hours", "hoursPer", "hoursAre", "unsure"], share: ["share", "shareCents"], shareAbout: ["shareCents"], next: ["next", "unsure"], signed: ["signed", "unsigned"], unsigned: ["signed", "unsigned"] };
  const keys = Object.keys(sent).filter((k) => sent[k as keyof TermInput] !== undefined).flatMap((k) => parts[k as keyof TermInput] ?? [k as keyof BookTerm]);
  return { ok: true, set: Object.fromEntries(keys.map((k) => [k, r.term[k]])) };
}
const FACTS = ["kind", "cents", "hours", "minHours", "hoursPer", "hoursAre", "payments", "shareCents", "optOut", "first", "cut", "note", "every", "start", "until", "byDays", "then", "renewMonths", "notice", "early", "earlyFrom", "next", "steps", "unsigned", "signed", "want", "share", "unsure", "off", "replaces", "replacesToo", "left", "deal", "fresh", "moved", "begun", "told", "won", "saw", "paper", "revoked"] as const;
/** The same agreement, whatever it is called. */
const same = (a: BookTerm, b: BookTerm) => FACTS.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
/** The same agreement told again: what they pay, from when and until when. How it came in, what it takes the place of and a day Merlin filled in don't count. */
export const sameTerms = (a: BookTerm, b: BookTerm): boolean => (a.cents > 0 || a.share === b.share) && (["kind", "cents", "hours", "minHours", "hoursPer", "payments", "shareCents", "optOut", "first", "cut", "every", "start", "until", "then", "renewMonths", "notice", "early", "earlyFrom", "steps", "unsigned"] as const).every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k])) && ((x, y) => x === y)(sureNext(a), sureNext(b));
const sureNext = (t: BookTerm) => (t.unsure?.includes("next") ? undefined : t.next);

/* ---------- who a client is ---------- */

export { dealTerm, findClient, sameName };
type Who = Named;
/** A client from a name or a website, in any form. Null: neither was given. */
export function whoIs(v: { name?: unknown; site?: unknown; company?: unknown }, asWritten = false): Who | null {
  const typed = nameIn(v.name);
  const alone = siteIn(typed);
  const site = (v.site ? hostOf(typedText(v.site, 300)) : null) ?? alone ?? undefined;
  // `asWritten`: an address no paper gave a name for stays the address.
  const name = alone ? (suggestCompanies(alone, 1)[0]?.name ?? (asWritten ? alone : nameOfSite(alone))) : typed || (site ? (suggestCompanies(site, 1)[0]?.name ?? nameOfSite(site)) : "");
  if (!sameName(name)) return null;
  // gmail.com, or linkedin.com alone, is nobody's website: two clients who typed it are not one.
  const own = theirSite(name, site);
  return { name, ...(own ? { site: own } : {}), ...(typeof v.company === "string" && v.company ? { company: v.company.slice(0, 80) } : {}) };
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
export function goesOn(c: SourceClient, t: BookTerm, today: string): SourceClient {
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
    const n = c.terms.find((x) => takesOver(x, t.id) && !x.unsigned && monthOf(x.start ?? x.next ?? "9999-12") <= month);
    if (!n) return t;
    t = n;
  }
  return t;
}
const startMonth = (t: BookTerm) => (t.start ? monthOf(t.start) : null);

/* ---------- a tap ---------- */

const PARTS: readonly TermField[] = ["kind", "amount", "hours", "minHours", "every", "start", "until", "months", "then", "renewMonths", "notice", "early", "next", "steps", "signed", "unsigned", "want", "share", "shareAbout", "payments", "optOut", "hoursAre", "hoursPer", "first", "cut", "note"];
/** What a form can send and nothing else, a long text cut. What is neither text nor a number is there as a "?", which no reader takes, so it is asked for again. */
function setOf(raw: unknown): TermInput {
  const one = (v: unknown) => (v === null || typeof v === "boolean" || typeof v === "number" ? v : typeof v === "string" ? v.slice(0, 3 * MONEY_LIMITS.share) : "?");
  const from = plain(raw);
  const out: Record<string, unknown> = {};
  for (const k of PARTS) {
    if (!Object.hasOwn(from, k) || from[k] === undefined) continue;
    const v = from[k];
    if (k === "payments" && Array.isArray(v)) out[k] = v.slice(0, MONEY_LIMITS.payments + 1).map((p) => ({ on: one(plain(p).on), ...(plain(p).amount === undefined ? {} : { amount: one(plain(p).amount) }) }));
    else if (k === "first" && v !== null) out[k] = { amount: one(plain(v).amount), ...(blank(plain(v).full) ? {} : { full: one(plain(v).full) }) };
    else out[k] = k !== "steps" || v === null ? one(v) : (Array.isArray(v) ? v : [null]).slice(0, MONEY_LIMITS.steps + 1).map((s) => ({ from: one(plain(s).from), amount: one(plain(s).amount) }));
  }
  return out as TermInput;
}
/** What was tapped or typed for a draft's questions, and nothing else. */
function answersOf(raw: unknown): SowAnswers {
  const one = ({ pick, value }: Record<string, unknown>) => (Number.isInteger(pick) ? { pick: pick as number } : typeof value === "number" || typeof value === "string" ? { value: typeof value === "string" ? value.slice(0, 3 * MONEY_LIMITS.share) : value } : null);
  return Object.fromEntries(Object.entries(plain(raw)).slice(0, 100).flatMap(([k, v]) => ((a) => (a ? [[k, a]] : []))(one(plain(v)))));
}
/** The member has seen what they have with this client: a win of theirs is no longer news. */
const looked = (c: SourceClient): SourceClient => (c.terms.some((t) => t.fresh) ? { ...c, terms: c.terms.map((t) => (t.fresh ? signedNow(t) : t)) } : c);
/** A win that was looked at, or an agreement that was signed: the marks of the wait are gone. */
function signedNow(t: BookTerm): BookTerm {
  const { fresh: _fresh, unsigned: _unsigned, moved: _moved, begun: _begun, ...rest } = t;
  return rest;
}
/** It had not ended after all: it goes on by the month. */
function stillOn(t: BookTerm): BookTerm {
  const { left: _left, ...rest } = t;
  return { ...rest, then: "monthly" };
}
/** They stay: no last day, what was there before is there again, and work that ended by its own terms meanwhile goes on by the month. */
function staysOn(on: SourceClient, today: string): SourceClient {
  const { leaving: _gone, ...c } = asLeft(on) as SourceClient;
  const ended = lookAt(c, today).over ? endedOf(c, today) : [];
  return ended.length ? { ...c, terms: c.terms.map((t) => (ended.includes(t) ? { ...t, then: "monthly" as const } : t)) } : c;
}

const withoutRow = (got: Record<string, number> | undefined, id: string): Record<string, number> => Object.fromEntries(Object.entries(got ?? {}).filter(([k]) => !k.startsWith(`${id}|`)));
/** What a client's agreements say they paid in a month, as Earned has it today. */
export function saidIn(c: SourceClient, month: string, today: string): number {
  const end = `${plusMonths(month, 1)}-01`;
  return earnedOf(lookAt(c, today).e, `${month}-01`, end < today ? end : today).by[month] ?? 0;
}
/** The months typed on Earned, by the row. */
function typedBy(got: Record<string, number> | undefined): Map<string, Map<string, number>> {
  const by = new Map<string, Map<string, number>>();
  for (const [k, cents] of Object.entries(got ?? {})) {
    const at = k.lastIndexOf("|");
    const row = k.slice(0, at);
    by.set(row, (by.get(row) ?? new Map<string, number>()).set(k.slice(at + 1), cents));
  }
  return by;
}
/**
 * Two rows of Earned that are one client now are one row, and no total drops when they join: each month is what was typed on each of
 * them, and what the agreements of the one with nothing typed there said beside it. They are someone who had a row of their own and
 * is a client now, and a won deal's client that went into another one (two records of one company joined). `had`: the list before the
 * tap. The agreement of a client who is new with it was never beside those amounts: what was typed is the amount.
 */
export function oneRow(source: MoneySource, had?: MoneySource): MoneySource {
  const now = new Map<string, string>();
  if (source.payers?.length) {
    const find = finder(source.clients);
    for (const p of source.payers) ((c) => c && now.set(p.id, c.id))(find(p));
  }
  const rows = typedBy(source.got);
  const here = new Set([...source.clients, ...(source.payers ?? [])].map((c) => c.id));
  for (const row of rows.keys()) {
    if (!row.startsWith("mc_") || here.has(row)) continue;
    const deal = row.slice(3);
    const c = source.clients.find((x) => x.dealId === deal || x.terms.some((t) => t.deal === deal));
    if (c) now.set(row, c.id);
  }
  if (!now.size) return source;
  const got = Object.fromEntries(Object.entries(source.got ?? {}).filter(([k]) => !now.has(k.slice(0, k.lastIndexOf("|")))));
  for (const to of new Set(now.values())) {
    const from = [...now].flatMap(([row, id]) => (id === to ? [row] : []));
    const deals = new Set(from.flatMap((row) => (row.startsWith("mc_") && !here.has(row) ? [row.slice(3)] : [])));
    const c = source.clients.find((x) => x.id === to)!;
    const own = deals.size ? c : from.some((row) => had?.payers?.some((p) => p.id === row)) ? had!.clients.find((x) => x.id === to) : undefined;
    const { leaving: _leaving, pauses: _pauses, ...free } = c;
    // Each row as it was by itself: a deal's client had that deal's agreements, and this one all the others.
    const parts: { row: string; c?: SourceClient }[] = [
      { row: to, ...(own ? { c: { ...own, terms: own.terms.filter((t) => !t.deal || !deals.has(t.deal)) } } : {}) },
      ...from.map((row) => ({ row, ...(deals.has(row.slice(3)) ? { c: { ...free, terms: c.terms.filter((t) => t.deal === row.slice(3)) } } : {}) })),
    ];
    for (const month of new Set(parts.flatMap((x) => [...(rows.get(x.row)?.keys() ?? [])]))) got[`${to}|${month}`] = parts.reduce((n, x) => n + (rows.get(x.row)?.get(month) ?? (x.c ? saidIn(x.c, month, source.today) : 0)), 0);
  }
  return {
    ...source,
    ...(source.payers ? { payers: source.payers.filter((p) => !now.has(p.id)) } : {}),
    ...(source.got ? { got } : {}),
    ...(source.heard ? { heard: source.heard.map((x) => ((row) => (row ? { ...x, row } : x))(now.get(x.row ?? ""))) } : {}),
  };
}
/**
 * Rows that may be about to join another one (`joins`), beside which a month was typed: what their own agreements say of that month,
 * as an amount of their own. Once they are one row nobody could tell that it was not in what was typed there.
 */
export function besideTyped(got: Record<string, number> | undefined, rows: readonly SourceClient[], joins: ReadonlySet<string>, today: string): Record<string, number> {
  const by = typedBy(got);
  const out: Record<string, number> = {};
  for (const c of rows) {
    if (!joins.has(c.id)) continue;
    for (const month of new Set(rows.flatMap((x) => (x === c ? [] : [...(by.get(x.id)?.keys() ?? [])])))) {
      const cents = by.get(c.id)?.has(month) ? 0 : saidIn(c, month, today);
      if (cents) out[`${c.id}|${month}`] = cents;
    }
  }
  return out;
}
export function applyMoney(source: MoneySource, op: MoneyOp, ctx: MoneyCtx): MoneyDone {
  const r = applied(source, op, ctx);
  return r.ok && r.source !== source ? { ...r, source: oneRow(r.source, source) } : r;
}
function applied(source: MoneySource, op: MoneyOp, ctx: MoneyCtx): MoneyDone {
  const { today } = source;
  const now = monthOf(today);
  const ids = { client: `mc_${ctx.id}`, term: `mt_${ctx.id}` };
  const no = (say: string, field?: Field): MoneyDone => ({ ok: false, say, ...(field ? { field } : {}) });
  const yes = (next: MoneySource, say: string, id?: string): MoneyDone => ({ ok: true, source: next, say, ...(id ? { id } : {}) });
  const clientOf = (id: unknown) => source.clients.find((c) => c.id === id);
  /** One client changed: the others stay the objects they were. A win that was changed here has been looked at. */
  const put = (next: SourceClient, from: MoneySource = source): MoneySource => {
    // What was said before there was a price is in the agreement now.
    const { said: _said, ...rest } = next;
    const c: SourceClient = next.said && next.terms.length ? rest : next;
    const was = from.clients.find((x) => x.id === c.id);
    if (!was) return { ...from, clients: [...from.clients, c] };
    const terms = c.terms.some((t) => t.fresh && !was.terms.includes(t)) ? c.terms.map((t) => (t.fresh && !was.terms.includes(t) ? signedNow(t) : t)) : c.terms;
    return { ...from, clients: from.clients.map((x) => (x === was ? { ...c, terms, changed: ctx.at } : x)) };
  };
  /** An agreement read for a client, put in its place or added. */
  const withTerm = (c: SourceClient, t: BookTerm): SourceClient => ({ ...c, terms: c.terms.some((x) => x.id === t.id) ? c.terms.map((x) => (x.id === t.id ? t : x)) : [...c.terms, t] });
  /** One more agreement than one client, or the whole list, can hold. */
  const full = (c: SourceClient, more = 1): string | null => (c.terms.length + more > MONEY_LIMITS.terms ? NO.terms : more > 0 && source.clients.reduce((n, x) => n + x.terms.length, more) > MONEY_LIMITS.agreements ? NO.agreements : null);
  /** What was kept. A price typed for another stretch of time than they pay by is said back as it counts: "$120,000 a year" is $10,000 a month. */
  const heard = (set: TermInput, t: BookTerm): string | null => {
    const r = blank(set.amount) ? null : priceIn(set.amount, { kind: t.kind, every: t.every, name: null });
    return r && typeof r !== "string" && r.turned ? termPay(t, today).pays : null;
  };
  const newClient = (v: Who, id: string, more: Partial<SourceClient> = {}): SourceClient => ({ id, name: v.name, ...(v.site ? { site: v.site } : {}), ...(v.company ? { company: v.company } : {}), terms: [], from: "typed", at: ctx.at, ...more });
  const suggested = (id: unknown) => (typeof id === "string" && id ? source.suggestions.find((s) => s.id === id && !s.client) : undefined);
  const named = (s: Suggestion): Who => ({ name: s.face.name, ...(s.face.site ? { site: s.face.site } : {}), ...(s.face.company ? { company: s.face.company } : {}) });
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
  /**
   * The deal this work was won with, so one deal is one agreement however it was typed: the one that was tapped, a win nobody
   * has looked at yet (`own`: its agreement), or a win that still waits for its pay.
   */
  const dealFor = (c: SourceClient, project: boolean, tapped?: unknown): { id: string; own?: BookTerm } | null => {
    const won = source.suggestions.filter((s) => s.from === "won" && !s.client);
    const hit = won.find((s) => s.id === tapped);
    const own = hit ? undefined : c.terms.find((t) => t.fresh && t.deal && isSteady(t) !== project);
    if (own) return { id: own.deal!, own };
    const s = hit ?? won.find((x) => (!x.term?.kind || (x.term.kind === "project") === project) && findClient([c], named(x)));
    return s ? { id: s.id } : null;
  };
  /** The agreement in its place: all they pay by the month ends where it starts, unless it comes on top. One who left is back with it. */
  const place = (c: SourceClient, t: BookTerm, extra: boolean): SourceClient => {
    const on = goesOn(c, t, today);
    const n = extra ? t : putRight(on, t);
    return withTerm(on, joined(on.terms.filter((x) => x.id !== n.id), n, today, extra));
  };
  /**
   * An agreement told again from the same month with other details, signed after it had waited for that, or moved to another month
   * at the same pay before it began, is the one on file put right, not one more beside it. What nobody said this time stays. The
   * agreement of another deal keeps its own place.
   */
  const putRight = (c: SourceClient, t: BookTerm): BookTerm => {
    if (!isSteady(t) || !t.start || c.terms.some((x) => x.id === t.id)) return t;
    const pay = (x: BookTerm) => `${x.kind} ${x.cents} ${x.every ?? 1}`;
    const ahead = (x: BookTerm) => !!x.start && x.start > today;
    const same = (x: BookTerm) => (x.unsigned || !t.unsigned) && (startMonth(x) === startMonth(t) || (pay(x) === pay(t) && (x.unsigned || (ahead(x) && ahead(t)))));
    const all = underneath(c.terms, t, today).filter((x) => !x.left && !(x.deal && t.deal && x.deal !== t.deal) && same(x));
    if (all.length !== 1) return t;
    const [x] = all;
    const { deal, won, saw, paper, told, share, shareCents, note } = x;
    const known = t.unsure?.includes("notice") && !x.unsure?.includes("notice");
    const unsure = known ? t.unsure!.filter((u) => u !== "notice") : t.unsure;
    const { unsure: _unsure, ...rest } = t;
    return { ...(deal ? { deal, won, saw } : {}), ...(paper ? { paper } : {}), ...(told ? { told } : {}), ...(share && (!t.share || t.share === share) ? { share, ...(shareCents ? { shareCents } : {}) } : {}), ...(note ? { note } : {}), ...rest, ...(known && x.notice !== undefined ? { notice: x.notice } : {}), ...(unsure?.length ? { unsure } : {}), id: x.id };
  };
  /**
   * A won deal's agreement with what its accepted proposal had besides the first fee: the later fees count from its first month,
   * and a fee paid once is in it. Another price or another way to pay, typed, is the price.
   */
  const planned = (won: Suggestion | undefined, said: TermInput | null | undefined, set: TermInput, t: BookTerm): BookTerm[] => {
    const same = (set.kind === undefined || set.kind === said?.kind) && (set.amount === undefined || samePay(set.amount, said?.amount)) && (Number(set.every) || 1) === 1;
    const plan = same ? won?.plan : undefined;
    const start = t.start ?? `${now}-01`;
    const steps = set.steps === undefined && plan?.steps?.length ? plan.steps.map((s) => ({ from: `${plusMonths(monthOf(start), s.month - 1)}-01`, cents: Math.round(s.amount * 100) })) : undefined;
    return [
      { ...t, ...(steps ? { steps } : {}) },
      ...(plan?.once ? [{ id: `${t.id}_2`, kind: "project" as const, cents: Math.round(plan.once * 100), start, until: lastDayOf(start, 1), want: "nothing" as const, ...(t.deal ? { deal: t.deal } : {}) }] : []),
    ];
  };
  /** Told again with nothing new in it. "It's extra work" may well be the same price twice, but not twice in ten minutes. */
  const toldAgain = (c: SourceClient, t: BookTerm, extra: boolean) => (extra && !(Date.parse(ctx.at) - Date.parse(c.changed ?? c.at) < 600_000) ? undefined : c.terms.find((x) => sameTerms(x, t)));

  switch (op.op) {
    case "addClient": {
      if (op.suggestion && !suggested(op.suggestion) && !op.name) return no(NO.suggestion, "name");
      const v = whoOf(op);
      if (!v) return no(NO.name, "name");
      if (v.name.length > MONEY_LIMITS.name) return no(NO.nameLong, "name");
      const set = setOf(op.term);
      const had = findClient(source.clients, v);
      if (!had && source.clients.length >= MONEY_LIMITS.clients) return no(NO.clients, "name");
      const c = had ? known(had, v, op.suggestion) : newClient(v, ids.client, fromOf(op.suggestion));
      const there = () => (had && had.terms.length && lookAt(had, today).over ? SAY.past(had.name) : SAY.had(c.name));
      if (!Object.keys(set).length) return had ? yes(c === had ? source : put(c), there(), had.id) : yes(put(c), SAY.added(c.name), c.id);
      const extra = op.extra === true;
      const r = readTerm(null, set, { id: ids.term, name: c.name, today });
      if (!r.ok) return no(r.say, r.field);
      const deal = extra && !op.suggestion ? null : dealFor(c, !isSteady(r.term), op.suggestion);
      const twin = c.leaving ? undefined : toldAgain(c, r.term, extra);
      if (twin) return yes(twin.fresh ? put(withTerm(c, signedNow(twin))) : c === had ? source : put(c), SAY.had(c.name), c.id);
      const t: BookTerm = { ...r.term, ...(deal ? { id: deal.own?.id ?? `mt_${deal.id}`, deal: deal.id } : {}) };
      const won = deal && !deal.own ? source.suggestions.find((s) => s.id === deal.id && s.from === "won") : undefined;
      const add = planned(won, won?.term, set, t);
      const most = deal?.own ? null : full(c, add.length);
      if (most) return no(most);
      return yes(put(add.reduce((x, n) => place(x, n, extra), c)), had ? SAY.saved(heard(set, t)) : SAY.added(c.name, heard(set, t)), c.id);
    }

    case "addClients": {
      const list = Array.isArray(op.clients) ? op.clients.slice(0, MONEY_LIMITS.clients) : [];
      const find = finder(source.clients);
      const changed = new Map<string, SourceClient>();
      const added: SourceClient[] = [];
      let last: SourceClient | undefined;
      let found = 0;
      for (const [k, item] of list.entries()) {
        const v = whoOf(plain(item));
        if (!v) continue;
        if (v.name.length > MONEY_LIMITS.name) return no(NO.nameLong, "name");
        found++;
        const on = find(v);
        if (on) {
          const was = changed.get(on.id) ?? on;
          last = known(was, v, plain(item).suggestion);
          if (last !== was) changed.set(on.id, last);
          continue;
        }
        if (source.clients.length + added.length >= MONEY_LIMITS.clients) return no(NO.clients, "name");
        last = newClient(v, k ? `${ids.client}_${k}` : ids.client, fromOf(plain(item).suggestion));
        added.push(last);
        find.add(last);
      }
      if (!found) return no(NO.name, "name");
      const at = (c: SourceClient) => ((n) => (n ? { ...n, ...(added.includes(c) ? {} : { changed: ctx.at }) } : c))(changed.get(c.id));
      const next = changed.size || added.length ? { ...source, clients: [...source.clients.map(at), ...added.map(at)] } : source;
      return yes(next, added.length > 1 ? SAY.addedMany(added.length) : added.length ? SAY.added(added[0].name) : found === 1 ? SAY.had(last!.name) : SAY.hadAll, last?.id);
    }

    case "setTerm": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const was = op.term ? c.terms.find((t) => t.id === op.term) : mainTerm(c, today);
      if (op.term && !was) return no(NO.term);
      const set = setOf(op.set);
      // Signed in the Pipeline is signed: an old page can't take that back.
      if (was?.deal && !was.unsigned && set.unsigned === true) return no(NO.signedAlready(c.name));
      const r = readTerm(was ?? null, set, { id: ids.term, name: c.name, today });
      if (!r.ok) return no(r.say, r.field);
      if (was) return yes(r.term === was ? (was.fresh ? put(withTerm(c, signedNow(was))) : source) : put(withTerm(c, r.term)), SAY.saved(heard(set, r.term)), c.id);
      // Their first agreement. A win that waits for its pay is this one.
      const deal = dealFor(c, !isSteady(r.term));
      return yes(put(place(c, { ...r.term, ...(deal ? { id: `mt_${deal.id}`, deal: deal.id } : {}) }, false)), SAY.saved(heard(set, r.term)), c.id);
    }

    case "addTerm": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const extra = op.extra === true;
      const set = setOf(op.set);
      const r = readTerm(null, set, { id: ids.term, name: c.name, today });
      if (!r.ok) return no(r.say, r.field);
      // The very same again is there already. Of a project that is said: a second one like it may well be meant, and nothing is added.
      if (!c.leaving && toldAgain(c, r.term, extra)) return yes(source, r.term.kind === "project" ? SAY.hadProject : SAY.saved(), c.id);
      const most = full(c);
      if (most) return no(most);
      // Another agreement is another one, also beside a win. Only one that waits for its pay is this very work.
      const deal = extra ? null : dealFor({ ...c, terms: [] }, !isSteady(r.term));
      return yes(put(place(c, { ...r.term, ...(deal ? { id: `mt_${deal.id}`, deal: deal.id } : {}) }, extra)), SAY.saved(heard(set, r.term)), c.id);
    }

    case "dropTerm": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const t = c.terms.find((x) => x.id === op.term);
      if (!t) return no(NO.term);
      const under = [t.replaces, ...(t.replacesToo ?? [])];
      const terms = c.terms.filter((x) => x !== t).map((x) => {
        if (!takesOver(x, t.id)) return x;
        // What took its place takes the place of what it took the place of.
        const { replaces, replacesToo, ...rest } = x;
        const all = [...new Set([replaces, ...(replacesToo ?? []), ...under])].filter((id): id is string => !!id && id !== t.id && id !== x.id);
        return { ...rest, ...(all.length ? { replaces: all[0] } : {}), ...(all.length > 1 ? { replacesToo: all.slice(1) } : {}) };
      });
      return yes(put(asLeft({ ...c, terms })), SAY.dropped, c.id);
    }

    case "rename": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const v = whoIs({ name: op.name ?? c.name, site: op.site });
      if (!v || (op.name !== undefined && !nameIn(op.name)) || (op.site && !hostOf(typedText(op.site, 300)))) return no(NO.name, "name");
      if (op.site && !v.site) return no(OWN_SITE, "name");
      if (v.name.length > MONEY_LIMITS.name) return no(NO.nameLong, "name");
      const other = findClient(source.clients.filter((x) => x !== c), v);
      if (other) return no(NO.other(other.name), "name");
      const { site: _was, company, ...rest } = c;
      const site = op.site === undefined ? (v.site ?? c.site) : v.site;
      // Another name or website is another company: its page on Merlin is no longer this client's.
      const still = c.name === LOCKED || (sameName(v.name) === sameName(c.name) && !(site && c.site && site !== c.site));
      const page = op.company ?? (still ? company : undefined);
      const there = page && page !== c.company ? source.clients.find((x) => x !== c && x.company === page) : undefined;
      if (there) return no(NO.other(there.name), "name");
      return yes(put({ ...rest, name: v.name, ...(site ? { site } : {}), ...(page ? { company: page } : {}) }), op.name !== undefined && sameName(v.name) !== sameName(c.name) ? SAY.company(c.name, v.name) : SAY.saved(), c.id);
    }

    case "removeClient": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const gone = new Set([c.dealId, ...c.terms.map((t) => t.deal)]);
      return yes(
        {
          ...source,
          clients: source.clients.filter((x) => x !== c),
          ...(source.got ? { got: withoutRow(source.got, c.id) } : {}),
          deals: source.deals.map((d) => (d.client === c.id || d.replaces === c.id ? (({ client: _client, replaces: _replaces, ...rest }) => rest)(d) : d)),
          // Off the list means off it: Merlin does not suggest them again on the same page.
          suggestions: source.suggestions.filter((s) => !gone.has(s.id) && !findClient([c], named(s))),
        },
        SAY.removed(c.name),
        c.id,
      );
    }

    case "leaving": {
      const on = clientOf(op.client);
      if (!on) return no(NO.client);
      if (op.day === null) {
        // What was there before is there again. A project that ended meanwhile did.
        const c = staysOn(on, today);
        const over = lookAt(c, today).over;
        return yes(on.leaving || c.terms !== on.terms ? put(looked(c)) : source, over ? SAY.ended(c.name, over, today) : SAY.staying(c.name), c.id);
      }
      const c = asLeft(on) as SourceClient;
      const { leaving: _gone, ...rest } = c;
      const over = lookAt(rest, today).over;
      // Any day at all: ahead, past, before what is committed. A month alone is its last day.
      const day = dayIn(op.day, true, today, "near");
      if (!day) return no(NO.day, "day");
      // Work that ended by its own terms and went on for longer than they said: it ended on this day.
      const longer = over && day > over ? { ...rest, terms: rest.terms.map((t) => (endOf(t) === over && !replacedFrom(rest.terms, t) ? { ...t, until: day } : t)) } : null;
      return yes(longer ? put(looked(longer)) : day === c.leaving ? source : put(looked({ ...c, leaving: day })), SAY.leaving(c.name, day, today), c.id);
    }

    case "still": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const over = lookAt(c, today).over;
      const ended = c.leaving ? [] : endedOf(c, today);
      // "No, that ended" about one of their agreements, and yes after all: it goes on by the month. Only the last one that was over.
      const latest = c.terms.filter((t) => t.kind !== "project" && !t.unsigned && t.until && t.until < today).map((t) => t.until!).sort().pop();
      const back = op.yes && !c.leaving && !ended.length ? c.terms.filter((t) => t.left && t.left === latest && t.left === endOf(t) && !replacedFrom(c.terms, t)) : [];
      if (back.length) return yes(put(looked({ ...c, terms: c.terms.map((t) => (back.includes(t) ? stillOn(t) : t)) })), SAY.staying(c.name), c.id);
      // Asked on an older page: they are at work, or it is known already that it ended.
      if (!ended.length) return op.yes && c.terms.length && !over ? yes(source, SAY.staying(c.name), c.id) : over && c.terms.length && !op.yes ? yes(source, SAY.ended(c.name, over, today), c.id) : op.yes && c.leaving ? yes(put(looked(staysOn(c, today))), SAY.staying(c.name), c.id) : no(NO.still(c.name));
      const last = endOf(ended[0])!;
      const set = (more: Partial<BookTerm>) => c.terms.map((t) => (ended.includes(t) ? { ...t, ...more } : t));
      // It ended: all of it, or this one beside work that goes on.
      if (!op.yes) return yes(put(looked(over === last ? { ...c, leaving: last } : { ...c, terms: set({ left: last }) })), over === last ? SAY.ended(c.name, last, today) : SAY.endedPay(c.name, termPay(ended[0], last).pays, last, today), c.id);
      return yes(put(looked({ ...c, terms: set({ then: "monthly" }) })), SAY.staying(c.name), c.id);
    }

    case "renewed": {
      const on = clientOf(op.client);
      if (!on) return no(NO.client);
      if (!on.terms.length) return no(NO.noPay(on.name));
      const open = op.months === null || op.months === undefined;
      const months = open ? null : monthsIn(op.months);
      const bad = open ? null : wrongMonths(months);
      if (bad) return no(bad, "months");
      // They stay first, and the new term starts the day after the old one ended, whatever day it is told.
      const { client: stays, base, again, also, from: next } = renewalOf(on, today, months);
      const from = op.start ? dayIn(op.start, false, today) : next;
      if (!from) return no(NO.day, "start");
      // Back only from a later day on: the time in between is what it was.
      const c = op.start && on.leaving && from > next ? backAgain(on, today, from) : stays;
      const terms: BookTerm[] = [];
      for (const [k, g] of [{ base, again }, ...also].entries()) {
        const [was, told] = [g.base, op.start ? undefined : g.again];
        const like = told ?? was;
        const kind = was?.kind ?? "retainer";
        const set: Partial<Extract<MoneyOp, { op: "renewed" }>> = k ? {} : op;
        const then = set.then ?? (like?.until ? like.then : undefined);
        const cents = told ? told.cents : was ? priceOn(was, from) : null;
        // A later price that was agreed stays, unless another one is said now.
        const steps = !blank(set.amount) ? [] : (like?.steps ?? []).filter((s) => told || s.from > from);
        const r = readTerm(
          null,
          {
            kind,
            amount: !blank(set.amount) ? set.amount : cents === null ? "" : cents / 100,
            ...(kind === "hourly" ? { hours: like!.hours ?? "unsure", minHours: like!.minHours ?? null, hoursPer: like!.hoursPer ?? null, hoursAre: like!.hoursAre ?? null } : { every: (like?.every ?? 1) as 1 }),
            start: from,
            months,
            ...(!open && then ? { then } : {}),
            ...(!open && then === "renews" && like?.renewMonths ? { renewMonths: like.renewMonths } : {}),
            notice: set.notice ?? (like?.unsure?.includes("notice") ? "unsure" : (like?.notice ?? null)),
            ...(!open && like?.early !== undefined ? { early: like.unsure?.includes("early") ? "unsure" : like.early } : {}),
            ...(steps.length ? { steps: steps.map((s) => ({ from: s.from, amount: s.cents / 100 })) } : {}),
            ...(set.signed ? { signed: set.signed } : {}),
            ...(like?.share ? { share: like.share, shareAbout: like.shareCents ? like.shareCents / 100 : null } : {}),
            ...(like?.cut !== undefined ? { cut: like.cut } : {}),
            ...(like?.note ? { note: like.note } : {}),
          },
          { id: told?.id ?? (k ? `${ids.term}_${k + 1}` : ids.term), name: c.name, today },
        );
        if (!r.ok) return no(r.say, r.field);
        const under = told ? { replaces: told.replaces, ...(told.replacesToo ? { replacesToo: told.replacesToo } : {}) } : was ? { replaces: was.id } : {};
        terms.push({ ...r.term, ...under, told: told?.told ?? today, ...(told?.deal ? { deal: told.deal } : {}) });
      }
      const said = SAY.renewed(c.name, terms[0].until ?? null, today, heard({ amount: op.amount }, terms[0]));
      const made = terms.filter((t) => !((x) => x && sameTerms(x, t))(c.terms.find((x) => x.id === t.id)));
      // Said twice, it is the same renewal: nothing changes, or its length is put right.
      if (!made.length && !on.leaving) return yes(source, said, c.id);
      const most = full(c, made.filter((t) => !c.terms.some((x) => x.id === t.id)).length);
      if (most) return no(most);
      return yes(put(looked(made.reduce(withTerm, c))), said, c.id);
    }

    case "newPrice": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      if (!c.terms.length) return no(NO.noPay(c.name));
      const picked = op.term ? c.terms.find((t) => t.id === op.term) : mainTerm(c, today);
      if (!picked) return no(NO.term);
      const month = monthIn(op.from, today);
      if (!month) return no(NO.priceFrom, "from");
      const t = termIn(c, picked, month);
      if (t.kind === "project") return no(NO.priceProject);
      const first = `${month}-01`;
      // Read as this agreement's own price, so "$250" is an hour's or a quarter's as the agreement has it.
      const r = readTerm(t, { amount: setOf({ amount: op.amount }).amount ?? "" }, { id: t.id, name: c.name, today });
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
      // The same agreement goes on at the new price: its locked time and its last days to opt out stay as they are.
      const steps = [...(t.steps ?? []).filter((s) => monthOf(s.from) !== month), { from: first, cents }].sort((a, b) => a.from.localeCompare(b.from));
      if (steps.length > MONEY_LIMITS.steps) return no(NO.stepsMany);
      const n = { ...t, steps };
      return yes(put(withTerm(c, n)), said(n), c.id);
    }

    case "pause": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      const all = c.pauses ?? [];
      const keep = (list: Pause[]): SourceClient => {
        const { pauses: _was, ...rest } = c;
        return looked({ ...rest, ...(list.length ? { pauses: list.sort((a, b) => a.from.localeCompare(b.from)) } : {}) });
      };
      if (op.from === null || op.from === undefined) {
        // Work is back on: the months off so far stay off, and nobody asks again. One that has not begun never happens.
        const p = pauseNow(all, now);
        if (!p || (p.back && p.to && p.to < now)) return yes(source, SAY.backOn(c.name), c.id);
        const off = p.from >= now ? [] : [{ from: p.from, to: p.to && p.to < now ? p.to : plusMonths(now, -1), back: true as const }];
        return yes(put(keep([...all.filter((x) => x !== p), ...off])), SAY.backOn(c.name), c.id);
      }
      const from = monthIn(op.from, today);
      if (!from) return no(NO.pause, "from");
      const to = blank(op.to) ? null : monthIn(op.to, today);
      if (op.to && !to) return no(NO.month, "to");
      if (to && monthsApart(from, to) < 0) return no(NO.pauseTo(from, today), "to");
      // The one that is changed goes, and so does what the new one covers: together they are one time off.
      const others = all.filter((p) => p.from !== op.was && p.from !== from);
      const meets = (p: Pause) => p.from <= (to ?? "9999-12") && (p.to ?? "9999-12") >= from;
      const joinedTo = others.filter(meets);
      const start = joinedTo.reduce((m, p) => (p.from < m ? p.from : m), from);
      const end = !to || joinedTo.some((p) => !p.to) ? null : joinedTo.reduce((m, p) => (p.to! > m ? p.to! : m), to);
      const list = [...others.filter((p) => !meets(p)), { from: start, ...(end ? { to: end } : {}) }];
      if (list.length > MONEY_LIMITS.pauses) return no(NO.pauses);
      return yes(put(keep(list)), SAY.paused(c.name, from, to, today), c.id);
    }

    case "setGoal": {
      const read = (raw: unknown): number | string => {
        const r = centsOf(raw);
        return typeof r === "string" ? wrongAmount(r, NO.goal) : forMonths(r, 1) || NO.goal;
      };
      const cents = read(op.amount);
      if (typeof cents === "string") return no(cents, "goal");
      const from = op.from === undefined || op.from === null ? now : monthIn(op.from, today);
      if (!from) return no(NO.month, "from");
      const steps: GoalStep[] = [{ from, cents }];
      for (const s of Array.isArray(op.steps) ? op.steps : []) {
        const at = monthIn(plain(s).from, today);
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
    case "hideDeal": {
      const id = typeof op.deal === "string" ? op.deal : "";
      const out = source.hide ?? [];
      const d = (op.off ? (source.hidden ?? []) : source.deals).find((x) => x.id === id);
      if (!id || d?.won) return no(NO.deal);
      const name = d?.name ?? (nameIn(op.name) || LOCKED);
      const say = op.off ? SAY.shown(name) : SAY.hidden(name);
      if (out.includes(id) !== !!op.off) return yes(source, say, id);
      return yes(
        {
          ...source,
          hide: op.off ? out.filter((x) => x !== id) : [...out, id],
          deals: op.off ? [...source.deals, ...(d ? [d] : [])] : source.deals.filter((x) => x !== d),
          hidden: op.off ? (source.hidden ?? []).filter((x) => x !== d) : [...(source.hidden ?? []), ...(d ? [d] : [])],
        },
        say,
        id,
      );
    }
    case "setBefore": {
      const now = Number(today.slice(0, 4));
      if (op.year !== undefined && op.year !== now && op.year !== now - 1) return no(NO.op);
      const year = String(op.year ?? now);
      const { [year]: had, ...rest } = source.before ?? {};
      if (blank(op.amount)) return yes(had === undefined ? source : { ...source, before: rest }, SAY.saved());
      const r = centsOf(op.amount);
      if (typeof r === "string") return no(wrongAmount(r, NO.before));
      if (r.per && r.per !== "once") return no(NO.before);
      const { cents } = r;
      return yes({ ...source, before: cents ? { ...rest, [year]: cents } : rest }, SAY.saved());
    }

    case "setEarned": {
      const cells = (Array.isArray(op.cells) ? op.cells : []).slice(0, 600).map(plain);
      if (!cells.length) return no(NO.op);
      const got = { ...source.got };
      const year = Number(today.slice(0, 4));
      for (const { row, month, amount } of cells) {
        if (row !== "other" && !clientOf(row) && !source.payers?.some((p) => p.id === row)) return no(NO.payer);
        if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || Number(month.slice(0, 4)) < year - 1) return no(NO.op);
        if (month > now) return no(NO.earnedAhead);
        const k = `${row}|${month}`;
        if (blank(amount) || (typeof amount === "string" && !amount.trim())) {
          delete got[k];
          continue;
        }
        const r = centsOf(amount as string | number);
        if (typeof r === "string") return no(wrongAmount(r, NO.earned));
        if (r.per && r.per !== "once" && r.per !== "month") return no(NO.earned);
        got[k] = r.cents;
      }
      // A month the member answered has nothing left to suggest.
      const answered = new Set(cells.map((c) => `${c.row}|${c.month}`));
      const heard = source.heard?.filter((x) => !answered.has(`${rowOf(source, x)}|${x.month}`));
      const same = heard?.length === source.heard?.length && Object.keys(got).length === Object.keys(source.got ?? {}).length && Object.entries(got).every(([k, v]) => source.got?.[k] === v);
      return yes(same ? source : { ...source, got, ...(heard ? { heard } : {}) }, SAY.saved());
    }
    case "useHeard": {
      const ids = new Set(Array.isArray(op.ids) ? op.ids : []);
      const got = { ...source.got };
      const used = new Set<string>();
      const months = new Set<string>();
      const waits = (row: string, month: string) => (source.heard ?? []).filter((y) => y.month === month && rowOf(source, y) === row);
      const there = (row: string, month: string) => source.got?.[`${row}|${month}`] ?? ((c) => (c ? saidIn(c, month, today) : 0))(clientOf(row));
      for (const x of source.heard ?? []) {
        const row = ids.has(x.id) && x.month <= now ? rowOf(source, x) : null;
        const k = `${row}|${x.month}`;
        // What the member typed stays, unless they tapped this one amount.
        if (!row || (source.got?.[k] !== undefined && op.over !== true)) continue;
        // Another name's amount beside one that is there: together or instead, its own card asks.
        if (op.over !== true && asksFirst(waits(row, x.month), there(row, x.month))) continue;
        // Two amounts for one month of one client are both theirs.
        got[k] = x.cents + (months.has(k) ? got[k] : 0);
        months.add(k);
        used.add(x.id);
      }
      if (!used.size) return no(NO.heard);
      return yes({ ...source, got, heard: source.heard!.filter((x) => !used.has(x.id)) }, SAY.heardUsed(months.size));
    }
    case "dropHeard": {
      const ids = new Set(Array.isArray(op.ids) ? op.ids : []);
      const left = (source.heard ?? []).filter((x) => !ids.has(x.id));
      const n = (source.heard ?? []).length - left.length;
      return yes(n ? { ...source, heard: left } : source, SAY.heardOff(Math.max(1, n)));
    }
    case "matchHeard": {
      const ids = new Set(Array.isArray(op.ids) ? op.ids : []);
      const to = op.row === "other" ? "Other income" : (clientOf(op.row)?.name ?? source.payers?.find((p) => p.id === op.row)?.name);
      if (!to) return no(NO.payer);
      if (!source.heard?.some((x) => ids.has(x.id))) return no(NO.heard);
      return yes({ ...source, heard: source.heard.map((x) => (ids.has(x.id) ? { ...x, row: op.row } : x)) }, SAY.heardFor(to));
    }
    case "addPayer": {
      const v = whoOf(op);
      if (!v) return no(NO.name, "name");
      if (v.name.length > MONEY_LIMITS.name) return no(NO.nameLong, "name");
      const had = findClient(source.clients, v) ?? finder(source.payers ?? [])(v);
      if (had) return yes(source, SAY.had(had.name), had.id);
      if ((source.payers ?? []).length >= MONEY_LIMITS.clients) return no(NO.clients, "name");
      return yes({ ...source, payers: [...(source.payers ?? []), { id: ids.client, name: v.name, ...(v.site ? { site: v.site } : {}) }] }, SAY.payer(v.name), ids.client);
    }
    case "removePayer": {
      const p = source.payers?.find((x) => x.id === op.id);
      if (!p) return no(NO.payer);
      return yes({ ...source, payers: source.payers!.filter((x) => x !== p), got: withoutRow(source.got, p.id) }, SAY.payerOff(p.name));
    }

    case "clearGoal":
      return yes(source.goal.length ? { ...source, goal: [] } : source, SAY.goalOff);

    case "keepDraft": {
      const d = freshDrafts({ clients: source.clients, drafts: source.drafts }, Date.parse(ctx.at)).find((x) => x.id === op.id);
      if (!d) return no(NO.draft);
      const [name, site] = [nameIn(op.name), typedText(op.site, 300)];
      const who = { id: ids.term, name: name || d.name, today };
      const set = setOf(op.set);
      const parts = partsOf(d.term, set, who);
      if (!parts.ok) return no(parts.say, parts.field);
      // Told to Claude or ChatGPT, and no price yet: the client goes on the list by name, and "Add pay" asks for the rest.
      if (d.told && !("cents" in parts.set ? parts.set.cents : d.term.cents)) {
        const v = whoIs({ name: name || d.name, site: site || d.site }, true);
        if (!v) return no(NO.name, "name");
        if (v.name.length > MONEY_LIMITS.name) return no(NO.nameLong, "name");
        const rest = { ...source, drafts: source.drafts.filter((x) => x.id !== d.id) };
        const t = { ...d.term, ...parts.set };
        const monthly = !t.until && ("until" in set ? set.until === null : !!d.told.monthly);
        const said: TermInput = { ...(t.start ? { start: t.start } : {}), ...(t.until ? { until: t.until } : monthly ? { until: null } : {}), ...(t.unsure?.includes("notice") ? { notice: "unsure" as const } : t.notice !== undefined ? { notice: t.notice } : {}) };
        const some = Object.keys(said).length > 0;
        const had = clientOf(d.clientId) ?? findClient(source.clients, v);
        if (had && !had.terms.length) return yes(some ? put({ ...had, said: { ...had.said, ...said } }, rest) : rest, some ? SAY.saved() : SAY.had(had.name), had.id);
        if (had) {
          // They have a price already: the rest of what was said goes on that agreement. The day it began stays, when it is known.
          const was = lookAt(had, today).over ? undefined : mainTerm(had, today);
          const { start, ...more } = said;
          const r = was && was.kind !== "project" && some ? readTerm(was, { ...more, ...(start && !was.start ? { start } : {}) }, { ...who, id: was.id }) : null;
          if (r && !r.ok) return no(r.say, r.field);
          return r && r.term !== was ? yes(put(withTerm(had, r.term), rest), SAY.saved(), had.id) : yes(rest, SAY.had(had.name), had.id);
        }
        if (source.clients.length >= MONEY_LIMITS.clients) return no(NO.clients, "name");
        const c = newClient(v, ids.client, { from: d.from, ...(some ? { said } : {}) });
        return yes(put(c, rest), SAY.added(c.name), c.id);
      }
      const done = finishDraft(d, answersOf(op.answers), { ...(op.set ? { set: parts.set } : {}), ...(name ? { name } : {}), ...(site ? { site } : {}) });
      if (!done.ok) return no(done.say);
      // Whole now: read once more as one agreement, so what is kept is what the form would have kept.
      const v = whoIs({ name: name || done.name, site: site || done.site }, true);
      if (!v) return no(NO.name, "name");
      const had = clientOf(done.clientId) ?? findClient(source.clients, v);
      // What was said of them before there was a price, but for what this draft says itself.
      const { start, until, notice } = (had && !had.terms.length && had.said) || {};
      const before: TermInput = d.told ? { ...(start && !done.term.start ? { start } : {}), ...(until && !done.term.until && !d.told.monthly ? { until } : {}), ...(notice !== undefined && done.term.notice === undefined ? { notice } : {}) } : {};
      const r = readTerm({ ...done.term, id: ids.term }, { ...before, ...set }, who);
      if (!r.ok) return no(r.say, r.field);
      if (v.name.length > MONEY_LIMITS.name) return no(NO.nameLong, "name");
      const left = { ...source, drafts: source.drafts.filter((x) => x.id !== d.id) };
      // The very same paper, read before: it is on file, whatever was changed on it since.
      const paper = d.key?.slice(1);
      const read = paper ? source.clients.find((c) => c.terms.some((t) => t.paper === paper)) : undefined;
      if (read) return yes(left, SAY.had(read.name), read.id);
      if (!had && source.clients.length >= MONEY_LIMITS.clients) return no(NO.clients, "name");
      const internal = done.companyId ? ({ companyId: done.companyId } as Partial<SourceClient>) : {};
      const c = had ? known(had, v) : newClient(v, ids.client, { from: d.from, ...internal });
      const extra = op.extra === true;
      const deal = extra ? null : dealFor(c, !isSteady(r.term));
      const id = deal ? (deal.own?.id ?? `mt_${deal.id}`) : ids.term;
      const mark = { ...(deal ? { deal: deal.id } : {}), ...(paper ? { paper } : {}) };
      const t: BookTerm = { ...r.term, id, ...mark };
      const fee: BookTerm | null = done.also ? { ...done.also, id: `${id}_2`, kind: "project", until: done.also.until ?? t.start ?? today, ...mark } : null;
      // Another paper that says the same is one agreement too.
      const add = [t, ...(fee ? [fee] : [])].filter((n) => ((x) => !x || !!x.fresh)(toldAgain(c, n, extra)));
      const most = full(c, add.filter((n) => !c.terms.some((x) => x.id === n.id)).length);
      if (most) return no(most);
      if (!add.length) return yes(left, SAY.had(c.name), c.id);
      return yes(put(add.reduce((on, n) => place(on, n, extra), c), left), had ? SAY.saved(heard(set, t)) : SAY.added(c.name, heard(set, t)), c.id);
    }
    case "dropDraft":
      return yes(source.drafts.some((d) => d.id === op.id) ? { ...source, drafts: source.drafts.filter((d) => d.id !== op.id) } : source, SAY.draftOff);

    case "wonTerms": {
      const set = setOf(op.term);
      const typed = Object.keys(set).length > 0;
      const c0 = source.clients.find((c) => c.terms.some((t) => t.deal === op.deal));
      const was = c0?.terms.find((t) => t.deal === op.deal && !t.id.endsWith("_2")) ?? c0?.terms.find((t) => t.deal === op.deal);
      if (c0 && was) {
        // Signed stays signed: an old page asks about a deal that has its agreement.
        if (!op.signed) return was.unsigned ? yes(source, SAY.saidYes(c0.name), c0.id) : no(NO.signedAlready(c0.name));
        const r = readTerm(was, { ...set, ...(typed && set.unsigned !== undefined ? { unsigned: false } : {}) }, { id: was.id, name: c0.name, today });
        if (!r.ok) return no(r.say, r.field);
        const rest = c0.terms.filter((x) => x.id !== was.id);
        const onTop = !was.replaces && underneath(rest, was, today).length > 0;
        const extra = op.extra ?? onTop;
        // "Looks right": what counts already stays as it is.
        const t = typed || extra !== onTop ? joined(rest, signedNow(r.term), today, extra) : signedNow(was);
        const next = withTerm(c0, t);
        const say = !was.fresh ? SAY.signed(c0.name) : typed || extra !== onTop ? SAY.saved(heard(set, t)) : SAY.added(c0.name);
        return yes(same(t, was) ? source : put({ ...next, terms: next.terms.map((x) => (x.deal === op.deal && x.fresh ? signedNow(x) : x)) }), say, c0.id);
      }
      const deal = source.deals.find((d) => d.id === op.deal);
      const won = suggested(op.deal);
      if (!deal && !won) return no(NO.deal);
      const name = deal?.name ?? won!.face.name;
      // Its agreement is on file already, kept or typed before the deal was moved: that is what they signed.
      const [on0, own] = deal?.own ? ((c) => [c, c?.terms.find((t) => t.id === deal.own)] as const)(source.clients.find((c) => c.terms.some((t) => t.id === deal.own))) : [undefined, undefined];
      if (on0 && own && !op.extra) {
        if (!op.signed) return own.unsigned ? yes(source, SAY.saidYes(on0.name), on0.id) : no(NO.signedAlready(on0.name));
        const r = readTerm(own, { ...set, ...(typed && set.unsigned !== undefined ? { unsigned: false } : {}) }, { id: own.id, name: on0.name, today });
        if (!r.ok) return no(r.say, r.field);
        const t: BookTerm = { ...signedNow(typed ? joined(on0.terms.filter((x) => x.id !== own.id), r.term, today) : slipOf(own, today).term), deal: op.deal };
        return yes(put({ ...withTerm(on0, t), dealId: on0.dealId ?? op.deal }, { ...source, deals: source.deals.filter((d) => d !== deal) }), SAY.signed(on0.name), on0.id);
      }
      const last: TermInput = { ...(deal ? dealTerm(deal, today) : won!.term) };
      // Another way to pay picked on the form: of what was said, the month work starts still holds, and how long, but for a project.
      const long = last.months && set.kind !== "project" && last.kind !== "project" ? { months: last.months, ...(last.then ? { then: last.then } : {}) } : {};
      const said: TermInput = set.kind === undefined || set.kind === last.kind ? last : { ...(last.start ? { start: last.start } : {}), ...long };
      if (!op.signed) {
        if (!deal || deal.won) return no(NO.signedAlready(name));
        const r = dealWith(caughtUp(deal, today), said, set, op.extra, name, today);
        return "say" in r ? no(r.say, r.field) : yes({ ...source, deals: source.deals.map((d) => (d === deal ? r.deal : d)) }, SAY.saidYes(name), deal.id);
      }
      // Another end picked on the form takes the place of the length proposed.
      if (set.until !== undefined) delete said.months;
      if (set.months !== undefined) delete said.until;
      // Another price does too. The one it had already, sent back by the form, changes nothing about the later ones.
      if (set.amount !== undefined && !samePay(set.amount, said.amount)) delete said.steps;
      const whole: TermInput = { ...said, ...set, unsigned: undefined };
      if (whole.kind !== "project" && !whole.start && !blank(whole.amount)) return no(NO.starts, "start");
      const r = readTerm(null, whole, { id: `mt_${op.deal}`, name, today });
      if (!r.ok) return no(r.say, r.field);
      const v: Who = deal ? { name, ...(deal.site ? { site: deal.site } : {}), ...(deal.company ? { company: deal.company } : {}) } : named(won!);
      const on = clientOf(deal?.client) ?? findClient(source.clients, v);
      if (!on && source.clients.length >= MONEY_LIMITS.clients) return no(NO.clients);
      const c = on ? known(on, v) : newClient(v, `mc_${op.deal}`, { from: "won" });
      const add = planned(won, last, set, { ...r.term, deal: op.deal });
      const t = add[0];
      const most = full(c, add.length);
      if (most) return no(most);
      const extra = op.extra ?? !!deal?.extra;
      const next = add.reduce((x, n) => place(x, n, extra), c);
      return yes(put({ ...next, dealId: c.dealId ?? op.deal }, { ...source, deals: source.deals.filter((d) => d !== deal), suggestions: source.suggestions.filter((s) => s !== won) }), SAY.signed(name, heard(set, t)), c.id);
    }

    case "signed": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      // A month that passed unsigned moved them to this one: that is when they start.
      const terms = c.terms.map((t) => (t.unsigned ? signedNow(slipOf(t, today).term) : t));
      return yes(c.terms.some((t) => t.unsigned) ? put({ ...c, terms }) : source, SAY.signed(c.name), c.id);
    }

    case "dealExtra": {
      const d = source.deals.find((x) => x.id === op.deal);
      if (!d) return no(NO.deal);
      const c = clientOf(d.client);
      const { extra: _extra, replaces: _replaces, ...rest } = d;
      const next: SourceDeal = op.extra ? { ...rest, extra: true } : { ...rest, ...(c && !d.once && paysThen(c, { id: d.id, kind: "retainer", start: `${d.start}-01` }, today) ? { replaces: c.id } : {}) };
      return yes(!!d.extra === (op.extra === true) ? source : { ...source, deals: source.deals.map((x) => (x === d ? next : x)) }, op.extra ? SAY.extra(d.name) : SAY.instead(d.name), d.id);
    }

    case "renewalPlan": {
      const c = clientOf(op.client);
      if (!c) return no(NO.client);
      return c.terms.length ? yes(source, SAY.plan, c.id) : no(NO.noPay(c.name));
    }

    case "later": {
      const day = dayIn(op.day, false, today, "next");
      if (!day || day <= today || day > plusDays(today, 366)) return no(NO.later, "day");
      const card = typeof op.move === "string" ? cardOf(source, op.move) : null;
      if (!card) return no(NO.card);
      // Back a day before the last one it is any use, so there is always a day to act on.
      if (card.until !== null && card.until <= today) return no(NO.lastDay, "day");
      const most = card.until === null ? day : plusDays(card.until, -1) > today ? plusDays(card.until, -1) : card.until;
      const back = day < most ? day : most;
      const later = Object.fromEntries(Object.entries(source.later).filter(([, d]) => d > today));
      return yes({ ...source, later: { ...later, [card.id]: back } }, SAY.later(back, today));
    }
    case "notClient": {
      const s = suggested(op.suggestion);
      return yes(s ? { ...source, suggestions: source.suggestions.filter((x) => x !== s) } : source, s ? SAY.notClient(s.face.name) : SAY.saved());
    }
    case "stillReal": {
      if ("client" in op && op.client) {
        const c = clientOf(op.client);
        if (!c) return no(NO.client);
        const moves = c.terms.some((t) => slipOf(t, today).passed);
        return yes(moves ? put({ ...c, terms: c.terms.map((t) => ((s) => (s.passed ? { ...s.term, moved: s.moved } : t))(slipOf(t, today))) }) : source, SAY.real(c.name), c.id);
      }
      const d = "deal" in op ? source.deals.find((x) => x.id === op.deal) : undefined;
      if (!d) return no(NO.deal);
      const next = caughtUp(d, today);
      return yes(next === d ? source : { ...source, deals: source.deals.map((x) => (x === d ? next : x)) }, SAY.real(d.name), d.id);
    }
    // The earlier book is on the server: the page waits for its answer.
    case "undo":
      return yes(source, SAY.undone);
    default:
      return no(NO.op);
  }
}

/* ---------- deals ---------- */

/** Said yes, not signed: the proposal stays one, at the price, month and length that were agreed. */
const caughtUp = (d: SourceDeal, today: string): SourceDeal => {
  const { start, moved } = dealMonths(d, today, []);
  return d.noStart || start === d.start ? d : { ...d, start, moved };
};
export function dealWith(d: SourceDeal, said: TermInput, set: TermInput, extra: boolean | undefined, name: string, today: string): { deal: SourceDeal } | { say: string; field: TermField } {
  const kind = set.kind ?? said.kind;
  // What else was typed is read as it would be on an agreement, so a signature later finds nothing it can't take.
  const parts = partsOf({ ...(isKey(KIND_WORDS, kind) ? { kind } : {}) }, { ...set, unsigned: undefined }, { id: d.id, name, today });
  if (!parts.ok) return { say: parts.say, field: parts.field };
  const once = kind === "project";
  let cents = d.cents;
  const all = { ...said, ...set };
  // A share alone, or hours nobody knows yet or for a whole job, say nothing about a month: the proposal waits for a price.
  const unknown = (kind === "hourly" && (all.hours === "unsure" || all.hoursPer === "job")) || (!!parts.set.share && !(centsNow(all.amount) > 0));
  if (blank(all.amount) || unknown) cents = 0;
  else if (!blank(set.amount) || !blank(set.hours) || !blank(set.every)) {
    const every = Number(all.every) || 1;
    const how = once ? "project" : kind === "hourly" ? "hourly" : "retainer";
    const r = priceIn(all.amount, { kind: how, every, name });
    if (typeof r === "string") return { say: r, field: "amount" };
    // A proposal counts by the month: an hour's price at its usual hours, a quarter's as a third.
    const typedHours = kind === "hourly" ? hoursIn(all.hours) : null;
    const hours = typedHours === null ? null : monthHours(typedHours, all.hoursPer === "week" && !SAYS_WHEN.test(typedText(all.hours, 60)) ? "week" : undefined);
    if (kind === "hourly" && !hours) return { say: NO.hours, field: "hours" };
    cents = hours ? Math.round(r.cents * hours) : once ? r.cents : Math.round(r.cents / every);
    if (!(cents > 0)) return { say: once ? NO.project : hours ? NO.hour : NO.amount(name), field: "amount" };
  }
  let { start, noStart, months } = d;
  if (!blank(set.start)) {
    const m = monthIn(set.start, today);
    if (!m) return { say: NO.month, field: "start" };
    [start, noStart] = [m, undefined];
  }
  if (!blank(set.until)) {
    const day = dayIn(set.until, true, `${start}-01` > today ? `${start}-01` : today);
    if (!day) return { say: once ? NO.projectEnds : NO.day, field: "until" };
    if (monthOf(day) < start) return { say: NO.until(`${start}-01`, today), field: "until" };
    months = Math.max(1, monthsApart(start, monthOf(plusDays(day, 1))));
  } else if (!blank(set.months)) {
    const n = monthsIn(set.months);
    const bad = wrongMonths(n);
    if (bad) return { say: bad, field: "months" };
    months = n!;
  } else if (set.months === null || set.until === null) months = undefined;
  // What was said about the time after it holds only while there is an end to come after.
  const then = !once && months && isKey(AFTER_WORDS, all.then) ? all.then : undefined;
  const { once: _once, months: _months, then: _then, noStart: _noStart, extra: _extra, replaces, ...left } = d;
  const onTop = extra ?? d.extra;
  const { unsigned: _unsigned, ...term } = { ...d.term, ...set };
  // A proposal that says more than the plain terms counts as the agreement it would be, with what was typed here over it.
  const { as: had, ...rest } = left;
  let as: MoneyTerm | undefined;
  if (had && cents > 0) {
    // Another month to start in moves the exact days along, unless they were typed too.
    const on = shiftInput(said, startsApart(said.start, start));
    const now: TermInput = { ...on, ...set, unsigned: undefined };
    if (typeof set.start === "string" && !isDay(set.start) && on.start) now.start = on.start;
    if (!blank(set.until)) delete now.months;
    else if (set.months !== undefined) delete now.until;
    if (blank(now.start)) now.start = start;
    if (once && blank(now.until)) now.until = lastDayOf(`${start}-01`, 1);
    if (!once && !blank(now.until ?? now.months) && blank(now.then)) now.then = "ends";
    const r = readTerm(null, now, { id: d.id, name, today });
    if (r.ok) as = r.term;
  }
  return {
    deal: {
      ...rest,
      ...(as ? { as } : {}),
      cents,
      start,
      ...(once ? { once: true as const } : {}),
      ...(months && !once ? { months } : {}),
      ...(then ? { then } : {}),
      ...(noStart ? { noStart } : {}),
      ...(onTop ? { extra: true as const } : !once && (replaces ?? d.client) ? { replaces: replaces ?? d.client } : {}),
      saidYes: d.saidYes ?? today,
      ...(Object.keys(term).length ? { term } : {}),
    },
  };
}
