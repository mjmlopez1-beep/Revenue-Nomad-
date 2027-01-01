/**
 * No whole-table pass is ever worked out at once on a served state (lib/radar/signals.ts coldPass): every reader of a
 * member's Crystal Ball warms its passes in steps first, at the moment it reads them. Under RN_STRICT_PASSES=1 a cold pass
 * throws, so each check below fails if any reader skipped the warm.
 *
 * Also: the passes of one minute survive a caller of the next minute (2026-12-22: they took turns wiping each other, and
 * four warms ran the same pass side by side), and one pass runs once however many callers ask at the same time.
 *
 * Made-up world (scripts/perf-world.mts), in process, no server, no real data.
 *
 *   npx tsx scripts/test-cold-passes.mts
 */
import { dice } from "./dice.mjs";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FNS, makeWorld } from "./perf-world.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 600)}`}`);
};

const W = makeWorld({ companies: 3000, history: true });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off", RN_PEOPLE_MOVES: "1", RN_STRICT_PASSES: "1", RN_PASS_REFRESH_GAP_MS: "0", RN_PASS_STALE_MIN_MS: "0" });
{
  const f = path.join(W.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  const now = Date.now();
  const at = new Date(now - 86_400_000).toISOString();
  st.leaders = Object.fromEntries(W.companies.map((c, i) => [c.id, { team: true, teamAt: at, checkedAt: at, readAt: at, status: "found", ok: true, v: 4, functions: i % 3 ? {} : { [FNS[i % FNS.length]]: { kind: i % 2 ? "full-time" : "fractional", name: `Lead ${i}`, title: "VP" } } }]));
  st.leaderDepartures = W.companies.slice(0, 300).map((c, i) => ({ companyId: c.id, fn: FNS[i % FNS.length], at: new Date(now - (i % 40) * 86_400_000).toISOString(), seenAt: new Date(now - 45 * 86_400_000).toISOString() }));
  // Seats whose end and status were written at different moments (which one dates the end depends on the window), and
  // seats whose start puts an adjacent hire's window opening in the last weeks (a reopen, its window's own).
  const { GAP_STARTS } = await import("../lib/radar/predict");
  const ym = (monthsBack: number) => new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() - monthsBack, 1)).toISOString().slice(0, 7);
  const DAY = 86_400_000;
  st.values ??= {};
  const by = W.WRITER.id;
  for (let i = 0; i < 240; i++) {
    const id = `e_pf${i * 3 + 1}`;
    if (i < 120) {
      st.values[`${id}.end`] = { value: ym(1), status: "live", at: new Date(now - (5 + (i % 60)) * DAY).toISOString(), by };
      st.values[`${id}.status`] = { value: "Ended", status: "live", at: new Date(now - (1 + (i % 9)) * DAY - i * 3_600_000).toISOString(), by };
    } else st.values[`${id}.start`] = { value: ym(GAP_STARTS[0] + (i % 7)), status: "live", at: new Date(now - 200 * DAY).toISOString(), by };
  }
  writeFileSync(f, JSON.stringify(st));
}
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));

const T = await import("../lib/table");
const R = await import("../lib/radar/index");
const Sg = await import("../lib/radar/signals");
const seed = await T.loadSeed();
const s = await T.loadState();
// 0. A state nobody has read yet: the pass builds its graph in steps (2026-12-23: in one piece it held the thread for over
// a second at 24,000 companies), and the graph is the one built whole.
{
  const I = T.tableInternals as { graph: typeof T.tableInternals.graph; graphSteps: typeof T.tableInternals.graphSteps };
  const { graph, graphSteps } = I;
  let steps = 0;
  let done = false;
  let whole = 0;
  I.graphSteps = function* (a, b) {
    const g = graphSteps(a, b);
    for (;;) {
      const r = g.next();
      if (r.done) return (done = true), r.value;
      steps++;
      yield;
    }
  };
  I.graph = (a, b) => (!done && whole++, graph(a, b));
  const now = Date.now();
  await Sg.detectSignalsSliced(seed, s, now - 86_400_000, now, [], { own: true });
  I.graph = graph;
  I.graphSteps = graphSteps;
  check("a pass on a state nobody has read builds its graph in steps, never in one piece", done && steps > 5 && !whole, { steps, done, whole });
  const stepped = graph(seed, s);
  const plain = graph(seed, { ...s });
  const flat = (g: typeof plain) => JSON.stringify([[...g.companies], [...g.engagements], [...g.contacts]]);
  check("the graph in steps is the graph built whole", stepped !== plain && plain.companies.size > 2000 && flat(stepped) === flat(plain), { companies: plain.companies.size });
}
const m = T.memberByToken(seed, W.ACTIVE[0].token, s)!;
const cold = () => Sg.passStats().cold;
const tryRead = async (name: string, f: () => unknown | Promise<unknown>) => {
  const c0 = cold();
  let err: unknown = null;
  try {
    await f();
  } catch (e) {
    err = e instanceof Error ? e.message : e;
  }
  check(`${name}: no pass worked out at once`, cold() === c0 && !(typeof err === "string" && err.startsWith("cold pass")), { err, keys: Sg.passStats().coldKeys });
};

// 1. Each reader, as the app calls it, on a fresh minute.
const NOW = Date.now();
await tryRead("Crystal Ball's public ids", () => R.crystalPublicIds(W.ACTIVE[0].token, NOW));
await tryRead("the Crystal Ball page", async () => (await import("../lib/movesView")).crystalPage(W.ACTIVE[1].token, null, "30d"));
await tryRead("Crystal Ball's page without a range", () => R.radarView(W.ACTIVE[2].token, null));
await tryRead("Home's day", async () => {
  const d = await (await import("../lib/dayList")).homeDay(W.ACTIVE[8].token, "UTC");
  if (!d) throw new Error("no day");
});
await tryRead("the company records", async () => (await import("../lib/company/records")).companyRecords(W.ACTIVE[2].token, [T.tableInternals.pubId("c_pf1"), T.tableInternals.pubId("c_pf3")], { tz: "UTC" }));
await tryRead("Fractionals", async () => (await import("../lib/fractionals")).fractionalsView(W.ACTIVE[3].token));
await tryRead("Fractionals on Home", async () => (await import("../lib/fractionals")).fractionalsHome(W.ACTIVE[4].token));
await tryRead("Peers", async () => (await import("../lib/peers")).peersView(W.ACTIVE[5].token));
await tryRead("Warm paths", async () => (await import("../lib/paths")).pathsView(W.ACTIVE[6].token));
await tryRead("an unlock from Crystal Ball", async () => {
  const ids = [...(await R.crystalPublicIds(W.ACTIVE[7].token))];
  if (ids.length) await T.perform(W.ACTIVE[7].token, { type: "unlock", entity: "company", id: ids[0], field: "identity", from: "crystal" } as never, "https://test.example.com");
});

// 2. A warm at the end of a minute and a read at the start of the next keep each other's passes.
{
  const s2 = await T.loadState();
  const minute = Math.floor(NOW / 60_000) * 60_000 + 10 * 60_000;
  const a = minute + 59_000;
  const b = minute + 60_500;
  await R.warmCrystal(seed, s2, m, a);
  await R.warmCrystal(seed, s2, m, b);
  const c0 = cold();
  let err: unknown = null;
  try {
    R.crystalCompanyIds(seed, s2, m, a);
    R.crystalCompanyIds(seed, s2, m, b);
  } catch (e) {
    err = e instanceof Error ? e.message : e;
  }
  check("a minute's passes survive the next minute's warm", cold() === c0 && !err, { err });
}

// 3. One pass however many callers ask at once.
{
  const s3 = await T.loadState();
  const t = Math.floor(NOW / 60_000) * 60_000 + 20 * 60_000;
  const b0 = Sg.passStats().builds;
  await Promise.all(W.ACTIVE.slice(0, 6).map((a) => R.warmCrystal(seed, s3, T.memberByToken(seed, a.token, s3)!, t)));
  const built = Sg.passStats().builds - b0;
  check("six members warming at once run each pass once", built <= 6, { built });
}

// 4. One pass for every window: each window read from the minute's widest pass is exactly its own pass, in the same order.
{
  const s4 = await T.loadState();
  const t = Date.now();
  const lo = Sg.detectCheck.wideFrom(t);
  const DAY = 86_400_000;
  const wins = [lo, lo + 1, t - 31 * DAY, t - 30 * DAY, t - 8 * DAY, t - 7 * DAY + 12345, t - DAY, t - 3_600_000, t - 60_000, t - 1, Math.floor(t / DAY) * DAY - 13 * DAY];
  const bad: number[] = [];
  let n = 0;
  for (const since of wins) {
    const a = JSON.stringify(Sg.detectCheck.own(seed, s4, since, t));
    const b = JSON.stringify(Sg.detectCheck.shared(seed, s4, since, t));
    n += a.length;
    if (a !== b) bad.push(Math.round((t - since) / 3_600_000));
  }
  check("every window from the shared pass equals its own pass", !bad.length && n > 1000, { hoursBack: bad, bytes: n });
  const kinds = new Set([...Sg.detectCheck.own(seed, s4, lo, t), ...Sg.detectCheck.own(seed, s4, t - 8 * DAY, t)].map((x) => (x.reopen ? "open" : x.kind)));
  check("the windows compared hold reopened hires and ended seats", kinds.has("open") && kinds.has("seat"), [...kinds]);
}

// 5. As of the hour: once each commit's refresh is in (lib/radar/signals.ts staleFor serves the pass from before until
// then), the app's pass equals a fresh pass worked out as of the same hour, after many commits carried forward (facts,
// departures, arrivals, a company's leaders, a seat ended, a sign-in); a fact written after the hour's start shows with
// the refresh, never an hour later.
const settled = async () => {
  const busy = () => Sg.refreshStats().running || Sg.refreshStats().waiting;
  for (let k = 0; k < 600; k++) {
    await new Promise((r) => setTimeout(r, 25));
    if (!busy()) {
      await new Promise((r) => setTimeout(r, 100));
      if (!busy()) return;
    }
  }
};
{
  const DAY = 86_400_000;
  const rnd = dice(7);
  const pick = <X,>(xs: X[]) => xs[Math.floor(rnd() * xs.length)];
  const ids = W.companies.map((c) => c.id);
  const bad: string[] = [];
  let shown = 0;
  for (let i = 0; i < 24; i++) {
    // Never across the turn of an hour: there the app rightly serves the hour before's answer until the refresh is in,
    // and the fresh pass beside it would be the new hour's.
    const left = 3_600_000 - (Date.now() % 3_600_000);
    if (left < 30_000) await new Promise((r) => setTimeout(r, left + 1_000));
    const kind = pick(["fact", "departure", "arrival", "leaders", "seen", "end"]);
    const at = new Date().toISOString();
    await T.tableInternals.mutate((d) => {
      const co = pick(ids);
      if (kind === "fact") d.values[`${co}.industry`] = { value: pick(["Fintech", "SaaS", "Healthcare"]), status: "live", at, by: W.WRITER.id } as never;
      else if (kind === "departure") (d.leaderDepartures ??= []).push({ companyId: co, fn: pick(FNS), at, seenAt: new Date(Date.now() - 20 * DAY).toISOString() } as never);
      else if (kind === "arrival") (d.leaderArrivals ??= []).push({ companyId: co, fn: pick(FNS), at, level: "VP", kind: "full-time" } as never);
      else if (kind === "leaders") (d.leaders ??= {})[co] = { team: true, teamAt: at, checkedAt: at, readAt: at, status: "found", ok: true, v: 4, functions: {} } as never;
      else if (kind === "end") {
        const e = `e_pf${Math.floor(rnd() * 2000) * 3 + 1}`;
        d.values[`${e}.status`] = { value: "Ended", status: "live", at, by: W.WRITER.id } as never;
      } else (d.seen ??= {})[W.ACTIVE[i % W.ACTIVE.length].id] = at;
    });
    const si = await T.loadState();
    await Sg.detectSignalsSliced(seed, si, Date.now() - DAY, Date.now());
    await settled();
    const t = Date.now();
    for (const since of [t - 31 * DAY, t - 7 * DAY, Math.floor(t / DAY) * DAY]) {
      const app = JSON.stringify(await Sg.detectSignalsSliced(seed, si, since, t));
      const fresh = JSON.stringify(Sg.detectCheck.asOf(seed, si, since, t));
      if (app !== fresh) bad.push(`${kind}@${Math.round((t - since) / DAY)}d`);
    }
    if (kind === "departure" && (await Sg.detectSignalsSliced(seed, si, t - DAY, t)).some((x) => x.kind === "departure" && x.at === at)) shown++;
  }
  check("24 commits carried forward: the app's pass equals a fresh pass as of the same hour", !bad.length, bad);
  check("a departure written after the hour's start shows with the refresh", shown > 0, { shown });
}

// 6. The runs that pick up where they stopped (the watch, the radar's runs: own: true) are gap-free: a run to t1 and a
// run from t1 to t2 hold every record signal of the window to t2 once, with a departure written between them.
{
  const DAY = 86_400_000;
  const t0 = Date.now() - 2 * DAY;
  const t1 = Date.now();
  const r1 = await Sg.detectSignalsSliced(seed, await T.loadState(), t0, t1, [], { own: true });
  await new Promise((r) => setTimeout(r, 5));
  const at = new Date().toISOString();
  await T.tableInternals.mutate((d) => void (d.leaderDepartures ??= []).push({ companyId: W.companies[7].id, fn: "Sales", at, seenAt: new Date(Date.now() - 20 * DAY).toISOString() } as never));
  await new Promise((r) => setTimeout(r, 5));
  const t2 = Date.now();
  const s6 = await T.loadState();
  const r2 = await Sg.detectSignalsSliced(seed, s6, t1, t2, [], { own: true });
  const RECORD = new Set(["adjacent", "role", "seat", "departure", "arrival", "sales-build", "team-build", "headcount", "gap"]);
  const k1 = new Set(r1.filter((x) => RECORD.has(x.kind) && !x.reopen).map((x) => x.key));
  const k2 = new Set(r2.filter((x) => RECORD.has(x.kind) && !x.reopen).map((x) => x.key));
  const both = [...k1].filter((k) => k2.has(k));
  const all = (await Sg.detectSignalsSliced(seed, s6, t0, t2, [], { own: true })).filter((x) => RECORD.has(x.kind) && !x.reopen).map((x) => x.key);
  const missed = all.filter((k) => !k1.has(k) && !k2.has(k));
  check("two runs back to back: no record signal twice, none missed, the new departure in the second", !both.length && !missed.length && r2.some((x) => x.kind === "departure" && x.at === at), { both: both.length, missed: missed.length });
}

// 7. The hour turns between a reader's warm and its read (2026-12-23, a server's log at the hour): the same moment then
// counted as an hour gone by, whose own pass nobody had warmed. The clock is moved here, never waited for.
{
  const real = Date.now;
  const HOUR = Sg.HOUR_MS;
  const turn = Sg.asOfOf(real()) + 2 * HOUR;
  let clock = turn;
  Date.now = () => clock;
  const warmed = async () => {
    const s7 = await T.loadState();
    const m7 = T.memberByToken(seed, W.ACTIVE[0].token, s7)!;
    const now = Date.now();
    return { s7, m7, now, warm: () => R.warmCrystal(seed, s7, m7, now), read: () => JSON.stringify([...R.crystalCompanyIds(seed, s7, m7, now)]) };
  };
  const tryRead = (f: () => string) => {
    const c0 = cold();
    try {
      return { ids: f(), cold: cold() - c0 };
    } catch (e) {
      return { ids: String((e as Error).message), cold: cold() - c0 };
    }
  };
  let n = 0;
  const commit = () => T.tableInternals.mutate((d) => void (d.values[`${W.companies[11 + n].id}.industry`] = { value: n++ % 2 ? "Fintech" : "SaaS", status: "live", at: new Date(real()).toISOString(), by: W.WRITER.id } as never));
  try {
    // The pass worked out for the state, then the turn.
    clock = turn - 50;
    await commit();
    const a = await warmed();
    await Sg.freshPasses(seed, a.s7, a.now);
    await a.warm();
    clock = turn + 50;
    const got = tryRead(a.read);
    clock = turn - 50;
    check("warmed before the hour turns, read after: the pass that was warmed, none worked out at once", got.cold === 0 && got.ids.length > 2 && got.ids === a.read(), got);
    // The warm answered from the state before's (as after most commits), then the turn.
    await commit();
    const b = await warmed();
    const served = Sg.staleStats().served;
    await b.warm();
    const before = Sg.staleStats().served > served;
    clock = turn + 50;
    const got2 = tryRead(b.read);
    check("warmed from the state before, read after the turn: no pass worked out at once", before && got2.cold === 0 && got2.ids.length > 2, { before, ...got2 });
    // The moment taken before the turn, the warm begun after it.
    clock = turn + HOUR - 50;
    await commit();
    const c = await warmed();
    clock = turn + HOUR + 50;
    await c.warm();
    const got3 = tryRead(c.read);
    check("a moment before the turn, warmed and read after it: no pass worked out at once", got3.cold === 0 && got3.ids.length > 2, got3);
    // A moment truly gone by still has a pass of its own: nothing dated after it.
    const past = clock - 3 * HOUR;
    const sPast = await T.loadState();
    const own = await Sg.detectSignalsSliced(seed, sPast, past - 2 * 86_400_000, past);
    check("a moment hours ago: its own pass, bounded by it", own.length > 0 && own.every((x) => x.atMs <= past) && JSON.stringify(own) === JSON.stringify(Sg.detectCheck.own(seed, sPast, past - 2 * 86_400_000, past)), { n: own.length });
  } finally {
    Date.now = real;
  }
}

console.log(`cold-passes: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
