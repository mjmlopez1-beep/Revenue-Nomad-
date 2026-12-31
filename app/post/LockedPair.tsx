"use client";
/**
 * The locked moment (Free only): a locked company that fits the member's ideal client offers two
 * choices side by side, "Open for 3 credits" ("Unlock company" beside the new Companies page; the existing unlock, with its own confirm and undo)
 * and "Open every company with Pro" (the plans). Short of the credits it is the same pair, never a
 * dead end: the spend opens the ways to get them. One line of copy says why Pro.
 *
 * The one component every Free company unlock draws for such a company: the record drawer and the
 * company page (UnlockCompany), Crystal Ball's paid open (CrystalOpen), the tables (UnlockCompanyCell)
 * and search results. Trial, Pro and Close never see it (planKind), and a company that doesn't fit
 * keeps the plain unlock.
 */
import { useRef, useState } from "react";
import { COMPANY_PRICE } from "@/lib/tableFields";
import { LOCKED_LINE, LOCKED_PRO } from "@/lib/afterTrialWords";
import type { Me } from "@/lib/tableTypes";
import { cellKey } from "./model";
import { Anchored, ZeroCredits, useUi } from "./ui";
import { companyLater, freeCompanyNow, planKind, unlockFreeWords } from "./display";
import { openPlans } from "./Billing";
import { sendSignal } from "./ProOffer";
import { shortDay } from "@/lib/pipeline";

/** The spend's words: the existing price, said as an open. */
export const OPEN_FOR = `Open for ${COMPANY_PRICE} credits`;
/** With the new Companies page on (RN_NEED), the button that opened the pair says it, and so does the pair. */
export const openFor = (me: Partial<Pick<Me, "coTabs">>) => (me.coTabs ? "Unlock company" : OPEN_FOR);

/** Free (billing live) and the company is locked and fits: the pair shows. Never on the trial, Pro or Close. */
export const lockedPairOn = (me: Partial<Pick<Me, "plan" | "openAll" | "proOpens">>, fits: boolean) => planKind(me) === "free" && fits;

/** The pair, for the company with this public id. `onOpened`: the spend worked. */
export function LockedPair({ id, onOpened, compact }: { id: string; onOpened?: () => void; compact?: boolean }) {
  const ui = useUi();
  const ref = useRef<HTMLButtonElement>(null);
  const [zero, setZero] = useState(false);
  const busy = ui.busy.has(cellKey(id, "identity"));
  const free = freeCompanyNow(ui.me);
  const later = companyLater(ui.me);
  const spend = async () => {
    if (!free && ui.me.credits < COMPANY_PRICE) {
      sendSignal("wall", "identity");
      return setZero(true);
    }
    // The pair is the question (features audit F16): its button names the price, so the spend goes ahead with no second
    // popover on top of this one. The balance and the undo are said here instead, and the toast after it carries Undo.
    const ok = await ui.unlock({ entity: "company", id, field: "identity" }, { onWall: () => setZero(true), asked: true });
    if (ok) onOpened?.();
  };
  return (
    <div className={`lkp${compact ? " lkp-compact" : ""}`} role="group" aria-label="Open this company" data-locked-pair>
      {/* From an old Slack post: how old its news is, before any credits are spent. */}
      <p className="lkp-line">{ui.fromOne?.id === id && ui.fromOne.since ? `Merlin posted this news on ${shortDay(ui.fromOne.since)}.` : LOCKED_LINE}</p>
      <div className="lkp-two">
        <button ref={ref} type="button" className="btn btn-outline lkp-btn" disabled={busy || later} aria-busy={busy} onClick={() => void spend()}>
          {busy ? "Opening" : later ? "Opens again tomorrow" : free ? unlockFreeWords(ui.me) : openFor(ui.me)}
        </button>
        <button type="button" className="btn btn-pine lkp-btn" onClick={() => openPlans("locked")}>
          {LOCKED_PRO}
        </button>
      </div>
      {!free && !later && ui.me.credits >= COMPANY_PRICE ? <span className="lkp-bal">You have {ui.me.credits} credits.{ui.me.undosUsed ? null : " Undo for 10 seconds after you open it."}</span> : null}
      {zero && ui.me.credits < COMPANY_PRICE && ref.current && <ZeroCredits anchor={ref.current} id={id} need={COMPANY_PRICE} onClose={() => setZero(false)} />}
    </div>
  );
}

/** In a table row there is no room for two buttons: the lock opens the pair beside it. */
export function LockedPairCell({ id, className, label }: { id: string; className?: string; label?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={ref} type="button" className={className ?? "lock lkp-lock"} aria-expanded={open} aria-haspopup="dialog" onClick={(e) => (e.stopPropagation(), setOpen(true))}>
        {label ?? (
          <span className="lock-rest">
            <span className="lock-price">Open</span>
          </span>
        )}
      </button>
      {open && ref.current && (
        <Anchored anchor={ref.current} onClose={() => setOpen(false)} width={340} className="lkp-pop" label="Open this company">
          <LockedPair id={id} compact onOpened={() => setOpen(false)} />
        </Anchored>
      )}
    </>
  );
}
