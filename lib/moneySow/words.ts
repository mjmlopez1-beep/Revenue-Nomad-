/**
 * What a member reads while their SOWs are read and checked: the questions, the small tabs over them, and every reason a file
 * could not be used. The rows and the buttons that Money already has come from lib/moneyWords.ts, so the check card and the
 * client's own page say the same. No em dash, the subject is named, a button is 2 to 4 words. Pure.
 */
import type { SowAsk } from "../moneyTypes";
import { ASK, dayLong, dollars, FORM, said } from "../moneyWords";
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

/** "$4,250 every two weeks", said back as the file says it. */
export const oftenWords = (cents: number, often: 24 | 26, c: Cur = "USD"): string => `${payWords(cents, null, c)} ${often === 26 ? "every two weeks" : "twice a month"}`;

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
  perMonth: (name: string, words: string): string => `${name === "this client" ? "This client" : said(name)} pays ${words}. How much is that each month?`,
  before: (name: string, day: string): string => `How much does ${said(name)} pay each month before ${day}?`,
  hours: (name: string): string => `How many hours does ${said(name)} use in a usual month?`,
  minHours: (name: string): string => `What are the fewest hours ${said(name)} pays for?`,
  later: (name: string): string => `Does ${said(name)} pay more later?`,
  change: (name: string): string => `Does the price for ${said(name)} change later?`,
  start: (name: string): string => `When does work for ${said(name)} start?`,
  until: (name: string): string => `How long is ${said(name)} locked in?`,
  ends: (name: string): string => `When does the project for ${said(name)} end?`,
  after: (until: string | null, today: string): string => (until ? ASK.after(until, today) : "What happens after the locked time?"),
  renews: (name: string): string => `How long does ${said(name)} renew for?`,
  payments: ASK.payments,
  onTop: ASK.onTop,
  first: ASK.first,
  cut: ASK.cut,
  early: (name: string, until: string | null, today: string): string => (until ? ASK.early(said(name), until, today) : `Can ${said(name)} leave before the locked time ends?`),
  notice: (name: string): string => `What notice must ${said(name)} give to opt out?`,
  signed: ASK.signed,
  ended: (name: string): string => `Are you still working with ${said(name)}?`,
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
  /** The one day they can opt out by. */
  byDay: (day: string): string => `Yes, once by ${day}`,
  onDay: (day: string): string => `On ${day}`,
  onDays: (n: number): string => `On ${n} set dates`,
  none: "None",
  days: (n: number): string => `${n} day${n === 1 ? "" : "s"}`,
  notSure: "Not sure",
  signed: "Yes, signed",
  notSigned: "Said yes, not signed",
  yes: "Yes",
  same: "No, the same price",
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
  /** The day their next month starts. A client who pays by the quarter or the year can leave at the end of one. */
  next: (every: number | undefined): string => (!every || every === 1 ? FORM.next : every === 3 ? "Next quarter starts" : every === 12 ? "Next year starts" : `Next ${every} months start`),
  /** Where the client's name goes, until the first question is answered. */
  noName: "No name yet",
  renews: (months: number | undefined): string => (months ? `Renews for ${months} month${months === 1 ? "" : "s"}` : "Renews"),
  ends: "Ends",
  /** What a project pays at the start and at the end, while one of the two days is still a question. */
  parts: (pay: readonly { at: string; cents: number }[], today: string): string => pay.map((p) => `${payWords(p.cents, null)} ${/^\d/.test(p.at) ? `on ${dayLong(p.at, today)}` : `at the ${p.at}`}`).join(", "),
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
/** What Save says when it is tapped with nothing picked and nothing typed. */
export function needOf(a: Pick<SowAsk, "k" | "type" | "choices">): string {
  const buttons = a.choices.length > 0;
  if (a.type === "name") return buttons ? "Pick the client first." : "Type the client's name first.";
  if (a.type === "money") return buttons ? "Pick a price first." : "Type the amount first.";
  if (a.type === "hours") return buttons ? "Pick the hours first." : "Type the hours first.";
  if (a.k === "notice") return "Pick a notice first.";
  if (a.k === "kind") return "Pick how they pay first.";
  if (a.k === "renewMonths" || (a.k === "until" && a.choices.some((c) => c.label === CHOICE.monthly))) return "Pick how long first.";
  if (a.type === "date") return "Pick a day first.";
  return "Pick an answer first.";
}

/** A file's name in a line: whole when it fits, else cut in the middle, so that its ending stays: "Norwood Dental … final v3.pdf". */
export function fileShort(name: string, most = 34): string {
  const letters = [...name.replace(/\s+/g, " ").trim()];
  if (letters.length <= most) return letters.join("");
  const back = Math.min(14, Math.floor(most / 2));
  // A word cut in two is left out, when most of the part still stands without it.
  const front = letters.slice(0, most - back - 3).join("");
  const end = letters.slice(-back).join("");
  const whole = front.replace(/[\s_-]+[^\s_-]*$/, "");
  const rest = end.replace(/^[^\s_-]*[\s_-]+/, "");
  return `${[...whole].length * 2 >= [...front].length ? whole : front} … ${[...rest].length * 2 >= back ? rest : end}`;
}

export type Refusal = "agree" | "picture" | "locked" | "old" | "empty" | "big" | "long" | "slow" | "upload" | "type" | "broken" | "invoice" | "none" | "wait" | "busy" | "off" | "signin" | "full";
/** Why a file was not used, and what to do about it. */
export const REFUSED: Record<Refusal, string> = {
  agree: "Say yes once and Merlin reads your SOWs.",
  picture: "This file is a picture of a page, with no words to read. Upload the PDF or Word file it was made from, or type the terms in.",
  locked: "This file needs a password. Save a copy without one and upload that.",
  old: "This is an older Word file. Open it in Word, save it as .docx, then upload it.",
  empty: "This file is empty. Pick the SOW again.",
  big: "This file is over 25 MB. Export it as a smaller PDF and upload that.",
  long: "This file is over 60 pages. Upload the SOW on its own.",
  slow: "This file took too long to read. Upload the SOW on its own.",
  upload: "This file took too long to upload. Try a smaller PDF.",
  type: "Upload the SOW as a PDF or a Word file.",
  broken: "This file did not open. Save it again, then upload the new copy.",
  invoice: "This file is an invoice. Upload the SOW or agreement it is for.",
  none: "This file has no client or pay in it. Upload the SOW, or type the terms in.",
  wait: "That is a lot of files at once. Wait a few minutes, then add the rest.",
  busy: "Merlin is busy right now. Try this file again in a minute.",
  off: "Reading SOWs isn't open yet.",
  signin: "Sign in to add your SOWs.",
  full: "You have 60 clients waiting to be checked. Check a few, then add more.",
};

/** The same on a screen of its own, where the member picks what to do next. `*` is the file's name. `type`: typing the terms in helps, whatever becomes of the file. */
const NO_FILE: Record<Refusal, { title: string; line?: string; short: string; type?: true }> = {
  agree: { title: REFUSED.agree, short: REFUSED.agree },
  picture: { title: "Merlin can't read *.", line: "The file is a photo of a page.", short: "Merlin can't read this scan.", type: true },
  locked: { title: "* needs a password.", line: "Save a copy without one and pick that.", short: "This file needs a password.", type: true },
  old: { title: "* is an older Word file.", line: "In Word, save it as .docx and pick that.", short: "This file is an older Word file.", type: true },
  empty: { title: "* is empty.", line: "Pick the SOW again.", short: "This file is empty." },
  big: { title: "* is over 25 MB.", line: "Save it as a smaller PDF and pick that.", short: "This file is over 25 MB.", type: true },
  long: { title: "* is over 60 pages.", line: "Pick the SOW on its own.", short: "This file is over 60 pages.", type: true },
  slow: { title: "* took too long to read.", line: "Pick the SOW on its own.", short: "This file took too long to read.", type: true },
  upload: { title: "* took too long to upload.", line: "Try a smaller PDF.", short: "This file took too long to upload.", type: true },
  type: { title: "Merlin can't read *.", line: "Pick a PDF or a Word file.", short: "Merlin reads PDF and Word files.", type: true },
  broken: { title: "* did not open.", line: "Save it again and pick the new copy.", short: "This file did not open.", type: true },
  invoice: { title: "* is an invoice.", line: "Pick the SOW or agreement it is for.", short: "This file is an invoice.", type: true },
  none: { title: "Merlin found no client or pay in *.", line: "Pick the SOW itself.", short: "This file has no client or pay in it.", type: true },
  wait: { title: "That is a lot of files at once.", line: "Wait a few minutes, then add the rest.", short: "Wait a few minutes, then try again." },
  busy: { title: "Merlin is busy right now.", line: "Try this file again in a minute.", short: "Merlin is busy. Try again in a minute." },
  off: { title: REFUSED.off, short: REFUSED.off },
  signin: { title: REFUSED.signin, short: REFUSED.signin },
  full: { title: "60 clients are waiting to be checked.", line: "Check a few, then add more.", short: "Check a few clients, then add more." },
};
/** A file that was not used, in the member's words. `say`: the whole of it in one go. `title`, `line`: a screen of its own. `short`: a card that shows the file's name already. */
export interface NotUsed {
  code: Refusal;
  say: string;
  title: string;
  line: string;
  short: string;
  type?: true;
}
export function notUsed(code: Refusal, file?: string | null, say: string = REFUSED[code]): NotUsed {
  const { title, line = "", short, type } = NO_FILE[code];
  const named = file?.trim() ? fileShort(file) : null;
  return { code, say, title: title.replace("*", () => named ?? (title.startsWith("*") ? "This file" : "this file")), line, short, ...(type ? { type } : {}) };
}

/** Said on a question when the month's readings are used: Merlin read the SOW alone, so more of it is asked. */
export const USED_UP = (of: number, day: string): string => `${of} SOWs read this month, more from ${day}.`;

/** Asked once, before the first file is read. */
export const AGREE = {
  tab: "Asked once",
  title: "Can Anthropic read your SOWs for Merlin?",
  line: "Only the words are sent, and only the terms are kept.",
  yes: "Yes, read them",
  no: "No, ask me more",
  more: "Anthropic does not train on them. You check every term before it is saved. If you say no, Merlin reads what it can by itself and asks you for the rest.",
};

/** Why nothing was saved of what an app sent, in words the app can act on. */
export class AppProblem extends Error {}

/** "Say this to Claude: Find my signed SOWs and add my clients to Merlin." */
export const APP_SAY = "Find my signed SOWs in my files and add my clients to Merlin.";
export const cur = (c: Cur): string => CUR_NAME[c];
