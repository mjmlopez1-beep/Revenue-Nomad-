/**
 * What Merlin keeps of a member's SOWs, in their own Money (State.money[memberId], private to them): that they agreed to have
 * them read, how many were read this month, and the drafts still to be checked. Never a file, and never its text.
 */
import { createHash } from "crypto";
import { dayWords, monthOf, resetsOn } from "../proposals/aiUsage";
import { tableInternals as T, type State } from "../table";
import type { MoneyBook, SowDraft, SowState } from "../moneyTypes";
import { SOW_DRAFTS_MAX, sweepDrafts } from "./draft";

/**
 * SOWs Anthropic reads in a month: for one member, and for everyone together. Past either, Merlin's own rules read the file and
 * ask about the rest, so nobody is turned away. What one costs is measured by scripts/sow-cost.mts: about 5 cents for an
 * ordinary SOW, so a member's month is at most about $2 and everyone's about $50 (a month of nothing but 60 page files: $300).
 */
export const SOW_READS_MAX = 30;
export const SOW_SITE_READS_MAX = 1_000;

type Books = Pick<State, "money">;
export const bookOf = (d: Books, memberId: string): MoneyBook => ((d.money ??= {})[memberId] ??= { clients: [] });
const readsOf = (b: Pick<MoneyBook, "sowReads"> | undefined, month: string): number => (b?.sowReads?.month === month ? b.sowReads.n : 0);
/** Read this month for everyone together. */
export const siteReads = (s: Books, nowMs: number): number => Object.values(s.money ?? {}).reduce((n, b) => n + readsOf(b, monthOf(nowMs)), 0);

/** What the upload screen says before a file is picked, and MoneySource.sow. */
export function sowState(s: Books, memberId: string, nowMs = Date.now()): SowState {
  const b = s.money?.[memberId];
  return { agreed: !!b?.agreedAt, left: Math.max(0, SOW_READS_MAX - readsOf(b, monthOf(nowMs))), of: SOW_READS_MAX, resets: dayWords(resetsOn(nowMs)) };
}

/** The one yes, kept with its time. Inside a save. */
export const agreeIn = (d: Books, memberId: string, nowMs: number): void => void (bookOf(d, memberId).agreedAt ??= new Date(nowMs).toISOString());

/** Takes one of the month's readings before the request goes, so files sent together never pass the most. False: none is left. */
export const takeRead = (memberId: string, nowMs: number): Promise<boolean> =>
  T.mutate((d) => {
    const month = monthOf(nowMs);
    const b = bookOf(d, memberId);
    const n = readsOf(b, month);
    if (n >= SOW_READS_MAX || siteReads(d, nowMs) >= SOW_SITE_READS_MAX) return false;
    b.sowReads = { month, n: n + 1 };
    return true;
  });
/** No reading came back: it isn't counted. Inside a save. */
export function giveBackIn(d: Books, memberId: string, nowMs: number): void {
  const b = d.money?.[memberId];
  const n = readsOf(b, monthOf(nowMs));
  if (b && n > 1) b.sowReads = { month: monthOf(nowMs), n: n - 1 };
  else if (b && n === 1) delete b.sowReads;
}

/**
 * Whose words they are: the same file sent twice is one draft. "a": Anthropic read it too, "r": Merlin's rules alone, "c": sent
 * by Claude or ChatGPT. One way, and only the words count: never the file's name.
 */
export const keyOf = (by: "a" | "r" | "c", words: string): string => by + createHash("sha256").update(words.replace(/\s+/g, " ").trim()).digest("hex").slice(0, 24);

/** Puts drafts in the member's Money, each in the place of an earlier one of the same words. The ones there was no room for come back. Inside a save. */
export function addDraftsIn(d: Books, memberId: string, drafts: readonly SowDraft[], nowMs: number): SowDraft[] {
  const b = bookOf(d, memberId);
  sweepDrafts(b, nowMs);
  const list = [...(b.drafts ?? [])];
  const left: SowDraft[] = [];
  for (const x of drafts) {
    const had = list.findIndex((y) => !!y.key && y.key.slice(1) === x.key?.slice(1));
    if (had >= 0) list.splice(had, 1);
    else if (list.length >= SOW_DRAFTS_MAX) {
      left.push(x);
      continue;
    }
    list.push(x);
  }
  if (list.length) b.drafts = list;
  return left;
}
