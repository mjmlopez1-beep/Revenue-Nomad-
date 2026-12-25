/**
 * A proposal the member already sent, turned into their template: the parts that are their own words are
 * kept word for word with the old client taken out; the parts about the old client are kept as a heading
 * only and written new each time; their stories go to the Evidence Bank and the best match comes back.
 *
 * One old client's name left behind is worse than ten words of the member's own taken out. So whatever
 * Merlin can't place comes out, is listed for the member, and goes back with one tap. Pure: the same file
 * always gives the same template.
 */
import { LINE_MOST, timed, words, type DocLook } from "./doc";
import { groupsOf, type PartGroups } from "./groups";
import { CONDITION, WAITS, blanked, calledIn, cents, handlesWith, tally, tradeIn, weigh, type Around, type Gone, type Look, type Tally, type Weighed, undated } from "./facts";
import { CASH, MONEY, MONEY_SAID, partOf, type Part } from "./kinds";
import { escName, namesIn, isTitled, type ClientNames, type OwnNames, type ReadNames, type Where } from "./names";
import { amountsOf, fieldOf, inSteps, pricesOf, type OwnAmount, type PriceChoice, type PriceRead, type Priced } from "./price";
import { numberedAs, type Section } from "./sections";
import { signsOf } from "./signs";
import { storiesOf, type Story } from "./stories";
import { isWord, tradeWord, wordish } from "./vocab";
import { wordsToNumber } from "../p3/money";

export type { Gone, OwnNames, PriceChoice, PriceRead, Story };
/** Where a part's words come from in the next proposal. */
export type From = "yours" | "new" | "match" | "sign";
const FROM: Record<Part, From> = { cover: "new", letter: "new", heard: "new", outcomes: "new", next: "new", price: "new", proof: "match", sign: "sign", plan: "yours", how: "yours", scope: "yours", out: "yours", needs: "yours", risks: "yours", person: "yours", about: "yours", terms: "yours", agreement: "yours", other: "yours" };
/** What a part is called when its own title is about the old client. */
export const CALLED: Record<Part, string> = { cover: "Cover", letter: "Letter", heard: "What we heard", outcomes: "Where this takes you", plan: "The plan", how: "How we work", scope: "What you get", out: "What is not included", needs: "What we need from you", risks: "Assumptions", person: "Who you work with", about: "About us", proof: "Results", price: "Investment", terms: "Terms", agreement: "Agreement", sign: "Signature", next: "Next steps", other: "Section" };

export interface TemplatePart {
  title: string;
  /** The small words the file sets above the title, when it does and they name no one. */
  label?: string;
  part: Part;
  from: From;
  /** Theirs, with blanks where the client was. Empty for a part written new each time, but for the price part's own rules on paying. */
  body: string;
  /** How long theirs was, so the new one is no longer. */
  length: number;
  /** The member's own amounts for the [amount] blanks of their rules on paying, in order: an extra day, a share, a cap. */
  rates?: OwnAmount[];
  /** Lines that came out because they are about the old client, in order. */
  gone: Gone[];
  /** Written new each time, but these of their own words are free of the old client: there if they would rather keep them. */
  spare?: string;
  /** Too long to keep whole, so none of it is. */
  long?: boolean;
  /** Lines that stay, though a word in them may be about the old client: the line's number, the sentence's in it when it has more, and that word. */
  doubt?: { at: number; s?: number; text: string; word: string }[];
  /** Made from what stands beside the past work in the part before it, not from a part of the file. Said for a closer reader's answer only. */
  beside?: true;
}
export interface Taken {
  /** Each once, however many ways the file writes it. */
  companies: string[];
  people: string[];
  contacts: number;
  prices: number;
  dates: number;
  /** Parts their maker marked as internal, and notes to themselves. */
  notes: number;
}
/** What they sell with it. */
export type Sells = "retainer" | "audit" | "project" | "advisory" | "cover" | "sprint";
export interface TemplateRead {
  name: string;
  sells: Sells;
  parts: TemplatePart[];
  /** Which blanks of the parts stood for the same words, by number (groups.ts). */
  groups?: PartGroups[];
  stories: Story[];
  taken: Taken;
  /** One clear price, or the package they recommend. */
  price: PriceRead | null;
  /** With names: the packages they offer. Without: every amount that could be the price, for the member to pick from. */
  prices: PriceChoice[];
  /** The part the price stands in, when no part is about the price. */
  priceAt?: number;
  look: DocLook;
  /** Anything of the old client still in the member's words after the blanks. Always empty when saved. */
  left: string[];
  /** People and companies named in the words that stay (a teammate, a past employer): each can be taken out with one tap. */
  still: string[];
  /** Merlin is sure whose proposal this was. */
  sure: boolean;
  /** The old client, for the member's own screen only. */
  client: string | null;
  /** The firm the file says is the member's own ("Prepared by", "Why Tran Advisory"), when Merlin did not know it. */
  maker: string | null;
  /** Not sure: the companies said most, for the member to pick from. Empty when it is sure, or when no name is likely. */
  ask: string[];
  /** Every way the file writes the old client and their people. For the check before saving only: never sent, never kept as they are. */
  old: string[];
}
/** A long agreement is kept whole up to here; past it, the part is left out and the member is told. */
export const PART_MOST = 60_000;

const ABBREVIATED = /(?:^|[\s(])(?:Inc|Co|Corp|Ltd|No|Nos|Dr|Mr|Mrs|Ms|Mx|St|Jr|Sr|vs|etc|approx|est|e\.g|i\.e|U\.S|Prof|Art|Sec|Fig|Vol|\p{Lu})\.$/u;
/** A paragraph's sentences. "Birchwell Inc. will" is one, and so is "3.1 The work." */
export function sentences(text: string): string[] {
  const out: string[] = [];
  for (const bit of text.split(/(?<=[.!?]["”’)\]]?)\s+(?=["“‘(\[]?[\p{Lu}\d$])/u)) {
    const last = out.at(-1);
    if (last && (ABBREVIATED.test(last) || /^\d{1,2}(?:\.\d{1,2})*\.?$/.test(last))) out[out.length - 1] = `${last} ${bit}`;
    else out.push(bit);
  }
  return out.filter((s) => s.trim());
}

/** A line that ends in the middle: "A call each Friday with Marcus and". */
const OPEN_END = /(?:,|&|\b(?:and|or|the|a|an|of|to|for|with|in|on|at|by|from|your|our|my|their|its|is|are|was|were|be|that|which|who|as|than|each|every|into|if|when))$/i;
/** A part's lines, with those that only wrapped put back together: one sentence is weighed as one. */
export function unwrapped(body: string, small: boolean): string[] {
  const out: string[] = [];
  for (const raw of body.split("\n")) {
    const a = out.at(-1)?.trim() ?? "";
    const b = raw.trim();
    const goes = !!a && !!b && !/^(?:## |- |(?:[\w-]+\.)+[a-z]{2,}\b|\S+@)|\|/i.test(b) && !a.startsWith("## ") && !a.includes(" | ") && !/[.!?:;]["”’)\]]*$/.test(a) && !/;\s*(?:and|or)$/i.test(a) && !(a.endsWith(",") && words(a).length < 5) && (OPEN_END.test(a) || (words(a).length >= 6 && ((/^\p{Ll}/u.test(b) && !small) || (words(b).length <= 2 && /[.!?]$/.test(b)))));
    if (goes && a.length + b.length <= LINE_MOST * 2) out[out.length - 1] = `${a} ${b}`;
    else out.push(raw);
  }
  return out;
}

/** What follows "including" or "covering" is often the old client's own list: who keeps what, what each thing costs. */
const LISTED = /^(.{8,}?)(,?\s+(?:including|covering)\s+)(.+?)([.!?]?)$/iu;
const ASKS = /^(?:who|what|how|when|where|which|whether|why)\b.*\b(?:is|are|was|were|does|do|has|have|can|will|may|gets?|goes|keeps?|costs?|pays?|\p{L}{2,}s)\b/iu;
const WORK = /\b(?:reports?|plans?|reviews?|calls?|meetings?|notes?|templates?|dashboards?|scorecards?|playbooks?|agendas?|summar(?:y|ies)|workshops?|sessions?|interviews?|documents?|training|handovers?|onboarding|roadmaps?|briefs?|decks?|models?|forecasts?|budgets?|pipelines?|drafts?|lists?|tests?|audits?|close|setup)\b/i;
/** Something written or said, with a few words after it: "a letter to [client contact]", "a call each Friday". */
const SAYS_IT = /\b(?:letters?|reports?|updates?|reviews?|calls?|notes?|memos?|e-?mails?|summar(?:y|ies)|meetings?|sessions?|pages?|read-?outs?|messages?|check-?ins?|briefs?|decks?|agendas?)\b(?:\s+(?!(?:and|or)\b)\S+){0,6}$/i;
const EACH_TIME = /\b(?:each|every|weekly|monthly|quarterly|daily|once a)\b/i;
const PAPER = /\b(?:letters?|reports?|updates?|notes?|memos?|e-?mails?|summar(?:y|ies)|pages?|read-?outs?|messages?|briefs?|decks?|agendas?|scorecards?)\b/i;
/** A sentence without a list that is the old client's own, and that list. */
function unlisted(s: string): { text: string; list: string } | null {
  const m = s.match(LISTED);
  if (!m || /\p{Lu}/u.test(m[3])) return null;
  // "After each season, one written page, covering the bands and whether ...": what they write every time is how they work.
  if (EACH_TIME.test(m[1]) && PAPER.test(m[1])) return null;
  // "A letter each Friday covering who joined, who left and what comes next": what it says is how the member works.
  if (/covering/i.test(m[2]) && SAYS_IT.test(m[1])) return null;
  const items = m[3].split(/\s*,\s*(?:and\s+|or\s+)?|\s+and\s+/).filter(Boolean);
  // One thing alone is no list: "a list of labs to call, including who signs there".
  if (items.length < 2) return null;
  const things = items.filter((x) => /^(?:the|a|an|their|your|its)\s/i.test(x));
  return items.some((x) => ASKS.test(x)) || (things.length >= 2 && items.filter((x) => WORK.test(x)).length * 2 < items.length) ? { text: `${m[1]}${m[4]}`, list: `${m[2].replace(/^,?\s+/, "")}${m[3]}` } : null;
}

/** A line of a part they count in: "Two or three hires a season", "The night shift is half of them", "From [date] on". */
const COUNTS = /\[date\]|\b(?:half|a third|two thirds|a quarter|most) of (?:them|these|those|the|your|their)\b|\b(?:\d[\d,]*|one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|thirty|forty|fifty)\s+(?:(?:or|to|-|–)\s+(?:\d+|\p{L}+)\s+)?(?!(?:business |working )?(?:days?|hours?|weeks?|months?|quarters?|years?|times?|minutes?|calls?|meetings?|sessions?|reports?|reviews?|steps?|phases?|parts?|pages?)\b)\p{L}{3,}\b/iu;

/** Lines to sign on, at the foot of a part: the page has its own place to sign. */
const SIGN_LINE = /^(?:## |- )?(?:(?:signature|signed|by|name|title|date|print(?:ed)? name|its|email|accepted(?: and agreed)?(?: by| to)?|agreed(?: and accepted)?(?: by| to| for)?)\s*:?\s*(?:_{2,}.*|$|\|.*|:?\s*\S+(?:\s+\S+){0,5}$)|[_\s|.]{6,}$)/i;
function unsigned(body: string): { body: string; signs: number } {
  const lines = body.split("\n");
  let n = 0;
  while (lines.length && (SIGN_LINE.test(lines.at(-1)!.trim()) || !lines.at(-1)!.trim())) lines.pop(), n++;
  if (n < 2) return { body, signs: 0 };
  // The two names over the lines to sign on, and "In witness whereof".
  while (lines.length && ((lines.at(-1)!.includes(" | ") && lines.at(-1)!.split(" | ").every((c) => words(c).length <= 6 && !/[.;]$/.test(c))) || /^(?:## )?(?:in witness whereof|signatures?|client|consultant|contractor|provider|adviser|advisor|company)\b[^.]*[:.]?$/i.test(lines.at(-1)!.trim()) || (words(lines.at(-1)!).length <= 5 && !/[.:;]$/.test(lines.at(-1)!.trim()) && !lines.at(-1)!.startsWith("- ")))) lines.pop();
  return { body: lines.join("\n"), signs: n };
}
/** "Tran Advisory SOW - Larkfield Energy Fractional COO (March 2026)": the paper's own name, not a part of it. */
const PAPER_NAME = /\b(?:SOW|statement of work|scope of work|proposal|agreement|engagement letter|contract)\b/i;

/** What a job is numbered by, whatever it is called. */
const STEP = /^(?:workstream|phase|step|stage|week|month|day|part|track|sprint|milestone|pillar|goal|module)s?\s+(?:\d{1,2}|one|two|three|four|five|six|[a-e])\b/i;
interface Kept {
  body: string;
  gone: Gone[];
  /** Words that stayed, and words that could have. */
  stayed: number;
  could: number;
  /** The member's own amounts, each marked in the body behind its blank. */
  own: OwnAmount[];
}
const MARKED = /\uE010(\d+)\uE011/g;
const unmarked = (s: string) => s.replace(MARKED, "");
/** A part's words with plain blanks, and beside them the member's own amounts in the order of the blanks. A blank that is not theirs stays one. */
function settled(k: Pick<Kept, "body" | "own">): { body: string; rates: OwnAmount[] } {
  const rates = [...k.body.matchAll(/\[amount\](?:\uE010(\d+)\uE011)?/g)].map((m) => (m[1] ? k.own[Number(m[1])] : { say: "[amount]" }));
  return { body: unmarked(k.body), rates: rates.some((r) => r.say !== "[amount]") ? rates : [] };
}
/** One part's words, line by line and sentence by sentence. */
/** A row whose cells hold whole sentences loses the sentence that is about the client, not the row. */
function byCell(row: string, a: Around, where: Where): { text: string; gone: Omit<Gone, "at">[] } | null {
  const cells = row.split(" | ");
  if (!cells.some((c) => sentences(c).length > 1)) return null;
  const gone: Omit<Gone, "at">[] = [];
  const left = cells.map((c) =>
    sentences(c).map((s) => {
      const w = weigh(s, a, tally(), { ...where, titled: false });
      if (w && "gone" in w) gone.push(w.gone);
      return w && "text" in w ? w.text : "";
    }).filter(Boolean).join(" "),
  );
  // The label stays or nothing does, and no cell is left empty.
  return left.every((c, i) => c || !cells[i].trim()) && gone.length ? { text: left.join(" | "), gone } : null;
}
/** A sentence that lost its first words still starts with a capital. */
const begun = (was: string, now: string): string => (/^\p{Lu}/u.test(was) ? now.replace(/^\p{Ll}/u, (c) => c.toUpperCase()) : now);
/** Where a rule of the member's ends and what it was for begins: "each season, in step with what their bank asked for". */
const TAIL = /,?\s+(?:(?:in step with|in line with|because|since|so that|to match|to suit|just as|given|which is (?:when|why|what|where|how))\b|(?:the way|as|like) (?=(?:you|we|they|\p{Lu}))|(?:out of|from|based on|with|by|on) (?=what (?:you|they|he|she|\p{Lu})))/gu;
/** A sentence about the client in its last words only: the front of it stays, when it stands on its own. */
function headOnly(s: string, a: Around, where: Where): { text: string; gone: Omit<Gone, "at"> } | null {
  if (/["“”]/.test(s)) return null;
  for (const m of s.matchAll(TAIL)) {
    const front = s.slice(0, m.index).replace(/[\s,;:]+$/, "") + (/[.!?]$/.test(s) ? "." : "");
    if (words(front).length < 6) continue;
    const w = weigh(front, a, tally(), where);
    if (!w || !("text" in w) || /\[(?:name|detail)\]/.test(w.text)) continue;
    const tail = weigh(s.slice(m.index).replace(/^[\s,]+/, ""), a, tally(), where);
    // "... because nobody signs until Marcus is back": when the promise holds is not lost without a blank.
    const text = CONDITION.test(s.slice(m.index)) ? w.text.replace(/\.?$/, (dot) => ` [detail]${dot}`) : w.text;
    return { text, gone: { text: tail ? ("gone" in tail ? tail.gone.text : tail.text) : "", names: tail && "gone" in tail ? tail.gone.names : [], why: tail && "gone" in tail ? tail.gone.why : "fact" } };
  }
  return null;
}
/** Words after "her" that show it stands for a person, not before a thing of theirs: "ask her about it", "with her after". */
const HER_ALONE = /^(?:\s*(?:[.,;:!?)]|$)|\s+(?:about|to|for|from|and|or|but|if|when|before|after|in|on|at|with|without|what|how|who|why|where|that|first|again|until|each|every|once|twice|by|as|off|out|up|over|through|down|back|directly|too|instead|a|an|the|then|there|here|myself|is|was|are)\b)/i;
/** "Marcus keeps the books and I help him": whoever comes next may be no "him". The contact's blank stands there too, when the words speak of nobody else. */
function unsexed(s: string, names: ClientNames): string {
  const at = s.indexOf("[client contact]");
  if (at < 0 || /\[name\]/.test(s) || !/\b(?:he|she|him|his|hers?)\b/i.test(s.slice(at))) return s;
  const where = { titled: false, history: false, legal: false };
  if (names.said(s, where).length || names.own.people.some((p) => p.length > 2 && s.includes(p))) return s;
  const [before, after] = [s.slice(0, at), s.slice(at)];
  return before + after
    .replace(/\b(?:he|she)(?:'|’)s\b/gi, "[client contact] is")
    .replace(/\b(?:he|she)\b(?!(?:'|’))/gi, "[client contact]")
    .replace(/\bhim\b(?!(?:'|’))/gi, "[client contact]")
    .replace(/\b(?:his|hers)\b/gi, "[client contact]’s")
    .replace(/\bher\b/gi, (_m, i: number, all: string) => (HER_ALONE.test(all.slice(i + 3)) ? "[client contact]" : "[client contact]’s"));
}
/** The names of its columns, or its sum: what a table has without its rows. */
const headRow = (l: string) => l.split(" | ").every((c) => words(c).length <= 4 && !/\d/.test(c)) || (l.match(/\[[^\]]+\]/g) ?? []).length >= 2;
/** A table that lost its rows says nothing by its head and its sum: they go too. Gives how many words went. */
function bareTable(lines: { text: string; row: boolean }[]): number {
  const rows = lines.filter((l) => l.row);
  const left = rows.filter((l) => l.text);
  if (!left.length || rows.length - left.length < 2 || !left.every((l) => /^(?:sub-?)?total\b/i.test(l.text) || (l === rows[0] && headRow(l.text)))) return 0;
  const n = left.reduce((x, l) => x + words(l.text).length, 0);
  for (const l of left) l.text = "";
  return n;
}
/** A short sentence that points back at the one before it. */
const LEANS = /^(?:that|this|it|they|those|these|which|he|she|both|neither)\b|\b(?:do|does|did|like|than|about|with|of|for|from|to) (?:that|this|it|those|them)[.!?]?$/i;
function clean(body: string, a: Around, count: Tally, small = false): Kept {
  const legal = a.part === "agreement" || a.part === "terms";
  const history = a.part === "person" || a.part === "about";
  /** `made`: "Part 4", for a heading of theirs that came out. */
  const lines: { text: string; head: boolean; row: boolean; item?: boolean; made?: boolean }[] = [];
  const gone: Gone[] = [];
  const own: OwnAmount[] = [];
  let [stayed, could, nth] = [0, 0, 0];
  for (const raw of unwrapped(body, small)) {
    if (!raw.trim()) continue;
    const mark = raw.match(/^(?:## |- )/)?.[0] ?? "";
    const text = raw.slice(mark.length);
    const head = mark === "## ";
    const row = text.includes(" | ");
    const kept: string[] = [];
    let [told, lost, made, fears] = [false, false, false, false];
    const first = gone.length;
    // A row of figures ("40+ teams | 9 rollouts led") is weighed one by one.
    const figures = row && !head && text.split(" | ").length >= 2 && text.split(" | ").every((c) => /^\W*\d[\d,.]*\s?(?:\+|%|x|k|m)?\s+\p{L}/iu.test(c));
    for (const s0 of figures ? text.split(" | ") : head || row ? [text] : sentences(text)) {
      const n = words(s0).length;
      const whereOf = (x: string) => ({ titled: head || (words(x).length <= 9 && isTitled(x)), history, legal });
      // Whoever read the whole file is asked first. The rules decide on what they can't say.
      const cash0 = history || head ? null : ownMoney(s0, a, legal, row);
      const seen = a.look?.(s0, head ? "head" : row ? "row" : "line", whereOf(s0), count, cash0 ? { ...a, rates: true } : a);
      told ||= seen !== undefined && !!seen && "text" in seen;
      const cut = seen !== undefined || legal || history || head || row ? null : unlisted(s0);
      const s = cut?.text ?? s0;
      const [where, cash] = [whereOf(s), cut && !history && !head ? ownMoney(s, a, legal, row) : cash0];
      const w0 = seen !== undefined ? seen : weigh(s, cash ? { ...a, rates: true } : a, count, where);
      // Each amount becomes a blank with its place marked, so the member's own goes back into it and into no other. With one of them already
      // out of the line nobody knows which is which: all are plain blanks.
      const all = cash && w0 && "text" in w0 && (w0.text.match(new RegExp(CASH.source, "gi")) ?? []).length === cash.length ? cash : [];
      let k = 0;
      const w: Weighed | null = cash && w0 && "text" in w0 ? { text: w0.text.replace(new RegExp(CASH.source, "gi"), (m) => {
        const x = all[k++];
        return `[amount]${x ? `\uE010${own.push(x) - 1}\uE011` : ""}${/\s$/.test(m) ? " " : ""}`;
      }), ...("was" in w0 && w0.was ? { was: w0.was as string } : {}) } : cash && w0 && "gone" in w0 ? { gone: { ...w0.gone, text: w0.gone.text.replace(new RegExp(CASH.source, "gi"), (m) => `[amount]${/\s$/.test(m) ? " " : ""}`) } } : w0;
      // "5 Larkfield desks" in a row of figures counts the client's own people.
      const r: Weighed | null = figures && w && "text" in w && /\[client/.test(w.text) ? { gone: { text: unmarked(w.text), names: [], why: "fact" } } : w;
      if (!r) continue;
      could += n;
      const front = "gone" in r && !head && !row && !a.look ? headOnly(s, a, where) : null;
      const cells = "gone" in r && row && !head && !figures && !a.look ? byCell(s, a, where) : null;
      if (front) {
        kept.push(front.text);
        stayed += words(front.text).length;
        gone.push({ at: lines.length, s: kept.length, ...front.gone });
        lost = false;
      } else if (cells) {
        kept.push(cells.text);
        stayed += words(cells.text).length;
        for (const g of cells.gone) gone.push({ at: lines.length, s: kept.length, ...g });
      } else if ("gone" in r) {
        // What stands under a heading is weighed on its own: it never goes for the heading's sake.
        if (head) {
          nth++;
          const t = r.gone.why === "name" ? headless(r.gone.text) || dateless(r.gone.text) : "";
          const says = /\p{L}/u.test(t) && !/\[amount\]/.test(t) ? t : text.match(STEP)?.[0];
          made = !says;
          kept.push(says ?? `Part ${nth}`);
          if (r.gone.why !== "name") gone.push({ at: lines.length, ...r.gone });
        } else gone.push({ at: lines.length, s: kept.length, ...(mark ? { mark } : {}), ...r.gone });
        lost = !head && !row;
        fears ||= WAITS.test(s);
      } else if (fears && !legal) {
        gone.push({ at: lines.length, s: kept.length, ...(mark ? { mark } : {}), text: r.text, names: [], why: "fact" });
      } else if (lost && !legal && LEANS.test(r.text) && n <= 9) {
        // "Backs do that." hangs on the sentence before it, which came out.
        gone.push({ at: lines.length, s: kept.length, ...(mark ? { mark } : {}), text: r.text, names: [], why: "fact" });
      } else {
        lost = false;
        if (head) nth++;
        kept.push(head ? dateless(r.text) : begun(s, r.text));
        if (r.was) gone.push({ at: lines.length, s: kept.length, ...(mark ? { mark } : {}), text: r.was, names: [], why: "fact" });
        stayed += words(s).length;
        if (cut) gone.push({ at: lines.length, s: kept.length, text: cut.list, names: [], why: "fact" });
      }
    }
    // "Why it matters." with nothing left behind it says nothing. An item of a list ("Sales calls.") does, when a closer reader kept it.
    const last = gone.at(-1);
    if (!head && !row && !(told && mark && !/^\W*\d/.test(text)) && last?.at === lines.length && kept.length === 1 && words(kept[0]).length <= 4 && text.startsWith(kept[0].slice(0, 6))) {
      stayed -= words(kept[0]).length;
      const lead = gone.find((g) => g.at === lines.length)!;
      lead.text = `${kept.pop()} ${lead.text}`;
    }
    const said = kept.join(figures ? " | " : " ").replace(/\s{2,}/g, " ").trim();
    const joined = a.look && !history && a.part !== "proof" ? unsexed(said, a.names) : said;
    if (joined && /\p{L}|\d/u.test(joined)) lines.push({ text: `${mark}${joined}`, head, row, item: mark === "- ", ...(made ? { made } : {}) });
    else {
      for (const g of gone.slice(first)) delete g.s;
      // Whoever read the whole file took this line out: the heading over it stands over nothing, and is no part of the next one.
      if (head || a.look) lines.push({ text: "", head, row });
    }
  }
  // "What I saw on Tuesday:" says nothing once all it opened is out.
  if (a.look) for (let k = lines.length - 2; k >= 0; k--) {
    if (lines[k].head || !/:$/.test(lines[k].text) || lines[k + 1].head || lines[k + 1].text) continue;
    let j = k + 1;
    while (lines[j] && !lines[j].head && !lines[j].text) j++;
    if (lines[j]?.item) continue;
    stayed -= words(lines[k].text).length;
    lines[k].text = "";
  }
  // Headings that stand together ("Week 1", "Read the bills") go or stay with what is under them.
  const out: string[] = [];
  const moved = new Map<number, number>();
  const stands = new Set<number>();
  for (let i = 0; i < lines.length; ) {
    let h = i;
    while (h < lines.length && lines[h].head) h++;
    let z = h;
    while (z < lines.length && !lines[z].head) z++;
    for (let k = i; k <= z; k++) moved.set(k, out.length);
    if (a.look) stayed -= bareTable(lines.slice(h, z));
    const under = lines.slice(h, z).filter((l) => l.text);
    const over = lines.slice(i, h).filter((l, _k, all) => l.text && !(a.look && l.made && all.some((x) => x.text && !x.made)));
    // "Priya runs it" came off: what stood under it says nothing on its own, and would read as part of the heading before.
    const lost = h > i && !over.length;
    if (lost) {
      const said = under.map((l) => l.text.replace(/^- /, "")).join(" ");
      if (said) gone.push({ at: i, text: said, names: [], why: "fact" }), (stayed -= under.reduce((n, l) => n + words(l.text).length, 0));
    } else if (under.length && (a.look || !(under.length === 1 && under[0].row && lines.slice(h, z).length > 1))) {
      for (const l of over) out.push(l.text);
      for (let k = h; k < z; k++) {
        moved.set(k, out.length);
        if (lines[k].text) out.push(lines[k].text), stands.add(k);
      }
    }
    i = Math.max(z, i + 1);
  }
  moved.set(lines.length, out.length);
  gone.sort((a, b) => a.at - b.at);
  for (const g of gone) if (!stands.has(g.at)) delete g.s;
  return { body: out.join("\n"), gone: gone.map((g) => ({ ...g, text: unmarked(g.text), at: moved.get(g.at) ?? out.length })), stayed, could, own };
}
/** "Phase 1 - Learn the queue (July 2026)": the month was the old client's. */
const dateless = (s: string) =>
  s
    .replace(/\s*[(\[](?:[^()[\]]*)\[date\](?:[^()]*)\)/g, "")
    .replace(/\s*[,|·–—-]?\s*\[date\]\s*$/g, "")
    .replace(/^\[date\]\s*(?:[:|·–—-]\s*)?/g, "")
    .trim();
/**
 * A heading that names someone: what is left of it when the name goes, or nothing. The name only comes
 * off an end ("Handover to Priya", "Birchwell: the first month"). "Priya runs it" says nothing without them.
 */
function headless(s: string): string {
  const t = s
    .replace(/\s*(?:\b(?:for|at|to|with|from|by|of|and|x)\b|&|,|:|\||–|—|-)\s*(?:the\s+)?\[name\]$/i, "")
    .replace(/^\[name\]\s*(?::|\||–|—|-)\s*/i, "")
    .trim();
  return /\[(?:name|amount)\]|\d/.test(t) || words(t).length < 2 || words(t).length < words(s).length * 0.5 ? "" : dateless(t);
}

/** A part's title without the old client: "Asks of Larkfield" is "Asks of you". */
function titleOf(s: { title: string; label?: string }, part: Part, a: Around, count: Tally, small: boolean, look?: Look): { title: string; theirs: boolean } {
  let theirs = false;
  const put = (raw: string): string => {
    const where = { titled: true, history: part === "about" || part === "person", legal: false };
    const seen = look?.(raw, "title", where, count);
    const r = seen !== undefined ? seen : weigh(raw, { ...a, trade: a.trade }, count, where);
    if (!r) return "";
    // "Birchwell has reports to spare": a heading that says something of the client.
    if ("gone" in r && r.gone.why === "fact") return (theirs ||= raw === s.title), "";
    if ("gone" in r && r.gone.why !== "name") return dateless(r.gone.text);
    let t = "gone" in r ? headless(r.gone.text) : dateless(r.text);
    t = t
      .replace(/\s+from (?:the )?\[client(?: contact)?\]$/i, " from you")
      .replace(/\s*(?:\||–|—|-|:|x|×)?\s*(?:\b(?:for|to|at|with)\s+)?(?:the\s+)?\[client(?: contact)?\]$/i, "")
      .replace(/^\[client\]\s*(?:\||–|—|-|:|x|×)\s*/i, "")
      .replace(/\s*(?:\||–|—|-|:)?\s*\[amount\].*$/i, "")
      .trim();
    // "What changes by June" without its month says nothing.
    if (seen && OPEN_END.test(t) && !OPEN_END.test(raw)) return "";
    // "June: settle in" without its month: what is left opens the title.
    if (/^\p{Lu}/u.test(raw)) t = t.replace(/^\p{Ll}(?=\p{Ll}*(?:\s|$))/u, (c) => c.toUpperCase());
    return /\[(?:amount|date|name|contact|number)\]/.test(t) || !/\p{L}{2}/u.test(t) ? "" : t;
  };
  // "someone to pick one and stay with it." starts in the middle: it is not a title, unless the whole file writes them small.
  const middle = /^\p{Ll}+(?!\p{Lu})/u.test(s.title) && !small && !look;
  const title = middle ? "" : put(s.title);
  const out = title || (s.label ? put(s.label) : "") || CALLED[part];
  return { title: small ? out.replace(/^\p{Ll}/u, (c) => c.toUpperCase()) : out, theirs };
}

/** The file's small label over a title, when it says something the title doesn't and names no one. */
function smallOf(raw: string, title: string, a: Around): string {
  const l = raw.replace(/\s+/g, " ").replace(/[.:]$/, "").trim();
  if (l.length < 3 || l.length > 40 || words(l).length > 5 || /[\d@[\]|]/.test(l) || l.toLowerCase() === title.toLowerCase().replace(/[.:]$/, "")) return "";
  const r = weigh(l, a, tally(), { titled: true, history: false, legal: false });
  return r && "text" in r && r.text === l ? l : "";
}
/** Parts that stay what they are, whoever they name. */
const KEEPS_ITS_KIND = new Set<Part>(["cover", "price", "terms", "agreement", "sign", "proof", "heard", "letter"]);
/** What a page of people put forward says under each. */
const FITS = /^(?:## |- )?(?:strongest at|best (?:if|for|when|fit|at)|good (?:fit|match) (?:if|for|when)|right (?:if|when)|why (?:she|he|they|this)(?: \w+)?(?: fits?)?|what we like(?: about \w+)?|watch[- ]?outs?|(?:could|can) start|available|notice|also considered)\b/im;
/** People named in a part's title and headings, by the way they are written: "Sandra Pike". */
function peopleIn(s: { title: string; body: string }, names: ClientNames): string[] {
  const heads = [s.title, ...s.body.split("\n").filter((l) => l.startsWith("## ")).map((l) => l.slice(3))];
  return heads.flatMap((h) => names.said(h, { titled: true, history: false, legal: false }).filter((x) => /^\p{Lu}[\p{L}'’.-]+(?: \p{Lu}[\p{L}'’.-]+){1,2}$/u.test(x.text) && words(h).length <= 6).map((x) => x.text.toLowerCase()));
}
/** Is this title the paper's own name ("Tran Advisory SOW - Larkfield Energy Fractional COO (March 2026)"), over a first page? */
function paperName(title: string, body: string, doc: string): boolean {
  if (!PAPER_NAME.test(title) || words(body).length > 60) return false;
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();
  return plain(title) === plain(doc) || (words(title).length >= 4 && (/\b(?:19|20)\d\d\b/.test(title) || /\s[-–—|]\s|\b(?:for|to|with)\s+(?:the\s+)?\p{Lu}/u.test(title)) && /^(?:prepared|submitted|presented|for|to|by|date)\b/im.test(body));
}

/** Put forward for that one client: someone to meet, not whoever wrote it. */
const FOR_THEM = /\bwould (?:like|love) to meet\b|\b(?:available|open|free|could start|can start) (?:from|in|on|as of)\b|\bwe (?:would|(?:'|’)d) (?:look|search) for\b|\bthe (?:person|leader|candidate) (?:we|you)\b|\bsomeone who\b|\bcandidates?\b|\bnotice period\b/i;
const FOR_THEM_TITLE = /\bshort ?list\b|\b(?:people|persons?|leaders?|names?|ones?) (?:we|i)(?:'d|’d| would|'ll|’ll| will)? (?:put|bring|send|propose|recommend|suggest|want you to meet)\b|\bin front of you\b|\bthe right (?:person|leader|fit|hire|candidate|match)\b|\bwho (?:we|i)(?:'d|’d| would|'ll|’ll| will)? (?:look|search|find|bring|send|propose|recommend|suggest|put|have in mind)\b|\b(?:your new|proposed|recommended) (?:candidates?|placement|match|\p{L}+ (?:lead|leader))\b|\bcandidates?\b/iu;

const HOLDS = /\b(?:unless|if|except\w*|provided|only when|until|as long as)\b/i;
/** After a first term, more is said: "2 months, then monthly" is a rule, "for 2 months" is only the price's own length. */
const AND_AFTER = /\b(?:then|after(?:wards?| that| which)?|until|unless|month[- ]to[- ]month|rolling|renew\w*|extend\w*|continu\w*)\b/i;
/**
 * The first row of a table that only names its columns: "Phase | What we do | Price" over rows where the last one holds money.
 * `rows`: the rows under it, up to the end of the table.
 */
function namesColumns(cells: readonly string[], rows: readonly string[][]): boolean {
  if (!cells.every((c) => !/\d/.test(c) && words(c).length <= 6 && !/[.!;]$/.test(c))) return false;
  const under = rows.filter((r) => r.length === cells.length);
  const priced = cells.map((_, i) => under.some((r) => moneyIn(r[i]).length > 0));
  // The column that holds the money is called so. "Late payment | Work stops | Until it is paid" is a rule, whatever stands under it.
  const called = (c: string, i: number) => priced[i] && words(c).length <= 4 && (PRICE_WORD.test(c) || /^(?:you|we|they) pay$/i.test(c));
  if (!cells.some(called)) return false;
  // "Billing | Monthly | In advance": a label of a rule, unless the column is plainly the price.
  const rule = PAY_RULE.test(cells[0]) || BESIDE.test(cells[0]);
  if (cells.length > 2) return !rule || cells.some((c, i) => i > 0 && called(c, i) && /^(?:(?:the|your|our|monthly|total) )?(?:prices?|costs?|fees?|amounts?|investment|total|rates?|you pay)$/i.test(c));
  // Two columns can also be a label and what it says: "Billing | Once a month" over "Fee | $4,000". Only a column called its price is a head.
  return !rule && cells.some((c, i) => i > 0 && called(c, i));
}
/** How they like to be paid, whatever the price: "Bills unpaid after 21 days grow by 4%." */
const PAY_RULE = /\b(?:charg(?:e|es|ed|ing)|cost(?:s|ed)?|priced?|fees?|rates?|invoic\w*|bills?|billed|billing|unpaid|overdue|past due|late (?:fee|payment|charge)s?|net[- ]?\d+|due (?:on|within|upon|in|by|at)|payable|paid (?:in advance|up ?front|by|on|within|monthly)|in advance|up ?front|deposit|refund\w*|interest|expenses?|travel|out[- ]of[- ]pocket|reimburs\w*|sales tax|taxes|work (?:stops|pauses)|pauses?|suspend\w*|cancel\w*|notice|auto-?renew\w*|renews?|card|bank transfer|ach|wire|sent (?:out )?(?:on|by|each|every)|split)\b/i;
/** What else they charge for: an extra day, travel, work that is not on the page. */
const BESIDE = /\b(?:extra|additional|beyond|over and above|on top of|outside (?:of )?(?:this|the|that|those)|overtime|weekends?|travel\w*|mileage|expenses?|hotels?|late|unpaid|overdue|deposit|minimum|cap(?:ped)?|rush|cancel\w*|notice|pass(?:ed)? on|at cost|reimburs\w*|licen[cs]es?|discount\w*|further|(?:hourly|day|daily) rate|not (?:on|in) this|(?:go|goes|going) (?:past|over|above)|no more than|at most|without asking)\b/i;
/** "7% of what the new desk saves": a share of what the work brings in. */
const SHARE = /\b\d{1,2}(?:\.\d+)?\s?(?:%|percent)\s+(?:share\s+)?(?:of|on)\b/i;
/** "I usually ask $6,300 for this": a price, and not this one. */
const NOT_THIS = /\b(?:normally|usually|typically|usual|list price|was|used to|instead of|worth|save|saving)\b/i;
/** What the client pays someone else, or loses today. */
const THEY_PAY = /\bcost(?:s|ing)? (?:you|them)\b|\b(?:you|they)(?:(?:'|’)re| are) (?:\p{L}+ )?(?:paying|losing|spending)\b|\b(?:you|they) (?:\p{L}+ )?(?:lose|lost|spent)\b|\bless than (?:you|what|the)\b/iu;
/** What someone owes the member besides the price: "it owes us a flat $2,900". */
const OWED = /\b(?:owes?|charge[sd]?|bill(?:s|ed)?|invoice[sd]?|flat|fees?|penalt(?:y|ies)|surcharge|deposit)\b/i;
/** The most it can come to, or what a policy pays: worked out for one deal. */
const MOST = /\b(?:not (?:to )?exceed|maximum|max\.?|limit(?:ed|s)?|liab\w+|insur\w+|coverage|aggregate|occurrence|budget|in (?:all|total)|total(?:s|ling)?)\b/i;
/** "$640 a day", "$45 each". */
const PER = new RegExp(`(?:${MONEY.source})\\s*(?:\\/|an?\\b|per\\b|each\\b|every\\b|for (?:each|every)\\b)`, "i");
const ownAmount = (said: string, a: Around): OwnAmount => {
  // "$640" in a paper priced in Canadian dollars is C$640: on a page in dollars the bare sign would say another amount.
  const sign = a.prices?.find((p) => p.sign)?.sign;
  const say = sign?.endsWith("$") && /^\$/.test(said) && !/[a-z]{3}$/i.test(said) ? `${sign}${said.slice(1).trim()}` : said;
  const v = /[%]|percent/i.test(say) ? 0 : cents(say);
  const is = (a.prices ?? []).map((p) => fieldOf(p, v)).find(Boolean);
  return is ? { say, is } : { say };
};
/**
 * The amounts of a line outside the price part that are the member's own: the price said once more, or what they charge
 * besides it. Null for one that is not theirs, which stays a blank. Null alone: the line is weighed like any other.
 */
function ownMoney(s: string, a: Around, legal: boolean, row = false): (OwnAmount | null)[] | null {
  const cash = s.match(new RegExp(CASH.source, "gi")) ?? [];
  if (!cash.length || (THEY_PAY.test(s) && !BESIDE.test(s)) || NOT_THIS.test(s)) return null;
  const rule = legal ? (row || BESIDE.test(s) || OWED.test(s)) && !MOST.test(s) : BESIDE.test(s) && PER.test(s) && !MOST.test(s);
  const all = cash.map((m) => {
    const x = ownAmount(m.trim(), a);
    return x.is || rule ? x : null;
  });
  // One amount in a plain line that nobody can place is a fact about the client: the line is weighed as before.
  return all.some(Boolean) && (legal || all.every(Boolean)) ? all : null;
}
const moneyIn = (s: string) => (s.match(new RegExp(MONEY.source, "gi")) ?? []).map(cents);
/** What follows the price in its own sentence: "$6,300 a month, sent out on the 1st, paid within 14 days.", "..., and 4% of each sale." */
function afterPrice(s: string): string {
  const share = s.match(/\bplus\s+(\d{1,2}(?:\.\d+)?\s?(?:%|percent)\s.*)$/i);
  const said = share ? [`plus ${share[1]}`] : s.split(/[,;]\s+|\s+[–—-]\s+/).filter((x) => (PAY_RULE.test(x) || BESIDE.test(x)) && !/[$€£%]|\d{3}/.test(x) && words(x).length >= 2 && /^(?:and |plus |but )?(?:invoic|bill|sent|mailed|e-?mailed|charged|taken|split|due|pay|paid|in advance|up ?front|on |net|no |not |travel|expenses|plus|cancel|with )/i.test(x));
  const t = said.join(", ").replace(/^(?:and|but)\s+/i, "").replace(/[.,;]+$/, "").trim();
  return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : "";
}
const PERCENT = "\\b\\d{1,2}(?:\\.\\d+)?\\s?(?:%|percent)";
const AMOUNTS = `${CASH.source}|${PERCENT}(?=\\s+(?:share\\s+)?(?:of|on)\\b)`;
/** "Seats in the plan: 3,250": how many of something, worked out for that one deal. */
const BIG = /(?<![\d$€£.,#])\d{1,3}(?:,\d{3})+(?![\d%]|[.,]\d)(?!\s*(?:hours|days)\b)/g;
/** "7.2 Extra hours." and "12.": a clause's own number, and the label after it. */
const CLAUSE = /^(?:\d{1,2}(?:\.\d{1,2})+\.?|\d{1,2}\.)\s+(?=\p{Lu}|\d)/u;
/**
 * The price itself is new each time. Every other sentence of its part is the member's own: when they are paid, what an
 * extra day costs, what the price does not cover. They come back under it word for word, with their own amounts. What
 * names the client, a date or what the client pays elsewhere comes out, and the member sees it.
 */
function payRules(body: string, a: Around, count: Tally, price: PriceRead | null, packs: string[] = []): { body: string; gone: Gone[]; rates: OwnAmount[]; packs: { about?: string; has: string[] }[] } {
  const term = price?.months;
  const pct = price?.share?.pct;
  /** "The 4% runs for two years": a share the price names. */
  const theirShare = pct ? new RegExp(`\\b${String(pct).replace(".", "\\.")}\\s?(?:%|percent)`, "gi") : null;
  const amounts = new RegExp(theirShare ? `${AMOUNTS}|${theirShare.source}` : AMOUNTS, "gi");
  const each = packs.map(() => ({ has: [] as string[] }) as { about?: string; has: string[] });
  const called = packs.map(bareWords);
  let pack = -1;
  /** What a package holds, in their words. A line about the old client comes out of it like anywhere else. */
  const hold = (k: number, text: string, as: "has" | "about", line = false): void => {
    const [where, b]: [Where, Around] = [{ titled: false, history: false, legal: false }, { ...a, plain: true }];
    const seen = line ? a.look?.(text, "line", where, count, b) : undefined;
    const w = seen !== undefined ? seen : weigh(text, b, count, where);
    if (!w) return;
    if ("gone" in w || /\[(?:amount|date|name|contact|number)\]/.test(w.text)) gone.push({ at: out.length, ...("gone" in w ? w.gone : { text: w.text, names: [], why: "fact" as const }) });
    else if (as === "has") each[k].has.push(w.text.trim());
    else each[k].about = [each[k].about, w.text.trim()].filter(Boolean).join(" ");
  };
  /** A row of a table of packages: a column for each ("Weekly note | yes | yes"), or a row for each ("Desk | one day a week | $3,200"). */
  let top: string[] = [];
  const down = body.split("\n").filter((l) => l.includes(" | ") && called.includes(bareWords(l.split(" | ")[0])) && moneyIn(l).length).length > 1;
  const packRow = (cells: string[]): boolean => {
    const k = called.indexOf(bareWords(cells[0]));
    const names = cells.filter((c) => called.includes(bareWords(c))).length;
    if (down && k < 0) return (top = cells), false;
    if (down) {
      const heads = top.length === cells.length ? top : [];
      cells.slice(1).forEach((c, i) => c && !moneyIn(c).length && hold(k, heads[i + 1] && (words(c).length < 3 || !/\p{L}{3}/u.test(c)) ? `${heads[i + 1]}: ${c}` : c, "has"));
      return true;
    }
    const lead = cells.length - packs.length;
    if (names > 1) return true;
    if (lead < 0 || lead > 1) return false;
    if (moneyIn(cells.join(" ")).length) return true;
    if (lead && !cells.slice(1).some(Boolean)) return true;
    cells.slice(lead).forEach((c, j) => {
      if (/^(?:|[-–—✗✘×xX]|no|none|not included|n\/a)$/i.test(c)) return;
      hold(j, !lead ? c : /^(?:[✓✔•●☑✅]|yes|included|incl\.?)$/i.test(c) ? cells[0] : `${cells[0].replace(/[.:]$/, "")}: ${c}`, "has");
    });
    return true;
  };
  /** Which package a line names: "Desk and close: $5,900" is the second one, not "Desk". */
  const packAt = (text: string): number => {
    const at = bareWords(text);
    return called.reduce((best, n, i) => (n && (best < 0 || n.length > called[best].length) && (at === n || (words(text).length <= words(n).length + 6 && at.startsWith(`${n} `) && /[$€£:|]/.test(text))) ? i : best), -1);
  };
  /** A line of a package: what is in it, or the few words the writer says of it. */
  const inPack = (text: string, item: boolean, head: boolean): boolean => {
    const k = packAt(text);
    if (k >= 0) return (pack = k), true;
    // Another heading: what follows is no longer about that package.
    if (head && pack >= 0) return (pack = -1), false;
    if (pack < 0) return false;
    if (/^\p{Ll}/u.test(text) || (moneyIn(text).length && !item)) return true;
    // Below the packages, a line about all of them: "Both start in the first week."
    if (!item && (each[pack].has.length || /^(?:either|both|all|each|every)\b/i.test(text))) return (pack = -1), false;
    return hold(pack, text, item ? "has" : "about", true), true;
  };
  const out: string[] = [];
  const rates: OwnAmount[] = [];
  const gone: Gone[] = [];
  let over = "";
  /** The line before came out, or was the price: what only hangs on it ("and only once they are live") goes with it. */
  let hangs = false;
  /** `row`: the row of the file these words are made of. */
  const put = (s: string, lead = "", row?: string) => {
    hangs = true;
    const share = (SHARE.test(s) || (!!theirShare && s.search(theirShare) >= 0 && !new RegExp(PERCENT, "i").test(s.replace(theirShare, "")))) && !/\b(?:late|unpaid|overdue|interest|deposit|up ?front|balance)\b/i.test(s);
    const rule = !!row || share || PAY_RULE.test(s) || BESIDE.test(s);
    const where = { titled: false, history: false, legal: rule };
    const b: Around = rule ? { ...a, rates: true } : { ...a, plain: true };
    const seen0 = a.look?.(row ?? s, row ? "row" : "line", where, count, b);
    const seen = row && seen0 && "text" in seen0 ? { text: seen0.text.replace(/\s*[.:]?\s+\|\s+/, ": ").replace(/ \| /g, ", ") } : seen0;
    const w = seen !== undefined ? seen : weigh(s, b, count, where);
    if (!w) return;
    if ("gone" in w) return void gone.push({ at: out.length, ...w.gone });
    if (((THEY_PAY.test(s) && !BESIDE.test(s)) || (NOT_THIS.test(s) && moneyIn(s).length > 0)) || /\[(?:amount|date|name|contact|number)\]/.test(w.text)) return void gone.push({ at: out.length, text: w.text.trim(), names: [], why: "fact" });
    // The words stay, with a blank for each amount. What they usually charge stands beside it.
    const own: string[] = [];
    const open = w.text.replace(amounts, (m) => (own.push(m.trim()), `[amount]${/\s$/.test(m) ? " " : ""}`)).replace(BIG, "[number]");
    const t = `${lead}${begun(s, open.trim())}`;
    if (out.includes(t) || (t.match(/\[amount\]/g) ?? []).length !== own.length) return;
    out.push(t);
    rates.push(...own.map((say) => ownAmount(say, a)));
    hangs = false;
  };
  const upper = body.split("\n").filter((l) => /^(?:## |- )?\p{Lu}/u.test(l)).length;
  const all = unwrapped(body, false);
  const cellsOf = (l: string) => l.split(" | ").map((c) => c.trim());
  /** The words of a heading or a label, as they stand before the rule under it. */
  const leads = (text: string) => (words(text).length <= (BESIDE.test(text) ? 4 : 2) && !/\d/.test(text) && !PRICE_WORD.test(text) ? `${text.replace(/[.:]$/, "")}: ` : "");
  let head = "";
  for (const [i, raw] of all.entries()) {
    const text = raw.replace(/^(?:## |- )/, "").trim();
    if (!text) continue;
    if (packs.length > 1 && !text.includes(" | ") && inPack(text, raw.startsWith("- "), raw.startsWith("## "))) continue;
    if (hangs && /^\p{Ll}/u.test(text) && upper >= 2 && !text.includes(" | ")) {
      gone.push({ at: out.length, text: blanked(text, { names: a.names, part: "price" }, tally()), names: [], why: "fact" });
      continue;
    }
    // A heading over a rule belongs to it: "Travel" over "At cost, with receipts". So does a question over its answer.
    if (raw.startsWith("## ") || (/\?$/.test(text) && words(text).length <= 8)) {
      over = /\?$/.test(text) ? `${text} ` : leads(text);
      continue;
    }
    // A label on a line of its own, and what it says on the next: a table that a page break took apart.
    const next = all[i + 1]?.trim() ?? "";
    if (!raw.startsWith("- ") && !text.includes(" | ") && !over && leads(text) && /^\p{Lu}/u.test(text) && !/[.!?;,]$/.test(text) && next && !/^(?:## |- )| \| /.test(next) && (words(next).length >= 3 || /\d/.test(next)) && !moneyIn(next).length) {
      over = leads(text);
      continue;
    }
    if (text.includes(" | ")) {
      if (packs.length > 1 && packRow(text.split(" | ").map((c) => c.trim()))) continue;
      // A table that goes on over a page says its columns once more.
      if (text === head) continue;
      if (!all[i - 1]?.includes(" | ")) {
        const end = all.findIndex((l, k) => k > i && !l.includes(" | "));
        if (namesColumns(cellsOf(text), all.slice(i + 1, end < 0 ? undefined : end).map(cellsOf))) {
          head = text;
          continue;
        }
      }
      const cells = cellsOf(text).filter(Boolean);
      const says = `${cells[0]?.replace(/[.:]$/, "")}: ${cells.slice(1).join(", ")}`;
      const sum = /^(?:sub-?)?total\b/i.test(cells[0] ?? "");
      if (cells.length > 1 && /\p{L}/u.test(cells[0]) && (BESIDE.test(cells[0]) || (PAY_RULE.test(cells[0]) && !PRICE_WORD.test(cells[0]))) && !sum) put(says, "", text);
      // A row that is no price: "First term | 2 months, then monthly". It stays when whoever read the file calls it the writer's, and is listed as out when nobody can tell.
      else if (cells.length > 1 && !sum && !moneyIn(text).length && /\p{L}/u.test(cells[0]) && !text.split(" | ").every((c) => words(c).length <= 2 && !/\d/.test(c))) {
        const seen = a.look?.(text, "row", { titled: false, history: false, legal: true }, tally(), { ...a, rates: true });
        if (seen && "text" in seen) put(says, "", text);
        else if (seen !== null) gone.push({ at: out.length, ...(seen && "gone" in seen ? seen.gone : { text: blanked(says, { names: a.names, part: "price" }, tally()), names: [], why: "fact" as const }) });
      }
      continue;
    }
    for (const s0 of sentences(text)) {
      const s = s0.replace(CLAUSE, "");
      const cash = moneyIn(s);
      if (s !== s0 && !cash.length && words(s).length <= 5 && /\p{L}\.$/u.test(s)) {
        over = PRICE_WORD.test(s) ? "" : `${s.replace(/\.$/, "")}: `;
        continue;
      }
      const said = new RegExp(MONEY_SAID.source, "i").exec(s);
      // "Extra days are $640" is a rule. "I ask $900 a day, travel on top" is the price, with a rule behind it.
      const first = said?.index ?? s.search(new RegExp(MONEY.source, "i"));
      const lead = BESIDE.exec(s);
      // An hourly rate beside a monthly price has no row of its own on the page: its sentence stays, with the amount.
      const aside = cash.length > 0 && cash.every((v) => v === price?.rate || (v === price?.hourly && !!(price.monthly || price.total || price.quarterly || price.weekly || price.yearly)));
      const its = !aside && (!!said || cash.some((v) => a.fees.has(v))) && !(lead && lead.index < first);
      const long = !cash.length && !!term && !PAY_RULE.test(s) && new RegExp(`\\b(?:${term}|${NUMBERS[term] ?? "\\0"})[- ]months?\\b`, "i").test(s) && words(s).length <= 9 && !AND_AFTER.test(s);
      if (its || long) {
        const t = afterPrice(s);
        // "$4,000 a month unless the work stops": when the price holds is new each time too, and the member sees it.
        if (HOLDS.test(s) && !HOLDS.test(t)) gone.push({ at: out.length, text: blanked(s, { names: a.names, part: "price" }, tally()), names: [], why: "fact" });
        hangs = true;
        if (t) put(t);
      } else if (words(s).length <= 90 && (words(s).length >= 3 || (over && (PAY_RULE.test(over + s) || BESIDE.test(over + s))))) put(s, over);
      over = "";
    }
  }
  return { body: out.join("\n"), gone, rates, packs: each };
}
const bareWords = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();
/** What a price part is called, not a rule in it. */
const PRICE_WORD = /\b(?:fees?|price|pricing|investment|costs?|total|number|rates?|retainer|budget|money|monthly|payment|amount)\b/i;
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** The member's own way of saying things, in a part that is about the client: "A plan nobody reads is not a plan." */
const WHO_DID = /(?<!\b(?:is|are|be|been|gets?|got) )\b(?:went|grew|rose|fell|dropped|cut|came|did|was|were|had|took|got|used to|ended|left|lost|started|asked|brought|signed|told|said|heard|saw|found|walked|showed|sent|gave|made|\p{L}{3,}ed)\b/iu;
const ABOUT_YOU = /\b(?:you|they|he|she)(?:(?:'|’)(?:ve|re|d|s|ll)| (?:have|has|are|is|were|will|need|want|said|told|asked|know|run|sell|make|do|keep|get|lose|had|would|also|already|now|just))\b|\b(?:his|her|hers|him|their|theirs|today|currently|right now|now|this (?:year|week|month|spring|summer|fall|autumn|winter))\b/i;
const ITS_OWN = /^(?:way|work|words?|pages?|foot|right|same|rest|ends?|hours?|first|last|next|price|job|point|truth|news|money|time|day|days|week|weeks|month|months|one|ones|thing|things|room|phone|call|other|others|only|answer|question|order|kind|bill|bills|paper|line|lines|start|middle|less|more|better|worse|best|worst|whole|numbers?|plan|fee|table|door|wall|good|bad|hard|easy|client|clients|company|companies|people)$/i;
function sayings(body: string, a: Around): string {
  const out: string[] = [];
  const next = a.part === "next";
  for (const raw of unwrapped(body, false)) {
    if (raw.startsWith("## ") || raw.includes(" | ")) continue;
    // What stands in quotes was said by someone else.
    // A line that is one quote and nothing else, with no one named beside it, may be the member's own ("When everything is urgent, nothing is.").
    const pull = /^(?:- )?[“"]([^”"]{12,240})[”"]$/.exec(raw)?.[1];
    if (pull && /^(?:if|when|unless|never|always|no|nothing|nobody|every|a|an|good|bad|most)\b/i.test(pull) && !/\b(?:I|we|my|our|us|me)\b/i.test(pull)) {
      const w = weigh(pull, { ...a, part: "how" }, tally(), { titled: false, history: false, legal: false });
      if (w && "text" in w && w.text === pull && !/\d/.test(pull) && !WHO_DID.test(pull)) out.push(pull);
      continue;
    }
    const bare = raw.replace(/^- /, "").replace(/“[^”]*”|(?<![\p{L}\d])"[^"]*"(?![\p{L}\d])/gu, "\uE002");
    for (const s of sentences(bare)) {
      if (/["“”\uE002]/.test(s)) continue;
      const n = words(s).length;
      if (n < 4 || n > 45 || !/^["“(]?[\p{Lu}]/u.test(s) || !/[.!?]["”)]?$/.test(s) || /\d/.test(s)) continue;
      const w = weigh(s, { ...a, part: "how" }, tally(), { titled: false, history: false, legal: false });
      if (!w || !("text" in w) || w.text !== s) continue;
      const if1 = /^(?:if|when|unless)\b/i.test(s);
      const mine = /\b(?:I|we|my|our|me|us|ours|mine)\b/i.test(s);
      /** A rule of theirs, which holds for any client: "We answer every note within two days." */
      const rule = /\b(?:in writing|within (?:\p{L}+ )?(?:business |working )?(?:days?|weeks?|hours?))\b/iu.test(s);
      const all = /^(?:if|when|unless|never|always|no|nothing|nobody|maybe|every|a|an|good|bad|most|some)\b/i.test(s);
      const asks = next && /^(?:please\s+)?(?:reply|tell|call|ring|write|send|sign|say|pick|ask|text|e-?mail|take|come|bring|read|let|just|check|choose|start|give|think|sleep|change|mark)\b/i.test(s);
      if (!mine && !all && !asks && !rule) continue;
      // It leans on the sentence before, which is not here: "That is why I left."
      if (/^(?:it|that|this|these|those|they|so|then|and|but|or|he|she)\b/i.test(s) && !(next && mine)) continue;
      if ((WHO_DID.test(s) && !rule) || (ABOUT_YOU.test(s) && !(if1 && next)) || (/\byours?\b/i.test(s) && !if1 && !next && !rule)) continue;
      if ([...s.matchAll(/\b(?:the|this|these|those) (?:\p{Ll}+ )??(\p{Ll}[\p{L}-]*)/giu)].some((m) => !m[0].split(/\s+/).slice(1).some((x) => ITS_OWN.test(x))) && !rule && !/\b(?:is|are) (?:ours|mine)\b/i.test(s)) continue;
      out.push(s);
    }
  }
  return out.join("\n");
}

const ROLE_OPENS = /\b(fractional|interim|outsourced|virtual)\s+/gi;
const ROLE_STOPS = /^(?:services?|proposal|agreement|contract|plan|sow|statement|scope|engagement|retainer|leadership|support|program|partnership|work|role|for|at|with|to|from|by|in|on|as|is|will|that|who|and|or|the|a|an|your|our|my|we|i)$/i;
const ROLE_LAST = /^(?:v?c\p{L}{1,3}o|leader|lead|director|manager|controller|officer|president|partner|advis[eo]r|counsel|recruiter|bookkeeper|accountant|consultant|coach|designer|engineer|analyst|treasurer|strategist|producer)$/iu;
/** A seat named by its work: "Fractional RevOps", "Outsourced Accounting". */
const ROLE_WORK = /^(?:hr|it|revops|marketing|sales|accounting|finance|people|operations|ops|product|bookkeeping|recruiting|payroll|security|legal|engineering|design|growth|brand|data|customer|success|talent|procurement)$/i;
const SHORT_ROLE = /^(?:v?c\p{L}{1,3}o|s?vp|hr|it|qa|pr|ux|gm|revops)$/iu;
/** The seat they fill ("Starting June - Fractional Payroll Lead" gives "Fractional Payroll Lead"), from the headings first. */
function roleIn(lines: string[], names: ClientNames): string | null {
  for (const l of lines) for (const m of l.matchAll(ROLE_OPENS)) {
    const rest = l.slice(m.index! + m[0].length).match(/^[\p{L}&]+(?:[ -][\p{L}&]+){0,7}/u)?.[0].split(/\s+/) ?? [];
    const w: string[] = [];
    for (let i = 0; i < rest.length && w.length < 6; i++) {
      const x = rest[i];
      if (/^(?:of|&)$/i.test(x) || (/^and$/i.test(x) && w.some((y) => /^of$/i.test(y)))) {
        if (!w.length || !rest[i + 1] || /^(?:the|a|an|your|our|my)$/i.test(rest[i + 1])) break;
        // "Head of Support": what it is the head of, whatever the word.
        w.push(x.toLowerCase(), rest[++i]);
        if (!/^(?:and|&)$/i.test(rest[i + 1] ?? "")) break;
        continue;
      }
      if (ROLE_STOPS.test(x) || (w.length && /^\p{Ll}/u.test(x) && /^\p{Lu}/u.test(rest[0]) && !/^\p{Lu}+$/u.test(l)) || names.strange(`the ${x}`, { titled: false, history: false, legal: false }).length || names.companies.some((c) => c.toLowerCase().split(/\s+/)[0] === x.toLowerCase())) break;
      w.push(x);
      if (ROLE_LAST.test(x) && !/^of$/i.test(rest[i + 1] ?? "")) break;
    }
    while (w.length && /^(?:of|&|and)$/.test(w.at(-1)!)) w.pop();
    if (!w.length || !(ROLE_LAST.test(w.at(-1)!) || w.some((y, i) => y === "of" && /^(?:head|s?vp|evp|president|director|chief|leader|manager)$/i.test(w[i - 1])) || (w.length <= 2 && w.every((y) => ROLE_WORK.test(y))))) continue;
    const nice = (x: string) => (/^(?:of|&|and)$/.test(x) ? x : SHORT_ROLE.test(x) && !/revops/i.test(x) ? x.toUpperCase() : /revops/i.test(x) ? "RevOps" : /^\p{Lu}+$/u.test(x) || /^\p{Ll}/u.test(x) ? x[0].toUpperCase() + x.slice(1).toLowerCase() : x);
    return [m[1], ...w].map(nice).join(" ");
  }
  return null;
}

/** What the member sells with this proposal. */
function sellsOf(price: PriceRead | null, title: string, text: string): Sells {
  const t = title.toLowerCase();
  if (/\binterim\b|\bcover(?:ing)? for\b|\b(?:c[a-z]o|leave|director|manager|lead|parental|maternity|sick) cover\b|\bcover proposal\b|\bwhile you (?:hire|search|look)\b/.test(t) || (text.match(/\binterim\b/gi) ?? []).length >= 3) return "cover";
  if (/\bsprint\b/.test(t) || (/\b(?:30|60|90)[- ]day\b/.test(t) && !price?.monthly)) return "sprint";
  const looksFirst = /\b(?:audit|assessment|diagnostic|discovery (?:phase|sprint)|health check|(?:opening|initial|first|paid) review)\b/i;
  if (price?.monthly && (price.first || looksFirst.test(t))) return "audit";
  if (price?.monthly || price?.quarterly || price?.weekly) return "retainer";
  if (price?.hourly || (price?.daily && !price.total)) return "advisory";
  if (price?.total) return looksFirst.test(t) ? "audit" : "project";
  return /\bretainer\b/i.test(text) ? "retainer" : "project";
}

/** Every company or person still named in the words that stay, when the member is not one of them. */
function namesStaying(parts: TemplatePart[], names: ClientNames): string[] {
  const out = new Set<string>();
  for (const p of parts) for (const l of [p.title, ...p.body.split("\n")]) {
    let line = l.replace(/^(?:## |- )/, "");
    // A clause's heading in capitals names no one.
    if (/^[^\p{Ll}]*$/u.test(line)) continue;
    // The member's own address and phone are theirs to keep.
    line = names.ownContacts.reduce((x, c) => x.split(c).join(" "), line);
    for (const h of names.said(line, { titled: l.startsWith("## ") || l === p.title, history: false, legal: p.part === "agreement" || p.part === "terms" })) out.add(h.text.replace(/['’‘ʼ]s$/, ""));
  }
  return [...out].filter((x, i, all) => !all.some((y, k) => k !== i && y.length > x.length && y.split(/\s+/).includes(x)));
}

/** A part without the lines `bad` finds: its amounts stay beside their own blanks, and what came out before still knows its place. */
function dropLines(p: TemplatePart, bad: (l: string) => boolean): void {
  if (!p.body) return;
  const out: string[] = [];
  const rates: OwnAmount[] = [];
  const at: number[] = [];
  const lost = new Set<number>();
  let n = 0;
  p.body.split("\n").forEach((l, i) => {
    const k = (l.match(/\[amount\]/g) ?? []).length;
    at[i] = out.length;
    if (bad(l)) lost.add(i);
    else out.push(l), rates.push(...(p.rates ?? []).slice(n, n + k));
    n += k;
  });
  if (!lost.size) return;
  p.body = out.join("\n");
  if (p.rates) p.rates = rates;
  p.gone = p.gone.map((g) => {
    const x = { ...g, at: at[g.at] ?? out.length };
    if (lost.has(g.at)) delete x.s;
    return x;
  });
}

const OWN_PARTS: readonly Part[] = ["person", "about", "proof", "terms", "agreement", "sign", "price", "cover"];
const stemOf = (w: string) => w.toLowerCase().replace(/['’‘ʼ]s$/, "").replace(/(?:es|s)$/, "");
/**
 * Lines of the member's own work with a word in them that may be the old client's: something of a trade ("which docks have room"), or a word that
 * no list knows and the client's own part says too. Merlin can't tell, so the member reads those once more.
 */
function doubtsIn(parts: TemplatePart[], known: { part: Part; title: string; body: string }[]): void {
  const said = (of: readonly Part[]) => new Set(known.filter((s) => of.includes(s.part)).flatMap((s) => `${s.title} ${s.body}`.match(/\p{L}[\p{L}'’-]*/gu) ?? []).map(stemOf));
  const mine = said(["person", "about", "proof", "terms", "agreement"]);
  const theirs = said(["cover", "letter", "heard"]);
  const word = (s: string): string | null => {
    const w = tradeWord(s);
    if (w && !mine.has(stemOf(w))) return w;
    return (s.replace(/\[[^\]]*\]/g, " ").match(/(?<![\p{L}'’-])\p{Ll}[\p{L}'’-]{5,}/gu) ?? []).find((x) => theirs.has(stemOf(x)) && !mine.has(stemOf(x)) && !/^ticket/.test(x) && !isWord(x) && !wordish(x) && wordsToNumber(x) === null) ?? null;
  };
  for (const p of parts) {
    if (p.from !== "yours" || OWN_PARTS.includes(p.part)) continue;
    const doubt = p.body.split("\n").flatMap((l, at): NonNullable<TemplatePart["doubt"]> => {
      const mark = l.match(/^(?:## |- )/)?.[0] ?? "";
      const says = l.includes(" | ") || mark === "## " ? [] : sentences(l.slice(mark.length));
      if (says.length < 2) {
        const w = word(l);
        return w ? [{ at, text: l.slice(mark.length), word: w }] : [];
      }
      return says.flatMap((s, k) => {
        const w = word(s);
        return w ? [{ at, s: k, text: s, word: w }] : [];
      });
    });
    if (doubt.length) p.doubt = doubt.slice(0, 40);
  }
}

/** What someone found who read the whole file (second.ts), each thing checked against it. What is missing here the rules say themselves. */
export interface Second {
  /** What becomes of the lines of a part, asked in their order. */
  look: (part: number, a: Around) => Look;
  /** The lines of that part have their answers, but for a few at most: it is judged by them, not by its title or its place. */
  every: (part: number) => boolean;
  /** What each section is for. */
  kinds?: readonly Part[];
  who?: ReadNames;
  priced?: Priced;
  stories?: Story[];
  /** The writer's own lines in a part of past work that are in none of those stories, by its place. */
  beside?: ReadonlyMap<number, string[]>;
}
/** Hello and goodbye, alone on their line. */
const GREETS = /^(?:- )?(?:(?:dear|hi|hello|hey|good (?:morning|afternoon|evening))\b[^.!?]{0,60}|(?:all the best|best|many thanks|thanks|thank you|(?:kind|warm|best) regards|regards|sincerely|cheers|warmly|yours)\b[^.!?]{0,40})[.!]?$/i;
/** What stands under a letter's name: "Company number 4471, registered office 9 Mill Lane." */
const IMPRINT = /\b(?:registered (?:in|office)|company (?:number|no\.?)|vat (?:registration|number|no\.?)|ein\s*[:#]?\s*\d)\b/i;
/** Their own lines in a part that is written new each time, for the member to put back with a tap. */
function ownIn(body: string, a: Around, look: Look, small: boolean): string {
  const only: Look = (raw, kind, where, count) => {
    const r = look(raw, kind, where, count);
    return r === undefined ? { gone: { text: raw, names: [], why: "fact" } } : r;
  };
  const lines = unmarked(clean(body, { ...a, look: only }, tally(), small).body).split("\n");
  const says = lines.map((l) => !l.startsWith("## ") && !GREETS.test(l) && !IMPRINT.test(l) && (l.match(/\[name\]/g) ?? []).length < 2 && words(l.replace(/^- /, "").replace(/\[[^\]]*\]/g, "")).length >= 4);
  return lines.filter((l, i) => says[i] || (l.startsWith("## ") && !/^## Part \d+$/.test(l) && says[i + 1])).join("\n");
}
/** What a file gives that a template is made of (readDoc). */
export type TemplateDoc = { title: string; sections: Section[]; look: DocLook; edges?: string[]; file?: string; internal?: string[] };
/**
 * The member's file as their template. `own` is what Merlin knows of the member, so they are never taken
 * for the client. `client` is their answer to "Who was this for?": a name, or "" when it is none of those shown.
 * `second` is what a closer reader found in the file (second.ts); without it the rules stand alone.
 */
export const templateOf = (doc: TemplateDoc, own: OwnNames = { people: [], firms: [] }, client?: string | null, second?: Second): TemplateRead => timed(() => {
  const t = weighed(doc, own, client, second);
  // With a closer reader's word the parts change once more: they are numbered then (second.ts).
  return second ? t : { ...t, groups: groupsOf(t, doc) };
});
function weighed(doc: TemplateDoc, own: OwnNames, client?: string | null, second?: Second): TemplateRead {
  const known = doc.sections.map((s, i) => {
    const at = { label: s.label, at: i, of: doc.sections.length };
    const kind = second?.kinds?.[i];
    if (i === 0 && (kind ?? "cover") === "cover" && (!s.title || paperName(s.title, s.body, doc.title))) return { title: "", label: undefined, body: [s.title, s.body].filter(Boolean).join("\n"), part: "cover" as Part };
    const part = kind ?? partOf(s.title, s.body, at).part;
    // Lines to sign on under a contract's own rules: the rules are a part, the lines are the page's to give.
    const rules = unsigned(s.body);
    if (!rules.signs || words(rules.body).length < 16) return { title: s.title, label: s.label, body: s.body, part };
    const rest = kind ?? partOf(s.title, rules.body, at).part;
    return part === "sign" && rest === "sign" ? { title: s.title, label: s.label, body: s.body, part } : { title: s.title, label: s.label, body: rules.body, part: part === "sign" ? rest : part };
  });
  const names = namesIn(doc, known.map((s) => s.part), own, client, second?.who);
  const count = tally();
  const byRules = pricesOf(known);
  const { price, prices } = second?.priced ?? byRules;
  const said = byRules.at;
  // Where the price stands, when no part is about it: "Terms" with the fee in it. Never the first page, or a last word.
  let priceAt = said !== undefined && !known.some((s) => s.part === "price") && !["cover", "letter", "heard", "next", "sign", "proof"].includes(known[said].part) ? said : undefined;
  const fees = new Set([price, ...prices.map((x) => x.price)].flatMap((p) => (p ? amountsOf(p) : [])));
  // Of two packages nobody knows which one the next client takes: an amount in their words that is one of them stays a blank.
  const allPrices = prices.length > 1 && prices.every((x) => x.name) ? [] : [price, ...prices.map((x) => x.price)].flatMap((p) => (p ? [inSteps(p)] : []));
  const trade = new Set<string>();
  for (const s of known) if (["cover", "letter", "heard", "outcomes"].includes(s.part)) tradeIn(`${s.title} ${s.body}`, trade);
  tradeIn(`${doc.title} ${names.companies.join(" ")}`, trade);
  /** What the parts about the client call by name, unless the member says it of their own work elsewhere too. */
  const called = new Set<string>();
  for (const s of known) if (s.part === "heard" || s.part === "letter") calledIn(s.body, called);
  for (const s of known) if (s.part === "person" || s.part === "about" || s.part === "proof") for (const x of calledIn(s.body)) called.delete(x);
  const mine = [...own.people, ...names.own.people].map((p) => p.toLowerCase()).filter((p) => p.length > 2);
  const forThem = known.map((s, i) => {
    if (KEEPS_ITS_KIND.has(s.part) || (second?.kinds?.[i] && s.part !== "person")) return false;
    const text = `${s.title}\n${s.body}`;
    const first = /\bI(?:'|’)?(?:m|ve|ll)?\b/.test(s.body);
    // Two or three people side by side, each with what they are strongest at: put forward for that one client.
    if (!first && FITS.test(s.body) && !own.people.some((p) => text.toLowerCase().includes(p.toLowerCase())) && peopleIn(s, names).length > 0) return true;
    if (s.part !== "person") return false;
    const about = first || mine.some((m) => text.toLowerCase().includes(m));
    return FOR_THEM_TITLE.test(s.title) || (FOR_THEM.test(s.body) && !/\bI(?:'|’)m\b/.test(s.body)) || (own.people.length > 0 && !about && names.strange(s.title, { titled: true, history: false, legal: false }).length > 0);
  });
  // A page about one of them ("Sandra Pike.") is about them too, wherever it stands.
  const forward = new Set(known.flatMap((s, i) => (forThem[i] ? peopleIn(s, names) : [])).filter((p) => !own.people.some((m) => m.toLowerCase().includes(p) || p.includes(m.toLowerCase()))));
  known.forEach((s, i) => !forThem[i] && !KEEPS_ITS_KIND.has(s.part) && peopleIn({ title: s.title, body: "" }, names).some((p) => forward.has(p)) && (forThem[i] = true));
  // And so is a table that sets them side by side ("What you need | Weight | Sandra | Omar").
  const firsts = new Set([...forward].map((p) => p.split(" ")[0]).filter((x) => x.length > 2));
  if (firsts.size > 1) known.forEach((s, i) => !forThem[i] && !KEEPS_ITS_KIND.has(s.part) && s.body.split("\n").some((l) => l.includes(" | ") && l.split(" | ").filter((c) => firsts.has(c.trim().toLowerCase().split(/\s+/)[0])).length > 1) && (forThem[i] = true));
  const titled = known.filter((s) => s.title);
  const small = titled.length >= 4 && titled.filter((s) => /^\p{Ll}/u.test(s.title)).length >= titled.length * 0.5;
  const work = known.findIndex((s) => s.part === "plan" || s.part === "scope");
  const beside = new Map<number, string[]>(second?.beside ?? []);
  const theirs = new RegExp(`(?<![\\p{L}\\d])(?:${[...names.companies, ...names.contact, ...names.people, ...names.contacts].filter((x) => x.length > 2).map(escName).join("|") || "\\0"})(?![\\p{L}\\d])`, "u");
  const past = second?.stories ?? storiesOf(known.map((s, i) => ({ ...s, forThem: forThem[i] })), (s) => theirs.test(s), beside);
  /** What each of their packages holds, in their words. */
  const packNames = prices.length > 1 && prices.every((x) => x.name ?? x.called) ? prices.map((x) => (x.name ?? x.called)!) : [];
  /** Which amount is theirs is still a question: what each one buys is no rule on paying. */
  const open = packNames.length > 0 && !prices[0].name;
  const inside: { about?: string; has: string[] }[] = [];
  const parts: TemplatePart[] = known.map((s, i) => {
    const a: Around = { names, part: s.part, trade, fees, called, prices: allPrices };
    const n = words(s.body).length;
    const look = second?.look(i, a);
    const named = forThem[i] && names.said(s.title, { titled: true, history: false, legal: false }).length ? { title: titleOf({ title: s.label ?? "" }, s.part === "other" ? "person" : s.part, a, count, small, look).title, theirs: true } : titleOf(s, s.part, a, count, small, look);
    const closer = !!second?.every(i);
    if (second) a.look = second.look(i, a);
    let from: From = !closer && (forThem[i] || (named.theirs && FROM[s.part] === "yours")) ? "new" : FROM[s.part];
    let kept: Kept | null = null;
    let spare = "";
    let gone: Gone[] = [];
    if (from === "yours") {
      kept = clean(s.body, a, count, small);
      gone = kept.gone;
      const share = kept.could ? kept.stayed / kept.could : 0;
      // "Do we need new software? No.": what every client asks, and what the member always answers.
      const asked = s.body.split("\n").filter((l) => /^(?:## |- )?\p{Lu}[^.?!|]{5,110}\?(?:\s|$)/u.test(l)).length >= 2;
      // A list stands on its lines: what is left of it is still a list.
      const listed = s.body.split("\n").filter((l) => /^- |^## | \| /.test(l)).length >= 2;
      const strict = asked ? 0.3 : s.part === "other" && !closer ? 0.75 : s.part === "agreement" || s.part === "terms" || s.part === "about" ? 0 : s.part === "person" ? 0.3 : listed ? 0.15 : 0.5;
      // What stands before the work is about why: with one line of the client in it, all of it is.
      const why = !closer && !asked && s.part === "other" && work >= 0 && i < work && (kept.gone.length > 0 || /\[client/.test(kept.body));
      // "The Count": a part that is mostly numbers and months was worked out for the old client.
      const lines = blanked(s.body, { names, part: s.part }, tally()).split("\n").filter((l) => words(l).length >= 3 && !l.startsWith("## "));
      const counts = s.part === "other" && !asked && lines.length >= 2 && lines.filter((l) => COUNTS.test(l)).length * 2 >= lines.length;
      // Nearly every line came out for its numbers: what is left leans on sums nobody sees anymore.
      const all = s.body.split("\n").filter((l) => l.trim() && !l.startsWith("## ")).length;
      const summed = s.part !== "agreement" && s.part !== "terms" && all >= 4 && new Set(kept.gone.filter((g) => g.why !== "name" && /\d|\[amount\]/.test(g.text)).map((g) => g.text)).size * 2 > all;
      const few = !kept.body.trim() || (kept.stayed < 5 && kept.gone.length > 0);
      // Mostly about the old client, or nobody can say whose it is: written new each time.
      if (few || (closer ? share < 0.2 : share < strict || why || counts || summed || (s.part === "other" && (!names.sure || n < 12)))) {
        from = "new";
        if (kept.stayed >= (closer ? 4 : 5) && (closer || (!counts && !summed))) spare = unmarked(kept.body);
        kept = null;
      }
    }
    const paying = s.part === "price" ? payRules(s.body, a, count, price ?? prices[0]?.price ?? null, packNames) : null;
    paying?.packs.forEach((k, j) => {
      if (k.has.length && !inside[j]?.has.length) inside[j] = k;
    });
    const words1 = kept ? settled(kept) : null;
    const rates = words1?.rates ?? paying?.rates ?? [];
    if (paying) gone = paying.gone;
    if (paying && open) for (const k of paying.packs) for (const text of [k.about ?? "", ...k.has]) if (text) gone.push({ at: paying.body ? paying.body.split("\n").length : 0, text, names: [], why: "fact", pack: true, mark: "- " });
    // Written new each time. What they say of themselves in it can still stay, if they want it to.
    if (from === "new" && !spare && !paying) {
      if (second && (s.title || s.part === "letter")) spare = ownIn(s.body, a, second.look(i, a), small);
      const look = second?.look(i, a);
      // A saying that whoever read the whole file calls the client's is no saying.
      if (!spare && !closer) spare = sayings(s.body, a).split("\n").filter((l) => { const r = l && look?.(l, "line", { titled: false, history: false, legal: false }, tally()); return r === undefined || (!!r && "text" in r); }).join("\n");
    }
    const body = words1?.body ?? paying?.body ?? "";
    const long = body.length > PART_MOST;
    const tag = s.label && second ? second.look(i, a)(s.label, "title", { titled: true, history: false, legal: false }, tally()) : undefined;
    const label = s.label && !forThem[i] && (tag === undefined || (!!tag && "text" in tag && tag.text === s.label)) ? smallOf(s.label, named.title, a) : "";
    const no = doc.sections[i].no;
    return { title: no && !named.title.startsWith(no) ? numberedAs(no, named.title) : named.title, ...(label ? { label } : {}), part: s.part, from: long ? "new" : from, body: long ? "" : body, ...(rates.length && !long ? { rates } : {}), length: n, gone: gone.slice(0, 60), ...(spare && spare.length <= PART_MOST ? { spare } : {}), ...(long ? { long } : {}) };
  });
  // The client's own amounts and dates in the parts not kept are gone with them: count those too.
  known.forEach((s, i) => parts[i].from !== "yours" && blanked(s.body, { names, part: s.part }, count));
  // What stands beside the stories and is none of them: their own years ("I ran sales at a paint
  // maker for six years"), or a word about the work. It gets a place of its own.
  for (const [i, rest] of [...beside].reverse()) {
    if (rest.join(" ").split(/\s+/).length < 8) continue;
    const said = rest.join("\n");
    const signs = signsOf(said);
    const part: Part = (signs.person ?? 0) >= 2 ? "person" : "other";
    const a: Around = { names, part, trade, fees, called, prices: allPrices, ...(second ? { look: second.look(i, { names, part, trade, fees }) } : {}) };
    const k = clean(said, a, count, small);
    if (k.stayed < 5) continue;
    const own1 = part === "person" && !known.some((s) => s.part === "person" || s.part === "about");
    if (priceAt !== undefined && i < priceAt) priceAt++;
    parts.splice(i + 1, 0, { title: part === "person" ? CALLED.person : "About my work", part, from: own1 ? "yours" : "new", body: own1 ? settled(k).body : "", ...(own1 && settled(k).rates.length ? { rates: settled(k).rates } : {}), length: words(said).length, gone: k.gone.slice(0, 60), ...(own1 ? {} : { spare: unmarked(k.body) }), ...(second ? { beside: true } : {}) });
  }

  // A letter under the first page's own lines ("Dear Ms Bell,"): written new each time, with the member's own sentences set aside for them to keep.
  const hello = second && known[0]?.part === "cover" ? known[0].body.split("\n").findIndex((l) => /^(?:dear|hi|hello|good (?:morning|afternoon|evening))\b[^.!?]{0,60}$/i.test(l.trim())) : -1;
  if (second && hello >= 0 && parts[0] && !parts[0].spare) {
    const said = known[0].body.split("\n").slice(hello + 1).join("\n");
    const a: Around = { names, part: "letter", trade, fees, called, prices: allPrices };
    const spare = words(said).length >= 20 ? ownIn(said, a, second.look(0, a), small) : "";
    if (spare && spare.length <= PART_MOST) {
      parts.splice(1, 0, { title: CALLED.letter, part: "letter", from: "new", body: "", length: words(said).length, gone: [], spare, beside: true });
      if (priceAt !== undefined) priceAt++;
    }
  }

  // A second look at every word that stays. Whatever is still there comes out of it, line and all.
  const whose = [...names.companies, ...names.contact, ...names.people].filter((x) => x.length >= 3);
  const old = [...whose, ...names.others];
  const still = (l: string) => handlesWith(l, names.companies).concat(old.filter((x) => (/\s/.test(x) ? l.toLowerCase().includes(x.toLowerCase()) : new RegExp(`(?<![\\p{L}\\d])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "u").test(l) && !(names.plain.has(x) && !names.strange(l, { titled: false, history: false, legal: false }).some((h) => h.text.includes(x)))))).concat(names.contacts.filter((c) => l.includes(c)));
  for (const p of parts) {
    if (still(p.title).length) p.title = CALLED[p.part];
    if (p.label && still(p.label).length) delete p.label;
    if (p.spare) p.spare = p.spare.split("\n").filter((l) => !still(l).length).join("\n");
    dropLines(p, (l) => still(l).length > 0);
    for (const g of p.gone) if (still(g.text).length) g.told = true;
  }
  // And every day and month that still places a line in the old client's calendar.
  for (const p of parts) {
    const last = (s: string) => s.split("\n").map((l) => undated(l, p.part, count)).join("\n");
    const title = dateless(undated(p.title, p.part, count));
    if (title !== p.title) p.title = /\[/.test(title) || !/\p{L}{2}/u.test(title) ? CALLED[p.part] : title.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
    if (p.label && undated(p.label, p.part) !== p.label) delete p.label;
    p.body = last(p.body);
    if (p.spare) p.spare = last(p.spare);
    for (const g of p.gone) g.text = last(g.text);
  }
  doubtsIn(parts, known);
  const kept = parts.filter((p) => p.body || p.spare).map((p) => `${p.title}\n${p.body}\n${p.spare ?? ""}`).join("\n");
  const left = [...new Set([...parts.map((p) => p.title), ...kept.split("\n")].flatMap(still))];
  // A story told to the old client about someone else may still name the old client.
  const byLength = [...whose].sort((a, b) => b.length - a.length);
  const nameless = (s: string) => byLength.reduce((x, n) => x.replace(new RegExp(`(?<![\\p{L}\\d])${escName(n)}(?![\\p{L}\\d])`, /\s/.test(n) ? "giu" : "gu"), "[client]"), s);
  // A package keeps its own name, never the old client's in it: "Larkfield Starter" is "Starter".
  const offer = (n: string, i: number) => {
    const x = nameless(n).replace(/\[client\]/g, " ").replace(/\s+/g, " ").replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, "");
    return /[\p{L}\d]/u.test(x) && !still(x).length ? x : `Package ${i + 1}`;
  };
  const text = known.map((s) => s.body).join("\n");
  const role = roleIn([doc.title, ...known.flatMap((s) => [s.title, s.label ?? ""]), ...(known[0]?.body ?? "").split("\n"), ...(doc.edges ?? []), (doc.file ?? "").replace(/\.\w+$/, "").replace(/[-_]+/g, " "), ...text.split("\n").slice(0, 200)].filter(Boolean), names);
  return {
    name: role ?? "My proposal",
    sells: sellsOf(price ?? prices[0]?.price ?? null, `${doc.title} ${doc.file ?? ""} ${known.map((s) => s.title).join(" ")}`, text),
    parts,
    stories: past.map((s) => {
      const whose = names.strange(s.title, { titled: true, history: false, legal: false });
      const client = s.client ?? (whose.length === 1 ? whose[0].text : undefined);
      return { ...s, title: nameless(s.title), body: nameless(s.body), ...(s.quote ? { quote: nameless(s.quote) } : {}), ...(s.said ? { said: nameless(s.said) } : {}), ...(client ? { client } : {}) };
    }),
    taken: { companies: names.firms, people: names.persons, contacts: count.contacts.size, prices: count.prices.size, dates: count.dates.size, notes: count.notes + (doc.internal?.length ?? 0) },
    price,
    ...(priceAt !== undefined ? { priceAt } : {}),
    prices: prices.map((x, i) => {
      if (!x.name && !x.called) return x;
      const k = inside[i];
      const has = (k?.has ?? []).filter((l) => !still(l).length).slice(0, 8);
      return { ...x, ...(x.name ? { name: offer(x.name, i) } : { called: offer(x.called!, i) }), ...(k?.about && !still(k.about).length ? { about: k.about } : {}), ...(has.length ? { has } : {}) };
    }),
    look: doc.look,
    left,
    // Who the member names where they speak of themselves ("Mira Lund keeps the books with me") is theirs.
    still: namesStaying(parts.filter((p) => p.body && p.part !== "person" && p.part !== "about"), names).filter((x) => !names.own.people.includes(x) && !names.own.firms.includes(x)).slice(0, 20),
    sure: names.sure,
    client: names.client,
    maker: names.maker,
    ask: names.sure || client === "" ? [] : names.maybe,
    old: [...new Set([...old, ...names.contacts])],
  };
}
