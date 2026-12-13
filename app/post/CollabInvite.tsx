"use client";

/**
 * Invite to collaborate (owner 2026-12-13): wherever a fractional who isn't on Merlin shows (Fractionals rows and cards,
 * a seat holder on a company, in every look), the button takes the place of the old "Not on Merlin yet" label.
 *
 *   Tap         the sheet opens with the fractional's name and a short note the member can edit.
 *   Send        only on the member's tap. When Merlin holds an email for them (lib/peers.ts inviteeFor `held`), "Send from
 *               Merlin" emails the note as "<Member> via Merlin" (lib/growMail.ts collabEmail) and the address is never
 *               shown. Otherwise the member opens their own email with the note, or copies the note and their link.
 *   Limits      on the server (lib/grow.ts): one Merlin-sent invite per person in 90 days whoever taps; never anyone in
 *               California, outside the US, who opted out, or who used Remove my name (no button at all there); every
 *               email carries "Don't invite me again", honored for every member and every way of inviting.
 *   After       the button reads "Invited <date>" for that member.
 */
import { useEffect, useId, useRef, useState } from "react";
import type { GrowNote } from "@/lib/grow";
import { useToast } from "../ui/shared";
import { copyText } from "./hooks";
import { fmtStamp } from "./RoleDate";
import { loadGrowNote, sendInvite } from "./growStore";
import { Sheet } from "./ui";
import "./collab.css";

/** The note, as the member's own words: "I saw we both work fractional in Marketing. ..." */
export function collabDraft(first: string, fn: string | null, me: string | null): string {
  const f = fn && fn !== "Other" ? ` in ${fn}` : "";
  return [
    `Hi ${first},`,
    `I saw we both work fractional${f}. I'm on Merlin, where fractionals share which companies hire and what they pay. Want to compare notes there?`,
    ...(me ? [me] : []),
  ].join("\n\n");
}

/** The note with the member's own link after it, for their own email or a copy. */
export const withLink = (note: string, link: string) => `${note.trim()}\n\nMy invite: ${link}`;

export interface CollabWho {
  /** "r:<record id>" (a fractional's card) or "s:<seat id>" (a seat holder's row). */
  who: string;
  name: string;
  fn: string | null;
  /** The claim link with the member's invite code, from the record or the seat. */
  path: string;
  /** When this member invited them. */
  at?: string;
}

const firstOf = (name: string) => name.trim().split(/\s+/)[0] || name;

/** "Invite to collaborate", or "Invited Dec 13" once this member has. */
export function CollabButton({ p, me, className = "", onDone, stop }: { p: CollabWho; me: string | null; className?: string; onDone?: () => void; stop?: boolean }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<string | undefined>(p.at);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => setAt(p.at), [p.at]);
  if (at)
    return (
      <span className={`collab-done ${className}`} data-collab-done={at}>
        Invited {fmtStamp(at)}
      </span>
    );
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`collab-btn ${className}`}
        data-collab={p.who}
        onClick={(e) => {
          if (stop) e.stopPropagation();
          setOpen(true);
        }}
      >
        Invite to collaborate
      </button>
      {open && (
        <CollabSheet
          p={p}
          me={me}
          onClose={() => setOpen(false)}
          restore={() => btn.current}
          onDone={() => {
            setAt(new Date().toISOString());
            setOpen(false);
            onDone?.();
          }}
        />
      )}
    </>
  );
}

function CollabSheet({ p, me, onClose, restore, onDone }: { p: CollabWho; me: string | null; onClose: () => void; restore: () => HTMLElement | null; onDone: () => void }) {
  const toast = useToast();
  const id = useId();
  const first = firstOf(p.name);
  const [text, setText] = useState(() => collabDraft(first, p.fn, me ? firstOf(me) : null));
  const [note, setNote] = useState<GrowNote | null | "failed">(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const link = `${typeof window === "undefined" ? "" : window.location.origin}${p.path}`;
  useEffect(() => {
    let live = true;
    void loadGrowNote({ who: p.who }).then((r) => live && setNote("error" in r ? "failed" : r));
    return () => {
      live = false;
    };
  }, [p.who]);
  const canSend = note !== null && note !== "failed" && note.canSend;
  const why = note && note !== "failed" && !note.canSend ? note.why : null;
  const empty = !text.trim();
  const send = async () => {
    setBusy(true);
    setErr(null);
    const r = await sendInvite({ who: p.who, how: "send", note: text });
    setBusy(false);
    if (r.error) return setErr(r.error);
    toast(r.message || `Sent. Merlin emailed ${first} your note.`);
    onDone();
  };
  const own = async (how: "gmail" | "copy") => {
    setErr(null);
    const full = withLink(text, link);
    if (how === "copy") {
      const ok = await copyText(full);
      if (!ok) return setErr("That didn't copy. Select the note and copy it yourself.");
      toast(`Copied. Paste it wherever you can reach ${first}.`);
    }
    const r = await sendInvite({ who: p.who, how });
    if (r.error) return setErr(r.error);
    onDone();
  };
  const mailto = `mailto:?subject=${encodeURIComponent(`${me ? `${firstOf(me)} invited you` : "An invite"} to compare notes on Merlin`)}&body=${encodeURIComponent(withLink(text, link))}`;
  return (
    <Sheet title={`Invite ${first} to collaborate`} onClose={onClose} dialog className="collab-sheet" restore={restore}>
      <div className="collab">
        <p className="collab-who">
          <b>{p.name}</b>
          <span>Not on Merlin</span>
        </p>
        <label className="collab-l" htmlFor={`${id}-note`}>
          Your note to {first}
        </label>
        <textarea id={`${id}-note`} className="input collab-text" value={text} rows={7} maxLength={2000} onChange={(e) => setText(e.target.value)} />
        <p className="collab-how" role="status">
          {note === null
            ? `Checking how to reach ${first}.`
            : canSend
              ? `Merlin emails your note from you, once. ${first}'s email stays private, even to you.`
              : (why ?? `Merlin doesn't have ${first}'s email. Send the note from your own email, or copy it.`)}
        </p>
        {err && (
          <p className="collab-err" role="alert">
            {err}
          </p>
        )}
        <div className="collab-acts">
          {canSend && (
            <button type="button" className="collab-primary" data-collab-send disabled={busy || empty} aria-busy={busy} onClick={() => void send()}>
              Send from Merlin
            </button>
          )}
          <a className={canSend ? "collab-secondary" : "collab-primary"} data-collab-mail href={empty ? undefined : mailto} aria-disabled={empty} onClick={() => !empty && void own("gmail")}>
            Open my email
          </a>
          <button type="button" className="collab-secondary" data-collab-copy disabled={empty} onClick={() => void own("copy")}>
            Copy note and link
          </button>
          <button type="button" className="collab-ghost" onClick={onClose}>
            Not now
          </button>
        </div>
        <p className="collab-foot">Nothing is sent until you tap. When {first} joins through your link, you are connected.</p>
      </div>
    </Sheet>
  );
}
