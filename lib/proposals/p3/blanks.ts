/**
 * The blanks of a page made from a template (RN_P3_TEMPLATES): ask once, fill everywhere.
 *
 * Blanks that stood for the same words carry one number (reader/groups.ts). Each number is one question, and one answer fills
 * every place. The page's words stay plain words: where each blank stands is kept beside them (P3.tpl.spots), so any place
 * can still be changed by hand, and an answer can be changed everywhere it still stands. A place the member wrote over
 * themselves is theirs, and leaves the group.
 *
 * A question nobody can answer offers "Take these out". It takes the sentence with the blank in it, and shows every line first.
 * Pure: server.ts saves.
 */
import { TPL_BLANK, blanksIn, sideBySide } from "../reader/groups";
import { sentences } from "../reader/template";
import { unnumbered } from "./tpl";
import { KIND_TITLE, type BlankSpot, type P3, type P3Block } from "./types";

type Page = Pick<P3, "blocks" | "outline" | "proof"> & { tpl?: P3["tpl"] };
export type Words = Pick<P3Block, "heading" | "body">;
/** A block's words as one text: the places are counted in it. */
export const wordsOf = (b: Words): string => `${b.heading}\n${b.body}`;

/* ---------- places, carried inside the words while they change ---------- */

const [OPEN, SHUT, NUM] = ["\uE001", "\uE002", 0xe100];
const HELD = /\uE001([\uE100-\uF8FF])([^\uE001\uE002]*)\uE002/g;
const held = (g: number, text: string) => `${OPEN}${String.fromCharCode(NUM + g)}${text}${SHUT}`;
/** The words with each place marked in them. */
function marked(text: string, spots: readonly BlankSpot[]): string {
  let [out, at] = ["", 0];
  for (const [from, len, g] of spots) (out += text.slice(at, from) + held(g, text.slice(from, from + len))), (at = from + len);
  return out + text.slice(at);
}
/** Marked words as plain ones, with where each place stands. */
function plain(m: string): { text: string; spots: BlankSpot[] } {
  let [text, at] = ["", 0];
  const spots: BlankSpot[] = [];
  for (const x of m.matchAll(HELD)) {
    text += m.slice(at, x.index);
    if (x[2]) spots.push([text.length, x[2].length, x[1].charCodeAt(0) - NUM]);
    text += x[2];
    at = x.index + x[0].length;
  }
  return { text: text + m.slice(at), spots };
}
const bare = (m: string) => plain(m).text;
/** The first line of the marked words is the heading. */
function put(b: Words, m: string): BlankSpot[] {
  const p = plain(m);
  const cut = p.text.indexOf("\n");
  b.heading = p.text.slice(0, cut);
  b.body = p.text.slice(cut + 1);
  return p.spots;
}

/* ---------- a page starts ---------- */

/**
 * The places of a new page. Its words still have the group inside each blank (tpl.ts `numbered`). The company is filled in everywhere, and
 * the contact where the template speaks of one person: two people are two questions, so the one it speaks of most is the contact.
 */
export function startBlanks(x: Page, who: { client: string; contact: string }): void {
  if (!x.tpl) return;
  const all = x.blocks.map((b) => ({ b, w: unnumbered(wordsOf(b)) }));
  let last = Math.max(0, ...all.flatMap(({ w }) => w.groups));
  const shared: Record<string, number> = {};
  // A template saved before blanks had groups: the client is one, their contact is one, and each other blank is asked for by itself.
  const spots = all.map(({ w }) => [...w.text.matchAll(TPL_BLANK)].map((m, i): BlankSpot => [m.index, m[0].length, w.groups[i] || (/^\[client/.test(m[0]) ? (shared[m[0]] ??= ++last) : ++last)]));
  const count = new Map<number, number>();
  all.forEach(({ w }, k) => spots[k].forEach(([at, len, g]) => w.text.slice(at, at + len) === "[client contact]" && count.set(g, (count.get(g) ?? 0) + 1)));
  const contact = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  x.tpl.spots = {};
  x.tpl.kinds = {};
  all.forEach(({ w }, k) => spots[k].forEach(([at, len, g]) => (x.tpl!.kinds![g] ??= w.text.slice(at, at + len))));
  all.forEach(({ b, w }, k) => {
    const m = marked(w.text, spots[k]).replace(HELD, (whole, g: string, t: string) => {
      const n = g.charCodeAt(0) - NUM;
      return who.client && t === "[client]" ? held(n, who.client) : who.contact && n === contact ? held(n, who.contact) : whole;
    });
    const now = put(b, m);
    if (now.length) x.tpl!.spots![b.id] = now;
  });
}

/* ---------- the places as they stand ---------- */

const shows = (x: Page, b: P3Block) => b.kind !== "investment" && b.kind !== "accept" && (b.kind !== "proof" || x.proof.length > 0);
/** Every place on the page now. A blank nobody numbered (typed by hand, or in a block of the member's own) is a question of its own. */
export function spotsNow(x: Page): Map<P3Block, BlankSpot[]> {
  const out = new Map<P3Block, BlankSpot[]>();
  let last = Math.max(0, ...Object.values(x.tpl?.spots ?? {}).flatMap((s) => s.map((y) => y[2])));
  for (const b of x.blocks) {
    if (!shows(x, b)) continue;
    const text = wordsOf(b);
    const had = (x.tpl?.spots?.[b.id] ?? []).filter(([at, len]) => at + len <= text.length);
    const more = [...text.matchAll(TPL_BLANK)].filter((m) => !had.some(([at, len]) => m.index < at + len && at < m.index + m[0].length)).map((m): BlankSpot => [m.index, m[0].length, ++last]);
    const all = [...had, ...more].sort((p, q) => p[0] - q[0]);
    if (all.length) out.set(b, all);
  }
  return out;
}
/** The words changed by hand: each place that still stands as it did is found again. */
export function moved(was: string, spots: readonly BlankSpot[], now: string): BlankSpot[] {
  const cut = (t: string) => [...t.matchAll(/\[[^\][\n]*\]|[$£€]?[\p{L}\p{N}][\p{L}\p{N}.,'’&@+%-]*/gu)].map((m) => ({ k: m[0].replace(/[.,'’-]+$/, ""), at: m.index }));
  const [a, b] = [cut(was), cut(now)];
  let head = 0;
  while (head < a.length && head < b.length && a[head].k === b[head].k) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail].k === b[b.length - 1 - tail].k) tail++;
  const [ma, mb] = [a.slice(head, a.length - tail), b.slice(head, b.length - tail)];
  const mid = ma.length * mb.length <= 4_000_000 ? sideBySide(ma.map((w) => w.k), mb.map((w) => w.k)) : ma.map(() => -1);
  const to = (i: number) => (i < head ? i : i >= a.length - tail ? i - a.length + b.length : mid[i - head] < 0 ? -1 : mid[i - head] + head);
  return spots.flatMap(([at, len, g]): BlankSpot[] => {
    const mine = a.flatMap((w, i) => (w.at + w.k.length > at && w.at < at + len ? [i] : []));
    if (!mine.length || mine.some((i, k) => to(i) < 0 || (k > 0 && to(i) !== to(mine[k - 1]) + 1))) return [];
    const from = b[to(mine[0])].at - Math.max(0, a[mine[0]].at - at);
    const text = was.slice(at, at + len);
    return from >= 0 && now.startsWith(text, from) ? [[from, len, g]] : [];
  });
}
/** After any change to a page but an answer: the places move with the words. `was`: each block's words before it. */
export function follow(x: Page, was: ReadonlyMap<string, string>): void {
  if (!x.tpl?.spots) return;
  const spots = { ...x.tpl.spots };
  for (const b of x.blocks) {
    const old = was.get(b.id);
    if (old !== undefined && spots[b.id] && old !== wordsOf(b)) spots[b.id] = moved(old, spots[b.id], wordsOf(b));
  }
  x.tpl.spots = spots;
  // Something else was changed since: what was taken out can't be put back over it.
  delete x.tpl.last;
}

/* ---------- the questions ---------- */

/** One line on the page a question is about. */
export interface BlankLine {
  /** The block it is in, and what that is called. */
  block: string;
  where: string;
  /** The line in pieces: `on` is the blank, or the answer, of this question. */
  bits: { t: string; on?: true }[];
  /** What is left of the line when the blank is taken out. "": the line goes. */
  left: string;
}
/** One question of a page: one answer for every place. */
export interface PageBlank {
  group: number;
  /** "[your tool]". */
  blank: string;
  /** "Which tool does Larkfield Energy use?" */
  ask: string;
  /** "Their tool", over its answer. */
  name: string;
  places: number;
  /** Filled in: what stands there now. */
  say?: string;
  lines: BlankLine[];
}
const ASK: Record<string, (co: string) => string> = {
  "[client]": () => "What is the client called?",
  "[client contact]": (co) => `Who do you work with at ${co}?`,
  "[contact]": () => "Which contact goes here?",
  "[date]": () => "Which date goes here?",
  "[amount]": () => "What amount goes here?",
  "[name]": () => "Which name goes here?",
  "[number]": () => "What number goes here?",
  "[your tool]": (co) => `Which tool does ${co} use here?`,
  "[place]": () => "Which place goes here?",
  "[detail]": () => "What goes here?",
};
const NAME: Record<string, string> = { "[client]": "Client", "[client contact]": "Their contact", "[contact]": "Contact", "[date]": "Date", "[amount]": "Amount", "[name]": "Name", "[number]": "Number", "[your tool]": "Their tool", "[place]": "Place", "[detail]": "Detail" };
const open = (t: string) => blanksIn(t).length === 1 && t.startsWith("[") && t.endsWith("]");
const MARK = /^(?:## |- )/;
const clean = (t: string) => t.replace(MARK, "").replace(/\*\*/g, "");
const holds = (m: string, g: number) => [...m.matchAll(HELD)].some((x) => x[1].charCodeAt(0) - NUM === g && open(x[2]));
/** A blank stands for a word that starts a sentence as often as not: it is a capital here, so "Done. [date] is next." is two sentences. */
function said(m: string): string[] {
  const at: string[] = [];
  return sentences(m.replace(HELD, (w) => `Z${String.fromCharCode(0xf000 + at.push(w) - 1)}`)).map((s) => s.replace(/Z([\uF000-\uF8FF])/g, (_w, c: string) => at[c.charCodeAt(0) - 0xf000] ?? ""));
}
/** What is left of a marked line without the sentences that hold the blank. "": nothing worth keeping. */
function lineLeft(m: string, g: number): string {
  if (!holds(m, g)) return m;
  const mark = m.match(MARK)?.[0] ?? "";
  if (mark === "## ") return "";
  const left = said(m.slice(mark.length)).filter((s) => !holds(s, g)).join(" ").trim();
  return /[\p{L}\d]/u.test(bare(left).replace(/\*\*[^*]+\*\*:?/g, "")) ? mark + left : "";
}
/** A title can't be empty: what the section is called without the blank. */
const titleLeft = (b: P3Block) => (!blanksIn(b.title).length && b.title !== b.heading ? b.title : b.kind !== "custom" ? KIND_TITLE[b.kind] : "Section");
/** Each line of a block as it would be without a blank: the same line, a shorter one, or null when it goes. */
function without(b: P3Block, m: string, g: number): { was: string; now: string | null }[] {
  const [head, ...body] = m.split("\n");
  const rows = body.map((was) => {
    const left = lineLeft(was, g);
    return { was, now: left || !was.trim() ? left : null } as { was: string; now: string | null };
  });
  // A small heading over lines that all go says nothing on its own.
  rows.forEach((r, i) => {
    if (!r.was.startsWith("## ") || r.now === null) return;
    const under: typeof rows = [];
    for (let k = i + 1; k < rows.length && !rows[k].was.startsWith("## "); k++) if (rows[k].was.trim()) under.push(rows[k]);
    if (under.length && under.every((u) => u.now === null)) r.now = null;
  });
  return [{ was: head, now: holds(head, g) ? titleLeft(b) : head }, ...rows];
}
const bitsOf = (m: string, g: number): BlankLine["bits"] => {
  const out: BlankLine["bits"] = [];
  let at = 0;
  const add = (t: string) => t && out.push({ t });
  const line = m.replace(MARK, "").replace(/\*\*/g, "");
  for (const x of line.matchAll(HELD)) add(line.slice(at, x.index)), x[1].charCodeAt(0) - NUM === g ? out.push({ t: x[2], on: true }) : add(x[2]), (at = x.index + x[0].length);
  add(line.slice(at));
  return out;
};
/** The page's questions, in the order they are met. Those without an answer are `open`, and the others can still be changed. */
export function blanksOf(x: Page, company: string): PageBlank[] {
  if (!x.tpl) return [];
  const out = new Map<number, PageBlank>();
  const waits = new Set<number>();
  for (const [b, spots] of spotsNow(x)) {
    const text = wordsOf(b);
    const m = marked(text, spots);
    for (const g of new Set(spots.map((s) => s[2]))) {
      const mine = spots.filter((s) => s[2] === g).map(([at, len]) => text.slice(at, at + len));
      const blank = mine.find(open);
      const q = out.get(g) ?? { group: g, blank: x.tpl.kinds?.[g] ?? blank ?? "", ask: "", name: "", places: 0, lines: [] };
      q.places += mine.length;
      // One place left open: the question is open.
      if (blank) waits.add(g), delete q.say;
      else if (!waits.has(g)) q.say ??= mine[0];
      for (const [i, l] of without(b, m, g).entries()) {
        const on = [...l.was.matchAll(HELD)].some((y) => y[1].charCodeAt(0) - NUM === g);
        if (on || l.now !== l.was) q.lines.push({ block: b.id, where: i ? bare(b.heading || b.title) : "Title", bits: bitsOf(l.was, g), left: l.now === null ? "" : clean(bare(l.now)) });
      }
      out.set(g, q);
    }
  }
  // Two people are two questions, and the second one says so.
  const people = [...out.values()].filter((q) => q.blank === "[client contact]");
  const main = people.find((q) => q.say !== undefined) ?? people[0];
  return [...out.values()].map((q) => ({ ...q, ask: people.includes(q) && q !== main ? `Who else do you work with at ${company}?` : ASK[q.blank]?.(company) ?? (q.blank ? `${q.blank.slice(1, 2).toUpperCase()}${q.blank.slice(2, -1)}?` : ""), name: NAME[q.blank] ?? "Filled in" }));
}
export const openBlanks = (all: readonly PageBlank[]): PageBlank[] => all.filter((q) => q.say === undefined);

/* ---------- an answer, and taking out ---------- */

const same = (a: string, b: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") === b.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** A block's new words. A section named by its own title keeps being named by it. */
function set(x: Page, b: P3Block, m: string): void {
  const [title, heading] = [b.title, b.heading];
  const o = x.outline.find((y) => y.kind === b.kind && same(y.title, title));
  x.tpl!.spots = { ...x.tpl!.spots, [b.id]: put(b, m) };
  if (b.kind !== "custom" || !blanksIn(title).length) return;
  if (!same(title, heading.slice(0, title.length))) return;
  let name = b.heading.slice(0, 52).trim() || "Section";
  for (let k = 2; x.blocks.some((y) => y !== b && same(y.title, name)); k++) name = `${b.heading.slice(0, 48).trim() || "Section"} ${k}`;
  b.title = name;
  if (o) o.title = name;
}
/** One answer in every place of its group, open or answered before. False: there is no such question. */
export function fillBlank(x: Page, group: number, say: string): boolean {
  if (!x.tpl) return false;
  let hit = false;
  for (const [b, spots] of spotsNow(x)) {
    const one = spots.find((s) => s[2] === group);
    if (!one) continue;
    hit = true;
    if (!x.tpl.kinds?.[group]) x.tpl.kinds = { ...x.tpl.kinds, [group]: wordsOf(b).slice(one[0], one[0] + one[1]) };
    set(x, b, marked(wordsOf(b), spots).replace(HELD, (whole, g: string) => (g.charCodeAt(0) - NUM === group ? held(group, say) : whole)));
  }
  return hit;
}
/** Every sentence with that blank goes, exactly as blanksOf showed it. What went waits for one tap to come back. */
export function takeBlankOut(x: Page, group: number): boolean {
  if (!x.tpl) return false;
  const was: NonNullable<NonNullable<P3["tpl"]>["last"]>["blocks"] = {};
  for (const [b, spots] of spotsNow(x)) {
    const m = marked(wordsOf(b), spots);
    if (!holds(m, group)) continue;
    was[b.id] = { title: b.title, heading: b.heading, body: b.body, spots };
    const [head, ...rows] = without(b, m, group);
    set(x, b, `${head.now}\n${rows.flatMap((r) => (r.now === null ? [] : [r.now])).join("\n").replace(/\n{3,}/g, "\n\n").trim()}`);
  }
  if (!Object.keys(was).length) return false;
  x.tpl.last = { blocks: was };
  return true;
}
/** The lines that were taken out a moment ago, back as they were. */
export function putBlankBack(x: Page): boolean {
  const last = x.tpl?.last;
  if (!x.tpl || !last) return false;
  for (const b of x.blocks) {
    const w = last.blocks[b.id];
    if (!w) continue;
    const o = x.outline.find((y) => y.kind === b.kind && y.title === b.title);
    if (o) o.title = w.title;
    Object.assign(b, { title: w.title, heading: w.heading, body: w.body });
    x.tpl.spots = { ...x.tpl.spots, [b.id]: w.spots };
  }
  delete x.tpl.last;
  return true;
}
