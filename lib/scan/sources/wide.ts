/**
 * Many more open roles for the scan (RN_JOBS_WIDE=1, off by default): two suppliers searched by title across every employer
 * in the United States, through Firecrawl's library with the key Merlin already has. Only titles and a country ever go out.
 *
 *  - hirebase (jobs/search, 4 credits a posting at the price of Dec 28, 2026): "Fractional", and the leader's titles with "Interim". The first run asks for
 *    60 days, every later one for the days since the last, on a scan's day or between two (topUp), so a week's new ones fit in
 *    two days' credits. What it gave stays on the shelf (lib/scan/wideStore.ts).
 *  - indeed (jobs/search, 5 credits a search of up to 100): nine searches, each read whole every time, so a posting that is
 *    gone from its search is gone from the shelf. The full text of a posting that passes is read once (jobs/job, 5 credits).
 *
 * Then, before anything reaches the scan's own screen (lib/scan/collect.ts screenJob, the one every role goes through):
 *  1. wideScreen() takes out what is no fractional or interim leader's seat; a made-up pay or a full-time salaried job too.
 *  2. A LinkedIn link is never shown. The same role's link elsewhere takes its place: the other supplier's, else the company's own job board,
 *     looked for at most HUNTS times a run and only from its website. With none, the role goes on with no link (lib/noLink.ts):
 *     its address stays on the server, and nothing of Merlin's ever opens it.
 *  3. A posting on the shelf that nobody confirmed in RECHECK_DAYS is asked about: free where the employer's system answers for
 *     one job (lib/scan/posting.ts apiCheck), else by the supplier (jobs/lookup, 4 credits a live one, a gone one free).
 *     One with no link to show is asked about every NO_LINK_RECHECK_DAYS, by the supplier alone, after all the others.
 *     Closed, expired, older than 60 days, or asked about for OPEN_DAYS with no word: it leaves the shelf, and the scan closes it as it
 *     closes any role. One nobody could ask about, for want of credits or because the supplier did not answer, stays.
 *  4. A recruiter's or a firm's own posting carries that with it, and the scan labels it as it does today.
 */
import { randomUUID } from "node:crypto";
import { posterOf } from "../../oppKind";
import { callCapability, realCost, type LookupOpts } from "../../starter/provider";
import { NO_LINK_DAYS } from "../../noLink";
import { companyKey, plain, sameRoleTitle } from "../clean";
import { roleFunction, STALE_DAYS, type ScanRawJob, type ScanSource } from "../collect";
import { isDirectorPlus } from "../../seniority";
import { apiCheck, checkPosting, type PostingFetch } from "../posting";
import { abroad, abroadPlace, abroadTitle, benchCue, booksTitle, directHire, fieldRep, clientCue, fullTimeCue, isLinkedIn, labelOnly, longerName, madeUpPay, namedByItself, namedEmployer, noOpenTag, offBoards, otherEmployer, ownSeat, tidyLink, titleSaysWork, wideHint, wideScreen, type OffBoards } from "../wide";
import { WideStore, type ShelfRow } from "../wideStore";
import { discoverOne, feedBody, feedUrl, fetchFeed, parseFeed, pool, type FeedFetch, type SiteFetch } from "./ats";

const DAY = 86_400_000;
const COUNTRY = "United States";
export const FRACTIONAL_TITLES = ["Fractional"];
export const INTERIM_TITLES = ["Interim Chief", "Interim CFO", "Interim CMO", "Interim CRO", "Interim COO", "Interim CTO", "Interim CIO", "Interim CISO", "Interim CHRO", "Interim CPO", "Interim CEO", "Interim VP", "Interim Vice President", "Interim Head", "Interim Controller", "Interim Director", "Interim General Counsel", "Interim Marketing", "Interim Sales", "Interim Revenue", "Interim RevOps", "Interim GTM", "Interim Customer Success", "Interim Enablement", "Interim Growth", "Interim Partnerships"];
/**
 * Leaders in sales, revenue operations, customer success and enablement whose title says neither "fractional" nor "interim":
 * asked for by the job type instead (GTM_TYPES), the only way most employers say it. Every word of an entry must be in the title.
 */
export const GTM_TITLES = ["Chief Revenue Officer", "VP Revenue", "VP Sales", "Vice President Sales", "Head Sales", "Head Revenue", "Head RevOps", "Head GTM", "Director Revenue Operations", "Director RevOps", "Director Sales Operations", "Revenue Operations Manager", "RevOps Manager", "Revenue Operations Consultant", "RevOps Consultant", "Sales Operations Manager", "GTM Operations", "GTM Consultant", "Chief Customer Officer", "VP Customer Success", "Head Customer Success", "Director Customer Success", "Head Enablement", "Director Enablement", "Sales Enablement Manager"];
const GTM_TYPES = ["Part Time", "Contract / Temporary"];
/** Hirebase's searches, by the name each is kept under in the file of credits. The thin functions first. */
const HIREBASE_SEARCHES = [
  { name: "gtm", job_titles: GTM_TITLES, more: { job_types: GTM_TYPES, hide_recruiting_agencies: true } },
  { name: "fractional", job_titles: FRACTIONAL_TITLES, more: {} },
  { name: "interim", job_titles: INTERIM_TITLES, more: {} },
];
/**
 * Indeed's searches, in the order they are asked: words that must all be in the title, and the job type it tags. `q` is what
 * the shelf knows a search by (ShelfRow.q), so a number on file is never given to another search. `turn`: one of the
 * go-to-market searches that take turns: GTM_A_RUN in a run, each again after GTM_AGAIN_DAYS, and every one that waited GTM_LATE_DAYS.
 */
export const INDEED_SEARCHES: { q: number; title: string; job_type?: string; turn?: true }[] = [
  { q: 9, title: "revenue operations", job_type: "contract", turn: true },
  { q: 10, title: "customer success", job_type: "contract", turn: true },
  { q: 11, title: "enablement", job_type: "contract", turn: true },
  { q: 12, title: "head of", job_type: "contract", turn: true },
  { q: 13, title: "sales operations", job_type: "contract", turn: true },
  { q: 14, title: "sales director", job_type: "contract", turn: true },
  { q: 15, title: "gtm", job_type: "contract", turn: true },
  { q: 0, title: "fractional" },
  { q: 1, title: "interim chief" },
  { q: 2, title: "interim vice president" },
  { q: 3, title: "interim director" },
  { q: 8, title: "part time director" },
  { q: 4, title: "interim controller" },
  { q: 5, title: "part time cfo" },
  { q: 6, title: "part time controller" },
  { q: 7, title: "cfo", job_type: "parttime" },
];
const GTM_A_RUN = 3;
const GTM_AGAIN_DAYS = 3;
const GTM_LATE_DAYS = 6;
/** The functions with the fewest open roles: their postings' texts are read before the others'. */
const THIN = new Set(["RevOps", "Customer Success", "Enablement", "Sales"]);
const PAGE = 100;
/** Hirebase is charged for each posting, so its pages are small: one is held whole before it is asked for. */
const HIREBASE_PAGE = 25;
/** The go-to-market search has a posting or two in most weeks. With none it may give, and charge for, near matches: a small page bounds that. */
const GTM_PAGE = 10;
/** Credits left for Indeed's searches and texts when Hirebase is asked first: on the first run, and on any other. */
const KEEP_FIRST = 250;
const KEEP = 80;
/** Hirebase is asked between two scans when this long has passed. */
const TOP_UP_DAYS = 3;
/** A posting on the shelf is asked about again after this long, and leaves when nothing confirmed it for OPEN_DAYS. */
export const RECHECK_DAYS = 5;
export const OPEN_DAYS = 10;
/** Company boards looked for in one run, and how long until the same posting is looked for again. */
export const HUNTS = 40;
const HUNT_AGAIN_DAYS = 14;
/** Older than this when it was found: not new this week. */
const NEW_DAYS = 7;
/** A role with no link to show costs the same to confirm and helps a member less: asked about less often, and kept unconfirmed for NO_LINK_DAYS at most. */
export const NO_LINK_RECHECK_DAYS = 14;
const TEXT_CHARS = 6_000;
/** Of a posting known only by its label: the pay and the benefits that settle it are at the end. */
const LABEL_TEXT_CHARS = 20_000;
const BYTES = 12_000_000;
/** Credits a posting, for a search and for "is it still open": the most held; what an answer says it cost is what counts. */
const SEARCH = 4;
const INDEED = 5;

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {});
const arr = (x: unknown): Obj[] => (Array.isArray(x) ? x.map(obj) : []);
const str = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
const words = (x: unknown, most = TEXT_CHARS) => plain(String(x ?? "")).slice(0, most);
/** The longer text of a posting only a label calls contract, safe to read again and again. */
const labelWords = (x: unknown) => noOpenTag(words(noOpenTag(String(x ?? "")), LABEL_TEXT_CHARS));
const isoOr = (x: unknown): string | undefined => {
  const t = Date.parse(str(x));
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
};
const PER: Record<string, string> = { hourly: "/hr", hour: "/hr", monthly: "/mo", month: "/mo", yearly: "/yr", year: "/yr", daily: "/day", day: "/day" };
/** "$150 - $200/hr", in dollars only: another currency is left unsaid. */
export function payWords(x: unknown): string | undefined {
  const s = obj(x);
  const per = PER[str(s.period)];
  const [lo, hi] = [Number(s.min), Number(s.max)];
  if (!per || str(s.currency) !== "USD" || !(lo > 0 || hi > 0)) return undefined;
  const say = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  return `${lo > 0 && hi > lo ? `${say(lo)} - ${say(hi)}` : say(hi > 0 ? hi : lo)}${per}`;
}

/** What one run did, in counts. No name is in it. */
export interface WideReport {
  first: boolean;
  /** Why postings a supplier gave were left out. */
  dropped: Record<string, number>;
  given: Record<string, number>;
  kept: Record<string, number>;
  /** Accepted roles whose only link was LinkedIn's: how many a link elsewhere saved, and how many go on with no link. */
  linkedin: { found: number; twin: number; hunted: number; left: number };
  /** Postings waiting for their full text (the day's credits were used up). */
  waiting: number;
  recheck: { asked: number; closed: number; unanswered: number };
  /** Searches that did not answer or stopped for want of credits. */
  short: string[];
  credits: number;
}

export interface WideOpts {
  store: WideStore;
  apiKey: string;
  now?: number;
  off?: OffBoards;
  /** Tests pass fakes. */
  fetch?: typeof fetch;
  url?: string;
  posting?: PostingFetch;
  feed?: FeedFetch;
  site?: SiteFetch;
  hunts?: number;
  /** Suppliers that lost an answer in this run: what it cost is not known, so they are not asked again until the next. */
  lost?: Set<string>;
}

/** Hirebase's posting as a shelf row. */
export function hirebaseRow(j: Obj, at: string): ShelfRow | null {
  const id = str(j._id);
  const title = plain(str(j.job_title));
  const company = plain(str(j.company_name));
  const given = str(j.application_link);
  const url = tidyLink(given);
  if (!id || !title || !company || !url) return null;
  const co = obj(j.company_data);
  const site = str(j.company_link);
  // The work's own country, where it gives one: the first place in the United States, else the first at all.
  const places = arr(j.locations);
  const inUs = (x: Obj) => !str(x.country) || /^(?:united states|usa?|puerto rico)\b/i.test(str(x.country));
  const place = places.find(inUs) ?? obj(places[0]);
  return {
    id: `h:${id}`, by: "hirebase", title, company, url, ...(given !== url ? { given } : {}),
    ...(site && !isLinkedIn(site) ? { site } : {}),
    ...(isoOr(j.date_posted) ? { postedAt: isoOr(j.date_posted) } : {}),
    text: /part|contract/i.test(str(j.job_type)) ? labelWords(j.description) : words(j.description), full: true,
    ...(payWords(j.salary_range) ? { salary: payWords(j.salary_range) } : {}),
    // Its "Full Time" says how many hours, not that the seat is permanent: an interim leader is often full-time.
    ...(str(j.job_type) && !/full/i.test(str(j.job_type)) ? { employment: str(j.job_type) } : {}),
    location: str(j.location_type) === "Remote" ? "Remote" : [str(place.city), str(place.region)].filter(Boolean).join(", ") || undefined,
    ...(places.length && !places.some(inUs) ? { abroad: true as const } : {}),
    ...(j.recruiter_agency === true || co.is_recruiting_agency === true || co.is_3rd_party_agency === true ? { recruiter: true as const } : {}),
    foundAt: at, openAt: at,
  };
}
/** Indeed's card as a shelf row. Its own page on Indeed stands in where it gives no link out. */
export function indeedRow(j: Obj, at: string, q: number, employment?: string): ShelfRow | null {
  const id = str(j.job_key);
  const title = plain(str(j.title));
  const out = tidyLink(j.apply_url);
  const url = out && !isLinkedIn(out) ? out : tidyLink(j.source_url);
  if (!id || !title || !url || j.expired === true) return null;
  const pay = str(obj(j.salary).formatted);
  return {
    id: `i:${id}`, by: "indeed", title, company: plain(str(obj(j.employer).name)), url, q,
    ...(isoOr(j.posted_at) ? { postedAt: isoOr(j.posted_at) } : {}),
    text: words(j.snippet),
    ...(payWords(j.salary) ? { salary: payWords(j.salary) } : pay ? { salary: pay } : {}),
    ...(employment ? { employment } : {}),
    location: str(obj(j.location).formatted) || undefined,
    foundAt: at, openAt: at,
  };
}

/** Only the supplier's label says part-time or contract: the title does not. */
const byLabel = (r: ShelfRow): boolean => !!r.employment && !titleSaysWork(r.title);
/** An ordinary job under a wrong label, as most of those are. Until its text is read the row waits: only a full one is ever given to the scan. */
const wrongLabel = (r: ShelfRow): string | null =>
  !byLabel(r) ? null : /(?:\/yr|\ba year)\b/i.test(r.salary ?? "") ? "a yearly salary" : !isDirectorPlus(r.title) ? "not a leader" : r.full ? labelOnly(r.text) : null;
/** Why a row is not one for Merlin, before the scan's own screen; null when it may go on. */
export function rowSkip(r: ShelfRow): string | null {
  if (!r.company) return "no employer named";
  if (r.abroad || abroadPlace(r.location) || abroadTitle(r.title)) return "outside the United States";
  const w = wideScreen(r);
  if (w) return w;
  if (madeUpPay(r.salary)) return "made-up pay";
  const label = wrongLabel(r);
  if (label) return label;
  if (r.full && fullTimeCue(r.title, r.text)) return "full-time job";
  if (r.full && directHire(r.text)) return "full-time job";
  if (r.full && fieldRep(r.text)) return "not a leader";
  if (r.full && abroad(r.text)) return "outside the United States";
  if (r.full && !r.recruiter && otherEmployer(r.company, r.text)) return "names another company";
  return null;
}
/** Its only link may not be shown. */
const noLinkRow = (r: ShelfRow): boolean => isLinkedIn(r.alt ?? r.url);
/** The supplier calls it a recruiter, or it is a staffing firm Merlin knows: Indeed never marks one. */
const agencyRow = (r: ShelfRow): boolean => !!r.recruiter || posterOf({ company: r.company, domain: r.site }).poster === "staffing";
/** The row as any board's posting, for the scan's screen. */
export function rowJob(r: ShelfRow, agency = agencyRow(r)): ScanRawJob {
  // The supplier took the employer for a recruiter: whatever else its record says of the company, its website too, is about another one.
  const itself = agency && ownSeat(r.company, r.text);
  const recruiter = agency && !itself;
  const functionHint = wideHint(r.title);
  const fn = roleFunction(r.title, { functions: [] }, functionHint);
  const bench = benchCue({ title: r.title, company: r.company, text: r.text, fn });
  const via = bench ? null : clientCue(r.text, recruiter, r.company) ?? (recruiter && namedEmployer(r.company, r.text) ? "a recruiter's posting for one named employer" : null);
  return {
    title: r.title, company: r.company, url: noLinkRow(r) ? "" : r.alt ?? r.url, source: r.by, kind: "listing",
    ...(noLinkRow(r) ? { hiddenUrl: r.url, confirmedAt: r.openAt } : {}),
    location: r.location || "Unspecified", description: r.text, postedAt: r.postedAt,
    ...(r.site && !itself ? { companyUrl: /^https?:/i.test(r.site) ? r.site : `https://${r.site}` } : {}),
    ...(r.salary ? { salary: r.salary } : {}),
    ...(r.employment ? { employment: r.employment } : {}),
    ...(functionHint ? { functionHint } : {}),
    functionByTitle: true,
    ...(booksTitle(r.title) ? { functionIs: "Finance" } : {}),
    ...(recruiter ? { recruiter: true } : {}),
    ...(bench ? { bench } : {}),
    ...(via ? { via } : {}),
    ...(r.backlog ? { backlog: true } : {}),
  } as ScanRawJob;
}
const sameJob = (a: ShelfRow, b: ShelfRow) => companyKey(a.company) === companyKey(b.company) && sameRoleTitle(a.title, b.title);

/** One paid call to a supplier (`who`): counted before it is made, put right after. Null when the credits don't reach, it failed, or it lost an answer before in this run. */
async function paid(o: WideOpts, what: string, hold: number, body: Obj, who: string): Promise<{ d: Obj | null; stop: boolean; lost: boolean }> {
  if (o.lost?.has(who)) return { d: null, stop: false, lost: true };
  if (!(await o.store.take(hold, what))) return { d: null, stop: true, lost: false };
  const opts: LookupOpts = { apiKey: o.apiKey, fetch: o.fetch, url: o.url, requestId: `jobs-wide-${randomUUID()}`, timeoutMs: 120_000, maxBytes: BYTES };
  const c = await callCapability(body, opts, hold);
  const d = c.ok ? obj(c.r.data) : null;
  // Put back only what the answer says it did not cost, or all of it after a plain refusal.
  o.store.settle(hold, realCost(c.cost, hold), what);
  if (c.cost.lost) (o.lost ??= new Set()).add(who);
  return { d, lost: !!c.cost.lost, stop: !c.ok && c.out.s === "error" && (!!c.out.spent || c.out.code === "key" || c.out.code === "terms") };
}

/** Confirms the shelf's oldest postings (see 3 above). `ids`: only these. */
export async function recheckShelf(o: WideOpts): Promise<WideReport["recheck"]> {
  const now = o.now ?? Date.now();
  const at = new Date(now).toISOString();
  const { shelf } = o.store.d;
  const out = { asked: 0, closed: 0, unanswered: 0 };
  const due = Object.values(shelf)
    .filter((r) => r.by === "hirebase" && now - Date.parse(r.openAt) >= (noLinkRow(r) ? NO_LINK_RECHECK_DAYS : RECHECK_DAYS) * DAY)
    .sort((a, b) => a.openAt.localeCompare(b.openAt));
  out.asked = due.length;
  const yes = (r: ShelfRow) => ((r.openAt = at), delete r.unsaid);
  const ask: ShelfRow[] = [];
  const posting = o.posting;
  await pool(due, 4, async (r) => {
    // Only an employer's system that answers for one job is believed for free: a careers page answers "fine" for a job that is gone.
    const link = r.alt ?? r.url;
    const c = posting && !noLinkRow(r) && apiCheck(link) ? await checkPosting(link, posting).catch(() => null) : null;
    if (c?.verdict === "closed") (delete shelf[r.id], out.closed++);
    else if (c?.verdict === "open") yes(r);
    else ask.push(r);
  });
  // Whichever has the least time left first: what the day's share of the credits doesn't reach waits for the next.
  const ends = (r: ShelfRow) => Date.parse(r.openAt) + (noLinkRow(r) ? NO_LINK_DAYS : OPEN_DAYS) * DAY;
  ask.sort((a, b) => ends(a) - ends(b));
  while (ask.length) {
    const some = ask.splice(0, Math.min(25, Math.floor(o.store.daysShare() / SEARCH)));
    if (!some.length) break;
    const { d, stop, lost } = await paid(o, "still open", some.length * SEARCH, { provider: "hirebase", capability: "jobs/lookup", options: { urls: some.map((r) => r.given ?? r.url) } }, "hirebase");
    if (d) {
      const live = new Map(arr(d.jobs).map((j) => [`h:${str(j._id)}`, j.expired !== true]));
      const gone = new Set((Array.isArray(d.not_found) ? d.not_found : []).map((x) => tidyLink(typeof x === "string" ? x : obj(x).url)));
      for (const r of some) {
        if (live.get(r.id)) yes(r);
        else if (live.has(r.id) || gone.has(tidyLink(r.given ?? r.url))) (delete shelf[r.id], out.closed++);
        else (r.unsaid ??= at), out.unanswered++;
      }
    } else out.unanswered += some.length;
    await o.store.save();
    if (stop || lost) break;
  }
  out.unanswered += ask.length;
  return out;
}

/** The posting on the company's own job board, from its website alone; null when there is none. Free, and never from a guess at another company's. */
async function huntOwn(r: ShelfRow, o: WideOpts): Promise<string | null> {
  if (!r.site) return null;
  const company = { name: r.company, domain: r.site.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0] };
  const feed = o.feed ?? fetchFeed;
  const found = await discoverOne(company, feed, o.site);
  if (!found) return null;
  const a = await feed(feedUrl(found.board));
  const jobs = a.status === 200 ? parseFeed(found.board, feedBody(found.board, a.text), company) : null;
  return jobs?.find((j) => sameRoleTitle(j.title, r.title) && !isLinkedIn(j.url))?.url ?? null;
}

/** Puts a given posting on the shelf, or says why not. */
function shelver(o: WideOpts, now: number, off: OffBoards, report: Pick<WideReport, "given">, drop: (why: string) => void) {
  const at = new Date(now).toISOString();
  const { d } = o.store;
  const first = o.store.first;
  return (r: ShelfRow, firstRead = false): void => {
    report.given[r.by]++;
    const had = d.shelf[r.id];
    const why = rowSkip(r) ?? (byLabel(r) ? d.refused?.[r.id]?.why : null) ?? (r.postedAt && now - Date.parse(r.postedAt) > STALE_DAYS * DAY ? "older than 60 days" : null) ?? (off.link(r.url) ? "board switched off" : null);
    if (why) {
      drop(why);
      delete d.shelf[r.id];
      return;
    }
    if (had) Object.assign(had, { openAt: at, url: r.url, q: r.q ?? had.q, ...(r.given ? { given: r.given } : {}), ...(r.salary ? { salary: r.salary } : {}) }, r.full ? { text: r.text } : {}), delete had.unsaid;
    else d.shelf[r.id] = { ...r, ...(first || (r.postedAt ? now - Date.parse(r.postedAt) > NEW_DAYS * DAY : firstRead) ? { backlog: true as const } : {}) };
  };
}

/** Every title an entry of `asked` names: all its words are in it. */
const titled = (title: string, asked: readonly string[]) => asked.some((x) => x.toLowerCase().split(" ").every((w) => new RegExp(`\\b${w}\\b`, "i").test(title)));

/** Hirebase's searches, newest first, for the days since each was last read. `keep`: credits left for what comes after. */
async function askHirebase(o: WideOpts, now: number, shelve: (r: ShelfRow, firstRead?: boolean) => void, report: Pick<WideReport, "given" | "dropped" | "short">, keep: number): Promise<{ answered: boolean; stop: boolean }> {
  const { store } = o;
  const { d } = store;
  const at = new Date(now).toISOString();
  // On a day with little left, smaller pages: every search is read, newest first, sooner than one of them twice.
  const most = Math.max(5, Math.min(HIREBASE_PAGE, Math.floor((store.room() - keep) / SEARCH / 2)));
  let answered = false;
  let stop = false;
  const searches = HIREBASE_SEARCHES.map(({ name, job_titles, more }) => {
    const last = Date.parse(d.asked[name] ?? "");
    const days = Number.isFinite(last) ? Math.min(STALE_DAYS, Math.max(2, Math.ceil((now - last) / DAY) + 1)) : STALE_DAYS;
    return { name, job_titles, more, size: name === "gtm" ? Math.min(GTM_PAGE, most) : most, days, firstRead: !Number.isFinite(last), read: 0, whole: false, broke: false, last: last || 0 };
  });
  // The thin functions first, then the one read longest ago.
  searches.sort((a, b) => Number(b.name === "gtm") - Number(a.name === "gtm") || a.last - b.last);
  /** The credits ran out: the older days are let go, not bought again from the top next time. */
  let spent = false;
  // A page of each in turn: a long list of the one never leaves the other unasked.
  for (let page = 1; page <= 20 && !stop && !spent; page++) {
    for (const s of searches) {
      if (s.whole || s.broke || stop || spent) continue;
      const hold = s.size * SEARCH;
      if (store.room() < hold + keep) {
        spent = true;
        break;
      }
      const r = await paid(o, "hirebase", hold, { provider: "hirebase", capability: "jobs/search", options: { job_titles: s.job_titles, geo_locations: [{ country: COUNTRY }], ...s.more, days_ago: s.days, sort_by: "date_posted", limit: s.size, page } }, "hirebase");
      stop = r.stop;
      if (!r.d || !Array.isArray(r.d.jobs)) {
        s.broke = true;
        continue;
      }
      answered = true;
      s.read = page;
      for (const j of arr(r.d.jobs)) {
        const row = hirebaseRow(j, at);
        // Nothing had the title, so it gave close ones: charged for, and not what was asked.
        if (row && r.d.title_fallback && !titled(row.title, s.job_titles)) report.given.hirebase++, (report.dropped["another title"] = (report.dropped["another title"] ?? 0) + 1);
        else if (row) shelve(row, s.firstRead);
        else (report.given.hirebase++, (report.dropped["not readable"] = (report.dropped["not readable"] ?? 0) + 1));
      }
      s.whole = !!r.d.title_fallback || page >= (Number(r.d.total_pages) || 1);
      await store.save();
    }
  }
  for (const s of searches) {
    // Read to its end, or it is asked for the same days again next time.
    if (s.whole || (spent && s.read > 0 && !s.broke)) d.asked[s.name] = at;
    if (!s.whole) report.short.push(`hirebase ${s.name}`);
  }
  return { answered, stop };
}

/** Between two scans: what is new at Hirebase since it was last asked, for the shelf the next scan reads. Null when it is too soon. */
export async function topUp(o: WideOpts): Promise<{ given: number; credits: number } | null> {
  const now = o.now ?? Date.now();
  const off = o.off ?? offBoards();
  const { d } = o.store;
  const last = Math.max(0, ...Object.values(d.asked).map((x) => Date.parse(x) || 0));
  if (o.store.first || off.source("hirebase") || now - last < TOP_UP_DAYS * DAY) return null;
  const before = d.monthUsed;
  const report = { given: { hirebase: 0, indeed: 0 } as Record<string, number>, dropped: {} as Record<string, number>, short: [] as string[] };
  await askHirebase(o, now, shelver(o, now, off, report, () => undefined), report, 0);
  await o.store.save();
  return { given: report.given.hirebase, credits: d.monthUsed - before };
}

/** One run: asks both suppliers for what is new, keeps the shelf, and gives what is on it as postings. */
export async function readWide(o: WideOpts): Promise<{ jobs: Record<ShelfRow["by"], ScanRawJob[]>; failed: Partial<Record<ShelfRow["by"], string>>; report: WideReport }> {
  const now = o.now ?? Date.now();
  const at = new Date(now).toISOString();
  const off = o.off ?? offBoards();
  o.lost ??= new Set();
  const { store } = o;
  const { d } = store;
  const first = store.first;
  const before = d.monthUsed;
  const report: WideReport = { first, dropped: {}, given: { hirebase: 0, indeed: 0 }, kept: { hirebase: 0, indeed: 0 }, linkedin: { found: 0, twin: 0, hunted: 0, left: 0 }, waiting: 0, recheck: { asked: 0, closed: 0, unanswered: 0 }, short: [], credits: 0 };
  const failed: Partial<Record<ShelfRow["by"], string>> = {};
  const drop = (why: string) => void (report.dropped[why] = (report.dropped[why] ?? 0) + 1);
  const shelve = shelver(o, now, off, report, drop);
  let stop = false;
  /** Held back for Indeed when Hirebase is asked first. */
  const keep = off.source("indeed") ? 0 : first ? KEEP_FIRST : KEEP;

  if (!off.source("hirebase")) {
    const got = await askHirebase(o, now, shelve, report, keep);
    stop ||= got.stop;
    if (!got.answered) failed.hirebase = "no search answered";
  }
  if (!off.source("indeed")) {
    let answered = 0;
    // The go-to-market ones take turns, the ones asked longest ago first. With a scan a week, all of them are late and all are asked.
    const turns = (d.turns ??= {});
    const lastOf = (q: number) => Date.parse(turns[q] ?? "") || 0;
    const waited = (q: number, days: number) => now - lastOf(q) >= days * DAY - DAY / 4;
    const due = INDEED_SEARCHES.filter((s) => s.turn && waited(s.q, GTM_AGAIN_DAYS)).sort((a, b) => lastOf(a.q) - lastOf(b.q)).filter((s, i) => i < GTM_A_RUN || waited(s.q, GTM_LATE_DAYS));
    for (const { q, turn, ...s } of [...due, ...INDEED_SEARCHES.filter((x) => !x.turn)]) {
      if (stop) break;
      const r = await paid(o, "indeed", INDEED, { provider: "indeed-com", capability: "jobs/search", options: { ...s, country: "US", posted_within_days: 30, limit: PAGE, include_attributes: false, sort: "date" } }, "indeed");
      stop ||= r.stop && store.room() >= INDEED;
      if (!r.d || !Array.isArray(r.d.jobs)) {
        report.short.push(`indeed ${s.title}`);
        continue;
      }
      answered++;
      if (turn) turns[q] = at;
      // One its search no longer lists is gone, unless another search has it too (it is put back below).
      for (const x of Object.values(d.shelf)) if (x.by === "indeed" && x.q === q && x.openAt !== at) x.q = -1;
      for (const j of arr(r.d.jobs)) {
        const row = indeedRow(j, at, q, turn && s.job_type);
        if (row) shelve(row);
        else (report.given.indeed++, drop(j.expired === true ? "expired" : "not readable"));
      }
      await store.save();
    }
    for (const x of Object.values(d.shelf)) if (x.by === "indeed" && x.q === -1) delete d.shelf[x.id];
    if (!answered) failed.indeed = "no search answered";
  }

  // Older ones: still open? Then whatever nobody confirmed lately, or is past 60 days, goes.
  if (!stop && !first) report.recheck = await recheckShelf({ ...o, now });
  for (const r of Object.values(d.shelf))
    if ((r.unsaid && now - Date.parse(r.openAt) > (noLinkRow(r) ? NO_LINK_DAYS : OPEN_DAYS) * DAY) || now - Date.parse(r.postedAt ?? r.foundAt) > STALE_DAYS * DAY || off.source(r.by) || rowSkip(r)) delete d.shelf[r.id];

  // Its employer's own name, where the posting says a job site filed it under a similar company's.
  const rename = (r: ShelfRow) => {
    const name = r.full ? namedByItself(r.company, r.text, r.alt ?? r.url) ?? longerName(r.company, r.text) : null;
    if (name) (r.company = name), delete r.site;
  };
  const rows = Object.values(d.shelf);
  rows.forEach(rename);
  const ofCompany = new Map<string, ShelfRow[]>();
  for (const r of rows) ofCompany.set(companyKey(r.company), [...(ofCompany.get(companyKey(r.company)) ?? []), r]);
  const twins = (r: ShelfRow) => (ofCompany.get(companyKey(r.company)) ?? []).filter((x) => x.id !== r.id && sameJob(x, r));

  // Indeed's card holds a posting's first lines only. The rest says who the work is really for: from the other supplier's copy, else read once.
  const thin = (r: ShelfRow) => Number(THIN.has(roleFunction(r.title, { functions: [] }, wideHint(r.title))));
  for (const r of rows.filter((x) => x.by === "indeed" && !x.full).sort((a, b) => thin(b) - thin(a))) {
    const copy = twins(r).find((x) => x.full);
    if (copy) Object.assign(r, { text: copy.text, full: true, ...(r.site || !copy.site ? {} : { site: copy.site }) });
    else if (!stop) {
      const got = await paid(o, "indeed text", INDEED, { provider: "indeed-com", capability: "jobs/job", options: { job_key: r.id.slice(2), country: "US" } }, "indeed");
      stop ||= got.stop && store.room() >= INDEED;
      if (got.d?.expired === true) delete d.shelf[r.id];
      else if (got.d && str(got.d.description_text)) Object.assign(r, { text: byLabel(r) ? labelWords(got.d.description_text) : words(got.d.description_text), full: true }), rename(r);
      await store.save();
    }
    const why = d.shelf[r.id] && r.full ? rowSkip(r) : null;
    if (why) {
      drop(why);
      delete d.shelf[r.id];
      // Its search lists it again for weeks: the text that was paid for is not bought again.
      if (byLabel(r)) (d.refused ??= {})[r.id] = { at, why };
    }
  }
  for (const [id, x] of Object.entries(d.refused ?? {})) if (now - Date.parse(x.at) > STALE_DAYS * DAY) delete d.refused![id];

  // LinkedIn's links: never shown, so the same role's link elsewhere, or no link.
  const own = rows.filter((r) => d.shelf[r.id] && isLinkedIn(r.url));
  report.linkedin.found = own.length;
  const hunt: ShelfRow[] = [];
  for (const r of own) {
    const t = twins(r).find((x) => d.shelf[x.id] && !isLinkedIn(x.url));
    if (t) (r.alt = t.url), report.linkedin.twin++;
    else if (r.alt && !off.link(r.alt)) report.linkedin.hunted++;
    else {
      delete r.alt;
      if (r.site && !(r.huntedAt && now - Date.parse(r.huntedAt) < HUNT_AGAIN_DAYS * DAY)) hunt.push(r);
    }
  }
  // The company's own posting before a recruiter's.
  hunt.sort((a, b) => Number(!!a.recruiter) - Number(!!b.recruiter));
  await pool(hunt.slice(0, o.hunts ?? HUNTS), 4, async (r) => {
    const link = await huntOwn(r, o).catch(() => null);
    r.huntedAt = at;
    if (link && !off.link(link)) (r.alt = link), report.linkedin.hunted++;
  }, Date.now() + 240_000);

  // A company the supplier calls a recruiter on one posting is one on all.
  const agencies = new Set(rows.filter((r) => agencyRow(r) && !ownSeat(r.company, r.text)).map((r) => companyKey(r.company)));
  const jobs: Record<ShelfRow["by"], ScanRawJob[]> = { hirebase: [], indeed: [] };
  // A recruiter's copy of a role the employer lists itself: the employer's is the one kept, unless only the recruiter's has a link.
  const listed = (r: ShelfRow) => {
    const who = r.full && agencies.has(companyKey(r.company)) ? namedEmployer(r.company, r.text) : null;
    return !!who && rows.some((x) => d.shelf[x.id] && x.id !== r.id && x.full && (!noLinkRow(x) || noLinkRow(r)) && companyKey(x.company) === companyKey(who) && sameRoleTitle(x.title, r.title));
  };
  for (const r of Object.values(d.shelf)) {
    if (listed(r)) drop("a recruiter's copy of the employer's own");
    else if (!r.full) report.waiting++;
    else {
      if (noLinkRow(r)) report.linkedin.left++;
      jobs[r.by].push(rowJob(r, agencies.has(companyKey(r.company))));
      report.kept[r.by]++;
    }
  }
  // The first run is over once each of Hirebase's searches was read, or what is left of its larger allowance can't pay for
  // another page: it never fills up again, so waiting on it would end the searches for good.
  if (!d.firstDone && (HIREBASE_SEARCHES.every((x) => d.asked[x.name]) || off.source("hirebase") || store.room() < HIREBASE_PAGE * SEARCH + keep)) d.firstDone = at;
  await store.save();
  report.credits = d.monthUsed - before;
  return { jobs, failed, report };
}

/** The two as the scan's sources: one run read once, whichever is asked first. A supplier that failed gives what is on the shelf; with nothing there, its error. */
export function wideSources(o: WideOpts, done?: (r: WideReport) => void): ScanSource[] {
  const off = o.off ?? offBoards();
  let run: ReturnType<typeof readWide> | null = null;
  const read = () => (run ??= readWide(o).then((r) => (done?.(r.report), r)));
  return (["hirebase", "indeed"] as const)
    .filter((name) => !off.source(name))
    .map((name) => ({
      name,
      timeoutMs: 900_000,
      fetchJobs: async () => {
        const r = await read();
        if (r.failed[name] && !r.jobs[name].length) throw new Error(r.failed[name]);
        return r.jobs[name];
      },
    }));
}
