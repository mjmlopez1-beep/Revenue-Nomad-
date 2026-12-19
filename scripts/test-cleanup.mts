/**
 * The one-time removal of the audit's test records (DATA-5: lib/testCleanupCore.ts, lib/testCleanup.ts,
 * lib/table.ts loadState, lib/backup.ts snapshotBefore), on a made-up state:
 *  - the targets, under made-up ids: two test companies (one a member added, one on the seed) with
 *    everything that hangs on them, the test members (one flagged, one joined as "Test T", one on the
 *    seed who shows as "Test T."), a gibberish Evidence Bank draft, a contract and a proposal sent to
 *    the test signer;
 *  - look-alikes that must stay as they were: "Contest Labs", a member named Tess T., an admin whose name
 *    reads as a test one, a Ready case study (one on the list, too), a contract with a normal signer, two
 *    real members' conversation about a real company, one that only mentions the test companies;
 *  - the backup is written before anything changes and holds the state as it was; a backup that can't be
 *    written changes nothing; a second run does nothing; one line of counts, no names;
 *  - going forward: a test company held only by an account that reads as a test one leaves every list,
 *    and Peers never names a test company to a real member.
 * In process, nothing leaves the machine (fetch replaced).
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-cleanup-"));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 9).toString("base64");

const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Denver, CO" } });
const seat = (id: string, companyId: string, operator: string, role: string, fn: string) => ({ id, companyId, verified: false, fields: { source: "Member success story", operator, role, function: fn, type: "Fractional", start: "2025-01", status: "Active" } });
const companies = [co("c_acme", "Acme Robotics"), co("c_contest", "Contest Labs"), co("c_harbor", "Harborline Test Company"), co("c_quartz", "Quartz Test Company"), co("c_pine", "Pine Test Company")];
const engagements = [
  seat("e_ana_acme", "c_acme", "Ana Ruiz", "Fractional VP Sales", "Sales"),
  seat("e_theo_contest", "c_contest", "Theo Park", "Fractional CMO", "Marketing"),
  seat("e_harbor_1", "c_harbor", "Sam Sample", "Fractional COO", "Operations"),
  seat("e_quartz_1", "c_quartz", "", "Fractional CFO", "Finance"),
  seat("e_theo_pine", "c_pine", "", "Fractional CMO", "Marketing"),
];
const contacts = [{ id: "p_harbor_1", companyId: "c_harbor", engagementId: null, fields: { name: "Hal Harbor", title: "CEO" } }];
const M = (id: string, name: string, title: string, email = `${id}@example.com`) => ({ id, name, email, title, token: `tok-${id}` });
const members = [
  M("mem_ana", "Ana Ruiz", "Fractional VP Sales"),
  M("mem_theo", "Theo Park", "Fractional CMO"),
  M("mem_mile", "Mile Marsh", "Fractional CRO"),
  M("mem_tess", "Tess Tran", "Fractional CFO"),
  M("mem_seedtest", "Test Tomlin", "Fractional COO"),
  M("mem_admin", "Ada Admin", "Admin", "admin-c@example.com"),
  M("mem_admin2", "Test T", "Admin", "owner-c@example.com"),
];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(30 * DAY), members, companies, engagements, contacts }));

const NW = "c_northwindtestcompanyabc123";
const ICP = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: ["United States"] };
const prof = (fn: string, title: string) => ({ onboarded: true, function: fn, title, fractionals: true, icp: ICP });
const val = (value: string, by: string, extra: Record<string, unknown> = {}) => ({ value, by, at: ago(5 * DAY), status: "live", ...extra });
const msg = (id: string, by: string, text: string, h: number) => ({ id, by, at: ago(h * HOUR), text });
const conv = (id: string, a: string, b: string, companyId: string, engagementId: string, messages: unknown[], extra: Record<string, unknown> = {}) => ({ id, a, b, about: { companyId, engagementId }, messages, readAt: {}, status: "open", createdAt: ago(4 * DAY), ...extra });
const deal = (id: string, companyId: string) => ({ id, companyId, stage: "reach", channel: "email", to: { name: "Pat Lee" }, source: "manual", dates: { reach: ago(2 * DAY) }, via: {}, due: null, follow: 0, notes: [], log: [], createdAt: ago(2 * DAY), updatedAt: ago(2 * DAY) });
const kase = (id: string, status: "draft" | "ready", extra: Record<string, unknown> = {}) => ({
  id, status, clientNamed: false, clientLabel: "A SaaS company", title: status === "draft" ? "dgfsg in dfgds" : "Pipeline doubled in two quarters", role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "Ongoing", hours: "", size: "", revenue: "", motion: "", industry: "SaaS",
  soldTo: "", problems: [], workType: [], outcomes: [], workedWith: [], answers: status === "draft" ? { problem: "dsgdsf", did: "asdfgh", numbers: "qwerty" } : { problem: "The team had no outbound pipeline at all.", did: "I built an outbound motion and hired two reps.", numbers: "2x pipeline" }, usedIn: [], createdAt: ago(3 * DAY), updatedAt: ago(3 * DAY), ...extra,
});
const signer = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, email: `${id}@client.example`, ...extra });
const doc = (id: string, memberId: string, companyId: string | null, companyName: string, signers: unknown[], extra: Record<string, unknown> = {}) => ({
  id, memberId, companyId, companyPub: null, companyName, title: "Services agreement", fileName: "agreement.pdf", size: 1000, pages: [{ x: 0, y: 0, w: 612, h: 792, rot: 0 }], sha256: "0".repeat(64), fields: [], signers, ordered: false, createdAt: ago(2 * DAY), updatedAt: ago(2 * DAY), events: [], ...extra,
});
const proposal = (id: string, memberId: string, companyId: string | null, companyName: string, sends: unknown[] = []) => ({
  id, memberId, companyId, companyPub: null, companyName, templateId: null, title: `Proposal for ${companyName}`, blocks: [], fields: {}, sources: {}, notes: [], signerOnCall: null, signer: null, version: 1, createdAt: ago(2 * DAY), updatedAt: ago(2 * DAY), sends,
});
const send = (id: string, name: string) => ({ id, version: 1, signer: { name, email: "x@client.example" }, doc: { title: "Proposal", blocks: [] }, hash: "0".repeat(64), sentAt: ago(DAY), expiresAt: null });

const state = {
  ledger: [
    { memberId: "mem_mile", delta: -2, reason: "unlock", ref: `${NW}.identity`, at: ago(3 * DAY) },
    { memberId: "mem_mile", delta: -2, reason: "unlock", ref: "c_acme.identity", at: ago(3 * DAY) },
    { memberId: "mem_tt", delta: 1, reason: "fill", ref: "e_nw_1.role", at: ago(5 * DAY) },
  ],
  companies: [{ id: NW, name: "Northwind Test Company", by: "mem_tt", at: ago(6 * DAY) }],
  engagements: [{ id: "e_nw_1", companyId: NW, by: "mem_tt", at: ago(6 * DAY) }],
  contacts: [{ id: "p_nw_1", companyId: NW, engagementId: null, by: "mem_tt", at: ago(6 * DAY) }],
  values: {
    [`${NW}.website`]: val("northwind.example", "mem_tt"),
    "e_nw_1.operator": val("Test T", "mem_tt", { memberId: "mem_tt" }),
    "e_nw_1.role": val("Fractional COO", "mem_tt"),
    "p_nw_1.name": val("Nora North", "mem_tt"),
    // A fact the test member added at a real company: it comes off the table with the account (adminRemoveMember).
    "c_acme.about": val("asdf test about", "mem_tt"),
    // Going forward: a test company held only by an account that reads as a test one (not on the list to remove).
    "e_quartz_1.operator": val("Quinn Tester", "mem_qa", { memberId: "mem_qa" }),
    // Going forward: a real member's own seat at a test company keeps it on file, and Peers still never names it.
    "e_theo_pine.operator": val("Theo Park", "mem_theo", { memberId: "mem_theo" }),
  },
  unlocks: {
    [`${NW}.identity`]: ["mem_mile", "mem_ana"],
    "c_acme.identity": ["mem_mile", "mem_ana", "mem_theo", "mem_tess"],
    "c_contest.identity": ["mem_mile", "mem_ana", "mem_theo", "mem_tess"],
    "c_harbor.identity": ["mem_mile"],
    "c_quartz.identity": ["mem_mile", "mem_ana"],
    "c_pine.identity": ["mem_mile", "mem_ana", "mem_theo"],
    "e_nw_1.operator": ["mem_mile"],
  },
  verifications: { "e_nw_1.role": ["mem_mile"] },
  seen: Object.fromEntries(["mem_ana", "mem_theo", "mem_mile", "mem_tess", "mem_admin", "mem_admin2", "mem_tt", "mem_flag", "mem_seedtest", "mem_qa"].map((id) => [id, ago(HOUR)])),
  profiles: {
    mem_ana: prof("Sales", "Fractional VP Sales"), mem_theo: prof("Marketing", "Fractional CMO"), mem_mile: prof("Sales", "Fractional CRO"), mem_tess: prof("Finance", "Fractional CFO"),
    mem_admin: { onboarded: true }, mem_admin2: { onboarded: true }, mem_tt: prof("Operations", "Fractional COO"), mem_flag: prof("Sales", "Fractional VP Sales"), mem_seedtest: prof("Operations", "Fractional COO"), mem_qa: prof("Finance", "Fractional CFO"),
  },
  members: [
    { ...M("mem_tt", "Test T", "Fractional COO"), at: ago(10 * DAY) },
    { ...M("mem_flag", "Pat Flagged", "Fractional VP Sales", "test+abc@test.invalid"), at: ago(9 * DAY), test: { plan: "free", by: "mem_admin" } },
    { ...M("mem_qa", "Quinn Tester", "Fractional CFO"), at: ago(8 * DAY) },
  ],
  follows: { mem_mile: [NW, "c_acme", "c_harbor"], mem_tt: [NW] },
  notMine: { mem_ana: ["e_nw_1", "e_theo_contest"] },
  conversations: [
    conv("k_about_nw", "mem_mile", "mem_ana", NW, "e_nw_1", [msg("m1", "mem_mile", "Have you worked with them?", 30), msg("m2", "mem_ana", "Once, briefly.", 29)]),
    conv("k_about_harbor", "mem_ana", "mem_mile", "c_harbor", "e_harbor_1", [msg("m3", "mem_ana", "Do you know this one?", 28)]),
    conv("k_mentions", "mem_mile", "mem_ana", "c_acme", "e_ana_acme", [msg("m4", "mem_mile", "Northwind Test Company and Harborline Test Company look odd, but how was Acme?", 27), msg("m5", "mem_ana", "Acme was great.", 26)]),
    conv("k_real", "mem_theo", "mem_ana", "c_acme", "e_ana_acme", [msg("m6", "mem_theo", "Can you intro me at Acme?", 25), msg("m7", "mem_ana", "Happy to.", 24)]),
    conv("k_tt_only", "mem_tt", "mem_mile", "", "", [msg("m8", "mem_tt", "Hi Miles", 23), msg("m9", "mem_tt", "Hi Miles", 22)], { kind: "partners" }),
    conv("k_tt_both", "mem_tt", "mem_ana", "", "", [msg("m10", "mem_tt", "Hello there", 21), msg("m11", "mem_ana", "Who is this?", 20)], { kind: "partners" }),
    conv("k_team", "mem_mile", "mem_ana", NW, "", [msg("m12", "mem_mile", "Let us pitch them together.", 19)], { kind: "team", teamId: "t_nw" }),
  ],
  messageReports: [{ id: "r1", conversationId: "k_about_nw", messageId: "m2", by: "mem_mile", at: ago(DAY), status: "open" }, { id: "r2", conversationId: "k_real", messageId: "m7", by: "mem_theo", at: ago(DAY), status: "kept" }],
  peers: {
    passes: [
      { id: "q_nw", by: "mem_mile", to: "mem_ana", companyId: NW, from: "pipeline", note: "One for you", at: ago(2 * DAY), status: "open" },
      { id: "q_acme", by: "mem_theo", to: "mem_ana", companyId: "c_acme", from: "pipeline", note: "Acme wants sales help", at: ago(2 * DAY), status: "open" },
    ],
    teams: [{ id: "t_nw", companyId: NW, by: "mem_mile", with: "mem_ana", status: "active", at: ago(2 * DAY), conversationId: "k_team", draft: null }],
    invites: [], circles: [], mutes: {}, seen: {},
  },
  pipeline: {
    mem_mile: { entries: [deal("d_nw", NW), deal("d_acme", "c_acme"), deal("d_harbor", "c_harbor")], intros: [{ id: "i_nw", companyId: NW, introducer: { memberId: "mem_ana" }, status: "asked", askedAt: ago(DAY), entryId: "d_nw" }, { id: "i_acme", companyId: "c_acme", introducer: { memberId: "mem_ana" }, status: "asked", askedAt: ago(DAY), entryId: "d_acme" }] },
    mem_tt: { entries: [deal("d_tt", "c_acme")], intros: [] },
  },
  companyNotes: { mem_mile: { [NW]: [{ id: "n1", at: ago(DAY), text: "Odd one" }], c_acme: [{ id: "n2", at: ago(DAY), text: "Good fit" }] } },
  evidence: {
    // The second one was saved as ready with keyboard mash in it: the Evidence Bank shows it as a Draft (lib/evidence/quality.ts), so it is one.
    mem_admin: [kase("ev_mashmashmash", "draft"), { ...kase("ev_mashsavedrdy", "draft"), status: "ready" }, kase("ev_readyonlist1", "ready"), kase("ev_readyother12", "ready")],
    mem_mile: [kase("ev_milenwcase01", "ready", { companyId: NW, seatId: "e_nw_1", clientName: "Northwind Test Company", usedIn: ["pr_nw"] })],
  },
  documents: [
    doc("dc_testsigner01", "mem_admin", null, "Somebody Inc", [signer("ds_a1", "Ada Admin", { sender: true }), signer("ds_a2", "Tes Twsatst", { signed: { at: ago(DAY), ip: "", ua: "", name: "Tes Twsatst", method: "typed", consent: "", consentVersion: "1", hash: "" } })], { sentAt: ago(2 * DAY), completed: { at: ago(DAY), sha256: "1".repeat(64), signedPagesSha256: "", size: 10 } }),
    doc("dc_normal000001", "mem_ana", "c_acme", "Acme Robotics", [signer("ds_b1", "Leo Park")], { sentAt: ago(2 * DAY) }),
    doc("dc_abouttestco1", "mem_mile", NW, "Northwind Test Company", [signer("ds_c1", "Nora North")]),
    doc("dc_nearmiss0001", "mem_ana", null, "Other Co", [signer("ds_d1", "Tes Twsatstx")]),
  ],
  proposals: [
    proposal("pr_nw", "mem_mile", NW, "Northwind Test Company"),
    proposal("pr_acme", "mem_ana", "c_acme", "Acme Robotics", [send("sn_ok", "Maya Chen")]),
    proposal("pr_testsigner", "mem_admin", null, "Somebody Inc", [send("sn_test", "Tes Twsatst")]),
  ],
  close: { items: { pr_nw: { memberId: "mem_mile", views: [] }, pr_acme: { memberId: "mem_ana", views: [] }, dc_testsigner01: { memberId: "mem_admin", views: [] } }, inbox: { mem_mile: [{ id: "x1", item: "pr_nw", at: ago(DAY) }], mem_ana: [{ id: "x2", item: "pr_acme", at: ago(DAY) }] }, prefs: {} },
  shares: { tokA: { by: "mem_mile", companyId: NW, at: ago(DAY) }, tokB: { by: "mem_mile", companyId: "c_acme", at: ago(DAY) } },
  planOpens: { mem_mile: { [NW]: ago(DAY), c_acme: ago(DAY) } },
  found: { mem_mile: [{ id: NW, at: ago(HOUR) }, { id: "c_contest", at: ago(HOUR) }] },
  lockedViews: [{ memberId: "mem_ana", companyId: "c_harbor", day: "2026-12-01" }, { memberId: "mem_ana", companyId: "c_contest", day: "2026-12-01" }],
};
/**
 * RN_CLEANUP_RESUME=1 (this file runs itself once more that way): the state of a run the server stopped part way, after
 * it had dealt with the seed company and one conversation and before anything else. The next start carries on.
 */
const RESUME = process.env.RN_CLEANUP_RESUME === "1";
const partWay = { startedAt: ago(HOUR), counts: { companies: 1, members: 0, conversations: 1, cases: 0, contracts: 0, skipped: 5 }, seedDone: ["c_harbor"], backup: "before-test-cleanup-earlier.json.gz" };
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(RESUME ? { ...state, flags: { testCleanupPart: partWay } } : state));
// Files of the contract that goes and of one that stays.
for (const id of ["dc_testsigner01", "dc_normal000001"]) {
  mkdirSync(path.join(dir, "documents", id), { recursive: true });
  writeFileSync(path.join(dir, "documents", id, "original.pdf"), "%PDF-made-up");
}

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-c@example.com,owner-c@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_GOOGLE", "RN_OWNSITES", "RN_DIGEST", "RN_BILLING", "RN_ID_SECRET", "RN_TEST_CLEANUP", "RESEND_API_KEY"]) delete process.env[k];

const sent: string[] = [];
globalThis.fetch = (async (input: string | URL | Request) => {
  sent.push(String(input instanceof Request ? input.url : input));
  return new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const logged: string[] = [];
for (const k of ["log", "error"] as const) {
  const real = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    logged.push(a.map(String).join(" "));
    real(...a);
  };
}
const backupsDir = path.join(dir, "backups");
const beforeFiles = () => (existsSync(backupsDir) ? readdirSync(backupsDir).filter((f) => f.startsWith("before-test-cleanup-")) : []);
const onDisk = () => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));

/** The run that carries on from a part-way state: everything goes, and nothing is counted twice. */
async function resumed() {
  const core = await import("../lib/testCleanupCore");
  const t = await import("../lib/table");
  const T = t.tableInternals;
  core.setCleanupTargets({
    companies: [{ pub: T.pubId(NW) }, { pub: "c_nobodyhasthis", name: "Harborline Test Company" }, { pub: "c_missingmissing" }, { pub: T.pubId("c_contest"), name: "Contest Labs" }],
    memberNames: ["Test T"],
    cases: ["ev_mashmashmash", "ev_mashsavedrdy", "ev_readyonlist1", "ev_notthere0000"],
    signerNames: ["Tes Twsatst"],
  });
  await t.loadState();
  const mark = await (await import("../lib/testCleanup")).runTestCleanup();
  const s = await t.loadState();
  check("resumed: the run finishes and marks the state, the part-way record is gone", !!mark && !!s.flags.testCleanup && !s.flags.testCleanupPart, s.flags);
  // 1 company and 1 conversation from the first run, then Northwind (the seed company is not counted again), 3 members, 3 + 1 conversations, the case, the contracts.
  check("resumed: the counts add up, nothing twice (2 companies, 5 skipped once)", JSON.stringify(mark?.counts) === JSON.stringify({ companies: 2, members: 3, conversations: 5, cases: 2, contracts: 2, skipped: 5 }), mark?.counts);
  check("resumed: the targets are gone and the look-alikes are not", !s.companies.some((c) => c.id === NW) && !s.members.some((m) => m.id === "mem_tt" || m.id === "mem_flag") && s.evidence!.mem_admin.length === 2 && s.evidence!.mem_admin.every((c) => c.id.startsWith("ev_ready")) && s.documents!.length === 2 && !!s.conversations!.find((c) => c.id === "k_real") && !!s.profiles.mem_tess);
  check("resumed: a backup was written before this run changed anything, too", beforeFiles().length === 1 && s.flags.testCleanup?.backup === beforeFiles()[0]);
}

async function main() {
  if (RESUME) return resumed();
  const core = await import("../lib/testCleanupCore");
  const clean = await import("../lib/scan/clean");
  const pc = await import("../lib/peersCore");

  console.log("The rules, on their own");
  check("the test companies' names pass the test-name rule, Contest Labs does not", clean.isTestRecordName("Northwind Test Company") && clean.isTestRecordName("Harborline Test Company") && !clean.isTestRecordName("Contest Labs"));
  check("Test T shows as itself and as Test T.; Tess Tran, Test Member 3 and Tessa T do not", core.showsAs(["Test T"], { name: "Test T" }) && core.showsAs(["Test T"], { name: "Test Tomlin" }) && core.showsAs(["Test T"], { name: "Ann Lee" }, "Test T.") && !core.showsAs(["Test T"], { name: "Tess Tran" }) && !core.showsAs(["Test T"], { name: "Test Member 3" }) && !core.showsAs(["Test T"], { name: "Tessa T" }));
  check("Tess Tran does not read as a test account", !pc.looksLikeTestAccount({ name: "Tess Tran", email: "mem_tess@example.com" }, true));
  check("production's targets are the default: two companies by public id, Test T, one case, one signer", JSON.stringify(core.cleanupTargets()) === JSON.stringify(core.PRODUCTION_TARGETS) && core.PRODUCTION_TARGETS.companies.map((c) => c.pub).join() === "c_XxBZsdWQtmNw,c_neRdZjztTZ-h" && core.PRODUCTION_TARGETS.cases.join() === "ev_JI-h2QEoHJk8" && core.PRODUCTION_TARGETS.signerNames.join() === "Tes Twsatst" && core.PRODUCTION_TARGETS.memberNames.join() === "Test T");
  check("the log line holds counts and no name", core.cleanupLine({ companies: 2, members: 3, conversations: 5, cases: 1, contracts: 2, skipped: 1 }, "before-x.json.gz") === "Test records cleanup (one time): removed 2 companies, 3 members, 5 conversations, 1 cases, 2 contracts; skipped 1 (missing, or failed its check). The state before it is kept as backups/before-x.json.gz.");

  // Public ids are an HMAC of the stored id with the server's key: the checks work them out the way the server does.
  const t = await import("../lib/table");
  const T = t.tableInternals;
  // Northwind by its public id; Harborline by a public id nobody has, so its exact name stands for it; one that is missing; one whose name is a real one.
  core.setCleanupTargets({
    companies: [{ pub: T.pubId(NW) }, { pub: "c_nobodyhasthis", name: "Harborline Test Company" }, { pub: "c_missingmissing" }, { pub: T.pubId("c_contest"), name: "Contest Labs" }],
    memberNames: ["Test T"],
    cases: ["ev_mashmashmash", "ev_mashsavedrdy", "ev_readyonlist1", "ev_notthere0000"],
    signerNames: ["Tes Twsatst"],
  });

  console.log("\nA backup that can't be written changes nothing");
  const before = readFileSync(path.join(dir, "intel.json"), "utf8");
  // A file where the backups folder should be: the folder can't be made.
  writeFileSync(backupsDir, "not a folder");
  const run = await import("../lib/testCleanup");
  await t.loadState();
  // The load starts the run by itself (the first load after a deploy). Asking again waits for that run, or finds the same refusal.
  await new Promise((done) => setTimeout(done, 300));
  check("the first load starts the run by itself", logged.some((l) => /cleanup did not run: the backup before it could not be written/.test(l)));
  const failed = await run.runTestCleanup();
  const s0 = await t.loadState();
  check("the run stops and says so, without a name", failed === null && logged.some((l) => /cleanup did not run: the backup before it could not be written/.test(l)));
  check("nothing changed: every target is still there and nothing is marked", !s0.flags.testCleanup && !s0.flags.testCleanupPart && s0.companies.some((c) => c.id === NW) && s0.members.some((m) => m.id === "mem_tt") && s0.conversations!.length === 7 && readFileSync(path.join(dir, "intel.json"), "utf8") === before);
  rmSync(backupsDir);

  console.log("\nThe run");
  const peers = await import("../lib/peers");
  logged.length = 0;
  const mark = await run.runTestCleanup();
  const lines = [...logged];
  const s = await t.loadState();
  const dump = JSON.stringify(s);
  const files = beforeFiles();
  check("it ran and marked the state with the date and the counts", !!mark && !!s.flags.testCleanup && /^\d{4}-\d{2}-\d{2}T/.test(s.flags.testCleanup.at) && !s.flags.testCleanupPart, s.flags);
  check("the counts: 2 companies, 3 members, 4 conversations, 2 cases, 2 contracts, 5 skipped", JSON.stringify(mark?.counts) === JSON.stringify({ companies: 2, members: 3, conversations: 4, cases: 2, contracts: 2, skipped: 5 }), mark?.counts);
  const line = lines.filter((l) => l.startsWith("Test records cleanup"));
  check("one line in the log, with the counts", line.length === 1 && line[0].startsWith("Test records cleanup (one time): removed 2 companies, 3 members, 4 conversations, 2 cases, 2 contracts; skipped 5 "), lines);
  check("no name in anything logged", !lines.some((l) => /Northwind|Harborline|Test T\b|Tomlin|Flagged|Twsatst|Mile|dgfsg/.test(l)), lines);

  console.log("\nThe backup came first");
  check("one backup file, named in the mark", files.length === 1 && s.flags.testCleanup?.backup === files[0], files);
  const kept = files.length ? JSON.parse(gunzipSync(readFileSync(path.join(backupsDir, files[0]))).toString("utf8")) : {};
  check("it holds the state as it was: every target still in it", kept.companies?.some((c: { id: string }) => c.id === NW) && kept.members?.some((m: { id: string }) => m.id === "mem_tt") && kept.conversations?.length === 7 && kept.evidence?.mem_admin?.length === 4 && kept.documents?.length === 4 && !kept.flags?.testCleanup);
  check("it is no daily snapshot, so pruning and automatic recovery leave it alone", files.every((f) => !/^intel-\d{4}-\d{2}-\d{2}\.json(\.gz)?$/.test(f)));

  console.log("\nThe companies and everything on them");
  const goneIds = [NW, "e_nw_1", "p_nw_1", T.pubId(NW), T.pubId("e_nw_1"), "d_nw", "k_about_nw", "k_team", "k_about_harbor", "d_harbor", "pr_nw", "dc_abouttestco1", "i_nw", "t_nw", "q_nw"];
  const stillThere = goneIds.filter((id) => JSON.stringify({ ...s, ledger: [], flags: {} }).includes(id));
  check("nothing in the state names them (the credit history aside)", stillThere.length === 0, stillThere);
  check("the member-added company, its seat, its person and their facts are gone", !s.companies.some((c) => c.id === NW) && !s.engagements.some((e) => e.companyId === NW) && !s.contacts.some((p) => p.companyId === NW) && !Object.keys(s.values).some((k) => k.startsWith(NW) || k.startsWith("e_nw_1") || k.startsWith("p_nw_1")));
  check("unlocks, confirmations, follows and Not me marks there are gone; the others stay", !s.unlocks[`${NW}.identity`] && !s.unlocks["e_nw_1.operator"] && !s.unlocks["c_harbor.identity"] && !s.verifications["e_nw_1.role"] && JSON.stringify(s.follows.mem_mile) === '["c_acme"]' && JSON.stringify(s.notMine.mem_ana) === '["e_theo_contest"]' && s.unlocks["c_acme.identity"].length === 4);
  check("a paid unlock there came back, once; a paid unlock at a real company did not", s.ledger.filter((l) => l.memberId === "mem_mile" && l.reason === "refund" && l.ref === `${NW}.identity` && l.delta === 2).length === 1 && !s.ledger.some((l) => l.reason === "refund" && l.ref === "c_acme.identity"));
  check("deals and intros there are gone, the real ones stay", JSON.stringify(s.pipeline!.mem_mile.entries.map((e) => e.id)) === '["d_acme"]' && JSON.stringify(s.pipeline!.mem_mile.intros.map((i) => i.id)) === '["i_acme"]');
  check("notes there are gone, the note on a real company stays", !s.companyNotes!.mem_mile[NW] && (s.companyNotes!.mem_mile as Record<string, unknown[]>).c_acme.length === 1);
  check("the proposal and the contract about it are gone, with their notifications", !s.proposals!.some((p) => p.id === "pr_nw") && !s.documents!.some((d) => d.id === "dc_abouttestco1") && !s.close!.items.pr_nw && !(s.close!.inbox.mem_mile ?? []).length);
  check("leads, teams, shares, opens and lookups there are gone; the real ones stay", JSON.stringify(s.peers!.passes.map((q) => q.id)) === '["q_acme"]' && s.peers!.teams.length === 0 && JSON.stringify(Object.keys(s.shares!)) === '["tokB"]' && JSON.stringify(Object.keys(s.planOpens!.mem_mile)) === '["c_acme"]' && JSON.stringify(s.found!.mem_mile.map((x) => x.id)) === '["c_contest"]' && JSON.stringify(s.lockedViews!.map((x) => x.companyId)) === '["c_contest"]');
  const mileCase = s.evidence!.mem_mile[0];
  check("a real member's case study there keeps its words and loses the link", s.evidence!.mem_mile.length === 1 && !mileCase.companyId && !mileCase.seatId && mileCase.title === "Pipeline doubled in two quarters" && mileCase.usedIn.length === 0);

  console.log("\nThe conversations");
  const ids = (s.conversations ?? []).map((c) => c.id).sort();
  check("every conversation about a test company is gone whole (two members', a team's thread, the seed company's), with its report", !ids.includes("k_about_nw") && !ids.includes("k_team") && !ids.includes("k_about_harbor") && JSON.stringify(s.messageReports!.map((r) => r.id)) === '["r2"]');
  const mentions = s.conversations!.find((c) => c.id === "k_mentions");
  check("Mile's conversation that only mentions them is untouched", JSON.stringify(mentions) === JSON.stringify(state.conversations[2]));
  check("two real members' conversation about a real company is untouched", JSON.stringify(s.conversations!.find((c) => c.id === "k_real")) === JSON.stringify(state.conversations[3]));
  const both = s.conversations!.find((c) => c.id === "k_tt_both");
  check("the test member's messages are gone: a thread of theirs alone goes, a real member's own message stays", !ids.includes("k_tt_only") && both?.messages.length === 1 && both.messages[0].by === "mem_ana");

  console.log("\nThe members");
  check("the flagged test member and the member who joined as Test T are gone, account and all", !s.members.some((m) => m.id === "mem_tt" || m.id === "mem_flag") && !s.profiles.mem_tt && !s.profiles.mem_flag && !s.pipeline!.mem_tt && !s.follows.mem_tt && !s.ledger.some((l) => l.memberId === "mem_tt") && !dump.includes("test.invalid") && !s.closures?.mem_tt);
  check("what the test member added at a real company came off the table", s.values["c_acme.about"]?.status === "removed");
  check("the seed member who shows as Test T. is deleted: signed out, off every list, profile gone", !!s.closures?.mem_seedtest?.purgedAt && !s.profiles.mem_seedtest && (await t.memberForToken("tok-mem_seedtest")) === null && !T.memberIndex(await t.loadSeed(), s).byId.has("mem_seedtest"));
  check("an admin whose name reads as a test one is never removed", (await t.memberForToken("tok-mem_admin2"))?.id === "mem_admin2" && !!s.profiles.mem_admin2 && !s.closures?.mem_admin2);
  check("Tess, Mile, Ana, Theo and the admin are as they were", ["mem_tess", "mem_mile", "mem_ana", "mem_theo", "mem_admin"].every((id) => JSON.stringify(s.profiles[id]) === JSON.stringify((state.profiles as Record<string, unknown>)[id])) && (await t.memberForToken("tok-mem_tess"))?.name === "Tess Tran" && (await t.memberForToken("tok-mem_mile"))?.name === "Mile Marsh");
  check("an account that reads as a test one but is not on the list stays", s.members.some((m) => m.id === "mem_qa") && !!s.profiles.mem_qa);

  console.log("\nThe case and the contracts");
  check("the gibberish drafts are gone (one saved as ready that shows as a Draft too); a Ready case on the list and the other Ready case stay", JSON.stringify(s.evidence!.mem_admin.map((c) => `${c.id}:${c.status}`)) === '["ev_readyonlist1:ready","ev_readyother12:ready"]');
  check("the contract and the proposal sent to the test signer are gone, files too", !s.documents!.some((d) => d.id === "dc_testsigner01") && !s.proposals!.some((p) => p.id === "pr_testsigner") && !s.close!.items.dc_testsigner01 && !existsSync(path.join(dir, "documents", "dc_testsigner01")));
  check("a contract with a normal signer, one with a near-miss name, and a real proposal stay, files too", JSON.stringify(s.documents!.map((d) => d.id)) === '["dc_normal000001","dc_nearmiss0001"]' && JSON.stringify(s.documents![0]) === JSON.stringify(state.documents[1]) && JSON.stringify(s.proposals!.map((p) => p.id)) === '["pr_acme"]' && existsSync(path.join(dir, "documents", "dc_normal000001", "original.pdf")) && !!s.close!.items.pr_acme && s.close!.inbox.mem_ana.length === 1);

  console.log("\nThe look-alikes, and what a member sees now");
  const seedNow = await t.loadSeed();
  const g = T.graph(seedNow, s);
  check("Contest Labs and Acme are on file as before; the two test companies are not", g.companies.has("c_contest") && g.companies.has("c_acme") && !g.companies.has(NW) && !g.companies.has("c_harbor"));
  const views = { mile: JSON.stringify(await t.buildView("tok-mem_mile")), ana: JSON.stringify(await t.buildView("tok-mem_ana")), tess: JSON.stringify(await t.buildView("tok-mem_tess")) };
  // Mile's own case study names its client in Mile's own words, and Mile's ideal client says where it learned from: theirs alone, and kept (a case is never removed for its client).
  const mileTable = views.mile.replace(/"learned":\{.*?\},"dropped"/, "");
  check("Mile's own case study still names its client to Mile alone (the ideal client's learned-from line)", views.mile !== mileTable && !views.ana.includes("Northwind") && !views.tess.includes("Northwind"));
  check("no real member's table names a test company the cleanup removed; Contest Labs still shows", [mileTable, views.ana, views.tess].every((v) => !v.includes("Northwind") && !v.includes("Harborline")) && views.mile.includes("Contest Labs"), Object.entries({ ...views, mile: mileTable }).filter(([, v]) => /Northwind|Harborline/.test(v)).map(([k]) => k));
  const msgs = await (await import("../lib/messages")).listConversations("tok-mem_mile");
  check("Mile's Messages: the one conversation about Acme is all that is left", (msgs?.conversations.length ?? 0) === 1, msgs?.conversations.length);
  check("the state on the disk is the state served (the cleanup went through a save)", JSON.stringify(onDisk().flags.testCleanup) === JSON.stringify(s.flags.testCleanup) && !onDisk().companies.some((c: { id: string }) => c.id === NW) && t.isCommittedState(s));

  console.log("\nGoing forward (DATA-5): a test company is shown to no real member");
  check("held only by an account that reads as a test one: out of every list", !g.companies.has("c_quartz") && Object.values(views).every((v) => !v.includes("Quartz")));
  const mcp = await import("../lib/mcp/peers");
  const pv = JSON.stringify(await peers.peersView("tok-mem_mile"));
  const ph = JSON.stringify(await peers.peersHome("tok-mem_mile"));
  check("a real member's own seat at one keeps it on file, and Peers still never names it (companies you both know, working on)", g.companies.has("c_pine") && pv.includes("Theo") && !pv.includes("Pine Test") && !ph.includes("Pine Test"), pv.slice(0, 400));
  const listed = JSON.stringify(await mcp.listPeers({ member: (await t.memberForToken("tok-mem_mile"))!, origin: "https://post.example.com" }));
  check("the connector's list of peers names Theo and no test company", listed.includes("Theo") && !/Test Company/.test(listed), listed.slice(0, 400));

  console.log("\nOnce");
  logged.length = 0;
  const diskBefore = readFileSync(path.join(dir, "intel.json"), "utf8");
  const again = await run.runTestCleanup();
  const s2 = await t.loadState();
  check("a second run does nothing: the same mark, the same state, no new backup, nothing logged", JSON.stringify(again) === JSON.stringify(mark) && s2 === s && readFileSync(path.join(dir, "intel.json"), "utf8") === diskBefore && beforeFiles().length === 1 && !logged.length, logged);
  const planNow = core.planCleanup(seedNow, s2, core.cleanupTargets(), { pubId: T.pubId, isAdmin: t.isAdmin });
  check("nothing is left to remove: only the seed's own row for the seed company, which the table leaves out", !planNow.members.length && !planNow.cases.length && !planNow.documents.length && !planNow.proposals.length && JSON.stringify(planNow.companies) === JSON.stringify([{ id: "c_harbor", inSeed: true, byName: true }]), planNow);

  console.log("\nA run the server stopped part way carries on at the next start");
  const child = spawnSync("npx", ["tsx", new URL(import.meta.url).pathname], { cwd: ROOT, env: { ...process.env, RN_CLEANUP_RESUME: "1", RN_DATA_DIR: "", RN_INTEL_SEED: "" }, encoding: "utf8", timeout: 240_000 });
  const out = `${child.stdout ?? ""}${child.stderr ?? ""}`;
  const childLines = out.split("\n").filter((l) => /^(PASS|FAIL) resumed/.test(l));
  for (const l of childLines) console.log(l);
  check("the resumed run's own checks all pass", child.status === 0 && childLines.length === 4 && childLines.every((l) => l.startsWith("PASS")), out.slice(-600));

  console.log("\nNothing left the machine");
  check("nothing was sent anywhere", sent.length === 0, sent);

  console.log("\nThe words");
  const words = ["lib/testCleanup.ts", "lib/testCleanupCore.ts"].map((f) => readFileSync(path.join(ROOT, f), "utf8")).join("\n");
  check("no em dashes", !words.includes("—"));
}

main()
  .then(() => {
    console.log(`\n${passes} passed, ${failures} failed`);
    if (!failures) rmSync(dir, { recursive: true, force: true });
    process.exit(failures ? 1 : 0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
