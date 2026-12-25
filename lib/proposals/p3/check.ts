/**
 * Nothing invented (RN_PROPOSALS3). After Merlin writes, and after every "Ask Merlin", the server
 * reads the words back against the call, the member's Evidence Bank, their terms, their own typing
 * and the money rows:
 *   figures   any number, in digits or words, that wasn't said of that thing ("23%", "3 of 5 reps",
 *             "in 6 weeks", "forty reps", "in half"), beyond the plan's own days, steps and months
 *   names     a person, a company or a website no source names
 *   quotes    words in quotation marks nobody said (a whole sentence is taken out)
 *   claims    praise and promises ("award-winning", "trusted by", "guaranteed"), and results
 *             credited to the writer, that aren't in their cases, their typing or their own words
 * Each is replaced with "[to confirm]" and flagged, so the page can't be shared until the member
 * settles it. What the member typed is a source: it is never touched. Then the ready check: what
 * must be settled before the page can be shared. Pure.
 *
 * Names are checked only when the sources say which names are known (`names`, from knownTo): without
 * them the client's own name would be flagged.
 */
import { creditIn, creditKnown, countedAs, datesNotSaid, factMap, namesHeard, namesNotKnown, norm, numberFacts, numbersOf, ownLine, ownTurns, planShape, praiseIn, saidNumber, sentencesOf, sizesNotSaid, speakerOf, type FactMap, type Named, type OwnLine } from "./facts";
import { numbersIn, moneyProblems, totals, turnsOf, type Money } from "./money";
import { KIND_TITLE, type P3, type P3Block, type P3Flag } from "./types";

export { norm };
export const TO_CONFIRM = "[to confirm]";

/** The figures the money rows themselves give: each amount, period, total, the term and the notice. */
export function moneyFigures(m: Money): number[] {
  const out = new Set<number>();
  for (const r of m.rows) if (r.amount) out.add(r.amount), r.fromMonth && out.add(r.fromMonth), r.toMonth && out.add(r.toMonth);
  const picks = [{ optionId: m.options?.[0]?.id ?? null, on: [] as string[] }, ...(m.options ?? []).map((o) => ({ optionId: o.id, on: m.rows.filter((r) => r.optional).map((r) => r.id) }))];
  for (const p of picks) {
    const t = totals(m, p);
    for (const x of [t.dueAtSigning, t.termTotal, t.onceTotal, t.creditTotal, t.firstMonth, ...t.periods.map((q) => q.amount)]) if (x) out.add(x);
  }
  if (m.termMonths) out.add(m.termMonths);
  if (m.noticeDays) out.add(m.noticeDays);
  return [...out];
}
const YEAR = (v: number) => Number.isInteger(v) && v >= 1990 && v <= 2100;
/** Figures a plan always has: its days. */
const PLAN = [30, 60, 90];

export interface Checked {
  text: string;
  /** Figures replaced. */
  figures: string[];
  /** Quotes taken out. */
  quotes: string[];
}
/** One text checked against what it may say. `lines` are normalised source texts a quote must be found in. */
export function checkText(text: string, allowed: Set<number>, lines: string[]): Checked {
  const quotes: string[] = [];
  let out = text.replace(/[“"]([^”"\n]{16,})[”"]/g, (all, q: string) => {
    const n = norm(q);
    if (n.split(" ").length < 4 || lines.some((l) => l.includes(n))) return all;
    quotes.push(q);
    return "";
  });
  const figures: string[] = [];
  const hits = numbersIn(out).filter((x) => (x.money || x.pct || x.value >= 100) && !YEAR(x.value) && !allowed.has(x.value) && !(PLAN.includes(x.value) && !x.money && !x.pct));
  for (const x of hits.reverse()) {
    const end = x.pct && out[x.end - 1] !== "%" && /^\s?%/.test(out.slice(x.end)) ? x.end + out.slice(x.end).indexOf("%") + 1 : x.end;
    figures.push(out.slice(x.index, end).trim());
    out = `${out.slice(0, x.index)}${TO_CONFIRM}${out.slice(end)}`;
  }
  return { text: out.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim(), figures: figures.reverse(), quotes };
}

/** What the words are checked against. `facts`, `names` and `self` come from knownTo; without them the check does what it can. */
export interface Sources {
  /** Every figure said or on file. */
  figures: number[];
  /** Normalised texts a quote may come from. */
  lines: string[];
  /** Each number with what it counts ("6|t:month"), and pairs ("3/5"). */
  facts?: string[];
  /** The people and companies known, in lower case. */
  names?: string[];
  /** The writer: the member's name, their firm. */
  self?: string[];
  /** An amount the member is being asked about ("Is this your price?"): said on the call, and not to be written until they say so. */
  maybe?: number;
}
/** How much is kept beside a draft: enough to know its names and numbers again, never enough to read the talk back. */
const FACTS_KEPT = 1500;
const NAMES_KEPT = 600;
/**
 * The sources with what else is known added: the call (never kept: only its numbers and names are),
 * the member's cases, and the names every proposal may use (the client, the signer, the member and
 * their firm). Names are only checked once a call, or an earlier knownTo, has said which were heard.
 */
export function knownTo<S extends Sources>(src: S, a: { call?: string; texts?: (string | null | undefined)[]; names?: (string | null | undefined)[]; self?: (string | null | undefined)[] }): S {
  const list = (xs: (string | null | undefined)[] | undefined) => (xs ?? []).filter((x): x is string => typeof x === "string" && !!x.trim());
  const call = a.call?.trim() ?? "";
  if (!call && !src.names) return src;
  const texts = [...list(a.texts), ...(call ? [call] : [])];
  const self = [...new Set([...(src.self ?? []), ...list(a.self)])];
  const given = [...list(a.names), ...self];
  return {
    ...src,
    // Sorted, so nothing of the order they were said in is kept.
    facts: [...new Set([...[...given, ...texts].flatMap(numberFacts), ...(src.facts ?? [])])].slice(0, FACTS_KEPT).sort(),
    names: [...new Set([...given.map(norm), ...given.flatMap((n) => norm(n).split(" ")), ...(src.names ?? []), ...texts.flatMap(namesHeard)])].filter((n) => n && n.length <= 80).slice(0, NAMES_KEPT).sort(),
    self,
  };
}

interface Known {
  /** Small numbers, names and results are checked too: there is enough to check them against. */
  strict: boolean;
  names: Named | null;
  units: FactMap;
  pairs: Set<string>;
  said: Set<string>;
  lines: string[];
  /** The member's own: their cases, their typing, their turns on the call. */
  own: OwnLine[];
  /** The same, as one text to look a phrase up in. */
  ownText: string;
  /** Every source line, as one text. */
  allText: string;
  /** The first letters of every longer word said. */
  starts: Set<string>;
  self: string[];
  months: number;
  call: string;
  /** Sentences already settled: a page that repeats itself is read once. */
  seen: Map<string, Found[]>;
}
/** What a page is checked against and not kept: the call as it was said, and the member's own words (their bio, the block as it stood, their request). */
export interface Extra {
  call?: string;
  own?: (string | null | undefined)[];
}
/** A normalised text has lost its "%", "$" and stops, so what follows a number may be the next sentence: only a plain kind of thing counts. */
const whole = (l: string) => l.replace(/\b(\d{1,3})((?: \d{3})+)(?! ?\d)\b/g, (_m, a: string, b: string) => a + b.replace(/ /g, "")).replace(/\b(\d+) (\d{1,2})(?= |$)/g, "$1.$2");
const coarse = (l: string) => numberFacts(whole(l)).map((f) => f.replace(/\|(?:n:.*|\$)$/, "|"));
function knownFrom(src: Sources, m: Money, given: Extra): Known {
  const call = given.call ?? "";
  const mine = (given.own ?? []).filter((x): x is string => typeof x === "string" && !!x.trim());
  const extra = [...(call.trim() ? [call] : []), ...mine];
  const lines = [...src.lines, ...extra.map(norm)].filter(Boolean);
  const labels = [...m.rows.map((r) => r.label), ...(m.sections ?? []).map((q) => q.title), m.plan?.name ?? "", ...(m.plan?.features ?? [])].map(norm);
  const facts = new Set<string>([...(src.facts ?? []), ...extra.flatMap((x) => (x === norm(x) ? coarse(x) : numberFacts(x))), ...labels.flatMap(coarse)]);
  const held = src.maybe && !moneyFigures(m).includes(src.maybe) ? src.maybe : 0;
  if (held) for (const f of [`${held}|$`, `${held}|`, `${held}|t:month`]) facts.delete(f);
  // What a number counted is known exactly for the call and the cases; a typed line adds to it, and never makes a number good for anything else.
  const exact = new Set([...facts].map((f) => f.split("|")[0]));
  for (const f of src.lines.flatMap(coarse)) if (!src.names || !f.endsWith("|") || !exact.has(f.slice(0, -1))) facts.add(f);
  const cash = new Set(moneyFigures({ ...m, termMonths: null, noticeDays: null, rows: m.rows.map(({ fromMonth: _f, toMonth: _t, ...r }) => r) }).concat(moneyFigures(m).filter((v) => v >= 500)));
  for (const v of cash) facts.add(`${v}|$`);
  if (m.termMonths) facts.add(`${m.termMonths}|t:month`);
  if (m.noticeDays) facts.add(`${m.noticeDays}|t:day`);
  for (const r of m.rows) for (const v of [r.fromMonth, r.toMonth]) if (v) facts.add(`${v}|t:month`);
  const { units, pairs } = factMap(facts);
  // A figure on file with nothing to say what it counted.
  for (const v of src.figures) if (!units.has(v) && v !== held) units.set(v, new Set(["*"]));
  const said = new Set([...lines, ...labels].join(" ").split(" "));
  const all = ` ${[...lines, ...labels, ...(src.names ?? []).map(norm)].join(" | ")} `;
  const names = src.names ? { words: new Set([...said, ...src.names.flatMap((n) => [n, ...n.split(" ")])]), together: (p: string) => all.includes(` ${p} `) } : null;
  const self = src.self ?? [];
  // The member's own: their cases and typing, what they said on the call, and notes with no speakers, which are theirs.
  const notes = !!call.trim() && !turnsOf(call).some((t) => t.who);
  const own = [...src.lines, ...mine.flatMap((x) => x.split(/\n+|(?<=[.!?])\s+/).map(norm)), ...mine.map(norm), ...(notes ? call.split(/\n+|(?<=[.!?])\s+/).map(norm) : ownTurns(call, self))].filter(Boolean);
  const glue = (xs: string[]) => ` ${xs.join(" | ")} `;
  return { strict: !!src.names || extra.some((x) => x.trim()), names, units, pairs, said, lines, own: own.map(ownLine), ownText: glue(own), allText: glue(lines), starts: new Set([...said].filter((w) => w.length >= 5).map((w) => w.slice(0, 5))), seen: new Map(), self, months: Math.max(m.termMonths ?? 0, ...[...units].filter(([v, u]) => v <= 24 && u.has("t:month")).map(([v]) => v)), call };
}
type Kind = NonNullable<P3Flag["kind"]>;
interface Found {
  index: number;
  end: number;
  kind: Kind;
  words: string;
  /** Taken out rather than left to confirm. */
  out?: boolean;
}
const QUOTED = /[“"«]([^”"»\n]{2,}?)[”"»]|(?<![\p{L}\p{N}])[‘']([^’'\n]*[^\s’'](?:['’]\p{L}[^’'\n]*)*)[’'](?![\p{L}\p{N}])/gu;

/** What a text says that no source does. Pure. */
function notSaid(text: string, k: Known, o: Reading): Found[] {
  const key = `${o.plan}|${o.past}|${!!o.heading}|${o.theirs}|${text}`;
  const had = k.seen.get(key);
  if (had) return had;
  const found = lookFor(text, k, o);
  k.seen.set(key, found);
  return found;
}
interface Reading {
  /** The text is the plan or how the work runs: its own counts and days are its to set. */
  plan: boolean;
  /** "I cut churn" is a result here, not a step. */
  past: boolean;
  heading?: boolean;
  allowed: Set<number>;
  quoteOk: Set<string>;
  /** Maybe the member's own words, with no way to tell: only the figures are read. */
  theirs: boolean;
}
function lookFor(text: string, k: Known, o: Reading): Found[] {
  const out: Found[] = [];
  const free = (a: number, b: number) => !out.some((f) => a < f.end && b > f.index);
  const add = (index: number, end: number, kind: Kind, words: string, gone = false) => {
    if (free(index, end)) out.push({ index, end, kind, words, ...(gone ? { out: true } : {}) });
  };
  const inQuotes: [number, number][] = [];
  for (const m of text.matchAll(QUOTED)) {
    const q = m[1] ?? m[2];
    const n = norm(q);
    const count = n.split(" ").filter(Boolean).length;
    if (!/\p{L}/u.test(n)) continue;
    if (k.allText.includes(` ${n} `)) {
      inQuotes.push([m.index, m.index + m[0].length]);
      continue;
    }
    if (count >= 4 && q.length >= 16) add(m.index, m.index + m[0].length, "quote", q, true);
    else if (k.strict && !o.theirs && !o.quoteOk.has(n)) add(m.index, m.index + m[0].length, "quote", q);
  }
  const quoted = (i: number) => inQuotes.some(([a, b]) => i >= a && i < b);
  // Praise, promises, and results credited to the writer: the whole sentence is the claim.
  if (!o.theirs)
    for (const s of sentencesOf(text)) {
      if (quoted(s.index)) continue;
      const p = praiseIn(s.text);
      if (p && !p.all.every((w) => k.ownText.includes(` ${norm(w)} `))) {
        add(s.index, s.end, "claim", p.words);
        continue;
      }
      if (!k.strict) continue;
      const c = creditIn(s.text, k.self, !o.past);
      if (c && !creditKnown(c, s.text, k.own)) {
        add(s.index, s.end, "claim", s.text.replace(/[.!?]+$/, ""));
        continue;
      }
      // "Rachel said the board has lost faith": said by nobody, when hardly a word of it is on the call.
      const told = s.text.match(/\b(?:you|your \w+|the (?:team|board|ceo|cfo)|\p{Lu}\p{L}+)(?:'ve|’ve| have| has)? (?:said|told (?:me|us)|mentioned|admitted|confirmed|promised|insisted|stressed|complained)(?: that)?\s+(.+)$/iu);
      if (told && k.call.trim()) {
        const ws = norm(told[1]).split(" ").filter((w) => w.length >= 5);
        const heard = ws.filter((w) => k.starts.has(w.slice(0, 5)));
        if (ws.length >= 3 && heard.length / ws.length < 0.34) add(s.index, s.end, "claim", s.text.replace(/[.!?]+$/, ""));
      }
    }
  const year = new Date().getUTCFullYear();
  for (const x of numbersOf(text)) {
    const end = x.ofEnd ?? x.end;
    if (quoted(x.index)) continue;
    const big = x.unit === "$" || x.unit === "%" || x.value >= 100;
    const yearly = Number.isInteger(x.value) && x.value >= 1990 && x.value <= 2100 && x.unit !== "$" && x.unit !== "%" && !/,/.test(text.slice(x.index, x.end));
    // With no names given the call came in normalised, its signs gone: money, percentages and big numbers go by their figure alone.
    if (k.strict && !o.theirs && !(big && !k.names)) {
      if (yearly && !["rep", "lead", "person", "client", "deal", "meet", "tool"].includes(x.unit) && x.value >= year - 1 && x.value <= year + 2) continue;
      // The start date is on file, not on the call: with no names given there is no telling.
      if (!k.names && x.unit.startsWith("date")) continue;
      if (planShape(text, x, k.months, o.plan, countedAs(x, k.units)) || saidNumber(x, k) || (yearly && k.units.has(x.value))) continue;
      // Two figures of one phrase, one "[to confirm]": the client reads "[to confirm] days", and so does the member.
      add(x.index, end, "figure", text.slice(x.index, end).trim());
    } else if (big && !yearly && !o.allowed.has(x.value) && !([30, 60, 90].includes(x.value) && x.unit !== "$" && x.unit !== "%")) add(x.index, x.end, "figure", text.slice(x.index, x.end).trim());
  }
  if (k.strict && !o.theirs) for (const h of sizesNotSaid(text, k.lines, k.units)) if (!quoted(h.index)) add(h.index, h.end, "figure", h.words);
  if (k.names && !o.theirs) for (const h of datesNotSaid(text, k.names.words, o.plan, !!o.heading)) if (!quoted(h.index)) add(h.index, h.end, "figure", h.words);
  if (k.names) for (const h of namesNotKnown(text, k.names)) if (!quoted(h.index)) add(h.index, h.end, "name", h.words);
  return out.sort((a, b) => a.index - b.index);
}
function settleText(text: string, found: Found[]): string {
  let t = text;
  for (const f of [...found].reverse()) t = `${t.slice(0, f.index)}${f.out ? "" : TO_CONFIRM}${t.slice(f.end)}`;
  return t.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
const SAY: Record<Kind, (w: string) => string> = {
  figure: (w) => `${w} isn't in your call or your cases`,
  name: (w) => `${w} isn't named in your call or on file`,
  quote: (w) => `"${w}" isn't a quote from your call`,
  claim: (w) => `"${w}" isn't in your call or your cases`,
};

/**
 * Every block of a page checked; code-written blocks are skipped. Returns the blocks, the flags and
 * what was removed. `extra`: what to check against that is not kept, the call apart from the member's
 * own words, so a bio with "Anna:" in it is never taken for talk. A plain list is all the member's
 * own. `src` may carry more than figures and lines: see knownTo.
 */
export function checkBlocks(blocks: P3Block[], src: Sources, m: Money, extra: Extra | string[] = {}): { blocks: P3Block[]; flags: P3Flag[]; removed: string[] } {
  const allowed = new Set([...src.figures, ...moneyFigures(m)]);
  const k = knownFrom(src, m, Array.isArray(extra) ? { own: extra } : extra);
  const quoteOk = new Set(blocks.flatMap((b) => [norm(b.title), norm(KIND_TITLE[b.kind])]));
  const flags: P3Flag[] = [];
  const removed: string[] = [];
  const flag = (b: P3Block, f: Found, at?: "title") => {
    const words = f.words.replace(/\s+/g, " ").trim().slice(0, 120);
    flags.push({ id: `f${flags.length + 1}`, block: b.id, text: `${b.title}: ${SAY[f.kind](words)}`, kind: f.kind, words, ...(at ? { at } : {}) });
  };
  const out = blocks.map((b) => {
    if (b.kind === "investment" || b.kind === "proof" || b.kind === "accept") return b;
    // The terms are Merlin's own from the member's settings, and a bio may be their own words: without knownTo there is no telling, so only the figures are read.
    const o = { plan: b.kind === "plan" || b.kind === "how" || b.kind === "outcomes" || b.kind === "terms", past: b.kind !== "plan", allowed, quoteOk, theirs: !k.names && (b.kind === "terms" || b.kind === "operator") };
    const named = /\b(?:plan|timeline|roadmap|days|weeks|months|phase)\b/i.test(b.title);
    const at = { ...o, plan: o.plan || named, past: o.past && !named };
    const h = notSaid(b.heading, k, { ...at, heading: true });
    const t = notSaid(b.body, k, at);
    const quotes = (b.quotes ?? []).flatMap((q) => {
      const n = norm(q.text);
      if (!n || !k.allText.includes(` ${n} `)) {
        removed.push(`A quote nobody said, from ${b.title}: "${q.text.slice(0, 80)}"`);
        return [];
      }
      // The words are real: the name beside them has to be whoever said them.
      const by = k.call ? speakerOf(k.call, q.text) : "";
      if (by && q.who.trim() && by.split(/\s+/)[0].toLowerCase() !== q.who.trim().split(/\s+/)[0].toLowerCase()) return [{ ...q, who: by.split(/\s+/)[0] }];
      return [k.names && q.who.trim() && namesNotKnown(q.who, k.names).length ? { ...q, who: "" } : q];
    });
    // A section's own label is the member's to change: it is flagged where it stands.
    if (b.title !== KIND_TITLE[b.kind]) for (const f of notSaid(b.title, k, at)) flag(b, f, "title");
    for (const f of [...h, ...t]) if (f.out) removed.push(`A quote nobody said, from ${b.title}: "${f.words.slice(0, 80)}"`);
    else flag(b, f);
    return { ...b, heading: settleText(b.heading, h), body: settleText(b.body, t), ...(b.quotes ? { quotes } : {}) };
  });
  return { blocks: out, flags, removed };
}
const ONE: Record<Kind, string> = { figure: "a figure", name: "a name", quote: "a quote", claim: "a claim" };
/** "2 figures and a name", for the change log. */
export function flagWords(flags: P3Flag[]): string {
  const bits = (Object.keys(ONE) as Kind[]).flatMap((x) => {
    const n = flags.filter((f) => (f.kind ?? "figure") === x).length;
    return n ? [n === 1 ? `1 ${x}` : `${n} ${x}s`] : [];
  });
  return bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}` : (bits[0] ?? "");
}

/**
 * Drops any sentence that says a number, a name or a claim its source never did (the call brief,
 * lib/proposals/brief.ts). `names`: who else may be named. Without it, only numbers are read. Pure.
 */
export function keepSaid(text: string, said: string, o: { names?: string[]; self?: string[]; facts?: Known } = {}): string {
  const k = o.facts ?? knownIn(said, o.names, o.self);
  const opt = { plan: true, past: false, allowed: new Set<number>(), quoteOk: new Set<string>(), theirs: false };
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !notSaid(s, k, opt).some((f) => k.names || f.kind === "figure"))
    .join(" ")
    .trim();
}
/** A call as the thing to check against, worked out once for many texts. */
export function knownIn(said: string, names?: string[], self: string[] = []): Known {
  const src: Sources = { figures: [], lines: [] };
  return knownFrom(names ? knownTo(src, { call: said || " ", names, self }) : src, { rows: [], termMonths: null, noticeDays: null }, { call: said });
}
export type { Known };

/* ---------- the ready check ---------- */

export interface ReadyItem {
  id: string;
  /** The chip's words ("Start date"). */
  label: string;
  /** Soft items never block sharing. */
  soft?: boolean;
  /** Where to fix it: a block's id, or one of the page's own fields. */
  at: "signer" | "start" | "term" | "money" | "proof" | string;
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const UNSETTLED = /\[to confirm\]|\bto confirm\b|\bTBD\b|\bTBC\b/i;

/** What must be settled before sharing (Present is allowed with open items). `evidence`: the member has ready cases. */
export function readyCheck(p3: P3, signer: { name: string; email: string } | null, evidence: { ready: number }): ReadyItem[] {
  const out: ReadyItem[] = [];
  if (!signer?.name.trim()) out.push({ id: "signer-name", label: "Who signs", at: "signer" });
  if (!signer?.email.trim() || !EMAIL.test(signer.email.trim())) out.push({ id: "signer-email", label: "Signer email", at: "signer" });
  if (!p3.start?.trim()) out.push({ id: "start", label: "Start date", at: "start" });
  for (const m of moneyProblems(p3.money)) out.push({ id: `money-${out.length}`, label: m, at: m === "Minimum term" ? "term" : "money" });
  if (p3.stage === "page") {
    for (const b of p3.blocks) {
      if (b.kind === "investment" || b.kind === "proof" || b.kind === "accept") continue;
      const words = `${b.heading}\n${b.body}`;
      if (!/[A-Za-z0-9]/.test(b.body) && b.kind !== "cover") out.push({ id: `empty-${b.id}`, label: `${b.title}: write it`, at: b.id });
      else if (b.kind === "cover" && !/[A-Za-z0-9]/.test(b.heading)) out.push({ id: `empty-${b.id}`, label: "Cover: write the headline", at: b.id });
      else if (UNSETTLED.test(words)) {
        // Which it is, when the check that left it says so: "a name to confirm (Priya)".
        const mine = p3.flags.filter((f) => f.block === b.id && f.at !== "title");
        const left = words.split(TO_CONFIRM).length - 1;
        const kinds = [...new Set(mine.map((f) => f.kind ?? "figure"))];
        if (mine.length && mine.length <= left && kinds.some((x) => x !== "figure")) {
          for (const x of kinds) {
            const of = mine.filter((f) => (f.kind ?? "figure") === x);
            const w = of[0].words ?? "";
            out.push({ id: `confirm-${b.id}${x === "figure" ? "" : `-${x}`}`, label: `${b.title}: ${ONE[x]} to confirm${w && x !== "figure" ? ` (${w.length > 32 ? `${w.slice(0, 31).trimEnd()}…` : w})` : ""}`, at: b.id });
          }
        } else out.push({ id: `confirm-${b.id}`, label: `${b.title}: ${kinds.some((x) => x !== "figure") ? "something" : "a figure"} to confirm`, at: b.id });
      }
      const named = p3.flags.find((f) => f.block === b.id && f.at === "title" && f.words && b.title.includes(f.words));
      if (named) out.push({ id: `title-${b.id}`, label: `Section title: ${named.words} to confirm`, at: b.id });
    }
  } else out.push({ id: "build", label: "Build the page", at: "build" });
  if (!p3.proof.length && !p3.proofOff) out.push({ id: "proof", label: "No case study yet. Add one", soft: true, at: "proof" });
  void evidence;
  return out;
}
export const blocking = (xs: ReadyItem[]) => xs.filter((x) => !x.soft);
