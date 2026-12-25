/**
 * A small, forgiving reader of HTML and SVG, enough to find a logo, its link and the few elements whose look says what a brand
 * is. Pure. The markup comes from any website, so it is scanned by hand (no regular expression runs over the page), once from its
 * start to its end, the tree has a fixed most of elements and depth, and walking it is counted (./fuel.ts).
 */
import { spend } from "./fuel";

export interface El {
  tag: string;
  /** Names in lower case, values with entities decoded. */
  at: Record<string, string>;
  kids: (El | string)[];
  up: El | null;
  /** Its place in the page. */
  i: number;
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
/** Read as text up to their own end tag. */
const RAW = new Set(["script", "style", "textarea", "title", "xmp"]);
/** One of these ends an open one of the same kind beside it. */
const BESIDE = new Set(["li", "p", "option", "dt", "dd", "tr", "td", "th"]);
const ELEMENTS_MOST = 40_000;
const DEPTH_MOST = 240;

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", reg: "®", trade: "™", copy: "©" };
export const entities = (s: string): string =>
  !s.includes("&")
    ? s
    : s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e: string) => {
        if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
        const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return n > 31 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " ";
      });

/** Small letters, every one in its old place: "\u0130" alone would grow by one and move all that follows. */
const small = (s: string): string => {
  const t = s.toLowerCase();
  return t.length === s.length ? t : s.replace(/[A-Z]+/g, (x) => x.toLowerCase());
};
const isName = (c: number) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 45 || c === 58 || c === 95;
const isSpace = (c: number) => c === 32 || c === 10 || c === 9 || c === 13 || c === 12;

export function parse(src: string): El {
  const root: El = { tag: "#root", at: Object.create(null), kids: [], up: null, i: 0 };
  const lower = small(src);
  /** How many of each tag are open here: an end tag nobody opened is passed by at once. */
  const open = new Map<string, number>();
  spend(src.length);
  let cur = root;
  let depth = 0;
  let count = 0;
  let svg = 0;
  let i = 0;
  const n = src.length;
  const shut = () => {
    if (cur.tag === "svg") svg--;
    open.set(cur.tag, open.get(cur.tag)! - 1);
    cur = cur.up!;
    depth--;
  };
  /** Words, with the room between them made one space, beside the words before them. */
  const text = (t: string) => {
    if (!t || cur === root) return;
    const say = entities(t).replace(/\s+/g, " ");
    const last = cur.kids.length - 1;
    if (typeof cur.kids[last] === "string") cur.kids[last] += say;
    else cur.kids.push(say);
  };
  while (i < n && count < ELEMENTS_MOST) {
    const lt = src.indexOf("<", i);
    if (lt < 0) {
      text(src.slice(i));
      break;
    }
    if (lt > i) text(src.slice(i, lt));
    if (src.startsWith("<!--", lt)) {
      const e = src.indexOf("-->", lt + 4);
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (src.startsWith("<![CDATA[", lt)) {
      const e = src.indexOf("]]>", lt + 9);
      text(src.slice(lt + 9, e < 0 ? n : e));
      i = e < 0 ? n : e + 3;
      continue;
    }
    const c1 = src.charCodeAt(lt + 1);
    if (c1 === 33 || c1 === 63) {
      // A doctype or an XML declaration. A doctype with its own entities ends at "]>".
      const e = src.indexOf(">", lt);
      const b = e < 0 ? -1 : src.slice(lt, e).indexOf("[");
      const end = b > 0 ? src.indexOf("]>", lt + b) + 1 : e;
      i = end <= 0 ? n : end + 1;
      continue;
    }
    const closing = c1 === 47;
    let j = lt + (closing ? 2 : 1);
    const from = j;
    while (j < n && isName(src.charCodeAt(j))) j++;
    if (j === from) {
      text("<");
      i = lt + 1;
      continue;
    }
    const tag = lower.slice(from, j);
    if (closing) {
      const e = src.indexOf(">", j);
      i = e < 0 ? n : e + 1;
      if (open.get(tag)) {
        while (cur.tag !== tag) shut();
        shut();
      }
      continue;
    }
    const at: Record<string, string> = Object.create(null);
    let self = false;
    // Attributes, one at a time.
    while (j < n) {
      while (j < n && isSpace(src.charCodeAt(j))) j++;
      const c = src.charCodeAt(j);
      if (c === 62) {
        j++;
        break;
      }
      if (c === 47) {
        self = src.charCodeAt(j + 1) === 62;
        j++;
        continue;
      }
      const a0 = j;
      while (j < n) {
        const k = src.charCodeAt(j);
        if (k === 61 || k === 62 || k === 47 || isSpace(k)) break;
        j++;
      }
      if (j === a0) {
        j++;
        continue;
      }
      const name = lower.slice(a0, j);
      while (j < n && isSpace(src.charCodeAt(j))) j++;
      let val = "";
      if (src.charCodeAt(j) === 61) {
        j++;
        while (j < n && isSpace(src.charCodeAt(j))) j++;
        const q = src.charCodeAt(j);
        if (q === 34 || q === 39) {
          const e = src.indexOf(q === 34 ? '"' : "'", j + 1);
          val = src.slice(j + 1, e < 0 ? n : e);
          j = e < 0 ? n : e + 1;
        } else {
          const v0 = j;
          while (j < n && src.charCodeAt(j) !== 62 && !isSpace(src.charCodeAt(j))) j++;
          val = src.slice(v0, j);
        }
      }
      if (name !== "__proto__" && !(name in at)) at[name] = entities(val);
    }
    i = j;
    if (BESIDE.has(tag)) {
      let x: El | null = cur;
      for (let k = 0; x && x !== root && k < 4; k++, x = x.up) {
        if (x.tag === tag) {
          while (cur !== x) shut();
          shut();
          break;
        }
        if (x.tag === "ul" || x.tag === "ol" || x.tag === "table" || x.tag === "div") break;
      }
    }
    const el: El = { tag, at, kids: [], up: cur, i: ++count };
    cur.kids.push(el);
    if (RAW.has(tag) && !(svg && tag === "title" && self) && !(self && svg)) {
      const e = lower.indexOf(`</${tag}`, i);
      const t = src.slice(i, e < 0 ? n : e);
      if (tag !== "script" || /json/i.test(at.type ?? "")) el.kids.push(tag === "title" ? entities(t) : t);
      const g = e < 0 ? -1 : src.indexOf(">", e);
      i = g < 0 ? n : g + 1;
      continue;
    }
    if (VOID.has(tag) || (self && (svg || tag === "svg" || tag.includes("-") || tag === "path" || tag === "use"))) continue;
    if (depth >= DEPTH_MOST) continue;
    if (tag === "svg") svg++;
    open.set(tag, (open.get(tag) ?? 0) + 1);
    cur = el;
    depth++;
  }
  return root;
}

export const isEl = (x: El | string): x is El => typeof x !== "string";
/** Every element under one, itself first, in page order. */
export function* walk(el: El): Generator<El> {
  const next: El[] = [el];
  while (next.length) {
    const x = next.pop()!;
    spend(4);
    yield x;
    for (let k = x.kids.length - 1; k >= 0; k--) {
      const y = x.kids[k];
      if (isEl(y)) next.push(y);
    }
  }
}
export const find = (el: El, ok: (e: El) => boolean): El | null => {
  for (const x of walk(el)) if (x !== el && ok(x)) return x;
  return null;
};
export const above = (el: El, ok: (e: El) => boolean): El | null => {
  for (let x: El | null = el; x; x = x.up) {
    spend(1);
    if (ok(x)) return x;
  }
  return null;
};
/** Its words, on one line, at most `most` letters. Scripts, styles and drawings say nothing. */
export function words(el: El, most = 200): string {
  const out: string[] = [];
  let len = 0;
  const go = (x: El) => {
    if (len > most || x.tag === "script" || x.tag === "style" || x.tag === "svg" || x.tag === "noscript" || x.tag === "template") return;
    for (const k of x.kids) {
      if (len > most) return;
      spend(3);
      if (isEl(k)) {
        go(k);
        out.push(" ");
      } else {
        // Letters are counted, not the room between them: some pages are mostly indentation. No more is taken than can be shown.
        const t = k.length > 2 * most + 60 ? k.slice(0, 2 * most + 60) : k;
        out.push(t);
        len += t === " " ? 0 : t.length;
      }
    }
  };
  go(el);
  return out.join("").replace(/\s+/g, " ").trim().slice(0, most);
}
