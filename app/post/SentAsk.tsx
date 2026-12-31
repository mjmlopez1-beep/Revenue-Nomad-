"use client";

/**
 * "Did you send the note to Dana?" (owner, Dec 22, 2026, the approved phone design's middle screen): after a note is copied
 * or opened in the member's mail, the sheet it is in becomes this one question. "Yes, I sent it" records it; "Not yet" goes
 * back to the note with nothing recorded. Every note sheet asks it the same way. Only when the sheet is closed with the
 * question open does the bar at the bottom ask it, and never over another sheet (globals.css .toast-behind).
 */
import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { useToast } from "../ui/shared";
import { useAppMaybe } from "./shell/pages";
import { Avatar } from "../ui/Avatar";
import { askSent } from "./pipelineStore";
import "./sentask.css";

export const SENT_YES = "Yes, I sent it";
export const SENT_NOT_YET = "Not yet";
export const sentHead = (first: string | null | undefined) => (first ? `Did you send the note to ${first}?` : "Did you send the note?");

/** The first Home around a note it opened (ui3/firstday/FirstHome.tsx): told that the note was copied. */
export const NoteCopied = createContext<(() => void) | null>(null);

/**
 * The question's state for one sheet. `yes`: what the sheet's own Mark as sent does. `onClose`: closes the sheet. `page`: opened
 * from Home's plan, which keeps the question itself (planNote.tsx), so no bar asks it a second time.
 */
export function useSentAsk(yes: () => unknown, onClose: () => void, page: { notYet: () => void } | null = null) {
  const toast = useToast();
  const copied = useContext(NoteCopied);
  // In the first days Home keeps the note's card, "Your note is ready": the question is asked once, in the sheet.
  const me = useAppMaybe()?.me;
  const home = !!me?.firstday || (!!me?.session && !me.session.done);
  /** What just happened ("Note copied"), while the question is open. */
  const [said, setSaid] = useState<string | null>(null);
  return {
    open: said !== null,
    said: said ?? "",
    ask: (before = "") => {
      if (/copied/i.test(before)) copied?.();
      setSaid(before.replace(/\.$/, ""));
    },
    notYet: () => (setSaid(null), page?.notYet()),
    yes: () => (setSaid(null), void yes()),
    /** Closed without an answer: the bar asks instead. */
    close: () => {
      if (said !== null && !page && !home) askSent(toast, yes);
      onClose();
    },
  };
}

export function SentCard({ name, sub, body, said }: { name: string | null; sub?: string | null; body: string; said: string }) {
  return (
    <div className="sa-card" data-sent-ask>
      {name ? (
        <div className="sa-who">
          <Avatar name={name} className="mv-av" px={40} label="" />
          <span className="sa-who-t">
            <b>{name}</b>
            {sub ? <span>{sub}</span> : null}
          </span>
        </div>
      ) : null}
      <p className="sa-note">{body}</p>
      {said ? <p className="sa-said">{said}</p> : null}
    </div>
  );
}

/** `look`: the sheet's own buttons (the new design's m-btn, or btn in the note sheets). */
export function SentButtons({ onYes, onNotYet, busy = false, look = "btn" }: { onYes: () => void; onNotYet: () => void; busy?: boolean; look?: "btn" | "m" }) {
  return (
    <div className="sa-btns">
      <button type="button" autoFocus className={look === "m" ? "m-btn m-btn-primary" : "btn btn-pine"} disabled={busy} data-sent-yes onClick={onYes}>
        {SENT_YES}
      </button>
      <button type="button" className={look === "m" ? "m-btn m-btn-secondary" : "btn"} disabled={busy} data-sent-notyet onClick={onNotYet}>
        {SENT_NOT_YET}
      </button>
    </div>
  );
}

/** A subject that wraps instead of running out of sight: one line of text, as tall as it needs. */
export function SubjectBox({ value, onChange, className, id, label }: { value: string; onChange: (v: string) => void; className: string; id?: string; label?: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = box.current;
    if (!t) return;
    const fit = () => {
      t.style.height = "auto";
      t.style.height = `${t.scrollHeight + (t.offsetHeight - t.clientHeight)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  return <textarea ref={box} id={id} className={`${className} sa-subject`} rows={1} value={value} maxLength={160} aria-label={label} onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, " "))} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />;
}
