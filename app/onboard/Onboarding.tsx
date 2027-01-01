"use client";

/**
 * First run: one onboarding, AutoSetup.tsx (owner, Dec 21, 2026: "unified with whatever onboarding we had before and not
 * creating additional onboarding flows"). Every way in (your clients, a profile link, Ask Claude or ChatGPT, Connect
 * Claude or ChatGPT, Answer the questions myself) runs on the one counter, Step 1 of 11 to Step 4 of 11 (app/post/path.ts),
 * and ends on the same review and the same Connect Slack step. There is no second look and no rollback flow.
 */
import AutoSetup from "./AutoSetup";
import type { OnboardingProps } from "./types";

export type { OnboardingProps };
export { localCountry } from "./types";

export default function Onboarding(p: OnboardingProps) {
  return <AutoSetup {...p} />;
}
