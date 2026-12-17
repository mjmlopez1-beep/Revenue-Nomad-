"use client";

/**
 * Connect (owner 2026-12-13, lib/connectCore.ts): wherever a fractional who isn't on Merlin shows (Fractionals rows and
 * cards in every look, a seat holder on a company, Your network, peer search, a warm path), a small "Connect" button
 * takes the place of the old "Not on Merlin" label.
 *
 *   Tap        a short preview: who it's from, the member's own note (prefilled, editable), why they'd connect and the
 *              "Find your way in" button the person gets.
 *   Send       only on the member's tap. With an email Merlin holds or one in the member's own contacts, Merlin sends it
 *              and never shows it. Without one, the member adds it ("Add Abby's email and Merlin sends it for you"),
 *              used only for this invite and kept as the member's own, or copies the note and link, or opens their email.
 *   After      "Connection pending" with the date, for that member. "Send again" after 24 hours, 3 sends in all, never
 *              after "Don't invite me again". The limit is said at the moment it applies.
 *   Joined     "Connected" on every card for that member.
 */
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import type { GrowNote } from "@/lib/grow";
import { CONNECT_FROM_WORDS, CONNECT_WORDS, connectDraft, connectLimit, connectStage, type ConnectStage } from "@/lib/connectCore";
import { useToast } from "../ui/shared";
import { copyText } from "./hooks";
import { fmtStamp } from "./RoleDate";
import { loadGrowNote, sendInvite } from "./growStore";
import { Sheet } from "./ui";
import "./connectInvite.css";

/** The note with the member's own link after it, for their own email or a copy. */
export const withLink = (note: string, link: string) => `${note.trim()}\n\nFind your way in: ${link}`;

export interface ConnectWho {
  /** "r:<record id>" (a fractional's card) or "s:<seat id>" (a seat holder's row). */
  who: string;
  name: string;
  fn: string | null;
  /** The join link with the member's invite code, from the record or the seat. */
  path: string;
  /** This member's last send, how many, and whether they joined through it (FractionalRec.invite). */
  at?: string;
  n?: number;
  connected?: boolean;
}

const firstOf = (name: string) => name.trim().split(/\s+/)[0] || name;
const EMAIL_RE = /^[^\s@<>,]+@[^\s@<>,]+\.[a-z]{2,}$/i;

/** "Connected": a member the viewer is connected with, or someone who joined through their link. */
export function ConnectedPill({ className = "" }: { className?: string }) {
  return (
    <span className={`cn-done cn-connected ${className}`} data-connect-state="connected">
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
        <path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {CONNECT_WORDS.connected}
    </span>
  );
}

/** "Connect", then "Connection pending <date>" (and "Send again" after 24 hours), then "Connected". */
export function ConnectInvite({ p, me, className = "", onDone, stop }: { p: ConnectWho; me: string | null; className?: string; onDone?: () => void; stop?: boolean }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<string | undefined>(p.at);
  const [n, setN] = useState<number>(p.n ?? (p.at ? 1 : 0));
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setAt(p.at);
    setN(p.n ?? (p.at ? 1 : 0));
  }, [p.at, p.n]);
  const stage = connectStage({ at, n, connected: p.connected }, Date.now());
  if (stage === "connected") return <ConnectedPill className={className} />;
  const tap = (e: MouseEvent) => {
    if (stop) e.stopPropagation();
    setOpen(true);
  };
  const sheet = open && (
    <ConnectSheet
      p={p}
      me={me}
      stage={stage}
      at={at}
      n={n}
      onClose={() => setOpen(false)}
      restore={() => btn.current}
      onDone={() => {
        setAt(new Date().toISOString());
        setN((x) => x + 1);
        setOpen(false);
        onDone?.();
      }}
    />
  );
  if (stage === "new")
    return (
      <>
        <button ref={btn} type="button" className={`btn cn-btn ${className}`} data-connect={p.who} onClick={tap}>
          {CONNECT_WORDS.button}
        </button>
        {sheet}
      </>
    );
  // Sent: "Connection pending" with the date. A tap explains when Merlin can send again, or offers Send again.
  return (
    <>
      <span className={`cn-sent ${className}`} data-connect-state={stage}>
        <button
          ref={btn}
          type="button"
          className="btn btn-wrap cn-pending"
          data-connect-pending={at}
          onClick={tap}
          aria-label={`${CONNECT_WORDS.pending}, sent ${at ? fmtStamp(at) : ""}. ${stage === "again" ? CONNECT_WORDS.again : (connectLimit(stage) ?? "")}`}
        >
          <span>{CONNECT_WORDS.pending}</span>
          {at && <small>Sent {fmtStamp(at)}</small>}
        </button>
        {stage === "again" && (
          <button type="button" className="btn cn-again" data-connect-again onClick={tap}>
            {CONNECT_WORDS.again}
          </button>
        )}
      </span>
      {sheet}
    </>
  );
}

function ConnectSheet({
  p,
  me,
  stage,
  at,
  n,
  onClose,
  restore,
  onDone,
}: {
  p: ConnectWho;
  me: string | null;
  stage: ConnectStage;
  at?: string;
  n: number;
  onClose: () => void;
  restore: () => HTMLElement | null;
  onDone: () => void;
}) {
  const toast = useToast();
  const id = useId();
  const first = firstOf(p.name);
  // The note names a function only when it is the member's too: the server's draft knows, and replaces this one
  // as soon as it arrives unless the member has started typing.
  const [text, setText] = useState(() => connectDraft(first, null, me ? firstOf(me) : null));
  const edited = useRef(false);
  const [note, setNote] = useState<GrowNote | null | "failed">(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** Repeat taps while a send or a copy goes are ignored at once, before the buttons have redrawn. */
  const going = useRef(false);
  const [copying, setCopying] = useState(false);
  const link = `${typeof window === "undefined" ? "" : window.location.origin}${p.path}`;
  useEffect(() => {
    let live = true;
    void loadGrowNote({ who: p.who }).then((r) => {
      if (!live) return;
      setNote("error" in r ? "failed" : r);
      if (!("error" in r) && r && r.note && !edited.current) setText(r.note);
    });
    return () => {
      live = false;
    };
  }, [p.who]);
  const c = note && note !== "failed" ? note.connect : undefined;
  // The server's word wins: it knows sends from other devices too.
  const limit = c?.limit ?? connectLimit(stage);
  const ask = !!c?.ask && !limit;
  const canSend = !limit && note !== null && note !== "failed" && note.canSend;
  const why = !limit && note && note !== "failed" && !note.canSend && !ask ? note.why : null;
  const empty = !text.trim();
  const typed = email.trim();
  const typedOk = EMAIL_RE.test(typed);
  const send = async () => {
    if (going.current) return;
    going.current = true;
    setBusy(true);
    setErr(null);
    const r = await sendInvite({
      who: p.who,
      how: "send",
      note: text,
      ...(ask ? { email: typed } : {}),
    });
    setBusy(false);
    going.current = false;
    if (r.error) return setErr(r.error);
    toast(r.message || `Sent. Merlin emailed ${first} your note.`);
    onDone();
  };
  const own = async (how: "gmail" | "copy") => {
    if (going.current) return;
    going.current = true;
    setErr(null);
    if (how === "copy") setCopying(true);
    try {
      const full = withLink(text, link);
      if (how === "copy") {
        const ok = await copyText(full);
        if (!ok) return setErr("That didn't copy. Select the note and copy it yourself.");
        toast(`Copied. Paste it wherever you can reach ${first}.`);
      }
      const r = await sendInvite({ who: p.who, how });
      if (r.error) return setErr(r.error);
      onDone();
    } finally {
      going.current = false;
      setCopying(false);
    }
  };
  const subject = c?.subject ?? `${me ?? "A fractional"} would like to refer you fractional business on Merlin`;
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(withLink(text, link))}`;
  const title = stage === "new" ? `Connect with ${first}` : limit ? CONNECT_WORDS.pending : `Send again to ${first}`;
  return (
    <Sheet title={title} onClose={onClose} dialog className="cn-sheet" restore={restore}>
      <div className="cn">
        {stage !== "new" && at && (
          <p className={`cn-state${limit ? " cn-state-wait" : ""}`} role="status">
            <b>
              {CONNECT_WORDS.pending}. You sent it {fmtStamp(at)}
              {n > 1 ? `, ${n} times so far` : ""}.
            </b>
            {limit && <span>{limit}</span>}
          </p>
        )}
        {!limit && (
          <>
            <div className="cn-mail" aria-label="What they get">
              <p className="cn-subject">
                <span className="cn-k">Subject</span>
                <b>{subject}</b>
              </p>
              <label className="cn-l" htmlFor={`${id}-note`}>
                Your note to {first}
              </label>
              <textarea
                id={`${id}-note`}
                className="input cn-text"
                value={text}
                rows={6}
                maxLength={2000}
                onChange={(e) => {
                  edited.current = true;
                  setText(e.target.value);
                }}
              />
              {c?.reason && <p className="cn-why">{c.reason}</p>}
              <span className="cn-fake-btn" aria-hidden>
                {me ? `Accept ${firstOf(me)}'s invite` : "Accept the invite"}
              </span>
            </div>
            {ask ? (
              <div className="cn-ask">
                <label className="cn-l" htmlFor={`${id}-email`}>
                  Add {first}&apos;s email and Merlin sends it for you
                </label>
                <input
                  id={`${id}-email`}
                  className="input cn-email"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={`${first.toLowerCase()}@company.com`}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-describedby={`${id}-email-h`}
                />
                <small id={`${id}-email-h`} className="cn-hint">
                  Used only for this invite. It stays yours and nobody else sees it.
                </small>
              </div>
            ) : (
              <p className="cn-how" role="status">
                {note === null
                  ? `Checking how to reach ${first}.`
                  : note === "failed"
                    ? `Merlin couldn't check how to reach ${first}. Copy the note and link, or open your email.`
                    : canSend
                      ? `${c?.from ? `${CONNECT_FROM_WORDS[c.from]}. ` : ""}Merlin sends it for you and never shows ${first}'s email, even to you.`
                      : (why ?? `Copy the note and link, or open your email.`)}
              </p>
            )}
          </>
        )}
        {err && (
          <p className="cn-err" role="alert">
            {err}
          </p>
        )}
        <div className="cn-acts">
          {!limit && (canSend || ask) && (
            <button type="button" className="btn btn-pine btn-lg cn-primary" data-connect-send disabled={busy || empty || (ask && !typedOk)} aria-busy={busy} onClick={() => void send()}>
              {busy ? "Sending" : CONNECT_WORDS.send}
            </button>
          )}
          {!limit && (
            <>
              <button type="button" className="btn btn-lg cn-secondary" data-connect-copy disabled={empty || copying} aria-busy={copying} onClick={() => void own("copy")}>
                {copying ? "Copying" : "Copy note and link"}
              </button>
              {/* Merlin sends it, from its own address, for the member: their own email is the way out only when Merlin can't. */}
              {!canSend && !ask && (
                <a className="btn btn-lg cn-secondary" data-connect-mail href={empty ? undefined : mailto} aria-disabled={empty} onClick={() => !empty && void own("gmail")}>
                  Open my email
                </a>
              )}
            </>
          )}
          <button type="button" className="btn btn-ghost btn-lg cn-ghost" onClick={onClose}>
            {limit ? "Close" : "Not now"}
          </button>
        </div>
        {!limit && <p className="cn-foot">Nothing is sent until you tap. When {first} joins through your link, you&apos;re connected.</p>}
      </div>
    </Sheet>
  );
}
