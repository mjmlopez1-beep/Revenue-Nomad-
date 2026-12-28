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
import { dice } from "./dice.mjs";
import { makeWorld, productionShape } from "./perf-world.mts";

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
  const T = await import("../lib/table");
  const L = await import("../lib/mcp/log");
  await T.loadSeed();
  await T.loadState();
  for (const t of ["search_companies", "get_company", "my_account"]) L.record(x.me, { at: new Date().toISOString(), t, o: "ok", a: "Claude" } as never);
  process.exit(0);
}

/* ---------- the world: companies that differ, and members with Claude connected on every plan ---------- */

const N = Number(process.env.FAST_COMPANIES) || 12_000;
const w = makeWorld({ companies: N, history: true });
productionShape(w);
process.once("exit", () => rmSync(w.dir, { recursive: true, force: true }));
const F = await import("../lib/tableFields");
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

const T = await import("../lib/table");
const V = await import("../lib/mcp/view");
const L = await import("../lib/mcp/log");
const S = await import("../lib/mcp/searchList");
const M = await import("../app/post/model");
const Steps = await import("../lib/radar/steps");
const Reads = await import("../lib/readShare");
const { usageReset } = await import("../lib/usageGuard");
const { limited } = await import("../lib/rateLimit");
const { runSync } = await import("../lib/stepping");
const { NextRequest } = await import("next/server");
const route = await import("../app/api/mcp/route");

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

/* ---------- 1. the same answers ---------- */

{
  const rnd = dice(41);
  const some = <X,>(xs: readonly X[], most = 3): X[] => (rnd() < 0.85 ? [] : Array.from({ length: 1 + Math.floor(rnd() * most) }, () => xs[Math.floor(rnd() * xs.length)]));
  const one = <X,>(xs: readonly X[]): X => xs[Math.floor(rnd() * xs.length)];
  const may = (p: number) => rnd() < p;
  const wrong: string[] = [];
  let pages = 0;
  let empty = 0;
  for (const plan of ["free", "pro"]) {
    const mv = await V.memberView(await memberOf(by(plan)));
    // A table of 700 (the order and the counts don't care how long it is).
    const every = Math.ceil(mv.infos.length / 700);
    const rows = M.rowsFor("companies", mv.infos.filter((_, i) => i % every === 0));
    for (let k = 0; k < 200; k++) {
      const f = structuredClone(M.EMPTY_FILTERS);
      f.industry = some(F.RN_INDUSTRIES);
      f.sellsTo = some(F.RN_INDUSTRIES);
      f.employees = some(F.RN_EMPLOYEES);
      f.revenue = some(F.RN_REVENUE) as never;
      f.fn = some(F.FUNCTIONS, 1);
      f.hiredFn = some(F.FUNCTIONS, 2);
      const hire = M.hiredOn(f) ? { fns: f.hiredFn, within: f.hiredWithin } : null;
      const ask = {
        f, hire, me: mv.view.me!, q: may(0.2) ? one(["labs", "perfco 1", "sales", "texas"]) : "", tab: may(0.8) ? "all" : one(["hiring", "following", "unlocked", "repeat"] as const),
        place: may(0.2) ? { country: "United States", region: one([null, "Texas", "Colorado"]) } : null, hiringNow: may(0.1), friendly: may(0.15), repeat: may(0.05), following: may(0.03), unlocked: may(0.03),
        hired: may(0.1) ? one(F.FUNCTIONS) : null, notYet: may(0.3) ? one(F.FUNCTIONS) : null, sort: one(["fit", "newest", "name", "employees", "revenue", "hired"] as const), offset: may(0.5) ? 0 : Math.floor(rnd() * 120), limit: 1 + Math.floor(rnd() * 25),
      } as Parameters<typeof S.searchWhole>[1];
      const say = (r: ReturnType<typeof S.searchWhole>) => JSON.stringify([r.total, r.matchN, r.possibleN, r.revenueBlank, r.page.map((x) => x.i.c.id)]);
      const was = say(S.searchWhole(rows, ask));
      const is = say(runSync(S.searchSteps(rows, ask)));
      if (was !== is) wrong.push(`${JSON.stringify({ ...ask, me: undefined }).slice(0, 300)} was ${was.slice(0, 120)} is ${is.slice(0, 120)}`);
      if (/\[\]\]$/.test(is)) empty++;
      else pages++;
    }
  }
  check("400 made-up searches give the page, its order and the counts they gave before", !wrong.length && pages > 150, wrong.length ? `${wrong.length} differ. ${wrong[0]}` : `${pages} with companies, ${empty} with none`);
}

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
{
  // What reads the clock (a day counted from now) stands still for both.
  const wrong: string[] = [];
  let same = 0;
  const real = Date.now;
  const still = real();
  for (const plan of ["trial", "pro", "ultra", "free"]) {
    const m = by(plan, 1);
    for (const x of READS) {
      // Free is refused by every tool in the same words: two are enough.
      if (plan === "free" && !["search_companies", "my_account"].includes(x[0])) continue;
      const answers: string[] = [];
      Date.now = () => still;
      try {
        for (const fast of ["on", "off"]) {
          process.env.RN_CONN_FAST = fast;
          V.forgetView(m.id);
          answers.push(await call(m, x[0], x[1]).catch((e) => `threw ${(e as Error).message}`));
        }
      } finally {
        Date.now = real;
        delete process.env.RN_CONN_FAST;
      }
      if (answers[0] === answers[1] && !answers[0].startsWith("threw")) same++;
      else {
        const i = [...answers[0]].findIndex((c, k) => c !== answers[1][k]);
        wrong.push(`${plan}: ${label(x)}: on ${answers[0].slice(Math.max(0, i - 60), i + 90)} off ${answers[1].slice(Math.max(0, i - 60), i + 90)}`);
      }
    }
  }
  check("every read tool says the same with RN_CONN_FAST=off, on the trial, Pro, Ultra and Free", !wrong.length && same > 75, wrong.length ? `${wrong.length} differ. ${wrong[0]}` : `${same} answers`);
}

{
  // Somebody in California by their own place on file: never named, on any plan, also when asked for by their company or their own id.
  const pub = T.tableInternals.pubId;
  const hidden = T.tableInternals.graph(seed, await T.loadState()).hidden.size;
  let others = 0;
  for (const plan of ["trial", "pro", "ultra"]) {
    const m = by(plan, 1);
    for (const i of [615, 649, 683]) {
      const [c, p] = [pub(`c_pf${i}`), pub(`p_pf${i}`)];
      for (const [t, a] of [["get_company", { company: c }], ["ways_in", { company_id: c }], ["prep_meeting", { company: c }], ["draft_outreach", { company: c }], ["draft_outreach", { person_id: p }], ["unlock", { entity: "person", id: p, field: "email" }]] as [string, unknown][]) await call(m, t, a);
    }
    // On Pro and Ultra every company is open; the trial's is not until they open it.
    if (plan !== "trial" && / c616\b/.test(await call(m, "get_company", { company: pub("c_pf616") }))) others++;
  }
  check("somebody in California is named in no answer, asked by their company or their own id; the person at the next company is, on Pro and Ultra", !named.length && hidden > N / 20 && others === 2, `${named.length} of ${asked} answers name one of ${hidden}${named.length ? ` (${named.slice(0, 3).join("; ")})` : ""}; ${others} of 2 name the other`);
}

/* ---------- 2. no read tool holds the thread ---------- */

{
  const [m0, big] = [by("pro"), w.ACTIVE[BIG]];
  // Warm, as a server that has been up for a while: the code compiled, what everybody shares made once.
  for (const x of READS) await call(other, x[0], x[1]);
  const over: string[] = [];
  const all: string[] = [];
  let slowest = 0;
  /** What reads the people a member knows. */
  const KNOWS = ["get_company", "my_account", "my_network", "list_peers", "ways_in", "draft_outreach", "find_clients", "find_company"];
  // And the two that ask before they change anything, or only note that they were asked: a lookup by name, and the price of an email.
  const person = /"(p_[A-Za-z0-9_-]{12})"/.exec(await call(other, "get_company", { company: co }))?.[1];
  const ASKS: [string, unknown][] = [["find_company", { name: "Perfco 77 Labs" }], ...(person ? [["unlock", { entity: "person", id: person, field: "email" }] as [string, unknown]] : [])];
  for (const x of ASKS) await call(other, x[0], x[1]);
  for (const [m, x] of [...[...READS, ...ASKS].map((x) => [m0, x] as const), ...[...READS, ...ASKS].filter((x) => KNOWS.includes(x[0])).map((x) => [big, x] as const)]) {
    const said = `${label(x)}${m === big ? " (the member with the most contacts)" : ""}`;
    // The least of a few goes each time: a collection of garbage in one of them is not the tool's.
    let first = Infinity;
    let after = Infinity;
    for (let go = 0; go < 4 && (go < 1 || first > BAR || after > BAR); go++) {
      await somebodySaves();
      V.forgetView(m.id);
      first = Math.min(first, (await hold(() => call(m, x[0], x[1]))).ms);
      await somebodySaves();
      after = Math.min(after, (await hold(() => call(m, x[0], x[1]))).ms);
    }
    slowest = Math.max(slowest, first, after);
    all.push(`${said} ${Math.round(first)}/${Math.round(after)}`);
    if (first > BAR || after > BAR) over.push(`${said}: ${Math.round(first)} ms with nothing kept, ${Math.round(after)} ms after somebody saved`);
  }
  if (process.env.FAST_SAY) console.log(all.join("\n"));
  check(`no read tool holds the thread longer than ${BAR} ms at ${N} companies`, !over.length, over.length ? over.join("; ") : `at most ${Math.round(slowest)} ms`);
  // The check itself sees a hold: the way it was, in one go.
  process.env.RN_CONN_FAST = "off";
  await somebodySaves();
  const was = await hold(() => call(m0, "search_companies", {}));
  delete process.env.RN_CONN_FAST;
  if (N >= 12_000) check("and with RN_CONN_FAST=off a search holds it for longer: the check sees what it is for", was.ms > BAR, `${Math.round(was.ms)} ms`);
}

/* ---------- 3. ten calls side by side ---------- */

{
  const [a, b, c] = [by("pro"), by("trial"), by("ultra")];
  const TEN: [Who, string, unknown][] = [
    [a, "search_companies", {}], [a, "search_companies", { offset: 10 }], [a, "search_companies", { offset: 20 }], [a, "search_companies", { offset: 30 }], [a, "search_companies", { offset: 40 }],
    [b, "search_companies", { hq: "Texas" }], [b, "list_open_roles", {}], [b, "my_account", {}], [c, "find_clients", {}], [c, "search_companies", { sort: "name" }],
  ];
  /**
   * The ten, and a page beside them that asks for its next short stretch again and again until all ten are done. `ends`: the
   * most calls that finished while it waited for one stretch. `share`: its longest wait, in calls: the thread's time in that
   * wait against a tenth of what all ten took, so a slower machine reads the same. `late`: that wait in ms, said and not judged.
   */
  const beside = () =>
    hold(async () => {
      const from = cpuMs();
      let done = 0;
      const ten = Promise.all(TEN.map(([m, t, x]) => call(m, t, x).finally(() => done++)));
      let [ends, late, asked] = [0, 0, 0];
      while (done < TEN.length) {
        const [t0, d0] = [cpuMs(), done];
        await Steps.inTurn();
        late = Math.max(late, cpuMs() - t0);
        ends = Math.max(ends, done - d0);
        asked++;
      }
      await ten;
      return { ends, late, asked, share: late / ((cpuMs() - from) / TEN.length) };
    });
  const saying = (x: { ends: number; late: number; asked: number; share: number }) => `at most ${x.ends} of the ten ended in one wait, ${x.share.toFixed(1)} calls' work, ${Math.round(x.late)} ms, over ${x.asked} waits`;
  let least = Infinity;
  let page = { ends: Infinity, late: Infinity, asked: 0, share: Infinity };
  const fine = (x: typeof page) => x.ends <= 2 && x.share <= 2;
  for (let go = 0; go < 4 && (go < 1 || least > BAR || !fine(page)); go++) {
    await somebodySaves();
    const r = await beside();
    least = Math.min(least, r.ms);
    if (!fine(page)) page = r.v;
  }
  check(`ten calls side by side from three members: the thread is never held longer than ${BAR} ms`, least <= BAR, `${Math.round(least)} ms`);
  check("and a page's next stretch waits for one or two of theirs, never for all ten", fine(page), saying(page));
  console.log(`     ${saying(page)}`);
  // The check itself sees a page left waiting: the calls as they were, giving nothing back on their way.
  process.env.RN_CONN_FAST = "off";
  await somebodySaves();
  const stood = (await beside()).v;
  delete process.env.RN_CONN_FAST;
  if (N >= 12_000) check("with the calls giving no time back (RN_CONN_FAST=off) the page stands behind more of them: the check sees what it is for", !fine(stood) && stood.ends > 2, saying(stood));
  console.log(`     ${saying(stood)}`);
}
{
  // One clock a turn (lib/stateCopy.ts): ten runs that begin together and four tables beside them, every piece a millisecond.
  const { giveWay } = await import("../lib/stateCopy");
  const spin = () => {
    const c = cpuMs();
    while (cpuMs() - c < 1);
  };
  function* work(n: number): Generator<void, void> {
    for (let i = 0; i < n; i++) yield spin();
  }
  const table = async (n: number) => {
    for (let i = 0; i < n; i++) {
      spin();
      await giveWay(20);
    }
  };
  const all = () => hold(() => Promise.all([...Array.from({ length: 10 }, () => Steps.handBack().then(() => Steps.runSliced(work(40), "t"))), ...Array.from({ length: 4 }, () => table(60))]));
  let on = Infinity;
  for (let go = 0; go < 4 && on > BAR; go++) on = Math.min(on, (await all()).ms);
  process.env.RN_CONN_FAST = "off";
  const off = (await all()).ms;
  delete process.env.RN_CONN_FAST;
  check(`work in pieces that carries on in the same turn shares one clock: never ${BAR} ms together`, on <= BAR, `${Math.round(on)} ms`);
  check("with RN_CONN_FAST=off each has its own, as before: the check sees what it is for", off > on * 1.5, `${Math.round(off)} ms`);
}

/* ---------- 4. the agent log ---------- */

{
  const m = by("trial", 3);
  const stateAt = path.join(w.dataDir, "intel.json");
  await call(m, "my_voice", {});
  await L.flushAgentLog();
  await T.saved();
  const file = () => ((x) => `${x.ino} ${x.mtimeMs}`)(statSync(stateAt));
  const rows = async () => L.rowsIn(await T.loadState(), m.id).length;
  const [f0, v0, n0] = [file(), T.stateVersion(), await rows()];
  for (let i = 0; i < 45; i++) await call(m, "search_companies", { offset: i * 10 });
  await T.saved();
  check("45 searches write no state", file() === f0 && T.stateVersion() === v0, `${T.stateVersion() - v0} commits`);
  check("and all of them show in the member's own log at once", (await rows()) === n0 + 45, `${await rows()} rows, ${n0} before`);
  const waits = globalThis as { __merlinAgentLog?: { due: number; waitingN: number } };
  const due = () => waits.__merlinAgentLog!.due - Date.now();
  check("what only reads waits minutes to be written", due() > 60_000 && due() <= 5 * 60_000, `${Math.round(due() / 1000)} s`);
  L.record(m.id, { at: new Date().toISOString(), t: "unlock:email", o: "ok", a: "Claude", c: 1 } as never);
  check("one that spent credits is written within 15 seconds, and what waits with it", due() <= 15_000, `${Math.round(due() / 1000)} s`);
  await L.flushAgentLog();
  await T.saved();
  const saved = () => (JSON.parse(readFileSync(stateAt, "utf8")).connector.log[m.id] ?? []).length;
  check("written, every one of them is in the state's file", saved() === n0 + 46 && waits.__merlinAgentLog!.waitingN === 0, `${saved()} rows`);
  // A stop: a process of its own on the same files, ended while rows wait.
  const child = spawnSync(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-mcp-fast.mts"), "--stop", JSON.stringify({ me: m.id, env })], { cwd: ROOT, encoding: "utf8", timeout: 120_000 });
  check("a stop writes what waits: nothing of the log is lost in a deploy", child.status === 0 && saved() === n0 + 49, `${saved()} rows, exit ${child.status} ${child.stderr?.slice(-300)}`);
}

/* ---------- 5. the member's kept pages ---------- */

{
  const m = by("pro", 1);
  const wrote = () => Reads.lastWrite(m.id);
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const was = wrote();
  await call(m, "search_companies", {});
  await call(m, "my_account", {});
  check("a tool that only reads leaves the member's kept pages be", wrote() === was);
  await tick();
  await call(m, "follow_company", { company: co, follow: true });
  const then = wrote();
  check("one that changes something forgets them, so the app shows it at once", then > was);
  await tick();
  await call(m, "draft_outreach", { company: co });
  check("and so does a draft, which notes the case it used", wrote() > then);
  const off = wrote();
  await tick();
  process.env.RN_CONN_FAST = "off";
  await call(m, "my_voice", {});
  delete process.env.RN_CONN_FAST;
  check("RN_CONN_FAST=off: around every call, as before", wrote() > off);
}

check("and nobody members never see is named in any answer since", !named.length, `${named.length} of ${asked} answers: ${named.slice(0, 3).join("; ")}`);

// Nothing may be left to write once the made-up world's folder is gone.
await L.flushAgentLog();
await T.saved();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
