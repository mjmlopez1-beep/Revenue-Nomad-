/**
 * Money's page, worked out from what is on file: moneyPage(source) is everything the screens print (lib/moneyTypes.ts MoneyPage).
 *
 *   the sums   lib/money.ts, untouched: committed, renewals, proposals, best case, projects beside them
 *   a client   lib/moneyLook.ts: what runs now, until when, what they can still drop
 *   the words  lib/moneyWords.ts
 *   here       which fact leads, which three moves come first, what is left out and says so
 *
 * The same code answers GET /api/money and runs in the browser, so a save shows at once and a preview ("After they leave") is
 * the real page of a changed source. Nothing in it reads a clock: `source.today` is the member's own day.
 *
 * Pure: no I/O and relative imports only.
 */
import { asksFirst, cellOf, rowOf as heardRow } from "./moneyHeard";
import { sameClient } from "./moneySow/same";
import { clientMonths, cyclesOf, dealMonths, dealsOnTop, earnedOf, goalFor, growthThisYear, headOf, inDollars, monthOf, monthsApart, moneyView, oddDollars, paymentsOf, plusDays, plusMonths, quartersOf, replacedFrom, settled, takesOver, type ClientMonth, type GoalStep, type MoneyInput, type MoneyRow } from "./money";
import { BACK_MONTHS, besideRenewal, clientPay, committedDay, dealTerm, endOf, endedOf, engineClient, finder, lastDaysOf, lastPaid, lockOf, lookAt, monthOfPay, optOutOf, pauseNext, pauseNow, pauseOn, paysThen, priceOn, renewalOf, slipOf, termPay, type Look, type OptOut } from "./moneyLook";
import type { BookTerm, ClientView, DealView, EarnedRow, EarnedYear, Face, GoalView, MonthView, MoneyPage, MoneySource, MoveView, RowView, SourceClient, SourceDeal, SowDraft, Suggestion, TermInput, TermView } from "./moneyTypes";
import {
  BUILD,
  ADD_PRICE,
  ADD_START,
  AFTER_WORDS,
  BUTTON,
  CLIENT,
  DRAFT,
  FORM,
  payLine,
  FORM_MORE,
  GOAL,
  MOVE,
  PICK,
  ROW,
  START,
  TILE,
  WANT_WORDS,
  change,
  cutWords,
  dayFull,
  dayGone,
  dayLong,
  daysBetween,
  dollars,
  earlyWords,
  everyWord,
  firstWords,
  gapWords,
  goalCard,
  headWords,
  hoursOf,
  hoursWord,
  leftOutWords,
  leftWords,
  monthLong,
  monthShort,
  monthWord,
  monthsWord,
  moreWords,
  needPayWords,
  noticeWords,
  paymentWords,
  rate,
  shareWords,
  shortNames,
  uncountedWords,
  type GapFacts,
} from "./moneyWords";

/** Cards on Money before "See them". */
const FIRST = 3;
/** Something due within this many days is brown. */
const SOON = 14;
/** How far ahead a client's end is talked about, and how long after it Money still asks about it. An end that came while they were on the list is asked about for longer: the member may have been away. */
const AHEAD = 90;
const AFTER = 90;
const AWAY = 400;
/** Up to this many opt-outs in one month are a card each. More of them are one card. */
const APART = 3;

const sum = <T>(list: readonly T[], of: (v: T) => number) => list.reduce((n, v) => n + of(v), 0);

/** The months that miss the goal, in the best case: by how much, and how they lie. Null: none does. */
function gapOf(months: readonly Pick<MonthView, "month" | "goal" | "best">[], odd: number): GapFacts | null {
  const short = months.map((m, i) => ({ i, month: m.month, by: m.goal === null || m.goal - m.best <= odd ? 0 : m.goal - m.best })).filter((m) => m.by > 0);
  if (!short.length) return null;
  const [first, last] = [short[0], short[short.length - 1]];
  const by = Math.max(...short.map((m) => m.by));
  return { month: first.month, last: last.month, by, upTo: short.some((m) => by - m.by > odd), n: short.length, whole: last.i - first.i + 1 === short.length, end: last.i === months.length - 1 };
}

/** A round step for amounts of this size: $20,000 is between $15,000 and $25,000. */
const stepOf = (cents: number) => (cents < 5_000_000 ? 500_000 : cents < 10_000_000 ? 1_000_000 : cents < 25_000_000 ? 2_500_000 : 5_000_000);
function goalView(steps: GoalStep[], months: MonthView[], gap: GapFacts | null, today: string): GoalView {
  const now = monthOf(today);
  const sorted = [...steps].sort((a, b) => a.from.localeCompare(b.from));
  const running = goalFor(sorted, now);
  const next = running === null ? sorted.find((s) => s.from > now) : undefined;
  const cents = running ?? next?.cents ?? null;
  const committed = months[0].committed;
  const step = stepOf(committed);
  const least = Math.max(1, Math.ceil((committed * 1.1) / step));
  const first = Number(today.slice(8, 10)) <= 15 ? now : plusMonths(now, 1);
  // The next calendar quarter that is two months away or more.
  let quarter = plusMonths(first, 2);
  while ((Number(quarter.slice(5, 7)) - 1) % 3) quarter = plusMonths(quarter, 1);
  return {
    cents,
    words: cents === null ? null : `${GOAL.amount(cents)}${next ? ` from ${monthWord(next.from, today)}` : ""}`,
    steps: sorted,
    gap: gap && { month: gap.month, by: gap.by, upTo: gap.upTo, words: gapWords(gap, today), card: goalCard(gap, today) },
    committed,
    ideas: [0, 1, 2].map((k) => ({ cents: (least + k) * step, words: dollars((least + k) * step) })),
    starts: [first, quarter].map((month) => ({ month, words: monthWord(month, today) })),
  };
}

/* ---------- one client ---------- */

/** One day to tap for a last day, with why it is one. */
const lastDay = (day: string, why: string, today: string): ClientView["lastDays"][number] => ({ day, words: dayGone(day, today), why });

interface Seen {
  /** As it is on file: `l.client` is the same as it counts today. */
  on: SourceClient;
  l: Look;
  face: Face;
  opt: OptOut | null;
  /** The last day their pay is committed to. */
  to: string | null;
  row: MoneyRow;
  /** The end of the locked time running now, for the agreement that pays most. */
  lock: string | null;
  /** What the proposals to them would add. */
  offered: number;
  /** What is not counted while an agreement of theirs has waited too long for a signature. */
  short: number;
}

function clientView(s: Seen, moves: MoveView[], today: string): ClientView {
  const { l, opt, to, lock } = s;
  const c = l.client;
  const now = monthOf(today);
  const pause = pauseNow(c.pauses, now);
  const day = (d: string) => ({ day: d, words: dayGone(d, today) });
  const pay = clientPay(l, today);
  const t = l.pays[0];
  const p = l.projects[0] ?? (l.over ? c.terms.find((x) => x.kind === "project") : undefined);
  const committed = sum(s.row.cells, (x) => x.committed);
  const sign = s.offered + sum(s.row.cells, (x) => x.signs ?? 0);
  const best = committed + s.offered + sum(s.row.cells, (x) => x.forecast);
  const once = sum(s.row.cells, (x) => x.once);
  const starts = l.ahead && t ? (t.start ?? t.next ?? today) : null;

  const line = !c.terms.length
    ? CLIENT.noPay
    : l.over
      ? c.leaving
        ? CLIENT.lastDay(l.over, today)
        : p && !c.terms.some((x) => x.kind !== "project")
          ? CLIENT.project(l.over, today)
          : CLIENT.ended(l.over, today)
      : c.leaving
        ? CLIENT.lastDay(c.leaving, today)
        : l.unsigned
          ? CLIENT.unsigned
          : l.paused
            ? MOVE.onPause(pause!.to ?? null, today)
            : starts
              ? CLIENT.starts(starts, today)
              : t
                ? to
                  ? CLIENT.committedTo(to, today, to === lock)
                  : lock
                    ? CLIENT.lockedTo(lock, today)
                    : CLIENT.monthly
                : p?.until
                  ? CLIENT.project(p.until, today)
                  : CLIENT.monthly;

  // A project beside it is said under "Pays you", with its end: this line is about what they pay by the month.
  const words = !t || !t.cents ? pay.pays : t.kind === "hourly" && l.pays.length === 1 ? CLIENT.hourlyOf(priceOn(t, starts ?? today), t) : `${pay.amount} ${pay.per}`;
  const sub = !c.terms.length
    ? CLIENT.noPay
    : l.over
      ? CLIENT.sub.ended(pay.pays, lastPaid(c, l.over).day, today)
      : !t
        ? p?.until
          ? CLIENT.sub.project(dollars(sum(l.projects, (x) => x.cents)), p.until, today)
          : pay.pays
        : c.leaving
          ? CLIENT.sub.leaving(words)
          : starts
            ? CLIENT.sub.starts(words, starts, today)
            : l.unsigned
              ? CLIENT.sub.unsigned(words)
              : lock
                ? CLIENT.sub.locked(words, lock, today)
                : CLIENT.sub.monthly(words);

  const F = CLIENT.facts;
  const facts: ClientView["facts"] = [];
  const add = (label: string, value: string | null | undefined) => value && facts.push({ label, value });
  // Work that ended by its own terms before the last day they gave: it ended then.
  const last = c.leaving ? (l.over ?? c.leaving) : null;
  // Left on a day still ahead, and back later on another agreement: that day is theirs until then.
  const stops = last ?? (t?.left && t.left >= today ? t.left : undefined);
  if (stops) add(F.lastDay, dayGone(stops, today));
  const off = l.over ? undefined : (pauseOn(c.pauses, now) ?? pauseNext(c.pauses, now));
  if (off) add(F.paused, CLIENT.pausedValue(off.from, off.to ?? null, today));
  if (t && !l.over) {
    if (starts) add(F.starts, dayLong(starts, today));
    // The line over it says the locked time already: only another day is news.
    if (to && to !== lock && !stops) add(F.committedTo, dayLong(to, today));
    if (opt) add(F.optOut, dayLong(opt.by, today));
    const over = replacedFrom(c.terms, t);
    // The agreement that has the last word when the locked time ends: a renewal on file, or this one.
    const at = lockOf(c.terms, t, today)?.term ?? t;
    if (!stops && lock && (!over || at !== t)) {
      if (at.then === "ends") add(F.ends, dayLong(lock, today));
      else if (at.then === "renews") add(F.renews(renewMonths(at)), dayLong(plusDays(lock, 1), today));
      else add(F.thenMonthly, dayLong(byMonth(at), today));
      if (t.early !== undefined) add(F.early, earlyWords(t, today));
    }
    // The next price that was agreed, in this agreement or in the one after it. The same pay in a new term is no new price.
    const n = over && over > now ? c.terms.find((x) => takesOver(x, t.id) && !x.unsigned && monthOf(x.start ?? x.next ?? "9999-12") === over) : undefined;
    const price = [...(t.steps ?? []).filter((x) => !over || monthOf(x.from) < over).map((x) => ({ in: t, from: x.from })), ...(n ? [{ in: n, from: n.start ?? n.next! }, ...(n.steps ?? []).map((x) => ({ in: n, from: x.from }))] : [])]
      .filter((x) => x.from > today)
      .sort((a, b) => a.from.localeCompare(b.from))
      .map((x) => ({ from: x.from, pays: termPay(x.in, x.from).pays }))
      .find((x) => x.pays !== termPay(t, today).pays);
    if (price) add(F.newPrice(monthOf(price.from), today), price.pays);
    if (t.kind === "hourly") {
      add(t.hoursPer === "day" ? F.days : t.hoursAre ? F.most : F.hours, hoursFact(t));
      if (t.minHours) add(F.minHours, t.hoursPer ? hoursOf({ hoursPer: t.hoursPer }, t.minHours) : F.aMonth(t.minHours));
    }
    if (t.first && (t.first.full ?? t.start ?? "") >= today) add(F.first, firstWords(t.first, today));
    if (t.cut !== undefined) add(F.cut, cutWords(t.cut));
  }
  // Of a project alone the line under the name says it.
  if (!l.over && t) for (const x of l.projects) if (x.until) add(F.projectEnds, dayLong(x.until, today));
  const coming = l.over ? [] : l.projects.filter((x) => x.payments && !x.unsigned).flatMap(paymentsOf).filter((p) => p.on >= today).sort((a, b) => a.on.localeCompare(b.on));
  if (coming.length) add(F.nextPay, paymentWords(coming[0], today));
  // Beside what they pay now: the agreement that "They signed" is about.
  if (!l.unsigned)
    for (const w of l.waits) {
      const p = termPay(w, today);
      const pays = p.per === everyWord(1) ? p.amount : p.pays;
      add(F.waits, w.start && w.start > today ? CLIENT.sub.starts(pays, w.start, today) : pays);
    }
  // Said once, also when the agreement and the renewal after it both have it.
  for (const share of new Set(l.live.map((x) => x.share && shareWords(x)))) if (share) add(FORM.share, share);
  for (const note of new Set(l.live.map((x) => x.note))) if (note) add(FORM.note, note);

  const mine = moves.find((m) => m.client === c.id && !["still", "back", "won", "unsigned", "real"].includes(m.kind));
  const button = mine?.buttons[0];
  const fresh = c.terms.find((x) => x.fresh && x.deal);
  const quiet = l.over || c.leaving || !c.terms.length;
  const next: ClientView["next"] = fresh
    ? { label: BUTTON.looksRight, act: "looksRight" }
    : quiet
      ? null
      : l.waits.length
        ? { label: BUTTON.signed, act: "signed" }
        : button
          ? { label: button.label, act: button.act, ...(button.months ? { months: button.months } : {}) }
          : t
            ? lock || starts
              ? { label: BUTTON.plan, act: "plan" }
              : { label: BUTTON.ask(6), act: "plan", months: 6 }
            : p && p.want !== "nothing"
              ? { label: p.want === "project" ? BUTTON.nextProject : BUTTON.retainer, act: "retainer" }
              : null;
  const instead = paysThen(c, { id: "", kind: "retainer" }, today);
  // For the six months the sheet opens with.
  const renewal = renewalOf(c, today, 6);

  const T = CLIENT.type;
  return {
    id: c.id,
    face: s.face,
    from: c.from,
    pay: c.terms.length > 0,
    over: !!l.over,
    cents: pay.cents,
    type: !c.terms.length ? T.none : t && !t.cents ? T.share : t ? (l.pays.every((x) => x.kind === "hourly") ? T.hourly : lock || starts ? T.retainer : T.monthly) : p ? T.project : T.retainer,
    amount: pay.amount,
    per: pay.per,
    pays: pay.pays,
    line,
    sub,
    title: !c.terms.length ? CLIENT.addPay(c.name) : !l.over ? CLIENT.title(committed, best, once, sign) : CLIENT.gone(c.name, c.leaving ? "left" : c.terms.some((x) => x.kind !== "project") ? "ended" : "project"),
    committed,
    best,
    once,
    facts,
    committedTo: l.over || !to ? null : day(to),
    optOut: l.over || !opt ? null : day(opt.by),
    next,
    lastDays: l.over ? [lastDay(l.over, CLIENT.onFile, today)] : lastDaysOf(l, today).map((d) => lastDay(d.day, d.by ? CLIENT.toldBy(d.by, today) : CLIENT.toldToday, today)),
    renewsFrom: day(renewal.from),
    renewsBeside: besideRenewal(renewal, today),
    renewsTerm: (renewal.again ?? renewal.base)?.id ?? null,
    leaving: last ? day(last) : null,
    paused: pause ? { from: pause.from, to: pause.to ?? null, words: CLIENT.paused(pause.from, pause.to ?? null, today) } : null,
    replaces: instead ? { words: CLIENT.replaces(instead) } : null,
    deal: fresh?.deal ?? null,
    terms: c.terms.map((x) => termView(x, !l.live.includes(x), today)),
  };
}
/** The first day they pay for by the month after a locked time: the same day of the month as ever, once what is paid for by then is over. */
const byMonth = (t: BookTerm): string => cyclesOf(t, monthOf(t.until!), plusMonths(monthOf(t.until!), 13)).find((c) => c.at !== "early")?.start ?? plusDays(t.until!, 1);
const renewMonths = (t: BookTerm) => {
  if (t.renewMonths) return t.renewMonths;
  return t.start && t.until ? Math.max(1, monthsApart(monthOf(t.start), monthOf(plusDays(t.until, 1)))) : 12;
};

const hoursFact = (t: BookTerm): string => (t.hours === undefined ? PICK.notKnown : t.hoursPer ? hoursOf({ hoursPer: t.hoursPer }, t.hours) : CLIENT.facts.aMonth(t.hours));
/** All they pay by the month runs with no end day, so there is nothing to renew. */
const rolls = (l: Look, today: string): boolean => ((on) => on.length > 0 && on.every((t) => !t.until || (t.until < today && t.then !== "renews")))(l.live.filter((t) => t.kind !== "project"));
/** A month's first day is its month in a form ("2027-04"), any other day is itself. */
const asForm = (day: string) => (day.endsWith("-01") ? monthOf(day) : day);
export function termView(t: BookTerm, past: boolean, today: string): TermView {
  const rows: TermView["rows"] = [];
  const add = (field: TermView["rows"][number]["field"], value: string, label = FORM[field]) => rows.push({ field, label, value });
  const unsure = (f: "notice" | "early" | "next") => t.unsure?.includes(f);
  const paid = payLine(t, termPay(t, t.start && t.start > today ? t.start : today).pays);
  add("amount", paid.value, paid.label);
  if (t.kind === "hourly") {
    if (t.hoursPer || t.hoursAre || t.hours === undefined) add("hours", t.hours === undefined ? PICK.notKnown : hoursOf(t), t.hoursPer === "day" ? FORM_MORE.days : FORM_MORE.hours);
    else add("hours", hoursWord(t.hours));
    add("minHours", t.minHours ? hoursWord(t.minHours) : CLIENT.none);
  }
  if (t.start) add("start", dayFull(t.start));
  if (t.first) add("first", firstWords(t.first, today));
  if (t.payments) for (const p of paymentsOf(t)) add("payments", paymentWords(p, today));
  if (t.kind === "project") add("until", t.until ? dayFull(t.until) : CLIENT.none, FORM_MORE.projectEnds);
  else {
    // Left before it was over: the day it stopped is what it ran to.
    if (t.left) add("until", dayFull(t.left), CLIENT.facts.lastDay);
    else add("until", t.until ? dayFull(t.until) : PICK.monthToMonth);
    if (t.until) {
      add("then", AFTER_WORDS[t.then ?? "monthly"]);
      if (t.then === "renews") add("renewMonths", monthsWord(renewMonths(t)));
      add("early", earlyWords(t, today));
    }
    if (t.then !== "ends") add("notice", noticeWords(t));
    if (!t.until && t.next && !unsure("next") && !t.left) add("next", dayLong(t.next, today));
    for (const s of [...(t.steps ?? [])].sort((a, b) => a.from.localeCompare(b.from))) add("steps", `${termPay({ ...t, cents: s.cents, steps: undefined }, today).pays} from ${s.from.endsWith("-01") ? monthWord(monthOf(s.from), today) : dayLong(s.from, today)}`);
  }
  if (t.cut !== undefined) add("cut", cutWords(t.cut));
  if (t.share || t.shareCents) add("share", shareWords(t));
  if (t.note) add("note", t.note);
  if (t.kind === "project") add("want", WANT_WORDS[t.want ?? "retainer"]);
  if (t.unsigned) add("signed", FORM_MORE.notSigned);
  else if (t.signed) add("signed", dayFull(t.signed));
  const value: TermInput & { kind: BookTerm["kind"]; amount: number } = {
    kind: t.kind,
    amount: t.cents / 100,
    ...(t.kind === "hourly" ? { hours: t.hours ?? "unsure", minHours: t.minHours ?? null, ...(t.hoursPer ? { hoursPer: t.hoursPer } : {}), ...(t.hoursAre ? { hoursAre: t.hoursAre } : {}) } : {}),
    ...(t.kind === "retainer" ? { every: (t.every ?? 1) as 1 | 3 | 6 | 12 } : {}),
    start: t.start ?? null,
    until: t.until ?? null,
    ...(t.kind === "project"
      ? { want: t.want ?? "retainer", ...(t.payments ? { payments: Array.isArray(t.payments) ? t.payments.map((p) => ({ on: p.on, amount: p.cents / 100 })) : t.payments } : {}) }
      : {
          then: t.until ? (t.then ?? "monthly") : null,
          renewMonths: t.then === "renews" ? renewMonths(t) : null,
          notice: unsure("notice") ? "unsure" : (t.notice ?? 0),
          early: unsure("early") ? "unsure" : (t.early ?? null),
          next: t.until || unsure("next") ? null : (t.next ?? null),
          steps: t.steps?.length ? t.steps.map((s) => ({ from: asForm(s.from), amount: s.cents / 100 })) : null,
        }),
    signed: t.signed ?? null,
    ...(t.unsigned ? { unsigned: true } : {}),
    share: t.share ?? null,
    ...(t.shareCents ? { shareAbout: t.shareCents / 100 } : {}),
    ...(t.optOut ? { optOut: t.optOut } : {}),
    ...(t.first ? { first: { amount: t.first.cents / 100, full: t.first.full ?? null } } : {}),
    ...(t.cut !== undefined ? { cut: t.cut } : {}),
    ...(t.note ? { note: t.note } : {}),
  };
  return { id: t.id, past, rows, value };
}

/* ---------- today's moves ---------- */

const PICK_DAY: MoveView["buttons"][number] = { label: BUTTON.pickDay, act: "pickDay" };
/** The last day of a month. */
const monthEnd = (month: string) => plusDays(`${plusMonths(month, 1)}-01`, -1);
/** What one client asks for now. `asked`: a proposal to them is out already, so a project that ends needs no offer. */
function clientMoves(s: Seen, asked: boolean, today: string): MoveView[] {
  const { l, opt, to, face } = s;
  const c = l.client;
  const now = monthOf(today);
  if (!c.terms.length) return [];
  // On its last day a card can't be put off any more.
  const card = (o: Omit<MoveView, "client" | "deal" | "face" | "line"> & { line?: string; deal?: string }): MoveView => ({ client: c.id, deal: null, face, line: null, ...o, ...(o.until && o.until <= today ? { buttons: o.buttons.filter((b) => b !== PICK_DAY) } : {}) });
  const out: MoveView[] = [];

  // Won on the Pipeline page, and nobody has looked at it here yet. It counts already.
  for (const deal of new Set(c.terms.flatMap((t) => (t.fresh && t.deal ? [t.deal] : [])))) {
    const [t, fee] = c.terms.filter((x) => x.deal === deal).sort((a, b) => Number(a.kind === "project") - Number(b.kind === "project"));
    const was = t.replaces ? paysThen({ ...c, leaving: undefined }, t, today) : null;
    const line = MOVE.won.line(t, termPay(t, today).pays, today);
    out.push(
      card({
        id: `won:${deal}`,
        kind: "won",
        deal,
        label: was ? CLIENT.replaces(was) : MOVE.won.label,
        hot: false,
        title: c.terms.some((x) => x.deal !== deal) ? MOVE.won.terms(c.name) : MOVE.won.client(c.name),
        line: fee ? MOVE.won.and(line, fee.cents) : line,
        day: today,
        until: null,
        buttons: [{ label: BUTTON.looksRight, act: "looksRight" }, { label: BUTTON.changeIt, act: "changeIt" }, ...(was ? [{ label: BUTTON.extra, act: "extra" as const }] : [])],
      }),
    );
  }

  // Work by the month that ended by its own terms: asked about until it is answered.
  const ended = c.leaving ? [] : endedOf(c, today);
  if (ended.length) {
    const last = endOf(ended[0])!;
    const since = daysBetween(last, today);
    const all = l.over === last;
    const pays = ended.length === 1 ? termPay(ended[0], last).pays : `${dollars(sum(ended, (t) => monthOfPay(t, last)))} ${everyWord(1)}`;
    const w = all ? { title: MOVE.still.title(c.name), yes: MOVE.still.yes, no: MOVE.still.no } : { title: MOVE.stillPays.title(c.name, pays), yes: MOVE.stillPays.yes, no: MOVE.stillPays.no };
    if (since <= AFTER || (c.at.slice(0, 10) <= last && since <= AWAY))
      out.push(card({ id: `still:${c.id}`, kind: "still", label: MOVE.endedOn(last, today), hot: true, title: w.title, day: last, until: null, buttons: [{ label: w.yes, act: "stillYes" }, { label: w.no, act: "stillNo" }] }));
  }
  if (c.leaving) return out;
  if (l.over) {
    const steady = c.terms.some((t) => t.kind !== "project");
    const p = c.terms.find((t) => t.kind === "project" && t.until === l.over);
    if (!steady && p && daysBetween(l.over, today) <= AFTER / 3 && !asked) out.push(...projectCard(p));
    return out;
  }

  // Off with no end known, or a pause that is over: is work back on? Asked until it is answered, for three months.
  const off = pauseNow(c.pauses, now);
  if (off && !off.back && (off.to ? off.to < now && off.to >= plusMonths(now, -BACK_MONTHS) : off.from < now))
    out.push(card({ id: `back:${c.id}`, kind: "back", label: MOVE.onPause(off.to ?? null, today), hot: false, title: MOVE.back(c.name, null, today), day: off.to ? `${plusMonths(off.to, 1)}-01` : `${now}-01`, until: off.to ? monthEnd(plusMonths(off.to, BACK_MONTHS)) : null, buttons: [{ label: BUTTON.backOn, act: "backOn" }, off.to ? { label: BUTTON.notYet, act: "notYet" } : PICK_DAY] }));

  // Said yes, not signed. A month that passed moves it, and the second time it is not counted until the member answers.
  if (l.waits.length) {
    const t = l.waits.find((x) => l.out.includes(x)) ?? l.waits[0];
    const was = s.on.terms.find((x) => x.id === t.id)!;
    const slip = slipOf(was, today);
    const signed = { label: BUTTON.signed, act: "signed" as const };
    const line = l.waits.length === 1 ? MOVE.won.line(t, termPay(t, today).pays, today) : (MOVE.together(sum(l.waits, (x) => (x.kind === "project" ? 0 : monthOfPay(x, today))), sum(l.waits, (x) => (x.kind === "project" ? inDollars(x.cents) : 0))) ?? undefined);
    out.push(
      l.out.length
        ? card({ id: `real:${c.id}`, kind: "real", label: MOVE.movedTimes(slip.moved), hot: true, title: MOVE.real(c.name), line: s.short > 0 ? MOVE.outOf(s.short) : line, day: `${now}-01`, until: null, buttons: [{ label: BUTTON.stillReal, act: "stillReal" }, signed] })
        : card({ id: `sign:${c.id}`, kind: "unsigned", label: slip.passed ? MOVE.notSigned(monthOf(was.start!), today) : CLIENT.unsigned, hot: slip.passed > 0, title: MOVE.didSign(c.name), line, day: slip.passed || !t.start ? `${now}-01` : t.start, until: null, buttons: [signed, PICK_DAY] }),
    );
  }

  if (!l.unsigned) {
    const t = opt?.term ?? l.pays[0];
    const ends = l.pays.find((x) => x.then === "ends" && x.until && !x.unsigned && !x.left && !replacedFrom(c.terms, x));
    const locked = t && !t.left ? lockOf(c.terms, t, today) : null;
    if (opt && opt.at === "month") {
      const left = daysBetween(today, opt.by);
      // A month that is off anyway is nothing they can opt out of.
      if (left <= Math.max(31, AHEAD * ((opt.term.every ?? 1) > 1 ? 1 : 0)) && !pauseOn(c.pauses, monthOf(opt.from)))
        out.push(card({ id: `out:${c.id}`, kind: "opt-out", label: leftWords(today, opt.by), hot: left <= SOON, title: MOVE.optOut(c.name, opt.term.every, opt.by, today), day: opt.by, until: opt.by, buttons: [{ label: BUTTON.ask(6), act: "plan", months: 6 }, PICK_DAY] }));
    } else if (locked && !ends) {
      // Locked in: the day to talk by is the last one they can opt out on, whatever way out the contract has before it.
      const by = opt?.at === "end" ? opt.by : plusDays(locked.end, -(locked.term.notice ?? 0));
      const left = daysBetween(today, by);
      if (left >= 0 && left <= AHEAD)
        out.push(card({ id: `renew:${c.id}`, kind: "renew", label: left <= SOON || !to ? leftWords(today, by) : MOVE.committedTo(to, today, to === locked.end), hot: left <= SOON, title: MOVE.renew(c.name, by, today), day: by, until: by, buttons: [{ label: BUTTON.plan, act: "plan" }, PICK_DAY] }));
    }
    if (ends) {
      const left = daysBetween(today, ends.until!);
      if (left <= AHEAD)
        out.push(card({ id: `renew:${c.id}`, kind: "renew", label: leftWords(today, ends.until!), hot: left <= SOON, title: MOVE.ends(c.name, ends.until!, today), day: ends.until!, until: ends.until!, buttons: [{ label: BUTTON.plan, act: "plan" }, PICK_DAY] }));
    }
  }
  // A project beside a retainer needs no retainer. Of two projects, the one that ends first is asked about first.
  if (!asked && !l.pays.length)
    out.push(
      ...l.projects
        .filter((p) => p.until && !p.unsigned && !p.left && daysBetween(today, p.until) <= AHEAD)
        .sort((a, b) => a.until!.localeCompare(b.until!))
        .flatMap(projectCard)
        .slice(0, 1),
    );
  return out;

  function projectCard(p: BookTerm): MoveView[] {
    if (p.want === "nothing") return [];
    const again = p.want === "project";
    return [card({ id: `project:${p.id}`, kind: "project", label: MOVE.projectEnds(p.until!, today), hot: daysBetween(today, p.until!) <= SOON, title: again ? MOVE.nextProject(c.name) : MOVE.project(c.name), day: p.until!, until: plusDays(p.until!, AFTER / 3), buttons: [{ label: again ? BUTTON.nextProject : BUTTON.retainer, act: "retainer" }, PICK_DAY] })];
  }
}
/** Won deals that wait for one thing each: their price, then the month work starts, then a project's last day. */
function askWin(v: Suggestion, face: Face, today: string): MoveView {
  const t = v.term ?? {};
  const once = t.kind === "project";
  const [title, button] = !(Number(t.amount) > 0) ? [MOVE.won.pay(face.name), BUTTON.addPay] : !t.start ? [MOVE.won.start(face.name), BUTTON.addStart] : once ? [MOVE.won.end(face.name), BUTTON.addEnd] : [MOVE.won.pay(face.name), BUTTON.addPay];
  return { id: `won:${v.id}`, kind: "won", client: null, deal: v.id, face, label: v.replaces?.words ?? MOVE.won.label, hot: false, title, line: null, day: today, until: null, buttons: [{ label: button, act: "changeIt" }] };
}

/**
 * Month by month, more than three who can opt out in one of them are one card, "24 clients can opt out in January.", with everyone
 * on it: those who pay by the month, and those whose term they can end then. So are more than three deals won.
 */
function together(moves: readonly MoveView[], viewOf: ReadonlyMap<string, ClientView>, later: Readonly<Record<string, string>>, today: string): MoveView[] {
  const byMonth = new Map<string, MoveView[]>();
  for (const m of moves) if (m.kind === "opt-out" || (m.kind === "renew" && viewOf.get(m.client!)?.optOut?.day === m.day)) byMonth.set(monthOf(m.day), [...(byMonth.get(monthOf(m.day)) ?? []), m]);
  const joined = new Set<MoveView>();
  const cards: MoveView[] = [];
  const wins = moves.filter((m) => m.kind === "won" && m.client);
  if (wins.length > APART) {
    for (const m of wins) joined.add(m);
    if (!(later["won:all"] > today))
      cards.push({
        id: "won:all",
        kind: "wins",
        client: null,
        deal: null,
        clients: wins.map((m) => ({ id: m.client!, face: m.face!, pays: viewOf.get(m.client!)!.pays, day: m.day, until: viewOf.get(m.client!)!.line })),
        face: null,
        label: MOVE.won.label,
        hot: false,
        title: MOVE.won.many(wins.length),
        line: null,
        day: today,
        until: null,
        buttons: [{ label: BUTTON.seeThem, act: "clients" }, PICK_DAY],
      });
  }
  for (const [month, list] of byMonth) {
    if (list.length <= APART) continue;
    for (const m of list) joined.add(m);
    const id = `outs:${month}`;
    if (later[id] > today) continue;
    const first = list[0].day;
    cards.push({
      id,
      kind: "opt-outs",
      client: null,
      deal: null,
      clients: list.map((m) => ({ id: m.client!, face: m.face!, pays: viewOf.get(m.client!)!.pays, day: m.day, until: MOVE.until(m.day, today) })),
      face: null,
      label: MOVE.firstOn(first, today),
      hot: daysBetween(today, first) <= SOON,
      title: MOVE.optOuts(list.length, month, today),
      line: null,
      day: first,
      until: list[list.length - 1].day,
      buttons: [{ label: BUTTON.seeThem, act: "clients" }],
    });
  }
  return cards.length || joined.size ? [...moves.filter((m) => !joined.has(m)), ...cards] : [...moves];
}

/**
 * Two questions in the same words, one about an agreement that waits for a signature and one about a proposal to the same company:
 * each says its own pay, and the month it starts when the pay is the same too.
 */
function tellApart(cards: MoveView[], seen: readonly Seen[], deals: readonly SourceDeal[], today: string): void {
  const byTitle = new Map<string, MoveView[]>();
  for (const m of cards) if (m.kind === "real" || m.kind === "unsigned") byTitle.set(m.title, [...(byTitle.get(m.title) ?? []), m]);
  for (const list of byTitle.values()) {
    if (list.length < 2) continue;
    const said = list.map((m) => {
      const waits = seen.find((s) => s.l.client.id === m.client)?.l.waits;
      const d = deals.find((x) => x.id === m.deal);
      const pays = waits
        ? [...new Set(waits.map((t) => (t.kind === "project" ? dollars(t.cents) : termPay(t, today).pays)))]
        : d && d.cents > 0
          ? [d.once ? dollars(d.cents) : `${dollars(d.cents)} a month`]
          : [];
      const start = waits ? waits[0].start?.slice(0, 7) : d && !d.noStart ? m.deals![0].start : undefined;
      return { pay: pays.join(" and ") || undefined, month: start ? monthWord(start, today) : undefined };
    });
    for (const [i, m] of list.entries()) {
      const { pay, month } = said[i];
      const same = said.some((x, j) => j !== i && x.pay === pay);
      m.title = (m.kind === "real" ? MOVE.real : MOVE.didSign)(m.face!.name, pay, same ? month : undefined);
    }
  }
}

/* ---------- the page ---------- */

export const moneyPage = (source: MoneySource): MoneyPage => build(source).page;
/** The card with this id as the page would show it today, whether it was put away or not. Null: there is none. */
export const cardOf = (source: MoneySource, id: string): MoveView | null => build({ ...source, later: {} }).cards.find((m) => m.id === id) ?? null;
/** Every card about one client today, put away or not. */
export const cardsOf = (source: MoneySource, client: string): MoveView[] => build({ ...source, later: {} }).cards.filter((m) => m.client === client);

function build(source: MoneySource): { page: MoneyPage; cards: MoveView[] } {
  const { today } = source;
  const now = monthOf(today);
  const names = shortNames([...source.clients.map((c) => c.name), ...source.deals.map((d) => d.name), ...source.suggestions.map((s) => s.face.name), ...(source.payers ?? []).map((p) => p.name)]);
  const faceOf = (v: { name: string; company?: string; site?: string }): Face => ({ name: v.name, short: names(v.name), company: v.company ?? null, site: v.site ?? null });

  // Proposals that count, the ones that can't yet, and the ones whose month passed twice: set aside until "Still real".
  const open = source.deals.filter((d) => !d.won);
  const priced = source.deals.filter((d) => d.cents > 0 && !d.noStart);
  const slips = new Map(priced.map((d) => [d.id, dealMonths(d, today, [])]));
  const slipped = (d: SourceDeal) => d.start < now && !d.won;
  const doubted = new Set(priced.filter((d) => slipped(d) && slips.get(d.id)!.moved >= 2).map((d) => d.id));
  const out = priced.filter((d) => doubted.has(d.id));
  const counted = out.length ? priced.filter((d) => !doubted.has(d.id)) : priced;

  const looks = source.clients.map((c) => lookAt(c, today));
  const input: MoneyInput = { clients: looks.map((l) => l.e), deals: counted.map((d) => ({ ...d, name: d.id })), goal: source.goal };
  const twelve = Array.from({ length: 12 }, (_, k) => plusMonths(now, k));
  const paid = new Map<string, ClientMonth[]>(looks.map((l) => [l.client.id, clientMonths(l.e, today, twelve)]));
  const view = moneyView(input, today, 12, paid);
  const rowOf = new Map(view.rows.map((r) => [r.id, r]));

  // What the proposals to a client would bring on top of what they pay.
  const offered = new Map<string, number>();
  for (const d of counted) if (d.client ?? d.replaces) offered.set((d.client ?? d.replaces)!, (offered.get((d.client ?? d.replaces)!) ?? 0) + sum(rowOf.get(d.id)!.cells, (x) => x.forecast));

  const odd = oddDollars(input.clients);
  const months: MonthView[] = view.months.map((m) => ({ ...m, name: monthLong(m.month), short: monthShort(m.month), year: Number(m.month.slice(0, 4)), over: m.goal === null ? null : Math.abs(m.best - m.goal) <= odd ? 0 : m.best - m.goal }));
  const whole = (cells: readonly ClientMonth[]) => sum(cells, (x) => x.committed + x.stays + x.unsigned);
  const seen: Seen[] = looks.map((l, k) => {
    const [c, t] = [l.client, l.pays[0]];
    return {
      on: source.clients[k],
      l,
      face: faceOf(c),
      opt: l.over ? null : optOutOf(l, today),
      to: c.terms.length ? committedDay(l, today) : null,
      row: rowOf.get(c.id)!,
      lock: t && !l.over ? (lockOf(c.terms, t, today)?.end ?? null) : null,
      offered: offered.get(c.id) ?? 0,
      short: l.out.length ? whole(clientMonths(engineClient(c, today), today, twelve)) - whole(paid.get(c.id)!) : 0,
    };
  });
  const byId = new Map(looks.map((l) => [l.client.id, l.client]));

  const dealView = (d: SourceDeal): DealView => {
    const slip = d.won ? undefined : slips.get(d.id);
    const start = slip?.start ?? d.start;
    const with_ = d.replaces ? byId.get(d.replaces) : undefined;
    const instead = with_ && !d.once ? paysThen(with_, { id: d.id, kind: "retainer", start: `${start}-01` }, today) : null;
    const last = d.once ? start : d.months ? plusMonths(start, d.months - 1) : null;
    return {
      id: d.id,
      face: faceOf(d),
      cents: d.cents,
      once: !!d.once,
      amount: dollars(d.cents),
      start,
      last,
      moved: slip?.moved ?? 0,
      out: doubted.has(d.id),
      saidYes: !!d.saidYes,
      client: d.client ?? d.replaces ?? null,
      replaces: instead ? { words: CLIENT.replaces(instead) } : null,
      term: dealTerm(d, today),
      words: d.once ? ROW.once(d.cents, start, today) : last ? ROW.months(d.cents, start, last, today) : ROW.runsOn(d.cents, start, today),
    };
  };

  /* Moves: what a client asks for, and proposals whose month passed. */
  const asked = new Set(open.map((d) => d.replaces).filter(Boolean));
  const asks: MoveView[] = seen.flatMap((s) => clientMoves(s, asked.has(s.l.client.id), today));
  /** What Best case would gain with these: as much as they bring on top of what counts without them. A project is in no total. */
  const adds = (list: readonly SourceDeal[]): number => {
    const steady = list.filter((d) => !d.once);
    const same = new Set(steady.map((d) => d.replaces).filter(Boolean));
    const beside = counted.filter((d) => !d.once && same.has(d.replaces));
    const all = (deals: readonly SourceDeal[]) => sum([...dealsOnTop(deals, paid, today, twelve).values()], (cells) => sum(cells, (n) => n));
    return all([...beside, ...steady]) - all(beside);
  };
  /** A deal whose month passed unsigned, as its own card. After the second time it is not counted until it is answered. */
  const single = (d: SourceDeal): MoveView => {
    const s = slips.get(d.id)!;
    const away = doubted.has(d.id);
    const short = away ? adds([d]) : 0;
    return {
      id: `${away ? "real" : "moved"}:${d.id}`,
      kind: away ? "real" : "moved",
      client: null,
      deal: d.id,
      deals: [dealView(d)],
      face: faceOf(d),
      label: away ? MOVE.movedTimes(s.moved) : MOVE.notSigned(d.start, today),
      hot: true,
      title: away ? MOVE.real(d.name) : MOVE.moved(d.name, now, today),
      line: short > 0 ? MOVE.outOf(short) : MOVE.runsNow(d.cents, !!d.once, now, d.months, today),
      day: `${now}-01`,
      until: null,
      buttons: [...(away ? [{ label: BUTTON.stillReal, act: "stillReal" as const }] : []), { label: BUTTON.signed, act: "signed" }, ...(away ? [] : [{ label: BUTTON.followUp, act: "followUp" as const }]), { label: BUTTON.month, act: "month" }, { label: BUTTON.lost, act: "lost" }],
    };
  };
  const slow = priced.filter(slipped).sort((a, b) => b.cents - a.cents || a.id.localeCompare(b.id));
  const late = slow.map(single);
  const all: MoveView[] = [...asks];
  // They said yes: until the month work starts passes, the one thing to do is to say that they signed.
  for (const d of open)
    if (d.saidYes && !(slips.has(d.id) && slipped(d)))
      all.push({
        id: `sign:${d.id}`,
        kind: "unsigned",
        client: null,
        deal: d.id,
        deals: [dealView(d)],
        face: faceOf(d),
        label: CLIENT.unsigned,
        hot: false,
        title: MOVE.didSign(d.name),
        line: d.cents > 0 && !d.noStart ? MOVE.runs(d.cents, !!d.once, d.start, d.months, today) : null,
        day: d.noStart ? today : `${d.start}-01`,
        until: null,
        buttons: [{ label: BUTTON.signed, act: "signed" }, { label: BUTTON.followUp, act: "followUp" }, PICK_DAY],
      });
  if (late.length === 1) all.push(late[0]);
  else if (late.length) {
    const was = new Set(slow.map((d) => d.start));
    const short = adds(slow.filter((d) => doubted.has(d.id)));
    all.push({
      id: "moved:all",
      kind: "moved",
      client: null,
      deal: null,
      deals: slow.map(dealView),
      face: null,
      label: was.size === 1 ? MOVE.notSigned(slow[0].start, today) : MOVE.notSignedYet,
      hot: true,
      title: MOVE.movedMany(slow.length, now, today),
      line: short > 0 ? MOVE.outOf(short) : MOVE.together(sum(slow, (d) => (d.once ? 0 : inDollars(d.cents))), sum(slow, (d) => (d.once ? inDollars(d.cents) : 0))),
      day: `${now}-01`,
      until: null,
      buttons: [{ label: BUTTON.oneByOne, act: "openDeal" }, { label: BUTTON.keep(now, today), act: "keep" }],
    });
  }
  tellApart(all, seen, source.deals, today);
  const views = seen.map((s) => clientView(s, asks, today));
  const viewOf = new Map(views.map((c) => [c.id, c]));
  const clients = views.filter((c) => !c.over).sort((a, b) => rank(a) - rank(b) || b.cents - a.cents || a.face.name.localeCompare(b.face.name) || a.id.localeCompare(b.id));
  // Whoever left stays findable, for good: the newest last day first.
  const past = views.filter((c) => c.over).sort((a, b) => b.lastDays[0].day.localeCompare(a.lastDays[0].day) || b.cents - a.cents || a.id.localeCompare(b.id));
  const cents = (m: MoveView) => viewOf.get(m.client ?? "")?.cents ?? 0;
  const soonest = (a: MoveView, b: MoveView) => a.day.localeCompare(b.day) || cents(b) - cents(a) || a.id.localeCompare(b.id);
  // Won deals that miss something, a few at a time, the newest first: the rest wait under "What does each client pay you?".
  const wins = source.suggestions.filter((v) => v.from === "won" && !v.client).map((v) => askWin(v, { ...v.face, short: names(v.face.name) }, today));
  all.push(...wins.slice(0, APART));
  const askedNow = all.filter((m) => !(source.later[m.id] > today)).sort(soonest);
  const due = together(askedNow, viewOf, source.later, today).sort(soonest);
  // The three places go to the money that ends first. Clients who pay month to month never take more than one of them, unless one
  // whose contract ends is on the card with them.
  const contracts = new Set(askedNow.filter((m) => m.kind === "renew").map((m) => m.client));
  const loose = (m: MoveView) => m.kind === "opt-out" || (m.kind === "opt-outs" && !m.clients!.some((c) => contracts.has(c.id)));
  const firm = due.filter((m) => !loose(m)).slice(0, FIRST);
  const first = new Set([...firm, ...due.filter(loose).slice(0, 1)].slice(0, FIRST));
  const rest = due.filter((m) => !first.has(m));
  const optOf = new Map(seen.map((s) => [s.l.client.id, s.opt?.from]));
  /** The clients the cards left out are about, when each of them is one who can leave. */
  const others = rest.flatMap((m) => m.clients?.map((c) => c.id) ?? (m.client && (m.kind === "opt-out" || m.kind === "renew") ? [m.client] : [""]));
  const leaves = others.every((id) => optOf.get(id)) ? others.map((id) => monthOf(optOf.get(id)!)).sort().pop()! : null;

  /* Rows of the twelve months: clients by size, proposals by size, then projects. */
  const rows: RowView[] = [];
  for (const s of seen) {
    const c = s.l.client;
    const cells = s.row.cells.map(({ committed, forecast, once, signs, after, optOut, cut }) => ({ committed, forecast, once, ...(signs ? { signs } : {}), ...(after ? { after } : {}), ...(optOut ? { optOut: ROW.optOut(optOut, today) } : cut ? { optOut: ROW.cut(cut, today) } : {}) }));
    const committed = sum(cells, (x) => x.committed);
    const total = committed + sum(cells, (x) => x.forecast);
    const once = sum(cells, (x) => x.once);
    if (!total && !once) continue;
    const last = plusMonths(now, 11);
    const marks: RowView["marks"] = [];
    const mark = (day: string | null | undefined, words: (d: string, t: string) => string) => day && day >= today && monthOf(day) <= last && marks.push({ day, text: words(day, today) });
    if (s.l.ahead) mark(s.l.pays[0]?.start, ROW.marks.starts);
    mark(s.opt?.by, ROW.marks.optOut);
    // The day of someone who is leaving stands on their page once, as its first line.
    if (!c.leaving) for (const t of s.l.live) if (!replacedFrom(c.terms, t)) mark(t.kind === "project" ? t.until : endOf(t), ROW.marks.ends);
    rows.push({
      id: c.id,
      kind: "client",
      face: s.face,
      cells,
      sum: total,
      committed,
      once,
      lines: {
        committed: c.leaving ? CLIENT.lastDay(c.leaving, today) : s.to ? ROW.committedTo(s.to, today, s.to === s.lock) : ROW.committed,
        forecast: s.l.unsigned ? ROW.unsigned : rolls(s.l, today) ? ROW.rolling : ROW.ifRenews,
        once: ROW.project,
      },
      line: total ? ROW.sum(committed, 0) : ROW.sum(0, once),
      words: clientPay(s.l, today).pays,
      ...(rolls(s.l, today) ? { rolling: true as const } : {}),
      ...(s.l.live.some((t) => t.unsigned && t.until && t.then === "renews") ? { renews: true as const } : {}),
      marks: marks.sort((a, b) => a.day.localeCompare(b.day)),
    });
  }
  for (const d of counted) {
    const cells = rowOf.get(d.id)!.cells.map(({ committed, forecast, once, after }) => ({ committed, forecast, once, ...(after ? { after } : {}) }));
    const total = sum(cells, (x) => x.forecast);
    const once = sum(cells, (x) => x.once);
    if (!total && !once) continue;
    const v = dealView(d);
    const forecast = d.saidYes ? ROW.unsigned : d.replaces ? ROW.newTerms : ROW.proposal;
    rows.push({ id: d.id, kind: "deal", face: v.face, cells, sum: total, committed: 0, once, lines: { committed: ROW.committed, forecast, once: d.won ? ROW.project : ROW.projectMaybe }, line: d.once ? (d.won ? ROW.sum(0, once) : ROW.oneTime) : ROW.sum(0, 0), words: v.words, marks: [], ...((d.client ?? d.replaces) && total ? { more: true as const } : {}), ...(d.then === "renews" ? { renews: true as const } : {}) });
  }
  const group = (r: RowView) => (r.sum ? (r.kind === "client" ? 0 : 1) : r.kind === "client" ? 2 : 3);
  rows.sort((a, b) => group(a) - group(b) || b.sum - a.sum || b.once - a.once || a.face.name.localeCompare(b.face.name) || a.id.localeCompare(b.id));

  /* The headline. */
  const h = headOf(input, view, today);
  const wanted = months.filter((m) => m.goal !== null);
  const at = h.k === "goal-if" ? h.month : h.k === "at-goal" ? h.to : null;
  const gap = at ? gapOf(months.filter((m) => m.month > at), odd) : null;
  const shortOf = new Map([...source.clients, ...source.deals].map((v) => [v.id, names(v.name)]));
  let signers: string[] = [];
  let stay: string[] = [];
  let rolling = false;
  if (h.k === "goal-if") {
    const i = months.findIndex((m) => m.month === h.month);
    signers = h.deals.map((id) => shortOf.get(id)!);
    if (h.stay) {
      // Who signs new terms is not also asked to stay on the old ones.
      const signs = new Set(h.deals.flatMap((id) => [id, counted.find((d) => d.id === id)?.replaces ?? id]));
      const on = seen.filter((s) => paid.get(s.l.client.id)![i].stays > 0 && !signs.has(s.l.client.id));
      stay = on.map((s) => s.face.short);
      rolling = on.length > 0 && on.every((s) => rolls(s.l, today));
    }
  }
  const paying = seen.filter((s) => s.l.client.terms.length);
  const running = paying.filter((s) => !s.l.over);
  const head = headWords(h, {
    today,
    deals: signers,
    stay,
    rolling,
    gap,
    goalFrom: wanted[0]?.month ?? null,
    running: running.length,
    only: running.length === 1 ? running[0].l.client.name : null,
    listed: source.clients.length,
    paid: paying.length,
    once: months.some((m) => m.once > 0),
    firstCommitted: months.find((m) => m.committed > 0)?.month ?? null,
    level: months.every((m) => Math.abs(m.committed - months[0].committed) <= odd),
  });

  /* The numbers on top. */
  const by = plusMonths(now, 3);
  // What each client pays in that month and could still not: a month they can still drop, and what ends by its own terms before it.
  const renew = running
    .filter((s) => !s.l.client.leaving)
    .map((s) => {
      const c = s.l.client;
      const pays = pauseOn(c.pauses, by) ? [] : c.terms.filter((t) => t.kind !== "project" && !t.unsigned && !t.left && !t.off?.includes(by) && !((cut) => cut && cut <= by)(replacedFrom(c.terms, t)));
      const over = pays.filter((t) => (endOf(t) ?? "") >= today && monthOf(endOf(t)!) < by);
      return { s, cents: sum(pays, (t) => sum(cyclesOf(t, by, by).filter((x) => x.months.includes(by) && !settled(x, today)), (x) => x.cents)) + sum(over, (t) => monthOfPay(t, endOf(t)!)) };
    })
    .filter((r) => r.cents > 0)
    .sort((a, b) => b.cents - a.cents);
  const renewals = { month: by, cents: sum(renew, (r) => r.cents), clients: renew.map((r) => r.s.l.client.id) };
  // Out is out, also while its month has passed twice and nothing counts it.
  const outNow = priced.filter((d) => !d.won).map(dealView).sort((a, b) => b.cents - a.cents || a.id.localeCompare(b.id));
  const proposals = { count: outNow.length, cents: sum(outNow, (d) => (d.once ? 0 : inDollars(d.cents))), once: sum(outNow, (d) => (d.once ? inDollars(d.cents) : 0)), deals: outNow };
  const grew = running.map((s) => growthThisYear([s.l.e], today));
  const growth = grew.some((n) => n !== 0) ? { cents: sum(grew, (n) => n), words: change(sum(grew, (n) => n)) } : null;
  const committedNow = { month: now, label: TILE.now(now, today), cents: months[0].committed, amount: dollars(months[0].committed) };
  const tiles: MoneyPage["tiles"] = [
    { id: "committed", label: committedNow.label, value: committedNow.amount, line: null },
    { id: "renewals", label: TILE.renewals(by, today), value: dollars(renewals.cents), line: renewals.cents ? TILE.month : null },
    { id: "proposals", label: TILE.proposals, value: dollars(proposals.cents || proposals.once), line: proposals.count ? TILE.a(proposals.cents, proposals.once) : null },
  ];
  if (growth) tiles.push({ id: "growth", label: TILE.growth, value: growth.words, line: TILE.month });

  /* Who needs pay: on the list without it, then what Merlin knows already. */
  const known = new Map(source.suggestions.flatMap((s) => [[`n:${s.face.name.toLowerCase()}`, s] as const, ...(s.face.company ? [[`c:${s.face.company}`, s] as const] : [])]));
  const used = new Set<string>();
  const waiting: Suggestion[] = source.clients
    .filter((c) => !c.terms.length && !(c.leaving && c.leaving < today))
    .map((c) => {
      const s = (c.company && known.get(`c:${c.company}`)) || known.get(`n:${c.name.toLowerCase()}`);
      if (s) used.add(s.id);
      // What was said of them before there was a price goes over what Merlin knows. A last day takes the place of a length.
      const { months: _months, ...known_ } = s?.term ?? {};
      const term = c.said ? { ...(c.said.until === undefined ? (s?.term ?? {}) : known_), ...c.said } : (s?.term ?? null);
      return { id: c.id, client: true, from: "list" as const, face: faceOf(c), line: s?.line ?? null, term, shared: s?.shared ?? false };
    });
  const paidFor = new Set(source.clients.filter((c) => c.terms.length).flatMap((c) => [`n:${c.name.toLowerCase()}`, ...(c.company ? [`c:${c.company}`] : [])]));
  // A won deal is asked about until it is on file. A seat, until its company has pay.
  const onFile = new Set(source.clients.flatMap((c) => c.terms.map((t) => t.deal)));
  const handled = (s: Suggestion) => (s.from === "won" ? onFile.has(s.id) : paidFor.has(`n:${s.face.name.toLowerCase()}`) || (!!s.face.company && paidFor.has(`c:${s.face.company}`)));
  const fresh = source.suggestions.filter((s) => !used.has(s.id) && !handled(s)).map((s) => ({ ...s, face: { ...s.face, short: names(s.face.name) } }));
  const needPay = [...waiting, ...fresh];
  // The totals miss each of them, on the list or only known of. A won deal whose own card asks is not counted a second time.
  const carded = new Set(wins.slice(0, APART).map((m) => m.deal));
  const need = needPay.filter((s) => !carded.has(s.id)).length;

  const blank = open.filter((d) => !slips.has(d.id));
  const quarters = quartersOf(view.months).map((q) => {
    const of = months.filter((m) => `${m.year}-Q${Math.floor((Number(m.month.slice(5, 7)) - 1) / 3) + 1}` === q.quarter);
    return { quarter: q.quarter, label: q.quarter.slice(5), from: of[0].month, to: of[of.length - 1].month, whole: of.length === 3, committed: q.committed, best: q.best };
  });
  const goal = goalView(source.goal, months, gapOf(months, odd), today);

  /* What was earned, this year and in the one before it: what the agreements say, and what the member typed over it. */
  const year = Number(today.slice(0, 4));
  const got = source.got ?? {};
  const heard = (source.heard ?? []).map((x) => ({ x, row: heardRow(source, x) }));
  const oneYear = (y: number, to: string) => {
    const upTo = y === year ? Number(today.slice(5, 7)) : 12;
    const by = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`);
    const row = (id: string, face: Face | null, e?: ReturnType<typeof earnedOf>): EarnedRow => {
      const said = by.map((m) => e?.by[m] ?? null);
      const typed = by.map((m) => got[`${id}|${m}`] ?? null);
      const told = by.map((m, i) => {
        const list = heard.flatMap((h) => (h.row === id && h.x.month === m ? [h.x] : []));
        const cell = cellOf(list);
        const there = typed[i] ?? said[i];
        // Another name's amount, matched to this row by the member, may come on top of what is there.
        if (cell && there && asksFirst(list, there)) return { ...cell, sum: there + cell.cents };
        // The very amount that is there already is nothing to check.
        return cell && cell.cents !== there ? cell : null;
      });
      return { id, face, ...(told.some(Boolean) ? { heard: told } : {}), ...(e?.open && typed.every((v) => v === null) ? { open: true as const } : {}), said, typed, cents: said.reduce<number>((n, v, i) => n + (typed[i] ?? v ?? 0), 0) };
    };
    const own = looks.map((l) => ({ l, e: earnedOf(l.e, `${y}-01-01`, to) }));
    // In the order of what the agreements say, so typing in a row never moves it.
    const clients = own
      .map(({ l, e }) => ({ n: e.cents, r: row(l.client.id, faceOf(l.client), e) }))
      .filter(({ n, r }) => n > 0 || r.open || r.heard || r.typed.some((v) => v !== null))
      .sort((a, b) => b.n - a.n || a.r.face!.name.localeCompare(b.r.face!.name));
    const payers = (source.payers ?? []).map((p) => ({ ...row(p.id, faceOf(p)), payer: true as const }));
    const strangers: EarnedRow[] = [];
    for (const { x, row } of heard) {
      const i = by.indexOf(x.month);
      if (row || i < 0) continue;
      let r = strangers.find((s) => sameClient(s.face!.name, x.name));
      if (!r) strangers.push((r = { id: `new:${x.id}`, face: { name: x.name, short: x.name, company: null, site: x.site ?? null }, unknown: true, said: by.map(() => null), typed: by.map(() => null), cents: 0, heard: by.map(() => null) }));
      r.heard![i] = cellOf([...heard.filter((h) => r.heard![i]?.ids.includes(h.x.id)).map((h) => h.x), x]);
    }
    // Who paid only in the other year has no row in this one.
    const rows = [...clients.map((x) => x.r), ...payers.filter((r) => r.heard || r.typed.some((v) => v !== null) || (y === year && !Object.keys(got).some((k) => k.startsWith(`${r.id}|`)))), ...strangers, row("other", null)];
    const other = source.before?.[y] ?? 0;
    const waits = rows.flatMap((r) => (r.heard ?? []).flatMap((x, i) => (x ? [{ x, r, typed: r.typed[i] !== null }] : [])));
    const use = waits.filter((w) => !w.r.unknown && !w.typed && w.x.sum === undefined);
    const names = [...new Set(waits.map((w) => w.x.app ?? null))];
    const lost = waits.filter((w) => w.r.unknown).length;
    const view: EarnedYear = {
      ...{ year: y, cents: sum(rows, (r) => r.cents) + other, upTo, other, rows },
      ...(waits.length ? { heard: { words: use.length ? BUILD.amounts(use.length + lost) : lost ? BUILD.whose(lost) : BUILD.differ(waits.length), app: names.length === 1 ? names[0] : null, use: use.flatMap((w) => w.x.ids), all: waits.flatMap((w) => w.x.ids) } } : {}),
    };
    // Someone whose months the member typed is answered for.
    const answered = new Set(rows.filter((r) => r.typed.some((v) => v !== null)).map((r) => r.id));
    return { view, need: own.filter((x) => x.e.open && !answered.has(x.l.client.id)) };
  };
  const [own, old] = [oneYear(year, today), oneYear(year - 1, `${year}-01-01`)];
  const earned: MoneyPage["earned"] = {
    years: [own.view, ...(old.view.cents || old.view.rows.length > 1 ? [old.view] : [])],
    year,
    cents: own.view.cents,
    before: own.view.other,
    need: own.need.flatMap(({ l }) => ((t) => (t ? [{ id: l.client.id, term: t.id, face: faceOf(l.client) }] : []))(l.client.terms.find((t) => t.kind !== "project" && !t.start && !t.unsigned && t.cents > 0))),
    last: { cents: old.view.cents, least: old.need.length > 0 },
  };

  // What the member told Claude or ChatGPT is checked in the table, what was read from a paper on its own card.
  const told = source.drafts.filter((d) => d.told);
  const papers = told.length ? source.drafts.filter((d) => !d.told) : source.drafts;
  const page: MoneyPage = {
    today,
    empty: h.k === "empty" && !source.clients.length,
    start: { title: START.title, already: fresh.length ? START.already(fresh.length) : null, private: START.private, ways: { sow: !!source.sow, app: !!source.sow, ...(source.build ? { build: true as const } : {}) } },
    head: { k: h.k, title: head.title, line: head.line, gap: h.k === "short" ? h.gap.month : (gap?.month ?? null) },
    now: committedNow,
    sum: { ...view.sum, once: sum(months, (m) => m.once), onceMaybe: sum(months, (m) => m.onceMaybe) },
    months,
    quarters,
    rows,
    moves: due.filter((m) => first.has(m)),
    more: rest.length ? { count: rest.length, words: moreWords(leaves ? others.length : rest.length, leaves, today), moves: rest } : null,
    clients,
    past,
    needPay,
    needPayWords: need ? needPayWords(need) : null,
    goal,
    earned,
    hidden: (source.hidden ?? []).map((d) => ({ id: d.id, face: faceOf(d) })),
    tiles,
    renewals,
    proposals,
    growth,
    uncounted: blank.length ? { words: uncountedWords(blank.length, blank.every((d) => !(d.cents > 0)) ? ADD_PRICE : blank.some((d) => !(d.cents > 0)) ? null : ADD_START), deals: blank.map((d) => ({ id: d.id, face: faceOf(d) })) } : null,
    late,
    leftOut: out.length ? { words: leftOutWords(out.length), deals: out.map(dealView) } : null,
    drafts: papers.length ? withReplaces(papers, looks.map((l) => l.client), today) : papers,
    draftsWords: papers.length ? DRAFT.found(papers.length) : null,
    ...(told.length ? { told: { drafts: withReplaces(told, looks.map((l) => l.client), today), words: BUILD.waiting(told.length, told.map((d) => d.app)) } } : {}),
    ...(source.sow ? { sow: source.sow } : {}),
    source,
  };
  return { page, cards: [...due, ...askedNow, ...late, ...wins] };
}
/** On the check card of a client they have: what keeping it would take the place of. */
function withReplaces(drafts: readonly SowDraft[], clients: readonly SourceClient[], today: string): SowDraft[] {
  const find = finder(clients);
  return drafts.map((d) => {
    const c = clients.find((x) => x.id === d.clientId) ?? (d.name ? find({ name: d.name, ...(d.site ? { site: d.site } : {}) }) : undefined);
    const instead = c && paysThen(c, { id: "", kind: d.term.kind ?? "retainer", start: d.term.start }, today);
    return { ...d, replaces: instead ? { words: CLIENT.replaces(instead) } : null };
  });
}
/** Who pays by the month first, then projects, then who has no pay yet, then who is gone. */
const rank = (c: ClientView) => (c.over ? 3 : !c.pay ? 2 : c.type === CLIENT.type.project ? 1 : 0);
