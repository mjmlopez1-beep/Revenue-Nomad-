/**
 * The admin portal's made-up world at production's size (scripts/test-admin2.mts's perf part, and
 * scripts/bench-admin.mts): a seed of ADMIN_PERF_COMPANIES companies (30,000), people (50,000) and seed members (5,000),
 * and a state with a ledger, seen, profiles, pipelines and the other per-member records an admin's numbers read. The
 * owner is a seed member and an admin; a few accounts are test accounts (made as tests, .invalid, the team), so the
 * test-account rule always has something to leave out, as it does in production. Every name, address and token is made up.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const OWNER_EMAIL = "owner-perf@example.com";
export const TEAM_EMAIL = "team-perf@example.com";
export const OWNER_TOKEN = "tok-adminperf-owner-made-up-0000";

export function makeAdminWorld(o: { companies?: number; people?: number; seedMembers?: number; joined?: number } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-adminperf-"));
  const dataDir = path.join(dir, "data");
  mkdirSync(dataDir);
  let x = 11;
  const rnd = () => (x = (x * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const int = (n: number) => Math.floor(rnd() * n);
  const pick = <T,>(xs: readonly T[]) => xs[int(xs.length)];
  const DAY = 86_400_000;
  const now = Date.now();
  const ago = (days: number) => new Date(now - days * DAY).toISOString();
  const monthAgo = (n: number) => {
    const d = new Date(now);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - n);
    return d.toISOString().slice(0, 7);
  };
  const N = o.companies ?? 30_000;
  const P = o.people ?? 50_000;
  const SM = o.seedMembers ?? 5_000;
  const J = o.joined ?? 600;
  const IND = ["SaaS", "Fintech", "Health Care", "Insurance", "E-Commerce", "Education", "Industrial Manufacturing", "Cybersecurity"];
  const EMP = ["11–50", "51–200", "201–500", "501–1,000"];
  const REV = ["$1M–$5M", "$5M–$20M", "$12M", "$50M–$100M"];
  const HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Raleigh, NC", "Seattle, WA", "Chicago, IL"];
  const FNS = ["Marketing", "Sales", "Finance", "RevOps", "Operations", "Technology"];
  const FIRST = ["Ari", "Bea", "Cy", "Di", "Ed", "Flo", "Gus", "Hal", "Ida", "Jem", "Kit", "Lou", "Max", "Nan", "Oz", "Pam"];
  const LAST = ["Ardenap", "Bexleyap", "Corranap", "Delmontap", "Everlyap", "Farrowap", "Galtap", "Haleap"];

  const seedMembers = Array.from({ length: SM }, (_, i) => ({ id: `mem_ap${i}`, name: `${FIRST[i % 16]} Adminperf${i}`, email: `ap${i}@example.com`, title: `Fractional ${FNS[i % FNS.length]} lead`, token: `tok-adminperf-${i}-made-up-0000` }));
  seedMembers[0] = { ...seedMembers[0], email: OWNER_EMAIL, token: OWNER_TOKEN, name: "Olive Ownerap" };
  // A seed member whose name says test: a test account by the rule. (Every seed address stays at example.com, as a
  // made-up seed's do, so example.com alone marks nobody.)
  seedMembers[1] = { ...seedMembers[1], name: "Tester Adminperf" };
  const companies = Array.from({ length: N }, (_, i) => ({ id: `c_ap${i}`, fields: { name: `Adminperfco ${i} Labs`, website: `adminperfco${i}.example`, industry: pick(IND), employees: pick(EMP), revenue: pick(REV), hq: pick(HQ) } }));
  const engagements: Record<string, unknown>[] = [];
  for (let i = 0; i < N; i++) {
    const fn = pick(FNS);
    const holder = i < 3000 ? seedMembers[(i * 7) % SM] : null;
    engagements.push({
      id: `e_ap${i}`,
      companyId: `c_ap${i}`,
      verified: false,
      addedAt: ago(1 + int(200)),
      fields: { source: holder ? "Member success story" : "Seat scan", operator: holder ? holder.name : `${pick(FIRST)} ${pick(LAST)} ${i}`, role: `Fractional ${fn} Lead`, function: fn, type: "Fractional", start: monthAgo(6 + (i % 18)), ...(i % 3 ? { status: "Active", end: "Ongoing" } : { status: "Ended", end: monthAgo(2), rate: "$9k/mo", hours: "20" }) },
    });
    if (i % 3 === 0) engagements.push({ id: `e_apo${i}`, companyId: `c_ap${i}`, verified: false, fields: { source: "Demand scan", role: `Fractional ${fn}`, function: fn, status: "Open role", posting: `https://adminperfco${i}.example/jobs` } });
  }
  const contacts = Array.from({ length: P }, (_, i) => ({ id: `p_ap${i}`, engagementId: `e_ap${i % N}`, fields: { name: `${pick(FIRST)} ${pick(LAST)} c${i}`, title: pick(["CEO", "CFO", "VP Sales", "COO"]), relationship: "Hiring for the seat", linkedin: `https://www.linkedin.com/in/adminperf-${i}` } }));

  // Site sign-ups: most real, a few test accounts (made as tests, .invalid, the team).
  const joined = Array.from({ length: J }, (_, i) => ({
    id: `mem_apj${i}`,
    name: `${FIRST[i % 16]} Joinap${i}`,
    email: i === 0 ? TEAM_EMAIL : i % 97 === 5 ? `j${i}@mail.invalid` : `apj${i}@example.com`,
    title: "Fractional COO",
    token: `tok-adminperf-j${i}-made-up-0000`,
    at: ago(1 + int(120)),
    ...(i % 101 === 7 ? { test: { plan: "free", by: seedMembers[0].id } } : {}),
  }));
  const everyone = [...seedMembers, ...joined];
  const active = everyone.filter((_, i) => i % 3 === 0);

  const values: Record<string, unknown> = {};
  const unlocks: Record<string, string[]> = {};
  const ledger: Record<string, unknown>[] = [];
  for (let k = 0; k < 25_000; k++) {
    const e = `e_ap${int(N)}`;
    const by = pick(active);
    const field = pick(["rate", "hours", "why", "start"]);
    const key = `${e}.${field}`;
    if (values[key]) continue;
    const at = ago(1 + int(300));
    values[key] = { value: field === "rate" ? `$${5 + int(10)}k/mo` : field === "hours" ? String(10 + int(20)) : field === "why" ? "Needed a pipeline before a raise" : monthAgo(3 + int(20)), by: by.id, at, status: "live" };
    ledger.push({ memberId: by.id, delta: 1, reason: "fill", ref: key, at });
  }
  const keys = Object.keys(values);
  for (let k = 0; k < 40_000; k++) {
    const who = pick(active);
    if (k % 4 === 0) {
      const c = `c_ap${int(N)}.identity`;
      const list = (unlocks[c] ??= []);
      if (list.includes(who.id)) continue;
      list.push(who.id);
      ledger.push({ memberId: who.id, delta: -3, reason: "unlock", ref: c, at: ago(1 + int(200)) });
      continue;
    }
    const key = keys[int(keys.length)];
    const list = (unlocks[key] ??= []);
    if (list.includes(who.id)) continue;
    list.push(who.id);
    ledger.push({ memberId: who.id, delta: -1, reason: "unlock", ref: key, at: ago(1 + int(200)) });
  }
  for (let k = 0; k < 40_000; k++) ledger.push({ memberId: pick(everyone).id, delta: 2, reason: "signup", ref: "signup", at: ago(1 + int(300)) });
  ledger.sort((a, b) => String(a.at).localeCompare(String(b.at)));

  const seen: Record<string, string> = {};
  const firstOpen: Record<string, string> = {};
  const visitDays: Record<string, { n: number; last: string }> = {};
  const profiles: Record<string, unknown> = {};
  const pipeline: Record<string, unknown> = {};
  const planOpens: Record<string, Record<string, string>> = {};
  const billing: Record<string, unknown> = {};
  const signals: Record<string, unknown>[] = [];
  const lockedViews: Record<string, unknown>[] = [];
  active.forEach((m, i) => {
    seen[m.id] = ago(int(60) + rnd());
    if (i % 2 === 0) firstOpen[m.id] = ago(10 + int(100));
    visitDays[m.id] = { n: 1 + int(20), last: seen[m.id].slice(0, 10) };
    profiles[m.id] = { onboarded: i % 2 === 0, function: FNS[i % FNS.length], icp: { industries: [IND[i % IND.length]], employees: ["51–200"], revenue: [], countries: ["United States"] } };
    if (i % 3 === 0) {
      const entries = Array.from({ length: 1 + (i % 6) }, (_, k) => {
        const created = 1 + int(120);
        const dates: Record<string, string> = { reach: ago(created) };
        if (k % 2 === 0) dates.sent = ago(Math.max(0, created - 1));
        if (k % 4 === 0) dates.replied = ago(Math.max(0, created - 2));
        if (k % 8 === 0) dates.meeting = ago(Math.max(0, created - 3));
        return { id: `pl_${m.id}_${k}`, companyId: `c_ap${int(N)}`, stage: dates.meeting ? "meeting" : dates.replied ? "replied" : dates.sent ? "sent" : "reach", channel: "email", to: {}, source: "you", dates, via: {}, due: null, follow: 0, lastOut: ago(created), seen: {}, notes: [], log: [], createdAt: ago(created), updatedAt: ago(created) };
      });
      pipeline[m.id] = { entries, intros: i % 9 === 0 ? [{ id: `in_${m.id}`, companyId: null, introducer: { name: "X" }, status: i % 18 === 0 ? "made" : "asked", askedAt: ago(5) }] : [] };
    }
    if (i % 4 === 0) planOpens[m.id] = Object.fromEntries(Array.from({ length: 3 }, (_, k) => [`c_ap${int(N)}`, ago(k + 1)]));
    if (i % 5 === 0) billing[m.id] = i % 10 === 0 ? { proUntil: ago(-20), interval: "month", tier: "pro", paidSince: ago(40) } : { trialStartedAt: ago(5), trialEndsAt: ago(-2 - (i % 9)) };
    if (i % 7 === 0) signals.push({ memberId: m.id, name: "wall", where: "company", at: ago(int(30)) });
    for (let k = 0; k < 3; k++) lockedViews.push({ memberId: m.id, companyId: `c_ap${int(N)}`, day: ago(int(40)).slice(0, 10) });
  });
  const invites = Array.from({ length: 800 }, (_, i) => ({ id: `gi${i}`, by: pick(active).id, to: `h-${i}`, src: "one", at: ago(int(60)), path: "/", ...(i % 5 === 0 ? { joined: joined[int(J)].id, joinedAt: ago(int(30)) } : {}) }));
  const reportLog = Array.from({ length: 2000 }, () => ({ memberId: pick(active).id, ref: `c_ap${int(N)}.industry`, at: ago(int(60)) }));
  const pendingSeats = Array.from({ length: 200 }, (_, i) => ({ memberId: pick(active).id, engagementId: `e_ap${i * 13}`, companyId: `c_ap${i * 13}`, at: ago(int(20)) }));
  const roleClaims = Array.from({ length: 200 }, (_, i) => ({ memberId: pick(active).id, engagementId: `e_ap${i * 17}`, at: ago(int(20)) }));

  writeFileSync(
    path.join(dataDir, "intel.json"),
    JSON.stringify({ members: joined, ledger, values, unlocks, verifications: {}, seen, firstOpen, visitDays, profiles, pipeline, planOpens, billing: { members: billing }, signals, lockedViews, reportLog, pendingSeats, roleClaims, grow: { cap: {}, pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {}, invites } }),
  );
  const seedFile = path.join(dir, "seed.json");
  writeFileSync(seedFile, JSON.stringify({ builtAt: ago(30), members: seedMembers, companies, engagements, contacts }));
  const env: Record<string, string> = {
    RN_DATA_DIR: dataDir,
    RN_INTEL_SEED: seedFile,
    RN_INTEL_SEED_KEY: Buffer.alloc(32, 9).toString("base64"),
    RN_ADMIN_EMAILS: `${OWNER_EMAIL}, ${TEAM_EMAIL}`,
    RN_PUBLIC_URL: "https://post.example.com",
    RN_LOGO_LOOKUP: "off",
    RN_SCAN_TEST: "1",
    RN_SCHEDULER: "0",
    RN_DIGEST: "0",
    RN_FREE_COMPANY: "off",
  };
  return { dir, env, ownerToken: OWNER_TOKEN, sizes: { companies: N, people: P, seedMembers: SM, joined: J, ledger: ledger.length } };
}
