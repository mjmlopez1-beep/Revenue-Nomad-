/**
 * Everything from Drive goes (disconnected, disconnected with the rest of Google, taken back at Google, the account closed): the key,
 * the list of files, every client found there and not kept, however long ago it was picked, the taps an Undo could bring one back
 * with, and a case study started from one that nobody has touched. A client the member kept is theirs and stays.
 *
 * On the record alone, and on nothing that reads Google, so every part of Merlin can call it inside a save.
 */
import { driveDraftIn, forgetDriveIn } from "../moneySow/drive";
import type { State } from "../table";
import { dropDriveKey, driveOf, tallyIn, type WithDrive } from "./types";

/** Was this draft read from a file in their Drive? By its own mark, or by the list. */
export const isDriveDraft = (s: State, memberId: string, id: string): boolean =>
  driveDraftIn(s, memberId, id) || !!driveOf(s, memberId)?.files?.some((f) => f.draft === id);

/** An Undo put the client back to be checked: not kept any more. Inside a save. */
export function driveUnkept(s: State, id: string, draft: string): void {
  const b = driveOf(s, id);
  const f = b?.files?.find((x) => x.draft === draft);
  if (!b || !f?.kept) return;
  delete f.kept;
  const t = tallyIn(b);
  t.kept = Math.max(0, t.kept - 1);
}

/** The key comes back, sealed, for Google to be told. `gone`: Google said it was taken back there. Inside a save. */
export function dropDrive(s: State, id: string, nowIso: string, gone = false): string | null {
  const b = driveOf(s, id);
  if (!b) return null;
  const t = dropDriveKey(s, id);
  const of = new Set((b.files ?? []).flatMap((f) => (f.draft ? [f.draft] : [])));
  forgetDriveIn(s, id, of);
  const cases = s.evidence?.[id];
  if (cases) {
    const left = cases.filter((c) => !(c.drive && c.status === "draft" && c.updatedAt === c.createdAt));
    if (left.length) s.evidence![id] = left;
    else delete s.evidence![id];
    if (!Object.keys(s.evidence!).length) delete s.evidence;
  }
  (s as WithDrive).gdrive![id] = { ...(b.tally ? { tally: b.tally } : {}), no: b.no ?? nowIso, ...(gone ? { gone: true as const } : {}) };
  return t;
}
