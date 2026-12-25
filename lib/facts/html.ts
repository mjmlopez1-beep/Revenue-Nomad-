/**
 * One page of HTML read once, from front to back, into what the fact readers need: its visible
 * lines (each with the part of the page it stands in), its title, its meta tags and its JSON-LD.
 *
 * The page is untrusted. Everything here is one pass over the text with no step back, so a page
 * built to be slow (a million open tags, a quote that never closes, ten thousand levels deep) costs
 * what any page of its size costs. Nothing on a page is ever an instruction: it is only text.
 */
import { decodeEntities } from "../about/extract";
import { parseOwn } from "../ownKeys";

/** Where on the page a line stands. "hidden": the page does not show it. */
export type Zone = "main" | "footer" | "header" | "nav" | "hidden";
export interface Line {
  text: string;
  zone: Zone;
  /** It is a heading (h1 to h6), and of which level. */
  heading: boolean;
  level?: number;
  /** It stands in a part the page itself calls a testimonial, a review or a quote (lib/facts/others.ts). */
  said?: true;
  /** It is the text of a link to another page (a link to a map, a phone or an address to write to is none). */
  link?: true;
  /** How far the page stepped out between the line before and this one: the fewest open tags in between. Two lines of one small block ("300", "employees") stand closer than two blocks do. */
  low: number;
}
export interface ReadPage {
  title: string;
  /** Meta tags by name or property, lowercased: the first of each. */
  meta: Record<string, string>;
  lines: Line[];
  /** The page's JSON-LD blocks, parsed. */
  ld: unknown[];
}

/** Lines kept of one page, and the longest line read (a wall of text has no fact a sentence does not). */
const LINES_KEPT = 12_000;
const LINE_CHARS = 6_000;
/** Levels tracked: a page nested deeper keeps the zone it had there. */
const DEPTH = 400;

const RAW = new Set(["script", "style", "noscript", "template", "svg", "iframe", "textarea", "select", "object", "math", "canvas", "video", "audio"]);
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
/** Tags whose words run on in the same line. */
const INLINE = new Set(["span", "strong", "b", "em", "i", "small", "u", "s", "sup", "sub", "font", "mark", "abbr", "bdi", "bdo", "cite", "code", "data", "dfn", "kbd", "q", "samp", "time", "var", "wbr", "ins", "del", "acronym", "big", "tt"]);

const isName = (c: number) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 45;

const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
/** One stretch of text as a person reads it: entities in, invisible characters out, single spaces. */
const tidy = (s: string) => {
  let t = s.includes("&") ? decodeEntities(s) : s;
  if (/&(?:#|[a-z])/i.test(t)) t = decodeEntities(t);
  return t.replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
};

const attrRe = (name: string) => new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i");
/** A link that leads to a map, a phone or a mailbox says what it is; every other one says where it goes. */
const MAP_LINK = /^(?:tel:|mailto:|geo:|#|$)|(?:^|[./])(?:google\.[a-z.]{2,6}\/maps|maps\.google\.|goo\.gl\/maps|maps\.app\.goo\.gl|maps\.apple\.com|bing\.com\/maps|openstreetmap\.org|mapquest\.com|waze\.com)/i;
const ATTR = { href: attrRe("href"), id: attrRe("id"), class: attrRe("class"), style: attrRe("style"), role: attrRe("role"), name: attrRe("name"), property: attrRe("property"), itemprop: attrRe("itemprop"), content: attrRe("content") };
const attr = (attrs: string, name: keyof typeof ATTR): string => {
  const m = attrs ? ATTR[name].exec(attrs) : null;
  return m ? m[1] ?? m[2] ?? m[3] ?? "" : "";
};

/** A class that takes words out of sight: for screen readers only, or not shown at all. "hidden md:block" is shown on a wide screen. */
const UNSEEN_CLASS = /(?:^|\s)(?:sr-only|visually-?hidden|screen-reader-text|screen-reader-only|u-hidden|is-hidden|d-none|hide|invisible|w-condition-invisible|elementor-screen-only|a11y-hidden|hidden)(?=\s|$)/i;
const SHOWN_WIDER = /(?:^|\s)(?:(?:sm|md|lg|xl|2xl|xs|min-\[[^\]\s]+\]):(?:block|flex|grid|inline(?:-\w+)?|table|visible|not-sr-only|contents)|d-(?:sm|md|lg|xl|xxl)-(?:block|flex|grid|inline(?:-\w+)?|table))(?=\s|$)/i;
const UNSEEN_STYLE = /display\s*:\s*none|visibility\s*:\s*hidden|(?:^|[;\s])font-size\s*:\s*0(?:px|em|rem|%|pt)?\s*(?:;|!|$)|(?:text-indent|left|top|right|margin-left)\s*:\s*-\d{4,}|clip\s*:\s*rect\(\s*(?:0|1px)|clip-path\s*:\s*inset\(\s*(?:50|100)%/i;
/** Faded out: many sites start a part like that and bring it in as it scrolls into view, so only without a sign of that. */
const FADED = /(?:^|[;\s])opacity\s*:\s*0(?:\.0+)?\s*(?:;|!|$)/i;
const COMES_IN = /transform|translate|transition|will-change|animat|data-(?:w-id|aos|framer|scroll|sr|gsap|motion|reveal|wow)|\b(?:fade|reveal|wow|aos|framer|motion|gsap)/i;
/** Whether a visitor sees nothing of this element, by its own attributes. */
function unseen(attrs: string): boolean {
  if (!attrs) return false;
  if (/(?:^|\s)hidden(?:\s|=|$)/i.test(attrs.replace(/"[^"]*"|'[^']*'/g, '""')) && !/\bhidden\s*=\s*["']?(?:false|until-found)/i.test(attrs)) return true;
  if (/style/i.test(attrs) && (UNSEEN_STYLE.test(attr(attrs, "style")) || (FADED.test(attr(attrs, "style")) && !COMES_IN.test(attrs)))) return true;
  if (!/class/i.test(attrs)) return false;
  const c = attr(attrs, "class");
  return UNSEEN_CLASS.test(c) && !SHOWN_WIDER.test(c);
}

/** The zone an element opens, when it opens one. */
function zoneOf(tag: string, attrs: string): Zone | null {
  if (unseen(attrs)) return "hidden";
  if (tag === "footer" || tag === "nav" || tag === "header") return tag;
  if (!attrs) return null;
  const role = attr(attrs, "role").toLowerCase();
  if (role === "contentinfo") return "footer";
  if (role === "navigation" || role === "menu") return "nav";
  if (tag === "div" || tag === "section" || tag === "aside") {
    const named = `${attr(attrs, "id")} ${attr(attrs, "class")}`.slice(0, 600);
    // "footer", "site-footer", "footer-wrapper", "elementor-location-footer": the page's footer. "card-footer", "modal-footer" is not.
    if (/(?:^|[\s_-])footer(?:$|[\s_-])/i.test(named) && !/\b(?:card|modal|post|entry|article|popup|dialog|table|form|panel|widget-area-before)[_-]+footer/i.test(named)) return "footer";
  }
  return null;
}

/** A part named for what others say ("testimonial-card", "quoteBox", "customer-reviews"). A form for a quote, a style's own words and a flag on the whole page ("has-reviews") name no such part. */
const SAID = /(?:^|[_-])(?:testimonials?|reviews?|reviewer|quotes?|quotation|blockquotes?)(?=$|[_-])/i;
const NOT_SAID = /[[\]:]|^(?:has|no|not|with|without|page|template|post|menu|nav|theme|js)-|(?:request|get|free|instant|a|price|insurance)[_-]quotes?|quotes?[_-](?:form|request|btn|button|link|cta|calculator)/i;
function saidIn(tag: string, attrs: string): boolean {
  if (tag === "blockquote") return true;
  if (!/testimonial|review|quot/i.test(attrs) || tag === "html" || tag === "body" || tag === "main") return false;
  return `${attr(attrs, "id")} ${attr(attrs, "class")}`
    .slice(0, 1_200)
    .replace(/([a-z\d])([A-Z])/g, "$1-$2")
    .split(/\s+/)
    .some((w) => SAID.test(w) && !NOT_SAID.test(w));
}

/** Read one page. Never throws. */
export function readPage(html: string): ReadPage {
  const out: ReadPage = { title: "", meta: {}, lines: [], ld: [] };
  const n = html.length;
  const stack: { tag: string; zone: Zone; said: boolean }[] = [];
  let over = 0;
  let zone: Zone = "main";
  let level = 0; // of the heading it is in, 0 outside of one
  let said = false;
  let link = false;
  let low = 0; // the fewest open tags since the last line
  let buf = "";
  let cut = false; // an inline tag stood between the last two stretches of text
  const none = new Set<string>(); // raw tags with no closing tag left ahead
  const flush = () => {
    if (buf) {
      const text = tidy(buf);
      if (text && out.lines.length < LINES_KEPT) {
        out.lines.push({ text, zone, heading: level > 0, low, ...(level ? { level } : {}), ...(said ? { said } : {}), ...(link ? { link } : {}) });
        low = stack.length;
      }
      buf = "";
    }
    cut = false;
  };
  // An inline tag nobody sees (a screen reader's "is headquartered in ..."): its words are no words of the page. How deep it is open.
  let dark: { tag: string; open: number; level: number } | null = null;
  const add = (s: string) => {
    if (dark || !s || buf.length > LINE_CHARS) return;
    // Two words in tags of their own with no space between them ("Main St" "Austin") are two words; one word in pieces ("H" "ello") is one.
    if (cut && buf && /[\p{Ll}\d.,)]$/u.test(buf.slice(-2)) && /^[\p{Lu}\d(]/u.test(s)) buf += " ";
    buf += s.length > LINE_CHARS ? s.slice(0, LINE_CHARS) : s;
    cut = false;
  };
  let i = 0;
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt < 0) {
      add(html.slice(i));
      break;
    }
    if (lt > i) add(html.slice(i, lt));
    const c = html.charCodeAt(lt + 1);
    if (c === 33 || c === 63) {
      const comment = html.startsWith("<!--", lt);
      const e = comment ? html.indexOf("-->", lt + 4) : html.indexOf(">", lt + 2);
      i = e < 0 ? n : e + (comment ? 3 : 1);
      continue;
    }
    const close = c === 47;
    const s = lt + (close ? 2 : 1);
    let k = s;
    while (k < n && k - s < 40 && isName(html.charCodeAt(k))) k++;
    if (k === s) {
      add("<");
      i = lt + 1;
      continue;
    }
    const tag = html.slice(s, k).toLowerCase();
    // The end of the tag. A quote opens a value only right after "=", so an apostrophe elsewhere swallows nothing.
    let e = k;
    let eq = false;
    while (e < n) {
      const ch = html.charCodeAt(e);
      if (ch === 62) break;
      if (eq && (ch === 34 || ch === 39)) {
        const q = html.indexOf(ch === 34 ? '"' : "'", e + 1);
        if (q >= 0) e = q;
        eq = false;
      } else if (ch === 61) eq = true;
      else if (ch !== 32 && ch !== 10 && ch !== 9 && ch !== 13) eq = false;
      e++;
    }
    const attrs = close ? "" : html.slice(k, Math.min(e, k + 4_000));
    i = e + 1;
    if (!close && (RAW.has(tag) || tag === "title") && !none.has(tag)) {
      const end = new RegExp(`</${tag}\\s*>`, "gi");
      end.lastIndex = i;
      const m = end.exec(html);
      if (m) {
        if (tag === "title" && !out.title) out.title = tidy(html.slice(i, Math.min(m.index, i + 1_000)));
        else if (tag === "script" && /application\/ld\+json/i.test(attrs) && out.ld.length < 60 && m.index - i < 400_000) {
          try {
            out.ld.push(parseOwn(html.slice(i, m.index).trim().replace(/^<!\[CDATA\[|\]\]>$/g, "")));
          } catch {
            /* not JSON */
          }
        }
        i = m.index + m[0].length;
        if (!INLINE.has(tag) && tag !== "script" && tag !== "style" && tag !== "svg" && tag !== "noscript") flush();
        continue;
      }
      if (tag === "script" || tag === "style") break; // the rest of the page is inside it
      none.add(tag);
    }
    if (tag === "meta" && !close) {
      const key = (attr(attrs, "name") || attr(attrs, "property") || attr(attrs, "itemprop")).toLowerCase().trim();
      if (key && key.length < 60 && !Object.hasOwn(out.meta, key) && Object.keys(out.meta).length < 80) {
        const v = tidy(attr(attrs, "content").slice(0, 2_000));
        if (v) out.meta[key] = v;
      }
      continue;
    }
    if (INLINE.has(tag)) {
      if (dark) {
        if (tag === dark.tag && (dark.open += close ? -1 : 1) <= 0) dark = null;
      } else if (!close && attrs && html.charCodeAt(e - 1) !== 47 && unseen(attrs)) dark = { tag, open: 1, level: stack.length };
      cut = true;
      continue;
    }
    if (VOID.has(tag)) {
      if (tag === "br" || tag === "hr") flush();
      else cut = true;
      continue;
    }
    // A closing tag around it ends it too: one never closed hides no more than its own block.
    if (dark && close && stack.length <= dark.level) dark = null;
    flush();
    if (/^h[1-6]$/.test(tag)) level = close ? 0 : Number(tag[1]);
    if (tag === "a") link = !close && !MAP_LINK.test(attr(attrs, "href").trim());
    if (!close) {
      if (stack.length >= DEPTH) over++;
      else {
        const own: Zone | null = zone === "hidden" ? null : zoneOf(tag, attrs);
        // A menu or a header inside the footer is still the footer; a hidden part stays hidden.
        const z: Zone = own === "hidden" ? "hidden" : zone === "footer" ? "footer" : own ?? zone;
        said ||= saidIn(tag, attrs);
        stack.push({ tag, zone: z, said });
        zone = z;
      }
    } else if (over > 0) over--;
    else {
      // The nearest open tag of that name, a few levels up at most: a stray closing tag closes nothing.
      let at = -1;
      for (let d = stack.length - 1; d >= 0 && d >= stack.length - 12; d--)
        if (stack[d].tag === tag) {
          at = d;
          break;
        }
      if (at >= 0) {
        stack.length = at;
        zone = at ? stack[at - 1].zone : "main";
        said = at > 0 && stack[at - 1].said;
        if (at < low) low = at;
      }
    }
  }
  flush();
  return out;
}

/** The JSON-LD objects of a page that may speak for the site itself: the top level, @graph, and what a WebSite or WebPage names as its publisher or subject. */
export function ownObjects(ld: readonly unknown[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const visit = (x: unknown, depth: number) => {
    if (!x || typeof x !== "object" || depth > 4 || out.length > 300) return;
    if (Array.isArray(x)) {
      for (const y of x.slice(0, 100)) visit(y, depth + 1);
      return;
    }
    const o = x as Record<string, unknown>;
    out.push(o);
    visit(o["@graph"], depth + 1);
    if (typesOf(o).some((t) => /^(?:WebSite|WebPage|AboutPage|ContactPage|CollectionPage|ProfilePage)$/.test(t))) for (const k of ["publisher", "about", "mainEntity", "copyrightHolder"]) visit(o[k], depth + 1);
  };
  for (const d of ld) visit(d, 0);
  return out;
}
export const typesOf = (o: Record<string, unknown>): string[] => ([] as unknown[]).concat(o["@type"] ?? []).map((t) => String(t).replace(/^https?:\/\/schema\.org\//i, ""));
