/**
 * Home, the daily loop (owner, Dec 21, 2026, the approved mockup): one list a member a day, built on the server
 * (lib/dayList.ts), drawn as it is (app/post/ui3/HomeLoop.tsx).
 *
 *   npx tsx scripts/test-home-loop.mts                              the server's list, in process
 *   npm run build && HOME_LOOP_PORT=7311 npx tsx scripts/test-home-loop.mts   and then the page, in Chromium at 390, 820, 1280 and 1800
 *   HOME_LOOP_SHOTS=<dir>                                            pictures of each state (made-up data)
 *
 * It checks: every count is its list's length; add to pipeline, Undo, Not now, act and hide each move the company to the
 * right place; opening a draft never marks a note sent; money is only what the member typed; a section with nothing is not
 * there; loading shows no number; Free's answer never names a locked company; the meeting question never shows with a
 * calendar connected; a member a year in with deals at every stage; Crystal Ball, todays_moves and Home read one order; a
 * refused save puts the page back. Every company, person and token is made up (scripts/homeLoopWorld.mts).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEALS, ID, PICKABLE, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";
import { oneDay } from "./oneDay.mjs";
import type { DayPick, HomeDay } from "../lib/dayTypes";

await oneDay(4); // Home's picks are a day's

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.HOME_LOOP_PORT ?? 0);
const SHOTS = process.env.HOME_LOOP_SHOTS ?? "";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const dir = mkdtempSync(path.join(tmpdir(), "rn-home-loop-"));
const world = path.join(dir, "world");
mkdirSync(world);
writeWorld(world);
{
  // Home fills up while a company is left (lib/todayLadder.ts): CALM has put every one away for the week, so there is nothing to do.
  const f = path.join(world, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  s.moves = { ...s.moves, [ID.CALM]: { done: {}, snoozed: Object.fromEntries([...PICKABLE, ...DEALS].map((x) => [x[0], new Date(Date.now() + 6 * 86_400_000).toISOString()])), months: {} } };
  writeFileSync(f, JSON.stringify(s));
}
// The browser's server gets its own copy, untouched by the checks in process.
const served = path.join(dir, "served");
cpSync(world, served, { recursive: true });
Object.assign(process.env, worldEnv(world));
for (const k of WORLD_UNSET) delete process.env[k];
const realFetch = globalThis.fetch;

/** Every number a day says, against the list it counts. */
async function counted(name: string, d: HomeDay, k: Who = "NEW") {
  const D = await import("../lib/dayTypes");
  const bad: string[] = [];
  const n = (s: string) => Number(/^[\d,]+/.exec(s)?.[0].replace(/,/g, "") ?? NaN);
  if (d.picks.some((p) => p.state === "open") && !/ next\.$/.test(D.dayHead(d)) && n(D.dayHead(d)) !== d.picks.length) bad.push("headline");
  if (n(D.targetsHead(d.targets.length)) !== d.targets.length) bad.push("targets");
  if (d.targets.length !== d.pipeline.find((x) => x.key === "reach")!.deals.length) bad.push("targets are the Target stage");
  if (n(D.followHead(d.follow)) !== d.follow.length) bad.push("follow up");
  const play = d.pipeline.filter((s) => s.key !== "won").reduce((k, s) => k + s.deals.length, 0);
  if (play && !D.worth(d.pipeline.flatMap((s) => (s.key === "won" ? [] : s.deals))) && n(D.pipelineHead(d.pipeline)) !== play) bad.push("in play");
  if (new Set(d.pipeline.flatMap((s) => s.deals.map((x) => x.entry))).size !== d.pipeline.reduce((k, s) => k + s.deals.length, 0)) bad.push("a deal in two stages");
  if (new Set(d.follow.filter((f) => f.entry).map((f) => f.entry)).size !== d.follow.filter((f) => f.entry).length) bad.push("a deal twice in Follow up");
  if (new Set(d.picks.map((p) => p.co.id)).size !== d.picks.length) bad.push("a company twice in the picks");
  check(`${name}: every number is its own list's length`, !bad.length, bad);
}

async function inProcess() {
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  const T = await import("../lib/table");
  const { homeDay, factOf, signalWords } = await import("../lib/dayList");
  const { wayInTo } = await import("../lib/company/record");
  const bestWay = (name: string | null, ways: object, fn: string) => wayInTo({ id: "c", name, ways: ways as never, me: { name: "A", function: fn } as never, today: "2026-12-21" });
  const D = await import("../lib/dayTypes");
  const { movesFor, crystalPage } = await import("../lib/movesView");
  const { radarView } = await import("../lib/radar");
  const PA = await import("../lib/pipelineActions");
  const P = await import("../lib/pipeline");
  const F3 = await import("../lib/firstThree");
  const M = await import("../app/post/pipeline/model");
  const pub = T.tableInternals.pubId;
  const BASE = "https://post.example.com";
  const day = async (k: Who, tz = "UTC") => (await homeDay(TOK[k], tz))!;
  const act = (k: Who, a: Record<string, unknown>) => (String(a.type).startsWith("pipeline.") ? PA.performPipeline(TOK[k], a as never) : T.perform(TOK[k], a as never, BASE));
  const names = (xs: { co: { name: string | null } | null }[]) => xs.map((x) => x.co?.name ?? null);
  const at = (d: HomeDay, stage: string) => d.pipeline.find((s) => s.key === stage)!.deals.map((x) => x.name);
  const idOf = (name: string) => pub([...PICKABLE, ...DEALS].find((x) => x[1] === name)![0] as string);

  /* ---------- a new day ---------- */
  console.log("\nA new day");
  const d0 = await day("NEW");
  await counted("a new day", d0);
  check("three picks, and the headline says so", d0.picks.length === 3 && D.dayHead(d0) === "3 companies to target today.", [names(d0.picks), D.dayHead(d0)]);
  check("a warm path leads: fit, a signal and a warm path come before fit and a signal", d0.picks[0].warm && d0.picks[1].warm && !d0.picks[2].warm, d0.picks.map((p) => [p.co.name, p.warm]));
  check("each pick's headline is one fact with the company in it", d0.picks.every((p) => p.head.startsWith(p.co.name!) && /\.$/.test(p.head) && !/—/.test(p.head)), d0.picks.map((p) => p.head));
  check("the chips are true: fits, this week's signal, a warm path only from someone they know", d0.picks.every((p) => p.fits && p.signal === "Signal this week"), d0.picks.map((p) => p.signal));
  check("a target from last week is waiting, through the fractional who is there now", d0.targets.length === 1 && d0.targets[0].way?.kind === "intro" && d0.targets[0].way.button === "Say hello to Dana" && D.targetMoves("Acme", d0.targets[0].way) === "Acme moves to Sent once you send it." && d0.targets[0].way.nodes.map((n) => n.label).join(" > ") === "You > Dana Whitmade > Ana Reyesmade", d0.targets[0]);
  check("nothing due: Follow up is empty, so the page leaves it out", d0.follow.length === 0);
  const nudge = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const row = (at: string | null, kind = "funding") => ({ kinds: [kind], lines: [], sigs: [{ kind, line: "Raised a Series B · Money in usually means hiring", ...(at ? { at } : {}) }] }) as never;
  const today = nudge(0);
  check("an older signal says its real age, never this week", signalWords(row(nudge(6)), null, today) === "Signal this week" && signalWords(row(nudge(7)), null, today) === "Signal 7 days ago" && signalWords(row(nudge(20)), null, today) === "Signal 20 days ago" && signalWords(row(null), null, today) === "Signal, day not known", [6, 7, 20].map((n) => signalWords(row(nudge(n)), null, today)));
  check("the fact reads as a sentence, and a company they can't name is This company", factOf("Cobalt Robotics", null, row(null), null, "Sales") === "Cobalt Robotics raised a Series B." && factOf(null, null, row(null), null, "Sales") === "This company raised a Series B.");
  const seatEnd = { kinds: ["seat"], lines: ["A fractional Sales seat just ended · A seat like yours"], sigs: [] } as never;
  check("a seat that ended names where", factOf("Quarry", null, seatEnd, null, "Sales") === "A fractional Sales seat just ended at Quarry.");
  check("no leader is never claimed without the check behind it", factOf("Quarry", null, { kinds: ["gap"], lines: [], sigs: [{ kind: "gap", line: "Lists no Sales leader on its team page · x" }] } as never, null, "Sales") === "Quarry may need a Sales leader.");

  console.log("\nOne order everywhere");
  const mv = (await movesFor(TOK.NEW))!;
  const page = (await crystalPage(TOK.NEW, null, "30d"))!;
  check("Crystal Ball's page opens with Home's picks in Home's order", same(page.rows.slice(0, 3).map((r) => r.id), d0.picks.map((p) => p.co.id)) && same((page.todayMoves ?? []).slice(0, 3), d0.picks.map((p) => p.co.id)), [page.todayMoves, d0.picks.map((p) => p.co.id)]);
  check("todays_moves, the email and Slack read the same list", same(mv.wire.list.slice(0, 3).map((w) => w.id), d0.picks.map((p) => p.co.id)));
  check("the order's first key is one of Merlin's whole picks (RN_NEED), then the warm path, after the gates", (() => {
    const x = { id: "a", rec: { id: "a", engagements: [], cells: {} }, facts: {}, row: null, way: { kind: "none" }, opp: { parts: [], strong: 0 }, k: 0 } as never as Parameters<typeof F3.f3Order>[0];
    const [plain, warm, pick] = [F3.f3Order(x, null, "lead"), F3.f3Order({ ...x, warm: true }, null, "signal"), F3.f3Order({ ...x, pick: 1 }, null, "signal")];
    return pick[0] > warm[0] && warm[0] === plain[0] && warm[1] > plain[1];
  })());
  const wk = (await crystalPage(TOK.NEW, null, "7d"))!;
  check("this week's count is exactly the list See all opens", d0.market.week === wk.rows.length && d0.market.listed === wk.rows.length && D.signalsButton(d0.market) === `See all ${wk.rows.length} signals`, [d0.market, wk.rows.length]);
  const in7 = new Set((await radarView(TOK.NEW, null, undefined, "7d"))!.rows.map((r) => r.id));
  check("the last 7 days list holds only what the range holds, today's moves included", wk.rows.every((r) => in7.has(r.id)));

  /* ---------- add, undo, not now ---------- */
  console.log("\nAdd to pipeline, Undo, Not now");
  const [p1, p2] = d0.picks;
  await act("NEW", { type: "pipeline.add", companyIds: [p1.co.id], from: "crystal" });
  const d1 = await day("NEW");
  const added = d1.picks.find((p) => p.co.id === p1.co.id)!;
  check("added: the row stays in its place and says so", d1.picks.length === 3 && d1.picks[0].co.id === p1.co.id && added.state === "added" && !!added.entry, d1.picks.map((p) => [p.co.name, p.state]));
  check("added: it leads Your targets, tagged today", d1.targets[0]?.co.id === p1.co.id && d1.targets[0].added === "Added today" && d1.targets.length === 2, d1.targets.map((t) => [t.co.name, t.added]));
  check("added: its way in is the person they know there", d1.targets[0].way?.kind === "intro" && d1.targets[0].way.button === "Ask Priya" && d1.targets[0].way.nodes.length === 3, d1.targets[0].way);
  check("added: the Target stage holds it, from Crystal Ball, with nothing sent", at(d1, "reach").includes(p1.co.name) && (await PA.pipelineViewFor(TOK.NEW))!.entries.find((e) => e.company === p1.co.id)?.source === "crystal");
  await counted("after adding", d1);
  check("what the page shows at once is what the server says next", (() => {
    const o = D.after(d0, { t: "add", id: p1.co.id });
    return D.dayHead({ ...o, targets: [] }) === D.dayHead({ ...d1, targets: [] }) && same(names(o.targets), names(d1.targets)) && same(at(o, "reach"), at(d1, "reach")) && D.pipelineHead(o.pipeline) === D.pipelineHead(d1.pipeline) && same(o.picks.map((p) => p.state), d1.picks.map((p) => p.state));
  })());
  check("added: it is no longer a move anywhere else, and no fourth slides in", !(await movesFor(TOK.NEW))!.wire.list.some((w) => w.id === p1.co.id) && (await movesFor(TOK.NEW))!.wire.list.length === 2);
  await act("NEW", { type: "pipeline.remove", id: added.entry! });
  const d2 = await day("NEW");
  check("Undo: the pick is open again in its place, out of the targets and the pipeline", same(d2.picks.map((p) => [p.co.id, p.state]), d0.picks.map((p) => [p.co.id, p.state])) && same(names(d2.targets), names(d0.targets)) && same(at(d2, "reach"), at(d0, "reach")));
  await act("NEW", { type: "move", id: p2.co.id, op: "snooze", gone: true });
  const d3 = await day("NEW");
  check("Not now: the next ranked company takes its place, and nothing joins the pipeline", d3.picks.length === 3 && !d3.picks.some((p) => p.co.id === p2.co.id) && d3.picks.some((p) => !d0.picks.some((q) => q.co.id === p.co.id)) && same(at(d3, "reach"), at(d0, "reach")), names(d3.picks));
  check("Not now is the snooze, never the pipeline's Not now", (await PA.pipelineViewFor(TOK.NEW))!.counts.notnow === 0);
  await act("NEW", { type: "move", id: p1.co.id, op: "snooze", gone: true });
  const d3b = await day("NEW");
  check("Not now on the day's freshest company too: the list fills again from what Crystal Ball holds", d3b.picks.length === 3 && !d3b.picks.some((p) => p.co.id === p1.co.id), names(d3b.picks));
  await act("NEW", { type: "move", id: p1.co.id, op: "undo" });
  await act("NEW", { type: "move", id: p2.co.id, op: "undo" });
  check("and it comes back on Undo", same(names((await day("NEW")).picks), names(d0.picks)));
  for (const p of d0.picks) await act("NEW", { type: "pipeline.add", companyIds: [p.co.id], from: "crystal" });
  const d4 = await day("NEW");
  const l00 = await day("CAL");
  check("all three added: the headline is true, the picks stay to undo", d4.picks.every((p) => p.state === "added") && / next\.$/.test(D.dayHead(d4)) && D.dayHead({ ...d4, pipeline: l00.pipeline }) === "Today's companies are in your pipeline. Write to them next." && d4.targets.length === 4, D.dayHead(d4));

  /* ---------- a first note ---------- */
  console.log("\nA target's first note");
  const way = src("app/post/ui3/HomeLoop.tsx");
  const before = (await PA.pipelineViewFor(TOK.NEW))!.entries.find((e) => e.company === p1.co.id)!;
  const { wayIn } = await import("../lib/paths/ways");
  const v = (await wayIn(TOK.NEW, p1.co.id)) as { routes: { id: string }[] };
  check("the draft is written from the route the card shows", v.routes.some((r) => r.id === d4.targets.find((t) => t.co.id === p1.co.id)?.way?.route));
  check("reading the way in and its draft moves nothing", (await PA.pipelineViewFor(TOK.NEW))!.entries.find((e) => e.company === p1.co.id)!.stage === "reach" && before.stage === "reach");
  const go = way.slice(way.indexOf("const go = () => {"), way.indexOf("return (", way.indexOf("const go = () => {")));
  const NS = src("app/post/ui3/NextStepSheet.tsx");
  check("opening the sheet saves nothing: Home opens the one next step every page opens, which asks before it records anything", /setAsk\(true\)/.test(go) && !/pipeline/.test(go) && /<NextStepSheet id=\{t\.co\.id\}/.test(way) && !/pipeline\.sent/.test(way) && /<DraftSheet/.test(NS) && /onSent=\{\(\) => void markRoute/.test(NS), go);
  check("each target says where it is and what moves it, on the send and never on the tap", D.targetMoves("Halcyon Freight", { button: "Ask Priya" } as never) === "Halcyon Freight moves to Sent once you ask." && D.targetMoves("Halcyon Freight", { button: "Write to Lena" } as never) === "Halcyon Freight moves to Sent once you send it." && D.targetMoves("Halcyon Freight", { button: "Find who decides" } as never) === null);
  await act("NEW", { type: "pipeline.sent", companyId: p1.co.id, from: "network", intro: true, to: { name: "Priya Raman", role: "Account Manager" }, mark: true });
  const d5 = await day("NEW");
  check("an ask marked sent: out of Your targets, into Sent, and the pick says it was asked", !d5.targets.some((t) => t.co.id === p1.co.id) && at(d5, "sent").includes(p1.co.name) && ((x) => x?.state === "moved" && !!x.asked)(d5.picks.find((p) => p.co.id === p1.co.id)) && !d5.follow.length, [at(d5, "sent"), at(d5, "reach"), d5.follow]);
  check("and the page shows the same the moment they say so", (() => {
    const o = D.after(d4, { t: "asked", entry: d4.targets.find((t) => t.co.id === p1.co.id)!.entry });
    return same(at(o, "sent"), at(d5, "sent")) && same(names(o.targets), names(d5.targets));
  })());
  {
    // Three business days on, the ask is a row to nudge, on the day Merlin named.
    const later = Date.now() + 6 * 86_400_000;
    const f = (await homeDay(TOK.NEW, "UTC", later))!.follow.find((x) => x.kind === "intro");
    check("days later the ask is a row: who was asked and when, with a nudge", !!f && /^Asked Priya, 6 days ago$/.test(f.why) && f.button === "Nudge Priya" && f.act === "note" && f.hide === "later", f);
  }
  const x0 = await day("CAL");
  const lena = x0.targets.find((t) => t.way?.button === "Write to Lena")!;
  await act("CAL", { type: "pipeline.sent", companyId: lena.co.id, from: "network", to: { name: "Lena Ortiz", role: "CRO" }, mark: true });
  const x1 = await day("CAL");
  check("a note to who decides, marked sent: into Sent", !x1.targets.some((t) => t.entry === lena.entry) && at(x1, "sent").includes(lena.co.name));
  await counted("after a note", d5);

  /* ---------- a year in ---------- */
  console.log("\nA member a year in");
  const l0 = await day("LONG");
  await counted("a year in", l0, "LONG");
  const kinds = l0.follow.map((f) => f.kind);
  check("a reply first, then late, the most days first, then today, then the rest", kinds[0] === "replied" && same(l0.follow.slice(1, 4).map((f) => f.late), [18, 5, 4]) && l0.follow[4]?.why === "Due today" && kinds.at(-1) === "intro", l0.follow.map((f) => [f.kind, f.title, f.why]));
  check("the headline counts the whole list, and nothing else", D.followHead(l0.follow) === `${l0.follow.length} things need you.` && l0.follow.length === 7 && D.followHead(l0.follow.slice(1)) === "6 things need you.", D.followHead(l0.follow));
  check("an ask that was sent says who was asked and when, and offers Later", l0.follow.some((f) => f.why === "Asked Sam, 8 days ago" && f.button === "Nudge Sam" && f.hide === "later"), l0.follow.filter((f) => f.kind === "intro"));
  check("the late rows are Pipeline's late deals, one test for late", same(l0.follow.filter((f) => f.late).map((f) => f.entry).sort(), M.lateShown((await PA.pipelineViewFor(TOK.LONG))!.entries, l0.day).map((r) => r.id).sort()));
  check("a reply waits with the way to answer it", l0.follow.some((f) => f.title === "Rhea Stone at Quarry Analytics replied" && f.why === "Replied yesterday" && f.button === "Reply to Rhea"));
  check("an intro ask nobody answered shows after 3 business days, on its deal or alone, once", l0.follow.filter((f) => f.kind === "intro").length === 2 && !l0.follow.some((f) => /Cal Reed/.test(f.title)), l0.follow.filter((f) => f.kind === "intro").map((f) => f.title));
  check("with no calendar Merlin asks whether they met, only where the next step was the meeting", l0.follow.filter((f) => f.kind === "meet").map((f) => f.title).join() === "Did you meet Ken Oduya at Pinecrest Labs?", l0.follow.filter((f) => f.kind === "meet"));
  const c0 = await day("CAL");
  check("with a calendar connected, the meeting question never shows", (await PA.pipelineViewFor(TOK.CAL))!.sees.calendar === true && !c0.follow.some((f) => f.kind === "meet" || /Did you meet/.test(f.title)), c0.follow.map((f) => f.kind));
  check("the first target is the one added last, and four stay behind See all", same(l0.targets.map((t) => t.added.startsWith("Added ")), [true, true, true, true]) && [...l0.targets].every((t, k, a) => !k || a[k - 1].day >= t.day), l0.targets.map((t) => [t.co.name, t.day]));
  check("each way in is the best there is: a fractional there, who decides and is known, who decides", same(l0.targets.map((t) => t.way?.kind), ["intro", "know", "write", "intro"]) && l0.targets[1].way?.head === "You know the CRO directly.", l0.targets.map((t) => [t.way?.kind, t.way?.head, t.way?.button]));
  check("every way's button names the action in two to four words", l0.targets.every((t) => ((n) => n >= 2 && n <= 4)(t.way!.button.split(" ").length)));
  check("a company with nobody on file: an honest find, never a made-up person", ((w) => w.kind === "find" && !!w.href && w.nodes.length === 2)(bestWay("Ashgrove Works", { routes: [], locked: false }, "Sales")));
  check("a locked company's ways in open with it, and it is not named", ((w) => w.kind === "locked" && !w.nodes.length && !w.href)(bestWay(null, { routes: [], locked: true }, "Sales")));

  console.log("\nMoney is only what the member typed");
  const deals = l0.pipeline.flatMap((s) => (s.key === "won" ? [] : s.deals));
  check("the total is the sum of what they typed", D.worth(deals) === 6000 + 8000 + 5000 + 9000 + 7000 + 12000 && D.pipelineHead(l0.pipeline) === "$47K a month in your pipeline.", D.pipelineHead(l0.pipeline));
  check("a deal with no value has none, and Add value lists every one of them", D.unvalued(l0.pipeline).length === deals.filter((x) => x.value === null).length && D.unvalued(l0.pipeline).length === 7, D.unvalued(l0.pipeline).map((x) => x.name));
  check("Won counts real terms only, and says when there are none", D.wonWords(l0.pipeline) === "$9K a month won" && D.stageMoney(l0.pipeline[5]) === "$9K a month, 1 without terms", D.stageMoney(l0.pipeline[5]));
  const none = l0.pipeline.map((s) => ({ ...s, deals: s.deals.map((x) => ({ ...x, value: null })) }));
  check("nothing typed: the headline drops the money and no $0 is ever printed", D.pipelineHead(none) === "13 companies in your pipeline." && D.wonWords(none) === null && !none.some((s) => /\$0/.test(D.stageMoney(s) ?? "")) && D.stageMoney(l0.pipeline.find((s) => s.key === "proposal")!) === "$12K a month" && D.stageMoney({ key: "won", deals: [] }) === null);
  const v0 = D.unvalued(l0.pipeline)[0];
  await act("LONG", { type: "pipeline.value", id: v0.entry, value: 4000 });
  const l1 = await day("LONG");
  check("Add value: the total moves by exactly that, on the page and on the server", D.worth(l1.pipeline.flatMap((s) => (s.key === "won" ? [] : s.deals))) === 51000 && same(D.after(l0, { t: "value", id: v0.entry, amount: 4000 }).pipeline, l1.pipeline), D.pipelineHead(l1.pipeline));
  check("the closest deal lands in the next stage", same(D.landsNext(l1.pipeline), { stage: "won", name: "Birchwood Tech" }));
  check("all with a value: the same words", D.pipelineHead(l1.pipeline.map((s) => ({ ...s, deals: s.deals.map((x) => ({ ...x, value: 1000 })) }))) === "$13K a month in your pipeline.");

  console.log("\nAct and hide");
  const top = l1.follow[1];
  await act("LONG", { type: "pipeline.followed", id: top.entry });
  const l2 = await day("LONG");
  check("a follow-up sent: the row leaves and the next moves up", !l2.follow.some((f) => f.entry === top.entry) && l2.follow[1].key === l1.follow[2].key && l2.follow.length === l1.follow.length - 1, l2.follow.map((f) => f.key));
  await act("LONG", { type: "pipeline.hideLate", ids: [l2.follow[1].entry!] });
  const l3 = await day("LONG");
  check("Hide on a deal: gone here; the deal is still late on Pipeline", l3.follow.length === l2.follow.length - 1 && M.lateShown((await PA.pipelineViewFor(TOK.LONG))!.entries, l3.day).length === l3.follow.filter((f) => f.late).length);
  const lone = l3.follow.find((f) => f.hide === "row")!;
  await act("LONG", { type: "pipeline.hideRow", key: lone.key });
  const l4 = await day("LONG");
  check("Hide on an ask with no deal: gone, and still gone on the next read", !l4.follow.some((f) => f.key === lone.key) && l4.follow.length === l3.follow.length - 1);
  await act("LONG", { type: "pipeline.hideRow", key: lone.key, undo: true });
  check("Undo brings it back", (await day("LONG")).follow.some((f) => f.key === lone.key));
  check("a row key that isn't one is refused", await act("LONG", { type: "pipeline.hideRow", key: "<script>" }).then(() => false, () => true));
  const meet = l4.follow.find((f) => f.kind === "meet")!;
  await act("LONG", { type: "pipeline.move", id: meet.entry, stage: "meeting" });
  const l5 = await day("LONG");
  check("Yes, we met: the deal is at Meeting and the question is gone", at(l5, "meeting").includes("Pinecrest Labs") && !l5.follow.some((f) => f.kind === "meet"));
  check("and the page showed the same the moment it was tapped", (() => {
    const o = D.after(l4, { t: "followed", key: meet.key, to: "meeting" });
    return same(at(o, "meeting").sort(), at(l5, "meeting").sort()) && same(at(o, "replied"), at(l5, "replied")) && D.pipelineHead(o.pipeline) === D.pipelineHead(l5.pipeline);
  })());
  await counted("after a day's work", l5, "LONG");

  /* ---------- proposals out ---------- */
  console.log("\nDeals with a proposal out");
  const { followOf } = await import("../lib/dayList");
  const pv = structuredClone((await PA.pipelineViewFor(TOK.CAL))!);
  const pr = pv.entries.find((e) => e.stage === "proposal")!;
  const paper = (o: object) => ({ ...pv, entries: [{ ...pr, paper: { kind: "proposal", id: "pr1", title: "x", state: "", tone: "live", log: [], sentAt: new Date(Date.now() - 6 * 86_400_000).toISOString(), openedAt: null, opens: 0, signedAt: null, ...o } }], intros: [] }) as never;
  const rows = (o: object, off: string[] = []) => followOf(paper(o), new Map(), today, Date.now(), { off: new Set(off), cases: [] });
  const opened = rows({ openedAt: new Date().toISOString(), opens: 2 });
  check("a proposal opened today is a row, with a follow-up", opened.length === 1 && opened[0].kind === "event" && opened[0].title === "Birchwood Tech opened your proposal" && opened[0].why === "Opened today" && opened[0].act === "note", opened);
  // Yesterday's open: one three days old is another row, "has not signed" (the date was fixed, and this failed from Dec 24, 2026 on).
  const openedOn = new Date(Date.now() - 86_400_000).toISOString();
  check("hidden, that open stays hidden; a new open shows again", rows({ openedAt: openedOn, opens: 2 }).some((r) => r.key.endsWith(openedOn)) && !rows({ openedAt: openedOn, opens: 2 }, ["paper:" + pr.id + "|opened|" + openedOn]).some((r) => r.key.endsWith(openedOn)) && opened[0].hide === "row");
  const sign = rows({ tone: "you", signedAt: new Date().toISOString() });
  check("signed by the client: it waits on the member, at the top", sign[0]?.kind === "sign" && sign[0].button === "Countersign it" && sign[0].act === "paper");
  check("never opened after a while: said as it is", rows({})[0]?.title === "Birchwood Tech has not opened your proposal", rows({})[0]);

  /* ---------- intro asks, a failed pipeline, coming back ---------- */
  console.log("\nAnswers, nudges and coming back");
  const { draftFollowUp } = await import("../lib/pipelineNote");
  const F = (extra: object) => draftFollowUp({ to: "Marisol Vega", company: "Alder Systems", stage: "sent", channel: "email", days: 18, follow: 0, me: { first: "Jordan", name: "Jordan Loopmade", fn: "Sales" }, story: null, ...extra } as never);
  const nudged = F({ nudge: true });
  check("a late follow-up always has a draft, short and claiming nothing new", !nudged.gate && nudged.body.startsWith("Hi Marisol,") && /following up on my note about Alder Systems/.test(nudged.body) && nudged.body.length < 260 && !/[\u2014\u2013]/.test(nudged.body) && !!F({}).gate, nudged.body);
  check("and one for an ask", /following up on my ask about Alder Systems/.test(F({ nudge: true, channel: "intro" }).body));
  check("Home's sheet asks for it, with Later beside it", /<FollowUpSheet/.test(way) && /nudge = true/.test(src("app/post/FollowUpSheet.tsx")) && /onLater=\{f\.hide === "later"/.test(way) && />\s+Later\s+</.test(src("app/post/FollowUpSheet.tsx")));
  const late2 = (await day("CAL")).follow.find((f) => f.kind === "late")!;
  await act("CAL", { type: "pipeline.snooze", id: late2.entry!, tomorrow: true });
  check("Later: due again tomorrow", (await PA.pipelineViewFor(TOK.CAL))!.entries.find((e) => e.id === late2.entry)?.due === new Date(Date.parse(l0.day) + 86_400_000).toISOString().slice(0, 10), [l0.day, late2]);
  check("every Home sends tomorrow, and a Not now for good", !/me\.home4 \? \{ (tomorrow|gone)/.test(src("app/post/ui3/HomeLoop.tsx")) && /tomorrow: true/.test(src("app/post/ui3/HomeLoop.tsx")) && /op: "snooze", gone: true/.test(src("app/post/ui3/HomeLoop.tsx")));
  check("Later: the row goes until its new day, on Pipeline too", !(await day("CAL")).follow.some((f) => f.entry === late2.entry) && !M.lateShown((await PA.pipelineViewFor(TOK.CAL))!.entries, l0.day).some((r) => r.id === late2.entry));
  const pv2 = structuredClone((await PA.pipelineViewFor(TOK.AWAY))!);
  const sam = pv2.intros.find((i) => i.who === "Sam Whitlow")!;
  const ans = (waiting: boolean) => followOf(pv2, new Map(), today, Date.now(), { off: new Set(), cases: [], answers: new Map([[sam.id, { at: new Date(Date.now() - 86_400_000).toISOString(), conversation: "cv9", waiting }]]) });
  const said = ans(true);
  check("the one asked wrote back: next after a reply, and read, never called a yes", ((k) => k > 0 && said.slice(0, k).every((f) => f.kind === "replied") && said[k].act === "chat" && said[k].ref === "cv9" && said[k].button === "Read the answer")(said.findIndex((f) => f.title === "Sam Whitlow answered your intro ask")) && !said.some((f) => /Nudge Sam/.test(f.button)), said.map((f) => f.title));
  check("answered back by the member: the row is done", !ans(false).some((f) => /Sam Whitlow (answered|has not)/.test(f.title)));
  const gone = new Date(Date.now() - 30 * 86_400_000).toISOString();
  // Two companies, on three days' lines: one was sent on one day and has a new role on a later one, and is counted once.
  const aw = (await homeDay(TOK.AWAY, "UTC", Date.now(), gone))!;
  check("back after 30 days: one line of what really changed, each a true count", D.awayWords(aw.away) === "While you were away: 2 replies, 1 meeting, 2 new companies." && aw.away!.companies === (await radarView(TOK.AWAY))!.days.filter((d) => d.day >= gone.slice(0, 10)).reduce((n, d) => n + (d.once ?? 0), 0), aw.away);
  check("...and the days add up to more than that: the same company on two of them", (await radarView(TOK.AWAY))!.days.reduce((n, d) => n + d.companies, 0) === aw.away!.companies + 1);
  check("back after 13 days, or on a first visit, or with nothing changed: no line", (await homeDay(TOK.AWAY, "UTC", Date.now(), new Date(Date.now() - 13 * 86_400_000).toISOString()))!.away === null && aw !== null && (await day("AWAY")).away === null && D.awayWords({ days: 20, replies: 0, meetings: 0, companies: 0 }) === null);

  /* ---------- 4. Your Fractional Network ---------- */
  console.log("\nYour Fractional Network");
  const nt = l0.network!;
  check("the headline counts the cards, five at most", D.networkHead(nt.connect.length) === "4 fractionals to connect with this week." && nt.connect.length === 4, nt.connect.map((p) => p.head));
  check("each has one true reason, the closest to a target first", same(nt.connect.map((p) => p.head), ["Owen works with Ashgrove Works now.", "Maya worked at Brightline Health.", "Theo and Dana both worked at Cedarrow Stack.", "Nadia serves the same buyers as you."]) && same(nt.connect.map((p) => p.sub), ["Ashgrove Works is one of your targets.", "You have no warm path there yet.", "You know Dana.", "Nadia covers RevOps. You cover Sales."]), nt.connect);
  check("never he or she", !/\b(he|she|him|her|his|hers)\b/i.test(nt.connect.map((p) => `${p.head} ${p.sub}`).join(" ")));
  check("someone they talk with already is not a stranger to connect with", !nt.connect.some((p) => /Dana Whitmade|Marcus|Elise|Leah/.test(p.name)));
  check("who accepted the invite, newest first, then who wrote", same(nt.joins.map((j) => [j.first, j.kind]), [["Marcus", "accepted"], ["Elise", "accepted"], ["Leah", "asks"]]) && D.joinsHead(nt.joins) === "2 people accepted your invite." && D.joinsHead(nt.joins.slice(2)) === "1 fractional wrote to you." && D.joinsHead([...nt.joins, { kind: "request" }]) === "1 fractional wants to connect." && !!nt.joins[2].chat, nt.joins);
  check("one pod: two people they know, three functions", D.podTitle(nt.pod!) === "You, Dana and Marcus would make a good pod." && new Set([nt.pod!.fn, ...nt.pod!.who.map((w) => w.fn)]).size === 3, nt.pod);
  await T.perform(TOK.LONG, { type: "message.connect", memberId: nt.joins[0].id, text: "Good to see you here." } as never);
  check("Message, sent: the row is done", !(await day("LONG")).network!.joins.some((j) => j.first === "Marcus"));
  const PE = await import("../lib/peers");
  await act("LONG", { type: "pipeline.add", companyIds: [idOf("Mapleton Cloud")] });
  const keptNet = JSON.stringify((await day("LONG")).network);
  PE.forgetTies();
  await act("LONG", { type: "pipeline.remove", id: (await PA.pipelineViewFor(TOK.LONG))!.entries.find((e) => e.company === idOf("Mapleton Cloud"))!.id });
  await act("LONG", { type: "pipeline.add", companyIds: [idOf("Mapleton Cloud")] });
  check("the ties kept across a tap are the ones worked out again", keptNet === JSON.stringify((await day("LONG")).network));
  const other = JSON.stringify((await day("NEW")).network);
  const nw = (await day("NEW")).network!;
  check("someone who is the way in on a target card above is never offered again below", (await day("NEW")).targets.some((t) => t.way?.button === "Say hello to Dana") && !nw.connect.some((p) => p.first === "Dana") && nw.connect.length === 5, nw.connect.map((p) => p.name));
  check("another member's invites, conversations and pod stay theirs", !/accepted|asks|Leah/.test(other) && (await day("NEW")).network!.pod === null);
  {
    const [seedNow, stNow] = await Promise.all([T.loadSeed(), T.loadState()]);
    // A card's Connect asks on Merlin (owner, Dec 23, 2026): no message, no email, and the card says so after a reload.
    const { loadState } = await import("../lib/table");
    const chats = async () => (await loadState()).conversations?.reduce((n, c) => n + 1 + c.messages.length, 0) ?? 0;
    let calls = 0;
    const was = globalThis.fetch;
    globalThis.fetch = (async () => (calls++, new Response("{}", { status: 200 }))) as typeof fetch;
    const c0 = await chats();
    const who = nw.connect[1];
    const ans = (await T.perform(TOK.NEW, { type: "grow.connect", member: who.id } as never, BASE)) as { connect?: string };
    const n1 = (await day("NEW")).network!;
    check("Connect on a card: a request, no chat, no email", ans.connect === "asked" && (await chats()) === c0 && calls === 0, { ans, calls });
    check("the card stays where it was, and reads Request sent after a reload", same(n1.connect.map((x) => [x.id, !!x.asked]), nw.connect.map((x) => [x.id, x.id === who.id])), n1.connect);
    const theirs = seedNow.members.find((m) => T.tableInternals.pubId(m.id) === who.id)?.token ?? "";
    {
      const mine = T.tableInternals.pubId(T.memberByToken(seedNow, TOK.NEW, stNow)!.id);
      const row = (await homeDay(theirs, "UTC"))?.network;
      check("they see the request in their list, never as a suggestion too", !!row?.joins.some((j) => j.kind === "request" && j.id === mine) && !row.connect.some((x) => x.id === mine), row);
      await T.perform(theirs, { type: "grow.connectNo", member: mine } as never, BASE);
      check("their Not now changes nothing here, and they are not offered the member again", same((await day("NEW")).network!.connect, n1.connect) && !(await homeDay(theirs, "UTC"))?.network?.connect.some((x) => x.id === mine));
    }
    globalThis.fetch = was;
  }
  check("nobody is told what a stranger's own contacts, targets or pipeline hold", !/Marisol|Juniper Grid|Alder/.test(other + JSON.stringify(nt)));
  {
    await T.tableInternals.mutate((s) => ((s.profiles.mem_loop_owen!.fractionals = false), (s.namesHidden ??= []).push("mem_loop_maya"), (s.profiles.mem_loop_maya!.nameHidden = true)));
    const after = (await day("LONG")).network!;
    check("out of the directory, or their name hidden: never shown, never named in a reason", !after.connect.some((p) => /Owen|Maya/.test(`${p.name}${p.head}${p.sub}`)), after.connect.map((p) => p.head));
  }

  /* ---------- the shared world is not worked out again for a tap ---------- */
  console.log("\nA tap on Home costs its member's own work");
  const WO = await import("../lib/paths/world");
  const w1 = WO.worldOf(await T.loadSeed(), await T.loadState());
  await act("CAL", { type: "pipeline.add", companyIds: [idOf("Mapleton Cloud")], from: "crystal" });
  await act("CAL", { type: "pipeline.remove", id: (await PA.pipelineViewFor(TOK.CAL))!.entries.find((e) => e.company === idOf("Mapleton Cloud"))!.id });
  check("adding a target and undoing it keep the world Warm Paths reads", WO.worldOf(await T.loadSeed(), await T.loadState()) === w1);
  const touched = new Set<string>();
  const live = await T.loadState();
  const traced = new Proxy(live, { get: (o, k) => (typeof k === "string" && touched.add(k), Reflect.get(o, k)), ownKeys: (o) => (touched.add("*"), Reflect.ownKeys(o)) });
  const w2 = WO.worldOf(await T.loadSeed(), traced);
  check("and it reads none of what it is carried across", w2 !== w1 && w2.seats.size === w1.seats.size && touched.size > 0 && ![...touched].some((k) => k === "*" || WO.WORLD_BLIND.has(k)), [...touched]);

  // The companies a contact's company is matched against, carried the same way: the one worked out anew, and it reads none of the same.
  const dir1 = WO.directoryOf(await T.loadSeed(), await T.loadState());
  await act("CAL", { type: "follow", companyId: idOf("Mapleton Cloud"), on: true });
  const dir2 = WO.directoryOf(await T.loadSeed(), await T.loadState());
  touched.clear();
  const dir3 = WO.directoryOf(await T.loadSeed(), new Proxy(await T.loadState(), { get: (o, k) => (typeof k === "string" && touched.add(k), Reflect.get(o, k)), ownKeys: (o) => (touched.add("*"), Reflect.ownKeys(o)) }));
  const flat = (d: typeof dir1) => JSON.stringify([[...d.bySite], [...d.byName]]);
  check("the companies a contact is matched against are carried across someone's follow, the same as worked out anew", dir2 === dir1 && dir3 !== dir1 && dir1.byName.size > 0 && flat(dir3) === flat(dir1) && ![...touched].some((k) => k === "*" || WO.WORLD_BLIND.has(k)), [...touched]);

  // The directory's base, the same way; and both across a visit, which moves only when a member came.
  const FR = await import("../lib/fractionals");
  const seedNow = await T.loadSeed();
  const b0 = FR.baseOf(seedNow, await T.loadState());
  const w0 = WO.worldOf(seedNow, await T.loadState());
  const [calId] = [T.memberByToken(seedNow, TOK.CAL, await T.loadState())!.id];
  await T.tableInternals.mutate((s) => ((s.seen[calId] = new Date(Date.now() - 1000).toISOString()), ((s.visitDays ??= {})[calId] = { n: 9, last: "2026-01-01" })));
  await T.tableInternals.mutate((s) => (s.seen[calId] = new Date().toISOString()));
  check("a visit by someone who came before keeps the world and the directory", FR.baseOf(seedNow, await T.loadState()) === FR.baseOf(seedNow, await T.loadState()) && WO.worldOf(seedNow, await T.loadState()) === w0 && FR.baseOf(seedNow, await T.loadState()) === b0);
  const baseRead = new Set<string>();
  const live2 = await T.loadState();
  const fresh = FR.baseOf(seedNow, new Proxy(live2, { get: (o, k) => (typeof k === "string" && baseRead.add(k), Reflect.get(o, k)), ownKeys: (o) => (baseRead.add("*"), Reflect.ownKeys(o)) }));
  check("the directory reads none of what it is carried across", baseRead.size > 0 && ![...baseRead].some((k) => k === "*" || FR.BASE_BLIND.has(k)), [...baseRead].filter((k) => k === "*" || FR.BASE_BLIND.has(k)));
  check("a directory carried is the one worked out again", JSON.stringify(fresh) === JSON.stringify(FR.baseOf(seedNow, live2)));
  await T.tableInternals.mutate((s) => (s.seen.mem_loop_never_came = new Date().toISOString()));
  check("someone's first visit ever works both out again: they may be in the directory now", FR.baseOf(seedNow, await T.loadState()) !== b0 && WO.worldOf(seedNow, await T.loadState()) !== w0);

  /* ---------- Free, the trial, nothing ---------- */
  console.log("\nFree, the trial and an empty day");
  const f0 = await day("FREE");
  const wire = JSON.stringify(f0);
  check("Free sees fractionals to connect with, and no company of theirs that is locked", !!f0.network?.connect.length && f0.network.connect.every((p) => /serves the same buyers|open to referrals/.test(p.head)), f0.network?.connect.map((p) => p.head));
  const leaked = [...PICKABLE, ...DEALS].filter(([, n]) => wire.includes(n as string) || wire.toLowerCase().includes(String(n).toLowerCase().replace(/[^a-z]+/g, ""))).map((x) => x[1]);
  check("Free gets one pick, described, that opens free", f0.picks.length === 1 && f0.picks[0].can === "open-free" && f0.picks[0].co.name === null && /^This company /.test(f0.picks[0].head) && !!f0.picks[0].facts && f0.more > 0, f0.picks);
  check("Free's answer holds no name, website, link or person of a locked company", !leaked.length && !/https?:|\.example|Marshmade|Brandmade|Priya|jobs\./i.test(wire), leaked);
  check("the headline is Free's own day", D.dayHead(f0) === "1 company to target today.");
  await act("FREE", { type: "unlock", entity: "company", id: f0.picks[0].co.id, field: "identity", from: "crystal" });
  const f1 = await day("FREE");
  check("opened: the same company, named, ready to add", f1.picks.length === 1 && f1.picks[0].co.id === f0.picks[0].co.id && f1.picks[0].co.name === "Northwind Labs" && f1.picks[0].can === "add", f1.picks);
  await act("FREE", { type: "pipeline.add", companyIds: [f1.picks[0].co.id], from: "crystal" });
  const f2 = await day("FREE");
  check("added: Free's day holds it alone, no second company", f2.picks.length === 1 && f2.picks[0].state === "added" && f2.targets.length === 1);
  const others = PICKABLE.filter((x) => x[1] !== "Northwind Labs").map((x) => x[1]).filter((n) => JSON.stringify(f2).includes(n));
  check("and nothing else is named", !others.length, others);
  const t0 = await day("TRIAL");
  check("the trial names its picks and opens each as it is added", t0.picks.length === 3 && t0.picks.every((p: DayPick) => p.can === "open-add" && !!p.co.name && p.co.locked));
  const e0 = await day("CALM");
  check("nothing to do: every section is empty and the headline is still true", !e0.picks.length && !e0.targets.length && !e0.follow.length && !D.hasPipeline(e0.pipeline) && e0.market.week === 0 && e0.network === null && D.dayHead(e0) === "You're all caught up today." && D.emptyDay(e0) && !D.emptyDay(l0), [D.dayHead(e0), e0.market]);
  const s0 = await day("DAY1");
  DAY1_CO = idOf("Brightline Health");
  await act("DAY1", { type: "pipeline.add", companyIds: [idOf("Brightline Health")], from: "crystal" });
  const s1 = await day("DAY1");
  check("the first target ever: the headline is that company, then why now, who to write to, and the day's others", D.dayHead(s0) === "3 companies to target today." && D.dayHead(s1) === `Your first target is ${s1.targets[0].co.name}.` && /^Next, (ask|write to) .+\.$/.test(D.nextWords(s1.targets[0].way!)) && /^Brightline Health /.test(s1.targets[0].why ?? "") && D.morePicks(s1.picks) === "2 more companies fit you today.", [D.dayHead(s1), s1.targets[0]]);
  // A second target the same day, a note out, or a deal closed before: no longer the first target's page.
  check("the first target's page is only for the first: two targets, a closed deal or a note out go back to the loop", !!D.firstTarget(s1) && !D.firstTarget({ ...s1, targets: [s1.targets[0], s1.targets[0]] }) && !D.firstTarget({ ...s1, closed: true }) && !D.firstTarget(D.after(s1, { t: "sent", entry: s1.targets[0].entry })) && D.firstTarget(D.after(s0, { t: "add", id: DAY1_CO }))?.co.name === "Brightline Health");
  const HP = await import("../app/post/ui3/homePlan");
  const J = await import("../app/post/journey");
  check("whatever order the steps were done in, a target turns Home to the loop", HP.pathLeads({ next: "start" }) && !HP.pathLeads({ next: "start", target: true }) && !HP.pathLeads({ next: "slack" }));
  const jr = J.journeySteps({ started: { note: false, network: false, pipeline: true } } as never, new Set(), { targets: 1 });
  check("and the next step is that company: write to them, before Slack or invites", jr.next?.key === "draft" && jr.steps.find((x) => x.key === "slack")!.done === false && J.journeySteps({ started: { note: false, network: false } } as never).next?.key === "slack", jr.next);
  check("each other day has its own true sentence", D.dayHead({ ...l0, picks: [] }) === "No new companies today." && D.dayHead({ ...e0, follow: l0.follow }) === "Your follow-ups come first today." && D.dayHead({ ...e0, ready: false }) === "Tell Merlin your function to see who to target." && D.dayHead({ ...e0, pipeline: l0.pipeline }) === "Your pipeline is up to date today.");
  check("signed out: no day", (await homeDay("nobody-at-all")) === null);
  check("another member's day never holds these deals", !JSON.stringify(t0).includes("Marisol") && !JSON.stringify(e0).includes("Marisol"));

  /* ---------- the page's rules, in its source ---------- */
  console.log("\nThe page draws, never ranks");
  const loop = src("app/post/ui3/HomeLoop.tsx");
  const home = src("app/post/ui3/Home.tsx");
  check("no sort, no rank and no filter of the day's lists in the page", !/\.sort\(|oppRank|rankFirstThree|marketFunnel/.test(loop) && !/day\.(picks|targets|follow)\.filter/.test(loop));
  check("each section is drawn only with something in it", ["nums[0] ? <Picks", "nums[1] ? <Follow", "nums[2] ? <Targets", "net ? <Network", "nums[4] ? <Pipeline", "connect.length ? (", "joins.length ? (", "pod ? <PodPick"].every((x) => loop.includes(x)));
  check("the pipeline not loading is said on the first screens too, never a calm page", /noPipe && !pipe \?/.test(home) && /Your deals didn&apos;t load\./.test(home) && /const pipe = await pipelineViewFor\(token, nowMs\);\s*if \(!pipe\) return null;/.test(src("lib/dayList.ts")));
  check("loading is bones, with no words and no number", ((b) => !/\{?day\.|\d+ (companies|targets|things)|Nothing/.test(b) && /data-day-loading/.test(b))(loop.slice(loop.indexOf("function DayBones"))));
  check("a day that failed is one line with Try again", /DAY_FAILED = "Your day didn't load\."/.test(loop) && /Try again/.test(loop));
  check("the old Home is gone: no best move, no Needs you today, no funnel, no practice, no Warm Paths card, no skip card", !/FirstMove|Needs you today|MarketCard|h-glance|cbprev|nextmove|SkipCard|h-today/.test(home));
  check("an empty day says why from the member's own data, with one real action", D.emptyWords(0).button === "Widen ideal client" && D.emptyWords(null).go === "ideal" && D.emptyWords(12).line === "12 companies match most of your ideal client." && D.emptyWords(12).button === "See all 12" && [0, null, 1, 12].every((n) => ((w) => w >= 2 && w <= 4)(D.emptyWords(n).button.split(" ").length)));
  check("under the loop every card is one quiet row that opens in place", /<PathRow carded=/.test(home) && ["trial", "pod", "confirm", "map", "pro", "free"].every((n) => home.includes(`<Fold name="${n}"`)) && !home.includes("trial-started") && /See all steps/.test(src("app/post/ui3/Journey.tsx")));
  void P;
}

/* ---------- the page, in a browser ---------- */

/* eslint-disable @typescript-eslint/no-explicit-any */
let DAY1_CO = "";
async function inBrowser() {
  console.log("\nThe page");
  globalThis.fetch = realFetch;
  if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) return check("a build to serve (npm run build)", false);
  const BASE = `http://localhost:${PORT}`;
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", TZ: "UTC", ...worldEnv(served, BASE), ...(process.env.RN_ULTRA ? { RN_ULTRA: process.env.RN_ULTRA } : {}), ...(process.env.RN_PROPOSALS ? { RN_PROPOSALS: process.env.RN_PROPOSALS } : {}) };
  const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  server.stdout?.on("data", (x) => (log += x));
  server.stderr?.on("data", (x) => (log += x));
  process.on("exit", () => server.kill("SIGTERM"));
  try {
    let up = false;
    for (let i = 0; i < 80 && !up; i++) (await new Promise((r) => setTimeout(r, 500)), (up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)));
    if (!up) return check(`the server started on ${PORT}`, false, log.slice(-900));
    const req = createRequire(import.meta.url);
    const { chromium } = ((): any => {
      try {
        return req("playwright");
      } catch {
        return req(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
      }
    })();
    const browser = await chromium.launch();
    const errors: string[] = [];
    const open = async (k: Who, w: number, o: { route?: (c: any) => Promise<void> } = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, timezoneId: "UTC", ...(w < 500 ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
      await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: BASE }]);
      // tsx names the functions it hands the page with a helper the page doesn't have.
      await ctx.addInitScript("window.__name = (f) => f;");
      await o.route?.(ctx);
      const p = await ctx.newPage();
      p.on("pageerror", (e: Error) => errors.push(`${k} ${w}: ${e.message}`));
      p.on("response", (r: any) => r.status() >= 500 && errors.push(`${k} ${w}: ${r.status()} ${r.url()}`));
      await p.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
      return { ctx, p };
    };
    const ready = (p: any) => p.waitForSelector("[data-day-head]", { timeout: 40_000 });
    const shot = async (p: any, name: string) => {
      if (!SHOTS) return;
      mkdirSync(SHOTS, { recursive: true });
      // The page scrolls inside its frame on a desktop: the whole of it in one picture.
      const was = p.viewportSize();
      const h = await p.evaluate(() => Math.max(...[...document.querySelectorAll<HTMLElement>("main, .m-main, body")].map((x) => x.scrollHeight + Math.max(0, x.getBoundingClientRect().top))));
      if (was.width >= 800) await p.setViewportSize({ width: was.width, height: Math.min(4000, Math.ceil(h) + 8) });
      await p.waitForTimeout(900);
      await p.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
      await p.setViewportSize(was);
    };
    /** The same state on a phone, for the pictures. */
    const phone = async (k: Who, name: string) => {
      if (!SHOTS) return;
      const x = await open(k, 390);
      await ready(x.p);
      await x.p.waitForLoadState("networkidle").catch(() => {});
      await shot(x.p, name);
      await x.ctx.close();
    };
    const read = (p: any) =>
      p.evaluate(() => {
        const n = (sel: string, at: string) => Number(document.querySelector(sel)?.getAttribute(at) ?? 0);
        const t = (sel: string) => (document.querySelector(sel) as HTMLElement | null)?.innerText.replace(/\s+/g, " ").trim() ?? null;
        return {
          head: t("[data-day-head]"),
          picks: [...document.querySelectorAll<HTMLElement>("[data-pick]")].map((x) => [x.dataset.pick, x.dataset.pickState]),
          targets: n("[data-day-targets]", "data-day-targets"),
          cards: [...document.querySelectorAll<HTMLElement>("[data-target]")].map((x) => x.dataset.target),
          targetsHead: t("#dl-targets"),
          follow: n("[data-day-follow]", "data-day-follow"),
          followRows: document.querySelectorAll("[data-follow]").length,
          followHead: t("#dl-follow"),
          stages: Object.fromEntries([...document.querySelectorAll<HTMLElement>("[data-stage]")].map((x) => [x.dataset.stage, Number(x.dataset.stageN)])),
          pipeHead: t("#dl-pipe"),
          market: Number(/\d+/.exec(t("[data-market-all]") ?? "")?.[0] ?? 0),
          netHead: t("#dl-net"),
          people: document.querySelectorAll("[data-connect]").length,
          text: document.querySelector<HTMLElement>("main")!.innerText,
        };
      });

    // Every width: no sideways scroll, 44px taps, one column on a phone in the owner's order.
    for (const w of [390, 820, 1280, 1800]) {
      const { ctx, p } = await open("LONG", w);
      await ready(p);
      await p.waitForTimeout(600);
      const g = await p.evaluate(() => {
        const de = document.documentElement;
        const box = (s: string) => document.querySelector(s)?.getBoundingClientRect();
        const tops = ["#dl-picks", "#dl-follow", "#dl-targets", "#dl-net", "#dl-pipe"].map((s) => box(s)!);
        const small = [...document.querySelectorAll<HTMLElement>(".dl button, .dl a")].filter((b) => b.getClientRects().length && !b.closest(".dl-logos") && b.getBoundingClientRect().height < 43.5).map((b) => `${b.innerText.slice(0, 24)} ${Math.round(b.getBoundingClientRect().height)}`);
        const cards = [...document.querySelectorAll("[data-target]")].map((x) => Math.round(x.getBoundingClientRect().top));
        const cut = [...document.querySelectorAll<HTMLElement>(".dl .m-btn, .dl h2, .dl h3, .dl .dl-in")].filter((b) => b.getClientRects().length && b.scrollWidth > b.clientWidth + 1).map((b) => b.innerText.slice(0, 30));
        // A word split over two lines in a way in ("Whitm / ade").
        const split = [...document.querySelectorAll<HTMLElement>(".dl-chain b, .dl-chain small, .dl-co b, .dl-who b")].flatMap((b) => {
          const t = b.firstChild as Text;
          return [...(t?.data ?? "").matchAll(/\S+/g)].filter((m) => {
            const r = document.createRange();
            r.setStart(t, m.index!);
            r.setEnd(t, m.index! + m[0].length);
            return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1;
          }).map((m) => m[0]);
        });
        return { split, sw: de.scrollWidth, cw: de.clientWidth, y: tops.map((t) => Math.round(t.top)), x: tops.map((t) => Math.round(t.left)), small, cards, cut };
      });
      check(`${w}: no sideways scroll, nothing cut off`, g.sw <= g.cw && !g.cut.length, g);
      check(`${w}: no word in a way in is split over two lines`, !g.split.length, g.split);
      if (w < 1100) check(`${w}: one column, 1 to 5 in order`, g.y.every((y: number, k: number) => !k || y > g.y[k - 1]), g.y);
      else {
        check(`${w}: Follow up beside Crystal Ball, then the targets, the network and the pipeline across the page`, g.x[1] > g.x[0] && Math.abs(g.y[0] - g.y[1]) < 12 && g.y[2] > g.y[1] && g.y[3] > g.y[2] && g.y[4] > g.y[3], g);
        check(`${w}: the three target cards sit on one row`, new Set(g.cards).size === 1, g.cards);
      }
      const net = await read(p);
      check(`${w}: the network's count is its cards`, net.netHead === "4 fractionals to connect with this week." && net.people === (w === 390 ? 2 : 4), [net.netHead, net.people]);
      if (w === 390) {
        const at390 = await p.evaluate(() => ({ h: document.querySelector("[data-home-loop]")!.getBoundingClientRect().height, targets: document.querySelectorAll("[data-target]").length, people: document.querySelectorAll("[data-connect]").length }));
        check("390: a long-time member's page is under 4,000 px, two targets and two fractionals first", at390.h < 4000 && at390.targets === 2 && at390.people === 2, at390);
        await shot(p, "3-long-time-phone");
        await p.click("[data-targets-all]");
        await p.click("[data-connect-all]");
        check("390: See all opens the rest in place", (await p.locator("[data-target]").count()) === 4 && (await p.locator("[data-connect]").count()) === 4 && p.url().replace(/[?#].*/, "") === `${BASE}/`);
      }
      if (w < 500) check(`${w}: every tap is 44px`, !g.small.length, g.small);
      if (w === 820) await shot(p, "3-long-time-820");
      if (w === 1280) await shot(p, "3-long-time-desktop");
      if (w === 1800) await shot(p, "3-long-time-1800");
      await ctx.close();
    }

    // Left open overnight: the page reads the new day by itself at the member's own midnight, and asks nothing before it.
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "America/New_York" });
      await ctx.addCookies([{ name: "rn_table", value: TOK.CALM, url: BASE }]);
      await ctx.addInitScript("window.__name = (f) => f;");
      const p = await ctx.newPage();
      await p.clock.install({ time: new Date("2026-12-23T04:50:00Z") });
      let reads = 0;
      let zone = "";
      // The page's clock is made up, so the answer is dated by it.
      await p.route(/[?&]home=1/, async (r: any) => {
        reads++;
        zone = new URL(r.request().url()).searchParams.get("tz") ?? "";
        const got = await r.fetch();
        const now = await p.evaluate(() => Date.now());
        await r.fulfill({ response: got, json: { ...(await got.json()), day: new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(new Date(now)) } });
      });
      await p.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await ready(p);
      await p.waitForLoadState("networkidle").catch(() => {});
      await p.clock.runFor(8 * 60_000);
      await p.waitForTimeout(500);
      const before = reads;
      // To half a minute past midnight, then time for the answer: the page's minutes pass in a blink here.
      await p.clock.runFor(Date.parse("2026-12-23T05:00:30Z") - (await p.evaluate(() => Date.now())));
      await p.waitForTimeout(3000);
      const after = reads;
      await p.clock.runFor(30 * 60_000);
      await p.waitForTimeout(500);
      check("left open past midnight, Home reads the new day once by itself, and nothing before or after", before >= 1 && after === before + 1 && reads === after && zone === "America/New_York", { before, after, reads, zone });
      await ctx.close();
    }

    // Add, targets, sent: on a phone and a desktop, each on its own member so both start fresh.
    const loop = async (k: Who, w: number, tag: string) => {
      const { ctx, p } = await open(k, w);
      await ready(p);
      await p.waitForLoadState("networkidle").catch(() => {});
      const a = await read(p);
      if (k === "NEW") {
        await shot(p, `1-new-day-${tag}`);
        await phone(k, "1-new-day-phone");
        // The path under the loop is one row; its steps open in place.
        const row = p.locator('[data-fold="path"]');
        check("under the loop the path is one row with its count, the next step and its button", /^\d+ of 11 done/.test((await row.innerText()).trim()) && (await row.locator("[data-fold-act]").count()) === 1 && (await row.boundingBox())!.height < 90 && !(await p.locator("[data-journey]").isVisible()));
        await row.locator("[data-fold-more]").click();
        check("See all steps opens the list in place", await p.locator("[data-journey] [data-step]").first().isVisible());
        await shot(p, "9-all-steps-open-desktop");
        await row.locator("[data-fold-more]").click();
        const one = await p.evaluate(() => ({ card: document.querySelector("[data-target]")!.getBoundingClientRect().width, list: document.querySelector(".dl-cards")!.getBoundingClientRect().width, chain: document.querySelector("[data-target] .dl-chain")!.getBoundingClientRect(), head: document.querySelector("[data-target] .dl-h3")!.getBoundingClientRect() }));
        check("one target takes the whole row, its way in beside what to do", Math.abs(one.card - one.list) < 2 && one.head.left > one.chain.right && Math.abs(one.head.top - one.chain.top) < 20, one);
      }
      check(`${tag}: the page says what it shows`, a.head === "5 companies to target today." && a.picks.length === (w > 640 ? 5 : 3) && a.targetsHead.startsWith(`${a.targets} `) && a.cards.length === Math.min(w < 500 ? 2 : 3, a.targets) && a.targets === a.stages.reach, a);
      const id = a.picks[0][0];
      await p.click(`[data-pick="${id}"] [data-pick-add]`);
      const at1 = await p.waitForFunction((x: string) => document.querySelector(`[data-pick="${x}"]`)?.getAttribute("data-pick-state") === "added" && document.querySelector("[data-target]")?.getAttribute("data-target") === x, id, { timeout: 2_000 }).then(() => true, () => false);
      check(`${tag}: Add to pipeline turns the row and leads Your targets at once`, at1);
      await p.waitForSelector(`[data-target="${id}"] [data-target-go]`, { timeout: 15_000 });
      const b = await read(p);
      check(`${tag}: every count moved together`, b.targets === a.targets + 1 && b.stages.reach === a.stages.reach + 1 && b.targetsHead.startsWith(`${b.targets} `) && b.picks.length === a.picks.length, [a, b].map((x) => [x.targets, x.stages, x.targetsHead]));
      if (k === "NEW") {
        await shot(p, `2-after-adding-${tag}`);
        await phone(k, "2-after-adding-phone");
        const two = await p.evaluate(() => {
          const xs = [...document.querySelectorAll("[data-target]")];
          const list = document.querySelector(".dl-cards")!.getBoundingClientRect();
          return { right: Math.abs(xs[1].getBoundingClientRect().right - list.right), gaps: xs.map((x) => x.querySelector(".dl-moves")!.getBoundingClientRect().top - x.querySelector(".dl-h3")!.getBoundingClientRect().bottom), btn: xs.map((x) => Math.round(x.querySelector("[data-target-go]")!.getBoundingClientRect().top)) };
        });
        check("two targets share the row, with no gap over the small line and their buttons level", two.right < 2 && two.gaps.every((g) => g <= 16) && two.btn[0] === two.btn[1], two);
      }
      // Undo, then add again.
      await p.waitForSelector(`[data-pick="${id}"] [data-pick-undo]:not([disabled])`, { timeout: 15_000 });
      await p.click(`[data-pick="${id}"] [data-pick-undo]`);
      const undone = await p.waitForFunction(([x, n]: [string, number]) => document.querySelector(`[data-pick="${x}"]`)?.getAttribute("data-pick-state") === "open" && !document.querySelector(`[data-target="${x}"]`) && Number(document.querySelector('[data-stage="reach"]')?.getAttribute("data-stage-n")) === n, [id, a.stages.reach], { timeout: 4_000 }).then(() => true, () => false);
      check(`${tag}: Undo takes it out of the targets and the pipeline`, undone);
      await p.waitForTimeout(800);
      await p.click(`[data-pick="${id}"] [data-pick-add]`);
      await p.waitForSelector(`[data-target="${id}"] [data-target-go]`, { timeout: 15_000 });
      // Open the draft and close it: nothing moves.
      const c0 = await read(p);
      await p.waitForLoadState("networkidle").catch(() => {});
      await p.click(`[data-target="${id}"] [data-target-go]`);
      const sheet = await p.waitForSelector('[role="dialog"]', { timeout: 15_000 }).then(() => true, () => false);
      check(`${tag}: the action opens Merlin's own draft`, sheet && /Priya/.test(await p.locator('[role="dialog"]').first().innerText()));
      if (k === "NEW") await shot(p, `2-draft-open-${tag}`);
      await p.keyboard.press("Escape");
      await p.waitForSelector('[role="dialog"]', { state: "detached", timeout: 5_000 }).catch(() => {});
      await p.waitForTimeout(700);
      const c1 = await read(p);
      check(`${tag}: opening the draft and closing it marks nothing sent`, c1.stages.sent === c0.stages.sent && c1.targets === c0.targets, [c0.stages, c1.stages]);
      // Copy the note: the page asks, and nothing moves until they say so.
      await p.click(`[data-target="${id}"] [data-target-go]`);
      await p.waitForSelector('[role="dialog"]', { timeout: 15_000 });
      await p.locator('[role="dialog"] button', { hasText: "Copy note" }).first().click();
      const asked = await p.waitForSelector('[role="dialog"] [data-sent-ask]', { timeout: 8_000 }).then(() => true, () => false);
      const c2 = await read(p);
      check(`${tag}: a copied note is not a sent one: the sheet asks`, asked && c2.stages.sent === c1.stages.sent && c2.targets === c1.targets && !/Marked as contacted|Moved to Sent/.test(c2.text), [asked, c2.stages]);
      if (k === "NEW") await shot(p, `2-did-you-send-${tag}`);
      await p.click('[role="dialog"] [data-sent-notyet]');
      await p.waitForTimeout(300);
      await p.keyboard.press("Escape");
      await p.waitForSelector('[role="dialog"]', { state: "detached", timeout: 5_000 }).catch(() => {});
      check(`${tag}: Not yet leaves it where it was`, (await read(p)).stages.sent === c1.stages.sent);
      // Mark as sent: the deal moves stage and place.
      await p.click(`[data-target="${id}"] [data-target-go]`);
      await p.waitForSelector('[role="dialog"]', { timeout: 15_000 });
      await p.locator('[role="dialog"] button', { hasText: "Mark as sent" }).first().click();
      const gone = await p.waitForFunction((x: string) => !document.querySelector(`[data-target="${x}"]`) && document.querySelector(`[data-pick="${x}"]`)?.getAttribute("data-pick-state") === "moved", id, { timeout: 10_000 }).then(() => true, () => false);
      await p.waitForTimeout(1500);
      const c3 = await read(p);
      check(`${tag}: an ask marked sent leaves Your targets, says Intro requested, and moves to Sent`, gone && c3.stages.sent === c1.stages.sent + 1 && c3.stages.reach === c1.stages.reach - 1 && c3.targets === c1.targets - 1 && /Intro requested/.test(c3.text), [c3.cards, c3.stages, c3.picks]);
      await ctx.close();
    };
    await loop("NEW", 1280, "desktop");
    await loop("CAL", 390, "phone");

    // Not now, hide, and a refusal, on the member a year in.
    {
      const { ctx, p } = await open("LONG", 1280);
      await ready(p);
      await p.waitForLoadState("networkidle").catch(() => {});
      const a = await read(p);
      await p.click(`[data-pick="${a.picks[0][0]}"] [data-pick-notnow]`);
      const next = await p.waitForFunction(([x, n]: [string, number]) => !document.querySelector(`[data-pick="${x}"]`) && document.querySelectorAll("[data-pick]").length === n, [a.picks[0][0], 4], { timeout: 15_000 }).then(() => true, () => false);
      // Their 15 deals and the five shown are every company here: nobody is left to take its place.
      check("Not now: it goes, and the rest stay", next && a.picks.length === 5, (await read(p)).picks);
      const key = await p.getAttribute("[data-follow]", "data-follow-key");
      await p.click("[data-follow] [data-follow-hide]");
      const hid = await p.waitForFunction(([k, n]: [string, number]) => document.querySelector("[data-follow]")?.getAttribute("data-follow-key") !== k && Number(document.querySelector("[data-day-follow]")?.getAttribute("data-day-follow")) === n && document.querySelectorAll("[data-follow]").length === 4, [key, a.follow - 1], { timeout: 4_000 }).then(() => true, () => false);
      const lateKey = await p.getAttribute('[data-follow="late"]', "data-follow-key");
      await p.click('[data-follow="late"] [data-follow-go]');
      const draft = await p.waitForSelector("#fu-body", { timeout: 15_000 }).then((x: any) => x.inputValue(), () => "");
      check("Follow up on a late deal opens a usable draft, with Later beside it", /^Hi \w+,/.test(draft) && (await p.locator("[data-follow-later]").count()) === 1 && !/Nothing new to add/.test(await p.innerText("body")), draft);
      await shot(p, "6-late-follow-up-desktop");
      await p.click("[data-follow-later]");
      const waits = await p.waitForFunction((k: string) => !document.querySelector(`[data-follow-key="${k}"]`), lateKey, { timeout: 6_000 }).then(() => true, () => false);
      check("Later: the row waits for its new day", waits);
      a.follow = (await read(p)).follow + 1;
      check("Hide: the row goes, the next moves up, the count follows", hid, await read(p).then((x: any) => [x.follow, x.followRows, x.followHead]));
      // A save the server refuses.
      await p.route("**/api/table", (r: any) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Merlin could not save that. Try again."}' }) : r.continue()));
      const b = await read(p);
      const id = b.picks.find((x: string[]) => x[1] === "open")![0];
      await p.click(`[data-pick="${id}"] [data-pick-add]`);
      const back = await p.waitForFunction(([x, n]: [string, number]) => document.querySelector(`[data-pick="${x}"]`)?.getAttribute("data-pick-state") === "open" && Number(document.querySelector("[data-day-targets]")?.getAttribute("data-day-targets")) === n && /try again/i.test(document.body.innerText), [id, b.targets], { timeout: 15_000 }).then(() => true, () => false);
      check("a save that fails puts the page back and says so", back, await read(p).then((x: any) => [x.picks, x.targets]));
      errors.splice(0, errors.length, ...errors.filter((e) => !/500 .*\/api\/table$/.test(e)));
      await p.unroute("**/api/table");
      // The number and the list it opens.
      const n = b.market;
      await p.click("[data-market-all]");
      const listed = await p.waitForFunction((k: number) => new RegExp(`(^|\\D)${k}\\s+compan(y|ies) showing early signals`).test(document.body.innerText), n, { timeout: 20_000 }).then(() => true, () => false);
      check(`See all ${n} opens exactly those ${n} companies`, listed, (await p.evaluate(() => document.querySelector("main")?.textContent?.slice(0, 260))) ?? "");
      await ctx.close();
    }

    // The trial, before a target: the day's three, named, and never the older Save and Follow cards.
    for (const [w, tag] of [[1280, "desktop"], [390, "phone"]] as const) {
      const { ctx, p } = await open("TRIAL", w);
      await ready(p);
      await p.waitForLoadState("networkidle").catch(() => {});
      const x = await read(p);
      check(`the trial before a target ${tag}: the day's five with Add to pipeline (three first on a phone), no Save and no Follow`, x.picks.length === (w > 640 ? 5 : 3) && (await p.locator("[data-pick-add]").count()) === x.picks.length && !(await p.locator("main").getByRole("button", { name: /^(Save|Follow)$/ }).count()), x);
      await shot(p, `4-trial-${tag}`);
      await ctx.close();
    }
    // Day 1: nothing done but a target. The loop is Home, and the next step is that company.
    // Right after set-up, Connect Slack still open: straight to the day's three, the path one closed row that opens to the full list.
    const dayOne = async (p: any, tag: string) => {
      const x = await read(p);
      const row = p.locator('[data-fold="path"]');
      check(`right after set-up ${tag}: "5 companies to target today.", nothing held back, the path one closed row`, x.head === "5 companies to target today." && x.picks.length === (tag === "phone" ? 3 : 5) && !(await p.locator("[data-home-early]").count()) && /^3 of 11 done/.test((await row.innerText()).trim()) && !/opens as you go|After step/.test(x.text), [x.head, x.picks, await row.innerText().catch(() => "")]);
      const net = await p.evaluate(() => {
        const box = document.querySelector("[data-day-network]");
        const go = box?.querySelector(".dl-net-go");
        const top = (e: Element | null | undefined) => e?.getBoundingClientRect().top ?? -1;
        const textLeft = (e: Element | null | undefined) => (e ? e.getBoundingClientRect().left + parseFloat(getComputedStyle(e).paddingLeft) : -1);
        return box && go ? { after: top(go) > top(box.querySelector(".dl-people")), link: Math.round(textLeft(go.querySelector("[data-net-community]"))), edge: Math.round(textLeft(box)), btn: Math.round(go.querySelector("[data-net-invite]")!.getBoundingClientRect().left) } : null;
      });
      check(`right after set-up ${tag}: the people first, then See Community and Invite on the card's left edge`, !!net && net.after && Math.abs(net.link - net.edge) <= 2 && (tag !== "phone" || Math.abs(net.btn - net.edge) <= 2), net);
      await shot(p, `7-day-one-after-set-up-${tag}`);
      await row.locator("[data-fold-more]").click();
      check(`right after set-up ${tag}: See all steps opens the full list`, (await row.locator("[data-journey-step], .jr-row, li").count()) >= 8, await row.innerText());
    };
    {
      const { ctx, p } = await open("DAY1", 390);
      await ready(p);
      await p.waitForLoadState("networkidle").catch(() => {});
      await dayOne(p, "phone");
      await ctx.close();
    }
    for (const [w, tag] of [[1280, "desktop"], [390, "phone"]] as const) {
      const { ctx, p } = await open("DAY1", w);
      if (w === 1280) {
        await ready(p);
        await p.waitForLoadState("networkidle").catch(() => {});
        await dayOne(p, "desktop");
        const added = await p.evaluate(async (c: string) => (await fetch("/api/table", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: { type: "pipeline.add", companyIds: [c], from: "crystal" } }) })).status, DAY1_CO);
        check("Day 1: a target is added", added === 200, added);
        await p.reload({ waitUntil: "domcontentloaded" });
      }
      await ready(p);
      await p.waitForLoadState("networkidle").catch(() => {});
      const x = await read(p);
      check(`Day 1 ${tag}: the headline is the company they picked, its next step is the page, and nothing waits for step 8`, /^Your first target is .+\.$/.test(x.head ?? "") && x.cards.length === 1 && !x.picks.length && /Next, (ask|write to) /.test(x.text) && !/After step|Your first move|Added today/.test(x.text), [x.head, x.cards]);
      await shot(p, `7-day-one-first-target-${tag}`);
      await p.locator("[data-more-picks] button").click();
      check(`Day 1 ${tag}: See them opens the day's others in place`, (await p.locator("[data-pick]").count()) === (w > 640 ? 4 : 3) && !(await p.locator("[data-pick-state=added]").count()) && !(await p.locator("[data-more-picks]").count()));
      await ctx.close();
    }
    // Back after a month.
    {
      const { ctx, p } = await open("AWAY", 1280, { route: (c) => c.addInitScript(`try { if (!sessionStorage.getItem("b")) { sessionStorage.setItem("b", "1"); localStorage.setItem("tp_last_visit", ${JSON.stringify(new Date(Date.now() - 30 * 86_400_000).toISOString())}); } } catch {}`) });
      await ready(p);
      await p.waitForSelector("[data-day-away]", { timeout: 15_000 }).catch(() => {});
      check("back after a month: the first line says what changed", (await p.locator("[data-day-away]").innerText().catch(() => "")) === "While you were away: 2 replies, 1 meeting, 2 new companies." && !(await p.locator(".h-since").count()));
      await shot(p, "8-back-after-a-month-desktop");
      await ctx.close();
    }

    // Free, the empty day, loading and a failure.
    for (const [w, tag] of [[1280, "desktop"], [390, "phone"]] as const) {
      const { ctx, p } = await open("FREE", w);
      let sent = "";
      p.on("response", async (r: any) => /home=1/.test(r.url()) && (sent += await r.text().catch(() => "")));
      await ready(p);
      await p.waitForLoadState("networkidle").catch(() => {});
      const a = await read(p);
      const named = [...PICKABLE, ...DEALS].map((x) => x[1]).filter((x) => a.text.includes(x) || sent.includes(x as string));
      check(`Free ${tag}: one that opens free, the rest described, and no locked name anywhere on the page`, a.picks.length === (w > 640 ? 5 : 3) && a.head === "5 companies to target today." && (await p.locator("[data-pick-open]").count()) === 1 && !(await p.locator("[data-pick-add]").count()) && (await p.locator("[data-pick] [data-co-unlock]").allInnerTexts()).every((x: string) => /^Unlock company\s*3 credits$/.test(x.trim())) && (await p.locator("[data-pick] [data-co-unlock].m-btn-secondary").count()) === (w > 640 ? 4 : 2) && (await p.locator("[data-pick] .m-btn-primary").count()) === 1 && !named.length && !a.cards.length, [a.picks, named]);
      check(`Free ${tag}: "3 credits" stays inside its chip, and the chip inside its button`, await p.evaluate(() => {
        const chips = [...document.querySelectorAll<HTMLElement>("[data-pick] .co-cost")].filter((e) => e.getClientRects().length);
        return chips.length > 0 && chips.every((e) => { const c = e.getBoundingClientRect(), b = e.closest("button")!.getBoundingClientRect(); return e.scrollWidth <= e.clientWidth && c.height < 28 && c.left >= b.left + 6 && c.right <= b.right - 6; }) && document.documentElement.scrollWidth <= window.innerWidth;
      }));
      await shot(p, `4-free-${tag}`);
      if (w <= 640) {
        const btn = p.locator("[data-pick] [data-co-unlock]").first();
        const row = p.locator(`[data-pick="${await btn.evaluate((e: Element) => e.closest("[data-pick]")!.getAttribute("data-pick"))}"]`);
        const was = await row.innerText();
        await btn.click();
        await row.locator("[data-pick-add]").waitFor();
        const named = await row.innerText();
        await p.locator(".toasts").getByRole("button", { name: "Undo" }).click();
        const again = await row.locator("[data-co-unlock]").waitFor({ timeout: 8_000 }).then(() => true, () => false);
        check("Free: Unlock company names the row, and Undo locks it again within seconds, with no name", !/This company/.test(named) && again && (await row.innerText()) === was, [was, named, await row.innerText()]);
      }
      await ctx.close();
      const e = await open("CALM", w);
      await ready(e.p);
      await e.p.waitForLoadState("networkidle").catch(() => {});
      const x = await read(e.p);
      check(`an empty day ${tag}: the headline alone, no empty sections and no zeros`, x.head === "You're all caught up today." && ((n) => n > 0 && x.text.includes(`${n} companies match most of your ideal client.`) && x.text.includes(`See all ${n}`))(Number(await e.p.locator("[data-empty-go='fit']").getAttribute("data-empty-n"))) && !/move it to|Move to pipeline/i.test(x.text) && !x.picks.length && x.targetsHead === null && x.followHead === null && x.pipeHead === null && !x.market && !/\b0 (companies|targets|things)|\$0/.test(x.text), [x.head, x.text.slice(0, 200)]);
      await shot(e.p, `5-empty-${tag}`);
      const fits = Number(await e.p.locator("[data-empty-go='fit']").getAttribute("data-empty-n"));
      await e.p.click("[data-empty-go='fit']");
      const opened = await e.p.waitForSelector(`[data-market-list="target"] [data-list-n="${fits}"]`, { timeout: 20_000 }).then(() => true, () => false);
      check(`an empty day ${tag}: See all ${fits} opens exactly those ${fits}`, opened);
      await e.ctx.close();
    }
    {
      let hold!: () => void;
      const gate = new Promise<void>((r) => (hold = r));
      const { ctx, p } = await open("LONG", 1280, { route: (c) => c.route("**/api/table?home=1*", async (r: any) => (await gate, r.continue())) });
      await p.waitForSelector("[data-day-loading]", { timeout: 40_000 });
      await p.waitForTimeout(1500);
      const t = (await p.evaluate(() => document.querySelector<HTMLElement>(".dl")!.innerText)).trim();
      check("while the day loads: its shape, with no number and nothing said to be empty", t === "" , t);
      await shot(p, "5-loading-desktop");
      hold();
      check("and then the day", await ready(p).then(() => true, () => false));
      await ctx.close();
      const f = await open("LONG", 1280, { route: (c) => c.route("**/api/table?home=1*", (r: any) => r.fulfill({ status: 500, body: "{}" })) });
      await f.p.waitForSelector("[data-day-failed]", { timeout: 40_000 });
      check("a day that fails: one line with Try again", (await f.p.locator("[data-day-failed]").innerText()).replace(/\s+/g, " ") === "Your day didn't load. Try again");
      await shot(f.p, "5-failed-desktop");
      errors.splice(0, errors.length, ...errors.filter((e) => !/home=1/.test(e)));
      await f.ctx.close();
      // "Too many requests" for longer than the page's four quick tries, then a day that can't be read at all: Home comes by itself.
      const until = Date.now() + 25_000;
      let no = 0;
      const b = await open("LONG", 1280, { route: (c) => c.route(/\/api\/table\?(home|pipeline)=1/, (r: any) => (Date.now() < until ? (no++, r.fulfill({ status: 429, headers: { "retry-after": "5" }, json: { error: "slow" } })) : r.continue())) });
      const came = await b.p.waitForSelector("[data-day-head]", { timeout: 60_000 }).then(() => true, () => false);
      check("too many requests: Home comes by itself, asked for a few times and never in a storm", came && no > 1 && no <= 16, { came, no });
      await b.ctx.close();
      let down = true;
      const d = await open("LONG", 1280, { route: (c) => c.route("**/api/table?home=1*", (r: any) => (down ? r.fulfill({ status: 500, body: "{}" }) : r.continue())) });
      await d.p.waitForSelector("[data-day-failed]", { timeout: 40_000 });
      down = false;
      check("a day that failed comes by itself, with no tap", await d.p.waitForSelector("[data-day-head]", { timeout: 45_000 }).then(() => true, () => false));
      errors.splice(0, errors.length, ...errors.filter((e) => !/home=1/.test(e)));
      await d.ctx.close();
    }
    // A card's Connect, tapped on a phone and on a desktop: a request, in place, with no sheet, no message and no email.
    {
      const xs = [];
      for (const w of [390, 1440]) xs.push({ w, ...(await open("LONG", w)) });
      const cardOf = (p: any) => p.locator("[data-connect]").first();
      for (const { w, p } of xs) {
        await ready(p);
        await p.waitForTimeout(700);
        await cardOf(p).scrollIntoViewIfNeeded();
        check(`${w}: a suggested fractional's button reads Connect`, (await cardOf(p).getByRole("button").innerText()).trim() === "Connect");
        if (SHOTS) mkdirSync(SHOTS, { recursive: true });
        if (SHOTS) await p.locator("[data-day-network]").screenshot({ path: path.join(SHOTS, `6-connect-before-${w}.png`) });
      }
      for (const { w, p } of xs) {
        const sent: string[] = [];
        p.on("request", (q: any) => q.method() === "POST" && /\/api\/table/.test(q.url()) && sent.push(String(q.postData() ?? "")));
        const h0 = (await cardOf(p).boundingBox())!.height;
        await cardOf(p).getByRole("button").click();
        await cardOf(p).locator("[data-member-connect='asked']").waitFor({ timeout: 15_000 });
        const types = sent.flatMap((b) => /"type":"((?:grow|message|invite)[^"]*)"/.exec(b)?.[1] ?? []);
        check(`${w}: one tap: Request sent, in place, and nothing else went`, (await cardOf(p).locator("[data-member-connect]").innerText()).trim() === "Request sent" && same(types, ["grow.connect"]) && (await p.locator('[role="dialog"]').count()) === 0, types);
        check(`${w}: the card keeps its size, nothing cut off`, Math.abs((await cardOf(p).boundingBox())!.height - h0) < 4 && (await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)), [h0, await cardOf(p).boundingBox()]);
        if (SHOTS) await p.locator("[data-day-network]").screenshot({ path: path.join(SHOTS, `6-connect-after-${w}.png`) });
      }
      const re = await open("LONG", 1440);
      await ready(re.p);
      check("after a reload: still Request sent", (await cardOf(re.p).locator("[data-member-connect='asked']").count()) === 1);
      check("who wrote: Message, never Accept", /wrote to you/.test(await re.p.locator("[data-join='asks']").innerText()) && (await re.p.locator("[data-join='asks'] button").innerText()).trim() === "Message");
      await re.p.locator("[data-join='asks'] button").click();
      await re.p.getByText("Your fractional network", { exact: false }).first().waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
      check("it opens the chat they wrote in", /p=messages/.test(re.p.url()), re.p.url());
      for (const x of [...xs, re]) await x.ctx.close();
    }
    check("no page error and no 5xx", !errors.length, errors);
    await browser.close();
  } finally {
    server.kill("SIGTERM");
  }
}

void ID;
try {
  await inProcess();
  if (PORT) await inBrowser();
} catch (e) {
  check("the checks ran to the end", false, (e as Error).stack?.slice(0, 900));
}
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
