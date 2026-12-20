/**
 * Which process runs which background job (owner, Dec 18, 2026: crawling and enrichment out of the web process).
 *
 * Merlin runs as one Node process today. With RN_WORKER=1, scripts/start.mjs starts two from the same build in
 * the same container: the web process (requests and light timers) and the worker (RN_ROLE=worker, bound to
 * 127.0.0.1 only) that runs every crawl and enrichment job (WORKER_JOBS). The worker reads the state file and
 * never writes it: every change it makes goes to the web process, the one writer (lib/worker/remote.ts).
 *
 * With RN_WORKER unset nothing changes: one process runs every job, as before.
 *
 * Pure: nothing from lib/table.ts, so the table, the jobs, the routes and the tests can all read it.
 */

/** The jobs the worker runs when it is on. The scan and Crystal Ball stay in the web process for now. */
export const WORKER_JOBS = ["leaders", "about", "websites", "ownsites", "funding", "investors"] as const;
export type WorkerJob = (typeof WORKER_JOBS)[number];
export const isWorkerJob = (x: unknown): x is WorkerJob => typeof x === "string" && (WORKER_JOBS as readonly string[]).includes(x);

type Env = Record<string, string | undefined>;

/**
 * RN_WORKER=1: the worker process runs WORKER_JOBS, and the web process does not. Only when started by
 * scripts/start.mjs, which gives both processes their key (RN_WORKER_SECRET): RN_WORKER set on a plain `node server.js`
 * reads as off, so the jobs never go unrun for want of a worker.
 */
export const workerOn = (env: Env = process.env): boolean => /^(1|on|true|yes)$/i.test(env.RN_WORKER ?? "") && (env.RN_WORKER_SECRET ?? "").length >= 16;

/** This process: the worker (RN_ROLE=worker, set by scripts/start.mjs only) or the web process (everything else). */
export const role = (env: Env = process.env): "web" | "worker" => (env.RN_ROLE === "worker" ? "worker" : "web");
export const inWorker = (env: Env = process.env): boolean => role(env) === "worker";

/**
 * Whether this process runs `job`: a worker job runs in the worker when RN_WORKER is on, and in the web process when
 * it is off (as before). Every other job (the scan, Crystal Ball, the light timers) runs in the web process only.
 */
export function jobHere(job: string, env: Env = process.env): boolean {
  if (!isWorkerJob(job)) return !inWorker(env);
  if (inWorker(env)) return true;
  return !workerOn(env);
}
