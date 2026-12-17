"use client";

/**
 * The company's key facts near the top of its page (owner, Dec 15, 2026: "'Everything on file' is buried all the way at
 * the bottom. A lot of these details would be helpful closer to the top"). One short card right under the header: the
 * short facts from Everything on file (industry, size, revenue, HQ, ownership, who it sells to and how), each where the
 * member can act on it: a fact on file opens its sheet (confirm, fix or report: FactTap), a missing one adds in place
 * (FactCell's Add), and a fact members reported shows with its value and Verify (ReviewMark). The full record stays below.
 *
 * Not on a locked company: its head carries the free facts and its one button is Unlock (owner, 2026-12-14).
 */
import { fieldDef } from "@/lib/tableFields";
import { fmtValue } from "../../ui/shared";
import type { CoInfo } from "../model";
import { FactCell, ReviewMark, shortLabel } from "../ui";
import { FactTap } from "./FactTap";
import { Ic } from "./icons";

/** The short facts, in the order a fractional sizes up a company. */
export const KEY_FACTS = ["industry", "employees", "revenue", "hq", "ownership", "sellsTo", "customerSize", "businessModel", "motion"] as const;

export function KeyFacts({ i, onAll }: { i: CoInfo; onAll: () => void }) {
  if (i.c.hidden) return null;
  const rows = KEY_FACTS.filter((k) => i.c.cells[k] && fieldDef("company", k));
  if (!rows.length) return null;
  const on = rows.filter((k) => i.c.cells[k]?.s === "value").length;
  return (
    <section className="m-panel m-tabbed kf" aria-labelledby="kf-h" data-key-facts>
      <div className="m-panel-h">
        <div className="kf-head">
          <div>
            <p className="m-eyebrow tab forest">
              <Ic n="building" />
              Key facts
            </p>
            <h2 className="m-h3" id="kf-h" style={{ marginTop: 8 }}>
              {on} of {rows.length} facts on file
            </h2>
          </div>
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onAll}>
            See everything
          </button>
        </div>
      </div>
      <div className="m-panel-b">
      <dl className="kf-list">
        {rows.map((k) => {
          const cell = i.c.cells[k];
          const def = fieldDef("company", k)!;
          const t = { entity: "company" as const, id: i.c.id, field: k };
          return (
            <div key={k} className="kf-i" data-key-fact={k}>
              <dt>{shortLabel(def)}</dt>
              <dd>
                {cell.s === "value" ? (
                  <>
                    <FactTap companyId={i.c.id} field={k} cell={cell} pencil="always">
                      {k === "employees" ? `${fmtValue("company", k, cell.v)} people` : fmtValue("company", k, cell.v)}
                    </FactTap>
                    {cell.review && <ReviewMark t={t} review={cell.review} iv={cell.iv} />}
                  </>
                ) : (
                  <FactCell t={t} cell={cell} />
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      </div>
    </section>
  );
}
