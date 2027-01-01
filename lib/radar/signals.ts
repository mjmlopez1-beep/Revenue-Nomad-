/**
 * The radar's signals, found in the table (server only). A signal here still carries internal ids
 * and the company's name: lib/radar/present.ts cuts it to what a member's plan shows before
 * anything leaves the server.
 *
 * When each one happened, and what counts:
 *   adjacent    a fractional leadership hire (a hire whose title doesn't read below Lead, as Recently
 *               hired counts them: isLeaderHire in app/post/model.ts) came into the table in the
 *               window: the day a member added the seat, the day the seat scan added it
 *               (SeedEngagement.addedAt), or the day a member named who took an open role
 *               (lib/hireAlerts.ts seatAddedTimes). Its start is in the last HIRE_FRESH_MONTHS: how
 *               much it still says is the timing curve's call (lib/radar/predict.ts timing), per member.
 *   role        an open role first seen by the scan in the window, still open, listed in its last
 *               scan, and posted in the last 14 days when the board says (the weekly email's "new").
 *   seat        a seat's end month was recorded in the window (a member added or corrected it), or
 *               its status became Ended, and it ended in the last 6 months. Leadership seats only.
 *   funding     an event from lib/radar/sources/funding.ts (SEC Form D filings with RN_FUNDING=1, lib/funding).
 *   sales-build the company's career feed went from no full-time sales hires (AE, SDR, BDR) to some,
 *               or rose by two or more in 30 days (State.salesBuild, lib/table.ts noteSalesHires).
 *   departure   a leader the company's own website listed for a function is gone from it, read OK
 *               both times (State.leaderDepartures, lib/table.ts saveLeaders).
 *   tenure      an active fractional seat reached 12 or 19 months (predict.ts TENURE_MARKS: the median and
 *               average of ended seats), on a day of that month spread by the seat. Typical tenure, said so.
 *   rehire      a fractional leadership seat that ended 3 months ago (a year-only end read as its December),
 *               still inside 24 months of its earliest end: the company has hired fractionals before.
 *   arrival     a leader the company's own website didn't list is on it now, read OK both times, team page
 *               both times (State.leaderArrivals, lib/table.ts saveLeaders).
 *   team-build  the career feed's full-time hires in marketing, engineering, finance, people or customer
 *               success rose by two or more in 30 days (State.teamBuild, lib/table.ts noteTeamHires).
 *   headcount   the company's size band rose into one the research ties a seat to (State.headcount).
 *   gap         a team page read in the window shows no leader in a function usual at the company's stage,
 *               and no fractional seat in it is on file (a state, emitted when a reading first shows it).
 *   investor-new-company  a firm's portfolio page (lib/investors) lists the company, first seen in the window and new
 *               in the last INVESTOR_NEW_DAYS (its deal's date when the page states one, else the day Merlin first saw
 *               it; never a firm's first read on its own). One signal per firm and company: who works with which firm
 *               is the member's own (lib/radar/match.ts reads it).
 *   investor-add-on       the firm's page states that a new company is an add-on to one of its platforms: at the
 *               platform company. Only when stated; never guessed.
 * A seat that came with the seed came into Merlin when the seed was built (seed.builtAt).
 * standingSignals: what is still true today, for a day with few fresh events (see there).
 * Firms kept for an admin's review are no clients: nothing there is a signal.
 *
 * Every signal also carries what Crystal Ball's likelihood reads (lib/radar/match.ts scoreFor): the
 * stage (revenue when the seat started, else the company's band now), the ownership type, the
 * company's recent fractional leadership seats, and, for an ended seat, why it ended.
 */
import { undatedSeat } from "../seatNow";
import { carriedAcross, committedVersion, isCommittedState, loadState, sameRecords, sameRecordsSteps, stateUnder, tableInternals as T, touchedBetween, type Seed, type State } from "../table";
import { isFullTimeRole } from "../matchRules";
import { roleLevel } from "../seniority";
import { LEADER_NEED_MIN } from "../opportunity";
import { roleWork, untitledRole, type RoleWork } from "../roleWork";
import { smallCompany } from "../decidesTitle";
import { FRACTIONAL_TYPES } from "../tableFields";
import { hireMonth, monthsAgo } from "../hired";
import { seatAddedTimes } from "../hireAlerts";
import { titleWithout } from "../scan/clean";
import { siteKey } from "../tableFields";
import { useFromBefore } from "../readShare";
import type { RadarKind } from "./types";
import type { FundingCompany, FundingEvent } from "./sources/funding";
import { raiseSignals } from "../funding/types";
import {
  GAP_FUNCTIONS, GAP_MIN_BAND, GAP_MIN_SHARE, GAP_STAGES, GAP_STARTS, HEADCOUNT_PRIORS, REHIRE_MONTHS, SIZE_BANDS, TENURE_MARKS, TENURE_UNTIL, countTransitions, countTransitionsSteps, dayInMonthMs, isStage, monthIndex, monthSpan, propensity, windowOpensMs,
  type SeatPoint, type TransitionCounts,
} from "./predict";
import { fnKnow, leaderDepartureOk, teamReadAt } from "../leaders/types";
import { datedByDay, leadershipByCompany, waveFindings, waveFindingsSteps, type WaveFinding, type WaveInfo } from "./wave1";
import { forAll, STEP_EVERY, runSliced, runSync, stepAt } from "./steps";
import { together } from "../stepping";
import { timed } from "../slow";
import { isNewHolding, newsDay } from "../investors/types";
import { peopleMovesEnabled } from "../people/moves";
import { peopleMoveFindingsSteps } from "../people/fromState";

/** An adjacent hire is news while its start is at most this many months ago (the longest timing window, lib/radar/predict.ts). */
export const HIRE_FRESH_MONTHS = 18;
/** An ended seat is news while its end is at most this many months ago. */
export const END_FRESH_MONTHS = 6;
/** A role the scan first saw is new while its posting is at most this old (when the board gives a date). */
const POSTED_WITHIN_MS = 14 * 24 * 60 * 60 * 1000;

/** The company facts a signal reads: free facts only (the name is for Pro, and only when the member can see it). */
export interface CompanyFacts {
  name: string;
  industry: string | null;
  employees: string | null;
  revenue: string | null;
  country: string | null;
  region: string | null;
  /** B2B, B2C or B2B2C, when on file (a rule reads it). */
  model?: string | null;
  /** The facts the ideal client's newer criteria read (sells to, customer size, model, motion, deal size, sales cycle), when on file. */
  fit?: import("../idealClient").FitFacts;
}

export interface RawSignal {
  /** Never the same key twice to a member: "role:<seat public id>", "hire:…", "end:…", "fund:<company public id>:<day>", "build:…:<day>", "gone:…:<function>:<day>". */
  key: string;
  kind: RadarKind;
  /** When Merlin saw it (the day it lists on): a seat added, a posting first seen, an end recorded. */
  at: string;
  atMs: number;
  /**
   * When the event itself happened (YYYY-MM-DD), where Merlin knows it and it differs from `at`: a
   * hire's start month (its first day), an ended seat's end month, a posting's own day. The page
   * dates the signal by this, so "New this week" means it happened this week, never that Merlin
   * noticed it this week (acceptance F5). Every kind sets it where the event has a date of its own (see
   * eventDay); a standing state with none is `ongoing` instead, never dated by today.
   */
  happened?: string;
  /** A state with no event date (a leadership gap a team page shows): the page says "Ongoing", never new, never at Now. */
  ongoing?: boolean;
  /** Internal ids: never sent. */
  companyId: string;
  engagementId: string | null;
  /** The function hired, the open role's, the ended seat's, the departed leader's. Null for funding and a sales build. */
  fn: string | null;
  /** An open role's title without the company's name or site in it. */
  title: string | null;
  /** role: fractional, interim, contract or full-time (lib/roleWork.ts). */
  work?: RoleWork | null;
  /** Funding only. `fundNote`: the source and month a filing gives ("SEC filing, Oct 2026"). */
  round?: string | null;
  amount?: string | null;
  fundNote?: string | null;
  /** Funding only: found by the history backfill (lib/funding), capped per member and run (FUNDING_HISTORY_MAX). */
  history?: true;
  co: CompanyFacts;
  /** Functions the company has a fractional hire in (any time), for "no fractional in your function yet". A fractional or interim leader on its website (lib/leaders) counts. */
  hiredFns: string[];
  /** Functions a full-time leader on the company's website leads, with the year since when ("" when it doesn't say). Left out when none. */
  ledFullTime?: Record<string, string>;
  /** Crystal Ball's stage: the revenue band when the seat started (on file), else the company's band now. */
  stage?: string | null;
  /** Ownership on file (OWNERSHIP_TYPES), or read from a seat's "PE deal". Null: Unknown. */
  owner?: string | null;
  /** adjacent: the hire's start month. */
  ym?: string | null;
  /** The company's fractional leadership seats that started in the last HIRE_FRESH_MONTHS (an adjacent hire's own included). */
  recent?: { fn: string; ym: string }[];
  /** seat: why it ended, when the seat holder said. */
  endReason?: string | null;
  /** sales-build: the count of full-time sales hires before and now. */
  /** `first: false`: none were listed before, but the company isn't small (or its size isn't on file), so it isn't read as a first team (lib/helpKind.ts). No line says "its first" either way. */
  build?: { from: number; to: number; first?: false };
  /**
   * departure: who was on file (full-time, fractional; the level) and the earlier read that listed them (YYYY-MM-DD). Never a name.
   * `late`: told by the title alone, the CEO among them (State.leaderDepartures). No day somebody was last listed: that points to one person.
   */
  gone?: { kind: string; level: string; seenAt?: string; late?: 1 };
  /**
   * What we know about who leads each function there (lib/leaders/types.ts fnKnow): when a team
   * page there was last read (in the last KNOWN_DAYS, else null: we haven't checked), and each
   * function with a full-time leader on its website or one members say is in place. Left out: unknown.
   */
  lead?: SignalLeads;
  /** adjacent: when the seat came into Merlin (the original signal's time). */
  addedMs?: number;
  /**
   * adjacent, re-surfaced: the hire came in earlier (its first signal, `of`, read Low because its
   * timing window hadn't opened), and a window may open in (from, to]. Scored per member
   * (lib/radar/match.ts): kept only when that member's window opens then and it reads Medium or High.
   */
  reopen?: { from: number; to: number };
  of?: string;
  /** tenure: the seat's start month, how many months in it is, and the mark it reached (TENURE_MARKS). */
  tenure?: { start: string; months: number; mark: number };
  /** rehire: the ended seat's end as on file ("2025-06", or a year alone) and the whole months since its latest possible end. */
  ended?: { end: string; months: number };
  /** arrival: the new leader's level and kind on the team page, and since when when it says. Never a name. */
  arrived?: { kind: string; level: string; since?: string };
  /** team-build: full-time hires in the function the career feed listed, before and now. */
  team?: { from: number; to: number };
  /** headcount: the size band before and now. */
  size?: { from: string; to: string };
  /** Not an event: a state still true today (a window open, a gap still there), only for a day with few fresh events (match.ts pickDaily). */
  standing?: boolean;
  /** A standing state is not offered when any of these keys went to the member (its own event did). */
  sameAs?: string[];
  /** Internal member id of a member who holds the seat: never sent their own seat. Internal: never sent. */
  holderId?: string | null;
  /**
   * Investors (investor-new-company, investor-add-on): the firm (internal id and name), the deal's day, platform or
   * add-on when stated, the add-on company (at its platform's signal), and the state of a Sales leader search there now
   * (an open Sales leadership role, or a Sales leader gone from its website or a Sales seat ended in the last 12 months).
   */
  inv?: { firmId: string; firm: string; day: string; deal?: "platform" | "add-on"; stake?: "control" | "minority"; addOn?: { companyId: string; name: string }; sales?: "open" | "left" };
  /** Functions with an active fractional seat there now (not ended), or a fractional or interim leader on its website. */
  activeFns?: string[];
  /**
   * Functions with a fractional leadership seat there that is still going and started in the last FILLED_MONTHS, with
   * its start month: a seat recently filled. In the member's own function it is no opening for them (match.ts matchWhy).
   */
  filled?: { fn: string; ym: string }[];
  /** A wave signal (lib/radar/wave1.ts): what it says, where it was read, and per function its likelihood and whether it meets the doc's High threshold. */
  w?: WaveInfo;
  /** Internal member id: shown to this member alone (their own connections). Never sent. */
  onlyFor?: string;
  /** Internal member ids it is never shown to (the members who reported a need). Never sent. */
  notFor?: string[];
  /** A standing state that still meets the doc's High threshold (a leader seat still listed inside 45 days): counted as high intent when it scores High. */
  listed?: true;
}

/** A fractional seat still going that started at most this many months ago was filled recently: no opening in its function. */
export const FILLED_MONTHS = 12;

/** A signal read off the calendar (a window opening, a tenure mark, a gap since an ended seat) or a standing state: nothing new happened at the company. */
export const isCalendar = (x: Pick<RawSignal, "kind" | "reopen" | "standing">) => !!x.reopen || !!x.standing || x.kind === "tenure" || x.kind === "rehire";

/** RawSignal.lead. */
export interface SignalLeads {
  teamAt: string | null;
  ft: Record<string, { how: string; level: string; since?: string; role?: string; confirmed: boolean }>;
}

type G = ReturnType<typeof T.graph>;
type EngNode = G["engagements"] extends Map<string, infer V> ? V : never;
type Tracks = ReturnType<typeof T.tracksOf>;

const named = (fn: string | null | undefined) => (fn && fn !== "Other" ? fn : null);

/** A fractional hire on file, read from the state the way isHire reads a member's view. */
export function isHireRaw(e: EngNode, s: State, tracks: Tracks): boolean {
  if (T.isOpenRole(e, s, tracks)) return false;
  if (e.source === "Demand scan" && !T.live(e, s, "operator")) return false;
  // A fractional service a firm named (outsourced accounting, freelance marketers): not a hire.
  if (e.service) return false;
  const type = T.live(e, s, "type");
  return !type || FRACTIONAL_TYPES.includes(type);
}
/** A fractional leader's hire (isLeaderHire): a hire whose stored title doesn't read below Lead. */
export const isLeaderRaw = (e: EngNode, s: State, tracks: Tracks) => isHireRaw(e, s, tracks) && !T.belowLead(T.live(e, s, "role"), T.live(e, s, "type"));

/**
 * Each company's facts per served state and graph, read once for every member (Warm paths and Crystal Ball read every
 * company's for each member: 7,400 companies times 25 members on the perf suite, each a geo read and a fit read).
 * Read them, never change them. A draft's are read every time.
 */
const factsKept = new WeakMap<G, WeakMap<State, Map<string, CompanyFacts | null>>>();
/**
 * The last facts read per graph, with the commit they were read on: carried to a newer state when no commit between
 * touched a part they are read from (factsBlind, set by lib/paths/ways.ts to WARM_BLIND: a writer's follows no longer
 * read 7,400 companies' facts again for the next member). scripts/test-fresh.mts checks companyFacts reads none of them.
 */
const factsLast = new WeakMap<G, { ver: number; per: Map<string, CompanyFacts | null> }>();
let factsBlind: ReadonlySet<string> | null = null;
export function useFactsBlind(blind: ReadonlySet<string>): void {
  factsBlind = blind;
}
export function companyFacts(g: G, s: State, companyId: string): CompanyFacts | null {
  s = stateUnder(s);
  if (!isCommittedState(s)) return companyFactsNow(g, s, companyId);
  let byState = factsKept.get(g);
  if (!byState) factsKept.set(g, (byState = new WeakMap()));
  let per = byState.get(s);
  if (!per) {
    const ver = committedVersion(s);
    const last = factsLast.get(g);
    per = last && factsBlind && carriedAcross(last.ver, s, factsBlind, { came: true }) ? last.per : new Map();
    byState.set(s, per);
    if (ver !== null && !(last && last.ver > ver)) factsLast.set(g, { ver, per });
  }
  let f = per.get(companyId);
  if (f === undefined) per.set(companyId, (f = companyFactsNow(g, s, companyId)));
  return f;
}
function companyFactsNow(g: G, s: State, companyId: string): CompanyFacts | null {
  const c = g.companies.get(companyId);
  if (!c) return null;
  const geo = T.geoOf(c, s);
  return {
    name: c.name,
    industry: T.live(c, s, "industry"),
    employees: T.live(c, s, "employees"),
    revenue: T.live(c, s, "revenue"),
    country: geo.country,
    region: geo.region,
    model: T.live(c, s, "businessModel"),
    fit: T.fitFactsOf(c, s),
  };
}

/** The companies on Merlin, as a funding provider is asked about them. */
export function fundingCompanies(seed: Seed, s: State): FundingCompany[] {
  const g = T.graph(seed, s);
  const firms = T.firmsInReview(seed, s);
  return [...g.companies.values()].filter((c) => !firms.has(c.id)).map((c) => ({ id: c.id, name: c.name, domain: siteKey(T.live(c, s, "website")) || null }));
}

/**
 * A company's ownership as Crystal Ball reads it: the company fact, else "PE-backed" when a seat
 * holder said a PE deal was why the seat came about. Nothing is guessed from a name. Null: Unknown.
 */
export function ownershipOf(s: State, companyId: string, seats: EngNode[]): string | null {
  const v = s.values[`${companyId}.ownership`];
  if (v?.status === "live" && v.value) return v.value;
  if (seats.some((e) => (T.live(e, s, "whyNow") ?? "").split(", ").includes("PE deal"))) return "PE-backed";
  return null;
}

/** A seat's stage: the revenue band when it started (the seat's own "Revenue at the time"), else the company's band now. */
export function stageOf(s: State, e: EngNode | null, companyRevenue: string | null): string | null {
  const then = e ? T.live(e, s, "revenue") : null;
  return isStage(then) ? then : isStage(companyRevenue) ? companyRevenue : null;
}

/**
 * Every fractional or interim leadership seat with a start month, for counting transitions
 * (lib/radar/predict.ts countTransitions). Firms in review are left out. Counts only leave here.
 */
export function seatPoints(seed: Seed, s: State): SeatPoint[] {
  return runSync(seatPointsSteps(seed, s));
}
function* seatPointsSteps(seed: Seed, s: State): Generator<void, SeatPoint[]> {
  let step = 0;
  stepAt("seat-points");
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const firms = T.firmsInReview(seed, s);
  const out: SeatPoint[] = [];
  for (const e of g.engagements.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    if (firms.has(e.companyId) || !isLeaderRaw(e, s, tracks)) continue;
    const fn = named(T.fnOf(e, s));
    const start = T.live(e, s, "start");
    if (!fn || !start || !/^\d{4}(-\d{2})?$/.test(start)) continue;
    const c = g.companies.get(e.companyId);
    out.push({ companyId: e.companyId, fn, ym: start, stage: stageOf(s, e, c ? T.live(c, s, "revenue") : null) as SeatPoint["stage"] });
  }
  return out;
}

/**
 * The passes below read the whole table and are the same for every member: on the served state they are kept for the
 * minute (and the seed), so every member's Crystal Ball, Warm paths and way in read one pass instead of one each. A draft
 * an action is changing is never kept. Read what comes back, never change it.
 */
/**
 * Per state, the passes of the last few minutes, each minute's apart. One map for one minute used to be replaced whenever
 * a caller of another minute asked (2026-12-22: a warm at 04:22:59 and a read at 04:23:00 took turns wiping each other's
 * passes, so the read worked the whole pass out at once on the thread, and four warms ran the same pass side by side).
 */
const passMemo = new WeakMap<State, { seed: Seed; byMinute: Map<number, Map<string, unknown>> }>();
const MINUTES_KEPT = 3; // hours kept, each hour's passes apart (the name stays from when a pass was per minute)
let passBuilds = 0;
let coldBuilds = 0;
const coldKeys: string[] = [];
/** For the checks (scripts/test-warmfix.mts): how many whole-table passes ran on the served state, not read from the memo. */
export const passStats = () => ({ builds: passBuilds, cold: coldBuilds, coldKeys: [...coldKeys] });
/** The last passes kept, and the state they were worked out on: a later state whose records read the same takes them over. */
let lastPass: { s: State; seed: Seed; byMinute: Map<number, Map<string, unknown>> } | null = null;
/** Members' connections files and their Google network: a signal from one is that member's alone, and leaves with the file. */
export const MEMBER_FILES = ["paths", "network"] as const;
/**
 * The passes read parts that no table record does, so sameRecords passes over them: members' own files (above), and what
 * the jobs count of a company's size, sales team, teams and departments (a rise is a signal). A change to any of them works
 * the passes out again, and leaves the shared table as it is. scripts/test-read-models.mts reads what the passes read and
 * fails on one not named here.
 */
export const PASS_OWN_PARTS = [...MEMBER_FILES, "headcount", "salesBuild", "teamBuild", "deptHeadcount"] as const;
const ownPartsSame = (a: State, b: State) => PASS_OWN_PARTS.every((k) => (a as unknown as Record<string, unknown>)[k] === (b as unknown as Record<string, unknown>)[k]);
/** The minute's passes kept for this served state (carried from the one before when its records read the same). */
function passesOf(seed: Seed, s: State, nowMs: number): Map<string, unknown> {
  // The passes are everyone's: worked out on a state one member's network was left out of, they would be wrong for the rest.
  if (stateUnder(s) !== s) throw new Error("the shared passes are read from the state served (stateUnder)");
  const minute = Math.floor(nowMs / HOUR_MS);
  let m = passMemo.get(s);
  if (!m || m.seed !== seed) passMemo.set(s, (m = { seed, byMinute: new Map() }));
  let by = m.byMinute.get(minute);
  if (!by) {
    // A change no record reads (a sign-in, credits, a follow, a member's own pipeline) keeps the minute's passes (sameRecords).
    const prev = lastPass;
    const carried = prev && prev.s !== s && prev.seed === seed ? prev.byMinute.get(minute) : undefined;
    by = carried && ownPartsSame(prev!.s, s) && sameRecords(seed, prev!.s, s) ? carried : new Map<string, unknown>();
    hourOfMap.set(by, minute);
    m.byMinute.set(minute, by);
    // The oldest minutes go: only the last few are asked for.
    for (const k of [...m.byMinute.keys()].sort((a, b) => a - b)) if (m.byMinute.size > MINUTES_KEPT && k !== minute) m.byMinute.delete(k);
  }
  if (lastPass?.s !== s) lastPass = { s, seed, byMinute: m.byMinute };
  return by;
}
/**
 * What passesOf asks at once after a save, made ready in steps: whether every record still reads as it did on the state the
 * last passes were kept for (each fact, seat and person of both: 20 to 60 ms in one piece at 12,000 companies).
 */
async function sameFirst(seed: Seed, s: State, nowMs: number): Promise<void> {
  const minute = Math.floor(nowMs / HOUR_MS);
  // Another save may land while it looks: then the last passes are another state's, and that one is asked about.
  for (let i = 0; i < 3; i++) {
    const last = lastPass;
    if (!last || last.s === s || last.seed !== seed || !last.byMinute.has(minute) || passMemo.get(s)?.byMinute.has(minute) || !ownPartsSame(last.s, s)) return;
    await sameReady(seed, last.s, s);
    if (lastPass === last) return;
  }
}
const sameReady = (seed: Seed, a: State, b: State) => runSliced(sameRecordsSteps(seed, a, b), "same");
/**
 * A pass worked out at once on a served state: it holds the server's thread for the whole pass. Every reader on a served
 * state warms first (warmPasses, in steps); one that did not is said in the log by the pass's name, and refused outright
 * under RN_STRICT_PASSES=1 (the checks), so a cold read cannot come back unnoticed.
 */
function coldPass(key: string) {
  coldBuilds++;
  const name = key.replace(/:.*$/, "");
  if (coldKeys.length < 50) coldKeys.push(name);
  if (process.env.RN_STRICT_PASSES === "1") throw new Error(`cold pass ${name}: warm first (warmPasses)`);
  // The checks' servers (scripts/test-all.sh serve): said whatever RN_SLOW says, and the suite fails on it.
  if (process.env.RN_STRICT_PASSES === "log") console.log(`COLD PASS ${name}`);
}
/**
 * Served while the new answer is worked out (owner decisions, 2026-12-22): the shared passes of the last state they were
 * worked out on, for every reader at once, while one refresh at a time works out the newest state's in steps in the
 * background, started at most every REFRESH_GAP_MS. At the turn of the hour (the same records) and after a commit that
 * changed records alike: shared signals may show a few seconds late; nobody waits for a pass but the first after a start.
 *
 * Never across what must not show a moment longer (staleSafe): a company removed or merged, a firm put in review or
 * removed, a person's name taken down, an opt-out (leaders removed, a forget), a member's closure, or a privacy setting
 * (a hidden name, the Fractionals directory, partners off, a display name). Those read the pass worked out anew.
 * What a member decides for themself (their profile, ideal client, ball tuning, unlocks, targets, Not now) is applied
 * from the current state at read time, outside these passes, as before.
 *
 * Only the passes themselves: never the reading of the table a pass is worked out from ("read").
 */
const STALE_KEYS = new Set(["detect", "standing", "fills", "dates"]);
const REFRESH_GAP_MS = () => {
  const n = Number(process.env.RN_PASS_REFRESH_GAP_MS);
  return Number.isFinite(n) && n >= 0 ? n : 30_000;
};
/** Each pass's last answer worked out, with the state and hour it was worked out for. */
const lastWorked = new Map<string, { s: State; seed: Seed; hour: number; v: unknown }>();
// MEMBER_FILES too: a signal from a member's connections file or network never outlives the file.
const STALE_UNSAFE = new Set([...MEMBER_FILES, "companyMerges", "removedFirms", "firmReview", "notMine", "names", "leadersRemoved", "namesOffIds", "forgets", "closures", "seatPrivate", "seed"]);
const privacyOf = (s: State, id: string) => {
  const p = s.profiles?.[id] as { nameHidden?: boolean; partnersOff?: boolean; fractionals?: boolean; displayName?: string } | undefined;
  return `${!!p?.nameHidden}|${!!p?.partnersOff}|${p?.fractionals ?? ""}|${p?.displayName ?? ""}`;
};
const safeKept = new WeakMap<State, { a: WeakRef<State>; ok: boolean }>();
/** True when every pass worked out on `a` may be served for `b` until `b`'s own is ready. */
export function staleSafe(seed: Seed, a: State, b: State): boolean {
  if (a === b) return true;
  const hit = safeKept.get(b);
  if (hit && hit.a.deref() === a) return hit.ok;
  const ok = staleSafeOf(seed, a, b);
  safeKept.set(b, { a: new WeakRef(a), ok });
  return ok;
}
function staleSafeOf(seed: Seed, a: State, b: State): boolean {
  const t = touchedBetween(a, b);
  if (!t) return false;
  for (const k of t) if (STALE_UNSAFE.has(k)) return false;
  if (t.has("profiles")) {
    for (const id of new Set([...Object.keys(a.profiles ?? {}), ...Object.keys(b.profiles ?? {})])) if (privacyOf(a, id) !== privacyOf(b, id)) return false;
  }
  if (t.has("companies") || t.has("contacts") || t.has("engagements")) {
    // Nothing on file the old passes name may be gone: every company, seat and person still there.
    const ga = T.graph(seed, a);
    const gb = T.graph(seed, b);
    for (const id of ga.companies.keys()) if (!gb.companies.has(id)) return false;
    for (const [id, e] of ga.engagements) if (gb.engagements.get(id)?.companyId !== e.companyId) return false;
    for (const id of ga.contacts.keys()) if (!gb.contacts.has(id)) return false;
  }
  return true;
}
let staleServed = 0;
let waitedRuns = 0;
/**
 * States some reader was given a pass from before: whatever is worked out from it must not be kept for the state (a
 * member's Crystal Ball days, Your network's list, a way in): kept, it would outlive the refresh. Cleared once the
 * state's own passes are in.
 */
const tainted = new WeakSet<State>();
/** False while a reader of `s` may have been given a pass from before: work out from it, but keep nothing for `s`. */
export const passesFresh = (s: State): boolean => !tainted.has(stateUnder(s));
/**
 * What a cache may keep beside an answer worked out on `s`: the same token later means the same passes. A state served
 * passes from before has a token of its own until its own passes are in; then FRESH, so what was kept meanwhile is
 * worked out again.
 */
const FRESH: object = {};
/** `given`: the pass from before its reader was given, where there is one. */
function taint(s: State, given?: unknown) {
  s = stateUnder(s);
  if (!tainted.has(s)) {
    tainted.add(s);
    const v = committedVersion(s);
    if (v !== null) taintedAt.add(v);
    if (taintedAt.size > 200) taintedAt.delete(taintedAt.values().next().value as number);
    taintTokens.set(s, {});
  }
  if (goneAt.has(given as object)) taintTokens.get(s)!.old = given as object;
}
/** The commits served passes from before: an answer worked out on one is not kept past its few seconds (lib/table.ts useStateHolds). */
const taintedAt = new Set<number>();
export const passesFromBefore = (version: number): boolean => taintedAt.has(version);
useFromBefore(passesFromBefore);
/** `old`: a pass the last release's code made. Once that one may be given no more, neither may what was kept with the token. */
const taintTokens = new WeakMap<State, { old?: object }>();
export function passToken(s: State): object {
  s = stateUnder(s);
  if (!tainted.has(s)) return FRESH;
  const t = taintTokens.get(s);
  if (t?.old && gone(t.old)) taintTokens.set(s, {});
  return taintTokens.get(s) ?? FRESH;
}
/** For the checks: how many reads were answered from the passes of a state before (or of the hour before). */
export const staleStats = () => ({ served: staleServed, waited: waitedRuns });
/**
 * How long each pass last took to work out: one quicker than STALE_MIN_MS is worked out anew rather than served from
 * before (a small table, the checks), since waiting for it costs about nothing.
 */
const passMs = new Map<string, number>();
const STALE_MIN_MS = () => {
  const n = Number(process.env.RN_PASS_STALE_MIN_MS);
  return Number.isFinite(n) && n >= 0 ? n : 250;
};
/** Passes that may not be given after a time, by the pass itself: the ones the last release's code made (passFile.ts). */
const goneAt = new WeakMap<object, number>();
const gone = (v: unknown): boolean => !!v && typeof v === "object" && Date.now() >= (goneAt.get(v) ?? Infinity);
/** The passes from the disk standing in now, and which of this hour's own are not in yet: said in the log when the last one is. */
let standIn: { from: number; of: Set<unknown>; wait: Set<string> } | null = null;
function noteOwn(key: string, x: unknown) {
  if (!standIn || standIn.of.has(x) || !standIn.wait.delete(key) || standIn.wait.size) return;
  console.log(`kept passes: this hour's are ready and take over, ${((Date.now() - standIn.from) / 1000).toFixed(1)} s after the kept ones began to stand in`);
  standIn = null;
}
/** The pass `key` for `s` from before: the hour before on the same state, else the last state worked out, when safe. */
function staleFor(seed: Seed, s: State, nowMs: number, key: string): unknown {
  if (!STALE_KEYS.has(key) || nowMs !== asOfOf(nowMs)) return undefined;
  if ((passMs.get(key) ?? Infinity) < STALE_MIN_MS()) return undefined;
  const hour = Math.floor(nowMs / HOUR_MS);
  const own = passMemo.get(s)?.byMinute;
  let v = own?.get(hour - 1)?.get(key);
  if (gone(v)) v = undefined;
  const w = lastWorked.get(key);
  if (v === undefined && w && !gone(w.v) && w.s !== s && w.seed === seed && w.hour >= hour - 1 && staleSafe(seed, w.s, s)) v = w.v;
  if (v === undefined) return undefined;
  staleServed++;
  taint(s, v);
  scheduleRefresh(seed, s, nowMs);
  return v;
}
/**
 * Whether a member's Crystal Ball days can be read on `s` at `nowMs` without working a whole pass out at once: every
 * shared pass is kept for the hour, or can be served from before (staleFor's rules, read here without serving), and so
 * are the transition counts. Read only, no side effect.
 */
export function passesReady(seed: Seed, s: State, nowMs: number): boolean {
  s = stateUnder(s);
  if (!isCommittedState(s)) return true;
  const asOf = asOfOf(nowMs);
  const hour = Math.floor(asOf / HOUR_MS);
  const by = passMemo.get(s)?.seed === seed ? passMemo.get(s)!.byMinute.get(hour) : undefined;
  for (const key of STALE_KEYS) {
    if (by?.has(key)) continue;
    // A pass known to be quick (a small table) is worked out when read: about no wait, the answer exact.
    if ((passMs.get(key) ?? Infinity) < STALE_MIN_MS()) continue;
    const before = passMemo.get(s)?.byMinute.get(hour - 1)?.get(key);
    if (before !== undefined && !gone(before)) continue;
    const w = lastWorked.get(key);
    if (w && !gone(w.v) && w.s !== s && w.seed === seed && w.hour >= hour - 1 && staleSafe(seed, w.s, s)) continue;
    return false;
  }
  if (countsMemo.has(s)) return true;
  const c = lastCounts;
  return !!c && c.s !== s && c.seed === seed && staleSafe(seed, c.s, s);
}
/**
 * Transition counts for a read that only shows them (Your network's odds): kept, else safe from before, else the last
 * counts worked out while this state's are worked out in steps in the background (the state marked so nothing is kept
 * from it); worked out at once only when none were ever worked out (the first read after a start).
 */
export function observedTransitionsShown(seed: Seed, s: State): TransitionCounts {
  s = stateUnder(s);
  if (!isCommittedState(s)) return observedTransitions(seed, s);
  const c = countsMemo.get(s) ?? countsBefore(seed, s);
  if (c) return c;
  const last = lastCounts;
  if (last && last.seed === seed) {
    taint(s);
    void observedTransitionsSliced(seed, s).catch(() => undefined);
    return last.c;
  }
  return observedTransitions(seed, s);
}
/** A state a reader was given an answer from before (a member's last Crystal Ball while the passes are worked out). */
export const taintState = (s: State): void => taint(s);
/** Untainted once every pass is kept for it (nothing from before any more). */
export function untaintIfKept(seed: Seed, s: State, nowMs: number): void {
  s = stateUnder(s);
  const by = passMemo.get(s)?.byMinute.get(Math.floor(asOfOf(nowMs) / HOUR_MS));
  if (by && [...STALE_KEYS].every((k) => by.has(k)) && countsMemo.has(s)) tainted.delete(s);
}
/** One refresh at a time, for the newest state asked about, at most every REFRESH_GAP_MS. */
let refreshWant: { seed: Seed; s: State; nowMs: number } | null = null;
let refreshRunning = false;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let refreshLast = 0;
let refreshRuns = 0;
/** `waiting`: one is due and waits for its gap; until it is in, passes from before are rightly served. */
export const refreshStats = () => ({ runs: refreshRuns, running: refreshRunning, waiting: !!refreshTimer });
function scheduleRefresh(seed: Seed, s: State, nowMs: number) {
  if (!refreshWant || refreshWant.s !== s || refreshWant.nowMs < nowMs) refreshWant = { seed, s, nowMs };
  if (refreshRunning || refreshTimer) return;
  const wait = Math.max(0, refreshLast + REFRESH_GAP_MS() - Date.now());
  refreshTimer = setTimeout(runRefresh, wait);
  (refreshTimer as { unref?: () => void }).unref?.();
}
async function runRefresh() {
  refreshTimer = null;
  const w = refreshWant;
  refreshWant = null;
  if (!w || !refresh) return;
  refreshRunning = true;
  refreshLast = Date.now();
  refreshRuns++;
  try {
    // Behind the pages being drawn (after a restart: everyone's).
    if (quiet) await quiet();
    // The newest state served, not the one asked about: a later commit makes the older one moot.
    const cur = await loadState();
    const s2 = isCommittedState(cur) ? cur : w.s;
    await refresh(w.seed, s2, Math.max(w.nowMs, Date.now()));
  } catch (e) {
    // The next read asks again.
    passesFailed(e);
  } finally {
    refreshRunning = false;
    const next = refreshWant as { seed: Seed; s: State; nowMs: number } | null;
    if (next) scheduleRefresh(next.seed, next.s, next.nowMs);
  }
}
/**
 * This release's code can't work the hour's passes out: said by the error's name alone, and the last release's are given no more, so
 * the pages say so at once and the check after a release sees it. Behind them it would look well for ten minutes, then fail for everyone.
 */
function passesFailed(e: unknown): void {
  console.error(`crystal ball: this hour's passes failed (${e instanceof Error ? e.name : "an error"})`);
  for (const v of standIn?.of ?? []) if (goneAt.has(v as object)) goneAt.set(v as object, 0);
}
/** The background refresh of a state's passes (warmPasses, in steps, worked out anew): set below, once warmPasses exists. */
let refresh: ((seed: Seed, s: State, nowMs: number) => Promise<void>) | null = null;
/** A pass's answer kept: the state it is kept for becomes the last state worked out. */
/** The hour a map of passes is kept for. */
const hourOfMap = new WeakMap<Map<string, unknown>, number>();
const nowOf = (by: Map<string, unknown>) => hourOfMap.get(by) ?? null;
function keepPass(seed: Seed, s: State, by: Map<string, unknown>, key: string, x: unknown) {
  if (by.size > 64) by.clear();
  by.set(key, x);
  noteOwn(key, x);
  if (!STALE_KEYS.has(key) || nowOf(by) === null) return;
  const w = lastWorked.get(key);
  const va = committedVersion(s);
  const vb = w ? committedVersion(w.s) : null;
  if (va !== null && (vb === null || va >= vb)) lastWorked.set(key, { s, seed, hour: nowOf(by)!, v: x });
}
function passKept<X>(seed: Seed, s: State, nowMs: number, key: string, f: () => X): X {
  if (!isCommittedState(s)) return f();
  const by = passesOf(seed, s, nowMs);
  if (by.has(key)) return by.get(key) as X;
  const before = staleFor(seed, s, nowMs, key);
  if (before !== undefined) return before as X;
  // A pass known to be quick (passMs under STALE_MIN_MS, a small table) is no hold of the thread worth refusing.
  if (!key.startsWith("read") && !((passMs.get(key) ?? Infinity) < STALE_MIN_MS())) coldPass(key);
  passBuilds++;
  const t0 = performance.now();
  const x = f();
  const ms = performance.now() - t0;
  passMs.set(key, ms);
  if (ms >= 200 && process.env.RN_SLOW !== "off") console.log(`slow cold pass ${key.replace(/:.*$/, "")} ${Math.round(ms)}ms`);
  keepPass(seed, s, by, key, x);
  return x;
}
/** Passes under way in steps, by the minute's kept passes and key: a second caller waits for the same one. */
const passesUnderWay = new WeakMap<Map<string, unknown>, Map<string, Promise<unknown>>>();
/**
 * passKept in steps (lib/radar/steps.ts runSliced): the same pass, kept the same way, worked out while giving the
 * thread back every slice. A draft an action is changing is never kept (and never worked out here: actions run at once).
 */
async function passKeptSliced<X>(seed: Seed, s: State, nowMs: number, key: string, steps: () => Generator<void, X>, fresh = false): Promise<X> {
  if (!isCommittedState(s)) return runSync(steps());
  if (restore) await (restoring ??= restore(seed, s).catch(() => undefined));
  await sameFirst(seed, s, nowMs);
  const by = passesOf(seed, s, nowMs);
  // `fresh`: never one the last release's code made (kept as the hour before's, which a look begun before the turn of the hour asks for).
  const kept = () => by.has(key) && !(fresh && goneAt.has(by.get(key) as object));
  if (kept()) return by.get(key) as X;
  // A pass from before while the refresh works this one out (staleFor): nobody waits on it.
  if (!fresh) {
    const before = staleFor(seed, s, nowMs, key);
    if (before !== undefined) return before as X;
  }
  let under = passesUnderWay.get(by);
  if (!under) passesUnderWay.set(by, (under = new Map()));
  const going = under.get(key);
  // A reader (not the refresh) waiting on a whole pass: only the first after a start should ever do this.
  if (!fresh) waitedRuns++;
  if (going) return going as Promise<X>;
  const began = performance.now();
  const run = forAll(() => runSliced(steps(), key.replace(/:.*$/, ""))).then(
    (x) => {
      under.delete(key);
      // Its time with the thread given back included: what a reader waiting on it would wait.
      passMs.set(key, performance.now() - began);
      if (kept()) return by.get(key) as X;
      passBuilds++;
      keepPass(seed, s, by, key, x);
      return x;
    },
    (e) => {
      under.delete(key);
      throw e;
    },
  );
  under.set(key, run);
  return run;
}

/* ---------- the passes across a restart (lib/radar/passFile.ts) ---------- */
let restore: ((seed: Seed, s: State) => Promise<void>) | null = null;
let restoring: Promise<void> | null = null;
/** Read the passes kept on the disk before the first pass is worked out, once. */
export function useRestore(f: typeof restore): void {
  restore = f;
  restoring = null;
}
/** What a refresh in the background waits for before it takes the thread. */
let quiet: (() => Promise<void>) | null = null;
export const useQuiet = (f: typeof quiet): void => void (quiet = f);
/** The passes every member's days read, as plain data: the found signals, the standing states, the seats filled and the observed moves. */
export interface KeptPasses {
  detect: DetectEntry[];
  standing: RawSignal[];
  fills: Map<string, { fn: string; ym: string }[]>;
  counts: TransitionCounts;
}
/** The hour's passes for this state, or null until all of them are worked out. */
export function passesKept(seed: Seed, s: State, hour: number): KeptPasses | null {
  if (!isCommittedState(s)) return null;
  const by = passesOf(seed, s, hour * HOUR_MS);
  const counts = countsMemo.get(s);
  return by.has("detect") && by.has("standing") && by.has("fills") && counts ? ({ detect: by.get("detect"), standing: by.get("standing"), fills: by.get("fills"), counts } as KeptPasses) : null;
}
/**
 * Passes read from the disk for this state. `own`: this hour's, as if worked out here. Else they are kept as the hour
 * before's, which readers are given while this hour's are worked out (staleFor), never past `until` (made by the last
 * release's code). One worked out already stays.
 */
export function putPasses(seed: Seed, s: State, hour: number, p: KeptPasses, own: boolean, until?: number): void {
  if (!isCommittedState(s)) return;
  if (!own) {
    if (until !== undefined) for (const k of ["detect", "standing", "fills"] as const) goneAt.set(p[k], until);
    standIn = { from: Date.now(), of: new Set([p.detect, p.standing, p.fills]), wait: new Set(["detect", "standing", "fills"]) };
  }
  const at = own ? hour : hour - 1;
  const by = passesOf(seed, s, at * HOUR_MS);
  for (const k of ["detect", "standing", "fills"] as const) if (!by.has(k)) keepPass(seed, s, by, k, p[k]);
  if (own && !countsMemo.has(s)) keepCounts(seed, s, p.counts);
}

const countsMemo = new WeakMap<State, TransitionCounts>();
/** The last counts worked out, and the state they were worked out on: served from before as the passes are (staleFor). */
let lastCounts: { s: State; seed: Seed; c: TransitionCounts } | null = null;
const keepCounts = (seed: Seed, s: State, c: TransitionCounts) => {
  countsMemo.set(s, c);
  const va = committedVersion(s);
  const vb = lastCounts ? committedVersion(lastCounts.s) : null;
  if (va !== null && (vb === null || va >= vb)) lastCounts = { s, seed, c };
};
/** Nothing a record reads changed since the last counts (a visit, a follow, credits): they are this state's own, as the passes are (passesOf). */
function countsSame(seed: Seed, s: State): TransitionCounts | undefined {
  const w = lastCounts;
  if (!w || w.s === s || w.seed !== seed || !isCommittedState(s) || !ownPartsSame(w.s, s) || !sameRecords(seed, w.s, s)) return undefined;
  keepCounts(seed, s, w.c);
  return w.c;
}
function countsBefore(seed: Seed, s: State): TransitionCounts | undefined {
  const w = lastCounts;
  if (!w || w.s === s || w.seed !== seed || !isCommittedState(s)) return undefined;
  const same = countsSame(seed, s);
  if (same) return same;
  if (!staleSafe(seed, w.s, s)) return undefined;
  staleServed++;
  taint(s);
  scheduleRefresh(seed, s, asOfOf(Date.now()));
  return w.c;
}
/** Merlin's observed transitions (A -> B by stage), for the Beta update. Kept per state. */
export function observedTransitions(seed: Seed, s: State): TransitionCounts {
  s = stateUnder(s);
  const c = countsMemo.get(s) ?? countsBefore(seed, s);
  if (c) return c;
  const out = countTransitions(seatPoints(seed, s));
  if (isCommittedState(s)) keepCounts(seed, s, out);
  else countsMemo.set(s, out);
  return out;
}
function* transitionSteps(seed: Seed, s: State): Generator<void, TransitionCounts> {
  return yield* countTransitionsSteps(yield* seatPointsSteps(seed, s));
}
/** observedTransitions with its pass over every seat in steps (lib/radar/steps.ts). `fresh`: never the counts from before. */
export async function observedTransitionsSliced(seed: Seed, s: State, fresh = false): Promise<TransitionCounts> {
  s = stateUnder(s);
  const last = lastCounts;
  if (last && last.s !== s && last.seed === seed && !countsMemo.has(s) && isCommittedState(s) && ownPartsSame(last.s, s)) await sameReady(seed, last.s, s);
  const c = countsMemo.get(s) ?? (fresh ? countsSame(seed, s) : countsBefore(seed, s));
  if (c) return c;
  const out = await runSliced(transitionSteps(seed, s), "transitions");
  const had = countsMemo.get(s);
  if (had) return had;
  if (isCommittedState(s)) keepCounts(seed, s, out);
  else countsMemo.set(s, out);
  return out;
}

/**
 * Every whole-table pass a member's Crystal Ball days read (lib/radar/index.ts dayRowsOf), worked out in steps and kept
 * as the sync readers keep them, so the days that follow read them from the memo instead of holding the thread for
 * seconds (production, 2026-12-21: 7 to 15 seconds a pass). A pass already kept costs nothing; on a draft, nothing runs.
 */
refresh = async (seed, s, nowMs) => {
  if (!isCommittedState(s)) return;
  await T.prepare(seed, s);
  const asOf = asOfOf(nowMs);
  await timed("refresh.detect:all", () => passKeptSliced(seed, s, asOf, "detect", () => detectEntriesSteps(seed, s, wideFrom(asOf), asOf, [], Infinity), true));
  await timed("refresh.standing:all", () => passKeptSliced(seed, s, asOf, "standing", () => standingSteps(seed, s, asOf), true));
  await timed("refresh.fills:all", () => passKeptSliced(seed, s, asOf, "fills", () => recentFillsSteps(seed, s, asOf), true));
  await timed("refresh.dates:all", () => passKeptSliced(seed, s, asOf, "dates", () => signalDatesSteps(seed, s, asOf), true));
  await observedTransitionsSliced(seed, s, true);
  tainted.delete(s);
};
/** The state's own passes of this hour, never ones from before: what is stored for others to read (lib/views, passFile.ts) is made from these. */
export const freshPasses = (seed: Seed, s: State, nowMs: number): Promise<void> => refresh!(seed, s, nowMs);
/**
 * What goes out or is kept for good is this release's (lib/jobs.ts, lib/radar runDay): while passes the last release's code made stand
 * in, which are for pages alone, it waits for this hour's. Nothing to wait for otherwise. One that fails is said, and the caller goes on
 * to meet it itself (passesFailed).
 */
export async function pastStandIn(seed: Seed, s: State, nowMs: number): Promise<void> {
  if (restore) await (restoring ??= restore(seed, s).catch(() => undefined));
  if ([...(standIn?.of ?? [])].some((v) => goneAt.has(v as object))) await freshPasses(seed, s, nowMs).catch(passesFailed);
}
export async function warmPasses(seed: Seed, s: State, sinceMs: number, nowMs: number): Promise<void> {
  s = stateUnder(s);
  if (!isCommittedState(s)) return;
  // Timed, waits included ("…:all"): the log says how long a warm took beside the longest stretch of each pass in it.
  await timed("warm.detect:all", () => detectSignalsSliced(seed, s, sinceMs, nowMs));
  await timed("warm.standing:all", () => standingSignalsSliced(seed, s, nowMs));
  await timed("warm.fills:all", () => recentFillsSliced(seed, s, nowMs));
  await timed("warm.transitions:all", () => observedTransitionsSliced(seed, s));
  await timed("warm.dates:all", () => signalDatesSliced(seed, s, nowMs));
}

const monthOfMs = (ms: number) => {
  const d = new Date(ms);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

/** The seat is over: its status says Ended (or Closed), or its end is a month or year already past. */
function seatEnded(e: EngNode, s: State, nowMs: number): boolean {
  const status = T.live(e, s, "status");
  if (status === "Ended" || status === "Closed") return true;
  if (status === "Active") return false;
  const end = monthSpan(T.live(e, s, "end"));
  return !!end && end.to < monthOfMs(nowMs);
}

/**
 * The shared reading of the table a run's signals (and standing states) are made from: each pass gets its own list to
 * push into, over one reading of the table. On the served state the reading is kept for the minute with the passes
 * (passKept), so the signals, the standing states and the fills read one, and each company's part of a signal (its
 * facts, hires, leaders, recent and filled seats, ownership) is worked out once, not once per signal (production's
 * table pushes some 200,000 signals a minute; 2026-12-21 a pass held the thread 7 to 15 seconds).
 */
function readTable(seed: Seed, s: State, nowMs: number, hiMs = nowMs) {
  const r = passKept(seed, s, nowMs, hiMs > nowMs ? "read" : `read:${nowMs}`, () => readShared(seed, s, nowMs, hiMs));
  const out: RawSignal[] = [];
  const push = (x: Omit<RawSignal, "co" | "hiredFns" | "atMs"> & { atMs?: number }) => r.pushInto(out, x);
  return { ...r, out, push };
}
/** readTable for a pass in steps: the first wave (the reading's one long part) is worked out in steps too. */
function* readTableSteps(seed: Seed, s: State, nowMs: number, hiMs = nowMs): Generator<void, TableRead> {
  stepAt("graph");
  yield* T.graphSteps(seed, s);
  stepAt("read");
  yield* seatsSteps(seed, s);
  yield;
  const r = readTable(seed, s, nowMs, hiMs);
  yield;
  stepAt("read-wave");
  yield* r.waveSteps();
  return r;
}
/** Each company's seats, in the graph's order. Kept for a served state's graph, in steps where the reader can wait (readTableSteps): read it, never change it. */
const seatsKept = new WeakMap<object, Map<string, EngNode[]>>();
const seatsGoing = new WeakMap<object, Generator<void, Map<string, EngNode[]>>>();
function* seatsSteps(seed: Seed, s: State): Generator<void, Map<string, EngNode[]>> {
  const g = T.graph(seed, s);
  const make = function* () {
    let step = 0;
    const by = new Map<string, EngNode[]>();
    for (const e of g.engagements.values()) {
      if ((++step & STEP_EVERY) === 0) yield;
      const l = by.get(e.companyId);
      if (l) l.push(e);
      else by.set(e.companyId, [e]);
    }
    if (isCommittedState(s)) seatsKept.set(g, by);
    return by;
  };
  return yield* isCommittedState(s) ? together(seatsGoing, g, () => seatsKept.get(g), make) : make();
}
function readShared(seed: Seed, s: State, nowMs: number, hiMs: number) {
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const firms = T.firmsInReview(seed, s);
  const idx = T.memberIndex(seed, s);

  // Each company's seats, and the functions it has a hire in.
  const byCompany = runSync(seatsSteps(seed, s));
  const leadsKind = (companyId: string) =>
    Object.entries(s.leaders?.[companyId]?.functions ?? {})
      .filter(([, l]) => l.kind === "fractional" || l.kind === "interim")
      .map(([fn]) => fn);
  const hiredFnsMemo = new Map<string, string[]>();
  const hiredFns = (companyId: string) => {
    let h = hiredFnsMemo.get(companyId);
    if (!h) {
      h = [...new Set([...(byCompany.get(companyId) ?? []).filter((e) => isHireRaw(e, s, tracks)).map((e) => named(T.fnOf(e, s))), ...leadsKind(companyId)].filter((x): x is string => !!x))];
      hiredFnsMemo.set(companyId, h);
    }
    return h;
  };
  const activeMemo = new Map<string, string[]>();
  const activeFns = (companyId: string) => {
    let h = activeMemo.get(companyId);
    if (!h) {
      h = [
        ...new Set(
          [...(byCompany.get(companyId) ?? []).filter((e) => isHireRaw(e, s, tracks) && !seatEnded(e, s, nowMs) && !undatedSeat(T.live(e, s, "status"), T.live(e, s, "start"), T.live(e, s, "end"))).map((e) => named(T.fnOf(e, s))), ...leadsKind(companyId)].filter((x): x is string => !!x),
        ),
      ];
      activeMemo.set(companyId, h);
    }
    return h;
  };
  // The company's fractional leadership seats of the last HIRE_FRESH_MONTHS, oldest first.
  const recentOf = (companyId: string) =>
    (byCompany.get(companyId) ?? [])
      .filter((e) => isLeaderRaw(e, s, tracks))
      .flatMap((e) => {
        const fn = named(T.fnOf(e, s));
        const ym = hireMonth(T.live(e, s, "start"));
        return fn && ym && monthsAgo(ym, nowMs) <= HIRE_FRESH_MONTHS && monthsAgo(ym, nowMs) >= 0 ? [{ fn, ym }] : [];
      })
      .sort((a, b) => a.ym.localeCompare(b.ym));
  // The company's fractional leadership seats still going that started in the last FILLED_MONTHS: seats filled recently.
  const filledOf = (companyId: string) =>
    (byCompany.get(companyId) ?? [])
      .filter((e) => isLeaderRaw(e, s, tracks) && !seatEnded(e, s, nowMs))
      .flatMap((e) => {
        const fn = named(T.fnOf(e, s));
        const ym = hireMonth(T.live(e, s, "start"));
        return fn && ym && monthsAgo(ym, nowMs) <= FILLED_MONTHS && monthsAgo(ym, nowMs) >= 0 ? [{ fn, ym }] : [];
      });
  const leadsMemo = new Map<string, SignalLeads>();
  const leadsOf = (companyId: string): SignalLeads => {
    let l = leadsMemo.get(companyId);
    if (!l) {
      const rec = s.leaders?.[companyId] ?? null;
      const said = s.leaderReports?.[companyId] ?? {};
      const ft: SignalLeads["ft"] = {};
      for (const fn of new Set([...Object.keys(rec?.functions ?? {}), ...Object.keys(said)])) {
        const k = fnKnow(rec, said[fn], fn, nowMs);
        if (k.s === "full-time") ft[fn] = { how: k.how, level: k.level, ...(k.since ? { since: k.since } : {}), ...(k.role ? { role: k.role } : {}), confirmed: k.confirmed };
      }
      leadsMemo.set(companyId, (l = { teamAt: teamReadAt(rec, nowMs), ft }));
    }
    return l;
  };
  const holderOf = (e: EngNode | null) => (e ? T.seatHolder(s, idx, e.id, T.valueOf(e, s, "operator"))?.id ?? null : null);
  // A company's part of every signal there, worked out once (null: a firm in review, or no company on file). Shared by
  // the signals of one company: read them, never change them.
  type CoPart = { co: CompanyFacts; hiredFns: string[]; activeFns: string[]; filled: { fn: string; ym: string }[]; ledFullTime: Record<string, string> | null; lead: SignalLeads; owner: string | null; recent: { fn: string; ym: string }[] };
  const partMemo = new Map<string, CoPart | null>();
  const partOf = (companyId: string): CoPart | null => {
    let p = partMemo.get(companyId);
    if (p !== undefined) return p;
    const co = firms.has(companyId) ? null : companyFacts(g, s, companyId);
    if (!co) p = null;
    else {
      const ft = Object.entries(s.leaders?.[companyId]?.functions ?? {}).filter(([, l]) => l.kind === "full-time");
      p = {
        co,
        hiredFns: hiredFns(companyId),
        activeFns: activeFns(companyId),
        filled: filledOf(companyId),
        ledFullTime: ft.length ? Object.fromEntries(ft.map(([fn, l]) => [fn, l.since?.slice(0, 4) ?? ""])) : null,
        lead: leadsOf(companyId),
        owner: ownershipOf(s, companyId, byCompany.get(companyId) ?? []),
        recent: recentOf(companyId),
      };
    }
    partMemo.set(companyId, p);
    return p;
  };
  const pushInto = (out: RawSignal[], x: Omit<RawSignal, "co" | "hiredFns" | "atMs"> & { atMs?: number }) => {
    const p = partOf(x.companyId);
    if (!p) return;
    const e = x.engagementId ? g.engagements.get(x.engagementId) ?? null : null;
    const holderId = holderOf(e);
    out.push({
      ...x,
      atMs: x.atMs ?? Date.parse(x.at),
      co: p.co,
      hiredFns: p.hiredFns,
      activeFns: p.activeFns,
      ...(p.filled.length ? { filled: p.filled } : {}),
      ...(holderId ? { holderId } : {}),
      ...(p.ledFullTime ? { ledFullTime: p.ledFullTime } : {}),
      lead: p.lead,
      stage: stageOf(s, e, p.co.revenue),
      owner: p.owner,
      recent: p.recent,
    });
  };
  // When each seat came into Merlin: its own time, else the seed's build for a seat that came with the seed.
  const added = seatAddedTimes(seed, s);
  const seedIds = new Set(seed.engagements.map((e) => e.id));
  const builtMs = Date.parse(seed.builtAt ?? "");
  const addedOf = (e: EngNode): number | undefined => added.get(T.pubId(e.id)) ?? (seedIds.has(e.id) && Number.isFinite(builtMs) ? builtMs : undefined);
  // The first wave's findings (lib/radar/wave1.ts), read once for the events and the standing states.
  const history = leadershipByCompany(s);
  let wave: WaveFinding[] | null = null;
  const waveOf = () => (wave ??= waveFindings({ s, nowMs, hiMs, g, leadsOf, hiredFns, firms }, history));
  function* waveSteps(): Generator<void, WaveFinding[]> {
    if (!wave) {
      const found = yield* waveFindingsSteps({ s, nowMs, hiMs, g, leadsOf, hiredFns, firms }, history);
      wave ??= found;
    }
    return wave;
  }
  // Each company's gaps at a moment (gapsAt), shared by the passes that read this reading (the events and the standing states).
  const gapsKept = new Map<string, Gap[]>();
  return { g, tracks, firms, history, pushInto, addedOf, hiredFns, activeFns, leadsOf, filledOf, waveOf, waveSteps, gapsKept, byCompanyOf: (companyId: string) => byCompany.get(companyId) };
}
type TableRead = ReturnType<typeof readTable>;

/** A fractional seat (Fractional, or no type on file) still going, with a start month: what a tenure mark reads. Interim, advisory and project seats end by design. */
function tenureSeat(e: EngNode, s: State, tracks: Tracks, nowMs: number): { fn: string; start: string; m: number } | null {
  if (!isLeaderRaw(e, s, tracks) || seatEnded(e, s, nowMs)) return null;
  const type = T.live(e, s, "type");
  if (type && type !== "Fractional") return null;
  const fn = named(T.fnOf(e, s));
  const start = T.live(e, s, "start");
  const m = start && /^\d{4}-\d{2}$/.test(start) ? monthIndex(start) : null;
  return fn && start && m !== null ? { fn, start, m } : null;
}

/** An ended fractional leadership seat with an end on file, read defensively (a year alone spans the year): what a rehire reads. */
function endedSeat(e: EngNode, s: State, tracks: Tracks, nowMs: number): { fn: string; end: string; span: { from: number; to: number } } | null {
  if (!isLeaderRaw(e, s, tracks) || !seatEnded(e, s, nowMs)) return null;
  const fn = named(T.fnOf(e, s));
  const end = T.live(e, s, "end");
  const span = monthSpan(end);
  return fn && end && span ? { fn, end, span } : null;
}

/** A leadership gap at a company, by function, from its own team page: none when the page wasn't read lately (KNOWN_DAYS). */
type Gap = { fn: string; stage: string; at: string; key: string };
function gapsAt(r: TableRead, s: State, companyId: string, nowMs: number): Gap[] {
  const k = `${nowMs}|${companyId}`;
  let hit = r.gapsKept.get(k);
  if (!hit) r.gapsKept.set(k, (hit = gapsOf(r, s, companyId, nowMs)));
  return hit;
}
function gapsOf(r: TableRead, s: State, companyId: string, nowMs: number): Gap[] {
  const rec = s.leaders?.[companyId];
  const teamAt = teamReadAt(rec ?? null, nowMs);
  if (!rec || !teamAt || rec.ok === false) return [];
  const c = r.g.companies.get(companyId);
  if (!c) return [];
  const stage = T.live(c, s, "revenue");
  const band = T.live(c, s, "employees");
  if (!isStage(stage) || !GAP_STAGES.includes(stage) || !band || SIZE_BANDS.indexOf(band) < SIZE_BANDS.indexOf(GAP_MIN_BAND)) return [];
  const lead = r.leadsOf(companyId);
  const hired = r.hiredFns(companyId);
  // Dated by when this reading of the page was first seen, not by the latest re-read: reading every team page again
  // (a new reader, the 75-day refresh) must not move every old gap into Today and the last 7 days.
  const at = rec.hashAt && rec.hashAt < teamAt ? rec.hashAt : teamAt;
  return GAP_FUNCTIONS.filter((fn) => !rec.functions[fn] && !rec.quiet?.includes(fn) && !lead.ft[fn] && !hired.includes(fn) && propensity(fn, stage) >= GAP_MIN_SHARE).map((fn) => ({
    fn,
    stage,
    at,
    // The same reading of the page is the same gap: a new key only when what the page lists changed.
    key: `gap:${T.pubId(companyId)}:${fn}:${(rec.hash ?? "none").slice(0, 10)}`,
  }));
}

/**
 * Every signal that happened after `sinceMs` and by `nowMs`. `funding` are the events the funding
 * source returned for the same window. Newest first.
 */
/** A month ("2026-10") as its first day, never after today. */
const monthDay = (ym: string, nowMs: number) => {
  const d = `${ym}-01`;
  const today = new Date(nowMs).toISOString().slice(0, 10);
  return d > today ? today : d;
};

/** A month index (year * 12 + month - 1) as its first day, never after today. */
const monthIdxDay = (m: number, nowMs: number) => monthDay(`${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`, nowMs);
/** "2026-09" (or "2026-09-14") as the month's first day; a year alone, or nothing, is no date. */
const sinceDay = (since: string | null | undefined, nowMs: number) => (since && /^\d{4}-\d{2}/.test(since) ? monthDay(since.slice(0, 7), nowMs) : undefined);
/** A departure told by the title alone. Every CEO's is, also one recorded before the mark was kept (Dec 31, 2026). */
const toldLate = (x: { fn: string; late?: 1 }): boolean => !!x.late || x.fn === "Executive";
/** When a leader of this function was last seen gone from the company's website, by nowMs (the day a gap there began, as far as Merlin knows). */
type Leadership = ReturnType<typeof leadershipByCompany>;
const leftDay = (history: Leadership, companyId: string, fn: string, nowMs: number) =>
  (history.departures.get(companyId) ?? [])
    .filter((x) => x.fn === fn && !toldLate(x) && Date.parse(x.at) <= nowMs && leaderDepartureOk(x))
    .map((x) => x.at.slice(0, 10))
    .sort()
    .pop();
/** A gap's date: the day its leader left, where Merlin saw one leave; else none (a state: "Ongoing"). */
const gapDate = (history: Leadership, companyId: string, fn: string, nowMs: number): Pick<RawSignal, "happened" | "ongoing"> => {
  const d = leftDay(history, companyId, fn, nowMs);
  return d ? { happened: d } : { ongoing: true };
};

/** The first wave's context on a table (lib/radar/wave1.ts), for the checks (scripts/test-signals-wave1.mts). */
export function waveCtxFor(seed: Seed, s: State, nowMs: number) {
  const r = readTable(seed, s, nowMs);
  return { s, nowMs, hiMs: nowMs, g: r.g, leadsOf: r.leadsOf, hiredFns: r.hiredFns, firms: r.firms };
}
/** The same in steps, as of the hour, from the reading every pass shares: what the picks read (lib/picks/engine.ts). */
export function* waveCtxSteps(seed: Seed, s: State, nowMs: number) {
  s = stateUnder(s);
  yield* T.graphSteps(seed, s);
  yield* seatsSteps(seed, s);
  const asOf = asOfOf(nowMs);
  const r = readTable(seed, s, asOf, hourEnd(asOf));
  return { s, nowMs: asOf, hiMs: hourEnd(asOf), g: r.g, leadsOf: r.leadsOf, hiredFns: r.hiredFns, firms: r.firms };
}

export function detectSignals(seed: Seed, s: State, sinceMs: number, nowMs: number, funding: FundingEvent[] = [], opts: DetectOpts = {}): RawSignal[] {
  s = stateUnder(s);
  if (funding.length) return runSync(detectSteps(seed, s, sinceMs, nowMs, funding));
  const lo = wideFrom(nowMs);
  if (sinceMs < lo || opts.own || pastHour(nowMs)) return passKept(seed, s, nowMs, `detect:${sinceMs}`, () => runSync(detectSteps(seed, s, sinceMs, nowMs, funding)));
  // Every window of the hour from one pass (the widest, as of the hour), each window's answer kept beside it.
  const asOf = asOfOf(nowMs);
  const entries = passKept(seed, s, asOf, "detect", () => runSync(detectEntriesSteps(seed, s, lo, asOf, [], Infinity)));
  return windowOf(seed, s, asOf, entries, sinceMs);
}
/**
 * The widest window the shared pass covers: DETECT_WIDE_DAYS before the start of the minute the passes are kept for, so
 * every caller of the minute reads one pass. A window reaching further back gets a pass of its own.
 */
const DETECT_WIDE_DAYS = 100;
/**
 * The shared passes are worked out as of the hour (owner decision, 2026-12-22): their time rules (window edges, posting
 * age, team-page freshness, year windows, tenure marks, reopen days) read the hour's start, so one pass serves the whole
 * hour; signals are shown by day, and an hour's start is always on the same UTC day as now. A record written after the
 * hour's start shows at once all the same, in every kind (owner decision, 2026-12-22): ages are counted from the hour's
 * start, while a record's own date only has to be inside the hour (`hiMs`, hourEnd), so one dated in a later hour waits for it.
 */
export const HOUR_MS = 3_600_000;
export const asOfOf = (nowMs: number) => Math.floor(nowMs / HOUR_MS) * HOUR_MS;
/** The last moment of an hour: a record dated by then is in the hour's pass, one dated later (a clock ahead, a future date) is not. */
export const hourEnd = (nowMs: number) => asOfOf(nowMs) + HOUR_MS - 1;
/**
 * A moment asked for in an hour gone by (a check, a backfill): its own pass at that moment, bounded by it. Never a reader still
 * at work as the hour turns: the pass it warmed is the one of its own moment's hour, and it reads that one after the turn too
 * (before 2026-12-23 it looked for one nobody had warmed, and worked it out at once). No request lives as long as TURN_MS.
 */
const TURN_MS = 10 * 60_000;
const pastHour = (nowMs: number) => asOfOf(nowMs) < asOfOf(Date.now() - TURN_MS);
/**
 * `own`: the window's own pass, worked out at the caller's moment, never the minute's shared one. For a run that picks up
 * where its last run stopped (the watch, the radar's runs): a signal between the shared pass's moment and the caller's
 * would fall between two runs.
 */
export interface DetectOpts {
  own?: boolean;
}
const wideFrom = (nowMs: number) => asOfOf(nowMs) - DETECT_WIDE_DAYS * 86_400_000;
/** For the checks: one window worked out on its own, and from the widest pass of the minute (they must be equal). */
export const detectCheck = {
  own: (seed: Seed, s: State, sinceMs: number, nowMs: number) => runSync(detectSteps(seed, s, sinceMs, nowMs, [])),
  shared: (seed: Seed, s: State, sinceMs: number, nowMs: number) => resolveDetect(runSync(detectEntriesSteps(seed, s, wideFrom(nowMs), nowMs, [], nowMs)), sinceMs),
  /** The shared pass as the app reads it: as of the hour, every committed record. */
  asOf: (seed: Seed, s: State, sinceMs: number, nowMs: number) => resolveDetect(runSync(detectEntriesSteps(seed, s, wideFrom(nowMs), asOfOf(nowMs), [], Infinity)), sinceMs),
  asOfOf,
  wideFrom,
};
/**
 * One window's signals from the shared pass, kept with the pass (the last few windows asked for: a window's start can be
 * any moment, so they are never kept with the passes themselves, whose map is cleared past 64 keys).
 */
const windowsKept = new WeakMap<DetectEntry[], Map<number, RawSignal[]>>();
function windowOf(_seed: Seed, s: State, _nowMs: number, entries: DetectEntry[], sinceMs: number): RawSignal[] {
  if (!isCommittedState(s)) return resolveDetect(entries, sinceMs);
  let m = windowsKept.get(entries);
  if (!m) windowsKept.set(entries, (m = new Map()));
  let out = m.get(sinceMs);
  if (!out) {
    if (m.size >= 16) m.delete(m.keys().next().value as number);
    m.set(sinceMs, (out = resolveDetect(entries, sinceMs)));
  }
  return out;
}
/** detectSignals in steps (lib/radar/steps.ts): the same answer, kept the same way, giving the thread back as it goes. */
export function detectSignalsSliced(seed: Seed, s: State, sinceMs: number, nowMs: number, funding: FundingEvent[] = [], opts: DetectOpts = {}): Promise<RawSignal[]> {
  s = stateUnder(s);
  if (funding.length) return runSliced(detectSteps(seed, s, sinceMs, nowMs, funding), "detect");
  const lo = wideFrom(nowMs);
  if (sinceMs < lo || opts.own || pastHour(nowMs)) return passKeptSliced(seed, s, nowMs, `detect:${sinceMs}`, () => detectSteps(seed, s, sinceMs, nowMs, funding));
  const asOf = asOfOf(nowMs);
  return passKeptSliced(seed, s, asOf, "detect", () => detectEntriesSteps(seed, s, lo, asOf, [], Infinity)).then((entries) => windowOf(seed, s, asOf, entries, sinceMs));
}
function* detectSteps(seed: Seed, s: State, sinceMs: number, nowMs: number, funding: FundingEvent[]): Generator<void, RawSignal[]> {
  return resolveDetect(yield* detectEntriesSteps(seed, s, sinceMs, nowMs, funding), sinceMs);
}
/**
 * One found signal of the pass, for every window from the pass's own (`lo`) on: a signal whose only tie to the window is
 * its moment (most), or a pick that works out the window's own answer (a seat that ended, an adjacent hire's window that
 * opens: their moment or reopen depend on the window). resolveDetect(entries of lo, since) for any since >= lo is exactly
 * the pass worked out for since, in the same order.
 */
/** Plain data, so a pass can be stored and read back (no function, no member's plan or permission in it). */
type DetectEntry =
  | RawSignal
  // A seat that ended: dated by the end's write when that is in the window, else by the status's.
  | { pick: "end"; byEnd: RawSignal | null; endAt: number; byStatus: RawSignal | null; statusAt: number }
  // An adjacent hire's window opening again: the first opening in the window, for a seat on file before the window.
  | { pick: "open"; base: RawSignal; at: number; opens: number[] };
/** The format of a stored pass (DetectEntry): a pass stored under another number is worked out again. */
export const DETECT_FORMAT = 8;
function pickOf(e: Exclude<DetectEntry, RawSignal>, since: number): RawSignal | null {
  if (e.pick === "end") return e.byEnd && e.endAt > since ? e.byEnd : e.byStatus && e.statusAt > since ? e.byStatus : null;
  if (e.at > since) return null;
  const opens = e.opens.filter((ms) => ms > since);
  if (!opens.length) return null;
  const first = Math.min(...opens);
  return { ...e.base, at: new Date(first).toISOString(), atMs: first, reopen: { from: since, to: e.base.reopen!.to } };
}
function resolveDetect(entries: DetectEntry[], sinceMs: number): RawSignal[] {
  const out: RawSignal[] = [];
  for (const e of entries) {
    if ("pick" in e) {
      const x = pickOf(e, sinceMs);
      if (x) out.push(x);
    } else if (e.atMs > sinceMs) out.push(e);
  }
  return out.sort((a, b) => b.atMs - a.atMs);
}
function* detectEntriesSteps(seed: Seed, s: State, sinceMs: number, nowMs: number, funding: FundingEvent[], hiMs = nowMs): Generator<void, DetectEntry[]> {
  let step = 0;
  // The latest a record's own date may be: the shared pass's whole hour (hourEnd), else the caller's moment.
  const byMs = Math.min(hiMs, hourEnd(nowMs));
  const r = yield* readTableSteps(seed, s, nowMs, byMs);
  stepAt("detect");
  const { g, tracks, addedOf } = r;
  const entries: DetectEntry[] = [];
  const one: RawSignal[] = [];
  // The signal as the table's reading makes it (r.pushInto), or none (a firm kept for review, no company on file).
  const make = (x: Parameters<typeof r.pushInto>[1]): RawSignal | null => {
    one.length = 0;
    r.pushInto(one, x);
    return one[0] ?? null;
  };
  const push = (x: Parameters<typeof r.pushInto>[1]) => {
    const y = make(x);
    if (y) entries.push(y);
  };
  // A moment the time rules work out (a window opening, a tenure mark, a rehire day): by the pass's moment (`nowMs`, the
  // as-of hour on the shared pass). A moment a record carries (a seat added, a posting seen, a page read, a write): by
  // `byMs`, the hour's end on the shared pass, so a fact written after the as-of moment shows at once and one dated in the
  // future (a clock ahead, a wrong date) waits for its hour.
  const inWindow = (ms: number) => Number.isFinite(ms) && ms > sinceMs && ms <= nowMs;
  const inRec = (ms: number) => Number.isFinite(ms) && ms > sinceMs && ms <= byMs;

  stepAt("adjacent");
  // 1. Adjacent hires: leadership seats that came into the table in the window.
  const added = seatAddedTimes(seed, s);
  for (const e of g.engagements.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    const at = added.get(T.pubId(e.id));
    if (at === undefined || !inRec(at)) continue;
    const fn = named(T.fnOf(e, s));
    if (!fn || !isLeaderRaw(e, s, tracks)) continue;
    const ym = hireMonth(T.live(e, s, "start"));
    if (!ym || monthsAgo(ym, nowMs) > HIRE_FRESH_MONTHS) continue;
    push({ key: `hire:${T.pubId(e.id)}`, kind: "adjacent", at: new Date(at).toISOString(), atMs: at, happened: monthDay(ym, nowMs), companyId: e.companyId, engagementId: e.id, fn, title: null, ym, addedMs: at });
  }

  stepAt("adjacent-open");
  // 1b. Adjacent hires that came in earlier (a seat that came with the seed came in when it was built), whose timing
  // window may open in this window: each once more (key "…:open"), on a day of the month spread by the seat
  // (predict.ts windowOpensMs), scored per member (lib/radar/match.ts keeps it only when their window opens now and
  // it reads Medium or High).
  for (const e of g.engagements.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    const at = addedOf(e);
    // A seat that came in after a window's start is no reopen in that window: the pick says so per window.
    if (at === undefined || !Number.isFinite(at)) continue;
    const ym = hireMonth(T.live(e, s, "start"));
    if (!ym || monthsAgo(ym, nowMs) > HIRE_FRESH_MONTHS || monthsAgo(ym, nowMs) < 0) continue;
    const opensLo = GAP_STARTS.map((a) => windowOpensMs(ym, a, e.id)).filter((ms) => inWindow(ms) && ms > at);
    if (!opensLo.length) continue;
    const fn = named(T.fnOf(e, s));
    if (!fn || !isLeaderRaw(e, s, tracks)) continue;
    const key = `hire:${T.pubId(e.id)}`;
    const happened = monthDay(ym, nowMs);
    // Made once with the first opening of the pass's own window; each window's pick moves its moment and reopen span.
    const first = Math.min(...opensLo);
    const base = make({ key: `${key}:open`, of: key, kind: "adjacent", at: new Date(first).toISOString(), atMs: first, happened, companyId: e.companyId, engagementId: e.id, fn, title: null, ym, addedMs: at, reopen: { from: sinceMs, to: nowMs } });
    if (base) entries.push({ pick: "open", base, at, opens: opensLo });
  }

  stepAt("roles");
  // 2. Open roles the scan first saw in the window.
  for (const t of tracks.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    const at = Date.parse(t.firstSeen);
    if (t.closedAt || t.backlog || !inRec(at) || T.isUnseen(t)) continue;
    const posted = Date.parse(t.postedAt ?? "");
    if (Number.isFinite(posted) && nowMs - posted > POSTED_WITHIN_MS) continue;
    const e = g.engagements.get(t.engagementId);
    // A company hiring now (lib/oppKind.ts companyHiring): a talent network's call is none, and a listing through an
    // intermediary is filed under the poster, never the client it does not name.
    if (!e || !T.hiringRole(g, e, s, tracks) || T.offBarRole(e, s, tracks, true) || underLeader(s, e)) continue;
    const fn = named(T.fnOf(e, s));
    if (!fn) continue;
    const c = g.companies.get(e.companyId);
    const work = roleWork(T.live(e, s, "role"), T.live(e, s, "type"));
    const fallback = untitledRole(fn, work);
    const raw = T.live(e, s, "role");
    let title = raw ? titleWithout(raw, c?.name ?? "", T.live(c, s, "website") ?? null, fallback).trim() : fallback;
    if (!title || title.length > 90 || /https?:|www\.|@/i.test(title)) title = fallback;
    // Dated by the posting's own day; a board that gives none: the day the scan first saw it, the earliest Merlin knows.
    push({ key: `role:${T.pubId(e.id)}`, kind: "role", at: t.firstSeen, happened: (Number.isFinite(posted) && posted <= nowMs ? new Date(posted).toISOString() : t.firstSeen).slice(0, 10), companyId: e.companyId, engagementId: e.id, fn, title, work });
  }

  stepAt("ended");
  // 3. Seats that just ended: the end (or the status Ended) was recorded in the window.
  for (const e of g.engagements.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    const end = s.values[`${e.id}.end`];
    const status = s.values[`${e.id}.status`];
    const endAt = end && end.status === "live" && hireMonth(end.value) ? Date.parse(end.at) : NaN;
    const statusAt = status && status.status === "live" && status.value === "Ended" ? Date.parse(status.at) : NaN;
    if (!inRec(endAt) && !inRec(statusAt)) continue;
    if (T.live(e, s, "status") === "Active" || T.live(e, s, "end") === "Ongoing") continue;
    const ym = hireMonth(T.live(e, s, "end"));
    // Ended with no month on file: the status change is the news. With a month, it ended lately.
    if (ym && monthsAgo(ym, nowMs) > END_FRESH_MONTHS) continue;
    const fn = named(T.fnOf(e, s));
    if (!fn || !isLeaderRaw(e, s, tracks)) continue;
    // Dated by the end's own write when that is in the window, else by the status's: which one depends on the window.
    const endReason = T.live(e, s, "endReason");
    const sig = (at: number) => make({ key: `end:${T.pubId(e.id)}`, kind: "seat", at: new Date(at).toISOString(), atMs: at, ...(ym ? { happened: monthDay(ym, nowMs) } : {}), companyId: e.companyId, engagementId: e.id, fn, title: null, endReason });
    const byEnd = inRec(endAt) ? sig(endAt) : null;
    const byStatus = inRec(statusAt) ? sig(statusAt) : null;
    entries.push({ pick: "end", byEnd, endAt, byStatus, statusAt });
  }

  stepAt("funding");
  // 4. Funding, from the source (SEC filings with RN_FUNDING=1, else nothing).
  for (const f of funding) {
    if ((++step & STEP_EVERY) === 0) yield;
    const at = Date.parse(f.at);
    if (!inRec(at) || !g.companies.has(f.companyId)) continue;
    // A raise under FUNDING_SIGNAL_MIN_USD is no growth signal (owner audit 2026-12-03): it stays a fact on the record.
    if (!raiseSignals(f.amount)) continue;
    // Dated by the day the raise happened (its first sale, else its filing) where the source says, else the day it was reported.
    const on = f.on && /^\d{4}-\d{2}-\d{2}$/.test(f.on) && Date.parse(`${f.on}T12:00:00Z`) <= nowMs + 86_400_000 ? f.on : f.at.slice(0, 10);
    push({ key: `fund:${T.pubId(f.companyId)}:${on}`, kind: "funding", at: new Date(at).toISOString(), atMs: at, happened: on, companyId: f.companyId, engagementId: null, fn: null, title: null, round: f.round, amount: f.amount, ...(f.note ? { fundNote: f.note } : {}), ...(f.history ? { history: true as const } : {}) });
  }

  stepAt("sales-build");
  // 5. First sales hires posted, or a jump in them (the career feeds' counts).
  for (const [companyId, rec] of Object.entries(s.salesBuild ?? {})) {
    if ((++step & STEP_EVERY) === 0) yield;
    if (!g.companies.has(companyId)) continue;
    for (const x of rec.rises ?? []) {
      const at = Date.parse(x.at);
      if (!inRec(at)) continue;
      push({ key: `build:${T.pubId(companyId)}:${x.at.slice(0, 10)}`, kind: "sales-build", at: new Date(at).toISOString(), atMs: at, happened: x.at.slice(0, 10), companyId, engagementId: null, fn: null, title: null, build: { from: x.from, to: x.to, ...(x.from === 0 && !smallCompany(T.live(g.companies.get(companyId)!, s, "employees")) ? { first: false as const } : {}) } });
    }
  }

  stepAt("departures");
  // 6. A leader gone from the company's own website: listed on a read of a team page, missing from a later read of the
  // same page (both dates on file, leaderDepartureOk). An entry without the earlier sighting never shows.
  for (const x of s.leaderDepartures ?? []) {
    if ((++step & STEP_EVERY) === 0) yield;
    const at = Date.parse(x.at);
    if (!inRec(at) || !g.companies.has(x.companyId) || !leaderDepartureOk(x)) continue;
    push({ key: `gone:${T.pubId(x.companyId)}:${x.fn}:${x.at.slice(0, 10)}`, kind: "departure", at: new Date(at).toISOString(), atMs: at, happened: x.at.slice(0, 10), companyId: x.companyId, engagementId: null, fn: x.fn, title: null, gone: { kind: x.kind, level: x.level, ...(toldLate(x) ? { late: 1 as const } : { seenAt: x.seenAt!.slice(0, 10) }) } });
  }

  stepAt("tenure");
  // 7. Tenure: an active fractional seat reached the months seats like it usually last (predict.ts TENURE_MARKS), on a
  // day of that month spread by the seat. Only when the seat was on file by then: else it is a standing state.
  for (const e of g.engagements.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    const t = tenureSeat(e, s, tracks, nowMs);
    if (!t) continue;
    const at = addedOf(e);
    if (at === undefined) continue;
    for (const mark of TENURE_MARKS) {
      const ms = dayInMonthMs(t.m + mark, `${e.id}:tenure`);
      if (!inWindow(ms) || ms <= at) continue;
      push({ key: `tenure:${T.pubId(e.id)}:${mark}`, kind: "tenure", at: new Date(ms).toISOString(), atMs: ms, happened: monthIdxDay(t.m + mark, nowMs), companyId: e.companyId, engagementId: e.id, fn: t.fn, title: null, tenure: { start: t.start, months: mark, mark } });
    }
  }

  stepAt("rehire");
  // 8. Rehire: a fractional seat that ended REHIRE_MONTHS[0] months ago (counted from its latest possible end, a
  // year alone read as its December), while still inside REHIRE_MONTHS[1] of its earliest. On a day spread by the seat.
  for (const e of g.engagements.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    const x = endedSeat(e, s, tracks, nowMs);
    if (!x) continue;
    const at = addedOf(e);
    if (at === undefined) continue;
    const ms = dayInMonthMs(x.span.to + REHIRE_MONTHS[0], `${e.id}:rehire`);
    if (!inWindow(ms) || ms <= at || monthOfMs(nowMs) > x.span.from + REHIRE_MONTHS[1]) continue;
    push({ key: `rehire:${T.pubId(e.id)}`, kind: "rehire", at: new Date(ms).toISOString(), atMs: ms, happened: monthIdxDay(x.span.to, nowMs), companyId: e.companyId, engagementId: e.id, fn: x.fn, title: null, endReason: T.live(e, s, "endReason"), ended: { end: x.end, months: REHIRE_MONTHS[0] } });
  }

  stepAt("arrivals");
  // 9. A new leader on the company's own website, read OK both times (State.leaderArrivals, lib/table.ts saveLeaders).
  for (const x of s.leaderArrivals ?? []) {
    if ((++step & STEP_EVERY) === 0) yield;
    const at = Date.parse(x.at);
    // A new CEO (function Executive) is the first wave's leader-change, never an arrival.
    if (!inRec(at) || !g.companies.has(x.companyId) || x.fn === "Executive") continue;
    push({ key: `arrive:${T.pubId(x.companyId)}:${x.fn}:${x.at.slice(0, 10)}`, kind: "arrival", at: new Date(at).toISOString(), atMs: at, happened: sinceDay(x.since, nowMs) ?? x.at.slice(0, 10), companyId: x.companyId, engagementId: null, fn: x.fn, title: null, arrived: { kind: x.kind, level: x.level, ...(x.since ? { since: x.since } : {}) } });
  }

  stepAt("team-build");
  // 10. A burst of full-time hires in a function besides sales (the career feeds' counts, State.teamBuild).
  for (const [companyId, byFn] of Object.entries(s.teamBuild ?? {})) {
    if ((++step & STEP_EVERY) === 0) yield;
    if (!g.companies.has(companyId)) continue;
    for (const [fn, rec] of Object.entries(byFn))
      for (const x of rec.rises ?? []) {
        const at = Date.parse(x.at);
        if (!inRec(at)) continue;
        push({ key: `team:${T.pubId(companyId)}:${fn}:${x.at.slice(0, 10)}`, kind: "team-build", at: new Date(at).toISOString(), atMs: at, happened: x.at.slice(0, 10), companyId, engagementId: null, fn, title: null, team: { from: x.from, to: x.to } });
      }
  }

  stepAt("headcount");
  // 11. The size band rose to one the research ties a seat to (State.headcount, recordHeadcount).
  for (const [companyId, h] of Object.entries(s.headcount ?? {})) {
    if ((++step & STEP_EVERY) === 0) yield;
    if (!g.companies.has(companyId)) continue;
    for (let i = 1; i < h.length; i++) {
      const at = Date.parse(h[i].at);
      const [from, to] = [h[i - 1].band, h[i].band];
      if (!inRec(at) || !HEADCOUNT_PRIORS[to] || SIZE_BANDS.indexOf(from) < 0 || SIZE_BANDS.indexOf(to) <= SIZE_BANDS.indexOf(from)) continue;
      push({ key: `size:${T.pubId(companyId)}:${to}:${h[i].at.slice(0, 10)}`, kind: "headcount", at: new Date(at).toISOString(), atMs: at, happened: h[i].at.slice(0, 10), companyId, engagementId: null, fn: null, title: null, size: { from, to } });
    }
  }

  stepAt("investors");
  // 12b. Investors (lib/investors): a firm's new company, and a platform's stated add-on. The Sales search there now rides
  // along, so a RevOps member reads the private equity path whole (lib/radar/match.ts).
  const salesKept = new Map<string, "open" | "left" | undefined>();
  const salesNow = (companyId: string): "open" | "left" | undefined => {
    if (salesKept.has(companyId)) return salesKept.get(companyId);
    const v = salesOf(companyId);
    salesKept.set(companyId, v);
    return v;
  };
  const salesOf = (companyId: string): "open" | "left" | undefined => {
    const seats = (r.byCompanyOf(companyId) ?? []).filter((e) => T.fnOf(e, s) === "Sales");
    if (seats.some((e) => T.hiringRole(g, e, s, tracks) && !T.belowLead(T.live(e, s, "role"), T.live(e, s, "type")))) return "open";
    const year = nowMs - 365 * 86_400_000;
    if ((r.history.departures.get(companyId) ?? []).some((x) => x.fn === "Sales" && leaderDepartureOk(x) && Date.parse(x.at) >= year && Date.parse(x.at) <= byMs)) return "left";
    if (seats.some((e) => {
      const x = endedSeat(e, s, tracks, nowMs);
      return !!x && x.span.to >= monthOfMs(year);
    })) return "left";
    return undefined;
  };
  for (const f of Object.values(s.investors?.firms ?? {})) {
    if ((++step & STEP_EVERY) === 0) yield;
    for (const c of f.companies) {
      // Counted per portfolio company too: a firm lists hundreds, each read with the company's sales seats.
      if ((++step & STEP_EVERY) === 0) yield;
      const at = Date.parse(c.firstSeen);
      if (!inRec(at) || !isNewHolding(c, nowMs) || !g.companies.has(c.companyId)) continue;
      const day = newsDay(c);
      const sales = salesNow(c.companyId);
      const base = { firmId: f.id, firm: f.name, day, ...(c.deal ? { deal: c.deal } : {}), ...(c.stake ? { stake: c.stake } : {}) };
      push({ key: `inv:${f.id}:${T.pubId(c.companyId)}`, kind: "investor-new-company", at: new Date(at).toISOString(), atMs: at, happened: day, companyId: c.companyId, engagementId: null, fn: null, title: null, inv: { ...base, ...(sales ? { sales } : {}) } });
      // An add-on the page states, to a platform in the same portfolio: news at the platform too (two brands to bring together).
      if (c.deal === "add-on" && c.platformOf && g.companies.has(c.platformOf)) {
        const ps = salesNow(c.platformOf);
        push({ key: `invadd:${f.id}:${T.pubId(c.platformOf)}:${T.pubId(c.companyId)}`, kind: "investor-add-on", at: new Date(at).toISOString(), atMs: at, happened: day, companyId: c.platformOf, engagementId: null, fn: null, title: null, inv: { ...base, addOn: { companyId: c.companyId, name: c.name }, ...(ps ? { sales: ps } : {}) } });
      }
    }
  }

  stepAt("gaps");
  // 12. A leadership gap confirmed by a team page read in the window (the same reading of the page: the same key).
  for (const companyId of Object.keys(s.leaders ?? {})) {
    if ((++step & STEP_EVERY) === 0) yield;
    for (const x of gapsAt(r, s, companyId, nowMs)) {
      const at = Date.parse(x.at);
      if (!inRec(at)) continue;
      // A gap is a state: dated by the day its leader left where Merlin saw that, else "Ongoing" (never the day the page was read).
      push({ key: x.key, kind: "gap", at: new Date(at).toISOString(), atMs: at, ...gapDate(r.history, companyId, x.fn, byMs), companyId, engagementId: null, fn: x.fn, title: null });
    }
  }

  stepAt("wave");
  // 13. The first wave (lib/radar/wave1.ts): each finding once, in the window Merlin first saw it.
  for (const f of r.waveOf()) {
    if ((++step & STEP_EVERY) === 0) yield;
    // Dated by a posting's day, which ends later today: news today all the same, on the shared pass.
    const today = hiMs > byMs && datedByDay(f.atMs) && f.atMs > sinceMs && f.atMs - nowMs < 86_400_000;
    if (f.stateOnly || !(today || inRec(f.atMs))) continue;
    push({ key: f.key, kind: f.kind, at: new Date(f.atMs).toISOString(), atMs: f.atMs, happened: f.happened, companyId: f.companyId, engagementId: null, fn: f.fn, title: f.title, w: f.w, ...(f.onlyFor ? { onlyFor: f.onlyFor } : {}), ...(f.notFor ? { notFor: f.notFor } : {}) });
  }

  stepAt("people-moves");
  // 14. People moves (RN_PEOPLE_MOVES=1, lib/people/moves.ts): someone the member worked with at a seat is at a new company. Theirs alone.
  if (peopleMovesEnabled())
    for (const f of yield* peopleMoveFindingsSteps(seed, s, nowMs, r.firms, byMs)) {
      if (!inRec(f.atMs)) continue;
      push({ key: f.key, kind: "people-move", at: new Date(f.atMs).toISOString(), atMs: f.atMs, happened: f.happened, companyId: f.companyId, engagementId: null, fn: null, title: f.title, w: f.w, onlyFor: f.onlyFor });
    }

  return entries;
}

/** A reason to call is a leader's role (owner, Dec 30, 2026): an account executive's or a specialist's is on file and none, by the rule moves and the need read (lib/seniority.ts roleLevel). */
const underLeader = (s: State, e: EngNode) => roleLevel(T.live(e, s, "role"), T.live(e, s, "type")) === "support";
/** An open role's title without the company's name or site in it (the posting's, else "Fractional <function> role"). */
function roleTitle(g: G, s: State, e: EngNode, fn: string): string {
  const c = g.companies.get(e.companyId);
  const fallback = untitledRole(fn, roleWork(T.live(e, s, "role"), T.live(e, s, "type")));
  const raw = T.live(e, s, "role");
  const title = raw ? titleWithout(raw, c?.name ?? "", T.live(c, s, "website") ?? null, fallback).trim() : fallback;
  return !title || title.length > 90 || /https?:|www\.|@/i.test(title) ? fallback : title;
}

/** Every open fractional role still open (listed in its last scan, at or above the bar), with its function, title and day. */
function* openRolesSteps(r: TableRead, s: State, nowMs: number): Generator<void, { e: EngNode; fn: string; title: string; day: string }[]> {
  let step = 0;
  const { g, tracks, addedOf } = r;
  const out: { e: EngNode; fn: string; title: string; day: string }[] = [];
  /** Roles under a leader's level, by company and function. */
  const team = new Map<string, { e: EngNode; fn: string; day: string }[]>();
  for (const e of g.engagements.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    // Active demand only (lib/oppKind.ts): a talent network's, firm's or staffing firm's listing with no client named is no opening there.
    // A listing through an intermediary is no opening at the poster it is filed under either.
    if (!T.hiringRole(g, e, s, tracks)) continue;
    const t = tracks.get(e.id);
    if (t && (t.closedAt || T.isUnseen(t))) continue;
    if (T.offBarRole(e, s, tracks, !!t && t.source !== "seed")) continue;
    // A full-time job is no fractional opening (lib/matchRules.ts): never an open role in Crystal Ball or Act now.
    if (isFullTimeRole({ type: T.live(e, s, "type"), title: T.live(e, s, "role") })) continue;
    const fn = named(T.fnOf(e, s));
    if (!fn) continue;
    const posted = Date.parse(t?.postedAt ?? "");
    const first = Date.parse(t?.firstSeen ?? "");
    const on = Number.isFinite(posted) && posted <= nowMs ? posted : Number.isFinite(first) && first <= nowMs ? first : addedOf(e);
    const day = new Date(on !== undefined && Number.isFinite(on) && on <= nowMs ? on : nowMs).toISOString().slice(0, 10);
    if (underLeader(s, e)) {
      const k = `${e.companyId}\u0000${fn}`;
      const l = team.get(k);
      if (l) l.push({ e, fn, day });
      else team.set(k, [{ e, fn, day }]);
      continue;
    }
    out.push({ e, fn, title: roleTitle(g, s, e, fn), day });
  }
  // One such role is no reason to call. Several in one function are a team without a leader (lib/opportunity.ts leaderNeedOf): said once, by their number.
  for (const l of team.values()) if (l.length >= LEADER_NEED_MIN) out.push({ ...l.reduce((a, b) => (b.day > a.day ? b : a)), title: `${l.length} ${l[0].fn} roles` });
  return out;
}

/**
 * Seats filled recently, by company (internal id): fractional leadership seats still going that started in the last
 * FILLED_MONTHS, with their function and start month (RawSignal.filled). Crystal Ball never shows a company as an opening
 * in a function whose seat there was just filled (lib/radar dayRows, for rows kept before).
 */
export function recentFills(seed: Seed, s: State, nowMs: number): Map<string, { fn: string; ym: string }[]> {
  s = stateUnder(s);
  const asOf = asOfOf(nowMs);
  return passKept(seed, s, asOf, "fills", () => runSync(recentFillsSteps(seed, s, asOf)));
}
const recentFillsSliced = (seed: Seed, s: State, nowMs: number) => {
  const asOf = asOfOf(nowMs);
  return passKeptSliced(seed, s, asOf, "fills", () => recentFillsSteps(seed, s, asOf));
};
function* recentFillsSteps(seed: Seed, s: State, nowMs: number): Generator<void, Map<string, { fn: string; ym: string }[]>> {
  let step = 0;
  stepAt("graph");
  yield* T.graphSteps(seed, s);
  stepAt("read");
  const r = readTable(seed, s, nowMs, hourEnd(nowMs));
  stepAt("fills");
  const out = new Map<string, { fn: string; ym: string }[]>();
  for (const c of r.g.companies.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    const f = r.filledOf(c.id);
    if (f.length) out.set(c.id, f);
  }
  return out;
}

/**
 * The states still true today, for a member's day when fewer than two fresh events reach them
 * (lib/radar/match.ts pickDaily), each keyed "still:…" and offered only while none of its events
 * (sameAs) went to the member:
 *   adjacent  a leadership hire (on file, started in the last HIRE_FRESH_MONTHS) whose timing window is
 *             open for the member's function now (match.ts checks the window, per member)
 *   tenure    an active fractional seat 12 to 24 months in (past the median of ended seats)
 *   rehire    a fractional seat that ended REHIRE_MONTHS ago
 *   gap       a leadership gap its team page still shows (read in the last KNOWN_DAYS)
 * Each lists on today (nothing happened today, and the card says so: "Still a good time: …"), but is dated by
 * its own event (`happened`: the hire's start, the tenure mark's month, the seat's end), or is `ongoing` (a
 * gap): never "new this week" for being true today.
 */
export function standingSignals(seed: Seed, s: State, nowMs: number): RawSignal[] {
  s = stateUnder(s);
  const asOf = asOfOf(nowMs);
  return passKept(seed, s, asOf, "standing", () => runSync(standingSteps(seed, s, asOf)));
}
/** standingSignals in steps (lib/radar/steps.ts). As of the hour (asOfOf), as the shared events pass. */
export function standingSignalsSliced(seed: Seed, s: State, nowMs: number): Promise<RawSignal[]> {
  s = stateUnder(s);
  const asOf = asOfOf(nowMs);
  return passKeptSliced(seed, s, asOf, "standing", () => standingSteps(seed, s, asOf));
}
function* standingSteps(seed: Seed, s: State, nowMs: number): Generator<void, RawSignal[]> {
  let step = 0;
  const byMs = hourEnd(nowMs);
  const r = yield* readTableSteps(seed, s, nowMs, byMs);
  stepAt("standing-seats");
  const { g, tracks, push, out, addedOf } = r;
  const at = new Date(nowMs).toISOString();
  const nowM = monthOfMs(nowMs);
  for (const e of g.engagements.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    const on = addedOf(e);
    if (on === undefined || on > nowMs) continue;
    const pub = T.pubId(e.id);
    const fn = named(T.fnOf(e, s));
    if (!fn || !isLeaderRaw(e, s, tracks)) continue;
    const ym = hireMonth(T.live(e, s, "start"));
    if (ym && monthsAgo(ym, nowMs) >= 1 && monthsAgo(ym, nowMs) <= HIRE_FRESH_MONTHS)
      push({ key: `still:hire:${pub}`, of: `hire:${pub}`, sameAs: [`hire:${pub}`, `hire:${pub}:open`], standing: true, kind: "adjacent", at, atMs: nowMs, happened: monthDay(ym, nowMs), companyId: e.companyId, engagementId: e.id, fn, title: null, ym, addedMs: on });
    const t = tenureSeat(e, s, tracks, nowMs);
    const months = t ? nowM - t.m : -1;
    if (t && months >= TENURE_MARKS[0] && months <= TENURE_UNTIL) {
      const mark = [...TENURE_MARKS].reverse().find((m) => months >= m)!;
      push({ key: `still:tenure:${pub}`, sameAs: TENURE_MARKS.map((m) => `tenure:${pub}:${m}`), standing: true, kind: "tenure", at, atMs: nowMs, happened: monthIdxDay(t.m + mark, nowMs), companyId: e.companyId, engagementId: e.id, fn: t.fn, title: null, tenure: { start: t.start, months, mark } });
    }
    const x = endedSeat(e, s, tracks, nowMs);
    if (x && nowM >= x.span.to + REHIRE_MONTHS[0] && nowM <= x.span.from + REHIRE_MONTHS[1])
      push({ key: `still:rehire:${pub}`, sameAs: [`rehire:${pub}`], standing: true, kind: "rehire", at, atMs: nowMs, happened: monthIdxDay(x.span.to, nowMs), companyId: e.companyId, engagementId: e.id, fn: x.fn, title: null, endReason: T.live(e, s, "endReason"), ended: { end: x.end, months: nowM - x.span.to } });
  }
  // Open roles still open: the strongest signal there is (match.ts ROLE_P), true today however long ago the scan first saw
  // them, so a member who joins after the posting still sees it. Dated by the posting's own day, else the day Merlin first
  // had it. A role the scan stopped seeing, or one under the bar, is no signal.
  stepAt("standing-roles");
  for (const x of yield* openRolesSteps(r, s, nowMs))
    push({ key: `still:role:${T.pubId(x.e.id)}`, of: `role:${T.pubId(x.e.id)}`, sameAs: [`role:${T.pubId(x.e.id)}`], standing: true, kind: "role", at, atMs: nowMs, happened: x.day, companyId: x.e.companyId, engagementId: x.e.id, fn: x.fn, title: x.title, work: underLeader(s, x.e) ? null : roleWork(T.live(x.e, s, "role"), T.live(x.e, s, "type")) });
  stepAt("standing-gaps");
  for (const companyId of Object.keys(s.leaders ?? {})) {
    if ((++step & STEP_EVERY) === 0) yield;
    for (const x of gapsAt(r, s, companyId, nowMs)) push({ key: `still:${x.key}`, sameAs: [x.key], standing: true, kind: "gap", at, atMs: nowMs, ...gapDate(r.history, companyId, x.fn, byMs), companyId, engagementId: null, fn: x.fn, title: null });
  }
  // The first wave's states still true today: a finding inside its threshold window (listed: it still meets the doc's
  // High threshold, so Crystal Ball may count it as high intent), or a state read from the company's own website.
  for (const f of r.waveOf()) {
    if ((++step & STEP_EVERY) === 0) yield;
    // Written later in this hour: it counts now. Dated by a posting's day: not before that day is over, as before.
    if ((f.atMs > nowMs && (f.atMs > byMs || datedByDay(f.atMs))) || nowMs > f.until) continue;
    const listed = !f.stateOnly && Object.values(f.w.per).some((x) => x.high);
    push({ key: `still:${f.key}`, sameAs: [f.key], standing: true, ...(listed ? { listed: true as const } : {}), kind: f.kind, at, atMs: nowMs, happened: f.happened, companyId: f.companyId, engagementId: null, fn: f.fn, title: f.title, w: f.w, ...(f.onlyFor ? { onlyFor: f.onlyFor } : {}), ...(f.notFor ? { notFor: f.notFor } : {}) });
  }
  return out;
}

/**
 * Note each company's employee band when it changed (State.headcount, oldest first), so a company
 * crossing 25 or 50 people can be read later. Our records' band is the start and stays implicit:
 * a company is noted only once its band differs from it, and then with that band first (dated when
 * the records were built). Called once a day by the radar's run.
 */
export function recordHeadcount(d: State, seed: Seed, nowIso: string): number {
  const g = T.readGraph(seed, d);
  const all = (d.headcount ??= {});
  let n = 0;
  for (const c of g.companies.values()) {
    const band = T.live(c, d, "employees");
    if (!band) continue;
    const was = (c as { seedFields?: Record<string, string | undefined> }).seedFields?.employees ?? null;
    if (!all[c.id]) {
      if (band === was) continue;
      all[c.id] = was ? [{ band: was, at: seed.builtAt ?? nowIso }] : [];
    }
    const h = all[c.id];
    if (h[h.length - 1]?.band === band) continue;
    h.push({ band, at: nowIso });
    if (h.length > 12) h.splice(0, h.length - 12);
    n++;
  }
  return n;
}

/**
 * When the event behind a signal key happened, read from the table as it is now: what the day's view puts on a
 * row kept with a delivery (State.radar.members[id].days), so a row kept before every kind was dated by its event
 * (or one a standing state dated by its delivery day) never reads as new this week for being sent this week.
 *   hire, still:hire           the seat's start month          end      the seat's end month
 *   rehire, still:rehire       the seat's end month            tenure   the month the mark was reached
 *   role                       the posting's own day           arrive   the leader's "since" month on the page
 *   gap, still:gap             the day its leader left where Merlin saw it, else ongoing (no event date)
 * Null: nothing better than what the row says (a funding filing, a build, a departure, a size change carry their
 * own day in the key and on the row; an unknown key keeps its row's date).
 */
export function signalDates(seed: Seed, s: State, nowMs: number): (key: string) => { a?: string; o?: 1 } | null {
  s = stateUnder(s);
  const asOf = asOfOf(nowMs);
  return passKept(seed, s, asOf, "dates", () => runSync(signalDatesSteps(seed, s, asOf)));
}
/** signalDates kept in steps first (warmPasses): Crystal Ball's days read it. */
const signalDatesSliced = (seed: Seed, s: State, nowMs: number) => {
  const asOf = asOfOf(nowMs);
  return passKeptSliced(seed, s, asOf, "dates", () => signalDatesSteps(seed, s, asOf));
};
function* signalDatesSteps(seed: Seed, s: State, nowMs: number): Generator<void, (key: string) => { a?: string; o?: 1 } | null> {
  let step = 0;
  stepAt("dates");
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const seats = new Map<string, EngNode>();
  for (const e of g.engagements.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    seats.set(T.pubId(e.id), e);
  }
  const history = leadershipByCompany(s);
  const cos = new Map<string, string>();
  for (const c of g.companies.values()) {
    if ((++step & STEP_EVERY) === 0) yield;
    cos.set(T.pubId(c.id), c.id);
  }
  const posted = new Map<string, string>();
  for (const t of tracks.values()) if (t.postedAt && Date.parse(t.postedAt) <= nowMs) posted.set(t.engagementId, t.postedAt.slice(0, 10));
  const nowM = monthOfMs(nowMs);
  const ymDay = (v: string | null | undefined) => {
    const ym = hireMonth(v);
    return ym ? monthDay(ym, nowMs) : null;
  };
  return (key) => {
    const p = (key.startsWith("still:") ? key.slice(6) : key).split(":");
    const e = seats.get(p[1] ?? "");
    switch (p[0]) {
      case "hire": {
        const d = e ? ymDay(T.live(e, s, "start")) : null;
        return d ? { a: d } : null;
      }
      case "end":
      case "rehire": {
        const span = e ? monthSpan(T.live(e, s, "end")) : null;
        return span ? { a: monthIdxDay(span.to, nowMs) } : null;
      }
      case "tenure": {
        const t = e ? tenureSeat(e, s, tracks, nowMs) : null;
        if (!t) return null;
        const mark = Number(p[2]) || [...TENURE_MARKS].reverse().find((m) => nowM - t.m >= m);
        return mark ? { a: monthIdxDay(t.m + mark, nowMs) } : null;
      }
      case "role": {
        const d = e ? posted.get(e.id) : undefined;
        return d ? { a: d } : null;
      }
      case "arrive": {
        const co = cos.get(p[1] ?? "");
        const x = co ? history.arrivals.get(co)?.find((y) => y.fn === p[2] && y.at.slice(0, 10) === p[3]) : undefined;
        const d = sinceDay(x?.since, nowMs);
        return d ? { a: d } : null;
      }
      case "gap": {
        const co = cos.get(p[1] ?? "");
        if (!co || !p[2]) return { o: 1 };
        const d = leftDay(history, co, p[2], nowMs);
        return d ? { a: d } : { o: 1 };
      }
      default:
        return null;
    }
  };
}
