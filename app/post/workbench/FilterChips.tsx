"use client";

/**
 * What the table is filtered by, as plain chips under the search bar (owner, 2026-12-16: "needs to feel like magic,
 * not clunky software"). One chip per kind of filter, in the member's words ("Industry: Advertising & Media Agencies",
 * "Revenue: $4M to $10M"). Tap a chip to change it in the filter panel; its x takes it off. Under them, one line each,
 * only when it applies: what a revenue range found, confirmed versus possible (revenue is on file only as bands, so a
 * band that only overlaps the range is a possible match, never counted as a match), and the companies a revenue filter
 * leaves out for having no revenue on file (real count, with "Show them").
 */
import { useRef, useState, type ReactNode } from "react";
import { filterChips, revenueLine, type Facets, type Filters } from "../model";
import { Anchored } from "../ui";

export function FilterChips({ f, setF, facets, panel }: { f: Filters; setF: (f: Filters) => void; facets: Facets; panel: () => ReactNode }) {
  const chips = filterChips(f);
  const [editing, setEditing] = useState<string | null>(null);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const blank = f.revenue.length ? facets.revenueBlank : 0;
  const fits = revenueLine(f, facets.revenueMatch, facets.revenuePossible);
  if (!chips.length) return null;
  const anchor = editing ? refs.current[editing] : null;
  return (
    <div className="wb-fchips" data-filter-chips>
      {chips.length > 0 && (
        <ul className="wb-fchips-list" aria-label="Filtered by">
          {chips.map((c) => (
            <li key={c.id} className="wb-fchip" data-chip={c.id}>
              <button
                ref={(el) => void (refs.current[c.id] = el)}
                type="button"
                className="wb-fchip-t"
                title={c.title}
                aria-haspopup="dialog"
                aria-expanded={editing === c.id}
                onClick={() => setEditing((x) => (x === c.id ? null : c.id))}
              >
                {c.label}
              </button>
              <button type="button" className="wb-fchip-x" aria-label={`Take off ${c.label}`} onClick={() => (setEditing(null), setF(c.clear(f)))}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
      {fits && (
        <p className="wb-fchips-line" data-revenue-fit={`${facets.revenueMatch}/${facets.revenuePossible}`}>
          <span>{fits}</span>
        </p>
      )}
      {blank > 0 && (
        <p className="wb-fchips-line" data-revenue-blank={blank}>
          {f.revenueUnknown ? (
            <>
              <span>
                Includes {blank.toLocaleString("en-US")} with no revenue on file.
              </span>
              <button type="button" className="wb-fchips-btn" onClick={() => setF({ ...f, revenueUnknown: false })}>
                Hide them
              </button>
            </>
          ) : (
            <>
              <span>
                {blank.toLocaleString("en-US")} more {blank === 1 ? "has" : "have"} no revenue on file.
              </span>
              <button type="button" className="wb-fchips-btn" onClick={() => setF({ ...f, revenueUnknown: true })}>
                Show them
              </button>
            </>
          )}
        </p>
      )}
      {editing && anchor && (
        <Anchored anchor={anchor} width={340} onClose={() => setEditing(null)} className="wb-pop wb-filterpop" label="Change this filter">
          {panel()}
        </Anchored>
      )}
    </div>
  );
}
