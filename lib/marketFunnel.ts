/**
 * Your market in four numbers (owner, Dec 21, 2026, mockups B1 and B2): one set of companies, each number a set of ids,
 * so every number on Home is the count of the very list its "Show all" opens (owner retest, Dec 21, 2026).
 *
 *   Match most of your ideal client   Companies' own "match most of your ideal client" (targetsModel.ts isGoodFit over
 *                                     the member's companies, never their own, never one they hid): the same count, under
 *                                     the same words, as Companies' "Who fits my ideal client?" (counts.ideal)
 *   Likely to need you                of those, a company that hired a fractional in the member's function before, hired a
 *                                     function that usually comes before them, or shows a signal now
 *   Matches with a signal now         of those, a company in the member's Crystal Ball now (a signal or an open role). Not
 *                                     Crystal Ball's own count, which is every company with an early signal, fit or not
 *   Moves today                       today's moves, the one list Home, Needs you today and Crystal Ball read
 *                                     (app/post/ui3/marketData.ts todayMoveIds), never filtered again here
 *
 * Set-up's count (targetFits) is a different test with its own words ("fit your ideal client"): it stays for set-up.
 *
 * Pure: no I/O, relative imports only.
 */
import { icpIsBlank, type FitFacts } from "./idealClient";
import { minFitOk } from "./fitFloor";
import type { Icp } from "./tableTypes";

/** Set-up's fit (the first three's minimum fit, lib/fitFloor.ts): never with no ideal client (nothing to fit). */
export const targetFits = (icp: Icp | null | undefined, facts: FitFacts): boolean => !icpIsBlank(icp) && minFitOk(icp, facts);

export interface FunnelCo {
  id: string;
  facts: FitFacts;
  /**
   * Matches most of the ideal client as Companies counts it (targetsModel.ts isGoodFit, not the member's own). When left
   * out, set-up's targetFits decides (a caller without Companies' rows).
   */
  fit?: boolean;
  /** The member's own client or seat: never counted. */
  own?: boolean;
  /** Hidden from the member's lists (Hide this): never counted, as Companies leaves it out. */
  hidden?: boolean;
  /** Hired a fractional in the member's function before (a seat on file, not the member's). */
  hiredFn?: boolean;
  /** Hired a function that usually comes before the member's (their "Usually hired before you"). */
  hiredBefore?: boolean;
  /** In the member's Crystal Ball now: a signal or an open role. */
  signal?: boolean;
}

export type FunnelKey = "target" | "likely" | "active" | "moves";
export const FUNNEL_KEYS: readonly FunnelKey[] = ["target", "likely", "active", "moves"];
export const FUNNEL_WORDS: Record<FunnelKey, string> = { target: "Match most of your ideal client", likely: "Likely to need you", active: "Matches with a signal now", moves: "Moves today" };

/** Why a likely company made the list (the drill-down's chips). */
export type WhyKey = "hiredFn" | "hiredBefore" | "signal";
export const WHY_KEYS: readonly WhyKey[] = ["hiredFn", "hiredBefore", "signal"];

export interface Funnel {
  target: string[];
  likely: string[];
  active: string[];
  moves: string[];
  /** Why each likely company made the list, for the drill-down's chips. A company can count under more than one. */
  why: Record<WhyKey, number>;
  /** The likely companies under each reason, in the funnel's order: each chip's count is the length of its list. */
  whyIds: Record<WhyKey, string[]>;
}

/** The four sets. `moveIds`: today's moves, best first, as every surface reads them (kept as given, duplicates gone). */
export function funnelOf(icp: Icp | null | undefined, cos: readonly FunnelCo[], moveIds: readonly string[] = []): Funnel {
  const seen = new Set<string>();
  const target: FunnelCo[] = [];
  for (const c of cos) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    if (c.own || c.hidden) continue;
    if (c.fit === undefined ? targetFits(icp, c.facts) : c.fit && !icpIsBlank(icp)) target.push(c);
  }
  const likely = target.filter((c) => c.hiredFn || c.hiredBefore || c.signal);
  const active = likely.filter((c) => c.signal);
  const whyIds = { hiredFn: likely.filter((c) => c.hiredFn).map((c) => c.id), hiredBefore: likely.filter((c) => c.hiredBefore).map((c) => c.id), signal: active.map((c) => c.id) };
  return {
    target: target.map((c) => c.id),
    likely: likely.map((c) => c.id),
    active: active.map((c) => c.id),
    moves: [...new Set(moveIds)],
    why: { hiredFn: whyIds.hiredFn.length, hiredBefore: whyIds.hiredBefore.length, signal: whyIds.signal.length },
    whyIds,
  };
}

/** One number's set: a row of Your market, or a likely company's reason. What its drill-down lists and its "Show all" opens. */
export type MarketPick = { at: FunnelKey; why?: WhyKey | null };
export const MARKET_KEYS = FUNNEL_KEYS;

export function marketIds(f: Funnel, p: MarketPick): string[] {
  return p.at === "likely" && p.why ? f.whyIds[p.why] : f[p.at];
}

/**
 * The one order for a set (owner retest, Dec 21, 2026: the drill-down's first company read "5 of 7" on its own page):
 * today's moves first in their order, then a signal now, then the rest in the funnel's order. The drill-down, Companies'
 * list and the company page's "N of M" all read this.
 */
export function marketOrder(f: Funnel, ids: readonly string[]): string[] {
  const move = new Map(f.moves.map((id, k) => [id, k] as const));
  const active = new Set(f.active);
  return ids
    .map((id, k) => ({ id, k }))
    .sort((a, b) => (move.get(a.id) ?? 1e9) - (move.get(b.id) ?? 1e9) || Number(active.has(b.id)) - Number(active.has(a.id)) || a.k - b.k)
    .map((x) => x.id);
}

const n = (v: number) => v.toLocaleString("en-US");

/** The words for one set, as its drill-down's headline and Companies' heading say them: "243 companies likely to need you". */
export function marketWords(p: MarketPick, count: number, fn?: string | null): string {
  const cos = count === 1 ? "company" : "companies";
  if (p.at === "moves") return `${n(count)} ${count === 1 ? "move" : "moves"} today`;
  if (p.at === "target") return `${n(count)} ${count === 1 ? "company matches" : "companies match"} most of your ideal client`;
  if (p.at === "active") return `${n(count)} ${count === 1 ? "match" : "matches"} with a signal now`;
  if (p.why === "hiredFn") return `${n(count)} likely ${cos}: hired fractional ${fn ?? "talent"} before`;
  if (p.why === "hiredBefore") return `${n(count)} likely ${cos}: hired who comes before you`;
  if (p.why === "signal") return `${n(count)} likely ${cos}: a signal now`;
  return `${n(count)} ${cos} likely to need you`;
}

/** B1's headline: "3 moves today, from 926 companies that match most of your ideal client". */
export function funnelHead(f: Pick<Funnel, "target" | "moves">): string {
  const m = f.moves.length;
  const t = f.target.length;
  // Both 0: Home draws no Your market card at all (Market.tsx); a 0 is never said.
  if (!t && !m) return "No companies match your ideal client yet";
  const cos = `${n(t)} ${t === 1 ? "company that matches" : "companies that match"} most of your ideal client`;
  if (!m) return cos.replace("company that matches", "company matches").replace("companies that match", "companies match");
  if (!t) return `${n(m)} ${m === 1 ? "move" : "moves"} today`;
  return `${n(m)} ${m === 1 ? "move" : "moves"} today, from ${cos}`;
}
/** The network step's payoff on Home (mockup A2): the funnel's first number, in its own words. */
export function networkPayoff(targets: number): string {
  return targets > 0 ? `See who you know at the ${n(targets)} ${targets === 1 ? "company that matches" : "companies that match"} most of your ideal client.` : "See who you know at companies that fit you.";
}
