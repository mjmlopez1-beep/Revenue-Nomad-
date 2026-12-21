/**
 * A deploy's restart with the Postgres mirror on (lib/db/README.md), against a real Postgres.
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres RESTART_PORT=5381 npx tsx scripts/test-db-restart.mts
 *
 * Production, 2026-12-21: after a redeploy the start-up resync found Postgres 5 rows ahead of the JSON file in 2
 * collections and removed them. These checks tell a lost write from a load that removes rows on purpose:
 *  1. In process: the resync and match-check lines name each collection that differs, with counts only.
 *  2. Servers on the made-up world (scripts/perf-world.mts), Postgres as the mirror:
 *     - writes under load (members' tables read at the same time, so callers may hear back before the disk), then
 *       SIGTERM as Railway sends it at a deploy: every answered write is in the JSON file, and the next start finds
 *       Postgres already matching (no row Postgres holds is missing from the file);
 *     - a quiet restart: matching again;
 *     - a company whose facts read as a fractional firm (a member's Add with a firm's website; the worker's About save) leaves
 *       in the commit that writes them (lib/firmRemoval.ts, the load's rule), credits earned stay, and the next start has
 *       nothing to remove and Postgres already matching;
 *     - Postgres ahead of the file: the start-up resync names the collections and what it removed, by count.
 * Without RN_TEST_DATABASE_URL it skips, except in CI (CI=true), where it fails. Prints counts only; every name is made up.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { makeWorld } from "./perf-world.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
const PORT = Number(process.env.RESTART_PORT ?? 5381);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 800)}`);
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

/* ---------- 1. In process: the log lines ---------- */
console.log("1. In process: the resync and match-check lines");
{
  const { offList, writtenList } = await import("../lib/db/mirror.ts");
  const off = [
    { collection: "companies", table: "companies", memory: 10, db: 11, altered: 0, hashDiffers: true },
    { collection: "values", table: "facts", memory: 200, db: 204, altered: 0, hashDiffers: true },
    { collection: "seen", table: "state_rows", memory: 3, db: 3, altered: 1, hashDiffers: true },
  ];
  const line = offList(off);
  check(
    "the collections that differ, each with both counts",
    line === "companies (memory 10, Postgres 11), values (memory 200, Postgres 204), seen (memory 3, Postgres 3, 1 altered, same count, rows differ)",
    line,
  );
  const all = [
    { name: "companies", table: "companies", collection: null },
    { name: "values", table: "facts", collection: null },
    { name: "seen", table: "state_rows", collection: "seen" },
  ];
  const secret = "c_secret_id";
  const done = writtenList(
    [
      { table: "companies", collection: null, upserts: [], deletes: [secret] },
      { table: "facts", collection: null, upserts: [["c_x.about", '{"value":"private words"}', "h"]], deletes: ["a.b", "c.d", "e.f"] },
      { table: "state_rows", collection: "seen", upserts: [["m1", '"x"', "h"]], deletes: [] },
    ],
    all,
  );
  check("what was written and removed, per collection", done === "companies 1 removed; values 1 written, 3 removed; seen 1 written", done);
  check("no id or value in either line", !/c_secret_id|private words|c_x|a\.b/.test(line + done));
  check("nothing written reads as such", writtenList([], all) === "nothing");
}

if (!ADMIN_URL) {
  if (process.env.CI) {
    console.log("FAIL RN_TEST_DATABASE_URL is not set: CI runs this suite against its postgres service (.github/workflows/ci.yml)");
    process.exit(1);
  }
  console.log(`\nskipped the servers: set RN_TEST_DATABASE_URL to a Postgres role that may create databases\n\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}

/* ---------- 2. Servers ---------- */
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const DB = `rn_restart_${process.pid}`;
await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
await admin.query(`CREATE DATABASE ${DB}`);
const dbUrl = (() => {
  const u = new URL(ADMIN_URL);
  u.pathname = `/${DB}`;
  return u.toString();
})();
const children: ChildProcess[] = [];
process.on("exit", () => {
  for (const c of children) {
    try {
      c.kill("SIGKILL");
    } catch {}
  }
});

try {
  await servers();
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  for (const c of children) {
    try {
      c.kill("SIGKILL");
    } catch {}
  }
  await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

async function servers() {
  console.log("\n2. Servers on the made-up world, restarted the way a deploy does");
  const W = makeWorld();
  const { members, WRITER } = W;
  const dir = path.join(W.dir, "data-restart");
  cpSync(W.dataDir, dir, { recursive: true });
  const base = `http://127.0.0.1:${PORT}`;
  const baseEnv: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|NODE_OPTIONS|DATABASE_URL)/.test(k)) baseEnv[k] = v;
  const env: Record<string, string> = {
    ...baseEnv,
    ...W.env(base),
    RN_DATA_DIR: dir,
    NODE_ENV: "production",
    NODE_OPTIONS: "--max-old-space-size=1024",
    DATABASE_URL: dbUrl,
    RN_DB_MIRROR: "1",
    RN_DB_CHECK_MINUTES: "0",
  };
  type Srv = { log: () => string; proc: ChildProcess };
  async function start(): Promise<Srv> {
    let log = "";
    const proc = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    children.push(proc);
    proc.stdout?.on("data", (d) => (log += d));
    proc.stderr?.on("data", (d) => (log += d));
    const up = await until(() => fetch(`${base}/api/health`).then((r) => r.ok, () => false), 90_000, 300);
    if (!up) throw new Error(`the server didn't start:\n${log.slice(-2000)}`);
    // The state loads (and the mirror starts) on the first read.
    await fetch(`${base}/api/table?compact=1`, { headers: { cookie: `rn_table=${WRITER.token}` } });
    return { log: () => log, proc };
  }
  const exited = (s: Srv) => s.proc.exitCode !== null || s.proc.signalCode !== null;
  async function stop(s: Srv, sig: NodeJS.Signals) {
    s.proc.kill(sig);
    await until(() => exited(s), 15_000);
    if (!exited(s)) s.proc.kill("SIGKILL");
    await until(() => exited(s), 5_000);
  }
  const startLine = async (s: Srv) => {
    await until(() => /db mirror: (Postgres already matches|full resync \(start\)|backfill:)/.test(s.log()), 60_000, 100);
    await until(() => !/full resync \(start\)/.test(s.log()) || /full resync done/.test(s.log()), 60_000, 100);
    return s.log().split("\n").filter((l) => /db mirror: (Postgres already matches|full resync|backfill:)|Fractional firms removed on load/.test(l));
  };
  const post = async (p: string, body: unknown, who: { token: string }, i = 0) => {
    const r = await fetch(`${base}${p}`, { method: "POST", headers: { cookie: `rn_table=${who.token}`, "content-type": "application/json", origin: base, "x-forwarded-for": `10.81.${i % 250}.${(i >> 8) % 250}` }, body: JSON.stringify(body) });
    return { status: r.status, json: (await r.json().catch(() => null)) as Record<string, unknown> | null };
  };
  const onDisk = () => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")) as { follows?: Record<string, string[]>; companies?: { name: string }[] };
  const caughtUp = async () => {
    const r = await fetch(`${base}/api/admin/db-mirror`, { headers: { cookie: `rn_table=${members[5].token}` } }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { caughtUp?: boolean } | null;
    return j?.caughtUp === true;
  };
  env.RN_ADMIN_EMAILS = members[5].email;
  // The worker's calls reach this web process as they do in production (scripts/start.mjs gives both the key); no worker runs here.
  Object.assign(env, { RN_WORKER: "1", RN_ROLE: "web", RN_WORKER_SECRET: `restart-test-key-${process.pid}-abcdef` });

  // First start: the backfill.
  let s = await start();
  check("first start: the backfill", /db mirror: backfill/.test((await startLine(s)).join("\n")), (await startLine(s)).join("\n"));
  check("first start: caught up", await until(caughtUp, 120_000, 300));
  const ids = ((await (await fetch(`${base}/api/table?compact=1`, { headers: { cookie: `rn_table=${WRITER.token}` } })).json()) as { companies?: { id: string }[] }).companies?.map((c) => c.id) ?? [];
  check("the made-up world's table loads", ids.length >= 200, ids.length);

  // Writes under load, then SIGTERM while some are still on their way.
  const POOL = members.slice(140, 200);
  const before = onDisk().follows ?? {};
  const answered = new Map<string, number>();
  const statuses: Record<string, number> = {};
  let stopReads = false;
  const reads = (async () => {
    let k = 0;
    while (!stopReads) {
      await Promise.all(members.slice(20, 26).map((m) => fetch(`${base}/api/table`, { headers: { cookie: `rn_table=${m.token}` } }).then((r) => r.arrayBuffer(), () => null)));
      if (++k > 400) break;
    }
  })();
  let sent = 0;
  const writes: Promise<void>[] = [];
  for (let round = 0; round < 4; round++) {
    for (let i = 0; i < POOL.length; i++) {
      const m = POOL[i];
      const id = ids[(round * POOL.length + i) % ids.length];
      writes.push(
        post("/api/table", { action: { type: "follow", companyId: id, on: true } }, m, sent++).then(
          (r) => {
            statuses[r.status] = (statuses[r.status] ?? 0) + 1;
            if (r.status === 200) answered.set(m.id, (answered.get(m.id) ?? 0) + 1);
          },
          (e) => {
            const why = `failed: ${String((e as { cause?: { code?: string; message?: string } })?.cause?.code ?? (e as { cause?: { message?: string } })?.cause?.message ?? e)}`;
            statuses[why] = (statuses[why] ?? 0) + 1;
          },
        ),
      );
    }
    await sleep(150);
  }
  await sleep(200);
  // The tables being read stop asking when the server stops listening (a browser's next request goes to the new
  // deployment): the reads loop ends with the signal.
  stopReads = true;
  const t0 = Date.now();
  await stop(s, "SIGTERM");
  const stopMs = Date.now() - t0;
  await Promise.all(writes);
  await reads;
  const n = [...answered.values()].reduce((a, b) => a + b, 0);
  console.log(`  writes: ${sent} sent, ${JSON.stringify(statuses)}; exited ${Math.round(stopMs / 100) / 10} s after SIGTERM`);
  // A write still unread on its socket when the server stops listening is cut off (ECONNRESET: Node closes connections with
  // no request under way), never answered: the member sees it fail. None is answered with an error.
  check("under load: writes answered 200 or cut off unanswered, never answered with an error", Object.keys(statuses).every((k) => k === "200" || k.startsWith("failed")) && (statuses["200"] ?? 0) > 0, statuses);
  const after = onDisk().follows ?? {};
  const missing = [...answered].filter(([m, k]) => (after[m]?.length ?? 0) < (before[m]?.length ?? 0) + k).length;
  check("SIGTERM: every answered write is in the JSON file", missing === 0, { members: missing });
  const onFile = POOL.reduce((k, m) => k + (after[m.id]?.length ?? 0) - (before[m.id]?.length ?? 0), 0);
  console.log(`  on the file after the stop: ${onFile} of ${sent} sent (${n} answered)`);
  check("SIGTERM: the process exited by itself within Railway's 15 s drain (Next closes, then the exit save)", s.proc.exitCode !== null && stopMs < 15_000, { code: s.proc.exitCode, signal: s.proc.signalCode, stopMs });

  s = await start();
  let lines = (await startLine(s)).join("\n");
  check("restart after writes under load: Postgres already matches the file (nothing ahead of it)", /Postgres already matches/.test(lines), lines);

  // A quiet restart.
  await until(caughtUp, 30_000, 200);
  await stop(s, "SIGTERM");
  s = await start();
  lines = (await startLine(s)).join("\n");
  check("quiet restart: Postgres already matches", /Postgres already matches/.test(lines), lines);

  // A company a member adds under a plain name with the website of a known fractional firm (lib/firms.ts FIRM_DOMAINS): the
  // Add checks the name only. The commit that writes the website takes it off again, by the load's own rule and removal.
  await until(caughtUp, 30_000, 200);
  const logged = () => (s.log().match(/Fractional firms removed as their facts were written: 1 companies/g) ?? []).length;
  const add = await post("/api/table", { action: { type: "add", company: "Brightwater Quillworks", website: "https://exechq.com" } }, WRITER);
  check("a member adds a company under a plain name, with a firm's website: answered", add.status === 200, add);
  check("the same commit removes it, logged by count", await until(() => logged() === 1, 10_000, 100), s.log().slice(-600));
  check("the JSON file never holds it", await until(() => !(onDisk().companies ?? []).some((c) => c.name === "Brightwater Quillworks"), 10_000, 200));
  check("the mirror catches up", await until(caughtUp, 30_000, 200));
  const pgc = new pg.Client({ connectionString: dbUrl });
  await pgc.connect();
  check("Postgres never holds it", Number((await pgc.query(`SELECT count(*) AS n FROM companies WHERE doc->>'name' = 'Brightwater Quillworks'`)).rows[0].n) === 0);

  // The worker's way: its about job's save reaches the web process as a change (lib/worker/remote.ts, POST
  // /api/internal/worker), and the removal happens in that web commit.
  const add2 = await post("/api/table", { action: { type: "add", company: "Copperline Ledgerworks", website: "https://copperline-ledgerworks.example" } }, WRITER, 7);
  check("a member adds a plain company: answered", add2.status === 200, add2);
  check("the JSON file holds it", await until(() => (onDisk().companies ?? []).some((c) => c.name === "Copperline Ledgerworks"), 10_000, 200));
  const file = onDisk() as { companies?: { id: string; name: string }[]; ledger?: { memberId: string; delta: number; reason: string }[] };
  const coId = file.companies!.find((c) => c.name === "Copperline Ledgerworks")!.id;
  const credits = (f: typeof file) => (f.ledger ?? []).filter((l) => l.memberId === WRITER.id).reduce((n, l) => n + l.delta, 0);
  const before2 = credits(file);
  const op = await fetch(`${base}/api/internal/worker`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-merlin-worker": env.RN_WORKER_SECRET },
    body: JSON.stringify({ kind: "op", id: `about-${process.pid}`, name: "saveAbout", args: [[{ companyId: coId, s: "filled", text: "We provide fractional CMOs and interim executives to growing companies." }], null] }),
  });
  const opj = (await op.json().catch(() => null)) as { ok?: boolean } | null;
  check("the worker's About save is applied by the web process", op.status === 200 && opj?.ok === true, { status: op.status, opj });
  check("that commit removes the company, logged by count", await until(() => logged() === 2, 10_000, 100), s.log().slice(-600));
  const after2 = onDisk() as typeof file;
  check("the JSON file no longer holds it", !(after2.companies ?? []).some((c) => c.name === "Copperline Ledgerworks"));
  check("credits: what the member earned stays (as on load, only paid unlocks there are given back)", credits(after2) === before2, { before: before2, after: credits(after2) });
  check("the mirror catches up", await until(caughtUp, 30_000, 200));
  check("no company name, id or website in the log's removal and mirror lines", !/Brightwater|Quillworks|Copperline|exechq/.test(s.log().split("\n").filter((l) => /db mirror|Fractional firms/.test(l)).join("\n")));

  // The next start: nothing left for the load to remove, and Postgres already matching.
  await stop(s, "SIGTERM");
  s = await start();
  lines = (await startLine(s)).join("\n");
  check("restart after the runtime removals: no firm removed on load", !/Fractional firms removed on load/.test(s.log()), lines);
  check("restart after the runtime removals: Postgres already matches, no resync", /Postgres already matches/.test(lines) && !/full resync/.test(lines), lines);

  // Postgres ahead of the file (as a write that never reached the file would leave it): the start-up resync names the
  // collections and what it removed, by count.
  await until(caughtUp, 30_000, 200);
  await stop(s, "SIGTERM");
  const doc = JSON.stringify({ id: "c_stray_restart", name: "Stray Row", by: "m_x", at: "2026-12-21T00:00:00.000Z" });
  await pgc.query(`INSERT INTO companies (id, doc, hash, doc_md5) VALUES ('c_stray_restart', $1::jsonb, 'h', md5($1::jsonb::text))`, [doc]);
  const fact = JSON.stringify({ value: "https://stray.example", by: "m_x", at: "2026-12-21T00:00:00.000Z", status: "live" });
  await pgc.query(`INSERT INTO facts (id, doc, hash, doc_md5) VALUES ('c_stray_restart.website', $1::jsonb, 'h', md5($1::jsonb::text))`, [fact]);
  s = await start();
  lines = (await startLine(s)).join("\n");
  console.log(`  start-up lines: ${lines.replace(/\n/g, " | ")}`);
  const m = /full resync \(start\): (\d+) rows in memory, (\d+) in Postgres, (\d+) collection\(s\) to fix: (.*)/.exec(lines);
  const cm = m && /companies \(memory (\d+), Postgres (\d+)\)/.exec(m[4]);
  check("Postgres ahead: the start-up resync names the 2 collections, with counts", !!m && m[3] === "2" && !!cm && Number(cm[2]) - Number(cm[1]) === 1 && /values \(memory \d+, Postgres \d+\)/.test(m[4]), lines);
  const done = /full resync done: (\d+) rows written \(\d+ ms\): (.*)/.exec(lines);
  check("the done line says what it removed, per collection", !!done && done[2] === "companies 1 removed; values 1 removed", done?.[0]);
  check("no id in the mirror's lines", !/c_stray_restart|stray\.example/.test(s.log()));
  await until(caughtUp, 30_000, 200);
  await stop(s, "SIGTERM");
  s = await start();
  lines = (await startLine(s)).join("\n");
  check("and the restart after: Postgres already matches", /Postgres already matches/.test(lines), lines);
  await stop(s, "SIGTERM");
  await pgc.end();
}
