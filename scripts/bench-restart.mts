/**
 * How long members wait for Home after a restart, on the built app: `npm run build` first, then
 *
 *   RN_TEST_DATABASE_URL=postgres://... BENCH_PORT=5881 npx tsx scripts/bench-restart.mts [--modes off,on] [--companies 24000] [--restarts 2] [--deploy]
 *
 * One made-up state shaped like production, a web process and a worker (scripts/start.mjs). The first start finds nothing kept
 * (a first deploy of new code); the ones after it are the same build on the same folder, stopped with SIGTERM as a deploy
 * does. From the moment the process starts, 25 members ask for Home over and over as the page does (an answer of 503 with
 * Retry-After is asked again), and what is printed is counted from that start: when health says ok, when the first member
 * has Home, and the 25's p50 and p95; then when one member has their whole table. Every name, company and token is made up.
 */
import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import path from "node:path";
import * as zlib from "node:zlib";
import pg from "pg";
import { makeWorld, productionShape } from "./perf-world.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const args = process.argv.slice(2);
const opt = (k: string, d: string) => ((i) => (i >= 0 ? args[i + 1] ?? d : d))(args.indexOf(k));
const PORT = Number(process.env.BENCH_PORT ?? 5881);
const MODES = opt("--modes", "off").split(",");
const RESTARTS = Number(opt("--restarts", "2"));
const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)] ?? 0;
const s1 = (ms: number) => (ms / 1000).toFixed(1);

const W = makeWorld({ companies: Number(opt("--companies", "24000")), history: true });
productionShape(W);
const kids: ChildProcess[] = [];
process.on("exit", () => {
  for (const k of kids)
    try {
      process.kill(-k.pid!, "SIGKILL");
    } catch {
      /* gone */
    }
  rmSync(W.dir, { recursive: true, force: true });
});

for (const [n, mode] of MODES.entries()) {
  const port = PORT + n * 3;
  const BASE = `http://127.0.0.1:${port}`;
  const dataDir = path.join(W.dir, `data-${mode}`);
  cpSync(W.dataDir, dataDir, { recursive: true });
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|NODE_OPTIONS|DATABASE_URL)/.test(k)) env[k] = v;
  Object.assign(env, W.env(BASE), {
    RN_DATA_DIR: dataDir, NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1", RN_WORKER: "1", RN_WORKER_PORT: String(port + 1),
    RN_SERVER_CMD: "node node_modules/next/dist/bin/next start -H 127.0.0.1", NODE_OPTIONS: `--max-old-space-size=3072 ${process.env.BENCH_NODE ?? ""}`, RN_SLOW_SECTION_MS: "300", RN_LEADERS: "off", RN_ABOUT: "off", RN_WARM_LOG: "1",
  });
  let admin: pg.Client | null = null;
  const db = `rn_restart_${process.pid}_${mode}`;
  if (mode !== "off") {
    admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${db}`);
    const u = new URL(ADMIN_URL);
    u.pathname = `/${db}`;
    Object.assign(env, { DATABASE_URL: u.toString(), RN_VIEWS: "1", RN_VIEWS_LOG_MS: "10000" });
  }
  const get = (url: string, who: { token: string }, i: number) =>
    new Promise<{ status: number; retry: number }>((done) => {
      const req = http.get(`${BASE}${url}`, { agent: false, headers: { cookie: `rn_table=${who.token}`, "x-forwarded-for": `10.79.0.${i}`, "accept-encoding": "gzip, deflate, br, zstd", "sec-ch-ua": `"Chromium";v="140"` } }, (res) => {
        res.on("data", () => {});
        res.on("end", () => done({ status: res.statusCode ?? 0, retry: Number(res.headers["retry-after"]) || 0 }));
        res.on("error", () => done({ status: 0, retry: 0 }));
      });
      req.on("error", () => done({ status: 0, retry: 0 }));
    });
  for (let run = 0; run <= RESTARTS; run++) {
    let log = "";
    // The last start with --deploy: as after a deploy that changed the server's code outside lib/radar. The file says so.
    const deploy = args.includes("--deploy") && run === RESTARTS;
    const file = path.join(dataDir, "kept", "passes.bin");
    if (deploy && existsSync(file)) {
      const raw = readFileSync(file);
      // Sealed as lib/radar/passFile.ts seals it, with this made-up world's key.
      const key = createHash("sha256").update(`merlin kept passes\u0000${env.RN_INTEL_SEED_KEY}`).digest();
      const d = createDecipheriv("aes-256-gcm", key, raw.subarray(1, 13));
      d.setAuthTag(raw.subarray(13, 29));
      const small = Buffer.concat([d.update(raw.subarray(29)), d.final()]);
      const z = zlib as unknown as { zstdDecompressSync: (b: Buffer) => Buffer; zstdCompressSync: (b: Buffer) => Buffer };
      const text = z.zstdDecompressSync(small.subarray(1)).toString("utf8").replace(/"lib":"[^"]*"/, '"lib":"another"');
      const iv = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", key, iv);
      const body = Buffer.concat([c.update(Buffer.concat([Buffer.from("z"), z.zstdCompressSync(Buffer.from(text))])), c.final()]);
      writeFileSync(file, Buffer.concat([Buffer.from("S"), iv, c.getAuthTag(), body]));
    }
    const t0 = Date.now();
    const p = spawn(process.execPath, ["scripts/start.mjs"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    kids.push(p);
    p.stdout?.on("data", (d) => (log += d));
    p.stderr?.on("data", (d) => (log += d));
    let told = 0;
    /** Asked as the page asks, from the start on; before the port is open, every 100 ms (the browser's own reload is not measured). */
    const until = async (url: string, m: { token: string }, i: number) => {
      for (;;) {
        const r = await get(url, m, i);
        if (r.status === 200) return Date.now() - t0;
        if (r.status === 503 && r.retry) told++;
        if (Date.now() - t0 > 180_000) throw new Error(`no answer in 180 s\n${log.slice(-1500)}`);
        await sleep(r.retry ? r.retry * 1000 * (0.75 + Math.random() / 2) : 100);
      }
    };
    /** The web process's one thread, in CPU time since it started: what a wait would be with nothing else on the machine. */
    const threadS = (): number => {
      for (const d of readdirSync("/proc")) {
        if (!/^\d+$/.test(d)) continue;
        try {
          if (!readFileSync(`/proc/${d}/cmdline`, "utf8").startsWith("next-server")) continue;
          const e = readFileSync(`/proc/${d}/environ`, "utf8").split("\0");
          if (e.includes(`RN_WEB_PORT=${port}`) && e.includes("RN_ROLE=web")) return Number(readFileSync(`/proc/${d}/task/${d}/schedstat`, "utf8").split(" ")[0]) / 1e9;
        } catch {
          /* gone */
        }
      }
      return NaN;
    };
    let firstCpu = NaN;
    const healthy = until("/api/health", { token: "" }, 250);
    const homes = await Promise.all(W.ACTIVE.map((m, i) => until("/api/table?first=1&place=", m, i).then((ms) => (Number.isNaN(firstCpu) && (firstCpu = threadS()), ms))));
    const allCpu = threadS();
    const ok = await healthy;
    const table = await until("/api/table?compact=2", W.ACTIVE[0], 0);
    console.log(
      `== views ${mode}, ${deploy ? "restart after a deploy of other server code" : run ? `restart ${run} (same build, same folder)` : "first start (nothing kept)"}: health ok ${s1(ok)} s; Home, counted from the start: first member ${s1(Math.min(...homes))} s (${firstCpu.toFixed(1)} s of the web thread's CPU), p50 ${s1(pct(homes, 50))} s, p95 ${s1(pct(homes, 95))} s (${allCpu.toFixed(1)} s CPU); one whole table after them ${s1(table)} s; told to come back ${told}; load ${loadavg()[0].toFixed(0)} on ${cpus().length} cores`,
    );
    // Members use it a while: pages, a follow, a fact, and what is kept gets written.
    for (const m of W.ACTIVE.slice(0, 5)) await get("/api/table?radar=1&range=30d", m, 1);
    await fetch(`${BASE}/api/table`, { method: "POST", headers: { cookie: `rn_table=${W.WRITER.token}`, "content-type": "application/json", origin: BASE, "x-forwarded-for": "10.79.1.1" }, body: JSON.stringify({ action: { type: "seen" } }) }).catch(() => {});
    await sleep(Number(opt("--settle", "20000")));
    const size = (d: string): number => (existsSync(d) ? readdirSync(d, { recursive: true, withFileTypes: true }).reduce((n, f) => n + (f.isFile() ? statSync(path.join(f.parentPath, f.name)).size : 0), 0) : 0) / 1024 / 1024;
    console.log(`   kept for the next start: ${size(path.join(dataDir, "kept")).toFixed(1)} MB, of it compiled code ${size(path.join(dataDir, "kept", "code")).toFixed(1)} MB (${/^kept passes: .*$/m.exec(log)?.[0] ?? "no passes yet"})`);
    if (args.includes("--log")) console.log(log.split("\n").filter((l) => /warm|slow|ready|kept|Ready/i.test(l)).slice(0, 40).map((l) => `   | ${l.slice(0, 220)}`).join("\n"));
    const gone = new Promise((r) => p.once("exit", r));
    process.kill(p.pid!, "SIGTERM");
    await Promise.race([gone, sleep(28_000)]);
    try {
      process.kill(-p.pid!, "SIGKILL");
    } catch {
      /* gone */
    }
    await sleep(500);
  }
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`).catch(() => {});
    await admin.end();
  }
}
process.exit(0);
