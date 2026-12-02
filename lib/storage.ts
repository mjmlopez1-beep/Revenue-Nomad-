/**
 * How full the data volume is, for admins (Pilot metrics' Storage card, AdminStats.storage) and
 * for the log: one warning line a day while the volume is over WARN_PCT full (checkDisk, called
 * with the day's first backup snapshot, lib/backup.ts).
 *
 * Sizes only: never a file name inside a folder, a member or what a file holds. Each top-level
 * entry of the data folder is summed (the state file, the daily backups, the signed PDFs in
 * proposals/, the documents' PDFs in documents/, members' saved signatures in members/, company
 * icons in icons/, anything else as "Other"). Free space comes from statfs on the data folder,
 * which is the volume's file system when a volume is mounted there.
 */
import { promises as fs } from "fs";
import path from "path";

/** Over this share of the volume used, the log says so once a day. */
export const WARN_PCT = 70;
/** A walk stops counting after this many files (a guard, far above what Merlin keeps). */
const MAX_FILES = 200_000;

export interface StorageReport {
  /** intel.json, in bytes. */
  state: number;
  /** backups/: the daily copies of intel.json. */
  backups: { bytes: number; files: number };
  /** Uploaded and generated files, by folder: proposals, documents, members (saved signatures), icons. */
  files: { folder: string; bytes: number; files: number }[];
  /** Everything else in the data folder (temp files, damaged copies kept aside, the seal key). */
  other: number;
  /** The volume: its size, what is used and what is free, in bytes (null when statfs is not available). */
  volume: { size: number; used: number; free: number; usedPct: number } | null;
  /** The volume is over WARN_PCT full. */
  warn: boolean;
  /** Uploaded files (proposals, documents, members) on the volume, and how many of them are in the bucket (lib/backup.ts backupFiles' manifest). */
  filesOffsite: { onVolume: number; offsite: number };
}

const FOLDERS = ["proposals", "documents", "members", "icons"] as const;

/** Bytes and files under a path (a file or a folder), not following links. */
async function du(p: string, seen = { n: 0 }): Promise<{ bytes: number; files: number }> {
  let st;
  try {
    st = await fs.lstat(p);
  } catch {
    return { bytes: 0, files: 0 };
  }
  if (!st.isDirectory()) {
    seen.n++;
    return { bytes: st.isFile() ? st.size : 0, files: st.isFile() ? 1 : 0 };
  }
  let bytes = 0;
  let files = 0;
  const names = await fs.readdir(p).catch(() => [] as string[]);
  for (const name of names) {
    if (seen.n >= MAX_FILES) break;
    const r = await du(path.join(p, name), seen);
    bytes += r.bytes;
    files += r.files;
  }
  return { bytes, files };
}

/** The volume's size and free space, as df counts them (free is what this process may still write). */
export async function volumeOf(dir: string): Promise<StorageReport["volume"]> {
  try {
    const s = await fs.statfs(dir);
    const size = (s.blocks - s.bfree + s.bavail) * s.bsize;
    const free = s.bavail * s.bsize;
    const used = size - free;
    return { size, used, free, usedPct: size > 0 ? Math.round((used / size) * 1000) / 10 : 0 };
  } catch {
    return null;
  }
}

/** What the data folder holds, and how full its volume is. */
export async function storageReport(dataDir: string): Promise<StorageReport> {
  const names = await fs.readdir(dataDir).catch(() => [] as string[]);
  const state = (await du(path.join(dataDir, "intel.json"))).bytes;
  const backups = await du(path.join(dataDir, "backups"));
  const files: StorageReport["files"] = [];
  for (const folder of FOLDERS) files.push({ folder, ...(await du(path.join(dataDir, folder))) });
  let other = 0;
  const known = new Set<string>(["intel.json", "backups", ...FOLDERS]);
  for (const n of names) if (!known.has(n)) other += (await du(path.join(dataDir, n))).bytes;
  const volume = await volumeOf(dataDir);
  // Counts from the off-site manifest (paths and hashes only): how many of the uploaded files have a copy in the bucket.
  const manifest = await fs
    .readFile(path.join(dataDir, "backups", "files-manifest.json"), "utf8")
    .then((t) => Object.keys(JSON.parse(t) as object).length, () => 0);
  const onVolume = files.filter((f) => f.folder !== "icons").reduce((n, f) => n + f.files, 0);
  return { state, backups, files, other, volume, warn: !!volume && volume.usedPct > WARN_PCT, filesOffsite: { onVolume, offsite: manifest } };
}

let cached: { dir: string; at: number; r: Promise<StorageReport> } | null = null;
/** The report, measured at most once a minute (the admin view asks on every load). */
export function storageReportCached(dataDir: string, nowMs = Date.now()): Promise<StorageReport> {
  if (!cached || cached.dir !== dataDir || nowMs - cached.at > 60_000) cached = { dir: dataDir, at: nowMs, r: storageReport(dataDir) };
  return cached.r;
}

/** The day the warning was last logged (one line a day at most, per process). */
let warnedDay: string | null = null;

/**
 * Log one warning line when the volume is over WARN_PCT full, at most once a UTC day. Returns the
 * line logged, or null. Never throws.
 */
export async function checkDisk(dataDir: string, nowMs = Date.now(), measure: typeof volumeOf = volumeOf): Promise<string | null> {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  if (warnedDay === day) return null;
  try {
    const v = await measure(dataDir);
    if (!v || v.usedPct <= WARN_PCT) return null;
    warnedDay = day;
    const mb = (b: number) => `${Math.round(b / 1_048_576)} MB`;
    const line = `DISK WARNING: the data volume is ${v.usedPct}% full (${mb(v.used)} of ${mb(v.size)}, ${mb(v.free)} free). See Pilot metrics, Storage, and docs/RESTORE-RUNBOOK.md.`;
    console.warn(line);
    return line;
  } catch {
    return null;
  }
}

/** For tests: forget that today's warning was logged. */
export const resetDiskWarning = () => {
  warnedDay = null;
};
