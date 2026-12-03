"use client";

/**
 * "How credits work": one link that opens every credit rule in one place (owner audit 2026-12-03, fix 12). A page with
 * more than two credit rules on it shows this link instead of the rules, and the buttons on it keep only their own
 * words ("Add it, earn 1 credit", "Unlock email · 1 credit").
 *
 * The rules are the member's own: what their plan spends on, what adding and confirming earn, their own daily cap
 * (Me.earnCap), from lib/tableFields.ts and lib/confirmWords.ts through credits/creditsModel.ts creditRules. Nothing
 * here is a made-up number. A disclosure, so it needs no layer: it opens in place and the page stays where it was.
 */
import { useId, useState } from "react";
import { useApp } from "../shell/pages";
import { creditRules } from "../credits/creditsModel";
import { Ic } from "./icons";
import "./howcredits.css";

export function HowCreditsWork({ className = "" }: { className?: string }) {
  const c = useApp();
  const [open, setOpen] = useState(false);
  const id = useId();
  const rules = creditRules(c.me);
  return (
    <div className={`hcw ${className}`} data-how-credits>
      <button type="button" className="hcw-link" aria-expanded={open} aria-controls={id} onClick={() => setOpen((x) => !x)}>
        <Ic n="info" />
        How credits work
      </button>
      {open && (
        <div className="hcw-box" id={id} role="region" aria-label="How credits work">
          <ul>
            {rules.map((r) => (
              <li key={r.t}>
                <b>{r.t}</b> <span>{r.s}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="hcw-more" onClick={() => c.openPage("credits")}>
            See your credits
            <Ic n="arrow" />
          </button>
        </div>
      )}
    </div>
  );
}
