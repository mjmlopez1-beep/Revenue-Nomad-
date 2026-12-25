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
import { callOf, dayNear, daysFrom, dealNext, factsOf, monthLong, onDay, stepCard, timeWords, type NextFacts, type NextKey } from "./dealNext";
import { dealMonths, isMonth, monthOf, monthsApart, plusDays, plusMonths, sameDay, type MoneyDeal } from "./money";
import { memberTimeZone } from "./localDay";
import { CALL_WORDS, LOST_WORDS, MAIN_PERSON, OPEN_STAGES, STAGE_WORDS, inDoubt, isOpen, noteKey, shortDay, startNow, type DealFace, type PipelineRec, type Stage } from "./pipeline";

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
  /** The Money page is on too: a card may say what is out of its Best case. */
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

const facts = (r: PipelineRec, x: Ctx): NextFacts => factsOf(r, { today: x.today, lastOut: r.lastOut ?? null, way: x.way?.(r.company) ?? null });
/** What came in from the other side last: a reminder set before it is no longer the reason to wait. */
const newsAt = (r: PipelineRec) => [r.dates.replied, r.intro?.repliedAt, r.paper?.signedAt].filter((v): v is string => !!v).sort().pop() ?? "";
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
export function priceOf(r: Pick<PipelineRec, "stage" | "value" | "once" | "won" | "pays">): string | null {
  if (r.stage === "won" && r.pays) return r.pays.says.replace(/ a month$/, "");
  if (r.stage === "won" && r.won) return dollars(r.won.monthly);
  if (r.once) return `${dollars(r.once)} once`;
  return r.value ? dollars(r.value) : null;
}
/** Where a moved proposal runs now: "$12,000 a month, March to August." Null with no price. */
export function runsWords(r: PipelineRec, today: string): string | null {
  const s = startNow(r, today);
  if (!s) return null;
  const from = monthLong(s.start, today);
  if (r.once) return `${dollars(r.once)} once, in ${from}.`;
  if (!r.value) return null;
  if (!r.months) return `${dollars(r.value)} a month, from ${from}.`;
  return r.months === 1 ? `${dollars(r.value)}, for ${from}.` : `${dollars(r.value)} a month, ${from} to ${monthLong(plusMonths(s.start, r.months - 1), today)}.`;
}
/** "$72,000 is out of Best case until you answer.": what deals in doubt would add to it. Null when that is nothing (no price, or one paid once: those are never in it). */
function outWords(recs: readonly PipelineRec[], x: Ctx): string | null {
  const out = recs.reduce((n, r) => n + (inDoubt(r, x.today) && !r.once ? (addsToBest(r.value ?? null, r.months ?? null, r.start ?? null, x.today) ?? 0) : 0), 0);
  return x.money && out > 0 ? `${dollars(out)} is out of Best case until you answer.` : null;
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
/** Which button starts a step, by what the step is. */
const GOES: Partial<Record<NextKey, TapGo>> = { first: "first", answer: "read", yes: "first", sign: "paper", call: "open", log: "log", signed: "signed", moved: "signed", seat: "win", client: "open", closed: "reopen" };
/** The button that starts a step. An answer that came by email has nothing to open on Merlin: the member writes back. */
const mainTap = (r: PipelineRec, key: NextKey, button: string): Tap =>
  key === "answer" && !r.intro?.conversation ? { t: "Write back", go: "write" } : { t: button, go: r.name === null && key === "first" ? "open" : (GOES[key] ?? "write") };
const card = (r: PipelineRec | null, o: Omit<TodayCard, "key" | "rec">): TodayCard => ({ key: `${o.step}:${r?.id ?? (o.recs ?? []).map((d) => d.id).join(",")}`, rec: r, ...o });

/** Months a start month has passed by, with nothing signed. */
const slipped = (r: PipelineRec, today: string) => (r.stage === "proposal" && r.start ? Math.max(0, monthsApart(r.start, monthOf(today))) : 0);
function movedCard(r: PipelineRec, x: Ctx): TodayCard {
  // The month counts even while a call is still ahead: the forecast moved, whatever comes next.
  const f = { ...facts(r, x), call: null };
  const again = inDoubt(r, x.today);
  const line = outWords([r], x) ?? runsWords(r, x.today);
  return card(r, {
    rank: 3,
    order: 10_000 + r.monthly / 1000,
    step: "moved",
    label: again ? `Moved ${f.slipped!.times} times` : `Not signed in ${monthLong(r.start!, x.today)}`,
    tone: "hot",
    title: again ? `Is the ${r.name ?? "locked company"} deal still real?` : stepCard(f, r.name).title,
    ...(line ? { line } : {}),
    taps: again ? REAL_TAPS : SIGNED_TAPS,
    did: null,
  });
}

/** The card a deal's own step asks for today, or null when nothing is due on it. */
function stepOf(r: PipelineRec, x: Ctx): TodayCard | null {
  const { today } = x;
  const f = facts(r, x);
  const key = dealNext(f).key;
  const call = callOf(r, today);
  if (slipped(r, today) && key !== "sign" && call?.day !== today && !setAside(r, today)) return movedCard(r, x);
  if (key === "call") {
    if (call!.day !== today) return trackOf(r, x);
    const say = stepCard(f, r.name, { short: true });
    const mins = call!.time ? Number(call!.time.slice(0, 2)) * 60 + Number(call!.time.slice(3)) : 1440;
    return card(r, { rank: 1, order: 9_000 - mins, step: "call", label: call!.time ? `Today, ${timeWords(call!.time)}` : "Today", tone: "due", title: say.title, taps: [{ t: say.button, go: "open" }, { t: "Change", go: "meet" }], did: { t: ALREADY, go: "call" } });
  }
  if (setAside(r, today)) return null;
  // "Pick a day" with no words: on that day the step itself is what they asked for.
  const picked = !!r.remind && !r.remind.text && r.remind.day <= today;
  const late = r.due ? daysFrom(r.due, today) : null;
  const say = stepCard(f, r.name);
  const main = mainTap(r, key, say.button);
  const lift = (c: TodayCard): TodayCard => (picked && r.remind!.day === today ? { ...c, rank: 1, order: 5_000 } : c);
  const waits = (label: string, since: string, o: Partial<TodayCard> = {}): TodayCard => lift(card(r, { rank: 2, order: Math.max(0, daysFrom(since, today)), step: key, label, tone: "hot", title: say.title, taps: [main, PICK_A_DAY], did: { t: ALREADY, go: "step" }, ...o }));
  switch (key) {
    case "first":
      if (!picked) return null;
      return card(r, { rank: 1, order: 5_000 + daysFrom(r.remind!.day, today), step: "first", label: "Reminder", tone: "due", title: say.title, taps: [main, PICK_A_DAY], did: { t: ALREADY, go: "wrote" } });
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
      return waits(`Call ${((w) => (w === "yesterday" ? w : shortDay(call!.day)))(ago(call!.day, today))}`, call!.day, { taps: [main, { t: "Pick a day", go: "meet" }], did: { t: ALREADY, go: "log" } });
    default:
  }
  if (!FOLLOWS.includes(key) || late === null || late < 0) return trackOf(r, x);
  // The day came from a reminder with words, which has its own card: one thing to do, not two.
  if (r.remind?.text && r.remind.day <= today && r.due === r.remind.day) return null;
  const did: TodayCard["did"] = { t: ALREADY, go: key === "send" ? "terms" : "step" };
  const taps = key === "signed" ? [main, SIGNED_TAPS[1], PICK_A_DAY] : key === "ask" ? [main, { t: "They replied", go: "replied" as const }, PICK_A_DAY] : [main, PICK_A_DAY];
  if (key === "send" && f.wants) return waits("Wants a proposal", r.due!, { taps, did });
  const label = key === "signed" && r.saidYes ? `Said yes ${ago(r.saidYes, today)}` : key === "nudge" && r.intro?.askedAt ? `Asked ${ago(x.day(r.intro.askedAt), today)}` : `${STAGE_WORDS[r.stage]}, ${late === 0 ? "due today" : `${count(late, "day")} late`}`;
  return lift(card(r, { rank: late > 0 ? 3 : 4, order: late, step: key, label, tone: late > 0 ? "hot" : "due", title: say.title, taps, did }));
}

/** A week before the month work starts, and nothing else to do on the deal: is it still that month? */
function trackOf(r: PipelineRec, x: Ctx): TodayCard | null {
  if (r.stage !== "proposal" || !r.start || !isMonth(r.start) || r.onTrack === r.start || setAside(r, x.today)) return null;
  const left = daysFrom(x.today, `${r.start}-01`);
  if (left < 1 || left > 7) return null;
  const month = monthLong(r.start, x.today);
  return card(r, { rank: 4, order: -left, step: "track", label: `Starts in ${month}`, tone: "due", title: `Check that ${r.name ?? "this company"} still starts in ${month}.`, taps: [{ t: "Draft check-in", go: "write" }, { t: "Change month", go: "month" }], did: { t: ALREADY, go: "track" } });
}

/** The member's own words for today: a card of its own, beside whatever the deal needs. */
function remindOf(r: PipelineRec, x: Ctx): TodayCard | null {
  const m = r.remind;
  if (!m || m.day > x.today || (!isOpen(r.stage) && r.stage !== "won")) return null;
  if (!m.text && r.stage !== "won") return null;
  const n = daysFrom(m.day, x.today);
  const title = m.text ? (/[.!?]$/.test(m.text) ? m.text : `${m.text}.`) : `Check in with ${r.name ?? "this client"}.`;
  const main: Tap = r.stage === "won" ? { t: "Open the deal", go: "deal" } : r.stage === "reach" ? { t: r.name === null ? "Open the company" : "Write a note", go: r.name === null ? "open" : "first" } : { t: "Draft a note", go: "write" };
  return card(r, { rank: 1, order: 5_000 + n, step: "remind", label: n > 0 ? `Reminder, ${ago(m.day, x.today)}` : "Reminder", tone: "due", title, ...(m.text ? { line: r.name ?? "A locked company" } : {}), taps: [main, PICK_A_DAY], did: { t: ALREADY, go: "remind" } });
}

/** A closed deal whose day to check back has come, while no other deal there is open or won. */
function backOf(r: PipelineRec, x: Ctx, busy: Set<string>): TodayCard | null {
  if ((r.stage !== "lost" && r.stage !== "notnow") || !r.backOn || r.backOn > x.today || r.never || busy.has(r.company)) return null;
  const on = x.day(r.dates[r.stage] ?? r.updatedAt);
  const why = r.lostWhy && r.lostWhy !== "cleared" ? `, ${LOST_WORDS[r.lostWhy].toLowerCase()}` : "";
  return card(r, { rank: 1, order: 1_000 + daysFrom(r.backOn, x.today), step: "back", label: "Check back", tone: "due", title: `Check back with ${r.name ?? "this company"}.`, line: `Closed ${shortDay(on)}${why}.`, taps: [{ t: "Draft a note", go: "first" }, { t: "Pick a day", go: "backday" }], did: { t: ALREADY, go: "back" } });
}

/** How many targets one start is: a morning's work, and the most "Pick 3" picks. */
export const START_WITH = 3;
/** Targets with nothing out, the ones to write to first at the front: someone can open the door, a name to write to, open for the member, then the newest. */
export function toStart(entries: readonly PipelineRec[], x: Ctx): PipelineRec[] {
  const score = (r: PipelineRec) => (x.warm?.(r.company) || r.lead || r.team || r.route ? 4 : 0) + (r.to.name ? 2 : 0) + (r.name !== null ? 1 : 0);
  return entries
    .filter((r) => notStarted(r) && !r.remind)
    .map((r) => ({ r, s: score(r), at: r.dates.reach ?? r.createdAt }))
    .sort((a, b) => b.s - a.s || b.at.localeCompare(a.at) || a.r.id.localeCompare(b.r.id))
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
    return card(r, { ...base, title: r.name === null ? say.title : `${r.name} has no note yet.`, taps: [{ t: say.button, go: r.name === null ? "open" : "first" }, PICK_A_DAY], did: { t: ALREADY, go: "wrote" } });
  }
  const n = Math.min(START_WITH, free.length);
  return { ...card(null, { ...base, title: `${count(all.length, "target")} have no note yet. Start with ${n}.`, taps: [{ t: `Pick ${n}`, go: "pick" }, ...(oldTargets(entries, x).length ? [{ t: "Clear old ones", go: "clear" as const }] : [])], did: { t: ALREADY, go: "list" } }), key: "start" };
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
  return card(null, {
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
/** What comes next when nothing is due: "Next: Kestrel Bio, Monday." Null when nothing is planned. */
export function nextUp(entries: readonly PipelineRec[], x: Ctx): string | null {
  const days = entries.flatMap((r) => {
    const call = isOpen(r.stage) ? callOf(r, x.today) : null;
    const d = isOpen(r.stage) || r.stage === "won" ? [call && !call.past ? call.day : null, r.remind?.day, isOpen(r.stage) ? r.due : null] : r.stage === "lost" || r.stage === "notnow" ? [r.backOn] : [];
    return d.filter((v): v is string => !!v && v > x.today).map((day) => ({ day, r }));
  });
  if (!days.length) return null;
  const { day, r } = days.reduce((a, b) => (b.day < a.day ? b : a));
  return `Next: ${r.name ?? "a locked company"}, ${dayNear(day, x.today)}.`;
}

/* ---------- the board ---------- */

export interface BoardRow {
  rec: PipelineRec;
  text: string;
  /** Late, or waiting on the member: gold, and first. */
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
  const call = callOf(r, today);
  const again = setAside(r, today) ? dayShort(r.remind!.day, today) : null;
  if (slipped(r, today) && key !== "sign" && call?.day !== today && !again) return hot(`Moved to ${monthLong(monthOf(today), today)}`, 1_000);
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
      if (n >= OLD_TARGET_DAYS) return hot(`No note, ${n} days`, n);
      return calm(n === 0 ? "Added today" : n === 1 ? "Added yesterday" : `No note, ${n} days`);
    }
    case "reply": {
      const n = daysFrom(x.day(r.dates.replied ?? r.updatedAt), today);
      return again ? calm(`${verb} ${again}`) : n > 0 ? hot(`Waiting ${count(n, "day")}`, n) : calm("Replied today");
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
      return late !== null && late > 0 ? hot("Said yes, not signed", late) : calm("Said yes, not signed");
    default:
  }
  if (late === null) return calm(key === "nudge" ? `Asked ${f.intro!.by}` : "Waiting to hear back");
  if (late > 0) return hot(`${count(late, "day")} late`, late);
  return calm(`${verb} ${dayShort(r.due!, today)}`);
}
/** Late first, the longest late at the top, then what comes soonest (the oldest target first), then the one worth most. */
function sortRows(rows: BoardRow[], x: Ctx): BoardRow[] {
  const soon = (v: BoardRow) => (v.rec.stage === "reach" && !v.rec.due ? `~${String(9_999 - Math.min(9_999, targetAge(v.rec, x))).padStart(4, "0")}` : ((c) => (c && !c.past ? c.day : null) ?? v.rec.due ?? "9999")(callOf(v.rec, x.today)));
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

/** Why a closed deal closed, and when Merlin asks again: "Bad timing, back Mar 24". */
export function closedLine(r: PipelineRec, x: Ctx): string {
  const on = x.day(r.dates[r.stage] ?? r.updatedAt);
  if (r.stage === "won" && r.pays) return r.pays.over ? `Won, ended ${shortDay(r.pays.over)}` : `Won, ${r.pays.says}`;
  if (r.stage === "won") return r.won ? `Won, ${dollars(r.won.monthly)} a month` : `Won ${shortDay(on)}`;
  if (r.stage === "quiet") return `Quiet since ${shortDay(r.lastOut ? x.day(r.lastOut) : on)}`;
  if (r.lostWhy === "cleared") return `Cleared ${shortDay(on)}`;
  const why = r.lostWhy ? LOST_WORDS[r.lostWhy] : r.stage === "lost" ? "Lost" : "Not now";
  return r.never ? why : r.backOn ? `${why}, back ${shortDay(r.backOn)}` : `${why} ${shortDay(on)}`;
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
      .map((rec) => ({ rec, text: closedLine(rec, x) }));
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
  // Their client in Money: its price and everything that changes it are there, so this page says Money's words and opens it.
  if (r.stage === "won" && r.pays) {
    const { says, start, over } = r.pays;
    return {
      label: `Won ${shortDay(on)}`,
      tone: "due",
      title: over ? `Ended ${shortDay(over)}.` : `${says}${start ? ` ${start > monthOf(today) ? "from" : "since"} ${monthLong(start, today)}` : ""}.`,
      taps: [
        { t: "See in Money", go: "win" },
        { t: r.name === null ? "Open the company" : `Open ${r.name}`, go: "open" },
      ],
      did: null,
    };
  }
  if (r.stage === "won") {
    const say = stepCard(f, r.name, { own: true });
    return {
      label: `Won ${shortDay(on)}`,
      tone: "due",
      title: r.won ? `${dollars(r.won.monthly)} a month${r.won.start ? ` from ${monthLong(r.won.start.slice(0, 7), today)}` : ""}${r.won.months ? `, for ${count(r.won.months, "month")}` : ""}.` : say.title,
      taps: [
        { t: r.won ? "Change the terms" : "Add the terms", go: "win" },
        { t: r.name === null ? "Open the company" : `Open ${r.name}`, go: "open" },
      ],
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
  const call = callOf(r, today);
  if (slipped(r, today) && key !== "sign" && call?.day !== today) {
    const c = movedCard(r, x);
    return { label: c.label, tone: "hot", title: inDoubt(r, today) ? "Is this deal still real?" : stepCard({ ...f, call: null }, r.name, { own: true }).title, ...(c.line ? { line: c.line } : {}), taps: c.taps, did: c.did };
  }
  // The day it is for: the member's reminder, or the deal's own. Said only while it is ahead.
  const ahead = r.due && r.due > today && key !== "call" ? onDay(r.due, today) : null;
  const say = stepCard(f, r.name, { own: true, on: ahead });
  const main = mainTap(r, key, say.button);
  const change: Tap = { t: "Change", go: key === "call" || key === "log" ? "meet" : "day" };
  const taps = key === "signed" ? [main, SIGNED_TAPS[1], change] : key === "ask" ? [main, { t: "They replied", go: "replied" as const }] : [main, change];
  const words = r.remind?.text ? `Reminder ${r.remind.day <= today ? "today" : onDay(r.remind.day, today)}: ${r.remind.text}` : null;
  return { label: "Next step", tone: "due", title: say.title, ...(words ? { line: words } : {}), taps, did: { t: ALREADY, go: key === "send" ? "terms" : key === "sign" ? "sign" : key === "log" ? "log" : key === "call" ? "call" : key === "first" ? "wrote" : "step" } };
}

/** Who is on a deal, the main person first. */
export function facesOf(r: Pick<PipelineRec, "to" | "decides" | "people">): DealFace[] {
  const main: DealFace[] = r.to.name || r.to.role ? [{ id: MAIN_PERSON, name: r.to.name, role: r.to.role, decides: !!r.decides, google: r.to.google }] : [];
  return [...main, ...(r.people ?? []).map((p) => ({ id: p.id, name: p.name, role: p.role ?? null, decides: !!p.decides, google: !!p.google }))];
}
/** "COO, decides", "COO", "Decides", or "" when only the name is known. */
export const faceLine = (p: DealFace): string => (p.name && p.role ? `${p.role}${p.decides ? ", decides" : ""}` : p.decides ? "Decides" : "");

export interface HistoryRow {
  key: string;
  at: string;
  text: string;
  /** More on the same row: what the member typed about a call. */
  sub?: string;
  /** The member's own note: a tap changes it. */
  note?: string;
}
/** The deal's history in plain words, newest first: what went out and came in, calls, and the member's own notes. */
export function historyOf(r: PipelineRec): HistoryRow[] {
  const who = r.to.name ? first(r.to.name) : null;
  const by = r.intro ? first(r.intro.by) : null;
  const say = (t: string): string | null => {
    if (/^Call logged/.test(t)) return null;
    if (/^Sent (by email|on LinkedIn|on Merlin)$/.test(t) || t === "You wrote to them") return "You sent a note";
    if (t === "Sent through an intro" || t === "Asked for an intro") return by ? `You asked ${by} for an intro` : "You asked for an intro";
    if (t === "The person you asked for an intro wrote back") return by ? `${by} wrote back` : t;
    if (t === "The intro was made") return by ? `${by} made the intro` : t;
    if (/^They replied/.test(t) || t === "You moved it to Replied") return `${who ?? "They"} wrote back`;
    if (/^You moved it to /.test(t)) return `Moved to ${t.slice(16)}`;
    if (/^Meeting /.test(t)) return "A meeting is on your calendar";
    if (/^Proposal sent/.test(t)) return "Your proposal went out";
    if (/^Followed up/.test(t)) return "You followed up";
    if (/^Won/.test(t)) return "You won the deal";
    if (/^Went quiet/.test(t)) return "No reply, so the deal went quiet";
    if (t === "Marked lost") return "You closed the deal";
    if (t === "Marked not now") return "You put the deal on hold";
    if (/^Target: you/.test(t)) return "You added the deal";
    if (/^Target: a peer/.test(t)) return r.lead ? `${first(r.lead.by)} referred this deal to you` : "A peer referred this deal to you";
    if (/ referred this to you$/.test(t)) return t.replace(/ referred this to you$/, " referred this deal to you");
    if (/^Value: /.test(t)) return `Price: ${t.slice(7)}`;
    if (/^Terms: /.test(t)) return t.replace("/mo", " a month").replace("/hr", " an hour").replace(" hrs a week", " hours a week");
    return t;
  };
  const rows: HistoryRow[] = [];
  r.log.forEach((l, i) => {
    const text = say(l.text);
    if (text) rows.push({ key: `l${i}`, at: l.at, text });
  });
  for (const c of r.calls ?? []) {
    const how = CALL_WORDS[c.how];
    rows.push({ key: `c${c.id}`, at: c.at, text: `Call${who ? ` with ${who}` : ""}${c.how === "done" ? " done" : `: ${how.charAt(0).toLowerCase()}${how.slice(1)}`}`, ...(c.text ? { sub: c.text } : {}) });
  }
  for (const n of r.notes) rows.push({ key: `n${noteKey(n)}`, at: n.at, text: n.text, note: noteKey(n) });
  (r.paper?.log ?? []).forEach((p, i) => rows.push({ key: `p${i}`, at: p.at, text: p.text }));
  const out = rows.map((v, i) => ({ v, i })).sort((a, b) => b.v.at.localeCompare(a.v.at) || b.i - a.i).map((s) => s.v);
  // The same words twice in one minute (a note sent, and the deal moved by it) are one row.
  return out.filter((v, i) => i === 0 || v.text !== out[i - 1].text || v.at.slice(0, 16) !== out[i - 1].at.slice(0, 16));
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

/** A price as it is typed, with its commas: "9000" is "9,000" and "$12000" is "12,000"; "9.5k" stays. What isn't one number is left alone. */
export function typedDollars(raw: string): string {
  const t = raw.replace(/^\s*\$?\s*/, "");
  const m = /^(\d[\d,]*)(\.\d*)?(\D*)$/.exec(t);
  return m ? `${m[1].replace(/,/g, "").replace(/\B(?=(?:\d{3})+$)/g, ",")}${m[2] ?? ""}${m[3]}` : t;
}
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
export function addsToBest(amount: number | null, months: number | null, start: string | null, today: string): number | null {
  if (!amount || !start) return null;
  const year = Array.from({ length: 12 }, (_, i) => plusMonths(monthOf(today), i));
  const { cells } = dealMonths({ id: "", name: "", cents: Math.round(amount * 100), start, ...(months ? { months } : {}) }, today, year);
  return cells.reduce((n, c) => n + c.cents, 0) / 100;
}
/** A proposal as the money engine counts it (lib/money.ts). Cents 0 while the price or the start month is missing: it is named as not counted. Null at every other stage. */
export function moneyDealOf(r: PipelineRec, today: string): MoneyDeal | null {
  if (r.stage !== "proposal") return null;
  const price = r.once ?? r.value ?? 0;
  return { id: r.id, name: r.name ?? "Locked company", cents: r.start ? Math.round(price * 100) : 0, start: r.start ?? monthOf(today), ...(r.once ? { once: true } : {}), ...(r.months ? { months: r.months } : {}), ...(r.moved ? { moved: r.moved } : {}) };
}
/**
 * The proposals nothing counts yet, and what to say: "1 proposal isn't counted yet." with "Add a price". With no Money page to
 * count them, what is missing ("1 proposal needs a price."). Null when every one counts.
 */
export function uncountedOf(entries: readonly PipelineRec[], today: string, money = true): { recs: PipelineRec[]; text: string; button: string } | null {
  const recs = entries.filter((r) => {
    const d = moneyDealOf(r, today);
    return !!d && !(d.cents > 0);
  });
  if (!recs.length) return null;
  const free = recs.filter((r) => !r.once && !r.value).length;
  const one = recs.length === 1;
  const what = !free ? "start month" : free === recs.length ? "price" : "price or start month";
  const text = `${count(recs.length, "proposal")} ${money ? `${one ? "isn't" : "aren't"} counted yet` : `${one ? "needs" : "need"} a ${what}`}.`;
  return { recs, text, button: one ? `Add a ${what}` : "Finish them" };
}
