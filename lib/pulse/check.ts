/**
 * What a reader brings back from a call is checked here, word by word, before a member sees it (RN_PULSE). Pure.
 *
 *   blanked     emails, phone numbers and links out of the words before they leave Merlin
 *   saidIn      a quote is in the text, word for word
 *   numbersIn   every number of a line was said: "12", "twelve", "$60,000", "60k" and "sixty thousand" read as the same
 *   leftKind    a line that is private by its words, whatever the reader called it
 *   bitsFor     the few lines of a transcript a claim should be in, so the rest of it never leaves
 */
import type { LeftKind } from "./types";

export const blanked = (t: string): string =>
  t
    .replace(/[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu, "[email]")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link]")
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|io|co|net|org|ai|app|dev|us|uk|example)\/\S+/gi, "[link]")
    .replace(/(?<![\d$€£.,])(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]?\d{4}(?!\d)/g, "[phone]")
    .replace(/(?<![\d$€£.,])\+\d[\d\s().-]{8,16}\d/g, "[phone]");

/** Words only: case, quotes, dashes and commas don't count. */
export const plain = (t: string): string =>
  t
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\p{L}\p{N}%$']+/gu, " ")
    .trim();
export function saidIn(quote: string, text: string, least = 3): boolean {
  const q = plain(quote);
  return q.split(" ").length >= least && ` ${plain(text)} `.includes(` ${q} `);
}

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const BIG: Record<string, number> = { hundred: 100, thousand: 1000, million: 1_000_000, billion: 1_000_000_000, k: 1000, m: 1_000_000, mm: 1_000_000, b: 1_000_000_000, bn: 1_000_000_000 };
/** The numbers in some words, as values. "One" alone is a word, not a count. */
export function numbersOf(text: string): Set<number> {
  const out = new Set<number>();
  const t = text.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1").match(/\d+(?:\.\d+)?|[a-z]+/g) ?? [];
  for (let i = 0; i < t.length; i++) {
    let v: number | null = null;
    let lone = false;
    if (/^\d/.test(t[i])) v = Number(t[i]);
    else if (t[i] in TENS) {
      v = TENS[t[i]];
      const u = ONES.indexOf(t[i + 1] ?? "");
      if (u > 0 && u < 10) (v += u), i++;
    } else if (ONES.includes(t[i])) {
      v = ONES.indexOf(t[i]);
      lone = v === 1;
    } else if (t[i] === "a" && /^(hundred|thousand|million)$/.test(t[i + 1] ?? "")) v = 1;
    if (v === null) continue;
    let scaled = false;
    while (t[i + 1] !== undefined && Object.hasOwn(BIG, t[i + 1])) (v *= BIG[t[++i]]), (scaled = true);
    if (lone && !scaled) continue;
    out.add(Math.round(v * 1e6) / 1e6);
  }
  return out;
}
export function numbersIn(line: string, said: string): boolean {
  const have = numbersOf(said);
  return [...numbersOf(line)].every((n) => have.has(n));
}

const LEFT: [LeftKind, RegExp][] = [
  ["private", /\b(health|sick|ill(?:ness)?|surgery|hospital|doctor|pregnan\w*|maternity|paternity|parental leave|medical|cancer|therapy|divorce\w*|funeral|bereave\w*|passed away|family (?:matter|emergency))\b/i],
  ["price", /\b(discount\w*|pric(?:e|es|ing)|retainer|invoice\w*|(?:my|your|our|hourly|day|monthly) rate|rate card|concession\w*)\b/i],
  ["staffing", /\b(lay(?:ing)?[ -]?offs?|laid off|let(?:ting)? \w+ go|fir(?:e|ed|ing) (?!up|off)\w+|terminat\w+|headcount|backfill\w*|severance|resign\w*|quit(?:ting)?|replac(?:e|ing) (?:him|her|them)|salary|salaries|comp plan|compensation)\b/i],
  ["person", /\b(under-?perform\w*|performance (?:plan|issue|review|concern)\w*|\bpip\b|not pulling|struggling to keep up|bad fit|written warning|weak link)\b/i],
];
/** Private by its words. A health company's own work is not a health matter: its name is taken out before looking. */
export function leftKind(line: string, o: { client: string; others: readonly string[] }): LeftKind | null {
  const bare = line.replace(new RegExp(o.client.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ").replace(/\bhealth ?care\b|\bhealth (?:system|plan|network|score)s?\b/gi, " ");
  // Another client first: its own name can hold a word below ("Coppervale Health").
  const low = ` ${plain(line)} `;
  if (o.others.some((n) => plain(n).length >= 4 && low.includes(` ${plain(n)} `))) return "client";
  for (const [k, re] of LEFT) if (re.test(bare)) return k;
  return null;
}

/* ---------- a few lines of a transcript ---------- */

export interface Turn {
  who: string;
  text: string;
}
/** A transcript's "Name: words" lines, long turns cut at a sentence. */
export function turnsOf(transcript: string): Turn[] {
  const out: Turn[] = [];
  for (const l of transcript.split("\n")) {
    const m = /^([^:\n]{1,60}?):\s+(.*)$/.exec(l);
    const who = m ? m[1] : (out.at(-1)?.who ?? "");
    const text = (m ? m[2] : l).trim();
    if (!text) continue;
    let buf = "";
    for (const s of text.match(/[^.!?]+[.!?]*\s*/g) ?? [text]) {
      if (buf && buf.length + s.length > 320) {
        out.push({ who, text: buf.trim() });
        buf = "";
      }
      buf += s;
    }
    if (buf.trim()) out.push({ who, text: buf.trim() });
  }
  return out;
}
const STOP = new Set("the and for with that this from they them their there then than have has had was were will would could should your you our ours are not but all any can did does done into over about after before week call said".split(" "));
const keysOf = (t: string) => new Set([...plain(t).split(" ").filter((w) => (w.length >= 4 || /\d/.test(w)) && !STOP.has(w)).map((w) => (w.length > 5 ? w.slice(0, 5) : w))]);
/** The part of a transcript a claim should be in: the best turn with the one before and after it. Null when nothing is near. */
export function bitsFor(claim: string, turns: readonly Turn[], max = 700): string | null {
  const keys = keysOf(claim);
  const nums = numbersOf(claim);
  let best = -1;
  let top = 0;
  turns.forEach((t, i) => {
    const k = keysOf(t.text);
    const n = numbersOf(t.text);
    const score = [...keys].filter((x) => k.has(x)).length + 2 * [...nums].filter((x) => n.has(x)).length;
    if (score > top) (top = score), (best = i);
  });
  if (best < 0 || top < Math.min(2, keys.size)) return null;
  const line = (t: Turn) => `${t.who}: ${t.text}`;
  let out = line(turns[best]);
  for (const i of [best - 1, best + 1, best + 2]) {
    const t = turns[i];
    if (!t || out.length + t.text.length > max) continue;
    out = i < best ? `${line(t)}\n${out}` : `${out}\n${line(t)}`;
  }
  return out.slice(0, max + 330);
}
const PRAISE = /\b(great job|amazing|awesome (?:job|work)|fantastic|incredible|love (?:this|it|what|how|the)|so happy|really happy|thrilled|impressed|best (?:decision|hire|thing|month|quarter|call)|game[- ]changer|thank you so much|couldn't have|exactly what we|huge help|appreciate (?:you|all|everything)|proud of|blown away|excellent (?:job|work))\b/i;
/** The few turns that may hold praise, never the member's own. */
export const praiseTurns = (turns: readonly Turn[], me: string, max = 3): Turn[] => turns.filter((t) => t.who !== me && t.text.length <= 700 && PRAISE.test(t.text)).slice(0, max);
