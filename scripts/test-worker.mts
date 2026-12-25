/**
 * Checks of the background worker (lib/worker, scripts/start.mjs): crawl and enrichment jobs run in a second process
 * while the web process stays the only one that writes the state.
 *
 *   npx tsx scripts/test-worker.mts      run everything (exits 1 on any failure)
 *   WORKER_PORT=4977                     the web port the HTTP checks use (the worker gets WORKER_PORT+1)
 *   WORKER_HTTP=0                        leave out the checks that start servers (they need `npm run build` first)
 *
 * Plain checks: the switch (RN_WORKER, RN_ROLE) and which process runs which job, the spend brakes at 70, 85, 95 and
 * 100 percent, the tiers' clocks and order. Scenarios in their own process on a made-up seed and a temporary data
 * folder: the tier scheduler picks companies by tier, the brakes read the month's runs, a run is recorded. Over HTTP,
 * on a made-up seed: web and worker started together by scripts/start.mjs; the worker runs the About job and the web
 * process has its result within the bound; members' writes and the worker's results sent at the same time all land;
 * a call left in the worker's outbox is sent at the next start; with the switch off the web process runs the job
 * itself and the worker route is not there. Nothing from the real seed is read or printed.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const THIS = fileURLToPath(import.meta.url);
const ROOT = path.dirname(path.dirname(THIS));
const DAY = 86_400_000;

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${(typeof detail === "string" ? detail : JSON.stringify(detail) ?? "undefined").slice(0, 800)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- a made-up seed ---------- */

const ID_SECRET = "worker-test-ids";
const SEED = {
  builtAt: new Date(Date.now() - 3 * DAY).toISOString(),
  members: [
    { id: "m1", name: "Ada Admin", email: "ada@example.com", title: "Founder", token: "tok-ada" },
    { id: "m2", name: "Sal Sales", email: "sal@example.com", title: "Fractional VP Sales", token: "tok-sal" },
    { id: "m3", name: "Mo Marketer", email: "mo@example.com", title: "Fractional CMO", token: "tok-mo" },
    { id: "m4", name: "Fin Finance", email: "fin@example.com", title: "Fractional CFO", token: "tok-fin" },
  ],
  companies: [
    { id: "c_seat", fields: { name: "Seat Co", website: "seat.invalid" } },
    { id: "c_follow", fields: { name: "Follow Co", website: "follow.invalid" } },
    { id: "c_rest", fields: { name: "Rest Co", website: "rest.invalid" } },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `c_fill${i}`, fields: { name: `Fillco ${i}`, website: `fill${i}.invalid` } })),
  ],
  engagements: [{ id: "e_seat_1", companyId: "c_seat", fields: { source: "Published engagement", function: "Sales", status: "Ended" } }],
  contacts: [],
};
const pubId = (id: string) => `${id[0]}_${createHmac("sha256", ID_SECRET).update(id).digest("base64url").slice(0, 12)}`;

const scratch = mkdtempSync(path.join(tmpdir(), "rn-worker-"));
const seedPath = path.join(scratch, "seed.json");
writeFileSync(seedPath, JSON.stringify(SEED));

const BASE_ENV: Record<string, string> = { RN_ADMIN_EMAILS: "ada@example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_ID_SECRET: ID_SECRET, RN_STARTER_CREDITS: "25" };
const UNSET = [
  "RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_INTEL_SEED_B64", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN",
  "RN_WORKER", "RN_WORKER_SECRET", "RN_ROLE", "RN_TIERS", "RN_ABOUT", "RN_LEADERS", "RN_WEBSITES", "RN_FUNDING", "RN_OWNSITES", "RN_OWN_SITES",
  "RN_SPEND_BUDGET_USD", "RN_SPEND_BASE_USD", "RN_FIRECRAWL_USD_PER_CREDIT", "FIRECRAWL_API_KEY", "RN_BACKUP_S3_ENDPOINT", "PORT", "RN_WORKER_PORT",
];
const cleanEnv = (extra: Record<string, string>) => {
  const env: Record<string, string | undefined> = { ...process.env, ...BASE_ENV, ...extra };
  for (const k of UNSET) if (!(k in extra)) delete env[k];
  return env as NodeJS.ProcessEnv;
};

/* =====================================================================================
 * Scenarios: one process each (`--child <name>`), RN_DATA_DIR and the seed set by the parent.
 * ===================================================================================== */

const CHILDREN: Record<string, () => Promise<void>> = {
  /** The tier scheduler: followed first, a known buyer before the rest, a fixed order with tiers off. */
  async tiers() {
    const t = await import("../lib/table");
    const r = await t.perform("tok-sal", { type: "follow", companyId: pubId("c_follow"), on: true });
    check("a member follows a company", /Following/.test(r.message ?? ""), r);
    process.env.RN_TIERS = "1";
    const on = await t.aboutTargets();
    const tierOf = (id: string) => on.find((x) => x.companyId === id)?.tier;
    eq("tiers on: a followed company is tier 1", tierOf("c_follow"), 1);
    eq("tiers on: a known fractional buyer (a seat on file) is tier 3", tierOf("c_seat"), 3);
    eq("tiers on: a company with nothing on it is tier 5", tierOf("c_rest"), 5);
    eq("tiers on: tier 1 is read first", on[0]?.companyId, "c_follow");
    check("tiers on: the list runs in tier order", on.every((x, i) => i === 0 || (on[i - 1].tier ?? 5) <= (x.tier ?? 5)), on.map((x) => x.tier));
    const lt = await t.leadersTargets();
    eq("tiers on: the leadership job reads the same tiers", lt.find((x) => x.companyId === "c_follow")?.tier, 1);
    delete process.env.RN_TIERS;
    const off = await t.aboutTargets();
    check("tiers off: no tier on any target", off.every((x) => x.tier === undefined), off.slice(0, 3));
    eq("tiers off: the same companies are due", off.map((x) => x.companyId).sort(), on.map((x) => x.companyId).sort());
  },

  /** The brakes read the month's runs: each threshold changes which paid calls may go. */
  async brakes() {
    process.env.RN_SPEND_BUDGET_USD = "10";
    const { saveJobRun, paidOk, dataOps } = await import("../lib/worker/runs");
    const { loadState } = await import("../lib/table");
    const at = new Date().toISOString();
    const run = (id: string, usd: number) => saveJobRun({ id, job: "starter", where: "web", startedAt: at, endedAt: at, done: 1, failed: 0, pages: 0, paidCalls: 1, paidCredits: usd * 1000, paidUsd: usd });
    const allowed = async () => [await paidOk("core"), await paidOk("discretionary"), await paidOk("low")];
    eq("no spend: every paid call may go", await allowed(), [true, true, true]);
    const warns: string[] = [];
    const warn = console.warn;
    console.warn = (...a: unknown[]) => void (/^SPEND/.test(String(a[0])) && warns.push(a.join(" ")));
    await run("r1", 6.5);
    eq("65%: no flag yet", warns.length, 0);
    await run("r2", 0.5);
    eq("70%: flagged once, nothing held back", [warns.length, ...(await allowed())], [1, true, true, true]);
    await run("r3", 0.25);
    eq("the flag is raised once a month", warns.length, 1);
    console.warn = warn;
    await run("r4", 1.25);
    eq("85%: low-priority paid calls stop", await allowed(), [true, true, false]);
    await run("r5", 1.0);
    eq("95%: discretionary paid calls stop too", await allowed(), [true, false, false]);
    await run("r6", 0.5);
    eq("100%: every paid call stops", await allowed(), [false, false, false]);
    await run("r6", 0.5);
    const s = await loadState();
    const month = at.slice(0, 7);
    eq("a run saved twice is counted once", Object.keys(s.spend?.months[month]?.runs ?? {}).length, 6);
    const ops = await dataOps(10);
    eq("Data operations: the newest run first, the month's spend", [ops.runs[0]?.id, ops.spend.paidUsd, ops.spend.level], ["r6", 10, "stop"]);
    process.env.RN_SPEND_BASE_USD = "9";
    process.env.RN_SPEND_BUDGET_USD = "100";
    eq("the fixed monthly costs count toward the budget (RN_SPEND_BASE_USD)", (await dataOps(1)).spend.usedUsd, 19);
  },

  /** One recorded run: start, end, items, pages and paid calls; a dry run records nothing. */
  async record() {
    const { recordedRun, dataOps } = await import("../lib/worker/runs");
    const { notePage, notePaid } = await import("../lib/worker/meter");
    const out = await recordedRun("about", async () => {
      notePage();
      notePage();
      notePaid(3, 0.003);
      return 7;
    }, (n) => ({ done: n, failed: 1 }));
    eq("the run's own answer comes back", out, 7);
    const r = (await dataOps(5)).runs[0];
    eq("the record: job, process, items, pages, paid calls", r && [r.job, r.where, r.done, r.failed, r.pages, r.paidCalls, r.paidCredits, !!r.endedAt], ["about", "web", 7, 1, 2, 1, 3, true]);
    await recordedRun("websites", async () => notePage(), () => ({ done: 1, failed: 0 }), undefined, { keep: false });
    eq("a dry run is not recorded", (await dataOps(5)).runs.length, 1);
  },
};

const childAt = args();
function args() {
  const i = process.argv.indexOf("--child");
  return i >= 0 ? process.argv[i + 1] : null;
}
if (childAt) {
  const run = CHILDREN[childAt];
  if (!run) throw new Error(`no scenario ${childAt}`);
  await run().catch((e) => check(`${childAt}: ran to the end`, false, e instanceof Error ? e.stack : String(e)));
  console.log(`__COUNTS__ ${passed} ${failed}`);
  process.exit(failed ? 1 : 0);
}

function child(name: string, extra: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(scratch, `c-${name}-`));
  const run = spawnSync(process.execPath, [...process.execArgv, THIS, "--child", name], {
    encoding: "utf8",
    timeout: 120_000,
    env: cleanEnv({ RN_DATA_DIR: dir, RN_INTEL_SEED: seedPath, ...extra }),
  });
  const out = `${run.stdout ?? ""}`;
  for (const line of out.split("\n")) if (/^(PASS|FAIL| {6}got)/.test(line)) console.log(line);
  const m = out.match(/__COUNTS__ (\d+) (\d+)/);
  if (!m) check(`${name}: the scenario finished`, false, `${out.slice(-600)}\n${(run.stderr ?? "").slice(-800)}`);
  else {
    passed += Number(m[1]);
    failed += Number(m[2]);
  }
}

/* =====================================================================================
 * Plain checks
 * ===================================================================================== */

console.log("\nThe switch");
{
  const { workerOn, jobHere, inWorker, WORKER_JOBS } = await import("../lib/worker/role");
  const KEY = "k".repeat(24);
  eq("off by default", workerOn({}), false);
  eq("RN_WORKER=1 without a key is off (plain `node server.js`)", workerOn({ RN_WORKER: "1" }), false);
  eq("RN_WORKER=1 with a short key is off", workerOn({ RN_WORKER: "1", RN_WORKER_SECRET: "short" }), false);
  eq("RN_WORKER=1 with the key start.mjs makes is on", workerOn({ RN_WORKER: "1", RN_WORKER_SECRET: KEY }), true);
  const every = [...WORKER_JOBS, "scan", "radar", "digest", "weekly"];
  eq("switch off: the web process runs every job, as before", every.filter((j) => !jobHere(j, {})), []);
  eq("switch on: the web process keeps scan, radar and the light jobs", every.filter((j) => jobHere(j, { RN_WORKER: "1", RN_WORKER_SECRET: KEY, RN_ROLE: "web" })), ["scan", "radar", "digest", "weekly"]);
  eq("switch on: the worker runs the crawl and enrichment jobs only", every.filter((j) => jobHere(j, { RN_WORKER: "1", RN_WORKER_SECRET: KEY, RN_ROLE: "worker" })), [...WORKER_JOBS]);
  eq("RN_ROLE=worker is the worker", [inWorker({ RN_ROLE: "worker" }), inWorker({ RN_ROLE: "web" }), inWorker({})], [true, false, false]);

  const { viaWeb } = await import("../lib/worker/remote");
  let called = 0;
  const f = viaWeb("test", async (n: number) => (called++, n * 2));
  eq("outside the worker a write is the function itself", [await f(4), called], [8, 1]);
}

console.log("\nThe worker is down");
{
  const { createServer } = await import("node:http");
  const { startJob, waiting } = await import("../lib/worker/dispatch");
  const got: { job?: string; opts?: { companyIds?: string[]; limit?: number } }[] = [];
  const srv = createServer((req, res) => {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => (got.push(JSON.parse(b)), res.setHeader("content-type", "application/json"), res.end('{"ok":true}')));
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const port = (srv.address() as { port: number }).port;
  await new Promise((r) => srv.close(r));
  const had = ["RN_WORKER", "RN_WORKER_SECRET", "RN_WORKER_URL", "RN_ROLE", "RN_WORKER_ASK_MS"].map((k) => [k, process.env[k]] as const);
  Object.assign(process.env, { RN_WORKER: "1", RN_WORKER_SECRET: "k".repeat(24), RN_WORKER_URL: `http://127.0.0.1:${port}`, RN_ROLE: "web", RN_WORKER_ASK_MS: "100" });
  const asked = [await startJob("about", { companyIds: ["c_one", "c_two"], wait: true }), await startJob("about", { companyIds: ["c_two", "c_three"], wait: true }), await startJob("about", { limit: 5, wait: true })];
  eq("a read of websites nobody waits for is kept for the worker, never run in the web process", asked, [1, 2, 3].map(() => ({ ok: true, where: "worker" })));
  eq("an admin's Run now still says the worker isn't answering, and keeps nothing", [(await startJob("about")).ok, waiting()], [false, 2]);
  await new Promise<void>((r) => srv.listen(port, "127.0.0.1", r));
  for (let i = 0; i < 100 && waiting(); i++) await sleep(50);
  await sleep(300);
  eq("  the worker gets each once it is back, a company once", got.map((x) => [x.job, x.opts]), [["about", { companyIds: ["c_one", "c_two", "c_three"] }], ["about", { limit: 5 }]]);
  srv.closeAllConnections();
  await new Promise((r) => srv.close(r));
  for (const [k, v] of had) if (v === undefined) delete process.env[k]; else process.env[k] = v;
}

console.log("\nSpend brakes");
{
  const { brakeOf, paidAllowed, priorityOfTier, spendConfig, usdOfCredits } = await import("../lib/worker/spend");
  const cfg = spendConfig({});
  eq("default budget: $75 a month, nothing fixed, $0.001 a Firecrawl credit", cfg, { budgetUsd: 75, baseUsd: 0, usdPerCredit: 0.001 });
  eq("the budget is set from the environment", spendConfig({ RN_SPEND_BUDGET_USD: "120", RN_SPEND_BASE_USD: "20" }).budgetUsd, 120);
  eq("a nonsense budget keeps the default", spendConfig({ RN_SPEND_BUDGET_USD: "lots" }).budgetUsd, 75);
  const at = (pct: number) => brakeOf((pct / 100) * 100, { budgetUsd: 100, baseUsd: 0, usdPerCredit: 0.001 }).level;
  eq("levels at 0, 69, 70, 84, 85, 94, 95, 99, 100, 150 percent", [0, 69, 70, 84, 85, 94, 95, 99, 100, 150].map(at), ["ok", "ok", "flag", "flag", "low", "low", "discretionary", "discretionary", "stop", "stop"]);
  eq("fixed costs count toward the share", brakeOf(10, { budgetUsd: 100, baseUsd: 60, usdPerCredit: 0.001 }).level, "flag");
  const grid = (["ok", "flag", "low", "discretionary", "stop"] as const).map((l) => (["core", "discretionary", "low"] as const).map((p) => paidAllowed(p, l)));
  eq("what may go at each level (core, discretionary, low)", grid, [[true, true, true], [true, true, true], [true, true, false], [true, false, false], [false, false, false]]);
  eq("tiers to priorities", [1, 2, 3, 4, 5].map(priorityOfTier), ["core", "discretionary", "discretionary", "low", "low"]);
  eq("credits to dollars", usdOfCredits(500, {}), 0.5);
}

console.log("\nTiers");
{
  const { FIELD_DAYS, refreshDays, byTier, tiersOn } = await import("../lib/worker/tiers");
  eq("tiers are off unless RN_TIERS=1", [tiersOn({}), tiersOn({ RN_TIERS: "1" })], [false, true]);
  eq("leadership clocks: daily, 5, 14, 45, 90 days", [1, 2, 3, 4, 5].map((t) => FIELD_DAYS.leaders[t as 1]), [1, 5, 14, 45, 90]);
  eq("each field has its own clock (About)", [1, 2, 3, 4, 5].map((t) => refreshDays("about", t as 1, true)), [7, 7, 14, 45, 90]);
  check("a company not found is tried again no sooner than 3 days and no later than 30", [1, 2, 3, 4, 5].every((t) => { const d = refreshDays("leaders", t as 1, false); return d >= 3 && d <= 30; }));
  eq("byTier keeps the order within a tier", byTier([{ id: "a", t: 3 }, { id: "b", t: 1 }, { id: "c", t: 3 }, { id: "d", t: 1 }], (x) => x.t as 1).map((x) => x.id), ["b", "d", "a", "c"]);
}

console.log("\nScenarios (their own process each)");
child("tiers");
child("brakes");
child("record");

/* =====================================================================================
 * Over HTTP: web and worker together, then the web process alone
 * ===================================================================================== */

const PORT = Number(process.env.WORKER_PORT || 4977);
const WPORT = PORT + 1;
const BASE = `http://127.0.0.1:${PORT}`;
const SECRET = "test-worker-key-0123456789abcdef";

if (process.env.WORKER_HTTP === "0") {
  console.log("\nHTTP checks left out (WORKER_HTTP=0)");
} else if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  check("HTTP checks need a build (`npm run build`)", false, "no .next/BUILD_ID");
} else {
  await http();
}

async function http() {
  let proc: ChildProcess | null = null;
  let log = "";
  const start = async (dataDir: string, withWorker: boolean, extra: Record<string, string> = {}) => {
    log = "";
    const env = cleanEnv({
      RN_DATA_DIR: dataDir,
      RN_INTEL_SEED: seedPath,
      RN_ABOUT: "1",
      RN_CRON_SECRET: "qa-cron",
      PORT: String(PORT),
      ...(withWorker
        ? { RN_WORKER: "1", RN_WORKER_SECRET: SECRET, RN_WORKER_PORT: String(WPORT), RN_SERVER_CMD: `${process.execPath} node_modules/next/dist/bin/next start`, RN_WORKER_FIRST_MS: "1500", RN_WORKER_TICK_MS: "4000", RN_WORKER_RELOAD_MS: "500", RN_WORKER_NODE_OPTIONS: "--max-old-space-size=512" }
        : {}),
      ...extra,
    });
    const argv = withWorker ? [path.join(ROOT, "scripts", "start.mjs")] : [path.join(ROOT, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT)];
    proc = spawn(process.execPath, argv, { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    proc.stdout?.on("data", (b) => (log += b));
    proc.stderr?.on("data", (b) => (log += b));
    for (let i = 0; i < 200; i++) {
      if (await fetch(`${BASE}/api/health`).then((r) => r.status, () => 0)) return true;
      if (proc.exitCode !== null) break;
      await sleep(150);
    }
    return false;
  };
  const stop = async () => {
    const p = proc;
    proc = null;
    if (!p || p.exitCode !== null) return;
    await new Promise<void>((done) => {
      p.once("exit", () => done());
      p.kill("SIGTERM");
      setTimeout(() => p.kill("SIGKILL"), 30_000);
    });
  };
  process.on("exit", () => proc?.kill("SIGKILL"));

  let ipN = 0;
  const ip = () => `10.88.${Math.floor(++ipN / 250)}.${(ipN % 250) + 1}`;
  const act = async (token: string, action: Record<string, unknown>) => {
    const r = await fetch(`${BASE}/api/table`, { method: "POST", headers: { cookie: `rn_table=${token}`, "x-forwarded-for": ip(), "content-type": "application/json" }, body: JSON.stringify({ action }) });
    return { status: r.status, json: (await r.json().catch(() => null)) as { message?: string; error?: string } | null };
  };
  const dataOps = async () => {
    const r = await fetch(`${BASE}/api/admin/data-ops?limit=400`, { headers: { cookie: "rn_table=tok-ada", "x-forwarded-for": ip() } });
    return { status: r.status, json: (await r.json().catch(() => null)) as { runs: { id: string; job: string; where: string; endedAt: string | null; done: number }[]; worker: { alive: boolean } } | null };
  };
  const op = (id: string, name: string, args: unknown[], key = SECRET, url = `${BASE}/api/internal/worker`) =>
    fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-merlin-worker": key }, body: JSON.stringify({ kind: "op", id, name, args }) }).then(async (r) => ({ status: r.status, json: (await r.json().catch(() => null)) as { ok?: boolean } | null }), () => ({ status: 0, json: null }));
  const runRec = (id: string) => ({ id, job: "hammer", where: "worker", startedAt: new Date().toISOString(), endedAt: new Date().toISOString(), done: 1, failed: 0, pages: 0, paidCalls: 0, paidCredits: 0, paidUsd: 0 });
  const onDisk = (dir: string) => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));

  /* ---------- web and worker together ---------- */
  console.log("\nWeb and worker together (scripts/start.mjs)");
  const dirOn = mkdtempSync(path.join(scratch, "on-"));
  // A call the worker left in its outbox last time: sent at this start.
  mkdirSync(path.join(dirOn, "worker-outbox"), { recursive: true });
  writeFileSync(path.join(dirOn, "worker-outbox", "0000-left.json"), JSON.stringify({ kind: "op", id: "left-over-1", name: "saveJobRun", args: [runRec("left-over-run")] }));
  const up = await start(dirOn, true);
  check("both start", up, log.slice(-1500));
  if (up) {
    // The worker's heartbeat reaches the web process.
    let alive = false;
    for (let i = 0; i < 60 && !alive; i++) {
      alive = !!(await dataOps()).json?.worker?.alive;
      if (!alive) await sleep(500);
    }
    check("the web process hears the worker's heartbeat", alive, log.slice(-1500));
    eq("Data operations is for admins only", (await fetch(`${BASE}/api/admin/data-ops`, { headers: { cookie: "rn_table=tok-sal", "x-forwarded-for": ip() } })).status, 403);

    // The worker route: refused without the key, refused with the wrong one.
    eq("the worker route refuses a call without the key", (await op("x1", "saveJobRun", [runRec("nokey")], "")).status, 404);
    eq("the worker route refuses a call with the wrong key", (await op("x2", "saveJobRun", [runRec("badkey")], "wrong-key-0123456789abcdef")).status, 404);
    eq("the worker's own port refuses an op meant for the web process", (await op("x3", "saveJobRun", [runRec("wrongway")], SECRET, `http://127.0.0.1:${WPORT}/api/internal/worker`)).status === 200 ? "taken" : "refused", "refused");

    // Started by an admin in the web process, run by the worker, seen by the web process within the bound.
    const t0 = Date.now();
    const started = await act("tok-ada", { type: "aboutNow" });
    check("an admin starts the About job from the web process", started.status === 200 && /Started|Already running/.test(started.json?.message ?? ""), started);
    let run: { job: string; where: string; endedAt: string | null } | undefined;
    for (let i = 0; i < 90 && !run; i++) {
      run = (await dataOps()).json?.runs.find((r) => r.job === "about" && r.endedAt);
      if (!run) await sleep(700);
    }
    const tookMs = Date.now() - t0;
    eq("the worker ran it", run?.where, "worker");
    check(`the web process has the result within the bound (60 s; took ${Math.round(tookMs / 1000)} s)`, !!run && tookMs < 60_000, log.slice(-2000));

    // Hammer: members write while the worker's results arrive, all at once, some sent twice.
    const members = ["tok-sal", "tok-mo", "tok-fin"];
    const ids = SEED.companies.filter((c) => c.id.startsWith("c_fill")).map((c) => c.id);
    const writes: Promise<{ token: string; id: string; ok: boolean }>[] = [];
    const sends: Promise<{ id: string; ok: boolean }>[] = [];
    for (let i = 0; i < ids.length; i++) {
      for (const token of members) writes.push(act(token, { type: "follow", companyId: pubId(ids[i]), on: true }).then((r) => ({ token, id: ids[i], ok: r.status === 200 })));
      for (let k = 0; k < 4; k++) {
        const id = `hammer-${i}-${k}`;
        sends.push(op(`op-${id}`, "saveJobRun", [runRec(id)]).then((r) => ({ id, ok: r.status === 200 && r.json?.ok === true })));
        if (k === 0) sends.push(op(`op-${id}`, "saveJobRun", [runRec(id)]).then((r) => ({ id, ok: r.status === 200 && r.json?.ok === true })));
      }
    }
    const [w, s] = await Promise.all([Promise.all(writes), Promise.all(sends)]);
    const wOk = w.filter((x) => x.ok);
    const sOk = new Set(s.filter((x) => x.ok).map((x) => x.id));
    check(`members' writes were taken (${wOk.length} of ${w.length})`, wOk.length >= w.length * 0.9, w.filter((x) => !x.ok).length);
    check(`the worker's results were taken (${sOk.size} of ${ids.length * 4})`, sOk.size === ids.length * 4, s.filter((x) => !x.ok).length);

    // Every result the web process answered for is already on the disk (it answers only once it is saved).
    const disk = onDisk(dirOn);
    const runIds = new Set((disk.jobRuns ?? []).map((r: { id: string }) => r.id));
    eq("every result the web process answered for is on the disk when it answers", [...sOk].filter((id) => !runIds.has(id)), []);
    check("a result sent twice is kept once", (disk.jobRuns ?? []).filter((r: { id: string }) => r.id === "hammer-0-0").length === 1);
    check("the call left in the outbox was sent at the start, and the outbox is empty", runIds.has("left-over-run") && readdirSync(path.join(dirOn, "worker-outbox")).filter((f) => f.endsWith(".json")).length === 0, readdirSync(path.join(dirOn, "worker-outbox")));
    check("refused calls wrote nothing", !runIds.has("nokey") && !runIds.has("badkey") && !runIds.has("wrongway"));
    check("the About result is on the disk (the run and every company it tried)", !!disk.about?.lastRun?.endedAt && disk.about.lastRun.total > 0 && Object.keys(disk.about?.companies ?? {}).length === disk.about.lastRun.total, { lastRun: disk.about?.lastRun, keys: Object.keys(disk.about?.companies ?? {}).slice(0, 5), log: log.slice(-1500) });

    await stop();
    const after = onDisk(dirOn);
    const lost = wOk.filter((x) => !(after.follows?.[SEED.members.find((m) => m.token === x.token)!.id] ?? []).includes(x.id));
    eq("after a stop: no member write is lost", lost.length, 0);
    const kept = new Set((after.jobRuns ?? []).map((r: { id: string }) => r.id));
    eq("after a stop: no worker result is lost", [...sOk].filter((id) => !kept.has(id)), []);
    check("the worker never wrote the state itself (no worker temp file left)", !readdirSync(dirOn).some((f) => f.includes("worker") && f !== "worker-outbox"), readdirSync(dirOn));
  }
  await stop();

  /* ---------- the web process alone (the switch off) ---------- */
  console.log("\nThe switch off (the web process alone, as before)");
  const dirOff = mkdtempSync(path.join(scratch, "off-"));
  const upOff = await start(dirOff, false, { RN_WORKER_SECRET: SECRET });
  check("the web process starts alone", upOff, log.slice(-1500));
  if (upOff) {
    eq("RN_WORKER off: the worker route is not there, even with the key", (await op("y1", "saveJobRun", [runRec("off-op")])).status, 404);
    const started = await act("tok-ada", { type: "aboutNow" });
    check("an admin starts the About job", started.status === 200 && /Started/.test(started.json?.message ?? ""), started);
    let run: { job: string; where: string; endedAt: string | null } | undefined;
    for (let i = 0; i < 90 && !run; i++) {
      run = (await dataOps()).json?.runs.find((r) => r.job === "about" && r.endedAt);
      if (!run) await sleep(700);
    }
    eq("the web process runs it itself", run?.where, "web");
    check("no worker is expected", (await dataOps()).json?.worker?.alive !== true);
    const follow = await act("tok-sal", { type: "follow", companyId: pubId("c_fill1"), on: true });
    eq("members' writes work as before", follow.status, 200);
  }
  await stop();
}

rmSync(scratch, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "passed"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
