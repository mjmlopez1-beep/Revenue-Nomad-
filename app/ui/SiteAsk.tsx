"use client";

/**
 * "Website, so Merlin finds their logo": asked for a company Merlin has no website for, right where it was typed. It can be
 * skipped. A likely one is offered by name and never filled in by itself: another company's logo is worse than a letter.
 */
import { useId, useState } from "react";
import { hostOf, likelySite } from "@/lib/companyDirectory";
import "./siteAsk.css";

export const SITE_ASK = "Website, so Merlin finds their logo";
export const SITE_SHAPE = "Type a website, like company.com.";

/** `onSave` answers with a sentence when it was refused. `onDraft`: what is in the box, for a form that saves with its own button. */
export function SiteAsk({ name, onSave, onSkip, onDraft, autoFocus }: { name: string; onSave: (site: string) => Promise<string | null | void> | void; onSkip?: () => void; onDraft?: (t: string) => void; autoFocus?: boolean }) {
  const id = useId();
  const [t, setT] = useState("");
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const likely = likelySite(name);
  const save = async (raw: string) => {
    if (busy) return;
    const host = hostOf(raw);
    if (!host) return setSay(SITE_SHAPE);
    setBusy(true);
    const no = await onSave(host);
    setBusy(false);
    if (no) setSay(no);
  };
  return (
    <div className="site-ask" role="group" aria-label={`Website of ${name}`}>
      <label htmlFor={id}>{SITE_ASK}</label>
      <span>
        <input
          id={id}
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={200}
          placeholder="company.com"
          value={t}
          autoFocus={autoFocus}
          aria-invalid={!!say}
          aria-describedby={say ? `${id}e` : undefined}
          onChange={(e) => (setT(e.target.value), setSay(null), onDraft?.(e.target.value))}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void save(t))}
        />
        <button type="button" className="go" disabled={busy} onClick={() => void save(t)}>
          Save
        </button>
        {onSkip && (
          <button type="button" onClick={onSkip}>
            Skip
          </button>
        )}
      </span>
      {likely && !t && (
        <button type="button" className="likely" disabled={busy} onClick={() => void save(likely)}>
          Use {likely}
        </button>
      )}
      {say && (
        <small role="alert" id={`${id}e`}>
          {say}
        </small>
      )}
    </div>
  );
}
