/**
 * Whose Google Drive is on (RN_GDRIVE, "owner" or "1"), member by member. Two things have to be true:
 *
 *   - the switch is on for them: "1" for everyone, "owner" for the owner's own account on their own pages (lib/ownerFirst.ts)
 *   - Privacy 1.13, which says what Merlin does with a picked file, is for them: they joined with it, or its day has come. Nobody
 *     who joined before it can use Drive before that day, whatever the switch says.
 *
 * Letting go of Drive (disconnect of Google, access taken back, the account closed) asks neither.
 */
import type { GrowState } from "../growCore";
import { byTheirRules } from "../ownerFirst";
import { atLeast } from "../policy/core";
import { driveOn } from "./types";

/** The version whose words say it, and the day it starts for members who joined before. A later version moves neither. */
export const DRIVE_SINCE = "1.13";
export const DRIVE_DAY = "2027-01-01";
/** The middle of that day in UTC, as for steps (lib/policy/steps.ts): it is that day already in every state of the US. */
const FROM = Date.parse(`${DRIVE_DAY}T12:00:00Z`);

export const driveApplies = (s: { grow?: GrowState }, id: string, nowMs: number): boolean => {
  const a = s.grow?.agreed?.[id];
  return nowMs >= FROM || (a?.how === "join" && atLeast(a.v, DRIVE_SINCE));
};
/** On this member's pages. `owner`: lib/table.ts isOwner, false while they see Merlin as a member. */
export const driveFor = (s: { grow?: GrowState }, id: string, owner: boolean, nowMs: number): boolean => byTheirRules(id, owner, driveOn) && driveApplies(s, id, nowMs);
