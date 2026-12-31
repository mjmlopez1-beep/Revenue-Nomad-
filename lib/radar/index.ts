/**
 * The radar (server only; members read it by FEATURE_NAME, lib/radar/types.ts): every morning,
 * each member gets the signals that match their Ideal Fractional Profile, by Slack (when
 * connected) and email, and the app lists each day's companies. See lib/radar/types.ts for the
 * signals and lib/radar/present.ts for what a card reveals.
 *
 * When it runs: on its schedule (lib/schedule.ts; once a UTC day from 13:00 UTC by default, the
 * owner can change it in Pilot metrics), started by the scheduler's timer or a page load
 * (maybeRadar), and when an admin presses "Run now" on Pilot metrics (runRadar with force).
 * RN_RADAR=0 turns the scheduled run off. A run looks back to the last run (at most 7
 * days), and a day with no signal for a member sends that member nothing.
 *
 * Every member gets every signal: a company's name is locked for everyone until they unlock it,
 * so nothing here is held back by plan. Each card names the company only when the member's table
 * does (Trial and Pro aside: they see every name). In the email each card opens its own company's
 * record over that day's companies (RadarCard.open, radarOpenPath: /?sig=<day>&c=<id>), where it opens
 * as on the page: free on Trial and Pro, today's one in full on Free, COMPANY_PRICE with billing off
 * (crystalCompanyIds is what the server checks; lib/table.ts crystalOf the plan's rule). The button
 * under the cards opens the day's companies (radarPath: /?p=table&sig=<day>). Every link in the email
 * signs the member in once (lib/emailIn.ts); Slack's never do, a channel being shared.
 * In Slack a named company also links to its record, and one the member knows shows its logo.
 * Plans (lib/plan.ts) change delivery only: Pro (and the trial) get signals at once, when a scan or
 * a change to a seat makes one, in the next alert batch with Slack or a webhook (radarInstant);
 * everyone else gets one radar a UTC day. With billing off nobody is on Pro.
 *
 * What the member chose (Notifications, lib/radar/types radarPrefs): the email every morning, twice a
 * week (Monday and Thursday) or once a week (Monday), or off, and Crystal Ball in Slack on or off,
 * apart. A twice-a-week or weekly email waits for its day (radarEmailDue), and what moved meanwhile
 * stays unsent, so its email rolls it up (up to RADAR_ROLLUP_MAX companies). Slack keeps its own pace.
 * Nothing goes out, by email or Slack, on a day with no new company for the member: a day with only
 * standing states ("still a good time") is kept for the page, not sent (keepForView). One exception,
 * the email only: follow-ups due in Your pipeline are a reason to come back, so a day with a
 * follow-up that came due since the member's last email still sends one, about the follow-ups alone.
 *
 * Follow-ups due (lib/pipelineActions.ts followUpsOf): above the companies in the email, at most
 * EMAIL_FOLLOW_UPS, the most overdue first, each linking to the company's record (signed in, through
 * /api/radar/go like the cards). A company is named only when the member's table shows it (as a
 * member, as the cards), and a person from the member's Google account never is ("the person you
 * know there"). Never in Slack, a channel being shared.
 *
 * The day's view (radarView): the companies that went out that UTC day, as kept with the delivery
 * (State.radar.members[id].days, RADAR_KEEP_VIEW_DAYS: 31 days), so the email's link opens exactly
 * what the email listed. A day nothing went out lists the signals that happened that day. The page
 * reads them as ranges (Today, Last 7 days, Last 30 days): each company once, at its latest day.
 *
 * Never twice: each member's sent signals are kept (State.radar.members[id].sent, 120 days). A
 * signal is marked sent only when it went out by email or Slack. Each company sent is kept 30 days
 * (State.radar.members[id].shown): a calendar signal or a standing state doesn't name it again inside them.
 *
 * A member's day (lib/radar/match.ts pickDaily): their unsent High and Medium events since the last
 * run and the RADAR_CARRY_DAYS before it, at most RADAR_DAY_MAX companies; when fewer than
 * RADAR_DAY_MIN come from events, the strongest standing states they haven't been shown fill it
 * ("Still a good time: …", signals.ts standingSignals). Nothing is made up to fill a day: a member
 * with neither gets nothing.
 *
 * Crystal Ball's ranking (lib/radar/match.ts scoreFor, lib/radar/predict.ts): every member's
 * signals are scored and ranked, most likely first. High and Medium go by email and Slack (the
 * email's top EMAIL_CARDS); Low stays on the page only (the day's view keeps it with the delivery).
 * Merlin's own transitions between fractional seats move the research's priors (observedTransitions).
 *
 * Product signals (State.signals): radar_sent (one per delivery, where = email, slack, email+slack
 * or instant), radar_opened (the email's pixel, or the day's view in the app), radar_clicked (a
 * link in the email or Slack, through /api/radar/go), radar_off (the email turned off: Notifications,
 * Your profile's old switch, or the email's unsubscribe link).
 */
import { cadenceOn } from "../cadence/core";
import { Room, roughBytes } from "../room";
import { timed } from "../slow";
import { crystalFromView, shadowCrystal, viewsServe, viewsShadow } from "../views/web";
import { crystalBucket } from "./bucket";
import { handBack, inTurn, runSliced } from "./steps";
import { pick, runSync, STEP_EVERY, together, type Steps } from "../stepping";
import { createHmac, timingSafeEqual } from "crypto";
import { alertKindOpen, carriedAcross, committedVersion, getsOwners, isAside, isCommittedState, loadSeed, loadState, look5For, memberByToken, moneyClientsKey, peopleCarry, servedBaseBlind, tableInternals as T, zoneOf, type Member, type Seed, type State } from "../table";
import { publicBase } from "../links";
import { localDay } from "../localDay";
import { siteKey } from "../tableFields";
import { emailEnabled } from "../email";
import { billingLive, gated, hasPro, upgradeUrl, type PlanRecord } from "../plan";
import { deliver, functionFor } from "../notify";
import { describerOf, ONE_OLD_DAYS, oneKey, oneWords } from "./one";
import { freeSlackOn } from "./freeSlack";
import { logAlert, pushInbox } from "../inbox";
import { radarAlert } from "./format";
import { passToken, passesReady, pastStandIn, taintState, untaintIfKept } from "./signals";
// Registers what reads the passes kept across a restart (signals.ts useRestore).
import "./passFile";
import { memberMoveFindings, moveLineCleaner } from "../people/fromState";
import { asOfOf, hourEnd, companyFacts, detectSignals, detectSignalsSliced, fundingCompanies, observedTransitions, observedTransitionsSliced, recentFills, recordHeadcount, signalDates, standingSignals, standingSignalsSliced, freshPasses, passesFresh, warmPasses, type RawSignal } from "./signals";
import { deliverable, icpMisses, inIcp, matchWhy, pickDaily, beforeSteps, profileOf, signalsFor, signalsSteps, icpIsEmpty, type RadarProfile, type Scored } from "./match";
import { OUT_MAX, isOut, type RadarOutRow } from "./out";
import { isTuned } from "./tune";
import { bandOf, noWindow } from "./predict";
import { isCalendar } from "./signals";
import { networkWarmth } from "../google/types"; // [google network]
import { teamReadAt } from "../leaders/types";
import { dayOf, factsSaid, rowsOf, viewLine, type CardContext, type MemberSignal } from "./present";
import { EMAIL_FOLLOW_UPS, renderRadarEmail, type EmailFollowUp } from "./format";
import { byTheirRules } from "../ownerFirst";
import { followUpsOf } from "../pipelineActions";
import { fundingSource, type FundingSource } from "./sources/funding";
import { FUNDING_HISTORY_MAX, raiseSignals } from "../funding/types";
import { isDue, settingOf } from "../schedule";
import { needEnv } from "../need";
import { look5Env } from "../look5";
import { GONE_DAYS } from "../moves";
import {
  type RadarKind,
  FEATURE_NAME, RADAR_CARRY_DAYS, RADAR_COMPANY_QUIET_DAYS, RADAR_DAY_MAX, RADAR_DEFAULT_RANGE, RADAR_HOUR_UTC, RADAR_KEEP_DAYS, RADAR_KEEP_VIEW_DAYS, RADAR_MAX_WINDOW_DAYS, RADAR_RANGES, RADAR_ROLLUP_MAX, RADAR_VIEW_DAYS, SIGNAL_EARLY_DAYS, SIG_DAY_RE, bandByAge, emptyRadar, rankAge, seenKey, sigInRange, radarEmailDue, radarOpenPath, radarPath, radarPrefs, radarRangeOf,
  type RadarBand, type RadarDay, type RadarEmail, type RadarRange, type RadarSentRow, type RadarSigView, type RadarOne, type RadarState, type RadarTook, type RadarView,
} from "./types";
import { NOTIFICATIONS_PATH, emailLinker, grantQuery, safePath } from "../emailIn";
import { withCommas } from "../withCommas";
import { proofPickerIn } from "../evidence/store";
import { PROOF_RANK, proofFitLine } from "../evidence/closest";

const DAY = 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
/** A delivery's companies kept for one day's view: at most this many signals. */
const DAY_ROWS_MAX = 200;
/** The UTC day of a time. */
const dayOfMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayStart = (day: string) => Date.parse(`${day}T00:00:00.000Z`);

/* ---------- plans and links ---------- */

/** What billing stores for the member (State.billing, from the billing branch), read defensively: it may not exist. */
const planRecord = (s: State, memberId: string): PlanRecord | undefined =>
  s.billing?.members?.[memberId] as PlanRecord | undefined;
/** Pro or the trial right now. False for everyone while billing is off. */
export const isPro = (s: State, memberId: string, nowMs: number) => hasPro(planRecord(s, memberId), nowMs);

/**
 * What Crystal Ball (and Act now, lib/signals) names for the member: "all" on Pro and Close, and on the trial while it
 * still opens companies today (TRIAL_OPENS_DAILY a UTC day); "capped" on the trial once today's are opened (the rest are
 * described, and the page says so plainly); "none" on Free (a locked company is described, never named) or billing off.
 */
export function crystalNames(s: State, memberId: string, nowMs: number): "all" | "capped" | "none" {
  if (!isPro(s, memberId, nowMs)) return "none";
  if (T.openPlan(s, memberId, nowMs)) return "all";
  if (T.accessFor(s, memberId, nowMs) !== "trial") return "none";
  return T.trialOpensLeft(s, memberId, nowMs) > 0 ? "all" : "capped";
}

/** The signature on the radar's links for one member: unsubscribe, the open pixel and tracked clicks. */
export const radarSig = (memberId: string) => createHmac("sha256", T.ID_KEY).update(`radar:${memberId}`).digest("base64url").slice(0, 22);
const sigOk = (memberId: string, sig: unknown) => {
  const want = Buffer.from(radarSig(memberId));
  const got = Buffer.from(String(sig ?? ""));
  return want.length === got.length && timingSafeEqual(want, got);
};
/** An opaque card id per member: never a record's public id. */
const cardId = (memberId: string, key: string) => createHmac("sha256", T.ID_KEY).update(`radar-card:${memberId}:${key}`).digest("base64url").slice(0, 12);
/** An opaque company id per member, for counting companies in a merged post: never a record's public id. */
const coId = (memberId: string, companyId: string) => createHmac("sha256", T.ID_KEY).update(`radar-co:${memberId}:${companyId}`).digest("base64url").slice(0, 12);

/**
 * A path the click link may send to: the app's root with a query, nothing else (no open
 * redirect). The day's companies (/?p=table&sig=2026-11-19) and a card's company are two (lib/emailIn.ts).
 */
export { safePath };

/**
 * Where a sign-in link returns to (POST { emailLink, to }): the page the visitor asked from, a
 * link to a day's companies say, as more of the sign-in link's query ("&p=table&sig=…"). Only a
 * path safePath allows, without a sign-in code or invite code of its own. "" when there is none.
 */
export function returnQuery(to: unknown): string {
  const path = safePath(to);
  if (!path || path === "/") return "";
  const q = new URLSearchParams(path.slice(2));
  for (const k of ["k", "ref"]) q.delete(k);
  const s = q.toString();
  return s ? `&${s}` : "";
}

/** The radar email's own unsubscribe link (the weekly email's route, with r=radar and the radar's signature). */
export const radarUnsubscribeUrl = (base: string, memberId: string) => `${base}/api/table/unsubscribe?m=${encodeURIComponent(T.pubId(memberId))}&s=${radarSig(memberId)}&r=radar`;

/**
 * Absolute, tracked links for one channel: each card's links and the button go through
 * /api/radar/go. `grant` (the email only, never Slack, which a channel shares): each link also
 * signs the member in, once (lib/emailIn.ts grantQuery).
 */
function tracked(day: RadarDay, base: string, memberId: string, w: "email" | "slack", grant?: (path: string) => string): RadarDay {
  const q = `m=${encodeURIComponent(T.pubId(memberId))}&s=${radarSig(memberId)}&w=${w}`;
  const go = (path: string) => `${base}/api/radar/go?${q}${grant ? `&${grant(path)}` : ""}&to=${encodeURIComponent(path)}`;
  return {
    ...day,
    url: go(day.url),
    cards: day.cards.map((c) => ({ ...c, url: go(c.url), ...(c.place ? { place: go(c.place) } : {}), ...(c.open ? { open: go(c.open) } : {}) })),
  };
}

/* ---------- who has a radar ---------- */

type G = ReturnType<typeof T.graph>;
interface Ctx {
  seed: Seed;
  s: State;
  g: G;
  idx: ReturnType<typeof T.memberIndex>;
  tracks: ReturnType<typeof T.tracksOf>;
  nowMs: number;
}
const ctxOf = (seed: Seed, s: State, nowMs: number): Ctx => ({ seed, s, g: T.graph(seed, s), idx: T.memberIndex(seed, s), tracks: T.tracksOf(seed, s), nowMs });

/** The member's own table shows the company (as a member: an admin's locked companies stay locked here too). */
const knownTo = (c: Ctx, m: Member, companyId: string) => !T.identityHidden(c.g, c.s, c.idx, c.tracks, m, companyId, true);

/**
 * Logos for a delivery's companies that the member's table shows, by internal id: the https
 * address of our own GET /api/logo/<public id> (lib/logo.ts), for Slack to fetch. The icon comes
 * from the company's own website through our server: Slack is never pointed at an icon service, and
 * the address names no domain. Only for a company with a website of its own (not a shared host),
 * and only when the public address is https. A company locked for the member gets none.
 */
async function logosFor(c: Ctx, m: Member, sigs: MemberSignal[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const base = (publicBase() || "").replace(/\/+$/, "");
  if (!/^https:\/\//.test(base)) return out;
  for (const id of new Set(sigs.map((x) => x.companyId))) {
    if (!knownTo(c, m, id)) continue;
    const n = c.g.companies.get(id);
    const site = n ? siteKey(T.live(n, c.s, "website")) : null;
    if (site && !site.includes("/")) out.set(id, `${base}/api/logo/${encodeURIComponent(T.pubId(id))}`);
  }
  return out;
}

/**
 * The email's follow-ups for a member (paths, not yet tracked): every one due, so the email can say
 * how many more there are, each linking to the company's record. A company the member's table
 * doesn't show is "a company in your pipeline", and a person from their Google account is never named.
 */
function emailFollowUps(c: Ctx, m: Member): (Omit<EmailFollowUp, "url"> & { path: string; due: string })[] {
  if (!c.s.pipeline?.[m.id]?.entries?.length) return [];
  // As the member's own Pipeline has them: one they put off with a reminder is not due before its day.
  return byTheirRules(m.id, getsOwners(c.seed, c.s, m), () => followUpsOf(c.seed, c.s, m, c.nowMs, "merlin", (id) => knownTo(c, m, id))).map((f) => ({ title: f.title, line: f.line, due: f.due, path: `/?c=${encodeURIComponent(f.companyPub)}` }));
}
/** Your pipeline in the app: the button of an email about follow-ups alone. */
const PIPELINE_PATH = "/?p=pipeline";

/** A member's cards for one UTC day: every link opens that day's companies; a named one also links to its record. */
function cardContext(c: Ctx, m: Member, day: string, logos: Map<string, string> = new Map(), freeMove: string | null = null): CardContext {
  // Pro and Close: every company shows (open data on paid plans), so every card names its company. The trial: a
  // card names a company the trial opened; the rest stay locked until opened (free, up to the trial's companies a day).
  const pro = isPro(c.s, m.id, c.nowMs);
  // Free (trial over, billing live): Today's first move opens in full, free, while today's is left (`freeMove`, its internal
  // id, from lib/movesView.ts). Every other company unlocks as any does. Billing off: neither.
  const free = gated(planRecord(c.s, m.id), c.nowMs) && T.crystalOf(c.s, m.id, c.nowMs) === "one";
  return {
    // The member's own table, as a member: a company locked for them stays unnamed (an admin's too), unless they are on Pro.
    visible: (companyId) => knownTo(c, m, companyId),
    // Trial and Pro open any Crystal Ball company free; Free opens Today's first move, in full.
    opens: (companyId) => (knownTo(c, m, companyId) ? null : pro ? "free" : free && companyId === freeMove ? "one" : null),
    cardId: (key) => cardId(m.id, key),
    coId: (companyId) => coId(m.id, companyId),
    url: radarPath(day),
    known: (companyId) => knownTo(c, m, companyId),
    place: (companyId) => `/?c=${encodeURIComponent(T.pubId(companyId))}`,
    // The email's card: the company's record, opened from this day's Crystal Ball (its free open ready, as on the page).
    open: (companyId) => radarOpenPath(day, T.pubId(companyId)),
    logo: (companyId) => logos.get(companyId) ?? null,
  };
}

/** A signal as the day's view keeps it. */
const sentRow = (x: MemberSignal & { horizon?: [number, number]; score?: number }): RadarSentRow => ({
  k: x.key,
  c: x.companyId,
  kind: x.kind,
  l: viewLine(x),
  ...((f) => (f ? { f } : {}))(factsSaid(x)),
  ...(x.band ? { b: x.band } : {}),
  ...(x.whyNow ? { w: x.whyNow } : {}),
  // When it happened (the event's own day: signals.ts sets it for every kind that has one), or "ongoing" for a state with
  // none (a gap, or a standing state without a date): never the day it was sent, so New this week means it happened this
  // week. Then when a hire is likely and its score: what the page's side panel and the member's tuning read.
  ...(x.kind === "investor-new-company" && (x.inv?.deal || x.inv?.stake === "control") ? { q: 1 as const } : {}),
  ...(x.ongoing || (x.standing && !x.happened) ? { o: 1 as const } : x.happened || x.at ? { a: (x.happened ?? x.at).slice(0, 10) } : {}),
  ...(x.horizon ? { h: x.horizon } : {}),
  ...(typeof x.score === "number" && Number.isFinite(x.score) ? { s: Math.round(x.score * 1000) / 1000 } : {}),
});
/**
 * Keep `rows` as the day's companies: a row already kept stays once, and one the morning keeps loses its "during the
 * day" mark (it is in the morning's list now).
 */
function keepRows(kept: RadarSentRow[], rows: MemberSignal[], live: boolean) {
  for (const x of rows) {
    const at = kept.find((y) => y.k === x.key);
    if (at) {
      if (!live) delete at.i;
    // Kept during the day (radarInstant): a new move on Today for Pro and the trial.
    } else if (kept.length < DAY_ROWS_MAX) kept.push(live ? { ...sentRow(x), i: 1 } : sentRow(x));
  }
}

/** The member's radar profile, or null when the radar can match nothing for them (no function, or no Ideal Fractional Profile). */
function readyProfile(c: Ctx, m: Member): RadarProfile | null {
  const p = profileOf(c.seed, c.s, m.id, functionFor(c.s, m));
  return p.fn && !icpIsEmpty(p.icp) ? p : null;
}

/** Signed in (or joined), so the radar goes to them, as the weekly email decides. */
const signedIn = (c: Ctx, id: string) => !!c.s.seen[id] || !!c.s.profiles[id] || c.s.members.some((x) => x.id === id);

/** Slack or a webhook works for this member, with Crystal Ball on there. */
const hasSlack = (s: State, id: string) => {
  const mi = s.integrations?.members[id];
  return [mi?.slack, mi?.webhook].some((d) => !!d && !d.broken) && mi?.alerts?.radar !== false;
};
/** The same, and the plan posts Crystal Ball there in full (alertKindOpen). */
const hasDest = (s: State, id: string) => hasSlack(s, id) && alertKindOpen(s, id, "radar");
/** What a post tells of, marked sent once it is accepted (types.ts markTook). */
const tookOf = (sigs: MemberSignal[], live = false): RadarTook => ({ keys: sigs.map((x) => x.key), cos: [...new Set(sigs.map((x) => x.companyId))], ...(live ? { live: true as const } : {}) });

const radarOf = (d: State): RadarState => {
  d.radar ??= emptyRadar();
  d.radar.members ??= {};
  d.radar.stats ??= { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 };
  return d.radar;
};
/** The signals already sent to them, and those in a post still waiting its 15 minutes, so neither goes twice. */
const sentKeys = (s: State, id: string): Record<string, string> => {
  const sent = s.radar?.members?.[id]?.sent ?? {};
  const waiting = s.integrations?.members[id]?.pending?.radar ?? [];
  return waiting.length ? { ...sent, ...Object.fromEntries(waiting.flatMap((x) => (x.kind === "radar" ? (x.took?.keys ?? []).map((k) => [k, x.at]) : []))) } : sent;
};

/**
 * Mark these signals sent to the member, and keep `rows` (the delivered ones and the Low ones that
 * stayed on the page) as the day's companies, for the view the links open. Forgets sent keys older
 * than RADAR_KEEP_DAYS and days older than RADAR_KEEP_VIEW_DAYS.
 */
function markSent(d: State, memberId: string, sigs: MemberSignal[], nowIso: string, via: string, rows: MemberSignal[] = sigs, live = false) {
  const r = radarOf(d);
  const mine = (r.members[memberId] ??= { sent: {} });
  mine.sent ??= {};
  const nowMs = Date.parse(nowIso);
  for (const [k, at] of Object.entries(mine.sent)) if (nowMs - Date.parse(at) > RADAR_KEEP_DAYS * DAY) delete mine.sent[k];
  for (const x of sigs) mine.sent[x.key] = nowIso;
  // Each company sent, for the quiet days a calendar signal or a standing state waits before naming it again.
  const shown = (mine.shown ??= {});
  for (const [k, at] of Object.entries(shown)) if (nowMs - Date.parse(at) > RADAR_COMPANY_QUIET_DAYS * DAY) delete shown[k];
  for (const x of sigs) shown[x.companyId] = nowIso;
  const today = nowIso.slice(0, 10);
  const days = (mine.days ??= {});
  for (const k of Object.keys(days)) if (!SIG_DAY_RE.test(k) || nowMs - dayStart(k) > RADAR_KEEP_VIEW_DAYS * DAY) delete days[k];
  keepRows((days[today] ??= []), rows, live);
  mine.lastAt = nowIso;
  mine.lastCount = sigs.length;
  mine.lastVia = via;
}

/**
 * A day nothing new went out (only companies still a good time): no email, no post, nothing marked
 * sent, but the day's view keeps them, so the page lists them today.
 */
function keepForView(d: State, memberId: string, rows: MemberSignal[], nowIso: string, live = false) {
  const mine = (radarOf(d).members[memberId] ??= { sent: {} });
  keepRows(((mine.days ??= {})[nowIso.slice(0, 10)] ??= []), rows, live);
}

/**
 * Note the day Merlin first saw each signal (RadarState.seen, by seenKey), so one with no day of its own still ages
 * (types.ts sigAge, bandByAge, rankAge). A still-true state counts from the morning Merlin first listed it; an event from
 * when Merlin saw it (its `at`). The first time this runs, everything already there is kept with no day (""): Merlin
 * doesn't know when it first saw those, so they read as old, never all new at once. A key gone from the table and old (or
 * with no day) is forgotten: it reads as old either way. Returns how many it noted.
 */
export function recordSeen(d: State, sigs: readonly Pick<RawSignal, "key" | "at" | "standing">[], nowMs: number): number {
  const r = radarOf(d);
  const first = !r.seen;
  const seen = (r.seen ??= {});
  const today = dayOfMs(nowMs);
  const now = new Set<string>();
  let n = 0;
  for (const x of sigs) {
    const k = seenKey(x.key);
    now.add(k);
    if (k in seen) continue;
    const at = x.standing ? today : (x.at ?? "").slice(0, 10);
    seen[k] = first ? "" : SIG_DAY_RE.test(at) && at <= today ? at : today;
    n++;
  }
  for (const [k, v] of Object.entries(seen)) if (!now.has(k) && (!v || nowMs - dayStart(v) > SIGNAL_EARLY_DAYS * DAY)) delete seen[k];
  return n;
}

/**
 * A member's signals with at most FUNDING_HISTORY_MAX raises the history backfill found (lib/funding:
 * it can record dozens of raises of the last 90 days at once): the best scored stay (`xs` comes best
 * first), the others are left out of this run. They stay on each company's record as facts.
 */
export function capHistoryFunding<X extends { kind: string; history?: true }>(xs: X[], max = FUNDING_HISTORY_MAX): X[] {
  let n = 0;
  return xs.filter((x) => !(x.kind === "funding" && x.history) || ++n <= max);
}

/** Funding events' companies with no ownership on file become VC-backed (by "scan": nobody earned for it, and a member can correct it). */
function inferVcBacked(d: State, events: { companyId: string }[], nowIso: string): number {
  let n = 0;
  for (const f of events) {
    const k = `${f.companyId}.ownership`;
    if (d.values[k]) continue;
    d.values[k] = { value: "VC-backed", by: "scan", at: nowIso, status: "live" };
    n++;
  }
  return n;
}

/* ---------- the day's companies in the app ---------- */

/** [ux ws3] A day read as any company lists at most this many companies. */
export const ANY_COMPANY_MAX = 20;
/** The rows of the first `n` companies, in order. */
function firstCompanies(rows: RadarSentRow[], n: number): RadarSentRow[] {
  const seen = new Set<string>();
  return rows.filter((x) => (seen.has(x.c) ? true : seen.size < n ? (seen.add(x.c), true) : false));
}

/** A day the view still opens when asked for it: today or earlier, inside RADAR_KEEP_VIEW_DAYS. */
const keptDay = (day: string, nowMs: number) => day <= dayOfMs(nowMs) && nowMs - dayStart(day) <= RADAR_KEEP_VIEW_DAYS * DAY;
/** Every day the view still opens, today first: the days Crystal Ball's companies come from (the page's ranges and crystalCompanyIds alike). */
const keptDays = (nowMs: number) => Array.from({ length: RADAR_KEEP_VIEW_DAYS + 1 }, (_, i) => dayOfMs(nowMs - i * DAY)).filter((d) => keptDay(d, nowMs));

/**
 * The member's Crystal Ball rows for these UTC days, as the day's view lists them: a day something
 * went out lists exactly what went out (kept with the delivery); any other day lists the signals
 * that happened that day and never went out. Only companies still on file.
 */
export type DayRows = { p: RadarProfile; ready: boolean; byDay: Map<string, RadarSentRow[]>; raw: RawSignal[]; icpOut?: IcpOut[] };
/**
 * A member's Crystal Ball days, kept for the served state and the seed: Home's first screen, Warm paths, a company's way
 * in, the pipeline and the full table each read them on one load, and each used to work them out again over the whole
 * table (seconds on the real seed). Kept across a commit that touched only parts dayRowsOf never reads (radarBlind,
 * set by lib/paths/ways.ts; scripts/test-crystal-carry.mts checks it reads none and that a carried answer is the one
 * worked out anew), and for a member's CRYSTAL_KEEP_MS window (lib/radar/bucket.ts): before, any write by anyone (a
 * follow, a sign-in) or a new minute worked every member's days out again. Read it, never change it.
 */
/** `until`: rows from a stale read model (lib/views): looked up again after this moment, when a request can wait for it. */
type DayRowsMemo = { seed: Seed; by: Room<{ b: number; token: object; rows: DayRows; until?: number }> };
/** A member's own part: `raw` lists the passes' own signals, the same ones for everyone, so its places in the list and not the signals. */
const dayRowsBytes = ({ raw, ...own }: DayRows) => roughBytes(own) + 8 * raw.length;
let dayRowsMemo = new WeakMap<State, DayRowsMemo>();
let dayRowsLast: { ver: number; memo: DayRowsMemo } | null = null;
let radarBlind: ReadonlySet<string> | null = null;
export function useRadarBlind(blind: ReadonlySet<string>): void {
  radarBlind = blind;
}
/** For the checks: nothing kept (the next read works the days out, or reads their read model, again). */
export function forgetDayRows(): void {
  dayRowsMemo = new WeakMap();
  dayRowsLast = null;
  viewsKept = new WeakMap();
}
let dayRowsBuilds = 0;
let dayRowsCarried = 0;
/** For the checks (scripts/test-warmfix.mts, test-crystal-carry.mts): how many times a member's Crystal Ball days were worked out, not read from the memo, and how many memos were carried across a commit. */
export const dayRowsStats = () => ({ builds: dayRowsBuilds, carried: dayRowsCarried });
/** A member's days by what was asked, and who their clients in Money are (moneyClientsKey, asked beside radarBlind): a client is never a target. */
const daysKey = (s: State, m: Member, standing: boolean, wanted: string[]): string => `${m.id}\u0000${standing ? 1 : 0}\u0000${needEnv() ?? ""}\u0000${wanted.join(",")}\u0000${moneyClientsKey(s, m.id)}`;
function dayRowsMemoOf(c: Ctx): DayRowsMemo {
  let memo = dayRowsMemo.get(c.s);
  if (memo && memo.seed === c.seed) return memo;
  const last = dayRowsLast;
  if (last && last.memo.seed === c.seed && radarBlind && carriedAcross(last.ver, c.s, radarBlind, { came: true, people: peopleCarry(c.seed, c.s) })) {
    memo = last.memo;
    dayRowsCarried++;
  } else memo = { seed: c.seed, by: new Room(null, 400, 32) };
  dayRowsMemo.set(c.s, memo);
  const ver = committedVersion(c.s);
  if (ver !== null && !(last && last.ver > ver)) dayRowsLast = { ver, memo };
  return memo;
}
function dayRows(c: Ctx, m: Member, wanted: string[], opts: { standing?: boolean } = {}): DayRows {
  if (!isCommittedState(c.s)) return dayRowsOf(c, m, wanted, opts);
  const memo = dayRowsMemoOf(c);
  const b = crystalBucket(m.id, c.nowMs);
  const k = daysKey(c.s, m, !!opts.standing, wanted);
  let hit = memo.by.get(k);
  // Kept with the passes it read (lib/radar/signals.ts passToken): worked out from passes from before, it is kept only
  // until the state's own passes are in.
  const token = passToken(c.s);
  if (!hit || hit.b !== b || hit.token !== token) {
    hit = { b, token, rows: timed("crystal", () => dayRowsOf(c, m, wanted, opts)) };
    keepDays(c, m, wanted, opts, k, hit);
  }
  return hit.rows;
}
function keepDays(c: Ctx, m: Member, wanted: string[], opts: { standing?: boolean }, k: string, hit: { b: number; token: object; rows: DayRows }): void {
  dayRowsMemoOf(c).by.set(k, hit, dayRowsBytes(hit.rows));
  // Passes from before (a refresh is under way) are not what the worker made its answer from: nothing to compare.
  if (viewsShadow() && passesFresh(c.s) && !isAside(c.s)) {
    const v = variantOf(wanted, opts, c.nowMs);
    if (v) shadowCrystal(c.seed, c.s, m, v, hit.rows, c.nowMs);
  }
}
/** A member's days being worked out in steps, by the state and what was asked: everyone who asks for the same waits for the one run. */
const daysGoing = new WeakMap<State, Map<string, Promise<void>>>();
/** dayRows' answer worked out in steps and kept, so the read after it takes nothing (2026-12-23: it held the thread for 0.3 s). */
async function daysInSteps(c: Ctx, m: Member, wanted: string[], opts: { standing?: boolean }): Promise<void> {
  const b = crystalBucket(m.id, c.nowMs);
  const k = daysKey(c.s, m, !!opts.standing, wanted);
  let on = daysGoing.get(c.s);
  if (!on) daysGoing.set(c.s, (on = new Map()));
  const run = on.get(k);
  if (run) return run;
  const go = (async () => {
    // The passes were replaced on the way (theirs from before, or the new ones came in): part of it may be from the others,
    // so it is not kept, and worked out once more.
    for (let tries = 0; tries < 2; tries++) {
      const token = passToken(c.s);
      const had = dayRowsMemoOf(c).by.get(k);
      if (had && had.b === b && had.token === token) return;
      const rows = await timed("crystal:all", () => runSliced(dayRowsSteps(c, m, wanted, opts), "crystal"));
      if (passToken(c.s) === token) return keepDays(c, m, wanted, opts, k, { b, token, rows });
    }
  })().finally(() => on!.delete(k));
  on.set(k, go);
  await go;
}
/**
 * Before a member's Crystal Ball days are read on a served state: when they would be worked out (not kept for the
 * member), the whole-table passes they read are worked out first in steps (lib/radar/signals.ts warmPasses), giving the
 * thread back as they go. The days that follow then read the passes from the memo. Same answer; nothing held for seconds.
 */
async function warmDayRows(c: Ctx, m: Member, wanted: string[], opts: { standing?: boolean } = {}, days = true): Promise<void> {
  if (!isCommittedState(c.s) || !wanted.length) return;
  const memo = dayRowsMemoOf(c);
  const k = daysKey(c.s, m, !!opts.standing, wanted);
  const b = crystalBucket(m.id, c.nowMs);
  const hit = memo.by.get(k);
  if (hit && hit.b === b && hit.token === passToken(c.s) && !(hit.until && Date.now() >= hit.until)) return;
  // The member's profile reads the state's members, fractionals and facts by record: worked out in steps first (kept).
  await T.prepare(c.seed, c.s);
  // Worked out already by the worker (lib/views): the finished rows, with nothing of the whole table read here.
  // Read aside, never from the worker's finished rows: those were made with the member's network.
  const v = viewsServe() && !isAside(c.s) ? variantOf(wanted, opts, c.nowMs) : null;
  if (v) {
    const got = await crystalFromView(c.seed, c.s, m, v, wanted, c.nowMs);
    if (got) {
      memo.by.set(k, { b, token: passToken(c.s), rows: got.rows, ...(got.until ? { until: got.until } : {}) }, dayRowsBytes(got.rows));
      return;
    }
    if (hit && hit.b === b) memo.by.delete(k);
  }
  const fn = profileOf(c.seed, c.s, m.id, functionFor(c.s, m), { suggest: false }).fn;
  if (!fn) return;
  // The functions usually hired before theirs, over every seat: the profile reads it.
  await runSliced(beforeSteps(c.seed, c.s, fn), "before");
  await warmPasses(c.seed, c.s, Math.min(...wanted.map(dayStart)), c.nowMs);
  await inTurn();
  if (days) await daysInSteps(c, m, wanted, opts);
}
/**
 * The same for the companies in a member's Crystal Ball (crystalCompanyIds, crystalRowsOf): call it, then read them, at the same
 * moment. `days` false: only the passes they share, for a reader that does not read this member's own days.
 */
export async function warmCrystal(seed: Seed, s: State, m: Member, nowMs: number, days = true): Promise<void> {
  // ctxOf reads the graph, members and tracks: worked out in steps first when this state's are not kept yet.
  if (isCommittedState(s)) await T.prepare(seed, s);
  await warmDayRows(ctxOf(seed, s, nowMs), m, keptDays(nowMs), { standing: true }, days);
}
/**
 * What a start works out first (lib/warm.ts): the whole-table passes, and, for a member (by id), the days Home shows them,
 * kept as if they had asked.
 */
export async function warmDays(seed: Seed, s: State, memberId: string | null, nowMs: number): Promise<void> {
  await T.prepare(seed, s);
  const c = ctxOf(seed, s, nowMs);
  if (memberId === null) return void (await warmPasses(seed, s, dayStart(dayOfMs(nowMs - 31 * DAY)), nowMs));
  const m = c.idx.byId.get(memberId);
  if (!m) return;
  await warmDayRows(c, m, latestDays(nowMs));
  dayRows(c, m, latestDays(nowMs));
}
/* ---------- the read model of these days (lib/views) ---------- */
/** The two lists of days the app reads: "range" (Crystal Ball's page, and every reader of its companies) and "latest" (Home, Today). */
export type CrystalVariant = "range" | "latest";
const latestDays = (nowMs: number) => Array.from({ length: RADAR_VIEW_DAYS }, (_, i) => dayOfMs(nowMs - i * DAY));
export const crystalWanted = (v: CrystalVariant, nowMs: number) => (v === "range" ? keptDays(nowMs) : latestDays(nowMs));
/** Which one this ask is, or null (a day an old email links to): that one is worked out here. */
function variantOf(wanted: string[], opts: { standing?: boolean }, nowMs: number): CrystalVariant | null {
  const v: CrystalVariant = opts.standing ? "range" : "latest";
  return wanted.join() === crystalWanted(v, nowMs).join() ? v : null;
}
/** The builder's (in the worker): the whole-table passes these days read, in steps, shared by every member at this moment. */
export async function warmCrystalModel(seed: Seed, s: State, nowMs: number): Promise<void> {
  await T.prepare(seed, s);
  await freshPasses(seed, s, nowMs);
}
/** One member's days, worked out as the app does, with what "Why not" reads of the whole pass cut to what it can show. */
export function crystalModel(seed: Seed, s: State, m: Member, v: CrystalVariant, nowMs: number): DayRows & { icpOut: IcpOut[] } {
  const d = dayRowsOf(ctxOf(seed, s, nowMs), m, crystalWanted(v, nowMs), { standing: v === "range" });
  return { ...d, icpOut: v === "range" ? runSync(icpOutOf(d.p, d.raw, nowMs)) : [] };
}
/** What the days read of the member alone, as it is on this state (nothing worked out over the whole table). */
export function crystalInputs(seed: Seed, s: State, m: Member): { p: RadarProfile; days: Record<string, RadarSentRow[]> } {
  return { p: { ...profileOf(seed, s, m.id, functionFor(s, m), { suggest: false }), any: true }, days: s.radar?.members?.[m.id]?.days ?? {} };
}

/** Worked out anew, never from the memo: for the checks (scripts/test-crystal-carry.mts). */
export function dayRowsFresh(seed: Seed, s: State, m: Member, nowMs: number): DayRows {
  return dayRowsOf(ctxOf(seed, s, nowMs), m, keptDays(nowMs), { standing: true });
}
/** Through the memo, as the app reads it: for the checks. */
export function dayRowsKept(seed: Seed, s: State, m: Member, nowMs: number): DayRows {
  return dayRows(ctxOf(seed, s, nowMs), m, keptDays(nowMs), { standing: true });
}
/** Each seat by its public id, once per graph (a graph never changes): every member's Crystal Ball read it. */
const seatsByPubKept = new WeakMap<object, Map<string, ReturnType<typeof T.graph>["engagements"] extends Map<string, infer E> ? E : never>>();
type SeatsByPub = NonNullable<ReturnType<typeof seatsByPubKept.get>>;
const seatsByPubGoing = new WeakMap<object, Steps<SeatsByPub>>();
function* seatsByPub(g: ReturnType<typeof T.graph>): Steps<SeatsByPub> {
  return yield* together(seatsByPubGoing, g, () => seatsByPubKept.get(g), function* () {
    const m: SeatsByPub = new Map();
    let n = 0;
    for (const e of g.engagements.values()) {
      m.set(T.pubId(e.id), e);
      if ((++n & STEP_EVERY) === 0) yield;
    }
    seatsByPubKept.set(g, m);
    return m;
  });
}
/**
 * Read aside, the shared signals still hold the member's own people moves as their Google contacts tell them: only the ones
 * their other sources tell stay, in those sources' words.
 */
function ownMoves(seed: Seed, s: State, memberId: string, raw: RawSignal[], nowMs: number): RawSignal[] {
  if (!isAside(s)) return raw;
  const told = new Map(memberMoveFindings(seed, s, memberId, asOfOf(nowMs), new Set(), hourEnd(nowMs)).map((f) => [f.key, f] as const));
  return raw.flatMap((x) => {
    if (x.kind !== "people-move" || x.onlyFor !== memberId) return [x];
    const f = told.get(x.key);
    return f ? [{ ...x, title: f.title, w: f.w, atMs: f.atMs, at: new Date(f.atMs).toISOString(), happened: f.happened }] : [];
  });
}
const dayRowsOf = (c: Ctx, m: Member, wanted: string[], opts: { standing?: boolean } = {}): DayRows => runSync(dayRowsSteps(c, m, wanted, opts));
function* dayRowsSteps(c: Ctx, m: Member, wanted: string[], opts: { standing?: boolean } = {}): Steps<DayRows> {
  dayRowsBuilds++;
  const { seed, s, nowMs } = c;
  // [ux ws3] No Ideal Fractional Profile yet: the page reads it as any company (the morning run still needs one).
  const p: RadarProfile = { ...profileOf(seed, s, m.id, functionFor(s, m)), any: true };
  const ready = !!p.fn;
  const byDay = new Map<string, RadarSentRow[]>();
  if (!ready || !wanted.length) return { p, ready, byDay, raw: [] };
  // A line kept from before never brings back a name only the member's Google account knows (lib/people/fromState.ts).
  const clean = moveLineCleaner(seed, s, m.id, nowMs);
  const kept = Object.fromEntries(
    Object.entries(s.radar?.members?.[m.id]?.days ?? {}).map(([d, rows]) => [d, rows.some((x) => x.kind === "people-move") ? rows.map((x) => (x.kind === "people-move" ? { ...x, l: clean(x.l) } : x)) : rows]),
  );
  const keptKeys = new Set(Object.values(kept).flatMap((rows) => rows.map((x) => x.k)));
  // Days nothing went out: the signals that happened that day (and never went out another day).
  const fromMs = Math.min(...wanted.map(dayStart));
  const raw = ownMoves(seed, s, m.id, detectSignals(seed, s, fromMs, nowMs), nowMs);
  yield;
  // [google network] the page ranks by who the member knows too (networkWarmth: nothing with RN_GOOGLE off).
  const scored = yield* signalsSteps(raw, p, { counts: observedTransitions(seed, s), nowMs, warmth: networkWarmth(s, m.id, nowMs) });
  const live = scored.filter((x) => !keptKeys.has(x.key));
  // Read now, never kept with a delivery (RN_NEED). No opening by itself: a seat that is taken (a leader in place, a full-time hire
  // took it, a fractional still in it), a "first hire" at a company too big for it, or a Low guess from what happened in another function. And a change that makes work beside
  // whoever holds the seat (match.ts workBeside).
  const noOpening = (y: Scored) =>
    !!y.held || !!y.doubt || y.kind === "tenure" || y.endReason === "Converted to full-time" || y.endReason === "Replaced by full-time hire" || (y.band === "Low" && y.fn !== p.fn && !(y.kind === "sales-build" && p.fn === "Sales"));
  const marksOf = (y: Scored): Pick<RadarSentRow, "sd" | "bs"> =>
    p.work ? { ...(noOpening(y) ? { sd: 1 as const } : {}), ...(y.beside ? { bs: 1 as const } : {}) } : {};
  const rowNow = (y: Scored): RadarSentRow => ({ ...sentRow(y), ...marksOf(y) });
  // A kept row reads as its signal scores for the member now, where the signal is still in view (its band and why-now as the
  // page shows them; its line, and what the email said, stay): for a member who tuned their ball (lib/radar/tune.ts), and for
  // everyone once a full-time leader of their function is known there since it went out (match.ts `held`), so the ranking
  // never says High while the panel says a full-time leader is in place.
  const tuned = isTuned(p.tune);
  const now = new Map(scored.map((x) => [x.key, x]));
  const retuned = (x: RadarSentRow): RadarSentRow => {
    const y = now.get(x.k);
    // A line kept from before loses its predicted window ("in 3–9 months"): never shown (predict.ts noWindow).
    const mark = y ? marksOf(y) : {};
    return y && (tuned || y.held || y.doubt || y.beside) ? { ...x, b: y.band, w: y.whyNow, h: y.horizon, s: Math.round(y.score * 1000) / 1000, ...mark } : { ...x, ...(x.w ? { w: noWindow(x.w) } : {}), ...mark };
  };
  // Each row dated by its event as the table has it now (signals.ts signalDates): a row kept with a delivery says what it
  // said when it went out, but its date is the event's, so one sent this week about an old hire is not "new this week".
  const dateOf = signalDates(seed, s, nowMs);
  const redated = (x: RadarSentRow): RadarSentRow => {
    const d = dateOf(x.k);
    if (!d) return x;
    const { a: _a, o: _o, ...rest } = x; // eslint-disable-line @typescript-eslint/no-unused-vars
    return { ...rest, ...d };
  };
  // A kept row is judged again against the member's profile as it is NOW (owner, 2026-12-01: "every ideal client profile
  // should have different signals"): a delivery was picked for the function and ideal client of its day, so once the
  // member changes either, a row whose signal no longer matches them leaves the page (and Act now, which reads these
  // companies). A signal Merlin can still read (or the event a standing state stands for) is judged as the morning would
  // judge it (match.ts matchWhy: the function and the ideal client); one it can't read any more (an older or a funding
  // event) is judged by its company's free facts against the ideal client. A day that lost rows this way lists the
  // signals that happened that day for the new profile too, so a change shows at once, not after the next delivery.
  // What is still true today (signals.ts standingSignals): open roles still open, a window still open, a gap still there.
  // A kept row is judged by these too, and the page lists open roles (and, for a ball with nothing else in it, the rest).
  const standing = standingSignals(seed, s, nowMs);
  // Only a historical delivery predating a profile change needs this index.
  let rawBy: Map<string, RawSignal> | undefined;
  const facts = new Map<string, ReturnType<typeof companyFacts>>();
  const factsOf = (co: string) => (facts.has(co) ? facts.get(co)! : (facts.set(co, companyFacts(c.g, s, co)), facts.get(co)!));
  // A kept row whose signal Merlin can't read any more: its function, from the seat its key names, still has to be the
  // member's (an open role, an ended seat, a tenure mark), or another one (a hire in another function), as matchWhy reads it.
  const seatOfPub = yield* seatsByPub(c.g);
  const fnFits = (x: RadarSentRow): boolean => {
    const [kind, pub] = x.k.replace(/^still:/, "").split(":");
    const e = seatOfPub.get(pub ?? "");
    const fn = e ? T.fnOf(e, s) : null;
    if (!fn || !p.fn) return true;
    if (kind === "role" || kind === "end" || kind === "tenure") return fn === p.fn;
    if (kind === "hire") return fn !== p.fn;
    return true;
  };
  const stillYours = (x: RadarSentRow): boolean => {
    rawBy ??= new Map([...standing, ...raw].map((x) => [x.key, x]));
    const sig = rawBy.get(x.k) ?? rawBy.get(x.k.replace(/^still:/, "")) ?? rawBy.get(`still:${x.k}`);
    if (sig) return !!matchWhy(sig, p);
    if (!fnFits(x)) return false;
    if (icpIsEmpty(p.icp)) return true;
    const co = factsOf(x.c);
    return !co || inIcp(p.icp, co);
  };
  // A seat in the member's function there was filled recently (signals.ts FILLED_MONTHS): no opening for them, whenever
  // the row was kept. Its tenure mark, and an open role still to fill, stay.
  const fills = recentFills(seed, s, nowMs);
  // One that makes work beside whoever took it (`bs`) stays too.
  const seatFilled = (x: RadarSentRow) => x.kind !== "tenure" && x.kind !== "role" && !x.bs && !!p.fn && (fills.get(x.c) ?? []).some((f) => f.fn === p.fn);
  // Only a day kept before the member last changed their profile (Profile.icpAt) is judged again: what went out under
  // the profile they have now stands as it went out.
  const changed = s.profiles[m.id]?.icpAt?.slice(0, 10) ?? null;
  const judged = new Map<string, { rows: RadarSentRow[]; dropped: boolean }>();
  for (const [d, rows] of Object.entries(kept)) {
    const mine = changed && d <= changed ? rows.filter(stillYours) : rows;
    judged.set(d, { rows: mine, dropped: mine.length < rows.length });
  }
  const keptMine = new Set([...judged.values()].flatMap((x) => x.rows.map((y) => y.k)));
  const liveAll = scored.filter((x) => !keptMine.has(x.key));
  // Today, on the page (opts.standing): every open role in the member's function at a company that fits them, the strongest
  // signal there is, however long ago the scan first saw it (so a member who joins after the posting sees it on day one);
  // and while the ball lists nothing else (a member who just finished onboarding, after the day's run), the states still
  // true today. Nothing here is sent: the page reads them as they are now, so a new function or ideal client changes them at once.
  const today = dayOfMs(nowMs);
  const extra: RadarSentRow[] = [];
  if (opts.standing && wanted.includes(today)) {
    // Ranking is pointwise with a stable sort. Only an otherwise empty
    // day needs non-role standing signals, including the full fallback.
    const context = { counts: observedTransitions(seed, s), nowMs, warmth: networkWarmth(s, m.id, nowMs) };
    const sc = yield* signalsSteps(standing.filter(x => x.kind === "role"), p, context);
    // Listed already means listed on a day the page's ranges show (the last 30): a role Merlin first saw on the 31st kept
    // day (kept for an email's link) would otherwise be in no range and never standing either, so Crystal Ball read 0 on day
    // one while onboarding counted it (lib/idealClient.ts dayOneCounts, the same rule).
    const onPage = new Set([...wanted].sort().reverse().slice(0, Math.max(...RADAR_RANGES.map((r) => r.days))));
    const keptOnPage = [...judged].filter(([d]) => onPage.has(d)).flatMap(([, j]) => j.rows.map((y) => y.k));
    const liveOnPage = liveAll.filter((x) => onPage.has(x.at.slice(0, 10)));
    const listedKeys = new Set([...keptOnPage, ...liveOnPage.map((x) => x.key)]);
    const fresh = (x: Scored) => !listedKeys.has(x.key) && !(x.sameAs ?? []).some((k) => listedKeys.has(k)) && !(x.of && listedKeys.has(x.of));
    const roles = sc.filter((x) => x.kind === "role" && fresh(x));
    extra.push(...roles.map(rowNow));
    const anyElse = keptOnPage.length > 0 || liveOnPage.length > 0 || roles.length > 0;
    if (!anyElse) extra.push(...firstCompanies((yield* signalsSteps(standing, p, context)).filter(fresh).map(rowNow), RADAR_ROLLUP_MAX.weekly));
  }
  for (const d of wanted) {
    yield;
    const j = judged.get(d);
    const dayLive = () => liveAll.filter((x) => x.at.slice(0, 10) === d).map(rowNow);
    const base = j?.dropped ? [...j.rows.map(retuned), ...dayLive()] : j?.rows.length ? j.rows.map(retuned) : live.filter((x) => x.at.slice(0, 10) === d).map(rowNow);
    // The member's own companies (a client now or before, a former employer, a won deal) are never a prospect, kept or not.
    const listed = (d === today ? [...base, ...extra] : base).filter((x) => !seatFilled(x) && !p.clients?.has(x.c));
    const rows = listed.map(redated);
    // A company merged away or taken out since is no row.
    const onFile = rows.filter((x) => c.g.companies.has(x.c));
    // [ux ws3] Any company (no profile yet): the day's most likely companies, not every one (the rows come most likely first).
    byDay.set(d, icpIsEmpty(p.icp) ? firstCompanies(onFile, ANY_COMPANY_MAX) : onFile);
  }
  return { p, ready, byDay, raw };
}

/**
 * The companies in the member's Crystal Ball (internal ids): every company each day of their view
 * lists, any day it still opens (today back to RADAR_KEEP_VIEW_DAYS). What the server checks before
 * a company opens free from Crystal Ball (lib/table.ts, the unlock with from "crystal"): a client
 * can't claim one. Pure on the seed and state it is given, so an action reads it from its own draft.
 */
/**
 * A draft inside a change (an unlock from Crystal Ball, a move) that has changed only parts Crystal Ball never reads
 * (radarBlind: credits so far, say): the served state it was made from, whose days are kept (and were warmed before the
 * change). Read on the draft, every pass was worked out again at once, holding the thread.
 */
const crystalState = (s: State): State => (isCommittedState(s) || !radarBlind ? s : servedBaseBlind(s, radarBlind) ?? s);
/**
 * A synchronous read of a member's Crystal Ball on a served state whose passes are not ready (nothing kept, nothing safe
 * from before): the member's last answer (a real list, never an empty one standing for "not ready"), the state marked so
 * nothing is kept from it, and the passes warmed in steps in the background. Every reader warms first (warmCrystal), so
 * this is a later state's read; with no answer of the member's yet it is worked out. A read that decides something
 * (an unlock from Crystal Ball, a move: `decide`) warms first and works it out.
 */
const lastBall = new Room<{ ids: Set<string>; rows: Map<string, RadarSentRow> }>("a member's last Crystal Ball", 2000, 24);
let notReadyReads = 0;
/** For the checks: synchronous reads answered with the member's last Crystal Ball while its passes were warmed. */
export const notReadyStats = () => ({ reads: notReadyReads });
/** For the checks: forget every member's last answer (as after a start), so a reader that skipped its warm shows. */
export const forgetLastBalls = (): void => lastBall.clear();
function readyOrLast(seed: Seed, s: State, m: Member, nowMs: number): { ids: Set<string>; rows: Map<string, RadarSentRow> } | null {
  if (!isCommittedState(s) || passesReady(seed, s, nowMs)) return null;
  // Read aside (their network left out): their last answer had it in.
  if (isAside(s)) return null;
  const memo = dayRowsMemo.get(s);
  const hit = memo?.seed === seed ? memo.by.get(daysKey(s, m, true, keptDays(nowMs))) : undefined;
  if (hit && hit.b === crystalBucket(m.id, nowMs) && hit.token === passToken(s)) return null;
  // Never "nothing" for "not ready yet": with no answer of the member's to give, it is worked out (a reader that skipped
  // its warm; said in the log as a cold pass, and refused by the checks under RN_STRICT_PASSES).
  const last = lastBall.get(m.id);
  if (!last) return null;
  notReadyReads++;
  taintState(s);
  void warmCrystal(seed, s, m, nowMs).then(() => untaintIfKept(seed, s, nowMs), () => undefined);
  return last;
}
/** The size of what is kept from a member's days, by the days themselves (dayRows keeps one map): measured once, not on every read of them. */
const ballBytes = new WeakMap<Map<string, RadarSentRow[]>, number>();
function keepBall(s: State, m: Member, byDay: Map<string, RadarSentRow[]>, ids: Set<string>, rows: Map<string, RadarSentRow>) {
  if (!isCommittedState(s) || isAside(s)) return;
  const ball = { ids, rows };
  let n = ballBytes.get(byDay);
  if (n === undefined) ballBytes.set(byDay, (n = roughBytes(ball)));
  lastBall.set(m.id, ball, n);
}
function rowsByCompany(byDay: Map<string, RadarSentRow[]>): Map<string, RadarSentRow> {
  const out = new Map<string, RadarSentRow>();
  for (const d of [...byDay.keys()].sort().reverse()) for (const x of byDay.get(d) ?? []) if (!out.has(x.c)) out.set(x.c, x);
  return out;
}
export function crystalCompanyIds(seed: Seed, s: State, m: Member, nowMs: number, opts: { decide?: boolean } = {}): Set<string> {
  s = crystalState(s);
  if (!opts.decide) {
    const last = readyOrLast(seed, s, m, nowMs);
    if (last) return last.ids;
  }
  const { byDay } = dayRows(ctxOf(seed, s, nowMs), m, keptDays(nowMs), { standing: true });
  const ids = new Set([...byDay.values()].flatMap((rows) => rows.map((x) => x.c)));
  keepBall(s, m, byDay, ids, rowsByCompany(byDay));
  return ids;
}

/** crystalCompanyIds without the signals `drop` names: a company that is there for them alone is left out. For an app that is not given them (lib/scan/clearedOnFile.ts). */
export function crystalIdsExcept(seed: Seed, s: State, m: Member, nowMs: number, drop: (x: RadarSentRow) => boolean): Set<string> {
  const { byDay } = dayRows(ctxOf(seed, crystalState(s), nowMs), m, keptDays(nowMs), { standing: true });
  return new Set([...byDay.values()].flatMap((rows) => rows.flatMap((x) => (drop(x) ? [] : [x.c]))));
}

/**
 * Crystal Ball's companies for a decision inside a write (T.mutate: an unlock from Crystal Ball, a move), which must never
 * work a pass out. The route warms and reads them first (`warmed`, from the state it started on); inside the write they
 * are read from the write's own state when that state's passes are in, else the ones warmed (the state moved between the
 * two), else the member's last answer. Only with neither, worked out (a route that skipped its warm; said as a cold pass).
 */
export function crystalIdsInWrite(seed: Seed, s: State, m: Member, nowMs: number, warmed: Set<string> | null): Set<string> {
  const b = crystalState(s);
  if (isCommittedState(b) && passesReady(seed, b, nowMs)) return crystalCompanyIds(seed, b, m, nowMs, { decide: true });
  return warmed ?? lastBall.get(m.id)?.ids ?? crystalCompanyIds(seed, s, m, nowMs, { decide: true });
}

/**
 * The member's Crystal Ball rows by company (internal id): the latest day's row for each, with its
 * band and line, for the specific ask for an introduction (lib/paths/index.ts). The same companies
 * as crystalCompanyIds.
 */
export function crystalRowsOf(seed: Seed, s: State, m: Member, nowMs: number): Map<string, RadarSentRow> {
  s = crystalState(s);
  const last = readyOrLast(seed, s, m, nowMs);
  if (last) return last.rows;
  const { byDay } = dayRows(ctxOf(seed, s, nowMs), m, keptDays(nowMs), { standing: true });
  const out = rowsByCompany(byDay);
  keepBall(s, m, byDay, new Set([...byDay.values()].flatMap((rows) => rows.map((x) => x.c))), out);
  return out;
}

/** The member's days that crystalRowsOf reads, worked out in steps and kept, for a pass in steps that is about to call it. */
export function* crystalRowsAhead(seed: Seed, s: State, m: Member, nowMs: number): Steps<void> {
  s = crystalState(s);
  if (!isCommittedState(s) || !passesReady(seed, s, nowMs)) return;
  const c = ctxOf(seed, s, nowMs);
  const wanted = keptDays(nowMs);
  const k = daysKey(s, m, true, wanted);
  const b = crystalBucket(m.id, nowMs);
  const token = passToken(s);
  const hit = dayRowsMemoOf(c).by.get(k);
  if (hit && hit.b === b && hit.token === token) return;
  const rows = yield* dayRowsSteps(c, m, wanted, { standing: true });
  if (passToken(s) === token) keepDays(c, m, wanted, { standing: true }, k, { b, token, rows });
}

/** The same, as the public ids the member's table and the connector use. Empty when the token is nobody's. */
export async function crystalPublicIds(token: string | null, nowMs = Date.now()): Promise<Set<string>> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) return new Set();
  await warmCrystal(seed, s, m, nowMs).catch(() => undefined);
  return new Set([...crystalCompanyIds(seed, s, m, nowMs)].map((id) => T.pubId(id)));
}

/**
 * Whether Merlin still reads a sign of this kind for the member at a company (public id), on this state: a row kept with a delivery
 * says what it said that day, though the posting it stood for has closed since (lib/needSigns.ts). The shared pass, worked out once.
 */
export async function readsNow(seed: Seed, s: State, m: Member, nowMs: number): Promise<(id: string, kind: RadarKind) => boolean> {
  const fn = functionFor(s, m);
  const now = new Set<string>();
  if (fn) for (const x of await detectSignalsSliced(seed, s, nowMs - 90 * DAY, nowMs)) if (x.w ? x.w.per[fn] : !x.fn || x.fn === fn) now.add(`${T.pubId(x.companyId)} ${x.kind}`);
  return (id, kind) => now.has(`${id} ${kind}`);
}

/** Most likely first; a row kept before Crystal Ball scored (no band) after Low. */
const BAND_ORDER: Record<string, number> = { High: 0, Medium: 1, Low: 2 };
const bandOrder = (b?: string) => BAND_ORDER[b ?? ""] ?? 3;

/**
 * A range's rows: each company once, with its signals of the most recent day it appeared on
 * (`days` today first), and that day. In the order the page reads: most likely first, then newest,
 * then the day's own order (its most likely first).
 */
function rangeRows(byDay: Map<string, RadarSentRow[]>, days: string[]): { rows: RadarSentRow[]; dayOf: Map<string, string> } {
  const dayOf = new Map<string, string>();
  const rows: RadarSentRow[] = [];
  for (const d of days)
    for (const x of byDay.get(d) ?? []) {
      const at = dayOf.get(x.c);
      if (at === undefined) dayOf.set(x.c, d);
      else if (at !== d) continue;
      rows.push(x);
    }
  return { rows, dayOf };
}

/**
 * GET /api/table?radar=1[&day=YYYY-MM-DD]: one UTC day's companies for the member, the list the
 * email's and Slack's links open. A day something went out lists exactly what went out (kept with
 * the delivery); any other day of the last RADAR_VIEW_DAYS lists the signals that happened that
 * day and were never sent. Only the member's own signals, and only companies still in the table.
 * No day asked: the latest day with something in it. A day older than what is kept (or not a
 * day): the latest, with `expired`. Null when signed out. Home, Today's moves and the connect
 * moment read it this way.
 *
 * `rangeAsked` (&range=, the page): Crystal Ball as ranges. Every kept day is read (the same days
 * crystalCompanyIds reads, so whatever a range lists opens from it), and the view lists the range
 * asked for (RADAR_RANGES), or by default the last 30 days (RADAR_DEFAULT_RANGE, owner audit 2026-12-03),
 * each by the signals that happened in it (types.ts sigInRange). A kept day asked for (an email's or Slack's link) lists that day alone, as before, with
 * `range` null; one that isn't kept opens the default range with `expired`.
 */
export async function radarView(token: string | null, dayAsked?: string | null, nowIso?: string, rangeAsked?: string | null): Promise<RadarView | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) return null;
  const nowMs = Date.parse(nowIso ?? "") || Date.now();
  if (!isCommittedState(s)) return radarViewOf(seed, s, m, nowMs, dayAsked, rangeAsked);
  // The graph and the indexes the page reads, worked out in steps when this state's are not kept yet.
  await T.prepare(seed, s);
  // One page asks for the same list two or three times (Home: today's moves, then its count): worked out once for the
  // state it was read from, for VIEW_AGAIN_MS. A plan, an unlock, a removal is a new state, so it is never read again.
  let per = viewsKept.get(s);
  if (!per) viewsKept.set(s, (per = new Map()));
  const k = JSON.stringify([m.id, needEnv(), look5Env(), dayAsked ?? null, rangeAsked ?? null, Math.floor(nowMs / VIEW_AGAIN_MS)]);
  let p = per.get(k);
  if (!p) {
    if (per.size > 50) per.clear();
    per.set(k, (p = radarViewOf(seed, s, m, nowMs, dayAsked, rangeAsked)));
    p.catch(() => per.delete(k));
  }
  const v = await p;
  return { ...v, rows: [...v.rows] };
}
/** Each open role's public id and the day its board last listed it: once for the tracks (they never change), not once a page. */
const rolesCheckedKept = new WeakMap<object, Map<string, string>>();
function rolesChecked(tracks: Ctx["tracks"]): Map<string, string> {
  let roleChecked = rolesCheckedKept.get(tracks);
  if (!roleChecked) {
    rolesCheckedKept.set(tracks, (roleChecked = new Map()));
    for (const t of tracks.values()) if (!t.closedAt) roleChecked.set(T.pubId(t.engagementId), t.lastSeen.slice(0, 10));
  }
  return roleChecked;
}
const VIEW_AGAIN_MS = 5_000;
let viewsKept = new WeakMap<State, Map<string, Promise<RadarView>>>();
async function radarViewOf(seed: Seed, s: State, m: Member, nowMs: number, dayAsked?: string | null, rangeAsked?: string | null): Promise<RadarView> {
  const today = dayOfMs(nowMs);
  // The days Merlin keeps are UTC's. How old a signal is, and what "today" is, are the member's own calendar's
  // (lib/localDay.ts), as on Home and a company's page. In their evening UTC can be a day ahead: that day is still today.
  const here = localDay(nowMs, zoneOf(s, m.id));
  const ahead = here < today;
  const own = (day: string) => (ahead && day.slice(0, 10) === today ? here : day);
  const c = ctxOf(seed, s, nowMs);
  const ranged = rangeAsked != null;
  const list = Array.from({ length: RADAR_VIEW_DAYS }, (_, i) => dayOfMs(nowMs - i * DAY));
  const asked = typeof dayAsked === "string" && SIG_DAY_RE.test(dayAsked) && Number.isFinite(dayStart(dayAsked)) ? dayAsked : null;
  // A day asked for that is kept (an older email's link) is listed too.
  const inKeep = !!asked && keptDay(asked, nowMs);
  const kept = keptDays(nowMs);
  // The page's ranges read today's open roles too (and, on a member's first day, what is still true today); a day asked
  // for by its link (an email's, Slack's) lists what it listed, and the latest day Home reads is the deliveries' and events'.
  const wanted = ranged ? kept : inKeep && !list.includes(asked!) ? [...list, asked!] : list;
  await warmDayRows(c, m, wanted, { standing: ranged });
  const { p, ready, byDay, raw, icpOut } = dayRows(c, m, wanted, { standing: ranged });
  // How recent a signal must be (types.ts sigInRange, bandByAge; owner audit 2026-12-03): every row reads the strength its
  // age allows, and the page's ranges and the latest day Home reads list only signals that happened in the last 30 days (or
  // are true today: an open role, a gap). A raise under FUNDING_SIGNAL_MIN_USD kept before that rule is no signal either.
  // A day asked for by its link (an email's, Slack's) still lists what it listed, at the strength its age allows.
  // When Merlin first saw a signal with no day of its own (RadarState.seen, the daily run's): it ages from then. Not known
  // (kept before Merlin kept first days): old, never fresh forever (owner, 2026-12-11: the same company on top for two weeks).
  const seenAll = s.radar?.seen ?? {};
  const seenOf = (k: string): string | undefined => seenAll[seenKey(k)] || undefined;
  const aged = (x: RadarSentRow): RadarSentRow => {
    const b = bandByAge(x.b, x, here, x.a ? null : seenOf(x.k));
    return b === x.b ? x : { ...x, ...(b ? { b } : {}) };
  };
  // When an ongoing state (a leadership gap) was last seen true: its team page's last read.
  const teamRead = new Map<string, string | null>();
  const checkedOn = (co: string) => {
    let at = teamRead.get(co);
    if (at === undefined) teamRead.set(co, (at = teamReadAt(s.leaders?.[co] ?? null, nowMs)?.slice(0, 10) ?? null));
    return at;
  };
  /** `listed`: the day the row was listed, which is when a state with no team page read was last seen true. */
  const recent = (x: RadarSentRow, days: number, listed: string) => sigInRange(x, here, days, x.o ? checkedOn(x.c) ?? listed : null) && (x.kind !== "funding" || raiseSignals(x.l));
  const widest = Math.max(...RADAR_RANGES.map((r) => r.days));
  const byDayIn = (days: number) => new Map([...byDay].map(([d, rows]) => [d, rows.filter((x) => recent(x, days, d)).map(aged)] as const));
  const current = byDayIn(widest);
  const count = (d: string) => new Set((current.get(d) ?? []).map((x) => x.c)).size;
  const latest = list.find((d) => count(d) > 0) ?? today;
  // Each company at the newest of those days that lists it: "3 new companies" over several days never counts one twice.
  const newestAt = new Map<string, string>();
  for (const d of list) for (const x of current.get(d) ?? []) if (!newestAt.has(x.c)) newestAt.set(x.c, d);
  const once = new Map<string, number>();
  for (const d of newestAt.values()) once.set(d, (once.get(d) ?? 0) + 1);
  const day = inKeep ? asked! : ranged ? today : latest;
  // The page's ranges: each company once, at its latest day in the range, by the signals that happened in it.
  const cut = (n: number) => rangeRows(n === widest ? current : byDayIn(n), kept.slice(0, ahead ? n + 1 : n));
  const ranges = ranged ? RADAR_RANGES.map((r) => ({ range: r.range, companies: cut(r.days).dayOf.size })) : [];
  /** The oldest day a range could list from: the page says so when the last 30 days hold only a few days of picks. */
  const since = ranged ? [...kept].reverse().find((d) => (current.get(d) ?? []).length > 0) ?? null : null;
  const range: RadarRange | null = !ranged || inKeep ? null : (radarRangeOf(rangeAsked) ?? RADAR_DEFAULT_RANGE);
  const shown = range ? cut(RADAR_RANGES.find((r) => r.range === range)!.days) : { rows: inKeep ? (byDay.get(day) ?? []).map(aged) : current.get(day) ?? [], dayOf: null };
  // Nothing in Crystal Ball is locked on the trial, Pro or Close (owner, 2026-12-01): every company is named here, the
  // table keeps it as the plan has it, and opening it is free (the trial's up to TRIAL_OPENS_DAILY a day). Once the trial
  // has opened today's companies, the rest are described again and the page says why (trialCap). Free names none.
  const names = crystalNames(s, m.id, nowMs);
  const proName = (co: string) => (names === "all" && T.identityHidden(c.g, c.s, c.idx, c.tracks, m, co, true) ? { name: c.g.companies.get(co)?.name ?? undefined } : {});
  // "Why not" (lib/radar/out.ts): a range, and the latest day Home and the rail read, leave out the companies the member
  // left out (a day's link from an email or Slack lists what it listed).
  // With RN_LOOK5, Not now on a card (the member's own move log) leaves the ball too: for good, and listed below to bring back;
  // Later only until it ends.
  const look5 = look5For(seed, s, m);
  const kept5 = s.radar?.members?.[m.id]?.out ?? {};
  const later5 = new Set<string>();
  const outs = !look5 ? kept5 : { ...kept5 };
  if (look5)
    for (const [co, until] of Object.entries(s.moves?.[m.id]?.snoozed ?? {})) {
      const left = Date.parse(until) - nowMs;
      if (left > 366 * DAY) outs[co] = { r: "notnow", at: new Date(Date.parse(until) - GONE_DAYS * DAY).toISOString(), gone: true };
      else if (left > 0) later5.add(co);
    }
  const outsOn = !!range || !asked;
  const newest = new Map<string, number>();
  if (outsOn) for (const [d, rs] of byDay) {
    const at = Date.parse(`${d}T12:00:00Z`) || 0;
    for (const x of rs) if ((newest.get(x.c) ?? -1) < at) newest.set(x.c, at);
  }
  const leftOut = (co: string) => outsOn && (later5.has(co) || isOut(outs[co], newest.get(co) ?? null));
  const score = new Map<string, number>();
  for (const x of shown.rows) score.set(x.c, Math.max(score.get(x.c) ?? 0, x.s ?? 0));
  // An open role reads the day its board last listed it, never today (audit b8:
  // "Open as of today" for a role last checked 30 days ago). With no board on file: the day its row was last listed.
  const roleChecked = rolesChecked(c.tracks);
  const chkOf = (x: RadarSentRow) => (x.kind === "role" ? roleChecked.get(/(?:^|:)role:([^:]+)$/.exec(x.k)?.[1] ?? "") : undefined);
  /** The day a company's rows were last listed: a role with no board on file was last seen open then. */
  const listedOn = (co: string) => shown.dayOf?.get(co) ?? null;
  // The member's closest ready proof at each company (lib/evidence/closest.ts): a range only, where Evidence Bank is open
  // (storyProofOf gives no case otherwise). Its reason line shows on the card, and it lifts the company inside its strength.
  const proofAt = range ? proofPickerIn(seed, s, m.id, nowMs) : null;
  const proofOf = (co: string) => ((p) => (p ? { proof: { line: proofFitLine(p), label: p.label } } : {}))(proofAt?.(co) ?? null);
  // The large card's second dated fact (RN_LOOK5): a row lists its newest day alone, and what came before it is kept apart, unranked.
  const before = new Map<string, RadarSigView[]>();
  if (look5 && range)
    for (const r of rowsOf([...current].flatMap(([d, xs]) => xs.filter((x) => !!x.a && !x.o && shown.dayOf?.has(x.c) && d < shown.dayOf.get(x.c)! && !shown.rows.some((y) => y.c === x.c && (y.k === x.k || y.l === x.l)))), T.pubId)) before.set(r.c, r.sigs.slice(0, 3));
  const rows = rowsOf(shown.rows.filter((x) => !leftOut(x.c)).map((x) => ((y) => ((k) => (k ? { ...y, chk: k } : y))(chkOf(x)))(x.a ? x : ((n) => (n ? { ...x, seen: n } : x))(seenOf(x.k)))), T.pubId).map(({ id, c: co, kinds, lines, notes, band, sigs, h, live, whole }) => ({
    id,
    // Arrived during the day (radarInstant): Today adds it as a new move on Pro and the trial.
    ...(live && !range ? { live } : {}),
    ...(shown.dayOf ? { day: shown.dayOf.get(co) } : {}),
    kinds,
    lines,
    ...(whole ? { whole } : {}),
    ...(notes.some(Boolean) ? { notes } : {}),
    ...(band ? { band } : {}),
    // Trial and Pro see each company named here, free (the table still keeps it locked and theirs to unlock).
    ...proName(co),
    ...(look5 && T.identityHidden(c.g, c.s, c.idx, c.tracks, m, co, true) && !proName(co).name ? { locked: true as const } : {}),
    ...(range ? proofOf(co) : {}),
    ...(before.has(co) ? { more: before.get(co)! } : {}),
    ...(range ? { sigs: sigs.map((g) => (g.ongoing ? { ...g, checked: checkedOn(co) ?? shown.dayOf?.get(co) ?? today } : g.kind === "role" && !g.checked && listedOn(co) ? { ...g, checked: listedOn(co)! } : g)).map((g) => (ahead ? { ...g, ...(g.at ? { at: own(g.at) } : {}), ...(g.checked ? { checked: own(g.checked) } : {}), ...(g.seen ? { seen: own(g.seen) } : {}) } : g)), ...(h ? { h } : {}) } : {}),
    co,
  }));
  // A range reads most likely first. Inside a strength, by age (types.ts rankAge): a signal new this week first (it happened,
  // or Merlin first saw it, in the last 7 days), then the youngest, and a signal of unknown age last. It was the day a row was
  // last listed, and a state re-listed every morning (an open role, a gap, a kept standing state) sat on top every day.
  // A member who tuned: their own weights after New, before age. Same age: the order the days list them in (newest first).
  const tuned = isTuned(p.tune);
  /** The modest lift for proof that fits: after strength and New this week, before the member's own weights and age. */
  const proofRank = (r: { proof?: { label: "Same" | "Close" } }) => (r.proof ? PROOF_RANK[r.proof.label] : 2);
  const rank = new Map(range ? rows.map((r) => [r.co, rankAge(r.sigs ?? [], r.band, here)] as const) : []);
  if (range)
    rows.sort((a, b) => {
      const x = rank.get(a.co)!;
      const y = rank.get(b.co)!;
      return bandOrder(a.band) - bandOrder(b.band) || x.fresh - y.fresh || proofRank(a) - proofRank(b) || (tuned ? (score.get(b.co) ?? 0) - (score.get(a.co) ?? 0) : 0) || x.age - y.age;
    });
  if (range) await handBack();
  const out = range ? outRows(c, m, p, byDay, outs, kept, proName, icpOut ?? (await timed("crystal.out:all", () => runSliced(icpOutOf(p, raw, nowMs), "out")))) : [];
  return {
    on: ((x) => x.email !== "off" || x.slack)(radarPrefs(s.profiles[m.id])),
    ready,
    ...(ready && icpIsEmpty(p.icp) ? { anyCompany: true } : {}),
    function: p.fn,
    before: p.before,
    beforeFromMember: p.beforeFromMember,
    day,
    today: here,
    ...(dayAsked != null && dayAsked !== "" && !inKeep ? { expired: true } : {}),
    days: list.map((d) => ({ day: d, companies: count(d), once: once.get(d) ?? 0 })),
    ...(ranged ? { range, ranges, since } : {}),
    rows: rows.map(({ co: _co, ...r }) => r), // eslint-disable-line @typescript-eslint/no-unused-vars
    email: emailEnabled() && EMAIL_RE.test(m.email),
    slack: hasDest(s, m.id),
    ...(range ? { out } : {}),
    ...(tuned ? { tune: p.tune } : {}),
    ...(names === "capped" ? { trialCap: true as const } : {}),
    // Free while billing is live: the list shows its top FREE_LIST_MAX, described (crystalList, lib/movesView.ts).
    ...(gated(planRecord(s, m.id), nowMs) ? { freeCap: true as const } : {}),
  };
}

/** "Why not" lists at most this many held back by Merlin, and this many outside the ideal client. */
const OUT_HELD_MAX = 10;
const OUT_ICP_MAX = 3;

/**
 * "Why not" (lib/radar/out.ts): the companies the member left out, with their reasons; then those
 * Merlin kept off the email (a High or Medium event in the ball's last RADAR_CARRY_DAYS days that no
 * morning sent: the day's limit, or a company shown in the last 30 days with nothing new); then the
 * strongest High events this week at companies outside the ideal client. A company is named only as
 * the ball names it (the member's table, or Trial and Pro).
 */
function outRows(
  c: Ctx,
  m: Member,
  p: RadarProfile,
  byDay: Map<string, RadarSentRow[]>,
  outs: Record<string, { r: string; at: string }>,
  kept: string[],
  proName: (co: string) => { name?: string },
  icpOut: IcpOut[],
): RadarOutRow[] {
  const { s, nowMs } = c;
  const look5 = look5For(c.seed, s, m);
  const known = (co: string): { name?: string; locked?: true } => (knownTo(c, m, co) ? {} : ((x) => (look5 && !x.name ? { locked: true } : x))(proName(co)));
  const rows: RadarOutRow[] = [];
  for (const [co, e] of Object.entries(outs)) {
    if (!c.g.companies.has(co)) continue;
    if (e.r === "anyway") rows.push({ id: T.pubId(co), by: "merlin", r: "anyway", at: e.at, ...known(co) });
    else rows.push({ id: T.pubId(co), by: "you", r: e.r as RadarOutRow["r"], at: e.at, ...known(co) });
  }
  rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const listed = new Set(Object.keys(outs));
  const mem = s.radar?.members?.[m.id];
  const sent = mem?.sent ?? {};
  const keptDaysMap = mem?.days ?? {};
  let held = 0;
  // Kept off the email: a delivery's day, its High and Medium rows that were not sent, at a company with nothing sent that day.
  for (const d of kept.slice(0, RADAR_CARRY_DAYS)) {
    if (!keptDaysMap[d]?.length) continue;
    const day = byDay.get(d) ?? [];
    const sentCo = new Set(day.filter((x) => sent[x.k]).map((x) => x.c));
    // A day that sent nothing (only standing states kept for the page, or no email at all) held nothing back.
    if (!sentCo.size) continue;
    for (const x of day) {
      if (held >= OUT_HELD_MAX) break;
      if (sent[x.k] || sentCo.has(x.c) || listed.has(x.c) || !x.b || x.b === "Low") continue;
      listed.add(x.c);
      held++;
      const shownAt = Date.parse(mem?.shown?.[x.c] ?? "");
      const quiet = Number.isFinite(shownAt) && isCalendar({ kind: x.kind }) && nowMs - shownAt < RADAR_COMPANY_QUIET_DAYS * DAY;
      // The morning's limit only when that morning sent its full day; else a company shown lately with nothing new, else simply kept off.
      rows.push({ id: T.pubId(x.c), by: "merlin", r: sentCo.size >= RADAR_DAY_MAX ? "limit" : quiet ? "quiet" : "held", at: `${d}T12:00:00.000Z`, band: x.b, line: x.l, ...known(x.c) } as RadarOutRow);
    }
  }
  // Outside the ideal client: the strongest this week, each with the part that doesn't match.
  let n = 0;
  for (const x of icpOut) {
    if (n >= OUT_ICP_MAX) break;
    if (listed.has(x.c) || !c.g.companies.has(x.c)) continue;
    n++;
    rows.push({ id: T.pubId(x.c), by: "merlin", r: "icp", at: x.at, band: x.band, line: x.line, ...known(x.c) } as RadarOutRow);
  }
  return rows;
}

/** A company outside the ideal client with a High event this week: its strongest one, and the parts that don't match. */
export interface IcpOut {
  c: string;
  at: string;
  band: RadarBand;
  line: string;
}
/** At most this many: more than "Why not" can ever pass over (OUT_MAX left out by the member, OUT_HELD_MAX held) before its OUT_ICP_MAX. */
const ICP_OUT_KEEP = OUT_MAX + OUT_HELD_MAX + 90;
/** Each once, strongest first. */
function* icpOutOf(p: RadarProfile, raw: RawSignal[], nowMs: number): Steps<IcpOut[]> {
  const out: IcpOut[] = [];
  if (icpIsEmpty(p.icp) || !p.fn) return out;
  const anyP: RadarProfile = { ...p, icp: null, any: true };
  const weekMs = nowMs - 7 * DAY;
  const seen = new Set<string>();
  for (const x of yield* signalsSteps(yield* pick(raw, (y) => y.atMs >= weekMs && !inIcp(p.icp, y.co)), anyP, { nowMs })) {
    if (seen.size >= ICP_OUT_KEEP) break;
    if (x.band !== "High" || seen.has(x.companyId)) continue;
    seen.add(x.companyId);
    out.push({ c: x.companyId, at: x.at, band: bandOf(x.score), line: icpMisses(p.icp!, x.co).join(", ") });
  }
  return out;
}

/* ---------- the morning run ---------- */

/**
 * The morning's moves for one member (lib/movesView.ts movesFor), worked out from the day this run keeps: its rows are
 * kept for the view first (nothing marked sent), so Today and the email read the one list. Internal company ids in the
 * moves' order, and on Free today's free move. Null when they can't be read (the email then goes as before).
 */
async function morningMoves(m: Member, rows: MemberSignal[], nowIso: string): Promise<{ ids: string[]; free: string | null; more: number } | null> {
  if (!rows.length) return null;
  try {
    await T.mutate((d) => keepForView(d, m.id, rows, nowIso));
    const s = await loadState();
    const mv = await (await import("../movesView")).movesFor(s.tokens?.[m.id] ?? m.token, { nowMs: Date.parse(nowIso) });
    if (!mv) return null;
    const byPub = new Map(rows.map((x) => [T.pubId(x.companyId), x.companyId] as const));
    const ids = mv.wire.list.map((w) => byPub.get(w.id)).filter((x): x is string => !!x);
    // Free gets one move (owner, Dec 16, 2026): the list holds it alone, and `more` says Pro would open more today.
    return { ids, free: mv.wire.free ? byPub.get(mv.wire.free) ?? null : null, more: mv.wire.more ?? 0 };
  } catch (e) {
    console.error("radar: today's moves not read for one member", e);
    return null;
  }
}

/**
 * Free's one Slack post of the day (RN_FREE_SLACK, lib/radar/one.ts): the best company the day sends that is still locked
 * to them, not Today's free move (that one opens in full in Merlin) and not one posted before.
 * True when Slack took it. It marks nothing else as sent, so the email goes on as it was.
 */
async function postOne(c: Ctx, m: Member, sigs: Scored[], rows: MemberSignal[], about: ReturnType<typeof describerOf>, nowIso: string): Promise<boolean> {
  const had = c.s.radar?.members?.[m.id]?.one ?? {};
  const fn = functionFor(c.s, m);
  const lead = fn ? await morningMoves(m, rows, nowIso) : null;
  // Its free move can't be read: no post, never one that hides a company Merlin shows them free.
  if (!lead) return false;
  const last = c.s.radar?.members?.[m.id]?.mailed;
  const mailed = new Set(last && Date.parse(nowIso) - Date.parse(last.at) < DAY / 2 ? last.c : []);
  const send = async (x: Scored, said: NonNullable<ReturnType<typeof about>>): Promise<boolean> => {
    const one: RadarOne = { ...oneWords(said, fn!), key: oneKey(m.id, x.companyId) };
    const day: RadarDay = { cards: [], total: 1, companies: 1, day: nowIso.slice(0, 10), url: radarPath(nowIso.slice(0, 10)), mode: "daily" };
    if ((await deliver(m.id, { kind: "radar", at: nowIso, day, one, took: { keys: [], cos: [], one: x.companyId } })) !== "sent") return false;
    // Each post also shows in the bell, in the post's own words.
    await T.mutate((d) => void pushInbox(d, m.id, [{ id: `one:${day.day}`, at: nowIso, kind: "radar", line: one.head, sub: FEATURE_NAME, href: `/?one=${encodeURIComponent(one.key)}`, alert: "radar" }]));
    return true;
  };
  let again: { x: Scored; said: NonNullable<ReturnType<typeof about>> } | null = null;
  for (const x of sigs) {
    if (had[x.companyId] || x.companyId === lead.free || knownTo(c, m, x.companyId)) continue;
    const said = about(x);
    if (!said) continue;
    // This morning's email described it already (lib/cadence goes at 7 AM where they live): another one, when there is one.
    if (mailed.has(T.pubId(x.companyId))) {
      again ??= { x, said };
      continue;
    }
    return await send(x, said);
  }
  return again ? await send(again.x, again.said) : false;
}

/** The companies (public ids) Free's Slack post described to this member on this UTC day: none while RN_FREE_SLACK is off. */
export async function postedToday(memberId: string, nowIso: string, s?: State): Promise<Set<string>> {
  const one = freeSlackOn() ? (s ?? (await loadState())).radar?.members?.[memberId]?.one : undefined;
  return new Set(Object.entries(one ?? {}).filter(([, at]) => at.slice(0, 10) === nowIso.slice(0, 10)).map(([id]) => T.pubId(id)));
}

/** Where a described post's button goes for the member signed in: that company, over the day it was posted. Null for anyone else. */
export async function oneOpened(token: string | null, key: unknown): Promise<string | null> {
  if (!freeSlackOn() || typeof key !== "string" || !/^[\w-]{22}$/.test(key)) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const had = s.radar?.members?.[me.id]?.one ?? {};
  const co = Object.keys(had).find((id) => oneKey(me.id, id) === key);
  if (!co) return null;
  await T.mutate((d) => void T.addSignal(d, me.id, "radar_clicked", "slack", new Date().toISOString()));
  // `one`: the page offers credits and Pro side by side, and says first when the news is old.
  return `${radarOpenPath(had[co].slice(0, 10), T.pubId(co))}&one=${Date.now() - Date.parse(had[co]) > ONE_OLD_DAYS * DAY ? "old" : "new"}`;
}

export interface RadarRun {
  /** False: not due (already ran today), or another run was going. */
  ran: boolean;
  signals: number;
  members: number;
  emails: number;
  slack: number;
}

let flight: Promise<RadarRun> | null = null;
let triedAt = 0;

/**
 * One daily run: claim the UTC day, find the signals since the last run, and send each member
 * theirs. `force` (Send radar now) runs even if today's run is done; a free member still gets at
 * most one radar a day. `now` and `funding` are for tests.
 */
export function runRadar(opts: { now?: string; force?: boolean; origin?: string; funding?: FundingSource } = {}): Promise<RadarRun> {
  flight ??= (async () => {
    const at = new Date(Date.parse(opts.now ?? "") || Date.now()).toISOString();
    const note = async (sum: { done: number; got?: number; stopped?: string }) => (await import("../worker/runs")).noteJobRun("radar", at, { failed: 0, ...sum });
    try {
      const out = await run({ ...opts, now: at });
      if (out.ran) await note({ done: out.members, got: out.members });
      return out;
    } catch (e) {
      await note({ done: 0, stopped: "error" });
      throw e;
    } finally {
      flight = null;
    }
  })();
  return flight;
}

async function run(opts: { now?: string; force?: boolean; origin?: string; funding?: FundingSource }): Promise<RadarRun> {
  const nowIso = new Date(Date.parse(opts.now ?? "") || Date.now()).toISOString();
  const nowMs = Date.parse(nowIso);
  const today = nowIso.slice(0, 10);
  const none: RadarRun = { ran: false, signals: 0, members: 0, emails: 0, slack: 0 };
  const prev = await T.mutate((d, seedD): { at: string | null; day: string | null } | null => {
    const r = radarOf(d);
    if (!opts.force && r.lastRunDay === today) return null;
    const at = r.lastRunAt;
    const day = r.lastRunDay;
    r.lastRunAt = nowIso;
    r.lastRunDay = today;
    r.stats.runs++;
    // Each company's employee band as it changed, once a day (a crossing of 25 or 50 people, read later).
    recordHeadcount(d, seedD, nowIso);
    return { at, day };
  }, { graph: true });
  if (!prev) return none;
  try {
    return await runDay(opts, prev, nowIso, nowMs, today);
  } catch (e) {
    // The day's passes couldn't be worked out (a start still warming up): nobody was written to, so the day is given back
    // and the next look runs it. A member's own failure never comes here (it is caught for that member).
    await T.mutate((d) => {
      const r = radarOf(d);
      if (r.lastRunAt !== nowIso) return;
      r.lastRunAt = prev.at;
      r.lastRunDay = prev.day;
      r.stats.runs = Math.max(0, r.stats.runs - 1);
    });
    throw e;
  }
}

async function runDay(opts: { now?: string; force?: boolean; origin?: string; funding?: FundingSource }, prev: { at: string | null }, nowIso: string, nowMs: number, today: string): Promise<RadarRun> {
  const none: RadarRun = { ran: false, signals: 0, members: 0, emails: 0, slack: 0 };
  const sinceMs = Math.max(Date.parse(prev.at ?? "") || nowMs - DAY, nowMs - RADAR_MAX_WINDOW_DAYS * DAY);
  const [seed, s0] = await Promise.all([loadSeed(), loadState()]);
  const base = (publicBase() || opts.origin || s0.integrations?.origin || "").replace(/\/+$/, "");
  if (!base) {
    console.error("radar not sent: set RN_PUBLIC_URL so it can link back");
    return { ...none, ran: true };
  }
  const src = opts.funding ?? fundingSource();
  const funding = await src.events({ sinceMs, nowMs, companies: fundingCompanies(seed, s0) }).catch((e) => (console.error("funding source failed", e), []));
  // A company that raised a round is VC-backed, unless a member said otherwise (the only ownership Merlin infers).
  // Not from an SEC filing: a Form D is any private raise (angels, debt, friends and family), not proof of VC.
  const rounds = funding.filter((f) => f.source !== "SEC filing");
  if (rounds.length) await T.mutate((d) => void inferVcBacked(d, rounds, nowIso));
  // The events since the last run, and the ones before it (up to RADAR_CARRY_DAYS) that the day's cap held back:
  // what was sent is left out per member below, so an event goes at most once.
  // The whole-table passes in steps (lib/radar/steps.ts), giving the thread back as they go; the same answers, kept the same way.
  await T.prepare(seed, s0);
  await pastStandIn(seed, s0, nowMs);
  const all = await detectSignalsSliced(seed, s0, Math.min(sinceMs, nowMs - RADAR_CARRY_DAYS * DAY), nowMs, funding, { own: true });
  await standingSignalsSliced(seed, s0, nowMs);
  await observedTransitionsSliced(seed, s0);
  const fresh = all.filter((x) => x.atMs > sinceMs).length;
  // What is still true today (a window open, a gap still there): only for a member's day with few fresh events.
  const standing = standingSignals(seed, s0, nowMs);
  // The day Merlin first saw each one, so a signal with no day of its own still ages on the page (owner, 2026-12-11).
  await T.mutate((d) => void recordSeen(d, [...all, ...standing], nowMs));
  const out: RadarRun = { ran: true, signals: fresh, members: 0, emails: 0, slack: 0 };
  // Follow-ups due in someone's pipeline are a reason for their email even on a day with no signal.
  // Due on each member's own day, as followUpsOf reads them.
  const ownDay = (id: string, atMs = nowMs) => localDay(atMs, zoneOf(s0, id));
  const anyFollowUp = Object.entries(s0.pipeline ?? {}).some(([id, log]) => ((day) => log?.entries?.some((e) => !!e.due && e.due <= day))(ownDay(id)));
  if (!all.length && !standing.length && !anyFollowUp) {
    console.log("radar: 0 signals since the last run and nothing standing, nothing to send");
    return out;
  }
  let fromEvents = 0;
  /** Free's described post (RN_FREE_SLACK): what may be said of a company, worked out once a run, when first asked. */
  let about: ReturnType<typeof describerOf> | null = null;
  let fromStanding = 0;
  const c = ctxOf(seed, s0, nowMs);
  const counts = observedTransitions(seed, s0);
  const mailOn = emailEnabled();
  const apart = cadenceOn();
  for (const m of c.idx.all) {
    try {
      if (!signedIn(c, m.id)) continue;
      // Notifications: how often the email comes (daily, twice a week, weekly or off), and Crystal Ball in Slack on or off, apart.
      const prefs = radarPrefs(s0.profiles[m.id], apart);
      const mem = s0.radar?.members?.[m.id];
      const emailOn = mailOn && EMAIL_RE.test(m.email) && prefs.email !== "off";
      const every = prefs.email === "off" ? "daily" : prefs.email;
      // A twice-a-week or weekly email waits for its day; what moved meanwhile stays unsent, so the next one rolls it up.
      // RN_EMAIL_CADENCE: the email goes apart, in the member's own time zone (lib/cadence/run.ts), from Home's own picks. This run
      // still keeps the day for their page as the daily email did, and Slack posts as before.
      const email = !apart && emailOn && radarEmailDue(every, mem?.lastMailAt, nowMs);
      const slack = hasDest(s0, m.id) && prefs.slack;
      const page = apart && emailOn && !slack;
      // Free's one described post a day (RN_FREE_SLACK): apart from the email, whatever that is set to.
      const one = freeSlackOn() && gated(planRecord(s0, m.id), nowMs) && hasSlack(s0, m.id) && prefs.slack && !Object.values(mem?.one ?? {}).some((at) => at.slice(0, 10) === today);
      const rest = email || slack || page;
      if (!rest && !one) continue;
      // Follow-ups due in Your pipeline: the email's alone (never Slack). Those that came due since the last email
      // went out are a reason to send one even with no new company; one already listed doesn't send another.
      const ups = email ? emailFollowUps(c, m) : [];
      // The day it was for them then, not that moment's day where they are now. An email from before it was kept: the latter.
      const lastMailDay = mem?.lastMailAt ? mem.lastMailDay ?? ownDay(m.id, Date.parse(mem.lastMailAt)) : "";
      const upsNew = ups.some((f) => f.due > lastMailDay);
      const p = readyProfile(c, m);
      if (!p && !upsNew) continue;
      const pro = isPro(s0, m.id, nowMs);
      // A free member gets one radar a UTC day, even when an admin sends one again.
      const last = mem?.lastAt;
      if (!pro && last && last.slice(0, 10) === today && Date.parse(last) < nowMs) continue;
      const sent = sentKeys(s0, m.id);
      // A member Crystal Ball never wrote to yet (they just joined): the open roles in their function are news to them, so
      // their first one goes out with them, however long ago the scan first saw each. Later, an open role is news once, when the scan sees it.
      const unsentKey = (x: Scored) => !sent[x.key] && !(x.of && sent[x.of]) && !(x.sameAs ?? []).some((k) => sent[k]);
      const firstOnes = p && !mem?.lastAt ? signalsFor(standing.filter((x) => x.kind === "role"), p, { counts, nowMs }).filter(unsentKey) : [];
      const events = p ? signalsFor(all, p, { counts, nowMs }).filter(unsentKey) : [];
      const evKeys = new Set(events.map((x) => x.key));
      const extraRoles = firstOnes.filter((x) => !(x.of && evKeys.has(x.of)));
      const mine = capHistoryFunding(extraRoles.length ? [...events, ...extraRoles].sort((a, b) => b.score - a.score || a.key.localeCompare(b.key)) : events);
      // The day (pickDaily): High and Medium events, at most RADAR_DAY_MAX companies (a roll-up email more, RADAR_ROLLUP_MAX),
      // filled with standing states to RADAR_DAY_MIN when fewer fresh events reach them; no company twice inside 30 days unless something new happened.
      const still = p ? signalsFor(firstOnes.length ? standing.filter((x) => x.kind !== "role") : standing, p, { counts, nowMs }) : [];
      const picked = pickDaily(mine, still, { sent, shown: mem?.shown, out: mem?.out }, nowMs, RADAR_ROLLUP_MAX[email ? every : "daily"]);
      // Nothing new for them (only companies that are still a good time): no post, and no email unless a follow-up came due.
      // The page still lists the companies today; an email about follow-ups alone lists no company.
      const upsOnly = !picked.fromEvents;
      const out_ = upsOnly ? [] : picked.send;
      // Low stays on the page: the day's companies keep what went out and this run's other events.
      const rows = upsOnly ? [...picked.send, ...mine.filter((x) => x.atMs > sinceMs && !picked.send.includes(x))] : [...out_, ...mine.filter((x) => x.atMs > sinceMs && !out_.includes(x))];
      if (upsOnly) {
        if (rest && rows.length) await T.mutate((d) => keepForView(d, m.id, rows, nowIso));
        if (!upsNew) continue;
      }
      if (one && !upsOnly && (await postOne(c, m, out_, rows, (about ??= describerOf(seed, s0, [...all, ...standing], nowMs)), nowIso))) out.slack++;
      if (!rest) continue;
      if (page) {
        await T.mutate((d) => markSent(d, m.id, out_, nowIso, "page", rows));
        continue;
      }
      // Today's moves lead the morning (owner, Dec 16, 2026): one message, Today on top, then the rest of the list. The day
      // is kept first, so the moves are worked out from the very list this email carries (lib/movesView.ts).
      const lead = upsOnly ? null : await morningMoves(m, rows, nowIso);
      // Each move company's cards in the moves' order: what this run sends about it, else the day's own row for it.
      const leadSigs = (lead?.ids ?? []).flatMap((id) => {
        const sent = out_.filter((x) => x.companyId === id);
        const own = sent.length ? sent : rows.filter((x) => x.companyId === id).slice(0, 1);
        return own as Scored[];
      });
      const leadCos = new Set(leadSigs.map((x) => x.companyId));
      const allSigs = [...leadSigs, ...out_.filter((x) => !leadCos.has(x.companyId))];
      // Free: the company Slack described today is left out of this morning's email. Alone, it stays: the email never goes empty.
      const posted = email ? await postedToday(m.id, nowIso) : null;
      const others = posted?.size ? allSigs.filter((x) => !posted.has(T.pubId(x.companyId))) : allSigs;
      const cardSigs = others.length ? others : allSigs;
      const ctx = upsOnly ? null : cardContext(c, m, today, slack ? await logosFor(c, m, cardSigs) : undefined, lead?.free ?? null);
      const day0: RadarDay | null = upsOnly ? { cards: [], total: 0, companies: 0, day: today, url: radarPath(today), mode: "daily" } : dayOf(cardSigs, ctx!, "daily", today);
      const day: RadarDay | null =
        day0 && leadSigs.length ? { ...day0, moves: [...leadCos].map((id) => ctx!.coId(id)), ...(lead?.more ? { pro: upgradeUrl(base, "radar_moves") } : {}) } : day0;
      if (!day) continue;
      // Someone may have turned it off while the run was going.
      const now1 = radarPrefs((await loadState()).profiles[m.id]);
      const via: string[] = [];
      let slackOwed = false;
      if (email && now1.email !== "off") {
        const unsubscribeUrl = radarUnsubscribeUrl(base, m.id);
        const grant = (path: string) => grantQuery(seed, s0, m.id, path, nowMs);
        const go = (path: string) => `${base}/api/radar/go?m=${encodeURIComponent(T.pubId(m.id))}&s=${radarSig(m.id)}&w=email&${grant(path)}&to=${encodeURIComponent(path)}`;
        const mail = renderRadarEmail({
          name: m.name,
          day: tracked(day, base, m.id, "email", grant),
          unsubscribeUrl,
          settingsUrl: emailLinker(seed, s0, m.id, base, nowMs)(NOTIFICATIONS_PATH),
          openPixel: `${base}/api/radar/open?m=${encodeURIComponent(T.pubId(m.id))}&s=${radarSig(m.id)}`,
          appUrl: base,
          every,
          // Every follow-up due counts for "And N more"; the email lists EMAIL_FOLLOW_UPS, each tracked and signed in.
          followUps: ups.map((f, i) => ({ title: f.title, line: f.line, url: i < EMAIL_FOLLOW_UPS ? go(f.path) : "" })),
          pipelineUrl: go(PIPELINE_PATH),
        });
        // Through the one gate for Merlin's own emails (lib/grow.ts): past the 3-a-week cap, the page and the bell keep the day.
        if ((await (await import("../grow")).sendCapped(m.id, "radar", mail, { unsubscribeUrl })) === "sent") (via.push("email"), out.emails++);
      }
      if (slack && now1.slack && !upsOnly) {
        // Sent only when Slack accepted it. One that waits its turn is marked as it goes (lib/notify sendNow).
        const how = await deliver(m.id, { kind: "radar", at: nowIso, day: tracked(day, base, m.id, "slack"), took: tookOf(out_) });
        if (how === "sent") (via.push("slack"), out.slack++);
        slackOwed = how !== "sent";
      }
      // The bell and the alert log (lib/inbox.ts): the day's companies, as the Slack post's headline says them.
      const ring = (d: State) => {
        if (upsOnly || !day.cards.length) return;
        const head = radarAlert([{ kind: "radar", at: nowIso, day }], "")?.headline ?? `${FEATURE_NAME}: ${day.companies} new today`;
        pushInbox(d, m.id, [{ id: `radar:${today}`, at: nowIso, kind: "radar", line: head, sub: FEATURE_NAME, href: radarPath(today), alert: "radar" }]);
      };
      if (!via.length) {
        // Slack refused the post, or it waits its turn: Crystal Ball has the day and the bell says so. Nothing is marked sent.
        if (slackOwed) await T.mutate((d) => (keepForView(d, m.id, rows, nowIso), ring(d)));
        continue;
      }
      out.members++;
      fromEvents += picked.fromEvents;
      fromStanding += out_.filter((x) => x.standing).length;
      const where = via.join("+");
      await T.mutate((d) => {
        // An email about follow-ups alone marks no company sent (the free member's one radar a day is still theirs).
        if (upsOnly) (radarOf(d).members[m.id] ??= { sent: {} }).lastMailAt = nowIso;
        else markSent(d, m.id, out_, nowIso, where, rows);
        if (via.includes("email")) Object.assign(radarOf(d).members[m.id], { lastMailAt: nowIso, lastMailDay: ownDay(m.id) });
        const r = radarOf(d);
        r.stats.sent++;
        if (via.includes("email")) r.stats.emails++;
        if (via.includes("slack")) r.stats.slack++;
        T.addSignal(d, m.id, "radar_sent", where, nowIso);
        ring(d);
        // Slack's own line is written where it was accepted (lib/notify sendNow).
        if (via.includes("email")) logAlert(d, m.id, [{ at: nowIso, alert: "radar", kind: "radar", channel: "email", count: Math.max(1, day.companies) }]);
      });
    } catch (e) {
      console.error("radar failed for one member", e);
    }
  }
  console.log(
    `radar: ${fresh} signals since the last run (${all.length} unsent-eligible in ${RADAR_CARRY_DAYS} days), ${standing.length} standing states, sent to ${withCommas(out.members)} members (${withCommas(out.emails)} emails, ${out.slack} Slack; ${withCommas(fromEvents)} companies from events, ${fromStanding} standing)`,
  );
  return out;
}

/** Whether a run is going in this process (Pilot metrics' Automatic jobs). */
export const radarRunning = () => flight !== null;

/**
 * Start the run in the background when its schedule says it is due (lib/schedule.ts: each day
 * from RADAR_HOUR_UTC, 13:00 UTC, by default; not twice in a UTC day). Called by the scheduler
 * and on page loads, so it stays cheap: at most one look every 10 minutes. RN_RADAR=0 turns it off.
 */
export async function maybeRadar(origin?: string, nowMs = Date.now()): Promise<boolean> {
  if (process.env.RN_RADAR === "0" || flight || nowMs - triedAt < 10 * 60_000) return false;
  const s = await loadState();
  if (!isDue(settingOf(s.schedule, "radar"), Date.parse(s.radar?.lastRunAt ?? ""), nowMs)) return false;
  triedAt = nowMs;
  void runRadar({ origin }).catch((e) => console.error("radar failed", e));
  return true;
}

/* ---------- instant, for Pro ---------- */

/**
 * After a scan or a change to a seat: the signals it made go to Pro members with Slack or a
 * webhook in the next alert batch (lib/notify deliver), instead of the next morning. Nothing
 * happens while billing is off (nobody is on Pro). Members without Slack get them in the morning.
 * Either way the day keeps them, marked as arrived during the day (RadarSentRow.i): Today adds
 * them as new moves on Pro and the trial (lib/movesView.ts), without waiting for the morning.
 */
export async function radarInstant(nowIso?: string): Promise<number> {
  if (!billingLive()) return 0;
  const now = new Date(Date.parse(nowIso ?? "") || Date.now()).toISOString();
  const nowMs = Date.parse(now);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  await T.prepare(seed, s);
  const c = ctxOf(seed, s, nowMs);
  const pros = c.idx.all.filter((m) => isPro(s, m.id, nowMs) && signedIn(c, m.id));
  const slackOn = (id: string) => hasDest(s, id) && radarPrefs(s.profiles[id]).slack;
  const since = await T.mutate((d) => {
    const r = radarOf(d);
    const prev = Date.parse(r.instantAt ?? "");
    r.instantAt = now;
    return Math.max(Number.isFinite(prev) ? prev : nowMs - 60 * 60_000, nowMs - DAY);
  });
  const base = (publicBase() || s.integrations?.origin || "").replace(/\/+$/, "");
  if (!pros.length || !base) return 0;
  // In steps, as the morning run (the same answer, kept the same way).
  const all: RawSignal[] = await detectSignalsSliced(seed, s, since, nowMs, [], { own: true });
  if (!all.length) return 0;
  await observedTransitionsSliced(seed, s);
  const counts = observedTransitions(seed, s);
  let n = 0;
  for (const m of pros) {
    const p = readyProfile(c, m);
    if (!p) continue;
    const sent = sentKeys(s, m.id);
    const outs = s.radar?.members?.[m.id]?.out;
    // A company the member left out ("Why not", lib/radar/out.ts) never posts; one left out "Not now" posts again once something new happens there.
    const mine: Scored[] = signalsFor(all, p, { counts, nowMs }).filter((x) => !sent[x.key] && !(x.of && sent[x.of]) && !(outs && isOut(outs[x.companyId], x.atMs)));
    const out_ = deliverable(mine);
    // No Slack: nothing goes out now (the morning carries it), and Today has it as a new move.
    if (!slackOn(m.id)) {
      if (out_.length) await T.mutate((d) => keepForView(d, m.id, out_, now, true));
      continue;
    }
    const day = dayOf(out_, cardContext(c, m, now.slice(0, 10), await logosFor(c, m, out_)), "instant", now.slice(0, 10));
    if (!day) continue;
    // The day keeps them at once; they count as sent when Slack accepts the post, so one refused comes with the morning.
    await T.mutate((d) => keepForView(d, m.id, mine, now, true));
    if ((await deliver(m.id, { kind: "radar", at: now, day: tracked(day, base, m.id, "slack"), took: tookOf(out_, true) })) !== "no") n++;
  }
  return n;
}

/** Run radarInstant in the background (the scan and actions call this; it never holds them up). */
export const afterRadarChange = () => {
  if (!billingLive()) return;
  void radarInstant().catch((e) => console.error("radar instant failed", e));
};

/* ---------- the links in the email and Slack ---------- */

async function memberOfPub(m: unknown): Promise<{ id: string } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return T.memberIndex(seed, s).all.find((x) => T.pubId(x.id) === String(m ?? "")) ?? null;
}

/**
 * The Crystal Ball email's own choice, set for the member a link was signed for (the unsubscribe
 * page and a mail app's one-click unsubscribe): "off" turns the email off, "weekly" sends it once
 * a week instead. Crystal Ball in Slack stays as it was. False when the link isn't valid.
 */
export async function setRadarEmail(m: unknown, sig: unknown, choice: RadarEmail, where = "email"): Promise<boolean> {
  const member = await memberOfPub(m);
  if (!member || !sigOk(member.id, sig)) return false;
  await T.mutate((d) => {
    const p = { ...(d.profiles[member.id] ?? {}) };
    const was = radarPrefs(p);
    // Before Notifications one switch turned both off: the Slack side keeps what it was.
    delete p.radarOff;
    if (!was.slack) p.radarSlackOff = true;
    if (choice === "off" && was.email !== "off") T.addSignal(d, member.id, "radar_off", where, new Date().toISOString());
    p.radarEmail = choice;
    p.radarPicked = true;
    d.profiles[member.id] = p;
  });
  return true;
}

/** The radar email's unsubscribe link: turns the email off (not Slack) for the member it was signed for. False when the link isn't valid. */
export const unsubscribeRadar = (m: unknown, sig: unknown) => setRadarEmail(m, sig, "off");

/** Whether the link is the radar's, signed for that member, and what the email is set to now (the unsubscribe page). Null when it isn't valid. */
export async function radarLinkMember(m: unknown, sig: unknown): Promise<{ email: RadarEmail } | null> {
  const member = await memberOfPub(m);
  if (!member || !sigOk(member.id, sig)) return null;
  const s = await loadState();
  return { email: radarPrefs(s.profiles[member.id], cadenceOn()).email };
}

/** The email was opened (its pixel loaded): radar_opened, once a member a day. */
export async function radarOpened(m: unknown, sig: unknown): Promise<boolean> {
  const member = await memberOfPub(m);
  if (!member || !sigOk(member.id, sig)) return false;
  const now = new Date().toISOString();
  await T.mutate((d) => {
    if (d.signals.some((x) => x.memberId === member.id && x.name === "radar_opened" && x.where === "email" && x.at.slice(0, 10) === now.slice(0, 10))) return;
    T.addSignal(d, member.id, "radar_opened", "email", now);
  });
  return true;
}

/** A link in the email or Slack: radar_clicked, then where it goes (a path in the app). Null when the link isn't valid. */
export async function radarClicked(m: unknown, sig: unknown, w: unknown, to: unknown): Promise<string | null> {
  const path = safePath(to);
  if (!path) return null;
  const member = await memberOfPub(m);
  if (member && sigOk(member.id, sig)) {
    const where = w === "slack" ? "slack" : "email";
    await T.mutate((d) => void T.addSignal(d, member.id, "radar_clicked", where, new Date().toISOString()));
  }
  return path;
}
