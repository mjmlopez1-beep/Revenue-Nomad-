/**
 * The made-up world of the perf suite (scripts/test-perf-load.mts): a seed and a state the size of production's, in a
 * new temporary folder. Every name, company, address and token is made up.
 *
 *  - 7,400 companies (PERF_COMPANIES), about 15,000 seats (held, past and open roles) and 7,400 people;
 *  - 280 members, of whom 25 sign in (ACTIVE): a third on Free, a third on the trial, a third on Pro;
 *  - a state with history, so a save is as big as production's (several MB): about 12,000 facts members added,
 *    15,000 unlocks, 4,000 confirmations and 30,000 credit lines (PERF_HISTORY=0 leaves it out).
 */
import { dice, letters } from "./dice.mjs";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const IND = ["SaaS", "Fintech", "Health Care", "Insurance", "E-Commerce", "Education", "Industrial Manufacturing", "Cybersecurity"];
const EMP = ["11–50", "51–200", "201–500", "501–1,000"];
const REV = ["$1M–$5M", "$5M–$20M", "$20M–$50M", "$50M–$100M"];
const HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Raleigh, NC", "Seattle, WA", "Chicago, IL", "San Diego, CA", "Toronto, ON"];
export const FNS = ["Marketing", "Sales", "Finance", "RevOps", "Operations", "Technology"];
export const FIRST = ["Ari", "Bea", "Cy", "Di", "Ed", "Flo", "Gus", "Hal", "Ida", "Jem", "Kit", "Lou", "Max", "Nan", "Oz", "Pam"];
const LAST = ["Ardenpf", "Bexleypf", "Corranpf", "Delmontpf", "Everlypf", "Farrowpf", "Galtpf", "Halepf"];

export type PerfMember = { id: string; name: string; email: string; title: string; token: string };

/** `seated: "active"`: only the 25 who sign in hold seats, for a suite that works every member out from nothing many times. */
export function makeWorld(opts: { companies?: number; history?: boolean; seated?: "all" | "active" } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-perf-"));
  const dataDir = path.join(dir, "data");
  mkdirSync(dataDir);
  const rnd = dice(7);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
  const monthAgo = (n: number) => {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - n);
    return d.toISOString().slice(0, 7);
  };
  const N = opts.companies ?? Number(process.env.PERF_COMPANIES ?? 7400);
  const history = opts.history ?? process.env.PERF_HISTORY !== "0";
  const members: PerfMember[] = Array.from({ length: 280 }, (_, i) => ({ id: `mem_pf${i}`, name: `${FIRST[i % 16]} Perfpf${letters(i)}`, email: `pf${i}@example.com`, title: `Fractional ${FNS[i % FNS.length]} lead`, token: `tok-perf-${i}-made-up-0000` }));
  const companies = Array.from({ length: N }, (_, i) => ({ id: `c_pf${i}`, fields: { name: `Perfco ${i} Labs`, website: `perfco${i}.example`, industry: pick(IND), employees: pick(EMP), revenue: pick(REV), hq: pick(HQ) } }));
  const engagements: { id: string; companyId: string; verified: boolean; fields: Record<string, string> }[] = [];
  const contacts: Record<string, unknown>[] = [];
  for (let i = 0; i < N; i++) {
    const fn = pick(FNS);
    const m = i % members.length;
    const member = i < 600 && (opts.seated !== "active" || (m >= 100 && m < 125)) ? members[m] : null;
    engagements.push({
      id: `e_pf${i}`,
      companyId: `c_pf${i}`,
      verified: false,
      fields: { source: member ? "Member success story" : "Seat scan", ...(i % 2 || member ? { operator: member ? member.name : `${pick(FIRST)} ${pick(LAST)} ${i}` } : {}), role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: monthAgo(6 + (i % 18)), ...(i % 3 ? { status: "Active", end: "Ongoing" } : { status: "Ended", end: monthAgo(2), rate: "$9k/mo", hours: "20" }) },
    });
    if (i % 2 === 0) engagements.push({ id: `e_pfp${i}`, companyId: `c_pf${Math.floor(rnd() * N)}`, verified: false, fields: { source: "Seat scan", operator: `${pick(FIRST)} ${pick(LAST)} p${i}`, role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: "2022-03", status: "Ended", end: "2024-01" } });
    if (i % 3 === 0) engagements.push({ id: `e_pfo${i}`, companyId: `c_pf${i}`, verified: false, fields: { source: "Demand scan", role: `Fractional ${fn}`, function: fn, status: "Open role", posting: `https://perfco${i}.example/jobs` } });
    contacts.push({ id: `p_pf${i}`, engagementId: `e_pf${i}`, fields: { name: `${pick(FIRST)} ${pick(LAST)} c${i}`, title: "CEO", relationship: "Hiring for the seat", linkedin: `https://www.linkedin.com/in/perf-ceo-${i}` } });
  }
  /** The 25 members who sign in: a third on Free, a third on the trial, a third on Pro. */
  const ACTIVE = members.slice(100, 125);
  const ME = ACTIVE[0];
  const WRITER = members[200];
  const DAY = 86_400_000;
  const now = Date.now();
  const plan = (i: number) =>
    i % 3 === 0 ? null : i % 3 === 1 ? { trialStartedAt: new Date(now - 3 * DAY).toISOString(), trialEndsAt: new Date(now + 11 * DAY).toISOString() } : { proUntil: new Date(now + 20 * DAY).toISOString(), interval: "month", tier: "pro" };
  const billing: Record<string, unknown> = {};
  ACTIVE.forEach((m, i) => {
    const p = plan(i);
    if (p) billing[m.id] = p;
  });
  billing[WRITER.id] = plan(2);

  // History: facts members added on seats, what they unlocked and confirmed, and the credit lines it all wrote.
  const values: Record<string, unknown> = {};
  const unlocks: Record<string, string[]> = {};
  const verifications: Record<string, string[]> = {};
  const ledger: Record<string, unknown>[] = [];
  if (history) {
    const iso = (daysAgo: number) => new Date(now - daysAgo * DAY).toISOString();
    for (let k = 0; k < 12_000; k++) {
      const e = engagements[Math.floor(rnd() * engagements.length)];
      const by = members[Math.floor(rnd() * members.length)];
      const field = pick(["rate", "hours", "why", "start"]);
      const key = `${e.id}.${field}`;
      if (values[key]) continue;
      const at = iso(1 + Math.floor(rnd() * 300));
      values[key] = { value: field === "rate" ? `$${5 + Math.floor(rnd() * 10)}k/mo` : field === "hours" ? String(10 + Math.floor(rnd() * 20)) : field === "why" ? "Needed a pipeline before a raise" : monthAgo(3 + Math.floor(rnd() * 20)), by: by.id, at, status: "live" };
      ledger.push({ memberId: by.id, delta: 1, reason: "add", ref: key, at });
    }
    const keys = Object.keys(values);
    for (let k = 0; k < 15_000; k++) {
      const key = keys[Math.floor(rnd() * keys.length)];
      const who = members[Math.floor(rnd() * members.length)];
      const list = (unlocks[key] ??= []);
      if (list.includes(who.id)) continue;
      list.push(who.id);
      ledger.push({ memberId: who.id, delta: -1, reason: "unlock", ref: key, at: iso(1 + Math.floor(rnd() * 200)) });
    }
    for (let k = 0; k < 4_000; k++) {
      const key = keys[Math.floor(rnd() * keys.length)];
      const who = members[Math.floor(rnd() * members.length)];
      const list = (verifications[key] ??= []);
      if (!list.includes(who.id)) list.push(who.id);
    }
    for (let k = ledger.length; k < 30_000; k++) ledger.push({ memberId: members[Math.floor(rnd() * members.length)].id, delta: 2, reason: "signup", ref: "signup", at: iso(1 + Math.floor(rnd() * 300)) });
  }
  writeFileSync(
    path.join(dataDir, "intel.json"),
    JSON.stringify({
      ledger,
      values,
      unlocks,
      verifications,
      seen: {},
      billing: { members: billing },
      profiles: Object.fromEntries(members.map((m, i) => [m.id, { onboarded: true, fractionals: true, function: FNS[i % FNS.length], icp: { industries: [IND[i % IND.length], IND[(i + 3) % IND.length]], employees: ["51–200", "201–500"], revenue: [], countries: ["United States"] } }])),
    }),
  );
  const seedFile = path.join(dir, "seed.json");
  writeFileSync(seedFile, JSON.stringify({ builtAt: new Date(now - 30 * DAY).toISOString(), members, companies, engagements, contacts }));

  /** A LinkedIn connections file: `n` made-up connections, a third at companies on Merlin. */
  const linkedIn = (n: number, tag: string) => {
    const lines = ["Notes:", "", "First Name,Last Name,URL,Email Address,Company,Position,Connected On"];
    for (let i = 0; i < n; i++) lines.push(`${pick(FIRST)},Conn${tag}pf${i},https://www.linkedin.com/in/perf-${tag}-${i},,${i % 3 === 0 ? `Perfco ${Math.floor(rnd() * N)} Labs` : `Elsewhere Co ${i}`},${pick(["CEO", "VP Sales", "CFO", "Engineer"])},01 Jan 2024`);
    return lines.join("\n");
  };
  /** The env a server (or lib/table.ts in process) runs this world with: billing live with a made-up Stripe nothing calls. */
  const env = (base: string): Record<string, string> => ({
    RN_DATA_DIR: dataDir,
    RN_INTEL_SEED: seedFile,
    RN_STARTER_CREDITS: "25",
    RN_SCAN_TEST: "1",
    RN_LOGO_LOOKUP: "off",
    RN_FREE_COMPANY: "off",
    RN_PUBLIC_URL: base,
    RN_ID_SECRET: "perf-id-secret-made-up",
    // A made-up seed key, so seats have claim links (Invite to connect) as in production. The seed is plain JSON.
    RN_INTEL_SEED_KEY: Buffer.from("made-up-perf-claim-key-000000001").toString("base64"),
    RN_SCHEDULER: "0",
    RN_DIGEST: "0",
    RN_UI3: "on",
    RN_WORKFLOWS: "on",
    RN_BILLING: "1",
    STRIPE_SECRET_KEY: "sk_test_madeup_not_a_key",
    STRIPE_WEBHOOK_SECRET: "whsec_madeup",
    STRIPE_PRICE_MONTH: "price_madeup_month",
    STRIPE_PRICE_YEAR: "price_madeup_year",
    STRIPE_PRICE_CLOSE_MONTH: "price_madeup_close_month",
    STRIPE_PRICE_CLOSE_YEAR: "price_madeup_close_year",
    STRIPE_PRICE_TOPUP: "price_madeup_topup",
  });
  return { dir, dataDir, seedFile, members, companies, ACTIVE, ME, WRITER, FIRST, N, pick, rnd, linkedIn, env };
}

/** What the website reads leave on file in production, added to a made-up world: every company read for its leaders, 3,000 departures and arrivals, and its members seen lately. */
export function productionShape(W: ReturnType<typeof makeWorld>): void {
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
