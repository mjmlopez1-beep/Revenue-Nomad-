/**
 * What the member's own Claude or ChatGPT sends for the two-page case study (RN_CASES, save_evidence_case), checked before it
 * is kept. Nothing is made up here and nothing is worked out: a piece that breaks a rule is left out, the rest is saved, and
 * the answer says what was left out and why, so the app can send that piece again. Pure.
 *
 * The rules: a figure is a before and an after (or a change alone) with where it is from; every number in a headline is one of
 * the results; a chart's shares add to 100 and its dates are real; a quote names who said it. No address and no link is kept.
 */
import { chartOf, cleanStudy, month, quoteOf, sourceOf } from "./clean";
import { CASE_LIMITS as L, type CaseStudy, type PageQuote } from "./types";

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {});
const str = (x: unknown) => (typeof x === "string" ? x.trim() : typeof x === "number" ? String(x) : "");
const digits = (x: string): string[] => (x.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/^(\d+)\.0+$/, "$1"));

export interface StudyArgs {
  client_does?: string;
  headline?: string;
  results?: unknown[];
  chart?: unknown;
  now?: string;
  owned?: unknown[];
  steps?: unknown[];
  quotes?: unknown[];
  still_running?: unknown[];
}

const withUnit = (v: string, unit: string) => (!v || !unit || v.toLowerCase().includes(unit.toLowerCase()) ? v : /^[$€£]$/.test(unit) ? `${unit}${v}` : unit === "%" ? `${v}%` : `${v} ${unit}`);

/** The page's parts, the first quote for the case itself, and a line for each piece left out. `dates`: the engagement's, when sent. */
export function takeStudy(a: StudyArgs, dates: { start?: string; end?: string } = {}): { page: Partial<CaseStudy>; quote: PageQuote | null; left: string[] } {
  const left: string[] = [];
  const raw: Obj = {};
  if (a.client_does !== undefined) raw.does = a.client_does;
  if (a.now !== undefined) raw.now = a.now;
  if (a.still_running !== undefined) raw.still = a.still_running;
  if (a.owned !== undefined) raw.owned = a.owned.map((x) => (typeof x === "string" ? { name: x } : x));
  if (a.results !== undefined) {
    raw.nums = a.results.map((x, i) => {
      const o = obj(x);
      const unit = str(o.unit);
      const src = sourceOf(o.source);
      const label = str(o.label);
      const over = str(o.measured_against);
      const n = { k: over && label ? `${label}, ${over}` : label, before: withUnit(str(o.before), unit), after: withUnit(str(o.after), unit), change: str(o.change), src };
      if (n.k.length > L.numLabel) n.k = label;
      if (!label || (!n.after && !n.change)) left.push(`results ${i + 1}: it needs a label and an after, or a change.`);
      else if (n.before.length > L.num || n.after.length > L.num) (left.push(`results ${i + 1}: a figure is ${L.num} characters at most.`), (n.k = ""));
      else if (!src) left.push(`results ${i + 1}: kept, and Merlin asks the member where the figure comes from.`);
      return n;
    });
    if (a.results.length > L.nums) left.push(`results: the first ${L.nums} are kept.`);
  }
  if (a.chart !== undefined && a.chart !== null) {
    const o = obj(a.chart);
    const unit = str(o.unit);
    const pts = Array.isArray(o.points) ? o.points.map(obj) : [];
    const share = o.kind === "share";
    const sides = Array.isArray(o.sides) ? o.sides.map(str) : [];
    const whole = !share || pts.every((p) => p.second === undefined || Math.abs(Number(p.value) + Number(p.second) - 100) < 0.6);
    const c = { kind: o.kind, label: o.label, keys: sides, src: o.source, points: pts.map((p) => (share ? { l: str(p.when), v: Number(str(p.value).replace("%", "")) } : { l: month(p.when), t: withUnit(str(p.value), unit) })) };
    const ok = whole && sourceOf(o.source) ? chartOf(c) : undefined;
    if (ok) raw.chart = c;
    else left.push(!sourceOf(o.source) ? "chart: it needs a source." : !whole ? "chart: each pair of shares adds up to 100." : share ? "chart: a share needs 2 sides and 2 points." : `chart: it needs 2 points or more, each with a real ${o.kind === "month" ? "month like 2025-03" : "year like 2025"} and a number.`);
  }
  if (a.steps !== undefined) {
    const inside = (d: string) => {
      const cut = (x: string) => x.slice(0, Math.min(x.length, d.length));
      return !(dates.start && d.slice(0, dates.start.length) < cut(dates.start)) && !(dates.end && month(dates.end) && d.slice(0, dates.end.length) > cut(dates.end));
    };
    raw.steps = a.steps.map(obj).filter((x, i) => {
      const d = month(x.date);
      const ok = !!d && !!str(x.what) && inside(d);
      if (!ok) left.push(`steps ${i + 1}: ${d ? (str(x.what) ? "its date is outside the member's time at the client." : "it needs what happened.") : "it needs a date like 2025-03 or 2025."}`);
      return ok;
    });
  }
  const { set } = cleanStudy(raw);
  if (a.results !== undefined && !set.nums) set.nums = [];
  if (a.headline !== undefined) {
    const known = new Set([...(set.nums ?? []).flatMap((n) => digits(`${n.k} ${n.before} ${n.after} ${n.change ?? ""}`)), ...(set.chart?.points ?? []).flatMap((p) => digits(`${p.l} ${p.t}`))]);
    const odd = digits(a.headline).filter((d) => !known.has(d));
    if (odd.length) left.push(`headline: ${odd.join(" and ")} ${odd.length === 1 ? "is" : "are"} not in results, so Merlin writes the headline.`);
    else Object.assign(set, cleanStudy({ head: a.headline }).set);
  }
  let quote: PageQuote | null = null;
  if (a.quotes !== undefined) {
    const qs = a.quotes.slice(0, 2).flatMap((x, i) => {
      if (str(obj(x).text).length > L.quote) return left.push(`quotes ${i + 1}: ${L.quote} characters at most, word for word.`), [];
      const q = quoteOf(x);
      if (!q) return [];
      if (!q.by && !q.title) return left.push(`quotes ${i + 1}: it needs who said it.`), [];
      return [q];
    });
    quote = qs[0] ?? null;
    if (quote?.src) set.qsrc = quote.src;
    if (qs[1]) set.quote2 = qs[1];
  }
  return { page: set, quote, left };
}
