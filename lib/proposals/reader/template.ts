/**
 * A proposal the member already sent, turned into their template: the parts that are their own words
 * are kept word for word with the old client taken out; the parts about the old client are kept as a
 * heading only and written new each time; their stories go to the Evidence Bank and the best match
 * comes back. Pure, so the same file always gives the same template.
 */
import { words, type DocLook } from "./doc";
import { MONEY, partOf, type Part } from "./kinds";
import { EMAIL, namesIn, PHONE, STREET, timesIn, type ClientNames, type OwnNames } from "./names";
import type { Section } from "./sections";

/** Where a part's words come from in the next proposal. */
export type From = "yours" | "new" | "match" | "sign";
const FROM: Record<Part, From> = { cover: "new", letter: "new", heard: "new", outcomes: "new", next: "new", price: "new", proof: "match", sign: "sign", plan: "yours", how: "yours", scope: "yours", out: "yours", needs: "yours", risks: "yours", person: "yours", about: "yours", terms: "yours", agreement: "yours", other: "yours" };

export interface TemplatePart {
  title: string;
  part: Part;
  from: From;
  /** Theirs, with blanks where the client was. Empty for a part written new each time. */
  body: string;
  /** How long theirs was, so the new one is no longer. */
  length: number;
}
export interface Story {
  title: string;
  body: string;
}
export interface Taken {
  companies: string[];
  people: string[];
  contacts: number;
  prices: number;
  dates: number;
}
export interface TemplateRead {
  name: string;
  parts: TemplatePart[];
  stories: Story[];
  taken: Taken;
  price: { monthly?: number; total?: number; hourly?: number; months?: number } | null;
  look: DocLook;
  /** Anything of the old client still in the member's words after the blanks. Always empty when saved. */
  left: string[];
  /** No client found: the names said most, for the member to pick from. Empty when one was found. */
  ask: string[];
}

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec";
const DATE = new RegExp(`\\b(?:(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTHS})(?:,?\\s+\\d{4})?|(?:${MONTHS})\\.?,?\\s+20\\d{2}|\\d{1,2}/\\d{1,2}/\\d{2,4}|20\\d{2}-\\d{2}-\\d{2}|(?:FY|fiscal year)\\s?'?\\d{2,4}(?:\\s?[-–/]\\s?\\d{2,4})?)\\b`, "gi");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** One text with the client's names, contacts, prices and dates turned into blanks. */
export function blank(text: string, n: ClientNames, count: { prices: Set<string>; dates: Set<string> }, own = false): string {
  let t = text;
  for (const c of n.contacts) t = t.replace(new RegExp(esc(c), "g"), "[contact]");
  t = t.replace(EMAIL, (m) => (n.contacts.includes(m) ? "[contact]" : m));
  const swap = (names: string[], to: string) => {
    // One word is matched as it is written, or in capitals: "LARK" is a company, "lark" is a bird.
    for (const nm of names) t = t.replace(new RegExp(`(?<![\\p{L}\\d\\[])${/\s/.test(nm) ? esc(nm) : `(?:${esc(nm)}|${esc(nm.toUpperCase())})`}(?:['’]s)?(?![\\p{L}\\d\\]])`, /\s/.test(nm) ? "giu" : "gu"), (m) => `${to}${/['’]s$/i.test(m) ? "'s" : ""}`);
  };
  swap(n.companies, "[client]");
  swap(n.people, "[client contact]");
  if (!own) {
    t = t.replace(MONEY, (m) => (count.prices.add(m.replace(/\s+/g, "")), "[amount]"));
    t = t.replace(DATE, (m) => (count.dates.add(m.toLowerCase().replace(/\s+/g, " ")), "[date]"));
  }
  return t.replace(/(\[client contact\])(?:\s+\1)+/g, "$1").replace(/(\[client\])(?:\s+\1)+/g, "$1");
}

/** Case studies and quotes, one each, out of the parts that prove the work. */
function storiesOf(parts: { title: string; part: Part; body: string }[]): Story[] {
  const out: Story[] = [];
  for (const p of parts.filter((x) => x.part === "proof")) {
    const bits = p.body.split(/^## /m);
    const lead = bits.shift() ?? "";
    if (bits.length) for (const b of bits) {
      const [head, ...rest] = b.split("\n");
      if (words(rest.join(" ")).length >= 12) out.push({ title: head.slice(0, 120), body: rest.join("\n").slice(0, 2000) });
    }
    const quotes = [...lead.matchAll(/[“"]([^”"]{30,600})[”"]\s*(?:[-–—~|\n]\s*)?([^\n]{0,90})/g)];
    for (const q of quotes) out.push({ title: q[2].trim().slice(0, 120) || "Client quote", body: `“${q[1].trim()}”` });
    if (!bits.length && !quotes.length && words(lead).length >= 25) out.push({ title: p.title || "Story", body: lead.slice(0, 2000) });
  }
  return out.slice(0, 12);
}

const num = (s: string) => {
  const v = parseFloat(s.replace(/[^\d.]/g, ""));
  return /mm|million|m\b/i.test(s) ? v * 1e6 : /k\b/i.test(s) ? v * 1e3 : v;
};
const SPELLED: Record<string, number> = { two: 2, three: 3, four: 4, six: 6, nine: 9, twelve: 12, eighteen: 18 };
/** What they charged, read from the part that prices the work. */
function priceOf(parts: { part: Part; body: string }[]): TemplateRead["price"] {
  const text = parts.filter((p) => p.part === "price").map((p) => p.body).join("\n") || "";
  const near = (re: RegExp) => [...text.matchAll(re)].map((m) => num(m[1])).filter((v) => v > 0);
  const M = "((?:US)?[$€£]\\s?\\d[\\d,]*(?:\\.\\d+)?\\s?(?:k|m)?)";
  const monthly = near(new RegExp(`${M}\\s*(?:USD\\s*)?(?:per|a|/|\\||each)?\\s*(?:mo\\b|month|monthly)`, "gi"));
  const before = near(new RegExp(`\\b(?:monthly|per month|retainer)\\b[^$€£\\n]{0,50}${M}`, "gi"));
  const hourly = near(new RegExp(`${M}\\s*(?:per|an|/|\\|)?\\s*(?:hr|hour)`, "gi"));
  const every = near(new RegExp(M, "gi"));
  const all = parts.map((p) => p.body).join("\n");
  const term = all.match(/\b(\d{1,2}|two|three|four|six|nine|twelve|eighteen)[\s-]*(?:\(\d+\)\s*)?-?months?\b/i)?.[1]?.toLowerCase();
  const months = term ? (SPELLED[term] ?? parseInt(term, 10)) : undefined;
  const m = monthly[0] ?? before[0];
  if (!m && !hourly[0] && !every.length) return null;
  return { ...(m ? { monthly: m } : {}), ...(hourly[0] ? { hourly: hourly[0] } : {}), ...(!m && !hourly[0] && every.length ? { total: Math.max(...every) } : {}), ...(months && months <= 36 ? { months } : {}) };
}

export const PART_MOST = 20_000;

/** The member's file as their template. `own` is what Merlin knows of the member, so they are never taken for the client. */
export function templateOf(doc: { title: string; sections: Section[]; look: DocLook }, own: OwnNames = { people: [], firms: [] }): TemplateRead {
  const known = doc.sections.map((s, i) => {
    const part = i === 0 && !s.title ? ("cover" as Part) : partOf(s.title, s.body).part;
    return { title: s.title, part, body: s.body };
  });
  const names = namesIn(doc.sections, doc.title, own);
  const count = { prices: new Set<string>(), dates: new Set<string>() };
  const everyName = [...names.companies, ...names.people];
  const parts: TemplatePart[] = known.map((s) => {
    const n = words(s.body).length;
    let from = FROM[s.part];
    // A part Merlin can't name that keeps saying the client's name is about them.
    const said = names.companies.reduce((k, c) => k + timesIn(s.body, c), 0);
    if (s.part === "other" && (said >= 3 || (n < 120 && said >= 1))) from = "new";
    const body = blank(s.body, names, count);
    return { title: blank(s.title, names, count).replace(/\s+(?:for|to|at|with)\s+(?:the\s+)?\[client\]$/i, "").trim() || (s.part === "cover" ? "Cover" : "Section"), part: s.part, from, body: from === "yours" ? body.slice(0, PART_MOST) : "", length: n };
  });
  const kept = parts.filter((p) => p.from === "yours").map((p) => `${p.title}\n${p.body}`).join("\n");
  const titles = parts.map((p) => p.title).join("\n");
  const still = `${kept}\n${titles}`;
  const left = [...new Set([...everyName.filter((x) => x.length >= 3 && (/\s/.test(x) ? timesIn(still, x) > 0 : new RegExp(`(?<!\\p{L})${esc(x)}(?!\\p{L})`, "u").test(still))), ...names.contacts.filter((c) => kept.includes(c)), ...(kept.match(MONEY) ?? [])])];
  // The client's own amounts and dates in the parts not kept are gone with them: count those too.
  for (const s of known.filter((_, i) => parts[i].from === "new")) blank(s.body, names, count);
  const role = `${doc.title}\n${doc.sections.map((s) => s.title).join("\n")}`.match(/\b((?:fractional|interim|outsourced|virtual)\s+(?:v?C[A-Z]{1,3}O|(?:chief\s+\w+(?:\s+\w+)?\s+officer)|(?:head|vp|director)\s+of\s+\w+|(?:\w+\s+)?(?:director|controller|leader)))\b/i)?.[1];
  void PHONE;
  void STREET;
  return {
    name: role ? role.replace(/^\w/, (c) => c.toUpperCase()) : "My proposal",
    parts,
    stories: storiesOf(known),
    taken: { companies: names.companies, people: names.people, contacts: names.contacts.length, prices: count.prices.size, dates: count.dates.size },
    price: priceOf(known),
    look: doc.look,
    left,
    ask: names.companies.length ? [] : names.maybe,
  };
}
