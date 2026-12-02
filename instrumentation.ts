/**
 * Runs once when the server starts (Next.js instrumentation). With RN_RESTORE_FILES=1 it puts the
 * uploaded files back from the backup bucket (lib/backup.ts restoreFiles). Starts the timer that runs the
 * background jobs when they are due (lib/scheduler.ts), in the Node.js server only, never while
 * `next build` runs, never on a test server unless it opts in (lib/schedule.ts schedulerShouldStart).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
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
