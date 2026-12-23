"use client";

/**
 * The new Privacy Policy, once it is in effect (owner, Dec 22, 2026; lib/policy/agree.ts): one short screen on a member's next
 * visit. Agree turns names on in their pods, and the screen says so beside the button. Not now opens Merlin with names off;
 * they are asked at most once more. `only`: they agreed before connecting Google, so it asks about Google alone.
 */
import { useState } from "react";
import type { Me } from "@/lib/tableTypes";
import { AGREE, AGREE_GOOGLE } from "@/lib/policy/words";
import { HowThis } from "../post/HowThis";
import type { Act } from "./shared";
import { Logo } from "./Logo";
import "./agree.css";

export function AgreeScreen({ ask, act }: { ask: NonNullable<Me["agree"]>; act: Act }) {
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const w = ask.only ? AGREE_GOOGLE : AGREE;
  const say = async (yes: boolean) => {
    setBusy(yes ? "yes" : "no");
    await act({ type: "settings", agree: yes ? ask.v : "later" }, { quiet: true });
    setBusy(null);
  };
  return (
    <main className="ag" data-agree={ask.only ?? ask.v}>
      <Logo height={30} />
      <section className="ag-card" aria-labelledby="ag-h">
        <span className="ag-tab">{w.tab}</span>
        <h1 id="ag-h">{w.head}</h1>
        <p className="ag-line">{ask.google && !ask.only ? AGREE.google : w.line}</p>
        <div className="ag-acts">
          <button type="button" className="ag-b ag-yes" disabled={!!busy} aria-busy={busy === "yes"} onClick={() => void say(true)}>
            {w.yes}
          </button>
          <button type="button" className="ag-b ag-no" disabled={!!busy} aria-busy={busy === "no"} onClick={() => void say(false)}>
            {w.no}
          </button>
        </div>
        <div className="ag-more">
          <a href={`/privacy?v=${ask.v}#changing`} target="_blank" rel="noreferrer">
            {AGREE.read}
          </a>
          <HowThis>{AGREE.how}</HowThis>
        </div>
      </section>
    </main>
  );
}
