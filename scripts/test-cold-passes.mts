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
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off", RN_PEOPLE_MOVES: "1", RN_STRICT_PASSES: "1" });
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

console.log(`cold-passes: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
