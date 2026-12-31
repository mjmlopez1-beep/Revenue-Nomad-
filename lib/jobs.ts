/**
 * Automatic jobs, server side: run each job's due check (runDueJobs, for the scheduler's timer
 * and page loads), the Automatic jobs card in Pilot metrics (jobsPanel), and the owner's changes
 * to a cadence (setCadence). The due-time rules are in lib/schedule.ts.
 *
 * Each job keeps its own check and its own in-flight guard (maybeScan, maybeRadar, maybeLeaders,
 * maybeFunding, maybeAbout, maybeWebsites): a job that is running is never started twice, and a check with
 * nothing due only reads the state in memory. Counts only here: never a company or a person.
 */
import { loadSeed, loadState, maybeScan, scanRunning, tableInternals as T, type State } from "./table";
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
import { outcomeOf, type RunFacts, type RunSaid } from "./jobOutcome";
import { named } from "./slow";
import { JOBS, JOB_WORDS, TICK_MS, envOff, jobsRuntime, nextRunAt, settingOf, type JobId, type JobRow, type JobSetting, type JobsPanel } from "./schedule";

const HOUR = 60 * 60 * 1000;
const n0 = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string, many: string) => `${n0(n)} ${n === 1 ? one : many}`;

/**
 * Run every job's due check once. Each check returns at once when its job is off, running, tried
 * lately or not due. `origin` is the app's address for links when RN_PUBLIC_URL isn't set (the
 * scheduler passes the one saved from members' visits). Never throws.
 */
export function runDueJobs(origin?: string, nowMs = Date.now()): Promise<Record<JobId, boolean>> {
  // One look at a time: the timer's, and each page's own, join the one under way. One stuck past LOOK_MAX_MS holds nothing up.
  const had = jobsRuntime.look;
  if (had && Date.now() - had.since < LOOK_MAX_MS) return had.run;
  const look: NonNullable<typeof had> = { since: Date.now(), on: "start", run: Promise.resolve({} as Record<JobId, boolean>) };
  jobsRuntime.look = look;
  look.run = lookOnce((x) => (look.on = x), origin, nowMs).finally(() => {
    if (jobsRuntime.look === look) jobsRuntime.look = null;
  });
  return look.run;
}
const LOOK_MAX_MS = 10 * 60_000;
/** After a release, members' pages read the last one's Crystal Ball for a moment (lib/radar/signals.ts putPasses). No email, workflow or stored day does. */
const thisRelease = async (nowMs: number) => (await import("./radar/signals")).pastStandIn(await loadSeed(), await loadState(), nowMs);

async function lookOnce(on: (x: string) => void, origin: string | undefined, nowMs: number): Promise<Record<JobId, boolean>> {
  // The worker (RN_WORKER=1, lib/worker/role.ts) runs its own jobs' checks and nothing else.
  if (inWorker()) {
    const { workerDue } = await import("./worker/beat");
    const w = await workerDue(nowMs);
    return Object.fromEntries(JOBS.map((job) => [job, !!w[job]])) as Record<JobId, boolean>;
  }
  // A server that has just started draws its members' pages first.
  await import("./warm").then((w) => w.afterWarm());
  await thisRelease(nowMs);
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
  on("jobs");
  await Promise.all(
    JOBS.map(async (job) => {
      try {
        // A job the worker runs (RN_WORKER on) is never started here.
        out[job] = jobHere(job) ? await aloneWhile(`job:${job}`, () => named(`job ${job}`, checks[job]), runningNow[job]) : false;
      } catch (e) {
        console.error(`${job} check failed`, e);
        out[job] = false;
      }
    }),
  );
  return out;
}

/** How long the look waits for one part of the due work. */
const PART_MAX_MS = 5 * 60_000;
/**
 * One part of the due work, by name: what fails is said and the rest goes on. One that has not settled after `maxMs` is said too,
 * and the look goes on without it, so a hung wait never holds the look or its lease ("ticks"). The part itself keeps its own guard
 * (growTick's `ticking`, keepsakeTick's `running`): it is never run twice at once.
 */
export async function part(name: string, f: () => Promise<unknown>, maxMs = PART_MAX_MS): Promise<void> {
  if (jobsRuntime.look) jobsRuntime.look.on = name;
  let h: ReturnType<typeof setTimeout> | undefined;
  const run = named(name, f).catch((e) => console.error(`${name} check failed`, e instanceof Error ? e.message : "error"));
  const late = new Promise<void>((ok) => {
    h = setTimeout(() => (console.error(`jobs: ${name} is still going after ${Math.round(maxMs / 1000)} s, the look goes on without it`), ok()), maxMs);
  });
  await Promise.race([run, late]).finally(() => clearTimeout(h));
}

/** The due work that is no job of its own: each part cheap when nothing is due. Never throws. */
async function dueTicks(origin: string | undefined, nowMs: number): Promise<void> {
  // Google access removed 30 days ago means Merlin deletes what it read from it (lib/google expireRevoked).
  await part("Google expiry", () => expireGoogle(nowMs));
  // A Revenue Nomad answer the member added nothing from goes 30 days after the lookup (lib/rnlink/expire.ts).
  await part("Revenue Nomad expiry", async () => (await import("./rnlink/expire")).expireUnlinked(nowMs));
  // The number of reviews on it stays only for a member the two-page case studies may be for (lib/cases/who.ts).
  await part("Revenue Nomad review counts", async () => (await import("./rnlink/expire")).dropReviewCounts(nowMs));
  // RN_RENEW_LINKS=<a moment>: everyone here since then gets a new sign-in link (lib/signin.ts renewLinks). Once.
  if (process.env.RN_RENEW_LINKS) await part("new sign-in links", async () => (await import("./signin")).renewLinks(nowMs));
  // An account closed 30 days ago loses its personal data (lib/account.ts purgeDue).
  await part("account purge", async () => (await import("./account")).purgeDue(nowMs));
  // Copies nobody can use any more (a deal kept for its Undo, a line about someone from a source deleted since): at the first look after a start, then once a day (lib/oldCopies.ts).
  await part("old copies", async () => (await import("./oldCopies")).oldCopiesTick(nowMs));
  // The steps members take (lib/steps, RN_EVENTS): whatever may no longer be kept goes, and what is past its time becomes weekly totals. Nothing while none were ever stored.
  await part("steps", async () => (await import("./steps/store")).sweepSteps(nowMs));
  // Notes opened from Home's "Your first reply" and never said to be sent go after 14 days (lib/pipeline.ts OPENED_KEEP_DAYS), with its switch off too.
  await part("opened notes", async () => (await import("./pipelineActions")).sweepOpened(nowMs));
  // Companies looking at fractionals (lib/visitors, RN_VISITORS): totals past their time go, and those of a closed account. Nothing while none were ever stored.
  await part("visitors", async () => (await import("./visitors/tick")).visitorsTick(nowMs));
  // Merlin's own dated history (lib/past, RN_HISTORY): folded once a day, what is past its time goes, and Monday's lists are frozen. Off, only the letting go, and nothing while none was kept.
  await part("history", async () => (await import("./past/tick")).pastTick(nowMs));
  // Money (lib/moneyStore.ts, RN_MONEY) and the new Pipeline: an Undo past its minutes and a draft past its days go, with the switch on or off. At most hourly, and nothing while none is on file.
  await part("money", async () => (await import("./moneyStore")).moneyTick(nowMs));
  // "Remind me" on Money (lib/moneyAimStore.ts, RN_BI): on that day one line in the member's own bell, with what to add to their proposals.
  await part("money reminder", async () => (await import("./moneyAimStore")).aimTick(nowMs));
  // After a proposal or document went out, the reminders to the signer, the timed alerts and the renewal reminders (lib/close).
  await part("proposal follow-ups", async () => (await import("./close/server")).closeTick(origin, nowMs));
  // The alerts' watch (lib/notify/events.ts afterWatch): a list's seat, leader, fact and funding triggers, Companies you follow, Someone you know. At most every 15 minutes.
  await part("alerts watch", async () => (await import("./notify/events")).afterWatch(nowMs, origin));
  await part("answers past their day", async () => (await import("./once")).sweepOnce(nowMs));
  // An email a stop left between its record and the mail service (lib/mailOut.ts). Nothing while none is.
  await part("emails left over", async () => (await import("./mailOut")).finishMail(nowMs));
  // Growing through members (lib/grow.ts): invites joined, the day-5 reminder and day-8 close, the invite queue, the mutual
  // sweep (you already know each other) and the map's bell.
  await part("grow", async () => (await import("./grow")).growTick(nowMs, origin));
  // Workflows' reminders that are due go to the bell (lib/workflows, RN_WORKFLOWS). Nothing while off.
  await part("workflow reminders", async () => (await import("./workflows")).workflowTick(nowMs));
  // Proof pages that show the member's Revenue Nomad reviews (lib/proof/nomad.ts): read again once a day, and gone here when gone there. Nothing while none does.
  await part("proof pages", async () => (await import("./proof/nomad")).nomadTick(nowMs));
  await part("proof addresses", async () => (await import("./proof/domains")).hostTick(nowMs));
  await part("proof leads", async () => (await import("./proof/leads")).settleTick(nowMs));
  // The weekly pulse (lib/pulse, RN_PULSE): on Friday afternoon, the week of each client a member said yes to.
  if (process.env.RN_PULSE) await part("weekly pulse", async () => (await import("./pulse/tick")).pulseTick(nowMs, origin));
  // My signals (lib/signals, RN_SIGNALS): who entered each member's Act now list sets off their Act now workflows once, and Mondays bring the weekly summary. At most hourly.
  if (process.env.RN_SIGNALS) await part("signals", async () => (await import("./signals")).signalsTick(nowMs, origin));
  // "A call ends" (lib/calls, RN_CALL_TRIGGERS): calls that ended in members' call recorders since the last look run their call workflows. The backup for the one-minute look (fastTick).
  await part("call triggers", async () => (await import("./calls")).callTick(nowMs, origin));
  // Notes members approved that are due go from their own Gmail (lib/send, RN_SEND): a scheduled follow-up, or one whose own timer was lost to a restart. Nothing sent while off,
  // but sent records older than 90 days are deleted either way (expireSent).
  await part("send", async () => (await import("./send")).sendTick(nowMs));
  // RN_OWNSITES_DRYRUN=N runs the own-sites reader once, in the background, after the server starts.
  if (dryRunCount() && jobHere("ownsites")) await part("ownsites dry run", async () => (await import("./ownsites/run")).maybeOwnSitesDry());
  // Department headcount for shortlisted companies (lib/enrich/deptHeadcount.ts, RN_HEADCOUNT=1, at most RN_HEADCOUNT_DAILY lookups a day):
  // in the background. The day's lookups go one after another to an outside service, and the first look after midnight UTC held for them.
  if (process.env.RN_HEADCOUNT === "1")
    void import("./enrich/deptHeadcount")
      .then((m) => alone("headcount", () => m.maybeDeptHeadcount(nowMs)))
      .catch((e) => console.error("headcount check failed", e instanceof Error ? e.name : "error"));
  // The second reader of how a company sells (lib/sells2, RN_SELLS2=1): goes on with a run or a test an admin started. Nothing starts by itself.
  if (process.env.RN_SELLS2 || process.env.RN_SELLS2_TEST) await part("sells2", async () => (await import("./sells2/run")).sells2Tick(nowMs));
  // Companies' own news pages (lib/news, RN_NEWS), once a day before Crystal Ball. With a worker on, the worker reads them. Off, it only drops an old dry run's list.
  if (!process.env.RN_NEWS || jobHere("about")) await part("news", async () => (await import("./news/run")).newsTick(nowMs));
  // A starter emails run (lib/starter, RN_STARTER=1) the server stopped mid-way carries on from its record.
  if (process.env.RN_STARTER === "1") await part("starter emails", async () => (await import("./starter/run")).maybeStarter());
  // The nightly email search (RN_STARTER_NIGHTLY=<credits>), once that day's read of leadership pages has ended.
  if (process.env.RN_STARTER === "1" && process.env.RN_STARTER_NIGHTLY) await part("nightly emails", async () => (await import("./starter/run")).maybeNightly(nowMs));
  // Keepsakes (lib/keepsakes, RN_KEEPSAKES): the Reputation Index read from linked Revenue Nomad profiles (RN_REPUTATION_SYNC, each at most
  // once a day, one at a time), then every member's shelf worked out at most every 10 minutes and stored.
  if (process.env.RN_KEEPSAKES)
    await part("keepsakes", async () => {
      const m = await import("./keepsakes");
      void m.reputationTick(nowMs).catch(() => undefined);
      await m.keepsakeTick(nowMs);
    });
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
export async function schedulerTick(nowMs = Date.now(), answerMs = ANSWER_MS): Promise<Record<JobId, boolean> | null> {
  jobsRuntime.checkedAt = nowMs;
  const s = await loadState();
  const run = runDueJobs(s.integrations?.origin ?? undefined, nowMs);
  // The timer gives up on an answer after 30 s (lib/scheduler.ts), as long as a server that has just started may wait for its
  // pages alone (lib/warm.ts afterWarm). The look goes on by itself: null says it is still under way.
  let h: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<null>((ok) => (h = setTimeout(() => ok(null), answerMs)));
  const out = await Promise.race([run, slow]).finally(() => clearTimeout(h));
  if (!out) console.log(`jobs: the look is still going after ${Math.round(answerMs / 1000)} s (${jobsRuntime.look?.on === "start" ? "waiting for what the first pages need" : jobsRuntime.look?.on ?? "done now"})`);
  return out;
}
const ANSWER_MS = 20_000;

/**
 * The scheduler's one-minute look (POST /api/table/jobs?fast=1 from its own fast timer, lib/scheduler.ts): only
 * "A call ends" (lib/calls, RN_CALL_TRIGGERS), so a recap is ready a few minutes after the call, not ten. With the
 * switch off it does nothing at all; with it on and nobody with a live call workflow, it reads the state in memory
 * and returns. Each recorder keeps its own pace and backs off when it fails or stays quiet (CALL_PACE). Never throws.
 */
export async function fastTick(nowMs = Date.now()): Promise<{ calls: number }> {
  if (!/^(1|on|true|yes)$/i.test(process.env.RN_CALL_TRIGGERS ?? "")) return { calls: 0 };
  try {
    await thisRelease(nowMs);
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

/** The last run's counts, from the job's own notes: the runs of before the log kept them (and the one before the log's first). */
function factsOf(s: State, job: JobId): RunFacts | null {
  const of = (r: { startedAt: string; endedAt: string | null; total: number } | null | undefined, x: () => Pick<RunFacts, "read" | "tried" | "failed" | "got">): RunFacts | null =>
    r ? { at: r.startedAt, ...x(), ...(r.endedAt ? {} : { cut: true, of: r.total, read: null }) } : null;
  switch (job) {
    case "scan": {
      const at = s.scan.lastRunAt;
      if (!at) return null;
      const failed = s.scan.sources.filter((x) => x.error).length;
      const tried = s.scan.sources.length;
      return { at, tried, failed, read: tried - failed, got: Object.values(s.scan.roles).filter((r) => r.firstSeen === at).length };
    }
    case "radar": {
      const at = s.radar?.lastRunAt;
      const got = at ? Object.values(s.radar?.members ?? {}).filter((m) => m.lastAt === at).length : 0;
      return at ? { at, tried: got, read: got, failed: 0, got } : null;
    }
    case "leaders": {
      const r = s.leadersRun;
      return of(r, () => ({ read: r!.read, tried: r!.done, failed: r!.failed, got: r!.found }));
    }
    case "funding": {
      const f = s.funding;
      return f?.lastRunAt && f.last ? { at: f.lastRunAt, read: f.last.read, tried: f.last.read, failed: f.last.failed, got: f.last.matched, stopped: f.last.error } : null;
    }
    case "about": {
      const r = s.about?.lastRun;
      return of(r, () => ({ read: r!.filled + r!.unchanged, tried: r!.done, failed: r!.failed, got: r!.filled }));
    }
    case "websites": {
      const r = s.websites?.lastRun;
      return of(r, () => ({ read: r!.done - r!.failed, tried: r!.done, failed: r!.failed, got: r!.found }));
    }
    case "ownsites": {
      const r = s.ownSitesJob?.lastRun;
      return of(r, () => ({ read: r!.tried, tried: r!.tried, failed: r!.unreachable, got: r!.accepted }));
    }
    case "investors": {
      const at = s.investors?.lastRunAt;
      const x = s.investors?.last;
      return at && x ? { at, read: x.read, tried: x.read + x.failed, failed: x.failed, got: x.found } : null;
    }
  }
}
/** Runs shown for a job. */
const RUNS_SHOWN = 5;
/** The log's record and the job's own note of one run start within a few seconds of each other. */
const SAME_RUN_MS = 2 * 60_000;
/** The last few runs that ended, newest first, in words. A run going now is not one of them. */
export function runsOf(s: State, job: JobId, running: boolean): RunSaid[] {
  const log = (s.jobRuns ?? []).filter((r) => r.job === job).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  if (running && log[0] && !log[0].endedAt) log.shift();
  const all = log.slice(0, RUNS_SHOWN).map((r): RunFacts => ({ at: r.startedAt, read: r.read ?? null, tried: r.done, failed: r.failed, got: r.got ?? null, stopped: r.stopped, cut: !r.endedAt }));
  const own = factsOf(s, job);
  if (own && !(running && own.cut)) {
    const i = all.findIndex((r) => Math.abs(Date.parse(r.at) - Date.parse(own.at)) < SAME_RUN_MS);
    // The job's own note says more than a record with no counts of what came of it.
    if (i < 0) all.push(own);
    else if (all[i].got === null) all[i] = { ...own, at: all[i].at, stopped: own.stopped ?? all[i].stopped, cut: own.cut && all[i].cut };
  }
  return all.sort((a, b) => b.at.localeCompare(a.at)).slice(0, RUNS_SHOWN).map((f) => outcomeOf(job, f));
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
    runs: runsOf(s, job, running),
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
