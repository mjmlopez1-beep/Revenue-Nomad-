/**
 * Each question of lib/data from memory and from Postgres, 25 at once, on a made-up state of production's size
 * (scripts/db-reads-world.mts). Not a check: numbers for lib/db/README.md and for deciding what to switch on.
 *
 *   RN_TEST_DATABASE_URL=postgres://... [AT_ONCE=25] [ROUNDS=40] [RN_DB_READ_POOL=4] npx tsx scripts/bench-db-reads.mts
 *
 * A read's time is from asking to its answer, waiting for a connection included. "first" is memory's first read after a
 * change to what it reads: the index over the whole collection is made again then.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { makeState } from "./db-reads-world.mts";

const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
if (!ADMIN_URL) {
  console.log("set RN_TEST_DATABASE_URL to a Postgres role that may create databases");
  process.exit(1);
}
const AT_ONCE = Number(process.env.AT_ONCE ?? 25);
const ROUNDS = Number(process.env.ROUNDS ?? 40);
const DB = `rn_bench_reads_${process.pid}`;
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
await admin.query(`CREATE DATABASE ${DB}`);
const u = new URL(ADMIN_URL);
u.pathname = `/${DB}`;
const DIR = mkdtempSync(path.join(tmpdir(), "rn-bench-reads-"));
Object.assign(process.env, { DATABASE_URL: u.toString(), RN_DATA_DIR: DIR, RN_DB_MIRROR: "1", RN_DB_READS: "all", RN_DB_SHADOW_SAMPLE: "0", RN_DB_CHECK_MINUTES: "0", RN_DB_READ_TIMEOUT_MS: "5000" });
const hook = await import("../lib/db/hook.ts");
const R = await import("../lib/data/ask.ts");
const { QUESTIONS } = await import("../lib/data/questions.ts");
const { QUESTION_NAMES } = await import("../lib/data/mode.ts");
const { currentVersion } = await import("../lib/db/version.ts");
const w = makeState(1);
const s = w.state as any;
hook.mirrorLoaded(s);
const mirror = (await hook.mirrorModule())!;
await mirror.whenHeld(currentVersion()!, 120_000);
const db = new pg.Client({ connectionString: u.toString() });
await db.connect();
await db.query("ANALYZE");
const rows = mirror.mirrorStatus().rows;
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)];
const ms = (x: number) => (x < 0.1 ? x.toFixed(3) : x.toFixed(2));
const argsFor = (k: string): any => {
  const i = w.rnd(w.companies.length);
  return { memberId: w.members[w.rnd(w.members.length)], ...(k === "company" ? { companyId: w.companies[i], seedSeats: w.seedSeats(i), plan: true } : {}) };
};
console.log(`${rows} rows, ${(JSON.stringify(s).length / 1e6).toFixed(1)} MB of JSON, ${w.members.length} members; ${AT_ONCE} at once, ${ROUNDS} rounds, ${process.env.RN_DB_READ_POOL ?? 4} connections`);
console.log("| question | memory p50 | memory p95 | memory first | Postgres p50 | Postgres p95 | Postgres alone p50 |");
console.log("| --- | --- | --- | --- | --- | --- | --- |");
for (const k of QUESTION_NAMES) {
  const q = QUESTIONS[k] as any;
  // A new object for every collection, as after a change: nothing indexed yet.
  const fresh = { ...s, ledger: [...s.ledger], unlocks: { ...s.unlocks }, values: { ...s.values }, companies: [...s.companies], engagements: [...s.engagements], contacts: [...s.contacts] };
  const t = performance.now();
  q.memory(fresh, argsFor(k));
  const first = performance.now() - t;
  const mem: number[] = [];
  const pgs: number[] = [];
  const alone: number[] = [];
  for (let i = 0; i < 5; i++) await Promise.all(Array.from({ length: AT_ONCE }, () => R.ask(k, argsFor(k), s)));
  for (let r = 0; r < ROUNDS; r++) {
    // 25 at once on one thread run one after another: a read's wait is everything before it too.
    const m0 = performance.now();
    for (let i = 0; i < AT_ONCE; i++) {
      q.memory(s, argsFor(k));
      mem.push(performance.now() - m0);
    }
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        const a = argsFor(k);
        const t0 = performance.now();
        await R.ask(k, a, s);
        pgs.push(performance.now() - t0);
      }),
    );
    const t1 = performance.now();
    await R.ask(k, argsFor(k), s);
    alone.push(performance.now() - t1);
  }
  console.log(`| ${k} | ${ms(pct(mem, 50))} | ${ms(pct(mem, 95))} | ${ms(first)} | ${ms(pct(pgs, 50))} | ${ms(pct(pgs, 95))} | ${ms(pct(alone, 50))} |`);
}
const st = (R.readsStatus() as any).questions;
const odd = Object.values(st).reduce((n: number, c: any) => n + (Object.values(c.memoryInstead) as number[]).reduce((x, y) => x + y, 0), 0);
console.log(`(ms; ${odd} reads fell back to memory)`);
await db.end();
await (await import("../lib/db/pool.ts")).closePool();
await admin.query(`DROP DATABASE ${DB} WITH (FORCE)`);
await admin.end();
rmSync(DIR, { recursive: true, force: true });
process.exit(0);
