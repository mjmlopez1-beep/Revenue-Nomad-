/**
 * A slide deck (.pptx) into lines, from the zip's own XML: the slides in the order they are shown (not
 * the order they were made), hidden ones left out, and each slide's boxes in the order a person reads
 * them. Speaker notes, pictures and slide numbers are left out.
 */
import { BULLET, givenTitle, LINES_MOST, NoText, tidy, type Doc, type DocLine } from "./doc";
import { readingOrder, type Box } from "./layout";
import { attr, plainXml, walk } from "./xml";
import type { Zip } from "./zip";

/** English Metric Units to points. */
const PT = 12_700;
const near = (h: string) => [0, 2, 4].every((i) => parseInt(h.slice(i, i + 2), 16) >= 0xf4);
const HEX = /^[0-9a-f]{6}$/i;

interface Para {
  text: string;
  size: number;
  bold: number;
  italic: number;
  n: number;
  item: boolean;
  face: string;
  lead: string;
  opening: boolean;
}
interface Shape {
  /** Its place on the slide, when it says so itself. */
  at: { x: number; y: number; w: number; h: number } | null;
  ph: { type: string; idx: string } | null;
  paras: Para[];
  rows: string[][] | null;
  fill: string;
  smart: string;
}
type Frame = { x: number; y: number; w: number; h: number; cx: number; cy: number; cw: number; ch: number };

/** The shapes on one slide or layout. */
function shapesOf(x: string): { shapes: Shape[]; hidden: boolean; back: string } {
  const shapes: Shape[] = [];
  const frames: (Frame | null)[] = [];
  let [cur, para, run]: [Shape | null, Para | null, { size: number; bold: boolean; italic: boolean; face: string; struck?: boolean } | null] = [null, null, null];
  let [inT, inLine, inField, inBack, inGroup, inRun, inShapeLook] = [false, false, false, false, false, false, false];
  let hidden = false;
  let back = "";
  let cell: string[] | null = null;
  const box = { off: null as [number, number] | null, ext: null as [number, number] | null, co: null as [number, number] | null, ce: null as [number, number] | null };
  const pair = (tag: string, a: string, b: string): [number, number] => [Number(attr(tag, a)) || 0, Number(attr(tag, b)) || 0];
  /** Through the groups it sits in, to its place on the slide. */
  const out = (p: { x: number; y: number; w: number; h: number }) => {
    let q = p;
    for (let i = frames.length - 1; i >= 0; i--) {
      const f = frames[i];
      if (!f || !f.cw || !f.ch) continue;
      const [sx, sy] = [f.w / f.cw, f.h / f.ch];
      q = { x: f.x + (q.x - f.cx) * sx, y: f.y + (q.y - f.cy) * sy, w: q.w * sx, h: q.h * sy };
    }
    return q;
  };
  const add = (t: string) => {
    if (!para || run?.struck) return;
    if (cell) return void (cell[cell.length - 1] += t);
    const n = t.trim().length;
    if (n) {
      para.n += n;
      para.size = Math.max(para.size, run?.size ?? 0);
      if (run?.bold) para.bold += n;
      if (run?.italic) para.italic += n;
      para.face ||= run?.face ?? "";
      if (para.opening && run?.bold) para.lead = para.text + t;
      else para.opening = false;
    }
    para.text += t;
  };
  walk(x, {
    open(name, tag, closed) {
      if (name === "p:sld") hidden = attr(tag, "show") === "0";
      else if (name === "p:bg") inBack = !closed;
      else if (name === "p:grpSp" && !closed) frames.push(null);
      else if (name === "p:grpSpPr") inGroup = !closed;
      else if ((name === "p:sp" || name === "p:graphicFrame") && !closed) cur = { at: null, ph: null, paras: [], rows: null, fill: "", smart: "" };
      else if (name === "p:spPr") inShapeLook = !closed;
      else if (name === "p:ph" && cur) cur.ph = { type: attr(tag, "type") ?? "body", idx: attr(tag, "idx") ?? "" };
      else if (name === "a:xfrm" || name === "p:xfrm") box.off = box.ext = box.co = box.ce = null;
      else if (name === "a:off") box.off = pair(tag, "x", "y");
      else if (name === "a:ext" && attr(tag, "cx")) box.ext = pair(tag, "cx", "cy");
      else if (name === "a:chOff") box.co = pair(tag, "x", "y");
      else if (name === "a:chExt") box.ce = pair(tag, "cx", "cy");
      else if (name === "a:ln") inLine = !closed;
      else if (name === "a:srgbClr" && !inLine && !inRun) {
        const v = attr(tag, "val") ?? "";
        if (HEX.test(v)) inBack ? (back ||= v.toLowerCase()) : inShapeLook && cur && (cur.fill ||= v.toLowerCase());
      } else if (name === "dgm:relIds" && cur) cur.smart = attr(tag, "r:dm") ?? "";
      else if (name === "a:tbl" && cur) cur.rows = [];
      else if (name === "a:tr") cur?.rows?.push([]);
      else if (name === "a:tc" && !closed) cell = [""];
      else if (name === "a:p" && !closed) {
        para = { text: "", size: 0, bold: 0, italic: 0, n: 0, item: false, face: "", lead: "", opening: true };
        if (cell && cell.at(-1)) cell.push("");
      } else if ((name === "a:buChar" || name === "a:buAutoNum") && para) para.item = true;
      else if (name === "a:fld") inField = !closed && /slidenum|datetime/i.test(attr(tag, "type") ?? "");
      else if (name === "a:r" && !closed) run = { size: 0, bold: false, italic: false, face: "" };
      else if (name === "a:rPr") {
        inRun = !closed;
        run ??= { size: 0, bold: false, italic: false, face: "" };
        run.size = (Number(attr(tag, "sz")) || 0) / 100;
        run.bold = /^(?:1|true)$/.test(attr(tag, "b") ?? "");
        run.italic = /^(?:1|true)$/.test(attr(tag, "i") ?? "");
        run.struck = /Strike$/.test(attr(tag, "strike") ?? "") && attr(tag, "strike") !== "noStrike";
      } else if (name === "a:latin" && run && inRun) {
        const f = attr(tag, "typeface") ?? "";
        if (f && !f.startsWith("+")) run.face = f.slice(0, 80);
      } else if (name === "a:t") inT = !closed;
      else if (name === "a:br") add("\n");
    },
    close(name) {
      if (name === "p:bg") inBack = false;
      else if (name === "p:spPr") inShapeLook = false;
      else if (name === "a:ln") inLine = false;
      else if (name === "p:grpSpPr") {
        inGroup = false;
        const { off, ext, co, ce } = box;
        if (off && ext && co && ce && frames.length) frames[frames.length - 1] = { x: off[0], y: off[1], w: ext[0], h: ext[1], cx: co[0], cy: co[1], cw: ce[0], ch: ce[1] };
      } else if (name === "p:grpSp") frames.pop();
      else if ((name === "a:xfrm" || name === "p:xfrm") && cur && !inGroup && box.off && box.ext) cur.at = out({ x: box.off[0], y: box.off[1], w: box.ext[0], h: box.ext[1] });
      else if (name === "a:tc") {
        const t = cell?.map(tidy).filter(Boolean).join(" ") ?? "";
        cur?.rows?.at(-1)?.push(t);
        cell = null;
      } else if (name === "a:rPr") inRun = false;
      else if (name === "a:r") run = null;
      else if (name === "a:fld") inField = false;
      else if (name === "a:t") inT = false;
      else if (name === "a:p") {
        if (para && cur && !cell && para.text.trim()) cur.paras.push(para);
        para = null;
      } else if (name === "p:sp" || name === "p:graphicFrame") {
        if (cur) shapes.push(cur);
        cur = null;
      }
    },
    text(t) {
      if (inT && !inField) add(plainXml(t));
    },
  });
  return { shapes, hidden, back };
}

/** Another part of the deck this one points to, by its relation's id. */
function relsOf(xml: string, from: string): Map<string, { type: string; to: string }> {
  const out = new Map<string, { type: string; to: string }>();
  const dir = from.split("/").slice(0, -1);
  walk(xml, {
    open(name, tag) {
      const [id, to] = [attr(tag, "Id"), attr(tag, "Target")];
      if (name !== "Relationship" || !id || !to || attr(tag, "TargetMode") === "External") return;
      const path = to.startsWith("/") ? [] : [...dir];
      for (const p of to.split("/")) p === ".." ? path.pop() : p && p !== "." && path.push(p);
      out.set(id, { type: (attr(tag, "Type") ?? "").split("/").pop() ?? "", to: path.join("/") });
    },
    close() {},
  });
  return out;
}

type Placed = Box & { shape: Shape; lines: DocLine[]; look: string };
/**
 * Boxes that stand side by side in rows of the same shape are cards, read row by row. Where a row of big
 * numbers sits over a row of small words, the two rows are one row of cards, each read top to bottom.
 */
function inOrder(all: Placed[]): Placed[] {
  const rows: Placed[][] = [];
  for (const b of [...all].sort((a, c) => c.top - a.top || a.x - c.x)) {
    const row = rows.find((r) => Math.abs(r[0].top - b.top) <= 6 && Math.abs(r[0].r - r[0].x - (b.r - b.x)) <= 12 && r.every((q) => q.r <= b.x + 2 || b.r <= q.x + 2));
    if (row) row.push(b);
    else rows.push([b]);
  }
  const wide = rows.filter((r) => r.length >= 2);
  const used = new Set<Placed>();
  const sets: { box: Box; order: Placed[] }[] = [];
  for (let i = 0; i < wide.length; i++) {
    if (used.has(wide[i][0])) continue;
    const xs = wide[i].map((b) => b.x).sort((a, b) => a - b);
    const same = wide.slice(i).filter((r) => !used.has(r[0]) && r.length === xs.length && [...r].sort((a, b) => a.x - b.x).every((b, k) => Math.abs(b.x - xs[k]) <= 14));
    // Each set of cards starts where the first row's look comes round again.
    const cards: Placed[][][] = [];
    for (const r of same) {
      if (!cards.length || r[0].look === same[0][0].look) cards.push([r]);
      else cards.at(-1)!.push(r);
    }
    const order = cards.flatMap((set) => xs.flatMap((x) => set.flatMap((r) => r.filter((b) => Math.abs(b.x - x) <= 14))));
    order.forEach((b) => used.add(b));
    sets.push({ box: { x: Math.min(...order.map((b) => b.x)), r: Math.max(...order.map((b) => b.r)), top: Math.max(...order.map((b) => b.top)), bot: Math.min(...order.map((b) => b.bot)) }, order });
  }
  // Anything lying among the cards keeps the whole slide to the plain order.
  const loose = all.filter((b) => !used.has(b));
  if (sets.some((s) => loose.some((b) => b.top < s.box.top - 2 && b.bot > s.box.bot + 2 && b.x < s.box.r && b.r > s.box.x) || sets.some((o) => o !== s && o.box.top > s.box.bot + 2 && s.box.top > o.box.bot + 2 && o.box.x < s.box.r && s.box.x < o.box.r))) return readingOrder(all);
  return readingOrder<Box & { order: Placed[] }>([...sets.map((s) => ({ ...s.box, order: s.order })), ...loose.map((b) => ({ x: b.x, r: b.r, top: b.top, bot: b.bot, order: [b] }))]).flatMap((b) => b.order);
}

const SLIDES_MOST = 120;

export function readPptx(zip: Zip): Doc {
  const xml = (n: string) => zip.open(n)?.toString("utf8") ?? "";
  const show = xml("ppt/presentation.xml");
  const rels = relsOf(xml("ppt/_rels/presentation.xml.rels"), "ppt/presentation.xml");
  const ids: string[] = [];
  let [W, H] = [960, 540];
  walk(show, {
    open(name, tag) {
      if (name === "p:sldId") ids.push(attr(tag, "r:id") ?? "");
      else if (name === "p:sldSz") [W, H] = [(Number(attr(tag, "cx")) || W * PT) / PT, (Number(attr(tag, "cy")) || H * PT) / PT];
    },
    close() {},
  });
  const num = (n: string) => parseInt(n.match(/\d+/)?.[0] ?? "0", 10);
  const files = zip.names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b));
  const listed = ids.map((i) => rels.get(i)?.to ?? "").filter((n) => files.includes(n));
  const slides = (listed.length ? listed : files).slice(0, SLIDES_MOST);
  const lines: DocLine[] = [];
  const edges = new Map<string, DocLine>();
  const faces = new Map<string, number>();
  const fills = new Map<string, number>();
  const layouts = new Map<string, Shape[]>();
  const placesOn = (n: string) => {
    let v = layouts.get(n);
    if (!v) layouts.set(n, (v = shapesOf(xml(n)).shapes));
    return v;
  };
  let page = 0;
  for (const name of slides) {
    const { shapes, hidden, back } = shapesOf(xml(name));
    if (hidden) continue;
    page++;
    if (back && !near(back)) fills.set(back, (fills.get(back) ?? 0) + W * H);
    const own = relsOf(xml(name.replace(/([^/]+)$/, "_rels/$1.rels")), name);
    const layout = [...own.values()].find((r) => r.type === "slideLayout")?.to;
    const master = layout ? [...relsOf(xml(layout.replace(/([^/]+)$/, "_rels/$1.rels")), layout).values()].find((r) => r.type === "slideMaster")?.to : undefined;
    const from = (ph: Shape["ph"]) => {
      if (!ph) return null;
      const kind = (t: string) => (t === "ctrTitle" ? "title" : t);
      for (const f of [layout, master]) {
        if (!f) continue;
        const all = placesOn(f).filter((s) => s.ph && s.at);
        const hit = all.find((s) => ph.idx && s.ph!.idx === ph.idx) ?? all.find((s) => kind(s.ph!.type) === kind(ph.type));
        if (hit) return hit.at;
      }
      return null;
    };
    const placed: Placed[] = [];
    for (const s of shapes) {
      const type = s.ph?.type ?? "";
      const at = s.at ?? from(s.ph);
      const title = /^(?:ctrTitle|title)$/.test(type);
      if (at && s.fill && !near(s.fill)) fills.set(s.fill, (fills.get(s.fill) ?? 0) + Math.min(W * H, (at.w * at.h) / PT / PT));
      const got: DocLine[] = [];
      const say = (text: string, x: Partial<DocLine> = {}) => got.push({ text, page, size: 14, bold: false, italic: false, first: true, ...x });
      for (const r of s.rows ?? []) {
        const t = r.filter(Boolean);
        if (t.length) say(t.join(" | "), { size: 12 });
      }
      if (s.smart) {
        const data = own.get(s.smart)?.to;
        for (const q of data ? shapesOf(`<p:sp>${xml(data).replace(/<dgm:t\b/g, "<p:txBody").replace(/<\/dgm:t>/g, "</p:txBody>")}</p:sp>`).shapes[0]?.paras ?? [] : []) say(tidy(q.text), { item: true });
      }
      for (const p of s.paras)
        p.text.split("\n").forEach((raw, k) => {
          const t = tidy(raw);
          const mark = BULLET.test(t);
          const text = mark ? t.replace(BULLET, "") : t;
          if (!text) return;
          const lead = k ? "" : tidy(p.lead);
          if (p.face) faces.set(p.face, (faces.get(p.face) ?? 0) + text.length);
          say(text, { size: p.size || (title ? 28 : type === "subTitle" ? 18 : 14), bold: p.bold > p.n * 0.7 && !(lead && t.length > lead.length + 12), italic: p.italic > p.n * 0.7, first: k === 0, ...(title ? { level: 1 } : {}), ...(mark || (p.item && !title && k === 0) ? { item: true } : {}), ...(p.face ? { face: p.face } : {}), ...(lead && lead.length < t.length && lead.length <= 90 && /\p{L}{2}/u.test(lead) ? { lead } : {}) });
        });
      if (!got.length) continue;
      if (/^(?:ftr|sldNum|dt|hdr)$/.test(type)) {
        for (const l of got) if (/\p{L}{2}/u.test(l.text) && !edges.has(l.text)) edges.set(l.text, l);
        continue;
      }
      // One with no place of its own goes where its kind usually sits.
      const q = at ? { x: at.x / PT, y: at.y / PT, w: at.w / PT, h: at.h / PT } : title ? { x: 40, y: 20, w: W - 80, h: 60 } : { x: 40, y: 100 + placed.length, w: W - 80, h: H - 140 };
      placed.push({ x: q.x, r: q.x + Math.max(1, q.w), top: H - q.y, bot: H - q.y - Math.max(1, q.h), shape: s, lines: got, look: `${Math.round(Math.max(...got.map((l) => l.size)))}|${got[0].bold ? "b" : ""}` });
    }
    for (const b of inOrder(placed)) for (const l of b.lines) if (lines.length < LINES_MOST) lines.push(l);
  }
  if (!lines.some((l) => /[\p{L}\d]{2}/u.test(l.text))) throw new NoText("Those slides are pictures, with no words to read. Try the Word file.");
  if (!fills.size) {
    const theme = xml("ppt/theme/theme1.xml");
    for (const i of [1, 2, 3]) {
      const h = theme.match(new RegExp(`<a:accent${i}>\\s{0,20}<a:srgbClr val="([0-9A-Fa-f]{6})"`))?.[1];
      if (h && !near(h)) fills.set(h.toLowerCase(), 0);
    }
  }
  const total = lines.reduce((n, l) => n + l.text.length, 0) || 1;
  return {
    lines,
    pages: page,
    pagesKnown: true,
    slides: true,
    edges: [...edges.values()].slice(0, 60),
    title: givenTitle(plainXml(xml("docProps/core.xml").match(/<dc:title>([^<]{0,400})<\/dc:title>/)?.[1] ?? "")),
    look: { fills: [...fills].map(([h, a]) => ({ hex: `#${h}`, share: a / (W * H * Math.max(1, page)) })).sort((a, b) => b.share - a.share).slice(0, 8), faces: [...faces].map(([n, c]) => ({ name: n, share: c / total })).sort((a, b) => b.share - a.share).slice(0, 6) },
  };
}
