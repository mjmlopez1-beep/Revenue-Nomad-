/**
 * The guard on the mirror (lib/db/guard.ts, lib/db/README.md "The guard"), against a real Postgres.
 *
 *   npm run build
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres GUARD_PORT=5470 npx tsx scripts/test-db-guard.mts
 *
 *  1. In process, once with the feed off (production today) and once on: an empty volume, half a file (each half), an older
 *     backup, a missing billing record and members with a plan gone from it are refused, nothing in Postgres changes, a
 *     restart keeps refusing, and only the right count confirms; normal starts, a firm cleanup, one member's deletes, a
 *     trimmed history and an account's purge pass.
 *  2. A deleted account (the app's own purge) leaves no trace in the rows kept aside, and nobody else's go with it; a name
 *     taken down goes; kept rows go after 30 days.
 *  3. Built servers with the feed off: the volume emptied, then an older backup put in place on purpose (intel.restore.json).
 * GUARD_PORT is the servers' port. Without RN_TEST_DATABASE_URL it skips, except in CI (CI=true), where it fails.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { makeState } from "./db-reads-world.mts";

const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
const PORT = Number(process.env.GUARD_PORT ?? 5470);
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

if (process.env.GUARD_CHILD) {
  try {
    await unit();
  } catch (e) {
    check("the part ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
  }
  console.log(`COUNT ${passed} ${failed}`);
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
if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const DBS = ["off", "on", "e2e"].map((x) => `rn_guard_${x}_${process.pid}`);
for (const d of DBS) {
  await admin.query(`DROP DATABASE IF EXISTS ${d}`);
  await admin.query(`CREATE DATABASE ${d}`);
}
const urlOf = (db: string) => {
  const u = new URL(ADMIN_URL);
  u.pathname = `/${db}`;
  return u.toString();
};
const DIR = mkdtempSync(path.join(tmpdir(), "rn-guard-"));
const children: ChildProcess[] = [];
process.on("exit", () => children.forEach((c) => c.kill("SIGKILL")));
try {
  for (const [i, feed] of ["off", "on"].entries()) {
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL)/.test(k)) env[k] = v;
    const c = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-db-guard.mts")], {
      cwd: ROOT, stdio: ["ignore", "pipe", "inherit"],
      env: { ...env, GUARD_CHILD: feed, DATABASE_URL: urlOf(DBS[i]), RN_DATA_DIR: path.join(DIR, feed), RN_DB_MIRROR: "1", RN_DB_CHECK_MINUTES: "0", RN_DB_BACKOFF_MS: "50", ...(feed === "on" ? { RN_DB_FEED: "1" } : {}) },
    });
    children.push(c);
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    await new Promise((r) => c.on("close", r));
    const n = /COUNT (\d+) (\d+)/.exec(out);
    console.log(out.replace(/COUNT .*\n/, ""));
    if (n) (passed += Number(n[1])), (failed += Number(n[2]));
    else check(`the feed ${feed} part ran`, false);
  }
  await servers();
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  children.forEach((c) => c.kill("SIGKILL"));
  for (const d of DBS) await admin.query(`DROP DATABASE IF EXISTS ${d} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

/* ---------- 1 and 2, in process ---------- */
async function unit() {
  const feed = process.env.GUARD_CHILD === "on";
  console.log(`1. The guard with the feed ${feed ? "on" : "off"}`);
  const V = await import("../lib/db/version.ts");
  const M0 = await import("../lib/db/mirror.ts");
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const n = async (sql: string, a: unknown[] = []) => Number((await db.query(sql, a)).rows[0].n);
  const w = makeState(0.2);
  const full: S = { ...w.state, held: [], reportLog: [], referralPaid: [], benchRates: [], signins: [], closures: {}, tokens: {} };
  full.billing = { members: Object.fromEntries(w.members.slice(0, 20).map((m) => [m, { proUntil: "2027-01-01" }])), events: [], payments: [{ memberId: w.members[0], at: "x", cents: 1, kind: "month", ref: "r" }], ended: [] };
  let boots = 0;
  let M: typeof M0;
  const said: string[] = [];
  const err0 = console.error;
  const log0 = console.log;
  console.error = (...a: unknown[]) => void said.push(a.map(String).join(" "));
  console.log = (...a: unknown[]) => (/^db mirror/.test(String(a[0])) ? void 0 : log0(...a));
  const note = (s: S) => {
    if (feed) V.numberState(s);
    M.noteState(s);
  };
  /** A new process on this state. True: it went through; false: refused. */
  const start = async (s: S, from: "file" | "new" | "backup" = "file"): Promise<boolean> => {
    M = (await import(`../lib/db/mirror.ts?boot=${++boots}`)) as typeof M0;
    said.length = 0;
    V.forgetVersions();
    if (feed) V.numberState(s);
    M.noteLoaded(s, from);
    await until(() => M.mirrorStatus().caughtUp || !!M.mirrorStatus().refusing, 60_000);
    return !M.mirrorStatus().refusing;
  };
  const print = async () => JSON.stringify((await db.query(`SELECT (SELECT md5(string_agg(id || hash, ',' ORDER BY id)) FROM facts) a, (SELECT md5(string_agg(id || hash, ',' ORDER BY id)) FROM ledger) b, (SELECT md5(string_agg(collection || id || hash, ',' ORDER BY collection, id)) FROM state_rows) c, (SELECT md5(string_agg(id || hash, ',' ORDER BY id)) FROM state_kv) d, (SELECT count(*) FROM seats) e, (SELECT count(*) FROM members) f`)).rows[0]);
  const caught = () => until(() => M.mirrorStatus().caughtUp, 20_000);

  check("the first copy goes through", await start(full, "new"));
  const total = M!.mirrorStatus().rows;
  check("a normal restart goes through", await start({ ...full }));
  const before = await print();

  const half = (xs: any, first: boolean) => (Array.isArray(xs) ? xs.filter((_: unknown, i: number) => i < xs.length / 2 === first) : Object.fromEntries(Object.entries(xs).filter((_, i, l) => i < l.length / 2 === first)));
  const older: S = { ...full, ledger: full.ledger.slice(0, -3), follows: { ...full.follows, [w.members[1]]: ["older"] } };
  const { billing: _b, ...noBilling } = full;
  const cases: [string, S, "file" | "new" | "backup", RegExp][] = [
    ["an empty volume", { ledger: [], values: {} }, "new", /the state began empty/],
    ["an empty state in a file", { ledger: [], values: {}, companies: [], members: [] }, "file", /missing a large share/],
    ["half of every collection (the first)", { ...full, ...Object.fromEntries(["ledger", "values", "companies", "engagements", "contacts", "unlocks"].map((k) => [k, half(full[k], true)])) }, "file", /missing a large share/],
    ["half of one collection (the second half of the ledger)", { ...full, ledger: half(full.ledger, false) }, "file", /ledger \d+ of \d+/],
    ["a third of the companies gone, as many new ones in their place", { ...full, companies: full.companies.map((c: S, i: number) => (i % 3 ? c : { ...c, id: `c_new_${i}` })) }, "file", /companies \d+ of \d+/],
    ["an older backup, 3 credit lines short", older, "backup", /came from a backup.*ledger 3 of/],
    ["no billing record", noBilling, "file", /\(kv\) 1 of/],
    ["half the members with a plan gone from it", { ...full, billing: { ...full.billing, members: half(full.billing.members, true) } }, "file", /billing members 10 of 20/],
  ];
  for (const [name, s, from, words] of cases) {
    const went = await start(s, from);
    const loud = said.filter((l) => /REFUSING TO DELETE/.test(l));
    check(`${name}: refused, nothing in Postgres touched, one line with counts only`, !went && (await print()) === before && loud.length === 1 && words.test(loud[0]) && !/mem_r|c_\d|<</.test(loud[0]), { went, loud: loud[0]?.slice(0, 300) });
    note({ ...s, seen: { [w.members[0]]: "while held" } });
    await sleep(60);
    check(`${name}: still refused after a change, and by the next check and resync`, (await print()) === before && !!M!.mirrorStatus().refusing && (await M!.checkNow().then(() => false, (e) => e instanceof M.Held)) && (await M!.resyncNow().then(() => false, (e) => e instanceof M.Held)));
    // The right file back, nothing to confirm.
    check(`${name}: the right file back, it goes on by itself`, (await start({ ...full })) && (await print()) === before && (await n("SELECT count(*) AS n FROM mirror_meta WHERE key = 'hold'")) === 0);
  }
  // A backup refused, then a restart that reads the same state from the file it wrote meanwhile.
  await start(older, "backup");
  check("a refusal that is said is written in Postgres already", (await n("SELECT count(*) AS n FROM mirror_meta WHERE key = 'hold'")) === 1);
  const again = await start({ ...older }, "file");
  check("a restart keeps refusing a backup nobody confirmed", !again, { status: M!.mirrorStatus(), said: said.map((l) => l.slice(0, 200)) });
  check("...nothing in Postgres touched", (await print()) === before);
  check("...and says it came from a backup", said.some((l) => /came from a backup/.test(l)), said.map((l) => l.slice(0, 200)));
  const missing = M!.mirrorStatus().refusing!.missing;
  check("a confirm without the count, or with another one, changes nothing", (await M!.confirmHold(undefined).then(() => false, (e) => e instanceof M.Held)) && (await M!.confirmHold(missing + 1).then(() => false, (e) => e instanceof M.Held)) && (await print()) === before);
  const done = await M!.confirmHold(missing);
  check("confirmed on purpose: Postgres matches the backup, and what it held is kept aside", done.match && !M!.mirrorStatus().refusing && (await n("SELECT count(*) AS n FROM replaced_rows WHERE collection = 'ledger'")) === 3 && (await n("SELECT count(*) AS n FROM replaced_rows WHERE collection = 'follows'")) === 1);
  check("and the next restart is a normal one", await start({ ...older }));

  // Normal removals.
  const firm = older.companies[0].id;
  const seats = new Set(older.engagements.filter((e: S) => e.companyId === firm).map((e: S) => e.id));
  const of = (k: string) => k.slice(0, k.lastIndexOf("."));
  const cleaned: S = { ...older, companies: older.companies.slice(1), engagements: older.engagements.filter((e: S) => !seats.has(e.id)), values: Object.fromEntries(Object.entries(older.values).filter(([k]) => of(k) !== firm && !seats.has(of(k)))) };
  check("a start that removes a fractional firm and its facts goes through", (await start(cleaned)) && (await n("SELECT count(*) AS n FROM companies WHERE id = $1", [firm])) === 0);
  let s = cleaned;
  const m1 = w.members[3];
  s = { ...s, values: Object.fromEntries(Object.entries(s.values).filter(([, v]: any) => v.by !== m1)), ledger: s.ledger.filter((l: S) => l.memberId !== m1), follows: { ...s.follows, [m1]: [] } };
  note(s);
  check("one member's deletes go through", (await caught()) && !M!.mirrorStatus().refusing && (await n("SELECT count(*) AS n FROM ledger WHERE member_id = $1", [m1])) === 0);
  s = { ...s, ledger: s.ledger.slice(600) };
  note(s);
  check("a history trimmed by hundreds goes through", (await caught()) && !M!.mirrorStatus().refusing);
  const kept = s;
  s = { ...s, values: {}, ledger: [], companies: [], engagements: [], contacts: [], unlocks: {} };
  note(s);
  await until(() => !!M.mirrorStatus().refusing, 10_000);
  check("one change that removes about everything is refused", M!.mirrorStatus().refusing?.why === "commit" && (await n("SELECT count(*) AS n FROM facts")) > 100);
  s = kept;
  check("and undone by a restart on the right file", await start(s));

  console.log("\n2. A deleted account and the rows kept aside");
  // Everything kept aside: a confirmed empty start, then the state back.
  await start({ ledger: [], values: {} }, "new");
  await M!.confirmHold(M!.mirrorStatus().refusing!.missing);
  const T = (await import("../lib/table.ts")).tableInternals;
  const [gone, other] = [w.members[0], w.members[4]];
  const base: S = { ...kept, values: { ...kept.values, "e_x.operator": { value: "Someone Named", by: other, at: "x", status: "live" }, "e_y.note": { value: `write to ${gone}@unit.example`, by: other, at: "x", status: "live" } }, seen: { [gone]: "x", [other]: "y" } };
  await start(base);
  await start({ ledger: [], values: {} }, "new");
  await M!.confirmHold(M!.mirrorStatus().refusing!.missing);
  await start(base);
  const about = (id: string) => n("SELECT count(*) AS n FROM replaced_rows WHERE id = $1 OR doc::text LIKE '%' || $1 || '%'", [id]);
  const [g0, o0] = [await about(gone + '"'), await about(other + '"')];
  s = structuredClone(base);
  s.closures = { [gone]: { at: "x", purgeAt: "x", by: "member" } };
  T.purgeMember(s as any, { members: [], companies: [], engagements: [], contacts: [] } as any, gone, new Date().toISOString());
  note(s);
  await caught();
  const trace = (await db.query("SELECT collection, count(*)::int AS n FROM replaced_rows WHERE id = $1 OR doc::text ~ ('(^|[^A-Za-z0-9_-])' || $1 || '($|[^A-Za-z0-9_-])') GROUP BY 1", [gone])).rows;
  check("the account's purge: before it the kept rows named them, after it not one does, their address included", g0 > 5 && trace.length === 0, { g0, trace });
  check("another member's kept rows stay", o0 > 5 && (await about(other + '"')) > o0 * 0.7, { o0, now: await about(other + '"') });
  const bill = (await db.query("SELECT doc FROM replaced_rows WHERE collection = '(kv)' AND id = 'billing' ORDER BY seq DESC LIMIT 1")).rows[0]?.doc;
  check("the kept billing record lost only them", !!bill && Object.keys(bill.members).length === 19 && bill.payments.length === 0, bill && Object.keys(bill.members).length);
  s = { ...s, values: { ...s.values, "e_x.operator": { value: "", by: other, at: "x", status: "removed" } } };
  note(s);
  await caught();
  check("a name taken down leaves the kept rows too", (await n("SELECT count(*) AS n FROM replaced_rows WHERE id = 'e_x.operator'")) === 0 && (await n("SELECT count(*) AS n FROM replaced_rows WHERE collection = 'values'")) > 100);
  // A purge the kept rows had not heard of (they were kept after it): the next full sync clears it.
  await db.query("INSERT INTO replaced_rows (version, collection, id, doc) VALUES (0, 'profiles', $1, '{}')", [gone]);
  await db.query("INSERT INTO replaced_rows (version, collection, id, doc, at) VALUES (0, 'seen', 'old', '{}', now() - interval '31 days')");
  await start(s);
  check("a start clears what is left of a purged account, and rows past 30 days", await until(async () => (await n("SELECT count(*) AS n FROM replaced_rows WHERE id = $1 OR id = 'old'", [gone])) === 0, 5000));
  check("rows held then and now", total > 5000 && (await M!.checkNow()).match);
  console.error = err0;
  console.log = log0;
  await db.end();
}

/* ---------- 3. servers ---------- */
async function servers() {
  console.log("3. Built servers, the feed off");
  const { makeWorld } = await import("./perf-world.mts");
  const W = makeWorld({ companies: 800 });
  const ADMIN = W.members[5];
  const dir = path.join(W.dir, "volume");
  cpSync(W.dataDir, dir, { recursive: true });
  const base = `http://127.0.0.1:${PORT}`;
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|NODE_OPTIONS|DATABASE_URL)/.test(k)) env[k] = v;
  let log = "";
  let proc: ChildProcess;
  const up = async () => {
    log = "";
    proc = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env: { ...env, ...W.env(base), RN_DATA_DIR: dir, RN_ADMIN_EMAILS: ADMIN.email, NODE_ENV: "production", DATABASE_URL: urlOf(DBS[2]), RN_DB_MIRROR: "1", RN_DB_CHECK_MINUTES: "0" }, stdio: ["ignore", "pipe", "pipe"] });
    children.push(proc);
    proc.stdout!.on("data", (d) => (log += d));
    proc.stderr!.on("data", (d) => (log += d));
    if (!(await until(() => fetch(`${base}/api/health`).then((r) => r.ok, () => false), 90_000, 400))) throw new Error(`the server didn't start:\n${log.slice(-1500)}`);
  };
  const down = async () => {
    proc.kill("SIGTERM");
    await until(() => proc.exitCode !== null || proc.signalCode !== null, 20_000);
    proc.kill("SIGKILL");
    await sleep(200);
  };
  const cookie = { cookie: `rn_table=${ADMIN.token}`, "content-type": "application/json", origin: base };
  const get = async () => (await fetch(`${base}/api/admin/db-mirror`, { headers: cookie })).json() as Promise<S>;
  const post = async (p: string, body: unknown) => {
    const r = await fetch(`${base}${p}`, { method: "POST", headers: cookie, body: JSON.stringify(body) });
    return { status: r.status, json: (await r.json()) as S };
  };
  const settled = () => until(async () => ((x) => x.caughtUp === true || !!x.refusing)(await get()), 60_000, 200);
  const db = new pg.Client({ connectionString: urlOf(DBS[2]) });
  await db.connect();
  const ledger = async () => Number((await db.query("SELECT count(*) AS n FROM ledger")).rows[0].n);
  await up();
  await settled();
  const rows = await ledger();
  await down();
  await up();
  await settled();
  check("a normal restart: nothing refused", (await get()).refusing === undefined && (await get()).caughtUp === true && rows > 20_000);
  await down();

  const good = path.join(W.dir, "good.json");
  copyFileSync(path.join(dir, "intel.json"), good);
  rmSync(dir, { recursive: true });
  mkdirSync(dir);
  await up();
  await settled();
  let g = await get();
  check("the volume emptied: refused, Postgres untouched, said on the admin endpoint and once in the log", g.refusing?.why === "new" && g.refusing.missing > 20_000 && (await ledger()) === rows && (log.match(/REFUSING TO DELETE/g) ?? []).length === 1, g.refusing);
  const table = await post("/api/table", { action: { type: "signal", name: "wall", where: "x" } });
  check("and requests are still answered", table.status < 500, table.status);
  await down();
  await up();
  await settled();
  check("still refused after a restart", (await get()).refusing?.why === "new" && (await ledger()) === rows);
  await down();

  const older = JSON.parse(readFileSync(good, "utf8")) as S;
  older.ledger = older.ledger.slice(0, -40);
  writeFileSync(path.join(dir, "intel.restore.json"), JSON.stringify(older));
  await up();
  await settled();
  g = await get();
  check("an older backup put back on purpose: refused until confirmed, though only 40 credit lines short", g.refusing?.why === "backup" && (await ledger()) === rows && g.refusing.missing >= 40 && g.refusing.missing < 200, g.refusing);
  check("...and the volume says so too", existsSync(path.join(dir, "intel.origin.json")));
  const wrong = await post("/api/admin/db-mirror", { op: "confirm" });
  check("the endpoint asks for the count", wrong.status === 409 && wrong.json.error.includes(String(g.refusing?.missing)) && (await ledger()) === rows, wrong);
  const yes = await post("/api/admin/db-mirror", { op: "confirm", rows: g.refusing?.missing });
  check("...and the volume no longer says it came from one", !existsSync(path.join(dir, "intel.origin.json")));
  check("confirmed: Postgres matches the backup", yes.status === 200 && yes.json.result?.match === true && (await ledger()) === rows - 40 && yes.json.status?.refusing === undefined, yes.json.error ?? yes.json.result);
  await down();
  await up();
  await settled();
  check("and the next start is a normal one", (await get()).refusing === undefined && !/REFUSING/.test(log));
  await down();
  await db.end();
  rmSync(W.dir, { recursive: true, force: true });
}
