/**
 * The price a member's page showed for an email or phone, checked before one is charged (owner decision, Dec 23, 2026).
 *
 * The price went from 1 credit to 3 while pages were open. Each page sends the price it was built with
 * (POST /api/table, action.contactPrice). When that is less than today's, or missing, the server refuses, says today's price, and
 * takes the member's next tap within PRICE_TOLD_MS: they have read the price by then. A page's own quote (a bulk run)
 * and the connector's say today's price too, so they count as told. Kept in memory: after a restart a page is told again.
 */
import { CONTACT_SAY } from "./priceWords";

/** How long a member told the price may tap again. */
export const PRICE_TOLD_MS = 2 * 60_000;
/** The connector's quote: the member is asked in a chat, which takes longer. */
export const PRICE_ASKED_MS = 60 * 60_000;
const told = new Map<string, number>();

/** The member was just told what an email or phone costs. */
export function sayContactPrice(memberId: string, ms = PRICE_TOLD_MS, now = Date.now()): void {
  for (const [k, until] of told) if (until < now) told.delete(k);
  told.set(memberId, Math.max(told.get(memberId) ?? 0, now + ms));
}
export const wasToldContactPrice = (memberId: string, now = Date.now()): boolean => (told.get(memberId) ?? 0) >= now;
/** What the refusal says. */
export const contactPriceMoved = () => `An email or phone is ${CONTACT_SAY} now. Nothing was spent. Tap again to unlock it.`;
