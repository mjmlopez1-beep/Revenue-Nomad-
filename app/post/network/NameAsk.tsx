"use client";

/**
 * "Can Merlin's emails name people you know?" (owner, Dec 22, 2026; lib/policy/names.ts): one card, one tap, never a pop-up.
 * On Home for a member already connected, and on the page Google comes back to, once it is connected. Yes and Not now are
 * both kept, so it is asked once for each connection. Its switch stands under Google in Settings › Connections.
 */
import { useState } from "react";
import type { Ui } from "../ui";
import { ConnToggle } from "../../ui/ConnToggle";
import "./nameAsk.css";

/** The member and how a change is saved: what the page that shows it already has (useApp or useUi). */
type Mine = Pick<Ui, "me" | "act">;

export const NAME_ASK = { tab: "Your emails", head: "Can Merlin's emails name people you know?", line: "Only you get those emails.", yes: "Yes, name them", no: "Not now", set: "Emails name people you know" } as const;

export function NameAsk({ at, c }: { at: "home" | "connect"; c: Mine }) {
  if (!c.me.names?.ask) return null;
  const say = (names: boolean) => void c.act({ type: "settings", names }, names ? undefined : { quiet: true });
  return (
    <section className="na" aria-labelledby="na-h" data-name-ask={at}>
      <div className="na-t">
        <span className="na-tab">{NAME_ASK.tab}</span>
        <h2 className="na-h" id="na-h">
          {NAME_ASK.head}
        </h2>
        <p className="na-l">{NAME_ASK.line}</p>
      </div>
      <div className="na-acts">
        <button type="button" className="na-b na-yes" onClick={() => say(true)}>
          {NAME_ASK.yes}
        </button>
        <button type="button" className="na-b na-no" onClick={() => say(false)}>
          {NAME_ASK.no}
        </button>
      </div>
    </section>
  );
}

/** Settings › Connections, under Google: off until they say yes, and off works at once. */
export function NameSwitch({ c, say }: { c: Mine; say: (t: string, err?: boolean) => void }) {
  const n = c.me.names;
  if (!n) return null;
  const flip = async () => {
    const r = await c.act({ type: "settings", names: !n.on }, { quiet: true, silentError: true });
    if (!r.overtaken) say(r.message || "Merlin couldn't save that. Try again.", !r.ok);
  };
  return (
    <div className="na-set" data-name-switch>
      <span>
        <strong>{NAME_ASK.set}</strong>
        <span>{NAME_ASK.line}</span>
      </span>
      <ConnToggle name={NAME_ASK.set} on={n.on} onFlip={() => void flip()} />
    </div>
  );
}
