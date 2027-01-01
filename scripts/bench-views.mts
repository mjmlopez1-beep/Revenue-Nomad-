/**
 * How long the table takes, and how long the server's one thread is held, while a background job keeps saving.
 * In process, on a made-up seed and state the size of production's (7,400 companies, about 14 MB of state): every
 * name, company and token in it is invented, and it is removed at the end. No server, no real data.
 *
 *   npx tsx scripts/bench-views.mts [--seconds 40] [--companies 7400] [--json]
 *
 * --companies 20000 is nearer the real seed's table (about 20,000 companies); the state grows with it (about 36 MB).
 *
 * What runs, side by side, as on the server's one thread:
 *   - a writer: every 2 s, a batch of 25 website reads saved (lib/table.ts saveAbout, as the About job saves them),
 *     and every 5 s a change no record reads (the scheduler's own note, a member following a company)
 *   - a member loading their table every 400 ms, and an admin every 700 ms, as GET /api/table?compact=1 does it
 *     (buildView, then the packed JSON)
 *   - a 5 ms timer: the longest gap between two of its ticks is the longest the thread was held
 *
 * --prod-writes adds what the background worker writes in production between those saves: a batch of 25 leaders read off
 * companies' websites (lib/table.ts saveLeaders) and a job run's progress (lib/worker/runs.ts saveJobRun), every 2 s.
 *
 * Prints p50, p95 and the slowest load of each, the longest hold, how often the shared part was built whole and from
 * the one before, and where the time went (lib/slow.ts totals). --json prints one JSON line instead.
 */
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { madeUp as madeUpSeed, MADE_UP_ADMIN } from "./madeUpSeed.mts";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const prodWrites = args.includes("--prod-writes");
const secAt = args.indexOf("--seconds");
const SECONDS = Math.max(5, Number(secAt >= 0 ? args[secAt + 1] : 40) || 40);

const dir = mkdtempSync(path.join(tmpdir(), "rn-bench-views-"));
const dataDir = path.join(dir, "data");
mkdirSync(dataDir);

const coAt = args.indexOf("--companies");
const N = Math.max(200, Number(coAt >= 0 ? args[coAt + 1] : 7400) || 7400);
const ADMIN = MADE_UP_ADMIN;
const made = madeUpSeed(dataDir, path.join(dir, "seed.json"), N);
Object.assign(process.env, { RN_DATA_DIR: dataDir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: ADMIN, RN_LOGO_LOOKUP: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_UI3: "on", RN_STARTER_CREDITS: "25", RN_SLOW: "off" });
for (const k of ["RN_INTEL_SEED_KEY", "RN_BILLING", "RN_SCAN", "RN_RADAR", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "RN_BACKUP_S3_ENDPOINT"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const T = await import("../lib/table");
const { saveJobRun } = await import("../lib/worker/runs");
const S = await import("../lib/slow");
const { packedViewJson, packedViewJsonSliced } = (await import("../lib/viewWire")) as typeof import("../lib/viewWire");
const { giveWay } = await import("../lib/stateCopy");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]) : 0;
};

// The longest the thread stood still: the longest gap between two ticks of a 5 ms timer.
let hold = 0;
let holds100 = 0;
let lastTick = performance.now();
// What was timed inside the longest hold (lib/slow.ts totals before and after it).
let holdRan = "";
let before: Record<string, { ms: number; n: number }> = {};
const snap = () => Object.fromEntries(Object.entries(S.slowTotals() as Record<string, { ms: number; n: number }>).map(([k, t]) => [k, { ms: t.ms, n: t.n }]));
const ticker = setInterval(() => {
  const now = performance.now();
  const gap = now - lastTick - 5;
  const after = snap();
  if (gap > hold) {
    hold = gap;
    holdRan = Object.entries(after)
      .map(([k, t]) => [k, t.ms - (before[k]?.ms ?? 0), t.n - (before[k]?.n ?? 0)] as const)
      .filter(([, ms]) => ms >= 5)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 8)
      .map(([k, ms, n]) => `${k} ${Math.round(ms)} ms x${n}`)
      .join(", ");
  }
  before = after;
  if (gap > 100) holds100++;
  lastTick = now;
}, 5);

const load = async (token: string) => {
  const a = performance.now();
  const view = await T.buildView(token);
  const body = packedViewJsonSliced ? await packedViewJsonSliced(view, () => giveWay()) : packedViewJson(view);
  return { ms: performance.now() - a, bytes: body.length };
};
const memberTok = made.members[40].token;
const adminTok = made.admin.token;

// Boot: the first table of each (nothing kept yet).
const mem0 = process.memoryUsage();
const cold = { member: (await load(memberTok)).ms, admin: (await load(adminTok)).ms };
const coldHold = hold;
const mem1 = process.memoryUsage();
await sleep(300);
hold = 0;
holds100 = 0;
S.slowReset();
before = {};
holdRan = "";
const stats0 = T.sharedViewStats();

let stop = false;
const times: Record<string, number[]> = { member: [], admin: [], afterSave: [] };
let saves = 0;
let lastSave = 0;
const writer = (async () => {
  let i = 0;
  let k = 0;
  while (!stop) {
    await sleep(2000);
    const now = new Date().toISOString();
    const outcomes = Array.from({ length: 25 }, () => {
      const id = `c_v${(i++ * 13) % N}`;
      return { companyId: id, s: "filled" as const, text: `A new read ${i}. Made-up words about the company, read again from its site.`, hash: `n${i}`, host: "viewco.example" };
    });
    await T.saveAbout(outcomes as never, null, now);
    saves++;
    if (prodWrites) {
      const leaders = Array.from({ length: 25 }, (_, j) => ({ companyId: `c_v${(i * 7 + j * 31) % N}`, status: "found", functions: { Sales: { kind: "full-time", level: "VP", how: "team page", title: "VP Sales", seenAt: now, url: "https://viewco.example/team", page: "https://viewco.example/team" } }, pages: 2, team: true, press: false, robots: 0, shown: ["viewco.example/team"] }));
      await T.saveLeaders(leaders as never, null, now);
      await saveJobRun({ id: `bench-run-${k}`, job: "about", startedAt: now, status: "running", done: i, failed: 0, pages: i } as never);
      saves += 2;
    }
    lastSave = performance.now();
    if (++k % 2 === 0) {
      // What the scheduler and a member write between the job's saves: nothing any record reads.
      await T.tableInternals.mutate(((s: { schedule?: Record<string, unknown> }) => void ((s.schedule ??= {}).benchNote = now)) as never);
      await T.perform(made.members[60 + (k % 50)].token, { type: "follow", companyId: T.tableInternals.pubId(`c_v${(k * 17) % N}`), on: true } as never, "https://bench.example.com").catch(() => {});
      saves += 2;
      lastSave = performance.now();
    }
  }
})();
const reader = async (who: "member" | "admin", token: string, every: number) => {
  while (!stop) {
    const before = lastSave;
    const r = await load(token);
    times[who].push(r.ms);
    // A load that began within a second of a save, or had one land while it ran.
    if (who === "member" && (lastSave !== before || performance.now() - r.ms - lastSave < 1000)) times.afterSave.push(r.ms);
    await sleep(every);
  }
};
const readers = [reader("member", memberTok, 400), reader("admin", adminTok, 700)];
await sleep(SECONDS * 1000);
stop = true;
await Promise.all([writer, ...readers]);
clearInterval(ticker);

const st = T.sharedViewStats();
const totals = S.slowTotals() as Record<string, { ms: number; n: number; max: number }>;
const out = {
  companies: N,
  stateMB: +(made.bytes / 1048576).toFixed(1),
  seconds: SECONDS,
  saves,
  cold: { member: Math.round(cold.member), admin: Math.round(cold.admin), hold: Math.round(coldHold) },
  member: { n: times.member.length, p50: q(times.member, 50), p95: q(times.member, 95), max: q(times.member, 100) },
  memberAfterSave: { n: times.afterSave.length, p50: q(times.afterSave, 50), p95: q(times.afterSave, 95), max: q(times.afterSave, 100) },
  admin: { n: times.admin.length, p50: q(times.admin, 50), p95: q(times.admin, 95), max: q(times.admin, 100) },
  hold: { longest: Math.round(hold), over100: holds100 },
  shared: { whole: st.builds - stats0.builds, patched: st.patches - stats0.patches },
  rssMB: { start: Math.round(mem0.rss / 1048576), afterFirstTables: Math.round(mem1.rss / 1048576), end: Math.round(process.memoryUsage().rss / 1048576) },
  // With node --expose-gc: the heap still held after a full collection at the end (what is kept, not what is waiting to be collected).
  heapAfterGcMB: (globalThis as { gc?: () => void }).gc ? ((globalThis as unknown as { gc: () => void }).gc(), Math.round(process.memoryUsage().heapUsed / 1048576)) : null,
  sections: Object.fromEntries(Object.entries(totals).sort((a, b) => b[1].ms - a[1].ms).slice(0, 24).map(([k, t]) => [k, { n: t.n, max: Math.round(t.max), ms: Math.round(t.ms) }])),
};
if (asJson) console.log(JSON.stringify(out));
else {
  console.log(`made-up seed, ${out.companies} companies, state ${out.stateMB} MB, ${out.seconds} s, ${out.saves} saves`);
  console.log(`first tables after boot:     member ${out.cold.member} ms, admin ${out.cold.admin} ms, longest hold ${out.cold.hold} ms`);
  console.log(`member table:                n ${out.member.n}, p50 ${out.member.p50} ms, p95 ${out.member.p95} ms, max ${out.member.max} ms`);
  console.log(`member table after a save:   n ${out.memberAfterSave.n}, p50 ${out.memberAfterSave.p50} ms, p95 ${out.memberAfterSave.p95} ms, max ${out.memberAfterSave.max} ms`);
  console.log(`admin table:                 n ${out.admin.n}, p50 ${out.admin.p50} ms, p95 ${out.admin.p95} ms, max ${out.admin.max} ms`);
  console.log(`longest hold of the thread:  ${out.hold.longest} ms (${out.hold.over100} over 100 ms)`);
  console.log(`  timed inside it:           ${holdRan || "nothing timed"}`);
  console.log(`shared part:                 built whole ${out.shared.whole} times, from the one before ${out.shared.patched} times`);
  console.log(`memory (rss):                ${out.rssMB.start} MB at start, ${out.rssMB.afterFirstTables} MB after the first tables, ${out.rssMB.end} MB at the end`);
  if (out.heapAfterGcMB !== null) console.log(`heap after a full collection: ${out.heapAfterGcMB} MB`);
  for (const [k, t] of Object.entries(out.sections)) console.log(`  ${k.padEnd(22)} x${t.n}  max ${t.max} ms  total ${t.ms} ms`);
}
rmSync(dir, { recursive: true, force: true });
process.exit(0);
