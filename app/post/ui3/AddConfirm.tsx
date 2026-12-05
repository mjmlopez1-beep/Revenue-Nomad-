"use client";

/**
 * "Add them" for someone the member already sees: a confirm sheet, prefilled with what Merlin and the member's own
 * contacts already say (addConfirmModel.ts), so they accept instead of typing it again. One row per fact, each with
 * its checkbox and its "+1"; the button totals them ("Add to Merlin, earn 3 credits"). Every field stays editable.
 * An email found with the member's Clay is shown locked and is never in the add. Nothing is sent until the tap.
 *
 *   useAddThem   what each "Add them" calls: builds the sheet's person (with the member's own Clay find kept apart)
 *                and opens it, or the plain "Add what you know" form when there is no name to add them by.
 *   AddConfirm   the sheet (TradingPost renders it for AddOpts.who).
 */
import { useId, useMemo, useState } from "react";
import { RELATIONSHIPS } from "@/lib/tableFields";
import { clayContactId } from "@/lib/clay/types";
import { IconCheck, IconLock, useToast } from "../../ui/shared";
import { Sheet, useUi } from "../ui";
import { clayValueOf, useClay } from "../clayClient";
import { SRC_WORDS, addWhoOf, clayLockWords, confirmButton, confirmRequest, confirmRows, confirmTotal, rowEarn, sentRows, type AddWho, type AddWhoIn, type ConfirmField, type ConfirmRow } from "./addConfirmModel";
import "./addConfirm.css";

/** Open the confirm sheet for someone the page shows (their own Clay find read here, kept apart, never sent). */
export function useAddThem() {
  const ui = useUi();
  const clay = useClay();
  return (x: AddWhoIn & { knownKey?: string | null }) => {
    const recName = x.rec?.cells.name?.s === "value";
    const clayEmail = x.rec && recName ? clayValueOf(clay.mine, "p", x.rec.id, "email") : x.knownKey ? clayValueOf(clay.mine, "k", clayContactId(x.knownKey), "email") : null;
    const who = addWhoOf({ ...x, clayEmail });
    ui.openAdd({ companyId: x.companyId, mode: "person", ...(who ? { who } : {}) });
  };
}

const LABEL: Record<ConfirmField, string> = { name: "Name", title: "Title", relationship: "How they relate to the company", email: "Their email", linkedin: "Their LinkedIn profile link" };
const HOLDER: Partial<Record<ConfirmField, string>> = { title: "Chief Revenue Officer", email: "jane@acme.com", linkedin: "linkedin.com/in/their-name" };

export function AddConfirm({ who, onClose }: { who: AddWho; onClose: () => void }) {
  const ui = useUi();
  const toast = useToast();
  const id = useId();
  const [rows, setRows] = useState<ConfirmRow[]>(() => confirmRows(who));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ field: ConfirmField | null; text: string } | null>(null);
  const total = useMemo(() => confirmTotal(ui.me, who, rows), [ui.me, who, rows]);
  const onFile = !!who.recordId;
  const set = (field: ConfirmField, patch: Partial<ConfirmRow>) => {
    setErr(null);
    setRows((rs) => rs.map((r) => (r.field === field ? { ...r, ...patch } : r)));
  };
  const type = (r: ConfirmRow, v: string) => set(r.field, { v, ...(r.fixed ? {} : { on: !!v.trim() }) });
  const nothing = !sentRows(rows).length || (!onFile && !rows.find((r) => r.field === "name")?.v.trim());
  const title = onFile ? `Add to ${who.name} on Merlin` : `Add ${who.name} to ${who.company} on Merlin`;

  const submit = async () => {
    if (busy) return;
    const req = confirmRequest(who, rows);
    if ("error" in req) return setErr({ field: req.field, text: req.error });
    if (!req.actions.length) return setErr({ field: null, text: "Tick at least one thing to add." });
    setBusy(true);
    let last = "";
    let added = 0;
    for (const a of req.actions) {
      const r = await ui.act(a, { quiet: true, silentError: true });
      if (!r.ok) {
        setBusy(false);
        const field = (a.type === "fill" ? a.field : null) as ConfirmField | null;
        return setErr({ field, text: added ? `${added} added. ${r.message}` : r.message });
      }
      added++;
      last = r.message;
    }
    setBusy(false);
    toast(req.actions.length === 1 ? last : `Added ${req.actions.length} details to ${who.name} on Merlin.`);
    onClose();
  };

  return (
    <Sheet
      title={title}
      onClose={onClose}
      dialog
      className="ac-sheet"
      footer={
        <div className="ac-foot">
          {err && !err.field && (
            <p className="ac-err" role="alert">
              {err.text}
            </p>
          )}
          {total.n > 0 && total.room < total.n && (
            <p className="ac-cap">{total.room ? `You can earn ${total.room} more ${total.room === 1 ? "credit" : "credits"} today. The rest still saves.` : `You've earned today's ${ui.me.earnCap} credits. This still saves.`}</p>
          )}
          <button type="button" className={`btn ${total.credits ? "btn-volt" : "btn-pine"} ac-go`} data-add-confirm disabled={busy || nothing} aria-busy={busy} onClick={() => void submit()}>
            {busy ? "Adding" : confirmButton(total)}
          </button>
        </div>
      }
    >
      <div className="ac-root" data-add-confirm-sheet>
        <p className="ac-lede">{onFile ? `${who.name} is on Merlin. Add what their record is missing.` : "Check each line. Untick anything you don't want to share."} Nothing is sent until you tap Add.</p>
        <ul className="ac-rows">
          {rows.map((r) => {
            const earn = rowEarn(ui.me, who, r.field);
            const fid = `${id}-${r.field}`;
            const bad = err?.field === r.field;
            return (
              <li key={r.field} className={`ac-row${r.on ? " on" : ""}`} data-row={r.field}>
                <label className="ac-check" title={r.fixed ? "Their name is what the rest is added to." : r.on ? "Untick to leave it out" : "Tick to add it"}>
                  <input type="checkbox" checked={r.on} disabled={r.fixed || !r.v.trim()} onChange={(e) => set(r.field, { on: e.target.checked })} aria-label={`Add ${LABEL[r.field].toLowerCase()}`} />
                  <span className="ac-box" aria-hidden>
                    {r.on && <IconCheck size={16} />}
                  </span>
                </label>
                <div className="ac-body">
                  <span className="ac-lbl-row">
                    <label className="ac-lbl" htmlFor={r.field === "relationship" ? undefined : fid}>
                      {LABEL[r.field]}
                    </label>
                    {earn && <span className={`ac-plus num${r.on ? "" : " off"}`}>+1</span>}
                  </span>
                  {r.field === "relationship" ? (
                    <div className="ac-chips" role="radiogroup" aria-label={LABEL.relationship}>
                      {RELATIONSHIPS.map((o) => (
                        <button key={o} type="button" role="radio" aria-checked={r.v === o} className={`ac-chip${r.v === o ? " on" : ""}`} onClick={() => set("relationship", r.v === o ? { v: "", on: false } : { v: o, on: true })}>
                          {o}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <input
                      id={fid}
                      className={`input ac-in${r.field === "email" || r.field === "linkedin" ? " mono" : ""}`}
                      type={r.field === "email" ? "email" : "text"}
                      inputMode={r.field === "email" ? "email" : r.field === "linkedin" ? "url" : undefined}
                      autoComplete="off"
                      autoCapitalize={r.field === "email" || r.field === "linkedin" ? "none" : undefined}
                      spellCheck={r.field === "email" || r.field === "linkedin" ? false : undefined}
                      maxLength={200}
                      placeholder={HOLDER[r.field] ?? ""}
                      value={r.v}
                      onChange={(e) => type(r, e.target.value)}
                      aria-invalid={bad || undefined}
                      aria-describedby={bad ? `${fid}-err` : undefined}
                    />
                  )}
                  {r.src && SRC_WORDS[r.src] && <small className="ac-src">{SRC_WORDS[r.src]}</small>}
                  {r.field === "email" && who.privateEmail && (
                    <p className="ac-lock" data-clay-private>
                      <IconLock size={14} />
                      <span>{clayLockWords(who.privateEmail)}</span>
                    </p>
                  )}
                  {bad && (
                    <p className="ac-err" id={`${fid}-err`} role="alert">
                      {err!.text}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="ac-note">Members see what you add, never your name beside it.</p>
      </div>
    </Sheet>
  );
}
