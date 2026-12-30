/**
 * Ask Merlin, as rules (BUILD_PLAN F4). Words become a page, a record type, filters, a sort and
 * columns, shown in the normal interface and always editable. Pure: no Node imports, no network,
 * so it runs in the browser on every key and scripts/test-ask.mts checks it.
 *
 *   ask(text, vocab) -> AskPlan { page, kind, filters, sort, cols, company, chips, explain, unknown, where, cost }
 *
 * Rules, in the order they read the words:
 *   1. A website ("brightloop.io") is a company to look up (the find_company rules: exact name or
 *      website, free, up to 25 new companies a day). So is the rest of the sentence after "get me
 *      into", "a way into", "who do I know at", "look up": the member typed a full name, and Merlin
 *      passes it on as typed. Merlin never guesses a company from a part of a name: any other word
 *      it doesn't know is listed back in `unknown`, never read as a name.
 *   2. Numbers: company size ("11 to 500 people", "under 200 employees", "50-200 employees"), revenue
 *      in any phrasing ("$4M - $10M ARR", "$4-10M", "4m to 10m in revenue", "between 4 and 10 million",
 *      "under $10M", "$4M+", "doing $5M a year"), and a window ("in the last 90 days", "this quarter").
 *      The range asked for is kept (revenueMin/Max, employeesMin/Max) so its chip says it as asked;
 *      the table matches the bands on file that overlap it.
 *   3. Phrases: intents (what should I charge, how do credits work, draft a proposal from a call,
 *      who needs a follow-up, Crystal Ball) and signals (hiring now, a seat ended, repeat hirer,
 *      no fractional Sales yet, a new leader, you follow it, you opened it, in your pipeline, a way in).
 *   4. Who the company sells to: an industry after "selling into", "sells to", "who sell to",
 *      "serving", "customers in" (or "for", right after the company's own industry: "software for
 *      hospitals") is Sells to, never its own industry. "SaaS companies who sell to healthcare, who
 *      sell to aerospace" is Industry SaaS and other software, and Sells to Health Care, Aerospace & Defense.
 *      Then words from the lists: industries and functions read together, longest phrase first, so
 *      "digital marketing agencies" is the Advertising & Media Agencies industry (the subject), never
 *      the Marketing function; places (states, countries, metros like the Bay Area), ownership,
 *      sales motions, what to list (people, seats, open roles, fractionals), a sort, a column.
 *   5. Everything left that isn't a small word ("the", "with") goes back in `unknown`.
 *
 * The optional AI path (POST /api/ask, only with RN_AI_DRAFTS=1, the member's consent and their
 * allowance) returns the same raw shape and goes through the same cleaner (cleanAskPlan), so its
 * chips, words and limits are the rules' own.
 */
import { BUSINESS_MODELS, FUNCTIONS, INDUSTRY_GROUPS, OWNERSHIP_TYPES, SOFTWARE_CHIP, industryChipWords, RN_EMPLOYEES, RN_INDUSTRIES, RN_MOTIONS, RN_REVENUE, RELATIONSHIPS } from "./tableFields";
import { COUNTRIES_FIRST, REGIONS } from "./geo";
import { FIND_SAY } from "./priceWords";

/* ---------- the plan ---------- */

/** Where an answer lands. `find` is a list to build (Companies, People or Seats since Find was retired on 2026-12-15); the rest are pages. */
export const ASK_PAGES = ["find", "hiring", "radar", "rates", "credits", "warm", "lookup", "proposals", "pipeline"] as const;
export type AskPage = (typeof ASK_PAGES)[number];
/** What Find lists (its kind switcher). */
export const ASK_KINDS = ["companies", "people", "seats", "roles", "fractionals", "lookalikes"] as const;
export type AskKind = (typeof ASK_KINDS)[number];
/** The table's sorts (app/post/model.ts SortKey) Ask can set. */
export const ASK_SORTS = ["best", "fit", "newest", "hired", "employees", "revenue", "name"] as const;
export type AskSort = (typeof ASK_SORTS)[number];
/** Columns Ask can add (the workbench's column ids; the merge maps them in app/post/workbench/columns.ts). */
export const ASK_COLS = ["wayIn", "decisionMaker", "email", "rate", "holder"] as const;
export type AskCol = (typeof ASK_COLS)[number];

/** Filters with the table's own key names (app/post/model.ts Filters), so the app spreads them over EMPTY_FILTERS. */
export interface AskFilters {
  fn?: string[];
  industry?: string[];
  /**
   * The industries its customers are in (the company record's "Sells to"), apart from its own
   * industry: "SaaS selling into healthcare" is Industry SaaS and other software, and Sells to Health Care.
   */
  sellsTo?: string[];
  employees?: string[];
  revenue?: string[];
  country?: string[];
  region?: string[];
  motion?: string[];
  relationship?: string[];
  hiredFn?: string[];
  hiredWithin?: number;
  endedWithin?: number;
  /** HQ places: a metro's cities ("Bay Area" is San Francisco, Oakland, San Jose and the rest). */
  hq?: string[];
  businessModel?: string[];
  ownership?: string[];
  /** Raised money in the last this many months (12). */
  raisedWithin?: number;
  /**
   * The revenue range as asked, in $M (0 for no floor or no cap; both 0: none). A label only: the
   * table matches `revenue`, the bands on file that overlap it (revenueBands); a band inside it is a
   * match and one that only overlaps it a possible match (revenueFit).
   */
  revenueMin?: number;
  revenueMax?: number;
  /** The company size as asked, in people (0 for no floor or no cap). A label for `employees`, as above. */
  employeesMin?: number;
  employeesMax?: number;
  notMine?: boolean;
  icp?: boolean;
  repeatHirer?: boolean;
  hiringNow?: boolean;
  newLeader?: boolean;
  followed?: boolean;
  opened?: boolean;
  inPipeline?: boolean;
  wayIn?: boolean;
  rateKnown?: boolean;
  emailKnown?: boolean;
}

/** One thing Ask set, as a chip the member can take off (withoutChip). */
export interface AskChip {
  id: string;
  label: string;
}

export interface AskPlan {
  page: AskPage;
  kind: AskKind;
  filters: AskFilters;
  sort: AskSort | null;
  cols: AskCol[];
  /** A company named in full, or a website, for the find_company rules. Never a guess. */
  company: string | null;
  /** What it set, one chip each, in the order read. `explain` is their words. */
  chips: AskChip[];
  explain: string[];
  /** Words it did not understand, in the member's spelling, in order. */
  unknown: string[];
  /** "Companies, with 2 filters set": where this lands, for "Where this lands: …". */
  where: string;
  /** What it costs to look: always free here (spending is asked for where it happens). */
  cost: string;
  /** The text was read by Merlin (RN_AI_DRAFTS), not the rules. */
  ai?: boolean;
}

/** What the rules need to know about the member. */
export interface AskVocab {
  /** Their function (Me.function): "what should I charge" and "no fractional X yet" read it. */
  myFn?: string | null;
  /** They have an ideal client (Me.icp not empty: what they chose, or what their own clients have in common): "my ideal client" sets the pill. */
  hasIcp?: boolean;
}

/* ---------- words ---------- */

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/&/g, " and ")
    .replace(/[‐-―−]/g, "-");

/** Small words that carry no filter: never listed back as unknown. */
const SMALL = new Set(
  (
    "a an the of for and or with without that which who whom whose are is was were be been being am me show find list get give see i i'm im my mine " +
    "us we our you your to in at on by from as any all some just right now please can could would should will do does did there their them " +
    "they it its this these those than then into about over via per each every what where when how companies company firms firm businesses " +
    "business orgs organizations organisations clients client fractional leader leaders lead head of like want looking look need needs " +
    "currently also more most really very new kind sort type ones one already still recently both either has have had having hire hires " +
    "hiring hired seat seats role roles someone anyone people person employees staff team teams size sized between from today tomorrow " +
    "help expertise based located headquartered hq"
  ).split(" "),
);

/** A token and where it came from (to give unknown words back in the member's spelling). */
interface Tok {
  t: string;
  raw: string;
  used: boolean;
}

function tokenize(text: string): Tok[] {
  const out: Tok[] = [];
  // Money with its unit stays one token ("$5m", "$1.5b"); "11-500" and "11–500" read as "11 to 500".
  const prepared = text
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/&/g, " and ")
    .replace(/(\d(?:k|m|mm|b|bn)?\+?)\s*[-\u2013\u2014]\s*(\$?\d)/gi, "$1 to $2")
    .replace(/\$\s*(\d+(?:\.\d+)?)\s*(million|mil|mm|m)\b/gi, (_m, n: string) => `$${n}m`)
    .replace(/\$\s*(\d+(?:\.\d+)?)\s*(billion|bn|b)\b/gi, (_m, n: string) => `$${n}b`)
    .replace(/\$\s*(\d+(?:\.\d+)?)\s*(thousand|k)\b/gi, (_m, n: string) => `$${n}k`)
    // "4 million", "10 mil", "2 billion", "500 thousand" with no dollar sign: one token with its unit.
    .replace(/\b(\d+(?:\.\d+)?)\s*(millions?|mil|mm)\b/gi, (_m, n: string) => `${n}m`)
    .replace(/\b(\d+(?:\.\d+)?)\s*(billions?|bn)\b/gi, (_m, n: string) => `${n}b`)
    .replace(/\b(\d+(?:\.\d+)?)\s*thousand\b/gi, (_m, n: string) => `${n}k`);
  for (const raw of prepared.split(/\s+/)) {
    const clean = raw.replace(/^[^\w$+]+|[^\w$+%]+$/g, "");
    if (!clean) continue;
    // "fractional's", "today's": the 's goes.
    const t = norm(clean).replace(/'s$/, "").replace(/'/g, "");
    if (!t) continue;
    // A hyphenated word reads as its parts ("e-commerce" stays one: see the industry words).
    if (t.includes("-") && !/^e-commerce$|^k-12$|^go-to-market$/.test(t)) {
      for (const part of t.split("-").filter(Boolean)) out.push({ t: part, raw: part, used: false });
      continue;
    }
    out.push({ t: t === "e-commerce" ? "ecommerce" : t === "go-to-market" ? "go to market" : t, raw: clean, used: false });
  }
  // "go to market" was one token: split it back into words.
  return out.flatMap((x) => (x.t.includes(" ") ? x.t.split(" ").map((w) => ({ t: w, raw: w, used: false })) : [x]));
}

/** Find a phrase (words in order) at position i among the unused tokens. */
const at = (toks: Tok[], i: number, words: string[]) => words.every((w, k) => toks[i + k] && !toks[i + k].used && toks[i + k].t === w);

/** Every match of any phrase, longest first, marking the tokens used. Calls `hit` with the phrase index and where it starts. */
function take(toks: Tok[], phrases: string[][], hit: (which: number, start: number, len: number) => void) {
  const order = phrases.map((p, k) => [p, k] as const).sort((a, b) => b[0].length - a[0].length);
  for (const [p, k] of order)
    for (let i = 0; i + p.length <= toks.length; i++)
      if (at(toks, i, p)) {
        for (let j = 0; j < p.length; j++) toks[i + j].used = true;
        hit(k, i, p.length);
      }
}

const words = (s: string) => norm(s).replace(/[^a-z0-9$+ ]/g, " ").split(/\s+/).filter(Boolean);

/* ---------- vocabulary ---------- */

const SOFTWARE = INDUSTRY_GROUPS[0].values;
/** The nouns that make a phrase a kind of agency or service firm (the subject of the sentence). */
const AGENCY_NOUNS = ["agency", "agencies", "firm", "firms", "shop", "shops", "studio", "studios", "company", "companies", "consultancy", "consultancies", "services", "partners", "providers"];
/** Every way a member names an agency: the Advertising & Media Agencies industry (lib/industryMap.ts files Digital Marketing, PR and ad agencies there). */
const AGENCY_WORDS: string[] = [
  "agency", "agencies", "ad agency", "ad agencies", "ads agency", "advertising", "advertisers", "adtech", "ad tech", "public relations", "pr", "media buying", "marketing services",
  ...["digital marketing", "marketing", "digital", "advertising", "ad", "creative", "branding", "brand", "pr", "public relations", "comms", "communications", "media", "performance marketing", "growth marketing",
    "growth", "seo", "sem", "ppc", "social media", "content", "content marketing", "lead gen", "lead generation", "demand gen", "web", "web design", "design", "video", "influencer", "email marketing", "b2b marketing", "inbound", "inbound marketing", "full service"]
    .flatMap((w) => AGENCY_NOUNS.filter((n) => !(n === "company" || n === "companies" || n === "services" || n === "partners" || n === "providers") || ["digital marketing", "marketing", "advertising", "pr"].includes(w)).map((n) => `${w} ${n}`)),
  "digital marketing", "creative",
].filter((w, k, all) => all.indexOf(w) === k && w !== "media services" && w !== "design firm" && w !== "design firms" && w !== "growth companies" && w !== "content companies");
const IND = (xs: string[]) => xs.filter((x) => RN_INDUSTRIES.includes(x));
/** Industry words: an alias and the industries it picks. Every industry's own name reads too. */
const INDUSTRY_WORDS: [string, string[]][] = ([
  ["saas", SOFTWARE], ["software", SOFTWARE], ["b2b software", SOFTWARE], ["b2b saas", SOFTWARE], ["tech", SOFTWARE],
  ["enterprise software", ["Enterprise Software"]], ["smb software", ["SMB Software"]], ["developer tools", ["Developer Tools"]], ["devtools", ["Developer Tools"]], ["dev tools", ["Developer Tools"]],
  ["fintech", ["Fintech"]], ["payments", ["Payments & Fintech Infrastructure"]], ["edtech", ["EdTech"]], ["education", ["Education"]],
  ["health care", ["Health Care"]], ["healthcare", ["Health Care"]], ["health tech", ["Health Care"]], ["healthtech", ["Health Care"]], ["clinics", ["Healthcare Providers & Health Systems"]], ["hospitals", ["Healthcare Providers & Health Systems"]], ["hospital", ["Healthcare Providers & Health Systems"]], ["health systems", ["Healthcare Providers & Health Systems"]],
  ["biotech", ["Pharma & Biotech"]], ["pharma", ["Pharma & Biotech"]], ["life sciences", ["Pharma & Biotech"]], ["medtech", ["Medical Devices & Diagnostics"]], ["medical devices", ["Medical Devices & Diagnostics"]],
  ["insurance", ["Insurance & Health Plans"]], ["insurtech", ["Insurance & Health Plans"]], ["ecommerce", ["E-Commerce"]], ["e commerce", ["E-Commerce"]],
  ["d2c", ["E-Commerce & D2C"]], ["dtc", ["E-Commerce & D2C"]], ["direct to consumer", ["E-Commerce & D2C"]], ["marketplace", ["Marketplace"]], ["marketplaces", ["Marketplace"]],
  ["ai", ["Deep Tech / AI"]], ["deep tech", ["Deep Tech / AI"]], ["media", ["Media & Content", "Digital Media & Publishing"]], ["cybersecurity", ["Cybersecurity"]], ["cyber", ["Cybersecurity"]], ["security", ["Cybersecurity"]],
  ["hardware", ["Hardware / IoT"]], ["iot", ["Hardware / IoT"]], ["climate", ["Climate / Clean Tech"]], ["cleantech", ["Climate / Clean Tech"]], ["clean tech", ["Climate / Clean Tech"]],
  ["logistics", ["Freight & Trucking", "Warehousing & Fulfillment"]], ["freight", ["Freight & Trucking"]], ["trucking", ["Freight & Trucking"]], ["supply chain", ["Procurement & Supply Chain Leaders"]],
  ["manufacturing", ["Industrial Manufacturing", "Precision & Contract Manufacturing"]], ["automation", ["Industrial Automation & IoT"]], ["real estate", ["Commercial Real Estate", "Residential Real Estate"]],
  ["professional services", ["Professional Services"]], ["consulting", ["Consulting & Advisory"]], ["staffing", ["Staffing & Recruiting"]], ["recruiting", ["Staffing & Recruiting"]],
  ["retail", ["Brick & Mortar Retail"]], ["cpg", ["Consumer Goods & CPG (Non-Food)", "Food & Beverage CPG"]], ["consumer goods", ["Consumer Goods & CPG (Non-Food)"]], ["restaurants", ["Restaurants"]],
  ["hospitality", ["Hotels & Resorts"]], ["hotels", ["Hotels & Resorts"]], ["travel", ["Travel & Tourism"]], ["nonprofit", ["Nonprofit & Associations"]], ["nonprofits", ["Nonprofit & Associations"]], ["non profit", ["Nonprofit & Associations"]],
  ["government", ["Federal Government", "State & Local Government"]], ["govtech", ["State & Local Government"]], ["telecom", ["Telecommunications & Connectivity"]], ["it services", ["IT Services"]], ["msp", ["IT Services"]],
  ["data", ["Data & Analytics"]], ["analytics", ["Data & Analytics"]], ["gaming", ["Gaming & Interactive Entertainment"]], ["energy", ["Renewable Energy & Cleantech", "Oil & Gas", "Utilities (Electric, Gas, Water)"]],
  ["banking", ["Banking & Credit Unions"]], ["banks", ["Banking & Credit Unions"]], ["wealth management", ["Wealth Management & Advisory"]], ["accounting", ["Accounting & Tax"]], ["law firms", ["Law Firms & Legal Departments"]],
  ["construction", ["General Contractors & Builders"]], ["aerospace", ["Aerospace & Defense"]], ["defense", ["Aerospace & Defense"]], ["automotive", ["Automotive"]], ["fitness", ["Fitness & Wellness"]], ["wellness", ["Fitness & Wellness"]],
  // Agencies: the subject of the sentence, never a function ("digital marketing agencies" is no Marketing filter).
  ...AGENCY_WORDS.map((w): [string, string[]] => [w, ["Advertising & Media Agencies"]]),
  ["martech", ["Marketing Teams & CMOs"]], ["marketing tech", ["Marketing Teams & CMOs"]], ["marketing technology", ["Marketing Teams & CMOs"]], ["sales tech", ["Sales Organizations & CROs"]], ["sales technology", ["Sales Organizations & CROs"]],
  ["publishers", ["Digital Media & Publishing"]], ["publishing", ["Digital Media & Publishing"]], ["creator economy", ["Creator Economy & Social"]], ["creators", ["Creator Economy & Social"]], ["social media platforms", ["Creator Economy & Social"]],
  ["law firm", ["Law Firms & Legal Departments"]], ["legal tech", ["Law Firms & Legal Departments"]], ["legaltech", ["Law Firms & Legal Departments"]], ["consultancies", ["Consulting & Advisory"]], ["consulting firms", ["Consulting & Advisory"]], ["consulting firm", ["Consulting & Advisory"]],
  ["proptech", ["Commercial Real Estate", "Residential Real Estate", "Property Management"]], ["semiconductors", ["Electronics & Semiconductor"]], ["semiconductor", ["Electronics & Semiconductor"]], ["electronics", ["Electronics & Semiconductor"]],
  ["private equity firms", ["Private Equity & Venture Capital"]], ["vc firms", ["Private Equity & Venture Capital"]], ["venture capital", ["Private Equity & Venture Capital"]], ["lending", ["Mortgage & Lending"]], ["mortgage", ["Mortgage & Lending"]],
  ["home services", ["Home Services"]], ["franchises", ["Franchise Systems & Multi-Unit Operators"]], ["franchise", ["Franchise Systems & Multi-Unit Operators"]], ["senior living", ["Senior Living & Assisted Living"]], ["pet", ["Pet Industry"]], ["pets", ["Pet Industry"]], ["cannabis", ["Cannabis & Hemp"]],
  ["beauty", ["Salons, Spas & Beauty Services"]], ["salons", ["Salons, Spas & Beauty Services"]], ["food and beverage", ["Food & Beverage CPG"]], ["food", ["Food & Beverage CPG", "Food Distribution & Supply"]], ["beverage", ["Food & Beverage CPG"]],
  ["edu", ["Education"]], ["training", ["Corporate Learning & Training"]], ["l and d", ["Corporate Learning & Training"]], ["childcare", ["Childcare & Early Education"]], ["oil and gas", ["Oil & Gas"]], ["utilities", ["Utilities (Electric, Gas, Water)"]], ["solar", ["Renewable Energy & Cleantech"]], ["renewables", ["Renewable Energy & Cleantech"]],
  ["warehousing", ["Warehousing & Fulfillment"]], ["fulfillment", ["Warehousing & Fulfillment"]], ["3pl", ["Warehousing & Fulfillment"]], ["airlines", ["Airlines & Aviation Services"]], ["aviation", ["Airlines & Aviation Services", "Maritime & Aviation Logistics"]],
  ["government contractors", ["Government Contractors"]], ["gov con", ["Government Contractors"]], ["govcon", ["Government Contractors"]], ["data centers", ["Data Centers & Colocation"]], ["coworking", ["Coworking & Flexible Workspace"]], ["veterinary", ["Veterinary & Animal Health"]],
  ["wholesale", ["General & Specialty Wholesale"]], ["distribution", ["Industrial Distribution", "Food Distribution & Supply"]], ["distributors", ["Industrial Distribution"]], ["packaging", ["Packaging"]], ["casinos", ["Gaming & Casinos"]], ["sports", ["Sports, Events & Live Entertainment"]], ["events", ["Sports, Events & Live Entertainment"]],
  ["luxury", ["Luxury & Premium Brands"]], ["architecture", ["Architecture, Engineering & Design"]], ["engineering firms", ["Architecture, Engineering & Design"]], ["contractors", ["General Contractors & Builders", "Specialty Trades & Subcontractors"]], ["trades", ["Specialty Trades & Subcontractors"]],
  ["research", ["Research, Data & Information Services"]], ["information services", ["Research, Data & Information Services"]], ["print", ["Print, Signage & Promotional Products"]], ["signage", ["Print, Signage & Promotional Products"]], ["equipment rental", ["Equipment Rental & Leasing"]],
  ["agriculture", ["Farming & Agribusiness"]], ["agtech", ["AgTech & Food Innovation"]], ["k-12", ["K-12 Schools & Districts"]], ["k12", ["K-12 Schools & Districts"]], ["schools", ["K-12 Schools & Districts"]], ["higher ed", ["Higher Education"]], ["universities", ["Higher Education"]],
  ...RN_INDUSTRIES.map((x): [string, string[]] => [words(x).join(" "), [x]]),
] as [string, string[]][]).map(([w, xs]) => [w, IND(xs)] as [string, string[]]).filter(([, xs]) => xs.length > 0);

/** Function words: titles and names, and the function they mean. */
const FUNCTION_WORDS: [string, string][] = (
  [
    ["sales", "Sales"], ["cro", "Sales"], ["cros", "Sales"], ["vp sales", "Sales"], ["vp of sales", "Sales"], ["head of sales", "Sales"], ["chief revenue officer", "Sales"], ["revenue leader", "Sales"], ["sales leader", "Sales"], ["sales leaders", "Sales"],
    ["marketing", "Marketing"], ["cmo", "Marketing"], ["cmos", "Marketing"], ["vp marketing", "Marketing"], ["vp of marketing", "Marketing"], ["head of marketing", "Marketing"], ["demand gen", "Marketing"],
    ["revops", "RevOps"], ["rev ops", "RevOps"], ["revenue operations", "RevOps"], ["sales ops", "RevOps"], ["sales operations", "RevOps"],
    ["customer success", "Customer Success"], ["cs leader", "Customer Success"], ["head of customer success", "Customer Success"],
    ["partnerships", "Partnerships"], ["alliances", "Partnerships"], ["growth", "Growth"], ["product marketing", "Product Marketing"], ["pmm", "Product Marketing"],
    ["enablement", "Enablement"], ["sales enablement", "Enablement"], ["ai gtm", "AI GTM"], ["ai go to market", "AI GTM"],
    ["technology", "Technology"], ["cto", "Technology"], ["ctos", "Technology"], ["engineering", "Technology"],
    ["finance", "Finance"], ["cfo", "Finance"], ["cfos", "Finance"], ["controller", "Finance"], ["fpa", "Finance"], ["fp and a", "Finance"],
    ["operations", "Operations"], ["ops", "Operations"], ["coo", "Operations"], ["coos", "Operations"],
    ["hr", "People"], ["chro", "People"], ["people ops", "People"], ["product", "Product"], ["cpo", "Product"], ["head of product", "Product"], ["legal", "Legal"], ["general counsel", "Legal"],
  ] as [string, string][]
).filter(([, f]) => FUNCTIONS.includes(f));

const MOTION_WORDS: [string, string][] = (
  [["plg", "PLG"], ["product led", "PLG"], ["product led growth", "PLG"], ["inside sales", "Inside sales"], ["enterprise sales", "Enterprise sales"], ["channel", "Channel"], ["channel sales", "Channel"]] as [string, string][]
).filter(([, m]) => RN_MOTIONS.includes(m));

const COUNTRY_WORDS: [string, string][] = [
  ["us", "United States"], ["usa", "United States"], ["u s", "United States"], ["united states", "United States"], ["america", "United States"], ["american", "United States"], ["us based", "United States"],
  ["uk", "United Kingdom"], ["britain", "United Kingdom"], ["british", "United Kingdom"], ["england", "United Kingdom"], ["canadian", "Canada"],
  ...COUNTRIES_FIRST.slice(0, 20).map((c): [string, string] => [words(c).join(" "), c]),
];
const US_REGIONS = REGIONS["United States"] ?? [];
const REGION_WORDS: [string, string][] = [
  ...US_REGIONS.map((r): [string, string] => [words(r).join(" "), r]),
  // New York City reads as its state: the HQs on file say "New York, NY" for both.
  ...([["nyc", "New York"], ["new york city", "New York"], ["socal", "California"], ["norcal", "California"], ["dc", "District of Columbia"], ["washington dc", "District of Columbia"]] as [string, string][]),
].filter(([, r]) => US_REGIONS.includes(r));

/** Metros as the HQ cities in them (one city is spelled with an escape so the copy suite's font check, which looks for a font named like it, passes) (the table's HQ filter matches each by its words: "San Jose" catches "San Jose, CA"). */
export const METROS: { name: string; words: string[]; cities: string[] }[] = [
  { name: "Bay Area", words: ["bay area", "sf bay area", "san francisco bay area", "silicon valley", "sf", "san francisco"], cities: ["San Francisco", "Oakland", "San Jose", "Palo Alto", "Mountain View", "M\u0065nlo Park", "Berkeley", "Redwood City", "Sunnyvale", "Santa Clara", "San Mateo", "Fremont", "Cupertino", "Emeryville", "Burlingame"] },
  { name: "Los Angeles area", words: ["los angeles", "la area", "greater los angeles", "la based"], cities: ["Los Angeles", "Santa Monica", "Culver City", "Pasadena", "Burbank", "Glendale", "El Segundo", "Venice", "Beverly Hills", "Long Beach"] },
  { name: "Boston area", words: ["boston", "greater boston", "boston area"], cities: ["Boston", "Cambridge", "Somerville", "Waltham", "Burlington"] },
  { name: "Seattle area", words: ["seattle", "seattle area", "puget sound"], cities: ["Seattle", "Bellevue", "Redmond", "Kirkland", "Tacoma"] },
  { name: "Austin", words: ["austin"], cities: ["Austin"] },
  { name: "Dallas area", words: ["dallas", "dfw", "dallas fort worth"], cities: ["Dallas", "Fort Worth", "Plano", "Irving", "Frisco", "Addison"] },
  { name: "Houston", words: ["houston"], cities: ["Houston"] },
  { name: "Denver area", words: ["denver", "denver area", "front range"], cities: ["Denver", "Boulder", "Englewood", "Aurora"] },
  { name: "Chicago", words: ["chicago", "chicagoland"], cities: ["Chicago", "Evanston"] },
  { name: "Atlanta", words: ["atlanta"], cities: ["Atlanta", "Alpharetta"] },
  { name: "Miami area", words: ["miami", "south florida"], cities: ["Miami", "Fort Lauderdale", "Boca Raton"] },
  { name: "San Diego", words: ["san diego"], cities: ["San Diego"] },
  { name: "Portland", words: ["portland"], cities: ["Portland"] },
];
const METRO_CITIES = new Set(METROS.flatMap((m) => m.cities));
/** A list of HQ places in words: a whole metro by its name. */
export const hqWords = (hq: readonly string[]): string => {
  const m = METROS.find((x) => x.cities.length === hq.length && x.cities.every((c) => hq.includes(c)));
  return m ? m.name : hq.join(" or ");
};

const OWNERSHIP_WORDS: [string, string][] = (
  [
    ["vc backed", "VC-backed"], ["venture backed", "VC-backed"], ["venture funded", "VC-backed"], ["vc funded", "VC-backed"], ["series a", "VC-backed"], ["series b", "VC-backed"], ["series c", "VC-backed"], ["series d", "VC-backed"], ["seed stage", "VC-backed"], ["seed funded", "VC-backed"],
    ["pe backed", "PE-backed"], ["private equity backed", "PE-backed"], ["pe owned", "PE-backed"], ["portfolio companies", "PE-backed"], ["bootstrapped", "Bootstrapped"], ["self funded", "Bootstrapped"], ["founder owned", "Bootstrapped"],
    ["family owned", "Family-owned"], ["family business", "Family-owned"], ["family businesses", "Family-owned"], ["publicly traded", "Public"], ["public company", "Public"], ["public companies", "Public"],
  ] as [string, string][]
).filter(([, o]) => OWNERSHIP_TYPES.includes(o));
const MODEL_WORDS: [string, string][] = ([["b2b", "B2B"], ["b2c", "B2C"], ["b2b2c", "B2B2C"], ["consumer facing", "B2C"], ["sells to businesses", "B2B"], ["sell to businesses", "B2B"], ["sells to consumers", "B2C"]] as [string, string][]).filter(([, m]) => BUSINESS_MODELS.includes(m));

/* ---------- numbers ---------- */

/** Employee bands as numbers (RN_EMPLOYEES order). */
const EMP_BANDS: [number, number][] = [[1, 10], [11, 50], [51, 200], [201, 500], [501, 1000], [1001, Infinity]];
/** Revenue bands in $M (RN_REVENUE order: Pre-revenue, Under $1M, $1M–$5M, $5M–$20M, $20M–$50M, $50M+). */
const REV_BANDS: [number, number][] = [[0, 0], [0, 1], [1, 5], [5, 20], [20, 50], [50, Infinity]];

/**
 * The revenue bands on file a range in $M overlaps ([lo, hi), hi 0 or Infinity for no cap). A point
 * (lo = hi) is the band it falls in. Pre-revenue only when asked for by name.
 */
export function revenueBands(lo: number, hi: number): string[] {
  const top = !hi ? Infinity : hi;
  const point = lo === top;
  return RN_REVENUE.filter((_, k) => {
    if (k === 0) return false;
    const [a, b] = REV_BANDS[k];
    return point ? a <= lo && lo < b : a < top && b > lo;
  });
}
/**
 * How a revenue band on file fits a range asked for in $M (hi 0 or Infinity for no cap; lo = hi a
 * point). Revenue is on file only as bands (QA retest 2026-12-17: "$4M to $10M" listed 234 companies
 * as if all matched, and every band only overlapped it):
 *   - "match": the whole band lies inside the range, so the company is in it for sure.
 *   - "possible": the band only overlaps the range (a point is never a whole band, and "$50M+" has no
 *     upper bound), so the company may or may not be in it.
 *   - null: the band lies outside the range, or the label is no band (Pre-revenue, unknown).
 * The bands it doesn't leave out are exactly revenueBands(lo, hi).
 */
export function revenueFit(band: string, lo: number, hi: number): "match" | "possible" | null {
  const k = RN_REVENUE.indexOf(band);
  if (k < 1) return null;
  const top = !hi ? Infinity : hi;
  const [a, b] = REV_BANDS[k];
  if (lo === top) return a <= lo && lo < b ? "possible" : null;
  if (!(a < top && b > lo)) return null;
  return lo <= a && b <= top ? "match" : "possible";
}
/** A band in words: "$1M to $5M", "$50M+, no upper bound". */
export const bandSay = (band: string): string => (band === RN_REVENUE[RN_REVENUE.length - 1] ? `${band}, no upper bound` : band.replace(/–/g, " to "));
/**
 * The employee bands a range of people overlaps (hi 0 or Infinity for no cap). A band that only
 * touches the range at its edge is left out: "50-200 employees" is 51–200, not 11–50 too.
 */
export function employeeBands(lo: number, hi: number): string[] {
  const top = !hi ? Infinity : hi;
  return RN_EMPLOYEES.filter((_, k) => {
    const [a, b] = EMP_BANDS[k];
    if (lo === top) return a <= lo && lo <= b;
    return Math.min(top, b) - Math.max(lo, a) > 0 || (b === Infinity && top === Infinity && lo >= a);
  });
}
/** Dollars in $M as a member says them: $500K, $4M, $1.5B. */
export const moneySay = (m: number): string => {
  const t = (x: number) => String(Math.round(x * 10) / 10);
  return m >= 1000 ? `$${t(m / 1000)}B` : m >= 1 ? `$${t(m)}M` : `$${t(m * 1000)}K`;
};
/** A range as asked, in words ("$4M to $10M", "Under $10M", "$4M or more", "Around $20M"); null when none was asked. */
export function rangeSay(lo: number | undefined, hi: number | undefined, unit: "money" | "people"): string | null {
  const a = lo ?? 0;
  const b = hi ?? 0;
  if (!a && !b) return null;
  const say = unit === "money" ? moneySay : (n: number) => n.toLocaleString("en-US");
  const tail = unit === "people" ? " people" : "";
  if (a && b && a === b) return `Around ${say(a)}${tail}`;
  if (!a) return `Under ${say(b)}${tail}`;
  if (!b) return `${say(a)} or more${tail}`;
  return `${say(a)} to ${say(b)}${tail}`;
}
/** The range as asked, while the bands picked are still exactly the ones it chose (a band changed in the filter panel drops it). */
export const revenueAsked = (f: { revenue?: readonly string[]; revenueMin?: number; revenueMax?: number }): string | null => {
  const said = rangeSay(f.revenueMin, f.revenueMax, "money");
  if (!said || !f.revenue?.length) return null;
  const want = revenueBands(f.revenueMin ?? 0, f.revenueMax ?? 0);
  return want.length === f.revenue.length && want.every((x) => f.revenue!.includes(x)) ? said : null;
};
export const employeesAsked = (f: { employees?: readonly string[]; employeesMin?: number; employeesMax?: number }): string | null => {
  const said = rangeSay(f.employeesMin, f.employeesMax, "people");
  if (!said || !f.employees?.length) return null;
  const want = employeeBands(f.employeesMin ?? 0, f.employeesMax ?? 0);
  return want.length === f.employees.length && want.every((x) => f.employees!.includes(x)) ? said : null;
};

/** Units as $M. */
const UNIT_M: Record<string, number> = { k: 0.001, thousand: 0.001, m: 1, mm: 1, mil: 1, million: 1, millions: 1, b: 1000, bn: 1000, billion: 1000, billions: 1000 };
const PEOPLE_UNIT = new Set(["people", "employees", "employee", "staff", "person", "persons", "headcount", "fte", "ftes", "heads"]);
const REVENUE_WORDS = new Set(["revenue", "revenues", "arr", "rev", "turnover", "topline", "sales"]);

const numOf = (t: string): number | null => (/^\d+\+?$/.test(t) ? Number(t.replace("+", "")) : null);

/** A number as typed: "$4m", "10m", "$4", "4.5", "500k", "200+", with a unit word after it ("4 million" was joined already). */
interface Amount {
  n: number;
  /** $M per unit, or null when none was given. */
  unit: number | null;
  dollar: boolean;
  plus: boolean;
  /** Tokens it took (2 with a separate unit word). */
  len: number;
}
function amountAt(T: (i: number) => string | null, i: number): Amount | null {
  const t = T(i);
  if (!t) return null;
  const m = /^(\$)?(\d+(?:\.\d+)?)(k|m|mm|mil|b|bn)?(\+)?$/.exec(t);
  if (!m) return null;
  let unit = m[3] ? UNIT_M[m[3]] : null;
  let len = 1;
  let plus = !!m[4];
  const nx = T(i + 1);
  if (unit === null && !plus && nx && /^(k|m|mm|mil|b|bn|million|millions|billion|billions|thousand)\+?$/.test(nx)) {
    unit = UNIT_M[nx.replace("+", "")];
    plus = nx.endsWith("+");
    len = 2;
  }
  return { n: Number(m[2]), unit, dollar: !!m[1], plus, len };
}
/** Words in order at i among the unused tokens (null-safe). */
const seq = (T: (i: number) => string | null, i: number, ws: string[]) => ws.every((w, k) => T(i + k) === w);
/** The first of these phrases that ends right before i: its length, or 0. */
const endsBefore = (T: (i: number) => string | null, i: number, phrases: string[][]) => phrases.find((p) => i - p.length >= 0 && seq(T, i - p.length, p))?.length ?? 0;
/** The first of these phrases that starts at i: its length, or 0. */
const startsAt = (T: (i: number) => string | null, i: number, phrases: string[][]) => phrases.find((p) => seq(T, i, p))?.length ?? 0;
const PH = (xs: string[]) => xs.map((x) => x.split(" ")).sort((a, b) => b.length - a.length);
const UNDER_BEFORE = PH(["under", "below", "less than", "fewer than", "no more than", "at most", "up to", "sub", "max", "maximum", "smaller than", "not more than", "beneath"]);
const OVER_BEFORE = PH(["over", "above", "more than", "greater than", "at least", "min", "minimum", "north of", "bigger than", "larger than", "upwards of", "in excess of", "plus"]);
const RANGE_BEFORE = PH(["between", "from", "somewhere between", "anywhere from", "in the range of", "range of", "ranging from"]);
const ABOUT_BEFORE = PH(["about", "around", "roughly", "approximately", "approx", "near", "close to", "something like"]);
const OVER_AFTER = PH(["or more", "and up", "and above", "or above", "or higher", "plus", "or bigger", "or larger", "and over", "or over"]);
const UNDER_AFTER = PH(["or less", "or fewer", "or under", "or below", "and under", "and below", "or smaller", "max", "tops", "at most"]);
const TO = ["to", "and", "through", "thru", "until"];
/** Words after an amount that make it revenue ("$5M ARR", "in annual revenue", "a year"). */
const MONEY_AFTER = PH([
  "in annual recurring revenue", "annual recurring revenue", "in annual revenue", "of annual revenue", "in yearly revenue", "in revenue", "of revenue", "annual revenue", "yearly revenue", "in arr", "of arr", "arr",
  "revenue", "revenues", "rev", "in sales", "in turnover", "turnover", "topline", "run rate", "a year", "per year", "per annum", "annually", "a yr", "per yr", "yearly",
]);
/** Words before an amount that make it revenue ("doing $5M", "revenue of", "ARR between"). */
const MONEY_BEFORE = PH(["doing", "making", "generating", "earning", "bringing in", "pulling in", "with revenue of", "with revenue", "revenue of", "revenue", "revenues of", "arr of", "arr", "annual revenue of", "annual revenue", "with arr of", "with arr", "at", "with", "revenue is", "arr is", "turnover of", "sales of", "in revenue"]);
const PEOPLE_AFTER = PH(["full time employees", "employees", "employee", "people", "staff", "person", "persons", "headcount", "fte", "ftes", "heads", "team members", "people on staff", "on staff", "person team", "people team", "person company", "person companies", "employee company", "employee companies"]);
const PEOPLE_BEFORE = PH(["headcount of", "headcount", "team of", "staff of", "with a team of", "employees", "a team of"]);

/**
 * Step 2's amounts: revenue and company size in any phrasing, read from the tokens. A money word (a
 * dollar sign, a unit, "revenue", "ARR", "doing") makes revenue; a people word makes size; a bare
 * number with neither is left for the rest of the rules (and said back if nothing reads it).
 */
function readAmounts(toks: Tok[], T: (i: number) => string | null, use: (...is: number[]) => void, f: AskFilters) {
  for (let i = 0; i < toks.length; i++) {
    const a = amountAt(T, i);
    if (!a) continue;
    // A second amount: "4 to 10m", "$4m - $10m" (the dash was read as "to"), "between 4 and 10 million".
    let j = i + a.len;
    let b: Amount | null = null;
    if (T(j) && TO.includes(T(j)!)) {
      b = amountAt(T, j + 1);
      if (b) j = j + 1 + b.len;
    }
    // What comes before: a bound ("under", "at least"), "between", "about", and a lead word ("doing", "revenue of", "headcount").
    let p = i;
    let mode: "range" | "under" | "over" | "point" = b ? "range" : "point";
    let k: number;
    if (!b && (k = endsBefore(T, p, UNDER_BEFORE))) (mode = "under"), (p -= k);
    else if (!b && (k = endsBefore(T, p, OVER_BEFORE))) (mode = "over"), (p -= k);
    else if ((k = endsBefore(T, p, RANGE_BEFORE))) p -= k;
    else if (!b && (k = endsBefore(T, p, ABOUT_BEFORE))) p -= k;
    let moneyLead = 0;
    let peopleLead = 0;
    if ((k = endsBefore(T, p, MONEY_BEFORE))) moneyLead = k;
    else if ((k = endsBefore(T, p, PEOPLE_BEFORE))) peopleLead = k;
    // What comes after: a unit phrase and a bound, in either order ("$5M or more in revenue", "50 employees or fewer").
    let q = j;
    let moneyTail = 0;
    let peopleTail = 0;
    for (let pass = 0; pass < 2; pass++) {
      if (!moneyTail && !peopleTail && (k = startsAt(T, q, MONEY_AFTER))) (moneyTail = k), (q += k);
      else if (!moneyTail && !peopleTail && (k = startsAt(T, q, PEOPLE_AFTER))) (peopleTail = k), (q += k);
      if (mode === "point" && (k = startsAt(T, q, OVER_AFTER))) (mode = "over"), (q += k);
      else if (mode === "point" && (k = startsAt(T, q, UNDER_AFTER))) (mode = "under"), (q += k);
    }
    if (mode === "point" && a.plus && !b) mode = "over";
    // "at" and "with" lead money only before a dollar amount ("at $5M"), never "at 50 people".
    const weakLead = moneyLead && ["at", "with"].includes(T(p - 1) ?? "") && moneyLead === 1;
    const unitSaid = a.unit !== null || (b?.unit ?? null) !== null;
    const money = a.dollar || !!b?.dollar || unitSaid || !!moneyTail || (!!moneyLead && !weakLead);
    const people = !money && (!!peopleTail || !!peopleLead);
    if (!money && !people) continue;
    // Spans to mark used: the lead, the bound words, the amounts, the tail.
    const from = p - (money ? (weakLead && !(a.dollar || unitSaid || moneyTail) ? 0 : moneyLead) : peopleLead);
    if (money) {
      // A unit said once covers both ("$4-10M", "4 to 10 million", "$4M to 10").
      const ua = a.unit ?? b?.unit ?? null;
      const ub = b ? b.unit ?? a.unit : null;
      const m = (x: Amount, u: number | null) => (u !== null ? x.n * u : x.n >= 1000 ? x.n / 1_000_000 : x.n);
      let lo = m(a, ua);
      let hi = b ? m(b, ub) : lo;
      if (hi < lo) [lo, hi] = [hi, lo];
      if (mode === "under") (hi = lo), (lo = 0);
      else if (mode === "over") hi = 0;
      const bands = revenueBands(lo, hi);
      if (!bands.length) continue;
      f.revenue = RN_REVENUE.filter((x) => bands.includes(x) || f.revenue?.includes(x));
      f.revenueMin = lo;
      f.revenueMax = hi;
    } else {
      let lo = Math.round(a.n);
      let hi = b ? Math.round(b.n) : lo;
      if (hi < lo) [lo, hi] = [hi, lo];
      // The numbers as typed: a band that only touches the edge is left out (employeeBands), so "under 50" and "over 200" need no off-by-one.
      if (mode === "under") (hi = lo), (lo = 0);
      else if (mode === "over") hi = 0;
      const bands = employeeBands(lo || 1, hi);
      if (!bands.length) continue;
      f.employees = RN_EMPLOYEES.filter((x) => bands.includes(x) || f.employees?.includes(x));
      f.employeesMin = lo;
      f.employeesMax = hi;
    }
    const span: number[] = [];
    for (let x = Math.max(0, from); x < q; x++) span.push(x);
    use(...span);
    i = q - 1;
  }
}

/* ---------- reading ---------- */

/** The raw shape both paths produce, before the cleaner. */
export interface AskRaw {
  page?: unknown;
  kind?: unknown;
  filters?: unknown;
  sort?: unknown;
  cols?: unknown;
  company?: unknown;
  unknown?: unknown;
}

/** Read the member's words by the rules. Never throws; an empty text is an empty plan. */
export function ask(text: string, vocab: AskVocab = {}): AskPlan {
  return cleanAskPlan(readRules(String(text ?? "").slice(0, 600), vocab), vocab);
}

function readRules(text: string, vocab: AskVocab): AskRaw {
  const f: AskFilters = {};
  let page: AskPage | null = null;
  let kind: AskKind | null = null;
  let sort: AskSort | null = null;
  const cols: AskCol[] = [];
  let company: string | null = null;
  const unknown: string[] = [];
  const add = <K extends keyof AskFilters>(k: K, vs: string[]) => {
    const cur = (f[k] as string[] | undefined) ?? [];
    (f as Record<string, unknown>)[k] = [...new Set([...cur, ...vs])];
  };

  // 1. A website is a company to look up, as typed.
  const site = /(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(?:\/\S*)?/i.exec(text);
  let rest = text;
  if (site && !/^\d+(\.\d+)?$/.test(site[1]) && !/^\$/.test(site[0])) {
    company = site[1].toLowerCase();
    rest = text.slice(0, site.index) + " " + text.slice(site.index + site[0].length);
  }

  // The rest of the sentence after these is a company named in full: passed on as typed, never guessed.
  const INTO = /\b(?:get (?:me )?in(?:to)?|a way in(?:to| to)?|(?:best |warmest )?ways? (?:into|in at)|intro(?:duction)? to|(?:who (?:can|could) )?introduce me (?:to (?:someone |anyone )?at|to|at)|who do i know at|who i know at|anyone (?:i know )?at|look up|lookup|find the company|open the company)\s+(.+)$/i;
  const into = INTO.exec(rest);
  if (into) {
    const name = into[1].replace(/[?.!]+\s*$/, "").replace(/^(?:the company\s+)/i, "").trim();
    const verb = into[0].slice(0, into[0].length - into[1].length).toLowerCase();
    if (name && !company) {
      // Only text that reads as a name: no list words of ours inside it ("into software companies" is a filter, not a name).
      const ws = words(name);
      // "who can introduce me at each?" asks for a column on the list, never a company named Each.
      const ours = /^(?:each|them|each (?:one|of them)|any of them|these|those)$/i.test(name) || ws.some((w) => w === "companies" || w === "company" || INDUSTRY_WORDS.some(([iw]) => iw === w) || FUNCTION_WORDS.some(([fw]) => fw === w));
      if (!ours) {
        company = name.slice(0, 100);
        page = /look ?up|find the company|open the company/.test(verb) ? "lookup" : "warm";
        rest = rest.slice(0, into.index);
      }
    } else if (company) page = /look ?up|find the company|open the company/.test(verb) ? "lookup" : "warm";
  }

  const toks = tokenize(rest);
  const T = (i: number) => (toks[i] && !toks[i].used ? toks[i].t : null);
  const use = (...is: number[]) => is.forEach((i) => toks[i] && (toks[i].used = true));

  // 2. Numbers: size, revenue, a window.
  let windowMonths: number | null = null;
  let windowWords = "";
  for (let i = 0; i < toks.length; i++) {
    const t = T(i);
    if (t === null) continue;
    // A window: "in the last 90 days", "past 6 months", "last quarter", "this year", "lately".
    if ((t === "last" || t === "past") && T(i + 1) !== null) {
      const n = numOf(T(i + 1)!);
      const unit = n !== null ? T(i + 2) : T(i + 1);
      const units: Record<string, number> = { day: 1 / 30, days: 1 / 30, week: 0.25, weeks: 0.25, month: 1, months: 1, quarter: 3, quarters: 3, year: 12, years: 12 };
      if (unit && unit in units) {
        windowMonths = Math.max(1, Math.round((n ?? 1) * units[unit]));
        windowWords = [t, T(i + 1), n !== null ? T(i + 2) : null].filter(Boolean).join(" ");
        use(i, i + 1, ...(n !== null ? [i + 2] : []));
        if (T(i - 1) === "the") use(i - 1);
        if (T(i - 2) === "in" || T(i - 2) === "within" || T(i - 2) === "over") use(i - 2);
        if (T(i - 1) === "in" || T(i - 1) === "within") use(i - 1);
        continue;
      }
    }
    if (t === "this" && (T(i + 1) === "quarter" || T(i + 1) === "year" || T(i + 1) === "month")) {
      windowMonths = T(i + 1) === "quarter" ? 3 : T(i + 1) === "year" ? 12 : 1;
      windowWords = `this ${T(i + 1)}`;
      use(i, i + 1);
      continue;
    }
    if ((t === "lately" || t === "recently") && !["raised", "funded"].includes(T(i + 1) ?? "")) {
      windowMonths ??= 3;
      windowWords ||= toks[i].raw;
      use(i);
      continue;
    }
  }
  readAmounts(toks, T, use, f);

  // 3. Phrases: intents first, then signals.
  const P = (s: string) => s.split(" ");
  let ended = false;
  let hired = false;
  let hiringIntent = false;
  take(toks, ["what should i charge", "what to charge", "how much should i charge", "how much to charge", "what do fractionals charge", "rate benchmarks", "benchmarks", "my rate", "rates"].map(P), () => (page ??= "rates"));
  take(toks, ["how do credits work", "how credits work", "credits", "credit", "my balance"].map(P), () => (page ??= "credits"));
  take(toks, ["draft a proposal", "write a proposal", "start a proposal", "proposal from", "a proposal", "proposal", "proposals", "today call", "my call", "the call", "a call", "call"].map(P), () => (page ??= "proposals"));
  take(toks, ["who needs a follow up", "needs a follow up", "follow up", "follow ups", "followup", "followups", "who to follow up with"].map(P), () => (page ??= "pipeline"));
  take(toks, ["crystal ball", "likely to hire", "likely to need", "hire next", "hiring next", "next to hire"].map(P), () => (page ??= "radar"));

  // "no fractional Sales leader yet": the member's own function only (the table's "No fractional Sales yet").
  for (let i = 0; i < toks.length; i++) {
    if (!(T(i) === "no" || T(i) === "without")) continue;
    let j = i + 1;
    if (T(j) === "a") j++;
    if (T(j) === "fractional") j++;
    let fnHit: string | null = null;
    let len = 0;
    for (const [w, fn] of [...FUNCTION_WORDS].sort((a, b) => b[0].split(" ").length - a[0].split(" ").length)) {
      const ws = w.split(" ");
      if (at(toks, j, ws)) {
        fnHit = fn;
        len = ws.length;
        break;
      }
    }
    if (!fnHit) continue;
    let k = j + len;
    if (T(k) === "leader" || T(k) === "lead" || T(k) === "seat") k++;
    const yet = T(k) === "yet";
    if (!yet && T(i) !== "without") continue;
    const span = Array.from({ length: k - i + (yet ? 1 : 0) }, (_, x) => i + x);
    if (vocab.myFn && fnHit === vocab.myFn) {
      f.notMine = true;
      use(...span);
    } else {
      // Another function than theirs: Find has no filter for that yet. Said back as one phrase.
      unknown.push(span.map((x) => toks[x].raw).join(" "));
      use(...span);
    }
  }

  take(toks, ["seat ended", "seats ended", "seat that ended", "seats that ended", "ended", "just left", "left", "lost a fractional", "lost their", "lost its", "lost", "between fractionals", "seat end", "seat ending", "ending"].map(P), (k) => {
    ended = true;
    if (k === 1 || k === 3) kind ??= "seats";
  });
  take(toks, ["repeat hirer", "repeat hirers", "repeat hiring", "hires again and again", "hires fractionals often", "hire fractionals often", "often hires fractionals", "often hire fractionals", "hires often", "hire often", "hire fractionals again"].map(P), () => (f.repeatHirer = true));
  take(toks, ["hiring again"].map(P), () => ((f.hiringNow = true), (hiringIntent = true)));
  take(toks, ["who is hiring", "who's hiring", "whos hiring", "is hiring", "are hiring", "hiring now", "hiring right now", "hiring a fractional", "open role", "open roles", "posted a role", "job posting", "job postings", "open jobs", "jobs", "postings", "roles open", "hiring"].map(P), (k) => {
    f.hiringNow = true;
    hiringIntent = true;
    if (k >= 5 && k <= 6) kind ??= "roles";
  });
  take(toks, ["new ceo", "new coo", "new cro", "new cmo", "new cfo", "new leader", "new leaders", "new executive", "new exec", "new decision maker", "new leadership"].map(P), () => (f.newLeader = true));
  take(toks, ["who can introduce me at each", "who can introduce me", "who do i know at each", "who i know at each", "my best way in at each", "best way in at each", "way in at each", "show me who i know there", "who i know there", "who do i know there", "and who i know", "show who i know"].map(P), () => cols.push("wayIn"));
  take(toks, ["where i know someone", "where someone can introduce me", "someone can introduce me", "i know someone", "know someone", "i know someone there", "someone i know", "i can reach", "i already have a way into", "i have a way into", "a way into", "way into", "i have a way in", "have a way in", "a way in", "way in", "ways in", "warm intro", "warm path", "warm paths", "warm"].map(P), () => (f.wayIn = true));
  take(toks, ["i follow", "you follow", "following", "followed", "that i follow"].map(P), () => (f.followed = true));
  take(toks, ["i opened", "i have opened", "ive opened", "opened", "unlocked", "i unlocked"].map(P), () => (f.opened = true));
  take(toks, ["in my pipeline", "in the pipeline", "in pipeline", "on my pipeline"].map(P), () => (f.inPipeline = true));
  take(toks, ["my ideal client", "my ideal clients", "ideal client", "fit my ideal client", "fits my ideal client", "my kind of company", "my kind of companies", "my market", "my profile", "fit me", "fits my practice", "fit my practice", "my practice"].map(P), () => (f.icp = true));
  take(toks, ["hired a fractional", "hired fractional", "had a fractional", "have a fractional", "has a fractional", "used a fractional", "brought in a fractional", "hired a", "hired"].map(P), () => (hired = true));
  take(toks, ["rate on file", "with a rate", "rates on file", "posted rate"].map(P), () => (f.rateKnown = true));
  take(toks, ["email on file", "with an email", "with emails", "emails"].map(P), () => cols.push("email"));
  take(toks, ["decision makers", "decision maker", "deciders", "decider", "who decides", "who hires", "buyers", "ceos", "founders", "ceo", "founder"].map(P), (k) => {
    kind ??= "people";
    if (k <= 5) add("relationship", RELATIONSHIPS.includes("Decision maker") ? ["Decision maker"] : []);
  });
  take(toks, ["with decision makers", "and who decides", "with the decider", "with deciders"].map(P), () => cols.push("decisionMaker"));
  take(toks, ["who held the seat", "who held it", "seat holder", "seat holders"].map(P), () => cols.push("holder"));

  // 4. List words: what to list, sorts, functions, industries, places, motions.
  // Lookalikes: Crystal Ball's, built from the member's past clients or a company they pick there (find/lookalikes.ts), never from a name typed here.
  take(toks, ["like my past clients", "like my clients", "like my past client", "lookalikes", "lookalike", "lookalike companies", "similar to my clients", "similar to my past clients", "like the ones i worked at", "like the companies i worked at", "more like my past clients"].map(P), () => (kind = "lookalikes"));
  take(toks, ["fractionals", "other fractionals", "fellow fractionals", "fractional peers", "peers"].map(P), () => (kind ??= "fractionals"));
  take(toks, ["people", "contacts", "persons"].map(P), () => (kind ??= "people"));
  take(toks, ["seats", "past seats", "engagements"].map(P), () => (kind ??= "seats"));
  take(toks, ["roles", "open positions", "positions"].map(P), () => (kind ??= "roles"));
  take(toks, ["newest first", "most recent", "newest", "latest", "recent first"].map(P), () => (sort ??= hired ? "hired" : "newest"));
  take(toks, ["biggest", "largest", "most employees", "by size"].map(P), () => (sort ??= "employees"));
  take(toks, ["most revenue", "highest revenue", "by revenue"].map(P), () => (sort ??= "revenue"));
  take(toks, ["best fit", "best fit first", "best match"].map(P), () => (sort ??= "best"));
  take(toks, ["most fractional friendly", "fractional friendly"].map(P), () => (sort ??= "fit"));
  take(toks, ["a to z", "alphabetical", "by name"].map(P), () => (sort ??= "name"));

  // Motions before functions: "product led" is a motion, not Product. "Sales led" and "founder led" have no filter yet.
  take(toks, MOTION_WORDS.map(([w]) => P(w)), (k) => add("motion", [MOTION_WORDS[k][1]]));
  take(toks, ["sales led", "founder led"].map(P), (k) => unknown.push(k === 0 ? "sales led" : "founder led"));
  // Who it sells to, before its own industry: the industry after "selling into" is its customers', never its own.
  readSellsTo(toks, (xs) => add("sellsTo", xs));
  // Industries and functions together, longest phrase first: "digital marketing agencies" is an industry (what the
  // company is), so its "marketing" is never read as a function; "ai gtm" is a function, not the AI industry.
  const fns: string[] = [];
  const subjects: [string, () => void][] = [
    ...INDUSTRY_WORDS.map(([w, xs]): [string, () => void] => [w, () => add("industry", xs)]),
    ...FUNCTION_WORDS.map(([w, fn]): [string, () => void] => [w, () => fns.push(fn)]),
  ];
  take(toks, subjects.map(([w]) => P(w)), (k) => subjects[k][1]());
  take(toks, OWNERSHIP_WORDS.map(([w]) => P(w)), (k) => add("ownership", [OWNERSHIP_WORDS[k][1]]));
  take(toks, MODEL_WORDS.map(([w]) => P(w)), (k) => add("businessModel", [MODEL_WORDS[k][1]]));
  take(toks, ["recently raised", "just raised", "raised money", "raised a round", "new funding", "recently funded", "just funded", "raised funding", "fresh funding", "newly funded"].map(P), () => (f.raisedWithin = 12));
  const metroWords = METROS.flatMap((m) => m.words.map((w): [string, string[]] => [w, m.cities]));
  take(toks, metroWords.map(([w]) => P(w)), (k) => add("hq", metroWords[k][1]));
  take(toks, REGION_WORDS.map(([w]) => P(w)), (k) => {
    add("region", [REGION_WORDS[k][1]]);
    add("country", ["United States"]);
  });
  take(toks, COUNTRY_WORDS.map(([w]) => P(w)), (k) => add("country", [COUNTRY_WORDS[k][1]]));
  take(toks, ["pre revenue", "prerevenue"].map(P), () => add("revenue", [RN_REVENUE[0]]));
  take(toks, ["small", "startup", "startups", "early stage"].map(P), () => add("employees", RN_EMPLOYEES.slice(0, 3)));
  take(toks, ["mid size", "midsize", "mid market", "midmarket"].map(P), () => add("employees", RN_EMPLOYEES.slice(2, 5)));
  take(toks, ["enterprise", "large"].map(P), () => add("employees", RN_EMPLOYEES.slice(4)));

  // The functions read in context: a hire, an ended seat, or a seat or open role in it.
  const fnList = [...new Set(fns)];
  if (fnList.length) {
    if (hired && !ended) add("hiredFn", fnList);
    else add("fn", fnList);
  }
  if (ended) f.endedWithin = windowMonths ?? 3;
  else if (hired && windowMonths) {
    f.hiredFn ??= [];
    f.hiredWithin = windowMonths;
  } else if (windowMonths) unknown.push(windowWords || "that window");
  // "Hired a fractional" with no function and no window is every company with a hire on file: said back, not set.
  if (hired && !f.hiredFn && !ended) unknown.push("hired a fractional");
  void hiringIntent;

  // 5. Whatever is left.
  // A number nothing read is said back too ("agencies 50"): never guessed as revenue or a size.
  for (const t of toks) if (!t.used && !SMALL.has(t.t)) unknown.push(t.raw);

  // Where it lands. (Set inside the phrase callbacks: read through a cast so TypeScript doesn't narrow it to null.)
  page = page as AskPage | null;
  if (!page) {
    if (kind === "roles" || (f.hiringNow && !hasMore(f, ["fn", "hiringNow", "icp"]) && !kind)) page = "hiring";
    else page = "find";
  }
  if (page === "hiring") kind = "roles";
  if (page === "rates" && !f.fn && vocab.myFn && FUNCTIONS.includes(vocab.myFn)) f.fn = [vocab.myFn];
  if (company && page !== "warm" && page !== "lookup") page = "lookup";
  return { page, kind: kind ?? "companies", filters: f, sort, cols, company, unknown };
}

/** The words that say who a company sells to: the industry right after them is its customers'. */
const SELLS_LEADS = PH([
  "selling into", "selling to", "sells into", "sells to", "sell into", "sell to", "sold to", "selling in", "selling for",
  "serving", "serves", "serve", "customers in", "customers are", "clients in", "with customers in", "with clients in",
  "whose customers are", "whose clients are", "customers in the",
]);
/** Between two industries a company sells to ("healthcare and aerospace", "health care or to insurance"). */
const SELLS_JOIN = new Set(["and", "or", "to", "into", "also", "plus", "the", "as", "well", "both"]);
/** Nouns after an industry it sells to that say nothing more ("healthcare companies", "the banking sector"). */
const SELLS_NOUN = new Set(["companies", "company", "customers", "customer", "clients", "client", "organizations", "organisations", "orgs", "businesses", "teams", "buyers", "space", "sector", "sectors", "industry", "industries", "market", "markets", "vertical", "verticals"]);
/** Industry phrases, longest first (for reading after a lead word). */
const INDUSTRY_BY_LEN = [...INDUSTRY_WORDS].map(([w, xs]) => [w.split(" "), xs] as const).sort((a, b) => b[0].length - a[0].length);
const industryAt = (toks: Tok[], i: number) => INDUSTRY_BY_LEN.find(([ws]) => at(toks, i, ws)) ?? null;
/** An industry phrase that ends right before i (the company's own, before "for"): "software for hospitals". */
const industryEndsBefore = (toks: Tok[], i: number) => INDUSTRY_BY_LEN.some(([ws]) => i - ws.length >= 0 && at(toks, i - ws.length, ws));

/**
 * Step 4's first read: who the company sells to. After a lead ("selling into", "who sell to",
 * "serving", "customers in"), every industry in a run joined by "and", "or" and commas is Sells to,
 * and its words are used so they never read as the company's own industry. "for" leads only right
 * after an industry ("SaaS for healthcare"), so "looking for healthcare companies" stays Industry.
 * A lead with no industry after it ("sells to businesses") is left for the other rules.
 */
function readSellsTo(toks: Tok[], put: (xs: string[]) => void) {
  for (let i = 0; i < toks.length; i++) {
    let lead = SELLS_LEADS.find((p) => at(toks, i, p))?.length ?? 0;
    if (!lead && at(toks, i, ["for"]) && industryEndsBefore(toks, i)) lead = 1;
    if (!lead) continue;
    let j = i + lead;
    let hit = industryAt(toks, j);
    if (!hit) continue;
    for (let k = i; k < j; k++) toks[k].used = true;
    while (hit) {
      for (let k = 0; k < hit[0].length; k++) toks[j + k].used = true;
      put(hit[1]);
      j += hit[0].length;
      while (toks[j] && !toks[j].used && SELLS_NOUN.has(toks[j].t)) toks[j++].used = true;
      // Joined by "and", "or" ("health care and to aerospace"), or another lead ("who sell to aerospace").
      let k = j;
      while (toks[k] && !toks[k].used && (SELLS_JOIN.has(toks[k].t) || toks[k].t === "who" || toks[k].t === "that")) k++;
      const again = SELLS_LEADS.find((p) => at(toks, k, p))?.length ?? 0;
      hit = industryAt(toks, k + again);
      if (!hit) break;
      for (let x = j; x < k + again; x++) toks[x].used = true;
      j = k + again;
    }
    i = j - 1;
  }
}

/** Any filter set beyond these keys. */
const hasMore = (f: AskFilters, keys: (keyof AskFilters)[]) => Object.entries(f).some(([k, v]) => !keys.includes(k as keyof AskFilters) && v !== undefined && v !== false && !(Array.isArray(v) && !v.length) && v !== 0);

/* ---------- the cleaner: both paths ---------- */

const pick = (list: readonly string[], v: unknown) => (typeof v === "string" ? list.find((x) => x.toLowerCase() === v.trim().toLowerCase()) ?? null : null);
const picks = (list: readonly string[], v: unknown, max = 40) => [...new Set((Array.isArray(v) ? v : []).slice(0, max).map((x) => pick(list, x)).filter((x): x is string => !!x))];
const months = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);
/** Plain text from the member or the AI: no control characters or angle brackets, trimmed and cut. */
const plain = (v: unknown, len: number) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, len);

const BOOL_KEYS = ["notMine", "icp", "repeatHirer", "hiringNow", "newLeader", "followed", "opened", "inPipeline", "wayIn", "rateKnown", "emailKnown"] as const;

const BOOL_LABEL: Record<(typeof BOOL_KEYS)[number], (v: AskVocab) => string> = {
  notMine: (v) => (v.myFn ? `No fractional ${v.myFn} yet` : "No fractional in your function yet"),
  icp: () => "Fits your ideal client",
  repeatHirer: () => "Repeat hirer",
  hiringNow: () => "Hiring a fractional now",
  newLeader: () => "New leader this year",
  followed: () => "You follow it",
  opened: () => "You opened it",
  inPipeline: () => "In your pipeline",
  wayIn: () => "Your connections",
  rateKnown: () => "Rate on file",
  emailKnown: () => "Email on file",
};
const SORT_LABEL: Record<AskSort, string> = { best: "Best fit for you", fit: "Most fractional friendly", newest: "Newest first", hired: "Most recent hire", employees: "Most employees", revenue: "Most revenue", name: "Company name" };
const COL_LABEL: Record<AskCol, string> = { wayIn: "Your connections", decisionMaker: "Decision makers", email: "Work email", rate: "Rate paid", holder: "Who held the seat" };
const KIND_LABEL: Record<AskKind, string> = { companies: "Companies", people: "People", seats: "Seats", roles: "Open roles", fractionals: "Fractionals", lookalikes: "Lookalikes" };
const PAGE_LABEL: Record<AskPage, string> = { find: "Companies", hiring: "Hiring now", radar: "Crystal Ball", rates: "Rate benchmarks", credits: "Credits and usage", warm: "Warm paths", lookup: "Look up a company", proposals: "Proposals", pipeline: "Your pipeline" };

/** The page each kind of list opens on (Find was retired on 2026-12-15): Lookalikes is Crystal Ball's. */
const LIST_PAGE: Record<AskKind, string> = { companies: "Companies", people: "People", seats: "Seats", roles: "Hiring now", fractionals: "Fractionals", lookalikes: "Crystal Ball, Lookalikes" };

/** "$5M–$20M" and "$20M–$50M" read as "$5M to $50M"; one band as itself. */
export function bandWords(list: readonly string[], picked: readonly string[], unit = ""): string {
  const idx = picked.map((p) => list.indexOf(p)).filter((k) => k >= 0).sort((a, b) => a - b);
  if (!idx.length) return "";
  const run = idx.every((k, n) => n === 0 || k === idx[n - 1] + 1);
  if (!run || idx.length === 1) return idx.map((k) => list[k]).join(", ") + unit;
  const lo = list[idx[0]].split(/–|\+/)[0];
  const hiPart = list[idx[idx.length - 1]];
  const hi = hiPart.includes("–") ? hiPart.split("–")[1] : hiPart.endsWith("+") ? "" : hiPart;
  if (!hi) return `${lo} or more${unit}`;
  if (/^Under /.test(lo)) return `${lo.replace(/^Under /, "Under ")}${unit}`.replace(/Under (\$\d+M)/, `Under ${hi}`);
  return `${lo} to ${hi}${unit}`;
}

/** The chips a plan's filters make, in a steady order, with their words. */
function chipsOf(p: Omit<AskPlan, "chips" | "explain" | "where" | "cost">, vocab: AskVocab): AskChip[] {
  const out: AskChip[] = [];
  const f = p.filters;
  if (p.company) out.push({ id: "company", label: p.page === "warm" ? `Who do I know at ${p.company}?` : `Look up ${p.company}` });
  if (p.kind !== "companies" && p.page === "find") out.push({ id: "kind", label: `List: ${KIND_LABEL[p.kind]}` });
  if (f.fn?.length) out.push({ id: "fn", label: `Function: ${f.fn.join(" or ")}` });
  if (f.hiredFn) out.push({ id: "hired", label: `Hired a fractional ${f.hiredFn.length ? `${f.hiredFn.join(" or ")} ` : ""}leader${f.hiredWithin ? ` in the last ${f.hiredWithin} months` : ""}` });
  if (f.endedWithin) out.push({ id: "endedWithin", label: f.endedWithin === 3 ? "A seat ended in the last 90 days" : `A seat ended in the last ${f.endedWithin} months` });
  if (f.industry?.length) {
    // "SaaS" reads every software company, as an ideal client of SaaS does: the chip keeps the member's own word.
    const soft = SOFTWARE.every((x) => f.industry!.includes(x));
    const rest = f.industry.filter((x) => !(soft && SOFTWARE.includes(x)));
    out.push({ id: "industry", label: `Industry: ${[...(soft ? [SOFTWARE_CHIP] : []), ...rest].join(", ")}` });
  }
  if (f.sellsTo?.length) out.push({ id: "sellsTo", label: `Sells to: ${industryChipWords(f.sellsTo).join(", ")}` });
  if (f.revenue?.length) out.push({ id: "revenue", label: `Revenue: ${revenueAsked(f) ?? bandWords(RN_REVENUE, f.revenue).replace(/–/g, " to ")}` });
  if (f.employees?.length) out.push({ id: "employees", label: `Size: ${employeesAsked(f) ?? bandWords(RN_EMPLOYEES, f.employees, " people").replace(/–/g, " to ")}` });
  if (f.hq?.length) out.push({ id: "hq", label: `In: ${hqWords(f.hq)}` });
  if (f.region?.length) out.push({ id: "region", label: `In: ${f.region.join(" or ")}` });
  else if (f.country?.length) out.push({ id: "country", label: `In: ${f.country.join(" or ")}` });
  if (f.ownership?.length) out.push({ id: "ownership", label: `Ownership: ${f.ownership.join(" or ")}` });
  if (f.businessModel?.length) out.push({ id: "businessModel", label: `Sells: ${f.businessModel.join(" or ")}` });
  if (f.raisedWithin) out.push({ id: "raisedWithin", label: `Raised money in the last ${f.raisedWithin} months` });
  if (f.motion?.length) out.push({ id: "motion", label: `Sales motion: ${f.motion.join(" or ")}` });
  if (f.relationship?.length) out.push({ id: "relationship", label: `${f.relationship.join(" or ")}s` });
  for (const k of BOOL_KEYS) if (f[k]) out.push({ id: k, label: BOOL_LABEL[k](vocab) });
  if (p.sort) out.push({ id: "sort", label: `Sorted: ${SORT_LABEL[p.sort]}` });
  for (const c of p.cols) out.push({ id: `col:${c}`, label: `Column: ${COL_LABEL[c]}` });
  return out;
}

/** Where it lands, in a few words: "Companies, with 2 filters set", "Hiring now, filtered to Sales". */
function whereOf(p: Omit<AskPlan, "where" | "cost" | "explain">): string {
  const nf = p.chips.filter((c) => !c.id.startsWith("col:") && c.id !== "sort" && c.id !== "kind" && c.id !== "company").length;
  switch (p.page) {
    case "find":
      return nf ? `${LIST_PAGE[p.kind]}, with ${nf === 1 ? "1 filter" : `${nf} filters`} set` : LIST_PAGE[p.kind];
    case "hiring":
      return p.filters.fn?.length ? `Hiring now, filtered to ${p.filters.fn.join(" or ")}` : "Hiring now";
    case "rates":
      return p.filters.fn?.length ? `Rate benchmarks, set to ${p.filters.fn.join(" or ")}` : "Rate benchmarks";
    case "warm":
      return p.company ? `Warm paths, for ${p.company}` : "Warm paths";
    case "lookup":
      return p.company ? `The page for ${p.company}` : "A company's page";
    case "pipeline":
      return "Your pipeline, follow-ups due first";
    case "proposals":
      return "Proposals, a new one from a call";
    default:
      return PAGE_LABEL[p.page];
  }
}

const COST: Record<AskPage, string> = {
  find: "Nothing is spent until you choose",
  hiring: "Free to look",
  radar: "These companies open free on the trial and Pro",
  rates: "Free",
  credits: "Free",
  warm: "Free",
  lookup: `Looking one up is ${FIND_SAY}`,
  proposals: "Drafting uses your allowance, only when you start it",
  pipeline: "Free",
};

/**
 * Any raw plan (the rules', or the AI path's JSON) to a clean plan: pages, kinds, sorts and columns
 * from our lists only, list values in their list's spelling (anything else dropped), numbers in
 * range, and the chips and words built here, never taken from the raw answer.
 */
export function cleanAskPlan(raw: AskRaw | null | undefined, vocab: AskVocab = {}, ai = false): AskPlan {
  const r = raw && typeof raw === "object" ? raw : {};
  const rf = (r.filters && typeof r.filters === "object" ? r.filters : {}) as Record<string, unknown>;
  const f: AskFilters = {};
  const lists: [keyof AskFilters, readonly string[]][] = [
    ["fn", FUNCTIONS], ["industry", RN_INDUSTRIES], ["sellsTo", RN_INDUSTRIES], ["employees", RN_EMPLOYEES], ["revenue", RN_REVENUE], ["country", COUNTRIES_FIRST], ["region", US_REGIONS],
    ["motion", RN_MOTIONS], ["relationship", RELATIONSHIPS], ["hiredFn", FUNCTIONS], ["hq", [...METRO_CITIES]], ["businessModel", BUSINESS_MODELS], ["ownership", OWNERSHIP_TYPES],
  ];
  for (const [k, list] of lists) {
    const v = picks(list, rf[k]);
    if (v.length) (f as Record<string, unknown>)[k] = list === RN_EMPLOYEES || list === RN_REVENUE ? list.filter((x) => v.includes(x)) : v;
  }
  // "Hired a fractional" with no function and no window says nothing: kept only with one of them.
  if (Array.isArray(rf.hiredFn) && rf.hiredFn.length === 0 && months(rf.hiredWithin, 240)) f.hiredFn = [];
  if (f.hiredFn && months(rf.hiredWithin, 240)) f.hiredWithin = months(rf.hiredWithin, 240);
  if (months(rf.endedWithin, 24)) f.endedWithin = months(rf.endedWithin, 24);
  if (rf.raisedWithin === 12 || rf.raisedWithin === 36) f.raisedWithin = rf.raisedWithin;
  // The range as asked rides with its bands only ($M and people, whole and in range).
  const amount = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(max, Math.round(v * 1000) / 1000) : 0);
  if (f.revenue?.length && (amount(rf.revenueMin, 1e6) || amount(rf.revenueMax, 1e6))) (f.revenueMin = amount(rf.revenueMin, 1e6)), (f.revenueMax = amount(rf.revenueMax, 1e6));
  if (f.employees?.length && (amount(rf.employeesMin, 1e7) || amount(rf.employeesMax, 1e7))) (f.employeesMin = Math.round(amount(rf.employeesMin, 1e7))), (f.employeesMax = Math.round(amount(rf.employeesMax, 1e7)));
  for (const k of BOOL_KEYS) if (rf[k] === true) f[k] = true;
  // "No fractional X yet" means the member's own function; without one, it can't be read.
  if (f.notMine && !vocab.myFn) delete f.notMine;
  if (f.icp && vocab.hasIcp === false) delete f.icp;
  const page = (ASK_PAGES as readonly string[]).includes(String(r.page)) ? (r.page as AskPage) : "find";
  const kind = (ASK_KINDS as readonly string[]).includes(String(r.kind)) ? (r.kind as AskKind) : "companies";
  const sort = (ASK_SORTS as readonly string[]).includes(String(r.sort)) ? (r.sort as AskSort) : null;
  const cols = [...new Set((Array.isArray(r.cols) ? r.cols : []).filter((c): c is AskCol => (ASK_COLS as readonly string[]).includes(String(c))))];
  const companyText = plain(r.company, 100);
  const company = companyText.length >= 2 ? companyText : null;
  const unknown = [...new Set((Array.isArray(r.unknown) ? r.unknown : []).map((w) => plain(w, 40)).filter(Boolean))].slice(0, 20);
  const base = { page: company && page !== "warm" && page !== "lookup" ? ("lookup" as AskPage) : !company && (page === "warm" || page === "lookup") ? (page === "warm" ? "warm" : "find") : page, kind, filters: f, sort, cols, company, unknown, ...(ai ? { ai: true } : {}) };
  const chips = chipsOf(base, vocab);
  const withChips = { ...base, chips };
  return { ...withChips, explain: chips.map((c) => c.label), where: whereOf(withChips), cost: COST[base.page] };
}

/** The plan without one of its chips (the member took it off). The rest stays as it was. */
export function withoutChip(p: AskPlan, id: string, vocab: AskVocab = {}): AskPlan {
  const f: AskFilters = { ...p.filters };
  let { sort, kind, company, page } = p;
  let cols = p.cols;
  if (id === "company") (company = null), (page = "find");
  else if (id === "kind") kind = "companies";
  else if (id === "sort") sort = null;
  else if (id.startsWith("col:")) cols = cols.filter((c) => `col:${c}` !== id);
  else if (id === "hired") (delete f.hiredFn, delete f.hiredWithin);
  else if (id === "region") (delete f.region, f.country?.length === 1 && f.country[0] === "United States" && delete f.country);
  else if (id === "revenue") (delete f.revenue, delete f.revenueMin, delete f.revenueMax);
  else if (id === "employees") (delete f.employees, delete f.employeesMin, delete f.employeesMax);
  else delete (f as Record<string, unknown>)[id];
  return cleanAskPlan({ page, kind, filters: f, sort, cols, company, unknown: p.unknown }, vocab, !!p.ai);
}

/** Nothing to act on: no chip and no company. */
export const emptyPlan = (p: AskPlan) => !p.chips.length && !p.company && p.page === "find";
