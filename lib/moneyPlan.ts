/**
 * "What will you ask for?": the renewal helper's three choices, what each comes to, and the facts its note is written from.
 * After a project it is one choice, a retainer or a new project, at a price the member types.
 *
 * Nothing is sent, and nothing here is saved. The page can show the choices from this very code; the server adds the note's
 * words in the member's own voice, and with the note written its card has done its work (lib/moneyStore.ts).
 *
 * Pure: no I/O and relative imports only, safe in the browser.
 */
import { monthHours, monthOf, monthsApart, plusDays, renewsFor } from "./money";
import { endOf, lockEnd, lockOf, lookAt, priceOn, renewalOf } from "./moneyLook";
import { hoursIn, monthsIn, priceIn } from "./moneyTyped";
import type { BookTerm, MoneyAnswer, MoneyOp, MoneySource, PayKind, PlanChoice, RenewalPlan } from "./moneyTypes";
import { ASK, CLIENT, MONEY_LIMITS, NO, OFFER, PLAN, PLAN_FACTS, dollars, everyWord, planLine, rate, type PlanNoteFacts } from "./moneyWords";

type Field = Extract<MoneyAnswer, { ok: false }>["field"];
export type PlanDone = { ok: true; plan: RenewalPlan; note: PlanNoteFacts | null } | { ok: false; say: string; field?: Field };

/** A raise to start from: 10%, in whole dollars. */
const RAISE = 1.1;
const whole = (cents: number) => Math.round(cents / 100) * 100;
/** The one that ran the longest. */
const lastOf = (terms: readonly BookTerm[]) => [...terms].sort((a, b) => (a.until ?? "9999").localeCompare(b.until ?? "9999")).pop();

/** How long to ask for, until the member says: as long as the present term, from 3 months to 2 years, or else 6 months. */
function usual(t: BookTerm): number {
  if (!t.until) return 6;
  const n = t.then === "renews" ? renewsFor(t) : t.start ? monthsApart(monthOf(t.start), monthOf(plusDays(t.until, 1))) : 0;
  return n >= 3 && n <= 24 ? n : 6;
}
/** What the first agreement on file paid, for "You started at": one of the same kind and billing, so the two can be compared. */
function firstPrice(terms: readonly BookTerm[], t: BookTerm): number | null {
  const day = (x: BookTerm) => x.start ?? x.next ?? "";
  const like = terms.filter((x) => x.kind === t.kind && (x.every ?? 1) === (t.every ?? 1) && !x.unsigned && day(x));
  return like.sort((a, b) => day(a).localeCompare(day(b)))[0]?.cents ?? null;
}

export function renewalPlan(source: MoneySource, op: Extract<MoneyOp, { op: "renewalPlan" }>): PlanDone {
  const { today } = source;
  const no = (say: string, field?: Field): PlanDone => ({ ok: false, say, ...(field ? { field } : {}) });
  const c = source.clients.find((x) => x.id === op.client);
  if (!c) return no(NO.client);
  if (!c.terms.length) return no(NO.noPay(c.name));
  if (op.choice !== undefined && !Object.hasOwn(PLAN, op.choice)) return no(NO.op);

  /* What was typed. */
  const typed = (v: unknown) => v !== undefined && v !== null && v !== "";
  const months = typed(op.months) ? monthsIn(op.months) : null;
  if (typed(op.months) && !months) return no(NO.months, "months");
  if (months && months > MONEY_LIMITS.months) return no(NO.monthsLong, "months");
  const hoursNow = typed(op.hours) ? hoursIn(op.hours) : null;
  if (typed(op.hours) && !hoursNow) return no(NO.hours, "hours");
  if (hoursNow && hoursNow > MONEY_LIMITS.hours) return no(NO.tooManyHours, "hours");

  const l = lookAt(c, today);
  // What is asked for comes after all that is agreed: a renewal on file is what the next one goes on from.
  const g = renewalOf(c, today, null, true);
  const base = g.again ?? g.base;
  const lock = base ? lockOf(g.client.terms, base, base.start && base.start > today ? base.start : today) : null;
  const from = g.again && lock ? plusDays(lock.end, 1) : monthOf(g.from) < monthOf(today) ? g.next() : g.from;

  /** What was typed as the price, for the way they will pay. */
  const priced = (kind: PayKind, each = 1) => (typed(op.amount) ? priceIn(op.amount, { kind, every: each, name: c.name }) : { cents: 0 });

  /* After a project: one offer, at a price only the member knows. */
  if (!base || !base.cents) {
    const t = lastOf(l.projects.length ? l.projects : c.terms)!;
    const ask = t.want === "project" ? "project" : "retainer";
    const said = priced(ask);
    if (typeof said === "string") return no(said, "amount");
    const price = said.cents || null;
    // "Ongoing" is one of the answers: a retainer that runs on.
    const long = op.months === null ? null : (months ?? 6);
    const amount = price ? dollars(price) : null;
    const plan: RenewalPlan = {
      client: c.id,
      title: OFFER.title,
      ask: ask === "project" ? ASK.projectPrice : ASK.retainerPrice,
      choices: [{ id: "same", title: OFFER[ask], line: ask === "project" ? OFFER.once : OFFER.months(long), cents: price, amount, on: true }],
      needsHours: false,
      // A project's one price is what was just typed: there is nothing to add up.
      facts: price && ask === "retainer" ? [{ label: PLAN_FACTS.yes, value: OFFER.comesTo(price, long), good: true }] : [],
      months: long,
      note: null,
    };
    const pays = !amount ? null : ask === "project" ? amount : `${amount} ${everyWord(1)}`;
    return { ok: true, plan, note: op.choice ? { ask, months: long, pays, now: null, ends: t.until ?? null, from, moreHours: null, today } : null };
  }

  /* A new term of what they pay by the month, or by the hour. A raise agreed already is not asked for twice. */
  const t = lock?.term ?? base;
  const hourly = t.kind === "hourly";
  const every = t.every ?? 1;
  const said = priced(hourly ? "hourly" : "retainer", every);
  if (typeof said === "string") return no(said, "amount");
  const price = said.cents || null;
  const long = months ?? usual(t);
  const running = l.pays[0] ?? t;
  const [now, next] = [priceOn(running, running.start && running.start > today ? running.start : today), priceOn(t, from)];
  const hours = hoursNow ?? (t.hoursPer === "job" || !t.hours ? null : monthHours(t.hours, t.hoursPer));
  // A quarter more of them, in fives: 34 hours a month is 10 more.
  const more = hours ? Math.max(5, Math.round(hours / 20) * 5) : 10;
  const picked: PlanChoice = op.choice ?? (months ? "same" : "raise");
  /** The price itself: of an hour, or of what they pay each time. */
  const priceOf = (id: PlanChoice): number | null => {
    if (price && op.choice === id) return price;
    if (id === "raise") return whole(next * RAISE);
    // The same pay for each hour, so more of them pay more.
    return id === "same" || hourly ? next : hours ? whole((next * (hours + more)) / hours) : null;
  };
  /** As the page shows it. By the hour: what a usual month comes to. */
  const show = (cents: number) => `${dollars(cents)}${hourly || every === 1 ? "" : ` ${everyWord(every)}`}`;
  const usually = (id: PlanChoice, n: number) => (hourly ? Math.round(n * ((hours ?? 0) + (id === "hours" ? more : 0))) : n);
  const choices: RenewalPlan["choices"] = (t.hoursPer === "day" ? (["same", "raise"] as const) : (["same", "raise", "hours"] as const)).map((id) => {
    const p = priceOf(id);
    const cents = p === null ? null : usually(id, p);
    const up = id === "raise" && p ? Math.round((p / next - 1) * 100) : 0;
    return { id, title: PLAN[id], line: id === "hours" ? planLine(id, more) : up > 0 ? planLine("raise", up) : planLine("same", long), cents, amount: cents === null ? null : show(cents), on: id === picked };
  });
  const on = choices.find((x) => x.on)!;
  const first = firstPrice(c.terms, t);
  const plan: RenewalPlan = {
    client: c.id,
    title: ASK.plan,
    ask: null,
    choices,
    needsHours: !hours && t.hoursPer !== "day",
    facts: [
      ...(first !== null && first !== now ? [{ label: PLAN_FACTS.started, value: show(usually("same", first)) }] : []),
      { label: l.pays.length > 1 ? PLAN_FACTS.one : PLAN_FACTS.now, value: show(usually("same", now)) },
      ...(on.amount ? [{ label: PLAN_FACTS.yes, value: on.amount, good: true as const }] : []),
    ],
    months: long,
    note: null,
  };
  if (!op.choice) return { ok: true, plan, note: null };
  const p = priceOf(op.choice);
  if (p === null) return no(NO.hours, "hours");
  const each = (cents: number) => (hourly ? `${rate(cents)} ${t.hoursPer === "day" ? CLIENT.per.day : CLIENT.per.hour}` : `${dollars(cents)} ${everyWord(every)}`);
  return {
    ok: true,
    plan,
    note: {
      ask: op.choice,
      months: long,
      pays: hourly && op.choice === "hours" ? `${dollars(on.cents!)} ${everyWord(1)}` : each(p),
      now: op.choice === "raise" && p > next ? each(next) : null,
      ends: lock?.end ?? lockEnd(t, today) ?? endOf(t),
      from,
      moreHours: op.choice === "hours" ? more : null,
      today,
    },
  };
}
