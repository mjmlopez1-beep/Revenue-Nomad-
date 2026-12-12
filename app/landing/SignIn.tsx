"use client";

/**
 * Sign-in panel. With an email provider on, it is one step at a time (tester, 2026-12-12: the email box, the send
 * button and the code box all at once, and "link" said where the box takes a code): first the email and "Email me a
 * code", then the 6-digit code from that email. The email also carries a link that signs in where it is opened.
 * Pasting that link is the quiet second way in (a bare code pasted there goes with the email typed, or asks for it).
 * Without email, pasting a personal link or its code is the only way. Once a code or link is taken, the panel stays
 * up saying "Signing you in" until the app is on screen: the public page never flashes in between.
 * A dialog on desktop, a bottom sheet on phones. It always says where to get a lost link:
 * the support address when the server sends one, otherwise the member who invited them.
 * Opening it adds a history entry, so the back gesture closes it instead of leaving the site.
 */
import { useEffect, useId, useRef, useState } from "react";
import { IconX, post } from "../ui/shared";
import { mailto, signInFailText } from "./contact";
import { Doorway, NomadArt } from "../ui/fractions/lazy";
import { useLinkWait } from "./linkWait";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
/** A bare 6-digit code from the sign-in email: it only works with the email it went to (POST signInCode). */
const SIX = /^\d{6}$/;
/** A code pasted with no email to go with it. */
export const CODE_NEEDS_EMAIL = "Codes go in the box under your email. Type your email first.";
/** The paste box's label and its toggle, with email on: the emailed link is what goes there. */
export const PASTE_LABEL = "Paste the link from your email";
/** The dialog's first line, before anything is sent: what comes by email, and what to type. */
export const SIGN_IN_SUB = "Merlin emails you a 6-digit code. There is no password.";
/** Said once the code was asked for. The same words for an address on Merlin and one that isn't (privacy). */
export const CODE_SENT = "If that email is on Merlin, a 6-digit code is on its way. It works once, for 15 minutes. Check spam if it doesn't show up.";

export interface SignInProps {
  open: boolean;
  onClose: () => void;
  emailOn: boolean;
  /** Credits a new member starts with (the server's stats.starter). */
  starter: number;
  /** Why the panel opened, e.g. the join form found a member email, or a sign-in link failed. */
  note: string | null;
  /** "error" when the note says something went wrong (a link that didn't work). */
  noteTone?: "info" | "error";
  /** Where to ask for a lost link (View.contact.support), or null. */
  support: string | null;
  onSignedIn: () => Promise<void> | void;
  /** "New here?" goes back to the join form. */
  onJoin: () => void;
  /** The new brand's landing page (SkinLanding): the brand's archway beside the form, and no Nomad by the title. */
  brand?: boolean;
}

/**
 * While the panel is open it owns one history entry: back closes it, and closing it any other
 * way takes the entry back off. `leave()` takes it off before the page changes underneath
 * (a successful sign-in), so the app never sees a stray back step.
 */
function useBackCloses(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  const ours = useRef(false);
  /** Signing in: the history entry comes off, but the panel stays up ("Signing you in") until the app replaces the page. */
  const leaving = useRef(false);
  useEffect(() => {
    if (!open) return;
    window.history.pushState({ lpSignIn: 1 }, "");
    ours.current = true;
    leaving.current = false;
    const onPop = () => {
      ours.current = false;
      if (!leaving.current) close.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (ours.current && window.history.state?.lpSignIn) window.history.back();
      ours.current = false;
    };
  }, [open]);
  return () =>
    new Promise<void>((done) => {
      if (!ours.current || !window.history.state?.lpSignIn) return done();
      ours.current = false;
      leaving.current = true;
      const finish = () => {
        window.removeEventListener("popstate", finish);
        clearTimeout(t);
        done();
      };
      const t = setTimeout(finish, 500);
      window.addEventListener("popstate", finish);
      window.history.back();
    });
}

/** Where a member without their link gets a new one. Shown in the panel at all times. */
function LostLink({ support, emailOn }: { support: string | null; emailOn: boolean }) {
  const href = support ? mailto(support, "Merlin sign-in link") : null;
  if (support)
    return (
      <p className="lp-dialog-help">
        {emailOn ? "No code from Merlin? Email" : "Can't find your link? Email"}{" "}
        {href ? (
          <a className="raw" href={href}>
            {support}
          </a>
        ) : (
          <span className="raw">{support}</span>
        )}{" "}
        {emailOn ? "for help." : "for a new one."}
      </p>
    );
  return (
    <p className="lp-dialog-help">
      {emailOn ? "No code from Merlin? Check spam, then send it again." : "Can't find your link? Ask the member who invited you to send your link again."}
    </p>
  );
}

export default function SignIn({ open, onClose, emailOn, starter, note, noteTone = "info", support, onSignedIn, onJoin, brand = false }: SignInProps) {
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mail, setMail] = useState("");
  /** "sent": the code step is on screen (just sent, or the member already had a code: `justSent` false). */
  const [mailState, setMailState] = useState<"idle" | "busy" | "sent">("idle");
  const [justSent, setJustSent] = useState(false);
  /** A code or link was taken: "Signing you in" until the app is on screen. */
  const [entering, setEntering] = useState(false);
  const [mailErr, setMailErr] = useState<string | null>(null);
  /** The 6-digit code from the sign-in email, for opening Merlin on another device. */
  const [digits, setDigits] = useState("");
  const [digitsErr, setDigitsErr] = useState<string | null>(null);
  const [digitsBusy, setDigitsBusy] = useState(false);
  const digitsRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  /** With email on, pasting the emailed link is folded under PASTE_LABEL. */
  const [pasteOpen, setPasteOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const leave = useBackCloses(open, onClose);
  // Waiting on the emailed link: signs this browser in once it is opened here, or approved from another device (linkWait.ts).
  useLinkWait(open && emailOn && mailState === "sent", async () => {
    setEntering(true);
    await leave();
    await onSignedIn();
    setEntering(false);
  });

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panelRef.current) {
        const els = panelRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input, a[href]");
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const v = code.trim();
    if (!v) {
      setCodeErr(emailOn ? "Paste the link from your email first." : "Paste your link first, or the code at the end of it.");
      return;
    }
    // The 6-digit code is not a link: it signs in only with the email it was sent to.
    const six = v.replace(/\s/g, "");
    const known = mail.trim();
    if (emailOn && SIX.test(six) && !EMAIL_RE.test(known)) {
      setCodeErr(CODE_NEEDS_EMAIL);
      return;
    }
    setBusy(true);
    setCodeErr(null);
    const r = emailOn && SIX.test(six) ? await post({ signInCode: { email: known, code: six } }) : await post({ signIn: v });
    if (r.error) {
      setBusy(false);
      setCodeErr(signInFailText(r.error, "pasted"));
      return;
    }
    setEntering(true);
    await leave();
    await onSignedIn();
    setEntering(false);
    setBusy(false);
  };

  const emailLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mailState === "busy") return;
    const v = mail.trim();
    if (!EMAIL_RE.test(v)) {
      setMailErr(v ? "That doesn't look like an email address. Check it for a typo." : "Type the email you joined with.");
      return;
    }
    setMailErr(null);
    setMailState("busy");
    // The link comes back to the page they asked from (a radar email's day of companies, say): the server keeps only a path in the app.
    const r = await post({ emailLink: v, to: window.location.search ? window.location.pathname + window.location.search : undefined });
    if (r.error) {
      setMailState("idle");
      setMailErr(r.error);
      return;
    }
    setMailState("sent");
    setJustSent(true);
    setTimeout(() => digitsRef.current?.focus(), 30);
  };

  /** "Already have a code?": the code step for the email typed, with nothing sent. */
  const haveCode = () => {
    const v = mail.trim();
    if (!EMAIL_RE.test(v)) {
      setMailErr(v ? "That doesn't look like an email address. Check it for a typo." : "Type the email the code went to first.");
      setTimeout(() => inputRef.current?.focus(), 30);
      return;
    }
    setMailErr(null);
    setMailState("sent");
    setJustSent(false);
    setTimeout(() => digitsRef.current?.focus(), 30);
  };

  const signInWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (digitsBusy) return;
    const v = digits.replace(/\D/g, "");
    if (v.length !== 6) {
      setDigitsErr("Type the 6 digits from the email.");
      return;
    }
    if (!mail.trim()) {
      setDigitsErr("Type your email first. The code works with the email it went to.");
      return;
    }
    setDigitsBusy(true);
    setDigitsErr(null);
    const r = await post({ signInCode: { email: mail.trim(), code: v } });
    if (r.error) {
      setDigitsBusy(false);
      setDigitsErr(r.error);
      return;
    }
    setEntering(true);
    await leave();
    await onSignedIn();
    setEntering(false);
    setDigitsBusy(false);
  };

  /** The 6-digit code box: the second step, once the code was asked for (the code goes with the email it was sent to). */
  const codeField = (label: string) => (
    <>
              <label className="lp-field-label" htmlFor={`${id}-digits`}>
                {label}
              </label>
              <div className="lp-dialog-row">
                <input
                  ref={digitsRef}
                  id={`${id}-digits`}
                  className="input lp-dialog-input lp-code-input num"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  maxLength={7}
                  placeholder="123456"
                  value={digits}
                  onChange={(e) => {
                    setDigits(e.target.value);
                    if (digitsErr) setDigitsErr(null);
                  }}
                  aria-invalid={!!digitsErr}
                  aria-describedby={digitsErr ? `${id}-digits-err` : undefined}
                />
                <button type="submit" className="btn btn-pine lp-dialog-btn" disabled={digitsBusy} aria-busy={digitsBusy}>
                  {entering ? "Signing you in" : digitsBusy ? "Checking" : "Sign in"}
                </button>
              </div>
              {digitsErr ? (
                <p className="lp-field-err" id={`${id}-digits-err`} role="alert">
                  {digitsErr}
                </p>
              ) : null}
    </>
  );

  return (
    <div className="lp-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panelRef} className="lp-dialog lp-dialog-pic" role="dialog" aria-modal="true" aria-labelledby={`${id}-h`}>
        {/* Beside the form on a wide screen: the doorway, quiet, on a mint panel. On a phone the Nomad alone, small, by the title. */}
        <div className="lp-dialog-art" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {brand ? <img className="lp-dialog-arch" src="/brand/skin/art/arch.webp" srcSet="/brand/skin/art/arch.webp 1x, /brand/skin/art/arch@2x.webp 2x" alt="" /> : <Doorway />}
        </div>
        <div className="lp-dialog-head">
          <h2 id={`${id}-h`}>Sign in</h2>
          {brand ? null : <NomadArt pose="wave" height={40} className="lp-dialog-nomad" />}
          <button type="button" className="btn btn-ghost btn-sm lp-dialog-x" onClick={onClose} aria-label="Done">
            <IconX />
          </button>
        </div>
        {entering ? (
          <p className="lp-dialog-ok lp-dialog-entering" role="status" aria-live="polite">
            <span className="lp-spin" aria-hidden />
            Signing you in. Your Merlin opens in a moment.
          </p>
        ) : note ? (
          <p className={`lp-dialog-note${noteTone === "error" ? " lp-dialog-note-err" : ""}`} role={noteTone === "error" ? "alert" : undefined}>
            {note}
          </p>
        ) : emailOn && mailState === "sent" ? null : (
          <p className="lp-dialog-sub">
            {emailOn ? SIGN_IN_SUB : "Paste your personal link, or the code at the end of it. There is no password."}
          </p>
        )}

        {/* With email on: step 1 the email, step 2 the code from it. Pasting the link from that email is the quiet second way in. */}
        {emailOn &&
          (mailState === "sent" ? (
            <form onSubmit={signInWithCode} noValidate className="lp-dialog-form lp-dialog-code">
              {/* Once something went wrong, the error is the message: the green note goes. */}
              {digitsErr || codeErr || entering ? null : justSent ? (
                <p className="lp-dialog-ok" role="status">
                  {CODE_SENT}
                </p>
              ) : null}
              {codeField(justSent ? "Type the 6-digit code from the email" : `The 6-digit code Merlin sent to ${mail.trim()}`)}
              <button
                type="button"
                className="lp-linkbtn"
                disabled={entering}
                onClick={() => {
                  setMailState("idle");
                  setJustSent(false);
                  setDigits("");
                  setDigitsErr(null);
                  setTimeout(() => inputRef.current?.focus(), 30);
                }}
              >
                Use a different email
              </button>
            </form>
          ) : (
            <form onSubmit={emailLink} noValidate className="lp-dialog-form">
              <label className="lp-field-label" htmlFor={`${id}-mail`}>
                Your email
              </label>
              <div className="lp-dialog-row">
                <input
                  ref={inputRef}
                  id={`${id}-mail`}
                  className="input lp-dialog-input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@yourfirm.com"
                  value={mail}
                  onChange={(e) => {
                    setMail(e.target.value);
                    if (mailErr) setMailErr(null);
                  }}
                  aria-invalid={!!mailErr}
                  aria-describedby={mailErr ? `${id}-mail-err` : undefined}
                />
                <button type="submit" className="btn btn-pine lp-dialog-btn" disabled={mailState === "busy"} aria-busy={mailState === "busy"}>
                  {mailState === "busy" ? "Sending" : "Email me a code"}
                </button>
              </div>
              {mailErr ? (
                <p className="lp-field-err" id={`${id}-mail-err`} role="alert">
                  {mailErr}
                </p>
              ) : null}
              <button type="button" className="lp-linkbtn lp-have-code" onClick={haveCode}>
                Already have a code?
              </button>
            </form>
          ))}

        {emailOn && !pasteOpen ? (
          <>
            <hr className="lp-or" />
            <button
              type="button"
              className="lp-linkbtn lp-paste-toggle"
              aria-expanded={false}
              onClick={() => {
                setPasteOpen(true);
                setTimeout(() => codeRef.current?.focus(), 30);
              }}
            >
              {PASTE_LABEL}
            </button>
          </>
        ) : (
          <>
            {emailOn && <hr className="lp-or" />}
            <form onSubmit={signIn} noValidate className="lp-dialog-form">
              <label className="lp-field-label" htmlFor={`${id}-code`}>
                {emailOn ? PASTE_LABEL : "Your sign-in link or code"}
              </label>
              <div className="lp-dialog-row">
                <input
                  ref={emailOn ? codeRef : inputRef}
                  id={`${id}-code`}
                  className="input lp-dialog-input"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  placeholder="Paste it here"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (codeErr) setCodeErr(null);
                  }}
                  aria-invalid={!!codeErr}
                  aria-describedby={codeErr ? `${id}-code-err` : undefined}
                />
                <button type="submit" className={`btn ${emailOn ? "" : "btn-pine "}lp-dialog-btn`} disabled={busy} aria-busy={busy}>
                  {busy ? "Signing in" : "Sign in"}
                </button>
              </div>
              {codeErr ? (
                <p className="lp-field-err" id={`${id}-code-err`} role="alert">
                  {codeErr}
                </p>
              ) : null}
            </form>
          </>
        )}
        <LostLink support={support} emailOn={emailOn} />

        <div className="lp-dialog-foot">
          New here?{" "}
          <button
            type="button"
            className="lp-linkbtn lp-linkbtn-ink num"
            onClick={async () => {
              // Off the history entry first, so its scroll restore can't undo the scroll to the form.
              await leave();
              onJoin();
            }}
          >
            Join and get {starter} credits
          </button>
        </div>
      </div>
    </div>
  );
}
