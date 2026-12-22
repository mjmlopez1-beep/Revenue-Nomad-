/**
 * Automatic jobs, server side: run each job's due check (runDueJobs, for the scheduler's timer
 * and page loads), the Automatic jobs card in Pilot metrics (jobsPanel), and the owner's changes
 * to a cadence (setCadence). The due-time rules are in lib/schedule.ts.
 *
 * Each job keeps its own check and its own in-flight guard (maybeScan, maybeRadar, maybeLeaders,
 * maybeFunding, maybeAbout, maybeWebsites): a job that is running is never started twice, and a check with
 * nothing due only reads the state in memory. Counts only here: never a company or a person.
 */
import { loadState, maybeScan, scanRunning, tableInternals as T, type State } from "./table";
import { maybeRadar, radarRunning } from "./radar";
import { fundingRunning, maybeFunding } from "./funding/run";
import { fundingEnabled } from "./funding/types";
import { aboutEnabled, aboutProgress } from "./about/types";
import { leadersEnabled, leadersProgress } from "./leaders/types";
import { runWords, websitesEnabled, websitesProgress } from "./websites/types";
import { ownSitesEnabled, ownSitesProgress, dryRunCount, runWords as ownWords } from "./ownsites/types";
import { investorsEnabled, investorsProgress } from "./investors/types";
import { inWorker, jobHere } from "./worker/role";
import { alone, aloneWhile } from "./db/claims";
import { mirror, workerRunning } from "./worker/status";
import { JOBS, JOB_WORDS, TICK_MS, envOff, jobsRuntime, nextRunAt, settingOf, type JobId, type JobRow, type JobSetting, type JobsPanel } from "./schedule";

const HOUR = 60 * 60 * 1000;
const n0 = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string, many: string) => `${n0(n)} ${n === 1 ? one : many}`;

/**
 * Run every job's due check once. Each check returns at once when its job is off, running, tried
 * lately or not due. `origin` is the app's address for links when RN_PUBLIC_URL isn't set (the
 * scheduler passes the one saved from members' visits). Never throws.
 */
export async function runDueJobs(origin?: string, nowMs = Date.now()): Promise<Record<JobId, boolean>> {
  // The worker (RN_WORKER=1, lib/worker/role.ts) runs its own jobs' checks and nothing else.
  if (inWorker()) {
    const { workerDue } = await import("./worker/beat");
    const w = await workerDue(nowMs);
    return Object.fromEntries(JOBS.map((job) => [job, !!w[job]])) as Record<JobId, boolean>;
  }
  // A server that has just started draws its members' pages first.
  await import("./warm").then((w) => w.afterWarm());
  const checks: Record<JobId, () => Promise<boolean> | boolean> = {
    scan: () => maybeScan(origin, nowMs),
    radar: () => maybeRadar(origin, nowMs),
    leaders: () => (leadersEnabled() ? import("./leaders/run").then((m) => m.maybeLeaders(nowMs)) : false),
    funding: () => maybeFunding(nowMs),
    about: () => (aboutEnabled() ? import("./about/run").then((m) => m.maybeAbout({ nowMs })) : false),
    websites: () => (websitesEnabled() ? import("./websites/run").then((m) => m.maybeWebsites({ nowMs })) : false),
    ownsites: () => (ownSitesEnabled() ? import("./ownsites/run").then((m) => m.maybeOwnSites({ nowMs })) : false),
    investors: () => (investorsEnabled() ? import("./investors/run").then((m) => m.maybeInvestors(nowMs)) : false),
  };
  const out = Object.fromEntries(JOBS.map((job) => [job, false])) as Record<JobId, boolean>;
  // RN_DB_CLAIMS=leases (lib/db/claims.ts): one process looks for due work at a time, and each job runs under its own lease.
  await alone("ticks", () => dueTicks(origin, nowMs));
  await Promise.all(
    JOBS.map(async (job) => {
      try {
        // A job the worker runs (RN_WORKER on) is never started here.
        out[job] = jobHere(job) ? await aloneWhile(`job:${job}`, checks[job], runningNow[job]) : false;
      } catch (e) {
        console.error(`${job} check failed`, e);
        out[job] = false;
      }
    }),
  );
  return out;
}

/** The due work that is no job of its own: each part cheap when nothing is due. Never throws. */
async function dueTicks(origin: string | undefined, nowMs: number): Promise<void> {
  // Not a job of its own: Google access removed 30 days ago means Merlin deletes what it read from it (lib/google expireRevoked).
  await expireGoogle(nowMs);
  // Nor this: a Revenue Nomad answer the member added nothing from goes 30 days after the lookup (lib/rnlink/expire.ts).
  // Nor this: an account closed 30 days ago loses its personal data (lib/account.ts purgeDue). Cheap when nothing is due.
  await import("./rnlink/expire").then((m) => m.expireUnlinked(nowMs)).catch((e) => console.error("Revenue Nomad expiry check failed", e instanceof Error ? e.message : "error"));
  await import("./account").then((m) => m.purgeDue(nowMs)).catch((e) => console.error("account purge check failed", e instanceof Error ? e.message : "error"));
  // Nor this: after a proposal or document went out, the reminders to the signer, the timed alerts and the renewal reminders (lib/close). Cheap when nothing is due.
  await import("./close/server").then((m) => m.closeTick(origin, nowMs)).catch((e) => console.error("proposal follow-ups check failed", e instanceof Error ? e.message : "error"));
  // Nor this: the alerts' watch (lib/notify/events.ts afterWatch): a list's seat, leader, fact and funding triggers, Companies you follow, Someone you know. At most every 15 minutes; cheap when nobody watches.
  await import("./notify/events").then((m) => m.afterWatch(nowMs, origin)).catch((e) => console.error("alerts watch failed", e instanceof Error ? e.message : "error"));
  // Nor this: growing through members (lib/grow.ts): invites joined, the day-5 reminder and day-8 close, the invite queue, the mutual
  // sweep (you already know each other) and the map's bell. Cheap when nobody invited or brought in contacts.
  await import("./grow").then((m) => m.growTick(nowMs, origin)).catch((e) => console.error("grow check failed", e instanceof Error ? e.message : "error"));
  // Nor this: workflows' reminders that are due go to the bell (lib/workflows, RN_WORKFLOWS). Cheap when none are; nothing while off.
  await import("./workflows").then((m) => m.workflowTick(nowMs)).catch((e) => console.error("workflow reminders failed", e instanceof Error ? e.message : "error"));
  // Nor this: My signals (lib/signals, RN_SIGNALS): who entered each member's Act now list sets off their Act now workflows once, and Mondays bring the weekly summary. At most hourly; nothing while off.
  if (process.env.RN_SIGNALS) await import("./signals").then((m) => m.signalsTick(nowMs, origin)).catch((e) => console.error("signals check failed", e instanceof Error ? e.message : "error"));
  // Nor this: "A call ends" (lib/calls, RN_CALL_TRIGGERS): calls that ended in members' call recorders since the last look run their call workflows. Every tick (5 minutes) as the backup; the one-minute look (fastTick below) is what makes a draft ready a few minutes after the call. Nothing while off; cheap when nobody has a call workflow on.
  await import("./calls").then((m) => m.callTick(nowMs, origin)).catch((e) => console.error("call triggers failed", e instanceof Error ? e.message : "error"));
  // Nor this: notes members approved that are due go from their own Gmail (lib/send, RN_SEND): a scheduled follow-up, or one whose own timer was lost to a restart. Cheap when none are; nothing sent while off,
  // but sent records older than 90 days are deleted either way (expireSent).
  await import("./send").then((m) => m.sendTick(nowMs)).catch((e) => console.error("send check failed", e instanceof Error ? e.message : "error"));
  // Not a job of its own either: RN_OWNSITES_DRYRUN=N runs the own-sites reader once, in the background, after the server starts.
  if (dryRunCount() && jobHere("ownsites")) await import("./ownsites/run").then((m) => m.maybeOwnSitesDry()).catch((e) => console.error("ownsites dry run check failed", e instanceof Error ? e.message : "error"));
  // Nor this: a starter emails run (lib/starter, RN_STARTER=1) the server stopped mid-way carries on from its record. Nothing while off.
  // Nor this: department headcount for shortlisted companies (lib/enrich/deptHeadcount.ts, RN_HEADCOUNT=1, at most RN_HEADCOUNT_DAILY lookups a day). Nothing while off.
  if (process.env.RN_HEADCOUNT === "1") await import("./enrich/deptHeadcount").then((m) => m.maybeDeptHeadcount(nowMs)).catch((e) => console.error("headcount check failed", e instanceof Error ? e.name : "error"));
  if (process.env.RN_STARTER === "1") await import("./starter/run").then((m) => m.maybeStarter()).catch((e) => console.error("starter emails check failed", e instanceof Error ? e.name : "error"));
  // Nor this: the notice that the Privacy Policy changes (lib/policy, RN_POLICY_NOTICE): a few members a look, each once. Nothing while off.
  if (process.env.RN_POLICY_NOTICE === "1") await import("./policy/notice").then((m) => m.policyNotice(origin, nowMs)).catch((e) => console.error("policy notice check failed", e instanceof Error ? e.name : "error"));
  // Nor this: keepsakes (lib/keepsakes, RN_KEEPSAKES): the Reputation Index read from linked Revenue Nomad profiles (RN_REPUTATION_SYNC, each at most
  // once a day, one at a time), then every member's shelf worked out at most every 10 minutes and stored. Nothing while off.
  if (process.env.RN_KEEPSAKES) {
    await import("./keepsakes")
      .then(async (m) => {
        void m.reputationTick(nowMs).catch(() => undefined);
        await m.keepsakeTick(nowMs);
      })
      .catch((e) => console.error("keepsakes check failed", e instanceof Error ? e.message : "error"));
  }
}

/** With any member's Google connection on file, delete what a connection whose access was removed 30 days ago read. Never throws. */
async function expireGoogle(nowMs: number): Promise<void> {
  try {
    const s = await loadState();
    if (!s.network || !Object.keys(s.network).length) return;
    await (await import("./google")).expireRevoked(nowMs);
  } catch (e) {
    console.error("Google expiry check failed", e instanceof Error ? e.message : "error");
  }
}

/** The scheduler's look (POST /api/table/jobs from its own timer): run the due checks, with the address saved from members' visits. */
export async function schedulerTick(nowMs = Date.now()): Promise<Record<JobId, boolean>> {
  jobsRuntime.checkedAt = nowMs;
  const s = await loadState();
  return runDueJobs(s.integrations?.origin ?? undefined, nowMs);
}

/**
 * The scheduler's one-minute look (POST /api/table/jobs?fast=1 from its own fast timer, lib/scheduler.ts): only
 * "A call ends" (lib/calls, RN_CALL_TRIGGERS), so a recap is ready a few minutes after the call, not ten. With the
 * switch off it does nothing at all; with it on and nobody with a live call workflow, it reads the state in memory
 * and returns. Each recorder keeps its own pace and backs off when it fails or stays quiet (CALL_PACE). Never throws.
 */
export async function fastTick(nowMs = Date.now()): Promise<{ calls: number }> {
  if (!/^(1|on|true|yes)$/i.test(process.env.RN_CALL_TRIGGERS ?? "")) return { calls: 0 };
  try {
    const s = await loadState();
    return { calls: (await alone("ticks", async () => (await import("./calls")).callTick(nowMs, s.integrations?.origin ?? undefined, { fast: true }))) ?? 0 };
  } catch (e) {
    console.error("call triggers (fast look) failed", e instanceof Error ? e.message : "error");
    return { calls: 0 };
  }
}

/** When each job last started, as its due check reads it (ms, NaN for never). */
function dueFrom(s: State, job: JobId): number {
  switch (job) {
    case "scan":
      return Date.parse(s.scan.lastRunAt ?? "");
    case "radar":
      return Date.parse(s.radar?.lastRunAt ?? "");
    case "leaders":
      return Date.parse(s.leadersDaily?.at ?? "");
    case "funding":
      return Date.parse(s.funding?.lastRunAt ?? "");
    case "about":
      return Date.parse(s.about?.lastRun?.startedAt ?? "");
    case "websites":
      return Date.parse(s.websites?.lastRun?.startedAt ?? "");
    case "ownsites":
      return Date.parse(s.ownSitesJob?.lastRun?.startedAt ?? "");
    case "investors":
      return Date.parse(s.investors?.lastRunAt ?? "");
  }
}

/** The last run, started by the schedule or by hand: when, and how it went in a few words. */
function lastOf(s: State, job: JobId): { at: string | null; note: string | null; failed: boolean } {
  switch (job) {
    case "scan": {
      const at = s.scan.lastRunAt;
      if (!at) return { at: null, note: null, failed: false };
      const src = s.scan.sources;
      const failed = src.filter((x) => x.error).length;
      if (src.length && failed === src.length) return { at, note: "Every job board failed", failed: true };
      const kept = src.reduce((n, x) => n + (x.matched || 0), 0);
      return { at, note: `${plural(kept, "role", "roles")} from ${plural(src.length, "job board", "job boards")}${failed ? `, ${n0(failed)} failed` : ""}`, failed: false };
    }
    case "radar": {
      const at = s.radar?.lastRunAt ?? null;
      if (!at) return { at: null, note: null, failed: false };
      const sent = Object.values(s.radar?.members ?? {}).filter((m) => m.lastAt === at).length;
      return { at, note: `Sent to ${plural(sent, "member", "members")}`, failed: false };
    }
    case "leaders": {
      const r = s.leadersRun;
      if (!r) return { at: s.leadersDaily?.at ?? null, note: null, failed: false };
      if (!r.endedAt && !leadersProgress.running) return { at: r.startedAt, note: `Stopped before the end, ${n0(r.done)} of ${n0(r.total)} read`, failed: true };
      return { at: r.startedAt, note: `${plural(r.read, "company", "companies")} read`, failed: false };
    }
    case "funding": {
      const f = s.funding;
      if (!f?.lastRunAt) return { at: null, note: null, failed: false };
      if (f.last?.error) return { at: f.lastRunAt, note: `Stopped: ${f.last.error}`, failed: true };
      return { at: f.lastRunAt, note: f.last ? `${plural(f.last.filings, "filing", "filings")} read, ${n0(f.last.matched)} matched` : null, failed: false };
    }
    case "about": {
      const r = s.about?.lastRun;
      if (!r) return { at: null, note: null, failed: false };
      if (!r.endedAt && !aboutProgress.running) return { at: r.startedAt, note: `Stopped before the end, ${n0(r.done)} of ${n0(r.total)} read`, failed: true };
      return { at: r.startedAt, note: `${plural(r.done, "company", "companies")} read, ${n0(r.filled)} filled`, failed: false };
    }
    case "websites": {
      const r = s.websites?.lastRun;
      if (!r) return { at: null, note: null, failed: false };
      if (!r.endedAt && !websitesProgress.running) return { at: r.startedAt, note: `Stopped before the end, ${n0(r.done)} of ${n0(r.total)} read`, failed: true };
      return { at: r.startedAt, note: runWords(r), failed: false };
    }
    case "ownsites": {
      const r = s.ownSitesJob?.lastRun;
      if (!r) return { at: null, note: null, failed: false };
      if (!r.endedAt && !ownSitesProgress.running) return { at: r.startedAt, note: `Stopped before the end, ${n0(r.tried)} of ${n0(r.total)} read`, failed: true };
      return { at: r.startedAt, note: ownWords(r), failed: false };
    }
    case "investors": {
      const at = s.investors?.lastRunAt ?? null;
      const x = s.investors?.last;
      if (!at) return { at: null, note: null, failed: false };
      return { at, note: x ? `${plural(x.read, "firm", "firms")} read, ${plural(x.found, "new company", "new companies")}${x.failed ? `, ${n0(x.failed)} failed` : ""}` : null, failed: false };
    }
  }
}

const runningNow: Record<JobId, () => boolean> = {
  scan: scanRunning,
  radar: radarRunning,
  leaders: () => leadersProgress.running,
  // With the worker on, the worker's (its progress is copied here on each beat, lib/worker/status.ts).
  funding: () => fundingRunning() || workerRunning("funding"),
  about: () => aboutProgress.running,
  websites: () => websitesProgress.running,
  ownsites: () => ownSitesProgress.running,
  investors: () => investorsProgress.running,
};

/** Whether "Run now" can start the job on this server (the scan and Crystal Ball always can; the rest need their switch). */
const canRun: Record<JobId, () => string | null> = {
  scan: () => null,
  radar: () => null,
  leaders: () => (leadersEnabled() ? null : "Set RN_LEADERS=1 in Railway first."),
  funding: () => (fundingEnabled() ? null : "Set RN_FUNDING=1 in Railway first."),
  about: () => (aboutEnabled() ? null : "Set RN_ABOUT=1 in Railway first."),
  websites: () => (websitesEnabled() ? null : "Set RN_WEBSITES=1 in Railway first. Dry run works now: it writes nothing."),
  ownsites: () => (ownSitesEnabled() ? null : "Set RN_OWNSITES=1 in Railway first. Dry run works now: what it finds stays unusable."),
  investors: () => (investorsEnabled() ? null : "Set RN_INVESTORS=1 in Railway first."),
};

/** The website finder's last dry run, in this process: its counts, or how far it has got. */
function dryNote(): string | null {
  const live = websitesProgress.running && websitesProgress.run?.dry ? websitesProgress.run : null;
  if (live) return `Dry run going: ${n0(live.done)} of ${n0(live.total)} read, ${n0(live.found)} found so far`;
  const d = websitesProgress.dry?.run;
  if (!d) return null;
  const hit = d.done ? Math.round((100 * d.found) / d.done) : 0;
  return `Dry run ${d.startedAt.slice(0, 10)}: ${runWords(d)} (${hit}% found). Nothing was saved.`;
}

/** The own-sites reader's last dry run (counts only), or how far one going now has got. */
function ownDryNote(s: State): string | null {
  const live = ownSitesProgress.running && ownSitesProgress.run?.dry ? ownSitesProgress.run : null;
  if (live) return `Dry run going: ${ownWords(live)}`;
  const d = s.ownSitesJob?.lastDry;
  if (!d) return null;
  return `Dry run ${d.startedAt.slice(0, 10)}: ${ownWords(d)}. Nothing was made usable.`;
}

/** One row of the Automatic jobs card. Pure apart from the env switches and what is running in this process. */
export function jobRow(s: State, job: JobId, nowMs: number): JobRow {
  const st = settingOf(s.schedule, job);
  const off = envOff(job);
  const running = runningNow[job]();
  const last = lastOf(s, job);
  const from = dueFrom(s, job);
  let next = off || running ? null : nextRunAt(st, from, nowMs);
  // A run that failed is tried again after 6 hours (the scan when every board failed, the funding run on an error).
  if (next !== null && last.failed && (job === "scan" || job === "funding")) {
    const again = Math.max(nowMs, from + 6 * HOUR);
    if (job === "scan" || new Date(again).getUTCHours() >= st.hourUtc) next = Math.min(next, again);
  }
  const cant = canRun[job]();
  return {
    id: job,
    ...JOB_WORDS[job],
    every: st.every,
    hourUtc: st.hourUtc,
    off,
    running,
    canRun: !cant && !running,
    ...(cant ? { cantRun: cant } : {}),
    lastAt: last.at,
    lastNote: last.note,
    lastFailed: last.failed,
    nextAt: next === null ? null : new Date(next).toISOString(),
    ...(job === "websites" ? { canDry: !running, dryNote: dryNote() } : {}),
    ...(job === "ownsites" ? { canDry: !running, dryNote: ownDryNote(s) } : {}),
  };
}

/** The Automatic jobs card. */
export async function jobsPanel(nowMs = Date.now()): Promise<JobsPanel> {
  // The worker's runs as its last beat said (nothing running once its beat is lost).
  mirror(nowMs);
  const s = await loadState();
  return {
    jobs: JOBS.map((job) => jobRow(s, job, nowMs)),
    timer: { on: jobsRuntime.started, checkedAt: jobsRuntime.checkedAt ? new Date(jobsRuntime.checkedAt).toISOString() : null, everyMin: Math.round(TICK_MS / 60_000) },
  };
}

/**
 * The owner's change to a job's cadence, checked by the caller (lib/schedule.ts parseSetting, admins only).
 * A job its env switch keeps off can't be scheduled: the answer says which switch.
 */
export async function setCadence(job: JobId, setting: JobSetting): Promise<{ ok: true; row: JobRow } | { ok: false; error: string }> {
  const off = envOff(job);
  if (off) return { ok: false, error: `${JOB_WORDS[job].name} is ${off[0].toLowerCase()}${off.slice(1)}.` };
  await T.mutate((d) => {
    d.schedule = { ...(d.schedule ?? {}), [job]: { every: setting.every, hourUtc: setting.hourUtc } };
  });
  return { ok: true, row: jobRow(await loadState(), job, Date.now()) };
}
