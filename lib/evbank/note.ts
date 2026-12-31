/**
 * The note a member sends with a case study (RN_EVBANK). Pure: plain rules, no model. Every line is a fact on file (what the company is
 * hiring for) or the case study's own words and numbers. The client is named only when the case study names it. The member can change every
 * word before it goes, and Merlin sends nothing. Where the link goes, LINK stands until the member taps: no link is made before that.
 */
import type { PaperDoc } from "../cases/paper";
import { lowerStart, upperStart } from "../cases/words";
import { titleInLine } from "../roleWork";
import type { Need } from "./match";
import { firstOf } from "./words";

export const LINK = "{link}";
export interface NoteIn {
  /** Who it is to, or null: nobody is on the deal yet. */
  to: string | null;
  company: string;
  need: Need | null;
  doc: Pick<PaperDoc, "nums" | "named" | "client" | "head">;
  role: string;
  end: string;
  me: string;
  /** Free: the page goes along as a PDF, because a link of its own is on Pro. */
  pdf?: boolean;
}
const an = (w: string) => (/^[aeiou]/i.test(w) && !/^(one|uni|use|eu)/i.test(w) ? "an" : "a");
const NUMS = ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
export function needLine(company: string, n: Need): string {
  if (n.n > 1) return `I saw ${company} is hiring for ${NUMS[n.n] ?? n.n} ${n.fn} roles.`;
  return n.title ? `I saw ${company} is hiring ${an(n.title)} ${titleInLine(n.title)}.` : `I saw ${company} is hiring in ${n.fn}.`;
}
/** "I was the fractional CRO at Dunmere Freight last year." Null when the case study has no role on it. */
export function workLine(x: Pick<NoteIn, "role" | "end" | "doc">, nowMs: number): string | null {
  const role = x.role.replace(/\s+/g, " ").trim();
  if (!role) return null;
  const at = x.doc.named ? x.doc.client : lowerStart(x.doc.client);
  // One client's label is "A freight company"; without one there is nothing to say of where.
  const where = /^the client$|^a client/i.test(at) ? "for a client" : `at ${at}`;
  const t = titleInLine(role);
  const now = new Date(nowMs).getUTCFullYear();
  if (/^ongoing$/i.test(x.end)) return `I’m the ${t} ${where} now.`;
  const y = Number(x.end.slice(0, 4));
  const when = !y || y > now ? "" : y === now ? " this year" : y === now - 1 ? " last year" : ` in ${y}`;
  return `I was the ${t} ${where}${when}.`;
}
/** The result in one sentence, from the case study's first before and after, else its own headline. */
export function resultLine(doc: NoteIn["doc"]): string {
  const n = doc.nums.find((x) => x.before && x.after);
  return n ? `Their ${lowerStart(n.k)} went from ${n.before} to ${n.after}.` : `${upperStart(doc.head.replace(/[.]$/, ""))}.`;
}
export function shareNote(x: NoteIn, nowMs = Date.now()): { subject: string; body: string } {
  const said = [x.need ? needLine(x.company, x.need) : null, workLine(x, nowMs), resultLine(x.doc)].filter(Boolean).join(" ");
  return {
    subject: x.need?.title ? `${x.need.title} at ${x.company}` : x.doc.named ? `${x.doc.client} and ${x.company}` : `An idea for ${x.company}`,
    body: [x.to ? `Hi ${firstOf(x.to)},` : "Hi,", said, x.pdf ? "The case study is attached." : `See how we did it: ${LINK}`, "Do you have 20 minutes this week?", firstOf(x.me)].join("\n\n"),
  };
}
