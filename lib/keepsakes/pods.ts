/**
 * The pod founder's keepsake (the teapot): a member who started a pod that reached POD_MIN members.
 *
 * HOOK: pods are being built on the branch pods-wip and are not merged. Until pod data is in the
 * state, nobody has started a pod, so podFounderAt answers null for everyone and the teapot shows
 * on no shelf, not even as a faint one (podsLive is false). When pods land:
 *   1. read the pods from the state here (each pod's founder, its members and when each joined),
 *   2. answer the day the member's own pod reached POD_MIN members (ISO), else null,
 *   3. make podsLive true, so the faint teapot shows on a member's own shelf,
 *   4. bump KEEPSAKES_VERSION (lib/keepsakes/compute.ts) so every shelf is worked out again.
 * Nothing else changes: the tick, the shelves and the notice read the teapot like any other.
 */
import { POD_MIN } from "./catalog";

/** Pods are on Merlin: their data is in the state. False until pods-wip is merged. */
export const podsLive = (_s?: unknown): boolean => false;

/** The day the member's pod reached POD_MIN members (ISO), or null. Always null until pod data exists. */
export function podFounderAt(_s: unknown, _memberId: string): string | null {
  void POD_MIN;
  return null;
}
