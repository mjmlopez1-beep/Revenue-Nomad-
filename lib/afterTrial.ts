/**
 * After the trial: each member whose trial ended without a paid plan is sorted into one lane, so
 * Home's journey card asks for the next thing that fits what they did in the trial. Pure: the state
 * comes in, nothing is stored, no clock of its own. Read by lib/table.ts planView (Me.plan.afterTrial)
 * and lib/health.ts (Admin Health counts, never names).
 *
 *   aha      found warm paths (their network is connected) AND drafted a note to a target.
 *   halfway  built a pipeline (a company on their target list) but never connected a network
 *            (Google, or their LinkedIn connections or a contacts file).
 *   gave     added seats or facts in the trial.
 *   quiet    anything else, or they said they aren't looking for a client (Profile.looking false,
 *            the same "notLooking" the trial emails read).
 *
 * The first lane in that order that applies wins. Every input is something Merlin already keeps:
 * the journey's done states (lib/table.ts startedOf reads the same fields) and the trial's own
 * counts (lib/billing/emails.ts valueCounts).
 */
import type { State } from "./table";
import { valueCounts } from "./billing/emails";
import { planOf, type PlanRecord } from "./plan";

export type AfterTrialLane = "aha" | "halfway" | "gave" | "quiet";
/** The lanes in the order they are tried: the first that applies wins. */
export const LANES: readonly AfterTrialLane[] = ["aha", "halfway", "gave", "quiet"];

/** What a lane is decided from. Each is a yes or no Merlin already keeps. */
export interface LaneFacts {
  /** Their network is connected: Google, or their LinkedIn connections or a contacts file. Warm paths come from it. */
  network: boolean;
  /** A note drafted to a person, or one sent (a deal at Sent, an invite, a conversation). */
  drafted: boolean;
  /** A company on their target list (any stage). */
  pipeline: boolean;
  /** Seats or facts they added in the trial. */
  gave: boolean;
  /** "Not now" to "Are you looking for a new client?". */
  notLooking: boolean;
}

/** The lane for these facts, first match in LANES order. */
export function laneOf(f: LaneFacts): AfterTrialLane {
  if (f.network && f.drafted) return "aha";
  if (f.pipeline && !f.network) return "halfway";
  if (f.gave) return "gave";
  return "quiet";
}

type LaneState = Pick<State, "ledger" | "profiles" | "engagements" | "seatInvites" | "conversations" | "pipeline" | "network" | "personDrafts" | "billing">;

/** The journey's done states for the lane (the same reads as lib/table.ts startedOf). */
export function laneFacts(s: LaneState, memberId: string): LaneFacts {
  const rec = s.billing?.members?.[memberId];
  const from = Date.parse(rec?.trialStartedAt ?? "");
  const to = Date.parse(rec?.trialEndsAt ?? "");
  const inTrial = (iso?: string) => {
    const t = Date.parse(iso ?? "");
    return Number.isFinite(t) && Number.isFinite(from) && t >= from && (!Number.isFinite(to) || t < to);
  };
  const entries = s.pipeline?.[memberId]?.entries ?? [];
  const note = entries.some((e) => !!e.dates?.sent) || (s.seatInvites ?? []).some((x) => x.by === memberId) || (s.conversations ?? []).some((c) => c.a === memberId);
  const net = s.network?.[memberId];
  const files = (s as LaneState & { paths?: Record<string, { linkedin?: unknown; csv?: unknown }> }).paths?.[memberId];
  const gave =
    s.ledger.some((l) => l.memberId === memberId && l.reason === "fill" && !l.undone && !l.ref.startsWith("bench.") && inTrial(l.at)) ||
    s.engagements.some((e) => e.by === memberId && inTrial(e.at));
  return {
    network: !!net?.google || !!net?.gmail || !!files?.linkedin || !!files?.csv,
    drafted: Object.keys(s.personDrafts?.[memberId] ?? {}).length > 0 || note,
    pipeline: entries.length > 0,
    gave,
    notLooking: s.profiles[memberId]?.looking === false,
  };
}

/**
 * The trial ended without a paid plan and the member is on Free now (never paid, nothing paused or
 * cancelled from a paid plan). Only these members get a lane.
 */
export function trialOver(rec: PlanRecord | undefined, nowMs: number): boolean {
  if (!rec?.trialStartedAt || !rec.trialEndsAt || rec.paidSince || rec.subscriptionId) return false;
  return Date.parse(rec.trialEndsAt) <= nowMs && planOf(rec, nowMs) === "free";
}

/** The member's lane, or null when the trial hasn't ended into Free. */
export function afterTrialLane(s: LaneState, memberId: string, nowMs: number): AfterTrialLane | null {
  if (!trialOver(s.billing?.members?.[memberId], nowMs)) return null;
  return laneOf(laneFacts(s, memberId));
}

/** What the Pro card shows: the member's own trial in counts. Only real counts, zero where nothing happened. */
export interface TrialNumbers {
  /** Companies they opened free in the trial. */
  opened: number;
  /** Notes that went out (deals that reached Sent). */
  notes: number;
  /** Conversations they opened. */
  conversations: number;
}

export function trialNumbers(s: LaneState, memberId: string): TrialNumbers {
  const rec = s.billing?.members?.[memberId];
  if (!rec?.trialStartedAt || !rec.trialEndsAt) return { opened: 0, notes: 0, conversations: 0 };
  const v = valueCounts(s as Parameters<typeof valueCounts>[0], null, null, memberId, rec.trialStartedAt, rec.trialEndsAt);
  return { opened: v.companiesFree ?? 0, notes: v.notes ?? 0, conversations: v.conversations };
}

/** Admin Health: members in each lane. Counts only, never who. */
export function laneCounts(s: LaneState & Pick<State, "members">, nowMs: number, isMember: (id: string) => boolean): Record<AfterTrialLane, number> {
  const out: Record<AfterTrialLane, number> = { aha: 0, halfway: 0, gave: 0, quiet: 0 };
  for (const id of Object.keys(s.billing?.members ?? {})) {
    if (!isMember(id)) continue;
    const lane = afterTrialLane(s, id, nowMs);
    if (lane) out[lane]++;
  }
  return out;
}

/* ---------- words ---------- */

/** The earning card's lead: what a fact is worth, said once. */
export const EARN_LEAD = "Add a fact, earn a credit";
/** The locked pair's one line (Free, a company that fits their ideal client). */
export const LOCKED_LINE = "Pro opens every company, no credits.";
export const LOCKED_PRO = "Open every company with Pro";
/** The confirm queue: its title, and the cap said at the moment it applies. */
export const CONFIRM_TITLE = "Confirm what you know";
export const capWords = (cap: number) => `You've earned ${cap} credits today. More tomorrow.`;
