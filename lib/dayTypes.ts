/**
 * Home, the daily loop (owner, Dec 21, 2026): one list a member a day, built on the server (lib/dayList.ts) and drawn as
 * it is. Its sections, in order:
 *
 *   picks     Crystal Ball, "Your top signals": up to three, the ones added today in their places. Then the companies that
 *             fill the day (lib/todayLadder.ts): never fewer than three while Merlin has them
 *   targets   the member's Target deals nothing has been written to yet, today's first, each with its best way in
 *   follow    everything on open deals that needs them, most overdue first
 *   pipeline  the six stages, with the money the member typed and nothing else
 *   market    the companies with a signal this week
 *
 * Every number the page shows is the length of a list here or a sum over one. The browser never ranks or counts; what it
 * does between a tap and the server's answer is `after` below, on this same data, with the same words.
 *
 * Pure: no I/O, relative imports only (the server, the page and the checks all read it).
 */
import { DEAL_VALUE_MAX, LINE, shortDay, type Stage } from "./pipeline";
import type { ReplyPlan } from "./firstReply";
import { MORE_MOVES_LINE } from "./radar/types";

/** A company as Home draws it. `name` null: locked for the member, described by `facts` and never named. */
export interface DayCo {
  id: string;
  name: string | null;
  /** Locked in the member's table (the trial still reads its name). */
  locked: boolean;
}

export type PickCan =
  /** Add to pipeline. */
  | "add"
  /** Locked, named on the trial: opened with one of the day's opens, then added. */
  | "open-add"
  /** Free: today's one free move, opened in full first. */
  | "open-free"
  /** Locked with nothing free: its page says what opening it costs. */
  | "open-page"
  /** The trial's opens for today are used. */
  | "capped"
  /** Free, past today's free one: Pro opens it (the new Home alone, RN_HOME3). */
  | "pro";

export interface DayPick {
  co: DayCo;
  /** A locked company's free facts ("SaaS · 51–200 people · Texas"), and a named one's when it fills the day. */
  facts: string | null;
  /** The fact, as a sentence: "Northwind Labs is hiring a Head of Sales." */
  head: string;
  /** It passed the ideal client's minimum fit. False only when the member has no ideal client set. */
  fits: boolean;
  /** From the companies that fill the day (lib/todayLadder.ts), not from this week's news: it has no signal. */
  fill?: true;
  /** Locked, with nothing on file there: it opens free. */
  empty?: true;
  /** What else is on file, under the headline: "Same industry, revenue and size." With none, its facts. */
  why?: string;
  /** "Signal this week", or its real age. Empty on one that fills the day. */
  signal: string;
  warm: boolean;
  /** Locked and shown without its name, while the member's own files reach people at locked companies: said the same on every such one, never which. */
  held?: true;
  /** Locked, shown by its name, and the member's own files reach someone there: said for that company, as Warm Paths lists it. Who it is waits until it is open. */
  inside?: "know" | "through";
  /** Not warm, and someone from their own files or Google is there: on file, never in touch that Merlin can see. */
  conn?: true;
  /** "open": theirs to add. "added": in their targets, nothing sent yet. "moved": in the pipeline, already past Target. */
  state: "open" | "added" | "moved";
  /** "moved" by an intro asked for. */
  asked?: true;
  can: PickCan;
  /** The deal it became (added, moved). */
  entry?: string;
  /** Locked now that their trial ended, and it was open while the trial lasted: said without its name (RN_HOME4). */
  was?: true;
  /** The best way in, for the new Home (RN_HOME3). Left out while the company is locked. */
  way?: DayWay;
}

/** One person on the way in, as the member may see them. */
export interface DayNode {
  label: string;
  sub: string | null;
  /** "You", who they go through, who decides. */
  role: "you" | "via" | "decides";
  /** The member's own contact: the logos of where they came from (RN_LOOK5). */
  marks?: import("./sourceMarks").SourceMark[];
}
export type WayKind =
  /** Someone the member knows who decides there. */
  | "know"
  /** Someone in between who can introduce them. */
  | "intro"
  /** Nobody who decides is on file, but someone named held a seat there: they can say who does. */
  | "held"
  /** Who decides is on file, with nobody in between: a first note. */
  | "write"
  /** Nobody who decides is on file. */
  | "find"
  /** The company is locked for the member: its ways in open with it. */
  | "locked";
export interface DayWay {
  kind: WayKind;
  nodes: DayNode[];
  head: string;
  /** The action, two to four words. */
  button: string;
  /** The route the draft is written from (RouteView.id, GET /api/paths?way=). Null with none. */
  route: string | null;
  /** The draft is written from the company's own record (no route): who decides, or who held a seat there. */
  record?: true;
  /** They hold a seat there now: the member catches up with them and asks for no introduction (lib/paths/ties.ts). */
  catchUp?: true;
  /** "write": they are one of the member's LinkedIn connections, never in touch. Said as that, never as "you know". */
  linked?: true;
  /** "find": the search that finds them, a link out. */
  href?: string;
}
export interface DayTarget {
  co: DayCo;
  entry: string;
  /** The member's own day it was added (YYYY-MM-DD). */
  day: string;
  /** "Added today", "Added Dec 14". */
  added: string;
  /** Null: not worked out for the ones past the first few (the pipeline has them all). */
  way: DayWay | null;
  /** Why now, the fact its page gives: "Northwind Labs is hiring a Head of Sales." Null with nothing current on file. */
  why?: string | null;
  /** Not now, on the new Home (RN_HOME3): it leads again in a few days, and is on Pipeline all along. */
  later?: true;
}

/** The note the first card shows (lib/homeNote.ts, RN_HOME4): the one its button opens, never one that isn't written. */
export interface DayNote {
  /** The target it is for. */
  entry: string;
  to: string;
  role: string | null;
  subject: string;
  body: string;
}

export type FollowAct =
  /** The drafted follow-up on the deal. */
  | "note"
  /** The proposal or contract itself. */
  | "paper"
  /** The deal on Pipeline. */
  | "deal"
  /** "Yes, we met": the deal moves to Meeting. */
  | "met"
  /** The conversation on Merlin. */
  | "chat"
  /** The prospect who read a case study. */
  | "case";
export interface DayFollow {
  /** Stable for the same thing (a new event has a new key). */
  key: string;
  kind: "sign" | "late" | "replied" | "due" | "event" | "meet" | "intro" | "case";
  title: string;
  why: string;
  tone: "late" | "good" | "quiet";
  late: number;
  act: FollowAct;
  button: string;
  /** Hide is the deal's own (pipeline.hideLate) or this row's alone (pipeline.hideRow). "later": Later, the deal's next move a day on (pipeline.snooze). */
  hide: "deal" | "row" | "later";
  entry: string | null;
  /** Where the act goes: a paper's id, a conversation's id, a share link's id. */
  ref?: string;
  paper?: "proposal" | "contract";
  co: DayCo | null;
  /** "case": the prospect's address and the case, for the member's own mail. */
  mail?: { email: string | null; caseTitle: string };
}

/** A fractional to connect with: one true reason, from what they already show other members. */
export interface DayPerson {
  id: string;
  name: string;
  first: string;
  title: string;
  /** "Maya worked at Brightline Health." */
  head: string;
  /** "You have no warm path there yet." */
  sub: string | null;
  /** The member asked them already, and no yes yet: "Request sent". A "Not now" reads the same. */
  asked?: true;
}
/** Someone who joined from the member's invite, or wrote to them, or asks to connect. */
export interface DayJoin {
  key: string;
  id: string;
  name: string;
  first: string;
  /** accepted: joined from their invite. asks: wrote to them. request: tapped Connect, and waits for a yes. */
  kind: "accepted" | "asks" | "request";
  /** "Fractional CMO · Yesterday" */
  sub: string;
  /** asks: the chat they wrote in, for Message to open. */
  chat?: string;
}
export interface DayPod {
  who: { id: string; name: string; first: string; fn: string }[];
  /** The member's own function. */
  fn: string;
  line: string;
}
/** 4. Your Fractional Network. Null when there is nothing true to show. */
export interface DayNetwork {
  connect: DayPerson[];
  joins: DayJoin[];
  pod: DayPod | null;
}

/** What really changed while the member was away for two weeks or more. */
export interface DayAway {
  days: number;
  replies: number;
  meetings: number;
  companies: number;
}

/** A deal on the pipeline, as Home draws it. */
export interface DayDeal extends DayCo {
  entry: string;
  /** What the member typed it is worth a month, a Won deal's own terms, or null: not known, never guessed. */
  value: number | null;
}
export interface DayStage {
  key: Stage;
  /** Every deal in it, the latest first: the page draws the first few logos and "+N". */
  deals: DayDeal[];
}
/** The six stages, Target to Won. */
export type DayPipeline = DayStage[];

/** GET /api/table?home=1. */
export interface HomeDay {
  /** The member's own day (YYYY-MM-DD), in the time zone they asked in. */
  day: string;
  /** They named a function: without one there is nothing to pick from. */
  ready: boolean;
  picks: DayPick[];
  /** Free, with more moves today than its one: how many (the one upsell line). */
  more: number;
  targets: DayTarget[];
  follow: DayFollow[];
  pipeline: DayPipeline;
  /** The companies Crystal Ball lists for the last 7 days: exactly these open. `listed`: how many that page shows (Free: its top ones). */
  market: { week: number; listed: number };
  network: DayNetwork | null;
  away: DayAway | null;
  /** A deal of theirs was closed or set aside before: a target added now is not their first. */
  closed?: true;
  /** Your first reply (lib/firstReply.ts), in the trial and until it is in: it takes the place of the picks. Left out for everyone else. */
  reply?: ReplyPlan;
  /** RN_HOME4: the first target whose note is written, and the note. */
  note?: DayNote;
  /** A new lead has a card of its own over the day (lib/firstReply.ts withoutLead), so nothing here says it again. */
  lead?: true;
}

/** Rows shown before "See all". */
export const TARGETS_SHOWN = 3;
export const FOLLOW_SHOWN = 4;
export const LOGOS_SHOWN = 8;
export const CONNECT_SHOWN = 5;
export const JOINS_SHOWN = 4;
/** Away this long, the page first says what changed. */
export const AWAY_DAYS = 14;

/* ---------- words ---------- */

const n0 = (n: number) => n.toLocaleString("en-US");
const cos = (n: number) => `${n0(n)} ${n === 1 ? "company" : "companies"}`;
/** "$950", "$9.5K", "$42K", "$1.2M" a month. */
export function moneyShort(n: number): string {
  const r = (v: number) => String(Math.round(v * 10) / 10);
  return n >= 999_950 ? `$${r(n / 1_000_000)}M` : n >= 1000 ? `$${r(n / 1000)}K` : `$${Math.round(n)}`;
}

const openStages = (p: DayPipeline) => p.filter((s) => s.key !== "won");
const wonDeals = (p: DayPipeline) => p.find((s) => s.key === "won")?.deals ?? [];
/** Deals still in play: Target to Proposal. */
export const inPlay = (p: DayPipeline) => openStages(p).reduce((n, s) => n + s.deals.length, 0);
/** Dollars a month over the deals with a value. */
export const worth = (xs: readonly Pick<DayDeal, "value">[]) => xs.reduce((n, x) => n + (x.value ?? 0), 0);
export const hasPipeline = (p: DayPipeline) => p.some((s) => s.deals.length > 0);
/** Open deals with no value typed, the furthest along first. */
export const unvalued = (p: DayPipeline): DayDeal[] => [...openStages(p)].reverse().flatMap((s) => s.deals.filter((x) => x.value === null));
/** The closest deal to a win (the furthest stage, its latest deal), and the stage it lands in next. Null for one with no name to say. */
export function landsNext(p: DayPipeline): { stage: Stage; name: string } | null {
  for (let k = p.length - 2; k >= 0; k--) {
    const x = p[k].deals[0];
    if (x) return x.name ? { stage: p[k + 1].key, name: x.name } : null;
  }
  return null;
}

/** Their first target, added today and nothing else in play: Home is that company (owner's mockup H, day 1). Null otherwise. */
export function firstTarget(d: Pick<HomeDay, "targets" | "follow" | "pipeline" | "closed">): DayTarget | null {
  const t = d.targets[0];
  return t?.co.name && d.targets.length === 1 && t.added === "Added today" && !d.closed && !d.follow.length && inPlay(d.pipeline) === 1 && !wonDeals(d.pipeline).length ? t : null;
}
/** The one next step, under the way in: "Next, ask Priya for an intro." The way's own words when there is nothing to do yet. */
export function nextWords(w: DayWay): string {
  // A fractional in their seat now, or nothing on file that says they know who decides: the button's own words.
  if (w.catchUp || (w.kind === "intro" && !/can introduce you\.$|, who knows /.test(w.head))) return `Next, ${w.button.charAt(0).toLowerCase()}${w.button.slice(1)}.`;
  const who = /^(?:Ask|Write to) (.+)$/.exec(w.button)?.[1];
  if (w.kind === "intro" && who) return `Next, ask ${who} for an intro.`;
  if (w.kind === "held" && who) return `Next, ask ${who} who decides.`;
  if ((w.kind === "know" || w.kind === "write") && who) return `Next, write to ${who}.`;
  return w.kind === "find" ? "Next, find who decides." : w.head;
}
/** The day with only the companies not added yet: what "See them" opens under the first target. */
export const openPicks = (d: HomeDay): HomeDay => ({ ...d, picks: d.picks.filter((p) => p.state === "open") });
/** Under the first target: the day's other companies, one row. Null with none left. */
export function morePicks(picks: readonly DayPick[]): string | null {
  const open = picks.filter((p) => p.state === "open");
  if (!open.length) return null;
  return open.every((p) => p.fits) ? `${n0(open.length)} more ${open.length === 1 ? "company fits" : "companies fit"} you today.` : `${n0(open.length)} more ${open.length === 1 ? "company" : "companies"} to target today.`;
}

/** The page's one sentence. It names what the member does next, and is true of the sections under it. `again`: they saw their first target named already, so the line is its next step. */
export function dayHead(d: Pick<HomeDay, "picks" | "targets" | "follow" | "pipeline" | "ready" | "closed" | "lead">, again = false): string {
  const one = firstTarget(d);
  if (one && !again) return `Your first target is ${one.co.name}.`;
  // Targets added today and nothing sent yet: the next step is that company (activation, CLAUDE.md).
  const t = d.targets[0];
  if (t?.co.name && t.added === "Added today" && !d.pipeline.some((s) => s.key !== "reach" && s.deals.length)) return t.way?.catchUp ? `${t.way.button} at ${t.co.name} next.` : t.way && /^(Ask|Write to) /.test(t.way.button) ? `${t.way.button} about ${t.co.name} next.` : `Write to ${t.co.name} next.`;
  const open = d.picks.filter((p) => p.state === "open").length;
  if (open) return `${cos(d.picks.length)} to target today.`;
  if (d.picks.length) return d.targets.length ? "Today's companies are in your pipeline. Write to them next." : "Today's companies are done.";
  if (d.targets.length) return "No new companies today.";
  if (d.follow.length) return "Your follow-ups come first today.";
  if (d.lead) return "You have a new lead.";
  if (!d.ready) return "Tell Merlin your function to see who to target.";
  if (inPlay(d.pipeline)) return "Your pipeline is up to date today.";
  return NOTHING_TODAY;
}
/** Nothing picked, due or in play: the page then says why, and the one thing to do about it (HomeLoop.tsx EmptyDay). */
export const NOTHING_TODAY = "You're all caught up today.";
export const emptyDay = (d: Pick<HomeDay, "picks" | "targets" | "follow" | "pipeline" | "ready">): boolean => d.ready && !d.picks.length && !d.targets.length && !d.follow.length && !inPlay(d.pipeline);
/** `fit`: the companies that match most of the ideal client (Companies' own count), the ones the button opens. Null: no ideal client set. */
export function emptyWords(fit: number | null): { head: string; line: string | null; button: string; go: "ideal" | "fit" } {
  if (fit === null) return { head: "Merlin needs your ideal client.", line: "You'll get new companies every day.", button: "Set ideal client", go: "ideal" };
  if (!fit) return { head: "No companies fit your ideal client yet.", line: "Widen it to see more companies.", button: "Widen ideal client", go: "ideal" };
  return { head: NOTHING_TODAY, line: `${cos(fit)} ${fit === 1 ? "matches" : "match"} most of your ideal client.`, button: fit === 1 ? "See the company" : `See all ${n0(fit)}`, go: "fit" };
}
/** A phone shows this many targets and fractionals before "See all N", which opens the rest in place. */
export const PHONE_SHOWN = 2;
/** Today's companies on a phone: the first three, and the rest open in place. */
export const PHONE_PICKS = 3;
export const PHONE_FOLLOW = 3;
export const PHONE_LOGOS = 4;
/** The picks' own label and title: signals only when every one of them is one. */
export const picksHead = (xs: readonly Pick<DayPick, "fill">[]): { tab: string; head: string } =>
  xs.some((p) => p.fill) ? { tab: "Today's picks", head: "Companies to go after" } : { tab: "Crystal Ball", head: "Your top signals" };
/** Free's one upsell line, for as many as the page describes. */
export const moreLine = (d: Pick<HomeDay, "picks" | "more">): string => (d.picks.some((p) => p.fill) ? `See all ${n0(d.picks.length)} companies with Pro.` : MORE_MOVES_LINE);
export const targetsHead = (n: number) => `${n0(n)} ${n === 1 ? "target is" : "targets are"} waiting for your first note.`;
export function followHead(xs: readonly Pick<DayFollow, "late" | "kind">[]): string {
  const n = xs.length;
  return `${n0(n)} ${n === 1 ? "thing needs" : "things need"} you.`;
}
/** "$42K a month in your pipeline." Only what the member typed: with no value on any, it counts the companies. */
export function pipelineHead(p: DayPipeline): string {
  const n = inPlay(p);
  if (!n) return `${cos(wonDeals(p).length)} won.`;
  const v = worth(openStages(p).flatMap((s) => s.deals));
  return v > 0 ? `${moneyShort(v)} a month in your pipeline.` : `${cos(n)} in your pipeline.`;
}
/** Beside the headline: what the member's won deals still going bring in a month, from their terms. Null with none on file. */
export const wonWords = (p: DayPipeline): string | null => ((v) => (v > 0 && inPlay(p) ? `${moneyShort(v)} a month won` : null))(worth(wonDeals(p)));
/** Under a stage: its money, or that there is none on file. Nothing for an empty stage: a zero there would read as known. */
export function stageMoney(s: DayStage): string | null {
  if (!s.deals.length) return null;
  const known = s.deals.filter((x) => x.value !== null).length;
  if (!known) return s.key === "won" ? "No terms yet" : "No value yet";
  const missing = s.deals.length - known;
  return `${moneyShort(worth(s.deals))} a month${missing ? `, ${n0(missing)} ${s.key === "won" ? "without terms" : "without a value"}` : ""}`;
}
export const unvaluedLine = (n: number) => `${n0(n)} ${n === 1 ? "deal has" : "deals have"} no value yet.`;
export const landsWords = (name: string) => `${name} lands here next`;
/** Crystal Ball's own list for the last 7 days: the button opens exactly that many. */
export const signalsButton = (m: HomeDay["market"]): string | null => (!m.week ? null : m.listed < m.week ? `See your top ${n0(m.listed)}` : m.week === 1 ? "See 1 signal" : `See all ${n0(m.week)} signals`);
export const networkHead = (n: number) => `${n0(n)} ${n === 1 ? "fractional" : "fractionals"} to connect with this week.`;
export function joinsHead(xs: readonly Pick<DayJoin, "kind">[]): string {
  const yes = xs.filter((x) => x.kind === "accepted").length;
  const wants = xs.filter((x) => x.kind === "request").length;
  const wrote = xs.length - yes - wants;
  // Someone waiting for a yes leads, then who took the invite, then who wrote.
  if (!wants && !yes) return `${n0(wrote)} ${wrote === 1 ? "fractional" : "fractionals"} wrote to you.`;
  return !wants ? `${n0(yes)} ${yes === 1 ? "person" : "people"} accepted your invite.` : `${n0(wants)} ${wants === 1 ? "fractional wants" : "fractionals want"} to connect.`;
}
export const podTitle = (p: Pick<DayPod, "who">) => `You, ${p.who.map((x) => x.first).join(" and ")} would make a good pod.`;
/** "While you were away: 2 replies, 5 new companies." Only what is not zero; null when nothing changed. */
export function awayWords(a: DayAway | null): string | null {
  if (!a) return null;
  const xs = [a.replies ? `${n0(a.replies)} ${a.replies === 1 ? "reply" : "replies"}` : "", a.meetings ? `${n0(a.meetings)} ${a.meetings === 1 ? "meeting" : "meetings"}` : "", a.companies ? `${n0(a.companies)} new ${a.companies === 1 ? "company" : "companies"}` : ""].filter(Boolean);
  return xs.length ? `While you were away: ${xs.join(", ")}.` : null;
}
/** On a target's card: it is in the pipeline already, and it moves to Sent once the member says the ask or the note went, never on a tap or a copy. */
export const targetMoves = (name: string | null, w: DayWay | null): string | null => {
  const co = name ?? "This company";
  return !w ? null : /^Ask /.test(w.button) ? `${co} moves to Sent once you ask.` : w.catchUp || /^Write to /.test(w.button) ? `${co} moves to Sent once you send it.` : null;
};
export const NO_WARM = "No warm path yet";
/** Their own connection works there. Warm Paths counts it, so Home never says there is no path. */
export const CONN_WARM = "You have a connection there";
/** At a locked company the page names, once the member's own files are in and reach someone there. */
export const IN_WARM = { know: "You know someone here", through: "Someone you know can introduce you" };
/** At a locked company shown without its name once the member's own files are in: their match is never said for that one, so neither is "no". */
export const HELD_WARM = "Open it to check who you know there.";
/** "Added today", "Added Dec 14". */
export const addedWords = (day: string, today: string) => (day === today ? "Added today" : `Added ${shortDay(day)}`);

/* ---------- a tap, before the server answers ---------- */

export type DayTap =
  /** Add to pipeline on a pick (its deal's id comes with the server's answer). */
  | { t: "add"; id: string }
  /** Undo it. */
  | { t: "undo"; id: string }
  /** Not now. */
  | { t: "notNow"; id: string }
  /** A target's first note went out. */
  | { t: "sent"; entry: string }
  /** A target's intro was asked for: at Sent, "Asked Dana", out of the ones waiting for a first note. */
  | { t: "asked"; entry: string }
  /** Not now to a target waiting for its first note (the new Home). */
  | { t: "later"; entry: string }
  /** A follow-up done or hidden. `to`: the stage the deal moved to, when it did. */
  | { t: "followed"; key: string; to?: Stage }
  /** What a deal is worth. */
  | { t: "value"; id: string; amount: number };

/** Move a deal to a stage, its money with it. */
function moved(p: DayPipeline, entry: string, to: Stage): DayPipeline {
  const from = p.find((s) => s.deals.some((c) => c.entry === entry));
  if (!from || from.key === to || !LINE.includes(to)) return p;
  const deal = from.deals.find((c) => c.entry === entry)!;
  return p.map((s) => (s === from ? { ...s, deals: s.deals.filter((c) => c !== deal) } : s.key === to ? { ...s, deals: [deal, ...s.deals] } : s));
}

/**
 * The day as it reads the moment the member taps, before the server's own answer replaces it. The same lists and the same
 * words, so nothing on the page can disagree while it waits; on a refusal the page puts back the day it had.
 */
export function after(d: HomeDay, a: DayTap): HomeDay {
  switch (a.t) {
    case "add": {
      const p = d.picks.find((x) => x.co.id === a.id);
      if (!p || p.state !== "open") return d;
      const co: DayCo = { ...p.co, locked: false };
      const entry = `new:${a.id}`;
      return {
        ...d,
        picks: d.picks.map((x) => (x === p ? { ...x, co, state: "added", entry } : x)),
        targets: [{ co, entry, day: d.day, added: addedWords(d.day, d.day), way: null, why: p.head }, ...d.targets],
        pipeline: d.pipeline.map((s) => (s.key === "reach" ? { ...s, deals: [{ ...co, entry, value: null }, ...s.deals] } : s)),
      };
    }
    case "undo": {
      const p = d.picks.find((x) => x.co.id === a.id);
      if (!p || p.state !== "added") return d;
      return {
        ...d,
        picks: d.picks.map((x) => (x === p ? { ...x, state: "open", can: "add", entry: undefined } : x)),
        targets: d.targets.filter((x) => x.co.id !== a.id),
        pipeline: d.pipeline.map((s) => (s.key === "reach" ? { ...s, deals: s.deals.filter((c) => c.id !== a.id) } : s)),
      };
    }
    case "notNow":
      return { ...d, picks: d.picks.filter((x) => x.co.id !== a.id), ...(d.reply ? { reply: { ...d.reply, picks: d.reply.picks.filter((x) => x.co.id !== a.id) } } : {}) };
    case "sent":
      return {
        ...d,
        picks: d.picks.map((x) => (x.entry === a.entry ? { ...x, state: "moved" } : x)),
        targets: d.targets.filter((x) => x.entry !== a.entry),
        pipeline: moved(d.pipeline, a.entry, "sent"),
      };
    case "asked":
      return { ...d, picks: d.picks.map((x) => (x.entry === a.entry ? { ...x, state: "moved", asked: true } : x)), targets: d.targets.filter((x) => x.entry !== a.entry), pipeline: moved(d.pipeline, a.entry, "sent") };
    case "later":
      return { ...d, targets: d.targets.map((x) => (x.entry === a.entry ? { ...x, later: true } : x)) };
    case "followed": {
      const f = d.follow.find((x) => x.key === a.key);
      if (!f) return d;
      return { ...d, follow: d.follow.filter((x) => x !== f), ...(a.to && f.entry ? { pipeline: moved(d.pipeline, f.entry, a.to) } : {}) };
    }
    case "value":
      if (!(a.amount > 0 && a.amount <= DEAL_VALUE_MAX)) return d;
      return { ...d, pipeline: d.pipeline.map((s) => (s.deals.some((x) => x.entry === a.id) ? { ...s, deals: s.deals.map((x) => (x.entry === a.id ? { ...x, value: a.amount } : x)) } : s)) };
  }
}
