/**
 * The made-up members of the look of Dec 28, 2026 (RN_BI) on top of Money's (scripts/moneyWorlds.mts): the drawings' own day, a board
 * of deals beside the clients, and the edges a chart has to stand. For scripts/test-bi.mts, and by hand for pictures.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stampOf } from "../lib/moneyWins";
import { moneyMember, nowOf } from "./moneyWorld.mts";
import { WORLDS, client, deal } from "./moneyWorlds.mts";
import { CO, dayOf, made, more, type CoKey } from "./pipe2World.mts";

export const BI_DAY = "2026-12-28";
const usd = (n: number) => n * 100;
const on = (key: string, o: object = {}) => ({ ...WORLDS[key](), today: BI_DAY, ...o });
const goal = (n: number) => [{ from: "2026-12", cents: usd(n) }];
const monthly = (name: string, pay: number, more: object = {}) => client(name, { cents: usd(pay), start: "2026-10-01", until: "2027-06-30", then: "monthly", notice: 30, ...more });

const some = (n: number) => Array.from({ length: n }, (_, k) => monthly(more(k)[1], 1200 + (k % 9) * 350, k % 4 ? {} : { until: "2027-02-28" }));

Object.assign(WORLDS, {
  /** The drawings: two retainers, a project, a proposal and a goal of $20,000. */
  bi: () => on("goal", { goal: goal(20000) }),
  biNoGoal: () => on("golden"),
  biEmpty: () => on("bare"),
  /** Nobody in Money, three seats on Merlin. */
  biSeats: () => on("empty"),
  biAlone: () => on("one"),
  biOver: () => on("goal", { goal: goal(10000) }),
  biOne: () => on("one", { goal: goal(8000) }),
  /** A goal in steps: one behind them, the one that runs, and one to come. */
  biSteps: () => on("goal", { goal: [{ from: "2026-10", cents: usd(15000) }, { from: "2026-12", cents: usd(20000) }, { from: "2027-06", cents: usd(25000) }] }),
  /** A client whose price went up, and goes up again. */
  biRaise: () => on("bare", { clients: [client("Coppervale Health", { cents: usd(8000), start: "2026-04-01", until: "2027-09-30", then: "ends", steps: [{ from: "2026-11-01", cents: usd(9000) }, { from: "2027-05-01", cents: usd(10000) }] })], goal: goal(20000) }),
  /** Forty clients. */
  biForty: () => on("bare", { clients: Array.from({ length: 40 }, (_, n) => monthly(more(n)[1], 1200 + (n % 9) * 350, n % 4 ? {} : { until: "2027-02-28" })), goal: goal(110000) }),
  biLong: () => on("long"),
  /** A goal no month reaches. */
  biNever: () => on("one", { goal: goal(45000) }),
  /** Every month reaches it. */
  biMet: () => on("committed", { goal: goal(15000) }),
  biOnce: () => on("once", { goal: goal(10000) }),
  biHour: () => on("bare", { clients: [client("Kestrel Bio", { kind: "hourly", cents: usd(200), hours: 40, minHours: 20, next: "2027-01-01", start: "2026-11-01", notice: 30 })], goal: goal(9000) }),
  biPast: () => on("ended", { goal: goal(10000), clients: [monthly("Norwood Dental", 6000), client("Coppervale Health", { cents: usd(8500), start: "2026-04-01", until: "2026-11-30", then: "ends" })] }),
  /** The page the owner said yes to (Dec 29, 2026): $8,000 of $17,000 a month, and $3,000 a month out with Larkfield. */
  biDrawn: () => on("bare", { clients: [monthly("Coppervale Health", 4000), monthly("Norwood Dental", 2500, { start: "2026-11-01", until: "2027-03-31" }), client("Pinecrest Labs", { cents: usd(1500), start: "2026-09-10", next: "2027-01-10", notice: 15 })], deals: [deal("Larkfield Energy", { cents: usd(3000), start: "2027-02", months: 12 })], goal: goal(17000) }),
  /** Covered until August, when one contract is over. */
  biCovered: () => on("bare", { clients: [client("Coppervale Health", { cents: usd(9000), start: "2026-10-01", until: "2027-07-31", then: "ends" }), client("Norwood Dental", { cents: usd(8000), start: "2026-10-01", next: "2027-02-01", notice: 0 })], goal: goal(17000) }),
  biEight: () => on("bare", { clients: some(8), goal: goal(30000) }),
  /** Twenty clients, a proposal by the month and one for a project. */
  biTwenty: () => on("bare", { clients: some(20), deals: [deal("Larkfield Energy", { cents: usd(12000), start: "2027-02", months: 6 }), deal("Kestrel Bio", { cents: usd(9000), once: true, start: "2027-03" })], goal: goal(140000) }),
  /** A long name, a price that changes, a project, and amounts as long as they come. */
  biWide: () => on("bare", { clients: [client("The Extraordinarily Long Winded Holding Company of Greater Alderbrook", { cents: usd(8000), start: "2026-04-01", until: "2027-09-30", then: "ends", steps: [{ from: "2027-03-01", cents: usd(9500) }] }), client("Pinecrest Labs", { kind: "project", cents: usd(15000), start: "2027-01-04", until: "2027-02-26" })], goal: goal(1234567) }),
  /** A client nobody said the start of. */
  biNoStart: () => on("bare", { clients: [client("Coppervale Health", { cents: usd(4000), notice: 30 }), monthly("Norwood Dental", 2500)], goal: goal(17000) }),
  /** Proposals only, one of them with no price. */
  biDeals: () => on("deals", { goal: goal(15000) }),
});

/** Writes the drawings' deals on this member's board, beside the ones their money already has there. */
export function addBoard(dir: string, key: string, day = BI_DAY): void {
  const t0 = nowOf(day);
  const file = (n: string) => path.join(dir, n);
  const seed = JSON.parse(readFileSync(file("intel-seed.json"), "utf8"));
  const state = JSON.parse(readFileSync(file("intel.json"), "utf8"));
  const id = (name: string): string => {
    const had = seed.companies.find((c: { fields: { name: string } }) => c.fields.name === name);
    if (had) return had.id;
    const c = { id: `c_bi${name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 14)}`, fields: { ...seed.companies[0]?.fields, name, website: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`, industry: "SaaS", hq: "Denver, CO" } };
    seed.companies.push(c);
    return c.id;
  };
  const d = (n: string, k: CoKey | string, o: Parameters<typeof made>[3]) => made(`${key.replace(/[^a-z0-9]/gi, "")}-${n}`, id(k in CO ? CO[k as CoKey][1] : k), t0, o);
  const month = (amount: number) => ({ value: { amount, per: "month" } });
  const board = state.pipeline[moneyMember(key)];
  for (const e of board.entries) if (e.stage === "proposal") e.due = dayOf(t0 - 3 * 86_400_000);
  board.entries.push(
    d("t1", "dunmere", { at: { reach: 14 } }),
    d("t2", "birch", { at: { reach: 5 } }),
    d("t3", "alder", { at: { reach: 1 } }),
    ...["Harrow Foods", "Wexcombe Logistics", "Thistlewick Foods", "Fernmoor Labs"].map((n, k) => d(`t${k + 4}`, n, { at: { reach: 0 } })),
    d("s1", "harbor", { at: { reach: 6, sent: 3 }, due: 4, to: { name: "Dana Whitfield", role: "CEO" }, ...month(7000) }),
    d("r1", "juniper", { at: { reach: 20, sent: 14, replied: 9 }, due: -6, to: { name: "Tom Ashby", role: "CEO" }, ...month(8000), pitch: "Fractional CRO" }),
    d("m1", "kestrel", { at: { reach: 12, sent: 10, replied: 6, meeting: 4 }, due: 4, to: { name: "Priya Raman", role: "COO", decides: true }, ...month(9000), pitch: "Fractional CRO", meet: { day: dayOf(t0 + 4 * 86_400_000), time: "14:00", at: new Date(t0 - 4 * 86_400_000).toISOString() } }),
    d("l1", "mill", { at: { reach: 60, sent: 50, replied: 40, lost: 0 }, lostWhy: "timing", backOn: "2027-03-24" }),
    d("l2", "tallow", { at: { reach: 70, sent: 60, replied: 55, lost: 8 }, lostWhy: "hired", never: true }),
    d("l3", "merrow", { at: { reach: 50, sent: 45, replied: 40, notnow: 9 }, backOn: "2027-01-25" }),
    ...Array.from({ length: 12 }, (_, n) => d(`q${n + 1}`, more(n)[1], { at: { reach: 80 + n, sent: 70 + n, quiet: 30 + n }, follow: 2, to: { role: "CEO" } })),
  );
  writeFileSync(file("intel-seed.json"), JSON.stringify(seed));
  writeFileSync(file("intel.json"), JSON.stringify(state));
}
/** The two retainers and the project were won on the board: their deals are there, and their clients point at them. */
export function addWon(dir: string, key: string, day = BI_DAY): void {
  const t0 = nowOf(day);
  const f = path.join(dir, "intel.json");
  const state = JSON.parse(readFileSync(f, "utf8"));
  const seed = JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8"));
  const me = moneyMember(key);
  const pay: Record<string, { won: number; is: object }> = {
    "Coppervale Health": { won: 97, is: { pricing: "monthly", rate: 8500, hours: null, start: "2026-10", months: 6, merlin: false } },
    "Norwood Dental": { won: 75, is: { pricing: "monthly", rate: 4000, hours: null, start: "2026-10", months: null, merlin: false } },
    "Pinecrest Labs": { won: 40, is: { pricing: "monthly", rate: 15000, hours: null, start: "2026-11", months: 1, merlin: false, project: true } },
  };
  for (const c of state.money[me].clients) {
    const p = pay[c.name];
    if (!p) continue;
    const co = seed.companies.find((x: { fields: { name: string } }) => x.fields.name === c.name) ?? { id: `c_biw${c.name[0].toLowerCase()}000`, fields: { ...seed.companies[0].fields, name: c.name, website: `${c.name.toLowerCase().replace(/[^a-z]+/g, "")}.example` } };
    if (!seed.companies.includes(co)) seed.companies.push(co);
    const id = `${key.replace(/[^a-z0-9]/gi, "")}-w${c.name[0].toLowerCase()}`;
    const e = made(id, co.id, t0, { at: { reach: p.won + 40, sent: p.won + 34, replied: p.won + 28, meeting: p.won + 20, proposal: p.won + 10, won: p.won }, to: { name: "Marcus Bell", role: "CFO" }, won: { ...p.is, at: new Date(t0 - p.won * 86_400_000).toISOString() } });
    state.pipeline[me].entries.push(e);
    c.dealId = id;
    Object.assign(c.terms[c.terms.length - 1], { id: `mt_${id}`, deal: id, ...stampOf(e as never) });
  }
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  writeFileSync(f, JSON.stringify(state));
}
