/**
 * What a member reads while their SOWs are read and checked: the questions, the small tabs over them, and every reason a file
 * could not be used. The rows and the buttons that Money already has come from lib/moneyWords.ts, so the check card and the
 * client's own page say the same. No em dash, the subject is named, a button is 2 to 4 words. Pure.
 */
import { ASK, dayLong, dollars, said } from "../moneyWords";
import type { Per } from "./pay";
import { CUR_NAME, type Cur } from "./values";

const EVERY: Record<Per, string> = { month: "a month", quarter: "a quarter", year: "a year", week: "a week", day: "a day", hour: "an hour" };
const SIGN: Partial<Record<Cur, string>> = { EUR: "€", GBP: "£", CAD: "C$", AUD: "A$", NZD: "NZ$", SGD: "S$", HKD: "HK$", INR: "₹", JPY: "¥" };
export const payWords = (cents: number, per: Per | null, cur: Cur = "USD"): string => {
  const n = dollars(cents);
  const exact = cents % 100 ? `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}` : n;
  const sum = cur === "USD" ? exact : cur === "CHF" ? `CHF ${exact.slice(1)}` : `${SIGN[cur] ?? "$"}${exact.slice(1)}`;
  return per ? `${sum} ${EVERY[per]}` : sum;
};

export const TAB = {
  none: "Not in the SOW",
  open: "Not settled yet",
  prices: "Two prices",
  dates: "Two dates",
  two: "The SOW says two things",
  check: "Please check",
  currency: "Not in dollars",
  noPrice: "No price in the SOW",
  ended: (day: string, today: string): string => `Ended ${dayLong(day, today)}`,
  onList: "On your list already",
};
/** The same tabs for what an app sent: there is no SOW to point at. */
export const TAB_APP = "Not known yet";

export const Q = {
  name: "Who is this SOW with?",
  nameField: "Client's name or website",
  kind: ASK.pays,
  monthly: (name: string): string => `How much does ${said(name)} pay each month?`,
  hourly: (name: string): string => `How much does ${said(name)} pay an hour?`,
  project: (name: string): string => `How much does ${said(name)} pay for the project?`,
  which: (name: string): string => `Which price did ${said(name)} choose?`,
  inDollars: (name: string, words: string): string => `${said(name)} pays ${words}. How much is that in US dollars?`,
  perMonth: (name: string, words: string): string => `${said(name)} pays ${words}. How much is that each month?`,
  hours: (name: string): string => `How many hours does ${said(name)} use in a usual month?`,
  minHours: (name: string): string => `What are the fewest hours ${said(name)} pays for?`,
  later: (name: string): string => `Does ${said(name)} pay more later?`,
  start: (name: string): string => `When does work for ${said(name)} start?`,
  until: (name: string): string => `How long is ${said(name)} locked in?`,
  ends: (name: string): string => `When does the project for ${said(name)} end?`,
  after: (until: string | null, today: string): string => (until ? ASK.after(until, today) : "What happens after the locked time?"),
  renews: (name: string): string => `How long does ${said(name)} renew for?`,
  early: (name: string, until: string | null, today: string): string => (until ? ASK.early(said(name), until, today) : `Can ${said(name)} leave before the locked time ends?`),
  notice: (name: string): string => `What notice must ${said(name)} give to opt out?`,
  signed: ASK.signed,
  ended: (name: string): string => `Are you still working with ${said(name)}?`,
  replaces: (name: string): string => `Does this SOW replace the one on file for ${said(name)}?`,
};
export const FIELD = { name: "Client's name or website", month: "Amount each month", hour: "Amount an hour", project: "Amount for the project", dollars: "Amount in US dollars", other: "Or another amount", days: "Days", hours: "Hours a month", date: "Pick a day" };

export const CHOICE = {
  monthly: "Month to month",
  renews: "Renews",
  ends: "Ends",
  months: (n: number): string => `${n} month${n === 1 ? "" : "s"}`,
  weeks: (n: number): string => `${n} weeks`,
  no: "No",
  yesNotice: (days: number): string => (days ? `Yes, ${days} days' notice` : "Yes, any day"),
  none: "None",
  days: (n: number): string => `${n} day${n === 1 ? "" : "s"}`,
  notSure: "Not sure",
  signed: "Yes, signed",
  notSigned: "Said yes, not signed",
  yes: "Yes",
  same: "No, the same price",
  replace: "Yes, replace it",
  both: "No, keep both",
  started: "It already started",
};

/** Rows Money's own forms don't have. */
export const LINE = {
  first: "Month 1 pays",
  firstMonths: (n: number): string => `First ${n} months pay`,
  oneTime: "One-time fee",
  after: "After that",
  agree: "Renews only if you both agree",
  monthly: "Month to month",
  renews: (months: number | undefined): string => (months ? `Renews for ${months} month${months === 1 ? "" : "s"}` : "Renews"),
  ends: "Ends",
  fromFirst: (n: number, unit: string): string => `${n} ${unit}${n === 1 ? "" : "s"} from the first day`,
};

/** Under a "Not in the SOW" question whose answer an app sent and Merlin could not find in the words it quoted. */
export const MISSING = {
  answer: "Answer the last question first.",
  money: "Type the amount, like $8,500.",
  date: "Pick a day, like March 31.",
  days: "Type the notice in days, like 30.",
  hours: "Type the hours in a usual month, like 25.",
  name: "Type the client's name or website.",
};

export type Refusal = "agree" | "picture" | "locked" | "old" | "empty" | "big" | "long" | "type" | "broken" | "invoice" | "none" | "wait" | "off" | "signin" | "full";
/** Why a file was not used, and what to do about it. */
export const REFUSED: Record<Refusal, string> = {
  agree: "Say yes once and Merlin reads your SOWs.",
  picture: "This file is a picture of a page, with no words to read. Upload the PDF or Word file it was made from, or type the terms in.",
  locked: "This file needs a password. Save a copy without one and upload that.",
  old: "This is an older Word file. Open it in Word, save it as .docx, then upload it.",
  empty: "This file is empty. Pick the SOW again.",
  big: "This file is over 25 MB. Export it as a smaller PDF and upload that.",
  long: "This file is over 60 pages. Upload the SOW on its own.",
  type: "Upload the SOW as a PDF or a Word file.",
  broken: "This file did not open. Save it again, then upload the new copy.",
  invoice: "This file is an invoice. Upload the SOW or agreement it is for.",
  none: "This file has no client or pay in it. Upload the SOW, or type the terms in.",
  wait: "That is a lot of files at once. Wait a few minutes, then add the rest.",
  off: "Reading SOWs isn't open yet.",
  signin: "Sign in to add your SOWs.",
  full: "You have 60 clients waiting to be checked. Check a few, then add more.",
};

/** Said once with a draft when the month's readings are used: Merlin read it alone, so more of it is a question. */
export const USED_UP = (of: number, day: string): string => `Your ${of} readings this month are used. New ones start ${day}.`;

/** Asked once, before the first file is read. */
export const AGREE = {
  tab: "Before the first one",
  title: "Can Anthropic read your SOWs for Merlin?",
  line: "Only the words of a file are sent. Merlin keeps the terms, not the file.",
  yes: "Yes, read them",
  no: "No, read without it",
  more: "Anthropic does not train on them. You check every term before it is saved. Say no and Merlin still reads what it can by itself, and asks you for the rest.",
};

/** "Say this to Claude: Find my signed SOWs and add my clients to Merlin." */
export const APP_SAY = "Find my signed SOWs and add my clients to Merlin.";
export const cur = (c: Cur): string => CUR_NAME[c];
