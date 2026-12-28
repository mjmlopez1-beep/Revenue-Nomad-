/**
 * Whether one company is like another (RN_LIKE2=1; off by default, and then the older count of shared traits stands). One
 * rule for every place that reads likeness: Lookalikes, the "like your past clients" list, set-up's lookalikes and a
 * company's own page.
 *
 *   weights  who it sells to, what it sells and its industry count most; then the size of its customers, its model and
 *            the functions it hired; then its size and revenue; its region least
 *   a match  the same customers or the same industry, and something else besides. Size, revenue and region alone never are
 *   unknown  what is not on file for either side is left out: never shared, never a miss. It earns nothing, so a company
 *            with less on file stands lower
 *   a miss   takes half its weight back. Two companies whose customers are on file and differ need more in common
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
export function sameWhat(a: string, b: string): boolean {
  const [x, y] = [whatWords(a), new Set(whatWords(b))];
  const few = Math.min(x.length, y.size);
  return few > 0 && x.filter((w) => y.has(w)).length / few > 0.5;
}

const meets = (k: LikeKey, a: readonly string[], b: readonly string[]): boolean => (k === "what" ? a.some((x) => b.some((y) => sameWhat(x, y))) : a.some((x) => b.includes(x)));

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
    if (!p[k].length) continue;
    whole += LIKE_WEIGHTS[k];
    if (!c[k].length) continue;
    if (meets(k, p[k], c[k])) {
      shared.push(k);
      points += LIKE_WEIGHTS[k];
    } else if (k === "industry" && p.industry.some((x) => c.industry.some((y) => sameFamily(x, y)))) {
      near = true;
      points += LIKE_WEIGHTS.industry / 2;
    } else if (k === "sellsTo" && (p.sellsTo.includes(ANY) || c.sellsTo.includes(ANY))) {
      // One sells to everyone, the other to someone: neither the same nor different.
    } else if (k !== "repeat") {
      missed.push(k);
      points -= LIKE_WEIGHTS[k] / 2;
    }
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
  }
  return { shared, missed, near, points, share: whole ? Math.max(0, points) / whole : 0, match };
}

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : (xs[0] ?? ""));
/** Why it is like them, plainly, the weightiest first: "Also sells to Restaurants, same industry and same size". */
export function likeWhy(l: Pick<Likeness, "shared" | "near">, p: LikeFacts, c: LikeFacts): string {
  const both = (k: LikeKey) => c[k].filter((v) => p[k].includes(v));
  const say: Record<LikeKey, () => string> = {
    sellsTo: () => (both("sellsTo").every((v) => v === ANY) ? "also sells to every kind of business" : `also sells to ${both("sellsTo").filter((v) => v !== ANY).join(" and ")}`),
    what: () => `also sells ${c.what[0]}`,
    industry: () => "same industry",
    customerSize: () => "customers of the same size",
    model: () => `also ${both("model")[0]}`,
    team: () => `also bought by ${both("team")[0]} teams`,
    fns: () => `also hired ${both("fns").slice(0, 2).join(" and ")}`,
    employees: () => "same size",
    revenue: () => "same revenue",
    repeat: () => "also a repeat hirer",
    region: () => "same region",
  };
  const parts = LIKE_KEYS.filter((k) => l.shared.includes(k) || (k === "industry" && l.near)).map((k) => (k === "industry" && l.near ? "a related industry" : say[k]()));
  const line = list(parts.slice(0, 3));
  return line.charAt(0).toUpperCase() + line.slice(1);
}
