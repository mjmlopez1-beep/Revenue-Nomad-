/**
 * What a rule can't know about a line. The rules (template.ts) leave no old client's name behind, but a line that names nobody can still
 * be true of that client alone ("The nine people who hold the renewals meet on Tuesdays"), and a line of the member's own can come out
 * whole for one word. So a careful reader goes over the lines once more (p3/secondRead.ts asks it). It only marks them, by number.
 * Merlin checks every mark and does the work itself, with the rules' own code: a mark that can't be right is dropped, and that line
 * stays as the rules had it.
 *
 * What no answer can do: bring a name back, drop a clause of a contract, or put in a word that does not stand in the file. Pure.
 */
import { words } from "./doc";
import type { Around, Weighed } from "./facts";
import type { Part } from "./kinds";
import type { ClientNames, OwnNames, Where } from "./names";
import { CALLED, templateOf, type Second, type TemplateDoc, type TemplateRead } from "./template";

/** What a word that comes out was, and the blank that stands in its place. */
export const BLANK_FOR = { client: "[client]", person: "[name]", place: "[place]", product: "[your tool]", number: "[number]", date: "[date]", fact: "[detail]" } as const;
export type What = keyof typeof BLANK_FOR;
export const WHATS = Object.keys(BLANK_FOR) as What[];

/** One uploaded file as templateOf takes it. */
export interface FileRead {
  doc: TemplateDoc;
  own?: OwnNames;
  client?: string | null;
}
export interface Line {
  /** Its number in the request, from 1. */
  n: number;
  /** Which part it is of, and its place there: the same on every reading of the same file. */
  part: number;
  key: string;
  /** What that part is for. */
  of: Part;
  kind: "title" | "heading" | "row" | "line";
  /** A clause of a contract, or a rule on paying: it is never dropped. */
  contract: boolean;
  /** The rules kept it. */
  kept: boolean;
  /** Its words as they may be sent: the rules' blanks in place, no address and no phone. */
  text: string;
}

/* ---------- the lines ---------- */

/** The same line with other quotes, dashes and spaces, one letter for one: places in it stay the same. */
const plain = (s: string): string => s.replace(/[’‘ʼ`´]/g, "'").replace(/[“”„]/g, '"').replace(/[‐‑‒–—−]/g, "-").replace(/[\s\u0000-\u001f\u007f-\u009f]/g, " ");
const HOLE = /\[[^[\]\n]{1,80}\]/g;
const ownWords = (s: string): number => words(s.replace(HOLE, " ")).filter((w) => /\p{L}|\d/u.test(w)).length;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A name stands in a line, in small letters or capitals. */
const holds = (line: string, name: string): boolean => name.trim().length > 1 && new RegExp(`(?<![\\p{L}\\d])${esc(plain(name.trim()))}(?![\\p{L}\\d])`, name.trim().length < 4 ? "u" : "iu").test(plain(line));
/** A name, or one word of it: "Whitfield" alone still says who. */
const holdsAny = (line: string, name: string): boolean => holds(line, name) || (name.match(/\p{Lu}[\p{L}\d'’]{2,}/gu) ?? []).some((w) => new RegExp(`(?<![\\p{L}\\d])${esc(plain(w))}(?![\\p{L}\\d])`, "u").test(plain(line)));
const oldNameIn = (line: string, names: ClientNames): boolean => [...names.companies, ...names.contact, ...names.people, ...names.contacts].some((x) => holds(line, x));

/** What stands for the member's own address and phone in a request. */
export const MINE = "[my contact]";
const EMAIL = /[\w.+-]+(?:@|\s?[[(]\s?at\s?[\])]\s?)[\w-]+(?:\.[\w-]+)+/gi;
const PHONE = /(?<![\d$€£.,-])\+?(?:\d{1,3}[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(?![\d,%])/g;
/** Written as other countries do: "+44 20 7946 0958", "020 7946 0958", "030/901820". A date is no phone. */
const PHONE_ABROAD = /(?<![\p{L}\d$€£.,/-])(?!\d{1,2}[./]\d{1,2}[./]\d{2,4}(?!\d))(?:\+\s?\d|\(?0)(?:[ ()./-]{0,3}\d){7,14}(?![\d,%])/gu;
const sendable = (text: string, names: ClientNames): string =>
  [...names.ownContacts].sort((a, b) => b.length - a.length).reduce((x, c) => (c ? x.split(c).join(MINE) : x), text).replace(EMAIL, MINE).replace(PHONE, MINE).replace(PHONE_ABROAD, MINE).replace(/[\s\u0000-\u001f\u007f-\u009f]/g, " ").trim();

const CONTRACT: ReadonlySet<string> = new Set(["agreement", "terms", "price"]);
const KIND = { title: "title", head: "heading", row: "row", line: "line" } as const;
/** The most letters of one line that is sent. A longer one is no sentence: it stays as the rules had it. */
const LINE_LETTERS = 2_000;

export interface At {
  part: number;
  key: string;
  kind: Line["kind"];
  a: Around;
  where: Where;
}
/** Goes through a file's lines in order, each under the same key every time. */
const each = (every: Second["every"], see: (r: Weighed, at: At) => Weighed): Second => ({
  every,
  look: (part, a) => {
    let nth = 0;
    return (r, kind, where) => see(r, { part, key: `${part}:${kind === "title" ? kind : nth++}`, kind: KIND[kind], a, where });
  },
});

/** Every line of a file a closer reader can be asked about, numbered: what the rules keep, what they took out, and the titles. */
export function linesFor(file: FileRead): Line[] {
  const lines: Line[] = [];
  const see = (r: Weighed, { part, key, kind, a }: At): Weighed => {
    const kept = "text" in r;
    const text = sendable(kept ? r.text : r.gone.text, a.names);
    // Merlin's own word for a part is nobody's secret, and a line that still says an old name is never sent: the last look takes it out.
    const no = !/\p{L}{2}/u.test(text.replace(HOLE, " ")) || text.length > LINE_LETTERS || (kind === "title" && text === CALLED[a.part]) || oldNameIn(text, a.names);
    if (!no) lines.push({ n: lines.length + 1, part, key, of: a.part, kind, contract: kind !== "title" && CONTRACT.has(a.part), kept, text });
    return r;
  };
  templateOf(file.doc, file.own, file.client, each(() => true, see));
  return lines;
}

/* ---------- the marks ---------- */

export type Mark = { is: "own" } | { is: "theirs" } | { is: "blank"; words: { text: string; what: What }[]; whole: boolean };
/** The marks that can be used, by the line's key. `every`: the parts with a mark on each line that was sent. */
export interface Marks {
  by: Map<string, Mark>;
  every: Set<number>;
}
const WORDS_MOST = 12;

function markOf(x: Record<string, unknown>): Mark | null {
  if (x.is === "own" || x.is === "theirs") return { is: x.is };
  if (x.is !== "blank" || !Array.isArray(x.words)) return null;
  const said = x.words.slice(0, WORDS_MOST).flatMap((w: unknown) => {
    const { text, what } = (w && typeof w === "object" ? w : {}) as Record<string, unknown>;
    return typeof text === "string" && text.trim() && text.length <= 300 && WHATS.includes(what as What) ? [{ text, what: what as What }] : [];
  });
  return said.length ? { is: "blank", words: said, whole: said.length === x.words.length } : null;
}
/**
 * The marks in the answers, each answer to its own piece of the lines (null where none came). A number that piece did not hold, a number said
 * twice, and anything that is no mark count for nothing. So does a reading that finds nothing of the old client in the whole file: whoever
 * says so did not read it, or did as the file told them.
 */
export function marksIn(asked: readonly { lines: readonly Line[]; answer: unknown }[]): Marks {
  const by = new Map<string, Mark>();
  for (const { lines, answer } of asked) {
    const all = (answer && typeof answer === "object" ? (answer as { lines?: unknown }).lines : null) as unknown;
    const said = Array.isArray(all) ? all.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : [];
    const times = new Map<unknown, number>();
    for (const x of said) times.set(x.n, (times.get(x.n) ?? 0) + 1);
    const byN = new Map(lines.map((l) => [l.n, l]));
    for (const x of said) {
      const l = typeof x.n === "number" && times.get(x.n) === 1 ? byN.get(x.n) : undefined;
      const m = l && markOf(x);
      if (l && m) by.set(l.key, m);
    }
  }
  if (![...by.values()].some((m) => m.is !== "own")) by.clear();
  const all = asked.flatMap((x) => x.lines);
  const some = new Set(all.filter((l) => !by.has(l.key)).map((l) => l.part));
  return { by, every: new Set(all.map((l) => l.part).filter((p) => !some.has(p))) };
}

/* ---------- the work ---------- */

/** The words that come out of a line, each where it stands letter for letter, as blanks. `missed`: how many could not be found. */
function blankIn(text: string, said: { text: string; what: What }[]): { text: string; put: number; missed: number } {
  const p = plain(text);
  const holes = [...p.matchAll(HOLE)].map((m) => ({ from: m.index, to: m.index + m[0].length, text: m[0] }));
  const found: { from: number; to: number; as: string }[] = [];
  let missed = 0;
  for (const { text: t, what } of said) {
    const w = plain(t).trim().replace(/'s$/i, "");
    // A blank that stands there already stays as it is.
    if (holes.some((h) => h.text === w)) continue;
    if (!/[\p{L}\d]/u.test(w)) {
      missed++;
      continue;
    }
    // "500" is no word of "1,500", and nothing inside a blank is a word of the line.
    const at = [...p.matchAll(new RegExp(`(?<![\\p{L}\\d]|\\d[.,])${esc(w)}(?![\\p{L}\\d]|[.,]\\d)`, "gu"))]
      .map((m) => ({ from: m.index, to: m.index + m[0].length, as: BLANK_FOR[what] }))
      .filter((s) => holes.every((h) => h.to <= s.from || h.from >= s.to || (h.from >= s.from && h.to <= s.to)));
    if (!at.length) missed++;
    found.push(...at);
  }
  found.sort((a, b) => a.from - b.from || b.to - a.to);
  let out = "";
  let end = 0;
  let put = 0;
  for (const s of found) {
    if (s.to <= end) continue;
    if (s.from < end) {
      // Two that overlap are one blank.
      end = s.to;
      continue;
    }
    out += text.slice(end, s.from) + s.as;
    end = s.to;
    put++;
  }
  out += text.slice(end);
  // "[your tool], [your tool] and [your tool]" is one blank to fill.
  for (const b of new Set(found.map((s) => s.as))) out = out.replace(new RegExp(`${esc(b)}(?:(?:\\s*,)?\\s*(?:(?:and|or|&|/)\\s*)?${esc(b)})+`, "g"), b);
  return { text: out, put, missed };
}

const out = (text: string): Weighed => ({ gone: { text, names: [], why: "fact" } });
/** One line, with what the rules made of it and a mark that fits. */
export function settle(r: Weighed, m: Mark, { kind, a, where }: At): Weighed {
  const kept = "text" in r;
  const text = kept ? r.text : r.gone.text;
  // A title is said to the next client in large letters: with anything of the old one in it, Merlin's own word stands there.
  if (kind === "title") return m.is === "own" ? r : out(text);
  const contract = CONTRACT.has(a.part);
  if (m.is === "theirs") return kept && !contract ? out(text) : r;
  // What a line the rules took out may not hold when it comes back: a name it came out for, one of the old client's, or one the rules can't place.
  const free = (t: string) => kept || (!r.gone.names.some((x) => holdsAny(t, x)) && !oldNameIn(t, a.names) && !a.names.strange(t, where).length);
  // A heading that came out for a name has kept what it can already.
  const back = (t: string): Weighed => (kept || (kind !== "heading" || r.gone.why !== "name") && free(t) ? { text: t } : r);
  if (m.is === "own") return back(text);
  const b = blankIn(text, m.words);
  // On a line the rules took out, each word has to be found: the one that isn't could be the very word it came out for.
  if (!kept && (b.missed || !m.whole)) return r;
  if (!b.put) return b.missed ? r : back(text);
  const [left, had] = [ownWords(b.text), ownWords(text)];
  // A clause is blanked, never emptied. Any other line with next to nothing of the writer's left is about the old client.
  if (contract) return left >= 3 && left * 3 >= had ? back(b.text) : r;
  return left < Math.min(3, had) || left * 4 < had ? (kept ? out(text) : r) : back(b.text);
}

/** The template once more by the rules, with each mark weighed in: the rules' own last look goes over all of it again. No marks: the rules alone. */
export function applySecond(file: FileRead, marks: Marks): TemplateRead {
  const see = (r: Weighed, at: At): Weighed => {
    const m = marks.by.get(at.key);
    return m ? settle(r, m, at) : r;
  };
  return templateOf(file.doc, file.own, file.client, marks.by.size ? each((part) => marks.every.has(part), see) : undefined);
}
