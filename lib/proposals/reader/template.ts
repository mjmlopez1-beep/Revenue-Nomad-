/**
 * A proposal the member already sent, turned into their template: the parts that are their own words are
 * kept word for word with the old client taken out; the parts about the old client are kept as a heading
 * only and written new each time; their stories go to the Evidence Bank and the best match comes back.
 *
 * One old client's name left behind is worse than ten words of the member's own taken out. So whatever
 * Merlin can't place comes out, is listed for the member, and goes back with one tap. Pure: the same file
 * always gives the same template.
 */
import { words, type DocLook } from "./doc";
import { tally, tradeIn, blanked, weigh, type Around, type Gone, type Tally } from "./facts";
import { partOf, type Part } from "./kinds";
import { namesIn, isTitled, type ClientNames, type Hit, type OwnNames } from "./names";
import { priceOf, type PriceRead } from "./price";
import type { Section } from "./sections";
import { storiesOf, type Story } from "./stories";

export type { Gone, OwnNames, PriceRead, Story };
/** Where a part's words come from in the next proposal. */
export type From = "yours" | "new" | "match" | "sign";
const FROM: Record<Part, From> = { cover: "new", letter: "new", heard: "new", outcomes: "new", next: "new", price: "new", proof: "match", sign: "sign", plan: "yours", how: "yours", scope: "yours", out: "yours", needs: "yours", risks: "yours", person: "yours", about: "yours", terms: "yours", agreement: "yours", other: "yours" };
/** What a part is called when its own title is about the old client. */
const CALLED: Record<Part, string> = { cover: "Cover", letter: "Letter", heard: "What we heard", outcomes: "Where this takes you", plan: "The plan", how: "How we work", scope: "What you get", out: "What is not included", needs: "What we need from you", risks: "Assumptions", person: "Who you work with", about: "About us", proof: "Results", price: "Investment", terms: "Terms", agreement: "Agreement", sign: "Signature", next: "Next steps", other: "Section" };

export interface TemplatePart {
  title: string;
  part: Part;
  from: From;
  /** Theirs, with blanks where the client was. Empty for a part written new each time. */
  body: string;
  /** How long theirs was, so the new one is no longer. */
  length: number;
  /** Lines that came out because they are about the old client, in order. */
  gone: Gone[];
}
export interface Taken {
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
  stories: Story[];
  taken: Taken;
  price: PriceRead | null;
  look: DocLook;
  /** Anything of the old client still in the member's words after the blanks. Always empty when saved. */
  left: string[];
  /** Companies named in the words that stay (a past employer, a past client): each can be taken out with one tap. */
  still: string[];
  /** Merlin is sure whose proposal this was. */
  sure: boolean;
  /** The old client, for the member's own screen only. */
  client: string | null;
  /** Not sure: the companies said most, for the member to pick from. Empty when it is sure, or when no name is likely. */
  ask: string[];
}
export const PART_MOST = 20_000;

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

interface Kept {
  body: string;
  gone: Gone[];
  /** Words that stayed, and words that could have. */
  stayed: number;
  could: number;
}
/** One part's words, line by line and sentence by sentence. */
function clean(body: string, a: Around, count: Tally): Kept {
  const legal = a.part === "agreement" || a.part === "terms";
  const history = a.part === "person" || a.part === "about";
  const lines: { text: string; head: boolean; row: boolean }[] = [];
  const gone: Gone[] = [];
  let [stayed, could] = [0, 0];
  for (const raw of body.split("\n")) {
    if (!raw.trim()) continue;
    const mark = raw.match(/^(?:## |- )/)?.[0] ?? "";
    const text = raw.slice(mark.length);
    const head = mark === "## ";
    const row = text.includes(" | ");
    const kept: string[] = [];
    for (const s of head || row ? [text] : sentences(text)) {
      const n = words(s).length;
      const r = weigh(s, a, count, { titled: head || (words(s).length <= 9 && isTitled(s)), history, legal });
      if (!r) continue;
      could += n;
      if ("gone" in r) {
        // A heading is not worth a line of its own: what is under it speaks for itself.
        if (head) kept.push(headless(r.gone.text));
        else gone.push({ at: lines.length, ...r.gone });
      } else {
        kept.push(head ? dateless(r.text) : r.text);
        stayed += n;
      }
    }
    // "Why it matters." with nothing left behind it says nothing.
    const last = gone.at(-1);
    if (!head && !row && last?.at === lines.length && kept.length === 1 && words(kept[0]).length <= 4 && text.startsWith(kept[0].slice(0, 6))) {
      stayed -= words(kept[0]).length;
      const first = gone.find((g) => g.at === lines.length)!;
      first.text = `${kept.pop()} ${first.text}`;
    }
    const joined = kept.join(" ").replace(/\s{2,}/g, " ").trim();
    if (joined && /\p{L}|\d/u.test(joined)) lines.push({ text: `${mark}${joined}`, head, row });
    else if (head) lines.push({ text: "", head, row });
  }
  // A heading whose lines all came out goes with them, and so does a table's top row with no rows under it.
  const out: string[] = [];
  const moved = new Map<number, number>();
  lines.forEach((l, i) => {
    moved.set(i, out.length);
    const next = lines.slice(i + 1).find((x) => x.text || x.head);
    if (!l.text || (l.head && (!next || next.head))) return;
    out.push(l.text);
  });
  moved.set(lines.length, out.length);
  return { body: out.join("\n"), gone: gone.map((g) => ({ ...g, at: moved.get(g.at) ?? out.length })), stayed, could };
}
/** "Phase 1 - Learn the queue (July 2026)": the month was the old client's. */
const dateless = (s: string) =>
  s
    .replace(/\s*[(\[](?:[^()[\]]*)\[date\](?:[^()]*)\)/g, "")
    .replace(/\s*[,|·–—-]?\s*\[date\]\s*$/g, "")
    .replace(/^\[date\]\s*(?:[:|·–—-]\s*)?/g, "")
    .trim();
/** A heading that names someone: what is left of it when the name goes, or nothing. */
function headless(s: string): string {
  const t = s.replace(/\s*(?:for|at|to|with|from|by|of|and|&|x|,|:|\||–|—|-)?\s*\[name\](?:['’]s)?/gi, " ").replace(/\s{2,}/g, " ").trim();
  return /\[(?:name|amount)\]|\d/.test(t) || words(t).length < 2 || words(t).length < words(s).length * 0.5 ? "" : dateless(t);
}

/** A part's title without the old client: "What I need from Quarrystone" is "What I need from you". */
function titleOf(s: { title: string; label?: string }, part: Part, a: Around, count: Tally): string {
  const put = (raw: string): string => {
    const r = weigh(raw, { ...a, trade: a.trade }, count, { titled: true, history: part === "about" || part === "person", legal: false });
    if (!r) return "";
    let t = "gone" in r ? headless(r.gone.text) : dateless(r.text);
    t = t
      .replace(/\s+from (?:the )?\[client(?: contact)?\]$/i, " from you")
      .replace(/\s*(?:\||–|—|-|:|x|×)?\s*(?:\b(?:for|to|at|with)\s+)?(?:the\s+)?\[client(?: contact)?\]$/i, "")
      .replace(/^\[client\]\s*(?:\||–|—|-|:|x|×)\s*/i, "")
      .replace(/\s*(?:\||–|—|-|:)?\s*\[amount\].*$/i, "")
      .trim();
    return /\[(?:amount|date|name|contact|number)\]/.test(t) || !/\p{L}{2}/u.test(t) ? "" : t;
  };
  return put(s.title) || (s.label ? put(s.label) : "") || CALLED[part];
}

/** Put forward for that one client: someone to meet, not whoever wrote it. */
const FOR_THEM = /\bwould (?:like|love) to meet\b|\b(?:available|open|free|could start|can start) (?:from|in|on|as of)\b|\bwe (?:would|(?:'|’)d) (?:look|search) for\b|\bthe (?:person|leader|candidate) (?:we|you)\b|\bsomeone who\b|\bcandidates?\b|\bnotice period\b/i;
const FOR_THEM_TITLE = /\bthe right (?:person|leader|fit|hire|candidate|match)\b|\bwho (?:we|i)(?:'d|’d| would|'ll|’ll| will)? (?:look|search|find|bring|send|propose|recommend|suggest|put|have in mind)\b|\b(?:your new|proposed|recommended) (?:candidates?|placement|match|\p{L}+ (?:lead|leader))\b|\bcandidates?\b/iu;

/** What the member sells with this proposal. */
function sellsOf(price: PriceRead | null, title: string, text: string): Sells {
  const t = title.toLowerCase();
  if (/\binterim\b|\bcover(?:ing)? for\b|\bwhile you (?:hire|search|look)\b/.test(t) || (text.match(/\binterim\b/gi) ?? []).length >= 3) return "cover";
  if (/\bsprint\b/.test(t) || (/\b(?:30|60|90)[- ]day\b/.test(t) && !price?.monthly)) return "sprint";
  const looksFirst = /\b(?:audit|assessment|diagnostic|discovery (?:phase|sprint)|health check|review)\b/i;
  if (price?.monthly && (price.first || looksFirst.test(t))) return "audit";
  if (price?.monthly) return "retainer";
  if (price?.hourly) return "advisory";
  if (price?.total) return looksFirst.test(t) ? "audit" : "project";
  return /\bretainer\b/i.test(text) ? "retainer" : "project";
}

/** Every company or person still named in the words that stay, when the member is not one of them. */
function namesStaying(parts: TemplatePart[], names: ClientNames): Hit[] {
  const out: Hit[] = [];
  const strict: ClientNames = names;
  for (const p of parts) for (const l of [p.title, ...p.body.split("\n")]) out.push(...strict.strange(l.replace(/^(?:## |- )/, ""), { titled: l.startsWith("## ") || l === p.title, history: false, legal: p.part === "agreement" || p.part === "terms" }));
  return out;
}

/**
 * The member's file as their template. `own` is what Merlin knows of the member, so they are never taken
 * for the client. `client` is their answer to "Who was this for?": a name, or "" when it is none of those shown.
 */
export function templateOf(doc: { title: string; sections: Section[]; look: DocLook; edges?: string[]; file?: string; internal?: string[] }, own: OwnNames = { people: [], firms: [] }, client?: string | null): TemplateRead {
  const known = doc.sections.map((s, i) => ({ title: s.title, label: s.label, body: s.body, part: i === 0 && !s.title ? ("cover" as Part) : partOf(s.title, s.body, { label: s.label, at: i, of: doc.sections.length }).part }));
  const names = namesIn(doc, known.map((s) => s.part), own, client);
  const count = tally();
  const price = priceOf(known);
  const fees = new Set([price?.monthly, price?.total, price?.hourly, price?.rate, price?.first?.amount, price?.then].filter((x): x is number => !!x));
  const trade = new Set<string>();
  for (const s of known) if (["cover", "letter", "heard", "outcomes"].includes(s.part)) tradeIn(`${s.title} ${s.body}`, trade);
  tradeIn(`${doc.title} ${names.companies.join(" ")}`, trade);
  const mine = [...own.people, ...names.own.people].map((p) => p.toLowerCase()).filter((p) => p.length > 2);
  const forThem = known.map((s) => {
    if (s.part !== "person") return false;
    const text = `${s.title}\n${s.body}`;
    const about = mine.some((m) => text.toLowerCase().includes(m)) || /\bI(?:'|’)?(?:m|ve|ll)?\b/.test(s.body);
    return FOR_THEM_TITLE.test(s.title) || (FOR_THEM.test(s.body) && !/\bI(?:'|’)m\b/.test(s.body)) || (own.people.length > 0 && !about && names.strange(s.title, { titled: true, history: false, legal: false }).length > 0);
  });
  const parts: TemplatePart[] = known.map((s, i) => {
    const a: Around = { names, part: s.part, trade, fees };
    const n = words(s.body).length;
    let from: From = forThem[i] ? "new" : FROM[s.part];
    let kept: Kept | null = null;
    if (from === "yours") {
      kept = clean(s.body, a, count);
      const share = kept.could ? kept.stayed / kept.could : 0;
      const strict = s.part === "other" ? 0.75 : s.part === "agreement" || s.part === "terms" || s.part === "about" ? 0 : s.part === "person" ? 0.3 : 0.5;
      // Mostly about the old client, or nobody can say whose it is: written new each time.
      if (share < strict || !kept.body.trim() || (kept.stayed < 5 && kept.gone.length) || (s.part === "other" && (!names.sure || n < 12))) (from = "new"), (kept = null);
    }
    return { title: titleOf(s, s.part, a, count), part: s.part, from, body: (kept?.body ?? "").slice(0, PART_MOST), length: n, gone: (kept?.gone ?? []).slice(0, 60) };
  });
  // The client's own amounts and dates in the parts not kept are gone with them: count those too.
  known.forEach((s, i) => parts[i].from !== "yours" && blanked(s.body, { names, part: s.part }, count));

  // A second look at every word that stays. Whatever is still there comes out of it, line and all.
  const old = [...names.companies, ...names.contact, ...names.people].filter((x) => x.length >= 3);
  const still = (l: string) => old.filter((x) => (/\s/.test(x) ? l.toLowerCase().includes(x.toLowerCase()) : new RegExp(`(?<![\\p{L}\\d])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "u").test(l))).concat(names.contacts.filter((c) => l.includes(c)));
  for (const p of parts) {
    if (still(p.title).length) p.title = CALLED[p.part];
    if (p.from !== "yours") continue;
    p.body = p.body.split("\n").filter((l) => !still(l).length).join("\n");
  }
  const kept = parts.filter((p) => p.from === "yours").map((p) => `${p.title}\n${p.body}`).join("\n");
  const left = [...new Set([...parts.map((p) => p.title), ...kept.split("\n")].flatMap(still))];
  const role = `${doc.title}\n${doc.sections.map((s) => s.title).join("\n")}\n${known[0]?.body ?? ""}`.match(/\b((?:fractional|interim|outsourced|virtual)\s+(?:v?C[A-Z]{1,3}O|(?:chief\s+\w+(?:\s+\w+)?\s+officer)|(?:head|vp|director)\s+of\s+\w+|(?:\w+\s+)?(?:director|controller|leader)))\b/i)?.[1];
  const text = known.map((s) => s.body).join("\n");
  return {
    name: role ? role.replace(/^\w/, (c) => c.toUpperCase()) : "My proposal",
    sells: sellsOf(price, `${doc.title} ${doc.file ?? ""} ${known.map((s) => s.title).join(" ")}`, text),
    parts,
    stories: storiesOf(known.map((s, i) => ({ ...s, forThem: forThem[i] }))),
    taken: { companies: names.companies, people: [...names.contact, ...names.people], contacts: count.contacts.size, prices: count.prices.size, dates: count.dates.size, notes: count.notes + (doc.internal?.length ?? 0) },
    price,
    look: doc.look,
    left,
    still: [...new Set(namesStaying(parts.filter((p) => p.from === "yours"), names).map((h) => h.text.replace(/['’‘ʼ]s$/, "")))].slice(0, 20),
    sure: names.sure,
    client: names.client,
    ask: names.sure || client === "" ? [] : names.maybe,
  };
}
