/**
 * Commit versions and the change feed (lib/db/version.ts, lib/db/feed.ts, lib/db/README.md), against a real Postgres.
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npx tsx scripts/test-db-feed.mts
 *
 *  1. Versions: strictly larger across 12 runs of a process killed at a random moment (SIGKILL), across a clock set back
 *     a day, and across a lost volume; nothing written with the feed off.
 *  2. The feed: 400 random commits (adds, changes, removals, over every kind of collection) through the mirror. A reader
 *     that follows the feed alone, reading again only the rows it names, ends with the state exactly; every version's
 *     members are the ones whose records changed; the chain of versions has no hole; asking since any earlier version
 *     names everything that differs from it.
 *  3. Restarts: the state at a start ahead of Postgres, behind it, and equal to it; Postgres away mid-run; a write by a
 *     release without the feed; another process writing; a full resync cut off half way; pruning; NOTIFY and LISTEN.
 *  4. Off: with RN_DB_FEED unset the mirror makes none of the feed's tables and writes no version.
 * It makes and drops databases of its own. Without RN_TEST_DATABASE_URL it skips, except in CI (CI=true), where it fails.
 * Counts only: every id and name is made up.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";

const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean | Promise<boolean>, ms: number, every = 20): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    if (await fn()) return true;
    if (Date.now() > end) return false;
    await sleep(every);
  }
}
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DIR = mkdtempSync(path.join(tmpdir(), "rn-feed-"));

/* A child process of part 1: numbers commits and prints each one, until it is killed. */
if (process.env.FEED_CHILD) {
  const { numberState } = await import("../lib/db/version.ts");
  const back = Number(process.env.FEED_CLOCK_BACK ?? 0);
  if (back) {
    const now = Date.now.bind(Date);
    Date.now = () => now() - back;
  }
  const { writeSync } = await import("node:fs");
  for (let i = 0; ; i++) {
    writeSync(1, `${numberState({})}\n`);
    if (i % 50 === 0) await sleep(1);
  }
}

/* Part 4's: the mirror with the feed off, a load and a change. */
if (process.env.FEED_OFF_CHILD) {
  const hook = await import("../lib/db/hook.ts");
  const a = { ledger: [], values: {}, follows: { mem_f1: ["c_1"] } };
  const b = { ...a, follows: { ...a.follows, mem_f2: ["c_2"] } };
  hook.mirrorLoaded(a);
  hook.mirrorNote(b);
  const m = (await hook.mirrorModule())!;
  await until(() => m.mirrorStatus().caughtUp, 20_000);
  const { currentVersion, versionOf } = await import("../lib/db/version.ts");
  console.log(`version ${currentVersion() ?? versionOf(b)}`);
  process.exit(0);
}

if (!ADMIN_URL) {
  if (process.env.CI) {
    console.log("FAIL RN_TEST_DATABASE_URL is not set: CI runs this suite against its postgres service (.github/workflows/ci.yml)");
    process.exit(1);
  }
  console.log("skipped: set RN_TEST_DATABASE_URL to a Postgres role that may create databases");
  process.exit(0);
}
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const DBS = [`rn_feed_${process.pid}`, `rn_feed_off_${process.pid}`];
for (const d of DBS) {
  await admin.query(`DROP DATABASE IF EXISTS ${d}`);
  await admin.query(`CREATE DATABASE ${d}`);
}
const urlOf = (db: string) => {
  const u = new URL(ADMIN_URL);
  u.pathname = `/${db}`;
  return u.toString();
};
try {
  await versions();
  await feed();
  await off();
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  const { closePool } = await import("../lib/db/pool.ts");
  await closePool();
  for (const d of DBS) await admin.query(`DROP DATABASE IF EXISTS ${d} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

/* ---------- 1. versions ---------- */
async function versions() {
  console.log("1. Versions across restarts and crashes");
  const dir = path.join(DIR, "versions");
  const run = (ms: number, extra: Record<string, string> = {}) =>
    new Promise<number[]>((resolve) => {
      let out = "";
      const c = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-db-feed.mts")], { cwd: ROOT, env: { ...process.env, FEED_CHILD: "1", RN_DATA_DIR: dir, ...extra }, stdio: ["ignore", "pipe", "inherit"] });
      c.stdout.on("data", (d) => {
        if (!out) setTimeout(() => c.kill("SIGKILL"), ms);
        out += d;
      });
      // The last line may be cut short by the kill.
      c.on("close", () => resolve(out.split("\n").slice(0, -1).map(Number)));
    });
  let last = 0;
  let ok = true;
  let n = 0;
  const RUNS = 12;
  for (let i = 0; i < RUNS; i++) {
    const xs = await run(5 + Math.random() * 60, i % 3 === 2 ? { FEED_CLOCK_BACK: String(86_400_000) } : {});
    for (const x of xs) {
      if (!(x > last) || !Number.isSafeInteger(x)) ok = false;
      last = x;
      n++;
    }
    if (!xs.length) ok = false;
  }
  check(`${RUNS} runs killed at a random moment (4 with the clock a day back): ${n} versions, each larger than every one before`, ok && n > RUNS * 20, { n, last });
  const onDisk = Number(readFileSync(path.join(dir, "commit-version"), "utf8"));
  check("the number on the disk is one no process passed", onDisk >= last, { onDisk, last });
  rmSync(dir, { recursive: true, force: true });
  await sleep(50);
  // The versions of those runs may be up to a minute ahead of the clock (the reserve); the volume lost, the clock is what is left.
  const after = await run(20);
  check("a lost volume: versions start again from the clock", after.length > 0 && Math.abs(after[0] - Date.now()) < 60_000);
}

/* ---------- 2 and 3. the feed ---------- */
type S = Record<string, any>;
async function feed() {
  console.log("\n2. The feed over random commits");
  Object.assign(process.env, { DATABASE_URL: urlOf(DBS[0]), RN_DATA_DIR: path.join(DIR, "feed"), RN_DB_MIRROR: "1", RN_DB_FEED: "1", RN_DB_CHECK_MINUTES: "0", RN_DB_BACKOFF_MS: "50", RN_DB_BACKOFF_MAX_MS: "200" });
  const hook = await import("../lib/db/hook.ts");
  const F = await import("../lib/db/feed.ts");
  const V = await import("../lib/db/version.ts");
  const { rowsOf, kvRows, TARGETS, KV, sha } = await import("../lib/db/collections.ts");
  const mirror0 = await import("../lib/db/mirror.ts");
  let mirror: typeof mirror0 = mirror0;
  const db = new pg.Client({ connectionString: urlOf(DBS[0]) });
  await db.connect();
  const one = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows[0];

  let x = 11;
  const rnd = (n: number) => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * n);
  };
  const M = Array.from({ length: 12 }, (_, i) => `mem_f${i}`);
  const at = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
  let tick = 0;
  let s: S = {
    companies: [], engagements: [], contacts: [], members: M.map((id) => ({ id, email: `${id}@unit.example`, at: at(0) })),
    values: {}, unlocks: {}, verifications: {}, ledger: [], profiles: {}, follows: {}, pipeline: {}, conversations: [], signals: [],
    namesHidden: [], seen: {}, blocks: {}, proposals: [], flags: {}, billing: { members: {}, events: [], payments: [], ended: [] }, inbox: {}, scan: { roles: {} },
  };
  /** One random change: a new state sharing what it did not touch, as lib/cow.ts leaves it. Returns whose records it changed. */
  const change = (): { next: S; who: string[] | null; in: string } => {
    const m = M[rnd(M.length)];
    const n = ++tick;
    const c = `c_${rnd(60)}`;
    const k = rnd(18);
    if (k === 0) return { next: { ...s, companies: [...s.companies, { id: `c_${n}`, by: m, name: `Unitco ${n}`, at: at(n) }] }, who: [m], in: "companies" };
    if (k === 1) return { next: { ...s, engagements: [...s.engagements, { id: `e_${n}`, companyId: c, by: m, at: at(n) }] }, who: [m], in: "engagements" };
    if (k === 2 && s.engagements.length) {
      const i = rnd(s.engagements.length);
      return { next: { ...s, engagements: s.engagements.filter((_: unknown, j: number) => j !== i) }, who: [s.engagements[i].by], in: "engagements" };
    }
    if (k <= 4) {
      const key = `${c}.about`;
      const was = s.values[key]?.by;
      return { next: { ...s, values: { ...s.values, [key]: { value: `v${n}`, by: m, at: at(n), status: "live" } } }, who: [...new Set([m, ...(was ? [was] : [])])], in: "values" };
    }
    if (k === 5 && Object.keys(s.values).length) {
      const keys = Object.keys(s.values);
      const key = keys[rnd(keys.length)];
      const { [key]: gone, ...rest } = s.values;
      return { next: { ...s, values: rest }, who: [gone.by], in: "values" };
    }
    if (k <= 7) {
      const key = `${c}.rate`;
      const cur: string[] = s.unlocks[key] ?? [];
      const nx = cur.includes(m) ? cur.filter((y) => y !== m) : [...cur, m];
      return { next: { ...s, unlocks: { ...s.unlocks, [key]: nx } }, who: [m], in: "unlocks" };
    }
    if (k <= 10) return { next: { ...s, ledger: [...s.ledger.slice(s.ledger.length > 80 ? 1 : 0), { memberId: m, delta: rnd(5) - 2, reason: "fill", ref: `r${n}`, at: at(n) }] }, who: s.ledger.length > 80 ? [...new Set([m, s.ledger[0].memberId])] : [m], in: "ledger" };
    if (k === 11) return { next: { ...s, follows: { ...s.follows, [m]: [...(s.follows[m] ?? []), `c_${n}`] } }, who: [m], in: "follows" };
    if (k === 12) return { next: { ...s, billing: { ...s.billing, members: { ...s.billing.members, [m]: { proUntil: at(n) } }, events: [...s.billing.events, `ev${n}`] } }, who: [m], in: KV };
    if (k === 13) return { next: { ...s, scan: { roles: { ...s.scan.roles, [`e_${n}`]: { at: at(n) } } } }, who: null, in: KV };
    if (k === 14) {
      const b = M[(M.indexOf(m) + 1) % M.length];
      return { next: { ...s, conversations: [...s.conversations, { id: `v_${n}`, a: m, b, messages: [], readAt: {} }] }, who: [m, b], in: "conversations" };
    }
    if (k === 15) return { next: { ...s, inbox: { ...s.inbox, [m]: [{ at: at(n) }] } }, who: [m], in: "inbox" };
    if (k === 16) return { next: { ...s, seen: { ...s.seen, [m]: at(n) } }, who: [m], in: "seen" };
    return { next: { ...s, proposals: [...s.proposals, { id: `p_${n}`, memberId: m }] }, who: [m], in: "proposals" };
  };
  /** Every row of a state as the feed names it: collection, id -> hash. */
  const rowsIn = async (st: S) => {
    const out = new Map<string, Map<string, string>>();
    const bad = new Set<string>();
    for (const t of TARGETS) out.set(t.key, new Map([...((await rowsOf(t.kind, st[t.key], null, () => {})) ?? new Map())].map(([id, r]) => [id, r.hash])));
    out.set(KV, new Map([...(await kvRows(st, bad, null))].map(([id, r]) => [id, r.hash])));
    return out;
  };
  const same = (a: Map<string, Map<string, string>>, b: Map<string, Map<string, string>>) => {
    for (const k of new Set([...a.keys(), ...b.keys()])) {
      const p = a.get(k) ?? new Map();
      const q = b.get(k) ?? new Map();
      if (p.size !== q.size) return `${k}: ${p.size} rows against ${q.size}`;
      for (const [id, h] of p) if (q.get(id) !== h) return `${k}: a row differs`;
    }
    return "";
  };
  const caughtUp = () => until(() => mirror.mirrorStatus().caughtUp, 20_000, 5);

  hook.mirrorLoaded(s);
  await until(async () => !!(await hook.mirrorModule()), 5000);
  check("the start: a version, held by Postgres", (await caughtUp()) && V.currentVersion() !== null && (await F.heldVersion()) === V.currentVersion());
  check("the start's version is in commits, with everything named as changed", (await one("SELECT count(*)::int AS n FROM commits")).n === 1 && (await F.changesSince(0))!.changed.has(F.EVERYTHING));

  // The follower: a copy of every row, kept by reading again only the rows the feed names.
  let copy = await rowsIn(s);
  let followed = (await F.heldVersion())!;
  const tableOf = new Map(TARGETS.map((t) => [t.key, t]));
  const follow = async () => {
    const f = (await F.changesSince(followed))!;
    if (!f.complete || f.changed.has(F.EVERYTHING)) return { f, all: true };
    for (const [name, t] of f.changed) {
      const target = tableOf.get(name);
      const where = name === KV ? "state_kv" : target!.shared ? `state_rows` : target!.table;
      const into = copy.get(name) ?? new Map<string, string>();
      copy.set(name, into);
      const q = t.whole
        ? await db.query(`SELECT id, hash FROM ${where} ${target?.shared ? "WHERE collection = $1" : ""}`, target?.shared ? [name] : [])
        : await db.query(`SELECT id, hash FROM ${where} WHERE id = ANY($1) ${target?.shared ? "AND collection = $2" : ""}`, target?.shared ? [[...t.ids!, ...t.deleted!], name] : [[...t.ids!, ...t.deleted!]]);
      if (t.whole) into.clear();
      else for (const id of [...t.ids!, ...t.deleted!]) into.delete(id);
      for (const r of q.rows) into.set(r.id, r.hash);
    }
    followed = f.to;
    return { f, all: false };
  };

  const kept: { v: number; rows: Map<string, Map<string, string>> }[] = [];
  let whoOk = 0;
  let whoN = 0;
  let rising = true;
  let lastV = V.currentVersion()!;
  let followOk = "";
  for (let i = 0; i < 400 && !followOk; i++) {
    if (i % 3 === 0) {
      await mirror.whenHeld(V.currentVersion()!, 10_000);
      await follow();
    }
    const c = change();
    s = c.next;
    hook.mirrorNote(s);
    const v = V.versionOf(s)!;
    if (!(v > lastV)) rising = false;
    lastV = v;
    // One in three alone (its members are exactly the ones whose records changed), the rest in bursts that coalesce.
    if (i % 3 === 0) {
      await mirror.whenHeld(v, 10_000);
      const before = followed;
      const alone = (await one("SELECT prev::text FROM commits WHERE version = $1", [v]))?.prev;
      const r = await follow();
      if (alone && Number(alone) === before) {
        whoN++;
        const t = r.f.changed.get(c.in);
        if (t && (c.who === null ? t.members === null : t.members !== null && [...t.members].sort().join() === [...c.who].sort().join())) whoOk++;
      }
      followOk = same(copy, await rowsIn(s));
      if (i % 30 === 0) kept.push({ v, rows: await rowsIn(s) });
    }
  }
  await mirror.whenHeld(V.currentVersion()!, 10_000);
  await follow();
  check("every commit's version is larger than the last", rising);
  check("a reader that only follows the feed holds the state exactly, over 400 random commits", !followOk && !same(copy, await rowsIn(s)), followOk || same(copy, await rowsIn(s)));
  check(`the members named are the ones whose records changed (${whoN} commits on their own)`, whoN > 40 && whoOk === whoN, { whoOk, whoN });
  const chain = (await db.query("SELECT version::text AS v, prev::text AS p FROM commits ORDER BY version")).rows;
  check(`the chain of ${chain.length} versions has no hole`, chain.every((r, i) => i === 0 || r.p === chain[i - 1].v));
  // Since any earlier version: everything that differs between then and now is named.
  let missed = "";
  const nowRows = await rowsIn(s);
  for (const k of kept) {
    const f = (await F.changesSince(k.v))!;
    for (const [name, rows] of nowRows) {
      const was = k.rows.get(name) ?? new Map();
      const t = f.changed.get(name);
      for (const id of new Set([...rows.keys(), ...was.keys()])) {
        if (rows.get(id) === was.get(id)) continue;
        if (!t || (!t.whole && !t.ids!.includes(id) && !t.deleted!.includes(id))) missed = `${name} since version ${kept.indexOf(k)}`;
        if (t && !t.whole && !rows.has(id) && !t.deleted!.includes(id)) missed = `${name}: a removed row not named as removed`;
      }
    }
  }
  check(`asked since ${kept.length} earlier versions, the feed names every row that differs`, kept.length > 10 && !missed, missed);
  check("the mirror still matches", (await mirror.checkNow()).match);

  console.log("\n3. Restarts, outages, other writers");
  let boots = 0;
  /** A new process over the same volume and database: a second copy of the module, with nothing in memory. */
  const restart = async (loaded: S, then: S[] = []) => {
    mirror = (await import(`../lib/db/mirror.ts?boot=${process.pid}-${++boots}`)) as typeof mirror0;
    V.forgetVersions();
    s = loaded;
    V.numberState(loaded);
    mirror.noteLoaded(loaded);
    for (const n of then) {
      s = n;
      V.numberState(n);
      mirror.noteState(n);
    }
    await caughtUp();
  };
  const top = async () => Number((await one("SELECT version::text AS v FROM mirror_version")).v);
  let before = await top();
  await restart(s);
  check("a restart with nothing new: a larger version, nothing named", (await top()) > before && (await F.changesSince(before))!.changed.size === 0, [...(await F.changesSince(before))!.changed.keys()]);
  const behind = s;
  before = await top();
  await restart({ ...s, follows: { ...s.follows, [M[0]]: ["c_exit"] } });
  let f = (await F.changesSince(before))!;
  check("a restart with a change saved at exit (the file ahead of Postgres): named", f.changed.get("follows")?.ids?.join() === M[0] && f.changed.size === 1, [...f.changed.keys()]);
  before = await top();
  await restart(behind, [{ ...behind, seen: { ...behind.seen, mem_f9: "after" } }]);
  f = (await F.changesSince(before))!;
  check("a restart from an older file (a crash lost a change): the row put back is named, and the change after the load too", !!f.changed.get("follows") && f.changed.get("seen")?.ids?.join() === "mem_f9" && (await mirror.checkNow()).match, [...f.changed.keys()]);

  // The volume lost: the server starts empty. The guard refuses (scripts/test-db-guard.mts); once confirmed, what Postgres held is kept.
  const full = s;
  const heldRows = Number((await one("SELECT (SELECT count(*) FROM facts) + (SELECT count(*) FROM ledger) + (SELECT count(*) FROM follows) AS n")).n);
  before = await top();
  mirror = (await import(`../lib/db/mirror.ts?boot=${process.pid}-${++boots}`)) as typeof mirror0;
  V.forgetVersions();
  s = { ledger: [], values: {} };
  V.numberState(s);
  mirror.noteLoaded(s, "new");
  await until(() => !!mirror.mirrorStatus().refusing, 20_000);
  await mirror.confirmHold(mirror.mirrorStatus().refusing!.missing);
  const keptRows = Number((await one("SELECT count(*) AS n FROM replaced_rows WHERE version > $1 AND collection IN ('values', 'ledger', 'follows')", [before])).n);
  const oneKept = (await one("SELECT doc FROM replaced_rows WHERE version > $1 AND collection = 'follows' AND id = $2", [before, Object.keys(full.follows)[0]]))?.doc;
  check("a start on an empty volume: every row Postgres held is kept aside as it was", heldRows > 50 && keptRows === heldRows && JSON.stringify(oneKept) === JSON.stringify(Object.values(full.follows)[0]) && (await one("SELECT count(*)::int AS n FROM ledger")).n === 0, { heldRows, keptRows });
  await restart(full);
  check("and the state put back is mirrored whole again", (await mirror.checkNow()).match);

  // Another process, and a release without the feed, write to the tables.
  before = await top();
  await db.query("UPDATE mirror_version SET version = version + 5");
  s = { ...s, seen: { ...s.seen, mem_f1: "x1" } };
  V.numberState(s);
  mirror.noteState(s);
  check("another process moved the version: refused, then a full resync above it", (await caughtUp()) && (await top()) > before + 5 && (await mirror.checkNow()).match);
  before = await top();
  await db.query(`UPDATE mirror_meta SET value = '{"rows": 1}' WHERE key = 'mirror'`);
  await restart(s);
  check("a release without the feed wrote since: everything is named", (await F.changesSince(before))!.changed.has(F.EVERYTHING));

  // A repair at the same state gets a version of its own.
  before = await top();
  await db.query("DELETE FROM ledger WHERE id IN (SELECT id FROM ledger ORDER BY id LIMIT 2)");
  await mirror.checkNow();
  await until(async () => (await top()) > before && mirror.mirrorStatus().caughtUp, 10_000);
  f = (await F.changesSince(before))!;
  check("a repair is a version too, and names the rows it put back", (await top()) > before && f.changed.get("ledger")?.ids?.length === 2 && V.versionOf(s) === (await top()), [...f.changed.keys()]);

  // A full resync cut off half way: its rows stay, no version is held, and the next one still names them.
  before = await top();
  const many = { ...s, ledger: [...s.ledger, ...Array.from({ length: 12_000 }, (_, i) => ({ memberId: M[i % 12], delta: 1, reason: "fill", ref: `big${i}`, at: at(i) }))] };
  const lock = new pg.Client({ connectionString: urlOf(DBS[0]) });
  await lock.connect();
  await lock.query("BEGIN");
  // The last statement of a full resync waits here, after the parts before it are committed.
  await lock.query("SELECT * FROM mirror_meta WHERE key = 'mirror' FOR UPDATE");
  mirror = (await import(`../lib/db/mirror.ts?boot=${process.pid}-${++boots}`)) as typeof mirror0;
  V.forgetVersions();
  V.numberState(many);
  mirror.noteLoaded(many);
  await until(async () => (await one("SELECT syncing FROM mirror_version")).syncing === true, 20_000);
  const mid = await one("SELECT syncing, version::text AS v FROM mirror_version");
  check("half way through a full resync Postgres says it holds no version whole", mid.syncing === true && Number(mid.v) === before);
  // Killed there.
  await until(async () => (await one(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name = 'merlin-mirror' AND wait_event_type = 'Lock'`)).n > 0, 20_000);
  await db.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'merlin-mirror' AND wait_event_type = 'Lock'`);
  await lock.query("ROLLBACK");
  await lock.end();
  await caughtUp();
  f = (await F.changesSince(before))!;
  check("cut off and run again: held whole, and everything written is named", (await one("SELECT syncing FROM mirror_version")).syncing === false && f.changed.get("ledger")?.whole === true && (await mirror.checkNow()).match, [...f.changed.keys()]);
  s = many;

  // LISTEN and pruning.
  const heard: number[] = [];
  let connects = 0;
  const stop = await F.listenFeed((n) => (n ? heard.push(n.v) : connects++));
  s = { ...s, seen: { ...s.seen, mem_f2: "x2" } };
  V.numberState(s);
  mirror.noteState(s);
  await mirror.whenHeld(V.versionOf(s)!, 10_000);
  check("NOTIFY: another process hears the version", (await until(() => heard.includes(V.versionOf(s)!), 5000)) && connects === 1, heard);
  await db.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'merlin-listen'`);
  check("a dropped LISTEN connects again and says so", await until(() => connects === 2, 10_000));
  await stop();
  before = await top();
  await mirror.pruneFeed(0);
  check("pruned: a reader further back starts over, one at the current version goes on", (await F.changesSince(before - 1))!.complete === false && (await F.changesSince(before))!.complete === true && (await one("SELECT count(*)::int AS n FROM changes")).n === 0);
  check("waiting for a version that never comes gives up in time", (await mirror.whenHeld(V.currentVersion()! + 1e9, 50)) === false);
  await db.end();
}

/* ---------- 4. off ---------- */
async function off() {
  console.log("\n4. The feed off");
  const { closePool } = await import("../lib/db/pool.ts");
  await closePool();
  delete process.env.RN_DB_FEED;
  delete process.env.RN_DB_READS;
  const dir = path.join(DIR, "off");
  Object.assign(process.env, { DATABASE_URL: urlOf(DBS[1]), RN_DATA_DIR: dir });
  const child = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-db-feed.mts")], { cwd: ROOT, env: { ...process.env, FEED_OFF_CHILD: "1" }, stdio: ["ignore", "pipe", "inherit"] });
  let said = "";
  child.stdout.on("data", (d) => (said += d));
  await new Promise((r) => child.on("close", r));
  const db = new pg.Client({ connectionString: urlOf(DBS[1]) });
  await db.connect();
  check("the mirror copies as before", Number((await db.query("SELECT count(*) AS n FROM follows")).rows[0].n) === 2 && /db mirror: backfill done/.test(said));
  const t = (await db.query("SELECT to_regclass('changes') AS a, to_regclass('commits') AS b, to_regclass('mirror_version') AS c")).rows[0];
  check("the mirror works as phase A: none of the feed's tables", t.a === null && t.b === null && t.c === null, t);
  check("no version given, no file written", /version null/.test(said) && !existsSync(path.join(dir, "commit-version")));
  await db.end();
}
