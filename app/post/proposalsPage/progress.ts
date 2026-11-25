/**
 * The one-screen Proposals' progress line (RN_PROPOSALS2): "Ready in 4.2 s. 2 things to fill", each
 * blank a chip that jumps to the section it is in. Pure, for the app and the checks.
 */
import { blanksOf, docFields, placeholders } from "@/lib/proposals/library";
import type { ProposalRec } from "@/lib/proposals/types";
import { HEARD_WAIT } from "@/lib/proposals/sendCheck";

/** The blanks left, each once, with the section it is in (its block id). */
export function blanksWithPlaceOf(p: Pick<ProposalRec, "blocks" | "fields" | "version" | "signer">): { key: string; block: string }[] {
  return blanksOf(p.blocks, docFields(p)).map((k) => ({ key: k, block: p.blocks.find((b) => placeholders(b.body).includes(k))?.id ?? "" }));
}

/** How long the editor waits for Merlin's AI to read the call before it says so and offers Retry. */
export const AI_TIMEOUT_MS = 150_000;

/**
 * Should the editor start Merlin's reading of the call as it opens? Once, for a proposal from a call
 * whose member already said yes to the AI (the tap's state is "ready"), or one still showing Merlin's
 * "reading the call" line from an earlier open. Never read only, never twice (the server reads a call
 * once and charges once, quick.ts writeSections). Pure.
 */
export function aiStartNow(o: { v2: boolean; readOnly: boolean; started: boolean; launchState: string | null; blocks: { body: string }[] }): boolean {
  if (!o.v2 || o.readOnly || o.started) return false;
  return o.launchState === "ready" || o.blocks.some((b) => b.body === HEARD_WAIT);
}

/** A proposal drafted from a call (a recorder's or pasted notes): its fee is the call's or the member's, never Merlin's rate. Pure. */
export const isCallProposal = (p: Pick<ProposalRec, "fields" | "notes"> & { fromCall?: unknown; brief?: unknown }): boolean =>
  !!(p.fromCall || p.brief || p.fields["discovery.callDate"] || p.notes.some((n) => n.key.startsWith("call.") || n.key.startsWith("confirm.")));

/** May Merlin's own rate (What should I charge) set this proposal's fee? Only one it priced itself, with no call behind it. Pure. */
export const rateMayFill = (p: Pick<ProposalRec, "fields" | "notes" | "sources"> & { fromCall?: unknown; brief?: unknown }): boolean =>
  !isCallProposal(p) && !["manual", "call", "pipeline"].includes(p.sources["pricing.monthlyFee"] ?? "");

/** "Ready in 4.2 s." from milliseconds. */
export const readyWords = (ms: number) => `Ready in ${(Math.max(0, ms) / 1000).toFixed(1)} s.`;
/** "2 things to fill", "1 thing to fill", or the all-clear. */
export const fillWords = (n: number) => (n ? `${n} ${n === 1 ? "thing" : "things"} to fill:` : "Nothing left blank. Read it through, then send it.");
