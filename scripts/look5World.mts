/**
 * A made-up world for the three pages of RN_LOOK5 (scripts/test-look5.mts, and pictures by hand): companies with something dated on
 * file, and members who see them all, on Pro and on Free. Every company, person and token here is invented.
 *
 *   PRO    ten companies in Crystal Ball, one of each kind, three known people
 *   FREE   the same ones, locked
 *   FEW    one company with one dated fact, and one client on file
 *   STATE  one company, with a state that has no day: no large card
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { ICP } from "./homeLoopWorld.mts";

const DAY = 86_400_000;
export const TOK5 = { PRO: "tok-look5-pro-0001", FREE: "tok-look5-free-001", FEW: "tok-look5-few-0001", STATE: "tok-look5-state-01" } as const;
export type Who5 = keyof typeof TOK5;
export const ID5 = Object.fromEntries(Object.keys(TOK5).map((k) => [k, `mem_l5_${k.toLowerCase()}`])) as Record<Who5, string>;
export const CO5 = {
  harbor: ["c_l5harbor", "Harborline Data", "51-200", "Denver, CO"],
  birch: ["c_l5birch", "Birchwell Software", "51-200", "Austin, TX"],
  lark: ["c_l5lark", "Larkfield Energy", "51-200", "Provo, UT"],
  juniper: ["c_l5juniper", "Juniper Field", "11-50", "Portland, OR"],
  kestrel: ["c_l5kestrel", "Kestrel Bio", "51-200", "Boston, MA"],
  norwood: ["c_l5norwood", "Norwood Dental", "51-200", "Columbus, OH"],
  pine: ["c_l5pine", "Pinecrest Labs", "11-50", "Atlanta, GA"],
  copper: ["c_l5copper", "Coppervale Health", "201-500", "Reno, NV"],
  mill: ["c_l5mill", "Millbrook AI", "11-50", "Tampa, FL"],
  alder: ["c_l5alder", "Alderbrook Labs", "51-200", "Omaha, NE"],
  dunmere: ["c_l5dunmere", "Dunmere Freight", "51-200", "Tulsa, OK"],
  kin: ["c_l5kin", "Kinfield Software", "51-200", "Fresno, CA"],
  fern: ["c_l5fern", "Fernhill Data", "51-200", "Salem, OR"],
} as const;
export type Co5 = keyof typeof CO5;
/** What the raise, the purchase and the new offices say: none of it may leave the server for a locked company. */
export const TELLING5 = ["$12", "12 million", "Boise", "Tucson", "Alderbrook", "Series B"] as const;
export const NAMES5: string[] = Object.values(CO5).flatMap((c) => [c[1], `${c[1].toLowerCase().replace(/[^a-z]+/g, "")}.example`]);

const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);
type Row = Record<string, unknown>;
/** The kept signals, by company: [days ago, row]. */
export const SIGS5: Partial<Record<Co5, [number | null, Row][]>> = {
  harbor: [[22, { kind: "departure", l: "No longer lists a Sales leader · A seat like yours may need cover", b: "High", w: "Hiring now", f: { fn: "Sales", job: "VP of Sales" }, s: 0.99 }], [13, { kind: "sales-build", l: "Hiring 4 salespeople", b: "High", w: "Hiring now", f: { fn: "Sales", n: 4 }, s: 0.98 }]],
  birch: [[3, { kind: "role", l: "New open role: Fractional Head of Sales · In your function", b: "High", w: "Hiring now", s: 0.9 }]],
  lark: [[5, { kind: "arrival", l: "Now lists a new CEO", b: "Medium", w: "New leaders change their team early", f: { fn: "Executive", job: "CEO" }, s: 0.7 }]],
  juniper: [[20, { kind: "seat", l: "A fractional Sales role just ended", b: "Medium", w: "The seat is open again", f: { fn: "Sales" }, s: 0.65 }]],
  kestrel: [[27, { kind: "funding", l: "Raised $12M Series B, SEC filing Dec 4", b: "Medium", w: "$12M raised 27 days ago", s: 0.6 }]],
  norwood: [[17, { kind: "news", l: "Its news page says that it is opening offices in Boise and Tucson", b: "Medium", w: "It is growing", f: { news: "site" }, s: 0.55 }]],
  pine: [[25, { kind: "adjacent", l: "Hired a fractional Finance leader · Finance usually comes before Sales", b: "Medium", w: "They hire fractionals", f: { fn: "Finance" }, s: 0.5 }]],
  copper: [[null, { kind: "gap", l: "No Sales leader on their team page", b: "Medium", w: "Nobody leads Sales", f: { fn: "Sales", none: 1 }, s: 0.45 }]],
  mill: [[8, { kind: "news", l: "Acquired Alderbrook Labs", b: "Low", w: "Two teams become one", f: { news: "joined", co: "Alderbrook Labs" }, s: 0.4 }]],
  fern: [[9, { kind: "headcount", l: "Grew to 120 people", b: "Low", w: "It is growing", f: { size: "120" }, s: 0.35 }]],
};
const BALL: Record<Who5, Co5[]> = { PRO: Object.keys(SIGS5) as Co5[], FREE: Object.keys(SIGS5) as Co5[], FEW: ["lark"], STATE: ["copper"] };

/** The member's own case study, measured: Why you on a company's page. */
const study = { id: "ev_l5", status: "ready", clientNamed: true, clientName: "Dunmere Freight", clientLabel: "A logistics company", title: "Dunmere win rate", role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "2025-12", hours: "10", size: "51\u2013200", revenue: null, motion: "Inside sales", industry: "SaaS", soldTo: "Freight brokers", problems: [], workType: [], outcomes: [{ k: "Win rate", before: "18%", after: "31%" }], workedWith: [], answers: { problem: "Four people sold four different ways.", did: "Set one sales process.", numbers: "" }, took: "6 months", text: "Set one sales process.", textBy: "template", createdAt: "2026-01-05T12:00:00Z", updatedAt: "2026-01-05T12:00:00Z" };

export function writeLook5(dir: string, t0 = Date.now()): void {
  const full = { businessModel: "B2B", motion: "Inside sales", customerSize: "Mid-market", dealSize: "$15K–$50K", salesCycle: "30–90 days" };
  const all = Object.keys(TOK5) as Who5[];
  const outside = [["c_l5outa", "Oakmere Growers"], ["c_l5outb", "Tarnbrook Farms"]];
  const role = (id: string, companyId: string, title: string) => ({ id, companyId, verified: false, fields: { source: "Demand scan", role: title, function: "Sales", type: "Fractional", status: "Open role", posting: `https://jobs.example/${id}` } });
  writeFileSync(
    path.join(dir, "intel-seed.json"),
    JSON.stringify({
      builtAt: iso(t0 - 300 * DAY),
      members: all.map((k) => ({ id: ID5[k], name: "Vera Tran", email: `${k.toLowerCase()}.look5@example.com`, title: "Fractional VP Sales", token: TOK5[k] })),
      companies: [
        ...Object.values(CO5).map(([id, name, employees, hq]) => ({ id, fields: { name, website: `${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`, ...(id === CO5.kin[0] ? {} : { industry: "SaaS", employees, hq, ...full }) } })),
        ...outside.map(([id, name]) => ({ id, fields: { name, website: `${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`, industry: "Agriculture", employees: "51-200", hq: "Boise, ID", ...full } })),
      ],
      engagements: [
        role("e_l5birch", CO5.birch[0], "Fractional Head of Sales"),
        ...outside.map(([id]) => role(`e_${id.slice(2)}`, id, "Fractional VP Sales")),
        { id: "e_l5lena", companyId: CO5.harbor[0], verified: true, fields: { source: "Member", operator: "Lena Ortiz", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Active", start: "2025-06" } },
        { id: "e_l5juniper", companyId: CO5.juniper[0], verified: true, fields: { source: "Member", operator: "Tom Ashby", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Ended", start: "2025-02", end: day(t0 - 20 * DAY).slice(0, 7) } },
      ],
      contacts: [{ id: "p_l5marcus", companyId: CO5.harbor[0], fields: { name: "Marcus Bell", title: "CEO", relationship: "Decision maker" } }, { id: "p_l5iris", companyId: CO5.norwood[0], fields: { name: "Iris Calmade", title: "CEO", relationship: "Decision maker" } }],
    }),
  );
  const daysFor = (k: Who5) => {
    const days: Record<string, Row[]> = {};
    for (const co of BALL[k]) for (const [ago, r] of SIGS5[co]!) {
      const d = day(t0 - (ago ?? 0) * DAY);
      (days[d] ??= []).push({ k: `test:${k}:${co}:${r.kind as string}`, c: CO5[co][0], ...r, ...(ago === null ? { o: 1 } : { a: d }) });
    }
    return days;
  };
  const met = (name: string, email: string, title: string) => ({ domain: email.split("@")[1], meetings: 3, first: day(t0 - 120 * DAY), last: day(t0 - 45 * DAY), people: [{ key: email, email, name, title, meetings: 3, months: 2, first: day(t0 - 120 * DAY), last: day(t0 - 45 * DAY), src: ["calendar"] }] });
  const known = { [CO5.harbor[0]]: met("Priya Raman", "priya@harborlinedata.example", "Head of Customer Success"), [CO5.birch[0]]: met("Dana Whitfield", "dana@birchwellsoftware.example", "Head of Finance"), [CO5.juniper[0]]: met("Tom Ashby", "tom@juniperfield.example", "Head of Product") };
  const pro = { proUntil: iso(t0 + 20 * DAY), paidSince: iso(t0 - 76 * DAY), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(t0 - 90 * DAY), trialEndsAt: iso(t0 - 76 * DAY), notices: { trialEndedSeen: iso(t0), proWelcomeSeen: iso(t0) } };
  const icp = { ...ICP, employees: [...ICP.employees, "201–500"] };
  const profile = { function: "Sales", onboarded: true, icp, journey: { explore: iso(t0 - 9 * DAY), invite: iso(t0 - 9 * DAY), draft: iso(t0 - 8 * DAY), slackEmail: iso(t0 - 9 * DAY) } };
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [], values: {}, unlocks: {},
      seen: Object.fromEntries(all.map((k) => [ID5[k], iso(t0 - DAY)])),
      profiles: { ...Object.fromEntries(all.map((k) => [ID5[k], profile])), [ID5.STATE]: { ...profile, icp: { ...icp, employees: ["201–500"] } }, [ID5.FEW]: { ...profile, clients: [{ companyId: CO5.dunmere[0], current: true, since: "2026-03", at: iso(t0 - 9 * DAY) }] } },
      evidence: { [ID5.PRO]: [study] },
      funding: { lastRunAt: null, lastRunDay: null, days: {}, events: [], raises: [{ companyId: CO5.kestrel[0], fileNum: "021-000005", accessions: ["0005"], filed: day(t0 - 27 * DAY), lastFiled: day(t0 - 27 * DAY), firstSale: null, sold: 12_000_000, offered: 12_000_000, band: "$10M–$20M", round: null, industry: null, rule: "name", at: iso(t0 - 26 * DAY), source: "daily" }] },
      // Priya is in both of the member's sources: Google and their LinkedIn connections.
      paths: { [ID5.PRO]: { linkedin: { at: iso(t0 - 5 * DAY), skipped: 0, rows: [{ f: "Priya", l: "Raman", c: "Harborline Data", p: "Head of Customer Success", e: "priya@harborlinedata.example" }] } } },
      network: Object.fromEntries((["PRO", "FREE"] as Who5[]).map((k) => [ID5[k], { found: iso(t0 - 5 * DAY), google: { token: "made-up", email: "vera@example.com", scopes: [], connectedAt: iso(t0 - 5 * DAY), syncedAt: iso(t0 - 60_000), status: "ok" }, cal: { at: iso(t0 - DAY), companies: known, unmatched: 0, real: 0 } }])),
      billing: { members: { ...Object.fromEntries(all.map((k) => [ID5[k], pro])), [ID5.FREE]: { trialStartedAt: iso(t0 - 40 * DAY), trialEndsAt: iso(t0 - 26 * DAY), notices: { trialEndedSeen: iso(t0) } } }, events: [], payments: [], ended: [] },
      radar: { lastRunAt: iso(t0 - 3_600_000), lastRunDay: day(t0), members: Object.fromEntries(all.map((k) => [ID5[k], { sent: {}, days: daysFor(k) }])), stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 } },
      scan: { roles: Object.fromEntries([["e_l5birch", CO5.birch[0], 3], ["e_l5outa", "c_l5outa", 6], ["e_l5outb", "c_l5outb", 9]].map(([e, c, ago]) => [c, { engagementId: e, companyId: c, firstSeen: iso(t0 - Number(ago) * DAY), lastSeen: iso(t0 - DAY / 4), closedAt: null, url: `https://jobs.example/${e}`, source: "board", postedAt: iso(t0 - Number(ago) * DAY) }])) },
    }),
  );
}
