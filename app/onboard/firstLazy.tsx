"use client";

/** Set-up's "Unlock company" (FirstUnlock.tsx), read when a member gets to it. */
import { useContext } from "react";
import dynamic from "next/dynamic";
import onDemand from "../post/onDemand";
import { CodeMissed } from "../post/states";

export const FirstUnlock = onDemand((loading) => dynamic(() => import("./FirstUnlock").then((m) => m.FirstUnlock), { ssr: false, loading }), { wait: FirstWait });
/** Its code is on its way. When it can't be had: a button that asks again. */
function FirstWait() {
  const again = useContext(CodeMissed);
  return again ? (
    <main className="as-ai as-step">
      <h1 className="m-display as-h1 sm">Your companies didn&apos;t load.</h1>
      <button type="button" className="m-btn m-btn-primary as-wide" onClick={again}>
        Try again
      </button>
    </main>
  ) : null;
}
