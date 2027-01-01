"use client";

/**
 * "Add them" for someone the member already sees: a confirm sheet, prefilled with what Merlin and the member's own
 * contacts already say (addConfirmModel.ts), so they accept instead of typing it again. One row per fact, each with
 * its checkbox and its "+1"; the button totals them ("Add to Merlin, earn 3 credits"). Every field stays editable.
 * An email the member's own Clay found is prefilled too, labeled "Found with your Clay": private to them until they add
 * it, then a typed fact like any other (owner decision 2026-12-05). Nothing is sent until the tap.
 *
 *   useAddThem   what each "Add them" uses: `open` builds the sheet's person (with what the member's own Clay found)
 *                and opens it, or the plain "Add what you know" form when there is no name to add them by; `words` is
 *                the button's label from the same total the sheet opens with (addThemLabel), so the two never drift.
 *   AddConfirm   the sheet (TradingPost renders it for AddOpts.who).
 */
import { earnsOf } from "@/lib/priceWords";
import { useId, useMemo, useState } from "react";
import { RELATIONSHIPS } from "@/lib/tableFields";
import { clayContactId } from "@/lib/clay/types";
import { IconCheck, useToast } from "../../ui/shared";
import { Sheet, useUi } from "../ui";
import { clayValueOf, useClay } from "../clayClient";
import { SRC_WORDS, addThemLabel, addWhoOf, clayQuickAdd, confirmButton, confirmRequest, confirmRows, confirmTotal, rowEarn, sentRows, type AddWho, type EarnLabel, type AddWhoIn, type ConfirmField, type ConfirmRow } from "./addConfirmModel";
import { creditsWord, earnMark } from "./personModel";
import "./addConfirm.css";

export type AddThemIn = AddWhoIn & { knownKey?: string | null };

/** Open the confirm sheet for someone the page shows, and the words of the button that opens it (both with what the member's own Clay found). */
export function useAddThem() {
  const ui = useUi();
  const clay = useClay();
  const whoOf = (x: AddThemIn) => {
    const recName = x.rec?.cells.name?.s === "value";
    const clayEmail = x.rec && recName ? clayValueOf(clay.mine, "p", x.rec.id, "email") : x.knownKey ? clayValueOf(clay.mine, "k", clayContactId(x.knownKey), "email") : null;
    return addWhoOf({ ...x, clayEmail });
  };
  return {
    open: (x: AddThemIn) => {
      const who = whoOf(x);
      ui.openAdd({ companyId: x.companyId, mode: "person", ...(who ? { who } : {}) });
    },
    /** One tap from the Clay box for someone with no record: their name and the email their Clay found (clayQuickAdd). */
    quick: (x: AddThemIn) => {
      const who = whoOf(x);
      return who ? clayQuickAdd(ui.me, who) : null;
    },
    /** Someone from the member's own import who reads as made up (addConfirmModel AddWho.junk): no "Add them" for them. */
    junk: (x: AddThemIn): boolean => !!whoOf(x)?.junk,
    /** "Add them" and its "+4 credits" coin, or null with no name to add them by (the caller keeps its own words). */
    words: (x: AddThemIn): EarnLabel | null => {
      const who = whoOf(x);
      return who ? addThemLabel(ui.me, who) : null;
    },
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
          <button type="button" className={`btn ${total.credits ? "btn-volt" : "btn-pine"} ac-go`} data-add-confirm {...(busy ? {} : earnMark(confirmButton(total).amt, confirmButton(total).words))} disabled={busy || nothing} aria-busy={busy} onClick={() => void submit()}>
            {busy ? "Adding" : confirmButton(total).words}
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
                    {earn && <span className={`ac-plus num${r.on ? "" : " off"}`}>+{creditsWord(earnsOf(r.field))}</span>}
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
                      className={`input ac-in${r.field === "email" || r.field === "linkedin" ? " raw" : ""}`}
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
