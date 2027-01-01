/**
 * The signal matrix (docs/signal-matrix.md): for each of Merlin's functions, the signals that come before a fractional
 * need in it, where each one is read from, whether Merlin has it today, how it is detected, what makes it high intent,
 * and what it costs in requests a day. Pure data and one ranking (rankGaps), no imports beyond the function list, so the
 * doc, the audit script (scripts/audit-signal-coverage.mts) and the checks (scripts/test-signal-coverage.mts) read the
 * same rows.
 *
 * Sources are public and permitted only: the company's own pages (leadership, careers and its public ATS feed,
 * newsroom, About, pricing, locations, trust), SEC EDGAR filings, PE and investor portfolio pages, public case studies,
 * fractionals' own websites, and what members contribute or connect themselves. Every web read goes through
 * lib/about/fetch.ts (robots.txt per host, public addresses only, one request per host at a time). No licensed or
 * purchased dataset (BANNED_SOURCES) is ever a source.
 *
 * Statuses, per function: have (a Crystal Ball kind reads it and can reach the member), partial (the data is read or
 * kept, but no signal reaches this function, or only below Medium), missing (neither).
 */
import { FUNCTIONS } from "../tableFields";

export type SourceId =
  | "leadership-pages"
  | "careers-ats"
  | "job-boards"
  | "newsroom"
  | "sec-edgar"
  | "investor-portfolio"
  | "about-pages"
  | "case-studies"
  | "fractional-sites"
  | "member-contrib"
  | "member-connections"
  | "dept-headcount";

export const SOURCE_WORDS: Record<SourceId, string> = {
  "leadership-pages": "Company leadership and team pages",
  "careers-ats": "Company careers pages and their public ATS feeds",
  "job-boards": "Public fractional job boards that allow reading (robots.txt)",
  newsroom: "Company newsroom and press releases",
  "sec-edgar": "SEC EDGAR filings (Form D)",
  "investor-portfolio": "PE and investor portfolio pages",
  "about-pages": "Company About, pricing, locations and trust pages",
  "case-studies": "Public case studies",
  "fractional-sites": "Fractionals' own websites",
  "member-contrib": "Member contributions",
  "member-connections": "Member connections (their own Google, LinkedIn file, Granola)",
  "dept-headcount": "Department headcount estimates for shortlisted companies, through Firecrawl (Merlin's approved paid tool)",
};

/** Never a source (owner rule): licensed commercial datasets and purchased contact data. */
export const BANNED_SOURCES = ["Apollo", "ZoomInfo", "Crunchbase", "purchased contact data"] as const;

export type Status = "have" | "partial" | "missing";
/** Public web, or it needs what members contribute or connect. */
export type Needs = "public" | "peer";

export interface MatrixSignal {
  id: string;
  name: string;
  sources: SourceId[];
  needs: Needs;
  /** The Crystal Ball kind that reads it today (lib/radar/types.ts RadarKind), when one does. */
  kind?: string;
  /** Rules first; where a model is used, only for the ambiguous cases, said so. */
  detector: string;
  /** What makes it high intent (Crystal Ball's High band, or the threshold a new detector must meet). */
  threshold: string;
  /** Extra requests a day to Merlin's sources (0: reads what is already fetched or kept). */
  reqPerDay: number;
  /** The functions it comes before, with Merlin's status for each. */
  fns: Partial<Record<string, Status>>;
  /** New detectors only: build days (judgment) and the high-intent companies it adds a member of a function it serves a day (judgment, to be measured). */
  build?: { days: number; perMemberDay: number };
}

const ALL = FUNCTIONS.filter((f) => f !== "Other");
const each = (fns: readonly string[], st: Status) => Object.fromEntries(fns.map((f) => [f, st])) as Partial<Record<string, Status>>;
const RULE_NAMED = ["Marketing", "Growth", "Finance", "Sales", "RevOps", "People", "Enablement", "Operations", "Technology", "Legal", "AI GTM"];
const TEAM_PAGE_FNS = ["Sales", "Marketing", "Finance", "Technology", "Operations", "People", "Product", "Legal"];

export const SIGNALS: readonly MatrixSignal[] = [
  /* ---------- what Merlin has today (lib/radar/signals.ts) ---------- */
  {
    id: "open-role",
    name: "Open fractional or interim role in the function",
    sources: ["job-boards", "careers-ats"],
    needs: "public",
    kind: "role",
    detector: "Rules: the weekly scan's work signal (fractional, interim, part-time leadership) and the title's function",
    threshold: "Still listed on its last read, posted in the last 60 days: always High (ROLE_P)",
    reqPerDay: 60,
    fns: each(ALL, "have"),
  },
  {
    id: "ended-seat",
    name: "A fractional seat in the function just ended",
    sources: ["member-contrib"],
    needs: "peer",
    kind: "seat",
    detector: "A member records the end month or Ended",
    threshold: "Ended in the last 6 months, not to a full-time hire: High (SEAT_P)",
    reqPerDay: 0,
    fns: each(ALL, "have"),
  },
  {
    id: "adjacent-hire",
    name: "A fractional leader hired in a function that usually comes first",
    sources: ["member-contrib", "fractional-sites"],
    needs: "peer",
    kind: "adjacent",
    detector: "The research's 16 transition rules by stage and ownership, moved by Merlin's own transitions",
    threshold: "Inside the rule's window, the team page read: High only on a strong rule; a thin-prior function at most Medium",
    reqPerDay: 0,
    fns: { ...each(ALL, "partial"), ...each(RULE_NAMED, "have") },
  },
  {
    id: "leader-departure",
    name: "A leader of the function gone from the company's own team page",
    sources: ["leadership-pages"],
    needs: "public",
    kind: "departure",
    detector: "Rules: the same team page read OK twice, the title's function and level. With RN_NEED the CEO and the titles the reader files under no function too (lib/leaders/late.ts)",
    threshold: "Gone in the last 2 months, no full-time replacement on the page: High (0.55)",
    reqPerDay: 2800,
    fns: { ...each(ALL, "partial"), ...each(TEAM_PAGE_FNS, "have") },
  },
  {
    id: "funding",
    name: "Raised money (SEC Form D, $1M or more)",
    sources: ["sec-edgar"],
    needs: "public",
    kind: "funding",
    detector: "Rules: the day's Form D index, matched by name and place, a fund or merger left out",
    threshold: "In the last 6 months: High for Finance, Marketing and Sales; Low for the rest (never sent)",
    reqPerDay: 200,
    fns: { ...each(ALL, "partial"), Finance: "have", Marketing: "have", Sales: "have" },
  },
  {
    id: "sales-build",
    name: "First full-time sales hires posted, or a jump in them",
    sources: ["careers-ats"],
    needs: "public",
    kind: "sales-build",
    detector: "Rules: AE, SDR and BDR titles counted on each read of the feed",
    threshold: "From none to some, or up 2 in 30 days: High for Sales once the team page is read; Medium for the rest",
    reqPerDay: 0,
    fns: { Sales: "have", RevOps: "have", People: "partial", Enablement: "partial" },
  },
  {
    id: "team-build",
    name: "A burst of full-time hires in the function",
    sources: ["careers-ats"],
    needs: "public",
    kind: "team-build",
    detector: "Rules: individual titles per function counted on each read of the feed",
    threshold: "Up 2 or more in 30 days: Medium at most (0.15 to 0.2)",
    reqPerDay: 0,
    fns: { Marketing: "have", Technology: "have", Finance: "have", People: "have", "Customer Success": "have" },
  },
  {
    id: "leader-arrival",
    name: "A new full-time leader in a function whose arrival brings this one",
    sources: ["leadership-pages"],
    needs: "public",
    kind: "arrival",
    detector: "Rules: the same team page read OK twice, ARRIVAL_PRIORS (a new CRO brings RevOps and enablement help)",
    threshold: "In the last 6 months: High for RevOps after a new sales leader (0.25)",
    reqPerDay: 0,
    fns: { RevOps: "have", Enablement: "have" },
  },
  {
    id: "headcount",
    name: "Size band rose to where the next seat usually comes",
    sources: ["about-pages", "member-contrib"],
    needs: "public",
    kind: "headcount",
    detector: "Rules: the employee band as it changes",
    threshold: "Into 51 to 200 people: High for People (rule 9, 0.3) once the team page is read",
    reqPerDay: 0,
    fns: { People: "have" },
  },
  {
    id: "leader-gap",
    name: "No leader of the function on the team page, at a stage where one is usual",
    sources: ["leadership-pages"],
    needs: "public",
    kind: "gap",
    detector: "Rules: a team page read in the last 90 days, the stage's share of seats",
    threshold: "A state, never High: warming",
    reqPerDay: 0,
    fns: each(["Finance", "Marketing", "Sales", "Technology", "Operations", "People"], "have"),
  },
  {
    id: "tenure",
    name: "A fractional seat in the function reached typical tenure",
    sources: ["member-contrib"],
    needs: "peer",
    kind: "tenure",
    detector: "Calendar: 12 and 19 months in (the median and average of ended seats)",
    threshold: "Medium at most: building",
    reqPerDay: 0,
    fns: each(ALL, "have"),
  },
  {
    id: "rehire",
    name: "The company hired a fractional before",
    sources: ["member-contrib"],
    needs: "peer",
    kind: "rehire",
    detector: "Calendar: a seat that ended 3 to 24 months ago",
    threshold: "Medium at most: building",
    reqPerDay: 0,
    fns: each(ALL, "have"),
  },

  /* ---------- the first wave (lib/radar/wave1.ts): read from what Merlin already keeps, no new crawling ---------- */
  {
    id: "leader-seat-posted",
    name: "A full-time leader seat in the function posted on the company's own board",
    sources: ["careers-ats"],
    needs: "public",
    kind: "leader-seat",
    detector: "Rules: State.careerRoles' function and leader flag (Head, VP, Director, Chief), full-time by isFullTimeRole; no model",
    threshold: "Still listed, posted in the last 45 days, and no full-time leader of the function on the team page or the posting reports to the CEO: High (an interim or fractional bridge); the seats it brings (RevOps and Enablement after Sales) Medium",
    reqPerDay: 0,
    fns: each(ALL, "have"),
  },
  {
    id: "first-seats-posted",
    name: "First seats in the function posted, reporting to the founder (a controller, a first PM, a contract manager, a first recruiter)",
    sources: ["careers-ats"],
    needs: "public",
    kind: "first-seats",
    detector: "Rules: careerRoles' posting cues (first hire, reports to the CEO or founders), or a team named; called the first only when the post says so, with no leader in place and no job like it open as long; no model",
    threshold: "The cue in the posting's own words, posted in the last 45 days, no leader of the function known: High",
    reqPerDay: 0,
    fns: each(ALL, "have"),
  },
  {
    id: "rapid-hiring",
    name: "Open roles on the company's own board jump (rapid hiring), a funded sales push, or 3+ sales hires in 90 days",
    sources: ["careers-ats", "sec-edgar", "dept-headcount"],
    needs: "public",
    kind: "rapid-hiring",
    detector: "Rules: careerRoles' count compared read to read; a raise of $1M or more with 5+ sales roles listed; the headcount read's recent sales hires (an estimate)",
    threshold: "Up 10 or more and by half in 30 days, no People leader on the team page: High for People; a funded push High for Finance; 3+ recent sales hires Medium for Sales, RevOps and Enablement",
    reqPerDay: 0,
    fns: { People: "have", Operations: "have", Finance: "have", Enablement: "have", RevOps: "have", Sales: "have" },
  },
  {
    id: "first-managers",
    name: "First manager or team lead seats posted (the first management layer)",
    sources: ["careers-ats"],
    needs: "public",
    kind: "first-managers",
    detector: "Rules: manager titles (not account, product or other individual manager roles) where only individual roles were listed before",
    threshold: "Two or more manager seats in 60 days, no People leader: High for People; Medium for Enablement, Operations and Customer Success",
    reqPerDay: 0,
    fns: { People: "have", Enablement: "have", Operations: "have", "Customer Success": "have" },
  },
  {
    id: "gtm-ai-build",
    name: "GTM engineer, AI SDR or GTM automation roles posted",
    sources: ["careers-ats"],
    needs: "public",
    kind: "gtm-ai",
    detector: "Rules: GTM engineer and automation titles in careerRoles",
    threshold: "The first such role in the last 45 days: High for AI GTM with no full-time AI GTM leader; Medium for RevOps and Enablement",
    reqPerDay: 0,
    fns: { "AI GTM": "have", RevOps: "have", Enablement: "have" },
  },
  {
    id: "leader-change-all",
    name: "Leadership change in any function, the CEO included",
    sources: ["leadership-pages"],
    needs: "public",
    kind: "leader-change",
    detector: "Rules: a new top leader (rank 0, a different name on two reads of the same team page) kept as an Executive arrival, and arrival pairs Crystal Ball had no prior for (a new CRO brings Partnerships, a new CPO brings Product Marketing)",
    threshold: "In the last 60 days: High for Executive and Operations after a CEO change; Medium for the pairs. Founder changes stay partial: the team page rarely says founder",
    reqPerDay: 0,
    fns: { Executive: "have", Operations: "have", Product: "have", "Product Marketing": "have", Partnerships: "have", Growth: "have", "Customer Success": "have", Finance: "have", People: "have" },
  },
  {
    id: "stale-seat",
    name: "A leader posting open 60 days or more, or reposted (a failed search)",
    sources: ["careers-ats"],
    needs: "public",
    kind: "stale-seat",
    detector: "Rules: a senior sales title still listed 60 days after Merlin first saw it, or its posted day 30+ days after first seen; every other function's leader title with RN_NEED",
    threshold: "Medium for the function (an interim leader bridges the search), and for RevOps after a sales leader's",
    reqPerDay: 0,
    fns: { ...each(ALL, "partial"), Sales: "have", RevOps: "have" },
  },
  {
    id: "trust-compliance",
    name: "A security or compliance program starts (a SOC 2, ISO 27001 or trust center claim, GRC roles)",
    sources: ["about-pages", "careers-ats"],
    needs: "public",
    kind: "trust",
    detector: "Rules: GRC and security titles in careerRoles; the claim's words in the About text Merlin keeps. A /security or /trust page read stays for the crawl wave",
    threshold: "A first GRC role in the last 60 days, no security leader: High for Technology; Medium for Legal. A claim alone is a warming state",
    reqPerDay: 0,
    fns: { Technology: "have", Legal: "have" },
  },
  {
    id: "regulated-exposure",
    name: "Regulated work in the company's own words (HIPAA, FDA, lending, insurance, money transmission, data protection)",
    sources: ["about-pages"],
    needs: "public",
    kind: "regulated",
    detector: "Rules: regime word lists on the About text Merlin already keeps; no model",
    threshold: "A state, warming alone; High for Legal only with a raise or a jump in size in the last 90 days and no general counsel listed",
    reqPerDay: 0,
    fns: { Legal: "have", Finance: "have", Operations: "have" },
  },
  {
    id: "platform-migration",
    name: "Postings name a migration or implementation (ERP, CRM move, data warehouse)",
    sources: ["careers-ats"],
    needs: "public",
    kind: "migration",
    detector: "Rules: system names and migration words in posting titles (Merlin keeps titles only; the posting text waits for the crawl wave)",
    threshold: "Two postings, or one leader posting, naming it in the last 45 days: High for Technology, RevOps (a CRM move) and Finance (an ERP); Medium for Operations",
    reqPerDay: 0,
    fns: { Technology: "have", RevOps: "have", Finance: "have", Operations: "have" },
  },
  {
    id: "partner-program",
    name: "A partner program named on the site, or a first partner manager posted",
    sources: ["about-pages", "careers-ats"],
    needs: "public",
    kind: "partner-program",
    detector: "Rules: partner program words in the About text; partner titles in careerRoles",
    threshold: "A first partner role in the last 60 days, no partnerships leader: High for Partnerships; Medium for Sales",
    reqPerDay: 0,
    fns: { Partnerships: "have", Sales: "have" },
  },
  {
    id: "plg-motion",
    name: "The sales motion on the website changed to product-led",
    sources: ["about-pages"],
    needs: "public",
    kind: "plg",
    detector: "Rules: the sales motion About already reads (lib/about/sells.ts), compared read to read (AboutStatus.motionWas)",
    threshold: "Changed to product-led in the last 90 days with a growth role posted: High for Growth; Medium for Product Marketing and RevOps",
    reqPerDay: 0,
    fns: { Growth: "have", "Product Marketing": "have", RevOps: "have" },
  },
  {
    id: "second-raise",
    name: "A second raise in 24 months, or an amended Form D raising the amount",
    sources: ["sec-edgar"],
    needs: "public",
    kind: "second-raise",
    detector: "Rules: the raises Merlin keeps, per company",
    threshold: "$5M or more in all, no CFO on the team page: High for Finance (investor reporting)",
    reqPerDay: 0,
    fns: { Finance: "have" },
  },
  {
    id: "member-need",
    name: "A member reports a need they heard (they asked me for a CFO), as a fact without the person",
    sources: ["member-contrib"],
    needs: "peer",
    kind: "member-need",
    detector: "A member says so (action needReport, a fact on the record earning 1 credit); never shown to the members who said it",
    threshold: "Said in the last 30 days: Medium; High once a second member says the same or a posting matches",
    reqPerDay: 0,
    fns: each(ALL, "have"),
  },
  {
    id: "connection-moved",
    name: "Someone the member knows took a new leadership seat (their own connections)",
    sources: ["member-connections"],
    needs: "peer",
    kind: "connection-moved",
    detector: "Rules: a new company for the same profile link in the member's own connections file, upload to upload; theirs alone, never shared",
    threshold: "A decision maker's title, new company in the last 90 days: High for that member only",
    reqPerDay: 0,
    fns: each(ALL, "have"),
  },
  {
    id: "people-move",
    name: "Someone the member worked with at a seat moved to another company (any title, any function)",
    sources: ["member-connections", "leadership-pages"],
    needs: "peer",
    kind: "people-move",
    detector: "Rules (RN_PEOPLE_MOVES=1): a person at a company where the member held a seat shows at a new company, by the member's own connections file, a team page or their own Google contacts; theirs alone",
    threshold: "Moved in the last 90 days: High for that member only, inside or outside their ideal client",
    reqPerDay: 0,
    fns: each(ALL, "have"),
  },
  {
    id: "investor-new-company",
    name: "A firm the member follows lists a new company on its portfolio page",
    sources: ["investor-portfolio"],
    needs: "public",
    kind: "investor-new-company",
    detector: "Rules: a daily read of the portfolio pages of the firms the member follows (lib/investors), new names matched by website domain",
    threshold: "New on the page in the last 30 days: High for that member only",
    reqPerDay: 0,
    fns: each(ALL, "have"),
  },
  {
    id: "investor-add-on",
    name: "A company a followed firm already owns adds another company (an add-on)",
    sources: ["investor-portfolio"],
    needs: "public",
    kind: "investor-add-on",
    detector: "Rules: a new name on a followed firm's page that the page groups under a company the firm already held",
    threshold: "Seen in the last 30 days: High for that member only",
    reqPerDay: 0,
    fns: each(ALL, "have"),
  },
  {
    id: "seat-need-revops",
    name: "A VP RevOps seat taking shape (a raise and GTM hiring, a new sales leader with a CRM move, junior ops roles, product-led first AEs, PE paths)",
    sources: ["careers-ats", "leadership-pages", "sec-edgar", "about-pages", "investor-portfolio"],
    needs: "public",
    kind: "seat-need",
    detector: "Rules: revopsSeatNeed's seven High paths and eight Medium parts; suppressed by an ops leader listed or under 20 people; a full-time RevOps leader role open labeled full-time",
    threshold: "Any High path with the team page read twice: High; one low-confidence read or a full-time role open: Medium. PE paths need ownership or State.pe on file",
    reqPerDay: 0,
    fns: { RevOps: "have" },
  },
  {
    id: "seat-need-sales",
    name: "A fractional sales leader seat taking shape (a leader gone, the founder still selling, a new operator, a capital event, succession, a motion shift, venture-backed with the CEO selling)",
    sources: ["careers-ats", "leadership-pages", "sec-edgar", "about-pages", "dept-headcount", "member-contrib"],
    needs: "public",
    kind: "seat-need",
    detector: "Rules: salesSeatNeed's paths A to G, stacked (A+C, B+E, D+A) above one alone; the seller count from a member's fact, the headcount read or State.sellers",
    threshold: "A Strong path with its inputs known: High. A seller count unknown, or one unconfirmed team page read: Medium",
    reqPerDay: 0,
    fns: { Sales: "have" },
  },
  {
    id: "seat-need-marketing",
    name: "A fractional marketing seat taking shape (a roll-up's identity, a revenue leader with no marketer, tool sprawl, a site change with outbound, a motion shift, a systems mandate)",
    sources: ["careers-ats", "leadership-pages", "about-pages", "dept-headcount", "investor-portfolio", "member-connections"],
    needs: "public",
    kind: "seat-need",
    detector: "Rules: marketingSeatNeed's paths M-A to M-F, each tagged (cmo, demand-gen, brand-pmm, marketing-ops, abm) and mapped to the closest function; the homepage's tools and marks read during the About read; a sales leader arrival raises Marketing 2 to 9 months later; a connection who became a revenue leader makes it High for that member",
    threshold: "A Strong path: High for Marketing, its tag's function a little below; else Medium",
    reqPerDay: 0,
    fns: { Marketing: "have", Growth: "have", "Product Marketing": "have", RevOps: "have" },
  },
  {
    id: "homepage-stack",
    name: "The marketing tools and ad tags on the company's own homepage, and how the site changed read to read",
    sources: ["about-pages"],
    needs: "public",
    detector: "Rules: script tags and hosts in the homepage HTML the About read already fetches (HubSpot, Marketo, Pardot, Segment, Intercom, Drift, ad tags and more); short names and a contact sales button compared read to read",
    threshold: "Feeds the marketing seat only (tool sprawl, a site change): never a signal alone",
    reqPerDay: 0,
    fns: { Marketing: "have", Growth: "partial", "Product Marketing": "partial" },
  },
  {
    id: "dept-headcount",
    name: "People in sales and six other departments, and recent hires, for shortlisted companies (an estimate)",
    sources: ["dept-headcount"],
    needs: "public",
    detector: "A paid lookup (1 credit, a miss free) for companies on a pipeline, a follow list or a recent Crystal Ball only, every 30 days, RN_HEADCOUNT_DAILY a day; a member's sales team size fact wins when newer",
    threshold: "Feeds the seat paths' seller count and the sales hiring variant; never High alone",
    reqPerDay: 100,
    fns: { Sales: "have", Marketing: "have", RevOps: "partial", "Customer Success": "partial", Finance: "partial", Operations: "partial", People: "partial", Technology: "partial" },
  },

  /* ---------- what is still missing or only partly there ---------- */
  {
    id: "pe-portfolio-add",
    name: "Newly listed on a PE or growth investor's portfolio page, the hold's age, add-ons and merged brands",
    sources: ["investor-portfolio", "newsroom"],
    needs: "public",
    detector: "Rules: a weekly read of about 400 firms' portfolio pages, new names matched by website domain, written to State.pe (since, deals, brands); the PE seat paths read it and never fire without it",
    threshold: "New on the page in the last 90 days, matched by domain: High for Finance (rule 13); Medium for Sales, Marketing, People, Operations. A hold of 4+ years: Medium for RevOps (exit prep)",
    reqPerDay: 60,
    fns: { Finance: "missing", Sales: "missing", Marketing: "missing", People: "missing", Operations: "missing", Executive: "missing", RevOps: "missing" },
    build: { days: 5, perMemberDay: 0.15 },
  },
  {
    id: "newsroom-events",
    name: "Acquisition, merger of brands, layoffs, new location or country, launch, rebrand or restructuring on the company's own newsroom",
    sources: ["newsroom", "about-pages"],
    needs: "public",
    kind: "news",
    detector: "Rules on a release's headline and its own lines (bought or merged, a new country or place, a launch, a product's last day, job cuts), read by lib/news with RN_NEWS=1; no model, and anything unclear is dropped",
    threshold: "Dated on the company's own newsroom, the company the actor, and a second sign on another fact (an open role, its team page, or what else the release says) for each function: Medium at most, for 90 to 270 days by event",
    reqPerDay: 300,
    fns: {
      Finance: "partial", Operations: "partial", People: "partial", Legal: "partial", Technology: "partial", Executive: "partial",
      "Product Marketing": "partial", Marketing: "partial", Partnerships: "partial", Enablement: "partial", Product: "partial", "Customer Success": "partial", Sales: "partial", RevOps: "partial", "AI GTM": "partial",
    },
    build: { days: 5, perMemberDay: 0.3 },
  },
  {
    id: "pricing-change",
    name: "A price or package change, a new offer or segment page, SMB to enterprise",
    sources: ["about-pages"],
    needs: "public",
    detector: "Rules: the pricing and segment pages kept and compared read to read (Merlin keeps no earlier pricing read yet)",
    threshold: "A change in the last 90 days: Strong input to the sales and marketing motion-shift paths; Medium alone",
    reqPerDay: 40,
    fns: { Sales: "missing", Marketing: "missing", Growth: "missing", "Product Marketing": "missing", RevOps: "missing", "AI GTM": "missing" },
    build: { days: 3, perMemberDay: 0.1 },
  },
  {
    id: "seller-departure",
    name: "A seller or sales manager gone from the company (below the leaders the team page lists)",
    sources: ["member-connections", "member-contrib"],
    needs: "peer",
    detector: "Rules: members' own connections files as counts only, upload to upload; a member's fact",
    threshold: "A seller gone in 90 days at a founder-led company: the Strong input to the sales seat's path B",
    reqPerDay: 0,
    fns: { Sales: "missing", Enablement: "missing", RevOps: "missing", "Customer Success": "missing", "AI GTM": "missing" },
    build: { days: 3, perMemberDay: 0.05 },
  },
  {
    id: "category-shock",
    name: "A regulatory or tariff hit to the company's category, or a regulated launch",
    sources: ["newsroom", "about-pages"],
    needs: "public",
    detector: "Rules: the category's regulator and tariff notices matched to the industry Merlin keeps; a launch's regulated words",
    threshold: "In the last 90 days: an input to the sales and marketing motion-shift paths",
    reqPerDay: 20,
    fns: { Sales: "missing", Legal: "missing", Marketing: "missing", "Product Marketing": "missing", Growth: "missing" },
    build: { days: 3, perMemberDay: 0.05 },
  },
  {
    id: "case-study-client",
    name: "A fractional's site or a public case study names the company as a client",
    sources: ["fractional-sites", "case-studies"],
    needs: "public",
    detector: "Rules: client names and logos on the sites own-sites already reads, matched by domain; an admin confirms before it counts as a seat",
    threshold: "A seat at Medium confidence; it feeds adjacent, ended-seat and rehire signals, never High on its own",
    reqPerDay: 200,
    fns: each(ALL, "partial"),
    build: { days: 4, perMemberDay: 0.1 },
  },
];

/** The matrix by function: each function's signals with their status for it, every function (Other included) in FUNCTIONS order. */
export function matrixByFunction(): { fn: string; signals: { id: string; name: string; status: Status; needs: Needs }[]; counts: Record<Status, number> }[] {
  return FUNCTIONS.map((fn) => {
    const signals = SIGNALS.flatMap((x) => (x.fns[fn] ? [{ id: x.id, name: x.name, status: x.fns[fn]!, needs: x.needs }] : []));
    const counts = { have: 0, partial: 0, missing: 0 };
    for (const x of signals) counts[x.status]++;
    return { fn, signals, counts };
  });
}

/** What a function is short of today, for the ranking: members short of the goal and the opportunities missing a short member a day. */
export interface FnShort {
  fn: string;
  members: number;
  short: number;
  shortfall: number;
}

export interface GapRank {
  id: string;
  name: string;
  /** Members a day it would lift (the sum over the functions it serves of short members times its reach there). */
  unblocked: number;
  /** Build days plus requests a day over REQUESTS_PER_DAY_UNIT. */
  cost: number;
  score: number;
  fns: string[];
}

/** Requests a day that weigh as one build day in the cost (judgment: ongoing load against one-off work). */
export const REQUESTS_PER_DAY_UNIT = 500;

/**
 * The missing and partial signals ranked by members unblocked per unit of cost. For each function a signal is partial or
 * missing in: its reach is the share of that function's short members it would lift to the goal, min(1, its high-intent
 * companies a member a day over the function's average shortfall a short member); unblocked is the sum of short
 * members times reach. Cost is build days plus requests a day over REQUESTS_PER_DAY_UNIT. Pure.
 */
export function rankGaps(byFn: readonly FnShort[], signals: readonly MatrixSignal[] = SIGNALS): GapRank[] {
  const fnShort = new Map(byFn.map((x) => [x.fn, x]));
  return signals
    .filter((x) => x.build)
    .map((x) => {
      const fns = Object.entries(x.fns).flatMap(([fn, st]) => (st !== "have" ? [fn] : []));
      let unblocked = 0;
      for (const fn of fns) {
        const f = fnShort.get(fn);
        if (!f || !f.short) continue;
        const gap = f.shortfall / f.short;
        unblocked += f.short * Math.min(1, x.build!.perMemberDay / gap);
      }
      const cost = x.build!.days + x.reqPerDay / REQUESTS_PER_DAY_UNIT;
      return { id: x.id, name: x.name, unblocked, cost, score: unblocked / cost, fns };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
