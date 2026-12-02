"use client";

/**
 * "No email on file for <first name>": what every Open in Gmail becomes when the person's address isn't
 * on file for the member (lib/moveNote.ts gmailLink is null then). Never a bare Gmail, never an empty To.
 * It says so plainly and offers the one right next step:
 *
 *   on Merlin, locked     Unlock it · 1 credit (the record's own unlock: it quotes, asks first, offers Undo)
 *   not on Merlin yet     Enrich with Clay (the member's own Clay, their credits, the result private to them),
 *                         or Connect Clay where it isn't connected; nothing when Clay is off for Merlin
 *   a fellow member       Message on Merlin, where the page has it
 *
 * Copy the note stays beside it on every page that shows this.
 */
import type { ReactNode } from "react";
import { useUiMaybe } from "./ui";
import { useClay } from "./clayClient";
import { ClayButton, ClayValue, useClayFind } from "./clay/Clay";
import "./noemail.css";

/** "No email on file for Dana." */
export const noEmailWords = (first: string | null | undefined) => `No email on file for ${first?.trim() || "them"}.`;

export interface NoEmailProps {
  first: string | null | undefined;
  /** The person's record on Merlin (PersonRec.id), when there is one at a company the member can see. */
  personId?: string | null;
  /** Their email is on Merlin, locked for this member (1 credit opens it). */
  locked?: boolean;
  /** Their name shows and their company is open: Enrich with Clay may be offered. */
  clay?: boolean;
  /** Another way to reach them the page has (Message on Merlin). */
  also?: ReactNode;
  /** The new design's buttons (m-btn) or the classic ones (btn). */
  look?: "ui3" | "classic";
}

export function NoEmail({ first, personId, locked, clay, also, look = "classic" }: NoEmailProps) {
  const ui = useUiMaybe();
  const btn = look === "ui3" ? "m-btn m-btn-secondary m-btn-sm" : "btn";
  return (
    <div className="ne" data-noemail role="status">
      <span className="ne-t">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 7 9 6 9-6" />
        </svg>
        {noEmailWords(first)}
      </span>
      <span className="ne-a">
        {locked && personId && ui ? (
          <button type="button" className={btn} title="It's on Merlin. Merlin quotes the price and asks before it spends, and you can undo it." onClick={() => void ui.unlock({ entity: "contact", id: personId, field: "email" })}>
            On Merlin: unlock it · 1 credit
          </button>
        ) : !locked && clay && personId ? (
          <NoEmailClay id={personId} first={first ?? null} />
        ) : null}
        {also}
      </span>
    </div>
  );
}

/** Not on Merlin yet: Enrich with Clay, and the value as soon as Clay finds it (the page's To follows it). */
function NoEmailClay({ id, first }: { id: string; first: string | null }) {
  const { status } = useClay();
  const f = useClayFind("p", id, "email", first ?? undefined);
  if (!status?.on) return null;
  if (f.value) return <ClayValue value={f.value} label="Email" />;
  return (
    <span className="ne-clay">
      <span className="ne-sub">Not on Merlin yet.</span>
      <ClayButton f={f} kind="p" id={id} field="email" who={first} />
      {f.line}
    </span>
  );
}
