/**
 * Warm paths hold no more the longer the server runs: an answer carried to a newer state never keeps the states before it
 * (lib/nearMemo.ts, lib/paths/index.ts foundFor, lib/paths/ways.ts cxOf).
 *
 *   npx tsx scripts/test-warm-memory.mts
 *
 * On 2026-12-22: the ways in carried from one state to the next were written into the next state's own memo. They hold the
 * state they were built on, whose memo held others from the state before it, and so on: every save made while members read
 * Warm paths left a whole old state behind for as long as the day lasted.
 *
 * In process, a made-up world (scripts/perf-world.mts), no server, no real data. The same members open Warm paths over and
 * over, each beside the one before them, a save after every read. After a full collection:
 *   1. The old states still held: a handful, however many there have been.
 *   2. The heap after three rounds more against the heap after the first two: level.
 */
import v8 from "node:v8";
import vm from "node:vm";
import { rmSync } from "node:fs";
import { makeWorld } from "./perf-world.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 600)}`}`);
};
v8.setFlagsFromString("--expose-gc");
const gc = vm.runInNewContext("gc") as () => void;
/** The heap after a full collection, a turn of the loop later: a WeakRef made or read in a task is held until the task ends. */
const heap = async () => {
  await new Promise((r) => setTimeout(r, 60));
  gc();
  gc();
  return process.memoryUsage().heapUsed / 1_048_576;
};

const W = makeWorld({ companies: 3000, history: true });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off", RN_PATHS: "on" });
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
const T = await import("../lib/table");
const P = await import("../lib/paths");
// The list of parts ways in never read (WARM_BLIND) is set by lib/paths/ways.ts, as on the server.
const { warmView } = await import("../lib/paths/ways");
const pub = Array.from({ length: 20 }, (_, k) => T.tableInternals.pubId(`c_pf${700 + k}`));
const members = W.ACTIVE.slice(1, 21);
const states: WeakRef<object>[] = [];
let n = 0;
async function round() {
  for (let k = 0; k < members.length; k++, n++) {
    // The one who just read reads again (their answer carried to this state), beside the next one (theirs worked out on it).
    for (const m of [members[(k + members.length - 1) % members.length], members[k]]) {
      await P.pathsView(m.token);
      await warmView(m.token);
    }
    states.push(new WeakRef(await T.loadState()));
    await T.perform(W.ACTIVE[0].token, { type: "follow", companyId: pub[n % 20], on: Math.floor(n / 20) % 2 === 0 } as never, "https://test.example.com");
  }
}
const carried0 = P.foundCarriedCount();
await round();
await round();
const early = await heap();
for (let k = 0; k < 3; k++) await round();
const late = await heap();
const alive = states.filter((w) => w.deref()).length;
const carried = P.foundCarriedCount() - carried0;
console.log(`  ${members.length} members, ${states.length} saves: ${early.toFixed(0)} MB after 2 rounds, ${late.toFixed(0)} MB after 5; ${alive} old states held; ${carried} answers carried`);
check("answers are still carried across the saves (what is checked here does happen)", carried >= states.length / 2, { carried });
check("the states left behind are let go: no more than 14 held after 100 saves", alive <= 14, { alive, of: states.length });
check("three more rounds of the same members hold no more than 10 MB more", late - early < 10, { early, late });
// A job has saved while nobody was here: the server makes the members' own pages again behind any page (lib/warm.ts keepRecent), so the first one back does not wait for theirs (2026-12-25: 2.7 s).
{
  const { keepRecent } = await import("../lib/warm");
  const { carriedCounts } = await import("../lib/paths/ways");
  const m = members[3];
  type Held = { seen: Record<string, string>; values: Record<string, { value: string; at: string }> };
  const save = (f: (s: Held) => void) => T.tableInternals.mutate((s: unknown) => f(s as Held));
  const key = Object.keys((await T.loadState()).values).find((k) => /employees/.test(k))!;
  // What a job writes (a fact), then what the visit itself writes (seen): theirs is found again only when it was made after the first.
  const back = async (kept: boolean) => {
    await save((s) => void (s.seen[m.id] = new Date().toISOString()));
    await warmView(m.token);
    await save((s) => void (s.values[key] = { ...s.values[key], at: new Date(Date.now() + n++).toISOString() }));
    if (kept) await keepRecent(() => false);
    await save((s) => void (s.seen[m.id] = new Date(Date.now() + n++).toISOString()));
    const was = carriedCounts().warm;
    await warmView(m.token);
    return carriedCounts().warm > was;
  };
  // Its waits never hold a process open, so the check does.
  const open = setInterval(() => {}, 1000);
  const [without, with_] = [await back(false), await back(true)];
  check("after a job's save the own pages of a member seen last are made before they come back, and not left to them", !without && with_, { without, with_ });
  clearInterval(open);
}
console.log(`warm-memory: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
