/**
 * The admin portal at production's size, timed (scripts/admin-perf-world.mts's made-up world):
 *
 *   npx tsx scripts/bench-admin.mts            (BENCH_OUT=<file> writes the numbers each part counted, to compare builds)
 *
 * Times an admin's table (Pilot metrics' block, lib/table.ts adminBlock), the portal's report (lib/adminPortal.ts
 * portalFor), a member's detail and the Members list, each cold and again within a minute, and the longest stretch the
 * thread was held (a 5 ms timer's late wake-ups). ADMIN_PERF_COMPANIES, ADMIN_PERF_PEOPLE, ADMIN_PERF_SEED_MEMBERS and
 * ADMIN_PERF_JOINED size the world. Every name, address and token is made up.
 */
import { rmSync, writeFileSync } from "node:fs";
import { makeAdminWorld } from "./admin-perf-world.mts";

// BENCH_NOW=<ms>: the clock stands still at that time (the world and every count read it), so two builds compare number for number.
if (process.env.BENCH_NOW) {
  const fixed = Number(process.env.BENCH_NOW);
  Date.now = () => fixed;
}
const W = makeAdminWorld({
  companies: Number(process.env.ADMIN_PERF_COMPANIES ?? 30_000),
  people: Number(process.env.ADMIN_PERF_PEOPLE ?? 50_000),
  seedMembers: Number(process.env.ADMIN_PERF_SEED_MEMBERS ?? 5_000),
  joined: Number(process.env.ADMIN_PERF_JOINED ?? 600),
});
Object.assign(process.env, W.env);
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_GOOGLE", "RN_OWNSITES", "RESEND_API_KEY", "STRIPE_SECRET_KEY", "RN_BILLING", "RN_PODS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

/** Whole graphs built so far (lib/table.ts graphBuildStats; -1 on a build without the count). */
let graphs = () => -1;
let worst = 0;
let last = performance.now();
const tick = setInterval(() => {
  const t = performance.now();
  worst = Math.max(worst, t - last - 5);
  last = t;
}, 5);
const block = async <T,>(label: string, f: () => Promise<T>) => {
  await new Promise((r) => setTimeout(r, 20));
  worst = 0;
  last = performance.now();
  const t0 = performance.now();
  const g0 = graphs();
  const out = await f();
  const ms = performance.now() - t0;
  await new Promise((r) => setTimeout(r, 10));
  console.log(`${label}: ${Math.round(ms)} ms, longest block ${Math.round(worst)} ms${graphs() >= 0 ? `, whole graphs built ${graphs() - g0}` : ""}`);
  return { out, ms, worst };
};

async function main() {
  console.log("world", W.sizes);
  const t = await import("../lib/table");
  const P = await import("../lib/adminPortal");
  const L = await import("../lib/adminMembers");
  const gs = (t as unknown as { graphBuildStats?: () => { builds: number } }).graphBuildStats;
  if (gs) graphs = () => gs().builds;
  await block("load", async () => Promise.all([t.loadSeed(), t.loadState()]));
  // The repairs a first load makes are saved over the next moments: wait for the state to settle, so "again" reads one state.
  // The one-time test-records cleanup (lib/testCleanup.ts) runs through actions that wait their turn: finished first.
  await (await import("../lib/testCleanup")).runTestCleanup();
  for (let k = 0, s0 = await t.loadState(); k < 60; k++) {
    await new Promise((r) => setTimeout(r, 1000));
    const s1 = await t.loadState();
    if (s1 === s0) break;
    s0 = s1;
  }
  const sBefore = await t.loadState();
  const v1 = await block("admin table, cold", () => t.buildView(W.ownerToken));
  const p1 = await block("portal report, cold", () => P.portalFor(W.ownerToken));
  const counts = () => ({ admin: t.adminBlockStats().counts, portal: P.portalReportStats?.().counts ?? -1, graphs: graphs() });
  const c0 = counts();
  const v2 = await block("admin table, again", () => t.buildView(W.ownerToken));
  const p2 = await block("portal report, again", () => P.portalFor(W.ownerToken));
  const c1 = counts();
  const pubOf = Object.keys(p1.out.flags)[3];
  const d1 = await block("member detail", () => P.detailFor(W.ownerToken, pubOf));
  const m1 = await block("members list", () => L.membersList(W.ownerToken));
  const sAfter = await t.loadState();
  const mu = process.memoryUsage();
  console.log(`rss ${Math.round(mu.rss / 1e6)} MB, heap ${Math.round(mu.heapUsed / 1e6)} MB`);
  clearInterval(tick);
  if (process.env.ADMIN_PERF_CHECK === "1") {
    // Generous bounds, so a slower machine passes: production's targets are 5 s in all, no block over 250 ms, 100 ms again.
    const B = { total: Number(process.env.ADMIN_PERF_TOTAL_MS ?? 20_000), block: Number(process.env.ADMIN_PERF_BLOCK_MS ?? 1_000), again: Number(process.env.ADMIN_PERF_AGAIN_MS ?? 1_000) };
    let failed = 0;
    const check = (name: string, ok: boolean, detail?: unknown) => {
      if (!ok) failed++;
      console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
    };
    const ms = (x: number) => Math.round(x);
    check(`the state stayed one state while measured`, sBefore === sAfter);
    check(`an admin's table and the portal's report, cold, under ${B.total} ms in all`, v1.ms + p1.ms < B.total, { table: ms(v1.ms), portal: ms(p1.ms) });
    check(`no stretch held the thread over ${B.block} ms (the table, the report, a member, the Members list)`, Math.max(v1.worst, p1.worst, v2.worst, p2.worst, d1.worst, m1.worst) < B.block, [v1, p1, v2, p2, d1, m1].map((x) => ms(x.worst)));
    check(`asked again within a minute: the report under ${B.again} ms, the table under ${B.again} ms`, p2.ms < B.again && v2.ms < B.again, { table: ms(v2.ms), portal: ms(p2.ms) });
    check("asked again: Pilot metrics and the report are not counted again, and no graph is built", c1.admin === c0.admin && c1.portal === c0.portal && c1.graphs === c0.graphs, { c0, c1 });
    const seed = await t.loadSeed();
    check("the test-account rule keeps one metrics copy and one id set per state (the caches kept by state still hit)", t.metricsState(sAfter, seed.members) === t.metricsState(sAfter, seed.members) && t.testAccountIds(seed.members, sAfter) === t.testAccountIds(seed.members, sAfter) && t.metricsState(sAfter, seed.members) !== sAfter);
    check("the world has test accounts to leave out, and counted members", p1.out.testCount > 0 && p1.out.members.total > 1000, { tests: p1.out.testCount, members: p1.out.members.total });
    console.log(`${failed ? "FAIL" : "PASS"} admin perf: ${failed} failed`);
    rmSync(W.dir, { recursive: true, force: true });
    process.exit(failed ? 1 : 0);
  }
  if (process.env.BENCH_OUT) {
    // The numbers only: what is live in the process (errors, usage, runs under way) left out.
    const { errors: _e, health, about: _a, leaders: _l, ...admin } = (v1.out.admin ?? {}) as Record<string, unknown>;
    const h = { ...(health as Record<string, unknown>), usage: undefined };
    const { at: _at, ...report } = p1.out;
    const { at: _dat, ...detail } = d1.out as unknown as Record<string, unknown>;
    writeFileSync(process.env.BENCH_OUT, JSON.stringify({ admin: { ...admin, health: h }, about: (v1.out.admin as Record<string, unknown>)?.about, leaders: (v1.out.admin as Record<string, unknown>)?.leaders, report, detail, members: m1.out, again: [v2.out.admin ? "admin" : "none", p2.out.testCount] }, null, 1));
  }
  rmSync(W.dir, { recursive: true, force: true });
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  rmSync(W.dir, { recursive: true, force: true });
  process.exit(1);
});
