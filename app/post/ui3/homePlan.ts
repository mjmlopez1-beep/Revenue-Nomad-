/**
 * Home's first screens worked out once (owner, Dec 21, 2026, mockups A2, A3, D2 and B1), so one lime "next" is on the page
 * at every step and the network ask shows once. Pure: scripts/test-onboard-unified.mts walks every step through it.
 *
 *   early    the path's next step comes before Move it to your target pipeline (set-up, Connect Slack, network, invite,
 *            explore): Home leads with the picks and the path, and the rest of Home waits behind "More of Home opens as
 *            you go" until its step.
 *   picks    D2: Merlin's first three (lib/firstThree.ts, through Today's moves), each with its reason, Save and Follow.
 *            Only once set-up is saved and step 4 is behind the member, never padded.
 *   net ask  the network step, asked once: on the first saved pick (else the first pick) while there are picks, its button
 *            the page's one lime, the path card then a plain list (no second Connect your network). With no picks, the
 *            path card's step holds it.
 *   funnel   B1, from the pipeline step on.
 */
import type { JourneyKey } from "../journey";
import { JOURNEY_ORDER, isSetupKey } from "../journey";

export interface HomePlanIn {
  /** The path's next step (journey.next.key), or null when every step is done. */
  next: JourneyKey | null;
  /** Picks Merlin has today (the first three that pass; Free: its one). */
  picks: number;
  /** The trial ended into Free: its own card holds Home (AfterTrial.tsx). */
  afterTrial?: boolean;
}
export type HomeLime = "pick-net" | "path" | "none";
export interface HomePlan {
  early: boolean;
  picksOn: boolean;
  netOnPick: boolean;
  /** "step": A2's dark step card with its button; "list": D2's list of steps, no button (the lime is elsewhere). */
  pathMode: "step" | "list";
  lime: HomeLime;
  funnel: boolean;
  /** Your map (GrowTile) on the first screen: once the network step is behind the member. */
  mapOn: boolean;
  /** "More of Home opens as you go": what waits, and the step that opens it. */
  shut: { what: string; after: JourneyKey }[];
}

const at = (k: JourneyKey | null) => (k ? JOURNEY_ORDER.indexOf(k) : JOURNEY_ORDER.length);

export function homePlan({ next, picks, afterTrial }: HomePlanIn): HomePlan {
  const early = !afterTrial && !!next && at(next) < at("pipeline");
  const picksOn = early && picks > 0 && !isSetupKey(next!) && next !== "slack";
  const netOnPick = picksOn && next === "network";
  const mapOn = early && at(next) > at("network");
  // Only what still waits: a thing whose step is behind the member is on the page, not in the list.
  const shut: HomePlan["shut"] = early
    ? ([
        { what: "Your map", after: "network" },
        { what: "Warm Paths", after: "pipeline" },
        { what: "Your first move", after: "pipeline" },
        { what: "Today's moves", after: "pipeline" },
      ] as HomePlan["shut"]).filter((x) => at(x.after) >= at(next))
    : [];
  return {
    early,
    picksOn,
    netOnPick,
    pathMode: netOnPick ? "list" : "step",
    lime: afterTrial ? "none" : netOnPick ? "pick-net" : next ? "path" : "none",
    funnel: !afterTrial && at(next) >= at("pipeline"),
    mapOn,
    shut,
  };
}
