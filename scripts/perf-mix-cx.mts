/**
 * Merlin's navigation mix under concurrent use, against the built app (next start) on a made-up world of production's
 * size (scripts/perf-world.mts). Every member, company and token is made up, in a temporary folder removed at the end.
 *
 *   npm run build && npx tsx scripts/perf-mix.mts
 *
 * What runs at once, for MIX_SECONDS (default 60):
 *  - MIX_USERS members (default 25: Free, the trial and Pro) each walking the app as a member does, with a short pause
 *    between taps: Home (the page, its first screen and Today), Companies (the first 50 rows), Crystal Ball, Warm paths,
 *    Fractionals, Messages, back to Companies, and a static file and a logo on the way;
 *  - one more member writing (a follow every 150 ms, now and then a person at a company);
 *  - the server's own event-loop probe (GET /api/health?loop=1, RN_LOOP_PROBE=1), read every 2 seconds.
 *
 * Prints p50, p95 and max per kind of request, every request over 1.5 s and 5 s, the event loop's p99 and longest
 * pause, and a PERF_MIX_JSON line. Exits 0 unless the server failed; scripts/test-perf.mts asserts the budgets.
 *
 *   MIX_COMPANIES (default 20000)  MIX_SECONDS (60)  MIX_USERS (25)  MIX_PORT (6180)  MIX_CPU_PROF=<dir>
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { makeWorld } from "./perf-world.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = Number(process.env.MIX_PORT ?? 6180);
const BASE = `http://127.0.0.1:${PORT}`;
const SECONDS = Number(process.env.MIX_SECONDS ?? 60);
const USERS = Number(process.env.MIX_USERS ?? 25);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]);
};

if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}
const W = makeWorld({ companies: Number(process.env.MIX_COMPANIES ?? 20000) });
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|NODE_OPTIONS)/.test(k)) env[k] = v;
Object.assign(env, {
  ...W.env(BASE),
  RN_LOOP_PROBE: "1",
  RN_SLOW_SECTION_MS: "500",
  RN_SLOW_PAUSE_MS: "200",
  NODE_ENV: "production",
  ...(process.env.MIX_EXTRA_ENV ? Object.fromEntries(process.env.MIX_EXTRA_ENV.split(",").map((kv) => kv.split("="))) : {}),
  NODE_OPTIONS: ["--max-old-space-size=2048", process.env.MIX_CPU_PROF ? `--cpu-prof --cpu-prof-dir=${process.env.MIX_CPU_PROF}` : ""].join(" ").trim(),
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
process.on("exit", () => {
  stop();
  rmSync(W.dir, { recursive: true, force: true });
});
let up = false;
for (let i = 0; i < 160 && !up; i++) {
  up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  if (!up) await sleep(500);
}
if (!up) {
  console.log(`FAIL the server didn't start\n${serverLog.slice(-2000)}`);
  process.exit(1);
}

type Got = { status: number; ms: number; body: string };
const ip = (who: { token: string }) => `10.79.0.${Math.max(0, W.members.indexOf(who as (typeof W.members)[number])) % 250}`;
const sizes: number[] = [];
let measuring = false;
function get(p: string, who: { token: string }): Promise<Got> {
  const t0 = performance.now();
  const br = measuring && p.startsWith("/api/table?compact=1");
  return new Promise((done) => {
    const req = http.get(`${BASE}${p}`, { headers: { cookie: `rn_table=${who.token}`, "x-forwarded-for": ip(who), ...(br ? { "accept-encoding": "br, gzip" } : {}) }, agent: false }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => { if (br) sizes.push(chunks.reduce((n, c) => n + c.length, 0)); }); res.on("end", () => done({ status: res.statusCode ?? 0, ms: performance.now() - t0, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", () => done({ status: 0, ms: performance.now() - t0, body: "" }));
    req.setTimeout(60_000, () => req.destroy());
  });
}
async function post(p: string, body: unknown, who: { token: string }): Promise<{ status: number; json: Record<string, unknown> | null }> {
  for (let tries = 0; ; tries++) {
    try {
      return await post1(p, body, who);
    } catch (e) {
      if (tries >= 2) return { status: 0, json: { error: String(e).slice(0, 100) } };
    }
  }
}
async function post1(p: string, body: unknown, who: { token: string }) {
  const r = await fetch(`${BASE}${p}`, { method: "POST", headers: { cookie: `rn_table=${who.token}`, "content-type": "application/json", origin: BASE, "x-forwarded-for": ip(who) }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json().catch(() => null)) as Record<string, unknown> | null };
}

// LinkedIn files: the first member 3,000 connections, eight others 600 each.
await post("/api/paths", { op: "import", csv: W.linkedIn(3000, "me") }, W.ME);
for (const m of W.ACTIVE.slice(1, 9)) await post("/api/paths", { op: "import", csv: W.linkedIn(600, m.id) }, m);
const wt = await get("/api/table?compact=1", W.WRITER);
const pubIds: string[] = ((JSON.parse(wt.body || "{}").companies ?? []) as { id: string }[]).slice(0, 200).map((c) => c.id);
const logoIds = pubIds.slice(0, 40);

const byKind = new Map<string, number[]>();
const bad = new Map<string, number>();
const note = (kind: string, g: Got) => {
  (byKind.get(kind) ?? byKind.set(kind, []).get(kind)!).push(g.ms);
  if (g.status >= 400 || g.status === 0) bad.set(`${kind} ${g.status}`, (bad.get(`${kind} ${g.status}`) ?? 0) + 1);
};
let running = true;
import { readFileSync, readdirSync } from "node:fs";
const treeOf = (pid: number): number[] => { const out = [pid]; for (const d of readdirSync("/proc")) { if (!/^\d+$/.test(d)) continue; try { const st = readFileSync(`/proc/${d}/stat`, "utf8"); const pp = Number(st.slice(st.lastIndexOf(")") + 2).split(" ")[1]); if (pp === pid) out.push(...treeOf(Number(d))); } catch {} } return out; };
const rssOf = (pid: number) => { try { return Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1] ?? 0); } catch { return 0; } };
let peakRss = 0;
const rssTimer = setInterval(() => { const kb = treeOf(server.pid!).reduce((n, p) => n + rssOf(p), 0); if (kb > peakRss) peakRss = kb; }, 500);
const loops: { maxMs: number; p99Ms: number }[] = [];
const prober = (async () => {
  await get("/api/health?loop=1", W.ME);
  while (running) {
    await sleep(2000);
    const r = await get("/api/health?loop=1", W.ME);
    try {
      const l = JSON.parse(r.body).loop;
      if (l) loops.push(l);
    } catch {}
  }
})();
let writes = 0;
const writer = (async () => {
  for (let i = 0; running; i++) {
    const t0 = performance.now();
    const w = i % 6 === 5
      ? await post("/api/table", { action: { type: "addPerson", companyId: pubIds[(i * 7) % pubIds.length], person: { name: `${W.FIRST[i % 16]} Mixwriter${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (Math.floor(i / 26) % 26))}`, title: "VP Sales" } } }, W.WRITER)
      : await post("/api/table", { action: { type: "follow", companyId: pubIds[i % pubIds.length], on: i % 2 === 0 } }, W.WRITER);
    note("write", { status: w.status, ms: performance.now() - t0, body: "" });
    writes++;
    await sleep(150);
  }
})();
const think = () => sleep(300 + Math.random() * 700);
const journey = async (m: { token: string }, n: number) => {
  for (let i = 0; running; i++) {
    const steps: [string, string[]][] = [
      ["home", ["/", "/api/table?first=1&place=&since=", "/api/table?today=1"]],
      ...(process.env.MIX_TABLE === "1" ? [["table", ["/api/table?compact=1"]] as [string, string[]]] : []),
      ["companies", ["/api/table?targets=1&tab=&tile=&q=&qf=&from=0"]],
      ["crystal", ["/api/table?radar=1&range=auto"]],
      ["warm", ["/api/paths?warm=1"]],
      ["fractionals", ["/api/table?fractionals=1"]],
      ["messages", ["/api/table?messages=1"]],
      ["back to companies", ["/api/table?targets=1&tab=&tile=&q=&qf=&from=0"]],
      ["static", ["/brand/skin/mark-on-dark.svg"]],
      ["logo", [`/api/logo/${logoIds[(n * 7 + i) % logoIds.length]}`]],
    ];
    for (const [kind, urls] of steps) {
      if (!running) return;
      const t0 = performance.now();
      const all = await Promise.all(urls.map((u) => get(u, m)));
      const g = { status: Math.max(...all.map((x) => x.status)), ms: performance.now() - t0, body: "" };
      if (all.some((x) => x.status === 0 || x.status >= 400)) g.status = all.find((x) => x.status === 0 || x.status >= 400)!.status;
      note(kind, g);
      if (urls.length > 1) urls.forEach((u, j) => note(`${kind}:${u.split("?")[1]?.split("=")[0] ?? "page"}`, all[j]));
      await think();
    }
  }
};
// Warmed as a server up a minute would be.
await Promise.all(W.ACTIVE.slice(0, USERS).map((m) => get("/api/table?compact=1", m)));
measuring = true;
const t0 = Date.now();
const users = W.ACTIVE.slice(0, USERS).map((m, n) => sleep(n * 120).then(() => journey(m, n)));
await sleep(SECONDS * 1000);
running = false;
measuring = false;
await Promise.all([...users, writer, prober]);
const all = [...byKind].filter(([k]) => k !== "write").flatMap(([, v]) => v);
const rows = [...byKind].map(([k, v]) => ({ kind: k, n: v.length, p50: pct(v, 50), p95: pct(v, 95), max: pct(v, 100), over1500: v.filter((x) => x > 1500).length, over5000: v.filter((x) => x > 5000).length }));
for (const r of rows) console.log(`${r.kind.padEnd(18)} n=${String(r.n).padStart(4)} p50 ${String(r.p50).padStart(6)} ms  p95 ${String(r.p95).padStart(6)} ms  max ${String(r.max).padStart(6)} ms  >1.5s ${r.over1500}  >5s ${r.over5000}`);
const loopP99 = pct(loops.map((l) => l.p99Ms), 95);
const loopMax = Math.max(0, ...loops.map((l) => l.maxMs));
console.log(`all reads: n=${all.length} p50 ${pct(all, 50)} ms p95 ${pct(all, 95)} ms, under 1.5 s ${((100 * all.filter((x) => x < 1500).length) / Math.max(1, all.length)).toFixed(1)}%`);
console.log(`event loop: p99 (p95 of 2 s windows) ${loopP99} ms, longest pause ${loopMax} ms; writes ${writes}; failures ${JSON.stringify(Object.fromEntries(bad))}; ${Math.round((Date.now() - t0) / 1000)} s`);
if (process.env.MIX_LOG === "1") console.log(serverLog.split("\n").filter((l) => l.startsWith("slow")).slice(-80).join("\n"));
clearInterval(rssTimer);
console.log(`table download (br) bytes p50 ${pct(sizes, 50)} p95 ${pct(sizes, 95)} n=${sizes.length}`);
console.log(`peak RSS (server tree) ${Math.round(peakRss / 1024)} MB`);
console.log(`PERF_MIX_JSON ${JSON.stringify({ peakRssMb: Math.round(peakRss / 1024), tableBytes: { p50: pct(sizes, 50), p95: pct(sizes, 95), n: sizes.length }, rows, all: { n: all.length, p50: pct(all, 50), p95: pct(all, 95) }, loopP99, loopMax, writes, bad: Object.fromEntries(bad), crashed: exited !== null })}`);
if (process.env.MIX_CPU_PROF) {
  server.kill("SIGTERM");
  for (let i = 0; i < 100 && exited === null; i++) await sleep(100);
}
process.exit(exited !== null && !process.env.MIX_CPU_PROF ? 1 : 0);
