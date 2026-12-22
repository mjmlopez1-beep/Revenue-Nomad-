/**
 * One system with Revenue Nomad waits for the Privacy Policy that says what it takes (version 1.8, not before January 4, 2027),
 * as pod names wait (lib/pods/core.ts): RN_RN_ONE does nothing for members until then, whatever the switch says. The policy's
 * run is State.grow.policy (lib/policy/core.ts, on agent-emails): once that is merged here, this is its policyLive().
 *
 * Off production, and on a server whose lookups go to a local mock, the switch alone is enough: there are no members there.
 */
export const RN_POLICY = { version: "1.8", starts: "2027-01-04" } as const;

export function rnPolicyLive(s: unknown, nowMs: number): boolean {
  const run = (s as { grow?: { policy?: { v?: string; effective?: string } } } | null | undefined)?.grow?.policy;
  if (run?.v !== RN_POLICY.version || !/^\d{4}-\d{2}-\d{2}$/.test(run.effective ?? "")) return false;
  const day = run.effective! > RN_POLICY.starts ? run.effective! : RN_POLICY.starts;
  // Midnight Eastern in January.
  return nowMs >= Date.parse(`${day}T05:00:00Z`);
}
