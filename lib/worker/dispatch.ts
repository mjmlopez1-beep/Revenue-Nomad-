/**
 * Starting a worker job now ("Run now" in Pilot metrics, a new member's clients read at set-up, the About read after
 * the weekly scan): in this process when it runs the job (lib/worker/role.ts jobHere), else asked of the worker.
 * With RN_WORKER off every job runs here, as before. With it on, a job of the worker's never runs here: while the worker
 * isn't answering, one that nobody is waiting for (`wait`) is kept and asked again until it is back.
 */
import { jobHere, type WorkerJob } from "./role";
import { callWorker } from "./remote";
import { named } from "../slow";

/** The companies one ask names: readClientsNow (lib/about/run.ts) reads that many of them. */
const CLIENTS_AT_ONCE = 10;

export interface StartOpts {
  /** leaders: "next" (the next 200) or "all". */
  scope?: "next" | "all";
  limit?: number;
  /** websites and ownsites: a dry run. */
  dry?: boolean;
  /** funding: the 3-year history. */
  backfill?: boolean;
  /** about: the read a scan starts, the companies it brought in first (lib/about/afterScan.ts). */
  afterScan?: true;
  /** about: only these companies (a new member's clients), when due. */
  companyIds?: string[];
}

/** What the worker hasn't been asked yet, in memory only: the jobs' own turns read the same companies later. */
const g = globalThis as { __merlinWorkerAsks?: { asks: { job: WorkerJob; o: StartOpts }[]; timer: ReturnType<typeof setTimeout> | null } };
const kept = (g.__merlinWorkerAsks ??= { asks: [], timer: null });
const ASK_AGAIN_MS = () => Number(process.env.RN_WORKER_ASK_MS) || 15_000;
/** How many asks wait for the worker. */
export const waiting = (): number => kept.asks.length;

/** Keep it for the worker: the clients of members who finish set-up meanwhile go together, each company once. */
function keepFor(job: WorkerJob, o: StartOpts): void {
  const same = kept.asks.find((x) => x.job === job && !x.o.companyIds === !o.companyIds);
  if (!same) kept.asks.push({ job, o });
  else if (same.o.companyIds) same.o.companyIds = [...new Set([...same.o.companyIds, ...o.companyIds!])];
  askLater();
}
function askLater(): void {
  if (kept.timer || !kept.asks.length) return;
  kept.timer = setTimeout(async () => {
    // In the order they came; the first that doesn't get through keeps the rest waiting.
    while (kept.asks.length) {
      const ask = kept.asks[0];
      const ids = ask.o.companyIds?.slice(0, CLIENTS_AT_ONCE);
      if (!(await callWorker("run", { job: ask.job, opts: ids ? { ...ask.o, companyIds: ids } : ask.o }))?.ok) break;
      if (ids) ask.o.companyIds = ask.o.companyIds!.filter((id) => !ids.includes(id));
      if (!ask.o.companyIds?.length) kept.asks.shift();
    }
    kept.timer = null;
    askLater();
  }, ASK_AGAIN_MS());
  kept.timer.unref?.();
}

/** Start the job in this process, in the background. Never throws: a failure is logged. */
export function startHere(job: WorkerJob, o: StartOpts = {}): void {
  const fail = (e: unknown) => console.error(`${job} run failed`, e instanceof Error ? e.message : "error");
  switch (job) {
    case "about":
      if (o.companyIds) void import("../about/run").then((m) => m.readClientsNow(o.companyIds!)).catch(fail);
      else if (o.afterScan) void import("../about/afterScan").then((m) => m.readAfterScan(o.limit ?? 0)).catch(fail);
      else void import("../about/run").then((m) => m.runAbout(o.limit !== undefined ? { limit: o.limit } : {})).catch(fail);
      return;
    case "leaders":
      void import("../leaders/run").then((m) => m.runLeaders({ scope: o.scope === "all" ? "all" : "next", ...(o.limit !== undefined ? { limit: o.limit } : {}) })).catch(fail);
      return;
    case "funding":
      void import("../funding/run").then((m): Promise<unknown> => (o.backfill ? m.runBackfill() : m.runFunding())).catch(fail);
      return;
    case "websites":
      void import("../websites/run").then((m) => m.runWebsites({ dry: !!o.dry })).catch(fail);
      return;
    case "ownsites":
      void import("../ownsites/run").then((m) => m.runOwnSites({ dry: !!o.dry, ...(o.limit !== undefined ? { limit: o.limit } : {}) })).catch(fail);
      return;
  }
}

/** Start the job where it runs. When the worker should run it and can't be reached: kept until it can (`wait`), else `error`. */
export async function startJob(job: WorkerJob, { wait, ...o }: StartOpts & { wait?: boolean } = {}): Promise<{ ok: true; where: "web" | "worker" } | { ok: false; error: string }> {
  if (jobHere(job)) {
    named(`job ${job}`, () => startHere(job, o));
    return { ok: true, where: "web" };
  }
  const r = await callWorker("run", { job, opts: o });
  if (!r?.ok && wait) {
    keepFor(job, o);
    return { ok: true, where: "worker" };
  }
  if (!r?.ok) return { ok: false, error: "The background worker isn't answering. It restarts on its own; try again in a minute." };
  return { ok: true, where: "worker" };
}
