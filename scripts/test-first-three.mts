/**
 * Checks of Merlin's first three recommendations (owner request, Dec 21, 2026, after an outside stress test of a fresh
 * trial account: a fractional VP of Sales was shown Account Executive, Sales Executive and field sales consultant openings
 * at a 3 of 8 fit as their best three):
 *
 *   1. an open role's level against the member's (lib/roleLevel.ts): the title table below, for every function
 *   2. where a role is (roleGeoOk), and a posting that may be closed (roleExpired)
 *   3. the minimum fit (lib/fitFloor.ts), scaled to how much of the ideal client is on file
 *   4. a leadership need only on evidence (lib/opportunity.ts leaderNeedOf): its words state what is on file
 *   5. the gates and order (lib/firstThree.ts): a supporting hire alone, "Strong on 1 of 5" and a fractional in a far-off
 *      function (an HR seat holder for a Sales member) are never a best move; fewer pass, fewer show
 *   6. in process on a made-up world (scripts/firstThreeWorld.mts): First win's three best, Today's moves and the top of
 *      Crystal Ball are one list, each in for a reason, and set-up's "hiring for Sales" count uses the same rules
 *   7. the evidence card's words: "Weaker on fit, need and timing" as a sentence, no arrow glyph after See the evidence
 *
 * Every company, person and token here is made up.
 *
 *   npx tsx scripts/test-first-three.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ICP, VP_TOKEN, WORLD_UNSET, worldEnv, writeWorld } from "./firstThreeWorld.mts";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

/** Title, function, level. Lead: a leadership opening. Support: a supporting hire. Null: says neither. */
export const ROLE_LEVEL_TABLE: [string, string, "lead" | "support" | null][] = [
  // Sales
  ["Fractional VP Sales", "Sales", "lead"],
  ["VP of Sales", "Sales", "lead"],
  ["Fractional CRO", "Sales", "lead"],
  ["Chief Revenue Officer", "Sales", "lead"],
  ["Interim Head of Sales", "Sales", "lead"],
  ["Director of Sales", "Sales", "lead"],
  ["Fractional Sales Leader", "Sales", "lead"],
  ["Sales Director, North America", "Sales", "lead"],
  ["Account Executive", "Sales", "support"],
  ["Senior Account Executive", "Sales", "support"],
  ["Fractional Account Executive", "Sales", "support"],
  ["Sales Executive, UK&I", "Sales", "support"],
  ["Field Sales Consultant", "Sales", "support"],
  ["SDR", "Sales", "support"],
  ["BDR", "Sales", "support"],
  ["Sales Development Representative", "Sales", "support"],
  ["Sales Rep", "Sales", "support"],
  ["Sales Manager", "Sales", "support"],
  ["Associate Director of Sales", "Sales", "support"],
  // Marketing
  ["Fractional CMO", "Marketing", "lead"],
  ["VP Marketing", "Marketing", "lead"],
  ["Head of Growth", "Marketing", "lead"],
  ["Interim Marketing Leader", "Marketing", "lead"],
  ["Marketing Manager", "Marketing", "support"],
  ["Fractional Marketing Manager", "Marketing", "support"],
  ["Content Writer", "Marketing", "support"],
  ["SEO Specialist", "Marketing", "support"],
  ["Growth Marketer", "Marketing", "support"],
  // RevOps
  ["Head of Revenue Operations", "RevOps", "lead"],
  ["Fractional RevOps Leader", "RevOps", "lead"],
  ["RevOps Analyst", "RevOps", "support"],
  ["Salesforce Administrator", "RevOps", "support"],
  // Customer success
  ["Chief Customer Officer", "Customer Success", "lead"],
  ["VP Customer Success", "Customer Success", "lead"],
  ["Customer Success Manager", "Customer Success", "support"],
  ["CSM", "Customer Success", "support"],
  // Finance
  ["Fractional CFO", "Finance", "lead"],
  ["Fractional Controller", "Finance", "lead"],
  ["VP Finance", "Finance", "lead"],
  ["Accountant", "Finance", "support"],
  ["FP&A Analyst", "Finance", "support"],
  ["Bookkeeper", "Finance", "support"],
  // Technology
  ["Fractional CTO", "Technology", "lead"],
  ["Head of Engineering", "Technology", "lead"],
  ["Software Engineer", "Technology", "support"],
  ["Full Stack Developer", "Technology", "support"],
  // People, operations, product
  ["Fractional CHRO", "People", "lead"],
  ["Head of People", "People", "lead"],
  ["HR Generalist", "People", "support"],
  ["Fractional COO", "Operations", "lead"],
  ["General Manager", "Operations", "lead"],
  ["Operations Manager", "Operations", "support"],
  ["VP Product", "Product", "lead"],
  ["Product Manager", "Product", "support"],
  // Neither
  ["Sales", "Sales", null],
  ["", "Sales", null],
];

async function main() {
  const RL = await import("../lib/roleLevel");
  const FF = await import("../lib/fitFloor");
  const OP = await import("../lib/opportunity");
  const F3 = await import("../lib/firstThree");

  /* ---------- 1. levels ---------- */
  console.log("\nAn open role's level, every function");
  const wrong = ROLE_LEVEL_TABLE.filter(([t, , want]) => RL.roleLevel(t) !== want).map(([t, f, want]) => ({ t, f, want, got: RL.roleLevel(t) }));
  check(`all ${ROLE_LEVEL_TABLE.length} titles read at the right level`, wrong.length === 0, wrong);
  check("every function in the table has a lead and a support title", ["Sales", "Marketing", "RevOps", "Customer Success", "Finance", "Technology", "People", "Operations", "Product"].every((f) => ROLE_LEVEL_TABLE.some((r) => r[1] === f && r[2] === "lead") && ROLE_LEVEL_TABLE.some((r) => r[1] === f && r[2] === "support")));
  check("an untitled Fractional posting is a leader's seat, an untitled one with no type says nothing", RL.roleLevel(null, "Fractional") === "lead" && RL.roleLevel(null, null) === null);

  /* ---------- 2. where, and still listed ---------- */
  console.log("\nWhere a role is, and whether it is still listed");
  const US = ["United States"];
  check("a UK&I role is not a US opening", !RL.roleGeoOk("Sales Executive, UK&I", US));
  check("an EMEA role is not a US opening", !RL.roleGeoOk("Fractional VP Sales, EMEA", US));
  check("an APAC or LATAM role is not either", !RL.roleGeoOk("Head of Sales APAC", US) && !RL.roleGeoOk("VP Sales - LATAM", US));
  check("a North America or US role is", RL.roleGeoOk("Sales Director, North America", US) && RL.roleGeoOk("VP Sales (US Remote)", US));
  check("a title with no place leaves it to the HQ", RL.roleGeoOk("Fractional VP Sales", US));
  check("a member with no country chosen takes any place", RL.roleGeoOk("Fractional VP Sales, EMEA", []));
  check("a UK member takes a UK&I role", RL.roleGeoOk("Head of Sales, UK&I", ["United Kingdom"]));
  const now = Date.parse("2026-12-21T12:00:00Z");
  check("a closed or unseen role may be closed, a listed one is open", RL.roleExpired({ closed: "2026-12-01", unseen: false }, now) && RL.roleExpired({ closed: null, unseen: true }, now) && !RL.roleExpired({ closed: null, unseen: false }, now));

  /* ---------- 3. minimum fit ---------- */
  console.log("\nThe minimum fit");
  check("3 of 8 parts on file and matching is under the floor", !FF.minFitOk(ICP, { industries: ["SaaS"], employees: ["51–200"], countries: ["United States"] }));
  check("4 of 8 clears it", FF.minFitOk(ICP, { industries: ["SaaS"], employees: ["51–200"], countries: ["United States"], businessModel: ["B2B"] }));
  check("a part on file that says no fails, however many match", !FF.minFitOk(ICP, { industries: ["SaaS"], employees: ["1,001+"], countries: ["United States"], businessModel: ["B2B"], customerSize: ["Mid-market"] }));
  check("a one-part ideal client needs that one part", FF.minFitOk({ industries: ["SaaS"], employees: [], revenue: [], countries: [] }, { industries: ["SaaS"] }) && !FF.minFitOk({ industries: ["SaaS"], employees: [], revenue: [], countries: [] }, {}));
  check("no ideal client: nothing to check", FF.minFitOk(null, {}));

  /* ---------- 4 and 5: the evidence and the gates, on made-up records ---------- */
  console.log("\nA leadership need, and the gates");
  const val = (v: string) => ({ s: "value", v });
  const day = (d: number) => new Date(now - d * 86_400_000).toISOString().slice(0, 10);
  const role = (id: string, title: string, posted: number, fn = "Sales") => ({ id, source: "Demand scan", verified: false, cells: { role: val(title), function: val(fn), status: val("Open role"), type: val("Fractional") }, people: [], updatedAt: null, yours: false, opened: day(posted), closed: null, posted: day(posted), lastSeen: day(1) });
  const rec = (id: string, engagements: unknown[], extra: Record<string, unknown> = {}) =>
    ({ id, name: `Made Up ${id}`, iconDomain: null, cells: { industry: val("SaaS"), employees: val("51-200"), businessModel: val("B2B"), motion: val("Inside sales"), customerSize: val("Mid-market"), dealSize: val("$15K–$50K"), salesCycle: val("30–90 days") }, country: "United States", friendly: { score: 0, tier: null, fractional: 0, open: 0, functions: [], operators: 0, recent: 0 }, engagements, people: [], following: false, facts: { known: 0, locked: 0, missing: 0 }, updatedAt: null, ...extra }) as never;
  const me = { function: "Sales", icp: ICP, proof: null, clients: null };
  const facts = { industries: ["SaaS"], employees: ["51–200"], countries: ["United States"], businessModel: ["B2B"], motion: ["Sales-led"], customerSize: ["Mid-market"], dealSize: ["$15K–$50K"], salesCycle: ["30–90 days"] };
  const opp = (c: never, way: never = { kind: "none" } as never, row: never = null as never) => OP.opportunity({ c, facts, row, way, me, name: "Made Up", now });
  const need = opp(rec("n", [role("a", "Account Executive", 10), role("b", "SDR", 25), role("c", "BDR", 50)]));
  check("three supporting Sales hires in 60 days with no Sales leader on file: a potential leadership need", !!need.leaderNeed && need.leaderNeed.roles === 3, need.leaderNeed);
  check("its words state only what is on file", need.leaderNeed?.lines[0] === `3 Sales roles opened since ${need.parts.find((p) => p.key === "need")!.reason.match(/since ([A-Z][a-z]{2} \d+)/)?.[1]}` && need.leaderNeed?.lines[1] === "No Sales leader on file", need.leaderNeed?.lines);
  check("the Need part says them, Strong", need.parts.find((p) => p.key === "need")?.level === "Strong" && /^3 Sales roles opened since [A-Z][a-z]{2} \d+\. No Sales leader on file\.$/.test(need.parts.find((p) => p.key === "need")!.reason), need.parts);
  const allWords = JSON.stringify(need);
  check("never founder-led, never an em dash", !/founder-led|founder led/i.test(allWords) && !allWords.includes("\u2014"));
  const two = opp(rec("t", [role("a", "Account Executive", 10), role("b", "SDR", 25)]));
  check("two supporting hires are not enough", !two.leaderNeed);
  const old = opp(rec("o", [role("a", "Account Executive", 10), role("b", "SDR", 75), role("c", "BDR", 90)]));
  check("three where two opened over 60 days ago are not either", !old.leaderNeed);
  const led = opp(rec("l", [role("a", "Account Executive", 10), role("b", "SDR", 25), role("c", "BDR", 50)], { leads: { fns: [{ fn: "Sales", level: "VP", kind: "full-time", how: "members", url: "", seenAt: new Date(now).toISOString() }], at: new Date(now).toISOString() } }));
  check("a Sales leader on file: no leadership need", !led.leaderNeed);
  const ae = opp(rec("ae", [role("a", "Account Executive", 10)]));
  check("one AE opening: Need is Some, never Strong, and the company is not hiring now", ae.parts.find((p) => p.key === "need")?.level === "Some" && !ae.hiring, ae.parts.find((p) => p.key === "need"));
  const vp = opp(rec("vp", [role("a", "Fractional VP Sales", 10)]));
  check("a Fractional VP Sales opening: hiring now, Need Strong", vp.hiring && vp.parts.find((p) => p.key === "need")?.level === "Strong");
  const emea = opp(rec("em", [role("a", "Fractional VP Sales, EMEA", 10)]));
  check("a Fractional VP Sales, EMEA opening is no opening for a US member", !emea.hiring);

  const f3 = (id: string, o: ReturnType<typeof opp>, row: { kinds: string[] } | null = null, way: never = { kind: "none" } as never, k = 0) => ({ id, rec: { id, engagements: [], cells: {} } as never, facts, row: row as never, way, opp: o, k });
  const r1 = F3.rankFirstThree([f3("ae", ae, { kinds: ["role"] }), f3("vp", vp, { kinds: ["role"] }), f3("need", need, { kinds: ["role"] }), f3("em", emea, { kinds: ["role"] })], ICP);
  check("the gates: a Fractional VP Sales opening, then the leadership need; the AE and the EMEA role are out", r1.list.map((x) => x.id).join() === "vp,need" && r1.out.map((x) => x.id).sort().join() === "ae,em", r1);
  check("fewer than three pass: two show, nothing pads the list", r1.list.length === 2);

  // The owner's production case: a SaaS company, 51-200, US, whose only way in is a fractional Head of HR who held a
  // seat there, "Strong on 1 of 5".
  const hrWay = OP.wayOfMove({ way: { kind: "holder", seatId: "s1", fn: "People", role: "Fractional Head of HR", name: "Robin Example", member: true, invite: null, email: null } } as never, { function: "Sales" });
  check("a fractional who held an HR seat is a far-off way in for a Sales member", hrWay.kind === "holder" && !!(hrWay as { unrelated?: boolean }).unrelated);
  const hrRow = { kinds: ["adjacent"], sigs: [], band: "Medium" } as never;
  const hr = OP.opportunity({ c: rec("hr", []), facts: { industries: ["SaaS"], employees: ["51–200"], countries: ["United States"] }, row: hrRow, way: hrWay, me, name: "Made Up", now });
  check("its Way in reads None, with the reason", hr.parts.find((p) => p.key === "way")?.level === "None" && /far from your function/.test(hr.parts.find((p) => p.key === "way")!.reason), hr.parts);
  check("the card says Strong on at most 1 of 5", hr.strong <= 1, hr.summary);
  const r2 = F3.rankFirstThree([f3("hr", hr, { kinds: ["adjacent"] }, hrWay as never)], ICP);
  check("Strong on 1 of 5 is never a best move: nothing shows", r2.list.length === 0 && r2.out.length === 1, r2.out);
  const thinFull = OP.opportunity({ c: rec("hr2", []), facts, row: hrRow, way: hrWay, me, name: "Made Up", now });
  const r3 = F3.rankFirstThree([f3("hr2", thinFull, { kinds: ["adjacent"] }, hrWay as never)], ICP);
  check(`under ${F3.FLOOR_STRONG} Strong parts with Fit or Need among them: out on the floor`, thinFull.strong >= F3.FLOOR_STRONG ? r3.list.length === 1 : r3.out[0]?.why === "floor", [thinFull.summary, r3.out]);
  const relWay = OP.wayOfMove({ way: { kind: "holder", seatId: "s2", fn: "Marketing", role: "Fractional CMO", name: "Sam Example", member: true, invite: null, email: null } } as never, { function: "Sales" });
  check("a fractional CMO is a near way in for a Sales member (both go to market)", relWay.kind === "holder" && !(relWay as { unrelated?: boolean }).unrelated);
  check("a warm way in ranks above a far-off fractional at the same evidence", F3.rankFirstThree([f3("a", vp, { kinds: ["role"] }, hrWay as never, 0), f3("b", vp, { kinds: ["role"] }, relWay as never, 1)], ICP).list[0].id === "b");

  /* ---------- 7. the card's words ---------- */
  console.log("\nThe evidence card's words");
  check("Weaker on reads as a sentence", ae.weaker !== null && /^Weaker on [a-z ,]+ and [a-z ]+$/.test(ae.weaker), ae.weaker);
  for (const f of ["app/post/ui3/HomeMoves.tsx", "app/post/ui3/Opp.tsx"]) check(`${f}: See the evidence has no arrow after it`, !/See the evidence\s*\n\s*<Ic n="arrow"/.test(src(f)));

  /* ---------- 6. the made-up world ---------- */
  console.log("\nOne list, in process on a made-up world");
  const dir = mkdtempSync(path.join(tmpdir(), "rn-first3-"));
  writeWorld(dir);
  Object.assign(process.env, worldEnv(dir));
  for (const k of WORLD_UNSET) delete process.env[k];
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  const t = await import("../lib/table");
  const T = t.tableInternals;
  const P = (id: string) => T.pubId(id);
  const name: Record<string, string> = {};
  for (const c of ["c_ae", "c_se", "c_fc", "c_vp", "c_need", "c_exp", "c_gf", "c_thin", "c_int", "c_dir"]) name[P(c)] = c;
  await t.perform(VP_TOKEN, { type: "profile", function: "Sales", icp: ICP } as never, "https://post.example.com");
  const { firstWinView, firstThreeFor } = await import("../lib/firstWinView");
  const { movesFor, crystalPage, rankedMoves } = await import("../lib/movesView");
  const fw = await firstWinView(VP_TOKEN);
  const mv = await movesFor(VP_TOKEN);
  const cb = await crystalPage(VP_TOKEN, null, "30d");
  const best = (fw?.best ?? []).map((b) => name[b.id]);
  const moves = (mv?.wire.list ?? []).map((w) => name[w.id]);
  const top = (cb?.rows ?? []).slice(0, moves.length).map((r) => name[r.id]);
  check("First win's three best: the leadership openings, best first", best.join() === "c_vp,c_dir,c_int", best);
  check("Today's moves are the same list in the same order", moves.join() === best.join(), moves);
  check("the top of Crystal Ball is the same list", top.join() === best.join(), top);
  const one = (await firstThreeFor(VP_TOKEN)).map((id) => name[P(id)] ?? name[id]);
  check("firstThreeFor, the one call for any surface (Home's three picks), gives the same list", one.join() === best.join(), one);
  check("firstThreeFor: an unknown token gets none", (await firstThreeFor("nobody-token")).length === 0);
  const banned = ["c_ae", "c_se", "c_fc", "c_exp", "c_gf", "c_thin"];
  check("never an AE, a UK&I Sales Executive, a field consultant, an unlisted role, an EMEA role or a 1 of 8 fit", !banned.some((b) => best.includes(b) || moves.includes(b)), { best, moves });
  check("each of the three is hiring now with Need Strong and Fit Strong or Some", (fw?.best ?? []).every((b) => b.opp.hiring && b.opp.parts.find((p) => p.key === "need")?.level === "Strong" && b.opp.parts.find((p) => p.key === "fit")?.level !== "None"), fw?.best.map((b) => b.opp.parts));
  const { memberView } = await import("../lib/mcp/view");
  const v = await memberView((await t.memberForToken(VP_TOKEN))!);
  const needInfo = v.byId.get(P("c_need"))!;
  const nOpp = OP.opportunity({ c: needInfo.c, facts: (await import("../app/post/model")).coFitFacts(needInfo.c), row: null, way: { kind: "none" }, me: { function: "Sales", icp: ICP }, name: needInfo.c.name, now: Date.now() });
  const needSays = nOpp.parts.find((p) => p.key === "need")!.reason;
  // The first of them opened 50 days ago (firstThreeWorld.mts). Its year is said only when it is not this one.
  const sinceYear = new Date(Date.now() - 50 * 86_400_000).getUTCFullYear();
  check("the company with three supporting hires and no Sales leader on file reads as a leadership need", /^3 Sales roles opened since [A-Z][a-z]{2} \d+(, \d{4})?\. No Sales leader on file\.$/.test(needSays) && (/, \d{4}/.exec(needSays)?.[0] ?? null) === (sinceYear === new Date().getUTCFullYear() ? null : `, ${sinceYear}`), nOpp.parts.find((p) => p.key === "need"));
  const ranked = rankedMoves(
    [...(cb?.rows ?? [])].map((row) => ({ row, rec: v.byId.get(row.id)!.c })).filter((x) => x.rec),
    v.view.me!,
    Date.now(),
    10,
  ).map((x) => name[x.wire.id]);
  check("with room for more, the leadership need follows the openings, and nothing banned joins", ranked.slice(0, 3).join() === "c_vp,c_dir,c_int" && ranked.includes("c_need") && !banned.some((b) => ranked.includes(b)), ranked);
  const { idealCounts } = await import("../app/onboard/setupModel");
  const counts = idealCounts(v.infos, v.view.me!, { fn: "Sales", icp: ICP, before: null, suggested: [] });
  check("set-up's hiring for Sales in your ideal client counts the same openings (3), never the ten roles on file", counts.roles.yours === 3, counts.roles);
  rmSync(dir, { recursive: true, force: true });

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
