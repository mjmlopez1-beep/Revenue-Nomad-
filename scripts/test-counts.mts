/**
 * One number everywhere (numbers audit 2026-12-07): each count a member sees on many screens is worked
 * out once (lib/counts.ts over lib/countRules.ts) and every endpoint and view that shows it agrees.
 *
 *   npx tsx scripts/test-counts.mts
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end.
 * Every person, company and file in them is made up.
 *
 *  1. People you know: GET /api/paths?known=1 (count), GET /api/paths (known), the pages' knownCount,
 *     lib/counts peopleYouKnow and the connector's my_account all say the same number. A LinkedIn file's
 *     rows are a different figure and are labelled apart ("N LinkedIn connections, M at companies on Merlin").
 *  2. Warm paths: GET /api/paths?warm=1 (warmCount), the pages' warmTotal, lib/counts warmPaths and the
 *     connector's smart_ways_in and counts agree, never the 300 rows the list holds.
 *  3. Companies hiring now: hiringOf over the member's view (Home, Companies), lib/counts and the
 *     connector agree, with roles counted apart.
 *  4. Seats on file: lib/counts seatsOnFile and the connector agree with the member's view.
 *  5. Act now: Strong fits only when the ideal client names enough, else the top 10. Never 136 of 137.
 *  6. The credit rules: every sentence that prices a company, caps earning or the trial reads the one
 *     module (lib/priceWords.ts), and the numbers are the enforced ones.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const M = Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> };
M._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1200)}`);
};

const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const ym = (monthsAgo: number) => new Date(NOW - monthsAgo * 30.44 * DAY).toISOString().slice(0, 7);
const dir = mkdtempSync(path.join(tmpdir(), "rn-counts-"));
const ROOT = new URL("..", import.meta.url).pathname;

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_ADMIN_EMAILS: "ada.admin@example.com",
  RN_ID_SECRET: "test-id-secret-not-real",
});
for (const k of ["RN_GOOGLE", "RN_PATHS", "RN_SUGGEST", "RN_LOCKED_MATCHES", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "RN_SCAN", "RN_BILLING", "RN_BACKUP_S3_ENDPOINT", "RN_SCAN_TEST", "RN_MCP_TEST", "RN_EMAIL_API_URL"]) delete process.env[k];

/* ---------- the made-up world ---------- */
const co = (id: string, name: string, industry: string, employees: string, motion?: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry, employees, hq: "Austin, TX", ...(motion ? { motion } : {}) } });
const seat = (id: string, companyId: string, fn: string, operator: string, start: string, end: string | null) => ({
  id,
  companyId,
  fields: { source: "Published engagement", function: fn, role: `Fractional ${fn} Lead`, operator, start, ...(end ? { end, status: "Ended" } : { status: "Active" }), type: "Fractional" },
});
const role = (id: string, companyId: string, fn: string) => ({ id, companyId, fields: { source: "Demand scan", function: fn, role: `Fractional VP ${fn}`, status: "Open role", type: "Fractional" } });
const NAMES = ["Alderwood Foods", "Brookline Data", "Copperleaf Freight", "Driftstone Labs", "Elmshore Health", "Foxglove Systems", "Granite Row", "Harborline Pay", "Ironbark Media", "Juniper Logic", "Kettle Peak", "Lanternfield", "Mossgate Retail", "Northcove Travel"];
const IDS = NAMES.map((_, i) => `c_${String.fromCharCode(97 + i)}${String.fromCharCode(97 + i)}x`);
const companies = NAMES.map((name, i) => co(IDS[i], name, i % 3 === 2 ? "Logistics" : "SaaS", i % 4 === 3 ? "201–500" : "51–200", i % 2 ? "Inside sales" : undefined));
const engagements = [
  seat("e_a_rita", IDS[0], "Marketing", "Rita Okafor", ym(8), null),
  seat("e_b_rita", IDS[1], "Marketing", "Rita Okafor", ym(30), ym(10)),
  seat("e_c_nell", IDS[2], "Finance", "Nell Brooks", ym(20), ym(3)),
  seat("e_d_nell", IDS[3], "Finance", "Nell Brooks", ym(40), ym(26)),
  seat("e_e_x", IDS[4], "Sales", "Pat Sample", ym(60), ym(40)),
  seat("e_f_x", IDS[5], "Operations", "Kim Sample", ym(30), null),
  role("e_g_role", IDS[6], "Sales"),
  role("e_h_role", IDS[7], "Sales"),
  role("e_h_role2", IDS[7], "Sales"),
  role("e_i_role", IDS[8], "Marketing"),
  role("e_j_role", IDS[9], "Sales"),
  role("e_k_role", IDS[10], "Sales"),
];
const seed = {
  builtAt: ago(30),
  members: [
    { id: "mem_jo", name: "Jordan Avery", email: "jordan.avery@averyco.example", title: "Fractional VP Sales", token: "tok-jo-0001" },
    { id: "mem_rita", name: "Rita Okafor", email: "rita.okafor@example.org", title: "Fractional CMO", token: "tok-rita-0001" },
    { id: "mem_nell", name: "Nell Brooks", email: "nell.brooks@example.org", title: "Fractional CFO", token: "tok-nell-0001" },
  ],
  companies,
  engagements,
  contacts: [{ id: "p_a_dm", engagementId: "e_a_rita", source: "Published engagement", fields: { name: "Dana Whitfield", title: "CEO", relationship: "Reported to" } }],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

// Jordan opened half of them; the rest stay locked. Jordan hid the last company with a Sales role.
const OPEN = IDS.filter((_, i) => i % 2 === 0);
const state = {
  ledger: [],
  values: {},
  unlocks: Object.fromEntries(OPEN.map((id) => [`${id}.identity`, ["mem_jo"]])),
  seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(1)])),
  profiles: {
    mem_jo: { function: "Sales", title: "Fractional VP Sales", onboarded: true, ui3Hidden: [IDS[10]], icp: { industries: ["SaaS", "Logistics"], employees: ["51–200", "201–500"], revenue: [], countries: [], motion: ["Inside sales"] } },
    mem_rita: { fractionals: true, onboarded: true },
    mem_nell: { fractionals: true, onboarded: true },
  },
  names: {},
  connector: { alerts: {}, grants: [] },
  conversations: [],
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

// A LinkedIn file: rows at companies on Merlin, open and locked, and rows at companies Merlin doesn't have.
const LINKEDIN = [
  "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
  `Mara,Quinn,https://www.linkedin.com/in/mara-quinn-fake,,${NAMES[0]},COO,12 Mar 2021`,
  `Owen,Reyes,https://www.linkedin.com/in/owen-reyes-fake,,${NAMES[2]},CEO,02 Jan 2024`,
  `Ivy,Chen,https://www.linkedin.com/in/ivy-chen-fake,,${NAMES[4]},VP Sales,02 Jan 2024`,
  `Theo,Grant,https://www.linkedin.com/in/theo-grant-fake,,${NAMES[1]},Founder,02 Jan 2023`,
  `Lena,Park,https://www.linkedin.com/in/lena-park-fake,,${NAMES[3]},CFO,02 Jan 2023`,
  `Sol,Vega,https://www.linkedin.com/in/sol-vega-fake,,Nowhere Widgets,Engineer,02 Jan 2022`,
  `Ray,Moss,https://www.linkedin.com/in/ray-moss-fake,,Other Place Inc,Designer,02 Jan 2022`,
].join("\r\n");

const JO = "tok-jo-0001";
const ORIGIN = "https://post.example.com";

/** Every .ts and .tsx file under a folder. */
function filesUnder(d: string): string[] {
  const out: string[] = [];
  for (const x of readdirSync(d)) {
    const p = path.join(d, x);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else if (/\.tsx?$/.test(x)) out.push(p);
  }
  return out;
}

async function main() {
  const t = await import("../lib/table.ts");
  const P = await import("../lib/paths/index.ts");
  const W = await import("../lib/paths/ways.ts");
  const C = await import("../lib/counts.ts");
  const R = await import("../lib/countRules.ts");
  const UM = await import("../app/post/ui3/model.ts");
  const tools = await import("../lib/mcp/tools.ts");
  const view = await import("../lib/mcp/view.ts");
  const jo = (await t.memberForToken(JO))!;

  await P.importConnections(JO, LINKEDIN);
  const acc = (await tools.myAccount({ member: jo, origin: ORIGIN })) as Record<string, unknown> & { counts?: Record<string, unknown>; smart_ways_in?: string };
  const n = (k: number) => k.toLocaleString("en-US");

  /* ---------- 1. people you know ---------- */
  console.log("\n1. People you know");
  const kv = (await P.knownView(JO)) as import("../lib/paths/types.ts").KnownView;
  const pv = (await P.pathsView(JO)) as import("../lib/paths/types.ts").PathsView;
  const people = await C.peopleYouKnow(jo);
  check("the server's count is there", !!people && people.known > 0, people);
  check("GET /api/paths?known=1 carries the count", kv.count?.known === people!.known, [kv.count, people]);
  check("GET /api/paths carries the same count", pv.known?.known === people!.known, pv.known);
  check("the pages (Home, the nav, My Network) read knownCount: the same number", UM.knownCount(kv) === people!.known);
  check("the list and the count agree: people listed plus those at locked companies", kv.people.filter((p) => !p.away).length + (kv.lockedPeople ?? 0) === people!.known, { listed: kv.people.length, locked: kv.lockedPeople, count: people });
  check("the connector says the same number", (acc.counts?.people_you_know as string) === R.knownLine(people!.known), acc.counts);
  check("the file's rows are a different figure, labelled apart: N LinkedIn connections, M at companies on Merlin", pv.linkedin?.rows === 7 && pv.linkedin.matched === people!.bySource.linkedin && R.fileLine("linkedin", 7, pv.linkedin.matched) === `7 connections. ${n(pv.linkedin.matched)} ${pv.linkedin.matched === 1 ? "works" : "work"} at companies on Merlin`, pv.linkedin);
  check("the connector labels the file the same way", JSON.stringify(acc.counts?.from_your_files ?? []).includes(R.fileLine("linkedin", 7, people!.bySource.linkedin)), acc.counts);
  check("never two words for one count: rows at no company on Merlin are not people you know", people!.known < 7 + 2 && people!.bySource.linkedin <= 5, people);
  const pp = readFileSync(path.join(import.meta.dirname, "../app/post/people/People.tsx"), "utf8");
  check("People says that same number and words after a source comes in, never only the part it lists", /const knownN = known\.known\?\.count\?\.known \?\?/.test(pp) && /Merlin found \$\{peopleWords\(knownN\)\}/.test(pp));
  const TY = await import("../lib/paths/types");
  check("the map's name for one kind of way in is not the name of the people count: they count companies and people", !/contacts and connections/i.test(TY.LAYER_WORDS[1]) && TY.LAYER_WORDS[1] === "Through your contacts");
  check("a count of ways in that holds connections never in touch never says people you know", TY.waysInWords(2) === "2 ways in" && !/waysWords/.test(readFileSync(path.join(import.meta.dirname, "../app/post/network/SmartPaths.tsx"), "utf8")));

  /* ---------- 2. warm paths ---------- */
  console.log("\n2. Warm paths");
  const wv = (await W.warmView(JO, Date.now())) as import("../lib/paths/types.ts").WarmView;
  const warm = await C.warmPaths(jo);
  check("the server's count is there", !!warm && warm.companies > 0, warm);
  check("GET /api/paths?warm=1 carries the count", wv.warmCount?.companies === warm!.companies && wv.warmCount.locked === warm!.locked, [wv.warmCount, warm]);
  check("the pages (Home, Warm Paths) read warmTotal: the same number", UM.warmTotal(wv) === warm!.companies && UM.lockedWarm(wv) === warm!.locked);
  check("open and locked add up", warm!.open + warm!.locked >= warm!.companies && warm!.open <= warm!.companies, warm);
  check("the connector's smart_ways_in and counts say the same number", (acc.smart_ways_in ?? "").startsWith(R.warmLine(warm!.companies)) && acc.counts?.warm_paths === R.warmLine(warm!.companies), [acc.smart_ways_in, acc.counts]);
  check("the list's own count is the fitting companies, never its 300-row cap", wv.warmCount!.fitting === wv.total && wv.rows.length <= 300);
  const warmSrc = readFileSync(path.join(ROOT, "app/post/ui3/Warm.tsx"), "utf8");
  check("Warm Paths' All reads the server's count, never the rows it holds", /const allN = warm\.data\?\.warmCount\?\.fitting \?\? warm\.data\?\.total \?\?/.test(warmSrc));

  /* ---------- 3. companies hiring now ---------- */
  console.log("\n3. Companies hiring now");
  const mv = await view.memberView(jo);
  const hiring = await C.companiesHiring(jo, mv);
  const client = R.hiringOf(mv.infos, { function: "Sales", ui3Hidden: [IDS[10]] });
  check("Sales roles at 4 companies the member keeps (the hidden one left out), 5 roles", hiring.companies === 4 && hiring.roles === 5 && hiring.fn === "Sales", hiring);
  check("the pages' count over the same view is the same", client.companies === hiring.companies && client.roles === hiring.roles, [client, hiring]);
  check("the connector says the same", acc.counts?.hiring_now === `${R.hiringLine(hiring)}, with ${R.rolesLine(hiring)}`, acc.counts);
  const home = readFileSync(path.join(ROOT, "app/post/ui3/Home.tsx"), "utf8");
  const targets = readFileSync(path.join(ROOT, "app/post/ui3/Targets.tsx"), "utf8");
  // Changed (the daily loop, owner Dec 21, 2026): Home has no hiring count of its own any more; Companies keeps the one function.
  check("Companies counts with hiringOf over the member's view, and Home counts none of its own", !/hiringOf|hiringLine/.test(home + readFileSync(path.join(ROOT, "app/post/ui3/HomeLoop.tsx"), "utf8")) && /hiring: hiringOf\(infos, me\)\.companies/.test(readFileSync(path.join(ROOT, "app/post/ui3/targetsModel.ts"), "utf8")) && /counts\?\.hiring/.test(targets));

  /* ---------- 4. seats ---------- */
  console.log("\n4. Seats on file");
  const seats = await C.seatsOnFile(jo, mv);
  check("every record in the member's view, open roles counted apart", seats.onFile === engagements.length && seats.openRoles === 6, seats);
  check("the connector never says how many seats Merlin holds (owner decision 2026-12-13)", acc.counts != null && !("seats" in acc.counts), acc.counts);
  check("one function for all four", JSON.stringify(await C.memberCounts(jo, Date.now(), mv)) === JSON.stringify({ people, warm, hiring, seats }));

  /* ---------- 5. act now ---------- */
  console.log("\n5. Act now");
  const S = await import("../lib/signals/types.ts");
  const bands = ["Strong opportunity", "Good opportunity", "Worth watching"] as const;
  const rows = Array.from({ length: 137 }, (_, k) => ({ id: `c${k}`, newest: ago(k % 9), order: 137 - k, fit: { band: (k < 7 ? bands[0] : k < 40 ? bands[1] : bands[2]) as import("../lib/idealClient.ts").FitBand } }));
  const strong = S.actNowCut(rows, 5, "good");
  check("enough of an ideal client: Strong fits only, best first", strong.cut === "strong" && strong.rows.length === 7 && strong.rows.every((r) => r.fit.band === "Strong opportunity") && strong.rows[0].id === "c0", strong.rows.map((r) => r.id));
  const top = S.actNowCut(rows, 2, "good");
  check("too few conditions: the top 10, never 136 of 137", top.cut === "top" && top.rows.length === S.ACT_NOW_TOP && top.rows[0].id === "c0", top.rows.length);
  check("the head says which", S.ACT_NOW_CUT_WORDS.strong === "Strong fits only" && S.ACT_NOW_CUT_WORDS.top === "Your 10 best fits");

  /* ---------- 6. the credit rules ---------- */
  console.log("\n6. The credit rules: one module");
  const F = await import("../lib/tableFields.ts");
  const PW = await import("../lib/priceWords.ts");
  check("the numbers are the enforced ones: a company 3, no fact on its own, email and phone 3 each, the trial 40 a UTC day, earning 25 in any 24 hours", F.COMPANY_PRICE === 3 && !("FACT_PRICE" in PW) && PW.CONTACT_PRICE === 3 && F.PAID_DETAILS.join() === "email,phone" && F.TRIAL_OPENS_DAILY === 40 && F.EARN_CAP === 25);
  check("the words follow the numbers", PW.COMPANY_SAY === "3 credits" && PW.CONTACT_SAY === "3 credits" && PW.EARN_CAP_SAY === "up to 25 credits in any 24 hours" && PW.TRIAL_OPENS_SAY === "up to 40 companies a day" && PW.FIND_SAY === `free, up to ${t.REVEAL_DAILY_FREE} new companies in any 24 hours (${t.REVEAL_DAILY_PRO} on Pro or the trial)`);
  check("the stated rules, one sentence each", PW.CREDIT_RULES.pro === "Pro and Ultra open everything. Only a person's email and phone cost 3 credits each." && PW.CREDIT_RULES.freeCompany === "On Free, opening a company costs 3 credits, with everything on it but rates, emails and phones." && !("freeFact" in PW.CREDIT_RULES) && PW.CREDIT_RULES.contact === "An email or phone number costs 3 credits on every plan, where one is on file, once the company is open." && /up to 40 companies a day, each opened in full for 0 credits/.test(PW.CREDIT_RULES.trial) && /up to 25 credits in any 24 hours/.test(PW.CREDIT_RULES.earn));
  check("Free's earn rule and the price set say the window the code enforces", F.FREE_EARN_RULE.includes(PW.EARN_CAP_SAY) && PW.PRICE_SAY.earn.includes(PW.EARN_CAP_SAY) && PW.PRICE_SAY.freeCompany.startsWith(PW.CREDIT_RULES.freeCompany) && PW.PRICE_SAY.contact === PW.CREDIT_RULES.contact);
  // A sentence in code (not a comment) that types a credit rule's number itself is a second source.
  const typed = /\b3 credits\b|up to 25 (a day|new compan)|\b(25|40) a day\b|\$\{EARN_CAP\} a day|earnCap\} credits a day/;
  const stray: string[] = [];
  for (const f of [...filesUnder(path.join(ROOT, "app")), ...filesUnder(path.join(ROOT, "lib"))]) {
    const rel = path.relative(ROOT, f);
    if (rel === "lib/priceWords.ts" || rel === "lib/tableFields.ts") continue;
    readFileSync(f, "utf8")
      .split("\n")
      .forEach((line, k) => {
        if (/^\s*(\*|\/\/|\/\*|\{\/\*)/.test(line)) return;
        if (typed.test(line)) stray.push(`${rel}:${k + 1}`);
      });
  }
  check("no screen, email or connector line types a credit rule's number: they read lib/priceWords.ts", stray.length === 0, stray);
  const server = readFileSync(path.join(ROOT, "lib/mcp/server.ts"), "utf8");
  check("the connector's instructions read the rule words", /\$\{COMPANY_SAY\}/.test(server) && /\$\{EARN_CAP_SAY\}/.test(server) && /\$\{FIND_SAY\}/.test(server));

  /* ---------- 7. QA audit DATA-1 and DATA-6: the numbers that still disagreed ---------- */
  console.log("\n7. QA audit DATA-1 and DATA-6");
  const rd = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
  {
    // The trial's end: one function, on the member's own calendar day.
    const TE = await import("../lib/trialEnd");
    const LA = "America/Los_Angeles";
    const end = "2026-12-10T07:30:00Z"; // 11:30 pm on Dec 9 in Los Angeles, Dec 10 in UTC
    const now = Date.parse("2026-12-09T20:00:00Z"); // noon on Dec 9 in Los Angeles
    const la = TE.endOn(end, now, LA)!;
    check("trial end: 11:30 pm tonight in Los Angeles is today there, never tomorrow", la.days === 0 && la.when === "today" && la.ends === "ends today" && la.left === "last day" && la.day === "December 9", la);
    const utc = TE.endOn(end, now, "UTC")!;
    check("trial end: the same moment is tomorrow for a member on UTC", utc.days === 1 && utc.when === "tomorrow" && utc.ends === "ends tomorrow" && utc.left === "1 day left" && utc.day === "December 10", utc);
    const far = TE.endOn("2026-12-15T07:30:00Z", now, LA)!;
    check("trial end: further out, the day and the days left agree", far.days === 5 && far.when === "on December 14" && far.ends === "ends in 5 days" && far.left === "5 days left", far);
    // CI, Dec 22, 2026: from ten days before the new year the year showed, and the plan card's line ran past 12 words.
    const dec = Date.parse("2026-12-22T20:00:00Z");
    const jan = TE.endOn("2027-01-01T20:00:00Z", dec, LA)!;
    check("trial end: days away across the new year, the day is said without the year", jan.days === 10 && jan.when === "on January 1", jan);
    const next = TE.endOn("2027-12-22T20:00:00Z", dec, LA)!;
    check("trial end: a day a year away keeps its year", next.when === "on December 22, 2027", next);
    check("trial end: off the trial there is none; without an end's time the server's count stands", TE.trialEnd({ name: "pro", trialEndsAt: end }, now, LA) === null && TE.trialEnd({ name: "trial", trialEndsAt: null, trialDaysLeft: 9 }, now, LA)?.left === "9 days left" && TE.trialEnd({ name: "trial", trialEndsAt: end, trialDaysLeft: 1 }, now, LA)?.ends === "ends today");
    const sites = ["app/post/Billing.tsx", "app/post/nudges.ts", "app/post/navModel.ts", "app/post/todayModel.ts", "app/post/credits/CreditsUsage.tsx", "app/post/settings/SettingsPage.tsx", "app/post/contracts/ContractsPage.tsx", "app/post/proposalsPage/ProposalsHome.tsx", "app/post/proposalsPage/EditorFrame.tsx"];
    const own = sites.filter((f) => /trialDaysLeft (===|<=) 1 \?/.test(rd(f)) || !/trialEnd(Line)?\(/.test(rd(f)));
    check("trial end: every screen takes its words from lib/trialEnd.ts (no screen words the day count itself)", own.length === 0, own);
    check("trial end: Plan and billing no longer says 'the first charge is today' beside another day", !/first charge is today/.test(rd("app/post/Billing.tsx")));
  }
  {
    // People you know: People lists a part of the one count and says which.
    const w = R.knownPartWords(18, { known: 38, atLocked: 14 });
    check("people you know: People's list is a part of the one count, and says where the rest are", w === "18 of the 38 contacts and connections at companies on Merlin are in this list. 14 are at companies still locked for you. 6 are outside the list or filters in use." && R.knownPartWords(38, { known: 38, atLocked: 0 }) === null && R.knownPartWords(1, { known: 2, atLocked: 1 }) === "1 of the 2 contacts and connections at companies on Merlin is in this list. 1 is at a company still locked for you.", w);
    check("people you know: People and Settings read the server's one count", /known\.known\?\.count/.test(rd("app/post/people/People.tsx")) && /data-known-of/.test(rd("app/post/people/People.tsx")) && /useKnown\(\)\.known\?\.count\?\.known/.test(rd("app/post/settings/Connections.tsx")));
  }
  {
    // Warm paths and fractionals: two counts that are not the same thing say so.
    check("warm paths: Every way in says it counts every company on the map, warm or not, never called fit (that is the ideal client's count)", R.everyWayWords(2534) === "See all 2,534 companies on your map" && R.everyWayWords(1) === "Every way in: 1 company on your map, warm or not" && !/\bfit/.test(R.everyWayWords(9)) && /everyWayWords\(allN\)/.test(rd("app/post/ui3/Warm.tsx")) && !/Every way in \(\{allN/.test(rd("app/post/ui3/Warm.tsx")));
    check("warm paths: the map's note names the menu's number beside its best 300", /warmLine\(v\.warmCount\.companies\)/.test(rd("app/post/network/WarmPaths.tsx")));
    const G = await import("../lib/growCore");
    const t = G.tileWords({ fractionals: 0, paths: 4, newWeek: 0 });
    // Owner screenshot audit 2026-12-11: "0 fractionals you know" beside "712 you know". The layers are warm paths and say so.
    const lay = G.layerLine({ known: 712, linked: 0, sight: 0, held: 0 });
    check("fractionals: the tile's layer line counts warm paths by who opens them, never a second bare 'you know' count", lay === "712 through your contacts and connections" && !/^\d[\d,]* you know\b/.test(lay ?? "") && G.layerLine({ known: 2, linked: 3, sight: 1 }) === "2 through your contacts and connections, 3 through a fractional on Merlin, 1 in a fractional's line of sight", lay);
    check("fractionals: Home's map counts the ones connected with the member, and says so", t.fr === "fractionals connected with you" && /0 fractionals connected with you/.test(t.line) && /connectedWords\(fractionals\)/.test(rd("app/post/ui3/Network.tsx")) && !/you know on Merlin/.test(rd("app/post/ui3/Network.tsx")), t); // Warm Paths' strip (Network.tsx NetStrip) says it now
  }
  {
    // The journey: one counter, on Home's strip. Settings' menu no longer carries a second copy.
    const J = await import("../app/post/journey");
    check("journey: Home's strip says the one counter, and Settings no longer repeats it (owner audit, Dec 11 2026)", J.journeyCount({ done: 6, of: 7 }) === "6 of 7 done" && /journeyCount\(j\)/.test(rd("app/post/ui3/Journey.tsx")) && !/jr-strip-n">\{stepWords/.test(rd("app/post/ui3/Journey.tsx")) && !/journeyCount|st-meter/.test(rd("app/post/settings/SettingsPage.tsx")));
  }
  {
    // Credits: the meter says its period, the ledger says its own.
    const meter = rd("app/post/credits/Meter.tsx");
    const cu = rd("app/post/credits/CreditsUsage.tsx");
    check("credits: 'none spent' says since when, and the chart says the meter's own period and spent (one number)", /none spent yet \{meterPeriodWords\(m\)\}/.test(meter) && /meterPeriodWords\(me\.meter\)\)\}: earned \$\{me\.meter\.earned/.test(cu) && /spent \$\{me\.meter\.spent/.test(cu) && /noneSpent\(me\.meter\) \? `, none spent/.test(rd("app/post/TopBar.tsx")));
    check("credits: free ledger lines are not all called companies opened", !/companies opened free\)/.test(cu) && /opened: "Open to you"/.test(rd("app/post/pipeline/AddDeal.tsx")));
  }
  {
    // Find: the way-in count is loading until the member's ways in are here.
    const F = await import("../app/post/find/findModel");
    const F_EMPTY = (await import("../app/post/model")).EMPTY_FILTERS;
    const none = F.insideStats([], F_EMPTY as never, false, false).find((x) => x.key === "wayIn");
    const here = F.insideStats([], F_EMPTY as never, false, true).find((x) => x.key === "wayIn");
    check("Find: 'you have a way into' has no number until the ways in are here, then its count; off, it is left out", none?.n === null && here?.n === 0 && !F.insideStats([], F_EMPTY as never, false, "off").some((x) => x.key === "wayIn"));
  }
  {
    check("Seats: a scoped tab says its own count, never \"N of M\"", /data-seats-list=\{listN\}/.test(rd("app/post/seatsPage/SeatsPage.tsx")) && R.seatsLine(18) === "18 seats" && R.scopedCount(18, false) === null && R.scopedCount(18, true) === 18);
    const adm = rd("app/post/admin2/Portal.tsx");
    // The admin portal (owner, Dec 18, 2026): "Joined on their own" with the first list beside it, and everyone in all, said once.
    check("Pilot metrics: the member counts add up in words", /label="Joined on their own"/.test(adm) && /r\.members\.firstList\)\} on the first list/.test(adm) && /r\.members\.total\)\} in all/.test(adm) && !/"Joined since launch"|"Site signups"/.test(adm));
  }
}

main()
  .catch((e) => {
    failed++;
    console.log(`FAIL crashed: ${(e as Error).stack ?? e}`);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
