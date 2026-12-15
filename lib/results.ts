/**
 * What Merlin got the member this year: Home's one results line ("This year Merlin got you 6
 * conversations, 2 meetings and 1 client."). Real events from the member's own pipeline only,
 * never an estimate, and never a revenue figure (owner, Dec 15, 2026: members won't keep revenue
 * records, so Home shows no number built from them):
 *
 *  - conversations: deals where Merlin detected a reply this year (lib/pipeline.ts detectEntry:
 *    Gmail headers, via "gmail", or a reply on Merlin, via "message"). A reply the member marked by
 *    hand is theirs, not Merlin's detection, and isn't counted.
 *  - meetings: deals where the calendar showed a meeting this year (via "calendar"), held or booked.
 *  - clients: deals Won this year that the member said came through Merlin (the Won sheet's "Did
 *    this come through Merlin?", WonTerms.merlin). A count only: no dollars.
 *
 * A part that is zero is left out, and with everything zero there is no line at all. "This year" is
 * the calendar year, UTC. Pure: no I/O and relative imports only (the app and the tests load it).
 */
import type { PipelineEntry, PipelineRec, Stage, Via } from "./pipeline";

/** What the line reads of a deal: the app's PipelineRec (with `monthly`) or a stored entry through resultsEntry. */
export interface ResultEntry {
  stage: Stage;
  dates: Partial<Record<Stage, string>>;
  via: Partial<Record<Stage, Via>>;
  won?: { merlin: boolean } | null;
}

export interface Results {
  conversations: number;
  meetings: number;
  clients: number;
}

/** A stored entry (State.pipeline) as the line reads it. */
export const resultsEntry = (e: Pick<PipelineEntry, "stage" | "dates" | "via" | "won">): ResultEntry => ({ stage: e.stage, dates: e.dates, via: e.via, won: e.won ?? null });
/** The app's own pipeline record as the line reads it. */
export const resultsRec = (e: Pick<PipelineRec, "stage" | "dates" | "via" | "won">): ResultEntry => ({ stage: e.stage, dates: e.dates, via: e.via, won: e.won ?? null });

/** Replies Merlin detected by itself. */
export const DETECTED_REPLY: readonly Via[] = ["gmail", "message"];

const yearOf = (iso: string | undefined) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(Date.parse(iso)).getUTCFullYear() : NaN);

/** This year's counts from the member's deals, at `nowMs`. */
export function resultsOf(entries: readonly ResultEntry[] | undefined, nowMs: number = Date.now()): Results {
  const year = new Date(nowMs).getUTCFullYear();
  let conversations = 0;
  let meetings = 0;
  let clients = 0;
  for (const e of entries ?? []) {
    if (yearOf(e.dates.replied) === year && DETECTED_REPLY.includes(e.via.replied as Via)) conversations++;
    if (yearOf(e.dates.meeting) === year && e.via.meeting === "calendar") meetings++;
    if (e.stage === "won" && e.won?.merlin === true && yearOf(e.dates.won) === year) clients++;
  }
  return { conversations, meetings, clients };
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const list = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

/** The line itself, or null when everything is zero. */
export function resultsLine(r: Results): string | null {
  const parts: string[] = [];
  if (r.conversations) parts.push(count(r.conversations, "conversation", "conversations"));
  if (r.meetings) parts.push(count(r.meetings, "meeting", "meetings"));
  if (r.clients) parts.push(count(r.clients, "client", "clients"));
  return parts.length ? `This year Merlin got you ${list(parts)}.` : null;
}
