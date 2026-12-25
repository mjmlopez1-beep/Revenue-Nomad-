"use client";

/**
 * A card that waits under Home's daily loop (owner, Dec 22, 2026): one quiet row, what it is and at most one button, and
 * the card itself opens in place. The card inside decides whether there is anything to show; with nothing, no row.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Ic } from "./icons";

export function Fold({ title, act = null, more = "See more", name, onOpen, children }: { title: ReactNode; act?: { label: string; go: () => void } | null; /** The button that opens it: "See all steps". */ more?: string; /** For the checks: what is folded. */ name: string; /** Told as it opens: what costs work is worked out then. */ onOpen?: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [has, setHas] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const look = () => setHas(el.childElementCount > 0);
    look();
    const o = new MutationObserver(look);
    o.observe(el, { childList: true });
    return () => o.disconnect();
  }, []);
  return (
    <div className="dl-q" data-fold={name} data-fold-open={open ? "1" : "0"} hidden={!has}>
      <div className="dl-q-r">
        <span className="dl-q-t">{title}</span>
        {act ? (
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" data-fold-act onClick={act.go}>
            {act.label}
          </button>
        ) : null}
        <button type="button" className="dl-link" aria-expanded={open} aria-controls={id} data-fold-more onClick={() => (open || onOpen?.(), setOpen(!open))}>
          {open ? "Hide" : more}
          <Ic n="down" />
        </button>
      </div>
      <div ref={box} id={id} className="dl-q-b" hidden={!open}>
        {children}
      </div>
    </div>
  );
}
