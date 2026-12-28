/**
 * A small, forgiving HTML tree for the portfolio reader (lib/investors/read.ts). No dependency and no network: tags,
 * attributes (entities decoded) and text, with the browser's usual mercies (void tags, a stray close tag ignored, an
 * unclosed tag closed by its parent's close, an open <li> or <p> closed by the next one). Script and style bodies are
 * kept whole as raw text so the reader can look inside a JSON one. Pure.
 */
import { cleanText, decodeEntities } from "../about/extract";

export interface El {
  tag: string;
  attrs: Record<string, string>;
  kids: Node[];
  parent: El | null;
}
export type Node = El | string;

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "title", "noscript", "template"]);
/** An open tag of this kind closes an open one of the same kind in the same parent list. */
const SELF_CLOSING_SIBLING = new Set(["li", "p", "dt", "dd", "option", "tr", "td", "th"]);
/** A tree no deeper than this: deeper tags join the deepest one allowed. */
const DEPTH_MAX = 400;
/** The tags of a page kept in the tree: a list of a thousand companies has some twenty thousand, and beyond this the rest is left out. */
const TAGS_READ = 40_000;

const TOKEN = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\?[^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?|\s*\/(?!>))*)\s*(\/?)>/g;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function attrsOf(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  ATTR.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = ATTR.exec(raw)); ) {
    const k = m[1].toLowerCase();
    if (!(k in out)) out[k] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return out;
}

/** The document as a tree under a root element ("#root"). */
export function parseHtml(html: string): El {
  const root: El = { tag: "#root", attrs: {}, kids: [], parent: null };
  const stack: El[] = [root];
  const top = () => stack[stack.length - 1];
  let i = 0;
  let kept = 0;
  let lower: string | null = null;
  TOKEN.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = TOKEN.exec(html)); ) {
    if (m.index > i) top().kids.push(html.slice(i, m.index));
    i = TOKEN.lastIndex;
    if (m[1]) {
      const tag = m[1].toLowerCase();
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].tag === tag) {
          stack.length = k;
          break;
        }
      }
      continue;
    }
    if (!m[2]) continue; // a comment, a doctype
    if (++kept > TAGS_READ) return root;
    const tag = m[2].toLowerCase();
    if (SELF_CLOSING_SIBLING.has(tag)) {
      // <li>one<li>two: the second closes the first (only within the nearest list or block).
      for (let k = stack.length - 1; k > 0; k--) {
        const t = stack[k].tag;
        if (t === tag) {
          stack.length = k;
          break;
        }
        if (/^(?:ul|ol|dl|table|tbody|select|div|section|article|body)$/.test(t)) break;
      }
    }
    const el: El = { tag, attrs: attrsOf(m[3] ?? ""), kids: [], parent: top() };
    top().kids.push(el);
    if (RAW.has(tag)) {
      const end = (lower ??= html.toLowerCase()).indexOf(`</${tag}`, i);
      const stop = end < 0 ? html.length : end;
      el.kids.push(html.slice(i, stop));
      const close = end < 0 ? html.length : html.indexOf(">", end);
      i = close < 0 ? html.length : close + 1;
      TOKEN.lastIndex = i;
      continue;
    }
    if (m[4] === "/" || VOID.has(tag)) continue;
    if (stack.length < DEPTH_MAX) stack.push(el);
  }
  if (i < html.length) top().kids.push(html.slice(i));
  return root;
}

export const isEl = (n: Node): n is El => typeof n !== "string";
export const elKids = (e: El): El[] => e.kids.filter(isEl);

/** Every element under `e` (not `e` itself), depth first, skipping any subtree `skip` says no to. */
export function descendants(e: El, skip?: (x: El) => boolean): El[] {
  const out: El[] = [];
  const todo: El[] = [...elKids(e)].reverse();
  while (todo.length) {
    const x = todo.pop()!;
    if (skip?.(x)) continue;
    out.push(x);
    for (let k = x.kids.length - 1; k >= 0; k--) {
      const c = x.kids[k];
      if (isEl(c)) todo.push(c);
    }
  }
  return out;
}

const NO_TEXT = new Set(["script", "style", "noscript", "template", "svg", "select", "option"]);

/** The element's visible words, cleaned (scripts and styles left out). */
export function textOf(e: El, max = 4000): string {
  const parts: string[] = [];
  let n = 0;
  const walk = (x: El) => {
    if (NO_TEXT.has(x.tag) || n > max) return;
    for (const c of x.kids) {
      if (typeof c === "string") {
        parts.push(c);
        n += c.length;
      } else {
        // Block-ish tags split words: "<h4>Acme</h4><p>Maker</p>" never reads "AcmeMaker".
        parts.push(" ");
        walk(c);
        parts.push(" ");
      }
      if (n > max) return;
    }
  };
  walk(e);
  return cleanText(parts.join("")).slice(0, max);
}

/** The element's own words, from its direct text only. */
export const ownTextOf = (e: El) => cleanText(e.kids.filter((c): c is string => typeof c === "string").join(" "));

/** Its class and id words, lower case ("grid-item status-hidden" -> ["grid-item", "status-hidden"]). */
export const tokensOf = (e: El) => `${e.attrs.class ?? ""} ${e.attrs.id ?? ""}`.toLowerCase().split(/\s+/).filter(Boolean);

/** The element with this id, anywhere under `root`. */
export function byId(root: El, id: string): El | null {
  if (!id) return null;
  for (const x of descendants(root)) if (x.attrs.id === id) return x;
  return null;
}
