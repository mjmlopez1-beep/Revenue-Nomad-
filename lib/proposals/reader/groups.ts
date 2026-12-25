/**
 * Which blanks of a template stood for the same words. "Clean up their Salesforce" and "Salesforce, week 2" are one fact: the
 * member is asked for it once, and one answer fills both. Each blank gets a number, and blanks of one number are one group.
 *
 * Only the numbers leave this file, never the words. The words are looked up in the proposal once more, after every rule has
 * done its work: a line of the template is laid beside the line it came from, and what stands there in a blank's place is what
 * it stood for. Where that can't be told, the blank is a group of its own: one question too many is better than one
 * answer in the wrong place.
 */
import { inTime } from "./doc";
import { cents } from "./facts";
import { unwrapped, type TemplateDoc, type TemplateRead } from "./template";

/** Every blank a template can hold. */
export const TPL_BLANK = /\[(?:client contact|client|contact|date|amount|name|number|your tool|place|detail|what [^\][\n]{3,60})\]/g;
export const blanksIn = (text: string): string[] => text.match(TPL_BLANK) ?? [];

/** The numbers of the blanks in each piece of a part, in the order they stand. */
export interface PartGroups {
  title: number[];
  body: number[];
  spare: number[];
  /** Of each line that came out. */
  gone: number[][];
}

interface Word {
  /** As it is compared. */
  k: string;
  /** As it is written. */
  w: string;
  blank?: string;
}
const EDGE = /^[^\p{L}\p{N}$£€]+|[^\p{L}\p{N}%+]+$/gu;
const own = (w: string) => w.replace(/['’‘ʼ]s?$/, "");
function wordsOf(text: string): Word[] {
  const out: Word[] = [];
  let at = 0;
  const plain = (s: string) => {
    for (const raw of s.split(/\s+|(?<=\p{L})\/(?=\p{L})|[\u2013\u2014|]/u)) {
      const w = own(raw.replace(EDGE, ""));
      if (w && !/^['’‘ʼ]?s$/.test(w)) out.push({ k: w.toLowerCase(), w });
    }
  };
  for (const m of text.matchAll(TPL_BLANK)) plain(text.slice(at, m.index)), out.push({ k: "", w: "", blank: m[0] }), (at = m.index + m[0].length);
  plain(text.slice(at));
  return out;
}
/** Which word of `b` each word of `a` is, the longest run of both in one order. -1: none. */
export function sideBySide(a: readonly string[], b: readonly string[]): number[] {
  const out = a.map(() => -1);
  const W = b.length + 1;
  const best = new Uint16Array((a.length + 1) * W);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i * W + j] = a[i] && a[i] === b[j] ? best[(i + 1) * W + j + 1] + 1 : Math.max(best[(i + 1) * W + j], best[i * W + j + 1]);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] && a[i] === b[j] && best[i * W + j] === best[(i + 1) * W + j + 1] + 1) (out[i] = j), i++, j++;
    else if (best[(i + 1) * W + j] >= best[i * W + j + 1]) i++;
    else j++;
  }
  return out;
}

/** What one blank stood for. Never leaves this file. */
interface Stood {
  kind: string;
  /** The words, "their" and "the" gone. */
  words: Word[];
  /** What is counted: "30 calls" is not "30 days". */
  unit: string;
}
/** Words that only point: "their Salesforce" is Salesforce. */
const POINTS = /^(?:the|a|an|their|your|our|my|his|her|its|this|that|these|those|with|to|for|from|and|of|by|in|on|at)$/i;
const PEOPLE = /^\[(?:client contact|contact|name)\]$/;
const EXACT = /^\[(?:date|amount|number|detail)\]$/;
const MONEY = /^[$£€]?\d[\d.,]*(?:k|mm?|bn)?$/i;
const LONGEST = 40;

export function groupsOf(t: Pick<TemplateRead, "parts" | "taken">, doc: Pick<TemplateDoc, "title" | "sections">): PartGroups[] {
  const from = [doc.title, ...doc.sections.flatMap((s) => [s.title, s.label ?? "", ...new Set([...s.body.split("\n"), ...unwrapped(s.body, false)])])].filter((l) => l.trim()).map(wordsOf);
  const sets = from.map((l) => new Set(l.map((w) => w.k)));
  let near = 0;
  /** The words each blank of a line stood for, or null where that can't be told. */
  const stood = (text: string): (Stood | null)[] => {
    inTime();
    const mine = wordsOf(text);
    const kept = mine.filter((w) => !w.blank);
    const none = mine.filter((w) => w.blank).map(() => null);
    if (!none.length) return [];
    if (!kept.length) return none;
    // The line it came from has nearly all of its words. Of two that do, the next one after the line before.
    const hits = sets.map((s, i) => ({ i, n: kept.filter((w) => s.has(w.k)).length })).filter((x) => x.n >= Math.max(1, kept.length * 0.7)).sort((x, y) => y.n - x.n || +(x.i < near) - +(y.i < near) || x.i - y.i).slice(0, 12);
    let best: { i: number; n: number; to: number[] } | null = null;
    for (const h of hits) {
      if (mine.length * from[h.i].length > 400_000) continue;
      const to = sideBySide(mine.map((w) => w.k), from[h.i].map((w) => w.k));
      const n = to.filter((x) => x >= 0).length;
      if (!best || n > best.n) best = { i: h.i, n, to };
    }
    if (!best || best.n < kept.length * 0.7) return none;
    near = best.i;
    const line = from[best.i];
    return mine.flatMap((w, i): (Stood | null)[] => {
      if (!w.blank) return [];
      const [a, b] = [i ? best!.to[i - 1] : -1, i + 1 < mine.length ? best!.to[i + 1] : line.length];
      // A blank beside a blank, or beside a word that is not in the file: nobody knows where one ends.
      if ((i && a < 0) || b < 0 || b - a < 2 || b - a > LONGEST) return [null];
      const words = line.slice(a + 1, b);
      while (words.length && POINTS.test(words[0].w)) words.shift();
      while (words.length && POINTS.test(words.at(-1)!.w)) words.pop();
      // The file has a blank of its own there.
      if (!words.length || words.some((x) => x.blank)) return [null];
      // One of a thing and several of it are the same thing.
      if (/tool|place/.test(w.blank)) words.forEach((x, k) => (words[k] = { ...x, k: x.k.replace(/(?<=[^s]{3})s$/, "") }));
      return [{ kind: w.blank, words, unit: w.blank === "[number]" ? (line[b]?.k ?? line[a]?.k ?? "") : "" }];
    });
  };
  const seen: { kind: string; is: Stood | null; n: number }[] = [];
  const read = (text: string): number[] => {
    const said = stood(text);
    return blanksIn(text).map((kind, i) => seen.push({ kind, is: said[i] ?? null, n: 0 }) - 1);
  };
  const at = t.parts.map((p) => ({ title: read(p.title), body: p.body.split("\n").flatMap(read), spare: (p.spare ?? "").split("\n").flatMap(read), gone: p.gone.map((g) => read(g.text)) }));

  const family = (kind: string) => (PEOPLE.test(kind) ? "person" : kind);
  const said = (w: Word[]) => w.map((x) => x.k).join(" ");
  const keyOf = (s: Stood): string => {
    const one = s.kind === "[amount]" && s.words.length === 1 && MONEY.test(s.words[0].w) ? `${s.words[0].w.match(/^[£€]/)?.[0] ?? "$"}${cents(s.words[0].w)}` : said(s.words);
    return `${family(s.kind)}:${one}:${s.unit}`;
  };
  const all = new Map<string, Stood>();
  for (const x of seen) if (x.is) all.set(keyOf(x.is), all.get(keyOf(x.is)) ?? x.is);
  /** Where one saying is a longer or a shorter one of the same: "Marcus" and "Marcus Bell", "Salesforce" and "Salesforce instance". Never two names. */
  const same = new Map<string, string>();
  const within = (a: Word[], b: Word[]) => a.length < b.length && ` ${said(b)} `.includes(` ${said(a)} `);
  for (const [k, s] of all) {
    if (EXACT.test(s.kind)) continue;
    const others = [...all].filter(([k2, o]) => k2 !== k && family(o.kind) === family(s.kind));
    // One word of a person's name, and only one person here who has it.
    if (family(s.kind) === "person" && s.words.length === 1) {
      const full = others.filter(([, o]) => o.words.length <= 3 && within(s.words, o.words) && o.words.every((w) => /^\p{Lu}/u.test(w.w)));
      if (full.length === 1) same.set(k, full[0][0]);
      if (full.length) continue;
    }
    const inside = others.filter(([, o]) => within(o.words, s.words));
    const name = inside.filter(([, o]) => !inside.some(([, y]) => within(o.words, y.words)));
    if (name.length !== 1) continue;
    const has = new Set(name[0][1].words.map((w) => w.k));
    if (s.words.every((w, i) => has.has(w.k) || /^\p{Ll}/u.test(w.w) || (i === 0 && family(s.kind) === "person"))) same.set(k, name[0][0]);
  }
  const end = (k: string): string => {
    for (let i = 0; i < 4 && same.has(k); i++) k = same.get(k)!;
    return k;
  };
  // One person came out of the whole file: who the client's contact was is the same person everywhere.
  const oneContact = t.taken.people.length <= 1;
  const no = new Map<string, number>();
  let last = 0;
  for (const x of seen) {
    const k = x.kind === "[client]" || (x.kind === "[client contact]" && oneContact) ? x.kind : x.is ? end(keyOf(x.is)) : null;
    x.n = (k !== null ? no.get(k) : undefined) ?? ++last;
    if (k !== null) no.set(k, x.n);
  }
  const num = (xs: number[]) => xs.map((i) => seen[i].n);
  return at.map((p) => ({ title: num(p.title), body: num(p.body), spare: num(p.spare), gone: p.gone.map(num) }));
}
