/**
 * What the member's own Money holds of the files they picked in Google Drive (lib/gdrive), for that member alone: their drafts, and
 * the marks on them. Kept apart from lib/moneyStore.ts, so letting go of Drive can be called from every place that ends it.
 */
import type { SowDraft } from "../moneyTypes";
import type { State } from "../table";
import { freshDrafts } from "./draft";

export const driveDraftIn = (s: State, memberId: string, id: string): boolean => !!s.money?.[memberId]?.drafts?.some((d) => d.id === id && d.drive);
/** One uploaded before and waiting is the same draft: from now on it goes with Drive, and its client is shared with nobody. Inside a save. */
export function markDriveIn(s: State, memberId: string, id: string): void {
  const x = s.money?.[memberId]?.drafts?.find((d) => d.id === id);
  if (x) x.drive = true;
}
/** Every client found there and not kept, those `of` the list and those past it, and the taps an Undo could bring one back with. Inside a save. */
export function forgetDriveIn(s: State, memberId: string, of: ReadonlySet<string>): void {
  const m = s.money?.[memberId];
  if (!m) return;
  m.drafts = m.drafts?.filter((d) => !d.drive && !of.has(d.id));
  m.taps = m.taps?.filter((x) => !x.drive);
  m.keys = m.keys?.filter((x) => !x.drive);
  for (const k of ["drafts", "taps", "keys"] as const) if (!m[k]?.length) delete m[k];
}
/** The drafts still to be checked. */
export const draftsOf = (s: State, memberId: string, nowMs: number): SowDraft[] => freshDrafts({ drafts: s.money?.[memberId]?.drafts, clients: s.money?.[memberId]?.clients ?? [] }, nowMs);
