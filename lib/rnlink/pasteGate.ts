/**
 * Who a pasted Revenue Nomad profile link opens for in set-up (RN_PROFILE_LINK, off; ./pasted.ts). Pure, so lib/table.ts can ask.
 *
 * The Privacy Policy says it from LINE_SINCE. Until that version is out, and has started for this member, the switch does nothing.
 * It starts at noon UTC on its day (../policy/core.ts startsAt), as Drive and steps do, so never on the day before anywhere in the US.
 * Only a policy they agreed to as they joined counts, as for Drive (../gdrive/who.ts): turning on names in pods keeps the version of
 * that day too (../policy/agree.ts "switch"), and is a yes to names alone.
 * A test member the owner made doesn't wait for the start. Only a test server (RN_SCAN_TEST=1) goes ahead of the version.
 */
import { POLICY, atLeast, inForceFor } from "../policy/core";

export const LINE_SINCE = "1.16";
export const rnPasteOn = (env: Record<string, string | undefined> = process.env): boolean => env.RN_PROFILE_LINK === "1" && (env.RN_SCAN_TEST === "1" || atLeast(POLICY.version, LINE_SINCE));
export const rnPasteFor = (who: { agreed?: { v: string; how: string }; ownersTest: boolean }, env: Record<string, string | undefined> = process.env, nowMs = Date.now()): boolean =>
  rnPasteOn(env) && (env.RN_SCAN_TEST === "1" || who.ownersTest || inForceFor(LINE_SINCE, who.agreed?.how === "join" ? who.agreed.v : undefined, nowMs));
