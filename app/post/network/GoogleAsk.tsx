"use client";

/**
 * What a member sees before Google's own page: one small pop-up, the same from every Connect Google (googleStart.ts). Google asks
 * for this right before its page: what is read, in the app itself, not only in the Privacy Policy. So nothing goes to Google
 * without it, and nothing else is said here.
 *
 * Two lines come and go. Their pods see names, Google included: only while names pass (lib/policy/agree.ts googleLine), with a
 * switch. Off, Google comes in for them alone: nothing from it shows by name until they turn it on in What you share. Google's
 * warning page: only while RN_GOOGLE_PUBLISHED is on and RN_GOOGLE_VERIFIED is not (lib/google/config.ts googleWarns).
 */
import { useEffect, useRef, useState } from "react";
import { GOOGLE_POD_LINE } from "@/lib/policy/words";
import { ServiceIcon } from "../../ui/ServiceIcon";
import { useLayer } from "../../ui/layer";
import { IconX } from "../../ui/shared";
import { closeGoogle, googleUrl, onGoogleAsk, type GoogleStart } from "./googleStart";
import { useNetwork } from "./useNetwork";
import "./googleAsk.css";

export const GOOGLE_ASK = {
  head: "See who you know at each company.",
  reads: ["Names, emails, companies and titles in your contacts", "Names and emails of people you emailed but never saved", "Who you met, and when, from your calendar"],
  foot: "Read-only. Turn it off any time in Settings, Connections.",
  go: "Continue with Google",
  /** Google's page reads "Google hasn't verified this app". Its Advanced opens the link "Go to Merlin". */
  warns: "If Google shows a warning, click Advanced, then Go to Merlin.",
} as const;

/** What the pop-up says and its one button, for a place that already is a dialog or a step of its own. */
export function GoogleAsk({ from = "", labelId }: { from?: GoogleStart["from"]; labelId?: string }) {
  const { view } = useNetwork();
  const line = !!view?.podLine;
  const [show, setShow] = useState(true);
  const said = line && show;
  const [going, setGoing] = useState(false);
  // Back from Google by the browser's Back: the page may come as it was left, and the button works again.
  useEffect(() => {
    const again = () => setGoing(false);
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, []);
  return (
    <div className="ga" data-google-ask>
      <ServiceIcon service="google" size={32} />
      <h2 id={labelId}>{GOOGLE_ASK.head}</h2>
      <ul>
        {GOOGLE_ASK.reads.map((t) => (
          <li key={t}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            {t}
          </li>
        ))}
      </ul>
      {line ? (
        <div className="ga-pods" data-google-pods>
          <p id="ga-pods">{GOOGLE_POD_LINE}</p>
          <button type="button" role="switch" aria-checked={show} aria-labelledby="ga-pods" onClick={() => setShow(!show)}>
            <i aria-hidden />
          </button>
        </div>
      ) : null}
      <p>{GOOGLE_ASK.foot}</p>
      {view?.warns ? <p data-google-warns>{GOOGLE_ASK.warns}</p> : null}
      <button
        type="button"
        className="ga-go"
        data-autofocus
        data-google-go
        aria-busy={going}
        disabled={going}
        onClick={() => {
          setGoing(true);
          window.location.assign(googleUrl(from, said));
        }}
      >
        {GOOGLE_ASK.go}
      </button>
    </div>
  );
}

function GoogleAskSheet({ from }: { from?: GoogleStart["from"] }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { onEscape: closeGoogle, tab: "trap", first: (root) => root.querySelector<HTMLElement>("[data-autofocus]") });
  return (
    <div className="ga-scrim" onMouseDown={(e) => e.target === e.currentTarget && closeGoogle()}>
      <div ref={ref} className="ga-sheet" role="dialog" aria-modal="true" aria-labelledby="ga-h">
        <button type="button" className="ga-x" aria-label="Close" onClick={closeGoogle}>
          <IconX size={18} />
        </button>
        <GoogleAsk from={from} labelId="ga-h" />
      </div>
    </div>
  );
}

/** Drawn once, by the shell (TradingPost.tsx). */
export function GoogleAskHost() {
  const [ask, setAsk] = useState<GoogleStart | null>(null);
  useEffect(() => onGoogleAsk(setAsk), []);
  return ask ? <GoogleAskSheet from={ask.from} /> : null;
}
