"use client";

/**
 * "Not for me" on a referral, with one tap for why (lib/peersCore.ts DECLINE_WORDS): the button
 * opens the reasons right under it, and a reason turns the referral down with it. The fractional who
 * referred it sees the reason, so their next one fits better. "Keep it" closes the list and changes
 * nothing. Each surface keeps its own button look (`className`).
 */
import { useEffect, useId, useRef, useState } from "react";
import { DECLINE_WHYS, DECLINE_WORDS, type DeclineWhy } from "@/lib/peersCore";
import "./notForMe.css";

export function NotForMe({ className, disabled, onPick }: { className: string; disabled?: boolean; onPick: (why: DeclineWhy) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <span className="nfm" ref={box}>
      <button type="button" className={className} disabled={disabled} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        Not for me
      </button>
      {open ? (
        <span className="nfm-list" id={id} role="group" aria-label="Why not?">
          <span className="nfm-h">Why not?</span>
          {DECLINE_WHYS.map((w) => (
            <button
              key={w}
              type="button"
              className="nfm-why"
              data-why={w}
              onClick={() => {
                setOpen(false);
                onPick(w);
              }}
            >
              {DECLINE_WORDS[w]}
            </button>
          ))}
          <button type="button" className="nfm-keep" onClick={() => setOpen(false)}>
            Keep it
          </button>
        </span>
      ) : null}
    </span>
  );
}
