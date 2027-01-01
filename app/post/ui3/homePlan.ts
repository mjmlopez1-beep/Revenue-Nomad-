/**
 * Which Home a member sees (owner, Dec 22, 2026: no gate after set-up). Pure: scripts/test-onboard-unified.mts walks every step through it.
 *
 *   true    set-up is still open: Home leads with the path (EarlyHome).
 *   false   the daily loop (HomeLoop.tsx), from the moment set-up is done: "3 companies to target today". Connect Slack and every
 *           later step wait in the loop's one closed row, "3 of 11 done", which opens to the full list.
 */
import type { Journey, JourneyKey } from "../journey";
import { isSetupKey } from "../journey";

export interface HomePlanIn {
  /** The path's next step (journey.next.key), or null when every step is done. */
  next: JourneyKey | null;
  /** The trial ended into Free: its own card holds Home (AfterTrial.tsx). */
  afterTrial?: boolean;
  /** A company is in their pipeline: the next step is that company. */
  target?: boolean;
  /** Not now to Finish set-up on Home (RN_LOOK_HOME): the daily loop has the page from then on. */
  off?: boolean;
}

/** The pipeline step is done: the member has, or had, a company in their pipeline. */
export const hasTarget = (j: Pick<Journey, "steps">): boolean => j.steps.some((s) => s.key === "pipeline" && s.done);

export const pathLeads = ({ next, afterTrial, target, off }: HomePlanIn): boolean => !afterTrial && !target && !off && !!next && isSetupKey(next);
