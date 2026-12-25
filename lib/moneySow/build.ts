/**
 * From the words of a file to a draft a member can check: what is said outright goes on the card with its page, and what is not
 * is a question, one at a time, in the order that makes sense to answer. Nothing is worked out that isn't in the file, except to
 * offer it as a button ("$8,500 a month" for $102,000 a year). Pure: the file is dropped once this returns.
 */
import { plusDays, sameDay } from "../money";
import type { BookTerm, SowAsk, SowChoice, SowDraft, SowRow } from "../moneyTypes";
import { FORM } from "../moneyWords";
import { NOBODY, placed, rowsOf } from "./draft";
import { clientIn, guessed, isPerson, ofOthers, written, type Own } from "./names";
import { LISTED, pricesIn, raiseIn, sharesIn, type Per, type Price } from "./pay";
import { nearName, saidName } from "./same";
import { settle, uniq, type Cand, type Said, type Settled, type Why } from "./settle";
import { aftersIn, daysIn, freeExit, hoursIn, lengthsIn, noExit, noMinimum, noticesIn, signingIn, type After, type Days, type FoundDay, type FoundNotice } from "./term";
import { blockAt, cite, sentence, sentenceAt, type Cite, type FileText } from "./text";
import { amountsIn, dayOf, daysOf, lastDay, monthsOf, shortDay, spanWords, type Cur, type Span } from "./values";
import { CHOICE, FIELD, LINE, payWords, Q, TAB } from "./words";

type Length = Pick<Span, "n" | "unit" | "business">;
/** What a second reader says a file holds, each found in the file (lib/moneySow/check.ts). */
export interface Claims {
  client?: Said<string>;
  /** Who signs for the client. */
  signer?: Said<string>;
  prices?: { cents: number; per: Per | "once" | "total"; months?: [number, number | null]; option?: string; at: number; end: number; open?: true }[];
  /** It named a price the file doesn't hold. */
  badPrice?: true;
  start?: Said<string>;
  end?: Said<string>;
  length?: Said<Length>;
  after?: Said<After>;
  notice?: Said<number>;
  hours?: Said<number>;
  signed?: Said<string>;
}
export interface BuildIn {
  f: FileText;
  own: Own;
  /** The member's own day. */
  today: string;
  claims?: Claims;
  /** What the file is called: it often names the client. */
  fileName?: string;
  /** The client as the member's own app named them. The member reads it over the check card, so it isn't asked again. */
  client?: string;
}
/** What two ways to read one file say differently: rows of the card, and names. All of it is asked. */
interface Doubt {
  rows: ReadonlySet<string>;
  names: string[];
}
export type Built = { ok: true; draft: Pick<SowDraft, "name" | "term" | "also" | "rel" | "rows" | "asks"> } | { ok: false; code: "invoice" | "none" };

const CHOICES_MOST = 3;
/** Sums of money in one file. A sixty-page contract has a few dozen. */
const SUMS_MOST = 600;
const dayKey = (d: string) => d;
const lengthKey = (s: Length) => (monthsOf(s) !== null ? `m${monthsOf(s)}` : `d${daysOf(s)}`);

/* ---------- what the client pays ---------- */

interface Pay {
  main: { cents: number; kind: "retainer" | "hourly" | "project"; every?: number; p: Price } | null;
  steps: { month?: number; from?: string; cents: number; p: Price }[];
  once: { cents: number; months: number; p: Price } | null;
  ask: { why: Why | "currency" | "unit" | "options" | "check"; offers: Price[]; kind: "retainer" | "hourly" | "project" | null } | null;
}
const fits = (p: Price) => !["not", "old", "extra", "part"].includes(p.role) && !p.about;
const said = (p: Price) => payWords(p.cents, p.per, p.cur);
/** "Paid in full each year", "billed quarterly": the pay is asked for that often, not only stated so. */
const YEARLY = /\b(?:paid|payable|billed|invoiced?|due)\b[^.;\n]{0,40}\b(?:annually|yearly|once a year|in full (?:each|every) year)\b|\bannual (?:payment|invoice)s?\b/i;
const MONTHLY = /\b(?:paid|payable|billed|invoiced?|due|in)\b[^.;\n]{0,50}\b(?:monthly|each month|every month|equal monthly (?:payments|installments|instalments))\b|\bmonthly (?:payments|installments|instalments|invoices|billing)\b|\b(?:payments?|billing|invoic(?:es?|ing))\b[^.;\n]{0,40}\b(?:monthly|each month|every month)\b/i;

/** "January 2027 | $6,000" over "February 2027 | $6,000": a table with what each month costs. */
const MONTH_ROW = /^\W*(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|month \d{1,2})\W*(?:\d{4})?\W*$/i;
const monthRows = (f: FileText): boolean => f.blocks.filter((b) => b.cells && !b.order && MONTH_ROW.test(f.text.slice(b.cells[0].at, b.cells[0].end)) && amountsIn(f.text.slice(b.at, b.end)).length > 0).length > 1;

const SET_UP = /\b(?:set-?up|onboarding|kick-?off|start-?up|activation|implementation)\b/i;
/** A sum that is only what it might come to. */
const GUESS = /\b(?:estimat\w*|approx\w*|budget\w*|about|roughly|up to|not to exceed|maximum|cap(?:ped)?|guess)\b/i;

/** A month that costs less than the price says: "the first month is free", "50% off for the first quarter". With an "if", the price stands. */
const LESS = /\b(?:first|second|third|last|final|one|two|three|\d+)\s+(?:weeks?|months?|quarters?)\b[^.;\n]{0,40}\b(?:free|waived|half|no (?:charge|fee|cost)|on (?:me|us|the house)|complimentary|discount\w*|credit(?:ed)?)\b|\b(?:free|waive[sd]?|half[- ]price|no (?:charge|fee|cost)|complimentary|credit(?:s|ed)?|deduct(?:s|ed)?|appl(?:y|ied|ies)|counts?)\b[^.;\n]{0,30}\b(?:first|last|final)\s+(?:(?:two|three|\d)\s+)?(?:weeks?|months?)\b|\b\d{1,2}\s?(?:%|percent)\s+(?:off|discount|less)\b|\b(?:discount|reduction|credit)\s+of\s+(?:[$€£]|\d)|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+\d{4})?\s+(?:is|will be|at|comes)\s+(?:not (?:be )?(?:charged|billed|invoiced)|free|no (?:charge|cost)|waived|unpaid|on (?:me|us|the house))\b|\bunpaid (?:discovery|trial|onboarding|pilot|period|(?:first )?(?:weeks?|months?))\b|\bpaus(?:ed|es|ing)\s+(?:for|in|during|over)\s+(?:the\s+month\s+of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\b(?:half|part|some|portion|rest|remainder|balance|\d{1,2}\s?(?:%|percent))\b[^.;\n]{0,20}\b(?:in|as)\s+(?:cash|stock|shares|equity|options)\b/i;
/** A change to an SOW there is already. */
const AMENDS = /(?<!\b(?:written|signed|any|by) )\b(?:amendment|addendum|change order)\b(?!s\b)|\bamends\b/i;
/** "Until the end of July", "through June": a last stretch said in words. */
const UNTIL_THEN = /\b(?:until|till|through|to)\s+(?:about\s+)?(?:the\s+)?(?:end\s+of\s+(?:the\s+)?(?:january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|fall|autumn|winter|year|quarter|q[1-4])|(?:early|mid|late)[- ](?:january|february|march|april|may|june|july|august|september|october|november|december))\b/i;
const lessAt = (f: FileText, p: Price): boolean => {
  const b = blockAt(f, p.at);
  const k = b ? f.blocks.indexOf(b) : -1;
  if (k < 0) return false;
  return f.blocks.slice(Math.max(0, k - 1), k + 3).some((x) => !x.order && f.text.slice(x.at, x.end).split(/(?<=[.;])\s/).some((t) => LESS.test(t) && !/\b(?:if|when|unless|pre-?pa(?:y|id)|up ?front|in advance|annually)\b/i.test(t)));
};

function payIn(f: FileText, claims: Claims | undefined, elsewhere: (at: number) => boolean, doubt = false): Pay {
  const none: Pay = { main: null, steps: [], once: null, ask: null };
  // What another client paid is never said to be this one's pay.
  const all = pricesIn(f).filter(fits).map((p) => (p.strong && (doubt || elsewhere(p.at)) ? { ...p, strong: false } : p));
  const ask = (why: NonNullable<Pay["ask"]>["why"], offers: Price[], kind: NonNullable<Pay["ask"]>["kind"]): Pay => {
    const seen: Price[] = [];
    for (const p of offers) if (!seen.some((x) => x.cents === p.cents && x.per === p.per)) seen.push(p);
    return { ...none, ask: { why, offers: seen.sort((a, b) => Number(!!b.best) - Number(!!a.best)).slice(0, CHOICES_MOST), kind } };
  };
  const at = (c: { at: number; end: number }) => all.find((p) => p.at < c.end && p.end > c.at);
  const theirs = (claims?.prices ?? []).map((c) => ({ c, p: at(c) }));
  // What the second reader calls the pay makes a sum said less plainly count, if the rules see nothing against it.
  const backed = new Set(theirs.filter(({ c, p }) => p && !p.odd && !p.open && !c.open && (c.per === "once" || c.per === "total" ? !p.per : p.per === c.per)).map(({ p }) => p!));
  const ok = (p: Price) => !p.open && !p.odd && (p.strong || backed.has(p));
  const strong = all.filter(ok);
  const open = all.filter((p) => (p.open || p.odd) && ["fee", "total", "once", "loose"].includes(p.role));
  const by = (per: Per) => strong.filter((p) => p.role === "fee" && p.per === per);
  const cents = (list: Price[]) => [...new Map(list.map((p) => [p.cents, p])).values()];
  if (!strong.length) {
    if (open.length) return ask("open", open, open[0].per === "hour" ? "hourly" : open[0].per ? "retainer" : null);
    // Nothing says plainly which sum is the pay: those that stand where the price is given, or are a fee, are offered.
    // "Two ways to work together": the price of each.
    const ways = /\b(?:two|three|four|either) (?:ways|options|packages|choices|plans)\b|\b(?:pick|choose) (?:one|which|the one)\b|\boption (?:a|b|1|2|one|two)\b/i.test(f.text);
    const some = all.filter((p) => p.alone || p.role !== "loose" || (ways && p.cents >= 100_000 && !p.times));
    // Or else every sum that nothing speaks against: a button to tap is less work than a number to find.
    const near = some.length ? some : all.some((p) => p.lone) ? all.filter((p) => p.lone) : all.filter((p) => p.cents >= 50_000 && !p.times && !/\(\s*$/.test(f.text.slice(p.at - 3, p.at)));
    const first = near.filter((p) => p.alone);
    // "All three together: $30,000" goes before the price of each.
    const whole = near.filter((p) => p.role === "total" && !p.alone);
    const list = first.length ? [...whole, ...first] : near;
    // Prices with no "a month" beside them: by the month when the file says it bills so, once when it doesn't.
    const each = list.map((p) => (!p.per && p.role !== "total" && (MONTHLY.test(f.text) || monthRows(f)) && list.length > 1 ? { ...p, per: "month" as const } : p));
    const one = (per: (p: Price) => boolean) => each.length > 0 && each.every(per);
    return ask(claims?.badPrice ? "clash" : near.length ? "check" : "none", each, one((p) => p.per === "hour") ? "hourly" : one((p) => !!p.per) ? "retainer" : one((p) => !p.per) && each.length > 1 ? "project" : null);
  }
  // Each price the second reader names is one the rules read as something else (the client's own goal, the old fee, extra work).
  const apart = theirs.length > 0 && theirs.every(({ c }) => { const p = pricesIn(f).find((x) => x.at < c.end && x.end > c.at); return !p || (!fits(p) && p.role !== "part"); });
  if (claims?.badPrice || apart) return ask("clash", strong, by("month").length ? "retainer" : by("hour").length ? "hourly" : null);
  const foreign = strong.find((p) => p.cur !== "USD");
  if (foreign) return ask("currency", [foreign], foreign.per === "hour" ? "hourly" : foreign.per ? "retainer" : "project");

  const monthly = cents(by("month"));
  const hourly = cents(by("hour"));
  const quarterly = cents(by("quarter"));
  const yearly = cents(by("year"));
  const often = cents([...by("week"), ...by("day")]);
  const onceAll = cents(strong.filter((p) => p.role === "once" && !p.per));
  const totals = cents(strong.filter((p) => p.role === "total"));
  /** A fee of its own beside the rest ("Set-up, $2,500 once"): one that isn't the same money said another way. */
  const beside = (main: Price): Price[] => onceAll.filter((p) => p.own && p.cents !== main.cents && !totals.some((t) => t.cents === p.cents));
  /** Sums for the whole of it that the monthly price doesn't come to: "$9,000 a month" and "$90,000" agree, over ten months. */
  const unlike = (main: Price): Price[] => {
    const extra = beside(main).reduce((n, p) => n + p.cents, 0);
    const comes = (t: Price) => [t.cents, t.cents - extra].some((n) => n > main.cents && Number.isInteger(n / main.cents) && n / main.cents <= 60);
    return [...totals, ...onceAll.filter((p) => !p.own)].filter((t) => t.cents !== main.cents && !comes(t) && !GUESS.test(sentence(f, t.at)));
  };
  // Something still in brackets beside a settled price of the same kind: which one holds is not settled.
  const loose = open.filter((p) => p.per === "month" || p.role === "fee");
  if (loose.length && monthly.length) return ask("open", [...monthly, ...loose], "retainer");

  if (monthly.length) {
    // Anthropic saw another monthly price than the rules did: which is it?
    const more = theirs.filter(({ c, p }) => c.per === "month" && (!p || !monthly.some((m) => m.cents === c.cents)) && !monthly.some((m) => m.cents === c.cents));
    if (more.length) return ask("two", [...monthly, ...more.map(({ c, p }) => p ?? ({ cents: c.cents, cur: "USD", at: c.at, end: c.end, words: "", per: "month", role: "fee", strong: false, label: "" } as Price))], "retainer");
    let main = monthly[0];
    let steps: Pay["steps"] = [];
    if (monthly.length > 1) {
      const plan = scheduleOf(monthly);
      if (!plan) return ask("options", monthly, "retainer");
      main = plan.main;
      steps = plan.steps;
    }
    // A price by the hour, the day or the year beside it is the same money said another way, or another offer.
    const other = [...hourly, ...often, ...quarterly, ...yearly].filter((p) => !monthly.some((m) => sameMoney(m, p)));
    if (!steps.length) other.push(...unlike(main));
    if (other.length) return ask("options", [main, ...other], "retainer");
    // "$12,000 one time in month 1, then $7,000": a fee of its own beside the retainer.
    const one = beside(main);
    if (one.length > 1) return { main: { cents: main.cents, kind: "retainer", p: main }, steps, once: null, ask: null };
    const first = main.months?.[0] ?? 1;
    const covers = one[0]?.months?.[1] ?? (first > 1 ? first - 1 : 0);
    // "After that, $6,000 a month": what is paid before it was not read. And a month that is free or at half price.
    const before = all.filter((p) => p.per === "month" && p.role === "fee" && p.cents !== main.cents);
    // "$4,000 a month for the first three months", in a file that goes on for longer: what is paid then was not read either.
    const only = main.months?.[1] ?? null;
    const ends = only !== null && !lengthsIn(f).some((l) => l.strong && monthsOf(l.span) !== only) && lengthsIn(f).some((l) => l.strong);
    if (!steps.length && !one.length && main.months && (main.months[0] !== 1 || (only !== null && !ends))) return ask("check", [...before, main], "retainer");
    if (lessAt(f, main)) return ask("check", [main], "retainer");
    // "$10,000 (January and February), $12,000 (from March)": a sum of the same size right beside it, and nothing says what it is.
    // One that is said to be by the month counts wherever it stands: "so this SOW is for $3,000 a month".
    const here = blockAt(f, main.at);
    const unsaid = steps.length ? [] : all.filter((p) => !strong.includes(p) && p.cents !== main.cents && p.cur === main.cur && (p.role === "loose" || p.role === "fee") && (!p.per || p.per === "month") && p.cents >= main.cents * 0.4 && p.cents <= main.cents * 2.5 && (p.per ? !p.about && !elsewhere(p.at) : !!here && p.at >= here.at && p.at < here.end && p.cents * 2 !== main.cents) && !LISTED.test(sentence(f, p.at)) && !/\bpro-?rat/i.test(sentence(f, p.at)));
    if (unsaid.length) return ask("options", [main, ...unsaid.map((p) => ({ ...p, per: "month" as const }))], "retainer");
    return { main: { cents: main.cents, kind: "retainer", p: main }, steps, once: one[0] ? { cents: one[0].cents, months: first > 1 ? covers : 0, p: one[0] } : null, ask: null };
  }
  const alone = (p: Price): Pay["once"] => {
    const one = beside(p);
    return one.length === 1 ? { cents: one[0].cents, months: 0, p: one[0] } : null;
  };
  // "Phase 1: $12,000 fixed. Phase 2: $7,000 a month", and only the first is said plainly: which of them is the pay is asked.
  const less = cents(all.filter((p) => p.role === "fee" && p.per === "month" && p.cents >= 100_000 && !p.open && !p.odd && !strong.includes(p)));
  const apiece = less.filter((p) => ![...hourly, ...quarterly, ...yearly].some((x) => sameMoney(x, p)) && !totals.some((t) => t.cents > p.cents && t.cents % p.cents === 0));
  if (apiece.length) return ask("options", [...hourly, ...quarterly, ...yearly, ...totals, ...onceAll, ...apiece], hourly.length || totals.length || onceAll.length ? null : "retainer");
  if (hourly.length) {
    // "Total estimate (200 hours): $40,000" is what the hours come to. A total that isn't one is another price.
    const fixed = totals.filter((t) => !hourly.some((h) => sameMoney(t, h)) && !GUESS.test(sentence(f, t.at)));
    const other = [...quarterly, ...yearly, ...often.filter((p) => !hourly.some((h) => sameMoney(p, h))), ...fixed];
    if (hourly.length > 1 || other.length) return ask("options", [...hourly, ...other], other.length ? null : "hourly");
    return { ...none, main: { cents: hourly[0].cents, kind: "hourly", p: hourly[0] }, once: alone(hourly[0]) };
  }
  if (quarterly.length) {
    if (quarterly.length > 1 || often.length) return ask("options", [...quarterly, ...often], "retainer");
    // "$15,000 per quarter, billed monthly": how often is asked. An invoice each month for something else, further on, is not that.
    const b = blockAt(f, quarterly[0].at);
    if (b && MONTHLY.test(f.text.slice(b.at, b.end))) return { ...ask("unit", quarterly, "retainer"), once: alone(quarterly[0]) };
    return { ...none, main: { cents: quarterly[0].cents, kind: "retainer", every: 3, p: quarterly[0] }, once: alone(quarterly[0]) };
  }
  if (yearly.length) return yearly.length === 1 && YEARLY.test(f.text) && !MONTHLY.test(f.text) ? { ...none, main: { cents: yearly[0].cents, kind: "retainer", every: 12, p: yearly[0] }, once: alone(yearly[0]) } : { ...ask("unit", yearly, "retainer"), once: yearly.length === 1 ? alone(yearly[0]) : null };
  // By the week or the day: what that comes to in a month is asked, or the whole of it where the file says it.
  const about = cents(pricesIn(f).filter((p) => p.role === "fee" && p.per === "month" && p.cur === "USD" && !p.open && !elsewhere(p.at)));
  if (often.length) return { ...ask("unit", [...often, ...about, ...totals.filter((t) => !GUESS.test(sentence(f, t.at)))], "retainer"), once: often.length === 1 ? alone(often[0]) : null };
  const whole = [...totals, ...onceAll.filter((p) => !totals.some((t) => t.cents === p.cents))];
  // A set-up fee with no other price beside it is not what the whole of it costs.
  if (whole.length === 1 && whole[0].own && SET_UP.test(`${whole[0].label} ${sentence(f, whole[0].at)}`)) return ask("check", whole, null);
  if (whole.length === 1 || (totals.length === 1 && onceAll.every((p) => p.cents <= totals[0].cents))) {
    const p = totals[0] ?? whole[0];
    // A total that is billed by the month is not a project, nor one paid in as many parts as it has months.
    const part = pricesIn(f).filter((x) => x.role === "part").map((x) => p.cents / x.cents).find((n) => Number.isInteger(n) && n > 1);
    const even = /\bequal (?:payments|installments|instalments)\b/i.test(f.text) && !(part && part <= 4 && !lengthsIn(f).some((l) => l.strong && monthsOf(l.span) === part));
    // "Unit price | $8,960", "Quantity | 6", "Total | $53,760": what one of them is, is asked.
    const unit = [...less, ...all.filter((x) => x.role === "loose" && !x.per && x.cents >= 50_000 && x.cents < p.cents && p.cents % x.cents === 0 && p.cents / x.cents <= 36 && /\b(?:unit|each|rate)\b/i.test(x.label))];
    if (unit.length) return ask("unit", [...unit.map((x) => ({ ...x, per: "month" as const })), p], null);
    return MONTHLY.test(f.text) || even || monthRows(f) ? ask("unit", [p], null) : { ...none, main: { cents: p.cents, kind: "project", p } };
  }
  return ask(whole.length > 1 ? "options" : "none", whole, "project");
}
/** One price said two ways: $102,000 a year is $8,500 a month, and $200 an hour for 40 hours is $8,000. */
function sameMoney(a: Price, b: Price): boolean {
  const [big, small] = a.cents >= b.cents ? [a, b] : [b, a];
  const n = big.cents / small.cents;
  const pair = [big.per, small.per].join(" ");
  if (pair === "year month") return n === 12;
  if (pair === "quarter month") return n === 3;
  if (pair === "year quarter") return n === 4;
  return Number.isInteger(n * 2) && n >= 4 && n <= (small.per === "hour" ? 2_500 : 31);
}
/** Prices that follow each other: "months 1 to 3 at $6,000, then $8,500". Null: they are options, or two prices for one thing. */
function scheduleOf(list: Price[]): { main: Price; steps: Pay["steps"] } | null {
  const base = list.filter((p) => !p.from && (!p.months || p.months[0] === 1));
  const later = list.filter((p) => !base.includes(p));
  if (base.length !== 1 || !later.length) return null;
  const main = base[0];
  let next = main.months?.[1] ? main.months[1] + 1 : null;
  const steps: Pay["steps"] = [];
  const dated = later.filter((p) => p.from);
  for (const p of later.filter((x) => !x.from).sort((a, b) => (a.months![0] || 99) - (b.months![0] || 99))) {
    const from: number | null = p.months![0] || next;
    if (!from || from < 2 || (next && from !== next)) return null;
    steps.push({ month: from, cents: p.cents, p });
    next = p.months![1] ? p.months![1] + 1 : null;
  }
  for (const p of dated) {
    const d = p.from!;
    if (d.y === undefined) return null;
    steps.push({ from: `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d ?? 1).padStart(2, "0")}`, cents: p.cents, p });
  }
  return { main, steps };
}

interface Ran {
  start: FoundDay;
  end: FoundDay;
}
/**
 * "Audit | Mar 1 to Mar 26 | $9,000" over "Retainer | Apr 1 to Sep 30 | $5,500 a month": each row has its own first and last day.
 * Null when the file is not laid out so, or the second reader has another day.
 */
function apartRows(f: FileText, pay: Pay, days: Days, C: Claims | undefined): { once: Ran; main: Ran } | null {
  if (!pay.main || !pay.once || pay.steps.length) return null;
  const ran = (p: Price): Ran | null => {
    const rows = [...new Set(pricesIn(f).filter((x) => x.cents === p.cents && x.per === p.per).map((x) => blockAt(f, x.at)))].filter((b) => b?.cells && !b.order);
    const within = (list: FoundDay[]) => list.filter((d) => rows.length === 1 && d.at >= rows[0]!.at && d.at < rows[0]!.end && !d.month && !d.open && !d.unsure);
    const [starts, ends] = [within(days.starts), within(days.ends)];
    return starts.length === 1 && ends.length === 1 ? { start: starts[0], end: ends[0] } : null;
  };
  const [once, main] = [ran(pay.once.p), ran(pay.main.p)];
  if (!once || !main || !(once.start.day < once.end.day && once.end.day < main.start.day)) return null;
  const other = (c: Said<string> | undefined, ...mine: string[]) => c && c !== "not there" && !mine.includes(c.v);
  return other(C?.start, once.start.day, main.start.day) || other(C?.end, once.end.day, main.end.day) ? null : { once, main };
}

/* ---------- the whole draft ---------- */

/** An invoice says so in a line of its own. "Payment is due thirty days from the invoice date" is an SOW's. */
const INVOICE = /^\W*(?:tax |sales |pro[- ]?forma )?invoice\s*(?:$|[#\d]|(?:no|number|date)\b)|\binvoice\s*(?:#|no\.|number\b)|\b(?:amount|balance|total) due\s*(?:[:|]|[$€£])/im;
const AN_SOW = /\b(?:statement of work|agreement between|scope of (?:work|services)|this (?:sow|agreement|contract|engagement|letter)|either (?:party|side|of us))\b|^\W*sow\b/im;
const CONTRACT = /\b(?:statement of work|sow|agreement|proposal|engagement|retainer|consulting|contractor|consultant|fractional|services|scope)\b/i;
/** Something about hours paid for whether they are used or not. Where a file has none of it, nothing is asked and nothing is counted on. */
const LEAST = /\b(?:minimum|at least|no (?:fewer|less) than|not less than|guarantee\w*|floor|whether or not|used? or not|unused|reserv\w+|holds?|commit\w*|blocks?|retain\w*)\b[^.;\n]{0,60}\bhours?\b|\bhours?\b[^.;\n]{0,60}\b(?:minimum|at least|guarantee\w*|whether or not|used? or not|unused|reserv\w+|commit\w*)\b/i;

/**
 * One draft from one file. Where nobody can tell whether a line goes on with the next ("Fee: $36,000, a third at the end" over "If
 * you stay on, $6,000 a month"), the file is read both ways, and what the two don't both say is asked.
 */
export function build(x: BuildIn): Built {
  const a = buildOne(x);
  const b = x.f.other && a.ok ? buildOne({ ...x, f: x.f.other }) : a;
  if (!a.ok || !b.ok) return a;
  const said = (d: typeof a.draft) => new Map(d.rows.map((r) => [r.k, r.value]));
  const [one, two] = [said(a.draft), said(b.draft)];
  const rows = new Set([...one.keys(), ...two.keys()].filter((k) => one.get(k) !== two.get(k)));
  const names = a.draft.name === b.draft.name ? [] : [b.draft.name, a.draft.name].filter((n): n is string => !!n);
  return rows.size || names.length ? buildOne({ ...x, f: x.f.other! }, { rows, names }) : a;
}
function buildOne(x: BuildIn, doubt?: Doubt): Built {
  const { f, today } = x;
  const unsure = (k: string) => !!doubt?.rows.has(k);
  const C = x.claims;
  // A ledger, a price list, a year of invoices in one file: nobody's agreement.
  if (amountsIn(f.text).length > SUMS_MOST) return { ok: false, code: "none" };
  const head = f.text.slice(0, 1500);
  if (!x.client && INVOICE.test(head) && !AN_SOW.test(f.text) && ((f.text.match(/\binvoice\b/gi)?.length ?? 0) > 1 || /\b(?:amount|balance|total) due\b/i.test(f.text))) return { ok: false, code: "invoice" };
  const found = clientIn(f, x.own);
  const who = doubt?.names.length ? { sure: null, maybe: [...(found.sure ? [found.sure] : []), ...found.maybe] } : found;
  // A line about another company ("Pinecrest Labs. A six month retainer") says nothing about this one.
  const elsewhere = (at: number): boolean => ofOthers(f, at, x.own, x.client ?? who.sure?.name ?? null);
  const pay = payIn(f, C, elsewhere, ["amount", "steps", "also"].some(unsure));
  const sums = pricesIn(f).some((p) => p.role !== "not" && p.role !== "extra");
  if (!x.client && !CONTRACT.test(f.text) && !pay.main && !pay.ask?.offers.length && !who.sure && !(sums && who.maybe.length)) return { ok: false, code: "none" };

  const cites = new Map<string, Cite>();
  const seen = (k: string, c: { at: number; end: number } | null | undefined) => {
    if (c) cites.set(k, cite(f, c.at, c.end));
  };
  const asks: SowAsk[] = [];
  const choice = (label: string, set: SowChoice["set"], c?: { at: number; end: number }): SowChoice => ({ label, set, ...(c ? cite(f, c.at, c.end) : {}) });
  const tab = (why: Why, two: string = TAB.two) => (why === "two" ? two : why === "open" ? TAB.open : why === "clash" ? TAB.check : TAB.none);

  /* who */
  let name: string | null = who.sure?.name ?? null;
  const known = [...(who.sure ? [who.sure] : []), ...who.maybe].filter((n, i, list) => list.findIndex((x) => x.name === n.name) === i);
  const same = nearName;
  if (x.client) name = x.client;
  else if (C?.client === "not there") name = null;
  else if (C?.client) {
    const v = saidName(C.client.v);
    const own = [...x.own.people, ...x.own.firms].some((o) => same(o, v));
    if (own) name = who.sure?.name ?? null;
    else if (who.sure) name = same(who.sure.name, v) ? (who.sure.name.length >= v.length ? who.sure.name : v) : null;
    else if (known.some((k) => same(k.name, v)) && !C.client.open) name = v;
    if (!name && !own && !known.some((k) => same(k.name, v))) known.push({ name: v, at: C.client.at, end: C.client.end });
    if (name) name = written(f.text, name);
  }
  if (!name) {
    // The file's own name says who: "Birchwell Software SOW.pdf". A button when its words say it too, else what the field starts with.
    const hint = guessed(f, x.fileName, x.own);
    const firms = known.some((k) => !isPerson(k.name));
    if (hint?.at !== undefined && !known.some((k) => same(k.name, hint.name))) known.splice(firms ? CHOICES_MOST - 1 : 0, 0, { name: hint.name, at: hint.at, end: hint.at + hint.name.length });
    const choices = known.slice(0, CHOICES_MOST).map((n) => choice(n.name, { name: n.name }, n));
    asks.push({ k: "name", q: Q.name, tab: known.length > 1 && who.sure ? TAB.check : TAB.none, choices, type: "name", field: FIELD.name, ...(!firms && hint && hint.at === undefined ? { guess: hint.name } : {}) });
  }
  const N = name ?? NOBODY;

  /* how, and how much */
  const term: Partial<BookTerm> = {};
  let also: Partial<BookTerm> | undefined;
  const rel: NonNullable<SowDraft["rel"]> = {};
  let kind: "retainer" | "hourly" | "project" | null = pay.main?.kind ?? null;
  if (pay.once) {
    also = { kind: "project", cents: pay.once.cents };
    if (pay.once.months) rel.once = pay.once.months;
    seen("also", pay.once.p);
  }
  if (pay.main) {
    Object.assign(term, { kind: pay.main.kind, cents: pay.main.cents, ...(pay.main.every ? { every: pay.main.every } : {}) });
    seen("amount", pay.main.p);
    const byMonth = pay.steps.filter((s) => s.month);
    if (byMonth.length) rel.steps = byMonth.map((s) => ({ month: s.month!, cents: s.cents }));
    const dated = pay.steps.filter((s) => s.from);
    if (dated.length) term.steps = dated.map((s) => ({ from: s.from!, cents: s.cents }));
    pay.steps.forEach((s, i) => seen(i ? `steps${i}` : "steps", s.p));
  } else {
    const a = pay.ask!;
    kind = a.kind;
    const lens = uniq(lengthsIn(f).filter((l) => l.strong && !l.paid && !elsewhere(l.at)).map((l) => ({ v: l.span, key: lengthKey(l.span), at: l.at, end: l.end, strong: true })));
    const months = lens.length === 1 ? monthsOf(lens[0].v) : null;
    const set = (p: Price): SowChoice["set"] =>
      p.per === "hour" ? { kind: "hourly", cents: p.cents } : p.per === "quarter" ? { kind: "retainer", every: 3, cents: p.cents } : p.per === "year" ? { kind: "retainer", every: 12, cents: p.cents } : p.per ? { kind: "retainer", cents: p.cents } : { kind: "project", cents: p.cents };
    if (a.why === "currency") {
      if (a.kind) term.kind = a.kind;
      asks.push({ k: "amount", q: Q.inDollars(N, said(a.offers[0])), tab: TAB.currency, choices: [], type: "money", field: FIELD.dollars });
    } else if (a.why === "unit") {
      const p = a.offers[0];
      const parts = p.per === "year" ? 12 : p.per === "quarter" ? 3 : p.per === null ? months : null;
      const each = parts && p.cents % parts === 0 ? p.cents / parts : null;
      term.kind = "retainer";
      const often = p.per === "week" || p.per === "day";
      // Two rates by the day or the week: neither is said to be theirs.
      const one = a.offers.filter((o) => o.per === "week" || o.per === "day").length === 1;
      const buttons = often ? a.offers.filter((o) => !o.per || o.per === "month").map((o) => choice(o.per ? said(o) : `${said(o)} once`, set(o), o)) : a.offers.flatMap((o) => [...(each ? [choice(payWords(each, "month"), { kind: "retainer", cents: each }, o)] : []), choice(o.per ? said(o) : `${said(o)} once`, set(o), o)]);
      asks.push({ k: "amount", q: often ? (one ? Q.perMonth(N, said(p)) : Q.monthly(N)) : Q.kind(N), tab: TAB.check, choices: buttons.slice(0, CHOICES_MOST), type: "money", field: buttons.length ? FIELD.other : FIELD.month });
    } else if (a.offers.length) {
      if (a.kind) term.kind = a.kind;
      const label = (p: Price) => (p.per ? said(p) : `${said(p)} once`);
      // A price by the week or the day is no month's pay: it is never a button.
      const taps = a.offers.filter((p) => p.per !== "week" && p.per !== "day");
      const which = a.why === "options" || (a.why === "check" && taps.length > 1);
      asks.push({ k: "amount", q: which ? Q.which(N) : a.kind === "hourly" ? Q.hourly(N) : a.kind === "project" ? Q.project(N) : a.why === "check" && !taps[0]?.per ? Q.kind(N) : Q.monthly(N), tab: a.why === "options" ? TAB.prices : a.why === "check" ? TAB.check : tab(a.why, TAB.prices), choices: a.why === "check" && taps.length === 1 && !taps[0].per && taps[0].role !== "once" && taps[0].role !== "total" ? [choice(payWords(taps[0].cents, "month", taps[0].cur), { kind: "retainer", cents: taps[0].cents }, taps[0]), choice(label(taps[0]), set(taps[0]), taps[0])] : taps.map((p) => choice(label(p), set(p), p)), type: "money", field: taps.length ? FIELD.other : a.kind === "hourly" ? FIELD.hour : a.kind === "project" ? FIELD.project : FIELD.month });
    } else {
      // "No price" only where there is none: a sum that nothing says is the pay is still a sum.
      const noPrice = sums || pricesIn(f).some((p) => p.per === "month") ? TAB.check : TAB.noPrice;
      asks.push({ k: "kind", q: Q.kind(N), tab: noPrice, choices: [choice("By the month", { kind: "retainer" }), choice("By the hour", { kind: "hourly" }), choice("For a project", { kind: "project" })] });
      asks.push({ k: "amount", q: Q.monthly(N), tab: noPrice, choices: [], type: "money", field: FIELD.month, when: { k: "kind" } });
    }
  }
  const shares = sharesIn(f);
  if (shares.length) {
    const s = shares[0];
    // Never counted: the file's own words, on a line of their own.
    term.share = shareWords(s.words);
    seen("share", { at: s.at, end: Math.min(s.end, s.at + 1) });
  }

  /* hours */
  const hours = settle(hoursIn(f).filter((h) => h.is !== "least").map((h) => ({ v: h.n, key: String(h.n), at: h.at, end: h.end, strong: h.strong && !unsure("hours"), ...(h.open ? { open: true as const } : {}) })), C?.hours, String);
  if (kind === "hourly") {
    if (hours.sure) (term.hours = hours.sure.v), seen("hours", hours.sure);
    else asks.push({ k: "hours", q: Q.hours(N), tab: tab(hours.why), choices: hours.offers.slice(0, CHOICES_MOST).map((h) => choice(`${h.v} hours`, { hours: h.v }, h)), type: "hours", field: FIELD.hours });
    const least = hoursIn(f).filter((h) => h.is === "least" && h.strong);
    const free = noMinimum(f);
    if (least.length === 1 && !free && !unsure("minHours")) (term.minHours = least[0].n), seen("minHours", least[0]);
    else if (free && !least.length && !unsure("minHours")) (term.minHours = 0), seen("minHours", free);
    // "The Client guarantees 40 hours each month": who promises them is the member's to say, with the number to tap.
    const said = least.length ? least : hoursIn(f).filter((h) => { const at = sentenceAt(f, h.at); return h.is === "usual" && LEAST.test(f.text.slice(at.at, at.end)); });
    if (term.minHours === undefined && (least.length || LEAST.test(f.text))) asks.push({ k: "minHours", q: Q.minHours(N), tab: least.length ? TAB.two : said.length ? TAB.check : TAB.none, choices: [choice(CHOICE.none, { minHours: 0 }), ...said.filter((h, i) => said.findIndex((x) => x.n === h.n) === i).slice(0, 2).map((h) => choice(`${h.n} hours`, { minHours: h.n }, h))], type: "hours", field: FIELD.hours });
  }

  /* the first day */
  // The months or days one price is for are the contract's only when that price is what they pay, or the only one asked about.
  const nearby = (at: number) => { const s = sentenceAt(f, at); return pricesIn(f).filter((p) => p.at >= s.at && p.at < s.end); };
  const theirs = pay.main ? [pay.main.p, ...pay.steps.map((s) => s.p)] : pay.ask!.offers;
  const ranges = (list: Price[]): boolean => list.length > 1 && /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b[^$€£]{0,20}\b(?:to|through|until|and)\b|\bmonths?\s+\d/i.test(f.text.slice(list[0].end, list[list.length - 1].at));
  const paidFor = (at: number): boolean => { const near = nearby(at); return !pay.main && ranges(near) ? false : near.length ? near.some((p) => theirs.some((t) => t.cents === p.cents)) && (!!pay.main || theirs.every((t) => near.some((p) => p.cents === t.cents))) : !!pay.main; };
  // "$30,000 over the five months", at $6,000 a month: the sum says how long.
  const comesTo = (at: number, months: number | null): boolean => !!pay.main && pay.main.kind === "retainer" && !pay.main.every && !pay.steps.length && !!months && months > 1 && /\b(?:over|for|across)\s+(?:(?:all|the|its|a|full|whole|entire)\s+)*$/i.test(f.text.slice(sentenceAt(f, at).at, at)) && nearby(at).some((p) => !p.per && p.cents === pay.main!.cents * months);
  const daysRead = daysIn(f, today);
  const two = ["start", "until", "also"].some(unsure) ? null : apartRows(f, pay, daysRead, C);
  const only = (d: FoundDay): Settled<string> => ({ sure: { v: d.day, key: d.day, at: d.at, end: d.end, strong: true }, why: "none", offers: [] });
  // "$6,000 in January and $4,000 a month from February": something is paid before that day.
  const apiece = pricesIn(f).filter((p) => fits(p) && p.role !== "total" && !p.months && !theirs.some((t) => t.cents === p.cents || sameMoney(t, p)));
  const unpaid = (d: FoundDay): FoundDay => ((d.paid && !paidFor(d.at)) || (d.priced && apiece.length > 0) || (d.strong && elsewhere(d.at)) ? { ...d, strong: false } : d);
  const days = { ...daysRead, starts: daysRead.starts.map(unpaid).map((d) => (unsure("start") ? { ...d, strong: false } : d)), ends: daysRead.ends.map((d) => ((d.paid && pay.steps.length) || unsure("until") ? { ...d, strong: false } : unpaid(d))) };
  const dayCand = (d: FoundDay): Cand<string> => ({ v: d.day, key: d.day, at: d.at, end: d.end, strong: d.strong && !d.month, ...(d.open ? { open: true as const } : {}) });
  const begins = days.starts.filter((s) => !s.effective);
  const effective = days.starts.filter((s) => s.effective);
  const firsts = begins.length ? begins : effective;
  // A month alone ("October 2026") is its first day, unless a day of that month is named as the first.
  const monthOnly = firsts.filter((d) => d.month && d.strong);
  const cands = firsts.map(dayCand).map((c, i) => (firsts[i].month && firsts[i].strong && !firsts.some((d) => !d.month && d.day.slice(0, 7) === firsts[i].day.slice(0, 7)) ? { ...c, strong: true } : c)).filter((c, i) => !firsts[i].month || c.strong);
  for (const d of firsts) if (d.or) cands.push({ v: d.or, key: d.or, at: d.at, end: d.end, strong: false });
  let start = two ? only(two.once.start) : settle(cands, C?.start, dayKey);
  // A trial, or a stretch of dates nothing explains, before the day the file calls the first: which of them it is, is asked.
  const sooner = !start.sure || two ? [] : [...daysRead.before, ...days.starts.filter((d) => !d.strong)].filter((d) => !d.open && !d.month && d.day < start.sure!.v && apart(start.sure!.v, d.day) > 3 && apart(start.sure!.v, d.day) < 200 && (!daysRead.dated || d.day > daysRead.dated));
  if (sooner.length) start = { sure: null, why: "two", offers: uniq([start.sure!, ...sooner.map(dayCand)]) };
  // The day an amendment names is when the change holds. Whether the work began that day is asked.
  if (start.sure && !two && AMENDS.test(f.blocks.slice(0, 5).map((b) => f.text.slice(b.at, b.end)).join("\n"))) start = { sure: null, why: "none", offers: start.offers };
  if (start.sure) {
    seen("start", start.sure);
  } else {
    asks.push({ k: "start", q: Q.start(N), tab: tab(start.why, TAB.dates), choices: start.offers.slice(0, CHOICES_MOST).map((d) => choice(longDayOf(d.v), { start: d.v }, d)), type: "date", field: FIELD.date });
  }
  const first = start.sure?.v ?? null;

  /* until when */
  const lens = lengthsIn(f).map((l): Cand<Length> => ({ v: l.span, key: lengthKey(l.span), at: l.at, end: l.end, strong: !unsure("until") && ((l.strong && (!l.paid || paidFor(l.at)) && !elsewhere(l.at)) || comesTo(l.at, monthsOf(l.span))), ...(l.open ? { open: true as const } : {}) }));
  const length = settle(two ? [] : lens, two ? undefined : C?.length, lengthKey);
  const end = two ? only(two.main.end) : settle(days.ends.map((d): Cand<string> => ({ v: d.day, key: d.day, at: d.at, end: d.end, strong: d.strong, ...(d.open ? { open: true as const } : {}) })), C?.end, dayKey);
  const ours = <T extends { at: number; strong: boolean }>(list: T[]): T[] => list.map((a) => (a.strong && elsewhere(a.at) ? { ...a, strong: false } : a));
  // "No minimum": of months, for a client who pays by the month. By the hour it can be of hours.
  const afters = ours(aftersIn(f)).map((a) => (a.least && kind !== "retainer" ? { ...a, strong: false } : a));
  const leaving = unsure("early") || unsure("notice");
  const exits = ours(noticesIn(f)).map((n) => (leaving ? { ...n, strong: false } : n));
  const out0 = freeExit(f);
  const free = out0 && leaving ? { ...out0, strong: false } : out0;
  // "After that it goes month to month" is not month to month from the first day.
  // Nor is "we try it until the end of July", wherever month to month stands.
  const ongoing = unsure("until") || afters.some((a) => a.then === "monthly" && a.next) || UNTIL_THEN.test(f.text) ? null : afters.find((a) => a.then === "monthly" && a.strong) ?? null;
  const lastOf = (s: Length) => (first ? lastDay(first, s as Span) : null);
  let locked: "date" | "length" | "monthly" | "ask" = "ask";
  let until: string | null = null;
  const untilAsk = (why: Why, choices: SowChoice[]) => {
    const usual = [choice(CHOICE.monthly, {}), ...[3, 6, 12].map((n) => choice(CHOICE.months(n), { months: n }))];
    asks.push({ k: "until", q: kind === "project" ? Q.ends(N) : Q.until(N), tab: tab(why, TAB.dates), choices: kind === "project" ? choices.slice(0, CHOICES_MOST) : choices.length ? [choice(CHOICE.monthly, {}), ...choices.slice(0, CHOICES_MOST)] : usual, type: "date", field: FIELD.date });
  };
  const lengthChoice = (c: Cand<Length>): SowChoice => (monthsOf(c.v) !== null ? choice(CHOICE.months(monthsOf(c.v)!), { months: monthsOf(c.v)! }, c) : lastOf(c.v) ? choice(longDayOf(lastOf(c.v)!), { until: lastOf(c.v)! }, c) : c.v.unit === "week" ? choice(CHOICE.weeks(c.v.n), { weeks: c.v.n }, c) : choice(spanWords(c.v), {}, c));
  // "The term is month to month", beside a length that says otherwise: which it is, is asked.
  const monthlyTerm = afters.some((a) => a.then === "monthly" && a.strong && !a.next && /\b(?:term|length|duration|agreement|sow|engagement|contract|retainer)\s*(?:[:|]|is|will be|shall be|runs|goes|continues)\s*(?:on\s+(?:a\s+)?)?$/i.test(f.text.slice(sentenceAt(f, a.at).at, a.at)));
  const twoStarts = !two && !!effective.length && !!begins.length && start.sure && effective.some((e) => e.strong && e.day !== start.sure!.v);
  if (end.sure) {
    const worked = length.sure && first ? lastDay(first, length.sure.v as Span) : null;
    if (worked && Math.abs(apart(worked, end.sure.v)) > 15) untilAsk("two", [choice(longDayOf(end.sure.v), { until: end.sure.v }, end.sure), choice(longDayOf(worked), { until: worked }, length.sure!)]);
    else (locked = "date"), (until = end.sure.v), seen("until", end.sure);
  } else if (end.why === "two" || end.why === "clash") untilAsk(end.why, end.offers.map((d) => choice(longDayOf(d.v), { until: d.v }, d)));
  else if (length.sure && twoStarts) {
    const e = effective.find((x) => x.strong)!;
    const [a, b] = [lastDay(e.day, length.sure.v as Span), lastDay(start.sure!.v, length.sure.v as Span)];
    untilAsk("two", [choice(longDayOf(a), { until: a }, e), choice(longDayOf(b), { until: b }, start.sure!)]);
  } else if (length.sure && monthlyTerm) untilAsk("two", [lengthChoice(length.sure)]);
  else if (length.sure) {
    seen("until", length.sure);
    if (first) (locked = "date"), (until = lastDay(first, length.sure.v as Span));
    else (locked = "length"), (rel.length = { n: length.sure.v.n, unit: length.sure.v.unit });
  } else if (!length.offers.some((o) => o.strong || o.open) && length.why !== "clash" && ongoing && kind !== "project") (locked = "monthly"), seen("until", ongoing);
  else {
    const offers = length.offers.filter((o) => o.strong || o.open || length.why === "clash" || kind === "project").map(lengthChoice);
    // "Dana is back June 1": a day the cover likely ends, to tap.
    untilAsk(length.why, offers.length ? offers : days.ends.filter((d) => d.back).slice(0, 1).map((d) => choice(longDayOf(d.day), { until: d.day }, d)));
  }

  /* "The fee goes up by 5% each year": what that comes to is worked out here, so it is a button and never a line. */
  const rise = pay.main?.kind === "retainer" && !pay.steps.length ? raiseIn(f) : null;
  const risesOn = !rise || !pay.main ? null : rise.on ? dayOf(rise.on)?.day ?? null : first ? shift(two ? two.main.start.day : first, { n: 12, unit: "month" }) : null;
  if (rise && risesOn && (!first || risesOn > first) && !elsewhere(rise.at)) {
    const cents = Math.round((pay.main!.cents * (100 + rise.percent)) / 100);
    asks.push({ k: "steps", q: Q.later(N), tab: TAB.check, choices: [choice(`${payWords(cents, null)} from ${monthYear(risesOn)}`, { steps: [{ from: risesOn, cents }] }, rise), choice(CHOICE.same, {})] });
  }

  /* what happens after, whether they can leave before, and the notice */
  const fixed = locked === "date" || locked === "length";
  const over = fixed && until !== null && until < today;
  const whenLocked = locked === "ask" ? { when: { k: "until", not: [0] } } : {};
  const rows: { k: string; label: string; value: string }[] = [];
  if (kind !== "project" && locked !== "monthly") {
    const after = settle(afters.map((a): Cand<After> => ({ v: a.then, key: a.then, at: a.at, end: a.end, strong: a.strong && !unsure("then"), ...(a.open ? { open: true as const } : {}) })), C?.after, String);
    // "for the fee after month 3": what the file says of the time after, and what a renewal lasts.
    if (after.sure) {
      term.then = after.sure.v;
      seen("then", after.sure);
      const of = afters.filter((a) => a.then === after.sure!.v);
      if (after.sure.v === "ends" && of.some((a) => a.agree)) rows.push({ k: "then", label: FORM.then, value: LINE.agree });
      if (after.sure.v === "renews") {
        const long = uniq(of.filter((a) => a.months).map((a) => ({ v: a.months!, key: String(a.months), at: a.at, end: a.end, strong: true })));
        const s = sentenceAt(f, after.sure.at);
        const like = /\b(?:successive|like|same|equal|identical|similar)\b/i.test(f.text.slice(s.at, s.end));
        if (long.length === 1) term.renewMonths = long[0].v;
        else if (!like || long.length > 1) asks.push({ k: "renewMonths", q: Q.renews(N), tab: long.length > 1 ? TAB.two : TAB.none, choices: (long.length ? long.map((l) => l.v) : [3, 6, 12]).map((n) => choice(CHOICE.months(n), { renewMonths: n })), ...whenLocked });
      }
      if (over && after.sure.v === "ends") asks.push(endedAsk(N, until!, today));
    } else if (over && !after.offers.length) asks.push(endedAsk(N, until!, today));
    else asks.push({ k: "then", q: Q.after(until, today), tab: tab(after.why), choices: [choice(CHOICE.monthly, { then: "monthly" }), choice(CHOICE.renews, { then: "renews" }), choice(CHOICE.ends, { then: "ends" })].map((c, i) => ({ ...c, ...(after.offers.find((o) => o.key === ["monthly", "renews", "ends"][i]) ? cite(f, after.offers.find((o) => o.key === ["monthly", "renews", "ends"][i])!.at) : {}) })), ...whenLocked });
  }

  if (kind !== "project") {
    const cand = (n: FoundNotice): Cand<number> => ({ v: n.days, key: String(n.days), at: n.at, end: n.end, strong: n.strong, ...(n.open ? { open: true as const } : {}) });
    const outs = exits.filter((n) => n.is === "out");
    const stops = exits.filter((n) => n.is === "renewal");
    const out = settle(outs.map(cand), C?.notice !== undefined && C.notice !== "not there" && stops.some((s) => s.days === (C.notice as { v: number }).v) && !outs.some((s) => s.days === (C.notice as { v: number }).v) ? undefined : C?.notice, String);
    const stop = settle(stops.map(cand), undefined, String);
    const renews = term.then === "renews";
    // At the end of a term that renews, the notice against renewing is the one that counts.
    const end = renews && stop.sure ? stop : out;
    const way = out.sure ? outs.find((n) => n.days === out.sure!.v && n.strong) ?? outs.find((n) => n.days === out.sure!.v)! : null;
    if (locked !== "monthly") {
      // Can they leave before the locked time is over?
      const phase = afters.some((a) => a.then === "monthly" && a.strong);
      const early = (days: number, c: { at: number; end: number }) => {
        term.early = days;
        seen("early", c);
        if (!way?.after) return;
        if (first) term.earlyFrom = shift(two ? two.main.start.day : first, way.after);
        else rel.earlyAfter = { n: way.after.n, unit: way.after.unit };
      };
      const total = length.sure ? monthsOf(length.sure.v as Span) : null;
      const held = way?.after ? monthsOf(way.after) : null;
      const whole = held !== null && ((total !== null && held >= total) || (first !== null && until !== null && shift(two ? two.main.start.day : first, way!.after!) > until));
      const never = leaving ? null : noExit(f, { until, months: total, client: name });
      const no = never && !elsewhere(never.at) ? never : null;
      // Nobody leaves before it is over, and no way out says otherwise: a no, with the page it is on.
      if (no && (!outs.length || way?.later)) seen("early", no);
      else if (whole) seen("early", way!);
      else if (!no && way && (way.after || way.anytime) && !way.later && !whole) early(way.days, way);
      else if (!no && way && !way.later && !whole && !phase && !renews && !/\b(?:initial|first|minimum) (?:term|period|commitment)\b/i.test(f.text)) early(way.days, way);
      else if (!no && !outs.length && free?.strong) early(0, free);
      else if (!over) {
        const offers = out.offers.length ? out.offers.slice(0, 2).map((o) => o.v) : [30, 60];
        asks.push({ k: "early", q: Q.early(N, until, today), tab: no ? TAB.two : outs.length || free ? TAB.check : TAB.none, choices: [choice(CHOICE.no, {}, no ?? undefined), ...offers.map((n) => choice(CHOICE.yesNotice(n), { early: n, ...(end.sure ? {} : { notice: n }) }, outs.find((o) => o.days === n))), choice(CHOICE.notSure, { unsure: ["early"] })], ...whenLocked });
      }
    }
    if (end.sure) (term.notice = end.sure.v), seen("notice", end.sure);
    else if (free?.strong && !outs.length && !stops.length) (term.notice = 0), seen("notice", free);
    else if (term.then !== "ends") {
      const offers = end.offers.slice(0, 2);
      const buttons = offers.length ? offers.map((o) => choice(CHOICE.days(o.v), { notice: o.v }, o)) : [choice(CHOICE.none, { notice: 0 }), choice(CHOICE.days(30), { notice: 30 }), choice(CHOICE.days(60), { notice: 60 })];
      const parent = asks.find((a) => a.k === "then");
      const ends = parent?.choices.findIndex((c) => c.set.then === "ends") ?? -1;
      // "Yes, 30 days' notice" to leaving early is the notice too, and a contract that ends by itself needs none.
      const early = asks.find((a) => a.k === "early");
      const when = [...(parent && locked !== "ask" ? [{ k: "then", not: [ends] }] : []), ...(early ? [{ k: "early", not: early.choices.flatMap((c, i) => (c.set.notice === undefined ? [] : [i])), free: true as const }] : [])];
      asks.push({ k: "notice", q: Q.notice(N), tab: end.why === "none" && free ? TAB.check : tab(end.why), choices: [...buttons, choice(CHOICE.notSure, { unsure: ["notice"] })], type: "days", field: FIELD.days, ...(when.length ? { when } : {}) });
    }
  }

  /* signed */
  const sign = signingIn(f, today);
  const filled = sign && "day" in sign ? sign : null;
  const signed = settle(filled ? [{ v: filled.day, key: filled.day, at: filled.at, end: filled.end, strong: filled.strong && !unsure("signed") }] : [], C?.signed, dayKey);
  if (signed.sure && signed.sure.v <= today) (term.signed = signed.sure.v), seen("signed", signed.sure);
  else asks.push({ k: "signed", q: Q.signed(N), tab: TAB.none, choices: [choice(CHOICE.signed, { ...(signed.offers[0] && signed.offers[0].v <= today ? { signed: signed.offers[0].v } : {}) }, signed.offers[0]), choice(CHOICE.notSigned, { unsigned: true })] });

  // "$40,000 once" to a price by the week is a project: nothing goes on after it, and there is no notice.
  const paid = asks.find((a) => a.k === "amount");
  const once = kind === "project" ? [] : (paid?.choices ?? []).flatMap((c, i) => (c.set.kind === "project" ? [i] : []));
  if (once.length) for (const a of asks) if (["then", "renewMonths", "early", "notice"].includes(a.k)) a.when = [...[a.when ?? []].flat(), { k: "amount", not: once }];
  // The same where how they pay is itself asked. And a price by the hour needs the hours of a usual month.
  const how = asks.find((a) => a.k === "kind");
  if (how) for (const a of asks) if (["then", "renewMonths", "early", "notice"].includes(a.k)) a.when = [...[a.when ?? []].flat(), { k: "kind", not: how.choices.flatMap((c, i) => (c.set.kind === "project" ? [i] : [])) }];
  const from = how ?? paid;
  const hourly = kind !== "hourly" && !!from?.choices.some((c) => c.set.kind === "hourly");
  if (hourly) asks.splice(asks.indexOf(paid!) + 1, 0, { k: "hours", q: Q.hours(N), tab: tab(hours.why), choices: hours.offers.slice(0, CHOICES_MOST).map((h) => choice(`${h.v} hours`, { hours: h.v }, h)), type: "hours", field: FIELD.hours, when: { k: from!.k, not: from!.choices.flatMap((c, i) => (c.set.kind === "hourly" ? [] : [i])) } });

  /* put together */
  let whole: Partial<BookTerm> = term;
  let one = also;
  const keep = !first && (rel.length || rel.steps || rel.earlyAfter || rel.once || also) ? rel : undefined;
  if (two) {
    whole = { ...term, start: two.main.start.day, until: two.main.end.day };
    one = { ...also, start: two.once.start.day, until: two.once.end.day };
  } else if (first) {
    ({ term: whole, also: one } = placed(term, also, rel, first));
    if (until && !whole.until) whole.until = until;
  } else if (until) whole.until = until;
  // A button with the file's own words behind it, or a name only the file's name gives: that is there to check, not "Not in the SOW".
  for (const a of asks) if (a.tab === TAB.none && (a.guess || a.choices.some((c) => c.words))) a.tab = TAB.check;
  const card = rowsOf({ term: whole, also: one, first, rel: keep, monthly: locked === "monthly", open: asks.map((a) => a.k), read: true }, today).map((r): SowRow => {
    const said = rows.find((y) => y.k === r.k);
    const c = cites.get(r.k);
    const month = r.k === "start" && monthOnly.some((d) => d.day === first) && start.sure && blockAt(f, start.sure.at) ? monthYear(first!) : null;
    return { ...r, ...(said ? { value: said.value } : {}), ...(month ? { value: month } : {}), ...(c?.page ? { page: c.page } : {}), ...(c?.words ? { words: c.words } : {}) };
  });
  return { ok: true, draft: { name, term: whole, ...(one ? { also: one } : {}), ...(keep ? { rel: keep } : {}), rows: card, asks } };
}

const endedAsk = (name: string, until: string, today: string): SowAsk => ({ k: "then", q: Q.ended(name), tab: TAB.ended(until, today), choices: [{ label: CHOICE.yes, set: { then: "monthly" } }, { label: CHOICE.no, set: { then: "ends" } }] });
const apart = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);
const shift = (day: string, s: Length) => (monthsOf(s) !== null ? sameDay(day, monthsOf(s)!) : plusDays(day, daysOf(s)));
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthYear = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
const longDayOf = (day: string) => `${shortDay(day)}, ${day.slice(0, 4)}`;
/** The file's own words for a share of revenue, 120 letters at most, cut at a word. */
export function shareWords(s: string): string {
  const t = s.replace(/\s+/g, " ").trim().replace(/[.;,\s]+$/, "");
  return t.length <= 120 ? t : `${t.slice(0, 117).replace(/\s+\S*$/, "")}...`;
}
export type { Settled, Cur };
