/**
 * Crystal Ball and the watch's signal pass, timed in process on the made-up world (scripts/perf-world.mts). Every name,
 * company and token is made up; the folder is removed at the end. No server, no real data.
 *
 *   npx tsx scripts/bench-crystal.mts [--companies 20000] [--members 6]
 *
 * Times, on one state, with the longest stretch the thread was held in each part (a 5 ms timer's late wake-ups):
 *   - the whole-table pass, cold;
 *   - each member's Crystal Ball days on a new minute, worked out at once on the thread (dayRowsKept alone);
 *   - the same on a later minute as the app reads them now: warmCrystal (the passes in steps) then the days, all at once;
 *   - the watch's pass with a funding event, at once and in steps (detectSignalsSliced).
 * The world adds what the website reads leave in production: every company read for its leaders, 3,000 departures and
 * 3,000 arrivals. --companies 24000 is nearer production's table.
 */
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FNS, makeWorld } from "./perf-world.mts";

const args = process.argv.slice(2);
const num = (k: string, d: number) => ((i) => (i >= 0 ? Number(args[i + 1]) || d : d))(args.indexOf(k));
const W = makeWorld({ companies: num("--companies", 20000), history: true });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off" });
// What the website reads leave on file in production: every company read for its leaders, departures and arrivals.
{
  const f = path.join(W.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  const now = Date.now();
  const at = new Date(now - 86_400_000).toISOString();
  const seenAt = new Date(now - 5 * 86_400_000).toISOString();
  st.leaders = Object.fromEntries(W.companies.map((c, i) => [c.id, { team: true, teamAt: at, checkedAt: at, readAt: at, status: "found", ok: true, v: 4, functions: i % 3 ? {} : { [FNS[i % FNS.length]]: { kind: i % 2 ? "full-time" : "fractional", name: `Lead ${i}`, title: "VP" } } }]));
  st.leaderDepartures = W.companies.slice(0, 3000).map((c, i) => ({ companyId: c.id, fn: FNS[i % FNS.length], at: new Date(now - (i % 40) * 86_400_000).toISOString(), seenAt }));
  st.leaderArrivals = W.companies.slice(-3000).map((c, i) => ({ companyId: c.id, fn: FNS[i % FNS.length], at: new Date(now - (i % 40) * 86_400_000).toISOString(), level: "VP", kind: "full-time" }));
  writeFileSync(f, JSON.stringify(st));
}
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));

const T = await import("../lib/table");
const R = await import("../lib/radar/index");
const Sg = await import("../lib/radar/signals");
const seed = await T.loadSeed();
const s = await T.loadState();
const tokenOf = new Map(W.members.map((m) => [m.id, m.token]));
const ms = (t0: number) => Math.round(performance.now() - t0);
const ids = W.ACTIVE.slice(0, num("--members", 6)).map((a) => a.id);
const mem = (id: string) => T.memberByToken(seed, tokenOf.get(id)!, s)!;
const NOW = Date.now();
const DAY = 86_400_000;

let hold = 0;
let last = performance.now();
const tick = setInterval(() => {
  const n = performance.now();
  hold = Math.max(hold, n - last - 5);
  last = n;
}, 5);
const settle = () => new Promise((r) => setTimeout(r, 20));
const held = async () => {
  await settle();
  const h = Math.round(hold);
  hold = 0;
  return h;
};
const out: Record<string, unknown> = {};
let t0 = performance.now();
Sg.detectSignals(seed, s, NOW - 31 * DAY, NOW);
out.detectColdMs = ms(t0);
await held();

// As before: the first member of a new minute works every pass out at once, on the thread.
const per: number[] = [];
for (const id of ids) {
  t0 = performance.now();
  R.dayRowsKept(seed, s, mem(id), NOW + 60_000);
  per.push(ms(t0));
}
out.crystalAtOnceMs = per;
out.crystalAtOnceHoldMs = await held();

// As the app reads it now: the passes in steps first (warmCrystal), then the days. (A build before steps: skipped.)
const R2 = R as typeof R & { warmCrystal?: (...a: unknown[]) => Promise<void> };
const Sg2 = Sg as typeof Sg & { detectSignalsSliced?: (...a: unknown[]) => Promise<unknown> };
if (R2.warmCrystal) {
const warmed: number[] = [];
const ws = Date.now();
await Promise.all(
  ids.map(async (id) => {
    const t = performance.now();
    await R.warmCrystal(seed, s, mem(id), NOW + 30 * 60_000);
    R.dayRowsKept(seed, s, mem(id), NOW + 30 * 60_000);
    warmed.push(ms(t));
  }),
);
out.crystalSlicedMs = warmed;
out.crystalSlicedWallMs = Date.now() - ws;
out.crystalSlicedHoldMs = await held();
// The parts: the passes in steps alone, then each member's days alone.
await R.warmCrystal(seed, s, mem(ids[0]), NOW + 50 * 60_000);
out.warmOnlyHoldMs = await held();
const days: number[] = [];
for (const id of ids) {
  t0 = performance.now();
  R.dayRowsKept(seed, s, mem(id), NOW + 50 * 60_000);
  days.push(ms(t0));
  await settle();
}
out.daysAfterWarmMs = days;
}

t0 = performance.now();
Sg.detectSignals(seed, s, NOW - DAY, NOW + 180_000, [{ companyId: W.companies[0].id, at: new Date(NOW).toISOString(), amount: "$50M", round: "Series B" } as never]);
out.watchAtOnceMs = ms(t0);
out.watchAtOnceHoldMs = await held();
if (Sg2.detectSignalsSliced) {
t0 = performance.now();
await Sg.detectSignalsSliced(seed, s, NOW - DAY, NOW + 180_000, [{ companyId: W.companies[0].id, at: new Date(NOW).toISOString(), amount: "$50M", round: "Series B" } as never]);
out.watchSlicedMs = ms(t0);
out.watchSlicedHoldMs = await held();
}
clearInterval(tick);
out.rssMB = Math.round(process.memoryUsage().rss / 1048576);
console.log(JSON.stringify(out));
