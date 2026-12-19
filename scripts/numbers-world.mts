/**
 * The made-up world of scripts/test-numbers.mts (QA audit DATA-1 and DATA-6): one member, Jo, with everything that made
 * the numbers disagree. Every person, company and file here is made up (scripts/make-test-seed.mjs).
 *
 *   WT=<repo root> WORLD_DIR=<empty folder> npx tsx scripts/numbers-world.mts
 *
 * Jo: Sales, an ideal client (three industries, 51 to 200 people), a trial that ends today, a minute before midnight in Los Angeles
 * (tomorrow in UTC), a ledger with last month's spends and free lines in the trial, a LinkedIn file (39 rows) and a
 * contacts file (24 rows, 10 of them the same people), 7 watched companies and 3 in the pipeline. Jo is no admin, so
 * the trial's locks apply. Writes intel-seed.json, intel.json and jo.json (Jo's id and token) into WORLD_DIR.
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
const JO = seed.members[40];
JO.title = "Fractional VP Sales";
// more Sales roles, some with a rate, at companies
writeFileSync(seedFile, JSON.stringify(seed));
console.log("JO", JO.id, JO.token, JO.email, JO.name);

// the trial ends today, a minute before midnight in Los Angeles (tomorrow in UTC)
const la = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(NOW));
const offH = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "shortOffset" }).formatToParts(new Date(NOW)).find((p) => p.type === "timeZoneName")!.value.replace("GMT", "")) || -8;
const trialEnd = Date.parse(`${la}T23:59:00Z`) - offH * 3_600_000;
const C = (k: number) => seed.companies[k].id;
const lastMonth = NOW - 35 * DAY;
const ledger = [
  ...[3, 9, 15, 21].map((k, n) => ({ memberId: JO.id, delta: -2, reason: "unlock", ref: `${C(k)}.identity`, at: iso(lastMonth + n * 1000) })),
  { memberId: JO.id, delta: -1, reason: "unlock", ref: `p_qa3.email`, at: iso(lastMonth + 9000) },
  { memberId: JO.id, delta: 1, reason: "fill", ref: `${C(3)}.hq`, at: iso(lastMonth + 10_000) },
  // in the trial: two companies opened free, and five other free lines
  ...[27, 33].map((k, n) => ({ memberId: JO.id, delta: 0, reason: "unlock", ref: `${C(k)}.identity`, at: iso(NOW - 2 * DAY + n * 1000) })),
  ...[27, 33, 39].map((k, n) => ({ memberId: JO.id, delta: 0, reason: "unlock", ref: `e_qa${k}_open.posting`, at: iso(NOW - 2 * DAY + 5000 + n * 1000) })),
  ...[27, 33].map((k, n) => ({ memberId: JO.id, delta: 0, reason: "unlock", ref: `p_qa${k}.name`, at: iso(NOW - 2 * DAY + 9000 + n * 1000) })),
];
const state = {
  ledger,
  values: {},
  unlocks: Object.fromEntries([3, 9, 15, 21].map((k) => [`${C(k)}.identity`, [JO.id]])),
  planOpens: { [JO.id]: Object.fromEntries(Array.from({ length: 36 }, (_, n) => 24 + n).map((k) => [C(k), iso(NOW - 3 * DAY)])) },
  seen: Object.fromEntries(seed.members.map((m: { id: string }) => [m.id, iso(NOW - 3_600_000)])),
  profiles: {
    ...Object.fromEntries(seed.members.slice(0, 30).map((m: { id: string }, i: number) => [m.id, { function: ["Sales", "Marketing", "Finance", "RevOps"][i % 4], onboarded: true, fractionals: true }])),
    [JO.id]: { function: "Sales", title: "Fractional VP Sales", onboarded: true, fractionals: true, icp: { industries: ["SaaS", "Fintech", "Health Care"], employees: ["51–200"], revenue: [], countries: [] } },
  },
  billing: {
    members: {
      ...Object.fromEntries(seed.members.map((m: { id: string }) => [m.id, { trialStartedAt: iso(NOW - 60 * DAY), trialEndsAt: iso(NOW - 39 * DAY) }])),
      [JO.id]: { trialStartedAt: iso(trialEnd - 14 * DAY), trialEndsAt: iso(trialEnd) },
    },
    events: [],
    payments: [],
    ended: [],
  },
  scan: {
    roles: Object.fromEntries(
      // four Sales roles closed in the last 30 days (none with a posted rate), at companies 48, 60, 72, 84
      [48, 60, 72, 84].map((k, n) => [`t:${k}`, { engagementId: `e_qa${k}_open`, companyId: C(k), firstSeen: iso(NOW - 50 * DAY), lastSeen: iso(NOW - (5 + n) * DAY), closedAt: iso(NOW - (5 + n) * DAY), closedBy: "scan", url: `https://qaco${k}.example/jobs/open`, source: "board" }]),
    ),
  },
  names: {},
  connector: { alerts: {}, grants: [] },
  conversations: [],
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
writeFileSync(path.join(dir, "jo.json"), JSON.stringify({ id: JO.id, token: JO.token, email: JO.email, name: JO.name, trialEnd: iso(trialEnd) }));

Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: seedFile, RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "qa-data-made-up", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_made_up", STRIPE_PRICE_MONTH: "p_m", STRIPE_PRICE_YEAR: "p_y", STRIPE_PRICE_CLOSE_MONTH: "p_cm", STRIPE_PRICE_CLOSE_YEAR: "p_cy", RN_ADMIN_EMAILS: "qa41.member@example.com" });
const P = await import(path.join(ROOT, "lib/paths/index.ts"));
const T = await import(path.join(ROOT, "lib/table.ts"));
const name = (k: number) => seed.companies[k].fields.name;
const row = (f: string, l: string, co: string, title: string, email = "") => `${f},${l},https://www.linkedin.com/in/${f}-${l}-fake`.toLowerCase() + `,${email},${co},${title},02 Jan 2023`;
// LinkedIn: 30 at companies on Merlin (0..29), 6 at companies not on Merlin, 3 who look like fractionals (with an email)
const FIRSTS = ["Mara", "Owen", "Ivy", "Theo", "Lena", "Sol", "Ray", "Uma", "Vic", "Wes", "Xan", "Yara", "Zeke", "Abe", "Bea", "Cal", "Dot", "Eli", "Fay", "Gus", "Hal", "Ida", "Jay", "Kay", "Lou", "Mae", "Ned", "Ona", "Pip", "Quin"];
const li = ["First Name,Last Name,URL,Email Address,Company,Position,Connected On", ...FIRSTS.map((f, k) => row(f, "Linkqa", name(k), k % 3 ? "VP Sales" : "CEO")), ...["A", "B", "C", "D", "E", "F"].map((x) => row(`Nowhere${x}`, "Linkqa", `Nowhere ${x} Widgets`, "Engineer")), ...["Ann", "Bob", "Cy"].map((f) => row(f, "Fracqa", "Selfqa Advisors", "Fractional CMO", `${f.toLowerCase()}.fracqa@example.com`))].join("\r\n");
const r1 = await P.importConnections(JO.token, li);
console.log("linkedin:", r1.message);
// A contacts file: 10 of the same people (overlap), 8 new ones at companies on Merlin (30..37), 4 nowhere
const cv = ["Name,Company,Title,Email", ...FIRSTS.slice(0, 10).map((f, k) => `${f} Linkqa,${name(k)},${k % 3 ? "VP Sales" : "CEO"},${f.toLowerCase()}.linkqa@qaco${k}.example`), ...["Ara", "Bo", "Cat", "Del", "Eve", "Fox", "Gil", "Hua"].map((f, k) => `${f} Fileqa,${name(30 + k)},COO,${f.toLowerCase()}@qaco${30 + k}.example`), ...["W", "X", "Y", "Z"].map((x) => `Stray${x} Fileqa,Elsewhere ${x} LLC,Owner,stray${x.toLowerCase()}@elsewhere${x.toLowerCase()}.example`), ...["Dee", "Eck"].map((f) => `${f} Fracqa,Solo ${f} Partners,Fractional CFO,${f.toLowerCase()}.fracqa@example.com`)].join("\n");
const r2 = await P.importContacts(JO.token, cv);
console.log("contacts:", r2.message);
const view = await T.buildView(JO.token);
const pub = (k: number) => view.companies.find((c: { name: string }) => c.name === name(k))?.id;
console.log("companies in view", view.companies.length, "hidden", view.companies.filter((c: { hidden: boolean }) => c.hidden).length);
for (const k of [3, 9, 27, 40, 41, 42, 43]) {
  const id = pub(k);
  if (id) console.log("follow", k, (await T.perform(JO.token, { type: "follow", companyId: id, on: true })).message);
}
const pipe = [3, 9, 15].map(pub).filter(Boolean);
console.log("pipeline", (await T.perform(JO.token, { type: "pipeline.add", companyIds: pipe } as never)).message);
await new Promise((r) => setTimeout(r, 1500));
process.exit(0);
