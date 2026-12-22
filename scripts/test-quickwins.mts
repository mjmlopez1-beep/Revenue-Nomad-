/**
 * The production audit's fixes (2026-12-07), checked one by one. Made-up data only, in a temporary
 * data dir for the Messages check.
 *
 *  - Test records never reach a real member: names ("Northwind Test Company"), test accounts and
 *    test-only messages are left out of Messages and its unread badge (lib/testRecords.ts).
 *  - A case study of keyboard mash is a Draft and is never offered (lib/evidence/quality.ts).
 *  - A proposal's "Prepared by" uses the member's own title, never a seat's (lib/memberName.ts ownTitle).
 *  - A proposal reads Signed once an agreement for the same deal is signed (lib/proposals/store.ts).
 *  - Fractionals cards count each person's own seats, and hide the line with none (app/post/fractionalsModel.ts).
 *  - A set ideal client is never offered again (lib/table.ts icpIsSet).
 *  - Workflow templates are listed once by name (app/post/ui3/work/workflows/plan.ts).
 *  - Getting started: Next is the first step not done, and the list folds at 6 of 7 (app/post/journey.ts).
 *  - Numbers over 999 carry commas (lib/withCommas.ts).
 *  - Fundraising, investor relations, billing and recruiting are never Sales (lib/tableFields.ts functionOf).
 *  - People's Tools panel starts closed, Rate benchmarks' kind toggle is a pressed-button group.
 *
 *   npx tsx scripts/test-quickwins.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A temporary data dir with made-up members, set before any lib module loads.
const dir = mkdtempSync(path.join(tmpdir(), "rn-quickwins-"));
const seed = {
  builtAt: new Date(Date.now() - 30 * 86_400_000).toISOString(),
  members: [
    { id: "mem_jordan", name: "Jordan Avery", email: "jordan@averyadvisory.co", title: "Fractional VP Sales", token: "tok-jordan-0001" },
    { id: "mem_rita", name: "Rita Okafor", email: "rita@okaforgrowth.co", title: "Fractional CRO", token: "tok-rita-0001" },
    { id: "mem_miles", name: "Miles Carter", email: "miles@cartermarketing.co", title: "Fractional CMO", token: "tok-miles-0001" },
  ],
  companies: [
    { id: "c_north", fields: { name: "Northwind Clinics", website: "northwind.example", industry: "Health Care" } },
    { id: "c_ntest", fields: { name: "Northwind Test Company", industry: "SaaS" } },
  ],
  engagements: [
    { id: "e_north_rita", companyId: "c_north", fields: { source: "Published engagement", operator: "Rita Okafor", role: "Fractional CRO", function: "Sales", start: "2025-01", status: "Active" } },
    { id: "e_ntest_miles", companyId: "c_ntest", fields: { source: "Published engagement", operator: "Miles Carter", role: "Fractional CMO", function: "Marketing", start: "2025-01", status: "Active" } },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const now = new Date().toISOString();
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_north.identity": ["mem_jordan"], "c_ntest.identity": ["mem_jordan"] },
    seen: { mem_jordan: now, mem_rita: now, mem_miles: now },
    profiles: { mem_jordan: { icp: { industries: ["Health Care"] } } },
    conversations: [
      { id: "cv_real", a: "mem_jordan", b: "mem_rita", about: { companyId: "c_north", engagementId: "e_north_rita" }, messages: [{ id: "m1", by: "mem_rita", at: ago(30), text: "Happy to introduce you at Northwind Clinics." }], readAt: {}, status: "open", createdAt: ago(60) },
      { id: "cv_testco", a: "mem_jordan", b: "mem_miles", about: { companyId: "c_ntest", engagementId: "e_ntest_miles" }, messages: [{ id: "m2", by: "mem_miles", at: ago(20), text: "Glad to help with the intro there." }], readAt: {}, status: "open", createdAt: ago(20) },
      { id: "cv_testmsg", a: "mem_miles", b: "mem_jordan", kind: "partners", about: { companyId: "", engagementId: "" }, messages: [{ id: "m3", by: "mem_miles", at: ago(10), text: "Hi Jordan, this is a test" }], readAt: {}, status: "open", createdAt: ago(10) },
    ],
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1" });
for (const k of ["RN_EMAIL_API_URL", "RESEND_API_KEY", "RN_DIGEST", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_BILLING"]) delete process.env[k];

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (got ${JSON.stringify(detail)})`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (f: string) => readFileSync(path.join(root, f), "utf8");

/* ---------- 1. test records ---------- */
{
  const { isPlaceholderCompany, isTestRecordName } = await import("../lib/scan/clean");
  const { isTestConversation, isTestMessage } = await import("../lib/testRecords");
  for (const n of ["Northwind Test Company", "Harborline Test Company", "Bluefield Dummy Client", "Granite Labs (test)"])
    check(`a test record is a placeholder: ${n}`, isTestRecordName(n) && isPlaceholderCompany(n));
  for (const n of ["Test Kitchen", "Northwind Clinics", "QA Wolf"]) check(`a real name is not a test record: ${n}`, !isTestRecordName(n));
  for (const t of ["test", "Testing 123", "Hi Miles, this is a test", "Hey Miles! Just testing", "hi miles test message"]) check(`a test message: "${t}"`, isTestMessage(t));
  for (const t of ["Hi Miles, would you introduce me at Northwind?", "Testing the market for a CRO this spring, can we talk?", "Hi Miles"]) check(`a real message: "${t}"`, !isTestMessage(t));
  const base = { viewerIsTest: false, otherIsTest: false, other: { name: "Rita Okafor", email: "rita@okaforgrowth.co" }, companyName: "Northwind Clinics", messages: [{ text: "Hi Rita, would you introduce me?" }] };
  check("a real conversation shows", !isTestConversation(base));
  check("one about a test company is left out", isTestConversation({ ...base, companyName: "Northwind Test Company" }));
  check("one with a test member is left out", isTestConversation({ ...base, otherIsTest: true }));
  check("one with an account named Test is left out", isTestConversation({ ...base, other: { name: "Test Member 3" } }));
  check("one of test messages only is left out", isTestConversation({ ...base, messages: [{ text: "Hi Miles, this is a test" }, { text: "testing" }] }));
  check("a test member still sees its own", !isTestConversation({ ...base, viewerIsTest: true, companyName: "Northwind Test Company" }));
}

/* ---------- 2. case studies ---------- */
{
  const { readsAsWords, caseReady, shownStatus } = await import("../lib/evidence/quality");
  check("keyboard mash is not words", !readsAsWords("dgfsg in cfgds"));
  check("asdf runs are not words", !readsAsWords("asdf asdf qwer zxcv sdfg"));
  check("a short phrase is not enough", !readsAsWords("Grew sales"));
  check("a sentence is words", readsAsWords("Pipeline had stalled at two new logos a quarter."));
  const mash = { status: "ready", answers: { problem: "dgfsg in cfgds", did: "sdfsdf" } };
  const real = { status: "ready", answers: { problem: "Pipeline had stalled at two new logos a quarter.", did: "Rebuilt the outbound motion and hired two sellers." } };
  eq("a stored Ready case of mash shows Draft", shownStatus(mash), "draft");
  check("  and is never offered", !caseReady(mash));
  eq("a real Ready case shows Ready", shownStatus(real), "ready");
  eq("a draft with real words stays a draft", shownStatus({ ...real, status: "draft" }), "draft");
  eq("a case the member wrote in their own words is Ready", shownStatus({ status: "ready", answers: { problem: "", did: "" }, text: "The founder was the only person selling, so I built the team.", textBy: "member" }), "ready");
  eq("  but a template's text over mash is not", shownStatus({ ...mash, text: "A past client had dgfsg in cfgds, and the work was sdfsdf.", textBy: "template" }), "draft");
}

/* ---------- 3 and 4. proposals ---------- */
{
  const { ownTitle } = await import("../lib/memberName");
  eq("the member's own title", ownTitle({ title: "Fractional CRO" }), "Fractional CRO");
  eq("a short headline when no title", ownTitle({ headline: "Fractional VP Sales for B2B SaaS" }), "Fractional VP Sales for B2B SaaS");
  eq("a headline that is a sentence is no title", ownTitle({ headline: "I help founders build their first sales team." }), "");
  eq("none: empty", ownTitle({}), "");
  eq("the placeholder Member is no title", ownTitle({ title: "Member" }), "");
  const { fill } = await import("../lib/proposals/library");
  eq("Prepared by with a title", fill("Prepared by {{provider.name}}, {{provider.title}}", { "provider.name": "Ana Reyes", "provider.title": "Fractional CRO" }), "Prepared by Ana Reyes, Fractional CRO");
  eq("Prepared by with no title reads as the name alone", fill("Prepared by {{provider.name}}, {{provider.title}}", { "provider.name": "Ana Reyes", "provider.title": "" }), "Prepared by Ana Reyes");

  const { agreementSignedAt } = await import("../lib/proposals/store");
  const p = { memberId: "mem_ana", companyId: "c_cedar", companyName: "Cedar and Pine", createdAt: "2026-11-01T10:00:00.000Z" };
  const doc = (o: Record<string, unknown> = {}) => ({ id: "d1", memberId: "mem_ana", companyId: "c_cedar", companyName: "Cedar and Pine", sentAt: "2026-11-03T10:00:00.000Z", signers: [{ signed: { at: "2026-11-05T10:00:00.000Z" } }], ...o });
  const S = (docs: unknown[]) => ({ documents: docs }) as never;
  eq("a signed agreement for the same company signs the proposal", agreementSignedAt(S([doc()]), p), "2026-11-05T10:00:00.000Z");
  eq("  matched by company name too", agreementSignedAt(S([doc({ companyId: undefined, companyName: "cedar and pine" })]), p), "2026-11-05T10:00:00.000Z");
  eq("one not signed by everyone does not", agreementSignedAt(S([doc({ signers: [{ signed: { at: "2026-11-05T10:00:00.000Z" } }, {}] })]), p), null);
  eq("a voided one does not", agreementSignedAt(S([doc({ voided: { at: "2026-11-06T10:00:00.000Z" } })]), p), null);
  eq("another company's does not", agreementSignedAt(S([doc({ companyId: "c_other", companyName: "Other Co" })]), p), null);
  eq("another member's does not", agreementSignedAt(S([doc({ memberId: "mem_rita" })]), p), null);
  eq("an old deal's does not", agreementSignedAt(S([doc({ signers: [{ signed: { at: "2025-01-05T10:00:00.000Z" } }] })]), p), null);
}

/* ---------- 5. fractionals ---------- */
{
  const { seatsLine, seatCounts } = await import("../app/post/fractionalsModel");
  eq("no seats: no line", seatsLine({ seats: [] }), null);
  eq("one seat, going", seatsLine({ seats: [{ now: true }] }), "1 seat on file · 1 now");
  eq("three seats, one going", seatsLine({ seats: [{ now: true }, { now: false }, { now: false }] }), "3 seats on file · 1 now");
  eq("none going: no now", seatsLine({ seats: [{ now: false }, { now: false }] }), "2 seats on file");
  eq("counts from the seats", seatCounts([{ now: true }, { now: false }]), { now: 1, past: 1 });
}

/* ---------- 7. quick wins ---------- */
{
  const { uniqueByName, madeFrom } = await import("../app/post/ui3/work/workflows/plan");
  const tpls = [{ id: "a", name: "Be first in the door" }, { id: "b", name: "Warm intro" }, { id: "c", name: "Be first in the door " }, { id: "d", name: "BE FIRST IN THE DOOR" }];
  eq("templates listed once by name", uniqueByName(tpls, (t) => t.name).map((t) => t.id), ["a", "b"]);
  eq("an existing workflow with the name is found", madeFrom([{ id: "w1", name: "Be first in the door" }], "be first in the door")?.id, "w1");

  const { journeySteps, journeyFolded } = await import("../app/post/journey");
  const me = (started: Record<string, boolean>) => ({ started: { note: false, network: false, ...started }, added: 0, invited: 0 }) as never;
  const j1 = journeySteps(me({ pipeline: true }), new Set(), {}, Date.parse("2026-12-07T00:00:00Z"));
  // Changed (owner's experience audit, Dec 21, 2026): with a target in the pipeline, the next step is that company.
  const j0 = journeySteps(me({}), new Set(), {}, Date.parse("2026-12-07T00:00:00Z"));
  check("Next is the first step not done; with a target, writing to that company", !!j0.next && j0.next.key === j0.steps.find((x) => !x.done)?.key && j1.next?.key === "draft", [j0.next?.key, j1.next?.key]);
  check("  and it is not a done one", !!j1.next && !j1.next.done);
  eq("the list does not fold early", journeyFolded(j1), false);
  eq("it folds with all but one done", journeyFolded({ done: 6, of: 7, next: { key: "x" } as never }), true);
  eq("nothing to fold when all are done", journeyFolded({ done: 7, of: 7, next: null }), false);
  const frame = src("app/post/ui3/Frame.tsx");
  check("the one-line step shows on Home only", /p\.page === "home" && <StripInPage \/>/.test(frame));
  const journey = src("app/post/ui3/Journey.tsx");
  check("  and can be closed", /data-journey-close/.test(journey) && /aria-label="Close this step for now"/.test(journey));

  const { withCommas } = await import("../lib/withCommas");
  eq("commas over 999", withCommas(1234567), "1,234,567");
  eq("none under 1,000", withCommas(999), "999");
  eq("text passes through", withCommas("12 of them"), "12 of them");

  const people = src("app/post/people/People.tsx");
  check("People's Tools panel starts closed", /useState<Side>\(.*\? "step" : "none"\)/.test(people) && !/useState<Side>\(.*"tools"\)/.test(people));
  const rates = src("app/post/rates/RatesPage.tsx");
  check("Rate benchmarks' Per hour toggle is a pressed-button group", /aria-pressed=\{kind === k\}/.test(rates));
  const trading = src("app/post/TradingPost.tsx");
  check("search results and the box clear when leaving them", /if \(!results \|\| onScreen === "table"\) return;\s*setResults\(false\);\s*setQuery\(""\);/.test(trading));
}

/* ---------- 8. function classifier ---------- */
{
  const { functionOf } = await import("../lib/tableFields");
  for (const [t, fn] of [
    ["Fractional Head of Fundraising", "Finance"],
    ["VP Investor Relations", "Finance"],
    ["Billing Account Manager", "Finance"],
    ["Revenue Cycle Director", "Finance"],
    ["Fractional Sales Recruiter", "People"],
    ["Fractional VP Sales", "Sales"],
    ["Fractional CRO", "Sales"],
    ["SEO Specialist", "Marketing"],
    ["Content Marketing Lead", "Marketing"],
    ["Growth Marketing Manager", "Marketing"],
  ] as const)
    eq(`${t} reads as ${fn}`, functionOf(t), fn);
}

/* ---------- Messages and the ideal client, end to end ---------- */
try {
  const { listConversations, unreadFor } = await import("../lib/messages");
  const list = await listConversations("tok-jordan-0001");
  eq("Messages shows the real conversation only", list?.conversations.map((c) => c.id), ["cv_real"]);
  eq("  and the badge counts only it", list?.unread, 1);
  eq("  the unread count agrees", await unreadFor("tok-jordan-0001"), 1);

  const { icpIsSet } = await import("../lib/table");
  check("a set ideal client counts as set", icpIsSet({ industries: ["Health Care"] } as never));
  check("an empty one does not", !icpIsSet({ industries: [], functions: [" "] } as never) && !icpIsSet(null));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
