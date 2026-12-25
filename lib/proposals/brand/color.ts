/**
 * Color maths for a proposal's look (./look.ts, ./judge.ts). Pure, no imports: the client's page and the editor use it too.
 * Every color here is "#rrggbb" in lower case. Contrast is WCAG's (1 to 21); distance is CIE76 in Lab (2 is barely visible).
 */
export type RGB = [number, number, number];

export const WHITE = "#ffffff";
export const BLACK = "#000000";
export const rgbOf = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const hexOf = (c: readonly number[]): string => `#${c.slice(0, 3).map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("")}`;
const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
/** How light a color is to the eye, 0 to 1. */
export const lumOf = (c: readonly number[]): number => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
export const lum = (hex: string): number => lumOf(rgbOf(hex));
/** The contrast of two colors. */
export function con(a: string, b: string): number {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** `a` with `t` (0 to 1) of `b` in it. */
export const mix = (a: string, b: string, t: number): string => {
  const y = rgbOf(b);
  return hexOf(rgbOf(a).map((v, i) => v + (y[i] - v) * t));
};
/** How colorful, 0 for a gray to 1. */
export const chromaOf = (c: readonly number[]): number => (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / 255;
export const chroma = (hex: string): number => chromaOf(rgbOf(hex));
/** A color people would call a color: not a gray, a black or a white. */
export const strong = (hex: string): boolean => chroma(hex) >= 0.235;

/** The color moved toward black or white, a step at a time, until it stands out from its ground by `need`. */
export function until(c: string, ground: string, need: number): string {
  const to = lum(ground) > 0.18 ? BLACK : WHITE;
  let o = c;
  for (let i = 0; i < 80 && con(o, ground) < need; i++) o = mix(o, to, 0.05);
  return con(o, ground) >= need ? o : to;
}

const labOf = (c: readonly number[]): RGB => {
  const [r, g, b] = [lin(c[0]), lin(c[1]), lin(c[2])];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
/** The same few colors are held against each other thousands of times on one page. */
const labs = new Map<string, RGB>();
const labAt = (hex: string): RGB => {
  let c = labs.get(hex);
  if (!c) {
    if (labs.size >= 4_000) labs.clear();
    labs.set(hex, (c = labOf(rgbOf(hex))));
  }
  return c;
};
/** How different two colors look. Under 16 they are the same color to most people. */
export function apart(a: string, b: string): number {
  const p = labAt(a);
  const q = labAt(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** Hue in degrees, with saturation and lightness 0 to 1. */
export function hslOf(hex: string): [number, number, number] {
  const [r, g, b] = rgbOf(hex).map((v) => v / 255);
  const hi = Math.max(r, g, b);
  const lo = Math.min(r, g, b);
  const l = (hi + lo) / 2;
  const d = hi - lo;
  if (!d) return [0, 0, l];
  const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
/** How far apart two hues are, 0 to 180. */
export const hueGap = (a: string, b: string): number => {
  const d = Math.abs(hslOf(a)[0] - hslOf(b)[0]);
  return Math.min(d, 360 - d);
};
/** A lighter or a deeper shade of the same color. */
export const sameHue = (a: string, b: string): boolean => chroma(a) >= 0.08 && chroma(b) >= 0.08 && hueGap(a, b) <= 15;
/** What a person calls a color: "Dark blue", "Orange", "Pale pink". For a swatch's label. */
export function colorName(hex: string): string {
  const [h, , l] = hslOf(hex);
  const c = chroma(hex);
  if (c < 0.09) return l > 0.93 ? "White" : l < 0.16 ? "Black" : l > 0.7 ? "Light gray" : l < 0.4 ? "Dark gray" : "Gray";
  const brown = h >= 12 && h < 45 && l < 0.4 && c < 0.55;
  const hue = brown ? "brown" : h < 12 || h >= 346 ? "red" : h < 40 ? "orange" : h < 68 ? "yellow" : h < 160 ? "green" : h < 188 ? "teal" : h < 205 ? "light blue" : h < 250 ? "blue" : h < 290 ? "purple" : "pink";
  const tone = l > 0.8 ? "pale " : l < 0.24 && !brown ? "dark " : "";
  const say = tone && hue === "light blue" ? `${tone}blue` : tone + hue;
  return say[0].toUpperCase() + say.slice(1);
}
/** Labels a person can tell apart, for colors that would be called the same. */
export function colorNames(list: readonly string[]): string[] {
  const out: string[] = [];
  for (const [i, hex] of list.entries()) {
    const n = colorName(hex);
    const twin = out.findIndex((x) => x === n);
    const low = n[0].toLowerCase() + n.slice(1);
    const other = twin < 0 ? n : `${lum(hex) > lum(list[twin]) ? "Lighter" : "Darker"} ${low}`;
    out[i] = out.includes(other) ? `Other ${low}` : other;
  }
  return out;
}
/** Is it another color to the eye? A darker red beside a red is not: it has to be another hue, or far lighter or darker. */
export const another = (a: string, b: string): boolean => {
  const d = apart(a, b);
  return d > 48 || (d > 20 && (chroma(a) <= 0.12 || chroma(b) <= 0.12 || hueGap(a, b) > 24));
};
/** A hex as a member types it ("0AF", "#00aaff", " #00AAFF "), or null. */
export function typedHex(raw: unknown): string | null {
  const t = String(raw ?? "").trim().toLowerCase().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/.test(t)) return `#${[...t].map((x) => x + x).join("")}`;
  return /^[0-9a-f]{6}$/.test(t) ? `#${t}` : null;
}
