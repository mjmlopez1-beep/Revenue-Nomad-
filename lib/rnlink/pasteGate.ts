/**
 * Who a pasted Revenue Nomad profile link opens for in set-up (RN_PROFILE_LINK, off; ./pasted.ts). Pure, so lib/table.ts can ask.
 *
 * The Privacy Policy says it from LINE_SINCE. Until that version is out, and has started for this member, the switch does nothing.
 * A test member the owner made doesn't wait for the start. Only a test server (RN_SCAN_TEST=1) goes ahead of the version.
 */
import { POLICY, atLeast, policyStarted } from "../policy/core";

export const LINE_SINCE = "1.16";
export const rnPasteOn = (env: Record<string, string | undefined> = process.env): boolean => env.RN_PROFILE_LINK === "1" && (env.RN_SCAN_TEST === "1" || atLeast(POLICY.version, LINE_SINCE));
export const rnPasteFor = (who: { agreed?: string; ownersTest: boolean }, env: Record<string, string | undefined> = process.env, today?: string): boolean =>
  rnPasteOn(env) && (env.RN_SCAN_TEST === "1" || who.ownersTest || atLeast(who.agreed, LINE_SINCE) || policyStarted(today));
