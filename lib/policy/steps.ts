/**
 * "Let Merlin record what I do" (owner, Dec 23, 2026): from when a member's steps in Merlin may be recorded, and seen by
 * Revenue Nomad's admins as steps.
 *
 *   - A member who joined with Privacy 1.9 agreed to it as they joined (lib/policy/words.ts JOIN_AGREE): from then on.
 *   - Everyone else: only after Merlin's email about it reached them, and from the later of STEPS_START and 14 days after
 *     that email. No email, no recording. The day is written in the email, on the card and in Settings, and never moves earlier.
 *   - The switch off: nothing from that moment, whichever of the two they are, and what was recorded is deleted.
 *
 * Everything asks recordsNow, member by member. No Node imports: the pages, the server and the tests read it as it is.
 */
import { growOf, type GrowState } from "../growCore";
import { atLeast } from "./core";

/** The one date: recording starts for no member from before 1.9 earlier than this. */
export const STEPS_START = "2027-01-18";
/** ...and never sooner than this many days after the email to them. */
export const STEPS_NOTICE_DAYS = 14;
/** The version whose words say it. */
export const STEPS_SINCE = "1.9";

export interface StepsTold {
  /** When Merlin set out to email them, and the day the email names. */
  at: string;
  day: string;
  /** The email went out. Without it nothing counts: they were not told. */
  ok?: true;
}
export interface StepsStore {
  /** Turned off, and when. */
  off?: Record<string, string>;
  told?: Record<string, StepsTold>;
  /** Closed the card on Home. */
  seen?: Record<string, string>;
}
type Has = { grow?: GrowState };

const DAY = 86_400_000;
/** The middle of that day in UTC, so it is that day already in every state of the US. */
const startOf = (day: string) => Date.parse(`${day}T12:00:00Z`);
/** The first day an email sent now can name: never before STEPS_START, never less than 14 full days away. */
export function dayFor(nowMs: number): string {
  const soonest = new Date(nowMs + STEPS_NOTICE_DAYS * DAY + DAY / 2).toISOString().slice(0, 10);
  return soonest > STEPS_START ? soonest : STEPS_START;
}

/** Joined with a version that says it. */
export const joinedKnowing = (s: Has, id: string): boolean => {
  const a = s.grow?.agreed?.[id];
  return !!a && a.how === "join" && atLeast(a.v, STEPS_SINCE);
};
export const stepsOff = (s: Has, id: string): boolean => !!s.grow?.steps?.off?.[id];
/** The day it starts for a member from before, or null: they weren't told yet. */
export function stepsDay(s: Has, id: string): string | null {
  const t = s.grow?.steps?.told?.[id];
  if (!t?.ok) return null;
  // Whatever is on file, 14 days after the email and the one date both still hold.
  const least = dayFor(Date.parse(t.at));
  return t.day > least ? t.day : least;
}
/** Merlin may record this member's steps at this moment. The one question every writer and every reader of steps asks. */
export function recordsNow(s: Has, id: string, nowMs: number): boolean {
  if (stepsOff(s, id)) return false;
  if (joinedKnowing(s, id)) return true;
  const day = stepsDay(s, id);
  return !!day && nowMs >= startOf(day);
}

/** Me.steps: the switch, the day it starts when that is still to come, and whether Home has the card. */
export interface MeSteps {
  on: boolean;
  /** Recording now. */
  now?: true;
  /** The day it starts. Absent with `now` too: Merlin hasn't written to them yet. */
  from?: string;
  card?: true;
}
export function stepsFor(s: Has, id: string, nowMs: number): MeSteps {
  const on = !stepsOff(s, id);
  const day = joinedKnowing(s, id) ? null : stepsDay(s, id);
  return {
    on,
    ...(recordsNow(s, id, nowMs) ? { now: true as const } : on && day ? { from: day } : {}),
    ...(on && day && !s.grow?.steps?.seen?.[id] ? { card: true as const } : {}),
  };
}

const storeOf = (d: { grow?: GrowState }): StepsStore => (growOf(d).steps ??= {});
/** The switch, in a draft state. Off takes the card away too: they answered. */
export function setSteps(d: Has, id: string, on: boolean, nowMs: number): void {
  const st = storeOf(d);
  if (on) delete st.off?.[id];
  else {
    (st.off ??= {})[id] = new Date(nowMs).toISOString();
    seeSteps(d, id, nowMs);
  }
}
export function seeSteps(d: Has, id: string, nowMs: number): void {
  (storeOf(d).seen ??= {})[id] ??= new Date(nowMs).toISOString();
}
