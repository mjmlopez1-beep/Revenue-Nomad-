"use client";

/**
 * One fact as a row (FieldRow) with where it came from and Confirm and Report, a purchase that opens more than one fact (PairLock), and a list of facts with the empty ones as add pills (FieldList).
 * Moved out of Drawer.tsx: the record drawer (phones, RN_UI2 off) and the company page (company/CompanyPage.tsx) both draw these.
 */
import { confirmHelp as confirmHelpOf, confirmPrice, verifiedWords } from "@/lib/confirmWords";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Action, Cell } from "@/lib/tableTypes";
import { cleanValue, fieldDef, fixable, type Entity } from "@/lib/tableFields";
import { AddPill, IconCheck, IconChevron, LockPill, fmtValue, val } from "../../../ui/shared";
import { cellKey, shown, waitWords, type FactRef } from "../../model";
import { Anchored, addEarns, contactSource, FactCell, FactValue, FieldInput, QuietLock, Sheet, ZeroCredits, shortLabel, useUi, type Ui } from "../../ui";
import { sendSignal } from "../../ProOffer";
import { websiteSourceWords } from "@/lib/leaders/types";
import { OWNSITE_SAY } from "@/lib/ownsites/types";
import { STARTER_SAY } from "@/lib/starter/types";
import { likelyWords } from "@/lib/leaders/likely";
import { plural } from "../../hooks";
import { marksConfirmed } from "../../display";
import { earnsNow, listOf, useEnv, useEscape } from "./env";
import type { ClayField, ClayKind } from "@/lib/clay/types";
import { ClayButton, ClayValue, useClayFind } from "../../clay/Clay";

/** An add pill for a missing fact. The "+1" shows only when adding it earns a credit today. */
export function AddFact({ t, label }: { t: FactRef; label?: string }) {
  const ui = useUi();
  const env = useEnv();
  const ref = useRef<HTMLSpanElement>(null);
  const k = cellKey(t.id, t.field);
  const f = fieldDef(t.entity, t.field);
  // The member's own rate, shared for the benchmarks only: not missing, and not on the seat either.
  if (t.entity === "engagement" && t.field === "rate" && ui.me.benchRates?.some((b) => b.engagementId === t.id))
    return (
      <span data-cell={k} className="tp-benchonly" title="You shared this rate for the benchmarks only. It is never shown with your name or the seat. Your seats can put it on the seat.">
        Rate in the benchmarks only
      </span>
    );
  return (
    <span ref={ref} data-cell={k} className={ui.pulse === k ? "tp-pulse" : undefined}>
      <AddPill label={label ?? (f ? shortLabel(f) : t.field)} earn={earnsNow(ui, env, t) && addEarns(ui.me, t)} onAdd={() => ref.current && ui.edit(ref.current, t)} />
    </span>
  );
}

/* ---------- one fact ---------- */

export const REPORT_BLOCKED = "Reporting opens once you've added a fact of your own. Add one, then you can report this.";

/** What the member can do with a visible fact, and the words for it. */
export function factInfo(t: FactRef, cell: Cell, ui: Ui, own: boolean, listed: boolean, fixed: boolean) {
  const v = cell.s === "value" && !cell.system ? cell : null;
  const gated = !!fieldDef(t.entity, t.field)?.gated;
  // A fix waiting for a second member (Cell.fix): its maker sees their value, so nothing here is theirs to confirm or report.
  const fixMine = !!v?.fix?.mine;
  // Their own name on their own seat is not theirs to confirm or report ("This isn't me" on Your seats unlinks it).
  // A name from public profiles nobody verified has its own three choices instead (Verify, app/post/Verify.tsx).
  const canCheck = !!v && !v.mine && !v.member?.you && !v.unverified && !fixMine;
  // A free fact can be reported once the member has added one of their own. A fact they paid for, or one on their own seat, always.
  const reportBlocked = canCheck && !gated && !own && ui.me.added === 0;
  const admin = !!v && ui.me.admin && !v.from;
  // The member's own fact can be edited, except a name they put on an open role ("This isn't me" on Your seats undoes that).
  // A seat holder can also fix the function on their own seat, whoever set it (our records included).
  const ownFn = own && t.entity === "engagement" && t.field === "function";
  // What the company's website says about how it sells: any member who knows better can put their own answer in its place.
  const fromSite = !!v && t.entity === "company" && v.from === "website";
  const canEdit = (!!v?.mine || (!!v && ownFn) || fromSite) && !fixed;
  // Fix it: a company fact the member can see and didn't add. While another member's fix waits, they pick between the two instead.
  // An admin fixes any company fact they see, and it changes for everyone at once (perform "fix"): their own included.
  const adminFix = !!v && ui.me.admin && fixable(t.entity, t.field) && !fixed;
  const canPick = !!v?.fix && !fixMine && canCheck && !adminFix;
  const canFix = adminFix || (canCheck && fixable(t.entity, t.field) && !canEdit && !v?.fix) || fixMine;
  const source = !v
    ? ""
    : v.from === "pattern"
      ? `${likelyWords(v.likely ?? 0)}. Not verified`
      : v.from === "ownsite"
        ? OWNSITE_SAY
      : v.from === "starter"
        ? STARTER_SAY
      : v.from === "website"
        ? websiteSourceWords(v.checked)
        : v.from === "records"
          ? "From Merlin's own research"
          : v.from === "research"
            ? "From Merlin's own research"
            : v.from === "posting"
              ? "From the job posting"
              : v.mine
                ? v.claimed
                  ? "You claimed this"
                  : "You added this"
                : t.field === "rate"
                  ? "Shared by a member"
                  : "Added by a member";
  const confirmHelp = confirmHelpOf(v?.s === "value" ? v : null);
  const back = gated && !own ? " You get the credit back if Merlin removes it." : "";
  const reportHelp = own
    ? "It hides for everyone until Merlin reviews it."
    : listed && v?.from === "posting"
      ? `It hides for you now. Others still see it while the posting is listed.${back}`
      : `It hides for you now and for everyone after a second report.${back}`;
  // A person's email or phone the member sees is never confirmed (owner rule, Dec 16, 2026): reported, never confirmed.
  const canConfirm = canCheck && !(t.entity === "contact" && (t.field === "email" || t.field === "phone"));
  return { canCheck, canConfirm, canEdit: canEdit && !adminFix, canFix, canPick, fixMine, adminFix, reportBlocked, admin, source, confirmHelp, reportHelp, tappable: !!v && (canCheck || canEdit || admin || adminFix || fixMine || !!v.fix) };
}
export type FactInfo = ReturnType<typeof factInfo>;
export type Step = null | "report" | "blocked" | "remove";
/** The fact sheet's steps: Report and Remove's question, and Fix it's input. */
type SheetStep = Step | "fix";

/** A fix waiting for a second member, in plain words under the value: what is pending, and for whom. */
export function fixLine(cell: Cell): string | null {
  if (cell.s !== "value" || !cell.fix) return null;
  if (cell.fix.mine) return "Your fix. Others see it once 1 more member agrees.";
  if (cell.mine) return `A member says it's ${cell.fix.v}. Waiting on 1 more member.`;
  return "A member fixed this. Pick which is right.";
}

/**
 * At rest: how many members confirmed it, else, for a fact the posting gave, "From the posting".
 * Most facts come from our records, so saying so on every row would be noise: the seat's own
 * source line, the tooltips and the fact sheet carry it. A name nobody verified gets no tick
 * (it would read as verified): its Verify button says how many members confirmed it.
 */
export function Provenance({ cell, source }: { cell: Cell; source: string }) {
  if (cell.s !== "value" || cell.system) return null;
  if (cell.ver > 0 && marksConfirmed(cell)) {
    const say = [`Confirmed by ${plural(cell.ver, "member")}`, verifiedWords(cell.vat)].filter(Boolean).join(". ");
    // The tick and the count are what a sighted member reads; a screen reader hears the sentence.
    return (
      <span className="tp-ver num" title={`${source}. ${say}.`}>
        <IconCheck size={11} /> <span aria-hidden>{cell.ver}</span>
        <span className="sr-only">{say}</span>
      </span>
    );
  }
  if (cell.from === "posting")
    return (
      <span className="tp-from" title="From the job posting">
        From the posting
      </span>
    );
  // How a company sells, read from its own website, says so and when.
  if (cell.from === "website" && cell.checked)
    return (
      <span className="tp-from" title={`${source}. A member's own answer replaces it.`}>
        From its website
      </span>
    );
  // An email read from the seat holder's own website says so.
  if (cell.from === "ownsite")
    return (
      <span className="tp-from" title={`${OWNSITE_SAY}: the address they publish on their own firm's website.`}>
        {OWNSITE_SAY}
      </span>
    );
  // An email from Merlin's starter set says so.
  if (cell.from === "starter")
    return (
      <span className="tp-from" title={`${STARTER_SAY}: a verified work address from Merlin's starter set.`}>
        {STARTER_SAY}
      </span>
    );
  // A likely email always says so, confirmed or not: it is never shown as verified.
  if (cell.from === "pattern")
    return (
      <span className="tp-from tp-likely" title={`${likelyWords(cell.likely ?? 0)}. Not verified.`}>
        Likely
      </span>
    );
  return null;
}

/** The second step of Report and Remove, and the reason Report is not open yet. Full width under the row. */
export function RowAsk({ t, f, step, onDone }: { t: FactRef; f: FactInfo; step: Exclude<Step, null>; onDone: () => void }) {
  const ui = useUi();
  const [busy, setBusy] = useState(false);
  const run = async (a: Action) => {
    setBusy(true);
    await ui.act(a);
    setBusy(false);
    onDone();
  };
  if (step === "blocked")
    return (
      <div className="tp-frow-ask" role="group" aria-label="Report">
        <p>{REPORT_BLOCKED}</p>
        <span className="tp-frow-ask-acts">
          <button type="button" className="tp-tbtn" autoFocus onClick={onDone}>
            OK
          </button>
        </span>
      </div>
    );
  const remove = step === "remove";
  return (
    <div className="tp-frow-ask" role="group" aria-label={remove ? "Remove this fact" : "Report this fact"}>
      <p>
        {remove
          ? "Remove this fact? The field opens again. The member who added it loses the credit it earned, and anyone who paid to see it gets theirs back."
          : `Report this as wrong? ${f.reportHelp}`}
      </p>
      <span className="tp-frow-ask-acts">
        <button type="button" className="tp-tbtn tp-tbtn-red" autoFocus disabled={busy} aria-busy={busy} onClick={() => run({ type: remove ? "adminRemove" : "report", ...t })}>
          {busy ? (remove ? "Removing" : "Reporting") : remove ? "Remove it" : "Report it"}
        </button>
        <button type="button" className="tp-tbtn" onClick={onDone}>
          Cancel
        </button>
      </span>
    </div>
  );
}

/**
 * [ux ws3] Confirm and Report (and an admin's Remove) in one "⋯" menu at the end of the row: one
 * button a row instead of two or three, a real menu (Up, Down, Esc), and a tap opens it the same.
 */
export function RowMore({ t, cell, f, label, setStep, onSheet }: { t: FactRef; cell: Cell; f: FactInfo; label: string; setStep: (s: Step) => void; onSheet?: (start?: "fix") => void }) {
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  // The menu hands focus back to ⋯ as it closes; the step it opened takes it after that.
  const pick = (go: () => void) => {
    setOpen(false);
    setTimeout(go);
  };
  const what = `${label}: confirm or report`;
  const confirmed = cell.s === "value" && !!cell.iv && !cell.pay;
  return (
    <>
      <button ref={btn} type="button" className="tp-tbtn tp-rowmore" aria-haspopup="menu" aria-expanded={false} aria-label={what} title="Confirm or report" onClick={() => setOpen((x) => !x)}>
        <span aria-hidden>⋯</span>
      </button>
      {open && btn.current && (
        <Anchored anchor={btn.current} onClose={() => setOpen(false)} width={260} className="tp-menu tp-rowmore-menu" align="end" label={what}>
          {f.canPick && onSheet && (
            <button type="button" role="menuitem" className="tp-menu-item" onClick={() => pick(() => onSheet())}>
              <span>Which is right?</span>
              <span className="tp-menu-hint">A member fixed it</span>
            </button>
          )}
          {f.canConfirm &&
            !(cell.s === "value" && cell.fix) &&
            (confirmed ? (
              <div className="tp-menu-group" role="presentation">
                You confirmed this
              </div>
            ) : (
              <button type="button" role="menuitem" className="tp-menu-item" title={f.confirmHelp} onClick={() => pick(() => void ui.act({ type: "verify", ...t }))}>
                <span>{cell.s === "value" && cell.pay ? "Confirm it, earn 1 credit" : "Confirm · no credit"}</span>
                <span className="tp-menu-hint">{cell.s === "value" && !cell.pay && cell.from ? "Merlin's research" : "It's right"}</span>
              </button>
            ))}
          {f.canFix && onSheet && (
            <button type="button" role="menuitem" className="tp-menu-item" onClick={() => pick(() => onSheet("fix"))}>
              <span>Fix it</span>
              <span className="tp-menu-hint">Put in the right one</span>
            </button>
          )}
          {f.canCheck && (
            <button
              type="button"
              role="menuitem"
              className="tp-menu-item"
              aria-disabled={f.reportBlocked || undefined}
              title={f.reportBlocked ? REPORT_BLOCKED : undefined}
              onClick={() => pick(() => setStep(f.reportBlocked ? "blocked" : "report"))}
            >
              <span>Report</span>
              <span className="tp-menu-hint">It&apos;s wrong</span>
            </button>
          )}
          {f.admin && (
            <button type="button" role="menuitem" className="tp-menu-item tp-menu-red" onClick={() => pick(() => setStep("remove"))}>
              <span>Remove</span>
              <span className="tp-menu-hint">Admins</span>
            </button>
          )}
        </Anchored>
      )}
    </>
  );
}

/** Desktop: "You added this · Edit", and the row's "⋯" (Confirm and Report) on its hover and focus. */
export function Meta({ t, cell, f, step, setStep, label, onSheet }: { t: FactRef; cell: Cell; f: FactInfo; step: Step; setStep: (s: Step) => void; label: string; onSheet?: (start?: "fix") => void }) {
  const ui = useUi();
  if (cell.s !== "value" || cell.system) return null;
  // Where the fact came from and Confirm and Report share one place at the end of the row: in the
  // 440px record the buttons show over that note on hover, so they never squeeze or cover the value.
  return (
    <span className="tp-meta">
      <span className="tp-meta-info">
        <Provenance cell={cell} source={f.source} />
        {cell.mine && !cell.fix && <span className="tp-yours">{cell.claimed ? "You claimed this" : "You added this"}</span>}
        {fixLine(cell) && <span className="tp-yours tp-fixnote">{fixLine(cell)}</span>}
      </span>
      {f.canEdit && (
        <button type="button" className="tp-tbtn" onClick={(e) => ui.edit(e.currentTarget, t, cell.v)}>
          Edit
        </button>
      )}
      {f.fixMine && onSheet && (
        <button type="button" className="tp-tbtn" onClick={() => onSheet("fix")}>
          Change your fix
        </button>
      )}
      {(f.canCheck || f.admin) && (
        <span className={`tp-meta-acts${step ? " off" : ""}`}>
          <RowMore t={t} cell={cell} f={f} label={label} setStep={setStep} onSheet={onSheet} />
        </span>
      )}
    </span>
  );
}

/**
 * The fact sheet (touch screens, and on desktop from the row's menu as a dialog): the fact, where it came from, and
 * what the member can do about it, in big rows. This is right (confirm), Fix it (the same input as adding the fact,
 * every choice shown), This is wrong (report, for a value with no replacement). While another member's fix waits for
 * a second member, "Which is right?" shows both values to pick from. `start`: open straight at Fix it.
 */
export function FactSheet({
  t,
  cell,
  label,
  f,
  display,
  anchor,
  onClose,
  dialog,
  start,
}: {
  t: FactRef;
  cell: Cell;
  label: string;
  f: FactInfo;
  display: ReactNode;
  anchor: HTMLElement | null;
  onClose: () => void;
  dialog?: boolean;
  start?: "fix";
}) {
  const ui = useUi();
  const [step, setStep] = useState<SheetStep>(start ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const def = fieldDef(t.entity, t.field);
  const [draft, setDraft] = useState(cell.s === "value" && cell.fix?.mine ? cell.v : "");
  // Edit in the sheet itself, where it opened away from the full record (the company view's Key facts and header): a
  // member's own fact, or how the company sells as its website says it, saved as their own (perform "fill").
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const qid = useId();
  useEscape(true, () => (step && step !== start ? (setStep(null), setErr(null)) : onClose()), ref);
  // Focus moves into the sheet, and back to the row when it closes.
  useEffect(() => {
    (ref.current?.querySelector<HTMLElement>("button.tp-fs-pickbtn, button.tp-fs-row") ?? ref.current?.closest(".tp-sheet")?.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    return () => {
      if (anchor?.isConnected && (document.activeElement === document.body || !document.activeElement)) anchor.querySelector<HTMLElement>(".tp-frow-btn")?.focus({ preventScroll: true });
    };
  }, [anchor]);
  if (cell.s !== "value") return null;
  const run = async (a: Action, keepOpen = false) => {
    setBusy(true);
    setErr(null);
    // Fix it and Which is right? say a refusal (the day's fixes used, say) right here in the sheet, never a silent stop.
    const r = await ui.act(a, keepOpen ? { silentError: true } : undefined);
    setBusy(false);
    if (r.ok) onClose();
    else if (keepOpen) setErr(r.message || "That didn't go through. Try again.");
  };
  const fix = (raw: string) => {
    if (!def) return;
    const { error, value } = cleanValue(def, raw);
    if (error) return setErr(error);
    if (!f.fixMine && value === cell.v) return setErr(editing ? "That's what it says now." : "That's what it says now. If it's right, tap This is right.");
    if (editing) return void run({ type: "fill", entity: t.entity, id: t.id, field: t.field, value: value! }, true);
    void run({ type: "fix", entity: t.entity, id: t.id, field: t.field, value: value! }, true);
  };
  const remove = step === "remove";
  const shown = (v: string) => fmtValue(t.entity, t.field, v);
  // One tap saves a single choice; text and several picks save with the button.
  const oneTap = def?.kind === "choice" && !def.multi;
  const was = cell.fix?.mine ? cell.fix.was : null;
  return (
    <Sheet title={label} onClose={onClose} dialog={dialog} className="tp-fsheet-fix">
      <div ref={ref} className="tp-fs">
        {step !== "fix" && (
          <>
            <div className="tp-fs-val">{display}</div>
            <p className="tp-fs-src">
              {f.fixMine && was
                ? `Your fix. Everyone else sees ${shown(was)} until 1 more member agrees. You earn 1 credit then.`
                : cell.mine && cell.fix
                  ? `${f.source}. A member says it's ${shown(cell.fix.v)}. It changes for everyone if 1 more member agrees.`
                  : `${f.source}${cell.ver > 0 ? `. Confirmed by ${plural(cell.ver, "member")}.` : "."}${verifiedWords(cell.vat) ? ` ${verifiedWords(cell.vat)}.` : ""}`}
            </p>
          </>
        )}
        {f.canPick && cell.fix && !step && (
          <div className="tp-fs-pick" role="group" aria-labelledby={qid}>
            <p className="tp-fs-pick-q" id={qid}>
              Which is right?
            </p>
            <button type="button" className="tp-fs-pickbtn" disabled={busy} aria-busy={busy} onClick={() => void run({ type: "pickFix", entity: t.entity, id: t.id, field: t.field, pick: "old" }, true)}>
              <b>{shown(cell.v)}</b>
              <span>What it says now · earn 1 credit</span>
            </button>
            <button type="button" className="tp-fs-pickbtn" disabled={busy} aria-busy={busy} onClick={() => void run({ type: "pickFix", entity: t.entity, id: t.id, field: t.field, pick: "fix" }, true)}>
              <b>{shown(cell.fix.v)}</b>
              <span>A member&apos;s fix · earn 1 credit</span>
            </button>
          </div>
        )}
        {step === "fix" && def && (
          <div className="tp-fs-fix" role="group" aria-labelledby={qid}>
            <p className="tp-fs-pick-q" id={qid}>
              {f.fixMine && !editing && !f.adminFix ? "Change your fix" : `What's the right ${factWord(label)}?`}
            </p>
            <p className="tp-fs-src">
              {f.fixMine && was ? `Everyone else sees ${shown(was)}.` : `It says ${shown(cell.v)} now.`}{" "}
              {editing ? "" : f.adminFix ? "Your fix shows for everyone right away." : "You see your fix right away. Everyone else sees it once 1 more member agrees."}
            </p>
            <FieldInput f={def} value={draft} onChange={(v) => (setDraft(v), setErr(null))} onSave={(v) => (setDraft(v), fix(v))} autoFocus big aria={{ "aria-labelledby": qid }} />
            {err && (
              <p className="tp-ed-err" role="alert">
                {err}
              </p>
            )}
            <div className="tp-fs-ask-acts">
              <button type="button" className="btn btn-lg" onClick={() => (start ? onClose() : (setStep(null), setErr(null)))}>
                Cancel
              </button>
              {!oneTap && (
                <button type="button" className="btn btn-lg btn-volt" disabled={busy || !draft.trim()} aria-busy={busy} onClick={() => fix(draft)}>
                  {busy ? "Saving" : editing ? "Save" : "Save fix"}
                </button>
              )}
            </div>
          </div>
        )}
        {step !== "fix" && err && (
          <p className="tp-ed-err" role="alert">
            {err}
          </p>
        )}
        {step !== "fix" && (
          <div className="tp-fs-rows">
            {f.canEdit && (
              <button
                type="button"
                className="tp-fs-row"
                onClick={() => {
                  if (!anchor) return (setErr(null), setDraft(cell.v), setEditing(true), setStep("fix"));
                  onClose();
                  ui.edit(anchor, t, cell.v);
                }}
              >
                <b>Edit</b>
                <span>Fix it or bring it up to date. Edits earn no credit.</span>
              </button>
            )}
            {f.canConfirm &&
              !cell.fix &&
              (cell.iv && !cell.pay ? (
                <div className="tp-fs-row is-done">
                  <b>
                    <IconCheck size={13} /> You confirmed this
                  </b>
                </div>
              ) : (
                <button type="button" className="tp-fs-row" disabled={busy} aria-busy={busy} onClick={() => run({ type: "verify", ...t })}>
                  <b>This is right · {confirmPrice(cell)}</b>
                  <span>{f.confirmHelp}</span>
                </button>
              ))}
            {f.canFix && !step && (
              <button type="button" className="tp-fs-row" data-fix-it onClick={() => (setErr(null), setEditing(false), setStep("fix"))}>
                <b>{f.fixMine && !f.adminFix ? "Change your fix" : "Fix it"}</b>
                <span>{f.adminFix ? "Admins only. It changes for everyone right away." : f.fixMine ? "Pick or type the right one." : "Put in the right one. You earn 1 credit once another member agrees."}</span>
              </button>
            )}
            {f.canCheck &&
              (f.reportBlocked ? (
                <div className="tp-fs-row is-off" aria-disabled="true">
                  <b>This is wrong</b>
                  <span>{REPORT_BLOCKED}</span>
                </div>
              ) : step === "report" ? null : (
                <button type="button" className="tp-fs-row" onClick={() => setStep("report")}>
                  <b>{f.canFix || f.canPick ? "Wrong, and I don't know the right one" : "This is wrong"}</b>
                  <span>{f.reportHelp}</span>
                </button>
              ))}
            {f.admin && step !== "remove" && step !== "report" && (
              <button type="button" className="tp-fs-row tp-fs-red" onClick={() => setStep("remove")}>
                <b>Remove this fact</b>
                <span>Admins only. The field opens again and the credits it moved go back.</span>
              </button>
            )}
            {(step === "report" || remove) && (
              <div className="tp-fs-ask" role="group">
                <p>{remove ? "Remove this fact? The member who added it loses the credit it earned, and anyone who paid to see it gets theirs back." : `Report this as wrong? ${f.reportHelp}`}</p>
                <div className="tp-fs-ask-acts">
                  <button type="button" className="btn btn-lg" onClick={() => setStep(null)}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn-lg tp-btn-red" autoFocus disabled={busy} aria-busy={busy} onClick={() => run({ type: remove ? "adminRemove" : "report", ...t })}>
                    {busy ? (remove ? "Removing" : "Reporting") : remove ? "Remove it" : "Report it"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

/**
 * The same sheet for a company fact shown outside the full record (the company view, Targets): tapping the fact opens it.
 * `cell` as the view has it. Nothing opens for a fact the member can't act on (a lock, an empty field, Merlin's own text).
 */
export function CompanyFactSheet({ companyId, field, cell, label, onClose }: { companyId: string; field: string; cell: Cell; label?: string; onClose: () => void }) {
  const ui = useUi();
  const t: FactRef = { entity: "company", id: companyId, field };
  const def = fieldDef("company", field);
  if (cell.s !== "value" || !def) return null;
  const f = factInfo(t, cell, ui, false, false, false);
  return <FactSheet t={t} cell={cell} label={label ?? shortLabel(def)} f={f} display={<FactValue t={t} v={cell.v} />} anchor={null} onClose={onClose} dialog />;
}
/** A company fact the member can tap to act on (CompanyFactSheet opens for it). */
export function factTappable(companyId: string, field: string, cell: Cell | undefined, ui: Ui): boolean {
  if (!cell || cell.s !== "value") return false;
  return factInfo({ entity: "company", id: companyId, field }, cell, ui, false, false, false).tappable;
}

/**
 * One fact: its label, its value, and what the member can do with it. `own`: a fact on the
 * member's own seat. `listed`: the seat is an open role whose posting is still up.
 */
export function FieldRow({
  t,
  cell,
  label,
  own = false,
  listed = false,
  fixed = false,
  render,
  note,
  waits,
  noun,
}: {
  t: FactRef;
  cell: Cell;
  label: string;
  own?: boolean;
  listed?: boolean;
  /** The member's own value here can't be edited. */
  fixed?: boolean;
  render?: (v: string) => ReactNode;
  note?: ReactNode;
  /** A locked fact that opens only after another purchase (AFTER_NAME, AFTER_COMPANY): a quiet lock, nothing to spend. */
  waits?: string | null;
  /** What the lock opens, where its label says more than "Unlock" ("who held it"). */
  noun?: string;
}) {
  const ui = useUi();
  const env = useEnv();
  const [step, setStep] = useState<Step>(null);
  // The fact sheet: open (a tap on a phone, Which is right? on desktop), or open at Fix it.
  const [sheet, setSheet] = useState<false | "view" | "fix">(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const f = factInfo(t, cell, ui, own, listed, fixed);
  useEscape(step !== null, () => setStep(null));
  // Back from a step: focus returns to the control that opened it.
  const opener = useRef<HTMLElement | null>(null);
  const open = (s: Step) => {
    opener.current = document.activeElement as HTMLElement | null;
    setStep(s);
  };
  const done = () => {
    setStep(null);
    setTimeout(() => opener.current?.isConnected && opener.current.focus({ preventScroll: true }));
  };
  const words = cell.s === "locked" ? waitWords(waits) : null;
  const value = words && waits ? <QuietLock words={words} tip={waits} /> : <FactCell t={t} cell={cell} render={render} noun={noun} />;
  // Where a locked email or phone came from: small, under the label.
  const src = words ? null : contactSource(t, cell);
  const from = src ? <small className="cu-src">{src}</small> : null;
  if (env.touch) {
    const tap = f.tappable;
    const text = cell.s === "value" ? cell.v : "";
    // The confirmations tick, never beside a name nobody verified (Verify says how many confirmed it).
    const ticked = cell.s === "value" && cell.ver > 0 && marksConfirmed(cell);
    return (
      <div className={`tp-frow${tap ? " tp-frow-tap" : ""}`} ref={rowRef}>
        <span className="tp-frow-l">
          {label}
          {from}
        </span>
        <span className="tp-frow-v">
          {value}
          {note}
          {cell.s === "value" && cell.mine && !cell.fix && <span className="tp-frow-cap">{cell.claimed ? "You claimed this" : "You added this"}</span>}
          {fixLine(cell) && <span className="tp-frow-cap tp-fixnote">{fixLine(cell)}</span>}
        </span>
        {(tap || ticked) && (
          <span className="tp-meta" aria-hidden>
            {ticked && cell.s === "value" && (
              <span className="tp-ver num">
                <IconCheck size={11} /> {cell.ver}
              </span>
            )}
            {tap && <IconChevron dir="right" size={14} />}
          </span>
        )}
        {tap && (
          <button
            type="button"
            className="tp-frow-btn"
            aria-haspopup="dialog"
            aria-label={`${label}, ${text}. ${f.fixMine ? "Your fix. Open to change it." : f.canPick ? "A member fixed this. Open to pick which is right." : f.canEdit ? (cell.s === "value" && cell.mine ? "You added this. Open to edit it." : "Open to edit it.") : f.canFix ? "Open to confirm, fix or report it." : f.canCheck ? "Open to confirm or report it." : "Open it."}`}
            onClick={() => setSheet("view")}
          />
        )}
        {sheet && (
          <FactSheet
            t={t}
            cell={cell}
            label={label}
            f={f}
            display={cell.s === "value" ? (render ? render(cell.v) : <FactValue t={t} v={cell.v} />) : null}
            anchor={rowRef.current}
            onClose={() => setSheet(false)}
          />
        )}
      </div>
    );
  }
  const sheetNow = sheet && cell.s === "value" && (
    <FactSheet
      t={t}
      cell={cell}
      label={label}
      f={f}
      display={render ? render(cell.v) : <FactValue t={t} v={cell.v} />}
      anchor={rowRef.current}
      onClose={() => setSheet(false)}
      dialog
      start={sheet === "fix" ? "fix" : undefined}
    />
  );
  return (
    <div className={`tp-frow${step ? " tp-frow-asking" : ""}`} ref={rowRef}>
      <span className="tp-frow-l">
        {label}
        {from}
      </span>
      <span className="tp-frow-v">
        {value}
        {note}
      </span>
      <Meta t={t} cell={cell} f={f} step={step} setStep={open} label={label} onSheet={(st) => setSheet(st ?? "view")} />
      {step && <RowAsk t={t} f={f} step={step} onDone={done} />}
      {sheetNow}
    </div>
  );
}

/** How the one row for an open role's locked role, posting and rate names its parts. */
export const GROUP_LABEL: Record<string, [string, string]> = {
  role: ["Role", "the role"],
  posting: ["posting", "the job posting"],
  rate: ["rate", "the posted rate"],
  name: ["name", "the name"],
  title: ["title", "the title"],
};

/**
 * One purchase that opens more than one fact: one row, one lock, one price. An open role's
 * posting and rate (and the company with them while it is hidden). A person's name and title
 * ("Unlock name and title · 1 credit"). Who held a seat and their role ("Unlock who held it · 1
 * credit"). `fields` are the ones still locked, in order. `waits`: the purchase opens only after
 * another one (a locked company's people and seat holders), so the row is a quiet lock.
 */
export function PairLock({ entity = "engagement", id, hidden, fields, waits }: { entity?: Entity; id: string; hidden: boolean; fields: string[]; waits?: string | null }) {
  const ui = useUi();
  const lead = fields[0];
  const t = { entity, id, field: lead };
  const person = entity === "contact";
  const seat = entity === "engagement" && fields.includes("operator");
  const ref = useRef<HTMLSpanElement>(null);
  const [zero, setZero] = useState(false);
  const busy = fields.some((f) => ui.busy.has(cellKey(id, f)));
  const names = fields.map((f) => GROUP_LABEL[f]?.[1] ?? f);
  const label = seat
    ? "Held by and role"
    : listOf(fields.map((f, k) => (k === 0 ? (GROUP_LABEL[f]?.[0] ?? f).replace(/^./, (x) => x.toUpperCase()) : GROUP_LABEL[f]?.[0] ?? f)));
  const words = waitWords(waits);
  if (words && waits)
    return (
      <div className="tp-frow">
        <span className="tp-frow-l">{label}</span>
        <span className="tp-frow-v" data-cell={cellKey(id, lead)}>
          <QuietLock words={words} tip={waits} />
        </span>
      </div>
    );
  const broke = ui.me.credits <= 0;
  // Today's unlocks are used up and credits are left: it says when, and spends nothing.
  const later = !broke && ui.me.unlocksLeft === 0;
  return (
    <div className="tp-frow">
      <span className="tp-frow-l">{label}</span>
      <span className="tp-frow-v">
        <span className="tp-cell" data-cell={cellKey(id, lead)} ref={ref}>
          <LockPill
            what={person ? "this person's name and title" : seat ? "who held this seat and their role" : listOf(hidden ? ["the company", ...names] : names)}
            noun={person ? "name and title" : seat ? "who held it" : undefined}
            busy={busy}
            later={later}
            broke={broke}
            onUnlock={() => {
              if (ui.me.credits > 0) return ui.unlock(t);
              sendSignal("wall", person || seat ? lead : "role");
              setZero(true);
            }}
          />
          {zero && ui.me.credits <= 0 && ref.current && <ZeroCredits anchor={ref.current} id={id} onClose={() => setZero(false)} />}
        </span>
      </span>
    </div>
  );
}

/** A person's email always carries the find-email button (clay/Clay.tsx). Email only: never a phone. */
const CLAY_FIELDS: ClayField[] = ["email"];
/** A fact's name inside a question, written out: "headquarters", never "hq" (fresh-eyes fix-company-fact-5). Short forms keep their capitals. */
export const factWord = (label: string) => (/^hq$/i.test(label.trim()) ? "headquarters" : /^[A-Z0-9]{2,}$/.test(label.trim()) ? label.trim() : label.toLowerCase());

/**
 * A person's email or phone row with Clay: the member's own Clay value when their Clay found one
 * ("Found with your Clay · Private to you until you add it"); "Not on file" with Enrich with Clay right beside it when
 * nothing is; else the row as it is (a value on file, or one to open for a credit).
 */
function ClayRow({ t, cell, label, clay, note, waits }: { t: FactRef; cell: Cell | undefined; label: string; clay: { kind: ClayKind; id: string; who?: string }; note?: ReactNode; waits?: string | null }) {
  const k = useClayFind(clay.kind, clay.id, t.field as ClayField, clay.who);
  if (k.value)
    return (
      <div className="tp-frow tp-frow-clayval">
        <span className="tp-frow-l">{label}</span>
        <span className="tp-frow-v">
          <ClayValue value={k.value} label={label} />
          {k.line}
        </span>
      </div>
    );
  if (!cell || cell.s === "empty")
    return (
      <div className="tp-frow">
        <span className="tp-frow-l">{label}</span>
        <span className="tp-frow-v">
          <span className="cy-fill">
            <span className="cy-fill-a">
              <span className="cy-none">Not on file</span>
              <ClayButton f={k} kind={clay.kind} id={clay.id} field={t.field as ClayField} who={clay.who} />
            </span>
            {k.line}
          </span>
        </span>
      </div>
    );
  return <FieldRow t={t} cell={cell} label={label} note={<>{note}{k.line}</>} waits={waits} />;
}

/** Empty fields people add most often come first. */
export const EMPTY_FIRST = ["role", "reason", "rate", "status"];
export const emptyRank = (f: string) => (EMPTY_FIRST.includes(f) ? EMPTY_FIRST.indexOf(f) : EMPTY_FIRST.length);

/**
 * Known and locked fields as rows; the empty ones as a compact row of add pills (three, then
 * "Show N more"). `noAdd`: empty fields that take nothing here (an open role has no start or
 * seat holder yet, a person the member can't see yet takes no contact details). `pair`: fields
 * that unlock together, drawn as one row while two or more are locked. `waits`: why a locked field
 * opens only after another purchase (AFTER_NAME, AFTER_COMPANY), or null when its lock spends.
 */
export function FieldList({
  entity,
  id,
  cells,
  fields,
  noAdd = [],
  labels = {},
  render = {},
  notes = {},
  after = {},
  pair,
  own,
  listed,
  emptyNote,
  fixed = [],
  waits,
  nouns,
  clay,
}: {
  entity: Entity;
  id: string;
  cells: Record<string, Cell>;
  fields: string[];
  noAdd?: string[];
  labels?: Record<string, string>;
  render?: Record<string, (v: string) => ReactNode>;
  notes?: Record<string, ReactNode>;
  after?: Record<string, ReactNode>;
  /** Fields that unlock together (an open role's posting and rate, a person's name and title, who held a seat and their role): one row while two or more are locked. */
  pair?: string[];
  own?: boolean;
  listed?: boolean;
  /** A line over the add pills: what adding them earns today. */
  emptyNote?: ReactNode;
  /** Fields whose value the member added but can't edit here. */
  fixed?: string[];
  waits?: (field: string) => string | null;
  /** What a field's lock opens, where its label says more than "Unlock" (a seat holder's: "who held it"). */
  nouns?: Record<string, string>;
  /** A person whose name the member sees: an empty email or phone row carries Enrich with Clay beside "Not on file" (RN_CLAY). */
  clay?: { kind: ClayKind; id: string; who?: string };
}) {
  const ui = useUi();
  // The find-email button shows whether or not Clay is connected or on for Merlin: it then says how to connect Clay (owner beta, Dec 2026).
  const clayOn = !!clay && entity === "contact";
  const isClay = (f: string) => clayOn && (CLAY_FIELDS as string[]).includes(f);
  const group = (pair ?? []).filter((f) => cells[f]?.s === "locked");
  const paired = group.length >= 2;
  const present = fields.filter((f) => (isClay(f) || (cells[f] && cells[f].s !== "empty")) && !(paired && group.includes(f) && f !== group[0]));
  // A seat's facts are added by its holder alone.
  const othersSeat = entity === "engagement" && !ui.holdsSeat(id);
  const empty = fields
    .filter((f) => cells[f]?.s === "empty" && !noAdd.includes(f) && !ui.isHidden(id) && !othersSeat)
    .sort((a, b) => emptyRank(a) - emptyRank(b));
  const pulseHidden = empty.slice(3).some((f) => ui.pulse === cellKey(id, f));
  const [more, setMore] = useState(pulseHidden);
  const all = more || pulseHidden;
  return (
    <>
      {present.length > 0 && (
        <div className="tp-flist-d">
          {present.map((f) => (
            <Fragment key={f}>
              {paired && f === group[0] ? (
                <PairLock entity={entity} id={id} hidden={ui.isHidden(id)} fields={group} waits={waits?.(f)} />
              ) : isClay(f) ? (
                <ClayRow t={{ entity, id, field: f }} cell={cells[f]} label={labels[f] ?? shortLabel(fieldDef(entity, f)!)} clay={clay!} note={notes[f]} waits={waits?.(f)} />
              ) : (
                <FieldRow
                  t={{ entity, id, field: f }}
                  cell={cells[f]}
                  label={labels[f] ?? shortLabel(fieldDef(entity, f)!)}
                  render={render[f]}
                  note={notes[f]}
                  own={own}
                  listed={listed}
                  fixed={fixed.includes(f)}
                  waits={waits?.(f)}
                  noun={nouns?.[f]}
                />
              )}
              {after[f]}
            </Fragment>
          ))}
        </div>
      )}
      {empty.length > 0 && emptyNote && <p className="tp-dsec-note tp-pills-note">{emptyNote}</p>}
      {empty.length > 0 && (
        <div className="tp-missing-row">
          {(all ? empty : empty.slice(0, 3)).map((f) => (
            <AddFact key={f} t={{ entity, id, field: f }} label={labels[f]} />
          ))}
          {empty.length > 3 && !all && (
            <button type="button" className="tp-tbtn" onClick={() => setMore(true)}>
              Show {empty.length - 3} more
            </button>
          )}
        </div>
      )}
    </>
  );
}
