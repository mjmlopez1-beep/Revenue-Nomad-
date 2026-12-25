/**
 * Logos and first screens as pictures (server only): drawn with sharp (an SVG in ./drawing.ts), then measured. What comes out of here is safe to show:
 * an SVG rebuilt by ./svg.ts, or a PNG drawn again from the pixels.
 *
 * Measured from the pixels, never guessed from a file's name: the logo's real edges, its colors and the part each covers, a
 * solid ground of its own, and whether there are letters in it (a symbol alone gets the company's name written beside it).
 * Without sharp (it comes with Next) nothing is measured and the caller asks instead.
 */
import { apart, con, hexOf, lum, rgbOf, WHITE } from "./color";
import { sniffIcon } from "../../about/fetch";
import { drawing } from "./drawing";
import { meter, piece, TooMuch } from "./fuel";
import { boxOf, cleanSvg, reframe, type CleanSvg } from "./svg";

type SharpFn = typeof import("sharp");
let sharpP: Promise<SharpFn | null> | null = null;
const loadSharp = () =>
  (sharpP ??= import("sharp")
    .then((m) => (m as unknown as { default?: SharpFn }).default ?? (m as unknown as SharpFn))
    .catch(() => null));
export const canDraw = async () => !!(await loadSharp());

/** What cleaning one drawing from a stranger may cost: many times the heaviest real one, and a clock for what no count sees. */
export const DRAWING_STEPS = 12_000_000;
export const DRAWING_MS = 1_500;
/** An SVG file made safe, or null: not one, or one that costs too much to read. */
function cleaned(file: string): CleanSvg | null {
  try {
    return piece(meter(DRAWING_STEPS, DRAWING_MS), () => cleanSvg(file));
  } catch (e) {
    if (e instanceof TooMuch) return null;
    throw e;
  }
}
/** The most pixels a picture may hold before it is read. */
const PIXELS_MOST = 40_000_000;
/** A kept logo's height and width in pixels: sharp on any screen at the size a page draws it. */
const KEEP_H = 144;
const KEEP_W = 760;
/** An SVG heavier than this is kept as a PNG. */
const SVG_KEEP = 48 * 1024;
const PNG_KEEP = 90 * 1024;

export interface Pixels {
  px: Buffer;
  w: number;
  h: number;
}
export interface Drawn {
  src: string;
  w: number;
  h: number;
  /** Main colors, biggest first, with the part of the logo each covers. */
  colors: [string, number][];
  /** Colors that sit inside its other colors: letters cut into a badge. */
  inner?: string[];
  /** Its own solid ground, when it has one. */
  box?: string;
  /** There are letters in it. */
  letters: boolean;
  /** It fills its frame edge to edge with no one ground: a photo or a drawing, not a logo. */
  photo?: boolean;
}

/** The colors of a set of pixels, biggest first: like shades counted together, each named by its most common one. */
export function colorsOf(p: Pixels, skip: (i: number) => boolean = () => false, least = 0.015): [string, number][] {
  const bins = new Map<number, { n: number; top: Map<number, number> }>();
  let all = 0;
  for (let i = 0; i < p.px.length; i += 4) {
    if (p.px[i + 3] < 200 || skip(i)) continue;
    all++;
    const [r, g, b] = [p.px[i], p.px[i + 1], p.px[i + 2]];
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    let bin = bins.get(k);
    if (!bin) bins.set(k, (bin = { n: 0, top: new Map() }));
    bin.n++;
    const c = (r << 16) | (g << 8) | b;
    if (bin.top.size < 400 || bin.top.has(c)) bin.top.set(c, (bin.top.get(c) ?? 0) + 1);
  }
  if (!all) return [];
  const list = [...bins.values()].sort((a, b) => b.n - a.n).slice(0, 60).map((x) => {
    const [c] = [...x.top].reduce((m, y) => (y[1] > m[1] ? y : m));
    return { hex: hexOf([(c >> 16) & 255, (c >> 8) & 255, c & 255]), n: x.n };
  });
  const out: { hex: string; n: number }[] = [];
  for (const x of list) {
    const near = out.find((y) => apart(y.hex, x.hex) < 9);
    if (near) near.n += x.n;
    else out.push({ ...x });
  }
  out.sort((a, b) => b.n - a.n);
  // A soft edge is painted in the shades between two colors: those are no colors of their own.
  const real = out.filter((x, i) => x.n > all * 0.12 || !out.slice(0, i).some((a, j) => out.slice(0, i).some((b, k) => k > j && b.n > x.n && between(x.hex, a.hex, b.hex))));
  return real.map((x): [string, number] => [x.hex, Math.round((x.n / all) * 1000) / 1000]).filter((x) => x[1] >= least).slice(0, 8);
}
/** Is this shade one a soft edge between two colors is painted in? */
function between(x: string, a: string, b: string): boolean {
  const [p, q, r] = [rgbOf(x), rgbOf(a), rgbOf(b)];
  const d = q.map((v, i) => r[i] - v);
  const len = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  if (len < 900) return false;
  const t = q.reduce((n, v, i) => n + (p[i] - v) * d[i], 0) / len;
  return t > 0.04 && t < 0.96 && Math.hypot(...q.map((v, i) => p[i] - (v + d[i] * t))) < 14;
}
/** The colors of a logo that touch its other colors all round and hardly ever the open ground, and a white that only goes with the others: they read even when the ground has their color. */
function innerOf(p: Pixels, on: Uint8Array, colors: [string, number][]): string[] {
  const list = colors.filter(([, s]) => s >= 0.02).slice(0, 6).map(([c]) => ({ c, v: rgbOf(c) }));
  if (list.length < 2) return [];
  const step = Math.max(1, Math.round(Math.sqrt((p.w * p.h) / 90_000)));
  const label = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= p.w || y >= p.h || !on[y * p.w + x]) return -1;
    const i = (y * p.w + x) * 4;
    let best = 0;
    let far = Infinity;
    for (const [k, { v }] of list.entries()) {
      const d = (v[0] - p.px[i]) ** 2 + (v[1] - p.px[i + 1]) ** 2 + (v[2] - p.px[i + 2]) ** 2;
      if (d < far) (far = d), (best = k);
    }
    return best;
  };
  const out = list.map(() => ({ open: 0, held: 0 }));
  for (let y = 0; y < p.h; y += step)
    for (let x = 0; x < p.w; x += step) {
      const me = label(x, y);
      if (me < 0) continue;
      for (const [dx, dy] of LOOKS) {
        const it = label(x + dx, y + dy);
        if (it < 0) out[me].open++;
        else if (it !== me) out[me].held++;
      }
    }
  /**
   * White that goes with the other colors: the line round golden letters, the inside of a mark. It is there for a picture behind
   * the logo and costs nothing on white. White letters stand alone, with open ground all round them.
   */
  const along = (white: number): boolean => {
    const [gw, gh] = [Math.ceil(p.w / step), Math.ceil(p.h / step)];
    const left = new Uint8Array(gw * gh);
    for (let i = 0; i < left.length; i++) left[i] = label((i % gw) * step, Math.floor(i / gw) * step) === white ? 1 : 0;
    let [all, beside] = [0, 0];
    const stack: number[] = [];
    for (let i = 0; i < left.length; i++) {
      if (!left[i]) continue;
      let [n, open, held] = [0, 0, 0];
      stack.push(i);
      left[i] = 0;
      while (stack.length) {
        const k = stack.pop()!;
        const [gx, gy] = [k % gw, Math.floor(k / gw)];
        n++;
        for (const [dx, dy] of LOOKS) {
          const it = label(gx * step + dx, gy * step + dy);
          if (it < 0) open++;
          else if (it !== white) held++;
        }
        for (const [q, there] of [[k - 1, gx > 0], [k + 1, gx < gw - 1], [k - gw, gy > 0], [k + gw, gy < gh - 1]] as const) if (there && left[q]) (left[q] = 0), stack.push(q);
      }
      all += n;
      if (held >= 0.4 * (held + open)) beside += n;
    }
    return all > 0 && beside >= 0.9 * all;
  };
  return list.filter(({ c }, k) => out[k].held > 12 && (out[k].held >= 9 * out[k].open || (lum(c) > 0.75 && along(k)))).map(({ c }) => c);
}
/** Past the soft edge, on each side. */
const LOOKS = [[3, 0], [-3, 0], [0, 3], [0, -3]] as const;
/** The colors a page is painted in, biggest first, with the part each covers: only one exact shade over and over counts, so a photo adds none. */
export function flatsOf(p: Pixels, least = 0.003): [string, number][] {
  const n = new Map<number, number>();
  const all = p.px.length / 4;
  for (let i = 0; i < p.px.length; i += 4) {
    const c = (p.px[i] << 16) | (p.px[i + 1] << 8) | p.px[i + 2];
    n.set(c, (n.get(c) ?? 0) + 1);
  }
  return [...n]
    .filter(([, k]) => k >= all * least)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([c, k]): [string, number] => [hexOf([(c >> 16) & 255, (c >> 8) & 255, c & 255]), Math.round((k / all) * 10_000) / 10_000]);
}

/** Its solid ground: the one color all round its edge; "mixed" when the edge is painted in many; null when it is clear. */
function groundOf(p: Pixels): number[] | "mixed" | null {
  const at = (x: number, y: number) => (y * p.w + x) * 4;
  const edge: number[] = [];
  const sx = Math.max(1, Math.floor(p.w / 60));
  const sy = Math.max(1, Math.floor(p.h / 60));
  for (let x = 0; x < p.w; x += sx) edge.push(at(x, 0), at(x, p.h - 1));
  for (let y = 0; y < p.h; y += sy) edge.push(at(0, y), at(p.w - 1, y));
  const c = [0, 0, 0];
  let n = 0;
  for (const i of edge) {
    if (p.px[i + 3] < 230) continue;
    n++;
    for (let k = 0; k < 3; k++) c[k] += p.px[i + k];
  }
  if (n < edge.length * 0.97) return null;
  const mean = c.map((x) => x / n);
  const off = edge.filter((i) => Math.max(...[0, 1, 2].map((k) => Math.abs(p.px[i + k] - mean[k]))) > 22).length;
  return off <= edge.length * 0.03 ? mean : off > edge.length * 0.25 ? "mixed" : null;
}
/** Are there letters? Several separate shapes of about one height that stand on one line. */
function hasLetters(on: Uint8Array, w: number, h: number): boolean {
  if (w / h >= 2.4) return true;
  // At most 160 high: enough to tell letters, quick to walk.
  const s = Math.max(1, Math.ceil(h / 160));
  const W = Math.floor(w / s);
  const H = Math.floor(h / s);
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = on[y * s * w + x * s];
  const shapes: { top: number; bot: number; w: number }[] = [];
  const stack: number[] = [];
  for (let i = 0; i < g.length && shapes.length < 400; i++) {
    if (!g[i]) continue;
    let [x0, x1, y0, y1, n] = [W, 0, H, 0, 0];
    stack.push(i);
    g[i] = 0;
    while (stack.length) {
      const k = stack.pop()!;
      const x = k % W;
      const y = (k - x) / W;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && g[k - 1]) (g[k - 1] = 0), stack.push(k - 1);
      if (x < W - 1 && g[k + 1]) (g[k + 1] = 0), stack.push(k + 1);
      if (y > 0 && g[k - W]) (g[k - W] = 0), stack.push(k - W);
      if (y < H - 1 && g[k + W]) (g[k + W] = 0), stack.push(k + W);
    }
    if (n >= 5) shapes.push({ top: y0, bot: y1, w: x1 - x0 + 1 });
  }
  const letters = shapes.filter((a) => a.bot - a.top + 1 >= H * 0.05 && a.bot - a.top + 1 <= H * 0.72 && a.w <= W * 0.4);
  const line = Math.max(0, ...letters.map((a) => letters.filter((b) => Math.abs(b.bot - a.bot) <= Math.max(2, H * 0.03) && Math.abs(b.bot - b.top - (a.bot - a.top)) <= (a.bot - a.top + 1) * 0.45).length));
  return line >= (w / h >= 1.5 ? 3 : 4);
}
export interface Measured {
  /** The logo's real edges in the picture. */
  x: number;
  y: number;
  w: number;
  h: number;
  colors: [string, number][];
  inner?: string[];
  box?: string;
  letters: boolean;
  photo?: boolean;
}
/** Null for a picture with nothing in it. */
export function measure(p: Pixels): Measured | null {
  const edge = groundOf(p);
  const photo = edge === "mixed";
  const ground = edge === "mixed" ? null : edge;
  const on = new Uint8Array(p.w * p.h);
  let [x0, x1, y0, y1, n] = [p.w, -1, p.h, -1, 0];
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const i = (y * p.w + x) * 4;
      if (p.px[i + 3] < 40) continue;
      if (ground && Math.max(Math.abs(p.px[i] - ground[0]), Math.abs(p.px[i + 1] - ground[1]), Math.abs(p.px[i + 2] - ground[2])) < 26) continue;
      on[y * p.w + x] = 1;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  if (x1 < x0 || n < Math.max(12, p.w * p.h * 0.002)) return null;
  const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
  if (w < 6 || h < 6) return null;
  const cut = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) cut.set(on.subarray((y + y0) * p.w + x0, (y + y0) * p.w + x0 + w), y * w);
  const letters = hasLetters(cut, w, h);
  const colors = colorsOf(p, (i) => !on[i >> 2]);
  if (!colors.length) return null;
  const inside = innerOf(p, on, colors);
  const inner = inside.length ? { inner: inside } : {};
  const g = ground ? hexOf(ground) : null;
  // A white ground is no box: the logo is cut to its edges and sits on the page's white strip. A colored one is part of the logo.
  return g && lum(g) < 0.9 ? { x: 0, y: 0, w: p.w, h: p.h, colors: [[g, 0.5], ...colors.map(([c, s]): [string, number] => [c, s / 2])], box: g, letters } : { x: x0, y: y0, w, h, colors, ...inner, ...(g ? { box: WHITE } : {}), letters, ...(photo ? { photo } : {}) };
}

/** What the bytes themselves say: a picture made of pixels. The library would draw an SVG or a PDF too, whatever the file is called. */
function isPixels(b: Uint8Array): boolean {
  const four = (at: number) => String.fromCharCode(...b.subarray(at, at + 4));
  return /^image\/(png|jpeg|gif|webp)$/.test(sniffIcon(b) ?? "") || (four(4) === "ftyp" && /^(avif|avis|mif1)$/.test(four(8))) || /^(II\*\0|MM\0\*)$/.test(four(0));
}
/** A drawing by its bytes, also one whose DOCTYPE holds names of its own, as some drawing programs write it. */
export function isDrawing(b: Uint8Array): boolean {
  if (sniffIcon(b) === "image/svg+xml") return true;
  const head = Buffer.from(b.subarray(0, 8_192)).toString("utf8").replace(/^\uFEFF/, "").trimStart();
  return /^<(\?xml|!--|!doctype svg|svg)/i.test(head) && /<svg[\s>]/i.test(head) && !/<html[\s>]/i.test(head);
}
/** An SVG's pixels, drawn inside this size. */
const svgPixels = async (svg: string, w: number, h: number): Promise<Pixels | null> => {
  const d = await drawing({ svg: Buffer.from(svg), w, h, as: "pixels" });
  return d && { px: d.data, w: d.w, h: d.h };
};
const rawOf = async (sharp: SharpFn, b: Buffer, w: number, h: number): Promise<Pixels> => {
  if (!isPixels(b)) throw new Error("not a picture");
  const r = await sharp(b, { failOn: "error", limitInputPixels: PIXELS_MOST, animated: false }).resize(w, h, { fit: "inside", withoutEnlargement: true }).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { px: r.data, w: r.info.width, h: r.info.height };
};

/** A picture under PNG_KEEP: fewer shades first, then smaller, step by step. */
async function small(sharp: SharpFn, png: Buffer): Promise<Buffer> {
  if (png.length <= PNG_KEEP) return png;
  let out = await sharp(png).png({ palette: true, quality: 90 }).toBuffer();
  for (let k = 2; out.length > PNG_KEEP && k <= 8; k *= 2) out = await sharp(png).resize(Math.round(KEEP_W / k), Math.round(KEEP_H / k), { fit: "inside", withoutEnlargement: true }).png({ palette: true, quality: 85 }).toBuffer();
  return out;
}

/** An SVG (as it came, or cleaned) as a logo: cleaned, cut to its edges, measured. */
export async function drawSvg(input: string | CleanSvg): Promise<(Drawn & { text: boolean }) | null> {
  const c = typeof input === "string" ? cleaned(input) : input;
  const sharp = await loadSharp();
  if (!c || !sharp || c.w / c.h > 40 || c.h / c.w > 12) return null;
  try {
    const k = Math.min(1400 / c.w, 320 / c.h);
    const box = boxOf(c.svg);
    const p = await svgPixels(reframe(c.svg, box, Math.max(1, Math.round(c.w * k)), Math.max(1, Math.round(c.h * k))), 1400, 320);
    const m = p && measure(p);
    if (!p || !m) return null;
    // Seen through its real edges, so every logo is drawn at its true size.
    const s = c.w / p.w;
    const cut = [box[0] + m.x * s, box[1] + m.y * (c.h / p.h), m.w * s, m.h * (c.h / p.h)];
    const svg = reframe(c.svg, cut);
    let src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
    if (svg.length > SVG_KEEP) {
      const f = Math.min(KEEP_W / m.w, KEEP_H / m.h);
      const d = await drawing({ svg: Buffer.from(reframe(c.svg, cut, Math.max(1, Math.round(m.w * f)), Math.max(1, Math.round(m.h * f)))), as: "png" });
      if (!d) return null;
      const png = await small(sharp, d.data);
      src = `data:image/png;base64,${png.toString("base64")}`;
    }
    return { src, w: Math.round(m.w), h: Math.round(m.h), colors: m.colors, ...(m.inner ? { inner: m.inner } : {}), ...(m.box ? { box: m.box } : {}), letters: m.letters, ...(m.photo ? { photo: true } : {}), text: c.text };
  } catch {
    return null;
  }
}
/** A PNG, JPG, WebP, GIF or AVIF as a logo: drawn again from its pixels, cut to its edges, measured. */
export async function drawRaster(bytes: Uint8Array): Promise<Drawn | null> {
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    const p = await rawOf(sharp, Buffer.from(bytes), 1600, 800);
    const m = measure(p);
    if (!m) return null;
    let img = sharp(p.px, { raw: { width: p.w, height: p.h, channels: 4 } }).extract({ left: m.x, top: m.y, width: m.w, height: m.h });
    if (m.w > KEEP_W || m.h > KEEP_H) img = sharp(await img.png().toBuffer()).resize(KEEP_W, KEEP_H, { fit: "inside" });
    const out = await small(sharp, await img.png({ compressionLevel: 9 }).toBuffer());
    return { src: `data:image/png;base64,${out.toString("base64")}`, w: m.w, h: m.h, colors: m.colors, ...(m.inner ? { inner: m.inner } : {}), ...(m.box ? { box: m.box } : {}), letters: m.letters, ...(m.photo ? { photo: true } : {}) };
  } catch {
    return null;
  }
}
/** Any logo file by its bytes. */
export const drawAny = async (bytes: Uint8Array, type: string | null): Promise<(Drawn & { text?: boolean }) | null> => (type === "image/svg+xml" || isDrawing(bytes) ? drawSvg(Buffer.from(bytes).toString("utf8").replace(/^\uFEFF/, "")) : drawRaster(bytes));

/** A logo in a finished look (./types.ts PageBrand) as a PNG, for what cannot draw an SVG (a PDF, an email). `scale` times the size it is shown at. */
export async function logoPng(logo: { src: string; w: number; h: number } | null, scale = 2): Promise<{ png: Uint8Array; w: number; h: number } | null> {
  const m = logo ? /^data:(image\/[a-z+.-]+);base64,/i.exec(logo.src) : null;
  const sharp = await loadSharp();
  if (!logo || !m || !sharp) return null;
  try {
    const bytes = Buffer.from(logo.src.slice(m[0].length), "base64");
    const [w, h] = [Math.max(1, Math.round(logo.w * scale)), Math.max(1, Math.round(logo.h * scale))];
    const svg = m[1].toLowerCase() === "image/svg+xml" ? cleaned(bytes.toString("utf8")) : null;
    if (/svg/i.test(m[1]) && !svg) return null;
    if (!svg && !isPixels(bytes)) return null;
    const png = svg
      ? (await drawing({ svg: Buffer.from(reframe(svg.svg, boxOf(svg.svg), w, h)), w, h, grow: true, as: "png" }))?.data
      : await sharp(bytes, { limitInputPixels: PIXELS_MOST }).resize(w, h, { fit: "inside" }).png({ compressionLevel: 9 }).toBuffer();
    return png ? { png, w: logo.w, h: logo.h } : null;
  } catch {
    return null;
  }
}

/* ---------- tab icons and first screens ---------- */

/** The largest picture in an .ico as pixels: a PNG inside it, or a 32, 24, 8 or 4 bit bitmap. */
async function icoPixels(sharp: SharpFn, b: Buffer): Promise<Pixels | null> {
  const n = Math.min(b.readUInt16LE(4), 40);
  let best: { w: number; off: number; len: number; bits: number } | null = null;
  for (let k = 0; k < n && 6 + 16 * k + 16 <= b.length; k++) {
    const e = 6 + 16 * k;
    const w = b[e] || 256;
    const bits = b.readUInt16LE(e + 6);
    if (!best || w > best.w || (w === best.w && bits > best.bits)) best = { w, off: b.readUInt32LE(e + 12), len: b.readUInt32LE(e + 8), bits };
  }
  if (!best || best.off + 40 > b.length) return null;
  const d = b.subarray(best.off, Math.min(b.length, best.off + best.len));
  if (d[0] === 0x89 && d[1] === 0x50) return rawOf(sharp, d, 256, 256);
  const [hs, w, h2, bpp] = [d.readUInt32LE(0), d.readInt32LE(4), d.readInt32LE(8), d.readUInt16LE(14)];
  const h = Math.abs(h2) >> 1;
  if (w < 1 || h < 1 || w > 512 || h > 512 || ![32, 24, 8, 4, 1].includes(bpp)) return null;
  const used = d.readUInt32LE(32) || (bpp <= 8 ? 1 << bpp : 0);
  const pal = hs;
  const at = pal + (bpp <= 8 ? used * 4 : 0);
  const row = (((w * bpp + 31) >> 5) << 2) >>> 0;
  const maskAt = at + row * h;
  const maskRow = ((w + 31) >> 5) << 2;
  const px = Buffer.alloc(w * h * 4);
  let clear = true;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const from = at + (h - 1 - y) * row;
      if (bpp >= 24) {
        const i = from + (x * bpp) / 8;
        if (i + 2 >= d.length) return null;
        (px[o] = d[i + 2]), (px[o + 1] = d[i + 1]), (px[o + 2] = d[i]), (px[o + 3] = bpp === 32 ? d[i + 3] : 255);
      } else {
        const v = d[from + ((x * bpp) >> 3)];
        const c = pal + 4 * (bpp === 8 ? v : bpp === 4 ? (x & 1 ? v & 15 : v >> 4) : (v >> (7 - (x & 7))) & 1);
        if (c + 2 >= d.length) return null;
        (px[o] = d[c + 2]), (px[o + 1] = d[c + 1]), (px[o + 2] = d[c]), (px[o + 3] = 255);
      }
      if (bpp !== 32) {
        const m = maskAt + (h - 1 - y) * maskRow + (x >> 3);
        if (m < d.length && (d[m] >> (7 - (x & 7))) & 1) px[o + 3] = 0;
      }
      if (px[o + 3]) clear = false;
    }
  // An old 32 bit icon that never set its alpha is solid.
  if (clear) for (let i = 3; i < px.length; i += 4) px[i] = 255;
  return { px, w, h };
}
/** A tab icon's colors, with the part of it each covers. Empty when it cannot be read. */
export async function iconColors(bytes: Uint8Array, type: string | null): Promise<[string, number][]> {
  const sharp = await loadSharp();
  if (!sharp) return [];
  try {
    let p: Pixels | null = null;
    if (type === "image/x-icon") p = await icoPixels(sharp, Buffer.from(bytes));
    else if (type === "image/svg+xml" || isDrawing(bytes)) {
      const c = cleaned(Buffer.from(bytes).toString("utf8").replace(/^\uFEFF/, ""));
      if (c) p = await svgPixels(reframe(c.svg, boxOf(c.svg), 128, Math.max(1, Math.round((128 * c.h) / c.w))), 128, 128);
    } else p = await rawOf(sharp, Buffer.from(bytes), 128, 128);
    return p ? colorsOf(p, undefined, 0.03) : [];
  } catch {
    return [];
  }
}
/** The first screen of a site, small enough to count: every color on it with the part it covers. */
export async function screenPixels(bytes: Uint8Array): Promise<Pixels | null> {
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    if (!isPixels(bytes)) return null;
    // Its own pixels, no smoothing: a color is counted as it was painted.
    const r = await sharp(Buffer.from(bytes), { failOn: "error", limitInputPixels: PIXELS_MOST }).resize(1280, 1280, { fit: "inside", withoutEnlargement: true, kernel: "nearest" }).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // One screen only, whatever was sent.
    const h = Math.min(r.info.height, Math.round(r.info.width * 0.7));
    return { px: r.data.subarray(0, r.info.width * h * 4), w: r.info.width, h };
  } catch {
    return null;
  }
}
/** The part of a screen painted in this color (a shade either way counts). */
export function shareOf(p: Pixels, hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  let k = 0;
  for (let i = 0; i < p.px.length; i += 4) if (Math.abs(p.px[i] - r) <= 10 && Math.abs(p.px[i + 1] - g) <= 10 && Math.abs(p.px[i + 2] - b) <= 10) k++;
  return k / (p.px.length / 4);
}
/** Can the whole of it be made out on white, and on a dark ground? */
export const grounds = (d: Pick<Drawn, "colors" | "box" | "inner">): { onLight: boolean; onDark: boolean } => {
  if (d.box) return lum(d.box) > 0.9 ? { onLight: true, onDark: false } : { onLight: true, onDark: true };
  const all = d.colors.reduce((n, x) => n + x[1], 0) || 1;
  const on = (g: string) => {
    const seen = d.colors.filter(([c]) => con(c, g) >= 2.6);
    const held = seen.length ? d.colors.filter(([c]) => con(c, g) < 2.6 && d.inner?.includes(c)) : [];
    return [...seen, ...held].reduce((n, [, s]) => n + s, 0) / all >= 0.95;
  };
  return { onLight: on(WHITE), onDark: on("#14181d") };
};
