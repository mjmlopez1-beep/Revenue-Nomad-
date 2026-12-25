/**
 * The made-up world of the private test copy (RN_DEMO=1, lib/demo/start.ts) and of the walk through every screen
 * (scripts/demo-world.mts): one seed and one state in which every screen has something true to show, and all of it agrees.
 *
 *   vera    Vera Tran, fractional VP Sales, on Pro. Three clients in Money (Coppervale Health $8,500 a month, locked in for
 *           three more months, then monthly with 30 days; Norwood Dental $4,000 monthly; Pinecrest Labs, a $15,000 project),
 *           a goal of $20,000 a month, and five open deals: Larkfield Energy at Proposal, Kestrel Bio after a call yesterday,
 *           Juniper Field waiting on an answer for a week, Harborline Data to start, Dunmere Freight gone quiet.
 *   dana    Dana Whitfield, fractional CFO, on Pro, with four steady clients. One is Harborline Data: Vera's way in.
 *   free    Noor Salem, fractional CMO, on Free: the trial ended a month ago.
 *   fresh   Avery Kline, who signed up this morning. Set-up, first picks and the first reply are all still ahead.
 *
 * Every company, person, address, price and message is invented, each company's name was looked up so it is no real company's,
 * and every website and every contact's email ends in .example, which can never exist. Members are at example.com, all of them:
 * that is how Merlin knows a whole world is made up (lib/testRecords.ts madeUpMembers) and leaves nobody out as a test account.
 * Every date hangs on the day the world is made, so it is never old. Sign-in tokens come from the caller: this repository is public.
 */
import type { MoneyBook } from "../moneyTypes";
import type { PipelineEntry, PipelineLog, Stage } from "../pipeline";
import { newPod, type PodStore } from "../pods/core";
import type { EvidenceCase } from "../evidence/types";
import type { RnLinkRec } from "../rnlink/model";
import type { DemoWho } from "./who";

export const DEMO_ID: Record<DemoWho, string> = { vera: "mem_demo_vera", fresh: "mem_demo_avery", free: "mem_demo_noor", dana: "mem_demo_dana" };

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const dayOf = (ms: number) => iso(ms).slice(0, 10);
const site = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`;

/* ---------- companies ---------- */

type Co = [id: string, name: string, industry: string, employees: string, revenue: string, hq: string, motion: string, sizeOfCustomers: string, deal: string, cycle: string, about: string, boss: [string, string], more?: [string, string][]];
const COMPANIES: Co[] = [
  // Clients and deals of Vera's and Dana's.
  ["c_dmcopper", "Coppervale Health", "Health Care", "51–200", "$5M–$20M", "Denver, CO", "Inside sales", "Mid-market", "$50K–$150K", "3–6 months", "Coppervale Health runs scheduling and patient messages for groups of clinics.", ["Bea Lund", "CEO"]],
  ["c_dmnorwood", "Norwood Dental", "Healthcare Providers & Health Systems", "201–500", "$20M–$50M", "Minneapolis, MN", "Inside sales", "SMB", "Under $15K", "5–30 days", "Norwood Dental runs 14 dental offices and sells yearly care plans to local employers.", ["Nia Brandt", "CEO"]],
  ["c_dmpinecrest", "Pinecrest Labs", "SaaS", "11–50", "$1M–$5M", "Boise, ID", "PLG to sales", "SMB", "Under $15K", "5–30 days", "Pinecrest Labs makes lab inventory software for small research teams.", ["Ari Fenn", "CEO"]],
  ["c_dmlarkfield", "Larkfield Energy", "Climate / Clean Tech", "51–200", "$5M–$20M", "Austin, TX", "Enterprise sales", "Mid-market", "$50K–$150K", "3–6 months", "Larkfield Energy sells battery storage and the software that runs it to building owners.", ["Marcus Bell", "CFO"], [["Renee Oduya", "COO"]]],
  ["c_dmkestrel", "Kestrel Bio", "Pharma & Biotech", "51–200", "$5M–$20M", "Durham, NC", "Enterprise sales", "Mid-market", "$50K–$150K", "3–6 months", "Kestrel Bio makes test kits and sample tracking for clinical labs.", ["Priya Raman", "COO"]],
  ["c_dmjuniper", "Juniper Field", "SaaS", "51–200", "$5M–$20M", "Portland, OR", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Juniper Field makes scheduling software for field crews.", ["Tom Ashby", "CEO"]],
  ["c_dmharbor", "Harborline Data", "Data & Analytics", "51–200", "$20M–$50M", "Baltimore, MD", "Inside sales", "Mid-market", "$50K–$150K", "30–90 days", "Harborline Data turns port and shipping records into forecasts for importers.", ["Ines Calloway", "CEO"]],
  ["c_dmdunmere", "Dunmere Freight", "Freight & Trucking", "201–500", "$20M–$50M", "Columbus, OH", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Dunmere Freight moves goods between factories and stores across the Midwest.", ["Perry Lang", "CEO"]],
  ["c_dmmillbrook", "Millbrook AI", "Deep Tech / AI", "11–50", "$1M–$5M", "Seattle, WA", "PLG to sales", "Mid-market", "$15K–$50K", "30–90 days", "Millbrook AI reads insurance claims and fills in the forms.", ["Sam Whitlow", "CEO"]],
  ["c_dmbirchwell", "Birchwell Software", "SaaS", "51–200", "$5M–$20M", "Salt Lake City, UT", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Birchwell Software makes payroll tools for construction companies.", ["Cal Reed", "CEO"]],
  // Hiring a sales leader now.
  ["c_dmalder", "Alderbrook Labs", "SaaS", "51–200", "$5M–$20M", "Denver, CO", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Alderbrook Labs makes quality checks for food makers, from intake to shelf.", ["Lena Ortiz", "CEO"]],
  ["c_dmtallowby", "Tallowby Systems", "SaaS", "51–200", "$5M–$20M", "Raleigh, NC", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Tallowby Systems runs billing and usage reports for telecom resellers.", ["Omar Haddad", "CEO"]],
  ["c_dmquillmere", "Quillmere Labs", "SaaS", "51–200", "$5M–$20M", "Chicago, IL", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Quillmere Labs keeps contracts, renewals and risk in one place for legal teams.", ["June Park", "CEO"]],
  ["c_dmosterfell", "Osterfell Systems", "SaaS", "51–200", "$5M–$20M", "Nashville, TN", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Osterfell Systems plans shifts for hospitals and care homes.", ["Eli Novak", "CEO"]],
  ["c_dmpellwick", "Pellwick Data", "SaaS", "51–200", "$5M–$20M", "Atlanta, GA", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Pellwick Data matches invoices to payments for finance teams.", ["Marisol Vega", "CEO"]],
  ["c_dmjessamere", "Jessamere Software", "SaaS", "51–200", "$5M–$20M", "Phoenix, AZ", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Jessamere Software books, bills and reminds for home service companies.", ["Ira Holt", "CEO"]],
  // Hiring in Marketing and Finance.
  ["c_dmhollowick", "Hollowick Pay", "Payments & Fintech Infrastructure", "51–200", "$5M–$20M", "New York, NY", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Hollowick Pay lets clinics and schools take payment over time.", ["Mina Cho", "CEO"]],
  ["c_dmvellmoor", "Vellmoor Foods", "Food & Beverage CPG", "51–200", "$20M–$50M", "Madison, WI", "Channel", "SMB", "Under $15K", "30–90 days", "Vellmoor Foods makes oat milk and sells it to coffee shops and grocers.", ["Rhea Stone", "CEO"]],
  ["c_dmcindermoor", "Cindermoor Bio", "Pharma & Biotech", "51–200", "$5M–$20M", "San Diego, CA", "Enterprise sales", "Enterprise", "$150K+", "6–12 months", "Cindermoor Bio grows cell lines for vaccine makers.", ["Ola Berg", "CEO"]],
  ["c_dmsedgewyn", "Sedgewyn Health", "Health Care", "201–500", "$20M–$50M", "Tampa, FL", "Enterprise sales", "Enterprise", "$150K+", "6–12 months", "Sedgewyn Health runs remote heart monitoring for hospitals.", ["Ken Adeyemi", "CEO"]],
  // On Merlin for who worked there.
  ["c_dmtarrowby", "Tarrowby Freight", "Freight & Trucking", "51–200", "$5M–$20M", "Omaha, NE", "Inside sales", "Mid-market", "$15K–$50K", "30–90 days", "Tarrowby Freight finds empty trucks for farms at harvest.", ["Sana Khoury", "COO"]],
  ["c_dmyarrowick", "Yarrowick AI", "Deep Tech / AI", "11–50", "$1M–$5M", "Boston, MA", "PLG to sales", "Mid-market", "$15K–$50K", "30–90 days", "Yarrowick AI answers phones for repair shops after hours.", ["Gil Hayden", "CEO"]],
  ["c_dmwexcombe", "Wexcombe Logistics", "Warehousing & Fulfillment", "201–500", "$20M–$50M", "Louisville, KY", "Enterprise sales", "Mid-market", "$50K–$150K", "3–6 months", "Wexcombe Logistics stores and ships for online shops.", ["Uma Frost", "CEO"]],
  ["c_dmlindenfold", "Lindenfold Dental", "Healthcare Providers & Health Systems", "51–200", "$5M–$20M", "Kansas City, MO", "Inside sales", "SMB", "Under $15K", "5–30 days", "Lindenfold Dental sells dentures and aligners to dental offices.", ["Rae Lindqvist", "CEO"]],
  ["c_dmkettlewyn", "Kettlewyn Energy", "Climate / Clean Tech", "51–200", "$5M–$20M", "Tulsa, OK", "Enterprise sales", "Mid-market", "$50K–$150K", "3–6 months", "Kettlewyn Energy puts heat pumps in schools and city buildings.", ["Bo Marchetti", "CEO"]],
];
const NAME = Object.fromEntries(COMPANIES.map((c) => [c[0], c[1]]));
/** Open roles: company, title, function, type, days since it was posted. Three or more a function, so a new member in Sales, Marketing or Finance has three first picks. */
const HIRING: [string, string, string, string, number][] = [
  ["c_dmtallowby", "Fractional VP Sales", "Sales", "Fractional", 2],
  ["c_dmosterfell", "Fractional CRO", "Sales", "Fractional", 3],
  ["c_dmalder", "Fractional VP of Sales", "Sales", "Fractional", 4],
  ["c_dmjessamere", "Fractional Head of Sales", "Sales", "Fractional", 5],
  ["c_dmquillmere", "Fractional Head of Sales", "Sales", "Fractional", 6],
  ["c_dmpellwick", "Director of Sales", "Sales", "Full-time", 11],
  ["c_dmhollowick", "Fractional CMO", "Marketing", "Fractional", 3],
  ["c_dmquillmere", "Fractional CMO", "Marketing", "Fractional", 4],
  ["c_dmvellmoor", "VP of Marketing", "Marketing", "Full-time", 5],
  ["c_dmjessamere", "Fractional VP of Marketing", "Marketing", "Fractional", 6],
  ["c_dmcindermoor", "Fractional CFO", "Finance", "Fractional", 4],
  ["c_dmalder", "Fractional CFO", "Finance", "Fractional", 5],
  ["c_dmtallowby", "Fractional Finance lead", "Finance", "Fractional", 6],
  ["c_dmsedgewyn", "VP of Finance", "Finance", "Full-time", 9],
];
/** The role's own id: the first at a company goes by the company alone. */
const roleId = (k: number): string => ((co) => `e_dmr${co.slice(4)}${((n) => (n ? n + 1 : ""))(HIRING.slice(0, k).filter((r) => r[0] === co).length)}`)(HIRING[k][0]);

/* ---------- fellow fractionals ---------- */

/** In the directory: id, name, title, function, where, one line about them. */
const PEERS: [string, string, string, string, string, string][] = [
  ["mem_demo_maya", "Maya Castellan", "Fractional CMO", "Marketing", "Denver, CO", "I build the first marketing team at software companies."],
  ["mem_demo_owen", "Owen Blakely", "Fractional RevOps lead", "RevOps", "Austin, TX", "I make the sales data something a team can trust."],
  ["mem_demo_nadia", "Nadia Ferrant", "Fractional CCO", "Customer Success", "Chicago, IL", "I keep the customers a company already has."],
  ["mem_demo_theo", "Theo Grantham", "Fractional CHRO", "People", "Nashville, TN", "I set up hiring that holds past 100 people."],
  ["mem_demo_sofia", "Sofia Marlowe", "Fractional PMM", "Product Marketing", "New York, NY", "I write the story sales can repeat."],
  ["mem_demo_elise", "Elise Thornbury", "Fractional COO", "Operations", "Omaha, NE", "I run the week so founders can sell."],
];
/** Seats people held: company, who, title, function, type, months since it started, months since it ended (null: there now), what it paid, hours a week. */
type SeatRow = [string, string, string, string, string, number, number | null, string?, number?];
const SEATS: SeatRow[] = [
  // Vera's own: what the exchange shows of them is never what Money keeps.
  ["c_dmcopper", "Vera Tran", "Fractional VP Sales", "Sales", "Fractional", 8, null, undefined, 15],
  ["c_dmnorwood", "Vera Tran", "Sales advisor", "Sales", "Advisory", 2, null, undefined, 6],
  ["c_dmpinecrest", "Vera Tran", "Sales playbook", "Sales", "Project", 1, null, undefined, 10],
  ["c_dmbirchwell", "Vera Tran", "Fractional VP Sales", "Sales", "Fractional", 28, 16, "$7,500/mo", 15],
  ["c_dmwexcombe", "Vera Tran", "Fractional VP Sales", "Sales", "Fractional", 41, 30, "$7,000/mo", 15],
  ["c_dmharbor", "Dana Whitfield", "Fractional CFO", "Finance", "Fractional", 5, null, undefined, 12],
  ["c_dmbirchwell", "Dana Whitfield", "Fractional CFO", "Finance", "Fractional", 7, null, undefined, 12],
  ["c_dmjuniper", "Dana Whitfield", "Fractional CFO", "Finance", "Fractional", 6, null, undefined, 10],
  ["c_dmmillbrook", "Dana Whitfield", "Finance advisor", "Finance", "Advisory", 9, null, undefined, 6],
  ["c_dmdunmere", "Dana Whitfield", "Fractional CFO", "Finance", "Fractional", 30, 18, "$8,000/mo", 15],
  ["c_dmhollowick", "Noor Salem", "Fractional CMO", "Marketing", "Fractional", 26, 14, "$8,000/mo", 15],
  // Members in the directory.
  ["c_dmpellwick", "Maya Castellan", "Fractional CMO", "Marketing", "Fractional", 4, null, "$9,000/mo", 15],
  ["c_dmalder", "Maya Castellan", "Fractional CMO", "Marketing", "Fractional", 20, 6, "$8,500/mo", 15],
  ["c_dmtallowby", "Owen Blakely", "Fractional RevOps lead", "RevOps", "Fractional", 7, null, "$7,000/mo", 12],
  ["c_dmkestrel", "Owen Blakely", "Fractional RevOps lead", "RevOps", "Fractional", 24, 12, "$6,500/mo", 12],
  ["c_dmquillmere", "Nadia Ferrant", "Fractional CCO", "Customer Success", "Fractional", 18, 5, "$8,000/mo", 15],
  ["c_dmosterfell", "Theo Grantham", "Fractional CHRO", "People", "Fractional", 5, null, "$6,000/mo", 10],
  ["c_dmhollowick", "Sofia Marlowe", "Fractional PMM", "Product Marketing", "Fractional", 3, null, "$7,500/mo", 15],
  ["c_dmtarrowby", "Elise Thornbury", "Fractional COO", "Operations", "Fractional", 9, null, "$9,500/mo", 20],
  // Fractionals who are not on Merlin.
  ["c_dmtallowby", "Jonah Pellham", "Fractional VP Sales", "Sales", "Fractional", 30, 20, "$9,000/mo", 20],
  ["c_dmquillmere", "Greta Lindholt", "Fractional CRO", "Sales", "Fractional", 26, 15, "$12,000/mo", 20],
  ["c_dmosterfell", "Amos Tierney", "Fractional Head of Sales", "Sales", "Fractional", 22, 12, "$8,000/mo", 15],
  ["c_dmpellwick", "Freya Colton", "Fractional VP Sales", "Sales", "Fractional", 36, 27, "$10,000/mo", 20],
  ["c_dmjessamere", "Ravi Castell", "Fractional CRO", "Sales", "Fractional", 18, 6, "$11,000/mo", 20],
  ["c_dmhollowick", "Tess Vargas", "Fractional VP Sales", "Sales", "Fractional", 20, 9, "$9,500/mo", 18],
  ["c_dmsedgewyn", "Hugo Brandel", "Fractional VP Sales", "Sales", "Fractional", 14, 3, "$12,500/mo", 20],
  ["c_dmtarrowby", "Mara Quillen", "Fractional VP Sales", "Sales", "Fractional", 25, 13, "$7,500/mo", 15],
  ["c_dmyarrowick", "Dev Harlan", "Fractional CRO", "Sales", "Fractional", 10, null, "$11,500/mo", 20],
  ["c_dmlindenfold", "Ines Corbett", "Sales advisor", "Sales", "Advisory", 12, 2, "$4,500/mo", 8],
  ["c_dmkettlewyn", "Paul Strandberg", "Fractional VP Sales", "Sales", "Fractional", 16, 5, "$10,500/mo", 20],
  ["c_dmvellmoor", "Lila Marchand", "Fractional VP Sales", "Sales", "Fractional", 28, 19, "$8,500/mo", 16],
  ["c_dmjessamere", "Cole Everly", "Fractional CMO", "Marketing", "Fractional", 15, 4, "$8,000/mo", 15],
  ["c_dmyarrowick", "Iris Beaumond", "Fractional CMO", "Marketing", "Fractional", 11, 3, "$9,500/mo", 15],
  ["c_dmwexcombe", "Nell Archway", "Fractional CMO", "Marketing", "Fractional", 24, 13, "$7,500/mo", 12],
  ["c_dmcindermoor", "Wren Halloway", "Fractional CFO", "Finance", "Fractional", 20, 8, "$9,000/mo", 15],
  ["c_dmkettlewyn", "Otis Grayling", "Fractional CFO", "Finance", "Fractional", 19, 7, "$8,500/mo", 15],
];

/** Vera's ideal client. */
const SELLS: Record<string, string[]> = { industries: ["SaaS", "Enterprise Software", "SMB Software", "Health Care", "Climate / Clean Tech"], employees: ["11–50", "51–200"], revenue: [], countries: ["United States"], businessModel: ["B2B"], motion: ["Sales-led"], customerSize: ["Mid-market"], dealSize: ["$15K–$50K", "$50K–$150K"], salesCycle: ["30–90 days", "3–6 months"] };

/* ---------- deals ---------- */

const LINE = ["reach", "sent", "replied", "meeting", "proposal", "won", "lost", "notnow", "quiet"] as const;
const SAID: Partial<Record<Stage, string>> = { sent: "Sent by email", replied: "They replied", meeting: "You moved it to Meeting", proposal: "You moved it to Proposal", won: "Won", lost: "Marked lost", quiet: "Went quiet after two follow-ups" };

/** What visitors_* tables hold (lib/visitors/env.ts), as rows: only for a copy with a database of its own. */
export interface DemoVisits {
  key: string;
  pages: { slug: string; fn: string; member: string }[];
  days: { day: string; company: string; slug: string; fn: string }[];
  named: { company: string; first: string; last: string }[];
}
export interface DemoWorld {
  seed: Record<string, unknown>;
  state: Record<string, unknown>;
  visits: DemoVisits;
}

export function demoWorld(nowMs: number, token: (who: string) => string): DemoWorld {
  const now = new Date(nowMs);
  const ago = (days: number, more = 0) => iso(nowMs - days * DAY - more);
  /** The month `n` months after this one ("2027-02"), and a day in it. */
  const month = (n: number): string => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + n, 1)).toISOString().slice(0, 7);
  const on = (n: number, day: number): string => `${month(n)}-${String(day).padStart(2, "0")}`;
  const last = (n: number): string => dayOf(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + n + 1, 0));
  /** The first such day of a month after today: "their next month starts January 14". */
  const nextOn = (day: number): string => (on(0, day) > dayOf(nowMs) ? on(0, day) : on(1, day));
  const usd = (n: number) => n * 100;
  const id = DEMO_ID;

  /* ----- the seed ----- */
  const member = (mid: string, name: string, title: string, who = mid) => ({ id: mid, name, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`, title, token: token(who) });
  const companies = COMPANIES.map(([cid, name, industry, employees, revenue, hq, motion, customerSize, dealSize, salesCycle, about]) => ({ id: cid, fields: { name, website: site(name), industry, employees, revenue, hq, businessModel: industry === "Food & Beverage CPG" ? "B2B2C" : "B2B", motion, customerSize, dealSize, salesCycle, about } }));
  const engagements = [
    ...HIRING.map(([companyId, role, fn, type], k) => ({ id: roleId(k), companyId, verified: false, fields: { source: "Demand scan", role, function: fn, type, status: "Open role", posting: `https://jobs.${site(NAME[companyId])}/${role.toLowerCase().replace(/[^a-z]+/g, "-")}` } })),
    ...SEATS.map(([companyId, operator, role, fn, type, from, to, rate, hours], k) => ({
      id: `e_dms${String(k + 1).padStart(2, "0")}`, companyId, verified: true,
      fields: { source: "Member", operator, role, function: fn, type, status: to === null ? "Active" : "Ended", start: month(-from), end: to === null ? "Ongoing" : month(-to), pricing: type === "Project" ? "Project fee" : "Monthly retainer", ...(rate ? { rate } : {}), ...(hours ? { hours: String(hours) } : {}), reason: ["Build the first sales motion", "Scale an existing team", "Move off founder-led sales", "Replace a departed leader"][k % 4] },
    })),
  ];
  const contacts = COMPANIES.flatMap(([companyId, name, , , , , , , , , , boss, more = []], k) =>
    [boss, ...more].map(([person, title], n) => ({ id: `p_dm${String(k + 1).padStart(2, "0")}${n || ""}`, companyId, fields: { name: person, title, relationship: "Decision maker", email: `${person.split(" ")[0].toLowerCase()}@${site(name)}`, linkedin: `https://www.linkedin.com/in/${person.toLowerCase().replace(/[^a-z]+/g, "-")}-example` } })),
  );
  const seed = {
    builtAt: ago(300),
    members: [
      member(id.vera, "Vera Tran", "Fractional VP Sales", "vera"),
      member(id.dana, "Dana Whitfield", "Fractional CFO", "dana"),
      member(id.free, "Noor Salem", "Fractional CMO", "free"),
      ...PEERS.map(([mid, name, title]) => member(mid, name, title)),
    ],
    companies, engagements, contacts,
  };

  /* ----- deals ----- */
  type Dates = Partial<Record<(typeof LINE)[number], number>>;
  /** One deal, with a history that fits its dates: `at` is days ago each stage was reached, `due` days from now. */
  const deal = (did: string, companyId: string, at: Dates, due: number | null, to: { name?: string; role?: string; decides?: true }, o: Partial<PipelineEntry> = {}): PipelineEntry => {
    const stages = LINE.filter((k) => at[k] !== undefined);
    const stage = stages.reduce((a, b) => (at[b]! <= at[a]! ? b : a));
    // An hour before this time of day, or less in the day's first hour, so "n days ago" is that day at any hour.
    const when = (n: number) => iso(nowMs - n * DAY - Math.min(3_600_000, (nowMs % DAY) / 2));
    const first = Math.max(...Object.values(at));
    return {
      id: did, companyId, stage, channel: "email", to, source: "crystal",
      dates: Object.fromEntries(stages.map((k) => [k, when(at[k]!)])), via: Object.fromEntries(stages.map((k) => [k, "you" as const])),
      due: due === null ? null : dayOf(nowMs + due * DAY), follow: 0, lastOut: when(at.sent ?? first), seen: { seats: [] }, notes: [],
      log: stages.filter((k) => SAID[k]).map((k) => ({ at: when(at[k]!), text: SAID[k]! })),
      createdAt: when(first), updatedAt: when(at[stage]!), ...o,
    } as PipelineEntry;
  };
  const monthly = (amount: number) => ({ value: { amount, per: "month" as const } });
  const veraDeals: PipelineEntry[] = [
    deal("dv_lark", "c_dmlarkfield", { reach: 40, sent: 34, replied: 28, meeting: 20, proposal: 6 }, 1, { name: "Marcus Bell", role: "CFO", decides: true }, {
      ...monthly(12000), start: month(2), months: 6, pitch: "Fractional VP Sales",
      people: [{ id: "dvp1", name: "Renee Oduya", role: "COO" }],
      calls: [{ id: "dvc1", at: ago(6, 5 * 3_600_000), how: "proposal", text: "Marcus wants two reps ramped before the spring building season. Renee signs off on spend." }],
      notes: [{ id: "dvn1", at: ago(20), text: "Their last sales lead left in the fall. Marcus runs the pipeline review himself." }],
    }),
    deal("dv_kest", "c_dmkestrel", { reach: 12, sent: 10, replied: 6, meeting: 3 }, -1, { name: "Priya Raman", role: "COO", decides: true }, {
      ...monthly(9000), pitch: "Fractional VP Sales", meet: { day: dayOf(nowMs - DAY), time: "14:00", at: ago(3) },
      notes: [{ id: "dvn2", at: ago(6), text: "Priya asked how I would split the team between labs and hospitals." }],
    }),
    deal("dv_juni", "c_dmjuniper", { reach: 9, sent: 7 }, -3, { name: "Tom Ashby", role: "CEO", decides: true }, { ...monthly(8000) }),
    deal("dv_harb", "c_dmharbor", { reach: 2 }, null, {}),
    deal("dv_dunm", "c_dmdunmere", { reach: 50, sent: 45, quiet: 19 }, null, { name: "Perry Lang", role: "CEO" }, { follow: 2, lastOut: ago(33) }),
    deal("dv_mill", "c_dmmillbrook", { reach: 70, sent: 62, replied: 55, lost: 38 }, null, { name: "Sam Whitlow", role: "CEO" }, { lostWhy: "timing", backOn: on(2, 15) }),
    deal("dv_norw", "c_dmnorwood", { reach: 110, sent: 102, replied: 95, meeting: 88, proposal: 80, won: 72 }, null, { name: "Nia Brandt", role: "CEO", decides: true }, { ...monthly(4000), start: month(-2) }),
  ];
  const freeDeals: PipelineEntry[] = [
    deal("df_holl", "c_dmhollowick", { reach: 8, sent: 5 }, -1, { name: "Mina Cho", role: "CEO" }, { ...monthly(8000) }),
    deal("df_vell", "c_dmvellmoor", { reach: 3 }, null, {}),
  ];
  const danaDeals: PipelineEntry[] = [deal("dd_cind", "c_dmcindermoor", { reach: 14, sent: 9, replied: 4 }, 1, { name: "Ola Berg", role: "CEO", decides: true }, { ...monthly(9000) })];
  const pipeline: Record<string, PipelineLog> = {
    [id.vera]: { entries: veraDeals, intros: [] },
    [id.free]: { entries: freeDeals, intros: [] },
    [id.dana]: { entries: danaDeals, intros: [] },
  };

  /* ----- Money ----- */
  const money: Record<string, MoneyBook> = {
    [id.vera]: {
      clients: [
        {
          id: "mv_copper", name: "Coppervale Health", companyId: "c_dmcopper", seatId: "e_dms01", site: site("Coppervale Health"), from: "typed", at: ago(60),
          terms: [
            { id: "mv_copper1", kind: "retainer", cents: usd(6000), start: on(-8, 1), until: last(-3), notice: 30 },
            { id: "mv_copper2", kind: "retainer", cents: usd(8500), start: on(-2, 1), until: last(3), then: "monthly", notice: 30, signed: on(-3, 22), replaces: "mv_copper1" },
          ],
        },
        { id: "mv_norwood", name: "Norwood Dental", companyId: "c_dmnorwood", seatId: "e_dms02", dealId: "dv_norw", site: site("Norwood Dental"), from: "won", at: ago(60), terms: [{ id: "mv_norwood1", kind: "retainer", cents: usd(4000), start: on(-2, 14), next: nextOn(14), notice: 30, signed: on(-2, 14) }] },
        { id: "mv_pinecrest", name: "Pinecrest Labs", companyId: "c_dmpinecrest", seatId: "e_dms03", site: site("Pinecrest Labs"), from: "typed", at: ago(30), terms: [{ id: "mv_pinecrest1", kind: "project", cents: usd(15000), start: on(-1, 1), until: on(2, 26), want: "retainer" }] },
      ],
      goal: [{ from: month(0), cents: usd(20000) }],
    },
    [id.dana]: {
      clients: [
        { id: "md_harbor", name: "Harborline Data", companyId: "c_dmharbor", seatId: "e_dms06", site: site("Harborline Data"), from: "typed", at: ago(90), terms: [{ id: "md_harbor1", kind: "retainer", cents: usd(8000), start: on(-5, 1), until: last(6), then: "monthly", notice: 30, signed: on(-6, 20) }] },
        { id: "md_birch", name: "Birchwell Software", companyId: "c_dmbirchwell", seatId: "e_dms07", site: site("Birchwell Software"), from: "typed", at: ago(90), terms: [{ id: "md_birch1", kind: "retainer", cents: usd(7500), start: on(-7, 1), until: last(9), then: "monthly", notice: 30, signed: on(-8, 24) }] },
        { id: "md_juniper", name: "Juniper Field", companyId: "c_dmjuniper", seatId: "e_dms08", site: site("Juniper Field"), from: "typed", at: ago(90), terms: [{ id: "md_juniper1", kind: "retainer", cents: usd(5500), start: on(-6, 20), next: nextOn(20), notice: 30, signed: on(-6, 18) }] },
        { id: "md_mill", name: "Millbrook AI", companyId: "c_dmmillbrook", seatId: "e_dms09", site: site("Millbrook AI"), from: "typed", at: ago(90), terms: [{ id: "md_mill1", kind: "retainer", cents: usd(3800), start: on(-9, 1), next: nextOn(1), notice: 60, signed: on(-10, 27) }] },
      ],
      goal: [{ from: month(-3), cents: usd(24000) }],
    },
  };

  /* ----- who knows whom ----- */
  const li = (f: string, l: string, companyId: string, p: string, d: number) => ({ f, l, c: NAME[companyId], p, d: dayOf(nowMs - d * DAY), u: `${f}-${l}-example`.toLowerCase() });
  const met = (name: string, companyId: string, meetings: number, lastAgo: number, title?: string) => {
    const [host, key] = [site(NAME[companyId]), `${name.split(" ")[0].toLowerCase()}@${site(NAME[companyId])}`];
    const [first, back] = [dayOf(nowMs - (lastAgo + 120) * DAY), dayOf(nowMs - lastAgo * DAY)];
    return [companyId, { domain: host, meetings, first, last: back, people: [{ key, email: key, name, ...(title ? { title } : {}), meetings, first, last: back, src: ["calendar"] }] }] as const;
  };
  const paths = {
    [id.vera]: { linkedin: { at: ago(12), skipped: 0, rows: [li("Harriet", "Vance", "c_dmtallowby", "Head of Customer Success", 900), li("Jules", "Okonma", "c_dmquillmere", "Account Director", 700), li("Rory", "Hatch", "c_dmosterfell", "Chief of Staff", 500), li("Ines", "Calloway", "c_dmharbor", "Chief Executive Officer", 300), li("Cal", "Reed", "c_dmbirchwell", "Chief Executive Officer", 800), li("Uma", "Frost", "c_dmwexcombe", "Chief Executive Officer", 1200), li("Tilly", "Marsden", "c_dmkettlewyn", "Regional Manager", 1500), li("Bram", "Ostler", "c_dmsedgewyn", "Sales Engineer", 1100)] } },
    [id.dana]: { linkedin: { at: ago(30), skipped: 0, rows: [li("Ola", "Berg", "c_dmcindermoor", "Chief Executive Officer", 420), li("Ken", "Adeyemi", "c_dmsedgewyn", "Chief Executive Officer", 640), li("Perry", "Lang", "c_dmdunmere", "Chief Executive Officer", 980)] } },
  };
  const network = {
    [id.vera]: { found: ago(12), cal: { at: ago(1), companies: Object.fromEntries([met("Harriet Vance", "c_dmtallowby", 5, 40, "Head of Customer Success"), met("Rory Hatch", "c_dmosterfell", 3, 75, "Chief of Staff"), met("Cal Reed", "c_dmbirchwell", 24, 200, "CEO"), met("Uma Frost", "c_dmwexcombe", 18, 400, "CEO")]), unmatched: 6, real: 9 } },
    [id.dana]: { found: ago(30), cal: { at: ago(1), companies: Object.fromEntries([met("Ines Calloway", "c_dmharbor", 11, 6, "CEO"), met("Perry Lang", "c_dmdunmere", 14, 300, "CEO")]), unmatched: 3, real: 5 } },
  };

  /* ----- plans, credits, profiles ----- */
  const pro = { proUntil: ago(-20), paidSince: ago(76), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: ago(90), trialEndsAt: ago(76), notices: { trialEndedSeen: iso(nowMs), proWelcomeSeen: iso(nowMs) } };
  const journey = { explore: ago(80), invite: ago(79), draft: ago(78), slackEmail: ago(78) };
  const listed = (function_: string, title: string, city: string, headline: string) => ({ function: function_, title, onboarded: true, fractionals: true, city, headline });
  const profiles: Record<string, unknown> = {
    [id.vera]: { ...listed("Sales", "Fractional VP Sales", "Denver, CO", "I build the first real sales team at software companies."), icp: SELLS, before: ["Finance", "RevOps"], journey },
    [id.dana]: { ...listed("Finance", "Fractional CFO", "Baltimore, MD", "I get founders ready for their next raise."), icp: { ...SELLS, industries: ["SaaS", "Data & Analytics", "Pharma & Biotech", "Health Care"] }, journey },
    [id.free]: { ...listed("Marketing", "Fractional CMO", "Miami, FL", "I turn a founder's story into steady demand."), icp: { ...SELLS, industries: ["Payments & Fintech Infrastructure", "SaaS", "Food & Beverage CPG"], motion: [], customerSize: [], dealSize: [], salesCycle: [] }, journey },
    ...Object.fromEntries(PEERS.map(([mid, , title, fn, city, headline]) => [mid, listed(fn, title, city, headline)])),
  };
  const added = (who: string, companyId: string, field: string, d: number) => ({ memberId: who, delta: 1, reason: "fill", ref: `${companyId}.${field}`, at: ago(d) });
  const ledger = [added(id.vera, "c_dmcopper", "motion", 58), added(id.vera, "c_dmcopper", "salesCycle", 58), added(id.vera, "c_dmnorwood", "dealSize", 40), added(id.vera, "c_dmpinecrest", "customerSize", 29), added(id.vera, "c_dmlarkfield", "salesCycle", 20), added(id.dana, "c_dmharbor", "dealSize", 50), added(id.dana, "c_dmbirchwell", "motion", 49)];

  /* ----- messages, a pod, a lead ----- */
  const conversations = [
    { id: "cv_dmdana", a: id.vera, b: id.dana, about: { companyId: "", engagementId: "" }, kind: "partners", messages: [
      { id: "cvm1", by: id.vera, at: ago(3), text: "Hi Dana, are you still at Harborline Data? I would love to hear how they think about sales." },
      { id: "cvm2", by: id.dana, at: ago(2, 4 * 3_600_000), text: "I am, two days a week. They have no sales leader and Ines knows it. Happy to put you two in touch." },
    ], readAt: { a: ago(2), b: ago(2, 4 * 3_600_000) }, status: "open", createdAt: ago(3) },
    { id: "cv_dmmaya", a: "mem_demo_maya", b: id.vera, about: { companyId: "", engagementId: "" }, kind: "partners", messages: [{ id: "cvm3", by: "mem_demo_maya", at: ago(1), text: "Hi Vera, Marisol at Pellwick Data asked me who I know in sales. Can I give her your name?" }], readAt: {}, status: "open", createdAt: ago(1) },
  ];
  const pod = newPod("pod_demo_growth", "Growth pod", id.dana, SELLS as never, `lnk${token("pod").slice(-20)}`, ago(45));
  pod.members = [id.dana, id.vera, "mem_demo_maya", "mem_demo_owen"].map((mid, k) => ({ id: mid, at: ago(45 - k * 2), share: true }));
  pod.events = [{ kind: "started", who: id.dana, at: ago(45) }, ...[id.vera, "mem_demo_maya", "mem_demo_owen"].map((who, k) => ({ kind: "joined" as const, who, at: ago(43 - k * 2) }))];
  pod.needs = [{ id: "pn_dm1", by: id.dana, companyId: "c_dmharbor", fns: ["Sales"], note: "Ines wants a sales leader in the first quarter.", at: ago(2) }];
  pod.board.cards = [
    { id: "pc_dm1", companyId: "c_dmharbor", column: "suggested", by: id.dana, at: ago(2), for: [id.vera], helping: [], fromInside: true, fns: ["Sales"], note: "Ines wants a sales leader in the first quarter." },
    { id: "pc_dm2", companyId: "c_dmtallowby", column: "reach", by: "mem_demo_owen", at: ago(5), for: [id.vera], helping: ["mem_demo_owen"] },
  ];
  pod.talk.messages = [
    { id: "pt_dm1", by: id.dana, at: ago(2), text: "Harborline Data needs a sales leader. Vera, this one is yours if you want it." },
    { id: "pt_dm2", by: "mem_demo_owen", at: ago(1), text: "Tallowby Systems opened a fractional VP Sales role. I am in there three days a week, ask me anything." },
  ];
  pod.talk.readAt = { [id.vera]: ago(1, 3_600_000), [id.dana]: ago(1) };
  const pods: PodStore = { list: [pod], share: {} };

  /* ----- Vera's proof, and the page others look at ----- */
  const proof: EvidenceCase = {
    id: "ev_dm1", status: "ready", seatId: "e_dms04", companyId: "c_dmbirchwell", clientNamed: false, clientName: "Birchwell Software", clientSite: site("Birchwell Software"),
    clientLabel: "A software company, $5M to $20M", title: "From founder-led sales to a team of four", role: "Fractional VP Sales", fn: "Sales", start: month(-28), end: month(-16), hours: "15",
    size: "51–200", revenue: "$5M–$20M", motion: "Sales-led", industry: "SaaS", soldTo: "Construction companies", problems: ["Founder still closes every deal"], workType: [],
    outcomes: [{ k: "Win rate", before: "14%", after: "27%" }, { k: "Sales reps", before: "0", after: "4" }], workedWith: [{ title: "CEO" }, { title: "4 account executives" }],
    answers: { problem: "The founder closed every deal and had no time left to run the company.", did: "I wrote the sales process, hired four reps and ran the pipeline review every Monday.", numbers: "Win rate went from 14% to 27%. The team grew from 0 to 4 reps." },
    took: "12 months", text: "The founder closed every deal and had no time left to run the company. I wrote the sales process, hired four reps and ran the pipeline review every Monday. Win rate went from 14% to 27%, and the team grew from 0 to 4 reps.",
    textBy: "member", showOnCard: false, usedIn: [], createdAt: ago(70), updatedAt: ago(70),
  };
  const link = (slug: string): RnLinkRec => ({ at: ago(40), found: true, imported: { at: ago(40), seats: 3, facts: 4 }, kept: { url: `https://www.revenuenomad.com/operators/${slug}` } });

  const state = {
    ledger, values: {}, unlocks: {}, conversations, inviteJoins: [{ by: id.vera, invitee: "mem_demo_owen", at: ago(50), told: ago(50) }, { by: id.vera, invitee: "mem_demo_elise", at: ago(33), told: ago(33) }],
    // Signed up this morning: the account is there, and nothing else is.
    members: [{ ...member(id.fresh, "Avery Kline", "", "fresh"), at: iso(nowMs - Math.min(2 * 3_600_000, (nowMs % DAY) / 2)) }],
    seen: Object.fromEntries([id.vera, id.dana, id.free, ...PEERS.map((p) => p[0])].map((m, k) => [m, ago(1 + (k % 5))])),
    profiles, pipeline, money, paths, network, pods,
    follows: { [id.vera]: ["c_dmlarkfield"] },
    evidence: { [id.vera]: [proof] },
    rnlink: { [id.vera]: link("vera-tran"), mem_demo_maya: link("maya-castellan") },
    peers: { passes: [{ id: "ps_dm1", by: "mem_demo_nadia", to: id.vera, companyId: "c_dmquillmere", roleId: "e_dmrquillmere", from: "record", note: "I ran customer success there until the summer. June is great to work with.", at: ago(2), status: "new" }], teams: [], invites: [], circles: [], mutes: {}, seen: {} },
    billing: {
      members: { [id.vera]: pro, [id.dana]: pro, [id.free]: { trialStartedAt: ago(40), trialEndsAt: ago(26), notices: { trialEndedSeen: iso(nowMs) } }, ...Object.fromEntries(PEERS.map(([mid]) => [mid, pro])) },
      events: [], payments: [], ended: [],
    },
    radar: { lastRunAt: null, lastRunDay: null, members: {}, stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 } },
    scan: { lastRunAt: ago(0, 3 * 3_600_000), sources: [], roles: Object.fromEntries(HIRING.map(([companyId, , , , d], k) => [`dm:${roleId(k)}`, { engagementId: roleId(k), companyId, firstSeen: ago(d), lastSeen: ago(0, 6 * 3_600_000), closedAt: null, url: `https://jobs.${site(NAME[companyId])}/`, source: "board", postedAt: ago(d) }])) },
  };

  /* ----- a company looked at Vera's page this week ----- */
  const visits: DemoVisits = {
    key: `v_${token("visits").replace(/[^A-Za-z0-9]/g, "").slice(-24)}`,
    pages: [{ slug: "vera-tran", fn: "Sales", member: id.vera }, { slug: "maya-castellan", fn: "Marketing", member: "mem_demo_maya" }],
    days: [
      { day: dayOf(nowMs - 2 * DAY), company: site("Alderbrook Labs"), slug: "vera-tran", fn: "Sales" },
      { day: dayOf(nowMs - 1 * DAY), company: site("Alderbrook Labs"), slug: "vera-tran", fn: "Sales" },
      { day: dayOf(nowMs - 3 * DAY), company: site("Vellmoor Foods"), slug: "maya-castellan", fn: "Marketing" },
    ],
    named: [{ company: site("Alderbrook Labs"), first: dayOf(nowMs - 2 * DAY), last: dayOf(nowMs - DAY) }, { company: site("Vellmoor Foods"), first: dayOf(nowMs - 3 * DAY), last: dayOf(nowMs - 3 * DAY) }],
  };
  return { seed, state, visits };
}
