"use client";

/**
 * A locked company's one button (owner 2026-12-14): "Unlock · 3 credits" with the lock. A tap unlocks the company there and
 * then, through the record's own unlock (ui.unlock: the same server path), with no question first: the toast after it carries
 * Undo. The page shows the company open in place. No offer panel, no trip down the page.
 *
 *   - Free's company of the day, or Today's first move (free on Free): the same button, "Unlock free" with what is left.
 *   - The trial, which names its companies already: "See who decides", with "39 left today" under it.
 *   - Nothing on file there (CompanyRec.empty): "Open it free" on every plan, outside the day's opens and unlocks, up to EMPTY_OPENS_DAILY a day.
 *   - Short of the price: the label stays, and the tap opens the ways to get credits (ZeroCredits), never a silent no.
 *   - Today's unlock limit reached: the label stays, and the tap says the limit at that moment.
 *
 * Free only in practice: Pro and Ultra never see a locked company.
 */
import { useRef, useState } from "react";
import { COMPANY_PRICE } from "@/lib/tableFields";
import { COMPANY_SAY, OPEN_EMPTY } from "@/lib/priceWords";
import { cellKey, type CoInfo } from "../model";
import { useUi, ZeroCredits } from "../ui";
import { useToast } from "../../ui/shared";
import { sendSignal } from "../ProOffer";
import { companyLater, freeCompanyNow, TRIAL_OPEN, trialLeftWords } from "../display";
import { crystalButton } from "../todayModel";
import { Coin } from "../session/art";
import { Ic } from "./icons";
import { openSay } from "./head";
import "./coCards.css";

/** The button's words at the usual price. */
export const UNLOCK_BTN = `Unlock · ${COMPANY_PRICE} credits`;
/** Said when the tap meets today's unlock limit. */
export const UNLOCK_LIMIT_SAY = "You've opened today's limit of companies. This company opens tomorrow.";

export function UnlockCoButton({ i, crystal = false, className = "m-btn m-btn-primary", named = false, coin = false, onOpened }: { /** The unlock went through. In a list: opens the company. */ onOpened?: () => void; i: { c: Pick<CoInfo["c"], "id" | "empty"> }; crystal?: boolean; className?: string; /** The new Home (RN_HOME4): "Unlock", the coin and its price. */ coin?: boolean; /** In a list: "Unlock company" with its price in a chip, as set-up says it. */ named?: boolean }) {
  const ui = useUi();
  const toast = useToast();
  const ref = useRef<HTMLButtonElement>(null);
  const [zero, setZero] = useState(false);
  const id = i.c.id;
  const me = ui.me;
  const busy = ui.busy.has(cellKey(id, "identity"));
  // Opened from Crystal Ball while its free open is left (Free's first move today, the trial's): free, and the server checks it.
  const bare = !!i.c.empty;
  const ball = crystal && !bare ? crystalButton(me, undefined, id) : null;
  const fromBall = ball?.kind === "crystal";
  const free = fromBall || freeCompanyNow(me, i.c);
  const later = !fromBall && companyLater(me, i.c);
  const left = me.proOpens ? Math.max(0, me.proOpens.left) : 1;
  // The trial never pays credits for a company: its button says what is left of today's free opens, 0 included (the tap then says when more open).
  // The trial names its companies already: the button says what opening adds (TRIAL_OPEN), never as if it showed the name.
  const label = bare ? OPEN_EMPTY : fromBall && me.crystal === "one" ? ball.label : me.proOpens ? TRIAL_OPEN : free ? `Unlock free · ${left} left today` : UNLOCK_BTN;
  // Beside the coin (the new Home, and the pages with it): "Unlock free", or "Unlock" with the coin and the price.
  const freeNow = coin && !(me.proOpens && !bare) && (bare || free);
  const go = async () => {
    if (busy) return;
    if (later) return toast(UNLOCK_LIMIT_SAY, false);
    if (!free && !me.proOpens && me.credits < COMPANY_PRICE) {
      sendSignal("wall", "identity");
      return setZero(true);
    }
    // The owner: "When they click, unlock it." No question first: the toast after it carries Undo (the record's own safety net).
    const ok = await ui.unlock({ entity: "company", id, field: "identity" }, { onWall: () => setZero(true), asked: true, ...(fromBall ? { from: "crystal" as const } : {}) });
    if (ok) onOpened?.();
  };
  return (
    <>
      <button ref={ref} type="button" className={className} data-co-unlock aria-describedby={me.proOpens && !bare ? "co-open-left" : undefined} aria-busy={busy || undefined} onClick={() => void go()}>
        {freeNow || (coin && label === UNLOCK_BTN) ? null : <Ic n="lock" />}
        {/* The ui3 glossary (head.ts openSay): Open the verb, never Unlock (button audit #14). */}
        {freeNow ? (
          busy ? "Unlocking" : "Unlock free"
        ) : coin && label === UNLOCK_BTN ? (
          <>
            {busy ? "Unlocking" : "Unlock"}
            <span className="h4-coin" aria-label={COMPANY_SAY}>
              <Coin s={20} />
              {COMPANY_PRICE}
            </span>
          </>
        ) : named && label === UNLOCK_BTN ? (
          <>
            {busy ? "Unlocking" : "Unlock company"}
            <small className="co-cost">{COMPANY_SAY}</small>
          </>
        ) : (
          openSay(busy ? "Unlocking" : label, true)
        )}
      </button>
      {me.proOpens && !bare ? (
        <small className="cop-left" id="co-open-left">
          {trialLeftWords(left)}
        </small>
      ) : null}
      {zero && me.credits < COMPANY_PRICE && ref.current && <ZeroCredits anchor={ref.current} id={id} need={COMPANY_PRICE} onClose={() => setZero(false)} />}
    </>
  );
}

/** Up to the locked company's one button: in view, and focused. */
export function toUnlockButton() {
  const b = document.querySelector<HTMLButtonElement>("[data-co-unlock]");
  if (!b) return;
  b.scrollIntoView({ block: "center", behavior: "smooth" });
  b.focus({ preventScroll: true });
}
