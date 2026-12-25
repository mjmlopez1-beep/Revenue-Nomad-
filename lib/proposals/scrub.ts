/**
 * A template made from a proposal the member sent to another client (an upload, My templates, or one
 * Merlin learned) must never carry that client into a new proposal. Merlin's rules find the old
 * client's company, its people, the author, emails, phone numbers, prices and dates, and put a
 * labelled blank in each place ({{client.companyName}}, {{client.signerName}}, {{provider.name}},
 * {{pricing.monthlyFee}}, "Amount 2 (from your template)", ...), so the new deal's facts fill them or
 * the member does. The names found are kept with the template (MyTemplate.source) for the fill-time
 * guard (oldClientIn): a draft that still names the old client is refused. Pure.
 */
import { namedIn } from "./sendCheck";
import type { MyTemplate } from "./types";

const TITLES = /^(?:CEO|CFO|COO|CTO|CRO|CMO|CPO|CIO|CHRO|Chief [A-Z][a-z]+(?: [A-Z][a-z]+)? Officer|(?:Co-?)?Founder(?: and CEO| & CEO)?|President|Managing (?:Director|Partner)|General Manager|Owner|Partner|Principal|Director(?: of [A-Z][A-Za-z ]+)?|Head of [A-Z][A-Za-z ]+|(?:Senior |Executive )?V(?:ice )?P(?:resident)?(?: of)? [A-Z][A-Za-z ]+|VP [A-Z][A-Za-z ]+|Fractional [A-Z][A-Za-z ]+)$/;
const PERSON = /^[A-Z][a-z'’-]+(?: [A-Z]\.)?(?: [A-Z][a-z'’-]+){1,2}$/;
/** Words that are never a client's short name on their own. */
const COMMON = new Set(["the", "and", "group", "inc", "llc", "ltd", "company", "co", "corp", "holdings", "partners", "capital", "analytics", "health", "dental", "labs", "systems", "solutions", "services", "global", "international", "consulting", "software", "technologies", "tech", "data", "digital", "media", "north", "south", "east", "west", "first", "new", "united", "american", "proposal", "fractional", "leadership", "revenue", "sales", "marketing", "finance", "operations", "revops", "pipeline", "growth", "rebuild", "strategy", "plan", "engagement", "advisory", "interim", "program", "project", "assessment", "executive", "gtm", "go-to-market", "cfo", "cro", "cmo", "coo", "cto", "vp", "senior", "operator", "retainer", "scope", "work", "statement", "my", "our", "your"]);
const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec";
const DATE_RE = new RegExp(`\\b(?:(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTHS})(?:,?\\s+\\d{4})?|\\d{1,2}/\\d{1,2}/\\d{2,4}|\\d{4}-\\d{2}-\\d{2})\\b`, "g");
const MONEY_RE = /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:MM|[kKmM])\b)?(?:\s*(?:a|per|\/)\s*(?:month|mo)\b|\s+monthly\b)?/g;
const EMAIL_RE = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}/g;
const PHONE_RE = /(?<![\d$.,])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)/g;

const clean = (s: string) => s.replace(/\s+/g, " ").replace(/[.,;:·|]+$/, "").trim();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

export interface FoundNames {
  /** The old client's company, in full and by its short name. */
  companies: string[];
  /** The old client's people. */
  people: string[];
  /** Who wrote it (the member, or their firm's person): {{provider.name}}. */
  authors: string[];
}

/** The old client and the author named in a proposal's text, by Merlin's rules. Pure. */
export function findNames(text: string): FoundNames {
  const companies = new Set<string>();
  const people = new Set<string>();
  const authors = new Set<string>();
  const take = (parts: string[], into: Set<string>, co = true) => {
    for (const raw of parts) {
      const x = clean(raw);
      if (!x || TITLES.test(x) || /^[\d$]/.test(x) || DATE_RE.test(x) || x.length > 80) continue;
      DATE_RE.lastIndex = 0;
      if (PERSON.test(x) && into !== companies) into.add(x);
      else if (co && /[A-Z]/.test(x)) companies.add(x);
    }
  };
  for (const m of text.matchAll(/\bprepared for:?\s+([^\n·|]+)/gi)) {
    const parts = m[1].split(/\s*,\s*|\s+at\s+/);
    take(parts.slice(0, 1), people, false);
    take(parts.slice(1), companies);
    if (!PERSON.test(clean(parts[0])) && !TITLES.test(clean(parts[0]))) take(parts.slice(0, 1), companies);
  }
  for (const m of text.matchAll(/\b(?:prepared|written|presented|submitted) by:?\s+([^\n·|,]+)/gi)) {
    const x = clean(m[1]);
    if (PERSON.test(x)) authors.add(x);
  }
  for (const m of text.matchAll(/\b(?:client|company|customer|prepared for|for)\s*:\s*([^\n·|,]+)/gi)) take([m[1]], companies);
  for (const m of text.matchAll(/\bDear\s+([A-Z][a-z'’-]+(?: [A-Z][a-z'’-]+)?)/g)) people.add(clean(m[1]));
  for (const m of text.matchAll(/\bbetween\s+([A-Z][^\n,("]{2,60}?)\s*(?:\(|,|\s+and\s)/g)) take([m[1]], companies);
  for (const m of text.matchAll(/\bSigned for\s+([A-Z][^\n,]{2,60}?)\s+by\s+([A-Z][a-z'’-]+(?: [A-Z][a-z'’-]+){1,2})/g)) take([m[1]], companies), people.add(clean(m[2]));
  // A name beside a title ("Priya Raman, CEO").
  for (const m of text.matchAll(/\b([A-Z][a-z'’-]+(?: [A-Z][a-z'’-]+){1,2}),\s+((?:Co-?)?Founder|CEO|CFO|COO|CTO|CRO|CMO|President|VP [A-Z][a-z]+|Head of [A-Z][a-z]+|Managing Director|Owner)\b/g)) {
    const x = clean(m[1]);
    if (!authors.has(x)) people.add(x);
  }
  // The title named for the client ("Northwind SOW", "Proposal for Brightwell"), when the name comes again in the text.
  const head = text.split("\n").find((l) => l.trim())?.trim() ?? "";
  const titled = head.match(/^(.{2,60}?)\s+(?:SOW|Statement of Work|Proposal|Agreement|MSA)\b/i)?.[1] ?? head.match(/\b(?:proposal|agreement|SOW|plan) for\s+(.{2,60})$/i)?.[1] ?? "";
  const tw = clean(titled).split(/\s+/).filter(Boolean);
  if (tw.length && tw.length <= 3 && /^[A-Z]/.test(tw[0]) && tw.some((w) => !COMMON.has(w.toLowerCase())) && namedIn(text.slice(head.length), tw.join(" "))) companies.add(tw.join(" "));
  for (const a of authors) people.delete(a);
  // The short name a document uses ("Brightwell" for "Brightwell Analytics"), when it is a real word of its own.
  for (const c of [...companies]) {
    const first = c.split(/\s+/)[0].replace(/[^A-Za-z'’&-]/g, "");
    if (first.length >= 4 && !COMMON.has(first.toLowerCase()) && first !== c && namedIn(text.replace(new RegExp(esc(c), "gi"), ""), first)) companies.add(first);
  }
  // A person's first name alone, as the document uses it.
  for (const pn of [...people]) {
    const first = pn.split(/\s+/)[0];
    if (first.length >= 3 && namedIn(text.replace(new RegExp(esc(pn), "gi"), ""), first)) people.add(first);
  }
  const byLen = (s: Set<string>) => [...s].filter(Boolean).sort((a, b) => b.length - a.length).slice(0, 12);
  return { companies: byLen(companies), people: byLen(people), authors: byLen(authors) };
}

/** Every name the old client is known by in a template (for the guard). */
export const allNames = (n: FoundNames): string[] => [...new Set([...n.companies, ...n.people])];

/**
 * One text with the old client taken out: names, emails and phones as blanks, each price and date as a
 * labelled blank (the same amount the same blank). `seen` carries the numbering across a template's
 * sections; `cover` is the first section (its date is the proposal's date). Pure.
 */
export function scrubText(text: string, n: FoundNames, seen: { amounts: Map<string, string>; dates: Map<string, string>; cover?: boolean; price?: boolean; ownProof?: boolean } = { amounts: new Map(), dates: new Map() }): string {
  // Emails and phones first, whole (a name inside an address is the address's).
  let t = text.replace(EMAIL_RE, "{{client.signerEmail}}").replace(PHONE_RE, "{{client.phone}}");
  const swap = (names: string[], key: string) => {
    for (const nm of names) t = t.replace(new RegExp(`(^|[^A-Za-z0-9{.])${esc(nm)}(?:'s|’s)?(?=$|[^A-Za-z0-9}])`, "gi"), (m, pre: string) => `${pre}{{${key}}}${/'s$|’s$/i.test(m) ? "'s" : ""}`);
  };
  swap(n.companies, "client.companyName");
  swap(n.people, "client.signerName");
  swap(n.authors, "provider.name");
  // The member's own case studies and profile keep their numbers (other clients' results, never this one's terms).
  if (!seen.ownProof) t = t.replace(MONEY_RE, (m) => {
    const monthly = /(month|mo|monthly)\b/i.test(m);
    const v = m.replace(/\s*(?:a|per|\/)\s*(?:month|mo)\b|\s+monthly\b/i, "").replace(/\s+/g, "");
    // The monthly fee: the first monthly amount in the section that prices the work (never the client's own spend elsewhere).
    if (monthly && seen.price && ![...seen.amounts.values()].includes("pricing.monthlyFee") && !seen.amounts.has(v)) seen.amounts.set(v, "pricing.monthlyFee");
    if (!seen.amounts.has(v)) seen.amounts.set(v, `template.amount${[...seen.amounts.values()].filter((x) => x.startsWith("template.")).length + 1}`);
    return `{{${seen.amounts.get(v)}}}${monthly ? " a month" : ""}`;
  });
  t = t.replace(DATE_RE, (m) => {
    const v = m.toLowerCase().replace(/\s+/g, " ");
    if (!seen.dates.has(v)) seen.dates.set(v, seen.cover && !seen.dates.size ? "proposal.date" : `template.date${[...seen.dates.values()].filter((x) => x.startsWith("template.")).length + 1}`);
    return `{{${seen.dates.get(v)}}}`;
  });
  return t;
}

/** A template's title with the old client out: "Proposal for Brightwell" reads "Proposal", never "Proposal for {{...}}". Pure. */
export const titleWithout = (title: string, n: FoundNames): string =>
  scrubText(title, n)
    .replace(/\s+for\s+\{\{client\.companyName\}\}\s*$/i, "")
    .replace(/\{\{[^}]+\}\}/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s:,·-]+|[\s:,·-]+$/g, "")
    .trim() || "My template";

/** A template's title and sections with the old client taken out, and the names found. Pure. */
export function scrubTemplate<S extends { title: string; body: string }>(title: string, sections: S[], extra: string[] = []): { title: string; sections: S[]; names: string[] } {
  const all = [title, ...sections.map((x) => `${x.title}\n${x.body}`)].join("\n\n");
  const n = findNames(all);
  for (const e0 of extra) {
    const e = e0.trim();
    if (e.length < 3 || n.companies.includes(e) || n.people.includes(e) || n.authors.includes(e)) continue;
    // A person's name, or a first name the document uses alone, is a person; anything else the company.
    (PERSON.test(e) || n.people.some((p) => p.split(/\s+/)[0] === e) ? n.people : n.companies).push(e);
  }
  n.companies.sort((a, b) => b.length - a.length);
  n.people.sort((a, b) => b.length - a.length);
  const seen = { amounts: new Map<string, string>(), dates: new Map<string, string>() };
  const nameOnly = (s: string) => scrubText(s, n);
  const out = sections.map((x, i) => ({ ...x, title: nameOnly(x.title), body: scrubText(x.body, n, Object.assign(seen, { cover: i === 0, ...sectionKind(x.title) })) }));
  return { title: titleWithout(title, n), sections: out, names: allNames(n) };
}

/** The names a template's old client goes by: kept with it, else read from its text (a template saved before this). */
export const sourceNamesOf = (t: Pick<MyTemplate, "title" | "blocks" | "source">): string[] => t.source?.names ?? allNames(findNames([t.title, ...t.blocks.map((b) => `${b.title}\n${b.body}`)].join("\n\n")));

/** What a section is, by its heading: the one that prices the work, or the member's own proof (other clients' results keep their numbers). Pure. */
export const sectionKind = (title: string) => ({ price: /invest|fee|pric|cost|payment|rate|budget/i.test(title), ownProof: /case stud|proof|results|testimonial|track record/i.test(title) });

/** The first old-client name a draft's text still has (a name the new client shares is not one), or null. */
export function oldClientIn(texts: string[], names: string[], newClient: string): string | null {
  const all = texts.join("\n");
  return names.find((nm) => nm.trim().length >= 3 && !namedIn(newClient, nm) && namedIn(all, nm)) ?? null;
}
