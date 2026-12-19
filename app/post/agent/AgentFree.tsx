"use client";

/**
 * Agent access on Free: no assistant connects on Free, so in place of the prompts, the steps and the
 * plugin the member sees what an assistant would do for them and the way to the plans. The trial,
 * Pro and Close have agent access.
 */
import { UPGRADE_PATH } from "@/lib/plan";
import { agentPlans } from "@/lib/billing/rules";

export function AgentFree() {
  return (
    <section className="ag-card ag-pad" aria-labelledby="ag-free-h">
      <div className="ag-head ag-head-flat">
        <h2 id="ag-free-h">Use Merlin from Claude or ChatGPT</h2>
        <span className="ag-sub">Your own assistant can find your next clients, prep your calls and draft outreach in your voice, as you. It asks before it spends a credit and never sends anything without your tap.</span>
      </div>
      <p>Assistant access comes with {agentPlans()}, and with the trial. Free does not include it.</p>
      <a className="btn btn-pine" href={`${UPGRADE_PATH}&from=agent`}>
        See plans
      </a>
    </section>
  );
}
