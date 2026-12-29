/**
 * "Let Merlin record what I do" (owner, Dec 23, 2026): from when a member's steps in Merlin may be recorded, and seen by
 * Revenue Nomad's admins as steps.
 *
 *   - A member who joined with Privacy 1.9 agreed to it as they joined (lib/policy/words.ts JOIN_AGREE): from then on.
 *   - Everyone else: from January 1, 2027, the day Privacy 1.12 starts (owner, Dec 29, 2026: no card, no 14 days). Nothing from
 *     before it. Until then their day is in Settings.
 *   - The switch off: nothing from that moment, whichever of the two they are, and what was recorded is deleted.
 *
 * Everything asks recordsNow, member by member. No Node imports: the pages, the server and the tests read it as it is.
 */
import { growOf, type GrowState } from "../growCore";
import { atLeast } from "./core";

/** The day it starts for a member who joined before STEPS_SINCE. Fixed by the owner: it does not move with the policy version. */
export const STEPS_DAY = "2027-01-01";
/** The version whose words say it. */
export const STEPS_SINCE = "1.9";

export interface StepsStore {
  /** Turned off, and when. */
  off?: Record<string, string>;
  /** Turned back on, and when: nothing from before that moment is kept. */
  back?: Record<string, string>;
}
type Has = { grow?: GrowState };

/** The middle of that day in UTC, so it is that day already in every state of the US. */
const startOf = (day: string) => Date.parse(`${day}T12:00:00Z`);
/** That day as the member's own calendar has it: "January 18", in the time zone of the page that asks. */
export const startWords = (day: string, year = false, timeZone?: string): string =>
  new Date(startOf(day)).toLocaleDateString("en-US", { month: "long", day: "numeric", ...(year ? { year: "numeric" } : {}), ...(timeZone ? { timeZone } : {}) });

/** Joined with a version that says it. */
export const joinedKnowing = (s: Has, id: string): boolean => {
  const a = s.grow?.agreed?.[id];
  return !!a && a.how === "join" && atLeast(a.v, STEPS_SINCE);
};
export const stepsOff = (s: Has, id: string): boolean => !!s.grow?.steps?.off?.[id];
/** Merlin may record this member's steps at this moment. The one question every writer and every reader of steps asks. */
export const recordsNow = (s: Has, id: string, nowMs: number): boolean => !stepsOff(s, id) && (joinedKnowing(s, id) || nowMs >= startOf(STEPS_DAY));

/** Nothing recorded before this moment is kept: when they turned it back on. 0: never off. */
export const stepsKeptFrom = (s: Has, id: string): number => Date.parse(s.grow?.steps?.back?.[id] ?? "") || 0;

/** Me.steps: the switch, and the day it starts when that is still to come. */
export interface MeSteps {
  on: boolean;
  /** Recording now. */
  now?: true;
  /** The day it starts, while that is still to come. */
  from?: string;
  /** The page tells the server the steps it sees (app/post/recorder.ts). */
  rec?: true;
}
export function stepsFor(s: Has, id: string, nowMs: number, storing = false): MeSteps {
  const on = !stepsOff(s, id);
  return {
    on,
    ...(recordsNow(s, id, nowMs) ? { now: true as const, ...(storing ? { rec: true as const } : {}) } : on ? { from: STEPS_DAY } : {}),
  };
}

const storeOf = (d: { grow?: GrowState }): StepsStore => (growOf(d).steps ??= {});
/** The switch, in a draft state. */
export function setSteps(d: Has, id: string, on: boolean, nowMs: number): void {
  const st = storeOf(d);
  if (on) {
    if (st.off?.[id]) (st.back ??= {})[id] = new Date(nowMs).toISOString();
    delete st.off?.[id];
  } else (st.off ??= {})[id] = new Date(nowMs).toISOString();
}
