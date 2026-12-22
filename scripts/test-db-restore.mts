/**
 * Rebuilding intel.json from Postgres (scripts/restore-from-postgres.mjs, lib/db/exact.ts, docs/RESTORE-RUNBOOK.md E).
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npx tsx scripts/test-db-restore.mts
 *
 *  1. Places: over random edits (added, cut, moved, rewritten, trimmed) the order kept is the array's, and an ordinary change
 *     writes few places.
 *  2. The rehearsal, on a production-sized state after 300 random commits: the file rebuilt is the state byte for byte; Merlin
 *     loads it as intel.restore.json; the next start's mirror finds Postgres already matching, writes nothing and the guard
 *     lets it through. Timed.
 *  3. The feed switched on over a copy made without it: every row gets its text and place once, then the same.
 *  4. What it refuses: a file already there, intel.json, Postgres part way through a resync, a row whose text was altered, an
 *     empty database. Nothing is ever written over.
 *  5. A loss confirmed by mistake: --list, then --undo brings the rows back.
 *  6. The feed never on: refused as inexact, and with --accept-inexact every fact is there, in time order.
 * Without RN_TEST_DATABASE_URL it skips, except in CI (CI=true), where it fails. Counts only; everything is made up.
 */
import { spawnSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { makeState } from "./db-reads-world.mts";

const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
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
type S = Record<string, any>;

/* Children: Merlin loading a data folder (its text as loaded), and the mirror with the feed off. */
if (process.env.RESTORE_CHILD === "load") {
  const { loadState } = await import("../lib/table.ts");
  const s = (await loadState()) as unknown as S;
  const { mirrorModule } = await import("../lib/db/hook.ts");
  const m = await mirrorModule();
  if (m) await until(() => m.mirrorStatus().caughtUp || !!m.mirrorStatus().refusing, 60_000);
  const st = m?.mirrorStatus();
  writeFileSync(process.env.RESTORE_OUT!, JSON.stringify({ ledger: s.ledger, members: s.members.length, facts: Object.keys(s.values), upserted: st?.upserted, deleted: st?.deleted, refusing: !!st?.refusing, caughtUp: st?.caughtUp }));
  process.exit(0);
}
if (process.env.RESTORE_CHILD === "plain") {
  const { mirrorLoaded, mirrorModule } = await import("../lib/db/hook.ts");
  mirrorLoaded(JSON.parse(readFileSync(process.env.RESTORE_IN!, "utf8")));
  const m = (await mirrorModule())!;
  await until(() => m.mirrorStatus().caughtUp, 60_000);
  process.exit(m.mirrorStatus().caughtUp ? 0 : 1);
}

// The collections' tables are settled when lib/db/collections.ts loads: as with the feed on, from the start.
Object.assign(process.env, { DATABASE_URL: ADMIN_URL || "postgres://none", RN_DB_MIRROR: "1", RN_DB_FEED: "1" });
console.log("1. Places");
{
  const { places } = await import("../lib/db/exact.ts");
  let x = 3;
  const rnd = (n: number) => ((x = (x * 48271) % 2147483647), x % n);
  let ids = Array.from({ length: 200 }, (_, i) => `r${i}`);
  let had: Map<string, number> | undefined;
  let bad = 0;
  let most = 0;
  for (let i = 0; i < 4000; i++) {
    const next = [...ids];
    const k = rnd(7);
    if (k <= 1) next.push(`n${i}`);
    else if (k === 2) next.splice(rnd(next.length + 1), 0, `m${i}`);
    else if (k === 3) next.splice(rnd(next.length), 1 + rnd(3));
    else if (k === 4 && next.length) next[rnd(next.length)] = `w${i}`;
    else if (k === 5) next.splice(0, rnd(4));
    else if (next.length) next.splice(rnd(next.length), 0, ...next.splice(rnd(next.length), 1));
    while (next.length < 40) next.push(`f${i}_${next.length}`);
    const p = places(next, had);
    const back = [...p.pos].sort((a, b) => a[1] - b[1]).map((r) => r[0]);
    if (back.join() !== next.join() || new Set(p.pos.values()).size !== next.length || [...p.pos].some(([id, v]) => had?.get(id) !== v && !p.moved.includes(id))) bad++;
    if (had) most = Math.max(most, p.moved.length);
    ids = next;
    had = p.pos;
  }
  check("4,000 random edits: the places give the array's order, and every new place is named", bad === 0, bad);
  // The same gap split until no number is left in it.
  let xs = ["a", "z"];
  let pos = places(xs, undefined).pos;
  for (let i = 0; i < 200; i++) {
    xs = ["a", `g${i}`, ...xs.slice(1)];
    pos = places(xs, pos).pos;
  }
  check("one gap split 200 times: still in order", [...pos].sort((a, b) => a[1] - b[1]).map((r) => r[0]).join() === xs.join());
  const long = Array.from({ length: 5000 }, (_, i) => `l${i}`);
  const p0 = places(long, undefined).pos;
  check("a row added, and 100 cut from the front: 1 place written, then none", places([...long, "new"], p0).moved.join() === "new" && places(long.slice(100), p0).moved.length === 0);
}
{
  const { SHARED_ARRAYS, TABLES } = (await import("./restore-from-postgres.mjs")) as { SHARED_ARRAYS: string[]; TABLES: Record<string, [string, string]> };
  const { TARGETS } = await import("../lib/db/collections.ts");
  const own = TARGETS.filter((t) => !t.shared).map((t) => `${t.key} ${t.table} ${t.kind[0]}`).sort().join();
  check("the script's own list of tables and arrays is the mirror's", own === Object.entries(TABLES).map(([k, [t, kind]]) => `${k} ${t} ${kind}`).sort().join() && [...SHARED_ARRAYS].sort().join() === TARGETS.filter((t) => t.shared && t.kind === "array").map((t) => t.key).sort().join());
}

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
const DBS = ["a", "b", "c", "none"].map((x) => `rn_restore_${x}_${process.pid}`);
for (const d of DBS) {
  await admin.query(`DROP DATABASE IF EXISTS ${d}`);
  await admin.query(`CREATE DATABASE ${d}`);
}
const urlOf = (db: string) => {
  const u = new URL(ADMIN_URL);
  u.pathname = `/${db}`;
  return u.toString();
};
const DIR = mkdtempSync(path.join(tmpdir(), "rn-restore-"));
const clean: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL)/.test(k)) clean[k] = v;
/** The script as an operator runs it: plain node. */
const restore = (db: string, ...args: string[]) => {
  const t = Date.now();
  const r = spawnSync(process.execPath, ["scripts/restore-from-postgres.mjs", ...args], { cwd: ROOT, env: { ...clean, DATABASE_URL: urlOf(db) }, encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr, ms: Date.now() - t };
};
const child = (env: Record<string, string>) => new Promise<number>((r) => spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-db-restore.mts")], { cwd: ROOT, env: { ...clean, RN_DB_MIRROR: "1", RN_DB_CHECK_MINUTES: "0", ...env }, stdio: ["ignore", "ignore", "inherit"] }).on("close", (c) => r(c ?? 1)));
try {
  await rehearse();
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  await (await import("../lib/db/pool.ts")).closePool();
  for (const d of DBS) await admin.query(`DROP DATABASE IF EXISTS ${d} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

async function rehearse() {
  console.log("\n2. The rehearsal, on a production-sized state");
  Object.assign(process.env, { DATABASE_URL: urlOf(DBS[0]), RN_DATA_DIR: path.join(DIR, "a"), RN_DB_MIRROR: "1", RN_DB_FEED: "1", RN_DB_CHECK_MINUTES: "0", RN_DB_BACKOFF_MS: "50" });
  const hook = await import("../lib/db/hook.ts");
  const { draftOf } = await import("../lib/cow.ts");
  const V = await import("../lib/db/version.ts");
  const w = makeState(1);
  let s: S = { ...w.state, held: [], namesHidden: ["mem_r1", "mem_r2"], brandNew: { z: 1, a: [3, 1, 2] }, leadersRun: null, starterPeople: [], fixes: {} };
  hook.mirrorLoaded(s);
  const m = (await hook.mirrorModule())!;
  await until(() => m.mirrorStatus().caughtUp, 120_000);
  const commit = (fn: (d: S) => void) => {
    const d = draftOf(s as any);
    fn(d.root as any);
    s = d.finish() as any;
    hook.mirrorNote(s);
  };
  for (let i = 0; i < 300; i++) {
    commit((d) => {
      w.change(d);
      if (i % 20 === 0) d.ledger.splice(w.rnd(d.ledger.length), 0, { memberId: "mem_r1", delta: 1, reason: "fill", ref: `mid${i}`, at: "2020" });
      if (i % 25 === 0) d.companies.push(d.companies.shift());
      if (i % 30 === 0) d.namesHidden = [`mem_r${i}`, ...d.namesHidden];
    });
    if (i % 3 === 0) await m.whenHeld(V.currentVersion()!, 20_000);
  }
  await until(() => m.mirrorStatus().caughtUp, 60_000);
  check("the mirror's match check covers order and text too: match", (await m.checkNow()).match);
  const db = new pg.Client({ connectionString: urlOf(DBS[0]) });
  await db.connect();
  const want = JSON.stringify(s);
  const file = path.join(DIR, "rebuilt.json");
  const r = restore(DBS[0], "--out", file);
  const rows = m.mirrorStatus().rows;
  console.log(`  ${rows} rows, ${(want.length / 1e6).toFixed(1)} MB: rebuilt and verified in ${r.ms} ms`);
  check("rebuilt: exit 0, every collection verified, counts only in what it says", r.code === 0 && /Verified: (\d+) of \1 collections/.test(r.out) && !/mem_r|c_\d+|<</.test(r.out), r.out.slice(-600));
  check("the file is the state, byte for byte", existsSync(file) && readFileSync(file, "utf8") === want);
  check("readable by its owner alone", (statSync(file).mode & 0o077) === 0);

  // Merlin starts on it, on an empty volume, with Postgres as it was.
  const vol = path.join(DIR, "volume");
  mkdirSync(vol);
  copyFileSync(file, path.join(vol, "intel.restore.json"));
  const seed = path.join(DIR, "seed.json");
  writeFileSync(seed, JSON.stringify({ builtAt: "2026-01-01", members: [], companies: [], engagements: [], contacts: [] }));
  const loadedAt = path.join(DIR, "loaded.json");
  const code = await child({ RESTORE_CHILD: "load", RESTORE_OUT: loadedAt, RN_DATA_DIR: vol, RN_INTEL_SEED: seed, RN_DB_FEED: "1", DATABASE_URL: urlOf(DBS[0]), RN_TEST_CLEANUP: "off" });
  const l = code === 0 ? (JSON.parse(readFileSync(loadedAt, "utf8")) as S) : {};
  check("Merlin loads it as intel.restore.json, the credit history in the same order", code === 0 && JSON.stringify(l.ledger?.slice(0, s.ledger.length)) === JSON.stringify(s.ledger) && l.members === s.members.length, code);
  check("and the mirror goes on from it: the guard passes, no row deleted, almost none written", l.caughtUp === true && l.refusing === false && l.deleted <= 5 && l.upserted <= 5, { ...l, ledger: undefined, facts: undefined });

  console.log("\n4. What it refuses");
  const st = statSync(file).mtimeMs;
  const again = restore(DBS[0], "--out", file);
  check("a file already there: refused and untouched", again.code === 1 && /already there/.test(again.out) && statSync(file).mtimeMs === st && readFileSync(file, "utf8") === want, again.out);
  check("intel.json itself: refused", restore(DBS[0], "--out", path.join(DIR, "intel.json")).code === 1 && !existsSync(path.join(DIR, "intel.json")));
  const f2 = path.join(DIR, "two.json.gz");
  await db.query("UPDATE mirror_version SET syncing = true");
  const mid = restore(DBS[0], "--out", f2);
  await db.query("UPDATE mirror_version SET syncing = false");
  check("Postgres part way through a resync: refused", mid.code === 1 && /part way/.test(mid.out) && !existsSync(f2), mid.out);
  await db.query(`UPDATE facts SET body = replace(body, 'fact', 'edit') WHERE id = (SELECT id FROM facts WHERE doc->>'value' LIKE '%fact%' ORDER BY id LIMIT 1)`);
  const alt = restore(DBS[0], "--out", f2);
  check("a row whose text was altered: named by count, nothing written", alt.code === 2 && /NOT EXACT: values 1\./.test(alt.out) && !existsSync(f2), alt.out.slice(-400));
  check("a database with no mirror: refused", restore(DBS[3], "--out", f2).code === 1 && !existsSync(f2));
  await db.query("UPDATE facts SET body = NULL WHERE body LIKE '%edit%'");
  check("the match check sees a row with no text, and repairs it", !(await m.checkNow()).match && (await until(() => m.mirrorStatus().caughtUp, 20_000)) && (await m.checkNow()).match);
  await db.query("UPDATE ledger SET pos = -pos");
  check("and an array turned round", (await m.checkNow()).mismatched[0]?.order === true && (await until(() => m.mirrorStatus().caughtUp, 20_000)) && (await m.checkNow()).match);
  const gz = restore(DBS[0], "--out", f2);
  check("gzipped, for a slow link", gz.code === 0 && existsSync(f2) && statSync(f2).size < want.length / 2, gz.out.slice(-200));

  console.log("\n5. A loss confirmed by mistake");
  const fresh = (await import(`../lib/db/mirror.ts?boot=${process.pid}`)) as typeof m;
  const empty = { ledger: [{ memberId: "mem_new", delta: 1, reason: "fill", ref: "after", at: "2027" }], values: {} };
  V.numberState(empty);
  fresh.noteLoaded(empty, "new");
  await until(() => !!fresh.mirrorStatus().refusing, 60_000);
  await fresh.confirmHold(fresh.mirrorStatus().refusing!.missing);
  const list = restore(DBS[0], "--list");
  const batch = /batch (\d+) .* (\d+) rows/.exec(list.out.trim().split("\n").pop()!);
  check("--list names the batch and its rows", list.code === 0 && !!batch && Number(batch[2]) >= rows - 5, list.out);
  const f3 = path.join(DIR, "undone.json");
  const un = restore(DBS[0], "--out", f3, "--undo", batch?.[1] ?? "0");
  const u = existsSync(f3) ? (JSON.parse(readFileSync(f3, "utf8")) as S) : {};
  check("--undo brings every row back, and keeps what came after", un.code === 0 && Object.keys(u.values ?? {}).length === Object.keys(s.values).length && u.ledger?.length === s.ledger.length + 1 && JSON.stringify(u.profiles) === JSON.stringify(s.profiles) && JSON.stringify(u.brandNew) === JSON.stringify(s.brandNew), un.out.slice(-400));
  await db.end();

  console.log("\n3 and 6. The feed never on, then switched on");
  const small = { ...makeState(0.1).state, brandNew: { z: 1, a: 2 } } as S;
  const inFile = path.join(DIR, "small.json");
  writeFileSync(inFile, JSON.stringify(small));
  check("(a copy made without the feed)", (await child({ RESTORE_CHILD: "plain", RESTORE_IN: inFile, RN_DATA_DIR: path.join(DIR, "b"), DATABASE_URL: urlOf(DBS[1]) })) === 0);
  const f4 = path.join(DIR, "plain.json");
  const no = restore(DBS[1], "--out", f4);
  check("the feed never on: refused as inexact, and it says why", no.code === 2 && /never on/.test(no.out) && !existsSync(f4), no.out.slice(-300));
  const yes = restore(DBS[1], "--out", f4, "--accept-inexact");
  const sorted = (x: unknown): unknown => (Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : x);
  const got = existsSync(f4) ? (JSON.parse(readFileSync(f4, "utf8")) as S) : {};
  const lines = (xs: S[] = []) => xs.map((x) => JSON.stringify(sorted(x))).sort().join();
  check("--accept-inexact: every record there, the credit history in time order", yes.code === 2 && lines(got.ledger) === lines(small.ledger) && got.ledger.every((l: S, i: number) => !i || got.ledger[i - 1].at <= l.at) && JSON.stringify(sorted(got.values)) === JSON.stringify(sorted(small.values)) && JSON.stringify(sorted(got.brandNew)) === JSON.stringify(sorted(small.brandNew)), yes.out.slice(-300));
  check("(the feed on, over that copy)", (await child({ RESTORE_CHILD: "plain", RESTORE_IN: inFile, RN_DB_FEED: "1", RN_DATA_DIR: path.join(DIR, "b"), DATABASE_URL: urlOf(DBS[1]) })) === 0);
  const f5 = path.join(DIR, "exact.json");
  const ex = restore(DBS[1], "--out", f5);
  check("the feed switched on: one start later the rebuild is byte for byte", ex.code === 0 && readFileSync(f5, "utf8") === JSON.stringify(small), ex.out.slice(-300));
}
