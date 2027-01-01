/**
 * A client hidden after a proposal had their case study in it (RN_CASES): its Proof loses their name, logo and color, in the
 * member's draft (lib/cases/store.ts, lib/evidence/store.ts) and in a proposal already sent, each time it opens
 * (lib/evidence/printed.ts docAsPrinted; the document as it was sent, and its hash, stay). Pure.
 */
import { everyText, peopleOf, scrubClient, spellingsOf, type Shows } from "../evidence/scrub";
import { labelOut } from "../evidence/label";
import type { EvidenceCase } from "../evidence/types";
import type { P3Proof } from "../proposals/p3/types";
import { paletteColors } from "./color";
import { shortLabel, type PaperBlockData } from "./paper";

type Hidden = Pick<EvidenceCase, "clientName" | "clientSite" | "clientLabel" | "clientWas"> & Partial<Pick<EvidenceCase, "quote" | "page" | "rn" | "industry" | "revenue" | "size">>;
export type ProofIn = Pick<P3Proof, "title" | "client" | "story" | "outs" | "paper">;

// A near spelling goes too (../evidence/scrub.ts), for what readers see. The member's own draft loses only the spellings the case had.
/** These words without the client, for a client who is hidden now. */
export const wordsHidden = (c: Hidden, o: Shows = {}) => ((sp) => (x: string) => scrubClient(x, sp, "the client", { ...o, people: [...peopleOf(c), ...(o.people ?? [])] }))(spellingsOf(c));
const same = (a: string, b: string | undefined) => !!b?.trim() && a.trim().toLowerCase() === b.trim().toLowerCase();
/** Whether this Proof line is about that client by name. */
export const proofNames = (p: ProofIn, c: Hidden) => same(p.client, c.clientName) || same(p.paper?.client ?? "", c.clientName);

function paperHidden(p: PaperBlockData, c: Hidden, o: Shows): PaperBlockData {
  const t = wordsHidden(c, o);
  // "Dana Whitfield, CEO" is the title alone; a name with no title is nobody.
  const who = (x: string) => ((i) => (i < 0 ? "" : x.slice(i + 1).trim()))(x.lastIndexOf(","));
  return { ...p, client: shortLabel(labelOut(c)), logo: null, colors: paletteColors(undefined), role: t(p.role), head: t(p.head), nums: p.nums.map((n) => everyText(n, t)), quote: p.quote ? { text: t(p.quote.text), by: t(who(p.quote.by)) } : null };
}
export function proofHidden<T extends ProofIn>(p: T, c: Hidden, o: Shows = {}): T {
  const t = wordsHidden(c, o);
  const mine = proofNames(p, c);
  return { ...p, client: mine ? shortLabel(labelOut(c)) : p.client, title: t(p.title), story: t(p.story), outs: p.outs.map((o) => everyText(o, t)), ...(p.paper ? { paper: mine ? paperHidden(p.paper, c, o) : p.paper } : {}) };
}

/** The member's own proposals that hold this case. `was`: the client as it was named. */
export function hideInDrafts(proposals: { memberId: string; p3?: { proof: P3Proof[] } }[] | undefined, memberId: string, caseId: string, was: Hidden): void {
  for (const p of proposals ?? []) if (p.memberId === memberId && p.p3) p.p3.proof = p.p3.proof.map((q) => (q.id === caseId ? { ...proofHidden(q, was, { near: false }), named: false } : q));
}
/** The client's name put right (./same.ts): a proposal in progress says it that way too, so hiding them later finds every mention. */
export function renameInDrafts(proposals: { memberId: string; p3?: { proof: P3Proof[] } }[] | undefined, memberId: string, caseId: string, from: string, to: string): void {
  const at = new RegExp(`(?<![\\p{L}\\p{N}])${from.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "gu");
  const t = (x: string) => x.replace(at, () => to.trim());
  for (const p of proposals ?? []) if (p.memberId === memberId && p.p3) p.p3.proof = p.p3.proof.map((q) => (q.id === caseId && q.named ? { ...q, client: t(q.client), title: t(q.title), story: t(q.story), outs: q.outs.map((o) => everyText(o, t)), ...(q.paper ? { paper: { ...q.paper, client: t(q.paper.client), role: t(q.paper.role), head: t(q.paper.head), nums: q.paper.nums.map((n) => everyText(n, t)), quote: everyText(q.paper.quote, t) } } : {}) } : q));
}
