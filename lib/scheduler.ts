/**
 * The timer that starts due background jobs without waiting for traffic. instrumentation.ts
 * starts it once per server process (never during `next build`, never on a test server unless
 * the test sets RN_SCHEDULER=1, off with RN_SCHEDULER=0; lib/schedule.ts schedulerShouldStart).
 *
 * Every TICK_MS it asks this same server, over loopback, to run each job's due check
 * (POST /api/table/jobs with the x-merlin-tick header, app/api/table/jobs/route.ts -> lib/jobs.ts runDueJobs).
 * Going through the server keeps the checks in the app's own copy of lib/table.ts, whose state is
 * in memory: the timer's own module copy never loads or writes the state. The header carries a
 * random key made here and kept on globalThis, so only this process's timer gets in. A check
 * costs little: each job's due check reads the state in memory and returns when nothing is due.
 * The page-load checks stay as a backup.
 *
 * A second, fast timer (FAST_TICK_MS, one minute) asks only for the call watch (?fast=1, lib/jobs.ts
 * fastTick): "A call ends" workflows start a few minutes after the call. It is started only with
 * RN_CALL_TRIGGERS on, so with the flag off nothing more runs than before.
 */
import { randomBytes } from "node:crypto";
import { FAST_TICK_MS, TICK_MS, jobsRuntime } from "./schedule";

const g = globalThis as { __merlinSchedulerTimers?: ReturnType<typeof setTimeout>[] };

/** The address this server listens on, from this process. */
function selfUrl(): string {
  const port = process.env.PORT || "3000";
  const h = process.env.HOSTNAME;
  const host = !h || h === "0.0.0.0" || h === "::" || h === "[::]" || h === "localhost" ? "127.0.0.1" : h.includes(":") && !h.startsWith("[") ? `[${h}]` : h;
  return `http://${host}:${port}/api/table/jobs`;
}

/** One look: ask the server to run whatever is due. Never throws. */
export async function selfTick(fast = false): Promise<boolean> {
  try {
    const res = await fetch(`${selfUrl()}${fast ? "?fast=1" : ""}`, { method: "POST", headers: { "x-merlin-tick": jobsRuntime.key ?? "" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) console.error(`scheduler: the due check answered ${res.status}`);
    return res.ok;
  } catch (e) {
    console.error("scheduler: the due check failed", e instanceof Error ? e.message : e);
    return false;
  }
}

/**
 * Start the timer, once per process: false when it was already started. The first look comes
 * `firstMs` after the start, so the server is listening by then. `tick` is for tests.
 */
export function startScheduler(o: { everyMs?: number; firstMs?: number; tick?: () => Promise<unknown>; fastMs?: number; fastTick?: () => Promise<unknown>; fast?: boolean } = {}): boolean {
  if (jobsRuntime.started) return false;
  jobsRuntime.started = true;
  jobsRuntime.key ??= randomBytes(24).toString("base64url");
  const tick = o.tick ?? selfTick;
  let busy = false;
  const look = async () => {
    if (busy) return;
    busy = true;
    try {
      await tick();
    } finally {
      busy = false;
    }
  };
  const first = setTimeout(() => void look(), o.firstMs ?? 60_000);
  const every = setInterval(() => void look(), o.everyMs ?? TICK_MS);
  first.unref?.();
  every.unref?.();
  g.__merlinSchedulerTimers = [first, every];
  // The fast look, only with the call triggers on (or when a test asks for it).
  if (o.fast ?? fastWanted()) {
    const ft = o.fastTick ?? (() => selfTick(true));
    let fastBusy = false;
    const fast = setInterval(() => {
      // Never on top of itself or of the five-minute look (which does the call watch too).
      if (fastBusy || busy) return;
      fastBusy = true;
      void ft()
        .catch(() => undefined)
        .finally(() => (fastBusy = false));
    }, o.fastMs ?? FAST_TICK_MS);
    fast.unref?.();
    g.__merlinSchedulerTimers.push(fast);
    console.log("scheduler: the call watch looks every minute");
  }
  console.log(`scheduler: on, looking for due jobs every ${Math.round((o.everyMs ?? TICK_MS) / 60_000)} minutes`);
  return true;
}

/** The fast timer is wanted only while "A call ends" is switched on for Merlin (RN_CALL_TRIGGERS). */
export const fastWanted = () => /^(1|on|true|yes)$/i.test(process.env.RN_CALL_TRIGGERS ?? "");

/** Stop the timer (tests). */
export function stopScheduler(): void {
  for (const t of g.__merlinSchedulerTimers ?? []) clearTimeout(t);
  g.__merlinSchedulerTimers = [];
  jobsRuntime.started = false;
}
