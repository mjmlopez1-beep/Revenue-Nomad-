/**
 * What Home's day (lib/dayList.ts, GET /api/table?home=1) costs the server, part by part, on the made-up world the speed work
 * uses (scripts/perf-world.mts: 20,000 companies). In process: no server, no network, no real data; the folder goes at the end.
 *
 *   npx tsx scripts/bench-day.mts [--companies 20000] [--rounds 5]
 *
 * cold    the first member's first day on a freshly started process: every whole-table pass is still to do
 * warm    another member's day right after: the table's passes are kept, only their own work is left
 * after   the same member's day after they saved something: a new state, so the day is worked out again
 */
import { rmSync } from "node:fs";
import { makeWorld } from "./perf-world.mts";

const num = (k: string, d: number) => ((i) => (i >= 0 ? Number(process.argv[i + 1]) || d : d))(process.argv.indexOf(k));
const ROUNDS = num("--rounds", 5);
/** --page: as Home itself asks, with the companies that fill the day (lib/todayLadder.ts). */
const PAGE = process.argv.includes("--page");
const W = makeWorld({ companies: num("--companies", 20000), history: true });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_PATHS: "on" });
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dataDir, { recursive: true, force: true }));

const T = await import("../lib/table");
const { homeDay } = await import("../lib/dayList");
const slow = await import("../lib/slow");
const note = console.log;
console.log = () => {};
await T.loadSeed();
await T.loadState();

const parts = ["pipeline", "picks", "week", "ways in", "warm", "network", "lists"];
type Row = Record<string, number>;
const run = async (token: string): Promise<Row> => {
  slow.slowReset();
  const t0 = performance.now();
  const d = await homeDay(token, "UTC", Date.now(), null, PAGE);
  const all = performance.now() - t0;
  const tot = slow.slowTotals();
  return { all, ...Object.fromEntries(parts.map((p) => [p, tot[`home ${p}`]?.ms ?? 0])), picks_n: d?.picks.length ?? -1, targets_n: d?.targets.length ?? -1 };
};
const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const show = (name: string, rows: Row[]) => {
  const all = mid(rows.map((r) => r.all));
  note(`${name.padEnd(7)} ${all.toFixed(0).padStart(6)} ms   ${parts.map((p) => `${p} ${mid(rows.map((r) => r[p])).toFixed(0)}`).join("  ")}   (${rows[0].picks_n} picks, ${rows[0].targets_n} targets)`);
};

const pro = W.ACTIVE.filter((_, i) => i % 3 === 2);
// Six targets each, as a member a few weeks in.
const add = async (token: string, k: number) => T.perform(token, { type: "pipeline.add", companyIds: Array.from({ length: 6 }, (_, n) => T.tableInternals.pubId(`c_pf${700 + k * 10 + n}`)), from: "crystal" } as never).catch((e: Error) => note(`add: ${e.message}`));
for (const [k, m] of pro.slice(0, ROUNDS + 1).entries()) await add(m.token, k);
show("cold", [await run(pro[0].token)]);
const warm: Row[] = [];
for (const m of pro.slice(1, ROUNDS + 1)) warm.push(await run(m.token));
show("warm", warm);
const after: Row[] = [];
for (let r = 0; r < ROUNDS; r++) {
  await T.perform(pro[0].token, { type: "follow", companyId: T.tableInternals.pubId(`c_pf${900 + r}`), on: true } as never).catch((e: Error) => note(`follow: ${e.message}`));
  after.push(await run(pro[0].token));
}
show("after", after);
process.exit(0);
