/**
 * What the state keeps about background job runs (Data operations) and the month's paid calls. Types and pure
 * helpers only; the writes are in lib/worker/runs.ts.
 */

/** One run of one job, as it went. Counts only: never a company, a person or an address. */
export interface JobRunRecord {
  id: string;
  job: string;
  /** Which process ran it. */
  where: "web" | "worker";
  startedAt: string;
  endedAt: string | null;
  /** Items done (companies read, filings read, people tried), and those that failed. */
  done: number;
  failed: number;
  /** Items truly read, and what came of them (new roles, leaders found, people sent to): lib/jobOutcome.ts. Kept since Dec 24, 2026. */
  read?: number;
  got?: number;
  /** HTTP requests the run made (pages, robots.txt, sitemaps, filings). */
  pages: number;
  paidCalls: number;
  paidCredits: number;
  paidUsd: number;
  /** Items by tier (lib/worker/tiers.ts), with RN_TIERS on. */
  tiers?: Record<string, number>;
  /** Why it stopped early ("budget", "error: ..."), when it did. */
  stopped?: string;
}

/** The month's paid calls: each run's dollars by run id (so a run saved twice counts once). */
export interface SpendMonth {
  runs: Record<string, number>;
  /** When 70% was first flagged this month. */
  flaggedAt?: string;
}
export interface SpendState {
  months: Record<string, SpendMonth>;
}

/** Run records kept, newest last. */
export const JOB_RUNS_KEPT = 400;
/** Months of spend kept. */
export const SPEND_MONTHS_KEPT = 13;

export const monthPaid = (m: SpendMonth | undefined): number => Object.values(m?.runs ?? {}).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
