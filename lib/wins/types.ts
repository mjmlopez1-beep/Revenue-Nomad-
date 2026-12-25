/**
 * The record of wins (RN_PULSE_WINS): what went well at each client, by day, private to the member.
 *
 * State.wins[memberId] holds one record a client: the company on Merlin when it is known (the same id the seats, the deals and
 * the case studies use), else the name as the member typed it. A win is the day, what, one short detail, where it came from
 * and who may see it. Facts only: no transcript, no words of a call beyond the line itself.
 *
 * Pure: no imports from lib/table.ts. The page reads the views; the store (lib/wins/store.ts) writes.
 */
import { coFold } from "../rnlink/model";

/** The call a win was said on: its title and its day, never its words. */
export interface WinCall {
  title: string;
  day: string;
}
/** Where a win came from: the member typed it, their own Claude or ChatGPT added it, or a week they read (RN_PULSE). */
export type WinFrom = { by: "hand"; call?: undefined } | { by: "agent"; app: string; call?: WinCall } | { by: "week"; call: WinCall };
/** Who may see it: the member alone, or their client too (the weekly email and a case study take only these by themselves). */
export type WinSee = "you" | "client";

export interface Win {
  id: string;
  /** The day it happened, YYYY-MM-DD. */
  day: string;
  what: string;
  detail?: string;
  from: WinFrom;
  see: WinSee;
  /** Somebody's words about the member's work, word for word: `detail` is who said it, when that is known. */
  said?: true;
  createdAt: string;
}
export interface ClientWins {
  id: string;
  /** Internal company id. Leaves the server only as a public id, for the member. */
  companyId?: string;
  name: string;
  wins: Win[];
}
/** State.wins: by member id. */
export type WinsState = Record<string, ClientWins[]>;

export interface WinView {
  id: string;
  day: string;
  what: string;
  detail: string;
  see: WinSee;
  /** Where it came from, in words: "From your call Weekly sales sync, Dec 16", "Added by Claude". */
  source: string;
  said?: true;
}
export interface ClientWinsView {
  id: string;
  /** The company's public id, when it is known. */
  companyId: string | null;
  name: string;
  /** Newest first. */
  wins: WinView[];
}

/** How much is kept. */
export const WINS_KEEP = { clients: 60, each: 400, what: 140, detail: 160, name: 120, title: 120 } as const;

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A real calendar day. */
export function isDay(x: unknown): x is string {
  const m = typeof x === "string" ? DAY_RE.exec(x) : null;
  if (!m) return false;
  const d = new Date(`${x}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === x && Number(m[1]) >= 1980;
}
/** "Dec 16"; with `year`, "Dec 16, 2026". */
export const dayWords = (day: string, year = false): string => {
  const m = DAY_RE.exec(day);
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}${year ? `, ${m[1]}` : ""}` : day;
};

export function sourceWords(f: WinFrom): string {
  const call = f.call ? `your call ${f.call.title}, ${dayWords(f.call.day)}` : "";
  if (f.by === "agent") return call ? `${f.app} added it from ${call}` : `${f.app} added it`;
  return call ? `From ${call}` : "You added it";
}

/** Newest first; of one day, the last added first. */
export const newestFirst = <T extends { day: string; createdAt?: string }>(list: readonly T[]): T[] =>
  [...list].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : (a.createdAt ?? "") < (b.createdAt ?? "") ? 1 : -1));

/** The years a client's wins cover, newest first. */
export const yearsOf = (wins: readonly { day: string }[]): string[] => [...new Set(wins.map((w) => w.day.slice(0, 4)))].sort().reverse();

/** A member's record at one client: by the company, else by the name however it was written. */
export function clientFor<T extends { companyId?: string | null; name: string }>(list: readonly T[], at: { companyId?: string | null; name: string }): T | undefined {
  const k = coFold(at.name);
  return (at.companyId ? list.find((c) => c.companyId === at.companyId) : undefined) ?? (k ? list.find((c) => coFold(c.name) === k && (!at.companyId || !c.companyId)) : undefined);
}

/** Is it the same win said twice: the same day and the same words. */
const fold = (s: string) => s.toLowerCase().replace(/[^a-z0-9%$]+/g, " ").trim();
export const sameWin = (a: { day: string; what: string }, b: { day: string; what: string }): boolean => a.day === b.day && fold(a.what) === fold(b.what);

/* ---------- a case study from picked wins ---------- */

const lineOf = (w: { what: string; detail: string }) => {
  const end = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`);
  return [w.what, w.detail].filter(Boolean).map(end).join(" ");
};
/**
 * The picked wins as a case study's answers, oldest first: a win with a figure goes to the numbers, the others to what the
 * member did. Every line is the member's own win word for word; what is on the case study already stays, and a line on it
 * already is not added twice.
 */
export function answersFrom(wins: readonly WinView[], had: { problem: string; did: string; numbers: string } = { problem: "", did: "", numbers: "" }, max = 1500): { problem: string; did: string; numbers: string } {
  const add = (was: string, lines: string[]) => {
    let out = was.trim();
    for (const l of lines) if (!out.includes(l) && out.length + l.length + 1 <= max) out = out ? `${out}\n${l}` : l;
    return out;
  };
  const list = newestFirst(wins.filter((w) => !w.said)).reverse();
  const num = list.filter((w) => /\d/.test(`${w.what} ${w.detail}`));
  return { problem: had.problem, did: add(had.did, list.filter((w) => !num.includes(w)).map(lineOf)), numbers: add(had.numbers, num.map(lineOf)) };
}

/** The newest of the picked wins that is somebody's words, with the name the member gave: a case study's quote. */
export const quoteFrom = (wins: readonly WinView[]): { text: string; by: string } | null => {
  const w = newestFirst(wins.filter((x) => x.said && x.detail))[0];
  return w ? { text: w.what, by: w.detail } : null;
};

/* ---------- account closure, removed and merged companies (lib/table.ts) ---------- */

export function forgetMemberWins(all: WinsState | undefined, memberId: string): void {
  if (all) delete all[memberId];
}
/** A company removed from Merlin: the wins there keep the name and lose the link to it. */
export function forgetCompanyWins(all: WinsState | undefined, companyId: string): void {
  for (const list of Object.values(all ?? {})) for (const c of list) if (c.companyId === companyId) delete c.companyId;
}
/** Two records of one company folded into one: the wins of both are one client's. */
export function mergeCompanyWins(all: WinsState | undefined, from: string, to: string): void {
  if (!all || from === to) return;
  for (const [m, list] of Object.entries(all)) {
    const old = list.find((c) => c.companyId === from);
    if (!old) continue;
    const kept = list.find((c) => c.companyId === to);
    if (!kept) old.companyId = to;
    else {
      kept.wins.push(...old.wins.filter((w) => !kept.wins.some((x) => sameWin(x, w))));
      all[m] = list.filter((c) => c !== old);
    }
  }
}
