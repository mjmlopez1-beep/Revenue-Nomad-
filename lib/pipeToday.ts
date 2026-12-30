/**
 * The new Pipeline's screens as data (RN_PIPE2, owner-approved Dec 24, 2026): what is due today, a stage's cards, one deal's
 * page and the closed deals. A phone and a computer draw the same rows, so they can't disagree, and scripts/test-pipe2.mts
 * reads every word with no browser.
 *
 *   todayCards          one ranked list: due today (calls, reminders, check-backs), waiting on the member, late, a follow-up
 *                       due today, not started
 *   boardOf, closedOf   a stage's deals, late first, each with its one line; the closed ones, with why and when to check back
 *   dealCard, historyOf, facesOf   one deal's own page
 *   moneyDealOf, uncountedOf       what a proposal adds to the money engine (lib/money.ts), and the ones that can't count yet
 *
 * What comes next on a deal, and its sentence, are lib/dealNext.ts's (dealNext, stepCard): this file only says what is due, in
 * which order, and which buttons go with it. Days are the member's own (`today`, `day`: lib/localDay.ts).
 *
 * Pure: no I/O, relative imports only, safe in the browser.
 */
import { firstOrFormer } from "./formerName";
import { callDay, callOf, dayNear, daysFrom, dealNext, factsOf, monthLong, onDay, stepCard, timeWords, type NextFacts, type NextKey } from "./dealNext";
import { agreementOf, lastOf, monthOfDeal, priceWords, shiftMore, startsApart, wonSays, type DealSays } from "./dealMore";
import { dealMonths, isMonth, monthOf, monthsApart, plusDays, plusMonths, sameDay, type AfterTerm, type MoneyDeal } from "./money";
import { memberTimeZone } from "./localDay";
import { CALL_WORDS, LOST_WORDS, MAIN_PERSON, OPEN_STAGES, STAGE_WORDS, THEN_SAY, inDoubt, isOpen, noteKey, payWords, shortDay, startNow, type DealFace, type PipelineRec, type Stage } from "./pipeline";

/** The member's own calendar day of a moment (ISO). One formatter for the whole list: a new one for every date of 500 deals takes a second. */
export function dayReader(tz: string = memberTimeZone()): (iso: string) => string {
  let f: Intl.DateTimeFormat | null = null;
  try {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  } catch {
    f = null;
  }
  const seen = new Map<string, string>();
  return (iso) => {
    const had = seen.get(iso);
    if (had) return had;
    const at = Date.parse(iso);
    let out = iso.slice(0, 10);
    if (f && iso.length > 10 && Number.isFinite(at)) {
      const p = f.formatToParts(new Date(at));
      const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
      out = `${get("year")}-${get("month")}-${get("day")}`;
    }
    seen.set(iso, out);
    return out;
  };
}

export interface Ctx {
  today: string;
  day: (iso: string) => string;
  /** A company's way in as a button says it ("Ask Dana"), when the page has its record. */
  way?: (company: string) => string | null;
  /** Someone the member knows can open the door there: suggested first. */
  warm?: (company: string) => boolean;
  /** The minutes since midnight on the member's clock: a call today is over an hour after it starts. */
  min?: number | null;
  /** What a company the member has not opened may be called ("A SaaS company"), and what else is free to say about it ("51-200 people, Colorado"). */
  locked?: (company: string) => { title: string; facts: string } | null;
  /** The Money page is on too: a card may say what it does not count. */
  money?: boolean;
}

/** What a tap does. The page knows how; this file knows which. */
export type TapGo =
  /** Open the draft for this step: a follow-up, a check-in, an answer, a nudge. */
  | "write"
  /** The first note, along the company's way in. */
  | "first"
  /** What the introducer wrote. */
  | "read"
  | "open"
  | "deal"
  | "log"
  | "meet"
  | "paper"
  | "signed"
  | "month"
  | "lose"
  /** Pick a day: a reminder, or the day to check back on a closed deal. */
  | "day"
  | "backday"
  | "replied"
  | "pick"
  | "clear"
  /** Deals whose start month passed: one at a time, or all kept in this month. */
  | "each"
  | "keep"
  | "reopen"
  | "win";
export interface Tap {
  t: string;
  go: TapGo;
}
/** What "Already did it" does: said at once (step, remind, back, track, log, keep, wrote), or a page that asks one thing first (call, terms, list; sign: when work starts). */
export type DidGo = "step" | "remind" | "back" | "sign" | "track" | "log" | "keep" | "wrote" | "call" | "terms" | "list";
export type Tone = "hot" | "due" | "quiet";
export interface TodayCard {
  key: string;
  /** 1 due today, 2 waiting on the member, 3 late, 4 a follow-up due today, 5 not started. */
  rank: 1 | 2 | 3 | 4 | 5;
  /** Inside a rank: the higher first. */
  order: number;
  step: NextKey | "remind" | "back" | "track" | "group" | "start";
  rec: PipelineRec | null;
  /** Several deals on one card (their start month passed together). */
  recs?: PipelineRec[];
  label: string;
  tone: Tone;
  title: string;
  line?: string;
  taps: Tap[];
  /** Null on a card about a month that passed: its own buttons are the answers, "They signed" first. */
  did: { t: string; go: DidGo } | null;
}

export const ALREADY = "Already did it";
const PICK_A_DAY: Tap = { t: "Pick a day", go: "day" };
export const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const first = (s: string | null | undefined) => String(s ?? "").trim().split(/\s+/)[0] ?? "";
const ago = (day: string, today: string) => {
  const n = daysFrom(day, today);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
};
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** A day on a small card: "today", "tomorrow", "Mon" in the week ahead, else "Jan 11". */
export function dayShort(day: string, today: string): string {
  const n = daysFrom(today, day);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  return n > 1 && n < 7 ? DOW[new Date(`${day}T00:00:00Z`).getUTCDay()] : shortDay(day);
}

const facts = (r: PipelineRec, x: Ctx): NextFacts => factsOf(r, { today: x.today, min: x.min, lastOut: r.lastOut ?? null, way: x.way?.(r.company) ?? null });
/** What came in from the other side last, a call where they asked for a proposal or said yes included: a reminder set before it is no longer the reason to wait. */
const newsAt = (r: PipelineRec) => [r.dates.replied, r.intro?.repliedAt, r.paper?.signedAt, ...(r.calls ?? []).filter((c) => c.how === "proposal" || c.how === "yes").map((c) => c.at)].filter((v): v is string => !!v).sort().pop() ?? "";
/** The member said "not before that day", and nothing has come in since. */
export const setAside = (r: PipelineRec, today: string): boolean => !!r.remind && r.remind.day > today && newsAt(r) <= r.remind.at;
/** The steps that are due on the deal's own day, never by themselves. */
const FOLLOWS: readonly NextKey[] = ["nudge", "ask", "follow", "book", "send", "check", "again", "signed"];
/** A target with nothing out: no note, and no intro asked for. */
export const notStarted = (r: PipelineRec): boolean => r.stage === "reach" && (!r.intro || r.intro.status === "declined");
/** Days a target has waited: since it was added, or since the member last did something there. */
export const targetAge = (r: PipelineRec, x: Ctx): number => Math.max(0, daysFrom([x.day(r.dates.reach ?? r.createdAt), r.lastOut ? x.day(r.lastOut) : ""].sort().pop()!, x.today));
/** From this many days with no note a target is old: its card turns gold, and "Clear old ones" ticks it. */
export const OLD_TARGET_DAYS = 14;

/** What a price comes to on a screen: "$9,000", "$15,000 once". Null: none yet. */
export function priceOf(r: Pick<PipelineRec, "stage" | "value" | "once" | "won" | "more">): string | null {
  if (r.stage === "won" && r.won) return r.won.project ? payWords(r.won) : dollars(r.won.monthly);
  if (r.once) return `${dollars(r.once)} once`;
  // By the hour or the day with nobody saying how many: the price itself.
  return r.value ? dollars(r.value) : r.more?.by ? priceWords(r) : null;
}
/** "January 15", or "January 15, 2029" past the year ahead. */
export const dayWords = (day: string, today: string): string => ((m) => (/ \d{4}$/.test(m) ? m.replace(/ (\d{4})$/, ` ${Number(day.slice(8))}, $1`) : `${m} ${Number(day.slice(8))}`))(monthLong(monthOf(day), today));
/**
 * What a deal pays and when it runs: "$12,000 a month, March to August." With no start month yet, how long it runs ("$12,000 a
 * month for 6 months."). What comes after those months is a sentence of its own. `now`: the months are not the ones it began with ("... now runs from December to May."). Null with no price.
 */
export function payLine(d: DealSays, start: string | null, today: string, now = false): string | null {
  // The exact days of a deal move along with another month to start in.
  const p = d.more ? { ...d, more: shiftMore(d.more, startsApart(d.start, start)) } : d;
  const from = start && isMonth(start) ? monthLong(start, today) : null;
  const when = (words: string) => ` ${now ? "now runs " : ""}${words}`;
  if (p.once) return `${dollars(p.once)} once${from ? ` ${now ? "now counts " : ""}in ${from}` : ""}.`;
  const month = priceWords(p);
  if (!month) return null;
  const then = p.months && p.then && (p.then !== "ends" || !p.more?.to) ? ` ${THEN_SAY[p.then]}.` : "";
  if (!from) return `${month}${p.months ? ` for ${count(p.months, "month")}` : ""}.${then}`;
  const first = p.more?.from ? dayWords(p.more.from, today) : from;
  if (!p.months) return `${month}${when(`from ${first}`)}.`;
  const last = p.more?.from || p.more?.to ? dayWords(lastOf({ ...p, start })!, today) : monthLong(plusMonths(start!, p.months - 1), today);
  return p.months === 1 && first === from && last === from ? `${p.more?.by ? month : dollars(p.value!)} ${now ? "now counts in" : "for"} ${from}.${then}` : `${month}${when(`from ${first} to ${last}`)}.${then}`;
}
/** What a proposal says under its price, one short line each: when it runs, what comes after, and what was added under "More terms". */
export function termLines(r: DealSays, start: string | null, today: string): string[] {
  const m = r.more ? shiftMore(r.more, startsApart(r.start, start)) : {};
  if (!start) return priceWords(r) ? ["No start month yet"] : [];
  const first = m.from ? dayWords(m.from, today) : monthLong(start, today);
  const days = m.from || m.to ? lastOf({ ...r, start, more: m }) : null;
  return [
    `From ${first}${days ? ` to ${dayWords(days, today)}` : !r.once && r.months ? ` for ${count(r.months, "month")}` : ""}`,
    ...(!r.once && r.months && r.then ? [THEN_SAY[r.then]] : []),
    ...(r.once && (m.pays ?? 1) > 1 ? [count(m.pays!, "payment")] : []),
    ...(m.by === "hour" || m.by === "day" ? [m.many ? `${count(m.many, m.by)} a month` : m.by === "hour" ? "Hours a month not said yet" : "Days a month not said yet"] : []),
    ...(m.later ? [`${priceWords({ value: m.later.price, ...(m.by ? { more: { by: m.by, price: m.later.price } } : {}) })} from ${monthLong(m.later.from, today)}`] : []),
    ...(m.notice ? [`${count(m.notice, "day")} of notice`] : []),
    ...(m.extra ? [m.extra] : []),
  ];
}
/** Where a moved proposal runs now: "$12,000 a month now runs from March to August." Null with no price. */
export const runsWords = (r: PipelineRec, today: string): string | null => ((s) => (s ? payLine(r, s.start, today, true) : null))(startNow(r, today));
/** What a win is, under the months to pick from: what it pays and for how long, then the months themselves once a start is picked. */
export const signedWords = (r: Pick<PipelineRec, "value" | "once" | "start" | "months" | "then" | "more">, start: string | null, today: string): string | null => payLine(r, start, today);
/** What a won deal pays and when it runs. Null: nobody said what it pays. */
function wonLine(r: PipelineRec, today: string): string | null {
  const w = r.won;
  if (r.more) {
    const say = wonSays({ ...r, then: w?.then ?? r.then }, w, !!r.once && (!w || !!w.project));
    return payLine(say, say.start?.slice(0, 7) ?? null, today);
  }
  return w ? wonTerms(w, today) : null;
}
const wonTerms = (w: NonNullable<PipelineRec["won"]>, today: string): string => payLine(w.project ? { once: w.rate } : { value: w.monthly, months: w.months, then: w.then }, w.start ? w.start.slice(0, 7) : null, today) ?? `${payWords(w)}.`;
/** The free facts of a company the member has not opened, as a card's one line: "A SaaS company, 51-200 people, Colorado." Null for an open one, or when nothing is known. */
const lockedLine = (r: PipelineRec, x: Ctx): string | null => {
  const c = r.name === null ? x.locked?.(r.company) : null;
  const said = c ? [c.title, c.facts].filter(Boolean).join(", ") : "";
  return said ? `${said}.` : null;
};
/** "$72,000 is not counted until you answer.": what deals in doubt would add if they sign. Null when that is nothing (no price, or one paid once: those are never in it). */
function outWords(recs: readonly PipelineRec[], x: Ctx): string | null {
  const out = recs.reduce((n, r) => n + (inDoubt(r, x.today) && !r.once ? (whatItAdds(r, x.today)?.best ?? 0) : 0), 0);
  return x.money && out > 0 ? `${dollars(out)} is not counted until you answer.` : null;
}

/* ---------- Today ---------- */

const SIGNED_TAPS: Tap[] = [
  { t: "They signed", go: "signed" },
  { t: "Follow up", go: "write" },
  { t: "Change month", go: "month" },
  { t: "Deal is lost", go: "lose" },
];
/** The month passed a second time: is there still a deal? */
const REAL_TAPS: Tap[] = [{ t: "Still real", go: "keep" }, SIGNED_TAPS[0], SIGNED_TAPS[2], SIGNED_TAPS[3]];
/** A company the member has not opened: nothing can be written there before that. */
const OPEN_IT: Tap = { t: "Open the company", go: "open" };
/** A button that starts a note, or opens the company first. */
const writes = (r: PipelineRec, t: string, go: "write" | "first" = "write"): Tap => (r.name === null ? OPEN_IT : { t, go });
/** The answers on a card, for a company still locked: "Follow up" there opens the company. */
const tapsFor = (r: PipelineRec, taps: Tap[]): Tap[] => taps.map((t) => (t.go === "write" ? writes(r, t.t) : t));
/** Which button starts a step, by what the step is. */
const GOES: Partial<Record<NextKey, TapGo>> = { first: "first", answer: "read", yes: "first", sign: "paper", call: "open", log: "log", signed: "signed", moved: "signed", seat: "win", client: "open", closed: "reopen" };
/** The button that starts a step. An answer that came by email has nothing to open on Merlin: the member writes back. */
const mainTap = (r: PipelineRec, key: NextKey, button: string): Tap => {
  const go = key === "answer" && !r.intro?.conversation ? "write" : (GOES[key] ?? "write");
  return go === "write" || go === "first" ? writes(r, key === "answer" ? "Write back" : button, go) : { t: button, go };
};
/** A card on Today. For a company still locked its one line says which company it is, by what is free to know. */
const card = (r: PipelineRec | null, x: Ctx, o: Omit<TodayCard, "key" | "rec">): TodayCard => ({ key: `${o.step}:${r?.id ?? (o.recs ?? []).map((d) => d.id).join(",")}`, rec: r, ...o, ...((line) => (line ? { line } : {}))(r && lockedLine(r, x)) });

/** Months a start month has passed by, with nothing signed. */
const slipped = (r: PipelineRec, today: string) => (r.stage === "proposal" && r.start ? Math.max(0, monthsApart(r.start, monthOf(today))) : 0);
function movedCard(r: PipelineRec, x: Ctx): TodayCard {
  // The month counts even while a call is still ahead: the forecast moved, whatever comes next.
  const f = { ...facts(r, x), call: null };
  const again = inDoubt(r, x.today);
  const line = outWords([r], x) ?? runsWords(r, x.today);
  return card(r, x, {
    rank: 3,
    order: 10_000 + r.monthly / 1000,
    step: "moved",
    label: again ? `Moved ${f.slipped!.times} times` : `Not signed in ${monthLong(r.start!, x.today)}`,
    tone: "hot",
    title: stepCard(f, r.name).title,
    ...(line ? { line } : {}),
    taps: tapsFor(r, again ? REAL_TAPS : SIGNED_TAPS),
    did: null,
  });
}

/** The call after the one that said what comes next: "Next call: Tuesday at 2 PM." */
const nextCall = (f: NextFacts): { line?: string } => (f.next ? { line: `Next call: ${f.next.when}.` } : {});
/** The card a deal's own step asks for today, or null when nothing is due on it. */
function stepOf(r: PipelineRec, x: Ctx): TodayCard | null {
  const { today } = x;
  const f = facts(r, x);
  const key = dealNext(f).key;
  const call = callOf(r, today, x.min);
  if (slipped(r, today) && key !== "sign" && call?.day !== today && !setAside(r, today)) return movedCard(r, x);
  if (key === "call") {
    if (call!.day !== today) return trackOf(r, x);
    const say = stepCard(f, r.name, { short: true });
    const mins = call!.time ? Number(call!.time.slice(0, 2)) * 60 + Number(call!.time.slice(3)) : 1440;
    return card(r, x, { rank: 1, order: 9_000 - mins, step: "call", label: call!.time ? `Today, ${timeWords(call!.time)}` : "Today", tone: "due", title: say.title, taps: [{ t: say.button, go: "open" }, { t: "Change", go: "meet" }], did: { t: ALREADY, go: "call" } });
  }
  if (setAside(r, today)) return null;
  // "Pick a day" with no words: on that day the step itself is what they asked for.
  const picked = !!r.remind && !r.remind.text && r.remind.day <= today;
  const late = r.due ? daysFrom(r.due, today) : null;
  const say = stepCard(f, r.name);
  const main = mainTap(r, key, say.button);
  const lift = (c: TodayCard): TodayCard => (picked && r.remind!.day === today ? { ...c, rank: 1, order: 5_000 } : c);
  const waits = (label: string, since: string, o: Partial<TodayCard> = {}): TodayCard => lift(card(r, x, { rank: 2, order: Math.max(0, daysFrom(since, today)), step: key, label, tone: "hot", title: say.title, ...nextCall(f), taps: [main, PICK_A_DAY], did: { t: ALREADY, go: "step" }, ...o }));
  switch (key) {
    case "first":
      if (!picked) return null;
      return card(r, x, { rank: 1, order: 5_000 + daysFrom(r.remind!.day, today), step: "first", label: "Reminder", tone: "due", title: say.title, taps: [main, PICK_A_DAY], did: { t: ALREADY, go: "wrote" } });
    case "reply": {
      const on = x.day(r.dates.replied ?? r.updatedAt);
      return waits(`Replied ${ago(on, today)}`, on);
    }
    case "answer": {
      const on = x.day(r.intro!.repliedAt!);
      return waits(`Answered ${ago(on, today)}`, on);
    }
    case "yes":
      return waits("Intro made", x.day(r.lastOut ?? r.updatedAt));
    case "sign":
      return waits("Your turn to sign", x.day(r.paper?.signedAt ?? r.updatedAt), { did: { t: ALREADY, go: "sign" } });
    case "log":
      return waits(`Call ${((w) => (w === "today" || w === "yesterday" ? w : shortDay(call!.day)))(ago(call!.day, today))}`, call!.day, { taps: [main, { t: "Pick a day", go: "meet" }], did: { t: ALREADY, go: "log" } });
    default:
  }
  if (!FOLLOWS.includes(key) || late === null || late < 0) return trackOf(r, x);
  // The day came from a reminder with words, which has its own card: one thing to do, not two.
  if (r.remind?.text && r.remind.day <= today && r.due === r.remind.day) return null;
  const did: TodayCard["did"] = { t: ALREADY, go: key === "send" ? "terms" : "step" };
  const taps = key === "signed" ? [main, writes(r, SIGNED_TAPS[1].t), PICK_A_DAY] : key === "ask" ? [main, { t: "They replied", go: "replied" as const }, PICK_A_DAY] : [main, PICK_A_DAY];
  if (key === "send" && f.wants) return waits("Wants a proposal", r.due!, { taps, did });
  const label = key === "signed" && r.saidYes ? `Said yes ${ago(r.saidYes, today)}` : key === "nudge" && r.intro?.askedAt ? `Asked ${ago(x.day(r.intro.askedAt), today)}` : late === 0 ? "Due today" : `${count(late, "day")} late`;
  return lift(card(r, x, { rank: late > 0 ? 3 : 4, order: late, step: key, label, tone: late > 0 ? "hot" : "due", title: say.title, ...nextCall(f), taps, did }));
}

/** A week before the month work starts, and nothing else to do on the deal: is it still that month? */
function trackOf(r: PipelineRec, x: Ctx): TodayCard | null {
  if (r.stage !== "proposal" || !r.start || !isMonth(r.start) || r.onTrack === r.start || setAside(r, x.today)) return null;
  const left = daysFrom(x.today, `${r.start}-01`);
  if (left < 1 || left > 7) return null;
  const month = monthLong(r.start, x.today);
  return card(r, x, { rank: 4, order: -left, step: "track", label: `Starts in ${month}`, tone: "due", title: `Check that ${r.name ?? "this company"} still starts in ${month}.`, taps: [writes(r, "Draft check-in"), { t: "Change month", go: "month" }], did: { t: ALREADY, go: "track" } });
}

/** The member's own words for today: a card of its own, beside whatever the deal needs. */
function remindOf(r: PipelineRec, x: Ctx): TodayCard | null {
  const m = r.remind;
  if (!m || m.day > x.today || (!isOpen(r.stage) && r.stage !== "won")) return null;
  if (!m.text && r.stage !== "won") return null;
  const n = daysFrom(m.day, x.today);
  const title = m.text ? (/[.!?]$/.test(m.text) ? m.text : `${m.text}.`) : `Check in with ${r.name ?? "this client"}.`;
  const main: Tap = r.stage === "won" ? { t: "Open the deal", go: "deal" } : r.stage === "reach" ? writes(r, "Write a note", "first") : writes(r, "Draft a note");
  return card(r, x, { rank: 1, order: 5_000 + n, step: "remind", label: n > 0 ? `Reminder from ${ago(m.day, x.today)}` : "Reminder", tone: "due", title, ...(m.text ? { line: r.name ?? "A locked company" } : {}), taps: [main, PICK_A_DAY], did: { t: ALREADY, go: "remind" } });
}

/** A closed deal whose day to check back has come, while no other deal there is open or won. */
function backOf(r: PipelineRec, x: Ctx, busy: Set<string>): TodayCard | null {
  if ((r.stage !== "lost" && r.stage !== "notnow") || !r.backOn || r.backOn > x.today || r.never || busy.has(r.company)) return null;
  const on = x.day(r.dates[r.stage] ?? r.updatedAt);
  const late = daysFrom(r.backOn, x.today);
  return card(r, x, { rank: 1, order: 1_000 + late, step: "back", label: late > 0 ? `${count(late, "day")} late` : "Due today", tone: "due", title: `Check back with ${r.name ?? "this company"}.`, line: `Closed ${shortDay(on)}.`, taps: [writes(r, "Draft a note", "first"), { t: "Pick a day", go: "backday" }], did: { t: ALREADY, go: "back" } });
}

/** How many targets one start is: a morning's work, and the most "Pick 3" picks. */
export const START_WITH = 3;
/** Targets with nothing out, the ones to write to first at the front: someone can open the door, a name to write to, open for the member, then the one that has waited longest. */
export function toStart(entries: readonly PipelineRec[], x: Ctx): PipelineRec[] {
  const score = (r: PipelineRec) => (x.warm?.(r.company) || r.lead || r.team || r.route ? 4 : 0) + (r.to.name ? 2 : 0) + (r.name !== null ? 1 : 0);
  return entries
    .filter((r) => notStarted(r) && !r.remind)
    .map((r) => ({ r, s: score(r), n: targetAge(r, x), at: r.dates.reach ?? r.createdAt }))
    .sort((a, b) => b.s - a.s || b.n - a.n || a.at.localeCompare(b.at) || a.r.id.localeCompare(b.r.id))
    .map((v) => v.r);
}
/** Targets old enough to clear, the oldest first. One with a reminder is waiting for its day. */
export const oldTargets = (entries: readonly PipelineRec[], x: Ctx): PipelineRec[] =>
  entries
    .filter((r) => notStarted(r) && !r.remind && targetAge(r, x) >= OLD_TARGET_DAYS)
    .sort((a, b) => targetAge(b, x) - targetAge(a, x) || (a.name ?? "").localeCompare(b.name ?? ""));

function startOf(entries: readonly PipelineRec[], x: Ctx): TodayCard | null {
  const all = entries.filter(notStarted);
  const free = toStart(entries, x);
  if (!free.length) return null;
  const base = { rank: 5 as const, order: 0, step: "start" as const, label: "Not started", tone: "quiet" as const };
  if (all.length === 1) {
    const r = all[0];
    const say = stepCard(facts(r, x), r.name);
    return card(r, x, { ...base, title: say.title, taps: [writes(r, say.button, "first"), PICK_A_DAY], did: { t: ALREADY, go: "wrote" } });
  }
  const n = Math.min(START_WITH, free.length);
  return { ...card(null, x, { ...base, title: `${count(all.length, "target")} have no note yet.`, taps: [{ t: `Pick ${n}`, go: "pick" }, ...(oldTargets(entries, x).length ? [{ t: "Clear old ones", go: "clear" as const }] : [])], did: { t: ALREADY, go: "list" } }), key: "start" };
}

/** The deals whose start month passed, one card each (what "Go one by one" shows). */
export const movedCards = (entries: readonly PipelineRec[], x: Ctx): TodayCard[] =>
  entries
    .map((r) => (isOpen(r.stage) ? stepOf(r, x) : null))
    .filter((c): c is TodayCard => c?.step === "moved")
    .sort(byOrder);
/** Two or more passed together: one card for all of them. */
function groupOf(cards: TodayCard[], x: Ctx): TodayCard {
  const recs = cards.map((c) => c.rec!);
  const month = monthLong(monthOf(x.today), x.today);
  const monthly = recs.reduce((n, r) => n + (r.once ? 0 : r.value ?? 0), 0);
  const once = recs.reduce((n, r) => n + (r.once ?? 0), 0);
  const sum = [monthly ? `${dollars(monthly)} a month` : "", once ? `${dollars(once)} once` : ""].filter(Boolean).join(" and ");
  const line = outWords(recs, x) ?? (sum ? `Together they are ${sum}.` : null);
  const was = [...new Set(cards.map((c) => c.label))];
  return card(null, x, {
    rank: 3,
    order: 10_000 + monthly / 1000,
    step: "group",
    recs,
    label: was.length === 1 && !/^Moved/.test(was[0]) ? was[0] : "Not signed yet",
    tone: "hot",
    title: `${count(recs.length, "deal")} moved to ${month}.`,
    ...(line ? { line } : {}),
    taps: [
      { t: "Go one by one", go: "each" },
      { t: `Keep in ${month}`, go: "keep" },
    ],
    did: null,
  });
}

const byOrder = (a: TodayCard, b: TodayCard) => a.rank - b.rank || b.order - a.order || (b.rec?.monthly ?? 0) - (a.rec?.monthly ?? 0) || (a.rec?.name ?? "").localeCompare(b.rec?.name ?? "") || a.key.localeCompare(b.key);
/** Everything there is to do today, most pressing first. The page shows three and says how many there are. */
export function todayCards(entries: readonly PipelineRec[], x: Ctx): TodayCard[] {
  const busy = new Set(entries.filter((r) => isOpen(r.stage) || r.stage === "won").map((r) => r.company));
  const out: TodayCard[] = [];
  for (const r of entries) {
    for (const c of [remindOf(r, x), backOf(r, x, busy), isOpen(r.stage) ? stepOf(r, x) : null]) if (c) out.push(c);
  }
  const moved = out.filter((c) => c.step === "moved");
  const all = moved.length > 1 ? [...out.filter((c) => c.step !== "moved"), groupOf(moved.sort(byOrder), x)] : out;
  const start = startOf(entries, x);
  if (start) all.push(start);
  return all.sort(byOrder);
}
/** How many cards Today shows before "See all". */
export const TODAY_SHOWS = 3;
export const todayHead = (n: number): string => (n ? `${count(n, "thing")} to do today.` : "Nothing to do today.");
/** What comes next when nothing is due: "Next: Kestrel Bio on Monday." Null when nothing is planned. */
export function nextUp(entries: readonly PipelineRec[], x: Ctx): string | null {
  const days = entries.flatMap((r) => {
    const call = isOpen(r.stage) ? callOf(r, x.today, x.min) : null;
    const d = isOpen(r.stage) || r.stage === "won" ? [call && !call.past ? call.day : null, r.remind?.day, isOpen(r.stage) ? r.due : null] : r.stage === "lost" || r.stage === "notnow" ? [r.backOn] : [];
    return d.filter((v): v is string => !!v && v > x.today).map((day) => ({ day, r }));
  });
  if (!days.length) return null;
  const { day, r } = days.reduce((a, b) => (b.day < a.day ? b : a));
  return `Next: ${r.name ?? "a locked company"} ${/^(today|tomorrow)$/i.test(dayNear(day, x.today)) ? "" : "on "}${dayNear(day, x.today)}.`;
}

/* ---------- the board ---------- */

export interface BoardRow {
  rec: PipelineRec;
  text: string;
  /** The same words where the card is narrow and stands beside its price (a computer's columns). */
  short?: string;
  /** Late, or waiting on the member, as its card on Today says: gold, and first. */
  hot: boolean;
  late: number;
}
/** A deal on the board: its one line, and whether it is late. The same reading as Today's cards. */
export function boardLine(r: PipelineRec, x: Ctx): Omit<BoardRow, "rec"> {
  const { today } = x;
  const f = facts(r, x);
  const key = dealNext(f).key;
  const hot = (text: string, late = 1) => ({ text, hot: true, late });
  const calm = (text: string) => ({ text, hot: false, late: 0 });
  const call = callOf(r, today, x.min);
  const again = setAside(r, today) ? dayShort(r.remind!.day, today) : null;
  if (slipped(r, today) && key !== "sign" && call?.day !== today && !again) return { ...hot(`Moved to ${monthLong(monthOf(today), today)}`, 1_000), short: `Moved to ${shortDay(`${monthOf(today)}-01`).split(" ")[0]}` };
  if (key === "call") {
    const w = dayShort(call!.day, today);
    return calm(call!.time ? `${w.charAt(0).toUpperCase()}${w.slice(1)}, ${timeWords(call!.time)}` : `Call ${w}`);
  }
  const late = r.due ? daysFrom(r.due, today) : null;
  const verb = key === "check" ? "Check in" : key === "nudge" ? `Nudge ${f.intro!.by}` : key === "reply" ? "Write back" : "Follow up";
  switch (key) {
    case "first": {
      const n = targetAge(r, x);
      if (r.remind) return calm(`Reminder ${r.remind.day <= today ? "today" : dayShort(r.remind.day, today)}`);
      if (n >= OLD_TARGET_DAYS) return hot(`${n} days without a note`, n);
      return calm(n === 0 ? "Added today" : n === 1 ? "Added yesterday" : `${n} days without a note`);
    }
    case "reply": {
      const n = daysFrom(x.day(r.dates.replied ?? r.updatedAt), today);
      return again ? calm(`${verb} ${again}`) : n > 0 ? hot(`Waiting ${count(n, "day")}`, n) : hot("Replied today", 0);
    }
    case "answer":
      return again ? calm(`${f.intro!.by} wrote back`) : hot(`${f.intro!.by} wrote back`, Math.max(1, daysFrom(x.day(r.intro!.repliedAt!), today)));
    case "yes":
      return again ? calm("Intro made") : hot("Intro made");
    case "sign":
      return again ? calm("Your turn to sign") : hot("Your turn to sign", 900);
    case "log":
      return again ? calm(`Call ${shortDay(call!.day)}`) : hot("Log your call", Math.max(1, daysFrom(call!.day, today)));
    case "signed":
      return late !== null && late > 0 && !again ? hot("Said yes", late) : calm("Said yes");
    default:
  }
  if (late === null) return calm(key === "nudge" ? `Asked ${f.intro!.by}` : "Waiting to hear back");
  if (again) return calm(`${verb} ${again}`);
  // The day is their own reminder's, and Today shows that one card for it.
  if (r.remind?.text && r.due === r.remind.day && late >= 0) return calm("Reminder today");
  if (late > 0) return hot(`${count(late, "day")} late`, late);
  // They want a proposal and its day has come: Today says so in gold.
  return key === "send" && f.wants && late === 0 ? hot(`${verb} today`, 0) : calm(`${verb} ${dayShort(r.due!, today)}`);
}
/** Late first, the longest late at the top, then what comes soonest (the oldest target first), then the one worth most. */
function sortRows(rows: BoardRow[], x: Ctx): BoardRow[] {
  const soon = (v: BoardRow) => (v.rec.stage === "reach" && !v.rec.due ? `~${String(9_999 - Math.min(9_999, targetAge(v.rec, x))).padStart(4, "0")}` : ((c) => (c && !c.past ? c.day : null) ?? v.rec.due ?? "9999")(callOf(v.rec, x.today, x.min)));
  return rows
    .map((v) => ({ v, s: soon(v) }))
    .sort((a, b) => Number(b.v.hot) - Number(a.v.hot) || b.v.late - a.v.late || a.s.localeCompare(b.s) || (b.v.rec.monthly ?? 0) - (a.v.rec.monthly ?? 0) || (a.v.rec.name ?? "~").localeCompare(b.v.rec.name ?? "~") || a.v.rec.id.localeCompare(b.v.rec.id))
    .map((r) => r.v);
}
/** How many deals a stage shows before "See 4 more". */
export const BOARD_SHOWS = 3;
/** A stage's deals, late first. */
export const boardOf = (entries: readonly PipelineRec[], stage: Stage, x: Ctx): BoardRow[] => sortRows(entries.filter((r) => r.stage === stage).map((rec) => ({ rec, ...boardLine(rec, x) })), x);
/** "Find a deal": by company, person or seat, in every stage, closed ones last. A locked company is found by nothing: its name is not the member's yet. */
export function findDeals(entries: readonly PipelineRec[], q: string, x: Ctx): BoardRow[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hit = (r: PipelineRec) => ((hay) => words.every((w) => hay.includes(w)))([r.name, r.to.name, r.pitch, ...(r.people ?? []).map((p) => p.name)].filter(Boolean).join(" ").toLowerCase());
  const found = entries.filter(hit);
  const open = sortRows(found.filter((r) => isOpen(r.stage)).map((rec) => ({ rec, ...boardLine(rec, x) })), x).map((v) => ({ ...v, text: `${STAGE_WORDS[v.rec.stage]}. ${v.text}` }));
  const shut = found.filter((r) => !isOpen(r.stage)).map((rec) => ({ rec, text: closedLine(rec, x), hot: false, late: 0 }));
  return [...open, ...shut];
}

/* ---------- closed ---------- */

/** Why a closed deal closed, and when Merlin asks again: "Back Mar 24". `under`: its list is already called Won. */
export function closedLine(r: PipelineRec, x: Ctx, under = false): string {
  const on = x.day(r.dates[r.stage] ?? r.updatedAt);
  if (r.stage === "won") return r.won ? `${under ? "" : "Won at "}${payWords(r.won)}` : `Won ${shortDay(on)}`;
  if (r.stage === "quiet") return `Quiet since ${shortDay(r.lastOut ? x.day(r.lastOut) : on)}`;
  if (r.lostWhy === "cleared") return `Cleared ${shortDay(on)}`;
  const why = r.lostWhy ? LOST_WORDS[r.lostWhy] : r.stage === "lost" ? "Lost" : "Not now";
  return r.never ? why : r.backOn ? `Back ${shortDay(r.backOn)}` : `${why} ${shortDay(on)}`;
}
export interface ClosedRow {
  rec: PipelineRec;
  text: string;
}
/** Everything that is not on the board, the last one closed first. */
export function closedOf(entries: readonly PipelineRec[], x: Ctx): { n: number; won: ClosedRow[]; ended: ClosedRow[]; quiet: ClosedRow[] } {
  const at = (r: PipelineRec) => r.dates[r.stage] ?? r.updatedAt;
  const pick = (...stages: Stage[]) =>
    entries
      .filter((r) => stages.includes(r.stage))
      .sort((a, b) => at(b).localeCompare(at(a)) || a.id.localeCompare(b.id))
      .map((rec) => ({ rec, text: closedLine(rec, x, true) }));
  const [won, ended, quiet] = [pick("won"), pick("lost", "notnow"), pick("quiet")];
  return { n: won.length + ended.length + quiet.length, won, ended, quiet };
}

/* ---------- one deal ---------- */

/** How long it has been at its stage: "Moved today", "1 day here", "4 days here". */
export function hereWords(r: PipelineRec, x: Ctx): string {
  const n = daysFrom(x.day(r.dates[r.stage] ?? r.updatedAt), x.today);
  return n <= 0 ? (r.stage === "reach" ? "Added today" : "Moved today") : `${count(n, "day")} here`;
}
/** Where the deal stands on the bar's five steps, or -1 for a closed one. */
export const stepAt = (r: PipelineRec): number => OPEN_STAGES.indexOf(r.stage);

export interface DealCard {
  label: string;
  tone: Tone;
  title: string;
  line?: string;
  taps: Tap[];
  did: TodayCard["did"] | null;
}
/** The "Next step" card of a deal's own page: the same step and sentence as its card on Today, without the company's name, due or not. */
export function dealCard(r: PipelineRec, x: Ctx): DealCard {
  const { today } = x;
  const f = facts(r, x);
  const key = dealNext(f).key;
  const on = x.day(r.dates[r.stage] ?? r.updatedAt);
  if (r.stage === "won") {
    const say = stepCard(f, r.name, { own: true });
    return {
      label: `Won ${shortDay(on)}`,
      tone: "due",
      title: wonLine(r, today) ?? say.title,
      // With its terms in, the client is what to open. Without them they are the step.
      taps: ((open: Tap): Tap[] => (r.won ? [open, { t: "Change the terms", go: "win" }] : [{ t: "Add the terms", go: "win" }, open]))({ t: r.name === null ? OPEN_IT.t : `Open ${r.name}`, go: "open" }),
      did: null,
    };
  }
  if (r.stage === "quiet")
    return {
      label: "Went quiet",
      tone: "quiet",
      title: "No reply after your follow-ups.",
      line: `Your last note went out ${shortDay(r.lastOut ? x.day(r.lastOut) : on)}.`,
      taps: [
        { t: "Reopen", go: "reopen" },
        { t: "Deal is lost", go: "lose" },
      ],
      did: null,
    };
  if (r.stage === "lost" || r.stage === "notnow") {
    const title = r.lostWhy === "cleared" ? "Cleared from your targets." : r.lostWhy ? `${LOST_WORDS[r.lostWhy]}.` : r.stage === "lost" ? "The deal ended." : "On hold for now.";
    const line = r.never ? "Merlin won't suggest this company again." : r.backOn ? (r.backOn <= today ? "Today is the day to check back." : `Merlin asks you to check back ${onDay(r.backOn, today)}.`) : null;
    return {
      label: `${STAGE_WORDS[r.stage]} ${shortDay(on)}`,
      tone: "quiet",
      title,
      ...(line ? { line } : {}),
      taps: [
        { t: "Reopen", go: "reopen" },
        // Why it ended, or when to check back on one that is only on hold.
        { t: "Change", go: r.stage === "lost" ? "lose" : "backday" },
      ],
      did: null,
    };
  }
  const call = callOf(r, today, x.min);
  if (slipped(r, today) && key !== "sign" && call?.day !== today) {
    const c = movedCard(r, x);
    const line = outWords([r], x) ?? runsWords(r, today);
    return { label: c.label, tone: "hot", title: stepCard({ ...f, call: null }, r.name, { own: true }).title, ...(line ? { line } : {}), taps: c.taps, did: c.did };
  }
  // The day it is for: the member's reminder, or the deal's own. Said only while it is ahead.
  const ahead = r.due && r.due > today && key !== "call" ? onDay(r.due, today) : null;
  const say = stepCard(f, r.name, { own: true, on: ahead });
  const main = mainTap(r, key, say.button);
  const change: Tap = { t: "Change", go: key === "call" || key === "log" ? "meet" : "day" };
  const taps = key === "signed" ? [main, writes(r, SIGNED_TAPS[1].t), change] : key === "ask" ? [main, { t: "They replied", go: "replied" as const }] : [main, change];
  // One line: the member's own reminder, or the call after the one that said what comes next, whichever day is first.
  const words = r.remind?.text && !(f.next && call && call.day < r.remind.day) ? `Reminder ${r.remind.day <= today ? "today" : onDay(r.remind.day, today)}: ${r.remind.text}` : nextCall(f).line;
  // Late, or waiting on the member: the same words and color as its card on Today, without the stage, which the page shows.
  const now = stepOf(r, x);
  const late = now?.tone === "hot" ? now.label : null;
  return { label: late ?? "Next step", tone: late ? "hot" : "due", title: say.title, ...(words ? { line: words } : {}), taps, did: { t: ALREADY, go: key === "send" ? "terms" : key === "sign" ? "sign" : key === "log" ? "log" : key === "call" ? "call" : key === "first" ? "wrote" : "step" } };
}

/** Who is on a deal, the main person first. */
export function facesOf(r: Pick<PipelineRec, "to" | "decides" | "people">): DealFace[] {
  const main: DealFace[] = r.to.name || r.to.role ? [{ id: MAIN_PERSON, name: r.to.name, role: r.to.role, decides: !!r.decides, google: r.to.google }] : [];
  return [...main, ...(r.people ?? []).map((p) => ({ id: p.id, name: p.name, role: p.role ?? null, decides: !!p.decides, google: !!p.google }))];
}
/** "Decides as COO", "COO", "Decides", or "" when only the name is known. */
export const faceLine = (p: DealFace): string => (p.name && p.role ? `${p.decides ? "Decides as " : ""}${p.role}` : p.decides ? "Decides" : "");

/**
 * "Already did it" with what was done, where it stands alone in the deal's More: "I wrote to Priya", "I sent the proposal".
 * Null while the page itself has that button (a call to log), or when there is nothing to say was done.
 */
export function didWords(r: PipelineRec, x: Ctx): { t: string; go: DidGo } | null {
  const go = dealCard(r, x).did?.go;
  if (go === "terms") return { t: "I sent the proposal", go };
  if (go === "sign") return { t: r.paper?.kind === "contract" ? "I signed the contract" : "I signed the proposal", go };
  if (go !== "step" && go !== "wrote") return null;
  const f = facts(r, x);
  const who = f.intro && r.stage !== "replied" ? f.intro.by : f.named ? f.who : null;
  return { t: who ? `I wrote to ${who}` : "I sent a note", go };
}

export interface HistoryRow {
  key: string;
  at: string;
  /** The day it happened on, by the member's own calendar: a call logged the day after is on the day of the call. */
  day: string;
  text: string;
  /** More on the same row: what the member typed about a call. */
  sub?: string;
  /** The member's own note, or a call with words: a tap changes them. */
  note?: string;
  call?: string;
}
/**
 * The deal's history in plain words, newest first: the notes, letters and calls that happened, and the win. What Merlin only
 * keeps track of (a move, a price, a reminder, a call that was set) is not in it: the page shows each where it stands.
 */
export function historyOf(r: PipelineRec, day: Ctx["day"] = (iso) => iso.slice(0, 10)): HistoryRow[] {
  const who = r.to.name ? first(r.to.name) : null;
  const by = r.intro ? first(r.intro.by) : null;
  const say = (t: string): string | null => {
    if (/^Sent (by email|on LinkedIn|on Merlin)$/.test(t) || t === "You wrote to them") return "You sent a note";
    if (t === "Sent through an intro" || t === "Asked for an intro") return by ? `You asked ${by} for an intro` : "You asked for an intro";
    if (t === "The person you asked for an intro wrote back") return by ? `${by} wrote back` : t;
    if (t === "The intro was made") return by ? `${by} made the intro` : t;
    if (t === "The intro didn't happen") return t;
    if (/^They replied/.test(t) || t === "You moved it to Replied") return `${who ?? "They"} wrote back`;
    if (/^Proposal sent/.test(t)) return "Your proposal went out";
    if (/^Followed up/.test(t)) return "You followed up";
    if (/^Target: a peer/.test(t)) return r.lead ? `${firstOrFormer(r.lead.by)} referred this deal to you` : "A peer referred this deal to you";
    if (/ referred this to you$/.test(t)) return t.replace(/ referred this to you$/, " referred this deal to you");
    return null;
  };
  const rows: HistoryRow[] = [];
  r.log.forEach((l, i) => {
    const text = say(l.text);
    if (text) rows.push({ key: `l${i}`, at: l.at, day: day(l.at), text });
  });
  if (r.stage === "won") rows.push(((at) => ({ key: "won", at, day: day(at), text: r.won ? `You won at ${payWords(r.won)}` : "You won the deal" }))(r.dates.won ?? r.updatedAt));
  for (const c of r.calls ?? []) {
    const how = CALL_WORDS[c.how];
    rows.push({ key: `c${c.id}`, at: c.at, day: c.day ?? day(c.at), text: `Call${who ? ` with ${who}` : ""}${c.how === "done" ? " done" : `: ${how.charAt(0).toLowerCase()}${how.slice(1)}`}`, ...(c.text ? { sub: c.text, call: c.id } : {}) });
  }
  for (const n of r.notes) rows.push({ key: `n${noteKey(n)}`, at: n.at, day: day(n.at), text: n.text, note: noteKey(n) });
  (r.paper?.log ?? []).forEach((p, i) => rows.push({ key: `p${i}`, at: p.at, day: day(p.at), text: p.text }));
  const out = rows.map((v, i) => ({ v, i })).sort((a, b) => b.v.day.localeCompare(a.v.day) || b.v.at.localeCompare(a.v.at) || b.i - a.i).map((s) => s.v);
  // The same words twice in one minute (a note sent, and the deal moved by it) are one row. Never the member's own notes and calls: each is its own.
  return out.filter((v, i) => i === 0 || !v.key.startsWith("l") || v.text !== out[i - 1].text || v.at.slice(0, 16) !== out[i - 1].at.slice(0, 16));
}

/* ---------- the answers to "when?" ---------- */

export interface DayChoice {
  k: string;
  t: string;
  day: string;
}
/** Monday, while it is two days off or more. On a Sunday or a Monday that word reads as tomorrow or today, so it is a week from now. */
function mondayOf(today: string): DayChoice {
  const n = (8 - new Date(`${today}T00:00:00Z`).getUTCDay()) % 7;
  return n >= 2 ? { k: "monday", t: "Monday", day: plusDays(today, n) } : { k: "week", t: "In a week", day: plusDays(today, 7) };
}
/** When to be reminded. The page adds "Pick a day". */
export const remindDays = (today: string): DayChoice[] => [{ k: "tomorrow", t: "Tomorrow", day: plusDays(today, 1) }, mondayOf(today), { k: "weeks", t: "In 2 weeks", day: plusDays(today, 14) }];
/** When a call is. */
export const callDays = (today: string): DayChoice[] => [{ k: "today", t: "Today", day: today }, { k: "tomorrow", t: "Tomorrow", day: plusDays(today, 1) }, mondayOf(today)];
/** When to check back on a closed deal: the same day that many months on (Jan 31 and 1 month is Feb 28). */
export const backDays = (today: string, months: readonly number[] = [1, 3]): DayChoice[] => months.map((n) => ({ k: `m${n}`, t: n === 1 ? "1 month" : `${n} months`, day: sameDay(today, n) }));

export interface MonthChoice {
  k: string;
  t: string;
}
/** How far ahead "Other" goes, and how far back for work that has already started. */
const MONTHS_AHEAD = 24;
const MONTHS_BACK = 12;
/**
 * The months a proposal's work can start, three as buttons and the rest behind "Other". Past the middle of a month the first is
 * the next one. `signed`: the real start of work that is won, so this month is always first and the months before it are there.
 */
export function startMonths(today: string, signed = false): { near: MonthChoice[]; other: MonthChoice[] } {
  const now = monthOf(today);
  const say = (m: string): MonthChoice => ({ k: m, t: monthLong(m, today) });
  const from = signed || Number(today.slice(8, 10)) <= 15 ? 0 : 1;
  const near = [0, 1, 2].map((n) => plusMonths(now, from + n));
  const all = Array.from({ length: MONTHS_AHEAD + 1 + (signed ? MONTHS_BACK : 0) }, (_, i) => plusMonths(now, i - (signed ? MONTHS_BACK : 0)));
  return { near: near.map(say), other: all.filter((m) => !near.includes(m)).map((m) => ({ k: m, t: monthLong(m) })) };
}
/** What a proposal comes to in all: the price for its months. Null while it is ongoing, or not known yet. */
export const proposalTotal = (amount: number | null, months: number | null): number | null => (amount && months ? amount * months : null);

/** A number with its commas in their places: "12,000". */
const GROUPED = /^\d{1,3}(?:,\d{3})+(?:\.\d*)?\D*$/;
/**
 * A price as it is typed, with its commas: "9000" is "9,000" and "$12000" is "12,000"; "9.5k" stays. What isn't one number is
 * left alone, and so is a comma the member typed ("1,5k" can be read two ways: it is asked about, never made into another number).
 * `was`: what the box said before this key. Its own commas move with the digits: one more 0 after "9,000" is "90,000".
 */
export function typedDollars(raw: string, was = ""): string {
  const t = raw.replace(/^\s*\$?\s*/, "");
  const m = /^(\d[\d,]*)(\.\d*)?(\D*)$/.exec(t);
  if (!m) return t;
  if (m[1].includes(",")) {
    let a = 0;
    while (a < t.length && t[a] === was[a]) a++;
    let z = 0;
    while (z < t.length - a && z < was.length - a && t[t.length - 1 - z] === was[was.length - 1 - z]) z++;
    // Only digits came, or only digits went, in a number whose commas were in their places. "9,5" put in place of "9,000" is the member's own.
    const [came, went] = [t.slice(a, t.length - z), was.slice(a, was.length - z)];
    if (!GROUPED.test(was) || !/^\d*$/.test(came) || (came && went)) return t;
  }
  return `${m[1].replace(/,/g, "").replace(/\B(?=(?:\d{3})+$)/g, ",")}${m[2] ?? ""}${m[3]}`;
}
/** A price a month this small is nearly always a typo for thousands: it is asked about once. */
export const SMALL_MONTH = 100;
/** Where the caret stands once the commas are in: behind the same digit as before. */
export function typedCaret(next: string, raw: string, at: number): number {
  let left = raw.slice(0, at).replace(/[$,\s]/g, "").length;
  if (at >= raw.length) return next.length;
  let i = 0;
  for (; i < next.length && left > 0; i++) if (!/[$,\s]/.test(next[i])) left--;
  return i;
}

/* ---------- money ---------- */

/** What a price a month adds to Best case: its months among the twelve from this one, as the money engine counts them (a project paid once is in neither total). Null with no price or no start month. */
export function addsToBest(amount: number | null, months: number | null, start: string | null, today: string, then?: AfterTerm | null): number | null {
  return whatItAdds({ value: amount, months, start, then }, today)?.best ?? null;
}
/**
 * What a proposal brings in the twelve months from this one, as the money engine counts it: `sign`, the time proposed; `after`, what
 * comes after it; `best`, both, which is what Best case gains. A project paid once is `once`, and in none of the three. Null while a
 * price, a month to start in, or the hours or days a month are missing.
 */
export function whatItAdds(d: DealSays, today: string): { sign: number; after: number; best: number; once: number } | null {
  const deal = engineDeal(d);
  if (!deal) return null;
  const { cells } = dealMonths(deal, today, Array.from({ length: 12 }, (_, i) => plusMonths(monthOf(today), i)));
  const [all, after] = [cells.reduce((n, c) => n + c.cents, 0) / 100, cells.reduce((n, c) => n + (c.after ?? 0), 0) / 100];
  return deal.once ? { sign: 0, after: 0, best: 0, once: d.once! } : { sign: all - after, after, best: all, once: 0 };
}
const engineDeal = (d: DealSays): MoneyDeal | null => {
  const price = d.once || monthOfDeal(d);
  if (!price || !d.start) return null;
  const as = agreementOf(d);
  return { id: "", name: "", cents: Math.round(price * 100), start: d.start, ...(d.once ? { once: true } : {}), ...(d.months && !d.once ? { months: d.months, ...(d.then ? { then: d.then } : {}) } : {}), ...(as ? { as } : {}) };
};
/** A proposal as the money engine counts it (lib/money.ts). Cents 0 while the price or the start month is missing: it is named as not counted. Null at every other stage. */
export function moneyDealOf(r: PipelineRec, today: string): MoneyDeal | null {
  if (r.stage !== "proposal") return null;
  return { ...(engineDeal(r) ?? { cents: 0, start: r.start ?? monthOf(today), ...(r.once ? { once: true } : {}) }), id: r.id, name: r.name ?? "Locked company", ...(r.moved ? { moved: r.moved } : {}) };
}
/**
 * The proposals nothing counts yet, and what to say: "1 proposal isn't counted yet." with "Add a price". With no Money page to
 * count them, what is missing ("1 proposal needs a price."). Null when every one counts.
 */
export function uncountedOf(entries: readonly PipelineRec[], today: string): { recs: PipelineRec[]; button: string } | null {
  const recs = entries.filter((r) => {
    const d = moneyDealOf(r, today);
    return !!d && !(d.cents > 0);
  });
  if (!recs.length) return null;
  // Each lacks something else: the sheet behind it says what.
  // An hour's or a day's price with nobody saying how many has a price: the sheet asks for the rest.
  const blank = recs.filter((r) => !r.once && !r.value && !r.more?.by).length;
  const many = recs.filter((r) => r.more?.by && !r.value).length;
  const all = count(recs.length, "proposal");
  return { recs, button: blank === recs.length ? `Add a price to ${all}` : blank || many ? `Finish ${all}` : `Add a start month to ${all}` };
}
