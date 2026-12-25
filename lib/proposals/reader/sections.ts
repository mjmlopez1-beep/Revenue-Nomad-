/**
 * Lines into a proposal's sections. No single sign makes a heading: designers use size, weight,
 * capitals, numbers, or a small label above big words. So every short line set apart is a candidate,
 * the candidates are grouped by how they look, and the group whose words best name a proposal's parts
 * ("What we heard", "Fees", "Next steps") is taken as the section headings. Pure.
 */
import { calm, isCaps, LINE_MOST, words, type Doc, type DocLine } from "./doc";
import { partNamed } from "./kinds";

export interface Section {
  title: string;
  /** Paragraphs and items, one a line. An item starts "- ", a heading inside the section "## ". */
  body: string;
  page: number;
  /** The small words set above its heading ("THE SITUATION" over a line that says what it is). */
  label?: string;
  /** Its title's number in the file, when the words point to parts by number ("see Section 4"). */
  no?: string;
}

const NUMBERED = /^\s*(?:(?:section|part|article|chapter)\s+)?(?:[A-H]\s?\.\s?\d{1,2}(?:\.\d{1,2})*[.):·–—-]?|\d{1,2}(?:\.\d{1,2})+|(?:\d{1,2}|[A-H]|[IVX]{1,5})\s*(?:[.):·]+|[–—-]+(?=\s)))\s*(?=\S)/i;
export const bare = (t: string) =>
  t
    // A picture or an arrow before the words ("🎯 Goals", "▼ Weeks 1 to 3") is decoration.
    .replace(/^(?:[\p{Extended_Pictographic}\p{So}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D▶▼►◆■●]\s*)+/u, "")
    .replace(/^#+\s*/, "")
    .replace(/^\s*\/\/\s*/, "")
    .replace(NUMBERED, "")
    // "01 The work": a number with its zero is a count, not a word.
    .replace(/^\s*0\d\s+(?=\p{L})/u, "")
    .replace(/[:\s]+$/, "")
    .trim();
const CLAUSE_NO = /^\s*(?:(?:section|article|clause)\s+)?(\d{1,2}(?:\.\d{1,2})*)(?:\s*[.):]+|\s+(?=\p{Lu}))\s*(?=\S)/iu;
/** A clause's own number: "4" of "4. Payment". */
export const clauseNo = (t: string): string => CLAUSE_NO.exec(t.replace(/^(?:## |- )/, ""))?.[1] ?? "";
/** "As set out in Section 4", and not "Section 4 of the Fair Work Act". */
const POINTS_TO = /\b(?:sections?|clauses?|paragraphs?|articles?)\s+\d{1,2}(?:\.\d{1,2})*(?!\d)(?!\s+(?:of|in)\s+(?:the\s+)?[\p{L}\s]{0,40}(?:Act|Code|Law)\b)/iu;
/**
 * Do the headings of these lines keep their numbers? They do when the words point to one of them ("see Section 4"). `near`: these lines
 * stand together, and a clause among them that is no heading keeps its number too.
 */
export const keepsNumbers = (lines: readonly string[], near = false): boolean =>
  lines.some((l) => clauseNo(l)) && (lines.some((l) => !/^\s*(?:section|clause|article)\s+\d/i.test(l) && POINTS_TO.test(l)) || (near && lines.filter((l) => clauseNo(l) && words(l).length > 8).length > 0 && lines.filter((l) => clauseNo(l)).length > 2));
/** "4. Payment", "5.1 What is not included". */
export const numberedAs = (no: string, text: string): string => `${no}${no.includes(".") ? "" : "."} ${text}`;
/** A heading as a part's body holds it, with its number when the others have theirs. */
export const titled = (t: string, numbered: boolean): string => {
  const [no, text] = [numbered ? clauseNo(t) : "", calm(bare(t))];
  return no && text ? numberedAs(no, text) : text;
};
/** Sizes a hair apart (a scan, a rounding) are one size. */
function evenSizes(lines: DocLine[]): DocLine[] {
  const sizes = [...new Set(lines.map((l) => l.size))].sort((a, b) => a - b);
  const to = new Map<number, number>();
  let at = -1;
  for (const s of sizes) {
    if (at < 0 || s > at * (at >= 14 ? 1.045 : 1.02)) at = s;
    to.set(s, at);
  }
  return lines.map((l) => ({ ...l, size: to.get(l.size)! }));
}
/** The way a heading is marked, so like headings group together. A level the file gives itself is all there is to say. */
const styleOf = (l: DocLine) => (l.level ? `L${l.level}|||` : `${l.size}|${l.bold ? "b" : ""}${l.italic ? "i" : ""}${isCaps(l.text) ? "C" : ""}${NUMBERED.test(l.text) ? "#" : ""}|${l.face ?? ""}|${l.ink ?? ""}`);

interface Head {
  /** Index of its first line, and how many lines it runs. */
  at: number;
  n: number;
  text: string;
  style: string;
  size: number;
  page: number;
  level?: number;
  /** How much it stands out: a level the file gives comes before any size, then size, color and weight. */
  rank: number;
}
const rankOf = (l: DocLine) => (l.level ? 10_000 - l.level * 10 : l.size * 10 + (l.ink ? 3 : 0) + (l.bold ? 2 : 0));

function bodySize(lines: DocLine[]): number {
  const by = new Map<number, number>();
  for (const l of lines) by.set(l.size, (by.get(l.size) ?? 0) + l.text.length);
  return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
}

/** Every short line (or two or three together) that stands apart from the text around it. */
function candidates(lines: DocLine[], base: number): Head[] {
  const out: Head[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.item && !NUMBERED.test(l.text) && !l.level) continue;
    // A heading on two or three lines is one heading.
    let n = 1;
    if (l.size >= base * 1.2 || l.level) while (n < 4 && i + n < lines.length && !lines[i + n].first && styleOf({ ...lines[i + n], text: l.text }) === styleOf(l) && !lines[i + n].item) n++;
    const text = lines.slice(i, i + n).map((q) => q.text).join(" ");
    const w = words(bare(text)).filter((x) => /[\p{L}\d]/u.test(x)).length;
    // A line of its own, all in bold, with no stop at its end is a heading even when it is long.
    const apart = !!l.bold && l.first && (lines[i + n]?.first ?? true) && !/[.,;:]$/.test(text) && w <= 18;
    if (!w || (w > 14 && !apart) || text.length > 120 || /[,;]$/.test(text) || (/\.$/.test(text) && !l.level && !(l.size >= base * 1.25 && w <= 9)) || text.includes(" | ")) continue;
    if (!/\p{L}{2}/u.test(text)) continue;
    const loud = !!l.level || l.size >= base * 1.12 || (l.bold && (w <= 11 || apart)) || (isCaps(text) && w <= 9) || (!!l.ink && l.first && w <= 9 && l.size >= base * 0.98) || (NUMBERED.test(text) && w <= 9 && (l.first || i === 0));
    if (!loud) continue;
    const next = lines[i + n];
    // Words that run straight on into the line below, in the same look, are a sentence.
    if (!l.level && l.size < base * 1.12 && !l.first && !isCaps(text) && !NUMBERED.test(text)) continue;
    const plain = !l.level && l.size < base * 1.12 && !l.bold && !isCaps(text) && !NUMBERED.test(text);
    if (!l.level && next && !next.first && styleOf({ ...next, text: "x" }) === styleOf({ ...l, text: "x" }) && (w > 8 || plain)) continue;
    // Two sentences on one line are words to read, whatever their color.
    if (plain && /\p{Ll}[.!?]\s+\p{Lu}/u.test(text)) continue;
    out.push({ at: i, n, text, style: styleOf(l), size: l.size, page: l.page, level: l.level, rank: rankOf(l) });
    i += n - 1;
  }
  return out;
}

const COVERISH = /\b(proposal|statement of work|sow|agreement|prepared (?:for|by)|submitted (?:to|by)|services? for)\b/i;

/** "Section B" or "Part 2" at the start of a line: the maker says what a section is. */
const MARKED = /^\s*(?:section|part|chapter)\s+(?:[A-Z]|\d{1,2}|[IVX]{1,5})\b/i;

/** The look that marks this document's sections. */
function sectionStyle(heads: Head[], lines: DocLine[], pages: number): Set<string> {
  const groups = new Map<string, Head[]>();
  for (const h of heads) groups.set(h.style, [...(groups.get(h.style) ?? []), h]);
  const total = lines.reduce((n, l) => n + l.text.length, 0) || 1;
  const chars = (from: number, to: number) => lines.slice(from, to).reduce((n, l) => n + l.text.length, 0);
  let best: { key: string; score: number } | null = null;
  for (const [key, g] of groups) {
    const names = new Set(g.map((h) => partNamed(bare(h.text))).filter((p) => p && p !== "cover"));
    const main = Math.min(names.size, 7);
    const known = g.filter((h) => partNamed(bare(h.text))).length;
    // How much of the document sits under one of them, and whether each has something under it.
    const under = 1 - chars(0, g[0].at) / total;
    const empty = g.filter((h, i) => chars(h.at + h.n, g[i + 1]?.at ?? lines.length) < 40).length / g.length;
    const size = Math.max(...g.map((h) => (h.level ? 20 - h.level * 2 : h.size)));
    const many = Math.min(g.length, 12) / 12;
    const spread = new Set(g.map((h) => h.page)).size / Math.max(1, Math.min(pages, g.length));
    const score = main * 2 + (known / g.length) * 5 + many * 2 + under * 3 + spread + Math.log2(Math.max(8, size)) * 1.6 - empty * 5 - (g.length < 3 ? 3 : 0) - (g.length > 26 ? (g.length - 26) * 0.35 : 0);
    if (!best || score > best.score) best = { key, score };
  }
  const out = new Set<string>();
  if (!best) return out;
  out.add(best.key);
  // The same numbered headings, some bold and some not, or in another family, are one set.
  const [head, flags, face, ink] = best.key.split("|");
  for (const [key, g] of groups) {
    const [h, f, q, tint] = key.split("|");
    if (h !== head) continue;
    if (flags.includes("#") && f.includes("#")) out.add(key);
    // Each part in a color of its own.
    else if (ink && tint && q === face && f === flags) out.add(key);
    // One more of the same look without its number ("Signatures" after "5. Term"), when it names a part.
    else if (q === face && f.replace(/[#C]/g, "") === flags.replace(/[#C]/g, "") && g.every((x) => partNamed(bare(x.text)))) out.add(key);
  }
  return out;
}

export const join = (a: string, b: string) => (/[a-z]-$/.test(a) && /^[a-z]/.test(b) ? a.slice(0, -1) + b : `${a} ${b}`);

/** A paragraph that goes on for pages is cut where a sentence ends. */
const tooLong = (s: string) => s.length > LINE_MOST && (/[.!?;:]["”’)\]]*$/.test(s.slice(-8)) || s.length > LINE_MOST * 2);
/** Lines back into paragraphs and items. */
function bodyOf(lines: DocLine[], heads: Map<number, Head>, from: number, to: number): string {
  const out: string[] = [];
  const numbered = keepsNumbers(lines.map((l) => l.text)) || keepsNumbers(lines.slice(from, to).map((l) => l.text), true);
  for (let i = from; i < to; i++) {
    const h = heads.get(i);
    if (h && h.at + h.n <= to) {
      out.push(`## ${titled(h.text, numbered)}`);
      i += h.n - 1;
      continue;
    }
    const l = lines[i];
    if (!l.text) continue;
    if (l.item) out.push(`- ${l.text}`);
    // "Workstream 7" or a bold line under a bullet is the next thing, not the rest of the bullet.
    else if (out.length && out.at(-1)!.startsWith("- ") && (STEP_WORD.test(l.text) || (l.bold && i > from && !lines[i - 1].bold))) out.push(l.text);
    else if (out.length && !l.first && !out.at(-1)!.startsWith("## ") && !l.text.includes(" | ") && !out.at(-1)!.includes(" | ") && !tooLong(out.at(-1)!)) out[out.length - 1] = join(out.at(-1)!, l.text);
    else out.push(l.text);
  }
  return out.join("\n");
}

const CONTENTS = /^(?:table of )?contents$/i;
/** A contents page says each heading twice: it goes. */
function withoutContents(lines: DocLine[]): DocLine[] {
  const at = lines.findIndex((l, i) => i < lines.length * 0.4 && CONTENTS.test(bare(l.text)));
  if (at < 0) return lines;
  const page = lines[at].page;
  const rest = lines.filter((l) => l.page === page);
  const listed = rest.filter((l) => /(?:\.{3}|\s|\|)\s*\d{1,3}$/.test(l.text.slice(-40)) || words(l.text).length <= 8).length;
  return listed >= rest.length * 0.7 && rest.length >= 4 ? lines.filter((l) => l.page !== page) : lines;
}

const entry = (t: string) => bare(t.replace(/ \| /g, " ")).toLowerCase().replace(/(?<![.\s…])[.\s…]*\b\d{1,3}$/, "").replace(/[^\p{L}\d]+/gu, " ").trim();
/** The headings listed once more, one a line, with no title over the list (a page's own index, an agenda): it goes. */
function withoutIndex(lines: DocLine[], heads: Head[]): DocLine[] {
  const at = new Map<string, number>();
  for (const h of heads) if (entry(h.text)) at.set(entry(h.text), h.at);
  const drop = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    let n = 0;
    while (i + n < lines.length && words(lines[i + n].text).length <= 16 && (at.get(entry(lines[i + n].text)) ?? -1) > i + n) n++;
    // Each of them comes later, outside the list.
    const run = Array.from({ length: n }, (_, k) => i + k).filter((k) => at.get(entry(lines[k].text))! >= i + n);
    if (run.length >= 4 && run.length === n) run.forEach((k) => drop.add(k));
    if (n) i += n - 1;
  }
  return drop.size ? lines.filter((_, i) => !drop.has(i)) : lines;
}

const CONTINUED = /[\s,:;–—-]*\(?\b(?:continued|cont(?:'|’)?d|cont\.?)\)?\s*$/i;
/** The clauses under a contract's own heading are inside it, though they look like the sections before it. */
function inAgreement(opens: Head[], inside: Map<number, Head>): Head[] {
  const big = (h: Head) => h.rank;
  const out: Head[] = [];
  let top: Head | null = null;
  for (const h of opens) {
    if (top && big(h) < big(top) - 1) {
      inside.set(h.at, h);
      continue;
    }
    top = /\b(?:agreement|contract|terms (?:and|&) conditions|general terms)\b/i.test(h.text) && !/statement of work|\bsow\b/i.test(h.text) && opens.some((q) => q.at > h.at && big(q) < big(h) - 1) ? h : null;
    out.push(h);
  }
  return out;
}

const DIVIDER = /^(?:appendix|exhibit|attachment|schedule|annex|section|part)\s+[a-z\d]{1,3}$/i;
/** "Vera Tran" or "Renee Oduya, CPA": two to four capitalized words, perhaps letters after. */
const NAME = /^(?:[A-Z][\p{L}'’.-]*\s+){1,3}[A-Z][\p{L}'’-]+(?:,\s*[A-Z][\w\s,.-]{1,40})?$/u;
/** "Workstream 2" or "Phase 1": the word a numbered step goes by. */
export const STEP_WORD = /^(phase|workstream|work ?stream|month|week|step|sprint|stage|day|track|pillar|part|milestone)s?\s+(?:\d|one\b|two\b|three\b|four\b|five\b|six\b|[ivx]+\b|[a-d]\b)/i;
const stepOf = (t: string) => t.match(STEP_WORD)?.[1].toLowerCase().replace(/\s/g, "") ?? "";
const under = (a: Section, b: Section) => {
  a.body = [a.body, `## ${b.title}`, b.body].filter(Boolean).join("\n");
};
/** Headings that belong inside the one before them, though they look alike. */
function nest(ss: Section[]) {
  for (let i = 1; i < ss.length; i++) {
    const s = ss[i];
    const prev = ss[i - 1];
    // "Workstream 1" after "Phase 1" is a part of that phase, though both look alike.
    const [step, was] = [stepOf(s.title), stepOf(prev.title)];
    if (step && was && step !== was && !prev.body.includes(`## ${was} `)) {
      under(prev, s);
      ss.splice(i--, 1);
      continue;
    }
    if (!s.title || partNamed(s.title)) continue;
    // People after "Your team" are the team; what follows a heading with nothing under it is what it heads.
    const person = NAME.test(s.title) && partNamed(prev.title) === "person";
    const headed = prev.title && partNamed(prev.title) && (prev.body.length < 30 || (prev as Section & { open?: boolean }).open);
    if (!person && !headed) continue;
    if (headed) (prev as Section & { open?: boolean }).open = true;
    under(prev, s);
    ss.splice(i--, 1);
  }
  for (const s of ss) delete (s as Section & { open?: boolean }).open;
}

const SIGN_HEAD = /^(?:## )?(?:agreed(?: and accepted)?|accepted(?: and agreed)?|signed|acknowledged|signatures?|sign here|in witness whereof|for .{2,60} \| ?for .{2,60})\b/i;
const SIGN_LINE = /(?:^|\| ?)(?:## |- )?(?:signature|signed(?: on)?|by|name|title|date|print(?:ed)? name)\s*:?\s*(?=_{2,}|\||$)|(?:^|\| ?)(?:signature|by|name|title|date)\s*:|_{8,}/i;
/** The place to sign at the foot of another part is a part of its own. */
function apartSign(ss: Section[]) {
  for (let i = 0; i < ss.length; i++) {
    const rows = ss[i].body.split("\n");
    if (rows.length < 4 || partNamed(ss[i].title) === "sign") continue;
    for (let k = Math.max(1, rows.length - 24); k < rows.length - 1; k++) {
      if (!SIGN_HEAD.test(rows[k]) || words(rows[k]).length > 16) continue;
      const rest = rows.slice(k + 1);
      if (rest.filter((r) => SIGN_LINE.test(r)).length < 2 || words(rest.join(" ")).length > 160) continue;
      const head = calm(rows[k].replace(/^## /, ""));
      const said = /\|/.test(head) || words(head).length > 9;
      ss.splice(i + 1, 0, { title: said ? "Signature" : head.replace(/[:\s]+$/, ""), body: rows.slice(said ? k : k + 1).join("\n"), page: ss[i].page });
      ss[i].body = rows.slice(0, k).join("\n");
      break;
    }
  }
}

function tidySections(ss: Section[]) {
  nest(ss);
  // "Appendix A" alone on its page belongs to what follows it, and so does a heading with nothing under it.
  for (let i = ss.length - 2; i >= 0; i--)
    if ((DIVIDER.test(ss[i].title) && ss[i].body.length < 160) || (i > 0 && ss[i].title && !ss[i].body.trim())) ss.splice(i, 1);
  // "Statement of Work" over a line or two is the rest of the cover.
  if (ss.length > 3 && !ss[0].title && /^(?:(?:statement|scope) of work|(?:service |consulting |business )?proposal|agreement|sow)$/i.test(ss[1].title) && words(ss[1].body).length < 90 && ss[1].page <= ss[0].page + 1) {
    ss[0].body = [ss[0].body, `## ${ss[1].title}`, ss[1].body].filter(Boolean).join("\n");
    ss.splice(1, 1);
  }
  apartSign(ss);
  // The letter after the cover is a part of its own.
  const c = ss[0];
  if (!c || c.title) return;
  const rows = c.body.split("\n");
  const dear = rows.findIndex((r) => /^(?:dear|hello|hi)\s+[A-Z(]/i.test(r.replace(/^## /, "")));
  if (dear < 0 || rows.slice(dear).join(" ").length < 200) return;
  // The addressee's lines just above "Dear" go with it.
  let from = dear;
  while (from > 0 && dear - from < 8 && rows[from - 1].length < 70 && !/proposal|prepared|submitted/i.test(rows[from - 1])) from--;
  ss.splice(1, 0, { title: "Cover letter", body: rows.slice(from).join("\n"), page: c.page });
  c.body = rows.slice(0, from).join("\n");
  if (!c.body.trim()) ss.shift();
}

export const SECTIONS_MOST = 60;
/** The lines the sections were cut from, in order, with what the maker kept for themselves already out, and which of them stand out like a heading. For a closer reader (second.ts), in memory only. */
export interface Flow {
  lines: DocLine[];
  heads: { at: number; n: number }[];
}

/** Words that say a part was never meant for the client. The first kind says so wherever it stands, the second only alone on its line. */
const NEVER_SENT = /\b(?:(?:remove|delete|strip|cut|pull|take out|drop)\b[^.\n]{0,40}\bbefore (?:you |we |i |it |this )?(?:\p{L}+ ){0,2}(?:sending|sharing|sends?|shares?|goes|leaves)|(?:delete|remove|pull|cut|strip|take out) (?:this|the) (?:whole |entire )?(?:part|section|page|slide|block|box|bit)\b(?! of)|internal (?:only|use only|eyes only)|(?:do not|don(?:'|’)t|never) (?:send|share|show|forward)\b[^.\n]{0,24}\b(?:clients?|customers?|them)|not for (?:the )?(?:clients?|customers?)(?: eyes)?|for us only|(?:our|my|team) eyes only|notes? to (?:self|myself))\b/iu;
const INTERNAL = /\b(?:internal(?: (?:notes?|use|draft|comments?|version|section|pages?|slides?|only|part))?|(?:private|draft|working|team) notes?|before (?:we|you|it|this) (?:sends?|shares?|goes?(?: out)?))\b/i;
const internalLine = (l: { text: string; item?: boolean }, alone = false) => NEVER_SENT.test(l.text) || ((alone || !l.item) && words(l.text).length <= (alone ? 10 : 5) && INTERNAL.test(l.text) && !/\binternal (?!notes?|use|draft|comments?|version|section|pages?|slides?|only|part)\p{L}/iu.test(l.text));

/**
 * Leaves out what the maker marked as their own ("Internal notes", "remove before sending"): the part
 * with that heading, whole, to the next heading as big or bigger, or from the marked line to the next
 * heading. Says which parts went.
 */
function withoutInternal(lines: DocLine[], opens: Head[], inside: Map<number, Head>): { lines: DocLine[]; gone: string[] } {
  const drop = new Set<number>();
  const gone: string[] = [];
  const opening = new Map(opens.map((h) => [h.at, h]));
  const every = [...opens, ...inside.values()].sort((a, b) => a.at - b.at);
  const nextOpen = (i: number) => opens.find((h) => h.at > i)?.at ?? lines.length;
  const nextAsBig = (h: Head) => every.find((q) => q.at > h.at && q.rank >= h.rank - 0.5)?.at ?? lines.length;
  const take = (from: number, to: number, name: string) => {
    if (drop.has(from)) return;
    for (let k = from; k < to; k++) drop.add(k);
    gone.push(calm(bare(name)).slice(0, 80));
  };
  for (let i = 0; i < lines.length; i++) {
    if (drop.has(i)) continue;
    const h = opening.get(i) ?? inside.get(i);
    if (h) {
      if (internalLine({ text: h.text }, true)) take(i, nextAsBig(h), h.text);
      i += h.n - 1;
      continue;
    }
    const l = lines[i];
    if (!internalLine(l)) continue;
    const end = nextOpen(i);
    const alone = words(l.text).length <= 12;
    // Just above a heading, or just under one, it speaks of that whole part.
    const over = every.find((q) => q.at + q.n === i);
    const below = every.find((q) => q.at === i + 1);
    const ofPart = alone && (/\b(?:this|the next|the following)\b[^.]*\b(?:part|section|page|slide|block|box|bit)\b|\bbelow\b/i.test(l.text) || /^\W*(?:internal|private|for us|not for|notes? to|do not|don(?:'|’)t|never|remove|delete)\b/i.test(l.text));
    if (ofPart && over && !(below && below.rank >= over.rank)) take(over.at, nextAsBig(over), over.text);
    else if (ofPart && below) {
      drop.add(i);
      take(below.at, nextAsBig(below), below.text);
    } else {
      // Only the note itself: the lines it runs on, no more.
      let to = i + 1;
      while (to < end && !lines[to].first && !inside.has(to) && !lines[to].item) to++;
      let from = i;
      while (from > 0 && !lines[from].first && !opening.has(from - 1) && !inside.has(from - 1)) from--;
      take(from, to, "A note");
    }
  }
  return { lines: drop.size ? lines.map((l, i) => (drop.has(i) ? { ...l, text: "" } : l)) : lines, gone: [...new Set(gone)] };
}

/** Paragraphs that open with their own heading in bold ("Scope. I will lead ..."), in a file with no other headings. */
function runIns(lines: DocLine[], opens: Head[], heads: Head[]): { lines: DocLine[]; opens: Head[] } | null {
  const at = lines.map((l, i) => (l.lead && l.first && !l.item && words(l.lead).length <= 8 ? i : -1)).filter((i) => i >= 0);
  const named = new Set(at.map((i) => partNamed(bare(lines[i].lead!))).filter(Boolean)).size;
  const now = new Set(opens.map((h) => partNamed(bare(h.text))).filter(Boolean)).size;
  if (at.length < 4 || named < 3 || named <= now) return null;
  const out: DocLine[] = [];
  const made: Head[] = [];
  const first = at[0];
  const old = new Map(heads.map((h) => [h.at, h]));
  lines.forEach((l, i) => {
    if (at.includes(i)) {
      const lead = l.lead!;
      made.push({ at: out.length, n: 1, text: lead.replace(/[.:\s]+$/, ""), style: "lead", size: l.size, page: l.page, rank: rankOf(l) });
      out.push({ ...l, text: lead, lead: undefined });
      const rest = l.text.slice(l.text.indexOf(lead) + lead.length).replace(/^[\s.:–—-]+/, "");
      if (rest) out.push({ ...l, text: rest, lead: undefined, first: true });
      return;
    }
    const h = old.get(i);
    if (h && i > first && partNamed(bare(h.text)) && h.n === 1) made.push({ ...h, at: out.length });
    out.push(l);
  });
  return { lines: out, opens: made };
}

/** Small words above a slide's title, without its number: "THE PLAN / 04", "01 · Why now". */
export const labelText = (t: string) => calm(bare(t).replace(/^\s*\d{1,2}\s*[/·|–—-]\s*|\s*[/·|–—-]\s*\d{1,2}(?:\s*(?:\/|of)\s*\d{1,2})?\s*$/g, "").trim()).slice(0, 80);
const says = (l: DocLine) => /\p{L}{2}/u.test(l.text) && !/^[$€£]?\s?[\d,.]+\s?(?:%|k|m|x)?$/i.test(l.text);
/** "7 days", "3 hires": a figure set large on a slide, with what it counts. */
const FIGURE = /^[$€£]?\s?\d[\d,.]*\s?(?:%|k|m|x|\+)?(?:\s+\p{L}+)?$/iu;

/** A file made as slides: each one is a part, named by its biggest words. */
function bySlide(lines: DocLine[], inside: Map<number, Head>, base: number): Section[] {
  const out: Section[] = [];
  let waiting = "";
  for (let from = 0; from < lines.length; ) {
    let to = from;
    while (to < lines.length && lines[to].page === lines[from].page) to++;
    const [a, z] = [from, to];
    from = to;
    const L = lines.slice(a, z);
    if (!L.some((l) => l.text)) continue;
    let t = L.findIndex((l) => l.level && l.text);
    const big = L.filter((l) => l.text && says(l) && !l.item && words(l.text).length <= 14 && !l.text.includes(" | "));
    const named = big.filter((l) => !FIGURE.test(l.text));
    const sizes = (named.some((l) => l.size >= base * 1.2) ? named : big).map((l) => l.size);
    const typical = Math.min(base, ...sizes) * (L.length > 6 ? 1 : 0.9);
    const most = Math.max(0, ...sizes);
    if (t < 0 && most >= typical * 1.2) t = L.findIndex((l) => l.size === most && says(l) && !l.item && words(l.text).length <= 14 && (!FIGURE.test(l.text) || !named.some((q) => q.size >= base * 1.2)));
    const first = !out.length;
    if (t < 0 || first) {
      const body = bodyOf(lines, inside, a, z);
      const prev = out.at(-1);
      if (first) out.push({ title: "", body, page: L[0].page });
      else if (prev) prev.body = [prev.body, body].filter(Boolean).join("\n");
      continue;
    }
    let n = 1;
    const count = () => words(L.slice(t, t + n).map((l) => l.text).join(" ")).length;
    while (t + n < L.length && L[t + n].text && !L[t + n].item && L[t + n].size >= L[t].size * 0.8 && L[t + n].bold === L[t].bold && says(L[t + n]) && !/[$€£]\s?\d/.test(L[t + n].text) && count() + words(L[t + n].text).length <= 16) n++;
    let title = calm(bare(L.slice(t, t + n).map((l) => l.text).join(" "))).slice(0, 120);
    const small = L[0];
    let label = t > 0 && small.text && words(small.text).length <= 8 && !/[.,;]$/.test(small.text) && small.size < L[t].size * 0.8 && says(small) ? labelText(small.text) : "";
    let body = [bodyOf(lines, inside, a + (label ? 1 : 0), a + t), bodyOf(lines, inside, a + t + n, z)].filter(Boolean).join("\n");
    // "By the end of March" set small over "7 days": the words say what the slide is, the figure is on it.
    if (label && partNamed(label) && !partNamed(title) && (FIGURE.test(title) || words(title).length <= 2)) [body, title, label] = [[bodyOf(lines, inside, a + 1, z)].join("\n"), label, ""];
    const prev = out.at(-1)!;
    const same = (x: string) => x.toLowerCase().replace(CONTINUED, "");
    if (prev.title && same(prev.title) === same(title)) prev.body = [prev.body, body].filter(Boolean).join("\n");
    // Big words with nothing under them: a slide that only opens the next ones, or one that says a single thing.
    else if (!body && !label && words(title).length <= 5) waiting = title;
    else if (!body && label) out.push({ title: label, body: title, page: L[t].page });
    else out.push({ title: title.replace(CONTINUED, "") || title, body, page: L[t].page, ...(label || waiting ? { label: label || waiting } : {}) });
    if (body) waiting = "";
  }
  return out;
}

const STEP_ROW = /^(?:step|phase|stage|sprint|weeks?|months?|workstream|milestone|track)\s+(?:\d|one\b|two\b|three\b|four\b|five\b|six\b)[^|]*\| [^|]{1,40}$/i;
/** "and 3% of every" over a heading "order you ship.": bold words that only wrapped are one sentence again. */
function unbroken(body: string): string {
  const L = body.split("\n");
  const small = L.filter((l) => /^## \p{Ll}/u.test(l)).length * 2 > L.filter((l) => l.startsWith("## ")).length && L.filter((l) => /^(?:- )?\p{Lu}/u.test(l)).length < 2;
  return small ? body : L.reduce<string[]>((out, l) => {
    const a = out.at(-1) ?? "";
    // A line that opens with a quote mark and never closes it goes on, however short it is.
    const quoted = /^["“][^"”]+$/.test(a);
    // "Step 3 - Read the letters | Do first" over its own list is that list's heading, with its mark.
    if (l.startsWith("- ") && STEP_ROW.test(a) && a.split(" | ").length === 2) out[out.length - 1] = `## ${a.replace(" | ", " · ")}`;
    if (/^## \p{Ll}/u.test(l) && words(l).length <= (quoted ? 16 : 7) && !a.startsWith("## ") && (quoted || words(a).length >= 6) && !a.includes(" | ") && !/[.!?:;]["”’)\]]*$/.test(a)) out[out.length - 1] = `${a} ${l.slice(3)}`;
    else out.push(l);
    return out;
  }, []).join("\n");
}

/** The document's sections, in order. The first is the cover when there are words before the first heading. */
export function sectionsOf(doc: Doc): { title: string; sections: Section[]; internal: string[]; flow: Flow } {
  let lines = evenSizes(withoutContents(doc.lines));
  const base = bodySize(lines);
  let heads = candidates(lines, base);
  const listed = withoutIndex(lines, heads);
  if (listed !== lines) heads = candidates((lines = listed), base);
  const big = [...heads].filter((h) => h.page <= 1).sort((a, b) => b.rank - a.rank || a.at - b.at)[0];
  const named = heads.find((h) => h.page <= 1 && COVERISH.test(h.text));
  const title = doc.title || (named ? bare(named.text) : big ? bare(big.text) : "");
  if (doc.slides) {
    // A slide marked as the maker's own goes whole.
    const all = new Map(heads.map((h) => [h.at, h]));
    const { lines: clean, gone } = withoutInternal(lines, [], all);
    const marks = new Map([...all].filter(([i]) => clean[i].text));
    const sections = bySlide(clean, marks, base);
    if (sections.length >= 3) return { title, sections: sections.slice(0, SECTIONS_MOST), internal: gone, flow: { lines: clean, heads: [...marks.values()] } };
  }
  const styles = sectionStyle(heads, lines, doc.pages);
  const main = heads.filter((h) => styles.has(h.style));
  const top = Math.max(0, ...main.map((h) => h.rank));
  const size = Math.max(0, ...main.map((h) => (h.level ? 0 : h.size)));
  // Anything set larger than the section headings opens a section too, and closes the one before it.
  const marked = heads.filter((h) => MARKED.test(h.text));
  /** The one big line on its page: "9 days to 9 minutes" heads a slide, "$13,500 a month" under "Investment" does not. */
  const onItsOwn = (h: Head) => words(bare(h.text)).length >= 4 && !heads.some((q) => q !== h && q.page === h.page && (styles.has(q.style) || q.size > h.size));
  const front = heads[0] && heads[0].at <= 3 && !main.includes(heads[0]) ? heads[0] : null;
  const alike = (h: Head) => heads.filter((q) => q.style === h.style).length;
  const tags = size > 0 && size <= base * 1.12 && (size < base * 0.98 || main.filter((h) => isCaps(h.text)).length > main.length * 0.6);
  const higher = (h: Head) => {
    if (h === front || h.rank <= top + 0.5) return false;
    if (h.level) return h.at > (main[0]?.at ?? 0) || h.page > 1 || alike(h) > 1;
    // A small label in capitals over big words ("// APPROACH") is the section, not the big words under it.
    if (tags) return false;
    // The same size in a color or a weight of its own, used again and again: a heading's look, whatever its words.
    if (h.size <= size * 1.05) return alike(h) >= 3;
    if (size <= base * 1.12 && alike(h) < 2) return false;
    if (words(bare(h.text)).length < 2 && !partNamed(bare(h.text))) return false;
    if (/\d/.test(bare(h.text)) && !onItsOwn(h)) return false;
    return h.page > 1 || alike(h) > 1;
  };
  // Where small labels open the parts, big words like those under the labels open one too when no label stands over them on their page.
  const face = (h: Head) => h.style.split("|")[2];
  const titled = tags ? heads.filter((h) => main.some((t) => t.at + t.n === h.at && t.page === h.page)) : [];
  const least = Math.min(...titled.map((h) => h.size));
  const unlabelled = (h: Head) =>
    titled.length >= 2 && !main.includes(h) && !titled.includes(h) && h.size >= least * 0.98 && h.size >= base * 1.5 && titled.some((t) => face(t) === face(h)) && !FIGURE.test(h.text) && !/^["“]/.test(h.text) && /\p{L}{2}/u.test(h.text) && (!!partNamed(bare(h.text)) || !main.some((t) => t.page === h.page && t.at < h.at));
  let opens = marked.length >= 3 ? marked : heads.filter((h) => styles.has(h.style) || higher(h) || unlabelled(h));
  let inside = new Map(heads.filter((h) => !opens.includes(h)).map((h) => [h.at, h]));
  const run = runIns(lines, opens, heads);
  if (run) {
    ({ lines, opens } = run);
    inside = new Map();
  }
  opens = inAgreement(opens, inside);
  const { lines: clean, gone } = withoutInternal(lines, opens, inside);
  if (gone.length) {
    lines = clean;
    opens = opens.filter((h) => lines[h.at].text);
    inside = new Map([...inside].filter(([i]) => lines[i].text));
  }
  const flow: Flow = { lines, heads: [...opens, ...inside.values()] };
  // The small words just above a heading, at the top of a page or in capitals, are its label.
  const labels = new Map<number, string>();
  for (const h of opens) {
    const [l, up] = [lines[h.at - 1], lines[h.at - 2]];
    if (l?.text && l.page === h.page && l.first && !l.item && words(l.text).length <= 6 && !/[.,;:]$/.test(l.text) && !l.text.includes(" | ") && l.size < h.size * 0.8 && (up?.page !== h.page || isCaps(l.text)) && !opens.some((q) => q.at + q.n === h.at)) labels.set(h.at, l.text);
  }
  const sections: Section[] = [];
  const first = opens[0]?.at ?? lines.length;
  if (first > 0) {
    const body = bodyOf(lines, inside, 0, first);
    if (body.trim()) sections.push({ title: "", body, page: lines[0].page });
  }
  // On the first page of a longer file, a big name ("City of Dunmere") is the cover, not a section.
  const thin = () => opens[1].at - opens[0].at - opens[0].n < 2;
  while (opens.length > 2 && opens[0].page === 1 && ((doc.pages >= 4 && opens[1].page > 1) || thin()) && !partNamed(bare(opens[0].text)) && marked.length < 3 && !(opens[0].rank > opens[1].rank && alike(opens[0]) > 1)) {
    const h = opens.shift()!;
    const body = bodyOf(lines, inside, h.at + h.n, opens[0].at);
    const text = [bare(h.text), body].filter(Boolean).join("\n");
    if (sections.length) sections[0].body += `\n${text}`;
    else sections.push({ title: "", body: text, page: 1 });
  }
  const numbered = keepsNumbers(lines.map((l) => l.text));
  /** A bigger heading with nothing of its own ("02 The work") names what the parts under it are about. */
  let over: { text: string; rank: number } | null = null;
  opens.forEach((h, i) => {
    const next = opens[i + 1];
    const to = next ? next.at - (labels.has(next.at) ? 1 : 0) : lines.length;
    const title = calm(bare(h.text)).slice(0, 120);
    const body = bodyOf(lines, inside, h.at + h.n, to);
    if (over && h.rank >= over.rank - 0.5) over = null;
    if (!body.trim() && next && h.rank > next.rank + 0.5) {
      over = { text: title, rank: h.rank };
      return;
    }
    const label = labels.has(h.at) ? labelText(labels.get(h.at)!) : over?.text;
    const prev = sections.at(-1);
    // "Scope of Services Continued", or the same heading again at the top of the next page, is one section.
    const again = prev && prev.title && title.toLowerCase().replace(CONTINUED, "") === prev.title.toLowerCase().replace(CONTINUED, "");
    if (again) prev.body = [prev.body, body].filter(Boolean).join("\n");
    else sections.push({ title: title.replace(CONTINUED, "") || title, body, page: h.page, ...(label ? { label } : {}), ...(numbered && clauseNo(h.text) ? { no: clauseNo(h.text) } : {}) });
  });
  tidySections(sections);
  for (const s of sections) s.body = unbroken(s.body);
  return { title, sections: sections.slice(0, SECTIONS_MOST), internal: gone, flow };
}
