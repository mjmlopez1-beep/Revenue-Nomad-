"use client";

/**
 * "Merlin will record the steps you take" (lib/policy/steps.ts): the one card in the app about it, on Home, for a member
 * Merlin emailed about it. It stays until they close it or turn it off. The same switch is in Settings, Privacy.
 */
import { useState } from "react";
import { dayWords } from "@/lib/policy/core";
import { STEPS_CARD } from "@/lib/policy/words";
import { IconX } from "../ui/shared";
import type { Ui } from "./ui";
import "./network/nameAsk.css";

export function StepsCard({ c }: { c: Pick<Ui, "me" | "act"> }) {
  const [busy, setBusy] = useState(false);
  const st = c.me.steps;
  if (!st?.card) return null;
  const day = st.now || !st.from ? null : dayWords(st.from);
  const say = async (off: boolean) => {
    setBusy(true);
    await c.act(off ? { type: "settings", steps: false } : { type: "settings", stepsSeen: true }, off ? undefined : { quiet: true });
    setBusy(false);
  };
  return (
    <section className="na na-close" aria-labelledby="steps-h" data-steps-card>
      <div className="na-t">
        <span className="na-tab">{STEPS_CARD.tab}</span>
        <h2 className="na-h" id="steps-h">
          {STEPS_CARD.head(day)}
        </h2>
        <p className="na-l">{STEPS_CARD.line(day)}</p>
      </div>
      <div className="na-acts">
        <a className="na-b na-yes" href="/privacy#steps" target="_blank" rel="noreferrer">
          {STEPS_CARD.see}
        </a>
        <button type="button" className="na-b na-no" disabled={busy} onClick={() => void say(true)}>
          {STEPS_CARD.off}
        </button>
      </div>
      <button type="button" className="na-x" aria-label={STEPS_CARD.close} disabled={busy} onClick={() => void say(false)}>
        <IconX size={18} />
      </button>
    </section>
  );
}
