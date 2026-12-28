/**
 * What makes someone read from a company's website a person who leads there (live audit, Dec 2026: page headings such as a
 * product menu's title, a section's title and "For: VP Strategy, Chief of Staff, COO" were saved as people, and Merlin
 * told members to write to them). All of these, or nobody:
 *
 *   1. a real person's name (pageHeading: never the words of a menu, a feature or a section)
 *   2. their own single job title (oneTitle: never a list of who something is for, never a plural)
 *   3. a page that lists people (peoplePage): a team, leadership or about page, or a press release that names an
 *      appointment. A homepage or a product, blog or customer page never makes a person.
 *   4. a title at this company (lib/titleCompany.ts): "CEO, Other Co" leads the other company.
 *
 * The reader (extract.ts, run.ts) applies them as it reads. setAside applies them to what an older reader stored: a record
 * that fails is moved aside inside its own company's record (LeadersRecord.aside), so nothing that reads a company's
 * leaders sees it, and nothing is deleted.
 *
 * Only for people read from a website. A person a member added, or one from a member's own contacts, never comes here: any
 * name a member gives is taken as it is. Pure, no network.
 */
import { neverAName, nameWordsOf } from "../nameWords";
import { outsidePath } from "./outside";
import { namesOtherCompany } from "../titleCompany";
import { REAL_PEOPLE_VERSION, type LeaderFn, type LeadersRecord } from "./types";

/* ---------- 1. the name ---------- */

/**
 * Words of menus, features and sections that are not anyone's last name. A surname that is also a word (Page, Price, Banks,
 * Story, Power, Day, Hope, Case, Key, Field, Bond, Guide, Reader, Center) is left out on purpose: see EITHER.
 */
const HEADING_ANY = new Set(
  (
    "catalog catalogue content contents tool tools toolkit feature features resource resources platform platforms integration integrations template templates library dashboard dashboards analytics insight insights automation automations software " +
    "reports reporting planning workflow workflows pricing guides studies webinar webinars podcast podcasts event events updates questions faq faqs posts article articles topics category categories tracker trackers assistant " +
    "engine suite directory docs documentation intelligence forecasting onboarding compliance security infrastructure engineering accounting development management monitoring messaging scheduling invoicing payments budgeting modeling modelling " +
    "ecommerce healthcare education manufacturing nonprofit nonprofits startups enterprises agencies teams industries industry categories products capabilities benefits advantages testimonials reviews partnerships integrations apis sdk trial signup newsletter " +
    "mapping headcount expense expenses learning org setting related featured recommended additional upcoming trending popular recent explore discover unlock streamline automate accelerate integrated unified interactive automated customizable collaborative everything " +
    "and with your our this these those into " +
    // A press page's.
    "headshots headshot interviews inquiries enquiries brochure brochures factsheet factsheets boilerplate logos downloads downloadable screenshots gallery guidelines releases relations recognition requests testimonial speakers advisory resolution disclaimer trademarks copyright " +
    // What a firm says it knows ("Planning Expertise"), and the page of someone on it.
    "expertise specialties disciplines competencies credentials accreditations " +
    // A job in capitals is a title, never part of a name.
    "ceo cfo cmo cro cto chro ciso " +
    // The same words on pages in other languages.
    "contenido relacionado catalogo productos producto soluciones recursos herramientas equipo nosotros precios produits ressources outils equipe solutions tarifs produkte losungen ressourcen preise unsere werkzeuge kunden risorse prodotti strumenti siamo squadra ferramentas equipa sobre"
  ).split(/\s+/),
);
/** Page words that are also names (Mark Price, Will Power, Grace Page): a heading only when every word is one of these. */
const EITHER = new Set(
  (
    "page price prices case cases key keys field fields story stories deal deals power data market markets account accounts risk plan plans goal goals project projects task tasks work business strategy value cost demand brand brands cloud core code test time team " +
    "smart custom advanced digital global strategic quick free best top new next first main full live open real modern simple easy better faster total high low deep rapid instant personal public private board deck room rooms center centre hub index builder guide journey map maps road roadmap score scores card cards list lists view views space workspace model models report review " +
    "client clients vendor vendors supplier buyer seller expert experts partner network community support service quality change impact trust safety policy audit asset assets budget cash spend order orders inventory supply chain capital fund funds grant grants donor contract contracts legal tax payroll benefit " +
    "billing links demo book desk help knowledge base pool register change log office hours launch pad paths talent portal schedule meeting meetings call calls chat inbox mail form forms survey surveys search summary overview highlights spotlight corner series edition volume chapter part section scenario forecast pipeline funnel campaign campaigns segment segments audience content planner video videos image images file files folder table tables chart charts graph signal signals alert alerts agent agents skill skills use uses web mobile desktop " +
    "media kit kits press fact facts sheet sheets photo photos logo logos pack packs address annual quarterly award awards interview quote quotes speaker visual visuals follow us united states kingdom state city country"
  ).split(/\s+/),
);

/** Grant and Kit are first names when one of these surnames follows it ("Grant Price"), and a page's words when anything else does ("Grant Fund", "Kit Contents"). */
const AFTER_GRANT = new Set("price page case field story key cash brand power best day banks road hill".split(" "));
/** Places a page names in two words. */
const PLACES = new Set(["new york", "san francisco", "los angeles", "san diego", "san jose", "san antonio", "las vegas", "new jersey", "new mexico", "new hampshire", "new orleans", "new zealand", "north carolina", "south carolina", "north dakota", "south dakota", "west virginia", "rhode island", "salt lake city", "hong kong", "south africa", "saudi arabia", "north america", "south america", "latin america", "tel aviv", "costa rica", "puerto rico"]);

/** Words a heading opens with that may still end a real name ("Ella How"). */
const OPENS = /^(?:why|how|what|when|where|who|which|get|learn|talk|try|view|read|watch|start|build|contact)$/;

/** The words read as a heading, a menu item or a feature's name, not a person ("Tool Catalog", "Related Content", "Scenario Planner"). */
export function pageHeading(name: string): boolean {
  if (neverAName(name)) return true;
  const ws = nameWordsOf(name);
  if (!ws.length) return true;
  if (ws.length === 2 && (ws[0] === "grant" || ws[0] === "kit") && AFTER_GRANT.has(ws[1])) return false;
  if (PLACES.has(ws.join(" "))) return true;
  return OPENS.test(ws[0]) || ws.some((w) => HEADING_ANY.has(w)) || ws.every((w) => EITHER.has(w));
}

/** Words a company's name takes around its own ("Acme Engineering", "Team Acme", "Acme HQ"), never anyone's last name. */
const AROUND = new Set("group labs lab robotics systems technologies technology tech software health energy ventures capital partners holdings studio studios media digital global international hq official company co inc llc ltd corp team the us usa uk ai io app consulting associates foundation university institute network collective agency services solutions sales marketing finance operations support legal hr product design engineering success department office staff".split(" "));
/** Titles of someone a company may be named after. */
const NAMESAKE = /\b(?:founder|co-?founder|owner|proprietor|principal|chair\w*|designer|artist|author|attorney|dr\.?)\b/i;
/** Words of a company's name or address, compared: "https://www.acme-robotics.com" is acme robotics. */
const companyWords = (s: string): string[] =>
  nameWordsOf(
    String(s ?? "")
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .replace(/[/?#].*$/, "")
      .replace(/\.(?:com|io|ai|co|net|org|app|dev|tech|us|uk)\b/gi, " ")
      .replace(/[^\p{L}\p{N}\s]+/gu, " "),
  );
/**
 * The name is the company's own ("Acme Engineering" as the CEO of Acme, at acme.engineering), not a person's. Someone the
 * company is named after stays: "Jane Doe" at Jane Doe Consulting, and "Tory Vale", founder of Tory Vale.
 */
export function companysOwnName(name: string, company: string | null | undefined, title?: string | null, site?: string | null): boolean {
  const n = companyWords(name);
  if (!n.length) return false;
  for (const from of [company, site]) {
    const c = companyWords(from ?? "");
    if (!c.length) continue;
    if (n.join("") === c.join("")) return !(n.length > 1 && NAMESAKE.test(title ?? ""));
    // The company's whole name inside it, and nothing left but a company's words.
    const rest = [...n];
    if (c.length < n.length && c.every((w) => { const k = rest.indexOf(w); return k >= 0 && !!rest.splice(k, 1); }) && rest.every((w) => AROUND.has(w) || HEADING_ANY.has(w))) return true;
  }
  return false;
}

/**
 * The name is only words of the title beside it ("Harbor Desk" over "Director of Harbor Desk"): a part of the company,
 * not who leads it. A founder's title may hold their own name ("Rowan Vale, Founder of Rowan Vale Studio").
 */
export function namedInTitle(name: string, title: string | null | undefined): boolean {
  const ws = nameWordsOf(name);
  if (ws.length < 2 || !title || NAMESAKE.test(title)) return false;
  const has = new Set(nameWordsOf(title));
  return ws.every((w) => has.has(w));
}

/* ---------- 2. the title ---------- */

/** A line that opens like a list of who something is for, or like a sentence, never like a title. */
const AUDIENCE = /^\s*(?:(?:for|who|by|with|to|from|about|built|made|designed|ideal|best|perfect|great|suited|recommended|intended|used|trusted|loved|your|our|any|every|each|all|ask|meet|why|how|what|when|where|join|reports? to|reporting to)\b(?!\s*[-/])|(?:audiences?|personas?|roles?|users?|teams?|contact|who)\s*:)/i;
/** More than one person, whatever else the line says ("CEOs", "VPs of Sales", "Founders"). */
const MANY = /\b(?:(?:ceo|cfo|coo|cro|cmo|cto|cpo|cio|cco|chro|ciso|vp|svp|evp)s|(?:co-?)?founders|presidents)\b/i;
/** Plurals that a real title may hold after its own job ("VP, Emerging Leaders", "Chair of the Board of Directors"): a list only with no single job beside them. */
const PLURAL = /\b(?:directors|managers|leaders|heads|executives|officers|owners|chiefs)\b/i;
/** A part of a title that is a job of its own. */
const JOB = /\b(?:chief|c[a-z]{1,2}o|chro|ciso|cpto|president|vp|svp|evp|vice president|head|director|manager|founder|owner|partner|counsel|controller|treasurer|secretary|chair\w*)\b/i;
/** Jobs one person often holds together with another: a founder's or a president's line may name several. */
const TOP_JOB = /\b(?:founder|co-?founder|cofounder|owner)\b/i;
const WITH_ANOTHER = /\b(?:(?<!vice[\s-])president|ceo|chief executive|chair\w*|treasurer|secretary|board|partner)\b/i;
/** A rank with no work named ("Executive Vice President"), as in "Executive Vice President, CFO and Treasurer". */
const BARE_RANK = /^(?:(?:senior|executive|corporate|group|first)\s+)*(?:vp|svp|evp|vice[\s-]president|managing director|director|partner)$/i;

/** What a page offers about its leaders, right after their job: "Co-Founder and CEO Interviews", "Founder Headshots", "CEO Bio". */
const ABOUT_THEM = /\b(?:ceo|cfo|coo|cro|cmo|cto|founders?|officers?|president|director|leadership|executives?|team)(?:['’]s?)?\s+(?:interviews?|headshots?|bios?|biograph(?:y|ies)|photos?|pictures?|images?|logos?|quotes?|profiles?|videos?|spotlights?|q\s?&\s?a|(?:media|press)\s+kits?)\s*$/i;

/** A chief's own job, spelled out or short. */
const CHIEF = /^(?:(?:fractional|interim|acting|global|group|deputy)\s+)*(?:chief\s+(?!of staff\b)[a-z][a-z ]*?\s+officer|c[efomrti]o|chro|ciso)\b/i;
/** A job below every leader's: nobody holds one beside a chief's. */
const BELOW = /\b(?:analyst|accountant|bookkeeper|paralegal|assistant(?!\s+(?:secretary|treasurer|professor|vice|general))|coordinator|specialist|clerk|representative|receptionist|technician|intern|associate(?!\s+(?:chief|vice|director|general|partner|vp|professor|dean)\b))\b/i;
/** One function at two ranks, a chief's and a director's or a manager's: the work left when the rank's own words are gone. */
const RANKED = /^(?:(?:senior|deputy|associate|assistant)\s+)?(?:(?:director|manager|head)(?:\s+of|,)?\s+(.+)|(.+?)\s+(?:director|manager))$/i;
const WORK: Record<string, string> = { ceo: "executive", cfo: "finance", coo: "operations", cto: "technology", cio: "information", cmo: "marketing", cro: "revenue", chro: "people", ciso: "security" };
const SAME_WORK: Record<string, string> = { financial: "finance", operating: "operations", "human resources": "people", hr: "people", technical: "technology" };
const workOf = (p: string): string | null => {
  const t = p.trim().toLowerCase().replace(/^(?:(?:fractional|interim|acting|global|group|deputy)\s+)*/, "");
  const said = /^chief\s+(.+?)\s+officer\b/.exec(t)?.[1] ?? WORK[/^[a-z]+/.exec(t)?.[0] ?? ""];
  return said ? (SAME_WORK[said] ?? said) : null;
};
/**
 * Several people's jobs on one line ("Chief Financial Officer, Senior Accountant", "Chief Technology Officer and Director of
 * Technology"): a chief's beside one below every leader's, or beside a lower rank of the very same work. A chief who holds
 * another job of a leader's stays one person ("COO and General Counsel", "CFO and Controller").
 */
function severalJobs(parts: string[]): boolean {
  const chiefs = parts.filter((p) => CHIEF.test(p.trim()));
  if (!chiefs.length || parts.length < 2) return false;
  const works = new Set(chiefs.map(workOf));
  // "CEO and Executive Director" is how a nonprofit prints one.
  works.delete("executive");
  return parts.some((p) => {
    const t = p.trim();
    if (CHIEF.test(t)) return false;
    if (BELOW.test(t)) return true;
    const m = RANKED.exec(t);
    const work = m && (m[1] ?? m[2]).toLowerCase();
    return !!work && works.has(SAME_WORK[work] ?? work);
  });
}

/** The text is one person's own job title: "Chief Revenue Officer", "President, CEO and Chairman". Never "For: VP Strategy, Chief of Staff, COO", "CEOs" or "CEO or founder". */
export function oneTitle(raw: string): boolean {
  const t = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!t || AUDIENCE.test(t) || /[?!]|:\s*$|\betc\b/i.test(t) || ABOUT_THEM.test(t)) return false;
  if (MANY.test(t) || (PLURAL.test(t) && !JOB.test(t))) return false;
  // "CEO or founder", "VP Sales or CRO": nobody's own title.
  if (/\bor\b/i.test(t) && t.split(/\s+or\s+/i).filter((p) => JOB.test(p)).length > 1) return false;
  // Three jobs or more on one line that nobody holds together ("VP Strategy, Chief of Staff, COO", "CEO, CFO, COO"): a list
  // of people. A founder's line, and "Executive Vice President, CFO and Treasurer", are one person's.
  if (TOP_JOB.test(t)) return true;
  const parts = t.split(/\s*[,;/|•·]\s*(?:and\s+|&\s*)?|\s+(?:and|&)\s+/i);
  if (severalJobs(parts)) return false;
  const jobs = parts.filter((p) => JOB.test(p) && !BARE_RANK.test(p.trim()));
  const own = jobs.filter((p) => !WITH_ANOTHER.test(p)).length;
  if (own >= 3 || (own >= 2 && jobs.some((p) => /\bceo\b|chief executive/i.test(p)))) return false;
  return true;
}

/**
 * What is on file as a person, read again (the seed, Merlin's own sets, a website): the name to leave out because it is a
 * page's words or the company's own name, or the title nobody holds. Never asked of what a member typed (lib/table.ts).
 */
export const notAPerson = (name: string | null | undefined, title: string | null | undefined, company: string | null | undefined, site?: string | null): boolean =>
  !!name && (pageHeading(name) || namedInTitle(name, title) || companysOwnName(name, company, title, site) || (!!title && ABOUT_THEM.test(title.trim())));

/* ---------- 3. the page ---------- */

/** Parts of an address where a page sells: nobody on it leads the company. */
const SELLS_PATH =
  /^(?:products?|platform|features?|solutions?|services?|use-?cases?|pricing|plans?|docs?|documentation|help|support|faqs?|templates?|tools?|catalog(?:ue)?|integrations?|apps?|marketplace|customers?|clients?|case-?stud(?:y|ies)|testimonials?|reviews?|partners?|industries|industry|roles?|for|compare|vs|demo|landing|lp|downloads?|glossary|community|forum|shop|store|careers?|jobs?|legal|privacy|terms)$/i;
/** Parts of an address where a company writes or teaches: the people on it are authors, guests and customers. */
const READS_PATH = /^(?:blog|blogs|articles?|resources?|resource-center|guides?|library|learn|academy|success-?stories|stories|events?|webinars?|podcasts?|ebooks?|whitepapers?|insights)$/i;
/** Parts of an address where a company lists its own people. Whole parts only: "/people-analytics" is a product. */
const PEOPLE_PATH =
  /^(?:(?:our|the|meet|meet-the|meet-our|executive|senior|management|leadership|founding|company|global)-?)*(?:team|leadership|leaders|leadership-?team|management|management-?team|people|board|board-of-directors|directors|founders?|executives?|staff|bios?|who-we-are|equipo|nuestro-equipo|equipe|notre-equipe|equipa|unser-team|ueber-uns-team|il-team|direccion|direction|geschaeftsfuehrung|fuehrung|ledning|directie|ledelse)(?:-?(?:members|page|\d+))?$/i;
const ABOUT_PATH = /^(?:about|about-?us|about-.+|company|our-company|our-story|story|who-we-are|mission|nosotros|quienes-somos|sobre-nosotros|sobre|a-propos|qui-sommes-nous|ueber-uns|uber-uns|chi-siamo|over-ons|om-oss|om-os|corporate|firm|the-firm|investors?|investor-relations|governance)$/i;
const PRESS_PATH = /^(?:(?:press|media)-?(?:kits?|assets|resources|inquiries)|press|press-?releases?|press-?room|news|newsroom|media|media-?center|announcements?|in-the-news|company-news)$/i;

const partsOf = (url: string): string[] | null => {
  try {
    const u = new URL(url);
    let p = u.pathname;
    try {
      p = decodeURIComponent(p);
    } catch {
      /* a bad escape: read as it is */
    }
    return p
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .split("/")
      .map((x) => x.replace(/\.(?:html?|php|aspx?|jsp)$/, "").replace(/[_\s]+/g, "-"))
      .filter(Boolean);
  } catch {
    return null;
  }
};
/** A language or country folder in front of a site's pages ("/en", "/en-us", "/de"), or an index page. */
const FOLDER = /^(?:[a-z]{2}(?:-[a-z]{2})?|index|home|default|homepage)$/;

/** A part of an address that names an event ("/leadership-summit", "/events/2026-conference"): the people on it are its speakers. */
const EVENT_PATH = /(?:^|-)(?:summit|conference|webinars?|symposium|roundtable|keynotes?|agenda|meetup|speakers?)(?:-|$)|^events?$/;
/** A page of people who do not work at the company: its advisers, investors, mentors, or an event's speakers (used with RN_SITE_FACTS on, and by the clean-up at the start). */
export function strangersPage(url: string): boolean {
  const parts = partsOf(url);
  return !!parts && (outsidePath(parts) || parts.some((p) => EVENT_PATH.test(p)));
}
/**
 * Move the people an earlier read took from such a page out of a company's record into its `aside`, so nothing shows or
 * counts them: in place, nothing deleted, a second pass finds nothing. Someone a member's own seat holds stays. Returns
 * the seats moved (a function's name, or TOP_SEAT).
 */
export function setStrangersAside(rec: LeadersRecord): string[] {
  const theirs = (l: LeaderFn) => !l.held && l.how === "team page" && strangersPage(l.page ?? l.url);
  const gone: string[] = [];
  for (const [fn, l] of Object.entries(rec.functions ?? {})) {
    if (!theirs(l)) continue;
    ((rec.aside ??= {}).functions ??= {})[fn] = l;
    delete rec.functions[fn];
    gone.push(fn);
  }
  if (rec.top && theirs(rec.top)) {
    (rec.aside ??= {}).top = rec.top;
    delete rec.top;
    gone.push(TOP_SEAT);
  }
  const team = !!rec.teamUrl && strangersPage(rec.teamUrl);
  if (team) {
    delete rec.teamAt;
    delete rec.teamUrl;
    rec.team = false;
  }
  if (!gone.length && !team) return gone;
  if (rec.status === "found" && !Object.keys(rec.functions).length) {
    rec.status = "none";
    rec.why = "no leaders found";
    rec.ok ??= true;
  }
  // Read again with the next batch: who does lead there is on another page.
  rec.v = 0;
  delete rec.hash;
  delete rec.hashAt;
  return gone;
}

export type PageSort = "home" | "people" | "about" | "press" | "sells" | "reads" | "other";
/** What a page is by its address: the homepage, a page of the company's people, an about page, a press page, one that sells, one to read, or not told. */
export function pageSort(url: string): PageSort {
  const all = partsOf(url);
  if (!all) return "sells";
  const parts = all.filter((p, i) => !(i === 0 && FOLDER.test(p)) && !(i === all.length - 1 && FOLDER.test(p) && p.length > 2));
  if (!parts.length) return "home";
  // Advisers, speakers, mentors and the like: nobody on that page works there (lib/leaders/outside.ts).
  if (outsidePath(parts)) return "reads";
  const people = parts.findIndex((p) => PEOPLE_PATH.test(p));
  const sells = parts.findIndex((p) => SELLS_PATH.test(p));
  if (sells >= 0 && (people < 0 || sells < people)) return "sells";
  // "/resources/press-releases/..." is a press page: only its appointment lines are read.
  if (parts.some((p) => PRESS_PATH.test(p))) return "press";
  const reads = parts.findIndex((p) => READS_PATH.test(p));
  if (reads >= 0 && (people < 0 || reads < people)) return "reads";
  if (people >= 0) return "people";
  if (parts.some((p) => ABOUT_PATH.test(p))) return "about";
  return "other";
}

/** A page's title or main heading that says it lists the company's people. The whole heading, so "Leadership Assessment Tool" never does. */
const PEOPLE_HEADING =
  /^(?:(?:meet|our|the|your|company|executive|senior|global)\s+)*(?:team|people|leaders|leadership|leadership team|management|management team|executives|founders|founding team|staff|board|board of directors|who we are|about us)(?:\s+(?:at|of|behind)\s+.{2,40})?$|^(?:nuestro equipo|equipo directivo|notre equipe|l'equipe|unser team|il nostro team|nossa equipe|geschaftsfuhrung|ons team|vart team)$/i;
/** The page's own title and first headings. */
const headingsOf = (html: string) =>
  [...html.slice(0, 400_000).matchAll(/<(title|h1)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)].slice(0, 4).flatMap((m) =>
    m[2]
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/’/g, "'")
      .split(/\s*[|·–—:]\s*|\s+-\s+/)
      .map((x) => x.replace(/\s+/g, " ").trim()),
  );

/**
 * Whether name-and-title cards on this page may be the company's people: a team, leadership or about page by its address,
 * or, where the address says nothing, by the page's own title or main heading ("Meet the team"). A homepage or a product,
 * blog or customer page never.
 */
export function peoplePage(url: string, html = ""): boolean {
  const s = pageSort(url);
  if (s === "people" || s === "about") return true;
  if (s === "home" || s === "sells" || s === "reads") return false;
  return headingsOf(html).some((h) => PEOPLE_HEADING.test(h));
}
/** Whether an appointment line on this page may be read ("Acme appoints Jane Doe as CRO"): never on a homepage or a product page, and on a blog only when the page is itself the announcement. */
export const pressPage = (url: string, release = false): boolean => {
  const s = pageSort(url);
  return s !== "home" && s !== "sells" && (s !== "reads" || release);
};

/* ---------- what an older reader stored ---------- */

export type FalseLeader = "name" | "title" | "page" | "other company";
/** Why a stored leader is not a person who leads there, or null when they stand. */
export function falseLeader(l: LeaderFn, company: string | null | undefined): FalseLeader | null {
  if (l.held) return null;
  if (l.name && (pageHeading(l.name) || namedInTitle(l.name, l.title) || companysOwnName(l.name, company, l.title))) return "name";
  if (l.title && !oneTitle(l.title)) return "title";
  if (l.title && namesOtherCompany(l.title, company)) return "other company";
  // The page they were read on: `page` when it could not be `url` (it spells their name), else `url`.
  // Where a release spells a name and the name is not kept, `url` is the page that linked to it: that says nothing.
  const sort = pageSort(l.page ?? l.url);
  if (l.how === "team page" && (sort === "home" || sort === "sells" || sort === "reads")) return "page";
  if (l.how === "press release" && l.name && (sort === "home" || sort === "sells")) return "page";
  return null;
}

export interface AsideCounts {
  companies: number;
  people: number;
  teamReads: number;
}
export const noAside = (): AsideCounts => ({ companies: 0, people: 0, teamReads: 0 });

/** The seat of the top leader (LeadersRecord.top) beside the functions' names, in falseLeaders and putBack. */
export const TOP_SEAT = "top";
/** Who setAside would move out of this record: none for a record this reader made. */
export function falseLeaders(rec: LeadersRecord, company: string | null | undefined): { seat: string; l: LeaderFn }[] {
  if ((rec.by ?? 1) >= REAL_PEOPLE_VERSION) return [];
  const all: [string, LeaderFn][] = [...Object.entries(rec.functions ?? {}), ...(rec.top ? [[TOP_SEAT, rec.top] as [string, LeaderFn]] : [])];
  return all.filter(([, l]) => falseLeader(l, company)).map(([seat, l]) => ({ seat, l }));
}
/**
 * Put someone setAside moved wrongly back where they were, held so no later clean-up or read takes them off again. Null
 * when nobody is aside in that seat, or someone else is in it now.
 */
export function putBack(rec: LeadersRecord, seat: string): LeaderFn | null {
  const aside = rec.aside;
  const l = seat === TOP_SEAT ? aside?.top : aside?.functions?.[seat];
  if (!aside || !l || (seat === TOP_SEAT ? rec.top : rec.functions[seat])) return null;
  l.held = true;
  if (seat === TOP_SEAT) {
    rec.top = aside.top;
    delete aside.top;
  } else {
    rec.functions[seat] = l;
    delete aside.functions![seat];
    rec.status = "found";
    delete rec.why;
  }
  delete rec.hash;
  delete rec.hashAt;
  return l;
}

/**
 * Move what an older reader got wrong out of a company's record and into its `aside`: each leader falseLeader names, and a
 * team read that rests on a homepage or a product page (so "checked their team page" never does). In place, nothing
 * deleted, and a second pass finds nothing. A record this reader made (REAL_PEOPLE_VERSION) already holds only real people. Adds to `n`: counts only, never a name.
 */
export function setAside(rec: LeadersRecord, company: string | null | undefined, n: AsideCounts): boolean {
  if ((rec.by ?? 1) >= REAL_PEOPLE_VERSION) return false;
  let moved = false;
  const aside = () => (rec.aside ??= {});
  for (const [fn, l] of Object.entries(rec.functions ?? {})) {
    if (!falseLeader(l, company)) continue;
    (aside().functions ??= {})[fn] = l;
    delete rec.functions[fn];
    n.people++;
    moved = true;
  }
  if (rec.top && falseLeader(rec.top, company)) {
    aside().top = rec.top;
    delete rec.top;
    n.people++;
    moved = true;
  }
  // The team read's page: a homepage or a product page is no team page. One with no page on file stands only with someone read on a team page.
  const team = rec.teamAt || rec.team;
  const onPage = rec.teamUrl ? ["home", "sells", "reads"].includes(pageSort(rec.teamUrl)) : moved && !Object.values(rec.functions).some((l) => l.how === "team page") && rec.top?.how !== "team page";
  if (team && onPage) {
    Object.assign(aside(), { ...(rec.teamAt ? { teamAt: rec.teamAt } : {}), ...(rec.teamUrl ? { teamUrl: rec.teamUrl } : {}) });
    delete rec.teamAt;
    delete rec.teamUrl;
    rec.team = false;
    n.teamReads++;
    moved = true;
  }
  if (!moved) return false;
  // What is left reads as it stands, and the site is due to be read again (READER_VERSION), with this reader's rules.
  if (rec.status === "found" && !Object.keys(rec.functions).length) {
    rec.status = "none";
    rec.why = "no leaders found";
    rec.ok ??= true;
  }
  delete rec.hash;
  delete rec.hashAt;
  n.companies++;
  return true;
}
