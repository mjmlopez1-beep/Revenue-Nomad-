/**
 * A page opened while ten calls of three members run, against the same page by itself: the thread's own time from asking to
 * answering (on a quiet machine that is the wait), so it can be read on a busy one. After a save each time.
 */
import { rmSync } from "node:fs";
import path from "node:path";
import { ROOT, arg, openWorld, str } from "./world.mts";
const W = await openWorld(str("--world"));
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
Object.assign(process.env, W.env, JSON.parse(str("--env", "{}")));
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const { connector } = await import("./calls.mts");
const C = await connector();
const L = (x: string) => import(path.join(ROOT, x));
const T = await L("lib/table.ts"), G = await L("lib/targetsPage.ts"), D = await L("lib/dayList.ts"), P = await L("lib/paths/index.ts"), Pa = await L("lib/pipelineActions.ts");
const { targetsAsk } = await L("app/post/ui3/targetsModel.ts");
const seed = await T.loadSeed();
await T.tableInternals.prepare(seed, await T.loadState());
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cpu = () => { const c = process.threadCpuUsage(); return (c.user + c.system) / 1000; };
let n = 0;
const save = async () => { await T.tableInternals.mutate((d: any) => void (d.values[`${W.companies[(++n * 37) % W.companies.length].id}.customerSize`] = { value: ["SMB", "Mid-market"][n % 2], by: W.WRITER.id, at: new Date().toISOString(), status: "live" })); await T.saved(); await wait(80); };
const A = W.ACTIVE;
const co = JSON.parse((await C.call(A[2], "search_companies", { limit: 5 })).text).companies.map((c: any) => c.id);
const TEN: [number, string, unknown][] = [
  [2, "search_companies", {}], [2, "search_companies", { offset: 10 }], [2, "search_companies", { industry: ["Enterprise Software"], hq: "Texas", limit: 25 }], [2, "get_company", { company: co[1] }],
  [5, "search_companies", { query: "labs texas", limit: 25 }], [5, "my_account", {}], [5, "ways_in", { company_id: co[2] }],
  [1, "search_companies", { offset: 20, sort: "newest" }], [1, "list_open_roles", { function: "Sales" }], [1, "find_clients", {}],
];
const PAGES: [string, (t: string) => Promise<unknown>][] = [["Companies", (t) => G.targetsPage(t, targetsAsk({ tab: "all" }))], ["Home", (t) => D.homeDay(t, "America/New_York")], ["Warm paths", (t) => P.pathsView(t)], ["Pipeline", (t) => Pa.pipelineViewFor(t)]];
for (const k of [1, 2, 5, 8]) for (const [, f] of PAGES) await f(A[k].token);
for (const [k, tool, a] of TEN) await C.call(A[k], tool, a);
const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
const took = async (f: () => Promise<unknown>) => { const c = cpu(); await f(); return cpu() - c; };
const TURNS = await L("lib/radar/steps.ts");
void TURNS;
for (const short of str("--short", "1,3").split(",")) {
  process.env.ZZ_SHORT = short;
  const calls: number[] = [];
  for (const [name, f] of PAGES) {
    const alone: number[] = [], beside: number[] = [];
    for (let i = 0; i < arg("--times", 3); i++) {
      await save();
      alone.push(await took(() => f(A[8].token)));
      await save();
      const t0 = cpu();
      const all = Promise.all(TEN.map(([k, tool, a]) => C.call(A[k], tool, a).then(() => calls.push(cpu() - t0))));
      await wait(20);
      beside.push(await took(() => f(A[8].token)));
      await all;
    }
    console.log(`short ${short}: page ${name.padEnd(12)} alone ${Math.round(mid(alone))} (${alone.map(Math.round).join(", ")}); while ten calls run ${Math.round(mid(beside))} (${beside.map(Math.round).join(", ")})`);
  }
  console.log(`short ${short}: the calls ${Math.round(mid(calls))} middle, ${Math.round([...calls].sort((a, b) => a - b)[Math.floor(calls.length * 0.95)])} at the 95th (ms of processor from the ask)`);
}
process.exit(0);
