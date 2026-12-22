/**
 * A server that has just started has nothing worked out: the first members to arrive after a deploy each waited for the
 * whole table's shared parts, all at once (14.5 to 16.6 s on 12 requests, production, 2026-12-22). GET /api/health (the host's check, railway.json) says ready only once they are
 * built, compressed and, with the read models on, the worker has been round once, and in any case after
 * RN_WARM_READY_MS: a slow start is ready late, never not at all. The release before keeps serving meanwhile. Once ready, always ready. (railway.json gives a start 120 s to say so: the default leaves room for the load before it.)
 *
 * RN_WARM_TABLE=off: nothing is built ahead, and the server is ready at once.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { warmTables, warmedRecords } from "./table";
import { viewsServe } from "./views/web";
import { inWorker } from "./worker/role";

const READY_MS = () => {
  const n = Number(process.env.RN_WARM_READY_MS);
  return process.env.RN_WARM_READY_MS && Number.isFinite(n) && n >= 0 ? n : 75_000;
};
const g = globalThis as { __merlinWarm?: { ready: boolean; run: Promise<void> | null } };
const warm = (g.__merlinWarm ??= { ready: false, run: null });

async function run(): Promise<void> {
  const t0 = Date.now();
  const left = () => READY_MS() - (Date.now() - t0);
  const work = (async () => {
    await warmTables();
    const { blocksOf } = await import("./viewGzip");
    for (const recs of await warmedRecords()) await blocksOf(recs);
    // What the first Crystal Ball page reads of the whole table (the live path's, and what a miss of the read models falls to).
    const [{ warmCrystalModel }, { loadSeed, loadState }] = await Promise.all([import("./radar"), import("./table")]);
    await warmCrystalModel(await loadSeed(), await loadState(), Date.now());
    if (viewsServe()) {
      const { builtOnce } = await import("./views/web");
      while (left() > 0 && !(await builtOnce())) await sleep(1_000, undefined, { ref: false });
    }
  })().catch(() => undefined);
  await Promise.race([work, sleep(Math.max(0, READY_MS()), undefined, { ref: false })]);
  warm.ready = true;
  console.log(`ready: the shared tables ${left() > 0 ? "were built" : "were still being built"} after ${Math.round((Date.now() - t0) / 1000)} s`);
}

/** Starts the warm-up the first time, and says whether it is done. */
export function warmedUp(): boolean {
  if (warm.ready || process.env.RN_WARM_TABLE === "off" || inWorker()) return true;
  warm.run ??= run();
  return warm.ready;
}
