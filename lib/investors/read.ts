/**
 * The portfolio reader: one firm's portfolio page, read from its own website, and the companies it lists.
 *
 * The leader page reader's way (lib/leaders/run.ts), smaller: the homepage, then the portfolio page its menu links
 * (the link's words say Portfolio, Companies or Investments; on the firm's own site, or on a sister site whose name
 * carries the firm's own), else the usual addresses guessed (/portfolio, /companies, /investments, /our-companies).
 * robots.txt is read once per host and every page's own path is checked against it. Every request goes through
 * lib/about/fetch.ts with all its safety checks (public addresses only, redirects checked, 8 seconds, html only, the
 * plain User-Agent) and a size cap (PORTFOLIO_MAX_BYTES). Plain fetch: no paid source, no browser.
 *
 * What a page lists (portfolioOf, pure). Precision first: a wrong "new company" is worse than none.
 *  - Only the portfolio grid: the run of look-alike sibling cards with the most company cards in it (and its twins,
 *    such as the same grid under a "Current" and a "Realized" tab). Never the header, menu, footer, a cookie panel
 *    or a form, and never a card whose only link is a login, a portal, careers, news, the team, a file share or one
 *    of the firm's own other subdomains.
 *  - A card's name is its own: the data a JS grid keeps on the card (a data- attribute holding JSON), its heading, a
 *    title, its logo's alt text, its link's words; an internal company page's address next; the website's host only
 *    as a last resort, and dropped when most cards on the page have real names.
 *  - A card's status ("Current", "Realized", "Exited", "Former", "Prior"), when it, its data, or the tab or section
 *    it sits under says so. A realized company is never news.
 *  - A deal date and platform or add-on only from a short label on the card ("Platform", "Add-on to Acme Polymers",
 *    "Acquired Dec 2026"). Nothing guessed.
 *  - A page that lists too few companies, or mostly links that are no company, is no read at all (ok: false, why).
 *  - A grid drawn by script from JSON in the page (a JSON script tag, __NEXT_DATA__) is read from that JSON.
 *  - Names are settled over the whole page, not card by card (settle, Dec 25, 2026): a sale note, a funding round, a
 *    page's label or what a firm does never names a company, and a page's own words come off a name
 *    (lib/companyNet.ts). RN_PORTFOLIO_READER=old reads as before that day.
 */
import { fetchHomepage, fetchPageAt, fetchRobotsTxt, registrable, robotsAllowsPath, testAllowance, type FetchOpts, type Page } from "../about/fetch";
import { cleanText } from "../about/extract";
import { byId, descendants, elKids, ownTextOf, parseHtml, textOf, tokensOf, type El } from "./dom";
import { firmNameFromHost, foldFirm, type PortfolioItem } from "./types";
import { statedCoInvestors, statedStake } from "./graph";
import { noScraps, oldPortfolioReader, readsAsLine, scrapKind, siteHolds, siteSays, withoutPageWords, type ScrapKind } from "../companyNet";
import { parseOwn } from "../ownKeys";

/** A portfolio page can be long (a grid of logos): read up to this much of it. */
export const PORTFOLIO_MAX_BYTES = 2 * 1024 * 1024;
/** Pages read per firm besides the homepage (a guess that is not there costs a small request each). */
export const PAGE_CAP = 4;
/** The usual addresses, in order. */
export const PORTFOLIO_GUESSES = ["/portfolio", "/companies", "/investments", "/our-companies"];
/** At most this many companies are kept from one page. */
export const ITEMS_MAX = 400;
/** Fewer companies than this on a page: no read (a menu or a footer, not a portfolio). */
export const ITEMS_MIN = 3;

const PORTFOLIO_WORDS = /\b(?:portfolio|our[- ]companies|companies|investments|partnerships)\b/i;
const NOT_A_PAGE = /\.(?:pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|pptx?|mp4|mp3|mov|xml|json|rss|ics|css|js)$/i;
/** Links that are never a portfolio company: social, maps, app stores, the site builder's own. */
const NOT_A_COMPANY = new Set([
  "linkedin.com", "twitter.com", "x.com", "facebook.com", "instagram.com", "youtube.com", "youtu.be", "tiktok.com", "medium.com", "github.com",
  "google.com", "goo.gl", "apple.com", "microsoft.com", "crunchbase.com", "pitchbook.com", "bloomberg.com", "wsj.com", "reuters.com", "prnewswire.com",
  "businesswire.com", "globenewswire.com", "squarespace.com", "wix.com", "wordpress.com", "wordpress.org", "webflow.io", "webflow.com", "hubspot.com",
  "vimeo.com", "calendly.com", "mailchimp.com", "gstatic.com", "googleapis.com", "cloudflare.com", "w3.org", "schema.org", "bit.ly", "tinyurl.com",
  // File shares, sign-ins and office suites.
  "sharepoint.com", "office.com", "office365.com", "microsoftonline.com", "live.com", "outlook.com", "dropbox.com", "box.com", "docsend.com",
  "okta.com", "onelogin.com", "auth0.com",
  // Job boards and applicant systems.
  "greenhouse.io", "lever.co", "myworkdayjobs.com", "workday.com", "bamboohr.com", "paylocity.com", "adp.com", "icims.com", "jobvite.com",
  "smartrecruiters.com", "ultipro.com", "ukg.com", "indeed.com", "glassdoor.com", "ziprecruiter.com", "applytojob.com", "recruitee.com", "workable.com",
  "breezy.hr", "paycomonline.net", "paycor.com",
  // Fund administrators and investor portals.
  "dealcloud.com", "intralinks.com", "sscinc.com", "ssctech.com", "efrontcloud.com", "junipersquare.com", "carta.com", "allvuesystems.com", "altvia.com",
  "alterdomus.com", "citco.com", "backstopsolutions.com", "chronograph.pe", "cobaltlp.com", "gen2fund.com", "dynamosoftware.com", "investorflow.com",
  "fundpanel.io", "anduin.app", "navconsulting.net", "intapp.com", "aztecgroup.co.uk", "apexgroup.com", "standishmanagement.com", "ultimusfundsolutions.com",
]);
/** A subdomain that is a door, not a company ("investors.", "login.", "careers."). */
const DOOR_SUB = /(?:^|[.-])(?:portal|login|signin|sso|auth|investors?|ir|lp|lps|careers?|jobs|apply|hr|mail|webmail|secure|vpn|remote|clients?|extranet|dataroom|files?|share)(?:[.-]|$)/i;
/** A path that is a door or the firm's own news, people or legal pages: never a company. */
const DOOR_PATH = /\/(?:log-?in|sign-?in|portal|careers?|jobs|join-us|openings|investor-?(?:portal|login|relations)|lp-?portal|contact(?:-us)?|news|newsroom|press(?:-releases?)?|insights|blog|articles?|events?|team|our-team|people|professionals|leadership|bios?|about(?:-us)?|privacy(?:-policy)?|terms|legal|cookies?|disclosures?|accessibility|sitemap|wp-admin|wp-login|feed|tag|category|author)(?:\/|$)/i;
/** Link words that name no company ("Visit website", "Learn more"): the name comes from elsewhere then. */
const NO_NAME = /^(?:(?:visit|view|go to|open|see|explore|read|learn|discover)(?:\s+(?:the\s+)?(?:company'?s?\s+|our\s+|full\s+)?(?:web\s?site|site|page|profile|details|more|case study|story|company|portfolio|bio))?|(?:company\s+)?web\s?site|learn more|read more|more(?: info)?|info|details|link|here|click here|image|logo|photo|\W*)$/i;
/** Words that are no company: the menu's, the footer's, a door's, a status's. */
const JUNK_NAME = /^(?:investors?|investor (?:login|portal|relations|center)|lps?|lp (?:login|portal)|limited partners?|employees?|employee (?:login|portal)|careers?|jobs|join (?:us|our team)|view (?:openings|jobs|positions|careers)|(?:current )?openings|open (?:positions|roles)|log ?in|sign ?in|portal|client (?:login|portal)|contact(?: us)?|news(?:room)?|press(?: releases?)?|insights|blog|team|our team|people|about(?: us)?|home|menu|search|subscribe|newsletter|privacy(?: policy)?|terms(?: of use| and conditions)?|cookies?(?: policy| settings)?|accessibility|sitemap|back|next|previous|prev|load more|show more|view all|all|filter|reset|close|sectors?|industries|portfolio|companies|investments|current|active|realized|realised|exited|former|prior|all investments|current (?:portfolio|investments)|prior investments|realized investments|past investments)$/i;
const DOOR_NAME = /\b(?:log ?in|sign ?in|portal|sharepoint|extranet|data ?room)\b/i;
/** A card about a person, not a company. */
const PERSON_WORDS = /^(?:managing (?:partner|director)|(?:senior |operating )?partner|principal|(?:senior )?associate|vice president|(?:senior )?analyst|founder|co-founder|chief \w+ officer|ceo|cfo|coo|cto|director|operating advisor)\b/i;

const STATUS_REALIZED = /\b(?:realized|realised|exited|exits?|former|prior|past|divested|sold)\b/i;
const STATUS_CURRENT = /\b(?:current|active|present)\b/i;

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12" };

/** "Acquired Dec 12, 2026", "Investment date: 2026-12-12", "Acquired December 2026" -> a day (a month alone: its first). Only after one of those words. */
export function statedDate(text: string): string | undefined {
  const m = /\b(?:acquired|acquisition(?: date)?|investment(?: date)?|invested|partnered|date)\s*:?\s*(?:in\s+|on\s+)?([^|•·]{4,30})/i.exec(text);
  if (!m) return undefined;
  return dayOf(m[1].trim());
}
/** "2026-12-12", "Dec 12, 2026", "December 2026" -> a day; a year alone is no day. */
function dayOf(t: string): string | undefined {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const md = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(t);
  const mdMon = md ? MONTHS[md[1].slice(0, 3).toLowerCase()] : undefined;
  if (md && mdMon) return `${md[3]}-${mdMon}-${md[2].padStart(2, "0")}`;
  const my = /^([A-Za-z]{3,9})\.?\s+(\d{4})/.exec(t);
  if (my && MONTHS[my[1].slice(0, 3).toLowerCase()]) return `${my[2]}-${MONTHS[my[1].slice(0, 3).toLowerCase()]}-01`;
  return undefined;
}

/** "Platform", "Platform investment" -> platform; "Add-on", "Add-on to Acme Polymers" -> add-on (and the platform's name). Only when stated. */
export function statedDeal(text: string): Pick<PortfolioItem, "deal" | "addOnTo"> {
  const add = /\badd[- ]?on(?:\s+(?:acquisition|investment))?\b(?:\s*(?:to|for|of)\s*:?\s*([A-Z][\w&.' -]{1,60}?(?:,\s*(?:Inc|LLC|L\.?P|Ltd|Co|Corp)\.?)?))?(?=$|[.,;|•·(]|\s{2}|\s+(?:acquired|investment|date|platform)\b)/i.exec(text);
  if (add) {
    const to = add[1]?.trim();
    return { deal: "add-on", ...(to ? { addOnTo: to } : {}) };
  }
  if (/\bplatform(?:\s+(?:investment|company|acquisition))?\b/i.test(text)) return { deal: "platform" };
  return {};
}
/** A card's short label that states the deal ("Platform · Acquired ...", "Deal type: Add-on to ..."); a description never does. */
function labelDeal(label: string): Pick<PortfolioItem, "deal" | "addOnTo"> {
  const t = label.replace(/^(?:deal(?:\s+type)?|type|investment(?:\s+type)?)\s*:\s*/i, "");
  return /^(?:platform|add[- ]?on)\b/i.test(t) ? statedDeal(t) : {};
}
/** "Realized", "Status: Exited", "Current portfolio" -> the status; anything longer or vaguer -> nothing. */
function statusOf(t: string | undefined): PortfolioItem["status"] {
  const s = (t ?? "").replace(/^status\s*:\s*/i, "").trim();
  if (!s || s.length > 40) return undefined;
  if (/^all\b/i.test(s)) return undefined;
  if (STATUS_REALIZED.test(s)) return "realized";
  if (STATUS_CURRENT.test(s)) return "current";
  return undefined;
}

const hostOfUrl = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, "");
const labelOf = (site: string) => site.split(".")[0] ?? site;
const GENERIC_TAIL = ["privateequity", "capital", "partners", "partner", "equity", "group", "holdings", "investments", "invest", "management", "mgmt", "ventures", "advisors", "fund", "funds", "cap", "llc", "pe", "vc", "co"];
/** The firm's own word in its domain: "northfieldcap.com" -> "northfield", "harborpinepartners.com" -> "harborpine". */
export function firmCore(site: string): string {
  let l = labelOf(site).replace(/-/g, "");
  for (let again = true; again; ) {
    again = false;
    for (const t of GENERIC_TAIL) {
      if (l.endsWith(t) && l.length - t.length >= 4) {
        l = l.slice(0, -t.length);
        again = true;
      }
    }
  }
  return l;
}
/** The firm's own sites: the ones given, and a sister site whose name carries the firm's own ("northfieldprivateequity.com"). */
function ownCheck(firmSites: readonly string[]) {
  const sites = new Set(firmSites.filter(Boolean));
  const cores = [...sites].map(firmCore).filter((c) => c.length >= 4);
  return (site: string) => sites.has(site) || cores.some((c) => labelOf(site).replace(/-/g, "").includes(c));
}

/** A name and a website agree: a word of the name in the host, or the name's initials. "CII Technologies" and te.com don't. */
export function siteAgrees(name: string, site: string): boolean {
  const host = labelOf(site).replace(/-/g, "");
  const words = foldFirm(name).split(" ").filter((w) => w.length >= 2 && !/^(?:the|inc|llc|ltd|co|corp|company|group|holdings|and|of)$/.test(w));
  if (!words.length) return false;
  if (words.some((w) => w.length >= 3 && host.includes(w.slice(0, Math.min(w.length, 5))))) return true;
  if (host.length >= 3 && foldFirm(name).replace(/ /g, "").startsWith(host)) return true;
  const initials = words.map((w) => w[0]).join("");
  return initials.length >= 2 && host.startsWith(initials);
}

/* ---------- the page as a tree ---------- */

const SKIP_TAGS = new Set(["header", "nav", "footer", "aside", "form", "script", "style", "noscript", "template", "svg", "select", "dialog", "iframe"]);
const SKIP_ROLES = /^(?:navigation|banner|contentinfo|dialog|alertdialog|menu|menubar|search|complementary)$/i;
const SKIP_TOKEN = /(?:^|[-_])(?:nav|navbar|navigation|menu|menus|megamenu|mega-menu|header|footer|breadcrumbs?|sidebar|offcanvas|off-canvas|social|share|sharing|skip-link)(?:[-_]|$)/;
const SKIP_PART = /cookie|consent|gdpr|newsletter|popup|modal|subscribe/;
/** A region that is never the portfolio: the site's chrome, a cookie panel, a form. */
function skipRegion(e: El): boolean {
  if (SKIP_TAGS.has(e.tag)) return true;
  if (e.tag === "body" || e.tag === "html" || e.tag === "main") return false;
  if (SKIP_ROLES.test(e.attrs.role ?? "")) return true;
  if (e.attrs["aria-hidden"] === "true" && !descendants(e).some((x) => x.tag === "a" || x.tag === "img")) return true;
  return tokensOf(e).some((t) => SKIP_TOKEN.test(t) || SKIP_PART.test(t));
}

/** A card's look: its tag and its class words, the ones that number one element or say its state left out. */
const lookOf = (e: El) => new Set((e.attrs.class ?? "").toLowerCase().split(/\s+/).filter((t) => t && !/\d/.test(t) && !/(?:^|-)(?:hidden|active|show|shown|visible|selected|current|first|last|odd|even|status|is|has|animated|loaded|lazy)(?:-|$)/.test(t)));
function alike(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 1;
  let both = 0;
  for (const t of a) if (b.has(t)) both++;
  return both / (a.size + b.size - both);
}

interface Card {
  name: string;
  /** The name as the page's JSON has it. */
  said?: string;
  /** Where its name came from: the card's own words, an internal company page's address, or the website's host. */
  from: "card" | "slug" | "host";
  site?: string;
  /** An internal company page. */
  page?: string;
  status?: PortfolioItem["status"];
  acquired?: string;
  deal?: PortfolioItem["deal"];
  addOnTo?: string;
  coInvestors?: string[];
  stake?: PortfolioItem["stake"];
}
/** What a card holds to be named by: its texts where they stand, the website its link goes to, its own page and its logos. */
interface Parts {
  el: El;
  data: Record<string, unknown> | null;
  heading?: El;
  titled?: El;
  anchors: El[];
  imgs: El[];
  text: string;
  /** Its short labels, 60 characters or fewer. */
  labels: string[];
  site?: string;
  detail?: URL;
}
type CardRead = { card: Card; parts: Parts } | { junk: string } | null;
/** A card, and what it can be named by (none for one read from the page's own JSON). */
interface Read {
  card: Card;
  parts?: Parts;
}

/** JSON a script grid keeps on its card (data-fields='{"title":...}'). */
function cardData(e: El): Record<string, unknown> | null {
  for (const x of [e, ...descendants(e).slice(0, 40)]) {
    for (const [k, v] of Object.entries(x.attrs)) {
      if (!k.startsWith("data-") || v.length < 10 || v.length > 20_000 || !/^\s*\{/.test(v)) continue;
      try {
        const j = parseOwn(v) as unknown;
        if (j && typeof j === "object" && !Array.isArray(j) && nameIn(j as Record<string, unknown>)) return j as Record<string, unknown>;
      } catch {
        /* not JSON */
      }
    }
  }
  return null;
}
const str = (v: unknown) => (typeof v === "string" ? cleanText(v) : "");
const nameIn = (o: Record<string, unknown>) => str(o.title ?? o.name ?? o.company_name ?? o.companyName ?? o.company ?? o.post_title);
const urlIn = (o: Record<string, unknown>) => str(o.url ?? o.website ?? o.site ?? o.link ?? o.company_url ?? o.companyUrl ?? o.website_url ?? o.href);

/** A name worth keeping: not a menu word, a door, a file name, a status, a date or a sentence. `logoToo`: "logo" may be a word of it. */
function goodName(raw: string | undefined, logoToo = false): string {
  const said = cleanText(raw ?? "");
  const t = (logoToo ? said : said.replace(/\s*\blogo\b\s*/gi, " ")).replace(/\s+/g, " ").trim();
  if (!t || t.length > 80 || t.split(" ").length > 9) return "";
  if (NO_NAME.test(t) || JUNK_NAME.test(t) || DOOR_NAME.test(t) || statusOf(t)) return "";
  if (/\.(?:png|jpe?g|gif|svg|webp)$/i.test(t) || /^[\d\s\W_]+$/.test(t) || /^(?:img|image|dsc|screenshot)[\s_-]?\d/i.test(t)) return "";
  if (!/[a-z]/i.test(t) || foldFirm(t).length < 2) return "";
  return t;
}
/** A logo's alt text without the firm's own name ("Northfield Capital | Acme Polymers" -> "Acme Polymers"). */
function altName(alt: string, firmCores: readonly string[]): string {
  const parts = alt.split(/\s+[|\u2013\u2014-]\s+|\s*\|\s*|\s*:\s+/).map((p) => p.trim()).filter(Boolean);
  const keep = parts.filter((p) => !firmCores.some((c) => foldFirm(p).replace(/ /g, "").includes(c)));
  return keep.length === 1 ? goodName(keep[0]) : parts.length === 1 ? goodName(parts[0]) : "";
}
/** An address's words as typed. One written wrong ("%E0%A4%A") stays as it is: it never stops the page being read. */
const decoded = (t: string): string => {
  try {
    return decodeURIComponent(t);
  } catch {
    return t;
  }
};
/** The last part of a page's address: "/companies/alder-pump/" -> "alder-pump". */
const lastPart = (u: URL): string => decoded(u.pathname.replace(/\/+$/, "").split("/").pop() ?? "");
const slugName = (slug: string) => slug.split(/[-_]+/).filter(Boolean).map((w) => (w.length <= 3 && /^[a-z]+$/.test(w) && !/[aeiou]/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(" ");

interface Ctx {
  page: URL;
  isOwn: (site: string) => boolean;
  firmSites: readonly string[];
  firmCores: string[];
  root: El;
  /** The investor graph (RN_INVESTOR_GRAPH=1): co-investors a card names are read too. */
  graph?: boolean;
}

/** One card: its company, or why it is no company (a door, news, a person), or nothing at all. */
function readCard(e: El, cx: Ctx): CardRead {
  const data = cardData(e);
  const all = descendants(e, (x) => x.tag === "script" || x.tag === "style");
  let site: string | undefined;
  let detail: URL | undefined;
  let doors = 0;
  let others = 0;
  const anchors = [...(e.tag === "a" ? [e] : []), ...all.filter((x) => x.tag === "a")];
  const consider = (href: string) => {
    if (!href || /^(?:mailto|tel|javascript|data|#)/i.test(href.trim())) return;
    let u: URL;
    try {
      u = new URL(href, cx.page);
    } catch {
      return;
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") return;
    const host = hostOfUrl(u);
    const reg = registrable(host);
    if (NOT_A_PAGE.test(u.pathname)) return;
    if (cx.isOwn(reg)) {
      // The firm's other subdomains (careers., investors.) are doors; its own news, team and legal pages are no company.
      if (host !== reg) return void doors++;
      if (DOOR_PATH.test(u.pathname)) return void doors++;
      const p = u.pathname.replace(/\/+$/, "");
      if (!p || p === cx.page.pathname.replace(/\/+$/, "")) return void others++;
      detail ??= u;
      return;
    }
    if (NOT_A_COMPANY.has(reg) || DOOR_SUB.test(host.slice(0, Math.max(0, host.length - reg.length))) || DOOR_PATH.test(u.pathname)) return void doors++;
    site ??= reg;
  };
  if (data) consider(urlIn(data));
  for (const a of anchors) consider(a.attrs.href ?? "");

  const imgs = [...(e.tag === "img" ? [e] : []), ...all.filter((x) => x.tag === "img")];
  // Short labels: an element's own words, 60 characters or fewer ("Platform · Acquired Dec 2026", "Realized").
  const labels = [e, ...all].map(ownTextOf).filter((t) => t && t.length <= 60);
  const heading = all.find((x) => /^h[1-6]$/.test(x.tag) && goodName(textOf(x, 200)));
  const titled = all.find((x) => tokensOf(x).some((t) => /(?:^|[-_])(?:title|name|heading|company)(?:[-_]|$)/.test(t)) && goodName(textOf(x, 200)));
  const linkName = anchors.map((a) => goodName(a.attrs.title) || goodName(a.attrs["aria-label"]) || goodName(textOf(a, 200))).find(Boolean);
  const imgName = imgs.map((i) => altName(i.attrs.alt ?? "", cx.firmCores) || altName(i.attrs.title ?? "", cx.firmCores)).find(Boolean);
  const text = textOf(e, 600);

  const named =
    (data && goodName(nameIn(data))) ||
    goodName(e.attrs["data-title"] ?? e.attrs["data-name"] ?? e.attrs["data-company"]) ||
    (heading && goodName(textOf(heading, 200))) ||
    (titled && goodName(textOf(titled, 200))) ||
    linkName ||
    imgName ||
    // A plain card whose whole text is the name (a list of names, each with its link or logo).
    (text.length <= 50 && (site || detail || imgs.length) ? goodName(text) : "");

  if (labels.some((l) => PERSON_WORDS.test(l))) return { junk: "a person" };
  if (!named && !site && !detail) return doors ? { junk: "a door" } : null;
  if (named && (JUNK_NAME.test(named) || DOOR_NAME.test(named))) return { junk: "a menu word" };
  // A card that only opens a door (a login, careers, the news) and names no company is no company.
  if (doors && !site && !detail && !data) return { junk: "a door" };
  // Evidence it is a company card: its website, its page on the firm's site, the grid's own data, or its logo.
  if (!site && !detail && !data && !imgs.length) return null;

  let name = named;
  let from: Card["from"] = "card";
  if (!name && detail) {
    name = goodName(slugName(lastPart(detail)));
    from = "slug";
  }
  if (!name && data?.["slug"]) {
    name = goodName(slugName(str(data.slug)));
    from = "slug";
  }
  if (!name && site) {
    name = firmNameFromHost(site);
    from = "host";
  }
  if (!name || foldFirm(name).length < 2) return null;
  // A website that is plainly another company's (the buyer's, after an exit): kept off, so the company is matched by name.
  const siteKept = site && (from === "host" || siteAgrees(name, site)) ? site : undefined;

  const stated =
    statusOf(str(data?.status)) ??
    statusOf(e.attrs["data-status"]) ??
    labels.map((l) => statusOf(l)).find(Boolean) ??
    contextStatus(e, cx.root);
  const dataDay = data ? dayOf(str(data.investment_date ?? data.investmentDate ?? data.acquired ?? data.date)) : undefined;
  const acquired = labels.map(statedDate).find(Boolean) ?? dataDay;
  const deal = labels.map((l) => labelDeal(l.replace(name, " ").trim())).find((d) => d.deal) ?? {};
  // The investor graph only: a co-investor the card names in so many words ("Co-invested with Harbor Pine Partners").
  const coInvestors = cx.graph ? [...new Set([e, ...all].map(ownTextOf).filter((t) => t && t.length <= 240).flatMap(statedCoInvestors))].filter((n) => foldFirm(n) !== foldFirm(name)) : [];
  // The investor graph only: a buyout or a minority stake, when the card's own short text says which.
  const stake = cx.graph ? [e, ...all].map(ownTextOf).filter((t) => t && t.length <= 240).map(statedStake).find(Boolean) : undefined;
  return {
    card: {
      name,
      from,
      ...(siteKept ? { site: siteKept } : {}),
      ...(detail ? { page: detail.href } : {}),
      ...(stated ? { status: stated } : {}),
      ...(acquired ? { acquired } : {}),
      ...deal,
      ...(coInvestors.length ? { coInvestors } : {}),
      ...(stake ? { stake } : {}),
    },
    parts: { el: e, data, heading, titled, anchors, imgs, text, labels, site, detail },
  };
}

/** The status the card's tab or section states ("Current Portfolio", "Prior Investments", id="realized"). */
function contextStatus(e: El, root: El): PortfolioItem["status"] {
  let depth = 0;
  for (let x: El | null = e.parent; x && x.tag !== "body" && x.tag !== "#root" && depth < 12; x = x.parent, depth++) {
    if (x.attrs.role === "tabpanel") {
      // The tab names the status ("Current Portfolio", "Prior Investments"), or none ("All Investments"): either way, the answer.
      const tab = byId(root, x.attrs["aria-labelledby"] ?? "");
      return statusOf(tab ? textOf(tab, 80) : x.attrs["aria-label"]);
    }
    const s = statusOf(x.attrs["data-status"]) ?? statusOf(tokensOf(x).find((t) => /^(?:current|active|realized|realised|exited|former|prior|past)(?:[-_](?:portfolio|investments|companies))?$/.test(t))?.replace(/[-_]/g, " "));
    if (s) return s;
    // A heading just before the grid's section: "Realized investments".
    if (depth < 4 && x.parent) {
      const sibs = elKids(x.parent);
      const at = sibs.indexOf(x);
      for (let k = at - 1; k >= 0 && k >= at - 3; k--) {
        const h = /^h[1-6]$/.test(sibs[k].tag) ? sibs[k] : descendants(sibs[k]).find((y) => /^h[1-6]$/.test(y.tag));
        const t = textOf(sibs[k], 80);
        if (t.length > 40) break;
        const hs = h ? statusOf(textOf(h, 80)) : undefined;
        if (hs) return hs;
      }
    }
  }
  return undefined;
}

interface Group {
  parent: El;
  look: Set<string>;
  tag: string;
  cards: El[];
}

/** Every run of three or more look-alike sibling elements outside the site's chrome. */
function groupsOf(root: El): Group[] {
  const out: Group[] = [];
  const todo: El[] = [root];
  while (todo.length) {
    const p = todo.pop()!;
    const kids = elKids(p).filter((k) => !skipRegion(k));
    const runs: Group[] = [];
    for (const k of kids) {
      if (/^(?:br|hr|script|style|link|meta)$/.test(k.tag)) continue;
      const look = lookOf(k);
      const g = runs.find((r) => r.tag === k.tag && alike(r.look, look) >= 0.5);
      if (g) g.cards.push(k);
      else runs.push({ parent: p, look, tag: k.tag, cards: [k] });
    }
    for (const r of runs) if (r.cards.length >= ITEMS_MIN) out.push(r);
    for (const k of kids) todo.push(k);
  }
  return out;
}

export interface PortfolioPage {
  ok: boolean;
  why?: string;
  items: PortfolioItem[];
  /** How the page read (counts only): cards in the grid, cards that were no company, and where names came from. */
  stats: { cards: number; junk: number; named: number; fromSlug: number; fromHost: number; dropped: number; status: number; source: "grid" | "json" | "none" };
  /**
   * How its names were settled, each card named otherwise than before, and the companies the reader before this one takes
   * from the same page (none of the three with RN_PORTFOLIO_READER=old).
   */
  names?: NamesRead;
  changed?: NameChange[];
  before?: PortfolioItem[];
}
/** How a page's names came out: counts only, for the run's one log line (lib/investors/run.ts). */
export interface NamesRead {
  /** Companies taken. */
  taken: number;
  /** Cards whose own words named no company, by what the words were. */
  left: Record<ScrapKind, number>;
  /** Names with the page's words taken off. */
  cut: number;
  /** Cards named by their page's address, by their logo, and by words only their website or logo backs. */
  byPage: number;
  byLogo: number;
  bySite: number;
  /** Cards nothing names: left out. */
  none: number;
}
export const noNames = (): NamesRead => ({ taken: 0, left: noScraps(), cut: 0, byPage: 0, byLogo: 0, bySite: 0, none: 0 });
/** A card's words as they were taken for a name before, and its name now. Null: they name nobody, and what they are. */
export interface NameChange {
  was: string;
  now: string | null;
  kind?: ScrapKind;
}

const toItem = (c: Card): PortfolioItem => ({
  name: c.name,
  ...(c.site ? { site: c.site } : {}),
  ...(c.acquired ? { acquired: c.acquired } : {}),
  ...(c.deal ? { deal: c.deal } : {}),
  ...(c.addOnTo ? { addOnTo: c.addOnTo } : {}),
  ...(c.status ? { status: c.status } : {}),
  ...(c.coInvestors?.length ? { coInvestors: c.coInvestors } : {}),
  ...(c.stake ? { stake: c.stake } : {}),
});

/* ---------- names, settled over the whole page (Dec 25, 2026) ---------- */

/** One of a card's texts, by where it stands on the card: a heading, a link's words, a logo's text. */
interface Cand {
  src: string;
  text: string;
}
const wordsOf = (t: string): string[] => foldFirm(t).split(" ").filter(Boolean);
/** Words every page uses around its companies. */
const PAGE_WORD = /^(?:view|visit|see|description|company|page|details|profile|website|site|investors?|image|picture|photo|thumbnail|thumb|logo|hover|acquired|acq|by|seed|series|stage|round|status|active|exited|current|former|founded)$/;
/** The page words that belong to a link or a picture: what is left beside them is what the link or the picture shows. */
const LINK_WORD = /^(?:view|visit|see|company|page|details|profile|website|site|image|picture|photo|thumbnail|thumb|logo)$/;
/** One word alone that is a label and hardly ever part of a name. */
const LONE_LABEL = /^(?:description|hover|website|thumbnail|thumb|image|picture|photo|view|visit)$/;
/** Words a logo's file carries beside the company's: dropped from its start, and from its end. */
const FILE_HEAD = /^(?:logo|logos|img|image|images|photo|picture|pic|icon|cropped|thumb|thumbnail|untitled|asset|assets|download|file|portfolio|company|the)$/;
const FILE_TAIL = /^(?:logo\w*|wordmark|img|image|images|photo|picture|pic|icon|thumb|thumbnail|white|black|dark|light|colou?r\w*|grey|gray|blue|green|red|rgb|cmyk|transparent|final|copy|new|old|web|website|small|large|big|horizontal|vertical|stacked|primary|secondary|scaled|cropped|default|placeholder|hover|sm|md|lg|xl|x|v?\d+x?|\d+x\d+|e\d+)$/;
/** What a logo's file says ("alder-pump-logo-white@2x.png" -> "alder pump"), or "" when it says nothing ("logo.svg", an id). */
function fileSays(img: El): string {
  const src = [img.attrs.src, img.attrs["data-src"], img.attrs["data-lazy-src"], img.attrs["data-original"]].find((x) => x && !/^\s*data:/i.test(x)) ?? "";
  const file = decoded(src.split(/[?#]/)[0].split("/").pop() ?? "").replace(/\.[a-z0-9]{2,5}$/i, "");
  let w = file.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  // An id the site gave the file ("5e7a1c2b3d4e", a hash): letters and digits mixed, 8 long or more.
  w = w.filter((x) => !(x.length >= 8 && /\d/.test(x) && /[a-z]/.test(x)));
  const at = w.findIndex((x, i) => i > 0 && /^logo/.test(x) && !FILE_HEAD.test(w[i - 1]));
  if (at > 0) w = w.slice(0, at);
  while (w.length && FILE_HEAD.test(w[0])) w.shift();
  while (w.length && FILE_TAIL.test(w[w.length - 1])) w.pop();
  return w.some((x) => /[a-z]{3}/.test(x) || /^(?=.*[a-z])(?=.*\d)/.test(x)) ? w.join(" ") : "";
}

/** The card's other words for who it is: its website, its own page's address and its logos' files. */
interface Backing {
  /** The website's name and the logos' files: what the page's title did not make. */
  hard: string[];
  all: string[];
  files: string[];
}
const spaced = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function backingOf(p: Parts, common: ReadonlySet<string>): Backing {
  const files = [...new Set(p.imgs.map(fileSays).filter((f) => f && !common.has(f)))];
  const hard = [...(p.site ? [spaced(labelOf(p.site))] : []), ...files].filter(Boolean);
  const page = p.detail ? spaced(lastPart(p.detail)) : "";
  return { hard, all: page ? [...hard, page] : hard, files };
}
/** The words of a text one of these holds too: whole, or run together ("alderpump" holds "alder"). */
const shared = (t: string, by: readonly string[]): string[] => wordsOf(t).filter((w) => w.length >= 2 && by.some((x) => x.split(" ").includes(w) || (w.length >= 3 && x.replace(/ /g, "").includes(w))));
/**
 * The card's other words back a text. A line needs half its words in the website or the logo's file: "Payroll for seasonal
 * crews" at harvestpayroll.com has one of three, and stays a line. The page's address is made from its title, so it never
 * backs a line.
 */
function backed(t: string, b: Backing): boolean {
  if (!readsAsLine(t)) return shared(t, b.all).some((w) => w.length >= 3 && !PAGE_WORD.test(w)) || b.all.some((x) => x.length >= 3 && wordsOf(t).join("") === x.replace(/ /g, ""));
  const own = (w: string) => w.length >= 3 && !/^(?:and|the|for|with|from|that|your|our)$/.test(w);
  const words = wordsOf(t).filter(own);
  return words.length > 0 && shared(t, b.hard).filter(own).length * 2 >= words.length;
}
/** One element's words, never several run together ("Alder Pump Healthcare IT"): its shortest piece that holds every word the card's other words hold too. */
function onePiece(e: El, b: Backing): string {
  const whole = textOf(e, 200);
  const need = [...new Set(shared(whole, b.all))];
  if (!need.length) return whole;
  let best = whole;
  for (const x of [e, ...descendants(e).slice(0, 200)])
    for (const t of [ownTextOf(x), textOf(x, 200)]) {
      if (!t || t.length >= best.length) continue;
      const w = new Set(wordsOf(t));
      if (need.every((n) => w.has(n))) best = t;
    }
  return best;
}
/** Every text the card could be named by, in the order the reader has always asked them. */
function candsOf(p: Parts, b: Backing, cx: Ctx): Cand[] {
  const out: Cand[] = [];
  const put = (src: string, text: string | undefined) => void (text && goodName(text) && out.push({ src, text }));
  if (p.data) put("data", nameIn(p.data));
  put("data-title", p.el.attrs["data-title"] ?? p.el.attrs["data-name"] ?? p.el.attrs["data-company"]);
  if (p.heading) put("heading", onePiece(p.heading, b));
  if (p.titled) put("titled", onePiece(p.titled, b));
  for (const a of p.anchors.slice(0, 40)) {
    put("link title", a.attrs.title);
    put("link label", a.attrs["aria-label"]);
    put("link", onePiece(a, b));
  }
  for (const i of p.imgs) {
    // "Logo of Alder Pump with blue text": the picture described, for someone who can't see it.
    put("logo", altName((i.attrs.alt ?? "").replace(/^logo\s+of\s+(.+?)(?:\s+(?:with|in|on)\s+.*)?$/i, "$1"), cx.firmCores));
    put("logo", altName(i.attrs.title ?? "", cx.firmCores));
  }
  if (p.text.length <= 50 && (p.site || p.detail || p.imgs.length)) put("text", p.text);
  return out;
}

/** A year reads as one word, and so does a round's letter: "Series A 1998" and "Series B 2004" start with the same label. */
const token = (w: string) => (/^(?:19|20)\d\d$/.test(w) ? "#" : /^[a-h]$/.test(w) ? "@" : w);
interface Labels {
  head: string[];
  tail: string[];
}
/** The page's own words: two to five words, half of them page words, that start or end three or more cards' texts. One word alone, on half of them. */
function labelsOf(texts: readonly string[]): Labels {
  const find = (end: boolean) => {
    const n = new Map<string, number>();
    for (const t of texts) {
      const w = wordsOf(t).map(token);
      for (let k = 1; k <= Math.min(5, w.length); k++) {
        const run = (end ? w.slice(-k) : w.slice(0, k)).join(" ");
        n.set(run, (n.get(run) ?? 0) + 1);
      }
    }
    const label = (run: string, c: number) => {
      const w = run.split(" ");
      if (c < ITEMS_MIN) return false;
      return w.length === 1 ? LONE_LABEL.test(run) && c >= texts.length / 2 : w.filter((x) => PAGE_WORD.test(x)).length * 2 >= w.length;
    };
    return [...n].filter(([run, c]) => label(run, c)).map(([run]) => run).sort((a, b) => b.length - a.length);
  };
  return { head: find(false), tail: find(true) };
}
/** A text without the page's label at its start and at its end. `link`: every word cut belongs to a link or a picture. */
function withoutLabels(t: string, l: Labels, b: Backing): { text: string; cut: string | null; link: boolean } {
  let words = t.split(/\s+/);
  const gone: string[] = [];
  for (const [runs, end] of [[l.head, false], [l.tail, true]] as const) {
    for (const run of runs) {
      const k = run.split(" ").length;
      const w = words.filter((x) => wordsOf(x).length);
      if (w.length < k) continue;
      const got = end ? w.slice(-k) : w.slice(0, k);
      if (got.map((x) => token(wordsOf(x).join(""))).join(" ") !== run) continue;
      // Words its website or its logo holds too are its name's: "View Street Bakery" at viewstreet.com.
      if (shared(got.join(" "), b.hard).length >= k) continue;
      words = end ? w.slice(0, -k) : w.slice(k);
      gone.push(run);
      break;
    }
  }
  const cut = gone.join(" ");
  return { text: words.join(" ").trim(), cut: cut || null, link: !!cut && cut.split(" ").every((x) => LINK_WORD.test(x)) };
}
/** What a label that was cut off says of the card. */
const labelKind = (cut: string): ScrapKind => (/\bacq/.test(cut) ? "sale" : /\b(?:seed|series)\b/.test(cut) ? "round" : "label");
const SOLD = /\bacq(?:uired|\.)\s+by\b[:\s]+(\S.*)$/i;
/** "cv-204", "1187": a number names nobody. */
const NUMBER_ONLY = /^(?:[a-z]{1,9}[\s-]+)?\d+$/i;

/**
 * Who each card is, told from the whole page (Dec 25, 2026). A card's texts are asked in the order they always were, each
 * without the page's own words, and one that is a sale note, a round, a label, a ticker or a line saying what the firm
 * does is passed over. Then the card's other words are asked: its page's address, its logo's file, its website. A card
 * nothing names is left out. `n` counts; `changed` lists each card whose words were a name before and are not, or not whole.
 */
function settle(reads: readonly Read[], cx: Ctx, n: NamesRead, changed: NameChange[]): Card[] {
  // A picture, or a page's address, that three different cards share says nothing about any of them.
  const shares = (of: (p: Parts) => string[], by: (p: Parts) => string): ReadonlySet<string> => {
    const seen = new Map<string, Set<string>>();
    for (const { parts: p } of reads) for (const x of new Set(p ? of(p) : [])) if (x) seen.set(x, (seen.get(x) ?? new Set()).add(by(p!)));
    return new Set([...seen].filter(([, cards]) => cards.size >= ITEMS_MIN).map(([x]) => x));
  };
  const files = shares((p) => p.imgs.map(fileSays), (p) => p.detail?.href ?? p.site ?? p.text);
  const pages = shares((p) => (p.detail ? [lastPart(p.detail)] : []), (p) => p.detail!.href);
  const asked = reads.map(({ card, parts }) => {
    const b = parts ? backingOf(parts, files) : null;
    return { card, parts, b, cands: parts && b ? candsOf(parts, b, cx) : [] };
  });
  const byPlace = new Map<string, string[]>();
  for (const x of asked)
    for (const c of x.cands) {
      const texts = byPlace.get(c.src) ?? [];
      if (!texts.length) byPlace.set(c.src, texts);
      texts.push(withoutPageWords(c.text, x.parts?.site));
    }
  const labels = new Map([...byPlace].map(([src, texts]) => [src, labelsOf(texts)]));
  /** Each text as it would name the card: what the net says it is, and what is left without the page's words. */
  const read = asked.map((x) => x.cands.map((c) => ({ ...c, kind: scrapKind(c.text), l: withoutLabels(withoutPageWords(c.text, x.parts?.site), labels.get(c.src)!, x.b!) })));
  // A place where a quarter of the texts (three or more) are lines says what the firms do: its short texts too ("Compliance
  // Suite"). The net's own finds are no part of it: three long sale notes among names say nothing about the names.
  const lines = new Map<string, number>();
  for (const [i, x] of asked.entries()) for (const c of read[i]) if (!c.kind && !(c.l.cut && labelKind(c.l.cut) !== "label") && readsAsLine(c.l.text) && !backed(c.l.text, x.b!)) lines.set(c.src, (lines.get(c.src) ?? 0) + 1);
  const saysWhat = new Set([...lines].filter(([src, c]) => c >= ITEMS_MIN && c >= byPlace.get(src)!.length / 4).map(([src]) => src));

  return asked.flatMap(({ card, parts, b, cands }, i): Card[] => {
    /** What the first of its texts passed over is, and every one of them, folded. */
    const passed: { kind: ScrapKind | null; texts: Set<string> } = { kind: null, texts: new Set() };
    const pass = (text: string, kind: ScrapKind) => {
      passed.kind ??= kind;
      passed.texts.add(foldFirm(text));
    };
    const nobody = (kind: ScrapKind): Card[] => {
      n.none++;
      n.left[kind]++;
      if (card.from === "card") changed.push({ was: card.name, now: null, kind });
      return [];
    };
    const renamed = (name: string) => {
      if (passed.kind) n.left[passed.kind]++;
      if (card.from === "card" && foldFirm(card.name) !== foldFirm(name)) changed.push({ was: card.name, now: name, ...(passed.kind ? { kind: passed.kind } : {}) });
    };
    if (!parts || !b) {
      // From the page's own JSON: its text is all there is.
      const kind = scrapKind(card.name, card.site);
      if (kind) return nobody(kind);
      const name = goodName(withoutPageWords(card.said ?? card.name, card.site), true);
      if (!name || name === card.name) return [card];
      n.cut++;
      renamed(name);
      return [{ ...card, name }];
    }
    // Sold to someone else: never news, whatever the card is named by. Bought by the firm itself is its deal.
    const buyer = [...cands.map((c) => c.text), ...parts.labels]
      .filter((t) => !siteSays(t, parts.site))
      .map((t) => SOLD.exec(t)?.[1] ?? "")
      .find((to) => to && !cx.firmCores.some((c) => foldFirm(to).replace(/ /g, "").includes(c)));
    const named = (name: string, from: Card["from"], by?: "byPage" | "byLogo" | "bySite"): Card[] => {
      if (by) n[by]++;
      renamed(name);
      const { site: _before, ...rest } = card;
      const site = parts.site && (from === "host" || siteAgrees(name, parts.site)) ? { site: parts.site } : {};
      return [{ ...rest, name, from, ...site, ...(buyer ? { status: "realized" as const } : {}) }];
    };
    for (const c of read[i]) {
      // The logo's text, once its other words were passed over, settles who it is.
      const logo = passed.kind && c.src === "logo" ? ("byLogo" as const) : undefined;
      // Its own website says the whole of it ("Acquired by Design" at acquiredbydesign.com): its name, whatever it looks like.
      const own = siteSays(c.text, parts.site) ? goodName(c.text, true) : "";
      if (own) return named(own, "card", logo);
      if (c.kind) {
        pass(c.text, c.kind);
        continue;
      }
      const { text, cut, link } = c.l;
      const stands = backed(text, b);
      // What is left of "Acquired by" is the buyer, never the company.
      if (cut && !(link && text) && !stands) {
        pass(c.text, labelKind(cut));
        continue;
      }
      const line = readsAsLine(text) || saysWhat.has(c.src);
      if (line && !stands) {
        pass(c.text, "line");
        continue;
      }
      // "Logo" in a picture's or a link's words is the page's. In a heading it may be the company's ("Copperfen Logo").
      const logoToo = !/^(?:logo|link)/.test(c.src) || siteHolds(c.text, parts.site);
      const name = goodName(text, logoToo);
      const still = name ? scrapKind(name) : "label";
      if (still) {
        pass(c.text, still);
        continue;
      }
      if (name !== goodName(c.text, logoToo)) n.cut++;
      return named(name, "card", logo ?? (line || (cut && !link) ? "bySite" : undefined));
    }
    // Nothing in its words names it: its page's address, then its logo's file. One made from the words just passed over names nobody either.
    const says = (t: string) => {
      const name = goodName(slugName(t.replace(/ /g, "-")));
      return name && !scrapKind(name) && !readsAsLine(name) && !NUMBER_ONLY.test(name) && !passed.texts.has(foldFirm(name)) ? name : "";
    };
    const at = parts.detail ? lastPart(parts.detail) : str(parts.data?.["slug"]);
    const address = pages.has(at) ? "" : says(at);
    if (address) return named(address, "slug", "byPage");
    const logo = b.files.map(says).find(Boolean);
    if (logo) return named(logo, "slug", "byLogo");
    // Its website, a last resort (portfolioOf). The buyer's never names the company sold.
    if (parts.site && !(buyer && siteAgrees(buyer, parts.site))) return named(firmNameFromHost(parts.site), "host");
    return nobody(passed.kind ?? "label");
  });
}

/** Cards to items: each company once (by website, else name), a status or fact stated anywhere kept. */
function merge(cards: Card[]): Card[] {
  const out: Card[] = [];
  const byKey = new Map<string, Card>();
  for (const c of cards) {
    const keys = [`n:${foldFirm(c.name)}`, ...(c.site ? [`s:${c.site}`] : [])];
    const had = keys.map((k) => byKey.get(k)).find(Boolean);
    if (had) {
      // Realized anywhere on the page wins: never news.
      if (c.status === "realized" || !had.status) had.status = c.status ?? had.status;
      had.site ??= c.site;
      had.acquired ??= c.acquired;
      if (!had.deal && c.deal) Object.assign(had, { deal: c.deal, ...(c.addOnTo ? { addOnTo: c.addOnTo } : {}) });
      if (had.from !== "card" && c.from === "card") Object.assign(had, { name: c.name, from: "card" });
      had.stake ??= c.stake;
      if (c.coInvestors?.length) had.coInvestors = [...new Set([...(had.coInvestors ?? []), ...c.coInvestors])];
      for (const k of keys) byKey.set(k, had);
      continue;
    }
    const n = { ...c };
    out.push(n);
    for (const k of keys) byKey.set(k, n);
  }
  return out;
}

/** The grid read from JSON in the page (a JSON script tag, __NEXT_DATA__): the longest list of company records. */
function jsonCards(root: El, cx: Ctx): Card[] {
  let best: Card[] = [];
  const scripts = descendants(root).filter((x) => x.tag === "script" && (/json/i.test(x.attrs.type ?? "") || x.attrs.id === "__NEXT_DATA__"));
  for (const s of scripts) {
    const body = typeof s.kids[0] === "string" ? s.kids[0] : "";
    if (!body || body.length > 3 * 1024 * 1024) continue;
    let j: unknown;
    try {
      j = parseOwn(body);
    } catch {
      continue;
    }
    let seen = 0;
    const walk = (v: unknown, key: string, depth: number) => {
      if (++seen > 50_000 || depth > 14 || !v || typeof v !== "object") return;
      if (Array.isArray(v)) {
        const objs = v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));
        const named = objs.filter((o) => goodName(nameIn(o)) && (urlIn(o) || o.logo || o.image || o.slug));
        const about = /portfolio|compan|investment|holding/i.test(key) || named.some((o) => "status" in o || "investment_date" in o || "investmentDate" in o || "sector" in o || "sectors" in o);
        if (named.length >= ITEMS_MIN && named.length >= objs.length * 0.7 && about) {
          const cards = named.flatMap((o): Card[] => {
            const name = goodName(nameIn(o));
            let site: string | undefined;
            try {
              const u = new URL(urlIn(o), cx.page);
              const reg = registrable(hostOfUrl(u));
              if (!cx.isOwn(reg) && !NOT_A_COMPANY.has(reg) && !DOOR_PATH.test(u.pathname) && siteAgrees(name, reg)) site = reg;
            } catch {
              /* no website */
            }
            const status = statusOf(str(o.status));
            const acquired = dayOf(str(o.investment_date ?? o.investmentDate ?? o.acquired ?? o.date));
            return [{ name, said: cleanText(nameIn(o)), from: "card", ...(site ? { site } : {}), ...(status ? { status } : {}), ...(acquired ? { acquired } : {}) }];
          });
          if (cards.length > best.length) best = cards;
        }
        for (const x of v) walk(x, key, depth + 1);
        return;
      }
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, k, depth + 1);
    };
    walk(j, "", 0);
  }
  return best;
}

/**
 * The companies a portfolio page lists, and whether the page reads as a portfolio at all. `base` is the page's own
 * address; `firmSites` the firm's registrable domain (and a sister site's). Pure.
 */
export function portfolioOf(html: string, base: string, firmSites: string | readonly string[], o: { graph?: boolean } = {}): PortfolioPage {
  const stats: PortfolioPage["stats"] = { cards: 0, junk: 0, named: 0, fromSlug: 0, fromHost: 0, dropped: 0, status: 0, source: "none" };
  let names: NamesRead | null = oldPortfolioReader() ? null : noNames();
  const changed: NameChange[] = [];
  let before: PortfolioItem[] = [];
  const settled = () => (names ? { names, changed, before } : {});
  const no = (why: string): PortfolioPage => ({ ok: false, why, items: [], stats, ...settled() });
  let page: URL;
  try {
    page = new URL(base);
  } catch {
    return no("no address");
  }
  const sites = (typeof firmSites === "string" ? [firmSites] : [...firmSites]).filter(Boolean);
  const root = parseHtml(html);
  const cx: Ctx = { page, isOwn: ownCheck(sites), firmSites: sites, firmCores: [...new Set(sites.map(firmCore))].filter((c) => c.length >= 3), root, ...(o.graph ? { graph: true } : {}) };

  // The portfolio grid: the run of look-alike cards with the most companies in it, and its twins (the same cards under another tab).
  const scored = groupsOf(root).map((g) => {
    const reads = g.cards.map((c) => readCard(c, cx));
    const cards = reads.flatMap((r): Read[] => (r && "card" in r ? [r] : []));
    const junk = reads.filter((r) => r && "junk" in r).length;
    const score = cards.reduce((n, { card: c }) => n + (c.from === "card" ? 1 : c.from === "slug" ? 0.8 : 0.4), 0) - junk;
    return { g, cards, junk, score, look: g.look };
  });
  const best = scored.filter((s) => s.cards.length >= 1).sort((a, b) => b.score - a.score || b.cards.length - a.cards.length)[0];
  const reads: Read[] = [];
  if (best && best.score > 0) {
    reads.push(...best.cards);
    stats.cards += best.g.cards.length;
    stats.junk += best.junk;
    // Twins: a card of exactly the same look elsewhere on the page (the same grid under another tab, or split by sector).
    if (best.look.size) {
      const inBest = new Set(best.g.cards);
      const under = (x: El) => {
        for (let y: El | null = x; y; y = y.parent) if (inBest.has(y)) return true;
        return false;
      };
      const twins = descendants(root, skipRegion).filter((x) => x.tag === best.g.tag && !under(x) && !best.g.cards.some((c) => related(c, x)) && alike(lookOf(x), best.look) === 1);
      const twinSet = new Set(twins);
      const outermost = twins.filter((x) => {
        for (let y = x.parent; y; y = y.parent) if (twinSet.has(y)) return false;
        return true;
      });
      for (const x of outermost) {
        const r = readCard(x, cx);
        stats.cards++;
        if (r && "card" in r) reads.push(r);
        else if (r) stats.junk++;
      }
    }
    stats.source = "grid";
  }
  const json = jsonCards(root, cx);
  /** The page's JSON names more companies than its cards do. */
  const byJson = (grid: Card[], fromJson: Card[]) => fromJson.length > grid.filter((c) => c.from === "card").length;
  const plain = reads.map((r) => r.card);
  const gridJunk = stats.junk;
  let cards = plain;
  let fromJson = json;
  if (names) {
    // The same cards as the reader before this one names them: a company new under one of these is a deal, not a better reading.
    const old = byJson(plain, json) ? keep(json, 0) : keep(plain, gridJunk);
    before = old.why ? [] : old.cards.map(toItem);
    const jsonNames = noNames();
    cards = settle(reads, cx, names, changed);
    fromJson = settle(json.map((card) => ({ card })), cx, jsonNames, changed);
    if (byJson(cards, fromJson)) names = jsonNames;
  }
  if (byJson(cards, fromJson)) {
    cards = fromJson;
    stats.cards = fromJson.length;
    stats.junk = 0;
    stats.source = "json";
  }
  const kept = keep(cards, stats.junk);
  cards = kept.cards;
  stats.dropped = kept.dropped;
  stats.named = cards.filter((c) => c.from === "card").length;
  stats.fromSlug = cards.filter((c) => c.from === "slug").length;
  stats.fromHost = cards.filter((c) => c.from === "host").length;
  stats.status = cards.filter((c) => c.status).length;
  if (kept.why) return no(kept.why);
  if (names) names.taken = cards.length;
  return { ok: true, items: cards.map(toItem), stats, ...settled() };
}
/** The cards a page's companies come from, each once, and why the page is no list of companies when it isn't one. `junk`: its cards that are no company at all. */
function keep(all: Card[], junk: number): { cards: Card[]; dropped: number; why?: string } {
  const cards = merge(all).slice(0, ITEMS_MAX);
  if (junk > cards.length) return { cards: [], dropped: 0, why: "mostly links that are no company" };
  const named = cards.filter((c) => c.from !== "host");
  // Names from a host are a last resort: dropped when most cards name their company; a page of only those is no read.
  if (named.length < cards.length / 2) return { cards: [], dropped: 0, why: "company names not on the page" };
  const why = named.length >= ITEMS_MIN ? {} : { why: named.length ? "too few companies on the page" : "no portfolio grid on the page" };
  return { cards: named, dropped: cards.length - named.length, ...why };
}
/** One element inside the other (or the same). */
function related(a: El, b: El): boolean {
  for (let x: El | null = a; x; x = x.parent) if (x === b) return true;
  for (let x: El | null = b; x; x = x.parent) if (x === a) return true;
  return false;
}

/** The companies a portfolio page lists (none when the page doesn't read as a portfolio). Pure. */
export function extractPortfolio(html: string, base: string, firmSite: string | readonly string[]): PortfolioItem[] {
  return portfolioOf(html, base, firmSite).items;
}

/** The investor graph's portfolio finder for a new firm: the first portfolio page its homepage links (portfolioLinks), else null. Pure. */
export const portfolioUrlOf = (html: string, base: string, firmSite: string): string | null => portfolioLinks(html, base, firmSite)[0] ?? null;

/**
 * The portfolio page a homepage links to: the link's words or address say portfolio, companies or investments, on the
 * firm's own site or a sister site whose name carries the firm's own (the link's words must say so then). The menu's
 * plain "Portfolio" first.
 */
export function portfolioLinks(html: string, base: string, firmSite: string): string[] {
  const root = parseHtml(html);
  const isOwn = ownCheck([firmSite]);
  const found: { href: string; rank: number }[] = [];
  for (const a of descendants(root)) {
    if (a.tag !== "a") continue;
    const href = a.attrs.href;
    if (!href) continue;
    let u: URL;
    try {
      u = new URL(href, base);
    } catch {
      continue;
    }
    if ((u.protocol !== "http:" && u.protocol !== "https:") || NOT_A_PAGE.test(u.pathname)) continue;
    const host = hostOfUrl(u);
    const reg = registrable(host);
    if (!isOwn(reg) || host !== reg) continue;
    u.hash = "";
    const label = textOf(a, 120);
    const segs = decodeURIComponent(u.pathname).split("/").filter(Boolean);
    const last = (segs[segs.length - 1] ?? "").replace(/[_-]+/g, " ");
    const sister = reg !== firmSite;
    // One level ("/portfolio"), or two when the last says so ("/investments/portfolio"); never a company page under it.
    if (segs.length > 2 || (segs.length === 2 && !PORTFOLIO_WORDS.test(last))) continue;
    const saysLabel = PORTFOLIO_WORDS.test(label) && label.length <= 40;
    if (sister ? !saysLabel : !saysLabel && !PORTFOLIO_WORDS.test(segs.join(" ").replace(/[_-]+/g, " "))) continue;
    if (/\b(?:news|press|insights|careers?|login|portal)\b/i.test(`${label} ${segs.join(" ")}`)) continue;
    const rank = /^(?:our\s+)?(?:portfolio|companies|investments|portfolio companies)$/i.test(label) ? 0 : saysLabel ? 1 : 2;
    if (!found.some((f) => f.href === u.href)) found.push({ href: u.href, rank });
  }
  return found.sort((a, b) => a.rank - b.rank).slice(0, 6).map((f) => f.href);
}

export interface PortfolioRead {
  ok: boolean;
  /** Why not, in a few words. */
  why?: string;
  /** The page read. */
  url?: string;
  items: PortfolioItem[];
  /** How the names came out, and the cards named otherwise than before, on the page read or on the pages left unread (NameChange). */
  names?: NamesRead;
  changed?: NameChange[];
  /** The companies the reader before this one takes from the page read: the first read by this one tells of no others (lib/investors/store.ts). */
  before?: PortfolioItem[];
}

export interface ReadOpts {
  fetch?: FetchOpts;
  /** The portfolio page on file: read first. */
  known?: string | null;
  /** Replaces the homepage read (tests). */
  fetchHome?: (domain: string, o: FetchOpts) => Promise<Page>;
  /** Replaces a page read (tests). */
  fetchPage?: (url: string, o: FetchOpts) => Promise<Page>;
  /** The investor graph (RN_INVESTOR_GRAPH=1): read the co-investors cards name. */
  graph?: boolean;
}

/** One firm's portfolio, from its own website. Never throws. */
export async function readPortfolio(domain: string, o: ReadOpts = {}): Promise<PortfolioRead> {
  const opts: FetchOpts = { ...o.fetch, maxBytes: o.fetch?.maxBytes ?? PORTFOLIO_MAX_BYTES, allow: o.fetch?.allow ?? testAllowance() };
  const robots = new Map<string, Promise<string | null>>();
  const robotsCheck = async (u: URL) => {
    const key = `${u.protocol}//${u.host}`;
    let p = robots.get(key);
    if (!p) robots.set(key, (p = fetchRobotsTxt(new URL(key), opts)));
    const txt = await p;
    return !txt || robotsAllowsPath(txt, `${u.pathname}${u.search}`);
  };
  const pageOpts: FetchOpts = { ...opts, robotsCheck };
  const getPage = o.fetchPage ?? fetchPageAt;
  const firmSite = registrable(domain.toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0]);
  let lastWhy = "";
  /** The pages left unread: what their cards said counts all the same. */
  let left: { names: NamesRead; changed: NameChange[] } | null = null;
  try {
    const tryPage = async (url: string, home: string): Promise<PortfolioRead | null> => {
      const p = await getPage(url, pageOpts);
      if (!p.ok) return null;
      const r = portfolioOf(p.html, p.url, [...new Set([registrable(p.host), home, firmSite])], o.graph ? { graph: true } : {});
      const settled = r.names ? { names: r.names, changed: r.changed ?? [] } : {};
      if (r.ok) return { ok: true, url: p.url, items: r.items, ...settled, ...(r.before ? { before: r.before } : {}) };
      lastWhy = r.why ?? lastWhy;
      if (r.names && (!left || (r.changed?.length ?? 0) > left.changed.length)) left = { names: r.names, changed: r.changed ?? [] };
      return null;
    };
    if (o.known) {
      const r = await tryPage(o.known, firmSite);
      if (r) return r;
    }
    const home = await (o.fetchHome ?? fetchHomepage)(domain, opts);
    if (!home.ok) return { ok: false, why: home.reason, items: [] };
    const site = registrable(home.host);
    const tries = [...portfolioLinks(home.html, home.url, site)];
    for (const g of PORTFOLIO_GUESSES) {
      const u = new URL(g, home.url).href;
      if (!tries.some((t) => t.replace(/\/+$/, "") === u.replace(/\/+$/, ""))) tries.push(u);
    }
    for (const url of tries.slice(0, PAGE_CAP + 2)) {
      const r = await tryPage(url, site);
      if (r) return r;
    }
    return { ok: false, why: lastWhy || "no portfolio page found", items: [], ...(left ?? {}) };
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message.slice(0, 80) : "error", items: [] };
  }
}
