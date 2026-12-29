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
export function doneLead(s: State, member: string, id: string, at: string): void {
  const l = leadOf(s, member, id);
  if (l) l.done ??= at;
}

/** The cards on Home that ask for something, each with its own Not now. */
export const OFFERS = ["proof", "rest", "site", "silent"] as const;
export type Offer = (typeof OFFERS)[number];
export const isOffer = (x: unknown): x is Offer => OFFERS.includes(x as Offer);

export const firstWord = (name: string): string => name.trim().split(/\s+/)[0] || name;
/** "COO, Birchwell Software". */
export const roleAt = (l: Pick<Lead, "title"> & { company: { name: string } | null }): string => [l.title, l.company?.name].filter(Boolean).join(", ");
/** "New lead: Dana Whitfield, COO, Birchwell Software". */
export const leadHead = (l: Pick<Lead, "name" | "title"> & { company: { name: string } | null }): string => `New lead: ${[l.name, roleAt(l)].filter(Boolean).join(", ")}`;
/** The member's own email, to them, with what they are answering as its subject. */
export const replyHref = (l: Pick<Lead, "email" | "name">, from: string): string =>
  `mailto:${encodeURIComponent(l.email).replace(/%40/g, "@")}?subject=${encodeURIComponent(`Your message to ${from}`.slice(0, 120))}&body=${encodeURIComponent(`Hi ${firstWord(l.name)},\n\n`)}`;
