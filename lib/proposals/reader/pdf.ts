/**
 * A PDF into lines in reading order, with pdf.js (lib/documents/pdfjsNode.ts). Works from where each
 * word sits on the page rather than the order the file stores them in, so a designed two-column page
 * reads the way a person reads it. Pictures are not opened. Rotated words (a side label) are left out.
 */
import { pdfjsNode } from "../../documents/pdfjsNode";
import { BULLET, tidy, words, type Doc, type DocLine } from "./doc";

export const PDF_PAGES = 60;
export class NoText extends Error {}
export class Locked extends Error {}

interface Item {
  str: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
}
interface Seg {
  text: string;
  x: number;
  r: number;
  y: number;
  size: number;
  bold: boolean;
  italic: boolean;
  face: string;
}
interface Block {
  segs: Seg[];
  x: number;
  r: number;
  top: number;
  bot: number;
}

const faceOf = (raw: string) => {
  const n = raw.replace(/^[A-Z]{6}\+/, "");
  return { face: n.replace(/[-,]?(?:MT|PS|PSMT)$/g, "").replace(/[-,](?:Regular|Bold|Italic|Black|Heavy|Medium|Light|Semi.?Bold|Extra.?Bold|Thin|Oblique|Book|Roman|Normal|Condensed)+.*$/i, "").trim(), bold: /bold|black|heavy|demi|w[6-9]00/i.test(n), italic: /ital|obli/i.test(n) };
};

/**
 * Capitals set wide apart for looks ("S E C T I O N  B") arrive a letter at a time. Returns the gap that
 * parts two words of such a run, or 0 when the run is ordinary text.
 */
function spacedOut(run: Item[]): number {
  if (run.some((i) => !/^\s*\S(?: \S)*\s*$/.test(i.str))) return 0;
  const chars = run.reduce((n, i) => n + i.str.replace(/\s/g, "").length, 0);
  if (chars < 4) return 0;
  const alone = run.map((i) => i.str.trim().length === 1);
  if (!run.some((i, k) => !alone[k]) && run.length < 4) return 0;
  const gaps = run.slice(1).map((it, k) => ({ gap: it.transform[4] - (run[k].transform[4] + run[k].width), letters: alone[k] && alone[k + 1] }));
  const between = gaps.filter((g) => g.letters).map((g) => g.gap).sort((a, b) => a - b);
  // Whole words already joined: any gap between them is a word's.
  if (between.length < 3) return 0.01;
  const mid = between[Math.floor(between.length / 2)];
  // Letters that sit close together are ordinary type drawn one letter at a time.
  return mid < Math.abs(run[0].height) * 0.12 ? Math.max(mid * 2, Math.abs(run[0].height) * 0.16) : mid * 1.35;
}

/** The words on one page, as segments: one run of text on one line of one column. */
function segments(items: Item[], fontAt: (f: string) => ReturnType<typeof faceOf>): Seg[] {
  const live = items.filter((i) => i.str.trim() && Math.abs(i.transform[1]) < 0.01 && Math.abs(i.transform[2]) < Math.abs(i.transform[3]) * 0.5 + 0.01);
  const sizeOf = (i: Item) => Math.abs(i.height) || Math.hypot(i.transform[2], i.transform[3]);
  live.sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
  const rows: Item[][] = [];
  for (const it of live) {
    const row = rows.at(-1);
    const tol = Math.max(1.2, Math.min(sizeOf(it), row ? sizeOf(row[0]) : 99) * 0.32);
    if (row && Math.abs(row[0].transform[5] - it.transform[5]) <= tol) row.push(it);
    else rows.push([it]);
  }
  const out: Seg[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.transform[4] - b.transform[4]);
    let cur: Item[] = [];
    const flush = () => {
      if (!cur.length) return;
      let text = "";
      let end = 0;
      const wide = spacedOut(cur);
      for (const it of cur) {
        const gap = it.transform[4] - end;
        const space = wide ? gap > wide : gap > sizeOf(it) * 0.16 && !/\s$/.test(text) && !/^\s/.test(it.str);
        text += (text && space ? " " : "") + (wide ? it.str.replace(/\s+/g, "") : it.str);
        end = it.transform[4] + it.width;
      }
      const big = cur.reduce((a, b) => (b.str.trim().length > a.str.trim().length ? b : a));
      const f = fontAt(big.fontName);
      const chars = cur.reduce((n, i) => n + i.str.trim().length, 0);
      const t = tidy(text);
      if (t) out.push({ text: t, x: cur[0].transform[4], r: end, y: cur[0].transform[5], size: Math.max(...cur.filter((i) => i.str.trim().length > 1 || cur.length === 1).map(sizeOf), sizeOf(big)), bold: cur.filter((i) => fontAt(i.fontName).bold).reduce((n, i) => n + i.str.trim().length, 0) > chars * 0.7, italic: f.italic, face: f.face });
      cur = [];
    };
    for (const it of row) {
      const last = cur.at(-1);
      if (last) {
        const gap = it.transform[4] - (last.transform[4] + last.width);
        const [lo, hi] = [Math.min(sizeOf(it), sizeOf(last)), Math.max(sizeOf(it), sizeOf(last))];
        // A clear gap is the next column; so is a much larger word set beside small ones.
        if (gap > Math.max(lo * 1.7, 11) || (gap > lo * 0.6 && hi > lo * 1.5)) flush();
      }
      cur.push(it);
    }
    flush();
  }
  return out;
}

/** Rows of a table joined back into one line ("Finance leadership | $6,500"), so a price stays beside what it is for. */
function joinTables(segs: Seg[]): Seg[] {
  const rows: Seg[][] = [];
  for (const s of segs) {
    const r = rows.at(-1);
    if (r && Math.abs(r[0].y - s.y) <= Math.max(1.5, s.size * 0.4)) r.push(s);
    else rows.push([s]);
  }
  const like = (r: Seg[]) => Math.max(...r.map((s) => s.size)) <= Math.min(...r.map((s) => s.size)) * 1.45;
  const cell = (s: Seg) => words(s.text).length <= 5 || /^[$€£]?[\d,.]+%?$/.test(s.text);
  const table = rows.map((r) => r.length > 1 && like(r) && r.slice(1).filter(cell).length / (r.length - 1) >= 0.6);
  // One lone row of short pieces is a table only beside another like it, or when it holds a price.
  const near = (i: number) => (i > 0 && table[i - 1]) || (i + 1 < rows.length && table[i + 1]) || rows[i].some((s) => /[$€£]\s?\d/.test(s.text));
  const out: Seg[] = [];
  rows.forEach((r, i) => {
    if (!table[i] || !near(i)) return void out.push(...r);
    out.push({ ...r[0], text: r.map((s) => s.text).join(" | "), r: r.at(-1)!.r, bold: r.every((s) => s.bold) });
  });
  return out;
}

/** Lines that belong together: one under the other, close, with overlapping widths and a like size. */
function blocksOf(segs: Seg[]): Block[] {
  const out: Block[] = [];
  for (const s of segs) {
    const b = out.find((q) => {
      const l = q.segs.at(-1)!;
      const gap = l.y - s.y;
      return gap > 0 && gap <= Math.max(l.size, s.size) * 1.62 && s.x < q.r + 2 && s.r > q.x - 2 && Math.abs(l.size - s.size) <= Math.max(0.6, l.size * 0.09) && l.bold === s.bold && Math.abs(s.x - q.x) <= Math.max(40, l.size * 4);
    });
    if (b) {
      b.segs.push(s);
      b.x = Math.min(b.x, s.x);
      b.r = Math.max(b.r, s.r);
      b.bot = s.y;
    } else out.push({ segs: [s], x: s.x, r: s.r, top: s.y + s.size, bot: s.y });
  }
  return out;
}

/**
 * The order a person reads blocks in: down a column, then the next column; a block across the page
 * comes before what is under it and after what is above it. (Two rules, then a topological walk.)
 */
function readingOrder(bs: Block[]): Block[] {
  const n = bs.length;
  const over = (a: Block, b: Block) => a.x < b.r - 1 && b.x < a.r - 1;
  const level = (a: Block, b: Block) => a.top > b.bot + 1 && b.top > a.bot + 1;
  const before = (a: Block, b: Block) => {
    if (over(a, b)) return a.top > b.top;
    if (a.r > b.x + 1) return false;
    // A line alone up there ("PROPOSAL", centered) is no column: what sits lower on the left comes after it.
    if (b.bot > a.top && !bs.some((c) => c !== b && level(c, b) && c.r <= b.x + 1 && over(c, a))) return false;
    return !bs.some((c) => c !== a && c !== b && c.top < Math.max(a.top, b.top) && c.top > Math.min(a.top, b.top) && over(c, a) && over(c, b));
  };
  const need = bs.map((b, j) => bs.map((a, i) => i !== j && before(a, b)));
  const done = new Array<boolean>(n).fill(false);
  const out: Block[] = [];
  const byTop = bs.map((_, i) => i).sort((i, j) => bs[j].top - bs[i].top || bs[i].x - bs[j].x);
  while (out.length < n) {
    const next = byTop.find((j) => !done[j] && need[j].every((q, i) => !q || done[i])) ?? byTop.find((j) => !done[j])!;
    done[next] = true;
    out.push(bs[next]);
  }
  return out;
}

/** Letters whose codes the file scrambled ("H " " & & H & #"): nothing a person could read. */
const scrambled = (t: string) => {
  const all = t.replace(/[\s|_.…-]/g, "");
  return all.length >= 8 && (all.match(/[\p{L}\d]/gu) ?? []).length < all.length * 0.62;
};
const NUMBERS = /\d+/g;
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
    if (/^(?:page\s*)?\d{1,3}(?:\s*(?:\/|of|\||-)?\s*\d{1,3})?$/i.test(s.text)) return true;
    return (seen.get(key(s))?.size ?? 0) >= often;
  };
}

type Ops = Record<string, number>;
/** How much of the pages each fill color covers (from the shapes drawn, not the pictures). */
function fillsOf(ops: { fnArray: number[]; argsArray: unknown[] }, O: Ops, area: number, into: Map<string, number>) {
  let m = [1, 0, 0, 1, 0, 0];
  let color = "#000000";
  const keep: { m: number[]; color: string }[] = [];
  const paints = new Set([O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const a = ops.argsArray[i] as unknown[];
    if (fn === O.save) keep.push({ m, color });
    else if (fn === O.restore) ({ m, color } = keep.pop() ?? { m: [1, 0, 0, 1, 0, 0], color });
    else if (fn === O.transform) {
      const t = a as number[];
      m = [m[0] * t[0] + m[2] * t[1], m[1] * t[0] + m[3] * t[1], m[0] * t[2] + m[2] * t[3], m[1] * t[2] + m[3] * t[3], m[0] * t[4] + m[2] * t[5] + m[4], m[1] * t[4] + m[3] * t[5] + m[5]];
    } else if (fn === O.setFillRGBColor) {
      const c = a[0];
      if (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) color = c.toLowerCase();
    } else if (fn === O.constructPath && paints.has(a[0] as number)) {
      const box = a[2] as ArrayLike<number> | null | undefined;
      if (!box || box.length < 4) continue;
      const w = Math.abs((box[2] - box[0]) * m[0]) + Math.abs((box[3] - box[1]) * m[2]);
      const h = Math.abs((box[2] - box[0]) * m[1]) + Math.abs((box[3] - box[1]) * m[3]);
      if (Number.isFinite(w * h)) into.set(color, (into.get(color) ?? 0) + Math.min(w * h, area));
    }
  }
}
const nearWhite = (h: string) => [1, 3, 5].every((i) => parseInt(h.slice(i, i + 2), 16) >= 0xf4);

export async function readPdf(buf: Buffer): Promise<Doc> {
  const pdfjs = await pdfjsNode();
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, useSystemFonts: false, verbosity: 0, fontExtraProperties: true, maxImageSize: 1 });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    throw (e as Error)?.name === "PasswordException" ? new Locked() : e;
  }
  const O = pdfjs.OPS as unknown as Ops;
  const pages: { segs: Seg[]; h: number }[] = [];
  const fills = new Map<string, number>();
  const faces = new Map<string, number>();
  let area = 0;
  try {
    const n = Math.min(doc.numPages, PDF_PAGES);
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const [x0, y0, x1, y1] = page.view;
      const ops = await page.getOperatorList();
      const items = (await page.getTextContent()).items as unknown as Item[];
      const cache = new Map<string, ReturnType<typeof faceOf>>();
      const fontAt = (f: string) => {
        let v = cache.get(f);
        if (!v) {
          let name = "";
          try {
            name = String((page.commonObjs.get(f) as { name?: string } | null)?.name ?? "");
          } catch {
            /* not loaded: the size and place still say what the line is */
          }
          cache.set(f, (v = faceOf(name)));
        }
        return v;
      };
      const segs = segments(items.filter((q) => typeof q.str === "string" && q.transform[4] >= x0 - 5 && q.transform[4] <= x1 + 5), fontAt);
      for (const s of segs) if (s.face) faces.set(s.face, (faces.get(s.face) ?? 0) + s.text.length);
      const pa = Math.max(1, (x1 - x0) * (y1 - y0));
      area += pa;
      fillsOf(ops, O, pa, fills);
      pages.push({ segs: segs.map((s) => ({ ...s, y: s.y - y0 })), h: y1 - y0 });
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  const title = "";
  if (!pages.some((p) => p.segs.length)) throw new NoText();
  const runs = runners(pages);
  const lines: DocLine[] = [];
  pages.forEach((p, i) => {
    const kept = joinTables(p.segs.filter((s) => !runs(i, s) && !scrambled(s.text)));
    for (const b of readingOrder(blocksOf(kept)))
      b.segs.forEach((s, k) => {
        const item = BULLET.test(s.text);
        const text = item ? s.text.replace(BULLET, "") : s.text;
        if (text) lines.push({ text, page: i + 1, size: Math.round(s.size * 2) / 2, bold: s.bold, italic: s.italic, first: k === 0, ...(item ? { item } : {}), ...(s.face ? { face: s.face } : {}) });
      });
  });
  const total = [...faces.values()].reduce((a, b) => a + b, 0) || 1;
  return {
    lines,
    pages: pages.length,
    title,
    look: {
      fills: [...fills].filter(([h]) => !nearWhite(h)).map(([hex, a]) => ({ hex, share: a / area })).sort((a, b) => b.share - a.share).slice(0, 8),
      faces: [...faces].map(([name, c]) => ({ name, share: c / total })).sort((a, b) => b.share - a.share).slice(0, 6),
    },
  };
}
