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
  const { wayIn } = await import("../lib/paths/ways");
  const view = await warmView(w.ME.token);
  if (!view?.on || view.rows.length < 30) throw Error("Expected 30 companies");
  const start = performance.now();
  const results = await Promise.all(view.rows.slice(0,30).map(r => wayIn(w.ME.token,r.id)));
  console.log("Elapsed",Math.round(performance.now()-start));
  for (const v of results) {
    if (!v || !("id" in v)) throw Error("Missing company");
    console.log(v.id,createHash("sha256").update(JSON.stringify(v)).digest("hex"));
  }
} finally {
  mock.timers.reset();
  rmSync(w.dir, { recursive: true, force: true });
}
