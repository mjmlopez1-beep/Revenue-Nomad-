/**
 * Bursts from one signed-in tab, against the built app (next start) on a made-up seed of real size:
 *
 *   npm run build && npx tsx scripts/test-load-burst.mts        (BURST_PORT=5471 by default)
 *
 * 2026-12-07 production ran out of memory (1 GB heap): one browser held about 30 reads of /api/paths open for
 * minutes, beside reads of the table, the activity and logos. This suite does the same and more, while another member
 * keeps changing the state (every change used to throw every kept answer away), on a server whose heap is capped
 * at HEAP_CAP_MB, so a heap that grows past it crashes the server and fails the suite:
 *
 *  1. Cold reads, each under 3 seconds: Home's first screen (first byte under 1 second), the full table, Warm paths,
 *     Where you can get in, a company's way in, who the member knows, their plans, Workflows, the pipeline.
 *     Home's download (its first screen, the table, Warm paths, plans, who they know), compressed, under 1.5 MB.
 *  2. 30 at once of each /api/paths read from the one member: every one answers 200 within 3 seconds, and the server
 *     works each read out about once (the rest share it: the x-read header, lib/readShare.ts).
 *  3. Bursts of the table (the full table, its first screen, Workflows, the pipeline), the activity and logos.
 *  4. The server's memory (the resident size of its processes) stays under RSS_MAX_MB, it never crashed, and it
 *     still answers.
 *     The same bursts over again, once everything kept is full: what it holds after a full collection grows no more than
 *     GROWN_MAX_MB over the first time, and its resident peak stays under RSS_AGAIN_MAX_MB.
 *     Then 120 members open Home and ten companies' records, a save every tenth, three rounds of the same members: every one
 *     answered, the server still up, and what it holds levels off (2026-12-22: what was kept for each of them held an old copy
 *     of the state, and the server died in seconds).
 *  5. In process: a logo look-up at sites that never answer holds at most FETCH_AT_ONCE connections, gives up within
 *     LOOKUP_MS, and is not asked again (a passing miss is kept); the page's guard (app/ui/netGuard.ts): one read of
 *     an address at a time, given up after 30 seconds, at most 3 retries with a doubling wait, a tap asks at once.
 *
 * No private data and no network: every name, company and token is made up, in a temporary folder removed at the end.
 */
import { dice } from "./dice.mjs";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import http from "node:http";
import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = Number(process.env.BURST_PORT ?? 5471);
const BASE = `http://127.0.0.1:${PORT}`;
const HEAP_CAP_MB = 640;
/**
 * 960, was 900 (2026-12-22). The release before the new Home measured 864 to 920 here and on GitHub, so 900 failed at random; the new Home
 * measures 887 to 917. Up to 640 of it is the heap, capped, and about 350 is outside it (the engine's code, buffers, threads).
 * A leak is caught by GROWN_MAX_MB and ROUND_MAX_MB below, not by this.
 */
const RSS_MAX_MB = 960;
const SLOW_MS = 3000;
/** Growth is what a leak looks like: what the server holds after the same bursts a second time against the first, and round 3 against round 1. */
const GROWN_MAX_MB = 30;
/** The second pass's resident peak: it levels off at 944 to 956 whatever the first was. What is held is guarded by GROWN_MAX_MB. */
const RSS_AGAIN_MAX_MB = 1000;
const ROUND_MAX_MB = 25;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1200)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}

/* ---------- 5b. the page's guard, in process (pure: a fake fetch and a fake clock) ---------- */
{
  const G = await import("../app/ui/netGuard");
  let now = 1_000_000;
  let tapped = false;
  let hidden = false;
  let shown: () => void = () => {};
  const calls: string[] = [];
  let answer: (url: string, method: string) => Promise<Response> = async () => new Response("{}", { status: 200 });
  // Like the browser's fetch: an abort ends the read at once.
  const base = ((u: RequestInfo | URL, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${String(u)}`);
    const sig = init?.signal;
    return new Promise<Response>((ok, no) => {
      sig?.addEventListener("abort", () => no(sig.reason), { once: true });
      answer(String(u), init?.method ?? "GET").then(ok, no);
    });
  }) as typeof fetch;
  const f = G.guardFetch(base, { now: () => now, hidden: () => hidden, userAsked: () => tapped, whenVisible: () => new Promise<void>((r) => (shown = r)), origin: "https://merlin.example" });
  // One at a time: 30 asks of the same address while it is on its way are one read, and each caller gets its own copy.
  let release: () => void = () => {};
  answer = () => new Promise<Response>((r) => (release = () => r(new Response('{"view":1}', { status: 200 }))));
  const asks = Array.from({ length: 30 }, () => f("/api/paths?known=1"));
  await sleep(5);
  release();
  const got = await Promise.all(asks.map((p) => p.then((r) => r.json())));
  check("guard: 30 asks of one address on its way are one read", calls.length === 1 && got.every((j) => j.view === 1), { calls: calls.length });
  // After the page changes something, the next read waits for the one on its way, then asks again: never two at once.
  calls.length = 0;
  let open = 0;
  let most = 0;
  answer = async (_u, method) => {
    if (method !== "GET") return new Response("{}", { status: 200 });
    open++;
    most = Math.max(most, open);
    await sleep(20);
    open--;
    return new Response("{}", { status: 200 });
  };
  const a = f("/api/paths?warm=1");
  await f("/api/paths", { method: "POST", body: "{}" });
  const b = f("/api/paths?warm=1");
  await Promise.all([a, b]);
  check("guard: after a change, the read is asked again, but one at a time", calls.filter((c) => c.startsWith("GET")).length === 2 && most === 1, { calls, most });
  // Given up after READ_TIMEOUT_MS.
  answer = (u) => new Promise<Response>(() => void u);
  const realTimeout = globalThis.setTimeout;
  const t0 = Date.now();
  // The guard's own timer: run it fast here by asking with a short clock (the constant itself is checked below).
  (globalThis as { setTimeout: typeof setTimeout }).setTimeout = ((fn: () => void, ms?: number) => realTimeout(fn, Math.min(ms ?? 0, 30))) as typeof setTimeout;
  const hung = await f("/api/table?workflows=1").then(() => "answered", (e: Error) => e.name);
  (globalThis as { setTimeout: typeof setTimeout }).setTimeout = realTimeout;
  check("guard: a read with no answer is given up (AbortError), after READ_TIMEOUT_MS = 30 seconds", hung === "AbortError" && G.READ_TIMEOUT_MS === 30_000 && Date.now() - t0 < 2000, { hung, ms: G.READ_TIMEOUT_MS });
  // Failing: 3 retries at most, each after a doubling wait; meanwhile the page's own asks never reach the server.
  calls.length = 0;
  answer = async () => new Response('{"error":"busy"}', { status: 503 });
  const key = "/api/paths?map=1";
  let reached = 0;
  for (let i = 0; i < 200; i++) {
    const before = calls.length;
    await f(key);
    if (calls.length > before) reached++;
    now += 250;
  }
  check("guard: a failing read reaches the server 1 + 3 retries times in 50 seconds of asking every 250 ms, then rests", reached === 1 + G.RETRIES && G.RETRIES === 3, { reached });
  const held = await f(key);
  check("guard: a read held back says so plainly (503, This didn't load. Retry.)", held.status === 503 && (await held.json()).error === "This didn't load. Retry.");
  tapped = true;
  answer = async () => new Response("{}", { status: 200 });
  const r1 = await f(key);
  tapped = false;
  check("guard: a tap (Retry) asks again at once, and an answer ends the rest", r1.status === 200 && (await f(key)).status === 200);
  // "Too many requests" says when to come back (429 with Retry-After), like a busy server: waited out, never counted as a failure.
  // Never before the time it gave, and each page 1 to 4 s after it: 7 to 9 asks a minute for 5 s.
  calls.length = 0;
  answer = async () => new Response('{"error":"slow"}', { status: 429, headers: { "retry-after": "5" } });
  const home = "/api/table?home=1";
  for (let i = 0; i < 240; i++) (await f(home), (now += 250));
  const asked429 = calls.length;
  answer = async () => new Response("{}", { status: 200 });
  now += 9000;
  check("guard: a 429 that says when to come back is asked again then, and the answer after the minute gets through", asked429 >= 6 && asked429 <= 10 && (await f(home)).status === 200, { asked429 });
  // A hidden tab's poll waits for the tab to be shown, then asks once.
  calls.length = 0;
  await f("/api/table?unread=1");
  hidden = true;
  const polls = [f("/api/table?unread=1"), f("/api/table?unread=1"), f("/api/table?unread=1")];
  await sleep(10);
  const whileHidden = calls.length;
  hidden = false;
  shown();
  await Promise.all(polls);
  check("guard: a hidden tab's polls wait, then ask once when it is shown", whileHidden === 1 && calls.length === 2, { whileHidden, after: calls.length });
  // The rest is bounded (qa-perf REL-2): a list the page waits to draw is not a poll, and the guard cannot tell them apart.
  calls.length = 0;
  const list = "/api/table?targets=1&tab=opps";
  await f(list);
  hidden = true;
  (globalThis as { setTimeout: typeof setTimeout }).setTimeout = ((fn: () => void, ms?: number) => realTimeout(fn, Math.min(ms ?? 0, 40))) as typeof setTimeout;
  const rested = f(list);
  (globalThis as { setTimeout: typeof setTimeout }).setTimeout = realTimeout;
  await sleep(5);
  const resting = calls.length;
  await rested;
  check("guard: a hidden tab's rest ends by itself once POLL_REST_MS has passed since the last answer (it had no end)", resting === 1 && calls.length === 2 && hidden && G.POLL_REST_MS === 60_000, { resting, after: calls.length });
  const held2 = f(list);
  await sleep(5);
  const beforeTap = calls.length;
  tapped = true;
  const tap = f(list);
  tapped = false;
  await Promise.all([held2, tap]);
  check("guard: a tap ends a hidden tab's rest at once (Try again is never held)", beforeTap === 2 && calls.length === 3, { beforeTap, after: calls.length });
  hidden = false;
  // Not in production: the same address on the network twice within DUP_WARN_MS is said, so two parts that ask one after the other get a shared read.
  const warned: string[] = [];
  let clock = 1000;
  const gw = G.guardFetch(async () => new Response("{}", { status: 200 }), { now: () => clock, hidden: () => false, userAsked: () => false, whenVisible: async () => {}, origin: "https://merlin.example", warn: (t) => warned.push(t) });
  await gw("/api/table?peers=home");
  clock += 300;
  await gw("/api/table?peers=home");
  clock += G.DUP_WARN_MS + 1;
  await gw("/api/table?peers=home");
  await gw("/api/table?inbox=1");
  check("guard: one address on the network twice within 2 seconds is warned about once (development only)", warned.length === 1 && /peers=home/.test(warned[0]) && gw.stats.repeated === 1 && G.DUP_WARN_MS === 2000, { warned });
  const same = await f("https://elsewhere.example/api/paths");
  check("guard: other sites and POSTs are left as they are", same.status === 200);
}

/* ---------- 5a. logos at sites that never answer, in process ---------- */
{
  const dir = mkdtempSync(path.join(tmpdir(), "rn-burst-logo-"));
  process.env.RN_DATA_DIR = dir;
  process.env.RN_LOGO_LOOKUP = "on";
  const sockets = new Set<Socket>();
  let most = 0;
  const hang: Server = createServer((s) => {
    sockets.add(s);
    most = Math.max(most, sockets.size);
    // Read what comes in (nothing), so a socket the client closes is seen closed.
    s.resume();
    s.on("close", () => sockets.delete(s));
    s.on("error", () => {});
  });
  await new Promise<void>((r) => hang.listen(0, "127.0.0.1", () => r()));
  const hport = (hang.address() as AddressInfo).port;
  const Lg = await import("../lib/logo");
  Lg.iconTest.opts = { resolve: async () => ["127.0.0.1"], allow: { loopback: true, port: hport }, timeoutMs: 400 };
  Lg.iconTest.dir = path.join(dir, "icons");
  Lg.iconTest.lookupMs = 1500;
  const domains = Array.from({ length: 40 }, (_, i) => `hang${i}.example`);
  const t0 = Date.now();
  const first = await Promise.all(domains.map((d) => Lg.logoImage(d)));
  const ms1 = Date.now() - t0;
  const conns = most;
  // FETCH_AT_ONCE companies at once, each reading its homepage and /favicon.ico (and robots.txt) side by side.
  check("logos: sites that never answer hold at most 6 companies' connections at once (FETCH_AT_ONCE), more wait in line", conns > 0 && conns <= 6 * 3, { most: conns });
  check("logos: every look-up at a site that never answers ends (no logo, ask later), none hangs", first.every((x) => x === Lg.RETRY_LATER || x === null || x === Lg.BUSY) && ms1 < 40 * 1500, { ms: ms1 });
  const asked = most;
  most = 0;
  const t1 = Date.now();
  const again = await Promise.all(domains.map((d) => Lg.logoImage(d)));
  check("logos: a miss that may pass is kept: asked again at once, no new connection", Date.now() - t1 < 200 && most === 0 && again.every((x) => x === Lg.RETRY_LATER), { ms: Date.now() - t1, most, asked });
  for (const s of sockets) s.destroy();
  hang.close();
  rmSync(dir, { recursive: true, force: true });
}

/* ---------- the made-up world: a seed the size of the real one ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-burst-"));
const dataDir = path.join(dir, "data");
mkdirSync(dataDir);
const rnd = dice(11);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
const monthAgo = (n: number) => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};
const IND = ["SaaS", "Fintech", "Health Care", "Insurance", "E-Commerce", "Education", "Industrial Manufacturing", "Cybersecurity"];
const EMP = ["11–50", "51–200", "201–500", "501–1,000"];
const REV = ["$1M–$5M", "$5M–$20M", "$20M–$50M", "$50M–$100M"];
const HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Raleigh, NC", "Seattle, WA", "Chicago, IL"];
const FNS = ["Marketing", "Sales", "Finance", "RevOps", "Operations", "Technology"];
const FIRST = ["Ari", "Bea", "Cy", "Di", "Ed", "Flo", "Gus", "Hal", "Ida", "Jem", "Kit", "Lou", "Max", "Nan", "Oz", "Pam"];
const LAST = ["Ardenqz", "Bexleyqz", "Corranqz", "Delmontqz", "Everlyqz", "Farrowqz", "Galtqz", "Haleqz"];
const N = Number(process.env.BURST_COMPANIES ?? 7400);
const members = Array.from({ length: 280 }, (_, i) => ({ id: `mem_z${i}`, name: `${FIRST[i % 16]} Burstqz${i}`, email: `z${i}@example.com`, title: `Fractional ${FNS[i % FNS.length]} lead`, token: `tok-burst-${i}-made-up-0000` }));
const companies = Array.from({ length: N }, (_, i) => ({ id: `c_z${i}`, fields: { name: `Burstco ${i} Labs`, website: `burstco${i}.example`, industry: pick(IND), employees: pick(EMP), revenue: pick(REV), hq: pick(HQ) } }));
const engagements: Record<string, unknown>[] = [];
const contacts: Record<string, unknown>[] = [];
for (let i = 0; i < N; i++) {
  const fn = pick(FNS);
  const member = i < 600 ? members[i % members.length] : null;
  engagements.push({
    id: `e_z${i}`,
    companyId: `c_z${i}`,
    verified: false,
    fields: { source: member ? "Member success story" : "Seat scan", ...(i % 2 || member ? { operator: member ? member.name : `${pick(FIRST)} ${pick(LAST)} ${i}` } : {}), role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: monthAgo(6 + (i % 18)), ...(i % 3 ? { status: "Active", end: "Ongoing" } : { status: "Ended", end: monthAgo(2), rate: "$9k/mo", hours: "20" }) },
  });
  if (i % 2 === 0) engagements.push({ id: `e_zp${i}`, companyId: `c_z${Math.floor(rnd() * N)}`, verified: false, fields: { source: "Seat scan", operator: `${pick(FIRST)} ${pick(LAST)} p${i}`, role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: "2022-03", status: "Ended", end: "2024-01" } });
  if (i % 3 === 0) engagements.push({ id: `e_zo${i}`, companyId: `c_z${i}`, verified: false, fields: { source: "Demand scan", role: `Fractional ${fn}`, function: fn, status: "Open role", posting: `https://burstco${i}.example/jobs` } });
  contacts.push({ id: `p_z${i}`, engagementId: `e_z${i}`, fields: { name: `${pick(FIRST)} ${pick(LAST)} c${i}`, title: "CEO", relationship: "Hiring for the seat", linkedin: `https://www.linkedin.com/in/burst-ceo-${i}` } });
}
const ME = members[150];
const OTHER = members[151];
writeFileSync(
  path.join(dataDir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    // The member opened every company (as on Pro), so every way in of theirs names who.
    unlocks: Object.fromEntries(companies.map((c) => [`${c.id}.identity`, [ME.id]])),
    seen: {},
    profiles: Object.fromEntries(members.map((m, i) => [m.id, { onboarded: true, fractionals: true, function: FNS[i % FNS.length], icp: { industries: [IND[i % IND.length], IND[(i + 3) % IND.length]], employees: ["51–200", "201–500"], revenue: [], countries: ["United States"] } }])),
  }),
);
const seedFile = path.join(dir, "seed.json");
writeFileSync(seedFile, JSON.stringify({ builtAt: new Date(Date.now() - 30 * 86_400_000).toISOString(), members, companies, engagements, contacts }));

/* ---------- the server, its heap capped ---------- */
// The server's heap, from inside it: its size each second, and on SIGUSR2 what it holds after a full collection. Only ever asked
// between the parts, so no read is answered by a server that was collected for it.
const heapHook = path.join(dir, "heap.cjs");
const heapNow = path.join(dir, "heap-now");
const heapHeld = path.join(dir, "heap-held");
writeFileSync(
  heapHook,
  `const fs=require("fs"),v8=require("v8"),vm=require("vm");const mb=()=>Math.round(process.memoryUsage().heapUsed/1048576);
setInterval(()=>{try{fs.appendFileSync(${JSON.stringify(heapNow)},process.pid+" "+mb()+"\\n")}catch{}},1000).unref();
process.on("SIGUSR2",()=>{v8.setFlagsFromString("--expose-gc");const gc=vm.runInNewContext("gc");gc();setTimeout(()=>{gc();fs.writeFileSync(${JSON.stringify(heapHeld)},String(mb()))},200)});
`,
);
/** What the server holds after a full collection, in MB (0: it is gone). */
async function heldMb(): Promise<number> {
  rmSync(heapHeld, { force: true });
  if (exited !== null || !server.kill("SIGUSR2")) return 0;
  for (let i = 0; i < 300 && exited === null; i++) {
    await sleep(100);
    if (existsSync(heapHeld)) return Number(readFileSync(heapHeld, "utf8")) || 0;
  }
  return 0;
}
/** The most its heap has been since the last time this was asked. */
let heapRead = 0;
function peakHeapMb(): number {
  const all = existsSync(heapNow) ? readFileSync(heapNow, "utf8").trim().split("\n").filter((l) => l.startsWith(`${server.pid} `)).map((l) => Number(l.split(" ")[1])) : [];
  const since = all.slice(heapRead);
  heapRead = all.length;
  return Math.max(0, ...since);
}
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|NODE_OPTIONS)/.test(k)) env[k] = v;
Object.assign(env, {
  RN_DATA_DIR: dataDir,
  RN_INTEL_SEED: seedFile,
  RN_STARTER_CREDITS: "25",
  RN_SCAN_TEST: "1",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: BASE,
  RN_ID_SECRET: "burst-id-secret-made-up",
  RN_SCHEDULER: "0",
  RN_DIGEST: "0",
  RN_UI3: "on",
  RN_WORKFLOWS: "on",
  NODE_ENV: "production",
  NODE_OPTIONS: `--max-old-space-size=${HEAP_CAP_MB} --require ${heapHook}`,
  ...(process.env.BURST_LOG === "1" ? { RN_SLOW_SECTION_MS: "200", RN_SLOW_PAUSE_MS: "200" } : {}),
});
let serverLog = "";
const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
server.stdout?.on("data", (d) => (serverLog += d));
server.stderr?.on("data", (d) => (serverLog += d));
let exited: number | null = null;
server.on("exit", (code) => (exited = code ?? -1));
const stop = () => {
  try {
    server.kill("SIGKILL");
  } catch {}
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

/* ---------- the server's memory: the resident size of its process and its children ---------- */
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
const sampler = setInterval(() => (peakRss = Math.max(peakRss, treeRssMb(server.pid!))), 100);

/* ---------- talking to it: raw bytes on the wire, time to first byte, total time ---------- */
type Got = { status: number; ms: number; ttfb: number; wire: number; body: string; headers: http.IncomingHttpHeaders };
const COOKIE = (m: { token: string }) => `rn_table=${m.token}`;
function get(p: string, who = ME, o: { enc?: boolean; headers?: Record<string, string> } = {}): Promise<Got> {
  const t0 = performance.now();
  return new Promise((done) => {
    const req = http.get(`${BASE}${p}`, { headers: { cookie: COOKIE(who), "x-forwarded-for": `10.77.0.${members.indexOf(who) % 250}`, ...(o.enc ? { "accept-encoding": "br, gzip" } : {}), ...(o.headers ?? {}) }, agent: false }, (res) => {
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
async function post(p: string, body: unknown, who = ME): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const r = await fetch(`${BASE}${p}`, { method: "POST", headers: { cookie: COOKIE(who), "content-type": "application/json", origin: BASE, "x-forwarded-for": `10.77.1.${members.indexOf(who) % 250}` }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json().catch(() => null)) as Record<string, unknown> | null };
}
const ms = (xs: number[]) => Math.round(Math.max(...xs));

// The member's own LinkedIn file: 3,000 connections, a third at companies on Merlin.
{
  const lines = ["Notes:", "", "First Name,Last Name,URL,Email Address,Company,Position,Connected On"];
  for (let i = 0; i < 3000; i++) lines.push(`${pick(FIRST)},Connqz${i},https://www.linkedin.com/in/burst-conn-${i},,${i % 3 === 0 ? `Burstco ${Math.floor(rnd() * N)} Labs` : `Elsewhere Co ${i}`},${pick(["CEO", "VP Sales", "CFO", "Engineer"])},01 Jan 2024`);
  const r = await post("/api/paths", { op: "import", csv: lines.join("\n") });
  check("the member's LinkedIn file is in (3,000 connections)", r.status === 200, r);
}

/* ---------- 1. cold reads ---------- */
// A server that has been up a minute: another member has loaded Home (the seed and the shared part of every table are read).
await get("/api/table?first=1&place=", members[152], { enc: true });
await get("/api/table?compact=1", members[152], { enc: true });
// Let the import and the warm-up finish their saves first: right behind a 3,000-row import Home's first byte is about 1.2 s, once settled about 0.5 s.
await sleep(2500);
console.log("\n1. Cold reads, one at a time");
const cold: Record<string, Got> = {};
cold.first = await get("/api/table?first=1&place=", ME, { enc: true });
cold.table = await get("/api/table?compact=1", ME, { enc: true });
cold.warm = await get("/api/paths?warm=1", ME, { enc: true });
cold.plans = await get("/api/paths?plans=1", ME, { enc: true });
cold.known = await get("/api/paths?known=1", ME, { enc: true });
cold.paths = await get("/api/paths", ME, { enc: true });
cold.map = await get("/api/paths?map=1", ME, { enc: true });
const wayId = (JSON.parse(cold.warm.body || "{}").warm?.rows ?? [])[0]?.id as string | undefined;
if (wayId) cold.way = await get(`/api/paths?way=${encodeURIComponent(wayId)}`, ME, { enc: true });
cold.workflows = await get("/api/table?workflows=1", ME, { enc: true });
cold.pipeline = await get("/api/table?pipeline=1", ME, { enc: true });
cold.activity = await get("/api/activity", ME, { enc: true });
for (const [k, g] of Object.entries(cold)) console.log(`  ${k.padEnd(10)} ${String(g.status).padEnd(4)} ${String(Math.round(g.ms)).padStart(6)} ms  first byte ${String(Math.round(g.ttfb)).padStart(6)} ms  ${(g.wire / 1024).toFixed(1).padStart(8)} KB on the wire  ${(g.body.length / 1024).toFixed(1).padStart(8)} KB`);
check("every cold read answers 200", Object.values(cold).every((g) => g.status === 200), Object.fromEntries(Object.entries(cold).map(([k, g]) => [k, g.status])));
check(`no cold read takes ${SLOW_MS / 1000} seconds or more`, Object.values(cold).every((g) => g.ms < SLOW_MS), Object.fromEntries(Object.entries(cold).map(([k, g]) => [k, Math.round(g.ms)])));
check("Home's first screen: its first byte in under 1 second", cold.first.ttfb < 1000, Math.round(cold.first.ttfb));
const homeWire = ["first", "table", "warm", "plans", "known", "paths", "activity", "pipeline"].reduce((n, k) => n + (cold[k]?.wire ?? 0), 0);
console.log(`  Home's download, compressed: ${(homeWire / 1024).toFixed(0)} KB`);
check("Home's download, compressed, is under 1.5 MB", homeWire < 1.5 * 1024 * 1024, Math.round(homeWire / 1024));
check("Warm paths found ways in through the member's file", !!wayId);


/* ---------- 2. 30 at once of each /api/paths read, while another member keeps changing the state ---------- */
console.log("\n2. 30 at once of each ways-in read, while another member writes");
let churn = true;
let writes = 0;
let writeFails = 0;
// The companies' public ids, as the table sends them (a seed id is never on the wire, and a follow by one is refused).
const pubIds: string[] = ((JSON.parse(cold.table.body || "{}").companies ?? []) as { id: string }[]).slice(0, 50).map((c) => c.id);
const churner = (async () => {
  for (let i = 0; churn; i++) {
    const w = await post("/api/table", { action: { type: "follow", companyId: pubIds[i % pubIds.length], on: i % 2 === 0 } }, OTHER);
    if (w.status === 200) writes++;
    else writeFails++;
    await sleep(150);
  }
})();
const reads = ["/api/paths", "/api/paths?warm=1", "/api/paths?known=1", "/api/paths?map=1", "/api/paths?plans=1", ...(wayId ? [`/api/paths?way=${encodeURIComponent(wayId)}`] : [])];
for (const r of reads) {
  // Past the few seconds an answer is kept (lib/readShare.ts SHARE_MS): each burst is worked out anew.
  await sleep(5200);
  const t0 = performance.now();
  const all = await Promise.all(Array.from({ length: 30 }, () => get(r, ME, { enc: true })));
  const took = performance.now() - t0;
  const worked = all.filter((g) => g.headers["x-read"] !== "shared").length;
  console.log(`  ${r.padEnd(34)} 30 at once: ${Math.round(took)} ms, the slowest ${ms(all.map((g) => g.ms))} ms, worked out ${worked} time${worked === 1 ? "" : "s"}`);
  check(`30 at once of ${r.split("=")[0]}: every one 200`, all.every((g) => g.status === 200), all.map((g) => g.status));
  check(`30 at once of ${r.split("=")[0]}: each within ${SLOW_MS / 1000} seconds`, all.every((g) => g.ms < SLOW_MS), all.map((g) => Math.round(g.ms)));
  check(`30 at once of ${r.split("=")[0]}: worked out at most twice, the rest shared`, worked <= 2, worked);
}
// Once the member changes something themself, their next read is new (never their own change late).
{
  const before = await get("/api/paths?known=1");
  const away = (JSON.parse(before.body).known?.people ?? [])[0]?.key as string | undefined;
  if (away) {
    const set = await post("/api/paths", { op: "away", key: away, on: true });
    const after = await get("/api/paths?known=1");
    const p = (JSON.parse(after.body).known?.people ?? []).find((x: { key: string }) => x.key === away);
    check("the member's own change shows on their next read at once (kept answers forgotten)", set.status === 200 && after.headers["x-read"] !== "shared" && p?.away === true, { set: set.status, read: after.headers["x-read"], away: p?.away });
    await post("/api/paths", { op: "away", key: away, on: false });
  } else check("the member knows someone to set aside", false);
}

/* ---------- 3. the table, the activity and logos ---------- */
console.log("\n3. Bursts of the table, the activity and logos");
const bursts: [string, string, number][] = [
  ["the full table", "/api/table?compact=1", 20],
  ["Home's first screen", "/api/table?first=1&place=", 20],
  ["Workflows", "/api/table?workflows=1", 20],
  ["the pipeline", "/api/table?pipeline=1", 20],
  ["the activity", "/api/activity", 30],
];
for (const [name, p, n] of bursts) {
  const t0 = performance.now();
  const all = await Promise.all(Array.from({ length: n }, () => get(p, ME, { enc: true })));
  console.log(`  ${name.padEnd(20)} ${n} at once: ${Math.round(performance.now() - t0)} ms, the slowest ${ms(all.map((g) => g.ms))} ms`);
  // Where the slowest one's time went, as the server says it (Server-Timing: queue, assembly, serialize, compress).
  const slowest = all.reduce((a, b) => (b.ms > a.ms ? b : a));
  if (slowest.headers["server-timing"]) console.log(`    the slowest, by the server: ${slowest.headers["server-timing"]}`);
  check(`${n} at once of ${name}: every one 200 within ${SLOW_MS / 1000} seconds`, all.every((g) => g.status === 200 && g.ms < SLOW_MS), all.map((g) => `${g.status}:${Math.round(g.ms)}`));
}
{
  const t0 = performance.now();
  const all = await Promise.all(companies.slice(0, 150).map((c) => get(`/api/logo/${c.id}`, ME)));
  console.log(`  logos               150 at once: ${Math.round(performance.now() - t0)} ms, the slowest ${ms(all.map((g) => g.ms))} ms`);
  check("150 logos at once: every one answered (no logo here) within 3 seconds", all.every((g) => (g.status === 204 || g.status === 200) && g.ms < SLOW_MS), all.map((g) => `${g.status}:${Math.round(g.ms)}`).slice(0, 20));
}
churn = false;
await churner;
// The resident size is read here, where the 864 to 920 MB of RSS_MAX_MB were: after the one pass, with no collection forced yet.
const peakOne = Math.max(peakRss, treeRssMb(server.pid!));
// A new minute for the member first: both passes inside one minute are past the 300 reads a member may make in it
// (READS_PER_MINUTE, lib/usageGuard.ts), and a fast machine fits them in. The limit itself is right, and is not under test here.
await sleep(61_000);
// Everything kept is full now: the same again, writes between, must leave no more behind.
const heldAfter = await heldMb();
peakRss = 0;
const again: number[] = [];
for (const [i, p] of [...reads, ...bursts.map((b) => b[1])].entries()) {
  await post("/api/table", { action: { type: "follow", companyId: pubIds[i], on: i % 2 === 0 } }, OTHER);
  await sleep(5200);
  for (const g of await Promise.all(Array.from({ length: 20 }, () => get(p, ME, { enc: true })))) if (g.status !== 200) again.push(g.status);
}
const heldAgain = await heldMb();
check("the same bursts a second time: every one 200", !again.length, again.slice(0, 5));
check("the other member's writes went on meanwhile (each one saved)", writes >= 10 && writeFails === 0, { writes, writeFails });

/* ---------- 4. memory ---------- */
clearInterval(sampler);
const peakTwo = Math.max(peakRss, treeRssMb(server.pid!));
console.log(`\n4. The server's memory: peak resident size ${peakOne} MB in the first pass, ${peakTwo} MB in the second, peak heap ${peakHeapMb()} MB of ${HEAP_CAP_MB}; held after a full collection ${heldAfter} MB after the bursts, ${heldAgain} MB after them a second time`);
check(`the server never ran out of heap (capped at ${HEAP_CAP_MB} MB) and is still up`, exited === null && !/heap out of memory|Allocation failed/i.test(serverLog) && (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)), serverLog.slice(-800));
check(`the server's resident size stayed under ${RSS_MAX_MB} MB`, peakOne > 0 && peakOne < RSS_MAX_MB, peakOne);
check(`the same bursts a second time keep its resident size under ${RSS_AGAIN_MAX_MB} MB`, peakTwo > 0 && peakTwo < RSS_AGAIN_MAX_MB, { peakOne, peakTwo });
check(`the same bursts a second time leave no more than ${GROWN_MAX_MB} MB held that the first did not`, heldAfter > 0 && heldAgain > 0 && heldAgain - heldAfter <= GROWN_MAX_MB, { heldAfter, heldAgain });

/* ---------- 4b. many members open Home and a company, a save between: what is kept for one member never adds up ---------- */
{
  const ROUNDS = 3;
  console.log(`\n4b. 120 members open Home's day and ten companies' records, ${ROUNDS} times over, while another member writes`);
  const not200: number[] = [];
  const held: number[] = [];
  let n = 0;
  for (let round = 1; round <= ROUNDS && exited === null; round++) {
    const t0 = performance.now();
    const homes: number[] = [];
    for (let i = 0; i < 120 && exited === null; i++, n++) {
      const who = members[1 + (i % (members.length - 1))];
      for (const p of ["/api/table?home=1&tz=UTC", `/api/table?record=${pubIds.slice(i % 20, (i % 20) + 10).join(",")}`]) {
        const g = await get(p, who, { enc: true });
        if (g.status !== 200) not200.push(g.status);
        if (p.includes("home=1")) homes.push(g.ms);
      }
      if (i % 10 === 0 && exited === null) await post("/api/table", { action: { type: "follow", companyId: pubIds[n % pubIds.length], on: Math.floor(n / pubIds.length) % 2 === 0 } }, OTHER).catch(() => {});
    }
    const peak = peakHeapMb();
    held.push(await heldMb());
    homes.sort((a, b) => a - b);
    console.log(`  round ${round}: ${Math.round((performance.now() - t0) / 1000)} s, Home ${Math.round(homes[Math.floor(homes.length / 2)] ?? 0)} ms at the middle, ${Math.round(homes.at(-1) ?? 0)} ms at most; peak heap ${peak} MB of ${HEAP_CAP_MB}, held after a full collection ${held.at(-1)} MB, resident ${exited === null ? treeRssMb(server.pid!) : 0} MB`);
  }
  check("120 members' Home and company records, three times over: every one answered, and the server is still up on its capped heap", !not200.length && exited === null && !/heap out of memory|Allocation failed/i.test(serverLog), { exited, not200: not200.slice(0, 5) });
  check(`the same members back again: round 3 holds no more than ${ROUND_MAX_MB} MB above round 1`, held.length === ROUNDS && held.every((x) => x > 0) && held[ROUNDS - 1] - held[0] <= ROUND_MAX_MB, held);
}

stop();
// BURST_LOG=1: the server's own lines (its slow sections and loop pauses, lib/slow.ts) after the run, to see where the time went.
if (process.env.BURST_LOG === "1") console.log(`\nThe server's log:\n${serverLog.slice(-20_000)}`);
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
