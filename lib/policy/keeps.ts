/**
 * What Merlin keeps for a while so an update or a reload loses nothing, and for whom (owner, Dec 30, 2026).
 *
 *   typed   what a member types in a form, in their own browser, for up to 12 hours (app/ui/keepForm.ts). The owner's sentence for it is
 *           TYPED_WORDS. It is for a member who joined with the version that says it, and for everyone else from the day that version starts.
 *           Before that nothing is kept and a reload empties a form, as it did.
 *   taps    the server's short answers and an email not yet taken (lib/once.ts, lib/mailOut.ts). Behind a switch of their own, RN_ONCE. No
 *           version of the policy says them yet, so it stays off until one does and has started for everyone.
 */
import type { GrowState } from "../growCore";
import { POLICY, atLeast } from "./core";

export const TYPED_WORDS = "What you type in a form can stay in your browser for up to 12 hours so a reload keeps it.";
/**
 * The version whose words say it, and the day it starts for members who joined before: the policy's own day while it is today's version. Null
 * before that: it is nobody's by a date. The next version has to write 1.15's day here, since a later one never moves it
 * (scripts/test-kept-forms.mts fails until it does).
 */
export const TYPED_SINCE = "1.15";
export const TYPED_DAY: string | null = POLICY.version === TYPED_SINCE ? POLICY.starts : null;

/** The middle of that day in UTC, as for Drive (lib/gdrive/who.ts): it is that day already in every state of the US. */
export const typedFor = (s: { grow?: GrowState }, id: string, nowMs: number, day: string | null = TYPED_DAY): boolean => {
  const a = s.grow?.agreed?.[id];
  return (day !== null && nowMs >= Date.parse(`${day}T12:00:00Z`)) || (a?.how === "join" && atLeast(a.v, TYPED_SINCE));
};
/** RN_ONCE. Off: nothing of a tap or an email is written down, and a tap whose answer was lost can't be answered for. */
export const tapsKept = (): boolean => process.env.RN_ONCE === "1";
