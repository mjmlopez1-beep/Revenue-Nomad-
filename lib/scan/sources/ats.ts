/**
 * Career pages of companies already on Merlin, read from the public job feeds of the applicant
 * tracking systems they post on: Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee,
 * Personio, Breezy HR and Teamtailor (Personio's and Teamtailor's feeds are XML, the rest JSON).
 *
 * Discovery finds which feed a company posts on, a few companies a run (DISCOVER_PER_RUN), and the
 * scan keeps what it found, and what it didn't, in its state (lib/table.ts), so the work is spread
 * across runs and a company with no feed is tried again at most once a month (RETRY_MISS_DAYS):
 *  1. its own home page, and its careers page when the home page links one: a link to a board on
 *     one of the systems names the board. Found this way, the board is the company's.
 *  2. else the board names a company would pick: its domain's name ("acme" for acme.com) and its
 *     squeezed name ("acmerobotics"). A guessed board counts only when the feed shows it is this
 *     company's (checkGuess): the board's own name is the company's whole name (Greenhouse, Workable,
 *     SmartRecruiters), or a posting names the company's own domain (or its name of two words or
 *     more, on a board that gives none), and its postings don't live on another company's site. A
 *     similar name is not enough (live audit, Dec 2026: another company's roles joined to one named
 *     nearly the same). A board guessed under an older rule is checked again (GUESS_RULE).
 *     Teamtailor is never guessed: its feed names nothing to confirm it by, so only a link counts.
 *
 * Each feed's postings go through the scan's usual screen (lib/scan/collect.ts): fractional or
 * interim work, GTM at any level or Director and above outside GTM, posted in the last 60 days.
 * With RN_JOBS_WIDE=1 four more systems are read (atsKinds): JazzHR, Pinpoint, BambooHR and Rippling. JazzHR's feed names
 * the company and gives each posting's text and day. Pinpoint's gives the text, no day. BambooHR's and Rippling's give
 * titles only, so they are read where a company's site links them and never guessed.
 *
 * One source per system, so a system that is down is reported with its error and the others go on.
 * A feed that fails is skipped; a feed that answers 404 is reported back, so the company is
 * looked up again later. Nothing here is run by the tests: they pass a fetch of their own.
 */
import { fetchWithTimeout } from "../../crawler/fetch";
import { cleanCompany, plain, squeeze } from "../clean";
import type { ScanRawJob, ScanSource } from "../collect";
import { parseOwn } from "../../ownKeys";
import { partOn } from "../../facts/types";
import { throughScan } from "../through";
import { jobsWide, offBoards } from "../wide";

export type AtsKind = "greenhouse" | "lever" | "ashby" | "workable" | "smartrecruiters" | "recruitee" | "personio" | "breezy" | "teamtailor" | "jazzhr" | "pinpoint" | "bamboohr" | "rippling";
export const ATS_KINDS: AtsKind[] = ["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "recruitee", "personio", "breezy", "teamtailor"];
/** The systems read only with RN_JOBS_WIDE=1. */
const WIDE_KINDS: AtsKind[] = ["jazzhr", "pinpoint", "bamboohr", "rippling"];
/** The systems read now. One switched off in RN_JOBS_OFF is not. */
export function atsKinds(): AtsKind[] {
  const off = offBoards();
  const all = jobsWide() ? [...ATS_KINDS, ...WIDE_KINDS] : ATS_KINDS;
  return off.any ? all.filter((k) => !off.source(`careers:${k}`)) : all;
}
/** Systems a guessed board name is never tried on: their feeds name nothing to confirm it by. */
const LINK_ONLY = new Set<AtsKind>(["teamtailor", "bamboohr", "rippling"]);
/** Feeds that are XML, read as text. */
const XML_FEEDS = new Set<AtsKind>(["personio", "teamtailor", "jazzhr"]);
/** Systems whose board is the company's subdomain (acme.recruitee.com). */
const SUBDOMAIN_KINDS = new Set<AtsKind>(["recruitee", "personio", "breezy", "teamtailor", "pinpoint"]);

export interface AtsBoard {
  ats: AtsKind;
  slug: string;
}
/** What discovery knows about one company, keyed by its website domain. */
export interface AtsEntry {
  board?: AtsBoard;
  /** When discovery last looked (found or not). */
  at: string;
  /** How the board was found: a link on the company's site, or a guessed name the feed confirmed. */
  via?: "site" | "guess";
  /** The rule a guessed board last passed (GUESS_RULE). Missing: the first one (1). */
  rule?: number;
}
export type AtsCache = Record<string, AtsEntry>;
export interface AtsCompany {
  name: string;
  /** Website domain, "acme.com". */
  domain: string;
}

/** A GET that never throws: the status (0 on a network error or timeout) and the body. */
export type FeedFetch = (url: string) => Promise<{ status: number; text: string }>;

/** The rule a guessed board passes (checkGuess). A guess kept under an older one is checked again on the next run. */
export const GUESS_RULE = 2;
/** Companies looked up for the first time (or again) in one run. The ones likeliest to hire go first (lib/table.ts careerCompanies). */
export const DISCOVER_PER_RUN = 300;
/** The same with RN_JOBS_WIDE=1. */
export const DISCOVER_PER_RUN_WIDE = 600;
/** A company with no feed found is looked up again after this long. */
export const RETRY_MISS_DAYS = 30;
/** Feeds read in one run, at most: the companies hiring now first, so an open role's own page is read every time. */
export const FEEDS_PER_RUN = 800;
/** The same with RN_JOBS_WIDE=1. */
export const FEEDS_PER_RUN_WIDE = 1_200;
const CONCURRENCY = 4;
const TIMEOUT_MS = 8_000;
/** Discovery stops starting new companies after this long in one run; the rest wait for the next. */
export const DISCOVER_BUDGET_MS = 600_000;
/** A page or feed larger than this is cut there (a home page, or a feed of thousands of jobs). */
const MAX_BYTES = 3_000_000;
/** One system's feeds together. */
const FEEDS_TIMEOUT_MS = 300_000;
const UA = "Mozilla/5.0 (compatible; JobFeedReader/1.0)";
const DAY = 86_400_000;

/** The real fetch: a generic User-Agent, an 8 second limit, redirects followed, never a throw. */
export const fetchFeed: FeedFetch = async (url) => {
  try {
    const res = await fetchWithTimeout(url, { headers: { "User-Agent": UA, Accept: "application/json, text/html;q=0.9, */*;q=0.5" } }, TIMEOUT_MS);
    const text = (await res.text()).slice(0, MAX_BYTES);
    return { status: res.status, text };
  } catch {
    return { status: 0, text: "" };
  }
};

/** Run `work` on each item, at most `n` at a time. Past `until` (a time), no new item starts: its result stays undefined. */
export async function pool<T, R>(items: T[], n: number, work: (x: T) => Promise<R>, until = Infinity): Promise<(R | undefined)[]> {
  const out: (R | undefined)[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length && Date.now() < until) {
        const i = next++;
        out[i] = await work(items[i]);
      }
    })
  );
  return out;
}

const json = (text: string): unknown => {
  try {
    return parseOwn(text);
  } catch {
    return null;
  }
};

/* ---------- boards from links ---------- */

const SLUG = /^[a-z0-9][a-z0-9._-]{0,79}$/i;
const RESERVED = new Set(["embed", "api", "v1", "jobs", "job", "careers", "search", "static", "assets", "j", "widget", "accounts", "en", "about", "privacy", "terms"]);

/** The board a link points at, on one of the systems, or null. "https://jobs.lever.co/acme/123" -> lever "acme". */
export function boardFromUrl(raw: string): AtsBoard | null {
  let u: URL;
  try {
    u = new URL(String(raw).trim().replace(/^\/\//, "https://"));
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const seg = u.pathname.split("/").filter(Boolean);
  const pick = (ats: AtsKind, s: string | undefined | null): AtsBoard | null => {
    const slug = decodeURIComponent(String(s ?? "")).trim();
    return slug && SLUG.test(slug) && !RESERVED.has(slug.toLowerCase()) ? { ats, slug: slug.toLowerCase() } : null;
  };
  if (/(^|\.)greenhouse\.io$/.test(host)) {
    if (host.startsWith("boards-api.")) return seg[0] === "v1" && seg[1] === "boards" ? pick("greenhouse", seg[2]) : null;
    if (seg[0] === "embed") return pick("greenhouse", u.searchParams.get("for"));
    return pick("greenhouse", seg[0]);
  }
  if (host === "jobs.lever.co" || host === "jobs.eu.lever.co") return pick("lever", seg[0]);
  if (host === "api.lever.co") return seg[0] === "v0" && seg[1] === "postings" ? pick("lever", seg[2]) : null;
  if (host === "jobs.ashbyhq.com") return pick("ashby", seg[0]);
  if (host === "api.ashbyhq.com") return seg[0] === "posting-api" && seg[1] === "job-board" ? pick("ashby", seg[2]) : null;
  if (host === "apply.workable.com") return seg[0] === "api" ? (seg[3] === "accounts" ? pick("workable", seg[4]) : null) : pick("workable", seg[0]);
  if (/^[a-z0-9-]+\.workable\.com$/.test(host) && !["www", "apply", "jobs", "resources", "help"].includes(host.split(".")[0])) return pick("workable", host.split(".")[0]);
  if (host === "jobs.smartrecruiters.com" || host === "careers.smartrecruiters.com") return pick("smartrecruiters", seg[0]);
  if (host === "api.smartrecruiters.com") return seg[0] === "v1" && seg[1] === "companies" ? pick("smartrecruiters", seg[2]) : null;
  // Systems that give each company a subdomain: acme.recruitee.com, acme.jobs.personio.de, acme.breezy.hr, acme.teamtailor.com.
  const sub = (re: RegExp, skip: string[]) => {
    const m = host.match(re);
    return m && !skip.includes(m[1]) ? m[1] : null;
  };
  const recruitee = sub(/^([a-z0-9-]+)\.recruitee\.com$/, ["www", "app", "api", "support", "blog", "help", "careers"]);
  if (recruitee) return pick("recruitee", recruitee);
  const personio = sub(/^([a-z0-9-]+)\.jobs\.personio\.(?:de|com)$/, ["www"]);
  if (personio) return pick("personio", personio);
  const breezy = sub(/^([a-z0-9-]+)\.breezy\.hr$/, ["www", "app", "api", "help", "marketing", "developer"]);
  if (breezy) return pick("breezy", breezy);
  const teamtailor = sub(/^([a-z0-9-]+)\.teamtailor\.com$/, ["www", "app", "api", "support", "career", "careers", "help", "partners", "assets"]);
  if (teamtailor) return pick("teamtailor", teamtailor);
  if (!jobsWide()) return null;
  const jazz = sub(/^([a-z0-9-]+)\.applytojob\.com$/, ["www", "app", "api"]);
  if (jazz) return pick("jazzhr", jazz);
  if (host === "app.jazz.co") return seg[0] === "feeds" && seg[1] === "export" && seg[2] === "jobs" ? pick("jazzhr", seg[3]) : null;
  const pinpoint = sub(/^([a-z0-9-]+)\.pinpointhq\.com$/, ["www", "app", "api", "help", "support", "developers"]);
  if (pinpoint) return pick("pinpoint", pinpoint);
  const bamboo = sub(/^([a-z0-9-]+)\.bamboohr\.com$/, ["www", "app", "api", "help", "documentation", "partners", "marketplace"]);
  if (bamboo) return pick("bamboohr", bamboo);
  // "/acme/jobs", or with the language first: "/en-US/acme/jobs".
  if (host === "ats.rippling.com") return seg[0] === "api" ? (seg[2] === "board" ? pick("rippling", seg[3]) : null) : pick("rippling", /^[a-z]{2}-[a-z]{2}$/i.test(seg[0] ?? "") ? seg[1] : seg[0]);
  return null;
}

/** Boards linked from a page, most-linked first. */
export function boardsInPage(html: string): AtsBoard[] {
  const count = new Map<string, { b: AtsBoard; n: number }>();
  for (const m of String(html).matchAll(/(?:href|src|data-url)\s*=\s*["']([^"'\s<>]+)["']/gi)) {
    const b = boardFromUrl(m[1].replace(/&amp;/g, "&"));
    if (!b) continue;
    const k = `${b.ats}:${b.slug}`;
    count.set(k, { b, n: (count.get(k)?.n ?? 0) + 1 });
  }
  return [...count.values()].sort((x, y) => y.n - x.n).map((x) => x.b);
}

/** The company's own careers page, when its home page links one on the same site. */
export function careersLink(html: string, domain: string): string | null {
  for (const m of String(html).matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'\s<>]+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
    const href = m[1].replace(/&amp;/g, "&");
    const text = plain(m[2]).toLowerCase();
    if (!/\b(?:careers?|jobs|join us|join our team|we'?re hiring|open roles|work with us)\b/.test(`${text} ${href.toLowerCase()}`)) continue;
    let u: URL;
    try {
      u = new URL(href, `https://${domain}/`);
    } catch {
      continue;
    }
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if ((host === domain || host.endsWith("." + domain)) && /^https?:$/.test(u.protocol) && u.pathname.length > 1) return u.toString();
  }
  return null;
}

/* ---------- guessed boards ---------- */

/** "Acme Robotics, Inc." at acme.com -> ["acme", "acmerobotics", "acme-robotics"]: the board names a company would pick. At most 3. */
export function slugCandidates(c: AtsCompany): string[] {
  const label = c.domain.toLowerCase().replace(/^www\./, "").split(".")[0];
  const name = cleanCompany(c.name).replace(/^the\s+/i, "");
  const squeezed = squeeze(name);
  const hyphen = name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return [...new Set([label, squeezed, hyphen])].filter((s) => s.length >= 2 && SLUG.test(s)).slice(0, 3);
}

/** A board's name is the company's whole name ("Acme Robotics, Inc." and "The Acme Robotics"), never a part of it or a similar one ("Acme", "Acme Labs"). */
function sameWholeName(name: unknown, c: AtsCompany): boolean {
  const whole = (s: string) => squeeze(cleanCompany(s).replace(/^the\s+/i, ""));
  const b = whole(String(name ?? ""));
  return b.length >= 2 && b === whole(c.name);
}
const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The text names the company's own domain ("acme.com", "careers.acme.com", "jobs@acme.com"), never one that only ends or starts with it ("getacme.com"). */
const namesDomain = (text: string, c: AtsCompany) => new RegExp(`(?:^|[^a-z0-9-])${esc(bareHost(c.domain))}(?![a-z0-9-]|\\.[a-z0-9])`, "i").test(text);
/** The text says the company's name, whole, where the name is two words or more: one word is in too many other names. */
const namesCompany = (text: string, c: AtsCompany) => {
  const name = cleanCompany(c.name);
  return /\S\s+\S/.test(name) && new RegExp(`(?:^|[^\\p{L}\\p{N}])${esc(name)}(?![\\p{L}\\p{N}])`, "iu").test(text);
};
/** Another company's own site, when a posting lives on one: not one of the systems' addresses, and not the company's own domain. */
function otherSite(url: string, c: AtsCompany): boolean {
  let host: string;
  try {
    host = bareHost(new URL(url).hostname);
  } catch {
    return false;
  }
  if (/(?:^|\.)(?:greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|recruitee\.com|personio\.(?:de|com)|breezy\.hr|teamtailor\.com)$/.test(host)) return false;
  if (jobsWide() && /(?:^|\.)(?:applytojob\.com|jazz\.co|pinpointhq\.com|bamboohr\.com|rippling\.com)$/.test(host)) return false;
  const own = bareHost(c.domain);
  return host !== own && !host.endsWith(`.${own}`) && !own.endsWith(`.${host}`);
}

/* ---------- a brand's board that its companies share (RN_SITE_FACTS=1) ---------- */

const TWO_ENDINGS = "(?:co|com|org|net)\\.(?:uk|au|nz|za|in|br|jp)";
const ENDINGS = `(?:${TWO_ENDINGS}|com|org|net|io|ai|co|app|dev|us|uk|eu|de|ca|fr|nl|au|in|tech|health|foundation|group|global|cloud|so|xyz|me|gg|tv|bio|energy|studio|agency|careers|jobs)`;
/**
 * The postings on a board that are this company's. Two companies can share a first name and one board: "harborline.ai"
 * links Harborline's own board, where the postings speak of harborline.org. Where more postings on a board speak of such a
 * neighbor's site than of this company's, only the ones that speak of this company's own are its own. Every other board
 * comes back whole.
 */
export function ownPostings(jobs: ScanRawJob[], c: AtsCompany): ScanRawJob[] {
  const own = bareHost(c.domain);
  const label = new RegExp(`(?:^|\\.)([a-z0-9-]{3,})\\.${ENDINGS}$`).exec(own)?.[1];
  if (!label) return jobs;
  const site = new RegExp(`(?:^|[^a-z0-9-])(${esc(label)}\\.${ENDINGS})(?![a-z0-9-]|\\.[a-z0-9])`, "gi");
  const says = jobs.map((j) => {
    let mine = 0;
    let theirs = 0;
    for (const m of `${j.description ?? ""} ${j.url}`.matchAll(site)) own === m[1].toLowerCase() || own.endsWith(`.${m[1].toLowerCase()}`) ? mine++ : theirs++;
    return { mine, theirs };
  });
  const ours = says.filter((x) => x.mine > x.theirs).length;
  const others = says.filter((x) => x.theirs > 0 && x.theirs >= x.mine).length;
  return others > ours ? jobs.filter((_, i) => says[i].mine > says[i].theirs) : jobs;
}

/* ---------- the feeds ---------- */

export function feedUrl(b: AtsBoard): string {
  const s = encodeURIComponent(b.slug);
  switch (b.ats) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${s}/jobs?content=true`;
    case "lever":
      return `https://api.lever.co/v0/postings/${s}?mode=json`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${s}`;
    case "workable":
      return `https://apply.workable.com/api/v1/widget/accounts/${s}?details=true`;
    case "smartrecruiters":
      return `https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=100`;
    case "recruitee":
      return `https://${s}.recruitee.com/api/offers/`;
    case "personio":
      return `https://${s}.jobs.personio.de/xml?language=en`;
    case "breezy":
      return `https://${s}.breezy.hr/json`;
    case "teamtailor":
      return `https://${s}.teamtailor.com/jobs.rss`;
    case "jazzhr":
      return `https://app.jazz.co/feeds/export/jobs/${s}`;
    case "pinpoint":
      return `https://${s}.pinpointhq.com/postings.json`;
    case "bamboohr":
      return `https://${s}.bamboohr.com/careers/list`;
    case "rippling":
      return `https://ats.rippling.com/api/v2/board/${s}/jobs?page=0&pageSize=50`;
  }
}

/** A feed's body as parseFeed reads it: the text for an XML feed, else parsed JSON (null when it isn't). */
export const feedBody = (b: AtsBoard, text: string): unknown => (XML_FEEDS.has(b.ats) ? text : json(text));

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): string => (typeof x === "string" ? x : typeof x === "number" ? String(x) : "");
const date = (x: unknown): string | undefined => {
  const t = typeof x === "number" ? x : Date.parse(str(x));
  return Number.isFinite(t) && t > 0 ? new Date(t).toISOString() : undefined;
};
/** Greenhouse sends its HTML escaped ("&lt;p&gt;"). */
const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/* XML feeds (Personio, Teamtailor): a few flat elements, read without a parser. */
const cdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
/** The text of the first element named `name` (any namespace prefix), or "". */
const xmlTag = (xml: string, name: string): string => {
  const m = xml.match(new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, "i"));
  return m ? unescape(cdata(m[1])).trim() : "";
};
/** Every element named `name`, tags and all. */
const xmlAll = (xml: string, name: string): string[] => [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>[\\s\\S]*?</(?:[\\w-]+:)?${name}>`, "gi"))].map((m) => m[0]);

/** The board's own name, where the feed gives one (Greenhouse's board, Workable's account, SmartRecruiters' company, JazzHR's). */
export function boardName(b: AtsBoard, body: unknown): string | null {
  if (b.ats === "jazzhr") return typeof body === "string" ? xmlTag(body.split(/<job\b/i)[0], "company") || xmlTag(body.split(/<job\b/i)[0], "name") || null : null;
  const o = obj(body);
  if (b.ats === "workable") return str(o.name) || null;
  if (b.ats === "smartrecruiters") return str(obj(obj(arr(o.content)[0]).company).name) || null;
  if (b.ats === "recruitee") return str(obj(arr(o.offers)[0]).company_name) || null;
  if (b.ats === "breezy") return str(obj(obj(arr(body)[0]).company).name) || null;
  return null;
}

/**
 * One feed's postings as raw jobs for the screen, filed under the Merlin company (its name and
 * website), whatever the board calls itself. Null when the body is not that system's feed.
 */
export function parseFeed(b: AtsBoard, body: unknown, c: AtsCompany): ScanRawJob[] | null {
  const o = obj(body);
  const source = `careers:${b.ats}`;
  const base = { company: c.name, companyUrl: `https://${c.domain}`, source, kind: "listing" as const };
  const out: ScanRawJob[] = [];
  const push = (j: Partial<ScanRawJob> & { title: string; url: string }) => {
    if (!j.title.trim() || !/^https?:\/\//i.test(j.url)) return;
    out.push({ location: "Unspecified", ...base, ...j } as ScanRawJob);
  };
  switch (b.ats) {
    case "greenhouse": {
      if (!Array.isArray(o.jobs)) return null;
      for (const j of o.jobs.map(obj))
        push({ title: str(j.title), url: str(j.absolute_url), postedAt: date(j.first_published) ?? date(j.updated_at), description: unescape(str(j.content)), location: str(obj(j.location).name) || "Unspecified" });
      return out;
    }
    case "lever": {
      if (!Array.isArray(body)) return null;
      for (const j of body.map(obj)) {
        const cat = obj(j.categories);
        const lists = arr(j.lists).map((l) => `${str(obj(l).text)} ${str(obj(l).content)}`).join(" ");
        push({
          title: str(j.text),
          url: str(j.hostedUrl),
          postedAt: date(j.createdAt),
          description: [str(j.descriptionPlain) || str(j.description), lists, str(j.additionalPlain) || str(j.additional), str(cat.commitment)].filter(Boolean).join(" "),
          location: str(cat.location) || "Unspecified",
          functionHint: str(cat.team) || str(cat.department) || undefined,
          employment: str(cat.commitment) || undefined,
        });
      }
      return out;
    }
    case "ashby": {
      if (!Array.isArray(o.jobs)) return null;
      for (const j of o.jobs.map(obj)) {
        if (j.isListed === false) continue;
        push({
          title: str(j.title),
          url: str(j.jobUrl),
          postedAt: date(j.publishedAt),
          description: str(j.descriptionPlain) || str(j.descriptionHtml),
          location: str(j.location) || "Unspecified",
          functionHint: str(j.department) || str(j.team) || undefined,
          employment: str(j.employmentType) || undefined,
        });
      }
      return out;
    }
    case "workable": {
      if (!Array.isArray(o.jobs)) return null;
      for (const j of o.jobs.map(obj))
        push({
          title: str(j.title),
          url: str(j.url) || str(j.shortlink) || str(j.application_url),
          postedAt: date(j.published_on) ?? date(j.created_at),
          description: [str(j.description), str(j.employment_type)].filter(Boolean).join(" "),
          location: [str(j.city), str(j.state), str(j.country)].filter(Boolean).join(", ") || (j.telecommuting ? "Remote" : "Unspecified"),
          functionHint: str(j.function) || str(j.department) || undefined,
          employment: str(j.employment_type) || undefined,
        });
      return out;
    }
    case "smartrecruiters": {
      if (!Array.isArray(o.content)) return null;
      for (const j of o.content.map(obj)) {
        const id = str(j.id);
        const company = str(obj(j.company).identifier) || b.slug;
        const loc = obj(j.location);
        push({
          title: str(j.name),
          url: id ? `https://jobs.smartrecruiters.com/${encodeURIComponent(company)}/${encodeURIComponent(id)}` : "",
          postedAt: date(j.releasedDate),
          description: [str(obj(j.typeOfEmployment).label), str(obj(j.experienceLevel).label)].filter(Boolean).join(". "),
          location: [str(loc.city), str(loc.region), str(loc.country)].filter(Boolean).join(", ") || "Unspecified",
          functionHint: str(obj(j.function).label) || str(obj(j.department).label) || undefined,
          employment: str(obj(j.typeOfEmployment).label) || undefined,
        });
      }
      return out;
    }
    case "recruitee": {
      if (!Array.isArray(o.offers)) return null;
      for (const j of o.offers.map(obj)) {
        if (j.status && str(j.status) !== "published") continue;
        const hours = Number(j.max_hours ?? j.min_hours);
        const from = Number(j.min_hours);
        push({
          title: str(j.title),
          url: str(j.careers_url) || str(j.url),
          postedAt: date(str(j.published_at).replace(" UTC", "Z").replace(" ", "T")) ?? date(j.created_at),
          description: [str(j.description), str(j.requirements)].filter(Boolean).join(" "),
          location: [str(j.city), str(j.country)].filter(Boolean).join(", ") || str(j.location) || (j.remote ? "Remote" : "Unspecified"),
          functionHint: str(j.department) || undefined,
          employment: str(j.employment_type_code) || undefined,
          ...(Number.isFinite(hours) && hours > 0 ? { hoursPerWeek: hours, ...(from >= 1 && from < hours && hours <= 80 ? { hoursRange: `${Math.round(from)}-${Math.round(hours)}` } : {}) } : {}),
        });
      }
      return out;
    }
    case "breezy": {
      if (!Array.isArray(body)) return null;
      for (const j of body.map(obj)) {
        const loc = obj(j.location);
        push({
          title: str(j.name),
          url: str(j.url),
          postedAt: date(j.published_date),
          description: [str(j.description), str(obj(j.type).name)].filter(Boolean).join(" "),
          location: str(loc.name) || (loc.is_remote ? "Remote" : "Unspecified"),
          functionHint: str(j.department) || undefined,
          employment: str(obj(j.type).name) || str(obj(j.type).id) || undefined,
          ...(str(j.salary) ? { salary: str(j.salary) } : {}),
        });
      }
      return out;
    }
    case "personio": {
      const text = typeof body === "string" ? body : "";
      if (!/<workzag-jobs\b/i.test(text)) return null;
      for (const pos of xmlAll(text, "position")) {
        // The position's own fields, without its descriptions (each has a <name> of its own).
        const p = pos.replace(/<jobDescriptions\b[\s\S]*?<\/jobDescriptions>/i, "");
        const id = xmlTag(p, "id");
        const descriptions = xmlAll(pos, "jobDescription").map((d) => `${xmlTag(d, "name")} ${xmlTag(d, "value")}`).join(" ");
        push({
          title: xmlTag(p, "name"),
          url: id ? `https://${encodeURIComponent(b.slug)}.jobs.personio.de/job/${encodeURIComponent(id)}` : "",
          postedAt: date(xmlTag(p, "createdAt")),
          description: descriptions,
          location: xmlTag(p, "office") || "Unspecified",
          functionHint: xmlTag(p, "department") || undefined,
          employment: [xmlTag(p, "employmentType"), xmlTag(p, "schedule")].filter(Boolean).join(", ") || undefined,
        });
      }
      return out;
    }
    case "teamtailor": {
      const text = typeof body === "string" ? body : "";
      if (!/<rss\b/i.test(text) || !/<channel\b/i.test(text)) return null;
      for (const it of xmlAll(text, "item")) {
        push({
          title: xmlTag(it, "title"),
          url: xmlTag(it, "link"),
          postedAt: date(xmlTag(it, "pubDate")),
          description: xmlTag(it, "description"),
          location: [xmlTag(it, "city"), xmlTag(it, "country")].filter(Boolean).join(", ") || "Unspecified",
          functionHint: xmlTag(it, "department") || undefined,
          employment: xmlTag(it, "employmentType") || xmlTag(it, "employment_type") || undefined,
        });
      }
      return out;
    }
    case "jazzhr": {
      const text = typeof body === "string" ? body : "";
      if (!/<jobs?\b/i.test(text)) return null;
      for (const it of xmlAll(text, "job")) {
        const status = xmlTag(it, "status");
        if (status && !/^open$/i.test(status)) continue;
        // The posting's day is in its id: "job_20261227201603_...".
        const day = /^job_(\d{4})(\d{2})(\d{2})/.exec(xmlTag(it, "id"));
        push({
          title: xmlTag(it, "title"),
          url: xmlTag(it, "url"),
          postedAt: day ? date(`${day[1]}-${day[2]}-${day[3]}T00:00:00Z`) : undefined,
          description: xmlTag(it, "description"),
          location: [xmlTag(it, "city"), xmlTag(it, "state"), xmlTag(it, "country")].filter(Boolean).join(", ") || "Unspecified",
          functionHint: xmlTag(it, "department") || undefined,
          employment: xmlTag(it, "type") || undefined,
        });
      }
      return out;
    }
    case "pinpoint": {
      if (!Array.isArray(o.data)) return null;
      for (const j of o.data.map(obj)) {
        const loc = obj(j.location);
        push({
          title: str(j.title),
          url: str(j.url),
          description: [str(j.description), str(j.key_responsibilities), str(j.skills_knowledge_expertise), str(j.benefits)].filter(Boolean).join(" "),
          location: [str(loc.city) || str(loc.name), str(loc.province)].filter(Boolean).join(", ") || "Unspecified",
          functionHint: str(obj(obj(j.job).department).name) || undefined,
          employment: str(j.employment_type_text) || str(j.employment_type) || undefined,
          ...(str(j.compensation) ? { salary: str(j.compensation) } : {}),
        });
      }
      return out;
    }
    case "bamboohr": {
      if (!Array.isArray(o.result)) return null;
      for (const j of o.result.map(obj)) {
        const id = str(j.id);
        const loc = obj(j.location);
        push({
          title: str(j.jobOpeningName),
          url: id ? `https://${encodeURIComponent(b.slug)}.bamboohr.com/careers/${encodeURIComponent(id)}` : "",
          location: [str(loc.city), str(loc.state)].filter(Boolean).join(", ") || (j.isRemote ? "Remote" : "Unspecified"),
          functionHint: str(j.departmentLabel) || undefined,
          employment: str(j.employmentStatusLabel) || undefined,
        });
      }
      return out;
    }
    case "rippling": {
      if (!Array.isArray(o.items)) return null;
      // A job open in three places is listed three times.
      const seen = new Set<string>();
      for (const j of o.items.map(obj)) {
        const url = str(j.url);
        if (seen.has(str(j.id) || url)) continue;
        seen.add(str(j.id) || url);
        push({ title: str(j.name), url, location: str(obj(arr(j.locations)[0]).name) || "Unspecified", functionHint: str(obj(j.department).name) || undefined });
      }
      return out;
    }
  }
}

/* ---------- discovery ---------- */

/** Whether a guessed board's feed shows it is this company's (see the file's note). "unknown": the feed didn't answer, which says nothing. */
export async function checkGuess(b: AtsBoard, c: AtsCompany, fetch: FeedFetch): Promise<"yes" | "no" | "unknown"> {
  let name: string | null = null;
  if (b.ats === "greenhouse") {
    const n = await fetch(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b.slug)}`);
    if (n.status !== 200) return n.status === 404 || n.status === 410 ? "no" : "unknown";
    name = str(obj(json(n.text)).name);
    // Neither the company's whole name nor its domain's: someone else's, with nothing more to read.
    if (!sameWholeName(name, c) && squeeze(cleanCompany(name)) !== squeeze(bareHost(c.domain).split(".")[0])) return "no";
  }
  const r = await fetch(feedUrl(b));
  // Greenhouse gave the board's name: with its postings unread, that name alone decides.
  if (r.status !== 200) return name !== null ? (sameWholeName(name, c) ? "yes" : "no") : r.status === 404 || r.status === 410 ? "no" : "unknown";
  const body = feedBody(b, r.text);
  name ??= boardName(b, body);
  const jobs = parseFeed(b, body, c) ?? [];
  if (jobs.some((j) => otherSite(j.url, c))) return "no";
  if (name !== null && sameWholeName(name, c)) return "yes";
  if (partOn("pay") && jobs.length && !ownPostings(jobs, c).length) return "no";
  const text = jobs.map((j) => `${j.description ?? ""} ${j.url}`);
  if (text.some((t) => namesDomain(t, c))) return "yes";
  return name === null && text.some((t) => namesCompany(t, c)) ? "yes" : "no";
}
const confirmGuess = async (b: AtsBoard, c: AtsCompany, fetch: FeedFetch) => (await checkGuess(b, c, fetch)) === "yes";

/** The guessed boards on file that an older rule let in, checked again: what each domain's check said, for the ones that answered. */
export async function recheckGuesses(cache: AtsCache, companyOf: (domain: string) => AtsCompany | undefined, fetch: FeedFetch = fetchFeed, budgetMs = DISCOVER_BUDGET_MS): Promise<Map<string, boolean>> {
  const due = Object.entries(cache).filter(([d, e]) => e.board && e.via === "guess" && (e.rule ?? 1) < GUESS_RULE && companyOf(d));
  const said = await pool(due, CONCURRENCY, ([d, e]) => checkGuess(e.board!, companyOf(d)!, fetch).catch(() => "unknown" as const), Date.now() + budgetMs);
  return new Map(due.flatMap(([d], i) => (said[i] === "yes" || said[i] === "no" ? [[d, said[i] === "yes"] as [string, boolean]] : [])));
}

/** The feed answers as that system's feed (any number of postings). */
async function feedAnswers(b: AtsBoard, c: AtsCompany, fetch: FeedFetch): Promise<boolean> {
  const r = await fetch(feedUrl(b));
  return r.status === 200 && parseFeed(b, feedBody(b, r.text), c) !== null;
}

/**
 * A page on the company's own site, read under lib/about/fetch.ts's rules (robots.txt, public
 * addresses only, 8 seconds, 512 KB). `null` for the home page.
 */
export const fetchSite: SiteFetch = async (domain, address) => {
  const about = await import("../../about/fetch");
  const page = address ? await about.fetchPageAt(address) : await about.fetchHomepage(domain);
  return page.ok ? { status: 200, text: page.html } : { status: 0, text: "" };
};
export type SiteFetch = (domain: string, address: string | null) => Promise<{ status: number; text: string }>;

/** Look one company up: its site's links first, then guessed board names. Null when none is found. */
export async function discoverOne(c: AtsCompany, fetch: FeedFetch, site: SiteFetch = fetchSite): Promise<{ board: AtsBoard; via: "site" | "guess" } | null> {
  const domain = c.domain.toLowerCase().replace(/^www\./, "");
  const home = await site(domain, null);
  let linked = home.status === 200 ? boardsInPage(home.text) : [];
  if (!linked.length && home.status === 200) {
    const careers = careersLink(home.text, domain);
    if (careers) {
      const page = await site(domain, careers);
      if (page.status === 200) linked = boardsInPage(page.text);
    }
  }
  const kinds = atsKinds();
  linked = linked.filter((b) => kinds.includes(b.ats));
  for (const b of linked.slice(0, 2)) if (await feedAnswers(b, c, fetch)) return { board: b, via: "site" };
  for (const slug of slugCandidates(c).slice(0, 2))
    for (const ats of kinds) {
      if (LINK_ONLY.has(ats)) continue;
      // A board that is a subdomain needs a name a hostname can carry.
      if (SUBDOMAIN_KINDS.has(ats) && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)) continue;
      const b = { ats, slug };
      if (await confirmGuess(b, c, fetch)) return { board: b, via: "guess" };
    }
  return null;
}

/**
 * The companies to look up this run: never looked up first, then those whose last miss is over
 * RETRY_MISS_DAYS old, in the order given (the caller puts the likeliest hirers first), at most `max`.
 */
export function dueForDiscovery(companies: AtsCompany[], cache: AtsCache, now: number, max = DISCOVER_PER_RUN): AtsCompany[] {
  const fresh: AtsCompany[] = [];
  const retry: AtsCompany[] = [];
  const seen = new Set<string>();
  for (const c of companies) {
    const d = c.domain.toLowerCase();
    if (seen.has(d)) continue;
    seen.add(d);
    const e = cache[d];
    if (!e) fresh.push(c);
    else if (!e.board && now - Date.parse(e.at) >= RETRY_MISS_DAYS * DAY) retry.push(c);
  }
  return [...fresh, ...retry].slice(0, max);
}

/** Look up the due companies, CONCURRENCY at a time. Returns the cache entries to write (found or not). */
export async function discover(companies: AtsCompany[], cache: AtsCache, opts: { fetch?: FeedFetch; site?: SiteFetch; now?: number; max?: number; budgetMs?: number } = {}): Promise<AtsCache> {
  const now = opts.now ?? Date.now();
  const fetch = opts.fetch ?? fetchFeed;
  const due = dueForDiscovery(companies, cache, now, opts.max);
  const at = new Date(now).toISOString();
  const found = await pool(due, CONCURRENCY, (c) => discoverOne(c, fetch, opts.site ?? fetchSite).catch(() => null), Date.now() + (opts.budgetMs ?? DISCOVER_BUDGET_MS));
  const out: AtsCache = {};
  due.forEach((c, i) => {
    const f = found[i];
    if (f === undefined) return; // not reached in this run's time: tried next run
    out[c.domain.toLowerCase()] = f ? { board: f.board, at, via: f.via, ...(f.via === "guess" ? { rule: GUESS_RULE } : {}) } : { at };
  });
  return out;
}

/* ---------- full-time sales hires (Crystal Ball's sales build) ---------- */

/** An individual seller's title: Account Executive, AE, SDR, BDR, sales or business development rep. */
const SALES_IC = /\b(?:account executives?|a\.?e\.?|sdrs?|bdrs?|sales development(?: rep(?:resentative)?s?)?|business development rep(?:resentative)?s?)\b/i;
/** Not a full-time individual seller: a leader of one, or fractional, interim, part-time or contract work. */
const NOT_FT_IC = /\b(?:fractional|interim|part[- ]time|contract(?:or)?|freelance|temporary|intern(?:ship)?|manager|director|head|lead|vp|vice president|chief|cro)\b/i;

/**
 * How many full-time sales hires (AE, SDR, BDR) a feed lists right now: a count only, kept by
 * lib/table.ts careerSources for Crystal Ball. None of these ever becomes an open role on Merlin
 * (the scan keeps fractional roles only).
 */
export function salesHireCount(jobs: Pick<ScanRawJob, "title">[]): number {
  return jobs.filter((j) => SALES_IC.test(j.title) && !NOT_FT_IC.test(j.title)).length;
}

/**
 * Full-time individual contributors in the functions besides sales, by the titles a feed lists
 * (Crystal Ball's team build, lib/radar/predict.ts TEAM_PRIORS). Conservative: a title counts only
 * when it names the work plainly ("Software Engineer", "Staff Accountant", "Recruiter", "Customer
 * Success Manager", "Content Marketing Manager"), never a leader of one (Director, Head, VP, Chief,
 * Lead, Principal) or fractional, interim, part-time, contract or intern work.
 */
const TEAM_IC: Record<string, RegExp> = {
  Marketing:
    /\b(?:(?:content|digital|product|growth|performance|lifecycle|field|brand|demand gen(?:eration)?|email|partner|social media|event)?\s?marketing (?:manager|specialist|coordinator|associate|executive|analyst)s?|marketers?|seo (?:specialist|manager|analyst)s?|content (?:writer|strategist|marketer|manager)s?|copywriters?|social media (?:manager|specialist)s?)\b/i,
  Technology:
    /\b(?:(?:software|backend|back[- ]end|frontend|front[- ]end|full[- ]?stack|devops|platform|data|machine learning|ml|site reliability|mobile|ios|android|qa|test|cloud|infrastructure|security|firmware|embedded)\s+(?:engineers?|developers?)|software developers?|web developers?|sres?)\b/i,
  Finance: /\b(?:(?:staff|senior|junior|general ledger|cost|tax|revenue)?\s?accountants?|financial analysts?|fp&a (?:analyst|manager)s?|bookkeepers?|accounts (?:payable|receivable) (?:specialist|clerk|analyst)s?|payroll (?:specialist|administrator)s?|billing specialists?)\b/i,
  People: /\b(?:recruiters?|(?:technical|senior)? ?recruit(?:ing|ment) (?:coordinator|partner|specialist)s?|talent acquisition (?:partner|specialist|coordinator)s?|sourcers?|hr (?:generalist|coordinator|business partner|specialist|manager)s?|people (?:partner|operations (?:specialist|coordinator))s?)\b/i,
  "Customer Success": /\b(?:customer success (?:manager|associate|specialist|representative|rep)s?|csms?|onboarding (?:specialist|manager)s?|implementation (?:specialist|consultant|manager)s?|customer support (?:specialist|representative|rep|agent)s?|support (?:specialist|agent)s?)\b/i,
};
const NOT_FT_TEAM_IC = /\b(?:fractional|interim|part[- ]time|contract(?:or)?|freelance|temporary|intern(?:ship)?|director|head|lead|principal|vp|vice president|chief|cmo|cto|cfo|chro|cco)\b/i;

/**
 * How many full-time individual contributors a feed lists right now in each of TEAM_IC's
 * functions: counts only, kept by lib/table.ts careerSources (noteTeamHires). A title counts once,
 * in the first function it reads as; a sales title (salesHireCount) never counts here.
 */
export function teamHireCounts(jobs: Pick<ScanRawJob, "title">[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(Object.keys(TEAM_IC).map((fn) => [fn, 0]));
  for (const j of jobs) {
    if (NOT_FT_TEAM_IC.test(j.title) || SALES_IC.test(j.title)) continue;
    const fn = Object.keys(TEAM_IC).find((f) => TEAM_IC[f].test(j.title));
    if (fn) out[fn]++;
  }
  return out;
}

/* ---------- the sources ---------- */

/**
 * One scan source per system, over the boards found so far (at most FEEDS_PER_RUN in all). A
 * feed that fails is skipped (a system whose every feed failed reports an error); one that
 * answers 404 or 410 is passed to `gone`, so discovery looks the company up again.
 */
export function atsSources(
  boards: { board: AtsBoard; company: AtsCompany }[],
  opts: {
    fetch?: FeedFetch;
    gone?: (domain: string) => void;
    salesCount?: (domain: string, n: number) => void;
    teamCount?: (domain: string, counts: Record<string, number>) => void;
    /** Every role the feed lists, full-time included, for the read's open roles (lib/read/careers.ts). */
    roles?: (domain: string, jobs: ScanRawJob[]) => void;
    /** The postings on its board that are another company's (ownPostings). */
    others?: (domain: string, jobs: ScanRawJob[]) => void;
    /** Its board was found in this run: a posting that says no day may be months old, so it is never told as new (ScanRawJob.backlog). */
    firstRead?: (domain: string) => boolean;
  } = {},
): ScanSource[] {
  const ask = opts.fetch ?? fetchFeed;
  /** A feed that turns Merlin away is read through Firecrawl, inside a scan that may (lib/scan/through.ts). */
  const fetch: FeedFetch = async (url) => {
    const r = await ask(url);
    return (await throughScan(url, r.status, r.text)) ?? r;
  };
  const kinds = atsKinds();
  const list = boards.filter((x) => kinds.includes(x.board.ats)).slice(0, jobsWide() ? FEEDS_PER_RUN_WIDE : FEEDS_PER_RUN);
  const allRead = new Set<AtsKind>();
  return kinds.filter((k) => list.some((x) => x.board.ats === k)).map((ats) => ({
    name: `careers:${ats}`,
    timeoutMs: FEEDS_TIMEOUT_MS,
    answered: () => allRead.has(ats),
    fetchJobs: async () => {
      const mine = list.filter((x) => x.board.ats === ats);
      let ok = 0;
      const jobs = await pool(mine, CONCURRENCY, async ({ board, company }) => {
        const r = await fetch(feedUrl(board));
        if (r.status === 404 || r.status === 410) opts.gone?.(company.domain.toLowerCase());
        if (r.status !== 200) return [];
        const listed = parseFeed(board, feedBody(board, r.text), company);
        const parsed = listed && partOn("pay") ? ownPostings(listed, company) : listed;
        if (parsed) ok++;
        if (parsed && listed && parsed.length < listed.length) opts.others?.(company.domain.toLowerCase(), listed.filter((j) => !parsed.includes(j)));
        // Only a feed that answered and read counts: a failure is never read as no sales hires.
        if (parsed) opts.salesCount?.(company.domain.toLowerCase(), salesHireCount(parsed));
        if (parsed) opts.teamCount?.(company.domain.toLowerCase(), teamHireCounts(parsed));
        if (parsed) opts.roles?.(company.domain.toLowerCase(), parsed);
        return parsed && opts.firstRead?.(company.domain.toLowerCase()) ? parsed.map((j) => (j.postedAt ? j : { ...j, backlog: true })) : (parsed ?? []);
      });
      if (ok === mine.length) allRead.add(ats);
      if (!ok && mine.length) throw new Error(`No ${ats} feed answered (${mine.length} tried)`);
      return jobs.flatMap((x) => x ?? []);
    },
  }));
}
