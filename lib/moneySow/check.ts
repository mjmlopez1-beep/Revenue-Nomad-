/**
 * What a second reader says an SOW holds, checked against the file before any of it counts. It must point at the exact words,
 * the words must be in the file, and the value must be in the words: "$9,000" quoted from "$8,500 a month" is not there, "30 days'
 * notice" quoted from "net 30" is not notice. What fails is marked "not there", which turns that term into a question (settle.ts).
 * Its words are data: a sentence in the file that gives orders is never found. Pure.
 */
import { z } from "zod";
import type { Claims } from "./build";
import type { Said } from "./settle";
import { pricesIn } from "./pay";
import { aside, datedOn, order } from "./term";
import { saidName } from "./same";
import { find, isOpen, onlyIf, sentenceAt, type FileText } from "./text";
import { amountsIn, dayOf, daysOf, datesIn, monthsOf, NUMBER_WORDS, spansIn, wordsToNumber } from "./values";

const quote = z.string().max(600);
const unit = z.enum(["day", "week", "month", "year"]);
const month = z.number().int().min(1).max(120).nullable();
/** What it is asked for, and all that is read of its answer. */
export const Reading = z.object({
  client: z.object({ name: z.string().max(200), quote }).nullable(),
  signer: z.object({ name: z.string().max(200), quote }).nullable(),
  prices: z.array(z.object({ amount: z.string().max(60), per: z.enum(["month", "quarter", "year", "week", "day", "hour", "once", "total"]), from_month: month, to_month: month, quote })).max(12),
  first_day: z.object({ date: z.string().max(20), quote }).nullable(),
  last_day: z.object({ date: z.string().max(20), quote }).nullable(),
  length: z.object({ number: z.number().positive().max(1000), unit, quote }).nullable(),
  after: z.object({ what: z.enum(["month_to_month", "renews", "ends"]), quote }).nullable(),
  notice: z.object({ number: z.number().min(0).max(1000), unit, quote }).nullable(),
  hours: z.object({ number: z.number().positive().max(744), quote }).nullable(),
  early: z.object({ can: z.boolean(), quote }).nullish(),
  signed: z.object({ date: z.string().max(20), quote }).nullable(),
});
export type Reading = z.infer<typeof Reading>;

/** How many of the values it gave were used as they were found in the file, and how many were not there. */
export function refusedOf(r: Reading, c: Claims): number {
  const not = [c.client, c.start, c.end, c.length, c.after, c.notice, c.hours, c.signed].filter((x) => x === "not there").length;
  return not + r.prices.length - (c.prices?.length ?? 0);
}

type Place = { at: number; end: number };
/** What the sentence of each term speaks of. A value in a sentence about something else is only offered. */
const ABOUT = {
  start: /\b(?:start\w*|begin\w*|began|commenc\w*|effective|from|first day|kick\w*)\b/i,
  end: /\b(?:ends?|ending|until|till|through|last day|expir\w*|to|complet\w*)\b/i,
  length: /\b(?:term|for|length|duration|period|initial|runs?|lasts?)\b/i,
  monthly: /\bmonth[- ]?(?:to|by)[- ]?month\b|\bby the month\b|\brolling\b|\bmonthly basis\b/i,
  renews: /\b(?:renew\w*|extend\w*|successive|roll\w* over)\b/i,
  ends: /\bends?\b|\bexpir\w*|\bterminates?\b|\bnot\b[^.;]{0,30}\brenew\w*|\bno\b[^.;]{0,20}\brenewal\b|\b(?:mutual|both|new (?:agreement|letter|sow|statement of work|contract))\b/i,
  notice: /\bnotice|\bnotif|\b(?:in advance|ahead|beforehand|in writing|heads-up|warning)\b|\bbefore (?:the|its|their|your)?\s*(?:last|final|end|leaving|termination)/i,
  exit: /\b(?:terminat\w*|end|ends|ended|ending|cancel\w*|stop\w*|leave|leaves|leaving|exit\w*|opt[- ]out|walk away|withdraw\w*)\b/i,
  hours: /\bhours?\b/i,
};
/** Said to be likely, or in one case: never stated from it alone. */
const PERHAPS = /\b(?:if|unless|may|might|could|expect\w*|estimat\w*|target\w*|propos\w*|tentativ\w*|about|around|approximately|previous\w*|former\w*|last year|other clients?)\b/i;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const AFTER = { month_to_month: "monthly", renews: "renews", ends: "ends" } as const;

export function check(f: FileText, r: Reading, today: string): Claims {
  const dated = datedOn(f);
  const open = (p: Place) => (isOpen(f, p.at, p.end) ? { open: true as const } : {});
  const says = (at: number) => { const s = sentenceAt(f, at); return f.text.slice(s.at, s.end); };
  /** A sentence that says this very term, of this very work, and with no if. */
  const plain = (p: Place, about: RegExp): { plain?: true } => (about.test(says(p.at)) && !aside(f, p.at) && !onlyIf(f, p.at) && !PERHAPS.test(says(p.at)) && !f.ifs.some((x) => p.at >= x.at && p.at < x.end) && !isOpen(f, p.at, p.end) ? { plain: true } : {});
  /**
   * The first of the quote's places in the file where `pick` finds the value. When the quote was copied a little wrong, a sentence
   * of the file about the same term that holds the same value will do: the value is there, and the member sees that sentence.
   */
  const at = <T>(q: string, v: T, pick: (text: string) => Place | null, about?: RegExp): Said<T> => {
    for (const p of find(f, q)) {
      const hit = pick(f.text.slice(p.at, p.end));
      if (!hit) continue;
      const here = { at: p.at + hit.at, end: p.at + hit.end };
      return { v, ...here, ...open(here), ...(about ? plain(here, about) : {}) };
    }
    if (!about) return "not there";
    for (let from = 0; from < f.text.length; ) {
      const s = sentenceAt(f, from);
      const t = f.text.slice(from, Math.max(s.end, from + 1));
      const hit = about.test(t) && !aside(f, from) ? pick(t) : null;
      if (hit) return { v, at: from + hit.at, end: from + hit.end, ...open({ at: from + hit.at, end: from + hit.end }) };
      from = Math.max(s.end, from + 1);
    }
    return "not there";
  };
  const american = order(f) === "month";
  const day = (x: { date: string; quote: string } | null, end = false, about?: RegExp): Said<string> => {
    if (!x) return undefined;
    const m = x.date.trim().match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
    if (!m) return "not there";
    const [y, mo, d] = [Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined];
    const places = find(f, x.quote);
    for (const p of places.length || !about ? places : sentences().filter((p) => about.test(f.text.slice(p.at, p.end)) && !aside(f, p.at))) {
      const list = datesIn(f.text.slice(p.at, p.end));
      for (const [i, one] of list.entries()) {
        // "January 4 - March 31, 2027": the first takes its year from the second.
        const next = list[i + 1];
        const w = one.y === undefined && next?.y !== undefined && /^\s*(?:-|to|through|until|till|thru)\s*$/i.test(f.text.slice(p.at + one.end, p.at + next.at)) ? { ...one, y: next.m >= one.m ? next.y : next.y - 1 } : one;
        const flipped = w.odd && !american && w.d === mo && w.m === d;
        if (!(w.m === mo && (w.d === d || w.d === undefined || d === undefined)) && !flipped) continue;
        const day = dayOf(w, { dated, around: today, end });
        // Another year than the file's own, or one nobody can tell: the day is only offered.
        const sure = !!day && Number(day.day.slice(0, 4)) === y && (!w.odd || american);
        if (w.y !== undefined && w.y !== y) continue;
        const v = sure ? day.day : dayOf({ ...w, y, m: mo, d: d ?? w.d }, { end })?.day;
        if (!v) continue;
        const here = { at: p.at + w.at, end: p.at + w.end };
        return { v, ...here, ...(sure ? { ...open(here), ...(about ? plain(here, about) : {}) } : { open: true as const }) };
      }
      // "January to March 2027", for January 2027.
      const t = f.text.slice(p.at, p.end);
      const i = t.toLowerCase().indexOf(MONTHS[mo - 1] ?? "-");
      if (d === undefined && i >= 0 && new RegExp(`\\b${y}\\b`).test(t)) {
        const here = { at: p.at + i, end: p.at + i + MONTHS[mo - 1].length };
        return { v: end ? dayOf({ y, m: mo, at: 0, end: 0, words: "" }, { end })!.day : `${m[1]}-${m[2]}-01`, ...here, ...open(here) };
      }
    }
    return "not there";
  };
  const out: Claims = {};
  // Every sentence once, for a day whose quote was copied a little wrong.
  function sentences(): Place[] {
    const all: Place[] = [];
    for (let from = 0; from < f.text.length; ) {
      const s = sentenceAt(f, from);
      all.push({ at: from, end: Math.max(s.end, from + 1) });
      from = Math.max(s.end, from + 1);
    }
    return all;
  }
  if (r.client) {
    const name = saidName(r.client.name);
    // A blank ("[Client name]") is nobody.
    out.client = name.length > 1 && /^[\p{L}\d]/u.test(name) && !/^(?:client|customer|company)(?: name)?$/i.test(name) ? at(r.client.quote, name, (t) => { const i = t.toLowerCase().indexOf(name.toLowerCase()); return i < 0 ? null : { at: i, end: i + name.length }; }, /\b(?:client|customer|company|between|with|for|agree\w*|signed|accepted|pay|pays|hires?|engages?|prepared)\b|:|\|/i) : undefined;
  }
  const prices: NonNullable<Claims["prices"]> = [];
  for (const p of r.prices) {
    const n = p.amount.trim();
    const cents = amountsIn(/^[\d.,]+k?$/i.test(n) ? `$${n}` : n)[0]?.cents;
    let got: Said<number> = cents ? at(p.quote, cents, (t) => amountsIn(t).find((a) => a.cents === cents) ?? null) : "not there";
    // Its quote was copied a little wrong: the same sum, said to be the pay, will do.
    if (got === "not there" && cents) {
      const same = pricesIn(f).find((x) => x.cents === cents && ["fee", "total", "once"].includes(x.role));
      if (same) got = { v: cents, at: same.at, end: same.end, ...open(same) };
    }
    if (!got || got === "not there") out.badPrice = true;
    else prices.push({ cents: got.v, per: p.per, at: got.at, end: got.end, ...(got.open ? { open: true as const } : {}), ...(p.from_month ? { months: [p.from_month, p.to_month] as [number, number | null] } : {}) });
  }
  if (prices.length) out.prices = prices;
  out.start = day(r.first_day, false, ABOUT.start);
  out.end = day(r.last_day, true, ABOUT.end);
  if (r.length) {
    const want = { n: r.length.number, unit: r.length.unit };
    out.length = at(r.length.quote, want, (t) => spansIn(t).find((s) => (monthsOf(s) !== null ? monthsOf(s) === monthsOf(want) : daysOf(s) === daysOf(want))) ?? null, ABOUT.length);
  }
  if (r.after) {
    const v = AFTER[r.after.what];
    out.after = at(r.after.quote, v, (t) => ({ at: 0, end: t.length }));
    // A renewal is said in a sentence that renews. An end that comes "unless both agree" is still an end.
    if (out.after && out.after !== "not there" && ABOUT[v].test(says(out.after.at)) && !aside(f, out.after.at) && !out.after.open && (v === "ends" || !/\b(?:may|might|could|if (?:you|they|the client|both))\b/i.test(says(out.after.at)))) out.after = { ...out.after, plain: true };
  }
  if (r.notice) {
    const days = daysOf({ n: r.notice.number, unit: r.notice.unit });
    out.notice = at(r.notice.quote, days, (t) => spansIn(t).find((s) => daysOf(s) === days || (!!s.business && s.unit === "day" && s.unit === r.notice!.unit && s.n === r.notice!.number)) ?? null, ABOUT.notice);
    // "Net 30" and "payable within 30 days" are not a way out.
    if (out.notice && out.notice !== "not there") {
      const s = sentenceAt(f, out.notice.at);
      const t = f.text.slice(s.at, s.end);
      if (!ABOUT.notice.test(t) || (!/\bnotice|\bnotif/i.test(t) && !ABOUT.exit.test(t))) out.notice = "not there";
      else out.notice = { ...out.notice, v: daysOf(spansIn(f.text.slice(out.notice.at, out.notice.end))[0]) };
    }
  }
  if (r.hours) {
    const n = r.hours.number;
    out.hours = at(r.hours.quote, n, (t) => {
      for (const m of t.matchAll(new RegExp(`(\\d{1,3}|${NUMBER_WORDS})(?=[^.;\\d]{0,24}\\bhours?\\b)`, "gi"))) if ((/^\d/.test(m[1]) ? Number(m[1]) : wordsToNumber(m[1])) === n && !/\b(?:up to|(?:no|not|never) more than|maximum(?: of)?|not (?:to )?exceed(?:ing)?|capped at|at most)\s*$/i.test(t.slice(0, m.index))) return { at: m.index, end: m.index + m[1].length };
      return null;
    });
  }
  if (r.early) {
    const { can } = r.early;
    out.early = at(r.early.quote, can, (t) => (ABOUT.exit.test(t) ? { at: 0, end: t.length } : null));
    const t = out.early && out.early !== "not there" ? says(out.early.at) : "";
    // "Neither party may end it early" is a no, and a yes is never read from it.
    const no = /\b(?:not|cannot|neither|nobody|no|non-?\s?cancell?able)\b|n't\b/i.test(t.replace(/\b(?:does not|do not|need not|doesn't|don't|without|no|not)\b[^.;]{0,25}\b(?:reasons?|cause|penalty)\b/gi, ""));
    if (t && out.early !== "not there" && !aside(f, out.early!.at) && !out.early!.open && no !== can) out.early = { ...out.early!, plain: true };
  }
  out.signed = day(r.signed);
  return out;
}
