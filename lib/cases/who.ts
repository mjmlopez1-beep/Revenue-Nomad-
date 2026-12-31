/**
 * Whom the two-page case studies are for while RN_CASES is on. Two things have to be true of a member:
 *
 *   - Evidence Bank is open to them, not "Coming soon" (lib/soon.ts; an admin always has it)
 *   - Privacy 1.12, which says what Merlin does with a case study and that it keeps how many reviews a Revenue Nomad profile has, holds for
 *     them: they joined with it, or its day has come. 1.11, which held before, says Merlin does not take the reviews.
 *
 * An admin has them without the wait: the owner asked for it for the admins' own accounts (Dec 31, 2026). So does a test member the owner made
 * (Admin, Test members), whom Evidence Bank is never "Coming soon" for either (lib/soon.ts). RN_CASES=owner: the owner and those test members
 * alone. Until both are true a member is as with the switch off. Only a test server (RN_SCAN_TEST=1) goes ahead of the version. Pure: lib/table.ts casesFor asks it, member by member.
 */
import { inForceFor } from "../policy/core";
import { switchSays } from "./flag";

export const CASES_SINCE = "1.12";
/** Privacy 1.14 is the first to say what a member's public pages do (lib/policy/uses.ts PUBLIC). */
export const PAGES_SINCE = "1.14";
export interface CasesWho {
  /** The owner themselves (lib/table.ts isOwner), or a test member the owner made. */
  owner?: boolean;
  ownersTest?: boolean;
  admin: boolean;
  /** Evidence Bank is "Coming soon" for them. */
  soon: boolean;
  /** State.grow.agreed[id]. Only a policy they agreed to as they joined counts. */
  agreed?: { v: string; how: string };
}
export const casesOpen = (who: CasesWho, env: Record<string, string | undefined> = process.env, nowMs = Date.now()): boolean =>
  !who.soon && (switchSays("RN_CASES", env) !== "owner" || !!who.owner || !!who.ownersTest) && (who.admin || !!who.ownersTest || env.RN_SCAN_TEST === "1" || inForceFor(CASES_SINCE, who.agreed?.how === "join" ? who.agreed.v : undefined, nowMs));
/**
 * Whose public pages Merlin may make and serve (RN_CASE_PAGES). Nobody's before Privacy 1.14 holds for them, the owner's own either: a page
 * is on the open web. A test member the owner made does not wait. With either switch at "owner", theirs alone: every other address is not
 * found. "Coming soon" is no part of it, so a page that is up stays up if Evidence Bank closes for a while; the member's own screens ask casesFor too.
 */
export const pagesOpen = (who: Pick<CasesWho, "owner" | "ownersTest" | "agreed">, env: Record<string, string | undefined> = process.env, nowMs = Date.now()): boolean => {
  const cases = switchSays("RN_CASES", env);
  const pages = switchSays("RN_CASE_PAGES", env);
  if (!cases || !pages || ((cases === "owner" || pages === "owner") && !who.owner && !who.ownersTest)) return false;
  return !!who.ownersTest || env.RN_SCAN_TEST === "1" || inForceFor(PAGES_SINCE, who.agreed?.how === "join" ? who.agreed.v : undefined, nowMs);
};

/**
 * Whose private links carry Merlin's own form (RN_CASE_TALK). Privacy up to 1.18 says a private page asks a reader for no address and that Talk opens
 * a booking page or an email, so nobody's before the version that says otherwise (lib/policy/uses119.ts) holds for them, whatever the switch says.
 * Until that version is out it is no one's but a test member's the owner made.
 */
export const TALK_SINCE = "1.19";
export const talkOpen = (who: Pick<CasesWho, "owner" | "ownersTest" | "agreed">, env: Record<string, string | undefined> = process.env, nowMs = Date.now()): boolean => {
  const v = switchSays("RN_CASE_TALK", env);
  if (!v || (v === "owner" && !who.owner && !who.ownersTest)) return false;
  return !!who.ownersTest || env.RN_SCAN_TEST === "1" || inForceFor(TALK_SINCE, who.agreed?.how === "join" ? who.agreed.v : undefined, nowMs);
};
