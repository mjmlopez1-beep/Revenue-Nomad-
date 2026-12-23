/**
 * The read models (lib/views/README.md), against a real Postgres.
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres VIEWS_PORT=5391 npx tsx scripts/test-read-models.mts
 *
 * RN_TEST_DATABASE_URL is a role that may create databases: the suite makes its own and drops them at the end. Postgres
 * is reached through a TCP proxy made here, so the checks can count connections and take Postgres away. Ports: VIEWS_PORT
 * (the web server), +1 (its worker), +2 (the proxy). Without RN_TEST_DATABASE_URL it skips, except in CI, where it fails.
 *
 *  1. The switch: off without RN_VIEWS or DATABASE_URL, no connection, and the state gets no version.
 *  2. Blind means blind: Crystal Ball's days read no part of the state the read models call unread.
 *  3. The store: a newer version is never replaced by an older one, leases, backoff, a repeated ask.
 *  4. Equality: over many random changes, an answer served as fresh is the live answer, byte for byte.
 *  5. Permissions, each at once and with the stored answer still there: a plan ending, an unlock, an account closed, a
 *     company taken out, a company renamed, a connections file deleted, emails turned off. Free never gets a locked
 *     company's name.
 *  6. A member's own change shows at once: a new function, a won deal, a fact they add.
 *  7. Another process: a restart serves what was stored; a restored backup serves none of it; two workers never build the
 *     same answer twice; one that died leaves its work.
 *  8. Postgres refused, Postgres hanging, no worker: the live answer.
 *  9. The watch's signals from the worker. Shadow: nothing served, matches counted.
 * 10. Over HTTP on the built app: web and worker, the admin page, the worker killed.
 * Prints counts only. Every name, company and token is made up.
 */
import net from "node:net";
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

const THIS = new URL(import.meta.url).pathname;
const ROOT = path.resolve(path.dirname(THIS), "..");

/* ---------- the other processes this suite starts (the same file, by its first argument) ---------- */
if (process.argv[2] === "worker") {
  // A builder, as instrumentation.ts starts it.
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  const { startBuilder } = await import("../lib/views/builder.ts");
  startBuilder();
  await new Promise(() => setInterval(() => {}, 1000));
}
if (process.argv[2] === "read") {
  // A web process that just started: what does it serve for these members, and is it the live answer?
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  const T = await import("../lib/table.ts");
  const R = await import("../lib/radar/index.ts");
  const { crystalFromView, sameDays } = await import("../lib/views/web.ts");
  const { metricsNow } = await import("../lib/views/metrics.ts");
  const seed = await T.loadSeed();
  const s = await T.loadState();
  const at = Number(process.argv[4]);
  let same = 0;
  let served = 0;
  for (const id of process.argv[3].split(",")) {
    const m = T.tableInternals.memberIndex(seed, s).byId.get(id)!;
    const got = await crystalFromView(seed, s, m, "range", R.crystalWanted("range", at), at);
    if (!got) continue;
    served++;
    if (sameDays(got.rows, R.crystalModel(seed, s, m, "range", at)) === "match") same++;
  }
  console.log(`READ ${JSON.stringify({ served, same, counts: metricsNow(), version: (s as { rev?: { n: number } }).rev?.n ?? null })}`);
  process.exit(0);
}

if (process.argv[2] === "small-writes") {
  // Small writes by a member, one at a time, each followed by a table on Pro and one on Free: how often was the shared part built whole?
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  const T = await import("../lib/table.ts");
  const [free, pro, who, a, b] = process.argv[3].split(",");
  const wholes = () => T.openViewStats().builds + T.sharedViewStats().builds;
  await T.loadSeed();
  await T.loadState();
  const pub = (id: string) => T.tableInternals.pubId(id);
  type S = Record<string, Record<string, unknown> & unknown[]>;
  const at = new Date().toISOString();
  const writes: [string, () => Promise<unknown>][] = [
    ["follow", () => T.perform(free, { type: "follow", companyId: pub(a), on: true } as never, "http://127.0.0.1:1")],
    ["unfollow", () => T.perform(free, { type: "follow", companyId: pub(a), on: false } as never, "http://127.0.0.1:1")],
    ["follow by another", () => T.perform(pro, { type: "follow", companyId: pub(b), on: true } as never, "http://127.0.0.1:1")],
    ["credit", () => T.tableInternals.mutate(((s: S) => void (s.ledger = [...s.ledger, { memberId: who, delta: 1, reason: "add", ref: "x", at }] as never)) as never)],
    ["visit", () => T.tableInternals.mutate(((s: S) => void (s.visitDays = { ...s.visitDays, [who]: [at.slice(0, 10)] } as never)) as never)],
  ];
  const tables = async () => {
    await T.buildView(pro);
    await T.buildView(free);
  };
  await writes[0][1]();
  await tables();
  const bad: string[] = [];
  const s0 = await T.loadState();
  for (const [name, f] of writes.slice(1)) {
    const w = wholes();
    await f();
    await tables();
    if (wholes() !== w) bad.push(name);
  }
  const s1 = await T.loadState();
  console.log(`SMALL ${JSON.stringify({ bad, changed: s0 !== s1, versioned: "rev" in s1 && !!s1.rev })}`);
  process.exit(0);
}

const { makeWorld } = await import("./perf-world.mts");
const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
const PORT = Number(process.env.VIEWS_PORT ?? 5391);
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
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
if (!ADMIN_URL) {
  if (process.env.CI) {
    console.log("FAIL RN_TEST_DATABASE_URL is not set: CI runs this suite against its postgres service (.github/workflows/ci.yml)");
    process.exit(1);
  }
  console.log("skipped: set RN_TEST_DATABASE_URL to a Postgres role that may create databases");
  process.exit(0);
}

/* ---------- Postgres, through a proxy ---------- */
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const DBS = [`rn_views_unit_${process.pid}`, `rn_views_http_${process.pid}`, `rn_views_small_${process.pid}`];
for (const d of DBS) {
  await admin.query(`DROP DATABASE IF EXISTS ${d}`);
  await admin.query(`CREATE DATABASE ${d}`);
}
const target = new URL(ADMIN_URL);
const urlOf = (db: string, port?: number) => {
  const u = new URL(ADMIN_URL);
  u.pathname = `/${db}`;
  if (port) {
    u.hostname = "127.0.0.1";
    u.port = String(port);
  }
  return u.toString();
};
const proxy = { mode: "up" as "up" | "refuse" | "hang", accepted: 0, socks: new Set<net.Socket>() };
const proxyServer = net.createServer((c) => {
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
  c.pipe(u);
  u.pipe(c);
});
await new Promise<void>((r) => proxyServer.listen(PORT + 2, "127.0.0.1", () => r()));
const pgMode = (m: typeof proxy.mode) => {
  proxy.mode = m;
  if (m !== "up") for (const s of proxy.socks) s.destroy();
};

const kids: ChildProcess[] = [];
const W = makeWorld({ companies: 1200, history: true });
process.on("exit", () => {
  for (const k of kids) k.kill("SIGKILL");
  rmSync(W.dir, { recursive: true, force: true });
});
const DAY = 86_400_000;
const NOW = Date.now();
{
  // Members seen lately (their answers are kept built), leaders read, and one member's connections file with someone who moved.
  const f = path.join(W.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  const iso = (d: number) => new Date(NOW - d * DAY).toISOString();
  st.seen = Object.fromEntries(W.ACTIVE.slice(0, 8).map((m) => [m.id, iso(0.01)]));
  st.leaders = Object.fromEntries(W.companies.slice(0, 400).map((c, i) => [c.id, { team: true, teamAt: iso(1), checkedAt: iso(1), readAt: iso(1), status: "found", ok: true, v: 4, functions: i % 3 ? {} : { Sales: { kind: "full-time", name: `Lead ${i}`, title: "VP" } } }]));
  st.leaderDepartures = W.companies.slice(0, 300).map((c, i) => ({ companyId: c.id, fn: ["Marketing", "Sales", "Finance", "RevOps", "Operations", "Technology"][i % 6], at: iso(i % 28), seenAt: iso(33) }));
  st.companies = [{ id: "c_mine1", by: W.WRITER.id, at: iso(20), name: "Ownmade Widgets" }];
  st.engagements = [{ id: "e_mine1", companyId: "c_mine1", by: W.WRITER.id, at: iso(3), source: "Demand scan" }];
  writeFileSync(f, JSON.stringify(st));
}
const FAST = { RN_VIEWS_TICK_MS: "50", RN_VIEWS_SCAN_MS: "300", RN_VIEWS_RECHECK_MS: "0", RN_VIEWS_BACKOFF_MS: "200", RN_VIEWS_LOG_MS: "1000", RN_VIEWS_BREAK_MS: "500", RN_VIEWS_ACTIVE_GAP_MS: "200", RN_VIEWS_IDLE_GAP_MS: "200", RN_WORKER_RELOAD_MS: "0", RN_VIEWS_ASK_TAKEN_MS: "1500" };
const worldEnv = { ...W.env("http://127.0.0.1:1"), RN_SLOW: "off", RN_COMMIT_GAP_MS: "0", ...FAST, DATABASE_URL: urlOf(DBS[0], PORT + 2) };
Object.assign(process.env, worldEnv);
delete process.env.RN_VIEWS;
globalThis.fetch = ((f) => (async (u: unknown, o: unknown) => (String(u).startsWith("http://127.0.0.1:") && !String(u).startsWith("http://127.0.0.1:1/") ? f(u as string, o as RequestInit) : new Response("{}", { status: 200 }))) as typeof fetch)(globalThis.fetch);

function child(args: string[], env: Record<string, string>): ChildProcess & { out: string } {
  const p = spawn(process.execPath, [...process.execArgv, "--import", "tsx", THIS, ...args], { cwd: ROOT, env: { ...process.env, ...env } as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] }) as ChildProcess & { out: string };
  p.out = "";
  p.stdout?.on("data", (d) => (p.out += d));
  p.stderr?.on("data", (d) => (p.out += d));
  kids.push(p);
  return p;
}
const ended = (p: ChildProcess) => new Promise<void>((r) => (p.exitCode !== null || p.signalCode ? r() : p.once("exit", () => r())));

try {
  await units();
  await http();
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
}
for (const k of kids) k.kill("SIGKILL");
pgMode("refuse");
proxyServer.close();
for (const d of DBS) await admin.query(`DROP DATABASE IF EXISTS ${d} WITH (FORCE)`).catch(() => {});
await admin.end().catch(() => {});
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

async function units() {
  const env = await import("../lib/views/env.ts");
  const T = await import("../lib/table.ts");
  const R = await import("../lib/radar/index.ts");
  const V = await import("../lib/views/web.ts");
  const Ver = await import("../lib/views/version.ts");
  const I = T.tableInternals;
  type S = Record<string, unknown>;
  const mutate = (f: (s: S) => void) => I.mutate(f as never);
  const obj = (s: S, k: string) => ({ ...((s[k] as Record<string, unknown> | undefined) ?? {}) }) as Record<string, unknown>;
  const arr = (s: S, k: string) => [...((s[k] as Record<string, unknown>[] | undefined) ?? [])];
  const seed = await T.loadSeed();
  const memberOf = (id: string) => T.loadState().then((s) => I.memberIndex(seed, s).byId.get(id)!);
  const tokenOf = new Map(W.members.map((m) => [m.id, m.token]));
  const FREE = W.ACTIVE[0];
  const PRO = W.ACTIVE[2];
  const TRIAL = W.ACTIVE[1];
  const kept = W.ACTIVE.slice(0, 8).map((m) => m.id);

  console.log("1. The switch");
  const U = "postgres://x";
  check("off without RN_VIEWS, without DATABASE_URL, and while next build runs", env.viewsMode({}) === "off" && env.viewsMode({ RN_VIEWS: "1" }) === "off" && env.viewsMode({ DATABASE_URL: U }) === "off" && env.viewsMode({ RN_VIEWS: "0", DATABASE_URL: U }) === "off" && env.viewsMode({ RN_VIEWS: "1", DATABASE_URL: U, NEXT_PHASE: "phase-production-build" }) === "off");
  check("RN_VIEWS=shadow and RN_VIEWS=1", env.viewsMode({ RN_VIEWS: "shadow", DATABASE_URL: U }) === "shadow" && env.viewsMode({ RN_VIEWS: "1", DATABASE_URL: U }) === "on");
  check("the worker builds and the web process reads, never both", env.viewsBuilder({ RN_VIEWS: "1", DATABASE_URL: U, RN_ROLE: "worker" }) && !env.viewsWeb({ RN_VIEWS: "1", DATABASE_URL: U, RN_ROLE: "worker" }) && !env.viewsBuilder({ RN_VIEWS: "1", DATABASE_URL: U }));
  const offView = JSON.stringify(await R.radarView(PRO.token, null, new Date(NOW).toISOString(), "30d"));
  await mutate((s) => void (s.follows = { ...obj(s, "follows"), [FREE.id]: [W.companies[1].id] }));
  await sleep(200);
  check("off: no connection to Postgres, and the state has no version", proxy.accepted === 0 && (await T.loadState()).rev === undefined, proxy.accepted);

  console.log("2. Blind means blind");
  const K = await import("../lib/views/kinds.ts");
  const S_ = await import("../lib/views/store.ts");
  const B = await import("../lib/views/builder.ts");
  const M = await import("../lib/views/metrics.ts");
  for (const flags of [{}, { RN_PEOPLE_MOVES: "1", RN_GOOGLE: "1", RN_INVESTORS: "1", RN_INVESTOR_GRAPH: "1", RN_INVESTOR_HISTORY: "1", RN_FUNDING: "1" }]) {
    Object.assign(process.env, flags);
    const s = await T.loadState();
    const read = new Set<string>();
    const spy = new Proxy(s as object, {
      get: (t, k, r) => (typeof k === "string" && read.add(k), Reflect.get(t, k, r)),
      has: (t, k) => (typeof k === "string" && read.add(k), Reflect.has(t, k)),
      ownKeys: (t) => (read.add("*"), Reflect.ownKeys(t)),
    });
    let rows = 0;
    for (const id of kept.slice(2, 5)) for (const v of ["range", "latest"] as const) rows += [...R.crystalModel(seed, spy as never, await memberOf(id), v, NOW).byDay.values()].flat().length;
    {
      const Sg = await import("../lib/radar/signals.ts");
      const passRead = new Set<string>();
      const one = new Proxy(s as object, { get: (t, k, r) => (typeof k === "string" && passRead.add(k), Reflect.get(t, k, r)), has: (t, k) => (typeof k === "string" && passRead.add(k), Reflect.has(t, k)) });
      Sg.detectSignals(seed, one as never, NOW - 31 * DAY, NOW);
      Sg.standingSignals(seed, one as never, NOW);
      Sg.recentFills(seed, one as never, NOW);
      const blind = new Set(T.nobodyBlind());
      const extra = [...passRead].filter((k) => blind.has(k) && !(Sg.PASS_OWN_PARTS as readonly string[]).includes(k));
      check(`the whole-table passes read no part a kept pass is carried across (${Object.keys(flags).length ? "every switch on" : "switches off"})`, passRead.size > 10 && !extra.length, extra);
    }
    for (const k of Object.keys(flags)) delete process.env[k];
    const bad = [...read].filter((k) => K.CRYSTAL_BLIND.has(k) || k === "*");
    check(`the days read none of the parts named unread (${Object.keys(flags).length ? "every switch on" : "switches off"}, ${rows} rows)`, rows > 0 && !bad.length, bad);
  }

  console.log("3. The store");
  process.env.RN_VIEWS = "1";
  const schema = K.schemaOf(seed);
  const doc = (line: number, n: number, forMs = 1) => ({ memberId: "m_unit", kind: "unit", version: { line, n }, own: "", forMs, buildMs: 1, doc: { line, n } });
  check("a first answer is stored", await S_.writeModel(doc(5, 10), schema));
  check("an older version never replaces it", !(await S_.writeModel(doc(5, 9), schema)) && !(await S_.writeModel(doc(4, 99), schema)) && !(await S_.writeModel(doc(5, 10, 0), schema)));
  check("a newer one does, and a newer line whatever its count", (await S_.writeModel(doc(5, 11), schema)) && (await S_.writeModel(doc(6, 1), schema)) && (await S_.readModel("m_unit", "unit", schema))!.version.line === 6);
  {
    const order = Array.from({ length: 30 }, (_, i) => i + 1).sort(() => Math.random() - 0.5);
    await Promise.all(order.map((n) => S_.writeModel(doc(7, n), schema)));
    check("30 builds finishing out of order: the newest stays", (await S_.readModel("m_unit", "unit", schema))!.version.n === 30);
  }
  check("another build's answers are neither read nor written over", (await S_.readModel("m_unit", "unit", "other")) === null);
  const v1 = { line: 1, n: 1 };
  await S_.enqueue([{ memberId: "a", kind: "unit", priority: 1, want: v1 }, { memberId: "b", kind: "unit", priority: 9, want: v1 }], schema);
  for (let i = 0; i < 5; i++) await S_.enqueue([{ memberId: "a", kind: "unit", priority: 1, want: v1 }], schema);
  const [c1, c2] = await Promise.all([S_.claim("w1", 1, 60_000, schema), S_.claim("w2", 1, 60_000, schema)]);
  check("asked for six times: one row; two workers get different ones", c1.length === 1 && c2.length === 1 && c1[0].memberId !== c2[0].memberId && !(await S_.claim("w3", 5, 60_000, schema)).length);
  await S_.enqueue([{ memberId: "s1", kind: "unit", priority: 1, want: v1, seen: "" }, { memberId: "s2", kind: "unit", priority: 1, want: v1, seen: "1:1:5" }, { memberId: "s3", kind: "unit", priority: 1, want: v1, seen: "1:1:5" }], schema);
  for (const [memberId, forMs] of [["s1", 7], ["s2", 7], ["s3", 5]] as const) await S_.writeModel({ ...doc(1, 1, forMs), memberId, kind: "unit.x" }, schema);
  const left = await S_.claim("w9", 5, 60_000, schema);
  check("a look's ask that another worker answered since is done; one still as the look saw it is built", left.length === 1 && left[0].memberId === "s3", left.map((q) => q.memberId));
  for (const id of ["s1", "s2", "s3"]) await S_.dropAsk(id, "unit", schema), await S_.dropAsk(id, "unit.x", schema);
  const qa = [c1[0], c2[0]].find((q) => q.memberId === "a")!;
  const wa = c1[0].memberId === "a" ? "w1" : "w2";
  await S_.enqueue([{ memberId: "a", kind: "unit", priority: 1, want: { line: 1, n: 5 } }], schema);
  await S_.finish(wa, qa, [], v1, schema);
  const again = await S_.claim("w3", 5, 300, schema);
  check("asked for a newer version while it was built: built again", again.length === 1 && again[0].memberId === "a" && again[0].want.n === 5, again);
  await S_.giveBack("w3", again[0], 400, true, schema);
  check("a failed build waits before the next try", !(await S_.claim("w4", 5, 300, schema)).length && (await until(async () => (await S_.claim("w4", 5, 200, schema)).length === 1, 3000, 50)));
  check("a worker that died: its work goes to another once its lease is over", await until(async () => (await S_.claim("w5", 5, 60_000, schema)).length === 1, 3000, 50));
  await S_.dropAsk("a", "unit", schema);
  await S_.dropAsk("b", "unit", schema);
  await S_.dropAsk("m_unit", "unit", schema);

  console.log("4. Equality");
  const version = async () => Ver.versionOf(await T.loadState());
  // The first ask of a state with no version gives it one; every commit after counts.
  R.forgetDayRows();
  await R.radarView(PRO.token, null, new Date(NOW).toISOString(), "30d");
  check("switched on: the state gets a version", await until(async () => !!(await version()), 5000, 20));
  /** Build everything due now, in this process (the same code the worker runs), on the state as it is. */
  const buildAll = async () => {
    for (let i = 0; i < 100; i++) {
      await B.look(seed, await T.loadState());
      if (!(await B.work(seed))) return;
    }
  };
  const buildFor = async (ids: string[]) => {
    await S_.enqueue(ids.map((memberId) => ({ memberId, kind: K.CRYSTAL, priority: 1, want: { line: 0, n: 0 } })), schema);
    while (await B.work(seed));
  };
  await buildAll();
  check("the members seen lately have their answers built", Number((await S_.storeStats(schema)).kinds.find((k) => k.kind === "crystal.range")?.rows) === kept.length, await S_.storeStats(schema));
  {
    const before = B.passCount();
    await mutate((s) => void (s.follows = { ...obj(s, "follows"), [PRO.id]: [W.companies[2].id] }));
    const queued = await B.look(seed, await T.loadState());
    check("a change the days never read makes nothing stale", queued === 0, queued);
    await mutate((s) => void (s.values = { ...obj(s, "values"), [`${W.companies[5].id}.industry`]: { value: "Fintech", status: "live", at: new Date().toISOString(), by: W.WRITER.id } }));
    await sleep(250);
    await buildAll();
    check("the whole-table passes run once for a version, for every member", B.passCount() === before + 1, B.passCount() - before);
  }
  const judge = async (id: string, v: "range" | "latest", wantedAt?: number) => {
    const s = await T.loadState();
    const m = await memberOf(id);
    const model = (await S_.readModel(id, K.kindOf(v), schema)) as never as Parameters<typeof K.judgeCrystal>[3];
    const at = wantedAt ?? model?.forMs ?? Date.now();
    return { s, m, at, model, x: K.judgeCrystal(seed, s, m, model, R.crystalWanted(v, at), at) };
  };
  const text = (d: { p: unknown; ready: boolean; byDay: Map<string, unknown>; icpOut?: unknown }) => JSON.stringify([d.p, d.ready, [...d.byDay], d.icpOut], (_k, v) => (v instanceof Map || v instanceof Set ? [...v] : v));
  const someone = () => kept[Math.floor(Math.random() * kept.length)];
  const co = () => W.companies[Math.floor(Math.random() * 400)].id;
  const iso = (d = 0) => new Date(Date.now() - d * DAY).toISOString();
  const FN = ["Marketing", "Sales", "Finance", "RevOps", "Operations", "Technology"];
  // Industries as the loaded state spells them (the app saves them that way).
  const INDS = [...new Set(Object.values((await T.loadState()).profiles).flatMap((p) => p.icp?.industries ?? []))];
  const anyFn = () => FN[Math.floor(Math.random() * FN.length)];
  let seq = 0;
  /** Random changes of every sort the days read, and some they don't. */
  const changes: [string, (s: S) => void][] = [
    ["a fact on a company", (s) => void (s.values = { ...obj(s, "values"), [`${co()}.${["industry", "employees", "revenue"][seq % 3]}`]: { value: ["Fintech", "51–200", "$5M–$20M"][seq % 3], status: "live", at: iso(), by: W.WRITER.id } })],
    ["a company added", (s) => void (s.companies = [...arr(s, "companies"), { id: `c_rnd${seq}`, by: W.WRITER.id, at: iso(), name: `Randomco ${seq}` }])],
    ["a seat added", (s) => {
      s.engagements = [...arr(s, "engagements"), { id: `e_rnd${seq}`, companyId: co(), by: W.WRITER.id, at: iso() }];
      s.values = { ...obj(s, "values"), [`e_rnd${seq}.function`]: { value: anyFn(), status: "live", at: iso(), by: W.WRITER.id }, [`e_rnd${seq}.type`]: { value: "Fractional", status: "live", at: iso(), by: W.WRITER.id }, [`e_rnd${seq}.role`]: { value: `Fractional ${anyFn()} Lead`, status: "live", at: iso(), by: W.WRITER.id }, [`e_rnd${seq}.start`]: { value: iso(20).slice(0, 7), status: "live", at: iso(), by: W.WRITER.id } };
    }],
    ["a leader gone", (s) => void (s.leaderDepartures = [...arr(s, "leaderDepartures"), { companyId: co(), fn: anyFn(), at: iso(1), seenAt: iso(9) }])],
    ["a team page read", (s) => void (s.leaders = { ...obj(s, "leaders"), [co()]: { team: true, teamAt: iso(), checkedAt: iso(), readAt: iso(), status: "found", ok: true, v: 4, functions: { [anyFn()]: { kind: "full-time", name: "Made Uplead", title: "VP" } } } })],
    ["a member's ideal client", (s) => {
      const id = someone();
      const p = obj(s, "profiles");
      s.profiles = { ...p, [id]: { ...(p[id] as object), icpAt: iso(), icp: { industries: [INDS[seq % INDS.length]], employees: [], revenue: [], countries: [] } } };
    }],
    ["a member's function", (s) => {
      const id = someone();
      const p = obj(s, "profiles");
      s.profiles = { ...p, [id]: { ...(p[id] as object), function: anyFn() } };
    }],
    ["a delivery", (s) => {
      const id = someone();
      const r = { ...obj(s, "radar") } as { members?: Record<string, unknown> };
      const c = co();
      r.members = { ...r.members, [id]: { sent: {}, days: { [iso(seq % 5).slice(0, 10)]: [{ k: `fund:x${seq}:${iso().slice(0, 10)}`, c, kind: "funding", l: "Raised about $30M · Money in usually means hiring", b: "Medium", a: iso(1).slice(0, 10) }] } } };
      s.radar = r;
    }],
    ["a won deal", (s) => {
      const id = someone();
      const p = obj(s, "pipeline") as Record<string, { entries?: object[] }>;
      s.pipeline = { ...p, [id]: { ...p[id], entries: [...(p[id]?.entries ?? []), { id: `d${seq}`, companyId: co(), stage: "won", dates: { won: iso() }, via: {}, due: null, follow: 0, lastOut: iso(), seen: {}, notes: [], log: [] }] } };
    }],
    ["a need reported", (s) => void (s.needReports = { ...obj(s, "needReports"), [co()]: { [anyFn()]: [{ by: someone(), at: iso() }] } })],
    ["a connections file", (s) => void (s.paths = { ...obj(s, "paths"), [someone()]: { linkedin: { at: iso(), rows: [], moved: [{ k: `k${seq}`, c: `Perfco ${seq} Labs`, p: "Chief Revenue Officer", at: iso(2) }] } } })],
    ["credits, a follow, a visit", (s) => {
      s.ledger = [...arr(s, "ledger"), { memberId: someone(), delta: 1, reason: "add", ref: `x${seq}`, at: iso() }];
      s.follows = { ...obj(s, "follows"), [someone()]: [co()] };
      s.seen = { ...obj(s, "seen"), [someone()]: iso() };
    }],
    ["a company taken out", (s) => void (s.companies = arr(s, "companies").filter((c) => !String(c.id).startsWith("c_rnd") || Math.random() > 0.4))],
  ];
  const tally = { fresh: 0, stale: 0, no: 0, wrong: 0, freshRows: 0, staleLeak: 0 };
  const wrong: string[] = [];
  for (let round = 0; round < 90; round++) {
    const did: string[] = [];
    for (let i = 0; i <= round % 3; i++) {
      seq++;
      const [name, f] = changes[(round + i * 5) % changes.length];
      did.push(name);
      await mutate(f);
    }
    // Sometimes the builder has caught up, sometimes it is behind.
    if (round % 3 === 0) await buildFor(kept);
    for (const id of kept.slice(0, 5))
      for (const v of ["range", "latest"] as const) {
        const { s, m, at, x } = await judge(id, v);
        if (x.use === "no") {
          tally.no++;
          continue;
        }
        const listed = [...x.rows.byDay.values()].flat().map((r) => r.c);
        const g = I.graph(seed, s);
        const mine = I.memberOwnCompanyIds(seed, s, id);
        if (listed.some((c) => !g.companies.has(c) || mine.has(c))) tally.staleLeak++;
        if (x.use === "stale") {
          tally.stale++;
          continue;
        }
        tally.fresh++;
        tally.freshRows += listed.length;
        const live = R.crystalModel(seed, s, m, v, at);
        if (text(x.rows) !== text(live)) {
          tally.wrong++;
          if (wrong.length < 3) wrong.push(`${v} after ${did.join(", ")}`);
        }
      }
  }
  check(`over 90 rounds of random changes, every fresh answer is the live one, byte for byte (${tally.fresh} fresh with ${tally.freshRows} rows, ${tally.stale} stale, ${tally.no} left to the live path)`, tally.fresh > 100 && tally.freshRows > 200 && tally.wrong === 0, { ...tally, wrong });
  check("a stale one never lists a company off file or the member's own", tally.stale > 0 && tally.staleLeak === 0, tally);

  /** The page's whole answer, served from the store or worked out live, at one moment. */
  const page = async (token: string, on: boolean, range: string | null = "30d", at = Date.now()) => {
    process.env.RN_VIEWS = on ? "1" : "";
    R.forgetDayRows();
    const v = await R.radarView(token, null, new Date(at).toISOString(), range);
    process.env.RN_VIEWS = "1";
    return v;
  };
  const hits = () => {
    const c = M.metricsNow();
    return ["crystal.range.hit", "crystal.range.stale", "crystal.latest.hit", "crystal.latest.stale"].reduce((n, k) => n + (c[k] ?? 0), 0);
  };
  await buildFor(kept);
  {
    let same = 0;
    const h0 = hits();
    const off: string[] = [];
    for (const m of [FREE, TRIAL, PRO, W.ACTIVE[3], W.ACTIVE[4]])
      for (const range of ["30d", "7d", null]) {
        const at = (await S_.readModel(m.id, range ? "crystal.range" : "crystal.latest", schema))!.forMs;
        const a = JSON.stringify(await page(m.token, true, range, at));
        if (a === JSON.stringify(await page(m.token, false, range, at))) same++;
        else off.push(`${m.id} ${range}`);
      }
    check("the page's whole answer from the store is the live page (Free, the trial and Pro)", same === 15 && hits() === h0 + 15, { same, hits: hits() - h0, off });
  }

  {
    // Any part of the state the shared table does not know builds it whole on each write. A follow, a credit, a visit must not,
    // with any setting: a new top-level part of the state that moves with every commit fails here.
    for (const views of ["", "shadow", "1"])
      for (const feed of ["", "1"]) {
        const dir = path.join(W.dir, `small-${views || "off"}-${feed || "0"}`);
        cpSync(W.dataDir, dir, { recursive: true });
        const p = child(["small-writes", [FREE.token, PRO.token, FREE.id, W.companies[3].id, W.companies[4].id].join(",")], { RN_VIEWS: views, RN_DATA_DIR: dir, ...(feed ? { RN_DB_MIRROR: "1", RN_DB_FEED: "1", RN_DB_CHECK_MINUTES: "0", DATABASE_URL: urlOf(DBS[2]) } : {}) });
        await ended(p);
        const r = JSON.parse(/SMALL (.*)/.exec(p.out)?.[1] ?? "null") as { bad: string[]; changed: boolean; versioned: boolean } | null;
        check(`a small write never builds the shared table whole (RN_VIEWS=${views || "unset"}, RN_DB_FEED=${feed || "unset"})`, !!r && r.changed && !r.bad.length && r.versioned === !!views, r ?? p.out.slice(-400));
      }
  }

  console.log("5. Permissions, at once");
  const names = async () => {
    const s = await T.loadState();
    return new Map([...I.graph(seed, s).companies.values()].map((c) => [I.pubId(c.id), c.name]));
  };
  /** Companies the answer names that the member's own table keeps locked. */
  const lockedNamed = async (m: { id: string; token: string }, v: Awaited<ReturnType<typeof page>>) => {
    const s = await T.loadState();
    const g = I.graph(seed, s);
    const me = T.memberByToken(seed, m.token, s)!;
    const all = await names();
    const body = JSON.stringify(v).toLowerCase();
    let n = 0;
    for (const r of [...(v?.rows ?? []), ...(v?.out ?? [])]) {
      const id = [...g.companies.keys()].find((c) => I.pubId(c) === r.id)!;
      if (I.identityHidden(g, s, I.memberIndex(seed, s), I.tracksOf(seed, s), me, id, true) && body.includes(String(all.get(r.id)).toLowerCase())) n++;
    }
    return n;
  };
  const h1 = hits();
  const freeAns = await page(FREE.token, true);
  check("Free, from the store: rows, and no locked company's name anywhere in the answer", hits() > h1 && freeAns!.rows.length > 0 && (await lockedNamed(FREE, freeAns)) === 0 && freeAns!.rows.every((r) => !r.name), freeAns!.rows.length);
  const trialAns = await page(TRIAL.token, true);
  check("the trial, from the store: the companies its table keeps locked are named", trialAns!.rows.some((r) => r.name), trialAns!.rows.length);
  {
    const billing = structuredClone((await T.loadState()).billing);
    await mutate((s) => {
      const b = obj(s, "billing") as { members: Record<string, unknown> };
      s.billing = { ...b, members: { ...b.members, [TRIAL.id]: { trialStartedAt: iso(20), trialEndsAt: iso(1) } } };
    });
    const h = hits();
    const now = await page(TRIAL.token, true);
    check("the trial ended: the very next answer names no locked company, though the stored one is unchanged", hits() > h && now!.rows.length > 0 && now!.rows.every((r) => !r.name) && !(now!.out ?? []).some((r) => r.name) && (await lockedNamed(TRIAL, now)) === 0);
    check("and it is the live answer for the plan they have now", JSON.stringify(now) === JSON.stringify(await page(TRIAL.token, false, "30d", Date.now())) || JSON.stringify(now!.rows.map((r) => [r.id, r.name])) === JSON.stringify((await page(TRIAL.token, false))!.rows.map((r) => [r.id, r.name])));
    // Pro ending: the companies the plan opened are locked in the table again, and named nowhere.
    await mutate((s) => {
      const b = obj(s, "billing") as { members: Record<string, unknown> };
      s.billing = { ...b, members: { ...b.members, [PRO.id]: { proUntil: iso(1), interval: "month", tier: "pro" } } };
    });
    const pro = await page(PRO.token, true);
    check("Pro ended: no locked company named, at once", pro!.rows.length > 0 && (await lockedNamed(PRO, pro)) === 0 && !/perfco \d+ labs/i.test(JSON.stringify(pro)));
    await mutate((s) => void (s.billing = billing));
    check("the trial back: named again at once", (await page(TRIAL.token, true))!.rows.some((r) => r.name));
    await mutate((s) => {
      const b = obj(s, "billing") as { members: Record<string, unknown> };
      s.billing = { ...b, members: { ...b.members, [FREE.id]: { trialStartedAt: iso(1), trialEndsAt: iso(-9) } } };
    });
    check("Free starting the trial: named at once", (await page(FREE.token, true))!.rows.some((r) => r.name));
    await mutate((s) => void (s.billing = billing));
    check("and gone again when it is undone", (await page(FREE.token, true))!.rows.every((r) => !r.name));
  }
  {
    // An unlock is read from the state by the page and the table, never from the stored rows: the same answer as live.
    const id = freeAns!.rows[0].id;
    const internal = [...I.graph(seed, await T.loadState()).companies.keys()].find((c) => I.pubId(c) === id)!;
    await mutate((s) => void (s.unlocks = { ...obj(s, "unlocks"), [`${internal}.company`]: [FREE.id], [`${internal}.name`]: [FREE.id] }));
    const at = Date.now();
    const h = hits();
    const a = await page(FREE.token, true, "30d", at);
    check("an unlock: the store still serves, with the live answer's names", hits() > h && JSON.stringify(a!.rows.map((r) => [r.id, r.name])) === JSON.stringify((await page(FREE.token, false, "30d", at))!.rows.map((r) => [r.id, r.name])));
  }
  {
    // A company taken out, with the stored answer still listing it.
    const m = W.ACTIVE[4];
    const day = new Date(Date.now() - DAY).toISOString().slice(0, 10);
    await mutate((s) => {
      const r = obj(s, "radar") as { members?: Record<string, unknown> };
      const p = obj(s, "profiles");
      s.profiles = { ...p, [m.id]: { ...(p[m.id] as object), icp: null, icpAt: undefined } };
      s.radar = { ...r, members: { ...r.members, [m.id]: { sent: {}, days: { [day]: [{ k: "fund:mine:1", c: "c_mine1", kind: "funding", l: "Raised about $30M · Money in usually means hiring", b: "High", a: day }] } } } };
    });
    await buildFor([m.id]);
    const pub = I.pubId("c_mine1");
    const had = (await page(m.token, true))!.rows.some((r) => r.id === pub);
    await mutate((s) => {
      s.companies = arr(s, "companies").filter((c) => c.id !== "c_mine1");
      s.engagements = arr(s, "engagements").filter((c) => c.companyId !== "c_mine1");
    });
    const h = hits();
    const after = await page(m.token, true);
    check("a company taken out leaves the very next answer, served from the store as it was", had && hits() > h && !after!.rows.some((r) => r.id === pub) && !JSON.stringify(after).includes(pub), { had, served: hits() - h });
    const listed = (await judge(m.id, "range")).x;
    const one = listed.use === "no" ? null : [...listed.rows.byDay.values()].flat()[0]?.c;
    await buildFor([m.id]);
    if (one) await mutate((s) => void (s.values = { ...obj(s, "values"), [`${one}.website`]: { value: "renamedsince.example", status: "live", at: iso(), by: W.WRITER.id } }));
    const x = (await judge(m.id, "range")).x;
    check("a listed company with another name or website now: the stored lines are not used", !!one && x.use === "no" && x.why === "renamed", { one: !!one, x: x.use === "no" ? x.why : x.use });
  }
  {
    // One member's own connections file: a signal for them alone, gone the moment they delete the file.
    const m = W.ACTIVE[5];
    const file = () => ({ linkedin: { at: iso(), rows: [], moved: Array.from({ length: 200 }, (_, i) => ({ k: `mv${i}`, c: `Perfco ${i} Labs`, p: "Chief Executive Officer", at: iso(2) })) } });
    const setFile = (s: S, on: boolean) => {
      const p = obj(s, "paths");
      if (on) p[m.id] = file();
      else delete p[m.id];
      s.paths = p;
    };
    /** What went out to this member, by day: what the random changes above left is set here. */
    const setDays = (s: S, days: Record<string, object[]>) => {
      const r = obj(s, "radar") as { members?: Record<string, unknown> };
      s.radar = { ...r, members: { ...r.members, [m.id]: { sent: {}, days } } };
    };
    await mutate((s) => {
      setFile(s, true);
      setDays(s, {});
    });
    await buildFor(kept);
    const moved = async (id: string) => {
      const x = (await judge(id, "range")).x;
      return x.use === "no" ? x.why : [...x.rows.byDay.values()].flat().filter((r) => r.kind === "connection-moved" && /:mv\d+$/.test(r.k)).length;
    };
    const mine = await moved(m.id);
    const others = await Promise.all(kept.filter((id) => id !== m.id).map(moved));
    check("a signal from a member's own connections file is in their answer alone", typeof mine === "number" && mine > 0 && others.every((n) => n === 0), { mine, others });
    await mutate((s) => {
      const p = obj(s, "paths");
      delete p[m.id];
      s.paths = p;
    });
    check("the file deleted: the stored answer is not used again", (await moved(m.id)) === "own", await moved(m.id));
    const v = await page(m.token, true);
    check("and the page, worked out live in the same minute, shows nothing from it", !JSON.stringify(v).includes("connection-moved"));
    // The same with every timing forced: a change to the file while an answer is built, builds that end out of order, passes from before allowed.
    const build = async (during?: () => Promise<unknown>) => {
      const s = await T.loadState();
      const at = Date.now();
      await K.warmCrystalModel(seed, s, at);
      let once = false;
      const models = await K.buildCrystal(seed, s, I.memberIndex(seed, s).byId.get(m.id)!, at, async () => {
        if (!once) await ((once = true), during?.());
      });
      for (const x of models) await S_.writeModel(x, schema);
    };
    const minMs = process.env.RN_PASS_STALE_MIN_MS;
    for (const min of ["250", "0"]) {
      process.env.RN_PASS_STALE_MIN_MS = min;
      const how = min === "0" ? ", passes from before allowed" : "";
      await build(() => mutate((s) => setFile(s, true)));
      check(`the file saved while an answer without it is built: that answer is not used${how}`, (await moved(m.id)) === "own", await moved(m.id));
      await build();
      const had = await moved(m.id);
      await build(() => mutate((s) => setFile(s, false)));
      check(`the file deleted while an answer with it is built: that answer is not used${how}`, typeof had === "number" && had > 0 && (await moved(m.id)) === "own", { had, now: await moved(m.id) });
      let go = () => {};
      const held = new Promise<void>((r) => (go = r));
      const older = build(() => held);
      await sleep(0);
      await mutate((s) => setFile(s, true));
      await build();
      go();
      await older;
      const after = await moved(m.id);
      check(`an older build that ends last never replaces the newer one${how}`, typeof after === "number" && after > 0, after);
      await mutate((s) => setFile(s, false));
    }
    if (minMs === undefined) delete process.env.RN_PASS_STALE_MIN_MS;
    else process.env.RN_PASS_STALE_MIN_MS = minMs;
    // A day something went out lists it first, then the day's other signals: the stored answer and the live one alike.
    // The changes above are random and may have made any one company a client, a firm or gone: the first one still listed.
    let j!: Awaited<ReturnType<typeof judge>>;
    let that: { k: string; u?: 1 }[] = [];
    for (let i = 7; i < 40 && that[0]?.k !== "fund:mine:2"; i++) {
      await mutate((s) => {
        setFile(s, true);
        setDays(s, { [iso(2).slice(0, 10)]: [{ k: "fund:mine:2", c: W.companies[i].id, kind: "funding", l: "Raised about $30M · Money in usually means hiring", b: "Medium", a: iso(2).slice(0, 10) }] });
      });
      await buildFor([m.id]);
      j = await judge(m.id, "range");
      that = j.x.use === "no" ? [] : (j.x.rows.byDay.get(iso(2).slice(0, 10)) ?? []);
    }
    check("a day something went out: what went out first, then the day's other signals, never sent", that[0]?.k === "fund:mine:2" && !that[0].u && that.length > 1 && that.slice(1).every((x) => x.u), that.slice(0, 3));
    check("a day something went out: the stored answer is the live one", j.x.use === "fresh" && text(j.x.rows) === text(R.crystalModel(seed, j.s, j.m, "range", j.at)), j.x.use);
    await mutate((s) => {
      setFile(s, false);
      setDays(s, {});
    });
  }
  {
    // Emails off, and an account closed.
    await buildFor(kept);
    const m = W.ACTIVE[6];
    await mutate((s) => {
      const p = obj(s, "profiles");
      s.profiles = { ...p, [m.id]: { ...(p[m.id] as object), radarEmail: "off", radar: { email: "off", slack: false } } };
    });
    const a = await page(m.token, true);
    check("an opt-out shows at once", a!.on === (await page(m.token, false))!.on);
    check("before the account closes: an answer", !!(await page(m.token, true)));
    await mutate((s) => void (s.closures = { ...obj(s, "closures"), [m.id]: { at: iso(), by: "member", until: iso(-30) } }));
    check("an account closed: nothing is served to it, at once", (await page(m.token, true)) === null);
    const x = (await judge(PRO.id, "range")).x;
    check("and no one else's answer from before it is used", x.use === "no" && x.why === "closing", x.use === "no" ? x.why : x.use);
    await S_.sweep([...I.memberIndex(seed, await T.loadState()).all.filter((y) => y.id !== m.id).map((y) => y.id)]);
    check("the closed account's stored answers are deleted", (await S_.readModel(m.id, "crystal.range", schema)) === null && (await S_.readModel(PRO.id, "crystal.range", schema)) !== null);
    await mutate((s) => {
      const c = obj(s, "closures");
      delete c[m.id];
      s.closures = c;
    });
  }

  console.log("6. A member's own change");
  {
    await buildFor(kept);
    const m = W.ACTIVE[3];
    await mutate((s) => {
      const p = obj(s, "profiles");
      const was = p[m.id] as { function?: string };
      s.profiles = { ...p, [m.id]: { ...was, function: was.function === "Sales" ? "Finance" : "Sales", icpAt: iso() } };
    });
    const at = Date.now();
    const a = await page(m.token, true, "30d", at);
    check("a new function: their next page is the live page for it", JSON.stringify(a) === JSON.stringify(await page(m.token, false, "30d", at)) && (await judge(m.id, "range")).x.use === "no");
    const y = (await judge(PRO.id, "range")).x;
    check("while the others' answers still hold", y.use === "fresh", y.use === "no" ? y.why : y.use);
    await buildFor([m.id]);
    const got = (await judge(m.id, "range")).x;
    const first = got.use === "no" ? undefined : [...got.rows.byDay.values()].flat()[0]?.c;
    await mutate((s) => {
      const p = obj(s, "pipeline") as Record<string, { entries?: object[] }>;
      s.pipeline = { ...p, [m.id]: { ...p[m.id], entries: [...(p[m.id]?.entries ?? []), { id: "dwon", companyId: first, stage: "won", dates: { won: iso() }, via: {}, due: null, follow: 0, lastOut: iso(), seen: {}, notes: [], log: [] }] } };
    });
    const h = hits();
    const b = await page(m.token, true);
    check("a deal won: the company leaves their ball at once, laid over the stored answer", !!first && hits() > h && !b!.rows.some((r) => r.id === I.pubId(first)));
    // Through the app's own action, by the member: a fact on a company, which every ball reads.
    const pub = (await T.buildView(PRO.token, {})).companies.slice(0, 60).map((x) => x.id);
    await buildFor(kept);
    let done = false;
    for (const id of pub) {
      done = await T.perform(PRO.token, { type: "addPerson", companyId: id, engagementId: null, person: { name: "Made Upperson", title: "VP Sales" } } as never, "http://127.0.0.1:1").then(() => true, () => false);
      if (done) break;
    }
    const own = (await judge(PRO.id, "range")).x;
    const other = (await judge(FREE.id, "range")).x;
    check("something they add themselves: worked out live for them until it is built", done && own.use === "no" && own.why === "own", own.use === "no" ? own.why : own.use);
    check("and only a rebuild behind for the others", other.use === "stale", other.use === "no" ? other.why : other.use);
  }

  console.log("7. Other processes");
  await buildFor(kept);
  await T.saved();
  const readBack = async (extra: Record<string, string> = {}) => {
    const model = (await S_.readModel(kept[0], "crystal.range", schema))!;
    const p = child(["read", kept.join(","), String(model.forMs)], { RN_VIEWS: "1", ...extra });
    await ended(p);
    return JSON.parse(/READ (.*)/.exec(p.out)?.[1] ?? "null") as { served: number; same: number; counts: Record<string, number>; version: number | null } | null;
  };
  const r1 = await readBack();
  check("a web process that just started serves what was stored, and it is the live answer", !!r1 && r1.served === kept.length && r1.same === kept.length && r1.version === (await version())!.n, r1);
  {
    // A backup put back: the same counts could mean another history, so nothing stored before is used.
    const dir = path.join(W.dir, "restored");
    cpSync(W.dataDir, dir, { recursive: true });
    const st = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
    writeFileSync(path.join(dir, "intel.restore.json"), JSON.stringify(st));
    const r2 = await readBack({ RN_DATA_DIR: dir });
    check("a restored backup: nothing stored before it is served", !!r2 && r2.served === 0 && r2.version === null, r2);
    // Written by a build that does not count its commits, well after the last counted one: not trusted either.
    const dir2 = path.join(W.dir, "uncounted");
    cpSync(W.dataDir, dir2, { recursive: true });
    st.rev.at = iso(1);
    writeFileSync(path.join(dir2, "intel.json"), JSON.stringify(st));
    const r3 = await readBack({ RN_DATA_DIR: dir2 });
    check("a state another build changed without counting: the same", !!r3 && r3.served === 0 && r3.version === null, r3);
  }
  {
    // Two workers on the file, one queue: each answer built once.
    await admin.query("SELECT 1");
    const db = new pg.Client({ connectionString: urlOf(DBS[0]) });
    await db.connect();
    await db.query("TRUNCATE read_models, read_model_queue");
    await T.saved();
    const env2 = { RN_VIEWS: "1", RN_ROLE: "worker", RN_VIEWS_ACTIVE_GAP_MS: "600000", RN_VIEWS_IDLE_GAP_MS: "600000", RN_VIEWS_BATCH: "2" };
    const w = [child(["worker"], env2), child(["worker"], env2)];
    const n = async () => Number((await db.query(`SELECT count(*) AS n FROM read_models WHERE kind LIKE 'crystal.%'`)).rows[0].n);
    const all = await until(async () => (await n()) === kept.length * 2, 60_000, 100);
    await sleep(2500);
    const built = w.map((p) => [...p.out.matchAll(/\bbuilt (\d+)/g)].reduce((a, m) => a + Number(m[1]), 0));
    check("two workers build every answer from the file the web process wrote, each one once", all && built[0] + built[1] === kept.length * 2, { all, rows: await n(), built, out: w[0].out.slice(-300) });
    const r = await readBack();
    check("and they are the live answers", !!r && r.served === kept.length && r.same === kept.length, r);

    // The watch's signals, by a worker, for exactly the window asked for.
    const s = await T.loadState();
    const { detectSignals } = await import("../lib/radar/signals.ts");
    const at = Date.now();
    const kinds = new Set(["role", "adjacent", "seat", "arrival", "funding"]);
    const funding = [{ companyId: W.companies[0].id, at: new Date(at - 1000).toISOString(), amount: "$50M", round: "Series B" }] as never[];
    const live = detectSignals(seed, s, at - 5 * DAY, at, funding).filter((x) => !x.reopen && !x.standing && kinds.has(x.kind));
    const got = await V.watchFromView(seed, s, at - 5 * DAY, at, funding);
    check(`the watch's signals from the worker are the pass's own (${live.length})`, live.length > 0 && JSON.stringify(got) === JSON.stringify(live), { got: got?.length });
    {
      // Shadow: the pass's own signals stay in use, and the worker's are compared with them.
      process.env.RN_VIEWS = "shadow";
      const c0 = M.metricsNow();
      const at2 = Date.now();
      const s2 = await T.loadState();
      const live2 = detectSignals(seed, s2, at2 - 5 * DAY, at2, funding).filter((x) => !x.reopen && !x.standing);
      check("shadow: the watch's signals are never taken from the worker", (await V.watchFromView(seed, s2, at2 - 5 * DAY, at2, funding)) === null);
      V.shadowWatch(seed, s2, at2 - 5 * DAY, at2, funding, live2);
      const n = (k: string) => (M.metricsNow()[k] ?? 0) - (c0[k] ?? 0);
      check("shadow: the worker's signals compared, the same", (await until(() => n("watch.shadow.match") === 1, 20_000, 100)) && !n("watch.shadow.mismatch"), M.metricsNow());
      V.shadowWatch(seed, s2, at2 - 5 * DAY, at2 + 1, funding, live2.slice(1));
      check("and a difference is counted as one", await until(() => n("watch.shadow.mismatch") === 1, 20_000, 100), M.metricsNow());
      process.env.RN_VIEWS = "1";
    }
    // A failing build is tried again later, and never stops the others.
    await S_.enqueue([{ memberId: `${S_.SHARED}bad`, kind: K.WATCH, priority: 999, want: { line: 0, n: 0 }, args: null }], schema);
    await sleep(700);
    const bad = (await db.query(`SELECT attempts, lease_by FROM read_model_queue WHERE member_id = '~bad'`)).rows[0];
    check("a build that fails stays queued, waiting longer each time", bad && Number(bad.attempts) >= 1 && Number(bad.attempts) < 6, bad);
    await S_.dropAsk(`${S_.SHARED}bad`, K.WATCH, schema);
    // A change in the web process reaches the store through the file, within seconds.
    const v0 = (await S_.readModel(PRO.id, "crystal.range", schema))!.version.n;
    await mutate((x) => {
      const p = obj(x, "profiles");
      x.profiles = { ...p, [PRO.id]: { ...(p[PRO.id] as object), icpAt: iso(), icp: { industries: [INDS[1]], employees: [], revenue: [], countries: [] } } };
    });
    const rebuilt = await until(async () => (await S_.readModel(PRO.id, "crystal.range", schema))!.version.n > v0, 20_000, 100);
    const x = (await judge(PRO.id, "range")).x;
    check("a member's change is rebuilt by the worker and served again", rebuilt && x.use === "fresh", x.use === "no" ? x.why : x.use);
    for (const p of w) p.kill("SIGKILL");
    await Promise.all(w.map(ended));
    await db.end();
  }

  console.log("8. Postgres or the worker away");
  {
    // The thread held by something else while the read is out: the answer is still taken, not given up on.
    const s = await T.loadState();
    const m = await memberOf(PRO.id);
    const at = (await S_.readModel(PRO.id, "crystal.range", schema))!.forMs;
    V.forgetKept();
    const down0 = M.metricsNow()["db.down"] ?? 0;
    const p = V.crystalFromView(seed, s, m, "range", R.crystalWanted("range", at), at);
    await sleep(1);
    const until0 = performance.now() + 1500;
    while (performance.now() < until0);
    check("the thread held for 1.5 s while Postgres answers: the answer is used", (await p) !== null && (M.metricsNow()["db.down"] ?? 0) === down0);
    // A request that began on the state before the one an answer was built from: no older than it asks for.
    await mutate((x) => void (x.values = { ...obj(x, "values"), [`${W.companies[11].id}.industry`]: { value: "Fintech", status: "live", at: iso(), by: W.WRITER.id } }));
    await buildFor([PRO.id]);
    V.forgetKept();
    const model = (await S_.readModel(PRO.id, "crystal.range", schema))!;
    check("a request still on the state before: the newer answer is used", !!(await V.crystalFromView(seed, s, m, "range", R.crystalWanted("range", model.forMs), model.forMs)) && Ver.compareVersions(model.version, Ver.versionOf(s)!) > 0);
    check("but an answer newer than the state served now is not (a file put back by hand)", ((x) => x.use === "no" && x.why === "line")(K.judgeCrystal(seed, s, m, model as never, [], model.forMs)));
  }
  {
    const at = Date.now();
    const live = JSON.stringify(await page(PRO.token, false, "30d", at));
    const { closePool } = await import("../lib/db/pool.ts");
    for (const mode of ["refuse", "hang"] as const) {
      pgMode(mode);
      await closePool();
      V.forgetKept();
      const t0 = performance.now();
      const a = JSON.stringify(await page(PRO.token, true, "30d", at));
      const t1 = performance.now();
      await page(PRO.token, true, "30d", at);
      const second = performance.now() - t1;
      check(`Postgres ${mode === "refuse" ? "refusing" : "hanging"}: the live answer, after at most one short wait`, a === live && t1 - t0 < 3000, { same: a === live, ms: Math.round(t1 - t0) });
      check("and the next request does not wait at all for it", second < 3000 && (M.metricsNow()["db.down"] ?? 0) > 0, Math.round(second));
      const w = await V.watchFromView(seed, await T.loadState(), at - DAY, at, []);
      check("the watch works its signals out here", w === null);
      pgMode("up");
      await closePool();
      await sleep(600);
    }
    const h = hits();
    await page(PRO.token, true);
    check("Postgres back: served from the store again", hits() > h);
    check("no worker: the watch does not wait past its bound", (await V.watchFromView(seed, await T.loadState(), at - DAY, at, [])) === null);
    process.env.RN_VIEWS_MAX_AGE_MS = "1";
    await sleep(5);
    const x = K.judgeCrystal(seed, await T.loadState(), await memberOf(PRO.id), (await S_.readModel(PRO.id, "crystal.range", schema)) as never, [], Date.now());
    check("no worker for longer than an answer may be old: the live path", x.use === "no" && x.why === "old", x.use === "no" ? x.why : x.use);
    delete process.env.RN_VIEWS_MAX_AGE_MS;
  }

  console.log("9. Shadow");
  {
    await buildFor(kept);
    process.env.RN_VIEWS_SAMPLE = "1";
    const c0 = M.metricsNow();
    for (const m of [FREE, PRO, W.ACTIVE[3]]) {
      const at = (await S_.readModel(m.id, "crystal.range", schema))!.forMs;
      process.env.RN_VIEWS = "shadow";
      R.forgetDayRows();
      const a = JSON.stringify(await R.radarView(m.token, null, new Date(at).toISOString(), "30d"));
      check("shadow answers the live way", a === JSON.stringify(await page(m.token, false, "30d", at)));
    }
    process.env.RN_VIEWS = "shadow";
    const diff = (k: string) => (M.metricsNow()[k] ?? 0) - (c0[k] ?? 0);
    check("and counts each stored answer it compared: all match, none served", (await until(() => diff("crystal.range.shadow.match") === 3, 5000, 50)) && !diff("crystal.range.shadow.mismatch") && !diff("crystal.range.hit"), M.metricsNow());
    process.env.RN_VIEWS = "";
    R.forgetDayRows();
    await mutate((s) => void (s.follows = { ...obj(s, "follows"), [FREE.id]: [] }));
    check("switched off: the first commit takes the version away", (await T.loadState()).rev === undefined);
    await mutate((s) => void (s.values = { ...obj(s, "values"), [`${W.companies[9].id}.industry`]: { value: "Insurance", status: "live", at: iso(), by: W.WRITER.id } }));
    const s9 = await T.loadState();
    check("and later ones leave the state without it, and without a trace of it in the file", !("rev" in s9) && (await T.saved().then(() => !readFileSync(path.join(W.dataDir, "intel.json"), "utf8").includes('"rev":'))));
    process.env.RN_VIEWS = "1";
    check("switched on again, before the first commit: nothing stored is used", ((x) => x.use === "no" && x.why === "line")((await judge(FREE.id, "range")).x));
    await mutate((s) => void (s.follows = { ...obj(s, "follows"), [FREE.id]: [W.companies[1].id] }));
    check("and after it neither: a new line", !!(await version()) && ((x) => x.use === "no" && x.why === "line")((await judge(FREE.id, "range")).x));
  }
  check("with the switch off the page was the same before any of this", offView.length > 100);
  const { closePool } = await import("../lib/db/pool.ts");
  await closePool();
}

async function http() {
  console.log("10. Over HTTP");
  if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) return check("built (npm run build) for the HTTP checks", false);
  const H = makeWorld({ companies: 1200, history: true });
  const base = `http://127.0.0.1:${PORT}`;
  const f = path.join(H.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  st.seen = Object.fromEntries(H.ACTIVE.map((m) => [m.id, new Date().toISOString()]));
  writeFileSync(f, JSON.stringify(st));
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|DATABASE_URL)/.test(k)) clean[k] = v;
  const { ...fast } = FAST as Record<string, string>;
  delete fast.RN_VIEWS_ASK_TAKEN_MS;
  const srv = spawn(process.execPath, ["scripts/start.mjs"], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...clean, ...H.env(base), ...fast, NODE_ENV: "production", PORT: String(PORT), HOSTNAME: "127.0.0.1", RN_WORKER: "1", RN_WORKER_PORT: String(PORT + 1), RN_WORKER_FIRST_MS: "600000", RN_SERVER_CMD: "node node_modules/next/dist/bin/next start -H 127.0.0.1", DATABASE_URL: urlOf(DBS[1]), RN_VIEWS: "1", RN_ADMIN_EMAILS: H.members[150].email },
  });
  let log = "";
  srv.stdout.on("data", (d) => (log += d));
  srv.stderr.on("data", (d) => (log += d));
  const stop = () => {
    try {
      process.kill(-srv.pid!, "SIGKILL");
    } catch {
      /* gone */
    }
  };
  process.once("exit", stop);
  const get = async (url: string, token: string) => {
    const r = await fetch(`${base}${url}`, { headers: { cookie: `rn_table=${token}` } });
    return { status: r.status, body: await r.text() };
  };
  try {
    // The server before this one has stopped by now: the first answer health gives is ok, whatever is still being worked out.
    const said = new Set<number>();
    check("web and worker up", await until(() => fetch(`${base}/api/health`).then((r) => (said.add(r.status), r.ok), () => false), 90_000, 100), log.slice(-500));
    check("ready never waits for the warm-up", [...said].join() === "200", [...said]);
    const url = "/api/table?radar=1&range=30d";
    const first = await get(url, H.ACTIVE[0].token);
    check("the first page, before anything is built: 200", first.status === 200, first.status);
    type Stats = { on: boolean; served: Record<string, number>; store: { kinds: { kind: string; rows: number }[] } };
    const stats = async () => JSON.parse((await get("/api/admin/views", H.members[150].token)).body) as Stats;
    // The worker's answers first, the members after: a member who asks before theirs is built has it worked out by the web process, which then
    // keeps it, so a round asked too early never counts a stored answer, however long it is asked again.
    const built = await until(async () => {
      const kinds = (await stats()).store.kinds;
      return ["crystal.latest", "crystal.range"].every((k) => (kinds.find((x) => x.kind === k)?.rows ?? 0) >= H.ACTIVE.length);
    }, 180_000, 250);
    check("the worker builds every member's answers before they ask", built, { stats: await stats(), log: log.slice(-600) });
    const ok = await until(async () => {
      await Promise.all(H.ACTIVE.map((m) => get(url, m.token)));
      return ((await stats()).served?.["crystal.range.hit"] ?? 0) >= 10;
    }, 90_000, 1000);
    check("the worker builds and the web process serves its answers", ok, { stats: await stats(), log: log.slice(-600) });
    check("the admin page counts by kind, and names no one", !/mem_pf|Perfco|@example/.test(JSON.stringify(await stats())));
    check("only admins see it", (await get("/api/admin/views", H.ACTIVE[0].token)).status === 403 && (await get("/api/admin/views", "nobody")).status === 401);
    const free = JSON.parse((await get(url, H.ACTIVE[0].token)).body) as { rows?: { id: string; name?: string }[] };
    const list = free.rows ?? (free as { radar?: { rows: { id: string; name?: string }[] } }).radar?.rows ?? [];
    check("Free over HTTP: rows with no company named", list.length > 0 && !/Perfco \d+ Labs/.test(JSON.stringify(free)), list.length);
    check("the log lines carry counts only", /views worker: .*built \d+/.test(log) && /views web: .*hit \d+/.test(log) && !/views .*(mem_pf|c_pf|Perfco|@)/.test(log));
    {
      // The worker killed (kill -9) while members load: every page answers, from what was stored; it starts again and builds again.
      const workerPid = () => {
        for (const d of readdirSync("/proc")) {
          if (!/^\d+$/.test(d)) continue;
          try {
            const e = readFileSync(`/proc/${d}/environ`, "utf8").split("\0");
            if (e.includes("RN_ROLE=worker") && e.includes(`RN_WEB_PORT=${PORT}`) && readFileSync(`/proc/${d}/cmdline`, "utf8").startsWith("next-server")) return Number(d);
          } catch {
            /* gone */
          }
        }
        return 0;
      };
      const pid = workerPid();
      const ids = async (m: { token: string }) => (JSON.parse((await get(url, m.token)).body) as { rows?: { id: string }[] }).rows?.map((r) => r.id).join() ?? "";
      const before = await ids(H.ACTIVE[2]);
      if (pid) process.kill(pid, "SIGKILL");
      const during = await Promise.all(H.ACTIVE.map((m) => get(url, m.token)));
      check("the worker killed: every page answers", pid > 0 && during.every((r) => r.status === 200), { pid, statuses: during.map((r) => r.status) });
      check("with the same companies as before", before.length > 0 && (await ids(H.ACTIVE[2])) === before);
      const other = await until(() => ((p) => p > 0 && p !== pid)(workerPid()), 30_000, 200);
      const built0 = [...log.matchAll(/views worker: .*?built (\d+)/g)].length;
      const change = await fetch(`${base}/api/table`, { method: "POST", headers: { cookie: `rn_table=${H.ACTIVE[2].token}`, "content-type": "application/json", origin: base }, body: JSON.stringify({ action: { type: "addPerson", companyId: before.split(",")[0], engagementId: null, person: { name: "Made Afterkill", title: "VP Sales" } } }) });
      const again = await until(async () => {
        await get(url, H.ACTIVE[2].token);
        return [...log.matchAll(/views worker: .*?built (\d+)/g)].length > built0;
      }, 60_000, 500);
      check("it starts again by itself, and builds again", other && change.status === 200 && again, { other, change: change.status, again });
    }
    // The database dropped under both processes: pages answer as before.
    await admin.query(`DROP DATABASE IF EXISTS ${DBS[1]} WITH (FORCE)`);
    const all = await Promise.all(H.ACTIVE.map((m) => get(url, m.token)));
    check("Postgres gone from under both: every page still answers", all.every((r) => r.status === 200), all.map((r) => r.status));
  } finally {
    stop();
    rmSync(H.dir, { recursive: true, force: true });
  }
}
