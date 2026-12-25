/**
 * The few parts of a style sheet that say what a company looks like: its named colors, a button's color and corners, a heading's
 * letters and size. Pure. A small cascade (selectors, media for a 1280px screen, custom properties), never a whole browser: a
 * selector it cannot read is left out. A sheet is read once from its start to its end, and what grows with rules times elements
 * is counted (./fuel.ts).
 */
import { hexOf } from "./color";
import { spend } from "./fuel";
import { isEl, type El } from "./markup";

/* ---------- colors as a style sheet writes them ---------- */

const NAMES: Record<string, string> = Object.assign(Object.create(null), {
  black: "#000000", white: "#ffffff", red: "#ff0000", blue: "#0000ff", green: "#008000", navy: "#000080", teal: "#008080", orange: "#ffa500", purple: "#800080", yellow: "#ffff00", gold: "#ffd700",
  gray: "#808080", grey: "#808080", silver: "#c0c0c0", maroon: "#800000", olive: "#808000", lime: "#00ff00", aqua: "#00ffff", cyan: "#00ffff", fuchsia: "#ff00ff", magenta: "#ff00ff", pink: "#ffc0cb",
  crimson: "#dc143c", tomato: "#ff6347", coral: "#ff7f50", salmon: "#fa8072", indigo: "#4b0082", royalblue: "#4169e1", steelblue: "#4682b4", skyblue: "#87ceeb", dodgerblue: "#1e90ff", darkblue: "#00008b", midnightblue: "#191970",
  darkgreen: "#006400", forestgreen: "#228b22", seagreen: "#2e8b57", turquoise: "#40e0d0", darkred: "#8b0000", firebrick: "#b22222", brown: "#a52a2a", chocolate: "#d2691e", tan: "#d2b48c", beige: "#f5f5dc", ivory: "#fffff0",
  whitesmoke: "#f5f5f5", snow: "#fffafa", darkorange: "#ff8c00", orangered: "#ff4500", darkgray: "#a9a9a9", darkgrey: "#a9a9a9", dimgray: "#696969", dimgrey: "#696969", lightgray: "#d3d3d3", lightgrey: "#d3d3d3", slategray: "#708090", darkslategray: "#2f4f4f",
});
const gamma = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
const oklab = (L: number, a: number, b: number) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(gamma);
};
const lab = (L: number, a: number, b: number) => {
  const fy = (L + 16) / 116;
  const f = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  // CSS Lab is measured under D50 light: to D65, then to sRGB.
  const [x, y, z] = [0.96422 * f(fy + a / 500), f(fy), 0.82521 * f(fy - b / 200)];
  return [3.1341359 * x - 1.6173864 * y - 0.4906619 * z, -0.9787955 * x + 1.9162543 * y + 0.0334427 * z, 0.0719554 * x - 0.228977 * y + 1.4053860 * z].map(gamma);
};
const hsl = (h: number, s: number, l: number) => {
  const k = (n: number) => (((n + h / 30) % 12) + 12) % 12;
  const f = (n: number) => l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
};
export interface Css {
  hex: string;
  /** 0 to 1. */
  a: number;
}
/** One color value, or null: a gradient, a variable nobody set, "transparent", "inherit". */
export function cssColor(raw: string | null | undefined): Css | null {
  const v = String(raw ?? "").trim().toLowerCase().replace(/\s*!important$/, "");
  if (!v || v.length > 120) return null;
  if (v[0] === "#") {
    const h = v.slice(1);
    if (!/^[0-9a-f]+$/.test(h)) return null;
    if (h.length === 3 || h.length === 4) return { hex: `#${[0, 1, 2].map((i) => h[i] + h[i]).join("")}`, a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1 };
    if (h.length === 6 || h.length === 8) return { hex: `#${h.slice(0, 6)}`, a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
    return null;
  }
  if (NAMES[v]) return { hex: NAMES[v], a: 1 };
  const m = /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(([^()]*)\)$/.exec(v);
  if (!m) return null;
  const parts = m[2].replace(/[,/]/g, " ").trim().split(/\s+/);
  const space = m[1] === "color" ? parts.shift() : "";
  if (parts.length < 3) return null;
  const num = (s: string, full: number) => (s === "none" ? 0 : s.endsWith("%") ? (parseFloat(s) / 100) * full : s.endsWith("turn") ? parseFloat(s) * 360 : s.endsWith("rad") ? (parseFloat(s) * 180) / Math.PI : parseFloat(s));
  const a = parts[3] === undefined ? 1 : num(parts[3], 1);
  const f = m[1];
  let c: number[];
  const pct = (s: string) => (s.endsWith("%") ? parseFloat(s) / 100 : parseFloat(s) / (parseFloat(s) > 1 ? 100 : 1));
  if (f === "rgb" || f === "rgba") c = [0, 1, 2].map((i) => num(parts[i], 255));
  else if (f === "hsl" || f === "hsla") c = hsl(num(parts[0], 360), pct(parts[1]), pct(parts[2]));
  else if (f === "hwb") {
    const w = pct(parts[1]);
    const k = pct(parts[2]);
    c = hsl(num(parts[0], 360), 1, 0.5).map((x) => x * (1 - w - k) + w * 255);
  } else if (f === "lab") c = lab(num(parts[0], 100), num(parts[1], 125), num(parts[2], 125));
  else if (f === "lch") {
    const h = (num(parts[2], 360) * Math.PI) / 180;
    c = lab(num(parts[0], 100), num(parts[1], 150) * Math.cos(h), num(parts[1], 150) * Math.sin(h));
  } else if (f === "oklab") c = oklab(num(parts[0], 1), num(parts[1], 0.4), num(parts[2], 0.4));
  else if (f === "oklch") {
    const h = (num(parts[2], 360) * Math.PI) / 180;
    c = oklab(num(parts[0], 1), num(parts[1], 0.4) * Math.cos(h), num(parts[1], 0.4) * Math.sin(h));
  } else {
    if (!/^(srgb|display-p3|srgb-linear)$/.test(space ?? "")) return null;
    c = [0, 1, 2].map((i) => (space === "srgb-linear" ? gamma(num(parts[i], 1)) : num(parts[i], 1) * 255));
  }
  return c.every((x) => Number.isFinite(x)) && Number.isFinite(a) ? { hex: hexOf(c), a: Math.max(0, Math.min(1, a)) } : null;
}

/* ---------- a style sheet to rules ---------- */

interface Part {
  tag?: string;
  id?: string;
  cls: string[];
  attr: [string, string, string][];
  /** ":root", ":first-child", ":last-child". */
  first?: boolean;
  last?: boolean;
  root?: boolean;
  not: Part[];
  any: Part[][];
}
interface Sel {
  parts: Part[];
  /** Between part k and k+1: " " or ">". */
  join: string[];
  weight: number;
}
interface Rule {
  sel: Sel;
  decl: Record<string, string>;
  strong: Record<string, true>;
  n: number;
  /** How many things it sets. */
  size: number;
  /** Every class and "#id" that has to be further up the page, each as its number (Sheet.ups): most rules are told by this alone. */
  up: number[];
}
type Rules = Map<string, Rule[]>;
export interface Sheet {
  /** Rules by what their last part must have, so an element looks at few of them. */
  byKey: Rules;
  /** The same for what a page paints "before" or "after" an element. Pictures only. */
  drawn: Rules;
  rules: number;
  /** The classes and "#ids" a rule looks for further up the page, numbered. */
  ups: Map<string, number>;
}
const RULES_MOST = 40_000;
/** A value longer than this is no color, no size and no font. */
const VALUE_MOST = 400;

const unescape_ = (s: string) => s.replace(/\\([0-9a-f]{1,6})\s?/gi, (_m, h: string) => String.fromCodePoint(Math.min(0x10ffff, parseInt(h, 16)) || 32)).replace(/\\(.)/g, "$1");
/** The end of a block that starts at `i` (just past its "{"), skipping strings and comments. */
function blockEnd(s: string, i: number): number {
  let d = 1;
  for (; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 92) i++;
    else if (c === 34 || c === 39) {
      const q = s[i];
      for (i++; i < s.length && s[i] !== q; i++) if (s[i] === "\\") i++;
    } else if (c === 47 && s[i + 1] === "*") {
      const e = s.indexOf("*/", i + 2);
      if (e < 0) return s.length;
      i = e + 1;
    } else if (c === 123) d++;
    else if (c === 125 && --d === 0) return i;
  }
  return s.length;
}
/** Text without its comments. One left open runs to the end, as in a browser. */
function bared(s: string): string {
  let i = s.indexOf("/*");
  if (i < 0) return s;
  let out = "";
  let from = 0;
  while (i >= 0) {
    out += s.slice(from, i);
    const e = s.indexOf("*/", i + 2);
    if (e < 0) return out;
    from = e + 2;
    i = s.indexOf("/*", from);
  }
  return out + s.slice(from);
}
/** Does a media query hold on a 1280 by 800 screen with a mouse, in light mode? */
export function mediaHolds(q: string): boolean {
  const px = (v: string) => parseFloat(v) * (/r?em$/.test(v) ? 16 : 1);
  return q.toLowerCase().split(",").some((one) => {
    const t = one.trim();
    if (/\bprint\b/.test(t) && !/\bnot\s+print\b/.test(t)) return false;
    let ok = true;
    for (const m of t.matchAll(/\(([^()]*)\)/g)) {
      const f = m[1].replace(/\s+/g, " ").trim();
      let k: RegExpExecArray | null;
      if ((k = /^min-width: ?([\d.]+(?:px|r?em)?)$/.exec(f))) ok &&= 1280 >= px(k[1]);
      else if ((k = /^max-width: ?([\d.]+(?:px|r?em)?)$/.exec(f))) ok &&= 1280 <= px(k[1]);
      else if ((k = /^width ?(>=?|<=?) ?([\d.]+(?:px|r?em)?)$/.exec(f))) ok &&= k[1][0] === ">" ? 1280 >= px(k[2]) : 1280 <= px(k[2]);
      else if (/^prefers-color-scheme: ?dark|^prefers-reduced-motion: ?reduce|^prefers-contrast|^forced-colors|^hover: ?none|^pointer: ?coarse|^orientation: ?portrait|^inverted-colors/.test(f)) ok = false;
    }
    return /^\s*not\b/.test(t) && !/^not all and/.test(t) ? !ok : ok;
  });
}

/** a-z, A-Z, 0-9, "-", "_" and everything past ASCII. */
const inName = (c: number) => (c > 96 && c < 123) || c === 45 || (c > 47 && c < 58) || (c > 64 && c < 91) || c === 95 || c > 127;
/** The inside of "[class*='btn' i]": its name, how it is compared, and with what. */
function attrOf(raw: string): Part["attr"][number] | null {
  const t = raw.trim();
  const name = /^[\w-]+/.exec(t)?.[0];
  if (!name) return null;
  let v = t.slice(name.length).trim();
  if (!v) return [name.toLowerCase(), "", ""];
  const op = /^[~|^$*]?=/.exec(v)?.[0];
  if (!op) return null;
  v = v.slice(op.length).trim();
  const q = v[0];
  if (q === '"' || q === "'") {
    const e = v.indexOf(q, 1);
    const rest = e < 0 ? "" : v.slice(e + 1).trim();
    if (rest && !/^[is]$/i.test(rest)) return null;
    v = e < 0 ? v.slice(1) : v.slice(1, e);
  } else {
    const [word, flag, more] = v.split(/\s+/, 3);
    if (more !== undefined || (flag !== undefined && !/^[is]$/i.test(flag))) return null;
    v = word;
  }
  return [name.toLowerCase(), op, v];
}
function partOf(s: string): Part | null {
  const p: Part = { cls: [], attr: [], not: [], any: [] };
  let i = 0;
  const name = () => {
    const from = i;
    let odd = false;
    for (; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 92) (odd = true), i++;
      else if (!inName(c)) break;
    }
    const n = s.slice(from, i);
    return odd ? unescape_(n) : n;
  };
  while (i < s.length) {
    const c = s[i];
    if (c === "*") i++;
    else if (c === ".") {
      i++;
      p.cls.push(name());
    } else if (c === "#") {
      i++;
      p.id = name();
    } else if (c === "[") {
      const e = s.indexOf("]", i);
      const one = e < 0 ? null : attrOf(s.slice(i + 1, e));
      if (!one) return null;
      p.attr.push(one);
      i = e + 1;
    } else if (c === ":") {
      if (s[i + 1] === ":") return null;
      i++;
      const n = name().toLowerCase();
      let arg = "";
      if (s[i] === "(") {
        let d = 1;
        const from = ++i;
        while (i < s.length && d) {
          if (s[i] === "(") d++;
          else if (s[i] === ")") d--;
          i++;
        }
        arg = s.slice(from, i - 1);
      }
      if (n === "root") p.root = true;
      else if (n === "first-child") p.first = true;
      else if (n === "last-child") p.last = true;
      else if (n === "not") {
        for (const x of splitTop(arg, ",")) {
          const q = partOf(x.trim());
          if (!q || /[\s>+~]/.test(x.trim())) return null;
          p.not.push(q);
        }
      } else if (n === "is" || n === "where" || n === "-webkit-any" || n === "matches") {
        const any = splitTop(arg, ",").map((x) => (/[\s>+~]/.test(x.trim()) ? null : partOf(x.trim()))).filter((x): x is Part => !!x);
        if (!any.length) return null;
        p.any.push(any);
      } else if (n === "link" || n === "any-link" || n === "enabled" || n === "host") {
        if (n === "host") p.root = true;
      } else return null; // :hover, :focus, :nth-child and the like: never the resting look.
    } else if (c === "\\" || inName(c.charCodeAt(0))) p.tag = name().toLowerCase();
    else return null;
  }
  return p;
}
function splitTop(s: string, by: string): string[] {
  const out: string[] = [];
  let d = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") i++;
    else if (c === "(" || c === "[") d++;
    else if (c === ")" || c === "]") d--;
    else if (c === by && d <= 0) {
      out.push(s.slice(from, i));
      from = i + 1;
    }
  }
  out.push(s.slice(from));
  return out;
}
function selOf(raw: string): Sel | null {
  const s = raw.trim();
  // Most of what is left out is told at a glance: a pointer over it, a drawn "before", the third in a row.
  if (!s || s.length > 400 || (!s.includes("(") && /::|:(?:hover|focus|active|visited|before|after|disabled|checked|empty|target|only|placeholder)/.test(s))) return null;
  const parts: Part[] = [];
  const join: string[] = [];
  let d = 0;
  let from = 0;
  let pending = "";
  const push = (t: string) => {
    if (!t) return true;
    const p = partOf(t);
    if (!p) return false;
    if (parts.length) join.push(pending || " ");
    pending = "";
    parts.push(p);
    return true;
  };
  for (let i = 0; i <= s.length; i++) {
    const c = s[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === "(" || c === "[") d++;
    else if (c === ")" || c === "]") d--;
    else if (i === s.length || (d <= 0 && /[\s>+~]/.test(c))) {
      if (!push(s.slice(from, i))) return null;
      from = i + 1;
      if (c === "+" || c === "~") return null;
      if (c === ">") pending = ">";
    }
  }
  if (!parts.length) return null;
  const w = (p: Part): number => (p.id ? 10_000 : 0) + (p.cls.length + p.attr.length + (p.root || p.first || p.last ? 1 : 0)) * 100 + (p.tag ? 1 : 0) + p.not.reduce((n, x) => n + w(x), 0);
  return { parts, join, weight: parts.reduce((n, p) => n + w(p), 0) };
}

/** What a value may grow to once its variables are filled in, and what one written on an element may hold. */
const STYLE_MOST = 2_000;
/** The ways a page paints a picture without an <img>. */
const PAINTS = ["background-image", "background", "mask-image", "-webkit-mask-image", "content"];
/** Every address in a value ("url(logo.svg)"), in order: where it is written, and what it says. */
function addresses(v: string): { from: number; to: number; at: string }[] {
  const out: { from: number; to: number; at: string }[] = [];
  const low = v.toLowerCase();
  for (let i = low.indexOf("url("); i >= 0; ) {
    let j = i + 4;
    while (isSpace(v.charCodeAt(j))) j++;
    const q = v[j] === '"' || v[j] === "'" ? v[j] : "";
    let e = q ? v.indexOf(q, j + 1) : j;
    if (!q) while (e < v.length && v[e] !== ")" && v[e] !== '"' && v[e] !== "'") e++;
    if (e < 0) break;
    let k = q ? e + 1 : e;
    while (isSpace(v.charCodeAt(k))) k++;
    const at = v.slice(q ? j + 1 : j, e).trim();
    if (v[k] === ")" && at) out.push({ from: i, to: k + 1, at });
    i = low.indexOf("url(", Math.max(k, i + 4));
  }
  return out;
}
const isSpace = (c: number) => c === 32 || c === 10 || c === 9 || c === 13 || c === 12;
/** Addresses in a sheet start where the sheet is, not where the page is. */
function rebase(v: string, base: string): string {
  let out = "";
  let from = 0;
  for (const u of addresses(v)) {
    if (/^(data:|#)/i.test(u.at)) continue;
    try {
      const href = new URL(u.at, base).href;
      out += `${v.slice(from, u.from)}url("${href}")`;
      from = u.to;
    } catch {
      /* no address: it stays as it is */
    }
  }
  return out + v.slice(from);
}
/** The other sheets a sheet starts by naming: '@import url("base.css") screen;'. They come before it. */
export function importsOf(css: string, base: string): string[] {
  const out: string[] = [];
  let rest = bared(css.slice(0, 20_000)).trimStart();
  for (;;) {
    const m = /^@(?:charset|layer)\s[^;{]*;\s*/i.exec(rest) ?? /^@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?([^;]*);?\s*/i.exec(rest);
    if (!m) return out;
    rest = rest.slice(m[0].length);
    if (!m[1] || /\b(print|dark)\b/i.test(m[2] ?? "")) continue;
    try {
      out.push(new URL(m[1], base).href);
    } catch {
      /* no address */
    }
  }
}
/** What a rule sets, of what is ever asked. */
function declsOf(body: string, base?: string): Pick<Rule, "decl" | "strong" | "size"> | null {
  const decl: Record<string, string> = Object.create(null);
  const strong: Record<string, true> = Object.create(null);
  let size = 0;
  for (const d of splitDecl(body)) {
    const k = d.indexOf(":");
    if (k < 1) continue;
    const name = d.slice(0, k).trim();
    const key = name.startsWith("--") ? name : name.toLowerCase();
    if (key.startsWith("--") ? !/^--[^\s]{1,120}$/.test(key) : !WANTED.has(key)) continue;
    let v = d.slice(k + 1).trim();
    if (/!\s*important$/i.test(v)) {
      v = v.replace(/!\s*important$/i, "").trim();
      strong[key] = true;
    } else if (strong[key]) continue;
    if (v.length > VALUE_MOST || (key === "content" && !v.includes("url("))) continue;
    if (base && v.includes("url(") && (v = rebase(v, base)).length > VALUE_MOST) continue;
    decl[key] = v;
    size++;
  }
  spend(10 * size);
  return size ? { decl, strong, size } : null;
}
/** Style sheets, given in page order, as rules to look elements up in. One at a time, so a caller can let others in between. */
export class Sheets {
  private rules: Rule[] = [];
  private drawn: Rule[] = [];
  private ups = new Map<string, number>();
  /** `base` is the sheet's own address. A sheet written in the page has the page's. */
  add(css: string, base?: string): void {
    this.read(css, 0, base);
  }
  /** A name a rule looks for further up the page, as its number. */
  private numbered(name: string): number {
    let k = this.ups.get(name);
    if (k === undefined) this.ups.set(name, (k = this.ups.size));
    return k;
  }
  private read(s: string, depth: number, base?: string): void {
    spend(s.length);
    let i = 0;
    while (i < s.length && this.rules.length + this.drawn.length < RULES_MOST) {
      while (i < s.length && isSpaceOrEnd(s.charCodeAt(i))) i++;
      if (s.startsWith("/*", i)) {
        const e = s.indexOf("*/", i + 2);
        i = e < 0 ? s.length : e + 2;
        continue;
      }
      // The head: up to "{" or ";".
      let j = i;
      for (; j < s.length; j++) {
        const c = s.charCodeAt(j);
        if (c === 92) j++;
        else if (c === 34 || c === 39) {
          const e = s.indexOf(s[j], j + 1);
          j = e < 0 ? s.length : e;
        } else if (c === 47 && s[j + 1] === "*") {
          const e = s.indexOf("*/", j + 2);
          j = e < 0 ? s.length : e + 1;
        } else if (c === 123 || c === 59) break;
      }
      if (j >= s.length) break;
      if (s[j] === ";") {
        i = j + 1;
        continue;
      }
      const head = bared(s.slice(i, j)).trim();
      const end = blockEnd(s, j + 1);
      const body = s.slice(j + 1, end);
      i = end + 1;
      if (head[0] === "@") {
        const m = /^@(-\w+-)?(\w[\w-]*)\s*([\s\S]*)$/.exec(head);
        const at = m?.[2]?.toLowerCase();
        if (depth < 8 && (at === "layer" || at === "supports" || (at === "media" && mediaHolds(m![3])))) this.read(body, depth + 1, base);
        continue;
      }
      const d = declsOf(body, base);
      if (!d) continue;
      for (const one of splitTop(head, ",")) {
        if (this.rules.length + this.drawn.length >= RULES_MOST) break;
        const beside = /::?(?:before|after)\s*$/i.exec(one);
        if (beside && !PAINTS.some((k) => d.decl[k]?.includes("url("))) continue;
        const sel = selOf(beside ? one.slice(0, beside.index) : one);
        if (sel) (beside ? this.drawn : this.rules).push({ sel, ...d, n: this.rules.length + this.drawn.length + 1, up: sel.parts.slice(0, -1).flatMap((p) => (p.id ? [...p.cls, `#${p.id}`] : p.cls)).map((x) => this.numbered(x)) });
        spend(40);
      }
    }
  }
  done(): Sheet {
    return { byKey: byKey(this.rules), drawn: byKey(this.drawn), rules: this.rules.length, ups: this.ups };
  }
}
function byKey(rules: Rule[]): Rules {
  // A page builder gives everything one class and each part a second of its own: a rule is kept under the rarer.
  const uses = new Map<string, number>();
  const last = (r: Rule) => r.sel.parts[r.sel.parts.length - 1];
  for (const r of rules) for (const c of last(r).cls) uses.set(c, (uses.get(c) ?? 0) + 1);
  const out: Rules = new Map();
  for (const r of rules) {
    const p = last(r);
    const rare = p.cls.length > 1 ? p.cls.reduce((a, b) => (uses.get(b)! < uses.get(a)! ? b : a)) : p.cls[0];
    const key = p.id ? `#${p.id}` : rare ? `.${rare}` : p.tag ?? (p.root ? ":root" : "*");
    const list = out.get(key);
    if (list) list.push(r);
    else out.set(key, [r]);
  }
  return out;
}
export function sheetOf(css: string[]): Sheet {
  const all = new Sheets();
  for (const c of css) all.add(c);
  return all.done();
}
const isSpaceOrEnd = (c: number) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 125 || c === 65279;
/** Only what is asked of an element is kept: a big sheet stays small. */
const WANTED = new Set(["color", "background", "background-color", "background-image", "border-radius", "border-top-left-radius", "border-start-start-radius", "font", "font-family", "font-size", "fill", "stroke", "stop-color", "display", "visibility", "opacity", "mask-image", "-webkit-mask-image", "content", "width", "height", "border-color", "border"]);
/** Declarations split at ";" outside brackets and strings. A nested rule is left out. */
function splitDecl(body: string): string[] {
  if (!/["'(){}\\]|\/\*/.test(body)) return body.split(";");
  const out: string[] = [];
  let d = 0;
  let from = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "\\") i++;
    else if (c === '"' || c === "'") {
      const e = body.indexOf(c, i + 1);
      if (e < 0) break;
      i = e;
    } else if (c === "(") d++;
    else if (c === ")") d--;
    else if (c === "{") {
      i = blockEnd(body, i + 1);
      from = i + 1;
    } else if (c === ";" && d <= 0) {
      out.push(body.slice(from, i));
      from = i + 1;
    } else if (c === "/" && body[i + 1] === "*") {
      const e = body.indexOf("*/", i + 2);
      if (e < 0) break;
      if (!body.slice(from, i).trim()) from = e + 2;
      i = e + 1;
    }
  }
  out.push(body.slice(from));
  return out;
}

/* ---------- an element's own look ---------- */

const classes = new WeakMap<El, Set<string>>();
/** An element's classes. */
export const classesOf = (el: El): Set<string> => {
  let c = classes.get(el);
  if (!c) classes.set(el, (c = new Set((el.at.class ?? "").split(/\s+/).filter(Boolean))));
  return c;
};
function holds(p: Part, el: El): boolean {
  if (p.tag && p.tag !== el.tag) return false;
  if (p.id && p.id !== el.at.id) return false;
  if (p.root && el.tag !== "html") return false;
  const c = classesOf(el);
  for (const x of p.cls) if (!c.has(x)) return false;
  for (const [k, op, v] of p.attr) {
    const a = el.at[k];
    // A picture written out in letters, or a page's own data: nothing a sheet asks for by a word in it.
    if (a === undefined || (op && a.length > 2_000)) return false;
    if (op === "=" ? a !== v : op === "~=" ? !a.split(/\s+/).includes(v) : op === "^=" ? !a.startsWith(v) : op === "$=" ? !a.endsWith(v) : op === "*=" ? !a.includes(v) : op === "|=" ? a !== v && !a.startsWith(`${v}-`) : false) return false;
  }
  if (p.first && el.up?.kids.find(isEl) !== el) return false;
  if (p.last && el.up?.kids.findLast(isEl) !== el) return false;
  for (const x of p.not) if (holds(x, el)) return false;
  for (const any of p.any) if (!any.some((x) => holds(x, el))) return false;
  return true;
}
function matches(s: Sel, el: El): boolean {
  spend(4);
  let k = s.parts.length - 1;
  if (!holds(s.parts[k], el)) return false;
  let x: El | null = el.up;
  for (k--; k >= 0; k--) {
    if (s.join[k] === ">") {
      if (!x || !holds(s.parts[k], x)) return false;
      x = x.up;
      continue;
    }
    while (x && !holds(s.parts[k], x)) (x = x.up), spend(2);
    if (!x) return false;
    x = x.up;
  }
  return true;
}

/** What stands above an element, one bit for each name a rule looks for. Two names may share a bit: `matches` has the last word. */
const BITS = 2_048;
const NOTHING = new Uint32Array(BITS >> 5);
const bit = (k: number): [number, number] => [(k % BITS) >> 5, 1 << (k & 31)];
/** A chain of custom properties longer than this is no design. */
const VARS_DEEP = 24;
/** Reads what a page's style sheets say of an element. */
export class Styles {
  private own = new Map<El, Record<string, string>>();
  private over = new Map<El, Uint32Array>();
  /** Custom properties worked out, by the element that sets them. */
  private vars = new Map<El, Map<string, string | null>>();
  private deep = 0;
  constructor(private sheet: Sheet) {}
  /** The classes and "#ids" of everything an element is in. */
  private above(el: El): Uint32Array {
    const up = el.up;
    if (!up) return NOTHING;
    let s = this.over.get(up);
    if (!s) {
      const far = (s = this.above(up));
      for (const x of [...classesOf(up), ...(up.at.id ? [`#${up.at.id}`] : [])]) {
        const k = this.sheet.ups.get(x);
        if (k === undefined) continue;
        const [i, b] = bit(k);
        if (s[i] & b) continue;
        if (s === far) (s = far.slice()), spend(30);
        s[i] |= b;
      }
      this.over.set(up, s);
    }
    return s;
  }
  /** Everything set on this very element, the winning value of each. */
  of(el: El): Record<string, string> {
    let was = this.own.get(el);
    if (!was) this.own.set(el, (was = this.cascade(el, this.sheet.byKey, el.at.style)));
    return was;
  }
  /** The addresses of the pictures painted on an element, or just before or after its words. */
  painted(el: El): string[] {
    return [this.of(el), ...(this.sheet.drawn.size ? [this.cascade(el, this.sheet.drawn)] : [])].flatMap((set) =>
      PAINTS.flatMap((k) => {
        const v = set[k] === undefined ? null : this.fill(el, set[k]);
        return (v ? addresses(v) : []).slice(0, 1).map((u) => u.at);
      }),
    );
  }
  private cascade(el: El, from: Rules, style?: string): Record<string, string> {
    const found: Rule[] = [];
    const over = this.above(el);
    const look = (key: string) => {
      const list = from.get(key);
      if (!list) return;
      spend(list.length);
      rules: for (const r of list) {
        for (const x of r.up) if (!(over[(x % BITS) >> 5] & (1 << (x & 31)))) continue rules;
        if (matches(r.sel, el)) found.push(r), spend(20 * r.size);
      }
    };
    if (el.at.id) look(`#${el.at.id}`);
    for (const c of classesOf(el)) look(`.${c}`);
    look(el.tag);
    if (el.tag === "html") look(":root");
    look("*");
    found.sort((a, b) => a.sel.weight - b.sel.weight || a.n - b.n);
    const out: Record<string, string> = Object.create(null);
    const firm = new Set<string>();
    const set = (k: string, v: string) => {
      out[k] = v;
      if (k === "background") {
        // The shorthand sets the color too.
        delete out["background-color"];
        delete out["background-image"];
      } else if (k === "font") {
        // And this one the family and the size.
        delete out["font-family"];
        delete out["font-size"];
      }
    };
    for (const r of found) for (const k in r.decl) if (r.strong[k] || !firm.has(k)) (set(k, r.decl[k]), r.strong[k] && firm.add(k));
    if (style) for (const d of splitDecl(style)) {
      const k = d.indexOf(":");
      if (k < 1) continue;
      const name = d.slice(0, k).trim();
      const key = name.startsWith("--") ? name : name.toLowerCase();
      const v = d.slice(k + 1).trim();
      if ((key.startsWith("--") || WANTED.has(key)) && !firm.has(key) && v.length <= STYLE_MOST) set(key, v.replace(/!\s*important$/i, "").trim());
    }
    return out;
  }
  /**
   * A custom property as it reads on an element: the nearest one up the page, worked out where it is set, and once, as a browser
   * does. One that needs itself has no value.
   */
  prop(el: El, name: string): string | null {
    for (let x: El | null = el; x && x.tag !== "#root"; x = x.up) {
      spend(3);
      const v = this.of(x)[name];
      if (v === undefined) continue;
      if (!v.includes("var(")) return v;
      let known = this.vars.get(x);
      if (!known) this.vars.set(x, (known = new Map()));
      const was = known.get(name);
      if (was !== undefined) return was;
      known.set(name, null);
      const is = this.fill(x, v);
      known.set(name, is);
      return is;
    }
    return null;
  }
  /** A value with its variables filled in, or null when one is set nowhere. */
  fill(el: El, v: string): string | null {
    if (!v.includes("var(")) return v;
    if (this.deep > VARS_DEEP || v.length > STYLE_MOST) return null;
    spend(20 + (v.length >> 2));
    this.deep++;
    try {
      let out = "";
      let i = 0;
      for (;;) {
        const at = v.indexOf("var(", i);
        if (at < 0) return out + v.slice(i);
        out += v.slice(i, at);
        let d = 1;
        let j = at + 4;
        for (; j < v.length && d; j++) d += v[j] === "(" ? 1 : v[j] === ")" ? -1 : 0;
        const inner = v.slice(at + 4, j - 1);
        const c = inner.indexOf(",");
        const back = this.prop(el, (c < 0 ? inner : inner.slice(0, c)).trim()) || (c < 0 ? null : this.fill(el, inner.slice(c + 1).trim()));
        if (back === null || out.length + back.length > STYLE_MOST) return null;
        out += back;
        i = j;
      }
    } finally {
      this.deep--;
    }
  }
  /** A property's own value on this element, filled in. */
  own_(el: El, k: string): string | null {
    const v = this.of(el)[k];
    return v === undefined ? null : this.fill(el, v);
  }
  /** A property that passes down the page (color, letters): the nearest value. */
  passed(el: El, k: string): string | null {
    for (let x: El | null = el; x && x.tag !== "#root"; x = x.up) {
      const v = this.own_(x, k);
      if (v && !/^(inherit|unset|revert|revert-layer|currentcolor)$/i.test(v.trim())) return v;
    }
    return null;
  }
  /** The color behind an element's words when it paints one itself: null for none, a picture or a gradient's first color. */
  ground(el: El): string | null {
    for (const k of ["background-color", "background"]) {
      const v = this.own_(el, k);
      if (!v) continue;
      const c = colorIn(v);
      if (c) return c.a >= 0.9 ? c.hex : null;
    }
    const g = this.own_(el, "background-image");
    const c = g && /gradient\(/i.test(g) ? colorIn(g) : null;
    return c && c.a >= 0.9 ? c.hex : null;
  }
  color(el: El, k = "color"): string | null {
    const c = cssColor(this.passed(el, k));
    return c && c.a >= 0.5 ? c.hex : null;
  }
  /** A length in pixels: "0.5rem", "24px", "clamp(2rem, 4vw, 3.5rem)" (its most on a wide screen), "calc(1rem + 1vw)" (near enough). */
  px(el: El, v: string | null, em = 16): number | null {
    return lengthOf(v, em);
  }
}
/** The first color written in a value (a shorthand, a gradient). */
export function colorIn(v: string): Css | null {
  const whole = cssColor(v);
  if (whole) return whole;
  for (const m of v.matchAll(/#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]{3,80}\)|(?<![\w-])(?:white|black|red|navy|teal|orange|purple|green|blue)(?![\w-])/gi)) {
    const c = cssColor(m[0]);
    if (c && c.a >= 0.9) return c;
  }
  return null;
}
export function lengthOf(v: string | null, em = 16): number | null {
  if (!v || v.length > 200) return null;
  const t = v.trim().toLowerCase();
  const one = /^(-?[\d.]+)(px|rem|em|pt|vw|vh|%)?$/.exec(t);
  if (one) {
    const n = parseFloat(one[1]);
    const u = one[2];
    return !Number.isFinite(n) ? null : u === "rem" ? n * 16 : u === "em" ? n * em : u === "pt" ? n * 1.333 : u === "vw" ? n * 12.8 : u === "vh" ? n * 8 : u === "%" ? (n / 100) * em : n;
  }
  const f = /^(clamp|min|max|calc)\((.*)\)$/.exec(t);
  if (!f) return null;
  if (f[1] === "calc") {
    let sum = 0;
    let any = false;
    for (const m of f[2].matchAll(/([+-]?)\s*([\d.]+)(px|rem|em|pt|vw|vh)/g)) {
      const x = lengthOf(m[2] + m[3], em);
      if (x !== null) (sum += m[1] === "-" ? -x : x), (any = true);
    }
    return any && !/[*/]/.test(f[2]) ? sum : null;
  }
  const list = splitTop(f[2], ",").map((x) => lengthOf(x, em) ?? lengthOf(`calc(${x.trim()})`, em));
  if (list.some((x) => x === null) || !list.length) return list.find((x) => x !== null) ?? null;
  const n = list as number[];
  return f[1] === "clamp" ? Math.max(n[0], Math.min(n[1], n[2] ?? n[1])) : f[1] === "min" ? Math.min(...n) : Math.max(...n);
}
