/**
 * The client's own look for their proposal page (RN_PROPOSALS3): the END CLIENT's colours and logo,
 * read from their own public website and nowhere else. Sources, in order: the page's theme-color,
 * its web app manifest (theme_color, background_color), CSS variables that name a brand colour, and
 * the logo's main colour. Every pair of colours used together is contrast-checked (WCAG 4.5 to 1 for
 * words) and adjusted until it passes; with nothing usable the page falls back to Merlin's neutral.
 *
 * colours and contrast are pure (the tests run them); readBrand does the reading on the server
 * with the same safe fetch the company logos use (lib/about/fetch.ts: public addresses only,
 * robots.txt respected, same site only, size and time limits). Nothing is sent anywhere else.
 */
import type { Brand } from "./types";

export type RGB = [number, number, number];
export const NEUTRAL: Omit<Brand, "at"> = { domain: null, source: "neutral", cover: "#103e32", onCover: "#f7f3ec", accent: "#103e32", onAccent: "#f7f3ec", ink: "#15211b", paper: "#fbf8f2", logo: null, from: [] };

const NAMED: Record<string, string> = { white: "#ffffff", black: "#000000", red: "#ff0000", blue: "#0000ff", green: "#008000", navy: "#000080", teal: "#008080", orange: "#ffa500", purple: "#800080" };
/** A CSS colour as RGB: #rgb, #rrggbb(aa), rgb(), hsl() and a few names. Null for anything else (a gradient, a variable, transparent). */
export function parseColor(raw: string): RGB | null {
  const v = raw.trim().toLowerCase().replace(/\s*!important$/, "");
  const hex = NAMED[v] ?? v;
  let m = hex.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    const h = m[1];
    if (h.length === 3 || h.length === 4) return [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16)) as RGB;
    if (h.length === 6 || h.length === 8) return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
    return null;
  }
  m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (m) return m[4] !== undefined && parseFloat(m[4]) === 0 ? null : ([m[1], m[2], m[3]].map((x) => Math.max(0, Math.min(255, Math.round(Number(x))))) as RGB);
  m = v.match(/^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/);
  if (m) {
    const [h, s, l] = [Number(m[1]) / 360, Number(m[2]) / 100, Number(m[3]) / 100];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t: number) => {
      t = (t + 1) % 1;
      return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
    };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((x) => Math.round(x * 255)) as RGB;
  }
  return null;
}
export const toHex = (c: RGB) => `#${c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("")}`;
const lin = (x: number) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4);
export const luminance = (c: RGB) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
/** The WCAG contrast ratio of two colours, 1 to 21. */
export function contrast(a: RGB | string, b: RGB | string): number {
  const [x, y] = [a, b].map((c) => luminance(typeof c === "string" ? parseColor(c) ?? [0, 0, 0] : c));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** How colourful: 0 for a grey, up to 1. */
export const chroma = (c: RGB) => (Math.max(...c) - Math.min(...c)) / 255;
const mix = (c: RGB, to: RGB, t: number): RGB => [0, 1, 2].map((i) => c[i] + (to[i] - c[i]) * t) as RGB;
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];
/** Darken (or lighten) a colour, a step at a time, until words in `on` read on it at `min` to 1. */
export function untilReadable(bg: RGB, on: RGB, min = 4.5): RGB {
  const to = luminance(on) > 0.5 ? BLACK : WHITE;
  let c = bg;
  for (let i = 0; i < 20 && contrast(c, on) < min; i++) c = mix(c, to, 0.12);
  return c;
}
/** Words on a colour: white or near-black, whichever reads better. */
export const onColor = (bg: RGB): RGB => (contrast(bg, WHITE) >= contrast(bg, [21, 33, 27]) ? WHITE : [21, 33, 27]);

export interface BrandFound {
  /** Colours in the order of trust, each with where it came from. */
  colors: { hex: string; from: "theme-color" | "manifest" | "CSS variables" | "logo" }[];
}
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(2).find((x) => x !== undefined) ?? "";
/** A named color of a style sheet, and its value. */
const NAMED_COLOR = /--([a-z0-9-]{1,60})\s{0,20}:([^;}{]{1,400})[;}]/gi;
/** The words that say a name is the brand's; the last one in it counts ("--primary-link" is a link's). */
const BRAND_WORD = /^(brand|primary|accent|main|theme|secondary|highlight|cta|link)$/;

/** The colours a homepage (and any CSS read with it, and its manifest) names as its brand. Pure. */
export function brandColors(html: string, css: string[] = [], manifest: unknown = null, logo: RGB | null = null): BrandFound {
  const out: BrandFound["colors"] = [];
  const add = (raw: unknown, from: BrandFound["colors"][number]["from"]) => {
    const c = typeof raw === "string" ? parseColor(raw) : null;
    if (c && !out.some((x) => x.hex === toHex(c))) out.push({ hex: toHex(c), from });
  };
  for (const m of html.slice(0, 400_000).matchAll(/<meta\b[^>]*>/gi)) if (/^(theme-color|msapplication-tilecolor)$/i.test(attr(m[0], "name"))) add(attr(m[0], "content"), "theme-color");
  if (manifest && typeof manifest === "object") {
    const o = manifest as Record<string, unknown>;
    add(o.theme_color, "manifest");
    add(o.background_color, "manifest");
  }
  const styles = [...[...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]), ...css].join("\n").slice(0, 600_000);
  const rank = ["brand", "primary", "main", "theme", "accent", "cta", "highlight", "secondary", "link"];
  const vars = [...styles.matchAll(NAMED_COLOR)].flatMap((m) => {
    const k = m[1].toLowerCase().split("-").reverse().find((w) => BRAND_WORD.test(w));
    return k && m[2].trim() ? [{ k, v: m[2].trim() }] : [];
  }).sort((a, b) => rank.indexOf(a.k) - rank.indexOf(b.k));
  for (const v of vars.slice(0, 40)) add(v.v, "CSS variables");
  if (logo) add(toHex(logo), "logo");
  return { colors: out.slice(0, 12) };
}

/**
 * The page's colours from what was found: the cover is the first brand colour dark enough to carry
 * light words (darkened until it does), the accent the first colourful one that differs from it,
 * each with words that read on it at 4.5 to 1, and the accent at 3 to 1 against the paper. Null
 * when no colour is usable (all greys, whites or blacks): Merlin's neutral then.
 */
export function pickBrand(found: BrandFound): Pick<Brand, "cover" | "onCover" | "accent" | "onAccent" | "ink" | "paper" | "from"> | null {
  const cs = found.colors.map((c) => ({ ...c, rgb: parseColor(c.hex)! })).filter((c) => c.rgb);
  const colourful = cs.filter((c) => chroma(c.rgb) >= 0.12 && luminance(c.rgb) > 0.01 && luminance(c.rgb) < 0.92);
  if (!colourful.length) return null;
  const paper: RGB = [251, 248, 242];
  const main = colourful[0];
  // The cover: the brand colour, taken down until light words read on it. A light brand colour makes a dark cover of its own hue.
  const onCover: RGB = [250, 247, 240];
  const cover = untilReadable(luminance(main.rgb) > 0.35 ? mix(main.rgb, BLACK, 0.62) : main.rgb, onCover, 7);
  const second = colourful.find((c) => c !== main && contrast(c.rgb, main.rgb) > 1.25) ?? main;
  // The accent must show on the paper (3 to 1) and on the cover.
  let accent = second.rgb;
  for (let i = 0; i < 20 && contrast(accent, paper) < 3; i++) accent = mix(accent, BLACK, 0.1);
  if (contrast(accent, cover) < 1.6) accent = mix(accent, WHITE, 0.45);
  for (let i = 0; i < 20 && contrast(accent, paper) < 3; i++) accent = mix(accent, BLACK, 0.1);
  const onAccent = onColor(accent);
  const ink = untilReadable(mix(main.rgb, BLACK, 0.7), paper, 9);
  return { cover: toHex(cover), onCover: toHex(onCover), accent: toHex(untilReadable(accent, onAccent)), onAccent: toHex(onAccent), ink: toHex(ink), paper: toHex(paper), from: [...new Set([main.from, second.from])] };
}

/** Does every pair the page uses read? What the tests and the editor's brand card check. */
export function brandReads(b: Pick<Brand, "cover" | "onCover" | "accent" | "onAccent" | "ink" | "paper">): boolean {
  return contrast(b.cover, b.onCover) >= 4.5 && contrast(b.accent, b.onAccent) >= 4.5 && contrast(b.ink, b.paper) >= 4.5 && contrast(b.accent, b.paper) >= 3;
}

/** A website as typed ("https://www.Larkfield.com/about") as its bare domain, or null. */
export function domainOf(raw: unknown): string | null {
  const t = String(raw ?? "").trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#\s]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(t) && t.length <= 120 ? t : null;
}

/* ---------- reading the site (server) ---------- */

/** A PNG's main colour: the most common colourful, opaque pixel (8-bit RGB or RGBA, not interlaced). Null for anything else. */
export async function pngMainColor(buf: Uint8Array): Promise<RGB | null> {
  try {
    const b = Buffer.from(buf);
    if (b.length < 60 || b.readUInt32BE(0) !== 0x89504e47) return null;
    const [w, h, depth, type, , , interlace] = [b.readUInt32BE(16), b.readUInt32BE(20), b[24], b[25], b[26], b[27], b[28]];
    if (depth !== 8 || (type !== 2 && type !== 6) || interlace || w * h > 1_200_000) return null;
    const idat: Buffer[] = [];
    for (let o = 8; o + 12 <= b.length; ) {
      const len = b.readUInt32BE(o);
      if (b.toString("latin1", o + 4, o + 8) === "IDAT") idat.push(b.subarray(o + 8, o + 8 + len));
      o += 12 + len;
    }
    const { inflateSync } = await import("node:zlib");
    const raw = inflateSync(Buffer.concat(idat));
    const bpp = type === 6 ? 4 : 3;
    const stride = w * bpp;
    const px = Buffer.alloc(h * stride);
    for (let y = 0; y < h; y++) {
      const f = raw[y * (stride + 1)];
      for (let x = 0; x < stride; x++) {
        const v = raw[y * (stride + 1) + 1 + x];
        const a = x >= bpp ? px[y * stride + x - bpp] : 0;
        const up = y ? px[(y - 1) * stride + x] : 0;
        const ul = y && x >= bpp ? px[(y - 1) * stride + x - bpp] : 0;
        const pa = Math.abs(up - ul), pb = Math.abs(a - ul), pc = Math.abs(a + up - 2 * ul);
        px[y * stride + x] = (v + (f === 1 ? a : f === 2 ? up : f === 3 ? (a + up) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? up : ul) : 0)) & 255;
      }
    }
    const seen = new Map<number, number>();
    const step = Math.max(1, Math.floor((w * h) / 20_000));
    for (let i = 0; i < w * h; i += step) {
      const o = i * bpp;
      if (bpp === 4 && px[o + 3] < 200) continue;
      const c: RGB = [px[o] & 0xf0, px[o + 1] & 0xf0, px[o + 2] & 0xf0];
      if (chroma(c) < 0.15) continue;
      const k = (c[0] << 16) | (c[1] << 8) | c[2];
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    const top = [...seen.entries()].sort((a, b) => b[1] - a[1])[0];
    return top ? [((top[0] >> 16) & 255) + 8, ((top[0] >> 8) & 255) + 8, (top[0] & 255) + 8] : null;
  } catch {
    return null;
  }
}

/**
 * The brand for a client's site, read now. Only that site is asked (its homepage, its manifest, one
 * of its own stylesheets, its icon), through lib/about/fetch.ts. Any failure gives Merlin's neutral.
 */
export async function readBrand(site: string | null, nowMs = Date.now()): Promise<Brand> {
  const at = new Date(nowMs).toISOString();
  const domain = domainOf(site);
  const neutral: Brand = { ...NEUTRAL, domain, at };
  if (!domain || process.env.RN_BRAND_LOOKUP === "off") return neutral;
  try {
    const F = await import("../../about/fetch");
    const L = await import("../../logo");
    const opts = { timeoutMs: 6000, sameSite: true, allow: F.testAllowance() };
    const page = await F.fetchHomepage(domain, opts);
    if (!page.ok) return neutral;
    const mine = (u: string | null) => {
      try {
        return !!u && F.registrable(new URL(u).hostname) === F.registrable(domain);
      } catch {
        return false;
      }
    };
    const man = L.manifestLink(page.html, page.url);
    const manifest = mine(man) ? await F.fetchJsonAt(man!, { ...opts, maxBytes: 64 * 1024 }).then((r) => (r.ok ? r.json : null), () => null) : null;
    const sheet = [...page.html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => /stylesheet/i.test(attr(t, "rel")) && attr(t, "href"));
    const sheetUrl = sheet ? new URL(attr(sheet, "href"), page.url).toString() : null;
    const css = mine(sheetUrl) ? await F.fetchPageAt(sheetUrl!, { ...opts, maxBytes: 300 * 1024 }).then((r) => (r.ok ? [r.html] : []), () => []) : [];
    const icon = await L.fetchSiteIcon(domain).catch(() => null);
    const bytes = icon ? new Uint8Array(icon.body) : null;
    const logoColor = bytes && icon!.type === "image/png" ? await pngMainColor(bytes) : null;
    const picked = pickBrand(brandColors(page.html, css, manifest, logoColor));
    const logo = bytes && bytes.length <= 100 * 1024 ? `data:${icon!.type};base64,${Buffer.from(bytes).toString("base64")}` : null;
    if (!picked) return { ...neutral, logo, from: logo ? ["logo"] : [] };
    return { domain, source: "site", ...picked, from: [...picked.from, ...(logo && !picked.from.includes("logo") ? ["logo"] : [])], logo, at };
  } catch {
    return neutral;
  }
}
