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
  | "member-connections";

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
    detector: "Rules: the same team page read OK twice, the title's function and level",
    threshold: "Gone in the last 2 months, no full-time replacement on the page: High (0.55)",
    reqPerDay: 2800,
    fns: { ...each(ALL, "partial"), ...each(TEAM_PAGE_FNS, "have"), Executive: "missing" },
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

  /* ---------- what is missing or only partly there ---------- */
  {
    id: "leader-seat-posted",
    name: "A full-time leader seat in the function posted on the company's own board",
    sources: ["careers-ats"],
    needs: "public",
    detector: "Rules: State.careerRoles already keeps each role's function and leader flag (Head, VP, Director, Chief); no model",
    threshold: "Still listed, posted in the last 45 days, and no full-time leader of the function on the team page or the posting reports to the CEO: High (an interim or fractional bridge)",
    reqPerDay: 0,
    fns: each(ALL, "partial"),
    build: { days: 2, perMemberDay: 0.4 },
  },
  {
    id: "first-seats-posted",
    name: "First seats in the function posted, reporting to the founder (a controller, a first PM, a contract manager, a first recruiter)",
    sources: ["careers-ats"],
    needs: "public",
    detector: "Rules: careerRoles' posting cues (first hire, reports to the CEO or founders) and per-function title lists; no model",
    threshold: "The cue in the posting's own words, posted in the last 45 days, no leader of the function known: High",
    reqPerDay: 0,
    fns: each(ALL, "partial"),
    build: { days: 2, perMemberDay: 0.3 },
  },
  {
    id: "rapid-hiring",
    name: "Open roles on the company's own board jump (rapid hiring)",
    sources: ["careers-ats"],
    needs: "public",
    detector: "Rules: careerRoles' count across functions compared read to read",
    threshold: "Up 10 or more and by half in 30 days, no People leader on the team page: High for People; Medium for the rest",
    reqPerDay: 0,
    fns: { People: "partial", Operations: "missing", Finance: "missing", Enablement: "missing" },
    build: { days: 1, perMemberDay: 0.2 },
  },
  {
    id: "first-managers",
    name: "First manager or team lead seats posted (the first management layer)",
    sources: ["careers-ats"],
    needs: "public",
    detector: "Rules: manager titles in a function where only individual roles were listed before",
    threshold: "Two or more manager seats in 60 days, no People leader: High for People; Medium for Enablement and Operations",
    reqPerDay: 0,
    fns: { People: "missing", Enablement: "missing", Operations: "missing", "Customer Success": "missing" },
    build: { days: 2, perMemberDay: 0.1 },
  },
  {
    id: "gtm-ai-build",
    name: "GTM engineer, AI SDR or GTM automation roles posted",
    sources: ["careers-ats"],
    needs: "public",
    detector: "Rules: functionOf already reads these titles as AI GTM in careerRoles",
    threshold: "The first such role in the last 45 days at a company with a sales team: High for AI GTM; Medium for RevOps",
    reqPerDay: 0,
    fns: { "AI GTM": "partial", RevOps: "missing", Enablement: "missing" },
    build: { days: 1, perMemberDay: 0.1 },
  },
  {
    id: "leader-change-all",
    name: "Leadership change in any function, the CEO and founders included",
    sources: ["leadership-pages"],
    needs: "public",
    detector: "Rules: keep CEO and founder changes the team page read already sees (classifyTitle drops them now), and more arrival pairs (a new CEO brings Operations and Finance, a new CPO brings Product Marketing, a new CRO brings Partnerships)",
    threshold: "Seen on two reads of the same page, in the last 60 days: High for Executive and Operations after a CEO change; Medium for the pairs",
    reqPerDay: 0,
    fns: { Executive: "missing", Operations: "partial", Product: "partial", "Product Marketing": "missing", Partnerships: "missing", Growth: "missing", "Customer Success": "missing" },
    build: { days: 2, perMemberDay: 0.15 },
  },
  {
    id: "pe-portfolio-add",
    name: "Newly listed on a PE or growth investor's portfolio page",
    sources: ["investor-portfolio"],
    needs: "public",
    detector: "Rules: a weekly read of about 400 firms' portfolio pages, new names matched by website domain; sets ownership PE-backed, which every prior already reads (rules 13 and 14)",
    threshold: "New on the page in the last 90 days, matched by domain: High for Finance (rule 13, 0.5 to 0.65 in 0 to 3 months); Medium for Sales, Marketing, People, Operations",
    reqPerDay: 60,
    fns: { Finance: "missing", Sales: "missing", Marketing: "missing", People: "missing", Operations: "missing", Executive: "missing" },
    build: { days: 5, perMemberDay: 0.15 },
  },
  {
    id: "newsroom-events",
    name: "Acquisition, new location or country, launch, or restructuring on the company's own newsroom",
    sources: ["newsroom", "about-pages"],
    needs: "public",
    detector: "Rules on release titles and first lines (acquires, merges with, opens, expands to, launches, restructuring); a model only for the titles the rules can't place, expected under 5%",
    threshold: "Dated in the last 60 days on the company's own newsroom, the company the actor: High for the function the event names (Finance, Operations, People and Legal after an acquisition; Operations, People and Legal after a new country; Product Marketing after a launch); else Medium",
    reqPerDay: 300,
    fns: {
      Finance: "missing", Operations: "missing", People: "missing", Legal: "missing", Technology: "missing", Executive: "missing",
      "Product Marketing": "partial", Marketing: "missing", Partnerships: "missing", Enablement: "missing", Product: "missing",
    },
    build: { days: 5, perMemberDay: 0.3 },
  },
  {
    id: "trust-compliance",
    name: "A security or compliance program starts (a trust page, SOC 2, ISO 27001 or HIPAA claim, GRC roles)",
    sources: ["about-pages", "careers-ats"],
    needs: "public",
    detector: "Rules: a /security or /trust page read once a quarter, the claim's words; GRC and security titles in careerRoles",
    threshold: "A first claim or a first GRC role in the last 60 days, B2B, $1M or more revenue, no security leader on the team page: High for Technology (rule 11, a CISO); Medium for Legal",
    reqPerDay: 80,
    fns: { Technology: "missing", Legal: "missing" },
    build: { days: 3, perMemberDay: 0.15 },
  },
  {
    id: "regulated-exposure",
    name: "Regulated work in the company's own words (HIPAA, FDA, lending, insurance, money transmission, data protection)",
    sources: ["about-pages"],
    needs: "public",
    detector: "Rules: regime word lists on the About text Merlin already keeps; a model only for the ambiguous mentions",
    threshold: "A state, warming alone; High for Legal only with an expansion, acquisition or raise in the last 90 days and no general counsel on the team page",
    reqPerDay: 0,
    fns: { Legal: "missing", Finance: "missing", Operations: "missing" },
    build: { days: 2, perMemberDay: 0.05 },
  },
  {
    id: "platform-migration",
    name: "Postings name a migration or implementation (ERP, CRM move, replatform, data warehouse)",
    sources: ["careers-ats"],
    needs: "public",
    detector: "Rules: system names and migration words in posting text (the feeds return it; Merlin keeps titles only today)",
    threshold: "Two postings, or one leader posting, naming it in the last 45 days: High for Technology, RevOps (a CRM move) and Finance (an ERP)",
    reqPerDay: 0,
    fns: { Technology: "missing", RevOps: "missing", Finance: "missing", Operations: "missing" },
    build: { days: 3, perMemberDay: 0.1 },
  },
  {
    id: "partner-program",
    name: "A partner program or marketplace listing launched, or a first partner manager posted",
    sources: ["about-pages", "careers-ats"],
    needs: "public",
    detector: "Rules: a /partners page appearing, partner titles in careerRoles",
    threshold: "First seen in the last 60 days, no partnerships leader: High for Partnerships; Medium for Sales",
    reqPerDay: 40,
    fns: { Partnerships: "missing", Sales: "missing" },
    build: { days: 3, perMemberDay: 0.1 },
  },
  {
    id: "plg-motion",
    name: "Self-serve or a free trial added to the pricing page",
    sources: ["about-pages"],
    needs: "public",
    detector: "Rules: the sales motion About already reads (lib/about/sells.ts), compared read to read",
    threshold: "Changed to product-led in the last 90 days with a growth or lifecycle role posted: High for Growth; Medium for Product Marketing",
    reqPerDay: 20,
    fns: { Growth: "partial", "Product Marketing": "missing", RevOps: "missing" },
    build: { days: 2, perMemberDay: 0.05 },
  },
  {
    id: "second-raise",
    name: "A second raise in 18 months, or an amended Form D raising the amount",
    sources: ["sec-edgar"],
    needs: "public",
    detector: "Rules: the raises Merlin keeps, per company",
    threshold: "$5M or more in all, no CFO on the team page: High for Finance (investor reporting)",
    reqPerDay: 0,
    fns: { Finance: "partial" },
    build: { days: 1, perMemberDay: 0.05 },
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
  {
    id: "member-need",
    name: "A member reports a need they heard (they asked me for a CFO), as a fact without the person",
    sources: ["member-contrib"],
    needs: "peer",
    detector: "A member says so (pass a lead, a fact on the record), earning a credit as any fact does",
    threshold: "Said in the last 30 days: Medium; High once a second member confirms it or a posting matches",
    reqPerDay: 0,
    fns: each(ALL, "partial"),
    build: { days: 3, perMemberDay: 0.05 },
  },
  {
    id: "connection-moved",
    name: "Someone the member knows took a new leadership seat (their own connections)",
    sources: ["member-connections"],
    needs: "peer",
    detector: "Rules: a new title or company in the member's own connections file or contacts, compared import to import; theirs alone, never shared",
    threshold: "A decision maker's title, new company in the last 90 days: High for that member only",
    reqPerDay: 0,
    fns: each(ALL, "partial"),
    build: { days: 3, perMemberDay: 0.1 },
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
