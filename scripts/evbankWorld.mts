/**
 * A made-up world for Evidence Bank's results (RN_EVBANK): the companies and people of the drawings approved on Dec 31, 2026, and what the
 * drawings don't show. For scripts/test-evbank.mts, and by hand for pictures. Every company, person and token is invented, and every date
 * hangs on `t0`.
 *
 *   VERA   results: links opened, one passed on, one left, a post's link, and a lead
 *   SENT   three case studies, five deals, nothing sent yet
 *   ALONE  a case study that fits nobody in the Pipeline
 *   NONE   past clients and no case study
 *   FREE   on Free: one case study open, the companies' names by the plan's own rules
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FULL_PAGE, LOGO } from "./caseRig.mts";
import { ICP } from "./homeLoopWorld.mts";
import { made } from "./pipe2World.mts";

const DAY = 86_400_000;
const MIN = 60_000;
export const ETOK = { VERA: "tok-evbank-vera-01", SENT: "tok-evbank-sent-01", ALONE: "tok-evbank-alone-1", NONE: "tok-evbank-none-01", FREE: "tok-evbank-free-01" } as const;
export type EWho = keyof typeof ETOK;
export const EID = Object.fromEntries(Object.keys(ETOK).map((k) => [k, `mem_ev_${k.toLowerCase()}`])) as Record<EWho, string>;
export const EC = {
  birch: ["c_evbirchwell", "Birchwell Software", "Enterprise Software", "51–200"],
  lark: ["c_evlarkfield", "Larkfield Energy", "Renewable Energy & Cleantech", "201–500"],
  kestrel: ["c_evkestrel", "Kestrel Bio", "Pharma & Biotech", "51–200"],
  norwood: ["c_evnorwood", "Norwood Dental", "Health Care", "11–50"],
  juniper: ["c_evjuniper", "Juniper Field", "Freight & Trucking", "51–200"],
  alder: ["c_evalderbrook", "Alderbrook Labs", "Freight & Trucking", "201–500"],
  copper: ["c_evcoppervale", "Coppervale Health", "Health Care", "501–1,000"],
  mill: ["c_evmillbrook", "Millbrook AI", "Enterprise Software", "51–200"],
  dunmere: ["c_evdunmere", "Dunmere Freight", "Freight & Trucking", "51–200"],
  harbor: ["c_evharborline", "Harborline Data", "Enterprise Software", "51–200"],
  pine: ["c_evpinecrest", "Pinecrest Labs", "Pharma & Biotech", "51–200"],
} as const;
type CoKey = keyof typeof EC;

export function writeEvbankWorld(dir: string, t0 = Date.now()): void {
  mkdirSync(dir, { recursive: true });
  const iso = (ms: number) => new Date(t0 + ms).toISOString();
  const who = Object.keys(ETOK) as EWho[];
  const y = new Date(t0).getUTCFullYear() - 1;
  const seat = (id: string, k: CoKey, m: string, role: string, fields: object) => ({ id, companyId: EC[k][0], verified: true, fields: { source: "Member", operator: "Nora Tran", operatorId: m, role, function: "Sales", type: "Fractional", status: "Ended", start: `${y}-02`, end: `${y}-11`, ...fields } });
  const open = (id: string, k: CoKey, role: string) => ({ id, companyId: EC[k][0], verified: true, fields: { source: "Demand scan", role, function: "Sales", type: "Fractional", status: "Open role", posting: `https://example.com/jobs/${id}` } });
  const seed = {
    builtAt: iso(-20 * DAY),
    members: who.map((k) => ({ id: EID[k], name: k === "NONE" ? "Nora Tran" : "Vera Tran", email: `ev-${k.toLowerCase()}@example.com`, title: "Fractional CRO", token: ETOK[k] })),
    companies: Object.values(EC).map(([id, name, industry, employees]) => ({ id, fields: { name, website: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`, industry, employees, revenue: "$5M–$20M", businessModel: "B2B", hq: "Denver, CO" } })),
    engagements: [
      open("e_evopen1", "birch", "Fractional VP Sales"),
      open("e_evopen2", "copper", "Fractional Head of Sales"), open("e_evopen3", "copper", "Fractional VP Sales"),
      seat("e_evnone1", "harbor", EID.NONE, "Fractional CRO", {}), seat("e_evnone2", "norwood", EID.NONE, "Fractional VP Sales", { start: `${y - 1}-02`, end: `${y - 1}-11` }),
    ],
    contacts: [{ id: "p_evdana", companyId: EC.birch[0], fields: { name: "Dana Whitfield", title: "CEO" } }],
  };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

  const kase = (id: string, k: CoKey, o: Record<string, unknown> = {}, page: object = {}) => ({
    id, status: "ready", companyId: EC[k][0], clientNamed: true, clientName: EC[k][1], clientSite: `${EC[k][1].toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`, clientLabel: k === "dunmere" ? "A freight company" : k === "harbor" ? "A software company" : "A biotech company", title: "", role: "Fractional CRO", fn: "Sales",
    start: `${y}-02`, end: `${y}-11`, hours: "", size: EC[k][3], revenue: "$5M–$20M", motion: "Sales-led", industry: EC[k][2], soldTo: "", problems: [], workType: ["Sales process design"],
    outcomes: [{ k: "Win rate", before: "18%", after: "31%" }], workedWith: [], answers: { problem: "The founder ran every deal.", did: "Set one sales process.", client: "", why: "", numbers: "" }, took: "",
    page: { ...FULL_PAGE, brand: { ...FULL_PAGE.brand, logo: LOGO }, ...page }, text: "", textBy: "template", showOnCard: false, usedIn: [], approved: iso(-20 * DAY), createdAt: iso(-60 * DAY), updatedAt: iso(-20 * DAY), ...o,
  });
  const nums = (k: string, before: string, after: string) => [{ k, before, after, src: { kind: "crm" } }];
  const dun = (o: object = {}) => kase("ev_dunmere0001", "dunmere", { updatedAt: iso(-10 * DAY), ...o });
  const three = (o: object = {}) => [
    dun(o),
    kase("ev_harborline1", "harbor", { createdAt: iso(-50 * DAY), start: `${y}-01`, end: `${y}-06` }, { nums: nums("Sales cycle in days", "94", "58"), color: "indigo", brand: undefined }),
    kase("ev_pinecrest01", "pine", { createdAt: iso(-40 * DAY), start: `${y - 1}-01`, end: `${y - 1}-08` }, { nums: nums("New revenue a quarter", "$400K", "$1.1M"), color: "plum", brand: undefined }),
  ];
  let n = 0;
  const link = (caseId: string, to: object, days: number, o: object) => {
    n++;
    return { id: `sl_evworld${String(n).padStart(5, "0")}`, token: `evworld${String(n).padStart(25, "0")}`, short: `evw${String(n).padStart(9, "a")}`, caseId, to, hideClient: false, on: true, createdAt: iso(-days * DAY), opens: [], readers: [], secs: 0, reached: [], paper: true, ...o };
  };
  const at = (days: number, min = 0) => iso(-days * DAY - min * MIN);
  const reader = (k: string, first: string, last: string) => ({ k, first, last, beat: last });
  const [y0, y1] = [at(0, 40), at(0, 36)];
  const links = [
    link("ev_dunmere0001", { name: "Dana Whitfield", company: "Birchwell Software" }, 6, { opens: [{ at: at(4), r: 0 }, { at: at(2), r: 0 }, { at: y0, r: 0 }], readers: [reader("r1", at(4), y1)], secs: 240, reached: ["problem", "did", "numbers", "end"] }),
    link("ev_harborline1", { name: "Priya Raman", company: "Norwood Dental" }, 9, { opens: [{ at: at(8), r: 0 }, { at: at(1), r: 1 }], readers: [reader("r2", at(8), at(8)), reader("r3", at(1), at(1))], secs: 95, reached: ["problem"] }),
    link("ev_pinecrest01", { name: "Tom Ashby", company: "Juniper Field" }, 5, { opens: [{ at: at(4), r: 0 }], readers: [reader("r4", at(4), at(4))], secs: 20, reached: [] }),
    link("ev_dunmere0001", { name: "LinkedIn post" }, 12, { many: true, days: { [at(3).slice(0, 10)]: 5, [at(2).slice(0, 10)]: 2, [at(40).slice(0, 10)]: 9 }, opens: Array.from({ length: 7 }, () => ({ at: at(2), r: 0 })), readers: [reader("r5", at(3), at(2))], secs: 300, reached: ["end"] }),
    // Opened before the 30 days: in no number and on no row.
    link("ev_harborline1", { name: "Ola Berg", company: "Millbrook AI" }, 50, { opens: [{ at: at(45), r: 0 }], readers: [reader("r6", at(45), at(45))], secs: 200, reached: ["end"] }),
  ];
  const d = (id: string, k: CoKey, stage: object, to: object = {}, more: object = {}) => made(id, EC[k][0], t0, { at: stage as never, to: to as never, ...more });
  const dana = { name: "Dana Whitfield", role: "CEO" };
  const priya = { name: "Priya Raman", role: "COO" };
  const tom = { name: "Tom Ashby", role: "CEO" };
  const deals: Record<EWho, unknown[]> = {
    VERA: [d("evv_1", "birch", { reach: 9, sent: 6 }, dana), d("evv_2", "norwood", { reach: 12, sent: 9 }, priya), d("evv_3", "juniper", { reach: 8, sent: 5 }, tom), d("evv_4", "lark", { reach: 10, sent: 8, replied: 1 }, { name: "Renee Oduya", role: "COO" }), d("evv_5", "alder", { reach: 2 })],
    SENT: [d("evs_1", "birch", { reach: 5 }, dana), d("evs_2", "juniper", { reach: 4 }, tom), d("evs_3", "alder", { reach: 3 }), d("evs_4", "copper", { reach: 9, sent: 8, lost: 1 }), d("evs_5", "harbor", { reach: 2 }), d("evs_6", "dunmere", { reach: 1 })],
    ALONE: [d("eva_1", "norwood", { reach: 3 }, priya)],
    NONE: [],
    FREE: [d("evf_1", "birch", { reach: 5 }, dana), d("evf_2", "juniper", { reach: 4 }, tom)],
  };
  const lead = { id: "ld_evrenee0001", at: at(1, 30), name: "Renee Oduya", email: "renee@larkfieldenergy.example", title: "COO", company: { id: EC.lark[0], name: EC.lark[1], website: "larkfieldenergy.example" }, note: "We need this for our sales team. Are you free in January?", reads: [], caseId: "ev_dunmere0001", entry: "evv_4", settled: true, told: true };
  const pro = { proUntil: iso(20 * DAY), paidSince: iso(-76 * DAY), subscriptionId: "sub_made_up", interval: "month", tier: "close", trialStartedAt: iso(-90 * DAY), trialEndsAt: iso(-76 * DAY), notices: { trialEndedSeen: iso(0), proWelcomeSeen: iso(0) } };
  const profile = { function: "Sales", title: "Fractional CRO", onboarded: true, icp: ICP, journey: { explore: iso(-9 * DAY), invite: iso(-9 * DAY), draft: iso(-8 * DAY), slackEmail: iso(-9 * DAY) } };
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify({
    ledger: [], values: { "p_evdana.email": { value: "dana@birchwellsoftware.example", by: EID.SENT, at: iso(-3 * DAY), status: "live" } }, unlocks: { [`${EC.birch[0]}.identity`]: [EID.FREE] }, inviteJoins: [], conversations: [],
    seen: Object.fromEntries(who.map((k) => [EID[k], iso(-DAY)])),
    profiles: Object.fromEntries(who.map((k) => [EID[k], profile])),
    pipeline: Object.fromEntries(who.map((k) => [EID[k], { entries: deals[k], intros: [] }])),
    evidence: { [EID.VERA]: three(), [EID.SENT]: three(), [EID.ALONE]: [dun({ approved: undefined, industry: "Restaurants", size: "5,000+", revenue: "", fn: "Finance", motion: "" })], [EID.FREE]: [dun(), kase("ev_freeshut001", "harbor", { createdAt: iso(-5 * DAY) })] },
    caseShare: { [EID.VERA]: links },
    proof: { by: { [EID.VERA]: { pages: [], spent: [], leads: [lead] } } },
    billing: { members: { ...Object.fromEntries(who.filter((k) => k !== "FREE").map((k) => [EID[k], pro])), [EID.FREE]: { trialStartedAt: iso(-40 * DAY), trialEndsAt: iso(-26 * DAY), notices: { trialEndedSeen: iso(0) } } }, events: [], payments: [], ended: [] },
    peers: { passes: [], teams: [], invites: [], circles: [], mutes: {}, seen: {} },
    radar: { lastRunAt: iso(-3_600_000), lastRunDay: iso(0).slice(0, 10), members: {}, stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 } },
  }));
}
