"use client";

/**
 * Inline join. Email first (one field, one button), then the name field opens in place.
 * Without an email provider the member is signed in at once; with one, we email a one-time
 * link to finish joining, with a 6-digit code for finishing on another device.
 * Each step says what happens next, and the name step says what other members will see.
 * While it waits on the email, the form checks every 3 seconds and signs itself in once the link is opened
 * (linkWait.ts). An email that already has an account gets a sign-in link ("Welcome back", lib/signin.ts), and
 * this page says the same words either way, so nobody can test which emails are members.
 */
import { useEffect, useId, useRef, useState } from "react";
import { JoinAgree } from "../ui/JoinAgree";
import { post } from "../ui/shared";
import { PERSON_NAME_RE } from "@/lib/tableFields";
import type { Me } from "@/lib/tableTypes";
import { betaNow, dropBeta } from "./beta";
import { dropSent, sentNow } from "./sent";
import { dropFounding, foundingNow } from "./founding";
import { useLinkWait } from "./linkWait";

/** Under the code box: what the first screen in Merlin will be (owner audit 2026-12-03). */
export const LAND_LINE = "New to Merlin? One minute of set-up, then your first company.";
/** In the "Check your inbox" words: a returning member's email signs them in, it never makes a second account. */
export const RETURNING_LINE = "If this email already has an account, the link signs you in to it.";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
/** Server errors that mean "this email already has an account, use your link". */
const MEMBER_RE = /sign-in link|personal link|your link|already joined/i;

function readRef(): string | undefined {
  try {
    return localStorage.getItem("tp_ref") || undefined;
  } catch {
    return undefined;
  }
}

export interface JoinFormProps {
  /** Email sign-in is on: joining emails a link instead of signing in here. */
  emailOn: boolean;
  /** Credits a new member starts with (the server's stats.starter). */
  starter: number;
  /** Signed in. Joining passes the new member's Me (the join answer's), so onboarding can open before the table arrives. */
  onSignedIn: (me?: Me) => Promise<void> | void;
  /** The email belongs to an existing member. Opens the sign-in panel. */
  onMember: (message: string) => void;
  /** Where the form sits (hero or the closing call to action). */
  place: "hero" | "final";
  /** Helper line under the email field (what joining costs). The name step has its own. */
  hint?: string;
  /** The email step's button. Unset: "Get <starter> credits". The new brand's page says "Find your way in" on every join button. */
  cta?: string;
  /** Joining agrees to this version of the Privacy Policy (View.live.agree): the name step says so beside its button. */
  agree?: string;
  /** On a phone, the button goes under the field, so the whole address shows (someone's invite or lead). */
  stack?: boolean;
}

export default function JoinForm({ emailOn, starter, onSignedIn, onMember, place, hint, cta, agree, stack }: JoinFormProps) {
  const [step, setStep] = useState<"email" | "name" | "sent">("email");
  // The no-account email links here with the address filled in (?join=<email>#join).
  const [email, setEmail] = useState(() => {
    if (typeof window === "undefined") return "";
    const v = (new URLSearchParams(window.location.search).get("join") ?? "").trim();
    return EMAIL_RE.test(v) ? v : "";
  });
  const [name, setName] = useState("");
  const [error, setError] = useState<{ text: string; member?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  /** The 6-digit code from the email, for finishing on another device. */
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const id = useId();
  // The link opened anywhere (this browser, or another device that approved it): this screen signs itself in.
  useLinkWait(step === "sent" && emailOn, () => onSignedIn());

  useEffect(() => {
    if (step !== "name") return;
    nameRef.current?.focus();
    // Onboarding opens the moment the join answer lands: its code downloads while the name is typed.
    if (!emailOn) void import("../onboard/Onboarding").catch(() => {});
  }, [step, emailOn]);

  const submitEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const v = email.trim();
    if (!EMAIL_RE.test(v)) {
      setError({ text: v ? "That doesn't look like an email address. Check it for a typo." : "Type your email first." });
      return;
    }
    setEmail(v);
    setError(null);
    setStep("name");
  };

  const submitName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    // The same test a seat holder's name gets, so the member can be matched to seats they held.
    const n = name.trim().replace(/\s+/g, " ");
    if (!PERSON_NAME_RE.test(n)) {
      setError({ text: "Add your first and last name, like Jane Smith." });
      return;
    }
    setBusy(true);
    setError(null);
    // Through the beta link: { src? } goes with the join, so the new member is a beta member. Without it, a normal join.
    const beta = betaNow();
    // Through "Sent with Merlin" (lib/sentWith.ts): where the line was goes with the join, a count for Admin Health only.
    const sentFrom = sentNow();
    // Through /founding (lib/billing/founding.ts): the server makes it a founding account while the offer is on.
    const founding = foundingNow();
    const r = await post<{ ok?: boolean; sent?: boolean; me?: Me }>({ join: { name: n, email, ref: readRef(), ...(beta ? { beta } : {}), ...(sentFrom ? { sent: sentFrom } : {}), ...(founding ? { founding: true } : {}), ...(agree ? { agree } : {}) } });
    if (!r.error && beta) dropBeta();
    if (!r.error && founding) dropFounding();
    if (!r.error && sentFrom) dropSent();
    if (r.error) {
      setBusy(false);
      const member = MEMBER_RE.test(r.error);
      setError({ text: r.error, member });
      if (member) onMember(r.error);
      return;
    }
    if (r.sent) {
      setBusy(false);
      setStep("sent");
      return;
    }
    await onSignedIn(r.me);
    setBusy(false);
  };

  const reset = () => {
    setStep("email");
    setName("");
    setError(null);
  };

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const v = code.replace(/\D/g, "");
    if (v.length !== 6) return setCodeErr("Type the 6 digits from the email.");
    setBusy(true);
    setCodeErr(null);
    const r = await post({ signInCode: { email, code: v } });
    if (r.error) {
      setBusy(false);
      return setCodeErr(r.error);
    }
    await onSignedIn();
    setBusy(false);
  };

  if (step === "sent")
    return (
      <div className="lp-join-sent" role="status" data-place={place}>
        <p className="lp-join-sent-h">Check your inbox</p>
        <p>
          Merlin sent a link to <strong className="raw">{email}</strong>. Open it and you&apos;re in. It works once, for 15 minutes. It can take a minute,
          and it sometimes lands in spam. {RETURNING_LINE}
        </p>
        <form className="lp-join-code" onSubmit={submitCode} noValidate>
          <label className="lp-join-label" htmlFor={`${id}-code`}>
            Opening it on another device? Type the 6-digit code from the email here
          </label>
          <div className="lp-join-row">
            <input
              id={`${id}-code`}
              className="input lp-join-input num"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="123456"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (codeErr) setCodeErr(null);
              }}
              aria-invalid={!!codeErr}
              aria-describedby={codeErr ? `${id}-code-err` : undefined}
            />
            <button type="submit" className="btn btn-primary btn-lg lp-join-btn" disabled={busy} aria-busy={busy}>
              {busy ? "Opening" : "Open Merlin"}
            </button>
          </div>
          {codeErr && (
            <div className="lp-join-err" role="alert" id={`${id}-code-err`}>
              <span>{codeErr}</span>
            </div>
          )}
          <p className="lp-join-help lp-join-land">{LAND_LINE}</p>
        </form>
        <button type="button" className="lp-linkbtn" onClick={reset}>
          Use a different email
        </button>
      </div>
    );

  const err = error && (
    <div className="lp-join-err" role="alert" id={`${id}-err`}>
      <span>{error.text}</span>
      {error.member ? (
        <button type="button" className="lp-linkbtn lp-linkbtn-dark" onClick={() => onMember(error.text)}>
          Sign in with your link
        </button>
      ) : null}
    </div>
  );

  if (step === "name")
    return (
      <form className="lp-join" onSubmit={submitName} noValidate data-place={place}>
        <label className="lp-join-label" htmlFor={`${id}-name`}>
          Your first and last name
        </label>
        <div className="lp-join-row">
          <input
            ref={nameRef}
            id={`${id}-name`}
            className="input lp-join-input"
            name="name"
            autoComplete="name"
            placeholder="Jane Smith"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-err ${id}-help` : `${id}-help`}
            maxLength={80}
          />
          <button type="submit" className="btn btn-primary btn-lg lp-join-btn" disabled={busy} aria-busy={busy}>
            {busy ? (emailOn ? "Sending your link" : "Opening") : emailOn ? "Email me my link" : "Open Merlin"}
          </button>
        </div>
        <JoinAgree on={agree} className="lp-join-help lp-join-agree" />
        {err}
        <p className="lp-join-help" id={`${id}-help`}>
          Use the name you work under. It shows on seats you held. Your email is never shown.
        </p>
        <p className="lp-join-who">
          <span>
            Joining as <span className="raw">{email}</span>
          </span>
          <button type="button" className="lp-linkbtn" onClick={reset}>
            Change email
          </button>
        </p>
      </form>
    );

  return (
    <form className="lp-join" onSubmit={submitEmail} noValidate data-place={place}>
      <label className="lp-join-label" htmlFor={`${id}-email`}>
        Your email
      </label>
      <div className={`lp-join-row${stack ? " lp-join-long" : ""}`}>
        <input
          id={`${id}-email`}
          className="input lp-join-input"
          type="email"
          name="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@yourfirm.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError(null);
          }}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-help` : undefined}
        />
        <button type="submit" className="btn btn-primary btn-lg lp-join-btn num">
          {cta ?? `Get ${starter} credits`}
        </button>
      </div>
      {err}
      {hint ? (
        <p className="lp-join-help" id={`${id}-help`}>
          {hint}
        </p>
      ) : null}
    </form>
  );
}
