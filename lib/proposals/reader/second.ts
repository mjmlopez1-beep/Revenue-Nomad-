/**
 * What a closer reader says of a whole proposal (../p3/secondAsk.ts asks it), checked and put to work. It read every line, and says what
 * no rule can know for sure: who the old client is, whose each line is, where each part starts and what it is for, which amount is the
 * price, and which lines tell a past client's story.
 *
 * It only points at lines and copies words. Each thing is looked up in the file first: a name, an amount or a word that does not stand
 * there counts for nothing, and what is missing or can't be right stays as the rules have it. The template is then made by the rules'
 * own code (template.ts) with those answers in hand, and its last look for the old client's names goes over every word again.
 *
 * What no answer can do: put in a word that is not in the file, drop a clause of a contract, or bring back a name. Pure.
 */
import { calm, isCaps, timed, words } from "./doc";
import { CONDITION, blanked, tally, weigh, whole, type Around, type Look, type Tally, type Weighed } from "./facts";
import { PARTS, type Part } from "./kinds";
import { SHORTHAND, canList, canName, isRole, namesIn, type OwnNames, type Where } from "./names";
import { coinsIn, dollarOf, pricesOf, type PriceChoice, type PriceRead, type Priced } from "./price";
import { SECTIONS_MOST, STEP_WORD, bare, clauseNo, keepsNumbers, labelText, titled, type Flow, type Section } from "./sections";
import { storiesOf, type Story } from "./stories";
import { groupsOf } from "./groups";
import { CALLED, sentences, templateOf, type Second, type TemplateDoc, type TemplatePart, type TemplateRead } from "./template";
import { CONTACT, type Unit } from "./units";
import { isFirstName, isTool, isWord } from "./vocab";
import { wordsToNumber } from "../p3/money";
import { choiceWords } from "../p3/priceSay";

/** What a name is that belongs to the old client's story and is not the client's own. */
export const NAMED = ["person", "company", "place", "product"] as const;
type Named = (typeof NAMED)[number];
/** What an amount buys. */
export const PER = ["month", "week", "day", "hour", "quarter", "year", "once", "all", "revenue", "company"] as const;
type Per = (typeof PER)[number];
/** What a word that comes out was, and the blank that stands in its place. */
const BLANK_FOR = { person: "[name]", company: "[name]", place: "[place]", product: "[your tool]", number: "[number]", date: "[date]", fact: "[detail]" } as const;
type What = keyof typeof BLANK_FOR;

/** One uploaded file as templateOf takes it, with the lines it was cut from. */
export interface FileRead {
  doc: TemplateDoc & { flow: Flow };
  own?: OwnNames;
  client?: string | null;
}
/** The lines one request asked about, and what came back for them. Null: nothing that can be used. */
export interface Answered {
  from: number;
  to: number;
  answer: unknown;
}

/* ---------- words found in the file ---------- */

/** The same words with other quotes, dashes and spaces, one letter for one: places in them stay the same. */
const plain = (s: string): string => s.replace(/[’‘ʼ`´]/g, "'").replace(/[“”„]/g, '"').replace(/[‐‑‒–—−]/g, "-").replace(/[\s\u0000-\u001f\u007f-\u009f\ue000-\uf8ff]/g, " ");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const flat = (s: string): string => s.toLowerCase().replace(/[^\p{L}\d]/gu, "");
const HOLE = /\[[^[\]\n]{1,80}\]/g;
const ownWords = (s: string): number => words(s.replace(HOLE, " ")).filter((w) => /\p{L}|\d/u.test(w)).length;
interface Span {
  from: number;
  to: number;
}
/** Where copied words stand in a line, letter for letter, as whole words: "500" is no word of "1,500". */
function placesOf(line: string, copied: string, flags = "gu"): Span[] {
  const w = plain(copied).trim();
  if (!/[\p{L}\d]/u.test(w)) return [];
  return [...plain(line).matchAll(new RegExp(`(?<![\\p{L}\\d]|\\d[.,])${esc(w)}(?![\\p{L}\\d]|[.,]\\d)`, flags))].map((m) => ({ from: m.index, to: m.index + m[0].length }));
}
/** The file's own words for copied ones, or "" when no line holds them. */
function standing(lines: readonly string[], copied: string): string {
  for (const l of lines) {
    const at = placesOf(l, copied)[0];
    if (at) return l.slice(at.from, at.to);
  }
  return "";
}

/* ---------- the answers, each thing checked ---------- */

type Mark = { is: "own" | "theirs" } | { is: "blank"; words: { text: string; what: What }[] };
interface PartAt {
  first: number;
  /** The line that is its title, or 0. */
  title: number;
  is: Part | "skip";
}
interface Read {
  names: string[];
  people: string[];
  others: { text: string; is: Named }[];
  /** Lines where one of those names is only a word there. */
  everyday: Map<number, string[]>;
  marks: Map<number, Mark>;
  /** Null: they can't be right, so the rules' own parts stand. */
  parts: PartAt[] | null;
  /** What each request says of the price. */
  offers: Offer[][];
  /** The shares among them ("8% of new revenue"): the price of that one job, wherever it is said. */
  shares: number[];
  /** Each says the file gives no price. */
  free: boolean;
  stories: (Span & { name: string })[] | null;
  /** What the paper calls the client from then on, when it says more than "the Client" and one of its lines had to be blanked for it: "the Plant". */
  called: string[];
}

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {});
const list = (x: unknown, most: number): unknown[] => (Array.isArray(x) ? x.slice(0, most) : []);
const str = (x: unknown, most = 300): string => (typeof x === "string" && x.length <= most ? x.trim() : "");
const int = (x: unknown): number => (typeof x === "number" && Number.isInteger(x) ? x : -1);

/** The most names of a kind, and words of one line, that are looked at in an answer. */
const NAMES_READ = 80;
const WORDS_READ = 12;
const MARK = /^\s*#?(\d{1,4})(?:\s*(?:-|–|—|to)\s*(\d{1,4}))?\s*[:.,)]?\s*(own|theirs|blank)\b[\s:,-]*([\s\S]*)$/i;
const RANK = { own: 0, blank: 1, theirs: 2 } as const;
/** Two marks on one line: the stricter one counts, and two sets of words to blank are one. */
const stricter = (a: Mark, b: Mark): Mark => (a.is === "blank" && b.is === "blank" ? { is: "blank", words: [...a.words, ...b.words] } : RANK[a.is] >= RANK[b.is] ? a : b);
/** "six = number; the night shift = fact". Null when it can't be read. */
function wordsOf(s: string): { text: string; what: What }[] | null {
  const out: { text: string; what: What }[] = [];
  for (const piece of s.split(";").slice(0, WORDS_READ)) {
    if (!piece.trim()) continue;
    const m = piece.match(/^([\s\S]+?)\s*=\s*([a-z]+)\s*\.?\s*$/i);
    const text = (m ? m[1] : piece).trim().replace(/^["“](.*)["”]$/, "$1");
    const what = (m?.[2].toLowerCase() ?? "fact") as What;
    if (!text || !Object.prototype.hasOwnProperty.call(BLANK_FOR, what)) return null;
    out.push({ text, what });
  }
  return out.length ? out : null;
}

/** What the answers say, as far as the file bears them out. Null when none of it can be used. */
function readOf(units: readonly Unit[], edges: readonly string[], asked: readonly Answered[], own: OwnNames | undefined, told: readonly (string | null | undefined)[] = []): Read | null {
  const came = asked.filter((x) => x.answer && typeof x.answer === "object");
  if (!came.length) return null;
  const lines = [...units.map((u) => u.text), ...edges];
  const mine = [...(own?.people ?? []), ...(own?.firms ?? [])].map((x) => x.toLowerCase()).filter(Boolean);
  const isMine = (x: string) => mine.some((o) => o === x.toLowerCase() || o.startsWith(`${x.toLowerCase()} `) || x.toLowerCase().startsWith(`${o} `));
  /** A name counts when it stands in the file, can be one, and is not the writer's. In small letters only when it is no ordinary word. */
  const name = (x: unknown): string[] => {
    const t = str(x, 80);
    const at = t && !t.includes(CONTACT) ? standing(lines, t) : "";
    return at && canList(at, lines) && !isMine(at) && (/[\p{Lu}\d]/u.test(at) || at.split(/[^\p{L}\d]+/u).some((w) => w.length > 2 && !isWord(w))) ? [at] : [];
  };
  const once = (xs: string[]) => [...new Set(xs)].slice(0, NAMES_READ);
  const clients = came.map((x) => obj(obj(x.answer).client));
  const names = once(clients.flatMap((c) => list(c.names, NAMES_READ).flatMap(name)));
  const people = once(clients.flatMap((c) => list(c.people, NAMES_READ).flatMap(name))).filter((x) => !names.includes(x) && !isRole(x) && !isRole(x, true));
  const others: Read["others"] = [];
  for (const o of clients.flatMap((c) => list(c.others, NAMES_READ).map(obj))) {
    // "Level 3" can be what the client calls one of its classes, though the words name nobody.
    const plainly = str(o.text, 40);
    const [text] = name(o.text).concat(/^\p{Lu}[\p{L}'’-]+ \d{1,4}$/u.test(plainly) && !STEP_WORD.test(plainly) ? [standing(lines, plainly)].filter(Boolean) : []);
    // A role is nobody's name. A firm can be called like one ("Growth Leaders"), so a company it lists stays one.
    if (text && NAMED.includes(o.is as Named) && (o.is === "company" || !isRole(text)) && !names.includes(text) && !people.includes(text) && !others.some((x) => x.text === text)) others.push({ text, is: o.is as Named });
  }
  const everyday: Read["everyday"] = new Map();
  for (const e of clients.flatMap((c) => list(c.everyday, NAMES_READ).map(obj))) {
    const [n, word] = [int(e.n), str(e.word, 40)];
    if (units[n - 1] && word && placesOf(units[n - 1].text, word).length) everyday.set(n, [...(everyday.get(n) ?? []), word]);
  }

  const marks: Read["marks"] = new Map();
  for (const { from, to, answer } of came) {
    for (const raw of list(obj(answer).lines, (to - from + 1) * 2)) {
      const m = str(raw, 2_000).match(MARK);
      if (!m) continue;
      const [a, b] = [Number(m[1]), Number(m[2] ?? m[1])];
      const is = m[3].toLowerCase() as Mark["is"];
      const said = is === "blank" ? wordsOf(m[4]) : null;
      if (a < from || b > to || b < a || (is === "blank" && !said)) continue;
      const mark: Mark = is === "blank" ? { is, words: said! } : { is };
      for (let n = a; n <= b; n++) marks.set(n, marks.has(n) ? stricter(marks.get(n)!, mark) : mark);
    }
  }
  // Whoever finds nothing of the old client in a whole proposal did not read it, or did as the file told them. That no line names the
  // client can be true: many a proposal says it in its file name only. One that names somebody no line knows read something else.
  const claims = clients.some((c) => !Array.isArray(c.names) || c.names.some((x) => !told.some((y) => y && flat(y) === flat(str(x)))));
  if (!names.length && claims) return null;
  if (![...marks.values()].some((m) => m.is !== "own")) return null;

  const whole = came.length === asked.length;
  const offers = came.map((x) => offersIn(units, obj(x.answer).prices));
  return {
    names,
    called: [...new Set(names.flatMap((x) => lines.flatMap((l) => placesOf(l, x).flatMap((p) => /^[^()“"]{0,60}\([^()“"]{0,24}[“"](?:[Tt]he\s+)?(\p{Lu}[\p{L}'’ -]{2,30})[”"]/u.exec(l.slice(p.to))?.[1] ?? []))))].filter((x) => !EITHER_SIDE.test(x) && [...marks.values()].some((m) => m.is === "blank" && m.words.some((w) => flat(w.text).replace(/^the/, "") === flat(x)))),
    people,
    others,
    everyday,
    marks,
    parts: whole ? partsIn(units, came) : null,
    offers,
    shares: [...new Set(offers.flat().flatMap((o) => (o.price.share ? [o.price.share.pct] : [])))],
    free: whole && came.every((x) => Array.isArray(obj(x.answer).prices) && !list(obj(x.answer).prices, 1).length),
    stories: whole
      ? apart(
          came.flatMap(({ from, to, answer }) =>
            list(obj(answer).stories, 24).flatMap((x) => {
              const s = obj(x);
              const [first, last] = [int(s.first), int(s.last)];
              // One that goes on past the lines this request was asked about is still one story.
              return first >= from && first <= to && last >= first && last <= units.length ? [{ name: standing(lines, str(s.name, 120)), from: first, to: last }] : [];
            }),
          ),
        )
      : null,
  };
}

/** Stories in their order, each line in one of them only. */
function apart(all: (Span & { name: string })[]): (Span & { name: string })[] {
  const out: (Span & { name: string })[] = [];
  for (const s of [...all].sort((a, b) => a.from - b.from || b.to - a.to)) {
    const before = out.at(-1);
    if (before && s.from <= before.to) {
      if (s.to <= before.to) continue;
      if (s.name === before.name) {
        before.to = s.to;
        continue;
      }
      before.to = s.from - 1;
    }
    out.push({ ...s });
  }
  return out;
}

/** Where each part starts, in order. What one request began, the next goes on with. */
function partsIn(units: readonly Unit[], came: readonly Answered[]): PartAt[] | null {
  const all: PartAt[] = [];
  for (const { from, to, answer } of came) {
    const said = list(obj(answer).parts, 200)
      .map(obj)
      .map((p) => ({ first: int(p.first), title: int(p.title), is: p.is as PartAt["is"] }))
      .filter((p) => (p.is === "skip" || PARTS.includes(p.is as Part)) && p.first >= 1 && p.first <= to)
      // The part a request opens in the middle of began in the one before.
      .map((p) => (p.first < from ? { ...p, first: from, title: 0 } : p))
      // A title a line or two over where the part is said to start belongs to it.
      .map((p) => (p.title >= from && p.title < p.first && p.first - p.title <= 2 ? { ...p, first: p.title } : p))
      .sort((a, b) => a.first - b.first);
    for (const p of said) {
      const before = all.at(-1);
      if (before && p.first <= before.first) continue;
      if (before && before.is !== "skip" && from > 1 && p.first === from && p.title < from) continue;
      all.push({ ...p, title: p.title >= p.first && p.title <= p.first + 3 ? p.title : 0 });
    }
  }
  const real = all.filter((p) => p.is !== "skip").length;
  return real >= Math.min(3, Math.ceil(units.length / 12)) && real < SECTIONS_MOST ? all : null;
}

/** "I joined a paint maker as its third hire", "We have run ...": someone's own years. */
const OWN_YEARS = /^(?:(?:before that|since then|earlier),?\s+)?(?:I|we)(?:['’]ve|\s+have)?\s+(?:also\s+)?(?:was|were|been|ran|run|led|spent|started|founded|worked|trained|built|held|joined)\b/i;
/**
 * After the last past client, a letter may go on about the writer without a word of warning. The stories fill the part they stand in, so
 * those lines get a part of their own.
 */
function withYears(units: readonly Unit[], parts: readonly PartAt[], read: Pick<Read, "marks" | "stories">): PartAt[] {
  return parts.flatMap((p, i) => {
    const last = (parts[i + 1]?.first ?? units.length + 1) - 1;
    const told = p.is === "proof" ? (read.stories ?? []).filter((s) => s.from >= p.first && s.to <= last) : [];
    if (!told.length) return [p];
    const from = Math.max(...told.map((s) => s.to)) + 1;
    const mine = units.slice(from - 1, last).filter((u) => u.kind !== "head" && (read.marks.get(u.n)?.is ?? "theirs") !== "theirs");
    if (!mine.some((u) => OWN_YEARS.test(u.text)) || mine.reduce((n, u) => n + words(u.text).length, 0) < 12) return [p];
    return [p, { first: from, title: units[from - 1].kind === "head" ? from : 0, is: "person" as const }];
  });
}

/* ---------- the file cut again, by those parts ---------- */

interface Cut {
  section: Section;
  part: Part;
  units: readonly Unit[];
  /** Those of them that are neither its title nor the small label over it. */
  under: readonly Unit[];
}
/** Lines as a part's body holds them: a paragraph, an item or a row each. */
function bodyOf(units: readonly Unit[], part?: Part, numbered = keepsNumbers(units.map((u) => u.text), true)): string {
  const rows: { text: string; u: Unit }[] = [];
  let n = -1;
  for (const u of units) {
    const last = rows.at(-1);
    if (u.more && u.n === n + 1 && last) last.text += /^[,.;:)!?]/.test(u.text) ? u.text : ` ${u.text}`;
    else if (u.text) rows.push({ text: u.text, u });
    n = u.n;
  }
  const head = (i: number) => rows[i]?.u.kind === "head";
  const same = (i: number, k: number) => head(i) && head(k) && rows[i].u.style === rows[k].u.style;
  return rows
    .map(({ text, u }, i) => {
      if (u.kind !== "head") return `${u.kind === "item" ? "- " : ""}${text}`;
      // On a slide every line can be a large one: one after the other in the same letters, or with nothing under it, it is what the part says.
      // "OUR USUAL / CHOICE" over a package is a badge, and nothing it holds.
      const listed = (same(i, i - 1) || same(i, i + 1)) && !(part === "price" && isCaps(text) && words(text).length <= 4);
      return listed || i === rows.length - 1 ? `${listed ? "- " : ""}${text}` : `## ${titled(text, numbered)}`;
    })
    .filter((l) => l !== "## ")
    .join("\n");
}
/** A title, and what goes on in the same line: "In brief. The books can wait, and this is the reason." */
function titleIn(text: string): { title: string; rest: string } {
  const t = bare(text);
  const cut = t.match(words(t).length > 14 ? /^(.{3,90}?)(?:[.:?!]|\s[–—-])\s+(?=\S)/ : /^(.{3,60}?)\.\s+(?=\S)/);
  const rest = cut ? t.slice(cut[0].length) : "";
  if (cut && words(cut[1]).length <= 10 && words(rest).length >= 5) return { title: cut[1], rest };
  return t.length <= 120 ? { title: t, rest: "" } : { title: "", rest: t };
}
function cutBy(units: readonly Unit[], parts: readonly PartAt[]): Cut[] {
  const out: Cut[] = [];
  // Lines before the first part are the front page.
  const numbered = keepsNumbers(units.map((u) => u.text));
  const all: PartAt[] = parts[0]?.first > 1 ? [{ first: 1, title: 0, is: "cover" }, ...parts] : [...parts];
  all.forEach((p, i) => {
    if (p.is === "skip") return;
    const mine = units.slice(p.first - 1, (all[i + 1]?.first ?? units.length + 1) - 1);
    if (!mine.length) return;
    const page = mine[0].page;
    const at = p.title ? p.title - p.first : -1;
    // The front page has no title of its own: its words say whose proposal it is.
    if (!mine[at] || (!out.length && p.is === "cover")) return void out.push({ section: { title: "", body: bodyOf(mine, p.is, numbered || undefined), page }, part: p.is, units: mine, under: mine });
    // A title that broke in two is one.
    let end = at + 1;
    while (mine[end]?.more) end++;
    const raw = bodyOf(mine.slice(at, end), undefined, true).replace(/^(?:## |- )/, "");
    const { title, rest } = titleIn(raw);
    const no = numbered ? clauseNo(raw) : "";
    const body1 = (us: readonly Unit[]) => bodyOf(us, p.is as Part, numbered || undefined);
    const over = at > 0 && words(mine[at - 1].text).length <= 8 && !/[.;,]$/.test(mine[at - 1].text) ? labelText(mine[at - 1].text) : "";
    const [front, back] = [mine.slice(0, over ? at - 1 : at), mine.slice(end)];
    const body = [body1(front), rest, body1(back)].filter(Boolean).join("\n");
    out.push({ section: { title: calm(title).slice(0, 120), body, page, ...(over ? { label: over } : {}), ...(no ? { no } : {}) }, part: p.is, units: mine, under: [...front, ...back] });
  });
  return out;
}
/** What the writer says beside the past work they tell of ("Ask any of them how it went."), by the part it stands in. */
function besideThem(cuts: readonly Cut[], read: Pick<Read, "marks" | "stories">): Map<number, string[]> {
  const told = (n: number) => (read.stories ?? []).some((s) => n >= s.from && n <= s.to);
  return new Map(
    cuts.flatMap((c, i): [number, string[]][] => {
      const left = c.part === "proof" ? c.under.filter((u) => u.kind !== "head" && !told(u.n) && read.marks.get(u.n)?.is !== "theirs") : [];
      // "Yep." after a story says nothing without it.
      const rest = left.filter((u) => words(u.text).length >= 3 || left.some((x) => x.n === u.n - 1));
      return rest.length ? [[i, bodyOf(rest).split("\n")]] : [];
    }),
  );
}

/* ---------- a line and its mark ---------- */

type Finder = (raw: string, from: number) => { units: Unit[]; to: number } | null;
/** Finds which numbered lines some words of the template were, going on from where the last ones stood. */
function finder(units: readonly Unit[]): Finder {
  let all = "";
  const starts = new Set<number>();
  const spans = units.map((u) => {
    const from = all.length;
    const t = flat(u.text);
    all += t;
    // "2. The work" is also found by "The work".
    const short = flat(bare(u.text));
    starts.add(from);
    if (short && t.endsWith(short)) starts.add(all.length - short.length);
    return { u, from, to: all.length };
  });
  /** A line further on than this is no longer the next one. */
  const NEAR = 1_200;
  return (raw, from) => {
    const x = flat(raw);
    if (!x) return null;
    const next = (at: number): number => {
      const first = all.indexOf(x, at);
      // A word or two may stand inside another line as well: where a line starts with them is the place.
      if (first < 0 || starts.has(first) || x.length >= 24) return first;
      for (let i = first; i >= 0 && i < first + NEAR; i = all.indexOf(x, i + 1)) if (starts.has(i)) return i;
      return x.length < 4 ? -1 : first;
    };
    const on = next(from);
    const at = on >= 0 ? on : next(0);
    return at < 0 ? null : { units: spans.filter((s) => s.from < at + x.length && s.to > at).map((s) => s.u), to: at + x.length };
  };
}

/** An everyday word at the start of a sentence that is also a name of the client's ("Grant a day off"): it goes through in small letters behind this mark. */
const SMALL = "\uFDD0";
const big = (s: string): string => s.replace(/\uFDD0(\p{L})/gu, (_m, c: string) => c.toUpperCase()).replace(/\uFDD0/g, "");
/** What stands behind a person's name: "Grant keeps the rota", "Will, who", "Mark's". */
const PERSON_NEXT = /^(?:['’‘ʼ]s?(?!\p{L})|\s*,|\s*[.!?](?:\s|$)|\s+(?:and|or|will|can|is|has|had|was|says?|said|to|who)\b|\s+(?!(?:this|us|its)\b)\p{Ll}+[^s\P{Ll}]s\b)/u;
/** "Will it cost more?", "Grant each manager a seat": nobody's name. */
const WORD_NEXT = /^\s+(?:it|this|that|these|those|the|an?|your|our|my|their|its|each|every|all|any|both|we|you|they|there|i|them|us|me|no|one|two|three)\b/i;
function everydayIn(raw: string, said: readonly string[], titled: boolean): string {
  const opens = (at: number) => /(?:^|[.!?:;|(“"\n]|\s[–—-])\s*(?:\d{1,2}[.)]\s*)?$/.test(raw.slice(0, at));
  const spots = new Set<number>();
  for (const w of said) if (isWord(w)) for (const p of placesOf(raw, w)) if ((opens(p.from) || titled) && !PERSON_NEXT.test(raw.slice(p.to))) spots.add(p.from);
  for (const m of raw.matchAll(/(?<![\p{L}\d'’])\p{Lu}\p{Ll}+(?![\p{L}\d'’-])/gu)) {
    const next = raw.slice(m.index + m[0].length);
    if (isWord(m[0]) && isFirstName(m[0]) && opens(m.index) && (WORD_NEXT.test(next) || (/^(?:Will|May)$/.test(m[0]) && /^\s+[^,.!?]*\?/.test(next)))) spots.add(m.index);
  }
  return [...spots].sort((a, b) => b - a).reduce((s, at) => `${s.slice(0, at)}${SMALL}${s[at].toLowerCase()}${s.slice(at + 1)}`, raw);
}

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December|(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\.?)";
const DAY = "\\d{1,2}(?:st|nd|rd|th)?(?![\\d,.]*\\d)";
/** A day of a month: in a life it is no year of theirs, but when someone was free for the old client. */
const DAY_OF = new RegExp(`(?<![\\p{L}\\d])(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,?\\s+)?(?:${MONTH}\\s+${DAY}|${DAY}\\s+(?:of\\s+)?${MONTH})(?:,?\\s+(?:19|20)\\d\\d)?(?![\\p{L}\\d])`, "gu");
/** "March 9, 4:15": the day and the hour are one blank. */
const HOUR_OF = new RegExp(`(?<![\\p{L}\\d])(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,?\\s+)?(?:${MONTH}\\s+${DAY}|${DAY}\\s+(?:of\\s+)?${MONTH})(?:,?\\s+(?:19|20)\\d\\d)?(?:,|\\s+at)?\\s+\\d{1,2}(?::\\d\\d(?:\\s*[ap]\\.?m\\b\\.?)?|\\s*[ap]\\.?m\\b\\.?)(?![\\p{L}\\d])`, "giu");
/** "A place opens up in March", "we could begin on the 1st": true of that one time. "On the 1st of each month" is a rule. */
const THEN = new RegExp(`(?<=\\b(?:free|open|opens|opens up|available|start|starts|begin|begins) (?:(?:again|up) )?(?:in|from|on|by) )(?:(?:early|mid|late)[ -])?${MONTH}(?!,?\\s*\\d|[\\p{L}\\d])|(?<=\\b(?:start|starts|begin|begins|meet|talk|speak|free) on )the \\d{1,2}(?:st|nd|rd|th)\\b(?!\\s+(?:of\\s+(?:each|every|the)|day|business|working)\\b)`, "gu");
/** "September and October", "March to May", or a line that is only "November": which months the job ran. */
const MONTHS_ON = new RegExp(`(?<![\\p{L}\\d])(?:(?:early|mid|late)[ -])?${MONTH}(?:\\s*(?:,|to|and|through|until|&|[-–—])\\s*(?:(?:early|mid|late)[ -])?${MONTH})+(?!\\s*\\d|[\\p{L}\\d])|^${MONTH}(?=[:.]?$)`, "gu");
/** A version, and the last digits of an account. */
const SERIAL = /\bv\d{1,4}\.\d+\.\d+\b|(?<=\bending (?:in )?)\d{3,}\b/g;
const NO_NAME = new RegExp(`(?<![\\p{L}\\d])(?:${SHORTHAND})(?![\\p{L}\\d])`, "gu");
/** The year in a law's name. */
const OF_LAW = /(?<=\b(?:Act|Code|Law|Regulations?|Directive) (?:of )?)(?:19|20)\d\d(?!\d)/gu;
/** Written large in the middle of a sentence, "May" and "March" are months: "I can keep May open". */
const LARGE_MONTH = /(?<=[\p{Ll},] )(?:March|May)(?! (?:\p{Lu}|\d)|[\p{L}\d])/gu;

/** Words that bind: among the terms, a line with one of them reads like a rule, and a rule is never dropped, only blanked. */
const BINDS =
  /\b(?:shall|must|may not|agrees?|agreed|agreement|due|within|notices?|liab\w+|laws?|courts?|pay(?:s|able|ments?)?|paid|invoices?|billed|rights?|own(?:s|ed|ership)|(?:is|are|stays?|remains?) (?:still )?(?:yours|mine|ours|private)|confiden\w*|terminat\w+|cancel\w*|refund\w*|insur\w*|in writing|signed|either (?:side|party|of us)|neither)\b/i;
const BLANKS = [...new Set<string>([...Object.values(BLANK_FOR), "[client contact]"])];
/** "Both", "each", "or": a word like these tells nobody anything, so it is no blank by itself, and none at either end of one. */
const TELLS_NOTHING = "(?:both|either|neither|each|all|every|any|some|and|or|but|the|an?|of|to|in|on|at|by|for|from|with|that|this|it|he|she|him|his|hers?|they|them|theirs?|you|your|we|our|done|thanks)";
const sayingNothing = new RegExp(`^${TELLS_NOTHING}(?:[\\s,]+${TELLS_NOTHING})*$`, "i");
/** "the co-op or": the words to blank without what only ties them to the rest. */
const trimmed = (s: string): string => s.replace(/^(?:and|or|but)\s+|[\s,]+(?:and|or|but)$|[\s,;:]+$/gi, "").replace(/^(?:(?:to|for|with|by|at|from|of)\s+)(?=\S)/i, "").trim();
const SIDE_BY_SIDE = new RegExp(`(?:${["[client]", ...BLANKS].map(esc).join("|")})(?:(?:\\s*[,/&]|\\s+(?:and|or)\\b)*\\s*(?:(?:the|an?)\\s+)?(?:${["[client]", ...BLANKS].map(esc).join("|")}))+`, "g");
/** Blanks side by side are one to fill. The client's own fills itself. */
const joined = (s: string): string =>
  s.replace(SIDE_BY_SIDE, (all, at: number) => {
    // "After [detail], [client] may stop": what opens the sentence says when, and is no part of a list.
    const opens = /^\[detail\]\s*,\s*/.exec(all)?.[0];
    if (opens && /(?:^|[\n.!?])\s*(?:- )?(?:\p{Lu}[^\n.!?,[\]]{0,40})?$/u.test(s.slice(0, at))) return `[detail], ${joined(all.slice(opens.length))}`;
    // "Tran Advisory gives [client] [detail]": the client's own stays, and what is beside it is one.
    const own = /^\[client\](?!$)/.test(all) ? "[client]" : "";
    const rest = all.slice(own.length);
    const kinds = [...new Set(rest.match(HOLE))].filter((k) => !own || k !== "[client]");
    if (own && !kinds.length) return own;
    const one = kinds.length === 1 ? kinds[0] : (kinds.find((k) => k.startsWith("[client")) ?? "[detail]");
    return `${own}${own ? (/^[^[]*/.exec(rest)?.[0] ?? " ") : "\uFDD3"}${one}`;
    // "For both [name] and [name]" is for one now.
  }).replace(/\b(?:both|either|neither|between)\s+(?:the\s+)?\uFDD3/gi, (m) => (/^between/i.test(m) ? m : "")).replace(/\uFDD3/g, "");
/** Words that tie a clause to the rest: "so they stop resting only with", "where [name] is still new". */
const TIES = /^(?:so|because|since|where|though|although|as|which|who|whose|whom|that|like|than|now)\b/i;
/** Those that only give a reason: with it gone the promise is the same. */
const REASON_TIE = /^(?:so|because|though|although)\b/i;
/** A condition stays where it stands, and what it speaks of is the blank: "unless [detail]". */
const WHEN = "(?:only (?:when|if|after|once)|as (?:long|soon) as|provided(?: that)?|except(?: for| when| if)?|subject to|in case|unless|if|after|once|until|till|before|when|whenever)";
const WHEN_OPENS = new RegExp(`^(?:(?:and|or|but)\\s+)?${WHEN}\\s+(?=\\S)`, "i");
/** What opens a sentence and binds nobody. */
const IDLE = /^(?:for once|because|as (?:agreed|discussed|promised|planned|you know))\b/i;
const HOLED = "(?:\\uFDD1.\\uFDD2|\\[[^\\]\\n]+\\])";
const HOLED_ON = `(?:(?:\\s*[,/&]|\\s+(?:and|or)\\b)*\\s*(?:(?:the|an?)\\s+)?${HOLED})`;
const CLAUSE_ENDS = "(?=\\s*(?:[.,;:!?)]|$))";
const CLAUSE_END = new RegExp(`^${CLAUSE_ENDS}`);
/** "where [client contact]", when what was said of them came out too: the tie holds nothing anymore. */
const EMPTIED = new RegExp(`(^|[\\s,]+)(so|because|where|though|although|which|who|whose)\\s+(${HOLED}${HOLED_ON}*)${CLAUSE_ENDS}`, "giu");
/** "unless [client contact] [detail]" is one blank. What follows a comma is the promise itself: "After [detail], [client] may stop". */
const WHEN_HOLED = new RegExp(`\\b(${WHEN})\\s+(${HOLED}(?:(?:\\s+(?:and|or|the|an?)\\b)*\\s*${HOLED})+)`, "giu");
/** The first letter of a sentence whose opening came out. */
const opened = (s: string): string => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
/** What stands for a clause with hardly a word left in it but its blanks. */
const WHOLE_CLAUSE = "[what you agree here]";
/** Its number, and its name in capitals: "7. TOOLS. ". */
const CLAUSE_OPENS = /^\s*\d{1,2}(?:\.\d{1,2})*[.)]?\s+(?:\p{Lu}[\p{Lu} &-]{2,40}[.:]\s+)?/u;
/** What a contract calls either side, or its own papers: the same for every client. */
const EITHER_SIDE = /^(?:the\s+)?(?:clients?|company|customer|consultant|contractor|provider|advis[eo]r|part(?:y|ies)|services?|agreement|deliverables?|effective date)$/i;
/** "Within 30 days", "14 days of notice": how the writer works with anyone. */
const NOTICE = /\b(?:notice|invoices?|unpaid|overdue|late|due|cure|remed\w+|dispute|terminat\w+|cancel\w*)\b/i;
const SPAN = /^(?:\w+[ -]?)?(?:\(?\d{1,3}\)?|ten|fourteen|fifteen|thirty|forty[ -]five|sixty|ninety)\)?(?:[ -](?:calendar |business |working )?(?:days?|hours?|months?))?$/i;

/** One line of the file, its mark, and what the rules make of what is left. Undefined: the rules decide alone. */
function settle(raw: string, mark: Mark, units: readonly Unit[], read: Read, a: Around, kind: Parameters<Look>[1], where: Where, count: Tally, clause = false): Weighed | null | undefined {
  const bound = clause || (kind !== "title" && (a.part === "agreement" || ((a.part === "terms" || a.part === "price") && BINDS.test(raw))));
  // A rule on paying that it calls the client's: the rules know one when they see it.
  if (mark.is === "theirs" && bound && a.part === "price") return undefined;
  if (mark.is === "theirs" && !bound) {
    const w = weigh(raw, a, count, where);
    return w && { gone: "gone" in w ? { ...w.gone, why: "fact" } : { text: w.text, names: [], why: "fact" } };
  }
  // What comes out stands as a mark no rule looks into, until the rules have weighed the rest.
  const holes: string[] = [];
  let t = everydayIn(raw, units.flatMap((u) => read.everyday.get(u.n) ?? []), where.titled);
  const hole = (says: string) => `\uFDD1${String.fromCharCode(0xe010 + holes.push(says) - 1)}\uFDD2`;
  /** `as`: the blank, or nothing to hold the words as they are. */
  const put = (at: readonly Span[], as?: string) => [...at].reverse().forEach((p) => (t = `${t.slice(0, p.from)}${hole(as ?? t.slice(p.from, p.to))}${t.slice(p.to)}`));
  const cut = (copied: string, blank: string): boolean => {
    const at = [placesOf(t, copied), placesOf(t, copied, "giu")].find((x) => x.length) ?? [];
    put(at, blank);
    return at.length > 0;
  };
  /** Names the rules see here on their own. What they take out stays out, also when only one half of a pair is known. */
  const alone = kind === "title" ? [] : a.names.strange(t, where).map((h) => h.text.replace(/['’‘ʼ]s?$/, ""));
  for (const x of kind === "title" ? [] : read.called) {
    t = t.replace(new RegExp(`\\s*\\([^()“"]{0,24}[“"](?:the\\s+)?${esc(x)}[”"]\\s*\\)`, "giu"), "");
    put(placesOf(t, `the ${x}`, "giu").filter((p) => /\p{Lu}/u.test(t.slice(p.from + 1, p.to))), "[client]");
    put(placesOf(t, x), "[client]");
  }
  /** Holes for a fact, those of them that tied a clause to the rest, and those that only gave a reason. A clause with a condition in it is never only that. */
  const [facts, ties, reasons] = [new Set<string>(), new Set<string>(), new Set<string>()];
  let dropped = false;
  const loose = kind !== "title" && !bound && !where.legal;
  // "For once, ...": what opens a sentence and binds nobody goes with its comma. The sentence stands without it.
  if (mark.is === "blank" && loose) for (const w of mark.words) {
    const x = w.text.replace(/[\s,]+$/, "");
    const rest = w.what === "fact" && IDLE.test(x) && !CONDITION.test(x) && placesOf(t, x)[0]?.from === 0 ? /^\s*,\s*(?=\S)/.exec(t.slice(x.length)) : null;
    if (!rest || words(t.slice(x.length + rest[0].length)).length < 4) continue;
    t = opened(t.slice(x.length + rest[0].length));
    dropped = true;
  }
  const named = new Set([...a.names.companies, ...a.names.people, ...a.names.contact, ...a.names.others].map((x) => flat(x)));
  for (const { text, what, was } of mark.is === "blank" ? mark.words.map((w) => ({ ...w, text: trimmed(w.text.replace(WHEN_OPENS, "")), was: w.text })).filter((w) => !sayingNothing.test(w.text) && !(w.what === "person" && isRole(w.text)) && !(bound && a.part !== "price" && (EITHER_SIDE.test(w.text) || (w.what === "number" && SPAN.test(w.text) && NOTICE.test(raw))))).sort((x, y) => y.text.length - x.text.length) : []) {
    // A name, an amount or a date: the rules blank it by themselves, or know it for the member's own rate.
    if (named.has(flat(text.replace(/['’‘ʼ]s$/, ""))) || !/[\p{L}\d]/u.test(blanked(text, a, tally()).replace(HOLE, " "))) continue;
    // Said of this line and standing in none of it: what it was about is not known, so the rules decide.
    // "Both owners": people of the client's, without a name.
    if (read.called.some((x) => flat(text).replace(/^the/, "") === flat(x))) continue;
    const n = holes.length;
    const done = cut(text, what === "person" && (!/\p{Lu}/u.test(text) || isRole(words(text).at(-1) ?? "")) ? "[client contact]" : BLANK_FOR[what]);
    if (done && what === "fact") for (let i = n; i < holes.length; i++) {
      const c = String.fromCharCode(0xe010 + i);
      facts.add(c);
      if (TIES.test(was) && words(was).length > 2) ties.add(c);
      if (!CONDITION.test(was)) reasons.add(c);
    }
    if (!done && !dropped && !units.some((u) => placesOf(u.text, text, "giu").length)) return undefined;
  }
  const swap = (re: RegExp, blank: string) => (t = t.replace(re, () => hole(blank)));
  for (const re of a.part === "person" || a.part === "about" ? [HOUR_OF, DAY_OF, THEN, LARGE_MONTH] : [HOUR_OF, MONTHS_ON, THEN, LARGE_MONTH]) swap(re, "[date]");
  swap(SERIAL, "[number]");
  // "SOC 2 Type II", "Ref", "PS", "the Companies Act 2006": written like a name or a date of theirs, and neither.
  t = t.replace(NO_NAME, (m) => (named.has(flat(m)) ? m : hole(m))).replace(OF_LAW, (m) => hole(m));
  // "I work through Tran Advisory Ltd. Larkfield is no small company": the writer's own firm, whatever stands next to it.
  for (const x of [...a.names.own.firms, ...a.names.own.people].filter((x) => x.length > 3 && /\s/.test(x)).sort((x, y) => y.length - x.length)) put(placesOf(t, x));
  if (a.part !== "price") for (const pct of read.shares) swap(new RegExp(`(?<![\\d.,])${esc(String(pct))}\\s?(?:%|percent|per cent)`, "gi"), "[amount]");
  // Their bank, their suppliers, their towns. "Penhallow" alone still says "Penhallow Savings".
  const others = [...read.others, ...a.names.others.filter((x) => !read.others.some((o) => o.text === x)).map((x) => ({ text: x, is: read.others.find((o) => o.text.includes(x))?.is ?? ("company" as Named) }))];
  for (const o of others.sort((x, y) => y.text.length - x.text.length)) put(placesOf(t, o.text), BLANK_FOR[o.is]);
  // "Granite" for "Granite Paper": the short of a company's name, where a sentence has it with its capital.
  for (const o of read.others) {
    const short = o.is === "company" ? /^\p{Lu}[\p{L}'’-]+(?=\s+\p{Lu})/u.exec(o.text)?.[0] : undefined;
    if (short && !where.titled && canList(short)) put([...plain(t).matchAll(new RegExp(`(?<=[\\p{Ll},] )${esc(plain(short))}(?![\\p{L}\\d-]| \\p{Lu})`, "gu"))].map((m) => ({ from: m.index, to: m.index + m[0].length })), "[name]");
  }
  if (alone.length) {
    const now = a.names.strange(t, where).map((h) => h.text);
    for (const x of new Set(alone)) if (!now.some((y) => y.includes(x))) put(placesOf(t, x), "[name]");
  }
  const w = weigh(t, a, count, where);
  if (!w) return null;
  let s = "text" in w ? w.text : w.gone.text;
  if ("gone" in w && w.gone.names.length && w.gone.names.length === (s.match(/\[name\]/g) ?? []).length) {
    // The client's own people are "their contact", whoever else is a name to fill.
    const [who, names] = [new Set([...a.names.people, ...a.names.contact]), [...w.gone.names]];
    s = s.replace(/\[name\]/g, (b) => (who.has(names.shift()!) ? "[client contact]" : b));
  }
  // It was asked for the lines where such a name is only a word ("Grant a day off"). On any other line it is the person, also where a sentence starts with it.
  for (const nm of a.names.plain) for (const p of placesOf(s, nm).reverse()) s = `${s.slice(0, p.from)}[client contact]${s.slice(p.to)}`;
  // A reason that came out takes the names at its end with it. Any other clause is one blank with them, and a condition keeps its word: blanks glued to what
  // stands before them read like nothing, and a promise without its condition is another promise.
  const holesIn = (x: string) => [...x.matchAll(/\uFDD1(.)\uFDD2/gu)].map((m) => m[1]);
  const plainly = (x: string) => holesIn(x).some((c) => facts.has(c)) && !/\[(?:date|amount|number)\]/.test(x.replace(/\uFDD1(.)\uFDD2/gu, (_m, c: string) => holes[c.charCodeAt(0) - 0xe010] ?? ""));
  const goes = (x: string) => loose && holesIn(x).every((c) => !facts.has(c) || reasons.has(c));
  if (kind !== "title") s = s.replace(WHEN_HOLED, (all: string, when: string, blanks: string) => (plainly(blanks) ? `${when} [detail]` : all))
    .replace(new RegExp(`\\s*\\uFDD1(.)\\uFDD2${HOLED_ON}+`, "gu"), (all: string, c: string, at: number, line: string) => {
      if (!ties.has(c)) return all;
      if (!goes(all) || !CLAUSE_END.test(line.slice(at + all.length))) return " [detail]";
      dropped = true;
      return "";
    })
    .replace(EMPTIED, (all: string, before: string, tie: string, blanks: string) => {
      if (!plainly(blanks)) return all;
      if (!before || !REASON_TIE.test(tie) || !goes(blanks)) return `${before}${tie} [detail]`;
      dropped = true;
      return "";
    });
  if (dropped) s = opened(s.trim());
  s = joined(s.replace(/\uFDD1(.)\uFDD2/gu, (_m, c: string) => holes[c.charCodeAt(0) - 0xe010] ?? "")).replace(/\s{2,}/g, " ").trim();
  s = whole(raw, s);
  // Whatever came out in front, a sentence starts with a capital.
  if (/^\p{Lu}/u.test(raw)) s = opened(s);
  s = s.replace(/(?<=[\p{L}\d)\]]{2}[.!?]\s+)\p{Ll}(?=\p{L}* ?)/gu, (c, at: number) => (raw.includes(s.slice(Math.max(0, at - 5), at + 3)) ? c : c.toUpperCase()));
  // A clause it calls the client's: the names in it are blanked, and the rules say whether the rest stays.
  if (mark.is === "theirs" && "gone" in w) return { gone: { ...w.gone, text: big(s) } };
  // A title is said to the next client in large letters: with a blank in it, Merlin's own word stands there.
  if (kind === "title" && /\[(?!(?:client|date)\])[^\]]+\]/.test(s)) return { gone: { text: big(s), names: [], why: "fact" } };
  const [left, had] = [ownWords(s), ownWords(raw)];
  // Three blanks and a word or two between them say nothing: one blank does, or the line is out.
  const many = (s.match(HOLE) ?? []).length;
  if (kind !== "title" && many >= 3 && left < many * 2 && !/\[amount\]/.test(s)) {
    if (!bound && !where.legal) return { gone: { text: big(s), names: [], why: "fact" } };
    return { text: `${CLAUSE_OPENS.exec(raw)?.[0] ?? ""}${WHOLE_CLAUSE}`, was: blanked(raw, a, tally()) };
  }
  // Next to nothing of the writer's left: the line is about the old client. A clause is blanked, never emptied.
  if (kind !== "title" && (left < Math.min(had > 3 ? 3 : 2, had) || left * 4 < had)) {
    if (!bound && !where.legal) return { gone: { text: big(s), names: [], why: "fact" } };
    if (a.part !== "price" && mark.is === "blank" && mark.words.length > 1) return { text: `${CLAUSE_OPENS.exec(raw)?.[0] ?? ""}${WHOLE_CLAUSE}`, was: blanked(raw, a, tally()) };
    return a.part === "price" || mark.is === "theirs" ? undefined : settle(raw, { is: "theirs" }, units, read, a, kind, { ...where, legal: true }, count, true);
  }
  return { text: s, ...(dropped ? { was: blanked(raw, a, tally()) } : {}) };
}

/* ---------- the price ---------- */

interface Offer {
  name: string;
  pick: boolean;
  price: PriceRead;
  line: string;
}
interface Amount {
  v: number;
  per: Per;
  lasts: { n: number; unit: string } | null;
  line: string;
  sign?: PriceRead["sign"];
}
const N = "\\d{1,3}(?:\\.\\d)?|half a|an?|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -](?:one|two|three|four|five|six|seven|eight|nine))?";
const LASTS = new RegExp(`\\b(${N})[\\s-]+(?:\\w+\\s+)?(month|week|day|quarter|year|hour)s?\\b`, "i");
/** "six months", "16 weeks", "40 days", "the full year": how many of what. */
function lastsOf(s: string): Amount["lasts"] {
  const one = s.match(/\b(?:full|whole) (month|quarter|year)\b/i);
  if (one) return { n: 1, unit: one[1].toLowerCase() };
  // "Month 1 at $9,000", "the first month". "Months 3 to 9": the work ends with month 9.
  const span = s.match(/\bmonths? (\d{1,2})\s*(?:to|through|-|–)\s*(\d{1,2})\b/i);
  if (span && Number(span[2]) >= Number(span[1])) return { n: Number(span[2]), unit: "month" };
  if (/\bmonth (?:1|one)\b|\b(?:first|1st) month\b/i.test(s)) return { n: 1, unit: "month" };
  const m = s.match(LASTS);
  if (!m) return null;
  const n = /^\d/.test(m[1]) ? Number(m[1]) : /^half a$/i.test(m[1]) ? 0.5 : /^an?$/i.test(m[1]) ? 1 : (wordsToNumber(m[1].replace("-", " ")) ?? 0);
  return n > 0 && n <= 400 ? { n, unit: m[2].toLowerCase() } : null;
}
const inMonths = (l: { n: number; unit: string }): number => Math.round(l.unit === "month" ? l.n : l.unit === "quarter" ? l.n * 3 : l.unit === "year" ? l.n * 12 : l.unit === "week" ? l.n / 4.345 : l.unit === "day" ? l.n / 30.4 : 0);

const OFFERS_READ = 6;
/** The amounts it copied, each looked up in its line. An offer with one that can't be found or read is no offer. */
function offersIn(units: readonly Unit[], x: unknown): Offer[] {
  const texts = units.map((u) => u.text);
  const theirs = dollarOf(texts.join("\n"));
  return list(x, OFFERS_READ)
    .map(obj)
    .flatMap((o): Offer[] => {
      const read = list(o.amounts, 8)
        .map(obj)
        .map((a): Amount | null => {
          const [n, copied, per] = [int(a.n), str(a.amount, 80), a.per as Per];
          // The line it stands in, or one right by it.
          const line = [n, n + 1, n - 1, n + 2, n - 2].map((k) => texts[k - 1]).find((t) => t && placesOf(t, copied).length);
          if (!line || !PER.includes(per)) return null;
          const long = str(a.lasts, 80);
          const lasts = long && standing(texts, long) ? lastsOf(long) : null;
          if (per === "revenue" || per === "company") {
            const pct = Number(copied.match(/(\d{1,2}(?:\.\d+)?)\s?(?:%|percent|per cent)/i)?.[1] ?? 0);
            return pct > 0 && pct <= 50 ? { v: pct, per, lasts, line } : null;
          }
          const coins = coinsIn(`${copied.replace(/[\s,.;:]+$/, "")} a month`);
          return coins.length === 1 ? { v: coins[0].v, per, lasts, line, sign: coins[0].sign ?? coinsIn(line).find((c) => c.v === coins[0].v)?.sign ?? theirs } : null;
        });
      const all = read.filter((r): r is Amount => !!r);
      const price = all.length && all.length === read.length ? priceFrom(all) : null;
      return price ? [{ name: standing(texts, str(o.name, 80)), pick: o.pick === true, price, line: all[0].line }] : [];
    });
}
/** One price from its amounts, in the order they are paid. Null when they don't make one. */
function priceFrom(all: readonly Amount[]): PriceRead | null {
  const out: PriceRead = {};
  const of = (per: Per) => all.filter((a) => a.per === per);
  const long = (a: Amount) => (a.lasts ? inMonths(a.lasts) : 0);
  const months = of("month");
  if (months.length > 2) return null;
  if (months.length) {
    const [a, b] = months;
    // A first month or two at a price of their own, or a first term and what a month costs after it.
    if (b && b.v !== a.v && long(a) && long(a) <= 3 && (long(b) || long(a) === 1)) {
      out.first = { amount: a.v, months: long(a) };
      out.monthly = b.v;
      if (long(b)) out.months = long(b);
    } else {
      // Two amounts a month, and nothing says for how long the first one is: which is the price is not known.
      if (b && b.v !== a.v && !long(a)) return null;
      out.monthly = a.v;
      if (long(a)) out.months = long(a);
      if (b && b.v !== a.v) out.then = b.v;
    }
  }
  for (const [per, field] of [["quarter", "quarterly"], ["week", "weekly"], ["day", "daily"], ["hour", "hourly"], ["year", "yearly"]] as const) {
    const [a, b] = of(per);
    if (b && b.v !== a.v) return null;
    if (!a) continue;
    if (per === "hour" && out.monthly) out.rate = a.v;
    else out[field] = a.v;
    if (a.lasts && per === "day" && a.lasts.unit === "day") out.days = a.lasts.n;
    else if (a.lasts && a.lasts.unit === "hour") out.hours = a.lasts.n;
    else if (long(a) && !out.months) out.months = long(a);
  }
  const once = of("once");
  const [whole, more] = of("all");
  if ((more && more.v !== whole.v) || once.length > 1) return null;
  if (whole) {
    out.total = whole.v;
    if (!out.months && long(whole)) out.months = long(whole);
  }
  const billed = FIELDS.some((f) => out[f]);
  if (once.length) {
    if (out.monthly && !out.first) out.first = { amount: once[0].v, months: 1, once: true };
    else if (!billed && !whole) {
      out.total = once[0].v;
      if (long(once[0])) out.months = long(once[0]);
    } else return null;
  }
  const share = all.find((a) => a.per === "revenue" || a.per === "company");
  if (share) out.share = { pct: share.v, of: share.per === "company" ? "company" : "revenue" };
  if (!billed && !out.total && !out.share) return null;
  if (out.months !== undefined && (out.months < 1 || out.months > 60)) delete out.months;
  const sign = all.find((a) => a.sign)?.sign;
  return sign ? { ...out, sign } : out;
}

const FIELDS = ["monthly", "quarterly", "weekly", "daily", "hourly", "yearly"] as const;
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, b * 0.003);
/** What the whole job comes to by this price, when it says enough. */
const wholeOf = (p: PriceRead): number | undefined =>
  p.total ?? (p.monthly && p.months ? p.monthly * p.months + (p.first ? (p.first.once ? p.first.amount : (p.first.amount - p.monthly) * p.first.months) : 0) : p.quarterly && p.months ? (p.quarterly * p.months) / 3 : p.daily && p.days ? p.daily * p.days : undefined);
/** The months' amounts, one after the other. */
const inTurn = (p: PriceRead): number[] => [p.first && !p.first.once ? p.first.amount : undefined, p.monthly, p.then].filter((x): x is number => !!x);
/** Do two readings of the price say the same, one of them perhaps more of it? */
function agree(a: PriceRead, b: PriceRead): boolean {
  if (inTurn(a).length > 1 && inTurn(b).length > 1) return String(inTurn(a)) === String(inTurn(b));
  if (a.first?.once && b.first?.once && a.first.amount !== b.first.amount) return false;
  const shared = FIELDS.filter((f) => a[f] && b[f]);
  if (shared.some((f) => a[f] !== b[f])) return false;
  if (shared.length) return !a.total || !b.total || near(a.total, b.total);
  const [x, y] = [wholeOf(a), wholeOf(b)];
  if (x && y) return near(x, y);
  // "$78,000 for the year" beside "$19,500 a quarter": one is so many of the other.
  const [m, q, yr] = [a.monthly ?? b.monthly, a.quarterly ?? b.quarterly, a.yearly ?? b.yearly];
  return !!((m && q && near(m * 3, q)) || (m && yr && near(m * 12, yr)) || (q && yr && near(q * 4, yr)));
}
/** What both say of one price: the closer reader's amounts, and what else the rules read about it. */
function both(a: PriceRead, b: PriceRead): PriceRead {
  const by = FIELDS.find((f) => a[f]);
  // "$6,500 a month" beside "$19,500 a quarter for the year": the rules say how it is billed.
  if (by && !b[by] && FIELDS.some((f) => b[f])) return { ...(a.share ? { share: a.share } : {}), ...b };
  const out: PriceRead = String(inTurn(a)) === String(inTurn(b)) ? { ...a, ...b } : { ...b, ...a };
  if (by) for (const f of FIELDS) if (!a[f] && out[f] && !b[by]) delete out[f];
  if (a.months && b.months && a.months !== b.months) {
    // Two lengths: the one the whole sum bears out, else none is said.
    const fits = (n: number) => !!out.total && ((!!out.monthly && near(out.monthly * n + (out.first?.once ? out.first.amount : 0), out.total)) || (!!out.quarterly && near((out.quarterly * n) / 3, out.total)));
    out.months = fits(a.months) ? a.months : b.months;
    if (!fits(out.months)) delete out.months;
  }
  return out;
}
const PRICES_ASKED = 4;
/** More packages than this don't fit side by side: then the writer says which one is their price. */
const PACKAGES_MOST = 3;
/** A line of the file that says this price, so the writer sees where it stands. */
const lineWith = (units: readonly Unit[], p: PriceRead): string => {
  const main = FIELDS.map((f) => p[f]).find(Boolean) ?? p.total ?? 0;
  return units.find((u) => coinsIn(u.text).some((c) => c.v === main))?.text ?? "";
};
/** "Which one is your price?": every amount that could be it, each once. */
function asking(xs: readonly { price: PriceRead; line: string }[]): Priced {
  const all: PriceChoice[] = [];
  for (const x of xs) if (!all.some((c) => c.say === choiceWords(x.price) || agree(c.price, x.price))) all.push({ price: x.price, say: choiceWords(x.price), line: x.line });
  return all.length > 1 ? { price: null, prices: all.slice(0, PRICES_ASKED) } : { price: all[0]?.price ?? null, prices: [] };
}
/**
 * The price, as readings of the same file bear each other out: what two of them say is the price, and what only one says is a question.
 * `rules` is one of them, and a proposal that took two requests was read twice more.
 */
function pricedBy(units: readonly Unit[], said: readonly Offer[][], free: boolean, rules: Priced): Priced | undefined {
  const [one, two] = said.filter((x) => x.length);
  const clear = rules.price && !rules.prices.length ? { price: rules.price, line: lineWith(units, rules.price) } : null;
  const ask = (x: { price: PriceRead; line: string }): Priced => ({ price: null, prices: [{ price: x.price, say: choiceWords(x.price), line: x.line }] });
  // It read all of it and saw no price. Some of the client's own money can look like one.
  if (!one) return free && clear ? ask(clear) : undefined;
  const theirs = [...(clear ? [clear] : []), ...rules.prices];
  const all = [...one, ...(two ?? [])];
  const named = (x: Offer[]) => x.length >= 2 && x.length <= PRICES_ASKED && x.every((o) => o.name) && new Set(x.map((o) => o.name.toLowerCase())).size === x.length;
  if (named(one) && (!two || named(two))) {
    // An audit and the months after it are one price, whoever calls them two.
    if (clear && one.every((o) => (o.price.monthly && inTurn(clear.price).includes(o.price.monthly)) || (o.price.total && o.price.total === clear.price.first?.amount))) return rules;
    if (two && (two.length !== one.length || one.some((o, i) => !agree(o.price, two[i].price)))) return asking([...all, ...theirs]);
    if (clear && !one.some((o) => agree(o.price, clear.price))) return asking([...one, clear]);
    const picked = one.filter((o) => o.pick).length === 1;
    const prices = one.map((o): PriceChoice => ({ price: o.price, say: choiceWords(o.price), line: o.line, name: o.name, ...(picked && o.pick ? { pick: true } : {}) }));
    return { price: prices.length <= PACKAGES_MOST ? (prices.find((x) => x.pick)?.price ?? null) : null, prices };
  }
  // Packages to the rules, and only one of them to the closer reader: the rules saw more of it.
  if (rules.prices.length > 1 && rules.prices.every((x) => x.name) && all.every((o) => rules.prices.some((x) => agree(o.price, x.price)))) return rules;
  if (all.some((o) => !agree(o.price, all[0].price))) return asking([...all, ...theirs]);
  const own = all.slice(1).reduce<PriceRead>((p, o) => both(p, o.price), all[0].price);
  // The rules see one clear price, or a few it could be: with this one among them it is this one.
  const fit = theirs.find((t) => agree(own, t.price));
  if (fit) return { price: both(own, fit.price), prices: [] };
  // Read twice or once, it is one side's word: the writer says it.
  if (!theirs.length) return ask({ price: own, line: all[0].line });
  return asking([{ price: own, line: all[0].line }, ...theirs]);
}

/* ---------- the stories ---------- */

const QUOTED = /^[“"]([^”"]{12,600})[”"]?\.?\s*(?:[-–—~|]\s*)?([\s\S]*)$/;
/** "Renee Oduya, founder": who said the words before it, and no sentence that goes on. */
const whoSaid = (s: string): boolean => words(s).length <= 14 && /^[-–—~\s]*\p{Lu}/u.test(s) && !/^[-–—~\s]*(?:she|he|they|we|I|it|that|this|the|an?|and|but|so|then|after|in|on|at|when|now)\b/i.test(s) && (!/[.!?]$/.test(s) || /,/.test(s));
/** One past client's story, from the lines it stands in. */
function storyFrom(units: readonly Unit[], name: string, told: (u: Unit) => string): Story | null {
  // A paragraph is one again: a quote of two sentences stands in two lines.
  const lines: Unit[] = [];
  let n = -1;
  for (const u of units) {
    const text = told(u);
    if (!text) continue;
    const last = lines.at(-1);
    if (last && u.more && u.n === n + 1) last.text += /^[,.;:)!?]/.test(text) ? text : ` ${text}`;
    else lines.push({ ...u, text, more: false });
    n = u.n;
  }
  if (!lines.length) return null;
  const title = (s: string) => s.replace(/^[-–—~•\s]+|[\s.:,;–—-]+$/g, "").slice(0, 120).trim();
  const one = storiesOf([{ title: "", part: "proof", body: bodyOf(lines) }]);
  // The rules find one story in it too, and all of it.
  if (one.length === 1 && words(`${one[0].body} ${one[0].quote ?? ""}`).length >= words(lines.map((l) => l.text).join(" ")).length * 0.7 - 12) return { ...one[0], title: name && !one[0].title.toLowerCase().includes(name.toLowerCase()) ? title(name) : one[0].title };
  const head = lines[0].kind === "head" || (words(lines[0].text).length <= 9 && !/[.!?]$/.test(lines[0].text)) ? lines.shift()!.text : "";
  const body: Unit[] = [];
  let [quote, said] = ["", ""];
  for (let i = 0; i < lines.length; i++) {
    const m = !quote && words(lines[i].text).length >= 4 ? lines[i].text.match(QUOTED) : null;
    if (!m) {
      body.push(lines[i]);
      continue;
    }
    quote = m[1].trim();
    if (whoSaid(m[2])) said = title(m[2]);
    else if (m[2].trim()) body.push({ ...lines[i], text: m[2].trim() });
    const next = lines[i + 1]?.text ?? "";
    if (!said && next && words(next).length <= 14 && !/[.!?]$/.test(next) && /^[-–—~\s]*\p{Lu}/u.test(next) && (/,/.test(next) || /^[-–—~]/.test(next))) (said = title(next)), i++;
  }
  const text = bodyOf(body).replace(/^## /gm, "").slice(0, 2_000);
  if (words(text).length < 6 && !quote) return null;
  return { title: title(name || head) || "Client story", body: words(text).length >= 6 ? text : `“${quote}”`, ...(quote ? { quote } : {}), ...(said ? { said } : {}) };
}

/** Every story it points at. What a past client said may stand under another one's story, or on its own: whoever is named with it says whose it is. */
function storiesFrom(units: readonly Unit[], at: NonNullable<Read["stories"]>, told: (u: Unit) => string): Story[] | undefined {
  let all = at.flatMap((s) => {
    const story = storyFrom(units.slice(s.from - 1, s.to), s.name, told);
    return story ? [{ name: flat(s.name), story }] : [];
  });
  const quoteOnly = (s: Story) => !!s.quote && s.body === `“${s.quote}”`;
  // One client told of in two places is one story.
  for (const x of [...all]) {
    const said = flat(x.story.said ?? "");
    const of = (y: (typeof all)[number]) => y !== x && !quoteOnly(y.story) && y.name.length >= 4 && ((x.name.length >= 4 && (y.name.includes(x.name) || x.name.includes(y.name))) || (quoteOnly(x.story) && said.includes(y.name)));
    const first = all.find(of);
    if (!first || (!quoteOnly(x.story) && all.indexOf(first) > all.indexOf(x))) continue;
    const { quote, said: who, body } = x.story;
    const more = quoteOnly(x.story) ? "" : body;
    const kept = !!quote && !first.story.quote;
    first.story = { ...first.story, body: [first.story.body, more, ...(quote && !kept ? [`“${quote}”${who ? ` ${who}` : ""}`] : [])].filter(Boolean).join("\n"), ...(kept ? { quote, ...(who ? { said: who } : {}) } : {}) };
    all = all.filter((y) => y !== x);
  }
  for (const x of all) {
    const said = flat(x.story.said ?? "");
    const whose = said && all.find((y) => y !== x && y.name.length >= 4 && said.includes(y.name) && !(x.name && said.includes(x.name)));
    if (!whose || whose.story.quote || words(x.story.body).length < 6 || x.story.body.startsWith("“")) continue;
    const { quote, said: who, ...rest } = x.story;
    whose.story = { ...whose.story, ...(quote ? { quote } : {}), ...(who ? { said: who } : {}) };
    x.story = rest;
  }
  return all.length ? all.map((x) => x.story) : undefined;
}

/* ---------- the template ---------- */

export interface Applied {
  template: TemplateRead;
  /** The parts it was made from, one for each of the template's. */
  sections: Section[];
  /** It says who the client is, and the rules' own reading does not speak against it. */
  who: boolean;
  /** How many lines have which mark, for the count of what a reading does: never whose or which. */
  theirs: number;
  blank: number;
  unread: number;
}
/** The rules' own names stay out, wherever they put them: one they would not let through can't come back by another reading of the file. */
function without(t: TemplateRead, rules: TemplateRead, own: OwnNames | undefined, read: Read): TemplateRead {
  const mine = [...(own?.people ?? []), ...(own?.firms ?? []), ...(rules.maker ? [rules.maker] : [])].map((x) => x.toLowerCase());
  const known = new Set(t.old);
  const more = rules.old.filter((x) => x.length >= 3 && !known.has(x) && !mine.some((o) => o.includes(x.toLowerCase()))).sort((a, b) => b.length - a.length);
  // A name made of everyday words comes out with those capitals only, on every line the closer reader did not mark as the plain word.
  const listed = read.others.filter((o) => !canName(o.text)).sort((a, b) => b.text.length - a.text.length);
  const out = (s: string, as: string) => {
    const x = more.reduce((y, n) => y.replace(new RegExp(`(?<![\\p{L}\\d])${esc(n)}(?![\\p{L}\\d])`, /\s/.test(n) ? "giu" : "gu"), as), s);
    return listed.reduce((y, o) => placesOf(y, o.text).reverse().reduce((z, p) => `${z.slice(0, p.from)}${as === "[name]" ? BLANK_FOR[o.is] : as}${z.slice(p.to)}`, y), x);
  };
  return {
    ...t,
    parts: t.parts.map(({ label, spare, ...p }) => ({
      ...p,
      title: out(p.title, "") !== p.title ? CALLED[p.part] : big(p.title),
      ...(label && out(label, "") === label ? { label: big(label) } : {}),
      body: big(joined(out(p.body, "[name]"))),
      ...(spare ? { spare: big(joined(out(spare, "[name]"))) } : {}),
      gone: p.gone.map((g) => ({ ...g, text: big(g.text) })),
    })),
    stories: t.stories.map((s) => ({ ...s, title: out(s.title, "[client]"), body: out(s.body, "[client]"), ...(s.quote ? { quote: out(s.quote, "[client]") } : {}), ...(s.said ? { said: out(s.said, "[client]") } : {}) })),
    old: [...new Set([...t.old, ...rules.old])],
  };
}

/** Whose proposal the file's own name says it is: "Larkfield Energy - Fractional CFO Plan.docx". */
function byFileName(file: FileRead): string | null {
  const title = (file.doc.file ?? "").replace(/\.\w{2,5}$/, "").replace(/_/g, " ").trim();
  if (!title) return null;
  const n = namesIn({ title, sections: [] }, [], file.own);
  return n.client ?? n.maybe[0] ?? null;
}
/** A line the rules are not sure of is shown to the member, also when whoever read the whole file calls it the member's own. */
function keepDoubts(parts: TemplatePart[], rules: readonly TemplatePart[]): void {
  const said = (s: string) => new Set(words(s.replace(HOLE, " ").toLowerCase()).map(flat).filter((w) => w.length > 2));
  for (const d of rules.flatMap((p) => p.doubt ?? [])) {
    const want = said(d.text);
    let best: { p: TemplatePart; at: number; s?: number; text: string; fit: number } | null = null;
    for (const p of parts) {
      if (p.from !== "yours") continue;
      p.body.split("\n").forEach((l, at) => {
        const mark = l.match(/^(?:## |- )/)?.[0] ?? "";
        const all = l.includes(" | ") || mark === "## " ? [] : sentences(l.slice(mark.length));
        (all.length < 2 ? [l.slice(mark.length)] : all).forEach((text, s) => {
          const has = said(text);
          const fit = [...want].filter((w) => has.has(w)).length / Math.max(1, want.size);
          if (has.has(flat(d.word)) && fit >= 0.6 && fit > (best?.fit ?? 0)) best = { p, at, ...(all.length < 2 ? {} : { s }), text, fit };
        });
      });
    }
    const b = best as { p: TemplatePart; at: number; s?: number; text: string } | null;
    if (!b || (b.p.doubt ?? []).some((x) => x.at === b.at && x.s === b.s)) continue;
    b.p.doubt = [...(b.p.doubt ?? []), { at: b.at, ...(b.s === undefined ? {} : { s: b.s }), text: b.text, word: d.word }].sort((x, y) => x.at - y.at || (x.s ?? 0) - (y.s ?? 0)).slice(0, 40);
  }
}

/** With this share of its lines answered, a part is judged by them. The few it left out go the rules' way, and don't take the part with them. */
const ENOUGH = 0.75;
/** The template by the rules, with what the closer reader found in the file. Null when none of it can be used: then the rules' own is the one. */
export function applySecond(file: FileRead, units: readonly Unit[], edges: readonly string[], asked: readonly Answered[], rules: TemplateRead): Applied | null {
  const read = units.length ? readOf(units, edges, asked, file.own, [file.client, rules.client]) : null;
  if (!read) return null;
  const marked = [...read.marks.values()];
  const counts = { theirs: marked.filter((m) => m.is === "theirs").length, blank: marked.filter((m) => m.is === "blank").length, unread: units.length - marked.length };
  // The rules take a firm for the writer's, and the closer reader for the client's: only the member knows.
  const clash = rules.maker && file.client == null ? read.names.find((x) => flat(x) === flat(rules.maker!)) : undefined;
  if (clash) return { template: { ...rules, sure: false, ask: [...new Set([clash, ...(rules.client ? [rules.client] : []), ...read.names.filter((x) => flat(x) !== flat(clash)).slice(0, 1)])] }, sections: file.doc.sections, who: false, ...counts };
  if (rules.maker) read.names = read.names.filter((x) => flat(x) !== flat(rules.maker!));
  // No line names the client. The member's word does, or the rules do. Else what the file is called may, and Merlin asks whether that is right.
  const guess = !read.names.length && file.client == null && !rules.client && !rules.ask.length ? byFileName(file) : null;

  const cuts = read.parts && cutBy(units, withYears(units, read.parts, read));
  const doc: TemplateDoc = cuts ? { ...file.doc, sections: cuts.map((c) => c.section) } : file.doc;
  const markOf = (at: readonly Unit[]): Mark | undefined => (at.length && at.every((u) => read.marks.has(u.n)) ? at.map((u) => read.marks.get(u.n)!).reduce(stricter) : undefined);
  const finds = cuts ? cuts.map((c) => finder(c.units)) : ((f) => doc.sections.map(() => f))(finder(units));
  // By the rules' own parts: each is looked for from where the one before it began.
  const starts: number[] = [];
  for (const [i, s] of doc.sections.entries()) starts.push(cuts ? 0 : (finds[i](s.title || s.body.split("\n")[0], starts.at(-1) ?? 0)?.to ?? starts.at(-1) ?? 0));
  const every = doc.sections.map((s, i) => {
    let at = starts[i];
    const lines = s.body.split("\n").filter((l) => flat(l));
    const answered = lines.filter((l) => {
      const f = finds[i](l, at);
      if (f) at = f.to;
      return !!f && !!markOf(f.units);
    });
    return answered.length >= lines.length * ENOUGH;
  });
  const known = cuts?.map((c) => ({ ...c.section, part: c.part }));
  const priced = pricedBy(units, read.offers, read.free, known ? pricesOf(known) : { price: rules.price, prices: rules.prices });
  const told = (u: Unit): string => {
    const m = read.marks.get(u.n);
    if (m?.is !== "blank") return m?.is === "theirs" ? "" : u.text;
    return m.words.reduce((x, w) => placesOf(x, w.text).reverse().reduce((y, p) => `${y.slice(0, p.from)}${BLANK_FOR[w.what]}${y.slice(p.to)}`, x), u.text);
  };
  // By the rules' own parts the rules find the stories too, and what stands beside them.
  const stories = cuts && read.stories && storiesFrom(units, read.stories, told);
  const second: Second = {
    look: (i, a) => {
      let at = starts[i];
      return (raw, kind, where, count, as) => {
        const f = finds[i](raw, kind === "title" ? 0 : at);
        if (!f) return undefined;
        if (kind !== "title") at = f.to;
        const mark = markOf(f.units);
        return mark && settle(raw, mark, f.units, read, as ?? a, kind, where, count);
      };
    },
    every: (i) => every[i],
    who: { names: read.names, people: read.people, others: read.others.map((o) => o.text) },
    ...(cuts ? { kinds: cuts.map((c) => c.part) } : {}),
    ...(priced ? { priced } : {}),
    ...(cuts && stories ? { stories, beside: besideThem(cuts, read) } : {}),
  };
  const template = without(templateOf(doc, file.own, guess ?? file.client, second), rules, file.own, read);
  if (guess) Object.assign(template, { sure: false, client: null, ask: [guess] });
  // Somebody on the client's side is not who it was for.
  template.ask = template.ask.filter((x) => !read.people.some((p) => flat(p) === flat(x)));
  keepDoubts(template.parts, rules.parts);
  // Words beside the past work make a part that the file has none of.
  let at = 0;
  const pairs = template.parts.map((p): [TemplatePart, Section] => [p, p.beside ? { title: p.title, body: p.body || (p.spare ?? ""), page: doc.sections[at - 1]?.page ?? 1 } : doc.sections[at++]]);
  // "Cover" over "Cover", both written new: one says it.
  const one = pairs.reduce<typeof pairs>((out, [p, s]) => {
    const [q, r] = out.at(-1) ?? [];
    if (!q || !r || q.part !== p.part || q.title !== p.title || q.from !== "new" || p.from !== "new" || q.body || p.body || (q.spare && p.spare)) return [...out, [p, s]];
    return [...out.slice(0, -1), [{ ...q, ...(p.spare ? { spare: p.spare } : {}), length: q.length + p.length, gone: [...q.gone, ...p.gone].slice(0, 60) }, { ...r, body: `${r.body}\n${s.body}` }]];
  }, []);
  const read1 = { ...template, parts: one.map(([p]) => p) };
  return { template: { ...read1, groups: timed(() => groupsOf(read1, doc)) }, sections: one.map(([, s]) => s), who: read.names.length > 0, ...counts };
}
