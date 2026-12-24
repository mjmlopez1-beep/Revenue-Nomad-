/**
 * How many SOWs Anthropic has read this month, for one member and for everyone together, from the records in Money alone. Past
 * either most, Merlin's own rules read the file and ask about the rest, so nobody is turned away. Pure.
 */
import type { MoneyBook, SowState } from "../moneyTypes";
import { dayWords, monthOf, resetsOn } from "../proposals/aiUsage";

export const SOW_READS_MAX = 30;
export const SOW_SITE_READS_MAX = 1_000;

export type Books = { money?: Record<string, MoneyBook> };
export const readsOf = (b: Pick<MoneyBook, "sowReads"> | undefined, month: string): number => (b?.sowReads?.month === month ? b.sowReads.n : 0);
export const siteReads = (s: Books, nowMs: number): number => Object.values(s.money ?? {}).reduce((n, b) => n + readsOf(b, monthOf(nowMs)), 0);

/** What the upload screen says before a file is picked: MoneySource.sow, and GET /api/money/sow. */
export function sowState(s: Books, memberId: string, nowMs: number): SowState {
  const b = s.money?.[memberId];
  return { agreed: !!b?.agreedAt, left: Math.max(0, SOW_READS_MAX - readsOf(b, monthOf(nowMs))), of: SOW_READS_MAX, resets: dayWords(resetsOn(nowMs)) };
}
