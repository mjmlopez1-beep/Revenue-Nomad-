/**
 * Read models (lib/views) against the live path, on the built app: `npm run build` first, then
 *
 *   RN_TEST_DATABASE_URL=postgres://... BENCH_PORT=5871 npx tsx scripts/bench-read-models.mts [--modes off,shadow,on] [--companies 12000] [--rounds 5]
 *
 * One made-up state shaped like production (12,000 companies unless asked, every one read for its leaders, 3,000 departures and
 * 3,000 arrivals, LinkedIn files), one web process and one worker (scripts/start.mjs), 25 members asking at once for
 * Home's first screen, Today and Crystal Ball, while another member writes: follows, and every few seconds a person at
 * a company, which every member's Crystal Ball is judged against. For each mode it prints the web thread's longest hold (the server's
 * own probe, RN_LOOP_PROBE), each page's p50 and p95, and what the worker and the web process said of their views.
 * Every name, company and token is made up. RN_TEST_DATABASE_URL is a role that may create databases: each mode gets
 * its own, dropped at the end.
 */
import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import path from "node:path";
import pg from "pg";
import { FNS, makeWorld } from "./perf-world.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const args = process.argv.slice(2);
const opt = (k: string, d: string) => ((i) => (i >= 0 ? args[i + 1] ?? d : d))(args.indexOf(k));
const PORT = Number(process.env.BENCH_PORT ?? 5871);
const MODES = opt("--modes", "off,shadow,on").split(",");
const ROUNDS = Number(opt("--rounds", "5"));
const COMPANIES = Number(opt("--companies", "12000"));
/** The web process's heap cap in MB. */
const HEAP = opt("--heap", "3072");
const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
if (!ADMIN_URL) throw new Error("set RN_TEST_DATABASE_URL");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]);
};

const W = makeWorld({ companies: COMPANIES, history: true });
{
  // What the website reads leave on file in production.
  const f = path.join(W.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  const now = Date.now();
  const at = new Date(now - 86_400_000).toISOString();
  const seenAt = new Date(now - 5 * 86_400_000).toISOString();
  st.leaders = Object.fromEntries(W.companies.map((c, i) => [c.id, { team: true, teamAt: at, checkedAt: at, readAt: at, status: "found", ok: true, v: 4, functions: i % 3 ? {} : { [FNS[i % FNS.length]]: { kind: i % 2 ? "full-time" : "fractional", name: `Lead ${i}`, title: "VP" } } }]));
  st.leaderDepartures = W.companies.slice(0, 3000).map((c, i) => ({ companyId: c.id, fn: FNS[i % FNS.length], at: new Date(now - (i % 40) * 86_400_000).toISOString(), seenAt }));
  st.leaderArrivals = W.companies.slice(-3000).map((c, i) => ({ companyId: c.id, fn: FNS[i % FNS.length], at: new Date(now - (i % 40) * 86_400_000).toISOString(), level: "VP", kind: "full-time" }));
  st.seen = Object.fromEntries(W.ACTIVE.map((m) => [m.id, new Date(now - 60_000).toISOString()]));
  writeFileSync(f, JSON.stringify(st));
}
const base = path.join(W.dir, "base");
cpSync(W.dataDir, base, { recursive: true });
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));

/**
 * The web thread's holds as its own CPU time: loaded into the web process (node --import), it reads the thread's CPU
 * clock every few milliseconds, so what the thread burned between two turns of the loop is what it held, whatever else
 * the machine was doing (time the system gave to other processes is not counted).
 */
const probe = path.join(W.dir, "probe.mjs");
writeFileSync(
  probe,
  `import { appendFileSync } from "node:fs";
if (process.env.RN_ROLE === "web") {
  const cpu = () => { const u = process.threadCpuUsage(); return (u.user + u.system) / 1000; };
  let last = cpu(), max = 0, over = 0, sum = 0, at = Date.now();
  setInterval(() => {
    const n = cpu(), d = n - last; last = n; sum += d;
    if (d > max) max = d;
    if (d > 200) over++;
    if (Date.now() - at > 1000) { appendFileSync(process.env.BENCH_PROBE, Date.now() + " " + max.toFixed(0) + " " + over + " " + sum.toFixed(0) + "\\n"); at = Date.now(); max = over = sum = 0; }
  }, 5).unref();
}
`,
);
const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const kids: ChildProcess[] = [];
process.on("exit", () => kids.forEach((k) => k.kill("SIGKILL")));

const PAGES = [
  ["home", "/api/table?first=1&place="],
  ["today", "/api/table?today=1"],
  ["crystal", "/api/table?radar=1&range=30d"],
  ["table", "/api/table?compact=2"],
] as const;

async function one(mode: string, port: number) {
  const db = `rn_views_bench_${process.pid}_${mode}`;
  await admin.query(`DROP DATABASE IF EXISTS ${db}`);
  await admin.query(`CREATE DATABASE ${db}`);
  const u = new URL(ADMIN_URL);
  u.pathname = `/${db}`;
  const dataDir = path.join(W.dir, `data-${mode}`);
  cpSync(base, dataDir, { recursive: true });
  const BASE = `http://127.0.0.1:${port}`;
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|NODE_OPTIONS|DATABASE_URL)/.test(k)) env[k] = v;
  Object.assign(env, W.env(BASE), {
    RN_DATA_DIR: dataDir, NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1",
    RN_WORKER: "1", RN_WORKER_PORT: String(port + 1), RN_WORKER_NODE_OPTIONS: "--max-old-space-size=2048",
    RN_SERVER_CMD: `node node_modules/next/dist/bin/next start -H 127.0.0.1`, NODE_OPTIONS: `--max-old-space-size=${HEAP} ${process.env.BENCH_NODE ?? ""} --import ${probe}`, BENCH_PROBE: path.join(W.dir, `probe-${mode}`),
    RN_LOOP_PROBE: "1", RN_SLOW_SECTION_MS: "300", RN_SLOW_PAUSE_MS: "300", RN_WORKER_FIRST_MS: "1000", RN_LEADERS: "off", RN_ABOUT: "off",
    ...(mode === "off" ? {} : { DATABASE_URL: u.toString(), RN_VIEWS: mode === "on" ? "1" : "shadow", RN_VIEWS_LOG_MS: "10000", RN_VIEWS_SAMPLE: "1" }),
  });
  let log = "";
  let coldBad = 0;
  const startedAt = Date.now();
  const p = spawn(process.execPath, ["scripts/start.mjs"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  kids.push(p);
  p.stdout?.on("data", (d) => (log += d));
  p.stderr?.on("data", (d) => (log += d));
  /** Each process's resident size at its largest, read from /proc by its port. */
  const peak: Record<string, number> = { web: 0, worker: 0 };
  const sampler = setInterval(() => {
    for (const d of readdirSync("/proc")) {
      if (!/^\d+$/.test(d)) continue;
      try {
        if (!readFileSync(`/proc/${d}/cmdline`, "utf8").startsWith("next-server")) continue;
        const e = readFileSync(`/proc/${d}/environ`, "utf8").split("\0");
        if (!e.includes(`RN_WEB_PORT=${port}`)) continue;
        const role = e.includes("RN_ROLE=worker") ? "worker" : "web";
        peak[role] = Math.max(peak[role], Math.round(Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${d}/status`, "utf8"))?.[1] ?? 0) / 1024));
      } catch {
        /* gone */
      }
    }
  }, 1000);
  /** As a browser asks, compressed; the bytes are counted and left packed unless `read` (unpacking 25 tables is this process's work, not the server's). */
  const get = (url: string, who: { token: string }, i: number, read = false) =>
    new Promise<{ ms: number; status: number; body: string }>((done) => {
      const t0 = performance.now();
      const req = http.get(`${BASE}${url}`, { agent: false, headers: { cookie: `rn_table=${who.token}`, "x-forwarded-for": `10.79.0.${i}`, "accept-encoding": read ? "identity" : "br, gzip" } }, (res) => {
        const parts: Buffer[] = [];
        res.on("data", (d: Buffer) => read && parts.push(d));
        res.on("end", () => done({ ms: performance.now() - t0, status: res.statusCode ?? 0, body: read ? Buffer.concat(parts).toString("utf8") : "" }));
        res.on("error", () => done({ ms: performance.now() - t0, status: 0, body: "" }));
      });
      req.on("error", () => done({ ms: performance.now() - t0, status: 0, body: "" }));
    });
  const post = async (url: string, body: unknown, who: { token: string }) =>
    fetch(`${BASE}${url}`, { method: "POST", headers: { cookie: `rn_table=${who.token}`, "content-type": "application/json", origin: BASE, "x-forwarded-for": "10.79.1.1" }, body: JSON.stringify(body) }).then((r) => r.status, () => 0);
  try {
    let up = false;
    for (let i = 0; i < 360 && !up; i++) {
      up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
      if (!up) await sleep(500);
    }
    if (!up) throw new Error(`the server never came up:\n${log.slice(-1500)}`);
    const readyS = Math.round((Date.now() - startedAt) / 1000);
    // The cold start: the server has just said ready, and all 25 arrive at once, at Home and then their table.
    const cold: number[] = [];
    let told = 0;
    await Promise.all(
      W.ACTIVE.map(async (m, i) => {
        const t = performance.now();
        for (const u of [PAGES[0][1], PAGES[3][1]]) {
          let g = await get(u, m, i);
          // Told to come back (503 with Retry-After), as the page does.
          for (let k = 0; g.status === 503 && k < 60; k++) (told++, await sleep(2000)), (g = await get(u, m, i));
          if (g.status !== 200) coldBad++;
        }
        cold.push(performance.now() - t);
      }),
    );
    await get("/api/table?today=1", W.WRITER, 200);
    for (const m of W.ACTIVE.slice(0, 5)) await post("/api/paths", { op: "import", csv: W.linkedIn(600, m.id) }, m);
    const table = await get("/api/table?targets=1&n=200", W.WRITER, 200, true);
    const pub: string[] = [...new Set([...table.body.matchAll(/"id":"(c_[\w-]{12})"/g)].map((m) => m[1]))].slice(0, 200);
    // The first ask of each, one after another, then a while in which an idle server settles (and, with views, the worker builds).
    for (const [i, m] of W.ACTIVE.entries()) await get(PAGES[2][1], m, i);
    // The same quiet time for each mode: with views, the worker builds in it.
    await sleep(12_000);
    const loop = async () => (await fetch(`${BASE}/api/health?loop=1`).then((r) => r.json(), () => null))?.loop ?? null;
    console.error(`${mode}: ready`, JSON.stringify(await loop()));
    const from = log.length;
    const t0 = Date.now();
    let churn = true;
    let facts = 0;
    const writer = (async () => {
      for (let i = 0; churn; i++) {
        if (i % 10 === 9) {
          // A person at a company: a write every member's Crystal Ball has to be judged against.
          await post("/api/table", { action: { type: "addPerson", companyId: pub[i % pub.length], person: { name: `Ann Bench${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (Math.floor(i / 26) % 26))}`, title: "VP Sales" } } }, W.WRITER).then((x) => x === 200 && facts++);
        } else await post("/api/table", { action: { type: "follow", companyId: pub[i % pub.length], on: i % 2 === 0 } }, W.WRITER);
        await sleep(1000);
      }
    })();
    const ms: Record<string, number[]> = { home: [], today: [], crystal: [], table: [] };
    let bad = 0;
    let back = 0;
    for (let r = 0; r < ROUNDS; r++) {
      // 25 members at once on each page in turn.
      for (const [k, url] of PAGES)
        await Promise.all(
          W.ACTIVE.map(async (m, i) => {
            const g = await get(url, m, i);
            ms[k].push(g.ms);
            if (g.status === 503) back++;
            else if (g.status !== 200) bad++;
          }),
        );
      console.error(`${mode}: round ${r + 1} of ${ROUNDS}`);
      await sleep(3500);
    }
    const held = await loop();
    const heap = held?.mem ? `, heap ${held.mem.heapUsed} MB, resident ${held.mem.rss} MB at the peak` : "";
    churn = false;
    await writer;
    const all = Object.values(ms).flat();
    const mine = log.slice(from);
    console.log(`\n== views ${mode}: ready ${readyS} s after the start; cold, 25 members at once, Home then their table: p50 ${pct(cold, 50)} ms, p95 ${pct(cold, 95)} ms, ${told} asked to come back, ${coldBad} failed`);
    const turns = readFileSync(path.join(W.dir, `probe-${mode}`), "utf8").trim().split("\n").map((l) => l.split(" ").map(Number)).filter((x) => x[0] > t0 + 1000);
    const cpuHold = Math.max(0, ...turns.map((x) => x[1]));
    const over = turns.reduce((a, x) => a + x[2], 0);
    const cpuSec = Math.round(turns.reduce((a, x) => a + x[3], 0) / 1000);
    console.log(`== views ${mode}: longest hold by the thread's own CPU clock ${cpuHold} ms, ${over} over 200 ms, ${cpuSec} s of web-thread CPU for the same ${all.length} pages (machine load ${loadavg()[0].toFixed(0)} on ${cpus().length} cores)`);
    console.log(`== views ${mode}: longest web-thread hold ${held?.maxMs ?? "?"} ms (p99 ${held?.p99Ms ?? "?"}), ${bad} failed, ${back} asked to come back, ${facts} table writes${heap}`);
    for (const k of Object.keys(ms)) console.log(`   ${k.padEnd(8)} p50 ${pct(ms[k], 50)} ms, p95 ${pct(ms[k], 95)} ms, max ${pct(ms[k], 100)} ms`);
    console.log(`   all      p50 ${pct(all, 50)} ms, p95 ${pct(all, 95)} ms`);
    const built = [...log.matchAll(/build\.crystal p50 (\d+) p95 (\d+) max (\d+)/g)].map((m) => m.slice(1).map(Number));
    const passes = [...log.matchAll(/passes p50 (\d+) p95 (\d+) max (\d+)/g)].map((m) => m.slice(1).map(Number));
    const sum = (re: RegExp) => [...log.matchAll(re)].reduce((a, m) => a + Number(m[1]), 0);
    console.log(`   the worker: a member's answers ${pct(built.map((x) => x[0]), 50)} ms (max ${Math.max(0, ...built.map((x) => x[2]))}), the shared passes ${pct(passes.map((x) => x[0]), 50)} ms (max ${Math.max(0, ...passes.map((x) => x[2]))}); resident peak: web ${peak.web} MB, worker ${peak.worker} MB`);
    console.log(`   answers: ${sum(/\.hit (\d+)/g)} fresh, ${sum(/crystal\.\w+\.stale (\d+)/g)} stale, ${sum(/\.miss\.\w+ (\d+)/g)} live; shadow ${sum(/shadow\.match (\d+)/g)} match, ${sum(/shadow\.clock (\d+)/g)} clock, ${sum(/shadow\.mismatch (\d+)/g)} mismatch`);
    console.log([...new Set(mine.split("\n").filter((l) => /slow|views/.test(l)))].slice(-Number(opt("--log", "14"))).map((l) => `   | ${l.slice(0, 260)}`).join("\n"));
    if (process.env.BENCH_LOG) writeFileSync(`${process.env.BENCH_LOG}-${mode}.log`, log);
    if (/out of memory|worker stopped/.test(log)) console.log("   ! a process stopped:", log.match(/.*(out of memory|worker stopped).*/)?.[0]);
    return { mode, cpuHoldMs: cpuHold, over200: over, cpuSec, holdMs: held?.maxMs, p50: pct(all, 50), p95: pct(all, 95), crystalP95: pct(ms.crystal, 95), homeP95: pct(ms.home, 95) };
  } finally {
    clearInterval(sampler);
    try {
      process.kill(-p.pid!, "SIGKILL");
    } catch {
      /* gone */
    }
    await sleep(1000);
    await admin.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`).catch(() => {});
    rmSync(dataDir, { recursive: true, force: true });
  }
}
const out = [];
for (const [i, m] of MODES.entries()) out.push(await one(m, PORT + i * 3));
console.log(`\nBENCH_JSON ${JSON.stringify(out)}`);
await admin.end();
process.exit(0);
