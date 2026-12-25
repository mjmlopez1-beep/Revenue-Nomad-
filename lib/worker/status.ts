/**
 * The worker as the web process sees it: its last beat (every BEAT_MS, lib/worker/beat.ts), and the jobs it has
 * running. The web process copies each beat's progress into its own progress records, so Pilot metrics' Automatic
 * jobs and every "Already running" answer read the same with the worker on as with it off. In memory only.
 */
import { aboutProgress, type AboutRunSummary } from "../about/types";
import { leadersProgress, type LeadersRunSummary } from "../leaders/types";
import { websitesProgress, type WebsitesProgress } from "../websites/types";
import { ownSitesProgress, type OwnRunSummary } from "../ownsites/types";
import { isWorkerJob, workerOn, inWorker, type WorkerJob } from "./role";
import type { RunMeter } from "./meter";

export const BEAT_MS = 10_000;
/** No beat for this long: the worker is down (scripts/start.mjs starts it again). */
export const BEAT_LOST_MS = 45_000;

export interface WorkerBeat {
  pid: number;
  startedAt: string;
  at: string;
  running: Record<WorkerJob, boolean>;
  progress: {
    about: { running: boolean; run: AboutRunSummary | null };
    leaders: { running: boolean; run: LeadersRunSummary | null };
    websites: WebsitesProgress;
    ownsites: { running: boolean; run: OwnRunSummary | null };
    fundingBackfill: boolean;
  };
  /** Calls waiting in the outbox. */
  outbox: number;
  /** Everything the worker counted since it started. */
  meter: RunMeter;
  rssMb: number;
}

const g = globalThis as { __merlinWorkerBeat?: { beat: WorkerBeat | null; atMs: number } };
const held = (g.__merlinWorkerBeat ??= { beat: null, atMs: 0 });

export const workerAlive = (nowMs = Date.now()) => !!held.beat && nowMs - held.atMs < BEAT_LOST_MS;

/** A beat from the worker (POST /api/internal/worker, op "workerBeat"). */
export async function noteBeat(b: WorkerBeat): Promise<void> {
  held.beat = b;
  held.atMs = Date.now();
  mirror();
}

/** The web process's progress records read as the worker's (nothing running once its beat is lost). */
export function mirror(nowMs = Date.now()): void {
  if (inWorker() || !workerOn()) return;
  const alive = workerAlive(nowMs);
  const p = held.beat?.progress;
  Object.assign(aboutProgress, alive && p ? p.about : { running: false });
  Object.assign(leadersProgress, alive && p ? p.leaders : { running: false });
  Object.assign(websitesProgress, alive && p ? p.websites : { running: false });
  Object.assign(ownSitesProgress, alive && p ? p.ownsites : { running: false });
}

/** Whether the worker runs this job now (false with the worker off or its beat lost). */
export function workerRunning(job: string, nowMs = Date.now()): boolean {
  if (inWorker() || !workerOn() || !isWorkerJob(job) || !workerAlive(nowMs)) return false;
  return !!held.beat?.running[job];
}

/** For Data operations: the worker's last beat, and whether it is up. */
export function workerStatus(nowMs = Date.now()) {
  if (!workerOn()) return { on: false as const };
  const b = held.beat;
  return {
    on: true as const,
    alive: workerAlive(nowMs),
    lastBeatAt: b?.at ?? null,
    pid: b?.pid ?? null,
    startedAt: b?.startedAt ?? null,
    running: b ? (Object.keys(b.running) as WorkerJob[]).filter((k) => b.running[k]) : [],
    outbox: b?.outbox ?? 0,
    pages: b?.meter.pages ?? 0,
    paidCalls: b?.meter.paidCalls ?? 0,
    rssMb: b?.rssMb ?? null,
  };
}
