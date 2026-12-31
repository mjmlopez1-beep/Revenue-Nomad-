/**
 * Why the member, on a company's page (RN_LOOK5): their closest case study as one sentence and its two numbers. Only what the
 * member typed: a before and an after show when both are values (a day or a month is when it was measured, never a result).
 */
import type { ProofCase } from "../evidence/closest";

const flat = (x: unknown) => String(x ?? "").trim();
const DATE = /\b(?:19|20)\d{2}\b(?!\s*%)|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\bQ[1-4]\b/i;
/** A value a result can be: it has a number and is no date. "$2,010,000" and "2010 leads" are numbers with something beside them. */
export const isValue = (x: string | null | undefined): boolean => {
  const v = flat(x);
  return /\d/.test(v) && !(DATE.test(v) && !/[$€£%]|\b(?:19|20)\d{2}\s+[a-z]{4,}/i.test(v));
};
const SCALE: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };
/** "18%" is 18, "$1.2M" is 1,200,000. Null when it is no single number. */
export function numberOf(x: string): number | null {
  const m = /^[^\d-]*(-?\d[\d,]*(?:\.\d+)?)\s*([kmb])?(?![a-z])/i.exec(flat(x));
  if (!m || /\d\s*(?:-|–|to)\s*\$?\d/.test(x)) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) ? n * (m[2] ? SCALE[m[2].toLowerCase()] : 1) : null;
}

export interface ProofSay {
  /** "You raised Dunmere Freight's win rate." */
  head: string;
  /** The numbers, when the case has both: "18%", "31%", "Win rate". */
  result: { k: string; before: string; after: string } | null;
}
/** A client as the member wrote it, inside a sentence: "a SaaS company", "Dunmere Freight". */
const inside = (client: string) => ((w) => (/^(?:An?|The)\s/.test(w) ? w.charAt(0).toLowerCase() + w.slice(1) : w))(flat(client).replace(/[.,;]+$/, ""));

export function proofSay(c: Pick<ProofCase, "client" | "outcome">): ProofSay {
  const who = inside(c.client);
  const o = c.outcome;
  const unit = (v: string) => (o?.unit && v && !v.endsWith(o.unit) ? `${v}${/^[%x]$/.test(o.unit) ? "" : " "}${o.unit}` : v);
  const k = flat(o?.k);
  const [before, after] = [unit(flat(o?.before)), unit(flat(o?.after))];
  if (!o || !k || !isValue(before) || !isValue(after)) return { head: who ? `You did this work for ${who}.` : "You did this work before.", result: null };
  const [a, b] = [numberOf(before), numberOf(after)];
  const metric = /^[A-Z]{2,}/.test(k) ? k : k.charAt(0).toLowerCase() + k.slice(1);
  const verb = a === null || b === null || a === b ? "changed" : b > a ? "raised" : "cut";
  const whole = who ? `You ${verb} ${who}${who.endsWith("s") ? "’" : "’s"} ${metric}.` : `You ${verb} ${metric}.`;
  return { head: whole.length <= 80 || !who ? whole : `You did this work for ${who}.`, result: { k: k.charAt(0).toUpperCase() + k.slice(1), before, after } };
}
/** The same in one sentence, with its numbers: "You raised Dunmere Freight's win rate from 18% to 31% in 6 months." */
export function proofLine(c: Pick<ProofCase, "client" | "outcome" | "took">): string {
  const { head, result } = proofSay(c);
  if (!result || !head.startsWith("You ") || /^You did this work/.test(head)) return head;
  const took = flat(c.took).replace(/^in\s+/i, "").replace(/\.$/, "");
  return `${head.replace(/\.$/, "")} from ${result.before} to ${result.after}${took ? ` in ${took}` : ""}.`;
}
/** What the client and the company share, in one line: "Same size as Harborline Data". */
export function sameSay(same: readonly string[], name: string | null): string | null {
  const who = name ?? "this company";
  const x = same.find((s) => /^(?:Same|Similar) (?:size|industry|revenue)$/.test(s)) ?? same[0];
  if (!x) return null;
  if (/^Same (?:size|industry|revenue|problem)$/.test(x)) return `${x} as ${who}`;
  if (/^Similar (?:size|revenue)$/.test(x)) return `${x} to ${who}`;
  return x === "A related industry" ? `A related industry to ${who}` : /^[A-Z][a-z]+-led$/.test(x) ? `Both are ${x.toLowerCase()}` : x;
}
