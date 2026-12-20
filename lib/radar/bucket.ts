/**
 * How long a member's Crystal Ball days (lib/radar/index.ts dayRows) and their Google companies (lib/google/index.ts
 * companiesOf) are kept on one served state before they are worked out again for the clock alone. A write the work
 * reads always works them out again at once; a write it never reads carries them (carriedAcross). Each member's window
 * starts at their own offset, so every member's Crystal Ball is never rebuilt in the same second.
 */
export const CRYSTAL_KEEP_MS = 15 * 60_000;
export function crystalOffset(memberId: string): number {
  let h = 0;
  for (let i = 0; i < memberId.length; i++) h = (h * 31 + memberId.charCodeAt(i)) | 0;
  return Math.abs(h) % CRYSTAL_KEEP_MS;
}
export const crystalBucket = (memberId: string, nowMs: number): number => Math.floor((nowMs + crystalOffset(memberId)) / CRYSTAL_KEEP_MS);
