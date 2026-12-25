/**
 * Runs once when the server starts (Next.js instrumentation). With RN_RESTORE_FILES=1 it puts the
 * uploaded files back from the backup bucket (lib/backup.ts restoreFiles). Starts the timer that runs the
 * background jobs when they are due (lib/scheduler.ts), in the Node.js server only, never while
 * `next build` runs, never on a test server unless it opts in (lib/schedule.ts schedulerShouldStart).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE !== "phase-production-build") (await import("./lib/logPipe")).keepAnswering();
  // The private test copy (RN_DEMO=1, scripts/demo.mjs; this branch only): its made-up world stands before anything reads the state.
  // A folder or a database that is not the copy's own stops the server.
  if (process.env.RN_DEMO === "1" && process.env.NEXT_PHASE !== "phase-production-build") {
    try {
      await (await import("./lib/demo/start")).startDemo();
    } catch (e) {
      console.error(`test copy: not started. ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
  }
  // The worker (RN_WORKER=1, scripts/start.mjs, lib/worker/role.ts): only its own jobs' timer. No alerts, billing
  // checks or file restores: those are the web process's.
  if (process.env.RN_ROLE === "worker") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
    const { startScheduler } = await import("./lib/scheduler");
    startScheduler({ everyMs: num(process.env.RN_WORKER_TICK_MS, 60_000), firstMs: num(process.env.RN_WORKER_FIRST_MS, 15_000), fast: false });
    // The read models (RN_VIEWS, lib/views/README.md): built here, never in the web process. Nothing loads with it off.
    const { viewsBuilder } = await import("./lib/views/env");
    if (viewsBuilder()) (await import("./lib/views/builder")).startBuilder();
    console.log("worker: running the crawl and enrichment jobs; the state is written by the web process");
    return;
  }
  // The old server has stopped: what every member's pages share is worked out from the first moment (lib/warm.ts), never waited for.
  if (process.env.NEXT_PHASE !== "phase-production-build" && process.env.NODE_ENV === "production") {
    void import("./lib/warmStart").then((w) => w.askWarm()).catch(() => {});
  }
  // Server errors watched (lib/errorRate.ts): every page and API answer counted where it leaves the server, so a rate of
  // 5xx past 2% for 5 minutes emails the admins. Production only, never while `next build` runs.
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    const { errorAlertOn, noteAnswer } = await import("./lib/errorRate");
    if (errorAlertOn()) await watchAnswers(noteAnswer);
  }
  // Billing switched on with Stripe half set up: said once in the log, by variable name (never a value). A warning, never a crash.
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    try {
      const { billingSetupGaps } = await import("./lib/plan");
      const gaps = billingSetupGaps(process.env);
      if (gaps.line) console.warn(gaps.line);
      // A Stripe price that charges something other than what members are shown (lib/billing/stripe.ts priceDrift).
      if (process.env.RN_BILLING === "1" || process.env.RN_BILLING === "on") {
        const { priceDrift } = await import("./lib/billing/stripe");
        void priceDrift()
          .then((d) => d.length && console.warn(`BILLING WARNING: ${d.join("; ")}. Members see Merlin's price: set the Stripe price to match.`))
          .catch(() => {});
      }
    } catch {
      /* a warning never stops the server starting */
    }
  }
  // Putting the uploaded files back from the bucket after a lost volume (docs/RESTORE-RUNBOOK.md): set
  // RN_RESTORE_FILES=1, restart, read the log's FILES RESTORED line, then remove the variable.
  if (process.env.RN_RESTORE_FILES === "1" && process.env.NEXT_PHASE !== "phase-production-build") {
    const [{ restoreFiles }, { DATA_DIR }] = await Promise.all([import("./lib/backup"), import("./lib/table")]);
    void restoreFiles(DATA_DIR).catch((e) => console.error(`FILES NOT RESTORED: ${e instanceof Error ? e.message : String(e)}`));
  }
  const { schedulerShouldStart } = await import("./lib/schedule");
  if (!schedulerShouldStart(process.env)) return;
  const { startScheduler } = await import("./lib/scheduler");
  startScheduler();
}

/**
 * Count every answer the Node server sends: its `request` event, read once the answer finishes (its final status,
 * whether a route returned it or a page threw). Patched once per process on the server's prototype, so the server
 * `next start` made before this ran is watched too.
 */
async function watchAnswers(note: (url: string, status: number) => void) {
  const http = await import("node:http");
  const proto = http.Server.prototype as unknown as { emit: (event: string, ...args: unknown[]) => boolean; __merlinWatched?: boolean };
  if (proto.__merlinWatched) return;
  proto.__merlinWatched = true;
  const emit = proto.emit;
  proto.emit = function (this: unknown, event: string, ...args: unknown[]) {
    if (event === "request") {
      const req = args[0] as { url?: string } | undefined;
      const res = args[1] as { statusCode?: number; once?: (e: string, f: () => void) => void } | undefined;
      try {
        res?.once?.("finish", () => {
          try {
            note(req?.url ?? "/", res.statusCode ?? 0);
          } catch {
            /* counting never breaks an answer */
          }
        });
      } catch {
        /* the same */
      }
    }
    return emit.call(this, event, ...args);
  };
}
