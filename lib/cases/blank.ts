/**
 * A blank left to fill on a case study ("[add your own part]"), and the part of the page it sits in, so the member is taken
 * straight to it. While there is one the case is not ready: no link, PDF, proposal, draft or public page has it (../evidence/quality.ts
 * caseReady). A link already sent stays open (../caseShare/store.ts liveCase). Only what a page prints is asked, so a case is never held up by a
 * line nobody sees, and only a blank Merlin asks for: a quote may have the member's own words in brackets. Pure.
 */
import { askedIn } from "../evidence/types";
import type { CaseStudy } from "./types";

export type BlankPart = "client" | "does" | "role" | "head" | "sit" | "built" | "now" | "quote" | "chart" | "owned" | "steps" | "quote2" | "still" | "result" | `num${number}`;
export interface Blank {
  part: BlankPart;
  /** As written. */
  text: string;
}
type Quote = { text?: string; by?: string; title?: string };
type Num = { k?: string; before?: string; after?: string; change?: string };
interface HasWords {
  title?: string | null;
  role?: string | null;
  clientLabel?: string | null;
  clientName?: string | null;
  answers?: { problem?: string; did?: string; numbers?: string };
  outcomes?: Num[];
  quote?: Quote | null;
  page?: CaseStudy | { wrong?: string[]; did?: string[] };
}
export function blankOf(c: HasWords): Blank | null {
  const p = (c.page ?? {}) as CaseStudy;
  const quote = (q: Quote | null | undefined) => [q?.text, q?.by, q?.title];
  const nums = (p.nums ?? c.outcomes ?? []) as Num[];
  const parts: [BlankPart, (string | null | undefined)[]][] = [
    ["head", [p.head, c.page ? "" : c.title]],
    ["role", [c.role]],
    ["does", [p.does]],
    ...nums.map((n, i): [BlankPart, (string | undefined)[]] => [`num${i}`, [n.k, n.before, n.after, n.change]]),
    ["result", [nums.length || p.now ? "" : c.answers?.numbers]],
    ["now", [p.now]],
    ["sit", p.wrong?.length ? p.wrong : [c.answers?.problem]],
    ["built", p.did?.length ? p.did : [c.answers?.did]],
    ["quote", quote(c.quote)],
    ["chart", [p.chart?.label, ...(p.chart?.keys ?? []), ...(p.chart?.points ?? []).flatMap((x) => [x.l, x.t])]],
    ["owned", (p.owned ?? []).flatMap((x) => [x.name, x.detail])],
    ["steps", (p.steps ?? []).map((x) => x.what)],
    ["quote2", quote(p.quote2)],
    ["still", p.still ?? []],
    ["client", [c.clientLabel]],
  ];
  for (const [part, words] of parts) {
    const [text] = askedIn(...words);
    if (text) return { part, text };
  }
  return null;
}
