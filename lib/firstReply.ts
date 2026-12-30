/**
 * "Your first reply" (owner, approved Dec 24, 2026): the plan at the top of a trial member's Home that takes them to one
 * real reply. RN_FIRST_REPLY=1 turns it on; without it nothing here runs and Home is what it was.
 *
 *   start    up to three notes to send
 *   ask      one question: "Did you send the note?", "Did Omar reply?", "Does Omar want to talk?"
 *   waiting  who was written to, and who is due a follow-up by the deal's own day
 *   won      they replied and want to talk: write back, or say the call is booked
 *   ending   the trial's last LAST_DAYS days, with the member's own conversations
 *
 * A deal counts for the plan only when its note went out in the trial and the answer came after it, and only while it is
 * open or won. A no closes it and the plan goes on to the next person. Once a call is booked the plan is done.
 *
 * It keeps no record of its own. The picks are Crystal Ball's (lib/movesView.ts), the way in is the company record's
 * (lib/company/record.ts), and who was written to, when, and what came of it is the member's pipeline (lib/pipeline.ts).
 * lib/dayList.ts builds the input; `firstReply` decides the state. Pure: relative imports only.
 */
import type { DayCo, DayFollow, DayWay } from "./dayTypes";
import { agoWords, factOf, leadSignal, type AskAnswer } from "./company/record";
import { waitsOnMember } from "./dealNext";
import { setAside } from "./pipeToday";
import { lastSend, noteSeen, planSeen, shortDay, type OpenedNote, type PipelineEntry, type PipelineRec, type PipelineView, type PlanDo } from "./pipeline";
import type { Move } from "./moves";
import type { CompanyRec } from "./tableTypes";
import { sigAgeDays, type RadarRow } from "./radar/types";
import { localDay } from "./localDay";
import { PLAN_TAB, PLAN_TAB_NEXT, callName, isJob, isName, noName, type PlanStep } from "./firstReplyWords";
import { COMPANY_SAY } from "./priceWords";

export * from "./firstReplyWords";

export const PLAN_NOTES = 3;
/** Where Merlin can't see a reply, it asks from this many days on, one question a day. */
export const ASK_AFTER_DAYS = 2;
export const LAST_DAYS = 3;
/** The reply's card stays this long, or until a call is booked. */
export const WON_DAYS = 7;
/** In the last days a reply this fresh still leads. */
const FRESH_WON_DAYS = 1;
export const PLAN_ROWS = 4;
/** In the last days a fourth row would push the price off a phone's first screen. */
export const TALK_ROWS = 3;
/** Companies looked at for the picks: the day's own and the next ranked ones. */
export const PLAN_POOL = 12;

/** The signals a pick may stand on (owner): hiring now, new funding, a leader gone. */
const REAL_SIGNALS = new Set(["role", "funding", "departure"]);

export interface PlanPick {
  co: DayCo;
  /** "Northwind Labs is hiring a Head of Sales" */
  head: string;
  /** "Dana can introduce you". Where the rows would say the same (ReplyPlan.same): "Posted 2 days ago", or nothing. */
  sub: string | null;
  /** Beside "Note 1 of 3": "Northwind Labs · posted 4 days ago". */
  why: string;
  /** Opened with one of the trial's free opens first. */
  open: boolean;
  /** The way its note is written from, only where the company's own page leads with a fractional who works there now. */
  way?: DayWay;
}
export interface PlanSent {
  entry: string;
  co: DayCo;
  /** "Omar Haddad", "The CFO"; with nobody named, the company. After an introduction, who decides there: the note goes to them. */
  who: string;
  /** write: who made the introduction, in a sentence ("Dana"). */
  by?: string;
  /** In a sentence: "Omar", "the CFO", "Quarry Analytics", "this company". */
  first: string;
  /** A person by name: their picture, and a button that says "Omar". A role or a company has the logo, and "Write back". */
  named: boolean;
  /** "Quarry Analytics · sent 5 days ago" */
  when: string;
  /**
   * reply: they wrote last. write: the introduction is made, the note to who decides is next. read: the one asked wrote back
   * on Merlin. follow: a follow-up is due. open: the deal has moved on, and is on Pipeline. Null: nothing to do but wait.
   */
  act: "reply" | "write" | "read" | "follow" | "open" | null;
  /** read: the conversation. */
  chat?: string;
  /** Where the deal stood when this was drawn (lib/pipeline.ts planSeen). */
  seen: string;
  /** They haven't replied, as far as Merlin knows: "They replied" shows. */
  waits: boolean;
  /** An introduction asked for: "They replied" asks this first. */
  intro?: PlanAsk;
}
export interface PlanAsk {
  /** sent: a note opened and not confirmed. talk: they replied. reply, intro: Merlin can't see an answer itself. */
  kind: "sent" | "talk" | "reply" | "intro";
  entry: string | null;
  co: DayCo;
  first: string;
  /** "Did Omar reply?" */
  head: string;
  /** "You wrote to Omar at Fernhill Data on Tuesday." */
  line: string | null;
  /** The three answers. No third one for a note not confirmed. */
  yes: string;
  later: string;
  no: string | null;
  seen: string;
  /** What "Not yet" and "Yes, Omar does" are kept under (lib/pipeline.ts planTap): a newer note asks again. */
  key: string;
  /** Merlin saw this reply itself: "That wasn't a reply" shows. */
  fix?: true;
  /** It came from someone there who is not the one written to. */
  other?: true;
  /** sent: the note, for "Yes, I sent it". */
  note?: Pick<OpenedNote, "to" | "channel" | "intro" | "route" | "follow">;
}
export type PlanState = "start" | "ask" | "waiting" | "won" | "ending";
export interface ReplyPlan {
  state: PlanState;
  /** No reply, call or client on file from before: "first" may be said. */
  first: boolean;
  /** Notes the plan asks for: 3, or as many as there were real companies for. */
  goal: number;
  picks: PlanPick[];
  /** What the rows would say over again: said once, on the card's own line. */
  same: string | null;
  /** Every pick shown has an email, the member's own or one that opens here. */
  ready: boolean;
  /** Another real company is ready to take a pick's place ("Swap a company"). */
  swap: boolean;
  sent: PlanSent[];
  ask: PlanAsk | null;
  /** "Did you send the note to Priya?", under a card that leads it. */
  also: PlanAsk | null;
  /** They replied and want to talk. */
  won: { entry: string; co: DayCo; first: string; /** A person by name, and it was them who wrote. */ named: boolean; /** Their only reply on file. */ only: boolean; /** They wrote last. */ waits: boolean; seen: string } | null;
  /** A client won in the trial (the last days). */
  win: DayCo | null;
  talks: PlanSent[];
  /** Real counts since the trial began: every note that went out, and the answers on deals still going. */
  n: { notes: number; replies: number; calls: number };
  /** Gmail can be connected and isn't: Merlin can't see a reply. */
  connect: boolean;
  /** The trial's last day, "Saturday", "tomorrow" or "today" (ending). */
  ends: string | null;
  /** Companies the trial opened that lock again with it: how many, and which of the ones named on the card (the first TALK_ROWS). */
  closes: { n: number };
  /** Emails that open for 0 credits: how many are left, and whose (public person ids). */
  free: { left: number; people: string[] };
}

/* ---------- the picks ---------- */

export interface PickIn {
  row: RadarRow;
  rec: CompanyRec;
  open: Move["open"];
  /** What Merlin has on who is there, with the member's own locks (buildMove). */
  kind: Move["way"]["kind"];
  /** Its way in, as its own page has it. */
  way: DayWay | null;
  /** Where that is a fractional in their seat there: the way to the client itself (lib/company/record.ts clientWay). */
  client?: DayWay | null;
  warm: boolean;
  /** Still locked: whom the member could write to once it is open (lib/paths/ways.ts onceOpen). */
  once?: "warm" | "named" | null;
  /** The one the note goes to has an email: the member's own, or one on file here. */
  mail?: boolean;
  /** Opened for the member today: it keeps its place on the card. */
  fresh?: boolean;
  fn: string | null;
  today: string;
}
export type PlanPicked = PlanPick & { to: string | null; mail: boolean; day: string | null };
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
/** The one the note goes to. */
export const noteTo = (w: DayWay | null): string | null => (!w ? null : (w.kind === "intro" ? w.nodes.find((n) => n.role === "via") : w.nodes[w.nodes.length - 1])?.label ?? null);

/** Only a signal the plan may name: the open role, new funding, a leader who left. Null: this company has none. */
export function realRow(row: RadarRow, open: Move["open"]): RadarRow | null {
  if (open) return row;
  const sigs = (row.sigs ?? []).filter((g) => REAL_SIGNALS.has(g.kind) && !!g.line);
  if (sigs.length) return { ...row, sigs, kinds: sigs.map((g) => g.kind), lines: sigs.map((g) => g.line) } as RadarRow;
  return !row.sigs?.length && row.kinds[0] && REAL_SIGNALS.has(row.kinds[0]) && row.lines[0] ? { ...row, kinds: [row.kinds[0]], lines: [row.lines[0]] } : null;
}

/** "4 days ago": how long ago the role was posted, else its signal. Only a day on file is said. */
function sinceWhen(row: RadarRow, open: Move["open"], today: string): string | null {
  const day = open?.since?.slice(0, 10) ?? leadSignal(row, !!open)?.at ?? null;
  const n = day ? sigAgeDays(day, today) : null;
  return n !== null && n >= 0 && n < 60 ? agoWords(n) : null;
}
/** The news in Merlin's own short words for it (lib/radar/format.ts KIND). */
const NEWS: Partial<Record<RadarRow["kinds"][number], string>> = { funding: "raised money", departure: "leader off the team page" };
/** Which company and why now, on one line of the note's sheet: "Northwind Labs · posted 4 days ago", "Fernhill Data · raised money 2 days ago". */
export function whyNow(co: string | null, row: RadarRow, open: Move["open"], today: string): string {
  const when = sinceWhen(row, open, today);
  const news = open ? null : NEWS[leadSignal(row, false)?.kind ?? row.kinds[0]];
  return `${co ?? "This company"} · ${news ? [news, when].filter(Boolean).join(" ") : when ? `posted ${when}` : "open now"}`;
}

/** At a company still locked, where nobody is named yet. */
const KNOWS = "Merlin knows who to write to";
const WARM = "You have a warm path in";
/** The plan's note goes to the client: past a fractional in their seat there, to whoever decides or can bring the member in. */
const clientOf = (x: Pick<PickIn, "way" | "client">): DayWay | null => x.client ?? x.way;
/** How near the way in is, the best first, and its words. Null: no way the plan may offer. */
export function planWay(x: Pick<PickIn, "way" | "client" | "kind" | "warm" | "once">): { rank: number; sub: string } | null {
  const w = clientOf(x);
  if (!w || w.catchUp) return null;
  const to = noteTo(w);
  const f = to ? callName(to) : "";
  if (w.kind === "locked") {
    // The names open with the company. What is said here is only that Merlin has someone to write to, and only where the tap finds them.
    const near = x.warm || x.kind === "know";
    if (!x.once || !(near || x.kind === "buyer")) return null;
    return near && x.once === "warm" ? { rank: WARM_LOCKED, sub: WARM } : { rank: 5, sub: KNOWS };
  }
  if (!w.route && !w.record) return null;
  if (w.kind === "intro") return /can introduce you\.$/.test(w.head) ? { rank: 0, sub: `${f} can introduce you` } : / knows .*\.$/.test(w.head) ? { rank: 0, sub: w.head.replace(/\.$/, "") } : { rank: 3, sub: w.head.replace(/\.$/, "") };
  if (w.kind === "know") return { rank: 1, sub: /^You know the (.+) directly\.$/.test(w.head) ? `You know ${f}, the ${/^You know the (.+) directly\.$/.exec(w.head)![1]}` : `You know ${f}` };
  if (w.kind === "write") {
    const t = w.nodes[w.nodes.length - 1]?.sub;
    return { rank: 4, sub: t && t.length <= 24 && isJob(t) ? `Write to ${f}, the ${t}` : `Write to ${f}` };
  }
  return null;
}
const WARM_LOCKED = 2;

/**
 * The plan's picks: the nearest way in first, the ones with an email first within each, then the day's own order. A company
 * with no real signal or no real way in is no pick. One the member opened today never drops off the card for having opened.
 */
export function planPicks(xs: readonly PickIn[], opensLeft: number): PlanPicked[] {
  return xs
    .flatMap((x, k) => {
      const row = realRow(x.row, x.open);
      const way = planWay(x);
      const locked = !!x.rec.hidden;
      if (!row || !way || (locked && opensLeft <= 0)) return [];
      const name = locked ? x.row.name ?? x.rec.shownName ?? null : x.rec.name;
      const line = factOf(name, x.rec, row, x.open, x.fn).replace(/\.$/, "");
      const day = ((when) => (when && x.open && tidy(x.open.title) ? `posted ${when}` : when))(sinceWhen(row, x.open, x.today));
      return [{ rank: x.fresh ? Math.min(way.rank, WARM_LOCKED) : way.rank, fresh: !!x.fresh, k, p: { co: { id: x.rec.id, name, locked }, head: line, sub: way.sub, why: whyNow(name, row, x.open, x.today), open: locked, to: locked ? null : noteTo(clientOf(x)), mail: !!x.mail, day: day && cap(day), ...(x.client && !locked ? { way: x.client } : {}) } }];
    })
    .sort((a, b) => Math.min(a.rank, 4) - Math.min(b.rank, 4) || Number(b.fresh) - Number(a.fresh) || Number(b.p.mail) - Number(a.p.mail) || a.rank - b.rank || a.k - b.k)
    .map((x) => x.p);
}

/* ---------- the state ---------- */

/** A note opened from the plan, with its company as the member sees it. */
export type PlanOpened = Omit<OpenedNote, "companyId"> & { co: DayCo };
export interface PlanIn {
  nowMs: number;
  today: string;
  tz: string;
  /** paid: they chose a plan during the trial. The plan goes on to the trial's own end, and never asks them to pay. */
  trial: { from: string; ends: string; paid?: boolean };
  pipe: Pick<PipelineView, "entries" | "intros" | "sees">;
  raw: ReadonlyMap<string, Pick<PipelineEntry, "lastOut" | "channel" | "conversationId" | "log" | "dates">>;
  answers: ReadonlyMap<string, AskAnswer>;
  /** Questions and rows put away (PipelineLog.off): key -> when. */
  off: Readonly<Record<string, string>>;
  opened?: readonly PlanOpened[];
  /** A client or a seat of their own is on file. */
  client?: boolean;
  /** A company was set aside today ("Not this one"). */
  aside?: boolean;
  /** Public ids. */
  closes?: readonly string[];
  /** Who decides at a company the member was introduced to, by name (company public id). */
  decides?: ReadonlyMap<string, string>;
  picks: readonly (PlanPick & { mail?: boolean; day?: string | null })[];
}
const DAY = 86_400_000;
const num = (ymd: string) => Math.round(Date.parse(`${ymd}T00:00:00Z`) / DAY);
const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "today", "yesterday", "on Tuesday", "on Dec 14". */
export function onDay(day: string, today: string): string {
  const n = num(today) - num(day);
  return n === 0 ? "today" : n === 1 ? "yesterday" : n > 1 && n < 7 ? `on ${WEEK[new Date(`${day}T00:00:00Z`).getUTCDay()]}` : `on ${shortDay(day)}`;
}
const coOf = (r: Pick<PipelineRec, "company" | "name">): DayCo => ({ id: r.company, name: r.name, locked: r.name === null });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** Who, in a sentence: "Omar", "the CFO", else the company, "this company" while it is locked. */
const called = (who: string | null, co: DayCo): string => (who ? (noName(who) ? lower(who) : callName(who)) : co.name ?? "this company");

const MOVED = ["replied", "meeting", "proposal", "won"] as const;
type Moved = (typeof MOVED)[number];
const moved = (e: Pick<PipelineRec, "stage">): boolean => (MOVED as readonly string[]).includes(e.stage);

/** What each deal is to the plan, by its own dates: when its first word went out, and when an answer came after it. */
function reading(entries: PlanIn["pipe"]["entries"], intros: PlanIn["pipe"]["intros"], from: string) {
  const asks = intros.filter((i) => i.side === "asked");
  /** The note, or the introduction asked for. */
  const out = (e: PipelineRec): string | null => e.dates.sent ?? asks.filter((i) => i.entry === e.id).map((i) => i.askedAt).sort()[0] ?? null;
  const mine = (e: PipelineRec) => (out(e) ?? "") >= from;
  const after = (e: PipelineRec, k: Moved): string | null => (mine(e) && (e.dates[k] ?? "") >= out(e)! ? e.dates[k]! : null);
  const answer = (e: PipelineRec) => MOVED.flatMap((k) => after(e, k) ?? []).sort()[0] ?? null;
  // An ask counts whatever came of it: a no puts its deal back at Target, and the ask still went out.
  const written = new Set([...entries.filter(mine).map((e) => e.company), ...asks.filter((i) => i.company && i.askedAt >= from).map((i) => i.company!)]);
  return { out, mine, after, answer, written, got: entries.filter((e) => moved(e) && !!answer(e)) };
}
/** "Does Omar want to talk?", answered yes, is kept under this key. */
const talkKey = (e: Pick<PipelineRec, "id" | "dates">) => `talk:${e.id}|${e.dates.replied}`;
export const askKey = (entry: string, lastOut: string) => `reply:${entry}|${lastOut}`;

/** The plan as it stands, or null: today's Home. Never a guess: every row is a deal of theirs or a real pick. */
export function firstReply(x: PlanIn): Omit<ReplyPlan, "free"> | null {
  // The same few moments are asked about over and over, and a day in someone's time zone is slow to work out.
  const days = new Map<string, string>();
  const local = (iso: string): string => days.get(iso) ?? ((day) => (days.set(iso, day), day))(iso.length > 10 ? localDay(Date.parse(iso), x.tz) : iso);
  const ago = (iso: string) => Math.max(0, num(x.today) - num(local(iso)));
  const es = x.pipe.entries;
  const r = reading(es, x.pipe.intros, x.trial.from);
  const n = { notes: r.written.size, replies: r.got.length, calls: r.got.filter((e) => r.after(e, "meeting")).length };
  const answered = (e: PipelineRec) => MOVED.some((k) => !!e.dates[k]);
  // "First" is only said of a first: no client on file, and no answer from anyone, a no included, but the ones the plan counts.
  const first = !x.client && !es.some((e) => !r.got.includes(e) && (answered(e) || (r.mine(e) && e.stage === "lost")));

  /* ----- each deal as a row ----- */
  const made = (e: PipelineRec) => x.pipe.intros.find((i) => i.side === "asked" && i.entry === e.id && i.status === "made" && !!i.madeAt) ?? null;
  const said = (e: PipelineRec) => {
    const a = e.intro?.status === "asked" ? x.answers.get(e.intro.id) : undefined;
    return a?.waiting ? a : null;
  };
  // An intro asked for at Target went out when it was asked, not when the deal last moved.
  const lastOut = (e: PipelineRec) => (e.stage === "reach" ? e.intro?.askedAt : null) ?? x.raw.get(e.id)?.lastOut ?? e.dates.sent ?? e.createdAt;
  /** The day said of it: a deal reopened or moved by hand sent nothing that day. */
  const sentOn = (e: PipelineRec) => ((v) => (v && e.stage !== "reach" ? lastSend(v, e.intro?.status === "asked") : lastOut(e)))(x.raw.get(e.id));
  const seen = (e: PipelineRec) => planSeen(e, e.intro);
  /** Who the note went to: a name, else the role in full. */
  const to = (e: PipelineRec) => e.to.name ?? (e.to.role ? `the ${e.to.role}` : null);
  /** Who wrote back. Nobody is named when it was someone else there. */
  const wrote = (e: PipelineRec) => (e.other ? null : to(e));
  type Row = PlanSent & { rank: number; ago: number };
  const rowOf = (e: PipelineRec): Row | null => {
    const co = coOf(e);
    const via = (e.stage === "sent" || e.stage === "reach") && e.intro && (e.intro.status === "asked" || e.intro.yes) ? e.intro.by : null;
    const who = via ?? (moved(e) ? wrote(e) : to(e));
    const at = (words: string) => (who && e.name ? `${e.name} · ${words}` : cap(words));
    const row = (rank: number, act: PlanSent["act"], when: string, iso: string, more: Partial<PlanSent> = {}): Row => ({ entry: e.id, co, who: who ? cap(who) : (e.name ?? "This company"), first: called(who, co), named: isName(who), when: at(when), act, seen: seen(e), waits: false, ...more, rank, ago: ago(iso) });
    // "Pick a day" on Pipeline: put away until then.
    const later = setAside(e, x.today);
    if (e.stage === "replied") {
      const day = e.dates.replied ?? e.updatedAt;
      const back = waitsOnMember(e, x.raw.get(e.id)?.lastOut ?? null);
      // Answered, or put away: nothing to do before the day it comes up again.
      const due = !later && !!e.due && e.due <= x.today && !e.lateOff;
      return row(later ? 4 : back || due ? 0 : 5, later ? null : back ? "reply" : due ? "follow" : "open", `replied ${agoWords(ago(day))}`, day);
    }
    if (moved(e)) {
      const day = e.dates[e.stage] ?? e.updatedAt;
      return row(5, "open", `${e.stage === "won" ? "won" : `moved to ${e.stage === "meeting" ? "Meeting" : "Proposal"}`} ${agoWords(ago(day))}`, day);
    }
    if (e.stage !== "sent" && !(e.stage === "reach" && e.intro?.status === "asked")) return null;
    const a = said(e);
    if (a) return row(2, "read", `answered ${agoWords(ago(a.at))}`, a.at, { chat: a.conversation });
    const m = made(e);
    if (m && e.intro?.yes) {
      // Whoever made it has done their part: the row is the client's, and a client often answers the introduction itself.
      const decides = x.decides?.get(e.company);
      // Nobody introduces the member to themselves: then the note is to whoever decides.
      const [name, when] = [decides && decides !== e.intro.by ? decides : null, `introduced ${agoWords(ago(m.madeAt!))}`];
      return row(1, "write", "", m.madeAt!, { who: name ?? e.name ?? "This company", named: !!name, first: called(null, co), when: name && e.name ? `${e.name} · ${when}` : cap(when), waits: true, by: called(e.intro.by, co) });
    }
    // The deal's own day, the one Pipeline and the morning email say.
    const due = !later && !!e.due && e.due <= x.today && !e.lateOff;
    const asked = e.intro?.status === "asked";
    const day = sentOn(e);
    return row(due ? 3 : 4, due ? "follow" : null, `${asked ? "asked" : e.follow ? "followed up" : "sent"} ${agoWords(ago(day))}`, day, { waits: true, ...(asked ? { intro: introAsk(e) } : {}) });
  };
  const inOrder = (rows: Row[]): PlanSent[] =>
    rows.sort((p, q) => p.rank - q.rank || (p.rank < 4 ? q.ago - p.ago : p.ago - q.ago) || p.entry.localeCompare(q.entry)).map(({ rank: _r, ago: _a, ...v }) => v); // eslint-disable-line @typescript-eslint/no-unused-vars

  /* ----- the questions ----- */
  const talkAsk = (e: PipelineRec): PlanAsk => {
    const who = wrote(e);
    const co = coOf(e);
    const f = called(who, co);
    return {
      kind: "talk", entry: e.id, co, first: f,
      head: e.other ? `Someone at ${co.name ?? "this company"} wrote back ${onDay(local(e.dates.replied!), x.today)}.` : `Does ${f} want to talk?`,
      // The day says which message is meant where nobody is named. A reply the member told Merlin about has only the day of their tap.
      line: e.other ? "Do they want to talk?" : `${cap(f)}${who && co.name ? ` at ${co.name}` : ""} replied.`,
      yes: isName(who) ? `Yes, ${f} does` : "Yes, they do", later: isName(who) ? `${f} said not now` : "They said not now", no: isName(who) ? `${f} said no` : "They said no",
      seen: seen(e), key: talkKey(e), ...(e.fix.includes("notReply") ? { fix: true as const } : {}), ...(e.other ? { other: true as const } : {}),
    };
  };
  const replyAsk = (e: PipelineRec): PlanAsk => {
    const co = coOf(e);
    const named = isName(to(e));
    const f = called(to(e), co);
    const day = onDay(local(sentOn(e)), x.today);
    return { kind: "reply", entry: e.id, co, first: f, head: `Did ${f} reply?`, line: to(e) ? `You wrote to ${f}${co.name ? ` at ${co.name}` : ""} ${day}.` : `Your note went out ${day}.`, yes: named ? `Yes, ${f} replied` : "Yes, they did", later: "Not yet", no: named ? `${f} said no` : "They said no", seen: seen(e), key: askKey(e.id, lastOut(e)) };
  };
  function introAsk(e: PipelineRec): PlanAsk {
    const co = coOf(e);
    const f = called(e.intro!.by, co);
    const named = isName(e.intro!.by);
    return { kind: "intro", entry: e.id, co, first: f, head: `Did ${f} introduce you?`, line: `You asked ${f} about ${co.name ?? "this company"} ${onDay(local(sentOn(e)), x.today)}.`, yes: named ? `Yes, ${f} did` : "Yes, they did", later: "Not yet", no: named ? `${f} said no` : "They said no", seen: seen(e), key: askKey(e.id, lastOut(e)) };
  }
  // A note opened and never confirmed. Once the deal shows it went out (or anything after it), there is nothing to ask.
  const introduced = (o: PlanOpened) => es.find((e) => e.company === o.co.id && !!e.intro?.yes && !o.intro && o.at > (made(e)?.madeAt ?? "~"));
  const waitsFor = (o: PlanOpened): boolean => {
    if (o.no) return false;
    if (o.follow) return ((e) => !!e && (e.stage === "sent" || e.stage === "replied" || e.stage === "reach") && sentOn(e) < o.at)(es.find((e) => e.id === o.follow));
    // After an introduction the deal is at Sent already, and this is the member's first note to who decides.
    return !!introduced(o) || es.filter((e) => e.company === o.co.id).every((e) => e.stage === "reach" && e.intro?.status !== "asked");
  };
  const open = [...(x.opened ?? [])].filter(waitsFor).sort((a, b) => b.at.localeCompare(a.at));
  const sentAsk = (o: PlanOpened): PlanAsk => {
    const f = o.to.name ? called(o.to.name, o.co) : o.to.role ? `the ${o.to.role}` : o.co.name ?? "this company";
    const { to, channel, intro, route, follow } = o;
    return { kind: "sent", entry: o.follow ?? introduced(o)?.id ?? null, co: o.co, first: f, head: `Did you send the ${o.follow ? "follow-up" : "note"} to ${f}?`, line: `You opened the note about ${o.co.name ?? "this company"} ${onDay(local(o.at), x.today)}.`, yes: "Yes, I sent it", later: "Not yet", no: null, seen: noteSeen(es.filter((e) => e.company === o.co.id)), key: `sent:${o.co.id}`, note: { to, ...(channel ? { channel } : {}), ...(intro ? { intro } : {}), ...(route ? { route } : {}), ...(follow ? { follow } : {}) } };
  };
  const pending = new Set(open.filter((o) => !o.follow && !introduced(o)).map((o) => o.co.id));
  const picks = x.picks.filter((p) => !pending.has(p.co.id));
  const asked = open[0] ? sentAsk(open[0]) : null;

  /* ----- the state ----- */
  const shown = (k: number) => {
    const xs = picks.slice(0, k);
    // What the rows would say over again is said once, above them, and each says when it was posted. Merlin knows who to write to at
    // every pick; a warm path is only said above when every row has one.
    const n = (s: string) => xs.filter((p) => p.sub === s).length;
    const same = n(KNOWS) > 1 ? KNOWS : xs.length > 1 && n(WARM) === xs.length ? WARM : null;
    return { picks: xs.map(({ co, head, sub, day, why, open, way }) => ({ co, head, sub: same && sub === same ? (day ?? null) : sub, why, open, ...(way ? { way } : {}) })), same, ready: xs.length > 0 && xs.every((p) => p.mail !== false), swap: picks.length > xs.length };
  };
  const base: Omit<ReplyPlan, "free"> = {
    state: "start", first, goal: Math.min(PLAN_NOTES, n.notes + picks.length + pending.size), ...shown(0), swap: false,
    sent: [], ask: null, also: null, won: null, win: null, talks: [], n,
    connect: !x.pipe.sees.gmail && !!x.pipe.sees.gmailOffered, ends: null, closes: { n: x.closes?.length ?? 0 },
  };
  const lead = r.got.filter((e) => e.stage === "replied").sort((a, b) => b.dates.replied!.localeCompare(a.dates.replied!) || a.id.localeCompare(b.id))[0] ?? null;
  const booked = r.got.some((e) => e.stage !== "replied");
  const going = es.filter((e) => r.mine(e) && (e.stage === "sent" || e.stage === "reach" || e.stage === "replied"));
  // One card a deal: the note asked about on a card of its own waits while the main card is about that deal.
  const also = asked && asked.entry !== null && asked.entry === lead?.id ? null : asked;
  /** Everyone else's row. A follow-up asked about on a card of its own has no row waiting beside it. */
  const rowsBut = (id: string | null) => inOrder(going.filter((e) => e.id !== id && (e.stage !== "replied" || !!r.answer(e))).flatMap((e) => rowOf(e) ?? []).filter((v) => v.entry !== asked?.entry));

  const endDay = local(x.trial.ends);
  const left = num(endDay) - num(x.today);
  const leftFull = Math.max(1, Math.ceil((Date.parse(x.trial.ends) - x.nowMs) / DAY));
  if (!x.trial.paid && Math.min(left, leftFull) <= LAST_DAYS && !(lead && !booked && ago(lead.dates.replied!) <= FRESH_WON_DAYS)) {
    // Every conversation they have going: the answers, and the introductions and answers waiting for them.
    const going = inOrder(es.filter((e) => (e.updatedAt >= x.trial.from || r.mine(e)) && e.stage !== "won").flatMap((e) => rowOf(e) ?? []).filter((v) => v.act && (v.act !== "follow" || !v.waits)));
    // The one asked about has its card under this one. The only one there is keeps its place here, and the question waits.
    const rest = going.filter((v) => !asked?.entry || v.entry !== asked.entry);
    const talks = rest.length ? rest : going;
    const win = es.filter((e) => e.stage === "won" && !!r.after(e, "won")).sort((a, b) => b.dates.won!.localeCompare(a.dates.won!))[0] ?? null;
    // Whoever still waits keeps their row under the card, with "They replied".
    if (talks.length || win) return { ...base, state: "ending", ...shown(1), talks, sent: rowsBut(null).filter((v) => v.waits && v.act !== "write"), win: win ? coOf(win) : null, also: talks.some((v) => v.entry === asked?.entry) ? null : asked, ends: left <= 0 ? "today" : left === 1 ? "tomorrow" : WEEK[new Date(`${endDay}T00:00:00Z`).getUTCDay()] };
  }
  // A call is booked: the plan did its work, and Home is their loop again.
  if (booked) return null;
  if (lead && x.off[talkKey(lead)]) {
    if (ago(lead.dates.replied!) > WON_DAYS) return null;
    const who = wrote(lead);
    return {
      ...base, state: "won", ...shown(2), sent: rowsBut(lead.id), also,
      won: { entry: lead.id, co: coOf(lead), first: called(who, coOf(lead)), named: isName(who), only: first && !es.some((e) => e.id !== lead.id && answered(e)), waits: waitsOnMember(lead, x.raw.get(lead.id)?.lastOut ?? null), seen: seen(lead) },
    };
  }
  const rows = rowsBut(null);
  // An introduction, or an answer to read, comes before any question.
  if (rows.some((v) => v.act === "write" || v.act === "read")) return { ...base, state: "waiting", ...shown(1), sent: [...rows.filter((v) => v.act === "write" || v.act === "read"), ...rows.filter((v) => v.act !== "write" && v.act !== "read")], also: asked };
  if (lead) return { ...base, state: "ask", ...shown(1), ask: talkAsk(lead), sent: rowsBut(lead.id), also };
  if (asked) return { ...base, state: "ask", ...shown(1), ask: asked, sent: rowsBut(asked.entry) };
  // Where Merlin can't see an answer itself, it asks: the oldest note first, one question a day, and again only after a newer note.
  const sees = (e: PipelineRec) => (e.intro?.status === "asked" ? !!e.intro.conversation : !!x.raw.get(e.id)?.conversationId || e.channel === "merlin" || (x.pipe.sees.gmail && e.channel === "email"));
  const on = (iso: string | undefined) => !!iso && local(iso) === x.today;
  const askedToday = Object.entries(x.off).some(([k, at]) => k.startsWith("reply:") && on(at)) || es.some((e) => r.mine(e) && (on(e.dates.lost) || on(e.dates.notnow))) || x.pipe.intros.some((i) => i.side === "asked" && (on(i.declinedAt) || (!i.byThem && on(i.madeAt)))) || (x.opened ?? []).some((o) => on(o.no));
  const unsure = askedToday ? undefined : going.filter((e) => rowOf(e)?.waits && !sees(e) && ago(lastOut(e)) >= ASK_AFTER_DAYS && !x.off[askKey(e.id, lastOut(e))]).sort((a, b) => lastOut(a).localeCompare(lastOut(b)) || a.id.localeCompare(b.id))[0];
  if (unsure) return { ...base, state: "ask", ...shown(1), ask: unsure.intro?.status === "asked" ? introAsk(unsure) : replyAsk(unsure), sent: rowsBut(unsure.id) };
  if (!rows.some((v) => v.act) && n.notes < PLAN_NOTES && picks.length) return { ...base, state: "start", ...shown(PLAN_NOTES - n.notes), sent: rows };
  if (rows.length) return { ...base, state: "waiting", ...shown(1), sent: rows };
  // Nobody is waiting on a note. Three more, or a plain word that nothing else fits today; never an empty page where the plan was.
  return picks.length || n.notes || x.aside ? { ...base, state: "start", ...shown(PLAN_NOTES) } : null;
}

/** Who else is waiting, under a card that asks, celebrates or has the trial's end. `asking`: the deal whose own question has the card. */
export const restOf = (p: Pick<ReplyPlan, "state" | "sent">, asking: string | null = null): PlanSent[] =>
  asking || p.state !== "waiting" ? p.sent.filter((v) => v.entry !== asking) : [];

/** The deals the plan already speaks for: Follow up leaves out their late, due, replied and intro rows, a reply asked about too until it is answered. */
export const spokenFor = (p: Pick<ReplyPlan, "sent" | "won" | "talks" | "ask" | "also">): Set<string> =>
  new Set([...p.sent.slice(0, PLAN_ROWS), ...p.talks.slice(0, TALK_ROWS)].map((v) => v.entry).concat([p.won?.entry, p.ask?.entry, p.also?.entry].flatMap((v) => v ?? [])));
const SAID = new Set<DayFollow["kind"]>(["late", "due", "intro", "replied", "meet"]);
/** The day under the plan: the same lists, without the picks and what the plan already says above them. */
export function underPlan<D extends { picks: { fill?: true }[]; follow: DayFollow[]; reply?: ReplyPlan }>(d: D): D {
  if (!d.reply) return d;
  const mine = spokenFor(d.reply);
  return { ...d, picks: d.picks.filter((p) => p.fill), follow: d.follow.filter((f) => !(f.entry && mine.has(f.entry) && SAID.has(f.kind))) };
}

/**
 * The day while a new lead has its card on Home (look2/HomeCard.tsx HomeLead): a lead shows once, and the card wins. Its "replied" row
 * leaves Follow up, and Your first reply leaves it out too, or steps back while it would be about nobody else. `entry`: the lead's deal.
 */
export function withoutLead<D extends { follow: DayFollow[]; reply?: ReplyPlan; lead?: true }>(d: D, entry: string | null): D {
  if (!entry) return d;
  const { reply: p, ...day } = d;
  const rest = <T extends { entry: string | null }>(xs: T[]) => xs.filter((v) => v.entry !== entry);
  const about = !!p && (p.ask?.entry === entry || p.won?.entry === entry || (p.state === "waiting" && !!p.sent.length && !rest(p.sent).length) || (p.state === "ending" && !p.win && !rest(p.talks).length));
  return {
    ...day, lead: true, follow: d.follow.filter((f) => f.entry !== entry || f.kind !== "replied"),
    ...(p && !about ? { reply: { ...p, sent: rest(p.sent), talks: rest(p.talks), also: p.also?.entry === entry ? null : p.also } } : {}),
  } as D;
}

/* ---------- words ---------- */

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** "Three", "14". */
export const numWord = (n: number) => WORDS[n] ?? String(n);
export const PLAN_HEAD = "Get your first client reply.";
export const PLAN_HEAD_NEXT = "Get your next client reply.";
export const readyLine = (n: number) => `${numWord(n)} ${n === 1 ? "note is" : "notes are"} ready to send.`;
/** Where Merlin has no email for everyone on the card yet. */
export const DRAFT_LINE = "Merlin drafts each note.";
/** The line over the first picks: one fact, what every row would say again or how many notes are ready. */
function startLine(p: Pick<ReplyPlan, "picks" | "ready" | "same">): string {
  const n = p.picks.length;
  if (p.same && p.same !== KNOWS) return n === 1 ? "You have a warm path in." : `You have ${lower(numWord(n))} warm paths in.`;
  return p.ready ? readyLine(n) : p.same ? `${KNOWS}.` : DRAFT_LINE;
}
export const NO_MORE_LINE = "No more companies fit today.";
const notes = (n: number) => `${n} ${n === 1 ? "note" : "notes"}`;
export const planTab = (p: Pick<ReplyPlan, "first">) => (p.first ? PLAN_TAB : PLAN_TAB_NEXT);
/** The longest client name in the headline over it: a longer one takes more than three lines on a phone, and pushes the price off its first screen. */
const WON_FITS = 36;
/** What locks again with the trial, in one line: the companies it opened, counted, or what the next one costs. The day is on the tab. */
export function closesLine(p: Pick<ReplyPlan, "closes" | "win">): string {
  const { n } = p.closes;
  // A client won stays open whatever the plan (lib/table.ts knownCompanies), so the count is the other companies.
  if (p.win) return n ? `${n} other ${n === 1 ? "company" : "companies"} will lock again.` : "Your client stays open.";
  if (n < 2) return n ? "The company you opened will lock again." : `After the trial, a company costs ${COMPANY_SAY} to open.`;
  return `${n} companies you opened will lock again.`;
}
export function planHead(p: ReplyPlan): { head: string; line: string | null } {
  switch (p.state) {
    case "start": {
      const none = p.picks.length ? null : NO_MORE_LINE;
      if (!p.n.notes) return { head: p.first ? PLAN_HEAD : PLAN_HEAD_NEXT, line: none ?? startLine(p) };
      if (none) return { head: `${notes(p.n.notes)} sent.`, line: none };
      const line = p.same === KNOWS ? `${KNOWS}.` : p.same ? "You have a warm path in at each." : null;
      if (p.n.notes >= PLAN_NOTES) return { head: p.picks.length === 1 ? "Here is one more company." : `Here are ${lower(numWord(p.picks.length))} more companies.`, line };
      return { head: `${notes(p.picks.length)} to go.`, line };
    }
    case "waiting": {
      const k = p.sent.filter((v) => v.act === "follow").length;
      const now = p.sent[0];
      const next = now?.act === "write" ? `${cap(now.by!)} introduced you.` : now?.act === "read" ? `${cap(now.first)} wrote back.` : k === 1 ? `Follow up with ${p.sent.find((v) => v.act === "follow")!.first}.` : k ? `Follow up with ${lower(numWord(k))} people.` : `${notes(p.n.notes)} sent.`;
      // How many went out is on the first bar under it.
      return { head: next, line: null };
    }
    case "ask":
      return { head: p.ask!.head, line: p.ask!.line };
    case "won": {
      const w = p.won!;
      return w.only ? { head: `You got your first reply from ${w.first}.`, line: null } : { head: `${cap(w.first)} wants to talk.`, line: null };
    }
    case "ending":
      return { head: p.win ? `You won ${p.win.name && p.win.name.length <= WON_FITS ? p.win.name : "a client"}.` : `You have ${lower(numWord(p.talks.length))} ${p.talks.length === 1 ? "conversation" : "conversations"} going.`, line: closesLine(p) };
  }
}
/** The bars: which step is done, which is now. The first is done once three notes went out, or someone wants to talk before that. */
export function planSteps(p: ReplyPlan): { label: string; at: "done" | "now" | "next" }[] {
  const sent = p.n.notes;
  const done = sent >= PLAN_NOTES || p.state === "won";
  const now = p.state === "won" ? 2 : done ? 1 : 0;
  const of = p.state === "start" && p.picks.length ? p.goal : PLAN_NOTES;
  return [done ? notes(sent) : sent ? `${sent} of ${notes(of)}` : notes(of), "Reply", "Call"].map((label, k) => ({ label, at: k < now ? "done" : k === now ? "now" : "next" }));
}
/** The note's place in the plan, by how many went out: "Note 1 of 3". Past three, "Next note". */
export const noteTab = (p: Pick<ReplyPlan, "n" | "goal">): string => (p.n.notes < p.goal ? `Note ${p.n.notes + 1} of ${p.goal}` : "Next note");
/** The last days' tiles: a zero is no tile. */
export const planTiles = (n: ReplyPlan["n"]): { n: number; label: string }[] =>
  [
    { n: n.notes, label: n.notes === 1 ? "note sent" : "notes sent" },
    { n: n.replies, label: n.replies === 1 ? "reply" : "replies" },
    { n: n.calls, label: n.calls === 1 ? "call" : "calls" },
  ].filter((v) => v.n > 0);
/** On a follow-up to someone Merlin has no email for: where it goes. `back`: they wrote last. */
export const pasteLine = (first: string, back: boolean): string => (back ? `Paste the note where ${first} wrote to you.` : `Paste the note where you wrote to ${first}.`);
/** What an answer did, on the message with its Undo: who said it, or which company moved. */
export function planSaid(d: PlanDo, first: string, co: string | null, /** The day Merlin comes back to it, as the server has it. */ due?: string | null): string {
  const deal = co ?? "This company";
  switch (d) {
    case "replied":
      return `Saved that ${first} replied.`;
    case "wait":
      return `Tap "They replied" when ${first} does.`;
    case "talk":
      return `Saved that ${first} wants to talk.`;
    case "notnow":
      return `Saved that ${first} said not now.`;
    case "no":
      return `${deal} moved to Lost.`;
    case "made":
      return `Saved that ${first} introduced you.`;
    case "declined":
      return `Saved that ${first} said no.`;
    case "booked":
      return `${deal} moved to Meeting.`;
    case "notReply":
      return `${deal} is back at Sent.`;
    case "later":
      return `Merlin reminds you about ${first}${due ? ` on ${shortDay(due)}` : " later"}.`;
  }
}

/* ---------- the steps recorded ---------- */

/**
 * The move carries the member's own mark. What Merlin read in their Gmail or calendar moves their deal and is never recorded as a
 * step of theirs, and neither is a move with no mark: Google was disconnected since, and what it had seen went with it.
 */
const own = (e: Pick<PipelineRec, "via">, k: keyof PipelineRec["via"]) => !!e.via[k] && e.via[k] !== "gmail" && e.via[k] !== "calendar";
/** What the member's own taps say they have reached, by the plan's own rule, wherever in Merlin they tapped. A reply counts once they said it wants to talk, or moved it on. */
export function reachedSteps(pipe: PlanIn["pipe"] | Pick<PipelineView, "entries" | "intros">, from: string, off: PlanIn["off"] = {}): PlanStep[] {
  const r = reading(pipe.entries, pipe.intros, from);
  const did = (e: PipelineRec, k: Moved) => !!r.after(e, k) && own(e, k);
  const mine = pipe.entries.filter(r.mine);
  return [
    ...(mine.some((e) => own(e, "sent")) || pipe.intros.some((i) => i.side === "asked" && i.askedAt >= from) ? (["sent"] as const) : []),
    ...(mine.some((e) => e.log.some((l) => !!l.by && l.at >= from)) ? (["follow"] as const) : []),
    ...(mine.some((e) => (!!e.dates.replied && !!off[talkKey(e)]) || did(e, "meeting") || did(e, "proposal") || did(e, "won")) ? (["reply"] as const) : []),
    ...(mine.some((e) => did(e, "meeting")) ? (["call"] as const) : []),
  ];
}
