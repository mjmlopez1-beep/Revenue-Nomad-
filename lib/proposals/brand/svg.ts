/**
 * A company's SVG logo made safe and whole: rebuilt from an allow-list, never passed on as it came. Pure.
 *
 * Kept: shapes, groups, gradients, clips, masks, patterns, symbols and `use` inside the file, and a picture embedded as data.
 * Gone: scripts, event handlers, links, styles, fonts, text (its letters would be drawn in the wrong font), filters, animation,
 * and every address outside the file. What a style sheet says of a shape (its fill, that it is hidden) is written onto the
 * shape. Colors a drawing library cannot read (lab, oklch) become plain hex. A missing viewBox is added, so the logo scales.
 * What is copied over and over (`use` in `use`) is counted as often as it is drawn: a small file is not a day's drawing.
 */
import { cssColor, lengthOf, sheetOf, Styles } from "./css";
import { spend } from "./fuel";
import { isEl, parse, walk, type El } from "./markup";

/** Tag and attribute names an SVG writes with capitals. */
const CASE: Record<string, string> = Object.assign(Object.create(null), {
  lineargradient: "linearGradient", radialgradient: "radialGradient", clippath: "clipPath", viewbox: "viewBox", preserveaspectratio: "preserveAspectRatio", gradientunits: "gradientUnits",
  gradienttransform: "gradientTransform", spreadmethod: "spreadMethod", patternunits: "patternUnits", patterncontentunits: "patternContentUnits", patterntransform: "patternTransform",
  clippathunits: "clipPathUnits", maskunits: "maskUnits", maskcontentunits: "maskContentUnits",
});
const TAGS = new Set(["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "defs", "lineargradient", "radialgradient", "stop", "clippath", "mask", "use", "symbol", "pattern", "image"]);
/** Drawn as a plain group: a link or a switch round the shapes. */
const AS_GROUP = new Set(["a", "switch"]);
const NUMBERS = new Set(["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height", "offset", "fx", "fy", "fr", "stroke-width", "stroke-miterlimit", "stroke-dashoffset", "stroke-opacity", "fill-opacity", "stop-opacity", "opacity", "stroke-dasharray"]);
const WORDS: Record<string, RegExp> = Object.assign(Object.create(null), {
  "fill-rule": /^(nonzero|evenodd)$/, "clip-rule": /^(nonzero|evenodd)$/, "stroke-linecap": /^(butt|round|square)$/, "stroke-linejoin": /^(miter|round|bevel)$/, gradientunits: /^(userSpaceOnUse|objectBoundingBox)$/, spreadmethod: /^(pad|reflect|repeat)$/,
  patternunits: /^(userSpaceOnUse|objectBoundingBox)$/, patterncontentunits: /^(userSpaceOnUse|objectBoundingBox)$/, clippathunits: /^(userSpaceOnUse|objectBoundingBox)$/, maskunits: /^(userSpaceOnUse|objectBoundingBox)$/, maskcontentunits: /^(userSpaceOnUse|objectBoundingBox)$/, "mask-type": /^(alpha|luminance)$/, preserveaspectratio: /^[a-zA-Z ]{1,30}$/,
});
const PAINT = ["fill", "stroke", "stop-color"] as const;
const DATA_IMAGE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i;
/** What an SVG may weigh, coming in and going out, in letters. */
const IN_MOST = 1_500_000;
const OUT_MOST = 1_200_000;
const SHAPES_MOST = 6_000;
/** The most shapes there may be to draw once every copy is made. */
const COPIES_MOST = 20_000;
/**
 * The most numbers one shape's line may hold, and the most work all of it may be, every copy made: a line can cross itself, so
 * what it takes grows with the square of its length. Of 1,614 drawings on real sites the longest line held 3,879 numbers, and the heaviest came to 32,000.
 */
export const LINE_MOST = 5_000;
export const EFFORT_MOST = 40_000;
/** What one shape takes. */
const effort = (el: El): number => {
  let [numbers, letters] = [0, 0];
  for (const k of ["d", "points"]) for (const [x] of (el.at[k] ?? "").matchAll(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-df-z]/gi)) x > "9" ? letters++ : numbers++;
  const n = Math.max(numbers, letters);
  return n > LINE_MOST ? Infinity : 20 + n + (n * n) / 2_000;
};
/** A paint is a name, a color or a part of the file: never longer. */
const PAINT_MOST = 400;

export interface CleanSvg {
  svg: string;
  w: number;
  h: number;
  /** Letters written as text were left out: what is drawn may be only a part of the logo. */
  text: boolean;
}
export interface SvgOpts {
  /** What the page's style sheets say, for a logo drawn in the page itself. */
  styles?: Styles;
  /** The color of the words round it, for shapes that take it ("currentColor"). */
  color?: string;
  /** A symbol kept elsewhere in the page, by its id. */
  outside?: (id: string) => El | null;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
/** The part of this file a link names ("#a"), or null for anything outside it. */
const hash = (v: string): string | null => /^#([^"')\s]{1,200})$/.exec(v.trim())?.[1] ?? null;
/** The part of this file a paint or a clip names ("url(#a)"). */
const local = (v: string): string | null => /^url\(\s*["']?#([^"')\s]{1,200})["']?\s*\)$/.exec(v.trim())?.[1] ?? null;

export function cleanSvg(input: string | El, o: SvgOpts = {}): CleanSvg | null {
  let top: El | null;
  let styles = o.styles;
  if (typeof input === "string") {
    if (input.length > IN_MOST) return null;
    const doc = parse(input);
    top = null;
    for (const x of walk(doc)) if (x.tag === "svg") {
      top = x;
      break;
    }
    if (!top) return null;
    const css: string[] = [];
    for (const x of walk(top)) if (x.tag === "style") css.push(x.kids.filter((k): k is string => typeof k === "string").join(""));
    styles = new Styles(sheetOf(css));
  } else top = input;

  const ids = new Map<string, string>();
  const idOf = (raw: string) => {
    let v = ids.get(raw);
    if (!v) ids.set(raw, (v = `i${ids.size + 1}`));
    return v;
  };
  const here = new Set<string>();
  for (const x of walk(top)) if (x.at.id) here.add(x.at.id);
  const wanted: string[] = [];
  const refer = (id: string) => {
    if (!here.has(id) && !wanted.includes(id) && wanted.length < 30) wanted.push(id);
    return idOf(id);
  };
  let text = false;
  let shapes = 0;
  let size = 0;

  const paint = (el: El, k: (typeof PAINT)[number], raw: string, out: string[]) => {
    if (raw.length > PAINT_MOST) return;
    const v = (styles?.fill(el, raw) ?? raw).trim();
    if (/^(none|transparent)$/i.test(v)) return void out.push(`${k}="none"`);
    const end = v.indexOf(")");
    const ref = end < 0 ? null : local(v.slice(0, end + 1));
    if (ref) return void out.push(`${k}="url(#${refer(ref)})"`);
    const c = /^currentcolor$/i.test(v) ? { hex: colorOf(el), a: 1 } : cssColor(v);
    if (!c) return;
    out.push(`${k}="${c.hex}"`);
    if (c.a < 1) out.push(`${k === "stop-color" ? "stop" : k}-opacity="${c.a.toFixed(3)}"`);
  };
  /** The color words would have here. */
  const colorOf = (el: El): string => {
    for (let x: El | null = el; x && x.tag !== "#root"; x = x.up) {
      const v = styleOf(x).color ?? x.at.color;
      const c = v ? cssColor(styles?.fill(x, v) ?? v) : null;
      if (c) return c.hex;
      if (x === top) break;
    }
    return o.color ?? "#000000";
  };
  /** What the page's style sheets and the shape's own style say. */
  const said = new Map<El, Record<string, string>>();
  const styleOf = (el: El): Record<string, string> => {
    let own = said.get(el);
    if (own) return own;
    said.set(el, (own = Object.create(null) as Record<string, string>));
    if (styles) Object.assign(own, styles.of(el));
    for (const d of (el.at.style ?? "").split(";")) {
      const k = d.indexOf(":");
      if (k > 0 && d.length < 2 * PAINT_MOST) own[d.slice(0, k).trim().toLowerCase()] = d.slice(k + 1).replace(/!\s*important/i, "").trim();
    }
    return own;
  };
  const make = (el: El, depth: number): string => {
    if (shapes > SHAPES_MOST || depth > 60 || size > OUT_MOST) return "";
    if (el.tag === "text" || el.tag === "foreignobject") {
      // A drawing program's own note to itself ("requiredExtensions"), or no words at all, leaves nothing out.
      if (!el.at.requiredextensions && [...walk(el)].some((x) => x.tag !== "style" && x.kids.some((k) => typeof k === "string" && k.trim()))) text = true;
      return "";
    }
    const group = AS_GROUP.has(el.tag);
    if (!TAGS.has(el.tag) && !group) return "";
    spend(200);
    const st = styleOf(el);
    if (/^none$/i.test(st.display ?? el.at.display ?? "") || /^hidden$/i.test(st.visibility ?? el.at.visibility ?? "")) return "";
    shapes++;
    const tag = group ? "g" : CASE[el.tag] ?? el.tag;
    const out: string[] = [];
    if (el.at.id) out.push(`id="${idOf(el.at.id)}"`);
    for (const k of PAINT) {
      const v = st[k] ?? el.at[k];
      if (v) paint(el, k, v, out);
    }
    for (const k in el.at) {
      const v = el.at[k];
      if (k === "d" && el.tag === "path") {
        if (/^[\d\s,.eE+\-a-zA-Z]*$/.test(v)) out.push(`d="${v.trim()}"`);
      } else if (k === "points") {
        if (/^[\d\s,.eE+-]*$/.test(v)) out.push(`points="${v.trim()}"`);
      } else if (k === "transform" || k === "gradienttransform" || k === "patterntransform") {
        if (/^[\d\s,.()eE+\-a-zA-Z]*$/.test(v)) out.push(`${CASE[k] ?? k}="${v.trim()}"`);
      } else if (k === "viewbox") {
        if (el !== top && /^[\d\s,.eE+-]+$/.test(v)) out.push(`viewBox="${v.trim()}"`);
      } else if (WORDS[k]) {
        if (WORDS[k].test(v.trim())) out.push(`${CASE[k] ?? k}="${v.trim()}"`);
      } else if (k === "clip-path" || k === "mask") {
        const ref = local(v);
        if (ref) out.push(`${k}="url(#${refer(ref)})"`);
      } else if (k === "href" || k === "xlink:href") {
        if (k === "xlink:href" && el.at.href) continue;
        if (el.tag === "image") {
          if (DATA_IMAGE.test(v)) out.push(`href="${v.replace(/\s+/g, "")}"`, `xlink:href="${v.replace(/\s+/g, "")}"`);
        } else if (el.tag === "use" || el.tag.endsWith("gradient") || el.tag === "pattern") {
          const ref = hash(v);
          if (ref) out.push(`xlink:href="#${refer(ref)}"`);
        }
      } else if (NUMBERS.has(k) && el !== top && !(k in st)) {
        if (/^[\d\s,.eE+\-%a-z]{1,200}$/.test(v)) out.push(`${k}="${esc(v.trim())}"`);
      }
    }
    for (const k in st) {
      if (k === "clip-path" || k === "mask") {
        const ref = local(st[k]);
        if (ref) out.push(`${k}="url(#${refer(ref)})"`);
      } else if ((NUMBERS.has(k) && k !== "width" && k !== "height") || k === "stroke-width") {
        if (/^[\d\s,.eE+\-%a-z]{1,200}$/.test(st[k])) out.push(`${k}="${esc(st[k])}"`);
      } else if (WORDS[k]?.test(st[k])) out.push(`${CASE[k] ?? k}="${st[k]}"`);
    }
    // A picture or a copy of something outside the file: nothing is left of it.
    if ((tag === "image" || tag === "use") && !out.some((x) => x.includes('href="'))) return "";
    const inner = el.kids.filter(isEl).map((x) => make(x, depth + 1)).join("");
    if (el === top) return inner;
    const s = `<${tag}${out.length ? ` ${out.join(" ")}` : ""}${inner ? `>${inner}</${tag}>` : "/>"}`;
    size += s.length - inner.length;
    return s;
  };

  let body = make(top, 0);
  // The outer svg's own paint passes down to every shape that has none.
  const root: string[] = [];
  const st0 = styleOf(top);
  for (const k of ["fill", "stroke"] as const) {
    const v = st0[k] ?? top.at[k];
    if (v) paint(top, k, v, root);
  }
  for (const k of ["fill-rule", "clip-rule", "stroke-width", "stroke-linecap", "stroke-linejoin"]) if (top.at[k] && /^[\w.\s-]{1,40}$/.test(top.at[k])) root.push(`${k}="${top.at[k].trim()}"`);
  // Symbols kept elsewhere in the page come along.
  for (let k = 0; k < wanted.length; k++) {
    const x = o.outside?.(wanted[k]);
    if (x) body = `<defs>${make(x, 1)}</defs>${body}`;
  }
  if (!shapes || !/<(path|rect|circle|ellipse|line|polyline|polygon|image|use)\b/.test(body) || size > OUT_MOST || shapes > SHAPES_MOST) return null;
  const work = toDraw(body);
  if (work.shapes > COPIES_MOST || work.effort > EFFORT_MOST) return null;

  const num = (v: string | undefined) => (v && !/%|vw|vh|auto|inherit/i.test(v) ? lengthOf(v) : null);
  let box = /^[\s,]*(-?[\d.]+(?:e-?\d+)?)[\s,]+(-?[\d.]+(?:e-?\d+)?)[\s,]+([\d.]+)[\s,]+([\d.]+)[\s,]*$/i.exec(top.at.viewbox ?? "")?.slice(1).map(Number) ?? null;
  if (box && !(box[2] > 0 && box[3] > 0 && box.every((n) => Number.isFinite(n)))) box = null;
  if (!box) {
    // One symbol and nothing else ("<svg><use href='#logo'/></svg>"): the symbol's own box.
    const only = top.kids.filter(isEl);
    const ref = only.length === 1 && only[0].tag === "use" ? hash(only[0].at.href ?? only[0].at["xlink:href"] ?? "") : null;
    const sym = ref ? o.outside?.(ref) ?? [...walk(top)].find((x) => x.at.id === ref) : null;
    const v = sym?.at.viewbox?.trim().split(/[\s,]+/).map(Number);
    if (v?.length === 4 && v[2] > 0 && v[3] > 0 && v.every((n) => Number.isFinite(n))) box = [0, 0, v[2], v[3]];
  }
  if (!box) {
    const w = num(top.at.width) ?? num(st0.width);
    const h = num(top.at.height) ?? num(st0.height);
    box = [0, 0, w && w > 0 ? w : 300, h && h > 0 ? h : 150];
  }
  return { svg: wrap(box, root.join(" "), body), w: box[2], h: box[3], text };
}
/** How many shapes a browser has to draw, and how much work they are, every copy made: a `use` in a `use`, a clip in a clip. One that holds itself is never done. */
function toDraw(body: string): { shapes: number; effort: number } {
  const top = parse(`<svg>${body}</svg>`);
  const at = new Map<string, El>();
  for (const x of walk(top)) if (x.at.id && !at.has(x.at.id)) at.set(x.at.id, x);
  const known = new Map<El, { shapes: number; effort: number }>();
  const count = (el: El): { shapes: number; effort: number } => {
    const was = known.get(el);
    if (was) return was;
    known.set(el, { shapes: Infinity, effort: Infinity });
    const n = { shapes: 1, effort: effort(el) };
    const add = (x: El) => {
      const m = count(x);
      (n.shapes += m.shapes), (n.effort += m.effort);
    };
    for (const x of el.kids) if (isEl(x)) add(x);
    for (const k of ["xlink:href", "clip-path", "mask", "fill", "stroke"]) {
      const v = el.at[k];
      const to = v ? at.get(hash(v) ?? local(v) ?? "") : undefined;
      if (to && !to.tag.endsWith("gradient")) add(to);
    }
    known.set(el, n);
    return n;
  };
  return count(top);
}
const n3 = (x: number) => String(Math.round(x * 1000) / 1000);
const wrap = (b: number[], root: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${b.map(n3).join(" ")}" width="${n3(b[2])}" height="${n3(b[3])}"${root ? ` ${root}` : ""}>${body}</svg>`;
const HEAD = /^<svg xmlns="[^"]+" xmlns:xlink="[^"]+" viewBox="([^"]+)" width="[^"]+" height="[^"]+"/;
/** The same drawing (one cleanSvg made) seen through another box, at another size. */
export function reframe(svg: string, box: number[], w = box[2], h = box[3]): string {
  return svg.replace(HEAD, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${box.map(n3).join(" ")}" width="${n3(w)}" height="${n3(h)}"`);
}
export const boxOf = (svg: string): number[] => (HEAD.exec(svg)?.[1] ?? "0 0 1 1").split(" ").map(Number);
