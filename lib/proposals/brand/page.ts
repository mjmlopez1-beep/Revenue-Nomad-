/**
 * What a company's home page says of its brand: its name, the pictures that may be its logo (and why each may be), its tab icon,
 * the colors of its buttons and its style sheet, its letters and its corners. Pure: the page and its style sheets come in as
 * text (./read.ts fetches them), and nothing here decides (./judge.ts does).
 *
 * Everything read is data from a stranger's website: the markup is scanned by ./markup.ts, an SVG is rebuilt by ./svg.ts, and
 * an address found here is fetched only under lib/about/fetch.ts's rules. What the page says about an element (a class, a label)
 * is cut to a length no honest one passes, what stands above an element is worked out once for each, and the rest is counted
 * (./fuel.ts).
 */
import { pageJunk } from "../../about/extract";
import { registrable } from "../../about/fetch";
import { parseOwn } from "../../ownKeys";
import { apart, chroma, lum } from "./color";
import { classesOf, cssColor, lengthOf, sheetOf, Styles, type Sheet } from "./css";
import { spend } from "./fuel";
import { above, find, isEl, parse, walk, words, type El } from "./markup";
import { cleanSvg, type CleanSvg } from "./svg";

/** A picture that may be the company's logo. */
export interface Lead {
  /** Its address (whole, or a picture as data), or the drawing itself when it is in the page. */
  src?: string;
  svg?: CleanSvg;
  /** It links to the company's own home page. */
  home: boolean;
  /** Its words or its file name carry the company's name. */
  named: boolean;
  /** The site names it as its logo in the data it gives search engines. */
  org: boolean;
  /** It stands in the page's top bar, and the page calls it a logo. */
  header: boolean;
  logoish: boolean;
  /** Its name says it is something else: an icon, a badge, a partner's or a customer's logo. */
  icon: boolean;
  other: boolean;
  /** Its place among the page's pictures. */
  order: number;
  /** What the page says it is: its alt text, its label. */
  words?: string;
}
/** A color the site uses, and what for. The most telling first. */
export interface Ui {
  hex: string;
  as: "primary" | "accent" | "secondary" | "button" | "link" | "theme" | "part" | "head";
  /** The value a website builder or a kit comes with when nobody chose a color. */
  stock?: boolean;
  /** How often it is used, the top of the page and the buttons that matter counting double. */
  n?: number;
}
export interface Letter {
  /** The font-family value as the style sheet has it. */
  font: string;
  size: number | null;
}
export interface PageRead {
  url: string;
  name: string | null;
  /** Its title and the names it gives itself, as written. */
  says: string[];
  /** What the company may be called, small letters and digits only. */
  calls: string[];
  /** Its name stands in plain letters where a logo would be. */
  wordmark: boolean;
  leads: Lead[];
  icons: string[];
  colors: Ui[];
  text: string | null;
  ground: string | null;
  head: Letter | null;
  sub: Letter | null;
  body: string | null;
  /** The corners of its buttons, in pixels. */
  radius: number | null;
  /** Why this is no home page ("parked domain", "bot challenge"), or null. */
  junk: string | null;
  /** Hardly a word on it: drawn by scripts this read does not run, or all pictures. */
  thin: boolean;
}

/* ---------- names ---------- */

export const plain = (s: string): string => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "");
const LEGAL = /[\s,]+(incorporated|inc|llc|l\.l\.c|ltd|limited|corp|corporation|company|co|plc|pllc|p\.?c|gmbh|llp|lp|pa)\.?$/i;
/** A company's name is never longer than this. */
const NAME_MOST = 160;
/** A name without its "Inc.", twice: "Larkfield Energy Co., Inc.". */
const bare = (n: string) => n.slice(0, NAME_MOST).replace(LEGAL, "").replace(LEGAL, "");
const COMMON = new Set("the first american national united general global advanced premier professional north south east west central northern southern eastern western city county state family community great best your home smart digital modern total complete summit allied associated superior quality precision integrated innovative dental health medical care legal construction logistics school academy group services solutions systems software company technologies technology partners manufacturing industries international".split(" "));
/** What is added round a name to get a web address nobody had: "getlarkfield", "larkfieldhq". */
const ROUND = [/^(get|try|use|go|join|my|the|hello|with|we|meet|team|visit|shop|call)(?=[a-z0-9]{4})/, /(?<=[a-z0-9]{4})(hq|app|inc|llc|usa|us|co|corp|group|online|team|labs|io|ai|tech|software|company|systems|solutions|services)$/];
/** Everything a company may be called, from its address and the names its site gives. */
export function callsOf(domain: string, names: (string | null)[]): string[] {
  const out = new Set<string>();
  const stem = plain(registrable(domain).split(".")[0]);
  if (stem) out.add(stem);
  let s = stem;
  for (const re of ROUND) s = s.replace(re, "");
  if (s.length >= 4) out.add(s);
  for (const n of names) {
    if (!n) continue;
    const t = bare(n);
    const p = plain(t);
    if (p.length >= 2 && p.length <= 40) out.add(p);
    // Its first telling word, when the address starts with it too ("Larkfield" of Larkfield Energy at larkfieldenergy.example).
    const w = t.split(/[\s&,/-]+/).map(plain).filter((x) => x && x !== "the")[0];
    if (w && w.length >= 4 && !COMMON.has(w) && stem.includes(w)) out.add(w);
  }
  return [...out];
}
/** Takes its own name out of a label, however it is written: "Dunmere Carriers" is not a carrier's logo on its own site. */
export function lessName(calls: readonly string[]): (label: string) => string {
  const long = calls.filter((c) => c.length >= 4).sort((a, b) => b.length - a.length);
  if (!long.length) return (label) => label;
  const re = new RegExp(long.map((c) => [...c].join("[^a-z0-9]{0,3}")).join("|"), "gi");
  return (label) => label.replace(re, " ");
}
/** Do these words carry one of its names? A short one (three letters or fewer) must stand alone. */
export function carries(label: string, calls: readonly string[]): boolean {
  const n = plain(label);
  if (!n) return false;
  const alone = label.toLowerCase().split(/[^a-z0-9]+/);
  return calls.some((c) => (c.length >= 4 ? n.includes(c) : alone.includes(c)));
}

/** Words that say what a company does, not which one it is, one or many of them. */
const KINDS = new Set([...COMMON, ..."academies agency air auto bank brand capital care center centre charter church clinic cloud college companies company conditioning consulting cooling data design digital electric electrical energy engineering equipment farm finance financial food foundation freight heating holding home hospital hotel industrial insurance lab logistics management marketing material mechanical media motor network online physical plumbing power product property properties restaurant roofing sales school security solar solutions store studio supply technologies therapy transport trucking university usa water world".split(" ")]);
const kind = (w: string) => KINDS.has(w) || KINDS.has(w.replace(/s$/, ""));
const caps = (n: string) => n.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toLowerCase()).join("");
/**
 * Is this website that of the company the member calls `name`? Its address agrees ("larkfieldenergy", "getlarkfield", "le"), or
 * `on`, the name its own page gives, does. A website named in a call is as often a tool they use, or the link the call was on.
 */
export function itsSite(name: string, domain: string, on: string | null): boolean {
  const same = (a: string, b: string): boolean => {
    const [p, q] = [a, b].map((x) => plain(bare(x)));
    if (!p || !q) return false;
    const words = bare(a).split(/[\s&,/+-]+/).map(plain).filter((w) => w.length >= 4 && !kind(w));
    return p === q || (caps(a).length >= 2 && caps(a) === q) || (p.length >= 4 && !kind(p) && q.includes(p)) || words.some((w) => q.startsWith(w) || (w.length >= 5 && q.includes(w)));
  };
  const labels = domain.toLowerCase().split(".").slice(0, -1).filter((l) => !/^(www|com?|org|net|ac|gov|edu)$/.test(l));
  const calls = [domain, ...labels, ...labels.map((l) => ROUND.reduce((s, re) => s.replace(re, ""), plain(l))).filter((l) => l.length >= 4)];
  return [...calls, ...(on ? [on] : [])].some((x) => same(name, x) || same(x, name));
}

const BLAND = /^(home|homepage|home ?page|welcome|official (web)?site|index|main|untitled|website|my (web)?site|blog|new home|landing( page)?|just another wordpress site|front ?page|menu)$/i;
/** The company's name as its own site writes it, or null. */
function nameOf(root: El, ld: Ld, domain: string): string | null {
  const meta = (k: string) => find(root, (e) => e.tag === "meta" && (e.at.property ?? e.at.name ?? "").toLowerCase() === k)?.at.content?.trim() || null;
  const stem = plain(registrable(domain).split(".")[0]);
  const ok = (n: string | null | undefined): string | null => {
    const t = (n ?? "").replace(/\s+/g, " ").replace(/[®™©]/g, "").trim();
    return t.length >= 2 && t.length <= 60 && !BLAND.test(t) && !/^https?:/i.test(t) && !/[<>{}]/.test(t) ? t : null;
  };
  const near = (n: string) => {
    const p = plain(n.replace(LEGAL, ""));
    const caps = n.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toLowerCase()).join("");
    const first = plain(n.split(/\s/)[0]);
    return !!p && (stem.includes(p) || p.includes(stem) || (caps.length >= 2 && stem.startsWith(caps)) || (first.length >= 4 && stem.includes(first)));
  };
  const title = words(find(root, (e) => e.tag === "title") ?? root, 300);
  // A site maker writes its own code there too, so what an app is called counts when the address or the title says it as well.
  const app = (k: string) => {
    const n = ok(meta(k));
    return n && (near(n) || title.toLowerCase().includes(n.toLowerCase())) ? n : null;
  };
  const site = [ok(meta("og:site_name")), app("application-name"), ...ld.names.map(ok), app("apple-mobile-web-app-title")].filter((x): x is string => !!x);
  const parts = title.split(/\s+[|·•–—:-]+\s+|\s*[|]\s*|:\s+/).map(ok).filter((x): x is string => !!x);
  const tidy = (n: string) => (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(n) ? null : n.replace(LEGAL, "").trim());
  // One that agrees with the address wins, wherever it stands; else what the site says it is called; else the title's shortest part.
  const pick =
    site.find((n) => near(n) && tidy(n)) ??
    parts.filter((n) => near(n) && n.split(" ").length <= 6 && tidy(n)).sort((a, b) => a.length - b.length)[0] ??
    site.find((n) => tidy(n)) ??
    (parts.length > 1 ? [...parts].sort((a, b) => a.length - b.length).find((n) => n.split(" ").length <= 5) : null);
  return pick ? tidy(pick) : null;
}

/** Its title and the names it gives itself, for ./whose.ts. */
function saysOf(root: El, ld: Ld): string[] {
  const out = [words(find(root, (e) => e.tag === "title" && !!e.up && e.up.tag !== "svg") ?? root, 300)];
  for (const e of walk(root)) if (e.tag === "meta" && /^(og:site_name|application-name|apple-mobile-web-app-title)$/i.test(e.at.property ?? e.at.name ?? "") && e.at.content) out.push(e.at.content);
  return [...new Set([...out, ...ld.names].map((t) => t.replace(/\s+/g, " ").trim().slice(0, NAME_MOST)).filter(Boolean))].slice(0, 8);
}

/* ---------- what it tells search engines ---------- */

interface Ld {
  names: string[];
  logos: string[];
}
function ldOf(root: El): Ld {
  const out: Ld = { names: [], logos: [] };
  const urlOf = (v: unknown, d = 0): string | null => {
    if (typeof v === "string") return v.trim();
    if (d > 3 || !v || typeof v !== "object") return null;
    if (Array.isArray(v)) return v.map((x) => urlOf(x, d + 1)).find(Boolean) ?? null;
    const o = v as Record<string, unknown>;
    return urlOf(o.url ?? o.contentUrl ?? null, d + 1);
  };
  let seen = 0;
  const go = (v: unknown, d: number) => {
    if (!v || typeof v !== "object" || d > 6 || ++seen > 500) return;
    if (Array.isArray(v)) return v.forEach((x) => go(x, d + 1));
    const o = v as Record<string, unknown>;
    const types = ([] as unknown[]).concat(o["@type"] ?? []).map(String);
    if (types.some((t) => /(Organization|Corporation|Company|Business|Store|Agency|Brand|School|Dentist|Attorney|Physician|Clinic|Service|Contractor|WebSite)$/i.test(t)) && !/product|review/i.test(types.join())) {
      if (typeof o.name === "string") out.names.push(o.name.trim().slice(0, NAME_MOST));
      const u = urlOf(o.logo);
      if (u) out.logos.push(u);
    }
    for (const k of ["@graph", "publisher", "brand", "parentOrganization", "mainEntity", "isPartOf", "about"]) if (Object.hasOwn(o, k)) go(o[k], d + 1);
  };
  for (const s of walk(root)) {
    if (s.tag !== "script" || !/ld\+json/i.test(s.at.type ?? "")) continue;
    try {
      go(parseOwn(s.kids.join("").trim()), 0);
    } catch {
      /* a broken block says nothing */
    }
  }
  return out;
}

/* ---------- the page and its style sheets ---------- */

export interface Open {
  root: El;
  url: URL;
  /** Where its own relative addresses start (a <base> can move it). */
  from: URL;
  /** Its style sheets in page order: an address to read, or the text itself. */
  sheets: ({ href: string } | { text: string })[];
}
/** The most style sheets worth reading. */
export const SHEETS_MOST = 8;
/** The most links to one, and styles written in the page, that are looked at at all. */
const LINKS_MOST = 400;
/** Sheets that say nothing of the brand: icon fonts, sliders, forms, plug-ins, cookie bars. */
const DULL = /font-?awesome|dashicons|(^|[/.-])icons?([/.-]|$)|swiper|slick|splide|owl\.|cookie|consent|gravity|contact-form|wp-includes|block-library|jquery|animate|lightbox|fancybox|popup|emoji|recaptcha|intl-tel|leaflet|mapbox|print|reviews?|chat|fonts\.(googleapis|gstatic)|datepicker|select2|calendar|video-js|aos\.|\/plugins\/(?!elementor|bb-|fusion|divi|js_composer|oxygen|bricks|beaver)/i;
const TELLING = /uploads\/(elementor|bb-plugin|oxygen|avada|fusion|bricks)|\/themes?\/|global|main|style|custom|theme|brand|site|app\.|index|webflow|shared|bundle/i;
export function openPage(html: string, url: string): Open {
  const root = parse(html);
  const u = new URL(url);
  const base = find(root, (e) => e.tag === "base" && !!e.at.href);
  let from = u;
  try {
    if (base) from = new URL(base.at.href, u);
  } catch {
    /* a broken base is no base */
  }
  const sheets: Open["sheets"] = [];
  const seen = new Set<string>();
  for (const e of walk(root)) {
    if (sheets.length >= LINKS_MOST) break;
    if (e.tag === "style") {
      if (!/print/i.test(e.at.media ?? "")) sheets.push({ text: e.kids.join("") });
      continue;
    }
    if (e.tag !== "link" || !e.at.href) continue;
    const rel = e.at.rel ?? "";
    const sheet = /(^|\s)stylesheet(\s|$)/i.test(rel) || (/preload/i.test(rel) && /^style$/i.test(e.at.as ?? ""));
    // A sheet marked "print" that turns itself on when it is in is a site's way to load it late.
    if (!sheet || (/^print$/i.test(e.at.media ?? "") && !e.at.onload) || /dark/i.test(e.at.media ?? "")) continue;
    const href = whole(e.at.href, from);
    if (!href || seen.has(href)) continue;
    seen.add(href);
    sheets.push({ href });
  }
  // Too many to read: the ones that sound like the site's own, kept in their order.
  const own = registrable(u.hostname);
  const links = sheets
    .filter((s): s is { href: string } => "href" in s)
    .map((s) => ({ s, dull: DULL.test(s.href), worth: (DULL.test(s.href) ? -4 : 0) + (TELLING.test(s.href) ? 2 : 0) + (siteOf(s.href) === own ? 1 : 0) }));
  const keep = new Set<object>(links.filter((x) => !x.dull || links.length <= 3).sort((a, b) => b.worth - a.worth).slice(0, SHEETS_MOST).map((x) => x.s));
  return { root, url: u, from, sheets: sheets.filter((s) => !("href" in s) || keep.has(s)) };
}
const siteOf = (h: string) => {
  try {
    return registrable(new URL(h).hostname);
  } catch {
    return "";
  }
};
/** An address made whole. http(s) only. */
const whole = (href: string, base: URL): string | null => {
  try {
    const u = new URL(href.trim(), base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
};

/** A link that stays where it is ("#menu", "https://larkfield.example/#"): a button in a link's clothes, never the way home. */
export function staysHere(href: string | undefined, page: URL): boolean {
  const h = (href ?? "").trim();
  if (!h || h[0] === "#" || /^javascript:/i.test(h)) return true;
  if (!h.includes("#")) return false;
  try {
    const u = new URL(h, page);
    const p = u.pathname.replace(/\/+$/, "");
    return u.hostname === page.hostname && (p === "" || p === page.pathname.replace(/\/+$/, ""));
  } catch {
    return false;
  }
}
/** Does this link go to the page's own front door? */
export function isHome(href: string | undefined, page: URL): boolean {
  const h = (href ?? "").trim();
  if (!h || staysHere(h, page) || /^(mailto|tel|sms|data):/i.test(h)) return false;
  let u: URL;
  try {
    u = new URL(h, page);
  } catch {
    return false;
  }
  const bare = (x: string) => x.toLowerCase().replace(/^www\./, "");
  if (bare(u.hostname) !== bare(page.hostname) && bare(u.hostname) !== registrable(page.hostname)) return false;
  const p = u.pathname.replace(/\/+$/, "").toLowerCase();
  if (p === "") return true;
  if (p === page.pathname.replace(/\/+$/, "").toLowerCase()) return true;
  return /^\/(home|home-?page|index(\.\w{2,5})?|default\.aspx?|[a-z]{2}([-_][a-z]{2,4})?)(\/home)?$/.test(p);
}

/* ---------- colors nobody chose ---------- */

/** What WordPress, Bootstrap, Elementor, Divi, Astra, Webflow, tab icon makers and the like come with. */
const STOCK = new Set(
  "#0d6efd #007bff #6610f2 #6f42c1 #e83e8c #d63384 #dc3545 #fd7e14 #ffc107 #28a745 #198754 #20c997 #17a2b8 #0dcaf0 #6c757d #6ec1e4 #54595f #7a7a7a #61ce70 #2ea3f2 #3898ec #0170b9 #046bd2 #045cb4 #1e73be #32373c #cf2e2e #ff6900 #fcb900 #7bdcb5 #00d084 #8ed1fc #0693e3 #abb8c3 #eb144c #f78da7 #9900ef #9b51e0 #0073aa #007cba #2271b1 #da532c #2b5797 #603cba #00aba9 #b91d47 #ffc40d #9f00a7 #5bbad5 #337ab7 #5cb85c #5bc0de #f0ad4e #d9534f #0274be #428bca #1abc9c #0000ee #551a8b #cc3366 #69727d #4a90e2 #116dff #1863dc #3860be #1d4ed8 #2563eb #3b82f6 #4f46e5 #6366f1 #005a87 #006ba1 #3858e9 #2145e6 #183ad6 #007aff #b8860b".split(" "),
);
export const isStock = (hex: string): boolean => STOCK.has(hex);

/* ---------- reading it ---------- */

const LOGOISH = /logo|brand|wordmark|site-?title|site-?identity|masthead/i;
const ICON = /favicon|touch-?icon|webclip|(^|[^a-z])(icon|ico)s?([^a-z]|$)/i;
export const NOT_LOGO = /favicon|touch-?icon|webclip|(^|[^a-z])(icon|ico|home|house|arrow|chevron|menu|hamburger|burger|search|close|cart|bag|phone|tel|mail|email|flag|play|star|check|bullet|globe|user|account|login|caret|dropdown|toggle|spinner|loader|loading|sprite|avatar|share|pin|map|calendar|clock|quote)s?([^a-z]|$)/i;
export const OTHERS = /partner|client|customer|award|badge|certif|accredit|member(ship)?s?\b|trusted|trust-|as-?seen|featured-?in|press|payment|visa|mastercard|amex|paypal|review|rating|testimonial|google|facebook|linkedin|instagram|twitter|youtube|tiktok|app-?store|play-?store|bbb|sponsor|integration|insurance|carrier|marquee|logo-?(wall|cloud|grid|strip|carousel|slider|list|ticker|garden|farm)|logos/i;
/** What a page calls the part that shows other firms' logos. Looked for further up than the words above, so only words that mean it. */
const THEIR_ROW = /partner|client|customer|awards?\b|certif|accredit|trusted|as-?seen|featured-?in|testimonial|sponsor|marquee|carousel|logo-?(wall|cloud|grid|strip|row|slider|list|ticker|garden|farm)|logos/i;
const CONSENT = /cookie|consent|gdpr|onetrust|\bot-|\bcky-|\bcmp\b|osano|termly|iubenda|hs-eu|truste|cc-window|\bchat\b|live-?chat|chat-?(widget|box|bot)|intercom|\bdrift-/i;
const TOP_BAR = /(^|[\s_-])(site-?header|page-?header|header|navbar|nav-?bar|top-?bar|masthead|navigation|topnav|w-nav)([\s_-]|$)/i;
/** What an element calls itself: its classes and its id, as far as one written by hand goes. */
const nameish = (e: El) => `${(e.at.class ?? "").slice(0, 700)} ${(e.at.id ?? "").slice(0, 100)}`;
/** A label or a word on a picture, as far as anyone would read. */
const SAID_MOST = 300;
/** Is this so of an element, or of anything it stands in? Asked of every picture and every button, so worked out once for each. */
function passing(so: (e: El) => boolean): (e: El | null) => boolean {
  const known = new Map<El, boolean>();
  const is = (e: El | null): boolean => {
    if (!e) return false;
    let a = known.get(e);
    if (a === undefined) spend(20), known.set(e, (a = so(e) || is(e.up)));
    return a;
  };
  return is;
}
const isPage = (e: El) => e.tag === "body" || e.tag === "html";

/** The file's own name in an address, with what a picture service wraps round it taken off. */
export function fileOf(src: string): string {
  if (/^data:/i.test(src)) return "";
  let s = src;
  for (let k = 0; k < 2; k++) {
    const inner = /[?&](?:url|src|image)=([^&]+)/i.exec(s)?.[1];
    if (!inner) break;
    try {
      s = decodeURIComponent(inner);
    } catch {
      break;
    }
  }
  const p = s.split(/[?#]/)[0].split("/").filter(Boolean);
  let f = p[p.length - 1] ?? "";
  try {
    f = decodeURIComponent(f);
  } catch {
    /* as it is */
  }
  return f.replace(/\.(svg|png|jpe?g|webp|gif|avif|ico)$/i, "").slice(0, 160);
}
/** Nothing to see yet: what a page puts in an <img> until it is scrolled to. */
const blank = (s: string | undefined): boolean => !s || (/^data:image\/(gif|svg\+xml)[^,]*,/i.test(s) && s.length < 400) || /^(about:|#)/.test(s) || /(blank|spacer|placeholder|pixel|transparent)\.(gif|png|svg)/i.test(s);
/** The best picture of a srcset ("logo.png 1x, logo@2x.png 2x", "... 300w"): the largest no wider than 1000. */
const ofSet = (v: string | undefined): string | null => {
  if (!v) return null;
  const list = v
    .slice(0, 20_000)
    .split(/,\s+|,(?=https?:|\/)/)
    .map((x) => /^(\S+)(?:\s+([\d.]+)([wx]))?$/.exec(x.trim()))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ u: m[1], n: m[3] === "x" ? Number(m[2]) * 300 : Number(m[2] ?? 1) }));
  const fit = list.filter((x) => x.n <= 1000 && !/^data:/i.test(x.u)).sort((a, b) => b.n - a.n)[0] ?? list[0];
  return fit?.u ?? null;
};
/** The picture an <img> really shows, past lazy loading. */
function srcOf(img: El, page: URL): string | null {
  const a = img.at;
  const first = [a.src, a["data-src"], a["data-lazy-src"], a["data-original"], a["data-lazy"], a["data-orig-file"], a["data-image"]].find((s) => !blank(s));
  const whole_ = first && /\.svg(\?|#|$)|^data:image\/svg/i.test(first);
  const beside = img.up?.tag === "picture" ? img.up.kids.filter(isEl).find((s) => s.tag === "source")?.at : undefined;
  const best = whole_ ? first : ofSet(a.srcset ?? a["data-srcset"] ?? a["data-lazy-srcset"]) ?? first ?? ofSet(beside?.srcset ?? beside?.["data-srcset"]);
  if (!best || blank(best)) return null;
  return /^data:/i.test(best) ? best : whole(best, page);
}

/** The parts of a "font" shorthand: 'italic 700 2rem/1.2 "Name", serif'. */
const shorthand = (v: string): { size: number | null; font: string } | null => {
  const m = /(?:^|\s)((?:[\d.]+(?:px|r?em|pt|vw|%))|(?:(?:clamp|calc|min|max)\([^()]*\)))(?:\s*\/\s*[\w.%-]+)?\s+(.+)$/i.exec(v);
  return m ? { size: lengthOf(m[1]), font: m[2] } : null;
};
/** An element's letters: the nearest font named up the page, and its size. */
function letterOf(css: Styles, el: El): Letter | null {
  let font: string | null = null;
  let size: number | null = null;
  for (let x: El | null = el; x && x.tag !== "#root" && (!font || size === null); x = x.up) {
    const sh = css.own_(x, "font");
    const s = sh ? shorthand(sh) : null;
    if (!font) {
      const f = css.own_(x, "font-family") ?? s?.font ?? null;
      if (f && !/^(inherit|unset|initial|revert)$/i.test(f)) font = f;
    }
    if (size === null) {
      const v = css.own_(x, "font-size");
      if (v && !/inherit|unset/.test(v)) size = lengthOf(v);
      else if (s?.size) size = s.size;
      // A heading nobody sized is drawn at twice the text's size.
      else if (x === el && /^h[1-3]$/.test(x.tag)) size = x.tag === "h1" ? 32 : x.tag === "h2" ? 24 : 19;
    }
  }
  return font ? { font, size } : null;
}
/** Words a button that matters says. */
const ASKS = /\b(get|request|book|start|contact|schedule|demo|quote|call|try|learn|talk|sign ?up|apply|donate|shop|buy|join|enroll|visit|tour|consult|appointment|free)\b/i;

/** The most colors told apart on one page, and the most of its own named ones looked at. */
const COLORS_MOST = 300;

/** Reads a page to its end. */
export function readPage(o: Open, sheets: string[] | Sheet, domain: string, html = ""): PageRead {
  const steps = reading(o, sheets, domain, html);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}
/** The same in small steps, so whoever runs it can let others in between (./read.ts). */
export function* reading(o: Open, sheets: string[] | Sheet, domain: string, html = ""): Generator<void, PageRead> {
  const { root, url, from } = o;
  const css = new Styles(Array.isArray(sheets) ? sheetOf(sheets) : sheets);
  const ld = ldOf(root);
  const name = nameOf(root, ld, domain);
  const says = saysOf(root, ld);
  const calls = [...new Set([...callsOf(domain, [name, ...ld.names.slice(0, 2)]), ...callsOf(url.hostname, [name])])];
  yield;

  const ids = new Map<string, El>();
  const all: El[] = [];
  for (const e of walk(root)) {
    all.push(e);
    if (e.at.id && !ids.has(e.at.id)) ids.set(e.at.id, e);
  }
  const count = all.length || 1;
  yield;

  /* where a thing stands */
  const inFooter = passing((x) => x.tag === "footer" || /(^|[\s_-])footer([\s_-]|$)/i.test(nameish(x)));
  const inBar = passing((x) => x.tag === "header" || x.at.role === "banner" || (!isPage(x) && TOP_BAR.test(nameish(x))));
  const inHeader = (e: El) => inBar(e) && !inFooter(e);
  /** Inside a cookie notice or a chat box. The page itself may carry such a word ("cookies-not-set") and is not one. */
  const inNotice = passing((x) => !isPage(x) && CONSENT.test(nameish(x)));
  const inText = passing((x) => x.tag === "p" || x.tag === "main");
  const rows = new Map<El, boolean>();
  const isRow = (x: El): boolean => {
    let a = rows.get(x);
    if (a === undefined) spend(20), rows.set(x, (a = THEIR_ROW.test(nameish(x))));
    return a;
  };
  const inTheirRow = (e: El): boolean => {
    for (let x = e.up, k = 0; x && k < 8 && !/^(body|main|html)$/.test(x.tag); x = x.up, k++) {
      if (isRow(x)) return true;
      if (x.tag === "section") return false;
    }
    return false;
  };
  const links = new Map<El, El | null>();
  /** The link a thing is in, itself first. */
  const linkOf = (e: El | null): El | null => {
    if (!e) return null;
    let a = links.get(e);
    if (a === undefined) links.set(e, (a = e.tag === "a" && !!e.at.href ? e : linkOf(e.up)));
    return a;
  };

  /* logos */
  const leads: Lead[] = [];
  const have = new Set<string>();
  const less = lessName(calls);
  let order = 0;
  let wordmark = false;
  const add = (e: El, src: string | null, svg: CleanSvg | null, more: string) => {
    order++;
    spend(1_500);
    const round = linkOf(e);
    const link = round && !staysHere(round.at.href, url) ? round : null;
    const home = !!link && isHome(link.at.href, url);
    const near: string[] = [];
    for (let x: El | null = e, k = 0; x && k < 4 && x.tag !== "body" && x.tag !== "header"; x = x.up, k++) near.push(nameish(x));
    const file = src ? fileOf(src) : "";
    const alt = (e.at.alt ?? "").slice(0, SAID_MOST);
    const label = [alt, ...[e.at.title, e.at["aria-label"], more, round?.at["aria-label"], round?.at.title].map((x) => (x ?? "").slice(0, SAID_MOST))].filter(Boolean).join(" ");
    const header = inHeader(e);
    // The company's name in a file's folder says nothing: only the file's own name counts.
    const named = carries(label, calls) || carries(file, calls);
    const logoish = LOGOISH.test(`${near.join(" ")} ${label} ${file}`);
    // A row of customers often links each logo to nowhere, which is the same page: the way home clears only the header's and the named.
    const other = (OTHERS.test(less(`${file} ${alt} ${near.slice(0, 3).join(" ")}`)) || (!header && inTheirRow(e))) && !(home && (header || named));
    // "larkfield-logo-user-bar" is Larkfield's logo, wherever it is used. "larkfield-logo-icon" may be its sign alone.
    const itsLogo = /logo/i.test(file) && carries(file, calls);
    const icon = (itsLogo ? ICON : NOT_LOGO).test(`${less(file.replace(/logo[-_ ]?icon|icon[-_ ]?logo/gi, ""))} ${itsLogo ? "" : nameish(e)}`) && !(home && logoish);
    if (!(home || (named && !other) || (header && logoish))) return;
    // A link elsewhere is somebody else's logo, unless it carries the name.
    if (link && !home && !named) return;
    const key = src ?? svg!.svg;
    // The same drawing again (the phone's menu, then the header): the best reason it has anywhere is its reason.
    const was = have.has(key) ? leads.find((l) => (l.src ?? l.svg!.svg) === key) : null;
    if (was) {
      if (!other) (was.home ||= home), (was.named ||= named), (was.header ||= header), (was.logoish ||= logoish), (was.other = false), (was.icon &&= icon), (was.words ??= label.slice(0, NAME_MOST) || undefined);
      return;
    }
    if (have.has(key) || leads.length >= 14) return;
    have.add(key);
    leads.push({ ...(src ? { src } : { svg: svg! }), home, named, org: false, header, logoish, icon, other, order, ...(label ? { words: label.slice(0, NAME_MOST) } : {}) });
  };
  for (const e of all) {
    if (!(e.i & 31)) yield;
    const file = e.tag === "object" ? e.at.data : e.tag === "embed" ? e.at.src : undefined;
    if (e.tag === "img" || (e.tag === "input" && e.at.type === "image")) {
      const src = srcOf(e, from);
      if (src) add(e, src, null, "");
    } else if (file && /svg/i.test(`${e.at.type ?? ""}${file}`)) add(e, whole(file, from), null, "");
    else if (e.tag === "svg" && !above(e.up ?? root, (x) => x.tag === "svg")) {
      const link = linkOf(e);
      const title = find(e, (x) => x.tag === "title");
      const label = `${title ? title.kids.join("") : ""} ${e.at["aria-label"] ?? ""}`.slice(0, SAID_MOST);
      // Only a drawing with a reason to be a logo is worth cleaning: a page holds hundreds of small icons.
      const may = (link && isHome(link.at.href, url)) || carries(`${label} ${(link?.at["aria-label"] ?? "").slice(0, SAID_MOST)} ${(link?.at.title ?? "").slice(0, SAID_MOST)}`, calls) || (LOGOISH.test(`${nameish(e)} ${nameish(e.up ?? e)} ${label}`) && inHeader(e));
      if (!may) continue;
      const sprite = find(e, (x) => x.tag === "use" && /^[^#]+#/.test(x.at.href ?? x.at["xlink:href"] ?? ""));
      const far = sprite ? whole(sprite.at.href ?? sprite.at["xlink:href"], from) : null;
      if (far) add(e, far, null, label);
      else {
        const s = cleanSvg(e, { styles: css, color: css.color(e) ?? undefined, outside: (id) => ids.get(id) ?? null });
        if (s) add(e, null, s, label);
      }
    } else if ((e.tag === "a" && isHome(e.at.href, url)) || (LOGOISH.test(nameish(e)) && inHeader(e))) {
      // A logo painted as a background or a mask: on the link itself, or on one of the few empty parts inside it.
      let k = 0;
      for (const x of walk(e)) {
        if (k++ > 6) break;
        const src = css.painted(x)[0];
        const u = !src ? null : /^data:/i.test(src) ? src : whole(src, from);
        if (u) add(x, u, null, words(e, 80));
      }
    }
    if (!wordmark && e.tag === "a" && isHome(e.at.href, url) && !inFooter(e) && (inHeader(e) || e.i < count * 0.4)) {
      const t = words(e, 90);
      wordmark = t.length > 1 && t.length <= 60 && carries(t, calls) && !find(e, (x) => x.tag === "img" || x.tag === "svg");
    }
  }
  yield;
  // Three pictures or more that link home from the page's body, none with the company's name: other firms' logos with nowhere to go.
  const row = leads.filter((l) => l.home && !l.named && !l.header);
  if (row.length >= 3) for (const l of row) l.other = true;
  const meta = (k: string) => all.find((e) => e.tag === "meta" && (e.at.property ?? e.at.name ?? "").toLowerCase() === k)?.at.content;
  const told = [...ld.logos.slice(0, 20), meta("og:logo"), ...all.filter((e) => !!e.at.itemprop && /(^|\s)logo(\s|$)/.test(e.at.itemprop.slice(0, 100))).slice(0, 20).map((e) => e.at.content ?? e.at.src ?? e.at.href)];
  for (const u of told) {
    const src = u ? whole(u, from) : null;
    if (!src) continue;
    const file = fileOf(src);
    const was = leads.find((l) => l.src && (l.src === src || (file.length > 3 && fileOf(l.src) === file)));
    if (was) was.org = true;
    else if (!have.has(src) && leads.length < 16) {
      have.add(src);
      leads.push({ src, home: false, named: carries(file, calls), org: true, header: false, logoish: true, icon: /favicon|touch-?icon|site-?icon|webclip/i.test(file), other: false, order: 900 });
    }
  }

  /* tab icon: a drawing or the largest first */
  const icons = all
    .filter((e) => e.tag === "link" && !!e.at.href && /(^|\s)(icon|apple-touch-icon(-precomposed)?)(\s|$)/i.test((e.at.rel ?? "").slice(0, 100)) && !/dark/i.test(e.at.media ?? ""))
    .slice(0, 60)
    .map((e) => ({ u: /^data:image\//i.test(e.at.href) ? e.at.href : whole(e.at.href, from), n: /apple/i.test(e.at.rel) ? 60 : /svg/i.test(`${e.at.type ?? ""}${e.at.href}`) ? 90 : Math.min(192, parseInt(/(\d+)x\d+/i.exec((e.at.sizes ?? "").slice(0, 60))?.[1] ?? "32", 10)) }))
    .filter((x): x is { u: string; n: number } => !!x.u)
    .sort((a, b) => b.n - a.n)
    .map((x) => x.u);

  /* colors */
  const found: (Ui & { w: number })[] = [];
  const note = (hex: string | null | undefined, as: Ui["as"], w: number) => {
    if (!hex) return;
    spend(8 * found.length);
    const near = found.find((x) => apart(x.hex, hex) < 3.5);
    if (near) {
      near.w += w;
      if (RANK[as] < RANK[near.as]) near.as = as;
    } else if (found.length < COLORS_MOST) found.push({ hex, as, w, ...(isStock(hex) ? { stock: true } : {}) });
  };
  const top = all.find((e) => e.tag === "html");
  const bodyEl = all.find((e) => e.tag === "body") ?? top ?? root;
  const props: Record<string, string> = Object.assign(Object.create(null), top ? css.of(top) : null, css.of(bodyEl));
  let own = 0;
  for (const k in props) {
    if (!(++own & 63)) yield;
    if (!k.startsWith("--") || !/primary|brand|accent|main|theme|secondary|highlight|cta/i.test(k)) continue;
    // A slider, a player and WordPress itself bring their own.
    if (/^--(swiper|splide|slick|glide|flickity|plyr|vjs|pswp|wp-(admin|components|block)|fa-|toastify|iti|ot-|cc-|cky|onetrust|mapbox|fc-|fancybox)/i.test(k)) continue;
    if (/preset|text|font|border|shadow|hover|focus|active|disabled|error|success|warning|danger|info|on-|contrast|foreground|light|-(50|100|200|300|700|800|900|950)$/i.test(k)) continue;
    const v = css.fill(top ?? bodyEl, props[k])?.trim() ?? "";
    // Kits keep a color as bare numbers: "221 83% 53%" for hsl(), "12 34 56" for rgb().
    const c = cssColor(v) ?? (/^[\d.]+(deg)?[\s,]+[\d.]+%[\s,]+[\d.]+%$/.test(v) ? cssColor(`hsl(${v})`) : /^\d{1,3}[\s,]+\d{1,3}[\s,]+\d{1,3}$/.test(v) ? cssColor(`rgb(${v})`) : null);
    if (c && c.a > 0.9) note(c.hex, /secondary/i.test(k) ? "secondary" : /accent|highlight|cta/i.test(k) ? "accent" : "primary", 3);
  }
  for (const e of all) {
    if (e.tag === "meta" && /^(theme-color|msapplication-tilecolor)$/i.test(e.at.name ?? "") && !/dark/i.test(e.at.media ?? "")) note(cssColor(e.at.content)?.hex, "theme", 2);
    else if (e.tag === "link" && /mask-icon/i.test(e.at.rel ?? "")) note(cssColor(e.at.color)?.hex, "theme", 3);
  }
  const radii = new Map<number, number>();
  let looked = 0;
  for (const e of all) {
    if (!(e.i & 31)) yield;
    const isButton = e.tag === "button" || (e.tag === "input" && /submit|button/i.test(e.at.type ?? "")) || e.at.role === "button" || (/^(a|span|div)$/.test(e.tag) && /(^|[\s_-])(btn|button|cta)/i.test(e.at.class ?? ""));
    const isPart = !isButton && (/^(header|nav|footer|section)$/.test(e.tag) || (e.tag === "div" && !!(e.at.class || e.at.style)));
    if ((!isButton && !isPart && e.tag !== "a") || looked > 1800) continue;
    looked++;
    const early = e.i < count * 0.45 ? 2 : 1;
    const g = isButton || isPart || e.at.class ? css.ground(e) : null;
    if (!g || inNotice(e)) continue;
    const t = isPart ? "" : words(e, 60) || (e.at.value ?? "");
    // A block that holds a paragraph is a part of the page, whatever its class calls it ("cta-banner").
    if (isPart || t.length > 45) {
      if (chroma(g) > 0.12 || lum(g) < 0.05) note(g, "part", 0.5 * early);
      continue;
    }
    if (t.length < 2 || (lum(g) > 0.93 && chroma(g) < 0.06)) continue;
    const w = early * (ASKS.test(t) ? 2 : 1);
    note(g, "button", w);
    const r = css.own_(e, "border-radius") ?? css.own_(e, "border-top-left-radius") ?? css.own_(e, "border-start-start-radius");
    const px = !r ? 0 : /%/.test(r) ? (parseFloat(r) >= 25 ? 99 : 8) : lengthOf(r.trim().split(/[\s/]+/)[0]);
    if (px !== null && px >= 0) {
      const at = Math.min(99, Math.round(px));
      radii.set(at, (radii.get(at) ?? 0) + w * (chroma(g) > 0.2 ? 2 : 1));
    }
  }
  yield;
  // Some sites keep the heading tags for search engines and give the words people see the class "h1".
  const headed = (e: El, tag: string) => e.tag === tag || classesOf(e).has(tag);
  const heads = all.filter((e) => (headed(e, "h1") || headed(e, "h2") || headed(e, "h3")) && words(e, 40).length > 2 && !inNotice(e));
  for (const e of heads.slice(0, 12)) note(css.color(e), "head", 0.4);
  const link = all.find((e) => e.tag === "a" && !e.at.class && inText(e) && !!css.own_(e, "color"));
  note(link ? css.color(link) : null, "link", 1);
  // The button seen most is the site's own; the others only follow.
  const lead = found.filter((x) => x.as === "button").sort((a, b) => b.w - a.w)[0];
  const rank = (x: (typeof found)[number]) => (x === lead ? -1 : RANK[x.as]);
  const colors: Ui[] = found
    .sort((a, b) => rank(a) - rank(b) || b.w - a.w)
    .slice(0, 24)
    .map(({ hex, as, stock, w }) => ({ hex, as, n: Math.round(w * 10) / 10, ...(stock ? { stock } : {}) }));

  yield;

  /* letters */
  const lettered = (tag: string) => {
    const list = heads.filter((e) => headed(e, tag)).slice(0, 6).map((e) => letterOf(css, e)).filter((x): x is Letter => !!x);
    return list.sort((a, b) => (b.size ?? 0) - (a.size ?? 0))[0] ?? null;
  };
  const para = all.find((e) => e.tag === "p" && words(e, 80).length > 40) ?? bodyEl;
  const text = words(bodyEl, 3000);
  const size = text.split(" ").length;
  const ways = new Set(all.filter((e) => e.tag === "a" && !!e.at.href && !staysHere(e.at.href, url)).map((e) => e.at.href)).size;
  // Guards leave their script on ordinary pages too (a video player brings it along). A real wall has a few words and no way in.
  const said = html ? pageJunk(html) : null;
  const junk = said === "bot challenge" && size >= 80 && ways >= 8 ? null : said;
  return {
    url: url.href, name, says, calls, wordmark, leads, icons: [...new Set(icons)].slice(0, 6), colors,
    text: css.color(para), ground: css.ground(bodyEl) ?? (top ? css.ground(top) : null),
    head: lettered("h1"), sub: lettered("h2") ?? lettered("h3"), body: letterOf(css, para)?.font ?? null,
    radius: [...radii].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    junk: junk ?? (heads.slice(0, 3).some((e) => SOLD.test(words(e, 200))) || SOLD.test(says[0] ?? "") ? "parked domain" : null) ?? wall(text) ?? (size < 160 && ways < 8 && AWAY.test(`${words(find(root, (e) => e.tag === "title") ?? root, 300)} ${text}`) ? "maintenance" : null), thin: size < 40,
  };
}
const RANK: Record<Ui["as"], number> = { primary: 0, button: 1, accent: 2, theme: 3, part: 4, link: 5, secondary: 6, head: 7 };
/** Words that say the site is closed for a while. Selling maintenance ("scheduled maintenance plans") is not that. */
const AWAY = /\b(temporarily|briefly) (offline|unavailable|down|closed)\b|\b(site|website|page)( \S+){0,2} is( currently)? (offline|unavailable|down)\b|\b(under|undergoing)( \w+)? maintenance\b|\bmaintenance mode\b|\b(down|offline|closed|unavailable) for( \w+){0,2} (maintenance|repairs|upgrades?|updates?)\b|\b(scheduled|planned)( \w+)? (maintenance|outage|downtime)\b.{0,400}\b(back|patience|inconvenience)\b|\bbe right back\b|\bbe back( \w+)? (soon|shortly)\b/i;
/** What a registrar, a host or a shop builder writes in the place of a company's own page. Looked for in the title and the first headings only. */
const SOLD = /\b[a-z0-9-]+\.[a-z]{2,}\b.{0,20}\b(is for sale|is no longer available)\b|\b(this|the) (premium )?(web ?site|domain|address|name)( name)?( \S+){0,2} (is|might be|may be|could be) (for sale|available)\b|\bavailable for purchase\b|\b(get|buy|own|lease) this (domain|address)\b|\bpremium domain\b|\b(was|has|have)( \w+)? (just |recently )?(been )?registered\b|\bregistered at\b|\bconnected to a (web ?)?site yet\b|\bdomain not connected\b|\b(web ?site|domain)( has)? expired\b|\bthis (shop|store|site) is (currently |temporarily )?(unavailable|private)\b|\b(shop|store) unavailable\b|\bdeleted this site\b|\bupload your (website )?files\b/i;
/** A page that is only a cookie notice. */
const wall = (t: string): string | null => (t.length < 1200 && (t.match(/cookies?\b/gi)?.length ?? 0) >= 3 && /accept|agree|consent|preferences/i.test(t) && t.split(" ").length < 160 ? "cookie wall" : null);
