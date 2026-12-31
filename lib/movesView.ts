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
import { loadSeed, loadState, memberByToken, moveState, pinFreeMove, storyProofOf, tableInternals as T, viewPatch } from "./table";
import { blockedWith } from "./paths/links";
import { companyInternalOf, warmPathAt } from "./paths/ways";
import { rowWithout, withoutUncleared, type Uncleared } from "./scan/clearedOnFile";
import { foundReady } from "./paths";
import { noWarmPath, warmLayersKept } from "./paths/layers";
import { runSliced } from "./radar/steps";
import type { CompanyRec, Me } from "./tableTypes";
import type { RadarRow, RadarView } from "./radar/types";
import { MOVE_CANDIDATES, MOVES_LIVE_MAX, MOVES_MAX, buildMove, crystalList, freeFirst, hiringFirst, knowFrom, pickMoves, type KnowPerson, type Move, type MoveCandidate, type MoveWire, type MovesWire } from "./moves";
import { changeSaid, picksFor, placeAt, signOf, twoChanges } from "./picks/engine";
import { needSign } from "./need";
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
  /**
   * Home's picks of the day, best first (lib/dayList.ts): the first of the moves above, and the ones the member already
   * added to their targets today, each in its own place in the one ranking. `added`: it is in their targets.
   */
  picks: { wire: MoveWire; added: boolean }[];
  /** Free: the company after today's free one. The new Home describes it, never by name (RN_HOME3). */
  after?: MoveWire;
  /** The member's own record of every company looked at today, the picks among them. */
  recs: CompanyRec[];
  /** The Crystal Ball row of every company looked at today. */
  rows: RadarRow[];
  /** Asked for (`pool`): the open moves and the next ranked companies after them, best first. */
  pool?: { move: Move; wire: MoveWire }[];
}

/**
 * Today's moves for `token`'s member. Null when the token is nobody's. `rv`: their radarView, when the caller has it already.
 *
 * One ranking with Crystal Ball (owner, Dec 16, 2026): the moves are the top of the day's list (lib/moves.ts pickMoves,
 * then crystalList puts them on top of Crystal Ball in this order). On Free the first move is today's free move, pinned
 * for the day (MoveLog.free) so the server opens that one company free and no other. On Pro and the trial, a company
 * that arrived after the morning (RadarRow.live) is a new move after the first three.
 *
 * "Today" for what the member added or marked done is their own calendar day (lib/localDay.ts): in `tz`, their browser's,
 * when the caller has it (Home), else in the last zone their browser sent (lib/table.ts zoneOf), so the morning email,
 * Slack, Crystal Ball's page and the connector turn over when Home does.
 */
export async function movesFor(token: string | null, opts: { rv?: RadarView | null; nowMs?: number; tz?: string | null; /** The next ranked companies too, up to this many (`pool`): Your first reply picks from them (lib/firstReply.ts). The day's own moves are the same with or without it. */ pool?: number; /** For ChatGPT: the open roles left out (lib/scan/clearedOnFile.ts). Their companies' other signals stay, and nothing is pinned. */ without?: Uncleared } = {}): Promise<MovesAnswer | null> {
  const nowMs = opts.nowMs ?? Date.now();
  const cut = opts.without;
  const fit = (r: RadarView | null) => (r && cut ? { ...r, rows: r.rows.flatMap((x) => rowWithout(x, cut) ?? []) } : r);
  const rv = fit(opts.rv ?? (await radarView(token)));
  if (!rv) return null;
  const st = await moveState(token, nowMs, opts.tz);
  if (!st) return null;
  const tz = st.tz;
  // The day's companies in Crystal Ball's order, without the ones done or snoozed, a few more than are shown so the best ways in can lead.
  // Hiring now highest (owner, Dec 16, 2026): a company with an open role in the member's function is always a candidate.
  // A pick the member added to their targets today is still ranked, so Home can show it in its place; it is never a move.
  const seen = (r: { id: string }) => !st.hidden.has(r.id) || st.picked.has(r.id);
  // Merlin's whole picks lead them all (RN_NEED, lib/picks/engine.ts). On Free they only order what is there already.
  const { pick, extra, place: stands, say } = await picksHere(token, nowMs);
  const leadFirst = (xs: RadarRow[]): RadarRow[] => (stands ? [...xs].sort((a, b) => stands(b) - stands(a)) : xs);
  const open = leadFirst(hiringFirst(rv.rows.filter(seen)));
  let rows = open.filter((r) => !r.live).slice(0, MOVE_CANDIDATES);
  // Pro and the trial: what arrived during the day, a new move after the first three (Free gets it in tomorrow's list).
  let liveRows = st.crystal === "all" ? open.filter((r) => r.live).slice(0, MOVE_CANDIDATES) : [];
  // The first three (lib/firstThree.ts, owner Dec 21, 2026) read the latest day and then what Crystal Ball holds in its
  // own range (the list its page and onboarding show), so a leader's opening posted last week is not lost to an Account
  // Executive posting that arrived today. A day whose moves were all marked done stays done until the member's day ends; one the member said Not now to,
  // or added to their targets, gives way to the next ranked company.
  if (rv.ready && !(rv.rows.length && rv.rows.every((r) => st.done.has(r.id)) && rv.rows.some((r) => st.doneToday.has(r.id)))) {
    const ranged = fit(await radarView(token, null, new Date(nowMs).toISOString(), "auto").catch(() => null));
    const have = new Set([...rows, ...liveRows].map((r) => r.id));
    const more = leadFirst(hiringFirst((ranged?.rows ?? []).filter((r) => seen(r) && !have.has(r.id)))).slice(0, MOVE_CANDIDATES);
    if (st.crystal === "all") for (const x of extra) if (seen(x) && !have.has(x.id) && !more.some((r) => r.id === x.id)) more.push(x);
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
  if (cut && patch.companies) patch.companies = patch.companies.map((c) => withoutUncleared(c, cut));
  // Nor does their own proof in a draft say what was read from one (lib/table.ts storyProofOf).
  if (cut && patch.me?.proof) {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const self = memberByToken(seed, token, s);
    if (self) patch.me = { ...patch.me, proof: storyProofOf(seed, s, self.id, nowMs, cut) };
  }
  const net = await networkView(token).catch(() => null);
  const know = new Map<string, KnowPerson>();
  if (net && net.on) {
    // Nor is anyone on either side of a block with the member: by their address, or by the seat they hold.
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const m = memberByToken(seed, token, s);
    const idx = T.memberIndex(seed, s);
    const gone = m ? blockedWith(s, m.id) : new Set<string>();
    const mails = new Set([...gone].flatMap((id) => idx.byId.get(id)?.email?.toLowerCase() ?? []));
    const seats = new Set<string>();
    if (gone.size)
      for (const e of T.graph(seed, s).engagements.values()) {
        const h = T.seatHolder(s, idx, e.id, T.valueOf(e, s, "operator"));
        if (h && gone.has(h.id)) seats.add(T.pubId(e.id));
      }
    for (const c of net.companies) {
      // Someone selling to them, a recruiter or an investor, and anyone they said is not a relationship, is not a way in.
      if (c.set) continue;
      const p = knowFrom(c.people.filter((x) => !x.hidden && !(x.email && mails.has(x.email.toLowerCase())) && !(x.seat && seats.has(x.seat.id))));
      if (p) know.set(c.id, p);
    }
  }
  const byId = new Map((patch.companies ?? []).map((c) => [c.id, c]));
  const warm = await warmFor(token, [...byId.keys()], nowMs);
  const candsOf = (rs: RadarRow[]) =>
    rs.flatMap((row0) => {
      const row = say(row0);
      const rec = byId.get(row.id);
      return rec ? [{ row, rec, know: know.get(row.id), warm: warm.has(row.id) || know.has(row.id), ...(pick.has(row.id) ? { pick: pick.get(row.id) } : {}), ...(stands ? { place: stands(row0) } : {}) }] : [];
    });
  // One ranking for the picks still open and the ones added today; each added one keeps its place, so the day's list is
  // MOVES_MAX long in all: adding a company never slides a fourth in (Not now does).
  const deep = rankedMoves(candsOf(rows), patch.me, nowMs, Math.max(MOVES_MAX, opts.pool ?? 0) + st.picked.size, tz);
  const ranked = deep.slice(0, MOVES_MAX + st.picked.size);
  const slots = Math.max(0, MOVES_MAX - st.picked.size);
  const cands = candsOf(rows.filter((r) => !st.picked.has(r.id)));
  let picked = ranked.filter((x) => !st.picked.has(x.wire.id)).slice(0, slots);
  // Free: today's free move leads. Pinned the first time today's moves are worked out; handed to the new first move when
  // the pinned one left the moves before it opened (done, snoozed, into the pipeline). Once opened it stays first.
  let free = st.crystal === "one" || st.crystal === "used" ? st.free : null;
  if (free && !picked.some((x) => x.wire.id === free)) {
    // Still one of the day's companies (a new warm path moved others up): it keeps its place at the top.
    const c = cands.find((x) => x.rec.id === free);
    if (c) picked = [...pickMoves([c], patch.me, 1), ...picked].slice(0, picked.length || Math.min(1, slots));
    else if (st.crystal === "one") free = null;
  }
  if (st.crystal === "one" && !free && !cut && picked.length) {
    // The first move with something locked to open: a company whose name is locked, else one with a fact still locked on
    // its record (its people, who held a seat).
    const locked = (id: string) => JSON.stringify(byId.get(id) ?? {}).includes('"s":"locked"');
    // A day whose moves are all open already has nothing to give: no free move is pinned (the moves are open in full).
    // Hiring now preferred (owner, Dec 16, 2026): a hiring company with something to open, before any other.
    const opens = (x: (typeof picked)[number]) => x.move.hidden || locked(x.wire.id);
    free = ((stands ? picked.find(opens) : picked.find((x) => x.move.hiring && opens(x))) ?? picked.find((x) => x.move.hidden) ?? picked.find((x) => locked(x.wire.id)))?.wire.id ?? null;
    if (free) await pinFreeMove(token, free, nowMs).catch(() => {});
  }
  picked = freeFirst(picked, free);
  // First win's three best are these, in this order (lib/firstWinView.ts), before Free keeps only its first.
  const best = picked.map((x) => x.wire.id);
  // The member as the moves read them: on Free, which company is today's free move (a locked one's line says so).
  const me: Me = st.crystal === "one" && free ? { ...patch.me, freeMove: free } : patch.me;
  const firstIds = new Set(picked.map((x) => x.wire.id));
  const live = liveRows.length ? rankedMoves(candsOf(liveRows.filter((r) => !firstIds.has(r.id) && !st.picked.has(r.id))), me, nowMs, MOVES_LIVE_MAX, tz) : [];
  // Free gets one move (owner, Dec 16, 2026): today's free move alone, open in full, never a preview of the others. Home,
  // the morning email and Slack, Crystal Ball's "Today's move" tags and todays_moves all read this list.
  const freePlan = st.crystal === "one" || st.crystal === "used";
  const more = freePlan ? Math.max(0, picked.length - 1) : 0;
  const after = freePlan ? picked[1]?.wire : undefined;
  if (freePlan) picked = picked.slice(0, st.picked.size ? 0 : 1);
  // Built again with the member as they are now (today's free move decided), in the day's order.
  const all = [...picked, ...live].map((x) => ({ wire: x.wire, move: buildMove(byId.get(x.wire.id)!, x.wire.row, x.wire.know, me) }));
  // Home's picks: these moves (the live ones fill a day with fewer than three), and today's added ones in their places. One
  // that no longer ranks (its signal went) is still in the member's targets, so it stays, last.
  const list = all.map((x) => x.wire);
  const place = new Map(ranked.map((x, k) => [x.wire.id, k] as const));
  const added: MoveWire[] = [...st.picked].map((id) => ranked.find((x) => x.wire.id === id)?.wire ?? { id, row: [...rows, ...liveRows].find((r) => r.id === id) ?? { id, kinds: [], lines: [] } });
  const opens = list.slice(0, freePlan ? 1 : slots);
  const picks = opens.map((wire) => ({ wire, added: false }));
  for (const w of added.slice(0, MOVES_MAX)) {
    const at = place.get(w.id) ?? Infinity;
    const k = picks.findIndex((x) => (place.get(x.wire.id) ?? Infinity) > at);
    picks.splice(k < 0 ? picks.length : k, 0, { wire: w, added: true });
  }
  return {
    picks,
    ...(after ? { after } : {}),
    recs: [...byId.values()],
    rows: [...rows, ...liveRows],
    wire: {
      list,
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
    ...(opts.pool ? { pool: [...deep.filter((x) => !st.picked.has(x.wire.id)), ...live].slice(0, opts.pool) } : {}),
  };
}

/** Merlin's best whole picks for the member, by public id, and a row for each as Crystal Ball would have it: the ones whose change is older than its range. Nothing while RN_NEED is off. */
async function picksHere(token: string | null, nowMs: number): Promise<{ pick: Map<string, number>; extra: RadarRow[]; place: ((r: RadarRow) => number) | null; say: (r: RadarRow) => RadarRow }> {
  const pick = new Map<string, number>();
  const extra: RadarRow[] = [];
  const got = await picksFor(token, nowMs).catch((e) => (console.error("picks not read for today", e), null));
  got?.picks.whole.slice(0, MOVE_CANDIDATES).forEach((r, k, all) => {
    const id = T.pubId(r.companyId);
    pick.set(id, all.length - k);
    const g = signOf(got, r, nowMs);
    if (g) extra.push({ id, kinds: [g.kind], lines: [g.line], sigs: [g] });
  });
  if (!got) return { pick, extra, place: null, say: (r) => r };
  for (const [id, g] of twoChanges(got, nowMs).slice(0, MOVE_CANDIDATES)) extra.push({ id: T.pubId(id), kinds: [g.kind], lines: [g.line], sigs: [g] });
  const co = (r: RadarRow) => T.companyOf(T.graph(got.seed, got.s), r.id);
  const sign = (r: RadarRow) => needSign(r, () => true);
  const at = new Map<string, number>();
  return {
    pick, extra,
    place: (r) => {
      const id = at.has(r.id) ? null : co(r);
      const g = id && sign(r);
      if (id) at.set(r.id, placeAt(got, id, !!g && !g.state, nowMs));
      return at.get(r.id) ?? 0;
    },
    // Only true of it, while something happened there too: the card says what happened.
    say: (r) => {
      const id = sign(r)?.state ? co(r) : null;
      const g = id && changeSaid(got, id, nowMs);
      return g ? { ...r, kinds: [g.kind, ...r.kinds.filter((k) => k !== g.kind)], lines: [g.line, ...r.lines], ...(r.notes ? { notes: ["", ...r.notes] } : {}), sigs: [g, ...(r.sigs ?? [])] } : r;
    },
  };
}

/** The companies among these (public ids) with a warm path in (lib/paths/ways.ts warmPathAt). None when it can't be read: the picks then rank by fit and signal. */
export async function warmFor(token: string | null, pubs: string[], nowMs: number): Promise<Set<string>> {
  try {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const m = memberByToken(seed, token, s);
    if (!m) return new Set();
    const ids = pubs.flatMap((p) => companyInternalOf(seed, s, p) ?? []);
    // What Warm Paths keeps for this member (carried across saves it never reads), else worked out with the thread given back between its steps.
    if (noWarmPath(seed, s, m)) return new Set();
    if (!warmLayersKept(seed, s, m, nowMs)) await foundReady(seed, s, m, nowMs);
    return new Set([...(await runSliced(warmPathAt(seed, s, m, ids, nowMs), "moves.warm"))].map((id) => T.pubId(id)));
  } catch (e) {
    console.error("warm paths not read for today's picks", e);
    return new Set();
  }
}

/**
 * The day's candidates through the first three's gates and order (lib/firstThree.ts): every one built as a move, read as
 * opportunity evidence (lib/opportunity.ts, the five parts Home's card shows), kept only when it clears the gates, best
 * first, at most `max`. Fewer pass: fewer come back.
 */
export function rankedMoves(cands: MoveCandidate[], me: Me, nowMs: number, max = MOVES_MAX, tz?: string): { move: Move; wire: MoveWire }[] {
  const ins: F3In<{ move: Move; wire: MoveWire }>[] = [];
  cands.forEach((c, k) => {
    const move = buildMove(c.rec, c.row, c.know, me);
    const way = wayOfMove(move, me);
    const facts = coFitFacts(c.rec);
    const opp = opportunity({ c: c.rec, facts, row: c.row, way, me: { function: me.function ?? null, icp: me.icp ?? null, proof: me.proof ?? null, clients: me.clients ?? null }, name: c.rec.hidden ? c.row.name ?? c.rec.shownName ?? null : c.rec.name, now: nowMs, tz });
    const wire = { id: c.rec.id, row: c.row, ...(c.know && !c.rec.hidden ? { know: c.know } : {}), ...(c.warm ? { warm: true } : {}) } as MoveWire;
    ins.push({ id: c.rec.id, rec: c.rec, facts, row: c.row, way, opp, k, ...(c.warm ? { warm: true } : {}), ...(c.pick ? { pick: c.pick } : {}), ...(c.place !== undefined ? { place: c.place } : {}), x: { move, wire } });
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
  return ledBy(r, mv);
}
/** A Crystal Ball list led by today's moves. A shorter range than the default lists only what happened in it: a move from before leads only where the range holds it. */
export function ledBy(r: RadarView, mv: Pick<MovesAnswer, "wire"> | null): ReturnType<typeof crystalList<RadarView>> {
  const short = r.range === "7d" || r.range === "today";
  return crystalList(r, mv ? mv.wire.list.map((w) => w.id) : [], mv && !short ? mv.wire.list.map((w) => w.row) : []);
}
