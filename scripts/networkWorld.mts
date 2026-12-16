/**
 * A made-up world for the network-mining checks (scripts/test-network-mining.mts): a heavily connected member,
 * the way a real fractional's sources look, with every person invented. Nothing here is real: names are drawn
 * from two short made-up lists, companies end in ".example", firms are invented.
 *
 *   buildWorld(dir, { export: "dec2026" | "classic" })   writes intel-seed.json and intel.json into dir
 *
 * The member ("Owen Hub", mem_hub) has:
 *  - LinkedIn connections: 620 rows. In the December 2026 export (names and profile links only, LinkedIn's current
 *    file) or the classic one (company and position, an email on about 2 in 100).
 *  - Google contacts: 160 people with an address, a title on most (the title variety LinkedIn and signatures use).
 *  - Calendar: 90 people met (no titles), some many times.
 * Addresses are at example.com and its made-up subdomains (firm3.example.com), so nothing could reach a real inbox.
 *  - Seat holders on Merlin's record among them: 36 by profile link, 10 by email, 6 by their firm's domain.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

const DAY = 86_400_000;
const FIRST = ["Avery", "Blair", "Casey", "Dana", "Ellis", "Finley", "Gale", "Harper", "Indy", "Jules", "Kai", "Lane", "Morgan", "Noel", "Oakley", "Parker", "Quinn", "Reese", "Sage", "Tatum", "Umber", "Vale", "Wren", "Xen", "Yael", "Zion"];
const SYL_A = ["Brin", "Cor", "Del", "Est", "Fen", "Gar", "Hol", "Iv", "Jes", "Kes", "Lark", "Mire"];
const SYL_B = ["dle", "vant", "mar", "wick", "more", "row", "lin", "ers", "sup", "trel", "spur", "field"];
/** 144 made-up family names: every person in this world has a different full name. */
const LAST = SYL_A.flatMap((a) => SYL_B.map((b) => a + b));
export const nameOf = (i: number) => `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`;
export const slugOf = (i: number) => `madeup-${i}-${FIRST[i % FIRST.length].toLowerCase()}`;
const mailOf = (i: number, dom: string) => `${FIRST[i % FIRST.length].toLowerCase()}.${i}@${dom}`;

/** Titles as LinkedIn and email signatures write them, with what Merlin should make of each. */
export const TITLES: { t: string; c?: string; grade: "strong" | "likely" | null }[] = [
  { t: "Fractional CMO", grade: "strong" },
  { t: "Interim CFO", grade: "strong" },
  { t: "CMO | Fractional", grade: "strong" },
  { t: "Part-time CFO", grade: "strong" },
  { t: "Fractional CRO & GTM Advisor", grade: "strong" },
  { t: "Outsourced CFO for startups", grade: "strong" },
  { t: "On-demand CFO", grade: "strong" },
  { t: "CXO for hire", grade: "strong" },
  { t: "Chief Revenue Officer (Fractional)", grade: "strong" },
  { t: "Interim VP Sales", grade: "strong" },
  { t: "Founder", c: "Northbeam Advisory", grade: "likely" },
  { t: "Principal", c: "Ridgeway Partners", grade: "likely" },
  { t: "Advisor to B2B SaaS founders", grade: "likely" },
  { t: "Board Advisor | GTM | Revenue", grade: "likely" },
  { t: "CFO Consultant", grade: "likely" },
  { t: "Managing Partner", c: "Halcyon CFO Group", grade: "likely" },
  { t: "Founder & CEO", c: "Quill Growth Collective", grade: "likely" },
  { t: "CRO at Lumen Labs | CMO at Boltworks", grade: "likely" },
  { t: "Revenue Advisor", grade: "likely" },
  { t: "CRO", c: "Acme Robotics", grade: null },
  { t: "VP Sales", c: "Brightline Software", grade: null },
  { t: "Account Executive", c: "Cobalt Data", grade: null },
  { t: "Software Engineer", c: "Driftwood AI", grade: null },
  { t: "CEO", c: "Ember Health", grade: null },
  { t: "Technical Recruiter", c: "Fable Talent", grade: null },
  { t: "Head of Marketing", c: "Granite Pay", grade: null },
  { t: "Founder", c: "Harbor Robotics", grade: null },
  { t: "Consultant", c: "Ironleaf Bank", grade: null },
  { t: "Product Manager", c: "Juniper Apps", grade: null },
  { t: "Customer Success Manager", c: "Kite Logistics", grade: null },
];

export interface WorldOpts {
  export: "dec2026" | "classic";
}

export function buildWorld(dir: string, o: WorldOpts) {
  const now = Date.now();
  const ago = (d: number) => new Date(now - d * DAY).toISOString();
  const month = (d: number) => ago(d).slice(0, 7);
  const members = [
    { id: "mem_hub", name: "Owen Hub", email: "owen.hub@example.com", title: "Fractional CRO", token: "tok-hub" },
    { id: "mem_jo", name: "Jo Joined", email: "jo.joined@example.com", title: "Fractional CMO", token: "tok-jo" },
    { id: "mem_new", name: "Nia Newcomer", email: "nia.new@example.com", title: "Fractional CFO", token: "tok-new" },
  ];
  // 40 companies on file (United States), each with a fractional seat; the holder is a made-up person with a starter record.
  const companies = Array.from({ length: 40 }, (_, k) => ({
    id: `c_w${k}`,
    fields: { name: `Worldco ${k}`, website: `worldco${k}.example`, industry: ["SaaS", "Fintech", "Healthcare"][k % 3], employees: "51–200", hq: k === 39 ? "San Francisco, California" : "Austin, Texas", country: "United States" },
  }));
  const engagements: Record<string, unknown>[] = [];
  const contacts: Record<string, unknown>[] = [];
  // Seat holders are people 1000.. (outside the member's ordinary contacts range), so a match is a match by record only.
  const HOLDER = (k: number) => 1000 + k;
  const firmOf = (k: number) => `holderfirm${k}.example.com`;
  for (let k = 0; k < 40; k++) {
    const seat = `e_w${k}`;
    engagements.push({ id: seat, companyId: `c_w${k}`, verified: false, holderKey: `p_hk${k}`, fields: { source: "Seat scan", operator: nameOf(HOLDER(k)), role: ["Fractional CRO", "Fractional CMO", "Interim CFO", "Fractional COO"][k % 4], function: ["Sales", "Marketing", "Finance", "Operations"][k % 4], type: k % 4 === 2 ? "Interim" : "Fractional", start: month(400), status: "Ended", end: month(60) } });
    contacts.push({
      id: `p_starter_${seat}`,
      engagementId: seat,
      fields: { name: nameOf(HOLDER(k)), title: "Seat holder", relationship: "Seat holder", linkedin: `https://www.linkedin.com/in/${slugOf(HOLDER(k))}`, ...(k < 12 ? { email: mailOf(HOLDER(k), firmOf(k)) } : {}) },
    });
  }
  // Seat holders' own firm websites on record (Seed.ownSites), by the holder's person key: set below once keys are known.
  const ownSites = Object.fromEntries(Array.from({ length: 18 }, (_, k) => [`p_hk${k}`, { site: firmOf(k), how: "known site" }]));
  const seed: Record<string, unknown> = { builtAt: ago(60), members, companies, engagements, contacts, ownSites };

  const li: Record<string, string>[] = [];
  const gcon: { email: string; name: string; title?: string; org?: string; meetings?: number; last?: string }[] = [];
  const gcal: { email: string; name: string; meetings: number; last: string; first: string }[] = [];
  // 620 LinkedIn connections: people 0..619, with the title variety above.
  for (let i = 0; i < 620; i++) {
    const tt = TITLES[i % TITLES.length];
    const row: Record<string, string> = { f: nameOf(i).split(" ")[0], l: nameOf(i).split(" ").slice(1).join(" "), u: slugOf(i), d: ago(100 + i).slice(0, 10) };
    if (o.export === "classic") {
      row.p = tt.t;
      row.c = tt.c ?? `${LAST[i % LAST.length]} Advisory`;
      if (i % 50 === 7) row.e = mailOf(i, "mailbox.example.com");
    }
    li.push(row);
  }
  // 36 seat holders are LinkedIn connections too, placed by profile link alone (the December 2026 file has no company).
  for (let k = 0; k < 36; k++) {
    const i = HOLDER(k);
    li.push({ f: nameOf(i).split(" ")[0], l: nameOf(i).split(" ").slice(1).join(" "), u: slugOf(i), d: ago(300 + k).slice(0, 10), ...(o.export === "classic" ? { p: "Founder", c: `Holder Firm ${k}` } : {}) });
  }
  // 160 Google contacts with an address: people 2000.., titles on most (the same variety).
  for (let i = 0; i < 160; i++) {
    const n = 2000 + i;
    const tt = TITLES[(i * 7) % TITLES.length];
    gcon.push({ email: mailOf(n, i % 3 === 0 ? "gmail.com" : `firm${i}.example.com`), name: nameOf(n), ...(i % 5 === 4 ? {} : { title: tt.t, org: tt.c }), meetings: i % 4, last: ago(10 + i) });
  }
  // 10 seat holders by the address on record, 6 more by their firm's domain (another address there).
  for (let k = 0; k < 10; k++) gcon.push({ email: mailOf(HOLDER(k), firmOf(k)), name: nameOf(HOLDER(k)), meetings: 3, last: ago(20 + k) });
  for (let k = 12; k < 18; k++) gcon.push({ email: `hello@${firmOf(k)}`.replace("hello", nameOf(HOLDER(k)).split(" ")[0].toLowerCase()), name: nameOf(HOLDER(k)), last: ago(40 + k) });
  // 90 people met on the calendar (no titles): people 3000..
  for (let i = 0; i < 90; i++) gcal.push({ email: mailOf(3000 + i, `cal${i}.example.com`), name: nameOf(3000 + i), meetings: 1 + (i % 12), last: ago(5 + i), first: ago(400 + i) });

  const loose = (xs: { email: string; name: string; title?: string; org?: string; meetings?: number; last?: string }[], src: string) =>
    xs.map((p) => ({ key: p.email, email: p.email, name: p.name, ...(p.title ? { title: p.title } : {}), ...(p.org ? { org: p.org } : {}), meetings: p.meetings ?? 0, ...(p.last ? { last: p.last } : {}), src: [src], domain: p.email.split("@")[1] }));
  const at = ago(2);
  const state = {
    ledger: [],
    values: {},
    unlocks: {},
    seen: { mem_hub: ago(3), mem_jo: ago(3), mem_new: ago(3) },
    profiles: { mem_hub: { onboarded: true, title: "Fractional CRO", function: "Sales" }, mem_jo: { onboarded: true, title: "Fractional CMO" }, mem_new: { onboarded: true, title: "Fractional CFO" } },
    paths: { mem_hub: { linkedin: { at, skipped: 0, rows: li, ...(o.export === "dec2026" ? { namesOnly: true } : {}) } } },
    network: {
      mem_hub: {
        con: { at, companies: {}, unmatched: gcon.length, real: 20, loose: loose(gcon, "contacts") },
        cal: { at, companies: {}, unmatched: gcal.length, real: 40, loose: loose(gcal, "calendar") },
      },
    },
  };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
  return { seed, state, HOLDER, firmOf, li, gcon, gcal };
}
