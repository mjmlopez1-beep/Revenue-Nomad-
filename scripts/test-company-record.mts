/**
 * One company, one record (lib/company/record.ts, owner's experience audit, Dec 21, 2026): the status, the reason, the one
 * way in and the one next step every page can read.
 *
 *   npx tsx scripts/test-company-record.mts        exits 1 on any failure
 *
 * It checks: the same word at every stage; an intro ask says who was asked and when, that they answered, or that they made
 * it; the way in's order (someone the member knows who decides, an introducer, a fractional there now, who decides, and a
 * past holder only when nobody else is on file, from the routes and from the record alone); the next step at every stage;
 * a locked company names nobody. Pure, made-up people and companies.
 */
import type { IntroRec, PipelineRec, Stage } from "../lib/pipeline";
import type { CompanyRec } from "../lib/tableTypes";
import type { RouteView } from "../lib/paths/types";
import * as R from "../lib/company/record";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};
const TODAY = "2026-12-21";
const at = (d: string) => `${d}T15:00:00.000Z`;
const me = { name: "Nora Newmade", function: "Sales", title: "Fractional CRO", icp: null, voice: null } as never;
const deal = (stage: Stage, extra: Partial<PipelineRec> = {}): PipelineRec =>
  ({ id: "e1", company: "c1", name: "Halcyon Freight", stage, channel: "email", to: { label: "Ana", name: "Ana Reyesmade", role: "COO", google: false }, dates: { [stage]: at("2026-12-14") }, via: {}, due: null, follow: 0, next: null, notes: [], log: [], value: null, updatedAt: at("2026-12-14"), createdAt: at("2026-12-10"), ...extra }) as unknown as PipelineRec;
const intro = (extra: Partial<IntroRec> = {}): IntroRec => ({ id: "i1", side: "asked", company: "c1", name: "Halcyon Freight", who: "Dana Whitmade", member: true, status: "asked", askedAt: at("2026-12-15"), entry: "e1", ...extra });

console.log("One status");
{
  const words = (["reach", "sent", "replied", "meeting", "proposal", "won", "lost", "notnow"] as Stage[]).map((s) => R.statusOf(deal(s), null, TODAY).word).join();
  check("one word a stage", words === "Target,Sent,Replied,Meeting,Proposal,Won,Lost,Not now", words);
  check("not in the pipeline: no word", R.statusOf(null, null, TODAY).key === "none" && R.statusOf(null, null, TODAY).word === "");
  const ask = R.askOf([intro()], "c1", "e1")!;
  const st = R.statusOf(deal("sent"), ask, TODAY);
  check("an intro ask has its own line, and the stage stays one word", st.word === "Sent" && st.line === "Asked Dana, 6 days ago", st);
  const said = R.askOf([intro()], "c1", "e1", new Map([["i1", { at: at("2026-12-20"), conversation: "cv1", waiting: true }]]))!;
  check("the introducer wrote back: answered, never called a yes", said.state === "answered" && !!said.waiting && R.statusOf(deal("sent"), said, TODAY).line === "Dana answered yesterday", said);
  const made = R.askOf([intro({ status: "made", madeAt: at("2026-12-21") })], "c1", "e1")!;
  check("the introduction was made", R.statusOf(deal("sent"), made, TODAY).line === "Dana introduced you today", made);
  check("a declined ask, or one at another company, is not this one's", R.askOf([intro({ status: "declined" }), intro({ company: "c2", entry: "e2" })], "c1", "e1") === null);
  check("past Sent the stage speaks, not the ask", R.statusOf(deal("meeting"), ask, TODAY).line === "Meeting");
}

const route = (id: string, x: Partial<RouteView> & { nodes: RouteView["nodes"] }): RouteView => ({ id, src: "direct", type: "Direct outreach", between: 0, links: [], steps: [], chain: "", why: "", ...x }) as unknown as RouteView;
const YOU = { label: "You" } as RouteView["nodes"][number];
const node = (label: string, sub?: string, extra = {}) => ({ label, sub, ...extra }) as RouteView["nodes"][number];
const know = route("know", { src: "network", type: "Existing relationship", nodes: [YOU, node("Lena Ortizmade", "Chief Revenue Officer · decides")] } as never);
const warm = route("warm", { src: "network", type: "Warm introduction", between: 1, nodes: [YOU, node("Priya Ramanmade", "Knows the CEO"), node("Tom Marshmade", "CEO · decides")] } as never);
const there = route("there", { src: "fellow", type: "Fractional introduction", between: 1, nodes: [YOU, node("Dana Whitmade", "Holds their Finance seat", { at: "holds" }), node("Tom Marshmade", "CEO · decides")] } as never);
const past = route("past", { src: "fellow", type: "Fractional introduction", between: 1, nodes: [YOU, node("Gale Pastmade", "Held their Sales seat", { at: "held" }), node("Tom Marshmade", "CEO · decides")] } as never);
const cold = route("cold", { nodes: [YOU, node("Tom Marshmade", "CEO · decides")] });
const hiddenCold = route("shut", { nodes: [YOU, node("Their CEO", "decides", { locked: true })] });
const way = (...routes: RouteView[]) => R.wayInTo({ id: "c1", name: "Halcyon Freight", ways: { routes, locked: false }, me, today: TODAY });

console.log("\nOne way in, in one order");
{
  const order = [
    [way(past, cold, there, warm, know), "Write to Lena"],
    [way(past, cold, there, warm), "Ask Priya"],
    [way(past, cold, there), "Say hello to Dana"],
    [way(past, cold), "Write to Tom"],
    [way(past, hiddenCold), "See who decides"],
    [way(past), "Ask Gale"],
    [way(), "Find who decides"],
  ] as const;
  for (const [w, want] of order) check(`${want}, whatever order the routes come in`, w.button === want, w);
  check("a past holder is said as one, never as someone who can introduce", way(past).kind === "held" && way(past).head === "Gale Pastmade held a seat there.");
  check("a fractional there now is said as that", way(there).head === "Dana Whitmade works there now.");
  const locked = R.wayInTo({ id: "c1", name: null, ways: { routes: [know], locked: false }, me, today: TODAY });
  check("a locked company names nobody", locked.kind === "locked" && !locked.nodes.length && locked.button === "Open the company", locked);
}
console.log("\nThe record alone, when no route names anyone");
{
  const v = (x: string) => ({ s: "value", v: x, by: null });
  const seat = { id: "s1", companyId: "c1", yours: false, askable: true, cells: { operator: v("Gale Pastmade"), function: v("Sales"), role: v("Fractional CRO"), status: v("Ended"), end: v("2026-08") }, people: [] };
  const boss = { id: "p1", companyId: "c1", engagementId: null, cells: { name: v("Tom Marshmade"), title: v("Chief Executive Officer"), relationship: v("Decision maker") } };
  const rec = (people: unknown[], hidden = false) => ({ id: "c1", name: "Halcyon Freight", hidden, cells: {}, engagements: [seat], people }) as unknown as CompanyRec;
  const at2 = (r: CompanyRec, routes: RouteView[] = []) => R.wayInTo({ id: "c1", name: "Halcyon Freight", rec: r, ways: { routes, locked: false }, me, today: TODAY });
  const both = at2(rec([boss]));
  check("who decides leads the past holder on the record too", both.kind === "write" && both.button === "Write to Tom" && !!both.record, both);
  check("...even when the only route goes through the past holder", at2(rec([boss]), [past]).button === "Write to Tom", at2(rec([boss]), [past]));
  const only = at2(rec([]));
  check("nobody who decides on file: ask who held the seat", only.kind === "held" && only.button === "Ask Gale", only);
  check("a locked record gives nobody", at2(rec([boss], true)).kind === "find");
}

console.log("\nOne next step");
{
  const step = (d: PipelineRec | null, w = way(warm), ask: R.AskState | null = null, lastOut: string | null = null) => R.nextStepOf({ name: "Halcyon Freight", status: R.statusOf(d, ask, TODAY), way: w, deal: d, today: TODAY, lastOut });
  check("not in the pipeline: Add to pipeline", step(null).label === "Add to pipeline");
  check("a target: its way in's own button", step(deal("reach")).label === "Ask Priya" && step(deal("reach"), way(cold)).label === "Write to Tom");
  check("asked: nudge the one asked, on its day", ((x) => x.label === "Nudge Dana" && x.due === "2026-12-18")(step(deal("sent", { due: "2026-12-18" }), way(warm), R.askOf([intro()], "c1", "e1"))));
  check("they answered: read it", step(deal("sent"), way(warm), R.askOf([intro()], "c1", "e1", new Map([["i1", { at: at("2026-12-20"), conversation: "cv1", waiting: true }]]))).label === "Read the answer");
  check("a reply waiting: reply to them; answered already: follow up", step(deal("replied")).label === "Reply to Ana" && step(deal("replied", { follow: 1 }), way(warm), null, at("2026-12-15")).label === "Follow up");
  check("sent, meeting and proposal: follow up; won and closed: nothing", ["sent", "meeting", "proposal"].every((s) => step(deal(s as Stage)).label === "Follow up") && ["won", "lost", "notnow", "quiet"].every((s) => step(deal(s as Stage)).key === "none"));
  const labels = [step(null), step(deal("reach")), step(deal("replied")), step(deal("sent"))].map((x) => x.label);
  check("every button two to four words, no em dash", labels.every((l) => l.split(" ").length >= 2 && l.split(" ").length <= 4 && !l.includes("\u2014")), labels);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
