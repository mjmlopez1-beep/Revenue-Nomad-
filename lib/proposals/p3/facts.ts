/**
 * What a text says that can be true or false, found by rules (RN_PROPOSALS3): its numbers with what
 * they count, the people and companies it names, its praise, and the results it credits to the
 * writer. check.ts sets each beside the call, the member's cases and their own typing. Pure.
 */
import { figuresIn, isMe, numbersIn, turnsOf, unstamped } from "./money";
import { EITHER, GIVEN, PLAIN } from "./plainWords";

export const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{M}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
const words = (s: string) => new Set(s.split(/\s+/));

/* ---------- numbers, with what they count ---------- */

/** What a number counts: "%", "$", "x", a time ("t:week"), a kind of thing ("rep", "lead", "person", "client", "deal", "meet", "tool"), "date:3", "clock", "#" (part of a name, "Q3"), "n:word,word" for anything else, or "" when the text doesn't say. */
type Unit = string;
const KINDS: [string, RegExp][] = [
  ["rep", /^(?:reps?|sellers?|aes?|salespeople|salespersons?|sdrs?|bdrs?|closers?)$/],
  ["lead", /^(?:managers?|directors?|leaders?|vps?|heads?|chiefs?|supervisors?)$/],
  ["person", /^(?:people|persons?|employees?|members?|staff|headcount|teammates?|hires?|executives?|execs?|consultants?|marketers?|engineers?|recruiters?|founders?|csms?|candidates?|workers?|colleagues?|operators?|analysts?|coaches|drivers?|dentists?|clinicians?|guys?|gals?|folks|kids?|lads?|men|women|hands)$/],
  ["place", /^(?:stores?|locations?|shops?|sites?|branches|branch|clinics?|offices?|outlets?|practices?|restaurants?)$/],
  ["client", /^(?:customers?|clients?|accounts?|logos?|compan(?:y|ies)|businesses|firms?|brands?|organi[sz]ations?|startups?)$/],
  ["deal", /^(?:deals?|opportunit(?:y|ies)|opps?)$/],
  ["meet", /^(?:meetings?|calls?|demos?|sessions?|interviews?|workshops?|check-?ins?)$/],
  ["tool", /^(?:tools?|systems?|platforms?|apps?|dashboards?|reports?|spreadsheets?)$/],
];
const TIMES: Record<string, number> = { minute: 1 / 1440, min: 1 / 1440, hour: 1 / 24, day: 1, week: 7, month: 30, quarter: 90, year: 360 };
const timeOf = (w: string): string | null => {
  const b = w.replace(/s$/, "");
  return b in TIMES ? (b === "min" ? "minute" : b) : null;
};
const STOPS = words("a an the of in to and or for per with is are was were be been that this these those on at from by as but if so than then it its our your their my his her who which when while where into over under after before within without during until through across each every all not no can will would could should has have had do did does i we you they he she there here because since just only also about around more less up down out off now still yet very");
const stem = (w: string) => w.replace(/'s?$/, "").replace(/(?:ies)$/, "y").replace(/(?<=[a-z]{3})(?:ings?|ed|es|s|e)$/, "");
const kindOf = (w: string) => KINDS.find(([, re]) => re.test(w))?.[0] ?? null;

export interface Num {
  index: number;
  end: number;
  value: number;
  unit: Unit;
  /** "3 of 5": the whole, and where the phrase ends. */
  of?: number;
  ofEnd?: number;
  /** A label before it ("day", "week", "phase"), and whether it opens the line. */
  label?: string;
  opens?: boolean;
}
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const monthOf = (w: string) => {
  const b = w.toLowerCase().replace(/\.$/, "");
  const i = MONTHS.findIndex((m) => m === b || (b.length >= 3 && b !== "mar" ? m.startsWith(b) && b.length <= 4 : m.startsWith(b) && b === "mar"));
  return i < 0 ? 0 : i + 1;
};
const LABEL = /(?:^|[^\p{L}])(days?|weeks?|months?|quarters?|years?|phases?|steps?|stages?|parts?|options?|sprints?|milestones?|priorit(?:y|ies)|goals?|items?|sections?|tiers?|versions?|chapters?|pillars?|rows?|cases?|no\.|number|#)\s*(?:(?:\d+|[a-z]+)\s*(?:to|-|–|through|and|,|&)\s*)?$/iu;

/** A word as two characters: enough to tell "reports" from "trucks" again, not enough to read back what was said. */
const mark = (w: string): string => {
  let h = 7;
  for (const c of w) h = (h * 31 + c.codePointAt(0)!) % 1296;
  return h.toString(36).padStart(2, "0");
};
/** The unit words after a number: what is being counted. */
function unitAfter(all: string): Unit {
  const rest = all.slice(0, 160);
  const clause = rest.replace(/^\s+of\s+(?:(?:the|your|our|their|its|my|these|those|all|his|her)\s+)*/i, " ").split(/[.,;:!?()\n"“”|]|\s[–—-]\s/)[0];
  const ts = (clause.toLowerCase().replace(/[’‘]/g, "'").match(/[a-z][a-z']*/g) ?? []).slice(0, 5);
  const run: string[] = [];
  for (const t of ts) {
    if (STOPS.has(t)) break;
    run.push(t);
  }
  if (!run.length) return "";
  for (let i = 0; i < run.length; i++) {
    const tm = timeOf(run[i]);
    if (tm && i <= 1) return `t:${tm}`;
    let k = kindOf(run[i]);
    if (!k) continue;
    // "account executives": the last of a run of such words is the thing counted.
    for (let j = i + 1; j < run.length && kindOf(run[j]); j++) k = kindOf(run[j]);
    return k!;
  }
  return `n:${[...new Set(run.slice(0, 3).map((w) => mark(stem(w))))].sort().join(",")}`;
}

const SHORT: [RegExp, Unit][] = [[/^x$/i, "x"], [/^mins?$/i, "t:minute"], [/^h(?:rs?)?$/i, "t:hour"], [/^d(?:ays?)?$/i, "t:day"], [/^w(?:ee)?(?:ks?)?$/i, "t:week"], [/^mos?$/i, "t:month"], [/^y(?:rs?)?$/i, "t:year"], [/^(?:pct|pp|pts?|bps)$/i, "%"], [/^(?:am|pm)$/i, "clock"]];
/** Every number in a text, in digits or words, with what it counts. */
export function numbersOf(text: string): Num[] {
  const xs = numbersIn(text);
  const out: Num[] = [];
  // Written together: "10x", "6wks", "30min", "23pct".
  for (const m of text.matchAll(/(?<![\w.,$])(\d+(?:\.\d+)?)([a-z]{1,5})\b/gi)) {
    if (xs.some((x) => x.index <= m.index && x.end > m.index)) continue;
    let unit = SHORT.find(([re]) => re.test(m[2]))?.[1];
    if (/^(?:st|nd|rd|th)$/i.test(m[2])) {
      const mo = monthOf(text.slice(0, m.index).match(/([A-Za-z]+)\.?\s*$/)?.[1] ?? "") || monthOf(text.slice(m.index + m[0].length).match(/^\s+(?:of\s+)?([A-Za-z]+)/)?.[1] ?? "");
      if (mo) unit = `date:${mo}`;
    }
    if (unit) out.push({ index: m.index, end: m.index + m[0].length, value: Number(m[1]), unit });
  }
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const before = text.slice(Math.max(0, x.index - 40), x.index);
    const digits = /\d/.test(text.slice(x.index, x.end));
    let end = x.end;
    const rest = text.slice(end, end + 200);
    const n = (unit: Unit, o: Partial<Num> = {}) => out.push({ index: x.index, end, value: x.value, unit, ...o });
    const lab = before.match(LABEL);
    const label = lab ? lab[1].toLowerCase().replace(/ies$/, "y").replace(/s$/, "") : undefined;
    const opens = lab ? /(?:^|\n)[\s>*#-]*$/.test(before.slice(0, lab.index! + (lab[0].match(/^[^\p{L}]/u) ? 1 : 0))) && (before.length < 40 || /\n/.test(before)) || /^\s*(?:(?:to|-|–|and)\s*(?:\d+|[a-z]+)\s*)?:/i.test(rest) : false;
    // Part of a name or a code: "Q3", "B2B", "24/7", "1:1", "SOC2".
    if (digits && /[A-Za-z_]$/.test(before)) {
      const q = /\bq$/i.test(before) && x.value >= 1 && x.value <= 4;
      if (q) (n("#q")); else n("#");
      continue;
    }
    if (digits && (/^:\d/.test(rest) || /\d:$/.test(before))) {
      n(/^:\d$|^:1(?!\d)/.test(rest) || /^\d$/.test(text.slice(x.index, x.end)) && /\b1:$/.test(before) ? "#" : "clock");
      continue;
    }
    if (digits && /^\s?(?:am|pm|a\.m\.|p\.m\.)\b/i.test(rest)) {
      n("clock");
      continue;
    }
    if (digits && /^x\b/i.test(rest)) {
      end += 1;
      n("x");
      continue;
    }
    if (digits && /^(?:st|nd|rd|th)\b/i.test(rest)) {
      const mb = monthOf(before.match(/([A-Za-z]+)\.?\s*$/)?.[1] ?? "");
      const ma = monthOf(rest.match(/^\w\w\s+(?:of\s+)?([A-Za-z]+)/)?.[1] ?? "");
      n(mb || ma ? `date:${mb || ma}` : "#");
      continue;
    }
    if (digits && /^[A-Za-z]/.test(rest)) {
      n("#");
      continue;
    }
    if (x.pct || /^\s?(?:%|percent(?:age)?\b|per cent\b|points?\b|pts?\b|bps\b)/i.test(rest)) {
      if (x.pct && text[x.end - 1] !== "%" && /^\s?%/.test(rest)) end += rest.indexOf("%") + 1;
      n("%");
      continue;
    }
    if (x.money || /^\$/.test(text.slice(x.index))) {
      n("$");
      continue;
    }
    if (Number.isInteger(x.value) && x.value >= 1 && x.value <= 31) {
      const mb = monthOf(before.match(/\b([A-Za-z]{3,9})\.?\s+(?:\d{1,2}\s*(?:to|-|–|and)\s*)?$/)?.[1] ?? "");
      const ma = monthOf(rest.match(/^\s+(?:of\s+)?([A-Za-z]{3,9})\b/)?.[1] ?? "");
      if (mb || (ma && /^\s+(?:of\s+)?[A-Z]/.test(rest))) {
        n(`date:${mb || ma}`);
        continue;
      }
    }
    if (digits && /^\/\d/.test(rest) && !/^\/(?:7|60|90)\b/.test(rest)) {
      n("#date");
      continue;
    }
    // "3 of 5 reps", "one in three deals": the pair is the claim.
    const y = xs[i + 1];
    const mid = y ? text.slice(end, y.index) : "";
    if (y && /^\s*(?:\w+\s+)?(?:of|out of|in|in every|from)\s+(?:(?:the|our|your|its|their|every|those|these|last|first|all)\s+)*$/i.test(mid) && !/^\s*(?:month|week|day|year|quarter)/i.test(mid) && y.value >= x.value && !y.money && !(/\bin\s*$/.test(mid) && timeOf(unitAfter(text.slice(y.end)).slice(2)))) {
      n(unitAfter(text.slice(y.end)), { of: y.value, ofEnd: y.end });
      continue;
    }
    let unit = unitAfter(rest) || (/\b(?:team|group|staff|crew|network|force|bench) of (?:about |around |over )?$/i.test(before) ? "person" : "");
    // "3 to 5 weeks": the first number counts what the second does.
    if (!unit && y && /^\s*(?:to|-|–|or|and|through|,)\s*$/.test(mid)) {
      unit = unitAfter(text.slice(y.end));
      if (/^\s?(?:%|percent)/i.test(text.slice(y.end)) || y.pct) unit = "%";
      else if (y.money) unit = "$";
    }
    n(unit, { ...(label ? { label, opens } : {}) });
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Said as part of the plan itself, not as a fact: 30/60/90, a numbered step, "three priorities". */
const COUNTS_ITSELF = /^\s*[-–]?\s*(?:[a-z]+\s+){0,2}?(?:things?|priorit(?:y|ies)|steps?|phases?|parts?|workstreams?|goals?|questions?|options?|ways?|areas?|stages?|sections?|points?|moves?|pillars?|milestones?|decisions?|reasons?|rules?|sentences?|tracks?|pieces?|themes?|topics?|sprints?|checkpoints?|outcomes?|commitments?|deliverables?)\b/i;
/** Things a client can have too, so only the plan may count them unsaid. */
const COUNTS_WORK = /^\s*[-–]?\s*(?:[a-z]+\s+){0,2}?(?:items?|jobs?|places?|problems?|issues?|causes?|fixes|changes|numbers?|habits?|documents?|pages?|lists?|fronts?|risks?|actions?|tasks?|ideas?|tests?|levers?|blockers?|gaps?|wins|halves|offers?|drafts?)\b/i;
/** A sentence about what will be done, not about how things are. */
const WILL_DO = /\b(?:we|i|we'll|i'll|i'm|we're|you'll|you will|you get|you'd|will|let's|here(?:'s| is| are)?|below|together|agree|expect)\b/i;
const YOU_HAVE = /\b(?:you|your \w+|they|there)(?:'ve| have| has| had|'re| are| were| lost| missed| cancell?ed| ran| run)\b/i;
export const willDo = (sentence: string): boolean => {
  const s = sentence.replace(/[’‘]/g, "'");
  return WILL_DO.test(s) && !(YOU_HAVE.test(s) && !/\b(?:we|i|we'll|i'll|you'll|you will|will)\b/i.test(s));
};
/** The sentence around a place in a text. */
export function around(text: string, i: number): string {
  const back = text.slice(Math.max(0, i - 400), i).split(/[.!?](?=\s)|\n/).pop() ?? "";
  return back + text.slice(i, i + 400).split(/[.!?](?=\s|$)|\n/)[0];
}
const MARKS = new Set([1, 30, 31, 60, 61, 90, 91]);
const WEEKS = new Set([1, 4, 5, 8, 9, 12, 13]);
/** `plan`: the text is the plan, or how the work runs. `counted`: the sources count the same thing with another number. */
export function planShape(text: string, x: Num, months: number, plan: boolean, counted: boolean): boolean {
  const before = text.slice(Math.max(0, x.index - 24), x.index);
  const rest = text.slice(x.end, x.end + 120);
  const v = x.value;
  if (x.unit === "%" || x.unit === "$" || x.unit === "x" || x.of !== undefined) return false;
  // "one of the managers", "the one thing", "no one".
  if (v === 1 && !/\d/.test(text.slice(x.index, x.end))) return true;
  if (v === 0 || x.unit === "#") return true;
  if (v === 2 && /\b(?:in|into)\s*$/i.test(before) && !x.unit) return true;
  if (/(?:^|\n)[ \t>*#-]*$/.test(before) && /^[.)](?:\s|$)/.test(rest)) return true;
  if (/\bthe\s*$/i.test(before) && v <= 3 && (!x.unit || (x.unit.startsWith("n:") && !/^\s*[a-z]+s\b/i.test(rest)))) return true;
  const sentence = around(text, x.index);
  const ours = plan || willDo(sentence);
  const span = !/\bfrom\s+(?:\d+\s*(?:days?\s*)?to\s*)?$/i.test(before) && !(/^\s*(?:days?\s*)?to\s+\d/i.test(rest) && /\bfrom\s*$/i.test(before));
  if ([30, 60, 90].includes(v) && span) {
    if (/^\s*[/,–-]\s*(?:60|90)\b/.test(rest) || /\b(?:30|60)\s*[/,–-]\s*$/.test(before) || /^\s*(?:,|and|or|to)\s*(?:day\s*)?(?:60|90)\b/i.test(rest)) return true;
    if (/^[\s-]+days?\b/i.test(rest) && (ours || /\b(?:first|next|a|the|over)\s*$/i.test(before))) return true;
  }
  if (x.label === "day" || x.label === "") return MARKS.has(v) || (!!x.opens && v <= 90);
  if (x.label === "week") return WEEKS.has(v) || (!!x.opens && v <= 13);
  if (x.label === "month") return v <= Math.max(3, months + 1);
  if (x.label === "quarter" || x.label === "year") return v === 1;
  if (x.label) return v <= 9;
  if (x.unit === "t:week" && v === 2 && /\b(?:first|every)\s*$/i.test(before)) return true;
  // How long a meeting we hold runs.
  if (x.unit === "t:minute" && ours && [15, 20, 30, 45, 60, 90].includes(v) && /\b(?:meet|call|review|session|huddle|check-?in|stand-?up|kickoff|talk|speak)\w*\b/i.test(sentence) && !YOU_HAVE.test(sentence) && /\b(?:we|i|our|weekly|monday|friday)\b/i.test(sentence)) return true;
  if (!Number.isInteger(v) || v > 9 || counted) return false;
  if (COUNTS_ITSELF.test(rest)) return ours || !YOU_HAVE.test(sentence);
  return COUNTS_WORK.test(rest) && ours;
}
/** Do the sources count this kind of thing already ("four pages")? Then another count of it is a claim, not the plan's shape. */
export const countedAs = (x: Num, k: FactMap): boolean => {
  if (!x.unit.startsWith("n:")) return false;
  const want = x.unit.slice(2).split(",");
  for (const set of k.values()) for (const u of set) if (u.startsWith("n:") && u.slice(2).split(",").some((w) => want.includes(w))) return true;
  return false;
};

const MONTH_NAMES = "January|February|March|April|May|June|July|August|September|October|November|December";
const WHEN_SAID = new RegExp(String.raw`\b(?:(?<=\b(?:in|by|of|since|until|till|through|from|to|this|last|next|every|on|before|after|and|or|early|late|mid|mid-|each|around|during) )(?:${MONTH_NAMES})|(?:January|February|April|June|July|August|September|October|November|December)|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?|(?<=\b(?:in|by|this|last|next|over|during|since|before|after) (?:the )?)(?:spring|summer|autumn|winter))\b`, "g");
/** A month, a weekday or a season as a fact ("You renew in November") that no source names. The plan's own days are its to set. */
export function datesNotSaid(text: string, said: Set<string>, plan: boolean, heading: boolean): Hit[] {
  if (plan) return [];
  const out: Hit[] = [];
  for (const m of text.matchAll(WHEN_SAID)) {
    const w = m[0].toLowerCase();
    // "Reclaim Fridays", "Calm before spring": a headline's color, not a date.
    if (heading && !MONTH_NAMES.toLowerCase().includes(w)) continue;
    if (said.has(w) || said.has(w.replace(/s$/, "")) || said.has(`${w}s`) || [...ABBR(w)].some((a) => said.has(a)) || willDo(around(text, m.index))) continue;
    out.push({ index: m.index, end: m.index + m[0].length, words: m[0] });
  }
  return out;
}
const CALENDAR = words("january february april june july august september october november december monday tuesday wednesday thursday friday saturday sunday mondays tuesdays wednesdays thursdays fridays spring summer autumn winter");
const ABBR = (w: string) => [w.slice(0, 3), w.slice(0, 4)];

/** Each number of a text as "value|unit", and each pair as "3/5": small enough to keep beside a draft, and none of the talk itself. */
export function numberFacts(text: string): string[] {
  const t = unstamped(text);
  const out = new Set<string>();
  for (const x of numbersOf(t)) {
    out.add(`${x.value}|${x.label && !x.unit ? `t:${x.label}` : x.unit}`);
    if (x.of !== undefined) out.add(`${x.value}/${x.of}`).add(`${x.of}|${x.unit}`);
  }
  for (const m of t.matchAll(/\b(?:a|one|1) (day|week|month|year|hour) and a half\b/gi)) out.add(`1.5|t:${m[1].toLowerCase()}`);
  // "A couple of managers", "a dozen vans", "half a dozen".
  for (const m of t.matchAll(/\b(?:(half a dozen)|(?:a )?(couple|pair)(?: of)?|(?:a |one |like )?(dozen))\s/gi)) out.add(`${m[1] ? 6 : m[2] ? 2 : 12}|${unitAfter(t.slice(m.index + m[0].length - 1, m.index + m[0].length + 160))}`);
  for (const m of t.matchAll(/\bhalf(?:[- ]an?)?[- ](day|week|month|year|hour)\b/gi)) out.add(`0.5|t:${m[1].toLowerCase()}`);
  // The amounts spoken prices mean ("eighteen five a month").
  const seen = new Set([...out].map((f) => f.split("|")[0]));
  for (const v of figuresIn(t)) if (!seen.has(String(v))) out.add(`${v}|$`);
  return [...out];
}

export type FactMap = Map<number, Set<Unit>>;
export function factMap(facts: Iterable<string>): { units: FactMap; pairs: Set<string> } {
  const units: FactMap = new Map();
  const pairs = new Set<string>();
  for (const f of facts) {
    const i = f.indexOf("|");
    if (i < 0) pairs.add(f);
    else {
      const v = Number(f.slice(0, i));
      if (!units.has(v)) units.set(v, new Set());
      units.get(v)!.add(f.slice(i + 1));
    }
  }
  return { units, pairs };
}
const PEOPLE = new Set(["rep", "lead", "person"]);
const fits = (want: Unit, has: Unit): boolean => {
  if (want === has || want === "" || has === "" || has === "*") return true;
  if (PEOPLE.has(want) && PEOPLE.has(has)) return want === "person" || has === "person";
  if (want.startsWith("n:") && has.startsWith("n:")) {
    const h = has.slice(2).split(",");
    return want.slice(2).split(",").some((w) => h.includes(w));
  }
  return false;
};
/** Did the sources say this number of this thing? */
export function saidNumber(x: { value: number; unit: Unit; of?: number }, k: { units: FactMap; pairs: Set<string> }): boolean {
  const has = (v: number, unit: Unit) => {
    const us = k.units.get(v);
    if (us && [...us].some((u) => fits(unit, u))) return true;
    // A quarter is three months; an hour is never part of a day here ("a 24-hour reply" isn't "one day a week").
    if (unit.startsWith("t:") && TIMES[unit.slice(2)] >= 1) {
      const days = v * TIMES[unit.slice(2)];
      for (const [w, set] of k.units) for (const u of set) if (u.startsWith("t:") && u !== unit && TIMES[u.slice(2)] >= 1 && Math.abs(w * TIMES[u.slice(2)] - days) <= days * 0.02) return true;
    }
    return false;
  };
  // "3 of 5" is one claim: the two numbers have to have been said together.
  if (x.of !== undefined) return k.pairs.has(`${x.value}/${x.of}`);
  return has(x.value, x.unit);
}

/* ---------- parts and sizes said without a number ---------- */

export interface Hit {
  index: number;
  end: number;
  words: string;
}
/** Each: how a page says it, how a source would (normalised text), and the percentages that mean the same. */
const SIZES: [RegExp, RegExp, number[]][] = [
  [/\b(?<!\bin )(?<!\bby )half (?:of|the|your|our|its|their|as)\b/gi, /(?<!\bin )(?<!\bby )(?<!\band a )\bhalf (?:of|the|your|our|its|their|my|as|are|is)\b/, [50]],
  [/\b(?:in|by) half\b/gi, /\b(?:in|by) half\b|\bhalved?\b/, [50]],
  [/\bhalv(?:e|ed|es|ing)\b/gi, /\bhalv(?:e|ed|es|ing)\b|\b(?:in|by) half\b/, [50]],
  [/\b(?:a|one|two)[- ]thirds?\b(?!(?: |-)party)/gi, /\bthirds?\b/, [33, 66, 67]],
  [/\b(?:a|one) quarter of\b|\bthree[- ]quarters of\b/gi, /\bquarters? of\b/, [25, 75]],
  [/\b(?:a|one) (?:fifth|tenth) of\b|\bby (?:a|one) (?:quarter|fifth|tenth)\b/gi, /\b(?:fifth|tenth) of\b|\bby (?:a|one) (?:quarter|fifth|tenth)\b/, [20, 10]],
  [/\bdoubl(?:e|ed|es|ing)\b(?![- ](?:check|down|click|entry|count|book|sided|edged)\w*)|\b(?:two|2)[- ]?fold\b|\btwice (?:as|the|your|what|that)\b/gi, /\bdoubl(?:e|ed|es|ing)\b|\btwice\b|\b2x\b/, [100]],
  [/\b(?:tripl(?:e|ed|es|ing)|three-?fold|quadrupl\w+|ten-?fold|(?:three|four|five|six|ten|\d+) times (?:as|the|your|more|what|over))\b/gi, /\b(?:tripl\w+|quadrupl\w+|threefold|tenfold|times (?:as|the|your|more|what|over)|\dx)\b/, []],
  [/\b(?:dozens?|hundreds|thousands|millions|billions|countless|scores) (?:of|in|more)\b|\b(?:a|two|three) (?:dozen|decades?)\b|\bdecades? (?:of|in)\b/gi, /\b(?:dozens?|hundreds|thousands|millions|billions|decades?)\b/, []],
];
/** The words said in one line with a size of this kind, worked out once for a set of sources. */
const SIZED = new WeakMap<string[], Map<number, Set<string>>>();
function sizedWith(lines: string[], i: number, src: RegExp): Set<string> {
  const by = SIZED.get(lines) ?? new Map<number, Set<string>>();
  SIZED.set(lines, by);
  let had = by.get(i);
  if (!had) by.set(i, (had = new Set(lines.filter((l) => src.test(l)).flatMap((l) => [...new Set(l.split(" "))].map(stem)))));
  return had;
}
/** "Cut ramp in half", "doubled pipeline", "dozens of clients": a size nobody gave is a figure nobody gave. It is known when a source gives it about the same thing. */
export function sizesNotSaid(text: string, lines: string[], k: FactMap): Hit[] {
  const out: Hit[] = [];
  for (const [i, [re, src, pct]] of SIZES.entries())
    for (const m of text.matchAll(re)) {
      if (pct.some((p) => k.get(p)?.has("%"))) continue;
      const near = new Set(norm(`${text.slice(Math.max(0, m.index - 60), m.index).split(/[.!?\n]/).pop()} ${text.slice(m.index + m[0].length, m.index + m[0].length + 60).split(/[.!?\n]/)[0]}`).split(" ").filter((w) => w.length >= 4 && !STOPS.has(w)).map(stem));
      const said = sizedWith(lines, i, src);
      if ([...near].some((w) => said.has(w))) continue;
      out.push({ index: m.index, end: m.index + m[0].length, words: m[0] });
    }
  return out;
}

/* ---------- names ---------- */

/** Roles, meetings, documents and the words of a plan: capitals here are a title, not somebody. */
const BIZ = words(`chief revenue sales marketing finance financial operations operating operator officer officers executive executives president vice head heads director directors manager managers management founder founders co-founder cofounder owner partner partners board team teams fractional interim senior junior lead leader leaders leadership account accounts customer customers client clients success product engineering people talent hr legal growth demand generation enablement development business commercial strategy strategic advisor adviser consultant coach rep reps
 day days week weeks month months quarter quarters year years phase step stage part option options sprint review reviews plan plans planning call calls meeting meetings session sessions scorecard scorecards playbook playbooks dashboard dashboards report reports reporting model models map audit assessment diagnostic diagnosis kickoff workshop workshops program process framework rhythm cadence forecast forecasts forecasting pipeline funnel onboarding coaching hiring training pricing proposal agreement engagement scope term terms investment summary outcomes proof results timeline next steps accept retainer deposit fee fees add-on services service statement work master project projects case study studies evidence bank section note notes appendix exhibit schedule deliverable deliverables goal goals target targets metric metrics kpi kpis okrs quota territory compensation comp crm data systems tools stack weekly daily monthly quarterly annual first second third final initial minimum total optional monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december spring summer autumn fall winter english american european british q1 q2 q3 q4 h1 h2 internet web ok okay north south east west i i'm i'd i'll i've`);
const ACRONYMS = words("cpa cpas mba phd dr mr mrs ms jd rn dds md ceo cfo coo cto cro cmo cpo cio chro cco ciso cso vp svp evp gm md ae aes sdr sdrs bdr bdrs csm csms am ams se ses hr pr it qa pm pms ops revops devops gtm icp icps arr mrr nrr grr acv tcv ltv cac cogs ebitda roi kpi kpis okr okrs sql sqls mql mqls crm erp api saas b2b b2c smb smbs abm plg slg rfp rfps rfi sow sows msa msas nda ndas sla slas faq pto pnl p&l gaap r&d q&a us usa uk eu uae nyc la sf ny am pm est pst cst gmt eod eow eom eoy asap fyi tbd tbc ok ai ml pdf csv url seo ppc cpc cpl ctr cta qbr qbrs mbr wbr dri raci meddic meddpicc bant spin swot smart llc inc ltd pllc iii ii iv vi i a an the and or of to in on for with at by from is it we you our your be do no not all new");
const COMPANY_WORD = words("labs lab inc llc ltd corp corporation company co group partners capital ventures holdings systems software technologies technology tech analytics health healthcare dental freight energy media bio biotech pharma data networks solutions consulting advisors associates industries logistics foods foundation bank financial insurance studios studio digital security robotics therapeutics field works");
/** Everyday tools: naming the one you'll meet on isn't naming a client. */
const TOOLS = words("slack zoom google gmail excel loom notion linkedin outlook powerpoint word meet docs sheets drive teams microsoft calendar slides granola calendly");
const TOOL_BEFORE = /\b(?:in|on|via|over|through|using|a|an|shared|by|your|our|into)\s+(?:shared\s+)?$/i;
/** Where a talk or a note happens: never a client by itself. */
const CHANNELS = words("slack zoom loom gmail excel calendly outlook powerpoint");
const AS_CLIENT = /\b(?:clients?|customers?|companies|brands|teams|like|as|including|at|with|for|helped|advised|by|from)\s+$/i;
const TOOL_AFTER = /^\s+(?:channel|call|calls|doc|docs|sheet|sheets|meeting|message|messages|thread|chat|dashboard|video|recording|slides?|calendar|workspace|file|folder|invite)\b/i;
const DELIVERS = /^(?:reviews?|plans?|calls?|scorecards?|playbooks?|dashboards?|reports?|meetings?|kickoffs?|models?|maps?|audits?|assessments?|programs?|process|frameworks?|rhythm|numbers?|forecasts?|engine|sprints?|workshops?|sessions?|huddles?|clinics?|standups?|guides?|templates?|checklists?|agendas?|memos?|briefs?|sheets?|profiles?|pages?|stages?|definitions?|criteria|targets?|goals?|terms?|summary|outcomes?|results|steps?)$/;
const ACTS = /^\s*(?:'s\b|’s\b|,\s*(?:the|our|your|who)\b|(?:said|says|told|asked|mentioned|runs?|leads?|led|owns?|manages?|reports?|joined|joins|wants?|will|has|had|is|was|signs?|decides?|approves?|heads|and [A-Z]|at [A-Z]|from [A-Z])\b)/;

/** What follows a name that opens a sentence: "Kestrel, our partner", "Bessemer says", "Delphine and Marcus", "Gainsight will", "Birchwell cut its misses", "Birchwell retainer". */
const AS_NAME = /^\s*(?:['’]s\b|,\s|(?:and|or|&)\s+\p{Lu}|(?:is|was|has|had|will|can|did|does|should|would|and I)\b|(?:cut|saw|grew|went|got|won|lost|hit|ran|built|made|took|brought|came|kept|paid|sold|found|chose|spent|knew|began|became|gave|left|told|said|did|beat|led|held|met|quit)\b|\p{Ll}+(?:s|ed)\b(?!\s+(?:and|or)\s+\p{Ll}+s?\b))/u;
/** A piece of work with a name before it: "Birchwell retainer". Not "Offboarding plan", nor "Deduplicate account lists". */
const NAMED_WORK = /^\s*(?:retainer|kick-?off|fee|price|project|way|playbook|plan|program|method|model|engagement|rollout|contract|deal|account|case|story|package|add-on|workshop|review|audit|phase|pilot|sprint|setup|set-up|team|board)\b(?!\s+\p{Ll}+s\b)/u;
const FORMS: [RegExp, string[]][] = [
  [/ies$/, ["y"]],
  [/ied$/, ["y"]],
  [/(?:'s|')$/, [""]],
  [/ings$/, ["", "e", "ing"]],
  [/([a-z])\1ing$/, ["$1"]],
  [/([a-z])\1ed$/, ["$1"]],
  [/ing$/, ["", "e"]],
  [/ed$/, ["", "e"]],
  [/ers?$/, ["", "e"]],
  [/est$/, ["", "e"]],
  [/es$/, ["", "e"]],
  [/s$/, [""]],
  [/ly$/, ["", "le"]],
];
const ENDS = /(?:tion|tions|sion|sions|ment|ments|ness|ity|ities|able|ible|ful|less|ance|ence|ship|ships|ively|ively|ized|ised|izing|ising|ize|ise)$/;
/** An everyday word, in any of its forms? */
export function plain(w0: string): boolean {
  const w = w0.toLowerCase().replace(/[’‘]/g, "'");
  if (PLAIN.has(w)) return true;
  for (const [re, tos] of FORMS) if (re.test(w)) for (const to of tos) if (PLAIN.has(w.replace(re, to))) return true;
  const two = w.match(/^([a-z]{3,})(?:work|sheet|book|line|board|room|time|day|out|over|down|off|way|point|mark|set|back|proof|wide|thing|keeper|keeping|maker|making|holder)s?$/);
  if (two && PLAIN.has(two[1])) return true;
  if (w.length >= 7 && ENDS.test(w) && !GIVEN.has(w)) return true;
  if (/-/.test(w)) return w.split("-").filter(Boolean).every((p) => plain(p) || /^\d+$/.test(p));
  return /^(?:un|re|pre|over|under|out|non|mis|co)/.test(w) && w.length >= 6 && PLAIN.has(w.replace(/^(?:un|re|pre|over|under|out|non|mis|co)/, ""));
}
interface Tok {
  w: string;
  index: number;
  end: number;
  cap: boolean;
}
const TOK = /\p{L}[\p{L}\p{N}]*(?:['’&.-][\p{L}\p{N}]+)*/gu;
const bare = (w: string) => w.toLowerCase().replace(/[’‘]/g, "'").replace(/'(?:s|ll|d|ve|re|m)?$|n't$/, "");
const FUNCTION = words("a an the and or of to in on for with at by from is are was were be as if so but nor yet we you your our i my he she they it its his her their this that these those who what when where why how which while with without within into onto over under after before during until through across per each every all both some any no not then than here there also just only once now next first last meet ask see let's before because since although unlike like about dear hi hello hey thanks thank both either neither together instead today tomorrow yesterday tonight");
/** Lines where every word is capitalised by style, so capitals say nothing. */
const titled = (toks: Tok[]) => {
  const long = toks.filter((t) => bare(t.w).length >= 4);
  return long.length >= 2 && long.filter((t) => t.cap).length / long.length >= 0.7 && toks.filter((t) => !t.cap && bare(t.w).length >= 4 && !FUNCTION.has(bare(t.w))).length < 2;
};

export interface Named {
  /** Lower-case words that are known names or known words. */
  words: Set<string>;
  /** Is this run of words together somewhere in the sources? */
  together: (phrase: string) => boolean;
}
/** The people and companies a text names that no source does. */
export function namesNotKnown(text: string, k: Named): Hit[] {
  const out: Hit[] = [];
  const known = (w: string) => {
    const b = bare(w);
    return k.words.has(b) || k.words.has(b.replace(/s$/, "")) || (/[-.&]/.test(b) && b.split(/[-.&]/).filter((p) => p.length > 1).every((p) => k.words.has(p)));
  };
  let at = 0;
  for (const line of text.split("\n")) {
    const base = at;
    at += line.length + 1;
    // Addresses are read whole.
    let l = line;
    for (const m of line.matchAll(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:com|io|ai|co|net|org|app|dev|example|us|health|bio)\b(?:\/\S*)?/gi)) {
      const site = norm(m[0].replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, ""));
      if (!k.together(site)) out.push({ index: base + m.index, end: base + m.index + m[0].length, words: m[0] });
      l = l.slice(0, m.index) + " ".repeat(m[0].length) + l.slice(m.index + m[0].length);
    }
    const toks: Tok[] = [...l.matchAll(TOK)].map((m) => ({ w: m[0], index: m.index, end: m.index + m[0].length, cap: /^\p{Lu}/u.test(m[0]) || /\p{Ll}\p{Lu}/u.test(m[0]) }));
    const title = titled(toks);
    for (let i = 0; i < toks.length; i++) {
      if (!toks[i].cap) continue;
      // A run of capitalised words with nothing but a space (or "&") between.
      let j = i;
      while (j + 1 < toks.length && toks[j + 1].cap && /^(?: | & |[’'] )$/.test(l.slice(toks[j].end, toks[j + 1].index))) j++;
      let run = toks.slice(i, j + 1);
      i = j;
      const pre = l.slice(0, run[0].index);
      const starts = /(?:^|[.!?:;•|]["”’)]?\s+|["“‘(\[]|[–—]\s*|\*\*?|\s-\s)\s*$/.test(pre) || /^[\s>*#-]*$/.test(pre) || /^\s*(?:\d+[.)]|[-*•])\s*$/.test(pre);
      const fine = (t: Tok) => {
        const b = bare(t.w);
        if (b.length < 2 || known(t.w) || BIZ.has(b) || BIZ.has(b.replace(/s$/, "")) || ACRONYMS.has(b)) return true;
        if (TOOLS.has(b) && (TOOL_BEFORE.test(l.slice(0, t.index)) || TOOL_AFTER.test(l.slice(t.end)) || (run.length > 1 && run.every((r) => TOOLS.has(bare(r.w)))))) return true;
        if (CHANNELS.has(b) && !AS_CLIENT.test(l.slice(0, t.index))) return true;
        if (/-/.test(b) && b.split("-").every((p) => plain(p) || BIZ.has(p) || known(p))) return true;
        return false;
      };
      const person = (t: Tok) => GIVEN.has(bare(t.w)) && !known(t.w);
      let bad: Tok[];
      const isTitle = title || (run.length === 1 && starts);
      if (isTitle) {
        bad = run.filter((t) => {
          const b = bare(t.w);
          if (fine(t) || FUNCTION.has(b)) return false;
          if (/^\p{Lu}{2,}$/u.test(t.w) && !title) return true;
          if (/\p{Ll}\p{Lu}/u.test(t.w)) return true;
          if (person(t) && (!EITHER.has(b) || !plain(b))) return true;
          if (person(t) && EITHER.has(b)) {
            const nx = toks[toks.indexOf(t) + 1];
            return ACTS.test(l.slice(t.end)) || (!!nx?.cap && !fine(nx) && !plain(nx.w));
          }
          if (plain(b)) return false;
          // A lone word opening a line is a verb as often as a name ("Unstick the pipeline"): it is somebody only when the line treats it so.
          return title || AS_NAME.test(l.slice(t.end)) || (!b.endsWith("ing") && NAMED_WORK.test(l.slice(t.end))) || run.length > 1;
        });
      } else {
        // The first word of a sentence is capitalised anyway.
        while (starts && run.length > 1 && FUNCTION.has(bare(run[0].w))) run = run.slice(1);
        if (starts && run.length > 1 && !fine(run[0]) && plain(run[0].w) && !person(run[0]) && run.slice(1).every(fine) && !COMPANY_WORD.has(bare(run[run.length - 1].w))) continue;
        bad = run.filter((t) => !fine(t));
        // "the Forecast Call", "a Growth Scorecard": a thing being delivered, in everyday words.
        if (bad.length && run.every((t) => fine(t) || (plain(t.w) && !person(t))) && DELIVERS.test(bare(run[run.length - 1].w))) bad = [];
        if (bad.length && !starts && run.length === 1 && FUNCTION.has(bare(run[0].w))) bad = [];
      }
      if (!bad.length && run.length > 1) {
        const phrase = norm(run.map((t) => t.w).join(" ")).replace(/'s$|'$/, "");
        const lastW = bare(run[run.length - 1].w);
        // Two known words that nobody put together: "Dana Ortiz", "Northwind Capital".
        const first = run.find((t) => GIVEN.has(bare(t.w)) && !BIZ.has(bare(t.w)));
        const next = first ? run[run.indexOf(first) + 1] : undefined;
        if (first && next && !BIZ.has(bare(next.w)) && !ACRONYMS.has(bare(next.w)) && !k.together(norm(`${first.w} ${bare(next.w)}`)) && (!title || !plain(next.w))) bad = [first, next];
        else if (COMPANY_WORD.has(lastW) && !k.together(phrase) && !(starts && plain(run[0].w) && k.together(phrase.slice(phrase.indexOf(" ") + 1))) && (/\b(?:clients? like|customers? like|work(?:ed)? (?:with|at|for)|such as|like|trusted by|helped|advised|for|at|from|including)\s+$/i.test(pre) || run.some((t) => known(t.w) && !BIZ.has(bare(t.w)) && !plain(t.w)))) bad = run;
      }
      if (!bad.length) continue;
      // The whole name goes: "Priya Whitfield", not half of it. A title before it ("CEO") stays.
      let a = run.indexOf(bad[0]);
      let b = run.indexOf(bad[bad.length - 1]);
      if (!isTitle || GIVEN.has(bare(bad[0].w))) {
        while (a > 0 && !BIZ.has(bare(run[a - 1].w)) && !ACRONYMS.has(bare(run[a - 1].w)) && !FUNCTION.has(bare(run[a - 1].w)) && !(title && plain(run[a - 1].w))) a--;
        while (b + 1 < run.length && !(title && !COMPANY_WORD.has(bare(run[b + 1].w)) && (plain(run[b + 1].w) || BIZ.has(bare(run[b + 1].w)))) && (!BIZ.has(bare(run[b + 1].w)) || COMPANY_WORD.has(bare(run[b + 1].w)))) b++;
      }
      const lastTok = run[b];
      const end = lastTok.end - (/['’]s$/.test(lastTok.w) ? 2 : 0);
      out.push({ index: base + run[a].index, end: base + end, words: l.slice(run[a].index, end) });
    }
  }
  return out;
}
/**
 * The names a text holds, to know them again later. Kept beside a draft, so it must never hold the
 * talk: only words capitalised in the middle of a sentence, in runs of up to four, and none at all
 * from a stretch written mostly in capitals (a title, a shouted transcript) or in a script with no
 * capitals. A speaker's name is kept whatever the script, once it is one: it opens two turns or
 * starts with a first name, and is short. "The board wants to fire him: ..." is talk, not a name.
 */
export function namesHeard(text: string): string[] {
  const out = new Set<string>();
  const turns = turnsOf(text);
  const label = (w: string) => norm(w.replace(/\([^)]*\)|,.*$/g, ""));
  const opened = new Map<string, number>();
  let before = "";
  for (const t of turns) {
    const w = label(t.who);
    // Lines going on from one name are one turn.
    if (w && w !== before) opened.set(w, (opened.get(w) ?? 0) + 1);
    before = w;
  }
  const short = (w: string) => w.length <= 40 && w.split(" ").length <= 3 && !/[\p{Lo}\p{M}]{7}/u.test(w.replace(/ /g, "").slice(0, /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Thai}/u.test(w) ? 40 : 0));
  for (const t of turns) {
    const who = label(t.who);
    if (who && short(who) && (opened.get(who)! >= 2 || GIVEN.has(who.split(" ")[0]))) for (const w of [who, ...who.split(" ")]) if (w.length >= 2 || /\p{Lo}/u.test(w)) out.add(w);
    // From two closed lists, whatever the capitals: a month or a season, a common first name.
    for (const m of t.text.toLowerCase().matchAll(/\p{L}+/gu)) if (CALENDAR.has(m[0]) || (GIVEN.has(m[0]) && !EITHER.has(m[0]) && !PLAIN.has(m[0]))) out.add(m[0]);
    for (const part of t.text.split(/[.!?…:;•|\n]+|["“”«»]/)) {
      const toks = [...part.matchAll(TOK)];
      const caps = toks.filter((m) => /^\p{Lu}/u.test(m[0]));
      if (!caps.length || (toks.length >= 3 && caps.length / toks.length > 0.5)) continue;
      let run: string[] = [];
      let last = -1;
      const flush = () => {
        if (run.length && run.length <= 4) for (const w of [run.join(" "), ...run]) out.add(w);
        run = [];
      };
      toks.forEach((m, i) => {
        const b = bare(m[0]);
        const cap = (i > 0 && /^\p{Lu}/u.test(m[0])) || /\p{Ll}\p{Lu}/u.test(m[0]) || (i === 0 && GIVEN.has(b) && !EITHER.has(b)) || (i === 0 && toks.length === 1 && /^\p{Lu}\p{Ll}/u.test(m[0]) && !plain(b));
        if (!cap || (last >= 0 && !/^(?: | & )$/.test(part.slice(last, m.index)))) flush();
        if (cap && !FUNCTION.has(b) && b.length >= 2 && b.length <= 30) run.push(b);
        last = m.index + m[0].length;
      });
      flush();
    }
  }
  return [...out];
}

/* ---------- praise, promises and results credited to the writer ---------- */

export interface Sentence {
  index: number;
  end: number;
  text: string;
}
export function sentencesOf(text: string): Sentence[] {
  const out: Sentence[] = [];
  let from = 0;
  const push = (to: number) => {
    const raw = text.slice(from, to);
    const lead = raw.match(/^[\s>]*(?:(?:[-*•]|#{1,3}|\d+[.)])\s+)?/)![0].length;
    const t = raw.slice(lead).trimEnd();
    if (t) out.push({ index: from + lead, end: from + lead + t.length, text: t });
    from = to;
  };
  for (const m of text.matchAll(/[.!?]+["”’)]*(?=\s)|\n+/g)) push(m.index + (m[0].startsWith("\n") ? 0 : m[0].length));
  push(text.length);
  return out;
}
const PRAISE = [
  /\b(?:multi[- ]?)?award[- ]?(?:winning|winner)\b|\bawards?\b(?=.{0,30}\b(?:won|for)\b)|\bwon\b.{0,20}\bawards?\b/i,
  /\btrusted by\b|\b(?:loved|chosen|used|relied on|endorsed|recommended|backed|vetted|praised) by\b(?! (?:your|the|our) (?:reps?|team|managers?|board|leaders?|ceo|cfo|finance|sales))/i,
  /\b(?:industry|market|world|category|nationally|globally|internationally)[- ]?(?:leading|class|renowned|recogni[sz]ed|beating|known|acclaimed)\b/i,
  /\bleading\s+(?!the\b|your\b|a\b|an\b|our\b|its\b|their\b|each\b|every\b|this\b|these\b|with\b|to\b|up\b|into\b|from\b|indicators?\b|causes?\b)(?:[\w-]+\s+){0,2}?(?:firms?|compan(?:y|ies)|brands?|experts?|providers?|operators?|consultan\w+|agenc(?:y|ies)|startups?|enterprises|advis[eo]rs?|practice|authorit(?:y|ies)|voices?|names?|choice|partners?|fractional|cros?|cfos?|cmos?|coos?|executives?|specialists?|practitioners?|minds?|saas|b2b)\b/i,
  /\b(?:a|the|one of the|as a) (?:\w+ )?(?:leading|premier|foremost|top|go-to|number one|best|most (?:trusted|experienced|respected|successful|sought[- ]after))\s+(?:[\w-]+\s+){0,2}?(?:firms?|compan(?:y|ies)|experts?|providers?|operators?|consultan\w+|agenc(?:y|ies)|advis[eo]rs?|practice|authorit(?:y|ies)|voices?|names?|choice|partners?|fractionals?|fractional \w+|cros?|cfos?|cmos?|coos?|executives?|specialists?|leaders?)\b/i,
  /\b(?:best[- ]in[- ]class|cutting[- ]edge|state[- ]of[- ]the[- ]art|top[- ](?:rated|tier|ranked|notch)|second to none|gold standard|unrivall?ed|unparall?eled|unmatched|unbeatable|renowned|acclaimed|prestigious|elite|sought[- ]after|highly (?:rated|regarded|respected|acclaimed)|well[- ]known|celebrated|visionary|thought leaders?|trailblaz\w+|pioneer(?:s|ed|ing)?|game[- ]chang\w+|revolutionary|groundbreaking|fastest[- ]growing|best[- ]selling)\b/i,
  /\bproven\b(?! (?:wrong|out|right|by your|in the call|way to (?:lose|fail|miss|waste)))|\b(?:strong|long|excellent|solid|outstanding|exceptional|impressive|successful|our|my|perfect|clear) (?:\w+ )?track record\b|\btrack record of\b/i,
  /\b(?:featured|seen|quoted|published|covered) (?:in|on)\b(?= (?:the )?[A-Z])|\brecogni[sz]ed (?:as|for|by)\b|\branked (?:#|no\b|number|among|first|in the|as)\b|\bvoted\b|\b(?:number one|no\. ?1)\b|(?<!\w)#1\b|\b(?:perfect|flawless|spotless) (?:\w+ )?(?:record|rate|score)\b|\bsuccess rate\b|\brated \d/i,
  /\b(?:certified|accredited|board[- ]certified|licensed|patented|exclusive|official|preferred|authori[sz]ed) (?:partners?|providers?|experts?|consultants?|coach(?:es)?|advis[eo]rs?|practitioners?|specialists?|professionals?|agency|reseller|by)\b|\b(?:certified|accredited) (?:in|by)\b|\b(?:i am|i'm|we are|we're) (?:fully )?(?:certified|accredited)\b/i,
  // Papers and past titles the writer is given: "a licensed CPA", "has an MBA", "a former CFO", "wrote the book on".
  /\b(?:am|is|as|has|have|hold|holds|with|and|'m|'s|’m|’s) (?:(?:an?|the|also|both|fully|his|her|their|my) )*(?:[a-z-]+ )?(?:licen[sc]ed|certified|chartered|accredited)\b(?! (?:leads?|opportunit\w+|pipeline|buyers?|accounts?|meetings?|prospects?|deals?|demand|hires?|candidates?))|\b(?:am|is|as|has|have|hold|holds|with|and|an?|'m|'s|’m|’s) (?:an? )?(?:CPA|MBA|CFA|PhD|JD)\b|\b(?:am|is|as|'m|'s|’m|’s) (?:an? |the )?(?:attorney|lawyer)\b|\b(?:am|is|as|'m|'s|’m|’s) (?:an? |the )?(?:former|ex)[- ](?:[\w-]+ ){0,2}?(?:cfo|ceo|coo|cro|cmo|cto|vp|founder|partner|director|president|head|banker|investor|auditor)\b|\bwrote the book\b|\b(?:extensive|deep|vast|wide|large|strong|broad|unmatched) (?:\w+ )?network\b/i,
  /\bguarant(?:ee|ees|eed|eeing)\b|\brisk[- ]free\b|\brefund(?:s|ed|able)?\b|\bpay nothing\b|\bmoney[- ]back\b|\b(?:no|zero)[- ]risk\b|\bor you don't pay\b|\bnever (?:fails?|misses?|lost|failed|missed)\b|\bwithout fail\b|\bon time,? every time\b|\b(?:pays|paid|paying) for itself\b|\bwait(?:ing)? ?list\b|\bsure[- ]fire\b|\bcan't (?:fail|lose|miss)\b|\bcertain to\b/i,
  /\b(?:extensive|deep|vast|unmatched|broad|rich|wealth of|years of|decades of|hands-on) (?:\w+ ){0,2}?(?:experience|expertise)\b|\b(?:an? |the )?(?:recogni[sz]ed |leading |true |real |industry |seasoned |veteran )?(?:experts?|authority|veterans?) (?:in|on|at)\b|\b(?:seasoned|veteran|world-class|expert) (?:\w+ )?(?:operators?|executives?|leaders?|cros?|cfos?|cmos?|coos?|sellers?|advis[eo]rs?|consultants?)\b/i,
  /\b(?:our|my) (?:\w+ )?(?:clients|customers) (?:love|rave|say|swear|agree|trust|always|consistently|typically|usually|often|routinely|regularly|see|get|achieve|report|enjoy|renew|average)\b/i,
  /\b(?:our|my) (?:previous|past|former|other|current|existing|long-time) (?:clients|customers)\b/i,
  /\b(?:most|every|all|many|several|other|past|previous) (?:of )?(?:our |my )?(?:clients|customers|companies (?:we|i) (?:work|help)\w*) (?:love|see|saw|get|got|achieve|achieved|report|reported|hit|grew|grow|renew|renewed|save|saved|cut|doubled)\b/i,
];
/** Praise said as a denial ("nobody does it better"). */
const PRAISE_NOT = /\b(?:better than (?:us|anyone|any other|the rest)|(?:nobody|no one)(?: else)? (?:(?:does|do|can do|will do) (?:it|this|that|what we do) (?:better|like|as)|delivers|matches (?:us|our)|comes close)|like no other|unlike any(?: other)?|no other (?:firm|operator|advis[eo]r|agency|consultant))\b/i;
const DENIED = /\b(?:no|not|never|n't|without|can't|cannot|nobody|don't|doesn't|won't|isn't|aren't|instead of|rather than|avoid|neither|nor)\b[^,;]{0,24}$|n't\b[^,;]{0,24}$/i;
/** The first praise or promise in a sentence, and its words. */
export function praiseIn(s: string): { words: string; all: string[] } | null {
  const all: string[] = [];
  for (const re of PRAISE) {
    const m = s.match(re);
    if (m && !DENIED.test(s.slice(0, m.index))) all.push(m[0]);
  }
  const not = s.match(PRAISE_NOT);
  if (not) all.push(not[0]);
  return all.length ? { words: all[0], all } : null;
}
const DID = "(?:grew|doubled|tripled|quadrupled|halved|cut|reduced|increased|raised|boosted|lifted|improved|scaled|built|rebuilt|delivered|generated|saved|turned|took|won|led|ran|run|launched|transformed|exceeded|hit|beat|beaten|accelerated|shortened|helped|coached|sold|drove|driven|closed|fixed|managed|trained|recovered|slashed|eliminated|achieved|secured|expanded|advised|supported|served|worked (?:with|at|for|inside)|done (?:this|that|it|exactly this|the same)|overhauled|restructured|designed|implemented|founded|brought|grown|taken|created|hired|repaired|solved|rescued|unlocked|partnered|used|applied|placed|owned|oversaw|set up|stood up|spent)";
const ADVERB = "(?:\\s+(?:have|has|had|also|then|recently|previously|already|once|personally|consistently|always|typically|usually|often|just|both|successfully|now|since|all|each|routinely|regularly|together|has been|have been))*";
const TENSED = /\b(?:have|has|had|'ve)\b|\b(?:last|previous|prior|past|former|other|another|similar|earlier) (?:\w+ )?(?:company|companies|role|roles|job|client|clients|firm|firms|year|team|teams|engagement|engagements|seat|seats|startup|startups)\b|\b(?:at|for|with|across|inside) (?:an? |two |three |four |five |several |many |\d+ )(?:\w+[ -]){0,3}(?:company|companies|firm|firms|team|teams|business|businesses|startup|startups|client|clients|group|clinics?|organi[sz]ations?|saas)\b|\bago\b|\bfrom\b.{1,40}\bto\b|\bat [A-Z]/;
const SAME_IN_ANY_TENSE = /^(?:cut|hit|beat|set up)$/i;
const OF_THE_DEAL = /\b(?:our|the|this|that|your|today's|yesterday's) (?:\w+ )?(?:call|calls|conversation|conversations|meeting|chat|discussion)\b|\bwe (?:spoke|talked|discussed|agreed|heard|met)\b|^(?:\W*\w+){0,6}?\W*(?:this|the|your) (?:plan|proposal|page|outline|scope|document|agenda|list|draft|engagement)\b/i;
const WHOSE = "(?:i|we|our (?:team|firm|clients?|customers?|work|approach|method)|my (?:team|firm|clients?|customers?|work|approach|last \\w+|previous \\w+))";
/** Does this sentence credit a past result to the writer ("I doubled pipeline at a software company")? Its verb and the words around it, or null. */
export function creditIn(s: string, self: string[], plan: boolean): { verb: string; rest: string } | null {
  const t = s.replace(/[’‘]/g, "'");
  const names = self.flatMap((n) => [n, n.split(/\s+/)[0]]).filter((n) => n.length >= 3).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const who = names.length ? `(?:${WHOSE}|${names.join("|")})` : WHOSE;
  const m = t.match(new RegExp(`\\b${who}(?:'ve|'d)?${ADVERB}\\s+(${DID})\\b(?!')`, "i"));
  if (m) {
    const verb = m[1];
    const rest = t.slice(m.index! + m[0].length);
    if (/'d$/i.test(m[0].slice(0, -verb.length).trim())) return null;
    // "I run the Monday review" is the plan; "I have run revenue teams" is a claim.
    if (/^run$/i.test(verb) && !/(?:\bhave|\bhas|\bhad|'ve)\b/i.test(m[0])) return null;
    if (SAME_IN_ANY_TENSE.test(verb) && !TENSED.test(t) && (plan || !/\bi\b/i.test(m[0]))) return null;
    if (/^(?:used|applied)$/i.test(verb) && !/^\s+(?:(?:this|it|that|them)\s+)?(?:at|with|for|in|across|inside)\b/i.test(rest)) return null;
    if (/^led$/i.test(verb) && /^\s+with\b/i.test(rest)) return null;
    if (/^spent$/i.test(verb) && !/\b(?:years?|decades?|career)\b/i.test(rest)) return null;
    if (OF_THE_DEAL.test(rest) && !TENSED.test(t)) return null;
    return { verb, rest };
  }
  // "At my last company, churn fell", "Churn fell by a third for our last client".
  const w = t.match(/\b(?:(?:at|in|for|with) (?:my|our|his|her|their) (?:last|previous|prior|former|other|past|first|recent) \w+(?: \w+)?|(?:for|with|at) (?:other|past|previous|similar|several|many) (?:clients|companies|teams|firms|businesses|startups)|(?:for|with|at|in) an? (?:similar|comparable|past|previous|former) (?:client|company|firm|business|team|startup)|(?:results|outcomes|wins) (?:we|i) (?:have )?(?:delivered|driven|produced|got|achieved))\b/i);
  if (w) return { verb: t.match(/\b(?:fell|rose|went|grew|dropped|climbed|doubled|improved|hit|cut|jumped|increased|moved|worked)\b/i)?.[0] ?? "", rest: t.slice(0, w.index!) + t.slice(w.index! + w[0].length) };
  return null;
}
const VERBS = [
  "grew grow grown growing raised raise increased increase boosted lifted lift improved improve scaled scale expanded up rose climbed higher jumped better doubled doubling tripled gained added more",
  "cut cutting reduced reduce shortened shorten slashed halved half eliminated fell down dropped lower lowered less fewer saved save faster",
  "built build rebuilt rebuild created create launched launch designed design wrote write made moved set implemented founded overhauled restructured fixed fix repaired solved stood started put introduced",
  "led lead leading ran run running managed manage coached coach trained train oversaw owned head headed took operated been was sat hired",
  "delivered generated achieved exceeded hit beat won win closed sold secured drove driven brought landed took",
  "helped help advised supported served worked work partnered",
  "done did run ran",
].map((x) => words(x));
const COUNTS_LITTLE = words("company companies client clients business team teams year years month months quarter quarters time times way one last previous other similar same first helped their them there where with from that this have been into than over across inside more most also then when what which while about after before");
/** A text of the member's own, read once. */
export interface OwnLine {
  words: Set<string>;
  stems: Set<string>;
  text: string;
}
export const ownLine = (text: string): OwnLine => {
  const ws = text.split(" ").filter(Boolean);
  return { words: new Set(ws), stems: new Set(ws.map(stem)), text };
};
/** Is a credited result in what the member put on file or said? */
export function creditKnown(c: { verb: string; rest: string }, sentence: string, lines: OwnLine[]): boolean {
  const verb = c.verb.toLowerCase().split(" ")[0];
  const kin = VERBS.filter((v) => v.has(verb));
  const general = !verb || VERBS[5].has(verb) || !kin.length;
  const want = [...new Set(norm(sentence).split(" ").filter((w) => (w.length >= 4 || /^\d+$/.test(w)) && !COUNTS_LITTLE.has(w) && !kin.some((v) => v.has(w)) && w !== verb).map(stem))];
  return lines.some((l) => {
    if (want.length && want.filter((w) => l.stems.has(w)).length / want.length < 0.7) return false;
    if (!want.length) return l.words.has(verb);
    if (/^(?:doubled|tripled|quadrupled|halved)$/.test(verb) && !l.stems.has(stem(verb)) && !/\b(?:twice|triple|double|half)\b/.test(l.text)) return false;
    // "went from 31 to 8" is a cut and a growth alike.
    return general || l.words.has(verb) || kin.some((v) => [...v].some((w) => l.words.has(w))) || /\bwent from\b|\bfrom \d/.test(l.text);
  });
}

/** The member's own turns of a call, normalised: what they said of themselves is theirs. With no names in the text, nothing. */
export function ownTurns(call: string, self: string[]): string[] {
  const me = self.find((n) => n.trim());
  return turnsOf(call).filter((t) => t.who && ((me && isMe(t.who, me)) || /^me$/i.test(t.who))).map((t) => norm(t.text));
}
/** Who said these words, by the call's own names, or "". */
export function speakerOf(call: string, quote: string): string {
  const q = norm(quote);
  return q ? (turnsOf(call).find((t) => t.who && ` ${norm(t.text)} `.includes(` ${q} `))?.who ?? "") : "";
}
