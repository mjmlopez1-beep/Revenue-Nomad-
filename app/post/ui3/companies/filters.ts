/**
 * What the Companies page (RN_NEED) asks of a whole tab: one kind of signal, industry, size, place, who the member knows, and
 * an order. The server applies it to every company of the tab (lib/list/targets.ts, and targetsModel.ts targetsList), never the
 * page to the 50 it has. Pure: both read these same functions.
 */
import type { CompanyRec } from "@/lib/tableTypes";
import type { RadarKind, RadarSigView } from "@/lib/radar/types";
import type { NewsKind } from "@/lib/news/types";
import { RN_EMPLOYEES } from "@/lib/tableFields";
import { countryOf, regionOf, shown } from "../../model";

/** The kinds of signal, in the chips' order. A company is of one: what its card is about. */
export const SIGS = ["hiring", "gap", "leader", "bought", "market", "launch", "growing", "systems", "fit"] as const;
export type Sig = (typeof SIGS)[number];
const OF_KIND: Partial<Record<RadarKind, Sig>> = {
  role: "hiring", "leader-seat": "hiring", "stale-seat": "hiring", trust: "hiring", "partner-program": "hiring", "member-need": "hiring",
  departure: "gap", seat: "gap", rehire: "gap", gap: "gap", "seat-need": "gap",
  arrival: "leader", "leader-change": "leader",
  "investor-add-on": "bought", "investor-new-company": "bought",
  "sales-build": "growing", "team-build": "growing", "first-seats": "growing", "rapid-hiring": "growing", "first-managers": "growing", headcount: "growing", "gtm-ai": "growing",
  migration: "systems",
};
/** News on the company's own site. An end date or job cuts are a reason of no kind above. */
const OF_NEWS: Partial<Record<NewsKind, Sig>> = { joined: "bought", market: "market", site: "growing", launch: "launch" };
/**
 * `role`: the card is about an open role in the member's function. `opp`: it is one of their Opportunities, so it is there for
 * something: with no signal of its own that is the fit and the way in. So the kinds add up to the tab. Null: nothing there.
 */
export const sigOf = (role: boolean, said: Pick<RadarSigView, "kind" | "say"> | null | undefined, opp: boolean): Sig | null => (role ? "hiring" : (said && !said.say?.vague && (said.say?.news ? OF_NEWS[said.say.news] : OF_KIND[said.kind])) || (opp ? "fit" : null));

export const KNOWS = ["there", "frac", "none"] as const;
/** there: somebody the member knows works there. frac: a fractional they know does. none: no way in on file. */
export type Knows = (typeof KNOWS)[number];
/** What a company's ways in say of who is there now (lib/paths/find.ts `at`). */
export const AT_WORK = 1;
export const AT_SEAT = 2;
export const ORDERS = ["fit", "date", "name", "people", "industry", "place"] as const;
export type Order = (typeof ORDERS)[number];
export type CoFilters = {
  sig?: Sig;
  industry?: string[];
  size?: string[];
  place?: string[];
  know?: Knows;
  /** Left out: the tab's own order. */
  sort?: Order;
  /** The other way round. */
  rev?: true;
};

const PICKS = 40;
const words = (v: unknown, ok?: readonly string[]): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x && x.length <= 80 && (!ok || ok.includes(x))))].sort().slice(0, PICKS) : [];
/** The filters as text says them, each part kept only when it is one the page has. */
export function coFilters(raw: unknown): CoFilters {
  let x = raw;
  if (typeof x === "string") {
    try {
      x = JSON.parse(x);
    } catch {
      x = null;
    }
  }
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const one = <T extends string>(v: unknown, of: readonly T[]) => of.find((k) => k === v);
  const sig = one(o.sig, SIGS);
  const know = one(o.know, KNOWS);
  const sort = one(o.sort, ORDERS);
  const industry = words(o.industry);
  const size = words(o.size, RN_EMPLOYEES);
  const place = words(o.place);
  return {
    ...(sig ? { sig } : {}), ...(industry.length ? { industry } : {}), ...(size.length ? { size } : {}), ...(place.length ? { place } : {}), ...(know ? { know } : {}),
    ...(sort ? { sort, ...(o.rev === true ? { rev: true as const } : {}) } : {}),
  };
}
/** Something narrows the tab (an order never does). */
export const narrows = (f: CoFilters | undefined): boolean => !!f && !!(f.sig || f.industry || f.size || f.place || f.know);

export interface CoFacts {
  industry: string | null;
  size: string | null;
  region: string | null;
  country: string | null;
}
const factsOf = new WeakMap<CompanyRec, CoFacts>();
/** What the filters read of a record: only what this member sees on it. */
export function coFactsOf(c: CompanyRec): CoFacts {
  let f = factsOf.get(c);
  if (!f) factsOf.set(c, (f = { industry: shown(c.cells.industry), size: shown(c.cells.employees), region: regionOf(c), country: countryOf(c) }));
  return f;
}
/** All but the signal: the chips count what the other filters leave. `at`: who is there now, of the people the member knows. */
export function passesFacts(f: CoFilters, x: CoFacts, way: boolean, at: number): boolean {
  if (f.industry && !f.industry.includes(x.industry ?? "")) return false;
  if (f.size && !f.size.includes(x.size ?? "")) return false;
  if (f.place && !f.place.includes(x.region ?? "") && !f.place.includes(x.country ?? "")) return false;
  return !f.know || (f.know === "none" ? !way : !!(at & (f.know === "frac" ? AT_SEAT : AT_WORK | AT_SEAT)));
}
/**
 * The day of what the card is about (YYYY-MM-DD, "" for none), on the row and for the order by date: its open role's day (the member's
 * own function first), else its signal's. `fits`: the card says who they know there, and nothing dated.
 */
export const dayOf = (x: { hire: boolean; since: string | null | undefined; said: Pick<RadarSigView, "at"> | null | undefined; fits: boolean }): string =>
  ((x.hire ? x.since : x.said ? x.said.at : x.fits ? null : x.since) ?? "").slice(0, 10);

/** Fits this near each other are as good as one another: the same band, and at most one fact apart (lib/idealClient.ts fitOrder). */
export const CLOSE_FIT = 150;
/** Of one kind of signal in a row, while another kind is close behind. */
export const IN_A_ROW = 2;
/**
 * Best fit first, without a screen of one kind: after two of a kind the best of another kind goes next, when its fit is close. The first
 * with something dated leads, a fit alone only when there is nothing else (the big card). The same rows, each once, in one order for the
 * cards and the table. `xs` comes best first.
 */
export function mixed<T>(all: readonly T[], sig: (x: T) => Sig | null, fit: (x: T) => number, rank?: (x: T) => number): T[] {
  if (!rank) return mixedOne(all, sig, fit);
  // Ranked by Merlin's picks (lib/picks): only companies of the same rank take turns. `all` comes in that order.
  const out: T[] = [];
  for (let k = 0; k < all.length; ) {
    let j = k + 1;
    while (j < all.length && rank(all[j]) === rank(all[k])) j++;
    out.push(...(j - k > 1 ? mixedOne(all.slice(k, j), sig, fit) : [all[k]]));
    k = j;
  }
  return out;
}
function mixedOne<T>(xs: readonly T[], sig: (x: T) => Sig | null, fit: (x: T) => number): T[] {
  const lines = new Map<Sig | null, { of: number[]; at: number }>();
  xs.forEach((x, k) => {
    const s = sig(x);
    const l = lines.get(s);
    if (l) l.of.push(k);
    else lines.set(s, { of: [k], at: 0 });
  });
  const first = xs.findIndex((x) => ((s) => !!s && s !== "fit")(sig(x)));
  const out: T[] = [];
  let last: Sig | null | undefined;
  let run = 0;
  const take = (s: Sig | null) => {
    const l = lines.get(s)!;
    out.push(xs[l.of[l.at++]]);
    if (l.at === l.of.length) lines.delete(s);
    run = s === last ? run + 1 : 1;
    last = s;
  };
  if (first >= 0) take(sig(xs[first]));
  while (out.length < xs.length) {
    let best: [Sig | null, number] | null = null;
    let other: [Sig | null, number] | null = null;
    for (const [s, l] of lines) {
      const k = l.of[l.at];
      if (!best || k < best[1]) best = [s, k];
      if (s !== last && (!other || k < other[1])) other = [s, k];
    }
    const swap = best![0] === last && run >= IN_A_ROW && !!other && fit(xs[best![1]]) - fit(xs[other[1]]) <= CLOSE_FIT;
    take((swap ? other! : best!)[0]);
  }
  return out;
}

const placeSay = (x: CoFacts) => x.region ?? x.country;
/** An order's test on what two companies have, or null for one the caller knows (fit, name). What is not on file comes last, either way round. */
export function byOrder<T>(sort: Order, rev: boolean, get: { day: (x: T) => string; facts: (x: T) => CoFacts }): ((a: T, b: T) => number) | null {
  const by = (of: (x: T) => string | null, cmp: (x: string, y: string) => number) => (a: T, b: T) => {
    const x = of(a);
    const y = of(b);
    return x === y ? 0 : !x ? 1 : !y ? -1 : (rev ? -1 : 1) * cmp(x, y);
  };
  const az = (x: string, y: string) => x.localeCompare(y);
  switch (sort) {
    case "date":
      return by(get.day, (x, y) => (x < y ? 1 : -1));
    case "people":
      return by((x) => get.facts(x).size, (x, y) => RN_EMPLOYEES.indexOf(y) - RN_EMPLOYEES.indexOf(x));
    case "industry":
      return by((x) => get.facts(x).industry, az);
    case "place":
      return by((x) => placeSay(get.facts(x)), az);
    default:
      return null;
  }
}

/** What each filter offers on a tab: only what its companies have, the most common first (sizes in their order). No counts: a tab of every company would say how many Merlin holds. */
export interface CoChoices {
  industry: string[];
  size: string[];
  place: string[];
}
export function choicesOf(all: Iterable<CoFacts>): CoChoices {
  const n = { industry: new Map<string, number>(), size: new Map<string, number>(), region: new Map<string, number>(), country: new Map<string, number>() };
  const add = (m: Map<string, number>, v: string | null) => void (v && m.set(v, (m.get(v) ?? 0) + 1));
  for (const x of all) {
    add(n.industry, x.industry);
    add(n.size, x.size);
    add(n.region, x.region);
    add(n.country, x.country);
  }
  const most = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
  return { industry: most(n.industry), size: RN_EMPLOYEES.filter((x) => n.size.has(x)), place: [...new Set([...most(n.country), ...most(n.region)])] };
}
