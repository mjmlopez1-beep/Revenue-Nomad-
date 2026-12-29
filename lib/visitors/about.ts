/**
 * What a company is, in facts that don't name it: its kind, size, state, and the role it hires for. On a card under its name, and all
 * there is while it has none ("Logistics company, 200 to 500 people, Texas").
 *
 * WITHOUT A NAME the facts said together must fit FACTS_FLOOR companies on Merlin or more, the open role and "You know someone here"
 * among them. While they don't, less is said: first no state, then no size, then one of the two tags, then neither, then nothing.
 */
import { seatWord } from "../oppKind";
import { normalizeHq } from "../geo";
import { giveWay } from "../stateCopy";
import { tableInternals, type Seed, type State } from "../table";
import { FACTS_FLOOR } from "./core";

export interface About {
  /** "Logistics", or null: only "A company". */
  kind: string | null;
  size: string | null;
  place: string | null;
  /** "Fractional CFO": it has this role open now. */
  hiring: string | null;
  /** Someone in the member's own file works there. Said only of a company with no name: with one, the way in names them. */
  know: boolean;
}
export const NOTHING: About = { kind: null, size: null, place: null, hiring: null, know: false };

/** Industries as one plain word each, several to a word: the fewer the words, the more companies stand behind each. */
const KIND: Record<string, string> = Object.fromEntries(
  Object.entries({
    Software: ["SaaS", "Enterprise Software", "Developer Tools", "SMB Software", "Data & Analytics", "Deep Tech / AI", "Sales Organizations & CROs", "Marketing Teams & CMOs", "Customer Success & Support"],
    Security: ["Cybersecurity"],
    Education: ["Education", "EdTech", "Corporate Learning & Training", "K-12 Schools & Districts", "Higher Education", "Childcare & Early Education"],
    Finance: ["Fintech", "Payments & Fintech Infrastructure", "Banking & Credit Unions", "Wealth Management & Advisory", "Private Equity & Venture Capital", "Mortgage & Lending", "Accounting & Tax"],
    Healthcare: ["Health Care", "Healthcare Providers & Health Systems", "Home Care & Aging Services", "Senior Living & Assisted Living", "Veterinary & Animal Health"],
    Insurance: ["Insurance & Health Plans"],
    "Life sciences": ["Pharma & Biotech", "Medical Devices & Diagnostics"],
    "Online retail": ["E-Commerce", "E-Commerce & D2C", "Marketplace"],
    Retail: ["Brick & Mortar Retail", "Auto Dealerships", "Luxury & Premium Brands"],
    "Consumer goods": ["Consumer Goods & CPG (Non-Food)", "Pet Industry", "Cannabis & Hemp"],
    Food: ["Restaurants", "Catering & Institutional Food Service", "Food & Beverage CPG", "Food Distribution & Supply", "Farming & Agribusiness", "AgTech & Food Innovation"],
    Media: ["Media & Content", "Advertising & Media Agencies", "Digital Media & Publishing", "Creator Economy & Social"],
    Entertainment: ["Sports, Events & Live Entertainment", "Theme Parks & Attractions", "Gaming & Casinos", "Gaming & Interactive Entertainment"],
    Travel: ["Hotels & Resorts", "Vacation Rentals & Short-Term Rental", "Travel & Tourism", "Airlines & Aviation Services"],
    "Real estate": ["Commercial Real Estate", "Residential Real Estate", "Property Management", "Self-Storage", "Coworking & Flexible Workspace"],
    Construction: ["General Contractors & Builders", "Specialty Trades & Subcontractors", "Building Materials & Supply", "Architecture, Engineering & Design"],
    Manufacturing: ["Precision & Contract Manufacturing", "Industrial Manufacturing", "Automotive", "Packaging", "Aerospace & Defense", "Industrial Automation & IoT"],
    Electronics: ["Hardware / IoT", "Electronics & Semiconductor"],
    Wholesale: ["Industrial Distribution", "General & Specialty Wholesale", "Equipment Rental & Leasing"],
    Freight: ["Freight & Trucking"],
    Logistics: ["Warehousing & Fulfillment", "Procurement & Supply Chain Leaders", "Maritime & Aviation Logistics", "Fleet & Vehicle Management"],
    Energy: ["Oil & Gas", "Utilities (Electric, Gas, Water)", "Renewable Energy & Cleantech", "Climate / Clean Tech", "Environmental Services"],
    IT: ["IT Services", "Telecommunications & Connectivity", "Data Centers & Colocation"],
    Staffing: ["Staffing & Recruiting"],
    Consulting: ["Consulting & Advisory", "Professional Services", "Research, Data & Information Services"],
    Legal: ["Law Firms & Legal Departments"],
    Services: ["Home Services", "Cleaning, Security & Facilities Services", "Auto Repair & Aftermarket", "Salons, Spas & Beauty Services", "Fitness & Wellness", "Personal Services", "Funeral Homes & Cemeteries", "Print, Signage & Promotional Products", "Franchise Systems & Multi-Unit Operators"],
  }).flatMap(([word, all]) => all.map((x) => [x, word])),
);
/** "Logistics" for an industry on file. One with no word of its own here (a government's, a nonprofit's) says nothing of its kind. */
export const kindOf = (industry: string | null | undefined): string | null => KIND[industry ?? ""] ?? null;
const SIZE: Record<string, string> = { "1–10": "1 to 10 people", "11–50": "10 to 50 people", "51–200": "50 to 200 people", "201–500": "200 to 500 people", "501–1,000": "500 to 1,000 people", "1,001+": "Over 1,000 people" };
export const sizeOf = (employees: string | null | undefined): string | null => SIZE[employees ?? ""] ?? null;
/** "Fractional CFO", "Fractional Sales Leader": one of a function's fractionals. */
export const roleOf = (fn: string): string => `Fractional ${seatWord(fn).replace(/([^s])s$/, "$1").replace(/\b[a-z]/g, (x) => x.toUpperCase())}`;

interface Entry {
  kind: string | null;
  size: string | null;
  place: string | null;
  /** The functions it has a role open in. */
  roles: string[];
  /** Merlin has a person there on file. */
  person: boolean;
  /** Merlin has someone who held a seat there on file. */
  held: boolean;
}
interface Everyone {
  of: Map<string, Entry>;
  /** The same, by kind: what a company without a name is counted among. */
  byKind: Map<string, [string, Entry][]>;
  /** What was said of a company without a name, while this list is kept. */
  said: Map<string, Unnamed>;
}
export interface Unnamed {
  about: About;
  /** What its name would open: a person there, and someone who held a seat. Said only while FACTS_FLOOR companies that fit have it too. */
  person: boolean;
  way: boolean;
}
const KEEP_MS = 10 * 60_000;
let kept: { at: number; all: Promise<Everyone> } | null = null;
/** Every company on Merlin by what may be said of it, worked out at most every 10 minutes, in steps. */
function everyone(seed: Seed, s: State): Promise<Everyone> {
  if (kept && Math.abs(Date.now() - kept.at) < KEEP_MS) return kept.all;
  const all = make(seed, s);
  kept = { at: Date.now(), all };
  all.catch(() => (kept = null));
  return all;
}
/** For a suite that changes what is on file. */
export const forgetAbout = (): void => void (kept = null);
async function make(seed: Seed, s: State): Promise<Everyone> {
  const T = tableInternals;
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const out: Everyone = { of: new Map(), byKind: new Map(), said: new Map() };
  for (const c of g.companies.values()) {
    const at = normalizeHq(T.live(c, s, "hq"));
    const x: Entry = { kind: kindOf(T.live(c, s, "industry")), size: sizeOf(T.live(c, s, "employees")), place: at.country === "United States" ? at.region : null, roles: [], person: false, held: false };
    out.of.set(c.id, x);
    if (x.kind) (out.byKind.get(x.kind) ?? out.byKind.set(x.kind, []).get(x.kind)!).push([c.id, x]);
    const wait = giveWay();
    if (wait) await wait;
  }
  for (const e of g.engagements.values()) {
    const x = out.of.get(e.companyId);
    if (!x) continue;
    if (T.valueOf(e, s, "operator")?.status === "live") x.held = true;
    const fn = T.hiringRole(g, e, s, tracks) ? T.fnOf(e, s) : null;
    if (fn && fn !== "Other" && !x.roles.includes(fn)) x.roles.push(fn);
    const wait = giveWay();
    if (wait) await wait;
  }
  for (const p of g.contacts.values()) {
    const x = out.of.get(p.companyId);
    if (x) x.person = true;
  }
  return out;
}

/** Describes companies for one member. `fn`: theirs, so of several open roles theirs is the one said. `file`: companies someone in their own file works at. */
export async function describer(seed: Seed, s: State, fn: string, file: ReadonlySet<string>) {
  const all = await everyone(seed, s);
  const roleIn = (x: Entry): string | null => (x.roles.includes(fn) ? fn : (x.roles[0] ?? null));
  const work = (x: Entry, know: boolean): Unnamed => {
    const like = all.byKind.get(x.kind!)!;
    const role = roleIn(x);
    const fit = (is: { size: string | null; place: string | null; role: string | null; know: boolean; also?: ("person" | "held")[] }): boolean => {
      let n = 0;
      for (const [id, o] of like)
        if ((!is.size || o.size === is.size) && (!is.place || o.place === is.place) && (!is.role || o.roles.includes(is.role)) && (!is.know || file.has(id)) && (!is.also || is.also.every((k) => o[k])) && ++n >= FACTS_FLOOR) return true;
      return false;
    };
    for (const tags of [{ role, know }, { role, know: false }, { role: null, know }, { role: null, know: false }])
      for (const [size, place] of [[x.size, x.place], [x.size, null], [null, null]] as const) {
        const is = { size, place, ...tags };
        if (!fit(is)) continue;
        const person = x.person && fit({ ...is, also: ["person"] });
        const way = x.held && fit({ ...is, also: person ? ["person", "held"] : ["held"] });
        return { about: { kind: x.kind, size, place, hiring: tags.role && roleOf(tags.role), know: tags.know }, person, way };
      }
    return { about: NOTHING, person: false, way: false };
  };
  return {
    /** Beside its name: everything. */
    named(id: string | null): About {
      const x = id ? all.of.get(id) : null;
      const role = x ? roleIn(x) : null;
      return x ? { kind: x.kind, size: x.size, place: x.place, hiring: role && roleOf(role), know: false } : NOTHING;
    },
    /** `fits`, said of a company with no name: only while FACTS_FLOOR companies that fit everything else said of it fit the member's ideal client too. */
    alsoFits(id: string | null, said: Unnamed, fits: (id: string) => boolean): boolean {
      const { kind, size, place, hiring, know } = said.about;
      if (!id || !kind || !fits(id)) return false;
      let n = 0;
      for (const [x, o] of all.byKind.get(kind) ?? [])
        if ((!size || o.size === size) && (!place || o.place === place) && (!hiring || o.roles.some((r) => roleOf(r) === hiring)) && (!know || file.has(x)) && (!said.person || o.person) && (!said.way || o.held) && fits(x) && ++n >= FACTS_FLOOR) return true;
      return false;
    },
    /** With no name: only what enough companies share. */
    unnamed(id: string | null): Unnamed {
      const x = id ? all.of.get(id) : null;
      if (!x?.kind) return { about: NOTHING, person: false, way: false };
      const know = file.has(id!);
      if (know) return work(x, true);
      const k = `${id}\n${roleIn(x) ?? ""}`;
      return all.said.get(k) ?? all.said.set(k, work(x, false)).get(k)!;
    },
  };
}
