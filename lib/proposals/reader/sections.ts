/**
 * Lines into a proposal's sections. No single sign makes a heading: designers use size, weight,
 * capitals, numbers, or a small label above big words. So every short line set apart is a candidate,
 * the candidates are grouped by how they look, and the group whose words best name a proposal's parts
 * ("What we heard", "Fees", "Next steps") is taken as the section headings. Pure.
 */
import { calm, isCaps, words, type Doc, type DocLine } from "./doc";
import { partNamed } from "./kinds";

export interface Section {
  title: string;
  /** Paragraphs and items, one a line. An item starts "- ", a heading inside the section "## ". */
  body: string;
  page: number;
  /** The small words set above its heading ("THE SITUATION" over a line that says what it is). */
  label?: string;
}

const NUMBERED = /^\s*(?:(?:section|part|article|chapter)\s+)?(?:[A-H]\s?\.\s?\d{1,2}(?:\.\d{1,2})*[.):·–—-]?|\d{1,2}(?:\.\d{1,2})+|(?:\d{1,2}|[A-H]|[IVX]{1,5})\s*(?:[.):·]+|[–—-]+(?=\s)))\s*(?=\S)/i;
const bare = (t: string) =>
  t
    // A picture or an arrow before the words ("🎯 Goals", "▼ Weeks 1 to 3") is decoration.
    .replace(/^(?:[\p{Extended_Pictographic}\p{So}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D▶▼►◆■●]\s*)+/u, "")
    .replace(/^#+\s*/, "")
    .replace(/^\s*\/\/\s*/, "")
    .replace(NUMBERED, "")
    .replace(/[:\s]+$/, "")
    .trim();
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
/** The way a heading is marked, so like headings group together. */
const styleOf = (l: DocLine) => `${l.level ? `L${l.level}` : l.size}|${l.bold ? "b" : ""}${l.italic ? "i" : ""}${isCaps(l.text) ? "C" : ""}${NUMBERED.test(l.text) ? "#" : ""}|${l.face ?? ""}`;

interface Head {
  /** Index of its first line, and how many lines it runs. */
  at: number;
  n: number;
  text: string;
  style: string;
  size: number;
  page: number;
  level?: number;
}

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
    const w = words(bare(text)).length;
    if (!w || w > 14 || text.length > 120 || /[.,;]$/.test(text) || text.includes(" | ")) continue;
    if (!/\p{L}{2}/u.test(text)) continue;
    const loud = !!l.level || l.size >= base * 1.12 || (l.bold && w <= 11) || (isCaps(text) && w <= 9) || (NUMBERED.test(text) && w <= 9 && (l.first || i === 0));
    if (!loud) continue;
    const next = lines[i + n];
    // Words that run straight on into the line below, in the same look, are a sentence.
    if (!l.level && l.size < base * 1.12 && !l.first && !isCaps(text) && !NUMBERED.test(text)) continue;
    if (!l.level && next && !next.first && styleOf({ ...next, text: "x" }) === styleOf({ ...l, text: "x" }) && w > 8) continue;
    out.push({ at: i, n, text, style: styleOf(l), size: l.size, page: l.page, level: l.level });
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
  const [head, flags, face] = best.key.split("|");
  for (const [key, g] of groups) {
    const [h, f, q] = key.split("|");
    if (h !== head) continue;
    if (flags.includes("#") && f.includes("#")) out.add(key);
    // One more of the same look without its number ("Signatures" after "5. Term"), when it names a part.
    else if (q === face && f.replace(/[#C]/g, "") === flags.replace(/[#C]/g, "") && g.every((x) => partNamed(bare(x.text)))) out.add(key);
  }
  return out;
}

const join = (a: string, b: string) => (/[a-z]-$/.test(a) && /^[a-z]/.test(b) ? a.slice(0, -1) + b : `${a} ${b}`);

/** Lines back into paragraphs and items. */
function bodyOf(lines: DocLine[], heads: Map<number, Head>, from: number, to: number): string {
  const out: string[] = [];
  for (let i = from; i < to; i++) {
    const h = heads.get(i);
    if (h && h.at + h.n <= to) {
      out.push(`## ${calm(bare(h.text))}`);
      i += h.n - 1;
      continue;
    }
    const l = lines[i];
    if (!l.text) continue;
    if (l.item) out.push(`- ${l.text}`);
    else if (out.length && !l.first && !out.at(-1)!.startsWith("## ") && !l.text.includes(" | ") && !out.at(-1)!.includes(" | ")) out[out.length - 1] = join(out.at(-1)!, l.text);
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
  const listed = rest.filter((l) => /(?:\.{3,}|\s|\|)\s*\d{1,3}$/.test(l.text) || words(l.text).length <= 8).length;
  return listed >= rest.length * 0.7 && rest.length >= 4 ? lines.filter((l) => l.page !== page) : lines;
}

const CONTINUED = /[\s,:;–—-]*\(?\b(?:continued|cont(?:'|’)?d|cont\.?)\)?\s*$/i;
/** The clauses under a contract's own heading are inside it, though they look like the sections before it. */
function inAgreement(opens: Head[], inside: Map<number, Head>): Head[] {
  const big = (h: Head) => (h.level ? 99 - h.level : h.size);
  const out: Head[] = [];
  let top: Head | null = null;
  for (const h of opens) {
    if (top && big(h) < big(top) * 0.99) {
      inside.set(h.at, h);
      continue;
    }
    top = /\b(?:agreement|contract|terms (?:and|&) conditions|general terms)\b/i.test(h.text) && !/statement of work|\bsow\b/i.test(h.text) && opens.some((q) => q.at > h.at && big(q) < big(h) * 0.99) ? h : null;
    out.push(h);
  }
  return out;
}

const DIVIDER = /^(?:appendix|exhibit|attachment|schedule|annex|section|part)\s+[a-z\d]{1,3}$/i;
/** "Vera Tran" or "Renee Oduya, CPA": two to four capitalized words, perhaps letters after. */
const NAME = /^(?:[A-Z][\p{L}'’.-]*\s+){1,3}[A-Z][\p{L}'’-]+(?:,\s*[A-Z][\w\s,.-]{1,40})?$/u;
const under = (a: Section, b: Section) => {
  a.body = [a.body, `## ${b.title}`, b.body].filter(Boolean).join("\n");
};
/** Headings that belong inside the one before them, though they look alike. */
function nest(ss: Section[]) {
  for (let i = 1; i < ss.length; i++) {
    const s = ss[i];
    if (!s.title || partNamed(s.title)) continue;
    const prev = ss[i - 1];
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

function tidySections(ss: Section[]) {
  nest(ss);
  // "Appendix A" alone on its page belongs to what follows it, and so does a heading with nothing under it.
  for (let i = ss.length - 2; i >= 0; i--)
    if ((DIVIDER.test(ss[i].title) && ss[i].body.length < 160) || (i > 0 && ss[i].title && !ss[i].body.trim())) ss.splice(i, 1);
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

/** Words that say a part was never meant for the client. The first kind says so wherever it stands, the second only alone on its line. */
const NEVER_SENT = /\b(?:(?:remove|delete|strip|cut|take out)\b[^.\n]{0,30}\bbefore (?:you )?(?:sending|sharing|send|share|it goes)|internal (?:only|use only|eyes only)|(?:do not|don(?:'|’)t|never) (?:send|share|show)\b[^.\n]{0,20}\bclients?|not for (?:the )?clients?(?: eyes)?|notes? to (?:self|myself))\b/i;
const INTERNAL = /\b(?:internal(?: (?:notes?|use|draft|comments?|version|section|pages?|slides?))?|(?:private|draft|working|team) notes?)\b/i;
const internalLine = (l: { text: string; item?: boolean }, alone = false) => NEVER_SENT.test(l.text) || ((alone || !l.item) && words(l.text).length <= (alone ? 9 : 5) && INTERNAL.test(l.text) && !/\binternal (?!notes?|use|draft|comments?|version|section|pages?|slides?)\p{L}/iu.test(l.text));

/**
 * Leaves out what the maker marked as their own ("Internal notes", "remove before sending"): the part
 * with that heading, or from the marked line to the next heading. Says which parts went.
 */
function withoutInternal(lines: DocLine[], opens: Head[], inside: Map<number, Head>): { lines: DocLine[]; gone: string[] } {
  const drop = new Set<number>();
  const gone: string[] = [];
  const opening = new Map(opens.map((h) => [h.at, h]));
  const nextOpen = (i: number) => opens.find((h) => h.at > i)?.at ?? lines.length;
  const take = (from: number, to: number, name: string) => {
    if (drop.has(from)) return;
    for (let k = from; k < to; k++) drop.add(k);
    gone.push(calm(bare(name)).slice(0, 80));
  };
  for (let i = 0; i < lines.length; i++) {
    if (drop.has(i)) continue;
    const h = opening.get(i);
    if (h) {
      if (internalLine({ text: h.text }, true)) take(i, nextOpen(i), h.text);
      i += h.n - 1;
      continue;
    }
    const l = lines[i];
    if (!internalLine(l)) continue;
    const sub = inside.get(i);
    const end = nextOpen(i);
    const alone = words(l.text).length <= 12;
    // Just above a heading, or just under one, it speaks of that whole part.
    if (alone && opening.has(i + 1)) take(i, nextOpen(i + 1), opening.get(i + 1)!.text);
    else if (alone && opening.has(i - (opening.get(i - 1)?.n ?? 1))) {
      const top = opening.get(i - (opening.get(i - 1)?.n ?? 1))!;
      take(top.at, end, top.text);
    } else if (alone || sub) {
      // To the next heading inside the part, when it is itself one of them.
      const next = [...inside.keys()].filter((k) => k > i && k < end && (!sub || inside.get(k)!.style === sub.style)).sort((a, b) => a - b)[0];
      take(i, next ?? end, l.text);
    } else {
      let to = i + 1;
      while (to < end && !lines[to].first && !inside.has(to)) to++;
      let from = i;
      while (from > 0 && !lines[from].first && !opening.has(from - 1)) from--;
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
      made.push({ at: out.length, n: 1, text: lead.replace(/[.:\s]+$/, ""), style: "lead", size: l.size, page: l.page });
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

/** The document's sections, in order. The first is the cover when there are words before the first heading. */
export function sectionsOf(doc: Doc): { title: string; sections: Section[]; internal: string[] } {
  let lines = evenSizes(withoutContents(doc.lines));
  const base = bodySize(lines);
  const heads = candidates(lines, base);
  const styles = sectionStyle(heads, lines, doc.pages);
  const top = Math.max(0, ...heads.filter((h) => styles.has(h.style)).map((h) => (h.level ? 99 - h.level : h.size)));
  // Anything set larger than the section headings, after the first page, opens a section too.
  const marked = heads.filter((h) => MARKED.test(h.text));
  // A small label over big words ("// APPROACH") is the section, not the big words under it.
  const big1 = top >= 80 || top > base * 1.12;
  /** The one big line on its page: "9 days to 9 minutes" heads a slide, "$13,500 a month" under "Investment" does not. */
  const onItsOwn = (h: Head) => words(bare(h.text)).length >= 4 && !heads.some((q) => q !== h && q.page === h.page && (styles.has(q.style) || q.size > h.size));
  let opens = marked.length >= 3 ? marked : heads.filter((h) => styles.has(h.style) || (big1 && (h.level ? 99 - h.level : h.size) > top * 1.05 && h.page > 1 && words(bare(h.text)).length >= 2 && (!/\d/.test(h.text) || onItsOwn(h))));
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
  while (opens.length > 2 && opens[0].page === 1 && ((doc.pages >= 4 && opens[1].page > 1) || thin()) && !partNamed(bare(opens[0].text)) && marked.length < 3) {
    const h = opens.shift()!;
    const body = bodyOf(lines, inside, h.at + h.n, opens[0].at);
    const text = [bare(h.text), body].filter(Boolean).join("\n");
    if (sections.length) sections[0].body += `\n${text}`;
    else sections.push({ title: "", body: text, page: 1 });
  }
  opens.forEach((h, i) => {
    const next = opens[i + 1];
    const to = next ? next.at - (labels.has(next.at) ? 1 : 0) : lines.length;
    const title = calm(bare(h.text)).slice(0, 120);
    const label = labels.get(h.at);
    const body = bodyOf(lines, inside, h.at + h.n, to);
    const prev = sections.at(-1);
    // "Scope of Services Continued", or the same heading again at the top of the next page, is one section.
    const again = prev && prev.title && title.toLowerCase().replace(CONTINUED, "") === prev.title.toLowerCase().replace(CONTINUED, "");
    if (again) prev.body = [prev.body, body].filter(Boolean).join("\n");
    else sections.push({ title: title.replace(CONTINUED, "") || title, body, page: h.page, ...(label ? { label: calm(bare(label)).slice(0, 80) } : {}) });
  });
  tidySections(sections);
  const big = [...heads].filter((h) => h.page <= 1).sort((a, b) => (b.level ? 99 - b.level : b.size) - (a.level ? 99 - a.level : a.size))[0];
  const named = heads.find((h) => h.page <= 1 && COVERISH.test(h.text));
  return { title: doc.title || (named ? bare(named.text) : big ? bare(big.text) : ""), sections: sections.slice(0, SECTIONS_MOST), internal: gone };
}
