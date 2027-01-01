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
 * What a person's email or phone costs, each, on every plan, and only once their company is open to the member
 * (owner decision, Dec 23, 2026: 3 credits, as they cost real money to find). Never part of a company unlock.
 * The one place this number is written: the charge, the quotes and every screen read it (scripts/test-contact-price.mts).
 */
export const CONTACT_PRICE = 3;
/** What adding a person's missing email or phone earns, each (owner decision, Dec 23, 2026). Any other missing fact earns OTHER_EARN. */
export const CONTACT_EARN = 3;
/** What the member who added an email or phone earns, once, when another member confirms the same one (owner decision, Dec 24, 2026). */
export const CONTACT_CONFIRMED_EARN = 1;
/** What one other locked fact costs, and what one other missing fact earns. Confirming any fact, an email or phone included, earns OTHER_EARN too. */
export const OTHER_PRICE = 1;
export const OTHER_EARN = 1;
/** An email or a phone number (PAID_DETAILS). */
export const isContactDetail = (field: string) => (PAID_DETAILS as readonly string[]).includes(field);
/** What a lock costs, by its field: a company ("identity"), an email or phone, or any other fact. */
export const priceOf = (field: string) => (field === "identity" ? COMPANY_PRICE : isContactDetail(field) ? CONTACT_PRICE : OTHER_PRICE);
/** What adding this missing fact earns, by its field. */
export const earnsOf = (field: string) => (isContactDetail(field) ? CONTACT_EARN : OTHER_EARN);
/** The same, from a credit line's ref ("<record>.<field>"). */
export const earnsOfRef = (ref: string) => earnsOf(ref.slice(ref.lastIndexOf(".") + 1));
/** At this many credits or fewer the balance reads as low: the dearest single thing takes what is left, and with fewer it can't be opened. */
export const LOW_CREDITS = Math.max(COMPANY_PRICE, CONTACT_PRICE);
/** "1 credit", "2 credits". */
export const creditsSay = (k: number) => `${k.toLocaleString("en-US")} ${k === 1 ? "credit" : "credits"}`;
/** What opening a company costs on Free: "3 credits". It opens everything on the company but email and phone. */
export const COMPANY_SAY = creditsSay(COMPANY_PRICE);
/** Beside an email the member brought themselves (their files, their Google). It never costs a credit. */
export const YOURS_FREE = "Yours, free";
/** An email or a phone number: "3 credits". */
export const CONTACT_SAY = creditsSay(CONTACT_PRICE);
/** An email Your first reply opens free (lib/firstReply.ts). */
export const FREE_SAY = "free";
/**
 * A company with nothing on file but its name, website, LinkedIn page and logo opens for 0 credits, on every plan, and
 * takes none of the trial's opens or the day's unlocks, up to EMPTY_OPENS_DAILY a UTC day (owner order, Dec 25, 2026; lib/emptyRow.ts, CompanyRec.empty): the line and the button
 * where it is locked, the credit history's lines, and what a page left open is told when something was added there since.
 */
export const NOTHING_HERE = "Nothing is on file here yet.";
/** The same, said of a company from somewhere else: the message that it opened, and the connector's answers. */
export const NOTHING_THERE = "Nothing is on file there yet";
export const OPEN_EMPTY = "Open it free";
export const EMPTY_LINE = "Opened free, nothing was on file";
/** In the credit history: credits back for an email or phone that was in the member's own contacts when they paid (lib/ownContacts.ts). */
export const YOURS_REFUND = "Given back: already in your own contacts";
export const EMPTY_REFUND = "Given back: nothing was on file";
export const EMPTY_NO_MORE = `Something was added here since, so opening this company costs ${COMPANY_SAY} now. Nothing was spent.`;
/** What adding a missing email or phone earns: "3 credits". */
export const CONTACT_EARN_SAY = creditsSay(CONTACT_EARN);
/** What another member's confirmation of it adds: "1 more". */
export const CONTACT_CONFIRMED_SAY = `${CONTACT_CONFIRMED_EARN} more`;
/** The rule in one sentence, wherever earning is explained in full. */
export const CONTACT_CONFIRMED_RULE = `When another member confirms an email or phone number you added, you earn ${CONTACT_CONFIRMED_SAY}, once.`;
/** What any other fact costs or earns: "1 credit". */
export const OTHER_SAY = creditsSay(OTHER_PRICE);
export const OTHER_EARN_SAY = creditsSay(OTHER_EARN);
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
  pro: `Pro and Ultra open everything. Only a person's ${PAID_DETAILS_SAY} cost ${CONTACT_SAY} each.`,
  trial: `The trial is the same for ${TRIAL_OPENS_SAY}, each opened in full for 0 credits. Past that, more open tomorrow and nothing is spent.`,
  freeCompany: `On Free, opening a company costs ${COMPANY_SAY}, with everything on it but rates, emails and phones.`,
  /** A warm path opens the company (lib/paths/opens.ts). No source is named: the landing page reads this too. */
  warm: "A company where you know someone opens with no credit: a person in your own connections who is on Merlin's record there, or a fractional you are connected with on Merlin who worked there.",
  /** A company with nothing on file (CompanyRec.empty). */
  empty: "A company with nothing on file yet opens free, on every plan.",
  contact: `An email or phone number costs ${CONTACT_SAY} on every plan, where one is on file, once the company is open.`,
  earn: `Adding a missing email or phone number earns ${CONTACT_EARN_SAY}, and ${CONTACT_CONFIRMED_SAY} when another member confirms it. Any other missing fact earns ${OTHER_EARN_SAY}, and so does confirming one another member added, ${EARN_CAP_SAY}.`,
  find: `Looking a company up by its full name or website is ${FIND_SAY}.`,
} as const;

/** P1 to P12. P11 takes the company's name and the balance after; P7 the starting credits. */
export const PRICE_SAY = {
  /** P1 Free company. */
  freeCompany: `${CREDIT_RULES.freeCompany} Today's first move opens free.`,
  /** P2 Contact first. Emails and phones open only after their company. */
  contactFirst: "Unlock this company first to get emails and phones.",
  /** P3 Contact. */
  contact: CREDIT_RULES.contact,
  /** P4 Trial. */
  trial: `Your trial opens ${TRIAL_OPENS_SAY}, free. After ${TRIAL_OPENS_DAILY}, more open tomorrow. Nothing is charged.`,
  /** P5 Pro. */
  pro: "Pro opens every company, seat, rate and person. Only email and phone cost credits.",
  /** P6 Earn. */
  earn: `Add a fact Merlin doesn't have and earn ${OTHER_EARN_SAY}, or ${CONTACT_EARN} for an email or phone number, ${EARN_CAP_SAY}.`,
  /** P7 Start. */
  start: (n: number = STARTER) => `You start with ${n} credits. They never expire.`,
  /** P8 Invite. */
  invite: `Invite a fractional. You each get ${REFERRAL_BONUS} credits when they finish set-up.`,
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
