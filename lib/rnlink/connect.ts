/**
 * Connect, on Who's looking (RN_LOOK_CONNECT): the member's yes to being told who looks at their Revenue Nomad profile.
 *
 * Linked only when Revenue Nomad has a profile for their sign-in email, as before: a visitor's name goes to the profile's owner alone.
 * Nothing of the profile is added to Merlin here (linkOnly below, a door of its own: ./index.ts rnImport is Add's alone). For a test member the owner made (Admin, Test members) the row says Connected, and that
 * is all: nothing is linked, so no visitor of a real person's profile is ever shown to one.
 */
import { isOwnersTest, loadSeed, loadState, memberByToken, tableInternals } from "../table";
import { rnLinkFor, rnLinkOn, signInEmail } from "./index";
import { connectOn, knownProfile } from "./known";
import { otherEmailOn } from "./otherEmail";

/** `email`: Revenue Nomad has no profile for the sign-in email. `other`: they may prove another one. */
export type Connected = { step: "connected" } | { step: "email"; email: string; other: boolean } | { step: "later" | "off" };

/**
 * Writes that the profile is linked, and nothing else: no seat, no fact, no word of it. Only the profile Revenue Nomad has for the member's
 * sign-in email (`mine` came another way), and never for a test member the owner made. Checked again as it is written. True: it is linked.
 */
async function linkOnly(token: string | null, nowMs: number): Promise<boolean> {
  if (!connectOn() || !rnLinkOn()) return false;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me || !signInEmail(me) || isOwnersTest(seed, s, me)) return false;
  const linked = await tableInternals.mutate((d) => {
    const r = d.rnlink?.[me.id];
    if (!r?.found || !r.data || r.mine) return false;
    r.imported ??= { at: new Date(nowMs).toISOString(), seats: 0, facts: 0 };
    return true;
  });
  if (linked) (await import("../mcp/view")).forgetView(me.id);
  return linked;
}

export async function connectProfile(token: string | null, nowMs = Date.now()): Promise<Connected | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  if (!connectOn() || !rnLinkOn()) return { step: "off" };
  const test = isOwnersTest(seed, s, me);
  // A profile found another way, before the sign-in email was the only one asked about: that email is asked about now.
  const w = await rnLinkFor(token, { find: true, again: !!s.rnlink?.[me.id]?.mine && !s.rnlink[me.id].imported, nowMs });
  if (w?.linked) return { step: "connected" };
  if (!test && w?.status === "found" && (await linkOnly(token, nowMs))) return { step: "connected" };
  const now = await loadState();
  const known = knownProfile(now, me.id);
  if (known && test) {
    await tableInternals.mutate((d) => {
      const at = new Date(nowMs).toISOString();
      (d.profiles[me.id] ??= {}).rnTold = { url: known.url, at, ...d.profiles[me.id]?.rnTold, on: at };
    });
    return { step: "connected" };
  }
  if (w?.status !== "none" && !now.rnlink?.[me.id]?.mine) return { step: "later" };
  return { step: "email", email: signInEmail(me) ?? "", other: !!known && otherEmailOn() };
}
