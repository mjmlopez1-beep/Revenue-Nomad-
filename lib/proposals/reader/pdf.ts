/**
 * A PDF into lines in reading order. pdfPages.ts gives the words on each page and where they sit;
 * layout.ts says how a person reads them; this file joins the pieces into lines and takes the headers
 * and footers aside. Pictures are not opened. Words set on their side are left out.
 */
import { BULLET, LINES_MOST, NoText, tidy, words, type Doc, type DocLine } from "./doc";
import { pageOrder, type Box, type Seg } from "./layout";
import { pdfPages, type RawItem } from "./pdfPages";

const faceOf = (raw: string) => {
  const n = raw.replace(/^[A-Z]{6}\+/, "");
  return { face: n.replace(/[-,]?(?:MT|PS|PSMT)$/g, "").replace(/[-,](?:Regular|Bold|Italic|Black|Heavy|Medium|Light|Semi.?Bold|Extra.?Bold|Thin|Oblique|Book|Roman|Normal|Condensed)+.*$/i, "").trim(), bold: /bold|black|heavy|demi|w[6-9]00/i.test(n), italic: /ital|obli/i.test(n) };
};

/**
 * Capitals set wide apart for looks ("S E C T I O N  B") arrive a letter at a time. Returns the gap that
 * parts two words of such a run, or 0 when the run is ordinary text.
 */
function spacedOut(run: RawItem[]): number {
  if (run.some((i) => !/^\s*\S(?: \S)*\s*$/.test(i.str))) return 0;
  const chars = run.reduce((n, i) => n + i.str.replace(/\s/g, "").length, 0);
  if (chars < 4) return 0;
  const alone = run.map((i) => i.str.trim().length === 1);
  if (!run.some((i, k) => !alone[k]) && run.length < 4) return 0;
  const gaps = run.slice(1).map((it, k) => ({ gap: it.x - (run[k].x + run[k].w), letters: alone[k] && alone[k + 1] }));
  const between = gaps.filter((g) => g.letters).map((g) => g.gap).sort((a, b) => a - b);
  // Whole words already joined: any gap between them is a word's.
  if (between.length < 3) return 0.01;
  const mid = between[Math.floor(between.length / 2)];
  // Letters that sit close together are ordinary type drawn one letter at a time.
  return mid < run[0].size * 0.12 ? Math.max(mid * 2, run[0].size * 0.16) : mid * 1.35;
}

const MARK = /^\s*(?:[•●▪◦‣■□○➢➤✓✔►▶❖·–—*-]|\uF0B7|\uF0A7|o|\(?\d{1,2}[.)]|\d{1,2}(?:\.\d{1,2}){1,3}[.)]?|\(?[a-z]{1,2}[.)]|\([ivx]{1,5}\))\s*$/i;

/** The words on one page, as segments: one run of text on one line of one column. */
function segments(items: RawItem[], fonts: Record<string, string>): Seg[] {
  const known = new Map<string, ReturnType<typeof faceOf>>();
  const fontAt = (f: string) => {
    let v = known.get(f);
    if (!v) known.set(f, (v = faceOf(fonts[f] ?? "")));
    return v;
  };
  const live = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: RawItem[][] = [];
  for (const it of live) {
    const row = rows.at(-1);
    const tol = Math.max(1.2, Math.min(it.size, row ? row[0].size : 99) * 0.32);
    if (row && Math.abs(row[0].y - it.y) <= tol) row.push(it);
    else rows.push([it]);
  }
  const out: Seg[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let cur: RawItem[] = [];
    const flush = () => {
      if (!cur.length) return;
      let text = "";
      let end = 0;
      let bold = "";
      let opening = true;
      let skip = 0;
      const wide = spacedOut(cur);
      for (const it of cur) {
        const gap = it.x - end;
        const space = wide ? gap > wide : !/\s$/.test(text) && !/^\s/.test(it.str) && (it.after === " " ? gap > -it.size * 0.3 : gap > it.size * (it.after === "" ? 0.9 : 0.16));
        text += (text && space ? " " : "") + (wide ? it.str.replace(/\s+/g, "") : it.str);
        end = it.x + it.w;
        // "3.1 Scope. I will ...": a clause's number is not part of the words it opens with.
        if (it === cur[0] && cur.length > 1 && MARK.test(it.str) && !fontAt(it.font).bold) skip = text.length;
        else if (opening && fontAt(it.font).bold) bold = text.slice(skip);
        else opening = false;
      }
      const big = cur.reduce((a, b) => (b.str.trim().length > a.str.trim().length ? b : a));
      const f = fontAt(big.font);
      const chars = cur.reduce((n, i) => n + i.str.trim().length, 0);
      const heavy = cur.filter((i) => fontAt(i.font).bold).reduce((n, i) => n + i.str.trim().length, 0);
      // "1   Tell me which pace you want": a step's number, set apart from its words.
      if (cur.length > 1 && /^\d{1,2}$/.test(cur[0].str.trim()) && /^\s*\p{Lu}/u.test(cur[1].str) && cur[1].x - (cur[0].x + cur[0].w) >= cur[1].size * 0.45) text = text.replace(/^\s*(\d{1,2})\s*/, "$1. ");
      const t = tidy(text);
      const lead = tidy(bold);
      const bits = !wide && cur.length > 1 ? cur.map((it) => ({ text: it.str, x: it.x, r: it.x + it.w })) : undefined;
      if (t) out.push({ text: t, x: cur[0].x, r: end, ...(bits ? { bits } : {}), y: cur[0].y, ...(big.ink ? { ink: big.ink } : {}), size: Math.max(...cur.filter((i) => i.str.trim().length > 1 || cur.length === 1).map((i) => i.size), big.size), bold: heavy > chars * 0.7 && !(lead && t.length > lead.length + 12), italic: f.italic, face: f.face, ...(lead && lead.length < t.length && lead.length <= 90 && /\p{L}{2}/u.test(lead) ? { lead } : {}) });
      cur = [];
    };
    for (const it of row) {
      const last = cur.at(-1);
      if (last) {
        const gap = it.x - (last.x + last.w);
        const [lo, hi] = [Math.min(it.size, last.size), Math.max(it.size, last.size)];
        // A bullet or a list's number stays with what it marks, however far in that is set.
        const marks = cur.length === 1 && gap < Math.max(40, hi * 4) && (MARK.test(last.str) || (/^\s*\d{1,2}\s*$/.test(last.str) && gap < hi * 2.6 && hi <= lo * 1.2 && /^\s*\p{Lu}/u.test(it.str)));
        // A clear gap is the next column; so is a much larger word set beside small ones.
        if (!marks && (gap > Math.max(lo * (lo >= 20 ? 0.8 : 1.7), 11) || (gap > lo * 0.6 && hi > lo * 1.5))) flush();
      }
      cur.push(it);
    }
    flush();
  }
  return out;
}

/** Lines with a dot, a tick or a square drawn beside them are items of a list. A shape bigger than a dot has to come twice, in line. */
function marked(segs: Seg[], dots: [number, number, number][]) {
  if (!dots.length) return;
  const by = new Map<number, number>();
  for (const [x] of dots) by.set(Math.round(x), (by.get(Math.round(x)) ?? 0) + 1);
  const twice = (x: number) => [-1, 0, 1].reduce((n, k) => n + (by.get(Math.round(x) + k) ?? 0), 0) >= 2;
  for (const s of segs) {
    if (BULLET.test(s.text)) continue;
    const d = dots.find(([x, y, big]) => x < s.x - big * 0.4 && x > s.x - Math.max(s.size * 2.4, big * 1.8) && y > s.y - s.size * 0.12 && y < s.y + s.size * 0.95 && big <= s.size * 1.5 && (big <= s.size * 0.6 || twice(x)));
    if (d && !segs.some((q) => q !== s && q.x < s.x && q.r > d[0] + d[2] / 2 && Math.abs(q.y - s.y) < s.size * 0.5)) s.dot = true;
  }
}

/** Letters whose codes the file scrambled ("H " " & & H & #"): nothing a person could read. */
const scrambled = (t: string) => {
  const all = t.replace(/[\s|_.…-]/g, "");
  return all.length >= 8 && (all.match(/[\p{L}\d]/gu) ?? []).length < all.length * 0.62;
};
const NUMBERS = /\d+/g;
const PAGE_NO = /^(?:page\s*)?\d{1,3}(?:\s*(?:\/|of|\||-)?\s*\d{1,3})?$/i;
/** Words that run along the top or bottom of the pages (a firm's name, a page number), not part of what it says. */
function runners(pages: { segs: Seg[]; h: number }[]): (p: number, s: Seg) => boolean {
  const seen = new Map<string, Set<number>>();
  const edge = (s: Seg, h: number) => s.y > h * 0.9 || s.y < h * 0.1;
  const key = (s: Seg) => `${s.text.toLowerCase().replace(NUMBERS, "#")}|${Math.round(s.y / 6)}`;
  pages.forEach((p, i) => p.segs.forEach((s) => edge(s, p.h) && seen.set(key(s), (seen.get(key(s)) ?? new Set()).add(i))));
  const often = Math.max(3, Math.ceil(pages.length * 0.3));
  return (i, s) => {
    const h = pages[i].h;
    if (/^page\s*\d{1,3}\s*(?:of|\/)\s*\d{1,3}$/i.test(s.text)) return true;
    if (!edge(s, h)) return false;
    // "THE PLAN · 04 / 09" at the foot of page 4: the words change, the count does not.
    const n = s.text.match(/(?:^|[\s·|–—-])0?(\d{1,3})\s*(?:\/|of)\s*0?(\d{1,3})$/i);
    if (n && Number(n[2]) >= pages.length - 2 && Number(n[2]) <= pages.length + 3 && Math.abs(Number(n[1]) - i - 1) <= 2 && words(s.text).length <= 10) return true;
    if (PAGE_NO.test(s.text)) return true;
    return (seen.get(key(s))?.size ?? 0) >= often;
  };
}
/** The line above ended early though the next word would have fit: its maker began a new line there (an address, a list of names). */
function onPurpose(segs: Seg[], k: number, wide: number): boolean {
  const [was, s] = [segs[k - 1], segs[k]];
  if (!was || was.size !== s.size || was.bold !== s.bold || Math.abs(was.x - s.x) > 3 || was.y <= s.y || s.size > (16 * Math.max(600, wide)) / 600) return false;
  // A heading in color over a bold line in black: two lines, however close they stand.
  if (was.ink !== s.ink && words(was.text).length <= 12 && /^[\p{Lu}\d]/u.test(s.text)) return true;
  if (!/^[\p{Lu}\d“"(]/u.test(s.text) || /(?:[,;&–—-]|\b(?:the|a|an|of|and|or|to|for|in|on|at|by|with|from|our|your|my))$/i.test(was.text)) return false;
  const right = Math.max(...segs.filter((q) => Math.abs(q.x - s.x) <= 3 && q.size === s.size).map((q) => q.r));
  const next = ((s.r - s.x) * (words(s.text)[0].length + 1)) / Math.max(1, s.text.length);
  return right - was.r > next + (right - s.x) * 0.1 + 2;
}
const nearWhite = (h: string) => [1, 3, 5].every((i) => parseInt(h.slice(i, i + 2), 16) >= 0xf4);
/** Pieces of a page put in order. Past this it is a drawing or a map, not a page to read. */
const SEGS_MOST = 2_500;

export async function readPdf(buf: Buffer): Promise<Doc> {
  const raw = await pdfPages(buf);
  const pages: { segs: Seg[]; h: number; w: number; panels: Box[] }[] = [];
  const fills = new Map<string, number>();
  const faces = new Map<string, number>();
  let area = 0;
  for (const p of raw) {
    const segs = segments(p.items, p.fonts).slice(0, SEGS_MOST);
    marked(segs, p.dots);
    for (const s of segs) if (s.face) faces.set(s.face, (faces.get(s.face) ?? 0) + s.text.length);
    for (const [hex, a] of p.fills) fills.set(hex, (fills.get(hex) ?? 0) + a);
    area += p.w * p.h;
    // A color behind the whole page is the page.
    const panels = p.panels.filter(([x, bot, r, top]) => (r - x) * (top - bot) < p.w * p.h * 0.92).map(([x, bot, r, top]) => ({ x, bot, r, top }));
    pages.push({ segs, h: p.h, w: p.w, panels });
    await new Promise((go) => setImmediate(go));
  }
  if (!pages.some((p) => p.segs.some((s) => /[\p{L}\d]{2}/u.test(s.text)))) throw new NoText("This PDF is a picture. Try the Word file.");
  const runs = runners(pages);
  const lines: DocLine[] = [];
  const edges = new Map<string, DocLine>();
  const inks = new Map<string, number>();
  for (const p of pages) for (const s of p.segs) if (s.ink) inks.set(s.ink, (inks.get(s.ink) ?? 0) + s.text.length);
  const most = (by: Map<string, number>) => [...by].sort((a, b) => b[1] - a[1])[0]?.[0];
  const plainInk = most(inks);
  // On a dark slide every word is white: that is its plain color, not a heading's.
  const pageInk = pages.map((p) => {
    const by = new Map<string, number>();
    for (const s of p.segs) if (s.ink) by.set(s.ink, (by.get(s.ink) ?? 0) + s.text.length);
    return most(by);
  });
  const line = (s: Seg, page: number, first: boolean): DocLine | null => {
    const typed = BULLET.test(s.text);
    const item = typed || (!!s.dot && !s.text.includes(" | "));
    const text = typed ? s.text.replace(BULLET, "") : s.text;
    if (!text) return null;
    const lead = s.lead && item ? s.lead.replace(BULLET, "") : s.lead;
    return { text, page, size: Math.round(s.size * 2) / 2, bold: s.bold, italic: s.italic, first, ...(item ? { item } : {}), ...(s.face ? { face: s.face } : {}), ...(s.ink && s.ink !== plainInk && s.ink !== pageInk[page - 1] ? { ink: s.ink } : {}), ...(lead && lead !== text ? { lead } : {}) };
  };
  for (const [i, p] of pages.entries()) {
    const kept: Seg[] = [];
    for (const s of p.segs) {
      if (scrambled(s.text)) continue;
      if (!runs(i, s)) kept.push(s);
      else if (!PAGE_NO.test(s.text) && words(s.text).length <= 40) {
        const l = line(s, i + 1, true);
        const key = s.text.toLowerCase().replace(NUMBERS, "#");
        if (l && !edges.has(key)) edges.set(key, l);
      }
    }
    for (const b of pageOrder(kept, p.panels))
      b.segs.forEach((s, k) => {
        const l = lines.length < LINES_MOST ? line(s, i + 1, k === 0 || !!s.start || !!s.dot || onPurpose(b.segs, k, p.w)) : null;
        if (l) lines.push(l);
      });
    await new Promise((go) => setImmediate(go));
  }
  const said = pages.map((p) => p.segs.reduce((n, s) => n + words(s.text).length, 0)).sort((a, b) => a - b);
  const slides = pages.length >= 3 && pages.filter((p) => p.w > p.h * 1.15).length > pages.length * 0.7 && said[Math.floor(said.length / 2)] < 170;
  const total = [...faces.values()].reduce((a, b) => a + b, 0) || 1;
  return {
    lines,
    pages: pages.length,
    pagesKnown: true,
    ...(slides ? { slides } : {}),
    edges: [...edges.values()].slice(0, 60),
    title: "",
    look: {
      fills: [...fills].filter(([h]) => !nearWhite(h)).map(([hex, a]) => ({ hex, share: a / Math.max(1, area) })).sort((a, b) => b.share - a.share).slice(0, 8),
      faces: [...faces].map(([name, c]) => ({ name, share: c / total })).sort((a, b) => b.share - a.share).slice(0, 6),
    },
  };
}
