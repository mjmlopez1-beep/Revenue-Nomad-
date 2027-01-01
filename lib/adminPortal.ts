/**
 * The admin portal (owner, Dec 17, 2026, the approved mockups): every number its sections show that Pilot metrics did not
 * already count, computed from the state alone. Never a made-up figure: where the state keeps nothing for a mockup's
 * metric, the section says "Not tracked yet" (app/post/admin2), and where a window has nothing yet the number is 0 or null.
 *
 * Test accounts (lib/table.ts testAccountsOf: made as a test member, an address that can't receive mail, the owner's and
 * the team's accounts, and accounts the owner marked) are left out of every number here. They are listed on their own
 * with their own funnel (testAccounts), so the owner still sees how each flow behaves.
 *
 * Definitions:
 *   counted     a member on Merlin who is not a test account and not closed: the first member list (seed) and site sign-ups.
 *   site sign-ups  counted members who joined through the site (State.members), by the day they joined.
 *   opened      opened a company record by any way the state keeps (lib/funnel.ts openedMembers).
 *   in pipeline a deal in Your pipeline, of those who opened a company (as lib/funnel.ts counts it).
 *   advancing   the north star: a member with a real pipeline event in the window: a deal added (createdAt), or a stage
 *               reached, Sent (outreach sent), Replied (a reply logged), Meeting, Proposal or Won (PipelineEntry.dates).
 *   active      seen in the last 7 days (State.seen), as the Members card counts it.
 *
 * Pure where it counts (portalReport, memberDetail): the seed's members, the state and the time come in. Admins only
 * through portalFor and detailFor. Member emails are in the test accounts' rows and a member's detail, for admins alone.
 */
import { pairsOf } from "./growCore";
import { ActionError, countsAsAdded, isAdmin, isCommittedState, loadSeed, loadState, memberByToken, metricsState, testAccountIds, testAccountsOf, tableInternals as T, type Member, type Seed, type State, type TestReason, UNNAMED_MEMBER } from "./table";
import { nyWall } from "./nyTime";
import { openedMembers } from "./funnel";
import { activityTimes } from "./health";
import { earlyCases, type EarlyCases } from "./cases/early";
import { freshFor, type FreshRow } from "./adminData";
import { billingLive, planOf } from "./plan";
import type { PipelineEntry } from "./pipeline";
import { namedStepsOk } from "./adminPromise";
import { rnLinkOn } from "./rnlink/client";
import { rnLinkCounts } from "./rnlink";
import { graphAdminStats, investorGraphEnabled, type GraphAdminStats } from "./investors/graph";

export const NOT_ADMIN_PORTAL = "Only admins can see the admin portal.";
export const NOT_ADMIN_MARK = "Only admins can mark test accounts.";

const DAY = 86_400_000;
const WEEK = 7 * DAY;

export type PortalWindow = "d7" | "d30" | "all";
export const PORTAL_WINDOWS: { key: PortalWindow; label: string; days: number | null }[] = [
  { key: "d7", label: "7 days", days: 7 },
  { key: "d30", label: "30 days", days: 30 },
  { key: "all", label: "All time", days: null },
];

/** Why an account is a test account, as the portal says it. */
export const TEST_REASON_WORDS: Record<TestReason, string> = {
  created: "Made in Admin as a test member",
  team: "Yours or your team's",
  noMail: "Its address can't receive mail",
  marked: "You marked it",
};

export interface Funnel3 {
  signups: number;
  opened: number;
  pipeline: number;
}

export interface WindowStats {
  /** The first UTC day of the window, or null for all time. */
  from: string | null;
  /** Site sign-ups in the window, and of those, who opened a company and who has a deal (lib/funnel.ts's rule). */
  funnel: Funnel3;
  /** Pipeline events in the window, counted members only. */
  deals: number;
  sent: number;
  replies: number;
  meetings: number;
  /** Members with an advancing event in the window. */
  advancing: number;
}

export interface WeekRow {
  /** The Monday (UTC day) the week starts. */
  week: string;
  advancing: number;
  signups: number;
  /** Members whose first company open was that week (State.firstOpen). */
  opened: number;
  /** Members whose first deal was added that week. */
  pipeline: number;
  /** Credits members earned and spent that week (the ledger's plus and minus lines). */
  earned: number;
  spent: number;
}

export type AttentionKind = "trialEnding" | "wall" | "openedQuiet" | "nothingOpened" | "proQuiet";
export interface AttentionRow {
  memberId: string;
  name: string;
  kind: AttentionKind;
  why: string;
  plan: string;
  lastActive: string | null;
}

export interface TestAccountRow {
  memberId: string;
  name: string;
  email: string | null;
  reasons: TestReason[];
  plan: string;
  lastActive: string | null;
}

export interface PortalReport {
  /** What the two-page case studies did before their privacy day (lib/cases/early.ts). Numbers alone. */
  early?: EarlyCases;
  at: string;
  /** Test accounts left out of every number. */
  testCount: number;
  /** Counted members in all (first list plus site sign-ups), and on the first member list. */
  members: { total: number; firstList: number; active7: number };
  windows: Record<PortalWindow, WindowStats>;
  /** The north star this week: members advancing a real opportunity, of the members active this week. */
  northStar: { advancing: number; active: number; since: string | null };
  /** Members who opened a company (all time), and of those, how many never added a deal. */
  gap: { opened: number; noPipeline: number; walled: number };
  weeks: WeekRow[];
  activation: {
    /** Counted members who have signed in (site sign-ups, and first-list members seen once). */
    of: number;
    steps: { key: string; label: string; n: number }[];
    /** Minutes from joining to the first company opened, for site sign-ups who opened one. */
    firstOpen: { n: number; median: number | null; slowest: number | null; under10: number };
  };
  retention: {
    /** Site sign-ups who joined 14 or more days ago, and of those who came back 7 to 14 days after joining. */
    week2: { back: number; of: number };
    /** By month joined: members, then the share active in each week after joining (week 0 to 4), null while that week hasn't ended for anyone. */
    cohorts: { month: string; joined: number; weeks: (number | null)[] }[];
    /** Days active in the last 7 days, for counted members who joined 7 or more days ago or are on the first list and signed in. */
    habit: { zero: number; oneTwo: number; threeFour: number; fivePlus: number; of: number };
    /** Members who came back after their first week, and how many of them did each first action. */
    stayers: { of: number; pipeline: number; network: number; invite: number };
  };
  revenue: {
    billing: boolean;
    mrrCents: number;
    pro: number;
    trial: number;
    /** Trials that end in the next 10 days. */
    trialsEnding10: number;
    /** Site sign-ups, of those who started a trial, and of those on a paid plan now. */
    funnel: { members: number; trial: number; paid: number };
    trialsEnded: number;
    trialsPaid: number;
    /** Members whose payment failed this calendar month (PlanRecord.payFailedAt). */
    billingProblems: number;
    /** Founding members (lib/billing/founding.ts, PlanRecord.founding), counted members only: stamped, and of those on a paid plan now. */
    founding: { signups: number; paid: number };
    spend: { companyUnlocks: number; contactUnlocks: number; walls: number };
  };
  network: {
    invites: { invited: number; accepted: number; invitedBack: number };
    inviters: { memberId: string; name: string; sent: number; joined: number }[];
    /** Every invitation, newest first (up to INVITE_LOG_MAX): who sent it, to whom, how, and what came of it. Admin only. */
    inviteLog: InviteLogRow[];
    /** Pods with a counted member and something new in the last 7 days (a message or a join). Null while pods aren't on. */
    podsActive: number | null;
    pairs: number;
    intros: { asked: number; made: number };
  };
  /** Companies, revenue on file and how much of it is one figure, each fact's coverage, and wrong or outdated reports in the last 30 days. */
  data: { companies: number; revenueOnFile: number; revenueExact: number; fields: { key: string; label: string; n: number }[]; reports30: number; /** The new admin's Data page (lib/adminData.ts, RN_ADMIN3): when each kind was last read, and what is new. */ fresh?: FreshRow[] };
  attention: AttentionRow[];
  /** The Revenue Nomad link (lib/rnlink): counted members looked up, found, who added their profile, and seats it added. Counts only. */
  rnLink: { on: boolean; checked: number; found: number; imported: number; seats: number };
  /** Counted members' public ids with what the Members list filters by. */
  flags: Record<string, { opened: boolean }>;
  testAccounts: { rows: TestAccountRow[]; funnel: Funnel3 };
  /** The investor graph (lib/investors/graph.ts, RN_INVESTOR_GRAPH=1 only): firms by source, portfolios found, companies backed. Counts only. */
  investorGraph?: GraphAdminStats;
}

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const at = (iso: string | undefined | null) => (iso ? Date.parse(iso) : NaN);
/** The Monday 00:00 UTC of the week holding `ms`. */
export const weekStart = (ms: number) => {
  // UTC days from the epoch (a Thursday): the arithmetic, read once a ledger row, never a date made and printed.
  if (Number.isFinite(ms) && Math.abs(ms) <= 8.64e15) {
    const day = Math.floor(ms / DAY);
    return (day - ((((day + 3) % 7) + 7) % 7)) * DAY;
  }
  const d = new Date(Date.parse(`${dayOf(ms)}T00:00:00.000Z`));
  return d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY;
};
/** A revenue value that is one figure, not a band ("$12M" yes, "$5M–$20M" and "$100M+" no). */
export const exactRevenue = (v: string) => /\d/.test(v) && !/[–—-]|\bto\b|\+|<|>|under|over|less|more/i.test(v);

/** Every time a member advanced a deal: added, or a stage past the first reached. */
export function advanceTimes(e: Pick<PipelineEntry, "createdAt" | "dates">): number[] {
  const out = [at(e.createdAt)];
  for (const k of ["sent", "replied", "meeting", "proposal", "won"] as const) out.push(at(e.dates?.[k]));
  return out.filter((t) => Number.isFinite(t));
}

function planWord(s: State, id: string, nowMs: number): string {
  const p = planOf(s.billing?.members[id], nowMs);
  return p === "pro" ? "Pro" : p === "trial" ? "Trial" : "Free";
}

/** The counted members (no test account, not closed), seed members first, each once. */
function countedMembers(seedMembers: readonly Member[], s: State, tests: Map<string, TestReason[]>): Member[] {
  const done = new Set<string>();
  const out: Member[] = [];
  for (const m of [...seedMembers, ...s.members]) {
    if (done.has(m.id)) continue;
    done.add(m.id);
    if (tests.has(m.id) || s.closures?.[m.id]) continue;
    out.push(m);
  }
  return out;
}

/** A three-step funnel for a group of site sign-ups (opened needs a company opened; pipeline needs both). */
function funnelOf(ids: string[], opened: Set<string>, s: State): Funnel3 {
  const o = ids.filter((id) => opened.has(id));
  return { signups: ids.length, opened: o.length, pipeline: o.filter((id) => (s.pipeline?.[id]?.entries ?? []).length > 0).length };
}

/** Invitations listed in Admin's Network section, newest first. */
export const INVITE_LOG_MAX = 100;
export interface InviteLogRow {
  at: string;
  byId: string;
  by: string;
  /** The inviter is a test account (left out of every count above). */
  byTest: boolean;
  /** The person invited: their name or email as the inviter gave it. */
  to: string;
  how: string;
  status: string;
  /** The member they joined as, when they did. */
  joinedId: string | null;
  joined: string | null;
}

/** The newest invitations on file, up to INVITE_LOG_MAX. */
export const inviteLogOf = (seed: Pick<Seed, "members">, state: State, tests: { has(id: string): boolean }): InviteLogRow[] => everyInvite(seed, state, tests).slice(0, INVITE_LOG_MAX);
/** Every invitation on file, from the raw state (test accounts included and marked), newest first. `by`: only those one member sent. */
export function everyInvite(seed: Pick<Seed, "members">, state: State, tests: { has(id: string): boolean }, only?: string): InviteLogRow[] {
  const names = new Map<string, string>();
  for (const m of seed.members ?? []) names.set(m.id, m.name);
  for (const m of state.members ?? []) names.set(m.id, m.name);
  const nm = (id: string) => state.profiles?.[id]?.displayName || names.get(id) || "A member";
  const rows: InviteLogRow[] = [];
  const push = (by: string, at: string, to: string, how: string, status: string, joined: string | null | undefined) =>
    (!only || by === only) && rows.push({ at, byId: T.pubId(by), by: nm(by), byTest: tests.has(by), to: to || "Someone", how, status: joined ? "Joined" : status, joinedId: joined ? T.pubId(joined) : null, joined: joined ? nm(joined) : null });
  for (const x of state.grow?.invites ?? []) {
    // `to` is the address's hash (the address itself is removed once the invite is done): never shown.
    const to = x.name && x.email ? `${x.name} (${x.email})` : x.name || x.email || (x.joined ? nm(x.joined) : "Someone by email");
    const status = x.failed ? "Could not send" : x.closed ? "Closed" : x.self ? "They shared the link" : x.sent ? (x.opened ? "Opened" : "Sent") : x.queued ? "Waiting to send" : "Not sent yet";
    push(x.by, x.at, to, x.src === "contacts" ? "Email, from their contacts" : "Email", status, x.joined);
  }
  for (const x of state.peers?.invites ?? []) push(x.by, x.at, x.nameKey.replace(/\b\w/g, (c) => c.toUpperCase()), "Fractionals page", x.via.length ? `Shared by ${x.via.join(", ")}` : "Link made", x.joined);
  for (const x of state.seatInvites ?? []) push(x.by, x.at, "A seat holder", "Seat claim link", "Link made", x.claimedBy ?? x.joinedBy);
  return rows.sort((a, b) => b.at.localeCompare(a.at));
}

/** Every invite sent, whatever way it went, and who it brought in. */
export function sendsOf(s: Pick<State, "grow" | "peers" | "seatInvites">): { by: string; joined: string | null }[] {
  const sends: { by: string; joined: string | null }[] = [];
  for (const x of s.grow?.invites ?? []) if (!x.failed) sends.push({ by: x.by, joined: x.joined ?? null });
  for (const x of s.peers?.invites ?? []) sends.push({ by: x.by, joined: x.joined ?? null });
  for (const x of s.seatInvites ?? []) sends.push({ by: x.by, joined: x.claimedBy ?? x.joinedBy ?? null });
  return sends;
}

type ReportFrom = { companies?: { revenue: string | null; fields: Record<string, boolean> }[]; podsOn?: boolean; fresh?: FreshRow[] };
export function portalReport(seed: Pick<Seed, "members">, state: State, nowMs = Date.now(), o: ReportFrom = {}): PortalReport {
  const steps = reportSteps(seed, state, nowMs, o);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}
/** portalReport with the thread given back between its counts: a thousand members never hold a request up. */
export async function portalReportSliced(seed: Pick<Seed, "members">, state: State, nowMs: number, o: ReportFrom, pause: (() => Promise<unknown> | unknown) | null | undefined): Promise<PortalReport> {
  const steps = reportSteps(seed, state, nowMs, o);
  let r = steps.next();
  while (!r.done) {
    await pause?.();
    r = steps.next();
  }
  return r.value;
}
/** The report in steps: each yield is a place to give the thread back. */
function* reportSteps(seed: Pick<Seed, "members">, state: State, nowMs: number, o: ReportFrom): Generator<void, PortalReport, void> {
  const tests = testAccountsOf(seed.members, state);
  const s = metricsState(state, seed.members);
  yield;
  const people = countedMembers(seed.members, state, tests);
  const counted = new Set(people.map((m) => m.id));
  const joinedAt = new Map(s.members.filter((m) => counted.has(m.id)).map((m) => [m.id, m.at]));
  const site = [...joinedAt.keys()];
  const opened = openedMembers(s);
  for (const id of [...opened]) if (!counted.has(id)) opened.delete(id);
  const entries = (id: string) => s.pipeline?.[id]?.entries ?? [];
  const today = dayOf(nowMs);
  const seenWithin = (id: string, ms: number) => {
    const t = at(s.seen[id]);
    return Number.isFinite(t) && nowMs - t < ms && t <= nowMs;
  };

  /* ---------- windows ---------- */
  const windows = {} as Record<PortalWindow, WindowStats>;
  for (const w of PORTAL_WINDOWS) {
    const from = w.days === null ? null : dayOf(nowMs - (w.days - 1) * DAY);
    const fromMs = from ? Date.parse(`${from}T00:00:00.000Z`) : -Infinity;
    const inW = (t: number) => Number.isFinite(t) && t >= fromMs && t <= nowMs;
    const ids = site.filter((id) => {
      const d = joinedAt.get(id)!.slice(0, 10);
      return d <= today && (!from || d >= from);
    });
    let deals = 0;
    let sent = 0;
    let replies = 0;
    let meetings = 0;
    let advancing = 0;
    for (const id of counted) {
      let moved = false;
      for (const e of entries(id)) {
        if (inW(at(e.createdAt))) deals++;
        if (inW(at(e.dates?.sent))) sent++;
        if (inW(at(e.dates?.replied))) replies++;
        if (inW(at(e.dates?.meeting))) meetings++;
        if (!moved && advanceTimes(e).some(inW)) moved = true;
      }
      if (moved) advancing++;
    }
    windows[w.key] = { from, funnel: funnelOf(ids, opened, s), deals, sent, replies, meetings, advancing };
  }

  yield;
  /* ---------- the north star, this week ---------- */
  const active7 = people.filter((m) => seenWithin(m.id, WEEK)).length;
  let firstEvent = Infinity;
  for (const id of counted) for (const e of entries(id)) for (const t of advanceTimes(e)) firstEvent = Math.min(firstEvent, t);
  const northStar = { advancing: windows.d7.advancing, active: active7, since: Number.isFinite(firstEvent) ? new Date(firstEvent).toISOString() : null };

  yield;
  /* ---------- the gap: opened a company, never added one ---------- */
  const walledIds = new Set(s.signals.filter((x) => x.name === "wall" && counted.has(x.memberId)).map((x) => x.memberId));
  const gapIds = [...opened].filter((id) => !entries(id).length);
  const gap = { opened: opened.size, noPipeline: gapIds.length, walled: gapIds.filter((id) => walledIds.has(id)).length };

  yield;
  /* ---------- weeks ---------- */
  // New York's weeks, as the new admin counts them (lib/nyTime.ts).
  const weekOf = (t: number) => weekStart(nyWall(t));
  const thisWeek = weekOf(nowMs);
  let firstWeek = thisWeek;
  for (const id of site) firstWeek = Math.min(firstWeek, weekOf(at(joinedAt.get(id))));
  if (Number.isFinite(firstEvent)) firstWeek = Math.min(firstWeek, weekOf(firstEvent));
  firstWeek = Math.max(firstWeek, thisWeek - 103 * WEEK);
  const weeks: WeekRow[] = [];
  const idx = new Map<number, WeekRow>();
  for (let w = firstWeek; w <= thisWeek; w += WEEK) {
    const row = { week: dayOf(w), advancing: 0, signups: 0, opened: 0, pipeline: 0, earned: 0, spent: 0 };
    weeks.push(row);
    idx.set(w, row);
  }
  const rowAt = (t: number) => (Number.isFinite(t) && t <= nowMs ? idx.get(weekOf(t)) : undefined);
  for (const id of site) {
    const r = rowAt(at(joinedAt.get(id)));
    if (r) r.signups++;
  }
  for (const [id, iso] of Object.entries(s.firstOpen ?? {})) {
    if (!counted.has(id)) continue;
    const r = rowAt(at(iso));
    if (r) r.opened++;
  }
  for (const id of counted) {
    const list = entries(id);
    if (!list.length) continue;
    const first = Math.min(...list.map((e) => at(e.createdAt)).filter(Number.isFinite));
    const r = rowAt(first);
    if (r) r.pipeline++;
    const moved = new Set<WeekRow>();
    for (const e of list) for (const t of advanceTimes(e)) {
      const x = rowAt(t);
      if (x) moved.add(x);
    }
    for (const x of moved) x.advancing++;
  }
  for (const l of s.ledger) {
    if (!counted.has(l.memberId) || l.undone || !l.delta) continue;
    const r = rowAt(at(l.at));
    if (!r) continue;
    if (l.delta > 0) r.earned += l.delta;
    else r.spent -= l.delta;
  }

  yield;
  /* ---------- activation: the owner's first actions ---------- */
  const signedIn = people.filter((m) => joinedAt.has(m.id) || !!s.seen[m.id]);
  const started = new Map<string, ReturnType<typeof T.startedOf>>();
  for (const m of signedIn) {
    started.set(m.id, T.startedOf(s, m.id, m.email));
    if (started.size % 100 === 0) yield;
  }
  const added = new Set<string>();
  const spentOn = new Set<string>();
  let companyUnlocks = 0;
  let contactUnlocks = 0;
  for (const l of s.ledger) {
    if (!counted.has(l.memberId)) continue;
    if (countsAsAdded(l)) added.add(l.memberId);
    if (l.reason === "unlock" && !l.undone && l.delta < 0) {
      spentOn.add(l.memberId);
      if (l.ref.endsWith(".identity")) companyUnlocks++;
      else if (l.ref.endsWith(".email") || l.ref.endsWith(".phone")) contactUnlocks++;
    }
  }
  const did = (f: (id: string) => boolean) => signedIn.filter((m) => f(m.id)).length;
  const steps = [
    { key: "pipeline", label: "Moved a company into the pipeline", n: did((id) => !!started.get(id)?.pipeline) },
    { key: "network", label: "Opened warm paths", n: did((id) => !!started.get(id)?.network) },
    { key: "invite", label: "Invited another fractional", n: did((id) => !!started.get(id)?.invite) },
    { key: "fact", label: "Added a fact, earned a credit", n: did((id) => added.has(id)) },
    { key: "unlock", label: "Spent credits to unlock", n: did((id) => spentOn.has(id)) },
    { key: "draft", label: "Drafted outreach", n: did((id) => !!started.get(id)?.drafted) },
    { key: "email", label: "Found a contact's email", n: did((id) => !!started.get(id)?.emailFound) },
  ];
  const mins: number[] = [];
  for (const id of site) {
    const t = at(s.firstOpen?.[id]);
    const j = at(joinedAt.get(id));
    if (Number.isFinite(t) && Number.isFinite(j) && t >= j) mins.push(Math.round((t - j) / 60_000));
  }
  mins.sort((a, b) => a - b);
  const firstOpen = { n: mins.length, median: mins.length ? mins[Math.floor((mins.length - 1) / 2)] : null, slowest: mins.length ? mins[mins.length - 1] : null, under10: mins.filter((m) => m < 10).length };

  yield;
  /* ---------- retention ---------- */
  const times = activityTimes(s);
  yield;
  const activeIn = (id: string, from: number, to: number) => (times.get(id) ?? []).some((t) => t >= from && t < to && t <= nowMs);
  const old14 = site.filter((id) => nowMs - at(joinedAt.get(id)) >= 14 * DAY);
  const week2 = { back: old14.filter((id) => activeIn(id, at(joinedAt.get(id)) + 7 * DAY, at(joinedAt.get(id)) + 14 * DAY)).length, of: old14.length };
  const byMonth = new Map<string, string[]>();
  for (const id of site) {
    const m = joinedAt.get(id)!.slice(0, 7);
    byMonth.set(m, [...(byMonth.get(m) ?? []), id]);
  }
  const cohorts = [...byMonth.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-4)
    .map(([month, ids]) => ({
      month,
      joined: ids.length,
      weeks: [0, 1, 2, 3, 4].map((k) => {
        const due = ids.filter((id) => at(joinedAt.get(id)) + (k + 1) * WEEK <= nowMs);
        if (!due.length) return null;
        const back = due.filter((id) => (k === 0 ? true : activeIn(id, at(joinedAt.get(id)) + k * WEEK, at(joinedAt.get(id)) + (k + 1) * WEEK))).length;
        return Math.round((back / due.length) * 100);
      }),
    }));
  const habitOf = signedIn.filter((m) => !joinedAt.has(m.id) || nowMs - at(joinedAt.get(m.id)) >= WEEK);
  const habit = { zero: 0, oneTwo: 0, threeFour: 0, fivePlus: 0, of: habitOf.length };
  for (const m of habitOf) {
    const days = new Set((times.get(m.id) ?? []).filter((t) => t > nowMs - WEEK && t <= nowMs).map(dayOf)).size;
    if (days === 0) habit.zero++;
    else if (days <= 2) habit.oneTwo++;
    else if (days <= 4) habit.threeFour++;
    else habit.fivePlus++;
  }
  const stayIds = site.filter((id) => (times.get(id) ?? []).some((t) => t >= at(joinedAt.get(id)) + WEEK && t <= nowMs));
  const stayers = {
    of: stayIds.length,
    pipeline: stayIds.filter((id) => !!started.get(id)?.pipeline).length,
    network: stayIds.filter((id) => !!started.get(id)?.network).length,
    invite: stayIds.filter((id) => !!started.get(id)?.invite).length,
  };

  yield;
  /* ---------- revenue ---------- */
  const live = billingLive();
  const recs = s.billing?.members ?? {};
  const month = today.slice(0, 7);
  let mrrCents = 0;
  let pro = 0;
  let trial = 0;
  let trialsEnding10 = 0;
  let trialsEnded = 0;
  let trialsPaid = 0;
  let billingProblems = 0;
  if (live) {
    // The billing panel's own counts (lib/table.ts billingStats), over the counted members only.
    const b = T.billingStats(s, { all: people, byId: new Map(people.map((m) => [m.id, m])) } as unknown as Parameters<typeof T.billingStats>[1], nowMs);
    mrrCents = b.mrrCents;
    pro = b.pro;
    trial = b.trial;
    trialsEnded = b.trialsEnded;
    trialsPaid = b.trialsPaid;
  }
  const startedTrial = (id: string) => !!(recs[id]?.trialStartedAt || recs[id]?.trialEndsAt);
  for (const id of counted) {
    const r = recs[id];
    if (!r) continue;
    const end = at(r.trialEndsAt);
    if (live && planOf(r, nowMs) === "trial" && Number.isFinite(end) && end > nowMs && end - nowMs <= 10 * DAY) trialsEnding10++;
    if ((r as { payFailedAt?: string }).payFailedAt?.startsWith(month)) billingProblems++;
  }
  // The founding offer: every counted member stamped founding, and of those, who pays now.
  const foundingIds = [...counted].filter((id) => !!recs[id]?.founding);
  const founding = { signups: foundingIds.length, paid: foundingIds.filter((id) => !!recs[id]?.paidSince && planOf(recs[id], nowMs) === "pro").length };
  const revFunnel = {
    members: site.length,
    trial: site.filter(startedTrial).length,
    paid: site.filter((id) => startedTrial(id) && !!recs[id]?.paidSince && planOf(recs[id], nowMs) === "pro").length,
  };

  yield;
  /* ---------- the network ---------- */
  const sends = sendsOf(s);
  const mine = sends.filter((x) => counted.has(x.by));
  const joinedFrom = new Set(mine.map((x) => x.joined).filter((x): x is string => !!x && counted.has(x)));
  const sentBy = new Set(mine.map((x) => x.by));
  const byInviter = new Map<string, { sent: number; joined: Set<string> }>();
  for (const x of mine) {
    const r = byInviter.get(x.by) ?? { sent: 0, joined: new Set<string>() };
    r.sent++;
    if (x.joined && counted.has(x.joined)) r.joined.add(x.joined);
    byInviter.set(x.by, r);
  }
  const nameOf = new Map(people.map((m) => [m.id, s.profiles[m.id]?.displayName || m.name]));
  const inviters = [...byInviter.entries()]
    .map(([id, r]) => ({ memberId: T.pubId(id), name: nameOf.get(id) ?? "", sent: r.sent, joined: r.joined.size }))
    .sort((a, b) => b.joined - a.joined || b.sent - a.sent || a.name.localeCompare(b.name))
    .slice(0, 5);
  let intrAsked = 0;
  let intrMade = 0;
  for (const id of counted)
    for (const x of s.pipeline?.[id]?.intros ?? []) {
      intrAsked++;
      if (x.status === "made") intrMade++;
    }
  const podsActive = o.podsOn
    ? (s.pods?.list ?? []).filter(
        (p) =>
          p.members.some((m) => counted.has(m.id)) &&
          [...p.talk.messages.map((m) => m.at), ...p.events.map((e) => e.at)].some((iso) => nowMs - at(iso) < WEEK && at(iso) <= nowMs),
      ).length
    : null;
  const network = {
    invites: { invited: mine.length, accepted: joinedFrom.size, invitedBack: [...joinedFrom].filter((id) => sentBy.has(id)).length },
    inviters,
    inviteLog: inviteLogOf(seed, state, tests),
    podsActive,
    pairs: pairsOf(s.grow).filter((p) => counted.has(p.a) && counted.has(p.b)).length,
    intros: { asked: intrAsked, made: intrMade },
  };

  yield;
  /* ---------- data ---------- */
  const cos = o.companies ?? [];
  const FIELDS: [string, string][] = [
    ["industry", "Industry"],
    ["employees", "Size"],
    ["revenue", "Revenue"],
    ["hq", "Headquarters"],
    ["website", "Website"],
    ["linkedin", "LinkedIn page"],
    ["sellsTo", "Who it sells to"],
    ["about", "About"],
  ];
  const data = {
    companies: cos.length,
    revenueOnFile: cos.filter((c) => !!c.revenue).length,
    revenueExact: cos.filter((c) => !!c.revenue && exactRevenue(c.revenue)).length,
    fields: FIELDS.map(([key, label]) => ({ key, label, n: cos.filter((c) => c.fields[key]).length })),
    reports30: (s.reportLog ?? []).filter((r) => counted.has(r.memberId) && nowMs - at(r.at) < 30 * DAY && at(r.at) <= nowMs).length,
    ...(o.fresh ? { fresh: o.fresh } : {}),
  };

  yield;
  /* ---------- who needs a look ---------- */
  const attention: AttentionRow[] = [];
  const flags: Record<string, { opened: boolean }> = {};
  let looked = 0;
  for (const m of people) {
    if (++looked % 200 === 0) yield;
    const id = m.id;
    flags[T.pubId(id)] = { opened: opened.has(id) };
    if (!joinedAt.has(id) && !s.seen[id]) continue;
    const r = recs[id];
    const plan = planWord(s, id, nowMs);
    const end = at(r?.trialEndsAt);
    const nOpened = new Set([...Object.keys(s.planOpens?.[id] ?? {})]).size || (opened.has(id) ? 1 : 0);
    // Named rows go by plan, credits and visits only, never by a member's pipeline (lib/adminPromise.ts).
    const away = (days: number) => !(nowMs - at(s.seen[id]) < days * DAY);
    let row: Pick<AttentionRow, "kind" | "why"> | null = null;
    if (plan === "Trial" && Number.isFinite(end) && end > nowMs && end - nowMs <= 3 * DAY) {
      const d = Math.ceil((end - nowMs) / DAY);
      row = { kind: "trialEnding", why: `Trial ends in ${d} ${d === 1 ? "day" : "days"}` };
    } else if (walledIds.has(id) && plan === "Free") row = { kind: "wall", why: "Hit 0 credits at an unlock" };
    else if (plan === "Pro" && away(14)) row = { kind: "proQuiet", why: "Pro, not here in 14 days" };
    else if (opened.has(id) && away(7)) row = { kind: "openedQuiet", why: `Opened ${nOpened} ${nOpened === 1 ? "company" : "companies"}, not here in 7 days` };
    else if (joinedAt.has(id) && !opened.has(id) && nowMs - at(joinedAt.get(id)) >= 2 * DAY) row = { kind: "nothingOpened", why: "Signed up, nothing opened" };
    if (row) attention.push({ memberId: T.pubId(id), name: nameOf.get(id) ?? m.name, ...row, plan, lastActive: s.seen[id] ?? null });
  }
  const RANK: Record<AttentionKind, number> = { trialEnding: 0, wall: 1, openedQuiet: 2, proQuiet: 3, nothingOpened: 4 };
  attention.sort((a, b) => RANK[a.kind] - RANK[b.kind] || (b.lastActive ?? "").localeCompare(a.lastActive ?? "") || a.name.localeCompare(b.name));

  yield;
  /* ---------- test accounts, on their own ---------- */
  const testRows: TestAccountRow[] = [];
  const testSite: string[] = [];
  const allById = new Map([...seed.members, ...state.members].map((m) => [m.id, m]));
  for (const [id, reasons] of tests) {
    const m = allById.get(id);
    if (!m || state.closures?.[id]) continue;
    testRows.push({ memberId: T.pubId(id), name: state.profiles[id]?.displayName || m.name, email: m.email ?? null, reasons, plan: planWord(state, id, nowMs), lastActive: state.seen[id] ?? null });
    if (state.members.some((x) => x.id === id)) testSite.push(id);
  }
  testRows.sort((a, b) => (b.lastActive ?? "").localeCompare(a.lastActive ?? "") || a.name.localeCompare(b.name));
  const testOpened = openedMembers(state);
  const testFunnel = funnelOf(testSite, testOpened, state);

  return {
    at: new Date(nowMs).toISOString(),
    testCount: testRows.length,
    members: { total: people.length, firstList: people.filter((m) => !joinedAt.has(m.id)).length, active7 },
    windows,
    northStar,
    gap,
    weeks,
    activation: { of: signedIn.length, steps, firstOpen },
    retention: { week2, cohorts, habit, stayers },
    revenue: {
      billing: live,
      mrrCents,
      pro,
      trial,
      trialsEnding10,
      funnel: revFunnel,
      trialsEnded,
      trialsPaid,
      billingProblems,
      founding,
      spend: { companyUnlocks, contactUnlocks, walls: s.signals.filter((x) => x.name === "wall" && counted.has(x.memberId)).length },
    },
    network,
    data,
    attention,
    rnLink: { on: rnLinkOn(), ...rnLinkCounts(state, counted) },
    flags,
    testAccounts: { rows: testRows, funnel: testFunnel },
    // The investor graph (RN_INVESTOR_GRAPH=1): counts only, never a firm or a company.
    ...(investorGraphEnabled() ? { investorGraph: graphAdminStats(state.investors) } : {}),
  };
}

/* ---------- one member ---------- */

export interface MemberDetail {
  memberId: string;
  name: string;
  email: string | null;
  plan: string;
  joined: string | null;
  lastActive: string | null;
  /** Counted in the portal: not a test account. */
  counted: boolean;
  reasons: TestReason[];
  /** Marked by hand (State.testMarks): the only reason Unmark takes away. */
  marked: boolean;
  /** The other reasons hold whatever the mark: an admin, a test member, an address that can't receive mail. */
  attention: AttentionRow | null;
  /** What they did, newest first (at most 12). */
  timeline: { at: string; what: string }[];
  credits: { earned: number; spent: number };
  /** Days left of a trial running now, else null. */
  trialDays: number | null;
  closed: boolean;
}

export function memberDetail(seed: Pick<Seed, "members">, state: State, internalId: string, nowMs = Date.now(), report?: PortalReport): MemberDetail | null {
  const m = [...seed.members, ...state.members].find((x) => x.id === internalId);
  if (!m) return null;
  const tests = testAccountsOf(seed.members, state);
  const reasons = tests.get(internalId) ?? [];
  const joined = state.members.find((x) => x.id === internalId)?.at ?? null;
  const ev: { at: string; what: string }[] = [];
  if (joined) ev.push({ at: joined, what: "Joined Merlin" });
  if (state.firstOpen?.[internalId]) ev.push({ at: state.firstOpen[internalId], what: "Opened a first company" });
  // A member's deals never show by name (lib/adminPromise.ts). An account made as a test, the team's own, or one that can't
  // receive mail is nobody's private pipeline. A mark by hand alone doesn't open one: it can be put on any member.
  const ownTest = reasons.some((r) => r !== "marked");
  for (const e of ownTest || namedStepsOk(state, internalId, nowMs) ? (state.pipeline?.[internalId]?.entries ?? []) : []) {
    ev.push({ at: e.createdAt, what: "Added a company to the pipeline" });
    if (e.dates?.sent) ev.push({ at: e.dates.sent, what: "Sent outreach" });
    if (e.dates?.replied) ev.push({ at: e.dates.replied, what: "Got a reply" });
    if (e.dates?.meeting) ev.push({ at: e.dates.meeting, what: "Booked a meeting" });
    if (e.dates?.won) ev.push({ at: e.dates.won, what: "Won a client" });
  }
  let earned = 0;
  let spent = 0;
  for (const l of state.ledger) {
    if (l.memberId !== internalId || l.undone) continue;
    if (l.delta > 0) earned += l.delta;
    else spent -= l.delta;
    if (countsAsAdded(l)) ev.push({ at: l.at, what: "Added a fact" });
    else if (l.reason === "unlock" && l.delta < 0) ev.push({ at: l.at, what: l.ref.endsWith(".identity") ? "Unlocked a company" : "Unlocked a contact" });
  }
  for (const x of state.signals) if (x.memberId === internalId && x.name === "wall") ev.push({ at: x.at, what: "Hit 0 credits at an unlock" });
  ev.sort((a, b) => b.at.localeCompare(a.at));
  const rec = state.billing?.members[internalId];
  const plan = planWord(state, internalId, nowMs);
  const end = at(rec?.trialEndsAt);
  const pub = T.pubId(internalId);
  return {
    memberId: pub,
    name: state.profiles[internalId]?.displayName || m.name,
    email: m.email ?? null,
    plan,
    joined,
    lastActive: state.seen[internalId] ?? null,
    counted: !reasons.length,
    reasons,
    marked: !!state.testMarks?.[internalId],
    attention: report?.attention.find((r) => r.memberId === pub) ?? null,
    timeline: ev.slice(0, 12),
    credits: { earned, spent },
    trialDays: plan === "Trial" && Number.isFinite(end) && end > nowMs ? Math.ceil((end - nowMs) / DAY) : null,
    closed: !!state.closures?.[internalId],
  };
}

/* ---------- for admins ---------- */

function adminOf(seed: Seed, s: State, token: string | null, why = NOT_ADMIN_PORTAL): Member {
  const me = memberByToken(seed, token, s);
  if (!me || !isAdmin(me)) throw new ActionError(why);
  return me;
}

/** Every company's revenue and which facts are on file, for Data quality (counts only leave this file). In pieces, the thread given back between them. */
async function companyFacts(seed: Seed, s: State) {
  const g = await T.graphSliced(seed, s);
  const pause = T.pauseFor(s);
  const out: { revenue: string | null; fields: Record<string, boolean> }[] = [];
  let i = 0;
  for (const node of g.companies.values()) {
    if (pause && (++i & 1023) === 0) await pause();
    const fields: Record<string, boolean> = {};
    for (const k of ["industry", "employees", "revenue", "hq", "website", "linkedin", "sellsTo", "about"]) fields[k] = !!T.live(node, s, k);
    out.push({ revenue: T.live(node, s, "revenue") ?? null, fields });
  }
  return out;
}

const podsOn = () => process.env.RN_PODS === "1" || process.env.RN_PODS === "on";

/**
 * The report is kept with the committed state it was counted on for REPORT_KEEP_MS (and the seed, the admin list and the
 * pods switch it read), so an admin moving between the portal's tabs, or opening member after member, does not count
 * every member and company again. A change makes a new state, so a mark or any member's action is counted at once.
 */
const REPORT_KEEP_MS = 60_000;
type Kept = { seed: Seed; env: string; pods: boolean; at: number; p: Promise<PortalReport> };
const reportsKept = new WeakMap<State, Kept>();
let reportCounts = 0;
/** For the checks: how many times the portal's report was counted. */
export const portalReportStats = () => ({ counts: reportCounts });
async function reportOf(seed: Seed, s: State, nowMs: number): Promise<PortalReport> {
  const v3 = process.env.RN_ADMIN3 === "1";
  const env = `${process.env.RN_ADMIN_EMAILS || ""}${v3 ? " v3" : ""}`;
  const pods = podsOn();
  const committed = isCommittedState(s);
  const hit = committed ? reportsKept.get(s) : undefined;
  if (hit && hit.seed === seed && hit.env === env && hit.pods === pods && nowMs - hit.at < REPORT_KEEP_MS && nowMs >= hit.at) return hit.p;
  const p = (async () => {
    reportCounts++;
    const companies = await companyFacts(seed, s);
    const pause = T.pauseFor(s) ?? (() => new Promise<void>((f) => setImmediate(f)));
    await pause();
    const fresh = v3 ? await freshFor(seed, s, testAccountIds(seed.members, s), nowMs, pause) : undefined;
    return portalReportSliced(seed, s, nowMs, { companies, podsOn: pods, fresh }, pause);
  })();
  if (committed) {
    const entry = { seed, env, pods, at: nowMs, p };
    reportsKept.set(s, entry);
    p.catch(() => reportsKept.get(s) === entry && reportsKept.delete(s));
  }
  return p;
}

/** The portal's numbers, for an admin only. */
export async function portalFor(token: string | null, nowMs = Date.now()): Promise<PortalReport> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  adminOf(seed, s, token);
  return { ...(await reportOf(seed, s, nowMs)), early: earlyCases(s, new Set([...seed.members, ...s.members].filter(isAdmin).map((m) => m.id)), UNNAMED_MEMBER) };
}

/** One member, by public id, for an admin only. */
export async function detailFor(token: string | null, memberId: unknown, nowMs = Date.now()): Promise<MemberDetail> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  adminOf(seed, s, token);
  const want = String(memberId ?? "");
  const m = [...seed.members, ...s.members].find((x) => T.pubId(x.id) === want);
  if (!m) throw new ActionError("That member isn't on Merlin anymore.");
  return memberDetail(seed, s, m.id, nowMs, await reportOf(seed, s, nowMs))!;
}

/**
 * Mark or unmark an account as a test account (State.testMarks), for an admin only. Reversible: unmarking deletes the
 * mark. It changes the admin metrics alone: the account signs in, shows and is listed exactly as before.
 */
export async function setTestMark(token: string | null, memberId: unknown, mark: boolean, nowMs = Date.now()): Promise<MemberDetail> {
  const want = String(memberId ?? "");
  await T.mutate((s, seed) => {
    const me = adminOf(seed, s, token, NOT_ADMIN_MARK);
    const m = [...seed.members, ...s.members].find((x) => T.pubId(x.id) === want);
    if (!m) throw new ActionError("That member isn't on Merlin anymore.");
    if (mark) (s.testMarks ??= {})[m.id] = { at: new Date(nowMs).toISOString(), by: me.id };
    else if (s.testMarks?.[m.id]) {
      delete s.testMarks[m.id];
      if (!Object.keys(s.testMarks).length) delete s.testMarks;
    }
  });
  return detailFor(token, want, nowMs);
}
