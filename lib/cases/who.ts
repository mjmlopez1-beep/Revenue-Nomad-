/**
 * Whom the two-page case studies are for while RN_CASES=1. Two things have to be true of a member:
 *
 *   - Evidence Bank is open to them, not "Coming soon" (lib/soon.ts; an admin always has it)
 *   - Privacy 1.12, which says what Merlin does with a case study and that it keeps how many reviews a Revenue Nomad profile has, holds for
 *     them: they joined with it, or its day has come. 1.11, which held before, says Merlin does not take the reviews.
 *
 * An admin has them without the wait: the owner asked for it for the admins' own accounts (Dec 31, 2026). Until both are true a member is as
 * with the switch off. Only a test server (RN_SCAN_TEST=1) goes ahead of the version. Pure: lib/table.ts casesFor asks it, member by member.
 */
import { inForceFor } from "../policy/core";

export const CASES_SINCE = "1.12";
export interface CasesWho {
  admin: boolean;
  /** Evidence Bank is "Coming soon" for them. */
  soon: boolean;
  /** State.grow.agreed[id]. Only a policy they agreed to as they joined counts. */
  agreed?: { v: string; how: string };
}
export const casesOpen = (who: CasesWho, env: Record<string, string | undefined> = process.env, nowMs = Date.now()): boolean =>
  !who.soon && (who.admin || env.RN_SCAN_TEST === "1" || inForceFor(CASES_SINCE, who.agreed?.how === "join" ? who.agreed.v : undefined, nowMs));
