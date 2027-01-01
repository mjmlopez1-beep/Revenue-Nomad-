/**
 * A made-up world for who really knows whom (scripts/test-ties.mts, and by hand for pictures). Every company, person, address
 * and token here is invented.
 *
 * Avery, a fractional in Sales, looks at Northbeam Labs (51 to 200 people). Rowan Ellismade holds its fractional Growth seat
 * now, and Marlow Fennmade is its CEO. Avery has emailed Rowan, who is in Google's "Other contacts": a name and an address, no
 * title. Four of Avery's LinkedIn connections work at Colossal Stores (more than 1,000 people), where Rowan once held a seat.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);
export const ME = "mem_ties_avery";
export const OTHER = "mem_ties_blake";
export const TOK = { me: "tok-ties-avery-0001", other: "tok-ties-blake-0001" } as const;
export const CO = { beam: "c_tiesbeam", colossal: "c_tiescolossal", tiny: "c_tiestiny", quill: "c_tiesquill", fern: "c_tiesfern", unsized: "c_tiesunsized", oak: "c_tiesoak", pair: "c_tiespair" } as const;
export const ROWAN_MAIL = "rowan@ellisgrowth.example";
export const NAMES = ["Rowan Ellismade", "Marlow Fennmade", "Sasha Quillmade", "Devon Pikemade"];

const facts = { industry: "SaaS", businessModel: "B2B", motion: "Inside sales", customerSize: "Mid-market", hq: "Denver, CO", revenue: "$5M–$10M" };
const co = (id: string, name: string, employees: string | null, site: string) => ({ id, fields: { name, website: site, ...facts, ...(employees ? { employees } : {}) } });
const seat = (id: string, companyId: string, fn: string, role: string, operator: string, start: string, end: string | null, holderKey?: string) => ({ id, companyId, verified: true, ...(holderKey ? { holderKey } : {}), fields: { source: "Member", operator, role, function: fn, type: "Fractional", status: end ? "Ended" : "Active", start, end: end ?? "Ongoing" } });
const boss = (id: string, companyId: string, name: string, title: string) => ({ id, companyId, fields: { name, title, relationship: "Decision maker" } });

export const seedOf = (t0: number) => ({
  builtAt: iso(t0 - 300 * DAY),
  members: [
    { id: ME, name: "Avery Pagesmade", email: "avery@averysales.example", title: "Fractional CRO", token: TOK.me },
    { id: OTHER, name: "Blake Pagesmade", email: "blake@blakesales.example", title: "Fractional CRO", token: TOK.other },
  ],
  companies: [
    co(CO.beam, "Northbeam Labs", "51–200", "northbeamlabs.example"),
    co(CO.colossal, "Colossal Stores", "1,001+", "colossalstores.example"),
    co(CO.tiny, "Tinyforge Works", "11–50", "tinyforge.example"),
    co(CO.quill, "Quillstone Media", "51–200", "quillstone.example"),
    co(CO.fern, "Fernway Health", "201–500", "fernway.example"),
    co(CO.unsized, "Unsized Goods", null, "unsizedgoods.example"),
    co(CO.oak, "Oakmere Supply", "51–200", "oakmere.example"),
    co(CO.pair, "Pairwell Foods", "51–200", "pairwell.example"),
  ],
  engagements: [
    // The owner's case: Rowan is in the seat at Northbeam now, and was once at the very large Colossal Stores.
    seat("e_tiesrowan", CO.beam, "Growth", "Fractional Chief Growth Officer", "Rowan Ellismade", "2025-06", null, "p_0a0a0a0a01"),
    seat("e_tiesrowanold", CO.colossal, "Marketing", "Fractional CMO", "Rowan Ellismade", "2021-02", "2022-01", "p_0a0a0a0a01"),
    // Sasha is at tiny Tinyforge now, where one of Avery's connections works too, and at Quillstone.
    seat("e_tiessashaold", CO.tiny, "Marketing", "Fractional CMO", "Sasha Quillmade", "2023-01", null, "p_0a0a0a0a02"),
    seat("e_tiessasha", CO.quill, "Marketing", "Fractional CMO", "Sasha Quillmade", "2024-03", null, "p_0a0a0a0a02"),
    // Devon was somewhere whose size nobody knows, and is at Fernway now.
    seat("e_tiesdevonold", CO.unsized, "Finance", "Fractional CFO", "Devon Pikemade", "2021-01", "2023-01", "p_0a0a0a0a03"),
    seat("e_tiesdevon", CO.fern, "Finance", "Fractional CFO", "Devon Pikemade", "2024-01", null, "p_0a0a0a0a03"),
    // A seat that ended, and two contacts of the same name.
    seat("e_tieskit", CO.oak, "Marketing", "Fractional CMO", "Kit Larchmade", "2023-02", "2024-08"),
    seat("e_tiesjules", CO.pair, "Marketing", "Fractional CMO", "Jules Harpmade", "2025-02", null),
  ],
  contacts: [
    boss("p_tiesmarlow", CO.beam, "Marlow Fennmade", "Co-Founder and Chief Executive Officer"),
    boss("p_tiesquill", CO.quill, "Ines Quarrymade", "CEO"),
    boss("p_tiesfern", CO.fern, "Otis Fernmade", "CEO"),
    boss("p_tiesoak", CO.oak, "Wren Oakmade", "CEO"),
    boss("p_tiespair", CO.pair, "Tatum Pairmade", "CEO"),
  ],
});

const li = (f: string, l: string, c: string, p: string, d: string) => ({ f, l, c, p, d, u: `${f}-${l}-ties`.toLowerCase() });
export const linkedinRows = [
  li("Casey", "Brookmade", "Colossal Stores", "Regional Manager, Marketplace Operations", "2016-04-02"),
  li("Jesse", "Dalemade", "Colossal Stores", "Buyer", "2018-05-11"),
  li("Logan", "Westmade", "Colossal Stores", "Account Manager", "2019-01-09"),
  li("Robin", "Marshmade", "Colossal Stores", "Marketing Manager", "2020-10-20"),
  li("Emery", "Forgemade", "Tinyforge Works", "Head of Operations", "2021-03-03"),
  li("Taylor", "Unsizemade", "Unsized Goods", "Controller", "2020-03-03"),
];

/** What Google keeps for Avery. `other`: Gmail's "Other contacts" as they are stored, a name and an address. */
export const googleOf = (t0: number, other: { name: string; email: string }[] = [{ name: "Rowan Ellismade", email: ROWAN_MAIL }, { name: "Jules Harpmade", email: "jules@harpgrowth.example" }, { name: "Jules Harpmade", email: "jules.harpmade@oldmail.example" }, { name: "Kit Larchmade", email: "kit@larchmark.example" }]) => ({
  google: { token: "made-up", email: "avery@averysales.example", scopes: ["https://www.googleapis.com/auth/contacts.other.readonly", "https://www.googleapis.com/auth/calendar.readonly"], connectedAt: iso(t0 - 40 * DAY), syncedAt: iso(t0) },
  found: iso(t0 - 39 * DAY),
  cal: { at: iso(t0), companies: {}, unmatched: 1, real: 0, sameName: [{ key: ROWAN_MAIL, email: ROWAN_MAIL, meetings: 1, first: day(t0 - 40 * DAY), last: day(t0 - 40 * DAY), name: "Rowan Ellismade", src: ["calendar"] }] },
  con: { at: iso(t0), companies: {}, unmatched: other.length, real: 0, sameName: other.map((x) => ({ key: x.email, email: x.email, name: x.name, src: ["contacts"] })) },
});

export const stateOf = (t0: number) => {
  const pro = { proUntil: iso(t0 + 20 * DAY), paidSince: iso(t0 - 76 * DAY), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(t0 - 90 * DAY), trialEndsAt: iso(t0 - 76 * DAY), notices: { trialEndedSeen: iso(t0), proWelcomeSeen: iso(t0) } };
  const profile = { function: "Sales", onboarded: true, icp: { industries: ["SaaS"], employees: ["11–50", "51–200", "201–500"], countries: ["United States"], businessModel: ["B2B"] }, journey: { explore: iso(t0 - 9 * DAY), invite: iso(t0 - 9 * DAY), draft: iso(t0 - 8 * DAY), slackEmail: iso(t0 - 9 * DAY) } };
  return {
    ledger: [], values: {}, unlocks: {}, seen: { [ME]: iso(t0 - DAY), [OTHER]: iso(t0 - DAY) }, profiles: { [ME]: profile, [OTHER]: profile },
    paths: { [ME]: { linkedin: { at: iso(t0 - 5 * DAY), skipped: 0, rows: linkedinRows } } },
    network: { [ME]: googleOf(t0) },
    billing: { members: { [ME]: pro, [OTHER]: pro }, events: [], payments: [], ended: [] },
  };
};
export function writeTies(dir: string, t0 = Date.now()): void {
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seedOf(t0)));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(stateOf(t0)));
}
export const tiesEnv = (dir: string, base = "https://post.example.com"): Record<string, string> => ({
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: base, RN_ID_SECRET: "ties-test-id-secret", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1",
  RN_DIGEST: "0", RN_SCHEDULER: "0", RN_UI2: "on", RN_UI3: "on", RN_PATHS: "on", RN_PODS: "on", RN_GOOGLE: "1", RN_FREE_COMPANY: "off", RN_LOCKED_MATCHES: "show", RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_ties", STRIPE_WEBHOOK_SECRET: "whsec_test_ties", STRIPE_PRICE_MONTH: "price_month_ties", STRIPE_PRICE_YEAR: "price_year_ties",
});
