/**
 * How long the log's count of a member's network (lib/paths/gaps.ts) holds the server's thread, on a made-up world the size
 * of the real one: 24,000 companies, each kind of member, one of them with 15,000 more contacts and 15,000 connections.
 * The first read after a start, then the first read after a change to the table. Fails over 50 ms in any one piece.
 *
 *   RN_STRICT_PASSES=1 npx tsx scripts/bench-gaps.mts [--small]
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { KINDS, MEM, TOKEN, buildWorld, writeAudit } from "./tieAuditWorld.mts";
import { tiesEnv } from "./tiesWorld.mts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const small = process.argv.includes("--small");
const dir = mkdtempSync(path.join(tmpdir(), "bench-gaps-"));
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
writeAudit(dir, small ? buildWorld(3_000, 2) : buildWorld());
{
  const f = path.join(dir, "intel.json");
  const st: Any = JSON.parse(readFileSync(f, "utf8"));
  const big = MEM.all;
  const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const cal = (st.network[big].cal ??= { at: new Date().toISOString(), companies: {}, unmatched: 0, real: 0 });
  cal.loose = [...(cal.loose ?? []), ...Array.from({ length: 15_000 }, (_, i) => ({ key: `extra${i}@mail${i}.example`, email: `extra${i}@mail${i}.example`, name: `Extra${i % 900} Personmade${i}`, meetings: 1, months: 1, first: day(90), last: day(i % 80), src: ["calendar"] }))];
  const li = ((st.paths[big] ??= {}).linkedin ??= { at: new Date().toISOString(), skipped: 0, rows: [] });
  for (let i = 0; i < 15_000; i++) li.rows.push({ f: `Extra${i % 800}`, l: `Linkmade${i}`, c: `Company Made ${i % 5000}`, p: "Account Manager", d: "2018-01-02", u: `extra-${i}` });
  writeFileSync(f, JSON.stringify(st));
}
Object.assign(process.env, tiesEnv(dir), { RN_ID_SECRET: "bench-gaps-id-secret", RN_SLOW: "off" });
const T: Any = await import("../lib/table"), P: Any = await import("../lib/paths/index"), Gaps: Any = await import("../lib/paths/gaps"), St: Any = await import("../lib/radar/steps"), Sg: Any = await import("../lib/radar/signals");
const seed = await T.loadSeed();
let bad = 0;
// The wait before a count never keeps a process alive: this does.
setInterval(() => {}, 1000);
const g = globalThis as Any;
for (const run of ["first read after a start", "first read after a change"]) {
  if (run.endsWith("change")) {
    Object.assign(g.__merlinGaps, { seen: new Set(), all: { members: 0, placed: 0, path: 0, question: 0, setAside: 0, none: 0, kinds: {} } });
    await T.tableInternals.mutate((d: Any) => void (d.values[`${seed.companies[5].id}.industry`] = { value: "Fintech", status: "live", at: new Date().toISOString(), by: MEM.csv }));
  }
  St.stretchReset();
  const s0 = await T.loadState();
  for (const k of KINDS) {
    const n = Gaps.gapsSoFar().members;
    const m = seed.members.find((x: Any) => x.id === MEM[k]);
    await P.knownView(TOKEN[k]);
    const cold = Sg.passStats().cold;
    await new Promise((r) => setTimeout(r, 50));
    St.stepTimes(true);
    const t0 = performance.now();
    await Gaps.noteGaps(seed, await T.loadState(), m);
    const steps = St.stepTimes(false);
    if (Sg.passStats().cold !== cold) bad++, console.log(`FAIL ${k}: a pass over the table was worked out for the count`);
    if (s0.network?.[m.id]) console.log(`${run}, ${k}: counted ${Gaps.gapsSoFar().members - n}, ${Math.round(performance.now() - t0)} ms with the 2 s wait, steps ${JSON.stringify(steps)}`);
  }
  const x = St.stretchStats().gaps;
  if (!x || x.max > 50) bad++;
  console.log(`${x && x.max <= 50 ? "ok  " : "FAIL"} ${run}: longest hold ${x?.max} ms at ${x?.at}, ${x?.n} pieces`);
  console.log(Gaps.gapsLine(Gaps.gapsSoFar(), Object.keys((await T.loadState()).network ?? {}).length));
}
process.exit(bad ? 1 : 0);
