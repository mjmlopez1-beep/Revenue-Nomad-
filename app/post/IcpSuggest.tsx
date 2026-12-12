"use client";

/**
 * A client Merlin noticed, offered as the member's ideal client (Me.icpSuggest): "Merlin noticed your win at Northwind
 * (Software Development, 51-200 people, United States). Use it as your ideal client?" Yes adds those facts to the ideal
 * client they chose (the idealSuggest action); Not now leaves it as it was. Nothing filters by it before Yes.
 */
import { useState } from "react";
import { icpSuggestWords } from "@/lib/idealClient";
import { useApp } from "./shell/pages";

export function IcpSuggestCard({ className }: { className?: string }) {
  const c = useApp();
  const x = c.me.icpSuggest;
  const [busy, setBusy] = useState(false);
  if (!x) return null;
  const answer = async (a: "yes" | "no") => {
    setBusy(true);
    await c.act({ type: "idealSuggest", companyId: x.id, answer: a });
    setBusy(false);
  };
  return (
    <section className={`m-panel icp-suggest${className ? ` ${className}` : ""}`} aria-label="A suggested ideal client">
      <div className="m-panel-b" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
        <p style={{ margin: 0 }}>
          {icpSuggestWords(x)} <span className="m-sub">Nothing is filtered by it until you say yes.</span>
        </p>
        <span style={{ display: "flex", gap: 8 }}>
          <button type="button" className="m-btn m-btn-primary m-btn-sm" disabled={busy} onClick={() => void answer("yes")}>
            Yes
          </button>
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} onClick={() => void answer("no")}>
            Not now
          </button>
        </span>
      </div>
    </section>
  );
}
