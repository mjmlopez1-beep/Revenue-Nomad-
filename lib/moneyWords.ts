/**
 * Money's words: every sentence, label, question and refusal its screens show, in one place (RN_MONEY, owner-approved Dec 24,
 * 2026: the drawings' own words). A phone and a computer print the same line, because there is only one.
 *
 *   names    said, own, shortNames            "Norwood Dental", "Norwood Dental's", "Norwood"
 *   numbers  dollars, rate, change, many      "$8,500", "$187.50", "+$2,500", "1 client", "3 clients"
 *   days     dayLong, dayShort, dayFull, monthWord, span
 *   the page headWords, gapWords, MOVE, BUTTON, CLIENT, ROW, TILE, GOAL, START, DRAFT
 *   forms    ASK, PICK, FORM, PLAN
 *   answers  SAY (what was done), NO (what is needed)
 *
 * The copy rules hold for all of it (CLAUDE.md): the subject is named, no em dash, one line of 12 words or fewer under a
 * headline, a button of 2 to 4 words. scripts/test-money-store.mts reads them at one and at many, and with long names.
 *
 * Pure: no I/O and relative imports only, so the browser and the server say the same.
 */
import { monthOf, monthsApart, plusDays, sameDay, type AfterTerm, type MoneyHead, type PayKind } from "./money";
import { TOO_MUCH } from "./priceTyped";
import { SITE_NEEDED } from "./siteNeeded";
import type { BookTerm, PlanChoice, TermField, WantNext } from "./moneyTypes";

/** What Money keeps at most. Each is said in words the moment it is met (NO, at the end). */
export const MONEY_LIMITS = { clients: 500, terms: 40, steps: 24, payments: 24, pauses: 24, name: 120, share: 120, note: 200, cents: TOO_MUCH, hours: 744, weekHours: 168, jobHours: 10_000, notice: 365, months: 120, agreements: 1000 };

/* ---------- numbers ---------- */

const group = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
/** 25, 12.5, 1,200: a count that may have a part of one. */
const num = (n: number) => (Number.isInteger(n) ? group(n) : String(Math.round(n * 100) / 100));
/** Whole dollars: "$8,500", "-$750". */
export const dollars = (cents: number): string => {
  const n = Math.round(Math.abs(cents) / 100);
  return `${cents < 0 && n ? "-" : ""}$${group(n)}`;
};
/** An hour's price keeps its cents: "$187.50". */
export const rate = (cents: number): string => {
  const c = Math.round(Math.abs(cents));
  return c % 100 ? `$${group(Math.floor(c / 100))}.${String(c % 100).padStart(2, "0")}` : dollars(c);
};
/** A change, with its sign: "+$2,500", "-$500", "$0". */
export const change = (cents: number): string => (Math.round(cents / 100) > 0 ? `+${dollars(cents)}` : dollars(cents));
/** A share alone, as a client's pay: what it comes to a month, about. */
export const shareAbout = (cents: number): string => `about ${dollars(cents)}`;
/** What is missing: never "$0 short". */
const missing = (cents: number) => dollars(Math.max(100, cents));
/** "1 client", "3 clients", "1,200 clients". */
export const many = (n: number, one: string, more = `${one}s`): string => `${group(n)} ${n === 1 ? one : more}`;
/** "Coppervale", "Coppervale and Norwood", "Coppervale, Norwood and Kestrel". */
export const list = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
/** "25 hours", "1 hour", "12.5 hours". */
export const hoursWord = (n: number): string => `${num(n)} ${n === 1 ? "hour" : "hours"}`;
/** A small number inside a sentence: "three deals". */
const countWord = (n: number): string => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] ?? group(n);
export const monthsWord = (n: number): string => many(n, "month");
export const daysWord = (n: number): string => many(n, "day");
/** Hours as they were agreed: "25 hours a month", "up to 40 hours a month", "10 hours a week", "40 hours in all". */
export function hoursOf(t: Pick<BookTerm, "hours" | "hoursPer" | "hoursAre">, n = t.hours): string {
  if (n === undefined) return t.hoursPer === "day" ? "days not known yet" : "hours not known yet";
  if (t.hoursPer === "day") return `${t.hoursAre ? "up to " : ""}${daysWord(n)} a month`;
  return `${t.hoursAre ? "up to " : ""}${hoursWord(n)} ${t.hoursPer === "job" ? "in all" : t.hoursPer === "week" ? "a week" : "a month"}`;
}
/** Somebody's own words inside a line: cut at a word when they are long. */
export const brief = (s: string): string => (s.length <= FITS ? s : `${s.slice(0, FITS).replace(/\s+\S*$/, "")}...`);

/* ---------- names ---------- */

/** A company the member has not opened. In a sentence it is "this company". */
export const LOCKED = "Locked company";
/** A short name that opens a line or stands alone: "This company". */
export const opens = (short: string): string => short.replace(/^this company\b/, "This company");
/** The most of a name one sentence carries. */
const FITS = 40;
/** "Norwood Dental, LLC" is "Norwood Dental" in a sentence, and a very long name stops at a word. The whole name is on the page beside its logo. */
export function said(name: string): string {
  // Cut before any pattern reads it.
  let s = (typeof name === "string" ? name : "").slice(0, 3 * MONEY_LIMITS.name).replace(/\s+/g, " ").trim();
  if (s === LOCKED) return "this company";
  s = s.replace(/[,\s]+(?:inc|incorporated|llc|l\.l\.c|ltd|corp|plc|pllc|gmbh|llp)\.?$/i, "") || s;
  if (s.length > FITS) {
    const cut = s.slice(0, FITS + 1);
    const at = cut.lastIndexOf(" ");
    s = (at > 12 ? cut.slice(0, at) : s.slice(0, FITS)).replace(/[\s,;:&/+.-]+$/, "");
    for (let k = 0; k < 3; k++) s = s.replace(/\s+(?:and|of|the|for|in|at|de|&)$/i, "");
  }
  // "Acme Inc." at the end of a line would end it twice.
  return s.replace(/\.$/, "") || "this client";
}
/** The name where a sentence opens with it. A brand written "eBay" stays so. */
const open = (name: string) => (name === LOCKED ? "This company" : said(name));
const apostrophe = (s: string) => (/s$/i.test(s) ? `${s}'` : `${s}'s`);
/** "Norwood Dental's", "Pinecrest Labs'". */
export const own = (name: string): string => apostrophe(said(name));
/** First words that don't name a company by themselves. */
const PLAIN = new Set(
  "the a an first new big great greater north south east west northern southern eastern western central pacific atlantic american america united national international global general premier royal grand old young blue green red black white gold golden silver bright best smart true open next one two three four saint san santa los las el la le mount lake port fort health healthy bank city county digital modern advanced applied integrated strategic total universal super good better direct family community".split(" "),
);
/**
 * Every name's short form, for a headline: "Coppervale" for Coppervale Health. The whole name where one word would not say who
 * it is ("First Street Bank"), or where two of the member's companies share it ("Larkfield Energy", "Larkfield Systems").
 */
export function shortNames(names: readonly string[]): (name: string) => string {
  const firstOf = (n: string) => said(n).split(" ")[0].replace(/[,;:]+$/, "");
  const seen = new Map<string, Set<string>>();
  for (const n of names) {
    const k = firstOf(n).toLowerCase();
    (seen.get(k) ?? seen.set(k, new Set()).get(k)!).add(said(n).toLowerCase());
  }
  return (name) => {
    const whole = said(name);
    if (name === LOCKED) return whole;
    const one = firstOf(name);
    const k = one.toLowerCase();
    return one.length < 4 || PLAIN.has(k) || /[&+/]/.test(one) || (seen.get(k)?.size ?? 0) > 1 ? whole : one;
  };
}

/* ---------- days and months ---------- */

const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLong = (month: string): string => LONG[Number(month.slice(5, 7)) - 1] ?? month;
export const monthShort = (month: string): string => SHORT[Number(month.slice(5, 7)) - 1] ?? month;
/** A month's name alone is enough for the ones around now: the year is said for those past them. */
const near = (month: string, today: string) => {
  const n = monthsApart(monthOf(today), month);
  return n > -6 && n < 12;
};
/** "February", or "February 2028" when it is a year away. */
export const monthWord = (month: string, today: string): string => (near(month, today) ? monthLong(month) : `${monthLong(month)} ${month.slice(0, 4)}`);
/** "Feb", or "Feb 2028". */
export const monthWordShort = (month: string, today: string): string => (near(month, today) ? monthShort(month) : `${monthShort(month)} ${month.slice(0, 4)}`);
const dayNo = (day: string) => Number(day.slice(8, 10));
/**
 * A day more than six months ahead has its year once that is another one: "September 30", said on November 30, was two months
 * ago. So has a day eleven months ahead: "October 30" said on November 1 is two days ago.
 */
const farYear = (day: string, today: string) => {
  const n = monthsApart(monthOf(today), monthOf(day));
  return near(monthOf(day), today) && n < 11 && !(n > 6 && day.slice(0, 4) !== today.slice(0, 4)) ? "" : `, ${day.slice(0, 4)}`;
};
/** "March 31", or "March 31, 2028" when it is a year away. */
export const dayLong = (day: string, today: string): string => `${monthLong(day)} ${dayNo(day)}${farYear(day, today)}`;
/** "Mar 31", or "Mar 31, 2028". */
export const dayShort = (day: string, today: string): string => `${monthShort(day)} ${dayNo(day)}${farYear(day, today)}`;
/** "March 31, 2027", where the year is part of the fact. */
export const dayFull = (day: string): string => `${monthLong(day)} ${dayNo(day)}, ${day.slice(0, 4)}`;
/** A client's last day once it is gone by: with its year as soon as that was another one. "November 19, 2026", said in January. */
export const dayGone = (day: string, today: string): string => (day < today && day.slice(0, 4) !== today.slice(0, 4) ? dayFull(day) : dayLong(day, today));
const dayGoneShort = (day: string, today: string): string => (day < today && day.slice(0, 4) !== today.slice(0, 4) ? `${monthShort(day)} ${dayNo(day)}, ${day.slice(0, 4)}` : dayShort(day, today));
/** "Feb to Jul", or "Feb" for one month. A stretch of a year or more says its last year. */
export function span(from: string, to: string, today: string): string {
  if (from === to) return monthWordShort(from, today);
  return monthsApart(from, to) < 12 ? `${monthShort(from)} to ${monthShort(to)}` : `${monthWordShort(from, today)} to ${monthShort(to)} ${to.slice(0, 4)}`;
}
/** "Apr 1 to Sep 30". */
export const daySpan = (from: string, to: string, today: string): string => `${dayShort(from, today)} to ${dayShort(to, today)}`;
/** The last day of so many months of work from `from`: six from Apr 1 is Sep 30. */
export const lastDayOf = (from: string, months: number): string => plusDays(sameDay(from, months), -1);
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
/** "January 6", or "today". */
const byDay = (day: string, today: string): string => (day === today ? "today" : dayLong(day, today));
/** "11 days left", "1 day left", "Last day". */
export const leftWords = (today: string, day: string): string => {
  const n = daysBetween(today, day);
  return n <= 0 ? "Last day" : `${daysWord(n)} left`;
};

/* ---------- what a client pays ---------- */

/** "a month", "a quarter", "every 6 months", "a year". */
export const everyWord = (every: number | undefined): string => (!every || every === 1 ? "a month" : every === 3 ? "a quarter" : every === 12 ? "a year" : `every ${every} months`);
/** What a client can opt out of: "the next month", "the next quarter". */
const cycleWord = (every: number | undefined) => (!every || every === 1 ? "month" : every === 3 ? "quarter" : every === 12 ? "year" : `${every} months`);
/** "30 days' notice", "1 day's notice". */
const noticeOf = (days: number) => `${days === 1 ? "1 day's" : `${group(days)} days'`} notice`;

export const KIND_WORDS: Record<PayKind, string> = { retainer: "Retainer", project: "Project", hourly: "Hourly" };
export const AFTER_WORDS: Record<AfterTerm, string> = { monthly: "Month to month", renews: "Renews", ends: "Ends" };
export const WANT_WORDS: Record<WantNext, string> = { retainer: "Retainer", project: "New project", nothing: "Nothing" };

/* ---------- the headline and the line under it ---------- */

/** The months the goal is missed in the best case. */
export interface GapFacts {
  /** The first, and the last. */
  month: string;
  last: string;
  /** The most that is missing in one of them, and whether another misses less. */
  by: number;
  upTo: boolean;
  /** How many, and whether that is every month from the first to the last. */
  n: number;
  whole: boolean;
  /** They run to the end of the twelve. */
  end: boolean;
}
/** "From August you are $7,500 short.", "In August you are $7,500 short.", "From July you are up to $19,700 short." */
export function gapWords(g: GapFacts, today: string): string {
  const by = `you're ${g.upTo ? "up to " : ""}${missing(g.by)} short.`;
  if (g.n === 1) return `In ${monthWord(g.month, today)} ${by}`;
  if (g.whole && g.end) return `From ${monthWord(g.month, today)} ${by}`;
  if (g.whole) return `From ${monthWord(g.month, today)} to ${monthWord(g.last, today)} ${by}`;
  // "In 6 months" would read as half a year from now.
  return `In ${group(g.n)} of 12 months ${by}`;
}

export interface HeadFacts {
  today: string;
  /** The proposals the headline names, by their short names, and the clients who must renew for it. */
  deals: string[];
  stay: string[];
  /** All of them pay month to month. */
  rolling?: boolean;
  /** Where the goal is missed again after the headline's month. */
  gap: GapFacts | null;
  /** The goal's first month among the twelve. */
  goalFrom: string | null;
  /** Clients with an agreement running, and the only one when there is one (its whole name). */
  running: number;
  only: string | null;
  /** On the list at all, and with an agreement on file (running or over). */
  listed: number;
  paid: number;
  /** A project is signed in these months: money is coming, only none of it by the month. */
  once: boolean;
  /** The first month with committed pay when none is committed now, and whether every month commits the same. */
  firstCommitted: string | null;
  level: boolean;
}
/** The one fact Money opens on, and the one line under it. */
export function headWords(h: MoneyHead, x: HeadFacts): { title: string; line: string | null } {
  const m = (month: string) => monthWord(month, x.today);
  const now = monthOf(x.today);
  const later = x.goalFrom && x.goalFrom > now ? x.goalFrom : null;
  const gap = x.gap ? gapWords(x.gap, x.today) : null;
  switch (h.k) {
    case "empty":
      if (!x.listed) return { title: START.title, line: null };
      if (!x.paid) return { title: "Add what you earn from your clients.", line: null };
      return { title: x.running ? "No income in the next 12 months yet." : "Every contract on your list has ended.", line: null };
    case "at-goal":
      if (h.end) return { title: later ? `You're past your goal from ${m(later)} on.` : "You're past your goal all 12 months.", line: null };
      return { title: later ? `You're past your goal from ${m(later)} to ${m(h.to)}.` : `You're past your goal to the end of ${m(h.to)}.`, line: gap };
    case "goal-if": {
      const sign = x.deals.length > 2 ? `${countWord(x.deals.length)} deals sign` : x.deals.length ? `${list(x.deals)} ${x.deals.length === 1 ? "signs" : "sign"}` : "";
      // Month to month there is nothing to renew: they keep paying.
      const [one, more] = x.rolling ? ["keeps paying", "keep paying"] : ["renews", "renew"];
      const stay = !x.stay.length ? "" : x.stay.length === 1 ? `${x.stay[0]} ${one}` : `your clients ${more}`;
      return { title: `You pass ${dollars(h.goal)} in ${m(h.month)} if ${[sign, stay].filter(Boolean).join(" and ") || `your clients ${more}`}.`, line: gap };
    }
    case "short": {
      const by = `${h.gap.upTo ? "up to " : ""}${missing(h.gap.by)}`;
      return { title: h.gap.month > now ? `You're ${by} short of your goal from ${m(h.gap.month)}.` : `You're ${by} short of your goal.`, line: null };
    }
    case "none-after":
      return { title: `Nothing is committed after ${m(h.month)}.`, line: !h.rolling ? null : x.only ? `${open(x.only)} is month to month.` : "Your clients are all month to month." };
    case "drops":
      return { title: h.to > 0 ? `Committed income falls to ${dollars(h.to)} in ${m(h.month)}.` : `Nothing is committed in ${m(h.month)}.`, line: null };
    case "steady":
      if (h.cents <= 0) return { title: x.firstCommitted ? `Committed income starts in ${m(x.firstCommitted)}.` : x.once ? "No monthly income is committed yet." : "Nothing is committed yet.", line: null };
      return { title: `${x.level ? "" : "At least "}${dollars(h.cents)} is committed every month.`, line: null };
  }
}

/* ---------- the start ---------- */

export const START = {
  title: "See which month your income drops.",
  private: "Prices you add here stay with you.",
  /** The three ways in, each with its one line. */
  upload: { title: "Upload your SOWs", line: "PDF or Word" },
  app: { title: "Ask Claude or ChatGPT", line: "If your SOWs are there" },
  type: { title: "Add your existing clients" },
  already: (n: number): string => `${group(n)} already on Merlin`,
  /** The list of names waiting for pay. */
  list: "What do you earn from each client?",
  add: "Client name or website",
  shared: "Shared on Merlin",
  won: (month: string, today: string): string => `You won this in ${monthWord(month, today)}`,
};
export const needPayWords = (n: number): string => (n === 1 ? "1 client needs a price" : `${group(n)} clients need a price`);

/* ---------- the numbers on top ---------- */

export const TILE = {
  committed: "Committed",
  best: "Best case",
  /** The one that names its month: "Committed for January". */
  now: (month: string, today: string): string => `Committed for ${monthWord(month, today)}`,
  renewals: (month: string, today: string): string => `Up for renewal by ${monthWord(month, today)}`,
  proposals: "Proposals out",
  growth: "Client growth this year",
  /** Beside a number that is a month's pay. */
  month: "a month",
  /** Beside Proposals out: "a month", "once", "a month plus $15,000 once". */
  a: (monthly: number, once: number): string => (once && monthly ? `a month plus ${dollars(once)} once` : once ? "once" : "a month"),
};
export const ADD_PRICE = "Add a price";
export const ADD_START = "Add a start date";
export const ADD_END = "Add the last day";
/** One button: "Add a price to 1 proposal", "Add a start month to 2 proposals". */
/** `button` null: each lacks something else. */
export const uncountedWords = (n: number, button: string | null): string => (button ? `${button} to ${many(n, "proposal")}` : `Finish ${many(n, "proposal")}`);
export const leftOutWords = (n: number): string => `${many(n, "deal")} left out`;

/* ---------- today's moves ---------- */

const monthLast = (start: string, months: number) => monthOf(lastDayOf(`${start}-01`, months));
export const MOVE = {
  optOut: (name: string, every: number | undefined, by: string, today: string): string => `${open(name)} can opt out of the next ${cycleWord(every)} until ${byDay(by, today)}.`,
  /** Four or more of them in one month are one card: "24 clients can opt out in January.", "First on January 6". */
  optOuts: (n: number, month: string, today: string): string => `${many(n, "client")} can opt out in ${monthWord(month, today)}.`,
  firstOn: (day: string, today: string): string => (day === today ? "First one today" : `First on ${dayLong(day, today)}`),
  /** On each line of that card: "Can opt out until January 6". */
  until: (day: string, today: string): string => `Can opt out until ${byDay(day, today)}`,
  renew: (name: string, by: string, today: string): string => (by === today ? `Talk to ${said(name)} today.` : `Talk to ${said(name)} before ${dayLong(by, today)}.`),
  /** Its terms end by themselves: there is nothing to opt out of, only a day to renew by. */
  ends: (name: string, until: string, today: string): string => (until === today ? `Ask ${said(name)} to renew today.` : `Ask ${said(name)} to renew before ${dayLong(until, today)}.`),
  /** `ends`: that day is the last of the contract. Else it is only how far the pay is certain, as with notice from month to month. */
  committedTo: (day: string, today: string, ends: boolean): string => `${ends ? "Contract ends" : "Committed through"} ${dayLong(day, today)}`,
  endedOn: (day: string, today: string): string => `Ended ${dayShort(day, today)}`,
  project: (name: string): string => (name === LOCKED ? "Turn this project into a retainer." : `Turn the ${said(name)} project into a retainer.`),
  nextProject: (name: string): string => `Offer ${said(name)} a new project.`,
  projectEnds: (day: string, today: string): string => `Project ${day < today ? "ended" : "ends"} ${dayShort(day, today)}`,
  still: { title: (name: string): string => `Are you still working with ${said(name)}?`, yes: "Yes, still working", no: "No, it ended" },
  moved: (name: string, month: string, today: string): string => `${open(name)} moved to ${monthWord(month, today)}.`,
  movedMany: (n: number, month: string, today: string): string => `${many(n, "deal")} moved to ${monthWord(month, today)}.`,
  together: (monthly: number, once: number): string | null => {
    const sum = [monthly ? `${dollars(monthly)} a month` : "", once ? `${dollars(once)} once` : ""].filter(Boolean).join(" and ");
    return sum ? `Together they're worth ${sum}.` : null;
  },
  notSigned: (month: string, today: string): string => `Not signed in ${monthWord(month, today)}`,
  notSignedYet: "Not signed yet",
  movedTimes: (n: number): string => (n === 1 ? "Moved once" : `Moved ${group(n)} times`),
  /** When a proposal runs, as Pipeline says it: "$12,000 a month from March to August.", "$15,000 once in March." */
  runs: (cents: number, once: boolean, start: string, months: number | undefined, today: string): string => {
    const from = monthWord(start, today);
    if (once) return `${dollars(cents)} once in ${from}.`;
    if (!months) return `${dollars(cents)} a month from ${from}.`;
    return months === 1 ? `${dollars(cents)} for ${from}.` : `${dollars(cents)} a month from ${from} to ${monthWord(monthLast(start, months), today)}.`;
  },
  /** The same after its month passed: "$12,000 a month now runs from March to August.", "$15,000 once now counts in March." */
  runsNow: (cents: number, once: boolean, start: string, months: number | undefined, today: string): string => {
    const from = monthWord(start, today);
    if (once) return `${dollars(cents)} once now counts in ${from}.`;
    if (!months) return `${dollars(cents)} a month now runs from ${from}.`;
    return months === 1 ? `${dollars(cents)} now counts in ${from}.` : `${dollars(cents)} a month now runs from ${from} to ${monthWord(monthLast(start, months), today)}.`;
  },
  /** With two of them at one company, each says its pay, and its month when the pay is the same too: "Is the $3,500 a month Pinecrest Labs deal from March still real?" */
  real: (name: string, pay?: string, month?: string): string => {
    const which = month ? ` from ${month}` : "";
    if (name === LOCKED) return pay ? `Is the ${pay} deal${which} still real?` : "Is this deal still real?";
    return `Is the ${pay ? `${pay} ` : ""}${said(name)} deal${which} still real?`;
  },
  outOf: (cents: number): string => `${dollars(cents)} doesn't count until you answer.`,
  back: (name: string, month: string | null, today: string): string => `Did work start again at ${said(name)}${month ? ` in ${monthWord(month, today)}` : ""}?`,
  /** One agreement of theirs ended, and they are still paying another. */
  stillPays: { title: (name: string, pays: string): string => `Does ${said(name)} still pay ${pays}?`, yes: "Yes, they do", no: "No, that ended" },
  /** Won on the Pipeline page: counted already, and said so. A client they had before signed new terms. */
  won: {
    label: "From your Pipeline",
    client: (name: string): string => `${open(name)} is a client now.`,
    terms: (name: string): string => `${open(name)} signed new terms.`,
    many: (n: number): string => `${many(n, "won deal")} ${n === 1 ? "is a client" : "are clients"} now.`,
    /** "$12,000 a month from February for 6 months.", "$12,000 a month from February.", "$15,000 once until February 26." */
    line: (t: Pick<BookTerm, "kind" | "start" | "until">, pays: string, today: string): string => {
      if (t.kind === "project") return `${pays}${t.until ? ` until ${dayLong(t.until, today)}` : ""}.`;
      const months = t.start && t.until ? monthsApart(monthOf(t.start), monthOf(plusDays(t.until, 1))) : 0;
      const whole = months > 0 && lastDayOf(t.start!, months) === t.until;
      return `${pays}${t.start ? ` from ${t.start.endsWith("-01") ? monthWord(monthOf(t.start), today) : dayLong(t.start, today)}` : ""}${whole ? ` for ${monthsWord(months)}` : t.until ? ` to ${dayLong(t.until, today)}` : ""}.`;
    },
    /** With a fee paid once beside it: "... for 6 months plus $4,500 once." */
    and: (line: string, once: number): string => `${line.replace(/\.$/, "")} plus ${dollars(once)} once.`,
    /** What is still missing, one question at a time. */
    pay: (name: string): string => `What do you earn from ${said(name)}?`,
    start: (name: string): string => `When does work start at ${said(name)}?`,
    end: (name: string): string => (name === LOCKED ? "When does this project end?" : `When does the ${said(name)} project end?`),
  },
  /** They said yes, and nothing is signed. */
  didSign: (name: string, pay?: string, month?: string): string => `Did ${said(name)} sign${pay ? ` for ${pay}` : ""}${month ? ` from ${month}` : ""}?`,
  onPause: (to: string | null, today: string): string => (to ? `Paused through ${monthWord(to, today)}` : "Paused"),
};
/** The buttons under them, 2 to 4 words. */
export const BUTTON = {
  ask: (months: number): string => `Ask for ${monthsWord(months)}`,
  plan: "Plan the renewal",
  retainer: "Draft retainer",
  nextProject: "Offer a project",
  pickDay: "Pick a day",
  signed: "They signed",
  followUp: "Follow up",
  month: "Change date",
  lost: "Deal is lost",
  stillReal: "Still real",
  oneByOne: "Go one by one",
  keep: (month: string, today: string): string => `Keep in ${monthWord(month, today)}`,
  backOn: "Yes, it did",
  notYet: "Not yet",
  addPay: "Add price",
  goal: "Set a goal",
  changeGoal: "Change goal",
  find: "Find a client",
  months: "Next 12 months",
  byClient: "See by client",
  changed: "Something changed",
  renewal: "Draft renewal",
  seeThem: "See them",
  looksRight: "Looks right",
  changeIt: "Change it",
  /** The other choice under "Replaces $4,000 a month": both count. */
  extra: "It's extra work",
  addStart: ADD_START,
  addEnd: ADD_END,
};
/** What three cards leave out. `month`: when the last of them could be gone, if leaving is what they are all about. */
export const moreWords = (n: number, month: string | null, today: string): string => (month ? `${group(n)} more can opt out by ${monthWord(month, today)}.` : `${group(n)} more to check.`);

/* ---------- one client ---------- */

export const CLIENT = {
  /** Under the name on Money. */
  committedTo: (day: string, today: string, ends: boolean): string => `${ends ? "Contract ends" : "Committed through"} ${dayShort(day, today)}`,
  monthly: "Month to month",
  starts: (day: string, today: string): string => `Starts ${dayShort(day, today)}`,
  lastDay: (day: string, today: string): string => `Last day ${dayGoneShort(day, today)}`,
  ended: (day: string, today: string): string => `Ended ${dayGoneShort(day, today)}`,
  project: (day: string, today: string): string => (day < today ? `Project ended ${dayGoneShort(day, today)}` : `Project ends ${dayShort(day, today)}`),
  noPay: "No price yet",
  unsigned: "Said yes",
  /** What a new agreement by the month would take the place of. */
  replaces: (pays: string): string => `Replaces ${pays}`,
  /** On "They renewed", when they pay for more than one thing: the renewal is about the main one. */
  goesOn: (pays: string): string => `${pays[0].toUpperCase()}${pays.slice(1)} for the other work stays the same.`,
  /** The line of someone who pays by the month or the hour inside a locked time. */
  lockedTo: (day: string, today: string): string => `Contract ends ${dayShort(day, today)}`,
  /** Under the name on the client's own page. */
  sub: {
    monthly: (pays: string): string => pays,
    locked: (pays: string, until: string, today: string): string => `${pays} to ${dayLong(until, today)}`,
    project: (amount: string, until: string, today: string): string => `${amount} project ${until < today ? "ended" : "ends"} ${dayGone(until, today)}`,
    starts: (pays: string, day: string, today: string): string => `${pays} from ${dayLong(day, today)}`,
    /** The day itself is the first thing under it. */
    leaving: (pays: string): string => pays,
    unsigned: (pays: string): string => `${pays} once they sign`,
    ended: (pays: string, day: string, today: string): string => `${pays} until ${dayGone(day, today)}`,
  },
  /** The headline of the client's own page: "$25,500 of $102,000 is committed." */
  title: (committed: number, best: number, once: number, sign = 0): string =>
    committed ? (best > committed ? `${dollars(committed)} of ${dollars(best)} is committed.` : `${dollars(committed)} is committed.`) : best > sign ? `${dollars(best)} best case.` : sign ? `${dollars(sign)} if they sign.` : once ? `${dollars(once)} once.` : "No pay in the next 12 months.",
  /** The same for someone in the past: they left, a project is done, or a contract ended by its own terms. */
  gone: (name: string, how: "left" | "project" | "ended"): string =>
    how === "left" ? `${open(name)} has left.` : how === "project" ? (name === LOCKED ? "This project is done." : `The ${said(name)} project is done.`) : name === LOCKED ? "This contract has ended." : `${apostrophe(open(name))} contract has ended.`,
  addPay: (name: string): string => `Add what you earn from ${said(name)}.`,
  /** How they pay, in the computer's table. */
  type: { share: "Commission", retainer: "Retainer", monthly: "Monthly", project: "Project", hourly: "Hourly", none: "No price yet" },
  per: { once: "one time", hour: "an hour", day: "a day" },
  once: (cents: number): string => `${dollars(cents)} once`,
  /** "$250 an hour for about 25 hours a month", "$250 an hour for up to 40 hours in all". Hours nobody knows yet are left out. */
  hourlyOf: (cents: number, t: Pick<BookTerm, "hours" | "minHours" | "hoursPer" | "hoursAre">): string => {
    const n = t.hours === undefined && !t.minHours ? undefined : Math.max(t.hours ?? 0, t.minHours ?? 0);
    return `${rate(cents)} ${t.hoursPer === "day" ? "a day" : "an hour"}${n === undefined ? "" : ` for ${t.hoursAre ? "" : "about "}${hoursOf(t, n)}`}`;
  },
  facts: {
    committedTo: "Committed through",
    optOut: "Last day to opt out",
    thenMonthly: "Then month to month",
    renews: (months: number): string => `Renews for ${monthsWord(months)}`,
    ends: "Contract ends",
    projectEnds: "Project ends",
    lastDay: "Last day",
    starts: "Starts",
    paused: "Paused",
    early: "Can leave early",
    newPrice: (month: string, today: string): string => `New price in ${monthWord(month, today)}`,
    hours: "Usual hours",
    days: "Usual days",
    minHours: "Minimum hours",
    most: "Maximum hours",
    nextPay: "Next payment",
    first: "First payment",
    cut: "Can cut the hours",
    aMonth: (n: number): string => `${num(n)} a month`,
    /** A new agreement beside what they pay now: "$9,350 from April 1". */
    waits: "Not signed yet",
  },
  none: "None",
  /** Why a last day is ready to tap: they said so in time, they say so today, or it is the one on file. */
  toldBy: (day: string, today: string): string => `They told you by ${dayLong(day, today)}`,
  toldToday: "They tell you today",
  onFile: "On file now",
  paused: (from: string, to: string | null, today: string): string => (to ? `Paused ${span(from, to, today)}` : `Paused from ${monthWord(from, today)}`),
  pausedValue: (from: string, to: string | null, today: string): string => (to ? (from === to ? monthWord(from, today) : `${monthWord(from, today)} to ${monthWord(to, today)}`) : `From ${monthWord(from, today)}`),
};

/* ---------- a row of the twelve months ---------- */

export const ROW = {
  committedTo: (day: string, today: string, ends: boolean): string => `${ends ? "Contract ends" : "Committed through"} ${dayShort(day, today)}`,
  committed: "Committed",
  optOut: (day: string, today: string): string => `Can opt out until ${dayShort(day, today)}`,
  cut: (day: string, today: string): string => `Can cut hours until ${dayShort(day, today)}`,
  ifRenews: "If they renew",
  /** The same months of a client with no end day: there is nothing to renew. */
  rolling: "Month to month",
  proposal: "Proposal out",
  newTerms: "New terms proposed",
  unsigned: "Said yes",
  project: "One-time project",
  projectMaybe: "Proposed one-time project",
  sum: (committed: number, once: number): string => (committed ? `${dollars(committed)} committed` : once ? "Signed one-time project" : "Nothing committed yet"),
  oneTime: "Proposed one-time project",
  months: (cents: number, from: string, to: string, today: string): string => `${dollars(cents)} a month ${from === to ? "in" : "from"} ${span(from, to, today)}`,
  runsOn: (cents: number, from: string, today: string): string => `${dollars(cents)} a month from ${monthWord(from, today)}`,
  once: (cents: number, month: string, today: string): string => `${dollars(cents)} once in ${monthWordShort(month, today)}`,
  marks: {
    optOut: (day: string, today: string): string => `Can opt out until ${dayShort(day, today)}`,
    ends: (day: string, today: string): string => `Ends ${dayShort(day, today)}`,
    starts: (day: string, today: string): string => `Starts ${dayShort(day, today)}`,
  },
};

/* ---------- the goal ---------- */

export const GOAL = {
  ask: "What do you want to earn each month?",
  when: "Starting when?",
  other: "Another month",
  today: "Committed today",
  toGo: "To go",
  raise: "+ Raise the goal later in the year",
  set: "Set my goal",
  clear: "Clear my goal",
  private: "Only you see your goal.",
  amount: (cents: number): string => `${dollars(cents)} a month`,
  chip: (cents: number): string => `Goal ${dollars(cents)}`,
  see: (month: string, today: string): string => `See ${monthWord(month, today)}`,
};
/** The card about the goal: "You are $7,500 short of your goal from August." */
export function goalCard(g: GapFacts, today: string): string {
  const by = `You're ${g.upTo ? "up to " : ""}${missing(g.by)} short of your goal`;
  if (g.n === 1) return `${by} in ${monthWord(g.month, today)}.`;
  if (g.whole && g.end) return `${by} from ${monthWord(g.month, today)}.`;
  return g.whole ? `${by} from ${monthWord(g.month, today)} to ${monthWord(g.last, today)}.` : `${by} in ${group(g.n)} of 12 months.`;
}

/* ---------- drafts: an SOW that was read, or what an app sent ---------- */

export const DRAFT = {
  found: (n: number): string => (n === 1 ? "1 client is ready to check." : `${group(n)} clients are ready to check.`),
  of: (k: number, n: number, thing = "SOW"): string => `${thing} ${group(k)} of ${group(n)}`,
  right: (name: string): string => `Is this right for ${said(name)}?`,
  yes: "Looks right",
  change: "Change something",
  page: (n: number): string => `Page ${group(n)}`,
  kept: "Merlin doesn't keep your file.",
};

/** "Build it with Claude or ChatGPT": the member's own one looks for who pays them, asks what is missing, and saves drafts they check in the table. */
export const BUILD = {
  title: "Build it with Claude or ChatGPT",
  line: "You check every row.",
  go: "Build it for me",
  head: "Let Claude or ChatGPT start your list.",
  /** What the member says to it. */
  say: "Help me add my active clients to Merlin. Look in my agreements, Google Drive and Granola for what I earn monthly from each, their start date, until when they are signed and their notice. Say where each came from. Ask me only what is missing. Save them as drafts in Merlin.",
  /** On Earned. The member's own request: it names what they may have connected there. */
  fill: (app: string): string => `Fill in with ${app}`,
  fillSay: (year: number): string =>
    `Fill in what I earned in ${year} on Merlin. Use what I have connected here, such as Google Drive and Granola, and the invoices and agreements in it. Send what each client paid me each month. Say where each amount came from. Leave out a month you can't find. Save them as drafts.`,
  fillHead: (app: string): string => `Fill in with ${app}`,
  amounts: (n: number): string => many(n, "suggested amount"),
  /** Left on the page: only what can't be used in one tap. */
  whose: (n: number): string => `${many(n, "suggested amount")} to match`,
  differ: (n: number): string => `${many(n, "suggestion")} for a month with an amount`,
  suggested: "Suggested",
  use: "Use these amounts",
  useOne: (amount: string): string => `Use ${amount}`,
  /** Matched to a row that has an amount for that month: both together. */
  sum: (amount: string): string => `Make it ${amount}`,
  match: "Add or match",
  who: (name: string): string => `Who is ${name}?`,
  waiting: (n: number, apps: readonly (string | undefined)[]): string => {
    const from = [...new Set(apps.map((a) => a ?? "your app"))].join(" and ");
    return `${many(n, "draft")} from ${from}`;
  },
  draft: "Draft",
  keep: "Keep",
  keepAll: (n: number): string => (n === 1 ? "Keep it" : n === 2 ? "Keep both" : `Keep all ${group(n)}`),
  kept: (n: number): string => `${many(n, "client")} added.`,
  /** The ones of "Keep both" or "Remove all" that stay. */
  left: (names: readonly string[]): string => (names.length === 1 ? `${names[0]} is still a draft.` : `${group(names.length)} are still drafts.`),
  remove: "Remove",
  removeAll: "Remove all",
  removed: (n: number): string => (n === 1 ? "Draft removed." : `${group(n)} drafts removed.`),
};

/* ---------- one agreement, line by line ---------- */

/** The check card and "What is on file" print these. */
export const FORM: Record<TermField, string> = {
  kind: "How they pay",
  amount: "Earned monthly",
  hours: "Hours in a usual month",
  minHours: "Minimum hours they pay for",
  every: "Billed",
  start: "Start date",
  until: "Contract ends",
  months: "Contract length",
  then: "After that",
  renewMonths: "Renews for",
  notice: "Notice to opt out",
  early: "Can leave early",
  next: "Next month starts",
  steps: "New price",
  signed: "Signed",
  unsigned: "Signed",
  want: "What you want next",
  share: "On top",
  shareAbout: "On top, a month",
  payments: "When they pay",
  optOut: "One opt-out day",
  hoursAre: "Hours are",
  hoursPer: "Hours are for",
  first: "First payment",
  cut: "Can cut the hours",
  note: "To remember",
};
export const FORM_MORE = {
  /** The "Contract ends" row when there is no last day: "Contract: Month to month". */
  open: "Contract", projectEnds: "Project ends", notSigned: "Not yet", hours: "Hours", days: "Days" };
/** "10% of revenue, about $1,200 a month". */
export const shareWords = (t: Pick<BookTerm, "share" | "shareCents">): string => `${t.share ?? "On top"}${t.shareCents ? ` (about ${dollars(t.shareCents)} a month)` : ""}`;
/** "$4,000 on March 1, 2027". */
export const paymentWords = (p: { on: string; cents: number }, today: string): string => `${dollars(p.cents)} on ${dayLong(p.on, today)}`;
/** "$3,000, then full months from March 24". */
export const firstWords = (f: NonNullable<BookTerm["first"]>, today: string): string => `${dollars(f.cents)}${f.full ? ` until full months start on ${dayLong(f.full, today)}` : ""}`;
export const cutWords = (days: number): string => (days ? `With ${noticeOf(days)}` : "Any day");
/** Under "Earned monthly" an amount needs no "a month". An hour's rate, a quarter's pay and a project's price keep their own words. */
export const monthlyPay = (pays: string): string => pays.replace(/ a month\b/g, "");
/** The line of an agreement's pay: "Earned monthly" is true only of pay by the month. */
export const payLine = (t: { kind?: PayKind; every?: number | null }, pays: string): { label: string; value: string } =>
  t.kind === "project" ? { label: "Project fee", value: pays } : t.kind === "hourly" ? { label: "Hourly rate", value: pays } : (t.every ?? 1) > 1 ? { label: "Retainer", value: pays } : { label: FORM.amount, value: monthlyPay(pays) };
export const noticeWords = (t: Pick<BookTerm, "notice" | "unsure">): string => (t.unsure?.includes("notice") ? "Not sure" : t.notice ? daysWord(t.notice) : "None");
export const earlyWords = (t: Pick<BookTerm, "early" | "earlyFrom" | "optOut" | "unsure">, today: string): string =>
  t.optOut ? `Once by ${dayLong(t.optOut, today)}` :
  t.unsure?.includes("early") ? "Not sure" : t.early === undefined ? "No" : `${t.early ? `With ${noticeOf(t.early)}` : "Any day"}${t.earlyFrom && t.earlyFrom > today ? `, from ${dayLong(t.earlyFrom, today)}` : ""}`;

/* ---------- the forms ---------- */

/** Every question a form asks. `name` is the client's whole name, `short` its short one. */
export const ASK = {
  who: "Who is the client?",
  pays: (name: string): string => `How does ${said(name)} pay you?`,
  amount: (kind: PayKind, every?: number): string =>
    kind === "project" ? "What is the whole project worth?" : kind === "hourly" ? "What do you charge an hour?" : !every || every === 1 ? "How much each month?" : every === 3 ? "How much each quarter?" : every === 12 ? "How much each year?" : `How much every ${every} months?`,
  every: "How often do they pay?",
  day: "What do you charge a day?",
  days: "How many days a month?",
  start: "Start date",
  began: "Start date",
  until: "When does the contract end?",
  long: "How long is the contract?",
  runs: "How long is the contract?",
  early: (short: string, until: string, today: string): string => `Can ${short} leave before ${dayLong(until, today)}?`,
  earlyNotice: "How much notice?",
  notice: "How much notice to opt out?",
  after: "What happens after that?",
  renews: "Renews for how long?",
  next: "When does the next month start?",
  steps: "+ Price changes later",
  stepFrom: "From which month?",
  stepOff: "A month off is $0.",
  ends: "When does the project end?",
  payments: "When do they pay?",
  payDay: "Which day?",
  addPay: "+ Add a payment",
  onTop: "Anything on top of the fee?",
  onlyShare: "What do they pay you?",
  about: "About how much a month?",
  more: "+ Anything else agreed",
  how: "Each payment counts in the month its billing cycle starts.",
  weekHours: "Hours in a usual week",
  jobHours: "Hours for the whole job",
  optOut: "Which day is the last to opt out?",
  first: "Is the first payment different?",
  firstAmount: "How much is the first payment?",
  full: "When do full months start?",
  hoursPer: "How many hours?",
  hoursAre: "Is that usual, or the most?",
  cut: "Can they cut the hours?",
  cutNotice: "How much notice to cut them?",
  note: "Anything else to remember?",
  want: "What do you want next?",
  hours: "Hours in a usual month",
  minHours: "Minimum hours they pay for",
  replaces: "Does this replace the first one?",
  second: "+ Add another contract",
  /** "Something changed". */
  changed: (name: string): string => `What changed with ${said(name)}?`,
  lastDay: (name: string): string => `When is ${own(name)} last day?`,
  renewed: (name: string): string => `How long did ${said(name)} renew for?`,
  newPrice: (name: string): string => `What is ${own(name)} new price?`,
  newPriceFrom: "From which month?",
  pause: (name: string): string => `When is ${said(name)} paused?`,
  back: "When does work start again?",
  bestNow: "Best case now",
  bestAfter: "After they leave",
  saveLastDay: "Save last day",
  /** A deal that was won. */
  signed: (name: string): string => `Did ${said(name)} sign?`,
  addSigned: "Add to signed",
  gain: (cents: number): string => `Signed ${change(cents)}`,
  uploadSow: "Upload the SOW",
  /** The renewal helper. */
  plan: "What will you ask for?",
  hoursNow: "How many hours a month now?",
  hoursMore: "How many more hours?",
  retainerPrice: "What will the retainer cost each month?",
  projectPrice: "What will the project cost?",
  save: "Save",
  saveNext: "Save and next",
  done: "Show my money",
  of: (k: number, n: number): string => `Client ${group(k)} of ${group(n)}`,
  next12: "Next 12 months",
  nextTerm: "Next term",
  aMonth: (cents: number): string => `${dollars(cents)} a month`,
};
/** The buttons that answer them: every choice there is, in order. */
export const PICK = {
  kinds: [
    { v: "retainer", t: "Retainer" },
    { v: "project", t: "Project" },
    { v: "hourly", t: "Hourly" },
  ],
  every: [
    { v: 1, t: "Every month" },
    { v: 3, t: "Every quarter" },
    { v: 6, t: "Every 6 months" },
    { v: 12, t: "Every year" },
  ],
  after: [
    { v: "monthly", t: "Month to month" },
    { v: "renews", t: "It renews" },
    { v: "ends", t: "It ends" },
  ],
  renews: [
    { v: 3, t: "3 months" },
    { v: 6, t: "6 months" },
    { v: 12, t: "12 months" },
  ],
  notice: [
    { v: 0, t: "None" },
    { v: 30, t: "30 days" },
    { v: 60, t: "60 days" },
    { v: "unsure", t: "Not sure" },
  ],
  early: [
    { v: null, t: "No" },
    { v: 30, t: "Yes, with notice" },
  ],
  earlyNotice: [
    { v: 15, t: "15 days" },
    { v: 30, t: "30 days" },
    { v: 60, t: "60 days" },
  ],
  /** A fourth way to pay: no fee at all. */
  onlyShare: "Commission only",
  payments: [
    { v: "start", t: "At the start" },
    { v: "half", t: "Half and half" },
    { v: "dates", t: "On set dates" },
    { v: "end", t: "At the end" },
  ],
  /** The third answer to "Can they leave before?" */
  once: "By one day only",
  hoursPer: [
    { v: "month", t: "A month" },
    { v: "week", t: "A week" },
    { v: "job", t: "The whole job" },
    { v: "unsure", t: "Not sure" },
  ],
  hoursAre: [
    { v: "usual", t: "Usual hours" },
    { v: "most", t: "At most" },
  ],
  first: [
    { v: "no", t: "No, the same" },
    { v: "amount", t: "Another amount" },
    { v: "part", t: "Part of a month" },
  ],
  cut: [
    { v: "no", t: "No" },
    { v: "yes", t: "Yes, with notice" },
  ],
  want: [
    { v: "retainer", t: "Retainer" },
    { v: "project", t: "New project" },
    { v: "nothing", t: "Nothing" },
  ],
  changed: [
    { v: "leaving", t: "They're leaving" },
    { v: "renewed", t: "They renewed" },
    { v: "price", t: "New price" },
    { v: "pause", t: "Paused" },
  ],
  signed: [
    { v: true, t: "Yes" },
    { v: false, t: "Not yet" },
  ],
  replaces: [
    { v: true, t: "Replace it" },
    { v: false, t: "Keep both" },
  ],
  monthToMonth: "Month to month",
  notKnown: "Not known yet",
  other: "Other",
} as const;

/* ---------- the renewal helper ---------- */

export const PLAN: Record<PlanChoice, string> = { same: "Same terms", raise: "Raise your rate", hours: "Add hours" };
/** "6 more months", "10% more", "10 more a month". */
export const planLine = (choice: PlanChoice, n: number): string => (choice === "same" ? `${group(n)} more ${n === 1 ? "month" : "months"}` : choice === "raise" ? `${num(n)}% more` : `${num(n)} more a month`);
export const PLAN_FACTS = { started: "You started at", now: "Now", /** Of several agreements, the one this is about. */ one: "This contract now", yes: "If they say yes" };
/** After a project: one offer, at a price the member types. */
export const OFFER = {
  title: "What will you offer?",
  retainer: "Monthly retainer",
  project: "New project",
  /** Null: with no end. */
  months: (n: number | null): string => (n ? `For ${monthsWord(n)}` : "Ongoing"),
  /** What it comes to: "$36,000 over 6 months", or "$6,000 a month" with no end. */
  comesTo: (cents: number, n: number | null): string => (n ? `${dollars(cents * n)} over ${monthsWord(n)}` : `${dollars(cents)} a month`),
  once: "One price",
};
/** What a renewal note may say: each is on the member's own Money page. */
export interface PlanNoteFacts {
  /** What is asked for. After a project: "retainer", or "project" for a new one. */
  ask: PlanChoice | "retainer" | "project";
  /** Null: a retainer with no end. */
  months: number | null;
  /** "$9,350 a month", "$15,000". Null: no price yet, so the note names none. */
  pays: string | null;
  /** What they pay now, when the ask changes it. */
  now: string | null;
  /** The day the present agreement ends. Null: month to month. */
  ends: string | null;
  /** The first day of the new one. */
  from: string;
  moreHours: number | null;
  today: string;
}
/** The note in plain words, sentence by sentence: the reason, the ask, a call. The server puts it in the member's own voice. */
export function planNote(f: PlanNoteFacts): { subject: string; sentences: [string, string, string] } {
  const from = dayLong(f.from, f.today);
  const long = f.months ? monthsWord(f.months) : "";
  const call = "Do you have 15 minutes this week to talk it over?";
  if (f.ask === "retainer" || f.ask === "project") {
    const why = `Our project ${f.ends && f.ends < f.today ? "ended" : "ends"}${f.ends ? ` ${dayLong(f.ends, f.today)}` : " soon"}. I'd like to keep working with you.`;
    return {
      subject: "After our project",
      sentences: [why, f.ask === "project" ? `I'd like to start a new project from ${from}${f.pays ? ` for ${f.pays}` : ""}.` : `I suggest a monthly retainer${f.pays ? ` of ${f.pays}` : ""}${long ? ` for ${long}` : ""} from ${from}.`, call],
    };
  }
  const why = f.ends ? `Our current term ${f.ends < f.today ? "ended" : "ends"} ${dayLong(f.ends, f.today)}. I'd like to plan the next one with you.` : "We work month to month now. I'd like to plan further ahead with you.";
  const at = f.pays ? ` at ${f.pays}` : "";
  const ask =
    f.ask === "same"
      ? `I suggest ${long} on the same terms${at} from ${from}.`
      : f.ask === "raise"
        ? `I suggest ${long}${at} from ${from}.${f.now ? ` That is up from ${f.now}.` : ""}`
        : `I suggest ${long} with ${num(f.moreHours ?? 0)} more hours a month from ${from}.${f.pays ? ` That comes to ${f.pays}.` : ""}`;
  return { subject: `Our next ${long}`, sentences: [why, ask, call] };
}

/* ---------- what was done ---------- */

export const SAY = {
  /** `pays`: what was kept, when it was typed for another stretch of time ("$120,000 a year" is $10,000 a month). */
  saved: (pays?: string | null): string => (pays ? `Saved at ${pays}.` : "Saved."),
  company: (was: string, now: string): string => (was === LOCKED ? `This client is now ${now}.` : `${was} is now ${now}.`),
  added: (name: string, pays?: string | null): string => `${open(name)} is on your list${pays ? ` at ${pays}` : ""}.`,
  /** After any of these, when the agreement was the one a deal waited for: "Larkfield Energy is on your list. The deal is marked won." */
  dealWon: (say: string): string => `${say} The deal is marked won.`,
  addedMany: (n: number): string => `${many(n, "client")} added.`,
  had: (name: string): string => `${open(name)} is on your list already.`,
  hadAll: "They're all on your list already.",
  hadProject: "That project is on the list already.",
  past: (name: string): string => `${open(name)} is in your past clients.`,
  removed: (name: string): string => `${open(name)} removed.`,
  dropped: "Contract removed.",
  leaving: (name: string, day: string, today: string): string => `${apostrophe(open(name))} last day ${day < today ? "was" : "is"} ${dayLong(day, today)}.`,
  staying: (name: string): string => `${open(name)} is staying.`,
  ended: (name: string, day: string, today: string): string => `${open(name)} ended ${dayLong(day, today)}.`,
  /** One agreement beside work that goes on: "Dunmere Freight's $9,000 a month ended June 30." */
  endedPay: (name: string, pays: string, day: string, today: string): string => `${apostrophe(open(name))} ${pays} ended ${dayLong(day, today)}.`,
  renewed: (name: string, to: string | null, today: string, pays?: string | null): string => `${open(name)} ${to ? `renewed through ${dayLong(to, today)}` : "is month to month"}${pays ? ` at ${pays}` : ""}.`,
  newPrice: (name: string, pays: string, month: string, today: string): string => `${open(name)} pays ${pays} from ${monthWord(month, today)}.`,
  paused: (name: string, from: string, to: string | null, today: string): string => `${open(name)} is paused ${to && from === to ? "in" : "from"} ${monthWord(from, today)}${to && from !== to ? ` to ${monthWord(to, today)}` : ""}.`,
  backOn: (name: string): string => `Work started again at ${said(name)}.`,
  goal: (cents: number): string => `Your goal is ${dollars(cents)} a month.`,
  goalOff: "Your goal is cleared.",
  payer: (name: string): string => `${open(name)} is added.`,
  payerOff: (name: string): string => `${open(name)} is removed.`,
  draftOff: "Draft removed.",
  heardUsed: (n: number): string => `${many(n, "amount")} added.`,
  heardOff: (n: number): string => (n === 1 ? "Suggestion removed." : `${group(n)} suggestions removed.`),
  heardFor: (name: string): string => `Matched to ${name}.`,
  signed: (name: string, pays?: string | null): string => `${open(name)} is signed${pays ? ` at ${pays}` : ""}.`,
  saidYes: (name: string): string => `${open(name)} said yes.`,
  later: (day: string, today: string): string => `Back on your list ${dayLong(day, today)}.`,
  notClient: (name: string): string => `${open(name)} won't be suggested again.`,
  real: (name: string): string => `${open(name)} counts again.`,
  extra: (name: string): string => `${open(name)} pays both.`,
  instead: (name: string): string => `${apostrophe(open(name))} new terms replace the old.`,
  hidden: (name: string): string => `${open(name)} no longer counts in Money.`,
  shown: (name: string): string => `${open(name)} counts in Money again.`,
  undone: "Undone.",
  plan: "Nothing is sent until you send it.",
};

/* ---------- what is needed: a plain sentence that says what to type or tap ---------- */

export const NO = {
  name: "Type the client's name or website.",
  nameLong: `Type a shorter name, up to ${MONEY_LIMITS.name} letters.`,
  amount: (name: string | null): string => (name ? `Type what you earn from ${said(name)}, like $8,500.` : "Type the amount, like $8,500."),
  /** An hour's or a day's price typed where they pay by the month, the quarter or the year. */
  each: (name: string | null, every: number): string => `Type ${name ? `what ${said(name)} pays` : "the amount"} ${everyWord(every)}, like ${dollars(850_000 * every)}.`,
  project: "Add the price for the whole project, like $15,000.",
  hour: "Add your hourly rate, like $250.",
  oneAmount: "Type one amount, like $8,500.",
  /** "9,5": $9.50 or $9,500. */
  comma: "Type the amount in full, like $9,500.",
  dollars: "Merlin counts in US dollars. Type the amount in dollars.",
  tooMuch: "Type an amount under $100,000,000.",
  hours: "Type the hours in a usual month, like 25.",
  minHours: (n: number): string => `Type ${num(n)} hours or fewer.`,
  tooManyHours: `Type ${MONEY_LIMITS.hours} hours or fewer.`,
  tooManyWeekHours: `Type ${MONEY_LIMITS.weekHours} hours or fewer.`,
  tooManyDays: "Type 31 days or fewer.",
  tooManyJobHours: `Type ${group(MONEY_LIMITS.jobHours)} hours or fewer.`,
  hoursPer: "Pick a month, a week or the whole job.",
  hoursAre: "Pick usual hours or at most.",
  workStarts: "Pick the day work starts.",
  payments: "Pick when they pay.",
  payDay: "Pick a day for each payment.",
  paymentsMany: `Merlin keeps up to ${MONEY_LIMITS.payments} payments for one project.`,
  paySum: (all: number, price: number): string => `The payments must add up to ${dollars(price)}. They add up to ${dollars(all)}.`,
  payAll: "Type how much each payment is.",
  optOut: (until: string, today: string): string => `Pick an opt-out day on or before ${dayLong(until, today)}.`,
  full: (start: string, today: string): string => `Pick a day after ${dayLong(start, today)}.`,
  shareFirst: "Add what they pay on top first.",
  onlyShare: "Type what they pay, like 10% of revenue.",
  noteLong: `Type it in ${MONEY_LIMITS.note} letters or fewer.`,
  day: "Pick a day, like March 31.",
  month: "Pick a month.",
  until: (start: string, today: string): string => `Pick a day after ${dayLong(start, today)}.`,
  projectEnds: "Pick the day the project ends.",
  months: "Type how many months, like 6.",
  monthsLong: `Type ${MONEY_LIMITS.months} months or fewer.`,
  notice: "Type the notice in days, like 30.",
  noticeLong: `Type ${MONEY_LIMITS.notice} days or fewer.`,
  every: "Pick how often they pay.",
  kind: "Pick how they pay.",
  then: "Pick what happens after that day.",
  want: "Pick what you want next.",
  steps: "Pick a month for each new price.",
  shareLong: `Type it in ${MONEY_LIMITS.share} letters or fewer.`,
  stepsMany: `Merlin keeps up to ${MONEY_LIMITS.steps} price changes for one contract.`,
  stepsKind: "A project has one price.",
  starts: "Pick a start date.",
  pauses: `Merlin keeps up to ${MONEY_LIMITS.pauses} pauses for one client.`,
  terms: `Merlin keeps up to ${MONEY_LIMITS.terms} contracts for one client.`,
  agreements: `Merlin keeps up to ${group(MONEY_LIMITS.agreements)} contracts. Remove one to add another.`,
  clients: `Merlin keeps up to ${MONEY_LIMITS.clients} clients. Remove one to add another.`,
  client: "That client isn't on your list anymore.",
  term: "That contract isn't there anymore.",
  suggestion: "That suggestion is gone. Type the client's name.",
  deal: "That deal isn't open anymore.",
  signedAlready: (name: string): string => `${open(name)} signed already. Move the deal in Pipeline to change that.`,
  draft: "That draft is gone. Upload the file again.",
  noPay: (name: string): string => `Add what you earn from ${said(name)} first.`,
  other: (name: string): string => `${open(name)} is on your list already. Open it to change what they pay.`,
  otherDeal: (name: string): string => `${open(name)} has an open deal already. Pick another company, or open that deal.`,
  offMerlin: "That company isn't on Merlin anymore. Type its name.",
  hidden: (name: string): string => `You hid ${said(name)} in a case study. Show the name there first.`,
  practice: "A test member can only name a company already on Merlin.",
  company: "Merlin couldn't add that company. Check its name, then try again.",
  /** A deal is with a company, and a person's name or "Client 1" is none until its website is known. */
  site: SITE_NEEDED,
  priceFrom: "Pick the month the new price starts.",
  priceProject: "A project has one price. Change it on the contract.",
  pause: "Pick the month the pause starts.",
  pauseTo: (from: string, today: string): string => `Pick ${monthWord(from, today)} or a later month.`,
  goal: "Type your goal for a month, like $20,000.",
  before: "Type an amount, like $40,000.",
  earned: "Type an amount, like $6,000.",
  earnedAhead: "That month hasn't started yet.",
  payer: "That row is not there anymore.",
  heard: "That suggestion is not there anymore.",
  goalStep: "Pick a later month for the raise.",
  later: "Pick a day from tomorrow on, up to a year ahead.",
  card: "That card is gone already.",
  lastDay: "Today is the last day to act on this.",
  still: (name: string): string => `${open(name)} has no end date to ask about.`,
  undoLate: "Undo works for 10 minutes.",
  undoChanged: "That can't be undone anymore.",
  undoClient: (name: string): string => `That can't be undone. ${open(name)} is on your list again.`,
  undoDeal: (name: string): string => `That can't be undone. ${open(name)} has another open deal now.`,
  op: "That didn't go through. Refresh the page and try again.",
};
