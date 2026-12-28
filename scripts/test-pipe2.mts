/**
 * The new Pipeline (RN_PIPE2, approved Dec 24, 2026): its rules and its actions, with no browser.
 *
 *   npx tsx scripts/test-pipe2.mts      exits 1 on any failure
 *
 *   1   Today: one ranked list with 0, 1, 40 and 500 deals, a worked Monday, a start month that passed, and every word on it
 *   2   the board, Closed, and a deal's own page, at every stage
 *   3   the days and months a member can pick: month ends, leap years, Sundays, the turn of the year, time zones
 *   4   what a proposal adds to the money engine (lib/money.ts)
 *   5   the switch off: nothing here can be asked for, and nothing new is on a deal
 *   6   the actions, each with Undo: a price, a win, a call, a reminder, people, notes, closing, clearing, "Already did it"
 *   7   every stage to every stage
 *   8   two tabs, a reminder on a deal that has since closed, a check-back on a company put in again
 *   9   what is private stays private: the connector, Google data deleted, what a refusal says
 *   10  "Already did it" on every kind of card, an introducer's answer, a contract on a deal while Contracts is coming soon
 *
 * In process, on scripts/homeLoopWorld.mts, on a clock of its own (Monday Dec 28, 2026, 10 AM in New York). Every company and
 * person is made up.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEALS, ID, TOK, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";
import type { PipelineEntry, PipelineRec, Stage } from "../lib/pipeline";
import type { Ctx, TodayCard } from "../lib/pipeToday";

const ROOT = path.resolve(import.meta.dirname, "..");
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 1200)}`}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/* A clock of its own: it only goes forward, and the member's day is read from it like any other. */
const RealDate = Date;
let clock = RealDate.UTC(2026, 11, 28, 15, 0);
class TestDate extends RealDate {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(clock);
  }
  static now() {
    return clock;
  }
}
globalThis.Date = TestDate as DateConstructor;
const DAY = 86_400_000;
const later = (ms: number) => (clock += ms);

const dir = mkdtempSync(path.join(tmpdir(), "rn-pipe2-"));
writeWorld(dir, clock);
Object.assign(process.env, worldEnv(dir));
for (const k of [...WORLD_UNSET, "RN_PIPE2", "RN_MONEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const P = await import("../lib/pipeline");
const TD = await import("../lib/pipeToday");
const N = await import("../lib/dealNext");
const M = await import("../lib/money");
const { setPlanShow } = await import("../lib/soon");
const { localDay } = await import("../lib/localDay");
const { centsOf, forMonths } = await import("../lib/priceTyped");
setPlanShow({ soon: ["proposals", "contracts"] as never });

/* ---------- made-up deals ---------- */

const MONDAY = "2026-12-28";
const at = (day: string, h = 15) => `${day}T${String(h).padStart(2, "0")}:00:00.000Z`;
const ctx = (today = MONDAY, o: Partial<Ctx> = {}): Ctx => ({ today, day: TD.dayReader("America/New_York"), ...o });
let seq = 0;
const LINE: Stage[] = ["reach", "sent", "replied", "meeting", "proposal", "won"];
/** One deal as the page has it. `on`: the day it came to its stage. */
function rec(name: string | null, stage: Stage, o: Partial<Omit<PipelineRec, "to">> & { on?: string; who?: string | null; role?: string | null } = {}): PipelineRec {
  const { on = "2026-12-20", who = null, role = null, ...rest } = o;
  const id = `d${++seq}`;
  const dates: PipelineRec["dates"] = { reach: at("2026-12-01"), ...(LINE.indexOf(stage) > 1 ? { sent: at("2026-12-10") } : {}), [stage]: at(on) };
  return {
    id, company: `co_${id}`, name, stage, channel: "email", to: { label: who ?? role ?? "them", name: who, role, google: false }, source: "record", merlinDefault: false, dates, via: {}, how: null,
    due: P.isOpen(stage) && stage !== "reach" ? "2026-12-31" : null, follow: 0, next: null, fix: [], notes: [], log: [], value: null, pitch: null, monthly: rest.value ?? 0, lastOut: at(on), sig: `s${id}`, createdAt: at("2026-12-01"), updatedAt: at(on), ...rest,
  } as unknown as PipelineRec;
}
const titles = (cards: TodayCard[]) => cards.map((c) => c.title);

/* ---------- 1. Today ---------- */
console.log("Today");
{
  const kestrel = rec("Kestrel Bio", "meeting", { who: "Priya Raman", role: "COO", meet: { day: MONDAY, time: "14:00", at: at("2026-12-20") }, due: MONDAY, value: 9000, remind: { day: MONDAY, text: "Send Priya the case study", at: at("2026-12-21") } });
  const harbor = rec("Harborline Data", "sent", { who: "Dana Whitfield", due: MONDAY, on: "2026-12-22" });
  const millbrook = rec("Millbrook AI", "lost", { on: "2026-11-28", backOn: MONDAY, lostWhy: "timing" });
  const juniper = rec("Juniper Field", "replied", { who: "Tom", waits: true, on: "2026-12-19" });
  const larkfield = rec("Larkfield Energy", "proposal", { who: "Marcus Bell", due: "2026-12-25", value: 12000, start: "2027-02", months: 6, on: "2026-12-14" });
  const targets = ["Alderbrook Labs", "Birchwell Software", "Coppervale Health", "Dunmere Freight", "Norwood Dental", "Pinecrest Labs", "Wexcombe Logistics"].map((n, i) => rec(n, "reach", { on: i < 5 ? "2026-12-02" : "2026-12-26" }));
  const quiet = rec("Harrow Foods", "sent", { due: "2026-12-30" });
  const deals = [quiet, ...targets, larkfield, juniper, millbrook, harbor, kestrel];
  const cards = TD.todayCards(deals, ctx());
  check(
    "a worked Monday: the call, the reminder and the check-back first, then who waits, then what is late, due and not started",
    same(cards.map((c) => [c.label, c.title]), [
      ["Today, 2 PM", "Call with Priya at Kestrel Bio."],
      ["Reminder", "Send Priya the case study."],
      ["Due today", "Check back with Millbrook AI."],
      ["Replied 9 days ago", "Juniper Field is waiting for you to write back."],
      ["Proposal, 3 days late", "Check in with Marcus at Larkfield Energy."],
      ["Sent, due today", "Follow up with Dana at Harborline Data."],
      ["Not started", "7 targets have no note yet."],
    ]),
    cards.map((c) => [c.label, c.title]),
  );
  check("...the headline counts every one, and three are shown first", TD.todayHead(cards.length) === "7 things to do today." && TD.TODAY_SHOWS === 3 && TD.todayHead(1) === "1 thing to do today.");
  check("...the approved buttons, word for word", same(cards.map((c) => c.taps.map((t) => t.t)), [["Open Kestrel Bio", "Change"], ["Draft a note", "Pick a day"], ["Draft a note", "Pick a day"], ["Reply to Tom", "Pick a day"], ["Draft check-in", "Pick a day"], ["Draft follow-up", "Pick a day"], ["Pick 3", "Clear old ones"]]), cards.map((c) => c.taps.map((t) => t.t)));
  check("...and every card says Already did it", cards.every((c) => c.did?.t === TD.ALREADY));
  check("the check-back says when it closed and why, the reminder whose it is", cards[2].line === "Closed Nov 28, bad timing." && cards[1].line === "Kestrel Bio", [cards[2].line, cards[1].line]);
  check("every deal has at most its own step and one reminder: nobody is on the list twice for one thing", new Set(cards.map((c) => c.key)).size === cards.length && !cards.some((c) => c.rec?.id === quiet.id));

  check("no deals: nothing to do, no card, nothing next", TD.todayCards([], ctx()).length === 0 && TD.todayHead(0) === "Nothing to do today." && TD.nextUp([], ctx()) === null && TD.closedOf([], ctx()).n === 0);
  const one = TD.todayCards([rec("Kestrel Bio", "reach", { on: MONDAY })], ctx());
  check("one target: its own card, with its first note and a day to pick", one.length === 1 && one[0].title === "Write your first note to Kestrel Bio." && same(one[0].taps.map((t) => t.t), ["Write a note", "Pick a day"]) && one[0].did.go === "wrote", one);
  const via = TD.todayCards([rec("Kestrel Bio", "reach")], ctx(MONDAY, { way: () => "Ask Dana" }));
  check("...someone can open the door there: the button says who", via[0].taps[0].t === "Ask Dana", via[0].taps);
  const locked = TD.todayCards([rec(null, "reach")], ctx());
  check("...still locked for the member: open it first, and no name on the card", locked[0].taps[0].go === "open" && !/null|undefined/.test(JSON.stringify(locked[0].title)), locked[0]);
  check("nothing due: what comes next, by name and day", TD.nextUp([quiet, rec("Tallowby Systems", "sent", { due: "2027-01-20" })], ctx()) === "Next: Harrow Foods, Wednesday.", TD.nextUp([quiet], ctx()));

  // Forty deals, twenty of them late.
  const many = Array.from({ length: 40 }, (_, i) => rec(`Company ${String(i + 1).padStart(2, "0")}`, i % 2 ? "sent" : "proposal", { who: "Tom Ash", due: i < 20 ? P.addDays(MONDAY, -1 - i) : P.addDays(MONDAY, 1 + (i % 5)), value: 1000 * (i + 1) }));
  const late = TD.todayCards(many, ctx());
  check("forty deals, twenty late: twenty cards, the longest late first", late.length === 20 && late.every((c, i) => c.rank === 3 && c.label.endsWith(`, ${20 - i} day${20 - i === 1 ? "" : "s"} late`)), late.map((c) => c.label));

  // Five hundred, of every kind: quick, in one order, and the same order whichever way they come in.
  const KINDS: ((i: number) => PipelineRec)[] = [
    (i) => rec(`T ${i}`, "reach", { on: P.addDays(MONDAY, -(i % 60)) }),
    (i) => rec(`S ${i}`, "sent", { who: "Ana", due: P.addDays(MONDAY, (i % 9) - 4) }),
    (i) => rec(`R ${i}`, "replied", { who: "Ben", waits: i % 2 === 0, on: P.addDays(MONDAY, -(i % 20)) }),
    (i) => rec(`M ${i}`, "meeting", { who: "Cy", meet: { day: P.addDays(MONDAY, (i % 7) - 3), at: at("2026-12-20") } }),
    (i) => rec(`P ${i}`, "proposal", { who: "Di", value: 5000 + i, start: M.plusMonths("2026-12", (i % 6) - 2), due: P.addDays(MONDAY, (i % 5) - 2) }),
    (i) => rec(`L ${i}`, "lost", { backOn: P.addDays(MONDAY, (i % 30) - 10), on: "2026-10-02" }),
    (i) => rec(`Q ${i}`, "quiet", { on: "2026-11-02" }),
    (i) => rec(`W ${i}`, "won", { won: { pricing: "monthly", rate: 9000, hours: null, start: "2026-11", months: null, merlin: true, at: at("2026-11-02"), monthly: 9000 } as never }),
  ];
  const all = Array.from({ length: 500 }, (_, i) => KINDS[i % KINDS.length](i));
  const t0 = RealDate.now();
  const list = TD.todayCards(all, ctx());
  const boards = P.OPEN_STAGES.map((s) => TD.boardOf(all, s, ctx()));
  const closed = TD.closedOf(all, ctx());
  const ms = RealDate.now() - t0;
  check(`500 deals: Today, the five columns and Closed in ${ms} ms (under 400)`, ms < 400, ms);
  check("...in one order, whichever way the deals come in", same(list.map((c) => c.key), TD.todayCards([...all].reverse(), ctx()).map((c) => c.key)));
  check("...ranked: today, waiting, late, due, not started", list.every((c, i) => i === 0 || c.rank >= list[i - 1].rank) && list[list.length - 1].step === "start");
  check("...and every deal is on the board or in Closed, once", boards.reduce((n, b) => n + b.length, 0) + closed.n === 500);
  check("...every one of them drawn without a blank", !/undefined|null|NaN|Invalid/.test(JSON.stringify([list.map((c) => [c.label, c.title, c.line ?? "", c.taps]), boards.map((b) => b.map((r) => r.text)), closed.won.concat(closed.ended, closed.quiet).map((r) => r.text)])));
}

console.log("\nA start month that passed");
{
  const MARCH = "2027-03-02";
  const x = ctx(MARCH);
  const lark = rec("Larkfield Energy", "proposal", { who: "Marcus Bell", value: 12000, start: "2027-02", months: 6, due: "2027-03-01", on: "2026-12-14" });
  const [c] = TD.todayCards([lark], x);
  check("one deal: the card as drawn", c.label === "Not signed in February" && c.title === "Larkfield Energy moved to March." && c.line === "$12,000 a month, now March to August." && same(c.taps.map((t) => t.t), ["They signed", "Follow up", "Change month", "Deal is lost"]), c);
  check("...with no Already did it beside four clear answers", c.did === null);
  check("...and the deal is not on the list a second time for its late check-in", TD.todayCards([lark], x).length === 1);
  const [again] = TD.todayCards([{ ...lark, moved: 1 }], x);
  const REAL = ["Still real", "They signed", "Change month", "Deal is lost"];
  check("moved a second time: is it still real?", again.label === "Moved 2 times" && again.title === "Is the Larkfield Energy deal still real?" && again.line === "$12,000 a month, now March to August." && same(again.taps.map((t) => t.t), REAL) && again.taps[0].go === "keep" && again.did === null, again);
  const cash = ctx(MARCH, { money: true });
  const [out] = TD.todayCards([{ ...lark, moved: 1 }], cash);
  check("...with the Money page on, the line says what is out of Best case, and only the second time", out.line === "$72,000 is out of Best case until you answer." && TD.todayCards([lark], cash)[0].line === c.line, [out.line, TD.todayCards([lark], cash)[0].line]);
  check("...the same on the deal's own page, without its name", same(((d) => [d.label, d.title, d.line, d.taps.map((t) => t.t), d.did])(TD.dealCard({ ...lark, moved: 1 }, cash)), ["Moved 2 times", "Is this deal still real?", out.line, REAL, null]));
  check("two months gone by with nobody looking is a second time too; a month picked since is not", P.inDoubt({ stage: "proposal", start: "2027-01" }, MARCH) && !P.inDoubt({ stage: "proposal", start: "2027-02" }, MARCH) && !P.inDoubt({ stage: "proposal", start: "2027-03", moved: 2 }, MARCH) && !P.inDoubt({ stage: "proposal", start: "2027-05", moved: 3 }, MARCH) && !P.inDoubt({ stage: "won", start: "2027-01" }, MARCH) && !P.inDoubt({ stage: "proposal" }, MARCH));
  check("no price: nothing was counted, so nothing is said to be out", TD.todayCards([rec("Kestrel Bio", "proposal", { start: "2027-01" })], cash)[0].line === undefined);
  const two = [lark, rec("Kestrel Bio", "proposal", { value: 9000, start: "2027-02", months: 6 }), rec("Harborline Data", "proposal", { value: 9000, start: "2027-02" }), rec("Coppervale Health", "proposal", { value: 6000, start: "2027-02" })];
  const group = TD.todayCards(two, x);
  check("four together: one card with their sum, as drawn", group.length === 1 && group[0].label === "Not signed in February" && group[0].title === "4 deals moved to March." && group[0].line === "Together they are $36,000 a month." && same(group[0].taps.map((t) => t.t), ["Go one by one", "Keep in March"]) && group[0].did === null && group[0].recs!.length === 4, group);
  const mixed = TD.todayCards([{ ...lark, moved: 1 }, ...two.slice(1)], cash);
  check("...one of them for the second time: still one card, and what is out of Best case is said", mixed.length === 1 && mixed[0].title === "4 deals moved to March." && mixed[0].line === "$72,000 is out of Best case until you answer." && TD.todayCards(two, cash)[0].line === "Together they are $36,000 a month.", mixed);
  check("...one by one: a card each", TD.movedCards(two, x).length === 4 && TD.movedCards(two, x).every((k) => k.step === "moved" && k.taps[0].t === "They signed"));
  const once = TD.todayCards([rec("Kestrel Bio", "proposal", { once: 15000, value: null, start: "2027-02" }), lark], x)[0];
  check("...a project paid once is said as once, never as a month", once.line === "Together they are $12,000 a month and $15,000 once.", once.line);
  check("no price yet: the card says the month alone", TD.todayCards([rec("Kestrel Bio", "proposal", { start: "2027-02" })], x)[0].line === undefined);
  check("a call that day comes before the month", TD.todayCards([{ ...lark, meet: { day: MARCH, time: "09:30", at: at("2027-02-27") } }], x)[0].label === "Today, 9:30 AM");
  check("set aside until a later day: not on the list, and back on that day", TD.todayCards([{ ...lark, remind: { day: "2027-03-10", at: at("2027-03-01") } }], x).length === 0 && TD.todayCards([{ ...lark, remind: { day: "2027-03-10", at: at("2027-03-01") } }], ctx("2027-03-10")).length === 1);
  const week = rec("Larkfield Energy", "proposal", { who: "Marcus Bell", value: 12000, start: "2027-02", months: 6, due: "2027-02-20" });
  const asks = ["2027-01-24", "2027-01-25", "2027-01-31", "2027-02-01"].map((d) => TD.todayCards([week], ctx(d)).map((k) => k.title));
  check("a week before the month: is it on track? Not earlier, not once it has come", same(asks, [[], ["Check that Larkfield Energy still starts in February."], ["Check that Larkfield Energy still starts in February."], []]), asks);
  check("...and never twice for the same month", TD.todayCards([{ ...week, onTrack: "2027-02" }], ctx("2027-01-28")).length === 0);
}

console.log("\nEvery word on the list");
{
  const COS = [["Kestrel Bio", "Priya Raman"], ["Kestrel Bio", null], [null, null]] as const;
  const shapes: Partial<PipelineRec>[] = [
    {}, { waits: true }, { saidYes: "2026-12-20" }, { ask: true }, { start: "2026-11", value: 9000 }, { start: "2026-11", moved: 2, once: 9000 }, { start: "2027-01", value: 9000, months: 1 }, { remind: { day: MONDAY, at: at(MONDAY, 1) } }, { remind: { day: "2026-12-20", text: "Ask about their budget", at: at("2026-12-19") } }, { remind: { day: "2027-01-20", at: at(MONDAY, 1) } },
    { meet: { day: MONDAY, at: at("2026-12-20") } }, { meet: { day: "2026-12-26", time: "16:30", at: at("2026-12-20") } }, { meet: { day: "2027-01-05", time: "09:00", at: at("2026-12-20") } }, { calls: [{ id: "c1", at: at("2026-12-26"), how: "proposal" }] }, { calls: [{ id: "c1", at: at("2026-12-26"), how: "nocall" }] },
    { backOn: MONDAY, lostWhy: "price" }, { backOn: "2027-03-28", lostWhy: "hired" }, { never: true, lostWhy: "fit" }, { lostWhy: "cleared" },
    { intro: { id: "i1", by: "Dana Whitfield", status: "asked", askedAt: at("2026-12-20") } as never }, { intro: { id: "i1", by: "Dana Whitfield", status: "asked", askedAt: at("2026-12-20"), repliedAt: at("2026-12-22") } as never }, { intro: { id: "i1", by: "Dana Whitfield", status: "made", askedAt: at("2026-12-20"), yes: true } as never },
    { paper: { kind: "proposal", tone: "you", id: "p1", title: "x", state: "Signed by them", sentAt: null, openedAt: null, opens: 0, signedAt: at("2026-12-26"), log: [] } as never }, { paper: { kind: "contract", tone: "live", id: "p1", title: "x", state: "Sent", sentAt: null, openedAt: null, opens: 0, signedAt: null, log: [] } as never },
    { won: { pricing: "monthly", rate: 9000, hours: null, start: "2026-11", months: 6, merlin: true, at: at("2026-11-02"), monthly: 9000 } as never },
  ];
  type Said = { where: string; label: string; title: string; line?: string; taps: string[]; did?: string };
  const said: Said[] = [];
  const lines = new Set<string>();
  const blank: unknown[] = [];
  const apart: unknown[] = [];
  for (const stage of P.STAGES)
    for (const [name, who] of COS)
      for (const due of [null, "2026-12-20", MONDAY, "2027-01-04"])
        for (const shape of shapes)
          for (const soon of [["proposals", "contracts"], []]) {
            setPlanShow({ soon: soon as never });
            const r = rec(name, stage, { who, role: who ? "COO" : null, due: P.isOpen(stage) ? due : null, ...shape });
            const x = ctx(MONDAY, { money: !soon.length });
            for (const k of TD.todayCards([r], x)) said.push({ where: `Today ${stage}`, label: k.label, title: k.title, line: k.line, taps: k.taps.map((t) => t.t), did: k.did?.t });
            const d = TD.dealCard(r, x);
            said.push({ where: `Deal ${stage}`, label: d.label, title: d.title, line: d.line, taps: d.taps.map((t) => t.t), did: d.did?.t });
            lines.add(P.isOpen(stage) ? TD.boardLine(r, x).text : TD.closedLine(r, x));
            lines.add(TD.hereWords(r, x));
            // Gold on the board is gold on Today. A target with no note yet is the one exception: Today counts those together, in gray.
            const gold = [TD.boardLine(r, x).hot, TD.todayCards([r], x).some((k) => k.tone === "hot")];
            if (P.isOpen(stage) && gold[0] !== gold[1] && !/^No note/.test(TD.boardLine(r, x).text)) apart.push([stage, name, due, shape, TD.boardLine(r, x).text, gold]);
            if (/undefined|null|NaN|Invalid/.test(JSON.stringify([TD.boardLine(r, x).text, d.title, d.line ?? "", d.label]))) blank.push([stage, name, due, shape, d]);
          }
  setPlanShow({ soon: ["proposals", "contracts"] as never });
  const words = (s: string) => s.trim().split(/\s+/).length;
  /** One-word buttons that stand on the approved pictures. */
  const ONE = ["Change", "Reopen"];
  check(`${said.length.toLocaleString("en-US")} cards over every stage: nothing blank`, !blank.length && said.length > 5000, blank.slice(0, 3));
  check("Today and the board call the same deals late or waiting", !apart.length, [apart.length, ...apart.slice(0, 6)]);
  const bad = (f: (s: Said) => boolean) => [...new Map(said.filter(f).map((s) => [JSON.stringify([s.title, s.line, s.taps]), s])).values()].slice(0, 6);
  check("every headline is one sentence, and names what it is about", !bad((s) => !/[.?!]$/.test(s.title) || /^(It|This|That|These|Those)\b(?! company| client)/.test(s.title)).length, bad((s) => !/[.?!]$/.test(s.title) || /^(It|This|That|These|Those)\b(?! company| client)/.test(s.title)));
  check("at most one line under it, of 12 words (a member's own reminder is as long as they typed it)", !bad((s) => !!s.line && !/^Reminder /.test(s.line) && words(s.line) > 12).length, bad((s) => !!s.line && !/^Reminder /.test(s.line) && words(s.line) > 12));
  check("the line never says the headline again", !bad((s) => !!s.line && s.line === s.title).length);
  const wrong = (t: string) => (words(t) < 2 && !ONE.includes(t)) || words(t.replace(/Kestrel Bio/, "Kestrel")) > 4;
  check("every button is 2 to 4 words (a company's name is one)", !bad((s) => s.taps.some(wrong) || (!!s.did && wrong(s.did))).length, bad((s) => s.taps.some(wrong)));
  check("no two buttons on a card say the same", !bad((s) => new Set(s.taps).size !== s.taps.length).length, bad((s) => new Set(s.taps).size !== s.taps.length));
  const everything = [...said.flatMap((s) => [s.label, s.title, s.line ?? "", ...s.taps, s.did ?? ""]), ...lines];
  const off = everything.filter((t) => /[\u2013\u2014]|\bAI\b|\btool\b/i.test(t));
  check("no em dash and no words about how it works", !off.length, [...new Set(off)].slice(0, 5));
  check("a deal's own page never says its company again in the headline (its name stands above)", !bad((s) => s.where.startsWith("Deal") && /Kestrel Bio/.test(s.title)).length, bad((s) => s.where.startsWith("Deal") && /Kestrel Bio/.test(s.title)));
}

/* ---------- 2. the board, Closed, one deal ---------- */
console.log("\nThe board");
{
  const x = ctx();
  const row = (r: PipelineRec) => ((v) => [v.text, v.hot])(TD.boardLine(r, x));
  const rows: [string, PipelineRec, string, boolean][] = [
    ["a new target", rec("A", "reach", { on: MONDAY }), "Added today", false],
    ["yesterday's", rec("A", "reach", { on: "2026-12-27" }), "Added yesterday", false],
    ["a target of 5 days", rec("A", "reach", { on: "2026-12-23" }), "No note, 5 days", false],
    ["an old one", rec("A", "reach", { on: "2026-12-02" }), "No note, 26 days", true],
    ["a follow-up on Wednesday", rec("A", "sent", { due: "2026-12-30" }), "Follow up Wed", false],
    ["a follow-up today", rec("A", "sent", { due: MONDAY }), "Follow up today", false],
    ["late", rec("A", "sent", { due: "2026-12-25" }), "3 days late", true],
    ["waiting on the member", rec("A", "replied", { waits: true, on: "2026-12-19" }), "Waiting 9 days", true],
    ["replied today", rec("A", "replied", { waits: true, on: MONDAY }), "Replied today", true],
    ["a call at a time", rec("A", "meeting", { meet: { day: MONDAY, time: "14:00", at: at("2026-12-20") } }), "Today, 2 PM", false],
    ["a call tomorrow, no time", rec("A", "meeting", { booked: "2026-12-29" }), "Call tomorrow", false],
    ["a call that was yesterday", rec("A", "meeting", { meet: { day: "2026-12-27", at: at("2026-12-20") } }), "Log your call", true],
    ["a proposal", rec("A", "proposal", { due: "2026-12-29" }), "Check in tomorrow", false],
    ["said yes", rec("A", "proposal", { saidYes: "2026-12-22" }), "Said yes, not signed", false],
    ["its month passed", rec("A", "proposal", { start: "2026-11" }), "Moved to December", true],
    ["set aside to Thursday", rec("A", "replied", { waits: true, on: "2026-12-19", remind: { day: "2026-12-31", at: at(MONDAY, 1) } }), "Write back Thu", false],
    ["an intro asked for", rec("A", "sent", { due: null, intro: { id: "i", by: "Dana Whitfield", status: "asked", askedAt: at("2026-12-20") } as never }), "Asked Dana", false],
  ];
  const wrong = rows.filter(([, r, text, hot]) => !same(row(r), [text, hot])).map(([n, r]) => [n, row(r)]);
  check(`${rows.length} deals, each with its one line, gold only when it is late or waits`, !wrong.length, wrong);
  check("...and the board agrees with Today: gold on the board has a card there", rows.every(([, r, , hot]) => !hot || TD.todayCards([r], x).length > 0));
  const col = TD.boardOf([rec("On time", "sent", { due: "2026-12-30" }), rec("Two late", "sent", { due: "2026-12-26" }), rec("Nine late", "sent", { due: "2026-12-19" }), rec("Tomorrow", "sent", { due: "2026-12-29" })], "sent", x);
  check("late first, the longest late at the top, then the soonest", same(col.map((r) => r.rec.name), ["Nine late", "Two late", "Tomorrow", "On time"]), col.map((r) => r.rec.name));
  check("three show, then See more", TD.BOARD_SHOWS === 3);
  const find = [rec("Kestrel Bio", "meeting", { who: "Priya Raman", pitch: "Fractional CRO" }), rec("Kestrel Foods", "lost", { lostWhy: "price", on: "2026-12-02" }), rec("Harrow Foods", "sent", { people: [{ id: "p", name: "Renee Oduya" }] }), rec(null, "reach")];
  const q = (s: string) => TD.findDeals(find, s, x).map((r) => r.rec.name);
  check("Find a deal: by company, by person, by seat, in every stage, closed ones last", same(q("kestrel"), ["Kestrel Bio", "Kestrel Foods"]) && same(q("RENEE"), ["Harrow Foods"]) && same(q("cro priya"), ["Kestrel Bio"]) && !q("zz").length && !q("  ").length, [q("kestrel"), q("renee"), q("cro priya")]);
  check("...a locked company is found by nothing", !q("locked").length && !q("null").length);
}
console.log("\nClosed");
{
  const x = ctx();
  const shut = [
    rec("Millbrook AI", "lost", { lostWhy: "timing", backOn: "2027-03-24", on: "2026-12-24" }),
    rec("Norwood Dental", "lost", { lostWhy: "price", never: true, on: "2026-12-20" }),
    rec("Merrowfield Group", "notnow", { backOn: "2027-01-24", on: "2026-12-22" }),
    rec("Dunmere Freight", "notnow", { lostWhy: "cleared", on: "2026-12-23" }),
    rec("Thistlewick Foods", "lost", { on: "2026-12-10" }),
    rec("Tallowby Systems", "quiet", { on: "2026-12-04" }),
    rec("Birchwell Software", "won", { on: "2026-12-12", won: { pricing: "monthly", rate: 8000, hours: null, start: "2027-01", months: 6, merlin: true, at: at("2026-12-12"), monthly: 8000 } as never }),
  ];
  const c = TD.closedOf([...shut, rec("Open Co", "sent")], x);
  check("won, ended and quiet, each with why and when, the last closed first", c.n === 7 && same([...c.won, ...c.ended, ...c.quiet].map((r) => [r.rec.name, r.text]), [["Birchwell Software", "$8,000 a month"], ["Millbrook AI", "Bad timing, back Mar 24"], ["Dunmere Freight", "Cleared Dec 23"], ["Merrowfield Group", "Not now, back Jan 24"], ["Norwood Dental", "Price"], ["Thistlewick Foods", "Lost Dec 10"], ["Tallowby Systems", "Quiet since Dec 4"]]), [...c.won, ...c.ended, ...c.quiet].map((r) => [r.rec.name, r.text]));
  check("a check-back comes to Today on its day, not a day sooner, and stays until it is dealt with", TD.todayCards(shut, ctx("2027-01-23")).length === 0 && titles(TD.todayCards(shut, ctx("2027-01-24")))[0] === "Check back with Merrowfield Group." && titles(TD.todayCards(shut, ctx("2027-02-20"))).length === 1);
  const busy = [shut[2], { ...rec("Merrowfield Group", "sent"), company: shut[2].company }];
  check("...unless the member works another deal there by then", !titles(TD.todayCards(busy, ctx("2027-01-24"))).some((t) => /^Check back/.test(t)), titles(TD.todayCards(busy, ctx("2027-01-24"))));
  check("...and never for a company they never want to see again", TD.todayCards([{ ...shut[1], backOn: MONDAY }], x).length === 0);
}
console.log("\nOne deal's page");
{
  const x = ctx();
  const kestrel = rec("Kestrel Bio", "meeting", { who: "Priya Raman", role: "COO", decides: true, meet: { day: "2027-01-04", time: "14:00", at: at("2026-12-20") }, on: "2026-12-24", people: [{ id: "p1", name: "Tom Ash" }] });
  const d = TD.dealCard(kestrel, x);
  check("the approved Next step card", d.label === "Next step" && d.title === "Call with Priya, Jan 4 at 2 PM." && same(d.taps.map((t) => t.t), ["Open Kestrel Bio", "Change"]), d);
  check("...in the week ahead the day is said by name", TD.dealCard({ ...kestrel, meet: { day: "2026-12-31", time: "14:00", at: at("2026-12-20") } }, x).title === "Call with Priya, Thursday at 2 PM.");
  check("its stage and how long it has been there", TD.stepAt(kestrel) === 3 && TD.hereWords(kestrel, x) === "4 days here" && TD.hereWords({ ...kestrel, dates: { meeting: at(MONDAY) } }, x) === "Moved today" && TD.stepAt(rec("A", "lost")) === -1);
  check("who is on it, the main person first", same(TD.facesOf(kestrel).map((f) => [f.name, TD.faceLine(f)]), [["Priya Raman", "COO, decides"], ["Tom Ash", ""]]), TD.facesOf(kestrel));
  const told = TD.historyOf(rec("Kestrel Bio", "replied", { who: "Priya Raman", log: [{ at: at("2026-12-14", 14), text: "Sent by email" }, { at: at("2026-12-18"), text: "They replied (your Gmail)" }, { at: at("2026-12-19"), text: "Call logged: Call again" }], notes: [{ id: "n1", at: at("2026-12-20"), text: "Budget is set in January" }, { at: at("2026-12-16"), text: "An older note" }], calls: [{ id: "c1", at: at("2026-12-19"), how: "again", text: "Wants numbers" }] }));
  check("the history in plain words, newest first, with calls and the member's notes", same(told.map((h) => [h.text, h.sub ?? null, h.note ?? null]), [["Budget is set in January", null, "n1"], ["Call with Priya: call again", "Wants numbers", null], ["Priya wrote back", null, null], ["An older note", null, `at:${at("2026-12-16")}`], ["You sent a note", null, null]]), told);
  const paid = TD.historyOf(rec("Kestrel Bio", "won", { log: [{ at: at("2026-12-14"), text: "Terms: $9,000/mo" }, { at: at("2026-12-15"), text: "Terms: $175/hr, 15 hrs a week" }] })).map((h) => h.text);
  check("...a win is one row, and no price or terms are in it", same(paid, ["You won the deal"]), paid);
  const won = (o: Record<string, unknown>) => rec("Larkfield Energy", "won", { on: "2026-12-12", won: { pricing: "monthly", rate: 12000, hours: null, start: "2026-12", months: 6, merlin: true, at: at("2026-12-12"), monthly: 12000, ...o } as never, log: [{ at: at("2026-12-10"), text: "You moved it to Meeting" }, { at: at("2026-12-10", 16), text: "Reminder set for Dec 26" }, { at: at("2026-12-11"), text: "Reminder taken off" }, { at: at("2026-12-11", 16), text: "Call set for Dec 12" }, { at: at("2026-12-12"), text: "Won" }, { at: at("2026-12-12", 16), text: "Terms: $12,000/mo" }] });
  check("...with what it pays, and nothing Merlin only keeps track of", same(TD.historyOf(won({})).map((h) => h.text), ["You won at $12,000 a month"]), TD.historyOf(won({})));
  const w = TD.dealCard(won({}), x);
  check("a won deal: what it pays and when it runs, the client to open first, the terms second", w.title === "$12,000 a month, December to May." && same(w.taps.map((t) => t.t), ["Open Larkfield Energy", "Change the terms"]), w);
  const p1 = won({ project: true, rate: 15000, monthly: 0, months: 1 });
  check("a win paid once is once everywhere, never $0 a month", TD.dealCard(p1, x).title === "$15,000 once, in December." && TD.priceOf(p1) === "$15,000 once" && TD.closedLine(p1, x) === "Won, $15,000 once" && TD.closedLine(p1, x, true) === "$15,000 once" && TD.historyOf(p1)[0].text === "You won at $15,000 once", [TD.dealCard(p1, x).title, TD.priceOf(p1), TD.closedLine(p1, x)]);
  const sign = { value: 12000, once: null, months: 6 };
  check("They signed says what is won: how long at first, the months once one is tapped", TD.signedWords(sign, null, MONDAY) === "$12,000 a month, for 6 months." && TD.signedWords(sign, "2027-01", MONDAY) === "$12,000 a month, January to June." && TD.signedWords({ value: null, once: null, months: 6 }, null, MONDAY) === null, [TD.signedWords(sign, null, MONDAY), TD.signedWords(sign, "2027-01", MONDAY)]);
  // A call logged the day after stands on the day of the call, under what came later and over what came before.
  const dayOf = TD.historyOf(rec("Kestrel Bio", "meeting", { who: "Priya Raman", calls: [{ id: "c1", at: at("2026-12-25"), day: "2026-12-24", how: "again", text: "Wants numbers" }] as never, notes: [{ id: "n1", at: at("2026-12-25", 1), text: "After" }, { id: "n2", at: at("2026-12-24", 23), text: "Before" }] }));
  check("a call logged the day after is in the history on its own day, and its words can be changed", same(dayOf.map((h) => [h.day, h.note ?? h.call]), [["2026-12-25", "n1"], ["2026-12-24", "c1"], ["2026-12-24", "n2"]]), dayOf);
  const twins = TD.historyOf(rec("Kestrel Bio", "sent", { notes: [{ id: "a", at: at(MONDAY), text: "Same" }, { id: "b", at: at(MONDAY), text: "Same" }] }));
  check("two notes with the same words are two rows: deleting one never leaves a hidden twin", twins.length === 2, twins);
  // The clock: one hour after it starts, the call is over.
  const two = rec("Kestrel Bio", "meeting", { who: "Priya Raman", meet: { day: MONDAY, time: "14:00", at: at("2026-12-20") } });
  const at2 = (min: number) => ((c) => [c.label, c.title, c.taps[0].t])(TD.todayCards([two], ctx(MONDAY, { min }))[0]);
  check("a 2 PM call is a call until 3, then how did it go, on Today, its page and the board", at2(899)[1] === "Call with Priya at Kestrel Bio." && same(at2(900), ["Call today", "How did the call with Priya at Kestrel Bio go?", "Log the call"]) && TD.dealCard(two, ctx(MONDAY, { min: 900 })).title === "How did the call with Priya go?" && TD.boardLine(two, ctx(MONDAY, { min: 900 })).text === "Log your call", [at2(899), at2(900)]);
  const ahead = { meet: { day: "2026-12-29", time: "14:00", at: at("2026-12-20") } };
  const asked = rec("Kestrel Bio", "meeting", { who: "Priya Raman", due: MONDAY, ...ahead, calls: [{ id: "c", at: at(MONDAY), day: MONDAY, how: "proposal" }] as never });
  const yes = rec("Kestrel Bio", "proposal", { who: "Priya Raman", due: MONDAY, ...ahead, saidYes: MONDAY });
  check("what the last call said decides the step, and the later call is its one line", same([asked, yes].map((r) => ((c) => [c.title, c.line])(TD.dealCard(r, x))), [["Send Priya a proposal.", "Next call: tomorrow at 2 PM."], ["Priya said yes but has not signed yet.", "Next call: tomorrow at 2 PM."]]), [asked, yes].map((r) => TD.dealCard(r, x)));
  const waits = rec("Juniper Grid", "meeting", { due: MONDAY, remind: { day: "2027-02-01", at: at("2026-12-20") }, calls: [{ id: "c", at: at(MONDAY), how: "proposal" }] });
  check("a proposal asked for on a call ends the wait a reminder set before it", titles(TD.todayCards([waits], x))[0] === "Send Juniper Grid a proposal." && TD.todayCards([{ ...waits, calls: [] }], x).length === 0, titles(TD.todayCards([waits], x)));
  const lateOne = rec("Kestrel Bio", "sent", { who: "Priya Raman", due: "2026-12-26" });
  const back = rec("Kestrel Bio", "replied", { who: "Priya Raman", waits: true, on: "2026-12-19" });
  check("late, or waiting on the member: the deal's own page says it as Today does", same([lateOne, back, { ...lateOne, due: "2026-12-30" }].map((r) => ((c) => [c.label, c.tone])(TD.dealCard(r, x))), [["2 days late", "hot"], ["Replied 9 days ago", "hot"], ["Next step", "due"]]), [lateOne, back].map((r) => TD.dealCard(r, x).label));
  const shut = rec(null, "sent", { who: null, due: "2026-12-26" });
  const free = ctx(MONDAY, { locked: () => ({ title: "A SaaS company", facts: "51-200 people, Colorado" }) });
  const [lk] = TD.todayCards([shut], free);
  check("a company still locked: which one, by its free facts, and it is opened before anything is written", lk.line === "A SaaS company, 51-200 people, Colorado." && lk.taps[0].t === "Open the company" && lk.taps[0].go === "open" && P.STAGES.every((s) => [...TD.todayCards([{ ...shut, stage: s, start: "2026-11", ask: true } as never], free), TD.dealCard({ ...shut, stage: s, start: "2026-11", ask: true } as never, free)].every((c) => c.taps.every((t) => t.go !== "write" && t.go !== "first"))), lk);
  check("Already did it, by name, in More: not while the page has that button", TD.didWords(lateOne, x)?.t === "I wrote to Priya" && TD.didWords(asked, x)?.t === "I sent the proposal" && TD.didWords(two, x) === null, [TD.didWords(lateOne, x), TD.didWords(asked, x)]);
  const three = [rec("New", "reach", { on: "2026-12-27" }), rec("Old", "reach", { on: "2026-12-10" }), rec("Known", "reach", { on: "2026-12-26", who: "Priya Raman" })];
  check("which to write to first: a person they know, then the longest wait", same(TD.toStart(three, x).map((r) => r.name), ["Known", "Old", "New"]), TD.toStart(three, x).map((r) => r.name));
  check("...and the number is said once when it is all of them", titles(TD.todayCards(three.slice(0, 2), x))[0] === "2 targets have no note yet.", titles(TD.todayCards(three.slice(0, 2), x)));
  check("a check-back late says how late", TD.todayCards([rec("Millbrook AI", "lost", { backOn: "2026-12-25", on: "2026-11-28" })], x)[0].label === "3 days late");
  check("on the computer's board the month is short", TD.boardLine(rec("A", "proposal", { start: "2026-11" }), x).short === "Moved to Dec");
}

/* ---------- 3. days and months ---------- */
console.log("\nDays and months to pick");
{
  const days = (l: { k: string; day: string }[]) => l.map((d) => `${d.k} ${d.day}`);
  check("Thursday Dec 24: tomorrow, Monday Dec 28, in 2 weeks", same(days(TD.remindDays("2026-12-24")), ["tomorrow 2026-12-25", "monday 2026-12-28", "weeks 2027-01-07"]), days(TD.remindDays("2026-12-24")));
  check("on a Sunday or a Monday that word is a week from now, never tomorrow or today", ["2026-12-27", "2026-12-28"].every((d) => TD.remindDays(d)[1].t === "In a week" && TD.remindDays(d)[1].day === P.addDays(d, 7)));
  check("...every day of two years: three different days, all ahead, Monday a Monday", Array.from({ length: 730 }, (_, i) => P.addDays("2026-01-01", i)).every((d) => ((l) => new Set(l.map((v) => v.day)).size === 3 && l.every((v) => v.day > d) && (l[1].t !== "Monday" || new RealDate(`${l[1].day}T00:00:00Z`).getUTCDay() === 1))(TD.remindDays(d))));
  check("a call can be today", same(days(TD.callDays("2026-12-24")), ["today 2026-12-24", "tomorrow 2026-12-25", "monday 2026-12-28"]));
  check("check back: the same day of the month, or the month's last", same(days(TD.backDays("2027-01-31")), ["m1 2027-02-28", "m3 2027-04-30"]) && same(days(TD.backDays("2027-11-30", [3])), ["m3 2028-02-29"]) && same(days(TD.backDays("2026-12-24", [1, 3, 6])), ["m1 2027-01-24", "m3 2027-03-24", "m6 2027-06-24"]), [days(TD.backDays("2027-01-31")), days(TD.backDays("2027-11-30", [3]))]);
  const near = (d: string, s = false) => TD.startMonths(d, s).near.map((m) => m.t);
  check("the start month: from the next one past the middle of a month, else this one", same(near("2026-12-24"), ["January", "February", "March"]) && same(near("2026-12-15"), ["December", "January", "February"]) && same(near("2026-12-16"), ["January", "February", "March"]), [near("2026-12-24"), near("2026-12-15")]);
  check("...for work that is won this month is always first, and the past year is there", same(near("2026-12-24", true), ["December", "January", "February"]) && TD.startMonths("2026-12-24", true).other[0].k === "2025-12" && TD.startMonths("2026-12-24", true).other[0].t === "December 2025");
  const every = TD.startMonths("2026-12-24");
  check("...Other has every month for two years, each once, this month too", ((ks) => new Set(ks).size === 25 && ks.includes("2026-12") && ks.includes("2028-12"))([...every.near, ...every.other].map((m) => m.k)), every.other.length);
  check("what it comes to: the price for its months, or nothing to say while it is ongoing", TD.proposalTotal(9000, 6) === 54000 && TD.proposalTotal(9000, null) === null && TD.proposalTotal(null, 6) === null);

  // One moment, two members: 11 PM on Dec 27 in Los Angeles is 4 PM on Dec 28 in Tokyo.
  const moment = "2026-12-28T07:00:00.000Z";
  check("a moment is the member's own day, wherever they are", TD.dayReader("America/Los_Angeles")(moment) === "2026-12-27" && TD.dayReader("Asia/Tokyo")(moment) === "2026-12-28" && TD.dayReader("Pacific/Kiritimati")("2026-12-28T10:30:00.000Z") === "2026-12-29" && TD.dayReader("Not/AZone")(moment) === "2026-12-28");
  const wrote = rec("Juniper Field", "replied", { waits: true });
  wrote.dates.replied = moment;
  const label = (tz: string, today: string) => TD.todayCards([wrote], { today, day: TD.dayReader(tz) })[0].label;
  check("...so a reply late last night is yesterday's there, and today's elsewhere", label("America/Los_Angeles", MONDAY) === "Replied yesterday" && label("Asia/Tokyo", MONDAY) === "Replied today", [label("America/Los_Angeles", MONDAY), label("Asia/Tokyo", MONDAY)]);
  check("the day their screen had is taken when it can be somewhere right now, else their last zone's", P.cleanToday("2026-12-29", MONDAY, clock) === "2026-12-29" && P.cleanToday("2026-12-28", MONDAY, clock) === "2026-12-28" && P.cleanToday("2026-12-20", MONDAY, clock) === MONDAY && P.cleanToday("2027-06-01", MONDAY, clock) === MONDAY && P.cleanToday("soon", MONDAY, clock) === MONDAY);
}

/* ---------- 4. the money engine ---------- */
console.log("\nWhat a proposal adds to the money");
{
  const lark = rec("Larkfield Energy", "proposal", { value: 12000, start: "2027-02", months: 6 });
  /** The months a deal pays in the year from `today`, in dollars: "2027-02 12000". */
  const pays = (r: PipelineRec, today: string) => M.dealMonths(TD.moneyDealOf(r, today)!, today, Array.from({ length: 12 }, (_, i) => M.plusMonths(M.monthOf(today), i))).cells.filter((c) => c.cents).map((c) => `${c.month} ${c.cents / 100}`);
  const six = (from: string) => Array.from({ length: 6 }, (_, i) => `${M.plusMonths(from, i)} 12000`);
  check("Larkfield, $12,000 a month for 6 months from February: February to July, and March to August once February passed unsigned", same(pays(lark, "2026-12-24"), six("2027-02")) && same(pays(lark, "2027-03-02"), six("2027-03")), [pays(lark, "2026-12-24"), pays(lark, "2027-03-02")]);
  check("...a project paid once is in one month, and an ongoing one in every month from its start", same(pays(rec("Kestrel Bio", "proposal", { once: 15000, start: "2027-01" }), "2026-12-24"), ["2027-01 15000"]) && pays(rec("Kestrel Bio", "proposal", { value: 9000, start: "2027-01" }), "2026-12-24").length === 11);
  const m = TD.moneyDealOf(lark, "2026-12-24")!;
  check("...in cents, with its start and length", m.cents === 1_200_000 && m.start === "2027-02" && m.months === 6 && !m.once, m);
  check("the month the page says is the month the money moved to, at every month end", ["2027-01-31", "2027-02-28", "2027-03-01", "2027-12-31", "2028-01-01"].every((d) => ((s) => s.start === (d < "2027-03" ? "2027-02" : d.slice(0, 7)) && s.passed === Math.max(0, M.monthsApart("2027-02", d.slice(0, 7))))(P.startNow(lark, d)!)));
  check("only a proposal adds anything", P.STAGES.filter((s) => s !== "proposal").every((s) => TD.moneyDealOf(rec("A", s, { value: 9000, start: "2027-02" }), MONDAY) === null));
  const un = TD.uncountedOf([lark, rec("Kestrel Bio", "proposal")], MONDAY);
  const month = TD.uncountedOf([rec("Kestrel Bio", "proposal", { value: 9000 })], MONDAY);
  /* What the sheet says a proposal adds is what the engine's own Best case goes up by. */
  const best = (r: PipelineRec, today: string) => M.moneyView({ clients: [], deals: [TD.moneyDealOf(r, today)!], goal: null } as never, today).sum.best / 100;
  const kinds: [number, number | null, string, number][] = [[12000, 6, "2027-02", 72000], [9000, null, "2027-01", 99000], [9000, 0, "2027-01", 99000], [9000, 24, "2026-12", 108000], [9000, 12, "2027-06", 54000], [9000, 3, "2028-06", 0]];
  const adds = kinds.map(([amount, months, start]) => TD.addsToBest(amount, months, start, "2026-12-24"));
  check("what a price a month adds to Best case: only its months in the twelve from this one, as the engine counts them", same(adds, kinds.map((k) => k[3])) && kinds.every(([amount, months, start], i) => best(rec("Kestrel Bio", "proposal", { value: amount, start, ...(months ? { months } : {}) }), "2026-12-24") === adds[i]), adds);
  check("...and nothing before there is a price and a start month", TD.addsToBest(null, 6, "2027-02", MONDAY) === null && TD.addsToBest(9000, 6, null, MONDAY) === null);
  const paid = rec("Kestrel Bio", "proposal", { once: 15000, start: "2026-10" });
  check("...a project paid once is in neither total, so none is ever said to be out of it", best(paid, "2026-12-24") === 0 && P.inDoubt(paid, MONDAY) && TD.todayCards([paid], ctx(MONDAY, { money: true }))[0].line === "$15,000 once, now in December.", TD.todayCards([paid], ctx(MONDAY, { money: true })));
  check("no price, or no start month: said, with what is missing", un?.text === "1 proposal isn't counted yet." && un.button === "Add a price" && month?.button === "Add start month" && TD.uncountedOf([lark], MONDAY) === null, [un, month]);
  const kinds2 = [[rec("Kestrel Bio", "proposal")], [rec("Kestrel Bio", "proposal", { value: 9000 })], [rec("Kestrel Bio", "proposal"), rec("Juniper Field", "proposal")], [rec("Kestrel Bio", "proposal", { value: 9000 }), rec("Juniper Field", "proposal")]].map((list) => [true, false].map((money) => ((u) => `${u.text} ${u.button}`)(TD.uncountedOf(list, MONDAY, money)!)));
  check("...several, and with no Money page: what each one lacks", same(kinds2, [
    ["1 proposal isn't counted yet. Add a price", "1 proposal needs a price. Add a price"],
    ["1 proposal isn't counted yet. Add start month", "1 proposal needs a start month. Add start month"],
    ["2 proposals aren't counted yet. Finish them", "2 proposals need a price. Finish them"],
    ["2 proposals aren't counted yet. Finish them", "2 proposals need a price or start month. Finish them"],
  ]), kinds2);
}

/* ---------- on the server ---------- */
const T = await import("../lib/table");
const PA = await import("../lib/pipelineActions");
const TOOLS = await import("../lib/mcp/tools");
const pub = T.tableInternals.pubId;
const tok = TOK.CALM;
const me = ID.CALM;
// On Pro for all of it: the clock here goes on for months.
await T.tableInternals.mutate((s) => void (s.billing!.members[me]!.proUntil = "2029-01-01T00:00:00.000Z"));
const act = (a: Record<string, unknown>, who: string = tok) => PA.performPipeline(who, a as never);
/** What a refusal says, or null when it was done. */
const no = (a: Record<string, unknown>, who: string = tok) => act(a, who).then(() => null, (e: Error) => e.message);
const view = async (who: string = tok) => (await PA.pipelineViewFor(who))!;
const byId = async (id: string) => (await view()).entries.find((e) => e.id === id)!;
const stored = async (id: string) => (await T.loadState()).pipeline![me].entries.find((e) => e.id === id)!;
const edit = (id: string, f: (e: PipelineEntry) => void) => T.tableInternals.mutate((s) => f(s.pipeline![me].entries.find((e) => e.id === id)!));
const wipe = () => T.tableInternals.mutate((s) => void (s.pipeline![me] = { entries: [], intros: [] }));
let co = 0;
/** A new deal at the next made-up company, at a stage. */
const put = async (stage: Stage = "reach", o: Record<string, unknown> = {}) => {
  const cid = DEALS[co++ % DEALS.length][0];
  const r = await act({ type: "pipeline.deal", companyId: pub(cid), ...(stage === "reach" ? {} : { stage }), ...o });
  return { id: r.pipeline!.entries.find((e) => e.company === pub(cid) && P.isOpen(e.stage))!.id, cid, name: DEALS.find((d) => d[0] === cid)![1] };
};

console.log("\nA price as it is typed");
{
  const typed: [string, string][] = [["9", "9"], ["9000", "9,000"], ["$9000", "9,000"], ["$", ""], [" $ 12000", "12,000"], ["9,00", "9,00"], ["9,0000", "9,0000"], ["1,5k", "1,5k"], ["12,500", "12,500"], ["1234567", "1,234,567"], ["9k", "9k"], ["9.5k", "9.5k"], ["9000.5", "9,000.5"], ["9000 a month", "9,000 a month"], ["9-12k", "9-12k"], ["about nine", "about nine"], ["", ""]];
  check("its commas come by themselves, and nothing else is touched", typed.every(([raw, want]) => TD.typedDollars(raw) === want), typed.filter(([raw, want]) => TD.typedDollars(raw) !== want).map(([raw, want]) => [raw, want, TD.typedDollars(raw)]));
  // NaN: Merlin asks. "9,0000" is asked about, not read as 90,000 (owner's side, Dec 25, 2026): the same in the box and on the server.
  check("...the same price either way, and a comma in the wrong place is asked about in both", typed.filter(([raw]) => /^\W*\d[\d,]*k?$/.test(raw)).every(([raw]) => Object.is(P.dollarsIn(raw), P.dollarsIn(TD.typedDollars(raw)))) && ["9,00", "9,0000", "1,5k"].every((raw) => Number.isNaN(P.dollarsIn(raw))) && P.dollarsIn("12,500") === 12500);
  /** Key by key, as a thumb types it: "<" takes the last letter off. */
  const keys = (s: string, from = "") => [...s].reduce((v, k) => TD.typedDollars(k === "<" ? v.slice(0, -1) : v + k, v), from);
  const by: [string, string, string?][] = [["9000", "9,000"], ["90000", "90,000"], ["1500000", "1,500,000"], ["12,000", "12,000"], ["12,0000", "120,000"], ["1,5k", "1,5k"], ["9,5k", "9,5k"], ["9.5k", "9.5k"], ["<", "900", "9,000"], ["<0", "9,000", "9,000"], ["<<<<", "", "9,000"], ["0", "150,000", "15,000"], ["k", "9,000k", "9,000"]];
  check("one key at a time the box moves its own commas and leaves the member's", by.every(([s, want, from]) => keys(s, from) === want), by.map(([s, want, from]) => [s, want, keys(s, from)]).filter(([, a, b]) => a !== b));
  check("a price put in place of another is the member's own: 9,5 over 9,000 is asked about, never $95", TD.typedDollars("9,5", "9,000") === "9,5" && TD.typedDollars("12,500", "9,000") === "12,500" && TD.typedDollars("8,000", "9,000") === "8,000", [TD.typedDollars("9,5", "9,000"), TD.typedDollars("8,000", "9,000")]);
  /** "|" is the caret: what the member did, and what it reads. */
  const caret = (raw: string) => ((i) => ((t, next) => ((k) => `${next.slice(0, k)}|${next.slice(k)}`)(TD.typedCaret(next, t, i)))(raw.replace("|", ""), TD.typedDollars(raw.replace("|", ""))))(raw.indexOf("|"));
  const moves: [string, string][] = [["9000|", "9,000|"], ["12|000", "12|,000"], ["1|9,000", "1|9,000"], ["91|,000", "91|,000"], ["912|,000", "912|,000"], ["9|000", "9|,000"], ["|9000", "|9,000"], ["15|9,000", "15|9,000"]];
  check("...and the caret stays behind the digit it was behind", moves.every(([a, b]) => caret(a) === b), moves.map(([a, b]) => [a, b, caret(a)]).filter(([, b, c]) => b !== c));

  // Pay by the year, the quarter or the week counts as its share of a month. What can't be read is asked about.
  const read = (t: string, once = false) => ((v) => (v.error ? "asks" : (v.value?.amount ?? null)))(P.cleanValue(P.typedPrice(t, once)));
  const pay: [string, number | string | null][] = [
    ...["9000", "$9,000", "9k", "9k a month", "9k/mo", "9k mo", "9k monthly", "about 9k", "around $9,000", "~9k", "9,000 USD", "US$9,000", "9000 dollars a month"].map((t): [string, number] => [t, 9000]),
    ...["108k a year", "108,000 per yr", "$108k/yr", "108k p.a.", "108k annually", "27k a quarter", "27k per qtr", "27k every quarter"].map((t): [string, number] => [t, 9000]),
    ...["2k a week", "2k per wk", "4k every two weeks", "4k biweekly", "4k every other week"].map((t): [string, number] => [t, 8667]),
    ["4k twice a month", 8000],
    ...["$200 an hour", "9k to 12k", "tbd", "about", "dollars", "a year", "0 a year", "€9000"].map((t): [string, string] => [t, "asks"]),
    ["", null],
    ["  ", null],
  ];
  check("a price in plain words is a month's pay, and what can't be read is asked about", pay.every(([t, want]) => read(t) === want), pay.filter(([t, want]) => read(t) !== want).map(([t, want]) => [t, want, read(t)]));
  const shared: [string, number | string][] = [["9.500", 9500], ["9k pcm", 9000], ["9k p.m.", 9000], ["9000/m", 9000], ["9,5k", 9500], ["9,5", "asks"], ["9,50", "asks"], ["9,0000", "asks"], ["1,234,5", "asks"], ["$2,000 a day", "asks"], ["200000000", "asks"]];
  const inMoney = (t: string) => ((n) => (typeof n === "number" ? Math.round(n) : "asks"))(((r) => (typeof r === "string" ? null : ((c) => c && c / 100)(forMonths(r, 1))))(centsOf(t)));
  check("the ways Money reads a price are the Pipeline's too, and 9,5 is asked about in both", shared.every(([t, want]) => read(t) === want) && [...shared.slice(0, -1), ...pay.filter(([t]) => t.trim())].every(([t]) => (inMoney(t as string) || "asks") === read(t as string)), [...shared, ...pay].map(([t, want]) => [t, want, read(t as string), inMoney(t as string)]).filter(([, w, r, m]) => w !== r || m !== r));
  check("...paid once, only the number is read", read("about 15k", true) === 15_000 && read("15,000 USD", true) === 15_000 && read("108k a year", true) === "asks", [read("about 15k", true), read("108k a year", true)]);
}

console.log("\nThe switch off");
{
  const d = await put("sent");
  const said = await Promise.all(P.PIPE2_ACTIONS.map((type) => no({ type, id: d.id, ids: [d.id], how: "yes", day: "2027-01-05", start: "2027-01", name: "Tom", what: "step", sig: "x" })));
  check(`the ${P.PIPE2_ACTIONS.length} new actions are not there`, said.every((s) => !!s && /isn't something Merlin can do/.test(s)), said);
  const words = [(await act({ type: "pipeline.move", id: d.id, stage: "notnow" })).message, (await act({ type: "pipeline.move", id: d.id, stage: "sent" })).message, (await act({ type: "pipeline.close", id: d.id, stage: "lost" })).message];
  check("closing a deal says what it says today", same(words, ["Merlin won't nudge you about this deal anymore.", "Moved to Sent.", "Marked lost."]), words);
  const v = await view();
  const r = v.entries[0] as unknown as Record<string, unknown>;
  const NEW = ["once", "start", "months", "moved", "onTrack", "saidYes", "lostWhy", "backOn", "never", "remind", "meet", "booked", "met", "people", "decides", "calls", "did", "undoAt", "lastOut", "sig"];
  check("nothing new is on a deal or on the view", !NEW.some((k) => k in r) && !("pipe2" in v) && !("money" in v), [Object.keys(r), Object.keys(v)]);
  check("...and closing a deal asks for no day to check back", !("backOn" in (await stored(d.id))));
  // An open page is never refused for what moved since it was drawn (it does not read the deal again by itself).
  const o = await put("replied");
  await act({ type: "pipeline.move", id: o.id, stage: "sent", from: "replied" });
  check("a deal moved in another tab: a tap from the older page still moves it", (await act({ type: "pipeline.move", id: o.id, stage: "meeting", from: "replied" })).message === "Moved to Meeting." && (await byId(o.id)).stage === "meeting");
  await act({ type: "pipeline.move", id: o.id, stage: "won", from: "meeting" });
  await act({ type: "pipeline.won", id: o.id, pricing: "monthly", rate: "9000", seen: null });
  await act({ type: "pipeline.won", id: o.id, pricing: "monthly", rate: "9500", seen: null });
  check("...and the terms of a win are saved twice from one open sheet", (await byId(o.id)).won?.rate === 9500, (await byId(o.id)).won);
  await wipe();
}

process.env.RN_PIPE2 = "1";
console.log("\nThe switch on: a price, a start month and a win");
{
  const v = await view();
  check("the page learns it from the view, and Money only with its own switch", v.pipe2 === true && !("money" in v));
  process.env.RN_MONEY = "1";
  check("...Money too, then", (await view()).money === true);
  delete process.env.RN_MONEY;

  const d = await put("meeting");
  const r = await act({ type: "pipeline.terms", id: d.id, amount: "9,000", per: "month", start: "2027-02", months: 6, stage: "proposal" });
  let e = await byId(d.id);
  check("a proposal: the price, the month and the length, with the move", r.message === "Moved to Proposal. $9,000 a month from February, for 6 months." && e.stage === "proposal" && e.value === 9000 && e.start === "2027-02" && e.months === 6, [r.message, e.stage, e.value, e.start, e.months]);
  await act({ type: "pipeline.unsent", id: d.id, at: e.undoAt });
  e = await byId(d.id);
  check("Undo: the stage and all three go back", e.stage === "meeting" && !e.value && !e.start && !e.months && !e.undoAt, e);
  const skip = await act({ type: "pipeline.terms", id: d.id, stage: "proposal" });
  check("skipped: it moves with none of them, and the page has something to say", skip.message === "Moved to Proposal." && TD.uncountedOf(skip.pipeline!.entries, MONDAY)?.recs.length === 1, skip.message);
  // How long was picked first, then the price turned out to be paid once.
  await act({ type: "pipeline.terms", id: d.id, months: 6 });
  await act({ type: "pipeline.terms", id: d.id, amount: "15k", per: "once", start: "2027-01" });
  e = await byId(d.id);
  check("a price paid once is never a month's pay too, and has no length", e.once === 15000 && e.value === null && !e.months && TD.priceOf(e) === "$15,000 once", [e.once, e.value, e.months]);
  {
    // Wherever a price is typed, the server reads it as Money does.
    const [x, y] = [await put("meeting"), await put("proposal")];
    await act({ type: "pipeline.move", id: y.id, stage: "won", from: "proposal" });
    const two = [await no({ type: "pipeline.terms", id: x.id, amount: "9,5", per: "month" }), await no({ type: "pipeline.value", id: x.id, value: "9,5" }), await no({ type: "pipeline.won", id: y.id, pricing: "monthly", rate: "9,5", seen: null }), await no({ type: "pipeline.won", id: y.id, pricing: "hourly", rate: "87,5", hours: 10, seen: null })];
    check("9,5 is asked about on a proposal, on a deal and on a win, and nothing is saved", two.every((t) => !!t) && !(await byId(x.id)).value && !(await byId(y.id)).won, two);
    // An hour's price keeps its cents, as Money bills it. A month's stays in whole dollars.
    const hour = [];
    for (const rate of ["$187.50", "187.5 an hour", 187.5, "188", "$1,187.25/hr"]) {
      await act({ type: "pipeline.won", id: y.id, pricing: "hourly", rate, hours: 10, start: "2027-01", seen: (await byId(y.id)).won?.at ?? null });
      const w = (await byId(y.id)).won!;
      hour.push([w.rate, w.monthly, P.rateWords(w), P.wonSeatFields(w, null, Date.now()).rate]);
    }
    const half = [187.5, 8125, "$187.50/hr, 10 hrs a week", "$187.50/hr"];
    check("$187.50 an hour is kept to the cent, however it is typed, and said that way", same(hour, [half, half, half, [188, 8147, "$188/hr, 10 hrs a week", "$188/hr"], [1187.25, 51448, "$1,187.25/hr, 10 hrs a week", "$1187.25/hr"]]), hour);
    await act({ type: "pipeline.won", id: y.id, pricing: "monthly", rate: "$9,000.50", start: "2027-01", seen: (await byId(y.id)).won?.at ?? null });
    check("...and a month's price stays in whole dollars", (await byId(y.id)).won?.rate === 9001, (await byId(y.id)).won);
    const read = [];
    for (const [raw, want] of [["9.500", 9500], ["9k pcm", 9000], ["9k p.m.", 9000], ["9000/m", 9000], ["9,5k", 9500]] as const) {
      await act({ type: "pipeline.terms", id: x.id, amount: raw, per: "month" });
      const terms = (await byId(x.id)).value;
      await act({ type: "pipeline.value", id: x.id, value: null });
      await act({ type: "pipeline.value", id: x.id, value: raw });
      const value = (await byId(x.id)).value;
      await act({ type: "pipeline.won", id: y.id, pricing: "monthly", rate: raw, seen: (await byId(y.id)).won?.at ?? null });
      read.push([raw, want, terms, value, (await byId(y.id)).won?.rate]);
    }
    check("9.500, 9k pcm, 9k p.m., 9000/m and 9,5k are the same price in all three", read.every(([, want, ...got]) => got.every((n) => n === want)), read);
  }
  const bad = [
    await no({ type: "pipeline.terms", id: d.id, amount: "lots" }), await no({ type: "pipeline.terms", id: d.id, start: "2026-11" }), await no({ type: "pipeline.terms", id: d.id, start: "Feb" }), await no({ type: "pipeline.terms", id: d.id, start: "2040-01" }), await no({ type: "pipeline.terms", id: d.id, months: 0 }), await no({ type: "pipeline.terms", id: d.id, months: 61 }), await no({ type: "pipeline.terms", id: d.id, amount: 900000, per: "month" }),
  ];
  check("what can't be right is said in plain words, and nothing changed", bad.every((s) => !!s && /[.]$/.test(s)) && (await byId(d.id)).once === 15000, bad);
  check("this month is a start month", (await no({ type: "pipeline.terms", id: d.id, start: "2026-12" })) === null);
  await act({ type: "pipeline.terms", id: d.id, amount: "108k a year", per: "month" });
  e = await byId(d.id);
  check("a year's pay is saved as a month's", e.value === 9000 && !e.once && TD.priceOf(e) === "$9,000", [e.value, e.once]);

  // A month passes with nothing signed.
  await act({ type: "pipeline.terms", id: d.id, amount: 9000, per: "month", start: "2027-01", months: 6 });
  later(35 * DAY);
  const FEB = "2027-02-01";
  e = await byId(d.id);
  check("a month later: it moved to February, once", same(P.startNow(e, FEB), { start: "2027-02", moved: 1, passed: 1 }) && TD.todayCards([e], ctx(FEB))[0].title === `${d.name} moved to February.`, P.startNow(e, FEB));
  const kept = await act({ type: "pipeline.keep", ids: [d.id] });
  e = await byId(d.id);
  check("Keep in February: the month and the count are kept, and the card is gone for now", kept.message === "Work starts in February now." && e.start === "2027-02" && e.moved === 1 && e.follow === 0 && !TD.todayCards([e], ctx(FEB)).length, [kept.message, e.start, e.moved, e.follow, TD.todayCards([e], ctx(FEB)).map((k) => k.title)]);
  await act({ type: "pipeline.unsent", ids: [d.id], at: e.undoAt });
  check("...Undo brings the card back", (await byId(d.id)).start === "2027-01" && TD.todayCards([await byId(d.id)], ctx(FEB)).length === 1);

  /* The second time: out of Best case until it is answered (owner's rule 4). */
  const slip = async (start: string, o: Record<string, unknown> = {}) => {
    const n = await put("proposal", { value: "9000" });
    await edit(n.id, (v) => void Object.assign(v, { start, lastOut: at("2027-01-12"), due: "2027-01-30", ...o }));
    return n;
  };
  const asks = async (id: string) => TD.todayCards([await byId(id)], ctx(FEB)).map((k) => k.title);
  const one = await slip("2027-01");
  check("a month that passed once, then a follow-up: the card is dealt with", same(await asks(one.id), [`${one.name} moved to February.`]) && /^Merlin nudges you again on /.test((await act({ type: "pipeline.followed", id: one.id })).message) && !(await asks(one.id)).length && ((v) => v.start === "2027-02" && v.moved === 1 && v.follow === 1)(await stored(one.id)), [await asks(one.id), await stored(one.id)]);
  const twice = await slip("2026-12");
  const ASK = `Is the ${twice.name} deal still real?`;
  const still = async () => same(await asks(twice.id), [ASK]) && P.inDoubt(await stored(twice.id), FEB);
  const heldOn: boolean[] = [await still()];
  await act({ type: "pipeline.followed", id: twice.id });
  heldOn.push((await stored(twice.id)).follow === 1 && (await still()));
  await act({ type: "pipeline.call", id: twice.id, how: "again" });
  heldOn.push(await still());
  await act({ type: "pipeline.terms", id: twice.id, amount: 9500, per: "month" });
  heldOn.push((await byId(twice.id)).value === 9500 && (await still()));
  check("twice: a note, a call or a new price is not the answer, so it stays out and is still asked", heldOn.every(Boolean), heldOn);
  process.env.RN_MONEY = "1";
  const real = await act({ type: "pipeline.keep", ids: [twice.id] });
  e = await byId(twice.id);
  check("Still real: it counts again from this month, and Merlin says so", real.message === `${twice.name} counts again.` && e.start === "2027-02" && e.moved === 2 && !P.inDoubt(e, FEB) && !(await asks(twice.id)).length, [real.message, e.start, e.moved]);
  await act({ type: "pipeline.unsent", ids: [twice.id], at: e.undoAt });
  check("...Undo: it is asked again", await still());
  delete process.env.RN_MONEY;
  check("...with no Money page, no word of a count", (await act({ type: "pipeline.keep", ids: [twice.id] })).message === "Work starts in February now.");
  const moved = await slip("2026-12");
  await act({ type: "pipeline.terms", id: moved.id, start: "2027-04" });
  check("another month is an answer too, and so is a yes on a call", !P.inDoubt(await stored(moved.id), FEB) && ((v) => v.start === "2027-04" && v.moved === 2)(await stored(moved.id)) && (await slip("2026-12").then(async (n) => (await act({ type: "pipeline.call", id: n.id, how: "yes" }), !P.inDoubt(await stored(n.id), FEB)))));

  const s = await act({ type: "pipeline.signed", id: d.id, start: "2027-02" });
  e = await byId(d.id);
  check("They signed: Won from the month work really starts, with the price it had", s.message === `You won ${d.name}.` && e.stage === "won" && e.won?.rate === 9000 && e.won.start === "2027-02" && e.won.months === 6, [s.message, e.won]);
  check("...a won deal can't be signed again, or closed, or cleared", [await no({ type: "pipeline.signed", id: d.id, start: "2027-02" }), await no({ type: "pipeline.lose", id: d.id })].every(Boolean));
  await act({ type: "pipeline.unsent", id: d.id, at: e.undoAt });
  e = await byId(d.id);
  check("...and Undo takes the win back, terms and all", e.stage === "proposal" && !e.won && e.start === "2027-01" && e.value === 9000, [e.stage, e.won, e.start]);
  const start = await no({ type: "pipeline.signed", id: d.id });
  check("signed with no month: it asks for one", /month/i.test(start ?? ""), start);
  const early = await put("replied");
  await act({ type: "pipeline.signed", id: early.id, start: "2026-11" });
  e = await byId(early.id);
  check("work that started last fall can be won today, with its pay still to add", e.stage === "won" && !e.won && e.start === "2026-11", [e.stage, e.won, e.start]);
  await wipe();
}

console.log("\nCalls, reminders and people");
{
  const today = () => "2027-02-01";
  const d = await put("sent");
  const set = await act({ type: "pipeline.meet", id: d.id, day: "2027-02-03", time: "14:00" });
  let e = await byId(d.id);
  check("a call set: the deal is at Meeting, and that day is the one that matters", set.message === "Call set for Wednesday at 2 PM." && e.stage === "meeting" && e.due === "2027-02-03" && TD.dealCard(e, ctx(today())).title === "Your call is Wednesday at 2 PM.", [set.message, e.stage, e.due, TD.dealCard(e, ctx(today())).title]);
  check("a day that is over, a time that is none: said, nothing changed", [await no({ type: "pipeline.meet", id: d.id, day: "2027-01-20" }), await no({ type: "pipeline.meet", id: d.id, day: "2027-02-04", time: "25:00" }), await no({ type: "pipeline.meet", id: d.id, day: "2027-02-30" })].every(Boolean) && (await byId(d.id)).meet?.day === "2027-02-03");
  // A reminder on the way to the call never pushes the call.
  const rm = await act({ type: "pipeline.remind", id: d.id, day: "2027-02-08", text: "Send the case study" });
  e = await byId(d.id);
  check("a reminder after the call keeps the call's day", rm.message === "Merlin reminds you on Feb 8." && e.due === "2027-02-03" && e.remind?.text === "Send the case study", [rm.message, e.due, e.remind]);
  for (const [how, stage, due] of [["again", "meeting", null], ["time", "meeting", "2027-02-15"], ["nocall", "meeting", "2027-02-02"], ["proposal", "meeting", "2027-02-01"], ["nofit", "meeting", null], ["yes", "proposal", null]] as const) {
    const q = await put("sent");
    const said = await act({ type: "pipeline.call", id: q.id, how, text: "They liked the plan" });
    const w = await byId(q.id);
    const want = how === "nocall" ? "sent" : stage;
    check(`${P.CALL_WORDS[how]}: ${P.STAGE_WORDS[want]}${due ? `, due ${due}` : ""}`, w.stage === want && (due === null || w.due === due) && w.calls?.[0].how === how && (w.stage === "sent" ? /^Merlin reminds you /.test(said.message) : said.message === `Moved to ${P.STAGE_WORDS[w.stage]}.`) && (how === "yes") === !!w.saidYes, [said.message, w.stage, w.due, w.saidYes]);
    if (how === "yes") check("...said yes is still a forecast: nothing is won, and the next thing is to get it signed", !w.won && TD.dealCard(w, ctx(today())).taps[0].t === "They signed", TD.dealCard(w, ctx(today())));
    await act({ type: "pipeline.unsent", id: q.id, at: w.undoAt });
    const back = await byId(q.id);
    check("...Undo: the call and the move are gone", back.stage === "sent" && !back.calls && !back.saidYes, back);
  }
  check("how it went is asked for", /how the call went/.test((await no({ type: "pipeline.call", id: d.id })) ?? ""));

  // The reminder's own day.
  later(7 * DAY);
  e = await byId(d.id);
  const cards = TD.todayCards([e], ctx("2027-02-08"));
  check("on its day the reminder is on the list in the member's own words, beside the call nobody logged", cards.some((k) => k.title === "Send the case study." && k.label === "Reminder") && cards.some((k) => k.step === "log"), cards.map((k) => k.title));
  await act({ type: "pipeline.did", id: d.id, what: "remind", sig: e.sig });
  e = await byId(d.id);
  check("Already did it: the reminder is done, the call still waits to be logged", !e.remind && TD.todayCards([e], ctx("2027-02-08")).every((k) => k.step === "log"));
  const won = await put("proposal");
  await act({ type: "pipeline.signed", id: won.id, start: "2027-03" });
  await act({ type: "pipeline.remind", id: won.id, day: "2027-02-08", text: "Send the invoice" });
  check("a won deal can be reminded about too, and its card opens it", TD.todayCards([await byId(won.id)], ctx("2027-02-08"))[0]?.taps[0].go === "deal");

  // People.
  const p = await put("sent");
  await act({ type: "pipeline.person", id: p.id, name: "Priya Raman", role: "COO", decides: true });
  await act({ type: "pipeline.person", id: p.id, name: "Tom Ash" });
  e = await byId(p.id);
  check("the first person is who the deal is with, the next is added", same(TD.facesOf(e).map((f) => [f.id === P.MAIN_PERSON, f.name, TD.faceLine(f)]), [[true, "Priya Raman", "COO, decides"], [false, "Tom Ash", ""]]), TD.facesOf(e));
  const tom = e.people![0].id;
  await act({ type: "pipeline.person", id: p.id, name: "tom ash", role: "CEO" });
  check("added twice: one Tom, with what was new", (await byId(p.id)).people?.length === 1 && (await byId(p.id)).people![0].role === "CEO", (await byId(p.id)).people);
  await act({ type: "pipeline.person", id: p.id, person: tom, main: true });
  e = await byId(p.id);
  check("Tom made the main person: they change places, and the notes are written to Tom", e.to.name === "tom ash" && e.people![0].name === "Priya Raman" && e.people![0].decides === true, [e.to, e.people]);
  await act({ type: "pipeline.person", id: p.id, person: P.MAIN_PERSON, remove: true });
  e = await byId(p.id);
  check("the main one taken off: the next one steps in", e.to.name === "Priya Raman" && !e.people, [e.to, e.people]);
  for (let i = TD.facesOf(e).length; i < P.DEAL_PEOPLE_MAX; i++) await act({ type: "pipeline.person", id: p.id, name: `Person ${i}` });
  check(`${P.DEAL_PEOPLE_MAX} people is the most, and it is said`, /20 people is the most/.test((await no({ type: "pipeline.person", id: p.id, name: "One More" })) ?? "") && TD.facesOf(await byId(p.id)).length === P.DEAL_PEOPLE_MAX);
  check("a person needs a name", /name/.test((await no({ type: "pipeline.person", id: p.id, name: "  " })) ?? ""));

  // Notes.
  await act({ type: "pipeline.note", id: p.id, text: "First version" });
  const n = (await byId(p.id)).notes[0];
  await act({ type: "pipeline.noteSet", id: p.id, note: n.id!, text: "Second version" });
  check("a note changed", (await byId(p.id)).notes[0].text === "Second version");
  const gone = await act({ type: "pipeline.noteSet", id: p.id, note: n.id!, text: null });
  check("...deleted, and back with Undo", gone.message === "Note deleted." && !(await byId(p.id)).notes.length && (await act({ type: "pipeline.unsent", id: p.id, at: (await byId(p.id)).undoAt })).pipeline!.entries.find((v) => v.id === p.id)!.notes[0].text === "Second version");
  await edit(p.id, (w) => void w.notes.push({ at: at("2027-01-02"), text: "From before notes had names" }));
  await act({ type: "pipeline.noteSet", id: p.id, note: `at:${at("2027-01-02")}`, text: "Changed too" });
  check("...one from before the switch can be changed as well", (await byId(p.id)).notes.some((v) => v.text === "Changed too"));
  await wipe();
}

console.log("\nClosing a deal, clearing targets, Already did it");
{
  const TODAY = "2027-02-08";
  const d = await put("proposal", { value: 9000 });
  await act({ type: "pipeline.remind", id: d.id, day: "2027-02-10", text: "Call Priya" });
  const r = await act({ type: "pipeline.lose", id: d.id, why: "timing", backOn: "2027-05-08" });
  let e = await byId(d.id);
  check("lost, with why and a day to check back", r.message === "Merlin reminds you to check back on May 8." && e.stage === "lost" && e.lostWhy === "timing" && e.backOn === "2027-05-08", [r.message, e.stage]);
  check("a reminder on a deal that has since closed: gone from Today, the follow-ups and the emails", !e.remind && !TD.todayCards([e], ctx("2027-02-10")).length && !(await PA.dueFollowUpsFor(me, clock + 3 * DAY)).length);
  check("the reminder can't be set on it either", /closed/i.test((await no({ type: "pipeline.remind", id: d.id, day: "2027-02-12" })) ?? ""));
  const hidden = (day: string) => T.loadState().then((s) => P.pipelineHidden(s.pipeline![me], RealDate.parse(at(day)), day).has(d.cid));
  check("its company isn't suggested until that day, and is again from then", (await hidden("2027-05-07")) && !(await hidden("2027-05-08")));
  const never = await act({ type: "pipeline.lose", id: d.id, why: "fit", never: true });
  check("Never: kept away for good, and said by name", never.message === `Merlin won't suggest ${d.name} again.` && (await hidden("2029-01-01")) && !TD.todayCards([await byId(d.id)], ctx("2029-01-01")).length, never.message);
  check("a day that is today or over is refused", [await no({ type: "pipeline.lose", id: d.id, backOn: TODAY }), await no({ type: "pipeline.lose", id: d.id, backOn: "2027-01-01" })].every((s) => /Pick a day/.test(s ?? "")));
  // Closed from anywhere else (a menu, the connector): three months, so only Never is for good.
  const m = await put("sent");
  const shutAt = await act({ type: "pipeline.close", id: m.id, stage: "lost" });
  check("closed from another page: a day to check back, three months on", (await byId(m.id)).backOn === "2027-05-08", (await byId(m.id)).backOn);
  const held = await act({ type: "pipeline.move", id: (await put("sent")).id, stage: "notnow" });
  check("...and the day is said, never that Merlin won't ask", shutAt.message === "Merlin reminds you to check back on May 8." && held.message === "Merlin reminds you to check back on May 8.", [shutAt.message, held.message]);
  const end = await put("sent");
  await act({ type: "pipeline.lose", id: end.id, stage: "notnow", backOn: "2027-02-28" });
  e = await byId(end.id);
  check("Put on hold is Not now with its day, never Lost", e.stage === "notnow" && e.backOn === "2027-02-28" && TD.closedLine(e, ctx(TODAY)) === "Not now, back Feb 28", e.stage);
  await wipe();

  // Three old targets and a new one.
  const t = [await put(), await put(), await put(), await put()];
  for (const x of t.slice(0, 3)) await edit(x.id, (w) => Object.assign(w, { dates: { reach: at("2027-01-10") }, createdAt: at("2027-01-10"), lastOut: at("2027-01-10"), updatedAt: at("2027-01-10") }));
  let v = await view();
  const old = TD.oldTargets(v.entries, ctx(TODAY));
  check("three are old enough to clear, the new one isn't", same(old.map((x) => x.id).sort(), t.slice(0, 3).map((x) => x.id).sort()), old.map((x) => x.name));
  const cleared = await act({ type: "pipeline.clear", ids: old.map((x) => x.id) });
  v = cleared.pipeline!;
  check("Clear 3 targets: said, and they wait in Closed", cleared.message === "3 targets moved to Closed." && TD.closedOf(v.entries, ctx(TODAY)).ended.length === 3 && TD.boardOf(v.entries, "reach", ctx(TODAY)).length === 1);
  const undoAt = v.entries.find((x) => x.id === t[0].id)!.undoAt;
  await act({ type: "pipeline.note", id: t[1].id, text: "Typed in another tab" });
  const undone = await act({ type: "pipeline.unsent", ids: old.map((x) => x.id), at: undoAt });
  v = undone.pipeline!;
  check("Undo brings all three back, and a note typed since on one of them stays", TD.boardOf(v.entries, "reach", ctx(TODAY)).length === 4 && v.entries.find((x) => x.id === t[1].id)!.notes[0].text === "Typed in another tab", [undone.message, v.entries.map((x) => [x.name, x.stage])]);
  await act({ type: "pipeline.move", id: t[1].id, stage: "replied" });
  check("one that moved on since the list was drawn is left alone, and an empty list says so", /moved on/.test((await no({ type: "pipeline.clear", ids: [t[1].id] })) ?? "") && (await byId(t[1].id)).stage === "replied" && /Tick/.test((await no({ type: "pipeline.clear", ids: [] })) ?? ""), [await no({ type: "pipeline.clear", ids: [t[1].id] }), await no({ type: "pipeline.clear", ids: [] })]);
  const wrote = await act({ type: "pipeline.wrote", ids: [t[0].id, t[2].id] });
  check("wrote to them already: at Sent, with a day to follow up", wrote.message === "Moved 2 targets to Sent." && [t[0], t[2]].every((x) => ((w) => w.stage === "sent" && !!w.due)(wrote.pipeline!.entries.find((y) => y.id === x.id)!)), wrote.message);

  // Already did it, on each kind of card.
  await wipe();
  const s = await put("sent");
  await edit(s.id, (w) => Object.assign(w, { due: "2027-02-05", lastOut: at("2027-02-02") }));
  e = await byId(s.id);
  const did = await act({ type: "pipeline.did", id: s.id, what: "step", sig: e.sig });
  check("a follow-up done elsewhere: counted once, the next day set", /^Merlin reminds you/.test(did.message) && (await byId(s.id)).follow === 1 && !TD.todayCards([await byId(s.id)], ctx(TODAY)).length, did.message);
  const twice = await act({ type: "pipeline.did", id: s.id, what: "step", sig: e.sig });
  check("...tapped again, or from a tab that is behind: nothing more happens", twice.message === "That deal has moved on, so nothing changed." && (await byId(s.id)).follow === 1);
  const c = await put("sent");
  await act({ type: "pipeline.lose", id: c.id, why: "timing", backOn: "2027-02-09" });
  later(DAY);
  e = await byId(c.id);
  check("a check-back is on the list on its day", TD.todayCards([e], ctx("2027-02-09"))[0]?.step === "back");
  const back = await act({ type: "pipeline.did", id: c.id, what: "back", sig: e.sig });
  e = await byId(c.id);
  check("...already did it: the same deal is at Sent again, and nothing is left of the close", /^Back to Sent\./.test(back.message) && e.stage === "sent" && !e.backOn && !e.lostWhy && e.follow === 0, [back.message, e.stage]);
  await wipe();
}

/* ---------- 7. every stage to every stage ---------- */
console.log("\nEvery stage to every stage");
{
  /** All a deal can have at once, whatever its stage allows. */
  const full = (stage: Stage): Partial<PipelineEntry> => ({
    stage, dates: { reach: at("2027-01-02"), sent: at("2027-01-05"), ...(LINE.indexOf(stage) > 1 && stage !== "sent" ? { replied: at("2027-01-08") } : {}), [stage]: at("2027-01-20") }, due: P.isOpen(stage) && stage !== "reach" ? "2027-02-10" : null, lastOut: at("2027-01-20"), updatedAt: at("2027-01-20"),
    value: { amount: 9000, per: "month" }, start: stage === "proposal" ? "2027-01" : "2026-12", months: 6, people: [{ id: "p1", name: "Tom Ash" }], calls: [{ id: "c1", at: at("2027-01-21"), how: "again" }], notes: [{ id: "n1", at: at("2027-01-21"), text: "Keep me" }],
    ...(stage === "proposal" ? { moved: 1, saidYes: "2027-01-22", onTrack: "2027-01" } : {}), ...(stage === "meeting" || stage === "proposal" ? { meet: { day: "2027-02-12", time: "10:00", at: at("2027-01-21") } } : {}),
    ...(P.isOpen(stage) || stage === "won" ? { remind: { day: "2027-02-20", text: "My own words", at: at("2027-01-21") } } : {}), ...(stage === "lost" || stage === "notnow" ? { lostWhy: "price", backOn: "2027-04-01" } : {}), ...(stage === "won" ? { won: { pricing: "monthly", rate: 9000, hours: null, start: "2027-01", months: 6, merlin: true, at: at("2027-01-20") } } : {}),
  }) as Partial<PipelineEntry>;
  const FIELDS = ["once", "start", "months", "moved", "onTrack", "saidYes", "lostWhy", "backOn", "never", "remind", "meet", "people", "calls", "won", "value", "due"] as const;
  const bad: unknown[] = [];
  const undo: unknown[] = [];
  let n = 0;
  const d = await put();
  const base = JSON.stringify(await stored(d.id));
  const start = async (from: Stage) => edit(d.id, (e) => {
    for (const k of Object.keys(e)) delete (e as unknown as Record<string, unknown>)[k];
    Object.assign(e, JSON.parse(base), full(from));
  });
  const core = (e: PipelineEntry) => {
    const { updatedAt: _u, markUndo: _m, ...rest } = e;
    // Which fields a deal has, never the order they were written in.
    return JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(rest))).sort(([a], [b]) => a.localeCompare(b))));
  };
  const runs: [string, (from: Stage) => Record<string, unknown> | null, (from: Stage) => Stage][] = [
    ...P.MOVE_STAGES.map((to): [string, (from: Stage) => Record<string, unknown> | null, (from: Stage) => Stage] => [`moved to ${to}`, (from) => (from === to || (from === "won" && (to === "lost" || to === "notnow")) ? null : { type: "pipeline.move", id: d.id, stage: to, from }), () => to]),
    ["a proposal's three answers", (from) => (P.isOpen(from) || from === "quiet" ? { type: "pipeline.terms", id: d.id, amount: 7000, start: "2027-04", months: 3, stage: "proposal" } : null), () => "proposal"],
    ["they signed", (from) => (P.isOpen(from) || from === "quiet" ? { type: "pipeline.signed", id: d.id, start: "2027-03" } : null), () => "won"],
    ["lost with a day", (from) => (from === "won" ? null : { type: "pipeline.lose", id: d.id, stage: "lost", why: "price", backOn: "2027-06-01" }), () => "lost"],
    ["on hold", (from) => (from === "won" ? null : { type: "pipeline.lose", id: d.id, stage: "notnow", backOn: "2027-06-01" }), () => "notnow"],
    ["reopened", (from) => (P.isOpen(from) ? null : { type: "pipeline.reopen", id: d.id }), () => "sent"],
    ["a call set", (from) => (P.isOpen(from) || from === "quiet" ? { type: "pipeline.meet", id: d.id, day: "2027-02-20" } : null), (from) => (from === "proposal" ? "proposal" : "meeting")],
  ];
  for (const from of P.STAGES)
    for (const [name, a, to] of runs) {
      const what = a(from);
      if (!what) continue;
      await start(from);
      const was = core(await stored(d.id));
      const said = await act(what).then((r) => r.message, (e: Error) => `refused: ${e.message}`);
      const e = await stored(d.id);
      n++;
      const s = e.stage;
      const faults = [
        name !== "reopened" && s !== to(from) && `is at ${s}`,
        name === "reopened" && !P.isOpen(s) && "is not open",
        /^refused/.test(said) && said,
        s !== "proposal" && (e.saidYes || e.moved || e.onTrack) && "keeps a yes, a move or a month check",
        s !== "meeting" && s !== "proposal" && e.meet && "keeps a call",
        s !== "lost" && s !== "notnow" && (e.lostWhy || e.backOn || e.never) && "keeps why it closed",
        (s === "lost" || s === "notnow") && !e.backOn && !e.never && "is closed for good, and nobody said Never",
        !P.isOpen(s) && s !== "won" && e.remind && "keeps a reminder",
        (P.isOpen(s) || s === "won") && (P.isOpen(from) || from === "won") && e.remind?.text !== "My own words" && "lost the member's reminder",
        (!P.isOpen(s) || s === "reach") && e.due && "has a day to follow up",
        P.isOpen(s) && s !== "reach" && !e.due && "has no day to follow up",
        s !== "won" && e.won && "keeps a win's terms",
        s === "proposal" && e.start && e.start < "2027-02" && from !== "proposal" && "counts from a month long over",
        (e.notes[0]?.text !== "Keep me" || e.people?.[0]?.name !== "Tom Ash" || e.calls?.length !== 1) && "lost a note, a person or a call",
      ].filter(Boolean);
      if (faults.length) bad.push([from, name, faults, said, Object.fromEntries(FIELDS.filter((k) => k in e).map((k) => [k, e[k as keyof PipelineEntry]]))]);
      const u = await no({ type: "pipeline.unsent", id: d.id, at: e.markUndo && P.undoAtOf(e.markUndo) });
      if (u !== null || core(await stored(d.id)) !== was) undo.push([from, name, u, was, core(await stored(d.id))]);
    }
  check(`${n} moves: each lands where it says, keeps what is the member's, and drops what belonged to the old stage`, !bad.length, bad.slice(0, 4));
  check(`...and Undo puts each one back exactly as it was`, !undo.length, undo.slice(0, 2));
  await wipe();
}

/* ---------- 8. two tabs, and a company put in again ---------- */
console.log("\nTwo tabs");
{
  const d = await put("sent");
  const a = await byId(d.id);
  // Tab B closes the deal while tab A still shows it.
  await act({ type: "pipeline.lose", id: d.id, why: "price", backOn: "2027-06-01" });
  const says = [
    await no({ type: "pipeline.call", id: d.id, how: "again", text: "I typed a lot here" }), await no({ type: "pipeline.meet", id: d.id, day: "2027-02-20" }), await no({ type: "pipeline.terms", id: d.id, amount: 9000, stage: "proposal" }), await no({ type: "pipeline.signed", id: d.id, start: "2027-03" }), await no({ type: "pipeline.followed", id: d.id }),
  ];
  check("closed in the other tab: every tap here says so, in words that say what to do", says.every((s) => !!s && /closed|open anymore/.test(s)), says);
  check("...Already did it from before the close changes nothing", (await act({ type: "pipeline.did", id: d.id, what: "step", sig: a.sig })).message === "That deal has moved on, so nothing changed." && (await byId(d.id)).stage === "lost");
  // An Undo from before the last tap is not that tap's.
  const first = (await byId(d.id)).undoAt!;
  later(60_000);
  await act({ type: "pipeline.reopen", id: d.id });
  check("an old Undo never takes back a newer tap", /can't be undone/.test((await no({ type: "pipeline.unsent", id: d.id, at: first })) ?? "") && (await byId(d.id)).stage === "sent");
  // The tap's own fields go back; what came in since stays.
  await act({ type: "pipeline.terms", id: d.id, amount: 5000 });
  const tap = (await byId(d.id)).undoAt!;
  await edit(d.id, (e) => Object.assign(e, { stage: "replied", dates: { ...e.dates, replied: new Date(clock).toISOString() }, via: { ...e.via, replied: "gmail" } }));
  await act({ type: "pipeline.unsent", id: d.id, at: tap });
  let e = await byId(d.id);
  check("a reply came in since: Undo takes the price off and leaves the reply", e.value === null && e.stage === "replied", [e.value, e.stage]);
  await act({ type: "pipeline.terms", id: d.id, amount: 5000 });
  const at10 = (await byId(d.id)).undoAt!;
  later(P.MARK_UNDO_MS + 1000);
  check("after its few minutes Undo is over, and says to move it by hand", /by hand/.test((await no({ type: "pipeline.unsent", id: d.id, at: at10 })) ?? "") && (await byId(d.id)).value === 5000);
  await act({ type: "pipeline.note", id: d.id, text: "x" });
  check("...and the copy it kept, with its names, is forgotten at the member's next tap", ((m) => !m || P.undoAtOf(m) !== at10)((await stored(d.id)).markUndo));
  // The same button twice at once.
  const both = await Promise.all([act({ type: "pipeline.person", id: d.id, name: "Renee Oduya" }), act({ type: "pipeline.person", id: d.id, name: "Renee Oduya" })]);
  e = await byId(d.id);
  check("a person added in both at once is there once", both.length === 2 && TD.facesOf(e).filter((f) => f.name === "Renee Oduya").length === 1, TD.facesOf(e));
  await act({ type: "pipeline.remove", id: d.id });
  check("removed in the other tab: said, never an error page", /isn't there|anymore|gone/i.test((await no({ type: "pipeline.note", id: d.id, text: "y" })) ?? ""), await no({ type: "pipeline.note", id: d.id, text: "y" }));
  await wipe();
}
console.log("\nA company put in again");
{
  const d = await put("proposal", { value: 9000 });
  await act({ type: "pipeline.note", id: d.id, text: "Budget is set in January" });
  await act({ type: "pipeline.lose", id: d.id, why: "timing", backOn: "2027-05-01" });
  await act({ type: "pipeline.add", companyIds: [pub(d.cid)] });
  let v = await view();
  check("added again before its day: the same deal is a target, with its notes and price, and no check-back is left", v.entries.length === 1 && v.entries[0].id === d.id && v.entries[0].stage === "reach" && v.entries[0].notes[0].text === "Budget is set in January" && v.entries[0].value === 9000 && !v.entries[0].backOn && !TD.todayCards(v.entries, ctx("2027-05-01")).some((c) => c.step === "back"), v.entries.map((e) => [e.id, e.stage, e.backOn]));
  await act({ type: "pipeline.lose", id: d.id, why: "timing", backOn: "2027-05-01" });
  await act({ type: "pipeline.sent", companyId: pub(d.cid), mark: true });
  v = await view();
  check("written to again before its day: the same deal is at Sent", v.entries.length === 1 && v.entries[0].stage === "sent" && !v.entries[0].backOn, v.entries.map((e) => [e.id, e.stage]));
  await act({ type: "pipeline.unsent", id: d.id, at: v.entries[0].undoAt });
  v = await view();
  check("...Undo closes it again with its day, and never deletes it", v.entries.length === 1 && v.entries[0].stage === "lost" && v.entries[0].backOn === "2027-05-01" && v.entries[0].notes.length === 1, v.entries.map((e) => [e.id, e.stage, e.backOn]));
  // Never means Merlin doesn't bring it up. The member still can.
  await act({ type: "pipeline.lose", id: d.id, never: true });
  await act({ type: "pipeline.add", companyIds: [pub(d.cid)] });
  v = await view();
  const now = v.entries.filter((e) => P.isOpen(e.stage));
  check("the member can put a company back in that they said Never to", now.length === 1, v.entries.map((e) => [e.stage, e.never]));
  // Two closed deals at one company, one open: the other can't open beside it.
  const shut = v.entries.find((e) => !P.isOpen(e.stage));
  if (shut) check("...and the old one can't open beside it", /another open deal/.test((await no({ type: "pipeline.reopen", id: shut.id })) ?? ""));
  await wipe();
  const q = await put("sent");
  await edit(q.id, (e) => Object.assign(e, { stage: "quiet", dates: { ...e.dates, quiet: at("2027-01-20") }, due: null, follow: 3 }));
  await act({ type: "pipeline.add", companyIds: [pub(q.cid)] });
  check("a quiet deal added again comes back where it was", ((e) => e.length === 1 && P.isOpen(e[0].stage))((await view()).entries), (await view()).entries.map((e) => e.stage));
  await edit(q.id, (e) => Object.assign(e, { stage: "quiet", dates: { ...e.dates, quiet: at("2027-01-20") }, due: null, lastOut: at("2027-01-10") }));
  await act({ type: "pipeline.followed", id: q.id });
  check("...and a follow-up that went out on one opens it again", ((e) => e.stage === "sent" && !!e.due)(await byId(q.id)), (await byId(q.id)).stage);
  await wipe();
}

console.log("\nThe member's own day on the server");
{
  // 2027-02-09, 15:01 UTC now. Midnight in Tokyo: the 10th there, still the 9th in Los Angeles.
  const zone = (tz: string) => T.tableInternals.mutate((s) => void ((s.zones ??= {})[me] = tz));
  const utc = new Date(clock).toISOString();
  for (const [tz, today] of [["Asia/Tokyo", "2027-02-10"], ["America/Los_Angeles", "2027-02-09"]] as const) {
    await zone(tz);
    const d = await put("sent");
    await act({ type: "pipeline.call", id: d.id, how: "proposal" });
    const e = await byId(d.id);
    check(`${tz}: "from today" is their day (${today})`, e.due === today, [utc, e.due]);
    check("...a day already over there is refused, their own today is not", /from today on/.test((await no({ type: "pipeline.meet", id: d.id, day: P.addDays(today, -1) })) ?? "") && (await no({ type: "pipeline.meet", id: d.id, day: today })) === null);
  }
  await zone("America/New_York");
  const far = await put("sent");
  check("the day their screen has wins over the last zone Merlin saw", (await act({ type: "pipeline.call", id: far.id, how: "proposal", today: "2027-02-10" })).pipeline!.entries.find((e) => e.id === far.id)!.due === "2027-02-10");
  // Two follow-ups done, the next day tomorrow for them: at 8 PM in Los Angeles it is tomorrow already by UTC.
  const eve = Date.parse("2027-02-10T04:00:00.000Z");
  const mine = { gmail: true, today: localDay(eve, "America/Los_Angeles") };
  const last = { ...(await stored((await put("sent")).id)), follow: 2, due: "2027-02-10", lastOut: at("2027-02-05"), remind: undefined };
  const at8 = structuredClone(last);
  P.detectEntry(at8, {}, eve, mine);
  const next = structuredClone(last);
  P.detectEntry(next, {}, eve + DAY, { ...mine, today: localDay(eve + DAY, "America/Los_Angeles") });
  check("a deal goes quiet on the member's own day, not on the day by UTC", mine.today === "2027-02-09" && at8.stage === "sent" && next.stage === "quiet", [mine.today, at8.stage, next.stage]);
  check("...and asks whether they replied on that day too", !P.askReply(last, false, eve, mine.today) && P.askReply(last, false, eve, "2027-02-10"));
  const made = structuredClone(last);
  P.introAnswered(made, "made", eve, mine.today);
  check("an intro made is due that same day on their calendar", made.due === "2027-02-09", made.due);
  await wipe();
}

/* ---------- 9. private ---------- */
console.log("\nWhat stays private");
{
  const SECRET = ["Zebulon Quarrymade", "sapphire budget", "marigold reminder", "obsidian note", "Persimmon Halewright"];
  const d = await put("meeting", { value: 9000 });
  await act({ type: "pipeline.person", id: d.id, name: "Ola Berg", role: "CEO" });
  await act({ type: "pipeline.person", id: d.id, name: SECRET[0], role: "Chief of nothing" });
  await act({ type: "pipeline.call", id: d.id, how: "again", text: `They have a ${SECRET[1]}` });
  await act({ type: "pipeline.remind", id: d.id, day: "2027-02-10", text: `${SECRET[2]} with ${SECRET[4]}` });
  await act({ type: "pipeline.lose", id: (await put("sent")).id, why: "price", never: true });
  const tool = JSON.stringify(await TOOLS.myPipeline({ member: { id: me, token: tok } } as never));
  check("the connector never prints a person, a call's words or a reminder's words", !SECRET.some((s) => tool.includes(s)) && tool.length > 50, SECRET.filter((s) => tool.includes(s)));
  later(DAY);
  const due = JSON.stringify(await PA.dueFollowUpsFor(me));
  check("a reminder is in the member's own follow-ups on its day", due.includes("remind") || due.length > 2, due.slice(0, 200));
  const others = await Promise.all([TOK.NEW, TOK.LONG].map((t) => view(t)));
  check("nobody else's pipeline has any of it", !SECRET.some((s) => JSON.stringify(others).includes(s)));
  const says = [await no({ type: "pipeline.meet", id: d.id, day: "nope" }), await no({ type: "pipeline.person", id: d.id, person: "zz", main: true }), await no({ type: "pipeline.noteSet", id: d.id, note: "zz", text: "a" })];
  check("no refusal repeats what is on the deal", says.every((s) => !!s && !SECRET.some((w) => s.includes(w))), says);
  check("another member's deal can't be touched", !!(await no({ type: "pipeline.call", id: d.id, how: "yes" }, TOK.LONG)) && !!(await no({ type: "pipeline.lose", id: d.id }, TOK.NEW)));

  // Google disconnected and deleted: who came from there goes, with the words that name them. What the member typed about anyone else stays.
  await edit(d.id, (e) => {
    e.people = [{ id: "g1", name: SECRET[4], google: true }, { id: "m1", name: "Tom Ash" }];
    e.calls = [{ id: "c1", at: at("2027-02-01"), how: "again", text: `${SECRET[4]} was on it` }, { id: "c2", at: at("2027-02-02"), how: "again", text: "Tom was on it" }];
    e.remind = { day: "2027-03-01", text: `Write to ${SECRET[4]}`, at: at("2027-02-02") };
  });
  const log = JSON.parse(JSON.stringify((await T.loadState()).pipeline![me])) as Parameters<typeof P.forgetGoogle>[0];
  P.forgetGoogle(log, { gmail: true, calendar: true, google: true, names: new Set([SECRET[4].toLowerCase()]), emails: new Set() });
  const left = log.entries.find((e) => e.id === d.id)!;
  check("Google data deleted: the person, and the words that name them, are gone; the rest stays", !JSON.stringify(log).includes(SECRET[4]) && left.people?.length === 1 && left.calls![1].text === "Tom was on it" && !left.calls![0].text && left.remind?.day === "2027-03-01", left);
}

console.log("\nDisconnect Google: what the member made or typed stays");
{
  await wipe();
  const forget = (e: PipelineEntry, o: object = {}) => {
    const log = JSON.parse(JSON.stringify({ entries: [e], intros: [] })) as Parameters<typeof P.forgetGoogle>[0];
    P.forgetGoogle(log, { gmail: true, calendar: true, google: true, names: new Set(["gwen mailmark"]), emails: new Set(), ...o });
    return log.entries[0] as PipelineEntry | undefined;
  };
  const gmail = async (o: object) => {
    const d = await put("reach");
    await edit(d.id, (e) => Object.assign(e, { stage: "sent", source: "gmail", dates: { sent: iso(clock) }, via: { sent: "gmail" }, to: { name: "Gwen Mailmark", role: "ZTITLEGM", google: true }, log: [{ at: iso(clock), text: "Sent by email (your Gmail)" }], updatedAt: iso(clock), ...o }));
    return d.id;
  };
  const iso = (ms: number) => new Date(ms).toISOString();
  const bare = await gmail({});
  check("a deal only Gmail ever touched goes", !forget(await stored(bare)));
  await act({ type: "pipeline.person", id: bare, person: "main", name: "Gwen M. Mailmark", role: "ZTITLEGM" });
  const kin = forget(await stored(bare));
  check("a middle initial added to a Google name: the deal stays, her name and Google's title go", !!kin && !kin.to.name && !kin.to.role && !kin.to.typed, kin);
  const own = await gmail({});
  await act({ type: "pipeline.person", id: own, name: "Tom Ash", role: "CEO" });
  await act({ type: "pipeline.person", id: own, person: (await stored(own)).people!.find((p) => p.name === "Tom Ash")!.id, main: true });
  await act({ type: "pipeline.call", id: own, how: "again", text: "Tom wants numbers" });
  await act({ type: "pipeline.remind", id: own, day: P.addDays(P.dayOf(clock), 30), text: "Write to Tom" });
  const typed = forget(await stored(own));
  check("a person the member typed and made the main one stays, with the call and the reminder about them", typed?.to.name === "Tom Ash" && typed.calls?.[0].text === "Tom wants numbers" && typed.remind?.text === "Write to Tom" && !JSON.stringify(typed).includes("Mailmark"), typed);
  const hand = await put("sent", { value: 9000 });
  await edit(hand.id, (e) => Object.assign(e, { via: { ...e.via, sent: "gmail" }, seen: { ...e.seen, next: "2027-12-20" }, due: "2027-12-20", stage: "meeting" }));
  const kept = forget(await stored(hand.id));
  check("a deal added by hand with a price stays, and the calendar's day goes", kept?.value?.amount === 9000 && kept.due !== "2027-12-20", kept);

  const { oldCopiesTick } = await import("../lib/oldCopies");
  const quiet = async () => {
    const log = console.log;
    console.log = () => {};
    delete (globalThis as { __merlinOldCopies?: number }).__merlinOldCopies;
    await oldCopiesTick(clock).finally(() => (console.log = log));
  };
  const last = await put("sent");
  await act({ type: "pipeline.remind", id: last.id, day: P.addDays(P.dayOf(clock), 9), text: "Undo me" });
  await quiet();
  const u = (await stored(last.id)).markUndo;
  check("the daily sweep leaves an Undo from this minute", !!u, u);
  later(P.MARK_UNDO_MS + 1000);
  await quiet();
  check("...and takes it once its ten minutes are over", !(await stored(last.id)).markUndo);
  await wipe();
}

/* ---------- 10. Already did it, an introducer's answer, and a contract on a deal ---------- */
console.log("\nAlready did it, on every kind of card");
{
  // To the last week of a month, so a start month is a few days ahead.
  while (Number(localDay(clock, "UTC").slice(8)) !== 26) later(DAY);
  const today = localDay(clock, "UTC");
  const ago = (n: number) => new Date(clock - n * DAY).toISOString();
  const due = { due: today };
  const kinds: [string, Stage, () => Partial<PipelineEntry>][] = [
    ["start", "reach", () => ({})],
    ["ask", "sent", () => ({ ...due, lastOut: ago(5) })],
    ["reply", "replied", () => ({ ...due, dates: { sent: ago(9), replied: ago(2) }, lastOut: ago(9) })],
    ["book", "replied", () => ({ ...due, dates: { sent: ago(9), replied: ago(6) }, lastOut: ago(4), follow: 1 })],
    ["follow", "meeting", () => ({ ...due, lastOut: ago(4) })],
    ["again", "meeting", () => ({ ...due, lastOut: ago(4), calls: [{ id: "c1", at: ago(0), how: "again" }] })],
    ["log", "meeting", () => ({ due: null, meet: { day: P.addDays(today, -1), time: "14:00", at: ago(5) } })],
    ["check", "proposal", () => ({ ...due, lastOut: ago(4) })],
    ["signed", "proposal", () => ({ ...due, lastOut: ago(4), saidYes: P.addDays(today, -3), dates: { sent: ago(9), proposal: ago(3) } })],
    ["track", "proposal", () => ({ due: P.addDays(today, 9), start: M.plusMonths(today.slice(0, 7), 1), value: { amount: 9000, per: "month" } })],
    ["remind", "sent", () => ({ due: today, remind: { day: today, text: "Send the case study", at: ago(3) } })],
    ["ask", "sent", () => ({ due: today, remind: { day: today, at: ago(3) } })],
    ["back", "lost", () => ({ due: null, backOn: today, lostWhy: "timing" })],
  ] as never;
  const bad: unknown[] = [];
  for (const [want, stage, f] of kinds) {
    await wipe();
    const d = await put(stage === "lost" ? "sent" : stage);
    if (stage === "lost") await act({ type: "pipeline.lose", id: d.id, why: "timing", backOn: P.addDays(today, 1) });
    await edit(d.id, (e) => void Object.assign(e, f()));
    const e = await byId(d.id);
    const c = TD.todayCards([e], ctx(today))[0];
    if (c?.step !== want || !c.did) {
      bad.push([want, stage, "no such card", c?.step, c?.title]);
      continue;
    }
    const r = c.did.go === "wrote" ? await act({ type: "pipeline.wrote", ids: [d.id] }) : await act({ type: "pipeline.did", id: d.id, what: c.did.go, sig: e.sig });
    const after = TD.todayCards([await byId(d.id)], ctx(today));
    if (/moved on/.test(r.message) || after.some((x) => x.key === c.key)) bad.push([want, stage, r.message, after.map((x) => [x.step, x.title])]);
  }
  check(`${kinds.length} kinds of card: that very card is off the list`, !bad.length, bad);
  await wipe();
}

console.log("\nAn introducer's answer");
{
  const LEAH = "mem_loop_leah";
  const now = (ms = 0) => new Date(clock + ms).toISOString();
  const today = () => localDay(clock, "UTC");
  const step = (e: PipelineRec) => N.dealNext(N.factsOf(e, { today: today(), lastOut: e.lastOut ?? null })).title;
  const conv = (f: (c: { messages: { id: string; by: string; at: string; text: string }[]; readAt: { a?: string; b?: string } }) => void) => T.tableInternals.mutate((s) => f(s.conversations!.find((c) => c.id === "cvpipe2leah")! as never));
  const says = (by: string) => conv((c) => c.messages.push({ id: `mp${c.messages.length}`, by, at: now(), text: "Made up." }));
  /** A deal whose way in is Leah, asked a week ago on Merlin; she answered just now, and the member has not opened it. */
  const asked = async () => {
    const d = await put("sent");
    await T.tableInternals.mutate((s) => {
      const log = s.pipeline![me];
      log.intros.push({ id: `in${d.id}`, companyId: d.cid, introducer: { memberId: LEAH }, status: "asked", askedAt: now(-7 * DAY), entryId: d.id, conversationId: "cvpipe2leah" });
      Object.assign(log.entries.find((e) => e.id === d.id)!, { introId: `in${d.id}`, lastOut: now(-7 * DAY), due: today() });
      s.conversations = [...(s.conversations ?? []).filter((c) => c.id !== "cvpipe2leah"), { id: "cvpipe2leah", a: me, b: LEAH, about: { companyId: "", engagementId: "" }, kind: "partners", messages: [{ id: "mp0", by: me, at: now(-7 * DAY), text: "Would you introduce me?" }, { id: "mp1", by: LEAH, at: now(-60_000), text: "Made up." }], readAt: { a: now(-7 * DAY) }, status: "open", createdAt: now(-7 * DAY) }] as never;
    });
    return d;
  };
  const cardsOf = async (id: string) => TD.todayCards([await byId(id)], ctx(today()));

  let d = await asked();
  let e = await byId(d.id);
  check("Leah answered: read it first, and the button opens her message", step(e) === "Read what Leah wrote" && same((await cardsOf(d.id))[0].taps[0], { t: "Read the answer", go: "read" }) && e.intro?.conversation === "cvpipe2leah", [step(e), await cardsOf(d.id)]);
  later(60_000);
  await act({ type: "pipeline.followed", id: d.id });
  check("a follow-up marked somewhere else, her message never opened: still to be read", step(await byId(d.id)) === "Read what Leah wrote" && (await cardsOf(d.id)).length === 1, step(await byId(d.id)));
  later(60_000);
  await conv((c) => void (c.readAt.a = now()));
  check("...once it was opened, that follow-up counts", step(await byId(d.id)) === "Follow up with Leah" && !(await cardsOf(d.id)).length, step(await byId(d.id)));

  await wipe();
  d = await asked();
  e = await byId(d.id);
  later(60_000);
  const did = await act({ type: "pipeline.did", id: d.id, what: "step", sig: e.sig, event: e.intro!.repliedAt });
  check("Already did it, on that very card: done, and her answer is not asked about again", /^Merlin reminds you /.test(did.message) && step(await byId(d.id)) === "Follow up with Leah" && !(await cardsOf(d.id)).length, [did.message, step(await byId(d.id))]);
  await act({ type: "pipeline.unsent", id: d.id, at: (await byId(d.id)).undoAt });
  check("...Undo: to be read again", step(await byId(d.id)) === "Read what Leah wrote", step(await byId(d.id)));
  await act({ type: "pipeline.did", id: d.id, what: "step", sig: (await byId(d.id)).sig, event: e.intro!.repliedAt });
  later(DAY);
  await says(LEAH);
  check("...she writes again: that one is news", step(await byId(d.id)) === "Read what Leah wrote", step(await byId(d.id)));
  later(60_000);
  await says(me);
  check("...and the member's own message answers her", step(await byId(d.id)) === "Follow up with Leah", step(await byId(d.id)));

  // Tapped on "Nudge Leah" a moment before her answer was on the page: it says nothing about an answer they never saw.
  await wipe();
  d = await asked();
  e = await byId(d.id);
  await act({ type: "pipeline.did", id: d.id, what: "step", sig: e.sig });
  check("a tap from a page that did not show her answer yet leaves it to be read", step(await byId(d.id)) === "Read what Leah wrote", step(await byId(d.id)));

  // Answered by email: nothing on Merlin to open, so the button is what can be done.
  const mail = rec("Kestrel Bio", "sent", { due: MONDAY, intro: { id: "i1", by: "Dana Whitfield", status: "asked", askedAt: at("2026-12-12"), repliedAt: at("2026-12-22") } as never });
  check("an answer that came by email: Write back, on Today and on the deal's page", same([TD.todayCards([mail], ctx())[0].taps[0], TD.dealCard(mail, ctx()).taps[0]], [{ t: "Write back", go: "write" }, { t: "Write back", go: "write" }]), [TD.todayCards([mail], ctx())[0].taps, TD.dealCard(mail, ctx()).taps]);
  await wipe();
}

console.log("\nA contract on a deal, while Contracts is coming soon and once it is open");
{
  const now = (ms = 0) => new Date(clock + ms).toISOString();
  const d = await put("proposal", { value: 9000 });
  const client = { id: "ds_madeup000one", name: "Priya Raman", email: "priya@example.com" };
  const own = { id: "ds_madeup000two", name: "Quinn Loopmade", email: "loop-calm@example.com", sender: true };
  const signed = { at: now(-DAY), ip: "", ua: "", name: "Priya Raman", method: "typed", consent: "", consentVersion: "1", hash: "x" };
  const paper = (who: object) => T.tableInternals.mutate((s) => void (s.documents = [{
    id: "dc_madeup00one", memberId: me, companyId: d.cid, companyPub: pub(d.cid), companyName: d.name, title: "Agreement", fileName: "agreement.pdf", size: 1, pages: [], sha256: "", fields: [], ordered: false, events: [],
    signers: [who, own], createdAt: now(-3 * DAY), updatedAt: now(-DAY), sentAt: now(-2 * DAY), expiresAt: now(20 * DAY),
  }] as never));
  const card = (e: PipelineRec) => TD.todayCards([e], ctx(localDay(clock, "UTC")))[0];
  const step = (e: PipelineRec) => N.dealNext(N.factsOf(e, { today: localDay(clock, "UTC") })).key;
  await paper(client);
  const out = await byId(d.id);
  check("only out: said on the deal, and no button to a page that is closed", out.paper?.state === "Sent, not opened yet" && !N.paperOpens(out.paper) && step(out) === "check", out.paper);
  await paper({ ...client, signed });
  const theirs = await byId(d.id);
  check("...the client signed: still no step that leads to the closed page", theirs.paper?.tone === "you" && !N.paperOpens(theirs.paper) && step(theirs) === "check" && !card(theirs), [step(theirs), card(theirs)]);
  setPlanShow({ soon: ["proposals"] as never });
  const turn = card(theirs);
  check("Contracts open: it opens, and the client's signature makes it the member's turn", N.paperOpens(out.paper!) && step(out) === "check" && turn?.label === "Your turn to sign" && same(turn.taps[0], { t: "Sign the contract", go: "paper" }), [step(out), turn]);
  check("...Already did it there asks when work starts: both have signed", turn?.did?.go === "sign");
  check("...a proposal beside it, with Proposals still closed: no button to that one", !N.paperOpens({ kind: "proposal" }));
  setPlanShow({ soon: ["proposals", "contracts"] as never });
  await T.tableInternals.mutate((s) => void (s.documents = []));
  await wipe();
}

console.log("\nA won deal, and a tap on something changed elsewhere");
{
  const d = await put("proposal", { value: 9000 });
  await act({ type: "pipeline.move", id: d.id, stage: "won", from: "proposal" });
  const lost = [await no({ type: "pipeline.move", id: d.id, stage: "lost", from: "won" }), await no({ type: "pipeline.move", id: d.id, stage: "notnow", from: "won" })];
  check("a won deal never goes to Lost or Not now", lost.every((m) => m === "That one is won.") && (await byId(d.id)).stage === "won", lost);
  check("...and never off Won from a page that did not show it won", [await no({ type: "pipeline.move", id: d.id, stage: "sent" }), await no({ type: "pipeline.move", id: d.id, stage: "sent", from: "proposal" })].every((m) => m === "That deal is won now. Reload the page to move it.") && !!(await byId(d.id)).won);
  const hold = await put("sent");
  check("Put on hold says when Merlin asks again", /^Merlin reminds you to check back on /.test((await act({ type: "pipeline.lose", id: hold.id, from: "sent", stage: "notnow", backOn: "2027-03-01" })).message));
  const price = await put("proposal", { value: 9000 });
  await act({ type: "pipeline.value", id: price.id, value: "12000" });
  check("an old page's price never goes back over a newer one", (await no({ type: "pipeline.value", id: price.id, value: "8000", was: { value: 9000 } })) === P.CHANGED && (await byId(price.id)).value === 12000);
  later(1000);
  const same2 = await act({ type: "pipeline.move", id: price.id, stage: "proposal" });
  check("a tap that changed nothing offers no Undo", !(same2 as { tap?: { ids: string[] } }).tap?.ids.length, same2);
  await wipe();
}

console.log("\nWho the button names");
{
  const back = (o: object) => ((r) => [TD.todayCards([r], ctx())[0].taps[0].t, TD.dealCard(r, ctx()).taps[0].t])(rec("Juniper Field", "replied", { waits: true, on: "2026-12-19", who: "Tom Ash", ...o }));
  check("they replied: Reply to them by name, on Today and on the deal's page", same(back({}), ["Reply to Tom", "Reply to Tom"]), back({}));
  check("...someone else there wrote: nobody is named", same(back({ other: true }), ["Write back", "Write back"]), back({ other: true }));
}

console.log("\nThe drafted note fits the deal's next step");
{
  const { draftFollowUp } = await import("../lib/pipelineNote");
  const note = (o: object) => draftFollowUp({ to: "Priya Raman", company: "Kestrel Bio", stage: "meeting", channel: "email", days: 3, follow: 0, me: { first: "Vera", name: "Vera Tran", fn: "Marketing" }, nudge: true, ...o } as never).body;
  const missed = note({ step: "again", how: "nocall" });
  check("the call didn't happen: no thanks for it, and no proposal promised", /missed each other/.test(missed) && !/Thanks for making|proposal/.test(missed), missed);
  check("call again: asks for the next one", /next call/.test(note({ step: "again", how: "again" })) && !/proposal/.test(note({ step: "again", how: "again" })));
  const yes = note({ stage: "proposal", step: "signed" });
  check("they said yes: never asked to decide", /signed/.test(yes) && !/decide/.test(yes), yes);
  check("the start month passed: asks when the work begins", /begin/.test(note({ stage: "proposal", step: "moved" })) && !/decide/.test(note({ stage: "proposal", step: "moved" })));
  const first = note({ stage: "sent", fresh: true });
  check("someone never written to: a first note, not a follow-up", !/follow|Checking back|my note/i.test(first) && /include you/.test(first), first);
  check("the stage's own note stays where the step says no more", /proposal/.test(note({ step: "book" })) && /decide/.test(note({ stage: "proposal", step: "check" })));
}

console.log("\nHome and the company page say what Pipeline says");
{
  const { followOf } = await import("../lib/dayList");
  const { topOf } = await import("../app/post/ui3/company/pageModel");
  const home = (r: PipelineRec) => followOf({ entries: [r], intros: [], due: [], counts: {}, sees: { gmail: true, calendar: true } } as never, new Map([[r.id, { ...r, companyId: r.company, notes: [], log: [], seen: {}, lastOut: null } as never]]), MONDAY, clock, { off: new Set<string>(), cases: [] as never });
  const replied = rec("Juniper Field", "replied", { waits: true, on: "2026-12-19", who: "Tom Ash" });
  check("they replied: Home has it", home(replied).length === 1, home(replied));
  const put2 = { ...replied, remind: { day: "2026-12-31", at: at(MONDAY, 1) } } as PipelineRec;
  check("...put away until Thursday on Pipeline: put away on Home too", !home(put2).length && !TD.todayCards([put2], ctx()).length, home(put2));
  const shut = rec("Millbrook AI", "lost", { backOn: MONDAY, on: "2026-11-28" });
  check("the day to check back: a row on Home that opens the deal", same(home(shut).map((r) => [r.title, r.act]), [["Check back with Millbrook AI", "deal"]]), home(shut));
  check("...none after Never, and none before its day", !home({ ...shut, never: true } as never).length && !home({ ...shut, backOn: "2026-12-29" } as never).length);
  const top = (r: PipelineRec) => topOf({ name: r.name, locked: false, record: { status: { key: r.stage, word: "", line: "", at: null, ask: null }, wayIn: { kind: "write", nodes: [], head: "", button: "", route: null }, nextStep: { key: "follow", label: "Follow up", due: null, late: 0 } } as never, deal: r, today: MONDAY, daysSince: () => 1 });
  check("the company page on that day", top(shut).head === "Check back with Millbrook AI.", top(shut));
  const said = rec("Kestrel Bio", "proposal", { who: "Priya Raman", saidYes: "2026-12-22" });
  check("...they said yes: not \"your proposal is with them\"", top(said).head === "Kestrel Bio said yes but has not signed yet." && top(said).act === "deal", top(said));
  const over = rec("Kestrel Bio", "meeting", { who: "Priya Raman", meet: { day: "2026-12-27", at: at("2026-12-20") } });
  check("...a call that is over: how did it go", /^How did the call/.test(top(over).head), top(over));
}

console.log("\nTwo copies of a company joined");
{
  const { mergeDuplicateCompanies } = await import("../lib/companyMerge");
  const join = (a: object, b: object) => {
    const base = (id: string, companyId: string) => ({ id, companyId, notes: [], log: [], dates: {}, via: {}, follow: 0, createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-20T10:00:00.000Z" });
    const s = { companies: [{ id: "cx1", name: "Pinewell Labs", at: "2026-12-01T00:00:00.000Z", by: me }, { id: "cx2", name: "Pinewell Labs", at: "2026-12-02T00:00:00.000Z", by: me }], engagements: [], contacts: [], values: {}, unlocks: {}, verifications: {}, ledger: [], pipeline: { [me]: { entries: [{ ...base("e1", "cx1"), ...a }, { ...base("e2", "cx2"), ...b }], intros: [] } } };
    mergeDuplicateCompanies(s as never, { companies: [], engagements: [] } as never, "2026-12-28T00:00:00.000Z", (id) => id);
    return s.pipeline[me].entries as unknown as (PipelineEntry & { notes: { text: string }[]; log: { text: string }[] })[];
  };
  const two = join({ stage: "proposal", remind: { day: "2027-02-07", text: "KREM1", at: at("2026-12-20") } }, { stage: "sent", remind: { day: "2027-02-03", text: "KREM2", at: at("2026-12-21") } });
  check("two reminders: the sooner one stays, the other is kept as a note", two.length === 1 && two[0].remind?.text === "KREM2" && two[0].notes.some((n) => n.text === "KREM1"), two);
  const old = join({ stage: "meeting" }, { stage: "lost", calls: [{ id: "c1", at: at("2026-06-01"), how: "proposal", text: "Send terms" }] });
  check("an old lost deal's call is history, never today's step", old.length === 1 && !old[0].calls?.length && old[0].log.some((l) => /Send terms/.test(l.text)), old);
  const never = join({ stage: "quiet" }, { stage: "lost", never: true, updatedAt: "2026-12-01T10:00:00.000Z" });
  check("Never holds on a deal that went quiet", never.length === 1 && !!never[0].never, never);
}

console.log("\nThe rules of one deal: calls, days, closes and Undo");
{
  const T0 = Date.UTC(2026, 11, 28, 15);
  const day = (n: number) => P.addDays("2026-12-28", n);
  let k = 0;
  const deal = (stage: Stage, o: object = {}) => ({ id: `r${++k}`, companyId: `rc${k}`, stage, channel: "email", to: { name: "Priya Raman", via: "you" }, source: "record", dates: { reach: at("2026-12-01"), sent: at("2026-12-10"), [stage]: at("2026-12-20") }, via: { reach: "you", [stage]: "you" }, due: day(3), follow: 0, lastOut: at("2026-12-10"), seen: {}, notes: [], log: [], createdAt: at("2026-12-01"), updatedAt: at("2026-12-20"), ...o }) as unknown as PipelineEntry;

  // The evening before a call, and the morning of it.
  const eve = deal("meeting", { meet: { day: day(1), at: at("2026-12-20") }, due: day(1) });
  P.logCall(eve, { id: "c1", how: "again" }, T0, day(0));
  check("a call logged the evening before the next one leaves that one booked", eve.meet?.day === day(1) && eve.due === day(1), [eve.meet, eve.due]);
  // Eight in the evening in New York is tomorrow in UTC: the call logged then is today's, and the one the calendar has for tomorrow still comes.
  const night = deal("meeting", { due: day(1), seen: { next: day(1) } });
  P.logCall(night, { id: "c0", how: "again" }, Date.UTC(2026, 11, 29, 1), day(0));
  P.detectEntry(night, { nextDay: day(1) }, Date.UTC(2026, 11, 29, 1), { meets: true, today: day(0) });
  check("...and so does one the calendar has, logged in the evening", night.due === day(1), night.due);
  const cal = deal("meeting", { due: day(9), seen: { next: day(2) } });
  P.detectEntry(cal, { nextDay: day(2) }, T0, { meets: true, today: day(0) });
  check("a note sent before a call keeps the call's day", cal.due === day(2), cal.due);
  const put = deal("meeting", { due: day(9), seen: { put: day(0), next: day(0) } });
  P.detectEntry(put, { nextDay: day(0) }, T0, { meets: true, today: day(0) });
  check("...Not now on the day of the call is heard", put.due === day(9), put.due);
  const la = deal("sent");
  P.detectEntry(la, { nextDay: day(0) }, Date.UTC(2026, 11, 29, 1), { meets: true, today: day(0) });
  check("a call today is today's in Los Angeles, though it is tomorrow in UTC", la.stage === "meeting" && la.due === day(0), [la.stage, la.due]);

  // Reminders beside follow-ups.
  const ring = deal("sent", { remind: { day: day(20), text: "Ring Priya", at: at("2026-12-20") }, due: day(20) });
  P.followedUp(ring, "note", T0, T0);
  check("a follow-up before a reminder's day waits for that day, on Today and on the board", ring.due === day(20), ring.due);
  const asks = deal("meeting", { remind: { day: day(20), text: "Ring Priya", at: at("2026-12-20") }, due: day(20) });
  P.logCall(asks, { id: "c2", how: "proposal" }, T0, day(0));
  check("...but a proposal they asked for is due today", asks.due === day(0), asks.due);
  const off = deal("sent", { due: day(3) });
  P.setRemind(off, { day: day(80) }, T0);
  P.setRemind(off, { day: null }, T0);
  check("a reminder taken off leaves no wait behind", !!off.due && off.due < day(10), off.due);
  const none = [["Pacific/Auckland", Date.UTC(2027, 0, 5, 20)], ["America/Los_Angeles", Date.UTC(2027, 0, 8, 1)]].map(([tz, ms]) => {
    const e = deal("meeting");
    const today = localDay(ms as number, tz as string);
    P.logCall(e, { id: "c3", how: "nocall" }, ms as number, today);
    return [today, e.due];
  });
  check("no call: the next working day of the member's own week", same(none, [["2027-01-06", "2027-01-07"], ["2027-01-07", "2027-01-08"]]), none);

  // Closing, coming back, closing again.
  const twice = deal("sent");
  P.closeEntry(twice, "notnow", T0);
  P.closeEntry(twice, "lost", T0 + 2 * DAY);
  P.reopenEntry(twice, T0 + 3 * DAY);
  P.moveEntry(twice, "notnow", T0 + 40 * DAY);
  check("a deal closed again shows the day it closed last", twice.dates.notnow === new Date(T0 + 40 * DAY).toISOString() && !twice.dates.lost, twice.dates);
  const quiet = (how: (e: PipelineEntry) => void) => {
    const e = deal("sent", { follow: 2, seen: { out: at("2026-12-11") } });
    how(e);
    const due = Date.parse(`${e.due}T15:00:00Z`);
    P.detectEntry(e, {}, due, { gmail: true });
    return e.stage;
  };
  const backs = [(e: PipelineEntry) => (P.moveEntry(e, "lost", T0), P.reopenEntry(e, T0 + DAY)), (e: PipelineEntry) => (P.moveEntry(e, "lost", T0), P.moveEntry(e, "sent", T0 + DAY)), (e: PipelineEntry) => ((e.stage = "quiet"), P.moveEntry(e, "sent", T0 + DAY))].map(quiet);
  check("a deal that comes back is asked about on its next follow-up day, never quiet", backs.every((s) => s === "sent"), backs);

  // Undo.
  const e = deal("proposal", { value: 9000 });
  P.undoable(e, T0, () => P.addNote(e, "KEEPUNDO", T0));
  check("an Undo kept by the new Pipeline is out of date for an older release, so it can't take the deal apart", Date.parse(e.markUndo!.at) < T0 - 365 * DAY && P.undoAtOf(e.markUndo!) === new Date(T0).toISOString(), e.markUndo);
  P.moveEntry(e, "meeting", T0 + 1000);
  const note = deal("sent");
  P.undoable(note, T0, () => P.moveEntry(note, "meeting", T0));
  P.moveEntry(note, "replied", T0 + 1000);
  check("an Undo of a move is refused once the deal has moved again", !P.undoTap(note, T0 + 2000) && note.stage === "replied", note.stage);
  const win = deal("proposal", { value: 9000, start: "2027-01", months: 6 });
  P.undoable(win, T0, () => P.signDeal(win, null, T0));
  win.won = { ...win.won!, rate: 9500 };
  check("a win taken back leaves no terms on the deal", P.undoTap(win, T0 + 1000) && win.stage === "proposal" && !win.won, [win.stage, win.won]);
}

console.log("\nOne tap, one answer");
{
  const d = await put("proposal", { value: 9000 });
  later(1000);
  // As the connector and a workflow send it.
  const won = await act({ type: "pipeline.move", id: d.id, stage: "won", from: "proposal" });
  check("Won through a connector or a workflow keeps the price", (await stored(d.id)).won?.rate === 9000 && /\$9,000 a month/.test(won.message), [(await stored(d.id)).won, won.message]);
  const said = await TOOLS.updatePipeline({ member: { id: me, token: tok } } as never, { entry_id: d.id, action: "move", stage: "Meeting" }).then(() => "", (x: Error) => x.message);
  check("...and the connector is told to reopen a win, never moves one by a stage", /^That deal is won\. Use reopen/.test(said) && (await stored(d.id)).stage === "won", said);
  const n = await put("sent");
  for (let i = 0; i < P.PIPELINE_LIMITS.notes; i++) await edit(n.id, (e) => void e.notes.push({ id: `full${i}`, at: new Date(clock - (100 - i) * 60_000).toISOString(), text: `Note ${i}` } as never));
  later(1000);
  const full = await no({ type: "pipeline.note", id: n.id, text: "One more" });
  check("one note too many: said, and none is dropped", full === P.NOTES_FULL && (await stored(n.id)).notes.length === P.PIPELINE_LIMITS.notes && (await stored(n.id)).notes[0].text === "Note 0", full);
  const c = await put("sent");
  for (const tap of ["tap-call-one", "tap-call-one", "tap-call-two"]) await act({ type: "pipeline.call", id: c.id, how: "again", tap });
  check("the same call sent twice is kept once, a second call is a second one", (await stored(c.id)).calls?.length === 2, (await stored(c.id)).calls);
  const m = await put("sent");
  for (const tap of ["tap-note-one", "tap-note-one", "tap-note-two"]) await act({ type: "pipeline.note", id: m.id, text: "Same words", tap });
  check("...and so is a note", (await stored(m.id)).notes.length === 2, (await stored(m.id)).notes);
  // A price once from an earlier time, and a month's pay typed since on the older page.
  const both = await put("proposal", { value: 9000 });
  await edit(both.id, (e) => void (e.once = 15000));
  check("a price once beside a newer price a month: the month's pay counts", (await byId(both.id)).value === 9000 && !(await byId(both.id)).once, [(await byId(both.id)).value, (await byId(both.id)).once]);
  await wipe();
}

console.log("\nA call on the calendar, a tap and its Undo");
{
  const day = (n: number) => P.addDays(localDay(clock, "UTC"), n);
  const next = (cid: string, d: string) => T.tableInternals.mutate((s) => {
    const n = ((s.network ??= {})[me] ??= {} as never) as { cal?: { at: string; companies: Record<string, object> } };
    ((n.cal ??= { at: new Date(clock).toISOString(), companies: {} } as never).companies as Record<string, object>)[cid] = { next: d };
  });
  const tapOf = (r: unknown) => (r as { tap: { at: string } }).tap.at;
  const d = await put();
  await next(d.cid, day(8));
  later(1000);
  const moved = await act({ type: "pipeline.move", id: d.id, stage: "meeting", from: "reach" });
  const undone = await act({ type: "pipeline.unsent", id: d.id, at: tapOf(moved) } as never);
  const e = await stored(d.id);
  check("moved to Meeting by mistake with a call on the calendar: Undo leaves nothing of that day", e.stage === "reach" && !e.due && !e.seen.next, [undone.message, e.stage, e.due, e.seen]);
  const m = await put();
  await next(m.cid, day(6));
  later(1000);
  const did = await act({ type: "pipeline.wrote", ids: [m.id] } as never).catch((x: Error) => x);
  if (!(did instanceof Error)) {
    check("wrote to them already, with a call booked: what is said is where the deal is", (await stored(m.id)).stage === "meeting" && !/Moved to Sent/.test(did.message), [did.message, (await stored(m.id)).stage]);
    await act({ type: "pipeline.unsent", id: m.id, at: tapOf(did) } as never);
    check("...and Undo takes it back", (await stored(m.id)).stage === "reach", (await stored(m.id)).stage);
  } else check("wrote to them already, with a call booked", false, did.message);
  // A reply Merlin finds in the same moment as a tap that moved nothing is not that tap's to take back.
  const p = await put("sent");
  await T.tableInternals.mutate((s) => {
    const n = s.network![me] as { cal?: { companies: Record<string, object> } };
    delete n.cal!.companies[p.cid];
  });
  await next(p.cid, day(4));
  later(1000);
  const added = await act({ type: "pipeline.person", id: p.id, name: "Tom Ash", role: null, decides: false, tap: "tap-person-1" } as never);
  const at1 = (await stored(p.id)).stage;
  await act({ type: "pipeline.unsent", id: p.id, at: tapOf(added) } as never);
  const left = await stored(p.id);
  check("a person added as the calendar moves the deal: Undo takes the person off and leaves the deal where it is", at1 === "meeting" && left.stage === "meeting" && !left.people?.length, [at1, left.stage, left.people]);
  await wipe();
}

console.log("\nWho the last note went to");
{
  const d = await put("sent");
  await act({ type: "pipeline.person", id: d.id, name: "Priya Raman", role: null, decides: false, tap: "tap-person-2" } as never);
  await act({ type: "pipeline.followed", id: d.id });
  later(DAY);
  await act({ type: "pipeline.person", id: d.id, name: "Tom Ash", role: null, decides: false, tap: "tap-person-3" } as never);
  const tom = (await stored(d.id)).people![0];
  await act({ type: "pipeline.person", id: d.id, person: tom.id, was: "Tom Ash", name: "Tom Ash", role: null, decides: false, main: true } as never);
  const e = await stored(d.id);
  check("Tom made the main person after a note to Priya: nobody wrote to Tom, so his is a first note", e.to.name === "Tom Ash" && P.wroteToAt(e) === null && P.newHere(e), [e.to, e.lastOut]);
  await wipe();
}

console.log("\nA reminder on its own morning");
{
  const e = await put("sent");
  const due = localDay(clock + DAY, "UTC");
  await act({ type: "pipeline.remind", id: e.id, day: due, text: "Ring them" });
  const s = await T.loadState();
  const own = (today: string) => P.dueFollowUps(s, me, clock, undefined, { today, days: () => ({}) }).map((f) => f.entryId);
  check("already their day, still yesterday in UTC: it is on the list", same(own(due), [e.id]), own(due));
  check("...and not a day early", !P.dueFollowUps(s, me, clock + DAY, undefined, { today: localDay(clock, "UTC"), days: () => ({}) }).length);
  await wipe();
}

console.log("\nHome's rows for a reminder and a call");
{
  const { followOf } = await import("../lib/dayList");
  const home = (r: PipelineRec) => followOf({ entries: [r], intros: [], due: [], counts: {}, sees: { gmail: true, calendar: true } } as never, new Map([[r.id, { ...r, companyId: r.company, notes: [], log: [], seen: {}, lastOut: null } as never]]), MONDAY, clock, { off: new Set<string>(), cases: [] as never }).map((x) => [x.why, x.act, x.button]);
  const ring = { day: MONDAY, text: "Ring Priya", at: at("2026-12-20") };
  check("a reminder on a target or a client is a row on Home that opens the deal", same([home(rec("A", "reach", { remind: ring })), home(rec("B", "won", { remind: ring }))], [[["Ring Priya", "deal", "Open the deal"]], [["Ring Priya", "deal", "Open the deal"]]]), [home(rec("A", "reach", { remind: ring })), home(rec("B", "won", { remind: ring }))]);
  const over = home(rec("Kestrel Bio", "meeting", { who: "Priya Raman", due: "2026-12-27", meet: { day: "2026-12-27", at: at("2026-12-20") } }));
  check("a call to log opens the deal, never a drafted note", over.length === 1 && over[0][1] === "deal", over);
}

/* ---------- the same step on every page ---------- */
console.log("\nA note with no answer, past its day");
{
  const N = await import("../lib/dealNext");
  const dayAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const d = await put("sent", { person: "Tom Ashby", channel: "email" });
  await edit(d.id, (e) => void ((e.due = dayAgo(2)), (e.dates.sent = new Date(Date.now() - 6 * 86_400_000).toISOString()), (e.lastOut = e.dates.sent), (e.to = { name: "Tom Ashby" }), delete e.conversationId));
  const says = async () => ((r) => [!!r.ask, N.dealNext(N.factsOf(r, { today: dayAgo(0) })).title, r.next])((await byId(d.id))!);
  const on = await says();
  check("the deal, the Companies list and the connector say Follow up, never a question with nothing to answer it", same(on, [true, "Follow up with Tom", "Follow up, overdue"]), on);
  process.env.RN_PIPE2 = "";
  const off = await says();
  process.env.RN_PIPE2 = "1";
  check("with the switch off they ask, as today", same(off, [true, "No reply seen. Did they reply?", "No reply seen. Did they reply by email?"]), off);
}

/* ---------- the app's own words ---------- */
console.log("\nThe screens' source");
{
  const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
  const page = src("app/post/ui3/work/pipeline/PipelinePage.tsx");
  check("the page is the new one only when the pipeline's own answer says so", /view\?\.pipe2 \? <Pipe2 view=\{view\} \/> : <PipelineBoard \/>/.test(page));
  check("...and its code is loaded only then", /dynamic\(\(\) => import\("\.\/new\/Pipe2"\)/.test(page) && !/from "\.\/new\//.test(page));
  const NEWS = ["Pipe2", "host", "kit", "Today", "Board", "Deal", "Ask", "Sheets"].map((f) => src(`app/post/ui3/work/pipeline/new/${f}.tsx`)).join("\n");
  const types = [...new Set([...NEWS.matchAll(/type: "(pipeline\.[a-zA-Z]+)"/g)].map((m) => m[1]))].sort();
  const store = src("lib/pipeline.ts") + src("lib/tableTypes.ts");
  check(`every action the screens send exists (${types.length} of them)`, types.length > 10 && types.every((t) => store.includes(`type: "${t}"`)), types.filter((t) => !store.includes(`type: "${t}"`)));
  /* New browsers answer a scroll with a promise. An effect that hands it back gives React something to call that is no function,
     and the whole page falls. True of every page, so every page is read. */
  const all = readdirSync(path.join(ROOT, "app"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
  const back = all.filter((f) => /use(Layout)?Effect\(\(\) => (?!void )[^{\n]*scroll(To|By|IntoView)?\(/.test(src(path.join("app", f))));
  check("no effect in the app hands back what a scroll answers", all.length > 300 && !back.length, [all.length, back]);
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
