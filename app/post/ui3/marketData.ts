"use client";

/**
 * Your market and today's moves as every page reads them (owner retest, Dec 21, 2026: Home said 0 moves, Needs you today
 * said 2 and listed 1, Crystal Ball labelled four). One list of today's moves (useTodayMoves) and one funnel (useMarket),
 * worked out from the same records wherever they show: Home's four numbers and their drill-downs, Needs you today,
 * Crystal Ball's "Today's move N" and Companies' list a "Show all" opens. Each number is a set of ids, so a count is
 * always the length of the list it opens.
 */
import { useMemo, useSyncExternalStore } from "react";
import { buildMove, type MovesWire } from "@/lib/moves";
import { oppRank } from "@/lib/opportunity";
import { funnelOf, marketIds, marketOrder, type Funnel, type FunnelCo, type MarketPick } from "@/lib/marketFunnel";
import type { Me } from "@/lib/tableTypes";
import type { RadarRow } from "@/lib/radar/types";
import { useApp } from "../shell/pages";
import { coFitFacts, shown, type CoInfo } from "../model";
import { isGoodFit, type Fit7 } from "./model";
import { oppOfMove } from "./oppView";
import { leadMove } from "./homeMovesModel";
import { useTargetBase } from "./data";

/* ---------- today's moves: one list ---------- */

/** Today's moves as the server last answered them on Home (a note sent from the first move), for every page at once. */
let afterWire: MovesWire | null = null;
const afterSubs = new Set<() => void>();
export function setMovesAfter(w: MovesWire | null) {
  afterWire = w;
  afterSubs.forEach((f) => f());
}
const onAfter = (f: () => void) => (afterSubs.add(f), () => void afterSubs.delete(f));

/**
 * The one list of today's moves (pure): the lead first, then the rest best first, never one Merlin says skip, at most
 * three plus Pro's moves that arrived during the day; Free, its one. Home's first move and Needs you today, Your market's
 * Moves today and Crystal Ball's "Today's move N" all read it.
 */
export function todayMoveIds<X extends { w: { id: string } }>(o: { lead: X | null; rest: readonly X[] }): string[] {
  return [...new Set([...(o.lead ? [o.lead.w.id] : []), ...o.rest.map((x) => x.w.id)])];
}

export function useTodayMoves() {
  const c = useApp();
  const me = c.me;
  const data = c.legacy.homeProps.data;
  const after = useSyncExternalStore(onAfter, () => afterWire, () => null);
  const wire = after ?? data?.moves ?? null;
  const built = useMemo(
    () =>
      (wire?.list ?? []).flatMap((w) => {
        const i = c.byId.get(w.id);
        return i ? [{ w, i, m: buildMove(i.c, w.row, w.know, me) }] : [];
      }),
    [wire, c.byId, me],
  );
  // The day's own Crystal Ball row where the page has it (its signals carry their days), so Home and the company page agree.
  const scored = useMemo(() => built.map((x) => ({ ...x, opp: oppOfMove(x.i, (data?.rows ?? []).find((r) => r.id === x.w.id) ?? x.w.row, x.m, me) })), [built, me, data]);
  const open = useMemo(() => oppRank(scored.filter((x) => !x.opp.skip), (x) => x.opp), [scored]);
  const skipped = useMemo(() => scored.find((x) => !!x.opp.skip && !x.i.c.engagements.some((e) => e.yours)) ?? null, [scored]);
  // Free: Home shows one move, today's first, the one that opens free (MovesWire.free); Trial and Pro, the best of the three.
  const freePlan = me.crystal === "one" || me.crystal === "used";
  const lead = useMemo(() => (freePlan ? scored.find((x) => x.w.id === wire?.free) : null) ?? leadMove(open, me), [freePlan, scored, open, me, wire]);
  // Today's 3 moves, the lead among them, plus Pro's new moves as signals arrive during the day (MovesWire.live). Free gets one.
  const rest = useMemo(() => (freePlan ? [] : open.filter((x) => !lead || x.w.id !== lead.w.id).slice(0, Math.max(0, 2 + (wire?.live ?? 0)))), [freePlan, open, lead, wire]);
  const ids = useMemo(() => todayMoveIds({ lead, rest }), [lead, rest]);
  return { wire, built, scored, open, skipped, lead, rest, ids, freePlan, ready: !!data || !!after };
}

/* ---------- the funnel ---------- */

/** A base row of Companies (targetsModel.ts baseRows): the fit and own test Companies counts with. */
type BaseRow = { i: CoInfo; fit: Fit7; own: boolean };

/** The member's companies as the funnel reads them: Companies' own fit and own test, the member's Hide, their seats and signals. */
export function funnelCos(base: readonly BaseRow[], me: Pick<Me, "function" | "before" | "ui3Hidden">, signalIds: ReadonlySet<string>): FunnelCo[] {
  const fn = me.function && me.function !== "Other" ? me.function : null;
  const before = new Set(me.before ?? []);
  const hidden = new Set(me.ui3Hidden ?? []);
  return base.map(({ i, fit, own }) => {
    const seats = i.c.engagements ?? [];
    const fns = seats.filter((e) => !e.yours).map((e) => shown(e.cells.function));
    return {
      id: i.c.id,
      facts: coFitFacts(i.c),
      fit: isGoodFit(fit),
      own,
      hidden: hidden.has(i.c.id),
      hiredFn: !!fn && fns.includes(fn),
      hiredBefore: fns.some((f) => !!f && before.has(f)),
      signal: signalIds.has(i.c.id),
    };
  });
}

/** The four sets (pure). A move today is a signal by definition. */
export function marketFunnel(base: readonly BaseRow[], me: Pick<Me, "function" | "before" | "icp" | "ui3Hidden">, rows: readonly Pick<RadarRow, "id">[], moveIds: readonly string[]): Funnel {
  const sig = new Set([...rows.map((r) => r.id), ...moveIds]);
  return funnelOf(me.icp ?? null, funnelCos(base, me, sig), moveIds);
}

/**
 * Your market for the member, or loading. Loading while the whole table or the day's Crystal Ball is on its way: a count
 * read from part of either is never drawn (owner retest: "No companies fit your ideal client yet" with every number 0 on
 * a reload, for over 10 seconds).
 */
export function useMarket(): { funnel: Funnel | null; moves: ReturnType<typeof useTodayMoves>; failed: boolean } {
  const c = useApp();
  const hp = c.legacy.homeProps;
  const moves = useTodayMoves();
  const base = useTargetBase();
  const rows = hp.data?.rows;
  const loading = c.waiting || (!hp.data && !hp.failed);
  const funnel = useMemo(() => (loading ? null : marketFunnel(base, c.me, rows ?? [], moves.ids)), [loading, base, c.me, rows, moves.ids]);
  return { funnel, moves, failed: !hp.data && hp.failed };
}

/** One number's companies, in the one order (marketOrder): what its drill-down lists and its "Show all" opens. */
export const marketList = (f: Funnel, p: MarketPick): string[] => marketOrder(f, marketIds(f, p));
