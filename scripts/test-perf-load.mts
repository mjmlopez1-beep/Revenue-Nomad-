/**
 * Merlin under concurrent use, against the built app (next start) on a made-up seed of real size:
 *
 *   npm run build && npx tsx scripts/test-perf-load.mts        (PERF_PORT=6170 by default)
 *
 * The launch targets (owner, 2026-12-13, after an outside stress test of df4502c):
 *  - the full table: P95 under 2 seconds with 25 members asking at once, and with 20 asks at once from one member,
 *    while another member writes;
 *  - Warm paths (and a company's way in): P95 under 1.5 seconds with 25 members asking at once, and 30 asks at once
 *    from one member;
 *  - Home's first byte (the page, and its first screen) under 1 second while the others load;
 *  - no pause of the server's thread over 200 ms during ordinary writes (the server's own monitorEventLoopDelay,
 *    read through GET /api/health?loop=1, on with RN_LOOP_PROBE=1 only);
 *  - memory stable under sustained load, the server's peak resident size under 900 MB.
 *
 * The world: 7,400 made-up companies, 280 made-up members of whom 25 sign in (Free, the trial and Pro, billing live
 * with a made-up Stripe that is never called), one member's 3,000-connection LinkedIn file and smaller files for a few
 * others, and one member who keeps writing (follows, and now and then a person at a company, which changes the shared
 * part of every table) through every phase.
 *
 *   PERF_ROUNDS=3       rounds of each burst
 *   PERF_SUSTAIN_S=30   seconds of the sustained mixed load (memory stability)
 *   PERF_LOG=1          print the server's slow sections and pauses at the end
 *   PERF_HIRING=scope or full   compare the two direct Hiring Now downloads on separate server starts
 *   PERF_SOFT=1         print the numbers, exit 0 whatever they are (for measuring an old build)
 *   PERF_NODE_OPTIONS   the server's Node options (default --max-old-space-size=1024, as the Dockerfile sets)
 *
 * No private data and no network: every name, company and token is made up, in a temporary folder removed at the end.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { makeWorld } from "./perf-world.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = Number(process.env.PERF_PORT ?? 6170);
const BASE = `http://127.0.0.1:${PORT}`;
const ROUNDS = Number(process.env.PERF_ROUNDS ?? 3);
const SUSTAIN_S = Number(process.env.PERF_SUSTAIN_S ?? 30);
const SOFT = process.env.PERF_SOFT === "1";
const T = { table: 2000, warm: 1500, firstByte: 1000, pause: 200, rss: 900 };

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]);
};
const summary = (xs: number[]) => `p50 ${pct(xs, 50)} ms, p95 ${pct(xs, 95)} ms, max ${pct(xs, 100)} ms (n=${xs.length})`;

if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}

/* ---------- the made-up world (scripts/perf-world.mts) ---------- */
const feed = process.env.PERF_HIRING === "feed";
const count = Number(process.env.PERF_MEMBERS ?? "25");
if (![25,50,100].includes(count)) throw Error("Use 25, 50 or 100 members");
const W = makeWorld({active:count});
const { dir, members, ACTIVE, ME, WRITER, FIRST, pick, linkedIn } = W;

/* ---------- the server ---------- */
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|NODE_OPTIONS)/.test(k)) env[k] = v;
Object.assign(env, {
  ...W.env(BASE),
  RN_LOOP_PROBE: "1",
  RN_SLOW_SECTION_MS: "300",
  RN_SLOW_PAUSE_MS: "150",
  NODE_ENV: "production",
  // PERF_CPU_PROF=<dir>: a CPU profile of the server, written when it stops (node --cpu-prof).
  // PERF_HEAP_PROF=<dir>: a sampling heap profile of what is still held when it stops (node --heap-prof).
  // The heap's cap production runs with (the Dockerfile's NODE_OPTIONS); PERF_NODE_OPTIONS replaces it.
  RN_WORKER_NODE_OPTIONS: "--max-old-space-size=768 --require=./scripts/loopback-only.cjs",
  NODE_OPTIONS: [
    "--require=./scripts/loopback-only.cjs",
    process.env.PERF_NODE_OPTIONS ?? "--max-old-space-size=1024",
    process.env.PERF_CPU_PROF ? `--cpu-prof --cpu-prof-dir=${process.env.PERF_CPU_PROF}` : "",
    process.env.PERF_HEAP_PROF ? `--heap-prof --heap-prof-dir=${process.env.PERF_HEAP_PROF}` : "",
  ].join(" ").trim(),
});
// Pass only these explicit experiment flags across the fixture boundary.
const flags = ["RN_HIRING_INDEX", "RN_HIRING_SCREEN", "RN_HIRING_START", "RN_HIRING_SHELL", "RN_HIRING_LANE", "RN_ROLE_WINDOWS", "RN_HIRING_PREPARED"];
for (const k of flags) env[k] = process.env[k] === "off" ? "off" : "on";
env.RN_COMPACT_WORKER = feed && process.env.PERF_LEGACY_WORKER !== "1" ? "1" : "0";
env.RN_HIRING_FEED = feed ? "1" : "0";
env.RN_HIRING_DB = process.env.RN_HIRING_DB === "1" ? "1" : "0";
env.RN_HIRING_PAGED = process.env.PERF_HIRING === "paged" ? "1" : "0";
const expectedFlags = flags.map(k => env[k] === "off" ? "0" : "1").join("");
let serverLog = "";
const separate = process.env.PERF_WORKER === "1";
const command = ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1"];
if (separate) Object.assign(env, {
  PORT: String(PORT), RN_WORKER_PORT: String(PORT + 1), RN_WORKER_FIRST_MS: "500",
  RN_SERVER_CMD: [process.execPath, ...command].join(" "),
});
const server: ChildProcess = spawn(process.execPath, separate ? ["scripts/start.mjs"] : [...command, "-p", String(PORT)],
  { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: separate });
server.stdout?.on("data", (d) => (serverLog += d));
server.stderr?.on("data", (d) => (serverLog += d));
let exited: number | null = null;
server.on("exit", (code) => (exited = code ?? -1));
// A request that fails outright (the server gone, or a socket cut): say what the server said last, and stop it.
process.on("unhandledRejection", (e) => {
  console.log(`FAIL a request failed: ${String((e as Error)?.cause ?? e).slice(0, 300)}\nserver (exit ${exited}):\n${serverLog.slice(-3000)}`);
  stop();
  process.exit(1);
});
const stop = () => {
  try {
    if (separate && server.pid && exited === null) process.kill(-server.pid, "SIGKILL");
    else server.kill("SIGKILL");
  } catch {}
};
/** With a profile asked for, the server is stopped gently so it writes the profile. */
const stopGently = async () => {
  if ((!separate && !process.env.PERF_CPU_PROF && !process.env.PERF_HEAP_PROF) || exited !== null) return stop();
  server.kill("SIGTERM");
  for (let i = 0; i < 100 && exited === null; i++) await sleep(100);
  stop();
};
process.on("exit", stop);
let up = false;
for (let i = 0; i < 120 && !up; i++) {
  up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  if (!up) await sleep(500);
}
if (!up) {
  console.log(`FAIL the server didn't start on ${PORT}\n${serverLog.slice(-2000)}`);
  process.exit(1);
}

/* ---------- memory: the resident size of the server's process and its children ---------- */
function treeRssMb(pid: number): number {
  const kids = new Map<number, number[]>();
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const stat = readFileSync(`/proc/${d}/stat`, "utf8");
      const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
      (kids.get(ppid) ?? kids.set(ppid, []).get(ppid)!).push(Number(d));
    } catch {}
  }
  let kb = 0;
  const walk = (p: number) => {
    try {
      const m = /VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${p}/status`, "utf8"));
      kb += m ? Number(m[1]) : 0;
    } catch {}
    for (const c of kids.get(p) ?? []) walk(c);
  };
  walk(pid);
  return Math.round(kb / 1024);
}
let peakRss = 0;
const rssSamples: { at: number; mb: number }[] = [];
const sampler = setInterval(() => {
  const mb = treeRssMb(server.pid!);
  peakRss = Math.max(peakRss, mb);
  rssSamples.push({ at: Date.now(), mb });
}, 200);

/* ---------- the thread's pauses, by the server itself ---------- */
let probeOn = false;
type MemPeak = { rss: number; heapUsed: number; heapTotal: number; external: number; arrayBuffers: number };
const memPeaks: { phase: string; mem: MemPeak }[] = [];
let phase = "start";
async function loop(): Promise<{ maxMs: number; p99Ms: number; mem?: MemPeak | null } | null> {
  const r = await fetch(`${BASE}/api/health?loop=1`).then((r) => r.json(), () => null);
  // The server's memory at its resident peak since the last read, by phase (where an RSS gap comes from).
  if (r?.loop?.mem) memPeaks.push({ phase, mem: r.loop.mem });
  return r && r.loop ? r.loop : null;
}
probeOn = !!(await loop());
/** Without the probe (an old build), the server's own "slow loop pause" lines (RN_SLOW_PAUSE_MS) since `from`. */
const pausesInLog = (from: number) => [...serverLog.slice(from).matchAll(/slow loop pause (\d+)ms/g)].map((m) => Number(m[1]));

/* ---------- talking to it ---------- */
type Got = { status: number; ms: number; ttfb: number; wire: number; body: string; headers: http.IncomingHttpHeaders };
const COOKIE = (m: { token: string }) => `rn_table=${m.token}`;
function get(p: string, who: { token: string } = ME, o: { headers?: Record<string, string> } = {}): Promise<Got> {
  const t0 = performance.now();
  return new Promise((done) => {
    const req = http.get(`${BASE}${p}`, { headers: { cookie: COOKIE(who), "x-forwarded-for": `10.78.0.${members.indexOf(who as (typeof members)[number]) % 250}`, "accept-encoding": "br, gzip", ...(o.headers ?? {}) }, agent: false }, (res) => {
      const ttfb = performance.now() - t0;
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const raw = Buffer.concat(chunks);
        let body = "";
        try {
          const enc = res.headers["content-encoding"];
          body = (enc === "br" ? zlib.brotliDecompressSync(raw) : enc === "gzip" ? zlib.gunzipSync(raw) : raw).toString("utf8");
        } catch {
          body = raw.toString("utf8");
        }
        done({ status: res.statusCode ?? 0, ms: performance.now() - t0, ttfb, wire: raw.length, body, headers: res.headers });
      });
    });
    req.on("error", () => done({ status: 0, ms: performance.now() - t0, ttfb: 0, wire: 0, body: "", headers: {} }));
    req.setTimeout(120_000, () => req.destroy());
  });
}
async function post(p: string, body: unknown, who: { token: string } = ME): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const r = await fetch(`${BASE}${p}`, { method: "POST", headers: { cookie: COOKIE(who), "content-type": "application/json", origin: BASE, "x-forwarded-for": `10.78.1.${members.indexOf(who as (typeof members)[number]) % 250}` }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json().catch(() => null)) as Record<string, unknown> | null };
}

/* ---------- LinkedIn files: ME's 3,000 connections, 600 for a few others ---------- */
{
  const r = await post("/api/paths", { op: "import", csv: linkedIn(3000, "me") });
  check("the member's LinkedIn file is in (3,000 connections)", r.status === 200, r.status);
  for (const m of ACTIVE.slice(1, 9)) {
    const o = await post("/api/paths", { op: "import", csv: linkedIn(600, m.id) }, m);
    if (o.status !== 200) check(`a LinkedIn file for ${m.id}`, false, o.status);
  }
}

/* ---------- the writer: another member changing the state all through ---------- */
const pubIds: string[] = [];
if (feed) {
  const reply = await get("/api/table?feed=1", WRITER);
  const rows = JSON.parse(reply.body || "{}").items ?? [];
  pubIds.push(...rows.map((r:{company:string})=>r.company));
  if (!pubIds.length) throw Error("writer has no roles " + reply.status);
  console.log("Writer established shared index. First request for each measured member follows.");
  if (process.env.PERF_PREPARED === "1") {
    const warm = await Promise.all(ACTIVE.map(m=>get("/api/table?feed=1",m)));
    check("repeat warmups succeeded",warm.every(r=>r.status===200));
  }
} else {
  await get("/api/table?compact=1", WRITER);
  const writerTable = await get("/api/table?compact=1", WRITER);
  pubIds.push(...((JSON.parse(writerTable.body || "{}").companies ?? []) as { id: string }[]).slice(0, 200).map((c) => c.id));
  if (process.env.PERF_PREPARED === "1") {
    const url = "/api/table?first=1&place=" + encodeURIComponent("?v=hiring&t=seats&f=-&af=1") + "&roles=1";
    const warm = await Promise.all(ACTIVE.map(m => get(url, m)));
    check("All warmup screens returned", warm.every(r => r.status === 200));
  }
}
if (feed) await loop(); // Reset after the synthetic imports.
let churn = true;
let writes = 0;
let writeFails = 0;
const writeMs: number[] = [];
const refusals = new Set<string>();
const churner = (async () => {
  for (let i = 0; churn; i++) {
    const t0 = performance.now();
    const w =
      i % 6 === 5
        ? await post("/api/table", { action: { type: "addPerson", companyId: pubIds[(i * 7) % pubIds.length], person: { name: `${pick(FIRST)} Writer${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (Math.floor(i / 26) % 26))}`, title: "VP Sales" } } }, WRITER)
        : await post("/api/table", { action: { type: "follow", companyId: pubIds[i % pubIds.length], on: i % 2 === 0 } }, WRITER);
    writeMs.push(performance.now() - t0);
    if (w.status === 200) writes++;
    else {
      writeFails++;
      refusals.add(`${w.status} ${String(w.json?.error ?? "").slice(0, 120)}`);
    }
    await sleep(150);
  }
})();
// A fresh process per mode, the same signed-in members, first page and
// concurrent writer. Send the follow-up after each member gets their own page.
const hiring = process.env.PERF_HIRING;
// PERF_HIRING=feed PERF_WORKSPACE=1 exercises the full workspace with
// the same worker, feed and synthetic imports as the bounded feed run.
if (feed && process.env.PERF_WORKSPACE !== "1") {
  if (separate) check("independent worker",serverLog.includes("worker: running the crawl and enrichment jobs"));
  const before = treeRssMb(server.pid!);
  const visits = await Promise.all(ACTIVE.map(async (m,i)=>{
    const reply = await get("/api/table?feed=1",m);
    const body = JSON.parse(reply.body || "{}");
    const valid = reply.status===200 && body.member===m.id && body.items?.length===50 &&
      new Set(body.items.map((i:{id:string})=>i.id)).size===50 && reply.headers["server-timing"]?.includes("feed");
    return {valid,status:reply.status,ms:reply.ms,bytes:reply.wire,opening:body.items?.[i%50]};
  }));
  churn=false;
  await churner;
  const p95 = pct(visits.map(v=>v.ms),95);
  peakRss = Math.max(peakRss,treeRssMb(server.pid!));
  // Include the deferred background sweep and any visit commits in peak RSS.
  const burstPeak = peakRss;
  const burst = await loop();
  // After the first screen, each member opens one of the roles they received.
  const details=await Promise.all(ACTIVE.map(async (m,i)=>{
    const row=visits[i].opening;
    const query=new URLSearchParams({feed:"1",companyDetail:row?.company ?? "",opening:row?.id ?? ""});
    const reply=await get("/api/table?"+query,m);
    const result=JSON.parse(reply.body || "{}");
    return {ms:reply.ms,status:reply.status,ok:reply.status===200 && result.member===m.id &&
      result.company===row?.company && result.role===row?.id && result.locked===row?.locked};
  }));
  const latencies=details.map(x=>x.ms);
  console.log("DETAIL",JSON.stringify({count,successes:details.filter(x=>x.ok).length,p50:pct(latencies,50),
    p95:pct(latencies,95),failed:details.filter(x=>!x.ok).map(x=>x.status)}));
  check("company responses isolated and complete",details.every(x=>x.ok));
  check("company P95 under 400 ms",pct(latencies,95)<400);
  const end = Date.now()+5000;
  const probeTimes:number[]=[];
  while(Date.now()<end) {
    await sleep(250);
    const probe = await get("/api/table?feed=1",WRITER);
    if (probe.status!==200) check("follow-up read",false,probe.status);
    probeTimes.push(probe.ms);
  }
  console.log("Follow-up",summary(probeTimes));
  const after = await loop();
  check("background interruption under 100 ms",!!after && after.maxMs<100);
  check("server still responsive after sweep",!!after && exited===null);
  const pids = /web pid (\d+) worker pid (\d+)/.exec(serverLog);
  if (pids) console.log("After burst MB", { web:treeRssMb(Number(pids[1])),worker:treeRssMb(Number(pids[2])) });
  console.log("FEED", JSON.stringify({count, before, burstPeak, peakRss, burstPause:burst?.maxMs,afterPause:after?.maxMs, writes, writeFails, p95, median:pct(visits.map(v=>v.ms),50),
    bytes:pct(visits.map(v=>v.bytes),50), successes:visits.filter(v=>v.valid).length,
    failedStatuses:visits.filter(v=>!v.valid).map(v=>v.status)}));
  check("all responses isolated and complete",visits.every(v=>v.valid));
  check("writer healthy",writes>0 && !writeFails,[...refusals]);
  check("P95 under 1500 ms",p95 < 1500);
  check("RSS under 900 MB",peakRss > 0 && peakRss < 900);
  await stopGently();
  rmSync(dir,{recursive:true,force:true});
  process.exit(failed ? 1 : 0);
}
if (hiring === "scope" || hiring === "full" || hiring === "paged") {
  const firstPath = "/api/table?first=1&place=" + encodeURIComponent("?v=hiring&t=seats&f=-&af=1") + "&roles=";
  if (separate) check("separate worker started", serverLog.includes("worker: running the crawl and enrichment jobs"));
  const beforeBurst = treeRssMb(server.pid!);
  await loop();
  phase = "hiring";
  const visits = await Promise.all(ACTIVE.map(async m => {
    const start = performance.now();
    const first = await get(firstPath + "1", m);
    const head = JSON.parse(first.body || "{}");
    const valid = first.status === 200 && head.view?.me?.id === m.id && head.first?.rolePage?.keys?.length === 50;
    if (hiring === "paged") {
      const ok = valid && head.first.pagedHiring && head.view.companies.length <= 50;
      return { ok, companies: head.view?.companies?.length ?? 0, firstBytes: first.wire, flags: first.headers["x-hiring-test"], ttfb:first.ttfb,
        timing: String(first.headers["server-timing"] ?? ""), first:first.ms, elapsed:first.ms, next:0, wire:first.wire, status:[first.status] };
    }
    const next = await get(hiring === "scope" ? "/api/table?roleSnapshot=1" : "/api/table?compact=1", m);
    const elapsed = performance.now() - start;
    const body = JSON.parse(next.body || "{}");
    const view = body;
    const ok = valid && next.status === 200 && view?.me?.id === m.id && view?.companies?.length > 0 && (hiring === "full" || next.headers["x-hiring-complete"] === "1");
    return { ok, companies: head.view?.companies?.length ?? 0, firstBytes: first.wire, flags: first.headers["x-hiring-test"], ttfb: first.ttfb, timing: String(first.headers["server-timing"] ?? ""), first: first.ms, elapsed, next: next.ms, wire: first.wire + next.wire, status: [first.status, next.status] };
  }));
  churn = false;
  await churner;
  check(hiring === "paged" ? "every member got their own bounded page" : "every member got their own first page and complete follow-up", visits.every(v => v.ok), visits.filter(v => !v.ok));
  check("the member saving during the burst saw no failures", writes > 0 && !writeFails, { writes, writeFails });
  const indexed = visits.filter(v => v.timing.includes("indexed")).length;
  console.log("SQLite screens",indexed);
  if (env.RN_HIRING_DB === "1" && process.env.PERF_PREPARED === "1")
    check("SQLite served repeat traffic", indexed > 0);
  console.log("Prepared screens", visits.filter(v => v.timing.includes("prepared")).length);
  check("Server confirmed index, screen, startup, shell, lane and role window switches " + expectedFlags, visits.every(v => v.flags === expectedFlags), visits.map(v => v.flags));
  console.log(hiring, "first page company count", summary(visits.map(v => v.companies)).replaceAll(" ms", ""), "median first bytes", pct(visits.map(v => v.firstBytes), 50));
  const pauses = await loop();
  console.log(hiring, "memory MB before/after", beforeBurst, treeRssMb(server.pid!), "loop max ms", pauses?.maxMs, "heap MB at RSS peak", memPeaks.at(-1)?.mem.heapUsed);
  console.log(hiring, "ttfb", summary(visits.map(v => v.ttfb)));
  for (const metric of ["limits", "auth", "billing", "queue", "assembly", "state", "records", "list", "serialize", "compress"]) {
    const samples = visits.map(v => Number(new RegExp(metric + ";dur=([0-9.]+)").exec(v.timing)?.[1])).filter(Number.isFinite);
    if (samples.length) console.log(hiring, metric, summary(samples));
  }
  if (hiring === "paged") {
    const index = path.join(dir,"data","hiring-order-v1.json");
    for (let i = 0; i < 40 && !existsSync(index); i++) await sleep(100);
    const persisted = existsSync(index) ? JSON.parse(readFileSync(index,"utf8")).length : 0;
    check("persisted more than one page of ranked roles", persisted > 50, persisted);
    console.log("paged first page", summary(visits.map(v => v.first)), "writes", writes, "peak MB", peakRss);
    if (process.env.PERF_GATE === "1") {
      check("first page P95 below 1500ms", pct(visits.map(v => v.first),95) < T.warm);
      check("peak RSS below 900 MB", peakRss > 0 && peakRss < T.rss);
    }
  } else {
    console.log(hiring, "first page", summary(visits.map(v => v.first)), "follow-up", summary(visits.map(v => v.next)));
    console.log(hiring, "both downloads", summary(visits.map(v => v.elapsed)), "median wire bytes", pct(visits.map(v => v.wire), 50), "writes", writes, "peak MB", peakRss);
  }
  await stopGently();
  rmSync(dir, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}

// Warmed as a server up a minute would be: each member has loaded once.
await Promise.all(ACTIVE.map((m) => get("/api/table?compact=1", m)));
await sleep(1500);
await loop();
const logFrom0 = serverLog.length;

/* ---------- 1. Home's first byte while the others load ---------- */
await loop();
phase = "1 home";
console.log("\n1. Home's first byte, while 24 members load their tables and another writes");
const homeTtfb: number[] = [];
const firstTtfb: number[] = [];
for (let r = 0; r < ROUNDS; r++) {
  await sleep(400);
  const others = Promise.all(ACTIVE.slice(1).map((m) => get("/api/table?compact=1", m)));
  await sleep(50);
  const page = await get("/", ME, { headers: { accept: "text/html" } });
  const first = await get("/api/table?first=1&place=", ME);
  homeTtfb.push(page.ttfb);
  firstTtfb.push(first.ttfb);
  if (page.status !== 200 || first.status !== 200) check("Home answers 200", false, { page: page.status, first: first.status });
  await others;
}
console.log(`  the page:         first byte ${summary(homeTtfb)}`);
console.log(`  its first screen: first byte ${summary(firstTtfb)}`);
check(`Home's page: first byte under ${T.firstByte} ms (worst of ${ROUNDS})`, pct(homeTtfb, 100) < T.firstByte, Math.round(pct(homeTtfb, 100)));
check(`Home's first screen: first byte under ${T.firstByte} ms (worst of ${ROUNDS})`, pct(firstTtfb, 100) < T.firstByte, Math.round(pct(firstTtfb, 100)));

/* ---------- 2. the full table: 25 members at once ---------- */
await loop();
phase = "2 table25";
console.log("\n2. The full table, 25 members at once, while another writes");
const t25: number[] = [];
const wire25: number[] = [];
/** How the server answered each (Server-Timing's desc: built, joined, kept, kept-stale). */
const hows: Record<string, number> = {};
let slowest25: Got | null = null;
for (let r = 0; r < ROUNDS; r++) {
  await sleep(600);
  const all = await Promise.all(ACTIVE.map((m) => get("/api/table?compact=1", m)));
  for (const g of all) {
    const how = /desc="([^"]+)"/.exec(String(g.headers["server-timing"] ?? ""))?.[1] ?? String(g.status);
    hows[how] = (hows[how] ?? 0) + 1;
    t25.push(g.ms);
    wire25.push(g.wire);
    if (!slowest25 || g.ms > slowest25.ms) slowest25 = g;
  }
  if (!all.every((g) => g.status === 200)) check("every table answers 200", false, all.map((g) => g.status));
}
console.log(`  ${summary(t25)}`);
console.log(`  table response bytes on the wire: p50 ${pct(wire25, 50)}, p95 ${pct(wire25, 95)}`);
console.log(`  how each was answered: ${JSON.stringify(hows)}`);
if (slowest25?.headers["server-timing"]) console.log(`  the slowest, by the server: ${slowest25.headers["server-timing"]}`);
check(`the full table, 25 members at once: P95 under ${T.table} ms`, pct(t25, 95) < T.table, pct(t25, 95));
// PERF_STOP_AFTER=2: stop here (with a profile asked for, it is written now, while the tables are still held).
if (process.env.PERF_STOP_AFTER === "2") {
  churn = false;
  if (process.env.PERF_LOG === "1") console.log(`\nThe server's log:\n${serverLog.slice(-20_000)}`);
  await stopGently();
  process.exit(0);
}

/* ---------- 3. the full table: 20 at once from one member ---------- */
await loop();
phase = "3 table20";
console.log("\n3. The full table, 20 at once from one member, while another writes");
const t20: number[] = [];
for (let r = 0; r < ROUNDS; r++) {
  await sleep(600);
  const all = await Promise.all(Array.from({ length: 20 }, () => get("/api/table?compact=1", ME)));
  for (const g of all) t20.push(g.ms);
  if (!all.every((g) => g.status === 200)) check("every table answers 200", false, all.map((g) => g.status));
}
console.log(`  ${summary(t20)}`);
check(`the full table, 20 at once from one member: P95 under ${T.table} ms`, pct(t20, 95) < T.table, pct(t20, 95));
// The first screen and the full table never count every company (nototals): no whole-dataset total is sent.
{
  const first = JSON.parse((await get("/api/table?first=1&place=", ACTIVE[3])).body || "{}");
  const stats = (first.view?.stats ?? first.stats ?? {}) as Record<string, unknown>;
  check("a member's first screen carries no whole-Merlin count (stats: starter only)", Object.keys(stats).every((k) => k === "starter"), Object.keys(stats));
}

/* ---------- 4. Warm paths ---------- */
await loop();
phase = "4 warm";
console.log("\n4. Warm paths and a company's way in, while another writes");
const warm25: number[] = [];
for (let r = 0; r < ROUNDS; r++) {
  await sleep(5300); // past lib/readShare.ts SHARE_MS: each round is worked out anew
  const all = await Promise.all(ACTIVE.map((m) => get("/api/paths?warm=1", m)));
  for (const g of all) warm25.push(g.ms);
  if (!all.every((g) => g.status === 200)) check("every Warm paths answers 200", false, all.map((g) => g.status));
}
console.log(`  Warm paths, 25 members at once:        ${summary(warm25)}`);
check(`Warm paths, 25 members at once: P95 under ${T.warm} ms`, pct(warm25, 95) < T.warm, pct(warm25, 95));
const warmMe = JSON.parse((await get("/api/paths?warm=1", ME)).body || "{}");
const wayIds: string[] = ((warmMe.warm?.rows ?? []) as { id: string }[]).slice(0, 30).map((r) => r.id);
check("Warm paths found ways in through the member's file", wayIds.length > 0);
const way30: number[] = [];
const company30: number[] = [];
for (let r = 0; r < ROUNDS && wayIds.length; r++) {
  await sleep(5300);
  // 30 at once, each a different company (as a list of ways in opens them), and then 30 at once of the same one.
  const a = await Promise.all(wayIds.map((id, i) => get(`/api/paths?way=${encodeURIComponent(wayIds[i % wayIds.length] ?? id)}`, ME)));
  for (const g of a) way30.push(g.ms);
  const b = await Promise.all(Array.from({ length: 30 }, (_, i) => get(`/api/paths?company=${encodeURIComponent(wayIds[i % wayIds.length])}`, ME)));
  for (const g of b) company30.push(g.ms);
  if (![...a, ...b].every((g) => g.status === 200)) check("every way in answers 200", false, [...a, ...b].map((g) => g.status));
}
console.log(`  a company's way in, 30 at once:        ${summary(way30)}`);
console.log(`  a company's introduction paths, 30:    ${summary(company30)}`);
check(`a company's way in, 30 at once: P95 under ${T.warm} ms`, pct(way30, 95) < T.warm, pct(way30, 95));
check(`a company's introduction paths, 30 at once: P95 under ${T.warm} ms`, pct(company30, 95) < T.warm, pct(company30, 95));

/* ---------- 5. the thread during ordinary writes ---------- */
await loop();
phase = "5 writes";
console.log("\n5. The thread's pauses during ordinary writes (a few members reading)");
await loop();
const logFrom = serverLog.length;
const writesBefore = writes;
const tEnd = Date.now() + 12_000;
let lightReads = 0;
while (Date.now() < tEnd) {
  await Promise.all([get("/api/table?unread=1", ACTIVE[5]), get("/api/paths?plans=1", ACTIVE[6]), get("/api/activity", ACTIVE[7])]);
  lightReads++;
  await sleep(250);
}
const quiet = probeOn ? await loop() : null;
const quietMax = probeOn ? (quiet?.maxMs ?? 0) : Math.max(0, ...pausesInLog(logFrom));
console.log(`  ${writes - writesBefore} writes, ${lightReads * 3} light reads: the longest pause ${quietMax} ms${quiet ? `, p99 ${quiet.p99Ms} ms` : " (from the server's log; no probe in this build)"}`);
check(`no pause of the thread over ${T.pause} ms during ordinary writes`, quietMax <= T.pause, quietMax);

/* ---------- 6. sustained mixed load: memory, and the pauses under it ---------- */
await loop();
phase = "6 sustained";
console.log(`\n6. Sustained mixed load for ${SUSTAIN_S} seconds`);
await loop();
const sustainFrom = Date.now();
const sustainMs: number[] = [];
let sustainErr = 0;
const tStop = sustainFrom + SUSTAIN_S * 1000;
await Promise.all(
  ACTIVE.map(async (m, i) => {
    const reads = ["/api/table?compact=1", "/api/paths?warm=1", "/api/table?first=1&place=", "/api/paths?plans=1", "/api/activity", "/api/paths?known=1"];
    for (let k = i; Date.now() < tStop; k++) {
      const g = await get(reads[k % reads.length], m);
      sustainMs.push(g.ms);
      if (g.status !== 200) sustainErr++;
      await sleep(300 + ((k * 37) % 400));
    }
  }),
);
const busy = probeOn ? await loop() : null;
const busyMax = probeOn ? (busy?.maxMs ?? 0) : Math.max(0, ...pausesInLog(logFrom0));
const inWindow = rssSamples.filter((s) => s.at >= sustainFrom && s.at <= tStop).map((s) => s.mb);
const third = Math.max(1, Math.floor(inWindow.length / 3));
const early = pct(inWindow.slice(0, third), 50);
const late = pct(inWindow.slice(-third), 50);
console.log(`  ${sustainMs.length} reads: ${summary(sustainMs)}, ${sustainErr} not 200`);
console.log(`  the thread's longest pause under load ${busyMax} ms${busy ? `, p99 ${busy.p99Ms} ms` : ""}`);
console.log(`  resident size: early ${early} MB, late ${late} MB, peak ${peakRss} MB`);
check("every read under sustained load answers 200", sustainErr === 0, sustainErr);
check("memory is stable under sustained load (late median within 15% + 60 MB of the early median)", late <= early * 1.15 + 60, { early, late });

/* ---------- the end ---------- */
churn = false;
await churner;
clearInterval(sampler);
peakRss = Math.max(peakRss, treeRssMb(server.pid!));
console.log(`\nWrites: ${writes} saved, ${writeFails} refused, ${summary(writeMs)}${refusals.size ? `\n  refused: ${[...refusals].slice(0, 5).join(" | ")}` : ""}`);
check("the other member's writes went on all through (each one saved)", writes >= 50 && writeFails === 0, { writes, writeFails });
check(`the server's peak resident size stayed under ${T.rss} MB`, peakRss > 0 && peakRss < T.rss, peakRss);
check("the server never crashed and still answers", exited === null && (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)), serverLog.slice(-600));

const result = {
  table25P95: pct(t25, 95), table25Max: pct(t25, 100), table20P95: pct(t20, 95), table20Max: pct(t20, 100),
  warm25P95: pct(warm25, 95), way30P95: pct(way30, 95), company30P95: pct(company30, 95),
  homeTtfbMax: pct(homeTtfb, 100), firstTtfbMax: pct(firstTtfb, 100), pauseWritesMax: quietMax, pauseLoadMax: busyMax, peakRssMb: peakRss, writeP95: pct(writeMs, 95),
};
await loop();
for (const p of memPeaks) console.log(`  memory at its peak, ${p.phase}: rss ${p.mem.rss} MB, heap ${p.mem.heapUsed}/${p.mem.heapTotal} MB, external ${p.mem.external} MB (Buffers ${p.mem.arrayBuffers} MB)`);
console.log(`\nPERF_JSON ${JSON.stringify(result)}`);
await stopGently();
if (process.env.PERF_LOG === "1") console.log(`\nThe server's log:\n${serverLog.slice(-20_000)}`);
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed && !SOFT ? 1 : 0);
