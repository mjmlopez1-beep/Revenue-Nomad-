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
