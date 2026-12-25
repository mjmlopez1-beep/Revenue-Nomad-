/**
 * Home's next best moves for open deals: at most three concrete moves read from the member's own
 * pipeline and the proposals and contracts they sent there (PipelineRec.paper, lib/pipelineActions.ts
 * papersFor). Only what happened: a client opened the proposal, signed it, or it has sat for a few
 * business days without being opened or signed. Never a guess, never a count Merlin doesn't have.
 *
 * Each move has one button. A follow-up opens the drafted follow-up (FollowUpSheet, lib/pipelineNote.ts),
 * which the member reads, edits and sends themselves: nothing goes out without their tap. A signature
 * waiting on them opens the proposal or contract. A paper signed by both opens the deal.
 *
 * Pure: no I/O and relative imports only.
 */
import { FOLLOW_UP_BUSINESS_DAYS, dayOf, isOpen, shortDay, type PipelineRec } from "./pipeline";

/** Home shows at most this many. */
export const DEAL_MOVES_MAX = 3;
/** Home's late card lists this many late deals by name; the rest read "and N more" and are on Pipeline (audit d1). */
export const LATE_MOVES_MAX = 5;
/** A paper out this many business days with nothing back is stalled (the pipeline's own follow-up rhythm). */
export const STALL_BUSINESS_DAYS = FOLLOW_UP_BUSINESS_DAYS;
/** An open counts as fresh ("Follow up today?") for this many business days. */
export const FRESH_OPEN_BUSINESS_DAYS = 1;

export type DealMoveKind = "countersign" | "signed" | "opened" | "stalled" | "unopened";

export interface DealMove {
  /** The pipeline entry's id. */
  id: string;
  /** The company's public id. */
  company: string;
  kind: DealMoveKind;
  /** "Your proposal to Driftwood was opened. Follow up today?" */
  title: string;
  /** "Opened Dec 1, 3 times in all." */
  line: string;
  /** What the button does: the drafted follow-up, the paper itself, or the deal on the pipeline. */
  act: "followup" | "paper" | "deal";
  /** The button's words. */
  label: string;
  /** When the event happened (ISO): the newest first within a kind. */
  at: string;
}

const DAY = 86_400_000;
const dayMs = (day: string) => Date.parse(`${day.slice(0, 10)}T00:00:00Z`);

/** Whole business days (Monday to Friday, UTC) from the day of `fromIso` to the day of `nowMs`. 0 on the same day. */
export function businessDaysSince(fromIso: string, nowMs: number): number {
  const from = dayMs(String(fromIso).slice(0, 10));
  const to = dayMs(dayOf(nowMs));
  if (!Number.isFinite(from) || to <= from) return 0;
  let n = 0;
  for (let t = from + DAY; t <= to; t += DAY) {
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6) n++;
  }
  return n;
}

const RANK: Record<DealMoveKind, number> = { countersign: 0, opened: 1, signed: 2, stalled: 3, unopened: 4 };
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

/**
 * The moves, best first: a signature waiting on the member, a proposal opened in the last business
 * day, a paper signed by both on a deal still open, then papers stalled for STALL_BUSINESS_DAYS
 * (opened and not signed, then never opened). One move a deal, at most `max`.
 */
export function dealMoves(entries: readonly PipelineRec[], nowMs: number = Date.now(), max = DEAL_MOVES_MAX): DealMove[] {
  const out: DealMove[] = [];
  for (const e of entries) {
    const p = e.paper;
    if (!p || !isOpen(e.stage)) continue;
    const co = e.name ?? "a company in your pipeline";
    const what = p.kind === "contract" ? "contract" : "proposal";
    const base = { id: e.id, company: e.company };
    if (p.tone === "you" && p.signedAt) {
      out.push({ ...base, kind: "countersign", title: `${co} signed your ${what}. ${p.kind === "contract" ? "Sign it" : "Countersign it"} today?`, line: `Signed ${shortDay(p.signedAt)}, waiting on your signature.`, act: "paper", label: p.kind === "contract" ? "Sign the contract" : "Countersign it", at: p.signedAt });
      continue;
    }
    if (p.tone === "done" && p.signedAt) {
      out.push({ ...base, kind: "signed", title: `Your ${what} with ${co} is signed. Mark the deal won?`, line: `Signed by both on ${shortDay(p.signedAt)}, but the deal is still open in your pipeline.`, act: "deal", label: "Open the deal", at: p.signedAt });
      continue;
    }
    if (p.tone !== "live" || !p.sentAt) continue;
    const opens = p.opens ?? 0;
    if (opens > 0 && p.openedAt) {
      const quiet = businessDaysSince(p.openedAt, nowMs);
      if (quiet <= FRESH_OPEN_BUSINESS_DAYS) {
        out.push({ ...base, kind: "opened", title: `Your ${what} to ${co} was opened. Follow up today?`, line: `Opened ${shortDay(p.openedAt)}, ${times(opens)} in all, not signed yet.`, act: "followup", label: "Follow up", at: p.openedAt });
      } else if (quiet >= STALL_BUSINESS_DAYS) {
        out.push({ ...base, kind: "stalled", title: `Your ${what} to ${co} hasn't moved in ${quiet} business days. Check in?`, line: `Last opened ${shortDay(p.openedAt)}, not signed yet.`, act: "followup", label: "Check in", at: p.openedAt });
      }
      continue;
    }
    const waited = businessDaysSince(p.sentAt, nowMs);
    if (waited >= STALL_BUSINESS_DAYS)
      out.push({ ...base, kind: "unopened", title: `Your ${what} to ${co} hasn't been opened in ${waited} business days. Nudge them?`, line: `Sent ${shortDay(p.sentAt)}, not opened yet.`, act: "followup", label: "Nudge them", at: p.sentAt });
  }
  out.sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.at.localeCompare(a.at));
  return out.slice(0, Math.max(0, max));
}
