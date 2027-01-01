/**
 * Someone who sent the form on a member's public page (lib/proof), as Home, the email and Slack read it. The pages write it, in
 * State.proof.by[member].leads, the newest first; here it is only read, and marked answered. Pure.
 */
import type { State } from "../table";

export interface Lead {
  id: string;
  at: string;
  name: string;
  email: string;
  /** Their title, when Merlin already shows them at that company. */
  title: string | null;
  /** Null: a private email address. `id`: internal. */
  company: { id: string | null; name: string; website: string } | null;
  note: string | null;
  /** What they read in the same visit. Empty when nothing was recorded. */
  reads: { kind: "proof" | "case"; title: string; secs: number }[];
  /** The deal it made or moved. */
  entry?: string;
  /** Set when the member taps Reply or Open the deal. */
  done?: string;
  /** The private link they wrote from (State.caseShare, lib/caseShare). Absent: a public page. */
  linkId?: string;
  /** A program may have sent it, or it is one of many (lib/proof/types.ts StoredLead). */
  doubt?: true;
}
/** What of a member's public pages is read here. */
export interface Book {
  slug?: string;
  home?: { on: boolean };
  pages?: { caseId: string; on: boolean }[];
  leads?: Lead[];
}
export const bookOf = (s: State, member: string): Book | null => (s as unknown as { proof?: { by?: Record<string, Book> } }).proof?.by?.[member] ?? null;
export const leadOf = (s: State, member: string, id: string): Lead | null => bookOf(s, member)?.leads?.find((l) => l.id === id) ?? null;
/** The newest one nobody answered, a doubtful one only when there is no other. It stays until they reply or open the deal, however long that takes. */
export const openLead = (s: State, member: string): Lead | null => ((open) => open.find((l) => !l.doubt) ?? open[0] ?? null)((bookOf(s, member)?.leads ?? []).filter((l) => !l.done));
/** How many wait for an answer. */
export const openLeads = (s: State, member: string): number => (bookOf(s, member)?.leads ?? []).filter((l) => !l.done).length;
export function doneLead(s: State, member: string, id: string, at: string): void {
  const l = leadOf(s, member, id);
  if (l) l.done ??= at;
}

/**
 * The deal a lead's card on Home speaks for: the one this lead moved. Where it moved none, someone else there wrote before, and theirs is the reply
 * that waits: it stays in Follow up beside the card.
 */
export const cardDeal = (l: { deal: { id: string; moved: boolean } | null } | null | undefined): string | null => (l?.deal?.moved ? l.deal.id : null);
/** "Your first reply" waits while that reply has the lead's card. `news`: undefined while it is on its way, null with RN_LOOK_HOME off, when nothing waits. */
export const firstWaits = (news: unknown, deal: string | null, first: { kind: string; company: string } | null | undefined, entries: readonly { id: string; company: string }[] | undefined): boolean =>
  news === undefined || (!!deal && first?.kind === "replied" && first.company === entries?.find((e) => e.id === deal)?.company);

export const firstWord = (name: string): string => name.trim().split(/\s+/)[0] || name;
/** "COO, Birchwell Software". */
export const roleAt = (l: Pick<Lead, "title"> & { company: { name: string } | null }): string => [l.title, l.company?.name].filter(Boolean).join(", ");
/** "New lead: Dana Whitfield, COO, Birchwell Software". */
export const leadHead = (l: Pick<Lead, "name" | "title"> & { company: { name: string } | null }): string => `New lead: ${[l.name, roleAt(l)].filter(Boolean).join(", ")}`;
/** The member's own email, to them, with what they are answering as its subject. */
export const replyHref = (l: Pick<Lead, "email" | "name">, from: string): string =>
  `mailto:${encodeURIComponent(l.email).replace(/%40/g, "@")}?subject=${encodeURIComponent(`Your message to ${from}`.slice(0, 120))}&body=${encodeURIComponent(`Hi ${firstWord(l.name)},\n\n`)}`;
