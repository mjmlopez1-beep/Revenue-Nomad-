/**
 * What Merlin keeps of a member's SOWs, in their own Money (State.money[memberId], private to them): that they agreed to have
 * them read, how many were read this month (reads.ts), and the drafts still to be checked. Never a file, and never its text.
 */
import { createHash } from "crypto";
import { bookIn } from "../moneyStore";
import type { SowDraft } from "../moneyTypes";
import { monthOf } from "../proposals/aiUsage";
import { tableInternals as T, type State } from "../table";
import { SOW_DRAFTS_MAX, sweepDrafts } from "./draft";
import { readsOf, siteReads, SOW_READS_MAX, SOW_SITE_READS_MAX } from "./reads";

/** The one yes, kept with its time. Inside a save. */
export const agreeIn = (d: State, memberId: string, nowMs: number): void => void (bookIn(d, memberId).agreedAt ??= new Date(nowMs).toISOString());

/** Takes one of the month's readings before the request goes, so files sent together never pass the most. False: none is left. */
export const takeRead = (memberId: string, nowMs: number): Promise<boolean> =>
  T.mutate((d) => {
    const month = monthOf(nowMs);
    const b = bookIn(d, memberId);
    const n = readsOf(b, month);
    if (n >= SOW_READS_MAX || siteReads(d, nowMs) >= SOW_SITE_READS_MAX) return false;
    b.sowReads = { month, n: n + 1 };
    return true;
  });
/** No reading came back: it isn't counted. Inside a save. */
export function giveBackIn(d: State, memberId: string, nowMs: number): void {
  const b = d.money?.[memberId];
  const n = readsOf(b, monthOf(nowMs));
  if (b && n > 1) b.sowReads = { month: monthOf(nowMs), n: n - 1 };
  else if (b && n === 1) delete b.sowReads;
}

/**
 * Whose words they are: the same file sent twice is one draft. "a": Anthropic read it too, "r": Merlin's rules alone, "c": sent
 * by Claude or ChatGPT. Only the words count, never the file's name, and they can't be read back from it.
 */
export const keyOf = (by: "a" | "r" | "c", words: string): string => by + createHash("sha256").update(words.replace(/[^\S\n]+/g, " ").trim()).digest("hex").slice(0, 24);

/** Puts drafts in the member's Money, each in the place of an earlier one of the same words. The ones there was no room for come back. Inside a save. */
export function addDraftsIn(d: State, memberId: string, drafts: readonly SowDraft[], nowMs: number): SowDraft[] {
  const b = bookIn(d, memberId);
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
