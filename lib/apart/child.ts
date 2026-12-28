/**
 * The process a member's file is read in (files.ts starts it). next.config.ts builds this into one file of its own,
 * `.next/server/fileprocess.js`; the checks run it as it is here. It is given one file at a time and keeps nothing of it.
 */
import { Worker } from "node:worker_threads";
import { JOBS } from "./jobs";
import { saidOf } from "./said";

const stop = () => process.kill(process.pid, "SIGKILL");
process.on("disconnect", stop);
/** The server stops this process when it is late. Should the server be gone by then, this clock does, from a thread that a busy one can't hold up. */
const clock = new Worker(
  `const { parentPort } = require("node:worker_threads"); let t; parentPort.on("message", (ms) => { clearTimeout(t); if (ms) t = setTimeout(() => process.kill(process.pid, "SIGKILL"), ms); });`,
  { eval: true, execArgv: [], env: {} }
);
clock.unref();

process.on("message", async (m: { job: keyof typeof JOBS; args: unknown[]; ms: number }) => {
  clock.postMessage(m.ms + 5_000);
  try {
    process.send!({ out: { got: await (JOBS[m.job] as (...a: unknown[]) => unknown)(...m.args) } });
  } catch (e) {
    const said = saidOf(e);
    process.send!(said ? { out: said } : { failed: true });
  }
  clock.postMessage(0);
});
process.send?.({ ready: true });
