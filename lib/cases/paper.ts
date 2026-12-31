/**
 * The two-page case study as facts to lay out: one function, read by the page a buyer opens, the PDF, the block in a proposal,
 * the member's check and the interview's "Your page so far". So all of them are one page, and one rule hides a client.
 *
 * Every line is what the member (or their own Claude or ChatGPT, checked by the member) said, joined by the fixed rules of
 * ./words.ts. A part with nothing in it is left out. No number is worked out, rounded or added.
 *
 * Hidden: every word goes through `t` (the client's name and website scrubbed), what the client does gives way to its industry
 * and size, the logo and the client's color are gone, and nobody is named. Pure: no outside package.
 */
import { labelOut } from "../evidence/label";
import { everyText, peopleOf, scrubClient, spellingsOf } from "../evidence/scrub";
import { monthWords, withUnit, type EvidenceCase } from "../evidence/types";
import { nameMayShow } from "../california";
import { colorsFrom, paletteColors, type PaperColors } from "./color";
import { doneLine, oneDated, pairsOf, resultOf, resultsIn, roleOf, type Built } from "./read";
import type { CaseSource, CaseStudy, Look, PageQuote } from "./types";
import { builtOf, byName, changeWords, joinAnd, lowerStart, situationOf, upperStart } from "./words";

export type PaperIn = Pick<EvidenceCase, "clientNamed" | "clientName" | "clientSite" | "clientWas" | "clientLabel" | "title" | "role" | "start" | "end" | "industry" | "revenue" | "size" | "answers" | "outcomes" | "took" | "quote"> & { page?: CaseStudy };

/** Who made it, as the page shows them. */
export interface PaperMe {
  name: string;
  /** At the top of the page and its foot. */
  email?: string;
  photo?: string;
}
export interface PaperNum {
  k: string;
  before: string;
  after: string;
  /** Only the change is known: "up 45%". */
  change?: string;
  /** When the before was ("in late June"), and the after ("by Nov 28, 2022") or the whole stretch ("Q1 to Q3 2026"): beside the number, never as one. */
  was?: string;
  when?: string;
}
export interface PaperChart {
  kind: "bars" | "share";
  title: string;
  /** l: as shown under the bar. p: its height (0 to 1), or the first side's share (0 to 100). on: since the member started. */
  rows: { l: string; t: string; p: number; on: boolean }[];
  keys?: [string, string];
  /** Where the member's work starts: the bar's index and the words under it. */
  at?: number;
  mark?: string;
}
export interface PaperDoc {
  look: Look;
  colors: PaperColors;
  client: string;
  named: boolean;
  logo: string | null;
  does: string;
  role: string;
  /** "March to September 2025". */
  dates: string;
  head: string;
  nums: PaperNum[];
  swap: [string, string] | null;
  chart: PaperChart | null;
  sit: string;
  built: string;
  /** What they built, when it was written as short labels with a sentence each: up to six here, the rest on page 2. */
  list: Built[];
  more: Built[];
  quote: { text: string; by: string } | null;
  src: string;
  owned: { name: string; detail: string }[];
  steps: { d: string; what: string }[];
  quote2: { text: string; by: string } | null;
  still: string[];
  me: { name: string; first: string; initials: string; email: string; photo: string | null };
  pages: 1 | 2;
}

const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ym = (m: string) => /^(\d{4})(?:-(\d{2}))?$/.exec(m ?? "");
/** "March 2025", "2024". */
export const monthLong = (m: string): string => {
  const x = ym(m);
  return !x ? "" : x[2] ? `${LONG_MONTHS[Number(x[2]) - 1]} ${x[1]}` : x[1];
};
/** "March to September 2025", "November 2024 to March 2025", "Since March 2025", "2022". */
export function datesLong(start: string, end: string): string {
  const a = ym(start);
  const b = ym(end);
  if (a && /^ongoing$/i.test(end)) return `Since ${monthLong(start)}`;
  if (a && b) {
    if (start === end) return monthLong(start);
    return a[1] === b[1] && a[2] && b[2] ? `${LONG_MONTHS[Number(a[2]) - 1]} to ${monthLong(end)}` : `${monthLong(start)} to ${monthLong(end)}`;
  }
  return monthLong(a ? start : end);
}
export const possess = (n: string): string => `${n}${/s$/i.test(n) && /\s/.test(n) ? "’" : "’s"}`;
const firstOf = (n: string) => n.trim().split(/\s+/)[0] ?? "";
const quoteless = (x: string) => x.trim().replace(/^["“”]+|["“”]+$/g, "").trim();
export const band = (x: string) => x.replace(/\s*[–-]\s*(?=[$\d])/, " to ");
const NO_LABEL = "A client company";
/** "A freight carrier" out of "A freight carrier, $20M to $50M". */
export const shortLabel = (label: string) => label.split(/,\s+(?=(?:over|under|about|\$|\d))/i)[0].trim() || NO_LABEL;

/** Who said it, as a reader may see it: named only while the client is, and never someone in California. */
function byOf(q: { by: string; title: string; where?: string }, named: boolean, off: (name: string) => boolean): string {
  const by = q.by.trim();
  const title = q.title.trim();
  if (named && by && !off(by) && nameMayShow({ location: q.where ?? "" })) return title ? `${by}, ${title}` : by;
  return title ? upperStart(title.replace(/^the\s+/i, "")) : "";
}

const come = (labels: string[]) => (labels.length > 1 || (/s$/i.test(labels[0]) && !/ss$/i.test(labels[0])) ? "come" : "comes");
/** Where every figure comes from, one short statement for each place. A guess always says so. */
export function sourceLine(figs: { k: string; src?: CaseSource }[], client: string, first: string): string {
  const groups = new Map<string, string[]>();
  let said = false;
  const from = (s: CaseSource | undefined): string => {
    if (s?.kind === "crm" || s?.kind === "books") {
      const who = said ? "its" : possess(client);
      said = true;
      return `${who} ${s.kind === "crm" ? "CRM" : "books"}`;
    }
    if (s?.kind === "report") return `a report ${first} ran`;
    if (s?.kind === "estimate") return `${possess(first)} best estimate`;
    return s ? `${possess(first)} own records` : first;
  };
  const kept = new Map<string, string>();
  for (const f of figs) {
    const id = f.src ? (["chat", "file", "email", "member"].includes(f.src.kind) ? "own" : f.src.kind) : "";
    if (!kept.has(id)) kept.set(id, from(f.src));
    const w = kept.get(id)!;
    const l = groups.get(w) ?? [];
    if (!l.some((x) => x.toLowerCase() === f.k.toLowerCase())) l.push(f.k);
    groups.set(w, l);
  }
  const parts = [...groups].map(([w, ls]) => `${joinAnd(ls.map((x) => lowerStart(x)))} ${come(ls)} from ${w}`);
  return parts.map((x) => `${upperStart(x)}.`).join(" ");
}

/** A case's numbers as its page shows them, units on. Old cases have them in `outcomes`. */
export function numsOf(c: Pick<PaperIn, "outcomes" | "page" | "answers">): (PaperNum & { src?: CaseSource; on?: [string, string] })[] {
  if (c.page?.nums) return c.page.nums.filter((n) => n.k && (n.after || n.change)).flatMap((n) => ((r) => (r ? [{ ...r, ...(n.src ? { src: n.src } : {}), ...(n.on ? { on: n.on } : {}) }] : []))(resultOf(n)));
  const had = c.outcomes.filter((o) => o.k && (o.after || o.before));
  return (had.length ? had.flatMap((o) => resultOf(o) ?? []) : resultsIn(c.answers.numbers)).slice(0, 3);
}

/** "Hours to a quote" and "4" as a sentence: "Quotes go out in 4 hours". A time Merlin has no sentence for reads "4 hours to first reply". */
const TIMES: Readonly<Record<string, string>> = {
  "to a quote": "Quotes go out", "to quote": "Quotes go out", "to send a quote": "Quotes go out", "to close": "Deals close", "to make the report": "The report is ready", "to answer a lead": "Leads get an answer",
  "to set up a client": "New clients are set up", "to answer a ticket": "Tickets get an answer", "to close the books": "The books close", "to get paid": "Invoices are paid", "to release a change": "Changes go live",
  "to fix an outage": "Outages are fixed", "to fill a job": "Jobs are filled", "to sign a contract": "Contracts are signed",
};
export function timeHead(k: string, after: string): string {
  const m = /^(minutes|hours|days|weeks|months) (to .+)$/i.exec(k.trim());
  const v = /^(\d[\d.,]*)(?:\s+(?:minute|hour|day|week|month)s?)?$/i.exec(after.trim())?.[1];
  if (!m || !v) return "";
  const long = `${v} ${v === "1" ? m[1].toLowerCase().slice(0, -1) : m[1].toLowerCase()}`;
  const s = TIMES[m[2].toLowerCase()];
  return s ? `${s} in ${long}` : `${long} ${m[2]}`;
}

/** The headline from the case's own facts, when the member wrote none. */
export function headOf(o: { client: string; nums: PaperNum[]; now: string; role: string; /** What was done, in the member's own words: it leads when nothing was counted. */ done?: string; keep?: string[]; /** The client's name is not on the page: the number says it alone. */ hidden?: boolean }): string {
  const n = o.nums.find((x) => !oneDated(x));
  const mid = (x: string) => lowerStart(x, o.keep);
  if (n) {
    // "Quarterly sales value up 33.5%", with "Q1 to Q3 2026" under the number.
    if (n.change && n.when) return `${upperStart(n.k)} ${lowerStart(n.change)}`;
    const only = n.change || n.before ? "" : timeHead(n.k, n.after);
    if (only) return o.hidden ? only : `${only} at ${o.client}`;
    const who = o.hidden ? upperStart(n.k) : `${possess(o.client)} ${mid(n.k)}`;
    return n.change ? `${who} ${changeWords(n.change)}` : n.before ? `${who} went from ${n.before} to ${n.after}` : `${who} came to ${n.after}`;
  }
  if (o.now) return o.hidden ? upperStart(o.now) : `${upperStart(o.now)} at ${/^An? /.test(o.client) ? lowerStart(o.client) : o.client}`;
  if (o.done) return o.done;
  if (o.role && o.client === NO_LABEL) return o.role;
  return o.role ? `${o.role} at ${/^An? /.test(o.client) ? lowerStart(o.client) : o.client}` : `The work at ${/^An? /.test(o.client) ? lowerStart(o.client) : o.client}`;
}

/** What an old case's headline says when it has no number to lead with: its own words about the result, else about the work. "": none is short enough, and Merlin asks for a line. */
export const doneOf = (c: Pick<PaperIn, "answers" | "page">): string => (c.page?.did?.length ? upperStart(builtOf([c.page.did[0]], "")).replace(/\.$/, "") : (/\d/.test(c.answers.numbers) && doneLine(c.answers.numbers)) || doneLine(c.answers.did));
/** The page leads with the member's title because nothing on it says what was done: one line from them would. */
export const wantsHead = (c: PaperIn): boolean => !numsOf(c).length && !c.page?.now && !ownHead(c) && !doneOf(c);
/** An old case with no number to lead with keeps the title it was given as its headline, unless that title only says the member's role again. */
export const ownHead = (c: PaperIn): string => {
  const own = c.page?.head || (!c.page && c.title && !numsOf(c).length && !/ seat, |^(?:Fractional|Interim)\b/i.test(c.title) && !(c.role && c.title.toLowerCase().startsWith(c.role.toLowerCase())) ? c.title : "");
  const flat = (x: string) => x.replace(/\s+/g, " ").replace(/[.\s]+$/, "").trim().toLowerCase();
  // "… went from Q1 to Q3 2026" was put together by Merlin from the saved parts, not written by anyone.
  const joined = [...c.outcomes, ...(c.page?.nums ?? [])].some((o) => o.before && flat(own) === flat(`${o.k} went from ${withUnit(o.before, o.unit)} to ${withUnit(o.after, o.unit)}`));
  return joined ? "" : own;
};

function chartOf(c: PaperIn, first: string, t: (x: string) => string): PaperChart | null {
  const ch = c.page?.chart;
  if (!ch || ch.points.length < 2) return null;
  if (ch.kind === "share") {
    const keys = (ch.keys ?? ["", ""]).map(t) as [string, string];
    return { kind: "share", title: t(ch.label), rows: ch.points.map((p) => ({ l: p.l, t: p.t, p: Math.max(0, Math.min(100, p.v)), on: true })), keys };
  }
  const max = Math.max(...ch.points.map((p) => Math.abs(p.v)), 0) || 1;
  const s = c.start.slice(0, ch.kind === "month" ? 7 : 4);
  const at = s.length === (ch.kind === "month" ? 7 : 4) ? ch.points.findIndex((p) => p.l >= s) : -1;
  // The start falls before the first bar or after the last: there is no "before" to mark.
  const marked = at > 0 || (at === 0 && ch.points[0].l === s);
  return {
    kind: "bars",
    title: t(ch.label),
    rows: ch.points.map((p, i) => ({ l: ch.kind === "month" ? monthWords(p.l).split(" ")[0] : p.l, t: p.t, p: Math.max(0.02, Math.abs(p.v) / max), on: !marked || i >= at })),
    ...(marked ? { at, mark: `${first} starts, ${monthLong(c.start)}` } : {}),
  };
}

export interface PaperAsk {
  me: PaperMe;
  /** The client's name shows. A link can hide it on one page. */
  named?: boolean;
  /** Words without whoever's name may not be printed (lib/evidence/printed.ts), and whether this name is one of them. */
  say?: (x: string) => string;
  off?: (name: string) => boolean;
}

/** Whether the client shows by name here, and the one way any word of a case reaches a page: without a hidden client, and without whoever's name may not be printed. */
export function wordsFor(c: Pick<EvidenceCase, "clientNamed" | "clientName" | "clientSite" | "clientWas"> & Partial<Pick<EvidenceCase, "quote" | "page">>, o: Pick<PaperAsk, "named" | "say"> & { me?: { name: string } }): { named: boolean; t: (x: string | undefined) => string } {
  const named = (o.named ?? c.clientNamed) && !!c.clientName;
  const spell = named ? [] : spellingsOf(c);
  const shows = { own: [o.me?.name ?? ""], people: peopleOf(c) };
  const say = o.say ?? ((x: string) => x);
  return { named, t: (x) => say(named ? (x ?? "") : scrubClient(x ?? "", spell, "the client", shows)).trim() };
}

/** How many labels "What <first> built" holds on page 1. */
export const BUILT_SHOWN = 6;
/** The page's own parts and the member's, which say nothing of the client. A client who shows is written as the member wrote them. */
const PAPER_OWN = ["look", "colors", "logo", "me"];
/** One case, laid out. */
export function paperOf(c: PaperIn, o: PaperAsk): PaperDoc {
  const p = c.page ?? {};
  const { named, t } = wordsFor(c, o);
  const first = firstOf(o.me.name) || "They";
  const client = named ? c.clientName! : shortLabel(labelOut(c));
  const keep = [first, ...(named ? [c.clientName!] : [])];
  const off = o.off ?? (() => false);
  const q = (x: PageQuote | EvidenceCase["quote"] | undefined) => (x?.text.trim() ? { text: t(quoteless(x.text)), by: t(byOf(x, named, off)) } : null);
  const nums = numsOf(c).map((n) => ({ ...n, k: t(n.k), ...(n.change ? { change: t(n.change) } : {}), ...(n.was ? { was: t(n.was) } : {}), ...(n.when ? { when: t(n.when) } : {}) }));
  const now = nums.length ? "" : t(p.now);
  const sit = p.wrong?.length ? t(situationOf(p.wrong)) : t(c.answers.problem);
  const built = p.did?.length ? t(builtOf(p.did, first)) : t(c.answers.did);
  const all = p.did?.length ? [] : (pairsOf(c.answers.did) ?? []).map((x) => ({ name: t(x.name), detail: t(x.detail) }));
  const [list, more] = [all.slice(0, BUILT_SHOWN), all.slice(BUILT_SHOWN)];
  const chart = chartOf(c, first, t);
  const owned = (p.owned ?? []).filter((x) => x.name).map((x) => ({ name: t(x.name), detail: t(x.detail) }));
  const steps = [...(p.steps ?? [])].filter((x) => x.date && x.what).sort((a, b) => a.date.localeCompare(b.date)).map((x) => ({ d: monthWords(x.date), what: t(byName(x.what, first)) }));
  const still = (p.still ?? []).filter(Boolean).map((x) => t(byName(x, first)));
  const quote2 = q(p.quote2);
  // Industry and size say what a hidden client is, never its own line about itself.
  const size = c.revenue ? `${band(c.revenue)} in revenue` : c.size ? `${band(c.size)} people` : "";
  const facts = [c.industry, size].filter(Boolean).join(", ");
  const does = named ? t(p.does) || facts : facts;
  const own = ownHead(c);
  const doc: PaperDoc = {
    look: p.look ?? "full",
    colors: named && p.brand?.c && !p.color ? colorsFrom(p.brand.c, p.brand.a) : paletteColors(p.color),
    client,
    named,
    logo: named ? (p.brand?.logo ?? null) : null,
    does,
    role: t(p.titled ? c.role : roleOf(c.role)),
    dates: datesLong(c.start, c.end),
    head: t(own) || t(headOf({ client, nums, now, role: p.titled ? c.role : roleOf(c.role), done: doneOf(c), keep, hidden: !named })),
    nums: nums.map(({ src: _s, on: _o, ...n }) => n),
    swap: now ? [upperStart(t(p.wrong?.[0] ?? "")) || upperStart(t(c.answers.problem)), upperStart(now)] : null,
    chart,
    sit,
    built,
    list,
    more,
    quote: q(c.quote),
    src: t(sourceLine([...nums, ...(chart ? [{ k: chart.title, src: p.chart?.src }] : [])], named ? client : "the client", first)),
    owned,
    steps,
    quote2,
    still,
    me: { name: o.me.name, first, initials: o.me.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?", email: o.me.email ?? "", photo: o.me.photo ?? null },
    pages: more.length || owned.length || steps.length || quote2 || still.length ? 2 : 1,
  };
  if (doc.swap && (!doc.swap[0] || doc.swap[0].length > 90)) doc.swap = null;
  // Last of all, every word on it once more: a bar's label, a figure with words in it, and whatever is added to this page later.
  return everyText(doc, t, PAPER_OWN);
}

/** What a proposal shows of it: one block (app/c/Paper.tsx PaperBlock). */
export type PaperBlockData = Pick<PaperDoc, "client" | "logo" | "role" | "head" | "nums" | "quote" | "colors">;

/** The headline of page 2: "The work at Dunmere Freight". */
export const workAt = (d: Pick<PaperDoc, "client">) => d.client === NO_LABEL ? "The work in detail" : `The work at ${/^An? /.test(d.client) ? lowerStart(d.client) : d.client}`;
