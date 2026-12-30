/**
 * A role given as a reason to call on a company (owner's outside audit, Dec 30, 2026, point 01): a fractional VP of Sales saw a
 * student's job in the CRO's office first, then full-time sales jobs with nothing saying so.
 *
 *  - students, interns, trainees, assistants, coordinators and "office of the CRO" are never a leader's role;
 *  - every role says what it is: Fractional, Interim, Contract or Full-time (lib/roleWork.ts);
 *  - fractional first, then interim and contract, then full-time, then newest;
 *  - Role posted, the company's record, Crystal Ball, the open roles through the connector and find_clients agree.
 *
 * Made-up companies in a scratch folder. No network.
 *
 *   npx tsx scripts/test-role-work.mts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const log = console.log;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n     got ${JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

const DAY = 86_400_000;
const NOW = Date.now();
const iso = (days: number) => new Date(NOW - days * DAY).toISOString();
/** The newest first: the wrong ones are the newest, so an order by date alone puts them on top. */
const ROLES: [string, string, string, string, number][] = [
  ["Alderbrook Labs", "Working Student, Office of the CRO", "Fractional", "never", 1],
  ["Birchwell Software", "Sales Coordinator", "Fractional", "never", 1],
  ["Coppervale Health", "Assistant to the CRO", "Fractional", "never", 1],
  ["Dunmere Freight", "Intern, Office of the Chief Revenue Officer", "Fractional", "never", 1],
  ["Harborline Data", "VP of Sales", "Full-time", "full", 2],
  ["Juniper Field", "Head of Enterprise Sales", "Project", "contract", 3],
  ["Kestrel Bio", "Interim VP of Sales", "Interim", "interim", 4],
  ["Larkfield Energy", "Fractional Account Executive", "Fractional", "under", 2],
  ["Millbrook AI", "Fractional VP of Sales", "Fractional", "fractional", 6],
  ["Norwood Dental", "Head of Sales", "Fractional", "fractional", 7],
];
const dir = mkdtempSync(path.join(tmpdir(), "rn-role-work-"));
const seedFile = path.join(dir, "seed.json");
const at = (n: number) => `e_${n}`;
writeFileSync(
  seedFile,
  JSON.stringify({
    builtAt: iso(20),
    members: [{ id: "m1", name: "Marcus Bell", email: "marcus@example.com", title: "Fractional VP of Sales", function: "Sales", token: "tok-marcus" }],
    companies: ROLES.map(([name], n) => ({ id: `c_${n}`, fields: { name, website: `c-${n}.example`, industry: "Software", employees: "51-200", hq: "Austin, Texas, United States" } })),
    engagements: ROLES.map(([, role, type], n) => ({ id: at(n), companyId: `c_${n}`, fields: { source: "Demand scan", status: "Open role", role, function: "Sales", type, posting: `https://jobs.example/${n}` } })),
    contacts: [],
  }),
);
const roles = Object.fromEntries(ROLES.map(([, , , , d], n) => [`scan:${n}`, { engagementId: at(n), companyId: `c_${n}`, firstSeen: iso(d), lastSeen: iso(0), closedAt: null, url: `https://jobs.example/${n}`, source: "fractionaljobs", postedAt: iso(d) }]));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({ ledger: [], values: {}, unlocks: {}, verifications: {}, seen: {}, billing: { members: { m1: { paidSince: iso(30), proUntil: iso(-20), subscriptionId: "sub_1" } }, events: [], payments: [], ended: [] }, profiles: { m1: { function: "Sales", any: true } }, engagements: [], companies: [], contacts: [], seatInvites: [], conversations: [], pipeline: {}, network: {}, personDrafts: {}, scan: { lastRunAt: iso(0), lastOkAt: iso(0), sources: [], roles } }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: seedFile, RN_PUBLIC_URL: "https://merlin.example", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_roles", STRIPE_WEBHOOK_SECRET: "whsec_test_roles", STRIPE_PRICE_MONTH: "price_month_roles", STRIPE_PRICE_YEAR: "price_year_roles" });
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_SCAN", "DATABASE_URL"]) delete process.env[k];
console.log = () => {};
console.warn = () => {};

const of = (...kinds: string[]) => ROLES.filter((r) => kinds.includes(r[3])).map((r) => r[0]);
try {
  const t = await import("../lib/table");
  const hn = await import("../lib/hiringNow");
  const tools = await import("../lib/mcp/tools");
  const jobs = await import("../lib/mcp/jobs");
  const radar = await import("../lib/radar");
  const model = await import("../app/post/model");
  const S = await import("../lib/seniority");

  log("\nTitles");
  for (const x of ["Working Student, Office of the CRO", "Sales Intern", "Marketing Trainee", "Executive Assistant to the CEO", "Sales Coordinator", "Office of the CFO, Associate", "Co-op Student, Sales"]) eq(`never a leader's: ${x}`, S.roleLevel(x, "Fractional"), "support");
  for (const x of ["Fractional CRO", "VP of Sales", "Head of Interns", "Director of Student Success", "Co-op Marketing Director", "Chief of Staff to the CRO", "Interim Head of Sales"]) eq(`a leader's: ${x}`, S.roleLevel(x, "Fractional"), "lead");

  const member = (await t.memberForToken("tok-marcus"))!;
  const view = await t.buildView("tok-marcus");
  const infos = model.deriveAll(view.companies, view.me);
  const named = new Map(view.companies.map((c) => [c.id, c.name]));

  log("\nRole posted");
  const page = (await hn.hiringPage("tok-marcus", { q: "", fns: ["Sales"], sort: "newest", chips: [] } as never))!;
  const list = page.rows as unknown as { co?: string; name?: string; company?: string; title: string; work?: string | null }[];
  const nameOf = (r: (typeof list)[number]) => ROLES.find((x) => JSON.stringify(r).includes(x[0]))?.[0] ?? "?";
  eq("fractional, then interim and contract, then the role under a leader", list.map(nameOf), ["Millbrook AI", "Norwood Dental", "Juniper Field", "Kestrel Bio", "Larkfield Energy"]);
  eq("each says what it is", list.map((r) => r.work), ["Fractional", "Fractional", "Contract", "Interim", "Fractional"]);

  log("\nThe company's record");
  for (const n of of("never")) eq(`${n}: its page says why, and never calls the job contract work`, model.leftWhy(infos.find((i) => i.c.name === n)!), n === "Dunmere Freight" ? "No seats on file yet." /* an intern's posting is never put on file */ : "The job posting on file here is not a leader's role.");
  for (const n of of("never")) check(`${n} is hiring nobody`, !infos.find((i) => i.c.name === n)!.engs.some((e) => model.isDemandRole(e)));

  log("\nCrystal Ball");
  process.env.RN_RADAR = "1";
  await radar.runRadar({ now: new Date(NOW).toISOString(), force: true });
  const ball = JSON.stringify(await radar.radarView("tok-marcus", null, new Date(NOW).toISOString(), "30"));
  const inBall = (n: string) => ball.includes(`"id":"${view.companies.find((c) => c.name === n)!.id}"`);
  for (const n of of("fractional", "interim", "contract")) check(`${n} is in it`, inBall(n));
  for (const n of of("never", "under", "full")) check(`${n} is not`, !inBall(n));
  check("a contract role says so", /[Cc]ontract role/.test(ball));
  check("  and no role reads only Open role", !/"(?:New open|Open) role: Head of/.test(ball), ball.match(/(?:New open|Open) role: [^"]*/g));

  log("\nThrough the connector");
  const ctx = { member, origin: "https://merlin.example" };
  const lr = (await tools.listOpenRoles(ctx, { function: "Sales", limit: 40 })) as { roles: { company_id: string; work?: string }[] };
  eq("list_open_roles in the same order", lr.roles.map((r) => named.get(r.company_id)), ["Millbrook AI", "Norwood Dental", "Juniper Field", "Kestrel Bio", "Larkfield Energy"]);
  eq("  with what each is", lr.roles.map((r) => r.work), ["Fractional", "Fractional", "Contract", "Interim", "Fractional"]);
  const fc = (await jobs.findClients(ctx, { function: "Sales" } as never)) as { clients?: { company_id: string; why?: string; reason?: string }[] };
  const now = (fc.clients ?? []).filter((c) => c.why === "Hiring now in your function").map((c) => named.get(c.company_id));
  eq("find_clients: leaders' roles only, fractional first", now, ["Millbrook AI", "Norwood Dental", "Juniper Field", "Kestrel Bio"]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
