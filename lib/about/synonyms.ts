/**
 * The industries customers name, as words (RN_INDUSTRIES values and the phrases that say them).
 * No imports, so lib/about/sells.ts and lib/industryMap.ts can both read it.
 */


/**
 * One industry on the list (RN_INDUSTRIES), the customers that name it in a sentence ("for health
 * systems") and the label it has in an industries menu ("Healthcare"). A label is short and broad,
 * so it only counts where the page says it is listing industries (industryLabels).
 */
export interface Synonyms {
  ind: string;
  prose: string;
  label?: string;
}
export const SYNONYMS: Synonyms[] = [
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
  { ind: "Property Management", prose: "property managers?|property management (?:companies|firms|teams)|landlords|hoas|homeowners'? associations|community associations|condo (?:associations|boards)|condominium associations", label: "property management|property managers|multifamily|hoas?|homeowners'? associations?|community associations?|condos?|condominiums?" },
  { ind: "Commercial Real Estate", prose: "commercial real estate (?:firms|brokers|owners|teams)|cre (?:firms|brokers|teams)|building owners", label: "commercial real estate|cre" },
  { ind: "Residential Real Estate", prose: "real estate agents|realtors|real estate (?:brokerages|teams|brokers)", label: "residential real estate|real estate agents|brokerages" },
  { ind: "Auto Dealerships", prose: "car dealerships?|auto dealers?|dealerships|car dealers", label: "auto(?:motive)? dealers?|dealerships|auto dealerships" },
  { ind: "Automotive", prose: "automakers|automotive (?:companies|manufacturers|suppliers|oems)|car makers", label: "automotive" },
  { ind: "Nonprofit & Associations", prose: "nonprofits?|non-profits?|nonprofit organizations|(?<!(?:community|homeowners'?|condo|condominium|hoa) )associations|charities|foundations", label: "non-?profits?|associations|non-?profits? (?:and|&) associations" },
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

/** Industries whose phrase says nothing about a customer when a company calls itself "<phrase> software". */
const NOT_SELF = new Set(["SaaS", "IT Services", "Consulting & Advisory"]);
/** What may sit between the industry and "software": "restaurant POS software", "dental practice management software". */
const QUAL = "(?:management|practice management|practice|pos|point[- ]of[- ]sale|operations|accounting|scheduling|billing|crm|erp|booking|payments?|compliance|leasing|resident|association|community|dispatch|inventory|reservations?|ordering|marketing)";
const SELF = SYNONYMS.filter((x) => !NOT_SELF.has(x.ind)).map((x) => {
  const phrase = `(?:${x.label ? `${x.label}|` : ""}${x.prose})`;
  return {
    ind: x.ind,
    re: new RegExp(
      `\\b${phrase}(?:[- ]${QUAL}){0,2} (?:software|saas|platform)\\b|\\b(?:software|saas|platform)(?: (?:built|designed|made|purpose[- ]built))? for (?:the )?(?:modern |independent |growing )?${phrase}\\b`,
      "gi",
    ),
  };
});

/**
 * The patterns above made ready one by one, the thread given back between them (`breathe`): the first text read in a process
 * paid for all of them at once, inside the save that wrote it (240 ms). Each is run on plain and on accented text, twice,
 * as the engine makes each of those ready separately. Once a process.
 */
let ready: Promise<void> | null = null;
export function readySelfDescribed(breathe: () => Promise<unknown>): Promise<void> {
  return (ready ??= (async () => {
    for (const t of ["software", "software \u2013"])
      for (const r of SELF) {
        for (let i = 0; i < 2; i++) {
          r.re.lastIndex = 0;
          r.re.exec(t);
        }
        await breathe();
      }
  })());
}
/**
 * The industries a company's own words say it makes software for: "residential property management
 * software", "HOA software", "software for dental practices", "a restaurant POS platform". Each is
 * the industry its customers are in (Sells to), in the order the text names them. A phrase inside a
 * longer one counts once, for the longer ("homeowners associations platform" is Property
 * Management, not also Nonprofit). "Software development agency" names no industry, so nothing.
 */
export function selfDescribed(text: string): string[] {
  const t = String(text ?? "").replace(/&/g, " and ").replace(/\s+/g, " ");
  if (!/\b(?:software|saas|platform)\b/i.test(t)) return [];
  const hits: { ind: string; at: number; end: number }[] = [];
  for (const r of SELF) {
    r.re.lastIndex = 0;
    for (let m: RegExpExecArray | null; (m = r.re.exec(t)); ) hits.push({ ind: r.ind, at: m.index, end: m.index + m[0].length });
  }
  hits.sort((a, b) => a.at - b.at || b.end - b.at - (a.end - a.at));
  const kept: typeof hits = [];
  for (const h of hits) if (!kept.some((k) => h.at < k.end && k.at < h.end)) kept.push(h);
  return [...new Set(kept.sort((a, b) => a.at - b.at).map((h) => h.ind))];
}
