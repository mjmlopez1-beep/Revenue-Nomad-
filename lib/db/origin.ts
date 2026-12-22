/**
 * Where the state on the volume came from, kept beside it until Postgres and the file agree (lib/db/README.md "The guard").
 *
 * A backup put in place, or a start with no file, is written to intel.json by the first change: the next start then reads an
 * ordinary file. The guard refuses such a state by its origin, so the origin must outlive the process, also when Postgres was away
 * and the refusal could not be written there (mirror_meta.hold). Written before the backup takes the file's place; taken away by the
 * mirror once a start has gone through or an admin has confirmed. No mark: an ordinary file. A mark that can't be read: a backup.
 */
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import type { Origin } from "./guard";
import { parseOwn } from "../ownKeys";

/** With a Postgres only: without one there is no other copy to protect. Also with the mirror switched off for a while. */
const on = () => !!process.env.DATABASE_URL;
const fileIn = (dir: string) => path.join(dir, "intel.origin.json");
/** The folder this process marked or read: the mirror clears the same one. */
let marked: string | null = null;

/** Throws when it can't be written: the caller must not go on as if it were. */
export async function markOrigin(dir: string, from: Exclude<Origin, "file">): Promise<void> {
  if (!on()) return;
  marked = dir;
  await mkdir(dir, { recursive: true });
  const tmp = `${fileIn(dir)}.tmp-${process.pid}`;
  const f = await open(tmp, "w");
  try {
    await f.writeFile(JSON.stringify({ from, at: new Date().toISOString() }));
    await f.sync();
  } finally {
    await f.close();
  }
  await rename(tmp, fileIn(dir));
}

/** What the guard must take the state for: `from` as this start read it, or what an earlier start left unsettled. */
export async function originOf(dir: string, from: Origin): Promise<Origin> {
  if (!on()) return from;
  marked = dir;
  if (from !== "file") return from;
  try {
    const was = (parseOwn(await readFile(fileIn(dir), "utf8")) as { from?: unknown } | null)?.from;
    return was === "new" ? "new" : "backup";
  } catch (e) {
    return (e as { code?: unknown })?.code === "ENOENT" ? "file" : "backup";
  }
}

/** A backup or an empty start this process loaded (or an earlier one did) that Postgres and the mirror have not settled yet. */
export const unsettled = async (): Promise<boolean> => !!marked && (await originOf(marked, "file")) !== "file";

/** Postgres and the state agree. Left behind by a failure here, the mark only makes the next start more careful. */
export async function settleOrigin(): Promise<void> {
  if (marked) await rm(fileIn(marked), { force: true }).catch(() => console.error("db mirror: intel.origin.json could not be removed"));
}
