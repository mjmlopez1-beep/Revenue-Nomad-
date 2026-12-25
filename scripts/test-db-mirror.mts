/**
 * The Postgres mirror, phase A (lib/db/README.md), against a real Postgres.
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres MIRROR_PORT=5351 npx tsx scripts/test-db-mirror.mts
 *
 * RN_TEST_DATABASE_URL is a role that may create databases: each part gets a database of its own (made here, dropped at
 * the end). Postgres is reached through a TCP proxy made here, so the checks can count connections and take Postgres
 * away mid-run (refused, or hanging) and bring it back. Ports: MIRROR_PORT (the mirror's server), +1 (a server without
 * it), +2 and +3 (the proxies). Without RN_TEST_DATABASE_URL it skips, except in CI (CI=true), where it fails.
 *
 *  1. In process (lib/db/mirror.ts on hand-made states): the flag and URL matrix, a backfill, a change that matches, deletes
 *     (record keys, array elements, a front-trimmed array), documents jsonb cannot hold as they are, a value of the wrong
 *     shape, 200 states noted at once that coalesce, Postgres down then back (a full resync after falling behind), and
 *     the match check spotting hand-made drift (an altered document, a deleted row, a stray row) and repairing it.
 *  2. Servers on the made-up world (scripts/perf-world.mts): flag off and no DATABASE_URL open no connection and change
 *     nothing; the backfill and a match; POST /api/table changes mirrored; a burst of 200 writes coalesces; Postgres
 *     down mid-run with every request answered and the JSON file written, health never waiting, then caught up; the
 *     admin endpoint (admins only); drift spotted and repaired; a full resync on demand; and the speed check: p95 of
 *     POST /api/table with the mirror on within 10% of the mirror off, and the average too, in one server and in turns
 *     (why: at the check).
 * Prints counts only. Every name, company and token is made up.
 */
import net from "node:net";
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { makeWorld } from "./perf-world.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
const PORT = Number(process.env.MIRROR_PORT ?? 5360);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean | Promise<boolean>, ms: number, every = 100): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    if (await fn()) return true;
    if (Date.now() > end) return false;
    await sleep(every);
  }
}
const pct = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};

if (!ADMIN_URL) {
  if (process.env.CI) {
    console.log("FAIL RN_TEST_DATABASE_URL is not set: CI runs this suite against its postgres service (.github/workflows/ci.yml)");
    process.exit(1);
  }
  console.log("SKIP: set RN_TEST_DATABASE_URL to a Postgres role that may create databases");
  process.exit(0);
}
if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}

/* ---------- Postgres: a database per part, reached through a proxy ---------- */
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const target = new URL(ADMIN_URL);
const DBS = [`rn_mirror_unit_${process.pid}`, `rn_mirror_e2e_${process.pid}`];
for (const d of DBS) {
  await admin.query(`DROP DATABASE IF EXISTS ${d}`);
  await admin.query(`CREATE DATABASE ${d}`);
}
const directUrl = (db: string) => {
  const u = new URL(ADMIN_URL);
  u.pathname = `/${db}`;
  return u.toString();
};
const proxiedUrl = (db: string, port: number) => {
  const u = new URL(ADMIN_URL);
  u.hostname = "127.0.0.1";
  u.port = String(port);
  u.pathname = `/${db}`;
  return u.toString();
};

class Proxy {
  mode: "up" | "refuse" | "hang" = "up";
  accepted = 0;
  socks = new Set<net.Socket>();
  server: net.Server;
  constructor(readonly port: number) {
    this.server = net.createServer((c) => {
      this.accepted++;
      c.on("error", () => {});
      if (this.mode === "refuse") return void c.destroy();
      this.socks.add(c);
      c.on("close", () => this.socks.delete(c));
      if (this.mode === "hang") return;
      const u = net.connect(Number(target.port || 5432), target.hostname === "localhost" ? "127.0.0.1" : target.hostname);
      u.on("error", () => c.destroy());
      c.on("close", () => u.destroy());
      u.on("close", () => c.destroy());
      this.socks.add(u);
      u.on("close", () => this.socks.delete(u));
      c.pipe(u);
      u.pipe(c);
    });
  }
  listen() {
    return new Promise<void>((r) => this.server.listen(this.port, "127.0.0.1", () => r()));
  }
  down(mode: "refuse" | "hang") {
    this.mode = mode;
    for (const s of this.socks) s.destroy();
    this.socks.clear();
  }
  up() {
    this.mode = "up";
  }
  close() {
    this.down("refuse");
    this.server.close();
  }
}
const unitProxy = new Proxy(PORT + 3);
const e2eProxy = new Proxy(PORT + 2);
await unitProxy.listen();
await e2eProxy.listen();

/** A folder in memory, gone when the suite ends; undefined where there is no room for one. */
let memory: string | undefined;
function inMemory(): string | undefined {
  try {
    const room = statfsSync("/dev/shm");
    if (room.bavail * room.bsize > 2 ** 30) memory = mkdtempSync("/dev/shm/rn-mirror-");
  } catch {}
  return memory;
}

const children: ChildProcess[] = [];
let cleaned = false;
async function cleanup() {
  if (cleaned) return;
  cleaned = true;
  for (const c of children) {
    try {
      c.kill("SIGKILL");
    } catch {}
  }
  unitProxy.close();
  e2eProxy.close();
  for (const d of DBS) await admin.query(`DROP DATABASE IF EXISTS ${d} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
}
process.on("exit", () => {
  for (const c of children) {
    try {
      c.kill("SIGKILL");
    } catch {}
  }
  if (memory) rmSync(memory, { recursive: true, force: true });
});

try {
  await partOne();
  await partTwo();
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  await cleanup();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

/* ===================================================================================== *
 * 1. In process
 * ===================================================================================== */
async function partOne() {
  console.log("1. In process: lib/db/mirror.ts on hand-made states");
  const env = await import("../lib/db/env.ts");
  const { sslFor } = await import("../lib/db/pool.ts");
  const hook = await import("../lib/db/hook.ts");

  // The flag and the URL: both, in the web process of a running server, or nothing.
  check("off without RN_DB_MIRROR or DATABASE_URL", !env.mirrorOn({}) && !env.mirrorOn({ RN_DB_MIRROR: "1" }) && !env.mirrorOn({ DATABASE_URL: "postgres://x" }) && !env.mirrorOn({ RN_DB_MIRROR: "0", DATABASE_URL: "postgres://x" }));
  check("on with RN_DB_MIRROR=1 and a DATABASE_URL", env.mirrorOn({ RN_DB_MIRROR: "1", DATABASE_URL: "postgres://x" }));
  check("never in the worker or while next build runs", !env.mirrorOn({ RN_DB_MIRROR: "1", DATABASE_URL: "postgres://x", RN_ROLE: "worker" }) && !env.mirrorOn({ RN_DB_MIRROR: "1", DATABASE_URL: "postgres://x", NEXT_PHASE: "phase-production-build" }));
  check(
    "TLS: none on Railway's private network or locally, unverified on a public host, as RN_DB_SSL says",
    sslFor("postgres://u:p@postgres.railway.internal:5432/railway", "") === false &&
      sslFor("postgres://u:p@127.0.0.1:5432/x", "") === false &&
      JSON.stringify(sslFor("postgres://u:p@roundhouse.proxy.rlwy.net:41234/railway", "")) === JSON.stringify({ rejectUnauthorized: false }) &&
      sslFor("postgres://u:p@db.example.com/x?sslmode=disable", "") === false &&
      JSON.stringify(sslFor("postgres://u:p@postgres.railway.internal/x", "verify")) === JSON.stringify({ rejectUnauthorized: true }),
  );

  // Flag off: the hook does nothing at all (no module loaded, no connection), even with a URL set.
  process.env.DATABASE_URL = proxiedUrl(DBS[0], unitProxy.port);
  delete process.env.RN_DB_MIRROR;
  hook.mirrorNote({ ledger: [], values: {} });
  await sleep(300);
  check("flag off: the hook opens no connection and loads nothing", unitProxy.accepted === 0 && (await hook.mirrorModule()) === null, unitProxy.accepted);

  Object.assign(process.env, { RN_DB_MIRROR: "1", RN_DB_CHECK_MINUTES: "0", RN_DB_BACKOFF_MS: "100", RN_DB_BACKOFF_MAX_MS: "400", RN_DB_RESYNC_AFTER_MS: "1500" });
  const mirror = await import("../lib/db/mirror.ts");
  const db = new pg.Client({ connectionString: directUrl(DBS[0]) });
  await db.connect();
  const count = async (sql: string, args: unknown[] = []) => Number((await db.query(sql, args)).rows[0].n);
  const caughtUp = () => until(() => mirror.mirrorStatus().caughtUp, 20_000, 25);

  type S = Record<string, unknown>;
  const at = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
  const s1: S = {
    companies: [{ id: "c_u1", by: "m1", at: at(1), name: "Unitco One" }, { id: "c_u2", by: "m2", at: at(2), name: "Unitco Two" }],
    engagements: [{ id: "e_u1", companyId: "c_u1", by: "m1", at: at(1) }],
    contacts: [],
    members: [{ id: "m1", email: "One@Unit.example", at: at(1) }, { id: "m2", email: "two@unit.example", at: at(2) }],
    values: {
      "c_u1.website": { value: "https://www.Unitco-one.example/about", by: "m1", at: at(3), status: "live" },
      "e_u1.rate": { value: "$9k/mo", by: "m2", at: at(4), status: "live" },
      "e_u1.why": { value: "has a nul \u0000 in it", by: "m1", at: at(5), status: "live" },
      "e_u1.hours": { value: "lone \ud800 surrogate", by: "m1", at: at(6), status: "live" },
    },
    unlocks: { "e_u1.rate": ["m1"] },
    verifications: {},
    ledger: Array.from({ length: 1200 }, (_, i) => ({ memberId: `m${(i % 2) + 1}`, delta: 1, reason: "add", ref: `r${i % 1100}`, at: at(i % 1000) })),
    profiles: { m1: { onboarded: true }, m2: { onboarded: false } },
    follows: { m1: ["c_u2"] },
    signals: [{ memberId: "m1", name: "wall", where: "x", at: at(1) }, { memberId: "m1", name: "wall", where: "x", at: at(1) }],
    namesHidden: ["m1", "m1", "m2"],
    seen: { m1: at(9) },
    flags: { starterFloor: 25 },
    scan: { lastRunAt: null, sources: [], roles: {} },
    brandNewKey: { anything: [1, 2, 3] },
    leadersRun: null,
  };

  // Backfill.
  mirror.noteState(s1);
  check("backfill: caught up", await caughtUp(), mirror.mirrorStatus());
  const migrated = await count("SELECT count(*) AS n FROM schema_migrations");
  check("migrations ran once (schema_migrations)", migrated === 1, migrated);
  check("one row per ledger line, repeats kept apart (#2)", (await count("SELECT count(*) AS n FROM ledger")) === 1200);
  check("facts, unlocks, members, companies, seats as rows", (await count("SELECT count(*) AS n FROM facts")) === 4 && (await count("SELECT count(*) AS n FROM unlocks")) === 1 && (await count("SELECT count(*) AS n FROM members")) === 2 && (await count("SELECT count(*) AS n FROM companies")) === 2 && (await count("SELECT count(*) AS n FROM seats")) === 1);
  check("the long tail in state_rows, by collection", (await count("SELECT count(*) AS n FROM state_rows WHERE collection = 'namesHidden'")) === 3 && (await count("SELECT count(*) AS n FROM state_rows WHERE collection = 'seen'")) === 1);
  check("singletons and keys not mapped in state_kv (null kept)", (await count("SELECT count(*) AS n FROM state_kv WHERE id = ANY($1)", [["flags", "scan", "brandNewKey", "leadersRun"]])) === 4);
  const gen = (await db.query(`SELECT entity_id, member_id, domain FROM facts WHERE id = 'c_u1.website'`)).rows[0];
  check("hot keys generated from the document (entity, member, domain)", gen?.entity_id === "c_u1" && gen?.member_id === "m1" && gen?.domain === "unitco-one.example", gen);
  check("member email kept lower case for lookups", (await count(`SELECT count(*) AS n FROM members WHERE email = 'one@unit.example'`)) === 1);
  check("a document jsonb cannot hold as it is is kept wrapped, whole", (await count(`SELECT count(*) AS n FROM facts WHERE doc ? '$json'`)) === 2);
  let r = await mirror.checkNow();
  check("match after the backfill", r.match, r.mismatched);

  // A change that matches; deletes of record keys, array elements and a front-trimmed array.
  const s2: S = {
    ...s1,
    values: { ...(s1.values as S), "e_u1.rate": { value: "$10k/mo", by: "m2", at: at(7), status: "live" } },
    follows: { m1: ["c_u2", "c_u1"] },
  };
  delete (s2.values as S)["e_u1.why"];
  s2.ledger = [...(s1.ledger as unknown[]).slice(100), { memberId: "m1", delta: -1, reason: "unlock", ref: "e_u1.rate", at: at(999) }];
  s2.companies = (s1.companies as unknown[]).slice(0, 1);
  delete s2.brandNewKey;
  const before = mirror.mirrorStatus();
  mirror.noteState(s2);
  check("a change: caught up", await caughtUp());
  const after = mirror.mirrorStatus();
  check("the change wrote only what changed (one transaction)", after.writes - before.writes === 1 && after.upserted - before.upserted <= 4, { writes: after.writes - before.writes, upserted: after.upserted - before.upserted });
  check("deletes: a fact, a company, a key of the state, 100 ledger lines trimmed from the front", (await count("SELECT count(*) AS n FROM facts")) === 3 && (await count("SELECT count(*) AS n FROM companies")) === 1 && (await count("SELECT count(*) AS n FROM state_kv WHERE id = 'brandNewKey'")) === 0 && (await count("SELECT count(*) AS n FROM ledger")) === 1101);
  check("the changed fact reads its new value", (await db.query(`SELECT doc->>'value' AS v FROM facts WHERE id = 'e_u1.rate'`)).rows[0]?.v === "$10k/mo");
  r = await mirror.checkNow();
  check("match after the change and the deletes", r.match, r.mismatched);

  // A value of the wrong shape is kept whole in state_kv; its table empties. Then back.
  const s3: S = { ...s2, unlocks: "not a record" };
  mirror.noteState(s3);
  await caughtUp();
  check("a collection of the wrong shape: table empty, kept whole in state_kv", (await count("SELECT count(*) AS n FROM unlocks")) === 0 && (await count("SELECT count(*) AS n FROM state_kv WHERE id = 'unlocks'")) === 1);
  mirror.noteState(s2);
  await caughtUp();
  r = await mirror.checkNow();
  check("and back: match", r.match && (await count("SELECT count(*) AS n FROM unlocks")) === 1, r.mismatched);

  // 200 states noted at once coalesce into a few writes.
  const w0 = mirror.mirrorStatus().writes;
  let s = s2;
  for (let i = 0; i < 200; i++) {
    s = { ...s, ledger: [...(s.ledger as unknown[]), { memberId: "m2", delta: 1, reason: "fill", ref: `burst${i}`, at: at(i) }], seen: { ...(s.seen as S), m2: at(i) } };
    mirror.noteState(s);
  }
  check("a burst of 200: caught up", await caughtUp());
  const w1 = mirror.mirrorStatus().writes - w0;
  check("200 states coalesced into at most 3 writes", w1 >= 1 && w1 <= 3, w1);
  check("every line of the burst is there", (await count(`SELECT count(*) AS n FROM ledger WHERE doc->>'reason' = 'fill'`)) === 200);
  r = await mirror.checkNow();
  check("match after the burst", r.match, r.mismatched);

  // Postgres down: noting states never throws or waits; failures counted; behind past RN_DB_RESYNC_AFTER_MS means a full resync once back.
  const full0 = mirror.mirrorStatus().fullSyncs;
  unitProxy.down("refuse");
  let threw = false;
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) {
    s = { ...s, follows: { ...(s.follows as S), m2: [`c_down${i}`] } };
    try {
      mirror.noteState(s);
    } catch {
      threw = true;
    }
    await sleep(100);
  }
  const noteMs = performance.now() - t0;
  check("Postgres down: noting a state never throws", !threw);
  check("Postgres down: failures counted, not caught up", mirror.mirrorStatus().failures > 0 && !mirror.mirrorStatus().caughtUp, mirror.mirrorStatus());
  check("Postgres down: noting 20 states took no time beyond the test's own waits", noteMs < 20 * 100 + 500, Math.round(noteMs));
  await sleep(1600);
  check("behind past RN_DB_RESYNC_AFTER_MS: a full resync is due", mirror.mirrorStatus().fullSyncPending);
  unitProxy.up();
  check("Postgres back: caught up", await caughtUp());
  check("Postgres back: through a full resync", mirror.mirrorStatus().fullSyncs === full0 + 1 && mirror.mirrorStatus().failures === 0, mirror.mirrorStatus());
  r = await mirror.checkNow();
  check("match after the outage", r.match, r.mismatched);
  check("the newest state is the one in Postgres", (await db.query(`SELECT doc FROM follows WHERE id = 'm2'`)).rows[0]?.doc?.[0] === "c_down19");

  // Postgres hanging (accepts, never answers): noting still never waits.
  unitProxy.down("hang");
  const t1 = performance.now();
  s = { ...s, seen: { ...(s.seen as S), m1: at(500) } };
  mirror.noteState(s);
  check("Postgres hanging: noting a state returns at once", performance.now() - t1 < 20, performance.now() - t1);
  await sleep(300);
  unitProxy.down("refuse");
  unitProxy.up();
  check("after the hang: caught up", await until(() => mirror.mirrorStatus().caughtUp, 30_000, 50));

  // Drift by hand: an altered document, a deleted row, a stray row. Spotted per collection, then repaired.
  await db.query(`UPDATE facts SET doc = jsonb_set(doc, '{value}', '"edited by hand"') WHERE id = 'e_u1.rate'`);
  await db.query(`DELETE FROM ledger WHERE id = (SELECT id FROM ledger ORDER BY id LIMIT 1)`);
  await db.query(`INSERT INTO state_rows (collection, id, doc, hash, doc_md5) VALUES ('seen', 'm_ghost', '"x"', 'h', md5('"x"'))`);
  r = await mirror.checkNow();
  const names = new Set(r.mismatched.map((m) => m.collection));
  check("drift spotted: the three collections, nothing else", !r.match && names.size === 3 && names.has("values") && names.has("ledger") && names.has("seen"), r.mismatched);
  const vals = r.mismatched.find((m) => m.collection === "values");
  const led = r.mismatched.find((m) => m.collection === "ledger");
  const seenM = r.mismatched.find((m) => m.collection === "seen");
  check("drift reported by count: an altered document, one row short, one too many", vals?.altered === 1 && led !== undefined && led.db === led.memory - 1 && seenM !== undefined && seenM.db === seenM.memory + 1, r.mismatched);
  check("repaired: caught up again", await caughtUp());
  r = await mirror.checkNow();
  check("repaired: match", r.match, r.mismatched);
  check("repaired: the edited fact holds the state's value again", (await db.query(`SELECT doc->>'value' AS v FROM facts WHERE id = 'e_u1.rate'`)).rows[0]?.v === "$10k/mo");

  // A full resync on demand, after a table is emptied by hand.
  await db.query("TRUNCATE ledger");
  r = await mirror.resyncNow();
  check("full resync on demand: match", r.match && (await count("SELECT count(*) AS n FROM ledger")) === (s.ledger as unknown[]).length, r.mismatched);

  // A restart where a change commits between the load and the start-up sync (2026-12-21: the alerts' watch pass wrote
  // State.alertWatch, a new key, before the compare ran): the start-up line compares the file as loaded, so it says
  // Postgres already matches, and the change follows as a diff. A second copy of the module is a fresh process's mirror.
  const fresh = (await import(`../lib/db/mirror.ts?restart=${process.pid}`)) as typeof mirror;
  const logged: string[] = [];
  const log0 = console.log;
  console.log = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
  const sAfter: S = { ...s, alertWatch: { at: at(800), members: {} } };
  try {
    fresh.noteLoaded(s);
    fresh.noteState(sAfter);
    await until(() => fresh.mirrorStatus().caughtUp, 20_000, 25);
  } finally {
    console.log = log0;
  }
  const startLine = logged.find((l) => /db mirror: (Postgres already matches|full resync|backfill)/.test(l)) ?? "";
  check("restart with a change right after the load: the start-up compare is of the file, and it matches", /Postgres already matches/.test(startLine), startLine);
  check("that change follows as a diff: the new key is in Postgres", fresh.mirrorStatus().caughtUp && (await count("SELECT count(*) AS n FROM state_kv WHERE id = 'alertWatch'")) === 1, fresh.mirrorStatus());
  r = await fresh.checkNow();
  check("and the restarted mirror matches the newest state", r.match, r.mismatched);
  await db.end();
  const { closePool } = await import("../lib/db/pool.ts");
  await closePool();
}

/* ===================================================================================== *
 * 2. Servers on the made-up world
 * ===================================================================================== */
async function partTwo() {
  console.log("\n2. Servers on the made-up world (scripts/perf-world.mts)");
  const W = makeWorld();
  const { members, WRITER } = W;
  const ADMIN = members[5];
  const db = new pg.Client({ connectionString: directUrl(DBS[1]) });
  await db.connect();
  const dirFor = (name: string, root = W.dir) => {
    const d = path.join(root, `data-${name}`);
    cpSync(W.dataDir, d, { recursive: true });
    return d;
  };

  const baseEnv: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|NODE_OPTIONS|DATABASE_URL)/.test(k)) baseEnv[k] = v;
  type Srv = { name: string; port: number; base: string; dir: string; log: () => string; proc: ChildProcess };
  async function server(name: string, port: number, extra: Record<string, string>, root?: string): Promise<Srv> {
    const base = `http://127.0.0.1:${port}`;
    const dir = dirFor(name, root);
    const env = { ...baseEnv, ...W.env(base), RN_DATA_DIR: dir, RN_ADMIN_EMAILS: ADMIN.email, NODE_ENV: "production", NODE_OPTIONS: "--max-old-space-size=1024", ...extra };
    let log = "";
    const proc = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    children.push(proc);
    proc.stdout?.on("data", (d) => (log += d));
    proc.stderr?.on("data", (d) => (log += d));
    const up = await until(() => fetch(`${base}/api/health`).then((r) => r.ok, () => false), 90_000, 500);
    if (!up) throw new Error(`the ${name} server didn't start:\n${log.slice(-2000)}`);
    return { name, port, base, dir, log: () => log, proc };
  }
  async function stop(s: Srv) {
    s.proc.kill("SIGTERM");
    await until(() => s.proc.exitCode !== null || s.proc.signalCode !== null, 10_000);
    s.proc.kill("SIGKILL");
  }
  const cookie = (m: { token: string }) => `rn_table=${m.token}`;
  async function post(s: Srv, p: string, body: unknown, who: { token: string } = WRITER) {
    const t0 = performance.now();
    const r = await fetch(`${s.base}${p}`, { method: "POST", headers: { cookie: cookie(who), "content-type": "application/json", origin: s.base, "x-forwarded-for": `10.79.${s.port % 250}.${members.indexOf(who as (typeof members)[number]) % 250}` }, body: JSON.stringify(body) });
    const json = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: r.status, json, ms: performance.now() - t0 };
  }
  async function get(s: Srv, p: string, who: { token: string } | null = ADMIN) {
    const r = await fetch(`${s.base}${p}`, { headers: who ? { cookie: cookie(who) } : {} });
    return { status: r.status, json: (await r.json().catch(() => null)) as Record<string, any> | null };
  }
  const status = async (s: Srv) => (await get(s, "/api/admin/db-mirror")).json ?? {};
  const caughtUp = (s: Srv, ms = 60_000) => until(async () => (await status(s)).caughtUp === true, ms, 200);
  const adminPost = (s: Srv, body: unknown) => post(s, "/api/admin/db-mirror", body, ADMIN);

  // The writer's public company ids, from its table.
  const pubIdsOf = async (s: Srv) => {
    const r = await fetch(`${s.base}/api/table?compact=1`, { headers: { cookie: cookie(WRITER) } });
    return (((await r.json()) as { companies?: { id: string }[] }).companies ?? []).slice(0, 300).map((c) => c.id);
  };
  // Each member may act 240 times a minute: the long runs take turns among 60 members.
  const POOL = members.slice(140, 200);
  const follow = (s: Srv, id: string, on: boolean, who: { token: string } = WRITER) => post(s, "/api/table", { action: { type: "follow", companyId: id, on } }, who);
  const DOWN = members[201];
  const followsOnDisk = (s: Srv, who: { id: string } = WRITER) => {
    const j = JSON.parse(readFileSync(path.join(s.dir, "intel.json"), "utf8")) as { follows?: Record<string, string[]> };
    return j.follows?.[who.id]?.length ?? 0;
  };

  /* ----- flag off, and no DATABASE_URL: no connection, nothing changed ----- */
  const offWithUrl = await server("off", PORT + 1, { DATABASE_URL: proxiedUrl(DBS[1], e2eProxy.port) });
  const ids = await pubIdsOf(offWithUrl);
  check("the made-up world's table loads (companies to follow)", ids.length >= 250, ids.length);
  let okOff = 0;
  for (let i = 0; i < 10; i++) if ((await follow(offWithUrl, ids[i], true)).status === 200) okOff++;
  await sleep(500);
  check("flag off, DATABASE_URL set: writes answered", okOff === 10, okOff);
  check("flag off, DATABASE_URL set: no connection to Postgres", e2eProxy.accepted === 0, e2eProxy.accepted);
  check("flag off: nothing about a mirror in the log", !/db mirror/.test(offWithUrl.log()));
  check("flag off: the admin endpoint says off and touches nothing", (await status(offWithUrl)).on === false && (await adminPost(offWithUrl, { op: "check" })).json?.on === false && e2eProxy.accepted === 0);
  check("flag off: the JSON file holds the writes", followsOnDisk(offWithUrl) === 10, followsOnDisk(offWithUrl));
  await stop(offWithUrl);
  const noUrl = await server("nourl", PORT, { RN_DB_MIRROR: "1" });
  let okNoUrl = 0;
  for (let i = 0; i < 10; i++) if ((await follow(noUrl, ids[i], true)).status === 200) okNoUrl++;
  await sleep(500);
  check("RN_DB_MIRROR=1 with no DATABASE_URL: writes answered, no connection, nothing in the log", okNoUrl === 10 && e2eProxy.accepted === 0 && !/db mirror/.test(noUrl.log()), { okNoUrl, accepted: e2eProxy.accepted });
  const hNoUrl = await get(noUrl, "/api/health", null);
  await stop(noUrl);

  /* ----- the mirror on: backfill and a match ----- */
  const mirrorEnv = { DATABASE_URL: proxiedUrl(DBS[1], e2eProxy.port), RN_DB_MIRROR: "1", RN_DB_CHECK_MINUTES: "0", RN_DB_BACKOFF_MS: "200", RN_DB_BACKOFF_MAX_MS: "1000", RN_DB_RESYNC_AFTER_MS: "3000" };
  // For the speed check at the end. A signal leaves the mirror out of this server, and the next one takes it up again (lib/db/env.ts reads
  // the flag at every commit). Its files are in memory where there is room: the disk of GitHub's machines holds a write of this size back
  // for 40 ms now and then, and a save's own time, the mirror's with it, would hide behind that wait.
  const flipFile = path.join(W.dir, "flip.mjs");
  writeFileSync(flipFile, `process.on("SIGUSR2", () => { process.env.RN_DB_MIRROR = process.env.RN_DB_MIRROR === "1" ? "0" : "1"; console.log("test: the mirror is " + (process.env.RN_DB_MIRROR === "1" ? "on" : "off")); });\n`);
  const on = await server("on", PORT, { ...mirrorEnv, NODE_OPTIONS: `--max-old-space-size=1024 --import=${pathToFileURL(flipFile)}` }, inMemory());
  const hOn = await get(on, "/api/health", null);
  check("/api/health answers as it does without the mirror", JSON.stringify(hOn.json) === JSON.stringify(hNoUrl.json) && hOn.status === hNoUrl.status, { on: hOn.json, off: hNoUrl.json });
  check("backfill: caught up", await caughtUp(on, 120_000), await status(on));
  check("backfill: progress logged by count, then done", /db mirror: backfill \d+\/\d+ rows/.test(on.log()) && /db mirror: backfill done/.test(on.log()));
  const tables = (await db.query(`SELECT relname AS t, n_live_tup AS n FROM pg_stat_user_tables ORDER BY relname`)).rows.map((r) => r.t);
  const rowCounts: Record<string, number> = {};
  for (const t of tables) rowCounts[t] = Number((await db.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n);
  console.log(`  rows on the made-up world: ${JSON.stringify(rowCounts)}`);
  check("backfill: the world's ledger, facts, unlocks and profiles are rows", rowCounts.ledger >= 30_000 && rowCounts.facts >= 5_000 && rowCounts.unlocks >= 4_000 && rowCounts.verifications >= 2_000 && rowCounts.profiles === members.length, rowCounts);
  let c = await adminPost(on, { op: "check" });
  check("match after the backfill (admin endpoint)", c.status === 200 && c.json?.result?.match === true, c.json);
  check("the log says db mirror: match", /db mirror: match \(/.test(on.log()));

  // Admins only.
  check("the admin endpoint: 401 signed out, 403 for a member", (await get(on, "/api/admin/db-mirror", null)).status === 401 && (await get(on, "/api/admin/db-mirror", WRITER)).status === 403 && (await post(on, "/api/admin/db-mirror", { op: "check" }, WRITER)).status === 403);

  /* ----- a change through POST /api/table, mirrored ----- */
  const w = await follow(on, ids[0], true);
  check("POST /api/table follow answered", w.status === 200, w.status);
  check("mirrored: caught up", await caughtUp(on));
  const fRow = (await db.query(`SELECT doc FROM follows WHERE id = $1`, [WRITER.id])).rows[0]?.doc as string[] | undefined;
  check("mirrored: the follow is in Postgres", Array.isArray(fRow) && fRow.length === 1, fRow?.length);
  c = await adminPost(on, { op: "check" });
  check("match after the change", c.json?.result?.match === true, c.json?.result);
  const unf = await follow(on, ids[0], false);
  await caughtUp(on);
  check("an unfollow mirrored too", unf.status === 200 && ((await db.query(`SELECT doc FROM follows WHERE id = $1`, [WRITER.id])).rows[0]?.doc ?? []).length === 0);

  /* ----- a burst of 200 writes coalesces ----- */
  const before = await status(on);
  let burstOk = 0;
  for (let i = 0; i < 200; i += 20) {
    const rs = await Promise.all(Array.from({ length: 20 }, (_, k) => follow(on, ids[i + k], true)));
    burstOk += rs.filter((x) => x.status === 200).length;
  }
  check("a burst of 200 writes: every one answered", burstOk === 200, burstOk);
  check("a burst: caught up", await caughtUp(on));
  const after = await status(on);
  const commits = after.noted - before.noted;
  const writes = after.writes - before.writes;
  console.log(`  burst: 200 requests, ${commits} commits noted, ${writes} Postgres transactions`);
  // The server's group commit already folds the 200 requests into a few commits; the mirror writes at most one transaction a commit
  // (fewer when commits land while it writes: 200 states noted at once took at most 3 in part 1).
  check("a burst: 200 writes reached Postgres in at most 50 transactions, never more than one a commit", writes >= 1 && writes <= commits && writes <= 50, { commits, writes });
  check("a burst: all 200 follows are in Postgres", ((await db.query(`SELECT doc FROM follows WHERE id = $1`, [WRITER.id])).rows[0]?.doc ?? []).length === 200);
  c = await adminPost(on, { op: "check" });
  check("match after the burst", c.json?.result?.match === true, c.json?.result);

  /* ----- Postgres down mid-run ----- */
  const full0 = (await status(on)).fullSyncs;
  e2eProxy.down("refuse");
  let downOk = 0;
  let downMax = 0;
  const t0 = Date.now();
  let i = 0;
  while (Date.now() - t0 < 4500) {
    const r = await follow(on, ids[200 + (i % 50)], true, DOWN);
    if (r.status === 200) downOk++;
    downMax = Math.max(downMax, r.ms);
    i++;
    await sleep(60);
  }
  check(`Postgres down: every request answered (${i} writes)`, downOk === i, { downOk, i });
  check("Postgres down: the JSON file still written", followsOnDisk(on, DOWN) === Math.min(i, 50), { onDisk: followsOnDisk(on, DOWN), want: Math.min(i, 50) });
  const sDown = await status(on);
  check("Postgres down: failures counted, a full resync due after falling behind", sDown.failures > 0 && sDown.fullSyncPending === true && !sDown.caughtUp, sDown);
  check("Postgres down: the log counts the failures, not the data", /db mirror: a write failed \(/.test(on.log()));
  // Hanging: health and writes never wait on Postgres.
  e2eProxy.down("hang");
  const h0 = performance.now();
  const hDown = await get(on, "/api/health", null);
  const hMs = performance.now() - h0;
  const wHang = await follow(on, ids[260], true, DOWN);
  check("Postgres hanging: /api/health answers 200 at once", hDown.status === 200 && hMs < 1000, { status: hDown.status, ms: Math.round(hMs) });
  check("Postgres hanging: a write answers at once", wHang.status === 200 && wHang.ms < 3000, { status: wHang.status, ms: Math.round(wHang.ms) });
  e2eProxy.down("refuse");
  e2eProxy.up();
  check("Postgres back: caught up", await caughtUp(on, 90_000), await status(on));
  const sBack = await status(on);
  check("Postgres back: through a full resync (behind)", sBack.fullSyncs > full0 && /full resync \(behind\)/.test(on.log()) && /Postgres answered again after/.test(on.log()), { full: sBack.fullSyncs, full0 });
  c = await adminPost(on, { op: "check" });
  check("match after the outage", c.json?.result?.match === true, c.json?.result);

  /* ----- drift by hand, spotted and repaired ----- */
  await db.query(`UPDATE facts SET doc = jsonb_set(doc, '{value}', '"edited by hand"') WHERE id = (SELECT id FROM facts ORDER BY id LIMIT 1)`);
  await db.query(`DELETE FROM ledger WHERE id IN (SELECT id FROM ledger ORDER BY id LIMIT 3)`);
  c = await adminPost(on, { op: "check" });
  const mm = (c.json?.result?.mismatched ?? []) as { collection: string; memory: number; db: number; altered: number }[];
  check("drift spotted: values (1 altered) and ledger (3 short), nothing else", c.json?.result?.match === false && mm.length === 2 && mm.find((m) => m.collection === "values")?.altered === 1 && mm.find((m) => m.collection === "ledger")?.db === (mm.find((m) => m.collection === "ledger")?.memory ?? 0) - 3, mm);
  check("the log names the mismatch by collection and count", /db mirror: MISMATCH in 2 collection\(s\): /.test(on.log()));
  await caughtUp(on);
  c = await adminPost(on, { op: "check" });
  check("repaired with a full resync: match", c.json?.result?.match === true, c.json?.result);

  /* ----- full resync on demand ----- */
  await db.query("TRUNCATE seats, unlocks");
  await db.query("DELETE FROM state_kv WHERE id = 'billing'");
  c = await adminPost(on, { op: "resync" });
  check("full resync on demand: match", c.status === 200 && c.json?.result?.match === true, c.json);

  /* ----- speed: POST /api/table with the mirror and without it, in turns ----- */
  // One server does both. Two servers can't be held to 10% of each other: each settles into a faster or a slower gear as it starts, and the
  // same save then takes 11 ms of one's thread and 13 of the other's for as long as they run, mirror or not. On Dec 25, 2026 a server with
  // the mirror read from 18% faster to 19% slower than one without, on the live release as on a newer version. So this one leaves the mirror
  // out and takes it up again (flip.mjs), in rounds of 20 saves with it and 20 without, one right after the other. What it keeps in memory
  // stays there in both, so its work is what is compared.
  // Now and then a few saves in a row take half as long again (2 to 4 in 100, mirror or not), and in a p95 of 120 saves chance decides
  // whose they are: it read 26% over for nothing. So the middle round's p95 counts, and beside it the average of every save, where a wait
  // that comes seldom but takes long shows. With either over 10% it goes on, twice, and all the rounds together decide, never the last alone.
  const said = () => [...on.log().matchAll(/^test: the mirror is (on|off)$/gm)].map((m) => m[1]);
  let mirrored = true;
  const flip = async () => {
    const n = said().length;
    on.proc.kill("SIGUSR2");
    mirrored = !mirrored;
    if (!(await until(() => said().length > n, 5000, 5)) || said().at(-1) !== (mirrored ? "on" : "off")) throw new Error(`the mirror did not turn ${mirrored ? "on" : "off"}`);
  };
  let saves = 0;
  /** A save that changes something every time: 240 follows, then the same 240 taken back. */
  const save = () => {
    const k = saves++;
    return follow(on, ids[(k % 120) + (Math.floor(k / 120) % 2)], Math.floor(k / 240) % 2 === 0, POOL[k % POOL.length]);
  };
  const turnOf20 = async (withMirror: boolean) => {
    if (withMirror !== mirrored) await flip();
    // Not timed: with the mirror back, the first save also takes over what was saved without it.
    await save();
    const ms: number[] = [];
    while (ms.length < 20) ms.push((await save()).ms);
    return ms;
  };
  const rounds: { on: number[]; off: number[] }[] = [];
  const mid = (xs: number[]) => pct(xs, 50);
  const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  let speed = { p95: 0, average: 0 };
  for (const more of [25, 25, 50]) {
    for (let i = 0; i < more; i++) {
      const first = rounds.length % 2 === 0;
      const a = await turnOf20(first);
      const b = await turnOf20(!first);
      rounds.push(first ? { on: a, off: b } : { on: b, off: a });
    }
    const p95 = { off: mid(rounds.map((x) => pct(x.off, 95))), over: mid(rounds.map((x) => pct(x.on, 95) - pct(x.off, 95))) };
    const average = { on: mean(rounds.flatMap((x) => x.on)), off: mean(rounds.flatMap((x) => x.off)) };
    speed = { p95: r1((p95.over / p95.off) * 100), average: r1((average.on / average.off - 1) * 100) };
    console.log(`  speed after ${rounds.length} rounds: POST /api/table p95 ${r1(p95.off)} ms without the mirror, ${r1(p95.over)} more with it (${speed.p95}%); on average ${r1(average.off)} ms without, ${r1(average.on)} with it (${speed.average}%)`);
    if (speed.p95 <= 10 && speed.average <= 10) break;
  }
  if (!mirrored) await flip();
  check("speed: p95 of POST /api/table with the mirror within 10% of without", speed.p95 <= 10, speed);
  check("speed: the average of every save too", speed.average <= 10, speed);
  await follow(on, ids[0], true); // a save with the mirror back brings over what was saved without it
  const st = await status(on);
  console.log(`  mirror work per pass: diff on the thread p50 ${st.diffMs?.p50} ms, p95 ${st.diffMs?.p95} ms; transaction p50 ${st.writeMs?.p50} ms, p95 ${st.writeMs?.p95} ms`);
  check("the mirror caught up after the speed run", await caughtUp(on));
  c = await adminPost(on, { op: "check" });
  check("match at the end", c.json?.result?.match === true, c.json?.result);
  await stop(on);
  await db.end();
  rmSync(W.dir, { recursive: true, force: true });
}
