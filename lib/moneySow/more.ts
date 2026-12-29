/**
 * The terms fewer files have: the days a project is paid on, one day by which the client can opt out, hours for a week or for
 * the whole job, a first payment of its own, and hours the client may cut. Each comes with its place in the file, and `strong`
 * only when the file says it outright: what is not is asked, never put in. Pure.
 */
import { plusDays, sameDay } from "../money";
import type { SowDraft } from "../moneyTypes";
import { LISTED, monthsSaid, pricesIn, type Price } from "./pay";
import { aside, hoursIn, order } from "./term";
import { blockAt, isOpen, onlyIf, sentenceAt, type FileText } from "./text";
import { datesIn, dayOf, daysOf, NUMBER_WORDS, spansIn, wordsToNumber } from "./values";

interface Spot {
  at: number;
  end: number;
  strong: boolean;
}
const N = `(?:\\d{1,3}|${NUMBER_WORDS})`;
const num = (s: string) => (/^\d/.test(s) ? Number(s) : wordsToNumber(s) ?? 0);
const iffy = (f: FileText, at: number, end = at) => onlyIf(f, at) || isOpen(f, at, end) || aside(f, at) || f.ifs.some((x) => at >= x.at && at < x.end);
/** Every sentence and every row, once, with its words. */
function* said(f: FileText): Generator<{ at: number; end: number; text: string }> {
  for (const b of f.blocks) {
    if (b.order || b.edge) continue;
    if (b.cells) {
      yield { at: b.at, end: b.end, text: f.text.slice(b.at, b.end) };
      continue;
    }
    for (let at = b.at; at < b.end; ) {
      const s = sentenceAt(f, at);
      const end = Math.max(Math.min(s.end, b.end), at + 1);
      yield { at, end, text: f.text.slice(at, end) };
      at = end;
    }
  }
}

/* ---------- when a project is paid ---------- */

export interface PaidWhen extends Spot {
  how: "start" | "half" | "end" | "parts" | "days" | "split";
  /** "days": each payment, with its own day. */
  days?: { on: string; cents: number }[];
  /** "parts": what is paid on the first day and on the last. */
  parts?: NonNullable<NonNullable<SowDraft["rel"]>["pay"]>;
}
const FIRST = /\b(?:up-?\s?front|in advance|deposit|now|to (?:start|begin|book|reserve)|(?:on|upon|at|by|before|prior to|with|after)\s+(?:the\s+|this\s+|your\s+|project\s+|contract\s+|sow\s+|full\s+|work\s+)*(?:sign(?:ing|ature|ed)|execution|start|kick-?\s?off|commencement|beginning|outset|onboarding|effective date|work (?:starts|begins))|when (?:we|you|the work|work) (?:both )?(?:sign|start|begin)s?|(?:initial|first) (?:payment|half|invoice|installment))\b/i;
const LAST = /\b(?:(?:on|upon|at|after)\s+(?:the\s+|project\s+|final\s+|full\s+|successful\s+|its\s+|our\s+)*(?:completion|delivery|acceptance|end|close|conclusion|finish|handoff|hand-?over)|when (?:it|the work|the project|we|work|i)(?:'s|\s+(?:is|are))?\s*(?:done|finish\w*|complete\w*|deliver\w*|ends?)|(?:final|last) (?:payment|half|invoice|installment|deliverable|report|read-?out|presentation|review|day))\b/i;
const MIDDLE = /\b(?:mid-?\s?(?:point|way|project)|half-?way|milestone|week \w+|day \d+|month \w+|phase|second (?:payment|installment|third))\b/i;
const PAYING = /\b(?:pa(?:y|ys|id|yable|yments?)|due|invoic\w+|bill(?:ed|ing|s)?|installments?|instalments?|deposit|fee|price|total)\b/i;
const CUT = /[;,|]\s|\s(?:and|then|plus|with)\s/gi;

/** When a project of `total` is paid. Null: the file does not say. "split": in parts, and not on which days. */
export function paidWhen(f: FileText, total: number, first: string | null, until: string | null = null): PaidWhen | null {
  const prices = pricesIn(f);
  const us = order(f) === "month";
  const years = new Set(datesIn(f.text).flatMap((d) => (d.y === undefined ? [] : [d.y])));
  const dayIn = (text: string): string | null | undefined => {
    // "January 2027 | $3,000": in that month, whichever day.
    const list = datesIn(text).filter((d) => d.d !== undefined || (d.y !== undefined && text.includes("|")));
    if (!list.length) return undefined;
    if (list.length > 1 || (list[0].odd && !us)) return null;
    const d = list[0];
    if (d.y !== undefined) return dayOf(d)?.day ?? null;
    // With no year it is the one after the first day of work, or after the day on the file.
    const from = first;
    if (!from) return years.size === 1 ? dayOf({ ...d, y: [...years][0] })?.day ?? null : null;
    const day = `${from.slice(0, 4)}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
    return day >= plusDays(from, -45) ? day : `${Number(from.slice(0, 4)) + 1}${day.slice(4)}`;
  };
  /** "At week five", "at the halfway review": worked out from the first and the last day, so it is only offered. */
  const between = (text: string): string | null => {
    const n = text.match(new RegExp(`\\b(week|day|month) (${N})\\b`, "i"));
    if (n && first) return n[1].toLowerCase() === "month" ? sameDay(first, num(n[2]) - 1) : plusDays(first, (num(n[2]) - 1) * (/w/i.test(n[1]) ? 7 : 1));
    if (!/\b(?:half-?\s?way|mid-?\s?(?:point|way|project))\b/i.test(text) || !first || !until) return null;
    return plusDays(first, Math.round((Date.parse(until) - Date.parse(first)) / 86_400_000 / 2));
  };
  type Item = { at: number; end: number; cents: number };
  /** The words that belong to one part: its own row, or its sentence up to the parts beside it. */
  const zone = (list: Item[], i: number): string => {
    const x = list[i];
    const b = blockAt(f, x.at)!;
    if (b.cells) return f.text.slice(b.at, b.end);
    const s = sentenceAt(f, x.at);
    const cut = (from: number, to: number) => {
      let at = -1;
      for (const m of f.text.slice(from, to).matchAll(CUT)) at = m.index;
      return at < 0 ? to : from + at;
    };
    const [was, next] = [list[i - 1], list[i + 1]];
    return f.text.slice(was && was.end > s.at ? cut(was.end, x.at) : s.at, next && next.at < s.end ? Math.max(x.end, cut(x.end, next.at)) : s.end);
  };
  const read = (list: Item[]): PaidWhen | null => {
    if (list.length < 2 || Math.abs(list.reduce((n, x) => n + x.cents, 0) - total) >= 100) return null;
    const strong = !list.some((x) => iffy(f, x.at, x.end));
    const spot = { at: list[0].at, end: list[list.length - 1].end, strong };
    const zones = list.map((_, i) => zone(list, i));
    const on = zones.map(dayIn);
    if (on.every((d): d is string => !!d) && on.every((d, i) => i === 0 || d >= on[i - 1]!)) return { ...spot, how: "days", days: on.map((d, i) => ({ on: d!, cents: list[i].cents })) };
    const when = zones.map((z, i) => (on[i] !== undefined || MIDDLE.test(z.replace(/\bphase\b(?= (?:one|1)\b)/i, "")) ? null : LAST.test(z) && !(i === 0 && FIRST.test(z)) ? ("end" as const) : FIRST.test(z) ? ("start" as const) : null));
    if (list.length === 2 && when[0] === "start" && (when[1] === "end" || (when[1] === null && on[1] === undefined && /\b(?:balance|remainder|remaining|rest)\b/i.test(zones[1]) && LAST.test(zones[1])))) return list[0].cents === list[1].cents ? { ...spot, how: "half" } : { ...spot, how: "parts", parts: [{ at: "start", cents: list[0].cents }, { at: "end", cents: list[1].cents }] };
    if (when.every((w) => w === "start")) return { ...spot, how: "start" };
    // "$14,000 on signing, $14,000 on March 15 and $14,000 on delivery".
    const mixed = zones.map((z, i) => when[i] ?? (on[i] || (MIDDLE.test(z) ? between(z) : null)));
    if (mixed.every((x): x is string => !!x) && (mixed.indexOf("start") <= 0 && [-1, mixed.length - 1].includes(mixed.indexOf("end")))) return { ...spot, how: "parts", parts: mixed.map((at, i) => ({ at, cents: list[i].cents })), strong: strong && zones.every((_, i) => !!when[i] || !!on[i]) };
    return { ...spot, how: "split", strong: false };
  };
  // Sums that add up to the price: "$4,000 on March 1, $5,000 on April 15 and $3,000 on May 31".
  const sums = prices.filter((p) => !p.per && p.cents < total && (!["not", "extra", "old"].includes(p.role) || (p.role === "not" && /\bdeposit\s+(?:of|is|:)\s*$/i.test(f.text.slice(Math.max(0, p.at - 24), p.at)))));
  for (let i = 0; i < sums.length; i++) {
    let n = 0;
    for (let k = i; k < sums.length && n < total; k++) {
      n += sums[k].cents;
      if (n === total) {
        const got = read(sums.slice(i, k + 1));
        if (got) return got;
      }
    }
  }
  // Shares of it: "50% on signing and the balance on completion", "half now and half at the end".
  const shares: Item[] = [];
  let left = 1;
  for (const m of f.text.matchAll(/(?<![\d.])(\d{1,2}(?:\.\d+)?)\s?(?:%|percent\b)|\b(?:one[- ]|the (?:first|other|second|remaining|final) |a )?(half|third|quarter)\b(?![- ](?:year|day|hour|time|price|of the (?:year|month)))|\b(?:the )?(?:remaining )?(balance|remainder|rest)\b/gi)) {
    const b = blockAt(f, m.index);
    const s = sentenceAt(f, m.index);
    const text = f.text.slice(s.at, s.end);
    if (!b || b.order || aside(f, m.index) || !(PAYING.test(b.cells ? f.text.slice(b.at, b.end) : text) || (FIRST.test(text) && LAST.test(text))) || /\b(?:revenue|sales|commission|bonus|late|interest|discount|off|increase|tax|equity|month(?:ly)?|quarterly)\b/i.test(text)) continue;
    const share = m[1] ? Number(m[1]) / 100 : m[2] ? ({ half: 1 / 2, third: 1 / 3, quarter: 1 / 4 } as Record<string, number>)[m[2].toLowerCase()] : left;
    if (share <= 0 || share >= 1 || share > left + 0.005 || (m[3] && left === 1)) continue;
    // "50% ($6,000)", "half (50%)": the same part said twice.
    const was = shares[shares.length - 1];
    if (was && m.index - was.end < 4 && Math.abs(was.cents - total * share) < 100) continue;
    left -= share;
    shares.push({ at: m.index, end: m.index + m[0].length, cents: Math.round(total * share) });
    if (left < 0.005) break;
  }
  if (shares.length > 1 && left < 0.02) {
    const off = total - shares.reduce((n, x) => n + x.cents, 0);
    shares[shares.length - 1].cents += off;
    const got = read(shares);
    if (got) return got;
  }
  // One payment for all of it: "billed upfront", "due on March 1, 2027", "payable on completion".
  const one: PaidWhen[] = [];
  for (const s of said(f)) {
    const mine = prices.some((p) => p.cents === total && p.at >= s.at && p.at < s.end && !["not", "extra", "old"].includes(p.role));
    if (!PAYING.test(s.text) || aside(f, s.at) || /\b(?:late|interest|overdue|expenses?|travel|refund\w*|deposit|installments?|instalments?|milestones?|half|\d\s?%)\b/i.test(s.text) || (!mine && !/\b(?:fee|price|payment|invoice[ds]?|project)\b/i.test(s.text))) continue;
    if (prices.some((p) => p.at >= s.at && p.at < s.end && p.cents !== total && !["not", "extra", "old"].includes(p.role))) continue;
    const pay = s.text.match(/\b(?:paid|payable|due|billed|invoiced?|pays?|payment)\b/i);
    if (!pay) continue;
    const near = s.text.slice(Math.max(0, pay.index! - 60), pay.index! + 140);
    const strong = !iffy(f, s.at + pay.index!);
    const spot = { at: s.at + pay.index!, end: s.at + pay.index! + pay[0].length, strong };
    const day = /\b(?:paid|payable|due|billed|invoiced)\b[^.;]{0,30}\bon\s+(?:or before\s+)?(?:\w+day,?\s+)?(?=(?:\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i.test(near) ? dayIn(s.text.slice(pay.index!)) : undefined;
    if (day) one.push({ ...spot, how: "days", days: [{ on: day, cents: total }], strong: strong && mine });
    else if (LAST.test(near) && !FIRST.test(near)) one.push({ ...spot, how: "end" });
    else if (/\b(?:up-?\s?front|in advance)\b/i.test(near) || (FIRST.test(near) && !LAST.test(near) && !/\b(?:days?|weeks?) (?:of|after|from)\b[^.;]{0,30}\binvoice\b/i.test(near))) one.push({ ...spot, how: "start" });
  }
  const ways = new Set(one.map((x) => `${x.how}${x.days?.[0].on ?? ""}`));
  if (ways.size === 1) return one.find((x) => x.strong) ?? one[0];
  if (one.length) return { ...one[0], how: "split", strong: false };
  // Parts are spoken of, and not how many or when.
  const parts = f.text.match(/\b(?:(?:two|three|four|five|six|\d)\s+(?:equal\s+)?(?:payments|installments|instalments|parts)|milestone payments?|paid (?:by|per) milestone)\b/i);
  return parts && !aside(f, parts.index!) ? { how: "split", at: parts.index!, end: parts.index! + parts[0].length, strong: false } : null;
}

/* ---------- hours ---------- */

export interface HoursSaid extends Spot {
  n: number;
  per: "month" | "week" | "job";
  most: boolean;
  open?: true;
}
const MOST = /\b(?:up to|(?:a )?max(?:imum)?(?: of)?|not (?:to )?exceed(?:ing)?|capped at|(?:no|not|never) more than|at most|cap of)\s*(?:a total of\s+)?$/i;
/** Hours a month, a week or for the whole job, usual or at most. */
export function hoursSaid(f: FileText): HoursSaid[] {
  const month = hoursIn(f).filter((h) => h.is !== "least").map((h): HoursSaid => ({ at: h.at, end: h.end, n: h.n, per: "month", most: h.is === "most", strong: h.strong || (h.is === "most" && !h.open && !iffy(f, h.at, h.end)), ...(h.open ? { open: true as const } : {}) }));
  const out: HoursSaid[] = [...month];
  // "20 hours a month (5 hours a week)" is one thing said twice.
  const again = (n: number) => month.some((h) => Math.abs(h.n / n - 4.17) < 0.35);
  const put = (m: RegExpMatchArray, words: string, per: "week" | "job", most: boolean, sure: boolean) => {
    const [at, end] = [m.index!, m.index! + m[0].length];
    const b = blockAt(f, at);
    if (!b || b.order || aside(f, at) || num(words) <= 0 || out.some((h) => at < h.end && end > h.at)) return;
    const s = sentenceAt(f, at);
    if (/\b(?:additional|extra|beyond|over(?:age)?|exceed(?:s|ed)|save[sd]?|spent|lost|office|business hours|within)\b/i.test(f.text.slice(s.at, s.end).replace(/\bnot (?:to )?exceed\w*/gi, ""))) return;
    out.push({ at, end, n: num(words), per, most, strong: sure && !iffy(f, at, end) });
  };
  // "10 hours a week", "10 to 12 hours a week": a range is only offered.
  for (const m of f.text.matchAll(new RegExp(`(?<![\\d.,$])(${N})(?:\\s*\\(\\s*\\d{1,3}\\s*\\))?(?:\\s*(?:-|to)\\s*(\\d{1,3}))?\\s+(?:billable\\s+|working\\s+)?hours?\\b\\s*(?:/|per|an?|each|every)\\s*(?:calendar\\s+)?week\\b`, "gi"))) {
    const pre = f.text.slice(sentenceAt(f, m.index).at, m.index);
    if (/\b(?:minimum(?: of)?|at least|no (?:less|fewer) than|guaranteed?)\s*$/i.test(pre)) continue;
    if (again(num(m[1]))) continue;
    put(m, m[1], "week", MOST.test(pre), !m[2]);
  }
  // "40 hours in total", "a total of 40 hours", "10 hour block", "Total hours: 40", "not to exceed 120 hours".
  for (const m of f.text.matchAll(new RegExp(`\\b(?:a\\s+)?total\\s+(?:of\\s+)?(?:up to\\s+)?(${N})\\s+hours?\\b(?!\\s*(?:/|per|an?|each|every))|(?<![\\d.,$])(${N})[\\s-]+hours?\\s+(?:in (?:total|all)|total|(?:for|over|across) the (?:whole |entire |full )?(?:project|engagement|phase|job|term|sprint)|block|package)\\b|\\b(?:total|estimated|project)\\s+hours\\s*[:|]\\s*(\\d{1,4})\\b(?!\\s*(?:-|to|/|per|an?|each|every)(?![a-z]))|\\bnot (?:to )?exceed\\s+(${N})\\s+hours?\\b(?!\\s*(?:/|per|an?|each|every|in|during|monthly|weekly))`, "gi"))) {
    const words = m[1] ?? m[2] ?? m[3] ?? m[4];
    const pre = f.text.slice(sentenceAt(f, m.index).at, m.index);
    const most = !!m[4] || /up to/i.test(m[0]) || MOST.test(pre);
    put(m, words, "job", most, !/estimated/i.test(m[0]));
  }
  return out;
}

/* ---------- one opt-out day ---------- */

const LEAVES = /\b(?:terminat\w*|end|cancel\w*|leave|exit|opt[- ]?(?:out|ing out)|withdraw|walk away|stop)\b/i;
const CLIENT = /\b(?:either|each|any|both)\s+(?:part(?:y|ies)|sides?|of us)\b|\b(?:client|company|customer|you|we both)\b|\bopt[- ]?out\b/i;
/** "The Client may opt out once, by April 18, 2027": the only day it can be left on. `first`: the first day of work, for "at the end of month 3". */
export function optOutsIn(f: FileText, x: { first: string | null; until: string | null; today: string }): (Spot & { day: string })[] {
  const out: (Spot & { day: string })[] = [];
  const us = order(f) === "month";
  for (const s of said(f)) {
    if (!LEAVES.test(s.text) || !CLIENT.test(s.text) || /\b(?:renew\w*|breach\w*|default|invoice|proposal|offer)\b/i.test(s.text) || /\b(?:consultant|contractor|provider|I)\s+(?:may|can)\b/.test(s.text)) continue;
    const once = /\b(?:one[- ]time|once|single|only|opt[- ]?out (?:date|day|window|point|right|option)|opt out)\b/i.test(s.text);
    for (const d of datesIn(s.text)) {
      const pre = s.text.slice(0, d.at);
      if (d.d === undefined || !LEAVES.test(pre) || !/\b(?:by|on|before|on or before|until|through|(?:no|not) later than|deadline|date|day)\s*(?:is\s*)?[:|]?\s*(?:\w+day,?\s+)?$/i.test(pre)) continue;
      if (/\b(?:after|from|starting|beginning)\b[^.;]{0,20}$/i.test(pre.slice(-24)) || /\b(?:agreement|sow|engagement|contract|term|it)\s+(?:will\s+)?(?:ends?|terminates?)\s+on\s*$/i.test(pre)) continue;
      const day = d.odd && !us ? null : dayOf(d, { dated: x.first, around: x.first ?? x.today });
      if (!day || (x.first && day.day < x.first) || (x.until && (day.day > x.until || (day.day === x.until && /\bbefore\s*$/i.test(pre))))) continue;
      const may = /\b(?:may|can|right|option|able|allowed|free)\b/i.test(pre) || once;
      const notice = spansIn(s.text).some((n) => /^[^.;]{0,20}\bnotice\b/i.test(s.text.slice(n.end)));
      const at = s.at + d.at;
      out.push({ day: day.day, at, end: s.at + d.end, strong: may && !notice && !/\bbefore\s*$/i.test(pre) && !iffy(f, at) });
    }
    const m = s.text.match(new RegExp(`\\b(?:at|by|before) the end of (?:the )?(?:month (${N})|first (${N}) (months?|weeks?|days?)|(first|second|third|fourth|fifth|sixth) month)\\b`, "i"));
    if (m && x.first && once) {
      const n = m[4] ? ["first", "second", "third", "fourth", "fifth", "sixth"].indexOf(m[4].toLowerCase()) + 1 : num(m[1] ?? m[2]);
      const day = plusDays(/^(?:week|day)/i.test(m[3] ?? "") ? plusDays(x.first, n * (/^w/i.test(m[3]!) ? 7 : 1)) : sameDay(x.first, n), -1);
      if (n && (!x.until || day < x.until)) out.push({ day, at: s.at + m.index!, end: s.at + m.index! + m[0].length, strong: /\b(?:one[- ]time|once|single)\b/i.test(s.text) && !iffy(f, s.at + m.index!) });
    }
  }
  return out.filter((o, i) => out.findIndex((y) => y.day === o.day) === i);
}

/* ---------- a first payment of its own ---------- */

export interface FirstPay extends Spot {
  /** Null: the file says a part of the month is paid, and not how much that is. */
  cents: number | null;
  /** The day full months start. */
  full?: string;
}
const PRORATED = /\bpro-?\s?rat\w*|\b(?:partial|part|short|stub) (?:first )?month\b/i;
export function firstPayIn(f: FileText, x: { main: Price; first: string | null }): FirstPay | null {
  const prices = pricesIn(f);
  const us = order(f) === "month";
  for (const s of said(f)) {
    const part = PRORATED.test(s.text);
    const own = /\b(?:first|initial)\s+(?:payment|invoice|installment|instalment),?\s+(?:(?:is|of|will be|shall be|for)\b|[:|])/i.test(s.text);
    if ((!part && !own) || LISTED.test(s.text) || /\b(?:terminat\w*|cancel\w*|last|final|expenses?|ends?|early|refund\w*|vacation|absence|overage)\b/i.test(s.text)) continue;
    const sum = prices.find((p) => p.at >= s.at && p.at < s.end && p.cur === "USD" && p.cents !== x.main.cents && p.cents < x.main.cents * 2 && (!p.per || p.per === "month") && p.role !== "not" && !monthsSaid(f.text.slice(p.end, Math.min(s.end, p.end + 40)))?.[0]);
    if (own && !part && !sum) continue;
    // "The first invoice, for January 18 to January 31": full months start the day after.
    const span = datesIn(s.text).map((d) => ({ d, day: d.d === undefined || (d.odd && !us) ? null : dayOf(d, { dated: x.first, around: x.first ?? undefined })?.day }));
    const last = x.first && span.length === 2 && span[0].day === x.first && span[1].day && /^\s*(?:to|through|until|till|-|and)\s*$/i.test(s.text.slice(span[0].d.end, span[1].d.at)) ? plusDays(span[1].day, 1) : null;
    // "Then $9,000 a month from March 24": where the full months start, in this sentence or the next.
    const next = f.text.slice(s.at, Math.min(f.text.length, s.end + 200));
    const from = datesIn(next).filter((d) => d.d !== undefined && (!d.odd || us) && /\b(?:from|starting|beginning|effective|as of|thereafter|then|start(?:s)?(?: on)?|begin(?:s)?(?: on)?|on)\s+(?:the\s+)?(?:\w+day,?\s+)?$/i.test(next.slice(0, d.at))).map((d) => dayOf(d, { dated: x.first, around: x.first ?? undefined })?.day).find((d) => d && x.first && d > x.first && d < sameDay(x.first, 2));
    const at = sum?.at ?? s.at;
    const full = last ?? from;
    return { cents: sum?.cents ?? null, ...(full ? { full } : {}), at, end: sum?.end ?? s.at + Math.min(s.text.length, 80), strong: !!sum && !!full && !iffy(f, at) };
  }
  return null;
}

/* ---------- hours the client may cut ---------- */

/** "The Client may reduce the hours on 30 days' notice": the notice, in days. */
export function cutsIn(f: FileText): (Spot & { days: number | null })[] {
  const out: (Spot & { days: number | null })[] = [];
  for (const s of said(f)) {
    const m = s.text.match(/\b(?:client|company|customer|you|either (?:party|side)|parties)\b[^.;]{0,60}\b(?:may|can|(?:right|option) to)\b[^.;]{0,40}\b(?:reduce|decrease|lower|cut|scale (?:back|down)|step down)\b[^.;]{0,50}\b(?:hours|days|scope|retainer|level of (?:service|effort)|time|commitment|fee)\b/i);
    if (!m || aside(f, s.at)) continue;
    const at = s.at + m.index!;
    const n = spansIn(s.text).find((x) => /^[^.;]{0,24}\bnotice\b/i.test(s.text.slice(x.end)) || /\bnotice\b[^.;]{0,20}$/i.test(s.text.slice(0, x.at)));
    out.push({ days: n ? daysOf(n) : null, at, end: at + m[0].length, strong: !!n && !n.odd && !iffy(f, at) && !/\b(?:mutual\w*|both agree|by agreement|written consent)\b/i.test(s.text) });
  }
  return out;
}
