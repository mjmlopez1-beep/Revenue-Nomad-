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
 * Prints p50, p95 and the slowest load of each, the longest hold, how often the shared part was built whole and from
 * the one before, and where the time went (lib/slow.ts totals). --json prints one JSON line instead.
 */
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const secAt = args.indexOf("--seconds");
const SECONDS = Math.max(5, Number(secAt >= 0 ? args[secAt + 1] : 40) || 40);

const dir = mkdtempSync(path.join(tmpdir(), "rn-bench-views-"));
const dataDir = path.join(dir, "data");
mkdirSync(dataDir);

const rnd = (() => {
  let x = 11;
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
const coAt = args.indexOf("--companies");
const N = Math.max(200, Number(coAt >= 0 ? args[coAt + 1] : 7400) || 7400);
const ADMIN = "bench-admin@example.com";
/** A made-up seed the size of the real one (as scripts/bench-startup.mts makes it), and a state of about 14 MB. */
export function madeUp(dataDir: string, seedFile: string, n = N) {
  const IND = ["SaaS", "Fintech", "Health Care", "Insurance", "E-Commerce", "Education", "Industrial Manufacturing", "Cybersecurity"];
  const EMP = ["11–50", "51–200", "201–500", "501–1,000"];
  const REV = ["$1M–$5M", "$5M–$20M", "$20M–$50M", "$50M–$100M"];
  const HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Raleigh, NC", "Seattle, WA", "Chicago, IL", "Atlanta, GA", "Toronto, Canada"];
  const FNS = ["Marketing", "Sales", "Finance", "RevOps", "Operations", "Technology"];
  const FIRST = ["Ari", "Bea", "Cy", "Di", "Ed", "Flo", "Gus", "Hal", "Ida", "Jem", "Kit", "Lou", "Max", "Nan", "Oz", "Pam", "Quin", "Ros", "Sol", "Tam"];
  const LAST = ["Ardenqv", "Bexleyqv", "Corranqv", "Delmontqv", "Everlyqv", "Farrowqv", "Galtqv", "Haleqv", "Ivesqv", "Jessopqv", "Kerrowqv", "Lanyardqv", "Morrowqv", "Nettleqv"];
  const members = Array.from({ length: 280 }, (_, i) => ({ id: `mem_v${i}`, name: `${FIRST[i % 20]} Viewqv${i}`, email: i === 0 ? ADMIN : `v${i}@example.com`, title: `Fractional ${pick(FNS)} lead`, token: `tok-views-${i}-x0000` }));
  const companies = Array.from({ length: n }, (_, i) => ({
    id: `c_v${i}`,
    fields: { name: `Viewco ${i} Labs`, website: `viewco${i}.example`, industry: pick(IND), employees: pick(EMP), revenue: pick(REV), hq: pick(HQ), linkedin: `https://www.linkedin.com/company/viewco${i}` },
  }));
  const engagements: Record<string, unknown>[] = [];
  const contacts: Record<string, unknown>[] = [];
  for (let i = 0; i < n; i++) {
    const fn = pick(FNS);
    const member = i < 600 ? members[i % members.length] : null;
    engagements.push({
      id: `e_v${i}`,
      companyId: `c_v${i}`,
      verified: false,
      fields: { source: member ? "Member success story" : "Seat scan", ...(i % 2 || member ? { operator: member ? member.name : `${pick(FIRST)} ${pick(LAST)} ${i}` } : {}), role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: monthAgo(6 + (i % 18)), ...(i % 3 ? { status: "Active", end: "Ongoing" } : { status: "Ended", end: monthAgo(2), rate: "$9k/mo", hours: "20" }) },
    });
    if (i % 2 === 0) engagements.push({ id: `e_vp${i}`, companyId: `c_v${Math.floor(rnd() * n)}`, verified: false, fields: { source: "Seat scan", operator: `${pick(FIRST)} ${pick(LAST)} p${i}`, role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: "2022-03", status: "Ended", end: "2024-01" } });
    if (i % 3 === 0) engagements.push({ id: `e_vo${i}`, companyId: `c_v${i}`, verified: false, fields: { source: "Demand scan", role: `Fractional ${fn}`, function: fn, status: "Open role", posting: `https://viewco${i}.example/jobs` } });
    contacts.push({ id: `p_v${i}`, engagementId: `e_v${i}`, fields: { name: `${pick(FIRST)} ${pick(LAST)} c${i}`, title: "CEO", relationship: "Hiring for the seat", linkedin: `https://www.linkedin.com/in/view-ceo-${i}` } });
  }
  // The state: an About from the website at most companies (the longest text on file), each with its read status, a
  // credit history, and every member onboarded with a few companies unlocked and followed.
  const at = new Date(Date.now() - 3 * DAY).toISOString();
  const values: Record<string, unknown> = {};
  const aboutCos: Record<string, unknown> = {};
  const words = "Made-up words about what this company makes, who it sells to and how it came to be. ";
  for (let i = 0; i < n; i++) {
    if (i % 8 === 7) continue;
    values[`c_v${i}.about`] = { value: `Viewco ${i}. ${words.repeat(18)}`, by: "website", at, status: "live" };
    aboutCos[`c_v${i}`] = { s: "filled", at, hash: `h${i}`, host: `viewco${i}.example` };
  }
  const unlocks: Record<string, string[]> = {};
  const follows: Record<string, string[]> = {};
  const ledger: Record<string, unknown>[] = [];
  members.forEach((m, k) => {
    for (let j = 0; j < 12; j++) {
      const c = `c_v${(k * 37 + j * 101) % n}`;
      (unlocks[`${c}.identity`] ??= []).push(m.id);
      ledger.push({ memberId: m.id, delta: -2, reason: "unlock", ref: `${c}.identity`, at });
    }
    follows[m.id] = Array.from({ length: 6 }, (_, j) => `c_v${(k * 53 + j * 211) % n}`);
    for (let j = 0; j < 60; j++) ledger.push({ memberId: m.id, delta: 1, reason: "fill", ref: `c_v${(k * 11 + j * 7) % n}.ownership`, at });
  });
  for (let i = 0; i < 1500; i++) values[`c_v${(i * 5) % n}.ownership`] = { value: i % 2 ? "VC-backed" : "Bootstrapped", by: members[1 + (i % 200)].id, at, status: "live" };
  const state = {
    ledger,
    values,
    unlocks,
    follows,
    seen: Object.fromEntries(members.map((m) => [m.id, at])),
    about: { companies: aboutCos, lastRun: null },
    profiles: Object.fromEntries(members.map((m, i) => [m.id, { onboarded: true, function: FNS[i % FNS.length], icp: { industries: [IND[i % IND.length]], employees: ["51–200"], revenue: [], countries: ["United States"] } }])),
  };
  writeFileSync(path.join(dataDir, "intel.json"), JSON.stringify(state));
  writeFileSync(seedFile, JSON.stringify({ builtAt: new Date(Date.now() - 30 * DAY).toISOString(), members, companies, engagements, contacts }));
  return { members, admin: members[0], bytes: statSync(path.join(dataDir, "intel.json")).size };
}

const made = madeUp(dataDir, path.join(dir, "seed.json"));
Object.assign(process.env, { RN_DATA_DIR: dataDir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: ADMIN, RN_LOGO_LOOKUP: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_SKIN: "1", RN_UI3: "on", RN_STARTER_CREDITS: "25", RN_SLOW: "off" });
for (const k of ["RN_INTEL_SEED_KEY", "RN_BILLING", "RN_SCAN", "RN_RADAR", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "RN_BACKUP_S3_ENDPOINT"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const T = await import("../lib/table");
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
  for (const [k, t] of Object.entries(out.sections)) console.log(`  ${k.padEnd(22)} x${t.n}  max ${t.max} ms  total ${t.ms} ms`);
}
rmSync(dir, { recursive: true, force: true });
process.exit(0);
