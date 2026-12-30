/**
 * Who the new way onto a member's own website is on for (RN_LOOK_SITE, lib/visitors/env.ts). Merlin opens the website, shows each visit and
 * counts them by day only for a member Privacy 1.16 holds for: they joined with it, or its 3 days are over. A test member the owner made
 * does not wait, nor does a suite's own server.
 */
import { inForceFor } from "../policy/core";
import { isOwner, isOwnersTest, tableInternals, type Member, type Seed, type State } from "../table";
import { aheadOfPolicy, lookSiteEnv } from "./env";

export const SITE_SINCE = "1.16";
/** Pure, for the suite. */
export const siteOpen = (who: { owner: boolean; ownersTest: boolean; agreed?: { v: string; how: string } }, env: Record<string, string | undefined> = process.env, nowMs?: number): boolean => {
  const on = lookSiteEnv(env);
  if (!on || (on === "owner" && !who.owner && !who.ownersTest)) return false;
  return who.ownersTest || aheadOfPolicy(env) || inForceFor(SITE_SINCE, who.agreed?.how === "join" ? who.agreed.v : undefined, nowMs);
};
export function siteFor(seed: Seed, s: State, member: string | Member): boolean {
  if (!lookSiteEnv()) return false;
  const m = typeof member === "string" ? tableInternals.memberIndex(seed, s).byId.get(member) : member;
  return !!m && siteOpen({ owner: isOwner(m), ownersTest: isOwnersTest(seed, s, m), agreed: s.grow?.agreed?.[m.id] });
}
