/**
 * Crystal Ball's shared passes from before, served while the newest state's are worked out (lib/radar/signals.ts
 * staleFor): under commits with readers at the same time nobody waits on a pass, once commits stop every reader reads a
 * pass equal to a fresh one, nothing that must not show a moment longer is served from before, and what a member
 * decides for themself is read from the current state on the very next read.
 *
 * Made-up world (scripts/perf-world.mts), in process, no server, no real data. RN_STRICT_PASSES=1: a pass worked out at
 * once on a served state throws.
 *
 *   npx tsx scripts/test-stale-passes.mts
 */
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FNS, makeWorld } from "./perf-world.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 1500)}`}`);
};

const W = makeWorld({ companies: 3000, history: true });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off", RN_STRICT_PASSES: "1", RN_PASS_REFRESH_GAP_MS: "2000", RN_PASS_STALE_MIN_MS: "0" });
{
  const f = path.join(W.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  const now = Date.now();
  const at = new Date(now - 86_400_000).toISOString();
  st.leaders = Object.fromEntries(W.companies.map((c, i) => [c.id, { team: true, teamAt: at, checkedAt: at, readAt: at, status: "found", ok: true, v: 4, functions: i % 3 ? {} : { [FNS[i % FNS.length]]: { kind: "fractional", name: `Lead ${i}`, title: "VP" } } }]));
  st.leaderDepartures = W.companies.slice(0, 300).map((c, i) => ({ companyId: c.id, fn: FNS[i % FNS.length], at: new Date(now - (i % 40) * 86_400_000).toISOString(), seenAt: new Date(now - 45 * 86_400_000).toISOString() }));
  writeFileSync(f, JSON.stringify(st));
}
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));

const T = await import("../lib/table");
const R = await import("../lib/radar/index");
const Sg = await import("../lib/radar/signals");
const seed = await T.loadSeed();
const DAY = 86_400_000;
const mutate = T.tableInternals.mutate;
const memberOf = async (i: number) => T.memberByToken(seed, W.ACTIVE[i].token, await T.loadState())!;
const parts = { prep: 0, warm: 0, read: 0 };
const idsNow = async (i: number) => {
  const s = await T.loadState();
  const m = T.memberByToken(seed, W.ACTIVE[i].token, s)!;
  let t = performance.now();
  await T.tableInternals.prepare(seed, s);
  parts.prep += performance.now() - t;
  t = performance.now();
  await R.warmCrystal(seed, s, m, Date.now());
  parts.warm += performance.now() - t;
  t = performance.now();
  const out = JSON.stringify([...R.crystalCompanyIds(seed, s, m, Date.now())].sort());
  parts.read += performance.now() - t;
  return out;
};
const freshIds = async (i: number) => {
  const s = await T.loadState();
  const m = T.memberByToken(seed, W.ACTIVE[i].token, s)!;
  return JSON.stringify([...new Set([...R.dayRowsFresh(seed, s, m, Date.now()).byDay.values()].flatMap((rows) => rows.map((x) => x.c)))].sort());
};
/** Until the refresh for the last commit is in: asked for by a read, none under way and none waiting for its gap (a pass from before is rightly served until then). */
const settle = async () => {
  await idsNow(0);
  const busy = () => Sg.refreshStats().running || Sg.refreshStats().waiting;
  for (let k = 0; k < 400; k++) {
    await new Promise((r) => setTimeout(r, 50));
    if (!busy()) {
      await new Promise((r) => setTimeout(r, 400));
      if (!busy()) return;
    }
  }
};

// The first pass after a start is worked out (and waited for) once.
await idsNow(0);

const waited0 = Sg.staleStats().waited;
/**
 * The time a reader is made to wait, by this process alone: what its thread worked (its own processor time) and what it lay idle (a timer, a
 * file). A clock on the wall also counts the time other programs on the machine had the processor, which says nothing about a read.
 */
const { performance: loop } = await import("node:perf_hooks");
const ownMs = (): number => {
  const c = (process as unknown as { threadCpuUsage(): { user: number; system: number } }).threadCpuUsage();
  return (c.user + c.system) / 1000 + loop.eventLoopUtilization().idle;
};
// 1. Random commits every 500 ms for 6 s, readers at the same time: none waits on a pass, none works one out at once.
{
  let stop = false;
  const ids = W.companies.map((c) => c.id);
  let n = 0;
  const writer = (async () => {
    while (!stop) {
      const at = new Date().toISOString();
      const co = ids[(n * 37) % ids.length];
      await mutate((d) => {
        if (n % 3 === 0) (d.leaderDepartures ??= []).push({ companyId: co, fn: FNS[n % FNS.length], at, seenAt: new Date(Date.now() - 20 * DAY).toISOString() } as never);
        else if (n % 3 === 1) d.values[`${co}.industry`] = { value: n % 2 ? "Fintech" : "SaaS", status: "live", at, by: W.WRITER.id } as never;
        else (d.leaders ??= {})[co] = { team: true, teamAt: at, checkedAt: at, readAt: at, status: "found", ok: true, v: 4, functions: {} } as never;
      });
      n++;
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  const waits: number[] = [];
  const wall: number[] = [];
  let errors = 0;
  const reader = async (i: number) => {
    while (!stop) {
      const [t0, own0] = [performance.now(), ownMs()];
      try {
        await idsNow(i);
      } catch {
        errors++;
      }
      waits.push(ownMs() - own0);
      wall.push(performance.now() - t0);
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  // The thread's CPU between two 5 ms ticks (process.threadCpuUsage): the longest stretch of work nothing else could
  // interleave with, read as CPU time, so a loaded runner that takes the CPU away does not count against it.
  let cpuMax = 0;
  let lastCpu = process.threadCpuUsage();
  const tick = setInterval(() => {
    const c = process.threadCpuUsage();
    cpuMax = Math.max(cpuMax, (c.user + c.system - lastCpu.user - lastCpu.system) / 1000);
    lastCpu = c;
  }, 5);
  const readers = [0, 1, 2, 3].map(reader);
  await new Promise((r) => setTimeout(r, 6000));
  stop = true;
  await Promise.all([writer, ...readers]);
  clearInterval(tick);
  waits.sort((a, b) => a - b);
  wall.sort((a, b) => a - b);
  const p95 = waits[Math.floor(waits.length * 0.95)] ?? 0;
  const p95Wall = wall[Math.floor(wall.length * 0.95)] ?? 0;
  check("under commits every 500 ms: no read works a pass out at once", errors === 0 && Sg.passStats().cold === 0, { errors, cold: Sg.passStats().coldKeys });
  check("under commits: passes from before were served, and refreshed at most every gap", Sg.staleStats().served > 0 && Sg.refreshStats().runs <= Math.ceil(6000 / 2000) + 2, { stale: Sg.staleStats(), refresh: Sg.refreshStats(), commits: n });
  console.log(`reads under commits: p95 ${Math.round(p95)} ms of this process (${Math.round(p95Wall)} ms on the wall), max ${Math.round(waits.at(-1) ?? 0)} ms over ${waits.length}; time in the state's graph ${Math.round(parts.prep)} ms, the warm ${Math.round(parts.warm)} ms, the read ${Math.round(parts.read)} ms`);
  check("under commits: no reader waited on a whole pass", Sg.staleStats().waited === waited0, { waited: Sg.staleStats().waited - waited0 });
  console.log(`longest stretch of the thread's CPU under commits: ${Math.round(cpuMax)} ms`);
  check("under commits: no stretch of the thread's CPU over 250 ms (4 readers, a commit every 500 ms)", cpuMax < 250, { cpuMaxMs: Math.round(cpuMax), p95WallMs: Math.round(p95Wall) });
  check("under commits: a reader's 95th percentile under 400 ms of this process's own time (4 readers, a commit every 500 ms)", p95 < 400, { p95: Math.round(p95), max: Math.round(waits.at(-1) ?? 0), reads: waits.length });
}

// 2. Once commits stop: every reader's answer equals one worked out fresh, and the pass equals a fresh pass.
{
  await settle();
  const s = await T.loadState();
  const t = Date.now();
  const [was, wasRefresh] = [Sg.staleStats(), Sg.refreshStats()];
  const app = JSON.stringify(await Sg.detectSignalsSliced(seed, s, t - 31 * DAY, t));
  const fresh = JSON.stringify(Sg.detectCheck.asOf(seed, s, t - 31 * DAY, t));
  // This failed once and never again: a failure says which pass, at what minute and for which version, whether it was one from before, and where it differs.
  let at = 0;
  if (app !== fresh) while (app[at] === fresh[at]) at++;
  check("commits stopped: the pass served equals a fresh pass as of the hour", app === fresh, {
    pass: "signals of the last 31 days", minute: new Date(t).toISOString().slice(0, 16), endMinute: new Date().toISOString().slice(0, 16),
    version: T.viewVersion(s), versionNow: T.viewVersion(await T.loadState()), staleBefore: was, staleAfter: Sg.staleStats(), refreshBefore: wasRefresh, refreshAfter: Sg.refreshStats(),
    lengths: [app.length, fresh.length], served: app.slice(Math.max(0, at - 80), at + 120), fresh: fresh.slice(Math.max(0, at - 80), at + 120),
  });
  const same = [];
  for (const i of [0, 1, 2, 3]) same.push((await idsNow(i)) === (await freshIds(i)));
  check("commits stopped: each member's Crystal Ball equals one worked out fresh", same.every(Boolean), same);
}

// 3. Never served from before, on the very next read: each case equals a fresh answer and read no pass from before.
const unsafe: [string, (d: never) => void][] = [
  ["a member's closure", (d: any) => void ((d.closures ??= {})[W.ACTIVE[9].id] = { at: new Date().toISOString(), purgeAt: new Date(Date.now() + 30 * DAY).toISOString(), by: "member" })],
  ["a firm put in review", (d: any) => void (d.firmReview ??= []).push({ companyId: W.companies[3].id, at: new Date().toISOString(), why: "test" })],
  ["a name taken down", (d: any) => void ((d.names ??= { removed: {} }).removed = { ...(d.names.removed ?? {}), e_pf4: { at: new Date().toISOString(), how: "takedown" } })],
  ["an opt-out of a company's leaders", (d: any) => void ((d.leadersRemoved ??= {})[W.companies[5].id] = ["Sales"])],
  ["a privacy setting (a hidden name)", (d: any) => void ((d.profiles[W.ACTIVE[8].id] ??= {}).nameHidden = true)],
  ["a company removed", (d: any) => void (d.companies = (d.companies ?? []).filter((c: { id: string }) => c.id !== "c_stale_tmp"))],
  ["a company merged", (d: any) => void (d.companyMerges ??= []).push({ from: W.companies[30].id, into: W.companies[31].id, at: new Date().toISOString(), by: W.WRITER.id })],
];
// A company on file to remove.
await mutate((d: any) => void (d.companies ??= []).push({ id: "c_stale_tmp", name: "Stale Tmpco", by: W.WRITER.id, at: new Date().toISOString() }));
for (const [name, write] of unsafe) {
  // A record change first, so a pass from before would differ from a fresh one.
  await mutate((d: any) => void (d.leaderDepartures ??= []).push({ companyId: W.companies[11].id, fn: "Finance", at: new Date().toISOString(), seenAt: new Date(Date.now() - 20 * DAY).toISOString() }));
  await settle();
  const before = await T.loadState();
  await mutate(write as never);
  const after = await T.loadState();
  const st0 = Sg.staleStats().served;
  const safe = Sg.staleSafe(seed, before, after);
  const a = await idsNow(0);
  check(`${name}: never served from before, the next read equals a fresh one`, !safe && Sg.staleStats().served === st0 && a === (await freshIds(0)), { safe, stale: Sg.staleStats().served - st0 });
}

// 4. A member's own acts: served from before (the shared passes), and read from the current state on the very next read.
const own: [string, (d: any) => void][] = [
  ["their function", (d) => void (d.profiles[W.ACTIVE[0].id] = { ...d.profiles[W.ACTIVE[0].id], function: FNS[(FNS.indexOf(d.profiles[W.ACTIVE[0].id]?.function) + 1) % FNS.length] })],
  ["their ideal client", (d) => void (d.profiles[W.ACTIVE[0].id] = { ...d.profiles[W.ACTIVE[0].id], icp: { industries: ["Fintech"], employees: [], revenue: [], countries: [] } })],
  ["an unlock", (d) => void ((d.unlocks ??= {})[`${W.companies[20].id}.identity`] = [W.ACTIVE[0].id])],
  ["a target in their pipeline", (d) => void ((d.pipeline ??= {})[W.ACTIVE[0].id] = { entries: [{ id: "plx1", companyId: W.companies[21].id, stage: "reach", at: new Date().toISOString(), dates: {} }] })],
];
for (const [name, write] of own) {
  await settle();
  const before = await T.loadState();
  await mutate(write as never);
  const after = await T.loadState();
  const safe = Sg.staleSafe(seed, before, after);
  const a = await idsNow(0);
  check(`${name}: shared passes kept, the member's Crystal Ball from the current state on the next read`, safe && a === (await freshIds(0)), { safe });
}

console.log(`stale-passes: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
