/**
 * What a member types into Money, read as it was meant (lib/moneyTyped.ts, lib/moneyBook.ts), with no server and no browser:
 * amounts, hours, notice, terms, days and names in every plain way; what is not understood is asked, never dropped; and no text,
 * however long or odd, takes long or breaks anything. Every expected answer is written by hand. Made-up names only.
 *
 *   npx tsx scripts/test-money-typed.mts      exits 1 on any failure
 */
import * as M from "../lib/moneyTyped";
import { applyMoney } from "../lib/moneyBook";
import { moneyPage } from "../lib/moneyPage";
import type { MoneyOp, MoneySource } from "../lib/moneyTypes";
let bad = 0, n = 0;
const eq = (what: string, got: unknown, want: unknown) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log("BAD", what, JSON.stringify(got), "want", JSON.stringify(want)); } };
const month = (s: unknown) => { const r = M.centsOf(s); return typeof r === "string" ? r : ((c) => (c === null ? "ask" : c / 100))(M.forMonths(r, 1)); };
const A: [unknown, unknown][] = [
  ["$8,500", 8500], ["8.5k", 8500], [8500, 8500], ["8,500.50", 8500.5], ["8.500,50", 8500.5], ["9,5", "comma"], ["$9,50 a month", "comma"], ["9,00", "comma"], ["9,0000", "comma"], ["1,234,5", "comma"], ["9,5k", 9500], ["9,5 k a month", 9500], ["9.500", 9500], ["9,500", 9500], ["9.5", 9.5], ["9k pcm", 9000], ["9k p.m.", 9000], ["9000/m", 9000], ["8 500", 8500], ["8.500k", 8500], [".5k", 500], ["$.75", 0.75], ["85 hundred", 8500], ["8 and a half k", 8500], ["5 thousand", 5000], ["10 grand", 10000],
  ["$120,000 per yr", 10000], ["$120,000 a yr", 10000], ["$120,000 p.a.", 10000], ["$120,000 pa", 10000], ["$120,000 every year", 10000], ["$120,000 annualized", 10000], ["$120,000 ARR", 10000], ["$120,000/annum", 10000], ["$120,000 per annum", 10000], ["$120,000 yr", 10000], ["$120,000 for the year", 10000], ["$120k/yr", 10000], ["$120,000 a year", 10000], ["yearly $120,000", 10000], ["annual fee $120,000", 10000], ["120000y", 10000], ["$120,000 a year, paid monthly", 10000], ["$120,000 for 1 year", 10000],
  ["$25,500 every quarter", 8500], ["$25,500 per qtr", 8500], ["$25,500/qtr", 8500], ["$25,500 a quarter", 8500], ["quarterly $25,500", 8500], ["$25,500 every 3 months", 8500], ["$25,500 every three months", 8500], ["$51,000 every 6 months", 8500], ["$51,000 half-yearly", 8500], ["$51,000 twice a year", 8500], ["$51,000 semi-annually", 8500],
  ["$2,000 every week", 8666.67], ["$2,000 per wk", 8666.67], ["$2,000 a wk", 8666.67], ["$2,000 a week", 8666.67], ["$2,000/w", 8666.67], ["2k weekly", 8666.67], ["$2,000 pw", 8666.67],
  ["$2,000 every two weeks", 4333.33], ["$2,000 every other week", 4333.33], ["$2,000 biweekly", 4333.33], ["$2,000 bi-weekly", 4333.33], ["$2,000 bi weekly", 4333.33], ["$2,000 fortnightly", 4333.33], ["$2,000 a fortnight", 4333.33], ["$2,000 every 2 weeks", 4333.33], ["$2,000 every 14 days", 4333.33], ["$2,000/2 weeks", 4333.33],
  ["$4,000 twice a month", 8000], ["$4,000 semi-monthly", 8000], ["$4,000 semimonthly", 8000], ["$4,000 2x a month", 8000], ["$4,000 twice monthly", 8000], ["$4,000 two times a month", 8000], ["$8,500 once a month", 8500],
  ["$8,500 a month", 8500], ["$8,500/mo", 8500], ["$8,500 pm", 8500], ["$8,500 p.m.", 8500], ["8500pcm", 8500], ["$8,500 each month", 8500], ["monthly retainer of $8,500", 8500], ["$8,500 MRR", 8500], ["$8,500 a month, billed quarterly", 8500], ["$8,500/mo.", 8500], ["$8,500 (monthly)", 8500], ["$17,000 every other month", 8500], ["$8,500 every 30 days", 8500],
  ["$250 per hr", "ask"], ["$250/hr", "ask"], ["$250 an hour", "ask"], ["hourly $250", "ask"], ["250hr", "ask"], ["$2,000 a day", "ask"], ["$1,200 day rate", "ask"], ["daily 1200", "ask"], ["$500 a session", "ask"], ["$500 per session", "ask"], ["$500/call", "ask"], ["$4,000 per sprint", "ask"], ["$5k a post", "ask"], ["$4,000 bimonthly", "ask"], ["$4,000 every other day", "ask"], ["one-time $15,000", "ask"], ["$51,000 total", "ask"], ["$15,000 per project", "ask"],
  ["10g", "none"], ["8kish", "none"], ["", "none"], ["about nine thousand", "none"], ["-8500", "none"], ["(8,500)", "none"], ["10%", "none"], ["free", "none"],
  ["about 9k", 9000], ["~$9,000", 9000], ["$8,500 + expenses", 8500], ["$8,500 plus travel", 8500], ["$8,500 w/ travel", 8500], ["$8,500.", 8500], ["approx.500", 500], ["8500usd", 8500], ["US$8,500", 8500], ["USD 8,500", 8500], ["8500 dollars", 8500], ["0", 0], ["$8,500 retainer", 8500], ["＄８,５００", 8500],
  ["8000-9000", "many"], ["8,500/9,000", "many"], ["$8,500 for 6 months", "many"], ["2 x 4000", "many"], ["$8,500 a month for 6 months", "many"],
  ...["S$8,500", "HK$8,500", "R$8,500", "MX$8,500", "8,500 MXN", "8,500 pesos", "8,500 kr", "8500kr", "8,500 zl", "8,500 zł", "AED 8,500", "ZAR 8,500", "R8,500", "8,500 shekels", "₪8,500", "8,500 won", "₩8,500", "8,500 RMB", "€8,500", "£8,500", "8,500 euros", "CAD 8,500", "A$8,500", "C$8,500", "CHF 8,500", "8,500 rupees", "¥8,500", "8,500 yen", "8,500 Canadian dollars", "50¢"].map((s) => [s, "currency"] as [string, string]),
  ["$200,000,000", "much"], ["99999999999", "much"], [-5, "none"], [Infinity, "none"], [{ toString: 1 }, "none"], [null, "none"], [[8500], "none"], [true, "none"],
];
for (const [s, w] of A) eq(JSON.stringify(s) ?? String(s), month(s), w);
const P = (raw: unknown, kind: "retainer" | "project" | "hourly", every = 1) => { const r = M.priceIn(raw, { kind, every, name: "Norwood Dental" }); return typeof r === "string" ? r : [r.cents / 100, r.turned]; };
eq("p1", P("one-time $15,000", "project"), [15000, false]);
eq("p2", P("$15,000 per project", "project"), [15000, false]);
eq("p3", P("$15,000 a month", "project"), "Type what the whole project pays, like $15,000.");
eq("p4", P("$250 per hr", "hourly"), [250, false]);
eq("p5", P("$2,000 a day", "hourly"), "Type what an hour costs, like $250.");
eq("9,5 says what to type", [P("9,5", "retainer"), P("9,5", "hourly"), P("9,5", "project")], Array(3).fill("Type the amount in full, like $9,500."));
eq("p6", P("$2,000 a day", "retainer"), "Type what Norwood Dental pays a month, like $8,500.");
eq("p7", P("$2,000 a day", "retainer", 3), "Type what Norwood Dental pays a quarter, like $25,500.");
eq("p8", P("$102,000 per yr", "retainer", 3), [25500, true]);
eq("p9", P("$25,500 per qtr", "retainer", 12), [102000, true]);
eq("p10", P("$25,500 per qtr", "retainer", 3), [25500, false]);
eq("p11", P("$8,500 a month", "retainer"), [8500, false]);
for (const [s, w] of [["25", 25], ["25 hours a month", 25], ["10 hours a week", 43.33], ["10 per wk", 43.33], ["10h/w", 43.33], ["10/wk", 43.33], ["10 hrs/wk", 43.33], ["ten hours a week", 43.33], ["5 hours every other week", 10.83], ["40 hours per quarter", 13.33], ["300 a year", 25], ["2 hours a day", null], ["1 day a week", null], ["20-25", null], ["10 per sprint", null], ["none", 0], ["0", 0], [12.5, 12.5], ["12.5h", 12.5], ["about 25", 25], ["", null], [{ toString: 1 }, null], ["-5", null], ["10 weekly", 43.33], ["25 hrs", 25], ["25/month", 25], ["25 usual hours", 25]] as [unknown, unknown][]) eq(`hours ${JSON.stringify(s)}`, M.hoursIn(s), w);
for (const [s, w] of [["30", 30], ["30 days", 30], ["2 weeks", 14], ["2 wks", 14], ["2weeks", 14], ["1 mo", 30], ["3 mos", 90], ["3months", 90], ["1yr", 365], ["a month", 30], ["one month's notice", 30], ["two weeks", 14], ["90d", 90], ["30-day", 30], ["none", 0], ["no notice", 0], ["10 business days", 14], ["30 calendar days", 30], ["48 hours", 2], ["48h", 2], ["a fortnight", 14], ["30 days' notice", 30], ["30 notice", 30], ["30 or so", 30], ["30 sprints", null], ["month to month", null], ["", null], ["30-60 days", null], ["half a month", 15], [30, 30], ["1 quarter", 90], ["-3", null], ["end of month", null], ["thirty", null]] as [unknown, unknown][]) eq(`days ${JSON.stringify(s)}`, M.daysIn(s), w);
for (const [s, w] of [["6", 6], ["6 months", 6], ["6mo", 6], ["6 mos", 6], ["1 year", 12], ["1yr", 12], ["1 yr", 12], ["2yrs", 24], ["2years", 24], ["a year", 12], ["one year", 12], ["half a year", 6], ["half year", 6], ["a year and a half", 18], ["1.5 years", 18], ["2 and a half years", 30], ["18 months", 18], ["12-month", 12], ["2 quarters", 6], ["26 weeks", 6], ["90 days", 3], ["6-12 months", null], ["0", null], ["48 hours", null], ["ongoing", null], [6, 6], ["six", null], ["six months", 6], ["1 year 6 months", null]] as [unknown, unknown][]) eq(`months ${JSON.stringify(s)}`, M.monthsIn(s), w);
const T = "2026-12-25";
for (const [s, end, w] of [["2027-03-31", false, "2027-03-31"], ["2027/3/31", false, "2027-03-31"], ["2027-03-31T10:00:00Z", false, "2027-03-31"], ["3/31/2027", false, "2027-03-31"], ["3/31/27", false, "2027-03-31"], ["31/3/27", false, "2027-03-31"], ["31.3.2027", false, "2027-03-31"], ["31-Mar-2027", false, "2027-03-31"], ["31-Mar-27", false, "2027-03-31"], ["March 31, 2027", false, "2027-03-31"], ["March 31st, 2027", false, "2027-03-31"], ["31 March 2027", false, "2027-03-31"], ["Wednesday, March 31, 2027", false, "2027-03-31"], ["Wed Mar 31 2027", false, "2027-03-31"], ["the 31st of March 2027", false, "2027-03-31"], ["Mar 31 27", false, "2027-03-31"], ["2027 March 31", false, "2027-03-31"], ["March 31", false, "2027-03-31"], ["31 Mar", false, "2027-03-31"], ["3/31", false, "2027-03-31"], ["March 31", true, "2027-03-31"], ["October 1", false, "2026-10-01"], ["October 1", true, "2027-10-01"], ["June 1", false, "2027-06-01"], ["December 25", true, "2026-12-25"], ["December 24", true, "2027-12-24"], ["3/2027", false, "2027-03-01"], ["3/2027", true, "2027-03-31"], ["March 2027", true, "2027-03-31"], ["March '27", false, "2027-03-01"], ["March", false, "2027-03-01"], ["March", true, "2027-03-31"], ["end of March", false, "2027-03-31"], ["the end of March 2027", false, "2027-03-31"], ["Sept 2027", false, "2027-09-01"], ["today", false, T], ["Today", true, T], ["tomorrow", false, "2026-12-26"], ["yesterday", false, "2026-12-24"], ["next month", false, "2027-01-01"], ["end of the month", false, "2026-12-31"], ["end of the year", false, "2026-12-31"], ["February 29", false, "2028-02-29"], ["Feb 30, 2027", false, null], ["31/31/27", false, null], ["13/13/2027", false, null], ["", false, null], ["soon", false, null], ["marketing", false, null], ["15", false, null], ["3.5", false, null], ["1/2/3/4", false, null], ["Friday", false, null], [{ toString: 1 }, false, null], [20270331, false, null], ["by March 31", true, "2027-03-31"], ["March 31 or April", false, null], ["9999-01-01", false, null]] as [unknown, boolean, unknown][]) eq(`day ${JSON.stringify(s)} ${end}`, M.dayIn(s, end, T), w);
eq("no today", M.dayIn("March 31"), null);
eq("no today, year", M.dayIn("March 31, 2027"), "2027-03-31");
eq("signed", M.dayIn("March 31", false, T, "last"), "2026-03-31");
eq("left", M.dayIn("November 30", true, T, "near"), "2026-11-30");
eq("leaving", M.dayIn("February 13", true, T, "near"), "2027-02-13");
for (const [s, w] of [["norwooddental.com", "norwooddental.com"], ["https://www.NorwoodDental.com/about", "norwooddental.com"], ["norwoodclinic.co.uk", "norwoodclinic.co.uk"], ["J.Harrow", null], ["St.Marks", null], ["Dr.Harrow", null], ["Mr.Bell", null], ["J.Page", null], ["J.Wu", null], ["J.R.Wu", null], ["Dr.No", null], ["x.com", "x.com"], ["harborline.io", "harborline.io"], ["birchwell.software", "birchwell.software"], ["alderbrook.de", "alderbrook.de"], ["www.j.page", "j.page"], ["norwooddental.com.", "norwooddental.com"], ["Norwood Dental", null], ["Norwood", null]] as [string, string | null][]) eq(`site ${s}`, M.siteIn(s), w);
for (const [s, w] of [["norwood-clinic.co.uk", "Norwood Clinic"], ["larkbridge.com.au", "Larkbridge"], ["norwooddental.com", "Norwooddental"], ["app.harborline.io", "Harborline"], ["co.uk", "Co"]] as [string, string][]) eq(`name ${s}`, M.nameOfSite(s), w);

/* ---------- the same through a tap: names, odd shapes, and what is said back ---------- */
const none = { today: "2027-01-04", clients: [], deals: [], goal: [], suggestions: [], later: {}, drafts: [] } as unknown as MoneySource;
let taps = 0;
const tap = (op: object, s = none) => applyMoney(s, op as MoneyOp, { id: `t${++taps}`, at: "2027-01-04T12:00:00.000Z" });
const added = (name: unknown) => ((r) => (r.ok ? r.source.clients[0].name : r.say))(tap({ op: "addClient", name }));
const NAME = "Type the client's name or website.";
for (const [name, want] of [["norwoodclinic.co.uk", "Norwoodclinic"], ["www.norwood.com.au", "Norwood"], ["J.Harrow", "J.Harrow"], ["Nor\u202Ewood\u200B Dental", "Norwood Dental"], [{}, NAME], [{ toString: 1 }, NAME], [["x"], NAME], [null, NAME], [",".repeat(80000) + "x", NAME], ["\u0301".repeat(80000) + "x", NAME]] as [unknown, string][]) eq(`a client typed as ${JSON.stringify(name)?.slice(0, 40)}`, added(name), want);
const paid = (term: object) => tap({ op: "addClient", name: "Kestrel Bio", term }).say;
eq("a yearly amount is said back by the month", paid({ amount: "$120,000 per yr" }), "Kestrel Bio is on your list at $10,000 a month.");
eq("a day rate is asked again, by the month", paid({ amount: "$2,000 a day" }), "Type what Kestrel Bio pays a month, like $8,500.");
eq("...and by the hour", paid({ kind: "hourly", amount: "$2,000 a day", hours: 10 }), "Type what an hour costs, like $250.");
for (const amount of [{ toString: 1 }, {}, [1]]) eq(`an amount of ${JSON.stringify(amount)}`, paid({ amount }), "Type what you earn from Kestrel Bio, like $8,500.");

{
  const r = tap({ op: "addClient", name: "Kestrel Bio", term: { amount: 4000, start: "2026-07-01", until: "2027-12-31", early: "unsure" } });
  const c = r.ok ? moneyPage(r.source).clients[0] : null;
  eq("Not sure whether they can leave early: their page says Not sure, never yes", c?.terms[0].rows.find((x) => /early/i.test(x.label))?.value, "Not sure");
}

/* ---------- 1,000 agreements in all ---------- */
const full = { ...none, clients: Array.from({ length: 25 }, (_, i) => ({ id: `c${i}`, name: `Quillmere ${i} Labs`, from: "typed", at: "2026-06-01T00:00:00.000Z", terms: Array.from({ length: i ? 40 : 39 }, (_, j) => ({ id: `t${i}_${j}`, kind: "retainer", cents: 1000 + j, start: "2026-05-01", notice: 30 })) })) } as unknown as MoneySource;
const last = tap({ op: "addTerm", client: "c0", set: { amount: 77 }, extra: true }, full);
const over = last.ok ? tap({ op: "addClient", name: "Kestrel Bio", term: { amount: 5 } }, last.source) : last;
eq("the thousandth agreement is taken, one more is refused in words", [last.ok, over.ok, over.say], [true, false, "Merlin keeps up to 1,000 agreements. Remove one to add another."]);

/* ---------- long texts ---------- */
const slow: unknown[] = [];
for (const s of [",".repeat(80000), "1".repeat(80000), "1,".repeat(40000), "per ".repeat(20000), "a ".repeat(40000), "/".repeat(80000), "-".repeat(80000), " ".repeat(80000), "\ufdfa".repeat(80000), "w/".repeat(40000), "march ".repeat(20000)])
  for (const [f, run] of Object.entries({ ...{ centsOf: M.centsOf, hoursIn: M.hoursIn, daysIn: M.daysIn, monthsIn: M.monthsIn, siteIn: M.siteIn, nameIn: M.nameIn }, dayIn: (x: string) => M.dayIn(x, false, T), added, rename: (x: string) => tap({ op: "rename", client: "c1", name: x }, full), keep: (x: string) => tap({ op: "addClients", clients: [{ name: x, site: x }] }) })) {
    const t = process.cpuUsage();
    run(s);
    const { user, system } = process.cpuUsage(t);
    if (user + system > 500_000) slow.push([f, s.slice(0, 6), (user + system) / 1000]);
  }
eq("80,000 letters of anything: read in no time, whatever reads them", slow, []);
console.log(`money-typed: ${n - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
