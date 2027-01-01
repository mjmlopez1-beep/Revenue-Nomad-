/**
 * What kind of opportunity an open listing is, and what kind of company posted it (owner review,
 * 2026-12-18). A talent network's evergreen "join our advisor network" posting is not a company
 * hiring a fractional, and counting it as one inflated Hiring now: in one 30-day window, 15 of 36
 * listings read as fractional came from one advisor network, and every one in the last 7 days did.
 *
 * Listing kinds, and where each one counts:
 *   direct     a direct end client                        active demand
 *   via        a confirmed engagement through an intermediary (a staffing firm posting "on behalf
 *              of our client")                             active demand, labeled "Through {intermediary}"
 *   firm       a fractional consulting firm                a channel partner
 *   network    a fractional talent network                 a network opportunity
 *   staffing   a staffing agency, no client confirmed      an intermediary
 *   marketplace a marketplace                              a distribution channel
 *   evergreen  an evergreen talent application             never active demand
 *   fulltime   a full-time opening                         a buying signal, not a fractional role
 *   project    an individual contributor contract          a separate project category
 *
 * Only direct and via count as active demand (countsAsDemand): open fractional roles, Crystal
 * Ball's hiring now, alerts, the weekly email's counts and the connector's list_open_roles and
 * find_clients. The rest stay on file with their kind and reason, in their own labeled group.
 * Nothing is dropped.
 *
 * Rules only, in this order: the posting's own words (an evergreen cue, a full-time tell, a
 * named client engagement), the poster (a small hand list, then lib/firms.ts and the company's
 * About), the same posting listed for many functions, then the work itself (an individual
 * contributor contract). Shared by server and client: no Node imports.
 */
import { firmKey, firmReason, firmSite } from "./firms";
import { isFullTimeRole } from "./matchRules";
import { evergreenTitle } from "./openings";
import { isDirectorPlus, isGtmTitle } from "./seniority";
import { RECRUITING_TRADE, titleHead } from "./tableFields";

export type OppKind = "direct" | "via" | "firm" | "network" | "staffing" | "marketplace" | "evergreen" | "fulltime" | "project";
export type PosterKind = "client" | "firm" | "network" | "staffing" | "marketplace";

export const OPP_KINDS: readonly OppKind[] = ["direct", "via", "firm", "network", "staffing", "marketplace", "evergreen", "fulltime", "project"];

export interface OppClass {
  kind: OppKind;
  poster: PosterKind;
  /** Why, in a few plain words, for the record and the audit. Never a person's name. */
  why: string;
}

/** Where a listing counts. */
export type OppGroup = "demand" | "network" | "buying" | "project";

/* ---------- the hand list ---------- */

/**
 * Talent networks, staffing firms and marketplaces the rules can miss, by name and website. A
 * firm whose name is a common word goes in by website only. Admins extend these here.
 */
export const KNOWN_NETWORKS: { name: string; site?: string }[] = [
  { name: "Arootah", site: "arootah.com" },
  { name: "Business Talent Group", site: "businesstalentgroup.com" },
  { name: "Catalant", site: "catalant.com" },
  { name: "Toptal", site: "toptal.com" },
  { name: "Go Fractional", site: "gofractional.com" },
  { name: "GoFractional" },
  { name: "Paro", site: "paro.ai" },
  { name: "Expert360", site: "expert360.com" },
];
export const KNOWN_STAFFING: { name: string; site?: string }[] = [
  { name: "Robert Half", site: "roberthalf.com" },
  { name: "Protiviti", site: "protiviti.com" },
  { name: "Kforce", site: "kforce.com" },
  { name: "Insight Global", site: "insightglobal.com" },
  { name: "TEKsystems", site: "teksystems.com" },
  { name: "Aerotek", site: "aerotek.com" },
  { name: "Randstad", site: "randstad.com" },
  { name: "Adecco", site: "adecco.com" },
  { name: "ManpowerGroup", site: "manpowergroup.com" },
  { name: "Kelly Services", site: "kellyservices.com" },
  { name: "Michael Page", site: "michaelpage.com" },
  { name: "Hays", site: "hays.com" },
  { name: "Korn Ferry", site: "kornferry.com" },
  { name: "Heidrick & Struggles", site: "heidrick.com" },
  { name: "Cherry Bekaert" },
  { name: "Vaco", site: "vaco.com" },
  { name: "Atrium Staffing" },
  { name: "Lucas Group" },
  { name: "Hollister Staffing" },
  { name: "Aquent", site: "aquent.com" },
  { name: "Creative Circle", site: "creativecircle.com" },
  // The big ones a job board does not mark as recruiters (Indeed marks none).
  { name: "LHH", site: "lhh.com" },
  { name: "Lee Hecht Harrison" },
  { name: "Aston Carter", site: "astoncarter.com" },
  { name: "Accountemps", site: "accountemps.com" },
  { name: "OfficeTeam" },
  { name: "Robert Half Management Resources" },
  { name: "Robert Half Finance & Accounting" },
  { name: "The Adecco Group", site: "adeccogroup.com" },
  { name: "Akkodis", site: "akkodis.com" },
  { name: "Allegis Group", site: "allegisgroup.com" },
  { name: "Actalent", site: "actalentservices.com" },
  { name: "Major, Lindsey & Africa", site: "mlaglobal.com" },
  { name: "Manpower", site: "manpower.com" },
  { name: "Experis", site: "experis.com" },
  { name: "Jefferson Wells", site: "jeffersonwells.com" },
  { name: "Kelly Services US", site: "kellyservices.us" },
  { name: "Spherion", site: "spherion.com" },
  { name: "Randstad USA", site: "randstadusa.com" },
  { name: "Randstad Digital" },
  { name: "Tatum by Randstad", site: "tatum-us.com" },
  { name: "Ajilon", site: "ajilon.com" },
  { name: "Accounting Principals", site: "accountingprincipals.com" },
  { name: "Parker + Lynch", site: "parkerlynch.com" },
  { name: "The Mergis Group" },
  { name: "Addison Group", site: "addisongroup.com" },
  { name: "Beacon Hill Staffing Group", site: "beaconhillstaffing.com" },
  { name: "Beacon Hill Solutions Group", site: "bhsg.com" },
  { name: "Ledgent" },
  { name: "Roth Staffing", site: "rothstaffing.com" },
  { name: "Volt Workforce Solutions", site: "volt.com" },
  { name: "Apex Systems", site: "apexsystems.com" },
  { name: "The Judge Group", site: "judge.com" },
  { name: "Judge Group" },
  { name: "Motion Recruitment", site: "motionrecruitment.com" },
  { name: "Jobot", site: "jobot.com" },
  { name: "CyberCoders", site: "cybercoders.com" },
  { name: "Express Employment Professionals", site: "expresspros.com" },
  { name: "PrideStaff", site: "pridestaff.com" },
  { name: "AppleOne", site: "appleone.com" },
  { name: "LaSalle Network", site: "thelasallenetwork.com" },
  { name: "Solomon Page", site: "solomonpage.com" },
  { name: "Highspring", site: "highspring.com" },
  { name: "Creative Financial Staffing", site: "cfstaffing.com" },
  { name: "Robert Walters", site: "robertwalters.com" },
  { name: "Page Executive", site: "pageexecutive.com" },
  { name: "PageGroup", site: "page.com" },
  { name: "Harvey Nash", site: "harveynash.com" },
  { name: "Nigel Frank International", site: "nigelfrank.com" },
  { name: "Collabera", site: "collabera.com" },
  { name: "Artech", site: "artech.com" },
  { name: "Mastech Digital", site: "mastechdigital.com" },
  { name: "TalentBurst", site: "talentburst.com" },
  { name: "Russell Reynolds Associates", site: "russellreynolds.com" },
  { name: "Spencer Stuart", site: "spencerstuart.com" },
  { name: "Egon Zehnder", site: "egonzehnder.com" },
  { name: "DHR Global", site: "dhrglobal.com" },
  { name: "WittKieffer", site: "wittkieffer.com" },
  { name: "Witt/Kieffer" },
  { name: "B.E. Smith", site: "besmith.com" },
  { name: "AMN Healthcare", site: "amnhealthcare.com" },
  { name: "Boyden", site: "boyden.com" },
  { name: "Odgers Berndtson", site: "odgersberndtson.com" },
  { name: "Diversified Search Group", site: "diversifiedsearchgroup.com" },
  { name: "ZRG Partners", site: "zrgpartners.com" },
  { name: "Isaacson, Miller", site: "imsearch.com" },
  { name: "Stanton Chase", site: "stantonchase.com" },
  { name: "Daversa Partners", site: "daversapartners.com" },
];
export const KNOWN_MARKETPLACES: { name: string; site?: string }[] = [
  { name: "Upwork", site: "upwork.com" },
  { name: "Fiverr", site: "fiverr.com" },
  { name: "MarketerHire", site: "marketerhire.com" },
  { name: "A.Team", site: "a.team" },
  { name: "Braintrust", site: "usebraintrust.com" },
  { name: "Contra", site: "contra.com" },
  { name: "Malt", site: "malt.com" },
  { name: "Comatch" },
  { name: "Gun.io", site: "gun.io" },
  { name: "Growtal", site: "growtal.com" },
  { name: "Mayple", site: "mayple.com" },
  { name: "Crossover", site: "crossover.com" },
];

const listOf = (xs: { name: string; site?: string }[]) => ({ names: new Set(xs.map((x) => firmKey(x.name))), sites: new Set(xs.flatMap((x) => (x.site ? [firmSite(x.site)] : []))) });
const HAND: [PosterKind, ReturnType<typeof listOf>][] = [
  ["network", listOf(KNOWN_NETWORKS)],
  ["staffing", listOf(KNOWN_STAFFING)],
  ["marketplace", listOf(KNOWN_MARKETPLACES)],
];

/* ---------- the posting's own words ---------- */

/** Text as the cues read it: lowercase, one space, curly quotes straight, tags out. */
export const cueText = (raw: unknown) =>
  String(raw ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/[’‘]/g, "'")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .toLowerCase();

/**
 * An evergreen talent application: joining a network or a pool, with no engagement behind it.
 * Strong cues decide on their own. Weak ones are also the boilerplate at the foot of a direct
 * client's posting ("Not the right fit? Join our talent community for future openings"), so they
 * decide only in the title, at a poster that is not a client, or on a posting listed for many functions.
 */
export const EVERGREEN_CUES: [RegExp, string][] = [
  [/\bdoes not (?:guarantee|promise|ensure)(?: you)?(?: an?| any)? (?:placement|engagement|assignment|role|project|work|position|opportunity)/, "posting says joining does not guarantee placement"],
  [/\b(?:no|not a) guarantee(?:d)? (?:of )?(?:placement|engagement|assignment|work)/, "posting says joining does not guarantee placement"],
  [/\b(?:advisor|advisory|expert|executive|consultant|interim) network\b/, "posting is for an advisor network"],
  [/\b(?:general|evergreen|pipeline|standing) (?:application|requisition|posting)\b/, "posting is an evergreen application"],
  [/\b(?:we|our team) will (?:reach out|contact you|be in touch) (?:when|if|as) (?:a |an )?(?:suitable |matching |relevant |new )?(?:opportunit|engagement|client|role|project)/, "posting says it will reach out when work comes up"],
  [/\bas (?:client )?(?:opportunities|engagements|projects) (?:arise|become available|come up)\b/, "posting says work comes as it arises"],
];
export const EVERGREEN_WEAK: [RegExp, string][] = [
  [/\bjoin (?:our|the) (?:growing |exclusive |curated |global |vetted |elite )*(?:advisor|advisory|talent|expert|executive|consultant|fractional|freelance|interim|leadership|cfo|cmo)?\s?(?:network|bench|pool|community|roster|collective|marketplace)\b/, "posting asks you to join a network"],
  [/\btalent (?:pool|community|network|bench)\b/, "posting is for a talent pool"],
  [/\b(?:our|the) bench of\b|\bjoin (?:our|the) bench\b|\bon (?:our|the) bench\b/, "posting is for a bench"],
  [/\b(?:for )?future (?:client )?(?:opportunities|engagements|assignments|openings)\b/, "posting is for future opportunities"],
];

/** A posting that names (or vouches for) a real client engagement behind an intermediary. */
export const CLIENT_CUES: [RegExp, string][] = [
  [/\bon behalf of (?:a|an|our|one of our) (?:valued |trusted |confidential |growing )*client/, "posting is on behalf of a client"],
  [/\bour client,? (?:a|an|is|who|has|seeks|needs|based)\b/, "posting names a client engagement"],
  [/\b(?:for|with) one of our (?:valued |trusted )?clients\b/, "posting names a client engagement"],
  [/\b(?:a|an) client of ours\b/, "posting names a client engagement"],
  [/\bour client is (?:seeking|looking|hiring|searching)\b/, "posting names a client engagement"],
  [/\bthe client is (?:a|an)\b/, "posting names a client engagement"],
  // The intake's own unnamed-client words (lib/scan/clean.ts UNNAMED_CLIENT).
  [/\b(?:our|my) client(?:'s| has| seeks| needs| requires| wants| was)\b/, "posting names a client engagement"],
  [/\bfor (?:a|an|our|my) (?:confidential |stealth |[a-z]+[- ]stage )?client\b/, "posting is for a client"],
];

/** The poster places talent with clients, with no one engagement named. */
export const INTERMEDIARY_CUES: [RegExp, string][] = [
  [/\b(?:place|places|placing|match|matches|matching|connect|connects|connecting) (?:[a-z-]+ ){0,3}(?:with|into) (?:one of )?our clients\b/, "posting places talent with its clients"],
  [/\bwe (?:are|'re) (?:a|an) (?:staffing|recruiting|recruitment|search) (?:firm|agency|company|partner)\b/, "poster is a staffing firm"],
];

/** About texts that say the company is a staffing, recruiting or search firm. */
const STAFFING_ABOUT: [RegExp, string][] = [
  [/\b(?:staffing|recruiting|recruitment|talent acquisition|executive search|search) (?:firm|agency|company|partner|services|solutions)\b/, "About says a staffing firm"],
  [/\b(?:provides?|providing) (?:temporary|contract|interim|direct hire|permanent) (?:staffing|placement|talent)/, "About says a staffing firm"],
];
/** About texts that say the company runs a talent network or advisor network. */
const NETWORK_ABOUT: [RegExp, string][] = [
  [/\b(?:advisor|advisory|expert|talent|executive|consultant) network\b/, "About says a talent network"],
  [/\b(?:network|community|bench|roster) of (?:\w+ ){0,3}(?:advisors|experts|executives|consultants|cfos|cmos|leaders|professionals|freelancers)\b/, "About says a talent network"],
  [/\btalent solutions\b.*\badvis/, "About says a talent network"],
];

/** A leadership seat by title: an individual contributor contract has none of these. */
const LEAD_TITLE = /\b(?:chief|head|vp|vice president|svp|evp|director|lead|leader|principal|partner|founding|c[a-z]{1,3}o|cfo|cmo|cro|coo|cto|cio|ciso|cpo|chro|controller|general counsel|gm|general manager|fractional|interim|advis[eo]r|executive)\b/i;
/** A title or type that says the work is a contract of hours, not a seat. */
const CONTRACT_WORK = /\b(?:contract|contractor|freelance|freelancer|1099|hourly|per project|project[\s-]based|gig)\b/i;

/** Someone who hires for the company ("GTM Recruiter", "Talent Acquisition Partner"): never the seat a company hires a fractional leader for, whatever function it was filed under (owner audit 2026-12-03). */
const RECRUITING = /\b(?:recruit(?:er|ers|ing|ment)?|talent (?:acquisition|partner|sourcer|sourcing)|sourcer|headhunt\w*)\b/i;
/** The title ends with the person who recruits, a level or an arrangement after it or not, and the words before that say whom they hire ("GTM Recruiter II", "Sales Recruiting Manager"). */
const RECRUITS =
  /\b(?:recruiters?|sourcers?|headhunters?|talent (?:acquisition(?: partner)?|partner|sourcer)|(?:recruit(?:ing|ment)|talent (?:acquisition|sourcing)) (?:manager|lead|leader|coordinator|specialist|consultant|partner|associate|assistant|analyst|advis[eo]r))(?:\s+(?:i{1,3}|iv|v|[1-5]|(?:level|grade)\s+\w{1,3}|senior|sr\.?|junior|jr\.?|lead|principal|staff|remote|hybrid|contract|contractor|part[\s-]time|full[\s-]time))*$/i;
/** Another job named before it ("Sales Manager and Recruiter", "Sales / Recruiter"): that job is done too. */
const JOB_BEFORE = /\b(?:manager|lead|leader|head|executive|specialist|consultant|analyst|advis[eo]r|coordinator|strategist|marketer|representative|rep|associate|engineer|architect)\b|(?:&|\/|\band)\s*$/i;
const LEVEL_FIRST = /^(?:(?:lead|senior|sr\.?|principal|staff|fractional|interim|contract|freelance|part[\s-]time|full[\s-]time)\s+)+/i;
/**
 * Recruiting is the job itself. What follows a comma, a bracket, a dash or "for" says where or for whom ("Fractional Sales Lead
 * (Recruitment Agency)", "Account Executive, Recruiting"), and a title that names sales, marketing, GTM or RevOps work is that work.
 */
export function isRecruiterTitle(title: string | null | undefined): boolean {
  const t = String(title ?? "").replace(/^\s*(?:[([][^)\]]*[)\]]\s*)+/, "");
  const job = titleHead(t.replace(RECRUITING_TRADE, " ")).trim();
  if (!RECRUITING.test(job)) return false;
  const by = RECRUITS.exec(job);
  return (!!by && !JOB_BEFORE.test(job.slice(0, by.index).replace(LEVEL_FIRST, ""))) || !isGtmTitle(job);
}
/** A founding director of a bank not open yet ("Director & Organizer"): a board seat bought in, not a leader's job. */
const ORGANIZER_TITLE = /\bdirectors?\s*(?:&|and|\/|,)\s*organizers?\b|\borganizers?\s*(?:&|and|\/|,)\s*directors?\b/i;

/* ---------- the poster ---------- */

export interface PosterInput {
  company: string;
  domain?: string | null;
  about?: string | null;
}

/** The kind of company that posted, and why: the hand list, then lib/firms.ts, then its About. */
export function posterOf(p: PosterInput): { poster: PosterKind; why: string } {
  const key = firmKey(p.company);
  const site = firmSite(p.domain);
  for (const [kind, l] of HAND) if ((key && l.names.has(key)) || (site && l.sites.has(site))) return { poster: kind, why: `known ${POSTER_WORD[kind]}` };
  const about = cueText(p.about);
  const firm = firmReason({ name: p.company, website: p.domain ?? null, about: p.about ?? null });
  if (firm === "talent network or marketplace") return { poster: /marketplace|platform/.test(about) ? "marketplace" : "network", why: firm };
  if (about) {
    for (const [re, why] of NETWORK_ABOUT) if (re.test(about)) return { poster: "network", why };
    for (const [re, why] of STAFFING_ABOUT) if (re.test(about)) return { poster: "staffing", why };
  }
  if (firm && firm !== "placeholder name") return { poster: "firm", why: firm };
  return { poster: "client", why: "" };
}

const POSTER_WORD: Record<PosterKind, string> = { client: "client", firm: "fractional firm", network: "talent network", staffing: "staffing firm", marketplace: "marketplace" };
const POSTER_LISTING: Record<Exclude<PosterKind, "client">, OppKind> = { firm: "firm", network: "network", staffing: "staffing", marketplace: "marketplace" };

/* ---------- one listing ---------- */

export interface ListingInput extends PosterInput {
  title: string;
  /** The posting's text, when the board gave it. */
  text?: string | null;
  /** The engagement type on file ("Fractional", "Project", "Full-time"). */
  type?: string | null;
  /** The board's employment type ("Part-time", "Contract"). */
  employment?: string | null;
  /** How many functions the same poster listed this same posting under in one scan (markReposts). */
  functionsListed?: number;
  /** The intake read the poster as a recruiter or staffing firm (lib/scan/clean.ts posterKindOf): never a client. */
  intermediary?: boolean;
}

/** The same posting listed under this many functions or more is a network's call for talent, not a seat. */
export const REPOST_FUNCTIONS = 3;

export function classifyListing(x: ListingInput): OppClass {
  const text = cueText(`${x.title} ${x.text ?? ""}`);
  const found = posterOf(x);
  // A poster the intake read as a recruiter or staffing firm is one, whatever the hand list knows.
  const p = x.intermediary && found.poster === "client" ? { poster: "staffing" as PosterKind, why: "a recruiter or staffing firm by name" } : found;
  const match = (cues: [RegExp, string][]) => cues.find(([re]) => re.test(text))?.[1] ?? null;
  // A listing the same poster put up under many functions: a call for talent, whoever posted it.
  const reposted = (x.functionsListed ?? 0) >= REPOST_FUNCTIONS;
  const weak = EVERGREEN_WEAK.filter(([re]) => re.test(text));
  const weakDecides = weak.length > 0 && (p.poster !== "client" || reposted || weak.some(([re]) => re.test(cueText(x.title))));
  const evergreen = (evergreenTitle(x.title) ? "posting is an open application, not a job" : null) ?? match(EVERGREEN_CUES) ?? (weakDecides ? weak[0][1] : null);
  const poster: PosterKind = p.poster === "client" && ((evergreen && !evergreenTitle(x.title)) || reposted) ? "network" : p.poster;
  if (evergreen) return { kind: "evergreen", poster, why: evergreen };
  if (isFullTimeRole({ type: x.type ?? null, title: x.title }) || /^\s*full[\s-]?time\b/i.test(String(x.employment ?? "")))
    return { kind: "fulltime", poster, why: "a full-time opening" };
  const client = match(CLIENT_CUES);
  if (client) return { kind: "via", poster: poster === "client" ? "staffing" : poster, why: client };
  if (reposted) return { kind: "network", poster, why: `the same posting is listed for ${x.functionsListed} functions` };
  if (poster !== "client") return { kind: POSTER_LISTING[poster], poster, why: p.why || `posted by a ${POSTER_WORD[poster]}` };
  const middle = match(INTERMEDIARY_CUES);
  if (middle) return { kind: "staffing", poster: "staffing", why: middle };
  if (isRecruiterTitle(x.title) && !isDirectorPlus(x.title)) return { kind: "project", poster, why: "hires for the company, not a leader's seat" };
  if (ORGANIZER_TITLE.test(x.title)) return { kind: "project", poster, why: "a bank organizer's board seat, not a leader's job" };
  const contract = String(x.type ?? "") === "Project" || CONTRACT_WORK.test(`${x.title} ${x.employment ?? ""}`);
  if (contract && !LEAD_TITLE.test(x.title)) return { kind: "project", poster, why: "an individual contributor contract" };
  return { kind: "direct", poster: "client", why: "" };
}

/**
 * The kind a stored listing reads as now: the one the scan stored from the posting's words, unless
 * that was direct (or none was stored) and the poster or the title now says otherwise. So a firm
 * added to the hand list later changes its old listings too, with no new scan. An open application or a full-time job by
 * its title or type is one whatever was stored.
 */
export function kindNow(stored: Partial<OppClass> | null | undefined, x: ListingInput): OppClass {
  if (evergreenTitle(x.title) || isFullTimeRole({ type: x.type ?? null, title: x.title })) return classifyListing({ ...x, text: null });
  if (stored?.kind && stored.kind !== "direct" && OPP_KINDS.includes(stored.kind)) return { kind: stored.kind, poster: stored.poster ?? "client", why: stored.why ?? "" };
  return classifyListing({ ...x, text: null });
}

/** Counts as active demand: a direct client, or a confirmed engagement through an intermediary. A listing with no kind is direct. */
export const countsAsDemand = (kind: OppKind | null | undefined) => !kind || kind === "direct" || kind === "via";
/**
 * Counts toward the company it is filed under as hiring: a direct client only. A confirmed engagement through an
 * intermediary is filed under the poster, a recruiter or staffing firm, while the client goes unnamed: it is demand in
 * the role lists, labeled "Through {poster}", and never adds to any company's hiring count or a count of companies.
 */
export const companyHiring = (kind: OppKind | null | undefined) => !kind || kind === "direct";
/** The company the listing is filed under is not the one the role is at: a recruiter's, a staffing firm's, a talent network's. What its text says of "the company" is somebody else's. */
export const throughAnother = (kind: OppKind | null | undefined) => kind === "via" || kind === "firm" || kind === "network" || kind === "staffing" || kind === "marketplace";

/**
 * Who such a role is for, in words: "a client" at a recruiter or a staffing firm, "another company" at the rest. Null for a
 * company's own role. Whatever names the lister beside the role says it, so nothing reads as the lister hiring for itself
 * (owner's coordinator, Dec 29, 2026: "Copperleaf Talent is hiring an Interim CFO" was wrong).
 */
export type ForWhom = "a client" | "another company";
export const forWhom = (kind: OppKind | null | undefined): ForWhom | null => (!throughAnother(kind) ? null : kind === "via" || kind === "staffing" ? "a client" : "another company");
/** "Copperleaf Talent lists an Interim CFO role for a client." */
export const listsLine = (who: string, title: string, whom: ForWhom): string => {
  const role = /\b(?:role|seat)$/i.test(title) ? title : `${title} role`;
  return `${who} lists ${/^[aeiou]/i.test(role) ? "an" : "a"} ${role} for ${whom}.`;
};
/** Where the role is, in an email or an alert: "through Copperleaf Talent, for a client", or with no name at a company the member can't see. */
export const throughWords = (name: string | null | undefined, whom: ForWhom): string => `through ${name || (whom === "a client" ? "a recruiter" : "another company's listing")}, for ${whom}`;

export function groupOf(kind: OppKind | null | undefined): OppGroup {
  if (countsAsDemand(kind)) return "demand";
  if (kind === "fulltime") return "buying";
  if (kind === "project") return "project";
  return "network";
}

/* ---------- words ---------- */

/** The kind in two or three plain words, as a tag on the listing. */
export function kindLabel(kind: OppKind | null | undefined, through?: string | null): string {
  switch (kind) {
    case "via":
      return through ? `Through ${through}` : "Through a staffing firm";
    case "firm":
      return "Fractional firm";
    case "network":
      return "Talent network";
    case "staffing":
      return "Staffing agency";
    case "marketplace":
      return "Talent marketplace";
    case "evergreen":
      return "Network application";
    case "fulltime":
      return "Full-time opening";
    case "project":
      return "Not a leader's role";
    default:
      return "Direct client";
  }
}

/** The seat a function's fractionals hold, for a group's heading: Finance is "CFOs". */
const SEAT_WORD: Record<string, string> = {
  Finance: "CFOs", Marketing: "CMOs", Sales: "sales leaders", Technology: "CTOs", Operations: "COOs", People: "people leaders",
  RevOps: "RevOps leaders", "Customer Success": "customer success leaders", Partnerships: "partnerships leaders", Growth: "growth leaders",
  "Product Marketing": "product marketers", Enablement: "enablement leaders", "AI GTM": "GTM leaders", Product: "product leaders",
  Legal: "general counsel", Executive: "executives",
};

/** "CFOs", "sales leaders": a function's fractionals, many of them. */
export const seatWord = (fn: string): string => SEAT_WORD[fn] ?? `${fn} leaders`;

/** The separate group's heading: "Talent networks hiring fractional CFOs". Never a hiring-now signal at the poster. */
export function networkGroupTitle(fn: string | null | undefined): string {
  const seat = fn ? seatWord(fn) : null;
  return seat ? `Talent networks hiring fractional ${seat}` : "Talent networks hiring fractionals";
}

/* ---------- many listings ---------- */

/**
 * How many functions each poster listed the same posting under, in one scan: the same title once
 * the function's own words are set aside ("Fractional CFO", "Fractional CMO" and "Fractional CTO"
 * at one poster are one posting listed three times). Keyed by poster and the title's shape.
 */
export function repostCounts<T extends { company: string; domain?: string | null; title: string; function?: string | null }>(roles: T[]): Map<T, number> {
  const shape = (t: string) =>
    cueText(t)
      .replace(/\b(?:c[a-z]{1,3}o|chief [a-z]+ officer|vp|head|director|lead(?:er)?)\b/g, "#")
      .replace(/\b(?:finance|financial|marketing|sales|revenue|technology|tech|operations|operating|people|hr|product|legal|growth|partnerships?|customer success|revops|enablement|it|data|security|information|ai)\b/g, "#")
      .replace(/[^a-z#]+/g, " ")
      .replace(/(?:# ?)+/g, "# ")
      .trim();
  const groups = new Map<string, { fns: Set<string>; items: T[] }>();
  for (const r of roles) {
    const k = `${firmSite(r.domain) || firmKey(r.company)}|${shape(r.title)}`;
    const g = groups.get(k) ?? { fns: new Set<string>(), items: [] };
    if (r.function) g.fns.add(r.function);
    g.items.push(r);
    groups.set(k, g);
  }
  const out = new Map<T, number>();
  for (const g of groups.values()) for (const r of g.items) out.set(r, g.fns.size);
  return out;
}

/** The hand list's own spelling of a poster's name, when it is on the hand list (the audit counts these by name). Else null. */
export function handName(company: string, domain?: string | null): string | null {
  const key = firmKey(company);
  const site = firmSite(domain);
  for (const x of [...KNOWN_NETWORKS, ...KNOWN_STAFFING, ...KNOWN_MARKETPLACES]) if ((key && firmKey(x.name) === key) || (site && x.site && firmSite(x.site) === site)) return x.name;
  return null;
}
