/**
 * Which questions Postgres answers (RN_DB_READS; lib/db/README.md, "Reads"). Read on every call, never
 * cached, and never imports `pg`.
 *
 *   unset, off, 0, none     memory answers everything, as before; nothing here opens a connection
 *   shadow                  memory answers; a sample of the reads is asked of Postgres too, after the answer, and compared
 *   credits,follows         Postgres answers these questions, memory the rest
 *   shadow,credits          Postgres answers credits; every other question is shadowed
 *   all                     Postgres answers every question
 * Nothing but memory answers unless the mirror runs too (RN_DB_MIRROR=1 and DATABASE_URL).
 */
import { feedOn, readsAsked } from "../db/env";

export const QUESTION_NAMES = ["credits", "follows", "profile", "pipeline", "notifications", "conversations", "unlocks", "company"] as const;
export type QuestionName = (typeof QUESTION_NAMES)[number];
export type ReadMode = "memory" | "shadow" | "postgres";
type Env = Record<string, string | undefined>;

const words = (env: Env) => (env.RN_DB_READS ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);
export const isQuestion = (x: string): x is QuestionName => (QUESTION_NAMES as readonly string[]).includes(x);

export const readsOn = (env: Env = process.env): boolean => readsAsked(env) && feedOn(env);
export function readMode(name: QuestionName, env: Env = process.env): ReadMode {
  if (!readsOn(env)) return "memory";
  const w = words(env);
  if (w.includes("off")) return "memory";
  if (w.includes(name) || w.includes("all")) return "postgres";
  return w.includes("shadow") ? "shadow" : "memory";
}
/** Words in RN_DB_READS that are no question (a typo leaves its question on memory): said once in the log. */
export const unknownWords = (env: Env = process.env): string[] => words(env).filter((w) => !isQuestion(w) && !["shadow", "all", "off", "none", "0"].includes(w));

const num = (v: string | undefined, d: number, min = 0, max = Infinity) => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) && n >= min && n <= max ? n : d;
};
/** Tunables, each with a production default. */
export const readTiming = (env: Env = process.env) => ({
  /** The share of reads compared with Postgres (of shadowed questions, and of the ones Postgres answers). */
  sample: num(env.RN_DB_SHADOW_SAMPLE, 0.1, 0, 1),
  /** How long a read waits for Postgres to hold the member's own last change, before memory answers. */
  ownWaitMs: num(env.RN_DB_OWN_WAIT_MS, 150),
  /** How long Postgres may take to answer (a connection included), before memory does. */
  timeoutMs: num(env.RN_DB_READ_TIMEOUT_MS, 250, 1),
  /** This many failed reads in a row: memory answers everything for restMs, then one read tries Postgres again. */
  breakAfter: num(env.RN_DB_BREAK_AFTER, 3, 1),
  restMs: num(env.RN_DB_REST_MS, 5_000),
  /** Minutes between the log's summary lines. */
  logMinutes: num(env.RN_DB_READ_LOG_MINUTES, 15, 0.001),
});
