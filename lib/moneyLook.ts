/**
 * One client on Money, read once: what runs now, until when, what they can still drop, and what they pay in words. The page
 * (lib/moneyPage.ts), each change (lib/moneyBook.ts) and the renewal helper (lib/moneyPlan.ts) all read a client through here,
 * so a card, a list and a form can't tell three stories. The months are lib/money.ts's own.
 *
 * Pure: no I/O and relative imports only, safe in the browser.
 */
import { committedTo, cyclesOf, monthOf, monthsApart, payAt, plusDays, plusMonths, renewsFor, sameDay, settled, type MoneyClient, type MoneyTerm } from "./money";
import type { BookTerm, SourceClient } from "./moneyTypes";
import { CLIENT, dollars, everyWord, rate } from "./moneyWords";

/** The months of a pause that a page can meet, as the engine takes them (MoneyTerm.off). An open one runs on past the twelve. */
export function pauseMonths(p: { from: string; to?: string }, today: string): string[] {
  const now = monthOf(today);
  const [first, last] = [plusMonths(now, -1), plusMonths(now, 24)];
  const from = p.from > first ? p.from : first;
  const to = p.to && p.to < last ? p.to : last;
  const n = monthsApart(from, to);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, k) => plusMonths(from, k));
}
/** The client as the engine counts it. Its name is its id, so what the engine says is found again. */
export function engineClient(c: Pick<SourceClient, "id" | "terms" | "leaving" | "paused">, today: string): MoneyClient {
  const off = c.paused ? pauseMonths(c.paused, today) : null;
  return { id: c.id, name: c.id, terms: off?.length ? c.terms.map((t) => ({ ...t, off: [...(t.off ?? []), ...off] })) : c.terms, ...(c.leaving ? { leaving: c.leaving } : {}) };
}

/** The month a later agreement takes over from this one, as the engine reads it. Null: none does. */
export function replacedFrom(terms: readonly MoneyTerm[], t: MoneyTerm): string | null {
  let first: string | null = null;
  for (const x of terms) {
    if (x.replaces !== t.id || x.id === t.id || x.unsigned) continue;
    const m = monthOf(x.start ?? x.next ?? "9999-12");
    if (!first || m < first) first = m;
  }
  return first;
}
/** The day an agreement ends by itself: a project's, or a contract that says it ends. Null: it runs on. */
export const endOf = (t: MoneyTerm): string | null => (t.kind === "project" || t.then === "ends" ? (t.until ?? null) : null);
/** The last day of work under it: its own end, or the day the client left it. Null: it runs on. */
export const stopOf = (t: MoneyTerm): string | null => {
  const end = endOf(t);
  return t.left && (!end || t.left < end) ? t.left : end;
};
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
/** What a cycle pays on a day: the price of that day, or the one before it while a month is agreed as off ($0). */
export function priceOn(t: MoneyTerm, day: string): number {
  let cents = t.cents;
  for (const s of [...(t.steps ?? [])].sort((a, b) => a.from.localeCompare(b.from))) if (s.from <= day && s.cents > 0) cents = s.cents;
  return cents;
}

/** The next thing the client can still drop. `at`: "end" of the locked time (or of a renewed one), "month" by month, or "early", by a way out inside it. */
export interface OptOut {
  term: BookTerm;
  by: string;
  from: string;
  at: "end" | "month" | "early";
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
  /** Off this month. */
  paused: boolean;
}
export function lookAt(on: SourceClient, today: string): Look {
  const c = asLeft(on);
  const now = monthOf(today);
  const live = c.terms.filter((t) => {
    const cut = replacedFrom(c.terms, t);
    const stop = stopOf(t);
    return !(cut && cut <= now) && !(stop && stop < today);
  });
  const startMonth = (t: BookTerm) => monthOf(t.start ?? "0000-01-01");
  const steady = live.filter((t) => t.kind !== "project");
  const running = steady.filter((t) => startMonth(t) <= now);
  // One to come that takes the place of one running now is a change of terms, not a second agreement.
  const ahead = !running.length && steady.length > 0;
  const by = (a: BookTerm, b: BookTerm) => payAt(b, today).cents - payAt(a, today).cents;
  const pays = (ahead ? steady : running).sort(by);
  const left = c.leaving && c.leaving < today ? c.leaving : null;
  const ends = live.length || !c.terms.length ? null : (c.terms.map((t) => stopOf(t) ?? "").sort().pop() || today);
  return {
    client: c,
    e: engineClient(c, today),
    live,
    pays,
    projects: live.filter((t) => t.kind === "project"),
    over: left ?? ends,
    ahead,
    unsigned: live.length > 0 && live.every((t) => t.unsigned),
    paused: !!c.paused && c.paused.from <= now && (!c.paused.to || c.paused.to >= now),
  };
}

/** What the client can drop next, and which agreement it is part of. The same day lib/money.ts nextOptOut gives. */
export function optOutOf(l: Look, today: string): OptOut | null {
  if (l.client.leaving) return null;
  const now = monthOf(today);
  let best: OptOut | null = null;
  for (const t of l.e.terms) {
    if (t.unsigned || t.left || t.kind === "project") continue;
    const cut = replacedFrom(l.e.terms, t);
    for (const c of cyclesOf(t, now, plusMonths(now, 24))) {
      if (settled(c, today) || (cut && monthOf(c.start) >= cut)) continue;
      if (best && (c.optOut! > best.by || (c.optOut === best.by && c.start >= best.from))) continue;
      best = { term: l.client.terms.find((x) => x.id === t.id)!, by: c.optOut!, from: c.start, at: whereIn(t, c.start) };
    }
  }
  return best;
}
function whereIn(t: MoneyTerm, start: string): OptOut["at"] {
  if (!t.until) return "month";
  if (start <= t.until) return "early";
  const after = plusDays(t.until, 1);
  if (t.then === "renews") return monthsApart(monthOf(after), monthOf(start)) % renewsFor(t) === 0 ? "end" : "early";
  return start === after ? "end" : "month";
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
      if (c.start <= today || c.start > to || !c.optOut || !(today > c.optOut) || (cut && monthOf(c.start) >= cut)) continue;
      if (!by || c.optOut > by) by = c.optOut;
    }
  }
  const told = by ? (committedDay(staying, by) ?? by) : null;
  return told && by && told >= today && told < now.day ? [{ day: told, by }, now] : [now];
}
/** The day a new term would start: the day after the locked time, or the next month of theirs that has not begun. Over for a while: this month. */
export function nextStart(l: Look, today: string): string {
  const t = l.pays[0];
  if (!t) {
    const after = l.projects.length ? plusDays(l.projects.map((p) => p.until ?? today).sort().pop()!, 1) : l.over ? plusDays(l.over, 1) : today;
    return monthOf(after) < monthOf(today) ? `${monthOf(today)}-01` : after;
  }
  const lock = lockEnd(t, today);
  if (lock) return plusDays(lock, 1);
  const now = monthOf(today);
  return cyclesOf(t, now, plusMonths(now, 14)).find((c) => c.start >= today)?.start ?? today;
}

/* ---------- what they pay, in words ---------- */

/** One agreement's pay: "$8,500" and "a month", "$250" and "an hour", "$15,000" and "one time". */
export function termPay(t: BookTerm, today: string): { amount: string; per: string; pays: string } {
  if (t.kind === "project") return { amount: dollars(t.cents), per: CLIENT.per.once, pays: CLIENT.once(t.cents) };
  if (t.kind === "hourly") return { amount: rate(t.cents), per: CLIENT.per.hour, pays: `${rate(t.cents)} ${CLIENT.per.hour}` };
  const cents = priceOn(t, t.start && t.start > today ? t.start : today);
  return { amount: dollars(cents), per: everyWord(t.every), pays: `${dollars(cents)} ${everyWord(t.every)}` };
}
/** What one agreement comes to a month on a day (a quarter's pay counts a third). */
export const monthOfPay = (t: BookTerm, today: string): number => {
  const day = t.start && t.start > today ? t.start : today;
  return t.kind === "retainer" ? Math.round(priceOn(t, day) / Math.max(1, t.every ?? 1)) : payAt(t, day).cents;
};
/** Everything they pay, as one line under a name: "$8,500 a month", "$12,000 a month" for two, "$15,000 once". */
export function clientPay(l: Look, today: string): { cents: number; amount: string; per: string; pays: string } {
  const once = (l.projects.length ? l.projects : l.over ? l.client.terms.filter((t) => t.kind === "project") : []).reduce((n, t) => n + t.cents, 0);
  const pays = l.pays.length ? l.pays : l.over ? l.client.terms.filter((t) => t.kind !== "project").slice(-1) : [];
  const cents = pays.reduce((n, t) => n + monthOfPay(t, today), 0);
  const and = l.projects.length && once ? `, ${CLIENT.once(once)}` : "";
  if (pays.length === 1) {
    const w = termPay(pays[0], today);
    return { cents, amount: w.amount, per: w.per, pays: `${w.pays}${and}` };
  }
  if (pays.length) return { cents, amount: dollars(cents), per: everyWord(1), pays: `${dollars(cents)} ${everyWord(1)}${and}` };
  return once ? { cents: once, amount: dollars(once), per: CLIENT.per.once, pays: CLIENT.once(once) } : { cents: 0, amount: "", per: "", pays: "" };
}
