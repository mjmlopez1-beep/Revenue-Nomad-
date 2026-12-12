"use client";

/**
 * A fractional who held a seat at the company and isn't on Merlin: a way in only with an action
 * (fresh-eyes new-cmo-warm-intro-2). "Find Cameron on LinkedIn" opens a LinkedIn people search in a
 * new tab, and "Draft the ask" shows a short note asking them for an introduction to whoever decides,
 * in the member's words, to change and copy. Nothing is sent from here: the member sends it themself.
 */
import { useState } from "react";
import "./introAsk.css";

const firstOf = (name: string) => name.trim().split(/\s+/)[0] || name;

/** The drafted ask: who they are to the company, what the member does, and the one thing asked. */
export function introAskText(a: { name: string; what: string | null; company: string | null; myFn: string | null; myName: string | null }): string {
  const at = a.company ? `${a.company}'s` : "their";
  const was = a.what ? `${at} ${a.what.replace(/^(a|an|the) /i, "")}` : a.company ? `a fractional at ${a.company}` : "a fractional there";
  const me = a.myFn && a.myFn !== "Other" ? `a fractional ${a.myFn} lead` : "a fractional operator";
  const sign = a.myName ? `\n\n${firstOf(a.myName)}` : "";
  return `Hi ${firstOf(a.name)},\n\nI see you were ${was}. I'm ${me}, and I'd like to meet whoever decides on fractional hires ${a.company ? `at ${a.company}` : "there"}. Would you be open to introducing me? Happy to return the favor.${sign}`;
}

export const linkedInSearch = (name: string, company?: string | null) =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([name, company].filter(Boolean).join(" "))}`;

/**
 * The two actions, in the page's own button style (`ui3`: the new look's m-btn, else the record's btn).
 * The drafted ask opens below them, editable, with Copy.
 */
export function IntroAsk({ name, what, company, myFn, myName, ui3 = false }: { name: string; what: string | null; company: string | null; myFn: string | null; myName: string | null; ui3?: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => introAskText({ name, what, company, myFn, myName }));
  const [copied, setCopied] = useState(false);
  const first = firstOf(name);
  const primary = ui3 ? "m-btn m-btn-primary m-btn-sm" : "btn btn-sm btn-pine";
  const secondary = ui3 ? "m-btn m-btn-secondary m-btn-sm" : "btn btn-sm";
  const copy = () => {
    void navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <span className="intro-ask" data-intro-ask>
      <span className="intro-ask-acts">
        <a className={primary} href={linkedInSearch(name, company)} target="_blank" rel="noopener noreferrer" title={`${first} isn't on Merlin yet. This opens a LinkedIn search for them, in a new tab.`}>
          Find {first} on LinkedIn
        </a>
        <button type="button" className={secondary} aria-expanded={open} onClick={() => setOpen((x) => !x)} data-intro-ask-draft>
          {open ? "Hide the ask" : `Draft the ask to ${first}`}
        </button>
      </span>
      {open && (
        <span className="intro-ask-box">
          <label className="intro-ask-l" htmlFor={`intro-ask-${first}`}>
            Your ask to {first} for an introduction. Change anything, then copy it into LinkedIn.
          </label>
          <textarea id={`intro-ask-${first}`} className="intro-ask-t" rows={7} value={text} onChange={(e) => (setText(e.target.value), setCopied(false))} />
          <button type="button" className={primary} onClick={copy} data-intro-ask-copy>
            {copied ? "Copied" : "Copy the ask"}
          </button>
        </span>
      )}
    </span>
  );
}
