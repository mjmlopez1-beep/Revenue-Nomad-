/**
 * Whose address a drafted note goes to: the one lookup every note sheet uses (MoveNote's NoteSheet, opened from the
 * company page, the person view, Warm Paths, Home's first move, Moves and Activity; Warm Paths' route note; the old
 * look's ways in). The member's own address for that person wins, from any source they have:
 *
 *   given      what the note already carries (the move's own To)
 *   yours      the member's own contacts: their connections file, Google contacts, messages (KnownPersonView.email)
 *   added      an email the member added themselves to the person on Merlin (the record's cell, theirs)
 *   unlocked   an email on the record the member opened
 *   clay       an email the member's own Clay found (private to them)
 *
 * The person is matched by their name (loosely: case, accents and spacing aside) at that company, or by their record.
 * Only when none of these has an address does a page say "No email on file for <first name>".
 */
import type { Cell, PersonRec } from "@/lib/tableTypes";
import type { KnownPersonView } from "@/lib/paths/types";
import { mailAddress } from "@/lib/moveNote";
import { nameKey } from "./ui3/coIntel";

export type RecipientFrom = "given" | "yours" | "added" | "unlocked" | "clay";
export interface Recipient {
  email: string;
  from: RecipientFrom;
}
/** How each source reads under To. */
export const RECIPIENT_WORDS: Record<RecipientFrom, string> = {
  given: "on file for you",
  yours: "from your own contacts",
  added: "an email you added",
  unlocked: "a contact you unlocked",
  clay: "found with your Clay, private to you",
};

export interface RecipientIn {
  /** The address the note already carries, if any. */
  given?: string | null;
  /** The member's own contacts (useKnown). */
  known?: readonly KnownPersonView[] | null;
  /** The company's public id. */
  companyId?: string | null;
  /** Their name as the note has it. */
  name?: string | null;
  /** Their record on Merlin, when the page has it (by id, else found by name at the company). */
  record?: PersonRec | null;
  /** The company's records, to find theirs by name. */
  people?: readonly { p: PersonRec }[] | null;
  /** Their record's public id, when the page knows it but not the record itself. */
  personId?: string | null;
  /** What the member's Clay found for their record. */
  clay?: (personId: string) => string | null;
}

const cellEmail = (c: Cell | undefined): { v: string; mine: boolean } | null => (c?.s === "value" && mailAddress(c.v) ? { v: mailAddress(c.v)!, mine: !!c.mine } : null);

/** The member's own address for this person, from any source they have, or null (pure). */
export function recipientEmail(x: RecipientIn): Recipient | null {
  const given = mailAddress(x.given);
  if (given) return { email: given, from: "given" };
  const nk = nameKey(x.name);
  // A note that names them by first name only ("Finley"): the one person by that first name there, never a guess between two.
  const firstOnly = !!nk && !nk.includes(" ");
  const sameName = (n: string | null | undefined) => {
    const k = nameKey(n);
    return !!nk && (k === nk || (firstOnly && k.split(" ")[0] === nk));
  };
  const one = <T,>(xs: T[]): T | null => (xs.length === 1 || (!firstOnly && xs.length > 0) ? xs[0] : null);
  const recName = (p: PersonRec) => (p.cells.name?.s === "value" ? p.cells.name.v : null);
  const rec = x.record ?? one((x.people ?? []).filter(({ p }) => sameName(recName(p))).map(({ p }) => p));
  const mine = (x.known ?? []).filter((k) => !k.away && !!mailAddress(k.email));
  const recFull = rec ? nameKey(recName(rec)) : "";
  const k =
    (rec ? mine.find((k) => k.record === rec.id) : null) ??
    (recFull ? mine.find((k) => nameKey(k.name) === recFull && (!x.companyId || !k.company || k.company === x.companyId)) : null) ??
    one(mine.filter((k) => sameName(k.name) && (firstOnly ? !!x.companyId && k.company === x.companyId : !x.companyId || !k.company || k.company === x.companyId))) ??
    null;
  if (k) return { email: mailAddress(k.email)!, from: "yours" };
  const ce = rec ? cellEmail(rec.cells.email) : null;
  if (ce) return { email: ce.v, from: ce.mine ? "added" : "unlocked" };
  const pid = rec?.id ?? x.personId ?? null;
  const cl = pid && x.clay ? mailAddress(x.clay(pid)) : null;
  if (cl) return { email: cl, from: "clay" };
  return null;
}
