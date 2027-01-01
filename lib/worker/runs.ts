/**
 * Every background job run recorded (owner, Dec 18, 2026, for Data operations): when it started and ended, items done
 * and failed, pages fetched and paid calls with their price. Counts only, never a company or a person.
 *
 * recordedRun(job, fn, sum) wraps one run: a record is saved when it starts, every RECORD_EVERY_MS while it goes, and
 * when it ends. Pages and paid calls are counted where they happen (lib/worker/meter.ts) inside the run's own context.
 * Records are saved by the web process (viaWeb), whichever process ran the job. A save is an upsert by run id, so a
 * record saved twice is the same record, and each run's dollars sit under its own id in the month (SpendState), so a
 * paid call is never counted twice.
 *
 * The spend brakes (lib/worker/spend.ts) read the month from here: what the state holds for every other run, plus
 * this run's own meter as it stands.
 */
import { randomBytes } from "node:crypto";
import { loadState, tableInternals as T, type State } from "../table";
import { currentMeter, emptyMeter, withMeter, type RunMeter } from "./meter";
import { viaWeb } from "./remote";
import { role } from "./role";
import { JOB_RUNS_KEPT, SPEND_MONTHS_KEPT, monthPaid, type JobRunRecord } from "./runTypes";
import { BRAKE_AT, brakeOf, monthOf, paidAllowed, spendConfig, type BrakeLevel, type SpendPriority } from "./spend";

/** How often a run's record is saved while it goes. */
const RECORD_EVERY_MS = 60_000;

/** Store a run's record (insert or replace by id), and its dollars under the month it started in. */
function saveJobRunHere(rec: JobRunRecord): Promise<void> {
  return T.mutate((s) => {
    const runs = (s.jobRuns ??= []);
    const at = runs.findIndex((r) => r.id === rec.id);
    if (at >= 0) runs[at] = { ...rec };
    else {
      runs.push({ ...rec });
      if (runs.length > JOB_RUNS_KEPT) runs.splice(0, runs.length - JOB_RUNS_KEPT);
    }
    // A run that counted money and then turned out to cost nothing (a batch never taken in, lib/sells2) is put right too.
    if (rec.paidUsd > 0 || s.spend?.months[monthOf(Date.parse(rec.startedAt) || Date.now())]?.runs[rec.id]) {
      const sp = (s.spend ??= { months: {} });
      const month = monthOf(Date.parse(rec.startedAt) || Date.now());
      const m = (sp.months[month] ??= { runs: {} });
      m.runs[rec.id] = rec.paidUsd;
      const keys = Object.keys(sp.months).sort();
      for (const k of keys.slice(0, Math.max(0, keys.length - SPEND_MONTHS_KEPT))) delete sp.months[k];
      const b = brakeOf(monthPaid(m), spendConfig());
      if (b.share >= BRAKE_AT.flag && !m.flaggedAt) {
        m.flaggedAt = new Date().toISOString();
        console.warn(`SPEND: ${Math.round(b.share * 100)}% of this month's $${spendConfig().budgetUsd} infrastructure budget is used ($${b.usedUsd.toFixed(2)}). Paid enrichment slows at 85% and stops at 100%.`);
      }
    }
  });
}
export const saveJobRun = viaWeb("saveJobRun", saveJobRunHere);

const meterInto = (rec: JobRunRecord, m: RunMeter) => {
  rec.pages = m.pages;
  rec.paidCalls = m.paidCalls;
  rec.paidCredits = m.paidCredits;
  rec.paidUsd = Math.round(m.paidUsd * 1e6) / 1e6;
  if (m.tiers) rec.tiers = { ...m.tiers };
};

/** What a run came to, for its record. */
export interface RunSum {
  done: number;
  failed: number;
  read?: number;
  got?: number;
  stopped?: string;
}

/**
 * Record a run that has ended, in one save: for the jobs that have no record as they go (the scan, Crystal Ball, the
 * portfolio reader). Never throws.
 */
export async function noteJobRun(job: string, startedAt: string, sum: RunSum): Promise<void> {
  const rec: JobRunRecord = { id: `${job}-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`, job, where: role(), startedAt, endedAt: new Date().toISOString(), pages: 0, paidCalls: 0, paidCredits: 0, paidUsd: 0, ...sum };
  await saveJobRun(rec).catch((e) => console.error(`${job}: the run's record was not saved`, e instanceof Error ? e.message : "error"));
}

/**
 * Run `fn` as one recorded run of `job`. The record never stops the run: a save that fails is logged and the run goes
 * on. Returns what `fn` returns.
 */
export async function recordedRun<T>(job: string, fn: () => Promise<T>, sum: (r: T) => RunSum, live?: () => RunSum, o: { keep?: boolean } = {}): Promise<T> {
  // A run that must write nothing (a dry run) is counted, never saved.
  if (o.keep === false) return withMeter(emptyMeter(), fn);
  const id = `${job}-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
  const meter = { ...emptyMeter(), runId: id };
  const rec: JobRunRecord = { id, job, where: role(), startedAt: new Date().toISOString(), endedAt: null, done: 0, failed: 0, pages: 0, paidCalls: 0, paidCredits: 0, paidUsd: 0 };
  // One save at a time, in order, so a later save never lands before an earlier one.
  let chain: Promise<void> = Promise.resolve();
  const save = () => {
    const snap = { ...rec, ...(rec.tiers ? { tiers: { ...rec.tiers } } : {}) };
    chain = chain.then(() => saveJobRun(snap)).catch((e) => console.error(`${job}: the run's record was not saved`, e instanceof Error ? e.message : "error"));
    return chain;
  };
  void save();
  const timer = setInterval(() => {
    meterInto(rec, meter);
    if (live) Object.assign(rec, live());
    void save();
  }, RECORD_EVERY_MS);
  timer.unref?.();
  try {
    const out = await withMeter(meter, fn);
    Object.assign(rec, sum(out));
    return out;
  } catch (e) {
    rec.stopped = `error: ${e instanceof Error ? e.message.slice(0, 80) : "error"}`;
    throw e;
  } finally {
    clearInterval(timer);
    rec.endedAt = new Date().toISOString();
    meterInto(rec, meter);
    await save();
  }
}

/* ---------- reading: Data operations and the brakes ---------- */

/** The month's spend and brake: every run's dollars in the state, with this run's own meter as it stands now. */
export function spendOf(s: State, nowMs = Date.now(), meter: RunMeter | null = currentMeter()): { month: string; paidUsd: number; usedUsd: number; share: number; level: BrakeLevel; budgetUsd: number; baseUsd: number } {
  const cfg = spendConfig();
  const month = monthOf(nowMs);
  const m = s.spend?.months[month];
  let paid = monthPaid(m);
  if (meter?.runId && meter.paidUsd > 0) paid += meter.paidUsd - (m?.runs[meter.runId] ?? 0);
  const b = brakeOf(paid, cfg);
  return { month, paidUsd: Math.round(paid * 100) / 100, usedUsd: Math.round(b.usedUsd * 100) / 100, share: b.share, level: b.level, budgetUsd: cfg.budgetUsd, baseUsd: cfg.baseUsd };
}

/** Whether a paid call of this priority may go now (lib/worker/spend.ts). */
export async function paidOk(priority: SpendPriority, nowMs = Date.now()): Promise<boolean> {
  const s = await loadState();
  return paidAllowed(priority, spendOf(s, nowMs).level);
}

/** Items done today (UTC) by every run of `job` (a daily cap counts them all). */
export function doneToday(s: State, job: string, nowMs = Date.now()): number {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  return (s.jobRuns ?? []).filter((r) => r.job === job && r.startedAt.slice(0, 10) === day).reduce((n, r) => n + r.done, 0);
}

/** Data operations (admins): the newest runs first, the month's spend and brake. Counts only. */
export async function dataOps(limit = 100, nowMs = Date.now()) {
  const s = await loadState();
  const runs = [...(s.jobRuns ?? [])].reverse().slice(0, limit);
  return { runs, spend: spendOf(s, nowMs, null) };
}
