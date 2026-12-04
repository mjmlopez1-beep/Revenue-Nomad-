/**
 * How long a signed-in member waits on "/" before Home can be used, measured in process.
 *
 *   npx tsx scripts/bench-startup.mts [--runs N] [--json]
 *   RN_INTEL_SEED_KEY=... npx tsx scripts/bench-startup.mts --real [--runs N]
 *
 * Without --real it builds a made-up seed the size of the real one (7,400 companies, about 14,000
 * seats and roles, 7,400 people, 280 members) in a temporary folder: every name, company and token
 * in it is invented, and it is removed at the end. With --real the app opens data/intel-seed.enc
 * itself (lib/table.ts loadSeed) with the RN_INTEL_SEED_KEY the operator put in the environment;
 * this script never reads, prints or writes the seed or the key, and never prints a token.
 *
 * Seed members are signed in the way the other benches do it (scripts/fractionals-perf.mts): by
 * their seed token, a different member each run, so no run reads another's cache.
 *
 * What it times, per run, on a state with nothing in it yet (a cold member, a warm process):
 *   - first: GET /api/table?first=1 on Home's address (lib/firstPage.ts firstPage: Today's answer)
 *   - home: time to first interactive Home. The first call, then what Home reads before its
 *     panels can be used (Warm paths' list, the pipeline, the member's known people), in the order
 *     the page asks for them. In one Node process these run one after another, as they do on the
 *     server's one thread.
 *   - full: the full table the page asks for after Home has painted (buildView, packed), and its size
 *   - way: one company's way in (GET /api/paths?way=), what Warm Paths' drawing waits on
 *
 * Prints p50 and p95 of each, in milliseconds, and the first payload's size. --json prints one
 * JSON line instead (scripts/test-warmfix.mts reads it).
 */
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const real = args.includes("--real");
const asJson = args.includes("--json");
const runsAt = args.indexOf("--runs");
const RUNS = Math.max(3, Number(runsAt >= 0 ? args[runsAt + 1] : 8) || 8);
if (real && !process.env.RN_INTEL_SEED_KEY) {
  console.error("--real needs RN_INTEL_SEED_KEY in the environment (the app opens data/intel-seed.enc with it).");
  process.exit(2);
}

const dir = mkdtempSync(path.join(tmpdir(), "rn-bench-start-"));
const dataDir = path.join(dir, "data");
mkdirSync(dataDir);

/* ---------- a made-up seed the size of the real one ---------- */
const rnd = (() => {
  let x = 7;
  return () => (x = (x * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
})();
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
const DAY = 86_400_000;
const monthAgo = (n: number) => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};
function madeUpSeed(): { file: string } {
  const IND = ["SaaS", "Fintech", "Health Care", "Insurance", "E-Commerce", "Education", "Industrial Manufacturing", "Cybersecurity"];
  const EMP = ["11–50", "51–200", "201–500", "501–1,000"];
  const REV = ["$1M–$5M", "$5M–$20M", "$20M–$50M", "$50M–$100M"];
  const HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Raleigh, NC", "Seattle, WA", "Chicago, IL", "Atlanta, GA", "Toronto, Canada"];
  const FNS = ["Marketing", "Sales", "Finance", "RevOps", "Operations", "Technology"];
  const FIRST = ["Ari", "Bea", "Cy", "Di", "Ed", "Flo", "Gus", "Hal", "Ida", "Jem", "Kit", "Lou", "Max", "Nan", "Oz", "Pam", "Quin", "Ros", "Sol", "Tam"];
  const LAST = ["Ardenqb", "Bexleyqb", "Corranqb", "Delmontqb", "Everlyqb", "Farrowqb", "Galtqb", "Haleqb", "Ivesqb", "Jessopqb", "Kerrowqb", "Lanyardqb", "Morrowqb", "Nettleqb"];
  const N = 7400;
  const members = Array.from({ length: 280 }, (_, i) => ({ id: `mem_b${i}`, name: `${FIRST[i % 20]} Benchqb${i}`, email: `b${i}@example.com`, title: `Fractional ${pick(FNS)} lead`, token: `tok-bench-${i}-x0000` }));
  const companies = Array.from({ length: N }, (_, i) => ({
    id: `c_b${i}`,
    fields: { name: `Benchco ${i} Labs`, website: `benchco${i}.example`, industry: pick(IND), employees: pick(EMP), revenue: pick(REV), hq: pick(HQ), linkedin: `https://www.linkedin.com/company/benchco${i}` },
  }));
  const engagements: Record<string, unknown>[] = [];
  const contacts: Record<string, unknown>[] = [];
  for (let i = 0; i < N; i++) {
    const fn = pick(FNS);
    const member = i < 600 ? members[i % members.length] : null;
    engagements.push({
      id: `e_b${i}`,
      companyId: `c_b${i}`,
      verified: false,
      fields: { source: member ? "Member success story" : "Seat scan", ...(i % 2 || member ? { operator: member ? member.name : `${pick(FIRST)} ${pick(LAST)} ${i}` } : {}), role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: monthAgo(6 + (i % 18)), ...(i % 3 ? { status: "Active", end: "Ongoing" } : { status: "Ended", end: monthAgo(2), rate: "$9k/mo", hours: "20" }) },
    });
    if (i % 2 === 0) engagements.push({ id: `e_bp${i}`, companyId: `c_b${Math.floor(rnd() * N)}`, verified: false, fields: { source: "Seat scan", operator: `${pick(FIRST)} ${pick(LAST)} p${i}`, role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: "2022-03", status: "Ended", end: "2024-01" } });
    if (i % 3 === 0) engagements.push({ id: `e_bo${i}`, companyId: `c_b${i}`, verified: false, fields: { source: "Demand scan", role: `Fractional ${fn}`, function: fn, status: "Open role", posting: `https://benchco${i}.example/jobs` } });
    contacts.push({ id: `p_b${i}`, engagementId: `e_b${i}`, fields: { name: `${pick(FIRST)} ${pick(LAST)} c${i}`, title: "CEO", relationship: "Hiring for the seat", linkedin: `https://www.linkedin.com/in/bench-ceo-${i}` } });
  }
  // Every member onboarded, with a function and an ideal client, as members on the live state are.
  writeFileSync(
    path.join(dataDir, "intel.json"),
    JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: Object.fromEntries(members.map((m, i) => [m.id, { onboarded: true, function: FNS[i % FNS.length], icp: { industries: [IND[i % IND.length]], employees: ["51–200"], revenue: [], countries: ["United States"] } }])) }),
  );
  const file = path.join(dir, "seed.json");
  writeFileSync(file, JSON.stringify({ builtAt: new Date(Date.now() - 30 * DAY).toISOString(), members, companies, engagements, contacts }));
  return { file };
}

const seedInfo = real ? null : madeUpSeed();
Object.assign(process.env, { RN_DATA_DIR: dataDir, RN_LOGO_LOOKUP: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_SKIN: "1", RN_UI3: "on", RN_STARTER_CREDITS: "25" });
if (seedInfo) {
  process.env.RN_INTEL_SEED = seedInfo.file;
  delete process.env.RN_INTEL_SEED_KEY;
} else delete process.env.RN_INTEL_SEED;
for (const k of ["RN_BILLING", "RN_SCAN", "RN_RADAR", "RESEND_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const T = await import("../lib/table");
const { firstPage } = await import("../lib/firstPage");
const { packedViewJson } = await import("../lib/viewWire");
const { warmView, wayIn } = await import("../lib/paths/ways");
const { pipelineViewFor } = await import("../lib/pipelineActions");
const { knownView } = await import("../lib/paths/index");

const seed = await T.loadSeed();
await T.loadState();
// Seed members who are not admins, a different one each run (the same rule for both seeds).
const pool = seed.members.filter((m) => m.token && !T.isAdmin(m)).map((m) => m.token);
const tokens = pool.slice(Math.floor(pool.length / 3), Math.floor(pool.length / 3) + RUNS + 1);
if (tokens.length < RUNS + 1) {
  console.error("Not enough seed members to sign in as.");
  process.exit(2);
}

const ms = async <X,>(f: () => Promise<X>): Promise<[X, number]> => {
  const a = performance.now();
  const x = await f();
  return [x, performance.now() - a];
};
const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};

// One warm-up run (the shared part of every member's table, the seed's graph): what a server that has been up a minute holds.
{
  const t = tokens[0];
  await firstPage(t, "");
  await warmView(t);
  await T.buildView(t);
}
const first: number[] = [];
const home: number[] = [];
const full: number[] = [];
const way: number[] = [];
const parts: Record<string, number[]> = { warm: [], pipeline: [], known: [] };
let firstBytes = 0;
let fullBytes = 0;
for (let r = 1; r <= RUNS; r++) {
  const t = tokens[r];
  const [f, a] = await ms(() => firstPage(t, ""));
  firstBytes = Math.max(firstBytes, JSON.stringify(f).length);
  first.push(a);
  const [w, b] = await ms(() => warmView(t));
  const [, c] = await ms(() => pipelineViewFor(t));
  const [, d] = await ms(() => knownView(t));
  home.push(a + b + c + d);
  parts.warm.push(b);
  parts.pipeline.push(c);
  parts.known.push(d);
  const [v, e] = await ms(async () => packedViewJson(await T.buildView(t)));
  full.push(e);
  fullBytes = Math.max(fullBytes, v.length);
  const id = w && "rows" in w ? w.rows[0]?.id : null;
  if (id) way.push((await ms(() => wayIn(t, id)))[1]);
}
const out = {
  seed: real ? "real" : "made-up",
  companies: seed.companies.length,
  runs: RUNS,
  first: { p50: Math.round(q(first, 50)), p95: Math.round(q(first, 95)), bytes: firstBytes },
  home: { p50: Math.round(q(home, 50)), p95: Math.round(q(home, 95)) },
  full: { p50: Math.round(q(full, 50)), p95: Math.round(q(full, 95)), bytes: fullBytes },
  parts: Object.fromEntries(Object.entries(parts).map(([k, xs]) => [k, Math.round(q(xs, 50))])),
  way: way.length ? { p50: Math.round(q(way, 50)), p95: Math.round(q(way, 95)) } : null,
};
if (asJson) console.log(JSON.stringify(out));
else {
  console.log(`${out.seed} seed, ${out.companies} companies, ${RUNS} members, each signed in once`);
  console.log(`first /api/table call (Home's first screen): p50 ${out.first.p50} ms, p95 ${out.first.p95} ms, ${(out.first.bytes / 1024).toFixed(1)} KB`);
  console.log(`time to first interactive Home:              p50 ${out.home.p50} ms, p95 ${out.home.p95} ms (p50 of its parts: ${Object.entries(out.parts).map(([k, v]) => `${k} ${v} ms`).join(", ")})`);
  console.log(`full table after Home paints:                p50 ${out.full.p50} ms, p95 ${out.full.p95} ms, ${(out.full.bytes / 1024).toFixed(0)} KB`);
  if (out.way) console.log(`one company's way in (Warm Paths' drawing):   p50 ${out.way.p50} ms, p95 ${out.way.p95} ms`);
}
rmSync(dir, { recursive: true, force: true });
process.exit(0);
