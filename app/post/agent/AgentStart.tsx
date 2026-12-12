"use client";

/**
 * The top of Agent access, in the order a member needs it: the six jobs as starter prompts to copy
 * (the Merlin plugin's skills, lib/agentStarters.ts), then connecting (AgentAccess.tsx), then the
 * plugin. And "Your assistant this week": counts from the agent log only (lib/mcp/log.ts strip).
 */
import { useState, type ReactNode } from "react";
import { STARTERS } from "@/lib/agentStarters";
import { planShow } from "@/lib/soon";
import type { AgentView } from "@/lib/mcp/agentTools";
import { useToast } from "../../ui/shared";
import { copyText } from "../hooks";

export function CopyButton({ text, done, label, hot, children = "Copy" }: { text: string; done: string; label?: string; hot?: boolean; children?: ReactNode }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={`btn btn-sm ${copied ? "ag-copied" : hot ? "btn-pine" : ""}`}
      aria-label={label}
      onClick={async () => {
        const ok = await copyText(text);
        toast(ok ? done : "That didn't copy. Select it and copy it yourself.", !ok);
        if (ok) setCopied(true);
      }}
    >
      {copied ? "Copied" : children}
    </button>
  );
}

/** The six jobs, each a prompt to copy into Claude or ChatGPT once Merlin is connected. */
const WORDS = ["None", "One", "Two", "Three", "Four", "Five", "Six"];
export function Starters({ connected }: { connected: boolean }) {
  // Call to proposal waits while Proposals is coming soon (lib/soon.ts): no prompt for a page that isn't live.
  const list = STARTERS.filter((s) => s.id !== "call-to-proposal" || !planShow().soon.includes("proposals"));
  return (
    <section className="ag-card ag-pad" aria-labelledby="ag-start-h">
      <div className="ag-head ag-head-flat">
        <h2 id="ag-start-h">{WORDS[list.length] ?? list.length} things to ask</h2>
        <span className="ag-sub">{connected ? "Copy one into your assistant. Fill in [brackets] first." : "Connect below first, then copy one into your assistant. Fill in [brackets] first."}</span>
      </div>
      {list.map((s) => (
        <div key={s.id} className="ag-q">
          <span className="ag-q-body">
            <strong>{s.name}</strong>
            <span className="ag-q-t">{s.q}</span>
            <span className="ag-meta">{s.n}</span>
          </span>
          <CopyButton text={s.q} label={`Copy: ${s.name}`} done={/\[[^\]]+\]/.test(s.q) ? "Copied. Paste it into your assistant and fill in the brackets." : "Copied. Paste it into your assistant."} />
        </div>
      ))}
    </section>
  );
}

/** Where the plugin lives (public: no member data in it). */
const PLUGIN_REPO = "mjmlopez1-beep/Revenue-Nomad-";

/** The Merlin plugin: the six jobs as skills, with the connector already set. */
export function PluginInstall() {
  const add = `/plugin marketplace add ${PLUGIN_REPO}`;
  const install = "/plugin install merlin@revenue-nomad";
  return (
    <section className="ag-card ag-pad" aria-labelledby="ag-plugin-h">
      <div className="ag-head ag-head-flat">
        <h2 id="ag-plugin-h">Install the Merlin plugin</h2>
        <span className="ag-sub">The six jobs above as skills, with Merlin already connected. Your assistant picks the right one on its own.</span>
      </div>
      <div className="ag-q">
        <span className="ag-q-body">
          <strong>In Claude Code</strong>
          <span className="ag-meta">Run these two lines, then sign in to Merlin in your browser when it asks.</span>
          <code className="ag-code">{add}</code>
          <code className="ag-code">{install}</code>
        </span>
        <CopyButton text={`${add}\n${install}`} label="Copy the plugin commands" done="Copied. Paste them into Claude Code.">
          Copy
        </CopyButton>
      </div>
      <div className="ag-q">
        <span className="ag-q-body">
          <strong>In Claude and ChatGPT</strong>
          <span className="ag-meta">When Merlin is listed in their directories, pick Merlin there. Until then, connect it above and use the six prompts: they do the same jobs.</span>
        </span>
      </div>
    </section>
  );
}

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

/** "Your assistant this week": real counts from the log's last 7 days, or nothing. */
export function WeekStrip({ view }: { view: AgentView }) {
  const s = view.strip;
  if (!s || !s.asks) return null;
  return (
    <section className="ag-card ag-pad ag-week" aria-label="Your assistant this week">
      <strong>Your assistant this week</strong>
      <span>{n(s.asks, "ask")}</span>
      <span>{n(s.searches, "company search", "company searches")}</span>
      <span>{n(s.proposals, "proposal drafted", "proposals drafted")}</span>
      <span>{n(s.spent, "credit")} spent</span>
    </section>
  );
}
