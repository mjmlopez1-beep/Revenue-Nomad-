// End-to-end synthetic saves, excluding first-load maintenance and daily backup.
import { makeWorld } from "./perf-world.mts";
import { readFileSync, rmSync } from "node:fs";
import assert from "node:assert/strict";

const w = makeWorld();
try {
  Object.assign(process.env, w.env("http://127.0.0.1:6170"));
  const { tableInternals: t, saved } = await import("../lib/table");
  const { slowTotals } = await import("../lib/slow");
  const times: number[] = [];
  const file = w.dataDir + "/intel.json";
  for (let i = -2; i < 30; i++) {
    const start = performance.now();
    await t.mutate((s) => { s.follows[w.WRITER.id] = ["c_pf" + (i + 2)]; });
    await saved();
    if (i >= 0) times.push(performance.now() - start);
  }
  const data = readFileSync(file);
  assert.deepEqual(JSON.parse(data.toString()).follows[w.WRITER.id], ["c_pf31"]);
  times.sort((a, b) => a - b);
  console.log({ bytes: data.length, saves: times.length, p50: times[14], p95: times[28], disk: slowTotals()["state.disk"] });
} finally {
  // The daily snapshot may still be finishing after saved().
  process.once("exit", () => rmSync(w.dir, { recursive: true, force: true }));
}
