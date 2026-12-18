"use client";

/**
 * /founding with the offer on (app/founding/page.tsx, lib/billing/founding.ts), phone first, in the landing page's brand.
 *
 *   visitor  the offer and the join form, whose button says "Join as a founding member". The join carries the founding
 *            mark (app/landing/founding.ts), so the server stamps the account and its trial is 21 days.
 *   member   signed in on Free or in the trial: the same offer, and the button goes straight to checkout for Pro monthly
 *            at the founding price (POST /api/billing { op: "founding" }, which stamps the account first).
 *   pro      already on Pro or Ultra: "You're already on Pro", with a link home.
 */
import { useCallback, useEffect, useState } from "react";
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "@fontsource/young-serif/400.css";
import "../landing/landing.css";
import "../landing/skin/skin.css";
import "./founding.css";
import JoinForm from "../landing/JoinForm";
import SignIn from "../landing/SignIn";
import { keepFounding } from "../landing/founding";
import { FOUNDING_ALREADY, FOUNDING_BUTTON, FOUNDING_HEAD, FOUNDING_NORMAL, FOUNDING_OFFER, FOUNDING_TAG } from "@/lib/billing/founding";

export type FoundingState = "visitor" | "member" | "pro";

function Logo() {
  return (
    <a className="mk-logo-link" href="/" aria-label="Merlin home">
      <span className="mk-logo">
        <img src="/brand/skin/mark-on-dark.svg" width={26} height={26} alt="" />
        <span className="mk-word">merlin</span>
      </span>
    </a>
  );
}

export default function FoundingPage({ state, emailOn, starter }: { state: FoundingState; emailOn: boolean; starter: number }) {
  const [signIn, setSignIn] = useState<{ open: boolean; note: string | null }>({ open: false, note: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Kept in this browser, so a join from here (or from the home page later) is a founding one.
  useEffect(() => {
    if (state === "visitor") keepFounding();
  }, [state]);
  const home = useCallback(() => window.location.assign("/"), []);

  const checkout = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "founding" }) });
      const j = (await r.json().catch(() => ({}))) as { url?: string; message?: string; error?: string };
      if (j.url) return window.location.assign(j.url);
      setError(j.error ?? j.message ?? "Checkout didn't open. Nothing was charged. Try again in a minute.");
    } catch {
      setError("Checkout didn't open. Nothing was charged. Try again in a minute.");
    }
    setBusy(false);
  };

  return (
    <div className="lp mk fd" data-skin="merlin" data-founding={state}>
      <header className="mk-header">
        <div className="mk-wrap mk-header-row">
          <Logo />
          {state === "visitor" ? (
            <button type="button" className="mk-nav-signin fd-signin" onClick={() => setSignIn({ open: true, note: null })}>
              Sign in
            </button>
          ) : (
            <a className="mk-nav-signin fd-signin" href="/">
              Open Merlin
            </a>
          )}
        </div>
      </header>
      <main id="mk-main" className="fd-main">
        <section className="mk-dark fd-hero">
          <div className="mk-wrap fd-wrap">
            {state === "pro" ? (
              <div className="fd-card" data-founding-pro>
                <p className="mk-label mk-gold">Your plan</p>
                <h1 className="mk-h1 fd-h">{FOUNDING_ALREADY}</h1>
                <a className="mk-btn mk-btn-primary fd-btn" href="/">
                  Open Merlin
                </a>
              </div>
            ) : (
              <div className="fd-card">
                <p className="mk-label mk-gold">{FOUNDING_TAG}</p>
                <h1 className="mk-h1 fd-h">{FOUNDING_HEAD}</h1>
                <p className="mk-lead fd-offer num" data-founding-offer>
                  {FOUNDING_OFFER}
                </p>
                <p className="mk-small fd-normal num">{FOUNDING_NORMAL}</p>
                {state === "member" ? (
                  <div className="fd-act">
                    <button type="button" className="mk-btn mk-btn-primary fd-btn" onClick={() => void checkout()} disabled={busy} aria-busy={busy} data-founding-checkout>
                      {busy ? "Opening checkout" : FOUNDING_BUTTON}
                    </button>
                    {error ? (
                      <p className="fd-err" role="alert">
                        {error}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div className="mk-join fd-join">
                    <JoinForm emailOn={emailOn} starter={starter} onSignedIn={home} onMember={(note) => setSignIn({ open: true, note })} place="hero" cta={FOUNDING_BUTTON} />
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </main>
      {state === "visitor" ? (
        <SignIn
          open={signIn.open}
          note={signIn.note}
          noteTone="info"
          support={null}
          onClose={() => setSignIn({ open: false, note: null })}
          emailOn={emailOn}
          starter={starter}
          onSignedIn={() => window.location.assign("/founding")}
          onJoin={() => setSignIn({ open: false, note: null })}
        />
      ) : null}
    </div>
  );
}
