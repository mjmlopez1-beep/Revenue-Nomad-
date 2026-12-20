/**
 * Starting a worker job now ("Run now" in Pilot metrics, a new member's clients read at set-up, the About read after
 * the weekly scan): in this process when it runs the job (lib/worker/role.ts jobHere), else asked of the worker.
 * With RN_WORKER off every job runs here, as before.
 */
import { jobHere, type WorkerJob } from "./role";
import { callWorker } from "./remote";

export interface StartOpts {
  /** leaders: "next" (the next 200) or "all". */
  scope?: "next" | "all";
  limit?: number;
  /** websites and ownsites: a dry run. */
  dry?: boolean;
  /** funding: the 3-year history. */
  backfill?: boolean;
  /** about: only these companies (a new member's clients), when due. */
  companyIds?: string[];
}

/** Start the job in this process, in the background. Never throws: a failure is logged. */
export function startHere(job: WorkerJob, o: StartOpts = {}): void {
  const fail = (e: unknown) => console.error(`${job} run failed`, e instanceof Error ? e.message : "error");
  switch (job) {
    case "about":
      if (o.companyIds) void import("../about/run").then((m) => m.readClientsNow(o.companyIds!)).catch(fail);
      else void import("../about/run").then((m) => m.runAbout(o.limit !== undefined ? { limit: o.limit } : {})).catch(fail);
      return;
    case "leaders":
      void import("../leaders/run").then((m) => m.runLeaders({ scope: o.scope === "all" ? "all" : "next", ...(o.limit !== undefined ? { limit: o.limit } : {}) })).catch(fail);
      return;
    case "investors":
      void import("../investors/run").then(m => m.runInvestors()).catch(fail);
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

/** Start the job where it runs. `error` when the worker should run it and can't be reached. */
export async function startJob(job: WorkerJob, o: StartOpts = {}): Promise<{ ok: true; where: "web" | "worker" } | { ok: false; error: string }> {
  if (jobHere(job)) {
    startHere(job, o);
    return { ok: true, where: "web" };
  }
  const r = await callWorker("run", { job, opts: o });
  if (!r?.ok) return { ok: false, error: "The background worker isn't answering. It restarts on its own; try again in a minute." };
  return { ok: true, where: "worker" };
}
