/**
 * Home's day holds no more memory the more members open it (lib/dayList.ts, lib/peers.ts homeTies, lib/company/records.ts).
 *
 *   npx tsx scripts/test-day-memory.mts
 *
 * What is kept for a member across commits must be facts alone. On 2026-12-22 the ties kept for "Your Fractional Network"
 * held a function, and with it each member's whole context and an old copy of the state: about 3 MB a member, up to 500 of
 * them, and a server capped at 640 MB died within seconds of ordinary reads of Home. The burst suite could not see it: it
 * reads as one member and never opens Home's day.
 *
 * In process, a made-up world (scripts/perf-world.mts), no server, no real data. After a full collection each time:
 *   1. What the ties kept for every member hold, by letting go of them.
 *   2. The heap once every member has read Home twice, saves between, against the heap once half of them had read it.
 *   3. The same for company records; for both, the old states still held.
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
const heap = () => {
  gc();
  gc();
  return process.memoryUsage().heapUsed / 1_048_576;
};

const W = makeWorld({ companies: 6000, history: true });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off", RN_PATHS: "on" });
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
const T = await import("../lib/table");
const { homeDay } = await import("../lib/dayList");
const { forgetTies } = await import("../lib/peers");
const { companyRecords } = await import("../lib/company/records");
const pub = Array.from({ length: 60 }, (_, k) => T.tableInternals.pubId(`c_pf${700 + k}`));
const members = W.ACTIVE.slice(1);
const save = (k: number) => T.perform(W.ACTIVE[0].token, { type: "follow", companyId: pub[k % 20], on: k % 2 === 0 } as never, "https://test.example.com");

/** Each member's read, a save every third (so each few members read a state of their own). The states read, held weakly. */
async function round(read: (token: string, k: number) => Promise<unknown>, from: number, to: number): Promise<WeakRef<object>[]> {
  const states: WeakRef<object>[] = [];
  for (let k = from; k < to; k++) {
    await read(members[k].token, k);
    states.push(new WeakRef(await T.loadState()));
    if (k % 3 === 2) await save(k);
  }
  return states;
}
const MB = 12;
// 1. What the ties kept for every member hold, by letting go of them: each member read once, on states long left behind.
{
  await save(0);
  await round((t) => homeDay(t, "UTC"), 0, members.length);
  await save(1);
  await new Promise((r) => setTimeout(r, 50));
  const kept = heap();
  forgetTies();
  const without = heap();
  const each = ((kept - without) * 1024) / members.length;
  console.log(`  the ties kept for ${members.length} members: ${(kept - without).toFixed(1)} MB, ${each.toFixed(0)} KB each`);
  check("the ties kept for a member hold facts alone: under 200 KB each", each < 200, { kept, without });
}
// 2 and 3. Home's day and company records, member after member.
for (const [name, read] of [
  ["Home's day", (t: string) => homeDay(t, "UTC")],
  ["company records", (t: string, k: number) => companyRecords(t, pub.slice(k % 40, (k % 40) + 10), { tz: "UTC" })],
] as const) {
  const n = members.length;
  const half = Math.floor(n / 2);
  await save(0);
  await round(read, 0, half);
  const at = heap();
  const states = await round(read, half, n);
  states.push(...(await round(read, 0, n)));
  await save(1);
  // A turn of the loop: a WeakRef made or read in a task is held until the task ends.
  await new Promise((r) => setTimeout(r, 50));
  const end = heap();
  const alive = new Set(states.map((w) => w.deref()).filter(Boolean)).size;
  const read3 = new Set(states).size;
  console.log(`  ${name}: ${half} members ${at.toFixed(0)} MB, ${n} members read twice ${end.toFixed(0)} MB, ${alive} old states held of ${Math.ceil(read3 / 3)}`);
  check(`${name}: twice the members, no more than ${MB} MB more held`, end - at < MB, { at, end });
  check(`${name}: the states left behind are let go (8 at most, lib/paths/ways.ts CARRY_PINNED)`, alive <= 10, { alive });
}
console.log(`day-memory: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
