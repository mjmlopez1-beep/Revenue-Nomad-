/**
 * Home's Late card (owner, Dec 16, 2026): every late row is answered right on the card.
 *
 *   - "Did they reply?" rows: They replied (the deal moves to Replied, its next move worked out again), Not yet (the
 *     follow-up moves SNOOZE_FOLLOW_UP_DAYS out, the deal stays as it is) and Hide this.
 *   - Other late rows: Done (the move it names, done) and Hide this.
 *   - Hide this, and Clear all on the card, are kept on the server per member, deal and move (pipeline.hideLate): still
 *     hidden after a reload, back once the deal's next move changes, and Undo puts them back.
 *   - The connector's my_pipeline leaves a hidden reminder out too (its follow-ups due and the deal's follow_up_due).
 *   - The card (QA retest, Dec 17, 2026): first on Home, "Three follow-ups are overdue.", every late deal named with how late,
 *     most days late first ("and N more" past LATE_MOVES_MAX), each row opening its follow-up, Review all opening Pipeline
 *     filtered to Late. Its count is Pipeline's (one test for late, lateDeals), and "Nothing is due today" or "moves done"
 *     never stands above it or in its place. Checked on three made-up deals 14, 10 and 1 day late.
 *
 *   npx tsx scripts/test-late-card.mts      exits 1 on any failure
 *
 * In process, on a made-up seed in a temporary data dir, fetch replaced. Every person and company here is made up.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};

const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(NOW + ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-latecard-"));
const NAMES = ["Alderwick Tools", "Bramblecove Labs", "Corriedale Health", "Dunmore Freight", "Elmstead Software", "Foxbury Pay"];
const companies = NAMES.map((name, k) => ({ id: `c_${k}`, fields: { name, website: `${name.split(" ")[0].toLowerCase()}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } }));
const engagements = companies.map((c) => ({ id: `e_${c.id.slice(2)}`, companyId: c.id, verified: false, fields: { type: "Fractional", status: "Active", end: "Ongoing", start: "2025-01", source: "Member success story", role: "Fractional CRO", function: "Sales" } }));
const THREE = ["Glimmerfen Tools", "Hollowmere Labs", "Inkbarrow Giving"];
const companies3 = THREE.map((name, k) => ({ id: `c3_${k}`, fields: { name, website: `${name.split(" ")[0].toLowerCase()}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } }));
companies.push(...companies3);
const members = [
  { id: "mem_lat", name: "Lou Late", email: "lou.late@example.com", title: "Fractional VP Sales", token: "tok-lat-late" },
  { id: "mem_three", name: "Tess Three", email: "tess.three@example.com", title: "Fractional CMO", token: "tok-lat-three" },
];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies, engagements, contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: Object.fromEntries(companies.map((c) => [`${c.id}.identity`, ["mem_lat", "mem_three"]])),
    seen: { mem_lat: iso(-3_600_000), mem_three: iso(-3_600_000) },
    profiles: {
      mem_lat: { function: "Sales", onboarded: true, icp: { industries: [], employees: [], revenue: [], countries: [] } },
      mem_three: { function: "Marketing", onboarded: true, icp: { industries: [], employees: [], revenue: [], countries: [] } },
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 5).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_BILLING", "RN_GOOGLE", "RN_DIGEST", "RN_ADMIN_EMAILS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

async function main() {
  const T = await import("../lib/table");
  const P = await import("../lib/pipeline");
  const PA = await import("../lib/pipelineActions");
  const M = await import("../app/post/pipeline/model");
  const TOOLS = await import("../lib/mcp/tools");
  const HMM = await import("../app/post/ui3/homeMovesModel");
  const DM = await import("../lib/dealMoves");
  const TOK = "tok-lat-late";
  const pub = T.tableInternals.pubId;
  const today = P.dayOf(NOW);
  const act = (a: Record<string, unknown>) => PA.performPipeline(TOK, a as never);
  const refused = async (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message);
  // A fresh read every time: what a reload of Home gets.
  const view = async () => (await PA.pipelineViewFor(TOK))!;
  const late = async () => {
    const v = await view();
    return M.lateShown(v.entries, today);
  };
  const idOf = async (k: number) => (await view()).entries.find((e) => e.company === pub(`c_${k}`))!.id;
  const backdate = (k: number, days: number) =>
    T.tableInternals.mutate((s) => {
      const e = s.pipeline!.mem_lat.entries.find((x) => x.companyId === `c_${k}`)!;
      e.due = P.dayOf(NOW - days * DAY);
      e.lastOut = iso(-(days + 4) * DAY);
    });

  // Six deals: four at Sent (asked "Did they reply?", no Gmail here), one at Replied, one at Meeting. All late.
  for (let k = 0; k < 6; k++) await act({ type: "pipeline.sent", companyId: pub(`c_${k}`) });
  await act({ type: "pipeline.move", id: await idOf(4), stage: "replied" });
  await act({ type: "pipeline.move", id: await idOf(5), stage: "meeting" });
  for (let k = 0; k < 6; k++) await backdate(k, 3 + k);
  const L0 = await late();
  check("setup: six late deals, four asking Did they reply?", L0.length === 6 && L0.filter((r) => r.ask).length === 4, L0.map((r) => [r.stage, r.ask]));
  check("setup: an asked row's question reads No reply seen. Did they reply?", M.nextOf(L0.find((r) => r.ask)!, today).title === "No reply seen. Did they reply?");

  /* ---------- They replied ---------- */
  const a = await idOf(0);
  const m1 = await act({ type: "pipeline.move", id: a, stage: "replied" });
  const A = (await view()).entries.find((e) => e.id === a)!;
  check("They replied: the deal moves to Replied, its next move worked out again", A.stage === "replied" && M.nextOf(A, today).title.startsWith("Book a meeting"), { stage: A.stage, due: A.due, m1 });
  check("They replied: the row leaves Late", !(await late()).some((r) => r.id === a));

  /* ---------- Not yet ---------- */
  const b = await idOf(1);
  await act({ type: "pipeline.snooze", id: b });
  const B = (await view()).entries.find((e) => e.id === b)!;
  check(`Not yet: the follow-up moves ${P.SNOOZE_FOLLOW_UP_DAYS} days out and the deal stays at Sent`, B.stage === "sent" && B.due === P.addDays(today, P.SNOOZE_FOLLOW_UP_DAYS), { stage: B.stage, due: B.due });
  check("Not yet: the row leaves Late", !(await late()).some((r) => r.id === b));

  /* ---------- Hide this ---------- */
  const c = await idOf(2);
  const h = await act({ type: "pipeline.hideLate", ids: [c] });
  check("Hide this: said plainly", h.message === "Hidden until its next move changes.", h.message);
  check("Hide this: the row leaves Late, and the deal is unchanged", !(await late()).some((r) => r.id === c) && (await view()).entries.find((e) => e.id === c)!.stage === "sent");
  check("Hide this: still hidden after a reload (kept on the server, not in the browser)", (await view()).entries.find((e) => e.id === c)!.lateOff === true && !(await late()).some((r) => r.id === c));
  const kept = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")).pipeline?.mem_lat?.entries?.find((e: { id: string }) => e.id === c)?.lateOff;
  check("Hide this: kept per member, deal and move (stage and due day) on the server", kept === `sent|${P.dayOf(NOW - 5 * DAY)}`, kept);
  const due0 = await PA.dueFollowUpsFor("mem_lat", NOW, "merlin");
  check("Hide this: the follow-ups due leave it out (Home's Needs you today and the connector)", !due0.some((f) => f.entryId === c), due0.map((f) => f.entryId));
  const mp = (await TOOLS.myPipeline({ member: { token: TOK, id: "mem_lat" }, origin: "https://post.example.com" } as never)) as { entries: { entry_id: string; follow_up_due?: string }[]; follow_ups_due: { entry_id: string }[] };
  check("connector: my_pipeline leaves the hidden reminder out", !mp.follow_ups_due.some((f) => f.entry_id === c) && !mp.entries.find((e) => e.entry_id === c)?.follow_up_due, mp.entries.find((e) => e.entry_id === c));
  check("connector: a reminder not hidden is still there", mp.follow_ups_due.some((f) => f.entry_id === (L0.find((r) => r.id !== a && r.id !== b && r.id !== c)?.id ?? "")));
  await backdate(2, 9);
  check("Hide this: a new next move (another due day) shows again", (await late()).some((r) => r.id === c));

  /* ---------- Done (rows that aren't a reply question) ---------- */
  const d = await idOf(4);
  const dn = await act({ type: "pipeline.done", id: d });
  const D = (await view()).entries.find((e) => e.id === d)!;
  check("Done: Book a meeting, done, moves the deal to Meeting", D.stage === "meeting" && dn.message === "Moved to Meeting.", { stage: D.stage, msg: dn.message });
  check("Done: the row leaves Late", !(await late()).some((r) => r.id === d));
  const e5 = await idOf(5);
  await act({ type: "pipeline.done", id: e5 });
  check("Done: Send the proposal, done, moves the deal to Proposal", (await view()).entries.find((e) => e.id === e5)!.stage === "proposal");
  await act({ type: "pipeline.close", id: e5, stage: "lost" });
  check("Done: a closed deal has no move to mark done", (await refused(act({ type: "pipeline.done", id: e5 }))) === "That deal has no move to mark done.");

  /* ---------- Clear all, and Undo ---------- */
  const shown = (await late()).slice(0, 3).map((r) => r.id);
  check("Clear all: rows to clear", shown.length >= 2, shown);
  const ca = await act({ type: "pipeline.hideLate", ids: shown });
  check("Clear all: Late moves hidden.", ca.message === "Late moves hidden.", ca.message);
  check("Clear all: every row shown leaves the card, after a reload too", !(await late()).some((r) => shown.includes(r.id)));
  const un = await act({ type: "pipeline.hideLate", ids: shown, undo: true });
  check("Undo: they come back", un.message === "They're back." && (await late()).filter((r) => shown.includes(r.id)).length === shown.length, un.message);
  check("Hide this: refused for a deal that isn't the member's", (await refused(act({ type: "pipeline.hideLate", ids: ["pl_not_mine"] }))) !== null);

  /* ---------- the card ---------- */
  const src = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
  const HM = src("app/post/ui3/HomeMoves.tsx");
  const card = HM.slice(HM.indexOf("export function LateMoves"), HM.indexOf("/* ---------- Free's day"));
  check("card: They replied, Not yet and Hide this on a reply question; Done and Hide this otherwise", />\s*They replied\s*</.test(card) && />\s*Not yet\s*</.test(card) && />\s*Hide this\s*</.test(card) && />\s*Done\s*</.test(card));
  check("card: the buttons call the server (pipeline.move replied, pipeline.snooze, pipeline.hideLate, pipeline.done)", /type: "pipeline\.move", id: r\.id, stage: "replied"/.test(card) && /type: "pipeline\.snooze"/.test(card) && /type: "pipeline\.hideLate", ids: \[r\.id\]/.test(card) && /type: "pipeline\.done"/.test(card));
  check("card: a row's company opens that deal's follow-up (the drafted note, else the deal on Pipeline); no Open the deal link", /data-late-open=\{r\.id\}/.test(card) && /onClick=\{\(\) => followUp\(r\)\}/.test(card) && /FollowUpSheet/.test(card) && /setDealFocus\(r\.id\)/.test(card) && !/Open the deal/.test(card));
  check("card: Clear all in the footer hides every late row, with Undo", /hl-foot/.test(card) && /Clear all/.test(card) && /ids: late\.map/.test(card) && /label: "Undo"/.test(card) && /undo: true/.test(card));
  check("card: Review all opens Pipeline filtered to Late", /setPipelineFilter\("late"\), c\.openPage\("pipeline"\)/.test(card) && /lateReviewLabel\(all\)/.test(card));
  check("card: the headline counts every late deal, the hidden ones too (Pipeline's count), and those read and N more", /lateHeadline\(all\)/.test(card) && /data-late-count=\{all\}/.test(card) && /const more = all - shown\.length/.test(card));
  check("card: Home counts with the one test for late and leaves hidden rows out of its rows only", /const entries = pipe \? pipe\.entries\.filter\(\(r\) => r\.id !== lead\.deal\) : \[\];/.test(src("app/post/ui3/Home.tsx")) && /lateDeals\(entries, localToday\)/.test(src("app/post/ui3/Home.tsx")) && /lateShown\(entries, localToday\)/.test(src("app/post/ui3/Home.tsx")) && !/lateOff/.test(src("app/post/pipeline/model.ts").slice(src("app/post/pipeline/model.ts").indexOf("export function isLate"), src("app/post/pipeline/model.ts").indexOf("export function lateDeals"))));
  const css = src("app/post/ui3/pages.css");
  check("card: the standard card's padding and headline (24px, 18px 16px on a phone, 20px headline)", /\.u3p \.h-late \{ padding: 24px; \}/.test(css) && /\.u3p \.h-late \{ padding: 18px 16px; \}/.test(css) && /\.u3p \.h-late h2 \{[^}]*font-size: var\(--m-fs-20\)/.test(css));
  check("card: every button is 1 to 4 words", ["They replied", "Not yet", "Hide this", "Done", "Clear all", HMM.lateReviewLabel(1), HMM.lateReviewLabel(3), HMM.lateReviewLabel(12)].every((w) => w.split(" ").length >= 1 && w.split(" ").length <= 4));

  /* ---------- three late deals on Home (QA retest, Dec 17, 2026) ---------- */
  const TOK3 = "tok-lat-three";
  const act3 = (a: Record<string, unknown>) => PA.performPipeline(TOK3, a as never);
  const view3 = async () => (await PA.pipelineViewFor(TOK3))!;
  for (let k = 0; k < 3; k++) await act3({ type: "pipeline.sent", companyId: pub(`c3_${k}`) });
  const LATE3 = [14, 10, 1];
  await T.tableInternals.mutate((s) => {
    for (let k = 0; k < 3; k++) {
      const e = s.pipeline!.mem_three.entries.find((x) => x.companyId === `c3_${k}`)!;
      e.due = P.dayOf(NOW - LATE3[k] * DAY);
      e.lastOut = iso(-(LATE3[k] + 4) * DAY);
    }
  });
  // Shuffle the board's order, so "most days late first" is the card's doing, not the setup's.
  await T.tableInternals.mutate((s) => void s.pipeline!.mem_three.entries.reverse());
  const v3 = await view3();
  const home3 = M.lateDeals(v3.entries, today);
  const pipeLate = M.dueCounts(v3.entries, today).late;
  const pipeFilter = v3.entries.filter((r) => M.passes("late", r, today)).length;
  check("three late: Home lists all three", home3.length === 3, home3.map((r) => r.name));
  check("three late: Home's count equals Pipeline's (its summary and its Overdue filter)", home3.length === pipeLate && pipeLate === pipeFilter && M.dueSummaryWords(M.dueCounts(v3.entries, today)) === "3 next moves are overdue.", { home: home3.length, pipeLate, pipeFilter });
  check("three late: named most days late first, with how late", home3.map((r) => `${r.name} · ${HMM.lateDays(M.nextOf(r, today).late)}`).join(" | ") === "Glimmerfen Tools · 14 days overdue | Hollowmere Labs · 10 days overdue | Inkbarrow Giving · 1 day overdue", home3.map((r) => [r.name, M.nextOf(r, today).late]));
  check("three late: the headline and the button", HMM.lateHeadline(3) === "Three follow-ups are overdue." && HMM.lateReviewLabel(3) === "Review all three" && HMM.lateHeadline(1) === "One follow-up is overdue.", [HMM.lateHeadline(3), HMM.lateReviewLabel(3)]);
  const rows3 = HMM.lateRows(home3, DM.LATE_MOVES_MAX);
  check("three late: every one shown, no and N more", rows3.shown.length === 3 && rows3.more === 0);
  const rows8 = HMM.lateRows([...Array(8).keys()], DM.LATE_MOVES_MAX);
  check(`past ${DM.LATE_MOVES_MAX}: the top ones, then and N more`, DM.LATE_MOVES_MAX === 5 && rows8.shown.join(",") === "0,1,2,3,4" && rows8.more === 3 && /and \{more\} more/.test(card));
  check("three late: a hidden one leaves Home's rows only; every late count still equals the cards that say late", await (async () => {
    await act3({ type: "pipeline.hideLate", ids: [home3[2].id] });
    const v = await view3();
    const cards = v.entries.filter((r) => M.nextOf(r, today).late > 0).length;
    const ok = M.lateShown(v.entries, today).length === 2 && M.lateDeals(v.entries, today).length === 3 && M.dueCounts(v.entries, today).late === 3 && cards === 3 && v.entries.filter((r) => M.passes("late", r, today)).length === 3;
    await act3({ type: "pipeline.hideLate", ids: [home3[2].id], undo: true });
    return ok && M.lateDeals((await view3()).entries, today).length === 3;
  })());

  /* ---------- Home never says nothing is due above or instead of late work ---------- */
  const H = src("app/post/ui3/Home.tsx");
  // Positions in the page Home draws (from its PageShell on), not in the props set up above it.
  const at = (needle: string) => H.indexOf(needle, H.indexOf("<PageShell"));
  const lateAt = at("<LateMoves late={late}");
  // Changed (the daily loop, owner Dec 21, 2026): the Late card leads Home while the path does; in the loop, late deals lead Follow up (scripts/test-home-loop.mts).
  check("Home: the Late card is drawn first, above every other card", lateAt > 0 && ["<DealMoves", "<JourneyPanel"].every((n) => at(n) > lateAt), ["<DealMoves", "<JourneyPanel"].map((n) => [n, at(n), lateAt]));
  check("Home: with nothing due and nothing late, Follow up is not drawn (no \"Nothing is due today.\" card)", !/Nothing is due today/.test(H + src("app/post/ui3/HomeLoop.tsx")) && /nums\[1\] \? <Follow/.test(src("app/post/ui3/HomeLoop.tsx")));
  check("Home: a late deal is never dropped for another card (no company filter on late)", !/dealCos\.has\(r\.company\)/.test(H) && /useDealMoves\(pipe\)\.filter\(\(d\) => !lateIds\.has\(d\.id\)\)/.test(H));
  check('Home: no "today\'s moves done" anywhere', !/today(?:&apos;|')s moves done|prospecting moves are done/.test(HM + H + src("app/post/ui3/HomeLoop.tsx") + src("lib/dayTypes.ts")));
  const PP = src("app/post/ui3/work/pipeline/PipelinePage.tsx");
  check("Pipeline: opens on the Late filter Home asked for", /usePlace<FilterKey>\("pipeline\.filter", \(\) => \(\(k\) => \(k && k !== "intros" \? k : "all"\)\)\(peekPipelineFilter\(\)\), \{ home: "all"/.test(PP) && M.FILTERS.some((f) => f.key === "late"));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
