/**
 * What a member's uploaded proposal is read into, whatever it was made in: lines with their size and
 * weight, in the order a person reads them, then sections. Pure types and small helpers; the readers
 * are pdf.ts, word.ts, slides.ts and plain.ts. Nothing here is kept: the caller saves the template it makes.
 */

/** One line, as a person sees it. `size` is in points (12 is ordinary); a file with no sizes uses 11 for body text. */
export interface DocLine {
  text: string;
  page: number;
  size: number;
  bold: boolean;
  italic: boolean;
  /** Its own style name says it is a heading (Word, PowerPoint, Markdown), 1 the largest. */
  level?: number;
  /** A bullet or numbered item. */
  item?: boolean;
  /** Starts a new block: there is a clear gap above it, or it begins a column, a cell or a page. */
  first: boolean;
  /** The family it is set in, without the weight ("Inter"). */
  face?: string;
  /** The color it is set in, when that is not the color most of the file is in. */
  ink?: string;
  /** The bold words it opens with when the rest of it is not bold ("Scope." in "Scope. I will lead the team"). */
  lead?: string;
  /** Words in it were put in or taken out as a change that nobody has accepted yet (Word's tracked changes). */
  tracked?: true;
}
export interface DocLook {
  /** Fill colors by the area they cover, largest first (white and near-white left out). */
  fills: { hex: string; share: number }[];
  /** The families used, by how much text is set in each. */
  faces: { name: string; share: number }[];
}
export interface Doc {
  /** Everything a person reads, in order: tables (cells parted by " | "), signature blocks and text boxes included. */
  lines: DocLine[];
  pages: number;
  /** Whether a line's `page` is the page a person sees. A Word file says so only when it was saved with its page breaks; plain text never does. */
  pagesKnown: boolean;
  /** Made as slides: wide pages with few words on each. */
  slides?: boolean;
  /** What runs along the top and bottom of the pages (headers and footers), each once. Never part of a section. */
  edges: DocLine[];
  look: DocLook;
  /** The name the file gives itself, when it has one. */
  title: string;
}

/** The file opened and holds no words: a scan, or pictures of pages. The message is what the member reads. */
export class NoText extends Error {}
/** It needs a password. */
export class Locked extends Error {}
/** Merlin can't read it, and why, with a way on. */
export class NotRead extends Error {}

/** The most lines one file is read into: about 150 full pages. */
export const LINES_MOST = 9_000;

/** A name a file has by accident ("Untitled", "Microsoft Word - Document1"), not one its maker gave it. */
export const givenTitle = (s: string): string => {
  const t = tidy(s).replace(/^Microsoft (?:Word|PowerPoint) - /i, "").replace(/\.(?:docx?|pptx?|pdf|pages|key|indd)$/i, "");
  return /^(?:untitled.*|document\s*\d*|word document|presentation\s*\d*|powerpoint presentation|slide \d+|title|template|[\W\d_]*)$/i.test(t) ? "" : t.slice(0, 200);
};

export const words = (s: string): string[] => s.trim().split(/\s+/).filter(Boolean);
export const letters = (s: string): string => s.replace(/[^\p{L}]/gu, "");
export const isCaps = (s: string): boolean => {
  const l = letters(s);
  return l.length >= 3 && l === l.toUpperCase();
};
/** A bullet's mark, whichever character the maker used for it. */
export const BULLET = /^\s*(?:[•●▪◦‣■□○➢➤✓✔►▶❖·–—*-]|\uF0B7|\uF0A7|o(?=\s))\s+/;
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;
/** One line's text, tidied: no control or invisible characters, ligatures opened, one space between words. */
export const tidy = (s: string): string =>
  s
    .replace(CTRL, "")
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl")
    // A browser's export of some fonts writes the apostrophe and the closing quote as look-alike letters.
    .replace(/[\u02BC\u02C8]/g, "’")
    .replace(/\u02EE/g, "”")
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000\t ]+/g, " ")
    .trim();
/** Short names that stay in capitals when a heading in capitals is set as a sentence. */
const KEEP = /^(?:v?C[EFORMTPSI]O|CRO|CISO|vCISO|CHRO|CCO|CPA|KPIS?|ROI|SOW|HR|IT|USA?|UK|EU|B2B|B2C|GTM|AI|ICP|RFP|NDA|MSA|SLA|SAAS|P&L|SEO|PR|FAQS?|CRM|ERP|M&A|PE|VP|SVP|I|II|III|IV|V|VI|VII|VIII|IX|X)$/i;
const KEEP_AS: Record<string, string> = { KPIS: "KPIs", FAQS: "FAQs", SAAS: "SaaS", VCISO: "vCISO" };
/** "SCOPE OF SERVICES" as "Scope of services". A heading not in capitals is left as it was written. */
export function calm(s: string): string {
  if (!isCaps(s)) return s;
  let first = true;
  return s.replace(/[\p{L}\d&'’.]+/gu, (w) => {
    const up = w.toUpperCase();
    const out = KEEP.test(w) && (w.length > 1 || up === "I") ? KEEP_AS[up] ?? up : first ? up.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase();
    first = false;
    return out;
  });
}
