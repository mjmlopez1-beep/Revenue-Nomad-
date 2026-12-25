/**
 * Whoever reads the server's log may go away. The next line written then fails, and without a listener that failure is itself
 * logged, which fails again, without end: the server uses a whole processor, answers nobody and ignores an ordinary stop.
 * With one, the lines nobody reads are lost and the server goes on. Called once, as the web process and the worker start (instrumentation.ts).
 * scripts/start.mjs, which starts them both, needs none: it only ever uses console.log, which ignores such a failure.
 */
export function keepAnswering(outs: Pick<NodeJS.WriteStream, "on">[] = [process.stdout, process.stderr]): void {
  for (const out of outs) out.on("error", () => {});
}
