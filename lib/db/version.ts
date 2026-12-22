/**
 * The durable commit version (lib/db/README.md, "The change feed"): every committed state gets a number, strictly larger
 * than every number given before it, in this process or any process before it, a crash included.
 *
 * It is the time in milliseconds, or the last number plus one when that is larger. Time alone would do but for a clock
 * set back between two runs, so a small file on the volume (RN_DATA_DIR/commit-version) holds a number no process has
 * passed yet: a number is only given out while it is at or under the one on the disk (a reserve, extended ahead of time
 * off the request path), and a start begins above it. Losing the volume loses the file, and the clock (or the version in
 * Postgres, lib/db/mirror.ts) still carries the numbers on. Treat a version as opaque: larger is later, nothing more.
 *
 * Off (nothing read, written or numbered) unless the feed is on (lib/db/env.ts feedOn). On globalThis: every bundle in
 * the process shares the one count. Never on a worker, which never commits.
 */
import { closeSync, fsyncSync, mkdirSync, openSync, promises as fs, readFileSync, renameSync, writeSync } from "node:fs";
import path from "node:path";
import { feedOn } from "./env";

/** How far past the clock the number on the disk is kept. A restart begins at most this far ahead of the clock. */
const RESERVE_MS = 60_000;

interface Counter {
  file: string;
  last: number;
  /** The number on the disk: nothing above it is ever given out. */
  reserved: number;
  extending: Promise<void> | null;
}
interface Shared {
  counters: Map<string, Counter>;
  of: WeakMap<object, number>;
  /** The newest committed version. */
  current: number;
  failedAt: number;
}
const g = globalThis as { __merlinCommitVersion?: Shared };
const shared: Shared = (g.__merlinCommitVersion ??= { counters: new Map(), of: new WeakMap(), current: 0, failedAt: 0 });

const fileNow = () => path.join(process.env.RN_DATA_DIR || (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME ? "/tmp/revenue-nomad" : path.join(process.cwd(), "data")), "commit-version");

function writeNow(file: string, n: number): boolean {
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    const fd = openSync(tmp, "w");
    try {
      writeSync(fd, String(n));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, file);
    return true;
  } catch {
    if (Date.now() - shared.failedAt > 60_000) {
      shared.failedAt = Date.now();
      console.error("commit version: the reserve could not be written to the disk; versions go on from the clock");
    }
    return false;
  }
}

function counter(): Counter {
  const file = fileNow();
  let c = shared.counters.get(file);
  if (!c) {
    let floor = 0;
    try {
      const n = Number(readFileSync(file, "utf8").trim());
      if (Number.isSafeInteger(n) && n > 0) floor = n;
    } catch {
      /* a first start, or a new volume */
    }
    c = { file, last: floor, reserved: Math.max(floor, Date.now()) + RESERVE_MS, extending: null };
    writeNow(file, c.reserved);
    shared.counters.set(file, c);
  }
  return c;
}

/** Move the reserve ahead of the clock in the background (one small synced file, at most twice a reserve). */
function extend(c: Counter): void {
  if (c.extending) return;
  const to = Math.max(c.last, Date.now()) + RESERVE_MS;
  c.extending = (async () => {
    const tmp = `${c.file}.${process.pid}.tmp`;
    const fh = await fs.open(tmp, "w");
    try {
      await fh.writeFile(String(to));
      await fh.sync();
    } finally {
      await fh.close();
    }
    await fs.rename(tmp, c.file);
    c.reserved = Math.max(c.reserved, to);
  })()
    .catch(() => {
      if (Date.now() - shared.failedAt > 60_000) {
        shared.failedAt = Date.now();
        console.error("commit version: the reserve could not be written to the disk; trying again with the next change");
      }
    })
    .finally(() => (c.extending = null));
}

function next(): number {
  const c = counter();
  let v = Math.max(c.last + 1, Date.now());
  // The clock is past the reserve (an hour with no change): count on from the last number until the reserve is extended.
  if (v > c.reserved) v = c.last + 1;
  // Sixty thousand changes while one small write was under way: wait for the disk this once.
  if (v > c.reserved) {
    const to = v + RESERVE_MS;
    writeNow(c.file, to);
    c.reserved = to;
  }
  c.last = v;
  if (Math.max(v, Date.now()) > c.reserved - RESERVE_MS / 2) extend(c);
  return v;
}

/** Number a committed state (lib/db/hook.ts, as it is committed). Its number is final unless Postgres holds a larger one. */
export function numberState(s: object): number {
  const v = next();
  shared.of.set(s, v);
  if (v > shared.current) shared.current = v;
  return v;
}
/** Postgres holds a version this process has not reached (its volume was put back from an older copy, or the clock was set back): go on above it. */
export function raiseVersion(to: number): void {
  const c = counter();
  if (to <= c.last) return;
  c.last = to;
  if (to + 1 > c.reserved) {
    writeNow(c.file, to + RESERVE_MS);
    c.reserved = to + RESERVE_MS;
  }
}
/** The version of a committed state; null for one never numbered (a draft, or the feed is off). */
export const versionOf = (s: object | null | undefined): number | null => (s ? (shared.of.get(s) ?? null) : null);
/** The newest committed version in this process; null when the feed is off or nothing is loaded yet. */
export const currentVersion = (): number | null => (feedOn() && shared.current ? shared.current : null);
/** Tests: forget what this process knows, as a new process would (the file stays). */
export function forgetVersions(): void {
  shared.counters.clear();
  shared.current = 0;
}
