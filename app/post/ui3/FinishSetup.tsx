"use client";

/**
 * Home's quiet way back to set-up, for a member who said Not now (Me.setupLater): one line and
 * Finish setting up, which opens set-up again where they left it (app/Root.tsx, ?setup=1), their
 * answers so far kept. Until then Merlin assumes nothing they skipped: no function, no ideal
 * client, no seats. Gone once set-up is finished.
 */
import type { Me } from "@/lib/tableTypes";
import { Ic } from "./icons";

/** The line beside the button: what is kept, and what is not assumed. */
export const FINISH_SETUP_LINE = "Your answers so far are kept. Until you finish, nothing you skipped is filled in for you.";

export function FinishSetup({ me }: { me: Pick<Me, "setupLater"> }) {
  if (!me.setupLater) return null;
  const go = () => {
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("setup", "1");
      window.location.assign(u.pathname + u.search + u.hash);
    } catch {
      window.location.assign("/?setup=1");
    }
  };
  return (
    <section className="h-finish" aria-label="Set-up" data-finish-setup>
      <p>
        <b>Set-up is waiting where you left it.</b> <span className="m-small">{FINISH_SETUP_LINE}</span>
      </p>
      <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={go}>
        Finish setting up
        <Ic n="arrow" />
      </button>
    </section>
  );
}
