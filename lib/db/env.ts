/**
 * When the Postgres mirror runs (phase A, lib/db/README.md). Read on every call, never cached, and never imports `pg`:
 * with RN_DB_MIRROR unset or DATABASE_URL unset nothing in lib/db opens a connection or loads the driver.
 */
import { inWorker } from "../worker/role";

type Env = Record<string, string | undefined>;

/** RN_DB_MIRROR=1 and a DATABASE_URL, in the web process of a running server (never the worker, never `next build`). */
export function mirrorOn(env: Env = process.env): boolean {
  if (env.RN_DB_MIRROR !== "1") return false;
  if (!env.DATABASE_URL) return false;
  if (env.NEXT_PHASE === "phase-production-build") return false;
  if (inWorker(env)) return false;
  return true;
}

/**
 * RN_DB_FEED=1 (with the mirror on): every commit is numbered (lib/db/version.ts) and Postgres records what changed at
 * each version (lib/db/feed.ts). On by itself when RN_DB_READS asks for reads, which need the versions.
 */
export function feedOn(env: Env = process.env): boolean {
  return mirrorOn(env) && (env.RN_DB_FEED === "1" || readsAsked(env) || writesAsked(env));
}
/** RN_DB_WRITES names something (lib/db/writes.ts reads it whole): its rows need their text and versions. */
export const writesAsked = (env: Env = process.env): boolean => !/^\s*(off|0|none)?\s*$/i.test(env.RN_DB_WRITES ?? "");
/** RN_DB_READS says anything but nothing: "shadow", or the questions Postgres answers (lib/data/mode.ts reads it whole). */
export const readsAsked = (env: Env = process.env): boolean => !/^\s*(off|0|none)?\s*$/i.test(env.RN_DB_READS ?? "");

const num = (v: string | undefined, d: number, min = 0) => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) && n >= min ? n : d;
};

/** Tunables, each with a production default. Tests shorten them. */
export const mirrorTiming = (env: Env = process.env) => ({
  /** Minutes between match checks (0: none on a timer; on demand still works). */
  checkMinutes: num(env.RN_DB_CHECK_MINUTES, 15),
  /** First retry after a failed write; doubles up to backoffMaxMs. */
  backoffMs: num(env.RN_DB_BACKOFF_MS, 1000, 50),
  backoffMaxMs: num(env.RN_DB_BACKOFF_MAX_MS, 60_000, 50),
  /** Failing this long in a row: the next write that gets through is a full resync, not a diff. */
  resyncAfterMs: num(env.RN_DB_RESYNC_AFTER_MS, 5 * 60_000, 0),
  /** A mismatch found by the match check is repaired with a full resync (RN_DB_REPAIR=0: reported only). */
  repair: env.RN_DB_REPAIR !== "0",
  /** Rows per INSERT statement. */
  batchRows: num(env.RN_DB_BATCH_ROWS, 500, 1),
  /** Hours the change feed is kept (lib/db/feed.ts). A reader further behind than this starts over. */
  feedKeepHours: num(env.RN_DB_FEED_KEEP_HOURS, 72, 0),
});
