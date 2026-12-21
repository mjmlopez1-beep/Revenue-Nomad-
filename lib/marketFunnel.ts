/**
 * Your market in four numbers (owner, Dec 21, 2026, mockups B1 and B2): one funnel from one set of companies, with one
 * set of filters, so every number sits inside the one above it.
 *
 *   Target companies      fit the member's ideal client (targetFits: the minimum fit Merlin's first three use too,
 *                         lib/fitFloor.ts), never their own client
 *   Likely to need you    of those, a company that hired a fractional in the member's function before, hired a function
 *                         that usually comes before them, or shows a signal now
 *   Active signals        of those, a company in the member's Crystal Ball now (a signal or an open role)
 *   Moves today           of those, today's moves (lib/movesView.ts, the first three's order)
 *
 * Set-up's "926 companies fit your ideal client", Home's network line and the funnel's first number are all targetFits
 * over the same companies, so they never disagree. Every other count on Home moved into the drill-down (B2).
 *
 * Pure: no I/O, relative imports only.
 */
import { icpIsBlank, type FitFacts } from "./idealClient";
import { minFitOk } from "./fitFloor";
import type { Icp } from "./tableTypes";

/** A company fits the ideal client: never with no ideal client (nothing to fit), else the first three's minimum fit. */
export const targetFits = (icp: Icp | null | undefined, facts: FitFacts): boolean => !icpIsBlank(icp) && minFitOk(icp, facts);

export interface FunnelCo {
  id: string;
  facts: FitFacts;
  /** The member's own client or seat: never a target. */
  own?: boolean;
  /** Hired a fractional in the member's function before (a seat on file, not the member's). */
  hiredFn?: boolean;
  /** Hired a function that usually comes before the member's (their "Usually hired before you"). */
  hiredBefore?: boolean;
  /** In the member's Crystal Ball now: a signal or an open role. */
  signal?: boolean;
}

export type FunnelKey = "target" | "likely" | "active" | "moves";
export const FUNNEL_KEYS: readonly FunnelKey[] = ["target", "likely", "active", "moves"];
export const FUNNEL_WORDS: Record<FunnelKey, string> = { target: "Target companies", likely: "Likely to need you", active: "Active signals", moves: "Moves today" };

export interface Funnel {
  target: string[];
  likely: string[];
  active: string[];
  moves: string[];
  /** Why each likely company made the list, for the drill-down's chips. A company can count under more than one. */
  why: { hiredFn: number; hiredBefore: number; signal: number };
}

/** The four sets, each inside the one above. `moveIds`: today's moves, best first. */
export function funnelOf(icp: Icp | null | undefined, cos: readonly FunnelCo[], moveIds: readonly string[] = []): Funnel {
  const seen = new Set<string>();
  const target: FunnelCo[] = [];
  for (const c of cos) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    if (!c.own && targetFits(icp, c.facts)) target.push(c);
  }
  const likely = target.filter((c) => c.hiredFn || c.hiredBefore || c.signal);
  const active = likely.filter((c) => c.signal);
  const activeIds = new Set(active.map((c) => c.id));
  const moves = [...new Set(moveIds)].filter((id) => activeIds.has(id));
  return {
    target: target.map((c) => c.id),
    likely: likely.map((c) => c.id),
    active: active.map((c) => c.id),
    moves,
    why: { hiredFn: likely.filter((c) => c.hiredFn).length, hiredBefore: likely.filter((c) => c.hiredBefore).length, signal: likely.filter((c) => c.signal).length },
  };
}

const n = (v: number) => v.toLocaleString("en-US");
/** B1's headline: "3 moves today, from 926 companies that fit you". */
export function funnelHead(f: Pick<Funnel, "target" | "moves">): string {
  const m = f.moves.length;
  const t = f.target.length;
  if (!t) return "No companies fit your ideal client yet";
  return `${n(m)} ${m === 1 ? "move" : "moves"} today, from ${n(t)} ${t === 1 ? "company" : "companies"} that fit you`;
}
/** The network step's payoff on Home (mockup A2, First win's place): "See who you know at the 926 companies that fit you." */
export function networkPayoff(targets: number): string {
  return targets > 0 ? `See who you know at the ${n(targets)} ${targets === 1 ? "company" : "companies"} that fit you.` : "See who you know at companies that fit you.";
}
