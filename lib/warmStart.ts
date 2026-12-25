/**
 * The server's first question to itself: GET /api/health, asked as soon as it listens, which loads the state and starts
 * the warm-up (lib/warm.ts) before anyone else asks. Through the server, as the jobs' timer does (lib/scheduler.ts):
 * instrumentation.ts has a copy of every module of its own, and a warm-up there would warm that copy and load the state twice.
 */
export async function askWarm(): Promise<void> {
  const h = process.env.HOSTNAME;
  const host = !h || h === "0.0.0.0" || h === "::" || h === "[::]" || h === "localhost" ? "127.0.0.1" : h.includes(":") && !h.startsWith("[") ? `[${h}]` : h;
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`http://${host}:${process.env.PORT || "3000"}/api/health`, { signal: AbortSignal.timeout(60_000) });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}
