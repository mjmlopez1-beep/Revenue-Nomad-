/**
 * Limits, agents' daily spend, plan moves and Undo across processes (RN_DB_CLAIMS; lib/db/limits.ts, lib/rateLimit.ts, lib/mcp/log.ts,
 * lib/billing/server.ts, lib/db/README.md "Claims").
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npx tsx scripts/test-db-limits.mts
 *
 * Two child processes, each on its own copy of one data folder, stand for two web instances.
 *  1. Off: no connection; each process counts for itself, as before.
 *  2. Limits: a strict one (sign-in) lets exactly its number through across both at once; a quick one stops within a moment of it;
 *     the window ends for both; no key, address or token is stored.
 *  3. Postgres away: never no limit. Each process keeps to its share, and nobody waits; back: counted together again.
 *  4. Agents' spend: two processes at once never pass the member's daily limit, with Postgres and without; what was not spent goes back.
 *  5. A plan move: one at a time across both; Postgres away, it waits.
 *  6. Undo: works at the other process, once.
 * Everyone is made up. Without RN_TEST_DATABASE_URL it skips, except in CI (CI=true), where it fails.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import net, { type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const TOKEN = "tok-limits-jordan-01";
type Any = Record<string, any>;

if (process.env.LIMITS_CHILD) {
  const t = await import("../lib/table.ts");
  const R = await import("../lib/rateLimit.ts");
  const L = await import("../lib/mcp/log.ts");
  const B = await import("../lib/billing/server.ts");
  const G = await import("../lib/usageGuard.ts");
  const said = (p: Promise<any>) => p.then((r) => ({ ok: true, ...r }), (e: Error) => ({ ok: false, message: e.message }));
  const run: Record<string, (a: any) => Promise<unknown>> = {
    /** How many of n got through. */
    now: async ({ key, max, n, ms = 60_000 }) => (await Promise.all(Array.from({ length: n }, () => R.limitedNow(key, max, ms)))).filter((x) => !x).length,
    quick: async ({ key, max, n, every = 0, ms = 60_000 }) => {
      let ok = 0;
      for (let i = 0; i < n; i++) {
        if (!R.limited(key, max, ms)) ok++;
        if (every) await new Promise((r) => setTimeout(r, every));
      }
      return ok;
    },
    reads: async ({ n }) => Array.from({ length: n }, () => G.memberRead("mem_jordan", "table")).filter((x) => x === null).length,
    limit: async ({ to }) => L.setPrefs("mem_jordan", { limit: to }),
    /** n agent calls at once, each spending `cost` (or refusing after its hold with `waste`): how many got through. */
    spend: async ({ n, cost, waste }) => {
      let ok = 0;
      await Promise.all(Array.from({ length: n }, () => L.agentCall({ memberId: "mem_jordan", page: "http://x/?p=agent" }, "unlock", { confirm: true }, async () => {
        const g = L.spendGate()!;
        const no = await g.before(cost);
        if (no) return { content: [{ type: "text", text: no }], isError: true };
        await new Promise((r) => setTimeout(r, 20));
        g.after(waste ? 0 : cost);
        ok++;
        return { content: [] };
      })));
      await L.flushAgentLog();
      return ok;
    },
    tier: async ({ to }) => said(B.billingAction(TOKEN, "tier", { tier: to }) as never),
    unlock: async () => said(t.perform(TOKEN, { type: "unlock", entity: "company", id: t.tableInternals.pubId("c_two"), field: "identity" } as never, "http://x")),
    undo: async ({ at }) => said(t.perform(TOKEN, { type: "undoUnlock", at } as never, "http://x")),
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
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 600)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
if (!ADMIN_URL) {
  console.log(process.env.CI ? "FAIL RN_TEST_DATABASE_URL is not set: CI runs this suite against its postgres service (.github/workflows/ci.yml)" : "skipped: set RN_TEST_DATABASE_URL to a Postgres role that may create databases");
  process.exit(process.env.CI ? 1 : 0);
}
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const DB = `rn_limits_${process.pid}`;
await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
await admin.query(`CREATE DATABASE ${DB}`);
const target = new URL(ADMIN_URL);
let accepted = 0;
let up = true;
const socks = new Set<net.Socket>();
const proxy = net.createServer((c) => {
  accepted++;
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
const url = new URL(ADMIN_URL);
url.pathname = `/${DB}`;
const db = new pg.Client({ connectionString: url.toString() });
await db.connect();
url.hostname = "127.0.0.1";
url.port = String((proxy.address() as AddressInfo).port);
const away = (x: boolean) => {
  up = !x;
  if (x) for (const s of socks) s.destroy();
};
const posts: string[] = [];
const stripe = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  if (req.method === "POST") posts.push(raw), await sleep(400);
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ id: "sub_1", latest_invoice: "in_1", items: { data: [{ id: "si_1", price: { id: "price_m" } }] } }));
});
await new Promise<void>((r) => stripe.listen(0, "127.0.0.1", () => r()));

const DIR = mkdtempSync(path.join(tmpdir(), "rn-limits-"));
const base = path.join(DIR, "base");
mkdirSync(base);
const at = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
writeFileSync(path.join(base, "intel-seed.json"), JSON.stringify({ builtAt: at(-60), members: [{ id: "mem_jordan", name: "Jordan Avery", email: "jordan@example.com", title: "Fractional CRO", token: TOKEN }], companies: [{ id: "c_two", fields: { name: "Tidewater Robotics", website: "two.example", industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } }], engagements: [], contacts: [] }));
const state = { ledger: [], values: {}, unlocks: {}, seen: { mem_jordan: at(-1) }, profiles: { mem_jordan: { function: "Sales", onboarded: true } } };
writeFileSync(path.join(base, "intel.json"), JSON.stringify(state));
const paid = path.join(DIR, "paid");
cpSync(base, paid, { recursive: true });
writeFileSync(path.join(paid, "intel.json"), JSON.stringify({ ...state, billing: { members: { mem_jordan: { customerId: "cus_j", subscriptionId: "sub_1", subStatus: "active", tier: "pro", interval: "month", paidSince: at(-5), periodStart: at(-5), proUntil: at(25), invoiceId: "in_1" } }, events: [], payments: [], ended: [] } }));
const clean: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|STRIPE_)/.test(k)) clean[k] = v;
const BILL = { RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y", STRIPE_PRICE_CLOSE_MONTH: "price_cm", STRIPE_PRICE_CLOSE_YEAR: "price_cy", STRIPE_API_URL: `http://127.0.0.1:${(stripe.address() as AddressInfo).port}` };
let log = "";
const kids: ChildProcess[] = [];
process.on("exit", () => kids.forEach((k) => k.kill("SIGKILL")));
let seq = 0;
const copy = (from = base) => {
  const d = path.join(DIR, `v${++seq}`);
  cpSync(from, d, { recursive: true });
  return d;
};
function start(dir: string, claims = "all", extra: Record<string, string> = {}) {
  const c = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-db-limits.mts")], { cwd: ROOT, env: { ...clean, LIMITS_CHILD: "1", DATABASE_URL: url.toString(), RN_DATA_DIR: dir, RN_ID_SECRET: "x", RN_STARTER_CREDITS: "25", RN_FREE_COMPANY: "off", RN_SCAN_TEST: "1", RN_LOGO_LOOKUP: "off", RN_ULTRA: "on", RN_PROPOSALS: "on", ...(claims ? { RN_DB_CLAIMS: claims } : {}), ...extra }, stdio: ["pipe", "pipe", "pipe"] });
  kids.push(c);
  let buf = "";
  let n = 0;
  const wait = new Map<number, (x: any) => void>();
  c.stderr!.on("data", (d) => (log += d));
  c.on("close", () => wait.forEach((f) => f({ killed: true })));
  c.stdout!.on("data", (d) => {
    buf += d;
    for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) {
      const l = buf.slice(0, i);
      if (!l.startsWith("OUT ")) continue;
      const r = JSON.parse(l.slice(4));
      wait.get(r.i)?.(r.err ? { err: r.err } : r.v);
      wait.delete(r.i);
    }
  });
  const ask = (cmd: string, arg?: unknown): Promise<any> => new Promise((r) => (wait.set(++n, r), c.stdin!.write(`${JSON.stringify({ i: n, cmd, arg })}\n`)));
  return { ask, stop: async () => (await ask("saved"), c.kill("SIGKILL"), await sleep(50)) };
}
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

try {
  console.log("1. Off");
  let a = start(copy(), "");
  const own = [await a.ask("now", { key: "k", max: 5, n: 9 }), await a.ask("quick", { key: "q", max: 5, n: 9 })];
  await a.ask("limit", { to: 10 });
  const sp = await a.ask("spend", { n: 8, cost: 3 });
  check("each process counts for itself; the agents' limit holds; no connection, no table", own.join() === "5,5" && sp === 3 && accepted === 0 && (await db.query("SELECT to_regclass('limits') AS t")).rows[0].t === null, { own, sp, accepted });
  await a.stop();

  console.log("\n2. Counted together");
  let d = copy();
  a = start(d, "");
  await a.ask("limit", { to: 10 });
  await a.stop();
  a = start(copy(d));
  let b = start(copy(d));
  await Promise.all([a.ask("now", { key: "warm", max: 9, n: 1 }), b.ask("now", { key: "warm", max: 9, n: 1 })]);
  // 40 tries at once at each: the 30 allowed are allowed once between them.
  const strict = await Promise.all([a.ask("now", { key: "signin:203.0.113.9", max: 30, n: 40 }), b.ask("now", { key: "signin:203.0.113.9", max: 30, n: 40 })]);
  check("a strict limit (sign-in): never more than its number, whichever process is asked", sum(strict) === 30 && !(await b.ask("now", { key: "signin:203.0.113.9", max: 30, n: 1 })), strict);
  const turns: number[] = [];
  for (let i = 0; i < 8; i++) turns.push(await (i % 2 ? a : b).ask("now", { key: "code:x", max: 5, n: 1 }));
  check("one try after another, alternating: exactly 5 of 8", sum(turns) === 5 && turns.slice(5).every((x) => x === 0), turns);
  const quick = await Promise.all([a.ask("quick", { key: "find", max: 30, n: 60, every: 20 }), b.ask("quick", { key: "find", max: 30, n: 60, every: 20 })]);
  check("a quick limit: stopped within about a quarter of a second of it, not at twice it", sum(quick) >= 30 && sum(quick) <= 58, quick);
  await a.ask("reads", { n: 200 });
  await b.ask("reads", { n: 90 });
  await sleep(600);
  // 290 so far; the next look at each hears of the other's.
  await Promise.all([a.ask("reads", { n: 1 }), b.ask("reads", { n: 1 })]);
  await sleep(600);
  const more = await b.ask("reads", { n: 200 });
  check("the scraping guard (300 reads a minute) counts both", more <= 20, more);
  await a.ask("now", { key: "short", max: 1, n: 1, ms: 1200 });
  const shut = await b.ask("now", { key: "short", max: 1, n: 1, ms: 1200 });
  await sleep(1400);
  check("the window ends for both", shut === 0 && (await b.ask("now", { key: "short", max: 1, n: 1, ms: 1200 })) === 1 && (await a.ask("now", { key: "short", max: 1, n: 1, ms: 1200 })) === 0);
  const rows = JSON.stringify((await db.query("SELECT * FROM limits")).rows);
  check("what is stored: a hash and a count, no address or member", rows.length > 50 && !/203\.0|signin|mem_/.test(rows));

  console.log("\n3. Postgres away");
  // How many share the limits is looked at every 5 seconds.
  await sleep(5100);
  await Promise.all([a.ask("now", { key: "warm", max: 9, n: 1 }), b.ask("now", { key: "warm", max: 9, n: 1 })]);
  away(true);
  const t0 = Date.now();
  const gone = await Promise.all([a.ask("now", { key: "g", max: 10, n: 30 }), b.ask("now", { key: "g", max: 10, n: 30 })]);
  const gone2 = await Promise.all([a.ask("quick", { key: "g2", max: 10, n: 30 }), b.ask("quick", { key: "g2", max: 10, n: 30 })]);
  check("never no limit: each keeps to its half, the limit holds between them, nobody waits", sum(gone) === 10 && sum(gone2) === 10 && Date.now() - t0 < 5000, { gone, gone2, ms: Date.now() - t0 });
  const fresh = start(copy(d));
  check("a process that never reached Postgres: half, not all and not none", (await fresh.ask("now", { key: "warm2", max: 1, n: 1 })) === 1 && (await fresh.ask("now", { key: "g3", max: 10, n: 30 })) === 5);
  await fresh.stop();
  away(false);
  await sleep(2100);
  await a.ask("now", { key: "g", max: 10, n: 1 });
  await b.ask("now", { key: "g", max: 10, n: 1 });
  check("back: what each counted meanwhile is added up", Number((await db.query("SELECT max(n) AS n FROM limits")).rows[0].n) >= 60 && (await a.ask("now", { key: "g", max: 65, n: 1 })) === 1 && (await b.ask("now", { key: "g", max: 60, n: 1 })) === 0);

  console.log("\n4. What agents may spend");
  // Just after an outage each process keeps to its share a little longer (below): past that first.
  await sleep(10_500);
  const waste = await a.ask("spend", { n: 1, cost: 9, waste: true });
  await sleep(100);
  const s1 = await Promise.all([a.ask("spend", { n: 5, cost: 3 }), b.ask("spend", { n: 5, cost: 3 })]);
  check("a call that spent nothing gave its hold back, then 10 calls at two processes: 3 of 3 credits, never past 10", waste === 1 && sum(s1) === 3, { waste, s1 });
  await a.stop();
  await b.stop();
  await db.query("DELETE FROM agent_spend");
  await db.query("DELETE FROM processes");
  await db.query("INSERT INTO processes (id, seen) VALUES ('another', now())");
  [a, b] = [start(copy(d)), start(copy(d))];
  await Promise.all([a.ask("now", { key: "w", max: 9, n: 1 }), b.ask("now", { key: "w", max: 9, n: 1 })]);
  away(true);
  const s2 = await Promise.all([a.ask("spend", { n: 9, cost: 2 }), b.ask("spend", { n: 9, cost: 2 })]);
  const s3 = await Promise.all([a.ask("spend", { n: 3, cost: 1 }), b.ask("spend", { n: 3, cost: 1 })]);
  check("Postgres away: both together stay within the limit, however often they ask", sum(s2) * 2 + sum(s3) <= 10 && sum(s2) > 0, { s2, s3 });
  away(false);
  await sleep(2100);
  // One asks before the other has said a word.
  const s4 = [await a.ask("spend", { n: 9, cost: 1 }), await b.ask("spend", { n: 9, cost: 1 })];
  const alone = sum(s2) * 2 + sum(s3);
  check("back, whoever asks first: what each spent alone counts for both", alone + sum(s4) <= 10, { s2, s3, s4 });
  await sleep(10_500);
  await a.ask("now", { key: "w", max: 99, n: 1 });
  const s5 = [await a.ask("spend", { n: 12, cost: 1 }), await b.ask("spend", { n: 12, cost: 1 })];
  check("a little later the rest of the day's limit opens again: 10 in all, not one more", alone + sum(s4) + sum(s5) === 10, { s2, s3, s4, s5 });
  await Promise.all([a.stop(), b.stop()]);

  console.log("\n5. Moving plans");
  d = copy(paid);
  [a, b] = [start(d, "all", BILL), start(copy(d), "all", BILL)];
  await Promise.all([a.ask("now", { key: "w", max: 9, n: 1 }), b.ask("now", { key: "w", max: 9, n: 1 })]);
  const moves = await Promise.all([a.ask("tier", { to: "close" }), b.ask("tier", { to: "close" })]);
  check("asked at two processes at once: one update at Stripe, the other told to wait", posts.length === 1 && moves.filter((m) => m.ok).length === 1 && moves.some((m) => /still changing your plan/.test(m.message)), { moves, posts: posts.length });
  // The one that moved: the other hears of it at its next start (step 5 of the README).
  const on = moves[0].ok ? a : b;
  away(true);
  const no = await on.ask("tier", { to: "pro" });
  check("Postgres away: the move waits, nothing is charged", !no.ok && /still changing/.test(no.message) && posts.length === 1, no);
  away(false);
  check("back: it goes", (await on.ask("tier", { to: "pro" })).ok && posts.length === 2);
  await Promise.all([a.stop(), b.stop()]);

  console.log("\n6. Undo");
  a = start((d = copy()));
  const u = await a.ask("unlock");
  await a.ask("saved");
  b = start(copy(d));
  const back = await b.ask("undo", { at: u.undo });
  const again = [await b.ask("undo", { at: u.undo }), await a.ask("undo", { at: u.undo })];
  check("an unlock at one process is undone at the other, once", u.ok && !!u.undo && back.ok && /credits are back/.test(back.message) && again.every((x) => !x.ok), { u: u.message, back, again });
  await Promise.all([a.stop(), b.stop()]);
  check("no token, address or member in the log", !/tok-limits|203\.0|mem_jordan/.test(log), log.slice(0, 300));
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? e.stack : String(e));
} finally {
  kids.forEach((k) => k.kill("SIGKILL"));
  away(true);
  proxy.close();
  stripe.close();
  await db.end().catch(() => {});
  await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) console.log(log.slice(-2500));
process.exit(failed ? 1 : 0);
