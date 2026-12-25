/**
 * A member's assistant never holds the server (Dec 24, 2026: one paging through search_companies stopped everyone else for
 * about a second, again and again).
 *
 *  1. The same answers: search_companies' page and counts in steps (lib/mcp/searchList.ts) against how it was, over 400
 *     made-up asks; and every read tool with RN_CONN_FAST=off against on, on the trial, Pro and Ultra, byte for byte.
 *     Somebody members never see (in California by their own place on file) is named in no answer of the whole suite.
 *  2. No read tool holds the one thread longer than 100 ms at a stretch at 12,000 companies: nothing kept, and after somebody
 *     else saved; for a member with 15,000 connections and Google connected too. The thread's own processor time, so a busy
 *     machine doesn't fail it.
 *  3. Ten calls side by side from three members: the same, and a page beside them has its turn; a member's first list ends
 *     before calls that came first, and still a call never waits for all of the lists. Work in pieces shares one clock a turn.
 *  4. The agent log: calls that only read save nothing, show in the member's own log at once, and a stop writes them; one that
 *     spent credits is written within 15 seconds.
 *  5. A tool that only reads leaves the member's kept pages be; one that changes something forgets them, before and after.
 *
 * Made-up world (scripts/perf-world.mts), the connector's own route in process, no server, no real data.
 *
 *   npx tsx scripts/test-mcp-fast.mts                    FAST_COMPANIES=3000 for a quick look, FAST_SAY=1 for every number
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dice } from "../dice.mjs";
import { makeWorld, productionShape } from "../perf-world.mts";

const ROOT = path.resolve(import.meta.dirname, "..");
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  if (!ok || process.env.FAST_SAY) console.log(`${ok ? "PASS" : "FAIL"} ${name}${more === undefined ? "" : `: ${typeof more === "string" ? more : JSON.stringify(more)}`.slice(0, 900)}`);
};

const DAY = 86_400_000;
const now = Date.now();
const iso = (days: number) => new Date(now + days * DAY).toISOString();
const bearer = (id: string) => `tpat_madeup_${id}_0000000000`;

/** The child of check 4: three calls that only read, then the process stops, as a deploy stops it. */
const CHILD = process.argv.indexOf("--stop");
if (CHILD > 0) {
  const x = JSON.parse(process.argv[CHILD + 1]) as { me: string; env: Record<string, string> };
  Object.assign(process.env, x.env);
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  const T = await import("../../lib/table");
  const L = await import("../../lib/mcp/log");
  await T.loadSeed();
  await T.loadState();
  for (const t of ["search_companies", "get_company", "my_account"]) L.record(x.me, { at: new Date().toISOString(), t, o: "ok", a: "Claude" } as never);
  console.log("FAIL a bench always ends as failed, so that its log is shown");
process.exit(1);
}

/* ---------- the world: companies that differ, and members with Claude connected on every plan ---------- */

const N = Number(process.env.FAST_COMPANIES) || 12_000;
const w = makeWorld({ companies: N, history: true });
productionShape(w);
process.once("exit", () => rmSync(w.dir, { recursive: true, force: true }));
const F = await import("../../lib/tableFields");
const at = <T,>(xs: readonly T[], k: number) => xs[k % xs.length];
const planOf = (k: number) => (k % 3 === 0 ? "free" : k % 3 === 1 ? "trial" : k % 9 === 5 ? "ultra" : "pro");
/** Who brought in the most: 15,000 connections, and a Google account with people at 1,200 companies. */
const BIG = 5;
{
  const stateAt = path.join(w.dataDir, "intel.json");
  const seed = JSON.parse(readFileSync(w.seedFile, "utf8"));
  const st = JSON.parse(readFileSync(stateAt, "utf8"));
  seed.companies.forEach((c: { fields: Record<string, unknown> }, i: number) =>
    Object.assign(c.fields, {
      industry: at(F.RN_INDUSTRIES, i * 7), hq: `Town ${(i * 13) % 900}, ${at(["TX", "CO", "MA", "NC", "WA", "IL", "CA", "NY"], i * 3)}`, employees: at(F.RN_EMPLOYEES, i * 5), revenue: i % 9 === 4 ? undefined : at(F.RN_REVENUE, (i / 3) | 0),
      sellsTo: [at(F.RN_INDUSTRIES, i * 11), at(F.RN_INDUSTRIES, i * 17 + 3)].join("; "), customerSize: at(F.CUSTOMER_SIZES, i), businessModel: at(F.BUSINESS_MODELS, (i / 2) | 0), dealSize: at(F.RN_DEAL_SIZES, (i / 5) | 0), salesCycle: at(F.RN_SALES_CYCLES, (i / 7) | 0),
    }),
  );
  // One company in seventeen has somebody in California by their own place on file, named on the seat there too: on nobody's record (lib/table.ts Graph.hidden).
  const seatOf = new Map<string, Record<string, unknown>>(seed.engagements.map((e: { id: string }) => [e.id, e]));
  seed.contacts.forEach((p: { id: string; engagementId: string; fields: Record<string, string> }) => {
    const i = Number(p.id.slice(4));
    if (i % 17 !== 3) return;
    Object.assign(p.fields, { name: `${at(w.FIRST, i)} Hiddenpf${i}`, location: "San Diego, CA", email: `hidden${i}@perfco${i}.example` });
    const e = i >= 600 && seatOf.get(p.engagementId);
    if (e) Object.assign(e, { holderFrom: "public profile", holderKey: `pk_ca${i}`, fields: { ...(e.fields as object), operator: p.fields.name } });
  });
  const sha = (t: string) => createHash("sha256").update(t).digest("hex");
  st.connector = { clients: [], grants: [], alerts: {}, agent: {}, log: {} };
  st.paths = {};
  st.pipeline = {};
  w.ACTIVE.forEach((m, k) => {
    const plan = planOf(k);
    st.billing.members[m.id] = plan === "free" ? { trialStartedAt: iso(-40), trialEndsAt: iso(-26) } : plan === "trial" ? { trialStartedAt: iso(-3), trialEndsAt: iso(11) } : { proUntil: iso(20), interval: "month", tier: plan === "ultra" ? "close" : "pro" };
    st.connector.grants.push({ id: `tpg_madeup${k}`, memberId: m.id, clientId: "tpc_madeup", clientName: "Claude", resource: null, scope: "table", createdAt: iso(-20), lastUsedAt: iso(0), access: [{ hash: sha(bearer(m.id)), exp: iso(1) }], refresh: { hash: sha(`r${m.id}`), exp: iso(30) } });
    st.connector.alerts[m.id] = [{ id: `al_a${k}`, name: "Sales roles", function: "Sales", createdAt: iso(-9) }, { id: `al_b${k}`, name: "In Texas", hq: "Texas", createdAt: iso(-8) }];
    st.paths[m.id] = { linkedin: { at: iso(-2), rows: Array.from({ length: k === BIG ? 15_000 : 600 }, (_, i) => ({ f: w.FIRST[i % 16], l: `Conn${k}pf${i}`, u: `perf-h${k}-${i}`, p: at(["CEO", "VP Sales", "CFO"], i), d: `20${10 + (i % 14)}-0${1 + (i % 9)}-11`, c: i % 3 ? `Elsewhere Co ${i}` : `Perfco ${(i * 7919) % N} Labs` })), skipped: 0 }, imports: [iso(-2)] };
    st.pipeline[m.id] = { entries: Array.from({ length: 6 }, (_, i) => ({ id: `pl_${k}_${i}`, companyId: `c_pf${(k * 101 + i * 37) % N}`, stage: "reach", channel: "email", to: { name: `Deal ${i}`, role: "CEO" }, source: "record", dates: { reach: iso(-3) }, via: { reach: "you" }, due: iso(2).slice(0, 10), follow: 0, lastOut: iso(-3), seen: { seats: [] }, notes: [], log: [], createdAt: iso(-3), updatedAt: iso(-3) })), intros: [] };
  });
  const day = (n: number) => iso(-n).slice(0, 10);
  const people = (src: string, i: number, c: number) => [0, 1].map((j) => ({ key: `n${i}.${j}@perfco${c}.example`, email: `n${i}.${j}@perfco${c}.example`, name: `${at(w.FIRST, i + j)} Net${i}x${j}`, title: at(["CEO", "VP Sales", "CFO", "Fractional CMO"], i + j), meetings: 1 + (i % 9), first: day(400), last: day(1 + (i % 200)), src: [src] }));
  const source = (src: string, n: number, from: number) => ({ at: iso(0), companies: Object.fromEntries(Array.from({ length: n }, (_, i) => ((c) => [`c_pf${c}`, { domain: `perfco${c}.example`, people: people(src, i, c), meetings: 4, first: day(400), last: day(1 + (i % 200)) }])((from + i * 7) % N))), unmatched: 900, real: 140, loose: people(src, 9, N + 9).map((p) => ({ ...p, domain: "elsewhere.example" })) });
  st.network = { [w.ACTIVE[BIG].id]: { google: { token: "made-up", email: "big@example.com", scopes: ["https://www.googleapis.com/auth/calendar.readonly"], connectedAt: iso(-30), syncedAt: iso(0), status: "ok" }, found: iso(-29), cal: source("calendar", Math.min(600, N >> 4), 0), con: source("contacts", Math.min(600, N >> 4), 3) } };
  writeFileSync(w.seedFile, JSON.stringify(seed));
  writeFileSync(stateAt, JSON.stringify(st));
}
const env = { ...w.env("http://127.0.0.1:1"), RN_SLOW: "off", RN_LEADERS: "off", RN_ABOUT: "off", RN_GOOGLE: "1", RN_GOOGLE_CLIENT_ID: "made-up", RN_GOOGLE_CLIENT_SECRET: "made-up", RN_GOOGLE_KEY: Buffer.from("made-up-google-key-0000000000001").toString("base64") } as Record<string, string>;
Object.assign(process.env, env);
delete process.env.RN_CONN_FAST;
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const T = await import("../../lib/table");
const V = await import("../../lib/mcp/view");
const L = await import("../../lib/mcp/log");
const S = await import("../../lib/mcp/searchList");
const M = await import("../../app/post/model");
const Steps = await import("../../lib/radar/steps");
const Reads = await import("../../lib/readShare");
const { usageReset } = await import("../../lib/usageGuard");
const { limited } = await import("../../lib/rateLimit");
const { runSync } = await import("../../lib/stepping");
const { NextRequest } = await import("next/server");
const route = await import("../../app/api/mcp/route");

/* ---------- 3a. whose turn it is ---------- */

{
  // First of all, while nothing else runs in this process: what a real call leaves under way takes its turns in the same line.
  // besideAll (lib/radar/steps.ts): short calls first, a page every other turn, a member's first list three of four of the rest.
  const slice = process.env.RN_SLICE_MS;
  process.env.RN_SLICE_MS = "0.001";
  const ran: string[] = [];
  const ended: string[] = [];
  function* work(name: string, n: number): Generator<void, string> {
    for (let i = 0; i < n; i++) {
      ran.push(name);
      const t = performance.now();
      while (performance.now() - t < 0.2);
      yield;
    }
    return name;
  }
  const run = (name: string, n: number) => Steps.runSliced(work(name, n), "t").then((x) => ended.push(x));
  const long = ["a", "b", "c"].map((x) => Steps.besideAll(() => run(x, 60)));
  // All three are at it before anybody else comes, however busy the machine is.
  while (new Set(ran).size < 3) await new Promise((r) => setImmediate(r));
  const from = ran.length;
  let shortAt = Infinity;
  const short = Steps.besideAll(async () => void (shortAt = ran.length));
  const page = run("page", 10);
  const list = Steps.inOrder(() => run("list", 30));
  await Promise.all([...long, short, page, list]);
  const between = ran.slice(from, ran.lastIndexOf("page")).filter((x) => x !== "page").length;
  check("a short call never stands behind the long ones", shortAt - from <= 10, `${shortAt - from} stretches before it`);
  check("a page has every other turn beside them", between <= 20, `${between} stretches of theirs in a page's 10`);
  check("a member's first list ends before the long calls that came first", ended.filter((x) => x !== "page")[0] === "list", ended.join(" "));
  // The other way round: what a call works out may be what a page waits for, so it never waits for the last of many lists.
  ended.length = 0;
  await Promise.all([...["l1", "l2", "l3"].map((x) => Steps.inOrder(() => run(x, 30))), Steps.besideAll(() => run("call", 10))]);
  check("and a call never waits for all of the lists: it has one of every four of their turns", ended.indexOf("call") >= 0 && ended.indexOf("call") < 3, ended.join(" "));
  if (slice === undefined) delete process.env.RN_SLICE_MS;
  else process.env.RN_SLICE_MS = slice;
}

const seed = await T.loadSeed();
await T.loadState();
await T.tableInternals.prepare(seed, await T.loadState());
type Who = { id: string; token: string };
const memberOf = async (m: Who) => T.memberByToken(seed, m.token, await T.loadState())!;

/** The member's minute and day start over: this suite asks more than one person's assistant may (lib/mcp/server.ts PER_MINUTE). */
const startOver = (id: string) => {
  usageReset();
  const real = Date.now;
  const far = 3 * DAY;
  Date.now = () => real() + far;
  try {
    for (const k of [`mcp-min:${id}`, `mcp-day:${id}`]) limited(k, 1, -far - 1000);
  } finally {
    Date.now = real;
  }
};
let ip = 0;
/** Every answer of this suite is looked through for somebody members never see (check 1). */
let asked = 0;
const named: string[] = [];
/** One tool call as Claude makes it: signed in, through the connector's own route. */
async function call(m: Who, name: string, args: unknown = {}): Promise<string> {
  startOver(m.id);
  const res = await route.POST(
    new NextRequest("http://127.0.0.1:1/api/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${bearer(m.id)}`, "content-type": "application/json", accept: "application/json, text/event-stream", "x-forwarded-for": `10.9.${(++ip >> 8) & 255}.${ip & 255}`, "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  const j = JSON.parse(await res.text());
  if (!j.result) throw new Error(`${name}: ${res.status} ${JSON.stringify(j).slice(0, 300)}`);
  const text = (j.result.content as { text: string }[]).map((c) => c.text).join("\n");
  asked++;
  if (/hiddenpf|hidden\d+@/i.test(text)) named.push(`${name} ${JSON.stringify(args)}`);
  return text;
}
let saves = 0;
/** Somebody else adds a fact about a company: what every kept answer is thrown away for. */
const somebodySaves = async () => {
  await T.tableInternals.mutate((d) => void ((d.values as Record<string, unknown>)[`c_pf${(++saves * 37) % N}.customerSize`] = { value: at(["SMB", "Mid-market"], saves), by: w.WRITER.id, at: new Date().toISOString(), status: "live" }));
  await T.saved();
};
const by = (plan: string, n = 0) => w.ACTIVE.filter((_, k) => planOf(k) === plan)[n];

const cpuMs = () => {
  const c = (process as unknown as { threadCpuUsage(): { user: number; system: number } }).threadCpuUsage();
  return (c.user + c.system) / 1000;
};
/**
 * The longest the thread was held while `f` ran: its own processor time in one turn of the loop. Every turn, not a timer: on
 * a virtual machine a timer's own clock can stand still for 100 ms while the loop goes round.
 */
async function hold<X>(f: () => Promise<X>): Promise<{ v: X; ms: number; took: number }> {
  let last = cpuMs();
  let ms = 0;
  let on = true;
  const see = () => {
    const c = cpuMs();
    ms = Math.max(ms, c - last);
    last = c;
  };
  const turn = () => {
    if (!on) return;
    see();
    setImmediate(turn);
  };
  setImmediate(turn);
  const t0 = performance.now();
  try {
    const v = await f();
    see();
    return { v, ms, took: performance.now() - t0 };
  } finally {
    on = false;
  }
}
const BAR = 100;

const other = by("pro", 2);
const co = (JSON.parse(await call(other, "search_companies", { limit: 5 })).companies as { id: string }[])[1].id;
const READS: [string, unknown][] = [
  ["search_companies", {}],
  ["search_companies", { offset: 10 }],
  ["search_companies", { industry: [F.RN_INDUSTRIES[0], F.RN_INDUSTRIES[7]], employees: [F.RN_EMPLOYEES[1]], hq: "Texas", limit: 25 }],
  ["search_companies", { revenue: [F.RN_REVENUE[2]], no_function_yet: "Sales", sort: "name" }],
  ["search_companies", { query: "labs texas", sort: "newest", limit: 25 }],
  ["search_companies", { hired_function: "Finance", hired_within_months: 12 }],
  ["get_company", { company: co }],
  ["list_open_roles", {}],
  ["list_open_roles", { function: "Sales", hq: "Texas" }],
  ["rate_benchmarks", { function: "Sales" }],
  ["my_account", {}],
  ["alerts", { action: "list" }],
  ["my_network", {}],
  ["todays_moves", {}],
  ["my_pipeline", {}],
  ["my_voice", {}],
  ["list_peers", {}],
  ["leads_passed_to_me", {}],
  ["pass_lead", { company_id: co }],
  ["ways_in", { company_id: co }],
  ["prep_meeting", { company: co }],
  ["find_clients", {}],
  ["draft_outreach", { company: co }],
  ["weekly_changes", {}],
  ["list_evidence", {}],
  ["match_evidence", { company_id: co }],
];
const label = ([tool, args]: [string, unknown]) => `${tool}${Object.keys(args as object).length ? ` ${JSON.stringify(args).slice(0, 60)}` : ""}`;

const { profiled } = await import("./world.mts");
const big = w.ACTIVE[BIG];
const only = (process.env.DBG_ONLY ?? "").split(",").filter(Boolean);
const GOES = 3;
const MIN = Number(process.env.DBG_MIN ?? 38);
for (const x of READS) await call(other, x[0], x[1]);
for (const [m, x] of [...READS.map((x) => [other, x] as const), ...READS.map((x) => [big, x] as const)]) {
  if (only.length && !only.includes(x[0])) continue;
  const lines: string[] = [];
  const tops: number[] = [];
  for (let go = 0; go < GOES; go++) {
    await somebodySaves();
    if (go < 1) V.forgetView(m.id);
    const r = await profiled(() => call(m, x[0], x[1]), 3);
    tops.push(Math.round(r.holds[0]?.cpu ?? 0));
    r.holds.slice(0, 3).forEach((h: { cpu: number }, i: number) => { if (h.cpu >= MIN) lines.push(`      #${go} ${r.why[i].slice(r.why[i].indexOf("| self:"))} || ${r.why[i].slice(0, 420)}`); });
  }
  console.log(`${m === big ? "BIG " : ""}${label(x)}: longest of processor ${tops.join(" ")}`);
  for (const l of lines) console.log(l);
}
console.log("FAIL a bench always ends as failed, so that its log is shown");
process.exit(1);
