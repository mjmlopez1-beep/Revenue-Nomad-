/**
 * Undo in Pipeline puts back everything the tap changed: the stage, the next step and its day, the person, the follow-ups, the
 * price and terms, the seat, the log. On the Pipeline members have today and on the new one (outside audit, Dec 30, 2026, point 7:
 * a move taken back lost the day a follow-up was snoozed to, because Undo was a second move).
 *
 *   npx tsx scripts/test-pipe-undo.mts      in process, on scripts/homeLoopWorld.mts, everything made up. Exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import * as W from "./homeLoopWorld.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const dir = mkdtempSync(path.join(tmpdir(), "rn-pipe-undo-"));
const [T, ID, DAY] = [W.TOK.LONG, W.ID.LONG, 86_400_000];
const FILE = path.join(dir, "intel.json");
let passed = 0;
let failed = 0;
const check = (what: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${ok || got === undefined ? "" : `: ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
W.writeWorld(dir);
for (const k of W.WORLD_UNSET) delete process.env[k];
for (const k of ["RN_PIPE2", "RN_MONEY", "RN_BI", "DATABASE_URL"]) delete process.env[k];
Object.assign(process.env, W.worldEnv(dir), { RN_JOBS: "0" });
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const day = (n: number) => iso(t0 + n * DAY).slice(0, 10);
const STAGES = ["reach", "sent", "replied", "meeting", "proposal", "won", "lost", "notnow"] as const;
/** One deal at each stage, with everything a deal can hold. */
{
  const s = JSON.parse(readFileSync(FILE, "utf8"));
  const line = ["reach", "sent", "replied", "meeting", "proposal", "won"];
  const old = s.pipeline[ID].entries[0];
  const cos = JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8")).companies.map((c: any) => c.id);
  s.pipeline[ID].entries = STAGES.map((stage, i) => {
    const upTo = line.includes(stage) ? line.slice(0, line.indexOf(stage) + 1) : ["reach", "sent", "replied", stage];
    return {
      ...old,
      id: `pe_undo_${stage}`,
      companyId: cos[i],
      stage,
      dates: Object.fromEntries(upTo.map((x, k) => [x, iso(t0 - (20 - k) * DAY)])),
      via: Object.fromEntries(upTo.map((x) => [x, "you"])),
      due: ["lost", "notnow", "won"].includes(stage) ? null : day(11),
      follow: 2,
      lastOut: iso(t0 - 4 * DAY),
      to: { name: "Vera Tran", role: "CEO" },
      value: 9000,
      pitch: "Fractional VP Sales",
      seen: { seats: [] },
      notes: [{ at: iso(t0 - 3 * DAY), text: "Call Vera after the holidays" }],
      log: [{ at: iso(t0 - 4 * DAY), text: "Snoozed" }],
      ...(stage === "won" ? { won: { value: 9000, unit: "month", start: day(-10), at: iso(t0 - 5 * DAY) } } : {}),
      createdAt: iso(t0 - 30 * DAY),
      updatedAt: iso(t0 - 3 * DAY),
    };
  });
  writeFileSync(FILE, JSON.stringify(s));
}
const { performPipeline } = await import("../lib/pipelineActions.ts");
const { loadState } = await import("../lib/table.ts");
const { tableInternals: T_ } = await import("../lib/table.ts");
const DEALS = structuredClone(((await loadState()) as any).pipeline[ID].entries);
const entry = async (id: string) => structuredClone(((await loadState()) as any).pipeline[ID].entries.find((e: any) => e.id === id));
/** All of a deal but when it was last touched. */
const whole = (e: any) => JSON.stringify(Object.fromEntries(Object.entries(e ?? {}).filter(([k]) => k !== "updatedAt" && k !== "markUndo").sort(([a], [b]) => a.localeCompare(b))));
const tap = (a: any): Promise<any> => performPipeline(T, a).catch((e: Error) => ({ error: e.message }));
const differs = (a: any, b: any) => [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].filter((k) => k !== "updatedAt" && k !== "markUndo" && JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k])).map((k) => [k, a?.[k], b?.[k]]);

for (const p2 of [false, true]) {
  console.log(`\n${p2 ? "The new Pipeline" : "The Pipeline members have today"}`);
  if (p2) process.env.RN_PIPE2 = "1";
  await T_.mutate((d: any) => void (d.pipeline[ID].entries = structuredClone(DEALS)));
  const bad: unknown[] = [];
  let n = 0;
  for (const from of STAGES)
    for (const to of STAGES) {
      if (from === to || (p2 && from === "won" && (to === "lost" || to === "notnow"))) continue;
      const id = `pe_undo_${from}`;
      const was = await entry(id);
      const r = await tap({ type: "pipeline.move", id, stage: to, from });
      const moved = await entry(id);
      if (r.error || moved.stage === was.stage || !r.tap?.ids.includes(id)) {
        bad.push([from, to, r.error ?? "no Undo came with it"]);
        if (moved.stage !== was.stage) await tap({ type: "pipeline.move", id, stage: from, from: to });
        continue;
      }
      n++;
      const u = await tap({ type: "pipeline.unsent", id, ids: r.tap.ids, at: r.tap.at });
      const now = await entry(id);
      if (u.error || whole(now) !== whole(was)) bad.push([from, to, u.error ?? differs(was, now)]);
    }
  check(`every move taken back leaves the deal exactly as it was (${n})`, !bad.length && n > 50, bad.slice(0, 3));
  // The tester's own steps: Proposal, snoozed, back to Target, Undo.
  const id = "pe_undo_proposal";
  await tap({ type: "pipeline.snooze", id });
  const snoozed = await entry(id);
  const m = await tap({ type: "pipeline.move", id, stage: "reach", from: "proposal" });
  const u = await tap({ type: "pipeline.unsent", id, ids: m.tap?.ids, at: m.tap?.at });
  const back = await entry(id);
  check("snoozed, moved to Target, Undo: Proposal again, on the day it was snoozed to", back.stage === "proposal" && back.due === snoozed.due && back.log.length === snoozed.log.length, [snoozed.due, back.due, u]);
  check("...and it says where it went", u.message === "Moved back to Proposal.", u);
  // What the member did since stays.
  const m2 = await tap({ type: "pipeline.move", id, stage: "meeting", from: "proposal" });
  await tap({ type: "pipeline.note", id, text: "They want a call in February" });
  await tap({ type: "pipeline.unsent", id, ids: m2.tap?.ids, at: m2.tap?.at });
  const kept = await entry(id);
  check("a note written after the move stays", kept.stage === "proposal" && kept.notes.some((x: any) => x.text === "They want a call in February"), kept);
  // A second move takes the first one's Undo with it.
  const a = await tap({ type: "pipeline.move", id, stage: "meeting", from: "proposal" });
  await new Promise((r) => setTimeout(r, 5));
  const b = await tap({ type: "pipeline.move", id, stage: "replied", from: "meeting" });
  const late = await tap({ type: "pipeline.unsent", id, ids: a.tap?.ids, at: a.tap?.at });
  check("an old Undo never takes back a newer move", !!late.error && (await entry(id)).stage === "replied", late);
  await tap({ type: "pipeline.unsent", id, ids: b.tap?.ids, at: b.tap?.at });
}

console.log("\nEvery other tap on the new Pipeline that has an Undo, with Money on");
{
  process.env.RN_MONEY = "1";
  await T_.mutate((d: any) => void (d.pipeline[ID].entries = structuredClone(DEALS)));
  const P0 = "pe_undo_proposal";
  // A second person on the deal, and a client in Money whose agreement came with the won one.
  await T_.mutate((d: any) => {
    const by = (x: string) => d.pipeline[ID].entries.find((e: any) => e.id === x);
    by(P0).people = [{ id: "pp_undo_renee", name: "Renee Oduya", role: "COO" }];
    const won = by("pe_undo_won");
    d.money = { [ID]: { clients: [{ id: "mc_undo", name: "Alderbrook Labs", companyId: won.companyId, dealId: won.id, terms: [{ id: `mt_${won.id}`, kind: "monthly", cents: 900000, start: day(-10).slice(0, 7), deal: won.id, won: won.dates.won }] }] } };
  });
  const book = async () => structuredClone(((await loadState()) as any).money?.[ID]?.clients ?? []);
  const today = day(0);
  const P = "pe_undo_proposal";
  const M = "pe_undo_meeting";
  const taps: [string, any][] = [
    ["Snooze", { type: "pipeline.snooze", id: P }],
    ["Followed up", { type: "pipeline.followed", id: P }],
    ["Not now", { type: "pipeline.lose", id: P, stage: "notnow", backOn: day(40), today }],
    ["Lost", { type: "pipeline.lose", id: P, stage: "lost", why: "timing", backOn: day(60), today }],
    ["Remind me", { type: "pipeline.remind", id: P, day: day(20), text: "Ask about the budget", today }],
    ["The next call", { type: "pipeline.meet", id: M, day: day(6), time: "14:00", today }],
    ["How the call went", { type: "pipeline.call", id: M, how: "time", text: "They need a month", today, tap: "tap-call-0001" }],
    ["The price", { type: "pipeline.terms", id: P, amount: 12000, per: "month", start: day(30).slice(0, 7), months: 4, then: "monthly" }],
    ["The person", { type: "pipeline.person", id: P, name: "Marcus Bell", role: "CFO", tap: "tap-person-01" }],
    ["Another main person", { type: "pipeline.person", id: P, person: "pp_undo_renee", was: "Renee Oduya", main: true }],
    ["Won", { type: "pipeline.move", id: P, stage: "won", from: "proposal" }],
    ["Won, with a start day", { type: "pipeline.signed", id: P, start: day(3).slice(0, 7), today }],
    ["Won reopened", { type: "pipeline.reopen", id: "pe_undo_won", from: "won" }],
    ["Lost reopened", { type: "pipeline.reopen", id: "pe_undo_lost", from: "lost" }],
  ];
  // Priced and started first, so Won has something to bring to Money.
  await tap({ type: "pipeline.terms", id: P, amount: 9000, per: "month", start: day(1).slice(0, 7), months: 6, then: "monthly" });
  let had = 0;
  for (const [name, a] of taps) {
    const [was, money] = [await entry(a.id), await book()];
    const r = await tap(a);
    if (r.error || !r.tap) {
      const now = await entry(a.id);
      check(`${name}: has an Undo`, false, [r.error, differs(was, now)]);
      continue;
    }
    had++;
    const changed = whole(await entry(a.id)) !== whole(was) && (name !== "Won reopened" || JSON.stringify(await book()) !== JSON.stringify(money));
    const u = await tap({ type: "pipeline.unsent", id: a.id, ids: r.tap.ids, at: r.tap.at });
    const now = await entry(a.id);
    check(`${name}: taken back, the deal and Money are as they were`, changed && !u.error && whole(now) === whole(was) && JSON.stringify(await book()) === JSON.stringify(money), [u.error, changed, differs(was, now)]);
  }
  check("all of them were tried", had === taps.length, had);
  delete process.env.RN_MONEY;
}

for (const p2 of [false, true]) {
  console.log(`\nWhat a workflow began, ${p2 ? "the new Pipeline" : "the Pipeline members have today"}`);
  if (p2) process.env.RN_PIPE2 = "1";
  else delete process.env.RN_PIPE2;
  Object.assign(process.env, { RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "1" });
  const V = await import("../lib/workflows/v2.ts");
  const G = await import("../lib/workflows/graphRun.ts");
  const { tableInternals: X } = await import("../lib/table.ts");
  const node = (id: string, type: string, settings: any = {}) => ({ id, type, name: id, on: true, settings, pos: { x: 0, y: 0 } });
  const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, out: "main", to });
  await T_.mutate((d: any) => {
    d.pipeline[ID].entries = structuredClone(DEALS);
    d.workflows = { [ID]: { flows: [], runs: [], reminders: [{ id: "rem_other", wf: "wfg_undo", due: iso(t0 + 9 * DAY), line: "Another reminder", href: "/" }], drafts: [], keys: [], graphRuns: [], graphs: [{ id: "wfg_undo", name: "After a note", mode: "advanced", on: true, v: 1, createdAt: iso(t0), updatedAt: iso(t0), draft: null, history: [], live: { v: 1, at: iso(t0), nodes: [node("t", "trig.marked"), node("r", "act.remind", { days: 2 }), node("w", "logic.wait", { days: 3 }), node("b", "notify.bell", { text: "Three days on" })], edges: [edge("t", "r"), edge("r", "w"), edge("w", "b")] } }] } };
  });
  const own = async () => structuredClone(((await loadState()) as any).workflows[ID]);
  const e = await entry("pe_undo_reach");
  const r = await tap({ type: "pipeline.sent", companyId: X.pubId(e.companyId), channel: "email", to: { name: "Vera Tran" }, mark: true });
  const mid = await own();
  check("Mark as sent starts it: a reminder is set and the run waits", !!r.tap && mid.reminders.length === 2 && mid.graphRuns.at(-1)?.status === "waiting", [r.error, r.tap, mid.reminders, mid.graphRuns, V !== null && G !== null]);
  const u = await tap({ type: "pipeline.unsent", id: r.tap?.ids[0], ids: r.tap?.ids, at: r.tap?.at });
  const end = await own();
  check("Undo: the reminder is gone, the run stops, the other reminder stays", !u.error && end.reminders.length === 1 && end.reminders[0].id === "rem_other" && end.graphRuns.at(-1)?.status === "stopped" && !end.graphRuns.at(-1)?.wait, [u, end.reminders, end.graphRuns.at(-1)]);
  check("...and the deal is as it was", whole(await entry(e.id)) === whole(e), differs(e, await entry(e.id)));
  // Marked sent, then moved within the same minute: the Undo there is the move's, and the note is still sent.
  await T_.mutate((d: any) => {
    d.pipeline[ID].entries = structuredClone(DEALS);
    Object.assign(d.workflows[ID], { runs: [], keys: [], graphRuns: [] });
  });
  // Both taps fall in one minute of the clock, whenever this runs.
  while (Date.now() % 60_000 > 50_000) await new Promise((r) => setTimeout(r, 500));
  const r2 = await tap({ type: "pipeline.sent", companyId: X.pubId(e.companyId), channel: "email", to: { name: "Vera Tran" }, mark: true });
  const began = await own();
  await new Promise((r) => setTimeout(r, 5));
  const mv = await tap({ type: "pipeline.move", id: e.id, stage: "meeting", from: "sent" });
  const u2 = await tap({ type: "pipeline.unsent", id: e.id, ids: mv.tap?.ids, at: mv.tap?.at });
  const after = await own();
  check("marked sent, moved in the same minute, only the move undone: the deal is at Sent", !r2.error && !mv.error && !u2.error && (await entry(e.id)).stage === "sent" && String(r2.tap?.at).slice(0, 16) === String(mv.tap?.at).slice(0, 16), [r2.error, mv.error, u2, r2.tap, mv.tap]);
  check("...the note's reminder stays and its workflow still waits", began.reminders.length === 2 && after.reminders.length === 2 && after.graphRuns.at(-1)?.status === "waiting" && !!after.graphRuns.at(-1)?.wait, [began.reminders.length, after.reminders, after.graphRuns.at(-1)?.status]);
}

for (const p2 of [false, true]) {
  console.log(`\nMoved by hand, then the paper itself came in, ${p2 ? "the new Pipeline" : "the Pipeline members have today"}`);
  if (p2) process.env.RN_PIPE2 = "1";
  else delete process.env.RN_PIPE2;
  const { proposalToPipeline } = await import("../lib/proposals/pipelineHook.ts");
  for (const [stage, kind] of [["won", "signed"], ["lost", "declined"]] as const)
    for (const from of [{ document: { to: null } }, undefined]) {
      await T_.mutate((d: any) => void (d.pipeline[ID].entries = structuredClone(DEALS)));
      const id = "pe_undo_proposal";
      const e = await entry(id);
      const r = await tap({ type: "pipeline.move", id, stage, from: "proposal" });
      await T_.mutate((d: any) => void proposalToPipeline(d, ID, e.companyId, kind, new Date().toISOString(), from as any));
      const u = await tap({ type: "pipeline.unsent", id, ids: r.tap?.ids, at: r.tap?.at });
      check(`moved to ${stage} by hand, then ${kind} (${from ? "a contract" : "a proposal"}): Undo is gone and the deal stays`, !!r.tap && !!u.error && (await entry(id)).stage === stage, [r.error, u, (await entry(id)).stage]);
    }
}
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
