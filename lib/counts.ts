/**
 * The server's one function for each number a member sees on many screens (lib/countRules.ts says
 * what each counts and why). The app's lists carry these same counts (KnownView.count,
 * PathsView.known, WarmView.warmCount), the connector reads them here, and so do the emails: one
 * rule, one place it is worked out, one number everywhere.
 *
 *   peopleYouKnow    lib/paths knownTally, over everyone the member knows
 *   warmPaths        lib/paths/ways warmOf's count, over every company that fits
 *   companiesHiring  lib/countRules hiringOf, over the member's own view of the table
 *   seatsOnFile      lib/countRules seatsOf, over the member's own view of the table
 */
import { loadSeed, loadState, type Member } from "./table";
import { foundReady, knownTallySteps, pathsOn } from "./paths";
import { warmReady } from "./paths/ways";
import { memberView, type MemberView } from "./mcp/view";
import { runSliced } from "./radar/steps";
import { hiringOf, seatsOf, type HiringCount, type MemberCounts, type PeopleCount, type SeatCount, type WarmCount } from "./countRules";

/** People you know at companies on Merlin (null while ways in are off, RN_PATHS=off). */
export async function peopleYouKnow(member: Member, nowMs = Date.now()): Promise<PeopleCount | null> {
  if (!pathsOn()) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  await foundReady(seed, s, member, nowMs, true);
  return runSliced(knownTallySteps(seed, s, member, nowMs), "tally");
}

/** Companies with a warm way in, open and locked together (null while ways in are off). */
export async function warmPaths(member: Member, nowMs = Date.now()): Promise<WarmCount | null> {
  if (!pathsOn()) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return (await warmReady(seed, s, member, nowMs)).warmCount ?? null;
}

/** Companies hiring in the member's function now, with their open roles counted apart. */
export async function companiesHiring(member: Member, mv?: MemberView): Promise<HiringCount> {
  const v = mv ?? (await memberView(member));
  return hiringOf(v.infos, { function: v.view.me?.function ?? null, icp: v.view.me?.icp ?? null, ui3Hidden: v.view.me?.ui3Hidden ?? null, clients: v.view.me?.clients ?? null });
}

/** Seat records on file in the member's table. */
export async function seatsOnFile(member: Member, mv?: MemberView): Promise<SeatCount> {
  const v = mv ?? (await memberView(member));
  return seatsOf(v.infos);
}

/** All four, for the connector and the emails. */
export async function memberCounts(member: Member, nowMs = Date.now(), mv?: MemberView): Promise<MemberCounts> {
  const v = mv ?? (await memberView(member));
  const [people, warm] = await Promise.all([peopleYouKnow(member, nowMs), warmPaths(member, nowMs)]);
  return { people, warm, hiring: await companiesHiring(member, v), seats: await seatsOnFile(member, v) };
}
