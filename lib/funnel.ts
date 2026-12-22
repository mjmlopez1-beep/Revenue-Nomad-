/**
 * Usage and data freshness for Pilot metrics' Health (AdminStats.usageFunnel, AdminStats.freshness).
 * Counts and dates only: never a name, an email, a company or who did what. Pure: the state, the
 * visit counts and the time come in, so tests check exact numbers on a made-up state.
 *
 * The usage funnel, for the last 7 days, the last 30 days and all time (a window is whole UTC days,
 * today included):
 *  - Visits: public page views counted per UTC day on the server (lib/visits.ts). Daily totals only.
 *  - Sign-ups: members who joined in the window (State.members). Every step below counts these members.
 *  - Opened a company: at least one company record opened (State.firstOpen), or a company opened in
 *    the trial (State.planOpens), unlocked (a ledger unlock of a company) or opened while locked
 *    (State.lockedViews).
 *  - Added to the pipeline: of those who opened a company, members with a deal in Your pipeline.
 *  - Started a trial, and of those, on a paid plan now.
 *  - Active on 2 or more days (State.visitDays, or two UTC days with anything the state keeps a time
 *    for, lib/health.ts activityTimes), and active in the last 7 days.
 *
 * Freshness: the newest and oldest dated fact, the share of companies with a fact from the last 90
 * days, and the open roles with the newest posting date.
 */
import { ledgerOf } from "./ledger";
import type { State } from "./table";
import { planOf } from "./plan";
import { peek } from "./cow";
import { activityTimes } from "./health";

const DAY = 24 * 60 * 60 * 1000;

export type FunnelWindow = "d7" | "d30" | "all";
export const FUNNEL_WINDOWS: { key: FunnelWindow; label: string; days: number | null }[] = [
  { key: "d7", label: "Last 7 days", days: 7 },
  { key: "d30", label: "Last 30 days", days: 30 },
  { key: "all", label: "All time", days: null },
];

export type FunnelStep = "visits" | "signups" | "opened" | "pipeline" | "trial" | "paid" | "days2" | "active7";
export interface FunnelRow {
  key: FunnelStep;
  label: string;
  /** The step this one is a share of, or null (Visits). */
  of: FunnelStep | null;
  n: Record<FunnelWindow, number>;
}
export interface UsageFunnel {
  /** The first UTC day of each window (null: all time). */
  from: Record<FunnelWindow, string | null>;
  rows: FunnelRow[];
}

export interface FunnelInput {
  s: State;
  nowMs: number;
  /** A member still on Merlin. */
  isMember: (id: string) => boolean;
  /** Visit counts by UTC day (lib/visits.ts readVisits().days). */
  visits: Record<string, number>;
}

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** The first UTC day of a window of `days` whole days that ends today. */
export const windowFrom = (nowMs: number, days: number) => dayOf(nowMs - (days - 1) * DAY);

/** Members who opened a company, by any record the state keeps of it. */
export function openedMembers(s: State): Set<string> {
  const out = new Set<string>(Object.keys(s.firstOpen ?? {}));
  for (const [id, cos] of Object.entries(s.planOpens ?? {})) if (Object.keys(cos ?? {}).length) out.add(id);
  for (const l of ledgerOf(s)) if (l.reason === "unlock" && !l.undone && l.ref.endsWith(".identity")) out.add(l.memberId);
  for (const v of s.lockedViews ?? []) out.add(v.memberId);
  return out;
}

export function usageFunnel(o: FunnelInput): UsageFunnel {
  const { s, nowMs } = o;
  const today = dayOf(nowMs);
  const from: Record<FunnelWindow, string | null> = { d7: windowFrom(nowMs, 7), d30: windowFrom(nowMs, 30), all: null };
  const inWindow = (w: FunnelWindow, day: string) => day <= today && (from[w] === null || day >= from[w]!);

  const opened = openedMembers(s);
  const times = activityTimes(s);
  const since7 = Date.parse(`${from.d7}T00:00:00.000Z`);
  const daysOf = (id: string) => {
    const set = new Set((times.get(id) ?? []).map(dayOf));
    return Math.max(set.size, s.visitDays?.[id]?.n ?? 0);
  };
  const active7 = (id: string) => (times.get(id) ?? []).some((t) => t >= since7 && t <= nowMs) || (s.visitDays?.[id]?.last ?? "") >= from.d7!;
  const pipelines = s.pipeline ?? {};
  const billing = s.billing?.members ?? {};
  const trial = (id: string) => !!(billing[id]?.trialStartedAt || billing[id]?.trialEndsAt);

  const members = s.members.filter((m) => o.isMember(m.id) && Number.isFinite(Date.parse(m.at)));
  const steps: { key: FunnelStep; label: string; of: FunnelStep | null; ok?: (id: string) => boolean }[] = [
    { key: "visits", label: "Visits", of: null },
    { key: "signups", label: "Sign-ups", of: "visits", ok: () => true },
    { key: "opened", label: "Opened a company", of: "signups", ok: (id) => opened.has(id) },
    { key: "pipeline", label: "Added to the pipeline", of: "opened", ok: (id) => opened.has(id) && !!pipelines[id]?.entries?.length },
    { key: "trial", label: "Started a trial", of: "signups", ok: trial },
    { key: "paid", label: "On a paid plan", of: "trial", ok: (id) => trial(id) && !!billing[id]?.paidSince && planOf(billing[id], nowMs) === "pro" },
    { key: "days2", label: "Active on 2 or more days", of: "signups", ok: (id) => daysOf(id) >= 2 },
    { key: "active7", label: "Active in the last 7 days", of: "signups", ok: active7 },
  ];
  const rows: FunnelRow[] = steps.map((st) => {
    const n = { d7: 0, d30: 0, all: 0 } as Record<FunnelWindow, number>;
    for (const w of FUNNEL_WINDOWS) {
      if (st.key === "visits") {
        for (const [day, c] of Object.entries(o.visits)) if (inWindow(w.key, day)) n[w.key] += c;
      } else n[w.key] = members.filter((m) => inWindow(w.key, m.at.slice(0, 10)) && st.ok!(m.id)).length;
    }
    return { key: st.key, label: st.label, of: st.of, n };
  });
  return { from, rows };
}

/* ---------- data freshness ---------- */

export interface Freshness {
  /** Facts on file with a date. */
  facts: number;
  newest: string | null;
  oldest: string | null;
  companies: number;
  /** Companies with at least one fact dated in the last 90 days. */
  fresh90: number;
  openRoles: number;
  /** The newest posting date among open roles (when it was posted, else when it was first seen). */
  newestPosting: string | null;
}

export interface FreshnessInput {
  nowMs: number;
  /** Every company on the table, by internal id. */
  companies: Iterable<string>;
  /** Every dated fact, with the company it is at (null: none found). */
  facts: { companyId: string | null; at: string }[];
  /** The posting date of every open role. */
  openRoles: { posted: string | null }[];
}

export function freshness(o: FreshnessInput): Freshness {
  const cutoff = o.nowMs - 90 * DAY;
  const ids = new Set(o.companies);
  const fresh = new Set<string>();
  let facts = 0;
  let newest = -Infinity;
  let oldest = Infinity;
  for (const f of o.facts) {
    const t = Date.parse(f.at);
    if (!Number.isFinite(t) || t > o.nowMs) continue;
    facts++;
    if (t > newest) newest = t;
    if (t < oldest) oldest = t;
    if (t >= cutoff && f.companyId && ids.has(f.companyId)) fresh.add(f.companyId);
  }
  let posted = -Infinity;
  for (const r of o.openRoles) {
    const t = r.posted ? Date.parse(r.posted) : NaN;
    if (Number.isFinite(t) && t <= o.nowMs && t > posted) posted = t;
  }
  const iso = (t: number) => (Number.isFinite(t) ? new Date(t).toISOString() : null);
  return { facts, newest: iso(newest), oldest: iso(oldest), companies: ids.size, fresh90: fresh.size, openRoles: o.openRoles.length, newestPosting: iso(posted) };
}
