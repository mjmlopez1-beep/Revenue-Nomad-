/**
 * The two-page case study as a PDF (RN_CASES): the same facts and the same drawing as the page (./paper.ts, app/c/Paper.tsx), on
 * letter paper, one page or two. Drawn with pdf-lib from fonts in public/fonts/case, real text that can be searched and copied.
 *
 * Everything is measured before it is drawn. When a page is too full, its type gets smaller until it fits; nothing is cut and
 * nothing goes past the edge. The picture and the logo come as PNGs the member's own browser made (round corners included), so a
 * photo or a logo in a format a PDF can't hold still shows; without them, the member's initials do.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, popGraphicsState, pushGraphicsState, rgb, setCharacterSpacing, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import type { PaperDoc, PaperNum } from "./paper";
import { workAt } from "./paper";
import { upperStart } from "./words";

/** The drawing's own size, in the page's CSS pixels; a letter page is 612 by 792 points. */
const W = 816;
const H = 1056;
const PT = 612 / W;
const M = 48;
const IN = W - 2 * M;

type Face = "body" | "bold" | "heavy" | "serif" | "italic";
const FILES: Record<Face, string> = { body: "case/CaseJakarta-Medium.ttf", bold: "case/CaseJakarta-Bold.ttf", heavy: "case/CaseJakarta-ExtraBold.ttf", serif: "case/CaseFraunces-Medium.ttf", italic: "case/CaseFraunces-Italic.ttf" };
const kept = new Map<string, Buffer>();
function fontFile(f: string): Buffer {
  let b = kept.get(f);
  if (!b) kept.set(f, (b = readFileSync(path.join(process.cwd(), "public", "fonts", f))));
  return b;
}
const col = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const mixHex = (a: string, b: string, t: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("")}`;

interface Type {
  f: Face;
  s: number;
  /** Line height, times the size. */
  lh?: number;
  /** Letter spacing in pixels. */
  ls?: number;
}
interface Block {
  h: number;
  draw: (y: number) => void;
}

class Pen {
  page!: PDFPage;
  private sets = new Map<PDFFont, Set<number>>();
  constructor(
    private fonts: Record<Face, PDFFont>,
    private any: PDFFont,
  ) {}
  private has(f: PDFFont, c: number) {
    let s = this.sets.get(f);
    if (!s) this.sets.set(f, (s = new Set(f.getCharacterSet())));
    return s.has(c);
  }
  /** The text in runs of a font that has its letters. A letter in neither font is left out. */
  private runs(t: string, f: PDFFont): { t: string; f: PDFFont }[] {
    const out: { t: string; f: PDFFont }[] = [];
    for (const ch of t.normalize("NFC")) {
      const c = ch.codePointAt(0)!;
      const use = this.has(f, c) ? f : this.has(this.any, c) ? this.any : null;
      if (!use) continue;
      const last = out[out.length - 1];
      if (last?.f === use) last.t += ch;
      else out.push({ t: ch, f: use });
    }
    return out;
  }
  width(t: string, y: Type): number {
    return this.runs(t, this.fonts[y.f]).reduce((n, r) => n + r.f.widthOfTextAtSize(r.t, y.s) + (y.ls ?? 0) * [...r.t].length, 0);
  }
  wrap(t: string, y: Type, w: number): string[] {
    const out: string[] = [];
    let line = "";
    for (const word0 of t.split(/\s+/).filter(Boolean)) {
      let word = word0;
      if (this.width(line ? `${line} ${word}` : word, y) <= w) {
        line = line ? `${line} ${word}` : word;
        continue;
      }
      if (line) out.push(line);
      // One word wider than its box: broken where it must be.
      while (this.width(word, y) > w && word.length > 1) {
        let k = word.length - 1;
        while (k > 1 && this.width(word.slice(0, k), y) > w) k--;
        out.push(word.slice(0, k));
        word = word.slice(k);
      }
      line = word;
    }
    if (line) out.push(line);
    return out;
  }
  /** Lines of nearly the same length, for a headline: the narrowest box that keeps the same number of lines. */
  even(t: string, y: Type, w: number): string[] {
    const n = this.wrap(t, y, w).length;
    if (n < 2) return this.wrap(t, y, w);
    let [lo, hi] = [w * 0.45, w];
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (this.wrap(t, y, mid).length <= n) hi = mid;
      else lo = mid;
    }
    return this.wrap(t, y, hi);
  }
  line(t: string, x: number, top: number, y: Type, c: string, a: "l" | "c" | "r" = "l") {
    const lh = (y.lh ?? 1.5) * y.s;
    const base = top + lh / 2 + y.s * 0.355;
    let at = a === "l" ? x : x - this.width(t, y) / (a === "c" ? 2 : 1);
    this.page.pushOperators(pushGraphicsState(), setCharacterSpacing((y.ls ?? 0) * PT));
    for (const r of this.runs(t, this.fonts[y.f])) {
      this.page.drawText(r.t, { x: at * PT, y: (H - base) * PT, size: y.s * PT, font: r.f, color: col(c) });
      at += r.f.widthOfTextAtSize(r.t, y.s) + (y.ls ?? 0) * [...r.t].length;
    }
    this.page.pushOperators(popGraphicsState());
  }
  para(lines: string[], x: number, top: number, y: Type, c: string, a: "l" | "c" | "r" = "l"): number {
    const lh = (y.lh ?? 1.5) * y.s;
    lines.forEach((l, i) => this.line(l, x, top + i * lh, y, c, a));
    return lines.length * lh;
  }
  box(x: number, y: number, w: number, h: number, c: string, r: number | [number, number, number, number] = 0, stroke?: string) {
    if (w <= 0 || h <= 0) return;
    const [a, b, d, e] = (Array.isArray(r) ? r : [r, r, r, r]).map((q) => Math.min(q, w / 2, h / 2));
    const p = `M ${a} 0 H ${w - b} A ${b} ${b} 0 0 1 ${w} ${b} V ${h - d} A ${d} ${d} 0 0 1 ${w - d} ${h} H ${e} A ${e} ${e} 0 0 1 0 ${h - e} V ${a} A ${a} ${a} 0 0 1 ${a} 0 Z`;
    this.page.drawSvgPath(p, { x: x * PT, y: (H - y) * PT, scale: PT, color: col(c), ...(stroke ? { borderColor: col(stroke), borderWidth: 1 } : {}) });
  }
  img(i: PDFImage, x: number, y: number, w: number, h: number) {
    const k = Math.min(w / i.width, h / i.height);
    const [iw, ih] = [i.width * k, i.height * k];
    this.page.drawImage(i, { x: (x + (w - iw) / 2) * PT, y: (H - y - (h + ih) / 2) * PT, width: iw * PT, height: ih * PT });
  }
  arrow(x: number, y: number, s: number, c: string) {
    this.page.drawSvgPath(`M 0 0 H ${s} M ${s * 0.62} ${-s * 0.36} L ${s} 0 L ${s * 0.62} ${s * 0.36}`, { x: x * PT, y: (H - y) * PT, scale: PT, borderColor: col(c), borderWidth: Math.max(1.4, s * 0.11) });
  }
}

const PAPER = "#f8faf9";
const LINE = "#e3e9e6";
const SOFT = "#5a645f";
const TEXT = "#14211d";

/** Both pages, drawn at the largest size that fits. */
export async function drawPaper(d: PaperDoc, pics: { photo?: Uint8Array | Buffer | null; logo?: Uint8Array | null } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const emb = (f: string) => pdf.embedFont(fontFile(f), { subset: true });
  const fonts = Object.fromEntries(await Promise.all((Object.keys(FILES) as Face[]).map(async (k) => [k, await emb(FILES[k])]))) as Record<Face, PDFFont>;
  const pen = new Pen(fonts, await emb("DejaVuSans.ttf"));
  const png = async (b: Uint8Array | Buffer | null | undefined) => (b ? pdf.embedPng(b).catch(() => null) : null);
  const [photo, logo] = [await png(pics.photo), d.logo ? await png(pics.logo) : null];
  pdf.setTitle(d.head);
  pdf.setAuthor(d.me.name);
  pdf.setCreator("Merlin");
  pdf.setProducer("Merlin");
  pdf.setLanguage("en-US");

  const C = d.colors;
  const full = d.look === "full";
  const classic = d.look === "classic";
  const onBand = full ? "#ffffff" : C.ink;
  const head: Face = classic ? "serif" : "heavy";

  const band = (n: 1 | 2, few: boolean, k: number): Block => {
    const under = n === 1 ? d.does : d.dates;
    const pad = few ? 44 : 24;
    const nameT: Type = { f: head, s: (few ? 50 : 38) * k, lh: 1.1, ls: classic ? -0.6 : -1.2 };
    const mark = few ? 72 : 54;
    const nw = IN - (logo ? mark + 14 : 0);
    const name = pen.even(d.client, nameT, nw);
    const nameH = Math.max(name.length * nameT.s * 1.1, logo ? mark : 0);
    const underT: Type = { f: "body", s: (few ? 20 : 16) * k, lh: 1.45 };
    const lines = under ? pen.wrap(under, underT, Math.min(IN, 600)) : [];
    const h = pad + 40 + (few ? 54 : 18) + nameH + (lines.length ? 12 + lines.length * underT.s * 1.45 : 0) + (classic ? 4 : few ? 52 : 22) + (full ? 0 : classic ? 0 : 5);
    return {
      h,
      draw: (y) => {
        if (!classic) pen.box(0, y, W, h, full ? C.c : C.soft);
        if (!full && !classic) pen.box(0, y + h - 5, W, 5, C.c);
        let at = y + pad;
        if (photo) pen.img(photo, M, at, 40, 40);
        else {
          pen.box(M, at, 40, 40, full ? C.a : C.c, 20);
          pen.line(d.me.initials, M + 20, at + 8, { f: "heavy", s: 16, lh: 1.5 }, full ? C.ink : "#ffffff", "c");
        }
        pen.line(d.me.name, M + 52, at + (d.me.email ? 0 : 10), { f: "bold", s: 16, lh: 1.25 }, onBand);
        if (d.me.email) pen.line(d.me.email, M + 52, at + 20, { f: "body", s: 14, lh: 1.25 }, full ? mixHex(C.c, "#ffffff", 0.85) : C.ink);
        if (d.role) {
          const roleT: Type = { f: "bold", s: 15, lh: 1.25 };
          const room = IN - 72 - Math.max(pen.width(d.me.name, { f: "bold", s: 16 }), pen.width(d.me.email, { f: "body", s: 14 }));
          const ls = pen.wrap(d.role, roleT, Math.max(140, room)).slice(0, 2);
          pen.para(ls, W - M, at + 20 - (ls.length * 15 * 1.25) / 2, roleT, full ? C.a : C.c, "r");
        }
        at += 40 + (few ? 54 : 18);
        if (logo) pen.img(logo, M, at + (nameH - mark) / 2, mark, mark);
        pen.para(name, M + (logo ? mark + 14 : 0), at + (nameH - name.length * nameT.s * 1.1) / 2, nameT, onBand);
        at += nameH + 12;
        pen.para(lines, M, at, underT, full ? mixHex(C.c, "#ffffff", 0.92) : C.ink);
      },
    };
  };
  const foot = (n: 1 | 2) => {
    const y = H - 46;
    pen.box(M, y, IN, 1, "#d9e1dd");
    pen.line(d.me.name, M, y + 12, { f: "bold", s: 14 }, TEXT);
    if (d.me.email) pen.line(d.me.email, M + pen.width(d.me.name, { f: "bold", s: 14 }) + 14, y + 12, { f: "body", s: 14 }, SOFT);
    pen.line(`Made with Merlin${d.pages > 1 ? `   ${n} of ${d.pages}` : ""}`, W - M, y + 12, { f: "body", s: 14 }, SOFT, "r");
  };

  const headline = (t: string, s: number, k: number): Block => {
    const y: Type = classic ? { f: "serif", s: s * 1.2 * k, lh: 1.1, ls: -0.8 } : { f: "heavy", s: s * k, lh: 1.12, ls: -s * 0.035 * k };
    const ls = pen.even(t, y, IN);
    const top = classic ? 22 : 0;
    return { h: top + ls.length * y.s * y.lh! + 2, draw: (at) => (classic && pen.box(M, at, IN, 3, C.c), void pen.para(ls, M, at + top, y, C.ink)) };
  };
  const card = (x: number, y: number, w: number, h: number, rule: boolean) => {
    if (classic && rule) return pen.box(x, y, w, 4, C.c);
    pen.box(x, y, w, h, "#ffffff", 14, LINE);
    if (rule) pen.box(x, y, w, 5, C.c, [5, 5, 0, 0]);
  };
  const numbers = (ns: PaperNum[], k: number): Block => {
    const gap = 16;
    const w = (IN - gap * (ns.length - 1)) / ns.length;
    const px = classic ? 0 : 18;
    const lt: Type = { f: "bold", s: 14 * k, lh: 1.3 };
    const labels = ns.map((n) => pen.wrap(n.k, lt, w - 2 * px));
    const big = (n: PaperNum): Type => {
      const t = n.change ?? n.after;
      let s = (classic ? 46 : 38) * k;
      while (s > 14 && pen.width(t, { f: head, s, ls: -s * 0.035 }) > w - 2 * px) s -= 1;
      return { f: head, s, lh: 1.15, ls: -s * 0.035 };
    };
    const lh = Math.max(...labels.map((l) => l.length)) * lt.s * 1.3;
    const bh = 38 * 1.2 * k * (classic ? 1.2 : 1);
    const small: Type = { f: "body", s: 14 * k, lh: 1.5 };
    const under = ns.map((n) => [n.when ? upperStart(n.when) : "", n.before && !n.change ? (n.was ? `${n.before} ${n.was}` : `${n.before} before`) : ""].filter(Boolean).flatMap((x) => pen.wrap(x, small, w - 2 * px)));
    const h = 14 + lh + 4 + bh + Math.max(1, ...under.map((u) => u.length)) * 21 * k + 10;
    return {
      h,
      draw: (y) =>
        ns.forEach((n, i) => {
          const x = M + i * (w + gap);
          card(x, y, w, h, true);
          pen.para(labels[i], x + px, y + 14, lt, "#44504b");
          const b = big(n);
          pen.line(n.change ?? n.after, x + px, y + 14 + lh + 4 + (bh - b.s * 1.15) / 2, b, C.c);
          pen.para(under[i], x + px, y + 14 + lh + 4 + bh, small, SOFT);
        }),
    };
  };
  const one = (n: PaperNum, k: number): Block => {
    const px = classic ? 0 : 28;
    const b = n.change ? "" : n.before;
    const a = n.change ?? n.after;
    let s = 74 * k;
    const wd = (z: number) => (b ? pen.width(b, { f: head, s: z, ls: -z * 0.03 }) + 120 : 0) + pen.width(a, { f: head, s: z, ls: -z * 0.03 });
    while (s > 20 && wd(s) > IN - 2 * px) s -= 2;
    const t: Type = { f: head, s, lh: 1.05, ls: -s * 0.03 };
    const under = s * (/[gjpqy,]/.test(a + b) ? 1.2 : 1.05);
    const h = 20 + 20 * k + 8 + under + (b || n.when ? 24 : 6) + 16;
    return {
      h,
      draw: (y) => {
        card(M, y, IN, h, true);
        pen.line(n.k, M + px, y + 20, { f: "bold", s: 15 * k, lh: 1.3 }, "#44504b");
        const at = y + 28 + 20 * k;
        let x = M + px;
        if (b) {
          pen.line(b, x, at, t, "#6b736e");
          pen.line(n.was ? upperStart(n.was) : "Before", x + 2, at + under, { f: "body", s: 14 }, SOFT);
          x += Math.max(pen.width(b, t), n.was ? pen.width(upperStart(n.was), { f: "body", s: 14 }) : 0) + 40;
          pen.arrow(x, at + s * 0.55, 38, "#8a928d");
          x += 80;
        }
        if (b || n.when) pen.line(n.when ? upperStart(n.when) : "After", x + 2, at + under, { f: "body", s: 14 }, SOFT);
        pen.line(a, x, at, t, C.c);
      },
    };
  };
  const swap = ([b, a]: [string, string], k: number): Block => {
    const w = (IN - 56) / 2;
    const t: Type = { f: "bold", s: 25 * k, lh: 1.25, ls: -0.4 };
    const [lb, la] = [pen.even(b, t, w - 48), pen.even(a, t, w - 48)];
    const h = 26 + 22 + 6 + Math.max(lb.length, la.length) * t.s * 1.25 + 26;
    return {
      h,
      draw: (y) => {
        card(M, y, w, h, false);
        pen.box(M + w + 56, y, w, h, C.c, 14);
        pen.line("Before", M + 24, y + 26, { f: "bold", s: 14 }, SOFT);
        pen.line("After", M + w + 80, y + 26, { f: "bold", s: 14 }, C.a);
        pen.para(lb, M + 24, y + 54, t, TEXT);
        pen.para(la, M + w + 80, y + 54, t, "#ffffff");
        pen.arrow(M + w + 17, y + h / 2, 22, C.c);
      },
    };
  };
  const chart = (c: NonNullable<PaperDoc["chart"]>, k: number): Block => {
    const x = M + 22;
    const w = IN - 44;
    const tt: Type = { f: "bold", s: 14, lh: 1.3 };
    if (c.kind === "share") {
      const title = pen.wrap(c.title, tt, w);
      const lw = Math.min(150, Math.max(...c.rows.map((r) => pen.width(r.l, { f: "bold", s: 15 })))) + 18;
      const h = 16 + title.length * 18.2 + 28 + c.rows.length * 52 + 8;
      return {
        h,
        draw: (y) => {
          card(M, y, IN, h, false);
          pen.para(title, x, y + 16, tt, C.c);
          let kx = x;
          const ky = y + 16 + title.length * 18.2 + 6;
          (c.keys ?? []).forEach((key, i) => {
            pen.box(kx, ky + 4, 13, 13, i ? C.a : C.c, 4);
            pen.line(key, kx + 20, ky, { f: "bold", s: 14, lh: 1.5 }, "#44504b");
            kx += 20 + pen.width(key, { f: "bold", s: 14 }) + 18;
          });
          c.rows.forEach((r, i) => {
            const ry = ky + 34 + i * 52;
            pen.line(r.l, x, ry + 9, { f: "bold", s: 15 }, TEXT);
            const bw = w - lw;
            const aw = (bw * r.p) / 100;
            pen.box(x + lw, ry, aw - (r.p < 100 ? 1 : 0), 42, C.c, r.p < 100 ? [8, 0, 0, 8] : 8);
            pen.box(x + lw + aw + (r.p > 0 ? 1 : 0), ry, bw - aw - 1, 42, C.a, r.p > 0 ? [0, 8, 8, 0] : 8);
            if (r.p >= 8) pen.line(`${r.p}%`, x + lw + 12, ry + 9, { f: "bold", s: 16 }, "#ffffff");
            if (r.p <= 92) pen.line(`${Math.round((100 - r.p) * 10) / 10}%`, x + lw + aw + 12, ry + 9, { f: "bold", s: 16 }, C.ink);
          });
        },
      };
    }
    const title = pen.wrap(c.title, tt, w);
    const n = c.rows.length;
    const gap = n > 6 ? 8 : 32;
    const bw = (w - gap * (n - 1)) / n;
    const bars = 104 * k;
    const h = 15 + title.length * 18.2 + 8 + 26 + bars + 30 + (c.mark ? 34 : 0) + 12;
    return {
      h,
      draw: (y) => {
        card(M, y, IN, h, false);
        pen.para(title, x, y + 15, tt, C.c);
        const base = y + 15 + title.length * 18.2 + 8 + 26 + bars;
        c.rows.forEach((r, i) => {
          const bx = x + i * (bw + gap);
          const bh = Math.max(2, bars * r.p);
          pen.box(bx, base - bh, bw, bh, r.on ? C.c : "#d3ddd8", [7, 7, 0, 0]);
          const quiet = n > 6 && i !== 0 && i !== n - 1 && i !== c.at;
          const s = Math.min(n > 6 ? 14 : r.on ? 20 : 16, n > 6 ? 14 : 99);
          if (!quiet) pen.line(r.t, bx + bw / 2, base - bh - 26, { f: r.on ? "heavy" : "bold", s, lh: 26 / s }, r.on ? C.c : "#44504b", "c");
          pen.line(r.l, bx + bw / 2, base + 4, { f: r.on ? "heavy" : "bold", s: 14 }, r.on ? C.ink : "#44504b", "c");
        });
        if (c.mark && c.at !== undefined) {
          const mt: Type = { f: "bold", s: 14, lh: 1.3 };
          const mw = pen.width(c.mark, mt) / 2;
          const cx = x + c.at * (bw + gap) + bw / 2;
          pen.page.drawSvgPath("M 5 0 L 10 8 H 0 Z", { x: (cx - 5) * PT, y: (H - base - 30) * PT, scale: PT, color: col(C.c) });
          pen.line(c.mark, Math.min(W - M - 14 - mw, Math.max(M + 14 + mw, cx)), base + 41, mt, C.c, "c");
        }
      },
    };
  };
  /** Labels in bold, each with what follows it on the same line. */
  const rich = (xs: PaperDoc["list"], w: number, s: number): { h: number; draw: (x: number, y: number) => void } => {
    const [bt, st]: [Type, Type] = [{ f: "bold", s, lh: 1.45 }, { f: "body", s, lh: 1.45 }];
    const items = xs.map((x) => {
      const rows: { t: string; b: boolean }[][] = [[]];
      let at = 0;
      const gap = pen.width(" ", st);
      for (const [text, b] of [[`${x.name}.`, true], [x.detail, false]] as const)
        for (const word of text.split(/\s+/).filter(Boolean).flatMap((q) => pen.wrap(q, b ? bt : st, w))) {
          const ww = pen.width(word, b ? bt : st);
          if (at && at + gap + ww > w) (rows.push([]), (at = 0));
          rows[rows.length - 1].push({ t: word, b });
          at += (at ? gap : 0) + ww;
        }
      return rows;
    });
    const lh = s * 1.45;
    return {
      h: items.reduce((n, r) => n + r.length * lh, 0) + (items.length - 1) * 7,
      draw: (x, y) => {
        for (const rows of items) {
          for (const r of rows) {
            let at = x;
            for (let i = 0; i < r.length; ) {
              let j = i;
              while (j < r.length && r[j].b === r[i].b) j++;
              const t = r.slice(i, j).map((q) => q.t).join(" ");
              pen.line(t, at, y, r[i].b ? bt : st, TEXT);
              at += pen.width(`${t} `, r[i].b ? bt : st);
              i = j;
            }
            y += lh;
          }
          y += 7;
        }
      },
    };
  };
  const listed = (xs: PaperDoc["list"], few: boolean, mid: boolean, k: number): Block => {
    const w = d.sit ? (IN - 40) / 2 : IN;
    const s = (few ? 19 : mid ? 17 : 15) * k;
    const t: Type = { f: "body", s, lh: 1.5 };
    const sit = d.sit ? pen.wrap(d.sit, t, w) : [];
    const r = rich(xs, w, s);
    return {
      h: 24 + Math.max(sit.length * s * 1.5, r.h),
      draw: (y) => {
        if (d.sit) (pen.line("The situation", M, y, { f: "bold", s: 14, lh: 1.3 }, C.c), pen.para(sit, M, y + 24, t, TEXT));
        const x = d.sit ? M + w + 40 : M;
        pen.line(`What ${d.me.first} built`, x, y, { f: "bold", s: 14, lh: 1.3 }, C.c);
        r.draw(x, y + 24);
      },
    };
  };
  const moreBuilt = (k: number): Block => {
    const r = rich(d.more, IN - 44, 15.5 * k);
    const h = 15 + 18.2 + 8 + r.h + 16;
    return { h, draw: (y) => (card(M, y, IN, h, false), pen.line(`More of what ${d.me.first} built`, M + 22, y + 15, { f: "bold", s: 14, lh: 1.3 }, C.c), r.draw(M + 22, y + 41)) };
  };
  const story = (few: boolean, mid: boolean, k: number): Block | null => {
    const parts = [d.sit ? ["The situation", d.sit] : null, d.built ? [`What ${d.me.first} built`, d.built] : null].filter((x): x is string[] => !!x);
    if (!parts.length) return null;
    if (d.list.length) return listed(d.list, few, mid, k);
    const w = parts.length === 2 ? (IN - 40) / 2 : IN;
    const t: Type = { f: "body", s: (few ? 19 : mid ? 17 : 15) * k, lh: 1.5 };
    const ls = parts.map((p) => pen.wrap(p[1], t, w));
    return { h: 24 + Math.max(...ls.map((l) => l.length)) * t.s * 1.5, draw: (y) => parts.forEach((p, i) => (pen.line(p[0], M + i * (w + 40), y, { f: "bold", s: 14, lh: 1.3 }, C.c), pen.para(ls[i], M + i * (w + 40), y + 24, t, TEXT))) };
  };
  const said = (q: { text: string; by: string }, k: number): Block => {
    const t: Type = { f: "italic", s: 23 * k, lh: 1.35 };
    const ls = pen.even(`“${q.text}”`, t, IN - 56);
    const h = 18 + ls.length * t.s * 1.35 + (q.by ? 8 + 22 : 0) + 18;
    return {
      h,
      draw: (y) => {
        pen.box(M, y, IN, h, classic ? C.soft : C.ink, 18);
        pen.para(ls, M + 28, y + 18, t, classic ? C.ink : "#ffffff");
        if (q.by) pen.line(q.by, M + 28, y + 26 + ls.length * t.s * 1.35, { f: "bold", s: 15 }, classic ? C.c : C.a);
      },
    };
  };
  const small = (t: string): Block => {
    const y: Type = { f: "body", s: 13.5, lh: 1.4 };
    const ls = pen.wrap(t, y, IN);
    return { h: ls.length * 13.5 * 1.4, draw: (at) => void pen.para(ls, M, at, y, SOFT) };
  };
  const owned = (k: number): Block => {
    const w = (IN - 44 - 30) / 2;
    const bt: Type = { f: "bold", s: 16 * k, lh: 1.35 };
    const st: Type = { f: "body", s: 15 * k, lh: 1.35 };
    const items = d.owned.map((x) => ({ b: pen.wrap(x.name, bt, w - 18), s: x.detail ? pen.wrap(x.detail, st, w - 18) : [] }));
    const hs = items.map((x) => x.b.length * bt.s * 1.35 + x.s.length * st.s * 1.35);
    const rows: number[] = [];
    for (let i = 0; i < hs.length; i += 2) rows.push(Math.max(hs[i], hs[i + 1] ?? 0));
    const h = 15 + 18.2 + 8 + rows.reduce((a, b) => a + b, 0) + (rows.length - 1) * 8 + 16;
    return {
      h,
      draw: (y) => {
        card(M, y, IN, h, false);
        pen.line(`What ${d.me.first} owned`, M + 22, y + 15, { f: "bold", s: 14, lh: 1.3 }, C.c);
        let at = y + 41;
        rows.forEach((rh, r) => {
          [0, 1].forEach((j) => {
            const it = items[r * 2 + j];
            if (!it) return;
            const x = M + 22 + j * (w + 30);
            pen.box(x, at + 7 * k, 8, 8, C.c, 4);
            const b = pen.para(it.b, x + 18, at, bt, TEXT);
            pen.para(it.s, x + 18, at + b, st, "#44504b");
          });
          at += rh + 8;
        });
      },
    };
  };
  const dates = (k: number): Block => {
    const t: Type = { f: "body", s: 15 * k, lh: 1.4 };
    const rows = d.steps.map((x) => pen.wrap(x.what, t, IN - 44 - 110));
    const h = 17 + 18.2 + 8 + rows.reduce((a, r) => a + r.length * t.s * 1.4, 0) + (rows.length - 1) * 5 + 14;
    return {
      h,
      draw: (y) => {
        card(M, y, IN, h, false);
        pen.box(M, y, IN, 5, C.c, [5, 5, 0, 0]);
        pen.line("By date", M + 22, y + 17, { f: "bold", s: 14, lh: 1.3 }, C.c);
        let at = y + 43;
        rows.forEach((r, i) => {
          pen.line(d.steps[i].d, M + 22, at, { ...t, f: "bold" }, C.c);
          at += pen.para(r, M + 132, at, t, TEXT) + 5;
        });
      },
    };
  };
  const still = (k: number): Block => {
    const t: Type = { f: "bold", s: 14.5 * k, lh: 1.5 };
    const rows: { t: string; w: number }[][] = [[]];
    let x = 0;
    for (const s of d.still) {
      const w = Math.min(IN - 45, pen.width(s, t) + 26);
      if (x && x + w > IN - 45) (rows.push([]), (x = 0));
      rows[rows.length - 1].push({ t: s, w });
      x += w + 8;
    }
    const rh = t.s * 1.5 + 12;
    const h = 14 + 18.2 + 9 + rows.length * (rh + 8) + 6;
    return {
      h,
      draw: (y) => {
        pen.box(M, y, IN, h, C.soft, 14);
        pen.box(M, y, 5, h, C.c, [4, 0, 0, 4]);
        pen.line("Still running today", M + 25, y + 14, { f: "bold", s: 14, lh: 1.3 }, C.c);
        rows.forEach((r, i) => {
          let at = M + 25;
          for (const s of r) {
            pen.box(at, y + 41 + i * (rh + 8), s.w, rh, "#ffffff", 16);
            pen.line(s.t, at + 13, y + 41 + i * (rh + 8) + 6, t, TEXT);
            at += s.w + 8;
          }
        });
      },
    };
  };

  const lay = (n: 1 | 2) => {
    pen.page = pdf.addPage([W * PT, H * PT]);
    pen.box(0, 0, W, H, PAPER);
    const few = n === 1 && !d.nums.length && !d.quote && !d.chart;
    const mid = n === 1 && d.nums.length === 1 && !d.chart;
    const make = (k: number): { top: Block; body: Block[]; gap: number; h: number } => {
      const top = band(n, few, Math.max(k, 0.7));
      const body = (
        n === 1
          ? [headline(d.head, few ? 52 : 35, k), d.nums.length === 1 ? one(d.nums[0], k) : d.nums.length ? numbers(d.nums, k) : null, d.swap ? swap(d.swap, k) : null, d.chart ? chart(d.chart, k) : null, story(few, mid, k), d.quote ? said(d.quote, k) : null, d.src ? small(d.src) : null]
          : [headline(workAt(d), 32, k), d.more.length ? moreBuilt(k) : null, d.owned.length ? owned(k) : null, d.steps.length ? dates(k) : null, d.quote2 ? said(d.quote2, k) : null, d.still.length ? still(k) : null]
      ).filter((b): b is Block => !!b);
      const gap = (few ? 34 : mid ? 26 : 15) * k;
      return { top, body, gap, h: top.h + (few ? 40 : 24) + body.reduce((a, b) => a + b.h, 0) + gap * (body.length - 1) };
    };
    const room = H - 46 - 12;
    // A short page is set a little larger; a full one gets smaller until it fits.
    let k = few || mid ? 1 : 1.15;
    let p = make(k);
    while (p.h > room && k > 0.5) p = make((k -= 0.03));
    p.top.draw(0);
    let y = p.top.h + (few ? 40 : 24);
    // A page with room to spare breathes a little more, never past half again.
    const spare = Math.min((room - p.h) / Math.max(1, p.body.length), p.gap * 0.6);
    for (const b of p.body) {
      b.draw(y);
      y += b.h + p.gap + Math.max(0, spare);
    }
    foot(n);
  };
  lay(1);
  if (d.pages === 2) lay(2);
  return pdf.save();
}
