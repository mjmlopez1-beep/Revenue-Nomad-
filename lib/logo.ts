/**
 * GET /api/logo/<public company id>: a company's icon, fetched by our server from the company's
 * own website and sent from our own origin. No third-party icon or lookup service is asked, so no
 * outside service learns which companies a member looks at: the browser only ever talks to Merlin.
 *
 * Where the icon comes from, all on the company's own site (its website's host, the same
 * registrable domain; a redirect to another site is refused, and so is any address elsewhere):
 *  1. its homepage's <link rel="apple-touch-icon"> and <link rel="icon"> by their declared sizes,
 *  2. its web app manifest's icons[] (the manifest the homepage links, else /site.webmanifest or
 *     /manifest.json), read only when no link says GOOD_PX or more,
 *  3. the schema.org Organization "logo" in the homepage's JSON-LD,
 *  4. /apple-touch-icon.png when nothing large is on offer, and always /favicon.ico last.
 * The one exception: a site made with a website builder (Webflow, Framer, Wix, Squarespace) keeps its icon on the
 * builder's own file host (BUILDER_HOSTS). Such an icon is read only when the homepage's <link>s or JSON-LD, or the
 * manifest it links, name that exact address (builderAsset). Those hosts are never asked anything else: no guess,
 * no search by the company's name or domain.
 * Candidates from GOOD_PX to 256px come first, largest first, then SVG icons. The first raster icon of
 * at least GOOD_PX (or a safe SVG) is used; else the largest raster read (at least 16px: a 32px
 * favicon beats initials). A wordmark wider than MAX_ASPECT is passed over (it would be squashed in a
 * square tile). rel="mask-icon" is a one-color mask, so never read.
 * robots.txt is read once, first, and every path checked against it. The homepage, the manifest and
 * each image are read under lib/about/fetch.ts's rules (public addresses only, every hop checked, a
 * timeout per request, the whole look-up within LOOKUP_MS). /favicon.ico is asked for beside the
 * homepage, so a site whose homepage is slow or walled still gives its icon. A website on file as
 * "acme.com" that can't be reached there is tried at "www.acme.com" (and the other way round).
 * Images: PNG, ICO, GIF, JPEG, WebP, typed by their bytes, never by what the site said; and SVG, only
 * when safeSvg passes it (no script, no event handler, no foreignObject, nothing outside the file,
 * no entity, and never the domain in its text), sent with a Content-Security-Policy that runs
 * nothing. At most MAX_BYTES; at most ICON_TRIES images a company.
 *
 * The id is a company's public id (the app), or a landing page logo id ("lp_" and the preview
 * row's seed, lib/preview.ts previewLogoDomain), which names only a company the landing page may
 * name: never a kept-back open-role company or a blurred row's.
 *
 * A website a signed-in member typed has a route of its own (GET /api/logo/site/<website>, siteLogoResponse), for a company with
 * no id on their page. It reads the site by the same rules.
 *
 * The answer is kept on the data volume (RN_DATA_DIR/icons, one small JSON file a domain, the image
 * base64) and in memory: a found icon for HIT_MS, a miss for MISS_MS, then the site is asked again.
 * A miss that may be passing (a timeout, a dropped connection, a 5xx or 429 from the site, the
 * look-up's time running out) is not a miss: it is kept in memory only, for SOFT_MS, never on the
 * volume, and answered "no logo, don't keep it" so the page asks again later.
 * At most FETCH_AT_ONCE companies' sites are read at a time; past QUEUE_MAX waiting, the answer is a
 * 503 (busy, not kept), which the page asks again a moment later (app/ui/shared.tsx logoFailed). A
 * look-up still running after WAIT_MS is answered the same 503: it goes on, and the page's next ask
 * gets its answer from memory. A page that asks for 30 logos at once never waits on 30 sites.
 *
 * RN_LOGO_LOOKUP=off: nothing is fetched. Icons already on the volume still show; everything else
 * is a 204 (no logo) and the page draws its lettered tile (the test servers run this way).
 *
 * Only the image goes out: never a redirect, none of the site's headers, no name, no domain. An
 * unknown id, a company with no website of its own (or one on a shared host such as a job board):
 * 204 (no logo, no body). No sign-in (it is only an image), but LOGO_PER_MINUTE a minute per address.
 */
import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { fetchHomepage, fetchImageAt, fetchJsonAt, fetchRobotsTxt, registrable, robotsAllowsPath, startUrl, testAllowance, type FetchOpts } from "./about/fetch";
import { decodeEntities } from "./about/extract";
import { clientIp, limited } from "./rateLimit";
import { DATA_DIR, logoDomain } from "./table";
import { heavyPage } from "./about/heavy";
import { parseOwn } from "./ownKeys";
import { hostOf } from "./companyDirectory";
import { isSharedHost } from "./tableFields";

/** The landing page's logo ids start with this (lib/preview.ts PREVIEW_LOGO_PREFIX, kept here so the route needn't load the preview to tell). */
const PREVIEW_LOGO_PREFIX = "lp_";

/** Logos one address may ask for in a minute: a long Companies list loads a few hundred. */
export const LOGO_PER_MINUTE = 600;
/** The same for websites members type (/api/logo/site): each new one is a site to read. */
export const SITE_LOGO_PER_MINUTE = 120;
/** The largest icon kept or sent. A favicon is a few KB; an apple-touch-icon tens. */
export const MAX_BYTES = 100 * 1024;
/** The homepage is read only for its <head>: this much is plenty. */
const PAGE_BYTES = 256 * 1024;
/** Images tried a company, at most (the best candidates found, then /favicon.ico). */
export const ICON_TRIES = 4;
/** Each request's time limit. */
const TIMEOUT_MS = 4000;
/** A whole look-up's time limit: past it, nothing more is asked and a miss is a passing one (SOFT_MS). */
export const LOOKUP_MS = 8000;
/** How long a request for a logo waits on a look-up before it is answered "busy, ask again" (the look-up goes on). */
export const WAIT_MS = 4000;
/**
 * Companies whose sites are read at once, and how many may wait. Kept low: a slow site holds its socket and up to
 * PAGE_BYTES while it is read, and a long Companies list asks for hundreds of logos at once (2026-12-07: logo reads
 * hung behind the server's other work). A request that finds the line full answers "ask again" at once.
 */
const FETCH_AT_ONCE = 6;
const QUEUE_MAX = 120;
/** What the memory cache holds at most, and how many domains. */
const CACHE_BYTES = 8 * 1024 * 1024;
const CACHE_ENTRIES = 5000;
const DAY = 24 * 60 * 60 * 1000;
/** How long a found icon and a miss are kept before the site is asked again. */
export const HIT_MS = 30 * DAY;
export const MISS_MS = 7 * DAY;
/** How long a miss that may be passing (a timeout, a dropped connection, a busy site) is kept, in memory only. */
export const SOFT_MS = 10 * 60 * 1000;
/**
 * The version of where icons are looked for: a miss kept under an older one is asked again (readDisk). 2: manifests,
 * JSON-LD and /apple-touch-icon.png. 3: SVG, types by their bytes, www and apex, passing failures never kept as misses.
 * 4: icons the homepage links on a website builder's file host (BUILDER_HOSTS).
 */
const ICON_RULES = 4;
/** Image types sent on, by what the site said. */
const TYPES: Record<string, string> = {
  "image/png": "image/png",
  "image/x-icon": "image/x-icon",
  "image/vnd.microsoft.icon": "image/x-icon",
  "image/ico": "image/x-icon",
  "image/gif": "image/gif",
  "image/jpeg": "image/jpeg",
  "image/webp": "image/webp",
  "image/svg+xml": "image/svg+xml",
};

export type Img = { body: ArrayBuffer; type: string };
/** `soft`: a miss that may be passing, kept for SOFT_MS in memory only. */
type Kept = { at: number; img: Img | null; soft?: boolean };

/**
 * Tests: options for every site read (a fake resolver, loopback and a test port), and the folder
 * the icons are kept in. Without them, the system resolver and RN_DATA_DIR/icons.
 */
export const iconTest: { opts?: FetchOpts; dir?: string; /** A look-up's time limit (LOOKUP_MS). */ lookupMs?: number; /** How long a request waits on a look-up (WAIT_MS). */ waitMs?: number } = {};

const iconDir = () => iconTest.dir ?? path.join(DATA_DIR, "icons");
const fileOf = (domain: string) => path.join(iconDir(), `${createHash("sha256").update(domain).digest("hex").slice(0, 32)}.json`);
const lookupOff = () => process.env.RN_LOGO_LOOKUP === "off";

const memory = new Map<string, Kept>();
let memoryBytes = 0;
const inFlight = new Map<string, Promise<Img | null | typeof RETRY_LATER>>();
let running = 0;
const waiting: (() => void)[] = [];

/** An image's width and height when its header says them (PNG, ICO, GIF, JPEG, WebP), else null. An ICO's largest entry. */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const u16 = (i: number) => b[i] | (b[i + 1] << 8);
  const be16 = (i: number) => (b[i] << 8) | b[i + 1];
  const be32 = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { w: be32(16), h: be32(20) };
  if (b.length >= 22 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) {
    // Every entry in the directory: an .ico often holds 16, 32 and 48 together.
    const n = Math.min(u16(4), 64);
    let best: { w: number; h: number } | null = null;
    for (let k = 0; k < n && 6 + 16 * k + 1 < b.length; k++) {
      const w = b[6 + 16 * k] || 256;
      const h = b[7 + 16 * k] || 256;
      if (!best || w > best.w) best = { w, h };
    }
    return best;
  }
  if (b.length >= 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { w: u16(6), h: u16(8) };
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    // JPEG: the first start-of-frame marker holds the size.
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
        i += 2;
        continue;
      }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: be16(i + 7), h: be16(i + 5) };
      i += 2 + be16(i + 2);
    }
    return null;
  }
  if (b.length >= 30 && String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP") {
    const kind = String.fromCharCode(...b.subarray(12, 16));
    if (kind === "VP8 " && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return { w: u16(26) & 0x3fff, h: u16(28) & 0x3fff };
    if (kind === "VP8L" && b[20] === 0x2f) {
      const bits = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0;
      return { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (kind === "VP8X") return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
  }
  return null;
}

/** An image's width when its header says it, else null (imageSize). */
export function imageWidth(b: Uint8Array): number | null {
  return imageSize(b)?.w ?? null;
}

/** An icon we could ask for: where, its declared size (0 when not said), what said it, and whether it says it is SVG. */
export type IconCandidate = { url: string; size: number; from: "touch" | "icon" | "manifest" | "ld" | "guess" | "favicon"; svg?: boolean };

/** The smallest icon worth stopping at: anything smaller, and the next candidate is tried too. */
export const GOOD_PX = 64;
/** A logo this much wider than tall (or taller than wide) is a wordmark, not an icon: it would be squashed in a square tile. */
const MAX_ASPECT = 1.5;

const attrOf = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "").trim() : "";
};
/** The largest of a sizes list ("16x16 32x32", "any"): "any" (a vector) counts as 0 here, since a raster must say its size. */
const largest = (sizes: string) => Math.max(0, ...sizes.split(/\s+/).map((x) => Number.parseInt(x, 10) || 0));
/** Inline data, or nothing: never an icon we ask for. */
const unusable = (href: string) => !href || /^data:/i.test(href);
/** An address or a declared type that says SVG (checked by safeSvg once read). .svgz is compressed: never read. */
const saysSvg = (href: string, type = "") => type.toLowerCase().includes("svg") || /\.svg(\?|#|$)/i.test(href);
const compressedSvg = (href: string) => /\.svgz(\?|#|$)/i.test(href);
const absolute = (href: string, base: string) => {
  try {
    return new URL(href, base).href;
  } catch {
    return null;
  }
};

/**
 * The icon <link>s in a homepage's markup, with their declared sizes: apple-touch-icon (180px when
 * it doesn't say) and rel="icon" in page order. SVG links are marked (`svg`); rel="mask-icon" (a
 * one-color mask) and inline data are left out.
 */
export function iconCandidates(html: string, pageUrl: string): IconCandidate[] {
  const head = html.slice(0, PAGE_BYTES);
  const out: IconCandidate[] = [];
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const rel = attrOf(tag, "rel").toLowerCase().split(/\s+/);
    const touch = rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed");
    if (!touch && !rel.includes("icon")) continue;
    const href = attrOf(tag, "href");
    if (unusable(href) || compressedSvg(href)) continue;
    const url = absolute(href, pageUrl);
    if (!url) continue;
    const svg = saysSvg(href, attrOf(tag, "type"));
    const size = svg ? 0 : largest(attrOf(tag, "sizes"));
    out.push({ url, size: touch && !size && !svg ? 180 : size, from: touch ? "touch" : "icon", ...(svg ? { svg } : {}) });
  }
  return out;
}

/**
 * The raster icon links in a homepage's markup, best first: apple-touch-icon (usually 180px), then
 * icons by their largest declared size, then the rest in page order. SVG links are left out here.
 */
export function iconLinks(html: string, pageUrl: string): string[] {
  const found = iconCandidates(html, pageUrl)
    .filter((c) => !c.svg)
    .map((c, order) => ({ url: c.url, score: (c.from === "touch" ? 10_000 : 0) + c.size, order }));
  found.sort((a, b) => b.score - a.score || a.order - b.order);
  return [...new Set(found.map((x) => x.url))];
}

/** The web app manifest a homepage links (<link rel="manifest">), as a full address, else null. */
export function manifestLink(html: string, pageUrl: string): string | null {
  for (const m of html.slice(0, PAGE_BYTES).matchAll(/<link\b[^>]*>/gi)) {
    if (!attrOf(m[0], "rel").toLowerCase().split(/\s+/).includes("manifest")) continue;
    const href = attrOf(m[0], "href");
    if (href && !/^data:/i.test(href)) return absolute(href, pageUrl);
  }
  return null;
}

/**
 * A web app manifest's icons (icons[] with src, sizes, type, purpose), addresses resolved against
 * the manifest's own. SVG ones are marked (`svg`); "monochrome" icons (a one-color mask) and inline
 * data are left out, and a maskable-only icon counts a little smaller (it has padding round the mark).
 */
export function manifestIcons(json: unknown, manifestUrl: string): IconCandidate[] {
  const icons = json && typeof json === "object" ? (json as { icons?: unknown }).icons : null;
  if (!Array.isArray(icons)) return [];
  const out: IconCandidate[] = [];
  for (const x of icons.slice(0, 40)) {
    if (!x || typeof x !== "object") continue;
    const { src, sizes, type, purpose } = x as Record<string, unknown>;
    if (typeof src !== "string" || unusable(src.trim()) || compressedSvg(src.trim())) continue;
    const svg = saysSvg(src.trim(), typeof type === "string" ? type : "");
    const p = typeof purpose === "string" ? purpose.toLowerCase().split(/\s+/) : ["any"];
    if (!p.includes("any") && !p.includes("maskable")) continue;
    const url = absolute(src.trim(), manifestUrl);
    if (!url) continue;
    const size = svg ? 0 : largest(typeof sizes === "string" ? sizes : "");
    out.push({ url, size: p.includes("any") ? size : Math.floor(size * 0.8), from: "manifest", ...(svg ? { svg } : {}) });
  }
  return out;
}

/**
 * The schema.org logo in a homepage's JSON-LD (<script type="application/ld+json">): an
 * Organization's (or a Corporation's, a business's, a brand's) "logo", a URL or an ImageObject's
 * url. An SVG one is marked; whether it is our own site's is checked by the caller.
 */
export function ldLogos(html: string, pageUrl: string): IconCandidate[] {
  const out: IconCandidate[] = [];
  const page = html.slice(0, 2 * PAGE_BYTES);
  const isOrg = (t: unknown): boolean => (Array.isArray(t) ? t.some(isOrg) : typeof t === "string" && /organization|corporation|business|brand|company/i.test(t));
  const urlOf = (v: unknown): string | null => {
    if (typeof v === "string") return v.trim();
    if (Array.isArray(v)) return v.map(urlOf).find(Boolean) ?? null;
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      return urlOf(o.url ?? o.contentUrl ?? null);
    }
    return null;
  };
  let seen = 0;
  const walk = (v: unknown, depth: number) => {
    if (!v || typeof v !== "object" || depth > 6 || ++seen > 400) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    const o = v as Record<string, unknown>;
    if (isOrg(o["@type"]) && o.logo) {
      const href = urlOf(o.logo);
      const url = href && !unusable(href) && !compressedSvg(href) ? absolute(href, pageUrl) : null;
      if (url) out.push({ url, size: 0, from: "ld", ...(saysSvg(href!) ? { svg: true } : {}) });
    }
    for (const k of ["@graph", "publisher", "brand", "parentOrganization", "author", "mainEntity", "isPartOf", "about"]) if (k in o) walk(o[k], depth + 1);
  };
  const end = /<\/script>/gi;
  const tags = /<script\b[^>]*>/gi;
  for (let m = tags.exec(page); m; m = tags.exec(page)) {
    if (!/type\s*=\s*["']?application\/ld\+json/i.test(m[0])) continue;
    const from = (end.lastIndex = tags.lastIndex);
    const close = end.exec(page);
    if (!close) break;
    tags.lastIndex = end.lastIndex;
    try {
      walk(parseOwn(page.slice(from, close.index).trim()), 0);
    } catch {
      /* a broken block is no logo */
    }
  }
  return out;
}

/**
 * How good a candidate looks before it is read: declared raster sizes from GOOD_PX to 256 first
 * (largest first), then SVG icons (sharp at any size), then larger rasters (they may be over
 * MAX_BYTES), then the JSON-LD logo, then smaller and unsized ones. The guesses and /favicon.ico come last.
 */
function rank(c: IconCandidate): number {
  if (c.from === "favicon") return -2;
  if (c.from === "guess") return -1;
  if (c.svg) return c.from === "ld" ? 1400 : 2600 + (c.from === "icon" ? 10 : 0);
  if (c.size >= GOOD_PX && c.size <= 256) return 3000 + c.size;
  if (c.size > 256) return 2000 + Math.max(0, 1000 - c.size / 10);
  if (c.from === "ld") return 1500;
  return c.size;
}

/** The company's own site only: the same registrable domain as its website. */
const ownSite = (url: string, domain: string) => {
  try {
    const u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && registrable(u.hostname) === registrable(domain);
  } catch {
    return false;
  }
};

/** The words a brand's own asset domain adds to its name: dropbox.com serves its icons from dropboxstatic.com. */
const ASSET_SUFFIX = /^-?(static|cdn|assets|asset|media|img|images|content|usercontent|files|edge|statics)$/;
/**
 * An icon the homepage itself declares on the brand's own asset domain (owner beta 2026-12-03: Dropbox had no logo,
 * because dropbox.com links its only icon on cfl.dropboxstatic.com, which was refused as another site). Only for a
 * <link> or JSON-LD logo the homepage names, never a guess or a redirect: the asset domain's name is the company's own
 * name (at least 4 letters) and one of ASSET_SUFFIX ("dropbox" and "static"; Slack's a.slack-edge.com, "slack" and "-edge").
 * No icon or lookup service is ever asked.
 */
export function brandAsset(url: string, domain: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const brand = registrable(domain).split(".")[0];
    const host = registrable(u.hostname).split(".")[0];
    return brand.length >= 4 && host !== brand && host.startsWith(brand) && ASSET_SUFFIX.test(host.slice(brand.length));
  } catch {
    return false;
  }
}

/**
 * The file hosts website builders serve a site's own uploaded icon from, as they write it into the site's <link
 * rel="icon"> and <link rel="apple-touch-icon">: Webflow (cdn.prod.website-files.com now; assets.website-files.com,
 * assets-global.website-files.com and uploads-ssl.webflow.com on older sites), Framer (framerusercontent.com/images/...),
 * Wix (static.wixstatic.com/media/...) and Squarespace (images.squarespace-cdn.com/content/..., static1.squarespace.com
 * on older sites). Exact host names only: never a subdomain of them, never any other CDN.
 */
export const BUILDER_HOSTS: ReadonlySet<string> = new Set([
  "cdn.prod.website-files.com",
  "assets.website-files.com",
  "assets-global.website-files.com",
  "uploads-ssl.webflow.com",
  "framerusercontent.com",
  "static.wixstatic.com",
  "images.squarespace-cdn.com",
  "static1.squarespace.com",
]);

/**
 * An address on a website builder's file host (BUILDER_HOSTS), over https on the usual port (owner approved 2026-12-04:
 * Webflow, Framer, Wix and Squarespace sites had no logo). Only ever asked of an address the company's own homepage (or
 * the manifest it links) names; the caller makes sure of that. `allow` is the tests' allowance (lib/about/fetch.ts):
 * with it, the mock server's plain http port counts too.
 */
export function builderAsset(url: string, allow?: FetchOpts["allow"]): boolean {
  try {
    const u = new URL(url);
    if (!BUILDER_HOSTS.has(u.hostname) || u.username || u.password) return false;
    if (u.protocol === "https:" && !u.port) return true;
    return !!allow?.loopback && !!allow.port && u.protocol === "http:" && Number(u.port) === allow.port;
  } catch {
    return false;
  }
}

/** The biggest manifest read, and the manifests asked for when the homepage links none. */
const MANIFEST_BYTES = 64 * 1024;
const MANIFEST_GUESSES = ["/site.webmanifest", "/manifest.json"];

/**
 * Why a request failed that may pass by itself (lib/about/fetch.ts netReason and status): a miss for one of these is
 * asked again after SOFT_MS, never kept for MISS_MS.
 */
const PASSING = /^(timeout|connection reset|connection failed|connection refused|http (5\d\d|429|408))$/;

/** What an SVG must never hold: script, an event handler, embedded HTML or media, animation (it can set a link), entities, a stylesheet from outside. */
const SVG_NEVER = [
  /<script\b/i,
  /<foreignObject\b/i,
  /<(iframe|embed|object|audio|video|canvas|handler|listener|feImage)\b/i,
  /<(animate|animateMotion|animateTransform|animateColor|set)\b/i,
  /\son[a-z]+\s*=/i,
  /(java|vb)script\s*:/i,
  /<!ENTITY/i,
  /<!DOCTYPE[^>]*\[/i,
  /<\?xml-stylesheet/i,
  /@import/i,
  /expression\s*\(/i,
];
/** The most "url(" in an icon: a drawing with more is no icon. */
const SVG_URLS = 2_000;
/** The words of an SVG that are never drawn, taken out in one pass: from each <title>, <desc> or <metadata> to its own closing tag. */
function withoutWords(text: string): string {
  const open = /<(title|desc|metadata)\b/gi;
  const endless = new Set<string>();
  let out = "";
  let at = 0;
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const name = m[1].toLowerCase();
    if (endless.has(name)) continue;
    const close = new RegExp(`</${name}\\s*>`, "gi");
    close.lastIndex = open.lastIndex;
    if (!close.exec(text)) {
      endless.add(name);
      continue;
    }
    out += text.slice(at, m.index);
    at = open.lastIndex = close.lastIndex;
  }
  return out + text.slice(at);
}
/** A data address an SVG may carry inside it: a raster image only. */
const SVG_DATA = /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]*$/i;

/**
 * An SVG icon we may send, or null. It is refused whole (never patched) when it holds anything SVG_NEVER names, a link
 * or url() to anything outside itself (only "#id" and a raster data image), or the company's domain in its text, or when
 * it is a wordmark (wider than MAX_ASPECT) or says no size. Comments, <title>, <desc> and <metadata> are taken out (they
 * can name the company or its site), and the root gets a width and height (from its viewBox) so every browser draws it
 * at a known size. One over MAX_BYTES, over SVG_URLS or whose tags don't close (heavyPage) is refused before it is read. Served with a Content-Security-Policy that runs nothing (iconResponse).
 */
export function safeSvg(bytes: Uint8Array, domain?: string): Img | null {
  if (bytes.length > MAX_BYTES) return null;
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  if (text.includes("\0") || heavyPage(text) || text.split(/url\(/i).length - 1 > SVG_URLS) return null;
  text = text
    .replace(/^﻿/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(title|desc|metadata)\b[^>]*\/>/gi, "");
  text = withoutWords(text);
  // An SVG file, nothing round it: an XML declaration and a DOCTYPE at most before its <svg>.
  if (!/^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE[^>[]*>\s*)?<svg[\s>]/i.test(text)) return null;
  if (SVG_NEVER.some((r) => r.test(text))) return null;
  // Every reference stays inside the file.
  if (/\s(?:xlink:)?href\s*=\s*[^"'\s]/i.test(text)) return null;
  for (const m of text.matchAll(/\s(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const v = (m[1] ?? m[2] ?? "").trim();
    if (!v.startsWith("#") && !SVG_DATA.test(v)) return null;
  }
  if (/url\((?!\s*(?:['"]\s*)?#)/i.test(text)) return null;
  const root = /<svg\b[^>]*>/i.exec(text);
  if (!root || /<svg\b/i.exec(text)?.index !== root.index) return null;
  const tag = root[0];
  const px = (name: string) => {
    const m = /^\s*([\d.]+)\s*(px)?\s*$/.exec(attrOf(tag, name));
    const v = m ? Number.parseFloat(m[1]) : NaN;
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  const vb = attrOf(tag, "viewBox").trim().split(/[\s,]+/).map(Number);
  const hasBox = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0;
  const w = hasBox ? vb[2] : px("width");
  const h = hasBox ? vb[3] : px("height");
  if (!w || !h || Math.max(w / h, h / w) > MAX_ASPECT) return null;
  const k = 256 / Math.max(w, h);
  let head = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  if (!hasBox) head = head.replace(/^<svg\b/i, `<svg viewBox="0 0 ${w} ${h}"`);
  if (!/\sxmlns\s*=/i.test(head)) head = head.replace(/^<svg\b/i, `<svg xmlns="http://www.w3.org/2000/svg"`);
  head = head.replace(/^<svg\b/i, `<svg width="${Math.round(w * k)}" height="${Math.round(h * k)}"`);
  text = (text.slice(0, root.index) + head + text.slice(root.index + tag.length)).trim();
  if (domain) {
    const lower = text.toLowerCase();
    if ([domain, registrable(domain)].some((d) => d && lower.includes(d.toLowerCase()))) return null;
  }
  const out = Buffer.from(text, "utf8");
  if (!out.length || out.length > MAX_BYTES) return null;
  return { body: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer, type: "image/svg+xml" };
}

/** The same site's other usual host: "www.acme.com" for "acme.com", "acme.com" for "www.acme.com"; null for any other host. */
export function otherHost(domain: string): string | null {
  const d = domain.toLowerCase().replace(/\.$/, "");
  if (d.startsWith("www.")) return d.slice(4).includes(".") ? d.slice(4) : null;
  return registrable(d) === d ? `www.${d}` : null;
}

/** What a look-up found: the icon or none; `passing` when a miss may pass by itself (a timeout, a busy site): asked again after SOFT_MS, never kept. */
export type Lookup = { img: Img | null; passing: boolean };

/**
 * Read the icon from the company's own website (see the file's note). Null when there is none we may use.
 * The first raster icon of at least GOOD_PX (or a safe SVG) wins; else the largest raster found of at least 16px.
 */
export async function fetchSiteIcon(domain: string, opts: FetchOpts = iconTest.opts ?? {}): Promise<Img | null> {
  return (await lookupSiteIcon(domain, opts)).img;
}

/** fetchSiteIcon, and whether a miss may be passing (Lookup). */
export async function lookupSiteIcon(domain: string, opts: FetchOpts = iconTest.opts ?? {}): Promise<Lookup> {
  const o: FetchOpts = { timeoutMs: TIMEOUT_MS, ...opts, allow: opts.allow ?? testAllowance(), sameSite: true };
  const deadline = Date.now() + (iconTest.lookupMs ?? LOOKUP_MS);
  /** Each request's time limit, within what is left of the look-up's. */
  const timed = (): FetchOpts => ({ ...o, timeoutMs: Math.max(250, Math.min(o.timeoutMs ?? TIMEOUT_MS, deadline - Date.now())) });
  // Why requests failed, for this host: a miss with a passing reason among them is not kept.
  let trouble: string[] = [];
  let outOfTime = false;
  // robots.txt once per site, every path checked against it.
  const robots = new Map<string, Promise<string | null>>();
  const robotsCheck = async (u: URL) => {
    if (!robots.has(u.origin)) robots.set(u.origin, fetchRobotsTxt(u, timed()).catch(() => "User-agent: *\nDisallow: /"));
    const txt = await robots.get(u.origin)!;
    return txt == null || robotsAllowsPath(txt, `${u.pathname}${u.search}`);
  };
  const imageAt = (url: string) => fetchImageAt(url, { ...timed(), maxBytes: MAX_BYTES, robotsCheck, images: "icon" });
  const originOf = (host: string) => startUrl(host, o.allow)?.origin ?? null;

  // The homepage, with /favicon.ico asked for beside it. A host that can't be reached at all: its www (or apex) twin.
  type ImageAnswer = Awaited<ReturnType<typeof fetchImageAt>>;
  let page: Awaited<ReturnType<typeof fetchHomepage>> | null = null;
  let origin: string | null = null;
  let favicon: Promise<ImageAnswer> | null = null;
  const hosts = [domain, otherHost(domain)].filter((h): h is string => !!h);
  for (const host of hosts) {
    const at = originOf(host);
    if (!at) continue;
    const fav = imageAt(`${at}/favicon.ico`);
    const pg = await fetchHomepage(host, { ...timed(), maxBytes: PAGE_BYTES, robotsCheck });
    // robots.txt said no: leave the site alone.
    if (!pg.ok && pg.reason === "robots.txt disallows") return { img: null, passing: false };
    if (pg.ok || pg.kind !== "failed" || (await fav).ok || host === hosts.at(-1)) {
      page = pg.ok ? pg : null;
      origin = pg.ok ? new URL(pg.url).origin : at;
      favicon = fav;
      // A site that answered is judged on what it says now; one that didn't keeps every host's passing failure.
      if (pg.ok) trouble = [];
      else trouble.push(pg.reason);
      break;
    }
    trouble.push(pg.reason);
  }
  if (!origin || !favicon) return { img: null, passing: false };
  const base = page ? page.url : `${origin}/`;

  const mine = (c: IconCandidate) => ownSite(c.url, domain);
  // What the homepage itself declares may also sit on the brand's own asset domain (brandAsset); manifests stay same-site.
  const declared = (c: IconCandidate) => mine(c) || brandAsset(c.url, domain);
  // A website builder's file host: only the exact address the homepage names (builderAsset), never a guess.
  const fromBuilder = (c: IconCandidate) => builderAsset(c.url, o.allow);
  const named = page ? [...iconCandidates(page.html, base), ...ldLogos(page.html, base)] : [];
  const found: IconCandidate[] = [...named.filter(declared), ...named.filter((c) => !declared(c) && fromBuilder(c))];
  // No link that says GOOD_PX or more (or an SVG): the site's web app manifest (the one it links, else the usual names).
  if (!found.some((c) => c.size >= GOOD_PX || (c.svg && c.from !== "ld")) && Date.now() < deadline) {
    const linked = page ? manifestLink(page.html, base) : null;
    const manifests = linked ? [linked].filter((u) => ownSite(u, domain)) : MANIFEST_GUESSES.map((p) => `${origin}${p}`);
    for (const m of manifests) {
      const r = await fetchJsonAt(m, { ...timed(), maxBytes: MANIFEST_BYTES, robotsCheck });
      if (!r.ok) {
        if (PASSING.test(r.reason)) trouble.push(r.reason);
        continue;
      }
      found.push(...manifestIcons(r.json, r.url).filter((c) => mine(c) || fromBuilder(c)));
      break;
    }
  }
  const ordered = found.map((c, order) => ({ c, order })).sort((a, b) => rank(b.c) - rank(a.c) || a.order - b.order).map((x) => x.c);
  // Nothing large on offer: the address iOS asks every site for. /favicon.ico is already on its way.
  if (!ordered.some((c) => c.size >= GOOD_PX || c.svg)) ordered.push({ url: `${origin}/apple-touch-icon.png`, size: 0, from: "guess" });
  const faviconUrls = new Set([`${origin}/favicon.ico`, ...hosts.map((h) => `${originOf(h)}/favicon.ico`)]);
  const urls = [...new Set(ordered.map((c) => c.url))].filter((u) => !faviconUrls.has(u)).slice(0, ICON_TRIES - 1);

  /** An image read, judged: its icon and width (an SVG counts as large), or null. */
  const judge = (r: ImageAnswer): { img: Img; w: number } | null => {
    if (!r.ok) {
      if (PASSING.test(r.reason)) trouble.push(r.reason);
      return null;
    }
    if (r.type === "image/svg+xml") {
      const img = safeSvg(r.bytes, domain);
      return img ? { img, w: 256 } : null;
    }
    const type = TYPES[r.type.toLowerCase()];
    if (!type) return null;
    const size = imageSize(r.bytes);
    // A 1px spacer or a broken header is no icon, and a wide wordmark is no icon for a square tile.
    if (size && (size.w < 16 || size.h < 16)) return null;
    if (size && Math.max(size.w / size.h, size.h / size.w) > MAX_ASPECT) return null;
    const body = r.bytes.buffer.slice(r.bytes.byteOffset, r.bytes.byteOffset + r.bytes.byteLength) as ArrayBuffer;
    return { img: { body, type }, w: size?.w ?? 16 };
  };
  let best: { img: Img; w: number } | null = null;
  for (const url of urls) {
    if (Date.now() >= deadline) {
      outOfTime = true;
      break;
    }
    const got = judge(await imageAt(url));
    if (got && got.w >= GOOD_PX) return { img: got.img, passing: false };
    if (got && (!best || got.w > best.w)) best = got;
  }
  const fav = judge(await favicon);
  if (fav && (!best || fav.w > best.w)) best = fav;
  if (best) return { img: best.img, passing: false };
  return { img: null, passing: outOfTime || trouble.some((t) => PASSING.test(t)) };
}

function remember(domain: string, kept: Kept) {
  const old = memory.get(domain);
  if (old) {
    memoryBytes -= old.img?.body.byteLength ?? 0;
    memory.delete(domain);
  }
  memory.set(domain, kept);
  memoryBytes += kept.img?.body.byteLength ?? 0;
  // Oldest first (a Map keeps the order things went in).
  for (const [k, v] of memory) {
    if (memoryBytes <= CACHE_BYTES && memory.size <= CACHE_ENTRIES) break;
    memory.delete(k);
    memoryBytes -= v.img?.body.byteLength ?? 0;
  }
}

async function readDisk(domain: string): Promise<Kept | null> {
  try {
    const j = parseOwn(await fs.readFile(fileOf(domain), "utf8")) as { domain?: string; at?: string; type?: string; b64?: string; rules?: number };
    if (j.domain !== domain || !j.at) return null;
    const at = Date.parse(j.at);
    if (!Number.isFinite(at)) return null;
    // A miss found under older rules is asked again now (the newer rules look in more places); a found icon stays.
    if (!j.b64 || !j.type || !Object.values(TYPES).includes(j.type)) return { at: (j.rules ?? 1) < ICON_RULES ? 0 : at, img: null };
    const buf = Buffer.from(j.b64, "base64");
    if (!buf.length || buf.length > MAX_BYTES) return { at, img: null };
    return { at, img: { body: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, type: j.type } };
  } catch {
    return null;
  }
}

async function writeDisk(domain: string, kept: Kept): Promise<void> {
  try {
    await fs.mkdir(iconDir(), { recursive: true });
    const file = fileOf(domain);
    const json = JSON.stringify({ domain, at: new Date(kept.at).toISOString(), rules: ICON_RULES, ...(kept.img ? { type: kept.img.type, b64: Buffer.from(kept.img.body).toString("base64") } : {}) });
    await fs.writeFile(`${file}.tmp`, json, "utf8");
    await fs.rename(`${file}.tmp`, file);
  } catch {
    /* the cache is best-effort */
  }
}

const fresh = (k: Kept, nowMs: number) => nowMs - k.at < (k.img ? HIT_MS : k.soft ? SOFT_MS : MISS_MS);

/** Wait for one of the FETCH_AT_ONCE places. False when too many are waiting already. */
function slot(): Promise<boolean> {
  if (running < FETCH_AT_ONCE) {
    running++;
    return Promise.resolve(true);
  }
  if (waiting.length >= QUEUE_MAX) return Promise.resolve(false);
  return new Promise((done) => waiting.push(() => (running++, done(true))));
}
function release() {
  running--;
  waiting.shift()?.();
}

/** The answer when the queue was full: not kept, so it is tried again later. */
export const BUSY = Symbol("busy");
/** No icon this time, for a reason that may pass (Lookup.passing): "no logo", never kept by the browser, asked again after SOFT_MS. */
export const RETRY_LATER = Symbol("retry later");

/**
 * A domain's icon: from memory, else the data volume, else the company's own site (unless
 * RN_LOGO_LOOKUP=off), kept either way. An old answer is still used when the site can't be asked.
 * A miss that may be passing is RETRY_LATER, kept in memory for SOFT_MS and never on the volume.
 * `opts`: how the site is read (lib/serviceIcon.ts passes its test server's on a test server); by default iconTest's.
 */
export async function logoImage(domain: string, nowMs = Date.now(), opts?: FetchOpts): Promise<Img | null | typeof BUSY | typeof RETRY_LATER> {
  const hit = memory.get(domain);
  if (hit && fresh(hit, nowMs)) return hit.soft ? RETRY_LATER : hit.img;
  const running0 = inFlight.get(domain);
  if (running0) return running0;
  const disk = (hit && !hit.soft ? hit : null) ?? (await readDisk(domain));
  if (disk && (fresh(disk, nowMs) || lookupOff())) {
    remember(domain, disk);
    return disk.img;
  }
  if (lookupOff()) return null;
  if (!(await slot())) return disk?.img ?? BUSY;
  const p = (async (): Promise<Img | null | typeof RETRY_LATER> => {
    try {
      const { img, passing } = await lookupSiteIcon(domain, opts);
      if (!img && passing) {
        // A passing failure is no answer: an icon kept from before stays (asked again after SOFT_MS), else "ask later".
        if (disk?.img) {
          remember(domain, { at: Date.now() - HIT_MS + SOFT_MS, img: disk.img });
          return disk.img;
        }
        remember(domain, { at: Date.now(), img: null, soft: true });
        return RETRY_LATER;
      }
      // A site that sends nothing this time keeps the icon it had.
      const kept: Kept = { at: Date.now(), img: img ?? disk?.img ?? null };
      remember(domain, kept);
      await writeDisk(domain, kept);
      return kept.img;
    } finally {
      release();
    }
  })().finally(() => inFlight.delete(domain));
  inFlight.set(domain, p);
  return p;
}

/** Tests: forget what memory holds (the volume's copies stay). */
export function forgetIcons(): void {
  memory.clear();
  memoryBytes = 0;
}

/**
 * No logo: 204, no body. Most companies have none, and a 404 for each one fills the browser's
 * console with errors; the page draws the company's tile instead (CompanyLogo, app/ui/shared.tsx).
 * `keep`: the answer is final for an hour (a busy moment is not).
 */
export const NO_LOGO = (keep: boolean) => new Response(null, { status: 204, headers: { "cache-control": keep ? "public, max-age=3600" : "no-store" } });

/** A 1 by 1 transparent GIF: "no logo" in a form an <img> loads cleanly. */
const BLANK_GIF = Uint8Array.from(Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"));
/**
 * No logo, for the page's own <img> and SVG <image> (Sec-Fetch-Dest: image): Chromium logs a 204 to an image as a
 * failed request, so the picture gets a 1 by 1 transparent GIF instead, which loads, and the image layer (CompanyLogo,
 * TileLogo: a picture under 16 px wide is no logo) draws the initial tile. The same caching as the 204; any other
 * caller (a fetch, a test) still gets the 204. An email's picture (?mail=1) gets the 204 too: the mail app then shows the
 * alt text, the company's letters on its tile (lib/emailArt.ts mailTile), where the blank picture would show an empty one.
 */
export const noLogoFor = (req: Request, keep: boolean): Response =>
  req.headers.get("sec-fetch-dest") === "image" && !/[?&]mail=1\b/.test(req.url)
    ? new Response(BLANK_GIF.slice(0), {
        status: 200,
        headers: { "content-type": "image/gif", "content-length": String(BLANK_GIF.byteLength), "cache-control": keep ? "public, max-age=3600" : "no-store", "x-logo": "none", "x-content-type-options": "nosniff" },
      })
    : NO_LOGO(keep);

/**
 * An icon as we send it: the bytes and our own headers only (never the site's), kept by browsers for a day. An SVG (only
 * ever one safeSvg passed) runs nothing even when opened on its own: its policy allows inline styles and nothing else,
 * in a sandbox.
 */
export function iconResponse(img: Img): Response {
  return new Response(img.body.slice(0), {
    status: 200,
    headers: {
      "content-type": img.type,
      "content-length": String(img.body.byteLength),
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
      "content-security-policy": img.type === "image/svg+xml" ? "default-src 'none'; style-src 'unsafe-inline'; sandbox" : "default-src 'none'; sandbox",
      // The card on Revenue Nomad's page (lib/card, RN_CARD) shows these logos from another site; without it only Merlin's own pages do.
      "cross-origin-resource-policy": process.env.RN_CARD === "1" ? "cross-origin" : "same-origin",
    },
  });
}

/**
 * "Still looking, ask again": a look-up that has not answered within WAIT_MS (it goes on), or a full queue. Never kept.
 * A 429 with Retry-After, not a 503: the page asks again the same way (app/ui/shared.tsx logoFailed reads both), and a
 * logo still on its way is no server error (production's 5xx were mostly these, 2026-12-20).
 */
const askAgain = (seconds: number) => new Response(null, { status: 429, headers: { "retry-after": String(seconds), "cache-control": "no-store" } });

/** `p`, or PENDING when it has not settled within `ms` (it goes on). */
const PENDING = Symbol("pending");
function within<T>(p: Promise<T>, ms: number): Promise<T | typeof PENDING> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<typeof PENDING>((done) => (timer = setTimeout(() => done(PENDING), ms)))]).finally(() => clearTimeout(timer));
}

/** The answer to GET /api/logo/<id>: the image, no logo (noLogoFor: a blank GIF to a picture, else a 204), or a 429 past the per-address limit. */
export async function logoResponse(req: Request, publicId: string): Promise<Response> {
  // Whatever goes wrong finding a logo, the page draws the company's tile: a logo is never a server error.
  try {
    return await logoAnswer(req, publicId);
  } catch {
    return noLogoFor(req, false);
  }
}
/** The answer to GET /api/logo/site/<website>: the same for a website a signed-in member named. A job board or a shared host has no company's logo. */
export async function siteLogoResponse(req: Request, raw: string, member: boolean): Promise<Response> {
  const host = member && raw.length <= 100 ? hostOf(raw) : null;
  try {
    if (!host || isSharedHost(host)) return noLogoFor(req, false);
    return await answerFor(req, () => Promise.resolve(host), SITE_LOGO_PER_MINUTE, "logosite");
  } catch {
    return noLogoFor(req, false);
  }
}
const logoAnswer = (req: Request, publicId: string): Promise<Response> =>
  answerFor(req, async () => (publicId.startsWith(PREVIEW_LOGO_PREFIX) ? (await import("./preview")).previewLogoDomain(publicId) : logoDomain(publicId)), LOGO_PER_MINUTE, "logo");
async function answerFor(req: Request, of: () => Promise<string | null>, perMinute: number, what: string): Promise<Response> {
  if (limited(`${what}:${clientIp(req)}`, perMinute, 60_000)) return new Response(null, { status: 429, headers: { "retry-after": "60", "cache-control": "no-store" } });
  const domain = await of();
  const img = domain ? await within(logoImage(domain), iconTest.waitMs ?? WAIT_MS) : null;
  // Busy, or still looking, is not "no logo": a 429 the page asks again shortly (app/ui/shared.tsx logoFailed), never cached.
  if (img === BUSY || img === PENDING) return askAgain(img === BUSY ? 2 : 1);
  // No logo this time for a reason that may pass: the tile, not kept by the browser, asked again on a later visit.
  if (img === RETRY_LATER) return noLogoFor(req, false);
  if (!img) return noLogoFor(req, true);
  return iconResponse(img);
}

/**
 * For the owner's accuracy report (app/api/admin/accuracy): of these domains, each one's company counted: how many have an icon kept (in memory or
 * on the volume), how many were looked up and have none, and how many were never looked up yet. Counts only; nothing
 * is fetched.
 */
export async function logoCounts(domains: string[]): Promise<{ found: number; none: number; notYet: number }> {
  const out = { found: 0, none: 0, notYet: 0 };
  const seen = new Map<string, Kept | null>();
  for (const d of domains) {
    if (!seen.has(d)) seen.set(d, memory.get(d) ?? (await readDisk(d)));
    const k = seen.get(d);
    if (!k) out.notYet++;
    else if (k.img) out.found++;
    else if (k.soft) out.notYet++;
    else out.none++;
  }
  return out;
}
