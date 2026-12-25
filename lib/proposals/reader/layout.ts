/**
 * The pieces of text on a page, put in the order a person reads them: down a column and then the next,
 * a table row by row, a row of cards card by card, a short label with the words beside it. Works from
 * where things sit and how they look, never from what they say. Used for PDF pages and slides. Pure.
 */
import { isCaps, tidy, words } from "./doc";

/** Where something sits. Measured up from the bottom of the page, in points. */
export interface Box {
  x: number;
  r: number;
  top: number;
  bot: number;
  /** A few words on a line of their own: where that line sits, and its look. Two alike side by side are the tops of two cards. */
  label?: { y: number; look: string };
}
/** One run of text on one line of one column. */
export interface Seg {
  text: string;
  x: number;
  r: number;
  /** Its baseline. */
  y: number;
  size: number;
  bold: boolean;
  italic: boolean;
  face: string;
  ink?: string;
  lead?: string;
  /** Begins a paragraph, though it follows on from the line above it. */
  start?: boolean;
  /** A dot is drawn beside it: an item of a list. */
  dot?: boolean;
  /** The pieces it was joined from, left to right. */
  bits?: { text: string; x: number; r: number }[];
}
export interface Block extends Box {
  segs: Seg[];
}

const blockOf = (segs: Seg[]): Block => ({ segs, x: Math.min(...segs.map((s) => s.x)), r: Math.max(...segs.map((s) => s.r)), top: Math.max(...segs.map((s) => s.y + s.size)), bot: Math.min(...segs.map((s) => s.y)) });
const looks = (s: Seg) => `${Math.round(s.size)}|${s.bold ? "b" : ""}|${s.face}`;
const like = (a: number, b: number, by: number) => Math.max(a, b) <= Math.min(a, b) * by;
const MONEYISH = /[$€£]\s?\d/;
const NUMERIC = /^[$€£]?\s?[\d,.]+\s?(?:%|k|m|x|hrs?|hours?|days?|weeks?|months?)?$/i;
/** A cell of a table: a few words, or a number. */
const short = (t: string) => words(t).length <= 5 || NUMERIC.test(t);
const med = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)] ?? 0;

/** Cells of one row set in sizes of their own share most of their height, though not their baseline. */
const beside = (a: Seg, b: Seg) => {
  const [lo, hi] = [Math.min(a.size, b.size), Math.max(a.size, b.size)];
  return hi > lo * 1.12 && hi <= lo * 1.7 && Math.min(a.y + a.size * 0.72, b.y + b.size * 0.72) - Math.max(a.y, b.y) >= lo * 0.72 * 0.55;
};
/** Pieces on the same line, top line first, each line left to right. */
function rowsOf(segs: Seg[]): Seg[][] {
  const rows: Seg[][] = [];
  for (const s of [...segs].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const r = rows.at(-1);
    if (r && (Math.abs(r[0].y - s.y) <= Math.max(1.5, Math.min(r[0].size, s.size) * 0.4) || beside(r[0], s))) r.push(s);
    else rows.push([s]);
  }
  for (const r of rows) r.sort((a, b) => a.x - b.x);
  return rows;
}

interface Col {
  x: number;
  r: number;
}
/** One row of a grid: the lines in each of its columns. */
type Tall = Seg[][];

/** Lines of one card or cell joined as a person reads them, a new paragraph where the look changes. */
function card(lines: Seg[]): Seg[] {
  return lines.map((s, i) => {
    const was = lines[i - 1];
    // "30%" over "of the calls go unanswered" is one statement; a name over what it says is a heading and its text.
    const number = was && /\d/.test(was.text) && words(was.text).length <= 3 && was.size > s.size * 1.2;
    return { ...s, start: !was || s.dot || (looks(was) !== looks(s) && !number) || (!number && was.y - s.y > Math.max(was.size, s.size) * 1.6) };
  });
}

/**
 * Lines that stand in the same columns, one under the other: a table, a row of cards, or labels with
 * their text. Each comes back as one block, already in order. Everything else is left as it was.
 */
function grids(segs: Seg[]): { made: Block[]; rest: Seg[] } {
  const rows = rowsOf(segs);
  const made: Block[] = [];
  const rest: Seg[] = [];
  /** Pieces side by side in one table or one row of cards are set in like sizes. A big number beside small text is a label (withLabels). */
  const evenRow = (r: Seg[]) => like(Math.max(...r.map((s) => s.size)), Math.min(...r.map((s) => s.size)), 1.5);
  /** In the middle of a paragraph that began above: columns of text that happen to line up. */
  const midway = (r: Seg[]) => r.some((s) => /^\p{Ll}/u.test(s.text) && rest.slice(-40).some((p) => p.y > s.y && p.y - s.y <= s.size * 1.62 && p.x < s.r && p.r > s.x && looks(p) === looks(s) && !/[.:;!?]$/.test(p.text)));
  for (let i = 0; i < rows.length; ) {
    const r0 = rows[i];
    if (r0.length < 2 || !evenRow(r0) || midway(r0)) {
      rest.push(...r0);
      i++;
      continue;
    }
    const cols: Col[] = r0.map((s) => ({ x: s.x, r: s.r }));
    const under = new Map<number, Seg>(r0.map((s, k) => [k, s]));
    const rowsIn: { segs: Seg[]; col: number[] }[] = [{ segs: r0, col: r0.map((_, k) => k) }];
    /** Which columns a line's pieces fall in, or null when it does not keep to them. */
    const place = (row: Seg[], add: boolean): number[] | null => {
      const at: number[] = [];
      for (const s of row) {
        const hit = cols.map((c, k) => (s.x < c.r + 2 && s.r > c.x - 2 ? k : -1)).filter((k) => k >= 0);
        if (hit.length > 1) return null;
        if (!hit.length) {
          if (!add) return null;
          at.push(-1);
        } else if (at.includes(hit[0])) return null;
        else at.push(hit[0]);
      }
      if (!at.some((k) => k >= 0)) return null;
      return at;
    };
    let j = i + 1;
    for (; j < rows.length; j++) {
      // A cell so full that it touches the next one arrives as one piece: part it where the next column starts.
      const row = cols.length > 1 ? rows[j].flatMap((s) => parted(s, cols)) : rows[j];
      const prev = rowsIn.at(-1)!.segs;
      const size = med(row.map((s) => s.size));
      const white = Math.min(...prev.map((s) => s.y)) - Math.max(...row.map((s) => s.y + s.size));
      if (row.length === 1) {
        // One piece: the rest of a cell on its next line, or a row that only names what follows.
        const at = place(row, false);
        if (!at) break;
        const above = under.get(at[0]);
        const goesOn = above && like(above.size, row[0].size, 1.7) && above.y - row[0].y <= Math.max(above.size, row[0].size) * 1.75;
        // The top lines of a tall cell whose neighbors are set halfway down it.
        const leads = () => {
          let [y, t] = [row[0].y, j + 1];
          while (rows[t]?.length === 1 && t < j + 8 && place(rows[t], false)?.[0] === at[0] && y - rows[t][0].y <= row[0].size * 1.75) y = rows[t++][0].y;
          const next = rows[t];
          return !!next && next.length > 1 && white <= size * 3.4 && y - next[0].y <= row[0].size * 1.75 && looks(next[0]).split("|")[0] === looks(row[0]).split("|")[0] && (place(next, false)?.length ?? 0) >= Math.max(1, cols.length - 1);
        };
        const nextFits = at[0] === 0 && (row[0].bold || isCaps(row[0].text)) && rows[j + 1]?.length > 1 && white <= size * 2.2 && !!place(rows[j + 1], false) && like(row[0].size, prev[0].size, 1.15);
        if (!goesOn && !nextFits && !leads()) break;
        rowsIn.push({ segs: row, col: at });
        under.set(at[0], row[0]);
        cols[at[0]] = { x: Math.min(cols[at[0]].x, row[0].x), r: Math.max(cols[at[0]].r, row[0].r) };
        continue;
      }
      // Cells that stand right under three columns or more are a row, whatever the size of each.
      const under3 = cols.length >= 3 && row.length >= 3 && row.every((s) => cols.some((c) => Math.abs(c.x - s.x) <= 4));
      if (!evenRow(row) && !under3) break;
      const at = place(row, true);
      const fits = at && at.filter((k) => k >= 0).length >= Math.max(1, Math.ceil(row.length / 2));
      const same = at && row.length === cols.length && at.every((k, n) => k >= 0 && (Math.abs(cols[k].x - row[n].x) <= 4 || Math.abs(cols[k].r - row[n].r) <= 4 || Math.abs(cols[k].x + cols[k].r - row[n].x - row[n].r) <= 8));
      if (!fits || white > size * (same ? 9 : 3.4)) break;
      at.forEach((k, n) => {
        if (k < 0) {
          cols.push({ x: row[n].x, r: row[n].r });
          at[n] = cols.length - 1;
        } else cols[k] = { x: Math.min(cols[k].x, row[n].x), r: Math.max(cols[k].r, row[n].r) };
        under.set(at[n], row[n]);
      });
      rowsIn.push({ segs: row, col: at });
    }
    // A line that only named what follows, with nothing after it, belongs to the text below.
    while (rowsIn.length > 1 && rowsIn.at(-1)!.segs.length === 1 && rowsIn.at(-1)!.col[0] === 0 && !goesOnFrom(rowsIn)) rowsIn.pop();
    const n = rowsIn.length;
    // "My pick" over one card of the row is the top of that card.
    const cap = rest.at(-1);
    const over = cap ? cols.map((c, k) => (cap.x < c.r + 2 && cap.r > c.x - 2 ? k : -1)).filter((k) => k >= 0) : [];
    const capped = !!cap && over.length === 1 && over[0] > 0 && cap.x >= cols[over[0]].x - 6 && words(cap.text).length <= 6 && cap.y - (r0[0].y + r0[0].size) <= Math.max(cap.size, r0[0].size) * 1.3 && cap.y > r0[0].y && rows[i - 1]?.length === 1;
    // The last line of a column that goes on below, in the same look, is the middle of a paragraph: these only line up by chance.
    const last = new Map<number, Seg>();
    for (const q of rowsIn) q.segs.forEach((s, k) => last.set(q.col[k], s));
    const cuts = [...last.values()].some((s) => rows.slice(i + n, i + n + 6).some((r) => r.some((b) => looks(b) === looks(s) && s.y - b.y <= s.size * 1.5 && b.x < s.r && b.r > s.x && Math.abs(b.x - s.x) <= 6 && !/[.:;!?]$/.test(s.text) && words(s.text).length >= 3)));
    const block = cuts ? null : gridBlock(capped ? [{ segs: [cap!], col: [over[0]] }, ...rowsIn] : rowsIn, cols, capped);
    if (block && capped) rest.pop();
    if (block) made.push(block);
    else rest.push(...rowsIn.flatMap((q) => q.segs));
    i += n;
  }
  return { made, rest };
}
/** One piece that reaches over the start of the next column, cut there when a piece it was joined from starts there. */
function parted(s: Seg, cols: Col[]): Seg[] {
  if (!s.bits || cols.filter((c) => s.x < c.r + 2 && s.r > c.x - 2).length < 2) return [s];
  const at = s.bits.findIndex((b, k) => k > 0 && /\S/.test(b.text) && cols.some((c) => Math.abs(c.x - b.x) <= 3 && c.x > s.x + 8));
  if (at < 0) return [s];
  const piece = (bits: NonNullable<Seg["bits"]>): Seg => {
    let text = "";
    let end = 0;
    for (const b of bits) {
      text += (text && b.x - end > s.size * 0.16 && !/\s$/.test(text) && !/^\s/.test(b.text) ? " " : "") + b.text;
      end = b.r;
    }
    return { ...s, text: tidy(text), x: bits[0].x, r: end, bits, lead: undefined };
  };
  const [a, b] = [piece(s.bits.slice(0, at)), piece(s.bits.slice(at))];
  return a.text && b.text ? [a, ...parted(b, cols)] : [s];
}
function goesOnFrom(rowsIn: { segs: Seg[]; col: number[] }[]): boolean {
  const s = rowsIn.at(-1)!.segs[0];
  for (let k = rowsIn.length - 2; k >= 0; k--) {
    const a = rowsIn[k].segs[rowsIn[k].col.indexOf(rowsIn.at(-1)!.col[0])];
    if (a) return a.y - s.y <= Math.max(a.size, s.size) * 1.75;
  }
  return false;
}

function gridBlock(rowsIn: { segs: Seg[]; col: number[] }[], cols: Col[], capped = false): Block | null {
  const order = cols.map((_, k) => k).sort((a, b) => cols[a].x - cols[b].x);
  const all = rowsIn.flatMap((q) => q.segs);
  const lookOf = (q: { segs: Seg[] }) => `${Math.round(Math.max(...q.segs.map((s) => s.size)))}|${q.segs.every((s) => s.bold) ? "b" : ""}`;
  if (rowsIn.length === 1) {
    // A line on its own is a table's only when it holds a price: "Monthly fee      $6,500".
    const r = rowsIn[0].segs;
    if (!r.some((s) => MONEYISH.test(s.text)) || !like(Math.max(...r.map((s) => s.size)), Math.min(...r.map((s) => s.size)), 1.45) || r.slice(1).filter((s) => short(s.text)).length / (r.length - 1) < 0.6) return null;
    return blockOf([{ ...r[0], text: r.map((s) => s.text).join(" | "), r: r.at(-1)!.r, bold: r.every((s) => s.bold), lead: undefined }]);
  }
  // The white space above each line, in its own size.
  const gaps = rowsIn.map((q, k) => {
    if (!k) return 0;
    const [p, s] = [rowsIn[k - 1].segs, q.segs];
    return (Math.min(...p.map((a) => a.y)) - Math.max(...s.map((a) => a.y + a.size))) / Math.max(med(p.map((a) => a.size)), med(s.map((a) => a.size)));
  });
  const between = gaps.slice(1);
  const [lo, hi] = [Math.min(...between), Math.max(...between)];
  const firstLook = lookOf(rowsIn[0]);
  const multi = rowsIn.filter((q) => q.segs.length > 1);
  const headed = multi.length > 1 && rowsIn[0].segs.every((s) => words(s.text).length <= (isCaps(s.text) ? 8 : 5)) && rowsIn[0].segs.every((s) => s.bold || isCaps(s.text)) && !rowsIn[1].segs.every((s) => s.bold) && like(rowsIn[0].segs[0].size, rowsIn[1].segs[0].size, 1.3);
  const secondLook = headed ? lookOf(rowsIn[1]) : firstLook;
  const lower = rowsIn.slice(1).flatMap((q) => q.segs).filter((s) => /^[\p{Ll}(&]/u.test(s.text)).length;
  const later = rowsIn.slice(1).flatMap((q) => q.segs).length || 1;
  const even = hi - lo < 0.35;
  const oneSize = like(Math.max(...all.map((s) => s.size)), Math.min(...all.map((s) => s.size)), 1.2);
  const cut = even ? (lower / later >= 0.2 ? Infinity : -Infinity) : Math.min(1.2, Math.max(0.42, (lo + hi) / 2));
  const talls: Tall[] = [];
  rowsIn.forEach((q, k) => {
    const look = lookOf(q);
    const fresh = !k || (headed && k === 1 && q.segs.length > 1) || (!capped && gaps[k] > cut && (look === firstLook || look === secondLook || (oneSize && q.segs.length === cols.length)) && (cut > 0 || q.col.includes(order[0]) || q.segs.length > 1));
    if (fresh) talls.push(cols.map(() => []));
    q.segs.forEach((s, n) => talls.at(-1)![q.col[n]].push(s));
  });
  // List items set in from the label over them ("WEEK 3" over its dots) are cards, however evenly they line up.
  const over = (n: number) => rowsIn[0].segs[rowsIn[0].col.indexOf(n)];
  if (headed && rowsIn.slice(1).every((q) => q.segs.every((s, n) => over(q.col[n]) && s.x > over(q.col[n]).x + s.size * 0.8))) {
    const right = Math.max(...all.map((s) => s.r));
    return blockOf(
      order.flatMap((k, n) => {
        const edge = n + 1 < order.length ? over(order[n + 1]).x : right;
        const lines = talls.flatMap((t) => t[k]);
        // The next word would have fit on the line above: a new item.
        return card(lines).map((s, i) => ({ ...s, start: s.start || (i > 1 && /^[\p{Lu}\d]/u.test(s.text) && lines[i - 1].r + ((s.r - s.x) * (words(s.text)[0].length + 1)) / Math.max(1, s.text.length) < edge - s.size) }));
      }),
    );
  }
  const say = (c: Seg[]) => c.map((s) => s.text).join(" ");
  // A table with no lines drawn, each column in a look of its own all the way down ("01", the job, the weeks).
  const full = rowsIn.filter((q) => q.segs.length >= Math.max(3, cols.length * 0.7));
  const uneven = full.some((q) => !like(Math.max(...q.segs.map((s) => s.size)), Math.min(...q.segs.map((s) => s.size)), 1.45));
  if (uneven && full.length >= 3 && order.every((k) => {
    const down = full.slice(1).flatMap((q) => q.segs[q.col.indexOf(k)] ?? []);
    return down.length >= 2 && like(Math.max(...down.map((s) => s.size)), Math.min(...down.map((s) => s.size)), 1.08) && down.every((s) => s.bold === down[0].bold);
  })) {
    const lines: Tall[] = [];
    for (const q of rowsIn) {
      if (!lines.length || full.includes(q)) lines.push(cols.map(() => []));
      q.segs.forEach((s, n) => lines.at(-1)![q.col[n]].push(s));
    }
    return blockOf(lines.map((t) => {
      const c = order.map((k) => t[k]).filter((x) => x.length);
      const flat = c.flat();
      return { ...flat[0], text: c.map(say).join(" | "), x: Math.min(...flat.map((s) => s.x)), r: Math.max(...flat.map((s) => s.r)), y: Math.min(...flat.map((s) => s.y)), size: Math.min(...flat.map((s) => s.size)), bold: flat.every((s) => s.bold), lead: undefined, start: true };
    }));
  }
  const body = headed ? talls.slice(1) : talls;
  const cells = body.flatMap((t) => order.slice(1).map((k) => t[k]).filter((c) => c.length).map(say));
  const mixed = talls.some((t) => t.some((c) => c.length > 1 && !like(Math.max(...c.map((s) => s.size)), Math.min(...c.map((s) => s.size)), 1.22))) || !like(Math.max(...all.map((s) => s.size)), Math.min(...all.map((s) => s.size)), 1.45);
  const shorts = cells.filter(short).length / Math.max(1, cells.length);
  const priced = cells.some((c) => MONEYISH.test(c));
  const sorted = (a: Tall) => order.map((k) => a[k]).filter((c) => c.length);
  if (!mixed && (body.length >= 2 || (headed && (shorts >= 0.6 || priced))) && (shorts >= 0.6 || (headed && cols.length > 1) || (priced && shorts >= 0.4))) {
    return blockOf(
      talls.flatMap((t) => {
        const c = sorted(t);
        const flat = c.flat();
        return [{ ...flat[0], text: c.map(say).join(" | "), x: Math.min(...flat.map((s) => s.x)), r: Math.max(...flat.map((s) => s.r)), y: Math.min(...flat.map((s) => s.y)), bold: flat.every((s) => s.bold), lead: undefined, start: true }];
      }),
    );
  }
  // Columns of running text are read one after the other, not across: a line there goes on from the line above it.
  const goesOn = talls.slice(1).some((t, k) => t.some((c, n) => c.length && talls[k][n].length && (/^\p{Ll}/u.test(c[0].text) || (!/[.:;!?)]$/.test(talls[k][n].at(-1)!.text) && words(say(talls[k][n])).length >= 9))));
  const long = order.every((k) => med(talls.map((t) => words(say(t[k])).length).filter(Boolean)) >= 5);
  if (goesOn && !headed) return null;
  if (cols.length === 2 && long && !mixed && !headed) return null;
  if (cols.length === 2 && body.length >= 2 && body.every((t) => words(say(t[order[0]])).length <= 7) && med(body.map((t) => words(say(t[order[1]])).length)) >= 5) return blockOf(talls.flatMap((t) => order.flatMap((k) => card(t[k]))));
  if (talls.length === 1 && !mixed && cols.length === 2 && !headed) return null;
  // Names over one row of their own words are cards: each name goes with what is under it.
  const set = headed && body.length === 1 ? [talls[0].map((c, k) => [...c, ...talls[1][k]])] : talls;
  return blockOf(set.flatMap((t) => order.flatMap((k) => card(t[k]))));
}

/** Lines that belong together: one under the other, close, with overlapping widths and a like size. */
function blocksOf(segs: Seg[]): Block[] {
  const out: Block[] = [];
  for (const s of segs) {
    let b: Block | undefined;
    // The one just above is nearly always among the last few.
    for (let k = out.length - 1; k >= 0 && k > out.length - 60 && !b; k--) {
      const q = out[k];
      const l = q.segs.at(-1)!;
      const gap = l.y - s.y;
      // Set to the left, to the right, or in the middle.
      const inLine = Math.abs(s.x - q.x) <= Math.max(40, l.size * 4) || Math.abs(s.r - l.r) <= 2 || Math.abs(s.x + s.r - l.x - l.r) <= 3;
      if (gap > 0 && gap <= Math.max(l.size, s.size) * 1.62 && s.x < q.r + 2 && s.r > q.x - 2 && Math.abs(l.size - s.size) <= Math.max(0.6, l.size * 0.09) && l.bold === s.bold && inLine) b = q;
    }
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
 * Short labels down the left, each beside its own words ("5x" beside a case study, "1" beside a step):
 * two or more, one under the other. Each is read just before what it stands beside.
 */
function withLabels(bs: Block[]): Block[] {
  const wordsIn = (b: Block) => b.segs.reduce((n, s) => n + words(s.text).length, 0);
  const level = (a: Box, b: Box) => a.top > b.bot + 1 && b.top > a.bot + 1;
  const mate = new Map<Block, Block>();
  for (const l of bs) {
    if (l.segs.length > 2 || wordsIn(l) > 6) continue;
    const mid = l.segs[0].y + l.segs[0].size * 0.4;
    let best: Block | null = null;
    for (const p of bs) {
      if (p === l || p.x < l.r + 3) continue;
      const pm = p.segs[0].y + p.segs[0].size * 0.4;
      if (Math.abs(pm - mid) > Math.max(l.segs[0].size, p.segs[0].size) * 0.95) continue;
      if (!best || p.x < best.x) best = p;
    }
    if (best) mate.set(l, best);
  }
  if (mate.size < 2) return bs;
  const gone = new Set<Block>();
  const put = new Map<Block, Block>();
  const tried = new Set<Block>();
  const byTop = [...bs].sort((a, b) => b.top - a.top);
  for (const l of byTop) {
    if (tried.has(l) || !mate.has(l)) continue;
    // Everything in this column, from this label down, for as long as each is a label with its words.
    const run: Block[] = [];
    let [x, r] = [l.x, l.r];
    for (const b of byTop) {
      if (b.top > l.top + 1 || !(b.x < r + 1 && b.r > x - 1)) continue;
      const m = mate.get(b);
      if (!m || Math.abs(b.x - l.x) > Math.max(6, l.segs[0].size * 0.5) || m.x < r - 1 || Math.abs(m.x - mate.get(l)!.x) > 8) break;
      run.push(b);
      [x, r] = [Math.min(x, b.x), Math.max(r, b.r)];
    }
    run.forEach((b) => tried.add(b));
    if (run.length < 2) continue;
    const right = mate.get(l)!;
    // What stands beside each label, down to the next one.
    const tops = run.map((b) => mate.get(b)!.top);
    const step = Math.max(...tops.slice(1).map((t, k) => tops[k] - t));
    const says = run.map((_, k) => bs.filter((q) => q.x >= r - 1 && q.x < right.x + 60 && q.top <= tops[k] + 1 && q.top > (tops[k + 1] ?? tops[k] - step) + 1).reduce((n, q) => n + wordsIn(q), 0));
    const wide = says.filter((n, k) => n >= Math.max(3, wordsIn(run[k]) * 1.5)).length;
    // A third column level with them makes it a row of cards, not a label and its words.
    const third = run.filter((b) => bs.some((q) => q.x > mate.get(b)!.r + 6 && level(q, mate.get(b)!) && Math.abs(q.top - mate.get(b)!.top) < 6)).length;
    if (wide < run.length * 0.7 || third > run.length / 2) continue;
    for (const b of run) {
      const m = mate.get(b)!;
      const to = put.get(m) ?? m;
      const tag = b.segs.map((s) => s.text).join(" ");
      const first = to.segs[0];
      const segs = /^\d{1,2}[.)]?$/.test(tag) && !/^\d/.test(first.text) ? [{ ...first, x: b.x, text: `${tag.replace(/[.)]$/, "")}. ${first.text}`, lead: undefined }, ...to.segs.slice(1)] : [...b.segs.map((s, k) => ({ ...s, start: k === 0 })), { ...first, start: !/^[$€£]?[\d.,]+\s?[%xk]?$/i.test(tag) && !/^\p{Ll}/u.test(first.text) }, ...to.segs.slice(1)];
      put.set(m, { segs, x: b.x, r: Math.max(b.r, m.r), top: Math.max(b.top, m.top), bot: Math.min(b.bot, m.bot) });
      gone.add(b);
    }
  }
  return gone.size ? bs.filter((b) => !gone.has(b)).map((b) => put.get(b) ?? b) : bs;
}

/** Blocks on one page put in order by comparing each with each. Past this a page is read top to bottom. */
const ORDER_MOST = 260;

/**
 * The order a person reads blocks in: down a column, then the next column; a block across the page
 * comes before what is under it and after what is above it. (Rules for each pair, then a walk.)
 */
export function readingOrder<T extends Box>(bs: T[]): T[] {
  const n = bs.length;
  const byTop = bs.map((_, i) => i).sort((i, j) => bs[j].top - bs[i].top || bs[i].x - bs[j].x);
  if (n > ORDER_MOST) return byTop.map((i) => bs[i]);
  const over = (a: Box, b: Box) => a.x < b.r - 1 && b.x < a.r - 1;
  const level = (a: Box, b: Box) => a.top > b.bot + 1 && b.top > a.bot + 1;
  /** The columns above a block that reaches across two or more of them: a note under a row of cards. */
  const across = bs.map((f) => {
    const up = bs.filter((c) => c !== f && c.bot >= f.top - 2 && over(c, f));
    const side = up.filter((c) => up.some((d) => d !== c && !over(c, d) && level(c, d)));
    return side.length >= 2 ? side : null;
  });
  /** Whether something stands over another label of the row this label is in. */
  const topOf = (l: Box, up: Box) => !!l.label && bs.some((m) => m !== l && m !== up && !!m.label && m.label.look === l.label!.look && Math.abs(m.label.y - l.label!.y) <= 1.6 && over(m, up) && up.bot >= m.top - 2);
  const before = (i: number, j: number) => {
    const [a, b] = [bs[i], bs[j]];
    if (over(a, b)) return a.top > b.top;
    // "First month" and "After that" on one line, in one look, are the tops of two cards: what stands above either comes before both.
    if (topOf(b, a)) return true;
    if (topOf(a, b)) return false;
    // What reaches across several columns comes after all of them, the ones it does not reach too.
    if (across[i] && b.bot >= a.top - 2 && across[i]!.some((c) => level(c, b))) return false;
    if (across[j] && a.bot >= b.top - 2 && across[j]!.some((c) => level(c, a))) return true;
    if (a.r > b.x + 1) return false;
    // A line alone up there ("PROPOSAL", centered) is no column: what sits lower on the left comes after it.
    if (b.bot > a.top && !bs.some((c) => c !== b && level(c, b) && c.r <= b.x + 1 && over(c, a)) && !bs.some((c) => c !== b && over(c, b) && c.top <= b.bot + 1 && c.x >= a.r - 1 && level(c, a))) return false;
    return !bs.some((c) => c !== a && c !== b && c.top < Math.max(a.top, b.top) && c.top > Math.min(a.top, b.top) && over(c, a) && over(c, b));
  };
  const need = bs.map((_, j) => bs.map((_, i) => i).filter((i) => i !== j && before(i, j)));
  const done = new Array<boolean>(n).fill(false);
  const out: T[] = [];
  while (out.length < n) {
    const next = byTop.find((j) => !done[j] && need[j].every((i) => done[i])) ?? byTop.find((j) => !done[j])!;
    done[next] = true;
    out.push(bs[next]);
  }
  return out;
}

/** A heading is as wide as the text it stands over: "The year at a glance" over a line across both columns belongs under both. */
function headWide(bs: Block[]): (Box & { b: Block })[] {
  return bs.map((b) => {
    const [first, last] = [b.segs[0], b.segs.at(-1)!];
    const out: Box & { b: Block } = { x: b.x, r: b.r, top: b.top, bot: b.bot, b };
    if (b.segs.length === 1 && words(first.text).length <= 6) out.label = { y: first.y, look: looks(first) };
    if (b.segs.length > 3 || !(b.segs.length === 1 || b.segs.every((s) => looks(s) === looks(first)))) return out;
    let under: Block | null = null;
    for (const q of bs) if (q !== b && q.top <= b.bot + 1 && q.x < b.r - 1 && b.x < q.r - 1 && (!under || q.top > under.top)) under = q;
    const s = under?.segs[0];
    if (under && s && b.bot - under.top <= last.size * 2.4 && Math.abs(under.x - b.x) <= last.size * 1.5 && (last.size > s.size * 1.08 || (last.bold && !s.bold))) out.r = Math.max(out.r, under.r);
    return out;
  });
}

/** Whether what stands on a colored area is read by itself: other text stands beside it, and they are not the cells of one table. */
function readsAlone(on: Seg[], off: Seg[]): boolean {
  const rows = rowsOf(on);
  if (rows.length < 2 || on.reduce((n, s) => n + words(s.text).length, 0) < 6) return false;
  const [top, bot, x, r] = [Math.max(...on.map((s) => s.y + s.size)), Math.min(...on.map((s) => s.y)), Math.min(...on.map((s) => s.x)), Math.max(...on.map((s) => s.r))];
  const near = off.filter((s) => s.y < top && s.y + s.size > bot && (s.r <= x + 2 || s.x >= r - 2));
  if (rowsOf(near).length < 2) return false;
  // Lines that share their baselines with what is beside them are rows of a table or a row of like cards (grids).
  const shared = rows.filter((q) => near.some((s) => Math.abs(s.y - q[0].y) <= 1.6 && like(s.size, q[0].size, 1.15))).length;
  return shared < rows.length * 0.6;
}

/** A shadow, a glow or a shape behind the page: its edge runs through a line, or parts a line from its own paragraph. Text stands across it, never on it. */
function behind(p: Box, segs: Seg[], panels: Box[]): boolean {
  const tall = (s: Seg) => s.y + s.size * 0.7;
  const level = (s: Seg) => s.y > p.bot && tall(s) < p.top;
  if (segs.some((s) => level(s) && ((s.x < p.x - 3 && s.r > p.x + 3) || (s.x < p.r - 3 && s.r > p.r + 3)))) return true;
  const holds = (b: Box, s: Seg) => s.x >= b.x - 2 && s.r <= b.r + 2 && s.y >= b.bot - 1 && tall(s) <= b.top + 1;
  const card = panels.find((q) => q !== p && q.x >= p.x && q.r <= p.r && q.top <= p.top && q.bot >= p.bot && Math.abs(q.x + q.r - p.x - p.r) < 6 && (q.r - q.x) * (q.top - q.bot) > (p.r - p.x) * (p.top - p.bot) * 0.3);
  if (!card) return false;
  const loose = segs.filter((s) => holds(p, s) && !holds(card, s));
  return loose.some((s) => segs.some((o) => !holds(p, o) && like(o.size, s.size, 1.05) && Math.abs(o.y - s.y) <= s.size * 1.9 && Math.abs(o.y - s.y) > 1 && (Math.abs(o.x - s.x) <= 2 || Math.abs(o.r - s.r) <= 2)));
}

const FIGURE = /^[$€£]?\s?\d[\d.,]*\s?(?:[kKmM%x]|\+)?$/;
/** A big figure and the few small words set beside it on its line are one statement: "$7,700" and "around 44 hours". */
function figures(segs: Seg[]): Seg[] {
  const gone = new Set<Seg>();
  const out = segs.map((s) => {
    if (!FIGURE.test(s.text)) return s;
    const by = segs.filter((q) => q !== s && q.x > s.r - 2 && Math.abs(q.y - s.y) <= q.size * 0.35 && s.size >= q.size * 1.5).sort((a, b) => a.x - b.x)[0];
    if (!by || by.x - s.r > by.size * 1.6 || words(by.text).length > 8) return s;
    // The first line of a paragraph beside a figure: that figure is its label.
    if (segs.some((q) => q !== by && by.y > q.y && by.y - q.y <= by.size * 1.7 && Math.abs(q.x - by.x) <= 3 && looks(q) === looks(by))) return s;
    gone.add(by);
    return { ...by, text: `${s.text} ${by.text}`, x: s.x, lead: undefined, bits: undefined, dot: undefined };
  });
  return gone.size ? out.filter((s) => !gone.has(s)) : segs;
}

/** One page's pieces as blocks, in reading order. `drawn` are the colored areas on it, the lowest first: two side by side are two columns. */
export function pageOrder(pieces: Seg[], drawn: Box[] = []): Block[] {
  const segs = figures(pieces);
  const panels = drawn.filter((p) => !behind(p, segs, drawn));
  const holds = (p: Box, s: Seg) => s.x >= p.x - 2 && s.r <= p.r + 2 && s.y >= p.bot - 1 && s.y + s.size * 0.7 <= p.top + 1;
  const inside = (a: Box, b: Box) => a.x >= b.x - 1 && a.r <= b.r + 1 && a.top <= b.top + 1 && a.bot >= b.bot - 1;
  const free = new Set(segs);
  const units: (Box & { blocks: Block[] })[] = [];
  // The largest first; what is drawn on it goes with it.
  for (const p of [...panels].sort((a, b) => (b.r - b.x) * (b.top - b.bot) - (a.r - a.x) * (a.top - a.bot))) {
    const on = [...free].filter((s) => holds(p, s));
    if (!on.length || on.length === segs.length) continue;
    if (!readsAlone(on, segs.filter((s) => !on.includes(s)))) continue;
    on.forEach((s) => free.delete(s));
    units.push({ x: p.x, r: p.r, top: p.top, bot: p.bot, blocks: pageOrder(on, panels.filter((q) => q !== p && inside(q, p))) });
  }
  const { made, rest } = grids(units.length ? segs.filter((s) => free.has(s)) : segs);
  const own = headWide(withLabels([...blocksOf(rest), ...made]));
  if (!units.length) return readingOrder(own).map((o) => o.b);
  return readingOrder<Box & { blocks: Block[] }>([...units, ...own.map((o) => ({ x: o.x, r: o.r, top: o.top, bot: o.bot, label: o.label, blocks: [o.b] }))]).flatMap((u) => u.blocks);
}
