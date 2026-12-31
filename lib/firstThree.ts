/**
 * Merlin's first three: one ordered list behind First win's "Show my 3 best", Today's first move (and the two after it)
 * and the top of Crystal Ball, so they never disagree (owner request, Dec 21, 2026, after an outside stress test showed a
 * new fractional VP of Sales Account Executive and field sales openings at a thin fit). lib/movesView.ts rankedMoves runs
 * it once over the member's Crystal Ball companies; Today's moves are its list, Crystal Ball leads with them
 * (lib/moves.ts crystalList), and First win's three best are its first three (lib/firstWinView.ts).
 *
 * A company is in only when every gate holds:
 *   own       never the member's own client or seat, never one Merlin says to skip (lib/opportunity.ts skipOf)
 *   fit       the minimum fit (lib/fitFloor.ts minFitOk): no part on file says no, half the parts asked match
 *   evidence  a leadership opening in the member's function (lib/roleLevel.ts: lead level, still listed, where they work),
 *             a potential leadership need (lib/opportunity.ts leaderNeedOf), or a Crystal Ball signal that is not an open
 *             role. A supporting hire alone (an AE, an SDR), a role that may be closed or one in another region is not
 *   floor     Strong on at least FLOOR_STRONG of the five parts, Fit or Need among them (owner, Dec 21, 2026: "Strong on 1
 *             of 5" is never the best move)
 * Fewer than three pass: fewer show. Nothing pads the list with weaker ones.
 *
 * One of Merlin's whole picks (RN_NEED) passes the last two gates by its own six parts, and leads. With RN_NEED on, the rest follow by
 * what happened there (F3In.place), and the order below decides between equals.
 *
 * Order (owner, Dec 21, 2026, the daily loop: "ICP fit, a signal and a warm path is the perfect pick, then walk back"):
 * every company here fits and shows a signal (the gates), so one with a warm path too comes first (F3In.warm), then one
 * without. Inside each: a leadership opening, then a leadership need, then the rest; inside those, a dated signal (Timing), someone
 * the member knows before another path before none, Crystal Ball's band, the warmer way in, the member's own experience (Why you), the count of Strong parts, then the fit, then
 * Crystal Ball's own order.
 * A fractional who held a seat in a function far from the member's (lib/opportunity.ts holderUnrelated) ranks as no path.
 *
 * Pure: no I/O, relative imports only.
 */
import { minFitOk } from "./fitFloor";
import { practiceFit } from "./idealClient";
import type { Opportunity, OppLevel, OppPartKey, OppWay } from "./opportunity";
import type { CompanyRec, Icp } from "./tableTypes";
import type { RadarRow } from "./radar/types";

export const FIRST_THREE = 3;
/** A best move is Strong on at least this many of the five parts, Fit or Need among them. */
export const FLOOR_STRONG = 2;

export type F3Why = "own" | "skip" | "fit" | "support" | "floor";
export interface F3In<X = unknown> {
  id: string;
  rec: Pick<CompanyRec, "id" | "engagements"> & { cells: CompanyRec["cells"] };
  facts: Parameters<typeof practiceFit>[1];
  row: (Pick<RadarRow, "kinds"> & Partial<Pick<RadarRow, "band">>) | null;
  way: OppWay;
  opp: Opportunity;
  /** The candidate's place in Crystal Ball's own order (lower first). */
  k: number;
  /** A warm path in: someone the member knows, from any of their own sources (lib/movesView.ts). Fit and a signal are the gates; this is the third check. */
  warm?: boolean;
  /** One of Merlin's whole picks (lib/picks/engine.ts): higher is better. Its six parts are the evidence and the floor. */
  pick?: number;
  /** Where it stands in every list (lib/picks/engine.ts placeOf, RN_NEED): before all else here. */
  place?: number;
  /** Anything the caller carries along (the move it builds). */
  x?: X;
}
export interface F3Verdict {
  ok: boolean;
  /** Why it is out, else null. */
  why: F3Why | null;
  /** "lead" a leadership opening, "need" a leadership need, "signal" another Crystal Ball signal, null none. */
  kind: "lead" | "need" | "signal" | null;
}

const LV: Record<OppLevel, number> = { Strong: 2, Some: 1, None: 0 };
const lv = (o: Opportunity, k: OppPartKey) => LV[o.parts.find((p) => p.key === k)?.level ?? "None"];

/** What the company's evidence is, best first: a leader's opening, a leadership need, another signal, nothing. */
export function f3Kind(x: Pick<F3In, "opp" | "row">): F3Verdict["kind"] {
  if (x.opp.hiring) return "lead";
  if (x.opp.leaderNeed) return "need";
  const need = x.opp.parts.find((p) => p.key === "need");
  if ((x.row?.kinds ?? []).some((k) => k !== "role")) return "signal";
  // Strong need from a seat that ended, a gap or a departure is a signal too (it comes with a non-role kind, or a seat on file).
  if (need?.level === "Strong") return "signal";
  return null;
}

/** One company through the gates. */
export function f3Gate(x: F3In, icp: Icp | null | undefined): F3Verdict {
  const kind = f3Kind(x);
  if ((x.rec.engagements ?? []).some((e) => e.yours)) return { ok: false, why: "own", kind };
  if (x.opp.skip) return { ok: false, why: "skip", kind };
  if (!minFitOk(icp, x.facts)) return { ok: false, why: "fit", kind };
  if (x.pick) return { ok: true, why: null, kind };
  if (!kind) return { ok: false, why: "support", kind };
  if (x.opp.strong < FLOOR_STRONG || (lv(x.opp, "fit") < 2 && lv(x.opp, "need") < 2)) return { ok: false, why: "floor", kind };
  return { ok: true, why: null, kind };
}

const KIND_RANK: Record<NonNullable<F3Verdict["kind"]>, number> = { lead: 3, need: 2, signal: 1 };
/** How warm the way in is, for the order: who they know, then a path, then nothing. A far-off fractional is nothing. */
/** Someone the member knows, then any other path on file, then none (the moves' own tiers, lib/moves.ts wayRank). */
const wayTier = (w: OppWay): number => { const n = wayScore(w); return n >= 3 ? 2 : n >= 1 ? 1 : 0; };
/** Crystal Ball's own likelihood: inside one kind, timing and tier of way in, a High company leads a Medium one. */
const BAND_RANK: Record<string, number> = { High: 3, Medium: 2, Low: 1 };

function wayScore(w: OppWay): number {
  switch (w.kind) {
    case "know":
      return w.decides ? 4 : 3;
    case "intro":
      return 3;
    case "holder":
      return w.unrelated ? 0 : w.connected ? 2 : 1;
    case "buyer":
    case "role":
      return 1;
    default:
      return 0;
  }
}

/** The order key, more is better. */
export function f3Order(x: F3In, icp: Icp | null | undefined, kind: F3Verdict["kind"]): number[] {
  const p = practiceFit(icp, x.facts);
  return [x.place ?? x.pick ?? 0, x.warm ? 1 : 0, kind ? KIND_RANK[kind] : 0, lv(x.opp, "timing"), wayTier(x.way), BAND_RANK[x.row?.band ?? ""] ?? 0, wayScore(x.way), lv(x.opp, "why"), x.opp.strong, p.matched, -x.k];
}

/**
 * The first three, best first: every candidate through the gates, the ones in ordered, at most `max`. Each kept
 * candidate comes back with its verdict; `out` lists the rest with why (for the trace and the tests).
 */
export function rankFirstThree<X>(cands: readonly F3In<X>[], icp: Icp | null | undefined, max = FIRST_THREE): { list: (F3In<X> & { v: F3Verdict })[]; out: { id: string; why: F3Why }[] } {
  const seen = new Set<string>();
  const kept: { c: F3In<X> & { v: F3Verdict }; key: number[] }[] = [];
  const out: { id: string; why: F3Why }[] = [];
  for (const c of cands) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const v = f3Gate(c, icp);
    if (!v.ok) {
      out.push({ id: c.id, why: v.why! });
      continue;
    }
    kept.push({ c: { ...c, v }, key: f3Order(c, icp, v.kind) });
  }
  kept.sort((a, b) => {
    for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return b.key[i] - a.key[i];
    return 0;
  });
  return { list: kept.slice(0, max).map((e) => e.c), out };
}
