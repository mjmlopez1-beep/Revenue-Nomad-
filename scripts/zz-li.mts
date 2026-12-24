// How many of 50 lists stand in the suite's block "a few records changed, one after another", over many seeds, and why the others do not.
import { dice } from "./dice.mjs";
import { rmSync } from "node:fs";
import { makeWorld, productionShape } from "./perf-world.mts";
const [from, to] = process.argv.slice(2).map(Number);
let rnd = dice(1);
const int = (n: number) => Math.floor(rnd() * n);
const pick = <T,>(xs: readonly T[]) => xs[int(xs.length)];
const some = <T,>(xs: readonly T[], n: number) => Array.from({ length: int(n + 1) }, () => pick(xs));
const W = makeWorld({ companies: 1200, history: true });
productionShape(W);
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_DATA_DIR: W.dataDir, RN_SLOW: "off" });
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
const T = await import("../lib/table");
const TM = await import("../app/post/ui3/targetsModel");
const L = await import("../lib/list/targets");
const { ICP_OPTIONS } = await import("../lib/idealClient");
const { FUNCTIONS } = await import("../lib/tableFields");
const tables = T.tableInternals;
function someone(me: any, companies: readonly any[]): any {
  const ids = companies.map((c) => c.id);
  const opts = (k: string) => some(((ICP_OPTIONS as any)[k] ?? []) as string[], 3);
  const icp = rnd() < 0.2 ? undefined : { industries: opts("industries"), employees: opts("employees"), revenue: opts("revenue"), countries: some(["United States", "Canada", "United Kingdom"], 2), ...(rnd() < 0.3 ? { sellsTo: opts("sellsTo") } : {}) };
  return { ...me, function: rnd() < 0.15 ? null : pick(FUNCTIONS as readonly string[]), icp, ui3Saved: some(ids, 6), ui3Hidden: some(ids, 8), clients: some(ids, 4).map((id) => ({ ...(me.clients?.[0] ?? {}), id })) };
}
function ways(companies: readonly any[]): any {
  const ids = companies.map((c) => c.id);
  const n = rnd() < 0.2 ? 0 : 120;
  const inPipe = new Set(some(ids, 12));
  return {
    counts: rnd() < 0.15 ? null : Object.fromEntries(some(ids, n).map((id) => [id, { n: int(4), first: int(3) }])),
    warm: rnd() < 0.15 ? null : some(ids, n).map((id) => ({ id, via: rnd() < 0.7 ? "Someone" : null, src: rnd() < 0.3 ? "direct" : "linkedin" })),
    lockedAt: rnd() < 0.15 ? null : some(ids, n),
    inPipe,
    open: new Set([...inPipe].filter(() => rnd() < 0.6)),
  };
}
const now = Date.now();
const seed = await T.loadSeed();
const g = tables.graph(seed, await T.loadState());
const engs = [...g.engagements.keys()];
let did = "";
async function change(): Promise<void> {
  const co = pick(W.companies).id;
  const by = pick(W.ACTIVE).id;
  const at = new Date().toISOString();
  await tables.mutate((s: any) => {
    const live = (value: string) => ({ value, by, at, status: "live" }) as never;
    const k = int(6);
    did = ["fact", "name", "follow", "status", "function", "unlock"][k];
    switch (k) {
      case 0: s.values[`${co}.${pick(["industry", "employees", "revenue"])}`] = live(pick(["SaaS", "Fintech", "51–200", "$5M–$20M"])); break;
      case 1: s.values[`${co}.name`] = live(`Renamed ${int(1000)} ${pick(["Labs", "Works", "Ápex"])}`); break;
      case 2: s.follows = { ...s.follows, [by]: [...new Set([...(s.follows?.[by] ?? []), co])] }; break;
      case 3: s.values[`${pick(engs)}.status`] = live(pick(["Ended", "Active", "Open role"])); break;
      case 4: s.values[`${pick(engs)}.function`] = live(pick(FUNCTIONS as readonly string[])); break;
      default: s.unlocks = { ...s.unlocks, [`${co}.*`]: [...(s.unlocks[`${co}.*`] ?? []), by] } as never;
    }
  });
}
const KINDS = ["following", "hidden", "funding", "name", "engagements"];
const why: Record<string, number> = {};
const of: Record<string, [number, number]> = {};
const t0 = Date.now();
for (let S = from; S < to; S++) {
  rnd = dice(S);
  let quick = 0;
  const per: number[] = [];
  const moves: number[] = [];
  for (const m of W.ACTIVE.slice(0, 5)) {
    let v = await T.buildView(m.token);
    const me = someone(v.me!, v.companies);
    const x = ways(v.companies);
    let list = L.memberList(v.companies, me, x, null, now);
    L.listAsk(list, me, TM.targetsAsk({ tab: "all" }), now);
    let kindWas = "none";
    let q = 0;
    for (let r = 0; r < 10; r++) {
      await change();
      const change_ = did;
      v = await T.buildView(m.token);
      const k = int(v.companies.length);
      const own = int(5);
      const companies = v.companies.map((c: any, j: number) => (j === k ? { ...c, ...[{ following: !c.following }, { hidden: !c.hidden }, { funding: undefined }, { name: "Aaa Moved" }, { engagements: [] }][own] } : c));
      const next = L.memberList(companies as any, me, { ...x, inPipe: new Set(x.inPipe), open: new Set(x.open) }, list, now);
      const stood = next.lists === list.lists;
      let moved = 0;
      for (let j = 0; j < companies.length; j++) if ((companies as any)[j] !== (list.companies as any)[j]) moved++;
      moves.push(moved);
      const o = [KINDS[own], kindWas];
      const reason = stood ? "stood" : companies.length !== list.companies.length ? "another number of companies" : moved > 400 ? "all records new" : o.includes("following") || o.includes("name") ? "the test's own change (follow or name)" : `other: ${change_}`;
      why[reason] = (why[reason] ?? 0) + 1;
      const key = `${change_}`;
      of[key] ??= [0, 0];
      if (moved <= 400 && !o.includes("following") && !o.includes("name")) { of[key][1]++; if (stood) of[key][0]++; }
      kindWas = KINDS[own];
      if (stood) { quick++; q++; }
      list = next;
      // The suite asks in between with the same dice: the draws are used up the same way it does not matter for the odds.
      for (let a = 0; a < 6; a++) { int(3); int(3); rnd(); rnd(); }
    }
    per.push(q);
  }
  moves.sort((a, b) => a - b);
  console.log(`seed ${S} stood ${quick} of 50 per member ${per.join(",")} records changed in a round: median ${moves[25]}, most ${moves[49]}, rounds over 400: ${moves.filter((n) => n > 400).length} at ${Math.round((Date.now() - t0) / 1000)} s`);
}
console.log(JSON.stringify(why));
console.log("where the test's own change does not move it, stood by kind of change:", JSON.stringify(of));
process.exit(0);
