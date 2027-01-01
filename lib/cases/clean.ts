/**
 * What may be kept in a two-page case study, whoever sends it: the member's own page, or their Claude or ChatGPT. Every part is
 * cut to its size, and a part that isn't what it should be is left out, never guessed. Pure.
 */
import { isHex, PALETTE } from "./color";
import { CASE_LIMITS as L, LOOKS, SOURCE_KINDS, type CaseChart, type CaseNum, type CaseSource, type CaseStudy, type Look, type PageQuote, type SourceKind } from "./types";
import { valueOf } from "./words";

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
/** One line of words: control marks out, spaces folded, no long dash, cut at a word. */
export function words(raw: unknown, max: number): string {
  if (typeof raw !== "string" && typeof raw !== "number") return "";
  // eslint-disable-next-line no-control-regex
  const t = String(raw).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, " ").replace(/\s*\u2014\s*/g, ", ").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return (at > max * 0.6 ? cut.slice(0, at) : cut).trim();
}
/** The same for a longer text: its own lines stay lines. */
export const prose = (raw: unknown, max: number): string => {
  const all = String(typeof raw === "string" ? raw : "").split(/\r?\n/).map((x) => words(x, max)).filter(Boolean);
  return all.length > 1 && all.join("\n").length <= max ? all.join("\n") : words(all.join(" "), max);
};
const uniq = (xs: string[]) => xs.filter((x, i) => x && xs.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);
const PURE_BLANK = /^\[[^\]]*\]$/;
const real = (x: string) => (PURE_BLANK.test(x) ? "" : x);
const list = (raw: unknown, max: number, each: number) => uniq(arr(raw).map((x) => real(words(x, each)))).slice(0, max);
const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi;
const LINK = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;

export const month = (raw: unknown): string => {
  const t = String(raw ?? "").trim();
  return /^(19|20)\d{2}(-(0[1-9]|1[0-2]))?$/.test(t) ? t : "";
};
/** A source, without an address or a link in it. */
export function sourceOf(raw: unknown): CaseSource | undefined {
  const o = obj(raw);
  const kind = String(o.kind ?? "") as SourceKind;
  if (!SOURCE_KINDS.includes(kind)) return undefined;
  const what = words(String(o.what ?? "").replace(EMAIL, "").replace(LINK, ""), L.srcWhat);
  const when = month(o.when ?? o.date);
  return { kind, ...(what ? { what } : {}), ...(when ? { when } : {}) };
}
export function quoteOf(raw: unknown): PageQuote | undefined {
  const o = obj(raw);
  const text = real(words(o.text, L.quote)).replace(/^["“”]+|["“”]+$/g, "").trim();
  if (!text) return undefined;
  const who = (x: unknown) => real(words(String(x ?? "").replace(EMAIL, "").replace(LINK, ""), L.numLabel));
  const src = sourceOf(o.src ?? o.source);
  const where = who(o.where);
  return { text, by: who(o.by), title: who(o.title), ...(where ? { where } : {}), ...(src ? { src } : {}) };
}
function numOf(raw: unknown): CaseNum | null {
  const o = obj(raw);
  const k = real(words(o.k, L.numLabel));
  const before = real(words(o.before, L.num));
  const after = real(words(o.after, L.num));
  const change = real(words(o.change, L.change));
  if (!k || (!before && !after && !change)) return null;
  const src = sourceOf(o.src);
  const on = arr(o.on).slice(0, 2).map(month);
  const [was, when] = [real(words(o.was, L.when)), real(words(o.when, L.when))];
  return { k, before, after, ...(was && before ? { was } : {}), ...(when ? { when } : {}), ...(change && !after ? { change } : {}), ...(src ? { src } : {}), ...(o.noBefore === true && !before ? { noBefore: true as const } : {}), ...(on.length === 2 && (on[0] || on[1]) ? { on: on as [string, string] } : {}) };
}
/** Bars in the order of their dates, or two sides of a whole. Fewer than 2 points is no chart. */
export function chartOf(raw: unknown): CaseChart | undefined {
  const o = obj(raw);
  const kind = o.kind === "share" ? "share" : o.kind === "month" ? "month" : o.kind === "year" ? "year" : null;
  const label = real(words(o.label, L.chartLabel));
  if (!kind || !label) return undefined;
  const src = sourceOf(o.src);
  if (kind === "share") {
    const keys = arr(o.keys).map((x) => words(x, 40)).slice(0, 2);
    const pts = arr(o.points).map(obj).map((p) => ({ l: words(p.l, 20), v: Number(p.v) })).filter((p) => p.l && Number.isFinite(p.v) && p.v >= 0 && p.v <= 100).slice(0, 2);
    if (keys.length < 2 || keys.some((k) => !k) || pts.length < 2) return undefined;
    return { kind, label, keys: keys as [string, string], points: pts.map((p) => ({ l: p.l, t: `${p.v}%`, v: p.v })), ...(src ? { src } : {}) };
  }
  const seen = new Set<string>();
  const pts = arr(o.points)
    .map(obj)
    .map((p) => ({ l: month(p.l), t: real(words(p.t, L.num)) }))
    .filter((p) => p.l.length === (kind === "month" ? 7 : 4) && p.t && valueOf(p.t) !== null && !seen.has(p.l) && !!seen.add(p.l))
    .map((p) => ({ ...p, v: valueOf(p.t)! }))
    .sort((a, b) => a.l.localeCompare(b.l))
    .slice(kind === "month" ? -L.months : -L.years);
  return pts.length < 2 ? undefined : { kind, label, points: pts, ...(src ? { src } : {}) };
}

/** The parts of a change, each kept or left out. A part sent empty (null, "" or []) is taken off: `off` names it. */
export function cleanStudy(raw: Obj): { set: Partial<CaseStudy>; off: (keyof CaseStudy)[] } {
  const set: Partial<CaseStudy> = {};
  const off: (keyof CaseStudy)[] = [];
  const has = (k: string) => Object.prototype.hasOwnProperty.call(raw, k) && raw[k] !== undefined;
  const put = <K extends keyof CaseStudy>(k: K, v: CaseStudy[K] | undefined) => {
    if (!has(k)) return;
    if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) off.push(k);
    else set[k] = v;
  };
  put("does", real(words(raw.does, L.does)));
  put("head", real(words(raw.head, L.head)));
  put("now", real(words(raw.now, L.now)));
  put("wrong", list(raw.wrong, L.wrong, L.clause));
  put("did", list(raw.did, L.did, L.clause));
  if (has("nums")) set.nums = arr(raw.nums).map(numOf).filter((x): x is CaseNum => !!x).slice(0, L.nums);
  put("chart", chartOf(raw.chart));
  put("owned", arr(raw.owned).map(obj).map((x) => ({ name: words(x.name, L.ownedName), detail: words(x.detail, L.ownedDetail) })).filter((x) => x.name).slice(0, L.owned));
  put("steps", arr(raw.steps).map(obj).map((x) => ({ date: month(x.date), what: words(x.what, L.step) })).filter((x) => x.date && x.what).sort((a, b) => a.date.localeCompare(b.date)).slice(0, L.steps));
  put("still", list(raw.still, L.still, L.stillItem));
  put("services", list(raw.services, L.services, L.service));
  put("team", arr(raw.team).map(obj).map((x) => ({ name: words(x.name, L.numLabel), title: words(x.title, L.numLabel) })).filter((x) => x.name).slice(0, L.team));
  put("quote2", quoteOf(raw.quote2));
  put("qsrc", sourceOf(raw.qsrc));
  if (has("look")) set.look = (LOOKS.some((x) => x.k === raw.look) ? raw.look : "full") as Look;
  put("color", PALETTE.some((x) => x.k === raw.color) ? String(raw.color) : undefined);
  if (has("at")) {
    const n = Math.floor(Number(raw.at));
    if (n >= 1 && n <= 7) set.at = n;
    else off.push("at");
  }
  if (has("notes")) {
    if (raw.notes === false) set.notes = false;
    else off.push("notes");
  }
  if (raw.later === true) set.later = true;
  return { set, off };
}
/** A color pair read from a site, or null. */
export const pairOf = (c: unknown, a: unknown) => (isHex(c) && isHex(a) ? { c, a } : null);
