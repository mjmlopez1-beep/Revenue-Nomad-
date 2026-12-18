/**
 * The portfolio reader: one firm's portfolio page, read from its own website, and the companies it lists.
 *
 * The leader page reader's way (lib/leaders/run.ts), smaller: the homepage, then the portfolio page it links
 * (its address or its words say portfolio, companies or investments), else the usual addresses guessed (/portfolio,
 * /companies, /investments, /our-companies). robots.txt is read once per host and every page's own path is checked
 * against it. Every request goes through lib/about/fetch.ts with all its safety checks (public addresses only,
 * redirects checked, 8 seconds, html only, the plain User-Agent) and a size cap (PORTFOLIO_MAX_BYTES). Plain fetch:
 * no paid source, no browser.
 *
 * What a page lists (extractPortfolio, pure): each link to another site (a portfolio company's own website, named by
 * the link's words, its image's alt text or its title, else by its host), and each link to a company page on the
 * firm's own site under the portfolio's address. A card's own words give the deal's date and whether it is a platform
 * or an add-on, only when they say so ("Platform", "Add-on to Acme Polymers", "Acquired Dec 2026"). Nothing guessed.
 */
import { fetchHomepage, fetchPageAt, fetchRobotsTxt, registrable, robotsAllowsPath, testAllowance, type FetchOpts, type Page } from "../about/fetch";
import { cleanText } from "../about/extract";
import { firmNameFromHost, foldFirm, type PortfolioItem } from "./types";

/** A portfolio page can be long (a grid of logos): read up to this much of it. */
export const PORTFOLIO_MAX_BYTES = 2 * 1024 * 1024;
/** Pages read per firm besides the homepage (a guess that is not there costs a small request each). */
export const PAGE_CAP = 4;
/** The usual addresses, in order. */
export const PORTFOLIO_GUESSES = ["/portfolio", "/companies", "/investments", "/our-companies"];
/** At most this many companies are kept from one page. */
export const ITEMS_MAX = 400;

const PORTFOLIO_WORDS = /\b(?:portfolio|our[- ]companies|companies|investments|partnerships)\b/i;
const NOT_A_PAGE = /\.(?:pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|pptx?|mp4|mp3|mov|xml|json|rss|ics|css|js)$/i;
/** Links that are never a portfolio company: social, maps, app stores, the site builder's own. */
const NOT_A_COMPANY = new Set([
  "linkedin.com", "twitter.com", "x.com", "facebook.com", "instagram.com", "youtube.com", "youtu.be", "tiktok.com", "medium.com", "github.com",
  "google.com", "goo.gl", "apple.com", "microsoft.com", "crunchbase.com", "pitchbook.com", "bloomberg.com", "wsj.com", "reuters.com", "prnewswire.com",
  "businesswire.com", "globenewswire.com", "squarespace.com", "wix.com", "wordpress.com", "wordpress.org", "webflow.io", "webflow.com", "hubspot.com",
  "vimeo.com", "calendly.com", "mailchimp.com", "gstatic.com", "googleapis.com", "cloudflare.com", "w3.org", "schema.org", "bit.ly", "tinyurl.com",
]);
/** Link words that name no company ("Visit website", "Learn more"): the name comes from elsewhere then. */
const NO_NAME = /^(?:visit(?: (?:the )?(?:web)?site)?|website|learn more|read more|more|view|details|open|go|link|here|click here|see more|explore|→|›|»|\W*)$/i;

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12" };

/** "Acquired Dec 12, 2026", "Investment date: 2026-12-12", "Acquired December 2026" -> a day (a month alone: its first). Only after one of those words. */
export function statedDate(text: string): string | undefined {
  const m = /\b(?:acquired|acquisition(?: date)?|investment(?: date)?|invested|partnered|date)\s*:?\s*(?:in\s+|on\s+)?([^|•·]{4,30})/i.exec(text);
  if (!m) return undefined;
  const t = m[1].trim();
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
  const add = /\badd[- ]?on(?:\s+(?:acquisition|investment))?\b(?:\s*(?:to|for|of)\s*:?\s*([A-Z][\w&.' -]{1,60}?))?(?=$|[.,;|•·(]|\s{2}|\s+(?:acquired|investment|date|platform)\b)/i.exec(text);
  if (add) {
    const to = add[1]?.trim();
    return { deal: "add-on", ...(to ? { addOnTo: to } : {}) };
  }
  if (/\bplatform(?:\s+(?:investment|company|acquisition))?\b/i.test(text)) return { deal: "platform" };
  return {};
}

const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return m ? cleanText(m[1] ?? m[2] ?? m[3] ?? "") : "";
};
const hostOfUrl = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, "");

/**
 * The companies a portfolio page lists. `base` is the page's own address; `firmSite` the firm's registrable domain.
 * Each company once (by its website, else its name). Pure.
 */
export function extractPortfolio(html: string, base: string, firmSite: string): PortfolioItem[] {
  const out: PortfolioItem[] = [];
  const seen = new Set<string>();
  const page = (() => {
    try {
      return new URL(base);
    } catch {
      return null;
    }
  })();
  if (!page) return out;
  const portfolioPath = page.pathname.replace(/\/+$/, "");
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  for (let m: RegExpExecArray | null; (m = re.exec(html)) && out.length < ITEMS_MAX; ) {
    const href = attr(m[1], "href");
    if (!href || /^(?:mailto|tel|javascript|data|#)/i.test(href.trim())) continue;
    let u: URL;
    try {
      u = new URL(href, base);
    } catch {
      continue;
    }
    if ((u.protocol !== "http:" && u.protocol !== "https:") || NOT_A_PAGE.test(u.pathname)) continue;
    const host = hostOfUrl(u);
    const site = registrable(host);
    const own = site === firmSite;
    // A company page on the firm's own site: under the portfolio's address, one level down ("/portfolio/acme-polymers").
    if (own) {
      const p = u.pathname.replace(/\/+$/, "");
      if (!portfolioPath || !p.startsWith(`${portfolioPath}/`) || p.slice(portfolioPath.length + 1).includes("/")) continue;
    } else if (NOT_A_COMPANY.has(site)) continue;
    const inner = m[2];
    const words = cleanText(inner);
    const img = /<img\b[^>]*>/i.exec(inner)?.[0] ?? "";
    const named = [words, attr(m[1], "aria-label"), attr(m[1], "title"), img ? attr(img, "alt") : ""].map((x) => x.replace(/\s*\blogo\b\s*/i, " ").trim()).find((x) => x && x.length <= 60 && !NO_NAME.test(x));
    const slug = own ? decodeURIComponent(u.pathname.replace(/\/+$/, "").split("/").pop() ?? "") : "";
    const name = (named ?? (own ? slug.split(/[-_]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : firmNameFromHost(site))).trim();
    if (!name || !/[a-z0-9]/i.test(name) || foldFirm(name).length < 2) continue;
    const key = own ? `n:${foldFirm(name)}` : `s:${site}`;
    if (seen.has(key) || seen.has(`n:${foldFirm(name)}`)) continue;
    seen.add(key);
    seen.add(`n:${foldFirm(name)}`);
    // The card's own words: the link's, and the text right after it up to the next link (a label, a date).
    const after = html.slice(re.lastIndex, re.lastIndex + 600).split(/<a\b/i)[0];
    const card = `${words} ${cleanText(after)}`.slice(0, 400);
    const acquired = statedDate(card);
    out.push({ name, ...(own ? {} : { site }), ...(acquired ? { acquired } : {}), ...statedDeal(card.replace(name, " ")) });
  }
  return out;
}

/** The portfolio page a homepage links to: its address or its words say so, on the firm's own site. */
export function portfolioLinks(html: string, base: string, firmSite: string): string[] {
  const out: string[] = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  for (let m: RegExpExecArray | null; (m = re.exec(html)) && out.length < 6; ) {
    const href = attr(m[1], "href");
    if (!href) continue;
    let u: URL;
    try {
      u = new URL(href, base);
    } catch {
      continue;
    }
    if (registrable(hostOfUrl(u)) !== firmSite || NOT_A_PAGE.test(u.pathname)) continue;
    u.hash = "";
    const words = `${decodeURIComponent(u.pathname).replace(/[_/-]+/g, " ")} ${cleanText(m[2])}`;
    // One level: "/portfolio", never a company page under it.
    if (u.pathname.split("/").filter(Boolean).length > 1) continue;
    if (PORTFOLIO_WORDS.test(words) && !out.includes(u.href)) out.push(u.href);
  }
  return out;
}

export interface PortfolioRead {
  ok: boolean;
  /** Why not, in a few words. */
  why?: string;
  /** The page read. */
  url?: string;
  items: PortfolioItem[];
}

export interface ReadOpts {
  fetch?: FetchOpts;
  /** The portfolio page on file: read first. */
  known?: string | null;
  /** Replaces the homepage read (tests). */
  fetchHome?: (domain: string, o: FetchOpts) => Promise<Page>;
  /** Replaces a page read (tests). */
  fetchPage?: (url: string, o: FetchOpts) => Promise<Page>;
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
  try {
    const tryPage = async (url: string): Promise<PortfolioRead | null> => {
      const p = await getPage(url, pageOpts);
      if (!p.ok) return null;
      const items = extractPortfolio(p.html, p.url, registrable(p.host));
      return items.length ? { ok: true, url: p.url, items } : null;
    };
    if (o.known) {
      const r = await tryPage(o.known);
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
      const r = await tryPage(url);
      if (r) return r;
    }
    return { ok: false, why: "no portfolio page found", items: [] };
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message.slice(0, 80) : "error", items: [] };
  }
}
