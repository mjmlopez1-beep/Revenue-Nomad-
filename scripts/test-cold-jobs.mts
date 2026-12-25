/**
 * On a cold start (no pass worked out yet), no scheduled job and no synchronous reader of a member's Crystal Ball works
 * a whole pass out at once on the thread (2026-12-22 12:40:50: POST /api/table/jobs held it 6.9 s, a cold detect pass
 * inside Crystal Ball inside Google's companies). RN_STRICT_PASSES=1: a pass worked out at once on a served state throws;
 * the count of them (passStats().cold) must stay 0.
 *
 * Made-up world (scripts/perf-world.mts) with the switches production runs (Google network, people moves, signals,
 * workflows, keepsakes), in process, no server, no real data.
 *
 *   npx tsx scripts/test-cold-jobs.mts
 */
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
Object.assign(process.env, W.env("http://127.0.0.1:1"), {
  RN_SLOW: "off",
  RN_STRICT_PASSES: "1",
  RN_PASS_STALE_MIN_MS: "0",
  RN_GOOGLE: "1",
  RN_PEOPLE_MOVES: "1",
  RN_SIGNALS: "on",
  RN_WORKFLOWS: "on",
  RN_KEEPSAKES: "on",
  RN_PATHS: "on",
});
const now = Date.now();
const iso = (d: number) => new Date(now - d * 86_400_000).toISOString();
{
  const f = path.join(W.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  st.leaders = Object.fromEntries(W.companies.slice(0, 600).map((c, i) => [c.id, { team: true, teamAt: iso(1), checkedAt: iso(1), readAt: iso(1), status: "found", ok: true, v: 4, functions: i % 3 ? {} : { [FNS[i % FNS.length]]: { kind: "fractional", name: `Lead ${i}`, title: "VP" } } }]));
  st.leaderDepartures = W.companies.slice(0, 200).map((c, i) => ({ companyId: c.id, fn: FNS[i % FNS.length], at: iso(i % 30), seenAt: iso(45) }));
  // Every signed-in member's Google network: contacts at companies on file.
  st.network = Object.fromEntries(
    W.ACTIVE.map((a, k) => [
      a.id,
      { con: { at: iso(1), unmatched: 0, real: 3, companies: Object.fromEntries(W.companies.slice(k * 40, k * 40 + 40).map((c, j) => [c.id, { people: [{ key: `p${k}_${j}@co${j}.example`, name: `Made Up Person ${k}-${j}`, email: `p${k}_${j}@co${j}.example`, saved: true, src: ["con"] }], contacts: 1 }])) } },
    ]),
  );
  writeFileSync(f, JSON.stringify(st));
}
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));

const T = await import("../lib/table");
const Sg = await import("../lib/radar/signals");
const R = await import("../lib/radar/index");
const seed = await T.loadSeed();
const s = await T.loadState();
const m = T.memberByToken(seed, W.ACTIVE[0].token, s)!;
const cold = () => Sg.passStats();

// 1. On the cold start a synchronous read that skipped its warm is refused (the check bites); one through the async route
//    (contactsReady: warm in steps, then read) works nothing out at once, and the synchronous readers after it neither.
{
  const c0 = cold().cold;
  let err: unknown = null;
  try {
    R.crystalCompanyIds(seed, s, m, Date.now());
  } catch (e) {
    err = e instanceof Error ? e.message : e;
  }
  check("cold start, an unwarmed synchronous read of Crystal Ball: refused", cold().cold > c0 && String(err).includes("cold pass"), { err, cold: cold().cold - c0 });
}
// 2. Every scheduled job and the due work beside them, on a new state (a commit) with nothing warmed before it, as
//    POST /api/table/jobs runs them on a start.
{
  await T.tableInternals.mutate((d) => void (d.leaderDepartures ??= []).push({ companyId: W.companies[5].id, fn: "Sales", at: new Date().toISOString(), seenAt: iso(20) } as never));
  const c0 = cold().cold;
  const J = await import("../lib/jobs");
  const errors: string[] = [];
  const err0 = console.error;
  console.error = (...a: unknown[]) => void errors.push(a.map((x) => (x instanceof Error ? x.message : String(x))).join(" ").slice(0, 200));
  try {
    await J.schedulerTick(Date.now());
    await J.fastTick(Date.now());
  } finally {
    console.error = err0;
  }
  const coldErrors = errors.filter((e) => e.includes("cold pass"));
  check("every scheduled job and the due work: no pass worked out at once", cold().cold === c0 && !coldErrors.length, { cold: cold().coldKeys, coldErrors });
}

// The async route and the synchronous readers after it.
{
  const c0 = cold().cold;
  let err: unknown = null;
  try {
    await (await import("../lib/paths")).contactsReady(seed, s, m);
  } catch (e) {
    err = e instanceof Error ? e.message : e;
  }
  check("a state never warmed, a member's contacts through contactsReady (grow, pods): no pass worked out at once", cold().cold === c0 && !err, { err, keys: cold().coldKeys });
}
const sync: [string, () => unknown][] = [
  ["Google's companies for a member", async () => (await import("../lib/google")).companiesOf(seed, s, s.network?.[m.id] as never, Date.now(), m)],
  ["a member's contacts (Warm paths, peers, grow)", async () => (await import("../lib/paths")).contactsOf(seed, s, m)],
  ["Crystal Ball's companies", () => R.crystalCompanyIds(seed, s, m, Date.now())],
  ["Crystal Ball's rows", () => R.crystalRowsOf(seed, s, m, Date.now())],
  ["ways in found for a member", async () => (await import("../lib/paths")).foundFor(seed, s, m, Date.now())],
];
for (const [name, f] of sync) {
  const c0 = cold().cold;
  let err: unknown = null;
  try {
    await f();
  } catch (e) {
    err = e instanceof Error ? e.message : e;
  }
  check(`warmed, ${name}: no pass worked out at once`, cold().cold === c0 && !err, { err, keys: cold().coldKeys });
}

// The log's count of a member's network (lib/paths/gaps.ts): made from what their own read worked out on this state, never a pass of its own.
{
  const G = await import("../lib/paths/gaps");
  const P = await import("../lib/paths");
  const c0 = cold().cold;
  const before = G.gapsSoFar().members;
  const other = T.memberByToken(seed, W.ACTIVE[1].token, s)!;
  await G.noteGaps(seed, s, other, Date.now(), 0);
  const unread = G.gapsSoFar().members;
  await P.foundReady(seed, s, m);
  await G.noteGaps(seed, s, m, Date.now(), 0);
  const one = G.gapsSoFar();
  await G.noteGaps(seed, s, m, Date.now(), 0);
  check("the network count: a member whose pages were not read is not worked out for it", unread === before);
  check("the network count: a member who was read is counted once, no pass worked out", one.members === before + 1 && G.gapsSoFar().members === before + 1 && one.placed > 0 && cold().cold === c0, { one, keys: cold().coldKeys });
  check("the network count is never run from instrumentation.ts, whose modules would load the state a second time", !readFileSync(path.join(import.meta.dirname, "../instrumentation.ts"), "utf8").includes("paths/gaps"));
}

// 3. Once warmed, the same reads give the member's real Crystal Ball (the answer from before is never kept).
{
  const s2 = await T.loadState();
  const m2 = T.memberByToken(seed, W.ACTIVE[0].token, s2)!;
  await R.warmCrystal(seed, s2, m2, Date.now());
  const a = JSON.stringify([...R.crystalCompanyIds(seed, s2, m2, Date.now())].sort());
  const b = JSON.stringify([...new Set([...R.dayRowsFresh(seed, s2, m2, Date.now()).byDay.values()].flatMap((rows) => rows.map((x) => x.c)))].sort());
  check("warmed: Crystal Ball's companies equal one worked out fresh", a === b);
}

console.log(`cold-jobs: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
