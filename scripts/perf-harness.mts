/**
 * The perf suite's world in process (no server), for a CPU profile with names (scripts/perf-world.mts):
 *
 *   node --cpu-prof --cpu-prof-dir=<dir> --import tsx scripts/perf-harness.mts
 *
 * The 25 members load their tables and Warm paths at once, a few rounds, while another member writes. It prints how
 * long each round took. Made-up data only, in a temporary folder removed at the end.
 */
import { rmSync } from "node:fs";
import { makeWorld } from "./perf-world.mts";

const W = makeWorld();
Object.assign(process.env, W.env("http://127.0.0.1:1"), { NODE_ENV: "production" });
const T = await import("../lib/table");
const VB = await import("../lib/viewBytes");
const P = await import("../lib/paths");
const Ways = await import("../lib/paths/ways");
const ms = (t0: number) => Math.round(performance.now() - t0);

let t0 = performance.now();
await P.importConnections(W.ME.token, W.linkedIn(3000, "me"));
for (const m of W.ACTIVE.slice(1, 9)) await P.importConnections(m.token, W.linkedIn(600, m.id));
console.log(`imports ${ms(t0)} ms`);
const wv = await T.buildView(W.WRITER.token);
const pub = wv.companies.slice(0, 200).map((c) => c.id);
let churn = true;
let writes = 0;
const writer = (async () => {
  for (let i = 0; churn; i++) {
    await T.perform(W.WRITER.token, i % 6 === 5 ? { type: "addPerson", companyId: pub[(i * 7) % pub.length], person: { name: `Ann Writer${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (Math.floor(i / 26) % 26))}`, title: "VP Sales" } } : { type: "follow", companyId: pub[i % pub.length], on: i % 2 === 0 }).catch((e) => console.log("write failed", String(e).slice(0, 100)));
    writes++;
    await new Promise((r) => setTimeout(r, 150));
  }
})();
const ROUNDS = Number(process.env.H_ROUNDS ?? 4);
for (let r = 0; r < ROUNDS; r++) {
  t0 = performance.now();
  const times = await Promise.all(W.ACTIVE.map(async (m) => {
    const a = performance.now();
    const v = T.sealStats(await T.buildView(m.token));
    await VB.packedViewBytes(v, () => undefined);
    return ms(a);
  }));
  console.log(`round ${r}: 25 tables ${ms(t0)} ms, slowest ${Math.max(...times)} ms`);
  t0 = performance.now();
  const wt = await Promise.all(W.ACTIVE.map(async (m) => {
    const a = performance.now();
    await Ways.warmView(m.token);
    return ms(a);
  }));
  console.log(`round ${r}: 25 warm paths ${ms(t0)} ms, slowest ${Math.max(...wt)} ms`);
}
churn = false;
await writer;
console.log(`writes ${writes}`);
rmSync(W.dir, { recursive: true, force: true });
process.exit(0);
