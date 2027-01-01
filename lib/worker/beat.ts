/**
 * The worker's side (RN_ROLE=worker): its due check, which runs only the worker jobs (lib/worker/role.ts), its beat
 * to the web process, and what the web process asks of it (POST /api/internal/worker, kind "cmd").
 */
import { promises as fs } from "node:fs";
import { aboutProgress } from "../about/types";
import { leadersProgress } from "../leaders/types";
import { websitesProgress } from "../websites/types";
import { ownSitesProgress } from "../ownsites/types";
import { fundingProgress } from "../funding/types";
import { meterTotals } from "./meter";
import { callWeb, outboxDir, replayOutbox } from "./remote";
import { WORKER_JOBS, isWorkerJob, type WorkerJob } from "./role";
import { startHere, type StartOpts } from "./dispatch";
import type { WorkerBeat } from "./status";

const startedAt = new Date().toISOString();
const g = globalThis as { __merlinWorkerSide?: { beatTimer: ReturnType<typeof setInterval> | null; replayed: boolean } };
const side = (g.__merlinWorkerSide ??= { beatTimer: null, replayed: false });

async function fundingRunning(): Promise<boolean> {
  return (await import("../funding/run")).fundingRunning();
}

/** What the worker has running now, and how far each run has got. */
export async function beatNow(): Promise<WorkerBeat> {
  const running: Record<WorkerJob, boolean> = {
    about: aboutProgress.running,
    leaders: leadersProgress.running,
    websites: websitesProgress.running,
    ownsites: ownSitesProgress.running,
    funding: await fundingRunning(),
  };
  const outbox = (await fs.readdir(outboxDir()).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).length;
  return {
    pid: process.pid,
    startedAt,
    at: new Date().toISOString(),
    running,
    progress: {
      about: { running: aboutProgress.running, run: aboutProgress.run },
      leaders: { running: leadersProgress.running, run: leadersProgress.run },
      websites: { ...websitesProgress },
      ownsites: { running: ownSitesProgress.running, run: ownSitesProgress.run },
      fundingBackfill: fundingProgress.backfill,
    },
    outbox,
    meter: { ...meterTotals },
    rssMb: Math.round(process.memoryUsage().rss / 1e6),
  };
}

/** Send one beat (never kept in the outbox: the next one says the same, newer). */
export async function sendBeat(): Promise<boolean> {
  try {
    await callWeb("workerBeat", [await beatNow()], { durable: false, tries: 1 });
    return true;
  } catch {
    return false;
  }
}

/** Beat every BEAT_MS, from the worker's first due check on. */
export function startBeats(everyMs: number): void {
  if (side.beatTimer) return;
  side.beatTimer = setInterval(() => void sendBeat(), everyMs);
  side.beatTimer.unref?.();
  void sendBeat();
}

/**
 * The worker's due check (its scheduler's tick, lib/jobs.ts runDueJobs in the worker): first whatever an earlier
 * worker left in the outbox, once, then each worker job's own due check. Every other job is the web process's.
 */
export async function workerDue(nowMs: number): Promise<Record<string, boolean>> {
  if (!side.replayed) {
    const n = await replayOutbox().catch(() => 0);
    // Kept trying on the next tick when the web process could not take them yet.
    const left = (await fs.readdir(outboxDir()).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).length;
    if (!left) side.replayed = true;
    if (n) console.log(`worker: ${n} call${n === 1 ? "" : "s"} left in the outbox sent to the web process`);
  }
  const { BEAT_MS } = await import("./status");
  startBeats(BEAT_MS);
  // The second reader (RN_SELLS2=1) reads websites, so with a worker on it works here.
  if (process.env.RN_SELLS2 || process.env.RN_SELLS2_TEST) (await import("../sells2/run")).sells2Tick(nowMs);
  // Companies' own news pages (RN_NEWS): websites too, so read here with a worker on.
  if (process.env.RN_NEWS) await (await import("../news/run")).newsTick(nowMs);
  const checks: Record<WorkerJob, () => Promise<boolean>> = {
    leaders: async () => {
      const { leadersEnabled } = await import("../leaders/types");
      return leadersEnabled() ? (await import("../leaders/run")).maybeLeaders(nowMs) : false;
    },
    about: async () => {
      const { aboutEnabled } = await import("../about/types");
      return aboutEnabled() ? (await import("../about/run")).maybeAbout({ nowMs }) : false;
    },
    websites: async () => {
      const { websitesEnabled } = await import("../websites/types");
      return websitesEnabled() ? (await import("../websites/run")).maybeWebsites({ nowMs }) : false;
    },
    ownsites: async () => {
      const t = await import("../ownsites/types");
      const run = await import("../ownsites/run");
      // The start-up dry run (RN_OWNSITES_DRYRUN) is the worker's too.
      if (t.dryRunCount()) await run.maybeOwnSitesDry().catch((e) => console.error("ownsites dry run check failed", e instanceof Error ? e.message : "error"));
      return t.ownSitesEnabled() ? run.maybeOwnSites({ nowMs }) : false;
    },
    funding: async () => (await import("../funding/run")).maybeFunding(nowMs),
  };
  const out: Record<string, boolean> = {};
  await Promise.all(
    WORKER_JOBS.map(async (job) => {
      try {
        out[job] = await checks[job]();
      } catch (e) {
        console.error(`${job} check failed`, e instanceof Error ? e.message : "error");
        out[job] = false;
      }
    }),
  );
  return out;
}

/** What the web process asks the worker: "run" a job now, or its "beat" now. */
export async function workerCommand(body: { cmd?: unknown; job?: unknown; opts?: unknown }): Promise<Record<string, unknown>> {
  if (body.cmd === "run" && isWorkerJob(body.job)) {
    const o = (body.opts && typeof body.opts === "object" ? body.opts : {}) as StartOpts;
    startHere(body.job, o);
    // The web process hears of it at once, not at the next beat.
    setTimeout(() => void sendBeat(), 250).unref?.();
    return { ok: true };
  }
  if (body.cmd === "beat") return { ok: true, beat: await beatNow() };
  return { ok: false, error: "unknown command" };
}
