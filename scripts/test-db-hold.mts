/**
 * The guard's hold is never lost (lib/db/mirror.ts refuse, lib/db/origin.ts): an older backup the mirror refused, or had no time to
 * refuse, is refused by the next start too, and not one row leaves Postgres.
 *
 *   npx tsx scripts/test-db-hold.mts        with RN_TEST_DATABASE_URL (a role that may create databases)
 *
 * Real starts of lib/table.ts on a volume of made-up lines, each a process killed with SIGKILL, and the moment forced from
 * outside: Postgres slow to take the hold, refusing it, away when the backup is put in place, or slow or failing when the next
 * start reads it. The backup is 3 credit lines short, too few for the guard to notice by itself.
 * And the other way: an ordinary start, the first after the upgrade included (no mark on the volume), goes through; what it removes
 * is kept aside in the same transaction, feed on or off, and is not removed when it can't be kept.
 * Without the database it skips, except in CI (CI=true), where it fails.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
if (process.env.HOLD_CHILD) {
  const t = await import("../lib/table.ts");
  await t.loadState();
  if (process.env.HOLD_CHILD === "write") {
    // A member's change: the file on the volume is this state from now on.
    await t.tableInternals.mutate((d) => void ((d.seen as Record<string, unknown>).mem_a = new Date().toISOString()));
    await t.saved();
    console.log("SAVED");
  }
  const { mirrorModule } = await import("../lib/db/hook.ts");
  for (;;) {
    const m = (await mirrorModule())?.mirrorStatus();
    console.log(`ST ${JSON.stringify({ caughtUp: m?.caughtUp, refusing: m?.refusing?.why ?? null, missing: m?.refusing?.missing ?? 0, failures: m?.failures })}`);
    await sleep(50);
  }
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 900)}`);
};
const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
if (!ADMIN_URL) {
  if (process.env.CI) check("RN_TEST_DATABASE_URL is set in CI", false);
  else console.log("SKIP: RN_TEST_DATABASE_URL is not set");
  process.exit(failed ? 1 : 0);
}
const DB = `rn_hold_${process.pid}`;
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
await admin.query(`CREATE DATABASE ${DB}`);
const u = new URL(ADMIN_URL);
u.pathname = `/${DB}`;
const open = async () => {
  const c = new pg.Client({ connectionString: u.toString() });
  c.on("error", () => {});
  await c.connect();
  return c;
};
const db = await open();
const DIR = mkdtempSync(path.join(tmpdir(), "rn-hold-"));
const file = (n: string) => path.join(DIR, n);
const M = ["mem_a", "mem_b", "mem_c", "mem_d"];
const LINES = Array.from({ length: 200 }, (_, i) => ({ memberId: M[i % 4], delta: 1, reason: "fill", ref: `c_${i}.x`, at: new Date(1.76e12 + i * 1000).toISOString() }));
const state = (n: number) => JSON.stringify({ ledger: LINES.slice(0, n), values: {}, seen: {}, follows: {}, profiles: {} });
mkdirSync(path.join(DIR, "backups"), { recursive: true });
writeFileSync(file("intel-seed.json"), JSON.stringify({ builtAt: "2026-01-01T00:00:00.000Z", members: M.map((id) => ({ id, name: `${id} Made`, email: `${id}@example.com`, title: "Fractional CRO", token: `tok-${id}-0001` })), companies: [], engagements: [], contacts: [] }));

const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL)/.test(k)) env[k] = v;
const children: ChildProcess[] = [];
process.on("exit", () => children.forEach((c) => c.kill("SIGKILL")));
interface St { caughtUp?: boolean; refusing: string | null; missing: number; failures?: number }
interface Run { st: () => St | null; out: () => string; kill: () => Promise<void> }
/** A start of the app on the volume. */
function boot(how: "read" | "write" = "read", over: Record<string, string> = {}): Run {
  const c = spawn(process.execPath, ["--import", "tsx", path.resolve("scripts/test-db-hold.mts")], {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...env, HOLD_CHILD: how, DATABASE_URL: u.toString(), RN_DATA_DIR: DIR, RN_DB_MIRROR: "1", RN_DB_CHECK_MINUTES: "0", RN_DB_BACKOFF_MS: "50", RN_LOGO_LOOKUP: "off", RN_TEST_CLEANUP: "off", ...over },
  });
  children.push(c);
  let out = "";
  c.stdout!.on("data", (d) => (out += d));
  c.stderr!.on("data", (d) => (out += d));
  return {
    out: () => out.replace(/^ST .*\n/gm, ""),
    st: () => {
      const l = out.split("\n").filter((x) => x.startsWith("ST ") && x.endsWith("}")).pop();
      return l ? (JSON.parse(l.slice(3)) as St) : null;
    },
    kill: () => new Promise((r) => (c.exitCode !== null || c.signalCode ? r() : (c.on("close", () => r()), c.kill("SIGKILL")))),
  };
}
const until = async (f: () => boolean | Promise<boolean>, ms = 30_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(25)) if (await f()) return true;
  return false;
};
const n = async (sql: string) => Number((await db.query(sql)).rows[0].n);
const lines = () => n("SELECT count(*) AS n FROM ledger WHERE id <> ''");
const holds = () => n("SELECT count(*) AS n FROM mirror_meta WHERE key = 'hold'");
const settled = (r: Run) => until(() => !!r.st()?.caughtUp || !!r.st()?.refusing);
/** The next start, on the file the one before left: refused, for the reason the first one had, and Postgres whole. */
async function refusedNext(name: string, before: number, why: RegExp) {
  const r = boot();
  await settled(r);
  const st = r.st();
  await r.kill();
  check(`${name}: the next start is refused`, !!st?.refusing && !st.caughtUp, { st, out: r.out().slice(-500) });
  check(`...for the reason the first one had`, why.test(st?.refusing ?? ""), st);
  check(`...no line left Postgres, and the hold is written there`, (await lines()) === before && (await holds()) === 1, { lines: await lines(), before, holds: await holds() });
}
/** The right file back: goes on by itself, nothing confirmed. */
async function right(): Promise<number> {
  writeFileSync(file("intel.json"), state(200));
  const r = boot();
  const ok = await until(() => !!r.st()?.caughtUp);
  await r.kill();
  const left = await lines();
  if (!ok || left < 200 || (await holds())) check("the right file back: it goes on by itself", false, { ok, left, holds: await holds(), st: r.st(), out: r.out().slice(-500) });
  return left;
}
const restore = () => writeFileSync(file("intel.restore.json"), state(197));
try {
  let before = await right();
  check("the first copy: 200 lines in Postgres", before >= 200);

  {
    // Nothing forced: how it went before too.
    restore();
    const r = boot("write");
    await until(async () => !!r.st()?.refusing && (await holds()) === 1);
    await r.kill();
    await refusedNext("A backup refused, then a restart", before, /backup/);
  }
  before = await right();
  {
    // Postgres is slow to take the hold, and the process dies before it has.
    restore();
    const l = await open();
    await l.query("BEGIN; LOCK TABLE mirror_meta IN SHARE MODE");
    const r = boot("write");
    await until(async () => (await n("SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE 'INSERT INTO mirror_meta%'")) > 0);
    await sleep(300);
    const said = !!r.st()?.refusing || /REFUSING/.test(r.out());
    await until(() => /SAVED/.test(r.out()));
    await r.kill();
    await db.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE 'INSERT INTO mirror_meta%'");
    await l.query("COMMIT");
    await l.end();
    check("Postgres slow to take the hold: nothing says it is refused until it is written", !said);
    await refusedNext("...and killed before it was", before, /backup/);
  }
  before = await right();
  {
    // Postgres refuses the hold's write once, then answers again; the process lives on for a while.
    restore();
    await db.query("CREATE OR REPLACE FUNCTION no_hold() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'made up'; END $$");
    await db.query("CREATE TRIGGER no_hold BEFORE INSERT ON mirror_meta FOR EACH ROW WHEN (NEW.key = 'hold') EXECUTE FUNCTION no_hold()");
    const r = boot("write");
    await until(() => (r.st()?.failures ?? 0) > 0);
    check("the hold's write fails: not said to be refused, and nothing left Postgres", !r.st()?.refusing && !r.st()?.caughtUp && (await lines()) === before, r.st());
    await db.query("DROP TRIGGER no_hold ON mirror_meta");
    check("...tried again until it is written, then said", await until(async () => (await holds()) === 1 && r.st()?.refusing === "backup", 8000), { holds: await holds(), st: r.st() });
    await until(() => /SAVED/.test(r.out()));
    await r.kill();
    await refusedNext("...and restarted", before, /backup/);
  }
  before = await right();
  for (const [name, put] of [["a backup put in place on purpose", restore], ["the newest daily backup in the place of a damaged file", () => (writeFileSync(file("backups/intel-2026-01-02.json"), state(197)), writeFileSync(file("intel.json"), '{"ledger":[{'))]] as const) {
    // Postgres away for the whole of the first start: nothing could be compared, let alone written.
    put();
    const r = boot("write", { DATABASE_URL: "postgres://nobody@127.0.0.1:1/none" });
    await until(() => /SAVED/.test(r.out()) && (r.st()?.failures ?? 0) > 0);
    await r.kill();
    await refusedNext(`Postgres away while ${name} started`, before, /backup/);
    rmSync(file("backups/intel-2026-01-02.json"), { force: true });
    before = await right();
  }
  {
    // The next start's read of the hold: slow, then failing, then answered.
    restore();
    const r = boot("write");
    await until(async () => !!r.st()?.refusing && (await holds()) === 1 && /SAVED/.test(r.out()));
    await r.kill();
    const l = await open();
    await l.query("BEGIN; LOCK TABLE mirror_meta IN ACCESS EXCLUSIVE MODE");
    const slow = boot();
    await until(() => !!slow.st(), 20_000);
    await sleep(2500);
    check("the read of the hold is slow: the start waits, nothing leaves Postgres", !slow.st()?.caughtUp && (await lines()) === before, slow.st());
    await l.query("COMMIT");
    await l.end();
    await settled(slow);
    check("...and is refused once it is read", slow.st()?.refusing === "backup" && (await lines()) === before, slow.st());
    await slow.kill();
    await db.query("ALTER TABLE mirror_meta RENAME COLUMN value TO value_x");
    const bad = boot();
    await until(() => (bad.st()?.failures ?? 0) > 1);
    check("the read of the hold fails: the start does not go through, nothing leaves Postgres", !bad.st()?.caughtUp && (await lines()) === before, bad.st());
    await db.query("ALTER TABLE mirror_meta RENAME COLUMN value_x TO value");
    await settled(bad);
    check("...and is refused once it is read", bad.st()?.refusing === "backup" && (await lines()) === before, bad.st());
    await bad.kill();
  }
  before = await right();
  {
    // The volume empty and Postgres away, then a restart on what that start wrote.
    rmSync(file("intel.json"), { force: true });
    rmSync(file("backups"), { recursive: true, force: true });
    const r = boot("write", { DATABASE_URL: "postgres://nobody@127.0.0.1:1/none" });
    await until(() => /SAVED/.test(r.out()) && (r.st()?.failures ?? 0) > 0);
    await r.kill();
    await refusedNext("Postgres away while an empty volume started", before, /new/);
    mkdirSync(file("backups"), { recursive: true });
  }
  before = await right();
  const MARK = file("intel.origin.json");
  check("settled: the volume keeps no mark of it", !readdirSync(DIR).some((f) => /intel\.origin/.test(f)), readdirSync(DIR));

  console.log("Ordinary starts");
  for (const feed of ["off", "on"]) {
    const over: Record<string, string> = feed === "on" ? { RN_DB_FEED: "1" } : {};
    const go = async () => {
      const r = boot("read", over);
      await settled(r);
      const st = r.st();
      await r.kill();
      return { st, out: r.out().slice(-500) };
    };
    // As production will: a volume and a Postgres from the release before, nothing of this one's on either.
    await db.query("DROP TABLE IF EXISTS replaced_rows");
    writeFileSync(file("intel.json"), state(200));
    const first = await go();
    check(`the feed ${feed}: the first start after the upgrade, no mark on the volume, goes through`, !!first.st?.caughtUp && !first.st.refusing && !existsSync(MARK) && (await lines()) === before, first);
    // Killed before its last write reached the disk: 2 lines fewer, no backup anywhere.
    await db.query("DROP TABLE IF EXISTS replaced_rows");
    writeFileSync(file("intel.json"), state(198));
    const less = await go();
    check("...and one whose file is 2 lines behind goes through too, no false refusal", !!less.st?.caughtUp && !less.st.refusing && (await lines()) === before - 2, less);
    check("...the 2 lines are kept aside, the table made for it", (await n("SELECT count(*) AS n FROM replaced_rows WHERE collection = 'ledger'")) === 2);
    before = await right();
    // Kept or not removed: the table takes nothing.
    await db.query("CREATE OR REPLACE FUNCTION no_keep() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'made up'; END $$");
    await db.query("CREATE TRIGGER no_keep BEFORE INSERT ON replaced_rows FOR EACH ROW EXECUTE FUNCTION no_keep()");
    writeFileSync(file("intel.json"), state(198));
    const r = boot("read", over);
    await until(() => (r.st()?.failures ?? 0) > 1);
    check("...what can't be kept aside is not removed", (r.st()?.failures ?? 0) > 1 && !r.st()?.caughtUp && (await lines()) === before, r.st());
    await db.query("DROP TRIGGER no_keep ON replaced_rows");
    check("...and goes once it can", (await until(() => !!r.st()?.caughtUp)) && (await lines()) === before - 2, r.st());
    await r.kill();
    before = await right();
  }
  for (const [name, text] of [["cut off", '{"from":"ba'], ["empty", ""], ["not a mark", "null"]] as const) {
    writeFileSync(file("intel.json"), state(198));
    writeFileSync(MARK, text);
    await refusedNext(`a mark that is ${name}`, before, /backup/);
    before = await right();
  }
  check("the right file back takes a bad mark away too", !existsSync(MARK));
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? e.stack : String(e));
} finally {
  children.forEach((c) => c.kill("SIGKILL"));
  await db.end().catch(() => {});
  await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
