/**
 * The day to start looking for the next client (RN_BI, on top of Money), and what could change the plan.
 *
 *   Aim          what a member told Merlin beside their clients: how long winning one takes them, the day to be reminded, and
 *                how far they got in setting Money up. Kept inside their own Money record (MoneyBook.aim), so it is as private
 *                as the rest of it and goes with the account.
 *   winTime      1, 3 or 6 months as they said, or worked out from their own won deals once there are five
 *   startBy      the first short month that can still be filled in time, less that time. Never a day that has passed
 *   changesOf    the few things that could change the plan: a proposal, a client who can opt out, one who pays most of it
 *   aimNumbers   the four numbers over the chart, from the page's own twelve months
 *
 * Every amount is lib/moneyPage.ts's own. Pure: no I/O, safe in the browser.
 */
import { monthOf, plusMonths } from "./money";
import { moneyPage } from "./moneyPage";
import type { ClientView, Face, MoneyPage, MoveView, SourceClient } from "./moneyTypes";
import type { PipelineRec } from "./pipeline";
import { shortDay } from "./pipeline";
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

export type StartBy =
  /** Nothing pays by the month yet, or no goal: there is no month to look from. */
  | { k: "none" }
  | { k: "goal" }
  /** Every month ahead reaches the goal in the best case. */
  | { k: "met"; through: string }
  /** Only this month is short, and no client can be won in time for it: every month from the next one is covered. */
  | { k: "ahead"; from: string }
  /** Short from this month on without a break, only months nearer than a client can be won by are short, or the day is today. */
  | { k: "now"; short: string; by: number }
  | { k: "by"; day: string; short: string; by: number };
/** The first short month that can still be filled in time, less the time it takes to win a client. A shortage that is here already
 *  and runs on into that month has no day to wait for: now. */
export function startBy(page: Pick<MoneyPage, "today" | "empty" | "goal" | "months">, months: number): StartBy {
  if (page.empty) return { k: "none" };
  if (page.goal.cents === null) return { k: "goal" };
  const short = page.months.filter((m) => shortOf(m) > 0);
  if (!short.length) return { k: "met", through: page.months[page.months.length - 1].month };
  if (short.length === 1 && short[0] === page.months[0]) return { k: "ahead", from: page.months[1].month };
  const dayOf = (month: string) => `${plusMonths(month, -months)}-01`;
  const m = short.find((x) => dayOf(x.month) >= page.today);
  if (!m) return { k: "now", short: short[0].month, by: shortOf(short[0]) };
  const day = dayOf(m.month);
  if (page.months.slice(0, page.months.indexOf(m) + 1).every((x) => shortOf(x) > 0)) return { k: "now", short: short[0].month, by: shortOf(short[0]) };
  return day === page.today ? { k: "now", short: m.month, by: shortOf(m) } : { k: "by", day, short: m.month, by: shortOf(m) };
}
/** "May 1": a day in full. */
export const dayFull = (day: string, today: string): string => `${monthLong(day.slice(0, 7), today)} ${Number(day.slice(8, 10))}`;
/** Money's one headline. */
export function aimHead(s: StartBy, today: string): string {
  switch (s.k) {
    case "by":
      return `Start looking for a client by ${dayFull(s.day, today)}.`;
    case "now":
      return "Start looking for a client now.";
    case "ahead":
      return `Your goal is met from ${monthLong(s.from, today)}.`;
    case "met":
      return `Your goal is met through ${monthLong(s.through, today)}.`;
    case "goal":
      return "Set a goal to see when to start looking.";
    default:
      return "Add a client to see your next 12 months.";
  }
}

/* ---------- the four numbers ---------- */

/** Always this month and the eleven after it, a goal by the month, and no month over it hiding one under it. */
export interface AimNumbers {
  /** What they need a month, now or from the first month it starts. Null: no goal. */
  need: number | null;
  /** Months that have a goal, and how many reach it: in the best case, and by what is signed alone. */
  of: number;
  best: number;
  signedOnly: number;
  /** What is signed over the twelve months. */
  signed: number;
  /** The most any month misses the goal by, whether the short months differ, and which they are: "in Jan and from Aug". */
  short: { by: number; upTo: boolean; n: number; when: string } | null;
}
const monthShort = (m: string) => shortDay(`${m}-01`).split(" ")[0];
/** The short months in words: "from Aug", "Mar to May", "in Dec, Jan and from Aug". More than two stretches: how many months, and the first. */
function whenShort(months: MoneyPage["months"]): string {
  const runs: { from: number; to: number }[] = [];
  months.forEach((m, i) => {
    if (!shortOf(m)) return;
    const last = runs[runs.length - 1];
    if (last?.to === i - 1) last.to = i;
    else runs.push({ from: i, to: i });
  });
  const n = runs.reduce((k, r) => k + r.to - r.from + 1, 0);
  if (n === months.length) return "every month";
  if (runs.length > 2) return `in ${n} months, first ${monthShort(months[runs[0].from].month)}`;
  const name = (i: number) => monthShort(months[i].month);
  const say = runs.flatMap((r) => (r.to === months.length - 1 ? [`from ${name(r.from)}`] : r.to - r.from < 2 ? months.slice(r.from, r.to + 1).map((_, k) => name(r.from + k)) : [`${name(r.from)} to ${name(r.to)}`]));
  const words = say.length > 1 ? `${say.slice(0, -1).join(", ")} and ${say[say.length - 1]}` : say[0];
  return /^from| to /.test(say[0]) ? words : `in ${words}`;
}
export function aimNumbers(page: Pick<MoneyPage, "months" | "sum" | "goal">): AimNumbers {
  const goals = page.months.filter((m) => m.goal !== null);
  const by = goals.map(shortOf).filter((n) => n > 0);
  return {
    need: page.goal.cents,
    of: goals.length,
    best: goals.length - by.length,
    signedOnly: goals.filter((m) => m.committed >= m.goal!).length,
    signed: page.sum.committed,
    short: by.length ? { by: Math.max(...by), upTo: by.some((n) => n !== by[0]), n: by.length, when: whenShort(page.months) } : null,
  };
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

/** The page without one proposal, by the page's own code. */
const without = (page: MoneyPage, deal: string): MoneyPage => moneyPage({ ...page.source, deals: page.source.deals.filter((d) => d.id !== deal) });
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
  // The proposal that counts most: what the year is without it.
  const best = page.rows.filter((r) => r.kind === "deal" && r.sum > 0).sort((a, b) => b.sum - a.sum)[0];
  if (best) {
    const gone = without(page, best.id).months;
    // The first month that is short without it, and is not with it.
    const month = page.months.find((m, i) => !shortOf(m) && shortOf(gone[i]))?.month;
    const line = month ? `If they say no, short from ${monthLong(month, today)}` : `If they say no, ${dollarsOf(best.sum)} less in 12 months`;
    out.push({ key: `deal:${best.id}`, k: "deal", face: best.face, client: null, deal: best.id, line, button: { label: "Draft check-in", act: "followUp" }, move: moves.find((m) => m.deal === best.id) ?? null });
  }
  // The client who can leave soonest.
  const leave = page.clients.filter((c) => c.optOut && !c.leaving && c.pay).sort((a, b) => a.optOut!.day.localeCompare(b.optOut!.day) || b.cents - a.cents);
  const outNow = leave[0];
  const share = sharesOf(page)[0];
  if (outNow) out.push({ key: `out:${outNow.id}`, k: "out", face: outNow.face, client: outNow.id, deal: null, line: `Can opt out until ${outNow.optOut!.words}`, button: outNow.next, move: moves.find((m) => m.client === outNow.id) ?? null });
  if (share && share.pct >= MOST * 100 && sharesOf(page).length > 1 && share.id !== outNow?.id) {
    const c = page.clients.find((x) => x.id === share.id)!;
    out.push({ key: `share:${c.id}`, k: "share", face: c.face, client: c.id, deal: null, line: `${share.pct}% of what clients pay you`, button: c.next, move: moves.find((m) => m.client === c.id) ?? null });
  }
  // Then whatever else waits for the member, one line for one company.
  for (const m of moves) {
    if (out.length >= CHANGES_SHOW) break;
    if (!m.face || out.some((c) => (m.client && c.client === m.client) || (m.deal && c.deal === m.deal))) continue;
    out.push({ key: m.id, k: "move", face: m.face, client: m.client, deal: m.deal, line: m.label, button: m.buttons[0] ?? null, move: m });
  }
  return out.slice(0, CHANGES_SHOW);
}
export const changesTitle = (n: number): string => (n === 0 ? "Nothing on file could change your plan." : n === 1 ? "1 thing could change your plan." : `${n} things could change your plan.`);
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
  return { text: c.line.replace(/^Committed to/, "Signed to").replace(/^Project, ends/, "Project ends"), hot: false };
}
/** A client's own headline in the panel, and the tab over it. */
export function clientHead(c: ClientView, today: string): { tag: string | null; title: string } {
  if (c.leaving) return { tag: null, title: `${c.face.short}'s last day is ${c.leaving.words}.` };
  if (c.over || !c.pay) return { tag: null, title: c.title };
  if (c.optOut && (soon(c.optOut.day, today) || !c.committedTo)) return { tag: soon(c.optOut.day, today) ? leftWords(c.optOut.day, today) : null, title: `${c.face.short} can opt out until ${c.optOut.words}.` };
  if (c.committedTo && c.type !== "Project") return { tag: null, title: `${c.face.short} is signed to ${c.committedTo.words}.` };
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
