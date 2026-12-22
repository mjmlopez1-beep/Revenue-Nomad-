/**
 * How fresh a kept answer must be (owner's delegate, 2026-12-13, perf3):
 *
 *  1. A member's own change shows in their own views at once (lib/readShare.ts lastWrite: an answer begun before it is
 *     never served again).
 *  2. Another member's change may reach a member up to STALE_MS late. A member's table, Warm paths and way in are kept
 *     per member with the state version they were worked out on; while the first change after that version is under
 *     STALE_MS old, the kept answer is served and a new one is worked out in the background, once per member at a time.
 *  3. Never for what gates privacy or money: a change to any of the parts lib/table.ts forcedBy names (a plan, an
 *     unlock, a credit, a block, an opt-out, a hidden name, where a company or a seat holder is) marks the members it
 *     reaches (or everyone) at its version, and no answer worked out on an older version is served to them again.
 *
 * Server memory only, one process. Nothing here reads the state: lib/table.ts tells it about each commit.
 */

/** The most another member's change may be late in a member's views. */
export const STALE_MS = 3000;

/** When each recent commit landed, by its version (lib/table.ts stateVersion). */
const commitAt = new Map<number, number>();
const KEEP_COMMITS = 4096;
let latest = 0;

/** The last commit that changed something a page of someone else could show. */
let loud = 0;
/** Told of each such commit (lib/targetsPage.ts works recent members' lists out again before they ask). Must not throw or wait. */
let told: (() => void) | null = null;
export const onLoudCommit = (f: typeof told): void => void (told = f);
/**
 * lib/table.ts: commit `version` landed now. `silent`: it changed nothing any member's page shows but the one who made it
 * (a visit counted, a job's own notes: lib/table.ts SILENT), so no kept answer is old for it. Whoever made it
 * is named to forceFresh.
 */
export function noteCommit(version: number, at = Date.now(), silent = false): void {
  commitAt.set(version, at);
  latest = Math.max(latest, version);
  if (!silent) loud = Math.max(loud, version);
  if (!silent) told?.();
  if (commitAt.size > KEEP_COMMITS) commitAt.delete(commitAt.keys().next().value!);
}

/**
 * How long an answer worked out on `version` has been out of date: 0 while no commit but silent ones came after it, else the age of the
 * first commit after it. Infinity when that commit is too old to be remembered.
 */
export function staleAge(version: number, nowMs = Date.now()): number {
  if (version >= loud) return 0;
  const at = commitAt.get(version + 1);
  return at === undefined ? Infinity : Math.max(0, nowMs - at);
}

/** The version of the last change that gated privacy or money, per member and for everyone. */
const forced = new Map<string, number>();
let forcedAll = 0;
let forcedCount = 0;

/** lib/table.ts: the commit `version` changed what gates privacy or money for these members (or everyone). */
export function forceFresh(who: Iterable<string> | "all", version: number): void {
  forcedCount++;
  if (who === "all") {
    forcedAll = Math.max(forcedAll, version);
    forced.clear();
    return;
  }
  for (const m of who) forced.set(m, Math.max(forced.get(m) ?? 0, version));
  if (forced.size > 100_000) forced.clear(), (forcedAll = Math.max(forcedAll, version));
}

/** The oldest version an answer for `member` may have been worked out on to be served (stale or not). */
export const forcedVersion = (member: string): number => Math.max(forcedAll, forced.get(member) ?? 0);

/**
 * An answer for `member`, worked out on state `version` and begun at `startedAt` (by the clock), may be served now:
 * on the latest state; or within STALE_MS of the first change after it, with no change of the member's own since it
 * began (`lastWrite`) and no change that gates privacy or money for them since its version.
 */
export function mayServe(member: string, version: number, startedAt: number, lastWrite: number, nowMs = Date.now()): { ok: boolean; stale: boolean; refresh: boolean } {
  if (version < forcedVersion(member) || lastWrite >= startedAt) return { ok: false, stale: false, refresh: false };
  if (version >= loud) return { ok: true, stale: false, refresh: false };
  const age = staleAge(version, nowMs);
  return { ok: age < STALE_MS, stale: true, refresh: age >= REFRESH_AFTER_MS };
}
/**
 * A stale answer still served is worked out again in the background once it is this far behind: changes landing
 * meanwhile go into one new answer, and the next ask, up to STALE_MS, still finds a current enough one.
 */
export const REFRESH_AFTER_MS = 1000;

/** For the checks and admin Health. */
export const freshStats = () => ({ latest, forcedAll, forcedMembers: forced.size, forcedCount });

/** Tests only. */
export function freshReset(): void {
  commitAt.clear();
  forced.clear();
  forcedAll = 0;
  forcedCount = 0;
  latest = 0;
  loud = 0;
}
