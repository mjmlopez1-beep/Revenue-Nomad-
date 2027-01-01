/**
 * One client on Money, read once: what runs now, until when, what they can still drop, and what they pay in words. The page
 * (lib/moneyPage.ts), each change (lib/moneyBook.ts) and the renewal helper (lib/moneyPlan.ts) all read a client through here,
 * so a card, a list and a form can't tell three stories. The months are lib/money.ts's own.
 *
 * Pure: no I/O and relative imports only, safe in the browser.
 */
import { committedTo, cyclesOf, dealMonths, inDollars, monthOf, monthsApart, payAt, payless, plusDays, plusMonths, renewsFor, replacedFrom, sameDay, settled, takesOver, type Cycle, type MoneyClient, type MoneyTerm } from "./money";
import { shiftInput, startsApart } from "./dealMore";
import type { BookTerm, Pause, SourceClient, SourceDeal, TermInput } from "./moneyTypes";
import { CLIENT, LOCKED, brief, dollars, everyWord, rate, shareAbout } from "./moneyWords";

/** The months of a pause that a page can meet, as the engine takes them (MoneyTerm.off): ahead, and back as far as growth looks. An open one runs on past the twelve. */
export function pauseMonths(p: Pause, today: string): string[] {
  const now = monthOf(today);
  const [first, last] = [plusMonths(now, -13), plusMonths(now, 24)];
  const from = p.from > first ? p.from : first;
  const to = p.to && p.to < last ? p.to : last;
  const n = monthsApart(from, to);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, k) => plusMonths(from, k));
}
/** The pause that runs this month. */
export const pauseOn = (pauses: readonly Pause[] | undefined, month: string): Pause | undefined => pauses?.find((p) => p.from <= month && (!p.to || p.to >= month));
/** The pause to come. */
export const pauseNext = (pauses: readonly Pause[] | undefined, month: string): Pause | undefined => [...(pauses ?? [])].sort((a, b) => a.from.localeCompare(b.from)).find((p) => p.from > month);
/** How many months after a pause Money still asks whether work is back on. */
export const BACK_MONTHS = 3;
/** The one the member means by "the pause": the one that runs, else the one that was over a short while ago while nobody said that work is back on, else the next one, else the last there was. */
export function pauseNow(pauses: readonly Pause[] | undefined, month: string): Pause | undefined {
  const by = [...(pauses ?? [])].sort((a, b) => a.from.localeCompare(b.from));
  const over = by.filter((p) => p.to && p.to < month);
  const last = over[over.length - 1];
  return pauseOn(by, month) ?? (last && !last.back && last.to! >= plusMonths(month, -BACK_MONTHS) ? last : undefined) ?? pauseNext(by, month) ?? by[by.length - 1];
}
/** The client as the engine counts it. Its name is its id, so what the engine says is found again. */
export function engineClient(c: Pick<SourceClient, "id" | "terms" | "leaving" | "pauses">, today: string): MoneyClient {
  const off = [...new Set((c.pauses ?? []).flatMap((p) => pauseMonths(p, today)))];
  return { id: c.id, name: c.id, terms: off.length ? c.terms.map((t) => ({ ...t, off: [...(t.off ?? []), ...off] })) : c.terms, ...(c.leaving ? { leaving: c.leaving } : {}) };
}

/** The day an agreement ends by itself: a project's, or a contract that says it ends. Null: it runs on. */
export const endOf = (t: MoneyTerm): string | null => (t.kind === "project" ? projectEnd(t) : t.then === "ends" ? (t.until ?? null) : null);
/** A project is over once its work is, and its last payment is in. */
const projectEnd = (t: MoneyTerm): string | null => (Array.isArray(t.payments) ? t.payments.reduce((last, p) => (p.on > last ? p.on : last), t.until ?? "") : t.until) || null;
/** The last day of work under it: its own end, or the day the client left it. Null: it runs on. */
export const stopOf = (t: MoneyTerm): string | null => {
  const end = endOf(t);
  return t.left && (!end || t.left < end) ? t.left : end;
};
/** The month an agreement counts from. One with only the day its next month starts runs already. */
export const firstMonth = (t: MoneyTerm): string => (t.start ? monthOf(t.start) : "0000-01");
/**
 * What an agreement takes the place of: everything they pay by the month that is not over by itself before it starts, signed or
 * not. One that another agreement has taken over by then is among them, so the month is right whichever of the two goes. What
 * begins only after this one is over stays, and so does what follows this very agreement. Projects are never among them.
 */
export function underneath(terms: readonly BookTerm[], t: BookTerm, today: string): BookTerm[] {
  const month = t.start ? monthOf(t.start) : monthOf(today);
  const end = stopOf(t);
  return terms.filter((x) => {
    if (x.id === t.id || x.kind === "project" || comesAfter(terms, x, t.id)) return false;
    const stop = stopOf(x);
    return !(stop && monthOf(stop) < month) && !(end && x.start && x.start > end);
  });
}
/**
 * A new agreement by the month beside what a client pays (the owner's rule): it takes the place of all of that from the month it
 * starts, and says so (`replaces`: the one that pays most). `extra`: on top of it. A project, and one that was over before today,
 * take the place of nothing.
 */
export function joined(terms: readonly BookTerm[], term: BookTerm, today: string, extra = false): BookTerm {
  const { replaces: _one, replacesToo: _more, ...t } = term;
  const stop = stopOf(t);
  if (extra || t.kind === "project" || (stop && stop < today)) return t;
  const was = underneath(terms, t, today);
  if (!was.length) return t;
  // Work that runs already, with no first day said: from this month, on the day of the month its next one starts.
  const start = t.start ?? (t.next && !t.unsure?.includes("next") ? sameDay(t.next, monthsApart(monthOf(t.next), monthOf(today))) : `${monthOf(today)}-01`);
  const pays = (x: BookTerm) => monthOfPay(x, start > today ? start : today);
  const [first, ...rest] = [...was].sort((a, b) => pays(b) - pays(a));
  const { next: _next, ...on } = t.start ? t : { ...t, start, ...(t.unsure ? { unsure: t.unsure.filter((u) => u !== "next") } : {}) };
  const out: BookTerm = { ...(t.start ? t : on), replaces: first.id, ...(rest.length ? { replacesToo: rest.map((x) => x.id) } : {}) };
  if (!out.unsure?.length) delete out.unsure;
  return out;
}
/** What the client pays by the month in the month an agreement would start, that it would take the place of: "$4,000 a month". Null: nothing. */
export function paysThen(c: SourceClient, t: Pick<BookTerm, "id" | "kind"> & { start?: string }, today: string): string | null {
  if (t.kind === "project") return null;
  const day = t.start && t.start > today ? t.start : today;
  const month = monthOf(day);
  const all = asLeft(c).terms.filter((x) => x.id !== t.id && x.kind !== "project" && !x.unsigned);
  const on = all.filter((x) => {
    const [cut, stop] = [replacedFrom(all, x), stopOf(x)];
    return firstMonth(x) <= month && !(cut && cut <= month) && !(stop && stop < day) && !(c.leaving && c.leaving < day);
  });
  if (!on.length) return null;
  return on.length === 1 ? termPay(on[0], day).pays : `${dollars(on.reduce((n, x) => n + monthOfPay(x, day), 0))} ${everyWord(1)}`;
}
/** Does `t` take the place of the one called `id`, at once or by way of others? */
function comesAfter(terms: readonly BookTerm[], t: BookTerm, id: string, depth = 0): boolean {
  if (depth > 40) return true;
  return takesOver(t, id) || [t.replaces, ...(t.replacesToo ?? [])].some((k) => k && k !== t.id && ((x) => !!x && comesAfter(terms, x, id, depth + 1))(terms.find((x) => x.id === k)));
}
/**
 * An agreement that waits for a signature, as it counts today: like a proposal, a month that passes unsigned moves it to this
 * one, its end with it. `moved`: how often that was. `out`: the second time it is not counted until the member answers.
 * Work that had begun when it was said stays where it is.
 */
export function slipOf(t: BookTerm, today: string): { term: BookTerm; passed: number; moved: number; out: boolean } {
  const now = monthOf(today);
  const from = t.start && !t.begun ? monthOf(t.start) : now;
  const passed = Math.max(0, monthsApart(from, now));
  const moved = (t.moved ?? 0) + passed;
  if (!t.unsigned || !passed) return { term: t, passed: 0, moved: t.moved ?? 0, out: false };
  const shift = (day: string) => sameDay(day, passed);
  // A term is so many months long: from a later first day it ends so many months later.
  const until = t.until && (t.kind === "project" ? shift(t.until) : plusDays(shift(plusDays(t.until, 1)), -1));
  return { term: { ...t, start: shift(t.start!), ...(until ? { until } : {}), ...(t.next ? { next: shift(t.next) } : {}), ...(t.steps ? { steps: t.steps.map((s) => ({ ...s, from: shift(s.from) })) } : {}), ...(Array.isArray(t.payments) ? { payments: t.payments.map((p) => ({ ...p, on: shift(p.on) })) } : {}), ...(t.optOut ? { optOut: shift(t.optOut) } : {}), ...(t.first?.full ? { first: { ...t.first, full: shift(t.first.full) } } : {}) }, passed, moved, out: moved >= 2 };
}
/** The client as it counts today: what waits for a signature is in the month it has moved to. */
export function asCounted<C extends Pick<SourceClient, "terms">>(c: C, today: string): C {
  if (!c.terms.some((t) => t.unsigned && slipOf(t, today).passed)) return c;
  return { ...c, terms: c.terms.map((t) => (t.unsigned ? slipOf(t, today).term : t)) };
}
/**
 * A client whose agreements were all left, with none after them, is a client who left: the last of those days is theirs. So when
 * the agreement they came back on goes, they read as they did before it, and "They are staying" gives back all that was there.
 */
export function asLeft<C extends Pick<SourceClient, "terms" | "leaving">>(c: C): C {
  if (c.leaving || !c.terms.some((t) => t.left)) return c;
  let last = "";
  for (const t of c.terms) {
    const stop = stopOf(t);
    if (!stop && !replacedFrom(c.terms, t)) return c;
    if (stop && stop > last) last = stop;
  }
  if (!c.terms.some((t) => t.left === last)) return c;
  return {
    ...c,
    leaving: last,
    terms: c.terms.map((t) => {
      if (t.left !== last) return t;
      const { left: _left, ...rest } = t;
      return rest;
    }),
  };
}
/** The agreement after this one, when it takes over the day this one's locked time ends, or before: a renewal, or new terms that were signed. */
const goesInto = (terms: readonly BookTerm[], t: BookTerm, end: string): BookTerm | undefined => terms.find((x) => !x.unsigned && x.kind !== "project" && takesOver(x, t.id) && !!x.start && x.start <= plusDays(end, 1));
/**
 * The locked time that runs now with every renewal agreed after it: the day it really ends, and the agreement that has the last
 * word by then. Null: month to month, or locked in only until an agreement that goes on month to month.
 */
export function lockOf(terms: readonly BookTerm[], t: BookTerm, today: string): { end: string; term: BookTerm } | null {
  let end = lockEnd(t, today);
  if (!end) return null;
  for (let k = 0; k < terms.length; k++) {
    const n = goesInto(terms, t, end);
    if (!n) break;
    const on = lockEnd(n, n.start! > today ? n.start! : today);
    if (!on) return null;
    [t, end] = [n, on];
  }
  return { end, term: t };
}
/** The last day of the locked time that runs on `today`, a renewed one included. Null: month to month by now. */
export function lockEnd(t: MoneyTerm, today: string): string | null {
  if (!t.until || t.kind === "project") return null;
  if (t.until >= today) return t.until;
  if (t.then !== "renews") return null;
  const after = plusDays(t.until, 1);
  const long = renewsFor(t);
  for (let r = Math.max(0, Math.floor(monthsApart(monthOf(after), monthOf(today)) / long) - 1); r < 400; r++) {
    const ends = plusDays(sameDay(after, (r + 1) * long), -1);
    if (ends >= today) return ends;
  }
  return null;
}
/** The agreements by the month that were the last to end by their own terms, and nothing came after: what "Are you still working with them?" is about. */
export function endedOf(c: Pick<SourceClient, "terms">, today: string): BookTerm[] {
  // Another one that began about when this one ended, or later, is what came after it.
  const after = (t: BookTerm) => c.terms.some((x) => x !== t && x.kind !== "project" && !x.unsigned && !!x.start && x.start > plusDays(endOf(t)!, -31) && x.start > (t.start ?? ""));
  const over = c.terms.filter((t) => t.kind !== "project" && !t.unsigned && !t.left && (endOf(t) ?? today) < today && !replacedFrom(c.terms, t) && !after(t));
  const last = over.map((t) => endOf(t)!).sort().pop();
  return over.filter((t) => endOf(t) === last);
}
/** What a cycle pays on a day: the price of that day, or the one before it while a month is agreed as off ($0). */
export function priceOn(t: MoneyTerm, day: string): number {
  let cents = t.cents;
  let at = "";
  for (const s of t.steps ?? []) if (s.from <= day && s.from >= at && s.cents > 0) [at, cents] = [s.from, s.cents];
  return cents;
}

/** The next thing the client can still drop. `at`: "end" of the locked time (or of a renewed one), "month" by month, or "early", by a way out inside it. */
export interface OptOut {
  term: BookTerm;
  by: string;
  from: string;
  at: Cycle["at"];
}
export interface Look {
  client: SourceClient;
  e: MoneyClient;
  /** Agreements that are not replaced by a later one and not over. */
  live: BookTerm[];
  /** Of these, what is paid by the month or the hour now. When none is yet: the ones to come. The largest first. */
  pays: BookTerm[];
  projects: BookTerm[];
  /** The day it was over: their last day, or the last agreement's. Null: it runs. */
  over: string | null;
  /** Pay by the month to come (`pays` holds agreements that start in a later month). */
  ahead: boolean;
  /** Everything live waits for a signature. */
  unsigned: boolean;
  /** Agreements that wait for a signature, and the ones of them that are not counted, their month having passed twice. */
  waits: BookTerm[];
  out: BookTerm[];
  /** Off this month. */
  paused: boolean;
}
export function lookAt(on: SourceClient, today: string): Look {
  const slips = new Map(on.terms.filter((t) => t.unsigned).map((t) => [t.id, slipOf(t, today)]));
  const c = asLeft(asCounted(on, today));
  const now = monthOf(today);
  const live = c.terms.filter((t) => {
    const cut = replacedFrom(c.terms, t);
    const stop = stopOf(t);
    // One that another takes the place of before its own first month never comes.
    return !(cut && (cut <= now || cut <= firstMonth(t))) && !(stop && stop < today);
  });
  const startMonth = (t: BookTerm) => monthOf(t.start ?? "0000-01-01");
  const monthly = live.filter((t) => t.kind !== "project");
  // What waits for a signature pays nothing yet beside what is signed.
  const steady = monthly.some((t) => !t.unsigned) ? monthly.filter((t) => !t.unsigned) : monthly;
  const running = steady.filter((t) => startMonth(t) <= now);
  // One to come that takes the place of one running now is a change of terms, not a second agreement.
  const ahead = !running.length && steady.length > 0;
  const by = (a: BookTerm, b: BookTerm) => payAt(b, today).cents - payAt(a, today).cents;
  const pays = (ahead ? steady : running).sort(by);
  const left = c.leaving && c.leaving < today ? c.leaving : null;
  const ends = live.length || !c.terms.length ? null : (c.terms.map((t) => stopOf(t) ?? "").sort().pop() || today);
  const waits = left ? [] : live.filter((t) => t.unsigned);
  const out = waits.filter((t) => slips.get(t.id)?.out);
  // What was never signed by someone who left brings nothing, not even in the month they left.
  const count = left ? c.terms.filter((t) => !t.unsigned) : c.terms.filter((t) => !out.includes(t));
  return {
    client: c,
    e: engineClient(count.length < c.terms.length ? { ...c, terms: count } : c, today),
    live,
    pays,
    projects: live.filter((t) => t.kind === "project"),
    over: left ?? ends,
    ahead,
    unsigned: live.length > 0 && live.every((t) => t.unsigned),
    waits,
    out,
    paused: !!pauseOn(c.pauses, now),
  };
}

/** What the client can drop next, and which agreement it is part of. The same day lib/money.ts nextOptOut gives. */
export function optOutOf(l: Look, today: string): OptOut | null {
  if (l.client.leaving) return null;
  const now = monthOf(today);
  let best: OptOut | null = null;
  for (const t of l.e.terms) {
    if (t.unsigned || t.left || t.kind === "project" || payless(t)) continue;
    const cut = replacedFrom(l.e.terms, t);
    for (const c of cyclesOf(t, now, plusMonths(now, 24))) {
      if (settled(c, today) || (cut && c.months[0] >= cut)) continue;
      if (best && (c.optOut! > best.by || (c.optOut === best.by && c.start >= best.from))) continue;
      best = { term: l.client.terms.find((x) => x.id === t.id)!, by: c.optOut!, from: c.start, at: c.at };
    }
  }
  return best;
}
/** The last day the pay by the month is committed to. A client with only a project: the day it ends. Null: nothing is. */
export function committedDay(l: Look, today: string): string | null {
  const steady = l.e.terms.filter((t) => t.kind !== "project");
  return committedTo(steady.some((t) => l.live.some((x) => x.id === t.id)) ? { ...l.e, terms: steady } : l.e, today);
}
/**
 * "When is Norwood Dental's last day?": the days that are ready to tap. Telling the member today, it is the end of what is
 * committed. When the last of that became committed by itself, because a day to opt out went by, they may have said so in time:
 * then the end of what was committed on that very day comes first, while that is still ahead. `by`: the day they had to say it
 * by, or null for today.
 */
export function lastDaysOf(l: Look, today: string): { day: string; by: string | null }[] {
  const staying: Look = l.client.leaving ? { ...l, client: { ...l.client, leaving: undefined }, e: { ...l.e, leaving: undefined } } : l;
  const to = committedDay(staying, today);
  const now = { day: to && to > today ? to : today, by: null };
  if (!to) return [now];
  const from = monthOf(today);
  let by: string | null = null;
  for (const t of staying.e.terms) {
    if (t.unsigned || t.left || t.kind === "project") continue;
    const cut = replacedFrom(staying.e.terms, t);
    for (const c of cyclesOf(t, from, plusMonths(monthOf(to), 1))) {
      if (c.start <= today || c.start > to || !c.optOut || !(today > c.optOut) || (cut && c.months[0] >= cut)) continue;
      if (!by || c.optOut > by) by = c.optOut;
    }
  }
  const told = by ? (committedDay(staying, by) ?? by) : null;
  return told && by && told >= today && told < now.day ? [{ day: told, by }, now] : [now];
}
const apart = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
/** For so many days after it ended, a contract is what "They renewed" is about, whatever smaller work goes on beside it. */
const RAN_OUT = 90;
/** "They renewed": what goes on, and from which day. */
export interface Renewal {
  /** The client as they are for it: someone who left, or is leaving, stays first. */
  client: SourceClient;
  /** The agreement that is renewed. Undefined: they only ever had a project. */
  base: BookTerm | undefined;
  from: string;
  /** The day their next month to pay starts: for a term that is only asked for yet, when `from` is long gone. */
  next: () => string;
  /** The renewal is on file already: said again, it is this one. */
  again?: BookTerm;
  /** Other agreements by the month that end on the same day: they are renewed with it, each at its own price. */
  also: { base: BookTerm; again?: BookTerm }[];
}
/**
 * The new term starts the day after the old one ended, whatever day it is told: on October 5 or on January 5, a contract that
 * ended September 30 goes on from October 1. `months`: how long. A term that would be over by now isn't meant: then it starts
 * with their next month. `toAsk`: for what will be asked for, which is about what they pay now.
 */
export function renewalOf(on: SourceClient, today: string, months: number | null = null, toAsk = false): Renewal {
  const { leaving: _left, ...client } = asLeft(asCounted(on, today)) as SourceClient;
  const l = lookAt(client, today);
  const firm = client.terms.filter((t) => t.kind !== "project" && !t.unsigned);
  const pays = l.pays.filter((t) => !t.unsigned);
  const over = () => firm.filter((t) => !replacedFrom(client.terms, t)).sort((a, b) => (stopOf(b) ?? "").localeCompare(stopOf(a) ?? ""))[0];
  // The most they pay. A contract that ran out in the last three months beside smaller work that goes on still is that.
  const ran = pays.length && !toAsk ? endedOf(client, today).filter((t) => apart(endOf(t)!, today) <= RAN_OUT) : [];
  const worth = (t: BookTerm) => monthOfPay(t, ran.includes(t) ? endOf(t)! : today);
  let base: BookTerm | undefined = [...pays, ...ran].sort((a, b) => worth(b) - worth(a))[0] ?? over() ?? l.pays[0];
  let again: BookTerm | undefined;
  // What is agreed after it already. A renewal nobody has started, or that was told a moment ago, is the one they mean.
  for (let k = 0; base && k < client.terms.length; k++) {
    const n = firm.find((x) => takesOver(x, base!.id));
    if (!n) break;
    const long = n.start && n.until ? apart(n.start, n.until) / 2 : 31;
    if (n.start && (n.start > today || (n.told && apart(n.told, today) < Math.min(31, long)))) {
      again = n;
      break;
    }
    base = n;
  }
  if (base && !again && base.told && apart(base.told, today) < Math.min(31, base.start && base.until ? apart(base.start, base.until) / 2 : 31)) {
    const was = client.terms.find((x) => x.id === base!.replaces);
    // After a one-time project there was no pay to go on from: what was told a moment ago is still the one they mean.
    if (was || !base.replaces) [again, base] = [base, was];
  }
  const lastOf = (t: BookTerm) => lockEnd(t, today) ?? stopOf(t) ?? t.until ?? null;
  const ends = base && lastOf(base);
  const also = !ends
    ? []
    : firm
        .filter((t) => t !== base && !t.left && lastOf(t) === ends)
        .flatMap((t) => {
          const by = firm.find((x) => takesOver(x, t.id));
          return !by ? [{ base: t }] : again && by !== again && by.told && by.told === again.told ? [{ base: t, again: by }] : [];
        });
  const month = `${monthOf(today)}-01`;
  const next = () => (base && cyclesOf(base, monthOf(today), plusMonths(monthOf(today), 14)).find((c) => c.start >= today)?.start) ?? (l.over ? month : today);
  const out = (from: string): Renewal => ({ client, base, from, next, also, ...(again ? { again } : {}) });
  if (again?.start) return out(again.start);
  if (!base) {
    const last = l.projects.length ? l.projects.map((p) => p.until ?? today).sort().pop()! : l.over;
    const after = last ? plusDays(last, 1) : today;
    return out(monthOf(after) < monthOf(today) ? month : after);
  }
  const lock = lockEnd(base, today);
  if (lock) return out(plusDays(lock, 1));
  const end = stopOf(base) ?? base.until;
  if (!end) return out(next());
  const from = plusDays(end, 1);
  const done = months !== null && plusDays(sameDay(from, months), -1) < today;
  return out(done ? next() : from);
}
/** "They renewed" changes their main agreement. What else they pay goes on beside it, at its own price: the sheet says so before the tap. Null: nothing does. */
export function besideRenewal(r: Renewal, today: string): string | null {
  const day = r.from > today ? r.from : today;
  const main = [r.base?.id, r.again?.id];
  const goes = r.client.terms.filter((t) => {
    if (t.kind === "project" || t.unsigned || t.left || main.includes(t.id) || firstMonth(t) > monthOf(day)) return false;
    // Renewed with it, or it runs on by itself.
    if (r.also.some((a) => (a.again ?? a.base) === t)) return true;
    const [cut, stop] = [replacedFrom(r.client.terms, t), stopOf(t)];
    return !(cut && cut <= monthOf(day)) && !(stop && stop < day);
  });
  if (!goes.length) return null;
  return CLIENT.goesOn(goes.length === 1 ? termPay(goes[0], day).pays : `${dollars(goes.reduce((n, t) => n + monthOfPay(t, day), 0))} ${everyWord(1)}`);
}

/* ---------- what they pay, in words ---------- */

/** One agreement's pay: "$8,500" and "a month", "$250" and "an hour", "$15,000" and "one time". */
export function termPay(t: BookTerm, today: string): { amount: string; per: string; pays: string } {
  if (t.kind === "project") return { amount: dollars(t.cents), per: CLIENT.per.once, pays: CLIENT.once(t.cents) };
  const cents = priceOn(t, t.start && t.start > today ? t.start : today);
  // A share alone: in their own words, and what it comes to a month when that was said.
  if (!cents && t.share) return { amount: t.shareCents ? shareAbout(t.shareCents) : brief(t.share), per: t.shareCents ? everyWord(1) : "", pays: brief(t.share) };
  if (t.kind === "hourly") {
    const per = t.hoursPer === "day" ? CLIENT.per.day : CLIENT.per.hour;
    return { amount: rate(cents), per, pays: `${rate(cents)} ${per}` };
  }
  return { amount: dollars(cents), per: everyWord(t.every), pays: `${dollars(cents)} ${everyWord(t.every)}` };
}
/** What one agreement comes to a month on a day (a quarter's pay counts a third), in whole dollars like every month on the page. */
export const monthOfPay = (t: BookTerm, today: string): number => {
  const day = t.start && t.start > today ? t.start : today;
  return t.kind === "retainer" ? inDollars(priceOn(t, day) / Math.max(1, t.every ?? 1)) : payAt(t, day).cents;
};
/** What someone who is gone paid by the month on their last day, and the day that ended: an earlier one when only a project went on after it. */
export function lastPaid(c: SourceClient, over: string): { pays: BookTerm[]; day: string } {
  const firm = c.terms.filter((t) => t.kind !== "project");
  const on = (day: string) =>
    firm.filter((t) => {
      const [cut, stop] = [replacedFrom(c.terms, t), stopOf(t)];
      return !(t.start && t.start > day) && !(stop && stop < day) && !(cut && cut <= monthOf(day));
    });
  const then = on(over);
  if (then.length || !firm.length) return { pays: then, day: over };
  const day = firm.map((t) => stopOf(t) ?? "").sort().pop()!;
  const before = day ? on(day) : [];
  return before.length ? { pays: before, day } : { pays: firm.slice(-1), day: day || over };
}
/** Everything they pay, as one line under a name: "$8,500 a month", "$12,000 a month" for two, "$15,000 once". */
export function clientPay(l: Look, today: string): { cents: number; amount: string; per: string; pays: string } {
  const once = (l.projects.length ? l.projects : l.over ? l.client.terms.filter((t) => t.kind === "project") : []).reduce((n, t) => n + inDollars(t.cents), 0);
  const pays = l.pays.length ? l.pays : l.over ? lastPaid(l.client, l.over).pays : [];
  const cents = pays.reduce((n, t) => n + monthOfPay(t, today), 0);
  const and = l.projects.length && once ? `, ${CLIENT.once(once)}` : "";
  if (pays.length === 1) {
    const w = termPay(pays[0], today);
    return { cents, amount: w.amount, per: w.per, pays: `${w.pays}${and}` };
  }
  if (pays.length) return { cents, amount: dollars(cents), per: everyWord(1), pays: `${dollars(cents)} ${everyWord(1)}${and}` };
  return once ? { cents: once, amount: dollars(once), per: CLIENT.per.once, pays: CLIENT.once(once) } : { cents: 0, amount: "", per: "", pays: "" };
}

/* ---------- who a client is ---------- */

const ENDING = /[,\s]+(?:inc|incorporated|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|plc|pllc|gmbh|llp)\.?$/;
/** "Norwood Dental, LLC", "norwood dental" and "The Norwood Dental" are one name. Cut to its length first: a pattern never runs over a whole page of text. */
export const sameName = (name: string): string =>
  name
    .slice(0, 300)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[,\s]+/g, (m) => (m.includes(",") ? ", " : " "))
    .replace(ENDING, "")
    .replace(/^the\s+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
/** A company as it was named: by its name, its website, its page on Merlin. */
export interface Named {
  name: string;
  site?: string;
  company?: string;
}
/** The client on file for a company: its page on Merlin first, then its website, then its name when neither says otherwise. For many at once; `add` puts one more on the list. */
export function finder<C extends Named = SourceClient>(clients: readonly C[]): { (v: Named): C | undefined; add(c: C): void } {
  const [pages, sites, names] = [new Map<string, C>(), new Map<string, C>(), new Map<string, C[]>()];
  const add = (c: C) => {
    if (c.company && !pages.has(c.company)) pages.set(c.company, c);
    if (c.site && !sites.has(c.site)) sites.set(c.site, c);
    if (c.name === LOCKED) return;
    const k = sameName(c.name);
    names.get(k)?.push(c) ?? names.set(k, [c]);
  };
  clients.forEach(add);
  const other = (a: string | undefined, b: string | undefined) => !!a && !!b && a !== b;
  const find = (v: Named) => {
    const page = v.company ? pages.get(v.company) : undefined;
    if (page) return page;
    const site = v.site ? sites.get(v.site) : undefined;
    if (site && !other(site.company, v.company)) return site;
    return v.name === LOCKED ? undefined : names.get(sameName(v.name))?.find((c) => !other(c.company, v.company) && !other(c.site, v.site));
  };
  return Object.assign(find, { add });
}
export const findClient = (clients: readonly SourceClient[], v: Named): SourceClient | undefined => finder(clients)(v);

/* ---------- a proposal ---------- */

/** What was said about a proposal so far, as a form sends it. One whose month passed starts this month; one that was won, when it did. */
export function dealTerm(d: SourceDeal, today: string): TermInput {
  const start = d.noStart ? null : d.won ? d.start : dealMonths(d, today, []).start;
  // Its exact days move along with the month.
  const said = d.says && shiftInput(d.says, startsApart(d.says.start, start));
  const own: TermInput = { kind: d.once ? "project" : "retainer", ...(d.cents ? { amount: d.cents / 100 } : {}), ...(d.once || !start ? {} : { months: d.months ?? null, ...(d.months && d.then ? { then: d.then } : {}) }), ...said, ...d.term };
  if (own.until) delete own.months;
  // The month on the deal is the one that moves on.
  if (start && (typeof own.start !== "string" || own.start.slice(0, 7) !== start)) own.start = start;
  return own;
}
