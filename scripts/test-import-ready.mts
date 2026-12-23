/**
 * Right after a member imports their connections, their ways in are ready before Home asks, and nobody else waits for it
 * (lib/paths/index.ts foundReady; owner's coordinator, 2026-12-22).
 *
 *   npx tsx scripts/test-import-ready.mts
 *
 * In process, a made-up world (scripts/perf-world.mts), no server, no real data. A member imports 3,000 connections:
 *   1. The import's own answer leaves the ways in worked out: Home's read after it does no matching.
 *   2. The match runs in slices: many short stretches, never the whole of it at once.
 *   3. Three reads at once work it out once.
 *   4. Sliced or at once, the ways in are the same, word for word.
 */
import { rmSync } from "node:fs";
import { makeWorld } from "./perf-world.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 600)}`}`);
};
const W = makeWorld({ companies: 7400, history: true });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off", RN_PATHS: "on" });
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));

const T = await import("../lib/table.ts");
const P = await import("../lib/paths/index.ts");
await import("../lib/paths/ways.ts");
const { todayView } = await import("../lib/today.ts");
const Steps = await import("../lib/radar/steps.ts");
const seed = await T.loadSeed();
const cos = W.companies as { fields: { name: string } }[];
await todayView(W.ACTIVE[0].token, null);

const csvOf = (who: number, n = 3000) =>
  "First Name,Last Name,URL,Email Address,Company,Position,Connected On\n" +
  Array.from({ length: n }, (_, k) => `First${k},Last${who}x${k},https://www.linkedin.com/in/p${who}-${k},,${cos[(k * 7 + who) % cos.length].fields.name},${["CEO", "VP Sales", "Engineer", "Head of People"][k % 4]},0${1 + (k % 9)} Jan 202${k % 6}`).join("\n");
/** The ways in, as plain words. */
const said = (f: ReturnType<typeof P.foundFor>) => JSON.stringify([[...f.byCompany], [...f.byContact], [...f.contacts], [...f.lockedWays], f.matched, f.byLink]);
const found = () => Steps.stretchStats().found ?? { n: 0, max: 0, at: "" };

const me = W.ACTIVE[3];
await P.importConnections(me.token, csvOf(3, 40)); // the first run compiles the code: not measured
Steps.stretchReset();
await P.importConnections(me.token, csvOf(3));
const imported = found();
console.log(`  the match of 3,000 connections: ${imported.n} stretches, the longest ${imported.max} ms at ${imported.at}`);
check("the import works its ways in out in slices, not all at once", imported.n >= 2, imported);
Steps.stretchReset();
await todayView(me.token, null);
check("Home right after the import does no matching: it is ready", found().n === 0, found());

const s = await T.loadState();
const m = T.memberByToken(seed, me.token, s)!;
const now = Date.now();
check("the import placed them (the check can fail)", P.foundFor(seed, s, m, now).contacts.size > 500, { on: P.foundFor(seed, s, m, now).contacts.size, ways: P.foundFor(seed, s, m, now).byCompany.size, locked: P.foundFor(seed, s, m, now).lockedWays.size });

// A copy of the state is a state of its own: nothing is kept for it.
const { cloneSliced } = await import("../lib/stateCopy.ts");
const [a, b] = [await cloneSliced(s), await cloneSliced(s)];
Steps.stretchReset();
await Promise.all([P.foundReady(seed, a, m, now), P.foundReady(seed, a, m, now), P.foundReady(seed, a, m, now)]);
const three = found().n;
Steps.stretchReset();
await P.foundReady(seed, b, m, now);
check("three reads at once work it out once", three > 0 && three <= found().n * 2, { three, one: found().n });
const c = await cloneSliced(s);
check("in slices or at once, the ways in are the same", said(P.foundFor(seed, a, m, now)) === said(P.foundFor(seed, c, m, now)));
Steps.stretchReset();
await P.foundReady(seed, s, T.memberByToken(seed, W.members[60].token, s)!, now);
check("a member with no contacts costs nothing", found().n === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
