/**
 * Connect, on Who's looking (RN_LOOK_CONNECT): the member's yes to being told who looks at their Revenue Nomad profile.
 *
 * Linked only when Revenue Nomad has a profile for their sign-in email, as before: a visitor's name goes to the profile's owner alone.
 * Nothing of the profile is added to Merlin here. For a test member the owner made (Admin, Test members) the row says Connected, and that
 * is all: nothing is linked, so no visitor of a real person's profile is ever shown to one.
 */
import { isOwnersTest, loadSeed, loadState, memberByToken, tableInternals } from "../table";
import { rnImport, rnLinkFor, rnLinkOn, signInEmail } from "./index";
import { connectOn, knownProfile } from "./known";
import { otherEmailOn } from "./otherEmail";

/** `email`: Revenue Nomad has no profile for the sign-in email. `other`: they may prove another one. */
export type Connected = { step: "connected" } | { step: "email"; email: string; other: boolean } | { step: "later" | "off" };

export async function connectProfile(token: string | null, origin?: string, nowMs = Date.now()): Promise<Connected | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  if (!connectOn() || !rnLinkOn()) return { step: "off" };
  const w = await rnLinkFor(token, { find: true, nowMs });
  if (w?.linked) return { step: "connected" };
  if (w?.status === "found") return (await rnImport(token, { seats: [], facts: [] }, origin, nowMs))?.ok ? { step: "connected" } : { step: "later" };
  const known = knownProfile(await loadState(), me.id);
  if (known && isOwnersTest(seed, s, me)) {
    await tableInternals.mutate((d) => {
      const at = new Date(nowMs).toISOString();
      (d.profiles[me.id] ??= {}).rnTold = { url: known.url, at, ...d.profiles[me.id]?.rnTold, on: at };
    });
    return { step: "connected" };
  }
  if (w?.status !== "none") return { step: "later" };
  return { step: "email", email: signInEmail(me) ?? "", other: !!known && otherEmailOn() };
}
