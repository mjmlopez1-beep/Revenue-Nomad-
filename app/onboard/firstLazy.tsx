"use client";

/** Set-up's "Unlock company" (FirstUnlock.tsx), read when a member gets to it. */
import { useContext } from "react";
import dynamic from "next/dynamic";
import onDemand from "../post/onDemand";
import { CodeMissed } from "../post/states";

export const FirstUnlock = onDemand((loading) => dynamic(() => import("./FirstUnlock").then((m) => m.FirstUnlock), { ssr: false, loading }), { wait: FirstWait });
/** Set-up's three questions on the first day (Questions.tsx), the same way. */
export const Questions = onDemand((loading) => dynamic(() => import("./Questions").then((m) => m.Questions), { ssr: false, loading }), { wait: QuestionsWait });
function QuestionsWait() {
  const again = useContext(CodeMissed);
  return again ? <Missed h="This page didn't load." go={again} /> : null;
}
/** Its code is on its way. When it can't be had: a button that asks again. */
function FirstWait() {
  const again = useContext(CodeMissed);
  return again ? <Missed h="Your companies didn't load." go={again} /> : null;
}
const Missed = ({ h, go }: { h: string; go: () => void }) => (
  <main className="as-ai as-step">
    <h1 className="m-display as-h1 sm">{h}</h1>
    <button type="button" className="m-btn m-btn-primary as-wide" onClick={go}>
      Try again
    </button>
  </main>
);
