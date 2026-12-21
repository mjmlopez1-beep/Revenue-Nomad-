/**
 * Your three moves today, the server's half (lib/moves.ts has the rules and the words): which
 * companies of the member's Crystal Ball, with what the page needs to draw each one.
 *
 * It reads three things, each already the member's own and already built with their locks:
 *   - their Crystal Ball's latest day (lib/radar radarView: ranked as the page ranks it, a company
 *     named only where their plan shows it there),
 *   - their record of each company, exactly as their table builds it (lib/table.ts viewPatch),
 *   - their own network (lib/google networkView), when the connector is on and they connected.
 * and their move log (done, snoozed). So a move can show nothing their table, their Crystal Ball
 * and Your network don't show them already, and nothing of anyone else's.
 *
 * GET /api/table?today=1 carries the answer (lib/today.ts), the "move" action returns it again
 * with the next best in place of the one done or snoozed, and the connector's todays_moves reads
 * it for the member's own Claude. Server side only.
 */
import { radarView } from "./radar";
import { networkView } from "./google";
import { moveState, pinFreeMove, viewPatch } from "./table";
import type { CompanyRec, Me } from "./tableTypes";
import type { RadarRow, RadarView } from "./radar/types";
import { MOVE_CANDIDATES, MOVES_LIVE_MAX, MOVES_MAX, buildMove, crystalList, freeFirst, hiringFirst, knowFrom, pickMoves, type KnowPerson, type Move, type MoveCandidate, type MoveWire, type MovesWire } from "./moves";
import { opportunity, wayOfMove } from "./opportunity";
import { rankFirstThree, type F3In } from "./firstThree";
import { coFitFacts } from "@/app/post/model";

export interface MovesAnswer {
  wire: MovesWire;
  /** Each move as it reads for the member (the page builds the same from the wire and the record). */
  moves: Move[];
  /** The member's own record of each move's company, in the moves' order. */
  companies: CompanyRec[];
  /** The member, as their view's `me` (with today's free move on Free), and the version of the table this was built on. */
  me: Me;
  version?: string;
  /** Their Crystal Ball's day, as radarView gave it. */
  radar: RadarView;
  /** The first three (lib/firstThree.ts), best first, before Free keeps only its first: First win's three best. */
  best: string[];
}

/**
 * Today's moves for `token`'s member. Null when the token is nobody's. `rv`: their radarView, when the caller has it already.
 *
 * One ranking with Crystal Ball (owner, Dec 16, 2026): the moves are the top of the day's list (lib/moves.ts pickMoves,
 * then crystalList puts them on top of Crystal Ball in this order). On Free the first move is today's free move, pinned
 * for the day (MoveLog.free) so the server opens that one company free and no other. On Pro and the trial, a company
 * that arrived after the morning (RadarRow.live) is a new move after the first three.
 */
export async function movesFor(token: string | null, opts: { rv?: RadarView | null; nowMs?: number } = {}): Promise<MovesAnswer | null> {
  const nowMs = opts.nowMs ?? Date.now();
  const rv = opts.rv ?? (await radarView(token));
  if (!rv) return null;
  const st = await moveState(token, nowMs);
  if (!st) return null;
  // The day's companies in Crystal Ball's order, without the ones done or snoozed, a few more than are shown so the best ways in can lead.
  // Hiring now highest (owner, Dec 16, 2026): a company with an open role in the member's function is always a candidate.
  const open = hiringFirst(rv.rows.filter((r) => !st.hidden.has(r.id)));
  let rows = open.filter((r) => !r.live).slice(0, MOVE_CANDIDATES);
  // Pro and the trial: what arrived during the day, a new move after the first three (Free gets it in tomorrow's list).
  let liveRows = st.crystal === "all" ? open.filter((r) => r.live).slice(0, MOVE_CANDIDATES) : [];
  // The first three (lib/firstThree.ts, owner Dec 21, 2026) read the latest day and then what Crystal Ball holds in its
  // own range (the list its page and onboarding show), so a leader's opening posted last week is not lost to an Account
  // Executive posting that arrived today. A day whose moves are all done stays done.
  if (rv.ready && !(rv.rows.length && !open.length)) {
    const ranged = await radarView(token, null, new Date(nowMs).toISOString(), "auto").catch(() => null);
    const have = new Set([...rows, ...liveRows].map((r) => r.id));
    const more = hiringFirst((ranged?.rows ?? []).filter((r) => !st.hidden.has(r.id) && !have.has(r.id))).slice(0, MOVE_CANDIDATES);
    // A day's row carries no signal days; the range's row of the same company does, so its Timing reads the same as on
    // Crystal Ball's page and the evidence card.
    const dated = new Map((ranged?.rows ?? []).map((r) => [r.id, r] as const));
    const withDays = (r: RadarRow): RadarRow => {
      const d = dated.get(r.id);
      return d && !r.sigs ? { ...r, ...(d.sigs ? { sigs: d.sigs } : {}), ...(d.h && !r.h ? { h: d.h } : {}) } : r;
    };
    rows = [...rows.map(withDays), ...more];
    liveRows = liveRows.map(withDays);
  }
  const patch = await viewPatch(token, [...rows, ...liveRows].map((r) => r.id), { max: rows.length + liveRows.length });
  if (!patch) return null;
  const net = await networkView(token).catch(() => null);
  const know = new Map<string, KnowPerson>();
  if (net && net.on)
    for (const c of net.companies) {
      // Someone selling to them, a recruiter or an investor, and anyone they said is not a relationship, is not a way in.
      if (c.set) continue;
      const p = knowFrom(c.people.filter((x) => !x.hidden));
      if (p) know.set(c.id, p);
    }
  const byId = new Map((patch.companies ?? []).map((c) => [c.id, c]));
  const candsOf = (rs: RadarRow[]) =>
    rs.flatMap((row) => {
      const rec = byId.get(row.id);
      return rec ? [{ row, rec, know: know.get(row.id) }] : [];
    });
  const cands = candsOf(rows);
  let picked = rankedMoves(cands, patch.me, nowMs);
  // Free: today's free move leads. Pinned the first time today's moves are worked out; handed to the new first move when
  // the pinned one left the moves before it opened (done, snoozed, into the pipeline). Once opened it stays first.
  let free = st.crystal === "one" || st.crystal === "used" ? st.free : null;
  if (free && !picked.some((x) => x.wire.id === free)) {
    // Still one of the day's companies (a new warm path moved others up): it keeps its place at the top.
    const c = cands.find((x) => x.rec.id === free);
    if (c) picked = [...pickMoves([c], patch.me, 1), ...picked].slice(0, picked.length || 1);
    else if (st.crystal === "one") free = null;
  }
  if (st.crystal === "one" && !free && picked.length) {
    // The first move with something locked to open: a company whose name is locked, else one with a fact still locked on
    // its record (its people, who held a seat).
    const locked = (id: string) => JSON.stringify(byId.get(id) ?? {}).includes('"s":"locked"');
    // A day whose moves are all open already has nothing to give: no free move is pinned (the moves are open in full).
    // Hiring now preferred (owner, Dec 16, 2026): a hiring company with something to open, before any other.
    const opens = (x: (typeof picked)[number]) => x.move.hidden || locked(x.wire.id);
    free = (picked.find((x) => x.move.hiring && opens(x)) ?? picked.find((x) => x.move.hidden) ?? picked.find((x) => locked(x.wire.id)))?.wire.id ?? null;
    if (free) await pinFreeMove(token, free, nowMs).catch(() => {});
  }
  picked = freeFirst(picked, free);
  // First win's three best are these, in this order (lib/firstWinView.ts), before Free keeps only its first.
  const best = picked.map((x) => x.wire.id);
  // The member as the moves read them: on Free, which company is today's free move (a locked one's line says so).
  const me: Me = st.crystal === "one" && free ? { ...patch.me, freeMove: free } : patch.me;
  const firstIds = new Set(picked.map((x) => x.wire.id));
  const live = liveRows.length ? rankedMoves(candsOf(liveRows.filter((r) => !firstIds.has(r.id))), me, nowMs, MOVES_LIVE_MAX) : [];
  // Free gets one move (owner, Dec 16, 2026): today's free move alone, open in full, never a preview of the others. Home,
  // the morning email and Slack, Crystal Ball's "Today's move" tags and todays_moves all read this list.
  const freePlan = st.crystal === "one" || st.crystal === "used";
  const more = freePlan ? Math.max(0, picked.length - 1) : 0;
  if (freePlan) picked = picked.slice(0, 1);
  // Built again with the member as they are now (today's free move decided), in the day's order.
  const all = [...picked, ...live].map((x) => ({ wire: x.wire, move: buildMove(byId.get(x.wire.id)!, x.wire.row, x.wire.know, me) }));
  return {
    wire: {
      list: all.map((x) => x.wire),
      month: st.month,
      // Off for everyone, or on with nothing to connect to (no Google client set up): no mention on Home.
      google: !net || !net.on ? "off" : net.google ? "on" : net.configured ? "connect" : "off",
      ...(net && net.on && net.google ? { warm: net.warm.length } : {}),
      ...(st.crystal === "one" && free ? { free } : {}),
      ...(live.length ? { live: live.length } : {}),
      ...(more ? { more } : {}),
    },
    moves: all.map((x) => x.move),
    companies: all.map((x) => byId.get(x.wire.id)!),
    me,
    ...(patch.version ? { version: patch.version } : {}),
    radar: rv,
    best,
  };
}

/**
 * The day's candidates through the first three's gates and order (lib/firstThree.ts): every one built as a move, read as
 * opportunity evidence (lib/opportunity.ts, the five parts Home's card shows), kept only when it clears the gates, best
 * first, at most `max`. Fewer pass: fewer come back.
 */
export function rankedMoves(cands: MoveCandidate[], me: Me, nowMs: number, max = MOVES_MAX): { move: Move; wire: MoveWire }[] {
  const ins: F3In<{ move: Move; wire: MoveWire }>[] = [];
  cands.forEach((c, k) => {
    const move = buildMove(c.rec, c.row, c.know, me);
    const way = wayOfMove(move, me);
    const facts = coFitFacts(c.rec);
    const opp = opportunity({ c: c.rec, facts, row: c.row, way, me: { function: me.function ?? null, icp: me.icp ?? null, proof: me.proof ?? null, clients: me.clients ?? null }, name: c.rec.hidden ? c.row.name ?? c.rec.shownName ?? null : c.rec.name, now: nowMs });
    const wire = { id: c.rec.id, row: c.row, ...(c.know && !c.rec.hidden ? { know: c.know } : {}) } as MoveWire;
    ins.push({ id: c.rec.id, rec: c.rec, facts, row: c.row, way, opp, k, x: { move, wire } });
  });
  const r = rankFirstThree(ins, me.icp ?? null, max);
  return r.list.map((e) => e.x!);
}

/**
 * GET /api/table?radar=1 (Crystal Ball's page and the links its email and Slack carry): radarView, as one list with
 * Today (lib/moves.ts crystalList). Its ranges, the latest day and today's own link lead with today's moves in their
 * order; an older day's link lists that day as it was. On Free the list stops at its top FREE_LIST_MAX, described.
 */
export async function crystalPage(token: string | null, dayAsked?: string | null, rangeAsked?: string | null, nowMs = Date.now()): Promise<RadarView | null> {
  const r = await radarView(token, dayAsked, new Date(nowMs).toISOString(), rangeAsked);
  if (!r) return null;
  const lead = r.range != null || !dayAsked || r.day === r.today || !!r.expired;
  const mv = lead && r.ready ? await movesFor(token, { nowMs }).catch(() => null) : null;
  return crystalList(r, mv ? mv.wire.list.map((w) => w.id) : [], mv ? mv.wire.list.map((w) => w.row) : []);
}
