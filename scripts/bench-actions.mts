/**
 * What one member action, or one background save, holds the server's thread for, in process on the made-up seed of
 * scripts/madeUpSeed.mts (every name, company and token in it is invented; the folder is removed at the end). No server,
 * no real data.
 *
 *   npx tsx scripts/bench-actions.mts [--companies 20000] [--rounds 3] [--json] [--prof <dir>]
 *
 * Each action runs alone, a few times, with a served state and its tables read first (as on the server): a follow, a
 * company unlocked from the table and from Crystal Ball, a pipeline add and move, a batch of 25 About reads (saveAbout)
 * and 25 leader reads (saveLeaders). Prints each one's time in state.change (the change on the draft) and the longest
 * hold of the thread while it ran (a 5 ms timer's late wake-ups). --prof writes a CPU profile of each to <dir>.
 */
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Session } from "node:inspector/promises";
import { madeUp as madeUpSeed, MADE_UP_ADMIN } from "./madeUpSeed.mts";

const args = process.argv.slice(2);
const num = (k: string, d: number) => ((i) => (i >= 0 ? Number(args[i + 1]) || d : d))(args.indexOf(k));
const asJson = args.includes("--json");
const verbose = args.includes("--verbose");
const profAt = args.indexOf("--prof");
const profDir = profAt >= 0 ? args[profAt + 1] : null;
const profRound = Math.max(0, num("--prof-round", 3) - 1);
const N = Math.max(200, num("--companies", 20000));
const ROUNDS = Math.max(1, num("--rounds", 3));

const dir = mkdtempSync(path.join(tmpdir(), "rn-bench-actions-"));
const dataDir = path.join(dir, "data");
mkdirSync(dataDir);
const made = madeUpSeed(dataDir, path.join(dir, "seed.json"), N);
Object.assign(process.env, { RN_DATA_DIR: dataDir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: MADE_UP_ADMIN, RN_LOGO_LOOKUP: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_UI3: "on", RN_STARTER_CREDITS: "25", RN_SLOW: "off" });
for (const k of ["RN_INTEL_SEED_KEY", "RN_BILLING", "RN_SCAN", "RN_RADAR", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "RN_BACKUP_S3_ENDPOINT"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));

const T = await import("../lib/table");
const S = await import("../lib/slow");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let hold = 0;
let last = performance.now();
const tick = setInterval(() => {
  const n = performance.now();
  hold = Math.max(hold, n - last - 5);
  last = n;
}, 5);

const session = profDir ? new Session() : null;
if (session) {
  mkdirSync(profDir!, { recursive: true });
  session.connect();
  await session.post("Profiler.enable");
  await session.post("Profiler.setSamplingInterval", { interval: 200 });
}

const me = made.members[41];
const pub = (id: string) => T.tableInternals.pubId(id);
// The member's tables first, so the served state's graph and shared parts are kept, as on the server.
await T.buildView(me.token);
await T.buildView(made.admin.token);
await sleep(500);

type Out = { name: string; change: number[]; hold: number[]; wall: number[] };
const results: Out[] = [];
let k = 0;
const run = async (name: string, f: (i: number) => Promise<unknown>) => {
  const o: Out = { name, change: [], hold: [], wall: [] };
  for (let i = 0; i < ROUNDS; i++) {
    // A read between changes, as members' tables keep coming: the new served state's graph is kept again.
    await T.buildView(me.token);
    await sleep(300);
    const before = (S.slowTotals() as Record<string, { ms: number }>)["state.change"]?.ms ?? 0;
    const all0 = Object.fromEntries(Object.entries(S.slowTotals() as Record<string, { ms: number; max: number }>).map(([k2, t]) => [k2, t.ms]));
    hold = 0;
    if (session && i === profRound) await session.post("Profiler.start");
    const t0 = performance.now();
    await f(k++).catch((e) => console.error(name, e instanceof Error ? e.message : e));
    o.wall.push(Math.round(performance.now() - t0));
    if (session && i === profRound) {
      const { profile } = await session.post("Profiler.stop");
      writeFileSync(path.join(profDir!, `${name}.cpuprofile`), JSON.stringify(profile));
    }
    await sleep(30);
    o.hold.push(Math.round(hold));
    if (verbose) {
      const d = Object.entries(S.slowTotals() as Record<string, { ms: number }>).map(([k2, t]) => [k2, Math.round(t.ms - (all0[k2] ?? 0))] as const).filter(([, ms]) => ms >= 10).sort((x, y) => y[1] - x[1]).slice(0, 6);
      console.error(`  ${name} round ${i + 1}: hold ${Math.round(hold)} ms; timed: ${d.map(([k2, ms]) => `${k2} ${ms}`).join(", ")}`);
    }
    o.change.push(Math.round(((S.slowTotals() as Record<string, { ms: number }>)["state.change"]?.ms ?? 0) - before));
  }
  results.push(o);
};

const now = () => new Date().toISOString();
await run("follow", (i) => T.perform(me.token, { type: "follow", companyId: pub(`c_v${(i * 17 + 5) % N}`), on: true } as never, "https://bench.example.com"));
await run("unlock", (i) => T.perform(me.token, { type: "unlock", entity: "company", id: pub(`c_v${(i * 29 + 3001) % N}`), field: "identity" } as never, "https://bench.example.com"));
{
  // Companies in the member's own Crystal Ball (each unlock opens one of them).
  const R = await import("../lib/radar/index");
  const crystal = [...(await R.crystalPublicIds(made.members[42].token))];
  if (!crystal.length) console.error("unlockCrystal: the member's Crystal Ball is empty on this seed");
  await run("unlockCrystal", (i) => T.perform(made.members[42].token, { type: "unlock", entity: "company", id: crystal[i % Math.max(1, crystal.length)], field: "identity", from: "crystal" } as never, "https://bench.example.com"));
}
await run("pipelineAdd", (i) => T.perform(me.token, { type: "pipeline.add", companyIds: [pub(`c_v${(41 * 37 + (i % 12) * 101) % N}`)] } as never));
{
}
await run("pipelineMove", async (i) => {
  const s = await T.loadState();
  const e = (s.pipeline?.[me.id]?.entries ?? [])[0];
  if (!e) throw new Error("no pipeline entry");
  return T.perform(me.token, { type: "pipeline.move", id: e.id, stage: i % 2 ? "reach" : "sent" } as never);
});
await run("saveAbout", async (i) => {
  const outcomes = Array.from({ length: 25 }, (_, j) => ({ companyId: `c_v${(i * 25 + j) * 13 % N}`, s: "filled" as const, text: `A new read ${i} ${j}. Made-up words about the company.`, hash: `n${i}-${j}`, host: "viewco.example" }));
  return T.saveAbout(outcomes as never, null, now());
});
await run("saveLeaders", async (i) => {
  const at = now();
  const leaders = Array.from({ length: 25 }, (_, j) => ({ companyId: `c_v${(i * 7 + j * 31) % N}`, status: "found", functions: { Sales: { kind: "full-time", level: "VP", how: "team page", title: "VP Sales", seenAt: at, url: "https://viewco.example/team", page: "https://viewco.example/team" } }, pages: 2, team: true, press: false, robots: 0, shown: ["viewco.example/team"] }));
  return T.saveLeaders(leaders as never, null, at);
});
clearInterval(tick);
const out = Object.fromEntries(results.map((r) => [r.name, { changeMs: r.change, holdMs: r.hold, wallMs: r.wall }]));
if (asJson) console.log(JSON.stringify({ companies: N, ...out }));
else {
  console.log(`made-up seed, ${N} companies, ${ROUNDS} rounds each`);
  for (const r of results) console.log(`${r.name.padEnd(14)} state.change ${r.change.join(", ").padEnd(16)} ms   longest hold ${r.hold.join(", ").padEnd(16)} ms   wall ${r.wall.join(", ")} ms`);
}
process.exit(0);
