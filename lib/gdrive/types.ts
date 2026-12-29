/**
 * Client agreements picked from Google Drive (RN_GDRIVE=1, off by default). Merlin asks Google for one permission, drive.file,
 * alone and only when the member taps: it sees the files they pick in Google's own picker and nothing else in their Drive.
 * Merlin never creates, changes or deletes a file there.
 *
 * What is kept (State.gdrive[memberId], theirs alone): the key, sealed as the other Google keys are (lib/google/crypto.ts), and per
 * picked file its id at Google, its name, its kind and what came of it. Never the file and never its text: a file is read as an
 * upload is (lib/apart) and dropped. Disconnect takes the key, the list and every draft from it still unchecked.
 *
 * Pure: no other server import, so lib/table.ts, lib/moneyStore.ts and lib/google can use it.
 */
import type { GoogleLink } from "../google/types";
import type { State } from "../table";

export const SCOPE_DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";
/** Files in one pick. */
export const DRIVE_PICK_MAX = 10;
/** Picked files kept in the list, newest first. */
export const DRIVE_FILES_MAX = 60;

export const driveOn = (): boolean => process.env.RN_GDRIVE === "1";

/** Which page the member tapped on. */
export const DRIVE_FROM = ["onboard", "money", "evidence", "home", "settings"] as const;
export type DriveFrom = (typeof DRIVE_FROM)[number];

export interface DriveFile {
  id: string;
  /** Its id at Google. Never sent to a page. */
  gid: string;
  name: string;
  mime: string;
  at: string;
  /** "wait": picked, not read yet. "found": a draft waits or was kept. "no": it could not be used (`code`). */
  state: "wait" | "found" | "no";
  code?: string;
  /** The draft it became. */
  draft?: string;
  client?: string | null;
  /** The member's role there, when the file names one and only one. */
  role?: string;
  kept?: true;
}
/** Counts only. `back`: days after the first on which they picked again. */
export interface DriveTally {
  picked: number;
  found: number;
  kept: number;
  back: number;
}
export interface DriveBook {
  key?: GoogleLink;
  files?: DriveFile[];
  tally?: DriveTally;
  /** The UTC day of their last pick. */
  day?: string;
  /** They said no (Not now, or no at Google) or disconnected: Merlin never asks again by itself. */
  no?: string;
}
export type WithDrive = State & { gdrive?: Record<string, DriveBook> };

export const driveOf = (s: State, id: string): DriveBook | undefined => (s as WithDrive).gdrive?.[id];
/** Inside a save. */
export const driveIn = (s: State, id: string): DriveBook => (((s as WithDrive).gdrive ??= {})[id] ??= {});
export const tallyIn = (b: DriveBook): DriveTally => (b.tally ??= { picked: 0, found: 0, kept: 0, back: 0 });

/** The member kept a client in Money: when its draft came from Drive, it is counted, once. Inside a save. */
export function driveKept(s: State, id: string, draft: string): void {
  const f = driveOf(s, id)?.files?.find((x) => x.draft === draft);
  if (!f || f.kept) return;
  f.kept = true;
  tallyIn(driveOf(s, id)!).kept++;
}
/** Takes the key out and gives it back, sealed. The list stays. Inside a save. */
export function dropDriveKey(s: State, id: string): string | null {
  const b = driveOf(s, id);
  const t = b?.key?.token ?? null;
  if (b) delete b.key;
  return t;
}
/**
 * Everything from Drive goes: the key (given back, sealed), the list, and its drafts still unchecked. A client the member kept
 * is theirs and stays. Inside a save.
 */
export function dropDrive(s: State, id: string, nowIso: string): string | null {
  const b = driveOf(s, id);
  if (!b) return null;
  const t = dropDriveKey(s, id);
  const mine = new Set((b.files ?? []).filter((f) => !f.kept && f.draft).map((f) => f.draft));
  const money = s.money?.[id];
  if (mine.size && money?.drafts) {
    money.drafts = money.drafts.filter((d) => !mine.has(d.id));
    if (!money.drafts.length) delete money.drafts;
  }
  (s as WithDrive).gdrive![id] = { ...(b.tally ? { tally: b.tally } : {}), no: nowIso };
  return t;
}

/** Health's rows: counts only, never who, which file or which client. None until a member has picked or connected. */
export function driveRows(s: State): { label: string; n: number }[] {
  const all = Object.values((s as WithDrive).gdrive ?? {});
  if (!all.length) return [];
  const sum = (k: keyof DriveTally) => all.reduce((n, b) => n + (b.tally?.[k] ?? 0), 0);
  return [
    { label: "Members with Google Drive connected", n: all.filter((b) => b.key).length },
    { label: "Files picked from Google Drive", n: sum("picked") },
    { label: "Clients found in those files", n: sum("found") },
    { label: "Clients kept from those files", n: sum("kept") },
    { label: "Members who came back to pick more", n: all.filter((b) => (b.tally?.back ?? 0) > 0).length },
  ];
}
