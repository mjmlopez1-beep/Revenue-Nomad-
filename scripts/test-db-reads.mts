/**
 * Reads from Postgres (RN_DB_READS; lib/data, lib/db/README.md "Reads"), against a real Postgres.
 *
 *   npm run build
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres READS_PORT=5450 npx tsx scripts/test-db-reads.mts
 *
 *  1. Off: with DATABASE_URL set and RN_DB_READS unset, every question is answered and no connection is opened.
 *  2. Equal: over 250 random commits, every question asked of memory and of Postgres at the same version gives the same.
 *  3. Isolation: every member's private words carry a mark. No answer holds another member's, no made-up member id, SQL
 *     in an id or a missing id gets a row, and a company's facts have no value the member did not add, unlock or plan for.
 *  4. Own writes: a member who changes something and reads at once always reads their change, with Postgres keeping up,
 *     held back (memory answers), or serving 300 changes in a row.
 *  5. Slow or down: refused and hanging, every answer still right and in time, then Postgres left alone, then used again;
 *     part way through a resync; a wrong row in Postgres spotted, said without data, and the question back to memory.
 *  6. Indexes: on a production-sized state no question reads a large table from end to end, with either kind of plan.
 *  7. A built server: shadow counts matches and no mismatch; Postgres serving gives the pages memory gives.
 * READS_PORT and +1 (servers), +2 (a TCP proxy, to count connections and take Postgres away). Counts only in the output.
 */
import net from "node:net";
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { makeState } from "./db-reads-world.mts";

const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
const PORT = Number(process.env.READS_PORT ?? 5450);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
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

/* A child process of part 1: the reads off, a database it must never reach. */
if (process.env.READS_OFF_CHILD) {
  const { mirrorLoaded, mirrorNote } = await import("../lib/db/hook.ts");
  const { ask, readsStatus, shadowMember } = await import("../lib/data/ask.ts");
  const { currentVersion } = await import("../lib/db/version.ts");
  const w = makeState(0.02);
  const s = w.state as any;
  mirrorLoaded(s);
  mirrorNote({ ...s });
  let n = 0;
  for (const m of w.members) {
    for (const k of ["credits", "follows", "profile", "pipeline", "notifications", "conversations", "unlocks"] as const) if ((await ask(k, { memberId: m }, s)) !== undefined) n++;
    if (await ask("company", { memberId: m, companyId: w.companies[0] }, s)) n++;
    shadowMember(m);
  }
  await sleep(300);
  console.log(JSON.stringify({ n, want: w.members.length * 8, on: readsStatus().on, version: currentVersion() }));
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
const target = new URL(ADMIN_URL);
const DBS = ["unit", "big", "e2e", "e2e2"].map((x) => `rn_reads_${x}_${process.pid}`);
for (const d of DBS) {
  await admin.query(`DROP DATABASE IF EXISTS ${d}`);
  await admin.query(`CREATE DATABASE ${d}`);
}
const urlOf = (db: string, port?: number) => {
  const u = new URL(ADMIN_URL);
  u.pathname = `/${db}`;
  if (port) {
    u.hostname = "127.0.0.1";
    u.port = String(port);
  }
  return u.toString();
};
/** Postgres through a proxy: connections counted, and Postgres taken away (refused, or accepted and never answered). */
const proxy = {
  mode: "up" as "up" | "refuse" | "hang",
  accepted: 0,
  socks: new Set<net.Socket>(),
  server: null as net.Server | null,
  down(mode: "refuse" | "hang") {
    this.mode = mode;
    // Hanging: connections already open go quiet too.
    for (const s of this.socks) mode === "refuse" ? s.destroy() : (s.unpipe(), s.pause());
    if (mode === "refuse") this.socks.clear();
  },
  up() {
    for (const s of this.socks) s.destroy();
    this.socks.clear();
    this.mode = "up";
  },
};
proxy.server = net.createServer((c) => {
  proxy.accepted++;
  c.on("error", () => {});
  if (proxy.mode === "refuse") return void c.destroy();
  proxy.socks.add(c);
  c.on("close", () => proxy.socks.delete(c));
  if (proxy.mode === "hang") return;
  const u = net.connect(Number(target.port || 5432), target.hostname === "localhost" ? "127.0.0.1" : target.hostname);
  u.on("error", () => c.destroy());
  c.on("close", () => u.destroy());
  u.on("close", () => c.destroy());
  proxy.socks.add(u);
  u.on("close", () => proxy.socks.delete(u));
  c.pipe(u);
  u.pipe(c);
});
await new Promise<void>((r) => proxy.server!.listen(PORT + 2, "127.0.0.1", () => r()));

const DIR = mkdtempSync(path.join(tmpdir(), "rn-reads-"));
const children: ChildProcess[] = [];
process.on("exit", () => children.forEach((c) => c.kill("SIGKILL")));
try {
  await offPart();
  await unit();
  await indexes();
  await servers();
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  children.forEach((c) => c.kill("SIGKILL"));
  const { closePool } = await import("../lib/db/pool.ts");
  await Promise.race([closePool(), sleep(2000)]);
  proxy.down("refuse");
  proxy.server.close();
  for (const d of DBS) await admin.query(`DROP DATABASE IF EXISTS ${d} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

/* ---------- 1. off ---------- */
async function offPart() {
  console.log("1. The reads off");
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL)/.test(k)) env[k] = v;
  for (const extra of [{}, { RN_DB_READS: "all" }, { RN_DB_READS: "shadow", RN_DB_FEED: "1" }] as Record<string, string>[]) {
    let out = "";
    const c = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-db-reads.mts")], { cwd: ROOT, env: { ...env, READS_OFF_CHILD: "1", RN_DATA_DIR: path.join(DIR, "off"), DATABASE_URL: urlOf(DBS[0], PORT + 2), ...extra }, stdio: ["ignore", "pipe", "inherit"] });
    c.stdout.on("data", (d) => (out += d));
    await new Promise((r) => c.on("close", r));
    const x = JSON.parse(out.trim().split("\n").pop() || "{}");
    check(`${Object.keys(extra).length ? `${Object.entries(extra).map(([k, v]) => `${k}=${v}`).join(" ")} without RN_DB_MIRROR` : "DATABASE_URL set, no flag"}: every question answered, no connection, no version`, x.n > 0 && x.n === x.want && x.on === false && x.version === null && proxy.accepted === 0 && !existsSync(path.join(DIR, "off", "commit-version")), { x, accepted: proxy.accepted });
  }
}

/* ---------- 2 to 5, in process ---------- */
async function unit() {
  Object.assign(process.env, {
    DATABASE_URL: urlOf(DBS[0], PORT + 2), RN_DATA_DIR: path.join(DIR, "unit"), RN_DB_MIRROR: "1", RN_DB_READS: "all", RN_DB_SHADOW_SAMPLE: "0", RN_DB_CHECK_MINUTES: "0",
    RN_DB_BACKOFF_MS: "50", RN_DB_BACKOFF_MAX_MS: "200", RN_DB_OWN_WAIT_MS: "2000", RN_DB_READ_TIMEOUT_MS: "1500", RN_DB_REST_MS: "400",
  });
  const hook = await import("../lib/db/hook.ts");
  const { draftOf } = await import("../lib/cow.ts");
  const R = await import("../lib/data/ask.ts");
  const { QUESTIONS } = await import("../lib/data/questions.ts");
  const { QUESTION_NAMES } = await import("../lib/data/mode.ts");
  const { currentVersion } = await import("../lib/db/version.ts");
  const w = makeState(0.05);
  let s = w.state as any;
  const { members, companies, rnd } = w;
  const counts = () => (R.readsStatus() as any).questions as Record<string, { served: number; match: number; mismatch: number; memoryInstead: Record<string, number>; lastMismatch: string | null }>;
  /** A change as lib/table.ts flush commits it. */
  const commit = (fn: (d: any) => void) => {
    const d = draftOf(s);
    fn(d.root);
    const run = { touched: d.touched, changed: d.changedUnder };
    const keys = hook.mirrorKeys(run);
    const next = d.finish();
    if (next === s) return;
    hook.mirrorNote(next, s, keys);
    s = next;
  };
  const argsFor = (k: string, m: string): any => {
    if (k !== "company") return { memberId: m };
    const i = rnd(companies.length);
    return { memberId: m, companyId: companies[i], seedSeats: w.seedSeats(i), plan: rnd(2) === 1 };
  };

  console.log("\n2. Memory and Postgres equal over random states");
  hook.mirrorLoaded(s);
  const mirror = (await hook.mirrorModule())!;
  await mirror.whenHeld(currentVersion()!, 20_000);
  const seen: Record<string, number> = {};
  let bad = "";
  const COMMITS = 250;
  for (let i = 0; i < COMMITS && !bad; i++) {
    for (let k = 0; k <= rnd(3); k++) commit((d) => w.change(d));
    for (const k of QUESTION_NAMES) {
      const a = argsFor(k, members[rnd(members.length)]);
      const r = await R.compareNow(k, a);
      if (r !== "match") bad = `${k}: ${r} ${counts()[k].lastMismatch ?? ""}`;
      const v = QUESTIONS[k].memory(s, a) as any;
      if (Array.isArray(v) ? v.length : k === "company" ? v.facts.length : k === "credits" ? v.lines : v) seen[k] = (seen[k] ?? 0) + 1;
    }
  }
  check(`${COMMITS} random commits: every question gives the same from memory and from Postgres`, !bad, bad);
  check("and the answers held something, most times, for every question", QUESTION_NAMES.every((k) => (seen[k] ?? 0) > COMMITS * 0.3), seen);
  check("the mirror still matches", (await mirror.checkNow()).match);

  console.log("\n3. Isolation");
  let leaks = "";
  let looked = 0;
  let locked = 0;
  let opened = 0;
  const others = (text: string, m: string) => [...text.matchAll(/<<(mem_r\d+)>>/g)].some((x) => x[1] !== m);
  for (const m of members)
    for (const k of QUESTION_NAMES) {
      for (let i = 0; i < (k === "company" ? 12 : 1); i++) {
        const a = argsFor(k, m);
        const before = counts()[k].served;
        const v = (await R.ask(k, a, s)) as any;
        if (counts()[k].served !== before + 1) leaks ||= `${k} was not answered by Postgres`;
        looked++;
        if (k === "conversations") {
          if (v.some((c: any) => c.a !== m && c.b !== m)) leaks ||= "a conversation of two others";
        } else if (k === "company") {
          for (const f of v.facts) {
            const cur = s.values[f.id];
            const field = f.id.slice(f.id.lastIndexOf(".") + 1);
            const entity = f.id.slice(0, f.id.lastIndexOf("."));
            const may = cur.by === m || !!s.unlocks[f.id]?.includes(m) || (a.plan && !entity.startsWith("p_") && field !== "operator" && field !== "role");
            if ("value" in f !== may) leaks ||= `a company fact ${may ? "kept from" : "shown to"} the wrong member`;
            if (cur.status !== "live" && cur.by !== m) leaks ||= "a reported fact shown to others";
            may ? opened++ : locked++;
          }
          if (/"by":|memberId/.test(JSON.stringify(v))) leaks ||= "a company record names a member";
        } else if (k !== "unlocks" && k !== "follows" && others(JSON.stringify(v), m)) leaks ||= `${k} holds another member's words`;
        else if (k === "unlocks" && v.some((key: string) => !s.unlocks[key]?.includes(m))) leaks ||= "an unlock of someone else's";
      }
    }
  check(`${looked} answers from Postgres: none holds another member's rows (${opened} company facts open, ${locked} locked)`, !leaks && locked > 200 && opened > 200, leaks || { opened, locked });
  let empty = "";
  const known = (await R.fromPostgres(QUESTIONS.follows, { memberId: members.find((m) => s.follows[m]?.length)! }, 2000)).answer;
  check("(asked this way, a real member's rows do come back)", known.length > 0);
  for (const id of ["mem_nobody", "", "%", "mem_r1%", "mem_r1' OR '1'='1", `mem_r1"]' OR true --`, "null", undefined as unknown as string, null as unknown as string, ["mem_r1"] as unknown as string, "mem_r1\u0000"])
    for (const k of QUESTION_NAMES) {
      const a = { ...argsFor(k, members[0]), memberId: id, plan: false };
      // Asked of Postgres itself, whatever memory would say. A refusal is an answer too.
      const v = (await R.fromPostgres(QUESTIONS[k] as any, a, 2000).then((r) => r.answer, () => null)) as any;
      if (v === null) continue;
      const got = k === "credits" ? v.lines > 0 : k === "company" ? v.facts.some((f: any) => f.mine || "value" in f || f.confirmed) : Array.isArray(v) ? v.length > 0 : v !== null;
      if (got) empty ||= `${k} for ${JSON.stringify(id)}`;
    }
  check("no id, a wrong id or SQL in an id gets a row", !empty, empty);
  check("every question's own WHERE names the member ($1), and its first parameter is the member who asks", QUESTION_NAMES.every((k) => QUESTIONS[k].sql.includes("$1") && QUESTIONS[k].params(argsFor(k, "mem_x"))[0] === "mem_x"));

  console.log("\n4. A member reads their own change at once");
  R.resetReads();
  await mirror.whenHeld(currentVersion()!, 10_000);
  let late = 0;
  for (let i = 0; i < 300; i++) {
    const m = members[rnd(5)];
    commit((d) => {
      d.follows[m] = [`own_${i}`];
      d.ledger.push({ memberId: m, delta: 1, reason: "fill", ref: `own${i}`, at: `${i}` });
    });
    const want = s.ledger.filter((l: any) => l.memberId === m).length;
    const [f, c] = await Promise.all([R.ask("follows", { memberId: m }, s), R.ask("credits", { memberId: m }, s)]);
    if (f[0] !== `own_${i}` || c.lines !== want) late++;
  }
  check("300 changes, each read back at once from Postgres: the change is always there", late === 0 && counts().follows.served === 300 && counts().credits.served === 300, { late, c: counts().follows });
  // Postgres held back: the member who wrote is answered from memory, someone else from Postgres.
  const lock = new pg.Client({ connectionString: urlOf(DBS[0]) });
  await lock.connect();
  await lock.query("BEGIN; SELECT * FROM mirror_version FOR UPDATE");
  process.env.RN_DB_OWN_WAIT_MS = "60";
  commit((d) => (d.follows[members[0]] = ["held_back"]));
  const t0 = performance.now();
  const mine = await R.ask("follows", { memberId: members[0] }, s);
  const waited = performance.now() - t0;
  const before = counts().follows.served;
  await R.ask("follows", { memberId: members[7] }, s);
  check("Postgres behind: their change still shows, from memory, after a short wait", mine[0] === "held_back" && waited < 400 && counts().follows.memoryInstead.late === 1, { waited: Math.round(waited), c: counts().follows });
  check("a member who changed nothing is not held up by it", counts().follows.served === before + 1);
  await lock.query("ROLLBACK");
  await mirror.whenHeld(currentVersion()!, 10_000);

  console.log("\n5. Slow, down, wrong");
  Object.assign(process.env, { RN_DB_READ_TIMEOUT_MS: "200" });
  for (const mode of ["refuse", "hang"] as const) {
    R.resetReads();
    proxy.down(mode);
    const ms: number[] = [];
    let wrong = 0;
    for (let i = 0; i < 30; i++) {
      const m = members[rnd(members.length)];
      const t = performance.now();
      const v = await R.ask("follows", { memberId: m }, s);
      ms.push(performance.now() - t);
      if (JSON.stringify(v) !== JSON.stringify(s.follows[m] ?? [])) wrong++;
    }
    const c = counts().follows.memoryInstead;
    const slow = ms.filter((x) => x > 100).length;
    check(`Postgres ${mode === "refuse" ? "down" : "hanging"}: every answer right, each within its limit, and after a few tries not asked again`, wrong === 0 && Math.max(...ms) < 600 && c.resting > 15 && slow <= 10 && counts().follows.served === 0, { wrong, max: Math.round(Math.max(...ms)), c, slow });
    proxy.up();
    check("Postgres back: it answers again", await until(async () => (await R.ask("follows", { memberId: members[1] }, s), counts().follows.served > 0), 15_000, 100), counts().follows);
  }
  await until(() => mirror.mirrorStatus().caughtUp, 20_000);
  await lock.query("UPDATE mirror_version SET syncing = true");
  R.resetReads();
  await R.ask("profile", { memberId: members[2] }, s);
  check("part way through a resync: memory answers", counts().profile.memoryInstead.resync === 1 && counts().profile.served === 0);
  await lock.query("UPDATE mirror_version SET syncing = false");
  // A wrong row: spotted by the sample, said without data, and the question goes back to memory.
  const victim = members.find((m) => (s.follows[m]?.length ?? 0) > 2)!;
  await lock.query(`UPDATE follows SET doc = '["edited by hand"]' WHERE id = $1`, [victim]);
  const said: string[] = [];
  const err0 = console.error;
  console.error = (...a: unknown[]) => void said.push(a.map(String).join(" "));
  process.env.RN_DB_SHADOW_SAMPLE = "1";
  await R.ask("follows", { memberId: victim }, s);
  await until(() => counts().follows.mismatch > 0, 5000);
  const again = await R.ask("follows", { memberId: victim }, s);
  console.error = err0;
  process.env.RN_DB_SHADOW_SAMPLE = "0";
  check("a wrong row is spotted, and that question is memory's again", counts().follows.mismatch >= 1 && JSON.stringify(again) === JSON.stringify(s.follows[victim]) && counts().follows.memoryInstead.differs === 1, counts().follows);
  check("the log says which question and how many ids, never an id or a value", said.some((l) => /MISMATCH in follows/.test(l)) && !said.some((l) => l.includes(victim) || /edited|c_\d/.test(l)), said);
  await lock.end();
  const { closePool } = await import("../lib/db/pool.ts");
  await closePool();
}

/* ---------- 6. indexes ---------- */
async function indexes() {
  console.log("\n6. Every question on indexes, on a production-sized state");
  const { feedSchema } = await import("../lib/db/affects.ts");
  const { schemaV1, schemaReads, rowsOf, storable, TARGETS } = await import("../lib/db/collections.ts");
  const { QUESTIONS } = await import("../lib/data/questions.ts");
  const { QUESTION_NAMES } = await import("../lib/data/mode.ts");
  const w = makeState(1);
  const db = new pg.Client({ connectionString: urlOf(DBS[1]) });
  await db.connect();
  for (const q of [...schemaV1(), ...feedSchema(), ...schemaReads()]) await db.query(q);
  let total = 0;
  const large = new Set<string>();
  for (const t of TARGETS) {
    const rows = [...((await rowsOf(t.kind, (w.state as any)[t.key] ?? (t.kind === "array" ? [] : {}), null, () => {})) ?? [])];
    total += rows.length;
    if (rows.length >= 250) large.add(t.table);
    for (let i = 0; i < rows.length; i += 2000) {
      const part = rows.slice(i, i + 2000);
      await db.query(`INSERT INTO ${t.table} (${t.shared ? "collection, " : ""}id, doc, hash, doc_md5) SELECT ${t.shared ? `'${t.key}', ` : ""}u.id, u.doc::jsonb, u.h, '' FROM unnest($1::text[], $2::text[], $3::text[]) AS u(id, doc, h)`, [part.map((r) => r[0]), part.map((r) => storable(r[1].json!)), part.map((r) => r[1].hash)]);
    }
  }
  await db.query("INSERT INTO mirror_version (id, version) VALUES (1, 1)");
  await db.query("ANALYZE");
  check(`a state of production's size (${total} rows)`, total > 50_000 && large.size >= 9, { total, large: [...large] });
  const scans = (n: any, out: string[] = []): string[] => {
    if (n["Node Type"] === "Seq Scan" || (/Index/.test(n["Node Type"]) && n["Node Type"] !== "Bitmap Index Scan" && !n["Index Cond"])) out.push(n["Relation Name"]);
    for (const c of n.Plans ?? []) scans(c, out);
    return out;
  };
  for (const k of QUESTION_NAMES) {
    const a = { memberId: w.members[3], companyId: w.companies[50], seedSeats: w.seedSeats(1), plan: true };
    const values = (QUESTIONS[k] as any).params(a) as unknown[];
    const off: string[] = [];
    for (const plan of ["force_generic_plan", "force_custom_plan"]) {
      await db.query(`SET plan_cache_mode = ${plan}`);
      await db.query(`PREPARE q AS SELECT m.version::text AS v, m.syncing AS s, ${QUESTIONS[k].sql} AS a FROM mirror_version m WHERE m.id = 1`);
      const lit = values.map((v) => (Array.isArray(v) ? `ARRAY[${v.map((x) => pg.escapeLiteral(String(x))).join(",")}]::text[]` : typeof v === "boolean" ? String(v) : pg.escapeLiteral(String(v))));
      const r = await db.query(`EXPLAIN (FORMAT JSON) EXECUTE q(${lit.join(", ")})`);
      off.push(...scans(r.rows[0]["QUERY PLAN"][0].Plan).filter((t) => large.has(t)));
      await db.query("DEALLOCATE q");
    }
    check(`${k}: no large table read from end to end`, !off.length, off);
  }
  // The feed's own query, on a long feed.
  await db.query(`INSERT INTO changes (version, collection, ids) SELECT g, 'follows', ARRAY['m'] FROM generate_series(1, 20000) g`);
  await db.query("ANALYZE changes");
  await db.query("SET plan_cache_mode = force_custom_plan");
  const r = await db.query("EXPLAIN (FORMAT JSON) SELECT * FROM changes c WHERE c.version > 19990 AND c.version <= 20000 ORDER BY c.seq");
  check("changes since a version: read by index", !scans(r.rows[0]["QUERY PLAN"][0].Plan).length);
  await db.end();
}

/* ---------- 7. servers ---------- */
async function servers() {
  console.log("\n7. A built server on the made-up world");
  const { makeWorld } = await import("./perf-world.mts");
  const W = makeWorld({ companies: 1200 });
  const baseEnv: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|NODE_OPTIONS|DATABASE_URL)/.test(k)) baseEnv[k] = v;
  const ADMIN = W.members[5];
  type M = { id: string; token: string };
  async function server(name: string, port: number, extra: Record<string, string>) {
    const base = `http://127.0.0.1:${port}`;
    const dir = path.join(W.dir, `data-${name}`);
    cpSync(W.dataDir, dir, { recursive: true });
    let log = "";
    const proc = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], { cwd: ROOT, env: { ...baseEnv, ...W.env(base), RN_DATA_DIR: dir, RN_ADMIN_EMAILS: ADMIN.email, NODE_ENV: "production", NODE_OPTIONS: "--max-old-space-size=1024", ...extra }, stdio: ["ignore", "pipe", "pipe"] });
    children.push(proc);
    proc.stdout?.on("data", (d) => (log += d));
    proc.stderr?.on("data", (d) => (log += d));
    if (!(await until(() => fetch(`${base}/api/health`).then((r) => r.ok, () => false), 90_000, 500))) throw new Error(`the ${name} server didn't start:\n${log.slice(-2000)}`);
    const get = async (p: string, m: M) => {
      const r = await fetch(`${base}${p}`, { headers: { cookie: `rn_table=${m.token}` } });
      return { status: r.status, json: (await r.json().catch(() => null)) as any };
    };
    const post = async (body: unknown, m: M) => (await fetch(`${base}/api/table`, { method: "POST", headers: { cookie: `rn_table=${m.token}`, "content-type": "application/json", origin: base }, body: JSON.stringify(body) })).status;
    return { get, post, log: () => log, stop: async () => (proc.kill("SIGTERM"), await until(() => proc.exitCode !== null || proc.signalCode !== null, 10_000), proc.kill("SIGKILL")) };
  }
  const db = { RN_DB_MIRROR: "1", RN_DB_CHECK_MINUTES: "0", RN_DB_SHADOW_SAMPLE: "1", RN_DB_OWN_WAIT_MS: "2000", RN_DB_READ_TIMEOUT_MS: "2000" };
  const some = W.ACTIVE.slice(0, 6);
  const pages = ["/api/table?inbox=1", "/api/table?unread=1", "/api/table?compact=1"];
  const plain = await server("memory", PORT, {});
  const want: string[] = [];
  let ids: string[] = [];
  for (const m of some) for (const p of pages) {
    const r = await plain.get(p, m);
    if (p.includes("compact")) ids = (r.json?.companies ?? []).slice(0, 8).map((c: { id: string }) => c.id);
    else want.push(JSON.stringify(r));
  }
  const s0 = (await plain.get("/api/admin/db-mirror", ADMIN)).json;
  check("no flags: the admin endpoint says off, nothing about reads", s0?.on === false && s0.reads === undefined && !/db reads|db mirror/.test(plain.log()));
  await plain.stop();
  for (const mode of ["shadow", "all"]) {
    const srv = await server(mode, PORT + 1, { ...db, DATABASE_URL: urlOf(DBS[mode === "all" ? 3 : 2]), RN_DB_READS: mode });
    const status = async () => (await srv.get("/api/admin/db-mirror", ADMIN)).json;
    // Each server has a volume of its own, so a database of its own: the guard refuses a volume that lacks what Postgres holds.
    await until(async () => (await status())?.caughtUp === true, 60_000, 1000);
    const got: string[] = [];
    let writes = 0;
    for (const m of some) {
      for (const p of pages) {
        const r = await srv.get(p, m);
        if (!p.includes("compact")) got.push(JSON.stringify(r));
      }
      for (const id of ids.slice(0, 4)) if ((await srv.post({ action: { type: "follow", companyId: id, on: true } }, m)) === 200) writes++;
      for (const id of ids) await srv.get(`/api/table?notes=${encodeURIComponent(id)}`, m);
      await srv.get("/api/table?compact=1", m);
    }
    check(`${mode}: the bell and the unread count as without Postgres`, JSON.stringify(got) === JSON.stringify(want));
    const total = (q: any, f: string) => Object.values(q ?? {}).reduce((n: number, c: any) => n + c[f], 0) as number;
    await until(async () => total((await status())?.reads?.questions, "match") >= 60, 30_000, 1000);
    const q = (await status())?.reads?.questions ?? {};
    console.log(`  ${mode}: ${Object.entries(q).map(([k, c]: [string, any]) => `${k} ${c.match}/${c.mismatch}${c.served ? ` served ${c.served}` : ""}`).join(", ")}`);
    check(`${mode}: ${writes} follows; every question compared, all matches`, writes === some.length * 4 && total(q, "mismatch") === 0 && Object.keys(q).length === 8 && Object.values(q).every((c: any) => c.match > 0), q);
    check(`${mode}: ${mode === "all" ? "Postgres answered" : "memory answered"}`, mode === "all" ? q.notifications?.served > 0 && q.conversations?.served > 0 : total(q, "served") === 0, q);
    check(`${mode}: the state and Postgres agree`, (await srv.post({ action: { type: "follow", companyId: ids[0], on: false } }, some[0])) === 200 && !/MISMATCH/.test(srv.log()));
    await srv.stop();
  }
  rmSync(W.dir, { recursive: true, force: true });
}
