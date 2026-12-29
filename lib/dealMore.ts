/**
 * What a proposal says beside a month's price, the month work starts and a length ("More terms" on the Pipeline's own sheet;
 * owner, Dec 29, 2026): paid by the quarter, the hour or the day, exact days, the notice to opt out, one price change, several
 * payments of a one-time price, and a commission or equity in the member's own words.
 *
 *   moreOf        what was sent, checked, or the one thing that is wrong in words
 *   monthOfDeal   what a month comes to. Null: by the hour or the day, and nobody said how many. Nothing is guessed.
 *   agreementOf   the agreement as the money engine counts it (lib/money.ts), so a proposal and the client it becomes add up alike
 *   inputOf       the same as a form would send it (lib/moneyTypes.ts TermInput), so a win asks for nothing that was said
 *   shiftMore     all of it so many months later: a month that passed, or another start
 *
 * A deal with none of this has no `more`, and counts as it always did. Pure: no I/O, no clock, safe in the browser.
 */
import { endsShort, heldMonths, isDay, isMonth, monthOf, monthsApart, plusDays, plusMonths, sameDay, type AfterTerm, type MoneyTerm } from "./money";
import type { TermInput } from "./moneyTypes";
import { centsOf, forMonths, typedText } from "./priceTyped";

export type PaidBy = "quarter" | "hour" | "day";
export interface DealMore {
  /** What `price` is for. Absent: a month (PipelineEntry.value), or all of it once (PipelineEntry.once). */
  by?: PaidBy;
  /** Dollars for one of `by`. */
  price?: number;
  /** Hours, or days, in a month. Absent: not said, so nothing counts yet. */
  many?: number;
  /** The exact first and last day of work. */
  from?: string;
  to?: string;
  /** Days of notice to opt out. 0: none. */
  notice?: number;
  /** One price change: from this month on, dollars for the same thing as before. */
  later?: { price: number; from: string };
  /** A one-time price: how many payments, and over how many months. */
  pays?: number;
  span?: number;
  /** Commission or equity. A note: in no total. */
  extra?: string;
}
/** What a deal says about its pay, wherever it is kept (PipelineEntry, PipelineRec, a form). */
export interface DealSays {
  value?: number | null;
  once?: number | null;
  start?: string | null;
  months?: number | null;
  then?: AfterTerm | null;
  more?: DealMore | null;
}
export const MORE_LIMITS = { hours: 744, days: 31, notice: 365, pays: 24, months: 60, extra: 120, hour: 5000, price: 500_000 };
export const PAID_BY: Record<PaidBy, { one: string; many: string }> = { quarter: { one: "a quarter", many: "" }, hour: { one: "an hour", many: "hours" }, day: { one: "a day", many: "days" } };

const lastDay = (from: string, months: number) => plusDays(sameDay(from, months), -1);
const KEYS = ["by", "price", "many", "from", "to", "notice", "later", "pays", "span", "extra"] as const;
/** In one order and without what is empty, so two that say the same are the same text. Null: nothing beside the plain terms. */
export function tidy(m: DealMore | null | undefined): DealMore | null {
  const out: Record<string, unknown> = {};
  for (const k of KEYS) if (m?.[k] !== undefined && m[k] !== null) out[k] = k === "later" ? { price: m.later!.price, from: m.later!.from } : m[k];
  return Object.keys(out).length ? (out as DealMore) : null;
}

/* ---------- what was sent ---------- */

const NO = {
  by: "Pick a month, a quarter, an hour or a day.",
  price: { quarter: "Type what a quarter costs, like $27,000.", hour: "Type what an hour costs, like $250.", day: "Type what a day costs, like $1,500." },
  much: "That looks too high. Check it and try again.",
  many: { hour: "Type the hours a month, from 1 to 744.", day: "Type the days a month, from 1 to 31." },
  from: "Pick the first day of work.",
  to: "Pick the last day of work.",
  notice: "Type the days of notice, from 0 to 365.",
  later: "Type the new price.",
  laterFrom: "Pick the month the new price starts.",
  laterFirst: "The new price must start after the first month.",
  laterEnd: "The new price must start before the work ends.",
  pays: "Type how many payments, from 1 to 24.",
  span: "Type how many months, from 1 to 60.",
  long: "Work can run for up to 60 months.",
  extra: "Keep it to 120 letters.",
};
export const lastFirst = "The last day must come after the first day.";
const count = (raw: unknown, most: number, least: number, part = false): number | null => {
  const n = typeof raw === "number" ? raw : /^\s*\d+(?:\.\d+)?\s*$/.test(String(raw)) ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= least && n <= most && (part || Number.isInteger(n)) ? Math.round(n * 100) / 100 : null;
};
/** Dollars for one hour, day, quarter or month, as typed. A price said for something else ("$200 an hour" by the day) is asked about. */
export function priceFor(raw: unknown, by: PaidBy | "month"): number | null | "much" {
  const r = centsOf(raw);
  if (typeof r === "string") return r === "much" ? r : null;
  const each = by === "hour" || by === "day";
  const cents = each ? (r.per && r.per !== by ? null : r.cents) : forMonths(r, by === "quarter" ? 3 : 1);
  if (cents === null) return null;
  const n = each ? Math.round(cents) / 100 : Math.round(cents / 100);
  if (!(n > 0)) return null;
  return n > (by === "hour" ? MORE_LIMITS.hour : MORE_LIMITS.price) ? "much" : n;
}
const none = (v: unknown) => v === undefined || v === null || v === "";
export type MoreSay = { error: string };
/**
 * More terms as sent: `price` and `later.price` as they were typed. `on`: the rest of the deal as it will be, which these are checked
 * against. The month work starts follows the first day, and the length the two days, so nothing on the deal says two things.
 */
export function moreOf(raw: unknown, on: { once: boolean; start: string | null; months: number | null; then?: AfterTerm | null }): { more: DealMore | null; start: string | null; months: number | null } | MoreSay {
  const x = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const m: DealMore = {};
  let { start, months } = on;
  if (!on.once && !none(x.by) && x.by !== "month") {
    if (x.by !== "quarter" && x.by !== "hour" && x.by !== "day") return { error: NO.by };
    m.by = x.by;
    const p = priceFor(x.price, m.by);
    if (p === "much") return { error: NO.much };
    if (p === null) return { error: NO.price[m.by] };
    m.price = p;
    if (m.by !== "quarter" && !none(x.many)) {
      const n = count(x.many, m.by === "hour" ? MORE_LIMITS.hours : MORE_LIMITS.days, 0.25, true);
      if (n === null) return { error: NO.many[m.by] };
      m.many = n;
    }
    if ((monthOfDeal({ more: m }) ?? 0) > MORE_LIMITS.price) return { error: NO.much };
  }
  if (on.once && !none(x.span)) {
    const n = count(x.span, MORE_LIMITS.months, 1);
    if (n === null) return { error: NO.span };
    m.span = n;
  }
  if (!none(x.from)) {
    if (!isDay(x.from)) return { error: NO.from };
    m.from = x.from;
    start = monthOf(x.from);
  }
  if (!none(x.to)) {
    if (!isDay(x.to)) return { error: NO.to };
    const first = m.from ?? (start ? `${start}-01` : null);
    if (!first) return { error: NO.from };
    if (x.to <= first) return { error: lastFirst };
    const long = heldMonths(first, x.to, 1);
    if (long > MORE_LIMITS.months) return { error: NO.long };
    // Whole months from the first day are a length, and nothing more.
    if (lastDay(first, long) !== x.to) m.to = x.to;
    if (on.once) m.span = long;
    else months = long;
  }
  if (!on.once && !none(x.notice)) {
    const n = count(x.notice, MORE_LIMITS.notice, 0);
    if (n === null) return { error: NO.notice };
    m.notice = n;
  }
  const later = (x.later && typeof x.later === "object" ? x.later : {}) as Record<string, unknown>;
  if (!on.once && (!none(later.price) || !none(later.from))) {
    const p = none(later.price) ? null : priceFor(later.price, m.by ?? "month");
    if (p === "much") return { error: NO.much };
    if (p === null) return { error: NO.later };
    if (!isMonth(later.from)) return { error: NO.laterFrom };
    if (start && later.from <= start) return { error: NO.laterFirst };
    if (start && months && on.then !== "monthly" && on.then !== "renews" && later.from > monthOf(m.to ?? lastDay(m.from ?? `${start}-01`, months))) return { error: NO.laterEnd };
    m.later = { price: p, from: later.from };
  }
  if (on.once && !none(x.pays)) {
    const n = count(x.pays, MORE_LIMITS.pays, 1);
    if (n === null) return { error: NO.pays };
    m.pays = n;
  }
  if (!none(x.extra)) {
    const t = typedText(x.extra, 1000).replace(/[\s|]+/g, " ").trim();
    if (t.length > MORE_LIMITS.extra) return { error: NO.extra };
    if (t) m.extra = t;
  }
  return { more: tidy(m), start, months };
}

/* ---------- what it comes to ---------- */

/** Dollars a month. A quarter's price is a third. Null: no price, or nobody said how many hours or days. */
export function monthOfDeal(d: Pick<DealSays, "value" | "more">): number | null {
  const m = d.more;
  if (!m?.by) return d.value ?? null;
  if (m.by === "quarter") return Math.round(m.price! / 3);
  return m.many ? Math.round(m.price! * m.many) : null;
}
/** The day work ends. Null: it runs on, or nobody said. */
export function lastOf(d: Pick<DealSays, "once" | "start" | "months" | "more">): string | null {
  if (!d.start) return null;
  const n = d.once ? d.more?.span : d.months;
  return d.more?.to ?? (n ? lastDay(d.more?.from ?? `${d.start}-01`, n) : null);
}
/** A one-time price in so many payments, evenly over the work: the first on the first day, and the last one takes the odd dollars. */
export function paymentsFor(price: number, n: number, first: string, last: string): { on: string; amount: number }[] {
  const long = heldMonths(first, last, 1);
  const days = Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000) + 1;
  const each = Math.floor(price / n);
  return Array.from({ length: n }, (_, k) => ({ on: n > long ? plusDays(first, Math.floor((k * days) / n)) : sameDay(first, Math.floor((k * long) / n)), amount: k === n - 1 ? price - each * (n - 1) : each }));
}
/** The agreement a proposal would be. Null: it says no more than the plain terms, or no month to start in. */
export function agreementOf(d: DealSays): MoneyTerm | null {
  const m = d.more;
  if (!m || !d.start) return null;
  const start = m.from ?? `${d.start}-01`;
  if (d.once) {
    const until = lastOf(d) ?? lastDay(start, 1);
    return { id: "", kind: "project", cents: d.once * 100, start, until, payments: paymentsFor(d.once, m.pays ?? 1, start, until).map((p) => ({ on: p.on, cents: p.amount * 100 })) };
  }
  const until = lastOf(d);
  const cents = Math.round((m.by ? m.price! : (d.value ?? 0)) * 100);
  return {
    id: "",
    kind: m.by === "hour" || m.by === "day" ? "hourly" : "retainer",
    cents,
    ...(m.by === "quarter" ? { every: 3 } : {}),
    ...(m.by === "day" ? { hoursPer: "day" as const } : {}),
    ...(m.many && m.by !== "quarter" ? { hours: m.many } : {}),
    start,
    // Nobody said what comes after it: nothing after it counts.
    ...(until ? { until, then: d.then ?? "ends", ...(endsShort(start, until) ? { byDays: true as const } : {}) } : {}),
    ...(m.later ? { steps: [{ from: `${m.later.from}-01`, cents: Math.round(m.later.price * 100) }] } : {}),
  };
}
/** The same as a form sends it. `then` stays out when nobody said it. */
export function inputOf(d: DealSays): TermInput {
  const m = d.more ?? {};
  const start = m.from ?? (d.start || null);
  const note = m.extra ? { share: m.extra } : {};
  if (d.once) {
    const until = start ? lastOf(d) : null;
    const pays = until ? paymentsFor(d.once, m.pays ?? 1, m.from ?? `${d.start}-01`, until) : null;
    return { kind: "project", amount: d.once, ...(start ? { start } : {}), ...(until ? { until, payments: pays!.length === 1 ? "start" : pays! } : {}), ...note };
  }
  const amount = m.by ? m.price : d.value;
  return {
    kind: m.by === "hour" || m.by === "day" ? "hourly" : "retainer",
    ...(amount ? { amount } : {}),
    ...(m.by === "quarter" ? { every: 3 as const } : {}),
    ...(m.by === "day" ? { hoursPer: "day" as const } : {}),
    ...(m.by === "hour" || m.by === "day" ? { hours: m.many ?? ("unsure" as const) } : {}),
    ...(start ? { start } : {}),
    ...(m.to ? { until: m.to } : d.months || start ? { months: d.months ?? null } : {}),
    ...((d.months || m.to) && d.then ? { then: d.then } : {}),
    ...(m.notice !== undefined ? { notice: m.notice } : {}),
    ...(m.later ? { steps: [{ from: m.later.from, amount: m.later.price }] } : {}),
    ...note,
  };
}

/** What a win says for itself (lib/pipeline.ts WonTerms). */
interface Won {
  pricing: "hourly" | "monthly";
  rate: number;
  hours: number | null;
  start: string | null;
  months: number | null;
  schedule?: unknown[];
}
/**
 * The deal's terms once it is won: terms typed on the win later, or a signed paper's own, take the place of the part they are about.
 * A one-time price stays one while the win says so (`once`).
 */
export function wonSays(d: DealSays, w: Won | null | undefined, once: boolean): DealSays {
  const m = d.more ?? {};
  if (!w || once) return { ...d, once: once ? d.once : null, start: w?.start ?? d.start };
  const paid = w.pricing === "monthly" && !w.schedule?.length && w.rate === d.value;
  const runs = (w.start ?? null) === (d.start ?? null) && (w.months ?? null) === (d.months ?? null);
  const { by, price, many, later, from, to, pays: _pays, span: _span, ...rest } = m;
  const hour: DealMore = w.pricing === "hourly" ? { by: "hour", price: w.rate, ...(w.hours ? { many: Math.round((w.hours * 52) / 12) } : {}) } : {};
  return { value: w.pricing === "hourly" ? monthOfDeal({ more: hour }) : w.rate, start: w.start ?? d.start, months: w.months ?? null, then: d.then, more: { ...rest, ...hour, ...(paid ? { by, price, many, later } : {}), ...(runs ? { from, to } : {}) } };
}

/* ---------- later on ---------- */

export function shiftMore(m: DealMore, n: number): DealMore {
  if (!n) return m;
  return tidy({ ...m, ...(m.from ? { from: sameDay(m.from, n) } : {}), ...(m.to ? { to: plusDays(sameDay(plusDays(m.to, 1), n), -1) } : {}), ...(m.later ? { later: { ...m.later, from: plusMonths(m.later.from, n) } } : {}) })!;
}
/** A form's own answers so many months later (Money's, where a proposal's month passed). */
export function shiftInput(t: TermInput, n: number): TermInput {
  if (!n) return t;
  const on = (v: string) => (isDay(v) ? sameDay(v, n) : isMonth(v) ? plusMonths(v, n) : v);
  return {
    ...t,
    ...(typeof t.start === "string" ? { start: on(t.start) } : {}),
    ...(typeof t.until === "string" && isDay(t.until) ? { until: plusDays(sameDay(plusDays(t.until, 1), n), -1) } : {}),
    ...(t.steps ? { steps: t.steps.map((s) => ({ ...s, from: on(s.from) })) } : {}),
    ...(Array.isArray(t.payments) ? { payments: t.payments.map((p) => ({ ...p, on: on(p.on) })) } : {}),
  };
}
/** Months between two starts, 0 when either is not known. */
export const startsApart = (a: string | null | undefined, b: string | null | undefined): number => (a && b ? monthsApart(a.slice(0, 7), b.slice(0, 7)) : 0);

/* ---------- in words ---------- */

const usd = (n: number) => `$${n.toLocaleString("en-US", Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** "$2,000 a month", "$27,000 a quarter", "$250 an hour", "$1,500 a day", "$15,000 once". Null: no price yet. */
export function priceWords(d: DealSays): string | null {
  if (d.once) return `${usd(d.once)} once`;
  if (d.more?.by) return `${usd(d.more.price!)} ${PAID_BY[d.more.by].one}`;
  return d.value ? `${usd(d.value)} a month` : null;
}
