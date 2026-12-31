"use client";

/** Member settings shown on Your credits: the way to Notifications (every email and Slack post), the sign-in link actions, and closing the account. */
import { useRef, useState } from "react";
import { copyMyLink, post, useToast, errorText } from "../ui/shared";
import { LEAVE_WAIT_MS, SAVING, clearTheWay, stayHere } from "../ui/instant";
import "./pages.css";
import "./leaving.css";
import { LeavingAsk } from "./LeavingAsk";
import type { LeavingReason } from "@/lib/leaving";

/**
 * Your credits used to hold the weekly email's and the message emails' switches. They are on
 * Notifications now, with Crystal Ball's and Slack's: this card leads there.
 */
export function NotificationsCard({ onOpen }: { onOpen?: () => void }) {
  if (!onOpen) return null;
  return (
    <section className="tp-card tp-set">
      <div className="tp-set-t">
        <h2 className="tp-card-h" id="tp-set-nt">
          Emails and Slack
        </h2>
        <p className="cr-note">The weekly email, message emails and Crystal Ball, and how often each comes, are in Notifications.</p>
      </div>
      <button type="button" className="btn" aria-describedby="tp-set-nt" onClick={onOpen}>
        Open Notifications
      </button>
    </section>
  );
}

/** "Send me a new sign-in link": a one-time link and code by email (email on only). */
export async function emailMeLink(toast: (text: string, err?: boolean) => void) {
  const r = await post<{ message?: string }>({ emailMe: true });
  toast(r.error ?? r.message ?? "Sent to your email.", !!r.error);
}

/** A link to the public "Where Merlin's data goes" page (app/data), with the Privacy Policy (app/privacy) and Terms of Service (app/terms). */
export function DataLink() {
  return (
    <section className="tp-card tp-set">
      <div className="tp-set-t">
        <h2 className="tp-card-h">Where your data goes</h2>
        <p className="cr-note">What leaves Merlin, who receives it and why, and how to switch each part off.</p>
        <p className="cr-note tp-legal">
          <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms of Service</a>
        </p>
      </div>
      <a className="btn btn-sm" href="/data">
        Read it
      </a>
    </section>
  );
}

/** What the permanent link is, said before it is copied (owner QA audit 2026-12-10, SEC-2). */
export const PERMANENT_LINK = {
  button: "Copy my permanent sign-in link",
  ask: "Copy your permanent sign-in link?",
  what: "This link never expires and needs no email. Anyone who has it can sign in as you. Keep it in a password manager, never in a message or a shared note. Sign out on other devices makes a new one.",
  go: "Copy the link",
  done: "Sign-in link copied. It signs in as you, so keep it to yourself.",
  failed: "That didn't copy. Try again, or use Email me a sign-in link.",
};

/**
 * Signing in on another device (owner QA audit 2026-12-10, SEC-2). With email on, the main action emails a link that
 * works once, for 15 minutes. The permanent link is still there for members who rely on it, as a quieter action that
 * says what it is and asks first; it is read from the server only after that (the page never holds it). With email
 * off the permanent link is the only way back in, so it leads, and still asks first.
 */
export function SignInLink({ emailOn }: { emailOn: boolean }) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const copy = async () => {
    setBusy(true);
    const ok = await copyMyLink();
    setBusy(false);
    setAsking(false);
    toast(ok ? PERMANENT_LINK.done : PERMANENT_LINK.failed, !ok);
  };
  if (asking)
    return (
      <div className="tp-set-ask" role="group" aria-label={PERMANENT_LINK.ask}>
        <p className="cr-note">{PERMANENT_LINK.what}</p>
        <span className="tp-linkcard-acts">
          <button type="button" className="btn btn-sm btn-pine" autoFocus disabled={busy} aria-busy={busy} onClick={() => void copy()}>
            {busy ? "Copying" : PERMANENT_LINK.go}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(false)}>
            Cancel
          </button>
        </span>
      </div>
    );
  return (
    <>
      {emailOn && (
        <button type="button" className="btn btn-sm btn-pine" onClick={() => void emailMeLink(toast)}>
          Email me a sign-in link
        </button>
      )}
      <button type="button" className={`btn btn-sm${emailOn ? " btn-ghost" : ""}`} onClick={() => setAsking(true)}>
        {PERMANENT_LINK.button}
      </button>
    </>
  );
}

/**
 * Sign out on other devices (a new personal link: the old one stops working everywhere). Asks first.
 * `email`: also offer "Send me a new sign-in link" (left out where SignInLink sits beside it).
 */
export function SignInActions({ emailOn, refresh, email = true }: { emailOn: boolean; refresh?: () => Promise<void> | void; email?: boolean }) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const rotate = async () => {
    setBusy(true);
    // The old link stops working in every tab here too, until it has the new one: what is on its way is saved first.
    const way = await clearTheWay({ slow: () => toast(SAVING, false, { ms: LEAVE_WAIT_MS, only: true }), again: "Tap it again to go ahead without it.", gone: () => void post({ rotateLink: true }, true) });
    if (!way.ok) return setBusy(false), toast(way.line, true, { ms: 12_000, only: true });
    const r = await post<{ message?: string }>({ rotateLink: true });
    stayHere();
    setBusy(false);
    setAsking(false);
    if (r.error) return toast(r.error, true);
    if (!refresh) return window.location.reload();
    await refresh();
    toast(r.message ?? "Signed out everywhere else.");
  };
  if (asking)
    return (
      <div className="tp-set-ask" role="group" aria-label="Sign out on other devices?">
        <p className="cr-note">
          Every other device signs out, and your old sign-in link stops working, in old emails too. This device stays signed in.
        </p>
        <span className="tp-linkcard-acts">
          <button type="button" className="btn btn-sm btn-pine" autoFocus disabled={busy} aria-busy={busy} onClick={() => void rotate()}>
            {busy ? "Signing out" : "Sign out other devices"}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(false)}>
            Cancel
          </button>
        </span>
      </div>
    );
  return (
    <>
      {emailOn && email && (
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void emailMeLink(toast)}>
          Send me a new sign-in link
        </button>
      )}
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(true)}>
        Sign out on other devices
      </button>
    </>
  );
}

/** The words the close-account card and its confirmation read (lib/account.ts CLOSE_WORDS says the same on the server). */
export const CLOSE_ACCOUNT = {
  title: "Close your account",
  card: "Closes it now. You can bring it back for 30 days.",
  lead: "Your account closes now: you're signed out everywhere, you leave Peers and the Fractionals directory, and Merlin stops emailing you.",
  restore: "For 30 days you can bring it back with the link Merlin emails you, or by writing to support.",
  after:
    "After 30 days Merlin deletes your personal data: your profile, your Google and LinkedIn imports and network, the messages you wrote, your proposals and documents, your Evidence Bank cases, your drafting log and your saved views. Facts you added to companies stay, with your name taken off.",
  plan: "A paid plan stops renewing at the end of the period you paid for.",
  confirm: "Close my account",
};

/**
 * Close your account (lib/account.ts): a question first, with what happens now, in 30 days and to a
 * paid plan, focus on Keep my account. Closing signs this browser out and opens the home page.
 */
export function CloseAccount({ startAsking = false }: { startAsking?: boolean }) {
  const toast = useToast();
  const [asking, setAsking] = useState(startAsking);
  const [busy, setBusy] = useState(false);
  // Why are you leaving? (lib/leaving.ts): optional, sent with the close. Tapping one again takes it back.
  const [why, setWhy] = useState<LeavingReason | null>(null);
  /** "Keep my account" while the close still waits for a switch to save. Once it is sent, there is nothing left to keep. */
  const kept = useRef(false);
  const [sent, setSent] = useState(false);
  // The same, known at once: a tap in the moment between the send and the button going grey must not look like it kept the account.
  const out = useRef(false);
  const mark = (on: boolean) => ((out.current = on), setSent(on));
  const keep = () => {
    if (out.current) return;
    kept.current = true;
    setAsking(false);
  };
  // It goes through even when the page is shut in the same moment.
  const send = () => {
    mark(true);
    return fetch("/api/account", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "close", confirm: true, ...(why ? { reason: why } : {}) }) });
  };
  const close = async () => {
    kept.current = false;
    setBusy(true);
    const way = await clearTheWay({ slow: () => toast(SAVING, false, { ms: LEAVE_WAIT_MS, only: true }), again: "Close your account again to go ahead without it.", gone: () => !kept.current && !out.current && void send().catch(() => {}) });
    // Keep my account, tapped while it still waited: nothing was sent.
    if (kept.current) return way.last && stayHere(), setBusy(false);
    if (!way.ok) return setBusy(false), toast(way.line, true, { ms: 12_000, only: true });
    try {
      const r = await send();
      const j = (await r.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!r.ok) {
        stayHere();
        mark(false);
        setBusy(false);
        return toast(errorText(r.status, j.error, "That didn't go through. Try again."), true);
      }
      window.location.assign("/?closed=1");
    } catch {
      stayHere();
      mark(false);
      setBusy(false);
      toast("Merlin couldn't be reached. Check your connection and try again.", true);
    }
  };
  return (
    <section className="tp-card tp-set tp-close" data-close-account data-asking={asking ? "" : undefined}>
      <div className="tp-set-t">
        <h2 className="tp-card-h" id="tp-set-close">
          {CLOSE_ACCOUNT.title}
        </h2>
        {!asking && <p className="cr-note">{CLOSE_ACCOUNT.card}</p>}
      </div>
      {asking ? (
        <div
          className="tp-set-ask"
          role="group"
          aria-labelledby="tp-set-close"
          onKeyDown={(e) => {
            if (e.key === "Escape") keep();
          }}
        >
          <p className="cr-note">{CLOSE_ACCOUNT.lead}</p>
          <p className="cr-note">{CLOSE_ACCOUNT.restore}</p>
          <p className="cr-note">{CLOSE_ACCOUNT.after}</p>
          <p className="cr-note">{CLOSE_ACCOUNT.plan}</p>
          <LeavingAsk picked={why} onPick={(r) => setWhy((cur) => (cur === r ? null : r))} line="You can skip this. Your account closes either way." busy={busy} />
          <span className="tp-linkcard-acts">
            <button type="button" className="btn btn-sm tp-btn-red" disabled={busy} aria-busy={busy} onClick={() => void close()}>
              {busy ? "Closing" : CLOSE_ACCOUNT.confirm}
            </button>
            <button type="button" className="btn btn-sm btn-pine" autoFocus disabled={sent} onClick={keep}>
              Keep my account
            </button>
          </span>
        </div>
      ) : (
        <button type="button" className="btn btn-sm btn-ghost" aria-describedby="tp-set-close" onClick={() => setAsking(true)}>
          Close my account
        </button>
      )}
    </section>
  );
}
