/**
 * A Word document (.docx) or a slide deck (.pptx) into lines, from the zip's own XML. Word's styles say
 * what is a heading; where a maker only made words big or bold, the size and weight say it instead.
 * Pictures, comments and removed text (tracked changes) are left out.
 */
import { unzip } from "../templateParse";
import { BULLET, tidy, type Doc, type DocLine } from "./doc";
import { NoText } from "./pdf";

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => (e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()]));
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const xml = (files: Map<string, Buffer>, name: string) => files.get(name)?.toString("utf8") ?? "";
const on = (rpr: string, tag: string) => {
  const m = rpr.match(new RegExp(`<w:${tag}(?:\\s[^>]*)?/?>`));
  return m ? !/w:val="(?:0|false|none)"/.test(m[0]) : undefined;
};
const HEX = /^[0-9a-f]{6}$/i;
const near = (h: string) => [0, 2, 4].every((i) => parseInt(h.slice(i, i + 2), 16) >= 0xf4);

interface Look {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  caps?: boolean;
  level?: number;
  face?: string;
  color?: string;
  item?: boolean;
}
const lookOf = (x: string): Look => {
  const sz = x.match(/<w:sz w:val="(\d+)"/)?.[1];
  const lvl = x.match(/<w:outlineLvl w:val="(\d)"/)?.[1];
  const face = x.match(/<w:rFonts[^>]*w:ascii="([^"]+)"/)?.[1];
  const color = x.match(/<w:color[^>]*w:val="([0-9A-Fa-f]{6})"/)?.[1];
  const out: Look = {};
  if (sz) out.size = +sz / 2;
  if (lvl && +lvl < 9) out.level = +lvl + 1;
  if (face) out.face = plain(face);
  if (color) out.color = `#${color.toLowerCase()}`;
  for (const [k, t] of [["bold", "b"], ["italic", "i"], ["caps", "caps"]] as const) {
    const v = on(x, t);
    if (v !== undefined) out[k] = v;
  }
  return out;
};

export function readDocx(buf: Buffer): Doc {
  const files = unzip(buf, (n) => /^(?:word\/(?:document|styles|numbering|theme\/theme1)\.xml|docProps\/core\.xml)$/.test(n));
  const body = xml(files, "word/document.xml");
  if (!body) throw new NoText();
  const styles = new Map<string, Look & { name: string; on?: string }>();
  const sx = xml(files, "word/styles.xml");
  const base = lookOf(sx.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/)?.[0] ?? "");
  let normal = "";
  for (const m of sx.matchAll(/<w:style\s[^>]*>[\s\S]*?<\/w:style>/g)) {
    const id = attr(m[0], "w:styleId") ?? "";
    const name = plain(m[0].match(/<w:name w:val="([^"]*)"/)?.[1] ?? id);
    if (/w:type="paragraph"/.test(m[0]) && /w:default="1"/.test(m[0])) normal = id;
    const h = name.match(/^heading (\d)$/i)?.[1];
    const look = lookOf(m[0]);
    styles.set(id, { ...look, ...(h ? { level: +h } : /^title$/i.test(name) ? { level: undefined } : {}), ...(/list|bullet/i.test(name) && !/^toc/i.test(name) ? { item: true } : {}), name, on: m[0].match(/<w:basedOn w:val="([^"]*)"/)?.[1] });
  }
  const styleAt = (id: string | undefined, deep = 0): Look & { name?: string } => {
    const s = id ? styles.get(id) : undefined;
    if (!s || deep > 8) return {};
    const { on: parent, ...own } = s;
    return { ...styleAt(parent, deep + 1), ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== undefined)) } as Look;
  };
  const lines: DocLine[] = [];
  const faces = new Map<string, number>();
  const colors = new Map<string, number>();
  let page = 1;
  const para = (p: string, cell = false): DocLine | null => {
    const ppr = p.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] ?? "";
    const id = ppr.match(/<w:pStyle w:val="([^"]*)"/)?.[1] ?? normal;
    const st = { ...base, ...styleAt(id) } as Look & { name?: string };
    if (/^toc \d|table of contents/i.test(st.name ?? "")) return null;
    const own = lookOf(ppr.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, ""));
    let text = "";
    const by = { size: new Map<number, number>(), bold: 0, italic: 0, n: 0 };
    let face = "";
    for (const r of p.replace(ppr, "").matchAll(/<w:r[ >][\s\S]*?<\/w:r>|<w:br w:type="page"\/>/g)) {
      const x = r[0];
      if (/<w:br [^>]*w:type="page"/.test(x) || /<w:lastRenderedPageBreak\/>/.test(x)) page++;
      const l = { ...st, ...lookOf(x.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] ?? "") };
      let t = "";
      for (const q of x.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>|<w:noBreakHyphen\/>/g)) t += q[1] !== undefined ? plain(q[1]) : q[0].startsWith("<w:no") ? "-" : q[0].startsWith("<w:br") ? "\n" : " ";
      if (l.caps) t = t.toUpperCase();
      const n = t.trim().length;
      if (n) {
        by.size.set(l.size ?? 11, (by.size.get(l.size ?? 11) ?? 0) + n);
        if (l.bold) by.bold += n;
        if (l.italic) by.italic += n;
        by.n += n;
        if (l.face) (face ||= l.face), faces.set(l.face, (faces.get(l.face) ?? 0) + n);
        if (l.color && HEX.test(l.color.slice(1)) && !near(l.color.slice(1)) && l.color !== "#000000") colors.set(l.color, (colors.get(l.color) ?? 0) + n);
      }
      text += t;
    }
    const clean = text.split("\n").map(tidy).filter(Boolean).join(cell ? " " : "\n");
    if (!clean) return null;
    const list = /<w:numPr>/.test(ppr) || !!st.item;
    const level = own.level ?? st.level;
    const mark = BULLET.test(clean);
    return { text: mark ? clean.replace(BULLET, "") : clean, page, size: [...by.size].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11, bold: by.bold > by.n * 0.7, italic: by.italic > by.n * 0.7, first: true, ...(level ? { level } : {}), ...((list && !level) || mark ? { item: true } : {}), ...(face ? { face } : {}) };
  };
  // Tables and paragraphs in the order they come. A row reads as one line, its cells parted by bars.
  const src = body.replace(/<w:del [\s\S]*?<\/w:del>/g, "").replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, "");
  for (const m of src.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>/g)) {
    if (m[0].startsWith("<w:tbl>")) {
      for (const row of m[0].matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)) {
        const cells = [...row[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => [...c[0].matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((p) => para(p[0], true)).filter((x): x is DocLine => !!x));
        const full = cells.filter((c) => c.length);
        // One tall cell per row is a page laid out with a table: its paragraphs are ordinary lines.
        if (full.length === 1 || full.some((c) => c.length > 4)) lines.push(...full.flat());
        else if (full.length) lines.push({ ...full[0][0], text: full.map((c) => c.map((l) => l.text).join(" ")).join(" | "), item: undefined, bold: full.flat().every((l) => l.bold) });
      }
    } else {
      const l = para(m[0]);
      if (l) lines.push(...l.text.split("\n").map((text, k) => ({ ...l, text, first: k === 0 })));
    }
  }
  if (!lines.length) throw new NoText();
  const theme = xml(files, "word/theme/theme1.xml");
  const themed = [1, 2].map((i) => theme.match(new RegExp(`<a:accent${i}>\\s*<a:srgbClr val="([0-9A-Fa-f]{6})"`))?.[1]).filter((x): x is string => !!x);
  const total = lines.reduce((n, l) => n + l.text.length, 0) || 1;
  const fills = [...colors].map(([hex, n]) => ({ hex, share: n / total })).sort((a, b) => b.share - a.share);
  if (!fills.length) fills.push(...themed.map((h) => ({ hex: `#${h.toLowerCase()}`, share: 0 })));
  return { lines, pages: page, title: tidy(plain(xml(files, "docProps/core.xml").match(/<dc:title>([^<]*)<\/dc:title>/)?.[1] ?? "")), look: { fills: fills.slice(0, 8), faces: [...faces].map(([name, n]) => ({ name, share: n / total })).sort((a, b) => b.share - a.share).slice(0, 6) } };
}

export function readPptx(buf: Buffer): Doc {
  const files = unzip(buf, (n) => /^(?:ppt\/slides\/slide\d+\.xml|ppt\/theme\/theme1\.xml|docProps\/core\.xml)$/.test(n));
  const slides = [...files.keys()].filter((n) => n.startsWith("ppt/slides/")).sort((a, b) => parseInt(a.match(/\d+/)![0], 10) - parseInt(b.match(/\d+/)![0], 10));
  const lines: DocLine[] = [];
  const faces = new Map<string, number>();
  slides.forEach((name, i) => {
    const x = xml(files, name);
    const shapes = [...x.matchAll(/<p:sp>[\s\S]*?<\/p:sp>|<a:tbl>[\s\S]*?<\/a:tbl>/g)].map((m) => {
      const off = m[0].match(/<a:off x="(-?\d+)" y="(-?\d+)"/);
      return { x: m[0], title: /<p:ph [^>]*type="(?:ctrTitle|title)"/.test(m[0]), top: off ? +off[2] : 0, left: off ? +off[1] : 0 };
    });
    // The title first, then down the slide.
    shapes.sort((a, b) => Number(b.title) - Number(a.title) || Math.round((a.top - b.top) / 300_000) || a.left - b.left);
    for (const s of shapes) {
      if (s.x.startsWith("<a:tbl>")) {
        for (const row of s.x.matchAll(/<a:tr [\s\S]*?<\/a:tr>/g)) {
          const t = [...row[0].matchAll(/<a:tc[ >][\s\S]*?<\/a:tc>/g)].map((c) => tidy(plain([...c[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((q) => q[1]).join("")))).filter(Boolean);
          if (t.length) lines.push({ text: t.join(" | "), page: i + 1, size: 12, bold: false, italic: false, first: true });
        }
        continue;
      }
      for (const p of s.x.matchAll(/<a:p>[\s\S]*?<\/a:p>/g)) {
        const text = tidy(plain([...p[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((q) => q[1]).join("")));
        if (!text) continue;
        const sz = Math.max(0, ...[...p[0].matchAll(/<a:rPr[^>]*\ssz="(\d+)"/g)].map((q) => +q[1] / 100));
        const face = p[0].match(/<a:latin typeface="([^"+]+)"/)?.[1];
        if (face) faces.set(face, (faces.get(face) ?? 0) + text.length);
        const mark = BULLET.test(text);
        lines.push({ text: mark ? text.replace(BULLET, "") : text, page: i + 1, size: sz || (s.title ? 28 : 14), bold: /<a:rPr[^>]*\sb="1"/.test(p[0]), italic: false, first: true, ...(s.title ? { level: 1 } : {}), ...(mark || /<a:buChar/.test(p[0]) ? { item: true } : {}), ...(face ? { face } : {}) });
      }
    }
  });
  if (!lines.length) throw new NoText();
  const theme = xml(files, "ppt/theme/theme1.xml");
  const fills = [1, 2, 3].map((i) => theme.match(new RegExp(`<a:accent${i}>\\s*<a:srgbClr val="([0-9A-Fa-f]{6})"`))?.[1]).filter((h): h is string => !!h && !near(h)).map((h) => ({ hex: `#${h.toLowerCase()}`, share: 0 }));
  const total = lines.reduce((n, l) => n + l.text.length, 0) || 1;
  return { lines, pages: slides.length, title: tidy(plain(xml(files, "docProps/core.xml").match(/<dc:title>([^<]*)<\/dc:title>/)?.[1] ?? "")), look: { fills, faces: [...faces].map(([n, c]) => ({ name: n, share: c / total })).sort((a, b) => b.share - a.share).slice(0, 6) } };
}
