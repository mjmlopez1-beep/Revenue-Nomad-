/**
 * "Let Merlin record what I do" (owner, Dec 23, 2026): from when a member's steps in Merlin may be recorded, and seen by
 * Revenue Nomad's admins as steps.
 *
 *   - A member who joined with Privacy 1.9 agreed to it as they joined (lib/policy/words.ts JOIN_AGREE): from then on.
 *   - Everyone else: only 14 full days after Merlin's card about it was really on their screen (lib/policy/changes.ts). Never
 *     shown, never recorded. Their day is in Settings.
 *   - The switch off: nothing from that moment, whichever of the two they are, and what was recorded is deleted.
 *
 * Everything asks recordsNow, member by member. No Node imports: the pages, the server and the tests read it as it is.
 */
import { growOf, type GrowState } from "../growCore";
import { joinedWith, shownAt } from "./changes";

/** Full days between the card and the first step recorded. */
export const STEPS_NOTICE_DAYS = 14;
/** The version whose words say it. */
export const STEPS_SINCE = "1.9";

export interface StepsStore {
  /** Turned off, and when. */
  off?: Record<string, string>;
  /** Turned back on, and when: nothing from before that moment is kept. */
  back?: Record<string, string>;
}
type Has = { grow?: GrowState };

const DAY = 86_400_000;
/** The middle of that day in UTC, so it is that day already in every state of the US. */
const startOf = (day: string) => Date.parse(`${day}T12:00:00Z`);
/** The day for someone the card was shown to at this moment: never less than 14 full days away. */
export const dayFor = (shownMs: number): string => new Date(shownMs + STEPS_NOTICE_DAYS * DAY + DAY / 2).toISOString().slice(0, 10);

/** That day as the member's own calendar has it: "January 18", in the time zone of the page that asks. */
export const startWords = (day: string, year = false, timeZone?: string): string =>
  new Date(startOf(day)).toLocaleDateString("en-US", { month: "long", day: "numeric", ...(year ? { year: "numeric" } : {}), ...(timeZone ? { timeZone } : {}) });

/** Joined with a version that says it. */
export const joinedKnowing = (s: Has, id: string): boolean => joinedWith(s, id, STEPS_SINCE);
export const stepsOff = (s: Has, id: string): boolean => !!s.grow?.steps?.off?.[id];
/** The day it starts for a member from before, or null: they weren't shown the card yet. */
export function stepsDay(s: Has, id: string): string | null {
  const at = Date.parse(shownAt(s, id, "steps") ?? "");
  return at ? dayFor(at) : null;
}
/** Merlin may record this member's steps at this moment. The one question every writer and every reader of steps asks. */
export function recordsNow(s: Has, id: string, nowMs: number): boolean {
  if (stepsOff(s, id)) return false;
  if (joinedKnowing(s, id)) return true;
  const day = stepsDay(s, id);
  return !!day && nowMs >= startOf(day);
}

/** Nothing recorded before this moment is kept: when they turned it back on. 0: never off. */
export const stepsKeptFrom = (s: Has, id: string): number => Date.parse(s.grow?.steps?.back?.[id] ?? "") || 0;

/** Me.steps: the switch, and the day it starts when that is still to come. */
export interface MeSteps {
  on: boolean;
  /** Recording now. */
  now?: true;
  /** The day it starts. Absent with `now` too: they weren't shown the card yet. */
  from?: string;
  /** The page tells the server the steps it sees (app/post/recorder.ts). */
  rec?: true;
}
export function stepsFor(s: Has, id: string, nowMs: number, storing = false): MeSteps {
  const on = !stepsOff(s, id);
  const day = joinedKnowing(s, id) ? null : stepsDay(s, id);
  return {
    on,
    ...(recordsNow(s, id, nowMs) ? { now: true as const, ...(storing ? { rec: true as const } : {}) } : on && day ? { from: day } : {}),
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
