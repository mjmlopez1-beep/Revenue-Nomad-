/**
 * Before any reader sees a page: would it hold the worker, and is it a page at all?
 *
 * The leaders and About readers look for pairs ("<a ...>" up to "</a>") and for a tag's end. On a page built against that
 * (a hundred thousand links that never close) each start is followed to the end of the page, and one page would keep the
 * worker for minutes. heavyPage adds up, in one pass, how far those readers would walk, and such a page is not read.
 *
 * botWall: a page behind a bot check says so and holds nothing else. Many ordinary pages carry the check's script beside
 * all their own words: those are read like any page.
 */
import { readPage, type ReadPage } from "./html";

/** Tags the readers follow to their closing tag. */
const PAIRED = ["script", "style", "noscript", "template", "svg", "iframe", "object", "select", "textarea", "nav", "footer", "head", "header", "button", "form", "a", "title", "h1", "h2", "h3", "h4", "h5", "h6"] as const;
const PAIRED_AT = new Map<string, number>(PAIRED.map((t, i) => [t, i]));
/** The most characters the readers may walk on one page beyond its own length: a few open tags on a long page is common, thousands are not. */
const WALK = 40_000_000;
/** The most tags on a page: beyond this it is no page a person reads. */
const TAGS = 400_000;

const letter = (c: number) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90);

/** Reading this page would take far longer than its length says: tags that never close, or a tag that never ends. */
export function heavyPage(html: string): boolean {
  const n = html.length;
  /** Openings since the last closing tag of each kind: how many, and where they stand added up. */
  const open = new Array<number>(PAIRED.length).fill(0);
  const from = new Array<number>(PAIRED.length).fill(0);
  let tags = 0;
  let walk = 0;
  let comments = 0;
  let commentsAt = 0;
  // Tags whose ">" has not come yet: each of them is followed up to it.
  let loose = 0;
  let looseAt = 0;
  for (let i = 0; i < n; i++) {
    const c = html.charCodeAt(i);
    if (c === 62) {
      if (loose) walk += loose * i - looseAt;
      loose = looseAt = 0;
      if (comments && i >= 2 && html.charCodeAt(i - 1) === 45 && html.charCodeAt(i - 2) === 45) comments = commentsAt = 0;
      continue;
    }
    if (c !== 60) continue;
    const next = html.charCodeAt(i + 1);
    if (next === 33) {
      if (html.charCodeAt(i + 2) === 45 && html.charCodeAt(i + 3) === 45) {
        comments++;
        commentsAt += i;
      }
      continue;
    }
    const closing = next === 47;
    let k = i + (closing ? 2 : 1);
    if (!letter(html.charCodeAt(k))) continue;
    if (++tags > TAGS) return true;
    const at = k;
    while (k < n && k - at < 9 && (letter(html.charCodeAt(k)) || (html.charCodeAt(k) >= 48 && html.charCodeAt(k) <= 57))) k++;
    const p = PAIRED_AT.get(html.slice(at, k).toLowerCase());
    if (!closing) {
      loose++;
      looseAt += i;
    }
    if (p === undefined) continue;
    if (closing) open[p] = from[p] = 0;
    else {
      open[p]++;
      from[p] += i;
    }
    if (walk > WALK) return true;
  }
  if (loose) walk += loose * n - looseAt;
  if (comments) walk += comments * n - commentsAt;
  for (let p = 0; p < open.length; p++) walk += open[p] * n - from[p];
  return walk > WALK;
}

/** Elements whose content is not markup: their text is stepped over whole. */
const RAW = new Set(["script", "style", "textarea", "title"]);
/**
 * The page with "<" and ">" inside its attributes written as text, so a reader that looks for tags finds only tags. A
 * common site builder keeps whole pieces of a page, its styles too, in an attribute: "<style>" in there swallowed the
 * founders printed after it. One pass; a page without such an attribute comes back as it is.
 */
export function plainMarkup(html: string): string {
  const n = html.length;
  let out = "";
  let from = 0;
  const none = new Set<string>();
  let i = 0;
  while ((i = html.indexOf("<", i)) >= 0) {
    if (html.startsWith("<!--", i)) {
      const e = none.has("--") ? -1 : html.indexOf("-->", i + 4);
      if (e < 0) none.add("--");
      i = e < 0 ? i + 4 : e + 3;
      continue;
    }
    if (!letter(html.charCodeAt(i + 1))) {
      i++;
      continue;
    }
    let e = i + 1;
    while (e < n && e - i < 12 && letter(html.charCodeAt(e))) e++;
    const tag = html.slice(i + 1, e).toLowerCase();
    let eq = false;
    for (; e < n; e++) {
      const c = html.charCodeAt(e);
      if (c === 62) break;
      if (eq && (c === 34 || c === 39)) {
        const q = html.indexOf(c === 34 ? '"' : "'", e + 1);
        if (q >= 0) {
          const v = html.slice(e + 1, q);
          if (v.includes("<") || v.includes(">")) {
            out += html.slice(from, e + 1) + v.replace(/</g, "&lt;").replace(/>/g, "&gt;");
            from = q;
          }
          e = q;
        }
        eq = false;
      } else if (c === 61) eq = true;
      else if (c > 32) eq = false;
    }
    i = e + 1;
    if (RAW.has(tag) && !none.has(tag)) {
      const end = new RegExp(`</${tag}\\s*>`, "gi");
      end.lastIndex = i;
      const m = end.exec(html);
      if (m) i = m.index + m[0].length;
      else none.add(tag);
    }
  }
  return from ? out + html.slice(from) : html;
}

const WALL = /\bjust a moment\b|\bchecking (?:if the site connection is secure|your browser)\b|\bverify(?:ing)? (?:that )?you are (?:a )?human\b|\benable javascript and cookies to continue\b|\battention required\b|\bddos protection\b|\baccess (?:to this page )?(?:has been )?denied\b|\bunusual traffic\b|\bare you a robot\b/i;

/** The page is a bot check and nothing else: it says so, or it has next to no words of its own. */
export function botWall(page: ReadPage): boolean {
  if (WALL.test(page.title)) return true;
  const own = page.lines.filter((l) => l.zone !== "hidden");
  const words = own.reduce((n, l) => n + l.text.length, 0);
  return words < 700 || own.length < 12 || (words < 3000 && own.some((l) => WALL.test(l.text)));
}

/** A page drawn by script: it came back, and next to nothing is written on it. */
export const emptyPage = (page: ReadPage): boolean => page.lines.reduce((n, l) => n + (l.zone === "hidden" ? 0 : l.text.length), 0) < 200;

/** Words a theme or a site builder ships with, standing where a visitor reads them. */
const FILLER = /\blorem ipsum\b|\bdolor sit amet\b|\bconsectetur adipi/i;
/** The people a theme ships with, on a line of their own. */
const STAND_IN = /^(?:(?:john|jane|joe)\s+(?:q\.?\s+)?doe|firstname\s+lastname|name\s+surname)(?:\s*[,|–—-]\s*.{2,60})?$/i;
const shows = (page: ReadPage, re: RegExp) => page.lines.some((l) => l.zone !== "hidden" && re.test(l.text));
/** A page with a theme's own words still on it: its counters ("150 employees") and the address under it may be the theme's too. */
export const unfinished = (page: ReadPage): boolean => shows(page, FILLER);
/**
 * Whether a theme's own people stand on a page: beside "John Doe, CEO" nobody there is taken. Its filler text alone says
 * nothing of them (a real team's cards often keep a forgotten one), and a form that asks for a name is no such page.
 */
export const madeUpPeople = (html: string): boolean => /\bdoe\b|lastname|surname/i.test(html) && shows(readPage(html), STAND_IN);

/** What a bot check leaves on an ordinary page it stands in front of: the marks of its script. */
const CHECK_MARKS = /\bcf_chl_|\/cdn-cgi\/challenge-platform\/|cf-browser-verification|_incapsula_resource|px-captcha/gi;
/**
 * The page as the readers should see it: markup inside attributes written as text (plainMarkup), and, on a page with words
 * of its own, a bot check's script no longer taken for the check itself. A page that is only the check stays one.
 */
export function ownPage(html: string): string {
  const plain = plainMarkup(html);
  if (plain.search(CHECK_MARKS) < 0 || botWall(readPage(plain))) return plain;
  return plain.replace(CHECK_MARKS, " ");
}
