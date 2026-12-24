/**
 * The made-up world the Warm paths (RN_WARM2) checks share: scripts/test-warm2.mts and scripts/test-warm2-pages.mts.
 * Every person, company and note in it is made up. One viewer per state: what is connected, and what the plan opens.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

const DAY = 86_400_000;
const NOW = Date.now();
export const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const ym = (m: number) => new Date(NOW - m * 30.44 * DAY).toISOString().slice(0, 7);
const co = (id: string, name: string, industry = "SaaS", website?: string) => ({ id, fields: { name, website: website ?? `${id.slice(2)}.example`, industry, employees: "51–200", hq: "Austin, TX" } });
const seat = (id: string, companyId: string, fn: string, operator: string, start: string, end: string | null) => ({
  id, companyId, fields: { source: "Published engagement", function: fn, role: `Fractional ${fn} Lead`, operator, start, ...(end ? { end, status: "Ended" } : { status: "Active" }), type: "Fractional" },
});
const role = (id: string, companyId: string, fn: string) => ({ id, companyId, fields: { source: "Demand scan", function: fn, role: `Fractional VP ${fn}`, status: "Open role", type: "Fractional" } });

export const CO = {
  halcyon: "c_ha", juniper: "c_ju", fernhill: "c_fe", northwind: "c_no", tidewell: "c_ti", brightline: "c_br", mapleton: "c_ma", cedarrow: "c_ce", locked: "c_lo", lumen: "c_lu", off: "c_of", shut: "c_sh", wren: "c_wr", pine: "c_pi", salt: "c_sa", calif: "c_ca",
} as const;
const companies = [
  co(CO.halcyon, "Halcyon Freight"), co(CO.juniper, "Juniper Grid"), co(CO.fernhill, "Fernhill Data"), co(CO.northwind, "Northwind Clinics"), co(CO.tidewell, "Tidewell"), co(CO.brightline, "Brightline"),
  co(CO.mapleton, "Mapleton Regional Logistics Partners"), co(CO.cedarrow, "Cedarrow"), co(CO.locked, "Secretqa Vault"), co(CO.lumen, "Lumen Works"),
  co(CO.wren, "Wrenfield Robotics"), co(CO.pine, "Pinecrest Foods"), co(CO.salt, "Saltmarsh Labs"),
  // Does not fit anyone here.
  { id: CO.off, fields: { name: "Offbeat Farm", website: "of.example", industry: "Agriculture", employees: "5,001–10,000", hq: "Oslo, Norway" } },
  co(CO.shut, "Shutterqa"),
  // In California, where a holder's name from public profiles is not shown; it fits nobody here.
  { id: CO.calif, fields: { name: "Coastqa Biolabs", website: "ca.example", industry: "Biotech", employees: "5,001–10,000", hq: "San Diego, CA" } },
];
const engagements = [
  role("e_ha_r", CO.halcyon, "Sales"), seat("e_ha_d", CO.halcyon, "Finance", "Dana Whitmade", ym(8), null),
  role("e_ju_r", CO.juniper, "Sales"), seat("e_ju_d", CO.juniper, "Finance", "Dana Whitmade", ym(30), ym(10)),
  role("e_fe_r", CO.fernhill, "Sales"),
  seat("e_no_p", CO.northwind, "Customer Success", "Priya Ramade", ym(6), null),
  // Otis worked beside Priya at Northwind and has a seat at Wrenfield now: Priya knows them there, and never worked there.
  { ...seat("e_no_o", CO.northwind, "Finance", "Otis Linkmade", ym(20), ym(2)), holderKey: "otis-made" }, role("e_wr_r", CO.wren, "Sales"), { ...seat("e_wr_o", CO.wren, "Finance", "Otis Linkmade", ym(9), null), holderKey: "otis-made" },
  // Bartholomew has no company of their own that fits: only a time beside Hana, who hides their name and is at Pinecrest now.
  { ...seat("e_of_b", CO.off, "Operations", "Bartholomew Tinmade", ym(30), ym(18)), holderKey: "bart-made" }, seat("e_of_h", CO.off, "HR", "Hana Hidemade", ym(28), ym(16)), role("e_pi_r", CO.pine, "Sales"), seat("e_pi_h", CO.pine, "HR", "Hana Hidemade", ym(8), null),
  seat("e_ce_d", CO.cedarrow, "Finance", "Dana Whitmade", ym(60), ym(44)),
  role("e_br_r", CO.brightline, "Sales"), seat("e_br_t", CO.brightline, "Finance", "Theo Marsmade", ym(5), null),
  role("e_ma_r", CO.mapleton, "Sales"), seat("e_ma_t", CO.mapleton, "Finance", "Theo Marsmade", ym(20), ym(6)), seat("e_ma_v", CO.mapleton, "RevOps", "Ravi Penmade", ym(26), ym(12)),
  role("e_lo_r", CO.locked, "Sales"),
  // A seat with no start, no end and no status: past in every word, and Vera is still a peer.
  role("e_sa_r", CO.salt, "Sales"), { id: "e_sa_v", companyId: CO.salt, fields: { source: "Published engagement", function: "Finance", role: "Fractional CFO", operator: "Vera Undatemade", type: "Fractional" } },
  // Two of Pia's seats are known only from public profiles, in California: no page may say who held them, nor what Pia works on because of them.
  { ...seat("e_of_p", CO.off, "Finance", "Pia Publicmade", ym(30), ym(20)), holderKey: "pia-made" },
  ...["Finance", "Operations"].map((fn, i) => ({ ...seat(`e_ca_p${i}`, CO.calif, fn, "Pia Publicmade", ym(9), null), holderFrom: "public profile", holderKey: "pia-made" })),
  // A large employer: working there too says nothing about knowing Theo.
  seat("e_of_t", CO.off, "Finance", "Theo Marsmade", ym(9), null),
  // Someone the viewer blocked, someone who blocked the viewer, and someone who keeps out of the directory.
  role("e_sh_r", CO.shut, "Sales"), seat("e_sh_1", CO.shut, "Finance", "Rex Blockmade", ym(9), null), seat("e_sh_2", CO.shut, "Marketing", "Bea Shunmade", ym(9), null), seat("e_sh_3", CO.shut, "Operations", "Hana Hidemade", ym(9), null),
  // The viewer's own past seat, so shared ground is real.
  ...["jo", "li", "go", "csv", "none", "out", "free"].map((k, i) => seat(`e_own_${k}`, CO.lumen, "Sales", `${VIEW_NAME(k)}`, ym(40 + i), ym(30 + i))),
];
function VIEW_NAME(k: string) {
  return { jo: "Jordan Averymade", li: "Lin Viewmade", go: "Gale Viewmade", csv: "Cass Viewmade", none: "Nia Viewmade", out: "Ola Viewmade", free: "Fay Viewmade" }[k]!;
}
export const VIEWERS = ["jo", "li", "go", "csv", "none", "out", "free"] as const;
export type Viewer = (typeof VIEWERS)[number];
/** One more viewer, for what an audit of real companies found: an unanswered invite, a connection never in touch, someone met with several past seats. */
export const AUDIT = "au";
export const TOK = (k: string) => `tok-${k}-w2-0001`;
const others = [
  ["dana", "Dana Whitmade", "Fractional CFO"], ["priya", "Priya Ramade", "Fractional CS Lead"], ["theo", "Theo Marsmade", "Fractional CFO"], ["ravi", "Ravi Penmade", "Fractional RevOps"],
  ["rex", "Rex Blockmade", "Fractional CFO"], ["bea", "Bea Shunmade", "Fractional CMO"], ["hana", "Hana Hidemade", "Fractional COO"], ["cleo", "Cleo Notmade", "Fractional CMO"], ["hal", "Hal Keepoutmade", "Fractional COO"], ["pia", "Pia Publicmade", "Fractional CFO"], ["vera", "Vera Undatemade", "Fractional CFO"],
] as const;
export const seed = {
  builtAt: ago(30),
  members: [
    ...VIEWERS.map((k) => ({ id: `mem_${k}`, name: VIEW_NAME(k), email: `${k}@viewmade.example`, title: "Fractional VP Sales", token: TOK(k) })),
    { id: "mem_au", name: "Avery Auditmade", email: "au@viewmade.example", title: "Fractional VP Sales", token: TOK(AUDIT) },
    ...others.map(([k, name, title]) => ({ id: `mem_${k}`, name, email: `${k}@othermade.example`, title, token: TOK(k) })),
  ],
  companies,
  engagements,
  contacts: [
    { id: "p_ha", companyId: CO.halcyon, source: "Published engagement", fields: { name: "Ruth Aldermade", title: "CEO", relationship: "Decision maker", linkedin: "https://www.linkedin.com/in/ruth-alder-made" } },
    { id: "p_br", companyId: CO.brightline, source: "Published engagement", fields: { name: "Ira Cobbmade", title: "CEO", relationship: "Decision maker" } },
    { id: "p_ju", companyId: CO.juniper, source: "Published engagement", fields: { name: "Uma Deckmade", title: "CEO", relationship: "Decision maker" } },
  ],
};

const day = (d: number) => ago(d).slice(0, 10);
const person = (email: string, name: string, title: string, last: number, meetings = 4) => ({ key: email, email, name, title, meetings, both: true, first: day(last + 200), last: day(last), src: ["calendar"] });
/** The viewer's Google: Noor at Fernhill (not on Merlin), Dana, and Uma who decides at Juniper only for jo. */
const cal = (k: Viewer) => ({
  at: ago(0), unmatched: 0, real: 3,
  companies: {
    [CO.fernhill]: { domain: "fe.example", meetings: 4, last: day(20), people: [person("noor@fe.example", "Noor Salemade", "Operations Lead", 20)] },
    [CO.halcyon]: { domain: "ha.example", meetings: 6, last: day(3), people: [person("dana@othermade.example", "Dana Whitmade", "Fractional CFO", 3, 6)] },
    ...(k === "jo" ? { [CO.cedarrow]: { domain: "ce.example", meetings: 2, last: day(1100), people: [person("olga@ce.example", "Olga Quietmade", "Head of Ops", 1100, 2)] } } : {}),
  },
});
const link = (ok: boolean) => ({ token: "sealed-made-up", email: "x@viewmade.example", scopes: ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/contacts.readonly"], connectedAt: ago(40), syncedAt: ago(0), ...(ok ? { status: "ok" } : { status: "reconnect", goneAt: ago(1) }) });

export const LINKEDIN = [
  "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
  "Priya,Ramade,https://www.linkedin.com/in/priya-ramade-made,,Northwind Clinics,Fractional CS Lead,12 Mar 2021",
  "Dana,Whitmade,https://www.linkedin.com/in/dana-whitmade-made,,Halcyon Freight,Fractional CFO,02 Jan 2022",
  "Marcus,Hillmade,https://www.linkedin.com/in/marcus-hillmade-made,,Offbeat Farm,Operations Lead,05 May 2019",
  "Gus,Tollmade,https://www.linkedin.com/in/gus-tollmade-made,gus@tollmade.example,Fernhill Data,Fractional CFO,05 May 2023",
  "Lock,Friendmade,https://www.linkedin.com/in/lock-friendmade-made,,Secretqa Vault,COO,02 Jan 2023",
  "Rex,Blockmade,https://www.linkedin.com/in/rex-blockmade-made,,Shutterqa,Fractional CFO,02 Jan 2023",
  "Bea,Shunmade,https://www.linkedin.com/in/bea-shunmade-made,,Shutterqa,Fractional CMO,02 Jan 2023",
  "Bartholomew,Tinmade,https://www.linkedin.com/in/bart-tin-made,,Offbeat Farm,Operations Advisor,02 Jan 2020",
  // Keeps out of the directory, and in the member's own file.
  "Hal,Keepoutmade,https://www.linkedin.com/in/hal-keepoutmade-made,hal@othermade.example,Lumen Works,Fractional COO,02 Jan 2020",
  "Uma,Deckmade,https://www.linkedin.com/in/uma-deckmade-made,,Juniper Grid,CEO,02 Jan 2023",
].join("\r\n");
/** The columns a member picks of their own contacts file (lib/paths/csv.ts). */
export const CSV = ["Name,Company,Title,Email", "Noor Salemade,Fernhill Data,Operations Lead,noor@fe.example", "Priya Ramade,Northwind Clinics,Fractional CS Lead,priya@othermade.example"].join("\n");

const conv = (id: string, a: string, b: string, msgs: [string, number, string][], more: object = {}) => ({
  id, a, b, about: { companyId: "", engagementId: "" }, kind: "partners", status: "open", createdAt: ago(20), readAt: {}, messages: msgs.map(([by, d, text], k) => ({ id: `${id}_${k}`, by, at: ago(d), text })), ...more,
});
export const state = {
  ledger: [] as unknown[],
  values: {},
  unlocks: { "p_ha.name": [...VIEWERS.filter((k) => k !== "free"), AUDIT].map((k) => `mem_${k}`), ...Object.fromEntries(Object.values(CO).filter((id) => id !== CO.locked).map((id) => [`${id}.identity`, [...VIEWERS.filter((k) => k !== "free"), AUDIT].map((k) => `mem_${k}`)])) },
  seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(1)])),
  profiles: Object.fromEntries([
    ...VIEWERS.map((k) => [`mem_${k}`, { function: "Sales", title: "Fractional VP Sales", onboarded: true, fractionals: true, icp: { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [], motion: [] } }]),
    ["mem_au", { function: "Sales", title: "Fractional VP Sales", onboarded: true, fractionals: true, icp: { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [], motion: [] } }],
    ...others.map(([k, , title]) => [`mem_${k}`, { fractionals: k !== "hana" && k !== "hal", title, onboarded: true, ...(k === "theo" ? { linkedin: "https://www.linkedin.com/in/theo-mars-made" } : {}) }]),
  ]),
  blocks: { mem_jo: ["mem_rex"], mem_bea: ["mem_jo"] },
  conversations: [
    ...["jo", "li", "go", "csv", "out", "free"].map((k) => conv(`cv_${k}_dana`, `mem_${k}`, "mem_dana", [[`mem_${k}`, 12, "Hello"], ["mem_dana", 11, "Hello back"]])),
    conv("cv_au_vera", "mem_au", "mem_vera", [["mem_au", 12, "Hello"], ["mem_vera", 11, "Hello back"]]),
    conv("cv_jo_ravi", "mem_jo", "mem_ravi", [["mem_jo", 2, "Hello"]]),
    conv("cv_jo_cleo", "mem_jo", "mem_cleo", [["mem_jo", 9, "Hello"]], { status: "closed", closedBy: "mem_cleo" }),
  ],
  leaders: { [CO.tidewell]: { functions: { Operations: { name: "Marcus Hillmade", title: "COO", at: ago(3) } } },
    // What an older reader of a company's website took for a person: a menu's heading.
    [CO.fernhill]: { status: "found", checkedAt: ago(3), pages: 2, functions: { Sales: { level: "vp", kind: "full-time", how: "team page", url: "https://fe.example/team", seenAt: ago(3), name: "Tool Catalog", title: "VP Sales" } }, top: { level: "c-level", kind: "full-time", how: "team page", url: "https://fe.example/team", seenAt: ago(3), name: "Tool Catalog", title: "CEO", rank: 1 } },
  },
  leaderArrivals: [{ companyId: CO.tidewell, fn: "Operations", at: ago(3) }],
  network: {
    mem_jo: { google: link(true), cal: cal("jo") },
    // A contact with Theo's exact name and nothing else: Merlin asks, never guesses.
    mem_go: { google: link(true), cal: cal("go"), con: { at: ago(0), companies: {}, unmatched: 1, real: 0, sameName: [{ key: "theo.m@home.example", email: "theo.m@home.example", name: "Theo Marsmade", src: ["contacts"] }] } },
    mem_out: { google: link(false), cal: cal("out") },
    mem_au: { google: link(true), cal: { at: ago(0), unmatched: 0, real: 1, companies: { [CO.halcyon]: { domain: "ha.example", meetings: 6, last: day(3), people: [person("dana@othermade.example", "Dana Whitmade", "Fractional CFO", 3, 6)] }, [CO.off]: { domain: "of.example", meetings: 2, last: day(30), people: [person("odell@of.example", "Odell Bigmade", "COO", 30, 2)] }, [CO.salt]: { domain: "sa.example", meetings: 3, last: day(9), people: [person("cory@sa.example", "Cory Opsmade", "COO", 9, 3)] } } } },
  },
  paths: {
    // Jordan and Bartholomew write to each other on LinkedIn: someone Jordan knows, with a long first name.
    mem_jo: { lix: { at: ago(40), warm: [{ profileSlug: "bart-tin-made", sent: 2, received: 2, first: day(200), last: day(60) }] } },
    mem_au: {
      linkedin: { at: ago(40), skipped: 0, rows: [{ f: "Noor", l: "Salemade", c: "Fernhill Data", p: "Operations Lead", u: "noor-sale-made", d: "2023-05-05" }] },
      // Nobody answered these: Ruth decides at Halcyon, Theo is on Merlin.
      lix: { at: ago(40), warm: [], invites: [{ u: "ruth-alder-made", n: "Ruth Aldermade", out: true }, { u: "theo-mars-made", n: "Theo Marsmade", out: true }] },
    },
  },
  names: {},
  connector: { alerts: {}, grants: [] },
};
export function writeWorld(dir: string) {
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
}
/** Google is on with made-up keys and no address to reach: nothing here ever leaves the machine. */
export const ENV = { RN_GOOGLE: "1", GOOGLE_CLIENT_ID: "made-up", GOOGLE_CLIENT_SECRET: "made-up", RN_GOOGLE_KEY: Buffer.alloc(32, 7).toString("base64"), RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "test-id-secret-not-real" };
