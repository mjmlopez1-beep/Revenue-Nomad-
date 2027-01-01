/**
 * What Merlin keeps of a member's SOWs, in their own Money (State.money[memberId], private to them): that they agreed to have
 * them read, how many were read this month (reads.ts), and the drafts still to be checked. Never a file, and never its text.
 */
import { bookIn } from "../moneyStore";
import type { SowDraft } from "../moneyTypes";
import { monthOf } from "../proposals/aiUsage";
import { tableInternals as T, type State } from "../table";
import { DRAFT_DAYS, SOW_DRAFTS_MAX, sweepDrafts } from "./draft";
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

/** The member's role, beside the draft it was read with. */
export const noteRole = (memberId: string, id: string, role: string): Promise<void> =>
  T.mutate((d) => {
    const x = d.money?.[memberId]?.drafts?.find((y) => y.id === id);
    if (x) x.role = role;
  });
/** The drafts still to be checked, by id. */
export const waitingIds = (s: State, memberId: string, nowMs: number): Set<string> => new Set((s.money?.[memberId]?.drafts ?? []).filter((d) => nowMs - Date.parse(d.at) < DRAFT_DAYS * 86_400_000).map((d) => d.id));
/** Unchecked drafts go: the member let go of where they came from. Inside a save. */
export function dropDraftsIn(d: State, memberId: string, ids: ReadonlySet<string>): void {
  const b = d.money?.[memberId];
  if (!ids.size || !b?.drafts) return;
  b.drafts = b.drafts.filter((x) => !ids.has(x.id));
  if (!b.drafts.length) delete b.drafts;
}
