/**
 * How a company sells, read from its own website: who it sells to (up to three industries), how
 * big its customers are, its business model and its sales motion. Pure rules on the pages the
 * daily About read already holds (lib/about/run.ts: the homepage, and at most EXTRA_PAGES more it
 * links to, a pricing page and an industries or customers page). No AI, nothing sent anywhere.
 *
 * Conservative on purpose. A value is written only on a nav or heading level mention (an
 * industries menu, "Solutions > Healthcare", a heading like "Trusted by hospitals", a "Start
 * free" button) or on two independent mentions in the text (two different blocks, or two pages).
 * Mixed signals say nothing. Deal size and sales cycle are never read from a website.
 *
 * What comes out is stored as system facts by "website" (lib/table.ts saveAbout): "From the
 * company's website, checked Nov 24". Nobody earns for them, a member's own fact always wins,
 * and they are confirmed or reported like any other fact.
 */
import { BUSINESS_MODELS, CUSTOMER_SIZES, RN_INDUSTRIES, RN_MOTIONS, SELLS_TO_MAX } from "../tableFields";
import { cleanText, titleOf } from "./extract";
import { SITE_SELL_FIELDS, type SellFacts, type SiteSellField } from "./types";

export { SITE_SELL_FIELDS, type SellFacts, type SiteSellField };
export const NO_SELL_FACTS: SellFacts = { sellsTo: [], customerSize: null, businessModel: null, motion: null };

export type SellPageKind = "home" | "pricing" | "industries" | "customers";
export interface SellPage {
  kind: SellPageKind;
  url: string;
  html: string;
}

/** Pages read besides the homepage: one pricing page, one industries (else customers) page. */
export const EXTRA_PAGES = 2;

/* ---------- the synonyms table ---------- */

/**
 * One industry on the list (RN_INDUSTRIES), the customers that name it in a sentence ("for health
 * systems") and the label it has in an industries menu ("Healthcare"). A label is short and broad,
 * so it only counts where the page says it is listing industries (industryLabels).
 */
interface Synonyms {
  ind: string;
  prose: string;
  label?: string;
}
const SYNONYMS: Synonyms[] = [
  { ind: "Healthcare Providers & Health Systems", prose: "(?<!(?:animal|veterinary|vet) )hospitals?|health ?systems?|healthcare systems|(?<!(?:animal|veterinary|vet) )clinics|physician (?:groups?|practices?)|medical (?:groups?|practices?)|dental practices?|healthcare providers?|care providers?|provider (?:organizations?|groups?)|providers and payers|payers and providers|healthcare organizations?", label: "health ?care|health ?care providers?|health systems?|hospitals?(?: (?:and|&) health systems?)?|providers?|medical practices?|dental|clinics" },
  { ind: "Pharma & Biotech", prose: "pharma(?:ceutical)?(?: companies| manufacturers)?|pharmaceuticals|biotechs?|biotech companies|biopharma(?: companies)?|life sciences? (?:companies|organizations|teams)|drug (?:developers|makers)|clinical trial sponsors?|sponsors and cros|cros and sponsors", label: "life sciences?|pharma(?:ceuticals?)?|biotech(?:nology)?|biopharma|pharma (?:and|&) biotech|pharma (?:and|&) life sciences?" },
  { ind: "Insurance & Health Plans", prose: "health plans?|payers|insurers|insurance (?:carriers|companies|agencies|agents|brokers)|carriers and mgas|mgas", label: "insurance|payers?|health plans?|insurers|insurance (?:carriers|agencies)" },
  { ind: "Medical Devices & Diagnostics", prose: "medical device (?:companies|manufacturers|makers)|medtech companies|diagnostics (?:companies|labs)|device manufacturers", label: "medical devices?|medtech|diagnostics|medical devices? (?:and|&) diagnostics" },
  { ind: "Veterinary & Animal Health", prose: "veterinarians|veterinary (?:clinics|practices|hospitals)|vet (?:clinics|practices)|animal hospitals", label: "veterinary|animal health" },
  { ind: "Banking & Credit Unions", prose: "(?<!(?:food|blood|power|data|river|piggy|memory) )banks|credit unions?|community banks|financial institutions", label: "banking|banks|credit unions?|banks (?:and|&) credit unions|financial services|financial institutions" },
  { ind: "Wealth Management & Advisory", prose: "wealth managers?|financial advisors?|rias|advisory firms|wealth management firms", label: "wealth management|financial advisors?|rias|asset management" },
  { ind: "Private Equity & Venture Capital", prose: "private equity firms|pe firms|venture capital firms|vc firms|venture capitalists|private equity and venture capital", label: "private equity|venture capital|private equity (?:and|&) venture capital|pe (?:and|&) vc" },
  { ind: "Mortgage & Lending", prose: "mortgage (?:lenders|brokers|companies)|lenders|loan officers", label: "mortgage|lending|lenders|mortgage (?:and|&) lending" },
  { ind: "Accounting & Tax", prose: "accountants|accounting firms|cpas|cpa firms|bookkeepers|tax (?:firms|professionals|preparers)", label: "accounting|accountants|accounting firms|accounting (?:and|&) tax|cpa firms" },
  { ind: "Fintech", prose: "fintechs|fintech companies", label: "fintech" },
  { ind: "Restaurants", prose: "restaurants|restaurant (?:groups|operators|owners|chains)|restaurateurs", label: "restaurants?|food service|quick service|qsr" },
  { ind: "Hotels & Resorts", prose: "hotels|resorts|hoteliers|hotel (?:groups|operators|owners)", label: "hotels?|hospitality|hotels (?:and|&) resorts" },
  { ind: "Law Firms & Legal Departments", prose: "law firms?|legal (?:teams|departments)|attorneys|lawyers|in-house counsel", label: "legal|law firms?|legal teams" },
  { ind: "K-12 Schools & Districts", prose: "school districts?|k-?12 schools?|schools and districts|k-?12 (?:districts|educators)", label: "k-?12|school districts?|schools" },
  { ind: "Higher Education", prose: "universities|colleges|higher education institutions|colleges and universities", label: "higher education|higher ed|universities|colleges (?:and|&) universities" },
  { ind: "Brick & Mortar Retail", prose: "(?<!online )retailers|retail (?:stores|chains|brands)|brick[- ]and[- ]mortar (?:stores|retailers)|grocers|store owners", label: "retail|retailers|grocery" },
  { ind: "E-Commerce & D2C", prose: "e-?commerce (?:brands|merchants|stores|businesses|companies|teams)|online (?:stores|merchants|retailers|sellers)|d2c brands|dtc brands|shopify (?:stores|merchants|brands)|direct[- ]to[- ]consumer brands", label: "e-?commerce|d2c|dtc|online retail|e-?commerce (?:and|&) d2c" },
  { ind: "Consumer Goods & CPG (Non-Food)", prose: "cpg (?:brands|companies)|consumer goods (?:brands|companies)|consumer brands", label: "cpg|consumer goods|consumer packaged goods|consumer products" },
  { ind: "Industrial Manufacturing", prose: "(?<!(?:device|pharmaceutical|drug|aerospace|automotive|auto|equipment|contract) )manufacturers|manufacturing (?:companies|plants|teams)|factories|industrial companies", label: "manufacturing|manufacturers|industrial(?: manufacturing)?" },
  { ind: "General Contractors & Builders", prose: "general contractors|home ?builders|construction (?:companies|firms|teams)|builders and contractors", label: "construction|general contractors|home ?builders|contractors" },
  { ind: "Specialty Trades & Subcontractors", prose: "subcontractors|specialty contractors|electricians|plumbers|hvac (?:contractors|companies)|roofers|roofing (?:contractors|companies)", label: "subcontractors|specialty (?:trades|contractors)|hvac|plumbing|roofing|electrical contractors" },
  { ind: "Home Services", prose: "home service (?:businesses|companies|pros|professionals)|home services (?:businesses|companies)|landscapers|lawn care (?:businesses|companies)|cleaning (?:businesses|companies)", label: "home services?|field services?|landscaping|lawn care|pest control" },
  { ind: "Property Management", prose: "property managers?|property management (?:companies|firms|teams)|landlords", label: "property management|property managers|multifamily" },
  { ind: "Commercial Real Estate", prose: "commercial real estate (?:firms|brokers|owners|teams)|cre (?:firms|brokers|teams)|building owners", label: "commercial real estate|cre" },
  { ind: "Residential Real Estate", prose: "real estate agents|realtors|real estate (?:brokerages|teams|brokers)", label: "residential real estate|real estate agents|brokerages" },
  { ind: "Auto Dealerships", prose: "car dealerships?|auto dealers?|dealerships|car dealers", label: "auto(?:motive)? dealers?|dealerships|auto dealerships" },
  { ind: "Automotive", prose: "automakers|automotive (?:companies|manufacturers|suppliers|oems)|car makers", label: "automotive" },
  { ind: "Nonprofit & Associations", prose: "nonprofits?|non-profits?|nonprofit organizations|associations|charities|foundations", label: "non-?profits?|associations|non-?profits? (?:and|&) associations" },
  { ind: "Staffing & Recruiting", prose: "staffing (?:firms|agencies|companies)|recruiting (?:firms|agencies)|recruitment agencies|recruiters", label: "staffing|recruiting|staffing (?:and|&) recruiting|recruitment agencies" },
  { ind: "Freight & Trucking", prose: "freight brokers?|trucking companies|motor carriers|freight carriers|shippers and carriers|carriers and shippers|shippers|fleets and carriers|3pls", label: "freight|trucking|transportation|logistics|transportation (?:and|&) logistics|freight (?:and|&) trucking" },
  { ind: "Warehousing & Fulfillment", prose: "warehouses|warehouse operators|fulfillment centers|distribution centers", label: "warehousing|fulfillment|warehousing (?:and|&) fulfillment" },
  { ind: "Fleet & Vehicle Management", prose: "fleet (?:managers|operators|owners)|fleets", label: "fleets?|fleet management" },
  { ind: "Marketing Teams & CMOs", prose: "marketing teams?|marketers|cmos|marketing leaders", label: "marketing|marketing teams?|marketers" },
  { ind: "Sales Organizations & CROs", prose: "sales teams?|revenue teams?|sales leaders|sales organizations|sales reps", label: "sales|sales teams?|revenue teams?" },
  { ind: "Customer Success & Support", prose: "support teams?|customer success teams?|customer support teams?|customer service teams?|cx teams?", label: "customer success|customer support|customer service|support|support teams?" },
  { ind: "Advertising & Media Agencies", prose: "marketing agencies|advertising agencies|ad agencies|digital agencies|creative agencies|(?<!(?:insurance|staffing|recruiting|recruitment|government|federal|public|travel|care|health|hospice|state|collection|estate|talent|employment|enforcement|rental) )agencies", label: "agencies|marketing agencies|advertising agencies" },
  { ind: "SaaS", prose: "saas (?:companies|businesses|teams|startups)|software companies|b2b saas companies", label: "saas|software|technology|software (?:and|&) technology|tech" },
  { ind: "State & Local Government", prose: "state and local governments?|local governments?|municipalities|cities and counties|public agencies|city governments", label: "state (?:and|&) local(?: government)?|local government|municipalities|cities" },
  { ind: "Federal Government", prose: "federal agencies|the federal government|federal government agencies", label: "federal|federal government|federal agencies" },
  { ind: "Senior Living & Assisted Living", prose: "senior living (?:communities|operators|providers)|assisted living (?:communities|facilities)|skilled nursing facilities", label: "senior living|assisted living|senior care|long[- ]term care" },
  { ind: "Home Care & Aging Services", prose: "home care agencies|home health agencies|hospice (?:providers|agencies)", label: "home care|home health|hospice|home health (?:and|&) hospice" },
  { ind: "Fitness & Wellness", prose: "gyms|fitness studios|gym owners|fitness (?:businesses|clubs|centers)|yoga studios", label: "fitness|gyms|fitness (?:and|&) wellness|studios" },
  { ind: "Salons, Spas & Beauty Services", prose: "salons|spas|barbershops|med ?spas|salon owners", label: "salons?|spas?|beauty|salons? (?:and|&) spas?|med ?spas?" },
  { ind: "Telecommunications & Connectivity", prose: "telecom (?:operators|companies|providers|carriers)|telcos|internet service providers|isps", label: "telecom(?:munications)?|telco" },
  { ind: "Utilities (Electric, Gas, Water)", prose: "utilities|utility companies|electric cooperatives", label: "utilities|energy (?:and|&) utilities" },
  { ind: "Oil & Gas", prose: "oil and gas (?:companies|operators)|oil & gas (?:companies|operators)", label: "oil (?:and|&) gas" },
  { ind: "Aerospace & Defense", prose: "aerospace (?:companies|manufacturers)|defense contractors|aerospace and defense (?:companies|manufacturers)", label: "aerospace|defense|aerospace (?:and|&) defense" },
  { ind: "Farming & Agribusiness", prose: "farmers|growers|farms|agribusinesses|ranchers", label: "agriculture|agribusiness|farming" },
  { ind: "Travel & Tourism", prose: "travel (?:agencies|agents|companies)|tour operators|travel brands", label: "travel|tourism|travel (?:and|&) tourism|travel (?:and|&) hospitality" },
  { ind: "Digital Media & Publishing", prose: "publishers|media companies|newsrooms|news organizations", label: "media|publishing|publishers|media (?:and|&) entertainment|media (?:and|&) publishing" },
  { ind: "Franchise Systems & Multi-Unit Operators", prose: "franchises|franchisors|franchisees|franchise (?:brands|systems|owners)|multi-unit operators", label: "franchises?|franchising|multi-location" },
  { ind: "Consulting & Advisory", prose: "consultants|consulting firms|consultancies", label: "consulting|professional services|consultants" },
  { ind: "IT Services", prose: "msps|managed service providers|it service providers|systems integrators", label: "msps?|managed service providers|it services" },
  { ind: "Childcare & Early Education", prose: "childcare (?:centers|providers)|daycares|preschools|child care centers", label: "childcare|child care|early education|daycare" },
  { ind: "Architecture, Engineering & Design", prose: "architects|architecture firms|engineering firms|aec firms", label: "architecture|aec|architecture (?:and|&) engineering|engineering firms" },
];

interface Rule {
  ind: string;
  prose: RegExp;
  label: RegExp | null;
}
const RULES: Rule[] = SYNONYMS.filter((x) => RN_INDUSTRIES.includes(x.ind)).map((x) => ({
  ind: x.ind,
  prose: new RegExp(`\\b(?:${x.prose})\\b`, "gi"),
  label: x.label ? new RegExp(`^(?:for )?(?:${x.label})(?: (?:industry|sector|teams|companies|organizations|software|solutions))?$`, "i") : null,
}));

/**
 * The words that make a customer of the noun after them: "for health systems", "trusted by
 * hospitals", "helping banks". Read in the few words before the noun, inside one sentence.
 * ("Partners with banks" and "connects to banks" are not customers.)
 */
const CUE = /\b(?:for|trusted by|built for|designed for|made for|purpose[- ]built for|serving|serves|we serve|helping|helps|help|powering|powers|used by|loved by|chosen by|relied on by|empowering|empowers|enabling|enables|giving|gives|software that lets)\b[^.!?|:;]{0,48}$/i;
/** A sentence that says who it is NOT about, or that the nouns are partners or data sources. */
const NOT_CUSTOMER = /\b(?:connect(?:s|ed)? (?:to|with)|integrat\w+ with|partner(?:s|ed|ing)? with|backed by|investors?|funded by|regulated by|unlike|instead of|competitors?|alternatives? to)\b/i;

/**
 * "CROs" are contract research organizations beside pharma words and chief revenue officers
 * beside sales words: the page decides, and a page with both says nothing.
 */
const PHARMA_WORDS = /\b(?:clinical|trials?|pharma\w*|biotech\w*|sponsors?|life sciences?)\b/i;
const SALES_WORDS = /\b(?:sales|revenue|pipeline|quota|cmos)\b/i;

/* ---------- reading a page ---------- */

interface Read {
  title: string;
  desc: string;
  /** h1 to h3, cleaned. */
  heads: string[];
  h1: string[];
  /** Blocks of running text, each once. */
  blocks: string[];
  links: { text: string; path: string; href: string }[];
  /** The words on buttons and short links. */
  ctas: string[];
  /** The page without scripts and styles (for structure rules). */
  body: string;
  raw: string;
}

const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return m ? cleanText(m[1] ?? m[2] ?? m[3] ?? "") : "";
};

function metaDesc(html: string): string {
  for (const m of html.slice(0, 200_000).matchAll(/<meta\b[^>]*>/gi)) {
    const name = (attr(m[0], "name") || attr(m[0], "property")).toLowerCase();
    if (name === "description" || name === "og:description") {
      const c = attr(m[0], "content");
      if (c) return c.slice(0, 600);
    }
  }
  return "";
}

function readPage(p: SellPage): Read {
  const raw = p.html.slice(0, 600_000);
  const body = raw
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|select)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const heads: string[] = [];
  const h1: string[] = [];
  for (const m of body.matchAll(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi)) {
    const t = cleanText(m[2]).slice(0, 240);
    if (t.length < 3) continue;
    heads.push(t);
    if (m[1] === "1") h1.push(t);
  }
  const links: Read["links"] = [];
  const ctas: string[] = [];
  for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const href = attr(`<a ${m[1]}>`, "href");
    const text = cleanText(m[2]).slice(0, 120);
    let path = "";
    try {
      path = new URL(href, p.url).pathname.toLowerCase();
    } catch {
      /* not an address */
    }
    if (links.length < 600) links.push({ text, path, href });
    if (text && text.length <= 40) ctas.push(text);
  }
  for (const m of body.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button\s*>/gi)) {
    const t = cleanText(m[1]);
    if (t && t.length <= 40) ctas.push(t);
  }
  for (const m of body.matchAll(/<input\b[^>]*>/gi)) if (/^(?:submit|button)$/i.test(attr(m[0], "type"))) ctas.push(attr(m[0], "value"));
  // Running text in blocks: a block ends at any block-level tag, so a mention in the hero and one in a later section are two.
  const seen = new Set<string>();
  const blocks: string[] = [];
  for (const part of body.replace(/<h[1-3]\b[^>]*>[\s\S]*?<\/h[1-3]\s*>/gi, "\n").split(/<\/?(?:p|div|li|ul|ol|section|article|header|footer|nav|main|aside|td|th|tr|table|br|h[4-6]|blockquote|figure|figcaption|form)\b[^>]*>/gi)) {
    const t = cleanText(part);
    if (t.length < 12 || t.length > 1200) continue;
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    blocks.push(t);
    if (blocks.length >= 800) break;
  }
  return { title: titleOf(raw).slice(0, 240), desc: metaDesc(raw), heads, h1, blocks, links, ctas, body, raw };
}

/* ---------- who it sells to ---------- */

/** The industries a text names as customers: each with a cue before it in the same sentence. */
function customersIn(text: string, page: Read): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+|\s[|•·]\s/)) {
    if (NOT_CUSTOMER.test(sentence)) continue;
    for (const r of RULES) {
      r.prose.lastIndex = 0;
      for (let m: RegExpExecArray | null; (m = r.prose.exec(sentence)); ) {
        const before = sentence.slice(0, m.index);
        // A list carries the cue of its first item: "for banks, credit unions and insurers".
        if (!CUE.test(before)) continue;
        if (!out.includes(r.ind)) out.push(r.ind);
        break;
      }
    }
    // "CROs": pharma's contract research organizations or sales' chief revenue officers, never both.
    const cro = /\bCROs\b/.exec(sentence);
    if (cro && CUE.test(sentence.slice(0, cro.index))) {
      const all = `${page.title} ${page.desc} ${page.heads.join(" ")}`;
      const pharma = PHARMA_WORDS.test(sentence) || PHARMA_WORDS.test(all);
      const sales = SALES_WORDS.test(sentence) || (!pharma && SALES_WORDS.test(all));
      const ind = pharma && !SALES_WORDS.test(sentence) ? "Pharma & Biotech" : sales && !pharma ? "Sales Organizations & CROs" : null;
      if (ind && RN_INDUSTRIES.includes(ind) && !out.includes(ind)) out.push(ind);
    }
  }
  return out;
}

const INDUSTRY_PATH = /(?:^|\/)(?:industr(?:y|ies)|sectors?|verticals?|who-we-serve|markets-we-serve|solutions?(?:\/(?:by-)?industr(?:y|ies))?)\/(?:for-)?([a-z0-9-]+)\/?$/;
const INDUSTRY_MENU = />\s*(?:industries|by industry|industries we serve|industries served|who we serve|solutions by industry|markets we serve|industry solutions)\s*:?\s*</gi;
const labelOf = (text: string): string | null => {
  const t = text.replace(/\s+/g, " ").replace(/&/g, "and").replace(/[→›»>+]+$/g, "").trim();
  if (!t || t.length > 48) return null;
  for (const r of RULES) if (r.label?.test(t)) return r.ind;
  return null;
};

/**
 * The industries a page lists as such: a link under /industries/ or /solutions/ ("Solutions >
 * Healthcare"), and the links right after an "Industries" or "Who we serve" menu heading.
 */
function industryLabels(page: Read): string[] {
  const out: string[] = [];
  const add = (ind: string | null) => ind && !out.includes(ind) && out.push(ind);
  for (const l of page.links) {
    const m = INDUSTRY_PATH.exec(l.path);
    if (!m) continue;
    add(labelOf(l.text) ?? labelOf(m[1].replace(/-/g, " ")));
  }
  INDUSTRY_MENU.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = INDUSTRY_MENU.exec(page.body)); ) {
    const after = page.body.slice(m.index + m[0].length - 1, m.index + m[0].length + 3000);
    let n = 0;
    for (const a of after.matchAll(/<(a|li|button)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)) {
      if (++n > 24) break;
      add(labelOf(cleanText(a[2])));
    }
  }
  return out;
}

function readSellsTo(pages: Read[]): string[] {
  const strong = new Map<string, number>();
  const mentions = new Map<string, Set<string>>();
  const first: string[] = [];
  const note = (ind: string) => !first.includes(ind) && first.push(ind);
  pages.forEach((p, at) => {
    const top = new Set<string>([...industryLabels(p), ...customersIn(p.title, p), ...p.heads.flatMap((h) => customersIn(h, p))]);
    for (const ind of top) (strong.set(ind, (strong.get(ind) ?? 0) + 1), note(ind));
    const say = (ind: string, key: string) => {
      const set = mentions.get(ind) ?? new Set<string>();
      set.add(key);
      mentions.set(ind, set);
      note(ind);
    };
    for (const ind of customersIn(p.desc, p)) say(ind, `desc ${at}`);
    for (const b of p.blocks) for (const ind of customersIn(b, p)) say(ind, b.toLowerCase());
  });
  const scored = first
    .map((ind, at) => ({ ind, at, strong: strong.get(ind) ?? 0, n: mentions.get(ind)?.size ?? 0 }))
    .filter((x) => x.strong >= 1 || x.n >= 2)
    .map((x) => ({ ...x, score: x.strong * 3 + Math.min(x.n, 5) }))
    .sort((a, b) => b.score - a.score || a.at - b.at);
  // More than three: only those clearly ahead of the fourth. A site that lists a dozen industries alike sells to everyone, which says nothing.
  const kept = scored.length > SELLS_TO_MAX ? scored.filter((x) => x.score > scored[SELLS_TO_MAX].score).slice(0, SELLS_TO_MAX) : scored;
  const picked = new Set(kept.map((x) => x.ind));
  return RN_INDUSTRIES.filter((i) => picked.has(i));
}

/* ---------- customer size ---------- */

const SIZE_RULES: [string, RegExp][] = [
  ["SMB", /\b(?:small (?:and|&|to|or) (?:medium|mid)(?:[- ]sized?)? (?:businesses|companies|enterprises)|small business(?:es)?(?: owners)?|smbs?|smes?|small teams|main street businesses|local businesses|solopreneurs|freelancers and small)\b/gi],
  ["Mid-market", /\b(?:mid-?market(?: (?:companies|businesses|teams|organizations))?|middle[- ]market (?:companies|businesses)|mid-?sized? (?:companies|businesses|organizations|enterprises))\b/gi],
  ["Enterprise", /\b(?:(?:large|global|leading|the world'?s largest) (?:enterprises|organizations|corporations|companies|brands)|enterprises|the enterprise|enterprise (?:teams|companies|organizations|customers|businesses|brands)|fortune (?:100|500|1000)(?: companies)?|global 2000)\b/gi],
];
/** "Enterprise-grade security" and an Enterprise plan say nothing about who buys. */
const SIZE_CUE = /\b(?:for|trusted by|built for|designed for|made for|purpose[- ]built for|serving|serves|we serve|helping|helps|help|powering|powers|used by|loved by|chosen by)\b[^.!?|:;]{0,40}$/i;

/** "Businesses of all sizes", "from startups to the enterprise": everyone, so no one size. */
const ALL_SIZES = /\b(?:of (?:all|every|any) sizes?|startups? (?:to|and) (?:the |large |global )?(?:enterprises?|fortune)|(?:small|startups?)[^.!?]{0,30}\b(?:to|and) (?:the |large |global )?enterprises?)\b/i;

function sizesIn(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+|\s[|•·]\s/)) {
    let rest = sentence;
    for (const [size, re] of SIZE_RULES) {
      re.lastIndex = 0;
      const m = re.exec(rest);
      if (!m || !SIZE_CUE.test(rest.slice(0, m.index))) continue;
      if (!out.includes(size)) out.push(size);
      // "Small and mid-sized businesses" is SMB, not also mid-market.
      rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length);
    }
  }
  return out;
}

function readSize(pages: Read[]): string | null {
  const strong = new Map<string, number>();
  const mentions = new Map<string, Set<string>>();
  pages.forEach((p, at) => {
    for (const t of [p.title, ...p.h1]) for (const s of sizesIn(t)) strong.set(s, (strong.get(s) ?? 0) + 1);
    const say = (s: string, key: string) => mentions.set(s, (mentions.get(s) ?? new Set<string>()).add(key));
    for (const s of sizesIn(p.desc)) say(s, `desc ${at}`);
    for (const h of p.heads) if (!p.h1.includes(h)) for (const s of sizesIn(h)) say(s, h.toLowerCase());
    for (const b of p.blocks) for (const s of sizesIn(b)) say(s, b.toLowerCase());
  });
  if (pages.some((p) => [p.title, p.desc, ...p.heads, ...p.blocks].some((t) => ALL_SIZES.test(t)))) return null;
  const named = CUSTOMER_SIZES.filter((s) => (strong.get(s) ?? 0) > 0 || (mentions.get(s)?.size ?? 0) > 0);
  // Two sizes named ("from startups to the Fortune 500") is everyone: nothing is written.
  if (named.length !== 1) return null;
  const s = named[0];
  return (strong.get(s) ?? 0) >= 1 || (mentions.get(s)?.size ?? 0) >= 2 ? s : null;
}

/* ---------- sales motion ---------- */

const FREE_CTA = /^(?:(?:start|sign ?up|try|get started|join|begin|use|get)(?: (?:it|now|today|building|[\w.]+))?(?: for)? free(?: today| now| trial)?|start (?:your |a |my )?(?:\d+[- ]day )?free trial|free trial|create (?:a |your )?free account|get started,? it'?s free|sign up,? it'?s free|start building(?: for free)?)$/i;
const PLAIN_SIGNUP = /^(?:sign ?up|create (?:an |your )?account|get started|start now|register)$/i;
const SELF_SERVE_WORDS = /\b(?:no credit card (?:required|needed)|free forever|free plan|free tier|\$0(?:\s*\/\s*(?:mo|month|user))?|start for free|sign up for free)\b/i;
const SALES_CTA = /^(?:(?:book|request|get|schedule) (?:a |your |my |an? )?(?:free |live |personalized |custom )?(?:demo|quote)(?: today| now)?|demo request|request (?:pricing|a quote)|(?:contact|talk to|speak (?:to|with)|chat with) (?:our )?sales(?: team)?|contact us for pricing|get (?:a )?(?:custom )?quote)$/i;

const norm = (t: string) => t.replace(/[→›»>]+\s*$/g, "").replace(/[!.]+$/g, "").replace(/\s+/g, " ").trim();

function ctaSignals(pages: Read[]): { free: boolean; sales: boolean; unclear: boolean } {
  let free = false;
  let sales = false;
  let signup = false;
  let words = false;
  for (const p of pages) {
    for (const raw of p.ctas) {
      const t = norm(raw);
      if (!t) continue;
      if (FREE_CTA.test(t)) free = true;
      else if (SALES_CTA.test(t)) sales = true;
      else if (PLAIN_SIGNUP.test(t)) signup = true;
    }
    if (p.blocks.some((b) => SELF_SERVE_WORDS.test(b)) || p.heads.some((h) => SELF_SERVE_WORDS.test(h))) words = true;
  }
  // A bare "Sign up" is self-serve only when the page also says it is free ("No credit card required", a $0 plan).
  if (!free && signup && words) free = true;
  // A sales button beside a sign-up that doesn't say it is free may be either motion.
  return { free, sales, unclear: sales && signup && !free };
}

/* ---------- business model ---------- */

const B2B_WORDS = /\b(?:for (?:your |modern |growing |high[- ]growth |fast[- ]growing |every |all )?(?:teams?|business(?:es)?|companies|enterprises|organizations|agencies|startups)|your (?:business|company|organization|workforce|employees|sales team)\b|b2b)\b/i;
/** The shop's own cart, at the top of the site ("/cart", "/en-us/cart"): a product page called Checkout is not one. */
const CART_PATH = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:cart|basket|bag|collections\/all)\/?$/;
const SHOP_CTA = /^(?:add to (?:cart|bag|basket)|shop (?:now|all|the collection|best ?sellers|new arrivals|men|women|kids|sale)|view cart|my cart|cart(?: \(?\d+\)?)?)$/i;
const SHOP_WORDS = /\b(?:free shipping|free returns|subscribe (?:and|&) save|ships in \d|add to cart)\b/i;
const CONSUMER_WORDS = /\bfor (?:individuals|families|you and your family|parents|students|kids|everyone at home)\b/i;
const APP_STORE = /\b(?:apps\.apple\.com|itunes\.apple\.com|play\.google\.com\/store)\b/i;
const MARKETPLACE_SELF = /\b(?:(?:the|a|an|online|leading|largest|#1|first|global|trusted|world'?s (?:largest|leading))\s+(?:[\w&-]+\s+){0,4}marketplace\b|marketplace (?:for|where|that connects|connecting)\b)/i;
const MARKETPLACE_NOT = /\b(?:app|apps|integrations?|partner|plugin|add-?on|extension|template|aws|azure|gcp|google cloud|salesforce|atlassian)s? marketplace\b|marketplace (?:for|of) (?:apps|integrations|plugins|templates|add-?ons)/i;

function readModel(pages: Read[], sellsTo: string[], cta: { sales: boolean }): string | null {
  const tops = pages.flatMap((p) => [p.title, p.desc, ...p.heads]);
  const texts = pages.flatMap((p) => p.blocks);
  const count = (re: RegExp, list: string[]) => list.filter((t) => re.test(t)).length;
  const pick = (v: string) => (BUSINESS_MODELS.includes(v) ? v : null);

  if (count(/\bB2B2C\b/i, tops) >= 1 || count(/\bB2B2C\b/i, texts) >= 2) return pick("B2B2C");
  const home = pages[0];
  if (home && [home.title, home.desc, ...home.h1].some((t) => MARKETPLACE_SELF.test(t) && !MARKETPLACE_NOT.test(t))) return pick("Marketplace");

  const noB2b2c = (t: string) => t.replace(/\bB2B2C\b/gi, " ");
  // B2B: said outright in a heading, or two independent signs (business wording, a sales button, named customer industries).
  const b2bStrong = tops.some((t) => /\bB2B\b/i.test(noB2b2c(t)));
  const b2bSigns =
    Math.min(2, count(B2B_WORDS, tops.map(noB2b2c)) + count(B2B_WORDS, texts.map(noB2b2c))) + (cta.sales ? 1 : 0) + (sellsTo.length ? 1 : 0);
  // (A site that names the industries it sells to, at the bar Sells to itself needs, sells to businesses.)
  const b2b = b2bStrong || b2bSigns >= 2 || sellsTo.length > 0;

  // D2C: a shop of its own. Two different signs of a consumer checkout (a cart link, a shop button, shipping words, a storefront platform).
  let shop = 0;
  if (pages.some((p) => p.links.some((l) => CART_PATH.test(l.path)))) shop++;
  if (pages.some((p) => p.ctas.some((c) => SHOP_CTA.test(norm(c))))) shop++;
  if (pages.some((p) => p.blocks.some((b) => SHOP_WORDS.test(b)))) shop++;
  if (pages.some((p) => /\bcdn\.shopify\.com\b|\bwoocommerce\b|\bbigcommerce\b/i.test(p.raw))) shop++;
  const d2cSaid = tops.some((t) => /\b(?:D2C|DTC|direct[- ]to[- ]consumer) (?:brand|company)\b/i.test(t) && !/\bfor\b[^.]{0,30}\b(?:D2C|DTC|direct[- ]to[- ]consumer)\b/i.test(t));
  const d2c = shop >= 2 || d2cSaid;

  const b2cSaid = tops.some((t) => /\bB2C\b/i.test(noB2b2c(t)) && !/\bB2B\b/i.test(noB2b2c(t)));
  const consumer = b2cSaid || (pages.some((p) => APP_STORE.test(p.raw)) && (count(CONSUMER_WORDS, tops) >= 1 || count(CONSUMER_WORDS, texts) >= 2));

  // Signs of both a business sale and a consumer one: nothing is written.
  const anyB2b = b2bStrong || b2bSigns >= 1;
  if (b2b && !d2c && !consumer) return pick("B2B");
  if (d2c && !anyB2b) return pick("D2C");
  if (consumer && !anyB2b && !d2c) return pick("B2C");
  return null;
}

/* ---------- all four ---------- */

/**
 * What the pages say, each value one on its pick list. The homepage comes first. Empty where the
 * site doesn't say it plainly. A sales-only site reads "Enterprise sales" only beside enterprise
 * wording, else "Inside sales" (the ideal client's "Sales-led" matches both).
 */
export function readSells(pages: SellPage[]): SellFacts {
  const read = pages.filter((p) => p.html).slice(0, 1 + EXTRA_PAGES).map(readPage);
  if (!read.length) return { ...NO_SELL_FACTS, sellsTo: [] };
  const sellsTo = readSellsTo(read);
  const size = readSize(read);
  const cta = ctaSignals(read);
  const motion = cta.free && cta.sales ? "PLG to sales" : cta.free ? "PLG" : cta.sales && !cta.unclear ? (size === "Enterprise" ? "Enterprise sales" : "Inside sales") : null;
  const model = readModel(read, sellsTo, cta);
  return {
    sellsTo,
    customerSize: size && CUSTOMER_SIZES.includes(size) ? size : null,
    businessModel: model,
    // A shop's "Sign up" for a newsletter is not a product-led motion: a D2C or B2C site gets no motion from buttons.
    motion: motion && RN_MOTIONS.includes(motion) && model !== "D2C" && model !== "B2C" ? motion : null,
  };
}

/** A fact as the value stored on the company: Sells to in the list's order, joined as the field joins it. */
export function sellValue(f: SellFacts, field: SiteSellField): string | null {
  if (field === "sellsTo") return f.sellsTo.length ? RN_INDUSTRIES.filter((o) => f.sellsTo.includes(o)).slice(0, SELLS_TO_MAX).join("; ") : null;
  return f[field];
}
export const sellCount = (f: SellFacts | null | undefined) => (f ? SITE_SELL_FIELDS.filter((k) => sellValue(f, k)).length : 0);

/* ---------- which pages to read ---------- */

const PRICING_LINK = /(?:^|\/)(?:pricing|plans|plans-pricing|pricing-plans|prices)\/?$/;
const INDUSTRIES_LINK = /(?:^|\/)(?:industries|industry|who-we-serve|solutions\/industries|sectors)\/?$/;
const CUSTOMERS_LINK = /(?:^|\/)(?:customers|case-studies|customer-stories|our-customers|clients|success-stories)\/?$/;

/**
 * The pages worth one more read, from the homepage's own links (never a guessed address): a
 * pricing page (the buttons there say how it sells), and an industries page, else a customers
 * page. Same site only. At most EXTRA_PAGES.
 */
export function sellLinks(html: string, base: string, sameSite: (u: URL) => boolean): { url: string; kind: Exclude<SellPageKind, "home"> }[] {
  const found: Partial<Record<Exclude<SellPageKind, "home">, string>> = {};
  const body = html.slice(0, 600_000).replace(/<(script|style|noscript)\b[\s\S]*?<\/\1\s*>/gi, " ");
  for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const href = attr(`<a ${m[1]}>`, "href");
    if (!href || /^(?:mailto|tel|javascript|data|#)/i.test(href)) continue;
    let u: URL;
    try {
      u = new URL(href, base);
    } catch {
      continue;
    }
    if ((u.protocol !== "http:" && u.protocol !== "https:") || !sameSite(u)) continue;
    u.hash = "";
    u.search = "";
    const path = u.pathname.toLowerCase();
    const text = cleanText(m[2]).toLowerCase();
    const kind = PRICING_LINK.test(path) || text === "pricing" ? "pricing" : INDUSTRIES_LINK.test(path) || text === "industries" ? "industries" : CUSTOMERS_LINK.test(path) || text === "customers" ? "customers" : null;
    if (kind && !found[kind] && path !== "/" && !/\.(?:pdf|png|jpe?g|zip)$/.test(path)) found[kind] = u.href;
  }
  const out: { url: string; kind: Exclude<SellPageKind, "home"> }[] = [];
  if (found.pricing) out.push({ url: found.pricing, kind: "pricing" });
  if (found.industries) out.push({ url: found.industries, kind: "industries" });
  else if (found.customers) out.push({ url: found.customers, kind: "customers" });
  return out.slice(0, EXTRA_PAGES);
}
