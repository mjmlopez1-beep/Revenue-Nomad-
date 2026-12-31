/**
 * Deals and Money in the look of Dec 28, 2026 (RN_BI, app/post/ui3/work/pipeline/bi and app/post/ui3/work/money/bi). First what
 * the headline, what to add to the proposals, the four numbers and the lists are made of, in process; then the built app in a browser, on made-up
 * members (scripts/biWorld.mts). Money's own rules are scripts/test-money.mts; the new Pipeline's are scripts/test-pipe2.mts.
 *
 *   npm run build && BI_PORT=4910 npx tsx scripts/test-bi.mts
 *   BI_ONLY=pure     the first half alone, no build and no server
 *   BI_WALK=earned   only the walks with this in their name
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { addsWords, addWords, aimHead, aimNumbers, changesOf, CLOSE_RATE, examplePage, sharesOf, shortOf, standOf, startBy, toAdd, totalsOf, winTime } from "../lib/moneyAim";
import { moneyPage } from "../lib/moneyPage";
import { headWords } from "../lib/moneyWords";
import { applyMoney } from "../lib/moneyBook";
import type { MoneyOp, MoneySource } from "../lib/moneyTypes";
import { localDay } from "../lib/localDay";
import { lostHead, lostRows, needHead, openRows, reached, stagesOf } from "../lib/pipeBi";
import type { PipelineRec } from "../lib/pipeline";
import { BI_DAY, addBoard, addWon } from "./biWorld.mts";
import { chromium, moneyApp } from "./moneyApp.mts";
import { moneyEnv, moneyMember, moneyToken, writeMoneyWorld } from "./moneyWorld.mts";
import { WORLDS } from "./moneyWorlds.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, saw?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok && saw !== undefined) console.log(`     saw ${JSON.stringify(saw)?.slice(0, 600)}`);
};
const is = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const pageOf = (key: string, more: Partial<MoneySource> = {}) => moneyPage({ ...WORLDS[key](), ...more });

/* ---------- the day, the numbers and the lists ---------- */
{
  const p = pageOf("goal");
  is("Vera's plan starts this month and has 12 months", [p.months.length, p.months[0].month, p.months[11].month], [12, "2027-01", "2027-12"]);
  const DAY = p.today;
  /** What a client pays, typed here: from a day, to a day, then nothing more. */
  const pay = (id: string, name: string, dollars: number, start: string, until?: string, then: "ends" | "monthly" = "ends", more: object = {}) => ({ id, name, from: "typed", at: `${DAY}T09:00:00.000Z`, terms: [{ id: `${id}t`, kind: "retainer", cents: dollars * 100, start, ...(until ? { until, then } : { next: "2027-02-01", notice: 0 }), ...more }] }) as never;
  const goalOf = (...g: [string, number][]) => g.map(([from, d]) => ({ from, cents: d * 100 })) as never;
  const offer = (id: string, name: string, dollars: number, start: string, more: object = {}) => ({ id, name, cents: dollars * 100, start, ...more }) as never;
  const own = (o: Partial<MoneySource>) => moneyPage({ today: DAY, clients: [], deals: [], goal: [], suggestions: [], later: {}, drafts: [], ...o } as MoneySource);
  const say = (pg: ReturnType<typeof own>, m = 3) => [aimHead(startBy(pg, m), pg.today), ((a) => a && addWords(a, pg.today))(toAdd(pg, m))];

  // Vera has $12,500 a month of a $20,000 goal, and Larkfield's $12,000 a month from February for six months is only a proposal.
  is("this month and the next are short too: the headline counts them", say(p), ["You're short of your goal in 6 of the next 12 months.", "Add $15,000/mo to proposal pipeline"]);
  is("half signs: $7,500 at 50% is $15,000. Larkfield's work is over in July and the gap runs to December, so it takes nothing off", [CLOSE_RATE, toAdd(p, 3)], [0.5, { cents: 1_500_000, day: null }]);
  const low = pageOf("golden", { goal: goalOf(["2027-01", 17000]) as never });
  is("at $17,000 the gap is back in August: never enough", say(low), ["You're short of your goal in 6 of the next 12 months.", "Add $9,000/mo to proposal pipeline"]);
  const long = (months?: number) => pageOf("golden", { goal: goalOf(["2027-01", 17000]) as never, deals: WORLDS.golden().deals.map((d) => ({ ...d, months })) });
  is("...one that pays to the last short month counts", [say(long(11))[1], say(long(10))[1]], ["Enough proposals are out", "Add $9,000/mo to proposal pipeline"]);
  is("six months to win one: the same $15,000", say(p, 6)[1], "Add $15,000/mo to proposal pipeline");
  const n = aimNumbers(p);
  is("the four numbers", [n.committed, n.best, n.sign, n.gap, n.goal, n.most, n.earned.cents, n.earned.last.cents], [2_950_000, 22_200_000, 7_200_000, { cents: 4_500_000, months: 6 }, 24_000_000, 24_000_000, 850_000, 7_350_000]);

  /* The picture the owner said yes to: $17,000 a month, $8,000 of it paid, Larkfield's $3,000 out. */
  const drawn = (day: string, more: Partial<MoneySource> = {}) => moneyPage({ today: day, clients: [pay("a", "Coppervale Health", 4000, "2026-10-01", "2027-06-30", "monthly"), pay("b", "Norwood Dental", 2500, "2026-11-01", "2027-03-31", "monthly"), pay("c", "Pinecrest Labs", 1500, "2026-09-10", undefined, "ends", { next: "2027-01-10", notice: 15 })], deals: [offer("d", "Larkfield Energy", 3000, "2027-02", { months: 12 })], goal: goalOf(["2026-12", 17000]), suggestions: [], later: {}, drafts: [], ...more } as MoneySource);
  const dec = drawn("2026-12-28");
  is("the approved page's headline and mark", say(dec as never), ["You're short of your goal every month.", "Add $15,000/mo to proposal pipeline"]);
  const nums = (pg: typeof dec) => ((x) => [x.committed / 100, x.best / 100, x.sign / 100, x.gap!.cents / 100, x.gap!.months])(aimNumbers(pg));
  is("...its numbers", nums(dec), [41000, 126000, 30000, 78000, 12]);

  /* The owner's words (Dec 29, 2026): Earned monthly, Start date, renew. Only where they are true. */
  const row_ = (t: object) => own({ clients: [((c) => ({ ...c, terms: [{ ...c.terms[0], ...t }] }))(pay("a", "Coppervale Health", 8500, "2026-10-01", "2027-03-31", "monthly"))] as never });
  const lines_ = (t: object) => row_(t).clients[0].terms[0].rows.slice(0, 1).map((r) => [r.label, r.value])[0];
  is("pay by the month is Earned monthly, with no \"a month\" after it", lines_({}), ["Earned monthly", "$8,500"]);
  is("...a quarter's, an hour's and a project's say what they are", [lines_({ every: 3 }), lines_({ kind: "hourly", cents: 25_000, hours: 20 }), lines_({ kind: "project", until: "2027-03-31" })], [["Retainer", "$8,500 a quarter"], ["Hourly rate", "$250 an hour"], ["Project fee", "$8,500 once"]]);
  is("...and it began on its Start date, begun or not", [row_({}), row_({ start: "2027-06-01", until: undefined })].map((p) => p.clients[0].terms[0].rows.find((r) => r.field === "start")!.label), ["Start date", "Start date"]);
  is("a client who is signed renews; one who is month to month has nothing to renew", [row_({}).rows[0], row_({ until: undefined, then: undefined }).rows[0]].map((r) => [r.lines.forecast, !!r.rolling]), [["If they renew", false], ["Month to month", true]]);
  is("the headline too", ([false, true] as const).map((rolling) => headWords({ k: "goal-if", month: "2027-03", goal: 2_000_000, deals: ["d"], stay: true, gap: null }, { today: DAY, deals: ["Larkfield"], stay: ["Norwood"], rolling, gap: null } as never).title), ["You pass $20,000 in March if Larkfield signs and Norwood renews.", "You pass $20,000 in March if Larkfield signs and Norwood keeps paying."]);

  /* What the mark says. */
  const covered = (more: Partial<MoneySource> = {}) => own({ clients: [pay("a", "Coppervale Health", 9000, "2026-10-01", "2027-07-31"), pay("b", "Norwood Dental", 8000, "2026-10-01")], goal: goalOf(["2027-01", 17000]), ...more });
  is("covered until August: the day to have it out by", say(covered()), ["You're covered until August.", "Add $18,000/mo to proposal pipeline by May 1"]);
  is("...one month to win a client: July 1; six: February 1", [say(covered(), 1)[1], say(covered(), 6)[1]], ["Add $18,000/mo to proposal pipeline by July 1", "Add $18,000/mo to proposal pipeline by February 1"]);
  is("a proposal that starts after the short month does not count", say(covered({ deals: [offer("d", "Larkfield Energy", 6000, "2027-09")] }))[1], "Add $18,000/mo to proposal pipeline by May 1");
  is("...one that starts by then does", say(covered({ deals: [offer("d", "Larkfield Energy", 6000, "2027-08")] }))[1], "Add $12,000/mo to proposal pipeline by May 1");
  is("a one-time project fills no month", say(covered({ deals: [offer("d", "Larkfield Energy", 60000, "2027-05", { once: true })] }))[1], "Add $18,000/mo to proposal pipeline by May 1");
  is("enough is out: said, with no amount", say(covered({ deals: [offer("d", "Larkfield Energy", 18000, "2027-02")] }))[1], "Enough proposals are out");
  is("a hidden deal counts for nothing", (() => { const w = covered({ hidden: [offer("d", "Larkfield Energy", 6000, "2027-02")] }); return [say(w)[1], w.hidden.length]; })(), ["Add $18,000/mo to proposal pipeline by May 1", 1]);
  /* Best case counts every proposal (owner, Dec 29, 2026). The mark does not count one as sure. */
  const only = (more: object = {}, m = 3) => ((pg) => [...say(pg, m), pg.sum.best / 100, pg.sum.pipeline / 100, aimNumbers(pg).gap!.cents / 100])(own({ deals: [offer("d", "Larkfield Energy", 18000, "2027-01", more)], goal: goalOf(["2027-01", 17000]) }));
  is("no signed client, and one proposal reaches the goal: only if it signs, and as much again is to be out", only(), ["You hit your goal through December 2027 if Larkfield signs.", "Add $16,000/mo to proposal pipeline", 216000, 216000, 0]);
  is("...for 3 months and nobody said what is after: the gap is back in April, and it takes nothing off", only({ months: 3 }), ["You're short of your goal in 9 of the next 12 months.", "Add $34,000/mo to proposal pipeline", 54000, 54000, 153000]);
  is("...then month to month: the same as one that runs on", only({ months: 3, then: "monthly" }), only());
  is("...paid once: in no total, and it closes no gap", only({ once: true }), ["You're $17,000 a month short of your goal.", "Add $34,000/mo to proposal pipeline", 0, 0, 204000]);
  is("the months only the proposals cover are said to be so", say(covered({ deals: [offer("d", "Larkfield Energy", 9000, "2027-08")] })), ["You hit your goal through December 2027 if Larkfield signs.", "Add $9,000/mo to proposal pipeline by May 1"]);
  is("two of them: no list of names", say(covered({ deals: [offer("d", "Larkfield Energy", 5000, "2027-08"), offer("e", "Alderbrook Labs", 4000, "2027-08")] }))[0], "You hit your goal through December 2027 if your proposals sign.");
  is("up to the next $500", toAdd(own({ goal: goalOf(["2027-01", 4501]), clients: [pay("a", "Coppervale Health", 0, "2026-10-01")] }), 3), { cents: 950_000, day: null });
  const later = own({ clients: [pay("a", "Coppervale Health", 8000, "2026-10-01", "2027-07-31"), pay("b", "Norwood Dental", 8000, "2026-10-01")], goal: goalOf(["2027-01", 17000]) });
  is("a gap that grows later: the headline gives no one amount, and the mark is about the one a client won now can fill", say(later), ["You're short of your goal every month.", "Add $2,000/mo to proposal pipeline"]);
  is("a long amount has its short form", addWords({ cents: 123_456_700, day: "2027-05-01" }, DAY, true), "Add $1,234,567/mo");

  // February to July are over. That is never taken off what the other months are short.
  const over_ = own({ clients: [pay("a", "Coppervale Health", 24000, "2027-02-01", "2027-07-31"), pay("b", "Norwood Dental", 12500, "2027-08-01")], goal: goalOf(["2027-01", 20000]) });
  check("a month over the goal hides none under it", over_.months.some((m) => m.best > m.goal!) && aimNumbers(over_).gap!.cents === 2_000_000 + 5 * 750_000 && aimNumbers(over_).gap!.months === 6, aimNumbers(over_));
  is("the 12 months of December go into the next year", [pageOf("bi").months[0].month, pageOf("bi").months[11].month], ["2026-12", "2027-11"]);
  is("what could change the plan", changesOf(p).map((c) => [c.face.short, c.line, c.button?.label]), [["Larkfield", "Worth $72,000", "Write a check-in"], ["Norwood", "Can opt out until January 15", "Ask for 6 months"], ["Coppervale", "68% of your income", "Plan the renewal"]]);
  is("who pays: whole percents that come to 100", sharesOf(p).map((s) => s.pct), [68, 32]);
  is("where they stand", p.clients.map((c) => standOf(c, p.today)).sort((a, b) => a.text.localeCompare(b.text)), [{ text: "Can opt out until Jan 15", hot: true }, { text: "Contract ends Mar 31", hot: false }, { text: "Project ends Feb 26", hot: false }]);

  is("no goal", aimHead(startBy(pageOf("golden"), 3), p.today), "Set a goal to see your gap.");
  is("nobody yet", aimHead(startBy(pageOf("bare"), 3), p.today), "Add a client to see your next 12 months.");
  is("every month reaches it", aimHead(startBy(pageOf("committed"), 3), p.today), "You hit your goal through December 2027.");
  // Only January is short: nobody can be won in time for it.
  const near = pageOf("committed", { clients: WORLDS.committed().clients.map((c, k) => (k ? { ...c, terms: c.terms.map((t) => ({ ...t, start: "2027-02-01" })) } : c)) });
  is("only this month is short: nobody can fill it, and every month after it is covered", [startBy(near, 3).k, aimHead(startBy(near, 3), p.today)], ["ahead", "You're $8,000 short of your goal in January."]);
  // Short already, and on into the month a new client could start: no day to wait for, whatever winning takes.
  const months = (short: number[]) => ({ ...p, months: p.months.map((m, i) => ({ ...m, goal: 2_000_000, best: short.includes(i) ? 1_250_000 : 2_000_000 })) });
  const all = months([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  is("one later month is short", aimHead(startBy(months([6]), 3), p.today), "You're $7,500 short of your goal in July.");
  is("covered until the first of several", aimHead(startBy(months([6, 7]), 3), p.today), "You're covered until July if Larkfield signs.");
  is("short every month: now, not a day", [1, 3, 6].map((m) => [startBy(all, m).k, aimHead(startBy(all, m), p.today)]), Array(3).fill(["now", "You're $7,500 a month short of your goal."]));
  is("short without a break into the month to fill: now, and to when", [startBy(months([0, 1, 2, 3, 4]), 3).k, aimHead(startBy(months([0, 1, 2, 3, 4]), 3), p.today)], ["now", "You're $7,500 a month short of your goal through May."]);
  is("this month and the next are short: now", startBy(months([0, 1]), 3).k, "now");
  const hole = startBy(months([0, 1, 2, 4, 5]), 3);
  is("one covered month in between keeps the day, and never says covered", [hole.k, (hole as any).day, aimHead(hole, p.today)], ["by", "2027-02-01", "You're short of your goal in 5 of the next 12 months."]);
  is("this month covered keeps the day", (startBy(months([1, 2, 3, 4, 5]), 3) as any).day, "2027-02-01");
  let past = 0;
  for (const key of Object.keys(WORLDS)) for (const m of [1, 3, 6, 12]) {
    const pg = pageOf(key);
    const s = startBy(pg, m);
    if (s.k === "by" && s.day <= pg.today) past++;
    if (s.k === "met" && pg.months.some((x) => shortOf(x))) past++;
  }
  is("in every world the day is after today, and met means met", past, 0);

  const won = (days: number, k: number) => ({ stage: "won", createdAt: "2026-01-01T00:00:00Z", dates: { reach: "2026-01-01T00:00:00Z", won: new Date(Date.UTC(2026, 0, 1 + days + k)).toISOString() } }) as never;
  is("not sure is 3 months", winTime({ win: 0 }), { months: 3, by: "usual" });
  is("four won deals say nothing yet", winTime(null, [0, 1, 2, 3].map((k) => won(150, k))), { months: 3, by: "usual" });
  is("five do", winTime(null, [0, 1, 2, 3, 4].map((k) => won(150, k))), { months: 5, by: "deals" });
  is("what the member says wins", winTime({ win: 1 }, [0, 1, 2, 3, 4].map((k) => won(150, k))), { months: 1, by: "said" });
  is("deals put in as won already say nothing", winTime(null, [0, 1, 2, 3, 4, 5].map(() => won(0, 0))).by, "usual");

  /* Earned YTD: January 1 to today, by what the agreements say. */
  const year = (pg: { earned: { year: number; cents: number; need: unknown[]; last: { cents: number; least: boolean } } }) => [pg.earned.year, pg.earned.cents / 100, pg.earned.need.length, pg.earned.last.cents / 100];
  is("2026 as it ends, and as 2027 begins", [year(dec), year(drawn("2026-12-31")), year(drawn("2027-01-01"))], [[2026, 23000, 0, 0], [2026, 23000, 0, 0], [2027, 0, 0, 23000]]);
  is("...the 12 months move on the same day", [nums(drawn("2026-12-31")), nums(drawn("2027-01-01"))], [[41000, 126000, 30000, 78000, 12], [33000, 129000, 33000, 75000, 12]]);
  const gone = own({ clients: [pay("a", "Coppervale Health", 5000, "2026-02-01", "2026-04-30"), { ...(pay("b", "Norwood Dental", 0, "2026-05-01") as object), terms: [{ id: "bt", kind: "project", cents: 900_000, start: "2026-05-01", until: "2026-06-30" }] } as never], today: "2026-12-28" } as never);
  check("clients who left and one-time work are in it", gone.earned.cents === 2_400_000 && !gone.months.some((m) => m.best), gone.earned);
  const unsure = own({ clients: [{ id: "a", name: "Coppervale Health", from: "typed", at: `${DAY}T09:00:00.000Z`, terms: [{ id: "at", kind: "retainer", cents: 500_000 }] } as never, pay("b", "Norwood Dental", 1000, "2026-05-01")], today: "2026-12-28" } as never);
  check("a client with no start is asked for, and the sum says it is the least", unsure.earned.need.length === 1 && unsure.earned.cents >= 700_000, unsure.earned);

  /* The sheet behind it: what was typed for a month wins over the agreement, and changes nothing else. */
  {
    const base = { today: "2026-12-28", clients: [pay("a", "Coppervale Health", 4000, "2026-10-01"), pay("b", "Norwood Dental", 2500, "2026-11-01", "2027-03-31")], deals: [], goal: goalOf(["2026-12", 17000]), suggestions: [], later: {}, drafts: [] } as unknown as MoneySource;
    let n = 0;
    const act = (src: MoneySource, op: MoneyOp) => ((r) => (r.ok ? { ok: true as const, source: r.source, id: r.id, say: r.say } : { ok: false as const, say: r.message, source: src }))(applyMoney(src, op, { id: `e${++n}`, now: `${src.today}T09:00:00.000Z` } as never));
    const cell = (src: MoneySource, row: string, month: string, amount: string | number | null) => act(src, { op: "setEarned", cells: [{ row, month, amount }] });
    const row = (src: MoneySource, id: string, y = 0) => moneyPage(src).earned.years[y].rows.find((r) => r.id === id)!;
    const whole = (src: MoneySource, y = 0) => ((e) => e.rows.reduce((t, r) => t + r.said.reduce<number>((a, v, i) => a + (r.typed[i] ?? v ?? 0), 0), 0) + e.other)(moneyPage(src).earned.years[y]);
    is("every month that began holds what the agreement says", row(base, "a").said, [null, null, null, null, null, null, null, null, null, 400_000, 400_000, 400_000]);
    const typed = cell(base, "a", "2026-11", "4,250").source;
    is("typed over", [row(typed, "a").typed[10], row(typed, "a").cents, moneyPage(typed).earned.cents], [425_000, 1_225_000, 1_225_000 + 500_000]);
    is("...and the agreement, the price and the forecast are as they were", [JSON.stringify(typed.clients), aimNumbers(moneyPage(typed)).committed, aimNumbers(moneyPage(typed)).best], [JSON.stringify(base.clients), aimNumbers(moneyPage(base)).committed, aimNumbers(moneyPage(base)).best]);
    const dearer = { ...typed, clients: typed.clients.map((c) => (c.id === "a" ? { ...c, terms: c.terms.map((t) => ({ ...t, cents: 900_000 })) } : c)) };
    is("the agreement changes: the typed month stays, the others follow", [row(dearer, "a").typed[10], row(dearer, "a").cents], [425_000, 2_225_000]);
    const zero = cell(typed, "a", "2026-12", 0).source;
    is("$0 is an amount", [row(zero, "a").typed[11], row(zero, "a").cents], [0, 825_000]);
    is("empty is not: the agreement is back", [row(cell(zero, "a", "2026-12", "").source, "a").typed[11], row(cell(zero, "a", "2026-12", null).source, "a").cents], [null, 1_225_000]);
    is("a month to come is refused", [cell({ ...base, today: "2026-11-30" }, "a", "2026-12", 5).ok, cell(base, "a", "2027-01", 5).ok], [false, false]);
    is("a word is refused, and so is a row that is not there", [cell(base, "a", "2026-11", "soon").ok, cell(base, "zz", "2026-11", 5).ok], [false, false]);
    const part = act(base, { op: "setEarned", cells: [{ row: "a", month: "2026-10", amount: "1" }, { row: "a", month: "2026-11", amount: "x" }] });
    check("a pasted row with one wrong amount changes nothing", !part.ok && part.source === base);
    const other = cell(base, "other", "2026-03", "1,200.50").source;
    is("other income has its months too", [row(other, "other").typed[2], moneyPage(other).earned.cents], [120_050, 1_700_000 + 120_050]);

    const add = act(base, { op: "addPayer", name: "Dunmere Freight" });
    const paid = act(add.source, { op: "setEarned", cells: [{ row: add.ok ? add.id! : "", month: "2026-02", amount: 6000 }, { row: add.ok ? add.id! : "", month: "2026-03", amount: 6000 }] }).source;
    const [was, is2] = [moneyPage(base), moneyPage(paid)];
    is("someone who paid this year and left is in Earned", [is2.earned.cents - was.earned.cents, is2.earned.years[0].rows.map((r) => r.face?.name ?? "Other income")], [1_200_000, ["Coppervale Health", "Norwood Dental", "Dunmere Freight", "Other income"]]);
    is("...and in nothing else", [aimNumbers(is2).committed, aimNumbers(is2).best, is2.clients.length, is2.rows.length, JSON.stringify(is2.months), is2.needPay.length], [aimNumbers(was).committed, aimNumbers(was).best, was.clients.length, was.rows.length, JSON.stringify(was.months), was.needPay.length]);
    const known = act(base, { op: "addPayer", name: "coppervale health" });
    is("a client on the list is that row, never a second one", [known.ok && known.id, known.source.payers ?? []], ["a", []]);
    const back = act(paid, { op: "addClient", name: "Dunmere Freight" } as never);
    const now = back.source.clients.find((c) => c.name === "Dunmere Freight");
    check("they become a client: one row, with what was typed", !!now && !back.source.payers?.length && row(back.source, now.id).cents === 1_200_000, [back.say, back.source.payers, back.source.got]);
    const off = act(paid, { op: "removePayer", id: add.ok ? add.id! : "" }).source;
    is("removed with their amounts", [off.payers, off.got], [[], {}]);
    const left = act(typed, { op: "removeClient", client: "a" }).source;
    is("so are a client's", left.got, {});

    is("one year has no switch", moneyPage(typed).earned.years.map((y) => y.year), [2026]);
    const later = { ...typed, today: "2027-02-10" };
    is("in 2027 both years are there", moneyPage(later).earned.years.map((y) => [y.year, y.upTo]), [[2027, 2], [2026, 12]]);
    const fixed = cell(later, "a", "2026-10", 100).source;
    is("...and 2026 can still be typed in", [row(fixed, "a", 1).typed[9], moneyPage(fixed).earned.last.cents], [10_000, 10_000 + 425_000 + 400_000 + 500_000]);
    is("the number on Money is the sum of the sheet, whatever was typed", [base, typed, zero, dearer, other, paid, back.source, left, later, fixed].filter((x) => moneyPage(x).earned.cents !== whole(x)).length, 0);
    const none = { ...base, clients: [pay("n", "Harborline Data", 3000, "2026-10-01")].map((c) => ({ ...(c as object), terms: (c as { terms: { start?: string }[] }).terms.map(({ start: _s, ...t }) => t) })) } as unknown as MoneySource;
    is("no start month: asked for, until its months are typed", [moneyPage(none).earned.need.length, moneyPage(cell(none, "n", "2026-12", 3000).source).earned.need.length], [1, 0]);
  }

  /* The three totals under the chart: each one's twelve months are its number above the chart, to the cent (owner, Dec 31, 2026). */
  {
    const add = (l: (number | null)[]) => l.reduce<number>((n, x) => n + (x ?? 0), 0);
    const goal = goalOf([DAY.slice(0, 7), 17000]);
    const golden = pageOf("bi");
    is("the golden example's three lines", [totalsOf(golden).committed, totalsOf(golden).best, totalsOf(golden).gap].map((l) => l.map((n) => (n ?? 0) / 100000).join(" ")), [golden.months.map((m) => m.committed / 100000).join(" "), "12.5 12.5 24.5 24.5 24.5 24.5 24.5 24.5 12.5 12.5 12.5 12.5", "7.5 7.5 0 0 0 0 0 0 7.5 7.5 7.5 7.5"]);
    is("...and the months that only a proposal covers", totalsOf(golden).maybe.map(Number).join(""), "001111110000");
    const cases: Record<string, ReturnType<typeof own>> = {
      ...Object.fromEntries(Object.keys(WORLDS).map((k) => [k, pageOf(k)])),
      "part months": own({ clients: [pay("a", "Coppervale Health", 8500, "2026-12-14", "2027-05-09")], goal }),
      "a one-time payment": own({ clients: [pay("a", "Coppervale Health", 4000, "2026-10-01"), { id: "b", name: "Norwood Dental", from: "typed", at: `${DAY}T09:00:00.000Z`, terms: [{ id: "bt", kind: "project", cents: 1_500_000, start: "2027-01-01", until: "2027-02-26" }] } as never], goal }),
      "a proposal": own({ clients: [pay("a", "Coppervale Health", 4000, "2026-10-01")], deals: [offer("d", "Larkfield Energy", 15000, "2027-03", { months: 4 })], goal }),
      "a client who is leaving": own({ clients: [{ ...(pay("a", "Coppervale Health", 9000, "2026-10-01") as object), leaving: "2027-02-13" } as never], goal }),
      "paid by the quarter, and a goal that begins later": own({ clients: [{ id: "a", name: "Coppervale Health", from: "typed", at: `${DAY}T09:00:00.000Z`, terms: [{ id: "at", kind: "retainer", cents: 1_000_000, every: "quarter", start: "2026-10-01" }] } as never], goal: goalOf(["2027-03", 5000]) }),
      "everything over the goal": own({ clients: [pay("a", "Coppervale Health", 20000, "2026-10-01")], goal }),
      "a proposal the member hid": own({ clients: [pay("a", "Coppervale Health", 4000, "2026-10-01")], hidden: [offer("d", "Larkfield Energy", 15000, "2027-03")], goal } as never),
      "a client whose name is locked": own({ clients: [{ ...(pay("a", "Locked company", 9000, "2026-10-01") as object), hidden: true } as never], goal }),
      // The same moment, on two members' calendars: January 31 in Los Angeles is February 1 in Tokyo.
      ...Object.fromEntries(["America/Los_Angeles", "Asia/Tokyo"].map((zone) => [`the member's day in ${zone}`, own({ today: localDay(Date.parse("2027-02-01T03:00:00Z"), zone), clients: [pay("a", "Coppervale Health", 8500, "2026-12-14", "2027-08-09")], deals: [offer("d", "Larkfield Energy", 15000, "2027-03")], goal })])),
    };
    for (const [name, pg] of Object.entries(cases)) {
      const [t, n] = [totalsOf(pg), aimNumbers(pg)];
      is(`${name}: Committed, Best case and Gap to goal add up to their tiles`, [add(t.committed), add(t.best), t.gap.every((g) => g === null) ? null : add(t.gap), t.best.length], [n.committed, n.best, n.gap?.cents ?? null, 12]);
    }
    is("a hidden proposal is in none of the three", add(totalsOf(cases["a proposal the member hid"]).best), 12 * 400_000);
    is("the twelve months are the member's own", ["America/Los_Angeles", "Asia/Tokyo"].map((z) => ((m) => [m[0].month, m[11].month])(cases[`the member's day in ${z}`].months)), [["2027-01", "2027-12"], ["2027-02", "2028-01"]]);
    is("signed pay over the goal waits for no one", [totalsOf(cases["everything over the goal"]).maybe.some(Boolean), totalsOf(cases["a proposal"]).maybe.map(Number).join("")], [false, "001111000000"]);
    is("the first and the last month are the chart's", [golden.months[0].month, golden.months[11].month], [golden.today.slice(0, 7), "2027-11"]);
    is("a month over the goal pays for no short one", aimNumbers(cases["a proposal"]).gap, { cents: 8 * 1_300_000, months: 8 });
  }

  /* A save says what it did. */
  is("a client added", addsWords(own({}), own({ clients: [pay("a", "Coppervale Health", 2500, "2027-01-01")] })), "$2,500 a month starting this month.");
  is("a proposal added, and Best case has it", [addsWords(own({}), own({ deals: [offer("d", "Larkfield Energy", 2500, "2027-03")] })), own({ deals: [offer("d", "Larkfield Energy", 2500, "2027-03")] }).sum.best], ["$2,500 a month starting in March if they sign.", 2_500_000]);
  is("a proposal's price that went up", addsWords(own({ deals: [offer("d", "Larkfield Energy", 2500, "2027-03")] }), own({ deals: [offer("d", "Larkfield Energy", 3000, "2027-03")] })), "Adds $500 a month if they sign, starting in March.");
  is("a proposal beside a client who pays: only the proposal waits", addsWords(own({ clients: [pay("a", "Coppervale Health", 2500, "2027-01-01")] }), own({ clients: [pay("a", "Coppervale Health", 2500, "2027-01-01")], deals: [offer("d", "Larkfield Energy", 1500, "2027-02")] })), "$1,500 a month starting in February if they sign.");
  is("a price that went up says what it adds, never the whole price", addsWords(own({ clients: [pay("a", "Coppervale Health", 2500, "2027-01-01")] }), own({ clients: [pay("a", "Coppervale Health", 3000, "2027-01-01")] })), "Adds $500 a month, starting this month.");
  is("one-time work", addsWords(own({}), own({ deals: [offer("d", "Larkfield Energy", 9000, "2027-03", { once: true })] })), "Adds $9,000 in March if they sign.");
  is("taken off, and nothing changed", [addsWords(own({ deals: [offer("d", "Larkfield Energy", 2500, "2027-03")] }), own({})), addsWords(own({}), own({}))], ["You lose $2,500 a month if they sign, starting in March.", null]);
  is("a one-time proposal taken off: lost only if they sign", addsWords(own({ deals: [offer("d", "Larkfield Energy", 9000, "2027-03", { once: true })] }), own({})), "You lose $9,000 in March if they sign.");
  is("a proposal's price that went down", addsWords(own({ deals: [offer("d", "Larkfield Energy", 3000, "2027-03")] }), own({ deals: [offer("d", "Larkfield Energy", 2500, "2027-03")] })), "You lose $500 a month if they sign, starting in March.");
  is("a client who pays taken off: no if about it", addsWords(own({ clients: [pay("a", "Coppervale Health", 2500, "2027-01-01")], deals: [offer("d", "Larkfield Energy", 1500, "2027-03")] }), own({ deals: [offer("d", "Larkfield Energy", 1500, "2027-03")] })), "You lose $2,500 a month, starting this month.");
  is("signed for less than the proposal said: no if about it", addsWords(own({ deals: [offer("d", "Larkfield Energy", 3000, "2027-03")] }), own({ clients: [pay("d", "Larkfield Energy", 2500, "2027-03-01")] })), "You lose $500 a month, starting in March.");

  const bad: string[] = [];
  for (let d = 0; d < 366; d++) {
    const day = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10);
    const a = toAdd(examplePage(day), 3);
    if (!a || !a.cents) bad.push(day);
  }
  is("the example says what to add on every day of a year", bad, []);
}
{
  const x = { today: BI_DAY, now: `${BI_DAY}T15:00:00Z`, day: (s: string) => s.slice(0, 10) } as any;
  const rec = (id: string, stage: string, o: object = {}) => ({ id, stage, name: id, company: id, to: {}, dates: { reach: "2026-12-20T00:00:00Z" }, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", due: null, log: [], notes: [], people: [], ...o }) as unknown as PipelineRec;
  const lost = [rec("a", "lost", { never: true, lostWhy: "hired" }), rec("b", "lost", { lostWhy: "timing" }), rec("c", "lost", { backOn: "2027-03-24" }), rec("d", "notnow", { backOn: "2027-01-25", dates: { reach: "2026-11-01T00:00:00Z", sent: "2026-11-02T00:00:00Z", meeting: "2026-11-09T00:00:00Z" } })];
  const rows = lostRows(lost, x);
  is("lost: soonest to try again first, no day after, never last", rows.map((r) => [r.rec.id, r.again]), [["d", "Jan 25"], ["c", "Mar 24"], ["b", null], ["a", "Never"]]);
  is("lost: the furthest stage it got to", [rows[0].got, reached(lost[3])], ["Meeting", 4]);
  is("lost: the headline", lostHead(rows, x, (r) => r.name!), "Try d again on January 25.");
  is("stages count and add up, and say when no price is on file", stagesOf([rec("a", "sent", { value: 7000 }), rec("b", "sent", { value: 500 }), rec("c", "reach")]).slice(0, 2).map((s) => [s.n, s.words]), [[1, "No prices yet"], [2, "$7,500"]]);
  is("no open deal", [openRows([], x).need, needHead(0), needHead(1), needHead(3)], [0, "No deal needs you today.", "1 deal needs you today.", "3 deals need you today."]);
}
/* ---------- the reminder, on the server ---------- */
{
  const dir = mkdtempSync(path.join(tmpdir(), "rn-bi-"));
  writeMoneyWorld(dir, ["bi", "bi:other"]);
  const env = moneyEnv(dir, "http://localhost:1", BI_DAY, { RN_BI: "1" });
  for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k];
  Object.assign(process.env, env);
  const real = Date.now;
  const day = (d: string) => (Date.now = () => Date.parse(`${d}T15:00:00Z`));
  day(BI_DAY);
  const { aimFor, aimSet, aimTick } = await import("../lib/moneyAimStore");
  const { loadState } = await import("../lib/table");
  const tok = moneyToken("bi");
  const bell = async (key: string) => JSON.stringify((await loadState()).inbox?.[moneyMember(key)] ?? []);
  is("a day that has passed, or is today, is refused in words", [await aimSet(tok, { remind: "2026-12-01" }), await aimSet(tok, { remind: BI_DAY }), await aimSet(tok, { remind: "soon" })].map((r) => (r as any).say), Array(3).fill("Pick a day after today."));
  is("anything else is refused, and nothing is written", [(await aimSet(tok, { win: 4 }))!.ok, (await aimSet(tok, { setup: { step: 9 } }))!.ok, (await aimFor(tok))!.aim], [false, false, {}]);
  is("nobody's token gets nothing", [await aimFor("tok-nobody"), await aimSet("tok-nobody", { win: 1 })], [null, null]);
  await aimSet(tok, { remind: "2027-05-01", win: 6 });
  is("the other member has none of it", (await aimFor(moneyToken("bi:other")))!.aim, {});
  await aimTick(Date.parse("2027-04-30T15:00:00Z"));
  check("nothing rings the day before", !(await bell("bi")).includes("proposal pipeline"));
  day("2027-05-01");
  await aimTick(Date.now());
  await aimTick(Date.now() + 2 * 3_600_000);
  day("2027-05-02");
  await aimTick(Date.now());
  const rung = await bell("bi");
  is("it rings once, on the day", (rung.match(/"line":"[^"]*"/g) ?? []).filter((l) => /^"line":"Add \$[\d,]+\/mo to proposal pipeline today"$/.test(l)).length, 1);
  check("the line names no client", !/Coppervale|Norwood|Larkfield/.test(rung), rung.slice(0, 600));
  check("the other member's bell stays quiet", !/proposal pipeline|Enough proposals/.test(await bell("bi:other")));
  await aimSet(tok, { setup: { step: 3, done: true } });
  await aimSet(tok, { setup: { step: 1 } });
  is("set-up that is done stays done", (await aimFor(tok))!.aim.setup, { step: 1, done: true });
  Date.now = real;
  rmSync(dir, { recursive: true, force: true });
}

const over = () => {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
};
if (process.env.BI_ONLY === "pure") over();

/* ---------- in a browser ---------- */
const PORT = Number(process.env.BI_PORT ?? 0);
if (!PORT) throw new Error("BI_PORT is the port of this suite's own server");
const br = await chromium().launch();
const EDGES = ["biNoGoal", "biOne", "biForty", "biLong", "biNever", "biMet", "biOnce", "biHour", "biPast", "biDeals", "biDrawn", "biCovered", "biEight", "biTwenty", "biWide", "biNoStart"];
const words = (p: any, sel: string): Promise<string> => p.locator(sel).first().innerText().then((t: string) => t.replace(/\s+/g, " ").trim());
/** Nothing wider than the page, no word cut, no button without a name, nothing under 12 pixels, no long dash. */
const fits = (p: any): Promise<string[]> =>
  p.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`the page is ${document.documentElement.scrollWidth - innerWidth} wider than the window`);
    const root = document.querySelector(".bi-page, .pn")!;
    const shown = (e: Element) => (e as HTMLElement).getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
    for (const e of [...root.querySelectorAll("*")].filter(shown)) {
      const r = e.getBoundingClientRect();
      if (e.matches("button, a, input, h1, h2, td, b") && (r.right > innerWidth + 1 || r.left < -1)) out.push(`off the page: ${e.textContent!.slice(0, 40)}`);
      if (e.matches("button, a") && !(e.getAttribute("aria-label") || e.textContent!.trim())) out.push(`no name: ${e.className}`);
      if (e.children.length === 0 && e.textContent!.trim() && parseFloat(getComputedStyle(e).fontSize) < 12) out.push(`small: ${e.textContent!.slice(0, 30)}`);
      if (e.matches("button, .bi-k b, .bi-k small, .bi-tag") && !e.closest(".w-sr") && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== "inline") out.push(`cut: ${e.textContent!.slice(0, 40)}`);
    }
    if (/\u2014/.test((root as HTMLElement).innerText)) out.push("a long dash");
    return [...new Set(out)].slice(0, 8);
  });
/** What opens a client or a deal on its row, in Money and in Deals. The name beside it opens the company. */
const opener = (p: any, name: string) => p.locator("tr", { hasText: name }).locator(".bi-open").first();
/** Deals or Money. Where the first visit's example is up, or comes up late on a slow machine, it is put away first, as a member would. */
const half = async (p: any, k: "deals" | "money") => {
  const no = p.getByRole("button", { name: "Not now" });
  const away = async () => (await no.isVisible()) && (await no.click({ timeout: 5000 }), await no.waitFor({ state: "hidden" }), true);
  const to = p.locator(`.u3-half[data-half="${k}"]:visible, .bi-halves button:text-is("${k === "money" ? "Money" : "Deals"}"):visible, .pn-tabs button[data-tab="${k === "money" ? "money" : "today"}"]:visible`).first();
  for (const end = Date.now() + 20_000; Date.now() < end; await p.waitForTimeout(100)) {
    if (await away()) continue;
    if (!(await to.isVisible())) continue;
    await to.click({ timeout: 2000 }).catch(() => {});
    await p.waitForTimeout(400);
    // Before the first client the invitation to set up comes once Money has answered, which can take longer on a slow machine.
    if (k === "money") await p.waitForSelector(".bi-page h1"), await p.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
    if (!(await away())) break;
  }
  if (k === "money") await p.waitForSelector(".bi-page h1");
};

const app = await moneyApp(br, PORT, BI_DAY, ["bi", "biAlone", "biOver", "bi:board", "bi:sign", "biCovered:remind", "biSeats", "biEmpty", "biEmpty:deals", "biEmpty:clients", "biEmpty:path", "biEmpty:other", "biEmpty:fail", "biEmpty:tap", "biEmpty:tap390", "biEmpty:back", "biEmpty:late", "biSteps", "biRaise", ...EDGES], { RN_BI: "1" }, (dir) => {
  addBoard(dir, "bi:board");
  addWon(dir, "bi:board");
  addBoard(dir, "bi:sign");
  addBoard(dir, "biEmpty:deals");
});
const walk = async (name: string, key: string, w: number, f: (p: any) => Promise<void>, before?: (p: any) => Promise<unknown>) => {
  if (process.env.BI_WALK && !new RegExp(process.env.BI_WALK).test(name)) return;
  const p = await app.open(key, w, { money: false, before });
  try {
    await f(p);
  } catch (e) {
    check(`${name} at ${w}: ${(e as Error).message.split("\n").slice(0, 12).join(" ")}`, false);
    if (process.env.BI_SHOT) await p.screenshot({ path: `${process.env.BI_SHOT}/${name.replace(/\W+/g, "-")}.png` });
  }
  await p.context().close();
};
try {
  for (const w of [1440, 1280, 1000, 834, 768, 390]) {
    await walk("money", "bi", w, async (p) => {
      await half(p, "money");
      is(`${w}: Money's headline`, await words(p, ".bi-page h1"), "You're short of your goal in 6 of the next 12 months.");
      is(`${w}: Money fits`, await fits(p), []);
      const k = await words(p, ".bi-k");
      check(`${w}: the four numbers`, ["Committed", "Best case", "Gap to goal", "Earned YTD", "$222,000", "$45,000", "6 months short", "$72,000 from proposals", "See by month"].every((t) => k.includes(t)), k);
      const say = await p.locator(".bi-months button").evaluateAll((b: Element[]) => b.map((x) => x.getAttribute("aria-label")));
      check(`${w}: each month says all of its numbers`, say.length === 12 && say[0] === "December 2026: $12,500 best case. $12,500 signed. $7,500 short of $20,000." && say[2] === "February 2027: $24,500 best case. $8,500 signed. $4,000 if they renew. $12,000 if they sign. $15,000 once. Reaches $20,000 if they sign.", say);
      // The owner's words (Dec 29, 2026), on the home and on one client.
      const home = await words(p, ".bi-page");
      check(`${w}: Active clients, Earned monthly, If they renew`, ["If they renew", ...(w > 600 ? ["Active clients", "Earned monthly"] : [])].every((t) => home.includes(t)) && !/pays you|paying you|if they stay|everyone stays/i.test(home), home);
      const pic = async (n: string) => process.env.BI_SHOT && (await p.screenshot({ path: `${process.env.BI_SHOT}/${n}-${w}.png`, fullPage: true }));
      const cell = p.locator('.bi-tab tbody tr:has-text("Coppervale Health") td').nth(1);
      is(`${w}: ...the amount needs no "a month" under its name`, (await cell.innerText()).trim().split(",").slice(0, 2).join(","), w > 600 ? "$8,500" : "$8,500 a month"); // a phone has no column names
      await pic("words-home");
      await p.locator('.bi-tab tbody tr:has-text("Coppervale Health") button[data-client]').first().click();
      const line = p.locator(".bi-kv div:has(dt:text-is('Earned monthly')) b").first();
      await line.waitFor();
      is(`${w}: ...and on the client's own page`, [await line.innerText(), await p.locator(".bi-kv dt:text-is('Start date')").count()], ["$8,500", 1]);
      await pic("words-client");
    });
    await walk("deals", "bi:board", w, async (p) => {
      if (w > 600) {
        is(`${w}: Deals' headline`, await words(p, ".bi-page h1"), "3 deals need you today.");
        is(`${w}: the tabs count`, await p.locator(".bi-tabs nav button").allInnerTexts(), ["Open 11", "Won 3", "Lost 3", "Quiet 12"]);
      }
      is(`${w}: Deals fits`, await fits(p), []);
      await half(p, "money");
      is(`${w}: Money is one tap from Deals`, await words(p, ".bi-page h1"), "You're short of your goal in 6 of the next 12 months.");
      await half(p, "deals");
      await p.waitForSelector(w > 600 ? ".bi-tabs" : '.pn-tabs [aria-current="page"][data-tab="today"], .pn-tabs [aria-selected="true"][data-tab="today"]');
      check(`${w}: and Deals from Money`, true);
      const bar = p.locator("header.m-mtop:visible");
      if (await bar.count()) {
        const ground = await bar.evaluate((e: Element) => getComputedStyle(e).backgroundColor);
        await p.goto(`${app.base}/?p=companies`, { waitUntil: "domcontentloaded" });
        await bar.waitFor();
        is(`${w}: the bar on top is as on every other page`, ground, await bar.evaluate((e: Element) => getComputedStyle(e).backgroundColor));
      } else check(`${w}: a computer has its own bar`, w >= 1000);
    });
    await walk("first", "biEmpty", w, async (p) => {
      // Set-up opens by itself once, for the first of these widths.
      if (w === 1440) {
        // Set-up opens a moment after the page does. A headline that never comes still fails.
        await p.waitForFunction(() => document.querySelector("h1")?.innerText.startsWith("Know months ahead"), null, { timeout: 10_000 }).catch(() => null);
        is("a first visit opens on the example", await words(p, "h1"), "See an income drop months before it happens.");
        is("the example fits", await fits(p), []);
        await p.getByRole("button", { name: "Not now" }).click();
        await p.waitForTimeout(400);
        await p.reload();
        await p.waitForSelector(".pn [data-tab-h]");
        await p.waitForTimeout(800);
        check("it opens by itself once", !(await p.locator(".bi-setup").count()));
        check("Set up is still there", (await p.getByRole("button", { name: "Set up", exact: true }).count()) > 0);
      }
    });
  }
  for (const w of [1440, 834, 390])
    for (const key of EDGES)
      await walk(key, key, w, async (p) => {
        await half(p, "money");
        await p.waitForTimeout(250);
        is(`${w}: ${key} fits`, await fits(p), []);
      });

  await walk("phone", "bi", 390, async (p) => {
    await half(p, "money");
    await opener(p, "Norwood").click();
    is("a phone opens a client as a page of its own", await words(p, ".bi-side h2"), "Norwood can opt out until January 15.");
    is("the client's page fits", await fits(p), []);
    await p.getByRole("button", { name: /Money$/ }).first().click();
    await p.locator('[data-month="2027-08"]').click();
    is("a phone opens a month the same way", await words(p, ".bi-side h2"), "August 2027");
    is("the month's page fits", await fits(p), []);
  });
  await walk("terms and back", "bi", 1440, async (p) => {
    await half(p, "money");
    await opener(p, "Norwood").click();
    await p.locator(".bi-side .bi-kv .bi-lk").first().click();
    await p.waitForTimeout(400);
    await p.goBack();
    is("Back from the terms has the client still open", await words(p, ".bi-side h2"), "Norwood can opt out until January 15.");
    await p.locator(".bi-side").getByRole("button", { name: "Close" }).click();
    is("Close brings the plan back", await words(p, ".bi-side h2"), "3 things to watch.");
  });
  await walk("keys", "bi", 1440, async (p) => {
    await half(p, "money");
    await p.locator(".bi-months button").first().focus();
    for (let k = 0; k < 4; k++) await p.keyboard.press("ArrowRight");
    is("the arrows walk the months", await p.evaluate(() => (document.activeElement as HTMLElement).dataset.month), "2027-04");
    await p.keyboard.press("Enter");
    is("Enter opens the month", await words(p, ".bi-side h2"), "April 2027");
    const t = await words(p, ".bi-side");
    check("the month has its parts, its total and what is needed", ["Coppervale Health", "$8,500", "Norwood Dental", "$4,000", "Larkfield Energy", "$12,000", "If they sign", "Best case $24,500", "Your goal $20,000", "Over your goal by $4,500"].every((s) => t.includes(s)), t);
    await p.getByRole("button", { name: "Close" }).click();
    await p.locator('[data-month="2027-08"]').click();
    check("a short month says by how much", /Gap to goal \$7,500/.test(await words(p, ".bi-side")));
    await opener(p, "Norwood").click();
    is("a client opens beside the chart", await words(p, ".bi-side h2"), "Norwood can opt out until January 15.");
    check("every term has its Change", (await p.locator(".bi-side .bi-kv .bi-lk").count()) >= 5);
    await p.locator(".bi-side").getByRole("button", { name: "They renewed" }).click();
    await p.waitForSelector(".mo-sheet, [role=dialog]");
    check("What changed opens Money's own questions", true);
    await p.keyboard.press("Escape");
  });
  await walk("the day to have it out by", "biCovered", 1440, async (p) => {
    await half(p, "money");
    is("covered: until when", await words(p, "h1"), "You're covered until August.");
    is("...and what to have out by when", await words(p, ".bi-mark button"), "Add $18,000/mo to proposal pipeline by May 1");
    is("...said beside it, not under the headline", [await words(p, ".bi-mark small"), await p.locator(".bi-hd small").count()], ["Assumes half your proposals sign.", 0]);
    await p.getByRole("button", { name: "Remind me on May 1" }).click();
    await p.getByText("Reminder set for May 1.").waitFor();
    await p.reload();
    await p.waitForSelector(".pn [data-tab-h]");
    await half(p, "money");
    await p.getByText("Reminder set for May 1.").waitFor();
    check("the reminder is kept", true);
    await p.getByRole("button", { name: "Change goal" }).click();
    await p.getByRole("button", { name: "1 month", exact: true }).click();
    await p.locator(".bi-mark button", { hasText: "by July 1" }).waitFor();
    await p.getByRole("button", { name: "Other" }).click();
    await p.getByLabel("Monthly goal").fill("8,000");
    await p.keyboard.press("Tab");
    await p.waitForTimeout(700);
    await p.getByRole("button", { name: "Done" }).click();
    is("a lower goal is met", await words(p, "h1"), "You hit your goal through November 2027.");
  });
  for (const w of [1440, 390])
    await walk("short already", "biNever", w, async (p) => {
      await half(p, "money");
      is(`${w}: short every month says by how much`, await words(p, ".bi-page h1"), "You're $36,500 a month short of your goal.");
      if (process.env.BI_SHOT) await p.screenshot({ path: `${process.env.BI_SHOT}/head-same-${w}.png` });
      is(`${w}: the mark has the amount, and no day`, await words(p, ".bi-mark button"), "Add $73,000/mo to proposal pipeline");
      is(`${w}: nothing to be reminded of`, await p.getByRole("button", { name: /Remind me/ }).count(), 0);
      is(`${w}: it fits`, await fits(p), []);
    });
  await walk("only this month short", "biMet", 1440, async (p) => {
    await half(p, "money");
    is("only this month short: by how much, and when", await words(p, ".bi-page h1"), "You're $15,000 short of your goal in December.");
    if (process.env.BI_SHOT) await p.screenshot({ path: `${process.env.BI_SHOT}/head-one.png` });
    check("...with no mark on the chart, and nothing to be reminded of", !(await p.locator(".bi-mark").count()) && !(await p.getByRole("button", { name: /Remind me/ }).count()));
  });
  /** Saves of the day to start looking that never go through, each in its own way. */
  const FAIL = { 500: (r: any) => r.fulfill({ status: 500, contentType: "application/json", body: "{}" }), 403: (r: any) => r.fulfill({ status: 403, contentType: "application/json", body: '{"error":"no"}' }), offline: (r: any) => r.abort() } as const;
  const failing = async (p: any, how: keyof typeof FAIL) => {
    let n = 0;
    await p.route("**/api/money/aim", (r: any) => (r.request().method() === "POST" ? (n++, FAIL[how](r)) : r.continue()));
    return () => n;
  };
  for (const how of ["500", "403", "offline"] as const) {
    let sent = () => 0;
    await walk(`first visit, ${how}`, "biEmpty:fail", 1440, async (p) => {
      await p.locator(".bi-setup").waitFor();
      await p.waitForTimeout(3000);
      is(`${how}: "seen" is sent once a visit, not again and again`, sent(), 1);
      await p.getByRole("button", { name: "Set up mine" }).click();
      is(`${how}: set-up goes on all the same`, await words(p, "h1"), "Active clients");
      await p.waitForTimeout(1000);
      is(`${how}: and each step is sent once`, sent(), 2);
    }, async (p) => (sent = await failing(p, how as never)));
  }
  app.errors.splice(0, app.errors.length, ...app.errors.filter((e) => !/^biEmpty:fail at 1440: 500 .*\/api\/money\/aim$/.test(e)));
  await walk("a reminder", "biCovered:remind", 1440, async (p) => {
    await half(p, "money");
    await p.route("**/api/money/aim", (r: any) => (r.request().method() === "POST" ? r.abort() : r.continue()));
    await p.getByRole("button", { name: "Remind me on May 1" }).click();
    await p.waitForTimeout(500);
    check("a reminder that was not saved is not said to be set", (await p.getByRole("button", { name: "Remind me on May 1" }).count()) === 1 && !(await p.getByText("Reminder set").count()));
    await p.unroute("**/api/money/aim");
    await p.getByRole("button", { name: "Remind me on May 1" }).click();
    await p.getByText("Reminder set for May 1.").waitFor();
    // Winning takes a month now: the day moves to July 1, and the reminder still waits for May 1.
    await p.getByRole("button", { name: "Change goal" }).click();
    await p.getByRole("button", { name: "1 month", exact: true }).click();
    await p.waitForTimeout(500);
    await p.getByRole("button", { name: "Done" }).click();
    is("the day moved", await words(p, ".bi-mark button"), "Add $18,000/mo to proposal pipeline by July 1");
    check("a reminder for the day before is still shown", (await p.getByText("Reminder set for May 1.").count()) === 1);
    // A goal every month reaches: no day at all, and it still waits.
    await p.getByRole("button", { name: "Change goal" }).click();
    await p.getByRole("button", { name: "Other" }).click();
    await p.getByLabel("Monthly goal").fill("8,000");
    await p.keyboard.press("Tab");
    await p.waitForTimeout(500);
    await p.getByRole("button", { name: "Done" }).click();
    is("no day any more", await words(p, "h1"), "You hit your goal through November 2027.");
    await p.locator(".bi-remind").getByRole("button", { name: "Turn off" }).click();
    await p.waitForTimeout(500);
    is("Turn off takes it away", await p.locator(".bi-remind").count(), 0);
  });
  await walk("a goal in steps", "biSteps", 1440, async (p) => {
    await half(p, "money");
    await p.getByRole("button", { name: "Change goal" }).click();
    await p.getByRole("button", { name: "Other" }).click();
    const box = p.getByLabel("Monthly goal");
    is("the box has the goal that runs", await box.inputValue(), "$20,000");
    await box.fill("twenty grand");
    await p.keyboard.press("Tab");
    const said = await words(p, ".bi-own [role=alert]");
    check("words are not dropped without a word", said.length > 5, said);
    await box.focus();
    await p.keyboard.press("Enter");
    is("the same sentence as Enter", await words(p, ".bi-own [role=alert]"), said);
    await p.getByRole("button", { name: "Done" }).click();
    await p.waitForTimeout(300);
    check("Done stays on it", (await words(p, "h1")) === "Set your monthly goal." && (await box.inputValue()).includes("twenty"));
    await box.fill("22,000");
    await p.getByRole("button", { name: "Done" }).click();
    await p.locator(".bi-k").waitFor();
    await p.waitForTimeout(500);
    check("the goal that runs is changed", (await words(p, ".bi-k")).includes("Gap to goal next 12 months $70,000"), await words(p, ".bi-k"));
    is("the later step stays, the one behind is over", (await app.api("biSteps")).source.goal, [{ from: "2026-12", cents: 2_200_000 }, { from: "2027-06", cents: 2_500_000 }]);
  });
  await fetch(`${app.base}/api/money/aim`, { method: "POST", headers: { "content-type": "application/json", origin: app.base, cookie: `rn_table=${moneyToken("biRaise")}` }, body: JSON.stringify({ setup: { step: 1 } }) });
  await walk("a raise in set-up", "biRaise", 1440, async (p) => {
    await half(p, "money");
    await p.getByRole("button", { name: "Set up", exact: true }).click();
    const row = await words(p, ".bi-form tbody tr");
    check("a client with a raise has what they pay now, and Change", /\$9,000/.test(row) && !/\$8,000/.test(row) && /Change/.test(row), row);
    is("...and no box for one price", await p.getByLabel("Earned monthly from Coppervale Health").count(), 0);
    await p.getByRole("button", { name: "Change Coppervale Health" }).click();
    await p.waitForTimeout(400);
    check("Change opens their terms", (await words(p, ".mo")).includes("Coppervale"));
  });
  await walk("board", "bi:board", 1440, async (p) => {
    await p.locator('.bi-tabs [data-half="won"]').click();
    await p.getByText("Can opt out until Jan 15").waitFor();
    const t = await words(p, ".bi-tab");
    check("Won: what each pays, the day signed, where it stands", ["Earned monthly", "$8,500 ", "$4,000 ", "$15,000 once", "Oct 14, 2026", "Contract ends Mar 31"].every((s) => t.includes(s)) && !/a month/.test(t), t);
    await p.getByRole("button", { name: "See Norwood Dental in Money" }).click();
    await p.waitForSelector(".mo h1");
    check("See in Money goes to that client", (await words(p, ".mo")).includes("Norwood"));
    await p.locator('.u3-half[data-half="deals"]').click();
    await p.locator('.bi-tabs [data-half="lost"]').click();
    is("Lost: the one to try again", await words(p, "h1"), "Try Merrowfield Group again on January 25.");
    await p.getByRole("button", { name: "Reopen the deal with Merrowfield Group" }).click();
    await p.locator(".bi-tabs nav button", { hasText: "Open 12" }).waitFor();
    check("Reopen puts it back with the open ones", true);
    await p.locator('.bi-tabs [data-half="open"]').click();
    /** Where a deal stands opens the deal, and its name its company (owner, Dec 30, 2026; scripts/test-money-names.mts). A tap elsewhere on the row selects it. */
    const opens = async (what: string, name: string) => {
      await opener(p, name).click();
      await p.waitForSelector(".pn-dh");
      check(`${what}: where it stands opens that deal`, (await words(p, ".pn-dh")).includes(name), await words(p, ".pn-dh"));
      await p.keyboard.press("Escape");
      await p.locator(".pn-dh").waitFor({ state: "hidden" });
      await p.waitForTimeout(300);
    };
    await opens("Open", "Harborline");
    check("...and is the row that is on when it closes", (await words(p, ".bi-side")).includes("Harborline"), await words(p, ".bi-side"));
    check("the name beside the table is its company's", (await p.locator(".bi-side button.bi-name[data-co]").count()) === 1);
    for (const k of ["won", "lost", "quiet"]) {
      await p.locator(`.bi-tabs [data-half="${k}"]`).click();
      const name = (await p.locator("tr:has(.bi-open) .bi-who").first().innerText()).trim().split("\n").pop()!;
      await opens(k, name);
    }
    await p.locator('.bi-tabs [data-half="open"]').click();
    await p.locator("tr", { hasText: "Harborline" }).locator("td").nth(1).click({ position: { x: 4, y: 4 } });
    await p.getByRole("button", { name: "Lost it" }).click();
    await p.waitForTimeout(500);
    check("Lost it asks why", /why|full time|timing/i.test(await words(p, "[role=dialog], .pn-side, .pn")));
  });
  await walk("sign", "bi:sign", 1440, async (p) => {
    await p.locator("tr", { hasText: "Larkfield" }).locator("td").nth(1).click({ position: { x: 4, y: 4 } });
    await p.getByRole("button", { name: "They signed" }).click();
    await p.waitForSelector(".mo h1, [role=dialog]");
    await p.waitForTimeout(600);
    check("They signed opens the terms of that deal", (await words(p, "body")).includes("Larkfield"));
  });
  await walk("setup", "biSeats", 1440, async (p) => {
    await p.getByRole("button", { name: "Set up mine" }).click();
    const b = p.getByLabel("Earned monthly from Coppervale Health");
    await b.fill("8500");
    await p.keyboard.press("Tab");
    await p.locator(".bi-chart svg", { hasText: "Coppervale" }).waitFor();
    check("a price typed in the table fills the chart", true);
    await p.getByLabel("Coppervale Health contract end").selectOption("2027-03-31");
    // The end is typed before the price: it waits for it.
    await p.getByLabel("Norwood Dental contract end").selectOption("monthly");
    await p.getByRole("button", { name: "Skip" }).click();
    await p.waitForTimeout(400);
    await p.reload();
    await p.waitForSelector(".pn h1");
    await p.waitForTimeout(600);
    await p.getByRole("button", { name: "Set up", exact: true }).click();
    is("Set up goes on where it stopped", await words(p, "h1"), "Active clients");
    is("what was typed is there", await p.getByLabel("Earned monthly from Coppervale Health").inputValue(), "$8,500");
    is("clients fit", await fits(p), []);
    await p.getByRole("button", { name: "Next" }).click();
    is("deals fit", await fits(p), []);
    await p.getByRole("button", { name: "Next" }).click();
    await p.getByRole("button", { name: "$20,000", exact: true }).click();
    await p.getByRole("button", { name: "3 months", exact: true }).click();
    await p.waitForTimeout(600);
    is("the goal fits", await fits(p), []);
    await p.getByRole("button", { name: "See my plan" }).click();
    await p.waitForSelector(".bi-k");
    check("the plan says the goal is missed", /^You're (\$[\d,]+ (a month )?)?short of your goal/.test(await words(p, "h1")), await words(p, "h1"));
    check("Set up is gone once it is done", !(await p.getByRole("button", { name: "Set up", exact: true }).count()));
  });
  await walk("setup deals", "biEmpty:deals", 1440, async (p) => {
    // Deals in play and no client yet: Pipeline opens on the deals, and set-up waits behind its button.
    await p.getByRole("button", { name: "Set up", exact: true }).waitFor();
    is("deals in play: Pipeline opens on them, never on set-up", await p.getByRole("button", { name: "Set up mine" }).count(), 0);
    await p.getByRole("button", { name: "Set up", exact: true }).click();
    await p.getByRole("button", { name: "Set up mine" }).click();
    await p.getByRole("button", { name: "Next" }).click();
    is("no proposal yet: one quiet line, and no empty table", [await p.locator(".bi-form tbody tr").count(), await p.locator(".bi-form table").count()], [0, 0]);
    await p.getByRole("button", { name: "3 earlier deals" }).click();
    is("it opens to the ones that are not that far", await p.locator(".bi-form tbody tr").count(), 3);
    const b = p.getByLabel("Monthly price for Kestrel Bio");
    await b.fill("10000");
    await p.keyboard.press("Tab");
    await p.waitForTimeout(600);
    await p.getByLabel("Kestrel Bio starts").selectOption("2027-03");
    await p.waitForTimeout(500);
    const long = p.getByLabel("Contract length for Juniper Field");
    is("nobody said how long", await long.inputValue(), "");
    await long.selectOption("on");
    await p.waitForTimeout(700);
    is("Ongoing stays once picked, before a proposal too", await long.inputValue(), "on");
    await long.selectOption("6");
    await p.waitForTimeout(700);
    is("...and so does a length after it", await long.inputValue(), "6");
    await p.getByRole("button", { name: "Skip" }).click();
    await opener(p, "Kestrel").click();
    check("a price typed there is the deal's own", (await words(p, ".bi-side")).includes("$10,000"));
  });
  /* ---- the three totals under the chart, and the time the numbers are about (owner, Dec 31, 2026) ---- */
  const total = (p: any, k: string): Promise<string> => p.locator(`[data-total="${k}"]`).evaluate((e: Element) => [...e.querySelectorAll("text")].map((t) => t.textContent).join(" "));
  for (const w of [1440, 390])
    await walk("the three totals", "bi", w, async (p) => {
      await half(p, "money");
      is(`${w}: Committed, Best case, Gap to goal, in that order`, await p.locator("[data-total]").evaluateAll((l: Element[]) => l.map((e) => e.querySelector("text")!.textContent)), ["Committed", "Best case", "Gap to goal"]);
      if (w > 600) is("each month's own amount, joined where it is the same", [await total(p, "committed"), await total(p, "best"), await total(p, "gap")], ["Committed $12,500 $8,500 $0", "Best case $12,500 $24,500 a month $12,500 a month", "Gap to goal $7,500 No gap if they sign $7,500 a month"]);
      if (w > 600) {
        await p.locator(".bi-months button").nth(3).focus();
        check("a month a proposal covers says so", (await words(p, ".bi-tip")).includes("No gap if they sign") && /if they sign/.test((await p.locator(".bi-months button").nth(3).getAttribute("aria-label")) ?? ""), await words(p, ".bi-tip"));
      }
      const tiles = await p.locator(".bi-k.four small").evaluateAll((l: Element[]) => l.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, " ")));
      is(`${w}: the three say the next 12 months, and Earned YTD its own time`, tiles, ["Committed next 12 months", "Best case next 12 months", "Gap to goal next 12 months", "Earned YTD"]);
      const at = await p.locator(".bi-k.four small").evaluateAll((l: Element[]) => l.map((e) => { const i = e.querySelector("i"); const r = document.createRange(); r.selectNode(e.firstChild!); return i ? Math.round(i.getBoundingClientRect().top - r.getBoundingClientRect().top) : null; }));
      check(`${w}: ${w > 600 ? "beside the name" : "under the name"}`, at.slice(0, 3).every((n: number) => (w > 600 ? Math.abs(n) < 5 : n > 10)), at);
      await p.locator(".bi-months button").first().focus();
      const tip = await words(p, ".bi-tip");
      check(`${w}: a month says its three amounts where a bar has no room`, ["Signed $12,500", "Best case $12,500", "Gap $7,500"].every((t) => tip.includes(t)), tip);
      is(`${w}: nothing runs off`, await fits(p), []);
      await p.locator(".bi-page h1").click();
      if (process.env.BI_SHOT) await p.screenshot({ path: `${process.env.BI_SHOT}/totals-gaps-${w}.png`, fullPage: w < 600 });
      await half(p, "deals");
      if (w > 600) check("Deals says the same time", /Gap to goal next 12 months \$45,000 6 months short/.test(await words(p, ".bi-k")), await words(p, ".bi-k"));
      if (process.env.BI_SHOT) await p.screenshot({ path: `${process.env.BI_SHOT}/totals-deals-${w}.png` });
    });
  for (const w of [1440, 390])
    await walk("one client, no goal", "biAlone", w, async (p) => {
      await half(p, "money");
      if (process.env.BI_SHOT) await p.screenshot({ path: `${process.env.BI_SHOT}/totals-one-${w}.png` });
      check(`${w}: the line asks for the goal`, /^Gap to goal$/.test(await total(p, "gap")) && (await p.locator(".bi-setgoal").innerText()) === "Set your goal", await total(p, "gap"));
      await p.locator(".bi-setgoal").click();
      await p.getByText("Set your monthly goal.").first().waitFor();
      check(`${w}: ...and opens it, where it is not asked twice`, (await p.locator(".bi-setgoal").count()) === 0);
    });
  await walk("everything over the goal", "biOver", 1440, async (p) => {
    await half(p, "money");
    is("one bar says so", await total(p, "gap"), "Gap to goal Goal reached");
    if (process.env.BI_SHOT) await p.screenshot({ path: `${process.env.BI_SHOT}/totals-over-1440.png` });
  });
  /* ---- the chart, and what stands on it ---- */
  await walk("the approved page", "biDrawn", 1440, async (p) => {
    await half(p, "money");
    is("the headline", await words(p, "h1"), "You're short of your goal every month.");
    if (process.env.BI_SHOT) await p.screenshot({ path: `${process.env.BI_SHOT}/head-every.png` });
    const k = await words(p, ".bi-k");
    check("the four numbers, as approved", ["Committed next 12 months $41,000", "Best case next 12 months $126,000", "$30,000 from proposals", "Gap to goal next 12 months $78,000", "12 months short", "Earned YTD $23,000", "See by month"].every((t) => k.includes(t)), k);
    is("the mark", [await words(p, ".bi-mark button"), await words(p, ".bi-mark small")], ["Add $15,000/mo to proposal pipeline", "Assumes half your proposals sign."]);
    const t = (await p.locator(".bi-chart").textContent()) ?? "";
    check("a line for each client and the proposal, and the two sums under them", ["Coppervale", "Norwood", "Pinecrest", "$2,500 if they renew", "$1,500 month to month", "$11,000 a month", "$6,000 a month", "$3,000 if they sign"].every((x) => t.includes(x)), t);
    await opener(p, "Larkfield").click();
    await p.waitForSelector(".pn-dh");
    check("a proposal's row opens its deal", (await words(p, ".pn-dh")).includes("Larkfield"), await words(p, ".pn-dh"));
    await p.keyboard.press("Escape");
    await p.locator(".pn-dh").waitFor({ state: "hidden" });
    await half(p, "money");
    await opener(p, "Coppervale").click();
    await p.locator(".bi-kv dt:text-is('Start date')").waitFor();
    check("...and a client's row their own page", (await words(p, "h1, h2")).length > 0);
    await p.goto(`${app.base}/?p=pipeline`, { waitUntil: "domcontentloaded" });
    await p.waitForSelector(".pn [data-tab-h], .bi-page h1", { state: "attached" });
    await half(p, "money");
    await p.locator(".bi-mark button").click();
    await p.waitForSelector(".pl2-drawer");
    check("the mark opens Add a deal with Proposal picked", (await p.locator(".pl2-drawer [role=radio][aria-checked=true]").allInnerTexts()).includes("Proposal"));
    await p.goto(`${app.base}/?p=pipeline`, { waitUntil: "domcontentloaded" });
    await p.waitForSelector(".pn [data-tab-h], .bi-page h1", { state: "attached" });
    await half(p, "money");
    await p.getByRole("button", { name: "Find a client" }).click();
    await p.waitForTimeout(700);
    check("Find a client opens Companies", (await p.locator(".pl2-drawer").count()) === 0 && !/p=pipeline/.test(p.url()), p.url());
  });
  await walk("many clients", "biTwenty", 1440, async (p) => {
    await half(p, "money");
    is("twenty clients: the biggest, and the rest in one line", await p.locator(".bi-morerow").allInnerTexts(), ["14 more"]);
    await p.locator(".bi-morerow").click();
    is("...which opens", [await p.locator(".bi-morerow").allInnerTexts(), await fits(p)], [["Show fewer"], []]);
  });
  await walk("long amounts on a phone", "biWide", 320, async (p) => {
    await half(p, "money");
    is("the mark keeps the amount and drops the rest", await words(p, ".bi-mark button"), "Add $2,450,500/mo");
    is("what it assumes is under the chart", await words(p, ".bi-half"), "Assumes half your proposals sign.");
  });
  await walk("earned", "biNoStart", 1440, async (p) => {
    await half(p, "money");
    const k = await words(p, ".bi-k");
    check("with a start missing the sum is the least it can be, and asks", /\$\d[\d,]* or more/.test(k) && k.includes("Add 1 start date"), k);
    await p.getByRole("button", { name: "Add 1 start date" }).click();
    await p.locator(".bi-earned").waitFor();
    is("the page of it fits", await fits(p), []);
    const at = (name: string) => p.getByLabel(name, { exact: true });
    const sum = async () => Number((await words(p, ".bi-earned header b")).replace(/[^\d]/g, ""));
    const foot = async () => Number((await words(p, ".bi-earned tfoot .t")).replace(/[^\d]/g, ""));
    const start = await sum();
    await at("Coppervale Health, October").fill("4000");
    await p.keyboard.press("Enter");
    await p.waitForTimeout(500);
    is("typed, Enter: it counts, and the cursor is one down", [await sum(), await foot(), await p.evaluate(() => document.activeElement?.getAttribute("aria-label"))], [start + 4000, start + 4000, "Other income, October"]);
    await p.keyboard.press("ArrowUp");
    await p.keyboard.press("ArrowRight");
    is("the arrows move", await p.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Coppervale Health, November");
    await p.keyboard.press("Tab");
    is("...and Tab", await p.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Coppervale Health, December");
    await at("Coppervale Health, January").focus();
    await p.evaluate(() => {
      const d = new DataTransfer();
      d.setData("text/plain", "1,000\t$2,000\t\t500\n");
      document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
    });
    await p.waitForTimeout(600);
    is("a row from a sheet fills the row", [await Promise.all(["January", "February", "March", "April"].map((m) => at(`Coppervale Health, ${m}`).inputValue())), await sum()], [["1,000", "2,000", "", "500"], start + 7500]);
    const had = await at("Norwood Dental, December").inputValue();
    await at("Norwood Dental, December").fill("0");
    await p.keyboard.press("Enter");
    await p.waitForTimeout(500);
    is("$0 stays a typed amount", [await at("Norwood Dental, December").inputValue(), await p.locator('tr:has([aria-label="Norwood Dental, December"]) td.typed').count()], ["0", 1]);
    await at("Norwood Dental, December").focus();
    await p.locator("[data-putback]").click();
    await p.waitForTimeout(500);
    is("one tap puts the agreement back", [await at("Norwood Dental, December").inputValue(), await p.locator('tr:has([aria-label="Norwood Dental, December"]) td.typed').count()], [had, 0]);
    await p.getByRole("button", { name: "Undo" }).last().click();
    await p.waitForTimeout(700);
    is("Undo works", await at("Norwood Dental, December").inputValue(), "0");
    await at("Norwood Dental, November").fill("99");
    await p.keyboard.press("Escape");
    await p.keyboard.press("Tab");
    check("Escape leaves it as it was", (await at("Norwood Dental, November").inputValue()) !== "99");
    await at("Norwood Dental, November").fill("soon");
    await p.keyboard.press("Enter");
    await p.waitForTimeout(600);
    check("a word is not kept", (await at("Norwood Dental, November").inputValue()) !== "soon");
    await p.getByRole("button", { name: "+ Add client" }).click();
    await p.getByPlaceholder("Client name or website").fill("Winterbourne Mills");
    await p.keyboard.press("Enter");
    await at("Winterbourne Mills, May").fill("1500");
    await p.keyboard.press("Enter");
    await p.waitForTimeout(600);
    const end = await sum();
    await p.locator(".bi-earned .bi-back, .bi-earned .mo-back, .bi-earned > button").first().click();
    await p.locator(".bi-k").waitFor();
    const top = await words(p, ".bi-k");
    check("Earned YTD is the sum of the sheet", top.includes(`Earned YTD $${end.toLocaleString("en-US")}`), [top, end]);
    check("who left is nowhere else on the page", !(await p.locator(".bi-page").innerText()).includes("Winterbourne"));
    await p.reload({ waitUntil: "domcontentloaded" });
    await half(p, "money");
    is("it is all there after a reload", await words(p, ".bi-k"), top);
  });
  await walk("earned, many clients", "biEight", 1440, async (p) => {
    await p.setViewportSize({ width: 1440, height: 900 });
    await half(p, "money");
    await p.getByRole("button", { name: "See by month" }).click();
    await p.locator(".bi-earned").waitFor();
    is("eight clients are one screen", [await p.locator(".bi-sheet tbody tr").count(), await p.evaluate(() => document.querySelector(".bi-sheet footer")!.getBoundingClientRect().bottom <= innerHeight), await p.evaluate(() => { const r = document.querySelector(".bi-roll")!; return r.scrollWidth - r.clientWidth; })], [9, true, 0]);
  });
  await walk("earned on a phone", "biDrawn", 390, async (p) => {
    await half(p, "money");
    await p.getByRole("button", { name: "See by month" }).click();
    await p.locator(".bi-earned").waitFor();
    is("names and totals, no months", [await p.locator(".bi-sheet input:visible").count(), await fits(p)], [0, []]);
    await p.locator(".bi-sheet .bi-who", { hasText: "Coppervale" }).click();
    is("a client opens its months", [await p.locator(".bi-sheet input:visible").count(), await fits(p)], [12, []]);
  });

  /* ---- the made-up year: there before the first client, never beside a number of the member's own ---- */
  await walk("nobody yet", "biEmpty:other", 1440, async (p) => {
    const made = () => p.locator('[aria-label="An example of the next 12 months"]').count();
    await half(p, "money");
    await p.locator('[aria-label="An example of the next 12 months"]').waitFor();
    is("no client: the made-up year, with no label and no number of theirs", [await made(), await p.getByText("Example", { exact: true }).count(), await p.locator(".bi-k").count()], [1, 0, 0]);
    await app.api("biEmpty:other", { op: "setEarned", cells: [{ row: "other", month: "2026-03", amount: "1,200" }] });
    await p.reload();
    await half(p, "money");
    await p.getByText("$1,200").first().waitFor();
    is("Earned on file and no client: their own number alone", [await made(), await p.getByText("Example", { exact: true }).count(), await fits(p)], [0, 0, []]);
    if (process.env.BI_SHOT) await p.screenshot({ path: `${process.env.BI_SHOT}/nobody.png` });
  });

  /* ---- a first visit, and a tap while the page still loads: Merlin's answer and Money's own code are held here until they are let go ---- */
  {
    const holds = () => {
      const gate = () => {
        let open = () => {};
        const shut = new Promise<void>((r) => (open = r));
        return { open, shut };
      };
      const [aim, code] = [gate(), gate()];
      const isCode = (u: string) => {
        try {
          return readFileSync(path.join(import.meta.dirname, "../.next", decodeURIComponent(new URL(u).pathname).replace("/_next/", "")), "utf8").includes("Set up mine");
        } catch {
          return false;
        }
      };
      const before = async (p: any) => {
        await p.route("**/api/money/aim", async (r: any) => (r.request().method() === "GET" && (await aim.shut), r.continue()));
        await p.route("**/_next/static/**/*.js", async (r: any) => (isCode(r.request().url()) && (await code.shut), r.continue()));
      };
      return { aim, code, before };
    };
    const tab = (p: any, k: "deals" | "money") => p.locator(`.u3-half[data-half="${k}"]:visible, .bi-halves button:text-is("${k === "money" ? "Money" : "Deals"}"):visible, .pn-tabs button[data-tab="${k === "money" ? "money" : "today"}"]:visible`).first();
    const invited = (p: any) => p.getByRole("button", { name: "Set up mine" }).waitFor({ timeout: 10_000 }).then(() => true, () => false);
    for (const [name, key, w, taps] of [
      ["Money tapped while it loads", "biEmpty:tap", 1440, ["money"]],
      ["Money tapped while it loads", "biEmpty:tap390", 390, ["money"]],
      ["Deals, then Money, while it loads", "biEmpty:back", 1440, ["deals", "money"]],
    ] as const) {
      const h = holds();
      await walk(name, key, w, async (p) => {
        h.aim.open();
        await p.getByRole("status", { name: "Loading Money" }).waitFor();
        for (const k of taps) await tab(p, k).click();
        h.code.open();
        check(`${w}: ${name}: set-up still opens`, await invited(p), await words(p, "h1").catch(() => "no headline"));
      }, h.before);
    }
    const h = holds();
    h.code.open();
    await walk("a client being added when a slow answer comes", "biEmpty:late", 1440, async (p) => {
      await tab(p, "money").click();
      await p.getByRole("button", { name: "+ Add a client" }).click();
      const at = await words(p, ".mo h1, .mo h2");
      h.aim.open();
      await p.waitForTimeout(1500);
      is("a slow answer never takes away what the member opened in Money", [await words(p, ".mo h1, .mo h2"), await p.getByRole("button", { name: "Set up mine" }).count()], [at, 0]);
      await p.goBack();
      await tab(p, "deals").click();
      await tab(p, "money").click();
      check("...and set-up opens the next time they open Money", await invited(p));
    }, h.before);
  }

  /* ---- set-up: clients one after another, and a deal from nothing to the numbers ---- */
  await walk("add clients", "biEmpty:clients", 1440, async (p) => {
    await p.getByRole("button", { name: "Set up mine" }).click();
    for (const [n, name] of ["Quillfeather Works", "Marrowby Systems", "Tansybrook Foods"].entries()) {
      // With nobody yet, the first row is open already.
      if (n) await p.getByRole("button", { name: "+ Add another client" }).click();
      const f = p.getByPlaceholder("Client name or website");
      if (n) check(`client ${n + 1}: the field has the cursor`, await f.evaluate((e: Element) => e === document.activeElement));
      await f.fill(name);
      await p.keyboard.press("Enter");
      await p.getByRole("group", { name: `Website of ${name}` }).waitFor();
      check(`client ${n + 1}: the button is still there`, await p.getByRole("button", { name: "+ Add another client" }).isVisible());
      if (n === 0) {
        await p.getByRole("group", { name: `Website of ${name}` }).getByPlaceholder("company.com").fill("quillfeather.example");
        await p.getByRole("group", { name: `Website of ${name}` }).getByRole("button", { name: "Save" }).click();
      } else await p.getByRole("group", { name: `Website of ${name}` }).getByRole("button", { name: "Skip" }).click();
      await p.getByRole("group", { name: `Website of ${name}` }).waitFor({ state: "hidden" });
    }
    const b = p.getByLabel("Earned monthly from Quillfeather Works");
    await b.fill("2500");
    await p.keyboard.press("Tab");
    await p.getByText("$2,500 a month starting this month.").first().waitFor();
    check("a price says what it did", true);
    is("three rows, and it fits", [await p.locator(".bi-form tbody tr").count(), await fits(p)], [3, []]);
    const book = (await app.api("biEmpty:clients")).clients.map((c: any) => [c.face.name, c.face.site]);
    is("the website is on the client", book.find((c: any) => c[0] === "Quillfeather Works"), ["Quillfeather Works", "quillfeather.example"]);
  });
  await walk("a deal, from set-up to the numbers", "biEmpty:path", 1440, async (p) => {
    await p.getByRole("button", { name: "Set up mine" }).click();
    await p.getByRole("button", { name: "Next" }).click();
    await p.getByRole("button", { name: "+ Add a deal" }).click();
    const box = p.locator(".pl2-drawer");
    await box.waitFor();
    check("Add a deal opens at Proposal", (await box.locator('[aria-checked="true"], [aria-pressed="true"], .on').allInnerTexts()).some((t: string) => /Proposal/.test(t)), await box.locator('[aria-checked="true"], .on').allInnerTexts());
    await box.getByPlaceholder("Start typing a company or its website").fill("Larchmere Labs");
    await p.keyboard.press("Enter");
    await box.getByRole("group", { name: "Website of Larchmere Labs" }).getByRole("button", { name: "Skip" }).click();
    await box.locator(".pn-money input").fill("6000");
    await box.locator("button", { hasText: /^Add deal/ }).last().click();
    await box.getByText("Pick a start date.").first().waitFor();
    const now = async () => { const g = await app.api("biEmpty:path"); return [g.sum.best / 100, g.sum.committed / 100, g.months[3].best / 100]; };
    is("no start yet: said, and not in the numbers", await now(), [0, 0, 0]);
    await box.locator('[aria-label="Start date"] button', { hasText: "March" }).click();
    await box.locator('[data-length] button[data-k="ongoing"], [data-length] button:text-is("Ongoing")').first().click();
    await box.locator("button", { hasText: /^Add deal/ }).last().click();
    await box.waitFor({ state: "hidden" });
    await p.waitForTimeout(700);
    is("back on the same step, with the deal in its row and its price", [await words(p, "h1"), await p.getByLabel("Monthly price for Larchmere Labs").inputValue()], ["Which deals could close soon?", "$6,000"]);
    is("no deal opens over the step", await p.locator(".w-drawer").count(), 0);
    await p.getByLabel("Larchmere Labs starts").selectOption("2027-03");
    is("a start: in Best case, from March", await now(), [54000, 0, 6000]);
    await p.getByLabel("Contract length for Larchmere Labs").selectOption("6");
    await p.waitForTimeout(700);
    is("six months", await now(), [36000, 0, 6000]);
    await p.getByRole("button", { name: "Hide Larchmere Labs" }).click();
    await p.getByText(/no longer counts in Money/).first().waitFor();
    is("hidden: out of the numbers", await now(), [0, 0, 0]);
    await p.getByRole("button", { name: "Undo" }).first().click();
    await p.waitForTimeout(700);
    is("Undo: back in", await now(), [36000, 0, 6000]);
  });
  await walk("a proposal that says too little", "biDeals", 1440, async (p) => {
    await half(p, "money");
    const n = p.locator("[data-uncounted]").first();
    check("a proposal with no price is said at the top, with what is missing", (await n.count()) === 1 && /price/i.test(await n.innerText()), (await n.count()) && (await n.innerText()));
  });
  is("nothing broke in a page or on the server", app.errors, []);
} finally {
  await app.stop();
}

/* ---------- the switches ---------- */
for (const [name, env, key] of [["without Money", { RN_BI: "1", RN_MONEY: "0" }, "bi:board"], ["switched off", { RN_BI: "0" }, "bi:board"], ["without the new Pipeline", { RN_BI: "1", RN_PIPE2: "0" }, "bi:board"]] as const) {
  const a = await moneyApp(br, PORT, BI_DAY, [key], env, (dir) => addBoard(dir, key)).catch((e) => (check(`${name}: ${e.message}`, false), null));
  if (!a) continue;
  try {
    const p = await a.open(key, 1440, { money: false }).catch(async () => null);
    if (name === "without Money") {
      check("without Money: the new look", !!p && (await p.locator(".bi-tabs").count()) === 1);
      const t = p ? await words(p, ".pn") : "";
      check("without Money: no Money figure, no way to Money", !/Short |You need|short of your goal|Months covered|See in Money/.test(t) && !(await p!.locator(".u3-half").count()), t.slice(0, 300));
      await p!.locator('.bi-tabs [data-half="won"]').click();
      check("without Money: Won has no Money in it", !/Status|See in Money/.test(await words(p!, ".pn")));
    } else if (p) check(`${name}: today's page`, !(await p.locator(".bi, .bi-page, .u3-half").count()));
    else check(`${name}: today's page`, name === "without the new Pipeline");
    const r = await fetch(`${a.base}/api/money/aim`, { headers: { cookie: "rn_table=tok-moneyui-biboard-0001" } });
    is(`${name}: the reminder's address is not there`, r.status, 404);
  } finally {
    await a.stop();
  }
}
await br.close();
over();
