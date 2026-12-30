/**
 * How likely each company in a member's network is to hire a fractional in the member's function,
 * scored live with Crystal Ball's own likelihood and timing (lib/radar/predict.ts, read here, never
 * changed), not only for the companies in today's delivered day. Server only: it reads the table's
 * seats the way Crystal Ball's signals do (lib/radar/signals.ts).
 *
 * For one company, the strongest of:
 *   - an open role in the member's function: ROLE_P (High), "Open RevOps role now";
 *   - a seat in their function that ended in the last END_FRESH_MONTHS: SEAT_P;
 *   - a fractional leadership hire in another function in the last HIRE_FRESH_MONTHS:
 *     P(their function next | that hire, the company's stage and ownership) x timing, as Crystal
 *     Ball scores an adjacent hire, with its why-now line;
 *   - a fractional in their function there now: Low, said as it is ("Has a fractional RevOps leader now").
 * Nothing on file: Low, "No hiring sign on Merlin yet". Never a percentage: a band and a reason.
 * As Crystal Ball does, the score is times the profile's fit (FIT_BASE outside the profile), and an
 * adjacent hire alone stays under High (UNKNOWN_CAP: nobody here has read who leads the function),
 * so a company reads the same band here as on Crystal Ball's page.
 */
import { undatedSeat } from "../seatNow";
import { isCommittedState, tableInternals as T, type Member, type Seed, type State } from "../table";
import { nameKey } from "../personName";
import { hireMonth, monthsAgo } from "../hired";
import { HIRE_FRESH_MONTHS, END_FRESH_MONTHS, companyFacts, isLeaderRaw, observedTransitionsShown, ownershipOf, stageOf } from "../radar/signals";
import { bandOf, hireWhyNow, isStage, likelihood, ownerOf, timing, windowGone, agoWords } from "../radar/predict";
import { FIT_BASE, ROLE_P, SEAT_P, UNKNOWN_CAP, fitOf, inIcp } from "../radar/match";
import type { Icp } from "../tableTypes";
import type { HireOdds } from "./types";
import { runSync, STEP_EVERY, type Steps } from "../stepping";
import { isNewRole } from "../roleDates";
import { roleLabel, roleWork } from "../roleWork";

type G = ReturnType<typeof T.graph>;
type EngNode = G["engagements"] extends Map<string, infer V> ? V : never;

const named = (fn: string | null | undefined) => (fn && fn !== "Other" ? fn : null);
/** A fractional in their function there now: kept on the list, read Low. */
const HELD_SCORE = 0.02;

const seatsMemo = new WeakMap<State, Map<string, EngNode[]>>();
function seatsByCompany(g: G, s: State): Map<string, EngNode[]> {
  let m = seatsMemo.get(s);
  if (!m) {
    m = new Map();
    for (const e of g.engagements.values()) {
      const l = m.get(e.companyId) ?? [];
      l.push(e);
      m.set(e.companyId, l);
    }
    seatsMemo.set(s, m);
  }
  return m;
}

// Resolve each seat once on an immutable snapshot. Index identity also
// distinguishes different seeds. Never keep a member-specific verdict here.
type OwnerFacts = { memberId?: string | null; holder?: string; key: string };
const ownerFacts = new WeakMap<ReturnType<typeof T.memberIndex>, WeakMap<EngNode, OwnerFacts | null>>();

/**
 * A seat the member holds or held: linked to them, held by them as the table reads its holder, or
 * carrying their own name. Never a sign that a company is hiring them: their own ended seat is not
 * an opening ("the seat may be open again"), and their own seat now is not someone else's.
 */
export function ownSeatTest(seed: Seed, s: State, m: Pick<Member, "id" | "name"> | null | undefined): (e: EngNode) => boolean {
  if (!m) return () => false;
  const idx = T.memberIndex(seed, s);
  const key = nameKey(m.name);
  let cached: WeakMap<EngNode, OwnerFacts | null> | undefined;
  if (isCommittedState(s)) {
    cached = ownerFacts.get(idx);
    if (!cached) ownerFacts.set(idx, (cached = new WeakMap()));
  }
  return (e) => {
    let facts = cached?.get(e);
    if (facts === undefined) {
      const v = T.valueOf(e, s, "operator");
      facts = v?.status === "live"
        ? { memberId: v.memberId, holder: T.seatHolder(s, idx, e.id, v)?.id, key: nameKey(v.value) }
        : null;
      cached?.set(e, facts);
    }
    return !!facts && (facts.memberId === m.id || facts.holder === m.id || (!!key && facts.key === key));
  };
}

const NO_SIGN = "No hiring sign on Merlin yet";
/** Each of `ids` (internal) scored for `fn`, or an empty map without a function. `m`: the member, whose own seats never count. */
export const oddsFor = (seed: Seed, s: State, ids: Iterable<string>, fn: string | null, nowMs = Date.now(), icp: Icp | null = null, m: Pick<Member, "id" | "name"> | null = null): Map<string, HireOdds> =>
  runSync(oddsForSteps(seed, s, ids, fn, nowMs, icp, m));
/** oddsFor in steps (lib/stepping.ts). */
export function* oddsForSteps(seed: Seed, s: State, ids: Iterable<string>, fn: string | null, nowMs: number, icp: Icp | null, m: Pick<Member, "id" | "name"> | null, /** Seats (internal ids) read as if they were not on file. */ skip?: ReadonlySet<string>): Steps<Map<string, HireOdds>> {
  let at = 0;
  const out = new Map<string, HireOdds>();
  const mine = named(fn);
  if (!mine) return out;
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const by = seatsByCompany(g, s);
  // Shown, never decided by: the last counts while this state's are worked out in steps (lib/radar/signals.ts).
  yield;
  const counts = observedTransitionsShown(seed, s);
  yield;
  const own = ownSeatTest(seed, s, m);
  for (const id of ids) {
    if ((++at & STEP_EVERY) === 0) yield;
    // The member's own seats there (held now or before) say nothing about the company hiring them.
    const seats = (by.get(id) ?? []).filter((e) => !own(e) && !skip?.has(e.id));
    const facts = companyFacts(g, s, id);
    if (!facts) continue;
    const owner = ownerOf(ownershipOf(s, id, seats));
    const fit = icp && inIcp(icp, facts) ? fitOf(icp, facts) : FIT_BASE;
    let best: HireOdds | null = null;
    const take = (o: HireOdds) => {
      const score = o.score * fit;
      const x = { ...o, score, band: o.band === "Low" && o.score <= HELD_SCORE ? "Low" : bandOf(score) } as HireOdds;
      if (!best || x.score > best.score) best = x;
    };
    for (const e of seats) {
      const efn = named(T.fnOf(e, s));
      if (!efn) continue;
      if (T.isOpenRole(e, s, tracks)) {
        // "New" only for a posting under NEW_ROLE_DAYS old by its own posting day (lib/roleDates.ts): an old posting Merlin found this week is an "Open role".
        const tr = tracks.get(e.id);
        const title = T.live(e, s, "role");
        const noun = roleLabel(title, roleWork(title, T.live(e, s, "type")), isNewRole(tr?.postedAt ?? null, tr?.firstSeen ?? null, nowMs));
        if (efn === mine && T.hiringRole(g, e, s, tracks)) take({ band: "High", score: ROLE_P, why: `Open ${mine} role now · a direct opening`, saw: { kind: "role", line: `${noun}: ${T.live(e, s, "role") ?? `Fractional ${mine}`}` } });
        continue;
      }
      if (!isLeaderRaw(e, s, tracks)) continue;
      const status = T.live(e, s, "status");
      const end = hireMonth(T.live(e, s, "end"));
      const ended = status === "Ended" || (!!end && monthsAgo(end, nowMs) > 0);
      if (efn === mine) {
        if (ended && end && monthsAgo(end, nowMs) <= END_FRESH_MONTHS)
          take({ band: bandOf(SEAT_P), score: SEAT_P, why: `Their ${mine} seat ended ${agoWords(monthsAgo(end, nowMs))} · the seat may be open again`, saw: { kind: "seat", line: `Their fractional ${mine} seat ended` } });
        // No dates at all: nothing says someone leads it now, nor that the seat ended (lib/seatNow.ts). The score stays; neither is said.
        else if (!ended) take({ band: "Low", score: HELD_SCORE, why: undatedSeat(status, T.live(e, s, "start"), T.live(e, s, "end")) ? NO_SIGN : `Has a fractional ${mine} leader now`, saw: null });
        continue;
      }
      const ym = hireMonth(T.live(e, s, "start"));
      if (!ym) continue;
      const t = Math.max(0, monthsAgo(ym, nowMs));
      if (t > HIRE_FRESH_MONTHS) continue;
      const stage = stageOf(s, e, facts.revenue);
      const l = likelihood(efn, mine, isStage(stage) ? stage : null, owner, { employees: facts.employees, businessModel: facts.model ?? null }, counts);
      if (windowGone(t, l.gap)) continue;
      const score = Math.min(l.p * timing(t, l.gap), UNKNOWN_CAP);
      take({ band: bandOf(score), score, why: hireWhyNow(efn, mine, t, l), saw: { kind: "adjacent", line: `Hired a fractional ${efn} leader` } });
    }
    out.set(id, best ?? { band: "Low", score: 0, why: NO_SIGN, saw: null });
  }
  return out;
}
