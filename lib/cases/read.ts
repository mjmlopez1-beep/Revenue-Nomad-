/**
 * How an old case is read, without changing a word of what is saved: which part of a saved result is the number and which is only
 * its date, whether a text is a run of short labels with a sentence each, the member's own title without someone else's name in
 * it, and which line still holds a blank in brackets. Used by every reader of a case (./paper.ts, ./compose.ts, ../evidence).
 *
 * A quarter, a month, a year or a week is never a before or an after. Nothing is worked out or added. Pure, no imports with an
 * outside package: safe in the browser.
 */
import { askedIn, withUnit } from "../evidence/types";
import { changeOf, joinAnd, upperStart } from "./words";

const tidy = (x: unknown) => String(x ?? "").replace(/\s+/g, " ").trim().replace(/[.;,]+$/, "").trim();

/* ---------- dates ---------- */

const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const YEAR = "(?:19|20)\\d{2}";
const YR = `(?:,?\\s+(?:of\\s+)?(?:${YEAR}|['’]\\d{2}))?`;
const NTH = "(?:first|second|third|fourth|last|final|next|1st|2nd|3rd|4th)";
/** One point in time or one stretch of it, written any of the ways people write one. */
const WHEN = [
  `q[1-4]${YR}`,
  `[1-4]q${YR}`,
  `h[12]${YR}`,
  `quarter\\s+[1-4]${YR}`,
  `fy\\s?(?:${YEAR}|\\d{2})`,
  `${MONTH}(?:\\s+\\d{1,2}(?:st|nd|rd|th)?)?${YR}`,
  `\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}${YR}`,
  `(?:spring|summer|fall|autumn|winter)${YR}`,
  `${YEAR}(?:[-/](?:0?[1-9]|1[0-2])(?:[-/]\\d{1,2})?)?`,
  `(?:0?[1-9]|1[0-2])/(?:\\d{1,2}/)?(?:${YEAR}|\\d{2})`,
  "(?:day|week|month|quarter|year|sprint)\\s+(?:\\d{1,3}|one|two|three|four|five|six|twelve)",
  `(?:the\\s+)?${NTH}\\s+(?:\\d+\\s+)?(?:day|week|month|quarter|half|year)s?(?:\\s+of\\s+(?:q[1-4]|${MONTH}|${YEAR}))?${YR}`,
  "(?:this|last|next)\\s+(?:week|month|quarter|year|spring|summer|fall|winter)",
  "(?:today|now|launch|kickoff|day one|the start|the end)",
].join("|");
const PART = "(?:(?:the\\s+)?(?:early|mid|middle\\s+of|late|start\\s+of|beginning\\s+of|end\\s+of|year[- ]end)[-\\s]+)?(?:the\\s+)?";
const ONE = `${PART}(?:${WHEN})`;
const isWhen = (x: string) => new RegExp(`^${ONE}$`, "i").test(tidy(x));
/** "Q1 to Q3 2026", "in late June", "by Nov 28, 2022", "over 6 months", "between May and July": the rest of a value, when it only says when. */
const SPAN = `(?:from\\s+|between\\s+)?${ONE}\\s*(?:to|through|and|until|[-–])\\s*${ONE}`;
const LASTS = "(?:in|over|within|after|across|during)\\s+(?:(?:just|only|under|about|less\\s+than|the\\s+first|the\\s+last)\\s+)?(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|a)\\s+(?:days?|weeks?|months?|quarters?|years?)";
const REST = new RegExp(`^(?:${SPAN}|(?:(?:in|by|at|as\\s+of|on|during|through|since|around|before|after|for|until)\\s+)${ONE}|\\(?${ONE}\\)?|${LASTS})$`, "i");

/* ---------- values ---------- */

const NEAR = "(?:(?:about|around|over|under|nearly|almost|roughly|approximately|up\\s+to|more\\s+than|less\\s+than|fewer\\s+than|~)\\s*)?";
const AMOUNT = "[-+]?(?:[$€£]\\s?)?\\d[\\d,]*(?:\\.\\d+)?(?:\\s?(?:%|percent\\b|(?:x|k|m|mm|b|bn)\\b|(?:thousand|million|billion)\\b))?\\+?";
const VALUE = new RegExp(`^(?:an?\\s+|the\\s+)?(${NEAR}${AMOUNT})(.*)$`, "i");

interface Side {
  /** The value alone ("$11.93M"), or all of it when nothing in it is a date. */
  v: string;
  /** The date said with it ("by Nov 28, 2022"). */
  when: string;
  /** It is only a date. */
  only: boolean;
}
/** One side of a result as saved: its value, and the date said with it. */
export function sideOf(raw: string): Side {
  const t = tidy(raw);
  if (!t) return { v: "", when: "", only: false };
  if (isWhen(t)) return { v: "", when: t, only: true };
  const m = VALUE.exec(t);
  if (!m) return { v: t, when: "", only: false };
  const rest = m[2].replace(/^[\s,(]+/, "").replace(/\)$/, "").trim();
  if (!rest) return { v: tidy(m[1]), when: "", only: false };
  if (REST.test(rest)) return { v: tidy(m[1]), when: rest, only: false };
  // "a $34.0M peak in late August", "94 days in Q1": a word or two of what it is, then the date.
  const two = /^(\S+(?:\s+\S+){0,2}?)[,\s]+((?:from|between|in|by|at|as\s+of|on|during|through|since|over|within|after)\s+.+)$/i.exec(rest);
  if (two && REST.test(two[2])) {
    const unit = /^(?:days?|hours?|weeks?|months?|minutes?|years?|points?|times|per\s+\w+|an?\s+\w+)$/i.test(two[1]);
    return unit ? { v: `${tidy(m[1])} ${two[1]}`, when: two[2], only: false } : /[$€£%]/.test(m[1]) ? { v: tidy(m[1]), when: `${two[1]} ${two[2]}`, only: false } : { v: `${tidy(m[1])} ${two[1]}`, when: two[2], only: false };
  }
  return { v: t, when: "", only: false };
}

/** A result as it reads: values are values, and dates are kept beside them. */
export interface Result {
  k: string;
  before: string;
  after: string;
  change?: string;
  /** When the before was ("in late June"). */
  was?: string;
  /** When the after was ("by Nov 28, 2022"), or the whole stretch ("Q1 to Q3 2026"). */
  when?: string;
}
const DANGLING = /\s+(?:up|down|(?:increased|grew|rose|climbed|improved|went|moved|fell|dropped|decreased)(?:\s+(?:up|down))?)$/i;
const label = (k: string) => {
  const t = tidy(k).replace(/:$/, "");
  const cut = t.replace(DANGLING, "").trim();
  return cut || t;
};
/** The only amount in a label, when it starts or ends it: "Closed $4.2M" is "$4.2M" closed. */
function amountIn(k: string): { k: string; v: string; last: boolean } | null {
  const t = tidy(k);
  const end = new RegExp(`^(.+?)[\\s:]+(${NEAR}${AMOUNT})$`, "i").exec(t);
  if (end && !isWhen(end[2]) && !/\d/.test(end[1])) return { k: upperStart(end[1].replace(/\s+(?:to|by|of|at|was|is|were)$/i, "")), v: end[2], last: true };
  const start = new RegExp(`^(${NEAR}${AMOUNT})\\s+(\\p{L}.+)$`, "iu").exec(t);
  if (start && !isWhen(start[1]) && !/\d/.test(start[2])) return { k: upperStart(start[2]), v: start[1], last: false };
  return null;
}
/**
 * One saved result, read. "Quarterly sales value up 33.5%" with "Q1" and "Q3 2026" is up 33.5%, over Q1 to Q3 2026. Null: nothing
 * in it is a number, only dates, so there is no result to show large.
 */
export function resultOf(o: { k: string; before: string; after: string; unit?: string; change?: string; was?: string; when?: string }): Result | null {
  const k = tidy(o.k);
  if (!k) return null;
  if (o.change && !tidy(o.after)) return { k, before: "", after: "", change: o.change, ...(o.when ? { when: o.when } : {}) };
  // Read once already.
  if (o.was || o.when) return { k, before: o.before, after: o.after, ...(o.was ? { was: o.was } : {}), ...(o.when ? { when: o.when } : {}) };
  // With its unit a bare 2010 is 2010 days, not a year.
  const bare = (v: string) => (o.unit && /^\d+$/.test(tidy(v)) ? { v: withUnit(tidy(v), o.unit), when: "", only: false } : ((s) => (s.v && o.unit ? { ...s, v: withUnit(s.v, o.unit) } : s))(sideOf(v)));
  let [b, a] = [bare(o.before), bare(o.after)];
  // "Grew revenue from 2024 to 2025 by 45%": the change comes after the dates.
  const late = new RegExp(`^(${ONE}),?\\s+(?:by|up|down)\\s+(${AMOUNT})$`, "i").exec(tidy(o.after));
  if (b.only && late) {
    const x = changeOf(`${k} by ${late[2]}`);
    return x ? { ...x, before: "", after: "", when: `${b.when} to ${late[1]}` } : { k, before: "", after: late[2], when: `${b.when} to ${late[1]}` };
  }
  if (b.only || a.only) {
    if (b.only && a.only) {
      const when = `${b.when} to ${a.when}`;
      const x = changeOf(k.replace(/:\s*/, " "));
      if (x) return { ...x, before: "", after: "", when };
      const v = amountIn(k);
      return v ? (v.last ? { k: v.k, before: "", after: "", change: v.v, when } : { k: v.k, before: "", after: v.v, when }) : null;
    }
    // One side is a number and the other a date: "Revenue up", 2024, 45% is up 45%. Without a word for which way, the number is
    // only a number, and nothing says what it came to (oneDated).
    const v = b.only ? a.v : b.v;
    if (!v) return null;
    const x = changeOf(`${k} ${v}`);
    const [d, own] = b.only ? [`since ${b.when}`, a.when] : [`by ${a.when}`, b.when];
    if (x) return { ...x, before: "", after: "", when: own || d };
    if (b.only) return { k: label(k), before: "", after: v, when: [`from ${b.when}`, a.when].filter(Boolean).join(", ") };
    return { k: label(k), before: "", after: v, when: [b.when, `to ${a.when}`].filter(Boolean).join(" ") };
  }
  if (!a.v && !b.v) return null;
  const only = !a.v;
  return { k: label(k), before: only ? "" : b.v, after: a.v || b.v, ...(b.when && !only ? { was: b.when } : {}), ...(a.when || (only && b.when) ? { when: a.when || b.when } : {}) };
}
/** The changes a member wrote with no before and after ("Win rate up 9 points from January to June."), read the same way. */
export function resultsIn(numbers: string): Result[] {
  const out: Result[] = [];
  for (const x of String(numbers ?? "").split(/\n|;|\.(?=\s|$)/).map(tidy).filter(Boolean)) {
    const all = changeOf(x);
    const cut = all ? null : new RegExp(`^(.+?),?\\s+(${SPAN}|${LASTS}|(?:in|by|since|during)\\s+${ONE})$`, "i").exec(x);
    const c = all ?? (cut ? changeOf(cut[1]) : null);
    if (c) out.push({ ...c, before: "", after: "", ...(cut ? { when: cut[2].replace(/^(?:from|between)\s+/i, "") } : {}) });
  }
  return out;
}
/** A number saved beside one date, with no word for what it did: it leads no page, and no sentence says what it came to. */
export const oneDated = (n: Pick<Result, "before" | "change" | "when">): boolean => !n.before && !n.change && !!n.when && /^from\s|(?:^|\s)to\s/i.test(n.when) && !isSpan(n.when) && !SPANNED.test(n.when);
/** "2022 closed won went from $8.28M in late June to $11.93M by Nov 28, 2022": every word of a result, in order. */
export function resultSentence(n: Result): string {
  const end = (v: string, w?: string) => [v, w].filter(Boolean).join(" ");
  if (n.change) return `${n.k} ${end(n.change, n.when && (REST.test(n.when) && !isSpan(n.when) ? n.when : `from ${n.when}`))}`;
  if (n.before) return `${n.k} went from ${end(n.before, n.was)} to ${end(n.after, n.when)}`;
  if (oneDated(n)) return `${n.k}: ${n.after}, ${n.when}`;
  return `${n.k} came to ${end(n.after, n.when && isSpan(n.when) ? `from ${n.when}` : n.when)}`;
}
const SPANNED = new RegExp(`^${SPAN}$`, "i");
const isSpan = (x: string) => new RegExp(`^${ONE}\\s+to\\s+${ONE}$`, "i").test(x);
/** The same, for a result only one reader words: "Win rate went from 22% to 31%." Never "went from Q1 to Q3". */
export function wentWords(o: { k: string; before: string; after: string; unit?: string }): string {
  if (isWhen(o.before) !== isWhen(o.after)) {
    const r = resultOf(o);
    if (r) return resultSentence(r);
  }
  const [b, a] = [withUnit(o.before, o.unit), withUnit(o.after, o.unit)];
  return isWhen(o.before) ? `${o.k} from ${b} to ${a}` : `${o.k} went from ${b} to ${a}`;
}
/** A saved result for a reader that only has a before and an after: "Quarterly sales value", "up 33.5%, Q1 to Q3 2026". One that is two values comes back as it is. */
export function plainOf<O extends { k: string; before: string; after: string; unit?: string }>(o: O): O | null {
  if (!isWhen(o.before) && !isWhen(o.after)) return o;
  const r = resultOf(o);
  return r && { ...o, k: r.k, before: "", after: [r.change ?? r.after, r.when].filter(Boolean).join(", "), unit: undefined };
}
/** Both ends are numbers, so a note may say "from 22% to 31%". */
export const twoEnds = (o: { before: string; after: string }) => !!tidy(o.before) && !!tidy(o.after) && !isWhen(o.before) && !isWhen(o.after);

/* ---------- a run of labels ---------- */

export interface Built {
  name: string;
  detail: string;
}
const sentences = (t: string) => t.match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|$)|[^\s]+/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
/** "Wrote the sales process" says what was done. It is no label for the sentence after it. */
const DID = /^(?:\w+ed|wrote|built|ran|set|led|cut|took|made|held|began|got|won|sold|kept|found|brought|taught|grew|drove|met|did|put|gave|went|sat|spent|rebuilt|rewrote|oversaw)\b/i;
/** Up to 5 words that name a thing: no "I", and a capital first. */
const isLabel = (x: string) => {
  const t = x.replace(/[.:]$/, "").trim();
  return !!t && !DID.test(t) && t.length <= 40 && t.split(/\s+/).length <= 5 && /^[\p{Lu}\d]/u.test(t) && !/[!?…,;]/.test(t) && !/^(?:I|We|He|She|They|It|This|That|There)\b/.test(t);
};
/**
 * "Weekly L10. Run on the EOS format. Coaching. One-to-ones with every rep." as its short list. Null: it is ordinary prose, or
 * there are fewer than two. Every word stays, in its order.
 */
export function pairsOf(text: string): Built[] | null {
  const raw = String(text ?? "").trim();
  if (!raw) return null;
  const lines = raw.split(/\n+/).map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean);
  const split = (x: string): Built | null => {
    const m = /^([^.:·]{2,40})\s*(?:[.:]\s+|\s·\s+)(\S.*)$/.exec(x);
    return m && isLabel(m[1]) ? { name: m[1].trim(), detail: m[2].trim() } : null;
  };
  if (lines.length > 1) {
    const got = lines.map(split);
    if (got.filter(Boolean).length >= Math.max(2, lines.length - 1)) return got.map((x, i) => x ?? { name: lines[i].replace(/\.$/, ""), detail: "" });
    return null;
  }
  // "Coaching: weekly one-to-ones. Forecast: one number a week."
  const xs = sentences(raw);
  const colons = xs.map((x) => /^([^:]{2,40}):\s+(\S.*)$/.exec(x)).map((m) => (m && isLabel(m[1]) ? { name: m[1].trim(), detail: m[2].trim() } : null));
  if (xs.length >= 2 && colons.every(Boolean)) return colons as Built[];
  // A label, then a sentence or more until the next label. Labels are shorter than what follows them.
  if (xs.length < 4 || !isLabel(xs[0]) || isLabel(xs[1]) === false && xs[1].length < xs[0].length) return null;
  const out: Built[] = [];
  for (let i = 0; i < xs.length; i++) {
    const words = xs[i].split(/\s+/).length;
    const next = xs[i + 1];
    const starts = isLabel(xs[i]) && /\.$/.test(xs[i]) && words <= 4 && !!next && next.length > xs[i].length;
    // Straight after a label comes what it says, however short.
    if (out.length && !out[out.length - 1].detail) out[out.length - 1].detail = xs[i];
    else if (starts) out.push({ name: xs[i].replace(/\.$/, ""), detail: "" });
    else if (out.length) out[out.length - 1].detail += ` ${xs[i]}`;
    else return null;
  }
  // Prose with one short sentence in it is still prose.
  return out.length >= 2 && xs.length / out.length <= 2.5 ? out : null;
}

/* ---------- what was done, in a line ---------- */

const HEAD_MAX = 90;
/** The first thing the member did, in their own words, short enough for a headline. "" when no part of it is. */
export function doneLine(did: string): string {
  const list = pairsOf(did);
  if (list) {
    const names = list.slice(0, 3).map((x, i) => (i && !/[A-Z].*[A-Z]|\d/.test(x.name.split(" ")[0]) ? x.name.charAt(0).toLowerCase() + x.name.slice(1) : x.name));
    const t = joinAnd(names);
    return t.length <= HEAD_MAX ? t : list[0].name;
  }
  const bare = (x: string) => upperStart(tidy(x).replace(/^(?:i|we)(?:'ve|’ve| have)?\s+/i, ""));
  for (const x of sentences(String(did ?? "").replace(/\s+/g, " ")).map(bare).slice(0, 3)) {
    if (askedIn(x).length || x.split(" ").length < 2) continue;
    if (x.length <= HEAD_MAX) return x;
    // The part before its own comma, semicolon or colon says a whole thing too.
    const cut = x.split(/[;:,]\s/)[0];
    if (cut.length >= 20 && cut.length <= HEAD_MAX) return cut;
  }
  return "";
}

/* ---------- the member's own title ---------- */

const HELD = /\s*[([,]?\s*(?:the\s+)?(?:seat|role|position)?\s*(?:is|was)?\s*(?:now\s+)?(?:held|filled|run|led)\s+by\s+[^)\]]*[)\]]?\s*$/i;
/** A title without the end that says who else held the seat. The member's own typed one is never asked (CaseStudy.titled). */
export const roleOf = (role: string): string => tidy(role).replace(HELD, "").trim() || tidy(role);
const ACTED = /^(?:placed|hired|recruited|sourced|introduced|found|staffed|supported|worked|served|acted|helped|led|ran)\b\s*(?:as\s+)?(?:the\s+|an?\s+|our\s+)?/i;
/** It says more than a title does: long, in brackets, or a thing done. Then short ones are offered. */
export const oddRole = (role: string): boolean => ((t) => !!t && (t.length > 40 || /[()[\]]/.test(t) || ACTED.test(t) || HELD.test(role)))(tidy(role));
/** Short titles to pick from: their own on Merlin, then one for the kind of work. Never one that says they held a seat they filled. */
export function shortRoles(role: string, o: { title?: string; fn?: string }): string[] {
  const own = roleOf(role).replace(/\s*[([].*$/, "").trim();
  const xs = [tidy(o.title), ACTED.test(own) || own.length > 40 ? "" : own, o.fn ? `Fractional ${o.fn} leader` : "", "Fractional advisor"];
  return xs.filter((x, i): x is string => !!x && x.length <= 40 && !oddRole(x) && xs.indexOf(x) === i).slice(0, 3);
}
