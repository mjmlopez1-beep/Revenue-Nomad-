/**
 * What to add to the proposals, and by when (RN_BI, on top of Money), and what could change the plan.
 *
 *   Aim          what a member told Merlin beside their clients: how long winning one takes them, the day to be reminded, and
 *                how far they got in setting Money up. Kept inside their own Money record (MoneyBook.aim), so it is as private
 *                as the rest of it and goes with the account.
 *   winTime      1, 3 or 6 months as they said, or worked out from their own won deals once there are five
 *   startBy      the first short month that can still be filled in time, less that time. Never a day that has passed
 *   toAdd        what to add to the proposals and by when, from the gap without them, said the same on the chart, in the bell and
 *                at the assistant's
 *   changesOf    the few things that could change the plan: a proposal, a client who can opt out, one who pays most of it
 *   aimNumbers   the four numbers over the chart, from the page's own twelve months
 *   addsWords    "$2,500 a month starting in January.": what a save did, from the page before it and the page after it
 *
 * Every amount is lib/moneyPage.ts's own. Pure: no I/O, safe in the browser.
 */
import { monthOf, plusMonths } from "./money";
import { moneyPage } from "./moneyPage";
import type { ClientView, Face, MoneyPage, MoveView, SourceClient } from "./moneyTypes";
import type { PipelineRec } from "./pipeline";
import { shortDay } from "./pipeline";
import { opens } from "./moneyWords";
import { monthLong } from "./dealNext";

/** Months it takes to win a client: 1, 3 or 6, or 0 for "Not sure". */
export type WinMonths = 0 | 1 | 3 | 6;
export const WIN_CHOICES: readonly { k: WinMonths; t: string }[] = [
  { k: 1, t: "1 month" },
  { k: 3, t: "3 months" },
  { k: 6, t: "6 months" },
  { k: 0, t: "Not sure" },
];
/** Set-up: the example (0), clients (1), deals (2), the goal (3), or done with it. */
export type SetupStep = 0 | 1 | 2 | 3;
export interface Aim {
  win?: WinMonths;
  /** "Remind me": the day a line comes to their bell. */
  remind?: string;
  /** The reminder has rung. */
  rang?: true;
  setup?: { step: SetupStep; done?: true };
}
declare module "./moneyTypes" {
  interface MoneyBook {
    /** RN_BI: lib/moneyAim.ts. */
    aim?: Aim;
  }
}

/** Until the member says, and until their own deals do. */
export const WIN_USUAL = 3;
/** This many won deals say how long it takes by themselves. */
export const WIN_ENOUGH = 5;

/** How many months a deal took, from the day it was a target to the day it was won. Null: it was put in as won already. */
function tookOf(r: Pick<PipelineRec, "stage" | "dates" | "createdAt">): number | null {
  const [from, to] = [(r.dates.reach ?? r.dates.sent ?? r.createdAt).slice(0, 10), r.dates.won?.slice(0, 10)];
  if (r.stage !== "won" || !to || to <= from) return null;
  return (Date.parse(to) - Date.parse(from)) / 86_400_000 / 30.4;
}
/** How long winning a client takes, in whole months, and who says so: the member, their won deals, or nobody yet. */
export function winTime(aim: Aim | null | undefined, deals: readonly Pick<PipelineRec, "stage" | "dates" | "createdAt">[] = []): { months: number; by: "said" | "deals" | "usual" } {
  if (aim?.win) return { months: aim.win, by: "said" };
  const took = deals.map(tookOf).filter((n): n is number => n !== null).sort((a, b) => a - b);
  if (took.length < WIN_ENOUGH) return { months: WIN_USUAL, by: "usual" };
  const mid = took.length % 2 ? took[(took.length - 1) / 2] : (took[took.length / 2 - 1] + took[took.length / 2]) / 2;
  return { months: Math.min(12, Math.max(1, Math.round(mid))), by: "deals" };
}

/** A month's best case under its goal, by how much. 0: it reaches it, or has no goal. */
export const shortOf = (m: Pick<MoneyPage["months"][number], "goal" | "best">): number => (m.goal === null ? 0 : Math.max(0, m.goal - m.best));

/** The gap the plan is about: the month it is measured in and how much it is a month, and every short month there is. */
interface Short {
  /** The month it is about: the first short one a client won now would pay in, else the last short one. */
  at: string;
  by: number;
  /** How many of the months ahead are short, and of how many. */
  count: number;
  of: number;
  /** They all miss it by the same amount. */
  even: boolean;
  /** They are this month and the ones right after it, with none between them covered: the last of them. */
  through?: string;
}
/** `who`: the proposals, by name, that the months said to be covered count on. */
export type StartBy =
  /** Nothing pays by the month yet, or no goal: there is no month to look from. */
  | { k: "none" }
  | { k: "goal" }
  /** Every month ahead reaches the goal in the best case. */
  | { k: "met"; through: string; who?: string[] }
  /** Only this month is short, and no client can be won in time for it: every month from the next one is covered. */
  | ({ k: "ahead"; from: string } & Short)
  /** Short from this month on without a break, only months nearer than a client can be won by are short, or the day is today. */
  | ({ k: "now" } & Short)
  /** `hole`: a month before that one is short too, too near to fill. */
  | ({ k: "by"; day: string; hole: boolean; who?: string[] } & Short);
/** The day to start on to win a client for `month`. */
const winBy = (month: string, months: number): string => `${plusMonths(month, -months)}-01`;
/** The first short month that can still be filled in time, less the time it takes to win a client. A shortage that is here already
 *  and runs on into that month has no day to wait for: now. */
export function startBy(page: Pick<MoneyPage, "today" | "empty" | "goal" | "months"> & Partial<Pick<MoneyPage, "rows">>, months: number): StartBy {
  if (page.empty) return { k: "none" };
  if (page.goal.cents === null) return { k: "goal" };
  const short = page.months.filter((m) => shortOf(m) > 0);
  /** Who has to sign for the months from `a` up to `z` to be covered as the headline says. */
  const onlyIf = (a: number, z: number): { who?: string[] } => {
    const on = page.months.map((_, i) => i).filter((i) => i >= a && i < z && onlySigned(page.months[i]));
    const who = [...new Set((page.rows ?? []).filter((r) => on.some((i) => signsIn(r, i) > 0)).map((r) => r.face.short))];
    return who.length ? { who } : {};
  };
  const end = page.months[page.months.length - 1];
  if (!short.length) return { k: "met", through: end.month, ...onlyIf(0, page.months.length) };
  const dayOf = (month: string) => winBy(month, months);
  // A client won from today on pays from this month on.
  const m = short.find((x) => dayOf(x.month) >= page.today) ?? null;
  const at = m ?? short[short.length - 1];
  const by = shortOf(at);
  const gap: Short = {
    at: at.month,
    by,
    count: short.length,
    of: page.months.length,
    even: short.every((x) => Math.abs(shortOf(x) - by) <= 100),
    ...(short.every((x, i) => x === page.months[i]) ? { through: short[short.length - 1].month } : {}),
  };
  if (short.length === 1 && short[0] === page.months[0]) return { k: "ahead", from: page.months[1].month, ...gap };
  if (!m) return { k: "now", ...gap };
  const day = dayOf(m.month);
  const before = page.months.slice(0, page.months.indexOf(m));
  if (day === page.today || before.every((x) => shortOf(x) > 0)) return { k: "now", ...gap };
  return { k: "by", day, hole: before.some((x) => shortOf(x) > 0), ...onlyIf(0, before.length), ...gap };
}

/* ---------- what to add to the proposals ---------- */

/** How many of the proposals that are out are taken to sign: half (owner, Dec 29, 2026). The same for every member. */
export const CLOSE_RATE = 0.5;
export const CLOSE_SAY = "Assumes half your proposals sign.";
/** Said in steps of $500. */
const ROUND_UP = 50_000;
/** What waits for a signature brings in month `k` of a row: a proposal, or an agreement on file that is not signed. */
const signsIn = (r: MoneyPage["rows"][number], k: number): number => (r.kind === "deal" ? r.cells[k].forecast : (r.cells[k].signs ?? 0));
/**
 * What to add to the proposals that are out, a month, and by when. Best case counts every proposal; this does not (owner, Dec 29,
 * 2026): the gap is each month's goal less what is signed and renews, over CLOSE_RATE, less what the proposals out already would
 * bring in that month. It is about the first such month a client can still be won for (`months`: how long that takes) that half
 * of the proposals out do not cover.
 *
 * A proposal takes something off only if it still pays in the last month of the twelve that is short without proposals, or the gap
 * would be back when it ends. The time after its term counts as paying where the member said it goes on: month to month, or it
 * renews. Not where it ends, or where nobody said.
 *
 * Projects paid once, deals taken out of Money and those in doubt are in no row's months, so they count for nothing. `day` null:
 * now. 0: enough are out. Null: no goal, or nothing is short without them that a client can be won for.
 */
export function toAdd(page: Pick<MoneyPage, "today" | "empty" | "goal" | "months" | "rows">, months: number): { cents: number; day: string | null } | null {
  const sure = page.months.map((m) => ({ ...m, best: m.best - m.pipeline }));
  const s = startBy({ ...page, months: sure }, months);
  if (s.k !== "now" && s.k !== "by") return null;
  const last = sure.reduce((at, m, k) => (shortOf(m) > 0 ? k : at), 0);
  const out = page.rows.filter((r) => signsIn(r, last) > 0);
  const need = sure.map((m, i) => (shortOf(m) ? Math.max(0, Math.ceil(Math.round(shortOf(m) / CLOSE_RATE - out.reduce((n, r) => n + signsIn(r, i), 0)) / ROUND_UP) * ROUND_UP) : 0));
  const dayOf = (i: number) => winBy(sure[i].month, months);
  const at = need.findIndex((n, i) => n > 0 && dayOf(i) >= page.today);
  // The proposals out cover every month a client can still be won for. Where all the short ones are too near for that: the last of them, now.
  if (at < 0) return { cents: sure.some((m, i) => shortOf(m) > 0 && dayOf(i) >= page.today) ? 0 : (need.filter((n) => n > 0).pop() ?? 0), day: null };
  return { cents: need[at], day: dayOf(at) === page.today || need.slice(0, at).every((n) => n > 0) ? null : dayOf(at) };
}
/** "Add $15,000/mo to proposal pipeline by May 1". `short`: "Add $15,000/mo", where there is no room for more. */
export function addWords(a: { cents: number; day: string | null }, today: string, short = false): string {
  if (!a.cents) return "Enough proposals are out";
  return `Add ${dollarsOf(a.cents)}/mo${short ? "" : ` to proposal pipeline${a.day ? ` by ${dayFull(a.day, today)}` : ""}`}`;
}
/** "May 1": a day in full. */
export const dayFull = (day: string, today: string): string => `${monthLong(day.slice(0, 7), today)} ${Number(day.slice(8, 10))}`;
/** " if Larkfield signs". A month that only a proposal covers is never said to be covered without it. */
const ifSign = (who: string[] | undefined): string => (!who ? "" : who.length === 1 ? ` if ${who[0]} signs` : " if your proposals sign");
/**
 * Which months are short, in one sentence that never skips one (owner, Dec 31, 2026): a gap in August is not "from August" while this
 * month is short too.
 */
function shortHead(s: Short, today: string): string {
  const by = dollarsOf(s.by);
  if (s.count === 1) return `You're ${by} short of your goal in ${monthLong(s.at, today)}.`;
  if (s.count === s.of) return s.even ? `You're ${by} a month short of your goal.` : "You're short of your goal every month.";
  if (s.even && s.through) return `You're ${by} a month short of your goal through ${monthLong(s.through, today)}.`;
  return `You're short of your goal in ${s.count} of the next ${s.of} months.`;
}
/** Money's one headline: the fact. What to do about it is on the chart (addWords). */
export function aimHead(s: StartBy, today: string): string {
  switch (s.k) {
    case "by":
      return s.hole || s.count === 1 ? shortHead(s, today) : `You're covered until ${monthLong(s.at, today)}${ifSign(s.who)}.`;
    case "now":
    case "ahead":
      return shortHead(s, today);
    case "met":
      return `You hit your goal through ${monthLong(s.through, today)}${ifSign(s.who)}.`;
    case "goal":
      return "Set a goal to see your gap.";
    default:
      return "Add a client to see your next 12 months.";
  }
}

/* ---------- the three totals under the chart ---------- */

/** At its goal only if a proposal that is out is signed: never said as reached (owner, Dec 31, 2026). */
export const onlySigned = (m: Parameters<typeof shortOf>[0] & { pipeline: number }): boolean => m.goal !== null && !shortOf(m) && shortOf({ ...m, best: m.best - m.pipeline }) > 0;

/**
 * Committed, Best case and the gap to the goal, month by month: the lines at the foot of the chart (owner, Dec 31, 2026). Each one's
 * twelve months add up to its number above the chart (aimNumbers), to the cent: both are these same months. The gap is by shortOf, so a
 * month over the goal is 0 and never pays for a short one. Null: no goal that month.
 */
export const totalsOf = (page: Pick<MoneyPage, "months">): { committed: number[]; best: number[]; gap: (number | null)[]; /** The months with no gap only if a proposal signs. */ maybe: boolean[] } => ({
  committed: page.months.map((m) => m.committed),
  best: page.months.map((m) => m.best),
  gap: page.months.map((m) => (m.goal === null ? null : shortOf(m))),
  maybe: page.months.map(onlySigned),
});

/* ---------- the four numbers ---------- */

/** The next twelve months, this one first, and what was earned this year (owner, Dec 29, 2026: Committed, Best case, Gap to goal, Earned YTD). */
export interface AimNumbers {
  /** What is signed. */
  committed: number;
  /** Committed, every client staying at today's price, and every proposal that is out. */
  best: number;
  /** The part of it that is from proposals. */
  sign: number;
  /** Each month's goal less that month's best case, the short months only, added up. Null: no goal. */
  gap: { cents: number; months: number } | null;
  /** The goal of all the months that have one, added up. */
  goal: number;
  /** What a full bar stands for, the same for all four. */
  most: number;
  earned: MoneyPage["earned"];
}
export function aimNumbers(page: Pick<MoneyPage, "months" | "sum" | "goal" | "earned">): AimNumbers {
  const goals = page.months.filter((m) => m.goal !== null);
  const short = goals.map(shortOf).filter((n) => n > 0);
  const add = (list: readonly number[]) => list.reduce((n, x) => n + x, 0);
  const goal = add(goals.map((m) => m.goal!));
  const { committed, best, pipeline } = page.sum;
  return {
    committed,
    best,
    sign: pipeline,
    gap: page.goal.cents === null || !goals.length ? null : { cents: add(short), months: short.length },
    goal,
    most: Math.max(goal, best, page.earned.cents),
    earned: page.earned,
  };
}

/* ---------- what a save did ---------- */

/**
 * What changed in the twelve months between two pages, in one sentence: "$2,500 a month starting in January." for a new client or
 * proposal, "Adds $500 a month, starting this month." for a price that went up, "Adds $15,000 in March." for a project, "You lose
 * $1,000 a month, starting in June.". What waits for a signature says "if they sign", and taking it off says "Your best case drops $2,500 a month". The first month it shows in, at its size there. Null: nothing did.
 */
export function addsWords(was: Pick<MoneyPage, "months" | "rows">, now: Pick<MoneyPage, "months" | "today" | "rows">): string | null {
  const before = new Map(was.months.map((m) => [m.month, m]));
  const diff = (of: (m: MoneyPage["months"][number]) => number) => now.months.flatMap((m) => ((b) => (b && Math.abs(of(m) - of(b)) > 100 ? [{ month: m.month, by: of(m) - of(b) }] : []))(before.get(m.month)));
  const [steady] = diff((m) => m.best);
  const [once] = diff((m) => m.once + m.onceMaybe);
  const d = steady ?? once;
  if (!d) return null;
  const month = monthLong(d.month, now.today);
  // A gain waits when proposals bring all of it. A loss does when it is the proposal's money and nothing else moved: a proposal signed for less is a real loss.
  const signs = diff((m) => (steady ? m.pipeline : m.onceMaybe)).some((x) => x.month === d.month && (d.by > 0 ? x.by > 0 && x.by >= d.by - 100 : Math.abs(x.by - d.by) <= 100)) ? " if they sign" : "";
  const sum = dollarsOf(Math.round(Math.abs(d.by) / 100) * 100);
  // Pay nobody signed was only ever in Best case, so that is what gets smaller: they lose nothing.
  if (!steady) return d.by > 0 ? `Adds ${sum} in ${month}${signs}.` : signs ? `Your best case drops ${sum} in ${month}.` : `You lose ${sum} in ${month}.`;
  const when = `starting ${d.month === now.today.slice(0, 7) ? "this month" : `in ${month}`}`;
  if (d.by < 0) return `${signs ? "Your best case drops" : "You lose"} ${sum} a month, ${when}.`;
  // All of what a new one pays, or the difference on one that was there.
  return now.rows.length > was.rows.length ? `${sum} a month ${when}${signs}.` : `Adds ${sum} a month${signs}, ${when}.`;
}

/* ---------- what could change the plan ---------- */

export interface Change {
  key: string;
  k: "deal" | "out" | "share" | "move";
  face: Face;
  client: string | null;
  deal: string | null;
  line: string;
  /** The button, and what it does: the move's own, or the client's. */
  button: { label: string; act: MoveView["buttons"][number]["act"]; months?: number } | null;
  move: MoveView | null;
}
/** A client who pays this much of a month or more is named for it. */
const MOST = 0.5;
export const CHANGES_SHOW = 3;

/** What a month's clients pay, as shares of it: whole percents, largest first. */
export function sharesOf(page: Pick<MoneyPage, "clients">): { id: string; face: Face; cents: number; pct: number }[] {
  const pay = page.clients.filter((c) => c.pay && !c.over && c.type !== "Project" && c.cents > 0).sort((a, b) => b.cents - a.cents || a.face.name.localeCompare(b.face.name));
  const all = pay.reduce((n, c) => n + c.cents, 0);
  const out = pay.map((c) => ({ id: c.id, face: c.face, cents: c.cents, pct: Math.floor((c.cents / all) * 100) }));
  // Whole percents that come to a hundred: what rounding left goes to the ones that lost most by it.
  const left = 100 - out.reduce((n, s) => n + s.pct, 0);
  [...out].sort((a, b) => (((b.cents / all) * 100) % 1) - (((a.cents / all) * 100) % 1)).slice(0, all ? left : 0).forEach((s) => s.pct++);
  return out;
}

export function changesOf(page: MoneyPage): Change[] {
  const { today } = page;
  const moves = [...page.moves, ...(page.more?.moves ?? [])];
  const out: Change[] = [];
  // The proposal that would bring most.
  const best = page.rows.filter((r) => r.kind === "deal" && r.sum > 0).sort((a, b) => b.sum - a.sum)[0];
  if (best) out.push({ key: `deal:${best.id}`, k: "deal", face: best.face, client: null, deal: best.id, line: `Worth ${dollarsOf(best.sum)}`, button: { label: "Write a check-in", act: "followUp" }, move: moves.find((m) => m.deal === best.id) ?? null });
  // The client who can leave soonest.
  const leave = page.clients.filter((c) => c.optOut && !c.leaving && c.pay).sort((a, b) => a.optOut!.day.localeCompare(b.optOut!.day) || b.cents - a.cents);
  const outNow = leave[0];
  const share = sharesOf(page)[0];
  if (outNow) out.push({ key: `out:${outNow.id}`, k: "out", face: outNow.face, client: outNow.id, deal: null, line: `Can opt out until ${outNow.optOut!.words}`, button: outNow.next, move: moves.find((m) => m.client === outNow.id) ?? null });
  if (share && share.pct >= MOST * 100 && sharesOf(page).length > 1 && share.id !== outNow?.id) {
    const c = page.clients.find((x) => x.id === share.id)!;
    out.push({ key: `share:${c.id}`, k: "share", face: c.face, client: c.id, deal: null, line: `${share.pct}% of your income`, button: c.next, move: moves.find((m) => m.client === c.id) ?? null });
  }
  // Then whatever else waits for the member, one line for one company.
  for (const m of moves) {
    if (out.length >= CHANGES_SHOW) break;
    if (!m.face || out.some((c) => (m.client && c.client === m.client) || (m.deal && c.deal === m.deal))) continue;
    out.push({ key: m.id, k: "move", face: m.face, client: m.client, deal: m.deal, line: m.label, button: m.buttons[0] ?? null, move: m });
  }
  return out.slice(0, CHANGES_SHOW);
}
export const changesTitle = (n: number): string => (n === 0 ? "Nothing to watch right now." : n === 1 ? "1 thing to watch." : `${n} things to watch.`);
export const dollarsOf = (cents: number): string => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: cents % 100 ? 2 : 0 })}`;

/** "Client since 2025": the year of the first agreement on file. Null when none says when it began. */
export function sinceOf(c: Pick<SourceClient, "terms"> | undefined): string | null {
  const days = (c?.terms ?? []).map((t) => t.start ?? t.signed).filter((d): d is string => !!d).sort();
  return days.length ? days[0].slice(0, 4) : null;
}
/** "18 days left", for a day to opt out that is a month away or less. */
export function leftWords(day: string, today: string): string {
  const n = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  return n < 0 ? shortDay(day) : n === 0 ? "Last day today" : n === 1 ? "1 day left" : n <= 60 ? `${n} days left` : `Until ${shortDay(day)}`;
}
/** A last day to opt out this near is said in the color for attention. */
const SOON_DAYS = 30;
const soon = (day: string, today: string): boolean => Date.parse(day) - Date.parse(today) <= SOON_DAYS * 86_400_000;
/** Where a client stands, in one line of the table. `hot`: a day to act by is near. */
export function standOf(c: ClientView, today: string): { text: string; hot: boolean } {
  if (c.pay && !c.over && !c.leaving && !c.paused && c.optOut && soon(c.optOut.day, today)) return { text: `Can opt out until ${shortDay(c.optOut.day)}`, hot: true };
  return { text: c.line, hot: false };
}
/** A client's own headline in the panel, and the tab over it. */
export function clientHead(c: ClientView, today: string): { tag: string | null; title: string } {
  if (c.leaving) return { tag: null, title: `${opens(c.face.short)}'s last day is ${c.leaving.words}.` };
  if (c.over || !c.pay) return { tag: null, title: c.title };
  if (c.optOut && (soon(c.optOut.day, today) || !c.committedTo)) return { tag: soon(c.optOut.day, today) ? leftWords(c.optOut.day, today) : null, title: `${opens(c.face.short)} can opt out until ${c.optOut.words}.` };
  if (c.committedTo && c.type !== "Project") return { tag: null, title: /^Contract ends/.test(c.line) ? `${opens(c.face.short)}'s contract ends ${c.committedTo.words}.` : `${opens(c.face.short)} is committed through ${c.committedTo.words}.` };
  return { tag: null, title: c.title };
}

/* ---------- the example of the first visit ---------- */

const lastOf = (month: string): string => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
/** A made-up year, as the member's own would look on this day: every name in it is invented. */
export function examplePage(today: string): MoneyPage {
  const now = monthOf(today);
  const next = plusMonths(now, 1);
  const at = `${today}T09:00:00.000Z`;
  return moneyPage({
    today,
    clients: [
      { id: "ex-1", name: "Coppervale Health", from: "typed", at, terms: [{ id: "ex-1t", kind: "retainer", cents: 850_000, start: `${plusMonths(now, -3)}-01`, until: lastOf(plusMonths(now, 2)), then: "monthly", notice: 30 }] },
      { id: "ex-2", name: "Norwood Dental", from: "typed", at, terms: [{ id: "ex-2t", kind: "retainer", cents: 400_000, start: `${plusMonths(now, -4)}-01`, next: `${next}-01`, notice: 0 }] },
    ],
    deals: [{ id: "ex-3", name: "Larkfield Energy", cents: 1_200_000, start: next, months: 6 }],
    goal: [{ from: now, cents: 2_000_000 }],
    suggestions: [],
    later: {},
    drafts: [],
  });
}
