/**
 * A Word document (.docx) into lines, from the zip's own XML. Word's styles say what is a heading; where a
 * maker only made words big or bold, the size and weight say it instead. Tables read row by row, text
 * boxes where they are anchored, headers and footers aside. Pictures, comments, hidden words, the
 * contents list and removed text (tracked changes) are left out.
 */
import { BULLET, givenTitle, LINES_MOST, NoText, tidy, words, type Doc, type DocLine } from "./doc";
import { attr, plainXml, walk } from "./xml";
import type { Zip } from "./zip";

interface Look {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  caps?: boolean;
  hidden?: boolean;
  /** Struck through: taken back, so as good as not there. */
  struck?: boolean;
  level?: number;
  face?: string;
  color?: string;
  item?: boolean;
  /** How far in a list it stands: 0 is the outermost. */
  deep?: number;
}
type Style = Look & { name: string; on?: string };

const HEX = /^[0-9a-f]{6}$/i;
/** Near white, black, or Word's plain grays: no color of the maker's. */
const dull = (h: string) => {
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return c.every((v) => v >= 0xf4) || Math.max(...c) - Math.min(...c) < 14;
};
const isOn = (tag: string) => !/^(?:0|false|none|off)$/i.test(attr(tag, "w:val") ?? "1");
/** One property tag, added to a look. */
function take(l: Look, name: string, tag: string) {
  const val = attr(tag, "w:val");
  if (name === "w:sz") {
    const n = Number(val) / 2;
    if (n >= 4 && n <= 200) l.size = n;
  } else if (name === "w:b") l.bold = isOn(tag);
  else if (name === "w:i") l.italic = isOn(tag);
  else if (name === "w:caps") l.caps = isOn(tag);
  else if (name === "w:vanish") l.hidden = isOn(tag);
  else if (name === "w:strike" || name === "w:dstrike") l.struck = isOn(tag);
  else if (name === "w:rFonts") {
    const f = attr(tag, "w:ascii") ?? attr(tag, "w:hAnsi");
    if (f) l.face = f.slice(0, 80);
  } else if (name === "w:color") {
    if (val && HEX.test(val)) l.color = `#${val.toLowerCase()}`;
  } else if (name === "w:outlineLvl") {
    const n = Number(val);
    if (n >= 0 && n < 9) l.level = n + 1;
  } else if (name === "w:numId") l.item = val !== "0";
  else if (name === "w:ilvl") l.deep = Number(val) || 0;
}

function stylesOf(x: string) {
  const styles = new Map<string, Style>();
  const base: Look = {};
  let normal = "";
  let cur: Style | null = null;
  let defaults = false;
  // A table style's own parts ("first row") say nothing about a paragraph.
  let part = 0;
  walk(x, {
    open(name, tag, closed) {
      if (name === "w:docDefaults") defaults = !closed;
      else if (name === "w:tblStylePr") part += closed ? 0 : 1;
      else if (name === "w:style" && !closed) {
        const id = attr(tag, "w:styleId") ?? "";
        cur = { name: id };
        if (id && /^(?:paragraph|character)$/.test(attr(tag, "w:type") ?? "")) styles.set(id, cur);
        if (attr(tag, "w:type") === "paragraph" && /^(?:1|true)$/.test(attr(tag, "w:default") ?? "")) normal = id;
      } else if (cur && name === "w:name") {
        cur.name = attr(tag, "w:val") ?? cur.name;
        const h = cur.name.match(/^heading (\d)$/i)?.[1];
        if (h) cur.level = Number(h);
        if (/list|bullet/i.test(cur.name) && !/^toc/i.test(cur.name)) cur.item = true;
      } else if (cur && name === "w:basedOn") cur.on = attr(tag, "w:val");
      else if (!part && (cur || defaults)) take(cur ?? base, name, tag);
    },
    close(name) {
      if (name === "w:style") cur = null;
      else if (name === "w:docDefaults") defaults = false;
      else if (name === "w:tblStylePr" && part) part--;
    },
  });
  const made = new Map<string, Look & { name?: string }>();
  const at = (id: string | undefined, deep = 0): Look & { name?: string } => {
    const s = id ? styles.get(id) : undefined;
    if (!s || deep > 12) return {};
    const had = made.get(id!);
    if (had) return had;
    const { on, ...own } = s;
    const v = { ...at(on, deep + 1), ...own };
    if (!deep) made.set(id!, v);
    return v;
  };
  return { at, base, normal };
}

interface Para {
  id?: string;
  own: Look;
  text: string;
  sizes: Map<number, number>;
  bold: number;
  italic: number;
  n: number;
  face: string;
  /** The bold words it opened with, until the first that are not. */
  lead: string;
  opening: boolean;
  page: number;
  boxes: DocLine[];
  /** Holds a change nobody has accepted. */
  tracked?: true;
}
interface Run {
  look: Look;
  style?: string;
  text: string;
}
/** Text that is there twice, was taken out, or was never meant to be read. */
const SKIP = new Set(["w:del", "w:moveFrom", "mc:Fallback", "w:instrText", "w:delText", "w:pPrChange", "w:rPrChange", "w:sectPrChange", "w:tblPrChange", "w:tcPrChange", "w:trPrChange", "w:rubyPr", "w:rt"]);

interface Tally {
  faces: Map<string, number>;
  colors: Map<string, number>;
}
interface Pages {
  /** Page breaks Word noted as it drew the pages, and ones its maker put in. */
  drawn: number;
  put: number;
}

/**
 * A contract whose clauses Word numbers by itself: "Services" and "Payment" are lines of a list for it, with no number in their
 * words. A few short ones, each with words of its own under it, are the titles they are. One bold word at a clause's start is a title too.
 */
function clauses(lines: DocLine[], tops: number[]): void {
  // A file with headings of its own needs none of this: there, a short line over a list is a step of the plan.
  if (lines.filter((l) => l.level).length > 2) return;
  const short = (l: DocLine) => words(l.text).length <= 8 && !/[.;:,]$/.test(l.text) && /^\p{Lu}/u.test(l.text);
  const all = new Set(tops);
  const titles = tops.filter((i) => short(lines[i]) && !lines[i].lead);
  const over = titles.filter((i) => i + 1 < lines.length && !all.has(i + 1));
  if (titles.length >= 4 && over.length >= titles.length * 0.75) for (const i of over) (lines[i].level = 2), delete lines[i].item;
  const led = tops.filter((i) => lines[i].lead && words(lines[i].lead!).length <= 8 && words(lines[i].text).length >= 12);
  if (led.length >= 4 && led.length >= tops.length * 0.75) for (const i of led) delete lines[i].item;
}

function bodyLines(x: string, st: ReturnType<typeof stylesOf>, tally: Tally): { lines: DocLine[]; pages: number; breaks: Pages } {
  const lines: DocLine[] = [];
  /** Where each outermost line of a list went. */
  const tops: [DocLine[], number][] = [];
  const sinks: DocLine[][] = [lines];
  const paras: Para[] = [];
  const runs: (Run | null)[] = [];
  const tables: DocLine[][][][] = [];
  const breaks: Pages = { drawn: 0, put: 0 };
  let page = 1;
  let fresh = true;
  let skip: { name: string; deep: number } | null = null;
  let sdt = 0;
  /** Inside words put in as a tracked change. */
  let added = 0;
  let [inP, inMark, inR, inT, endPage] = [false, false, false, false, false];
  /** Where a paragraph stood when a text box opened inside it. */
  const held: [boolean, boolean, boolean, boolean][] = [];
  let total = 0;
  const turn = (kind: keyof Pages) => {
    breaks[kind]++;
    // A break its maker put in is noted again where Word drew the next page: one page, not two.
    if (!fresh) page++;
    fresh = true;
  };
  const endRun = () => {
    const [p, r] = [paras.at(-1), runs.at(-1)];
    if (runs.length) runs[runs.length - 1] = null;
    if (!p || !r || !r.text) return;
    const l: Look = { ...st.base, ...st.at(p.id ?? st.normal), ...st.at(r.style), ...r.look };
    if (l.hidden || l.struck) return;
    if (added && /[\p{L}\p{N}]/u.test(r.text)) p.tracked = true;
    const t = l.caps ? r.text.toUpperCase() : r.text;
    const n = t.trim().length;
    if (n) {
      if (!p.text.trim()) p.page = page;
      fresh = false;
      const size = l.size ?? 11;
      p.sizes.set(size, (p.sizes.get(size) ?? 0) + n);
      p.n += n;
      if (l.bold) p.bold += n;
      if (l.italic) p.italic += n;
      if (l.face) {
        p.face ||= l.face;
        tally.faces.set(l.face, (tally.faces.get(l.face) ?? 0) + n);
      }
      if (l.color && !dull(l.color.slice(1))) tally.colors.set(l.color, (tally.colors.get(l.color) ?? 0) + n);
      if (p.opening && l.bold) p.lead = p.text + t;
      else p.opening = false;
    }
    p.text += t;
  };
  const endPara = () => {
    const p = paras.pop();
    if (!p) return;
    const sink = sinks.at(-1)!;
    const look = { ...st.base, ...st.at(p.id ?? st.normal) } as Look & { name?: string };
    if (!/^toc \d|table of contents/i.test(look.name ?? "") && total < LINES_MOST) {
      const list = p.own.item ?? look.item;
      const level = p.own.level ?? look.level;
      const lead = tidy(p.lead);
      p.text
        .split("\n")
        .map(tidy)
        .filter(Boolean)
        .forEach((t, k) => {
          const mark = BULLET.test(t);
          const text = mark ? t.replace(BULLET, "") : t;
          if (!text) return;
          total++;
          if (list && !level && !mark && k === 0 && !(p.own.deep ?? look.deep)) tops.push([sink, sink.length]);
          const heavy = p.bold > p.n * 0.7 && !(lead && t.length > lead.length + 12);
          sink.push({ text, page: p.page, size: [...p.sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? look.size ?? 11, bold: heavy, italic: p.italic > p.n * 0.7, first: k === 0, ...(p.tracked ? { tracked: true as const } : {}), ...(level ? { level } : {}), ...((list && !level && k === 0) || mark ? { item: true } : {}), ...(p.face ? { face: p.face } : {}), ...(k === 0 && lead && lead.length < t.length && lead.length <= 90 && /\p{L}{2}/u.test(lead) ? { lead: lead.replace(BULLET, "") } : {}) });
        });
    }
    sink.push(...p.boxes);
  };
  const say = (c: DocLine[]) => c.map((l) => l.text).join(" ");
  const endTable = () => {
    const rows = tables.pop();
    if (!rows) return;
    const sink = sinks.at(-1)!;
    for (const row of rows) {
      const cells = row.filter((c) => c.length);
      if (!cells.length) continue;
      // A tall cell, or one with a heading over its text, is a page or a card laid out with a table: read each cell on its own.
      const tall = cells.some((c) => c.length > 4 || words(say(c)).length > 45 || (c.length > 1 && cells.length > 1 && c.some((l) => l.level || l.bold !== c[0].bold || Math.abs(l.size - c[0].size) > 1)));
      if (cells.length === 1 || tall) for (const c of cells) sink.push(...c);
      else sink.push({ ...cells[0][0], text: cells.map(say).join(" | "), item: undefined, level: undefined, lead: undefined, first: true, bold: cells.flat().every((l) => l.bold), ...(cells.flat().some((l) => l.tracked) ? { tracked: true as const } : {}) });
    }
  };
  walk(x, {
    open(name, tag, closed) {
      if (skip) {
        if (name === skip.name && !closed) skip.deep++;
        return;
      }
      if (SKIP.has(name)) {
        if (!closed) skip = { name, deep: 1 };
        return;
      }
      if (name === "w:sdt") sdt += closed ? 0 : 1;
      else if ((name === "w:ins" || name === "w:moveTo") && !inP && !inR) added += closed ? 0 : 1;
      else if (name === "w:docPartGallery" && sdt && /table of contents/i.test(attr(tag, "w:val") ?? "")) skip = { name: "w:sdt", deep: 1 };
      else if (name === "w:p") {
        if (!closed) {
          paras.push({ own: {}, text: "", sizes: new Map(), bold: 0, italic: 0, n: 0, face: "", lead: "", opening: true, page, boxes: [] });
          runs.push(null);
        }
      } else if (name === "w:pPr") inP = !closed;
      else if (name === "w:rPr") {
        if (inP) inMark = !closed;
        else inR = !closed;
      } else if (name === "w:r") {
        if (!closed && runs.length) runs[runs.length - 1] = { look: {}, text: "" };
      } else if (name === "w:t") inT = !closed;
      else if (name === "w:tab" && !inP) {
        const r = runs.at(-1);
        if (r) r.text += " ";
      } else if (name === "w:br" || name === "w:cr") {
        const r = runs.at(-1);
        if (attr(tag, "w:type") === "page") {
          endRunKeep(r);
          turn("put");
        } else if (r) r.text += "\n";
      } else if (name === "w:noBreakHyphen") {
        const r = runs.at(-1);
        if (r) r.text += "-";
      } else if (name === "w:lastRenderedPageBreak") {
        endRunKeep(runs.at(-1));
        turn("drawn");
      } else if (name === "w:pageBreakBefore" && inP && isOn(tag)) turn("put");
      else if (name === "w:type" && inP) endPage = !/continuous/.test(attr(tag, "w:val") ?? "");
      else if (name === "w:sectPr" && inP) endPage = true;
      else if (name === "w:tbl") {
        if (!closed) tables.push([]);
      } else if (name === "w:tr") tables.at(-1)?.push([]);
      else if (name === "w:tc") {
        if (!closed) sinks.push([]);
      } else if (name === "w:txbxContent") {
        if (!closed) {
          sinks.push([]);
          held.push([inP, inMark, inR, inT]);
          [inP, inMark, inR, inT] = [false, false, false, false];
        }
      } else if (inP) {
        const p = paras.at(-1);
        if (p && !inMark) name === "w:pStyle" ? (p.id = attr(tag, "w:val")) : take(p.own, name, tag);
      } else if (inR) {
        const r = runs.at(-1);
        if (r) name === "w:rStyle" ? (r.style = attr(tag, "w:val")) : take(r.look, name, tag);
      }
    },
    close(name) {
      if (skip) {
        if (name === skip.name && !--skip.deep) {
          skip = null;
          if (name === "w:sdt" && sdt) sdt--;
        }
        return;
      }
      if (name === "w:sdt" && sdt) sdt--;
      else if ((name === "w:ins" || name === "w:moveTo") && !inP && !inR && added) added--;
      else if (name === "w:t") inT = false;
      else if (name === "w:pPr") inP = inMark = false;
      else if (name === "w:rPr") inP ? (inMark = false) : (inR = false);
      else if (name === "w:r") endRun();
      else if (name === "w:p") {
        endPara();
        runs.pop();
        if (endPage) turn("put");
        endPage = false;
      } else if (name === "w:tc") {
        const c = sinks.length > 1 ? sinks.pop()! : [];
        tables.at(-1)?.at(-1)?.push(c);
      } else if (name === "w:tbl") endTable();
      else if (name === "w:txbxContent") {
        const box = sinks.length > 1 ? sinks.pop()! : [];
        const p = paras.at(-1);
        if (p) p.boxes.push(...box);
        else sinks.at(-1)!.push(...box);
        const was = held.pop();
        if (was) [inP, inMark, inR, inT] = was;
      }
    },
    text(t) {
      if (skip && (skip.name === "w:del" || skip.name === "w:moveFrom") && /[\p{L}\p{N}]/u.test(t)) {
        const p = paras.at(-1);
        if (p) p.tracked = true;
      }
      if (skip || !inT) return;
      const r = runs.at(-1);
      if (r) r.text += plainXml(t);
    },
  });
  // What a file cut short left open is still read.
  while (paras.length) endPara();
  while (tables.length) endTable();
  while (sinks.length > 1) sinks[0].push(...sinks.pop()!);
  clauses(lines, tops.filter(([s]) => s === lines).map(([, i]) => i));
  return { lines, pages: page, breaks };
  /** What a run held before a page break stays on the page before it. */
  function endRunKeep(r: Run | null | undefined) {
    if (!r || !r.text) return;
    const { look, style } = r;
    endRun();
    if (runs.length) runs[runs.length - 1] = { look, style, text: "" };
  }
}
/** A page number alone, or with words around it that say no more. */
const PAGE_NO = /^(?:page\s*)?\d*(?:\s*(?:\/|of|\||-)\s*\d*)?$/i;
/** More words than one page holds, with no break in them: the breaks its maker put in are not all the pages. */
const PAGE_CHARS = 3_200;

export function readDocx(zip: Zip): Doc {
  const xml = (n: string) => zip.open(n)?.toString("utf8") ?? "";
  const body = xml("word/document.xml");
  const st = stylesOf(xml("word/styles.xml"));
  const tally: Tally = { faces: new Map(), colors: new Map() };
  const { lines, pages, breaks } = bodyLines(body, st, tally);
  if (!lines.some((l) => /[\p{L}\d]{2}/u.test(l.text))) throw new NoText("That Word file has no words in it. Try the PDF.");
  const edges = new Map<string, DocLine>();
  for (const n of zip.names.filter((q) => /^word\/(?:header|footer)\d*\.xml$/.test(q)).slice(0, 24))
    for (const l of bodyLines(xml(n), st, { faces: new Map(), colors: new Map() }).lines) if (!PAGE_NO.test(l.text) && !edges.has(l.text)) edges.set(l.text, { ...l, page: 1 });
  let known = breaks.drawn > 0;
  if (!known && breaks.put) {
    const by = new Map<number, number>();
    for (const l of lines) by.set(l.page, (by.get(l.page) ?? 0) + l.text.length);
    known = Math.max(...by.values()) <= PAGE_CHARS;
  }
  const total = lines.reduce((n, l) => n + l.text.length, 0) || 1;
  const fills = [...tally.colors].map(([hex, n]) => ({ hex, share: n / total })).sort((a, b) => b.share - a.share);
  if (!fills.length) {
    const theme = xml("word/theme/theme1.xml");
    for (const i of [1, 2]) {
      const h = theme.match(new RegExp(`<a:accent${i}>\\s{0,20}<a:srgbClr val="([0-9A-Fa-f]{6})"`))?.[1];
      if (h) fills.push({ hex: `#${h.toLowerCase()}`, share: 0 });
    }
  }
  return {
    lines,
    pages,
    pagesKnown: known,
    edges: [...edges.values()].slice(0, 60),
    title: givenTitle(plainXml(xml("docProps/core.xml").match(/<dc:title>([^<]{0,400})<\/dc:title>/)?.[1] ?? "")),
    look: { fills: fills.slice(0, 8), faces: [...tally.faces].map(([name, n]) => ({ name, share: n / total })).sort((a, b) => b.share - a.share).slice(0, 6) },
  };
}
