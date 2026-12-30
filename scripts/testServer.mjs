/**
 * Starting and stopping the server a test runs, for every suite that has one (proved by scripts/test-test-server.mts).
 * A server that has already quit never says "exit" again: a test that only waits for that word waits for ever.
 */

/** Has it quit, or did it never start? @param {import("node:child_process").ChildProcess | null | undefined} p */
export const gone = (p) => !p || p.pid === undefined || p.exitCode !== null || p.signalCode !== null;

/** True once it has quit, false when it still runs after `ms`. @param {import("node:child_process").ChildProcess} p @param {number} ms @returns {Promise<boolean>} */
const quits = (p, ms) =>
  new Promise((r) => {
    if (gone(p)) return r(true);
    const over = () => (clearTimeout(t), r(true));
    const t = setTimeout(() => (p.off("exit", over), r(false)), ms);
    p.once("exit", over);
  });

/** Servers already told of. @type {WeakSet<object>} */
const told = new WeakSet();
/** A server that quit with nobody asking it to: how, once, or the test's failures say only that nothing answered. @param {import("node:child_process").ChildProcess} p */
const sayWhy = (p) => {
  if (p.pid === undefined || p.killed || told.has(p)) return;
  told.add(p);
  process.stderr.write(`the server had already quit by itself (${p.signalCode ?? `exit code ${p.exitCode}`})\n`);
};

/**
 * Stop it, and come back when it is gone. At once when it already is. It is asked first, so it can write what it still has to;
 * after `ms` it is ended firmly.
 * @param {import("node:child_process").ChildProcess | null | undefined} p
 * @param {number} [ms]
 * @returns {Promise<void>}
 */
export async function stopServer(p, ms = 8000) {
  if (!p) return;
  if (gone(p)) return sayWhy(p);
  p.kill("SIGTERM");
  if (await quits(p, ms)) return;
  p.kill("SIGKILL");
  await quits(p, 5000);
}

/**
 * Wait until it answers at `url`. When it quits first, or never answers, that is an error at once, with its last lines; one that
 * still runs is stopped.
 * @param {import("node:child_process").ChildProcess} p
 * @param {string} url
 * @param {() => string} log what it has written so far
 * @param {{ ms?: number, get?: typeof fetch }} [o] `get`: the real fetch, for a suite that put its own in its place
 * @returns {Promise<void>}
 */
export async function untilUp(p, url, log, { ms = 60_000, get = fetch } = {}) {
  const end = Date.now() + ms;
  /** @type {Error | undefined} */
  let failed;
  p.once("error", (e) => (failed = e));
  while (Date.now() < end) {
    if (gone(p)) {
      // Its last lines can come just after it.
      await new Promise((r) => setTimeout(r, 100));
      throw new Error(`the server quit before it was ready (${failed ? failed.message : (p.signalCode ?? `code ${p.exitCode}`)}): ${log().slice(-1500)}`);
    }
    if (await get(url, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false)) return;
    await quits(p, 500);
  }
  await stopServer(p);
  throw new Error(`the server was not ready after ${Math.round(ms / 1000)} s: ${log().slice(-1500)}`);
}
