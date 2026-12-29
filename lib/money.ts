/**
 * Money: what a member's clients and proposals add up to, month by month (owner-approved rules, Dec 24, 2026).
 *
 *   Committed   a billing cycle the client can no longer drop: its last day to opt out has passed (or it has begun, or the
 *               contract gives them no way out). Each cycle counts in the calendar month it starts in.
 *   Renewals    the same clients staying at today's price, until they can no longer drop those cycles too.
 *   Pipeline    proposals, from their start month for the length proposed and, where the member said what happens after it (month
 *               to month, or it renews), on from there; and work agreed but not signed. To a client who pays
 *               by the month already: only what it would bring on top of that.
 *   Best case   committed, renewals and pipeline together (owner, Dec 29, 2026: "keep proposals in the big Best case number").
 *   One time    projects, each payment in the month it is paid. On a line of their own, in neither total.
 *   On top      a commission or a bonus: what the member thinks it comes to a month. Always forecast, never committed.
 *
 * The last day to opt out is the date the contract names less the notice: "30 days before March 31" is March 1, and a cycle that
 * renews on January 14 can be dropped until December 15. On that day itself it still can be.
 *
 * What was agreed is kept in whole cents. What a month holds is whole dollars, made so once, for each agreement and each month
 * (shareAt, payAt): every total is added up from those, so the months on a page add up to the total beside them, and a quarter's
 * or a year's pay to what was agreed for it.
 *
 * Days are YYYY-MM-DD, so nothing here depends on a clock or a time zone: `today` is the member's own day (lib/localDay.ts).
 * Pure: no I/O, no words for a screen (lib/moneyWords.ts has those).
 */

/* ---------- days and months ---------- */

const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const LONG = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const daysIn = (y: number, m: number) => (m === 2 && y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : LONG[m - 1]);
const written = (y: number, m: number, d?: number) => `${String(y).padStart(4, "0")}-${m < 10 ? "0" : ""}${m}${d === undefined ? "" : `-${d < 10 ? "0" : ""}${d}`}`;
/** A real calendar day, written YYYY-MM-DD. */
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(ms(v)) && iso(ms(v)) === v;
export const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(v);
/** Counted on the calendar itself, with no Date made: one page asks this thousands of times. */
export function plusDays(day: string, n: number): string {
  let [y, m, d] = [Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10)) + n];
  while (d < 1) {
    if (--m < 1) (m = 12), y--;
    d += daysIn(y, m);
  }
  while (d > daysIn(y, m)) {
    d -= daysIn(y, m);
    if (++m > 12) (m = 1), y++;
  }
  return written(y, m, d);
}
export const monthOf = (day: string) => day.slice(0, 7);
export const plusMonths = (month: string, n: number) => {
  const k = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return written(Math.floor(k / 12), (k % 12) + 1);
};
/** Months from one to the other: 0 in the same month, negative when `to` is earlier. */
export const monthsApart = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
/** The same day `n` months on. The 31st is the last day of a shorter month, and the 31st again after it: always counted from `day` itself. */
export function sameDay(day: string, n: number): string {
  const k = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + n;
  const [y, m] = [Math.floor(k / 12), (k % 12) + 1];
  return written(y, m, Math.min(Number(day.slice(8, 10)), daysIn(y, m)));
}

/* ---------- what is on file ---------- */

export type PayKind = "retainer" | "project" | "hourly";
/** What happens when the locked time is over. */
export type AfterTerm = "monthly" | "renews" | "ends";

/** One agreement with a client, as its contract reads. Money in cents. */
export interface MoneyTerm {
  id: string;
  kind: PayKind;
  /** retainer: what a billing cycle pays. project: what the whole project pays. hourly: what an hour pays, or a day (`hoursPer` "day": `hours` are the days in a normal month). */
  cents: number;
  /** hourly: hours in a normal month (`hoursPer`: in a week, or in the whole job). Absent: not known yet, so it counts nothing. */
  hours?: number;
  hoursPer?: "week" | "job" | "day";
  /** hourly: hours the client pays for whether used or not. Only these can be committed. */
  minHours?: number;
  /** retainer: months in a billing cycle (1, 3 or 12; 1 when absent). A quarter's pay counts a third in each of its months. */
  every?: number;
  /** The first day of work. Absent: it began before this month. */
  start?: string;
  /** Locked in until this day. Absent: month to month. A project: the day it ends. */
  until?: string;
  then?: AfterTerm;
  /** The last month before `until` is not a full one, and pays by its days: price x days / days in that month. Only on dates said since Dec 2026: older ones pay it in full. */
  byDays?: true;
  /** When it renews: for how many months. Absent: as long as the first time, or 12. */
  renewMonths?: number;
  /** Days of notice to opt out at the end of the locked time, or of a month. */
  notice?: number;
  /** The contract lets the client leave before `until`, with this many days of notice. Such a contract locks in no more than its notice. */
  early?: number;
  /** The first day that notice may be given ("after the first three months, either of us can end it with 30 days' notice"). Absent: from the start. */
  earlyFrom?: string;
  /** The one day the client may opt out by. Before it nothing later is committed; after it the locked time is. The notice is then for the months after that time. */
  optOut?: string;
  /** The client may cut the hours, with so many days of notice: what they could still cut is forecast. */
  cut?: number;
  /** retainer: another first payment. `full`: the day the full months start, when it pays for the part of one before them; without it, it stands in place of the first cycle's pay. */
  first?: { cents: number; full?: string };
  /** project: paid at the start, half at the start and half at the end, or on these days. Absent: at the end. */
  payments?: "start" | "half" | { on: string; cents: number }[];
  /** What a commission or a bonus on top comes to a month, about: forecast only. */
  shareCents?: number;
  /** Month to month: the day a cycle starts (any one of them: the rest follow). */
  next?: string;
  /** Pay that changes on the way ("$6,000 for three months, then $8,500"): from each day on, what a cycle pays (hourly: an hour). */
  steps?: { from: string; cents: number }[];
  /** Agreed, but not signed: all of it is forecast. */
  unsigned?: boolean;
  /** The day it was signed. */
  signed?: string;
  /** The agreement it takes the place of, from the month it starts, and the others it takes the place of with it. */
  replaces?: string;
  replacesToo?: string[];
  /** Months agreed as time off, not paid. */
  off?: string[];
  /** The last day worked under it, when the client left before it was over and came back later on another one. What it says stays as it was. */
  left?: string;
}
export interface MoneyClient {
  id: string;
  name: string;
  terms: MoneyTerm[];
  /** The client has given notice: their last day of work. */
  leaving?: string;
}
/** A proposal the member has out, or work agreed and not signed yet. */
export interface MoneyDeal {
  id: string;
  name: string;
  /** A month's pay, or the whole project's when `once`. */
  cents: number;
  once?: boolean;
  /** The month work starts, as the member last set it. */
  start: string;
  /** Months proposed. Absent: it runs on. */
  months?: number;
  /** What happens after those months. Absent: nobody said, and nothing after them counts. */
  then?: AfterTerm;
  /** Times it had already moved when the member last set its month. */
  moved?: number;
  /**
   * All that was proposed, when that is more than a month's price, a month to start and a length: another way to pay, exact days, a
   * price that changes, several payments. It moves with `start`, and counts by the same code as the agreement it becomes.
   */
  as?: MoneyTerm;
  /** The client this is a new deal with, in place of all they pay by the month (a renewal at another price). Absent: it adds to it. */
  replaces?: string;
}
export interface GoalStep {
  from: string;
  cents: number;
}
export interface MoneyInput {
  clients: MoneyClient[];
  deals: MoneyDeal[];
  goal?: GoalStep[];
}

/* ---------- one agreement ---------- */

/**
 * One billing cycle, or a part of one: pay by the quarter or the year counts as an equal share in each month it covers, and a
 * share after the end of a term, or at a new price, is a part of its own. `cents` is each month's share, `sure` what can be
 * committed of it, `optOut` the last day the client can drop it (null: they can't), and `at` what they would drop: the time
 * after the locked one ("end"), a month of a client who goes on by the month, or a stretch of the locked time itself ("early").
 */
export interface Cycle {
  /** The first day of its first share. */
  start: string;
  months: string[];
  cents: number;
  sure: number;
  optOut: string | null;
  at: "early" | "end" | "month";
  /** The day every share is counted from, and the number of its first one: each starts that many months on. */
  anchor: string;
  n: number;
  /** The last day it pays for, when that is no whole month. */
  to?: string;
}
/** The last day a cycle's share for `month` pays for. */
const paidTo = (c: Cycle, month: string): string => c.to ?? plusDays(sameDay(c.anchor, c.n + monthsApart(c.months[0], month) + 1), -1);

const whole = (n: number | undefined, or: number) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : or);
const everyOf = (t: MoneyTerm) => (t.kind === "retainer" ? Math.max(1, whole(t.every, 1)) : 1);
/** Whole dollars, in cents. */
export const inDollars = (cents: number): number => Math.round(cents / 100) * 100;
/** Hours in a month: 10 a week are 43.33. */
export const monthHours = (n: number | undefined, per?: MoneyTerm["hoursPer"]): number => (per === "week" ? Math.round(((n ?? 0) * 5200) / 12) / 100 : Math.max(0, n ?? 0));
/** The day full pay counts from: the first day of work, or the end of a part month before it. */
export const fullFrom = (t: Pick<MoneyTerm, "start" | "first">): string | undefined => (t.start && t.first?.full && t.first.full > t.start ? t.first.full : t.start);
/** The months of a locked time that began on `begun`: a cycle that would start on its very last day is not one. */
export function heldMonths(begun: string, until: string, step: number): number {
  let held = Math.max(1, Math.floor(monthsApart(monthOf(begun), monthOf(until)) / step));
  while (sameDay(begun, held * step) < until) held++;
  return held;
}
const daysApart = (from: string, to: string): number => Math.round((ms(to) - ms(from)) / 86_400_000);
/** The last month of a locked time that began on `begun` ends before that month is over. */
export const endsShort = (begun: string, until: string): boolean => plusDays(until, 1) < sameDay(begun, heldMonths(begun, until, 1));
/** An agreement as it would be `n` months later: every day in it moves along. */
export function shiftTerm(t: MoneyTerm, n: number): MoneyTerm {
  if (!n) return t;
  const on = (day: string) => sameDay(day, n);
  return {
    ...t,
    ...(t.start ? { start: on(t.start) } : {}),
    ...(t.until ? { until: plusDays(on(plusDays(t.until, 1)), -1) } : {}),
    ...(t.steps ? { steps: t.steps.map((s) => ({ ...s, from: on(s.from) })) } : {}),
    ...(Array.isArray(t.payments) ? { payments: t.payments.map((p) => ({ ...p, on: on(p.on) })) } : {}),
  };
}
/** The months the hours of a whole job are spread over: those it runs, or its first one when it says no end. */
const jobMonths = (t: MoneyTerm): number => (t.until && t.start ? heldMonths(t.start, t.until, 1) : 1);
/** When a project is paid, and how much each time, in whole dollars that add up to its price. */
export function paymentsOf(t: MoneyTerm): { on: string; cents: number }[] {
  if (t.kind !== "project") return [];
  const all = Array.isArray(t.payments)
    ? t.payments
    : t.payments && t.start
      ? t.payments === "start" || !t.until
        ? [{ on: t.start, cents: t.cents }]
        : [{ on: t.start, cents: t.cents / 2 }, { on: t.until, cents: t.cents / 2 }]
      : t.until
        ? [{ on: t.until, cents: t.cents }]
        : [];
  let sum = 0;
  return all.map((p) => {
    const was = inDollars(sum);
    sum += p.cents;
    return { on: p.on, cents: inDollars(sum) - was };
  });
}
/**
 * What share number `n` of a billing cycle pays, at the price of `day`: $10,000 a quarter is $3,333, $3,334 and $3,333, so the
 * quarter is $10,000 again. By the month it is the month's own pay.
 */
function shareAt(t: MoneyTerm, day: string, n: number): { cents: number; sure: number } {
  let cents = t.cents;
  // The latest price that has begun. Read for every payment on the page, so the list is never sorted here.
  let at = "";
  for (const s of t.steps ?? []) if (s.from <= day && s.from >= at) [at, cents] = [s.from, s.cents];
  if (t.kind === "hourly") {
    const long = t.hoursPer === "job" ? jobMonths(t) : 0;
    const [full, sure] = [t.hours, t.minHours].map((h) => (long ? inDollars((cents * Math.max(0, h ?? 0) * (n + 1)) / long) - inDollars((cents * Math.max(0, h ?? 0) * n) / long) : inDollars(cents * monthHours(h, t.hoursPer))));
    return { cents: Math.max(full, sure), sure };
  }
  const step = everyOf(t);
  const k = ((n % step) + step) % step;
  const part = inDollars((cents * (k + 1)) / step) - inDollars((cents * k) / step);
  return { cents: part, sure: part };
}
/** What an agreement pays a month at the price of `day`: of a quarter's pay a third, the same for each of its months. */
export function payAt(t: MoneyTerm, day: string): { cents: number; sure: number } {
  if (everyOf(t) === 1) return shareAt(t, day, 0);
  const cents = inDollars(shareAt({ ...t, every: 1 }, day, 0).cents / everyOf(t));
  return { cents, sure: cents };
}
/**
 * How far two months may lie apart and still pay the same: the odd dollars of pay by the quarter or the year, one for each such
 * agreement. Nothing where everyone pays by the month.
 */
export const oddDollars = (clients: readonly Pick<MoneyClient, "terms">[]): number => 100 * clients.reduce((n, c) => n + c.terms.filter((t) => everyOf(t) > 1).length, 0);

/** When it renews, for how many months: as agreed, else as long as the first time, else 12. Never less than a billing cycle. */
export const renewsFor = (t: MoneyTerm): number => Math.max(everyOf(t), whole(t.renewMonths, 0) || (t.start && t.until ? monthsApart(monthOf(fullFrom(t)!), monthOf(plusDays(t.until, 1))) : 12) || 12);

const later = (a: string, b: string) => (a > b ? a : b);
/** The most cycles one agreement can give between two days: a guard, never a limit anyone meets. */
const CYCLES_MAX = 400;

/**
 * The billing cycles of an agreement that touch the months `from` to `to`, in order. The day they start on never changes: after
 * a locked time that ended inside a month, the next one starts on the same day of the month as before, so no month holds two.
 * A cycle that would start on the very day the contract ends is not one: "January 15 to July 15" is six months, not seven.
 */
export function cyclesOf(t: MoneyTerm, from: string, to: string): Cycle[] {
  const full = fullFrom(t);
  if (!t.first || !t.start || t.kind !== "retainer" || full === t.start) return cyclesFrom(t, from, to);
  // A part of a month first, at its own price. The full months start on their own day.
  const { next: _next, ...on } = t;
  const rest = cyclesFrom({ ...on, start: full }, from, to);
  const month = monthOf(t.start);
  if (month < from || month > to) return rest;
  const cents = inDollars(t.first.cents);
  return [{ start: t.start, months: [month], cents, sure: cents, optOut: t.until ? earlyBy(t, t.start) : plusDays(t.start, -whole(t.notice, 0)), at: t.until ? "early" : "month", anchor: t.start, n: 0, to: plusDays(full!, -1) }, ...rest];
}
/** The last day to leave early before the cycle that starts on `start`. Null: the contract gives no such day. */
function earlyBy(t: MoneyTerm, start: string): string | null {
  if (t.optOut) return start > t.optOut ? t.optOut : null;
  if (t.early === undefined) return null;
  const by = plusDays(start, -whole(t.early, 0));
  return t.earlyFrom && by < t.earlyFrom ? null : by;
}
function cyclesFrom(t: MoneyTerm, from: string, to: string): Cycle[] {
  if (t.kind === "project" || !(t.cents > 0 || t.shareCents || t.steps?.some((s) => s.cents > 0))) return [];
  const job = t.kind === "hourly" && t.hoursPer === "job";
  const { until, start: begun } = t;
  const after = until ? plusDays(until, 1) : null;
  const anchor = until ? (begun ?? after!) : (t.next ?? begun);
  if (!anchor) return [];
  const step = everyOf(t);
  const notice = whole(t.notice, 0);
  const then = job ? "ends" : (t.then ?? "monthly");
  const out: Cycle[] = [];
  /** The first cycle number, counted from `anchor`, that can touch `from`. */
  let k = Math.floor(monthsApart(monthOf(anchor), from) / step) - 1;
  /** Cycles below this number start inside the locked time. */
  let held = 0;
  if (begun) {
    k = Math.max(k, until ? 0 : Math.ceil(monthsApart(monthOf(anchor), monthOf(begun)) / step));
    if (!until && sameDay(anchor, k * step) < begun) k++;
    if (until) held = heldMonths(begun, until, step);
  }
  if (job) k = Math.max(k, 0);
  /** The cycle another first payment stands in place of. */
  const opens = t.first && begun ? (until ? 0 : Math.ceil(monthsApart(monthOf(anchor), monthOf(begun)) / step) + Number(sameDay(anchor, Math.ceil(monthsApart(monthOf(anchor), monthOf(begun)) / step) * step) < begun)) : null;
  const opening = opens === null || (t.first!.full && t.first!.full <= begun!) || fullFrom(t) !== begun || t.kind !== "retainer" ? null : { ...t, cents: t.first!.cents, steps: undefined };
  const early = (start: string) => earlyBy(t, start);
  /** The last day to opt out at the end of the locked time: the day the contract names less the notice, or the one day it gives when that is later. */
  const atEnd = until ? later(plusDays(until, -notice), t.optOut ?? "") : "";
  const long = until && then === "renews" ? renewsFor(t) : 0;
  /** The renewed term a day falls in, the first being number 0. */
  const round = (day: string): number => {
    let r = Math.max(0, Math.floor(monthsApart(monthOf(after!), monthOf(day)) / long) - 1);
    while (sameDay(after!, (r + 1) * long) <= day) r++;
    return r;
  };
  /** Is the share that starts on `day`, number `j` of cycle `at`, inside the locked time? */
  const isHeld = (at: number, j: number, day: string) => at < held && (j === 0 || day < until!);
  /** The time after the locked one has begun inside the last cycle of it. */
  let goesOver = held > 0 && step > 1 && !isHeld(held - 1, step - 1, sameDay(anchor, held * step - 1));
  for (let i = 0; i < CYCLES_MAX; i++, k++) {
    const start = sameDay(anchor, k * step);
    if (monthOf(start) > to) break;
    if ((until && k >= held && then === "ends") || (job && !until && k > 0)) break;
    if ((step === 1 ? monthOf(start) : plusMonths(monthOf(start), step - 1)) < from) continue;
    let was = "";
    for (let j = 0; j < step; j++) {
      const day = j ? sameDay(anchor, k * step + j) : start;
      let key = "";
      let r = 0;
      if (until) {
        if (isHeld(k, j, day)) key = "held";
        else if (then === "ends") break;
        else key = then === "renews" ? `r${(r = round(day))}` : k < held ? "over" : "month";
      }
      const pay = opening && k === opens ? shareAt(opening, day, j) : shareAt(t, day, job ? k : j);
      const end = t.byDays && key === "held" && !job && !(opening && k === opens) ? sameDay(anchor, k * step + j + 1) : "";
      if (end && after! < end) {
        // The locked time ends inside this month: it pays for its days, and what comes after it for the rest of them.
        const all = daysApart(day, end);
        const part = (p: { cents: number; sure: number }, days: number) => ({ cents: inDollars((p.cents * days) / all), sure: inDollars((p.sure * days) / all) });
        const now = part(pay, daysApart(day, after!));
        out.push({ start: day, months: [monthOf(day)], ...now, optOut: early(start), at: "early", anchor, n: k * step + j, to: until });
        if (then !== "ends") {
          const next = shareAt(t, after!, j);
          const rest = next.cents === pay.cents ? { cents: pay.cents - now.cents, sure: pay.sure - now.sure } : part(next, daysApart(after!, end));
          out.push({ start: after!, months: [monthOf(after!)], ...rest, optOut: atEnd, at: "end", anchor: after!, n: 0, to: plusDays(end, -1) });
          goesOver = true;
        }
        was = "";
        continue;
      }
      if (j && key === was) {
        const on = out[out.length - 1];
        if (on.cents === pay.cents && on.sure === pay.sure) on.months.push(monthOf(day));
        else out.push({ ...on, ...pay, months: [monthOf(day)], n: k * step + j });
        continue;
      }
      was = key;
      const cycle: Cycle = { start: day, months: [monthOf(day)], ...pay, optOut: null, at: "month", anchor, n: k * step + j };
      if (!until) cycle.optOut = plusDays(start, -notice);
      else if (key === "held") (cycle.optOut = early(start)), (cycle.at = "early");
      else if (key === "month" && (k > held || goesOver)) cycle.optOut = plusDays(start, -notice);
      else if (key[0] !== "r") (cycle.optOut = atEnd), (cycle.at = "end");
      else {
        // The day the contract names, less the notice: of the locked time, or of the renewed one before this.
        const by = r === 0 ? atEnd : plusDays(plusDays(sameDay(after!, r * long), -1), -notice);
        const way = early(day);
        if (way && way > by) (cycle.optOut = way), (cycle.at = "early");
        else (cycle.optOut = by), (cycle.at = "end");
      }
      out.push(cycle);
    }
  }
  return out;
}
/** The client can no longer drop this cycle: their last day to has passed, or it has begun. */
export const settled = (c: Pick<Cycle, "optOut" | "start">, today: string) => c.optOut === null || today > c.optOut || c.start <= today;
/** The last day the client can cut the hours of a cycle by, while that is still ahead. Null: these hours stand. */
const cutBy = (t: Pick<MoneyTerm, "cut">, c: Pick<Cycle, "start">, today: string): string | null => {
  const by = t.cut === undefined ? "" : plusDays(c.start, -whole(t.cut, 0));
  return by && today <= by ? by : null;
};

/* ---------- one client ---------- */

export interface ClientMonth {
  month: string;
  committed: number;
  /** The client staying at today's price. */
  stays: number;
  /** Agreed and not signed: what it brings on top, where it takes the place of what they pay. */
  unsigned: number;
  /** The part of `unsigned` that comes after the locked time: signed or not, it would only be a forecast. */
  after?: number;
  /** Projects paid this month. */
  once: number;
  /** What of it is a commission or a bonus the member expects. */
  share?: number;
  /** The last day they can cut these hours by, when that is all that can still change. */
  cut?: string;
  /** The last day they can still drop what they would pay this month, the first one where two agreements differ. Absent: nothing in it can be dropped. */
  optOut?: string;
}

/** The last day of work under an agreement, once notice was given: the client's own last day, or the day this one was left. Undefined: none was. */
const lastOn = (client: Pick<MoneyClient, "leaving">, t: MoneyTerm): string | undefined => (client.leaving && t.left && t.left < client.leaving ? t.left : (client.leaving ?? t.left));
/** Does this agreement take the place of that one? */
export const takesOver = (x: Pick<MoneyTerm, "id" | "replaces" | "replacesToo">, id: string): boolean => x.id !== id && (x.replaces === id || !!x.replacesToo?.includes(id));
/** The agreement another one takes the place of ends the month that one starts, so a change of terms never counts twice. */
function endsBy(client: Pick<MoneyClient, "terms">, t: MoneyTerm): string | null {
  let first: string | null = null;
  for (const x of client.terms) {
    if (x.unsigned || !takesOver(x, t.id)) continue;
    const m = monthOf(x.start ?? x.next ?? "9999-12");
    if (!first || m < first) first = m;
  }
  return first;
}
/** The month a later agreement takes over from this one. Null: none does. */
export const replacedFrom = (terms: readonly MoneyTerm[], t: MoneyTerm): string | null => endsBy({ terms: terms as MoneyTerm[] }, t);

/** A commission or a bonus, as the member expects it: never committed. */
function onTop(cell: ClientMonth, t: MoneyTerm): void {
  const cents = inDollars(t.shareCents!);
  cell[t.unsigned ? "unsigned" : "stays"] += cents;
  cell.share = (cell.share ?? 0) + cents;
}
export function clientMonths(client: MoneyClient, today: string, months: readonly string[]): ClientMonth[] {
  const cells = new Map<string, ClientMonth>(months.map((m) => [m, { month: m, committed: 0, stays: 0, unsigned: 0, once: 0 }]));
  const [from, to] = [months[0], months[months.length - 1]];
  /** What each agreement pays in a month, for the ones that wait for a signature to take the place of it. */
  const waits = client.terms.some((t) => t.unsigned && (t.replaces || t.replacesToo?.length));
  const paid = new Map<string, number>();
  // The ones not signed come last: what they bring is on top of the rest.
  for (const t of waits ? [...client.terms.filter((x) => !x.unsigned), ...client.terms.filter((x) => x.unsigned)] : client.terms) {
    const cut = endsBy(client, t);
    const stop = lastOn(client, t);
    if (t.kind === "project") {
      for (const p of paymentsOf(t)) {
        const cell = !stop || p.on <= stop || p.on <= today ? cells.get(monthOf(p.on)) : undefined;
        if (cell && !(cut && cell.month >= cut)) cell.once += p.cents;
      }
      if (t.shareCents) for (const m of months) if (m >= monthOf(t.start ?? today) && !(t.until && m > monthOf(t.until)) && !(stop && m > monthOf(stop)) && !(cut && m >= cut) && !t.off?.includes(m)) onTop(cells.get(m)!, t);
      continue;
    }
    for (const c of cyclesOf(t, from, to)) {
      if (stop && c.start >= stop) continue;
      // Who has given notice pays up to their last day.
      const free = stop ? null : cutBy(t, c, today);
      const firm = !!stop || (settled(c, today) && !free);
      const sure = !t.unsigned && firm ? c.sure : 0;
      for (const [i, m] of c.months.entries()) {
        const cell = cells.get(m);
        if (!cell || (cut && m >= cut) || (stop && sameDay(c.anchor, c.n + i) >= stop) || t.off?.includes(m)) continue;
        if (t.unsigned) {
          const more = Math.max(0, c.cents - (waits ? client.terms.reduce((n, x) => n + (takesOver(t, x.id) ? (paid.get(`${x.id} ${m}`) ?? 0) : 0), 0) : 0));
          cell.unsigned += more;
          if (more && t.until && sameDay(c.anchor, c.n + i) >= t.until) cell.after = (cell.after ?? 0) + more;
        } else {
          cell.committed += sure;
          cell.stays += c.cents - sure;
          if (!firm && c.cents && c.optOut && !settled(c, today)) cell.optOut = !cell.optOut || c.optOut < cell.optOut ? c.optOut : cell.optOut;
          else if (!firm && c.cents && free) cell.cut = !cell.cut || free < cell.cut ? free : cell.cut;
        }
        if (t.shareCents) onTop(cell, t);
        if (waits) paid.set(`${t.id} ${m}`, (paid.get(`${t.id} ${m}`) ?? 0) + c.cents);
      }
    }
  }
  return [...cells.values()];
}

/** The next day the client can still opt out by, and the first day that would free them from. Null when nothing more can be dropped inside two years. */
/** Nothing by the month to opt out of: a share alone, or hours nobody knows yet. */
export const payless = (t: MoneyTerm): boolean => t.kind !== "project" && (!(t.cents > 0) || (t.kind === "hourly" && !((t.hours ?? 0) > 0) && !((t.minHours ?? 0) > 0)));
export function nextOptOut(client: MoneyClient, today: string): { by: string; from: string } | null {
  if (client.leaving) return null;
  const from = monthOf(today);
  const open = client.terms
    .filter((t) => !t.unsigned && !t.left && !payless(t))
    .flatMap((t) => {
      const cut = endsBy(client, t);
      return cyclesOf(t, from, plusMonths(from, 24)).filter((c) => !settled(c, today) && !(cut && c.months[0] >= cut));
    })
    .sort((a, b) => a.optOut!.localeCompare(b.optOut!) || a.start.localeCompare(b.start));
  return open.length ? { by: open[0].optOut!, from: open[0].start } : null;
}

/** The last day the client's pay is committed to: the day before the first cycle they can still drop. Null: nothing is. */
export function committedTo(client: MoneyClient, today: string): string | null {
  let last: string | null = null;
  const from = monthOf(today);
  for (const t of client.terms) {
    if (t.unsigned) continue;
    const cut = endsBy(client, t);
    const stop = lastOn(client, t);
    if (t.kind === "project") {
      const end = t.until && stop && stop < t.until ? stop : t.until;
      if (end && end >= today) last = last === null ? end : later(last, end);
      continue;
    }
    // No later cycle can be settled by today: past the locked time and the notice, one more term at most.
    const said = monthOf(plusDays(today, Math.max(whole(t.notice, 0), whole(t.early, 0))));
    const reach = stop ? monthOf(stop) : plusMonths(later(monthOf(t.until ?? today), said), Math.max(everyOf(t), t.then === "renews" ? renewsFor(t) : 1) + 1);
    const far = plusMonths(from, 60);
    for (const c of cyclesOf(t, plusMonths(from, -1), reach < far ? reach : far)) {
      if (!(c.sure > 0) || (cut && c.months[0] >= cut) || (stop && c.start >= stop)) continue;
      if (!stop && (!settled(c, today) || cutBy(t, c, today))) continue;
      let end = paidTo(c, cut && c.months[c.months.length - 1] >= cut ? plusMonths(cut, -1) : c.months[c.months.length - 1]);
      if (t.until && (t.then ?? "monthly") === "ends" && end > t.until) end = t.until;
      if (stop && end > stop) end = stop;
      if (end >= today) last = last === null ? end : later(last, end);
    }
  }
  return last;
}

/* ---------- one deal ---------- */

export interface DealMonths {
  /** The month it counts from: the one the member set, or this month when that has passed unsigned. */
  start: string;
  /** Times it has moved to a later month, this one included. */
  moved: number;
  /** `after`: what of it comes past the months proposed. */
  cells: { month: string; cents: number; after?: number }[];
}
/** What a proposal would pay in each month, by the very cycles and payments its agreement would have. */
function agreedMonths(t: MoneyTerm, months: readonly string[]): DealMonths["cells"] {
  const cells = new Map(months.map((month) => [month, { month, cents: 0, after: 0 }]));
  const add = (m: string, cents: number, after: boolean) => ((c) => c && ((c.cents += cents), after && (c.after += cents)))(cells.get(m));
  for (const p of paymentsOf(t)) add(monthOf(p.on), p.cents, false);
  for (const c of cyclesOf({ ...t, shareCents: undefined }, months[0], months[months.length - 1])) c.months.forEach((m, i) => add(m, c.cents, !!t.until && sameDay(c.anchor, c.n + i) >= t.until));
  return [...cells.values()].map(({ after, ...c }) => ({ ...c, ...(after ? { after } : {}) }));
}
export function dealMonths(d: MoneyDeal, today: string, months: readonly string[]): DealMonths {
  const now = monthOf(today);
  const passed = Math.max(0, monthsApart(d.start, now));
  const start = passed ? now : d.start;
  if (d.as) return { start, moved: whole(d.moved, 0) + passed, cells: months.length ? agreedMonths(shiftTerm(d.as, monthsApart(monthOf(d.as.start ?? `${start}-01`), start)), months) : [] };
  const long = d.once ? 1 : d.months === undefined ? Infinity : Math.max(1, whole(d.months, 1));
  return {
    start,
    moved: whole(d.moved, 0) + passed,
    cells: months.map((month) => {
      const k = monthsApart(start, month);
      const after = k >= long && !d.once && (d.then === "monthly" || d.then === "renews");
      return { month, cents: k >= 0 && (k < long || after) ? inDollars(d.cents) : 0, ...(after && d.cents ? { after: inDollars(d.cents) } : {}) };
    }),
  };
}

/* ---------- all of it ---------- */

export interface MoneyMonth {
  month: string;
  committed: number;
  renewals: number;
  pipeline: number;
  /** Committed, renewals and pipeline. */
  best: number;
  once: number;
  /** One-time projects still only proposed. */
  onceMaybe: number;
  goal: number | null;
}
export interface MoneyRow {
  id: string;
  name: string;
  kind: "client" | "deal";
  /** `signs`: what of a client's forecast waits for their signature. `after`: what of all that waits for one comes after its locked time. `optOut`: the last day they can still drop the rest of it. */
  cells: { month: string; committed: number; forecast: number; once: number; signs?: number; after?: number; optOut?: string; cut?: string; share?: number }[];
}
export interface MoneyView {
  /** Twelve months, this one first: a deal that moves to this month is always in the picture. */
  months: MoneyMonth[];
  rows: MoneyRow[];
  /** Those months together. */
  sum: { committed: number; renewals: number; pipeline: number; best: number };
  /** Proposals with no price yet, which nothing here counts: the page says so, so a total is never quietly short. */
  uncounted: string[];
}

/** What the member wants to earn in a month: the last step that has begun, or null before the first. */
export function goalFor(goal: readonly GoalStep[] | undefined, month: string): number | null {
  let v: number | null = null;
  for (const g of [...(goal ?? [])].sort((a, b) => a.from.localeCompare(b.from))) if (g.from <= month) v = inDollars(g.cents);
  return v;
}

/**
 * What each proposal brings, month by month, on top of what is there: all of it for new work; for new terms with a client who pays
 * by the month, what they come to over all that this client pays by then. A second one to the same client starts where the first
 * one got to, so two offers never add up to more than the better of them.
 */
export function dealsOnTop(deals: readonly MoneyDeal[], paid: ReadonlyMap<string, readonly ClientMonth[]>, today: string, months: readonly string[]): Map<string, number[]> {
  const reached = new Map<string, number[]>();
  const out = new Map<string, number[]>();
  for (const d of deals) {
    const { cells } = dealMonths(d, today, months);
    const had = d.once || !d.replaces ? undefined : paid.get(d.replaces);
    if (!had) {
      out.set(d.id, cells.map((c) => c.cents));
      continue;
    }
    const at = reached.get(d.replaces!) ?? had.map((c) => c.committed + c.stays + c.unsigned - (c.share ?? 0));
    out.set(d.id, cells.map((c, k) => Math.max(0, c.cents - at[k])));
    reached.set(d.replaces!, at.map((n, k) => Math.max(n, cells[k].cents)));
  }
  return out;
}

export function moneyView(input: MoneyInput, today: string, count = 12, paid?: ReadonlyMap<string, ClientMonth[]>): MoneyView {
  const now = monthOf(today);
  const months = Array.from({ length: count }, (_, k) => plusMonths(now, k));
  const byClient = paid ?? new Map(input.clients.map((c) => [c.id, clientMonths(c, today, months)]));
  const rows: MoneyRow[] = [];
  const total = new Map(months.map((m) => [m, { month: m, committed: 0, renewals: 0, pipeline: 0, best: 0, once: 0, onceMaybe: 0, goal: goalFor(input.goal, m) } as MoneyMonth]));

  for (const c of input.clients) {
    const cells = byClient.get(c.id)!;
    rows.push({ id: c.id, name: c.name, kind: "client", cells: cells.map((x) => ({ month: x.month, committed: x.committed, forecast: x.stays + x.unsigned, once: x.once, ...(x.unsigned ? { signs: x.unsigned } : {}), ...(x.after ? { after: x.after } : {}), ...(x.optOut ? { optOut: x.optOut } : {}), ...(x.cut ? { cut: x.cut } : {}), ...(x.share ? { share: x.share } : {}) })) });
    for (const x of cells) {
      const t = total.get(x.month)!;
      t.committed += x.committed;
      t.renewals += x.stays;
      t.pipeline += x.unsigned;
      t.once += x.once;
    }
  }
  const deals = input.deals.filter((d) => d.cents > 0);
  const adds = dealsOnTop(deals, byClient, today, months);
  for (const d of deals) {
    const own = dealMonths(d, today, months).cells;
    const cells = months.map((month, k) => ({ month, committed: 0, forecast: d.once ? 0 : adds.get(d.id)![k], once: d.once ? adds.get(d.id)![k] : 0, ...(own[k].after && adds.get(d.id)![k] ? { after: Math.min(own[k].after!, adds.get(d.id)![k]) } : {}) }));
    rows.push({ id: d.id, name: d.name, kind: "deal", cells });
    for (const c of cells) {
      const t = total.get(c.month)!;
      t.pipeline += c.forecast;
      t.onceMaybe += c.once;
    }
  }
  const list = [...total.values()];
  for (const t of list) t.best = t.committed + t.renewals + t.pipeline;
  const add = (k: "committed" | "renewals" | "pipeline" | "best") => list.reduce((n, t) => n + t[k], 0);
  return { months: list, rows, sum: { committed: add("committed"), renewals: add("renewals"), pipeline: add("pipeline"), best: add("best") }, uncounted: input.deals.filter((d) => !(d.cents > 0)).map((d) => d.id) };
}

/** The months ahead in calendar quarters. A quarter that has begun holds only the months still ahead. */
export function quartersOf(months: readonly MoneyMonth[]): { quarter: string; committed: number; best: number }[] {
  const out: { quarter: string; committed: number; best: number }[] = [];
  for (const m of months) {
    const quarter = `${m.month.slice(0, 4)}-Q${Math.floor((Number(m.month.slice(5, 7)) - 1) / 3) + 1}`;
    if (out[out.length - 1]?.quarter !== quarter) out.push({ quarter, committed: 0, best: 0 });
    out[out.length - 1].committed += m.committed;
    out[out.length - 1].best += m.best;
  }
  return out;
}

/* ---------- the one thing to say ---------- */

export type MoneyHead =
  | { k: "empty" }
  /** Committed alone is at the goal in every month from this one to `to`. */
  | { k: "at-goal"; to: string; end: boolean }
  /**
   * The first month the goal is passed, if these sign (`deals`: proposals, and clients whose agreement is not signed, by the names
   * they were given) and, with `stay`, the clients stay. `gap`: where it is missed again later.
   */
  | { k: "goal-if"; month: string; goal: number; deals: string[]; stay: boolean; gap: Gap | null }
  /** Even with every proposal signed and every client staying, the goal is missed. */
  | { k: "short"; gap: Gap }
  /** Nothing is committed after this month. `rolling`: it is only the notice that ends there, for clients who carry on month to month. */
  | { k: "none-after"; month: string; rolling: boolean }
  | { k: "drops"; month: string; to: number; by: number }
  | { k: "steady"; cents: number; to: string };

/** The goal missed: from which month, by how much at most, and whether some of those months miss it by less. */
export interface Gap {
  month: string;
  by: number;
  upTo: boolean;
}
function gapFrom(months: readonly MoneyMonth[], odd: number): Gap | null {
  const short = months.filter((m) => m.goal !== null && m.best + odd < m.goal).map((m) => ({ month: m.month, by: m.goal! - m.best }));
  if (!short.length) return null;
  const by = Math.max(...short.map((s) => s.by));
  return { month: short[0].month, by, upTo: short.some((s) => by - s.by > odd) };
}

/** The fact the page opens on. With a goal, how it is met or missed; without one, the month the committed income falls most. */
export function headOf(input: MoneyInput, view: MoneyView, today: string): MoneyHead {
  const { months } = view;
  const odd = oddDollars(input.clients);
  if (!months.some((m) => m.best || m.once || m.onceMaybe)) return { k: "empty" };
  const wanted = months.filter((m) => m.goal !== null);
  if (wanted.length) {
    const missed = wanted.find((m) => m.committed + odd < m.goal!);
    if (!missed) return { k: "at-goal", to: months[months.length - 1].month, end: true };
    if (missed !== wanted[0]) return { k: "at-goal", to: plusMonths(missed.month, -1), end: false };
    const met = wanted.find((m) => m.best + odd >= m.goal!);
    if (met) {
      const i = months.indexOf(met);
      const deals = new Map(input.deals.map((d) => [d.id, d]));
      const stays = (id: string | undefined) => (id ? (clientMonths(input.clients.find((c) => c.id === id) ?? { id, name: id, terms: [] }, today, [met.month])[0]?.stays ?? 0) : 0);
      /** Everyone whose signature brings something that month: `on` the client whose pay it takes the place of. */
      const open = view.rows
        .map((r) => {
          if (r.kind === "deal") return { name: r.name, on: deals.get(r.id)?.replaces, more: r.cells[i].forecast };
          const c = input.clients.find((x) => x.id === r.id)!;
          const waits = c.terms.some((t) => t.unsigned) ? clientMonths(c, today, [met.month])[0].unsigned : 0;
          return { name: r.name, on: c.terms.some((t) => t.unsigned && (t.replaces || t.replacesToo?.length)) ? c.id : undefined, more: waits };
        })
        .filter((r) => r.more > 0);
      /**
       * The fewest signatures, largest first, that carry `base` past the goal. New terms with a client they have commit what that
       * client pays now with them, which counts only where `base` has not counted on it (`alone`).
       */
      const need = (base: number, alone: boolean) => {
        const left = open.map((r) => ({ ...r }));
        const names: string[] = [];
        const sure = new Set<string>();
        let n = base;
        while (n + odd < met.goal!) {
          const gain = (r: (typeof left)[number]) => r.more + (alone && r.on && !sure.has(r.on) ? stays(r.on) : 0);
          const next = left.sort((a, b) => gain(b) - gain(a))[0];
          if (!next) return null;
          n += gain(next);
          if (next.on) sure.add(next.on);
          names.push(next.name);
          left.shift();
        }
        return names;
      };
      const alone = need(met.committed, true);
      const with_ = need(met.committed + met.renewals, false);
      const stay = !(alone && (!with_ || alone.length <= with_.length));
      return { k: "goal-if", month: met.month, goal: met.goal!, deals: (stay ? with_ : alone) ?? [], stay, gap: gapFrom(months.slice(i + 1), odd) };
    }
    return { k: "short", gap: gapFrom(wanted, odd)! };
  }
  let worst = 0;
  for (let i = 1; i < months.length; i++) if (months[i - 1].committed - months[i].committed > (worst ? months[worst - 1].committed - months[worst].committed : odd)) worst = i;
  if (!worst) return { k: "steady", cents: months[0].committed, to: months[months.length - 1].month };
  if (months.slice(worst).every((m) => !m.committed)) {
    const last = months[worst - 1].month;
    const rolling = input.clients.length > 0 && months[worst].renewals > 0 && input.clients.every((c) => c.terms.every((t) => t.kind === "project" || !t.until || (t.until < today && t.then !== "renews")));
    return { k: "none-after", month: last, rolling };
  }
  return { k: "drops", month: months[worst].month, to: months[worst].committed, by: months[worst - 1].committed - months[worst].committed };
}

/* ---------- what was earned ---------- */

/**
 * What one client's agreements say was earned from `from` up to `today`: a cycle from the day after it starts, a project's payment
 * from the day after it is due. `open`: an agreement among them does not say when it began, so only its month now counts and the rest is
 * not known. `by`: the same by month ("2026-03"). It is what was agreed, never what a bank received.
 */
export function earnedOf(client: MoneyClient, from: string, today: string): { cents: number; open: boolean; by: Record<string, number> } {
  let [cents, open] = [0, false];
  const by: Record<string, number> = {};
  const add = (m: string, n: number) => n && ((cents += n), (by[m] = (by[m] ?? 0) + n));
  const now = monthOf(today);
  for (const t of client.terms) {
    if (t.unsigned) continue;
    const cut = endsBy(client, t);
    const stop = lastOn(client, t);
    if (t.kind === "project") {
      // Each payment on its own day. With no days agreed it is one, on the last day of work.
      for (const p of paymentsOf(t)) if (p.on >= from && p.on < today && !(stop && p.on > stop) && !(cut && monthOf(p.on) >= cut)) add(monthOf(p.on), p.cents);
      continue;
    }
    const known = !!t.start;
    if (!known && t.cents > 0 && !(t.until && t.until < from) && !(stop && stop < from)) open = true;
    const since = known || from > `${now}-01` ? from : `${now}-01`;
    for (const c of cyclesOf(t, monthOf(since), now))
      for (const [i, m] of c.months.entries()) {
        const day = sameDay(c.anchor, c.n + i);
        if (day < since || day >= today || (cut && m >= cut) || (stop && day >= stop) || t.off?.includes(m)) continue;
        add(m, c.cents);
      }
  }
  return { cents, open, by };
}

/* ---------- growth from the clients they have ---------- */

/** A client's month at `day`: what the cycles running then pay, whoever could still drop them. */
export function monthlyAt(client: MoneyClient, day: string): number {
  const m = monthOf(day);
  return client.terms.reduce((n, t) => {
    const stop = lastOn(client, t);
    if (t.unsigned || t.kind === "project" || (t.start && t.start > day) || (stop && day >= stop)) return n;
    const cut = endsBy(client, t);
    if (cut && m >= cut) return n;
    // The share that runs on this day: it began in this month or in the one before.
    for (const c of cyclesOf(t, plusMonths(m, -1), m)) for (const [i, month] of c.months.entries()) if (sameDay(c.anchor, c.n + i) <= day && day <= paidTo(c, month)) return t.off?.includes(month) ? n : n + payAt(t, sameDay(c.anchor, c.n + i)).cents;
    return n;
  }, 0);
}
/** What this year's changes of terms with the same clients added to a month (or took from it). A client who began this year starts from their first month. */
export function growthThisYear(clients: readonly MoneyClient[], today: string): number {
  const jan1 = `${today.slice(0, 4)}-01-01`;
  return clients.reduce((n, c) => {
    const now = monthlyAt(c, today);
    if (!now) return n;
    const starts = c.terms.filter((t) => !t.unsigned && t.kind !== "project").map((t) => t.start ?? "0000-01-01").sort();
    const from = starts[0] && starts[0] > jan1 ? starts[0] : jan1;
    const then = monthlyAt(c, from);
    return then ? n + now - then : n;
  }, 0);
}
/** The day of that month their billing month starts on: the day after a term ends, or the day the next one starts. Never a day to come. */
export function sinceDay(month: string, t: { until?: string | null; next?: string | null }, today: string): string {
  const turn = t.until && t.until !== "monthly" ? plusDays(t.until, 1) : t.next;
  const day = turn ? sameDay(turn, monthsApart(turn.slice(0, 7), month)) : `${month}-01`;
  return day > today && month <= today.slice(0, 7) ? `${month}-01` : day;
}
