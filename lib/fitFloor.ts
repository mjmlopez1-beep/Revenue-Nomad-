/**
 * The minimum fit for Merlin's first recommendations and the "hiring in your ideal client" count (owner request, Dec 21,
 * 2026: a company where 3 of the 8 parts asked were on file ranked like a match). A part not on file is never a match, so
 * the floor scales with how much of the company's ideal-client data is known:
 *
 *   no part on file says no (crystalFits), and at least half of the parts the member asked are on file and match, and
 *   at least two of them (one when the member asked for only one part).
 *
 * With no ideal client set there is nothing to check: every company passes. Pure, client safe.
 */
import { crystalFits, icpIsBlank, practiceFit, type FitFacts } from "./idealClient";
import type { Icp } from "./tableTypes";

export function minFitOk(icp: Icp | null | undefined, facts: FitFacts): boolean {
  if (icpIsBlank(icp)) return true;
  if (!crystalFits(icp, facts)) return false;
  const p = practiceFit(icp, facts);
  return p.matched * 2 >= p.asked && p.matched >= Math.min(2, p.asked);
}
