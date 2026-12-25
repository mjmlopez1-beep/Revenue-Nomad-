/**
 * Paid confirmations, in the words every place uses (lib/table.ts confirmWindow decides): a member
 * who confirms a fact another member added earns 1 credit. A new fact pays its first 3 confirmers,
 * then counts as verified; 12 months after it was verified it opens again and pays the first member
 * who re-verifies it, then closes for another 12 months. Never your own fact, one confirmation per
 * member each time it is open, within the day's earning cap. Pure: the page, the server and the
 * connector read the same words.
 */
export const CONFIRM_FIRST = 3;
export const CONFIRM_MONTHS = 12;
/** A confirmation's credit is taken back when the fact is proven wrong within this many days of it being paid. */
export const CONFIRM_CLAWBACK_DAYS = 90;
/** Said wherever confirming for credit is explained. */
export const CONFIRM_WRONG_RULE = `If a fact you confirmed is proven wrong within ${CONFIRM_CLAWBACK_DAYS} days, that credit is taken back.`;
/** One line for the ways to earn. */
export const CONFIRM_RULE = `Confirm a fact another member added: +1 credit. A new fact pays its first ${CONFIRM_FIRST} confirmers, then counts as verified. ${CONFIRM_MONTHS} months later it opens again and pays the first member who re-verifies it. ${CONFIRM_WRONG_RULE}`;
/** "Verified Nov 2026" from a YYYY-MM (Cell.vat), or null. */
export function verifiedWords(vat: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(vat ?? "");
  if (!m) return null;
  return `Verified ${new Date(Date.UTC(+m[1], +m[2] - 1, 15)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}`;
}
/** Confirming a fact Merlin found itself (its records, a posting, its research): it helps, and it earns no credit. */
export const CONFIRM_SYSTEM_SAY = "It came from Merlin's own research, not a member, so confirming it earns no credit.";
/** The confirm button's price, beside its label: "+1 credit" where it pays this member now, else "no credit". */
export const confirmPrice = (c: { pay?: true } | null | undefined) => (c?.pay ? "earn 1 credit" : "no credit");
/** What confirming a value does for this member, by its cell (pay: it pays them now; from: our own records or a posting). */
export function confirmHelp(c: { pay?: true; from?: string; vat?: string } | null | undefined): string {
  if (!c) return "It tells other members this still holds.";
  if (c.pay) return "Confirming it earns you 1 credit.";
  if (c.from) return `It tells other members this still holds. ${CONFIRM_SYSTEM_SAY}`;
  return c.vat ? `It tells other members this still holds. It's ${verifiedWords(c.vat)!.toLowerCase().replace("verified", "verified in")}, so confirming earns nothing until it opens again ${CONFIRM_MONTHS} months after that.` : "It tells other members this still holds.";
}

/*
 * Blind confirms (owner rule, Dec 16, 2026): confirming earns only before the member can see the value. A person's
 * email or phone is never confirmed once it shows. Before it shows, the member types what they have (perform
 * "proveContact"): a match earns like a confirmation and the value shows, a miss earns nothing, shows nothing and is
 * saved for an admin to check. A fact the member paid credits to see earns nothing on Confirm.
 */
/** Guesses at one person's email or phone, per member, in any 24 hours (nobody can try phone numbers until one fits). */
export const PROVE_TRIES = 3;
export type ProveField = "email" | "phone";
/** An email compared without case or spaces; a phone by its digits, a US number with or without its leading 1. */
export function proveNorm(field: ProveField, raw: string): string {
  if (field === "email") return raw.trim().toLowerCase();
  const d = raw.replace(/\D/g, "");
  return d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
}
/** Whether a typed value can be compared at all (a malformed one is refused and never counts as a try). */
export function proveOk(field: ProveField, raw: string): boolean {
  const v = proveNorm(field, raw);
  return field === "email" ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) : v.length >= 7 && v.length <= 15;
}
/** Said when a member asks to confirm an email or phone they can see. */
export const CONTACT_SEEN_SAY: Record<ProveField, string> = {
  email: "Their email already shows to you, so confirming it earns nothing. Report it if it's wrong.",
  phone: "Their phone already shows to you, so confirming it earns nothing. Report it if it's wrong.",
};
/** A miss: nothing about ours is said. */
export const PROVE_MISS_SAY = "Saved, and Merlin checks it before it counts.";
/** Out of tries for this person today. */
export const PROVE_LIMIT_SAY = `That's ${PROVE_TRIES} tries for this person today. Try again tomorrow.`;
/** The card's words for a hidden email or phone (app/post/ui3/PersonCard.tsx). */
export const PROVE_HEAD: Record<ProveField, string> = { email: "Have their email?", phone: "Have their phone?" };
/** Said wherever confirming for credit is explained, beside CONFIRM_RULE. */
export const CONFIRM_BLIND_RULE = "Confirming earns only before you can see the fact. Have someone's email or phone? Type it in. If it matches, you earn 1 credit and it shows.";
