/**
 * The made-up world of scripts/test-func.mts (QA audit FUNC-1 to FUNC-12, DATA-2, DATA-3, DATA-4, DATA-9): one member, Jo,
 * with what made each action mislead. Every person, company and file here is made up (scripts/make-test-seed.mjs).
 *
 *   WT=<repo root> WORLD_DIR=<empty folder> npx tsx scripts/func-world.mts
 *
 * Jo: Sales, on Close, an ideal client (SaaS, Fintech, Health Care; 51 to 200 people), two hourly rates (one shared
 * privately, one on a seat of their own, the same amount), a LinkedIn file with people at fitting companies and many more
 * at three made-up giants, entry-level sales jobs the scan found, a company whose COO seat ended and whose Sales seat is
 * current, and a Crystal Ball day. Writes intel-seed.json, intel.json and jo.json (Jo's id and token) into WORLD_DIR.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.env.WT!;
const dir = process.env.WORLD_DIR!;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const seedFile = path.join(dir, "intel-seed.json");
execFileSync(process.execPath, [path.join(ROOT, "scripts/make-test-seed.mjs"), seedFile]);
const seed = JSON.parse(readFileSync(seedFile, "utf8"));
const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const month = (n: number) => {
  const d = new Date(NOW);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};
const JO = seed.members[40];
JO.title = "Fractional VP Sales";

// FUNC-1: a company whose COO seat ended and whose Sales seat is current, with a decision maker who has no email on file.
const SEATS_CO = "c_qa30";
seed.engagements = seed.engagements.filter((e: { companyId: string }) => e.companyId !== SEATS_CO);
seed.contacts = seed.contacts.filter((p: { id: string }) => !/^p_qa30(_|$)/.test(p.id));
seed.engagements.push(
  { id: "e_qa30_coo", companyId: SEATS_CO, verified: false, fields: { source: "Seat scan", operator: "Pat Endedqa", role: "Fractional COO", function: "Operations", type: "Fractional", start: month(14), status: "Ended", end: month(3) } },
  { id: "e_qa30_cro", companyId: SEATS_CO, verified: false, fields: { source: "Seat scan", operator: "Sam Currentqa", role: "Fractional CRO", function: "Sales", type: "Fractional", start: month(12), status: "Active", end: "Ongoing" } },
);
seed.contacts.push({ id: "p_qa30_dm", companyId: SEATS_CO, fields: { name: "Karen Noemailqa", title: "CEO", relationship: "Decision maker" } });
Object.assign(seed.companies[30].fields, { industry: "SaaS", employees: "51–200", revenue: "$1M–$5M", hq: "Austin, TX" });

// DATA-9: three made-up giants (10,001+ people) where Jo knows many people.
const GIANTS = ["Colossal Cloud Qagiant1", "Mammoth Search Qagiant2", "Titanic Retail Qagiant3"];
GIANTS.forEach((name, n) => seed.companies.push({ id: `c_qagiant${n}`, fields: { name, website: `qagiant${n}.example`, industry: "IT Services", employees: "10,001+", revenue: "$1B+", hq: "Seattle, WA" } }));

// Jo's own seat, with an hourly rate (FUNC-3): the same amount Jo also shared privately.
seed.engagements.push({ id: "e_qajo_seat", companyId: "c_qa57", verified: true, fields: { source: "Member success story", operator: JO.name, role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: month(8), status: "Active", end: "Ongoing", rate: "$300/hr", hours: "10" } });
writeFileSync(seedFile, JSON.stringify(seed));

const state = {
  ledger: [],
  values: {},
  unlocks: {},
  seen: Object.fromEntries(seed.members.map((m: { id: string }) => [m.id, iso(NOW - 3_600_000)])),
  profiles: {
    ...Object.fromEntries(seed.members.slice(0, 30).map((m: { id: string }, i: number) => [m.id, { function: ["Sales", "Marketing", "Finance", "RevOps"][i % 4], onboarded: true, fractionals: true }])),
    // A member on Free whose Crystal Ball has companies: the first move's button.
    [seed.members[0].id]: { function: "Sales", title: "Fractional VP Sales", onboarded: true, fractionals: true, icp: { industries: ["SaaS", "Fintech", "Health Care"], employees: ["51–200"], revenue: ["$1M–$5M", "$5M–$20M"], countries: [] } },
    [JO.id]: { function: "Sales", title: "Fractional VP Sales", onboarded: true, fractionals: true, partners: true, leads: true, icp: { industries: ["SaaS", "Fintech", "Health Care"], employees: ["51–200"], revenue: ["$1M–$5M", "$5M–$20M"], countries: [] } },
  },
  billing: {
    members: {
      ...Object.fromEntries(seed.members.map((m: { id: string }) => [m.id, { trialStartedAt: iso(NOW - 60 * DAY), trialEndsAt: iso(NOW - 39 * DAY) }])),
      [JO.id]: { trialStartedAt: iso(NOW - 60 * DAY), trialEndsAt: iso(NOW - 39 * DAY), subscriptionId: "sub_func_1", customerId: "cus_func_1", proUntil: iso(NOW + 20 * DAY), paidSince: iso(NOW - 39 * DAY), interval: "month", tier: "close", invoiceId: "in_func_1", periodStart: iso(NOW - 10 * DAY), cents: 7900 },
    },
    events: [],
    payments: [],
    ended: [],
  },
  benchRates: [{ id: "br_qa_jo", by: JO.id, engagementId: null, fn: "Sales", kind: "hourly", amount: 300, revenue: null, at: iso(NOW - 5 * DAY) }],
  names: {},
  connector: { alerts: {}, grants: [] },
  conversations: [],
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
writeFileSync(path.join(dir, "jo.json"), JSON.stringify({ id: JO.id, token: JO.token, email: JO.email, name: JO.name, seatsCo: seed.companies[30].fields.name, giants: GIANTS }));

Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: seedFile, RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "qa-data-made-up", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_made_up", STRIPE_API_URL: "http://127.0.0.1:9/stripe", STRIPE_PRICE_MONTH: "p_m", STRIPE_PRICE_YEAR: "p_y", STRIPE_PRICE_CLOSE_MONTH: "p_cm", STRIPE_PRICE_CLOSE_YEAR: "p_cy", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_FREE_COMPANY: "off" });
const P = await import(path.join(ROOT, "lib/paths/index.ts"));
const T = await import(path.join(ROOT, "lib/table.ts"));
const name = (k: number) => seed.companies[k].fields.name;

// DATA-3: what the scan found. Entry-level sales jobs with a contract or part-time word in them, and two real fractional leadership roles.
const role = (n: number, company: string, title: string, extra: Record<string, unknown> = {}) => ({ key: `${company.toLowerCase().replace(/\W+/g, "")}::${title.toLowerCase().replace(/\W+/g, "")}`, company, domain: `qajobs${n}.example`, title, function: "Sales", type: "Fractional", url: `https://qajobs${n}.example/jobs/${n}`, source: "Made-up board", postedAt: iso(NOW - (n + 1) * DAY), rate: null, hoursPerWeek: null, ...extra });
const ENTRY = ["Client Sales Associate (Part-time)", "Mortgage Originator NO EXPERIENCE REQUIRED (Contract)", "Entry Level Life Insurance Sales Representative (Part-time)", "Commission Only Sales Agent (1099 Contract)", "Insurance Sales Representative (Contract)", "Outside Sales Rep, part-time"];
const LEADERS = ["Fractional VP Sales", "Interim Head of Sales"];
const scan = await T.applyScan({ roles: [...ENTRY.map((t, n) => role(n, `Entry Jobs Qajobs${n}`, t)), ...LEADERS.map((t, n) => role(20 + n, `Leader Jobs Qajobs${20 + n}`, t, { rate: "$180/hr" }))], sources: [{ source: "Made-up board", fetched: 8, matched: 8 }] });
console.log("scan:", JSON.stringify({ opened: scan.opened, belowBar: scan.belowBar ?? 0, companiesAdded: scan.companiesAdded }));

// LinkedIn: people at fitting companies (one each), and many at the giants. Two of the people are not met (LinkedIn only).
const row = (f: string, l: string, co: string, title: string, email = "") => `${f},${l},https://www.linkedin.com/in/${f}-${l}-fake`.toLowerCase() + `,${email},${co},${title},02 Jan 2023`;
const FIRSTS = ["Mara", "Owen", "Ivy", "Theo", "Lena", "Sol", "Ray", "Uma", "Vic", "Wes", "Xan", "Yara", "Zeke", "Abe", "Bea", "Cal", "Dot", "Eli", "Fay", "Gus"];
const li = [
  "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
  ...FIRSTS.slice(0, 12).map((f, k) => row(f, "Linkqa", name(k), k % 3 ? "VP Sales" : "CEO")),
  ...GIANTS.flatMap((g, n) => FIRSTS.slice(0, 9 - n * 2).map((f, k) => row(`${f}g${n}`, "Giantqa", g, k % 2 ? "Account Executive" : "Director of Sales"))),
  row("Pia", "Van Der Lindenqa", name(30), "VP Operations"),
].join("\n");
console.log("linkedin:", (await P.importConnections(JO.token, li)).message);
const cv = ["Name,Company,Title,Email", ...FIRSTS.slice(0, 4).map((f, k) => `${f} Linkqa,${name(k)},${k % 3 ? "VP Sales" : "CEO"},${f.toLowerCase()}.linkqa@qaco${k}.example`)].join("\n");
console.log("contacts:", (await P.importContacts(JO.token, cv)).message);

const view = await T.buildView(JO.token);
const pub = (k: number) => view.companies.find((c: { name: string }) => c.name === name(k))?.id;
const pipe = [3, 9].map(pub).filter(Boolean);
console.log("pipeline", (await T.perform(JO.token, { type: "pipeline.add", companyIds: pipe } as never)).message);
// FUNC-7, FUNC-2: a proposal Jo started and left with blanks.
const PS = await import(path.join(ROOT, "lib/proposals/store.ts"));
const prop = await PS.createProposal(JO.token, { companyName: name(5), title: "Sales leadership for Qaco5" }).catch((e: Error) => ({ error: e.message }));
console.log("proposal:", JSON.stringify({ id: (prop as { id?: string }).id ?? null, error: (prop as { error?: string }).error ?? null }));
writeFileSync(path.join(dir, "jo.json"), JSON.stringify({ id: JO.id, token: JO.token, email: JO.email, name: JO.name, seatsCo: seed.companies[30].fields.name, giants: GIANTS, free: seed.members[0].token, proposal: (prop as { id?: string }).id ?? null, entry: ENTRY, leaders: LEADERS }));
const R = await import(path.join(ROOT, "lib/radar/index.ts"));
const run = await R.runRadar({ force: true }).catch((e: Error) => ({ error: e.message }));
console.log("radar:", JSON.stringify(run).slice(0, 300));
await new Promise((r) => setTimeout(r, 1500));
process.exit(0);
