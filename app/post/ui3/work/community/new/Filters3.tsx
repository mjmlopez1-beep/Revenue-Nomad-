"use client";

/** All filters in the look of Dec 28, 2026 (RN_COMM3): what to show only, then function, level, industry and region as lists that open in place, with every function Merlin has. */
import { useState } from "react";
import { FUNCTIONS } from "@/lib/tableFields";
import { WIc } from "../../icons";
import type { FxFiltersLook } from "../FractionalsView";
import { Panel, num } from "./pieces3";

export function Filters3({ x }: { x: FxFiltersLook }) {
  const [open, setOpen] = useState<string | null>("fn");
  return (
    <Panel
      label="All filters"
      onClose={x.close}
      head={<h2>All filters</h2>}
      foot={
        <>
          <button type="button" className="bi-btn" onClick={x.clear}>
            Clear all
          </button>
          <button type="button" className="bi-btn lime" onClick={x.close} data-fx-show>
            {x.show}
          </button>
        </>
      }
    >
      <div role="group" aria-labelledby="cx3-only">
        <h3 id="cx3-only">Show only</h3>
        <div className="cx3-chips wrap">
          {x.chips.map((o) => (
            <button key={o.key} type="button" className="cx3-ch" data-fx-chip={o.key} aria-pressed={o.on} disabled={!o.on && !o.n} onClick={() => x.onChip(o.key)}>
              {o.label}
              <u>{num(o.n)}</u>
            </button>
          ))}
        </div>
      </div>
      {x.lists.map((l) => (
        <List key={l.k} l={l} open={open === l.k} flip={() => setOpen(open === l.k ? null : l.k)} pick={(v) => x.onPick(l.k, v)} />
      ))}
    </Panel>
  );
}

function List({ l, open, flip, pick }: { l: FxFiltersLook["lists"][number]; open: boolean; flip: () => void; pick: (v: string) => void }) {
  const [q, setQ] = useState("");
  // Every function shows, the ones nobody here has too, so nobody wonders whether Merlin has theirs.
  const all: [string, number][] = l.k === "fn" ? [...l.options, ...FUNCTIONS.filter((f) => !l.options.some(([v]) => v === f)).map((f) => [f, 0] as [string, number])] : l.options;
  const hit = all.filter(([v]) => v.toLowerCase().includes(q.trim().toLowerCase()));
  const what = l.title.split(" ")[0].toLowerCase();
  return (
    <div className="cx3-list" role="group" aria-label={l.title}>
      <h3>{l.title}</h3>
      <button type="button" className={`cx3-drop${l.on ? "" : " any"}`} aria-expanded={open} aria-label={`${l.title}: ${l.on || "Any"}`} onClick={flip} data-fx-list-open={l.k}>
        {l.on || "Any"}
        <WIc n="down" />
      </button>
      {open && (
        <div className="bi-card cx3-opts">
          <label className="cx3-field">
            <WIc n="search" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Find ${/^[aeiou]/.test(what) ? "an" : "a"} ${what}`} aria-label={`Find ${/^[aeiou]/.test(what) ? "an" : "a"} ${what}`} autoComplete="off" />
          </label>
          <div className="cx3-opts-l" data-fx-options={l.k}>
            {l.on && !q && (
              <button type="button" onClick={() => pick(l.on)}>
                Any
              </button>
            )}
            {hit.map(([v, n]) => (
              <button key={v} type="button" data-fx-pick={l.k} aria-pressed={l.on === v} className={n ? undefined : "zero"} onClick={() => pick(v)}>
                {v}
                <span>{num(n)}</span>
              </button>
            ))}
            {!hit.length && <p>Nothing named {q.trim()}.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
