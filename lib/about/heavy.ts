/**
 * A page whose tags don't close is broken, and lib/about/fetch.ts doesn't hand it on. The readers of a company's website
 * (its logo, About text, leaders, own sites, investors) look for a tag's end and for pairs ("<a ...>" up to "</a>").
 * heavyPage adds up, in one pass, how far they would walk for that.
 */

/** Tags the readers follow to their closing tag. */
const PAIRED = ["script", "style", "noscript", "template", "svg", "iframe", "object", "select", "textarea", "nav", "footer", "aside", "main", "head", "header", "button", "form", "a", "title", "h1", "h2", "h3", "h4", "h5", "h6"] as const;
const PAIRED_AT = new Map<string, number>(PAIRED.map((t, i) => [t, i]));
/** The most characters the readers may walk on one page beyond its own length: a few open tags on a long page is common, thousands are not. */
const WALK = 150_000_000;
/** The most tags on a page: beyond this it is no page a person reads. */
const TAGS = 400_000;

const letter = (c: number) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90);

/** Tags that never close, or a tag that never ends, in such numbers that this is no page to read. */
export function heavyPage(html: string): boolean {
  const n = html.length;
  /** Openings since the last closing tag of each kind: how many, and where they stand added up. */
  const open = new Array<number>(PAIRED.length).fill(0);
  const from = new Array<number>(PAIRED.length).fill(0);
  let tags = 0;
  let walk = 0;
  let comments = 0;
  let commentsAt = 0;
  // The "<" whose ">" has not come yet.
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
    // Every "<" is followed to the next ">", whatever stands after it.
    loose++;
    looseAt += i;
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
    if (p === undefined) continue;
    if (closing) {
      // Only "</a>" closes: "</a x>" does not count, and in a script not even "</script >".
      if (PAIRED[p] !== "script") while (k < n && /\s/.test(html[k])) k++;
      if (html.charCodeAt(k) === 62) open[p] = from[p] = 0;
    } else {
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
