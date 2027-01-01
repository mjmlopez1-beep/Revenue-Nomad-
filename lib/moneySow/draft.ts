/**
 * A client read from an SOW, or sent by Claude or ChatGPT, on its way to "Looks right": which question comes next, what the card
 * says once it is answered, and the agreement it becomes. The server and the browser run the same code, so a tap shows its
 * answer at once and Merlin saves exactly what was on the screen.
 *
 * Nothing is filled in for the member: a draft with one question open is not an agreement yet. Pure: no server in it.
 */
import { monthOf, monthsApart, plusDays, sameDay } from "../money";
import { dayIn, daysIn, hoursIn, nameIn, nameOfSite, priceIn, siteIn } from "../moneyTyped";
import type { BookTerm, MoneyBook, SourceClient, SowAnswers, SowAsk, SowChoice, SowDone, SowDraft, SowRow } from "../moneyTypes";
import { AFTER_WORDS, CLIENT, cutWords, dayFull, dayLong, earlyWords, everyWord, firstWords, FORM, FORM_MORE, hoursOf, hoursWord, MONEY_LIMITS, NO, noticeWords, payLine, paymentWords, PICK, said, shareWords } from "../moneyWords";
import { sameClient } from "./same";
import { monthsOf, type Span, spanWords } from "./values";
import { CHOICE, FIELD, LINE, MISSING, needOf, payWords, Q } from "./words";

/** A draft nobody checked goes after this long. */
export const DRAFT_DAYS = 14;
/** The most drafts one member can have waiting. */
export const SOW_DRAFTS_MAX = 60;

type Set = Partial<BookTerm> & { name?: string; months?: number; weeks?: number; site?: string; later?: { month: number; cents: number } };
type Rel = NonNullable<SowDraft["rel"]>;
const after = (day: string, s: Pick<Span, "n" | "unit">): string => {
  const m = monthsOf(s);
  return m === null ? plusDays(day, s.unit === "week" ? s.n * 7 : s.n) : sameDay(day, m);
};

/**
 * What counts from the first day, turned into days once that day is known: the last day of twelve months, the month a new price
 * starts, the day from which they can leave. `once`: the months a one-time fee covers, so the monthly pay starts after them.
 */
export function placed(term: Set, also: Partial<BookTerm> | undefined, rel: Rel | undefined, start: string): { term: Set; also?: Partial<BookTerm> } {
  const t: Set = { ...term, start };
  if (rel?.length && !t.until) t.until = plusDays(after(start, rel.length), -1);
  if (t.months && !t.until) t.until = plusDays(sameDay(start, t.months), -1);
  if (t.weeks && !t.until) t.until = plusDays(start, t.weeks * 7 - 1);
  if (rel?.steps?.length) t.steps = rel.steps.map((s) => ({ from: sameDay(start, s.month - 1), cents: s.cents }));
  if (t.later && !t.steps) t.steps = [{ from: sameDay(start, t.later.month - 1), cents: t.later.cents }];
  if (rel?.earlyAfter && t.early !== undefined) t.earlyFrom = after(start, rel.earlyAfter);
  if (rel?.pay && t.until && !t.payments) t.payments = rel.pay.map((p) => ({ on: p.at === "start" ? start : p.at === "end" ? t.until! : p.at, cents: p.cents }));
  if (!also) return { term: t };
  const n = rel?.once ?? 0;
  const one: Partial<BookTerm> = { ...also, start, until: plusDays(sameDay(start, Math.max(1, n)), -1) };
  if (n) t.start = sameDay(start, n);
  return { term: t, also: one };
}

/** Whether a question is asked at all, with what is answered so far. */
function asked(a: SowAsk, answers: SowAnswers, draft: Pick<SowDraft, "asks">): boolean {
  return [a.when ?? []].flat().every((w) => {
    const up = draft.asks.find((x) => x.k === w.k);
    if (!up || !asked(up, answers, draft)) return !!w.free;
    const was = answers[w.k];
    return !!was && !("pick" in was ? w.not?.includes(was.pick) : typedOver(a, w.k));
  });
}
/** An amount typed over the buttons is what they pay a month: the hours of a price by the hour, and the days of a project's payments, are not asked. */
const typedOver = (a: SowAsk, up: string): boolean => (a.k === "hours" || a.k === "payments") && up === "amount";
/** Whether a question can still come: one that hangs on an open question counts, until that one's answer rules it out. */
function canCome(a: SowAsk, answers: SowAnswers, draft: Pick<SowDraft, "asks">): boolean {
  return [a.when ?? []].flat().every((w) => {
    const up = draft.asks.find((x) => x.k === w.k);
    if (!up || !canCome(up, answers, draft)) return !!w.free;
    const was = answers[w.k];
    return !was || !("pick" in was ? w.not?.includes(was.pick) : typedOver(a, w.k));
  });
}
/** Small letters, and nothing between them. */
const letters = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/**
 * What was typed for a question, as the part of the agreement it is, read as Money's own forms read it (lib/moneyTyped.ts): "2 weeks"
 * is 14 days, "$120,000 a year" is $10,000 a month, "March 31" is the next one. A sentence: not an answer yet, and what to type instead.
 */
function typed(a: SowAsk, v: string | number, set: Set, who: string | null, today: string): Set | string {
  if (a.type === "name") {
    const s = nameIn(v);
    // "birchwellsoftware.com" where the file writes Birchwell Software, or an address nobody wrote apart: it stays an address.
    const host = siteIn(s);
    const as = [...a.choices.map((c) => c.set.name), a.guess].find((n) => n && [letters(s), host ? letters(nameOfSite(host)) : ""].includes(letters(n)));
    return !s ? MISSING.name : s.length > MONEY_LIMITS.name ? NO.nameLong : { name: as ?? host ?? s };
  }
  if (a.type === "date") {
    const day = dayIn(v, a.k === "until", today);
    return !day ? MISSING.date : a.k === "until" ? { until: day, months: undefined, weeks: undefined } : { start: day };
  }
  if (a.type === "money") {
    const kind = set.kind ?? "retainer";
    const r = priceIn(v, { kind, every: set.every, name: who });
    return typeof r === "string" ? r : { cents: r.cents, kind };
  }
  if (a.type === "days") {
    const n = daysIn(v);
    return n === null ? MISSING.days : n > MONEY_LIMITS.notice ? NO.noticeLong : a.k === "early" ? { early: n } : { notice: n };
  }
  if (a.type === "hours") {
    const n = hoursIn(v);
    return n === null ? MISSING.hours : n > MONEY_LIMITS.hours ? NO.tooManyHours : a.k === "minHours" ? { minHours: n } : { hours: n, hoursPer: undefined, hoursAre: undefined };
  }
  return MISSING.answer;
}

/** The parts of an agreement each question is about: one of them changed by hand is an answer too. */
const PARTS: Record<string, (keyof BookTerm)[]> = {
  kind: ["kind"],
  amount: ["cents"],
  steps: ["steps"],
  hours: ["hours"],
  minHours: ["minHours"],
  start: ["start"],
  until: ["until"],
  then: ["then"],
  renewMonths: ["renewMonths"],
  early: ["early", "optOut"],
  payments: ["payments"],
  first: ["first"],
  cut: ["cut"],
  notice: ["notice"],
  signed: ["signed", "unsigned"],
};

/** All that reading answers needs. `at`: the day it was read, for a day typed with no year. */
type Asked = Pick<SowDraft, "at" | "name" | "term" | "also" | "rel" | "asks">;
interface So {
  set: Set;
  also?: Partial<BookTerm>;
  name: string | null;
  /** The next question, and why its answer was not one. */
  next: SowAsk | null;
  say: string | null;
  /** The first day of work, before the months a one-time fee covers are taken off. */
  first: string | null;
  /** The questions that have an answer. */
  met: string[];
}
/** The draft with the answers so far, and what was changed by hand over both. */
function soFar(draft: Asked, answers: SowAnswers = {}, change: { set?: Partial<BookTerm>; name?: string } = {}): So {
  let set: Set = { ...draft.term };
  let next: SowAsk | null = null;
  let say: string | null = null;
  const met: string[] = [];
  // "October 1", typed with no year, is the one near the day the file was read.
  const today = draft.at.slice(0, 10);
  for (const a of draft.asks) {
    if (!asked(a, answers, draft)) continue;
    if (a.k === "name" ? change.name : PARTS[a.k]?.some((k) => change.set && k in change.set)) continue;
    const was = answers[a.k];
    const got = !was ? null : "pick" in was ? (a.choices[was.pick]?.set ?? null) : typed(a, was.value, set, change.name?.trim() || (set.name ?? draft.name), today);
    if (got && typeof got !== "string") {
      // "Not sure" to two questions is two things not known.
      set = { ...set, ...got, ...(got.unsure && set.unsure ? { unsure: [...new Set([...set.unsure, ...got.unsure])] } : {}) };
      met.push(a.k);
      continue;
    }
    if (!next) {
      next = a;
      say = got || null;
    }
  }
  set = { ...set, ...change.set };
  const name = change.name?.trim() || (set.name ?? draft.name);
  const first = set.start ?? null;
  let also = draft.also;
  if (first && (draft.rel || set.months || set.weeks || set.later)) ({ term: set, also } = placed(set, draft.also, draft.rel, first));
  return { set, also, name, next, say, first, met };
}

/** The question to ask now, or null when the card is ready to check. Once the client is named, the questions after name them. */
export function nextAsk(draft: SowDraft, answers: SowAnswers = {}): SowAsk | null {
  const so = soFar(draft, answers);
  if (!so.next) return null;
  // "By the hour" was the answer to how they pay: how much is asked for an hour.
  const by = so.next.k === "amount" && draft.asks.some((a) => a.k === "kind") ? so.set.kind : undefined;
  const a = by === "hourly" ? { ...so.next, q: Q.hourly(NOBODY), field: FIELD.hour } : by === "project" ? { ...so.next, q: Q.project(NOBODY), field: FIELD.project } : so.next;
  const who = so.name ?? draft.name;
  return { ...a, ...(who ? { q: a.q.replace(new RegExp(NOBODY, "i"), said(who)) } : {}), need: needOf(a) };
}
/** What a client with no name yet is called in a question. */
export const NOBODY = "this client";
/** How many questions are still open, with what is answered so far. */
export function asksLeft(draft: Asked, answers: SowAnswers = {}): number {
  const { met } = soFar(draft, answers);
  return draft.asks.filter((a) => asked(a, answers, draft) && !met.includes(a.k)).length;
}
/**
 * "Question 1 of 3": which question is open, out of how many, and how many are left with this one. A question that only comes
 * after some answers ("What notice must they give?", unless it ends by itself) is counted until it is ruled out: an answer can
 * make the rest shorter, never longer.
 */
export function askAt(draft: SowDraft, answers: SowAnswers = {}): { at: number; of: number; left: number } {
  const { met } = soFar(draft, answers);
  const all = draft.asks.filter((a) => canCome(a, answers, draft));
  const left = all.filter((a) => !met.includes(a.k)).length;
  return { at: all.length - left + (left ? 1 : 0), of: all.length, left };
}

const pays = (t: Partial<BookTerm>): string =>
  t.kind === "hourly" && (t.hoursPer || t.hoursAre || t.unsure?.includes("hours")) ? CLIENT.hourlyOf(t.cents!, t) : t.kind === "project" ? CLIENT.once(t.cents!) : t.kind === "hourly" ? (t.hours ? CLIENT.hourlyOf(t.cents!, { hours: t.hours }) : payWords(t.cents!, "hour")) : `${payWords(t.cents!, null)} ${everyWord(t.every)}`;

/** The first day after today on which their next month (or quarter, or year) starts, counted from their first day. */
function nextFrom(start: string, every: number, today: string): string {
  for (let k = Math.max(0, Math.floor(monthsApart(monthOf(start), monthOf(today)) / every)); ; k++) {
    const day = sameDay(start, k * every);
    if (day > today) return day;
  }
}

/**
 * The lines of the check card, from an agreement: what they pay, how long they are locked in, whether they can leave before,
 * what comes after, the notice, and signed. Only what is known: a part with a question `open` has no line.
 *
 * `read`: the draft's own lines, everything the file said, each with its page. The card itself (rowsNow) leaves out a first day
 * that has passed, and says when the next month starts for a client who pays month to month.
 */
export function rowsOf(x: { term: Set; also?: Partial<BookTerm>; first?: string | null; rel?: Rel; monthly?: boolean; open?: string[]; read?: boolean }, today: string): SowRow[] {
  const t = x.term;
  const rows: SowRow[] = [];
  const put = (k: string, label: string, value: string) => rows.push({ k, label, value });
  if (x.also?.cents) put("also", LINE.oneTime, payWords(x.also.cents, null));
  if (t.cents && t.kind) ((x) => put("amount", x.label, x.value))(payLine(t, pays(t)));
  if (t.kind === "hourly" && t.minHours !== undefined) put("minHours", FORM.minHours, t.minHours ? (t.hoursPer ? hoursOf({ hoursPer: t.hoursPer }, t.minHours) : hoursWord(t.minHours)) : CLIENT.none);
  if (t.steps?.length) for (const [i, s] of t.steps.entries()) put(i ? `steps${i}` : "steps", CLIENT.facts.newPrice(s.from, today), `${payWords(s.cents, null)} ${everyWord(t.every)}`);
  else if (x.rel?.steps) for (const [i, s] of x.rel.steps.entries()) put(i ? `steps${i}` : "steps", `From month ${s.month}`, `${payWords(s.cents, null)} ${everyWord(t.every)}`);
  if (t.share) put("share", FORM.share, shareWords(t));
  if (t.first) put("first", FORM.first, firstWords(t.first, today));
  const first = x.first ?? t.start;
  if (first && (x.read || first > today)) put("start", FORM.start, dayFull(first));
  if (t.kind === "project") {
    if (t.until) put("until", FORM_MORE.projectEnds, dayFull(t.until));
    else if (x.rel?.length) put("until", FORM_MORE.projectEnds, LINE.fromFirst(x.rel.length.n, x.rel.length.unit));
    // Each payment with its day, or in words while the first or the last day is still a question.
    if (Array.isArray(t.payments)) for (const [i, p] of t.payments.entries()) put(i ? `payments${i}` : "payments", FORM.payments, paymentWords(p, today));
    else if (t.payments) put("payments", FORM.payments, PICK.payments.find((p) => p.v === t.payments)!.t);
    else if (x.rel?.pay) put("payments", FORM.payments, LINE.parts(x.rel.pay, today));
  } else {
    const locked = !!(t.until || x.rel?.length);
    if (t.until) put("until", FORM.until, dayFull(t.until));
    else if (x.rel?.length) put("until", FORM.until, LINE.fromFirst(x.rel.length.n, x.rel.length.unit));
    else if (x.monthly) {
      put("until", FORM_MORE.open, LINE.monthly);
      if (!x.read && t.start && !(first! > today)) put("next", LINE.next(t.every), dayLong(nextFrom(t.start, t.every ?? 1, today), today));
    }
    // Said either way, a no too. Once the locked time is over there is nothing left to leave early.
    const over = !!t.until && t.until < today;
    if (x.open?.includes("early") ? false : x.read && (t.early !== undefined || t.optOut) ? true : locked && !over) put("early", FORM.early, t.unsure?.includes("early") ? CHOICE.notSure : `${earlyWords(t, today)}${t.early !== undefined && x.rel?.earlyAfter && !t.earlyFrom && !first ? `, after the first ${spanWords(x.rel.earlyAfter)}` : ""}`);
    if (locked && t.then) put("then", FORM.then, t.then === "renews" ? LINE.renews(t.renewMonths) : AFTER_WORDS[t.then]);
    // A contract that ends by itself has nothing to opt out of at its end.
    if (t.cut !== undefined) put("cut", FORM.cut, cutWords(t.cut));
    if (t.then !== "ends" && (t.notice !== undefined || t.unsure?.includes("notice"))) put("notice", FORM.notice, noticeWords(t));
  }
  if (t.note) put("note", FORM.note, t.note);
  if (t.signed) put("signed", FORM.signed, dayFull(t.signed));
  else if (t.unsigned) put("signed", FORM.unsigned, FORM_MORE.notSigned);
  return rows;
}
/** The check card as it reads now: what was read, and what was answered. A line that was read keeps its page and its words. */
export function rowsNow(draft: SowDraft, answers: SowAnswers = {}, today = new Date().toISOString().slice(0, 10)): SowRow[] {
  const so = soFar(draft, answers);
  const picked = new Map<string, SowChoice>();
  for (const a of draft.asks) {
    const was = answers[a.k];
    if (was && "pick" in was && a.choices[was.pick]) picked.set(a.k, a.choices[was.pick]);
  }
  const had = new Map(draft.rows.map((r) => [r.k, r]));
  // Month to month is an answer to "Locked in until" too.
  const monthly = had.get("until")?.value === LINE.monthly || picked.get("until")?.label === CHOICE.monthly;
  const open = draft.asks.filter((a) => canCome(a, answers, draft) && !so.met.includes(a.k)).map((a) => a.k);
  return rowsOf({ term: so.set, also: so.also, first: so.also?.start ?? so.first, rel: so.first ? undefined : draft.rel, monthly, open }, today).map((r) => {
    // Their next month is counted from the first day, so it stands on the page that day is on.
    const k = r.k === "next" ? "start" : r.k;
    const c = picked.get(k);
    if (c) return { ...r, ...(c.page ? { page: c.page } : {}), ...(c.words ? { words: c.words } : {}) };
    const was = answers[k] ? undefined : had.get(k);
    if (!was) return r;
    // The line as it was read says more than the value alone ("October 2026", "Renews only if you both agree"). What today changes is worked out again.
    return k !== r.k || r.k === "early" || (r.k.startsWith("steps") && was.value !== r.value) ? { ...r, ...(was.page ? { page: was.page } : {}), ...(was.words ? { words: was.words } : {}) } : was;
  });
}

/**
 * "Looks right": the agreement, whole, or the question that is still open. `change` is what was typed over it under "Change
 * something", in cents and days already. A part changed by hand needs no other answer.
 */
export function finishDraft(draft: SowDraft, answers: SowAnswers = {}, change: { set?: Partial<BookTerm>; name?: string; site?: string } = {}): SowDone {
  const so = soFar(draft, answers, change);
  if (so.next) return { ok: false, say: so.say ?? so.next.q };
  const name = so.name;
  if (!name?.trim()) return { ok: false, say: MISSING.name };
  const { name: _n, months: _m, weeks: _w, later: _l, site: _s, ...set } = so.set;
  if (!set.kind || (!set.cents && !(set.kind === "retainer" && set.share))) return { ok: false, say: MISSING.money };
  const term = tidyTerm({ id: `${draft.id}t`, ...set } as BookTerm);
  const site = change.site ?? draft.site;
  return {
    ok: true,
    name,
    ...(site ? { site } : {}),
    ...(draft.companyId ? { companyId: draft.companyId } : {}),
    ...(draft.clientId ? { clientId: draft.clientId } : {}),
    term,
    ...(so.also?.cents ? { also: tidyTerm({ id: `${draft.id}o`, kind: "project", ...so.also, ...(term.unsigned ? { unsigned: true } : {}), ...(term.signed ? { signed: term.signed } : {}) } as BookTerm) } : {}),
  };
}
/** Only the parts that say something: no empty ones, and nothing a kind of pay doesn't have. */
function tidyTerm(t: BookTerm): BookTerm {
  const out = Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined && v !== null && v !== false && !(Array.isArray(v) && !v.length))) as unknown as BookTerm;
  if (out.kind === "project") for (const k of ["then", "renewMonths", "notice", "early", "earlyFrom", "optOut", "cut", "first", "hours", "minHours", "hoursPer", "hoursAre", "every", "steps", "next", "unsure"] as const) delete out[k];
  else delete out.payments;
  if (out.kind === "hourly") for (const k of ["every", "steps", "first"] as const) delete out[k];
  else for (const k of ["hours", "minHours", "hoursPer", "hoursAre"] as const) delete out[k];
  if (out.unsure && (out.kind !== "hourly" || out.hours !== undefined)) out.unsure = out.unsure.filter((u) => u !== "hours");
  if (!out.unsure?.length) delete out.unsure;
  if (!out.share) delete out.shareCents;
  if (!out.start) delete out.first;
  if (out.optOut) for (const k of ["early", "earlyFrom"] as const) delete out[k];
  if (!out.until) for (const k of ["then", "renewMonths", "early", "earlyFrom", "optOut"] as const) if (out.kind !== "project") delete out[k];
  if (out.then !== "renews") delete out.renewMonths;
  if (out.early === undefined) delete out.earlyFrom;
  if (out.every === 1) delete out.every;
  return out;
}

const DAY_MS = 86_400_000;
/** The drafts still waiting, oldest first, each beside the client on file it is for. What keeping one replaces is the page's to say (SowDraft.replaces). */
export function freshDrafts(book: Pick<MoneyBook, "drafts"> & { clients?: readonly SourceClient[] | MoneyBook["clients"] }, nowMs: number): SowDraft[] {
  return (book.drafts ?? []).filter((d) => !(nowMs - Date.parse(d.at) >= DRAFT_DAYS * DAY_MS)).map((d) => beside(d, (book.clients ?? []) as readonly SourceClient[]));
}
function beside(d: SowDraft, clients: readonly SourceClient[]): SowDraft {
  const c = d.name ? clients.find((x) => (d.clientId ? x.id === d.clientId : sameClient(x.name, d.name!))) : undefined;
  if ((c?.id ?? undefined) === d.clientId) return d;
  const { clientId: _was, ...rest } = d;
  return c ? { ...rest, clientId: c.id } : rest;
}

/** Takes the drafts older than two weeks out of the book, and the oldest past the most one member can have waiting. True when something went. */
export function sweepDrafts(book: Pick<MoneyBook, "drafts">, nowMs: number): boolean {
  const was = book.drafts;
  if (!was) return false;
  const kept = was.filter((d) => !(nowMs - Date.parse(d.at) >= DRAFT_DAYS * DAY_MS)).slice(-SOW_DRAFTS_MAX);
  if (kept.length === was.length) return false;
  if (kept.length) book.drafts = kept;
  else delete book.drafts;
  return true;
}
