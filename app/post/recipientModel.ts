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
import { clayContactId, type ClayKind } from "@/lib/clay/types";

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
  clay: "found with your Clay, private to you until you add it",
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

/** The company the member writes to next (public id), the one Home's email and note steps open: Day 1's own, else their first open deal. */
export const nextCompany = (day1: string | null | undefined, deals: readonly { company: string; stage: string }[], has: (id: string) => boolean): string | null =>
  day1 && has(day1) ? day1 : deals.find((e) => ["reach", "sent", "replied", "meeting", "proposal"].includes(e.stage) && has(e.company))?.company ?? null;

/** The member has an email for someone at this company: their own contact, one they added or opened, or one their Clay found (pure). */
export const mailAt = (id: string, people: RecipientIn["people"], known: RecipientIn["known"], clay?: RecipientIn["clay"]): boolean =>
  (known ?? []).some((k) => !k.away && k.company === id && !!mailAddress(k.email)) || (people ?? []).some(({ p }) => !!cellEmail(p.cells.email) || !!mailAddress(clay?.(p.id)));

/** Who Enrich with Clay looks up for a note's person: their record on Merlin ("p"), else the member's own contact ("k"). */
export interface ClayTarget {
  kind: ClayKind;
  id: string;
  /** The company they are at (its public id), as the page knows it: where Clay's California and US rules are read. */
  at: string | null;
  /** Merlin never sends them to Clay (their company in California, outside the US, or not placed): the button shows off, with why. */
  never?: "california" | "abroad" | "no_hq" | "opted_out" | null;
}

/**
 * The person a note is to, as Enrich with Clay takes them (pure): their record on Merlin when the page has it or one record
 * there has their full name, else the member's own contact of that name (their connections file, contacts file or Google)
 * at a company on Merlin, by its record when it has one, else by the member's own key for them (clayContactId). Null when
 * neither is known, or with a first name only (Clay looks people up by full name). The server checks everything again,
 * California, outside the US and opted out first, and nothing goes to Clay until the member taps.
 */
export function clayTargetOf(x: Pick<RecipientIn, "companyId" | "name" | "people" | "personId" | "known"> & { /** A fractional who held a seat there and is not on Merlin: the seat's public id, Clay's "s" lookup, when nothing better is known. */ seatId?: string | null }): ClayTarget | null {
  if (x.personId) return { kind: "p", id: x.personId, at: x.companyId ?? null };
  const seat = (): ClayTarget | null => (x.seatId ? { kind: "s", id: x.seatId, at: x.companyId ?? null } : null);
  const nk = nameKey(x.name);
  if (!nk || !nk.includes(" ")) return seat();
  const recName = (p: PersonRec) => (p.cells.name?.s === "value" ? p.cells.name.v : null);
  const recs = (x.people ?? []).filter(({ p }) => nameKey(recName(p)) === nk);
  if (recs.length === 1) return { kind: "p", id: recs[0].p.id, at: x.companyId ?? null };
  const same = (x.known ?? []).filter((k) => !k.away && nameKey(k.name) === nk);
  const here = x.companyId ? same.filter((k) => k.company === x.companyId) : [];
  const k = here.length === 1 ? here[0] : same.length === 1 ? same[0] : null;
  if (!k) return seat();
  if (k.record) return { kind: "p", id: k.record, at: k.company };
  return k.company ? { kind: "k", id: clayContactId(k.key), at: k.company } : seat();
}

/**
 * The ways a note's sheet offers to get a missing email (NoEmail's sheet look), worked out once so the button that opens
 * the sheet and the sheet itself always agree (owner, Dec 21: "Find Melissa's email" opened a sheet with no way to find it).
 *
 *   personId  their record at the company the member sees (the move's own, else the one by their full name there)
 *   locked    that record's email is on Merlin, locked for the member (1 credit to see)
 *   findFree  that record's email is empty and the email finder can look (free, private to the member; the server only
 *             offers it for people not in California, in the US and not opted out)
 *   clayAt    who Enrich with Clay looks up (their record, the member's own contact, or the seat they held)
 *   addAt     their record's email is empty: the member may add it (the company's public id, for what it earns)
 */
export interface EmailWays {
  personId: string | null;
  locked: boolean;
  findFree: boolean;
  clayAt: ClayTarget | null;
  addAt: string | null;
}
export const NO_WAYS: EmailWays = { personId: null, locked: false, findFree: false, clayAt: null, addAt: null };

export function emailWaysOf(x: {
  companyId: string;
  /** The company is locked to the member: nothing here is offered (its people open with it). */
  hidden: boolean;
  /** The move's person: a buyer's record id, someone they know's record id, else null. */
  personId: string | null;
  /** The move says their email is on Merlin and locked (a buyer's "locked"). */
  lockedByMove?: boolean;
  /** The move says their email is not on file (a named buyer's null): adding it is offered even before their record is read. */
  emptyByMove?: boolean;
  /** The company's records as the member sees them. */
  people: readonly { p: PersonRec }[] | null;
  clayAt: ClayTarget | null;
}): EmailWays {
  if (x.hidden) return NO_WAYS;
  const byId = (id: string | null) => (id ? (x.people ?? []).find(({ p }) => p.id === id)?.p ?? null : null);
  const rec = byId(x.personId) ?? (x.clayAt?.kind === "p" ? byId(x.clayAt.id) : null);
  const cell = rec?.cells.email;
  const locked = !!x.lockedByMove || cell?.s === "locked";
  const empty = cell?.s === "empty";
  return {
    personId: rec?.id ?? x.personId ?? null,
    locked,
    findFree: !locked && empty && !!cell?.find,
    clayAt: locked ? null : x.clayAt,
    addAt: !locked && (rec ? empty : !!x.emptyByMove && !!x.personId) ? x.companyId : null,
  };
}

/** The sheet can actually look for the email: the email finder, or the member's connected Clay for someone Merlin may send. */
export const findsEmail = (w: EmailWays, clayConnected: boolean): boolean => !w.locked && (w.findFree || (clayConnected && !!w.clayAt && !w.clayAt.never));

/**
 * The locked email Merlin has for a note's person, or null (pure): their record at a company open to the member, by its id,
 * by the member's own contact that is this record, else by the one record there with their full name. A line that says
 * "No email yet" asks this first, so the words are true wherever they are said.
 */
export function heldEmailOf(x: { hidden: boolean; name?: string | null; personId?: string | null; companyId?: string | null; people: readonly { p: PersonRec }[] | null; known?: readonly KnownPersonView[] | null }): string | null {
  if (x.hidden || !x.people?.length) return null;
  const nk = nameKey(x.name);
  const mine = nk ? (x.known ?? []).filter((k) => !k.away && !!k.record && nameKey(k.name) === nk && (!x.companyId || !k.company || k.company === x.companyId)) : [];
  const id = x.personId ?? (mine.length === 1 ? mine[0].record : null);
  const byName = nk && nk.includes(" ") ? x.people.filter(({ p }) => p.cells.name?.s === "value" && nameKey(p.cells.name.v) === nk) : [];
  const rec = (id ? x.people.find(({ p }) => p.id === id) : undefined)?.p ?? (byName.length === 1 ? byName[0].p : null);
  return rec?.cells.email?.s === "locked" ? rec.id : null;
}
