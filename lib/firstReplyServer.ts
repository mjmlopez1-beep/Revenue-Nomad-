/** Your first reply on the server (lib/firstReply.ts has the plan): who it is for, and the free emails it may open. Server side only. */
import { FREE_EMAILS, firstReplyOn } from "./firstReplyWords";
import { planOf } from "./plan";
import type { State } from "./table";

/**
 * The member's trial when the plan is for them: its days aren't over, set-up done, and looking for a client. Null for everyone
 * else, and while RN_FIRST_REPLY is off. Paying in the trial keeps the plan to the trial's own end (`paid`).
 */
export function planTrial(s: Pick<State, "billing" | "profiles">, memberId: string, nowMs: number): { from: string; ends: string; paid?: true } | null {
  if (!firstReplyOn()) return null;
  const rec = s.billing?.members?.[memberId];
  const p = s.profiles[memberId];
  if (!rec?.trialStartedAt || !rec.trialEndsAt || Date.parse(rec.trialEndsAt) <= nowMs || !p?.onboarded || p.setupLater || p.looking === false) return null;
  const plan = planOf(rec, nowMs);
  return plan === "free" ? null : { from: rec.trialStartedAt, ends: rec.trialEndsAt, ...(plan === "trial" ? {} : { paid: true as const }) };
}

/** While the plan is theirs and no first note of it went out, the prizes for signing up wait (lib/keepsakes, the first-earn overlay): nothing lies over the one thing to do. */
export const prizesWait = (s: Pick<State, "billing" | "profiles" | "pipeline">, memberId: string, nowMs: number): boolean => {
  const plan = planTrial(s, memberId, nowMs);
  const log = s.pipeline?.[memberId];
  return !!plan && !log?.entries.some((e) => (e.dates.sent ?? "") >= plan.from) && !log?.intros.some((i) => i.askedAt >= plan.from);
};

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
