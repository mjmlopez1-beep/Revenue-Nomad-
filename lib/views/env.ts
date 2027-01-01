/**
 * When the read models run (lib/views/README.md). Read on every call, never cached, and never imports `pg`: with
 * RN_VIEWS unset (or no DATABASE_URL) nothing in lib/views opens a connection, loads the driver or changes an answer.
 */
import { inWorker } from "../worker/role";

type Env = Record<string, string | undefined>;
export type ViewsMode = "off" | "shadow" | "on";

/** RN_VIEWS=shadow (build, store and compare; serve nothing) or RN_VIEWS=1 (serve). Anything else, or no DATABASE_URL: off. */
export function viewsMode(env: Env = process.env): ViewsMode {
  if (!env.RN_VIEWS || !env.DATABASE_URL || env.NEXT_PHASE === "phase-production-build") return "off";
  if (env.RN_VIEWS === "shadow") return "shadow";
  return /^(1|on|true|yes)$/i.test(env.RN_VIEWS) ? "on" : "off";
}
/** The web process reads and compares; the worker process builds. Never both. */
export const viewsWeb = (env: Env = process.env) => viewsMode(env) !== "off" && !inWorker(env);
export const viewsBuilder = (env: Env = process.env) => viewsMode(env) !== "off" && inWorker(env);

const num = (v: string | undefined, d: number, min = 0) => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) && n >= min ? n : d;
};

/** Tunables, each with a production default. Tests shorten them. */
export const viewsTiming = (env: Env = process.env) => ({
  /** Built longer ago than this: stale (rebuilt; still served while the rebuild runs). The app's own window for the same answer (lib/radar/bucket.ts). */
  freshMs: num(env.RN_VIEWS_FRESH_MS, 15 * 60_000),
  /** Built longer ago than this: never served. The bound on how old an answer can be when the worker stops. */
  maxAgeMs: num(env.RN_VIEWS_MAX_AGE_MS, 25 * 60_000),
  /** The web process waits this long for Postgres, then answers the live way. */
  readMs: num(env.RN_VIEWS_READ_MS, 400, 1),
  /** After a failed read, no read for this long: every request takes the live path at once. */
  breakMs: num(env.RN_VIEWS_BREAK_MS, 15_000),
  /** A stale answer is looked up again after this long (a rebuild may have landed). */
  recheckMs: num(env.RN_VIEWS_RECHECK_MS, 1_500),
  /** The builder's tick. */
  tickMs: num(env.RN_VIEWS_TICK_MS, 1_000, 20),
  /** Between two looks for stale answers over every member. */
  scanMs: num(env.RN_VIEWS_SCAN_MS, 5_000, 20),
  /** An active member's answer, stale only because the shared table moved, is rebuilt at most this often: writes a few seconds apart go in one build. */
  activeGapMs: num(env.RN_VIEWS_ACTIVE_GAP_MS, 20_000),
  /** The same for a member who is not on the site now: kept usable for when they come back. */
  idleGapMs: num(env.RN_VIEWS_IDLE_GAP_MS, 10 * 60_000),
  /** Asked for an answer within this long: on the site now, built first. */
  activeMs: num(env.RN_VIEWS_ACTIVE_MS, 10 * 60_000),
  /** Seen within this many days: their answers are kept built. Everyone else's are built when they ask. */
  idleDays: num(env.RN_VIEWS_IDLE_DAYS, 14),
  /** Members' answers claimed at once by one worker. */
  batch: num(env.RN_VIEWS_BATCH, 10, 1),
  /** How long a claim is one worker's before another may take it (a worker that died). */
  leaseMs: num(env.RN_VIEWS_LEASE_MS, 120_000, 100),
  /** The first wait after a failed build; doubles up to backoffMaxMs. */
  backoffMs: num(env.RN_VIEWS_BACKOFF_MS, 1_000, 10),
  backoffMaxMs: num(env.RN_VIEWS_BACKOFF_MAX_MS, 5 * 60_000, 10),
  /** Shadow: the share of requests compared (0 to 1). */
  sample: num(env.RN_VIEWS_SAMPLE, 0.2),
  /** Between two metrics lines in the log. */
  logMs: num(env.RN_VIEWS_LOG_MS, 60_000, 100),
  /** The watch's signals: how long the web process waits for a worker to take the ask, and to answer it. */
  askTakenMs: num(env.RN_VIEWS_ASK_TAKEN_MS, 5_000),
  askMs: num(env.RN_VIEWS_ASK_MS, 45_000),
});
