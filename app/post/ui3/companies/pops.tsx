"use client";

/** The pills over a list that open a small menu: many to tick, or one to pick. Companies, People and Seats share them. */
import { useState, type ReactNode } from "react";
import { Anchored } from "../../ui";

export function Pop({ label, on, children, end, className = "cg3-f" }: { label: string; on?: boolean; children: (close: () => void) => ReactNode; end?: boolean; className?: string }) {
  const [at, setAt] = useState<HTMLElement | null>(null);
  return (
    <>
      <button type="button" className={`${className}${on ? " on" : ""}`} aria-haspopup="dialog" aria-expanded={!!at} onClick={(e) => setAt(at ? null : e.currentTarget)}>
        {label}
        <svg viewBox="0 0 10 8" width="10" height="8" aria-hidden="true">
          <path d="M0 0h10L5 8z" fill="currentColor" />
        </svg>
      </button>
      {at && (
        <Anchored anchor={at} width={280} align={end ? "end" : "start"} onClose={() => setAt(null)} role="dialog" label={label} className="cg3-pop">
          {children(() => setAt(null))}
        </Anchored>
      )}
    </>
  );
}
export function Opt({ l, on, many, go }: { l: string; on: boolean; many?: boolean; go: () => void }) {
  return (
    <button type="button" role={many ? "checkbox" : "radio"} aria-checked={on} className="cg3-opt" onClick={go}>
      <span aria-hidden="true">{on ? "\u2713" : ""}</span>
      {l}
    </button>
  );
}
export function Many({ label, of, on, set, end, say }: { label: string; of: readonly string[]; on: readonly string[]; set: (x: string[]) => void; end?: boolean; /** How one reads, when not as it is kept. */ say?: (x: string) => string }) {
  const all = [...new Set([...of, ...on])];
  if (!all.length) return null;
  return (
    <Pop label={on.length ? `${label}: ${on.length === 1 ? say ? say(on[0]) : on[0] : on.length}` : label} on={!!on.length} end={end}>
      {() => (
        <div className="cg3-opts" role="group" aria-label={label}>
          {all.map((x) => (
            <Opt key={x} many l={say ? say(x) : x} on={on.includes(x)} go={() => set(on.includes(x) ? on.filter((y) => y !== x) : [...on, x])} />
          ))}
        </div>
      )}
    </Pop>
  );
}
export function One<T extends string | number>({ label, of, on, set, end, always }: { label: string; of: readonly { k: T | null; l: string }[]; on: T | null; set: (x: T | null) => void; end?: boolean; always?: boolean }) {
  const now = of.find((x) => x.k === on);
  const picked = on !== null && !!now;
  return (
    <Pop label={picked || always ? `${label}: ${now?.l ?? of[0].l}` : label} on={picked && !always} end={end}>
      {(close) => (
        <div className="cg3-opts" role="radiogroup" aria-label={label}>
          {of.map((x) => (
            <Opt key={String(x.k)} l={x.l} on={x.k === on} go={() => (set(x.k === on && !always ? null : x.k), close())} />
          ))}
        </div>
      )}
    </Pop>
  );
}
