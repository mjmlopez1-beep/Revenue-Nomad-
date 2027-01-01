"use client";

/**
 * Edit a seat you held, all of it in one place (owner, Dec 15, 2026: "a pretty big function is missing: editing the
 * companies I've worked at previously, and the seats"). Every fact a seat holds is one row: what is on file, and one
 * button to change it or add it. The row opens the same question the fill-in asks (Seats.tsx ChoiceAsk, TextAsk,
 * MonthAsk, RateAsk) and saves through the same fill action, so every rule (holder only, a change earns no credit, a
 * fact another member added is reported, not overwritten) stays the server's.
 *
 * The company is a tap to its page (CoLink). A seat the member added at the wrong company comes off and is added again
 * at the right one; any seat comes off with the existing "This isn't me" (notMine), behind a confirm.
 *
 * Opened from Your seats' "Edit seat" (each row), from the seat view a seat elsewhere links to (openSeatView), and on a
 * phone from the seat's card.
 */
import { useState } from "react";
import type { Cell, EngagementRec } from "@/lib/tableTypes";
import { fieldDef } from "@/lib/tableFields";
import { CompanyLogo, LockedName, fmtValue } from "../../ui/shared";
import { shown, type FactRef, type SeatInfo } from "../model";
import { useUi } from "../ui";
import { CoLink } from "../CoLink";
import { ChoiceAsk, MonthAsk, RateAsk, TextAsk, giveUpOf, type OnSaved } from "../Seats";
import { EDIT_FIELDS, editKind } from "./seatEdit";
import "./seatEditor.css";

export { EDIT_FIELDS, editKind };

const valueWords = (field: string, cell: Cell | undefined) => {
  if (cell?.s !== "value") return null;
  return field === "hours" ? `${cell.v} hours` : fmtValue("engagement", field, cell.v);
};

export function SeatEditor({ s, onSaved, onGone, onClose }: { s: SeatInfo; onSaved?: OnSaved; onGone: (id: string, message: string) => void; onClose?: () => void }) {
  const ui = useUi();
  const { i, e } = s;
  const [open, setOpen] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"remove" | "company" | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const name = i.c.hidden ? "this company" : i.c.name;
  const fn = shown(e.cells.function);
  const { fromRecords, addedIt, giveUp } = giveUpOf(e);
  const saved: OnSaved = (t, sv) => {
    onSaved?.(t, sv);
    setOpen(null);
    setNote("Saved.");
  };
  const remove = async (thenAdd: boolean) => {
    setBusy(true);
    const r = await ui.act({ type: "notMine", engagementId: e.id }, { quiet: !fromRecords });
    setBusy(false);
    if (!r.ok) return;
    onGone(e.id, r.message);
    // The seat at the right company: Add with the title filled in, the company to type (the same Add as "Add a seat").
    if (thenAdd) ui.openAdd({ mine: true, ...(shown(e.cells.role) ? { seat: { role: shown(e.cells.role)! } } : {}) });
  };
  const report = async (field: string) => {
    setBusy(true);
    await ui.act({ type: "report", entity: "engagement", id: e.id, field });
    setBusy(false);
  };
  const ask = (field: string, cell: Cell | undefined) => {
    const f = fieldDef("engagement", field);
    if (!f) return null;
    const t: FactRef = { entity: "engagement", id: e.id, field };
    const initial = cell?.s === "value" ? cell.v : undefined;
    if (field === "rate") return <RateAsk t={t} pricing={shown(e.cells.pricing)} initial={cell?.s === "value" && cell.mine ? initial : undefined} onSaved={saved} />;
    if (f.kind === "choice") return <ChoiceAsk t={t} f={f} fn={fn} initial={initial} onSaved={saved} onKeep={() => setOpen(null)} />;
    if (f.kind === "month" || f.kind === "monthOrOngoing") return <MonthAsk t={t} f={f} initial={initial} onSaved={saved} />;
    return <TextAsk t={t} f={f} initial={initial} onSaved={saved} />;
  };

  return (
    <section className="se" id={`se-${e.id}`} aria-label={`Edit your seat at ${name}`} data-seat-editor={e.id}>
      <header className="se-h">
        <CoLink id={i.c.id} className="se-co" label={i.c.hidden ? "Open this company" : `Open ${i.c.name}`}>
          <CompanyLogo name={i.c.name} domain={i.c.iconDomain ?? i.domain} hidden={i.c.hidden} seed={i.c.id} />
          <span className="se-co-t">
            <b>{i.c.hidden ? <LockedName seed={i.c.id} /> : i.c.name}</b>
            <small>Your seat</small>
          </span>
        </CoLink>
        {onClose && (
          <button type="button" className="btn btn-sm btn-ghost se-done" onClick={onClose}>
            Done editing
          </button>
        )}
      </header>
      <dl className="se-list">
        {EDIT_FIELDS.map(({ key, label, word }) => {
          const cell = e.cells[key];
          const kind = editKind(key, cell);
          const v = valueWords(key, cell);
          const on = open === key;
          return (
            <div key={key} className={`se-row${on ? " on" : ""}`} data-edit-field={key}>
              <dt>{label}</dt>
              <dd className="se-v">{v ?? (cell?.s === "reported" ? "Being checked" : <span className="se-none">Not added</span>)}</dd>
              <dd className="se-b">
                {kind === "change" || kind === "add" ? (
                  <button type="button" className={`btn btn-sm${kind === "add" ? " btn-pine" : ""}`} aria-expanded={on} disabled={busy} onClick={() => (setNote(null), setOpen(on ? null : key))}>
                    {on ? "Keep it" : `${kind === "add" ? "Add" : "Change"} ${word}`}
                  </button>
                ) : kind === "report" ? (
                  <button type="button" className="btn btn-sm btn-ghost" disabled={busy} title="Another member added this. Report it and it hides until an admin looks." onClick={() => void report(key)}>
                    Report it
                  </button>
                ) : null}
              </dd>
              {on && <dd className="se-ask">{ask(key, cell)}</dd>}
            </div>
          );
        })}
      </dl>
      {note && (
        <p className="se-note" role="status">
          {note}
        </p>
      )}
      <footer className="se-foot">
        {confirm ? (
          <div className="se-confirm" role="group" aria-label="Confirm">
            <p>{confirm === "company" ? `Wrong company? This seat comes off ${name}, with what it earned. Then add it at the right company.` : giveUp.q}</p>
            <div className="se-confirm-b">
              <button type="button" className="btn btn-sm btn-danger" disabled={busy} aria-busy={busy} onClick={() => void remove(confirm === "company")}>
                {busy ? "Removing" : confirm === "company" ? "Remove and re-add" : giveUp.go}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setConfirm(null)}>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <>
            {addedIt && (
              <button type="button" className="btn btn-sm" onClick={() => setConfirm("company")}>
                Fix the company
              </button>
            )}
            <button type="button" className="btn btn-sm se-remove" data-seat-remove onClick={() => setConfirm("remove")}>
              {giveUp.link}
            </button>
          </>
        )}
      </footer>
    </section>
  );
}

/** A seat's facts that the member can still add (the editor's Add buttons), for a line like "3 to add". */
export const toAddOf = (e: EngagementRec) => EDIT_FIELDS.filter((x) => e.cells[x.key]?.s === "empty").length;
