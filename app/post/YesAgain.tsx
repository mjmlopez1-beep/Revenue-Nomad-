"use client";

/**
 * "Can Anthropic write for your workflows?" on Workflows (owner, Dec 28, 2026): for a member who has a workflow and no yes for workflows, on a
 * plan where Merlin writes. A yes on a proposal is not one. Anywhere else the next use asks beside its own button; a workflow runs with nobody there. Until they say yes a run uses Merlin's own rules (lib/calls/read.ts aiReadOpen).
 */
import { useState } from "react";
import { WF_ASK } from "@/lib/policy/words";
import { HowThis } from "./HowThis";
import { useApp } from "./shell/pages";
import "./network/nameAsk.css";
import { ASKED } from "@/lib/policy/yeses";

export function YesAgain({ has }: { /** They have a workflow. */ has: boolean }) {
  const c = useApp();
  const [gone, setGone] = useState(false);
  const ask = c.me.workflowsAsk;
  if (gone || !has || !c.me.plan?.canClose || !ask) return null;
  return (
    <section className="na" aria-labelledby="yes-again-h" data-yes-again>
      <div className="na-t">
        <span className="na-tab">{ask === "again" ? WF_ASK.tabAgain : WF_ASK.tab}</span>
        <h2 className="na-h" id="yes-again-h">
          {WF_ASK.head}
        </h2>
        <p className="na-l">{WF_ASK.line}</p>
        <HowThis>{WF_ASK.more}</HowThis>
      </div>
      <div className="na-acts">
        <button type="button" className="m-btn m-btn-secondary" onClick={() => void c.act({ type: "settings", yesAgain: ASKED.workflows })}>
          {ask === "again" ? WF_ASK.yesAgain : WF_ASK.yes}
        </button>
        <button type="button" className="na-b na-no" onClick={() => setGone(true)}>
          {WF_ASK.no}
        </button>
      </div>
    </section>
  );
}
