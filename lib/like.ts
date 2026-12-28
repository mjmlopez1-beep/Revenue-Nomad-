/**
 * Whether one company is like another (RN_LIKE2=1; off by default, and then the older count of shared traits stands). One
 * rule for every place that reads likeness: Lookalikes, the "like your past clients" list, set-up's lookalikes and a
 * company's own page.
 *
 *   weights  who it sells to, what it sells and its industry count most; then the size of its customers, its model and
 *            the functions it hired; then its size and revenue; its region least
 *   a match  the same customers or the same industry, and something else besides, worth 3 points in all once what differs
 *            is taken off. Size, revenue and region alone never are. "Any business" is nobody's shared customer
 *   unknown  what is not on file for either side is left out: never shared, never a miss. It earns nothing, so a company
 *            with less on file stands lower
 *   a miss   takes half its weight back. Two companies whose customers are on file and differ need more in common
 *
 * A client with neither its industry nor its customers on file says nothing this rule can start from: the older count reads
 * it. So does a list saved before the switch (LIKE_RULE below), so no member's list changes under them.
 *
 * Pure, and read in the browser: the flag reaches it as Me.like2.
 */
import { sameFamily } from "./idealClient";

export const like2On = (env: Record<string, string | undefined> = process.env): boolean => /^(1|on|true|yes)$/i.test((env.RN_LIKE2 ?? "").trim());

export type LikeKey = "sellsTo" | "what" | "industry" | "customerSize" | "model" | "team" | "fns" | "employees" | "revenue" | "repeat" | "region";
/** In the order the why line names them. */
export const LIKE_WEIGHTS: Record<LikeKey, number> = { sellsTo: 5, what: 4, industry: 4, customerSize: 2, fns: 2, model: 1.5, team: 1.5, employees: 1, revenue: 1, repeat: 0.5, region: 0.5 };
export const LIKE_KEYS = Object.keys(LIKE_WEIGHTS) as LikeKey[];
/** What must be shared besides the customers or the industry, and how much more when the customers are known to differ. */
const BESIDES = 2;
const OTHER_CUSTOMERS = 2;
/** The points a match needs, once the misses are taken off. */
const LEAST = 3;
/** Among a profile's tokens: made while this rule was on. A list without it was saved before, and keeps the older one. */
export const LIKE_RULE = "k:2";

/** One side: the values on file for each trait. Empty is unknown. "Any business" stands under sellsTo as ANY. */
export type LikeFacts = Record<LikeKey, readonly string[]>;
export const ANY = "any business";
export const NO_FACTS: LikeFacts = { sellsTo: [], what: [], industry: [], customerSize: [], model: [], team: [], fns: [], employees: [], revenue: [], repeat: [], region: [] };

const PLAIN = new Set(
  "and for the of to with in on a an at by or your our its all any other more new best custom modern digital online smart based powered driven led software platform platforms app apps application applications tool tools system systems service services solution solutions product products management managed technology technologies tech company firm business businesses commercial professional support provider providers suite cloud web full".split(" "),
);
/** The words of "what it sells" that say something: "payroll software for restaurants" is payroll and restaurant. */
export function whatWords(v: string): string[] {
  const words = v.toLowerCase().normalize("NFKD").split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !PLAIN.has(w));
  return [...new Set(words.map((w) => w.replace(/(ies)$/, "y").replace(/(ing|ings|es|s)$/, "")).filter((w) => w.length > 2))];
}
/** Words that many different products have in their name: never enough by themselves ("data entry", "data analytics"). */
const VAGUE = new Set(whatWordsOf("data customer client team employee people user information process workflow work online content operations marketing sales business consulting training design"));
function whatWordsOf(v: string): string[] {
  return v.split(" ").flatMap(whatWords);
}
/** The product without whom it is for: "data analytics for hospitals" is data analytics. Whom it is for is another trait. */
const productWords = (v: string) => whatWords(v.split(/\s(?:for|to help|that helps?|used by|built for|made for)\s/i)[0] ?? v);
/** Each product's words, read once: a list compares every company with every client. */
const PRODUCTS = new Map<string, readonly string[]>();
function product(v: string): readonly string[] {
  let had = PRODUCTS.get(v);
  if (!had) {
    if (PRODUCTS.size > 50_000) PRODUCTS.clear();
    PRODUCTS.set(v, (had = productWords(v)));
  }
  return had;
}
/** The same thing sold: at least three in four of the shorter one's words are the other's too, and one of them names a product. */
export function sameWhat(a: string, b: string): boolean {
  const [x, y] = [product(a), product(b)];
  const few = Math.min(x.length, y.length);
  if (!few) return false;
  let both = 0;
  let says = false;
  for (const w of x)
    if (y.includes(w)) {
      both++;
      says ||= !VAGUE.has(w);
    }
  return says && both / few >= 0.75;
}

/** One market, by the pair of industries: read once each. */
const FAMILY = new Map<string, Map<string, boolean>>();
function family(a: string, b: string): boolean {
  let of = FAMILY.get(a);
  if (!of) FAMILY.set(a, (of = new Map()));
  let had = of.get(b);
  if (had === undefined) of.set(b, (had = sameFamily(a, b)));
  return had;
}

/** Customers with a name. */
export const named = (xs: readonly string[]): readonly string[] => (xs.includes(ANY) ? xs.filter((v) => v !== ANY) : xs);
/** The profile has something this rule can start from: an industry, or customers with a name. */
export const starts2 = (p: LikeFacts): boolean => p.industry.length > 0 || named(p.sellsTo).length > 0;

function meets(k: LikeKey, a: readonly string[], b: readonly string[]): boolean {
  if (k === "what") {
    for (const x of a) for (const y of b) if (sameWhat(x, y)) return true;
    return false;
  }
  for (const x of b) if (x !== ANY && a.includes(x)) return true;
  return false;
}
function related(a: readonly string[], b: readonly string[]): boolean {
  for (const x of a) for (const y of b) if (family(x, y)) return true;
  return false;
}
/** A client that sells to any business says nothing of whom its like would sell to. */
const says = (p: LikeFacts, k: LikeKey): boolean => (k === "sellsTo" ? p[k].some((v) => v !== ANY) : p[k].length > 0);
type Met = "shared" | "near" | "missed" | null;
/** One trait of the two sides. Null: unknown to one of them, or neither the same nor different. */
function met(k: LikeKey, p: LikeFacts, c: LikeFacts): Met {
  if (!c[k].length || !says(p, k)) return null;
  if (meets(k, p[k], c[k])) return "shared";
  if (k === "industry" && related(p.industry, c.industry)) return "near";
  // One sells to everyone, the other to someone.
  if (k === "sellsTo" && (p.sellsTo.includes(ANY) || c.sellsTo.includes(ANY))) return null;
  return k === "repeat" ? null : "missed";
}
const worth = (k: LikeKey, m: Met): number => (m === "shared" ? LIKE_WEIGHTS[k] : m === "near" ? LIKE_WEIGHTS[k] / 2 : m === "missed" ? -LIKE_WEIGHTS[k] / 2 : 0);
/** The points of `likeness` alone, for asking which of many clients a company is most like. */
export function likePoints(p: LikeFacts, c: LikeFacts): number {
  let points = 0;
  for (const k of LIKE_KEYS) points += worth(k, met(k, p, c));
  return points;
}

export interface Likeness {
  shared: LikeKey[];
  /** On file for both, and different. */
  missed: LikeKey[];
  /** The industries differ and are one market (SaaS and Enterprise Software). */
  near: boolean;
  points: number;
  /** The share of the profile's whole weight that is shared: unknown traits pull it down. */
  share: number;
  match: boolean;
}

/** How like `p` (a client, or several clients' values together) the company `c` is. */
export function likeness(p: LikeFacts, c: LikeFacts): Likeness {
  const shared: LikeKey[] = [];
  const missed: LikeKey[] = [];
  let near = false;
  let whole = 0;
  let points = 0;
  for (const k of LIKE_KEYS) {
    if (!says(p, k)) continue;
    whole += LIKE_WEIGHTS[k];
    const m = met(k, p, c);
    points += worth(k, m);
    if (m === "shared") shared.push(k);
    else if (m === "missed") missed.push(k);
    else if (m === "near") near = true;
  }
  const has = (k: LikeKey) => shared.includes(k);
  const main: LikeKey | null = has("sellsTo") ? "sellsTo" : has("industry") ? "industry" : near && has("what") ? "what" : null;
  let match = false;
  if (main) {
    const both = [...shared, ...missed].filter((k) => k !== main);
    const solid: LikeKey[] = both.filter((k) => k !== "region" && k !== "repeat");
    const sum = (ks: LikeKey[]) => ks.reduce((n, k) => n + LIKE_WEIGHTS[k], 0);
    // Judged on what both have on file. Region can be the something else only when the two sides share no other fact.
    const got = sum(shared.filter((k) => k !== main && (solid.length ? solid.includes(k) : true)));
    const need = Math.min(BESIDES, sum(solid)) + (missed.includes("sellsTo") ? OTHER_CUSTOMERS : 0);
    // The same thing sold in a related industry: the industry is the something else.
    match = main === "what" ? !missed.includes("sellsTo") : got > 0 && got >= need;
    match &&= points >= LEAST;
  }
  return { shared, missed, near, points, share: whole ? Math.max(0, points) / whole : 0, match };
}

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : (xs[0] ?? ""));
const bothOf = (k: LikeKey, p: LikeFacts, c: LikeFacts) => c[k].filter((v) => p[k].includes(v));
function whyOf(k: LikeKey, p: LikeFacts, c: LikeFacts): string {
  switch (k) {
    case "sellsTo": return `also sells to ${named(bothOf(k, p, c)).join(" and ")}`;
    case "what": return `also sells ${c.what[0]}`;
    case "industry": return "same industry";
    case "customerSize": return "customers of the same size";
    case "model": return `also ${bothOf(k, p, c)[0]}`;
    case "team": return `also bought by ${bothOf(k, p, c)[0]} teams`;
    case "fns": return `also hired ${bothOf(k, p, c).slice(0, 2).join(" and ")}`;
    case "employees": return "same size";
    case "revenue": return "same revenue";
    case "repeat": return "also a repeat hirer";
    case "region": return "same region";
  }
}
/** Why it is like them, plainly, the weightiest first: "Also sells to Restaurants, same industry and same size". */
export function likeWhy(l: Pick<Likeness, "shared" | "near">, p: LikeFacts, c: LikeFacts): string {
  const parts: string[] = [];
  for (const k of LIKE_KEYS) {
    if (k === "industry" && l.near) parts.push("a related industry");
    else if (l.shared.includes(k)) parts.push(whyOf(k, p, c));
    if (parts.length === 3) break;
  }
  const line = list(parts);
  return line.charAt(0).toUpperCase() + line.slice(1);
}
