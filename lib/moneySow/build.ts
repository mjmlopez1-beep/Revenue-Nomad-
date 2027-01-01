/**
 * From the words of a file to a draft a member can check: what is said outright goes on the card with its page, and what is not
 * is a question, one at a time, in the order that makes sense to answer. Nothing is worked out that isn't in the file, except to
 * offer it as a button ("$8,500 a month" for $102,000 a year). Pure: the file is dropped once this returns.
 */
import { plusDays, sameDay } from "../money";
import type { BookTerm, SowAsk, SowChoice, SowDraft, SowRow } from "../moneyTypes";
import { firstWords, FORM, hoursOf, PICK as TAP } from "../moneyWords";
import { cutsIn, firstPayIn, hoursSaid, optOutsIn, paidWhen, type HoursSaid } from "./more";
import { NOBODY, placed, rowsOf } from "./draft";
import { clientIn, familyOf, guessed, isPerson, ofOthers, written, type Own, companiesIn, HOLDING, nobody, oneAndSame, signersIn } from "./names";
import { bonusIn, LISTED, pricesIn, raiseIn, rowsPaid, sharesIn, type Per, type Price } from "./pay";
import { nearName, saidName } from "./same";
import { settle, uniq, type Cand, type Said, type Settled, type Why } from "./settle";
import { aftersIn, daysIn, endsOn, freeExit, hoursIn, lengthsIn, noExit, noMinimum, noticesIn, order, signaturesIn, signedPage, signingIn, type After, type Days, type FoundDay, type FoundNotice } from "./term";
import { blockAt, cite, isOpen, sentence, sentenceAt, type Cite, type FileText } from "./text";
import { amountsIn, datesIn, dayOf, daysOf, lastDay, monthsOf, NUMBER_WORDS, shortDay, spanWords, wordsToNumber, type Cur, type Span } from "./values";
import { CHOICE, FIELD, LINE, oftenWords, payWords, Q, TAB } from "./words";

type Length = Pick<Span, "n" | "unit" | "business">;
/** What a second reader says a file holds, each found in the file (lib/moneySow/check.ts). */
export interface Claims {
  client?: Said<string>;
  /** Who signs for the client. */
  signer?: Said<string>;
  prices?: { cents: number; per: Per | "once" | "total"; months?: [number, number | null]; option?: string; at: number; end: number; open?: true }[];
  /** It named a price the file doesn't hold. */
  badPrice?: true;
  /** It named payments the file doesn't hold, or that don't add up. */
  badPayments?: true;
  start?: Said<string>;
  end?: Said<string>;
  length?: Said<Length>;
  after?: Said<After>;
  notice?: Said<number>;
  /** Whether they can end it before the first term is over. */
  early?: Said<boolean>;
  hours?: Said<Pick<HoursSaid, "n" | "per" | "most">>;
  /** When a project is paid. */
  payments?: { how: "start" | "half" | "end" | "days"; days?: { on: string; cents: number }[]; at: number; end: number; plain?: true };
  /** The one day they can opt out by. */
  optOut?: Said<string>;
  first?: Said<{ cents: number; full?: string }>;
  /** The notice to cut the hours, in days. */
  cut?: Said<number>;
  /** A term that changes no month, in the file's own words. */
  note?: Said<string>;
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
  /** The longer of two ways to write one name, which the file writes more than once: "Harborline Data Studio" over two lines. */
  name?: string;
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
  ask: { why: Why | "currency" | "unit" | "options" | "check" | "before"; offers: Price[]; kind: "retainer" | "hourly" | "project" | null } | null;
  /** The rows of a table that says what each stretch of months costs, first to last. */
  rows?: { at: number; end: number }[];
}
/** Paid by the day, the week or every two weeks: what that comes to in a month is the member's to say. */
const ticks = (p: Price): boolean => p.per === "week" || p.per === "day" || !!p.often;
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

/** Words that make rows of a table offers to pick from, not one price after the other. */
/** The sums under "Monthly fee" in rows that each name a stretch of time: what a month costs, whatever the last column says of it. */
const A_PERIOD = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b|\bq[1-4]\b|\b(?:months?|years?|quarters?)\s+(?:\d|one|two|three)/i;
function byTheMonth(f: FileText): (p: Price) => boolean {
  const cols: { at: number; end: number }[] = [];
  let col = -1;
  let was = -2;
  f.blocks.forEach((b, k) => {
    if (!b.cells || b.order) return void (col = -1);
    const texts = b.cells.map((c) => f.text.slice(c.at, c.end));
    // "Billing month | Amount" over one row for each month, the last of them for every month after.
    if (texts.length === 2 && /^\W*(?:(?:billing|calendar|service|invoice)\s+)?(?:months?|period)\W*$/i.test(texts[0]) && /^\W*(?:amounts?|fees?|prices?|rates?|retainer|cost)\W*$/i.test(texts[1])) {
      const rows: { at: number; end: number }[] = [];
      let last = "";
      for (let n = k + 1; f.blocks[n]?.cells?.length === 2 && !f.blocks[n].order; n++) {
        last = f.text.slice(f.blocks[n].cells![0].at, f.blocks[n].cells![0].end);
        if (!MONTH_ROW.test(last.replace(FROM_THEN_ON, ""))) break;
        rows.push(f.blocks[n].cells![1]);
      }
      if (rows.length > 1 && FROM_THEN_ON.test(last)) cols.push(...rows);
    }
    if (k !== was + 1) col = -1;
    was = k;
    if (!texts.some((t) => /[$€£]|\d,\d{3}/.test(t))) return void (col = texts.findIndex((t, i) => i > 0 && /^\W*(?:monthly\b|(?:fee|price|rate|retainer|cost)s?\s*(?:\(?\s*(?:per|a|each|\/)\s*mo(?:nth)?)|per month\b)/i.test(t)));
    if (col > 0 && b.cells[col] && A_PERIOD.test(texts[0]) && !PICK.test(texts[0])) cols.push(b.cells[col]);
  });
  return (p) => cols.length > 1 && !p.open && cols.some((c) => p.at >= c.at && p.at < c.end);
}
/** "April 2027 and each month after", "July 2027 onward": the last row of a table by the month, and the pay from then on. */
const FROM_THEN_ON = /[\s,]*(?:\(?\s*(?:and\s+)?(?:(?:each|every|all)\s+(?:following\s+)?months?(?:\s+(?:after|thereafter|following|that follows))?|onwards?|ongoing|thereafter|after(?:wards)?|later|on|beyond|forward)\s*\)?|\+)\W*$/i;
const PICK = /\b(?:option|package|tier|plan|choice|alternative)\b/i;
const Q_WORDS = ["first", "second", "third", "fourth"];
/** "Jan 2027", alone in the first column. */
const cellDay = (t: string): string | null => {
  t = t.replace(FROM_THEN_ON, "");
  const d = datesIn(t);
  return d.length === 1 && d[0].y !== undefined && !d[0].odd && t.trim().length < 24 ? dayOf(d[0])?.day ?? null : null;
};
/** "February - April 2027", alone in a cell: its first day. */
const cellFrom = (t: string): string | null => {
  const m = t.trim().match(/^([a-z]{3,9})\.?(?:\s+(20\d\d))?\s*(?:-|to|through|thru)\s*([a-z]{3,9})\.?\s+(20\d\d)$/i);
  if (!m) return null;
  const [a, b] = [m[1], m[3]].map((x) => MONTHS.findIndex((n) => n.slice(0, 3).toLowerCase() === x.slice(0, 3).toLowerCase() && n.toLowerCase().startsWith(x.toLowerCase().replace(/^sept$/, "sep"))) + 1);
  if (!a || !b) return null;
  return `${m[2] ?? Number(m[4]) - Number(a > b)}-${String(a).padStart(2, "0")}-01`;
};
/** "January to March 2027 | $6,000", "April to June 2027 | $7,500": each row has its own first day, one after the other. */
function risingRows(f: FileText, prices: Price[], today: string): { main: Price; steps: Pay["steps"]; rows: { at: number; end: number }[] } | null {
  const days = daysIn(f, today);
  const list: { p: Price; from: string; to: string | null; at: number; end: number }[] = [];
  for (const p of [...prices].sort((a, b) => a.at - b.at)) {
    const b = blockAt(f, p.at);
    if (!b?.cells || b.order || list.some((r) => r.at === b.at)) continue;
    const head = f.text.slice(b.at, p.at);
    if (PICK.test(head)) return null;
    const inRow = (all: FoundDay[]) => all.filter((d) => d.at >= b.at && d.at < b.end && !d.open && !d.unsure && !d.or);
    const q = head.match(/\bq([1-4])\s*,?\s*(?:of\s+)?(20\d\d)\b/i) ?? head.match(/\b(first|second|third|fourth) quarter,?\s*(?:of\s+)?(20\d\d)\b/i);
    const n = q ? (/\d/.test(q[1]) ? Number(q[1]) : Q_WORDS.indexOf(q[1].toLowerCase()) + 1) : 0;
    const starts = inRow(days.starts);
    // "2027 | $6,000": a price for each year.
    const year = f.text.slice(b.cells[0].at, b.cells[0].end).match(/^\W*(?:calendar\s+(?:year\s+)?|year\s+)?(20\d\d)\W*$/i)?.[1];
    const from = year ? `${year}-01-01` : q ? `${q[2]}-${String(n * 3 - 2).padStart(2, "0")}-01` : starts.length === 1 ? starts[0].day : cellDay(f.text.slice(b.cells[0].at, b.cells[0].end)) ?? b.cells.map((c) => cellFrom(f.text.slice(c.at, c.end))).find(Boolean) ?? null;
    if (!from) continue;
    list.push({ p, from, to: inRow(days.ends)[0]?.day ?? null, at: b.at, end: b.end });
  }
  const all = new Set(prices.map((p) => p.cents));
  if (list.length < 2 || [...all].some((c) => !list.some((r) => r.p.cents === c))) return null;
  if (list.some((r, i) => i > 0 && (r.from <= list[i - 1].from || (list[i - 1].to !== null && r.from <= list[i - 1].to!)))) return null;
  // The rows of one table, with nothing between them.
  const at = list.map((r) => f.blocks.findIndex((b) => b.at === r.at));
  if (at.some((k, i) => i > 0 && k !== at[i - 1] + 1)) return null;
  return { main: list[0].p, steps: list.slice(1).filter((r, i) => r.p.cents !== list[i].p.cents).map((r) => ({ from: r.from, cents: r.p.cents, p: r.p })), rows: list.map(({ at, end }) => ({ at, end })) };
}

const A_MONTH = "(?:[Tt]rial|[Pp]ilot|(?:[Ff]irst|[Ll]ast|[Ss]econd) (?:month|two months|\\d+ (?:days|weeks))|January|February|March|April|May|June|July|August|September|October|November|December)";
const NO_PAY = "(?:at no (?:charge|cost)|free of charge|(?:is|are) (?:free|unpaid|not (?:billed|charged|paid))|without (?:charge|pay)|on (?:me|the house)|[Nn]o (?:fee|charge|payment) (?:is|will be) (?:due|charged|payable|owed)|[Nn]o (?:fee|charge))";
/** "February is a trial month at no charge", "No fee is due in December": a month in the term that nobody pays for. */
const UNPAID = new RegExp(`\\b${A_MONTH}\\b[^.;\\n]{0,40}\\b${NO_PAY}\\b|\\b${NO_PAY}\\b[^.;\\n]{0,30}\\b${A_MONTH}\\b`);
const BILLED_FOR = /\b(?:billed|payable|charged)\s+(?:only\s+)?(?:for|in|over)\s+(?:the\s+)?(?:\w+\s+)?months\b/i;
const CHANGES = /\b(?:effective(?:\s+date)?|takes? effect|in effect|starts?|starting|begins?|beginning|commenc\w+|from|as of|in force)\s*(?:[:|]\s*)?(?:on\s+|as of\s+|from\s+)?(?:the\s+)?(?:\w+day,?\s+)?$/i;
/** The day an amendment's new terms hold from. Null: it says none, or more than one. */
function changesOn(f: FileText, price?: Price): string | null {
  const us = order(f) === "month";
  const days = new Set<string>();
  const near = price ? sentenceAt(f, price.at) : null;
  for (const d of datesIn(f.text)) {
    if (near && (d.at < near.at || d.at >= near.end)) continue;
    if (d.y === undefined || isOpen(f, d.at, d.end) || !CHANGES.test(f.text.slice(Math.max(0, d.at - 60), d.at)) || /\b(?:dated|agreement of|made (?:on|as of)|entered into)\b[^.;\n]{0,20}$/i.test(f.text.slice(Math.max(0, d.at - 60), d.at))) continue;
    const day = d.odd && !us ? null : dayOf(d);
    if (!day) return null;
    days.add(day.day);
  }
  return days.size === 1 ? [...days][0] : null;
}
/** "Current retainer: $5,000 per month", "increases from $8,000". */
const NOW = /\b(?:current(?:ly)?|existing|present|today'?s|old|previous|prior)\b[^.;\n$€£]{0,40}$/i;
/**
 * A new price that starts later is not what they pay now. The one until then is stated where the file has it, with the new one as a
 * step; where it hasn't, the member is asked what they pay until then. An amendment that says no day asks whether it holds.
 */
function changed(f: FileText, was: Pay, today: string): Pay {
  let pay = was;
  const top = f.blocks.slice(0, 5).map((b) => f.text.slice(b.at, b.end)).join("\n");
  // "Current retainer: $5,000", "New retainer: $6,000": two prices, and the file says which one is new.
  const two = [...new Map((was.ask && ["options", "check"].includes(was.ask.why) ? was.ask.offers : []).map((p) => [p.cents, p])).values()];
  const news = two.filter((p) => !NOW.test(f.text.slice(sentenceAt(f, p.at).at, p.at)));
  if (two.length === 2 && news.length === 1 && two.every((p) => p.per === "month" && p.cur === "USD" && !p.open && !p.odd) && (AMENDS.test(top) || /\b(?:new|revised|updated)\b/i.test(f.text.slice(sentenceAt(f, news[0].at).at, news[0].at)))) pay = { main: { cents: news[0].cents, kind: "retainer", p: news[0] }, steps: [], once: null, ask: null };
  const out = change(f, pay, today);
  // An amendment has an old price and a new one, not two to choose from.
  if (out === pay && was.ask?.why === "options" && AMENDS.test(top)) return { ...was, ask: { ...was.ask, why: "clash" } };
  // The price being replaced is offered beside the new one: it may still be what they pay.
  if (out === pay && was.ask?.why === "check" && AMENDS.test(top)) {
    const offers = was.ask.offers;
    const olds = pricesIn(f).filter((p) => p.role === "old" && !p.open && !p.odd && offers.some((x) => x.per === p.per && x.cur === p.cur && x.cents !== p.cents));
    return olds.length ? { ...was, ask: { ...was.ask, why: "clash", offers: [...offers, ...olds.slice(0, 1)] } } : was;
  }
  if (out === pay) return was;
  return out;
}
function change(f: FileText, pay: Pay, today: string): Pay {
  if (pay.main?.kind !== "retainer" || pay.main.every || pay.steps.length || pay.once) return pay;
  const main = pay.main.p;
  const amends = AMENDS.test(f.blocks.slice(0, 5).map((b) => f.text.slice(b.at, b.end)).join("\n"));
  const olds = pricesIn(f).filter((p) => p.cents !== main.cents && p.per === main.per && p.cur === main.cur && !p.about && !p.open && (p.role === "old" || NOW.test(f.text.slice(sentenceAt(f, p.at).at, p.at))));
  const old = new Set(olds.map((p) => p.cents)).size === 1 ? olds[0] : null;
  if (!amends && !old) return pay;
  const from = main.from && main.from.y !== undefined ? dayOf(main.from)?.day ?? null : changesOn(f, main) ?? changesOn(f);
  // "This SOW renews SOW-001, under which the fee was $6,500", from the new SOW's own first day: its price is the new one.
  if (!amends && from && daysIn(f, today).starts.some((d) => d.strong && d.day === from && !(main.from && d.at >= sentenceAt(f, main.at).at && d.at < sentenceAt(f, main.at).end))) return pay;
  if (!from) return amends ? { main: null, steps: [], once: null, ask: { why: "check", offers: old ? [main, old] : [main], kind: "retainer" } } : pay;
  if (from <= today) return { ...pay };
  const steps: Pay["steps"] = [{ from, cents: main.cents, p: main }];
  if (old) return { ...pay, main: { cents: old.cents, kind: "retainer", p: old }, steps };
  return amends ? { main: null, steps, once: null, ask: { why: "before", offers: [], kind: "retainer" } } : pay;
}

/** A price for later months that the file gives and nothing above has read: "Later: $2,700 a month from month 4". */
function laterIn(f: FileText, main: Price | null, elsewhere: (at: number) => boolean): Price | null {
  const list = pricesIn(f).filter((p) => p.per === "month" && ["fee", "extra", "loose"].includes(p.role) && !!p.months && p.months[0] > 1 && p.cur === "USD" && !p.open && !p.odd && !p.about && p.cents !== main?.cents && !elsewhere(p.at));
  const one = new Set(list.map((p) => `${p.cents} ${p.months![0]}`)).size === 1 ? list[0] : null;
  // The months before it are the main price's own.
  return one && (!main?.months?.[1] || main.months[1] < one.months![0]) ? one : null;
}
function payIn(f: FileText, claims: Claims | undefined, elsewhere: (at: number) => boolean, doubt = false, today = ""): Pay {
  const none: Pay = { main: null, steps: [], once: null, ask: null };
  // What another client paid is never said to be this one's pay.
  const inTable = byTheMonth(f);
  const all = pricesIn(f).map((p): Price => { if (!inTable(p)) return p; const { own: _own, times: _times, often: _often, ...rest } = p; return { ...rest, per: "month", role: "fee", strong: !p.odd }; }).filter(fits).map((p) => (p.strong && (doubt || elsewhere(p.at)) ? { ...p, strong: false } : p));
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
  // "Price: $20,000. Half is due on signing": a sum named as the price, which the second reader calls the whole of it.
  const strong = all.filter(ok).map((p) => (p.role === "loose" && p.alone && !p.per && theirs.some((x) => x.p === p && (x.c.per === "total" || x.c.per === "once")) ? { ...p, role: "total" as const } : p));
  const open = all.filter((p) => (p.open || p.odd) && ["fee", "total", "once", "loose"].includes(p.role));
  const by = (per: Per) => strong.filter((p) => p.role === "fee" && p.per === per);
  const cents = (list: Price[]) => [...new Map(list.map((p) => [p.cents, p])).values()];
  // "$4,250 every two weeks", "$950 per day": the price is said back and what it comes to in a month is asked. Never "a project".
  const tick = cents([...all.filter((p) => ticks(p) && !p.open), ...theirs.flatMap(({ c, p }) => (p && !p.per && !p.open && (c.per === "day" || c.per === "week") ? [p.often ? p : { ...p, per: c.per }] : []))].filter((p) => p.cur === "USD"));
  // "10 days at $1,600 a day, for a total of $16,000": the whole of it is what the days come to, and the file says it.
  // By the week it is not: that is pay that comes in all the time, and which of the two they mean is asked.
  const comesTo = strong.some((p) => (p.role === "total" || p.role === "once") && tick.some((t) => t.per === "day" && p.cents > t.cents && Number.isInteger(p.cents / t.cents)));
  const byMonth = all.filter((p) => p.per === "month" && p.role === "fee" && !p.open);
  if (tick.length && !comesTo && (byMonth.length ? !strong.some((p) => p.per && !ticks(p)) : !strong.some((p) => p.per)) && byMonth.every((p) => tick.some((t) => sameMoney(p, t)))) return ask("unit", [...tick, ...cents(byMonth), ...cents(strong.filter((p) => (p.role === "total" || p.role === "once") && !p.own && !tick.some((t) => t.cents === p.cents)))], "retainer");
  const split = strong.some((p) => p.per) ? null : rowsPaid(f);
  if (split && !elsewhere(split.at) && !strong.some((p) => (p.at < split.at || p.at >= split.end) && p.cents >= split.cents)) return ask("check", [split, ...strong.filter((p) => p.at < split.at || p.at >= split.end)], "project");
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
    // "$9,300 fixed" for a first phase is not three months at $3,100: it is, only where the file runs for three months.
    const runs = (t: Price) => t.role === "total" || lengthsIn(f).some((l) => monthsOf(l.span) === (t.cents - extra) / main.cents || monthsOf(l.span) === t.cents / main.cents);
    return [...totals, ...onceAll.filter((p) => !p.own)].filter((t) => t.cents !== main.cents && !(comes(t) && runs(t)) && !GUESS.test(sentence(f, t.at)));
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
    let rows: Pay["rows"];
    if (monthly.length > 1) {
      const rising = risingRows(f, by("month"), today);
      const plan = rising ?? scheduleOf(f, monthly) ?? stretches(f, monthly, today);
      if (!plan) return ask("options", monthly, "retainer");
      rows = "rows" in plan ? (plan.rows as Pay["rows"]) : undefined;
      main = plan.main;
      steps = plan.steps;
    }
    // A price by the hour, the day or the year beside it is the same money said another way, or another offer.
    const other = [...hourly, ...often, ...quarterly, ...yearly].filter((p) => !monthly.some((m) => sameMoney(m, p)));
    if (!steps.length) other.push(...unlike(main));
    if (other.length) return ask("options", [main, ...other], "retainer");
    // "No fee is due in December and January": every month at that price would be too much.
    if (UNPAID.test(f.text) && BILLED_FOR.test(f.text)) return ask("check", [main], "retainer");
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
    if (!steps.length && !one.length && main.months && (main.months[0] !== 1 || (only !== null && !ends && !laterIn(f, main, elsewhere)))) return ask("check", [...before, main], "retainer");
    if (lessAt(f, main)) return ask("check", [main], "retainer");
    // "$10,000 (January and February), $12,000 (from March)": a sum of the same size right beside it, and nothing says what it is.
    // One that is said to be by the month counts wherever it stands: "so this SOW is for $3,000 a month".
    const here = blockAt(f, main.at);
    const unsaid = steps.length ? [] : all.filter((p) => !strong.includes(p) && p.cents !== main.cents && p.cur === main.cur && (p.role === "loose" || p.role === "fee") && (!p.per || p.per === "month") && p.cents >= main.cents * 0.4 && p.cents <= main.cents * 2.5 && (p.per ? !p.about && !elsewhere(p.at) : !!here && p.at >= here.at && p.at < here.end && p.cents * 2 !== main.cents) && !LISTED.test(sentence(f, p.at)) && !/\bpro-?rat/i.test(sentence(f, p.at)));
    if (unsaid.length) return ask("options", [main, ...unsaid.map((p) => ({ ...p, per: "month" as const }))], "retainer");
    return { main: { cents: main.cents, kind: "retainer", p: main }, steps, once: one[0] ? { cents: one[0].cents, months: first > 1 ? covers : 0, p: one[0] } : null, ask: null, ...(rows ? { rows } : {}) };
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
/** "Two days a week", "8 days per month", "Days per week | 3": how many days are worked, where the file says it as what to expect and not as the most. */
function daysWorked(f: FileText): { n: number; per: "week" | "month"; at: number; end: number }[] {
  const out: { n: number; per: "week" | "month"; at: number; end: number }[] = [];
  const put = (words: string, per: string, at: number, end: number) => {
    const n = /^\d/.test(words) ? Number(words) : wordsToNumber(words) ?? 0;
    const unit = /week/i.test(per) ? ("week" as const) : ("month" as const);
    if (n > 0 && n <= (unit === "week" ? 5 : 23) && !blockAt(f, at)?.order && !isOpen(f, at, end) && !out.some((x) => x.n === n && x.per === unit)) out.push({ n, per: unit, at, end });
  };
  const NUM = `(?:\\d{1,2}(?:\\.5)?|${NUMBER_WORDS})`;
  for (const m of f.text.matchAll(new RegExp(`(?<![\\d.,$-])(${NUM})(?:\\s*\\(\\d{1,2}\\))?(?:\\s*(?:-|to|or)\\s*(${NUM}))?\\s+(?:full |working |billable )?days?\\s*(?:/|per|an?|each|every|in (?:an?|each|any))\\s*(?:calendar )?(week|month)\\b`, "gi"))) {
    if (/\b(?:up to|maximum(?: of)?|not (?:to )?exceed(?:ing)?|no more than|at most|exceeds?|more than|over|beyond)\s*(?:an?\s+)?$/i.test(f.text.slice(Math.max(0, m.index - 24), m.index)) || /\b(?:remote|office|site|person)\b/i.test(f.text.slice(m.index + m[0].length, m.index + m[0].length + 14))) continue;
    put(m[1], m[3], m.index, m.index + m[0].length);
    if (m[2]) put(m[2], m[3], m.index, m.index + m[0].length);
  }
  // "Usual month: 8 days".
  for (const m of f.text.matchAll(/\b(?:usual|typical|normal|average|standard|expected)\s+(week|month)\s*(?:is|of|:|\|)?\s*(\d{1,2})\s+(?:working )?days\b/gi)) put(m[2], m[1], m.index, m.index + m[0].length);
  for (const m of f.text.matchAll(/(?<=^|\n)[^\n:|$]{0,24}\bdays(?:\s*(?:per|a|each|\/)\s*(week|month))?\s*[:|]\s*(\d{1,2})(?:\s*(?:-|to)\s*(\d{1,2}))?(?:\s*(?:per|a|each|\/)\s*(week|month))?\s*(?=\n|$|[.;])/gi)) {
    const per = m[1] ?? m[4];
    if (!per || /\b(?:max|most|up to|notice|vacation|holiday|net|payment)\b/i.test(m[0])) continue;
    put(m[2], per, m.index, m.index + m[0].length);
    if (m[3]) put(m[3], per, m.index, m.index + m[0].length);
  }
  return out;
}
/** What a price by the day, the week or every two weeks comes to in a usual month: a button, worked out from the file's own numbers. */
function aMonth(f: FileText, p: Price): number[] {
  if (p.often) return [Math.round((p.cents * p.often) / 12)];
  if (p.per === "week") return [Math.round((p.cents * 52) / 12)];
  if (p.per !== "day") return [];
  return daysWorked(f).slice(0, 2).map((d) => (d.per === "month" ? Math.round(p.cents * d.n) : Math.round((p.cents * d.n * 52) / 12)));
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
function scheduleOf(f: FileText, prices: Price[]): { main: Price; steps: Pay["steps"] } | null {
  // "$6,000 per month through March 31, 2027, and $6,900 per month from April 1, 2027": the second starts the day after the first ends.
  const list = prices.map((p) => {
    if (p.from || p.months || prices.length !== 2 || PICK.test(sentence(f, p.at))) return p;
    const before = prices.find((x) => x !== p && x.at < p.at);
    if (!before || sentenceAt(f, before.at).at !== sentenceAt(f, p.at).at) return p;
    const rest = f.text.slice(p.end, sentenceAt(f, p.at).end);
    const d = datesIn(rest)[0];
    const last = datesIn(f.text.slice(before.end, p.at))[0];
    if (!d || d.odd || d.y === undefined || !last || last.odd || last.y === undefined) return p;
    if (!/^\W*(?:(?:a|per|each|every)\s+month|monthly|\/\s?mo(?:nth)?)?\W*(?:from|starting|beginning|as of|effective)\s+(?:on\s+)?$/i.test(rest.slice(0, d.at)) || !/\b(?:through|until|till|to)\s+$/i.test(f.text.slice(before.end, before.end + last.at))) return p;
    const [a, b] = [dayOf(last)?.day, dayOf(d)?.day];
    return a && b && a < b && apart(b, a) <= 1 ? { ...p, from: d } : p;
  });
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

/** "$10,000 per month for Phase 1 (February 1 to April 30, 2027) and $7,500 per month for Phase 2 (May 1, 2027 to January 31, 2028)": each price has its own first and last day, and one starts the day after the other ends. */
function stretches(f: FileText, prices: Price[], today: string): { main: Price; steps: Pay["steps"]; rows: { at: number; end: number }[] } | null {
  const days = daysIn(f, today);
  const list = [...prices].sort((a, b) => a.at - b.at);
  // The days stand after each price, or before each.
  const read = (after: boolean) => list.map((p, i) => {
    const b = blockAt(f, p.at);
    if (!b || b.order) return null;
    const s = sentenceAt(f, p.at);
    const [at, end] = b.cells ? [b.at, b.end] : after ? [p.at, Math.min(list[i + 1]?.at ?? s.end, s.end)] : [i && list[i - 1].at >= s.at ? list[i - 1].end : s.at, p.end];
    if (PICK.test(f.text.slice(at, end))) return null;
    const inside = (all: FoundDay[]) => all.filter((d) => d.at >= at && d.at < end && !d.open && !d.unsure && !d.or);
    const [starts, ends] = [inside(days.starts), inside(days.ends)];
    return starts.length === 1 && ends.length === 1 && starts[0].day < ends[0].day ? { p, at, end, from: starts[0].day, to: ends[0].day } : null;
  });
  type Row = NonNullable<ReturnType<typeof read>[number]>;
  const known = [read(true), read(false)].find((l) => l.every(Boolean)) as Row[] | undefined;
  if (!known || known.length < 2 || known.some((r, i) => i > 0 && Math.abs(apart(r.from, known[i - 1].to)) !== 1)) return null;
  return { main: known[0].p, steps: known.slice(1).map((r) => ({ from: r.from, cents: r.p.cents, p: r.p })), rows: known.map(({ at, end }) => ({ at, end })) };
}

/** "The first six months are fixed", "after the initial term": something may keep them until then. */
const HOLDS = /\b(?:initial|first|minimum)\s+(?:[\w-]+\s+)?(?:term|period|commitment|months?|quarter|year|days|weeks)\b|\b(?:fixed|firm|committed|minimum|locked)\b[^.;\n]{0,30}\b(?:term|months?|weeks|period)\b|\bafter\s+(?:the\s+)?(?:first|initial)\b/i;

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
  const [once, twice] = [said(a.draft), said(b.draft)];
  const rows = new Set([...once.keys(), ...twice.keys()].filter((k) => once.get(k) !== twice.get(k)));
  // "Harborline Data" and "Harborline Data Studio": the longer one, where the file has it twice.
  const [n, m] = [a.draft.name, b.draft.name];
  const long = n && m && n !== m ? [n, m].sort((x, y) => y.length - x.length) : null;
  const flat = x.f.text.replace(/\s+/g, " ").toLowerCase();
  const one = long && long[0].toLowerCase().startsWith(`${long[1].toLowerCase()} `) && flat.split(long[0].toLowerCase()).length > 2 ? long[0] : null;
  if (one && !rows.size) return n === one ? a : b;
  const names = one || a.draft.name === b.draft.name ? [] : [b.draft.name, a.draft.name].filter((n): n is string => !!n);
  return rows.size || names.length ? buildOne({ ...x, f: x.f.other! }, { rows, names, ...(one ? { name: one } : {}) }) : a;
}
function buildOne(x: BuildIn, doubt?: Doubt): Built {
  const { f, today } = x;
  const unsure = (k: string) => !!doubt?.rows.has(k);
  const C = x.claims;
  // A ledger, a price list, a year of invoices in one file: nobody's agreement.
  if (amountsIn(f.text).length > SUMS_MOST) return { ok: false, code: "none" };
  const head = f.text.slice(0, 1500);
  if (!x.client && INVOICE.test(head) && !AN_SOW.test(f.text) && ((f.text.match(/\binvoice\b/gi)?.length ?? 0) > 1 || /\b(?:amount|balance|total) due\b/i.test(f.text))) return { ok: false, code: "invoice" };
  const read = clientIn(f, x.own);
  const found = doubt?.name && read.sure ? { ...read, sure: { ...read.sure, name: doubt.name } } : read;
  // "Kestrel Bio Holdings, Inc." beside "Kestrel Bio, LLC": which of them it is, is asked.
  const family = !x.client && found.sure ? familyOf(f, found.sure.name).filter((n) => found.sure!.name.toLowerCase() !== n.toLowerCase()) : [];
  const signs = (n: string) => f.lines.some((l, i) => l.at >= f.text.length * 0.4 && f.lines[i + 1] && /^(?:by|signature|signed|name|\/s\/|its|authori[sz]ed)\b|^\/s\//i.test(f.text.slice(f.lines[i + 1].at, f.lines[i + 1].at + 24)) && nearName(saidName(f.text.slice(l.at, f.lines[i + 1].at).trim()), n) && saidName(f.text.slice(l.at, f.lines[i + 1].at).trim()).toLowerCase() === n.toLowerCase());
  const split = family.length > 0 && !signs(found.sure!.name);
  const who = split ? { sure: null, maybe: [found.sure!, ...family.map((n) => ({ name: n, at: f.text.indexOf(n), end: f.text.indexOf(n) + n.length })).filter((n) => n.at >= 0), ...found.maybe] } : doubt?.names.length ? { sure: null, maybe: [...doubt.names.map((n) => ({ name: n, at: Math.max(0, f.text.replace(/\n/g, " ").indexOf(n)), end: Math.max(0, f.text.replace(/\n/g, " ").indexOf(n)) + n.length })), ...found.maybe] } : found;
  // A line about another company ("Pinecrest Labs. A six month retainer") says nothing about this one.
  const elsewhere = (at: number): boolean => ofOthers(f, at, x.own, x.client ?? who.sure?.name ?? null);
  const pay = changed(f, payIn(f, C, elsewhere, ["amount", "steps", "also"].some(unsure), today), today);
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
  const known = [...(who.sure ? [who.sure] : []), ...who.maybe].filter((n, i, list) => !/^(?:inc|llc|llp|ltd|corp|co|plc|limited)\.?$/i.test(n.name) && !nobody(n.name) && list.findIndex((x) => x.name === n.name) === i);
  const same = nearName;
  if (x.client) name = x.client;
  else if (C?.client === "not there") name = null;
  else if (C?.client) {
    const v = saidName(C.client.v);
    const own = [...x.own.people, ...x.own.firms].some((o) => same(o, v));
    if (own) name = who.sure?.name ?? null;
    else if (who.sure) name = same(who.sure.name, v) ? (who.sure.name.length >= v.length ? who.sure.name : v) : null;
    // Companies of one family are told apart by their whole names, never by the one they share.
    else if (split) name = signs(v) && !C.client.open ? v : null;
    else if (known.some((k) => same(k.name, v)) && !C.client.open && (known.filter((k) => !isPerson(k.name)).length < 2 || C.client.plain)) name = v;
    // Only people are named by the rules, and the second reader points at the company in a line that agrees or signs.
    else if (C.client.plain && !C.client.open && !isPerson(v) && known.every((k) => isPerson(k.name)) && !familyOf(f, v).length) name = v;
    if (!name && !own && !nobody(v) && !known.some((k) => same(k.name, v))) known.push({ name: v, at: C.client.at, end: C.client.end });
    if (name) name = written(f.text, name);
  }
  if (name && !x.client) {
    // The company that signs is another than the one named as the client, or a holding company is named and the file has the one it
    // is for: which of them it is, is asked, with both.
    const signing = signersIn(f, x.own);
    const others = signing.length ? (signing.some((n) => oneAndSame(n.name, name!)) ? [] : signing) : HOLDING.test(name) ? companiesIn(f, x.own).filter((n) => !same(n.name, name!)) : [];
    if (others.length) {
      const was = name;
      const at = f.text.indexOf(was);
      const list = [{ name: was, at: Math.max(0, at), end: Math.max(0, at) + was.length }, ...others.map((n) => ({ ...n, name: written(f.text, n.name) })), ...known];
      known.splice(0, known.length, ...list.filter((n, i) => list.findIndex((y) => oneAndSame(y.name, n.name)) === i));
      name = null;
    }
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
  const shares = sharesIn(f);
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
    if (pay.steps.length) {
      term.steps = pay.steps.map((s) => ({ from: s.from!, cents: s.cents }));
      seen("steps", pay.steps[0].p);
    }
    const lens = uniq(lengthsIn(f).filter((l) => l.strong && !l.paid && !elsewhere(l.at)).map((l) => ({ v: l.span, key: lengthKey(l.span), at: l.at, end: l.end, strong: true })));
    const months = lens.length === 1 ? monthsOf(lens[0].v) : null;
    const set = (p: Price): SowChoice["set"] =>
      p.per === "hour" ? { kind: "hourly", cents: p.cents } : p.per === "quarter" ? { kind: "retainer", every: 3, cents: p.cents } : p.per === "year" ? { kind: "retainer", every: 12, cents: p.cents } : p.per ? { kind: "retainer", cents: p.cents } : { kind: "project", cents: p.cents };
    if (a.why === "before") {
      term.kind = "retainer";
      asks.push({ k: "amount", q: Q.before(N, longDayOf(pay.steps[0].from!)), tab: TAB.none, choices: [], type: "money", field: FIELD.month });
    } else if (a.why === "currency") {
      if (a.kind) term.kind = a.kind;
      asks.push({ k: "amount", q: Q.inDollars(N, said(a.offers[0])), tab: TAB.currency, choices: [], type: "money", field: FIELD.dollars });
    } else if (a.why === "unit") {
      const p = a.offers[0];
      const parts = p.per === "year" ? 12 : p.per === "quarter" ? 3 : p.per === null ? months : null;
      const each = parts && p.cents % parts === 0 ? p.cents / parts : null;
      term.kind = "retainer";
      const often = ticks(p);
      // Two rates by the day or the week: neither is said to be theirs.
      const one = a.offers.filter(ticks).length === 1;
      const comes = often ? [...new Set(aMonth(f, p))] : [];
      const buttons = often ? [...(one ? comes.map((c) => choice(payWords(c, "month"), { kind: "retainer", cents: c }, p)) : []), ...a.offers.filter((o) => !ticks(o) && (!o.per || o.per === "month") && !comes.includes(o.cents)).map((o) => choice(o.per ? said(o) : `${said(o)} once`, set(o), o))] : a.offers.flatMap((o) => [...(each ? [choice(payWords(each, "month"), { kind: "retainer", cents: each }, o)] : []), choice(o.per ? said(o) : `${said(o)} once`, set(o), o)]);
      asks.push({ k: "amount", q: often ? (one ? Q.perMonth(N, p.often ? oftenWords(p.cents, p.often, p.cur) : said(p)) : Q.monthly(N)) : Q.kind(N), tab: TAB.check, choices: buttons.slice(0, CHOICES_MOST), type: "money", field: buttons.length ? FIELD.other : FIELD.month });
    } else if (a.offers.length) {
      if (a.kind) term.kind = a.kind;
      const label = (p: Price) => (p.per ? said(p) : `${said(p)} once`);
      // A price by the week or the day is no month's pay: it is never a button.
      const taps = a.offers.filter((p) => !ticks(p));
      const which = a.why === "options" || (a.why === "check" && taps.length > 1);
      asks.push({ k: "amount", q: which ? Q.which(N) : a.kind === "hourly" ? Q.hourly(N) : a.kind === "project" ? Q.project(N) : a.why === "check" && !taps[0]?.per ? Q.kind(N) : Q.monthly(N), tab: a.why === "options" ? TAB.prices : a.why === "check" ? TAB.check : tab(a.why, TAB.prices), choices: a.why === "check" && taps.length === 1 && !taps[0].per && taps[0].role !== "once" && taps[0].role !== "total" ? [choice(payWords(taps[0].cents, "month", taps[0].cur), { kind: "retainer", cents: taps[0].cents }, taps[0]), choice(label(taps[0]), set(taps[0]), taps[0])] : taps.map((p) => choice(label(p), set(p), p)), type: "money", field: taps.length ? FIELD.other : a.kind === "hourly" ? FIELD.hour : a.kind === "project" ? FIELD.project : FIELD.month });
    } else {
      // "No price" only where there is none: a sum that nothing says is the pay is still a sum.
      const noPrice = sums || pricesIn(f).some((p) => p.per === "month") ? TAB.check : TAB.noPrice;
      asks.push({ k: "kind", q: Q.kind(N), tab: noPrice, choices: [choice("By the month", { kind: "retainer" }), choice("By the hour", { kind: "hourly" }), choice("For a project", { kind: "project" }), ...(shares.length ? [choice(TAP.onlyShare, { kind: "retainer", cents: 0 }, { at: shares[0].at, end: shares[0].at + 1 })] : [])] });
      asks.push({ k: "amount", q: Q.monthly(N), tab: noPrice, choices: [], type: "money", field: FIELD.month, when: { k: "kind", ...(shares.length ? { not: [3] } : {}) } });
    }
  }
  if (shares.length) {
    const s = shares[0];
    // Never counted: the file's own words, on a line of their own.
    term.share = shareWords(s.words);
    seen("share", { at: s.at, end: Math.min(s.end, s.at + 1) });
  }
  const bonus = shares.length ? null : bonusIn(f);
  if (bonus && !elsewhere(bonus.at)) asks.push({ k: "share", q: Q.onTop, tab: TAB.check, choices: [choice(CHOICE.yes, { share: shareWords(cap(bonus.words)) }, bonus), choice(CHOICE.no, {})] });

  /* hours */
  type Hrs = Pick<HoursSaid, "n" | "per" | "most">;
  const hrsKey = (h: Hrs) => `${h.n} ${h.per}`;
  // "Up to 60 hours a month" beside "about 40": the usual ones are what they pay for.
  const all0 = hoursSaid(f);
  const usual = all0.some((h) => h.strong && !h.most) ? all0.filter((h) => !h.most) : all0;
  const hours = settle(usual.map((h): Cand<Hrs> => ({ v: { n: h.n, per: h.per, most: h.most }, key: hrsKey(h), at: h.at, end: h.end, strong: h.strong && !unsure("hours"), ...(h.open ? { open: true as const } : {}) })), C?.hours, hrsKey);
  const hoursSet = (h: Hrs): SowChoice["set"] => ({ hours: h.n, ...(h.per !== "month" ? { hoursPer: h.per } : {}), ...(h.most ? { hoursAre: "most" as const } : {}) });
  const hoursAsk = (more: Partial<SowAsk> = {}): SowAsk => ({ k: "hours", q: Q.hours(N), tab: tab(hours.why), choices: [...hours.offers.slice(0, 2).map((h) => choice(h.v.per === "month" && !h.v.most ? `${h.v.n} hours` : cap(hoursOf(hoursSet(h.v))), hoursSet(h.v), h)), choice(CHOICE.notSure, { unsure: ["hours"] })], type: "hours", field: FIELD.hours, ...more });
  if (kind === "hourly") {
    if (hours.sure) Object.assign(term, hoursSet(hours.sure.v)), seen("hours", hours.sure);
    else asks.push(hoursAsk());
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
  // In a table of what each stretch of months costs, only the first row's first day and the last row's last day are the work's.
  const table = pay.rows ?? [];
  const inside = (d: FoundDay, rows: { at: number; end: number }[]) => rows.some((r) => d.at >= r.at && d.at < r.end);
  const stepped = new Set(pay.steps.map((s) => s.from));
  const all = daysIn(f, today);
  const daysRead = { ...all, starts: all.starts.filter((d) => !inside(d, table.slice(1)) && !((d.priced || pay.main?.p.role === "old" || AMENDS.test(head.slice(0, 400))) && stepped.has(d.day))), ends: all.ends.filter((d) => !inside(d, table.slice(0, -1))) };
  // The table's rows follow each other without a gap: its first day is the work's first, and its last day the last, when no other day speaks for them.
  if (table.length > 1) {
    const [head0, tail] = [daysRead.starts.filter((d) => inside(d, table.slice(0, 1))), daysRead.ends.filter((d) => inside(d, table.slice(-1)))];
    const whole = (d: FoundDay) => !d.month && !d.open && !d.unsure && !d.or;
    if (head0.length === 1 && whole(head0[0]) && daysRead.starts.length === 1) daysRead.starts = [{ ...head0[0], strong: true }];
    if (tail.length === 1 && whole(tail[0]) && daysRead.ends.length === 1) daysRead.ends = [{ ...tail[0], strong: true }];
  }
  const two = ["start", "until", "also"].some(unsure) ? null : apartRows(f, pay, daysRead, C);
  const only = (d: FoundDay): Settled<string> => ({ sure: { v: d.day, key: d.day, at: d.at, end: d.end, strong: true }, why: "none", offers: [] });
  // "$6,000 in January and $4,000 a month from February": something is paid before that day.
  const apiece = pricesIn(f).filter((p) => fits(p) && p.role !== "total" && !p.months && !theirs.some((t) => t.cents === p.cents || sameMoney(t, p)));
  const unpaid = (d: FoundDay): FoundDay => ((d.paid && !paidFor(d.at)) || (d.priced && apiece.length > 0) || (d.strong && elsewhere(d.at)) ? { ...d, strong: false } : d);
  const days = { ...daysRead, starts: daysRead.starts.map(unpaid).map((d) => (unsure("start") ? { ...d, strong: false } : d)), ends: daysRead.ends.map((d) => ((d.paid && pay.steps.length && !inside(d, table)) || unsure("until") ? { ...d, strong: false } : unpaid(d))) };
  const dayCand = (d: FoundDay): Cand<string> => ({ v: d.day, key: d.day, at: d.at, end: d.end, strong: d.strong && !d.month, ...(d.open ? { open: true as const } : {}) });
  const begins = days.starts.filter((s) => !s.effective);
  const effective = days.starts.filter((s) => s.effective);
  const lastDays = [...new Set(days.ends.filter((d) => d.strong && !d.month).map((d) => d.day))];
  // "Work ends April 14. Optional support from April 15": a day after the last day of work is not its first.
  const early0 = (begins.length ? begins : effective).filter((d) => lastDays.length !== 1 || d.day <= lastDays[0]);
  const firsts = early0.length ? early0 : begins.length ? begins : effective;
  // A month alone ("October 2026") is its first day, unless a day of that month is named as the first.
  const monthOnly = firsts.filter((d) => d.month && d.strong);
  const cands = firsts.map(dayCand).map((c, i) => (firsts[i].month && firsts[i].strong && !firsts.some((d) => !d.month && d.day.slice(0, 7) === firsts[i].day.slice(0, 7)) ? { ...c, strong: true } : c)).filter((c, i) => !firsts[i].month || c.strong);
  for (const d of firsts) if (d.or) cands.push({ v: d.or, key: d.or, at: d.at, end: d.end, strong: false });
  let start = two ? only(two.once.start) : settle(cands, C?.start, dayKey);
  // A trial, or a stretch of dates nothing explains, before the day the file calls the first: which of them it is, is asked.
  const sooner = !start.sure || two ? [] : [...daysRead.before, ...days.starts.filter((d) => !d.strong)].filter((d) => !d.open && !d.month && d.day < start.sure!.v && apart(start.sure!.v, d.day) > 3 && apart(start.sure!.v, d.day) < 200 && (!daysRead.dated || d.day > daysRead.dated));
  if (sooner.length) start = { sure: null, why: "two", offers: uniq([start.sure!, ...sooner.map(dayCand)]) };
  // The first weeks cost nothing: when the pay starts is not the day the work does, so both are offered.
  if (start.sure && pay.main && UNPAID.test(f.text) && !BILLED_FOR.test(f.text)) {
    // "From March 1, 2027 the fee is $5,200 a month".
    const from = datesIn(f.text).flatMap((d) => (d.y !== undefined && !d.odd && /\b(?:from|starting|beginning)\s*$/i.test(f.text.slice(Math.max(0, d.at - 12), d.at)) && /^[\s,]*(?:(?:the|my|your|our)\s+)?(?:monthly\s+)?(?:fee|price|rate|retainer|you\b|client\b|i charge)/i.test(f.text.slice(d.end, d.end + 40)) ? [{ v: dayOf(d)?.day ?? "", at: d.at, end: d.end }] : []));
    start = { sure: null, why: "two", offers: uniq([...from.filter((d) => d.v > start.sure!.v).map((d) => ({ ...d, key: d.v, strong: false })), ...days.starts.filter((d) => d.day > start.sure!.v && !d.open).map(dayCand), start.sure]) };
  }
  // The day an amendment names is when the change holds. Whether the work began that day is asked.
  if (start.sure && !two && AMENDS.test(f.blocks.slice(0, 5).map((b) => f.text.slice(b.at, b.end)).join("\n"))) start = { sure: null, why: "none", offers: start.offers };
  if (start.sure) {
    seen("start", start.sure);
  } else {
    asks.push({ k: "start", q: Q.start(N), tab: tab(start.why, TAB.dates), choices: start.offers.slice(0, CHOICES_MOST).map((d) => choice(longDayOf(d.v), { start: d.v }, d)), type: "date", field: FIELD.date });
  }
  const first = start.sure?.v ?? null;

  /* until when */
  // "A 20-day sprint", with another price from month 2 on: the sprint is only the first part, so its length is offered and asked.
  const goesOn = laterIn(f, pay.main?.p ?? null, elsewhere)?.months?.[0] ?? 0;
  const firstPart = (l: { span: Length; end: number }): boolean => goesOn > 1 && /^\W{0,3}sprint\b/i.test(f.text.slice(l.end, l.end + 12)) && (monthsOf(l.span) ?? daysOf(l.span) / 30) <= goesOn - 1 + 0.1;
  const lens = lengthsIn(f).map((l): Cand<Length> => ({ v: l.span, key: lengthKey(l.span), at: l.at, end: l.end, strong: !unsure("until") && !firstPart(l) && ((l.strong && (!l.paid || paidFor(l.at)) && !elsewhere(l.at)) || comesTo(l.at, monthsOf(l.span))), ...(l.open ? { open: true as const } : {}) }));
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

  const later = pay.steps.length || kind === "project" || asks.some((a) => a.k === "steps") ? null : laterIn(f, pay.main?.p ?? null, elsewhere);
  // One sum offered, and that sum again later on, is no change.
  const only1 = asks.find((a) => a.k === "amount")?.choices.map((c) => c.set.cents);
  if (later && !(only1?.length && only1.every((c) => c === later.cents))) {
    const month = later.months![0];
    const amount = asks.find((a) => a.k === "amount");
    // Never after a price that is that one already, or one that is paid once.
    const not = amount?.choices.flatMap((c, i) => (c.set.kind === "project" || c.set.kind === "hourly" || c.set.cents === later.cents ? [i] : [])) ?? [];
    asks.push({ k: "steps", q: Q.change(N), tab: TAB.check, choices: [choice(`${payWords(later.cents, null)} from ${first ? monthYear(sameDay(first, month - 1)) : `month ${month}`}`, first ? { steps: [{ from: sameDay(first, month - 1), cents: later.cents }] } : { later: { month, cents: later.cents } }, later), choice(CHOICE.same, {})], ...(amount ? { when: { k: "amount", not } } : {}) });
  }

  /* what happens after, whether they can leave before, and the notice */
  const fixed = locked === "date" || locked === "length";
  const over = fixed && until !== null && until < today;
  const whenLocked = locked === "ask" ? { when: { k: "until", not: [0] } } : {};
  const rows: { k: string; label: string; value: string }[] = [];
  if (kind !== "project" && locked !== "monthly") {
    // "This Agreement will expire on January 3, 2028", and nothing about a time after it.
    const closes = !afters.length && fixed && until ? endsOn(f, until) : null;
    const after = settle([...afters, ...(closes && !elsewhere(closes.at) ? [{ ...closes, then: "ends" as const }] : [])].map((a): Cand<After> => ({ v: a.then, key: a.then, at: a.at, end: a.end, strong: a.strong && !unsure("then") && !(a.then === "ends" && later), ...(a.open ? { open: true as const } : {}) })), C?.after, String);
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
      // "The Client may opt out once, by April 18": the only day they can, unless the file has another way out as well.
      const outDays = first ? optOutsIn(f, { first, until, today }).filter((o) => !elsewhere(o.at)) : [];
      const outDay = settle(outDays.map((o): Cand<string> => ({ v: o.day, key: o.day, at: o.at, end: o.end, strong: o.strong && !leaving })), C?.optOut, dayKey);
      // Nobody leaves before it is over, and no way out says otherwise: a no, with the page it is on.
      if (outDay.sure && !free && (!way || way.later || phase)) (term.optOut = outDay.sure.v), seen("early", outDay.sure);
      else if (no && (!outs.length || way?.later) && !outDay.offers.length) seen("early", no);
      else if (whole) seen("early", way!);
      else if (!no && way && (way.after || way.anytime) && !way.later && !whole) early(way.days, way);
      // "Either party may terminate this Agreement upon 30 days' notice", in a sentence of its own: the first months too.
      else if (!no && way && way.plain && !way.later && !whole && !leaving && out.sure) early(way.days, way);
      else if (!no && way && !way.later && !whole && !phase && !renews && !/\b(?:initial|first|minimum) (?:term|period|commitment)\b/i.test(f.text)) early(way.days, way);
      // "May leave at any time and needs no reason", and further on how many days before: the two are one way out.
      else if (!no && way && !way.later && !whole && !leaving && out.sure && free && !HOLDS.test(f.text)) early(way.days, way);
      // A plain notice, nothing that puts it off, and the second reader points at the sentence that lets them go.
      else if (!no && way && !way.later && !whole && !leaving && out.sure && C?.early && C.early !== "not there" && C.early.plain && C.early.v && !HOLDS.test(f.text)) early(way.days, way);
      else if (!no && !outs.length && free?.strong) early(0, free);
      else if (!over) {
        const offers = out.offers.length ? out.offers.slice(0, 2).map((o) => o.v) : [30, 60];
        asks.push({ k: "early", q: Q.early(N, until, today), tab: no ? TAB.two : outs.length || free ? TAB.check : TAB.none, choices: [choice(CHOICE.no, {}, no ?? undefined), ...offers.map((n) => choice(CHOICE.yesNotice(n), { early: n, ...(end.sure ? {} : { notice: n }) }, outs.find((o) => o.days === n))).slice(0, outDay.offers.length ? 1 : 2), ...outDay.offers.slice(0, 1).map((o) => choice(CHOICE.byDay(shortDay(o.v)), { optOut: o.v }, o)), choice(CHOICE.notSure, { early: 0, unsure: ["early"] })], ...whenLocked });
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

  /* a first payment of its own, hours they may cut, and when a project is paid */
  if (kind === "retainer" && pay.main && !pay.steps.some((s) => s.month === 2)) {
    const own = firstPayIn(f, { main: pay.main.p, first });
    if (own && !elsewhere(own.at) && own.cents !== pay.once?.cents) {
      const part = !!first && first.slice(8) !== "01";
      const whole = part ? sameDay(`${first!.slice(0, 7)}-01`, 1) : null;
      if (own.strong && !unsure("first")) (term.first = { cents: own.cents!, full: own.full! }), seen("first", own);
      else if (own.cents !== null || part) {
        // What a part of a month comes to by its days: worked out here, so it is a button and never a line.
        const days = whole ? apart(whole, first!) : 0;
        const share = own.cents ?? Math.round((pay.main.cents * days) / apart(whole!, `${first!.slice(0, 7)}-01`) / 100) * 100;
        const full = own.full ?? whole;
        const buttons = [...(full ? [{ cents: share, full }] : []), ...(own.cents !== null ? [{ cents: own.cents }] : [])];
        asks.push({ k: "first", q: Q.first, tab: TAB.check, choices: [...buttons.map((b) => choice(firstWords(b, today), { first: b }, own)), choice(TAP.first[0].t, {})] });
      }
    }
  }
  if (C?.first && C.first !== "not there" && !term.first && kind === "retainer" && !asks.some((a) => a.k === "first")) {
    if (C.first.plain) (term.first = C.first.v), seen("first", C.first);
    else asks.push({ k: "first", q: Q.first, tab: TAB.check, choices: [choice(firstWords(C.first.v, today), { first: C.first.v }, C.first), choice(TAP.first[0].t, {})] });
  }
  if (kind !== "project") {
    const less = cutsIn(f).filter((c) => !elsewhere(c.at));
    const cut = settle(less.filter((c) => c.days !== null).map((c): Cand<number> => ({ v: c.days!, key: String(c.days), at: c.at, end: c.end, strong: c.strong && !unsure("cut") })), C?.cut, String);
    if (cut.sure) (term.cut = cut.sure.v), seen("cut", cut.sure);
    else if (less.length || cut.offers.length) asks.push({ k: "cut", q: Q.cut, tab: TAB.check, choices: [choice(CHOICE.no, {}), ...(cut.offers.length ? cut.offers.slice(0, 2).map((o) => choice(CHOICE.yesNotice(o.v), { cut: o.v }, o)) : [choice(CHOICE.yesNotice(0), { cut: 0 }, less[0]), choice(CHOICE.yesNotice(30), { cut: 30 })])] });
  }
  if (C?.note && C.note !== "not there") (term.note = C.note.v), seen("note", C.note);
  {
    const price = pay.main?.kind === "project" ? pay.main.cents : pay.ask?.offers.find((p) => !p.per)?.cents ?? 0;
    const maybe = kind === "project" || (!pay.main && (pay.ask?.offers.some((p) => !p.per && !ticks(p)) || asks.some((a) => a.k === "kind")));
    const own = maybe && price ? paidWhen(f, price, first, until) : null;
    const theirs = C?.payments;
    // The day it is paid makes no difference to a project that begins and ends in one month.
    const short = !!first && !!until && first.slice(0, 7) === until.slice(0, 7);
    const agree = !theirs || !own || theirs.how === own.how || own.how === "parts";
    if (maybe && !(short && !own?.days && !theirs?.days)) {
      const got = kind === "project" && pay.main && agree && !unsure("payments") ? (own?.strong && own.how !== "split" ? own : !own && theirs?.plain ? { ...theirs, parts: undefined } : null) : null;
      if (got) {
        if (got.how === "days") term.payments = got.days!;
        else if (got.how === "start" || got.how === "half") term.payments = got.how;
        else if (got.parts) rel.pay = got.parts;
        seen("payments", got);
      } else {
        const how = own && own.how !== "split" ? own : theirs ?? null;
        const placed0 = own?.parts && first && until ? own.parts.map((p) => ({ on: p.at === "start" ? first : p.at === "end" ? until! : p.at, cents: p.cents })) : null;
        const buttons = [...(placed0 ? [choice(CHOICE.onDays(placed0.length), { payments: placed0 }, own!)] : how?.days ? [choice(how.days.length === 1 ? CHOICE.onDay(shortDay(how.days[0].on)) : CHOICE.onDays(how.days.length), { payments: how.days }, how)] : []), ...TAP.payments.filter((p) => p.v !== "dates").map((p) => choice(p.t, p.v === "end" ? {} : { payments: p.v as "start" | "half" }, how && how.how === p.v ? how : undefined))];
        asks.push({ k: "payments", q: Q.payments, tab: how || own ? TAB.check : TAB.none, choices: buttons });
      }
    }
  }

  /* signed */
  const page = signedPage(f, today, x.own);
  const sign = page?.strong ? null : signingIn(f, today);
  const both = page?.strong ? page : sign && "day" in sign && sign.strong ? null : signaturesIn(f, today, x.own, x.client ?? name);
  const filled = sign && "day" in sign && (sign.strong || !both) ? sign : both && !(sign && !("day" in sign)) ? both : null;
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
  // When a project is paid is asked only of a project.
  const pays = kind === "project" ? undefined : asks.find((a) => a.k === "payments");
  if (pays && from) pays.when = { k: from.k, not: from.choices.flatMap((c, i) => (c.set.kind === "project" ? [] : [i])) };
  const hourly = kind !== "hourly" && !!from?.choices.some((c) => c.set.kind === "hourly");
  if (hourly) asks.splice(asks.indexOf(paid!) + 1, 0, hoursAsk({ when: { k: from!.k, not: from!.choices.flatMap((c, i) => (c.set.kind === "hourly" ? [] : [i])) } }));

  /* put together */
  let whole: Partial<BookTerm> = term;
  let one = also;
  const keep = !first && (rel.length || rel.steps || rel.earlyAfter || rel.once || rel.pay || also) ? rel : rel.pay && !until ? { pay: rel.pay } : undefined;
  if (two) {
    whole = { ...term, start: two.main.start.day, until: two.main.end.day };
    one = { ...also, start: two.once.start.day, until: two.once.end.day };
  } else if (first) {
    ({ term: whole, also: one } = placed(until ? { ...term, until } : term, also, rel, first));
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

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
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
