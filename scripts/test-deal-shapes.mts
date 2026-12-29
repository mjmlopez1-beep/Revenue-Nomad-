/**
 * Every way a proposal can pay (owner, Dec 29, 2026: "Some may be doing projects one time. Some people may be doing 4 months").
 *
 *   npx tsx scripts/test-deal-shapes.mts      exits 1 on any failure
 *
 * Fourteen kinds of deal, each through its whole life on the server: said on the proposal, read again, on the chart, in Best case
 * and the gap to the goal, what is left to add, won, and undone. What each month pays is written down here by hand, never worked
 * out by the code under test. Then what can't be right: 0 months, a last day before the first, a new price after the end.
 *
 * In process, on a clock of its own (January 4, 2027, 10 AM in New York). Every company, person and price is made up.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ICP, WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";

let passed = 0;
let failed = 0;
const say = console.log.bind(console);
for (const k of ["log", "info", "warn", "error"] as const) console[k] = () => {};
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  say(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 1500)}`}`);
};
const flat = (v: unknown): unknown => (Array.isArray(v) ? v.map(flat) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, flat(x)])) : v);
const text = (v: unknown) => JSON.stringify(flat(v)) ?? "undefined";
const eq = (name: string, got: unknown, want: unknown) => check(name, text(got) === text(want), { got: flat(got), want: flat(want) });

const RealDate = Date;
let clock = RealDate.UTC(2027, 0, 4, 15, 0);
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
const iso = (ms = clock) => new RealDate(ms).toISOString();
const TODAY = "2027-01-04";
const [TOK, ME, CO] = ["tok-shapes-vera-0001", "mem_shapes_vera", "c_shlarkfield"];

const dir = mkdtempSync(path.join(tmpdir(), "rn-shapes-"));
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(clock - 100 * DAY), members: [{ id: ME, name: "Vera Tran", email: "shapes-vera@example.com", title: "Fractional CRO", token: TOK }], companies: [{ id: CO, fields: { name: "Larkfield Energy", website: "larkfieldenergy.example", industry: "SaaS", employees: "51-200", hq: "Denver, CO" } }], engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], values: {}, unlocks: {}, seen: { [ME]: iso(clock - DAY) },
    profiles: { [ME]: { function: "Sales", title: "Fractional CRO", onboarded: true, fractionals: true, icp: ICP } },
    zones: { [ME]: "America/New_York" },
    billing: { members: { [ME]: { proUntil: "2029-01-01T00:00:00.000Z", paidSince: iso(clock - 76 * DAY), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(clock - 90 * DAY), trialEndsAt: iso(clock - 76 * DAY) } }, events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, worldEnv(dir));
for (const k of [...WORLD_UNSET, "RN_MONEY_SOW"]) delete process.env[k];
Object.assign(process.env, { RN_PIPE2: "1", RN_MONEY: "1" });
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const T = await import("../lib/table");
const PA = await import("../lib/pipelineActions");
const S = await import("../lib/moneyStore");
const A = await import("../lib/moneyAim");
const PT = await import("../lib/pipeToday");
type Op = Record<string, unknown> & { op: string };
const I = T.tableInternals;
const entry = async () => (await T.loadState()).pipeline?.[ME]?.entries.find((e) => e.id === "sh_lark");
const page = async (today = TODAY) => (await S.moneyFor(TOK, { today }))!;
const pipe = async (a: Record<string, unknown>) => PA.performPipeline(TOK, { id: "sh_lark", today: TODAY, ...a } as never);
const refused = async (a: Record<string, unknown>) => pipe(a).then(() => "saved", (e: Error) => e.message);
const tap = async (op: Op) => (await S.moneyTap(TOK, op as never))!;
const rec = async () => (await PA.pipelineViewFor(TOK))!.entries.find((r) => r.id === "sh_lark")!;
const reset = (more: Record<string, unknown> = {}) =>
  I.mutate((s) => {
    const on = clock - 9 * DAY;
    s.money = { [ME]: { clients: [], goal: [{ from: "2026-12", cents: 2_000_000 }], since: TODAY } } as never;
    (s.pipeline ??= {})[ME] = { entries: [{ id: "sh_lark", companyId: CO, stage: "proposal", channel: "email", to: { name: "Marcus Bell", role: "CFO", decides: true }, source: "record", dates: { sent: iso(on - 9 * DAY), proposal: iso(on) }, via: { proposal: "you" }, due: "2027-01-12", follow: 0, lastOut: iso(on), seen: { seats: [] }, notes: [], log: [], createdAt: iso(on - 9 * DAY), updatedAt: iso(on), ...more }] as never, intros: [] };
  });
/** Dollars by month, January 2027 first: all of it, and what comes past the time proposed. */
const cellsOf = (p: Awaited<ReturnType<typeof page>>, once = false) => ((r) => (r ? r.cells.map((c) => (once ? c.once : c.committed + c.forecast) / 100) : null))(p.rows.find((r) => r.face.name === "Larkfield Energy"));
const row = (n: number, from: number, to: number, base: number[] = Array(12).fill(0)) => base.map((x, i) => (i >= from && i <= to ? n : x));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

interface Shape {
  name: string;
  say: Record<string, unknown>;
  /** What each month pays, by hand. */
  pays: number[];
  /** Of which past the time proposed. */
  after?: number[];
  once?: true;
  /** What the deal's own page says under its price. */
  lines: string[];
  price: string;
  /** What the client's agreement says once it is won. */
  term: Record<string, unknown>;
}
const from = (start: string, months: number | null, then?: string) => ({ start, months, ...(then ? { then } : {}) });
const month = (amount: number) => ({ amount, per: "month" });
const SHAPES: Shape[] = [
  { name: "1. a 1 month trial, then month to month", say: { ...month(2000), ...from("2027-02", 1, "monthly") }, pays: row(2000, 1, 11), after: row(2000, 2, 11), price: "$2,000 a month", lines: ["From February for 1 month", "Month to month after"], term: { cents: 200000, start: "2027-02-01", until: "2027-02-28", then: "monthly" } },
  { name: "2. 4 months, then it ends", say: { ...month(6000), ...from("2027-02", 4, "ends") }, pays: row(6000, 1, 4), price: "$6,000 a month", lines: ["From February for 4 months", "Ends after"], term: { cents: 600000, start: "2027-02-01", until: "2027-05-31", then: "ends" } },
  { name: "3. 6 weeks", say: { ...month(8000), ...from("2027-02", null, "ends"), more: { to: "2027-03-14" } }, pays: [0, 8000, 3613, 0, 0, 0, 0, 0, 0, 0, 0, 0], price: "$8,000 a month", lines: ["From February to March 14", "Ends after"], term: { cents: 800000, start: "2027-02-01", until: "2027-03-14", then: "ends", byDays: true } },
  { name: "4. a project paid at once", say: { amount: 15000, per: "once", start: "2027-03", more: { pays: 1, span: 1 } }, once: true, pays: row(15000, 2, 2), price: "$15,000 once", lines: ["From March"], term: { kind: "project", cents: 1500000, until: "2027-03-31" } },
  { name: "5. a project over 2 months in 3 payments, the last with the odd dollar", say: { amount: 10000, per: "once", start: "2027-02", more: { pays: 3, span: 2 } }, once: true, pays: [0, 6666, 3334, 0, 0, 0, 0, 0, 0, 0, 0, 0], price: "$10,000 once", lines: ["From February", "3 payments"], term: { kind: "project", cents: 1000000, until: "2027-03-31", payments: [{ on: "2027-02-01", cents: 333300 }, { on: "2027-02-20", cents: 333300 }, { on: "2027-03-12", cents: 333400 }] } },
  { name: "6. 20 hours a month at $250", say: { ...from("2027-02", 3, "monthly"), more: { by: "hour", price: "250", many: "20" } }, pays: row(5000, 1, 11), after: row(5000, 4, 11), price: "$250 an hour", lines: ["From February for 3 months", "Month to month after", "20 hours a month"], term: { kind: "hourly", cents: 25000, hours: 20, start: "2027-02-01", until: "2027-04-30", then: "monthly" } },
  { name: "7. 8 days a month at $1,500", say: { ...from("2027-02", 6, "ends"), more: { by: "day", price: "$1,500", many: 8 } }, pays: row(12000, 1, 6), price: "$1,500 a day", lines: ["From February for 6 months", "Ends after", "8 days a month"], term: { kind: "hourly", cents: 150000, hours: 8, hoursPer: "day", until: "2027-07-31", then: "ends" } },
  { name: "8. a pilot price, then a higher one", say: { ...month(3000), ...from("2027-02", 3, "monthly"), more: { later: { price: "6,000", from: "2027-05" } } }, pays: row(6000, 4, 11, row(3000, 1, 3)), after: row(6000, 4, 11), price: "$3,000 a month", lines: ["From February for 3 months", "Month to month after", "$6,000 a month from May"], term: { cents: 300000, until: "2027-04-30", then: "monthly", steps: [{ from: "2027-05-01", cents: 600000 }] } },
  { name: "9. ongoing, with 30 days' notice", say: { ...month(4000), ...from("2027-02", null), more: { notice: "30" } }, pays: row(4000, 1, 11), price: "$4,000 a month", lines: ["From February", "30 days of notice"], term: { cents: 400000, start: "2027-02-01", notice: 30 } },
  { name: "10. paid by the quarter", say: { ...from("2027-02", 12, "renews"), more: { by: "quarter", price: "27k" } }, pays: row(9000, 1, 11), price: "$27,000 a quarter", lines: ["From February for 12 months", "Renews after"], term: { cents: 2700000, every: 3, until: "2028-01-31", then: "renews" } },
  { name: "11. a retainer and a commission", say: { ...month(4000), ...from("2027-02", 6, "ends"), more: { extra: "2% of new | revenue" } }, pays: row(4000, 1, 6), price: "$4,000 a month", lines: ["From February for 6 months", "Ends after", "2% of new revenue"], term: { cents: 400000, share: "2% of new revenue", until: "2027-07-31" } },
  { name: "12. from January 15, a higher price from April", say: { ...month(3000), ...from("2027-01", 3, "monthly"), more: { from: "2027-01-15", later: { price: 6000, from: "2027-04" } } }, pays: row(6000, 3, 11, row(3000, 0, 2)), after: row(6000, 3, 11), price: "$3,000 a month", lines: ["From January 15 to April 14", "Month to month after", "$6,000 a month from April"], term: { cents: 300000, start: "2027-01-15", until: "2027-04-14", then: "monthly" } },
  { name: "13. 6 months, with a month off once it runs", say: { ...month(5000), ...from("2027-02", 6, "ends") }, pays: row(5000, 1, 6), price: "$5,000 a month", lines: ["From February for 6 months", "Ends after"], term: { cents: 500000, until: "2027-07-31" } },
  { name: "14. part of it in equity", say: { ...month(2500), ...from("2027-03", 12, "renews"), more: { extra: "0.5% equity" } }, pays: row(2500, 2, 11), price: "$2,500 a month", lines: ["From March for 12 months", "Renews after", "0.5% equity"], term: { cents: 250000, share: "0.5% equity", until: "2028-02-29", then: "renews" } },
];
const GOAL = 20000;
const bare = ({ source: _s, ...p }: Awaited<ReturnType<typeof page>>) => p;

for (const x of SHAPES) {
  say(`\n${x.name}`);
  await reset();
  await pipe({ type: "pipeline.terms", ...x.say });
  const p = await page();
  const best = x.once ? 0 : sum(x.pays);
  eq("on the chart: what each month pays", cellsOf(p, x.once), x.pays);
  eq("...and what of it comes after the time proposed", p.rows.find((r) => r.kind === "deal")?.cells.map((c) => (c.after ?? 0) / 100), x.after ?? Array(12).fill(0));
  eq("Best case, with nothing of it Committed", [p.sum.best / 100, p.sum.committed, p.sum.pipeline / 100], [best, 0, best]);
  eq("the gap to the goal, month by month", p.months.map((m) => (m.goal! - m.best) / 100), x.pays.map((n) => GOAL - (x.once ? 0 : n)));
  const left = A.toAdd(p, 2);
  // Half of what is out is won. April is the first month a client can still be won for, and only what still pays in December counts.
  eq("what is left to add: twice what April misses, less this one where it still pays in December", left && left.cents / 100, 2 * GOAL - (x.once || !x.pays[11] ? 0 : x.pays[3]));
  const r = await rec();
  eq("the deal's own page: its price, then one short line for each term", [PT.termLines(r, r.start ?? null, TODAY)], [x.lines]);
  const more = PT.whatItAdds(r, TODAY)!;
  eq("the sheet's sum says what the chart does", [more.sign, more.after, more.best, more.once], x.once ? [0, 0, 0, sum(x.pays)] : [best - sum(x.after ?? [0]), sum(x.after ?? [0]), best, 0]);
  check("...in words with no comma to join two of them", x.lines.every((l) => !/, /.test(l)) && !/, then/.test(PT.dealCard(r, { today: TODAY, min: 600, day: (v: string) => v.slice(0, 10) } as never).title));
  // A reload: read from disk again.
  eq("read again, the page is the same", bare(await page()), bare(p));

  /* won */
  const was = text(await entry());
  await pipe({ type: "pipeline.signed", start: r.start });
  const w = await page();
  eq("won: each month pays what the proposal said", cellsOf(w, x.once), x.pays);
  eq("...Best case is the same, and nothing is asked", [w.sum.best / 100, w.sum.pipeline, w.needPay.length], [best, 0, 0]);
  const t = w.source.clients.find((c) => c.name === "Larkfield Energy")?.terms ?? [];
  check("...one agreement, with every term that was said", t.length === 1 && Object.entries(x.term).every(([k, v]) => text((t[0] as unknown as Record<string, unknown>)[k]) === text(v)), [x.term, t]);
  const card = PT.dealCard(await rec(), { today: TODAY, min: 600, day: (v: string) => v.slice(0, 10) } as never).title;
  check("...and the won deal says its own price", card.startsWith(x.price.split(" ")[0]), card);
  if (x.name.startsWith("13")) {
    const off = await tap({ op: "pause", client: w.clients[0].id, from: "2027-04", to: "2027-04" });
    eq("a month off: April pays nothing, and the rest stay", off.ok && cellsOf(off.page), x.pays.map((n, i) => (i === 3 ? 0 : n)));
    if (off.ok) await tap({ op: "undo", id: off.undo });
  }
  await pipe({ type: "pipeline.unsent" });
  const { markUndo: _m, ...back } = JSON.parse(text(await entry())) as Record<string, unknown>;
  const { markUndo: _n, ...had } = JSON.parse(was) as Record<string, unknown>;
  eq("Undo: the proposal is back with all of its terms", { ...back, updatedAt: 0 }, { ...had, updatedAt: 0 });
  eq("...and so is the chart", cellsOf(await page(), x.once), x.pays);
}

say("\nHours and days with nobody saying how many");
for (const [by, price] of [["hour", 250], ["day", 1500]] as const) {
  await reset();
  await pipe({ type: "pipeline.terms", ...from("2027-02", 3, "monthly"), more: { by, price } });
  const [p, r] = [await page(), await rec()];
  eq(`by the ${by}: saved, and nothing is guessed`, [r.more, r.value ?? null, p.sum.best, PT.priceOf(r), PT.whatItAdds(r, TODAY)], [{ by, price }, null, 0, `$${price.toLocaleString("en-US")} ${by === "hour" ? "an hour" : "a day"}`, null]);
  await pipe({ type: "pipeline.signed", start: "2027-02" });
  const w = await page();
  eq("...won: the client is there with its price, and still nothing is guessed", [w.clients.length, w.sum.best, w.source.clients[0]?.terms[0]?.cents], [1, 0, price * 100]);
}

say("\nWhat can't be right");
{
  await reset({ value: { amount: 3000, per: "month" }, start: "2027-02", months: 3, then: "ends" });
  const was = text(await entry());
  const no = async (name: string, a: Record<string, unknown>, want: string) => eq(name, [await refused({ type: "pipeline.terms", ...a }), text(await entry()) === was], [want, true]);
  await no("0 months", { months: 0 }, "Pick how long, from 1 to 60 months, or Ongoing.");
  await no("61 months", { months: 61 }, "Pick how long, from 1 to 60 months, or Ongoing.");
  await no("a last day before the first", { more: { from: "2027-02-15", to: "2027-02-10" } }, "The last day must come after the first day.");
  await no("the last day is the first", { more: { from: "2027-02-15", to: "2027-02-15" } }, "The last day must come after the first day.");
  await no("a day no calendar has", { more: { to: "2027-02-30" } }, "Pick the last day of work.");
  await no("a new price after the end", { more: { later: { price: 5000, from: "2027-05" } } }, "The new price must start before the work ends.");
  await no("a new price from the first month", { more: { later: { price: 5000, from: "2027-02" } } }, "The new price must start after the first month.");
  await no("a new price with no month", { more: { later: { price: 5000, from: "" } } }, "Pick the month the new price starts.");
  await no("0 hours", { more: { by: "hour", price: 250, many: 0 } }, "Type the hours a month, from 1 to 744.");
  await no("32 days a month", { more: { by: "day", price: 250, many: 32 } }, "Type the days a month, from 1 to 31.");
  await no("no price for an hour", { more: { by: "hour" } }, "Type what an hour costs, like $250.");
  await no("0 payments", { amount: 9000, per: "once", more: { pays: 0, span: 1 } }, "Type how many payments, from 1 to 24.");
  await no("400 days of notice", { more: { notice: 400 } }, "Type the days of notice, from 0 to 365.");
  await no("work of ten years", { more: { to: "2037-01-31" } }, "Work can run for up to 60 months.");
  await no("a commission of 200 letters", { more: { extra: "x".repeat(200) } }, "Keep it to 120 letters.");
  eq("a new price after the end is fine where it goes on", [await refused({ type: "pipeline.terms", then: "monthly", more: { later: { price: 5000, from: "2027-05" } } }).then((m) => m !== "saved" ? m : "saved")], ["saved"]);
}

say("\nChanged later");
{
  await reset();
  await pipe({ type: "pipeline.terms", ...month(3000), ...from("2027-02", 3, "monthly"), more: { from: "2027-02-15", to: "2027-05-20", later: { price: 6000, from: "2027-04" }, extra: "1% equity" } });
  await pipe({ type: "pipeline.terms", start: "2027-03" });
  eq("another month to start in: the exact days and the new price move along", (await entry())!.more, { from: "2027-03-15", to: "2027-06-20", later: { price: 6000, from: "2027-05" }, extra: "1% equity" });
  await pipe({ type: "pipeline.terms", months: 6 });
  eq("a length picked: the last day of its own goes", [(await entry())!.months, (await entry())!.more!.to], [6, undefined]);
  await pipe({ type: "pipeline.terms", amount: 4000, per: "month" });
  eq("another price: the later one was about the old one", [(await entry())!.value!.amount, (await entry())!.more], [4000, { from: "2027-03-15", extra: "1% equity" }]);
  await pipe({ type: "pipeline.terms", more: { by: "hour", price: 200, many: 10 } });
  await pipe({ type: "pipeline.value", value: 5000 });
  eq("a month's price typed over an hour's: it is a month's now", [(await entry())!.value!.amount, (await entry())!.more], [5000, undefined]);
  await reset();
  await pipe({ type: "pipeline.terms", ...month(8000), ...from("2027-02", null, "ends"), more: { to: "2027-03-14" } });
  await pipe({ type: "pipeline.signed", start: "2027-03" });
  eq("won a month later: 6 weeks are still 6 weeks", cellsOf(await page()), [0, 0, 8000, 3733, 0, 0, 0, 0, 0, 0, 0, 0]);
}

say("\nSaved before: it counts as it did");
{
  const old = { value: { amount: 8000, per: "month" }, start: "2027-02", months: 2 };
  await reset(old);
  eq("a proposal nobody was asked about: two months, and nothing after", [cellsOf(await page()), (await rec()).then ?? null], [row(8000, 1, 2), null]);
  const term = { id: "mt_x", kind: "retainer", cents: 800000, start: "2027-01-01", until: "2027-02-14", then: "ends" };
  const put = (t: object) => I.mutate((s) => void ((s.money = { [ME]: { clients: [{ id: "mc_x", name: "Larkfield Energy", terms: [t], from: "typed", at: iso() }], since: TODAY } } as never), delete s.pipeline![ME]));
  await put(term);
  eq("a signed client to February 14: two full months, as before", cellsOf(await page()), row(8000, 0, 1));
  const n = await tap({ op: "setTerm", client: "mc_x", term: "mt_x", set: { notice: 30 } });
  eq("...its notice changed: still two full months", n.ok && cellsOf(n.page), row(8000, 0, 1));
  const d = await tap({ op: "setTerm", client: "mc_x", term: "mt_x", set: { until: "2027-02-10" } });
  eq("...its last day changed: February pays 10 of its 28 days", d.ok && cellsOf(d.page), [8000, 2857, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
}

rmSync(dir, { recursive: true, force: true });
say(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
