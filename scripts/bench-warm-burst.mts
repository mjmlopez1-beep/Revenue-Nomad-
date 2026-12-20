// Synthetic, in process. Hash the complete response to catch any change in ranking or visibility.
import { makeWorld } from "./perf-world.mts";
import { rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { mock } from "node:test";
mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-19T20:00:00Z") });
const w = makeWorld();
try {
  Object.assign(process.env, w.env("http://127.0.0.1:6170"));
  const { importConnections } = await import("../lib/paths");
  const { warmView } = await import("../lib/paths/ways");
  await importConnections(w.ME.token, w.linkedIn(3000, "me"));
  for (const m of w.ACTIVE.slice(1, 9)) await importConnections(m.token, w.linkedIn(600, m.id));
  let total = 0;
  for (const m of w.ACTIVE) {
    const start = performance.now();
    const v = await warmView(m.token);
    const ms = performance.now() - start;
    if (!v || !v.on) throw Error("Missing warm view");
    total += ms;
    console.log(m.id, Math.round(ms), v.rows.length, createHash("sha256").update(JSON.stringify(v)).digest("hex"));
  }
  console.log("Total compute ms", Math.round(total));
} finally {
  mock.timers.reset();
  rmSync(w.dir, { recursive: true, force: true });
}
