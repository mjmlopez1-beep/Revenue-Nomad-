/**
 * The version of a committed state, carried by the state itself (State.rev), so every process that reads the state
 * (the web process in memory, a worker from the file, a second web instance) gives the same state the same version, and a
 * restart never starts the count again.
 *
 *   rev.line   when this line of history began. A state put back from a backup, or one another build wrote without
 *              counting, starts a new line: a version of the old line is never equal to, or newer than, one of the new.
 *   rev.n      the commit's number, larger for each: the change feed's own version (lib/db/version.ts) when the feed is on
 *              (RN_DB_FEED), so a stored answer and the feed name a commit alike; else one more than the last.
 *   rev.parts  for each top-level part of the state, the last commit that changed it: what changed since version N,
 *              answered from the state alone. "*" is a commit whose parts are not known (every part, then).
 *   rev.by     members who changed something themselves lately, and per part the commit it was: their own change must show.
 *
 * The record travels in the state because the builder reads the state file, which the feed's own number (kept beside the
 * state in the web process, and in Postgres) is not in. Once the worker reads the state from Postgres, the feed's
 * changesSince can answer for all of this behind versionOf, changedSince and ownWriteSince, without touching a caller.
 *
 * Pure: no imports from lib/table.ts, which calls it on each commit.
 */
import { feedOn } from "../db/env";
import { numberState } from "../db/version";
import { viewsWeb } from "./env";

export interface Rev {
  line: number;
  n: number;
  /** When the commit was made (ISO). */
  at: string;
  parts: Record<string, number>;
  by?: Record<string, { at: number; parts: Record<string, number> }>;
}
export interface Version {
  line: number;
  n: number;
}
type WithRev = { rev?: Rev };

/** Own changes are remembered this long: longer than any answer may be served (RN_VIEWS_MAX_AGE_MS). */
const OWN_KEEP_MS = 2 * 60 * 60_000;
/** The state file written this long after its last counted commit: another build wrote it without counting. */
const UNCOUNTED_MS = 2 * 60_000;

const newLine = (prev?: Rev): Rev => ({ line: Math.max(Date.now(), (prev?.line ?? 0) + 1), n: 0, at: new Date().toISOString(), parts: {} });

const g = globalThis as { __merlinRev?: { writers: Set<string>; broken: boolean } };
const mem = (g.__merlinRev ??= { writers: new Set(), broken: false });

/** The member whose change is running now, on the draft being committed. Read (and forgotten) by stampCommit. */
export function noteWriter(memberId: string): void {
  if (viewsWeb() && mem.writers.size < 500) mem.writers.add(memberId);
}
/** Start a new line at the next commit: the stored answers claim to be newer than this state (a state file put back by hand). */
export function breakLine(): void {
  mem.broken = true;
}

/**
 * lib/table.ts flush, on the new state before it is served: count the commit. With the read models off there is no
 * version: one left from when they were on goes with the first commit, and switching them on again begins a new line, so
 * an answer from before the changes made meanwhile is never used.
 */
export function stampCommit(prev: object, next: object, touched: ReadonlySet<string> | null, nowMs = Date.now()): void {
  const writers = mem.writers;
  mem.writers = new Set();
  const was = (prev as WithRev).rev;
  if (!viewsWeb()) {
    if (was) delete (next as WithRev).rev;
    return;
  }
  const base = was && !mem.broken ? was : newLine(was);
  mem.broken = false;
  const n = Math.max(base.n + 1, feedOn() ? numberState(next) : 0);
  const parts = { ...base.parts };
  if (touched) {
    for (const k of touched) if (k !== "rev") parts[k] = n;
  } else parts["*"] = n;
  const by: Rev["by"] = {};
  for (const [id, x] of Object.entries(base.by ?? {})) if (nowMs - x.at < OWN_KEEP_MS) by[id] = x;
  for (const id of writers) {
    const mine = { ...by[id]?.parts };
    if (touched) for (const k of touched) mine[k] = n;
    else mine["*"] = n;
    by[id] = { at: nowMs, parts: mine };
  }
  (next as WithRev).rev = { line: base.line, n, at: new Date(nowMs).toISOString(), parts, ...(Object.keys(by).length ? { by } : {}) };
}

/**
 * The web process, on the state it just loaded: with the read models off, no version. One that came from a backup or a first start, and one whose file was
 * written well after its last counted commit, begins a new line (at its next commit). `writtenMs`: the file's own time.
 */
export function checkLoaded(s: object, o: { fromFile: boolean; writtenMs: number | null }): void {
  const r = (s as WithRev).rev;
  if (!r) return;
  if (!viewsWeb()) return void delete (s as WithRev).rev;
  const uncounted = o.writtenMs !== null && o.writtenMs - Date.parse(r.at) > UNCOUNTED_MS;
  if (!o.fromFile || uncounted || !Number.isFinite(r.line) || !Number.isFinite(r.n) || !r.parts) delete (s as WithRev).rev;
}

/** The committed state's version, or null for a state never counted. */
export function versionOf(s: object): Version | null {
  const r = (s as WithRev).rev;
  return r ? { line: r.line, n: r.n } : null;
}
/** Before (negative), the same (0) or after. */
export const compareVersions = (a: Version, b: Version): number => a.line - b.line || a.n - b.n;

/** Whether any part `reads` says yes to changed after commit `n` of the state's own line. */
export function changedSince(s: object, n: number, reads: (part: string) => boolean): boolean {
  const parts = (s as WithRev).rev?.parts ?? {};
  for (const k in parts) if (parts[k] > n && (k === "*" || reads(k))) return true;
  return false;
}
/** The parts that differ between two states of one line, `b` the later one; null when that is not known. */
export function changedParts(a: object, b: object): Set<string> | null {
  const x = (a as WithRev).rev;
  const y = (b as WithRev).rev;
  if (!x || !y || x.line !== y.line || y.n < x.n || (y.parts["*"] ?? 0) > x.n) return null;
  return new Set(["rev", ...Object.keys(y.parts).filter((k) => y.parts[k] > x.n)]);
}
/** Whether the member themselves changed any part `reads` says yes to after commit `n`. */
export function ownWriteSince(s: object, memberId: string, n: number, reads: (part: string) => boolean): boolean {
  const parts = (s as WithRev).rev?.by?.[memberId]?.parts ?? {};
  for (const k in parts) if (parts[k] > n && (k === "*" || reads(k))) return true;
  return false;
}
