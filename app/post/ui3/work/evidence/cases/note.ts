/** The follow-up a member sends a buyer who has the case study: plain rules, their own facts, and nothing about having seen them open it. Pure. */
import { lowerStart } from "@/lib/cases/words";
import type { PaperDoc } from "@/lib/cases/paper";

const first = (n: string) => n.trim().split(/\s+/)[0] ?? "";
/** The case in one sentence, from its own first number or its headline. */
export function caseLine(d: PaperDoc): string {
  const n = d.nums.find((x) => x.before && x.after);
  const at = d.named ? d.client : lowerStart(d.client);
  return n ? `At ${at}, ${lowerStart(n.k)} went from ${n.before} to ${n.after} while I worked there.` : `${d.head.replace(/[.]$/, "")}.`;
}
export function followUp(o: { to: string; company?: string | null; me: string; line?: string; url?: string }): { subject: string; body: string } {
  const them = o.company ? o.company : "your team";
  return {
    subject: o.company ? `Next step for ${o.company}` : "A next step",
    body: [
      `Hi ${first(o.to)},`,
      o.line && o.url ? `Here is the case study again. ${o.line}\n${o.url}` : `I wanted to follow up on the case study I sent you.`,
      `Would 20 minutes next week work to talk through what this could look like at ${them}?`,
      first(o.me),
    ].join("\n\n"),
  };
}
