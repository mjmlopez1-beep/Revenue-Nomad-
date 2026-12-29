/** The colors of a case study: the member's own palette, and a client's brand made readable. Pure. */

type RGB = [number, number, number];
const rgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const hex = (c: RGB) => `#${c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("")}`;
export const isHex = (x: unknown): x is string => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x);
const lin = (x: number) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4);
const lum = (c: RGB) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
/** WCAG contrast of two hex colors, 1 to 21. */
export const contrastOf = (a: string, b: string): number => {
  const [x, y] = [lum(rgb(a)), lum(rgb(b))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
export const mix = (a: string, b: string, t: number): string => hex(rgb(a).map((x, i) => x + (rgb(b)[i] - x) * t) as RGB);
export const until = (c: string, on: string, to: string, min: number): string => {
  let x = c;
  for (let i = 0; i < 40 && contrastOf(x, on) < min; i++) x = mix(x, to, 0.08);
  return x;
};

/** The band, the accent on it, a pale wash and the ink. */
export interface PaperColors {
  c: string;
  a: string;
  soft: string;
  ink: string;
}
export const PALETTE: { k: string; t: string; c: string; a: string }[] = [
  { k: "indigo", t: "Indigo", c: "#231f5c", a: "#ff9a6e" },
  { k: "forest", t: "Forest", c: "#0f3d34", a: "#c9f24b" },
  { k: "teal", t: "Teal", c: "#0e4c5a", a: "#f4b450" },
  { k: "berry", t: "Berry", c: "#7e2440", a: "#ffc2a6" },
  { k: "rust", t: "Rust", c: "#5a2c16", a: "#f5b08a" },
  { k: "navy", t: "Navy", c: "#17305c", a: "#8fc7ff" },
];
/** Any two colors as a case study's four, each pair readable: white and the accent on the band, the band and the ink on paper. */
export function colorsFrom(c0: string, a0: string): PaperColors {
  const c = until(isHex(c0) ? c0 : PALETTE[0].c, "#ffffff", "#000000", 7);
  let a = until(isHex(a0) ? a0 : "#ffffff", c, "#ffffff", 4.6);
  // An accent too close to white says nothing: the band's own tint then.
  if (contrastOf(a, "#ffffff") < 1.15) a = until(mix(c, "#ffffff", 0.7), c, "#ffffff", 4.6);
  return { c, a, soft: mix(c, "#ffffff", 0.91), ink: until(mix(c, "#000000", 0.35), "#ffffff", "#000000", 10) };
}
export const paletteColors = (k: string | undefined): PaperColors => {
  const p = PALETTE.find((x) => x.k === k) ?? PALETTE[0];
  return colorsFrom(p.c, p.a);
};
