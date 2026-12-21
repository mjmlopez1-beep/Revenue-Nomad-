/**
 * Phase 0, Trust (owner, Dec 15, 2026: "Automate it, or don't ask for it"). What Merlin says must be true, and what it
 * asks for must be something it can't fill in itself.
 *
 *   npx tsx scripts/test-trust.mts      exits 1 on any failure
 *
 *   0.1  Every member gets a first note: the outreach ladder drafts at every rung (the engine's own checks are in
 *        scripts/test-outreach-story.mts); here, through the app's drafter, and the note's sheet offers "Add a past
 *        seat" inline, never a Coming soon page.
 *   0.2  Home says "Your note is drafted" and "Review your note" only when the drafter returns a body for that company
 *        and person (homeMovesModel noteState); a gate shows its one fix instead.
 *   0.3  Home never suggests a move at a deal marked Lost or Not now (whatever its age) or a lead passed to a peer;
 *        late next moves on deals rank above the day's first move; Pipeline's late strip sorts by days late, then value.
 *   0.7  No revenue figure on Home; Pipeline's money totals count only engagements still going (Won terms' start plus
 *        months), never ended ones; no new ask for revenue.
 *
 * Pure: no server, no seed, no network. Every person and company is made up.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { PipelineEntry, PipelineLog, PipelineRec, WonTerms } from "../lib/pipeline";
import type { NoteFacts } from "../lib/moveNote";
import type { StoryCompany } from "../lib/outreachStory";

const ROOT = path.join(import.meta.dirname, "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail, null, 1).slice(0, 1200));
  }
};

const P = await import("../lib/pipeline");
const R = await import("../lib/results");
const MN = await import("../lib/moveNote");
const HM = await import("../app/post/ui3/homeMovesModel");
const PM = await import("../app/post/pipeline/model");
const MO = await import("../app/post/ui3/work/pipeline/money");
const DM = await import("../lib/dealMoves");

const NOW = Date.parse("2026-12-15T12:00:00Z");
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

/* ---------- 0.1 and 0.2: a note for everyone, and Home says drafted only when it is ---------- */

{
  const base: StoryCompany = { name: "Larkfield Robotics", locked: false, industry: "SaaS", size: "51-200", revenue: null, region: null, triggers: [], shape: null };
  const facts = (company: StoryCompany, proof: NoteFacts["story"] extends infer S ? (S extends { proof: infer Q } ? Q : never) : never = null): NoteFacts => ({
    kind: "buyer",
    company: company.name ?? "a company",
    to: { name: "Riley Chen", email: null, from: null },
    since: null,
    saw: null,
    me: { first: "Jordan", name: "Jordan Vale", as: "a fractional VP Sales", fn: "Sales", clients: null },
    seat: null,
    role: null,
    link: null,
    story: { company, proof, tie: null },
  });
  const me = { voice: undefined } as never;
  // Nothing on file but the company and the member's function: rung 4, still a note.
  const plain = MN.draftNote(facts(base), null);
  check("0.1 nothing to lead with: still a short note, never refused", !plain.gate && !!plain.body && plain.rung === 4, plain);
  check("0.1 that note offers Add a past seat inline, as an improvement", plain.improve?.length === 1 && plain.improve[0].key === "seat" && plain.improve[0].label === "Add a past seat", plain.improve);
  check("0.1 no em dash, no Merlin, no we in the note", !/[—–]/.test(plain.body) && !/merlin/i.test(plain.body) && !/\b(we|our|us)\b/i.test(plain.body), plain.body);
  const matched = MN.draftNote(facts({ ...base, triggers: [{ id: "t:role:e1", kind: "role", fn: "Sales", title: "VP Sales", day: "2026-11-20", from_label: "An open role", field: "seat:e1" }] }, { cases: [], seats: [{ fn: "Sales", industry: "SaaS", size: "51-200", revenue: null }] }), null);
  check("0.1 a matching past seat and a role: rung 1, nothing to improve", !matched.gate && matched.rung === 1 && (matched.improve ?? []).length === 0, matched);
  const locked = MN.draftNote(facts({ ...base, name: null, locked: true }), null);
  check("0.1 only a locked company is gated, with its one fix", !!locked.gate && !locked.body && locked.gate.fixes.length === 1 && locked.gate.fixes[0].key === "unlock", locked.gate);

  // Home's words follow the drafter (audit a2, b2).
  check("0.2 noteState: drafted only when the drafter returns a body", HM.noteState(facts(base), me).drafted && !HM.noteState(facts(base), me).fix);
  const ls = HM.noteState(facts({ ...base, name: null, locked: true }), me);
  check("0.2 noteState: a gate is not drafted, and carries its one fix", !ls.drafted && ls.fix?.key === "unlock", ls);
  check("0.2 noteState: no facts, nothing drafted and no fix", !HM.noteState(null, me).drafted && HM.noteState(null, me).fix === null);
  const HMs = src("app/post/ui3/HomeMoves.tsx");
  check("0.2 Home's first move reads drafted from the drafter, never from the facts alone", /const drafts = ns\.drafted;/.test(HMs) && !/const drafts = !!nf;/.test(HMs) && /noteState\(nf, me\)/.test(HMs));
  check("0.2 the email step only when a note is drafted", /const reach = drafts \? noteReach\(/.test(HMs) || /const noEmail = drafts \? noEmailButton\(firstOf\(nf\?\.to\?\.name \?\? ""\), noteReach\(/.test(HMs)); // Dec 21: the words follow the sheet (noEmailButton)
  check("0.2 \"Your note is drafted\" and \"Review your note\" sit behind drafts", /drafts \? "Your note is drafted\."/.test(HMs) && /\) : drafts \? \(\s*<button[^>]*data-review-note/.test(HMs));
  check("0.2 a gate shows its one fix as the button", /ns\.fix && !m\.hidden \?/.test(HMs) && /\{ns\.fix\.label\}/.test(HMs));
  const HMM = src("app/post/ui3/homeMovesModel.ts");
  check("0.2 the lead move prefers a note the drafter actually wrote", /noteState\(f, me\)\.drafted/.test(HMM));

  // The sheet: no Coming soon page as a fix; Add a past seat opens the add-a-seat form.
  const MS = src("app/post/MoveNote.tsx");
  check("0.1 the note's sheet never sends a fix to the Evidence Bank (Coming soon in production)", !/openPage\("evidence"\)/.test(MS) && !/k === "case"/.test(MS));
  check("0.1 Add a past seat opens Add a seat you held, inline under the note", /k === "seat"\) ui\.openAdd\(\{ mine: true \}\)/.test(MS) && /data-note-improve/.test(MS) && /FIX_WORDS\.seat/.test(MS));
  check("0.1 nothing sends without the member's tap: the sheet still only drafts", /Merlin drafts, you send\./.test(MS));
}

/* ---------- 0.3: never a move at a deal the member closed or passed on; late first ---------- */

{
  const entry = (id: string, companyId: string, stage: PipelineEntry["stage"], closedDaysAgo: number): PipelineEntry =>
    ({ id, companyId, stage, dates: { [stage]: iso(NOW - closedDaysAgo * DAY) }, updatedAt: iso(NOW - closedDaysAgo * DAY), via: {} }) as unknown as PipelineEntry;
  const log = { entries: [entry("1", "c_lost", "lost", 400), entry("2", "c_notnow", "notnow", 90), entry("3", "c_quiet_old", "quiet", 45), entry("4", "c_quiet_new", "quiet", 5), entry("5", "c_open", "sent", 2)] } as unknown as PipelineLog;
  const hid = P.pipelineHidden(log, NOW);
  check("0.3 a deal marked Lost 400 days ago never comes back as a move", hid.has("c_lost"));
  check("0.3 Not now stays out for good too", hid.has("c_notnow"));
  check("0.3 Went quiet is out for CLOSED_QUIET_DAYS, then may come back", hid.has("c_quiet_new") && !hid.has("c_quiet_old"), [...hid]);
  check("0.3 an open deal lives in the pipeline, not today's moves", hid.has("c_open"));
  const TB = src("lib/table.ts");
  check("0.3 a lead the member passed to a peer is never their move (unless the peer declined it)", /s\.peers\?\.passes \?\? \[\]\)\.filter\(\(q\) => q\.by === me\.id && q\.status !== "declined"\)/.test(TB) && /\.\.\.passed\]\)/.test(TB));

  // Late first: most days late, then value.
  const rec = (id: string, due: string | null, monthly: number, stage: PipelineRec["stage"] = "sent"): PipelineRec =>
    ({ id, company: `p_${id}`, name: `Qa ${id}`, stage, channel: "email", to: { label: "Dana", name: "Dana Qa", role: null, google: false }, due, monthly, value: monthly || null, dates: {}, via: {} }) as unknown as PipelineRec;
  const today = "2026-12-15";
  const deals = [rec("a", "2026-12-14", 9000), rec("b", "2026-11-19", 2000, "proposal"), rec("c", "2026-12-07", 4000), rec("d", "2026-12-07", 12000), rec("e", "2026-12-15", 50000), rec("f", "2026-12-20", 99000), rec("g", "2026-11-01", 1000, "lost")];
  const order = PM.lateFirst(deals, today).map((r) => r.id);
  check("0.3 the late strip: most days late first, then the biggest deal, then due today; never a future or closed deal", order.join(",") === "b,d,c,a,e", order);
  const PP = src("app/post/ui3/work/pipeline/PipelinePage.tsx");
  check("0.3 Pipeline's strip reads lateFirst before it takes three", /const hot = lateFirst\(/.test(PP) && /hot\.slice\(0, 3\)/.test(PP));
  const HOME = src("app/post/ui3/Home.tsx");
  check("0.3 Home's late card comes before any first move", HOME.indexOf("<LateMoves") > HOME.indexOf("return (") && HOME.indexOf("<LateMoves") < HOME.indexOf("{firstInStep ? journey : bestTop ? <FirstMove"), HOME.indexOf("<LateMoves"));
  check("0.3 Home's late card reads the same order, late only, and leaves Needs you today", /lateDeals\(pipe\.entries, localToday\)/.test(HOME) && /return lateFirst\(deals, today\)\.filter\(\(r\) => isLate\(r, today\)\)/.test(src("app/post/pipeline/model.ts")) && /!lateIds\.has\(d\.id\)/.test(HOME));
  check("0.3 the late card names at most LATE_MOVES_MAX, a registered limit", DM.LATE_MOVES_MAX === 5 && /lateRows\(late, LATE_MOVES_MAX\)/.test(src("app/post/ui3/HomeMoves.tsx")) && /"LATE_MOVES_MAX", "lib\/dealMoves\.ts"/.test(src("scripts/test-limits.mts")));
}

/* ---------- 0.7: no revenue on Home; Pipeline counts only engagements still going ---------- */

{
  const terms = (start: string | null, months: number | null, rate = 10000): WonTerms => ({ pricing: "monthly", rate, hours: null, start, months, merlin: true, at: "2025-01-10T00:00:00.000Z" });
  check("0.7 wonActive: started Jan 2026 for 3 months has ended by December", !P.wonActive(terms("2026-01", 3), NOW));
  check("0.7 wonActive: started Oct 2026 for 6 months is still going", P.wonActive(terms("2026-10", 6), NOW));
  check("0.7 wonActive: ends this month is still going; ended last month is not", P.wonActive(terms("2026-10", 3), NOW) && !P.wonActive(terms("2026-09", 3), NOW));
  check("0.7 wonActive: no length is ongoing; no terms counts as going", P.wonActive(terms("2024-01", null), NOW) && P.wonActive(undefined, NOW));
  check("0.7 wonActive: no start reads the month the terms were entered", !P.wonActive(terms(null, 6), NOW) && P.wonActive({ ...terms(null, 6), at: "2026-11-02T00:00:00.000Z" }, NOW));

  // Pipeline's money: an ended engagement counts nothing (the m12 world: $53.5k shown against $23k going).
  const won = (id: string, monthly: number, ended: boolean) => ({ id, stage: "won" as const, won: { ...terms("2026-01", 3), monthly }, monthly, value: null, ...(ended ? { ended: true } : {}) });
  const m = MO.moneyOf([won("w1", 15000, true), won("w2", 15500, true), won("w3", 11000, false), won("w4", 12000, false), { stage: "sent" as const, monthly: 6000, value: 6000 } as never]);
  check("0.7 Won counts only engagements still going: $23k, not $53.5k", m.won === 23000, m);
  check("0.7 the open pipeline is unchanged", m.open === 6000, m);
  const PA = src("lib/pipelineActions.ts");
  check("0.7 the server marks an ended engagement and leaves it out of wonMonthly", /e\.stage === "won" && !P\.wonActive\(e\.won, nowMs\) \? \{ ended: true \}/.test(PA) && /e\.stage === "won" && P\.wonActive\(e\.won, nowMs\)\) view\.wonMonthly \+=/.test(PA));
  check("0.7 the board's Won column total leaves ended ones out too", /colOf\(r\.stage\) === k && !r\.ended/.test(src("app/post/ui3/work/pipeline/PipelinePage.tsx")));

  // Home: no revenue figure anywhere, and no ask for one.
  const line = R.resultsLine(R.resultsOf([{ stage: "won", dates: { won: "2026-06-01T00:00:00Z" }, via: {}, won: { merlin: true } }], NOW));
  check("0.7 Home's results line counts clients, no dollars", line === "This year Merlin got you 1 client.", line);
  const HOME = src("app/post/ui3/Home.tsx");
  const HOME2 = src("app/post/Home2.tsx");
  for (const [n, s] of [["Home", HOME], ["Home (the current look)", HOME2]] as const) {
    check(`0.7 ${n} shows no revenue figure`, !/wonMonthly|openMonthly|kMoney|monthWords|a month`/.test(s), n);
    check(`0.7 ${n} never asks for revenue or terms`, !/Add the terms|enter (your )?revenue|to see their value/i.test(s), n);
  }
}

console.log(`\ntrust: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
