/**
 * The connector at work beside everybody else, in one process: ten calls side by side from three members, a page opened
 * meanwhile, and one member's assistant paging through the companies as it was seen live (45 calls, up to five side by side).
 *   cd <copy> && node --import tsx <this> --world <folder> [--env '{"K":"V"}']
 */
import { rmSync, statSync } from "node:fs";
import path from "node:path";
import { ROOT, arg, has, openWorld, p95, planOf, profiled, str, watch, type Hold } from "./world.mts";
const W = await openWorld(str("--world"));
const N = W.companies.length;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
Object.assign(process.env, W.env, JSON.parse(str("--env", "{}")));
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const quietLog = console.log;
const said: string[] = [];
console.log = (...a: unknown[]) => (/^(leaders:|kept passes|loop|slow|state:)/.test(String(a[0])) ? void said.push(String(a[0])) : quietLog(...a));
const { connector } = await import("./calls.mts");
const C = await connector();
const L = (x: string) => import(path.join(ROOT, x));
const T = await L("lib/table.ts");
const G = await L("lib/targetsPage.ts");
const D = await L("lib/dayList.ts");
const P = await L("lib/paths/index.ts");
const Pa = await L("lib/pipelineActions.ts");
const { targetsAsk } = await L("app/post/ui3/targetsModel.ts");
const seed = await T.loadSeed();
await T.loadState();
await T.tableInternals.prepare(seed, await T.loadState());
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const somebodySaves = () => T.tableInternals.mutate((d: any) => void (d.values[`${W.companies[(++n * 37) % N].id}.customerSize`] = { value: ["SMB", "Mid-market"][n % 2], by: W.WRITER.id, at: new Date().toISOString(), status: "live" }));
const holdWords = (hs: Hold[]) => { const byWall = [...hs].sort((a, b) => b.ms - a.ms), byCpu = [...hs].sort((a, b) => b.cpu - a.cpu); return `longest hold ${Math.round(byWall[0]?.ms ?? 0)} ms (${Math.round(byCpu[0]?.cpu ?? 0)} of processor), ${hs.filter((h) => h.cpu >= 100).length} of 100 ms or more`; };
/** --why: what was in the longest holds, and what the thread did over the whole run. */
const looked = async <T,>(f: () => Promise<T>, whole = false) => {
  if (!has("--why")) return { ...(await watch(f)), says: [] as string[] };
  const r = await profiled(f, 3);
  return { ...r, says: [...r.why.filter((_, i) => r.holds[i].cpu >= 80 || r.holds[i].ms >= 90), ...(whole ? [r.all] : [])] };
};
const A = W.ACTIVE;
console.log(`${N} companies, state ${W.size.toFixed(1)} MB; node ${process.version}`);
/* What everyone shares and each of the members' own lists get made first: the server has been up for a while. */
const co = JSON.parse((await C.call(A[2], "search_companies", { limit: 5 })).text).companies.map((c: any) => c.id);
const TEN: [number, string, unknown][] = [
  [2, "search_companies", {}], [2, "search_companies", { offset: 10 }], [2, "search_companies", { industry: ["Enterprise Software"], hq: "Texas", limit: 25 }], [2, "get_company", { company: co[1] }],
  [5, "search_companies", { query: "labs texas", limit: 25 }], [5, "my_account", {}], [5, "ways_in", { company_id: co[2] }],
  [1, "search_companies", { offset: 20, sort: "newest" }], [1, "list_open_roles", { function: "Sales" }], [1, "find_clients", {}],
];
const PAGES: [string, (t: string) => Promise<unknown>][] = [
  ["Companies", (t) => G.targetsPage(t, targetsAsk({ tab: "all" }))],
  ["Home", (t) => D.homeDay(t, "America/New_York")],
  ["Warm paths", (t) => P.pathsView(t)],
  ["Pipeline", (t) => Pa.pipelineViewFor(t)],
];
const pageOf = 8;
for (const k of [1, 2, 5, 8]) for (const [, f] of PAGES) await f(A[k].token);
for (const [k, tool, a] of TEN) await C.call(A[k], tool, a);
const timed = async (f: () => Promise<unknown>) => { const t = performance.now(); await f(); return performance.now() - t; };
const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

const part = str("--part");
// As the live server has it (lib/warm.ts): Crystal Ball's refresh waits until no page has been drawn for half a second, 15 seconds at most.
if (process.env.ZZ_QUIET) {
  const [RS, VQ, SG] = [await L("lib/readShare.ts"), await L("lib/viewQueue.ts"), await L("lib/radar/signals.ts")];
  SG.useQuiet(async () => { const until = Date.now() + 15_000; let still = 0; while (Date.now() < until && still < 5) { still = RS.heavyLoad() + VQ.viewLoad() > 0 ? 0 : still + 1; await wait(100); } });
}
/* 1. Ten calls side by side, three members. */
for (const how of part === "paging" ? [] : ["after somebody saved", "again at once"]) {
  const holds: string[] = [];
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    if (how.startsWith("after")) { await somebodySaves(); await T.saved(); await wait(80); }
    const r = await looked(() => Promise.all(TEN.map(([k, tool, a]) => timed(() => C.call(A[k], tool, a)))), i === 2);
    times.push(...r.v);
    holds.push(`${holdWords(r.holds)}; all ten in ${Math.round(r.wall)} ms, ${Math.round(r.cpu)} of processor`, ...r.says.map((x) => `   ${x}`));
    await wait(80);
  }
  console.log(`\nten calls side by side, ${how}: an answer in ${Math.round(mid(times))} ms (middle), ${Math.round(p95(times))} (95th of 100), ${Math.round(Math.max(...times))} (slowest)`);
  for (const h of holds) console.log(`   ${h}`);
}

/* 2. A page opened meanwhile, against the same page by itself. */
console.log("");
for (const [name, f] of part === "paging" ? [] : PAGES) {
  const alone: number[] = [], beside: number[] = [];
  for (let i = 0; i < 5; i++) {
    await somebodySaves(); await T.saved(); await wait(80);
    alone.push(await timed(() => f(A[pageOf].token)));
    await somebodySaves(); await T.saved(); await wait(80);
    const calls = Promise.all(TEN.map(([k, tool, a]) => C.call(A[k], tool, a)));
    await wait(20);
    beside.push(await timed(() => f(A[pageOf].token)));
    await calls;
  }
  console.log(`page ${name.padEnd(12)} alone ${Math.round(mid(alone))} ms (${alone.map(Math.round).join(", ")}); while ten calls run ${Math.round(mid(beside))} ms (${beside.map(Math.round).join(", ")})`);
}

/* 3. One assistant pages through the list as it was seen live: 45 calls, up to five side by side; then with somebody saving every few seconds. */
const stateAt = path.join(W.dataDir, "intel.json");
for (const busy of part === "ten" ? [] : process.env.ZZ_BUSY ? [true] : [false, true]) {
  await T.saved(); await wait(300);
  let saves = 0, last = statSync(stateAt).ino, stop = false;
  const look = setInterval(() => { const i = statSync(stateAt, { throwIfNoEntry: false })?.ino; if (i && i !== last) saves++, (last = i); }, 40);
  const others = busy ? (async () => { while (!stop) { await somebodySaves(); await wait(4000); } })() : null;
  const times: number[] = [];
  const waves: string[] = [];
  const SG = await L("lib/radar/signals.ts");
  const over = arg("--over", 50) * 1000;
  const r = await looked(async () => {
    const t0 = performance.now();
    let asked = 0;
    while (asked < 45) {
      const k = Math.min(45 - asked, [5, 1, 3, 1, 5, 2][Math.floor(asked / 3) % 6]);
      times.push(...(await Promise.all(Array.from({ length: k }, (_, j) => timed(() => C.call(A[2], "search_companies", { offset: (asked + j) * 25, limit: 25, ...(asked % 2 ? { industry: ["Enterprise Software", "Cybersecurity"] } : {}) }))))));
      if (process.env.ZZ_WAVES) waves.push(`${((performance.now() - t0) / 1000).toFixed(1)} s: ${k} calls, slowest ${Math.round(Math.max(...times.slice(-k)))} ms; passes' refresh ${JSON.stringify(SG.refreshStats())}`);
      asked += k;
      const due = (asked / 45) * over - (performance.now() - t0);
      if (due > 0) await wait(due);
    }
  }, true);
  stop = true;
  await others;
  await wait(200);
  clearInterval(look);
  console.log(`\nan assistant pages through the list, 45 calls in ${Math.round(r.wall / 1000)} s, ${busy ? "somebody saving every 4 s" : "nobody else saving"}: an answer in ${Math.round(mid(times))} ms (middle), ${Math.round(p95(times))} (95th of 100), ${Math.round(Math.max(...times))} (slowest); ${holdWords(r.holds)}; the state saved whole ${saves} times; ${Math.round(r.cpu)} ms of processor`);
  for (const x of r.says) console.log(`      ${x}`);
  for (const x of waves) console.log(`   wave ${x}`);
}
void planOf;
process.exit(0);
