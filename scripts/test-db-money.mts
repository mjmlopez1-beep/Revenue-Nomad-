/**
 * Money given once, with the order of steps forced (RN_DB_CLAIMS=money; lib/db/claims.ts beginMoney, lib/db/README.md "Claims").
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npx tsx scripts/test-db-money.mts
 *
 * Two processes, X and Y, each on its own copy of one data folder: neither ever sees what the other gave, only Postgres can say.
 * X is stopped at a named step of giving credits, Y is asked for the same credits from beginning to end, then X goes on (or is
 * killed there). Nothing is left to load or luck. Three ways to the same credits: one Stripe event, a second event about the
 * same payment, a yearly plan's month.
 *  1. The orders CI met: X gives, then Y asks for the first time.
 *  2. Every step x every road, RN_MONEY_ROUNDS times (4; RN_MONEY_KILLS for 3), Y new to Postgres every other time: never twice, and never lost.
 *  3. X killed at every step: a live Y never takes the claim over, X's next start does, and the credits are there once.
 *  4. X slow for longer than a claim lasts, and Postgres gone before X can say it is done: still once. X's disk refusing the write: once.
 *  5. An older file put back: nothing is forgotten by itself and Stripe is told to send again; an admin's word with the right
 *     count, and the credits come back once.
 * Everyone is made up. Without RN_TEST_DATABASE_URL it skips, except in CI (CI=true), where it fails.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import net, { type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const WHSEC = "whsec_money_made_up";
const TOKEN = "tok-money-jordan-01";
type Any = Record<string, any>;
const STEPS = ["before the claim", "claimed, not committed", "claimed", "given, not said", "said"] as const;

if (process.env.MONEY_CHILD) {
  const t = await import("../lib/table.ts");
  const B = await import("../lib/billing/server.ts");
  const stripe = await import("../lib/billing/stripe.ts");
  const C = (await import("../lib/db/claims.ts")) as Any;
  let armed = "";
  let kill = false;
  let reached: (() => void) | null = null;
  let open: (() => void) | null = null;
  const stop = async (at: string) => {
    if (!at || armed !== at) return;
    armed = "";
    if (kill) process.kill(process.pid, "SIGKILL"), await new Promise(() => {});
    const wait = new Promise<void>((r) => (open = r));
    reached?.();
    reached = null;
    await wait;
  };
  const proto = pg.Client.prototype as Any;
  const q = proto.query;
  proto.query = function (this: Any, ...a: any[]) {
    const text = String(a[0]?.text ?? a[0]);
    const claims = /INSERT INTO money_keys/.test(text);
    if (claims) this.__m = true;
    const before = claims ? STEPS[0] : text === "COMMIT" && this.__m ? STEPS[1] : /SET status = 'done'/.test(text) ? STEPS[3] : "";
    const after = text === "COMMIT" && this.__m ? STEPS[2] : /SET status = 'done'/.test(text) ? STEPS[4] : "";
    if (text === "COMMIT") this.__m = false;
    if (!armed || (armed !== before && armed !== after)) return q.apply(this, a);
    // pool.query hands its callback on: its answer is held back the same way.
    const cb = typeof a[a.length - 1] === "function" ? a.pop() : null;
    const go = (async () => {
      await stop(before);
      const r = await q.apply(this, a);
      await stop(after);
      return r;
    })();
    if (!cb) return go;
    go.then((r) => cb(null, r), (e) => cb(e));
  };
  let at = Promise.resolve();
  const run: Record<string, (a: any) => Promise<unknown>> = {
    hook: async (ev) => {
      const raw = JSON.stringify(ev);
      return B.handleWebhook(raw, stripe.signFor(raw, WHSEC, Math.floor(Date.now() / 1000)));
    },
    plan: async ({ invoice }) => {
      const iso = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
      return t.tableInternals.mutate((d: Any) => void Object.assign(d.billing.members.mem_jordan, { invoiceId: invoice, periodStart: iso(-70), proUntil: iso(290), interval: "year", tier: "pro", paidSince: iso(-70), subscriptionId: "sub_2" }));
    },
    visit: async () => t.billingVisit(TOKEN),
    credits: async ({ like }) => ((await t.loadState()) as Any).ledger.filter((l: Any) => l.ref?.includes(like)).length,
    arm: async ({ step, die }) => ((armed = step), (kill = !!die), (at = new Promise((r) => (reached = r))), true),
    reached: async () => at.then(() => true),
    open: async () => (open?.(), (open = null), true),
    /** As if it had only now started to talk to Postgres. */
    fresh: async () => C.forgetClaims(),
    behind: async () => C.moneyBehind(B.moneyInState),
    forget: async ({ keys }) => C.forgetMoney(keys, B.moneyInState).then((n: number) => n, (e: Error) => `refused: ${e.message}`),
    /** The file cannot be written while this folder stands where its next copy goes. */
    noDisk: async ({ on }) => {
      const { mkdirSync, rmSync } = await import("node:fs");
      const f = `${process.env.RN_DATA_DIR}/intel.json.tmp`;
      rmSync(f, { recursive: true, force: true });
      if (on) mkdirSync(f);
      return true;
    },
    saved: async () => t.saved(),
  };
  const { createInterface } = await import("node:readline");
  createInterface({ input: process.stdin }).on("line", (l) => {
    const { i, cmd, arg } = JSON.parse(l);
    if (process.env.MONEY_TRACE) process.stderr.write(`TRACE ${process.pid} ${cmd} ${JSON.stringify(arg ?? "").slice(0, 60)}\n`);
    run[cmd](arg ?? {}).then((v) => ({ v: v ?? null }), (e: Error) => ({ v: { err: e.message } })).then((r) => process.stdout.write(`OUT ${JSON.stringify({ i, ...r })}\n`));
  });
  await new Promise(() => {});
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 900)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
if (!ADMIN_URL) {
  console.log(process.env.CI ? "FAIL RN_TEST_DATABASE_URL is not set: CI runs this suite against its postgres service (.github/workflows/ci.yml)" : "skipped: set RN_TEST_DATABASE_URL to a Postgres role that may create databases");
  process.exit(process.env.CI ? 1 : 0);
}
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const DB = `rn_money_${process.pid}`;
await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
await admin.query(`CREATE DATABASE ${DB}`);
const target = new URL(ADMIN_URL);
/** X's road to Postgres, which can be cut without cutting Y's. */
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
const cut = (x: boolean) => {
  up = !x;
  if (x) for (const s of socks) s.destroy();
};
const direct = new URL(ADMIN_URL);
direct.pathname = `/${DB}`;
const viaProxy = new URL(direct);
viaProxy.hostname = "127.0.0.1";
viaProxy.port = String((proxy.address() as AddressInfo).port);
const db = new pg.Client({ connectionString: direct.toString() });
await db.connect();

const DIR = mkdtempSync(path.join(tmpdir(), "rn-money-"));
const base = path.join(DIR, "base");
mkdirSync(base);
const iso = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
writeFileSync(path.join(base, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60), members: [{ id: "mem_jordan", name: "Jordan Avery", email: "jordan@example.com", title: "Fractional CRO", token: TOKEN }], companies: [], engagements: [], contacts: [] }));
writeFileSync(path.join(base, "intel.json"), JSON.stringify({ ledger: [], values: {}, seen: { mem_jordan: iso(0) }, profiles: { mem_jordan: { onboarded: true, function: "Sales" } }, billing: { members: { mem_jordan: { customerId: "cus_j", trialStartedAt: iso(-40), trialEndsAt: iso(-26) } }, events: [], payments: [], ended: [] } }));
const clean: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|STRIPE_|RESEND_|GOOGLE_)/.test(k)) clean[k] = v;
const env = { ...clean, MONEY_CHILD: "1", RN_DB_CLAIMS: "money", RN_ID_SECRET: "x", RN_LOGO_LOOKUP: "off", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y", STRIPE_PRICE_TOPUP: "price_t", STRIPE_API_URL: "http://127.0.0.1:9" };
let log = "";
const kids: ChildProcess[] = [];
process.on("exit", () => kids.forEach((k) => k.kill("SIGKILL")));
function start(dir: string, url = direct, extra: Record<string, string> = {}) {
  const c = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-db-money.mts")], { cwd: ROOT, env: { ...env, ...extra, DATABASE_URL: url.toString(), RN_DATA_DIR: dir }, stdio: ["pipe", "pipe", "pipe"] });
  kids.push(c);
  let buf = "";
  let n = 0;
  const wait = new Map<number, (x: any) => void>();
  c.stderr!.on("data", (d) => ((log += d), process.env.MONEY_TRACE && process.stderr.write(d)));
  const gone = new Promise<void>((r) => c.on("close", () => (wait.forEach((f) => f({ killed: true })), wait.clear(), r())));
  c.stdout!.on("data", (d) => {
    buf += d;
    for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) {
      const l = buf.slice(0, i);
      if (!l.startsWith("OUT ")) continue;
      const r = JSON.parse(l.slice(4));
      wait.get(r.i)?.(r.v);
      wait.delete(r.i);
    }
  });
  const ask = (cmd: string, arg?: unknown): Promise<any> => new Promise((r) => (c.exitCode !== null || c.signalCode ? r({ killed: true }) : (wait.set(++n, r), c.stdin!.write(`${JSON.stringify({ i: n, cmd, arg })}\n`))));
  return { ask, gone, dir, stop: async () => (await ask("saved"), c.kill("SIGKILL"), await gone) };
}
type P = ReturnType<typeof start>;
let seq = 0;
const copy = (from = base) => {
  const d = path.join(DIR, `v${++seq}`);
  cpSync(from, d, { recursive: true });
  return d;
};
const event = (id: string, pay: string) => ({ id, type: "checkout.session.completed", created: Math.floor(Date.now() / 1000), data: { object: { id: pay, mode: "payment", payment_status: "paid", customer: "cus_j", amount_total: 1000, metadata: { kind: "topup" } } } });
/** The roads to one payment's credits: how each process asks, and how to know the line. */
const ROADS: Record<string, (n: string) => { ready: (p: P) => Promise<unknown>; x: (p: P) => Promise<any>; y: (p: P) => Promise<any>; like: string }> = {
  "one event": (n) => ({ ready: async () => {}, x: (p) => p.ask("hook", event(`evt_${n}`, `cs_${n}`)), y: (p) => p.ask("hook", event(`evt_${n}`, `cs_${n}`)), like: `cs_${n}` }),
  "two events, one payment": (n) => ({ ready: async () => {}, x: (p) => p.ask("hook", event(`evt_${n}`, `cs_${n}`)), y: (p) => p.ask("hook", event(`evt_${n}_b`, `cs_${n}`)), like: `cs_${n}` }),
  "a plan's month": (n) => ({ ready: (p) => p.ask("plan", { invoice: `in_${n}` }), x: (p) => p.ask("visit"), y: (p) => p.ask("visit"), like: `plan.in_${n}.` }),
};
const given = async (like: string, ...ps: P[]) => (await Promise.all(ps.map((p) => p.ask("credits", { like })))) as number[];
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const expire = () => db.query("UPDATE money_keys SET until = now() - interval '1 second' WHERE status = 'begun'");
const ROUNDS = Math.max(1, Number(process.env.RN_MONEY_ROUNDS) || 4);
const KILLS = Math.max(1, Number(process.env.RN_MONEY_KILLS) || 1);
let no = 0;

try {
  let x = start(copy(), viaProxy);
  let y = start(copy());
  await Promise.all([given("-", x), given("-", y)]);

  console.log("1. X gives, then Y asks Postgres for the first time");
  for (const [road, make] of Object.entries(ROADS)) {
    const r = make(`first${++no}`);
    await Promise.all([r.ready(x), r.ready(y)]);
    await r.x(x);
    await y.ask("fresh");
    const said = await r.y(y);
    const both = await given(r.like, x, y);
    check(`${road}: X's stands, Y gives nothing`, both.join() === "1,0", { both, said });
  }

  console.log(`\n2. X stopped at each step while Y asks for the same, ${ROUNDS} rounds`);
  for (const [road, make] of Object.entries(ROADS))
    for (const step of STEPS) {
      const bad: unknown[] = [];
      for (let i = 0; i < ROUNDS; i++) {
        const r = make(`s${++no}`);
        await Promise.all([r.ready(x), r.ready(y)]);
        if (i % 2 === 0) await y.ask("fresh");
        await x.ask("arm", { step });
        const xs = r.x(x);
        await x.ask("reached");
        // Y waits on X's open transaction at one of the steps: X goes on after a moment either way.
        const ys = r.y(y);
        await Promise.race([ys, sleep(300)]);
        await x.ask("open");
        const said = [await xs, await ys];
        const once = await given(r.like, x, y);
        // Asked again, as Stripe and the member's next visit do.
        await r.y(y);
        await r.x(x);
        const both = await given(r.like, x, y);
        if (sum(once) > 1 || sum(both) !== 1) bad.push({ i, once, both, said });
      }
      check(`${road}, X ${step}: once`, !bad.length, bad);
    }

  console.log("\n3. X killed at each step");
  for (const [road, make] of Object.entries(ROADS))
    for (const step of STEPS) for (let k = 0; k < KILLS; k++) {
      const r = make(`k${++no}`);
      await Promise.all([r.ready(x), r.ready(y)]);
      await x.ask("arm", { step, die: true });
      void r.x(x);
      await x.gone;
      const live = [await r.y(y)];
      await expire();
      // The claim ran out and X is not back: only X's own file can say whether it gave. Before the claim there is nothing to wait for.
      live.push(await r.y(y));
      const alone = await given(r.like, y);
      x = start(x.dir, viaProxy);
      await given("-", x);
      await expire();
      await r.x(x);
      await r.y(y);
      const both = await given(r.like, x, y);
      check(`${road}, X killed ${step}: ${step === STEPS[0] || step === STEPS[1] ? "nothing was claimed, so Y gives them" : "Y never takes it over, X's next start settles it"}: once`, sum(both) === 1 && alone[0] === (step === STEPS[0] || step === STEPS[1] ? 1 : 0), { live, alone, both });
    }

  console.log("\n4. X slow, and X cut off");
  await Promise.all([x.stop(), y.stop()]);
  x = start(x.dir, viaProxy, { RN_MONEY_CLAIM_MS: "900" });
  y = start(y.dir, direct, { RN_MONEY_CLAIM_MS: "900" });
  await Promise.all([given("-", x), given("-", y)]);
  for (const [road, make] of Object.entries(ROADS)) {
    const r = make(`slow${++no}`);
    await Promise.all([r.ready(x), r.ready(y)]);
    await x.ask("arm", { step: "claimed" });
    const xs = r.x(x);
    await x.ask("reached");
    await sleep(2000);
    await r.y(y);
    await x.ask("open");
    await xs;
    await r.y(y);
    const slow = await given(r.like, x, y);
    // X gives, and cannot say so for far longer than a claim lasts.
    const c = make(`cut${++no}`);
    await Promise.all([c.ready(x), c.ready(y)]);
    await x.ask("arm", { step: "given, not said" });
    const xc = c.x(x);
    await x.ask("reached");
    cut(true);
    await x.ask("open");
    await xc;
    await sleep(2000);
    await c.y(y);
    const during = await given(c.like, x, y);
    cut(false);
    await sleep(1500);
    await c.y(y);
    const after = await given(c.like, x, y);
    const left = Number((await db.query("SELECT count(*) AS n FROM money_keys WHERE status = 'begun' AND key LIKE $1", [`%cut${no}%`])).rows[0].n);
    check(`${road}: slow for twice a claim's time, or cut off after giving: once, and said once Postgres is back`, sum(slow) === 1 && during.join() === "1,0" && after.join() === "1,0" && left === 0, { slow, during, after, left });
  }
  // The disk refuses X's write: Stripe is told so, but the credits are in X's memory and go to the disk once it can.
  const f = ROADS["one event"](`disk${++no}`);
  await x.ask("noDisk", { on: true });
  const refused = await f.x(x);
  await sleep(1200);
  const other = await f.y(y);
  const meanwhile = await given(f.like, y);
  await x.ask("noDisk", { on: false });
  await sleep(1200);
  await f.x(x);
  await f.y(y);
  const end = await given(f.like, x, y);
  check("X's write fails after it gave: Y does not give them too, and X's stand, once", refused.status !== 200 && other.status === 503 && meanwhile[0] === 0 && end.join() === "1,0", { refused, other, meanwhile, end });
  await Promise.all([x.stop(), y.stop()]);

  console.log("\n5. An older file put back");
  await db.query("DELETE FROM money_keys");
  const d = copy();
  const old = copy(d);
  let p = start(d);
  await p.ask("hook", event("evt_old", "cs_old"));
  await p.stop();
  p = start(old);
  const first = await p.ask("hook", event("evt_old", "cs_old"));
  await p.ask("fresh");
  const again = await p.ask("hook", event("evt_old", "cs_old"));
  check("nothing is forgotten by itself: no credits, and Stripe is told to send it again, not that it is done", first.status === 503 && again.status === 503 && (await given("cs_old", p))[0] === 0 && /not in the state/.test(log), { first, again });
  const b = await p.ask("behind");
  const wrong = await p.ask("forget", { keys: b.events + b.credits + 1 });
  check("an admin must name the exact number", b.events === 1 && b.credits === 1 && /^refused/.test(String(wrong)) && (await p.ask("hook", event("evt_old", "cs_old"))).status === 503, { b, wrong });
  const n = await p.ask("forget", { keys: 2 });
  const back = await p.ask("hook", event("evt_old", "cs_old"));
  const dup = await p.ask("hook", event("evt_old", "cs_old"));
  check("with it, the next delivery gives them, once", n === 2 && back.status === 200 && !back.body.why && dup.body.why === "duplicate" && (await given("cs_old", p))[0] === 1, { n, back, dup });
  await p.stop();
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? e.stack : String(e));
} finally {
  kids.forEach((k) => k.kill("SIGKILL"));
  cut(true);
  proxy.close();
  await db.end().catch(() => {});
  await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) console.log(log.slice(-2000));
process.exit(failed ? 1 : 0);
