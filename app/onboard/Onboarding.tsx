"use client";

/**
 * First run. It starts on "Set it up for me" (AutoSetup.tsx, in both looks): one button, and Merlin
 * audits what it already holds and proposes everything on one review screen. "Answer step by step"
 * is the manual path, one flow per look:
 *
 *   the new look (RN_UI2, on by default since Stage 9)   Setup.tsx: Your ideal client, The seats you
 *       have held, Like your past clients (lookalikes, the member's first list), then Home. Who you
 *       know, the first company, the morning email and the writing voice wait in the product
 *       (Getting started and Settings), not in front of it.
 *   the old look (RN_UI2=off, the rollback)              Classic.tsx, the three steps as they were.
 *
 * Which one follows Me.ui2 (the join answer carries it, so the flow never changes under the member
 * when the full view lands), else View.ui2. Both take the same props from app/Root.tsx and keep the
 * answers on the server after each step (OnboardDraft), so a new tab or another device picks up:
 * a member with a draft past its first step, or back on "Your first company" after a reload, goes
 * straight to the manual path where they stopped.
 */
import { useState } from "react";
import AutoSetup from "./AutoSetup";
import Classic, { type OnboardingProps } from "./Classic";
import Setup from "./Setup";
import { startsManual } from "./setupModel";

export type { OnboardingProps };
export { localCountry } from "./Classic";

/** The new look's set-up is on for this member. */
export const setupOn = (view: OnboardingProps["view"]) => !!(view.me?.ui2 ?? view.ui2);

const MANUAL_KEY = "tp_ob_manual";
function choseManual(id: string): boolean {
  try {
    return sessionStorage.getItem(MANUAL_KEY) === id;
  } catch {
    return false;
  }
}

export default function Onboarding(p: OnboardingProps) {
  const me = p.view.me!;
  // Back from Not now (Me.setupLater): where they left off, the step-by-step path if that is where they were.
  const [manual, setManual] = useState(() => choseManual(me.id) || startsManual({ onboarded: !!me.onboarded && !me.setupLater, draftStep: me.draft?.step ?? null, entry: Number(window.history.state?.ob) || 0 }));
  if (!manual)
    return (
      <AutoSetup
        {...p}
        onManual={() => {
          try {
            sessionStorage.setItem(MANUAL_KEY, me.id);
          } catch {}
          setManual(true);
        }}
      />
    );
  return setupOn(p.view) ? <Setup {...p} /> : <Classic {...p} />;
}
