/**
 * How a client the member hides reads on a case study. Pure, with no outside package, so lib/table.ts (through ./printed) can use
 * it without loading the drafting code.
 */
import { labelNames } from "./scrub";
import { EVIDENCE_LIMITS } from "./types";

const VOWEL = /^[aeiou]/i;
/** An industry as it reads mid-sentence: "health care", "SaaS", "EdTech", "deep tech / AI". */
export function industryWords(ind: string): string {
  return String(ind ?? "")
    .trim()
    .split(/\s+/)
    .map((w) => (/[A-Z].*[A-Z]|^[A-Z]{2,}|\d/.test(w) ? w : w.toLowerCase()))
    .join(" ");
}
/** "$20M–$50M" -> "$20M to $50M", "Under $1M" -> "under $1M", "$50M+" -> "over $50M". */
export function revenueWords(rev: string): string {
  const v = String(rev ?? "").trim();
  if (!v) return "";
  if (/^pre-revenue$/i.test(v)) return "pre-revenue";
  if (/^under /i.test(v)) return `under ${v.slice(6)}`;
  if (/\+$/.test(v)) return `over ${v.slice(0, -1)}`;
  return v.replace(/\s*[–-]\s*/, " to ");
}
/** "201–500" -> "201 to 500 people", "1,001+" -> "over 1,000 people". */
export function sizeWords(size: string): string {
  const v = String(size ?? "").trim();
  if (!v) return "";
  if (v === "1,001+") return "over 1,000 people";
  if (/\+$/.test(v)) return `over ${v.slice(0, -1)} people`;
  return `${v.replace(/\s*[–-]\s*/, " to ")} people`;
}
/**
 * How a hidden client reads: "A health care company, $20M to $50M". From the industry and the
 * revenue band (or the size when there is no revenue). Never a name.
 */
export function clientLabelOf(f: { industry?: string; revenue?: string; size?: string }): string {
  const ind = industryWords(f.industry ?? "");
  const long = ind.split(" ").length > 3 || /&|,/.test(ind);
  const head = !ind ? "A client company" : long ? `A company in ${ind}` : `${VOWEL.test(ind) ? "An" : "A"} ${ind} company`;
  const tail = revenueWords(f.revenue ?? "") || sizeWords(f.size ?? "");
  return (tail ? `${head}, ${tail}` : head).slice(0, EVIDENCE_LIMITS.label);
}
/** How a hidden client reads to anyone: the member's words, or Merlin's from the facts when theirs say who it is. */
export const labelOut = (c: { clientLabel: string; industry?: string; revenue?: string; size?: string } & Parameters<typeof labelNames>[1]): string => (labelNames(c.clientLabel, c) ? clientLabelOf(c) : c.clientLabel);
