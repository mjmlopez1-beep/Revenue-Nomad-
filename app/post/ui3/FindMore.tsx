"use client";

/**
 * "Find more" on Home's Your map card (owner, Dec 16, 2026: the hook to mine more of the member's network): each source
 * that finds fractionals the member knows, with a check once it's connected, else the 2 to 4 word button that connects
 * it. LinkedIn and Google open the import picker at that source (ImportPicker.tsx); Granola opens its row in Settings,
 * Connections (button audit #10: it once landed on the Settings index, two taps short); the
 * member's own Claude or ChatGPT opens Agent access, where they connect it and ask it to save the fractionals they know.
 * A connect surface: it names the member's own apps.
 */
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import { useState } from "react";
import { ASK_AGENT_PROMPT, FIND_WORDS, type FindSource } from "@/lib/growCore";
import { ServiceIcon, type Service } from "../../ui/ServiceIcon";
import { useApp } from "../shell/pages";
import { openSettings } from "../settings/at";
import { Ic } from "./icons";

const ImportPicker = onDemand((loading) => dynamic(() => import("./ImportPicker").then((m) => m.ImportPicker), { ssr: false, loading }));
const ICON: Record<FindSource, Service> = { linkedin: "linkedin", google: "google", granola: "granola", claude: "claude" };

/** `onLeave`: a sheet holding Find more closes before Settings or Agent access opens behind it. */
export function FindMore({ find, onLeave }: { find: { k: FindSource; on: boolean; ask?: boolean }[]; onLeave?: () => void }) {
  const c = useApp();
  const [pick, setPick] = useState<"linkedin" | "google" | null>(null);
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(ASK_AGENT_PROMPT).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  if (!find.length) return null;
  const go = (k: FindSource) => {
    if (k === "linkedin" || k === "google") return setPick(k);
    onLeave?.();
    if (k === "granola") return openSettings(c.openPage, "conn", "granola");
    c.openPage("agent");
  };
  return (
    <div className="gt-find" data-find-more>
      <span className="gt-find-h">Find more</span>
      <ul className="gt-find-l" aria-label="Sources that find fractionals you know">
        {find.map((x) => (
          <li key={x.k} data-src={x.k} data-on={x.on ? "1" : "0"}>
            {x.ask ? (
              <button type="button" className="m-btn m-btn-secondary m-btn-sm gt-src" aria-expanded={asking} onClick={() => setAsking((a) => !a)}>
                <ServiceIcon service={ICON[x.k]} size={16} />
                {FIND_WORDS[x.k].ask}
              </button>
            ) : x.on ? (
              <span className="gt-src on">
                <ServiceIcon service={ICON[x.k]} size={16} />
                {FIND_WORDS[x.k].name}
                <Ic n="check" />
              </span>
            ) : (
              <button type="button" className="m-btn m-btn-secondary m-btn-sm gt-src" onClick={() => go(x.k)}>
                <ServiceIcon service={ICON[x.k]} size={16} />
                {FIND_WORDS[x.k].add}
              </button>
            )}
          </li>
        ))}
      </ul>
      {asking && (
        <div className="gt-ask" data-ask-agent>
          <p className="gt-ask-h">Your Claude or ChatGPT is connected. Paste this into it:</p>
          <p className="gt-ask-q">{ASK_AGENT_PROMPT}</p>
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={copy}>
            {copied ? "Copied" : "Copy the words"}
          </button>
        </div>
      )}
      {pick && <ImportPicker start={pick} onClose={() => setPick(null)} backLabel="Back to Home" />}
    </div>
  );
}
