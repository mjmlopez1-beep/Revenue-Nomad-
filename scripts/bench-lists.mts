/**
 * Companies' lists, 25 members at once, on the built app (`npm run build` first):
 *
 *   BENCH_PORT=5951 npx tsx scripts/bench-lists.mts [--companies 24000] [--rounds 3] [--off] [--log]
 *
 * One made-up state shaped like production and one web process. Everyone opens Companies for the first time since the start, then
 * pages, chips and searches, while another member follows a company every second and writes a fact every ten. Prints each ask's
 * p50 and p95, its size as an iPhone gets it (gzip), and the web thread's CPU. `--off`: RN_LIST_INDEX=off, the way before.
 * `--cold`: nobody was here lately, so the start has nobody's lists ready.
 * `--trials`: the members on Free have never had a trial, so their first page starts it (lib/table.ts billingVisit): once in a member's life,
 *   never after a restart. Without it their trial is over, as it is for a member on Free who comes back.
 * `--members n`: only the first n of the 25 ask, still all at once.
 * Each second the server's resident size and heap are read; when it dies the bench says how (exit code, signal, its last words) and stops.
 * `--at-once`: everyone opens Companies the moment the server says it is up, as after a deploy.
 */
import { spawn } from "node:child_process";
import http from "node:http";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import path from "node:path";
import { makeWorld, productionShape } from "./perf-world.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const args = process.argv.slice(2);
const opt = (k: string, d: string) => ((i) => (i >= 0 ? args[i + 1] ?? d : d))(args.indexOf(k));
const PORT = Number(process.env.BENCH_PORT ?? 5951);
const BASE = `http://127.0.0.1:${PORT}`;
const W = makeWorld({ companies: Number(opt("--companies", "24000")), history: true });
productionShape(W);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (x: number[], q: number) => Math.round([...x].sort((a, b) => a - b)[Math.min(x.length - 1, Math.ceil(q * x.length) - 1)] ?? 0);
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|NODE_OPTIONS|DATABASE_URL|STRIPE_|GOOGLE_|ANTHROPIC_)/.test(k)) env[k] = v;
{
  const file = path.join(W.dataDir, "intel.json");
  const st = JSON.parse(readFileSync(file, "utf8"));
  if (args.includes("--cold")) st.seen = {};
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
  if (!args.includes("--trials")) for (const m of W.ACTIVE) st.billing.members[m.id] ??= { trialStartedAt: day(-40), trialEndsAt: day(-26) };
  writeFileSync(file, JSON.stringify(st));
}
const ACTIVE = W.ACTIVE.slice(0, Number(opt("--members", "25")));
// The heap can only be read from inside: the server says its own once a second (a second late when its thread is busy).
const meter = path.join(ROOT, "scripts/bench-meter.cjs");
const HEAP = opt("--heap", "3072");
const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
  cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], detached: true,
  env: { ...env, ...W.env(BASE), RN_DATA_DIR: W.dataDir, NODE_ENV: "production", METER_AT: opt("--profile-at", ""), ...(args.includes("--versions") ? { METER_VERSIONS: "1", METER_SNAP: args.includes("--no-snap") ? "" : path.join(W.dataDir, "end.heapsnapshot") } : {}), RN_LEADERS: "off", RN_ABOUT: "off", RN_SLOW_SECTION_MS: "150", NODE_OPTIONS: `--max-old-space-size=${HEAP} --max-semi-space-size=64 --require ${meter}`, ...(args.includes("--off") ? { RN_LIST_INDEX: "off" } : {}) },
});
let log = "";
p.stdout?.on("data", (d) => (log += d));
p.stderr?.on("data", (d) => (log += d));
const upAt = performance.now();
const secs = () => ((performance.now() - upAt) / 1000).toFixed(0);
const rss = (pid: number) => {
  try {
    return Math.round(Number(readFileSync(`/proc/${pid}/status`, "utf8").match(/VmRSS:\s+(\d+)/)?.[1] ?? 0) / 1024);
  } catch {
    return 0;
  }
};
const meters: string[] = [];
let doing = "starting";
let peakRss = 0;
let peakHeap = 0;
const most = (k: string) => Math.max(0, ...[...log.matchAll(new RegExp(`METER ${p.pid} heap .* ${k} (\\d+)`, "g"))].map((m) => Number(m[1])));
const watch = setInterval(() => {
  const heap = log.match(/METER \d+ heap (\d+) of (\d+) external (\d+) gc (\d+) hold (\d+) gcall (\d+)/g)?.filter((l) => l.startsWith(`METER ${p.pid} `)).at(-1) ?? "";
  const r = rss(p.pid!);
  peakRss = Math.max(peakRss, r);
  peakHeap = Math.max(peakHeap, Number(heap.match(/heap (\d+)/)?.[1] ?? 0));
  meters.push(`${secs()} s: resident ${r} MB, ${heap.replace(/^METER \d+ /, "")} MB (${doing})`);
}, 1000);
const memory = () => console.log(`heap limit ${HEAP} MB; longest collection ${most("gc")} ms, collections ${(most("gcall") / 1000).toFixed(0)} s in all, longest hold of the thread ${most("hold")} ms`) || console.log((log.match(/PROFILE[^]*?END PROFILE/g) ?? []).join("\n")) || console.log(`memory: resident at most ${peakRss} MB, heap at most ${peakHeap} MB, over ${meters.length} s\n  ${meters.join("\n  ")}`);
let over = false;
p.on("exit", (code, signal) => {
  if (over) return;
  clearInterval(watch);
  memory();
  console.log(`SERVER DIED after ${secs()} s, during "${doing}": exit code ${code}, signal ${signal}, ${ACTIVE.length} members at once`);
  console.log(`its last words:\n${log.split("\n").filter((l) => !l.startsWith("METER")).slice(-60).map((l) => `  | ${l.slice(0, 400)}`).join("\n")}`);
  process.exit(0);
});
process.once("exit", () => {
  try {
    process.kill(-p.pid!, "SIGKILL");
  } catch {
    /* gone */
  }
  rmSync(W.dir, { recursive: true, force: true });
});
const cpuS = (): number => {
  for (const d of readdirSync("/proc"))
    if (/^\d+$/.test(d))
      try {
        if (readFileSync(`/proc/${d}/cmdline`, "utf8").startsWith("next-server") && readFileSync(`/proc/${d}/environ`, "utf8").includes(`RN_DATA_DIR=${W.dataDir}\0`)) return Number(readFileSync(`/proc/${d}/task/${d}/schedstat`, "utf8").split(" ")[0]) / 1e9;
      } catch {
        /* gone */
      }
  return NaN;
};
const get = (url: string, m: { token: string }, i: number) =>
  new Promise<{ ms: number; n: number; s: number }>((done) => {
    const t = performance.now();
    http
      .get(`${BASE}${url}`, { agent: false, headers: { cookie: `rn_table=${m.token}`, "x-forwarded-for": `10.79.0.${i}`, "accept-encoding": "gzip" } }, (r) => {
        let n = 0;
        r.on("data", (c) => (n += c.length));
        r.on("end", () => done({ ms: performance.now() - t, n, s: r.statusCode ?? 0 }));
      })
      .on("error", () => done({ ms: performance.now() - t, n: 0, s: 0 }));
  });
const post = (body: unknown, m: { token: string }) => fetch(`${BASE}/api/table`, { method: "POST", headers: { cookie: `rn_table=${m.token}`, "content-type": "application/json", origin: BASE, "x-forwarded-for": "10.79.1.1" }, body: JSON.stringify(body) }).then((r) => r.status, () => 0);
for (let i = 0; i < 300 && !(await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)); i++) await sleep(300);
if (!args.includes("--at-once")) for (let i = 0; i < 300 && !/^warm: /m.test(log); i++) await sleep(300);
if (!args.includes("--at-once")) console.log(log.match(/^warm: .*$/m)?.[0]);
const every: number[] = [];
let under = 0;
let rounds = 0;
let logAt = 0;
const all = async (name: string, url: (k: number) => string) => {
  doing = name.trim();
  const c0 = cpuS();
  const r = await Promise.all(ACTIVE.map((m, i) => get(url(i), m, i)));
  if (!name.startsWith("first")) every.push(...r.map((x) => x.ms)), rounds++, (under += Number(pct(r.map((x) => x.ms), 0.95) < 300));
  const bad = r.filter((x) => x.s !== 200).length;
  if (args.includes("--log")) console.log([...new Set(log.slice(logAt).split("\n").filter((l) => /slow/.test(l)))].map((l) => `   | ${l.slice(0, 700)}`).join("\n"));
  if (args.includes("--log")) console.log(r.map((x, i) => `${ACTIVE[i].id}:${Math.round(x.ms)}`).join(" "));
  logAt = log.length;
  console.log(`${name.padEnd(26)} p50 ${pct(r.map((x) => x.ms), 0.5)} ms, p95 ${pct(r.map((x) => x.ms), 0.95)} ms, ${(pct(r.map((x) => x.n), 0.95) / 1000).toFixed(0)} KB, thread ${(cpuS() - c0).toFixed(1)} s${bad ? `, ${bad} FAILED` : ""}`);
};
const T = "/api/table?targets=1";
await all("first open (all at once)", () => `${T}&tab=all`);
await sleep(3000);
const pub = ((await fetch(`${BASE}${T}&tab=all&n=200`, { headers: { cookie: `rn_table=${W.WRITER.token}` } }).then((r) => r.json())) as { companies: { id: string }[] }).companies.map((c) => c.id);
let churn = true;
const writer = (async () => {
  for (let i = 0; churn; i++) {
    if (i % 10 === 9) await post({ action: { type: "addPerson", companyId: pub[i % pub.length], person: { name: `Ann Bench${String.fromCharCode(97 + (i % 26))}`, title: "VP Sales" } } }, W.WRITER);
    else await post({ action: { type: "follow", companyId: pub[i % pub.length], on: i % 2 === 0 } }, W.WRITER);
    await sleep(1000);
  }
})();
const words = ["perfco 7", "labs", "austin", "saas", "marketing"];
for (let r = 0; r < Number(opt("--rounds", "3")); r++) {
  await all("All companies", () => `${T}&tab=all`);
  await sleep(1500);
  await all("Opportunities", () => `${T}&tab=opps`);
  await sleep(1500);
  await all("next 50", () => `${T}&tab=all&from=50`);
  await all("a chip", () => `${T}&tab=all&qf=hiring`);
  await all("a search", (i) => `${T}&tab=all&q=${encodeURIComponent(words[(i + r) % words.length])}`);
  await sleep(1500);
}
churn = false;
await writer;
over = true;
clearInterval(watch);
memory();
if (args.includes("--versions")) {
  process.kill(p.pid!, "SIGUSR2");
  for (let i = 0; i < 1800 && !(args.includes("--no-snap") ? /VERSIONS at the end/ : /SNAPSHOT written/).test(log); i++) await sleep(500);
  console.log(log.split("\n").filter((l) => /METER \d+ (VERSIONS|SNAPSHOT)/.test(l)).join("\n"));
  if (args.includes("--no-snap")) { console.log("no snapshot asked for"); await sleep(500); process.exit(0); }
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(process.execPath, ["--max-old-space-size=8000", "scripts/heap-held.mjs", path.join(W.dataDir, "end.heapsnapshot")], { encoding: "utf8", maxBuffer: 1 << 26, env: { PATH: process.env.PATH } });
  console.log(r.stdout, r.stderr.slice(-2000));
}
console.log(`the server stood: ${ACTIVE.length} members at once`);
console.log(`every ask after the first: p50 ${pct(every, 0.5)} ms, p95 ${pct(every, 0.95)} ms, p99 ${pct(every, 0.99)} ms (${every.length})`);
console.log(`asks of all 25 whose p95 was under 300 ms: ${under} of ${rounds}`);
console.log(`machine load ${loadavg()[0].toFixed(0)} on ${cpus().length} cores`);
process.exit(0);
