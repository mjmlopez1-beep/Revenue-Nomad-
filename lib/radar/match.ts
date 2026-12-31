/**
 * Which signals are for which member, and how likely each one is to become their next client.
 * Pure, apart from beforeSuggested, which reads the table.
 *
 * Hard filters (unchanged):
 *   - The company is in the member's Ideal Fractional Profile, read the way the table's profile
 *     pill reads it (icpTest in app/post/model.ts): no known fact conflicts, and at least one part
 *     the profile asks for is on file and matches. A member with no profile matches nothing.
 *   - role, seat and departure: the role, seat or departed leader is in the member's function.
 *   - adjacent: a hire in another function, at a company with no fractional in the member's own
 *     function yet. A sales build: the same "no fractional yet". Funding: any function.
 *   A member with no function (or "Other") has no radar: nothing says what's theirs.
 *
 * The score (scoreFor), one list for every kind:
 *   likelihood x timing x fit x penalties, with
 *   likelihood  P(the member's function is next | the company's recent fractional seats, its stage
 *               and ownership), lib/radar/predict.ts, after Merlin's own transitions (counts). An
 *               open role or an ended seat in their function is direct: near the top (ROLE_P, SEAT_P).
 *   timing      the rule's gap window over the months since the seat started (predict.ts timing).
 *   fit         FIT_BASE to 1, by how many parts the profile asks about are on file and match.
 *   penalties   a full-time leader of the member's function known there (its website, or members say so,
 *               lib/leaders/types.ts fnKnow): x FT_PENALTY and capped under Medium (the page only);
 *               nobody has read their team page in 90 days (leadership unknown): capped under High, and
 *               the line says only what we know ("No fractional Sales leader on Merlin. Their team
 *               page is not checked yet"); an ended seat that went to a full-time hire: x FT_PENALTY.
 *   adjacent    scored on the card's own seat (the headline's, the why-now line's); dropped once past its
 *               window by WINDOW_GRACE months; a thin-prior function's likelihood lifted (thinLift, to
 *               Medium at most) with its floor lowered by the same; a hire that read Low when it came in
 *               comes back once (`reopen`) when its window opens and it reads Medium or High.
 *   The member's own "usually hired before you" answer (Profile.before) no longer decides who gets
 *   a hire: a pair they named is boosted (BEFORE_BOOST: they know their market).
 *   tenure      a seat in the member's function at its tenure mark (predict.ts TENURE_PRIOR), never their own seat.
 *   rehire      the same function (REHIRE_SAME_P) or one a transition rule names after it (the rule x
 *               REHIRE_NEXT_SHARE), while no fractional in the member's function is active there.
 *   arrival     a new full-time leader whose function ARRIVAL_PRIORS ties to the member's.
 *   team-build  hiring in the member's own function (TEAM_PRIORS); a full-time leader of it known: page only.
 *   headcount   a size band rule 9 ties to People (HEADCOUNT_PRIORS).
 *   gap         the member's function's share of fractional seats at the company's stage (propensity), never High.
 *   A standing state (signals.ts standingSignals) scores as its kind does, and its why-now starts "Still a
 *   good time:". pickDaily makes the member's day from the ranked lists.
 * Cards rank by score. Each carries a band (High, Medium, Low) and a why-now line.
 */
import { tableInternals as T, type Seed, type State } from "../table";
import { isDraft } from "../cow";
import { countryKey } from "../mcp/alerts";
import { beforeOrder } from "@/app/onboard/firstView";
import type { CoInfo } from "@/app/post/model";
import type { CompanyRec, EngagementRec, Icp, IcpKey } from "../tableTypes";
import { ICP_KEYS, ICP_WORDS, crystalFits, fitParts, icpIsBlank, sellsFitNote, type FitFacts } from "../idealClient";
import type { CompanyFacts, RawSignal } from "./signals";
import { isCalendar, isLeaderRaw } from "./signals";
import { RADAR_COMPANY_QUIET_DAYS, RADAR_DAY_MAX, RADAR_DAY_MIN, RADAR_STILL, isWaveKind, type RadarBand, type WaveKind } from "./types";
import {
  ARRIVAL_PRIORS, GAP_MIN_SHARE, HEADCOUNT_PRIORS, HIGH_AT, MEDIUM_AT, REHIRE_MONTHS, REHIRE_NEXT_SHARE, REHIRE_SAME_P, SCORE_FLOOR, SIGNAL_PRIORS, TEAM_PRIORS, TENURE_MARKS, TENURE_PRIOR, agoWords, bandOf,
  hireWhyNow, isStage, leadWord, likelihood, monthSpan, monthWords, ownerOf, propensity, thinLift, timing, windowGone, windowOpensMs, windowPassed, type TenureMark, type TransitionCounts,
} from "./predict";
import { LEADER_LEVELS, fullTimeWords, noLeaderWords, roleLabel, type FnKnow, type LeaderHow, type LeaderLevel } from "../leaders/types";
import { hireMonth, monthsAgo } from "../hired";
import type { Warmth } from "../google/types"; // [google network]
import { each, runSync, sortSteps, STEP_EVERY, together, type Steps } from "../stepping";
import { cleanTune, tuneMultiplier, type RadarTune } from "./tune";
import { isOut, wantsAnyway, type RadarOutEntry } from "./out";
import { withCommas } from "../withCommas";
import { dayWords, memberInvestors, shortFirm, warmWords, whoBuysWords, type InvestorRel } from "../investors/types";
import { historyWords, investorHistoryEnabled } from "../investors/graph";
import { isInvestorKind } from "./types";
import { changeDay, firstTeamDoubted, firstTeamOf, helpOf, wantsHelp, workChange, type Help, type HelpKind, type HelpWhy } from "../helpKind";

export interface RadarProfile {
  memberId: string;
  fn: string | null;
  icp: Icp | null;
  /** Functions that usually come before theirs. */
  before: string[];
  /** `before` is the member's own answer (else the suggestion). */
  beforeFromMember: boolean;
  /**
   * [ux ws3] No Ideal Fractional Profile reads as any company (the page, radarView), so skipping the
   * profile never switches Crystal Ball off. Left out (the morning run): no profile, nothing sent.
   */
  any?: boolean;
  /**
   * What the member leans their ball toward (Profile.radarTune, lib/radar/tune.ts): a multiplier per
   * group of signal kinds. Absent or empty: every score exactly as it was.
   */
  tune?: RadarTune;
  /**
   * The member's own companies (internal ids, lib/table.ts memberOwnCompanyIds): a seat they hold or held (a client now
   * or before, a former employer), a deal they won, an Evidence Bank case. Nothing there is ever an opening for them.
   */
  clients?: ReadonlySet<string>;
  /**
   * Investors you work with (Profile.investors, lib/investors): firm id -> how the member knows it. A new company at a
   * firm here is High for them, above ordinary signals. Theirs alone.
   */
  investors?: ReadonlyMap<string, InvestorRel>;
  /**
   * The investor graph's history (RN_INVESTOR_HISTORY=1, lib/investors/graph.ts historyFirms): firm id -> the member's own
   * seat company it backed (internal id and name). Derived for this member alone, never their typed list.
   */
  history?: ReadonlyMap<string, { companyId: string; name: string }>;
  /** Work beside a leader counts (RN_NEED, lib/need.ts): project and advisory work, not the seat alone. */
  work?: true;
  /** The kinds of work the member takes, when they said so. No setting asks yet. */
  wants?: readonly HelpKind[];
}

/** [ux ws3] The profile reads as any company: asked for (`any`) and nothing in it. */
export const anyCompany = (p: Pick<RadarProfile, "any" | "icp">) => !!p.any && icpIsEmpty(p.icp);

/** An open role in the member's function: the most direct signal there is. */
export const ROLE_P = 1;
/** A seat like theirs just ended. */
export const SEAT_P = 0.85;
/** A full-time leader of their function on file (or an ended seat that went full-time): the score is cut to this share. */
export const FT_PENALTY = 0.35;
/** Fit runs from this (one part of the profile on file and matching, the rest unknown) to 1 (every part on file and matching). */
export const FIT_BASE = 0.7;
/** A pair the member named themselves: the chance it misses is cut by this share. */
export const BEFORE_BOOST = 0.15;

export const icpIsEmpty = (icp: Icp | null | undefined) => icpIsBlank(icp);

/** The company's facts as the ideal client's criteria read them (lib/idealClient.ts): the fuller set when the signal carries it. */
const factsOf = (co: CompanyFacts): FitFacts => ({
  ...(co.fit ?? {}),
  industries: co.industry ? [co.industry] : [],
  employees: co.employees ? [co.employees] : [],
  revenue: co.revenue ? [co.revenue] : [],
  countries: co.country ? [co.country] : [],
  ...(co.model && !co.fit?.businessModel?.length ? { businessModel: [co.model] } : {}),
});
const FIRST_FOUR: readonly IcpKey[] = ["industries", "employees", "revenue", "countries"];
/**
 * Each part the profile asks about: true (on file, matches), false (on file, doesn't), null (not on
 * file). The four free facts always count; a newer criterion (sells to, customer size, model,
 * motion, deal size, sales cycle) counts only once the company's record answers it, so a fact
 * nobody added yet never lowers a company.
 */
function icpParts(icp: Icp, co: CompanyFacts): (boolean | null)[] {
  const p = fitParts(icp, factsOf(co));
  return ICP_KEYS.filter((k) => p[k] !== undefined && (FIRST_FOUR.includes(k) || p[k] !== null)).map((k) => p[k] as boolean | null);
}

/** The company against the profile: Crystal Ball's one rule (lib/idealClient.ts crystalFits), which onboarding's count reads too. */
export function inIcp(icp: Icp | null | undefined, co: CompanyFacts): boolean {
  if (!icp) return crystalFits(icp, factsOf(co));
  // The answer depends on the two alone: kept by what they say (a few thousand kinds of company, a few hundred members).
  // Reuse the two stable keys directly. Joining both JSON strings per signal
  // allocated and hashed the same long string repeatedly on large lists.
  const profile = icpKey(icp);
  const facts = factsKey(co);
  let bucket = fitsKept.get(profile);
  const hit = bucket?.get(facts);
  if (hit !== undefined) return hit;
  const fits = crystalFits(icp, factsOf(co));
  if (fitEntries >= 400_000 || (!bucket && fitsKept.size >= 2000)) {
    fitsKept.clear();
    fitEntries = 0;
    bucket = undefined;
  }
  if (!bucket) fitsKept.set(profile, (bucket = new Map()));
  bucket.set(facts, fits);
  fitEntries++;
  return fits;
}
let fitEntries = 0;
const fitsKept = new Map<string, Map<string, boolean>>();
const icpKeys = new WeakMap<Icp, string>();
const icpKey = (icp: Icp) => {
  // A draft's (inside a change) may change in place: read every time.
  if (isDraft(icp)) return JSON.stringify(icp);
  let k = icpKeys.get(icp);
  if (k === undefined) icpKeys.set(icp, (k = JSON.stringify(icp)));
  return k;
};
const factsKeys = new WeakMap<CompanyFacts, string>();
/** What factsOf reads of a company's facts, as text. */
const factsKey = (co: CompanyFacts) => {
  let k = factsKeys.get(co);
  if (k === undefined) factsKeys.set(co, (k = JSON.stringify([co.fit ?? null, co.industry ?? null, co.employees ?? null, co.revenue ?? null, co.country ?? null, co.model ?? null])));
  return k;
};

/** The parts of the profile the company's facts say no to, in words: "Size: 501–1,000 people", "Industry: Retail". Free facts only. */
export function icpMisses(icp: Icp, co: CompanyFacts): string[] {
  const facts = factsOf(co);
  const p = fitParts(icp, facts);
  const out = ICP_KEYS.filter((k) => p[k] === false).map((k) => `${ICP_WORDS[k].label}: ${(facts[k] ?? []).join(", ")}${k === "employees" ? " people" : ""}`);
  return out.length ? out : ["Not enough on file to match your ideal client"];
}

/** How well the company fits the profile, from FIT_BASE to 1. Only for a company inIcp. */
export function fitOf(icp: Icp, co: CompanyFacts): number {
  const parts = icpParts(icp, co);
  const yes = parts.filter((x) => x === true).length;
  return parts.length ? FIT_BASE + (1 - FIT_BASE) * (yes / parts.length) : FIT_BASE;
}

/**
 * What we know about who leads `fn` at the signal's company (lib/leaders/types.ts fnKnow, as
 * detectSignals read it): a full-time leader on its website or one members say is in place, a
 * team page read in the last 90 days that names nobody in it, or nothing (unknown). A signal with
 * no `lead` at all is unknown too: never "nobody leads it" unless a team page said so.
 */
export function knowOf(sig: Pick<RawSignal, "lead" | "ledFullTime" | "hiredFns">, fn: string): FnKnow {
  const ft = sig.lead?.ft[fn];
  if (ft) return { s: "full-time", how: ft.how as LeaderHow, level: ft.level as LeaderLevel, ...(ft.since ? { since: ft.since } : {}), ...(ft.role ? { role: ft.role } : {}), confirmed: ft.confirmed };
  if (sig.ledFullTime && fn in sig.ledFullTime) return { s: "full-time", how: "team page", level: "Head", ...(sig.ledFullTime[fn] ? { since: sig.ledFullTime[fn] } : {}), confirmed: true };
  if (sig.lead?.teamAt) return { s: "none", teamAt: sig.lead.teamAt };
  return { s: "unknown" };
}
/** The honest words about who leads `fn` there: "FT Sales Leader since 2024", "Members say: full-time CRO", "No Sales leader on their team page (checked Nov 2026)", or "No fractional Sales leader on Merlin. Their team page is not checked yet". */
export const leaderLine = (sig: Pick<RawSignal, "lead" | "ledFullTime" | "hiredFns">, fn: string) => {
  const k = knowOf(sig, fn);
  return fullTimeWords(fn, k) ?? noLeaderWords(fn, k) ?? `No fractional ${fn} leader on Merlin`;
};

/** "a full-time Sales leader is in place now (their team page)", "a full-time CRO is in place now (members say)". */
export function inPlaceWords(fn: string, k: FnKnow): string {
  if (k.s !== "full-time") return "";
  const who = k.role && k.role !== "Other" ? k.role : k.level === "C-level" || k.level === "VP" ? roleLabel(fn, k.level) : `${fn} leader`;
  return `a full-time ${who} is in place now (${k.how === "members" ? "members say" : "their team page"})`;
}

/** A full-time leader of the member's function is known there: the signal stays on the page only, under Medium (FT_PENALTY, then capped). */
export const FT_CAP = MEDIUM_AT * 0.99;
/** Nobody has read their team page: never High on "nobody leads it yet" alone (capped under HIGH_AT). */
export const UNKNOWN_CAP = HIGH_AT * 0.99;

/** The firm behind an investor signal is one the member works with: how they know it, else null. */
export const followsOf = (sig: Pick<RawSignal, "inv">, p: Pick<RadarProfile, "investors">): InvestorRel | null => (sig.inv ? p.investors?.get(sig.inv.firmId) ?? null : null);
/** The firm behind an investor signal backed one of the member's own seat companies (and the member doesn't follow it): which one, else null. */
export const historyOf = (sig: Pick<RawSignal, "kind" | "inv">, p: Pick<RadarProfile, "investors" | "history">) =>
  isInvestorKind(sig.kind) && sig.inv && !p.investors?.get(sig.inv.firmId) ? p.history?.get(sig.inv.firmId) ?? null : null;
/** A signal that reaches the member even outside their ideal client (tagged `outside`): a history firm's new company, someone they worked with moving. */
export const outsideOk = (sig: Pick<RawSignal, "kind" | "inv">, p: Pick<RadarProfile, "investors" | "history">) => sig.kind === "people-move" || !!historyOf(sig, p);
/** No fact on file says no to the ideal client (an unknown fact never does): how a followed firm's new company is read. */
const noConflict = (icp: Icp | null | undefined, co: CompanyFacts) => !icp || icpParts(icp, co).every((x) => x !== false);

/** The month a fractional last took the seat in this function ("" when it was longer ago and they are still in it), or null: nobody holds it. */
const heldSince = (sig: Pick<RawSignal, "filled" | "activeFns" | "hiredFns">, fn: string): string | null =>
  (sig.filled ?? []).filter((f) => f.fn === fn).map((f) => f.ym).sort().pop() ?? ((sig.activeFns ?? sig.hiredFns).includes(fn) ? "" : null);
/** "Its first hire" at a company too big for it, with nothing on its team page to say so (lib/helpKind.ts). */
const doubted = (sig: RawSignal): boolean => ((of) => !!of && firstTeamDoubted(sig, sig.co.employees, knowOf(sig, of)))(firstTeamOf(sig));
/**
 * The seat is taken (a full-time leader, or a fractional), and a dated change there makes work in the member's function anyway
 * (RN_NEED): project or advisory work, beside whoever leads it. Null: no such change, and the seat reads as it always did. A change
 * from before a fractional took the seat is what filled it, never a new one.
 */
export function workBeside(sig: RawSignal, p: Pick<RadarProfile, "fn" | "work">, nowMs = Date.now()): HelpWhy | null {
  if (!p.work || !p.fn) return null;
  const held = heldSince(sig, p.fn);
  const led = knowOf(sig, p.fn).s === "full-time";
  if (!led && held === null) return null;
  const why = workChange(sig, p.fn, nowMs);
  if (!why || doubted(sig)) return null;
  // Their own function's new leader is news only of a full-time one: a held seat's may be the fractional themselves.
  if (sig.kind === "arrival" && sig.fn === p.fn && (!led || held !== null)) return null;
  return held && changeDay(sig).slice(0, 7) <= held ? null : why;
}

/** Why a signal is for this member, or null when it isn't (the hard filters). */
export function matchWhy(sig: RawSignal, p: RadarProfile, nowMs = Date.now()): string | null {
  const any = anyCompany(p);
  // A firm the member works with bought it: a company Merlin just met has few facts yet, so only a fact that says no rules it out.
  const follows = isInvestorKind(sig.kind) ? followsOf(sig, p) : null;
  // A history firm's new company, or someone the member worked with moving: theirs even outside the ideal client (tagged there).
  const hist = historyOf(sig, p);
  const outsideOk_ = outsideOk(sig, p);
  if (!p.fn || p.fn === "Other" || (!any && !outsideOk_ && !(follows ? noConflict(p.icp, sig.co) : inIcp(p.icp, sig.co)))) return null;
  // A member is never sent their own seat.
  if (sig.holderId && sig.holderId === p.memberId) return null;
  // Shown to one member alone (their own connections), and never to the members who reported it.
  if (sig.onlyFor && sig.onlyFor !== p.memberId) return null;
  if (sig.notFor?.includes(p.memberId)) return null;
  // Nor anything at their own company: a client now or before, a former employer, a deal they won (owner audit
  // 2026-12-07: a past employer must never read as a prospect), whoever its seats read as held by.
  if (p.clients?.has(sig.companyId)) return null;
  // A fractional seat in their function there was filled recently (signals.ts FILLED_MONTHS): no opening for them, whatever
  // else happened there. A tenure mark is that seat's own news, and an open role is a seat still to fill: both stay.
  const beside = workBeside(sig, p, nowMs);
  if (!beside && sig.kind !== "tenure" && sig.kind !== "role" && (sig.filled ?? []).some((f) => f.fn === p.fn)) return null;
  // A fractional in their function there now: nothing for them in a signal that reads "no fractional in your function".
  const activeHere = !beside && (sig.activeFns ?? sig.hiredFns).includes(p.fn);
  // Any company (no profile yet): the reason says what happened, never "in your profile".
  // The facts of how it sells that matched are named (owner beta, 2026-12-03): "... fits your ideal client (B2B, PLG and sales)".
  const where = any || (outsideOk_ && !inIcp(p.icp, sig.co)) ? "" : `, at a company that fits your ideal client${sellsFitNote(p.icp, factsOf(sig.co))}`;
  switch (sig.kind) {
    case "role":
      return sig.fn === p.fn ? `An open ${p.fn} role${where}` : null;
    case "seat":
      return sig.fn === p.fn ? `A ${p.fn} seat like yours${where}` : null;
    case "departure":
      return sig.fn === p.fn && (!sig.gone?.late || p.work) ? `Their ${p.fn} seat may need cover${where}` : null;
    case "adjacent": {
      if (!sig.fn || sig.fn === p.fn || sig.hiredFns.includes(p.fn)) return null;
      const comes = p.before.includes(sig.fn) ? `${sig.fn} usually comes before ${p.fn}` : `A fractional ${sig.fn} hire`;
      return `${comes}. ${leaderLine(sig, p.fn)}`;
    }
    case "sales-build":
      return sig.hiredFns.includes(p.fn) && !beside ? null : `A sales team being built. ${leaderLine(sig, p.fn)}`;
    case "funding":
      return `Money in usually means hiring${where}`;
    case "tenure":
      return sig.fn === p.fn ? `A fractional ${p.fn} seat like yours, ${sig.tenure?.months ?? 12} months in${where}` : null;
    case "rehire":
      if (!sig.fn || activeHere) return null;
      return sig.fn === p.fn ? `They hired a fractional ${p.fn} before${where}` : `They hired a fractional ${sig.fn} before. ${leaderLine(sig, p.fn)}`;
    case "arrival":
      return sig.fn && (ARRIVAL_PRIORS[sig.fn]?.[p.fn] || (beside && sig.fn === p.fn)) && !activeHere ? `A new ${sig.fn} leader there. ${leaderLine(sig, p.fn)}` : null;
    case "team-build":
      return sig.fn === p.fn && TEAM_PRIORS[p.fn] && !activeHere ? `A ${p.fn} team being hired. ${leaderLine(sig, p.fn)}` : null;
    case "headcount":
      return sig.size && HEADCOUNT_PRIORS[sig.size.to]?.[p.fn] && !sig.hiredFns.includes(p.fn) ? `Growing. ${leaderLine(sig, p.fn)}` : null;
    case "gap":
      return sig.fn === p.fn && !sig.hiredFns.includes(p.fn) ? `No ${p.fn} leader on their team page${where}` : null;
    case "investor-new-company":
    case "investor-add-on":
      if (!sig.inv) return null;
      // The warm path is the member's own relationship with the firm, and who buys is its operating team.
      if (follows) return `${warmWords(follows, sig.inv.firm)} ${whoBuysWords(sig.inv.firm)}`;
      // A firm behind one of the member's own seat companies: the history, named (theirs alone).
      if (hist) return `${historyWords(shortFirm(sig.inv.firm), hist.name)} ${whoBuysWords(sig.inv.firm)}`;
      // Anyone else: the firm is not named.
      return sig.kind === "investor-add-on" ? `Two companies coming together under one owner${where}` : `${ownsIt(sig.inv) ? "New owners usually bring in operators" : NEW_MONEY}${where}`;
    case "people-move":
      // Someone the member worked with at a seat is there now: a warm way in for any function, the member's alone.
      return sig.w ? `${WAVE_WHY["people-move"]}${where}` : null;
    default: {
      // The first wave (lib/radar/wave1.ts): only for a function it names, never where a fractional in it is active now.
      if (!sig.w || !(sig.w.per[p.fn] ?? sig.w.per["*"]) || activeHere) return null;
      if (sig.kind === "stale-seat" && sig.fn !== "Sales") return p.work ? `Still hiring ${/^[AEIOU]/.test(sig.fn ?? "") ? "an" : "a"} ${sig.fn} leader${where}` : null;
      return `${WAVE_WHY[sig.kind as WaveKind]}${where}`;
    }
  }
}

/** Why a first-wave signal is for the member, in a few words (the reason line, before "at a company that fits ..."). */
const WAVE_WHY: Record<WaveKind, string> = {
  "leader-seat": "A leader seat posted",
  "first-seats": "First seats posted",
  "rapid-hiring": "Hiring fast",
  "first-managers": "First managers posted",
  "gtm-ai": "GTM engineer roles posted",
  migration: "A systems move posted",
  "leader-change": "A leadership change",
  "second-raise": "A second raise",
  regulated: "Regulated work",
  trust: "A compliance program starting",
  plg: "Moving to product-led",
  "partner-program": "A partner program starting",
  "connection-moved": "Someone you know is there now",
  "member-need": "A member heard of a need",
  "seat-need": "A leader seat taking shape",
  "stale-seat": "A sales leader search still open",
  "people-move": "Someone you worked with is there now",
  news: "News on its own site",
};

/** A followed firm's new company outranks every ordinary signal: an open role scores at most ROLE_P x 1 (x 1.6 for a Hot path). */
export const INVESTOR_FOLLOW_P = 3;
/** A firm behind one of the member's own seat companies (RN_INVESTOR_HISTORY=1): above every ordinary signal, under a firm they follow. */
export const INVESTOR_HISTORY_P = 2;
/** Anyone else: a light prior by function (the matrix's pe-portfolio-add), never High (capped under it). */
export const INVESTOR_PRIORS: Record<string, number> = { Finance: 0.2, Operations: 0.15, RevOps: 0.15, Sales: 0.12, Marketing: 0.1, People: 0.1 };

/** The source says the investor took control: a platform or an add-on, or a control stake (radar/index.ts `whole`). */
const ownsIt = (x: NonNullable<RawSignal["inv"]>) => !!x.deal || x.stake === "control";
/** A stake, or no word on how much: the company has a new investor, never a new owner. */
const NEW_MONEY = "New investors often want faster growth";

/**
 * An investor signal's why-now, never naming the company (the row and the card name it when the member may see it):
 * "Joined Northfield Capital's portfolio on Dec 12 · new owners usually bring in operators fast", or "new investors often want faster growth" where control is not stated. For RevOps, the
 * private equity paths say so: a new platform with a Sales leader search open or one that ended, or two brands merging.
 */
export function investorWhyNow(sig: Pick<RawSignal, "kind" | "inv">, fn: string, followed: boolean): string {
  const x = sig.inv!;
  const firm = followed ? x.firm : "a private equity or venture firm";
  const day = dayWords(x.day);
  const on = day ? ` on ${day}` : "";
  const platform = x.deal === "platform";
  const sales = x.sales === "open" ? "with a Sales leader search open" : x.sales === "left" ? "with its last Sales leader off the team page" : "";
  if (sig.kind === "investor-add-on") {
    const head = `Added another company under ${firm}${on}`;
    if (fn === "RevOps") return `${head} · two brands to merge onto one revenue system, a VP RevOps job${sales ? `, ${sales}` : ""}`;
    return `${head} · two companies to bring together`;
  }
  const head = `Joined ${firm}'s portfolio${platform ? " as a platform" : ""}${on}`;
  if (fn === "RevOps" && platform && sales) return `${head}, ${sales} · a new platform usually hires its VP RevOps next`;
  if (!ownsIt(x)) return `${head} · ${NEW_MONEY[0].toLowerCase()}${NEW_MONEY.slice(1)}`;
  if (fn === "RevOps") return `${head} · new owners usually rebuild the revenue engine`;
  return `${head} · new owners usually bring in operators fast`;
}


/** A signal scored for one member. */
export interface Scored extends RawSignal {
  why: string;
  score: number;
  band: RadarBand;
  whyNow: string;
  /** When a hire is likely, in months from now [from, to]: the rule's window from where the company is in it. Internal (it weighs and orders); a member sees only "Open now" or dated signals, never the window. */
  horizon: [number, number];
  /** A full-time leader of the member's function is known there now, so the score is held under Medium (FT_CAP). */
  held?: true;
  /** The seat is taken, and this change makes work there anyway (workBeside). Only with RN_NEED. */
  beside?: true;
  /** "Its first hire" that is hard to believe there (doubted): no opening, and held under Medium. Only with RN_NEED. */
  doubt?: true;
  /** The kind of help it points to, shown nowhere (lib/helpKind.ts). Only with RN_NEED. */
  help?: Help;
  /** An investor signal at a firm the member works with: how they know it (the card names the firm then). */
  follows?: InvestorRel;
  /** An investor signal at a firm behind one of the member's own seat companies (RN_INVESTOR_HISTORY=1): the firm and that seat company. Theirs alone. */
  seatBacker?: { firmId: string; via: string };
  /**
   * Outside the member's ideal client, shown anyway (a history firm's new company, someone they worked with moving). The
   * page can tag it; counts that promise ideal-client fits leave it out (fitsOnly).
   */
  outside?: true;
}

/**
 * No opening by itself (RN_NEED): a seat that is taken (a leader in place, a full-time hire took it, a fractional still in it), a
 * "first hire" at a company too big for it, or a Low guess from what happened in another function.
 */
export const noOpening = (y: Scored, fn: string | null): boolean =>
  !!y.held || !!y.doubt || y.kind === "tenure" || y.endReason === "Converted to full-time" || y.endReason === "Replaced by full-time hire" || (y.band === "Low" && y.fn !== fn && !(y.kind === "sales-build" && fn === "Sales"));

/** The signals that fit the member's ideal client: what a count of fits may count (the ones tagged outside left out). */
export const fitsOnly = <X extends { outside?: true }>(xs: readonly X[]): X[] => xs.filter((x) => !x.outside);

/** A rule's window [a, b] months after the event, `t` months after it: months from now. Past the window: soon, if at all. */
export const aheadOf = (gap: readonly [number, number], t: number): [number, number] =>
  t > gap[1] ? [0, 3] : [Math.max(0, gap[0] - t), Math.max(1, gap[1] - t)];

export interface ScoreCtx {
  /** Merlin's observed transitions (signals.ts observedTransitions). None: the research's priors alone. */
  counts?: TransitionCounts | null;
  nowMs?: number;
  /** [google network] How well the member knows someone at a company (lib/google/types.ts networkWarmth). Ranks only: the band stays the score's. */
  warmth?: (companyId: string) => Warmth | null;
}

/**
 * [google network] The ranking is likelihood x timing x warmth: a company where the member knows
 * someone ranks higher by how warm that is. Only the order changes, never the score or the band.
 */
export const warmthMultiplier = (w: Warmth | null | undefined) => (w === "Hot" ? 1.6 : w === "Warm" ? 1.35 : w === "Fading" ? 1.15 : w === "Cold" ? 1.05 : 1);

const MONTH_MS = 30.44 * 24 * 60 * 60 * 1000;
/** How a standing state's why-now starts: it is still true, nothing new happened today. */
export const STILL = RADAR_STILL;
/** "marketing", "engineering": a function's team as a career feed's roles read. */
const TEAM_WORD: Record<string, string> = { Marketing: "marketing", Technology: "engineering", Finance: "finance", People: "people", "Customer Success": "customer success" };
const teamWord = (fn: string) => TEAM_WORD[fn] ?? fn.toLowerCase();
const sinceMonths = (atMs: number, nowMs: number) => Math.max(0, Math.floor((nowMs - atMs) / MONTH_MS));

/** A new leader of the member's own function, in place full-time: the least the rules give a new leader (ARRIVAL_PRIORS). No reason is said. */
const OWN_ARRIVAL = { p: 0.15, gap: [0, 6] as [number, number], why: "" };

/** The score, band and why-now of one signal for one member, or null when it isn't theirs. */
export function scoreFor(sig: RawSignal, p: RadarProfile, ctx: ScoreCtx = {}): Scored | null {
  const nowMs = ctx.nowMs ?? Date.now();
  const why = matchWhy(sig, p, nowMs);
  if (!why || !p.fn) return null;
  const beside = !!workBeside(sig, p, nowMs);
  const doubt = !!p.work && doubted(sig);
  const help = p.work && !doubt ? helpOf(sig, p.fn, knowOf(sig, p.fn), beside, nowMs) : null;
  if (!wantsHelp(help, p.wants)) return null;
  // Outside the ideal client but shown anyway (a history firm, someone they worked with): read at the base fit, and tagged.
  const outside = !anyCompany(p) && outsideOk(sig, p) && !inIcp(p.icp, sig.co);
  const fit = anyCompany(p) || outside ? FIT_BASE : fitOf(p.icp!, sig.co);
  const hist = historyOf(sig, p);
  const stage = isStage(sig.stage) ? sig.stage : null;
  const owner = ownerOf(sig.owner);
  const know = knowOf(sig, p.fn);
  const ftLed = know.s === "full-time";
  let score: number;
  let whyNow: string;
  /** A re-surfaced hire: the time its window opened for this member (the card's time). */
  let openedMs: number | null = null;
  /** Adjacent, for a thin-prior function: its floor is lowered by its lift. */
  let floorLift = 1;
  /** When a hire is likely, months from now. */
  let ahead: [number, number] = [0, 12];
  switch (sig.kind) {
    case "role":
      score = ROLE_P * fit;
      whyNow = `Open now · a direct opening in ${p.fn}`;
      ahead = [0, 1];
      break;
    case "seat": {
      const fullTime = sig.endReason === "Converted to full-time" || sig.endReason === "Replaced by full-time hire";
      score = SEAT_P * fit * (fullTime ? FT_PENALTY : 1);
      ahead = [0, 3];
      whyNow = fullTime
        ? `Just ended ${sig.endReason === "Converted to full-time" ? "as a full-time role" : "with a full-time hire"} · less likely to open again`
        : ftLed
          ? `Just ended · ${inPlaceWords(p.fn, know)}, so the seat may stay filled`
          : "Just ended · the seat may be open again";
      break;
    }
    case "departure": {
      const pr = SIGNAL_PRIORS.departure["*"];
      score = pr.p * timing(sinceMonths(sig.atMs, nowMs), pr.gap) * fit;
      ahead = aheadOf(pr.gap, sinceMonths(sig.atMs, nowMs));
      // The leader who left may already be replaced: a full-time leader of the function there now says the seat looks filled.
      const who = p.fn === "Executive" ? "CEO" : leadWord(p.fn);
      whyNow = sig.gone?.late ? `No longer lists ${p.fn === "Executive" ? "its CEO" : `a ${p.fn} leader`} · ${ftLed ? `${inPlaceWords(p.fn, know)}, so the seat looks filled` : pr.why}` : ftLed ? `${who} gone from its website · ${inPlaceWords(p.fn, know)}, so the seat looks filled` : `${who} gone from its website · ${pr.why}`;
      break;
    }
    case "sales-build": {
      const jump = !!sig.build && sig.build.from > 0;
      const pr = SIGNAL_PRIORS[jump ? "sales-jump" : "sales-build"][p.fn];
      const t = sinceMonths(sig.atMs, nowMs);
      const p0 = pr ? pr.p : 0.02;
      const gap = pr ? pr.gap : ([3, 12] as const);
      score = p0 * timing(t, gap) * fit * (ftLed && !beside ? FT_PENALTY : 1);
      ahead = aheadOf(gap, t);
      const posted = jump || sig.build?.first === false ? (sig.build!.to === 1 ? "A full-time sales role posted" : `${sig.build!.to} full-time sales roles posted`) : "First full-time sales roles posted";
      whyNow = pr ? `${posted} · ${pr.why}` : `${posted} · a sales build sometimes brings other seats`;
      break;
    }
    case "funding": {
      const pr = SIGNAL_PRIORS.funding[p.fn];
      score = (pr ? pr.p : 0.08) * timing(sinceMonths(sig.atMs, nowMs), pr ? pr.gap : [0, 6]) * fit;
      ahead = aheadOf(pr ? pr.gap : [0, 6], sinceMonths(sig.atMs, nowMs));
      whyNow = pr ? `Raised money · ${pr.why}` : "Raised money · a round usually brings new seats";
      break;
    }
    case "adjacent": {
      // The card's own seat, and only it: the headline, the why-now line and the score are about the same hire.
      const x = { fn: sig.fn!, ym: sig.ym ?? hireMonth(sig.at.slice(0, 7)) };
      if (!x.ym || x.fn === p.fn) return null;
      const l = likelihood(x.fn, p.fn, stage, owner, { employees: sig.co.employees, businessModel: sig.co.model ?? null }, ctx.counts);
      const named = p.beforeFromMember && p.before.includes(x.fn);
      const lp = named ? 1 - (1 - l.p) * (1 - BEFORE_BOOST) : l.p;
      const t = Math.max(0, monthsAgo(x.ym, nowMs));
      // Long past its window: nothing to say on a card.
      if (windowGone(t, l.gap)) return null;
      // A function the rules seldom name (Growth, Customer Success, Partnerships, AI GTM, Product) is read against its own ceiling, at most to Medium.
      const raw = lp * timing(t, l.gap);
      const lift = thinLift(p.fn);
      floorLift = lift;
      score = (lift > 1 ? Math.min(raw * lift, Math.max(raw, UNKNOWN_CAP)) : raw) * fit;
      ahead = aheadOf(l.gap, t);
      whyNow = hireWhyNow(x.fn, p.fn, t, l);
      if (sig.reopen) {
        // Re-surfaced once: this member's window opens in this run's window, after the hire came in (on the seat's own day of the month).
        const open = windowOpensMs(x.ym, l.gap[0], sig.engagementId ?? sig.key);
        if (!(l.gap[0] > 0 && open > sig.reopen.from && open <= sig.reopen.to && open > (sig.addedMs ?? 0))) return null;
        openedMs = open;
      }
      // A standing hire: only while this member's window is open now (not before it, not after it).
      if (sig.standing && (t < l.gap[0] || windowPassed(t, l.gap))) return null;
      break;
    }
    case "tenure": {
      const x = sig.tenure;
      const mark = (x && (TENURE_MARKS as readonly number[]).includes(x.mark) ? x.mark : 12) as TenureMark;
      const pr = TENURE_PRIOR[mark];
      if (!x) return null;
      const past = Math.max(0, monthsAgo(x.start, nowMs) - mark);
      score = pr.p * timing(past, pr.gap) * fit;
      ahead = aheadOf(pr.gap, past);
      whyNow = `Fractional ${p.fn} seat started ${monthWords(x.start)}, ${agoWords(monthsAgo(x.start, nowMs))} · based on typical tenure: ${pr.words}, so the seat may come up again`;
      break;
    }
    case "rehire": {
      if (!sig.fn || !sig.ended) return null;
      const span = monthSpan(sig.ended.end);
      const since = span ? Math.max(0, monthsAgo(`${Math.floor(span.to / 12)}-${String((span.to % 12) + 1).padStart(2, "0")}`, nowMs)) : REHIRE_MONTHS[0];
      if (since < REHIRE_MONTHS[0] || since > REHIRE_MONTHS[1]) return null;
      const ended = `Fractional ${sig.fn} seat there ended in ${monthWords(sig.ended.end)}`;
      const fullTime = sig.endReason === "Converted to full-time" || sig.endReason === "Replaced by full-time hire";
      if (sig.fn === p.fn) {
        score = REHIRE_SAME_P * fit * (fullTime ? FT_PENALTY : 1);
        whyNow = fullTime
          ? `${ended}, ${sig.endReason === "Converted to full-time" ? "as a full-time role" : "with a full-time hire"} · less likely to open again`
          : `${ended} · about a quarter of fractional roles come from companies that hired one before`;
      } else {
        const l = likelihood(sig.fn, p.fn, stage, owner, { employees: sig.co.employees, businessModel: sig.co.model ?? null }, ctx.counts);
        if (!l.rule) return null;
        score = l.p * REHIRE_NEXT_SHARE * fit;
        whyNow = `${ended} · they've hired fractionals before, and ${p.fn} usually follows ${sig.fn}`;
      }
      break;
    }
    case "arrival": {
      const pr = sig.fn ? ARRIVAL_PRIORS[sig.fn]?.[p.fn] ?? (beside && sig.fn === p.fn ? OWN_ARRIVAL : undefined) : undefined;
      if (!pr || !sig.fn) return null;
      score = pr.p * timing(sinceMonths(sig.atMs, nowMs), pr.gap) * fit;
      ahead = aheadOf(pr.gap, sinceMonths(sig.atMs, nowMs));
      const role = sig.arrived ? roleLabel(sig.fn, (LEADER_LEVELS as readonly string[]).includes(sig.arrived.level) ? (sig.arrived.level as LeaderLevel) : "Head") : leadWord(sig.fn);
      whyNow = `New ${sig.arrived?.kind === "full-time" ? "full-time " : ""}${role} on their team page (${monthWords(sig.at.slice(0, 7))})${pr.why ? ` · ${pr.why}` : ""}`;
      break;
    }
    case "team-build": {
      const pr = TEAM_PRIORS[p.fn];
      if (!pr || !sig.team) return null;
      score = pr.p * timing(sinceMonths(sig.atMs, nowMs), pr.gap) * fit;
      ahead = aheadOf(pr.gap, sinceMonths(sig.atMs, nowMs));
      whyNow = `${sig.team.to} full-time ${teamWord(p.fn)} roles posted (${sig.team.from} before) · ${pr.why}`;
      break;
    }
    case "headcount": {
      const pr = sig.size ? HEADCOUNT_PRIORS[sig.size.to]?.[p.fn] : undefined;
      if (!pr || !sig.size) return null;
      score = pr.p * timing(sinceMonths(sig.atMs, nowMs), pr.gap) * fit;
      ahead = aheadOf(pr.gap, sinceMonths(sig.atMs, nowMs));
      whyNow = `Grew from ${sig.size.from} to ${withCommas(sig.size.to)} people (on file ${monthWords(sig.at.slice(0, 7))}) · ${pr.why}`;
      break;
    }
    case "investor-new-company":
    case "investor-add-on": {
      if (!sig.inv) return null;
      const follows = followsOf(sig, p);
      if (follows) {
        score = INVESTOR_FOLLOW_P * fit;
        ahead = [0, 3];
      } else if (hist) {
        score = INVESTOR_HISTORY_P * fit;
        ahead = [0, 3];
      } else {
        const pr = INVESTOR_PRIORS[p.fn] ?? 0.06;
        score = Math.min(pr * timing(sinceMonths(sig.atMs, nowMs), [0, 6]) * fit, UNKNOWN_CAP);
        ahead = aheadOf([0, 6], sinceMonths(sig.atMs, nowMs));
      }
      whyNow = investorWhyNow(sig, p.fn, !!follows || !!hist);
      break;
    }
    case "gap": {
      const share = stage ? propensity(p.fn, stage) : 0;
      if (!stage || share < GAP_MIN_SHARE || know.s === "full-time") return null;
      // Never High: a share of seats, not a rate.
      score = Math.min(share * fit, UNKNOWN_CAP);
      const checked = know.s === "none" ? ` (checked ${monthWords(know.teamAt.slice(0, 7))})` : "";
      whyNow = `No ${p.fn} leader on their team page${checked}, and no fractional ${p.fn} seat on file · at ${stage} revenue, about 1 in ${Math.round(1 / share)} fractional seats is ${p.fn}`;
      break;
    }
    default: {
      // The first wave: the function's likelihood and window, from the event's own day (a standing copy too).
      const pr = sig.w ? sig.w.per[p.fn] ?? sig.w.per["*"] : undefined;
      if (!pr || !sig.w) return null;
      const t = sinceMonths(sig.w.on, nowMs);
      score = pr.p * timing(t, pr.gap) * fit;
      ahead = aheadOf(pr.gap, t);
      whyNow = `${sig.w.short} · ${pr.why}${sig.w.buyer ? ` · ${sig.w.buyer}` : ""}`;
      break;
    }
  }
  // Somebody leads the team already: the dated fact alone, never what a first hire usually needs.
  if (p.work && (ftLed || beside) && firstTeamOf(sig) === p.fn) whyNow = whyNow.split(" · ")[0];
  // A standing state says what it is: still true, nothing new today.
  // An open role is no standing state: it is open now, whenever the scan first saw it.
  if (sig.standing && sig.kind !== "role") whyNow = `${STILL} ${whyNow}`;
  // Who leads the member's function there: a full-time leader known (website or members) keeps it on the page only;
  // nobody has read their team page: never High on "nobody leads it yet" alone.
  /** The ceiling the caps put on this signal, which tuning keeps (lib/radar/tune.ts). */
  const followed = isInvestorKind(sig.kind) ? followsOf(sig, p) : null;
  // A firm the member doesn't work with: never High from it.
  let cap = sig.kind === "gap" || (isInvestorKind(sig.kind) && !followed && !hist) ? UNKNOWN_CAP : Infinity;
  // A seat that ended, or a leader gone from the website, while a full-time leader of the function is in place there now:
  // the seat looks filled, so never more than Low (the panel says why; a direct open role keeps its score).
  if ((sig.kind === "departure" || sig.kind === "seat") && ftLed) (score = Math.min(score * FT_PENALTY, FT_CAP)), (cap = FT_CAP);
  if (sig.kind === "tenure" || sig.kind === "rehire" || sig.kind === "arrival" || sig.kind === "team-build" || sig.kind === "headcount") {
    if (ftLed && !beside) (score = Math.min(score * FT_PENALTY, FT_CAP)), (cap = FT_CAP);
    else if (know.s === "unknown") (score = Math.min(score, UNKNOWN_CAP)), (cap = UNKNOWN_CAP);
  }
  if (sig.kind === "adjacent" || sig.kind === "sales-build") {
    if (ftLed && !beside) (score = Math.min(score * (sig.kind === "adjacent" ? FT_PENALTY : 1), FT_CAP)), (cap = FT_CAP);
    else if (know.s === "unknown") (score = Math.min(score, UNKNOWN_CAP)), (cap = UNKNOWN_CAP);
  }
  // The first wave: a full-time leader of the member's function known there holds it under Medium (unless the finding read
  // the leaders itself, or a member said so); below the doc's High threshold, it is held under High.
  if (isWaveKind(sig.kind)) {
    const pr = sig.w?.per[p.fn] ?? sig.w?.per["*"];
    if (ftLed && !pr?.keep && !beside) (score = Math.min(score * FT_PENALTY, FT_CAP)), (cap = FT_CAP);
    else if (!pr?.high) (score = Math.min(score, UNKNOWN_CAP)), (cap = UNKNOWN_CAP);
  }
  if (doubt) (score = Math.min(score, FT_CAP)), (cap = Math.min(cap, FT_CAP));
  // A thin-prior function's adjacent hires keep a floor lowered by the same lift, so its members get them at all (Low, on the page).
  if (!(score >= SCORE_FLOOR / floorLift)) return null;
  // A re-surfaced hire goes out only when it now reads Medium or High (Low never goes by email), on its untuned score.
  if (openedMs !== null && bandOf(score) === "Low") return null;
  // The member's tuning, after the floor (it never adds or drops a signal) and under the caps (a full-time leader stays under Medium).
  const mult = tuneMultiplier(p.tune, sig.kind);
  if (mult !== 1) score = Math.min(score * mult, cap);
  const band = bandOf(score);
  const horizon = ahead;
  const held = doubt ? ({ doubt: true } as const) : cap === FT_CAP ? ({ held: true } as const) : {};
  const more = { ...held, ...(beside ? { beside: true as const } : {}), ...(help ? { help } : {}) };
  const fol = { ...(followed ? { follows: followed } : {}), ...(hist && sig.inv ? { seatBacker: { firmId: sig.inv.firmId, via: hist.companyId } } : {}), ...(outside ? { outside: true as const } : {}) };
  if (openedMs !== null) return { ...sig, at: new Date(openedMs).toISOString(), atMs: openedMs, why, score, band, whyNow, horizon, ...more, ...fol };
  return { ...sig, why, score, band, whyNow, horizon, ...more, ...fol };
}

/** The months-ago words, for lines that are not a hire's ("this month", "2 months ago"). */
export const sinceWords = (atMs: number, nowMs: number) => agoWords(sinceMonths(atMs, nowMs));

const KIND_RANK: Record<RawSignal["kind"], number> = {
  "investor-new-company": -2, "investor-add-on": -1,
  role: 0, seat: 1, departure: 2, adjacent: 3, arrival: 4, "sales-build": 5, "team-build": 6, funding: 7, rehire: 8, tenure: 9, headcount: 10, gap: 11,
  "member-need": 12, "connection-moved": 13, "seat-need": 14, "leader-seat": 15, "first-seats": 16, "leader-change": 17, "stale-seat": 18, "rapid-hiring": 19, "second-raise": 20, migration: 21,
  "gtm-ai": 22, "first-managers": 23, trust: 24, "partner-program": 25, plg: 26, regulated: 27, "people-move": 13, news: 21,
};

/**
 * The signals for this member, ranked by score (most likely first); ties by kind (roles first), then newest. Never one
 * tagged outside the ideal client (owner call 1, Dec 19, 2026): those sit beside the daily signals (besideFor), never
 * in them, their emails or their counts.
 */
export const signalsFor = (all: RawSignal[], p: RadarProfile, ctx: ScoreCtx = {}): Scored[] => runSync(signalsSteps(all, p, ctx));
/** signalsFor in steps (lib/stepping.ts): the server gives its thread back between them. */
export function* signalsSteps(all: RawSignal[], p: RadarProfile, ctx: ScoreCtx = {}): Steps<Scored[]> {
  return (yield* ranked(all, p, ctx)).filter((x) => !x.outside);
}
/** The member's history signals outside their ideal client (a history firm's new company, someone they worked with moving), ranked the same. */
export function besideFor(all: RawSignal[], p: RadarProfile, ctx: ScoreCtx = {}): Scored[] {
  return runSync(ranked(all, p, ctx)).filter((x) => !!x.outside);
}
function* ranked(all: RawSignal[], p: RadarProfile, ctx: ScoreCtx): Steps<Scored[]> {
  const w = (x: Scored) => x.score * warmthMultiplier(ctx.warmth?.(x.companyId)); // [google network]
  const out: Scored[] = [];
  yield* each(all, (x) => {
    const y = scoreFor(x, p, ctx);
    if (y) out.push(y);
  });
  return yield* sortSteps(out, (a, b) => w(b) - w(a) || KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.atMs - a.atMs || a.key.localeCompare(b.key));
}

/** What goes by email and Slack: everything but Low (Low stays on the page). */
export const deliverable = <X extends { band: RadarBand }>(xs: X[]) => xs.filter((x) => x.band !== "Low");

/** What a member's day remembers: each signal key sent (when), and each company sent (when, internal id). */
export interface DayMemory {
  sent: Record<string, string>;
  shown?: Record<string, string>;
  /**
   * "Why not" (lib/radar/out.ts), by internal company id: a company the member left out is skipped
   * (one left out "Not now" only until something new happens there); one they asked to see anyway
   * goes first, inside the day's limit.
   */
  out?: Record<string, RadarOutEntry>;
}

/**
 * A member's day (the morning run's selection): their unsent High and Medium events, most likely
 * first, at most RADAR_DAY_MAX companies (`max`: more in a twice-a-week or weekly email, RADAR_ROLLUP_MAX; a company's other signals that day ride along with it).
 * When fewer than RADAR_DAY_MIN companies come from fresh events, the strongest standing states
 * (High or Medium, never shown: none of their own events went out) fill it to RADAR_DAY_MIN,
 * labelled "Still a good time". A company sent in the last RADAR_COMPANY_QUIET_DAYS is not sent
 * again unless something new happened there: a calendar signal (a window opening, a tenure mark, a
 * rehire gap) or a standing state skips it, an event (a role, a hire, an ended seat, a leader
 * gone or arrived, a burst of hiring, money, a size change, a gap first seen) doesn't. Both lists
 * come ranked (signalsFor). Pure.
 */
export function pickDaily<X extends Scored>(fresh: X[], standing: X[], mem: DayMemory, nowMs: number, max = RADAR_DAY_MAX): { send: X[]; fromEvents: number } {
  const quiet = (companyId: string) => {
    const at = Date.parse(mem.shown?.[companyId] ?? "");
    return Number.isFinite(at) && nowMs - at < RADAR_COMPANY_QUIET_DAYS * 24 * 60 * 60 * 1000;
  };
  const unsent = (x: X) => !mem.sent[x.key] && !(x.of && mem.sent[x.of]) && !(x.sameAs ?? []).some((k) => mem.sent[k]);
  const out = mem.out;
  // Left out by the member: none of its signals, unless it is "Not now" and this one is newer.
  const leftOut = (x: X) => !!out && isOut(out[x.companyId], x.atMs);
  // Asked for anyway: first, in the order they came. Nothing changes without one (stable).
  if (out && Object.values(out).some((e) => e.r === "anyway")) {
    const want = (x: X) => wantsAnyway(out[x.companyId], nowMs);
    fresh = [...fresh.filter(want), ...fresh.filter((x) => !want(x))];
  }
  if (out) (fresh = fresh.filter((x) => !leftOut(x))), (standing = standing.filter((x) => !leftOut(x)));
  const send: X[] = [];
  const cos = new Set<string>();
  for (const x of fresh) {
    if (x.band === "Low" || !unsent(x) || (isCalendar(x) && quiet(x.companyId))) continue;
    if (cos.has(x.companyId)) {
      // The same company's other signals today, once each.
      if (!send.some((y) => y.key === x.key)) send.push(x);
    } else if (cos.size < max) {
      cos.add(x.companyId);
      send.push(x);
    }
  }
  const fromEvents = cos.size;
  if (cos.size < RADAR_DAY_MIN)
    for (const x of standing) {
      if (cos.size >= RADAR_DAY_MIN) break;
      if (x.band === "Low" || !unsent(x) || cos.has(x.companyId) || quiet(x.companyId)) continue;
      cos.add(x.companyId);
      send.push(x);
    }
  return { send, fromEvents };
}

/**
 * The functions onboarding would suggest as "usually hired before" `fn`, from the table's
 * leadership hires (beforeOrder). Its rows are read from the state, not from a member's view:
 * only the free facts beforeOrder reads (function, start, type) and the leadership flag, which the
 * server sets the same for every member. Kept per state.
 */
const suggestedMemo = new WeakMap<State, Map<string, string[]>>();
/** The rows behind it (7 MB at 7,400 companies), for the state asked about last alone: each function's answer is kept, never these. */
let infosLast = new WeakMap<State, CoInfo[]>();
export const beforeSuggested = (seed: Seed, s: State, fn: string | null): string[] => runSync(beforeSteps(seed, s, fn));
/** beforeSuggested in steps (lib/stepping.ts): run first, the read after it takes it from the memo. */
export function* beforeSteps(seed: Seed, s: State, fn: string | null): Steps<string[]> {
  let m = suggestedMemo.get(s);
  if (!m) suggestedMemo.set(s, (m = new Map()));
  const k = fn ?? "";
  const hit = m.get(k);
  if (hit) return hit;
  // One run for everyone waiting on the same state, whatever their function.
  const infos = yield* together(infosGoing, s, () => infosLast.get(s), () => makeInfos(seed, s));
  yield;
  const made = m.get(k);
  if (made) return made;
  const out = beforeOrder(infos, fn).suggested;
  m.set(k, out);
  return out;
}
const infosGoing = new WeakMap<State, Steps<CoInfo[]>>();
function* makeInfos(seed: Seed, s: State): Steps<CoInfo[]> {
  let at = 0;
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const firms = T.firmsInReview(seed, s);
  const byCo = new Map<string, EngagementRec[]>();
  for (const e of g.engagements.values()) {
    if ((++at & STEP_EVERY) === 0) yield;
    if (firms.has(e.companyId) || !isLeaderRaw(e, s, tracks)) continue;
    const cell = (v: string | null) => (v ? { s: "value" as const, v, ver: 0 } : { s: "empty" as const });
    // Only leadership hires go in, so the row reads as one (no open role, not below Lead).
    const rec = {
      id: e.id,
      source: "radar",
      verified: false,
      cells: { function: cell(T.fnOf(e, s)), start: cell(T.live(e, s, "start")), type: cell(T.live(e, s, "type")), operator: { s: "locked" as const, ver: 0 } },
      people: [],
      updatedAt: null,
      yours: false,
      opened: null,
      closed: null,
    } as EngagementRec;
    const l = byCo.get(e.companyId) ?? [];
    l.push(rec);
    byCo.set(e.companyId, l);
  }
  const infos = [...byCo.values()].map((engs) => ({ c: {} as CompanyRec, engs }) as unknown as CoInfo);
  infosLast = new WeakMap([[s, infos]]);
  return infos;
}

/** The member's radar profile: function, Ideal Fractional Profile, and the functions before theirs. */
/** `suggest: false`: `before` holds the member's own answer only, without the suggestion worked out over every seat (the read models keep that one, lib/views/kinds.ts). */
export function profileOf(seed: Seed, s: State, memberId: string, fn: string | null, opts: { suggest?: boolean } = {}): RadarProfile {
  const prof = s.profiles[memberId] ?? {};
  const own = Array.isArray(prof.before) ? prof.before.filter((x) => typeof x === "string" && x !== fn) : [];
  return {
    memberId,
    fn: fn && fn !== "Other" ? fn : null,
    // What they chose and what their own clients have in common, together (lib/idealClient.ts).
    icp: T.idealIcpOf(seed, s, memberId),
    before: own.length ? own : fn && fn !== "Other" && opts.suggest !== false ? beforeSuggested(seed, s, fn) : [],
    beforeFromMember: own.length > 0,
    clients: T.memberOwnCompanyIds(seed, s, memberId),
    ...((xs) => (xs.length ? { investors: new Map(xs.map((x) => [x.firmId, x.rel] as const)) } : {}))(memberInvestors(prof.investors)),
    // The investor graph's history (RN_INVESTOR_HISTORY=1): the firms behind the member's own seat companies, derived for them alone.
    ...(investorHistoryEnabled() ? historyProfile(seed, s, memberId) : {}),
    ...(T.needForId(seed, s, memberId) ? { work: true as const } : {}),
    ...((t) => (Object.keys(t).length ? { tune: t } : {}))(cleanTune((prof as { radarTune?: unknown }).radarTune)),
  };
}

/** The member's history firms as Crystal Ball reads them: firm id -> the seat company it backed (the earliest one on file). */
function historyProfile(seed: Seed, s: State, memberId: string): Pick<RadarProfile, "history"> {
  const xs = T.historyFirmsOf(seed, s, memberId);
  if (!xs.length) return {};
  const g = T.graph(seed, s);
  const m = new Map<string, { companyId: string; name: string }>();
  for (const h of xs) {
    const co = h.via.map((id) => g.companies.get(id)).find(Boolean);
    if (co) m.set(h.firmId, { companyId: co.id, name: co.name });
  }
  return m.size ? { history: m } : {};
}
