"use client";

/**
 * A fractional who holds or held a seat at the company and isn't on Merlin: someone to reach only with an action
 * (fresh-eyes new-cmo-warm-intro-2). "Find Cameron on LinkedIn" opens a LinkedIn people search in a new tab, and the note
 * beside it is the one outreach engine's (lib/outreachStory.ts peerNote), to change and copy. Someone who left may be asked
 * for an introduction; someone in the seat now is caught up with, never asked for one (owner, Dec 23, 2026). Nothing is sent
 * from here: the member sends it themself.
 */
import { firstOrFormer } from "@/lib/formerName";
import { useState } from "react";
import { peerDraft } from "@/lib/moveNote";
import { peerAct } from "@/lib/paths/ties";
import { peerTieOf } from "@/lib/outreachStory";
import type { KnownPersonView } from "@/lib/paths/types";
import type { VoiceProfile } from "@/lib/voice";
import "./introAsk.css";

const firstOf = (name: string) => firstOrFormer(name, name);

export const linkedInSearch = (name: string, company?: string | null) =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([name, company].filter(Boolean).join(" "))}`;

/**
 * The two actions, in the page's own button style (`ui3`: the new look's m-btn, else the record's btn).
 * The drafted note opens below them, editable, with Copy.
 */
export function IntroAsk({ name, fn, now, undated = false, company, me, known = null, ui3 = false }: { /** The seat has no dates on file (lib/seatNow.ts): past, and still caught up with, never asked. */ undated?: boolean; name: string; /** The seat's function, and whether it is theirs now. */ fn: string | null; now: boolean; company: string | null; me: { name: string | null; title?: string | null; function: string | null; voice?: VoiceProfile | null }; known?: KnownPersonView | null; ui3?: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => peerDraft({ name, company, now, undated, fn, tie: peerTieOf(known), me }, me.voice ?? null).body);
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
          {open ? "Hide the note" : now || undated ? peerAct(first, peerTieOf(known) !== "never") : `Draft the ask to ${first}`}
        </button>
      </span>
      {open && (
        <span className="intro-ask-box">
          <label className="intro-ask-l" htmlFor={`intro-ask-${first}`}>
            Your note to {first}. Change anything, then copy it into LinkedIn.
          </label>
          <textarea id={`intro-ask-${first}`} className="intro-ask-t" rows={now || undated ? 9 : 7} value={text} onChange={(e) => (setText(e.target.value), setCopied(false))} />
          <button type="button" className={primary} onClick={copy} data-intro-ask-copy>
            {copied ? "Copied" : "Copy the note"}
          </button>
        </span>
      )}
    </span>
  );
}
