/** Your first reply on the server (lib/firstReply.ts has the plan): who it is for, and the free emails it may open. Server side only. */
import { FREE_EMAILS, firstReplyOn } from "./firstReplyWords";
import { planOf } from "./plan";
import type { State } from "./table";

/** The member's trial when the plan is for them: on it now, set-up done, and looking for a client. Null for everyone else, and while RN_FIRST_REPLY is off. */
export function planTrial(s: Pick<State, "billing" | "profiles">, memberId: string, nowMs: number): { from: string; ends: string } | null {
  if (!firstReplyOn()) return null;
  const rec = s.billing?.members?.[memberId];
  const p = s.profiles[memberId];
  return planOf(rec, nowMs) === "trial" && rec?.trialStartedAt && rec.trialEndsAt && p?.onboarded && !p.setupLater && p.looking !== false ? { from: rec.trialStartedAt, ends: rec.trialEndsAt } : null;
}

/** The emails the plan opened free for them so far, ever: the ledger's own lines. */
export const freeEmails = (lines: Iterable<{ memberId: string; reason: string; why?: string; ref: string }>, memberId: string): string[] => {
  const out: string[] = [];
  for (const l of lines) if (l.memberId === memberId && l.reason === "unlock" && l.why === "reply") out.push(l.ref);
  return out;
};

/** Whose email the member's plan offers free this moment (public person ids): worked out by the server from the plan it drew, never from the page. */
export async function planPeople(token: string | null): Promise<ReadonlySet<string>> {
  if (!firstReplyOn() || !token) return new Set();
  // Everyone else opens an email without their day being worked out for it.
  const { loadSeed, loadState, memberByToken } = await import("./table");
  const [seed, st] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, st);
  if (!m || !planTrial(st, m.id, Date.now()) || freeEmails(st.ledger, m.id).length >= FREE_EMAILS) return new Set();
  const day = await import("./dayList").then((m) => m.homeDay(token)).catch(() => null);
  return new Set(day?.reply?.free.people ?? []);
}
