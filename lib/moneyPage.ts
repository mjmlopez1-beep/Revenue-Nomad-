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
import { clientMonths, cyclesOf, dealMonths, goalFor, growthThisYear, headOf, monthOf, monthsApart, moneyView, plusDays, plusMonths, quartersOf, type GoalStep, type MoneyInput, type MoneyRow } from "./money";
import { clientPay, committedDay, endOf, lastDaysOf, lockEnd, lookAt, nextStart, optOutOf, priceOn, replacedFrom, termPay, type Look, type OptOut } from "./moneyLook";
import type { BookTerm, ClientView, DealView, Face, GoalView, MonthView, MoneyPage, MoneySource, MoveView, RowView, SourceDeal, Suggestion, TermInput, TermView } from "./moneyTypes";
import {
  ADD_PRICE,
  ADD_START,
  AFTER_WORDS,
  BUTTON,
  CLIENT,
  DRAFT,
  FORM,
  FORM_MORE,
  GOAL,
  MOVE,
  PICK,
  ROW,
  START,
  TILE,
  WANT_WORDS,
  change,
  dayFull,
  dayLong,
  daysBetween,
  dollars,
  earlyWords,
  gapWords,
  goalCard,
  headWords,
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
  rate,
  shortNames,
  uncountedWords,
  type GapFacts,
} from "./moneyWords";

/** Cards on Money before "See them". */
const FIRST = 3;
/** Something due within this many days is brown. */
const SOON = 14;
/** How far ahead a client's end is talked about, and how long after it Money still asks about it. */
const AHEAD = 90;
const AFTER = 90;
/** Up to this many opt-outs in one month are a card each. More of them are one card. */
const APART = 3;

const sum = <T>(list: readonly T[], of: (v: T) => number) => list.reduce((n, v) => n + of(v), 0);

/** The months whose best case misses the goal: by how much, and how they lie. Null: none does. */
function gapOf(months: readonly { month: string; best: number; goal: number | null }[]): GapFacts | null {
  const short = months.map((m, i) => ({ i, month: m.month, by: m.goal === null ? 0 : m.goal - m.best })).filter((m) => m.by >= 50);
  if (!short.length) return null;
  const [first, last] = [short[0], short[short.length - 1]];
  const by = Math.max(...short.map((m) => m.by));
  return { month: first.month, last: last.month, by, upTo: short.some((m) => m.by !== by), n: short.length, whole: last.i - first.i + 1 === short.length, end: last.i === months.length - 1 };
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
const lastDay = (day: string, why: string, today: string): ClientView["lastDays"][number] => ({ day, words: dayLong(day, today), why });

interface Seen {
  l: Look;
  face: Face;
  opt: OptOut | null;
  /** The last day their pay is committed to. */
  to: string | null;
  row: MoneyRow;
  /** The end of the locked time running now, for the agreement that pays most. */
  lock: string | null;
  /** What a proposal to them adds to their own best case, where it takes the place of what they pay now. */
  offered: number;
}

function clientView(s: Seen, moves: MoveView[], today: string): ClientView {
  const { l, opt, to, lock } = s;
  const c = l.client;
  const day = (d: string) => ({ day: d, words: dayLong(d, today) });
  const pay = clientPay(l, today);
  const t = l.pays[0];
  const p = l.projects[0] ?? (l.over ? c.terms.find((x) => x.kind === "project") : undefined);
  const committed = sum(s.row.cells, (x) => x.committed);
  const best = committed + sum(s.row.cells, (x) => x.forecast) + s.offered;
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
            ? MOVE.onPause(c.paused!.to ?? null, today)
            : starts
              ? CLIENT.starts(starts, today)
              : t
                ? to
                  ? CLIENT.committedTo(to, today)
                  : CLIENT.monthly
                : p?.until
                  ? CLIENT.project(p.until, today)
                  : CLIENT.monthly;

  const words = t?.kind === "hourly" && l.pays.length === 1 ? CLIENT.hourly(priceOn(t, starts ?? today), Math.max(t.hours ?? 0, t.minHours ?? 0)) : pay.pays;
  const sub = !c.terms.length
    ? CLIENT.noPay
    : l.over
      ? CLIENT.sub.ended(pay.pays, l.over, today)
      : !t
        ? p?.until
          ? CLIENT.sub.project(dollars(sum(l.projects, (x) => x.cents)), p.until, today)
          : pay.pays
        : starts
          ? CLIENT.sub.starts(words, starts, today)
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
  if (stops) add(F.lastDay, dayLong(stops, today));
  if (c.paused && !l.over && (!c.paused.to || c.paused.to >= monthOf(today))) add(F.paused, CLIENT.pausedValue(c.paused.from, c.paused.to ?? null, today));
  if (t && !l.over) {
    if (starts) add(F.starts, dayLong(starts, today));
    // The line over it says the locked time already: only another day is news.
    if (to && to !== lock && !stops) add(F.committedTo, dayLong(to, today));
    if (opt) add(F.optOut, dayLong(opt.by, today));
    const over = replacedFrom(c.terms, t);
    if (!stops && !over && lock) {
      const after = dayLong(plusDays(lock, 1), today);
      if (t.then === "ends") add(F.ends, dayLong(lock, today));
      else if (t.then === "renews") add(F.renews(renewMonths(t)), after);
      else add(F.thenMonthly, dayLong(byMonth(t), today));
      if (t.early !== undefined) add(F.early, earlyWords(t, today));
    }
    if (over && over > monthOf(today)) {
      const n = c.terms.find((x) => x.replaces === t.id && !x.unsigned && monthOf(x.start ?? x.next ?? "9999-12") === over);
      if (n) add(F.newPrice(over, today), termPay(n, today).pays);
    } else {
      const step = [...(t.steps ?? [])].sort((a, b) => a.from.localeCompare(b.from)).find((x) => x.from > today && x.cents !== priceOn(t, today));
      if (step) add(F.newPrice(monthOf(step.from), today), termPay(t, step.from).pays);
    }
    if (t.kind === "hourly") {
      add(F.hours, F.aMonth(t.hours ?? 0));
      if (t.minHours) add(F.minHours, F.aMonth(t.minHours));
    }
  }
  if (!l.over) for (const x of l.projects) if (x.until) add(F.projectEnds, dayLong(x.until, today));
  for (const x of l.live) if (x.share) add(FORM.share, x.share);

  const mine = moves.find((m) => m.client === c.id && m.kind !== "still" && m.kind !== "back");
  const button = mine?.buttons[0];
  const quiet = l.over || c.leaving || l.unsigned || !c.terms.length;
  const next: ClientView["next"] = quiet
    ? null
    : button
      ? { label: button.label, act: button.act, ...(button.months ? { months: button.months } : {}) }
      : t
        ? lock || starts
          ? { label: BUTTON.plan, act: "plan" }
          : { label: BUTTON.ask(6), act: "plan", months: 6 }
        : p && p.want !== "nothing"
          ? { label: p.want === "project" ? BUTTON.nextProject : BUTTON.retainer, act: "retainer" }
          : null;

  const T = CLIENT.type;
  return {
    id: c.id,
    face: s.face,
    from: c.from,
    pay: c.terms.length > 0,
    over: !!l.over,
    cents: pay.cents,
    type: !c.terms.length ? T.none : t && l.projects.length ? T.both : t ? (l.pays.every((x) => x.kind === "hourly") ? T.hourly : lock || starts ? T.retainer : T.monthly) : p ? T.project : T.retainer,
    amount: pay.amount,
    per: pay.per,
    pays: pay.pays,
    line,
    sub,
    title: c.terms.length ? CLIENT.title(committed, best, once) : CLIENT.addPay(c.name),
    committed,
    best,
    once,
    facts,
    committedTo: l.over || !to ? null : day(to),
    optOut: l.over || !opt ? null : day(opt.by),
    next,
    lastDays: l.over ? [lastDay(l.over, CLIENT.onFile, today)] : lastDaysOf(l, today).map((d) => lastDay(d.day, d.by ? CLIENT.toldBy(d.by, today) : CLIENT.toldToday, today)),
    renewsFrom: day(nextStart(l, today)),
    leaving: last ? day(last) : null,
    paused: c.paused ? { from: c.paused.from, to: c.paused.to ?? null, words: CLIENT.paused(c.paused.from, c.paused.to ?? null, today) } : null,
    terms: c.terms.map((x) => termView(x, !l.live.includes(x), today)),
  };
}
/** The first day they pay for by the month after a locked time: the same day of the month as ever, once what is paid for by then is over. */
const byMonth = (t: BookTerm): string => cyclesOf(t, monthOf(t.until!), plusMonths(monthOf(t.until!), 13)).find((c) => c.at !== "early")?.start ?? plusDays(t.until!, 1);
const renewMonths = (t: BookTerm) => {
  if (t.renewMonths) return t.renewMonths;
  return t.start && t.until ? Math.max(1, monthsApart(monthOf(t.start), monthOf(plusDays(t.until, 1)))) : 12;
};

/** A month's first day is its month in a form ("2027-04"), any other day is itself. */
const asForm = (day: string) => (day.endsWith("-01") ? monthOf(day) : day);
export function termView(t: BookTerm, past: boolean, today: string): TermView {
  const rows: TermView["rows"] = [];
  const add = (field: TermView["rows"][number]["field"], value: string, label = FORM[field]) => rows.push({ field, label, value });
  const unsure = (f: "notice" | "early" | "next") => t.unsure?.includes(f);
  add("amount", termPay(t, t.start && t.start > today ? t.start : today).pays);
  if (t.kind === "hourly") {
    add("hours", hoursWord(t.hours ?? 0));
    add("minHours", t.minHours ? hoursWord(t.minHours) : CLIENT.none);
  }
  if (t.start) add("start", dayFull(t.start), t.start > today ? FORM.start : FORM_MORE.started);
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
    for (const s of [...(t.steps ?? [])].sort((a, b) => a.from.localeCompare(b.from))) add("steps", `${t.kind === "hourly" ? rate(s.cents) : dollars(s.cents)} from ${s.from.endsWith("-01") ? monthWord(monthOf(s.from), today) : dayLong(s.from, today)}`);
  }
  if (t.share) add("share", t.share);
  if (t.kind === "project") add("want", WANT_WORDS[t.want ?? "retainer"]);
  if (t.unsigned) add("signed", FORM_MORE.notSigned);
  else if (t.signed) add("signed", dayFull(t.signed));
  const value: TermInput & { kind: BookTerm["kind"]; amount: number } = {
    kind: t.kind,
    amount: t.cents / 100,
    ...(t.kind === "hourly" ? { hours: t.hours ?? 0, minHours: t.minHours ?? null } : {}),
    ...(t.kind === "retainer" ? { every: (t.every ?? 1) as 1 | 3 | 6 | 12 } : {}),
    start: t.start ?? null,
    until: t.until ?? null,
    ...(t.kind === "project"
      ? { want: t.want ?? "retainer" }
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
  };
  return { id: t.id, past, rows, value };
}

/* ---------- today's moves ---------- */

const PICK_DAY: MoveView["buttons"][number] = { label: BUTTON.pickDay, act: "pickDay" };
/** What one client asks for now. `asked`: a proposal to them is out already, so nothing more is asked of them. */
function clientMoves(s: Seen, asked: boolean, today: string): MoveView[] {
  const { l, opt, to, face } = s;
  const c = l.client;
  const now = monthOf(today);
  if (!c.terms.length || c.leaving) return [];
  const card = (o: Omit<MoveView, "client" | "deal" | "face" | "line"> & { line?: string }): MoveView => ({ client: c.id, deal: null, face, line: null, ...o });
  const out: MoveView[] = [];

  if (l.over) {
    const steady = c.terms.some((t) => t.kind !== "project");
    const since = daysBetween(l.over, today);
    if (steady && since <= AFTER)
      out.push(card({ id: `still:${c.id}`, kind: "still", label: MOVE.endedOn(l.over, today), hot: true, title: MOVE.still.title(c.name), day: l.over, buttons: [{ label: MOVE.still.yes, act: "stillYes" }, { label: MOVE.still.no, act: "stillNo" }] }));
    const p = c.terms.find((t) => t.kind === "project" && t.until === l.over);
    if (!steady && p && since <= AFTER / 3 && !asked) out.push(...projectCard(p, card, today));
    return out;
  }
  if (c.paused && (c.paused.to ? c.paused.to === plusMonths(now, -1) && Number(today.slice(8, 10)) <= SOON : c.paused.from < now))
    out.push(card({ id: `back:${c.id}`, kind: "back", label: MOVE.onPause(c.paused.to ?? null, today), hot: false, title: MOVE.back(c.name, null, today), day: `${now}-01`, buttons: [{ label: BUTTON.backOn, act: "backOn" }, PICK_DAY] }));

  if (!asked && !l.unsigned) {
    const t = opt?.term ?? l.pays[0];
    const ends = l.pays.find((x) => x.then === "ends" && x.until && !x.unsigned && !x.left && !replacedFrom(c.terms, x));
    if (opt && opt.at === "month") {
      const left = daysBetween(today, opt.by);
      if (left <= Math.max(31, AHEAD * ((opt.term.every ?? 1) > 1 ? 1 : 0)))
        out.push(card({ id: `out:${c.id}`, kind: "opt-out", label: leftWords(today, opt.by), hot: left <= SOON, title: MOVE.optOut(c.name, opt.term.every, opt.by, today), day: opt.by, buttons: [{ label: BUTTON.ask(6), act: "plan", months: 6 }, PICK_DAY] }));
    } else if (t && !t.left && lockEnd(t, today) && !ends) {
      // Locked in: the day to talk by is the last one they can opt out on, whatever way out the contract has before it.
      const lock = lockEnd(t, today)!;
      const by = opt?.at === "end" ? opt.by : plusDays(lock, -(t.notice ?? 0));
      const left = daysBetween(today, by);
      if (left >= 0 && left <= AHEAD)
        out.push(card({ id: `renew:${c.id}`, kind: "renew", label: left <= SOON || !to ? leftWords(today, by) : MOVE.committedTo(to, today), hot: left <= SOON, title: MOVE.renew(c.name, by, today), day: by, buttons: [{ label: BUTTON.plan, act: "plan" }, PICK_DAY] }));
    }
    if (ends) {
      const left = daysBetween(today, ends.until!);
      if (left <= AHEAD)
        out.push(card({ id: `renew:${c.id}`, kind: "renew", label: left <= SOON ? leftWords(today, ends.until!) : MOVE.endsOn(ends.until!, today), hot: left <= SOON, title: MOVE.ends(c.name, ends.until!, today), day: ends.until!, buttons: [{ label: BUTTON.plan, act: "plan" }, PICK_DAY] }));
    }
  }
  // A project beside a retainer needs no retainer. Of two projects, the one that ends first is asked about first.
  if (!asked && !l.pays.length)
    out.push(
      ...l.projects
        .filter((p) => p.until && !p.unsigned && !p.left && daysBetween(today, p.until) <= AHEAD)
        .sort((a, b) => a.until!.localeCompare(b.until!))
        .flatMap((p) => projectCard(p, card, today))
        .slice(0, 1),
    );
  return out;

  function projectCard(p: BookTerm, make: typeof card, on: string): MoveView[] {
    if (p.want === "nothing") return [];
    const again = p.want === "project";
    return [make({ id: `project:${p.id}`, kind: "project", label: MOVE.projectEnds(p.until!, on), hot: daysBetween(on, p.until!) <= SOON, title: again ? MOVE.nextProject(c.name) : MOVE.project(c.name), day: p.until!, buttons: [{ label: again ? BUTTON.nextProject : BUTTON.retainer, act: "retainer" }, PICK_DAY] })];
  }
}

/** Month by month, more than three opt-outs in one of them are one card, "24 clients can opt out in January.", with everyone on it. */
function together(moves: readonly MoveView[], viewOf: ReadonlyMap<string, ClientView>, later: Readonly<Record<string, string>>, today: string): MoveView[] {
  const byMonth = new Map<string, MoveView[]>();
  for (const m of moves) if (m.kind === "opt-out") byMonth.set(monthOf(m.day), [...(byMonth.get(monthOf(m.day)) ?? []), m]);
  const joined = new Set<MoveView>();
  const cards: MoveView[] = [];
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
      buttons: [{ label: BUTTON.seeThem, act: "clients" }],
    });
  }
  return cards.length || joined.size ? [...moves.filter((m) => !joined.has(m)), ...cards] : [...moves];
}

/* ---------- the page ---------- */

export function moneyPage(source: MoneySource): MoneyPage {
  const { today } = source;
  const now = monthOf(today);
  const names = shortNames([...source.clients.map((c) => c.name), ...source.deals.map((d) => d.name), ...source.suggestions.map((s) => s.face.name)]);
  const faceOf = (v: { name: string; company?: string; site?: string }): Face => ({ name: v.name, short: names(v.name), company: v.company ?? null, site: v.site ?? null });

  // Proposals that count, the ones that can't yet, and the ones whose month passed twice: set aside until "Still real".
  const won = new Set(source.clients.map((c) => c.dealId).filter(Boolean));
  const open = source.deals.filter((d) => !won.has(d.id));
  const priced = open.filter((d) => d.cents > 0 && !d.noStart);
  const slips = new Map(priced.map((d) => [d.id, dealMonths(d, today, [])]));
  const slipped = (d: SourceDeal) => d.start < now;
  const doubted = new Set(priced.filter((d) => slipped(d) && slips.get(d.id)!.moved >= 2).map((d) => d.id));
  const out = priced.filter((d) => doubted.has(d.id));
  const counted = out.length ? priced.filter((d) => !doubted.has(d.id)) : priced;

  const looks = source.clients.map((c) => lookAt(c, today));
  const input: MoneyInput = { clients: looks.map((l) => l.e), deals: counted.map((d) => ({ ...d, name: d.id })), goal: source.goal };
  const view = moneyView(input, today);
  const rowOf = new Map(view.rows.map((r) => [r.id, r]));

  // What a client's own best case has from the proposals that would take the place of what they pay.
  const offered = new Map<string, number>();
  for (const d of counted) if (d.replaces) offered.set(d.replaces, (offered.get(d.replaces) ?? 0) + sum(rowOf.get(d.id)!.cells, (x) => x.forecast));

  const months: MonthView[] = view.months.map((m) => ({ ...m, name: monthLong(m.month), short: monthShort(m.month), year: Number(m.month.slice(0, 4)), over: m.goal === null ? null : m.best - m.goal }));
  const seen: Seen[] = looks.map((l) => {
    const t = l.pays[0];
    return { l, face: faceOf(l.client), opt: l.over ? null : optOutOf(l, today), to: l.client.terms.length ? committedDay(l, today) : null, row: rowOf.get(l.client.id)!, lock: t && !l.over ? lockEnd(t, today) : null, offered: offered.get(l.client.id) ?? 0 };
  });

  const dealView = (d: SourceDeal): DealView => {
    const slip = slips.get(d.id);
    const start = slip?.start ?? d.start;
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
      client: d.replaces ?? null,
      words: d.once ? ROW.once(d.cents, start, today) : last ? ROW.months(d.cents, start, last, today) : ROW.runsOn(d.cents, start, today),
    };
  };

  /* Moves: what a client asks for, and proposals whose month passed. */
  const asked = new Set(open.map((d) => d.replaces).filter(Boolean));
  const asks: MoveView[] = seen.flatMap((s) => clientMoves(s, asked.has(s.l.client.id), today));
  /** What Best case would have with it: its own months, less what the client would pay in them anyway. A project is in no total. */
  const adds = (d: SourceDeal): number => {
    if (d.once) return 0;
    const cells = dealMonths(d, today, view.months.map((m) => m.month)).cells;
    const had = d.replaces ? rowOf.get(d.replaces)?.cells : undefined;
    return sum(cells, (c) => {
      const h = had?.[cells.indexOf(c)];
      return c.cents ? Math.max(0, c.cents - (h?.committed ?? 0)) - (h?.forecast ?? 0) : 0;
    });
  };
  /** A deal whose month passed unsigned, as its own card. After the second time it is out of Best case until it is answered. */
  const single = (d: SourceDeal): MoveView => {
    const s = slips.get(d.id)!;
    const away = doubted.has(d.id);
    const short = away ? adds(d) : 0;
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
      line: short > 0 ? MOVE.outOf(short) : MOVE.runs(d.cents, !!d.once, now, d.months, today),
      day: `${now}-01`,
      buttons: [...(away ? [{ label: BUTTON.stillReal, act: "stillReal" as const }] : []), { label: BUTTON.signed, act: "signed" }, ...(away ? [] : [{ label: BUTTON.followUp, act: "followUp" as const }]), { label: BUTTON.month, act: "month" }, { label: BUTTON.lost, act: "lost" }],
    };
  };
  const slow = priced.filter(slipped).sort((a, b) => b.cents - a.cents || a.id.localeCompare(b.id));
  const late = slow.map(single);
  const all: MoveView[] = [...asks];
  if (late.length === 1) all.push(late[0]);
  else if (late.length) {
    const was = new Set(slow.map((d) => d.start));
    const short = sum(slow.filter((d) => doubted.has(d.id)), adds);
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
      line: short > 0 ? MOVE.outOf(short) : MOVE.together(sum(slow, (d) => (d.once ? 0 : d.cents)), sum(slow, (d) => (d.once ? d.cents : 0))),
      day: `${now}-01`,
      buttons: [{ label: BUTTON.oneByOne, act: "openDeal" }, { label: BUTTON.keep(now, today), act: "keep" }],
    });
  }
  const views = seen.map((s) => clientView(s, asks, today));
  const viewOf = new Map(views.map((c) => [c.id, c]));
  const clients = views.filter((c) => !c.over).sort((a, b) => rank(a) - rank(b) || b.cents - a.cents || a.face.name.localeCompare(b.face.name) || a.id.localeCompare(b.id));
  // Whoever left stays findable, for good: the newest last day first.
  const past = views.filter((c) => c.over).sort((a, b) => b.lastDays[0].day.localeCompare(a.lastDays[0].day) || b.cents - a.cents || a.id.localeCompare(b.id));
  const cents = (m: MoveView) => viewOf.get(m.client ?? "")?.cents ?? 0;
  const soonest = (a: MoveView, b: MoveView) => a.day.localeCompare(b.day) || cents(b) - cents(a) || a.id.localeCompare(b.id);
  const askedNow = all.filter((m) => !(source.later[m.id] > today)).sort(soonest);
  const due = together(askedNow, viewOf, source.later, today).sort(soonest);
  const rest = due.slice(FIRST);
  const optOf = new Map(seen.map((s) => [s.l.client.id, s.opt?.from]));
  /** The clients the cards left out are about, when each of them is one who can leave. */
  const others = rest.flatMap((m) => m.clients?.map((c) => c.id) ?? (m.client && (m.kind === "opt-out" || m.kind === "renew") ? [m.client] : [""]));
  const leaves = others.every((id) => optOf.get(id)) ? others.map((id) => monthOf(optOf.get(id)!)).sort().pop()! : null;

  /* Rows of the twelve months: clients by size, proposals by size, then projects. */
  const rows: RowView[] = [];
  for (const s of seen) {
    const c = s.l.client;
    const cells = s.row.cells.map(({ committed, forecast, once }) => ({ committed, forecast, once }));
    const committed = sum(cells, (x) => x.committed);
    const total = committed + sum(cells, (x) => x.forecast);
    const once = sum(cells, (x) => x.once);
    if (!total && !once) continue;
    const last = plusMonths(now, 11);
    const marks: RowView["marks"] = [];
    const mark = (day: string | null | undefined, words: (d: string, t: string) => string) => day && day >= today && monthOf(day) <= last && marks.push({ day, text: words(day, today) });
    if (s.l.ahead) mark(s.l.pays[0]?.start, ROW.marks.starts);
    mark(s.opt?.by, ROW.marks.optOut);
    if (c.leaving) mark(c.leaving, ROW.marks.lastDay);
    else for (const t of s.l.live) if (!replacedFrom(c.terms, t)) mark(endOf(t), ROW.marks.ends);
    rows.push({
      id: c.id,
      kind: "client",
      face: s.face,
      cells,
      sum: total,
      committed,
      once,
      lines: {
        committed: c.leaving ? CLIENT.lastDay(c.leaving, today) : s.to ? ROW.committedTo(s.to, today) : ROW.committed,
        forecast: s.l.unsigned ? ROW.unsigned : s.opt ? ROW.optOut(s.opt.by, today) : ROW.ifStays,
        once: ROW.project,
      },
      line: total ? ROW.sum(committed, 0) : ROW.sum(0, once),
      words: clientPay(s.l, today).pays,
      marks: marks.sort((a, b) => a.day.localeCompare(b.day)),
    });
  }
  for (const d of counted) {
    const cells = rowOf.get(d.id)!.cells.map(({ committed, forecast, once }) => ({ committed, forecast, once }));
    const total = sum(cells, (x) => x.forecast);
    const once = sum(cells, (x) => x.once);
    if (!total && !once) continue;
    const v = dealView(d);
    const forecast = d.saidYes ? ROW.unsigned : d.replaces ? ROW.newTerms : ROW.proposal;
    rows.push({ id: d.id, kind: "deal", face: v.face, cells, sum: total, committed: 0, once, lines: { committed: ROW.committed, forecast, once: ROW.projectMaybe }, line: d.once ? ROW.oneTime : ROW.sum(0, 0), words: v.words, marks: [] });
  }
  const group = (r: RowView) => (r.sum ? (r.kind === "client" ? 0 : 1) : r.kind === "client" ? 2 : 3);
  rows.sort((a, b) => group(a) - group(b) || b.sum - a.sum || b.once - a.once || a.face.name.localeCompare(b.face.name) || a.id.localeCompare(b.id));

  /* The headline. */
  const h = headOf(input, view, today);
  const wanted = months.filter((m) => m.goal !== null);
  const at = h.k === "goal-if" ? h.month : h.k === "at-goal" ? h.to : null;
  const gap = at ? gapOf(months.filter((m) => m.month > at)) : null;
  const shortOf = new Map([...source.clients, ...source.deals].map((v) => [v.id, names(v.name)]));
  let signers: string[] = [];
  let stay: string[] = [];
  if (h.k === "goal-if") {
    const i = months.findIndex((m) => m.month === h.month);
    signers = h.deals.map((id) => shortOf.get(id)!);
    if (h.stay) {
      const unsigned = seen.filter((s) => s.l.e.terms.some((t) => t.unsigned)).map((s) => ({ s, c: clientMonths(s.l.e, today, [h.month])[0] }));
      const waits = new Map(unsigned.map(({ s, c }) => [s.l.client.id, c.unsigned]));
      stay = seen.filter((s) => s.row.cells[i].forecast - (waits.get(s.l.client.id) ?? 0) > 0).map((s) => s.face.short);
      const reach = months[i].committed + months[i].renewals + sum(h.deals, (id) => rowOf.get(id)!.cells[i].forecast);
      if (!h.deals.length && reach < h.goal) signers = unsigned.filter((u) => u.c.unsigned > 0).map((u) => u.s.face.short);
    }
  }
  const paid = seen.filter((s) => s.l.client.terms.length);
  const running = paid.filter((s) => !s.l.over);
  const head = headWords(h, {
    today,
    deals: signers,
    stay,
    gap,
    goalFrom: wanted[0]?.month ?? null,
    running: running.length,
    only: running.length === 1 ? running[0].l.client.name : null,
    listed: source.clients.length,
    paid: paid.length,
    once: months.some((m) => m.once > 0),
    firstCommitted: months.find((m) => m.committed > 0)?.month ?? null,
    level: months.every((m) => m.committed === months[0].committed),
  });

  /* The numbers on top. */
  const by = plusMonths(now, 3);
  const byAt = 3;
  const renew = running
    .filter((s) => !s.l.client.leaving && !s.l.unsigned && s.l.pays.length && !(s.l.ahead && monthOf(s.l.pays[0].start ?? today) > by))
    .map((s) => {
      const kept = s.row.cells[byAt].committed;
      return { s, cents: Math.max(0, sum(s.l.pays.filter((t) => !t.unsigned), (t) => clientPay({ ...s.l, pays: [t], projects: [], over: null }, today).cents) - kept) };
    })
    .filter((r) => r.cents > 0)
    .sort((a, b) => b.cents - a.cents);
  const renewals = { month: by, cents: sum(renew, (r) => r.cents), clients: renew.map((r) => r.s.l.client.id) };
  const outNow = counted.map(dealView).sort((a, b) => b.cents - a.cents || a.id.localeCompare(b.id));
  const proposals = { count: outNow.length, cents: sum(outNow, (d) => (d.once ? 0 : d.cents)), once: sum(outNow, (d) => (d.once ? d.cents : 0)), deals: outNow };
  const grew = running.map((s) => growthThisYear([s.l.e], today));
  const growth = grew.some((n) => n !== 0) ? { cents: sum(grew, (n) => n), words: change(sum(grew, (n) => n)) } : null;
  const committedNow = { month: now, label: TILE.now(now, today), cents: months[0].committed, amount: dollars(months[0].committed) };
  const tiles: MoneyPage["tiles"] = [
    { id: "committed", label: committedNow.label, value: committedNow.amount, line: null },
    { id: "renewals", label: TILE.renewals(by, today), value: dollars(renewals.cents), line: TILE.who(renew.map((r) => r.s.face.short)) },
    { id: "proposals", label: TILE.proposals, value: dollars(proposals.cents || proposals.once), line: proposals.count ? TILE.a(proposals.cents, proposals.once) : null },
  ];
  if (growth) tiles.push({ id: "growth", label: TILE.growth, value: growth.words, line: "a month" });

  /* Who needs pay: on the list without it, then what Merlin knows already. */
  const known = new Map(source.suggestions.flatMap((s) => [[`n:${s.face.name.toLowerCase()}`, s] as const, ...(s.face.company ? [[`c:${s.face.company}`, s] as const] : [])]));
  const used = new Set<string>();
  const waiting: Suggestion[] = source.clients
    .filter((c) => !c.terms.length && !(c.leaving && c.leaving < today))
    .map((c) => {
      const s = (c.company && known.get(`c:${c.company}`)) || known.get(`n:${c.name.toLowerCase()}`);
      if (s) used.add(s.id);
      return { id: c.id, client: true, from: "list" as const, face: faceOf(c), line: s?.line ?? null, term: s?.term ?? null, shared: s?.shared ?? false };
    });
  const paidFor = new Set(source.clients.filter((c) => c.terms.length).flatMap((c) => [`n:${c.name.toLowerCase()}`, ...(c.company ? [`c:${c.company}`] : [])]));
  // A won deal is asked about until it is on a client, one they had before too. A seat, until its company has pay.
  const onFile = new Set(source.clients.flatMap((c) => [c.dealId, ...c.terms.map((t) => t.id.replace(/^mt_/, ""))]));
  const handled = (s: Suggestion) => (s.from === "won" ? onFile.has(s.id) : paidFor.has(`n:${s.face.name.toLowerCase()}`) || (!!s.face.company && paidFor.has(`c:${s.face.company}`)));
  const fresh = source.suggestions.filter((s) => !used.has(s.id) && !handled(s)).map((s) => ({ ...s, face: { ...s.face, short: names(s.face.name) } }));
  const needPay = [...waiting, ...fresh];

  const blank = open.filter((d) => !priced.includes(d));
  const quarters = quartersOf(view.months).map((q) => {
    const of = months.filter((m) => `${m.year}-Q${Math.floor((Number(m.month.slice(5, 7)) - 1) / 3) + 1}` === q.quarter);
    return { quarter: q.quarter, label: q.quarter.slice(5), from: of[0].month, to: of[of.length - 1].month, whole: of.length === 3, committed: q.committed, best: q.best };
  });
  // The same gap the headline's line is about, so the goal's own card says the same.
  const goal = goalView(source.goal, months, at ? gap : gapOf(months), today);

  return {
    today,
    empty: h.k === "empty" && !source.clients.length,
    start: { title: START.title, already: fresh.length ? START.already(fresh.length) : null, private: START.private, ways: { sow: !!source.sow, app: !!source.sow } },
    head: { k: h.k, title: head.title, line: head.line, gap: h.k === "short" ? h.gap.month : (gap?.month ?? null) },
    now: committedNow,
    sum: { ...view.sum, once: sum(months, (m) => m.once), onceMaybe: sum(months, (m) => m.onceMaybe) },
    months,
    quarters,
    rows,
    moves: due.slice(0, FIRST),
    more: rest.length ? { count: rest.length, words: moreWords(leaves ? others.length : rest.length, leaves, today), moves: rest } : null,
    clients,
    past,
    needPay,
    needPayWords: waiting.length ? needPayWords(waiting.length) : null,
    goal,
    tiles,
    renewals,
    proposals,
    growth,
    uncounted: blank.length ? { words: uncountedWords(blank.length, blank.some((d) => !(d.cents > 0)) ? ADD_PRICE : ADD_START), deals: blank.map((d) => ({ id: d.id, face: faceOf(d) })) } : null,
    late,
    leftOut: out.length ? { words: leftOutWords(out.length), deals: out.map(dealView) } : null,
    drafts: source.drafts,
    draftsWords: source.drafts.length ? DRAFT.found(source.drafts.length) : null,
    ...(source.sow ? { sow: source.sow } : {}),
    source,
  };
}
/** Who pays by the month first, then projects, then who has no pay yet, then who is gone. */
const rank = (c: ClientView) => (c.over ? 3 : !c.pay ? 2 : c.type === CLIENT.type.project ? 1 : 0);
