/**
 * "Your first reply" (owner, approved Dec 24, 2026): the plan at the top of a trial member's Home that takes them to one
 * real reply. RN_FIRST_REPLY=1 turns it on; without it nothing here runs and Home is what it was.
 *
 *   start    up to three notes ready to send
 *   ask      "Did Omar reply?", where Merlin can't see it itself
 *   waiting  who was written to, and who to follow up with after FOLLOW_AFTER_DAYS
 *   won      the first reply is in: get ready for the call
 *   ending   the trial's last LAST_DAYS days, with the member's own conversations
 *
 * It keeps no record of its own. The picks are Crystal Ball's (lib/movesView.ts), the way in is the company record's
 * (lib/company/record.ts), and who was written to, when, and what came of it is the member's pipeline (lib/pipeline.ts).
 * lib/dayList.ts builds the input; `firstReply` decides the state. Pure: relative imports only.
 */
import type { DayCo, DayFollow, DayWay } from "./dayTypes";
import { agoWords, factOf, firstName, type AskAnswer } from "./company/record";
import { hasInbound, shortDay, type PipelineEntry, type PipelineRec, type PipelineView } from "./pipeline";
import type { Move } from "./moves";
import type { CompanyRec } from "./tableTypes";
import { sigAgeDays, type RadarRow } from "./radar/types";
import { localDay } from "./localDay";

export const PLAN_NOTES = 3;
/** A note with no reply is followed up after this many of the member's own days. */
export const FOLLOW_AFTER_DAYS = 5;
/** Where Merlin can't see a reply, it asks from this many days on. */
export const ASK_AFTER_DAYS = 2;
export const LAST_DAYS = 3;
/** The first reply's card stays this long, or until a call is booked. */
export const WON_DAYS = 7;
/** In the last days a reply this fresh still leads. */
const FRESH_WON_DAYS = 1;
/** Emails opened free for the plan's own picks, once a person and this many a member, ever (lib/table.ts "unlock"). */
export const FREE_EMAILS = 3;
export const PLAN_ROWS = 4;
/** Companies looked at for the picks: the day's own and the next ranked ones. */
export const PLAN_POOL = 12;

export const firstReplyOn = (): boolean => process.env.RN_FIRST_REPLY === "1";

/** The signals a pick may stand on (owner): hiring now, new funding, a leader gone. */
const REAL_SIGNALS = new Set(["role", "funding", "departure"]);

export interface PlanPick {
  co: DayCo;
  /** "Northwind Labs is hiring a Head of Sales" */
  head: string;
  /** "Dana can introduce you" */
  sub: string;
  /** Beside "Why now" on the note: "Head of Sales posted 4 days ago". */
  why: string;
  /** Opened with one of the trial's free opens first. */
  open: boolean;
}
export interface PlanSent {
  entry: string;
  co: DayCo;
  who: string;
  first: string;
  /** "Sent 5 days ago", "Introduced you yesterday". */
  when: string;
  /** follow: a follow-up is due. write: the introduction is made, their note to who decides is next. read: the one asked wrote back on Merlin. */
  act: "follow" | "write" | "read" | null;
  /** read: the conversation. */
  chat?: string;
}
export interface PlanAsk {
  entry: string;
  first: string;
  /** "You wrote to Omar at Fernhill Data on Tuesday." */
  line: string;
  /** intro: the one asked to introduce them ("Did Dana introduce you?"). */
  intro?: string;
  /** "Not yet" is kept under this key (pipeline.hideRow): a newer note asks again. */
  key: string;
}
export interface PlanTalk {
  entry: string;
  /** "Omar Haddad, Fernhill Data" */
  who: string;
  line: string;
}
export type PlanState = "start" | "ask" | "waiting" | "won" | "ending";
export interface ReplyPlan {
  state: PlanState;
  /** Notes the plan asks for: 3, or as many as there were real companies for. */
  goal: number;
  picks: PlanPick[];
  /** Another real company is ready to take a pick's place ("Swap a company"). */
  swap: boolean;
  sent: PlanSent[];
  ask: PlanAsk | null;
  /** The first reply. */
  won: { entry: string; co: DayCo; first: string; days: number } | null;
  talks: PlanTalk[];
  /** Real counts since the trial began. */
  n: { notes: number; replies: number; calls: number };
  /** Gmail can be connected and isn't: Merlin can't see a reply. */
  connect: boolean;
  /** The trial's last day, "Saturday" or "today" (ending). */
  ends: string | null;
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
  way: DayWay | null;
  warm: boolean;
  fn: string | null;
  today: string;
}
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

/** "Head of Sales posted 4 days ago". Only a day on file is said. */
export function whyNow(head: string, row: RadarRow, open: Move["open"], today: string): string {
  const g = open ? (row.sigs ?? []).find((x) => x.kind === "role") : (row.sigs ?? [])[0];
  const day = open?.since?.slice(0, 10) ?? g?.at ?? null;
  const n = day ? sigAgeDays(day, today) : null;
  const when = n !== null && n >= 0 && n < 60 ? agoWords(n) : null;
  if (open && tidy(open.title)) return when ? `${tidy(open.title)} posted ${when}` : `${tidy(open.title)} is open now`;
  return when ? `${head}, ${when}` : head;
}

/** How near the way in is, the best first, and its words. Null: no way the plan may offer. */
export function planWay(x: Pick<PickIn, "way" | "kind" | "warm">): { rank: number; sub: string } | null {
  const w = x.way;
  if (!w || w.catchUp) return null;
  const to = noteTo(w);
  const f = to ? firstName(to) : "";
  if (w.kind === "locked") {
    // The names open with the company. What is said here is only that a way in is on file.
    if (x.warm || x.kind === "know") return { rank: 2, sub: "You have a warm path in" };
    return x.kind === "buyer" ? { rank: 5, sub: "Who decides is on file" } : null;
  }
  if (!w.route && !w.record) return null;
  if (w.kind === "intro") return /can introduce you\.$/.test(w.head) ? { rank: 0, sub: `${f} can introduce you` } : / knows .*\.$/.test(w.head) ? { rank: 0, sub: w.head.replace(/\.$/, "") } : { rank: 3, sub: w.head.replace(/\.$/, "") };
  if (w.kind === "know") return { rank: 1, sub: /^You know the (.+) directly\.$/.test(w.head) ? `You know ${f}, the ${/^You know the (.+) directly\.$/.exec(w.head)![1]}` : `You know ${f}` };
  if (w.kind === "write") {
    const t = w.nodes[w.nodes.length - 1]?.sub;
    return { rank: 4, sub: t && t.length <= 24 && !/\b(hired|managed)\b|^(a leader|decision maker)$/i.test(t) ? `Write to ${f}, the ${t}` : `Write to ${f}` };
  }
  return null;
}

/** The plan's picks, in the day's own order within each kind of way in. A company with no real signal or no real way in is no pick. */
export function planPicks(xs: readonly PickIn[], opensLeft: number): (PlanPick & { to: string | null })[] {
  return xs
    .flatMap((x, k) => {
      const row = realRow(x.row, x.open);
      const way = planWay(x);
      const locked = !!x.rec.hidden;
      if (!row || !way || (locked && opensLeft <= 0)) return [];
      const name = locked ? x.row.name ?? x.rec.shownName ?? null : x.rec.name;
      const line = factOf(name, x.rec, row, x.open, x.fn).replace(/\.$/, "");
      return [{ rank: way.rank, k, p: { co: { id: x.rec.id, name, locked }, head: line, sub: way.sub, why: whyNow(line, row, x.open, x.today), open: locked, to: locked ? null : noteTo(x.way) } }];
    })
    .sort((a, b) => a.rank - b.rank || a.k - b.k)
    .map((x) => x.p);
}

/* ---------- the state ---------- */

export interface PlanIn {
  nowMs: number;
  today: string;
  tz: string;
  trial: { from: string; ends: string };
  pipe: Pick<PipelineView, "entries" | "intros" | "sees">;
  raw: ReadonlyMap<string, Pick<PipelineEntry, "lastOut" | "channel" | "conversationId">>;
  answers: ReadonlyMap<string, AskAnswer>;
  off: ReadonlySet<string>;
  picks: readonly PlanPick[];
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

/** The plan as it stands, or null: today's Home. Never a guess: every row is a deal of theirs or a real pick. */
export function firstReply(x: PlanIn): Omit<ReplyPlan, "free"> | null {
  const local = (iso: string) => (iso.length > 10 ? localDay(Date.parse(iso), x.tz) : iso);
  const ago = (iso: string) => Math.max(0, num(x.today) - num(local(iso)));
  const inTrial = (iso: string | undefined) => !!iso && iso >= x.trial.from;
  const es = x.pipe.entries;
  // Notes, replies and calls since the trial began, from each deal's own dates. An intro asked for is a note that went out.
  const out = es.filter((e) => inTrial(e.dates.sent) || (e.stage === "reach" && e.intro?.status === "asked" && inTrial(e.intro.askedAt)));
  const replied = es.filter((e) => inTrial(e.dates.replied));
  const calls = es.filter((e) => inTrial(e.dates.meeting));
  const n = { notes: out.length, replies: replied.length, calls: calls.length };
  const endDay = local(x.trial.ends);
  const left = num(endDay) - num(x.today);
  const leftFull = Math.max(1, Math.ceil((Date.parse(x.trial.ends) - x.nowMs) / DAY));

  const made = (e: PipelineRec) => x.pipe.intros.find((i) => i.side === "asked" && i.entry === e.id && i.status === "made" && !!i.madeAt) ?? null;
  const said = (e: PipelineRec) => {
    const a = e.intro?.status === "asked" ? x.answers.get(e.intro.id) : undefined;
    return a?.waiting ? a : null;
  };

  // The first reply, while it is the newest thing: no call yet, and still at Replied.
  const first = [...replied].sort((a, b) => a.dates.replied!.localeCompare(b.dates.replied!))[0] ?? null;
  const wonNow = first && !calls.length && first.stage === "replied" && ago(first.dates.replied!) <= WON_DAYS ? first : null;

  const talks: PlanTalk[] = es
    .filter((e) => inTrial(e.updatedAt) || out.includes(e))
    .flatMap((e) => {
      const co = e.name ?? "this company";
      const at = (iso: string) => onDay(local(iso), x.today);
      const row = (who: string | null, line: string, k: string) => [{ k, t: { entry: e.id, who: who ? `${who}, ${co}` : (e.name ?? "This company"), line } }];
      if (e.stage === "proposal") return row(e.to.name, `Moved to Proposal ${at(e.dates.proposal ?? e.updatedAt)}`, `0${e.updatedAt}`);
      if (e.stage === "meeting") return row(e.to.name, `Moved to Meeting ${at(e.dates.meeting ?? e.updatedAt)}`, `1${e.updatedAt}`);
      if (e.stage === "replied") return row(e.to.name, `Replied ${at(e.dates.replied ?? e.updatedAt)}`, `2${e.updatedAt}`);
      if (e.stage !== "sent" && e.stage !== "reach") return [];
      const m = made(e);
      if (m) return row(m.who, `Introduced you ${at(m.madeAt!)}`, `3${m.madeAt}`);
      const a = said(e);
      return a ? row(e.intro!.by, `Answered ${at(a.at)}`, `4${a.at}`) : [];
    })
    .sort((a, b) => a.k.localeCompare(b.k))
    .map((v) => v.t);

  const base = {
    goal: Math.min(PLAN_NOTES, n.notes + x.picks.length),
    picks: [] as PlanPick[],
    swap: false,
    sent: [] as PlanSent[],
    ask: null as PlanAsk | null,
    won: null as ReplyPlan["won"],
    talks: [] as PlanTalk[],
    n,
    connect: !x.pipe.sees.gmail && !!x.pipe.sees.gmailOffered,
    ends: null as string | null,
  };
  const won = wonNow ? { entry: wonNow.id, co: coOf(wonNow), first: wonNow.to.name ? firstName(wonNow.to.name) : (wonNow.name ?? "They"), days: Math.max(1, ago([...out].map((e) => e.dates.sent ?? e.intro!.askedAt!).sort()[0] ?? wonNow.dates.replied!)) - ago(wonNow.dates.replied!) } : null;

  const lastDays = Math.min(left, leftFull) <= LAST_DAYS;
  if (lastDays && talks.length && !(won && ago(wonNow!.dates.replied!) <= FRESH_WON_DAYS)) return { ...base, state: "ending", talks, ends: left <= 0 ? "today" : left === 1 ? "tomorrow" : WEEK[new Date(`${endDay}T00:00:00Z`).getUTCDay()] };
  if (won) return { ...base, state: "won", won: { ...won, days: Math.max(1, won.days) }, picks: x.picks.slice(0, 2) };
  // A reply came, and the member took it from there: Home is their loop again.
  if (replied.length || calls.length) return null;

  const live = out.filter((e) => e.stage === "sent" || (e.stage === "reach" && e.intro?.status === "asked"));
  // An intro asked for at Target went out when it was asked, not when the deal last moved.
  const lastOut = (e: PipelineRec) => (e.stage === "reach" ? e.intro?.askedAt : null) ?? x.raw.get(e.id)?.lastOut ?? e.dates.sent ?? e.createdAt;
  const sent: (PlanSent & { ago: number })[] = live.map((e) => {
    const m = made(e);
    const a = said(e);
    const waits = e.intro && (e.intro.status === "asked" || e.intro.yes);
    const who = (waits ? e.intro!.by : e.to.name) ?? e.name ?? "This company";
    const d = ago(lastOut(e));
    const b = { entry: e.id, co: coOf(e), who, first: firstName(who), ago: d };
    if (a) return { ...b, when: `Answered ${agoWords(ago(a.at))}`, act: "read" as const, chat: a.conversation };
    if (m && e.intro?.yes) return { ...b, when: `Introduced you ${agoWords(ago(m.madeAt!))}`, act: "write" as const };
    const due = d >= FOLLOW_AFTER_DAYS && !e.lateOff && (!e.due || e.due <= x.today);
    return { ...b, when: `${e.intro?.status === "asked" ? "Asked" : "Sent"} ${agoWords(d)}`, act: due ? ("follow" as const) : null };
  });
  const order = { write: 0, read: 1, follow: 2 } as const;
  sent.sort((p, q) => (p.act ? order[p.act] : 3) - (q.act ? order[q.act] : 3) || (p.act ? q.ago - p.ago : p.ago - q.ago) || p.entry.localeCompare(q.entry));
  const rows = sent.map(({ ago: _a, ...r }) => r); // eslint-disable-line @typescript-eslint/no-unused-vars

  // Where Merlin can't see it, it asks: the oldest note first, one at a time, and again only after a newer note.
  const ask = [...live]
    .filter((e) => !made(e) && !said(e) && !hasInbound({ channel: e.channel, ...(x.raw.get(e.id) ?? {}) }, x.pipe.sees.gmail) && ago(lastOut(e)) >= ASK_AFTER_DAYS && !x.off.has(askKey(e.id, lastOut(e))))
    .sort((a, b) => lastOut(a).localeCompare(lastOut(b)) || a.id.localeCompare(b.id))
    .flatMap((e): PlanAsk[] => {
      const intro = e.intro?.status === "asked" ? e.intro : null;
      const who = intro?.by ?? e.to.name;
      if (!who) return [];
      const at = e.name ? ` at ${e.name}` : "";
      const f = firstName(who);
      return [{ entry: e.id, first: f, key: askKey(e.id, lastOut(e)), line: intro ? `You asked ${f} about ${e.name ?? "this company"} ${onDay(local(lastOut(e)), x.today)}.` : `You wrote to ${f}${at} ${onDay(local(lastOut(e)), x.today)}.`, ...(intro ? { intro: intro.id } : {}) }];
    })[0];
  if (ask) return { ...base, state: "ask", ask, sent: rows };
  const now = rows.some((r) => r.act);
  if (!now && n.notes < PLAN_NOTES && x.picks.length) return { ...base, state: "start", picks: x.picks.slice(0, PLAN_NOTES - n.notes), swap: x.picks.length > PLAN_NOTES - n.notes, sent: rows };
  if (rows.length) return { ...base, state: "waiting", sent: rows, picks: x.picks.slice(0, 1) };
  // Nobody is waiting on a note, and there is nobody real to write to: today's Home.
  return x.picks.length ? { ...base, state: "start", goal: Math.min(PLAN_NOTES, x.picks.length), picks: x.picks.slice(0, PLAN_NOTES), swap: x.picks.length > PLAN_NOTES } : null;
}
export const askKey = (entry: string, lastOut: string) => `reply:${entry}|${lastOut}`;

/** The deals the plan already speaks for: Follow up leaves out their late, due and intro rows. In the last days it keeps them all. */
export const spokenFor = (p: Pick<ReplyPlan, "state" | "sent" | "won">): Set<string> => new Set(p.state === "ending" ? [] : [...p.sent.map((r) => r.entry), ...(p.won ? [p.won.entry] : [])]);
const SAID = new Set<DayFollow["kind"]>(["late", "due", "intro", "replied", "meet"]);
/** The day under the plan: the same lists, without the picks and what the plan already says above them. */
export function underPlan<D extends { picks: unknown[]; follow: DayFollow[]; reply?: ReplyPlan }>(d: D): D {
  if (!d.reply) return d;
  const mine = spokenFor(d.reply);
  return { ...d, picks: [], follow: d.follow.filter((f) => !(f.entry && mine.has(f.entry) && SAID.has(f.kind))) };
}

/* ---------- words ---------- */

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** "Three", "14". */
export const numWord = (n: number) => WORDS[n] ?? String(n);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export const PLAN_TAB = "Your first reply";
export const PLAN_HEAD = "Get your first client reply.";
export const readyLine = (n: number) => `${numWord(n)} ${n === 1 ? "note is" : "notes are"} ready to send.`;
const notes = (n: number) => `${n} ${n === 1 ? "note" : "notes"}`;
export function planHead(p: ReplyPlan): { head: string; line: string | null } {
  switch (p.state) {
    case "start":
      return p.n.notes ? { head: `${notes(p.n.notes)} sent. ${numWord(p.picks.length)} more to go.`, line: null } : { head: PLAN_HEAD, line: readyLine(p.picks.length) };
    case "waiting": {
      const k = p.sent.filter((r) => r.act === "follow").length;
      const now = p.sent[0];
      const next = now?.act === "write" ? `${now.first} introduced you.` : now?.act === "read" ? `${now.first} wrote back.` : k === 1 ? `Follow up with ${p.sent.find((r) => r.act === "follow")!.first}.` : k ? `Follow up with ${lower(numWord(k))} people.` : "Replies can take a few days.";
      return { head: `${notes(p.n.notes)} sent. ${next}`, line: null };
    }
    case "ask":
      return { head: p.ask!.intro ? `Did ${p.ask!.first} introduce you?` : `Did ${p.ask!.first} reply?`, line: p.ask!.line };
    case "won":
      return { head: `${p.won!.first} replied. That's your first one.`, line: p.n.notes > 1 ? `${numWord(p.n.notes)} notes, ${lower(numWord(p.won!.days))} ${p.won!.days === 1 ? "day" : "days"}.` : null };
    case "ending":
      return { head: `You have ${lower(numWord(p.talks.length))} ${p.talks.length === 1 ? "conversation" : "conversations"} going.`, line: null };
  }
}
/** The bars: which step is done, which is now. */
export function planSteps(p: ReplyPlan): { label: string; at: "done" | "now" | "next" }[] {
  const now = p.state === "won" ? 2 : p.state === "start" ? 0 : 1;
  return [notes(p.goal || PLAN_NOTES), "Reply", "Call"].map((label, k) => ({ label, at: k < now ? "done" : k === now ? "now" : "next" }));
}
/** The last days' tiles: a zero is no tile. */
export const planTiles = (n: ReplyPlan["n"]): { n: number; label: string }[] =>
  [
    { n: n.notes, label: n.notes === 1 ? "note sent" : "notes sent" },
    { n: n.replies, label: n.replies === 1 ? "reply" : "replies" },
    { n: n.calls, label: n.calls === 1 ? "call" : "calls" },
  ].filter((x) => x.n > 0);

/** The rule in one sentence: the Terms, and How credits work for a member it is for. */
export const FREE_EMAILS_SAY = `In a trial, up to ${FREE_EMAILS} emails open free, for the people "${PLAN_TAB}" suggests on Home.`;
/** The credit history's line for an email opened free, and the refusal when one no longer is. */
export const FREE_EMAIL_LINE = "Free email for your first reply";
export const FREE_EMAIL_GONE = "That email isn't free anymore, so nothing was spent. Reload to see its price.";

/* ---------- the steps recorded ---------- */

/** Fixed labels only (lib/steps/spec.ts "first_reply"): never who, never which company. */
export const PLAN_STEPS = ["shown", "note", "sent", "follow", "reply", "call"] as const;
export type PlanStep = (typeof PLAN_STEPS)[number];
/** What the pipeline says the member has reached, so a tap anywhere in Merlin counts the same. */
export function reachedSteps(entries: readonly Pick<PipelineRec, "dates" | "follow" | "stage" | "intro">[], from: string): PlanStep[] {
  const has = (k: "sent" | "replied" | "meeting") => entries.some((e) => (e.dates[k] ?? "") >= from);
  return [
    ...(has("sent") || entries.some((e) => e.intro?.status === "asked" && (e.intro.askedAt ?? "") >= from) ? (["sent"] as const) : []),
    ...(entries.some((e) => e.follow > 0 && (e.dates.sent ?? "") >= from) ? (["follow"] as const) : []),
    ...(has("replied") ? (["reply"] as const) : []),
    ...(has("meeting") ? (["call"] as const) : []),
  ];
}
