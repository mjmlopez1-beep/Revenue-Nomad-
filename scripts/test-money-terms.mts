/**
 * The terms real contracts have besides a price and a length, typed the way a form or an app sends them (lib/moneyBook.ts) and
 * counted month by month on the page (lib/moneyPage.ts): when a project is paid, a share alone or on top, one opt-out day, hours
 * not known, another first payment, hours that can be cut, and a line to remember.
 *
 *   npx tsx scripts/test-money-terms.mts
 *
 * Every company is made up. Nothing here reads a clock: each check says what day it is.
 */
import { applyMoney } from "../lib/moneyBook";
import { moneyPage } from "../lib/moneyPage";
import { renewalPlan } from "../lib/moneyPlan";
import type { ClientView, MoneyOp, MoneyPage, MoneySource, TermInput } from "../lib/moneyTypes";

let passed = 0;
let failed = 0;
const flat = (v: unknown) => JSON.stringify(v);
function check(name: string, ok: unknown, detail?: unknown) {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}${detail === undefined ? "" : `: ${typeof detail === "string" ? detail : flat(detail)}`}`);
  }
}
const eq = (name: string, got: unknown, want: unknown) => check(name, flat(got) === flat(want), `got ${flat(got)}, want ${flat(want)}`);

const START = "2027-03-01";
const empty = (today = START): MoneySource => ({ today, clients: [], deals: [], goal: [], suggestions: [], later: {}, real: {}, drafts: [] });
let n = 0;
const at = (today: string) => `${today}T15:00:00.000Z`;
const tap = (s: MoneySource, op: MoneyOp) => applyMoney(s, op, { id: `x${++n}`, at: at(s.today) });
/** One client from what was typed. */
const add = (name: string, term: TermInput, s = empty()): MoneySource => {
  const r = tap(s, { op: "addClient", name, term });
  if (!r.ok) throw new Error(`${name}: ${r.say}`);
  return r.source;
};
const no = (term: TermInput, s = empty()) => ((r) => (r.ok ? "saved" : `${r.field}: ${r.say}`))(tap(s, { op: "addClient", name: "Oakline Foods", term }));
const on = (s: MoneySource, today: string): MoneySource => ({ ...s, today });
/** The page's months from its own first one: committed, forecast and one-time dollars. */
const read = (s: MoneySource, months = 6) => {
  const p = moneyPage(s);
  const k = (key: "committed" | "renewals" | "once") => p.months.slice(0, months).map((m) => m[key] / 100).join(" ");
  return { committed: k("committed"), forecast: k("renewals"), once: k("once") };
};
const one = (s: MoneySource): ClientView => ((p: MoneyPage) => p.clients[0] ?? p.past[0])(moneyPage(s));
const facts = (s: MoneySource) => Object.fromEntries(one(s).facts.map((f) => [f.label, f.value]));

/* ---------- 1. when a project is paid ---------- */
{
  const base: TermInput = { kind: "project", amount: "$12,000", start: START, until: "2027-05-31" };
  const ginkgo = add("Ginkgo Foods", { ...base, payments: [{ on: "2027-03-01", amount: "$4,000" }, { on: "2027-04-15", amount: "5k" }, { on: "2027-05-31" }] });
  eq("Ginkgo: three payments, each in its own month, the last one left blank being the rest", read(ginkgo).once, "4000 5000 3000 0 0 0");
  eq("Ginkgo: the page says when the next one comes", facts(on(ginkgo, "2027-03-02"))["Next payment"], "$5,000 on April 15");
  eq("at the start", read(add("Oakline Foods", { ...base, payments: "start" })).once, "12000 0 0 0 0 0");
  eq("half and half", read(add("Oakline Foods", { ...base, payments: "half" })).once, "6000 0 6000 0 0 0");
  eq("at the end, said or not, is the agreement as it always was", [add("Oakline Foods", { ...base, payments: "end" }).clients[0].terms[0].payments, read(add("Oakline Foods", base)).once], [undefined, "0 0 12000 0 0 0"]);
  eq("payments that don't add up are said", no({ ...base, payments: [{ on: START, amount: 4000 }, { on: "2027-04-15", amount: 5000 }] }), "payments: The payments add up to $9,000, and the project is $12,000.");
  eq("two left blank are asked for", no({ ...base, payments: [{ on: START }, { on: "2027-04-15" }] }), "payments: Type how much each payment is.");
  eq("a payment needs its day", no({ ...base, payments: [{ on: "", amount: 12000 }] }), "payments: Pick a day for each payment.");
  eq("paid at the start needs the start", no({ ...base, start: undefined, payments: "start" }), "start: Pick the day work starts.");
  const late = add("Oakline Foods", { ...base, payments: [{ on: START, amount: 6000 }, { on: "2027-06-30", amount: 6000 }] });
  eq("a payment after the last day of work still comes", [read(late).once, one(on(late, "2027-06-10")).over], ["6000 0 0 6000 0 0", false]);
  const id = ginkgo.clients[0].terms[0].id;
  const back = tap(ginkgo, { op: "setTerm", client: ginkgo.clients[0].id, term: id, set: one(ginkgo).terms[0].value });
  eq("what the form opens with saves as it was", back.ok && back.source.clients[0].terms, [{ ...ginkgo.clients[0].terms[0], want: "retainer" }]);
}
/* ---------- 2. a share, on top or alone ---------- */
{
  const larch = add("Larch Studio", { kind: "retainer", amount: 0, share: "10% of revenue", start: START });
  eq("Larch: a share alone saves, and counts nothing yet", read(larch), { committed: "0 0 0 0 0 0", forecast: "0 0 0 0 0 0", once: "0 0 0 0 0 0" });
  const v = one(larch);
  eq("Larch: the page says what they pay in the member's own words", [v.type, v.pays, v.amount, v.sub, v.optOut, v.committedTo], ["Commission", "10% of revenue", "10% of revenue", "10% of revenue, month to month", null, null]);
  const about = tap(larch, { op: "setTerm", client: larch.clients[0].id, term: larch.clients[0].terms[0].id, set: { shareAbout: "$2,500" } });
  eq("Larch: with about how much, it is forecast and never committed", about.ok && read(about.source), { committed: "0 0 0 0 0 0", forecast: "2500 2500 2500 2500 2500 2500", once: "0 0 0 0 0 0" });
  check("Larch: no sentence says $0", !/\$0\b/.test(flat({ ...moneyPage(larch), source: null, now: null, tiles: null, goal: null, months: null })), flat({ ...moneyPage(larch), source: null, now: null, tiles: null, goal: null, months: null }).match(/.{80}\$0\b.{40}/g));
  eq("nothing at all is asked for", no({ kind: "retainer", amount: 0 }), "amount: Type what Oakline Foods pays you, like $8,500.");
  eq("a share taken off a fee of nothing is asked for", ((r) => (r.ok ? "saved" : r.say))(tap(larch, { op: "setTerm", client: larch.clients[0].id, term: larch.clients[0].terms[0].id, set: { share: null } })), "Type what they pay, like 10% of revenue.");
  const plan = renewalPlan(larch, { op: "renewalPlan", client: larch.clients[0].id, choice: "same" });
  check("Larch: the renewal helper offers a retainer to price", plan.ok && plan.plan.choices.length === 1, plan);

  const fee: TermInput = { kind: "retainer", amount: 5000, start: START, months: 3, then: "monthly", notice: 30 };
  const maple = add("Maple Works", { ...fee, share: "10% of revenue" });
  eq("Maple: the fee counts as it does without the share", read(maple), read(add("Maple Works", fee)));
  const mapleAbout = add("Maple Works", { ...fee, share: "10% of revenue", shareAbout: 1200 });
  eq("Maple: with about how much, that is on top in the forecast alone", read(mapleAbout), { committed: "5000 5000 5000 0 0 0", forecast: "1200 1200 1200 6200 6200 6200", once: "0 0 0 0 0 0" });
  eq("Maple: said on the client", facts(mapleAbout)["On top"], "10% of revenue, about $1,200 a month");
  eq("an estimate needs what it is of", no({ ...fee, shareAbout: 1200 }), "share: Type what they pay on top first.");
}
/* ---------- 3. one opt-out day ---------- */
{
  const iris = add("Iris Health", { kind: "retainer", amount: 7000, start: START, months: 6, then: "ends", optOut: "2027-04-18" });
  eq("Iris: on day 1 the months before the opt-out day are committed", read(iris).committed, "7000 7000 0 0 0 0");
  eq("Iris: from the day after, all six are", read(on(iris, "2027-04-19"), 5).committed, "7000 7000 7000 7000 7000");
  eq("Iris: the page says the day", facts(iris)["Last day to opt out"], "April 18");
  const juniper = add("Juniper Field", { kind: "retainer", amount: 4000, start: START, months: 3, then: "monthly", notice: 30, optOut: "May 31" });
  eq("Juniper: on May 2 June is not committed", read(on(juniper, "2027-05-02"), 3), { committed: "4000 0 0", forecast: "0 4000 4000", once: "0 0 0" });
  eq("a day after the term is refused", no({ kind: "retainer", amount: 1, start: START, months: 3, optOut: "2027-07-01" }), "optOut: Pick an opt-out day on or before May 31.");
  const both = tap(iris, { op: "setTerm", client: iris.clients[0].id, term: iris.clients[0].terms[0].id, set: { early: 30 } });
  eq("a way out with notice takes the place of the one day", both.ok && [both.source.clients[0].terms[0].early, both.source.clients[0].terms[0].optOut], [30, undefined]);
  const open = tap(iris, { op: "setTerm", client: iris.clients[0].id, term: iris.clients[0].terms[0].id, set: { until: null } });
  eq("month to month has no opt-out day of its own", open.ok && open.source.clients[0].terms[0].optOut, undefined);
}
/* ---------- 4. hours ---------- */
{
  const nettle = add("Nettle Bio", { kind: "hourly", amount: 150, hours: "unsure", start: START });
  eq("Nettle: hours not known save, and count nothing", read(nettle), { committed: "0 0 0 0 0 0", forecast: "0 0 0 0 0 0", once: "0 0 0 0 0 0" });
  eq("Nettle: said so", [one(nettle).sub, facts(nettle)["Usual hours"], one(nettle).optOut], ["$150 an hour, hours not known yet, month to month", "Not known yet", null]);
  const set = (t: TermInput) => tap(nettle, { op: "setTerm", client: nettle.clients[0].id, term: nettle.clients[0].terms[0].id, set: t });
  const filled = set({ hours: 20 });
  eq("Nettle: filled in later, they count", filled.ok && [read(filled.source).forecast, filled.source.clients[0].terms[0].unsure], ["3000 3000 3000 3000 3000 3000", ["notice"]]);
  const most = add("Nettle Bio", { kind: "hourly", amount: 150, hours: 40, hoursAre: "most", start: START });
  eq("at most: forecast up to there, and said as the most", [read(most).forecast, one(most).sub, facts(most)["Most hours"]], ["6000 6000 6000 6000 6000 6000", "$150 an hour, up to 40 hours a month, month to month", "40 a month"]);
  const week = add("Nettle Bio", { kind: "hourly", amount: 150, hours: 10, hoursPer: "week", start: START });
  eq("ten hours a week", [read(week, 2).forecast, one(week).sub], ["6500 6500", "$150 an hour, about 10 hours a week, month to month"]);
  eq("typed with its own time, it says itself what it is for", read(add("Nettle Bio", { kind: "hourly", amount: 150, hours: "10 a week", hoursPer: "week", start: START }), 2).forecast, "6500 6500");
  const job = add("Nettle Bio", { kind: "hourly", amount: 150, hours: 40, hoursPer: "job", hoursAre: "most", start: START, until: "2027-04-30" });
  eq("hours for the whole job are shared over its months, and then it is over", [read(job).forecast, one(job).terms[0].rows.find((r) => r.field === "hours")], ["3000 3000 0 0 0 0", { field: "hours", label: "Hours", value: "up to 40 hours in all" }]);
  eq("no more hours than a week has", no({ kind: "hourly", amount: 150, hours: 200, hoursPer: "week" }), "hours: Type 168 hours or fewer: a week has no more.");
  eq("hours left out are asked for, as ever", no({ kind: "hourly", amount: 150 }), "hours: Type the hours in a usual month, like 25.");
}
/* ---------- 5. another first payment ---------- */
{
  const kelp = add("Kelp Marine", { kind: "retainer", amount: 9000, start: "2027-03-10", first: { amount: 3000, full: "2027-03-24" }, months: 3, then: "ends" });
  eq("Kelp: one entry is a part month and three full ones", [read(kelp).committed, kelp.clients[0].terms[0].until], ["12000 9000 9000 0 0 0", "2027-06-23"]);
  eq("Kelp: said on the client", facts(kelp)["First payment"], "$3,000, then full months from March 24");
  eq("a first payment of another size", read(add("Kelp Marine", { kind: "retainer", amount: 9000, start: START, first: { amount: 12000 }, months: 3, then: "ends" })).committed, "12000 9000 9000 0 0 0");
  eq("full months start after the first day", no({ kind: "retainer", amount: 9000, start: START, first: { amount: 1, full: START } }), "first: Pick a day after March 1, the first day of work.");
}
/* ---------- 6. hours that can be cut, and a line to remember ---------- */
{
  const s = add("Oakline Foods", { kind: "retainer", amount: 10000, start: START, months: 3, then: "monthly", notice: 30, cut: "30 days", note: "Up to 15% more without asking" });
  eq("what they can still cut is forecast", read(s), { committed: "10000 0 0 0 0 0", forecast: "0 10000 10000 10000 10000 10000", once: "0 0 0 0 0 0" });
  const p = moneyPage(s);
  eq("the month says until when, and not that they can opt out", p.rows[0].cells[1].optOut, "Can cut hours until Mar 2");
  eq("the client says both", [facts(s)["Can cut the hours"], facts(s)["To remember"]], ["With 30 days' notice", "Up to 15% more without asking"]);
  eq("a long note is refused in words", no({ kind: "retainer", amount: 1, note: "x".repeat(201) }), "note: Type it in 200 letters or fewer.");
  const plain = add("Oakline Foods", { kind: "retainer", amount: 10000, start: START, months: 3, then: "monthly", notice: 30 });
  const noted = add("Oakline Foods", { kind: "retainer", amount: 10000, start: START, months: 3, then: "monthly", notice: 30, note: "Net 45" });
  eq("a note changes no month", read(noted), read(plain));
  eq("a plain agreement is kept with nothing new on it", Object.keys(plain.clients[0].terms[0]).sort(), ["cents", "id", "kind", "notice", "start", "then", "until"]);
  // They renewed: what was agreed for good goes on, what was for once does not.
  const r = tap(on(s, "2027-05-20"), { op: "renewed", client: s.clients[0].id, months: 6 });
  const t = r.ok ? r.source.clients[0].terms[1] : undefined;
  eq("a renewal keeps the right to cut and the note", [t?.cut, t?.note], [30, "Up to 15% more without asking"]);
}

console.log(`\n${failed ? "FAILED" : "ok"} money-terms: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
