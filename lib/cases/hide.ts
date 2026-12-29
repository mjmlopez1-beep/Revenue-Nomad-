/**
 * A client hidden after a proposal had their case study in it (RN_CASES): its Proof loses their name, logo and color, in the
 * member's draft (lib/cases/store.ts, lib/evidence/store.ts) and in a proposal already sent, each time it opens
 * (lib/evidence/printed.ts docAsPrinted; the document as it was sent, and its hash, stay). Pure.
 */
import { clientSpellings, scrubClient } from "../evidence/scrub";
import type { EvidenceCase } from "../evidence/types";
import type { P3Proof } from "../proposals/p3/types";
import { paletteColors } from "./color";
import { shortLabel, type PaperBlockData } from "./paper";

type Hidden = Pick<EvidenceCase, "clientName" | "clientSite" | "clientLabel">;
export type ProofIn = Pick<P3Proof, "title" | "client" | "story" | "outs" | "paper">;

/** These words without the client, for a client who is hidden now. */
export const wordsHidden = (c: Hidden) => ((sp) => (x: string) => scrubClient(x, sp))(clientSpellings(c.clientName, c.clientSite));
const same = (a: string, b: string | undefined) => !!b?.trim() && a.trim().toLowerCase() === b.trim().toLowerCase();
/** Whether this Proof line is about that client by name. */
export const proofNames = (p: ProofIn, c: Hidden) => same(p.client, c.clientName) || same(p.paper?.client ?? "", c.clientName);

function paperHidden(p: PaperBlockData, c: Hidden): PaperBlockData {
  const t = wordsHidden(c);
  // "Dana Whitfield, CEO" is the title alone; a name with no title is nobody.
  const who = (x: string) => ((i) => (i < 0 ? "" : x.slice(i + 1).trim()))(x.lastIndexOf(","));
  return { ...p, client: shortLabel(c.clientLabel), logo: null, colors: paletteColors(undefined), role: t(p.role), head: t(p.head), nums: p.nums.map((n) => ({ ...n, k: t(n.k) })), quote: p.quote ? { text: t(p.quote.text), by: t(who(p.quote.by)) } : null };
}
export function proofHidden<T extends ProofIn>(p: T, c: Hidden): T {
  const t = wordsHidden(c);
  const mine = proofNames(p, c);
  return { ...p, client: mine ? shortLabel(c.clientLabel) : p.client, title: t(p.title), story: t(p.story), outs: p.outs.map((o) => ({ ...o, k: t(o.k) })), ...(p.paper ? { paper: mine ? paperHidden(p.paper, c) : p.paper } : {}) };
}

/** The member's own proposals that hold this case. `was`: the client as it was named. */
export function hideInDrafts(proposals: { memberId: string; p3?: { proof: P3Proof[] } }[] | undefined, memberId: string, caseId: string, was: Hidden): void {
  for (const p of proposals ?? []) if (p.memberId === memberId && p.p3) p.p3.proof = p.p3.proof.map((q) => (q.id === caseId ? { ...proofHidden(q, was), named: false } : q));
}
