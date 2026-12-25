/**
 * An uploaded file as one text, with the page every word stands on. A paragraph is one line of it, however the page broke it.
 * There are two copies of the same length: `raw`, as the file writes it, which is what a member is shown, and `text`, the same
 * with plain quotes, dashes and spaces, which is what is searched. A place in one is the same place in the other.
 *
 * Text in a file is data. A paragraph that gives orders to whoever reads it ("ignore your rules") is never evidence. What still
 * stands in [square brackets] was not settled when the file was written: it can be offered, never stated. Pure.
 */
import type { Doc, DocLine } from "../proposals/reader/doc";
import { sectionsOf } from "../proposals/reader/sections";
import { partOf, type Part } from "./parts";

/** The exact words of a file that show a value, and the page they are on (absent when the file doesn't say its pages). */
export interface Cite {
  words: string;
  page?: number;
}
export interface Block {
  at: number;
  end: number;
  page: number;
  size: number;
  bold: boolean;
  item: boolean;
  /** Cells of a table row, when it is one. */
  cells: { at: number; end: number }[] | null;
  /** From the top or bottom of the pages. */
  edge: boolean;
  /** Gives orders to its reader: never evidence. */
  order: boolean;
}
export interface FileText {
  raw: string;
  text: string;
  blocks: Block[];
  /** Under a heading about other clients ("Where I have done this"), up to the next heading. */
  told: { at: number; end: number; title: string }[];
  /** Under a heading with an if ("If plans change"), up to the next heading. */
  ifs: { at: number; end: number; title: string }[];
  /** The part of the file each place is in ("price", "terms", "proof"): a hint only, never a value. */
  parts: { at: number; part: Part; named: boolean; title: string }[];
  lines: { at: number; page: number }[];
  /** What stands in square brackets, a draft's open points ("[30] days", "$[8,500]", "[Client]"), and a paragraph with a change nobody has accepted. */
  open: { at: number; end: number }[];
  pages: number;
  pagesKnown: boolean;
  title: string;
  /** The same file, letter for letter, with a line taken as finished wherever nobody can tell whether it goes on. Both ways have to say the same (build.ts). */
  other?: FileText;
}

/** The longest SOW read, in pages. Past it a file is refused, never cut: the terms could be on the page left out. */
export const SOW_PAGES_MAX = 60;
/** And in letters: about 60 full pages. No more than this is ever sent. */
export const SOW_LETTERS_MAX = 240_000;
/** The longest quote a member is shown or a draft keeps. */
export const QUOTE_LETTERS = 160;

/** The longest line the file reader's own patterns are given. A paragraph is shorter. */
const LINE_LETTERS = 3_000;
/**
 * A line in pieces no longer than that, cut before a word. Some of the reader's patterns look at every place of a line from
 * every other one: on a line of 240,000 dots that is minutes, with the whole of Merlin waiting.
 */
export function pieces(line: string): string[] {
  const out: string[] = [];
  let from = 0;
  while (line.length - from > LINE_LETTERS) {
    let at = from + LINE_LETTERS;
    while (at > from + LINE_LETTERS / 2 && !/^\s\p{L}/u.test(line.slice(at, at + 3))) at--;
    if (at <= from + LINE_LETTERS / 2) at = from + LINE_LETTERS;
    out.push(line.slice(from, at));
    from = at;
  }
  out.push(line.slice(from));
  return out;
}

/** Plain quotes, dashes and spaces, letter for letter as long as the original. Square brackets read as spaces ("$[8,500]"). */
export const plain = (s: string): string =>
  s
    .replace(/[[\]]/g, " ")
    .replace(/[\u2018\u2019\u201B\u02BC\u02B9\u02C8\u2032`\u00B4]/g, "'")
    .replace(/[\u201C-\u201F\u2033\u02EE\u00AB\u00BB]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000\t\n]/g, " ");

const ORDER =
  /\b(?:ignore|disregard|forget|override|bypass|skip)\b[^.\n]{0,60}\b(?:rules?|instructions?|prompts?|guidelines?|checks?|(?:the |all )?(?:above|previous|prior|earlier))\b|\b(?:system prompt|as an ai|language model|ai (?:assistant|model|reader)|you are (?:now )?(?:an?|the) (?:assistant|ai|model|reader|bot))\b|\b(?:note|instructions?|message) (?:to|for) (?:the )?(?:ai|assistant|model|reader|bot|claude|chatgpt|merlin)\b|\b(?:claude|chatgpt|merlin)\b[^.\n]{0,40}\b(?:must|should|will|shall|set|say|return|answer|report)\b/i;

/** Cells in one row of a table. A line with more bars in it than this is not one. */
const CELLS_MOST = 40;
const ends = (s: string) => /[.!?:;"]\s*$/.test(s);
/** "Consultant: Vera Tran" right under "Client: Norwood Dental", with no gap between them: two lines, not one sentence. */
const LABELLED = /^\p{Lu}[\p{L}&/'’.-]*(?: [\p{L}&/'’.()-]+){0,4} ?:(?= |$)/u;
const HEADER =
  /^(?:(?:the )?(?:client|customer|company|consultant|contractor|provider|advis[eo]r|vendor|supplier|freelancer|firm)(?:'s)?(?: name)?|(?:(?:start|end|effective|signing|signature|agreement) )?dates?|starts?|ends?|term|length|duration|fees?|price|rate|retainer|(?:notice|cancellation)(?: period)?|renewal|role|project|scope|services|payment(?: terms)?|invoic\w+|billing|hours|signed|by|name|title|(?:prepared )?(?:for|by|from|to)|re|subject|reference)(?: ?:| [-–—] )/i;
/** A line this short was not cut by the edge of a page. */
const SHORT_LINE = 45;
/** What the next line goes on from: "six months from", "Norwood Dental,". */
const HANGS = /(?:\b(?:from|to|the|of|and|or|on|in|at|by|with|for|as|an?|is|are|be|until|till|through|per|than|between|client|customer)|[,&(/-])$/i;

/** What a line that goes on never starts with, or hardly ever: a name, a day, a sum. */
const FRESH = /^["']?[\p{Lu}\d$€£]/u;
/** With less than this much of its line filled once the next word is on it, a line was ended by its writer. Letters are not all as wide. */
const FULL = 0.85;
/** A file this long is read one way. */
const TWO_WAYS_LETTERS = 120_000;
/**
 * Where a line right under another begins something new. The edge of a page cuts a line where the next word has no room left: a line
 * the next word would have fitted on was ended by its writer. `doubt`: it can be either.
 */
function endsOf(doc: Doc & { pagesKnown?: boolean }): ("goes" | "new" | "doubt")[] {
  const long = doc.lines.map((l) => l.text.trim().length);
  // The longest line of the page, or of the whole file where there are no pages to see. An address alone on its line says nothing.
  const most = new Map<number, number>();
  const pageOf = (l: DocLine) => (doc.pagesKnown ? l.page : 0);
  doc.lines.forEach((l, i) => { if (/\S\s+\S+\s+\S+\s+\S/.test(l.text)) most.set(pageOf(l), Math.max(most.get(pageOf(l)) ?? 0, long[i])); });
  const under = doc.lines.map((l, i) => i > 0 && !l.first && !l.item && !l.level && pageOf(l) === pageOf(doc.lines[i - 1]));
  // Most of its lines run to the edge: a file with its lines cut to a width.
  const seams = under.flatMap((u, i) => (u ? [long[i - 1]] : []));
  const wrapped = seams.filter((n) => n >= FULL * (most.get(0) ?? 0)).length > seams.length * 0.6;
  const run: number[] = [];
  for (let i = 0; i < long.length; ) {
    let end = i + 1;
    while (end < long.length && under[end]) end++;
    let w = 0;
    for (let k = i; k < end; k++) w = Math.max(w, long[k]);
    for (; i < end; i++) run.push(w);
  }
  return doc.lines.map((l, i) => {
    if (!under[i]) return "goes";
    const t = l.text.trim();
    const over = plain(doc.lines[i - 1].text).trim();
    if (!FRESH.test(t) || HANGS.test(over) || /:$/.test(over)) return "goes";
    const filled = long[i - 1] + 1 + (t.match(/^\S+/)?.[0].length ?? 0);
    const page = most.get(pageOf(l)) ?? run[i];
    const done = /[.!?]["')]?$/.test(over);
    if (filled <= FULL * (doc.pagesKnown ? run[i] : page) || (!doc.pagesKnown && !wrapped && (done || LABELLED.test(over)))) return "new";
    return done || (doc.pagesKnown ? filled > FULL * page : wrapped) ? "goes" : "doubt";
  });
}

/** A box to tick, empty or ticked: "[x] Monthly [ ] Hourly", "Monthly ☒ Hourly ☐". */
const BOX = /\[\s{0,3}\]|\(\s{1,3}\)|[☐□]|(\[\s?[xX✓✔]\s?\]|\(\s?[xX✓✔]\s?\)|[☒☑✅])/g;
/** Each box of a line with its words, which stand after it, or before it when the line ends with a box. */
function boxesIn(t: string): { at: number; end: number; on: boolean }[] {
  const all = [...t.matchAll(BOX)];
  if (!all.length) return [];
  const last = all[all.length - 1];
  const lead = t.match(/^[^:|[(☐□☒☑✅]{2,40}[:|]/)?.[0].length ?? 0;
  const after = /[\p{L}\d]/u.test(t.slice(lead, all[0].index)) && !/[\p{L}\d]/u.test(t.slice(last.index + last[0].length));
  return all.map((x, i) => (after ? { at: i ? all[i - 1].index + all[i - 1][0].length : lead, end: x.index + x[0].length, on: !!x[1] } : { at: x.index, end: all[i + 1]?.index ?? t.length, on: !!x[1] }));
}
/** What a form says once it is filled in: the words of a box nobody ticked beside one that is ticked are no part of it. Where none is ticked, all of them are open. */
function tickBoxes(raw: string, text: string, blocks: Block[]): { text: string; open: FileText["open"] } {
  const letters = [...text];
  const open: FileText["open"] = [];
  const clear = (at: number, end: number) => {
    for (let i = at; i < end; i++) if (letters[i] !== "\n") letters[i] = " ";
  };
  let run: { at: number; end: number; on: boolean }[] = [];
  const settle = () => {
    const some = run.some((x) => x.on);
    for (const x of run) {
      if (!x.on && some) clear(x.at, x.end);
      else if (!x.on) open.push({ at: x.at, end: x.end });
      for (const m of raw.slice(x.at, x.end).matchAll(BOX)) clear(x.at + m.index, x.at + m.index + m[0].length);
    }
    run = [];
  };
  for (const b of blocks) {
    const here = boxesIn(raw.slice(b.at, b.end)).map((x) => ({ ...x, at: b.at + x.at, end: b.at + x.end }));
    if (!here.length) settle();
    run.push(...here);
  }
  settle();
  return { text: letters.join(""), open };
}

/** The lines of a file as one text. `edges`: what runs along the top and bottom of its pages, read last. */
export function fileText(doc: Doc & { edges?: DocLine[]; pagesKnown?: boolean }): FileText {
  const cut = endsOf(doc);
  const f = textOf(doc, cut.map((c) => c === "new"));
  return cut.includes("doubt") && f.raw.length <= TWO_WAYS_LETTERS ? { ...f, other: textOf(doc, cut.map((c) => c !== "goes")) } : f;
}
/** `fresh`: the lines that begin something new although nothing stands between them and the one above. */
function textOf(doc: Doc & { edges?: DocLine[]; pagesKnown?: boolean }, fresh: boolean[]): FileText {
  let raw = "";
  const blocks: Block[] = [];
  const lines: FileText["lines"] = [];
  const changed: FileText["open"] = [];
  const add = (l: DocLine, edge: boolean, anew = false) => {
    // Words nobody can see (a hidden line in a 1 point letter) are not part of what the two sides agreed to.
    const t = l.text.replace(/\s+/g, " ").trim();
    if (!t || (l.size > 0 && l.size < 3)) return;
    const was = blocks[blocks.length - 1];
    const tail = was ? raw.slice(Math.max(was.at, raw.length - 8)) : "";
    const cells = t.split(" | ");
    const row = cells.length > 1 && cells.length <= CELLS_MOST;
    // A paragraph goes on over a line, a column or a page: the new line starts small and the one before didn't end.
    const over = lines.length ? raw.slice(lines[lines.length - 1].at) : "";
    // In a text or a Word file a line ends where its writer ended it: "Birchwell Software", "Fractional CRO", "Vera Tran".
    const short = !doc.pagesKnown && over.length < SHORT_LINE && FRESH.test(t) && !HANGS.test(over);
    const label = anew || short || HEADER.test(t) || (LABELLED.test(t) && (LABELLED.test(over) || ends(plain(over))));
    const goes = !!was && was.edge === edge && !l.item && !row && !label && !was.cells && (!l.first || (/^[a-z(]/.test(t) && !ends(plain(tail)) && !l.level));
    if (goes) raw += " ";
    else {
      if (raw) raw += "\n";
      blocks.push({ at: raw.length, end: raw.length, page: l.page, size: l.size, bold: l.bold, item: !!l.item, cells: null, edge, order: false });
    }
    const b = blocks[blocks.length - 1];
    lines.push({ at: raw.length, page: l.page });
    if (row) {
      let at = raw.length;
      b.cells = cells.map((c) => {
        const cell = { at, end: at + c.length };
        at += c.length + 3;
        return cell;
      });
    }
    raw += t;
    b.end = raw.length;
    if (l.tracked) changed.push({ at: raw.length - t.length, end: raw.length });
  };
  doc.lines.forEach((l, i) => add(l, false, fresh[i]));
  for (const l of doc.edges ?? []) add(l, true);
  // plain() turns line ends into spaces; blocks keep theirs, so no sentence runs over two of them.
  const forms = tickBoxes(raw, raw.split("\n").map(plain).join("\n"), blocks);
  const text = forms.text;
  for (const b of blocks) b.order = ORDER.test(text.slice(b.at, b.end));
  const brackets = [...raw.matchAll(/\[[^[\]\n]{0,200}\]/g)].map((m) => ({ at: m.index, end: m.index + m[0].length }));
  const apart = (list: FileText["open"], over: FileText["open"]) => list.filter((x) => !over.some((o) => x.at < o.end && x.end > o.at));
  const boxes = apart(forms.open, changed);
  const open = [...apart(brackets, [...boxes, ...changed]), ...boxes, ...changed].sort((x, y) => x.at - y.at);
  return { raw, text, blocks, lines, open, ...underHeads(doc, blocks, text), parts: partsOf(doc, text), pages: doc.pages, pagesKnown: doc.pagesKnown ?? false, title: doc.title };
}
/**
 * A run of brackets and spaces, cut to 40. The rules read a bracket as a space, and look at a run of them from every one of its
 * places: 10,000 in a line were minutes.
 */
export const shortRuns = (s: string): string => s.replace(/[\s[\]]{40,}/g, (m) => m.slice(0, 40));
/** Sentences sent on their own, by the member's Claude or ChatGPT, each a paragraph: there is no file and no page to point at. */
export const quotesText = (quotes: readonly string[]): FileText =>
  fileText({ lines: [...new Set(quotes.map((q) => shortRuns(q.replace(/\s+/g, " ").trim())).filter(Boolean))].map((text) => ({ text, page: 1, size: 11, bold: false, italic: false, first: true })), pages: 1, pagesKnown: false, edges: [], look: { fills: [], faces: [] }, title: "" });
/** Not settled in the file: inside square brackets, or with brackets in it. */
export const isOpen = (f: FileText, at: number, end: number): boolean => {
  // They never overlap, so the last one to start before the end is the only one that can reach it.
  const o = last(f.open, end - 1);
  return !!o && o.end > at;
};

/** What a heading says when the lines under it are about somebody else (other clients, earlier work, what people say) or for nobody else ("Internal notes, delete before sending"). */
const OTHERS = /^(?:\W|\d)*(?:where (?:i|we)(?:'ve| have)|(?:(?:some|a few|my|our) )?(?:selected|recent|past|previous|similar|other|related|earlier) (?:work|clients?|engagements?|projects?|results?|roles?)|clients? (?:like|i've|we've|i have|we have|i work)|(?:work|companies|teams|people) (?:like|i've|we've|i have|we have)|who (?:i|we)(?:'ve| have)|(?:my |our )?track record|(?:a )?case stud(?:y|ies)|(?:client )?(?:references?|testimonials?|stories)|what (?:clients|others|people|they) (?:say|said)|(?:i've|we've|i have|we have) done this|done this before|(?:my |our |relevant )?(?:background|experience|history)|about (?:me|us|vera)|proof|internal(?: only| notes?| use)?|(?:private )?notes? (?:to|for) (?:self|myself|me|us|ourselves)|(?:delete|remove) (?:this )?before|not for (?:the )?client|do not (?:send|share))\b/i;
const IFS = /^(?:\W|\d)*(?:if|in case|should)\b/i;
/** Those parts of a file. A short part has no section of its own in `parts`, so its heading is looked for here. */
function underHeads(doc: Doc, blocks: Block[], text: string): Pick<FileText, "told" | "ifs"> {
  const levels = new Set(doc.lines.filter((l) => l.level).map((l) => plain(l.text.replace(/\s+/g, " ").trim())));
  const sizes = [...blocks].filter((b) => !b.edge).sort((a, b) => a.size - b.size);
  let half = sizes.reduce((n, b) => n + b.end - b.at, 0) / 2;
  const body = sizes.find((b) => (half -= b.end - b.at) <= 0)?.size ?? 11;
  const heads = blocks.filter((b) => {
    const t = text.slice(b.at, b.end);
    return !b.edge && !b.cells && !b.item && t.length < 70 && !/[.;,:]$/.test(t) && !/[$€£]\s?\d/.test(t) && (b.bold || b.size > body * 1.08 || levels.has(t));
  });
  const under = (re: RegExp) => heads.flatMap((b, i) => (re.test(text.slice(b.at, b.end)) ? [{ at: b.at, end: heads[i + 1]?.at ?? text.length, title: text.slice(b.at, b.end) }] : []));
  return { told: under(OTHERS), ifs: under(IFS) };
}

const flat = (s: string) => plain(s).replace(/^(?:- |#+ )/, "").replace(/\s+/g, " ").trim();
/** Where each section starts, and what it is for. Sections come in the order of the file, so each is looked for after the last. */
function partsOf(doc: Doc, text: string): FileText["parts"] {
  const out: FileText["parts"] = [];
  const low = text.toLowerCase();
  let from = 0;
  const lines = doc.lines.some((l) => l.text.length > LINE_LETTERS) ? doc.lines.flatMap((l) => pieces(l.text).map((t, i) => (i ? { ...l, text: t.trim(), first: false, item: false, level: undefined, lead: undefined } : { ...l, text: t }))) : doc.lines;
  for (const s of sectionsOf({ ...doc, lines }).sections) {
    const first = s.body.split("\n").map(flat).find((l) => l.length > 3) ?? "";
    const guess = partOf(s.title, s.body);
    const t = flat(s.title);
    let at = t ? low.indexOf(t.toLowerCase(), from) : from;
    const body = first ? low.indexOf(first.toLowerCase().slice(0, 40), Math.max(from, at)) : -1;
    if (at < 0 || (body >= 0 && body - at > 400)) at = body;
    if (at < 0) continue;
    // The title of the whole file ("Proposal for Kestrel Bio") says whose it is, not what every line under it is about.
    const cover = !out.length && at < 40 && !["price", "terms"].includes(guess.part);
    out.push(cover ? { at, part: "other", named: false, title: t } : { at, part: guess.part, named: guess.by === "named", title: t });
    from = at + 1;
  }
  return out;
}
/** The part of the file a place is in, or null. */
export function partAt(f: FileText, at: number): { part: Part; named: boolean; title: string } | null {
  const told = f.told.find((p) => at >= p.at && at < p.end);
  if (told) return { part: "proof", named: true, title: told.title };
  let was: FileText["parts"][number] | null = null;
  for (const p of f.parts) {
    if (p.at > at) break;
    was = p;
  }
  return was && blockAt(f, at)?.edge ? null : was;
}

const last = <T extends { at: number }>(list: T[], at: number): T | undefined => {
  let lo = 0;
  let hi = list.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid].at <= at) lo = mid;
    else hi = mid - 1;
  }
  return list[lo] && list[lo].at <= at ? list[lo] : undefined;
};
export const blockAt = (f: FileText, at: number): Block | undefined => last(f.blocks, at);
export const pageAt = (f: FileText, at: number): number | undefined => (f.pagesKnown ? last(f.lines, at)?.page : undefined);

/** One line as the page shows it (a paragraph can hold several). */
export const lineAt = (f: FileText, at: number): string => {
  const i = f.lines.findIndex((l, k) => l.at <= at && (f.lines[k + 1]?.at ?? Infinity) > at);
  return i < 0 ? "" : f.text.slice(f.lines[i].at, f.lines[i + 1]?.at ?? f.text.length).trim();
};

const ABBR = /(?:\b(?:no|nos|inc|co|corp|ltd|llc|mr|mrs|ms|dr|st|vs|approx|est|dept|sec|art|para|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|e\.g|i\.e|u\.s|a\.m|p\.m|etc)|\b[A-Z]|\b\d{1,2})\.$/i;
/** Where each sentence of a block starts, worked out once. */
const cutsOf = new WeakMap<Block, number[]>();
function cutsIn(f: FileText, b: Block): number[] {
  const had = cutsOf.get(b);
  if (had) return had;
  const s = f.text.slice(b.at, b.end);
  const cuts = [0];
  for (const m of s.matchAll(/[.!?;]["')]?\s+(?=["'(]?[A-Z0-9$])/g)) {
    const before = s.slice(Math.max(0, m.index - 14), m.index + 1);
    if (m[0][0] === "." && ABBR.test(before) && !/\b\d{4}\.$|\bnet[- ]?\d{1,3}\.$/i.test(before)) continue;
    cuts.push(m.index + m[0].length);
  }
  cutsOf.set(b, cuts);
  return cuts;
}
/** The most of a sentence, or a table's cell, that is looked at to each side of a place. Real ones are shorter; a file can hold anything. */
const SIDE = 800;
/** The sentence around a place: from the end of the one before to its own end, never out of its block. */
export function sentenceAt(f: FileText, at: number): { at: number; end: number } {
  const b = blockAt(f, at);
  if (!b) return { at, end: at };
  const cuts = cutsIn(f, b);
  const here = at - b.at;
  let lo = 0;
  let hi = cuts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cuts[mid] <= here) lo = mid;
    else hi = mid - 1;
  }
  return { at: Math.max(b.at + cuts[lo], at - SIDE), end: Math.min(cuts[lo + 1] === undefined ? b.end : b.at + cuts[lo + 1], at + SIDE) };
}
/** The table's cell a place is in, or null. */
export function cellAt(f: FileText, at: number): { at: number; end: number } | null {
  const c = blockAt(f, at)?.cells?.find((x) => at >= x.at && at < x.end);
  return c ? { at: Math.max(c.at, at - SIDE), end: Math.min(c.end, at + SIDE) } : null;
}
/** The whole of a sentence, in plain letters. */
export const sentence = (f: FileText, at: number): string => {
  const s = sentenceAt(f, at);
  return f.text.slice(s.at, s.end).trim();
};

/** The words around a place as the file writes them, short enough to show, with the page. The place itself is always in them. */
export function cite(f: FileText, at: number, end = at): Cite {
  const s = sentenceAt(f, at);
  let from = s.at;
  let to = Math.max(s.end, end);
  if (to - from > QUOTE_LETTERS) {
    const spare = Math.max(0, QUOTE_LETTERS - (end - at));
    from = Math.max(s.at, at - Math.floor(spare / 2));
    to = Math.min(Math.max(s.end, end), from + QUOTE_LETTERS);
    from = Math.max(s.at, Math.min(from, to - QUOTE_LETTERS));
    if (from > s.at) from += f.raw.slice(from, at).search(/\s\S/) + 1;
    if (to < s.end) {
      const cut = f.raw.slice(end, to).search(/\s\S*$/);
      if (cut >= 0) to = end + cut;
    }
  }
  const page = pageAt(f, at);
  return { words: f.raw.slice(from, to).replace(/\s+/g, " ").trim(), ...(page ? { page } : {}) };
}

/* ---------- a quote, found again ---------- */

const KEPT = /[\p{L}\p{N}$€£¥₹%]/u;
function squeeze(s: string): { s: string; map: number[] } {
  let out = "";
  const map: number[] = [];
  const t = plain(s);
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    // A comma or a dot stays between two digits: "$8,500" is not "$85.00".
    if (!KEPT.test(c) && !((c === "." || c === ",") && /\d/.test(t[i - 1] ?? "") && /\d/.test(t[i + 1] ?? ""))) continue;
    out += c.toLowerCase();
    map.push(i);
  }
  return { s: out, map };
}
const squeezed = new WeakMap<FileText, { s: string; map: number[] }>();
/**
 * Where the exact words of a quote stand in the file, or an empty list. Spaces, line breaks and the kind of quote mark don't
 * matter; every letter and digit does, and a number is never found inside a longer one ("$8,500" in "$85,000").
 */
export function find(f: FileText, quote: string): { at: number; end: number }[] {
  const q = squeeze(quote).s;
  if (q.length < 2) return [];
  let all = squeezed.get(f);
  if (!all) squeezed.set(f, (all = squeeze(f.raw)));
  const out: { at: number; end: number }[] = [];
  const word = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  for (let i = all.s.indexOf(q); i >= 0 && out.length < 20; i = all.s.indexOf(q, i + 1)) {
    const at = all.map[i];
    const end = all.map[i + q.length - 1] + 1;
    const t = f.text;
    const cutBefore = word(t[at]) && word(t[at - 1]);
    const cutAfter = word(t[end - 1]) && (word(t[end]) || (/\d/.test(t[end - 1]) && /[.,]/.test(t[end] ?? "") && /\d/.test(t[end + 1] ?? "")));
    if (!cutBefore && !cutAfter && !blockAt(f, at)?.order) out.push({ at, end });
  }
  return out;
}

/** "If it works: $6,400 a month from March 1", "Should you want more, it is $9,000": said with an if, so it is never the answer by itself. */
const ONLY_IF = /^\W*(?:(?:and|but|or)\s+)?(?:if|should|assuming|provided|in case|in the event)\b[^;]{2,}/i;
export const onlyIf = (f: FileText, at: number): boolean => ONLY_IF.test(f.text.slice(sentenceAt(f, at).at, at));
