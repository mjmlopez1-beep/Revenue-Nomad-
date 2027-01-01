/**
 * `kept/` in the data folder: what a restart may reuse and the server can always do without (lib/radar/passFile.ts's passes,
 * scripts/start.mjs's compiled code). The volume is small (500 MB) and holds the state and its backups, so nothing here
 * may ever cost one of those its place:
 *  - a file is written only when it is within its own cap and leaves RESERVE_MB free after it;
 *  - with less than that free, everything here is removed (looked at every few seconds, and at each start);
 *  - a save or a backup that finds the disk full removes everything here and is written again (outOfRoom).
 * Server side only. No import from the app.
 */
import { promises as fs, rmSync, existsSync } from "node:fs";
import path from "node:path";

export const RESERVE_MB = 120;
export const PASSES_MAX_MB = 30;
const MB = 1024 * 1024;

export const keptDir = (dataDir: string) => path.join(dataDir, "kept");
/** For the checks: free bytes as if the volume had this many. */
let freeForChecks: (() => number) | null = null;
export const useFreeBytes = (f: typeof freeForChecks): void => void (freeForChecks = f);
/** Free bytes on the data folder's volume (0 when it can't be told: nothing is kept then). */
export async function freeBytes(dataDir: string): Promise<number> {
  if (freeForChecks) return freeForChecks();
  try {
    const s = await fs.statfs(dataDir);
    return s.bavail * s.bsize;
  } catch {
    return 0;
  }
}
/** Whether a file of `bytes`, at most `maxMb`, may be written here now. */
export const roomFor = async (dataDir: string, bytes: number, maxMb: number): Promise<boolean> => bytes <= maxMb * MB && (await freeBytes(dataDir)) - bytes >= RESERVE_MB * MB;
/** Removes everything kept when the volume is short of room. Says whether it did. */
export async function tidyKept(dataDir: string): Promise<boolean> {
  if (!existsSync(keptDir(dataDir)) || (await freeBytes(dataDir)) >= RESERVE_MB * MB) return false;
  return dropKept(dataDir);
}
export function dropKept(dataDir: string): boolean {
  try {
    if (!existsSync(keptDir(dataDir))) return false;
    rmSync(keptDir(dataDir), { recursive: true, force: true });
    console.error("kept: the volume is short of room, so what a restart would reuse was removed (the state and its backups come first)");
    return true;
  } catch {
    return false;
  }
}
/** A write failed for want of room: what is kept goes. True when that freed something, so the write is worth trying again at once. */
export const outOfRoom = (e: unknown, dataDir: string): boolean => /^(ENOSPC|EDQUOT)$/.test(String((e as { code?: unknown } | null)?.code ?? "")) && dropKept(dataDir);
