/**
 * What a member's uploaded proposal is read into, whatever it was made in: lines with their size and
 * weight, in the order a person reads them, then sections. Pure types and small helpers; the readers
 * are pdf.ts, office.ts and plain.ts. Nothing here is kept: the caller saves the template it makes.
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
}
export interface DocLook {
  /** Fill colors by the area they cover, largest first (white and near-white left out). */
  fills: { hex: string; share: number }[];
  /** The families used, by how much text is set in each. */
  faces: { name: string; share: number }[];
}
export interface Doc {
  lines: DocLine[];
  pages: number;
  look: DocLook;
  /** The name the file gives itself, when it has one. */
  title: string;
}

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
