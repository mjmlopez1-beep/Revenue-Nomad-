/**
 * The one price and credit sentence set (messaging audit 2026-12-06, section 6): every screen, email
 * and the connector say a price in these words, so two places can never price one thing two ways.
 * Each number comes from the rules (lib/tableFields.ts, lib/billing/rules.ts), never typed twice.
 * Client and server safe: no state, no environment.
 */
import { COMPANY_PRICE, EARN_CAP, PAID_DETAILS, REFERRAL_BONUS, REVEAL_DAILY_FREE, REVEAL_DAILY_PRO, TRIAL_OPENS_DAILY, TRIAL_OPENS_USED } from "./tableFields";
import { PRICES, TOPUP_CREDITS, TRIAL_DAYS } from "./billing/rules";

/** The credits every new member starts with (lib/table.ts STARTER_CREDITS, unless the server sets another). */
const STARTER = 25;

/* ---------- the credit rules: the one place their numbers become words ---------- */

/**
 * A person's email or phone, on every plan: 1 credit each, and only once their company is open to the member
 * (owner decision, Dec 16, 2026). Never part of a company unlock.
 */
export const CONTACT_PRICE = 1;
/** "1 credit", "2 credits". */
export const creditsSay = (k: number) => `${k.toLocaleString("en-US")} ${k === 1 ? "credit" : "credits"}`;
/** What opening a company costs on Free: "3 credits". It opens everything on the company but email and phone. */
export const COMPANY_SAY = creditsSay(COMPANY_PRICE);
/** An email or a phone number: "1 credit". */
export const CONTACT_SAY = creditsSay(CONTACT_PRICE);
/** The details that cost a credit on every plan, in words: "email and phone". */
export const PAID_DETAILS_SAY = PAID_DETAILS.join(" and ");
/**
 * Earning is capped over a rolling 24 hours (lib/table.ts earning(): every credit earned in the last 24
 * hours counts), never a calendar day, so the words say "in any 24 hours".
 */
export const EARN_WINDOW = "in any 24 hours";
/** "up to 25 credits in any 24 hours". */
export const EARN_CAP_SAY = `up to ${EARN_CAP} credits ${EARN_WINDOW}`;
/** The trial's opens count by the UTC day (lib/table.ts trialOpensToday), so "a day" is exact there: "up to 40 companies a day". */
export const TRIAL_OPENS_SAY = `up to ${TRIAL_OPENS_DAILY} companies a day`;
/** find_company: new companies named, in any 24 hours, Free and Pro or the trial (lib/table.ts revealCap). */
export const FIND_SAY = `free, up to ${REVEAL_DAILY_FREE} new companies ${EARN_WINDOW} (${REVEAL_DAILY_PRO} on Pro or the trial)`;

/**
 * The stated rules, each one sentence (the connector, the plans, onboarding and the landing page read
 * these): Pro and Close, the trial, Free's company and fact, contacts, earning.
 */
export const CREDIT_RULES = {
  pro: `Pro and Ultra open everything. Only a person's ${PAID_DETAILS_SAY} cost ${creditsSay(CONTACT_PRICE)} each.`,
  trial: `The trial is the same for ${TRIAL_OPENS_SAY}, each opened in full for 0 credits. Past that, more open tomorrow and nothing is spent.`,
  freeCompany: `On Free, opening a company costs ${COMPANY_SAY}, with everything on it but rates, emails and phones.`,
  /** A warm path opens the company (lib/paths/opens.ts). No source is named: the landing page reads this too. */
  warm: "A company where you know someone opens with no credit: a person in your own connections who is on Merlin's record there, or a fractional you are connected with on Merlin who worked there.",
  contact: `An email or phone number costs ${CONTACT_SAY} on every plan, where one is on file, once the company is open.`,
  earn: `Adding a missing fact, or confirming one another member added, earns 1 credit, ${EARN_CAP_SAY}.`,
  find: `Looking a company up by its full name or website is ${FIND_SAY}.`,
} as const;

/** P1 to P12. P11 takes the company's name and the balance after; P7 the starting credits. */
export const PRICE_SAY = {
  /** P1 Free company. */
  freeCompany: `${CREDIT_RULES.freeCompany} One Crystal Ball company a day opens free.`,
  /** P2 Contact first. Emails and phones open only after their company. */
  contactFirst: "Unlock this company first to get emails and phones.",
  /** P3 Contact. */
  contact: CREDIT_RULES.contact,
  /** P4 Trial. */
  trial: `Your trial opens ${TRIAL_OPENS_SAY}, free. After ${TRIAL_OPENS_DAILY}, more open tomorrow. Nothing is charged.`,
  /** P5 Pro. */
  pro: "Pro opens every company, seat, rate and person. Only email and phone cost credits.",
  /** P6 Earn. */
  earn: `Add a fact Merlin doesn't have and earn 1 credit, ${EARN_CAP_SAY}.`,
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
    `Open ${company} for ${COMPANY_SAY}? You'll see everything on it but rates, emails and phones. ${left} ${left === 1 ? "credit" : "credits"} left after.`,
  /** P12 Cap reached (trial). */
  capped: TRIAL_OPENS_USED,
} as const;

/** The cap's next step, said after P12 where there is room: what Pro changes. */
export const CAPPED_PRO = "Pro opens everything, with no daily limit.";
/** The trial's companies at its daily cap, in a row or a chip: no price, the day it opens again. */
export const CAPPED_SHORT = "More open tomorrow";
/**
 * The trial at its daily cap, said the one way every screen says it (P12): "Today's 40 free opens are used. More open tomorrow."
 * Home's first move, Companies, Crystal Ball, the company record, Hiring now, People and Warm Paths all read it here,
 * so the cap has one answer everywhere, and the server's refusal (lib/tableFields.ts TRIAL_OPENS_USED) is the same sentence.
 */
export const cappedCount = (of: number = TRIAL_OPENS_DAILY) => `Today's ${of} free opens are used. More open tomorrow.`;

/**
 * The trial beside Free's prices (tester report 2026-12-12): a page that prices a company at 3 credits also says the trial
 * opens them free, and that the 3 credits apply on Free after it.
 */
export const TRIAL_THEN_FREE = `In your ${TRIAL_DAYS}-day trial a company opens free, up to ${TRIAL_OPENS_DAILY} a day. The credit prices here are Free's, after the trial.`;
