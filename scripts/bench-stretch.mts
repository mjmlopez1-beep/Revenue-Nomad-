/**
 * The longest stretch of the server's thread inside Crystal Ball's whole-table passes, in steps, on a made-up world shaped
 * like production's table, under production's heap cap. Every name, company and token is made up; the folder is removed
 * at the end. No server, no real data.
 *
 *   NODE_OPTIONS=--max-old-space-size=1024 npx tsx scripts/bench-stretch.mts [--companies 20000] [--live-mb 600] [--check]
 *
 * Production (2026-12-21) froze 5 to 7 s at a time inside the passes in steps, or with "nothing timed", while the web
 * process's heap sat at 950 to 1,160 MB of its 1 GB cap. This world adds what production has beside the bench's table:
 * leaders read for every company with departures and arrivals, investor portfolios, the career feeds' counts and the size
 * bands, and `--live-mb` of other live objects held for the whole run (the process's other memos and the state's copies),
 * so the heap stands where production's did.
 *
 * Prints, per pass: its longest stretch between hand-backs and the step it was in; the longest hold of the thread (a 5 ms
 * timer's late wake-ups); and the garbage collector's full passes. --check exits 1 when any stretch or hold is over 200 ms.
 */
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FNS, makeWorld } from "./perf-world.mts";

const args = process.argv.slice(2);
const num = (k: string, d: number) => ((i) => (i >= 0 ? Number(args[i + 1]) || d : d))(args.indexOf(k));
const check = args.includes("--check");
const LIMIT = 200;
const N = num("--companies", 20000);
const W = makeWorld({ companies: N, history: true });
// People moves on, as production runs (RN_PEOPLE_MOVES=1): every member's moves are read in the watch's pass.
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off", RN_PEOPLE_MOVES: args.includes("--no-people-moves") ? "0" : "1" });
{
  const f = path.join(W.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  const now = Date.now();
  const DAY = 86_400_000;
  const at = new Date(now - DAY).toISOString();
  const seenAt = new Date(now - 5 * DAY).toISOString();
  const iso = (d: number) => new Date(now - d * DAY).toISOString();
  st.leaders = Object.fromEntries(W.companies.map((c, i) => [c.id, { team: true, teamAt: at, checkedAt: at, readAt: at, status: "found", ok: true, v: 4, functions: i % 3 ? {} : { [FNS[i % FNS.length]]: { kind: i % 2 ? "full-time" : "fractional", name: `Lead ${i}`, title: "VP" } } }]));
  st.leaderDepartures = W.companies.slice(0, 3000).map((c, i) => ({ companyId: c.id, fn: FNS[i % FNS.length], at: iso(i % 40), seenAt }));
  st.leaderArrivals = W.companies.slice(-3000).map((c, i) => ({ companyId: c.id, fn: FNS[i % FNS.length], at: iso(i % 40), level: "VP", kind: "full-time" }));
  // Investor portfolios: 400 firms of 60 companies each, some new in the last weeks.
  st.investors = {
    firms: Object.fromEntries(
      Array.from({ length: 400 }, (_, f) => [
        `f_${f}`,
        { id: `f_${f}`, name: `Made Up Capital ${f}`, website: `madeupcap${f}.example`, by: "seed", at: iso(200), companies: Array.from({ length: 60 }, (_, k) => ({ companyId: W.companies[(f * 61 + k * 7) % N].id, name: `Portfolio ${f}-${k}`, firstSeen: iso(k % 90) })) },
      ]),
    ),
  };
  // The career feeds' counts and the size bands, on a third of the table.
  st.salesBuild = Object.fromEntries(W.companies.filter((_, i) => i % 3 === 0).map((c, i) => [c.id, { rises: [{ at: iso(i % 30), from: 1, to: 3 }] }]));
  st.teamBuild = Object.fromEntries(W.companies.filter((_, i) => i % 3 === 1).map((c, i) => [c.id, { [FNS[i % FNS.length]]: { at: iso(i % 30), n: 4 } }]));
  st.headcount = Object.fromEntries(W.companies.filter((_, i) => i % 3 === 2).map((c, i) => [c.id, [{ at: iso(200), band: "11-50" }, { at: iso(i % 30), band: "51-200" }]]));
  writeFileSync(f, JSON.stringify(st));
}
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));

const T = await import("../lib/table");
const Sg = await import("../lib/radar/signals");
const St = await import("../lib/radar/steps");
const Slow = await import("../lib/slow");
const seed = await T.loadSeed();
const s = await T.loadState();
// The served state's graph and indexes are kept, as they are once the site has served a table.
await T.tableInternals.prepare(seed, s);

// Other live objects, held for the run: production's heap beside the passes.
const liveMb = num("--live-mb", 0);
const live: unknown[] = [];
for (let mb = 0; mb < liveMb; mb++) {
  const chunk: { a: number; b: string; c: number[] }[] = [];
  for (let i = 0; i < 6000; i++) chunk.push({ a: i, b: `x${mb}:${i}`, c: [i, mb] });
  live.push(chunk);
}

// --burst: production's 04:24 shape. A member's first table, then a commit that changes records, then twelve requests
// of that member at once (the table, its compact form, pipeline, peers, Today, the inbox, Warm paths' two reads, the
// activity, the Google status, Crystal Ball, Fractionals on Home). Each one's time, and the longest hold of the thread.
if (args.includes("--burst")) {
  const tok = W.ACTIVE[0].token;
  const R = await import("../lib/radar/index");
  const calls: [string, () => Promise<unknown>][] = [
    ["table", () => T.buildView(tok)],
    ["compact", () => T.buildView(tok)],
    ["pipeline", async () => (await import("../lib/pipelineActions")).pipelineViewFor(tok)],
    ["peers", async () => (await import("../lib/peers")).peersHome(tok)],
    ["today", async () => (await import("../lib/today")).todayView(tok)],
    ["inbox", async () => (await import("../lib/inbox")).inboxFor(tok)],
    ["paths", async () => (await import("../lib/paths")).pathsView(tok)],
    ["warm", async () => (await import("../lib/paths/ways")).warmView(tok)],
    ["activity", async () => (await import("../lib/close/server")).activityView(tok, "")],
    ["google", async () => (await import("../lib/google")).networkCounts(tok)],
    ["crystal", async () => (await import("../lib/movesView")).crystalPage(tok, null, "30d")],
    ["fractionals", async () => (await import("../lib/fractionals")).fractionalsHome(tok)],
  ];
  // The member has used the site already: every read once (the first after a start is waited for).
  for (const [, f] of calls) await f().catch(() => null);
  await R.crystalPublicIds(tok);
  await new Promise((r) => setTimeout(r, 500));
  const DAY = 86_400_000;
  const at = new Date().toISOString();
  await T.tableInternals.mutate((d) => {
    (d.leaderDepartures ??= []).push({ companyId: W.companies[123].id, fn: "Sales", at, seenAt: new Date(Date.now() - 20 * DAY).toISOString() } as never);
    d.values[`${W.companies[124].id}.industry`] = { value: "Fintech", status: "live", at, by: W.WRITER.id } as never;
  });
  let hold = 0;
  let last = performance.now();
  const tick = setInterval(() => {
    const t = performance.now();
    hold = Math.max(hold, t - last - 5);
    last = t;
  }, 5);
  const t0 = performance.now();
  const times = await Promise.all(calls.map(async ([name, f]) => {
    await f().catch((e) => console.error(name, e instanceof Error ? e.message : e));
    return [name, Math.round(performance.now() - t0)] as const;
  }));
  clearInterval(tick);
  console.log(JSON.stringify({ wallMs: Math.round(performance.now() - t0), longestHoldMs: Math.round(hold), each: Object.fromEntries(times) }));
  process.exit(0);
}

// --refresh-cpu <seconds>: a commit every 2 s (a fact, a departure, a company's leaders) and a member's Crystal Ball read
// every second, for that long; the process's CPU, the refreshes run, and the longest read. RN_PASS_REFRESH_GAP_MS sets
// the gap between refreshes.
const cpuAt = args.indexOf("--refresh-cpu");
if (cpuAt >= 0) {
  const R = await import("../lib/radar/index");
  const secs = Number(args[cpuAt + 1]) || 60;
  const DAY = 86_400_000;
  const m = T.memberByToken(seed, W.ACTIVE[0].token, s)!;
  const read = async () => {
    const t0 = performance.now();
    const sNow = await T.loadState();
    const me = T.memberByToken(seed, W.ACTIVE[0].token, sNow) ?? m;
    await R.warmCrystal(seed, sNow, me, Date.now());
    R.crystalCompanyIds(seed, sNow, me, Date.now());
    return performance.now() - t0;
  };
  const first = await read();
  const c0 = process.cpuUsage();
  const r0 = Sg.refreshStats().runs;
  const reads: number[] = [];
  let n = 0;
  const end = Date.now() + secs * 1000;
  const writer = (async () => {
    while (Date.now() < end) {
      const at = new Date().toISOString();
      const co = W.companies[(n * 97) % N].id;
      await T.tableInternals.mutate((d) => {
        if (n % 3 === 0) (d.leaderDepartures ??= []).push({ companyId: co, fn: FNS[n % FNS.length], at, seenAt: new Date(Date.now() - 20 * DAY).toISOString() } as never);
        else if (n % 3 === 1) d.values[`${co}.industry`] = { value: n % 2 ? "Fintech" : "SaaS", status: "live", at, by: W.WRITER.id } as never;
        else (d.leaders ??= {})[co] = { team: true, teamAt: at, checkedAt: at, readAt: at, status: "found", ok: true, v: 4, functions: {} } as never;
      });
      n++;
      await new Promise((r) => setTimeout(r, 2000));
    }
  })();
  const reader = (async () => {
    while (Date.now() < end) {
      reads.push(await read());
      await new Promise((r) => setTimeout(r, 1000));
    }
  })();
  await Promise.all([writer, reader]);
  const c = process.cpuUsage(c0);
  reads.sort((a, b) => a - b);
  console.log(JSON.stringify({ gapMs: Number(process.env.RN_PASS_REFRESH_GAP_MS ?? 30000), seconds: secs, commits: n, cpuSec: Math.round((c.user + c.system) / 1e5) / 10, cpuShare: Math.round(((c.user + c.system) / 1e6 / secs) * 100) / 100, refreshes: Sg.refreshStats().runs - r0, firstReadMs: Math.round(first), readP50: Math.round(reads[Math.floor(reads.length / 2)]), readMax: Math.round(reads.at(-1) ?? 0), stale: Sg.staleStats() }));
  process.exit(0);
}

// --prof <file>: one cold detect pass at once under the CPU profiler (and its time), then exit.
const profAt = args.indexOf("--prof");
if (profAt >= 0) {
  const { Session } = await import("node:inspector/promises");
  const session = new Session();
  session.connect();
  const NOWp = Date.now();
  const lo = Sg.detectCheck.wideFrom(NOWp);
  // Warm-up of what every pass shares (the read), so the profile is the pass itself.
  St.stepTimes(true);
  const t0w = performance.now();
  Sg.detectCheck.shared(seed, s, lo, NOWp);
  St.stepAt("end");
  console.error(`detect (wide, cold, at once): ${Math.round(performance.now() - t0w)} ms; steps ${JSON.stringify(St.stepTimes(false))}`);
  await session.post("Profiler.enable");
  await session.post("Profiler.setSamplingInterval", { interval: 200 });
  await session.post("Profiler.start");
  St.stepTimes(true);
  const t1 = performance.now();
  const n = Sg.detectCheck.shared(seed, s, lo, NOWp).length;
  const ms = Math.round(performance.now() - t1);
  St.stepAt("end");
  console.error(`steps: ${JSON.stringify(St.stepTimes(false))}`);
  const { profile } = await session.post("Profiler.stop");
  writeFileSync(args[profAt + 1], JSON.stringify(profile));
  const st = Sg.detectCheck.own(seed, s, lo, NOWp);
  console.error(`detect again (wide, read kept): ${ms} ms, ${n} signals (own ${st.length})`);
  process.exit(0);
}

let hold = 0;
let last = performance.now();
const tick = setInterval(() => {
  const n = performance.now();
  hold = Math.max(hold, n - last - 5);
  last = n;
}, 5);
const DAY = 86_400_000;
const NOW = Date.now() + 2 * 60_000;
Slow.watchGc();
const gc0 = Slow.gcStats();
St.stretchReset();
const t0 = performance.now();
// What production runs in steps: Crystal Ball's warm (every pass) and the watch's pass with a funding event.
await Sg.warmPasses(seed, s, NOW - 31 * DAY, NOW);
await Sg.detectSignalsSliced(seed, s, NOW - DAY, NOW, [{ companyId: W.companies[0].id, at: new Date(NOW).toISOString(), amount: "$50M", round: "Series B" } as never]);
const wallMs = Math.round(performance.now() - t0);
if (args.includes("--moves-alone")) {
  const Pm = await import("../lib/people/fromState");
  const t1 = performance.now();
  const n = Pm.peopleMoveFindings(seed, s, NOW, new Set()).length;
  console.error(`people moves at once: ${Math.round(performance.now() - t1)} ms, ${n} findings, ${T.tableInternals.memberIndex(seed, s).all.length} members`);
}
await new Promise((r) => setTimeout(r, 30));
clearInterval(tick);
const gc1 = Slow.gcStats();
const stretches = St.stretchStats();
const mem = process.memoryUsage();
const out = {
  companies: N,
  liveMb,
  heapMB: Math.round(mem.heapUsed / 1048576),
  wallMs,
  holdMs: Math.round(hold),
  stretches,
  gcMajor: { n: gc1.major.n - gc0.major.n, ms: gc1.major.ms - gc0.major.ms, max: gc1.major.max },
  gcMinor: { n: gc1.minor.n - gc0.minor.n, ms: gc1.minor.ms - gc0.minor.ms },
  kept: live.length,
};
console.log(JSON.stringify(out));
if (check) {
  const over = Object.entries(stretches).filter(([, t]) => t.max > LIMIT);
  if (over.length || out.holdMs > LIMIT) {
    console.error(`over ${LIMIT} ms: ${over.map(([k, t]) => `${k} ${t.max} ms at ${t.at}`).join(", ")}${out.holdMs > LIMIT ? `; longest hold ${out.holdMs} ms` : ""}`);
    process.exit(1);
  }
  console.error(`ok: every stretch and hold under ${LIMIT} ms`);
}
process.exit(0);
