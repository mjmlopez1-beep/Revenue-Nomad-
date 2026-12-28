/**
 * The one plan-aware price on the client (messaging audit 2026-12-06, R1): what a thing costs THIS
 * member, by the same rules the server spends by (lib/table.ts accessFor, planSees and the unlock
 * action; lib/tableFields.ts COMPANY_PRICE, TRIAL_OPENS_DAILY, PAID_DETAILS, PEERS_FREE):
 *
 *   Pro and Close  everything opens with no credit; a person's email or phone is CONTACT_PRICE.
 *   The trial      a company opens free, up to TRIAL_OPENS_DAILY a UTC day, with everything on it
 *                  (its facts, people and rates); past the day's opens nothing opens and nothing
 *                  is spent ("capped": no price is ever quoted); email and phone CONTACT_PRICE.
 *   Free           a company COMPANY_PRICE credits (the free one of the day aside), with
 *                  everything on it: its facts and people open with it, never one at a time
 *                  (owner decision, Dec 16, 2026). No rate shows at all ("Rates are on Pro",
 *                  capped: nothing to buy).
 *   Billing off    the free pilot: a company COMPANY_PRICE credits, then a fact at a time, 1 credit.
 *   Every plan     a person's email or phone is CONTACT_PRICE, only once their company is open.
 *   Every plan     who held a seat is free once the company is open (PEERS_FREE).
 *   Every plan     a company with nothing on file opens for nothing (CompanyRec.empty), outside the day's opens and unlocks, up to EMPTY_OPENS_DAILY a day.
 *
 * Rows, dialogs, Crystal Ball, People, Rates and Credits read their price here, so a member never
 * sees "1 credit" beside something their plan opens free, or a quote the server would refuse.
 */
import { COMPANY_PRICE, PEERS_FREE, RATES_PRO } from "@/lib/tableFields";
import type { Me } from "@/lib/tableTypes";
import { CAPPED_SHORT, CONTACT_PRICE, OPEN_EMPTY } from "@/lib/priceWords";
import { freeCompanyNow, planKind, proOpensUsed, type MaybeEmpty } from "./display";

export type PriceOf = "company" | "fact" | "person" | "rate" | "holder" | "contact";
export type PriceMe = Partial<Pick<Me, "plan" | "openAll" | "proOpens" | "crystal" | "freeCompany" | "unlocksLeft">>;
export interface Price {
  /** Credits it spends now (0 when free or capped). */
  credits: number;
  /** Free on the member's plan (or today's free company). */
  free: boolean;
  /** The trial's opens are used for today: nothing opens, nothing is spent, no price is quoted. */
  capped: boolean;
  /** The words at the action: "Free on your plan", "3 credits", "More open tomorrow". */
  tag: string;
}

const credits = (n: number) => `${n} ${n === 1 ? "credit" : "credits"}`;
const paid = (n: number): Price => ({ credits: n, free: false, capped: false, tag: credits(n) });
const free = (tag: string): Price => ({ credits: 0, free: true, capped: false, tag });

/**
 * What `what` costs this member. `companyOpen`: the company it sits at is open to them already (for a
 * fact, a person, a rate or a seat holder); left out, it is read as open. `empty`: nothing is on file at that company.
 */
export function planPrice(me: PriceMe, what: PriceOf, o: { companyOpen?: boolean; empty?: boolean } = {}): Price {
  const open = o.companyOpen ?? true;
  const k = planKind(me);
  if (what === "company" && o.empty) return free(OPEN_EMPTY);
  if (what === "contact") return open ? paid(CONTACT_PRICE) : { ...paid(CONTACT_PRICE), tag: "Unlock the company first" };
  if (what === "holder" && PEERS_FREE) return free(open ? "Free" : "Free once the company is open");
  if (k === "pro" || k === "close") return free("Free on your plan");
  if (k === "trial") {
    const capped = proOpensUsed(me);
    if (what === "company") return capped ? { credits: 0, free: false, capped: true, tag: CAPPED_SHORT } : free("Free to open on your trial");
    // A company's facts, people and rates open with it on the trial.
    if (open) return free("Free to open on your trial");
    return capped ? { credits: 0, free: false, capped: true, tag: CAPPED_SHORT } : free("Opens free with the company");
  }
  // No rate on Free (owner, Dec 16, 2026): not for credits, not with the company. The member's own rate shows.
  if (what === "rate" && k === "free") return { credits: 0, free: false, capped: true, tag: RATES_PRO };
  if (what === "company") return freeCompanyNow({ freeCompany: me.freeCompany, unlocksLeft: me.unlocksLeft, proOpens: me.proOpens }) ? free("Free today") : paid(COMPANY_PRICE);
  // A company's facts and people open with it on Free: nothing of their own to pay.
  if (k === "free") return open ? free("Open with the company") : { credits: COMPANY_PRICE, free: false, capped: false, tag: `Opens with the company (${credits(COMPANY_PRICE)})` };
  // Billing off, the free pilot: a fact at a time, once the company is open.
  return open ? paid(1) : { ...paid(1), tag: `Open the company first (${credits(COMPANY_PRICE)})` };
}

/** A company would open on this member's click: false at the trial's cap (the server refuses it, nothing is spent), but for one with nothing on file. */
export const companyOpensNow = (me: PriceMe, c?: MaybeEmpty) => !proOpensUsed(me, c);
