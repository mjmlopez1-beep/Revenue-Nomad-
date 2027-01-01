"use client";

/** Small parts every set-up screen uses (Setup.tsx and its screens): a switch, a screen's head. */
import { Avatar } from "../ui/Avatar";
import type { Pic } from "@/lib/avatar";
import { useEffect, useRef, useState, type ReactNode } from "react";
import "./account.css";
import { HowThis } from "../post/HowThis";

export function Switch({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`su-switch${on ? " on" : ""}`} onClick={() => onChange(!on)} disabled={disabled}>
      <span className="su-switch-track" aria-hidden>
        <span className="su-switch-knob" />
      </span>
      <span className="su-switch-text">
        <strong>{label}</strong>
        {hint ? <span>{hint}</span> : null}
      </span>
    </button>
  );
}
/** A screen's head: the eyebrow, one headline, at most one short line, and anything longer behind "How this works". */
export function Head({ eyebrow, title, children, how }: { eyebrow: string; title: string; children?: ReactNode; how?: ReactNode }) {
  return (
    <div className="su-head">
      <span className="su-eyebrow">{eyebrow}</span>
      <h1 className="su-h1" tabIndex={-1} data-step-h>
        {title}
      </h1>
      {children ? <p className="su-lead">{children}</p> : null}
      {how ? <HowThis>{how}</HowThis> : null}
    </div>
  );
}

/**
 * Set-up's account menu (AutoSetup and Setup headers): who is signed in, and Sign out, so a member who
 * joined on the wrong address or a shared computer can leave without finishing set-up.
 */
export function AccountMenu({ name, email, signOut, id, pic }: { name: string; email?: string | null; signOut?: () => Promise<void> | void; id?: string; pic?: Pic | null }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        ref.current?.querySelector<HTMLButtonElement>(".ob-acct-btn")?.focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="ob-acct" ref={ref}>
      <button type="button" className="ob-acct-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Avatar className="ob-acct-av" name={name} id={id} pic={pic} px={28} label="" />
        <span className="ob-acct-name">{name}</span>
      </button>
      {open ? (
        <div className="ob-acct-menu" role="menu" aria-label="Your account">
          <p className="ob-acct-who">
            Signed in as <strong>{name}</strong>
            {email ? <span>{email}</span> : null}
          </p>
          {signOut ? (
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await signOut();
                // Still here: something didn't save, and the page says what.
                setBusy(false);
              }}
            >
              Sign out
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
