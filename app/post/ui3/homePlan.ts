/**
 * Home's first screens worked out once (owner, Dec 21, 2026, mockups A2, A3, D2 and B1), so one lime "next" is on the page
 * at every step and the network ask shows once. Pure: scripts/test-onboard-unified.mts walks every step through it.
 *
 *   early    the path's next step comes before Move it to your target pipeline (set-up, Connect Slack; network, invite and
 *            explore on a day with no company to target): Home leads with the path, and the rest of Home waits behind "More of Home opens as
 *            you go" until its step.
 *   after    Home is the daily loop (HomeLoop.tsx), `early` false: once the member has a target, whatever order the steps
 *            were done in; from the pipeline step on; and, set-up saved and step 4 behind them, the day it has a company to
 *            target (Dec 22, 2026: "3 companies to target today", Add to targets, in place of Save and Follow cards). The
 *            path is then the loop's one quiet row.
 */
import type { Journey, JourneyKey } from "../journey";
import { JOURNEY_ORDER, isSetupKey } from "../journey";

export interface HomePlanIn {
  /** The path's next step (journey.next.key), or null when every step is done. */
  next: JourneyKey | null;
  /** Companies the day has to target (Home's own list; Free: its one). Null: not read yet. */
  picks: number | null;
  /** The trial ended into Free: its own card holds Home (AfterTrial.tsx). */
  afterTrial?: boolean;
  /** A company is in their pipeline: the next step is that company, never "after step 8". */
  target?: boolean;
  /** They came in by one tap: Connect Slack doesn't hold the day back. */
  fast?: boolean;
}
export interface HomePlan {
  early: boolean;
  /** Your map (GrowTile) on the first screen: once the network step is behind the member. */
  mapOn: boolean;
  /** "More of Home opens as you go": what waits, and the step that opens it. */
  shut: { what: string; after: JourneyKey }[];
}

const at = (k: JourneyKey | null) => (k ? JOURNEY_ORDER.indexOf(k) : JOURNEY_ORDER.length);

/** The pipeline step is done: the member has, or had, a company in their pipeline. */
export const hasTarget = (j: Pick<Journey, "steps">): boolean => j.steps.some((s) => s.key === "pipeline" && s.done);

export function homePlan({ next, picks, afterTrial, target, fast }: HomePlanIn): HomePlan {
  const day = picks !== 0 && !!next && !isSetupKey(next) && (next !== "slack" || !!fast);
  const early = !afterTrial && !target && !day && !!next && at(next) < at("pipeline");
  const mapOn = early && at(next) > at("network");
  // With a company to target, the day opens as soon as step 4 is behind the member; with none, after they explore one.
  const opens: JourneyKey = picks === 0 ? "explore" : "slack";
  // Only what still waits: a thing whose step is behind the member is on the page, not in the list.
  const shut: HomePlan["shut"] = early
    ? ([
        ...(picks === 0 ? [{ what: "Your map", after: "network" }] : []),
        { what: "Who to target today", after: opens },
        { what: "Your targets", after: opens },
        { what: "Your pipeline", after: opens },
      ] as HomePlan["shut"]).filter((x) => at(x.after) >= at(next))
    : [];
  return {
    early,
    mapOn,
    shut,
  };
}
