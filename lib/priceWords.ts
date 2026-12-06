/**
 * The one price and credit sentence set (messaging audit 2026-12-06, section 6): every screen, email
 * and the connector say a price in these words, so two places can never price one thing two ways.
 * Each number comes from the rules (lib/tableFields.ts, lib/billing/rules.ts), never typed twice.
 * Client and server safe: no state, no environment.
 */
import { COMPANY_PRICE, EARN_CAP, REFERRAL_BONUS, TRIAL_OPENS_DAILY, TRIAL_OPENS_USED } from "./tableFields";
import { PRICES, TOPUP_CREDITS } from "./billing/rules";

/** The credits every new member starts with (lib/table.ts STARTER_CREDITS, unless the server sets another). */
const STARTER = 25;

/** P1 to P12. P11 takes the company's name and the balance after; P7 the starting credits. */
export const PRICE_SAY = {
  /** P1 Free company. */
  freeCompany: `On Free, opening a company costs ${COMPANY_PRICE} credits. One Crystal Ball company a day opens free.`,
  /** P2 Fact. */
  fact: "A locked fact at an open company costs 1 credit.",
  /** P3 Contact. */
  contact: "An email or phone number costs 1 credit on every plan.",
  /** P4 Trial. */
  trial: `Your trial opens up to ${TRIAL_OPENS_DAILY} companies a day, free. After ${TRIAL_OPENS_DAILY}, more open tomorrow. Nothing is charged.`,
  /** P5 Pro. */
  pro: "Pro opens every company, seat, rate and person. Only email and phone cost credits.",
  /** P6 Earn. */
  earn: `Add a fact Merlin doesn't have and earn 1 credit, up to ${EARN_CAP} a day.`,
  /** P7 Start. */
  start: (n: number = STARTER) => `You start with ${n} credits. They never expire.`,
  /** P8 Invite. */
  invite: `Invite a fractional. You each get ${REFERRAL_BONUS} credits when they add their first fact.`,
  /** P9 Prices. */
  prices: `Pro is $${PRICES.month} a month or $${PRICES.year} a year. ${TOPUP_CREDITS} more credits are $${PRICES.topup}.`,
  /** P10 Undo. */
  undo: "You can undo this for 10 seconds.",
  /** P11 Confirm (Free). */
  confirm: (company: string, left: number) =>
    `Open ${company} for ${COMPANY_PRICE} credits? You'll see its name, website, job posting and who held the seat. ${left} ${left === 1 ? "credit" : "credits"} left after.`,
  /** P12 Cap reached (trial). */
  capped: TRIAL_OPENS_USED,
} as const;

/** The cap's next step, said after P12 where there is room: what Pro changes. */
export const CAPPED_PRO = "Pro opens everything, with no daily limit.";
/** The trial's companies at its daily cap, in a row or a chip: no price, the day it opens again. */
export const CAPPED_SHORT = "More open tomorrow";
/**
 * The trial at its daily cap, said the one way every screen says it (P12): "Today's 40 free opens are used. More open tomorrow."
 * Home's first move, Target Companies, Crystal Ball, the company record, Hiring now, People and Warm Paths all read it here,
 * so the cap has one answer everywhere, and the server's refusal (lib/tableFields.ts TRIAL_OPENS_USED) is the same sentence.
 */
export const cappedCount = (of: number = TRIAL_OPENS_DAILY) => `Today's ${of} free opens are used. More open tomorrow.`;
