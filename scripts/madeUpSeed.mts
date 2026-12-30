/**
 * A made-up seed and state the size of production's, for the benchmarks and the browser checks that need a big table
 * (scripts/bench-views.mts, scripts/perf-measure.mts, scripts/test-loading.mts). Every name, company and token in it
 * is invented. Nothing here reads real data.
 */
import { dice, letters } from "./dice.mjs";
import { writeFileSync, statSync } from "node:fs";
import path from "node:path";

export const MADE_UP_ADMIN = "bench-admin@example.com";
const rnd = dice(11);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
export const DAY = 86_400_000;
const monthAgo = (n: number) => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};
/** A made-up seed the size of the real one (as scripts/bench-startup.mts makes it), and a state of about 14 MB. */
export function madeUp(dataDir: string, seedFile: string, n = 7400) {
  const IND = ["SaaS", "Fintech", "Health Care", "Insurance", "E-Commerce", "Education", "Industrial Manufacturing", "Cybersecurity"];
  const EMP = ["11–50", "51–200", "201–500", "501–1,000"];
  const REV = ["$1M–$5M", "$5M–$20M", "$20M–$50M", "$50M–$100M"];
  const HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Raleigh, NC", "Seattle, WA", "Chicago, IL", "Atlanta, GA", "Toronto, Canada"];
  const FNS = ["Marketing", "Sales", "Finance", "RevOps", "Operations", "Technology"];
  const FIRST = ["Ari", "Bea", "Cy", "Di", "Ed", "Flo", "Gus", "Hal", "Ida", "Jem", "Kit", "Lou", "Max", "Nan", "Oz", "Pam", "Quin", "Ros", "Sol", "Tam"];
  const LAST = ["Ardenqv", "Bexleyqv", "Corranqv", "Delmontqv", "Everlyqv", "Farrowqv", "Galtqv", "Haleqv", "Ivesqv", "Jessopqv", "Kerrowqv", "Lanyardqv", "Morrowqv", "Nettleqv"];
  const members = Array.from({ length: 280 }, (_, i) => ({ id: `mem_v${i}`, name: `${FIRST[i % 20]} Viewqv${letters(i)}`, email: i === 0 ? MADE_UP_ADMIN : `v${i}@example.com`, title: `Fractional ${pick(FNS)} lead`, token: `tok-views-${i}-x0000` }));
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
  // Its open roles are as old as the file. At 30 days they were still hiring until noon UTC and no longer after it (lib/firstThree.ts), so Home emptied each afternoon.
  writeFileSync(seedFile, JSON.stringify({ builtAt: new Date(Date.now() - 20 * DAY).toISOString(), members, companies, engagements, contacts }));
  return { members, admin: members[0], bytes: statSync(path.join(dataDir, "intel.json")).size };
}

