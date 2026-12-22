/**
 * Each member's documents written to Postgres first (RN_DB_WRITES; lib/db/writes.ts, lib/db/README.md "Writes").
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npx tsx scripts/test-db-writes.mts
 *
 * Merlin's own table (lib/table.ts mutate) runs in child processes that are killed (SIGKILL) at chosen points. Every change
 * writes its number in five places at once: a member's follows, profile, pipeline and bell, and the credit history (which stays
 * in the JSON file). So after any crash each number is in all five or in none, and an answered one is in all five.
 *  1. The patch the journal keeps: applied to the state before, it is the state after, over 2,000 random changes.
 *  2. On, work, off, work, on: nothing lost either way, the file and Postgres equal, the match check and the restore exact.
 *  3. Killed at each point (before the transaction, before and after its commit, before and after the file, as the process
 *     ends): started again with it on, and with it off.
 *  4. Two processes changing the same member at once: no edit lost, in either order of restarts.
 *  5. Postgres away while members work, and back: nobody waits, everything goes up; changed on both sides: Postgres's stands and
 *     the other copy is kept; a kill while it is away.
 *  5b. Two live processes: an edit at one shows at the other within a second, a delete too, with the line to Postgres lost and
 *     back, and more documents at once than one notice can name.
 *  6. A lost volume, a file that lost members' documents: Postgres's are not deleted.
 * Counts only. Without RN_TEST_DATABASE_URL it skips the rest after 1, except in CI (CI=true), where it fails.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
type Any = Record<string, any>;

/* ---------- a child ---------- */
if (process.env.WRITES_CHILD) {
  const t = await import("../lib/table.ts");
  const W = await import("../lib/db/writes.ts");
  const { mirrorModule } = await import("../lib/db/hook.ts");
  const mutate = t.tableInternals.mutate as (fn: (s: any) => unknown) => Promise<unknown>;
  const die = () => process.kill(process.pid, "SIGKILL");
  let dieAt = process.env.WRITES_DIE ?? "";
  /** While on: another process changes the member's follows each time just before this one does. */
  let rival = "";
  let rivals = 0;
  const proto = pg.Client.prototype as Any;
  const q = proto.query;
  proto.query = function (this: Any, ...a: any[]) {
    const text = String(a[0]?.text ?? a[0]);
    const mine = this.connectionParameters?.application_name === "merlin-writes" || this.connection?.__w;
    if (/INSERT INTO journal/.test(text)) this.__w = true;
    // A start settling the documents: before its commit, after it, and once the file has them but before Postgres is told it is right.
    if (/merlin-doc-truth/.test(text)) this.__s = true;
    if (dieAt === "settle-before" && this.__s && text === "COMMIT") die();
    if (dieAt === "settle-after" && this.__s && text === "COMMIT") return q.apply(this, a).then(() => (die(), new Promise(() => {})));
    if (dieAt === "settle-told" && /^INSERT INTO doc_truth \(name, state\) SELECT/.test(text)) die();
    if (dieAt === "before-tx" && mine && text === "BEGIN") die();
    if (dieAt === "before-commit" && this.__w && text === "COMMIT") die();
    if (rival && mine && /^SELECT 1 FROM follows/.test(text)) {
      const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
      return c.connect().then(() => q.call(c, `UPDATE follows SET doc = doc || to_jsonb($2::text), body = (doc || to_jsonb($2::text))::text, rev = nextval('doc_rev') WHERE id = $1`, [rival, `rival${++rivals}`])).then(() => c.end()).then(() => q.apply(this, a));
    }
    const r = q.apply(this, a);
    if (dieAt === "after-commit" && this.__w && text === "COMMIT") return r.then(() => (die(), new Promise(() => {})));
    return r;
  };
  const one = (n: string, m: string) => (s: any) => {
    s.ledger.push({ memberId: m, delta: 1, reason: "fill", ref: `n${n}`, at: new Date().toISOString() });
    (s.follows[m] ??= []).push(`n${n}`);
    const p = (s.profiles[m] ??= { at: "x" });
    p.icpDropped = [...(p.icpDropped ?? []), `n${n}`];
    const l = ((s.pipeline ??= {})[m] ??= { entries: [], intros: [] });
    l.entries.push({ id: `n${n}`, companyId: "c", stage: "reach", seen: {}, log: [] });
    ((s.inbox ??= {})[m] ??= []).unshift({ id: `n${n}`, at: "x", kind: "seat", line: `line ${n}`, href: "/" });
  };
  const run: Record<string, (a: any) => Promise<unknown>> = {
    one: async ({ n, m }) => mutate(one(n, m)).then(() => "ok", (e: Error) => `refused: ${e.message}`),
    many: async ({ from, count, m }) => (await Promise.all(Array.from({ length: count }, (_, i) => run.one({ n: from + i, m })))).filter((r) => r === "ok").length,
    /** One after another, so each may meet the other process's last. */
    row: async ({ from, count, m }) => {
      let ok = 0;
      for (let i = 0; i < count; i++) if ((await run.one({ n: from + i, m })) === "ok") ok++;
      return ok;
    },
    drop: async ({ m }) => mutate((s: any) => (delete s.follows[m], delete s.inbox?.[m], undefined)),
    die: async ({ at, n, m }) => {
      dieAt = at;
      if (at === "after-serve" || at === "exit") {
        const p = run.one({ n, m });
        const s0 = await t.loadState();
        for (let i = 0; i < 4000; i++) {
          if (at === "exit" ? W.writesStatus()?.mode === "up" : (await t.loadState()) !== s0) break;
          await new Promise((r) => setImmediate(r));
        }
        if (at === "after-serve") die();
        process.exit(0);
        await p;
      }
      return run.one({ n, m });
    },
    look: async () => {
      const s = (await t.loadState()) as Any;
      return { ledger: s.ledger.filter((l: Any) => l.ref?.startsWith("n")).map((l: Any) => `${l.memberId} ${l.ref}`), follows: s.follows, profiles: Object.fromEntries(Object.entries(s.profiles).map(([k, v]: any) => [k, v.icpDropped ?? []])), pipeline: Object.fromEntries(Object.entries(s.pipeline ?? {}).map(([k, v]: any) => [k, v.entries.map((e: Any) => e.id)])), inbox: Object.fromEntries(Object.entries(s.inbox ?? {}).map(([k, v]: any) => [k, v.map((e: Any) => e.id)])) };
    },
    rival: async ({ m }) => ((rival = m), rivals),
    settle: async ({ ms = 20_000 }) => {
      const end = Date.now() + ms;
      await t.loadState();
      while (Date.now() < end) {
        const m = await mirrorModule();
        if ((!W.writesOn() || W.writesStatus()?.mode === "up") && (!m || m.mirrorStatus().caughtUp)) return true;
        await new Promise((r) => setTimeout(r, 25));
      }
      return { writes: W.writesStatus() };
    },
    status: async () => W.writesStatus(),
    check: async () => (await mirrorModule())!.checkNow().then((r) => ({ match: r.match, off: r.mismatched.map((x) => x.collection) }), (e: Error) => ({ err: e.message })),
    /** This process's own view of one member's follows, as soon as `n` is in it (or gone, `not`): ms waited, or null after `ms`. */
    sees: async ({ m, n, not, ms = 5000 }) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const has = ((await t.loadState()) as Any).follows[m]?.includes(`n${n}`) ?? false;
        if (has !== !!not) return Date.now();
        await new Promise((x) => setTimeout(x, 5));
      }
      return null;
    },
    now: async () => Date.now(),
    /** One change to every member's documents at once, with ids long enough to pass a notice's size. */
    wide: async ({ n, many }) => mutate((s: any) => {
      for (let i = 0; i < many; i++) s.follows[`mem_wide_${String(i).padStart(40, "0")}`] = [`n${n}`];
    }),
    purge: async ({ m }) => {
      const seed = await t.loadSeed();
      return mutate((s) => {
        (s.closures ??= {})[m] = { at: "x", purgeAt: "x", by: "member" };
        (t.tableInternals as Any).purgeMember(s, seed, m, new Date().toISOString());
      });
    },
    saved: async () => t.saved(),
  };
  const { createInterface } = await import("node:readline");
  createInterface({ input: process.stdin }).on("line", (l) => {
    const { i, cmd, arg } = JSON.parse(l);
    run[cmd](arg ?? {}).then((v) => ({ v: v ?? null }), (e: Error) => ({ err: e.message })).then((r) => process.stdout.write(`OUT ${JSON.stringify({ i, ...r })}\n`));
  });
  await new Promise(() => {});
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

console.log("1. The patch");
{
  const { applyPatch, patchOf } = await import("../lib/db/writes.ts");
  const { draftOf } = await import("../lib/cow.ts");
  const { makeState } = await import("./db-reads-world.mts");
  const w = makeState(0.05);
  let s = w.state as Any;
  let far = JSON.parse(JSON.stringify(s)) as Any;
  let bad = 0;
  const canon = (x: unknown): unknown => (Array.isArray(x) ? x.map(canon) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, canon(v)])) : x);
  for (let i = 0; i < 2000; i++) {
    const d = draftOf(s);
    for (let k = 0; k <= w.rnd(3); k++) w.change(d.root);
    if (d.root.ledger.length > 200) d.root.ledger.splice(0, 40);
    while (d.root.ledger.length < 60) d.root.ledger.push({ memberId: w.members[0], delta: 1, reason: "fill", ref: `f${i}`, at: `${i}` });
    if (i % 60 === 0) delete d.root.pipeline[w.members[w.rnd(w.members.length)]];
    if (i % 90 === 0) d.root.leadersRun = i % 180 ? null : { at: i };
    const next = d.finish() as Any;
    far = applyPatch(far, JSON.parse(JSON.stringify(patchOf(s, next, i % 7 ? d.touched() : null)))) as Any;
    s = next;
    if (i % 100 === 99 && JSON.stringify(canon(far)) !== JSON.stringify(canon(s))) bad++;
  }
  check("2,000 random changes, each sent as its patch alone: the same state at the other end", bad === 0, bad);
}

const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
if (!ADMIN_URL) {
  if (process.env.CI) {
    console.log("FAIL RN_TEST_DATABASE_URL is not set: CI runs this suite against its postgres service (.github/workflows/ci.yml)");
    process.exit(1);
  }
  console.log(`skipped the rest: set RN_TEST_DATABASE_URL to a Postgres role that may create databases\n\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const target = new URL(ADMIN_URL);
const DBS: string[] = [];
async function newDb() {
  const d = `rn_writes_${process.pid}_${DBS.length}`;
  await admin.query(`DROP DATABASE IF EXISTS ${d}`);
  await admin.query(`CREATE DATABASE ${d}`);
  DBS.push(d);
  return d;
}
let up = true;
const socks = new Set<net.Socket>();
const proxy = net.createServer((c) => {
  c.on("error", () => {});
  if (!up) return void c.destroy();
  const u = net.connect(Number(target.port || 5432), target.hostname === "localhost" ? "127.0.0.1" : target.hostname);
  for (const s of [c, u]) socks.add(s), s.on("close", () => socks.delete(s));
  u.on("error", () => c.destroy());
  c.on("close", () => u.destroy());
  u.on("close", () => c.destroy());
  c.pipe(u);
  u.pipe(c);
});
await new Promise<void>((r) => proxy.listen(0, "127.0.0.1", () => r()));
const away = (x: boolean) => {
  up = !x;
  if (x) for (const s of socks) s.destroy();
};
const urlOf = (db: string, direct = false) => {
  const u = new URL(ADMIN_URL);
  u.pathname = `/${db}`;
  if (!direct) (u.hostname = "127.0.0.1"), (u.port = String((proxy.address() as AddressInfo).port));
  return u.toString();
};
const DIR = mkdtempSync(path.join(tmpdir(), "rn-writes-"));
const base = path.join(DIR, "base");
mkdirSync(base);
const M = Array.from({ length: 12 }, (_, i) => `mem_w${i}`);
writeFileSync(path.join(base, "intel-seed.json"), JSON.stringify({ builtAt: "2026-01-01T00:00:00.000Z", members: M.map((id) => ({ id, name: `${id} Made`, email: `${id}@example.com`, title: "Fractional CRO", token: `tok-${id}-0001` })), companies: [], engagements: [], contacts: [] }));
// Profiles in an older shape, so the load itself changes some documents.
writeFileSync(path.join(base, "intel.json"), JSON.stringify({ ledger: [], values: {}, seen: {}, follows: Object.fromEntries(M.map((m) => [m, ["c_old"]])), profiles: Object.fromEntries(M.map((m) => [m, { onboarded: true, keepsakesOff: true, at: "x", icp: { industries: ["SaaS"], employees: [], revenue: ["< $1M"], countries: [] } }])), pipeline: Object.fromEntries(M.map((m) => [m, { entries: [], intros: [] }])) }));
/** The same with a ledger of a real length, for two processes at once: each mirror still copies its own memory (README, "Phase B"), and
 *  on a ledger of a few lines the other's one or two read as nearly all of it lost, which the guard rightly refuses. */
const longer = path.join(DIR, "longer");
cpSync(base, longer, { recursive: true });
writeFileSync(path.join(longer, "intel.json"), JSON.stringify({ ...JSON.parse(readFileSync(path.join(base, "intel.json"), "utf8")), ledger: Array.from({ length: 12_000 }, (_, i) => ({ memberId: M[11], delta: 1, reason: "fill", ref: `old${i}`, at: "2026-01-01T00:00:00.000Z" })) }));
const clean: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL)/.test(k)) clean[k] = v;
let log = "";
const kids: ChildProcess[] = [];
process.on("exit", () => kids.forEach((k) => k.kill("SIGKILL")));
function start(dir: string, db: string, writes = "all", extra: Record<string, string> = {}) {
  const c = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-db-writes.mts")], { cwd: ROOT, env: { ...clean, WRITES_CHILD: "1", RN_DATA_DIR: dir, DATABASE_URL: urlOf(db), RN_DB_MIRROR: "1", RN_DB_FEED: "1", RN_DB_CHECK_MINUTES: "0", RN_DB_BACKOFF_MS: "100", RN_LOGO_LOOKUP: "off", RN_TEST_CLEANUP: "off", RN_ID_SECRET: "x", ...(writes ? { RN_DB_WRITES: writes } : {}), ...extra }, stdio: ["pipe", "pipe", "pipe"] });
  kids.push(c);
  let buf = "";
  let n = 0;
  const wait = new Map<number, (x: any) => void>();
  c.stderr!.on("data", (d) => (log += d));
  const gone = new Promise<void>((r) => c.on("close", () => (wait.forEach((f) => f({ killed: true })), wait.clear(), r())));
  c.stdout!.on("data", (d) => {
    buf += d;
    for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) {
      const l = buf.slice(0, i);
      if (!l.startsWith("OUT ")) {
        log += `${l}\n`;
        continue;
      }
      const r = JSON.parse(l.slice(4));
      wait.get(r.i)?.(r.err ? { err: r.err } : r.v);
      wait.delete(r.i);
    }
  });
  const ask = (cmd: string, arg?: unknown): Promise<any> => new Promise((r) => (c.exitCode !== null || c.signalCode ? r({ killed: true }) : (wait.set(++n, r), c.stdin!.write(`${JSON.stringify({ i: n, cmd, arg })}\n`))));
  return { ask, gone, stop: async () => (await ask("saved"), await sleep(60), c.kill("SIGKILL"), await gone), kill: async () => (c.kill("SIGKILL"), await gone) };
}
let seq = 0;
const copy = (from = base) => {
  const d = path.join(DIR, `v${++seq}`);
  cpSync(from, d, { recursive: true });
  return d;
};
/** Each number is in all five places or in none. Which are in, by member. */
function whole(l: Any): { ok: boolean; at: Record<string, Set<string>>; why: string } {
  const at: Record<string, Set<string>> = {};
  let why = "";
  for (const m of M) {
    const sets = [l.ledger.filter((x: string) => x.startsWith(`${m} `)).map((x: string) => x.split(" ")[1]), (l.follows[m] ?? []).filter((x: string) => x !== "c_old"), l.profiles[m] ?? [], l.pipeline[m] ?? [], l.inbox[m] ?? []] as string[][];
    for (const [i, x] of sets.entries()) if (new Set(x).size !== x.length) why ||= `a number twice (${i})`;
    const all = new Set(sets.flat());
    for (const n of all) if (!sets.every((x) => x.includes(n))) why ||= `${n} in ${sets.filter((x) => x.includes(n)).length} of 5`;
    at[m] = all;
  }
  return { ok: !why, at, why };
}
const has = (w: ReturnType<typeof whole>, m: string, ns: (number | string)[]) => ns.every((n) => w.at[m].has(`n${n}`));
/** The documents as Postgres holds them. */
async function inPg(db: string) {
  const c = new pg.Client({ connectionString: urlOf(db, true) });
  await c.connect();
  const get = async (sql: string) => Object.fromEntries((await c.query(sql)).rows.map((r) => [r.id, JSON.parse(r.body)]));
  const out = { follows: await get("SELECT id, body FROM follows"), profiles: await get("SELECT id, body FROM profiles"), pipeline: await get("SELECT id, body FROM pipeline"), inbox: await get("SELECT id, body FROM state_rows WHERE collection = 'inbox'"), journal: Number((await c.query("SELECT count(*) AS n FROM journal")).rows[0].n) };
  await c.end();
  return out;
}
const numbersIn = (x: unknown, m: string) => new Set(JSON.stringify((x as Any)[m] ?? null).match(/n\d+/g) ?? []);

try {
  console.log("\n2. On, off, on");
  {
    const db = await newDb();
    const dir = copy();
    let p = start(dir, db, "");
    await p.ask("many", { from: 1, count: 20, m: M[0] });
    check("(off: the mirror as it was, no tables of this step)", (await p.ask("settle")) === true && (await p.ask("status")) === null);
    await p.stop();
    p = start(dir, db);
    check("switched on: the file is taken as right, and Postgres owns the documents", (await p.ask("settle")) === true && (await p.ask("status")).mode === "up");
    check("60 changes at once, 20 one by one: every one answered", (await p.ask("many", { from: 100, count: 60, m: M[1] })) === 60 && (await p.ask("row", { from: 200, count: 20, m: M[0] })) === 20);
    await p.ask("drop", { m: M[2] });
    await p.ask("settle");
    const c = await p.ask("check");
    check("the match check covers them too: match", c.match === true, c);
    const st = await p.ask("status");
    check("no conflict alone, nothing left loose", st.conflicts === 0 && st.loose === 0 && st.commits > 0, st);
    await sleep(2300);
    let q = await inPg(db);
    check("Postgres holds each change; the journal empties once the file has them", numbersIn(q.follows, M[1]).size === 60 && numbersIn(q.inbox, M[1]).size === 60 && q.follows[M[2]] === undefined && q.journal === 0, { n: numbersIn(q.follows, M[1]).size, j: q.journal });
    await p.stop();
    const f = path.join(DIR, "rebuilt.json");
    const r = spawnSync(process.execPath, ["scripts/restore-from-postgres.mjs", "--out", f], { cwd: ROOT, env: { ...clean, DATABASE_URL: urlOf(db, true) }, encoding: "utf8" });
    const keyed = (x: Any) => JSON.stringify(Object.fromEntries(Object.entries(x).map(([k, v]) => [k, ["follows", "profiles", "pipeline", "inbox"].includes(k) ? Object.fromEntries(Object.entries(v as Any).sort(([a], [b]) => (a < b ? -1 : 1))) : v])));
    check("the restore from Postgres is still the state exactly", r.status === 0 && keyed(JSON.parse(readFileSync(f, "utf8"))) === keyed(JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"))), r.stdout + r.stderr);
    // Off: the file alone.
    p = start(dir, db, "");
    let w = whole(await p.ask("look"));
    check("switched off: nothing lost", w.ok && has(w, M[1], Array.from({ length: 60 }, (_, i) => 100 + i)) && has(w, M[0], [1, 20, 200, 219]), w.why);
    await p.ask("many", { from: 300, count: 10, m: M[1] });
    await p.ask("settle");
    await p.stop();
    // Off with the mirror off too: Postgres falls behind, and must not win when it comes back on.
    p = start(dir, db, "", { RN_DB_MIRROR: "0" });
    await p.ask("many", { from: 400, count: 10, m: M[1] });
    await p.stop();
    p = start(dir, db);
    await p.ask("settle");
    w = whole(await p.ask("look"));
    q = await inPg(db);
    check("on again: the changes made while it was off are kept, in both", w.ok && has(w, M[1], [159, 300, 309, 400, 409]) && numbersIn(q.pipeline, M[1]).size === 80, { why: w.why, n: numbersIn(q.pipeline, M[1]).size });
    check("and it matches", (await p.ask("check")).match === true);
    await p.stop();
  }

  console.log("\n3. Killed at each point");
  {
    const db = await newDb();
    const dir = copy();
    let p = start(dir, db);
    await p.ask("settle");
    let n = 1000;
    const answered: number[] = [];
    for (const at of ["before-tx", "before-commit", "after-commit", "after-serve", "exit"]) {
      for (const then of ["all", ""]) {
        for (let i = 0; i < 3; i++) if ((await p.ask("one", { n: ++n, m: M[3] })) === "ok") answered.push(n);
        const last = ++n;
        const k = await p.ask("die", { at, n: last, m: M[3] });
        await p.gone;
        p = start(dir, db, then);
        const set = await p.ask("settle");
        const l = await p.ask("look");
        const w = whole(l);
        const kept = w.at[M[3]].has(`n${last}`);
        // Its commit reached Postgres, or the process saved as it ended: the change is there with it on, whole.
        const must = then === "all" && at !== "before-tx" && at !== "before-commit";
        check(`${at}, started again ${then ? "on" : "off"}: every answered change is there, the last one whole ${must ? "and kept" : "or not at all"}`, k.killed === true && set === true && w.ok && has(w, M[3], answered) && (!must || kept) && (await p.ask("check")).match === true, { k, set, why: w.why, kept });
        if (kept) answered.push(last);
        if (!then) {
          await p.stop();
          p = start(dir, db);
          await p.ask("settle");
          const w2 = whole(await p.ask("look"));
          // The one never answered may come back from the journal, whole.
          check(`  and on again: the same, whole`, w2.ok && has(w2, M[3], answered) && w2.at[M[3]].size - w.at[M[3]].size <= (kept ? 0 : 1), w2.why);
          if (w2.at[M[3]].has(`n${last}`) && !kept) answered.push(last);
        }
      }
    }
    check("changes the file had not reached came back from the journal", /change\(s\) the JSON file had not reached were read from Postgres/.test(log));
    await p.stop();
    // Killed while a start settles: the first time ever on (the file adopted), and with changes waiting from an outage.
    let off = "";
    for (const at of ["settle-before", "settle-after", "settle-told"]) {
      const db2 = await newDb();
      const d2 = copy();
      p = start(d2, db2, "");
      await p.ask("many", { from: 1, count: 6, m: M[1] });
      await p.stop();
      p = start(d2, db2, "all", { WRITES_DIE: at });
      void p.ask("settle");
      await p.gone;
      p = start(d2, db2);
      await p.ask("settle");
      away(true);
      await p.ask("row", { from: 11, count: 3, m: M[1] });
      await p.stop();
      away(false);
      p = start(d2, db2, "all", { WRITES_DIE: at });
      void p.ask("settle");
      await p.gone;
      p = start(d2, db2);
      await p.ask("settle");
      const w = whole(await p.ask("look"));
      const n2 = numbersIn((await inPg(db2)).inbox, M[1]).size;
      if (!w.ok || w.at[M[1]].size !== 9 || n2 !== 9 || (await p.ask("status")).asides || (await p.ask("check")).match !== true) off ||= `${at}: ${w.why} ${w.at[M[1]].size} ${n2}`;
      await p.stop();
    }
    check("killed at each step of a start's settling, first time on and after an outage: all there, whole, in both", !off, off);
    // Killed at random, 12 times, under a stream of changes.
    let bad = "";
    const ok: number[] = [...answered];
    for (let i = 0; i < 12 && !bad; i++) {
      p = start(dir, db);
      await p.ask("settle");
      const from = (n += 100);
      const rs = Array.from({ length: 40 }, (_, k) => p.ask("one", { n: from + k, m: M[3 + (k % 3)] }).then((r) => (r === "ok" && k % 3 === 0 ? ok.push(from + k) : 0)));
      await sleep(Math.random() * 120);
      await p.kill();
      await Promise.all(rs);
      p = start(dir, db, i % 4 === 3 ? "" : "all");
      await p.ask("settle");
      const w = whole(await p.ask("look"));
      if (!w.ok || !has(w, M[3], ok)) bad = w.why || "an answered change is gone";
      await p.stop();
    }
    check("12 kills at random moments under load: always whole, no answered change gone", !bad, bad);
  }

  console.log("\n4. Two processes, the same member");
  {
    const db = await newDb();
    const da = copy(longer);
    let a = start(da, db);
    await a.ask("settle");
    await a.ask("saved");
    const dbb = copy(da);
    let b = start(dbb, db);
    await b.ask("settle");
    const both = await Promise.all([a.ask("row", { from: 1, count: 80, m: M[0] }), b.ask("row", { from: 501, count: 80, m: M[0] }), a.ask("many", { from: 201, count: 40, m: M[1] }), b.ask("many", { from: 701, count: 40, m: M[1] })]);
    check("every edit answered", both.join() === "80,80,40,40", both);
    const q = await inPg(db);
    const all = (k: "follows" | "profiles" | "pipeline" | "inbox") => numbersIn(q[k], M[0]).size === 160 && numbersIn(q[k], M[1]).size === 80;
    check("not one lost: Postgres holds all 240, in every document", all("follows") && all("profiles") && all("pipeline") && all("inbox"), { f: numbersIn(q.follows, M[0]).size, p: numbersIn(q.profiles, M[0]).size, i: numbersIn(q.inbox, M[1]).size });
    const [sa, sb] = [await a.ask("status"), await b.ask("status")];
    check("they did meet, and ran again on what the other wrote", sa.conflicts + sb.conflicts > 10, { a: sa.conflicts, b: sb.conflicts });
    // Changed by another every single time: given up on in plain words, and what the other wrote survives the next edit.
    await a.ask("rival", { m: M[6] });
    const no = await a.ask("one", { n: 960, m: M[6] });
    const rivals = await a.ask("rival", { m: "" });
    const then = await a.ask("one", { n: 961, m: M[6] });
    const f6 = JSON.stringify((await inPg(db)).follows[M[6]]);
    check("beaten every time: said so, nothing of it kept, and none of the other's edits is overwritten later", /^refused: Others are changing/.test(no) && then === "ok" && rivals > 15 && (f6.match(/rival/g) ?? []).length === rivals && !f6.includes("n960") && f6.includes("n961"), { no, then, rivals, f6: f6.slice(0, 200) });
    // One deletes what the other edits.
    await Promise.all([a.ask("drop", { m: M[4] }), b.ask("row", { from: 900, count: 5, m: M[4] })]);
    const f4 = numbersIn((await inPg(db)).follows, M[4]).size;
    await b.ask("one", { n: 950, m: M[4] });
    check("one deletes while the other adds: what came after the delete is there", numbersIn((await inPg(db)).follows, M[4]).has("n950") && f4 <= 5, f4);
    await a.kill();
    await b.kill();
    a = start(da, db);
    await a.ask("settle");
    const la = await a.ask("look");
    check("either one started again reads both's", numbersIn(la.follows, M[0]).size === 160 && numbersIn(la.pipeline, M[1]).size === 80);
    b = start(dbb, db);
    await b.ask("settle");
    check("and so does the other", numbersIn((await b.ask("look")).profiles, M[0]).size === 160);
    await a.stop();
    await b.stop();
  }

  console.log("\n5. Postgres away");
  {
    const db = await newDb();
    const dir = copy();
    let p = start(dir, db);
    await p.ask("settle");
    await p.ask("row", { from: 1, count: 5, m: M[0] });
    away(true);
    const t0 = Date.now();
    const n = await p.ask("row", { from: 11, count: 20, m: M[0] });
    const took = Date.now() - t0;
    check("20 changes while it is away: every one answered, nobody waits on it", n === 20 && took < 8000 && (await p.ask("status")).mode === "down", { n, took });
    away(false);
    check("back: they go up by themselves", (await p.ask("settle", { ms: 40_000 })) === true && numbersIn((await inPg(db)).follows, M[0]).size === 25 && (await p.ask("check")).match === true, await p.ask("status"));
    // A kill while it is away, started again while it is still away.
    away(true);
    await p.ask("row", { from: 41, count: 5, m: M[0] });
    await p.kill();
    p = start(dir, db);
    check("killed and started again while it is away: the file has them, and members go on", (await p.ask("one", { n: 50, m: M[0] })) === "ok" && has(whole(await p.ask("look")), M[0], [41, 45, 50]));
    away(false);
    await p.ask("settle", { ms: 60_000 });
    let q = await inPg(db);
    check("back: all up, whole", numbersIn(q.inbox, M[0]).size === 31 && whole(await p.ask("look")).ok, numbersIn(q.inbox, M[0]).size);
    // Changed on both sides while this one could not reach it.
    away(true);
    await p.ask("one", { n: 60, m: M[5] });
    const c = new pg.Client({ connectionString: urlOf(db, true) });
    await c.connect();
    await c.query(`UPDATE follows SET doc = '["theirs"]', body = '["theirs"]', hash = 'x', rev = nextval('doc_rev') WHERE id = $1`, [M[5]]);
    away(false);
    await p.ask("settle", { ms: 60_000 });
    const aside = (await c.query("SELECT body FROM replaced_rows WHERE collection = 'follows' AND id = $1", [M[5]])).rows;
    q = await inPg(db);
    check("changed on both sides: the other process's stands, this one's is kept aside, counted and said", JSON.stringify(q.follows[M[5]]) === '["theirs"]' && aside.length === 1 && /n60/.test(aside[0].body) && (await p.ask("status")).asides === 1 && /had changed on both sides/.test(log), { f: q.follows[M[5]], aside: aside.length });
    check("the rest of that change went up", numbersIn(q.pipeline, M[5]).has("n60"));
    // An account closed for good: no trace of it in any table, the copies kept aside and the journal included.
    const purged = await p.ask("purge", { m: M[5] });
    await p.ask("settle");
    await sleep(2500);
    const traces: string[] = [];
    for (const { t: name } of (await c.query<{ t: string }>("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")).rows) {
      const k = (await c.query(`SELECT count(*)::int AS n FROM "${name}" x WHERE x::text LIKE '%n60%' OR (x::text LIKE $1 AND $2 = ANY('{follows,profiles,pipeline,journal,replaced_rows}'::text[]))`, [`%"${M[5]}"%`, name])).rows[0].n;
      if (k) traces.push(`${name} ${k}`);
    }
    check("an account deleted: nothing it wrote is left in any table", !purged?.err && traces.length === 0, { purged, traces });
    await c.end();
    await p.stop();
  }

  console.log("\n5b. Two live processes, current");
  {
    const db = await newDb();
    const da = copy(longer);
    const a = start(da, db);
    await a.ask("settle");
    await a.ask("saved");
    const b = start(copy(da), db);
    await b.ask("settle");
    await sleep(500);
    const took: number[] = [];
    for (let i = 0; i < 40; i++) {
      const [w, o] = i % 2 ? [a, b] : [b, a];
      const seen = o.ask("sees", { m: M[i % 6], n: 3000 + i });
      await w.ask("one", { n: 3000 + i, m: M[i % 6] });
      const done = await w.ask("now");
      took.push(((await seen) ?? Infinity) - done);
    }
    took.sort((x, y) => x - y);
    check("40 edits, each way: the other process has each within a second of its answer", took[39] < 1000, { median: took[20], worst: took[39] });
    console.log(`     (ms after the answer: median ${took[20]}, worst ${took[39]})`);
    const la = await a.ask("look");
    const lb = await b.ask("look");
    const srt = (x: Any) => JSON.stringify(Object.keys(x).sort().map((k) => [k, x[k]]));
    check("both hold the same four documents for everyone", ["follows", "profiles", "pipeline", "inbox"].every((k) => srt(la[k]) === srt(lb[k])));
    await a.ask("drop", { m: M[0] });
    check("a delete at one is a delete at the other", (await b.ask("sees", { m: M[0], n: 3000, not: true, ms: 1500 })) !== null);
    // Its line gone: what was said meanwhile is compared when it is back.
    away(true);
    away(false);
    await a.ask("one", { n: 3100, m: M[7] });
    check("the line lost and back: nothing said meanwhile is missed", (await b.ask("sees", { m: M[7], n: 3100, ms: 20_000 })) !== null);
    await a.ask("settle");
    await b.ask("settle");
    await sleep(1500);
    await a.ask("wide", { n: 3200, many: 400 });
    check("400 documents in one change (more than a notice holds): all there", (await b.ask("sees", { m: `mem_wide_${"399".padStart(40, "0")}`, n: 3200, ms: 3000 })) !== null && Object.keys((await b.ask("look")).follows).filter((k) => k.startsWith("mem_wide")).length === 400);
    const both = await Promise.all([a.ask("row", { from: 4000, count: 60, m: M[8] }), b.ask("row", { from: 5000, count: 60, m: M[8] })]);
    await sleep(1000);
    const [xa, xb] = [await a.ask("look"), await b.ask("look")];
    check("both editing one member while hearing each other: all 120 there, the same at both", both.join() === "60,60" && xa.follows[M[8]].length === 121 && srt(xa.follows) === srt(xb.follows), { both, a: xa.follows[M[8]].length, b: xb.follows[M[8]].length });
    const s1 = await a.ask("status");
    await sleep(700);
    const s2 = await a.ask("status");
    check("and it goes quiet: nothing passed back and forth", s1.heard === s2.heard && s1.commits === s2.commits, { s1, s2 });
    await a.stop();
    await b.stop();
  }

  console.log("\n6. A file that lost them");
  {
    const db = await newDb();
    const dir = copy();
    let p = start(dir, db);
    await p.ask("settle");
    await p.ask("many", { from: 1, count: 12, m: M[0] });
    await p.stop();
    // Off for a while, then a file with half the documents, on again.
    p = start(dir, db, "");
    await p.ask("one", { n: 20, m: M[0] });
    await p.ask("settle");
    await p.stop();
    const file = path.join(dir, "intel.json");
    const s = JSON.parse(readFileSync(file, "utf8"));
    s.follows = {};
    writeFileSync(file, JSON.stringify(s));
    p = start(dir, db);
    await p.ask("one", { n: 21, m: M[0] });
    await sleep(500);
    const q = await inPg(db);
    check("a file with a member document type gone: Postgres's are not deleted, and members go on", Object.keys(q.follows).length === M.length && ["refused", "down"].includes((await p.ask("status")).mode), { n: Object.keys(q.follows).length, st: await p.ask("status") });
    await p.kill();
    // A backup of a time it was off, put in place: until the mirror has judged it, nothing Postgres holds is taken away for it.
    const db2 = await newDb();
    const dir2 = copy();
    p = start(dir2, db2);
    await p.ask("settle");
    await p.ask("one", { n: 30, m: M[3] });
    await p.stop();
    const file2 = path.join(dir2, "intel.json");
    const old = JSON.parse(readFileSync(file2, "utf8"));
    delete old.follows[M[3]];
    old.writes = { off: true };
    writeFileSync(file2, JSON.stringify(old));
    writeFileSync(path.join(dir2, "intel.origin.json"), JSON.stringify({ from: "backup", at: "x" }));
    p = start(dir2, db2);
    const answered = await p.ask("one", { n: 31, m: M[2] });
    await sleep(4000);
    const q2 = await inPg(db2);
    check("a backup put in place: Postgres keeps the document it lacks, and members go on", answered === "ok" && numbersIn(q2.follows, M[3]).has("n30"), { answered, has: Object.keys(q2.follows).length });
    await p.kill();
  }
  check("no member id or text in the log", !/mem_w|\bline \d|"n\d/.test(log), log.match(/.*(mem_w|\bline \d|"n\d).*/)?.[0]);
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  kids.forEach((k) => k.kill("SIGKILL"));
  away(true);
  proxy.close();
  for (const d of DBS) await admin.query(`DROP DATABASE IF EXISTS ${d} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) console.log(log.split("\n").filter((l) => /error|db writes|Error|at /i.test(l) && !/DISK/.test(l)).slice(-25).join("\n"));
process.exit(failed ? 1 : 0);
