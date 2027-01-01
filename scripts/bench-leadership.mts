// Local benchmark. Synthetic history only. Run with node --import tsx scripts/bench-leadership.mts
import { makeWorld } from "./perf-world.mts";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

// Freeze the fixture clock so digests can be compared across revisions.
import { mock } from "node:test";
mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-19T20:00:00Z") });
const world = makeWorld();
try {
  Object.assign(process.env, world.env("http://localhost:6170"));
  const path = join(world.dataDir, "intel.json");
  const state = JSON.parse(readFileSync(path, "utf8"));
  const now = Date.now(), day = 86400000;
  const at = new Date(now - day).toISOString(), seenAt = new Date(now - 5 * day).toISOString();
  state.leaders = Object.fromEntries(world.companies.map(c => [c.id, { team: true, teamAt: at, checkedAt: at, status: "found", ok: true, functions: {}, v: 4 }]));
  state.leaderDepartures = world.companies.slice(0, 3000).map(c => ({ companyId: c.id, fn: "Sales", at, seenAt }));
  state.leaderArrivals = world.companies.slice(-3000).map(c => ({ companyId: c.id, fn: "Marketing", at, level: "VP", kind: "full-time" }));
  writeFileSync(path, JSON.stringify(state));
  const { loadSeed, loadState } = await import("../lib/table");
  const { detectSignals, standingSignals } = await import("../lib/radar/signals");
  const seed = await loadSeed(), s = await loadState();
  for (let i = 0; i < 3; i++) {
    // Cross the minute boundary to avoid serving a memoized result.
    const time = now + i * 60000;
    const start = performance.now();
    const recent = detectSignals(seed, s, time - 31 * day, time);
    const middle = performance.now();
    const current = standingSignals(seed, s, time);
    const end = performance.now();
    const hash = createHash("sha256");
    for (const row of [...recent, ...current]) hash.update(JSON.stringify(row));
    console.log(JSON.stringify({ recentMs: Math.round(middle-start), standingMs: Math.round(end-middle), totalMs: Math.round(end-start), recent: recent.length, current: current.length, digest: hash.digest("hex") }));
  }
} finally {
  mock.timers.reset();
  rmSync(world.dir, { recursive: true, force: true });
}
