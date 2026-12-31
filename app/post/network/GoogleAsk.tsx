"use client";

/**
 * What a member sees before Google's own page: one small pop-up, the same from every Connect Google (googleStart.ts). Google asks
 * for this right before its page: what is read, in the app itself, not only in the Privacy Policy. So nothing goes to Google
 * without it, and nothing else is said here.
 *
 * What comes and goes: their pods see names from Google, only while names pass (lib/policy/agree.ts googleLine), with a
 * switch: off, nothing from it shows by name until they turn it on in What you share, and it stays off in this tab (googleStart.ts
 * keepPodsNo). A member whose no is on the server already starts with it off (podNo). Google's warning
 * page, until Google has checked Merlin (RN_GOOGLE_VERIFIED). And the LinkedIn file first when Google has no place left, or when
 * they came back from Google with nothing.
 */
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { GOOGLE_POD_LINE } from "@/lib/policy/words";
import { ServiceIcon } from "../../ui/ServiceIcon";
import { useLayer } from "../../ui/layer";
import { IconX } from "../../ui/shared";
import onDemand from "../onDemand";
import { cameBack, closeGoogle, googleUrl, keepPodsNo, onGoogleAsk, saidPodsNo, startGoogle, wentToGoogle, type GoogleStart } from "./googleStart";
import { useNetwork } from "./useNetwork";
import "./googleAsk.css";

const ImportPicker = onDemand((loading) => dynamic(() => import("../ui3/ImportPicker").then((m) => m.ImportPicker), { ssr: false, loading }));

export const GOOGLE_ASK = {
  head: "See who you know at each company.",
  reads: ["Names, emails, companies and titles in your contacts", "Names and emails of people you emailed but never saved", "Who you met, and when, from your calendar"],
  foot: "Read-only. Turn it off any time in Settings, Connections.",
  go: "Continue with Google",
  /** Google's own page warns about an app it hasn't checked. Its Advanced opens the link to go on. */
  warns: "Google may show a warning. Click Advanced, then the Merlin link.",
  back: "Google didn't connect.",
  full: "Google has no place left for Merlin right now.",
  instead: "Your LinkedIn file shows who you know too.",
  file: "Add LinkedIn file",
  again: "Try Google again",
} as const;

/** What the pop-up says and its one button. `onFile` opens the LinkedIn file in its place. */
export function GoogleAsk({ from = "", labelId, back = false, onFile }: { from?: GoogleStart["from"]; labelId?: string; back?: boolean; onFile?: () => void }) {
  const { view } = useNetwork();
  const line = !!view?.podLine;
  // Null: they haven't tapped it in this tab, and the server's word on it can still be on its way.
  const [tapped, setTapped] = useState<boolean | null>(() => (saidPodsNo() ? false : null));
  const show = tapped ?? !view?.podNo;
  const turn = () => {
    keepPodsNo(show);
    setTapped(!show);
  };
  const said = line && show;
  const [going, setGoing] = useState(false);
  const [returned, setReturned] = useState(back);
  // Back from Google by the browser's Back: the page may come as it was left.
  useEffect(() => {
    const again = (e: PageTransitionEvent) => {
      setGoing(false);
      if (e.persisted && cameBack()) setReturned(true);
    };
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, []);
  const stuck = returned || !!view?.full;
  const go = () => {
    setGoing(true);
    wentToGoogle();
    window.location.assign(googleUrl(from, said));
  };
  const pods = line ? (
    <div className="ga-pods" data-google-pods>
      <p id="ga-pods">{GOOGLE_POD_LINE}</p>
      <button type="button" role="switch" aria-checked={show} aria-labelledby="ga-pods" onClick={turn}>
        <i aria-hidden />
      </button>
    </div>
  ) : null;
  const warns = view?.verified ? null : <p data-google-warns>{GOOGLE_ASK.warns}</p>;
  if (stuck && onFile)
    return (
      <div className="ga" data-google-ask="stuck">
        <ServiceIcon service="google" size={32} />
        <h2 id={labelId}>{returned ? GOOGLE_ASK.back : GOOGLE_ASK.full}</h2>
        <p>{GOOGLE_ASK.instead}</p>
        <button type="button" className="ga-go" data-autofocus data-google-file onClick={onFile}>
          {GOOGLE_ASK.file}
        </button>
        <button type="button" className="ga-go ga-2" data-google-go aria-busy={going} disabled={going} onClick={go}>
          {returned ? GOOGLE_ASK.again : GOOGLE_ASK.go}
        </button>
        {pods}
        {warns}
      </div>
    );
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
      {pods}
      <p>{GOOGLE_ASK.foot}</p>
      {warns}
      <button type="button" className="ga-go" data-autofocus data-google-go aria-busy={going} disabled={going} onClick={go}>
        {GOOGLE_ASK.go}
      </button>
    </div>
  );
}

function GoogleAskSheet({ ask, onFile }: { ask: GoogleStart; onFile: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { onEscape: closeGoogle, tab: "trap", first: (root) => root.querySelector<HTMLElement>("[data-autofocus]") });
  return (
    <div className="ga-scrim" onMouseDown={(e) => e.target === e.currentTarget && closeGoogle()}>
      <div ref={ref} className="ga-sheet" role="dialog" aria-modal="true" aria-labelledby="ga-h">
        <button type="button" className="ga-x" aria-label="Close" onClick={closeGoogle}>
          <IconX size={18} />
        </button>
        <GoogleAsk from={ask.from} back={ask.back} labelId="ga-h" onFile={onFile} />
      </div>
    </div>
  );
}

/** Drawn once, by the shell (TradingPost.tsx), or by the guided first session in its place: back there after Google, and to its own LinkedIn step for the file. */
export function GoogleAskHost({ from, onFile }: { from?: GoogleStart["from"]; onFile?: () => void }) {
  const [ask, setAsk] = useState<GoogleStart | null>(null);
  const [file, setFile] = useState(false);
  useEffect(() => {
    if (cameBack()) startGoogle({ back: true, from });
    return onGoogleAsk(setAsk);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      {ask ? <GoogleAskSheet ask={ask} onFile={() => (closeGoogle(), onFile ? onFile() : setFile(true))} /> : null}
      {file ? <ImportPicker start="linkedin" onClose={() => setFile(false)} backLabel="Done" /> : null}
    </>
  );
}
