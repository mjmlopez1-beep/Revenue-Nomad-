/**
 * A case study laid out as the public page: before on one side, now on the other, every number to scale from the middle.
 * It is lib/cases/paper.ts's page with more room: the same words, from the same function, with the same rule for a hidden client
 * (every word goes through wordsFor). Nothing is worked out, rounded or added. Pure.
 */
import { datesLong, monthLong, numsOf, band, paperOf, wordsFor, type PaperAsk, type PaperChart, type PaperIn } from "../cases/paper";
import { byName, upperStart, valueOf } from "../cases/words";
import { everyText } from "../evidence/scrub";
import { ownColors, seamColors, type OwnColors, type SeamColors } from "./colors";
import type { Company, Letters, Mark } from "./types";

export interface SeamRow {
  k: string;
  before: string;
  after: string;
  /** The bars' lengths, 0 to 1 of the longer. Null: the two can't be measured against each other, or there is one. */
  bw: number | null;
  aw: number | null;
  /** Its own dates, beside its own numbers. */
  bd?: string;
  ad?: string;
}
export interface Who {
  name: string;
  title: string;
  initials: string;
  photo: string | null;
}
/** The member and their company, the same on every page of theirs. */
export interface Own {
  me: Who & { first: string };
  company: { name: string; logo: Mark | null; dark: Mark | null; site: string } | null;
  letters: Letters;
  colors: OwnColors;
}
export interface SeamDoc extends Own {
  named: boolean;
  client: string;
  logo: string | null;
  head: string;
  role: string;
  /** "for eleven months", "since March 2025". */
  span: string;
  /** Over the two sides. */
  from: string;
  to: string;
  words: [string, string] | null;
  rows: SeamRow[];
  src: string;
  sit: string;
  built: string;
  owned: { name: string; detail: string }[];
  steps: { d: string; what: string }[];
  chart: PaperChart | null;
  still: string[];
  quotes: { text: string; by: string }[];
  facts: { k: string; v: string; href?: string }[];
  team: Who[];
  ink: SeamColors;
}

const COUNT = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const ym = (x: string) => /^(\d{4})-(\d{2})$/.exec(x);
/** Counted from the first month to the last, both in: March 2025 to January 2026 is eleven months. */
export function spanOf(start: string, end: string): string {
  if (/^ongoing$/i.test(end)) return start ? `since ${monthLong(start)}` : "";
  const [a, b] = [ym(start), ym(end)];
  if (!a || !b) return "";
  const n = (Number(b[1]) - Number(a[1])) * 12 + Number(b[2]) - Number(a[2]) + 1;
  if (n < 1) return "";
  if (n < 24) return `for ${n <= 12 ? COUNT[n] : n} ${n === 1 ? "month" : "months"}`;
  return n % 12 === 0 ? `for ${n / 12 <= 12 ? COUNT[n / 12] : n / 12} years` : "";
}
export const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** What a written value counts in: money, a share, or the word after it. Two that differ are never drawn to one scale. */
const unitIn = (v: string) => (/[$€£]/.test(v) ? /[$€£]/.exec(v)![0] : /%/.test(v) ? "%" : (/\d\s*([a-z]{3,})\s*$/i.exec(v)?.[1] ?? "").toLowerCase().replace(/s$/, ""));
export function scaleOf(before: string, after: string): [number, number] | null {
  const [x, y] = [valueOf(before), valueOf(after)];
  if (x === null || y === null || x < 0 || y < 0 || unitIn(before) !== unitIn(after)) return null;
  const m = Math.max(x, y);
  return m > 0 ? [x / m, y / m] : null;
}

export function rowsOf(c: PaperIn, t: (x: string) => string): SeamRow[] {
  return numsOf(c).map((n) => {
    const after = n.change ? t(n.change) : n.after;
    const s = n.before && !n.change ? scaleOf(n.before, n.after) : null;
    const own = n.on && (n.on[0] !== c.start || n.on[1] !== c.end) ? n.on.map(monthLong) : ["", ""];
    return { k: t(n.k), before: n.change ? "" : n.before, after, bw: s ? s[0] : null, aw: s ? s[1] : null, ...(own[0] && n.before ? { bd: own[0] } : {}), ...(own[1] ? { ad: own[1] } : {}) };
  });
}

export interface SeamAsk extends PaperAsk {
  title: string;
  company: Company | null;
}
export function ownOf(o: { me: { name: string; photo?: string | null }; title: string; company: Company | null }): Own {
  const co = o.company && !o.company.solo && o.company.name ? o.company : null;
  const name = o.me.name;
  return {
    me: { name, first: name.trim().split(/\s+/)[0] ?? name, title: o.title, initials: initials(name), photo: o.me.photo ?? null },
    company: co ? { name: co.name, logo: co.logo, dark: co.dark, site: co.site } : null,
    letters: o.company?.letters ?? "modern",
    colors: ownColors(co),
  };
}

export function seamOf(c: PaperIn, o: SeamAsk): SeamDoc {
  const d = paperOf(c, o);
  const { named, t } = wordsFor(c, o);
  const p = c.page ?? {};
  const own = ownOf({ me: o.me, title: o.title, company: o.company });
  const rows = rowsOf(c, t);
  const off = o.off ?? (() => false);
  // Before and after in words: what was wrong first, and what is different now. Only as a pair.
  const was = t(p.wrong?.[0]);
  const now = t(p.now);
  const words: [string, string] | null = d.swap ?? (was && now && was.length <= 90 ? [upperStart(was), upperStart(now)] : null);
  const ends = (x: string) => (/^ongoing$/i.test(x) || !x ? "Now" : monthLong(x));
  const steps = [...(p.steps ?? [])].filter((x) => x.date && x.what).sort((a, b) => a.date.localeCompare(b.date)).map((x) => ({ d: monthLong(x.date), what: t(byName(x.what, d.me.first)) }));
  const site = named ? (c.clientSite ?? "") : "";
  const size = c.size ? `${band(c.size)} people` : c.revenue ? `${band(c.revenue)} in revenue` : "";
  const services = (p.services ?? []).map(t).filter(Boolean);
  // The situation in the page's own words says nothing new when it is the one line over the before side.
  const sit = words && p.wrong?.length === 1 ? "" : d.sit;
  const page: Omit<SeamDoc, keyof Own> = {
    named,
    client: d.client,
    logo: d.logo,
    head: d.head,
    role: d.role,
    span: spanOf(c.start, c.end),
    from: monthLong(c.start) || "Before",
    to: c.start ? ends(c.end) : monthLong(c.end) || "After",
    words,
    rows,
    src: d.src,
    sit,
    built: d.owned.length ? "" : d.built,
    owned: d.owned,
    steps,
    chart: d.chart,
    still: d.still,
    quotes: [d.quote, d.quote2].filter((q): q is { text: string; by: string } => !!q),
    facts: [
      { k: "Client", v: d.does || (named ? c.industry : d.client) },
      ...(size && !(d.does || "").includes(size) ? [{ k: "Size", v: size }] : []),
      ...(site ? [{ k: "Website", v: site, href: `https://${site}` }] : []),
      ...(services.length ? [{ k: services.length > 1 ? "Services" : "Service", v: services.join(", ") }] : []),
      ...(!spanOf(c.start, c.end) && datesLong(c.start, c.end) ? [{ k: "Dates", v: datesLong(c.start, c.end) }] : []),
    ].filter((f) => f.v),
    // Somebody typed with the hidden client's name is left out: half a name is nobody.
    team: (p.team ?? []).filter((x) => x.name && !off(x.name) && t(x.name) === x.name.trim()).map((x) => ({ name: x.name, title: t(x.title), initials: initials(x.name), photo: null })),
    ink: seamColors(d.colors, Math.max(steps.length, 1)),
  };
  // Every word of the page once more, whatever part it is in (lib/cases/paper.ts does the same).
  return { ...own, ...everyText(page, t, ["logo", "ink"]) };
}

/** How wide a number is for each 1 of its size, so it sits in its bar or beside it (app/proof/Seam.tsx). */
export const wideOf = (s: string) => [...s].reduce((n, ch) => n + (ch === "%" ? 0.88 : /[1.,:']/.test(ch) ? 0.4 : ch === " " ? 0.24 : /[MW]/.test(ch) ? 0.86 : /[a-z]/.test(ch) ? 0.52 : 0.6), 0);

/* ---------- what the member does, in one sentence ---------- */

const DOES: Record<string, string> = {
  Sales: "builds sales teams", Marketing: "builds marketing teams", RevOps: "runs revenue operations", "Revenue Operations": "runs revenue operations", "Customer Success": "builds customer success teams",
  Finance: "runs finance", Technology: "leads technology teams", Product: "leads product teams", People: "builds people teams", Operations: "runs operations", Legal: "leads legal work",
};
/** Industry names as they read in a sentence: "SaaS" and "IT" stay, "Health Care" goes lower. */
const inLine = (x: string) => x.split(/(\s+|&)/).map((w) => (/[A-Z].*[A-Z]/.test(w) ? w : w === "&" ? "and" : w.toLowerCase())).join("").replace(/\s+/g, " ").trim();
/**
 * "Vera builds sales teams for energy and health care companies": what Merlin suggests until the member writes their own.
 * `industries`: only of clients whose public page names them (./store.ts).
 */
export function pitchOf(first: string, fn: string, industries: readonly string[]): string {
  const does = DOES[fn] ?? "helps growing companies";
  const all = [...new Set(industries.filter(Boolean).map(inLine))].slice(0, 2);
  // Two of them, or one and its pair: "health care and freight", never "health care and freight and trucking".
  const xs = all.length > 1 ? all.map((x) => (/^oil /.test(x) ? x : x.split(/ (?:and|&) |, /)[0])) : all;
  return `${first} ${does}${xs.length && DOES[fn] ? ` for ${xs.join(" and ")} companies` : ""}`;
}
/** "Talk to Vera about your sales team". */
const ABOUT: Record<string, string> = { Sales: "your sales team", Marketing: "your marketing", RevOps: "your revenue operations", "Revenue Operations": "your revenue operations", "Customer Success": "your customers", Finance: "your finances", Technology: "your technology", Product: "your product", People: "your team", Operations: "your operations", Legal: "your legal work" };
export const askOf = (first: string, fn: string) => `Talk to ${first}${ABOUT[fn] ? ` about ${ABOUT[fn]}` : ""}`;
