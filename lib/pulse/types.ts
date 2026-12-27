/**
 * The weekly pulse (RN_PULSE): one client's week, from the calls with that client alone, after the member's yes.
 *
 * State.pulse[memberId] holds one record a client: whether Merlin reads their calls and since when, who the member added to
 * get the email, and the last weeks. A week keeps facts only: each line with the call it came from (its title and day), what
 * was left out by kind, and one sentence of praise as it was said. Never a transcript, never the notes, never why.
 *
 * Pure: no imports from lib/table.ts. The page reads the views; lib/pulse/store.ts writes.
 */
import { dayWords, isDay } from "../wins/types";

/** Out of the client's email unless the member puts it in. `private` (health, home) is counted and never written down. */
export type LeftKind = "one" | "price" | "staffing" | "client" | "private" | "person";
export type LineState = "done" | "going" | "not";
/** goal: what they set out to do. else: other work. next: agreed for later. */
export type LineKind = "goal" | "else" | "next";
export type Who = "you" | "team" | "";

export interface WeekCall {
  id: string;
  title: string;
  /** YYYY-MM-DD where the member is. */
  day: string;
  /** Who was on it, by name, for "Who said it?". */
  names: string[];
}
/** A call Merlin isn't sure of: asked, never used before the answer. `heard`: the client's name as it was written there. */
export interface WeekAsk {
  id: string;
  title: string;
  day: string;
  heard?: string;
}
export interface WeekLine {
  id: string;
  kind: LineKind;
  state: LineState;
  what: string;
  detail?: string;
  who: Who;
  /** Named only when the call names them. */
  person?: string;
  /** When it is due, as it was said ("by Friday"). */
  due?: string;
  /** The call it came from; none when the member typed it. */
  call?: string;
  /** The client sees it in the email. */
  see: boolean;
  /** Left to answer before it may go: who did it, or whether it is right. */
  ask?: "who" | "right";
}
export interface WeekPraise {
  id: string;
  /** Word for word. */
  quote: string;
  call: string;
  /** The member's answer: a name, or "" for not sure. Unset: not answered. */
  by?: string;
}
export interface WeekLeft {
  id: string;
  kind: LeftKind;
  /** Absent for a private matter, and for a one-to-one (never read). */
  what?: string;
  call: string;
}
export type WeekState = "ready" | "quiet" | "sent" | "kept";
export interface PulseWeek {
  id: string;
  /** Monday and Friday, YYYY-MM-DD. */
  start: string;
  end: string;
  state: WeekState;
  readAt: string;
  /** Merlin read it, or the member's own Claude or ChatGPT did. */
  by: "merlin" | "agent";
  app?: string;
  calls: WeekCall[];
  ask: WeekAsk[];
  /** Calls the member said were with someone else. */
  not: string[];
  lines: WeekLine[];
  praise: WeekPraise[];
  left: WeekLeft[];
  sent: { person: string; name: string; at: string }[];
  /** "Send it by itself" (RN_PULSE_AUTO): when it goes unless the member stops it, and that they were told. */
  goesAt?: string;
  told?: true;
  /** It waits for the member's own tap: a doubt, or they stopped it. */
  held?: true;
}
export interface PulsePerson {
  id: string;
  name: string;
  email: string;
  addedAt: string;
  /** The random part of their "Stop these emails" link. */
  stop: string;
  stoppedAt?: string;
}
export type SendHow = "check" | "none" | "auto";
export interface PulseClient {
  id: string;
  /** Internal company id, the same one their seats and wins use. */
  companyId?: string;
  name: string;
  /** Merlin reads their calls every week: only after the member's yes, whose moment is `yesAt`. */
  on: boolean;
  yesAt?: string;
  offAt?: string;
  /** Other spellings of the name the member said are this client. */
  names: string[];
  /** What they are working toward, in the member's words. */
  goal?: string;
  people: PulsePerson[];
  /** Who at the client was on a call, to add with one tap. */
  seen: { name: string; email: string }[];
  send: SendHow;
  /** Who gets it by itself: the people the member picked when they turned that on. */
  autoTo?: string[];
  /** The day they did. */
  autoAt?: string;
  /** Newest last. */
  weeks: PulseWeek[];
}
export type PulseState = Record<string, PulseClient[]>;

export const PULSE_KEEP = { clients: 20, weeks: 12, calls: 14, lines: 24, praise: 4, left: 12, people: 6, seen: 8, names: 6, what: 140, detail: 160, goal: 160, quote: 240, name: 80, title: 120 } as const;

/* ---------- days ---------- */

const D = 86_400_000;
const add = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * D).toISOString().slice(0, 10);
/** The Monday and Friday of the week a day is in; Saturday and Sunday belong to the week just gone. */
export function weekOf(day: string): { start: string; end: string } {
  const dow = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = add(day, -dow);
  return { start, end: add(start, 4) };
}
/** "Dec 14 to 18", "Nov 30 to Dec 4". */
export function rangeWords(w: { start: string; end: string }): string {
  if (!isDay(w.start) || !isDay(w.end)) return "";
  const a = dayWords(w.start);
  const b = dayWords(w.end);
  return a.slice(0, 3) === b.slice(0, 3) ? `${a} to ${b.slice(4)}` : `${a} to ${b}`;
}

/* ---------- what may go ---------- */

/** The lines the client gets: seen by them, nothing left to answer. */
export const goesOut = (l: Pick<WeekLine, "see" | "ask">): boolean => l.see && !l.ask;
/** Nothing on the week waits for the member: what "Send it by itself" needs. */
export const nothingToAnswer = (w: PulseWeek): boolean => !w.ask.length && !w.lines.some((l) => l.ask) && w.lines.some((l) => goesOut(l) && l.kind !== "next");

/** The same with every question on the page, who said a kind word included: only then may a week go with no tap. */
export const nothingLeft = (w: PulseWeek): boolean => nothingToAnswer(w) && w.praise.every((p) => p.by !== undefined);
/** When this week goes by itself; null when it waits for a tap. */
export const goingAt = (c: Pick<PulseClient, "on" | "send">, w: PulseWeek): string | null => (c.on && c.send === "auto" && w.state === "ready" && w.told && !w.held ? (w.goesAt ?? null) : null);
/** Back to "I check it first": sending by itself needs a new yes. */
export function checkFirst(c: PulseClient): void {
  c.send = "check";
  delete c.autoTo;
  delete c.autoAt;
  for (const w of c.weeks) {
    delete w.goesAt;
    delete w.told;
  }
}
export const firstName = (n: string): string => n.trim().split(/\s+/)[0] ?? "";
export const and = (n: string[]): string => (n.length > 2 ? `${n.slice(0, -1).join(", ")} and ${n.at(-1)}` : n.join(" and "));

export const LEFT_WORDS: Record<LeftKind, [string, string]> = {
  one: ["1-on-1", "1-on-1s"],
  price: ["Price or discount", "Prices and discounts"],
  staffing: ["Staffing", "Staffing"],
  client: ["Another client", "Other clients"],
  private: ["Private matter", "Private matters"],
  person: ["How a person is doing", "How people are doing"],
};

/* ---------- the email, one shape for the preview and the mail ---------- */

export interface MailRow {
  mark: "done" | "going" | "not" | "else" | "team";
  what: string;
  detail: string;
}
/** How far a line is, in words: the email and its preview say it beside the icon, so it reads with pictures off. */
export const MARK_WORDS: Record<MailRow["mark"], string> = { done: "Done", going: "Under way", not: "Not started", else: "Also done", team: "Your team" };
/** The small line under what happened: "Done · All from phone calls". */
export const underLine = (r: Pick<MailRow, "mark" | "detail">): string => [MARK_WORDS[r.mark], r.detail].filter(Boolean).join(" \u00B7 ");
export interface WeekMail {
  subject: string;
  title: string;
  goal: string;
  rows: MailRow[];
  next: { what: string; due: string }[];
}
export function mailOf(client: { name: string; goal?: string }, w: Pick<PulseWeek, "start" | "end" | "lines">, range = rangeWords(w)): WeekMail {
  const out = w.lines.filter(goesOut);
  const rank = (l: WeekLine) => (l.kind === "goal" ? (l.state === "done" ? 0 : l.state === "going" ? 1 : 2) : l.who === "team" ? 4 : 3);
  const title = `${client.name}: your week, ${range}`;
  return {
    subject: title,
    title,
    goal: client.goal ?? "",
    rows: out
      .filter((l) => l.kind !== "next")
      .sort((a, b) => rank(a) - rank(b))
      .map((l) => ({ mark: l.kind === "goal" ? l.state : l.who === "team" ? "team" : "else", what: l.what, detail: l.detail ?? "" })),
    next: out.filter((l) => l.kind === "next").map((l) => ({ what: l.what, due: l.due ?? "" })),
  };
}

/* ---------- views, for the member alone ---------- */

export interface WeekView {
  id: string;
  range: string;
  state: WeekState;
  /** "From 4 calls this week" is built from these. */
  calls: { id: string; title: string; day: string; names: string[] }[];
  ask: WeekAsk[];
  lines: WeekLine[];
  praise: WeekPraise[];
  left: WeekLeft[];
  sentTo: string[];
  sentAt: string | null;
  by: string;
  /** It goes by itself then (ISO), unless stopped. */
  goesAt: string | null;
}
export interface PulseClientView {
  id: string;
  companyId: string | null;
  name: string;
  on: boolean;
  goal: string;
  people: { id: string; name: string; email: string; stopped: boolean }[];
  seen: { name: string; email: string }[];
  send: SendHow;
  autoTo: string[];
  week: WeekView | null;
}
export interface PulseView {
  /** Merlin can read calls here: the outside reader is set up. */
  reads: boolean;
  /** Granola is connected. */
  granola: boolean;
  /** "Send it by itself" is on offer (RN_PULSE_AUTO). */
  auto: boolean;
  clients: PulseClientView[];
}

/* ---------- account closure, removed and merged companies (lib/table.ts) ---------- */

export function forgetMemberPulse(all: PulseState | undefined, memberId: string): void {
  if (all) delete all[memberId];
}
/**
 * The state came from a backup (lib/table.ts): a yes taken back since, or an email someone stopped, isn't in it. So every client
 * is off and nobody is on the list until the member says so again. The weeks stay. True when anything changed.
 */
export function settleRestored(all: PulseState | undefined, at: string): boolean {
  let did = false;
  for (const [m, list] of Object.entries(all ?? {})) {
    if (!list.some((c) => c.on || c.people.length || c.send !== "check")) continue;
    did = true;
    stopReading(all, m, at);
    for (const c of list) (c.people = []), checkFirst(c);
  }
  return did;
}
/** Granola is disconnected: nothing is read until the member says yes to a client again. */
export function stopReading(all: PulseState | undefined, memberId: string, at: string): void {
  for (const c of all?.[memberId] ?? [])
    if (c.on) {
      c.on = false;
      c.offAt = at;
      if (c.send === "auto") checkFirst(c);
    }
}
export function forgetCompanyPulse(all: PulseState | undefined, companyId: string): void {
  for (const list of Object.values(all ?? {})) for (const c of list) if (c.companyId === companyId) delete c.companyId;
}
/** Two records of one company folded into one: the one with the newest week stays, with everyone added to either. */
export function mergeCompanyPulse(all: PulseState | undefined, from: string, to: string): void {
  if (!all || from === to) return;
  for (const [m, list] of Object.entries(all)) {
    const old = list.find((c) => c.companyId === from);
    if (!old) continue;
    const kept = list.find((c) => c.companyId === to);
    if (!kept) {
      old.companyId = to;
      continue;
    }
    // A yes for one of them is a yes for that one only: both must be on to go on being read.
    kept.on = kept.on && old.on;
    if (kept.send === "auto" || old.send === "auto") checkFirst(kept), checkFirst(old);
    kept.weeks = [...old.weeks.filter((w) => !kept.weeks.some((x) => x.start === w.start)), ...kept.weeks].sort((a, b) => (a.start < b.start ? -1 : 1)).slice(-PULSE_KEEP.weeks);
    for (const p of old.people) {
      const same = kept.people.find((x) => x.email === p.email);
      if (!same) kept.people.push(p);
      else if (p.stoppedAt && !same.stoppedAt) same.stoppedAt = p.stoppedAt;
    }
    all[m] = list.filter((c) => c !== old);
  }
}
