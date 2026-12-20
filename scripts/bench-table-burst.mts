// Run with node --import tsx scripts/bench-table-burst.mts on each revision.
// Fixed synthetic clock and identical member order for response comparisons.
import assert from "node:assert/strict";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { compressText } from "../lib/compress";
import { makeWorld } from "./perf-world.mts";
import { rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { mock } from "node:test";
mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-19T20:00:00Z") });
const w = makeWorld();
try {
  Object.assign(process.env, w.env("http://127.0.0.1:6170"));
  const { importConnections } = await import("../lib/paths");
  const { buildView, sealStats } = await import("../lib/table");
  const { packedViewBytes } = await import("../lib/viewBytes");
  await importConnections(w.ME.token, w.linkedIn(3000, "me"));
  for (const m of w.ACTIVE.slice(1, 9)) await importConnections(m.token, w.linkedIn(600, m.id));
  let total = 0;
  for (const m of w.ACTIVE) {
    const start = performance.now();
    const v = sealStats(await buildView(m.token));
    const ms = performance.now() - start;
    // Ignore only the per-process boot nonce. Keep the state revision.
    const version = v.version?.replace(/^[^:]+:/, "boot:");
    const { body, timing } = await packedViewBytes({ ...v, version }, () => {});
    if (m === w.ME) {
      for (const enc of ["br", "gzip"] as const) {
        for (const queued of [false, true]) {
          const compressed = await compressText(body, enc, queued);
          const unpack = enc === "br" ? brotliDecompressSync : gunzipSync;
          assert.ok(unpack(compressed).equals(body), "Compressed table changed content");
          console.log(enc, queued ? "queued" : "normal", compressed.length);
        }
      }
    }
    total += ms;
    console.log(m.id, Math.round(ms), timing.made, body.length, createHash("sha256").update(body).digest("hex"));
  }
  console.log("Total assembly ms", Math.round(total));
} finally {
  mock.timers.reset();
  rmSync(w.dir, { recursive: true, force: true });
}
