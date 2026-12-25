/**
 * A proposal's words as a closer reader is asked about them (second.ts): every heading, item, row and sentence of the file, in order,
 * each with a number. What the maker marked as their own is out already (sections.ts). Pure.
 */
import { BULLET, isCaps, words, type DocLine } from "./doc";
import { EMAIL, PHONE, SITE, STREET } from "./names";
import { STEP_WORD, bare, join, type Flow } from "./sections";
import { sentences, unwrapped } from "./template";

export interface Unit {
  /** Its number, from 1. */
  n: number;
  /** Its words as they stand in the file. */
  text: string;
  /** The same as they may be sent: no email, phone, web or street address in them. */
  sent: string;
  /** A heading stands out from the text around it, an item is one of a list, a row has cells, a line is one sentence. */
  kind: "head" | "item" | "row" | "line";
  /** The next sentence of the same paragraph or item, not the start of one. */
  more: boolean;
  /** The page a person sees, when the file says so. */
  page: number;
  /** How large its letters are, against the others. */
  size: number;
  /** Its letters' size, weight and color: two lines that share it look the same. */
  style: string;
}

/** What stands for an address or a phone in a request. */
export const CONTACT = "[contact]";
const EMAIL_AT = /[\w.+-]+(?:@|\s?[[(]\s?at\s?[\])]\s?)[\w-]+(?:\.[\w-]+)+|(?<![\w.+-])[\w.+-]+@[\w-]+/gi;
const PHONE_PLAIN = /(?<![\d$€£.,-])\+?(?:\d{1,3}[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(?![\d,%])/g;
/** Written as other countries do: "+44 20 7946 0958", "020 7946 0958", "030/901820". A date is no phone. */
const PHONE_ABROAD = /(?<![\p{L}\d$€£.,/-])(?!\d{1,2}[./]\d{1,2}[./]\d{2,4}(?!\d))(?:\+\s?\d|\(?0)(?:[ ()./-]{0,3}\d){7,14}(?![\d,%])/gu;
const ROOM = "(?:,?\\s*(?:Suite|Ste|Unit|Studio|Floor|Room|Apt|#)\\.?\\s*[\\w-]+)?";
/** More ways to name a street than names.ts blanks: "214 Mill Row, Suite 3", "9 Fern Quay", "1400 Broadway". */
const STREET_MORE = new RegExp(`(?<![\\p{L}\\d$€£.,-])\\d{1,5}[A-Za-z]?\\s+(?!(?:Day|Week|Month|Hour|Minute|Year|Point|Step|Page|Person|People|Part|Phase|Stage|Sprint)s?\\b)(?:(?:[NSEW]\\.?\\s+)?(?:\\p{Lu}[\\p{L}'’.-]+\\s+){1,4}(?:Street|St|Avenue|Ave|Road(?! Map)|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct|Place|Pl|Parkway|Pkwy|Highway|Hwy|Circle|Square|Terrace|Trail|Row|Walk|Quay|Crescent|Mews|Gardens?|Green|Grove|Hill|Park|Plaza|Pike|Wharf|Yard|Loop|Alley|Turnpike|Embankment|Parade|Rise|Close(?=\\s*(?:[,|]|$)))|Broadway)(?![\\p{L}\\d])\\.?${ROOM}`, "gu");
/** What is left of an address without its street: the post code after a town, a box, a floor of its own. */
const POST = /\b(?:[A-Z]{2}\s+\d{5}(?:-\d{4})?|[A-Z]{1,2}\d[A-Z\d]?\s\d[A-Z]{2}|[A-Z]\d[A-Z]\s\d[A-Z]\d|P\.?\s?O\.?\s?Box\s+\d+|(?:Suite|Ste\.?|Apt\.?)\s*#?\s*\d+[A-Za-z]?)\b/g;
const STREETS = "(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Way|Court|Place|Square|Terrace|Row|Walk|Quay|Crescent|Mews|Gardens?|Green|Grove|Hill|Park|Wharf|Yard|Drive|Close|Parade|Rise)";
/** A street with no number, when a post code shows it is an address: "The Old Mill, Fern Lane, Otley LS21 3AB". */
const STREET_POST = new RegExp(`(?:(?:The\\s+)?\\p{Lu}[\\p{L}'’-]+(?:\\s\\p{Lu}[\\p{L}'’-]+)?(?<!\\b(?:Ltd|Limited|Inc|LLC|LLP|Co|Corp|Company|Group|plc|PLC)),\\s*)?(?:\\p{Lu}[\\p{L}'’-]+\\s+){1,3}${STREETS},\\s*(?:\\p{Lu}[\\p{L}'’ -]{1,32},?\\s*){0,2}(?:[A-Z]{1,2}\\d[A-Z\\d]?\\s\\d[A-Z]{2}|[A-Z]{2}\\s+\\d{5}(?:-\\d{4})?)\\b`, "gu");
/** One plain space for each run of them, and for a letter only the file's own font knows: either can hide a phone number. */
const spaced = (s: string): string => s.replace(/[\s\u0000-\u001f\u007f-\u009f\u2028\u2029\ue000-\uf8ff]+/g, " ").trim();
/** Words with every email, phone, web and street address out of them. `known`: the ones the rules found, however they are written. */
export const sendable = (text: string, known: readonly string[] = []): string =>
  [...known]
    .sort((a, b) => b.length - a.length)
    .reduce((x, c) => (c.length > 3 ? x.split(spaced(c)).join(CONTACT) : x), spaced(text))
    .replace(EMAIL, CONTACT)
    .replace(EMAIL_AT, CONTACT)
    .replace(SITE, CONTACT)
    .replace(STREET_POST, CONTACT)
    .replace(STREET, CONTACT)
    .replace(STREET_MORE, CONTACT)
    .replace(POST, CONTACT)
    .replace(PHONE, CONTACT)
    .replace(PHONE_PLAIN, CONTACT)
    .replace(PHONE_ABROAD, CONTACT)
    .trim();

/** `opens`: the bold words a line opens with, and what follows them in that line comes next. */
type Block = Pick<Unit, "text" | "kind" | "page" | "size" | "style"> & { opens?: true };
/** Lines back into headings, items, rows and paragraphs, as sections.ts puts them together. */
function blocksOf({ lines, heads }: Flow): Block[] {
  const at = new Map(heads.map((h) => [h.at, h.n]));
  const out: Block[] = [];
  let after: DocLine | null = null;
  let hidden = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    // What a page made from the file would not show: <!-- ask Renee first -->. It is a note to self, and never sent.
    if (hidden || l.text.startsWith("<!--")) {
      hidden = !l.text.includes("-->");
      continue;
    }
    const page = l.page;
    const style = `${Math.round(l.size * 2)}${l.bold ? "b" : ""}${l.ink ?? ""}`;
    const n = at.get(i);
    if (n) {
      const text = lines.slice(i, i + n).map((q) => q.text).filter(Boolean).join(" ");
      if (text) out.push({ text, kind: "head", page, size: Math.max(...lines.slice(i, i + n).map((q) => q.size)), style });
      i += n - 1;
      after = null;
      continue;
    }
    if (!l.text) continue;
    const last = out.at(-1);
    // "Tasks: I keep ...": the bold words it opens with may be a title.
    const lead = l.lead && l.first && !l.item && !l.text.includes(" | ") && words(l.lead).length <= 8 && l.text.startsWith(l.lead) ? l.lead : "";
    const rest = lead ? l.text.slice(lead.length).trim() : "";
    const as = { page, size: l.size, style };
    if (l.item) out.push({ text: l.text, kind: "item", ...as });
    else if (l.text.includes(" | ")) out.push({ text: l.text, kind: "row", ...as });
    else if (lead && /[\p{L}\d]/u.test(rest)) out.push({ text: lead, kind: "head", ...as, opens: true }, { text: rest, kind: "line", ...as });
    else if (last && after && !l.first && (last.kind === "item" || last.kind === "line") && !(last.kind === "item" && (STEP_WORD.test(l.text) || (l.bold && !after.bold)))) last.text = join(last.text, l.text);
    else out.push({ text: l.text, kind: "line", ...as });
    after = l;
  }
  return out;
}

/** Nothing ends here. */
const OPEN = /[^.!?:;–—-]["”’)\]]*$/;
/** Ends on a word that asks for the next one: "Write the first budget for". */
const ASKS_ON = /(?:,|&|\b(?:and|or|the|a|an|of|to|for|with|in|on|at|by|from|your|our|my|than|that|who|which|already|not))$/i;
/** "Tell me by Friday which of the two" and "you prefer.", in the same letters: one line that broke, however it looks. `text`: how most of the file is set. */
function goesOn(a: Block, b: Block, text: string): boolean {
  if (a.kind === "row" || b.kind === "row" || b.kind === "item" || !OPEN.test(a.text)) return false;
  // "Dana Whitfield" in bold, and then "finds the people."
  if (a.opens) return /^[\p{Ll},;)]/u.test(b.text);
  if ((a.kind !== "head" && b.kind !== "head") || a.page !== b.page) return false;
  const [small, asks] = [/^["“‘(]?\p{Ll}/u.test(b.text), ASKS_ON.test(a.text)];
  if (small && asks) return true;
  if (a.style !== b.style) return false;
  return small || (asks && (a.kind === b.kind || a.style !== text)) || (/\b(?:Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?$/.test(a.text) && /^\d/.test(b.text));
}

/** Every heading, item, row and sentence of a file, numbered. `known`: the addresses and phones the rules found in it. */
export function unitsOf(flow: Flow, known: readonly string[] = []): Unit[] {
  const blocks = blocksOf(flow);
  const heads = blocks.filter((b) => b.kind === "head");
  const small = heads.length >= 4 && heads.filter((b) => /^\p{Ll}/u.test(bare(b.text))).length >= heads.length * 0.5;
  const set = new Map<string, number>();
  for (const b of blocks) set.set(b.style, (set.get(b.style) ?? 0) + b.text.length);
  const body = [...set].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  // A sentence that only broke over a page or a column is one.
  const mark = (b: Block) => (b.kind === "head" ? "## " : b.kind === "item" ? "- " : "");
  const whole = unwrapped(blocks.map((b) => `${mark(b)}${b.text.replace(/\n/g, " ")}`).join("\n"), small);
  const out: Unit[] = [];
  const put = (text: string, b: Block, more: boolean) => {
    if (text.trim()) out.push({ n: out.length + 1, text: text.trim(), sent: sendable(text, known), kind: b.kind, more, page: b.page, size: b.size, style: b.style });
  };
  let k = 0;
  for (const raw of whole) {
    const b = blocks[k];
    const before = blocks[k - 1];
    let so = `${mark(b)}${b.text}`.trim();
    k++;
    while (so.length < raw.trim().length && k < blocks.length) so = `${so} ${`${mark(blocks[k])}${blocks[k].text}`.trim()}`, k++;
    const text = raw.trim().slice(mark(b).trim().length).trim();
    const on = !!before && !!out.length && goesOn(before, b, body);
    if (on) {
      // Bold words that open a sentence are no heading, and neither is a line that ends as one. Else it is what the line before it is.
      if (before.opens || (before.kind === "head" && b.kind === "line" && /[.!?]["”’)]*$/.test(text))) (out[out.length - 1].kind = "line"), (before.kind = "line");
      b.kind = before.kind === "item" ? "line" : before.kind;
    }
    if (b.kind === "head" || b.kind === "row") put(text, b, on);
    else sentences(text).forEach((s, i) => put(s, b, on || i > 0));
  }
  return out;
}
