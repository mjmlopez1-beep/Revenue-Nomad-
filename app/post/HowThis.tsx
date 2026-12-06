"use client";

/**
 * "How this works" (owner, Dec 6, 2026: short cards): a card says one headline and at most one short line; how it works
 * sits behind this small disclosure, closed until the member opens it, and expands inline under it.
 *
 *   <HowThis>Counts the criteria of your ideal client matched, out of all it names.</HowThis>
 *   <HowThis label="How credits work">…</HowThis>
 */
import { useId, useState, type ReactNode } from "react";
import "./howThis.css";

export function HowThis({ children, label = "How this works" }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="how-this">
      <button type="button" className="how-this-b" aria-expanded={open} aria-controls={id} onClick={() => setOpen((x) => !x)}>
        {label}
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div id={id} className="how-this-t" data-how hidden={!open}>
        {children}
      </div>
    </div>
  );
}
