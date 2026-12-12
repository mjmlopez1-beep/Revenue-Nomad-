"use client";

/**
 * A company fact shown on a card or the company view (its industry under the name, a fit criterion's value): one tap
 * opens the same fact sheet as the full record (company/sections/Facts.tsx FactSheet), to confirm it, fix it or report
 * it, so nobody has to dig into the full record to put a fact right. A fact the member can't act on stays plain text.
 */
import { useState, type ReactNode } from "react";
import type { Cell } from "@/lib/tableTypes";
import { fieldDef } from "@/lib/tableFields";
import { useUi, shortLabel } from "../ui";
import { CompanyFactSheet, factTappable } from "../company/sections/Facts";

/**
 * A fix waiting for a second member, in two words beside the fact. `of`: the fact the fix is to, when the row shows
 * something read from it (the fit table's Country is read from the headquarters): "Your headquarters fix, waiting", so a
 * fix to the headquarters never reads as a change to the country (fresh-eyes fix-company-fact-4).
 */
export const fixChip = (cell: Cell | undefined, of?: string): string | null =>
  cell?.s === "value" && cell.fix ? (cell.fix.mine ? `Your ${of ? `${of} ` : ""}fix, waiting` : `${of ? `${of.charAt(0).toUpperCase()}${of.slice(1)} fix` : "Fix"} waiting`) : null;

export function FactTap({ companyId, field, cell, children, className, of }: { companyId: string; field: string; cell: Cell | undefined; children: ReactNode; className?: string; /** The fact a derived row reads from, for its chip. */ of?: string }) {
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const def = fieldDef("company", field);
  if (!cell || !def || !factTappable(companyId, field, cell, ui)) return <>{children}</>;
  const label = shortLabel(def);
  const chip = fixChip(cell, of);
  const v = cell.s === "value" ? cell.v : "";
  return (
    <>
      <button
        type="button"
        className={`m-facttap${className ? ` ${className}` : ""}`}
        aria-haspopup="dialog"
        aria-label={`${label}: ${v}. ${cell.s === "value" && cell.fix?.mine ? "Your fix. Open to change it." : chip ? "A member fixed this. Open to pick which is right." : "Open to confirm, fix or report it."}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {children}
        {chip && <span className="m-facttap-chip">{chip}</span>}
      </button>
      {open && <CompanyFactSheet companyId={companyId} field={field} cell={cell} label={label} onClose={() => setOpen(false)} />}
    </>
  );
}
