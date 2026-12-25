/**
 * Daily coverage: how many high-intent opportunities Merlin would show each member today, by function (owner goal,
 * Dec 18, 2026: every member, whatever their function, gets at least COVERAGE_GOAL a day). Read-only and pure: it takes
 * the seed and the state, reads them the way the morning run reads them, and changes nothing. Counts only leave here
 * through scripts/audit-signal-coverage.mts; the per-member rows carry internal ids for the checks and are never printed.
 *
 * The same logic Today and Crystal Ball use (lib/radar/index.ts run, lib/movesView.ts):
 *   1. the signals: detectSignals over the last RADAR_CARRY_DAYS (the run's look-back for unsent events), with the
 *      funding filings the state keeps (lib/funding/run.ts storedFundingEvents, read here without I/O), and
 *      standingSignals (what is still true today);
 *   2. each member signed in, with a function and an ideal client (the run's readyProfile), scored by signalsFor with
 *      Merlin's observed transitions, history raises capped at FUNDING_HISTORY_MAX, a first-time member's open roles
 *      counted as events;
 *   3. the day: pickDaily with the member's memory (what was sent, the 30-day quiet, Why not), so a signal they already
 *      had is not counted again. A signal sent earlier today is counted, so the answer is the same before and after the
 *      day's run.
 *
 * Each company of the day gets one tier, from its best signal (never dressed up):
 *   high      an open role in the member's function (open now), or an event that happened (not a calendar mark, not a
 *             standing state) scored High
 *   building  an event scored Medium, or a calendar mark (a timing window opening, a tenure mark, a rehire gap) at High
 *             or Medium: nothing new happened at the company
 *   warming   a standing state ("Still a good time": a window still open, a gap still there), the fill the run already
 *             uses on a thin day. Labeled warming, never counted as high intent.
 * `supply` is the same count with no memory and no daily cap: every company the last RADAR_CARRY_DAYS could put in front
 * of the member, the ceiling the sources allow.
 */
import { tableInternals as T, type Member, type Seed, type State } from "../table";
import { FUNCTIONS, functionOf } from "../tableFields";
import { FUNDING_HISTORY_MAX, FUNDING_NEW_DAYS, fundingNote, raiseDay } from "../funding/types";
import { raisesInState } from "../funding/raises";
import { aboutAmount } from "../funding/sec";
import { detectSignals, fundingCompanies, isCalendar, observedTransitions, standingSignals } from "./signals";
import { icpIsEmpty, pickDaily, profileOf, signalsFor, type Scored } from "./match";
import { RADAR_CARRY_DAYS, RADAR_DAY_MAX, type RadarKind } from "./types";
import type { FundingEvent } from "./sources/funding";

/** The owner's goal: at least this many high-intent opportunities a member a day. */
export const COVERAGE_GOAL = 2;
const DAY = 86_400_000;

export type CoverageTier = "high" | "building" | "warming";
/** Why a member can get nothing at all: no function on file, "Other" (Crystal Ball has nothing for it), or no ideal client. */
export type NotReady = "no-function" | "other" | "no-icp";

export interface MemberCoverage {
  /** Internal member id: for the checks only, never printed. */
  memberId: string;
  /** The member's function ("Other" for none or Other). */
  fn: string;
  notReady?: NotReady;
  /** Today's companies by tier (at most RADAR_DAY_MAX in all, as the day holds). */
  high: number;
  building: number;
  warming: number;
  /** With no memory and no daily cap: what the last RADAR_CARRY_DAYS could show them. */
  supply: { high: number; building: number; warming: number };
  /** Today's high-intent companies by the kind of their best signal. */
  byKind: Partial<Record<RadarKind, number>>;
}

export interface FunctionCoverage {
  fn: string;
  members: number;
  /** Members Crystal Ball can match anything for (a function other than Other, and an ideal client). */
  ready: number;
  /** Members with at least COVERAGE_GOAL high-intent companies today. */
  covered: number;
  /** covered / members (0 with no members). */
  share: number;
  /** Members short of the goal today, and the opportunities missing in all (the sum of goal minus high, each at least 0). */
  short: number;
  shortfall: number;
  /** Members who reach the goal when building and warming companies fill the day (the honest fallback, labeled). */
  withFallback: number;
  /** Members whose supply (no memory, no cap) reaches the goal: what the sources could do if nothing had been sent. */
  supplyCovered: number;
  high: number;
  building: number;
  warming: number;
  byKind: Partial<Record<RadarKind, number>>;
  notReady: Partial<Record<NotReady, number>>;
}

export interface Coverage {
  day: string;
  goal: number;
  /** The look-back the signals were read over, in days. */
  windowDays: number;
  /** Signals found: events in the window and standing states, all members together. */
  signals: { events: number; standing: number; byKind: Partial<Record<RadarKind, number>> };
  members: MemberCoverage[];
  /** Every function on the platform (FUNCTIONS), in its order, members or not. */
  functions: FunctionCoverage[];
  total: Omit<FunctionCoverage, "fn">;
}

export interface CoverageOpts {
  goal?: number;
  /** Read the SEC filings the state keeps (the radar does with RN_FUNDING=1). Default true. */
  funding?: boolean;
  windowDays?: number;
}

/** The funding events the radar would read for this window, from the state alone (lib/funding/run.ts storedFundingEvents, without the load). */
export function fundingEventsOf(seed: Seed, s: State, sinceMs: number, nowMs: number): FundingEvent[] {
  if (!s.funding) return [];
  const ids = new Set(fundingCompanies(seed, s).map((c) => c.id));
  const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
  return raisesInState(s.funding)
    .filter((r) => {
      const at = Date.parse(r.at);
      const on = noon(raiseDay(r));
      return ids.has(r.companyId) && at > sinceMs && at <= nowMs && on <= nowMs + DAY && nowMs - on <= FUNDING_NEW_DAYS * DAY;
    })
    .map((r) => ({
      companyId: r.companyId,
      at: r.at,
      on: raiseDay(r),
      round: r.round,
      amount: r.sold != null ? aboutAmount(r.sold) : (r.about ?? null),
      source: r.source,
      note: fundingNote(raiseDay(r)),
      history: r.via === "history",
    }));
}

/** The member's function as the run reads it (lib/notify functionFor), "Other" for none. */
const fnOfMember = (s: State, m: Member): string | null => {
  const prof = s.profiles[m.id] ?? {};
  return prof.function ?? functionOf(prof.title || m.title);
};

/** One signal's tier, or null when it is no opportunity on the day (Low). */
export function tierOf(x: Pick<Scored, "kind" | "band" | "standing" | "reopen"> & { listed?: true }): CoverageTier | null {
  if (x.kind === "role") return "high";
  // A first-wave state still listed (a posting still up, a claim still on the website) counts as high at High.
  if (x.standing) return x.band === "Low" ? null : x.listed && x.band === "High" ? "high" : "warming";
  if (x.band === "Low") return null;
  if (isCalendar(x)) return "building";
  return x.band === "High" ? "high" : "building";
}
const TIER_RANK: Record<CoverageTier, number> = { high: 0, building: 1, warming: 2 };

/** The companies of a day, each at its best tier, with the kind behind each high one. */
function tally(xs: readonly Scored[]): { high: number; building: number; warming: number; byKind: Partial<Record<RadarKind, number>> } {
  const best = new Map<string, { tier: CoverageTier; kind: RadarKind }>();
  for (const x of xs) {
    const t = tierOf(x);
    if (!t) continue;
    const was = best.get(x.companyId);
    if (!was || TIER_RANK[t] < TIER_RANK[was.tier]) best.set(x.companyId, { tier: t, kind: x.kind });
  }
  const out = { high: 0, building: 0, warming: 0, byKind: {} as Partial<Record<RadarKind, number>> };
  for (const { tier, kind } of best.values()) {
    out[tier]++;
    if (tier === "high") out.byKind[kind] = (out.byKind[kind] ?? 0) + 1;
  }
  return out;
}

/** At most `max` raises the history backfill found (lib/radar/index.ts capHistoryFunding). */
const capHistory = <X extends { kind: string; history?: true }>(xs: X[], max = FUNDING_HISTORY_MAX): X[] => {
  let n = 0;
  return xs.filter((x) => !(x.kind === "funding" && x.history) || n++ < max);
};

/** Keep only what went before today: the answer is the same before and after the day's run. */
const beforeToday = (r: Record<string, string> | undefined, today: string): Record<string, string> =>
  Object.fromEntries(Object.entries(r ?? {}).filter(([, at]) => typeof at === "string" && at.slice(0, 10) < today));

const zeroFn = (fn: string): FunctionCoverage => ({
  fn, members: 0, ready: 0, covered: 0, share: 0, short: 0, shortfall: 0, withFallback: 0, supplyCovered: 0, high: 0, building: 0, warming: 0, byKind: {}, notReady: {},
});

/**
 * How many high-intent opportunities Merlin would show each member today, per function and in all. Pure: reads `seed`
 * and `s`, writes nothing. `nowMs`: the moment it is worked out for.
 */
export function dailyCoverage(seed: Seed, s: State, nowMs: number, opts: CoverageOpts = {}): Coverage {
  const goal = opts.goal ?? COVERAGE_GOAL;
  const windowDays = opts.windowDays ?? RADAR_CARRY_DAYS;
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const sinceMs = nowMs - windowDays * DAY;
  const funding = opts.funding === false ? [] : fundingEventsOf(seed, s, sinceMs, nowMs);
  const all = detectSignals(seed, s, sinceMs, nowMs, funding);
  const standing = standingSignals(seed, s, nowMs);
  const counts = observedTransitions(seed, s);
  const ctx = { counts, nowMs };
  const idx = T.memberIndex(seed, s);
  const signedIn = (id: string) => !!s.seen?.[id] || !!s.profiles?.[id] || s.members.some((x) => x.id === id);

  const byKind: Partial<Record<RadarKind, number>> = {};
  for (const x of all) byKind[x.kind] = (byKind[x.kind] ?? 0) + 1;

  const members: MemberCoverage[] = [];
  for (const m of idx.all) {
    if (!signedIn(m.id)) continue;
    const raw = fnOfMember(s, m);
    const fn = raw && (FUNCTIONS as readonly string[]).includes(raw) ? raw : "Other";
    const blank = { memberId: m.id, fn, high: 0, building: 0, warming: 0, supply: { high: 0, building: 0, warming: 0 }, byKind: {} };
    if (!raw) {
      members.push({ ...blank, notReady: "no-function" });
      continue;
    }
    if (fn === "Other") {
      members.push({ ...blank, notReady: "other" });
      continue;
    }
    const p = profileOf(seed, s, m.id, fn);
    if (!p.fn || icpIsEmpty(p.icp)) {
      members.push({ ...blank, notReady: "no-icp" });
      continue;
    }
    const mem = s.radar?.members?.[m.id];
    const sent = beforeToday(mem?.sent, today);
    const shown = beforeToday(mem?.shown, today);
    // A member Crystal Ball never wrote to before today: their open roles are news to them (the run's firstOnes).
    const first = !mem?.lastAt || mem.lastAt.slice(0, 10) >= today;
    const unsentKey = (x: Scored) => !sent[x.key] && !(x.of && sent[x.of]) && !(x.sameAs ?? []).some((k) => sent[k]);
    const firstOnes = first ? signalsFor(standing.filter((x) => x.kind === "role"), p, ctx).filter(unsentKey) : [];
    const scored = signalsFor(all, p, ctx);
    const events = scored.filter(unsentKey);
    const evKeys = new Set(events.map((x) => x.key));
    const extra = firstOnes.filter((x) => !(x.of && evKeys.has(x.of)));
    const mine = capHistory(extra.length ? [...events, ...extra].sort((a, b) => b.score - a.score || a.key.localeCompare(b.key)) : events);
    const still = signalsFor(firstOnes.length ? standing.filter((x) => x.kind !== "role") : standing, p, ctx);
    const day = pickDaily(mine, still, { sent, shown, out: mem?.out }, nowMs, RADAR_DAY_MAX).send;
    const t = tally(day);
    // Supply: every company the window could show, with nothing sent before and no cap on the day.
    const allRoles = signalsFor(standing.filter((x) => x.kind === "role"), p, ctx);
    const supplyDay = pickDaily(capHistory([...scored, ...allRoles]), still, { sent: {}, out: mem?.out }, nowMs, Number.MAX_SAFE_INTEGER).send;
    const sup = tally(supplyDay);
    members.push({ memberId: m.id, fn, high: t.high, building: t.building, warming: t.warming, supply: { high: sup.high, building: sup.building, warming: sup.warming }, byKind: t.byKind });
  }

  const fns = new Map<string, FunctionCoverage>(FUNCTIONS.map((f) => [f, zeroFn(f)]));
  const total = zeroFn("all");
  for (const x of members) {
    for (const c of [fns.get(x.fn)!, total]) {
      c.members++;
      if (!x.notReady) c.ready++;
      else c.notReady[x.notReady] = (c.notReady[x.notReady] ?? 0) + 1;
      if (x.high >= goal) c.covered++;
      else (c.short++, (c.shortfall += goal - x.high));
      if (x.high + x.building + x.warming >= goal) c.withFallback++;
      if (x.supply.high >= goal) c.supplyCovered++;
      c.high += x.high;
      c.building += x.building;
      c.warming += x.warming;
      for (const [k, n] of Object.entries(x.byKind)) c.byKind[k as RadarKind] = (c.byKind[k as RadarKind] ?? 0) + (n ?? 0);
    }
  }
  const share = (c: FunctionCoverage) => (c.share = c.members ? c.covered / c.members : 0);
  fns.forEach(share);
  share(total);
  const { fn: _all, ...tot } = total;
  void _all;
  return {
    day: today,
    goal,
    windowDays,
    signals: { events: all.length, standing: standing.length, byKind },
    members,
    functions: [...fns.values()],
    total: tot,
  };
}
