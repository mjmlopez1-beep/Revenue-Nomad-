/**
 * The one plan-aware price on the client (messaging audit 2026-12-06, R1): what a thing costs THIS
 * member, by the same rules the server spends by (lib/table.ts accessFor, planSees and the unlock
 * action; lib/tableFields.ts COMPANY_PRICE, TRIAL_OPENS_DAILY, PAID_DETAILS, PEERS_FREE):
 *
 *   Pro and Close  everything opens with no credit; a person's email or phone is 1 credit.
 *   The trial      a company opens free, up to TRIAL_OPENS_DAILY a UTC day, with everything on it
 *                  (its facts, people and rates); past the day's opens nothing opens and nothing
 *                  is spent ("capped": no price is ever quoted); email and phone 1 credit.
 *   Free (and billing off)  a company COMPANY_PRICE credits (the free one of the day aside), a fact,
 *                  a person's name and title or a seat's rate 1 credit once the company is open.
 *   Every plan     who held a seat is free once the company is open (PEERS_FREE).
 *
 * Rows, dialogs, Crystal Ball, People, Rates and Credits read their price here, so a member never
 * sees "1 credit" beside something their plan opens free, or a quote the server would refuse.
 */
import { COMPANY_PRICE, PEERS_FREE } from "@/lib/tableFields";
import type { Me } from "@/lib/tableTypes";
import { CAPPED_SHORT } from "@/lib/priceWords";
import { freeCompanyNow, planKind, proOpensUsed } from "./display";

export type PriceOf = "company" | "fact" | "person" | "rate" | "holder" | "contact";
export type PriceMe = Partial<Pick<Me, "plan" | "openAll" | "proOpens" | "crystal" | "freeCompany" | "unlocksLeft">>;
export interface Price {
  /** Credits it spends now (0 when free or capped). */
  credits: number;
  /** Free on the member's plan (or today's free company). */
  free: boolean;
  /** The trial's opens are used for today: nothing opens, nothing is spent, no price is quoted. */
  capped: boolean;
  /** The words at the action: "Free on your plan", "2 credits", "More open tomorrow". */
  tag: string;
}

const credits = (n: number) => `${n} ${n === 1 ? "credit" : "credits"}`;
const paid = (n: number): Price => ({ credits: n, free: false, capped: false, tag: credits(n) });
const free = (tag: string): Price => ({ credits: 0, free: true, capped: false, tag });

/**
 * What `what` costs this member. `companyOpen`: the company it sits at is open to them already (for a
 * fact, a person, a rate or a seat holder); left out, it is read as open.
 */
export function planPrice(me: PriceMe, what: PriceOf, o: { companyOpen?: boolean } = {}): Price {
  const open = o.companyOpen ?? true;
  const k = planKind(me);
  if (what === "contact") return paid(1);
  if (what === "holder" && PEERS_FREE) return free(open ? "Free" : "Free once the company is open");
  if (k === "pro" || k === "close") return free("Free on your plan");
  if (k === "trial") {
    const capped = proOpensUsed(me);
    if (what === "company") return capped ? { credits: 0, free: false, capped: true, tag: CAPPED_SHORT } : free("Free to open on your trial");
    // A company's facts, people and rates open with it on the trial.
    if (open) return free("Free to open on your trial");
    return capped ? { credits: 0, free: false, capped: true, tag: CAPPED_SHORT } : free("Opens free with the company");
  }
  if (what === "company") return freeCompanyNow({ freeCompany: me.freeCompany, unlocksLeft: me.unlocksLeft, proOpens: me.proOpens }) ? free("Free today") : paid(COMPANY_PRICE);
  return open ? paid(1) : { ...paid(1), tag: `Open the company first (${credits(COMPANY_PRICE)})` };
}

/** A company would open on this member's click: false at the trial's cap (the server refuses it, nothing is spent). */
export const companyOpensNow = (me: PriceMe) => !proOpensUsed(me);
