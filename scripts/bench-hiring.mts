/**
 * Hiring now's speed on the made-up world (scripts/hiring-world.mts, 7,400 companies by default), against the built app:
 *
 *   npm run build && BENCH_PORT=5661 npx tsx scripts/bench-hiring.mts
 *
 * Before: today's Hiring now drew nothing until the member's whole table had come (GET /api/table?compact=1).
 * After:  the first page of 50 (GET /api/hiring) and the drawer's one company (GET /api/hiring?company=).
 *
 * Each read is timed at 1 member and at 25 members at once, three ways: cold (the first read after the server started),
 * warm (nothing changed since), and after a write (a member followed a company, so every member's index is rebuilt).
 * Prints p50 and p95 in ms. Every company, member and token is made up.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { makeHiringWorld } from "./hiring-world.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = Number(process.env.BENCH_PORT ?? 5661);
const BASE = `http://127.0.0.1:${PORT}`;
const ROUNDS = Number(process.env.BENCH_ROUNDS ?? 6);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const W = makeHiringWorld({ companies: Number(process.env.BENCH_COMPANIES ?? 7400) });
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_)/.test(k)) env[k] = v;
Object.assign(env, W.env(BASE), { NODE_ENV: "production", PORT: String(PORT) });
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: ["ignore", "ignore", "ignore"] });
process.on("exit", () => {
  try {
    server.kill("SIGKILL");
  } catch {}
});
for (let i = 0; i < 240; i++) {
  if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) break;
  await sleep(500);
}

const M = W.ACTIVE.slice(0, 25);
const WRITER = W.members[200];
const time = async (url: string, token: string) => {
  const t = performance.now();
  const r = await fetch(BASE + url, { headers: { cookie: `rn_table=${token}` } });
  const body = await r.text();
  if (!r.ok) throw new Error(`${url} ${r.status} ${body.slice(0, 200)}`);
  return { ms: performance.now() - t, body };
};
let follow = 0;
const write = async () => {
  const r = await fetch(`${BASE}/api/table`, { method: "POST", headers: { cookie: `rn_table=${WRITER.token}`, "content-type": "application/json" }, body: JSON.stringify({ action: { type: "follow", companyId: pubs[follow++ % pubs.length], on: follow % 2 === 0 } }) });
  const t = await r.text();
  if (!r.ok) throw new Error(`write ${r.status} ${t.slice(0, 200)}`);
};
const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]);
};
const line = (name: string, xs: number[]) => console.log(`${name.padEnd(58)} p50 ${String(q(xs, 50)).padStart(6)}  p95 ${String(q(xs, 95)).padStart(6)}  (n=${xs.length})`);

// A company with an open role for each member, from that member's own first page.
const companyOf = new Map<string, string>();
let pubs: string[] = [];

async function bench(label: string, url: (m: (typeof M)[number]) => string) {
  for (const n of [1, 25]) {
    const who = M.slice(0, n);
    const cold: number[] = [];
    const warm: number[] = [];
    const wrote: number[] = [];
    // Cold: the first read of this kind per member (the index for a page or the table not built yet).
    if (n === 1 || label !== "before") cold.push(...(await Promise.all(who.map((m) => time(url(m), m.token).then((x) => x.ms)))));
    for (let r = 0; r < ROUNDS; r++) warm.push(...(await Promise.all(who.map((m) => time(url(m), m.token).then((x) => x.ms)))));
    for (let r = 0; r < Math.max(3, ROUNDS / 2); r++) {
      await write();
      wrote.push(...(await Promise.all(who.map((m) => time(url(m), m.token).then((x) => x.ms)))));
    }
    if (cold.length) line(`${label}, ${n} member${n > 1 ? "s at once" : ""}, cold`, cold);
    line(`${label}, ${n} member${n > 1 ? "s at once" : ""}, warm`, warm);
    line(`${label}, ${n} member${n > 1 ? "s at once" : ""}, after a write`, wrote);
  }
}

// The writer's companies to follow and unfollow (its own page; not timed, and the writer is not one of the 25).
pubs = (JSON.parse((await time("/api/hiring", WRITER.token)).body) as { rows: { co: { id: string } }[] }).rows.slice(0, 6).map((r) => r.co.id);

console.log(`Hiring now bench: ${process.env.BENCH_COMPANIES ?? 7400} companies, ${ROUNDS} warm rounds\n`);
console.log("Before (today: the whole table before anything shows)");
await bench("GET /api/table?compact=1", () => "/api/table?compact=1");
console.log("\nAfter (the first page of 50)");
await bench("GET /api/hiring", () => "/api/hiring");
console.log("\nAfter (a search, two functions, Best fit first, Warm path)");
await bench("GET /api/hiring?q=perfco&fn=Sales,Marketing&sort=best&quick=warm", () => "/api/hiring?q=perfco&fn=Sales,Marketing&sort=best&quick=warm");
console.log("\nAfter (the drawer's one company)");
// Ids for the writer and the drawer (from the first pages; not timed).
for (const m of M) {
  const p = JSON.parse((await time("/api/hiring", m.token)).body) as { rows: { co: { id: string } }[] };
  companyOf.set(m.id, p.rows[0]?.co.id ?? "");
}
await sleep(500);


await bench("GET /api/hiring?company=", (m) => `/api/hiring?company=${encodeURIComponent(companyOf.get(m.id)!)}`);
process.exit(0);
