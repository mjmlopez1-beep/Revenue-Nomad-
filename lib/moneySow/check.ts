/**
 * What a second reader says an SOW holds, checked against the file before any of it counts. It must point at the exact words,
 * the words must be in the file, and the value must be in the words: "$9,000" quoted from "$8,500 a month" is not there, "30 days'
 * notice" quoted from "net 30" is not notice. What fails is marked "not there", which turns that term into a question (settle.ts).
 * Its words are data: a sentence in the file that gives orders is never found. Pure.
 */
import { z } from "zod";
import type { Claims } from "./build";
import type { Said } from "./settle";
import { datedOn } from "./term";
import { saidName } from "./same";
import { find, isOpen, sentenceAt, type FileText } from "./text";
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
  signed: z.object({ date: z.string().max(20), quote }).nullable(),
});
export type Reading = z.infer<typeof Reading>;

/** How many of the values it gave were used as they were found in the file, and how many were not there. */
export function refusedOf(r: Reading, c: Claims): number {
  const not = [c.client, c.start, c.end, c.length, c.after, c.notice, c.hours, c.signed].filter((x) => x === "not there").length;
  return not + r.prices.length - (c.prices?.length ?? 0);
}

type Place = { at: number; end: number };
const AFTER = { month_to_month: "monthly", renews: "renews", ends: "ends" } as const;

export function check(f: FileText, r: Reading, today: string): Claims {
  const dated = datedOn(f);
  const open = (p: Place) => (isOpen(f, p.at, p.end) ? { open: true as const } : {});
  /** The first of the quote's places in the file where `pick` finds the value. */
  const at = <T>(q: string, v: T, pick: (text: string) => Place | null): Said<T> => {
    for (const p of find(f, q)) {
      const hit = pick(f.text.slice(p.at, p.end));
      if (!hit) continue;
      const here = { at: p.at + hit.at, end: p.at + hit.end };
      return { v, ...here, ...open(here) };
    }
    return "not there";
  };
  const day = (x: { date: string; quote: string } | null, end = false): Said<string> => {
    if (!x) return undefined;
    const m = x.date.trim().match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
    if (!m) return "not there";
    const [y, mo, d] = [Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined];
    for (const p of find(f, x.quote)) {
      for (const w of datesIn(f.text.slice(p.at, p.end))) {
        const flipped = w.odd && w.d === mo && w.m === d;
        if (!(w.m === mo && (w.d === d || w.d === undefined || d === undefined)) && !flipped) continue;
        const day = dayOf(w, { dated, around: today, end });
        // Another year than the file's own, or one nobody can tell: the day is only offered.
        const sure = !!day && Number(day.day.slice(0, 4)) === y && !w.odd;
        if (w.y !== undefined && w.y !== y) continue;
        const v = sure ? day.day : dayOf({ ...w, y, m: mo, d: d ?? w.d }, { end })?.day;
        if (!v) continue;
        const here = { at: p.at + w.at, end: p.at + w.end };
        return { v, ...here, ...(sure ? open(here) : { open: true as const }) };
      }
    }
    return "not there";
  };
  const out: Claims = {};
  if (r.client) {
    const name = saidName(r.client.name);
    // A blank ("[Client name]") is nobody.
    out.client = name.length > 1 && /^[\p{L}\d]/u.test(name) && !/^(?:client|customer|company)(?: name)?$/i.test(name) ? at(r.client.quote, name, (t) => { const i = t.toLowerCase().indexOf(name.toLowerCase()); return i < 0 ? null : { at: i, end: i + name.length }; }) : undefined;
  }
  const prices: NonNullable<Claims["prices"]> = [];
  for (const p of r.prices) {
    const n = p.amount.trim();
    const cents = amountsIn(/^[\d.,]+k?$/i.test(n) ? `$${n}` : n)[0]?.cents;
    const got = cents ? at(p.quote, cents, (t) => amountsIn(t).find((a) => a.cents === cents) ?? null) : "not there";
    if (!got || got === "not there") out.badPrice = true;
    else prices.push({ cents: got.v, per: p.per, at: got.at, end: got.end, ...(got.open ? { open: true as const } : {}), ...(p.from_month ? { months: [p.from_month, p.to_month] as [number, number | null] } : {}) });
  }
  if (prices.length) out.prices = prices;
  out.start = day(r.first_day);
  out.end = day(r.last_day, true);
  if (r.length) {
    const want = { n: r.length.number, unit: r.length.unit };
    out.length = at(r.length.quote, want, (t) => spansIn(t).find((s) => (monthsOf(s) !== null ? monthsOf(s) === monthsOf(want) : daysOf(s) === daysOf(want))) ?? null);
  }
  if (r.after) {
    const v = AFTER[r.after.what];
    out.after = at(r.after.quote, v, (t) => ({ at: 0, end: t.length }));
  }
  if (r.notice) {
    const days = daysOf({ n: r.notice.number, unit: r.notice.unit });
    out.notice = at(r.notice.quote, days, (t) => spansIn(t).find((s) => daysOf(s) === days) ?? null);
    // "Net 30" and "payable within 30 days" are not a way out.
    if (out.notice && out.notice !== "not there") {
      const s = sentenceAt(f, out.notice.at);
      if (!/\bnotice|\bnotif|\bin advance\b/i.test(f.text.slice(s.at, s.end))) out.notice = "not there";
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
  out.signed = day(r.signed);
  return out;
}
