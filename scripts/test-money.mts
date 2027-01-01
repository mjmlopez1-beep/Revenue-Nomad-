/**
 * Money's sums (lib/money.ts): the case the owner approved on Dec 24, 2026, then the contracts real clients sign.
 *
 *   npx tsx scripts/test-money.mts
 *
 * Every company is made up. Nothing here reads a clock: each check says what day it is.
 */
import {
  clientMonths,
  committedTo,
  cyclesOf,
  dealMonths,
  goalFor,
  growthThisYear,
  headOf,
  isDay,
  moneyView,
  monthlyAt,
  nextOptOut,
  plusMonths,
  quartersOf,
  sameDay,
  type MoneyClient,
  type MoneyDeal,
  type MoneyInput,
  type MoneyTerm,
} from "../lib/money";
import { skyOf, type SkyShape } from "../app/post/ui3/work/money/chart";
import { moneyPage } from "../lib/moneyPage";
import { WORLDS } from "./moneyWorlds.mts";

let passed = 0;
let failed = 0;
function check(name: string, ok: unknown, detail?: unknown) {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}${detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
  }
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const $ = (n: number) => Math.round(n * 100);
const TODAY = "2026-12-24";
/** The approved pictures run January to December, so they are read on the first working day of the year. */
const JAN4 = "2027-01-04";
const client = (name: string, ...terms: Partial<MoneyTerm>[]): MoneyClient => ({ id: name.toLowerCase(), name, terms: terms.map((t, k) => ({ id: `t${k + 1}`, kind: "retainer", cents: 0, ...t }) as MoneyTerm) });
const deal = (name: string, more: Partial<MoneyDeal>): MoneyDeal => ({ id: name.toLowerCase(), name, cents: 0, start: "2027-02", ...more });
/** Each month's dollars in thousands, for a run of months: "12.5 8.5 8.5 0". */
const k = (xs: number[]) => xs.map((c) => c / 100_000).join(" ");
const months = (from: string, n: number) => Array.from({ length: n }, (_, i) => plusMonths(from, i));
/** A client's committed and staying dollars from `from` for `n` months. */
const row = (c: MoneyClient, today: string, from: string, n: number) => {
  const cells = clientMonths(c, today, months(from, n));
  return { committed: k(cells.map((x) => x.committed)), stays: k(cells.map((x) => x.stays)) };
};

/* ---------- 1. the approved case ---------- */
console.log("1. The approved case, on Jan 4, 2027");
const coppervale = client(
  "Coppervale Health",
  { cents: $(6000), start: "2026-04-01", until: "2026-09-30", notice: 30 },
  { cents: $(8500), start: "2026-10-01", until: "2027-03-31", then: "monthly", notice: 30, signed: "2026-09-22", replaces: "t1" }
);
const norwood = client("Norwood Dental", { cents: $(4000), next: "2027-01-14", notice: 30, signed: "2026-10-14", start: "2026-10-14" });
const pinecrest = client("Pinecrest Labs", { kind: "project", cents: $(15000), until: "2027-02-26" });
const larkfield = deal("Larkfield Energy", { cents: $(12000), start: "2027-02", months: 6 });
const golden: MoneyInput = { clients: [coppervale, norwood, pinecrest], deals: [larkfield], goal: [{ from: "2027-01", cents: $(20000) }] };
const V = moneyView(golden, JAN4);
const next12 = V.months;
eq("twelve months, this one first", [V.months[0].month, V.months.length, V.months[11].month], ["2027-01", 12, "2027-12"]);
eq("on Dec 24 the same money starts with December, and runs to November", ((v) => [v.months[0].month, v.months[11].month, k(v.months.slice(0, 5).map((m) => m.committed)), v.sum.committed])(moneyView(golden, "2026-12-24")), ["2026-12", "2027-11", "12.5 12.5 8.5 8.5 0", $(42000)]);
eq("Committed", k(next12.map((m) => m.committed)), "12.5 8.5 8.5 0 0 0 0 0 0 0 0 0");
eq("Renewals", k(next12.map((m) => m.renewals)), "0 4 4 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5");
eq("Pipeline", k(next12.map((m) => m.pipeline)), "0 12 12 12 12 12 12 0 0 0 0 0");
eq("signed, and everyone staying", k(next12.map((m) => m.committed + m.renewals)), "12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5");
eq("Best case: the proposal too", k(next12.map((m) => m.best)), "12.5 24.5 24.5 24.5 24.5 24.5 24.5 12.5 12.5 12.5 12.5 12.5");
eq("the project is on its own line, in February alone", next12.filter((m) => m.once).map((m) => [m.month, m.once]), [["2027-02", $(15000)]]);
eq("the year's sums", V.sum, { committed: $(29500), renewals: $(120500), pipeline: $(72000), best: $(222000) });
eq("the quarters", quartersOf(next12), [
  { quarter: "2027-Q1", committed: $(29500), best: $(61500) },
  { quarter: "2027-Q2", committed: 0, best: $(73500) },
  { quarter: "2027-Q3", committed: 0, best: $(49500) },
  { quarter: "2027-Q4", committed: 0, best: $(37500) },
]);
eq("Coppervale can opt out until March 1", nextOptOut(coppervale, JAN4), { by: "2027-03-01", from: "2027-04-01" });
eq("Norwood can drop the month that starts Feb 14 until Jan 15", nextOptOut(norwood, JAN4), { by: "2027-01-15", from: "2027-02-14" });
eq("Norwood is committed to Feb 13", committedTo(norwood, JAN4), "2027-02-13");
eq("Coppervale is committed to March 31", committedTo(coppervale, JAN4), "2027-03-31");
eq("Coppervale grew by $2,500 this year", growthThisYear(golden.clients, TODAY), $(2500));
eq("with the goal: passed in February if Larkfield signs", headOf(golden, V, JAN4), { k: "goal-if", month: "2027-02", goal: $(20000), deals: ["Larkfield Energy"], stay: false, gap: { month: "2027-08", by: $(7500), upTo: false } });
const noGoal = { ...golden, goal: undefined };
eq("without one: nothing is committed after March", headOf(noGoal, moneyView(noGoal, JAN4), JAN4), { k: "none-after", month: "2027-03", rolling: false });
const noDeal = { ...golden, deals: [] };
eq("no proposal out: $7,500 short of the goal", headOf(noDeal, moneyView(noDeal, JAN4), JAN4), { k: "short", gap: { month: "2027-01", by: $(7500), upTo: false } });

/* ---------- 2. the opt-out day ---------- */
console.log("2. The last day to opt out");
eq("the owner's own example: a cycle on Jan 14 with 30 days is committed from Dec 16", ["2026-12-15", "2026-12-16"].map((d) => row(client("A", { cents: $(4000), next: "2027-01-14", notice: 30 }), d, "2027-01", 2).committed), ["0 0", "4 0"]);
eq("on Jan 15 the February cycle can still be dropped; on Jan 16 it can't", ["2027-01-15", "2027-01-16"].map((d) => row(client("A", { cents: $(4000), next: "2027-01-14", notice: 30 }), d, "2027-01", 3).committed), ["4 0 0", "4 4 0"]);
eq("60 days of notice commits two cycles ahead", row(client("A", { cents: $(4000), next: "2027-01-14", notice: 60 }), TODAY, "2027-01", 4), { committed: "4 4 0 0", stays: "0 0 4 4" });
eq("no notice: a cycle is committed the day it begins, and no earlier", ["2027-01-13", "2027-01-14"].map((d) => row(client("A", { cents: $(4000), next: "2027-01-14", notice: 0 }), d, "2027-01", 2).committed), ["0 0", "4 0"]);
eq("  and the month before it is forecast, not lost", row(client("A", { cents: $(4000), next: "2027-01-14" }), "2027-01-13", "2027-01", 2).stays, "4 4");
eq("a day typed months ago rolls on by itself", row(client("A", { cents: $(4000), next: "2027-01-14", notice: 30 }), "2027-04-20", "2027-04", 4), { committed: "4 4 0 0", stays: "0 0 4 4" });
eq("notice longer than what is left of the lock carries past it", row(client("A", { cents: $(5000), until: "2027-01-31", then: "monthly", notice: 60 }), TODAY, "2027-01", 4), { committed: "5 5 0 0", stays: "0 0 5 5" });
eq("a lock that ran out rolls month to month", row(client("A", { cents: $(5000), until: "2026-08-31", then: "monthly", notice: 30 }), TODAY, "2026-12", 4), { committed: "5 5 0 0", stays: "0 0 5 5" });

/* ---------- 3. the calendar ---------- */
console.log("3. Month ends, leap years and odd days");
eq("the 31st is the last day of a short month, and the 31st again after it", [0, 1, 2, 3, 4].map((n) => sameDay("2027-01-31", n)), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
eq("February 29", [sameDay("2028-01-31", 1), sameDay("2028-02-29", 12), sameDay("2028-02-29", -1)], ["2028-02-29", "2029-02-28", "2028-01-29"]);
eq("a client billed on the 31st is paid once in every month", row(client("A", { cents: $(3000), next: "2026-12-31", notice: 0 }), TODAY, "2026-12", 6).stays, "3 3 3 3 3 3");
eq("six months from Jan 14 are six, not seven", row(client("A", { cents: $(3000), start: "2027-01-14", until: "2027-07-13", then: "ends" }), TODAY, "2027-01", 8).committed, "3 3 3 3 3 3 0 0");
eq("  also when the contract says January 15 to July 15", row(client("A", { cents: $(3000), start: "2027-01-15", until: "2027-07-15", then: "ends" }), TODAY, "2027-01", 8).committed, "3 3 3 3 3 3 0 0");
eq("  and January 1 to June 30, or to July 1", ["2027-06-30", "2027-07-01"].map((until) => row(client("A", { cents: $(3000), start: "2027-01-01", until, then: "ends" }), TODAY, "2027-01", 8).committed), ["3 3 3 3 3 3 0 0", "3 3 3 3 3 3 0 0"]);
eq("a contract that is not begun counts from its first month", row(client("A", { cents: $(3000), start: "2027-03-10", until: "2027-09-09", then: "ends" }), TODAY, "2027-01", 10).committed, "0 0 3 3 3 3 3 3 0 0");
eq("a back-dated one counts what is left", row(client("A", { cents: $(3000), start: "2026-11-01", until: "2027-04-30", then: "ends" }), TODAY, "2026-11", 7).committed, "3 3 3 3 3 3 0");
eq("a one-month contract", row(client("A", { cents: $(3000), start: "2027-02-01", until: "2027-02-28", then: "ends" }), TODAY, "2027-01", 3).committed, "0 3 0");
check("only real days are days", isDay("2028-02-29") && !isDay("2027-02-29") && !isDay("2027-2-1") && !isDay("soon"));

/* ---------- 4. what contracts say about the end ---------- */
console.log("4. Renews, ends, leaves early");
const renews = client("A", { cents: $(7000), start: "2026-09-01", until: "2027-02-28", then: "renews", notice: 30 });
eq("renews for a full term: forecast until the opt-out day", row(renews, "2027-01-29", "2027-01", 9), { committed: "7 7 0 0 0 0 0 0 0", stays: "0 0 7 7 7 7 7 7 7" });
eq("  then the whole term is committed", row(renews, "2027-01-30", "2027-01", 9), { committed: "7 7 7 7 7 7 7 7 0", stays: "0 0 0 0 0 0 0 0 7" });
eq("  a contract that names its own renewal length keeps to it", row(client("A", { cents: $(7000), start: "2026-09-01", until: "2027-02-28", then: "renews", renewMonths: 3, notice: 30 }), "2027-01-30", "2027-01", 7).committed, "7 7 7 7 7 0 0");
eq("ends: the client comes out after the last month", row(client("A", { cents: $(7000), until: "2027-02-28", then: "ends", notice: 30 }), TODAY, "2027-01", 4), { committed: "7 7 0 0", stays: "0 0 0 0" });
const early = client("A", { cents: $(9000), start: "2026-10-01", until: "2027-09-30", then: "monthly", notice: 30, early: 30 });
eq("a year's contract they can leave with 30 days' notice commits no more than its notice", row(early, TODAY, "2027-01", 4), { committed: "9 0 0 0", stays: "0 9 9 9" });
eq("  the same contract with no way out is committed whole", row(client("A", { cents: $(9000), start: "2026-10-01", until: "2027-09-30", then: "monthly", notice: 30 }), TODAY, "2027-01", 10).committed, "9 9 9 9 9 9 9 9 9 0");
eq("  and Merlin knows when they next can", nextOptOut(early, TODAY), { by: "2027-01-02", from: "2027-02-01" });
eq("  committed only to the end of January", committedTo(early, TODAY), "2027-01-31");
const earlyRenewal = client("A", { cents: $(7000), start: "2026-09-01", until: "2027-02-28", then: "renews", notice: 30, early: 30 });
eq("  a renewed term they can leave early is no more locked than the first", row(earlyRenewal, "2027-01-30", "2027-01", 6), { committed: "7 7 0 0 0 0", stays: "0 0 7 7 7 7" });
const later3 = client("A", { cents: $(9000), start: "2027-01-01", until: "2027-12-31", then: "monthly", notice: 30, early: 30, earlyFrom: "2027-04-01" });
eq("leaving early only after the first three months: those three, and the month that notice covers, are committed", row(later3, "2027-01-04", "2027-01", 6), { committed: "9 9 9 9 0 0", stays: "0 0 0 0 9 9" });
eq("  the first day they can give notice is the last day to drop May", [nextOptOut(later3, "2027-01-04"), committedTo(later3, "2027-01-04")], [{ by: "2027-04-01", from: "2027-05-01" }, "2027-04-30"]);
eq("  on April 2 May is committed too, and June can still be dropped", row(later3, "2027-04-02", "2027-04", 4), { committed: "9 9 0 0", stays: "0 0 9 9" });
eq("  a renewed term keeps the same way out", row(client("A", { cents: $(7000), start: "2026-09-01", until: "2027-02-28", then: "renews", notice: 30, early: 30, earlyFrom: "2026-12-01" }), "2027-01-30", "2027-01", 6), { committed: "7 7 0 0 0 0", stays: "0 0 7 7 7 7" });
const gone = { ...client("A", { cents: $(5000), until: "2027-06-30", then: "monthly", notice: 30 }), leaving: "2027-02-28" };
eq("a client who gave notice pays to their last day and no further", row(gone, TODAY, "2027-01", 4), { committed: "5 5 0 0", stays: "0 0 0 0" });
eq("  and has nothing left to opt out of", [nextOptOut(gone, TODAY), committedTo(gone, TODAY)], [null, "2027-02-28"]);

/* ---------- 5. how they pay ---------- */
console.log("5. Hours, quarters, steps and time off");
eq("hours with no minimum are never committed", row(client("A", { kind: "hourly", cents: $(200), hours: 20, next: "2027-01-01", notice: 30 }), TODAY, "2027-01", 3), { committed: "0 0 0", stays: "4 4 4" });
eq("  a minimum is, and the rest stays forecast", row(client("A", { kind: "hourly", cents: $(200), hours: 20, minHours: 10, next: "2027-01-01", notice: 30 }), TODAY, "2027-01", 3), { committed: "2 0 0", stays: "2 4 4" });
eq("a quarter's pay counts a third in each month", row(client("A", { cents: $(30000), every: 3, next: "2027-01-01", notice: 30 }), TODAY, "2027-01", 7), { committed: "10 10 10 0 0 0 0", stays: "0 0 0 10 10 10 10" });
eq("a year paid ahead counts a twelfth, all committed", row(client("A", { cents: $(60000), every: 12, start: "2026-07-01", until: "2027-06-30", then: "renews", notice: 60 }), TODAY, "2027-01", 8), { committed: "5 5 5 5 5 5 0 0", stays: "0 0 0 0 0 0 5 5" });
eq("  $10,000 a quarter is whole dollars every month, and $10,000 every quarter", ((c) => [row(c, TODAY, "2027-01", 3).committed, clientMonths(c, TODAY, months("2027-01", 12)).reduce((n, m) => n + m.committed + m.stays, 0)])(client("A", { cents: $(10000), every: 3, next: "2027-01-01", notice: 30 })), ["3.333 3.334 3.333", $(40000)]);
eq("  an hour's price with cents: the month is whole dollars, the fewest hours too", row(client("A", { kind: "hourly", cents: 18750, hours: 25, minHours: 10, next: "2027-01-01", notice: 30 }), TODAY, "2027-01", 2), { committed: "1.875 0", stays: "2.813 4.688" });
eq("pay that steps up on the way", row(client("A", { cents: $(6000), start: "2026-12-01", until: "2027-05-31", then: "ends", steps: [{ from: "2027-03-01", cents: $(8500) }] }), TODAY, "2026-12", 7).committed, "6 6 6 8.5 8.5 8.5 0");
eq("a month agreed off is not paid", row(client("A", { cents: $(6000), until: "2027-04-30", then: "ends", off: ["2027-02"] }), TODAY, "2027-01", 4).committed, "6 0 6 6");

/* ---------- 6. more than one agreement ---------- */
console.log("6. Two agreements, and a change of terms");
eq("two agreements running side by side add up", row(client("A", { cents: $(5000), until: "2027-03-31", then: "ends" }, { cents: $(2000), until: "2027-02-28", then: "ends" }), TODAY, "2027-01", 4).committed, "7 7 5 0");
eq("a new one in place of the old never counts twice, even in the month it changes", row(client("A", { cents: $(6000), until: "2027-06-30", then: "monthly", notice: 30 }, { cents: $(9000), start: "2027-03-15", until: "2027-09-14", then: "ends", replaces: "t1" }), TODAY, "2027-01", 9).committed, "6 6 9 9 9 9 9 9 0");
eq("  while the new one is not signed, the old one stands and only what the new one adds is forecast", clientMonths(client("A", { cents: $(6000), until: "2027-06-30", then: "ends" }, { cents: $(9000), start: "2027-03-01", until: "2027-08-31", then: "ends", replaces: "t1", unsigned: true }), TODAY, months("2027-02", 2)).map((x) => [x.committed, x.unsigned]), [[$(6000), 0], [$(6000), $(3000)]]);
eq("an agreement nobody signed is all forecast", moneyView({ clients: [client("A", { cents: $(5000), start: "2027-01-01", until: "2027-03-31", then: "ends", unsigned: true })], deals: [] }, TODAY).months.slice(0, 5).map((m) => [m.committed, m.pipeline]), [[0, 0], [0, $(5000)], [0, $(5000)], [0, $(5000)], [0, 0]]);
eq("a client's project and retainer are counted apart", clientMonths(client("A", { cents: $(5000), until: "2027-03-31", then: "ends" }, { kind: "project", cents: $(9000), until: "2027-02-10" }), TODAY, months("2027-02", 1)), [{ month: "2027-02", committed: $(5000), stays: 0, unsigned: 0, once: $(9000) }]);

/* ---------- 7. proposals ---------- */
console.log("7. Proposals, and months that pass");
const D = (d: Partial<MoneyDeal>, today: string, from = "2027-02", n = 8) => {
  const m = dealMonths(deal("D", { cents: $(12000), months: 6, ...d }), today, months(from, n));
  return { start: m.start, moved: m.moved, cells: k(m.cells.map((c) => c.cents)) };
};
eq("in its own month a deal has not moved", D({}, "2027-02-28"), { start: "2027-02", moved: 0, cells: "12 12 12 12 12 12 0 0" });
eq("the month passes unsigned: it moves to this month, whole", D({}, "2027-03-01"), { start: "2027-03", moved: 1, cells: "0 12 12 12 12 12 12 0" });
eq("and again the month after", D({}, "2027-04-02").moved, 2);
eq("  a new month the member picks keeps the count", D({ start: "2027-05", moved: 2 }, "2027-04-02"), { start: "2027-05", moved: 2, cells: "0 0 0 12 12 12 12 12" });
eq("a year's silence is twelve moves, not a crash", D({}, "2028-02-10", "2028-02", 3), { start: "2028-02", moved: 12, cells: "12 12 12" });
eq("nobody said what comes after its months: nothing after them counts", D({ months: 3 }, TODAY, "2027-02", 5).cells, "12 12 12 0 0");
eq("  it ends: the same", D({ months: 3, then: "ends" }, TODAY, "2027-02", 5).cells, "12 12 12 0 0");
eq("  month to month, or it renews: it goes on", (["monthly", "renews"] as const).map((then) => D({ months: 3, then }, TODAY, "2027-02", 5).cells), ["12 12 12 12 12", "12 12 12 12 12"]);
eq("  ...and the months after are marked", dealMonths(deal("D", { cents: $(2000), months: 3, then: "monthly" }), TODAY, months("2027-02", 5)).cells.map((c) => !!c.after), [false, false, false, true, true]);
eq("  a price paid once has nothing after it", D({ once: true, months: undefined, then: "monthly" }, TODAY, "2027-02", 3).cells, "12 0 0");
{
  const v = moneyView({ clients: [], deals: [deal("Larkfield", { cents: $(2000), start: "2027-02", months: 3, then: "monthly" })] }, JAN4);
  eq("  Best case has the months agreed and the ones after them", [v.sum.pipeline, v.sum.best, v.sum.committed, v.rows[0].cells.reduce((n, c) => n + (c.after ?? 0), 0)], [$(22000), $(22000), 0, $(16000)]);
  const waits = moneyView({ clients: [client("A", { cents: $(2000), start: "2027-02-01", until: "2027-04-30", then: "monthly", unsigned: true })], deals: [] }, JAN4);
  eq("  an agreement on file that nobody signed says it the same way", waits.rows[0].cells.map((c) => (c.after ?? 0) / 100), [0, 0, 0, 0, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000]);
}
eq("a deal with no end runs on", D({ months: undefined }, TODAY, "2027-01", 4).cells, "0 12 12 12");
const renewal = moneyView({ clients: [coppervale], deals: [deal("Coppervale renewal", { cents: $(9500), start: "2027-04", months: 6, replaces: "coppervale health" })] }, JAN4);
eq("a renewal at a new price takes the place of the old one, never adds to it", k(renewal.months.map((m) => m.best)), "8.5 8.5 8.5 9.5 9.5 9.5 9.5 9.5 9.5 8.5 8.5 8.5");
const covered = moneyView({ clients: [coppervale], deals: [deal("More from Coppervale", { cents: $(9500), start: "2027-02", months: 6, replaces: "coppervale health" })] }, TODAY);
eq("  what they pay now stays where it is, and only what the proposal adds is forecast", covered.months.slice(1, 5).map((m) => [m.committed, m.renewals, m.pipeline]), [[$(8500), 0, 0], [$(8500), 0, $(1000)], [$(8500), 0, $(1000)], [0, $(8500), $(1000)]]);
eq("a proposed project is in neither total", moneyView({ clients: [], deals: [deal("P", { cents: $(20000), once: true, start: "2027-03" })] }, TODAY).months.slice(3, 5).map((m) => [m.best, m.onceMaybe]), [[0, $(20000)], [0, 0]]);

/* ---------- 8. what the page opens on ---------- */
console.log("8. The one thing it says");
const head = (i: MoneyInput, today = TODAY) => headOf(i, moneyView(i, today), today);
eq("nothing on file", head({ clients: [], deals: [] }), { k: "empty" });
eq("only a project on file is not nothing", head({ clients: [pinecrest], deals: [] }).k !== "empty", true);
eq("the biggest fall is named, not the first", head({ clients: [client("Big", { cents: $(20000), until: "2027-03-31", then: "ends" }), client("Small", { cents: $(500), until: "2027-12-31", then: "ends" }), client("Tiny", { cents: $(300), until: "2027-01-31", then: "ends" })], deals: [] }), { k: "drops", month: "2027-04", to: $(500), by: $(20000) });
eq("everyone month to month: that is said, not an alarm", head({ clients: [client("A", { cents: $(5000), next: "2027-01-01", notice: 30 }), client("B", { cents: $(4000), next: "2027-01-15", notice: 30 })], deals: [] }), { k: "none-after", month: "2027-01", rolling: true });
eq("a year locked in: steady", head({ clients: [client("A", { cents: $(5000), until: "2028-06-30", then: "ends" })], deals: [] }), { k: "steady", cents: $(5000), to: "2027-11" });
const G = (cents: number, from = "2027-01") => [{ from, cents: $(cents) }];
eq("past the goal on committed alone, until June", head({ clients: [client("A", { cents: $(9000), until: "2027-06-30", then: "ends" })], deals: [], goal: G(8000) }), { k: "at-goal", to: "2027-06", end: false });
eq("past it the whole way", head({ clients: [client("A", { cents: $(9000), until: "2028-06-30", then: "ends" })], deals: [], goal: G(8000) }), { k: "at-goal", to: "2027-11", end: true });
eq("the fewest deals that get there are named, largest first", head({ clients: [], deals: [deal("S", { cents: $(3000), start: "2027-01" }), deal("L", { cents: $(9000), start: "2027-01" }), deal("M", { cents: $(6000), start: "2027-01" })], goal: G(14000) }), { k: "goal-if", month: "2027-01", goal: $(14000), deals: ["L", "M"], stay: false, gap: null });
eq("when the clients have to stay too, it says so", head({ clients: [client("A", { cents: $(10000), next: "2027-01-01", notice: 0 })], deals: [deal("L", { cents: $(5000), start: "2027-02" })], goal: G(14000, "2027-02") }), { k: "goal-if", month: "2027-02", goal: $(14000), deals: ["L"], stay: true, gap: null });
const steps = { ...golden, goal: [{ from: "2027-01", cents: $(20000) }, { from: "2027-07", cents: $(25000) }] };
eq("a goal that steps up: the gap named is the biggest one, and says it is not that big all along", headOf(steps, moneyView(steps, JAN4), JAN4), { k: "goal-if", month: "2027-02", goal: $(20000), deals: ["Larkfield Energy"], stay: false, gap: { month: "2027-07", by: $(12500), upTo: true } });
eq("a proposal with no price is counted nowhere, and named so the page can say it", ((v) => [v.sum.pipeline, v.uncounted, v.rows.length])(moneyView({ clients: [], deals: [deal("Priced", { cents: $(1000), start: "2027-01", months: 1 }), deal("Blank", {})] }, JAN4)), [$(1000), ["blank"], 1]);
eq("a goal that steps up later", [goalFor([{ from: "2027-06", cents: 200 }, { from: "2027-01", cents: 100 }], "2027-05"), goalFor([{ from: "2027-06", cents: 200 }, { from: "2027-01", cents: 100 }], "2027-06"), goalFor([{ from: "2027-06", cents: 200 }], "2027-05"), goalFor(undefined, "2027-05")], [100, 200, null, null]);
const thirds = (goal?: number) => ({ clients: [client("A", { cents: $(20000), every: 3, start: "2027-01-01", until: "2027-12-31", then: "ends" })], deals: [], ...(goal ? { goal: [{ from: "2027-01", cents: goal }] } : {}) });
const onJan4 = (x: MoneyInput) => headOf(x, moneyView(x, JAN4), JAN4);
eq("the odd dollar of a quarter's pay is no fall in income", onJan4(thirds()), { k: "steady", cents: $(6667), to: "2027-12" });
eq("  and does not miss a goal of $20,000 a quarter", onJan4(thirds(Math.round($(20000) / 3))), { k: "at-goal", to: "2027-12", end: true });

/* ---------- 9. growth ---------- */
console.log("9. Growth from the clients they have");
eq("what a month pays, by day", ["2026-09-30", "2026-10-01", "2027-03-31"].map((d) => monthlyAt(coppervale, d)), [$(6000), $(8500), $(8500)]);
eq("a client who began this year is no growth", growthThisYear([client("A", { cents: $(5000), start: "2026-06-01", until: "2027-05-31" })], TODAY), 0);
eq("a cut counts against it", growthThisYear([client("A", { cents: $(5000), start: "2025-06-01", until: "2026-05-31", then: "ends" }, { cents: $(3000), start: "2026-06-01", until: "2027-05-31", replaces: "t1" })], TODAY), -$(2000));
eq("last year's raise is not this year's", growthThisYear([coppervale], "2027-01-05"), 0);

/* ---------- 9b. the day a month of pay starts on never changes ---------- */
console.log("9b. A term that ends inside a month, and pay by the quarter or the year");
/** Every number below was worked out by hand: a month's pay times the months that hold one. */
const cells = (c: MoneyClient, today = JAN4, n = 12) => {
  const x = clientMonths(c, today, months(today.slice(0, 7), n));
  return { year: x.reduce((a, m) => a + m.committed + m.stays, 0) / 100, committed: k(x.map((m) => m.committed)), stays: k(x.map((m) => m.stays)) };
};
const march15 = client("Coppervale Health", { cents: $(8500), start: "2026-10-01", until: "2027-03-15", then: "monthly", notice: 30 });
eq("$8,500 to March 15, then by the month: twelve payments, never thirteen", cells(march15), { year: 8500 * 12, committed: "8.5 8.5 8.5 0 0 0 0 0 0 0 0 0", stays: "0 0 0 8.5 8.5 8.5 8.5 8.5 8.5 8.5 8.5 8.5" });
eq("...March is paid for whole, and April is what they can still drop, 30 days before March 15", [committedTo(march15, JAN4), nextOptOut(march15, JAN4)], ["2027-03-31", { by: "2027-02-13", from: "2027-04-01" }]);
eq("...from then on 30 days before each month", nextOptOut(march15, "2027-02-14"), { by: "2027-04-01", from: "2027-05-01" });
eq("$12,000 from February 1 to July 15, then by the month: eleven", cells(client("Larkfield Energy", { cents: $(12000), start: "2027-02-01", until: "2027-07-15", then: "monthly", notice: 30 })).year, 12000 * 11);
eq("a contract that ends for good on March 15 pays for March, and for nothing after it", cells(client("A", { cents: $(8500), start: "2026-10-01", until: "2027-03-15", then: "ends" })).year, 8500 * 3);
const yearly = client("Dunmere Freight", { cents: $(120000), every: 12, start: "2027-01-01", until: "2027-06-30", then: "monthly", notice: 30 });
eq("$120,000 a year on a six month term: a twelfth each month, and only the term is committed", cells(yearly), { year: 120000, committed: "10 10 10 10 10 10 0 0 0 0 0 0", stays: "0 0 0 0 0 0 10 10 10 10 10 10" });
eq("...July can be dropped until May 31", [nextOptOut(yearly, JAN4), committedTo(yearly, JAN4)], [{ by: "2027-05-31", from: "2027-07-01" }, "2027-06-30"]);
const quarterly = (more: Partial<MoneyTerm>) => client("Dunmere Freight", { cents: $(30000), every: 3, notice: 30, ...more });
eq("$30,000 a quarter from November, over on June 30: nothing in July", cells(quarterly({ start: "2026-11-01", until: "2027-06-30", then: "ends" })), { year: 60000, committed: "10 10 10 10 10 10 0 0 0 0 0 0", stays: "0 0 0 0 0 0 0 0 0 0 0 0" });
eq("a last day of January 31, paid by the quarter or by the year: January alone", [quarterly({ start: "2026-10-01" }), client("Dunmere Freight", { cents: $(120000), every: 12, start: "2027-01-01", notice: 30 })].map((c) => cells({ ...c, leaving: "2027-01-31" }).year), [10000, 10000]);
eq("$30,000 a quarter from October, $36,000 from February: one month at the old price", cells(quarterly({ start: "2026-10-01", steps: [{ from: "2027-02-01", cents: $(36000) }] })), { year: 10000 + 12000 * 11, committed: "10 12 12 0 0 0 0 0 0 0 0 0", stays: "0 0 0 12 12 12 12 12 12 12 12 12" });
eq("...a new agreement from February ends the old one there, inside its quarter (February's last day to drop it was January 2)", ((c) => [cells(c).year, committedTo(c, JAN4)])(client("Dunmere Freight", { cents: $(30000), every: 3, start: "2026-10-01", notice: 30 }, { cents: $(12000), start: "2027-02-01", notice: 30, replaces: "t1" })), [10000 + 12000 * 11, "2027-02-28"]);
const hourly = (more: Partial<MoneyTerm>) => client("Harborline Data", { kind: "hourly", cents: $(200), hours: 20, notice: 30, then: "monthly", steps: [{ from: "2027-04-01", cents: $(250) }], ...more });
eq("$200 an hour locked in to March 31, $250 from April: $4,000 three times, then $5,000", cells(hourly({ start: "2026-10-01", until: "2027-03-31" })).year, 4000 * 3 + 5000 * 9);
eq("...the locked time long over, $250 from February", cells(hourly({ start: "2026-03-01", until: "2026-08-31", steps: [{ from: "2027-02-01", cents: $(250) }] })).year, 4000 + 5000 * 11);
eq("...and the hours they pay for anyway are committed at the new price", clientMonths(hourly({ start: "2026-10-01", until: "2027-06-30", minHours: 10 }), JAN4, ["2027-03", "2027-04"]).map((m) => m.committed), [$(2000), $(2500)]);
const again12 = client("Coppervale Health", { cents: $(8500), start: "2025-07-01", until: "2026-06-30", then: "renews", renewMonths: 12, notice: 30 });
eq("a contract in its renewed year is locked in to June 30, not month to month", ((h) => [h.k, h.k === "none-after" && h.month, h.k === "none-after" && h.rolling])(headOf({ clients: [again12], deals: [] }, moneyView({ clients: [again12], deals: [] }, JAN4), JAN4)), ["none-after", "2027-06", false]);

/* ---------- 10. at size, and nonsense ---------- */
console.log("10. Forty clients, and entries nobody should make");
const many: MoneyInput = {
  clients: Array.from({ length: 40 }, (_, i) => client(`C${i}`, i % 3 ? { cents: $(500 + i * 137.77), next: `2027-01-${String((i % 28) + 1).padStart(2, "0")}`, notice: [0, 14, 30, 45, 60, 90][i % 6] } : { cents: $(1000 + i * 991.13), start: "2026-05-31", until: sameDay("2026-12-31", i % 11), then: (["monthly", "renews", "ends"] as const)[i % 3], notice: 30, every: i % 9 === 0 ? 3 : 1 })),
  deals: Array.from({ length: 25 }, (_, i) => deal(`D${i}`, { cents: $(750 * (i + 1)), start: plusMonths("2026-09", i % 9), months: (i % 12) + 1 })),
  goal: G(100000),
};
const t0 = performance.now();
const big = moneyView(many, TODAY);
const took = performance.now() - t0;
check("the rows add up to the totals, to the cent", big.months.every((m, i) => big.rows.reduce((n, r) => n + r.cells[i].committed, 0) === m.committed && big.rows.reduce((n, r) => n + r.cells[i].forecast, 0) === m.renewals + m.pipeline));
check("Best case is always committed, renewals and proposals", big.months.every((m) => m.best === m.committed + m.renewals + m.pipeline));
check("every sum is a whole number of cents", big.months.every((m) => [m.committed, m.renewals, m.pipeline, m.once].every(Number.isInteger)));
check(`forty clients and twenty-five proposals take under 100 ms (${took.toFixed(1)})`, took < 100);
const odd: Partial<MoneyTerm>[] = [
  { cents: $(5000) },
  { cents: 0, until: "2027-03-31" },
  { cents: -5, until: "2027-03-31" },
  { cents: $(5000), start: "2027-05-01", until: "2027-03-31" },
  { cents: $(5000), until: "2027-03-31", notice: 4000 },
  { cents: $(5000), until: "2027-03-31", then: "renews", renewMonths: 0, notice: 30 },
  { cents: $(5000), next: "2027-01-31", notice: -10 },
  { cents: $(5000), every: 0, next: "2027-01-01" },
  { kind: "hourly", cents: $(100), hours: 0, next: "2027-01-01" },
  { kind: "project", cents: $(5000) },
  { cents: $(5000), start: "1999-01-31" },
  { cents: $(5000), until: "2999-12-31", then: "renews" },
];
const broke = odd.filter((t) => {
  try {
    const v = moneyView({ clients: [client("Odd", t)], deals: [] }, TODAY);
    nextOptOut(client("Odd", t), TODAY);
    committedTo(client("Odd", t), TODAY);
    return v.months.some((m) => ![m.committed, m.renewals, m.best].every((x) => Number.isFinite(x) && x >= 0));
  } catch (e) {
    console.log(String((e as Error).stack).split("\n").slice(0, 3).join(" | "));
    return true;
  }
});
check("no odd entry breaks the page or makes a negative month", broke.length === 0, broke);
check("a day in the wrong order counts once at most", clientMonths(client("A", { cents: $(5000), start: "2027-05-01", until: "2027-03-31", then: "ends" }), TODAY, months("2027-01", 8)).filter((x) => x.committed).length <= 1);
/** Every cycle of an agreement starts in a month of its own, whatever its days: nobody is billed twice. */
let twice = 0;
for (let d = 1; d <= 31; d++)
  for (const then of ["monthly", "renews", "ends"] as const) {
    const day = `2027-01-${String(d).padStart(2, "0")}`;
    const t: MoneyTerm = { id: "t", kind: "retainer", cents: 100, start: day, until: sameDay(day, 5), then, notice: 30 };
    const seen = cyclesOf(t, "2027-01", "2028-12").map((c) => c.months[0]);
    if (new Set(seen).size !== seen.length) twice++;
  }
eq("no month is billed twice, whatever day a contract begins or ends", twice, 0);

/* ---- "$7,500 short" on the chart: over the empty months it is about, never over a block or another word ---- */
{
  const wide = (t: string, size: number) => t.length * size * 0.56;
  /** What is wrong with where the words stand, if anything. */
  const wrong = (d: SkyShape): string | null => {
    for (const t of d.texts.filter((x) => x.ink === "hot")) {
      const box = { x0: t.x, x1: t.x + wide(t.t, t.size), y0: t.y, y1: t.y + t.size + 4 };
      const on = (b: { x0: number; x1: number; y0: number; y1: number }) => box.x0 < b.x1 - 1 && box.x1 > b.x0 + 1 && box.y0 < b.y1 - 1 && box.y1 > b.y0 + 1;
      if (d.blocks.some(on)) return `"${t.t}" is over a block`;
      if (d.texts.some((o) => o !== t && on({ x0: o.x, x1: o.x + wide(o.t, o.size), y0: o.y, y1: o.y + o.size + 4 }))) return `"${t.t}" is over other words`;
      for (let i = Math.floor(box.x0 / d.cw + 0.01); i * d.cw < box.x1 - 1; i++) if (!d.gaps.some((g) => Math.abs(g.x0 - i * d.cw) < 1)) return `"${t.t}" is over a month that reaches the goal`;
    }
    return null;
  };
  const bad: string[] = [];
  let said = 0;
  for (const [name, world] of Object.entries(WORLDS)) {
    const page = moneyPage(world());
    for (const h of [110, 150, 160, 172])
      for (let w = 250; w <= 1000; w += 6) {
        const d = skyOf(page.months, page.rows, page.today, { w, h, num: 14, measure: wide });
        said += d.texts.filter((t) => t.ink === "hot").length;
        const say = wrong(d);
        if (say) bad.push(`${name} ${w}x${h}: ${say}`);
      }
  }
  check("how much is missing stands over the empty months it is about, on every made-up chart at every width", said > 1000 && !bad.length, `${said} said, ${bad.length} wrong: ${bad.slice(0, 4).join("; ")}`);
}

/* ---------- the terms real contracts have besides a price and a length ---------- */
{
  console.log("Payment days, a share, one opt-out day, hours, a first payment, hours that can be cut");
  const from = "2027-03";
  const cells = (c: MoneyClient, today: string, n = 6) => clientMonths(c, today, months(from, n));
  const of = (key: "committed" | "stays" | "once" | "unsigned", c: MoneyClient, today: string, n = 6) => k(cells(c, today, n).map((x) => x[key]));

  const ginkgo = client("Ginkgo", { kind: "project", cents: $(12000), start: "2027-03-01", until: "2027-05-31", payments: [{ on: "2027-03-01", cents: $(4000) }, { on: "2027-04-15", cents: $(5000) }, { on: "2027-05-31", cents: $(3000) }] });
  eq("Ginkgo: a project on set dates pays in the months it is paid", of("once", ginkgo, "2027-03-01"), "4 5 3 0 0 0");
  eq("Ginkgo: none of it is in the monthly totals", [of("committed", ginkgo, "2027-03-01"), of("stays", ginkgo, "2027-03-01")], ["0 0 0 0 0 0", "0 0 0 0 0 0"]);
  eq("Ginkgo leaves on April 1: what was due by then stays, the rest is gone", of("once", { ...ginkgo, leaving: "2027-04-01" }, "2027-04-01"), "4 0 0 0 0 0");
  const half = (cents: number, more: Partial<MoneyTerm>) => client("Half", { kind: "project", cents, start: "2027-03-01", until: "2027-05-31", ...more });
  eq("half and half: at the start and at the end", of("once", half($(9001), { payments: "half" }), "2027-03-01"), "4.501 0 4.5 0 0 0");
  eq("all of it at the start", of("once", half($(9001), { payments: "start" }), "2027-03-01"), "9.001 0 0 0 0 0");
  eq("a project with no word on it is paid at the end, as before", of("once", half($(9001), {}), "2027-03-01"), "0 0 9.001 0 0 0");

  const hazel = client("Hazel", { kind: "project", cents: $(20000), start: "2027-03-01", until: "2027-04-14", payments: "start" }, { cents: $(8000), start: "2027-04-15" });
  eq("Hazel: paid in March, and the optional work after it is forecast", [of("once", hazel, "2027-03-01"), of("committed", hazel, "2027-03-01"), of("stays", hazel, "2027-03-01")], ["20 0 0 0 0 0", "0 0 0 0 0 0", "0 8 8 8 8 8"]);

  const iris = client("Iris", { cents: $(7000), start: "2027-03-01", until: "2027-08-31", then: "ends", optOut: "2027-04-18" });
  eq("Iris: on day 1 the months before the one opt-out day are committed", [of("committed", iris, "2027-03-01"), of("stays", iris, "2027-03-01")], ["7 7 0 0 0 0", "0 0 7 7 7 7"]);
  eq("Iris: on the day itself they can still go", of("committed", iris, "2027-04-18"), "7 7 0 0 0 0");
  eq("Iris: the day after, all six are committed", of("committed", iris, "2027-04-19"), "7 7 7 7 7 7");
  eq("Iris: the opt-out day is the one the contract gives", nextOptOut(iris, "2027-03-01")?.by, "2027-04-18");
  const juniper = client("Juniper", { cents: $(4000), start: "2027-03-01", until: "2027-05-31", then: "monthly", notice: 30, optOut: "2027-05-31" });
  eq("Juniper: opting out by the last day of the term keeps June open on May 2", [of("committed", juniper, "2027-05-02"), of("stays", juniper, "2027-05-02")], ["4 4 4 0 0 0", "0 0 0 4 4 4"]);
  eq("Juniper: the notice is for the months after it", of("committed", juniper, "2027-06-02"), "4 4 4 4 4 0");

  const kelp = client("Kelp", { cents: $(9000), start: "2027-03-10", until: "2027-06-23", then: "ends", first: { cents: $(3000), full: "2027-03-24" } });
  eq("Kelp: a part month and three full ones from one entry", of("committed", kelp, "2027-03-10"), "12 9 9 0 0 0");
  eq("Kelp: said twice, the part month pays for the days before the full ones", cyclesOf(kelp.terms[0], "2027-03", "2027-08").map((c) => [c.start, c.cents / 100, c.to ?? null]), [["2027-03-10", 3000, "2027-03-23"], ["2027-03-24", 9000, null], ["2027-04-24", 9000, null], ["2027-05-24", 9000, null]]);
  eq("another first payment stands in place of the first month's", of("committed", client("Kelp", { cents: $(9000), start: "2027-03-10", until: "2027-06-09", then: "ends", first: { cents: $(12000) } }), "2027-03-10"), "12 9 9 0 0 0");

  const larch = client("Larch", { cents: 0, start: "2027-03-01", share: "10% of revenue" });
  eq("Larch: a share alone with no estimate counts nothing", [of("committed", larch, "2027-03-01"), of("stays", larch, "2027-03-01")], ["0 0 0 0 0 0", "0 0 0 0 0 0"]);
  const larchAbout = client("Larch", { ...larch.terms[0], shareCents: $(2500) });
  eq("Larch: with an estimate it is forecast, and never committed", [of("committed", larchAbout, "2027-05-02"), of("stays", larchAbout, "2027-05-02")], ["0 0 0 0 0 0", "2.5 2.5 2.5 2.5 2.5 2.5"]);
  eq("Larch: a share is nothing to opt out of", nextOptOut(larchAbout, "2027-03-01"), null);
  const maple = client("Maple", { cents: $(5000), start: "2027-03-01", until: "2027-05-31", then: "monthly", notice: 30, share: "10% of revenue" });
  const mapleAbout = client("Maple", { ...maple.terms[0], shareCents: $(1200) });
  eq("Maple: the fee counts as ever", [of("committed", maple, "2027-03-01"), of("stays", maple, "2027-03-01")], ["5 5 5 0 0 0", "0 0 0 5 5 5"]);
  eq("Maple: the share is forecast on top once it has an estimate", [of("committed", mapleAbout, "2027-03-01"), of("stays", mapleAbout, "2027-03-01")], ["5 5 5 0 0 0", "1.2 1.2 1.2 6.2 6.2 6.2"]);
  eq("Maple: committed to the same day either way", committedTo(mapleAbout, "2027-03-01"), committedTo(maple, "2027-03-01"));

  const nettle = client("Nettle", { kind: "hourly", cents: $(150), start: "2027-03-01" });
  eq("Nettle: hours not known count nothing", [of("committed", nettle, "2027-03-01"), of("stays", nettle, "2027-03-01")], ["0 0 0 0 0 0", "0 0 0 0 0 0"]);
  eq("ten hours a week are 43.33 a month", of("stays", client("Nettle", { ...nettle.terms[0], hours: 10, hoursPer: "week" }), "2027-02-20"), "6.5 6.5 6.5 6.5 6.5 6.5");
  eq("hours for the whole job are spread over it, to the dollar", of("stays", client("Nettle", { ...nettle.terms[0], hours: 40, hoursPer: "job", until: "2027-05-31" }), "2027-02-20"), "2 2 2 0 0 0");
  eq("hours for the whole job, committed over its months", cells(client("Nettle", { ...nettle.terms[0], hours: 40, minHours: 40, hoursPer: "job", until: "2027-05-31" }), "2027-02-20").map((x) => x.committed / 100), [2000, 2000, 2000, 0, 0, 0]);
  eq("a block of hours with no end counts once", of("stays", client("Nettle", { ...nettle.terms[0], hours: 10, hoursPer: "job" }), "2027-02-20"), "1.5 0 0 0 0 0");

  const cut = client("Oakline", { cents: $(10000), start: "2027-03-14", until: "2027-06-13", then: "monthly", notice: 30, cut: 30 });
  eq("hours the client may cut on 30 days' notice: only what they can no longer cut is committed", [of("committed", cut, "2027-03-14"), of("stays", cut, "2027-03-14")], ["10 0 0 0 0 0", "0 10 10 10 10 10"]);
  eq("the day after they could cut April, April is committed", of("committed", cut, "2027-03-16"), "10 10 0 0 0 0");
  check("a month whose hours can be cut is not one they can opt out of", cells(cut, "2027-03-14").slice(1, 3).every((x) => x.cut && !x.optOut), cells(cut, "2027-03-14").slice(0, 4));
}

console.log(`\n${failed ? "FAILED" : "ok"} money: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
